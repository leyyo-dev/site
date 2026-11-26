'use strict';

/**
 * Gives every example of the site a permanent number (`src/data/example-numbers.json`), like the
 * test cases: a number, once given, is never given again, also after its example is deleted.
 * The pages show it next to the example's title as `{page}-e{n}` (`utilities-e12`), linking to the
 * example's card (`#{example id}`).
 *
 *   node commands/example-numbers.cjs          numbers the new examples and writes the ledger
 *   node commands/example-numbers.cjs --check  exits 1 when an example has no number or the
 *                                              ledger is out of date
 *
 * The pages are the ones of `commands/examples.cjs` (`PAGES`, read from its source, since running
 * that file runs the examples); every example counts, `kind: 'run'` and `kind: 'code'`. Each page
 * numbers its examples on its own, from 1, in the order the page shows them (its sections, then
 * the examples of each section). A new id gets the next free number of its page; an id no longer
 * on the page stays in the ledger with `gone: true`, so its number is never given again (and it
 * gets the same number back if it returns). The ledger is written sorted (pages by key, examples
 * by number) and never edited by hand.
 *
 * The examples of the CLI pages, the getting-started steps and the tutorials
 * (`commands/cli-examples.cjs`) are rendered by their own pages, not by the example cards, and
 * have no number.
 */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const SITE = path.resolve(__dirname, '..');
const LEDGER = path.join(SITE, 'src', 'data', 'example-numbers.json');

/** `PAGES` of `commands/examples.cjs`: a plain object literal, evaluated on its own. */
function pagesOf() {
  const source = fs.readFileSync(path.join(__dirname, 'examples.cjs'), 'utf8');
  const start = source.indexOf('const PAGES = {');
  const end = source.indexOf('\n};', start);
  if (start < 0 || end < 0) throw new Error('commands/examples.cjs: no `const PAGES = { ... };`');
  return vm.runInNewContext(`(${source.slice(start + 'const PAGES = '.length, end + 2)})`);
}

/** The ledger as it is on disk, or an empty one. */
function readLedger() {
  if (!fs.existsSync(LEDGER)) return { pages: {} };
  return JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
}

/** The ledger of one page after numbering `ids` (in page order) on top of `old`. */
function numberPage(old, ids) {
  const examples = { ...(old?.examples ?? {}) };
  let next = old?.next ?? 1;
  const present = new Set(ids);
  for (const id of ids) {
    if (examples[id] === undefined) examples[id] = { n: next++ };
    // An id that comes back keeps its own number.
    else if (examples[id].gone === true) examples[id] = { n: examples[id].n };
  }
  for (const [id, entry] of Object.entries(examples)) {
    if (!present.has(id) && entry.gone !== true) examples[id] = { n: entry.n, gone: true };
  }
  const sorted = Object.fromEntries(Object.entries(examples).sort((a, b) => a[1].n - b[1].n));
  return { next, examples: sorted };
}

/** The ledger as JSON, one example per line (as Prettier keeps it): `"id": { "n": 3 }`. */
function serialize(ledger) {
  const pages = Object.entries(ledger.pages).map(([key, page]) => {
    const examples = Object.entries(page.examples).map(
      ([id, e]) => `        ${JSON.stringify(id)}: { "n": ${e.n}${e.gone === true ? ', "gone": true' : ''} }`,
    );
    const body = examples.length > 0 ? `{\n${examples.join(',\n')}\n      }` : '{}';
    return `    ${JSON.stringify(key)}: {\n      "next": ${page.next},\n      "examples": ${body}\n    }`;
  });
  return `{\n  "pages": {\n${pages.join(',\n')}\n  }\n}\n`;
}

async function main(args) {
  const isCheck = args.includes('--check');
  const pages = pagesOf();
  const old = readLedger();
  const problems = [];
  const counts = [];
  const ledger = { pages: {} };
  for (const key of Object.keys(pages).sort()) {
    const page = pages[key];
    let curated;
    try {
      curated = await import(pathToFileURL(path.join(SITE, 'src', 'data', page.curated)).href);
    } catch (e) {
      problems.push(`${key}: ${page.curated} could not be read: ${e instanceof Error ? e.message : e}`);
      if (old.pages[key] !== undefined) ledger.pages[key] = old.pages[key];
      continue;
    }
    const sections = curated[page.sections];
    if (!Array.isArray(sections)) {
      problems.push(`${key}: ${page.curated} exports no ${page.sections}`);
      continue;
    }
    const ids = sections.flatMap((s) => (s.examples ?? []).map((e) => e.id));
    const seen = new Set();
    for (const id of ids) {
      if (seen.has(id)) problems.push(`${key}: two examples with the id ${id}`);
      seen.add(id);
    }
    if (isCheck) {
      const numbered = old.pages[key]?.examples ?? {};
      for (const id of ids) {
        if (numbered[id] === undefined || numbered[id].gone === true) problems.push(`${key}: ${id} has no number`);
      }
    }
    ledger.pages[key] = numberPage(old.pages[key], [...seen]);
    counts.push(`${key} ${seen.size}`);
  }
  // A page no longer in PAGES keeps its numbers, all gone.
  for (const key of Object.keys(old.pages)) {
    if (ledger.pages[key] === undefined) ledger.pages[key] = numberPage(old.pages[key], []);
  }
  ledger.pages = Object.fromEntries(Object.entries(ledger.pages).sort((a, b) => a[0].localeCompare(b[0])));

  const text = serialize(ledger);
  const current = fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, 'utf8') : '';
  if (isCheck && text !== current) {
    problems.push(`${path.relative(SITE, LEDGER)} is out of date (npm run example-numbers:generate)`);
  }
  if (!isCheck && problems.length === 0) fs.writeFileSync(LEDGER, text);
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    console.error(`${problems.length} problem(s)`);
    process.exitCode = 1;
    return;
  }
  const total = Object.values(ledger.pages).reduce(
    (sum, p) => sum + Object.values(p.examples).filter((e) => e.gone !== true).length,
    0,
  );
  console.log(
    isCheck
      ? `${total} examples on ${counts.length} pages: every one numbered, ledger up to date`
      : `numbered ${total} examples on ${counts.length} pages into ${path.relative(SITE, LEDGER)}`,
  );
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
