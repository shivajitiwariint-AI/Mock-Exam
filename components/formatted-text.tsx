import { Fragment, type ReactNode } from "react";

type FormattedTextProps = {
  text: string;
  className?: string;
};

const SPECIAL_LABELS = [
  "Interview tip:",
  "Example:",
  "Key point:",
  "Rule:",
  "Benefit:",
  "Note:",
  "Trade-off:",
  "Diagram:",
];

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const INLINE_SPLIT = new RegExp(
  `(` +
    [
      "`[^`\\n]+`",
      "\\*\\*[^*\\n]+?\\*\\*",
      "\\*[^*\\n]+\\*",
      "~~[^~\\n]+~~",
      "<u>[^<\\n]+</u>",
      "\\[small\\][^\\n]*?\\[/small\\]",
      "\\[normal\\][^\\n]*?\\[/normal\\]",
      "\\[large\\][^\\n]*?\\[/large\\]",
      "\\[[^\\]\\n]+\\]\\([^)\\n]+\\)",
      ...SPECIAL_LABELS.map(escapeRegex),
    ].join("|") +
    `)`,
  "g",
);

function renderInline(text: string, prefix: string): ReactNode[] {
  return text.split(INLINE_SPLIT).map((part, index): ReactNode => {
    if (!part) return null;
    const key = `${prefix}-${index}`;

    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={key}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.9em] text-indigo-700"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={key} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*")) {
      return (
        <em key={key} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("~~") && part.endsWith("~~")) {
      return (
        <s key={key} className="text-slate-500">
          {part.slice(2, -2)}
        </s>
      );
    }
    if (part.startsWith("<u>") && part.endsWith("</u>")) {
      return (
        <u key={key} className="underline decoration-indigo-400">
          {part.slice(3, -4)}
        </u>
      );
    }
    if (part.startsWith("[small]") && part.endsWith("[/small]")) {
      return (
        <span key={key} className="text-xs text-slate-500">
          {renderInline(part.slice(7, -8), `${key}-s`)}
        </span>
      );
    }
    if (part.startsWith("[normal]") && part.endsWith("[/normal]")) {
      return (
        <span key={key} className="text-sm">
          {renderInline(part.slice(8, -9), `${key}-n`)}
        </span>
      );
    }
    if (part.startsWith("[large]") && part.endsWith("[/large]")) {
      return (
        <span key={key} className="text-base font-medium text-slate-900">
          {renderInline(part.slice(7, -8), `${key}-l`)}
        </span>
      );
    }
    if (part.startsWith("[")) {
      const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (link) {
        return (
          <a
            key={key}
            href={link[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-indigo-600 underline hover:text-indigo-800"
          >
            {link[1]}
          </a>
        );
      }
    }
    if (SPECIAL_LABELS.includes(part)) {
      return (
        <strong key={key} className="font-semibold text-slate-900">
          {part}
        </strong>
      );
    }
    return <Fragment key={key}>{part}</Fragment>;
  });
}

const HR_PATTERN = /^(-{3,}|\*{3,}|_{3,})$/;
const UL_PATTERN = /^[•\-*]\s+/;
const OL_PATTERN = /^\d+\.\s+/;
const HEADING_PATTERN = /^(#{1,3})\s+(.*)$/;

function isBlockStart(line: string): boolean {
  return (
    line.startsWith("```") ||
    line.startsWith(">") ||
    HEADING_PATTERN.test(line) ||
    HR_PATTERN.test(line) ||
    UL_PATTERN.test(line) ||
    OL_PATTERN.test(line)
  );
}

export function FormattedText({ text, className }: FormattedTextProps) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index].trim();

    if (line.startsWith("```")) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }
      index += 1;
      blocks.push(
        <pre
          key={blocks.length}
          className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs leading-5 text-slate-100"
        >
          <code>{codeLines.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    if (!line) {
      index += 1;
      continue;
    }

    if (HR_PATTERN.test(line)) {
      blocks.push(<hr key={blocks.length} className="my-3 border-slate-200" />);
      index += 1;
      continue;
    }

    const heading = line.match(HEADING_PATTERN);
    if (heading) {
      const level = heading[1].length;
      const content = renderInline(heading[2], `h${blocks.length}`);
      if (level === 1) {
        blocks.push(
          <h2 key={blocks.length} className="text-lg font-bold text-slate-900">
            {content}
          </h2>,
        );
      } else if (level === 2) {
        blocks.push(
          <h3 key={blocks.length} className="text-base font-semibold text-slate-900">
            {content}
          </h3>,
        );
      } else {
        blocks.push(
          <h4 key={blocks.length} className="text-sm font-semibold text-slate-900">
            {content}
          </h4>,
        );
      }
      index += 1;
      continue;
    }

    if (line.startsWith(">")) {
      const quoteLines: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith(">")) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      blocks.push(
        <blockquote
          key={blocks.length}
          className="border-l-4 border-indigo-300 pl-3 italic text-slate-600"
        >
          {renderInline(quoteLines.join(" "), `q${blocks.length}`)}
        </blockquote>,
      );
      continue;
    }

    if (UL_PATTERN.test(line) || OL_PATTERN.test(line)) {
      const ordered = OL_PATTERN.test(line);
      const items: string[] = [];
      while (index < lines.length) {
        const candidate = lines[index].trim();
        if (ordered && OL_PATTERN.test(candidate)) {
          items.push(candidate.replace(OL_PATTERN, ""));
        } else if (!ordered && UL_PATTERN.test(candidate)) {
          items.push(candidate.replace(UL_PATTERN, ""));
        } else {
          break;
        }
        index += 1;
      }
      const listItems = items.map((item, itemIndex) => (
        <li key={itemIndex}>{renderInline(item, `li${blocks.length}-${itemIndex}`)}</li>
      ));
      blocks.push(
        ordered ? (
          <ol
            key={blocks.length}
            className="list-decimal space-y-1.5 pl-5 leading-7 marker:text-indigo-500"
          >
            {listItems}
          </ol>
        ) : (
          <ul
            key={blocks.length}
            className="list-disc space-y-1.5 pl-5 leading-7 marker:text-indigo-500"
          >
            {listItems}
          </ul>
        ),
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (index < lines.length) {
      const candidate = lines[index].trim();
      if (!candidate || isBlockStart(candidate)) break;
      paragraphLines.push(candidate);
      index += 1;
    }
    if (paragraphLines.length > 0) {
      blocks.push(
        <p key={blocks.length} className="whitespace-pre-wrap leading-7">
          {renderInline(paragraphLines.join("\n"), `p${blocks.length}`)}
        </p>,
      );
    }
  }

  return (
    <div className={className ?? "space-y-3 text-sm text-slate-700"}>
      {blocks}
    </div>
  );
}
