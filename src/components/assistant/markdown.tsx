import { Fragment, type ReactNode } from "react";

/**
 * Renders the small Markdown subset the assistant is asked to use: paragraphs,
 * **bold**, *italic* / _italic_, `code`, "- " bullets, "1. " numbered steps and
 * "#" headings (shown as bold lines). Builds React elements only, so model output
 * can never inject HTML.
 */
export function Markdown({ text }: { text: string }) {
  return <>{parseBlocks(text).map((block, index) => renderBlock(block, index))}</>;
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[]; start: number }
  | { kind: "h"; text: string };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const last = () => blocks[blocks.length - 1];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) { blocks.push({ kind: "p", lines: [] }); continue; }
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);
    const prev = last();
    if (heading) blocks.push({ kind: "h", text: heading[1] });
    else if (bullet) {
      if (prev?.kind === "ul") prev.items.push(bullet[1]);
      else blocks.push({ kind: "ul", items: [bullet[1]] });
    } else if (numbered) {
      if (prev?.kind === "ol") prev.items.push(numbered[2]);
      else blocks.push({ kind: "ol", items: [numbered[2]], start: Number(numbered[1]) || 1 });
    } else if ((prev?.kind === "ul" || prev?.kind === "ol") && /^\s{2,}\S/.test(raw)) {
      // Indented continuation of a list item.
      prev.items[prev.items.length - 1] += ` ${line.trim()}`;
    } else if (prev?.kind === "p" && prev.lines.length) prev.lines.push(line);
    else blocks.push({ kind: "p", lines: [line] });
  }
  return blocks.filter((block) => block.kind !== "p" || block.lines.length > 0);
}

function renderBlock(block: Block, key: number) {
  switch (block.kind) {
    case "h": return <p key={key} className="aiw-md-heading"><strong>{inline(block.text)}</strong></p>;
    case "ul": return <ul key={key}>{block.items.map((item, index) => <li key={index}>{inline(item)}</li>)}</ul>;
    case "ol": return <ol key={key} start={block.start}>{block.items.map((item, index) => <li key={index}>{inline(item)}</li>)}</ol>;
    default: return <p key={key}>{block.lines.map((line, index) => <Fragment key={index}>{index > 0 && <br />}{inline(line)}</Fragment>)}</p>;
  }
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;

function inline(text: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, index) => {
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.length > 2 && ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_")))) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return <Fragment key={index}>{part}</Fragment>;
  });
}
