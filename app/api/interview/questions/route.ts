export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@/app/generated/prisma/client';
import { prisma } from '@/lib/prisma';
import { getUserFromRequest } from '@/lib/auth';
import { createQuestionSchema } from '@/lib/validations/interview.schema';
import { withApi } from "@/lib/errors";

type MockQuestionOption = { key: string; text: string };
type SourceFilter = 'all' | 'interview' | 'guide' | 'mock' | null;
type SortOption = 'default' | 'hard-first' | 'easy-first' | 'az';

const DIFFICULTY_RANK: Record<string, number> = { EASY: 1, MEDIUM: 2, HARD: 3 };

function byNewest(a: { createdAt: string }, b: { createdAt: string }): number {
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

function sortQuestions<T extends { createdAt: string; difficulty: string; question: string }>(
  items: T[],
  sort: SortOption,
): T[] {
  if (sort === 'hard-first') {
    return items.sort(
      (a, b) =>
        (DIFFICULTY_RANK[b.difficulty] ?? 0) - (DIFFICULTY_RANK[a.difficulty] ?? 0) ||
        byNewest(a, b),
    );
  }
  if (sort === 'easy-first') {
    return items.sort(
      (a, b) =>
        (DIFFICULTY_RANK[a.difficulty] ?? 4) - (DIFFICULTY_RANK[b.difficulty] ?? 4) ||
        byNewest(a, b),
    );
  }
  if (sort === 'az') {
    return items.sort((a, b) => a.question.localeCompare(b.question) || byNewest(a, b));
  }
  return items.sort(byNewest);
}

function asOptions(value: unknown): MockQuestionOption[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (option): option is MockQuestionOption =>
        Boolean(
          option &&
            typeof option === 'object' &&
            'key' in option &&
            'text' in option &&
            typeof (option as MockQuestionOption).key === 'string' &&
            typeof (option as MockQuestionOption).text === 'string',
        ),
    )
    .map((option) => ({ key: option.key, text: option.text }));
}

function intParam(searchParams: URLSearchParams, key: string): number | undefined {
  const raw = searchParams.get(key);
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function guideCategory(subjectName: string, topicName: string | null): string {
  const text = `${subjectName} ${topicName ?? ''}`.toLowerCase();
  if (/hr|leadership|behavioral|project experience|communication/.test(text)) return 'BEHAVIORAL';
  if (/system design|architecture|distributed|scalab/.test(text)) return 'SYSTEM_DESIGN';
  if (/coding|hands-on|algorithm|dsa|programming/.test(text)) return 'CODING';
  return 'TECHNICAL';
}

function countBy<T>(items: T[], key: (item: T) => string | number | null): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const value = key(item);
    if (value === null || value === undefined || value === '') continue;
    const label = String(value);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return counts;
}

export async function GET(request: NextRequest) {
  return withApi(async () => {
  const user = await getUserFromRequest(request);
  const { searchParams } = new URL(request.url);

  const page = Math.max(1, intParam(searchParams, 'page') ?? 1);
  const pageSize = Math.min(100, Math.max(1, intParam(searchParams, 'pageSize') ?? 20));
  const companyId = intParam(searchParams, 'companyId');
  const jdId = intParam(searchParams, 'jdId');
  const subjectId = intParam(searchParams, 'subjectId');
  const topicId = intParam(searchParams, 'topicId');
  const category = searchParams.get('category') || null;
  const rawDifficulty = searchParams.get('difficulty');
  const difficulty =
    rawDifficulty === 'EASY' || rawDifficulty === 'MEDIUM' || rawDifficulty === 'HARD'
      ? rawDifficulty
      : null;
  const practiced = searchParams.get('practiced');
  const search = searchParams.get('search')?.trim() || '';
  const source = searchParams.get('source') as SourceFilter;
  const companyScope = searchParams.get('companyScope') as 'general' | 'company' | null;
  const all = searchParams.get('all') === 'true';
  const rawSort = searchParams.get('sort');
  const sort: SortOption =
    rawSort === 'hard-first' || rawSort === 'easy-first' || rawSort === 'az'
      ? rawSort
      : 'default';

  const isAdmin = user.isAdmin === true || user.role === 'SUPER_ADMIN';
  const subjectWhere: Prisma.SubjectWhereInput = isAdmin
    ? {}
    : { status: 'ACTIVE', OR: [{ userId: null }, { userId: user.userId }] };

  // Load the full visible question set once. Facets are computed from this
  // unfiltered set so the left filter panel never shrinks when a filter is
  // active; filters are applied afterwards only to the result list.
  const interviewWhere: Prisma.InterviewBankQuestionWhereInput = { userId: user.userId };
  const bankWhere: Prisma.QuestionWhereInput = { status: 'APPROVED', subject: subjectWhere };

  const [interviewRows, bankRows, subjects] = await Promise.all([
    prisma.interviewBankQuestion.findMany({
      where: interviewWhere,
      include: {
        company: { select: { id: true, name: true } },
        jd: { select: { id: true, role: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.question.findMany({
      where: bankWhere,
      include: {
        subject: { select: { id: true, name: true, slug: true } },
        topic: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.subject.findMany({
      where: subjectWhere,
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        topics: { orderBy: { name: 'asc' }, select: { id: true, name: true } },
      },
    }),
  ]);

  // User-added questions have no topicId column. The bulk-create flow stores
  // the chosen topic as "Topic: <name>" in whyAsked, so resolve it back to the
  // real topic ID for filtering, counts and edit prefill.
  const topicLookup = new Map<string, number>();
  for (const s of subjects) {
    for (const t of s.topics) {
      topicLookup.set(`${s.name.toLowerCase()}|${t.name.toLowerCase()}`, t.id);
    }
  }
  const parseTopicNote = (whyAsked: string | null): string | null => {
    const match = whyAsked?.match(/^\s*Topic:\s*([^\r\n]+)/i);
    return match ? match[1].trim() : null;
  };

  const interviewMapped = interviewRows.map((question) => {
    const topicNote = parseTopicNote(question.whyAsked);
    const resolvedTopicId = topicNote
      ? topicLookup.get(`${question.category.toLowerCase()}|${topicNote.toLowerCase()}`) ?? null
      : null;
    return {
    id: question.id,
    userId: question.userId,
    companyId: question.companyId,
    companyName: question.company?.name ?? null,
    jdId: question.jdId,
    source: question.source,
    category: question.category,
    question: question.question,
    answer: question.answer,
    difficulty: question.difficulty,
    whyAsked: question.whyAsked,
    practiced: question.practiced,
    createdAt: toIso(question.createdAt),
    updatedAt: toIso(question.updatedAt),
    subjectId: null,
    subjectName: question.category,
    topicId: resolvedTopicId,
    topicName: topicNote,
    options: [],
    correctOption: null,
    explanation: null,
    isReadOnly: false,
    };
  });

  const bankMapped = bankRows.map((question) => {
    const options = asOptions(question.options);
    const subjectName = question.subject?.name ?? 'Shared';
    const isGuide = Boolean(question.subject?.slug?.startsWith('guide-'));
    const correct = options.find((option) => option.key === question.correctOption);
    const answer = isGuide
      ? question.explanation ?? ''
      : [correct ? `Correct answer: ${correct.key}. ${correct.text}` : '', question.explanation ?? '']
          .filter(Boolean)
          .join('\n\n');

    // Negative IDs mark shared question-bank rows as read-only in the UI.
    return {
      id: -question.id,
      userId: user.userId,
      companyId: null,
      jdId: null,
      source: (isGuide ? 'AI_GUIDE' : 'MOCK_EXAM') as 'AI_GUIDE' | 'MOCK_EXAM',
      category: isGuide
        ? guideCategory(subjectName, question.topic?.name ?? null)
        : 'TECHNICAL',
      question: question.questionText,
      answer: answer || null,
      difficulty: question.difficulty,
      whyAsked: isGuide ? 'Interview-friendly answer generated from the source guide' : question.topic?.name ?? subjectName,
      practiced: false,
      createdAt: toIso(question.createdAt),
      updatedAt: toIso(question.updatedAt),
      subjectId: question.subject?.id ?? null,
      subjectName: question.subject?.name ?? null,
      topicId: question.topic?.id ?? null,
      topicName: question.topic?.name ?? null,
      options: isGuide ? [] : options,
      correctOption: question.correctOption,
      explanation: question.explanation,
      isReadOnly: true,
    };
  });

  const allQuestions = [...interviewMapped, ...bankMapped]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const companyNames = new Map<string, string>();
  for (const question of allQuestions) {
    if (question.companyId != null && question.companyName) companyNames.set(String(question.companyId), question.companyName);
  }

  // Question-based counts for facets. User-added questions have no subjectId
  // column, so their subject is stored in `category` as the subject name.
  const questionSubjectCounts = countBy(allQuestions, (question) => question.subjectId);
  const questionTopicCounts = countBy(allQuestions, (question) => question.topicId);
  const userCategoryCounts = countBy(
    allQuestions.filter((question) => !question.isReadOnly),
    (question) => question.category,
  );

  // Facets come from the full unfiltered set so the left panel keeps all
  // options and their global counts while any filter is active.
  // Include ALL subjects and topics from the database (even those with no questions)
  // so they appear in the Add Question dropdowns and filter panel.
  const facets = {
    sources: [...countBy(allQuestions, (question) => question.source)]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count),
    subjects: subjects
      .map((s) => ({
        id: s.id,
        name: s.name,
        count: (questionSubjectCounts.get(String(s.id)) ?? 0) + (userCategoryCounts.get(s.name) ?? 0),
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    topics: subjects
      .flatMap((s) =>
        s.topics.map((t) => ({
          id: t.id,
          name: t.name,
          subjectId: s.id,
          subjectName: s.name,
          count: questionTopicCounts.get(String(t.id)) ?? 0,
        }))
      )
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    categories: [...countBy(allQuestions, (question) => question.category)]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    companies: [...countBy(allQuestions, (question) => question.companyId)]
      .map(([id, count]) => ({ id: Number(id), name: companyNames.get(id) ?? 'Unknown', count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  };

  const searchText = search.toLowerCase();
  const filteredQuestions = allQuestions.filter((question) => {
    if (source === 'interview' && question.isReadOnly) return false;
    if (source === 'guide' && question.source !== 'AI_GUIDE') return false;
    if (source === 'mock' && question.source !== 'MOCK_EXAM') return false;

    // Shared questions use subjectId/topicId; user questions use category as
    // subject name and the parsed "Topic: <name>" note for topics.
    if (subjectId) {
      const subject = subjects.find((s) => s.id === Number(subjectId));
      if (question.isReadOnly) {
        if (String(question.subjectId) !== String(subjectId)) return false;
      } else if (!subject || question.category !== subject.name) {
        return false;
      }
    }
    if (topicId && String(question.topicId ?? '') !== String(topicId)) return false;

    if (companyId && question.companyId !== companyId) return false;
    if (!companyId && companyScope === 'general' && question.companyId != null) return false;
    if (!companyId && companyScope === 'company' && question.companyId == null) return false;
    if (jdId && !question.isReadOnly && question.jdId !== jdId) return false;
    if (category && question.category !== category) return false;
    if (difficulty && question.difficulty !== difficulty) return false;
    if (practiced === 'true' && !question.isReadOnly && !question.practiced) return false;
    if (practiced === 'false' && !question.isReadOnly && question.practiced) return false;

    if (searchText) {
      const haystack = [question.question, question.answer, question.category, question.whyAsked]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchText)) return false;
    }
    return true;
  });

  const sortedQuestions = sortQuestions(filteredQuestions, sort);
  const total = sortedQuestions.length;
  const totalPages = all ? 1 : Math.max(1, Math.ceil(total / pageSize));
  const start = all ? 0 : (page - 1) * pageSize;
  const questions = all ? sortedQuestions : sortedQuestions.slice(start, start + pageSize);
  const practicedCount = interviewMapped.filter((question) => question.practiced).length;

  return NextResponse.json({
    questions,
    subjects,
    facets,
    pagination: { page, pageSize, total, totalPages },
    practicedCount,
  });

  });
}

export async function POST(request: NextRequest) {
  return withApi(async () => {
  const user = await getUserFromRequest(request);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const result = createQuestionSchema.safeParse(body);
  if (!result.success) return NextResponse.json({ error: 'Validation failed' }, { status: 400 });

  const question = await prisma.interviewBankQuestion.create({
    data: { ...result.data, userId: user.userId, source: 'MANUAL' },
  });

  return NextResponse.json({ question }, { status: 201 });

  });
}
