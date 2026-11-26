'use strict';

/**
 * Places every common mistake (`src/data/mistakes.generated.json`, the `d` lines of the repos'
 * `docs/use-cases.md`) on the feature page it belongs to, under its most related section, so a
 * reader meets the mistake where the feature is taught (the user, 2026-11-26). The pill links to
 * its entry on /common-mistakes/.
 *
 * The rule, read without running anything:
 *   1. The page a mistake goes to is the page of `commands/examples.cjs` (`PAGES`) that teaches a
 *      package of its tests: the most of its sections have examples that import it
 *      (`@leyyo/broker-kafka`, or the package's family when no page imports it, `@leyyo/broker`).
 *      `@leyyo/core` and `@leyyo/test` count only for a mistake whose tests are of that package
 *      alone, and since every page imports them, such a mistake may go to any page that imports
 *      its package, wherever its words fit best. Pages tied for the most are all candidates.
 *   2. On the candidate pages, each section scores the words it shares with the mistake (its title, its
 *      text and the names of its tests against the section's label, summary and example titles and
 *      intros), plus 3 for each package of the mistake its own examples import.
 *   3. The mistake goes under the best section; when that section imports none of its packages or
 *      shares fewer than 2 words, it goes to the page's "Common mistakes" box at the end instead
 *      (a page drawn without parts puts it under its best section all the same).
 *   `PAGE_OF` names the page of the few core mistakes whose words pick a wrong one.
 *   A mistake whose packages no page imports stays only on /common-mistakes/; the run lists them.
 *
 *   node commands/mistake-places.cjs           writes src/data/mistake-places.generated.json
 *   node commands/mistake-places.cjs --check   fails when the file is not up to date
 */

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SITE = path.join(__dirname, '..');
const DATA = path.join(SITE, 'src/data');
const OUT = path.join(DATA, 'mistake-places.generated.json');
const GENERIC = new Set(['core', 'test']);
/**
 * The page of a mistake of the core whose words alone pick a wrong one (checked by hand,
 * 2026-11-26): the section on that page is still picked by the rule. Keep it short: a new mistake
 * goes where the rule puts it, and lands here only when that is wrong.
 */
const PAGE_OF = {
  'common-d1202': 'decorators',
  'common-d1206': 'stereotypes',
  'common-d1212': 'literals',
  'common-d1218': 'types',
  'common-d1220': 'types',
  'common-d1223': 'dtos',
  'common-d1225': 'dtos',
  'common-d1227': 'rules',
  'common-d1229': 'errors',
  'common-d1235': 'di',
  'common-d1241': 'lifecycle',
  'common-d1245': 'handlers',
  'common-d1246': 'handlers',
  'common-d1248': 'asl',
  'common-d1254': 'config',
  'common-d1256': 'providers',
  'common-d1261': 'providers',
  'common-d1263': 'lifecycle',
  'common-d1265': 'hub',
  'common-d1283': 'data-protection',
};
const STOP = new Set(
  (
    'with that this when what from into than then them they their there which while where ' +
    'each every have does done only once also same other more most must many even just ' +
    'about after before still never always would could should being been were will your ' +
    'leyyo error errors developer warning warns refused refuses fails failed test tests'
  ).split(' '),
);

/** The pages of the examples, read from the PAGES map of `commands/examples.cjs`. */
function pagesOf() {
  const text = fs.readFileSync(path.join(__dirname, 'examples.cjs'), 'utf8');
  const block = text.slice(text.indexOf('const PAGES = {'), text.indexOf('\n};', text.indexOf('const PAGES = {')));
  return [...block.matchAll(/^\s*'?([a-z-]+)'?: \{ curated: '([\w.-]+)', sections: '(\w+)'/gm)].map((m) => ({
    page: m[1],
    curated: m[2],
    sections: m[3],
  }));
}

function wordsOf(text) {
  return new Set(
    String(text ?? '')
      .toLowerCase()
      .replace(/`[^`]*`/g, (c) => c.replace(/[^a-z0-9]+/g, ' '))
      .split(/[^a-z0-9]+/)
      .map((w) => w.replace(/(ies|es|s)$/, ''))
      .filter((w) => w.length >= 4 && !STOP.has(w)),
  );
}

function importsOf(code) {
  return new Set([...String(code ?? '').matchAll(/from '@leyyo\/([a-z0-9-]+)/g)].map((m) => m[1]));
}

/** The family of a package: `broker-kafka` -> `broker`; none for a name without a dash. */
function familyOf(name) {
  const at = name.lastIndexOf('-');
  return at === -1 ? undefined : name.slice(0, at);
}

async function main() {
  const isCheck = process.argv.includes('--check');
  const sections = [];
  for (const p of pagesOf()) {
    const mod = await import(pathToFileURL(path.join(DATA, p.curated)).href);
    for (const s of mod[p.sections] ?? []) {
      const examples = s.examples ?? [];
      sections.push({
        page: p.page,
        id: s.id,
        imports: new Set(examples.flatMap((e) => [...importsOf(e.code)])),
        words: wordsOf([s.label, s.summary, ...examples.flatMap((e) => [e.title, e.intro])].join(' ')),
      });
    }
  }
  const pageImports = new Map();
  for (const s of sections) {
    const set = pageImports.get(s.page) ?? new Set();
    for (const i of s.imports) set.add(i);
    pageImports.set(s.page, set);
  }
  const anyImport = new Set([...pageImports.values()].flatMap((s) => [...s]));

  const { mistakes } = JSON.parse(fs.readFileSync(path.join(DATA, 'mistakes.generated.json'), 'utf8'));
  const places = {};
  const unplaced = [];
  for (const m of mistakes) {
    if (m.id === null) continue;
    let pkgs = [...new Set(m.tests.map((t) => t.package.replace('@leyyo/', '')))];
    if (pkgs.some((p) => !GENERIC.has(p))) pkgs = pkgs.filter((p) => !GENERIC.has(p));
    // the name each package is looked for under: itself, or its family when no page imports it
    const wanted = pkgs.map((p) => (anyImport.has(p) ? p : familyOf(p))).filter((p) => p !== undefined && anyImport.has(p));
    if (wanted.length === 0) {
      unplaced.push(`${m.id} (${pkgs.join(', ')})`);
      continue;
    }
    const words = wordsOf([m.title, m.text, ...m.tests.map((t) => t.name)].join(' '));
    // the page that teaches the package: the most of its sections import it
    const use = new Map();
    for (const s of sections) {
      if (wanted.some((p) => s.imports.has(p))) use.set(s.page, (use.get(s.page) ?? 0) + 1);
    }
    const most = Math.max(...use.values());
    // core and test are taught everywhere: a mistake of theirs goes where its words fit best
    const isGeneric = wanted.every((p) => GENERIC.has(p));
    let best;
    for (const s of sections) {
      if (PAGE_OF[m.id] !== undefined ? s.page !== PAGE_OF[m.id] : isGeneric ? !use.has(s.page) : use.get(s.page) !== most) continue;
      const own = wanted.filter((p) => s.imports.has(p)).length;
      const shared = [...words].filter((w) => s.words.has(w)).length;
      const score = own * 3 + shared;
      if (best === undefined || score > best.score) best = { s, own, shared, score };
    }
    const fits = best.own > 0 && best.shared >= 2;
    const page = (places[best.s.page] ??= { sections: {}, rest: [] });
    if (fits) (page.sections[best.s.id] ??= []).push(m.id);
    else page.rest.push(m.id);
  }
  const titles = Object.fromEntries(mistakes.filter((m) => m.id !== null).map((m) => [m.id, m.title]));
  const text = `${JSON.stringify({ places, titles }, null, 2)}\n`;
  if (isCheck) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) {
      console.error('mistake-places.generated.json is not up to date: run node commands/mistake-places.cjs');
      process.exitCode = 1;
    } else console.log('mistake places: up to date');
    return;
  }
  fs.writeFileSync(OUT, text);
  const placed = Object.values(places).reduce(
    (n, p) => n + p.rest.length + Object.values(p.sections).reduce((k, l) => k + l.length, 0),
    0,
  );
  const inBox = Object.values(places).reduce((n, p) => n + p.rest.length, 0);
  console.log(`placed ${placed} mistakes on ${Object.keys(places).length} pages (${inBox} in end boxes)`);
  if (unplaced.length > 0) console.log(`only on /common-mistakes/: ${unplaced.join('; ')}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
