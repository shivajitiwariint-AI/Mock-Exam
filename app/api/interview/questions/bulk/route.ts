export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getUserFromRequest } from '@/lib/auth'
import { bulkCreateQuestionsSchema } from '@/lib/validations/interview.schema'
import { withApi } from '@/lib/errors'

export async function POST(request: NextRequest) {
  return withApi(async () => {
    const user = await getUserFromRequest(request)

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const result = bulkCreateQuestionsSchema.safeParse(body)
    if (!result.success) {
      return NextResponse.json({ error: 'Validation failed' }, { status: 400 })
    }

    const { questions, category, difficulty, companyId, companyName, whyAsked } = result.data

    let resolvedCompanyId: number | null = companyId ?? null
    if (!resolvedCompanyId && companyName) {
      const existing = await prisma.interviewCompany.findFirst({
        where: { userId: user.userId, name: { equals: companyName } },
        select: { id: true },
      })
      if (existing) {
        resolvedCompanyId = existing.id
      } else {
        const created = await prisma.interviewCompany.create({
          data: { name: companyName, userId: user.userId },
          select: { id: true },
        })
        resolvedCompanyId = created.id
      }
    }

    const created = await prisma.$transaction(
      questions.map((question) =>
        prisma.interviewBankQuestion.create({
          data: {
            userId: user.userId,
            question,
            category,
            difficulty,
            companyId: resolvedCompanyId,
            whyAsked: whyAsked ?? null,
            source: 'MANUAL',
          },
        }),
      ),
    )

    return NextResponse.json({ created: created.length, questions: created }, { status: 201 })
  })
}
