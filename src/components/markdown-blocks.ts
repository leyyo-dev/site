/**
 * The blocks of the Markdown the repositories write in `docs/use-cases.md`: paragraphs, bullet
 * lists, tables and fenced code. Only what those files use; the page renders each block itself, a
 * fence with the site's own code box.
 */

/** One block of a text. */
export type MarkdownBlock =
  | { readonly kind: 'paragraph'; readonly text: string }
  | { readonly kind: 'list'; readonly items: readonly string[] }
  | {
      readonly kind: 'table';
      readonly head: readonly string[];
      readonly rows: readonly (readonly string[])[];
    }
  | { readonly kind: 'code'; readonly lang: string; readonly code: string };

/** A part of a line: text, code, bold or a link. */
export interface MarkdownSpan {
  readonly kind: 'text' | 'code' | 'bold' | 'link';
  readonly text: string;
  readonly href?: string;
}

const cellsOf = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());

/** Splits a Markdown text into its blocks. */
export function blocksOf(text: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const fence = /^(\s*)(`{3,})\s*([\w+-]*)/.exec(line);
    if (fence !== null) {
      const indent = fence[1]?.length ?? 0;
      const close = fence[2] ?? '```';
      const code: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith(close)) {
        code.push((lines[i] ?? '').slice(indent));
        i += 1;
      }
      i += 1;
      blocks.push({ kind: 'code', lang: fence[3] || 'text', code: code.join('\n') });
      continue;
    }
    if (line.trim() === '') {
      i += 1;
      continue;
    }
    if (/^\s*\|/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i] ?? '')) {
        const cells = cellsOf(lines[i] ?? '');
        if (!cells.every((c) => /^:?-+:?$/.test(c))) rows.push(cells);
        i += 1;
      }
      blocks.push({ kind: 'table', head: rows[0] ?? [], rows: rows.slice(1) });
      continue;
    }
    if (/^- /.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const l = lines[i] ?? '';
        if (/^- /.test(l)) items.push(l.slice(2));
        else if (/^\s+\S/.test(l) && !/^\s*```/.test(l) && items.length > 0)
          items[items.length - 1] += ` ${l.trim()}`;
        else break;
        i += 1;
      }
      blocks.push({ kind: 'list', items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length) {
      const l = lines[i] ?? '';
      if (l.trim() === '' || /^- /.test(l) || /^\s*\|/.test(l) || /^\s*`{3,}/.test(l)) break;
      para.push(l.trim());
      i += 1;
    }
    blocks.push({ kind: 'paragraph', text: para.join(' ') });
  }
  return blocks;
}

/** The spans of one line: `code`, **bold** and [links](href); code wins over the others. */
export function spansOf(text: string): MarkdownSpan[] {
  const spans: MarkdownSpan[] = [];
  text.split('`').forEach((piece, index) => {
    if (index % 2 === 1) {
      spans.push({ kind: 'code', text: piece });
      return;
    }
    const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
    let last = 0;
    for (const m of piece.matchAll(re)) {
      if (m.index > last) spans.push({ kind: 'text', text: piece.slice(last, m.index) });
      if (m[1] !== undefined) spans.push({ kind: 'bold', text: m[1] });
      else spans.push({ kind: 'link', text: m[2] ?? '', href: m[3] ?? '' });
      last = m.index + m[0].length;
    }
    if (last < piece.length) spans.push({ kind: 'text', text: piece.slice(last) });
  });
  return spans;
}
