/**
 * The four parts of a page split by reader, top to bottom (the user, 2026-11-27): what the subject
 * is (learn); then its sections to build a simple application, to scale to enterprise
 * microservices, and to extend leyyo itself with a package or a driver (`level` of a section).
 */
import type { PiiSink, SectionLevel } from '../data/pii.curated';

/** A part of the page: its anchor, its title and who it is for. */
export interface PagePart {
  readonly id: string;
  readonly title: string;
  /** The reader's short name, shown as the part's tag: learner, dev, pro, guru. */
  readonly who: string;
  readonly reader: string;
}

/** The first part, before the levels. */
export const OVERVIEW_PART: PagePart = {
  id: 'what-it-is',
  title: 'What it is',
  who: 'learn',
  reader: 'The idea, the packages and how they fit, before any code.',
};

/** The parts of the levels, in reading order. */
export const LEVEL_PARTS: Readonly<Record<SectionLevel, PagePart>> = {
  build: {
    id: 'getting-started',
    title: 'Getting started',
    who: 'build',
    reader: 'Writing a simple application: the everyday use, with the defaults.',
  },
  scale: {
    id: 'in-production',
    title: 'In production',
    who: 'scale',
    reader: 'Enterprise microservices: every option, the limits, the operations side.',
  },
  extend: {
    id: 'extending',
    title: 'Extending',
    who: 'extend',
    reader: 'Writing code for leyyo: a package, a driver, a decorator, and the niche cases.',
  },
};

/** The levels in reading order. */
export const LEVELS: readonly SectionLevel[] = ['build', 'scale', 'extend'];

/**
 * The headings of a page split into parts, for the table of contents: each part, its sections
 * below it.
 * @throws {TypeError} when a section has no level; the build stops so no section is lost.
 */
export function partHeadings(
  sections: readonly PiiSink[],
): { depth: number; slug: string; text: string }[] {
  const missing = sections.filter((s) => s.level === undefined).map((s) => s.id);
  if (missing.length > 0) throw new TypeError(`sections without a level: ${missing.join(', ')}`);
  return [
    { depth: 2, slug: OVERVIEW_PART.id, text: OVERVIEW_PART.title },
    ...LEVELS.flatMap((level) => {
      const own = sections.filter((s) => s.level === level);
      if (own.length === 0) return [];
      const part = LEVEL_PARTS[level];
      return [
        { depth: 2, slug: part.id, text: part.title },
        ...own.map((s) => ({ depth: 3, slug: s.id, text: s.label })),
      ];
    }),
  ];
}
