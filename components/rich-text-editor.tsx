"use client";

import { useRef, useState } from "react";
import { FormattedText } from "@/components/formatted-text";

type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
};

type Selection = { next: string; start: number; end: number };

const TOOLBAR_GROUPS: {
  label: string;
  actions: {
    title: string;
    glyph: string;
    className?: string;
    apply: (value: string, start: number, end: number) => Selection;
  }[];
}[] = [
  {
    label: "Text",
    actions: [
      {
        title: "Bold (Ctrl+B)",
        glyph: "B",
        className: "font-bold",
        apply: (value, start, end) => wrap(value, start, end, "**", "**", "bold text"),
      },
      {
        title: "Italic (Ctrl+I)",
        glyph: "I",
        className: "italic",
        apply: (value, start, end) => wrap(value, start, end, "*", "*", "italic text"),
      },
      {
        title: "Underline (Ctrl+U)",
        glyph: "U",
        className: "underline",
        apply: (value, start, end) =>
          wrap(value, start, end, "<u>", "</u>", "underlined text"),
      },
      {
        title: "Strikethrough",
        glyph: "S",
        className: "line-through",
        apply: (value, start, end) => wrap(value, start, end, "~~", "~~", "struck text"),
      },
    ],
  },
  {
    label: "Size",
    actions: [
      {
        title: "Small text",
        glyph: "A-",
        apply: (value, start, end) => wrap(value, start, end, "[small]", "[/small]", "small text"),
      },
      {
        title: "Normal text",
        glyph: "A",
        apply: (value, start, end) => wrap(value, start, end, "[normal]", "[/normal]", "normal text"),
      },
      {
        title: "Large text",
        glyph: "A+",
        apply: (value, start, end) => wrap(value, start, end, "[large]", "[/large]", "large text"),
      },
    ],
  },
  {
    label: "Blocks",
    actions: [
      {
        title: "Heading 1",
        glyph: "H1",
        apply: (value, start) => prefixLine(value, start, "# "),
      },
      {
        title: "Heading 2",
        glyph: "H2",
        apply: (value, start) => prefixLine(value, start, "## "),
      },
      {
        title: "Heading 3",
        glyph: "H3",
        apply: (value, start) => prefixLine(value, start, "### "),
      },
      {
        title: "Bullet list",
        glyph: "•",
        apply: (value, start) => prefixLine(value, start, "- "),
      },
      {
        title: "Numbered list",
        glyph: "1.",
        apply: (value, start) => prefixLine(value, start, "1. "),
      },
      {
        title: "Quote",
        glyph: "❝",
        apply: (value, start) => prefixLine(value, start, "> "),
      },
    ],
  },
  {
    label: "Insert",
    actions: [
      {
        title: "Code / diagram block",
        glyph: "</>",
        apply: (value, start, end) =>
          wrap(value, start, end, "```\n", "\n```", "code or diagram"),
      },
      {
        title: "Inline code",
        glyph: "`",
        apply: (value, start, end) => wrap(value, start, end, "`", "`", "code"),
      },
      {
        title: "Link",
        glyph: "🔗",
        apply: (value, start, end) => {
          const selected = value.slice(start, end) || "link text";
          const snippet = `[${selected}](https://example.com)`;
          return {
            next: value.slice(0, start) + snippet + value.slice(end),
            start: start + 1,
            end: start + 1 + selected.length,
          };
        },
      },
      {
        title: "Horizontal rule",
        glyph: "—",
        apply: (value, start) => {
          const insert = "\n---\n";
          return {
            next: value.slice(0, start) + insert + value.slice(start),
            start: start + insert.length,
            end: start + insert.length,
          };
        },
      },
    ],
  },
  {
    label: "Labels",
    actions: [
      {
        title: "Interview tip",
        glyph: "Tip",
        apply: (value, start) => insertText(value, start, "Interview tip: "),
      },
      {
        title: "Key point",
        glyph: "Key",
        apply: (value, start) => insertText(value, start, "Key point: "),
      },
      {
        title: "Example",
        glyph: "Ex",
        apply: (value, start) => insertText(value, start, "Example: "),
      },
      {
        title: "Note",
        glyph: "Note",
        apply: (value, start) => insertText(value, start, "Note: "),
      },
    ],
  },
];

function wrap(
  value: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string,
): Selection {
  const selected = value.slice(start, end) || placeholder;
  const next = value.slice(0, start) + before + selected + after + value.slice(end);
  return {
    next,
    start: start + before.length,
    end: start + before.length + selected.length,
  };
}

function prefixLine(value: string, start: number, prefix: string): Selection {
  const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const next = value.slice(0, lineStart) + prefix + value.slice(lineStart);
  return {
    next,
    start: start + prefix.length,
    end: start + prefix.length,
  };
}

function insertText(value: string, start: number, text: string): Selection {
  const next = value.slice(0, start) + text + value.slice(start);
  return { next, start: start + text.length, end: start + text.length };
}

// Text copied from ChatGPT uses "- ", "1. ", "# ", "> " etc. The renderer
// turns those into lists/headings. Prefixing an invisible zero-width space
// keeps the visible text identical while preventing that auto-conversion.
// (trim() does not strip U+200B, so the renderer sees a normal paragraph.)
function neutralizePastedText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      const looksLikeMarkdown =
        /^#{1,3}\s/.test(trimmed) ||
        trimmed.startsWith(">") ||
        trimmed.startsWith("```") ||
        /^[•\-*]\s+/.test(trimmed) ||
        /^\d+\.\s+/.test(trimmed) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed);
      return looksLikeMarkdown ? "\u200B" + line : line;
    })
    .join("\n");
}

// Convert rich clipboard HTML (from ChatGPT/web pages) into this editor's
// format, preserving styling. Lists are flattened on purpose so pasted
// content stays as plain paragraphs instead of turning into <ul><li>.
function htmlToEditorText(html: string): string {
  if (typeof DOMParser === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");

  function convert(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(convert).join("");

    if (tag === "strong" || tag === "b") return `**${inner}**`;
    if (tag === "em" || tag === "i") return `*${inner}*`;
    if (tag === "u") return `<u>${inner}</u>`;
    if (tag === "s" || tag === "del" || tag === "strike") return `~~${inner}~~`;
    if (tag === "code") return `\`${inner}\``;
    if (tag === "pre") return `\`\`\`\n${inner}\n\`\`\``;
    if (tag === "br") return "\n";
    if (tag === "p" || tag === "div" || tag === "li") return `${inner}\n`;

    if (tag === "font") {
      const size = el.getAttribute("size");
      if (size === "1" || size === "2") return `[small]${inner}[/small]`;
      if (size && Number(size) >= 4) return `[large]${inner}[/large]`;
      return inner;
    }
    const styleSize = (el.getAttribute("style") ?? "").match(/font-size:\s*(\d+)px/);
    if (styleSize) {
      const px = Number(styleSize[1]);
      if (px <= 13) return `[small]${inner}[/small]`;
      if (px >= 17) return `[large]${inner}[/large]`;
    }
    return inner;
  }

  return convert(doc.body).trim();
}

export function RichTextEditor({
  value,
  onChange,
  placeholder = "Write your answer or notes…",
  rows = 6,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [tab, setTab] = useState<"write" | "preview">("write");

  function runAction(apply: (value: string, start: number, end: number) => Selection) {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    const result = apply(value, start, end);
    onChange(result.next);
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(result.start, result.end);
    });
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    const key = event.key.toLowerCase();
    const index = key === "b" ? 0 : key === "i" ? 1 : key === "u" ? 2 : -1;
    if (index === -1) return;
    event.preventDefault();
    runAction(TOOLBAR_GROUPS[0].actions[index].apply);
  }

  function handlePaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const plain = event.clipboardData.getData("text/plain");
    const html = event.clipboardData.getData("text/html");
    if (!plain && !html) return;
    event.preventDefault();

    const rich = html ? htmlToEditorText(html) : "";
    const inserted = rich || neutralizePastedText(plain);

    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    onChange(value.slice(0, start) + inserted + value.slice(end));
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(start + inserted.length, start + inserted.length);
    });
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm focus-within:ring-2 focus-within:ring-indigo-500">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-2 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {TOOLBAR_GROUPS.map((group) => (
            <div key={group.label} className="flex items-center gap-0.5 border-r border-slate-200 pr-2 last:border-r-0">
              <span className="mr-1 text-[9px] font-semibold uppercase tracking-wide text-slate-400">
                {group.label}
              </span>
              {group.actions.map((action) => (
                <button
                  key={action.title}
                  type="button"
                  title={action.title}
                  onClick={() => runAction(action.apply)}
                  className={`min-h-[28px] min-w-[28px] rounded px-1.5 py-0.5 text-xs font-medium text-slate-700 transition hover:bg-indigo-100 hover:text-indigo-700 ${action.className ?? ""}`}
                >
                  {action.glyph}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className="flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab("write")}
          className={`px-3 py-1.5 text-xs font-medium ${
            tab === "write"
              ? "border-b-2 border-indigo-600 text-indigo-700"
              : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Write
        </button>
        <button
          type="button"
          onClick={() => setTab("preview")}
          className={`px-3 py-1.5 text-xs font-medium ${
            tab === "preview"
              ? "border-b-2 border-indigo-600 text-indigo-700"
              : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Preview
        </button>
      </div>
      {tab === "write" ? (
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          rows={rows}
          placeholder={placeholder}
          className="block w-full resize-y px-3 py-2 font-mono text-sm leading-6 text-slate-700 outline-none placeholder:text-slate-400"
        />
      ) : (
        <div className="min-h-[120px] px-3 py-2">
          {value.trim() ? (
            <FormattedText text={value} />
          ) : (
            <p className="text-sm italic text-slate-400">Nothing to preview yet.</p>
          )}
        </div>
      )}
      <p className="border-t border-slate-100 bg-slate-50/50 px-3 py-1 text-[10px] text-slate-400">
        Paste keeps styling (bold, italic, font size). Lists are flattened. Toolbar adds formatting; Preview shows the result.
      </p>
    </div>
  );
}
