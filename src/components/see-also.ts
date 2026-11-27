/**
 * The data of "See also" for the build: the source of every page with the data files it imports,
 * the sections of the pages that have them and their labels. The relations are checked against
 * them once, when this module is first imported, so a broken relation stops the build.
 */
import { RELATED_PAGES, relatedTool, type RelatedLink } from '../data/related';
import { PRINCIPLES } from '../data/principles';

const pages = import.meta.glob('../pages/**/*.astro', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const dataText = import.meta.glob('../data/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const dataModules = import.meta.glob('../data/*.curated.ts', { eager: true }) as Record<
  string,
  Record<string, unknown>
>;

/** A section as the curated files write it. */
interface SectionLike {
  readonly id: string;
  readonly label: string;
  readonly examples: readonly unknown[];
  readonly principles?: readonly string[];
}

const isSectionList = (value: unknown): value is readonly SectionLike[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every(
    (s) => typeof s === 'object' && s !== null && 'id' in s && 'label' in s && 'examples' in s,
  );

/** The address of a page file: `../pages/observability/logging.astro` -> `/logging/`. */
const addressOf = (file: string): string =>
  `${file.replace('../pages', '').replace(/(\/index)?\.astro$/, '')}/`;

const sources: Record<string, string> = {};
const sectioned: Record<string, string[]> = {};
const labels = new Map<string, string>();
/** The sections that follow each principle, by its id. */
const following = new Map<string, { href: string; pageTitle: string; sectionTitle: string }[]>();
for (const [file, text] of Object.entries(pages)) {
  const page = addressOf(file);
  if (RELATED_PAGES[page] === undefined) continue;
  const imported = [...text.matchAll(/data\/([\w.-]+)['"]/g)].map((m) => m[1] ?? '');
  sources[page] = [text, ...imported.map((name) => dataText[`../data/${name}.ts`] ?? '')].join(
    '\n',
  );
  if (!/<(ExampleSection|PartedSections)\b/.test(text)) continue;
  const ids: string[] = [];
  for (const name of imported) {
    for (const value of Object.values(dataModules[`../data/${name}.ts`] ?? {})) {
      if (!isSectionList(value)) continue;
      for (const s of value) {
        ids.push(s.id);
        labels.set(`${page}#${s.id}`, s.label);
        for (const principle of s.principles ?? []) {
          const list = following.get(principle) ?? [];
          list.push({
            href: `${page}#${s.id}`,
            pageTitle: RELATED_PAGES[page] ?? page,
            sectionTitle: s.label,
          });
          following.set(principle, list);
        }
      }
    }
  }
  sectioned[page] = ids;
}
relatedTool.check(sources, sectioned);
const unknownPrinciples = [...following.keys()].filter(
  (id) => !PRINCIPLES.some((p) => p.id === id),
);
if (unknownPrinciples.length > 0) {
  throw new TypeError(
    `sections name principles that principles.ts lacks: ${unknownPrinciples.join(', ')}`,
  );
}

/** The sections that follow a principle, for the principles page. */
export function sectionsFollowing(
  principle: string,
): readonly { href: string; pageTitle: string; sectionTitle: string }[] {
  return following.get(principle) ?? [];
}

/** A line of "See also", with the titles it shows. */
export interface SeeLine extends RelatedLink {
  readonly pageTitle: string;
  readonly sectionTitle: string | undefined;
}

/** The lines of "See also" at the end of a section, or of a page without sections. */
export function seeAlsoOf(page: string, section?: string): readonly SeeLine[] {
  return relatedTool.of(page, section).map((l) => ({
    ...l,
    pageTitle: RELATED_PAGES[l.page] ?? l.page,
    sectionTitle: l.section === undefined ? undefined : labels.get(`${l.page}#${l.section}`),
  }));
}

/** The address of the page being built, with its trailing slash. */
export function pageOf(pathname: string): string {
  return pathname.endsWith('/') ? pathname : `${pathname}/`;
}

/**
 * How often a page names each `@leyyo/*` package in its source and the data files it imports, for
 * the Scenarios at its end.
 */
export function packagesOfPage(page: string): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const [file, text] of Object.entries(pages)) {
    if (addressOf(file) !== page) continue;
    const imported = [...text.matchAll(/data\/([\w.-]+)['"]/g)].map((m) => m[1] ?? '');
    const all = [text, ...imported.map((name) => dataText[`../data/${name}.ts`] ?? '')].join('\n');
    for (const m of all.matchAll(/@leyyo\/[a-z0-9-]+/g))
      counts.set(m[0], (counts.get(m[0]) ?? 0) + 1);
  }
  return counts;
}
