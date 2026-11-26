'use strict';

/**
 * The glossary of the site (/glossary/, the user, 2026-11-27: "a dictionary, like an appendix"),
 * read from the table of leyyo/common-mono `docs/glossary.md`: words that mean more than one thing
 * around leyyo, what each means in leyyo, what it is not, and the word a NestJS developer would
 * expect. The table stays the one source; this writes `src/data/glossary.generated.json`.
 *
 * Left out: rows about products that are not built yet (their meaning starts with "A planned
 * product", "A product idea" or "The planned"), and the to-do numbers of the repository
 * ("(todo [59])"), which mean nothing on the site.
 *
 *   node commands/glossary.cjs           writes the file
 *   node commands/glossary.cjs --check   fails when it is not up to date
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..');
const SOURCE = path.join(SITE, '..', 'common-mono', 'docs', 'glossary.md');
const OUT = path.join(SITE, 'src', 'data', 'glossary.generated.json');
const PLANNED = /^(A planned product|A product idea|The planned)\b/;

/** The cells of a table row, with `\|` kept as a bar inside a cell. */
function cellsOf(line) {
  return line
    .replace(/\\\|/g, '\u0000')
    .split('|')
    .slice(1, -1)
    .map((c) => c.trim().replace(/\u0000/g, '|'));
}

/** The products that are planned, not built: a sentence or a clause about one is left out. */
const PRODUCTS = /\b(portal|radar|market|studio|blueprint)\b/i;

/**
 * A cell without what means nothing on the site: a sentence that points to a to-do of the
 * repository (it says what is not built yet), and a sentence or a clause about a planned product.
 */
function clean(text) {
  return text
    .split(/(?<=\.)\s+(?=[A-Z`])/)
    .filter((sentence) => !/todo \[\d+\]/.test(sentence))
    .map((sentence) =>
      sentence
        .split(/;\s+/)
        .filter((clause) => !PRODUCTS.test(clause))
        .join('; '),
    )
    .filter((sentence) => sentence.trim() !== '')
    .map((sentence) => (/[.;:)`'"]$/.test(sentence.trim()) ? sentence : `${sentence}.`))
    .join(' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** The anchor of a term: lowercase, dashes, no marks (`leyyo gen` / `leyyo fill` -> leyyo-gen-leyyo-fill). */
function slugOf(term) {
  return term
    .toLowerCase()
    .replace(/[`@]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function main() {
  const isCheck = process.argv.includes('--check');
  const lines = fs.readFileSync(SOURCE, 'utf8').split('\n');
  const terms = [];
  for (const line of lines) {
    if (!line.startsWith('|') || /^\|\s*-/.test(line)) continue;
    const [term, meaning, not, nest] = cellsOf(line);
    if (term === undefined || term === 'Term' || meaning === undefined) continue;
    if (PLANNED.test(meaning)) continue;
    terms.push({
      id: slugOf(term),
      term,
      meaning: clean(meaning),
      not: clean(not ?? ''),
      nest: clean(nest ?? '') === 'none' ? '' : clean(nest ?? ''),
    });
  }
  terms.sort((a, b) =>
    a.term.replace(/[`@]/g, '').localeCompare(b.term.replace(/[`@]/g, ''), 'en', { sensitivity: 'base' }),
  );
  const text = `${JSON.stringify({ source: 'leyyo/common-mono docs/glossary.md', terms }, null, 2)}\n`;
  if (isCheck) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) {
      console.error('glossary.generated.json is not up to date: run node commands/glossary.cjs');
      process.exitCode = 1;
    } else console.log('glossary: up to date');
    return;
  }
  fs.writeFileSync(OUT, text);
  console.log(`glossary: ${terms.length} terms`);
}

main();
