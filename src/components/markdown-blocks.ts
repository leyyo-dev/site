/**
 * The blocks of the Markdown the repositories write in `docs/use-cases.md`: paragraphs, bullet
 * lists, tables, fenced code and a picture on a line of its own. Only what those files use; the page renders each block itself, a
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
  | { readonly kind: 'code'; readonly lang: string; readonly code: string }
  | { readonly kind: 'image'; readonly alt: string; readonly src: string };

/** A part of a line: text, code, bold or a link. */
export interface MarkdownSpan {
  /** `boldCode` is code inside a bold run (`**no \`body\` at all**`). */
  readonly kind: 'text' | 'code' | 'bold' | 'boldCode' | 'link';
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
    const image = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line.trim());
    if (image !== null) {
      blocks.push({ kind: 'image', alt: image[1] ?? '', src: image[2] ?? '' });
      i += 1;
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

/** The spans of one line: `code`, **bold** (also around code) and [links](href); code wins. */
export function spansOf(text: string): MarkdownSpan[] {
  const spans: MarkdownSpan[] = [];
  let isBold = false;
  text.split('`').forEach((piece, index) => {
    if (index % 2 === 1) {
      spans.push({ kind: isBold ? 'boldCode' : 'code', text: piece });
      return;
    }
    // a `**` opens or closes a bold run, which may go on past a code span
    piece.split('**').forEach((run, part) => {
      if (part > 0) isBold = !isBold;
      if (run === '') return;
      if (isBold) {
        spans.push({ kind: 'bold', text: run });
        return;
      }
      const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
      let last = 0;
      for (const m of run.matchAll(re)) {
        if (m.index > last) spans.push({ kind: 'text', text: run.slice(last, m.index) });
        spans.push({ kind: 'link', text: m[1] ?? '', href: m[2] ?? '' });
        last = m.index + m[0].length;
      }
      if (last < run.length) spans.push({ kind: 'text', text: run.slice(last) });
    });
  });
  return spans;
}
