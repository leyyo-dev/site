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
const HINTS = path.join(SITE, 'public', 'glossary-hints.json');
/** The rule tags of `@leyyo/rule-types`: a validator or a pipe with one is written on an interface too. */
const TAGS = path.join(SITE, '..', 'rule-mono', 'workspaces', 'types', 'src', 'tags.ts');

/**
 * Single words so common in the guides that marking them would underline every paragraph; a
 * reader knows them, and the glossary still has them. Acronyms, words of several parts and the
 * words leyyo gives its own meaning (portion, pair, FQN, ASL, baggage, URN, ...) stay marked.
 */
const COMMON = new Set(
  (
    'event message job run route handler record state node port header query command request rule ' +
    'mode kind context host area module package domain view relation cache broker topic stream signal ' +
    'claim task flow field body frame room label span trace metric counter pod upload bucket index join ' +
    'filter cursor schema transaction pipeline transport config settings literal enum format validator ' +
    'pipe decorator lifecycle ready drain shutdown bootstrap seed migration origin commit replay retry ' +
    'timeout backoff priority worker dispatcher consumer producer listener controller resolver endpoint ' +
    'payload envelope session secret hash signature certificate role permission grant policy scope gate ' +
    'principal caller credential remote contract unit middleware check interceptor injectable guard ' +
    'provider entity repository registry manifest fork stdout logger stack probe redis prompt embedding ' +
    'facet refund checkout bounce cast serialization validation authentication authorization webhook ' +
    'workflow saga relay lease park overlap jitter fallback mutation subscription subject exchange ' +
    'partition offset rebalance fan-out inbox ordering version sharding upsert purge revision tenant ' +
    'isolation cascade denormalization rest graphql websocket mqtt sms ttl hub components operation instance ' +
    'generic channel transition preset paging ranking similarity expiration scheduler throttle debounce ' +
    'container wildcard severity subscriber publisher gateway escalation linting fixture replica driver move ' +
    'sql nestjs'
  ).split(' '),
);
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

async function main() {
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
  const tags = [
    ...new Set([...fs.readFileSync(TAGS, 'utf8').matchAll(/(?:type|interface) ([A-Z][A-Za-z0-9]*)/g)].map((m) => m[1])),
  ].sort();
  const text = `${JSON.stringify({ source: 'leyyo/common-mono docs/glossary.md', terms, tags }, null, 2)}\n`;
  await writeHints(terms, isCheck);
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

/**
 * The words a page marks on its first mention (public/glossary-hints.js): the leyyo words and the
 * backend words of `src/data/glossary/*.ts`, each with its anchor on /glossary/ and its meaning,
 * the longest first so `cache invalidation` wins over `cache`.
 */
async function hintsOf(terms) {
  const { GLOSSARY_DOMAINS } = await import(path.join(SITE, 'src', 'data', 'glossary.terms.ts'));
  const anchors = new Set();
  const idOf = (term) => {
    const base =
      term.toLowerCase().replace(/[`@]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'term';
    return base;
  };
  const byWord = new Map();
  const put = (word, id, meaning) => {
    const key = word.toLowerCase();
    if (byWord.has(key)) return;
    const plain = word.replace(/[`]/g, '');
    if (!/\s|[-/.@]/.test(plain) && COMMON.has(key)) return;
    if (plain.length < 3) return;
    byWord.set(key, { word: plain, id, meaning: meaning.length > 220 ? `${meaning.slice(0, 217)}…` : meaning });
  };
  for (const t of terms) {
    anchors.add(t.id);
    put(t.term, t.id, t.meaning);
  }
  for (const d of GLOSSARY_DOMAINS) {
    for (const t of d.terms) {
      const id = idOf(t.term);
      put(t.term, id, t.meaning);
      for (const a of t.aliases ?? []) put(a, id, t.meaning);
    }
  }
  return [...byWord.values()]
    .filter((h) => !/[()]/.test(h.word))
    .sort((a, b) => b.word.length - a.word.length);
}

async function writeHints(terms, isCheck) {
  const text = `${JSON.stringify(await hintsOf(terms))}\n`;
  if (isCheck) {
    if (!fs.existsSync(HINTS) || fs.readFileSync(HINTS, 'utf8') !== text) {
      console.error('public/glossary-hints.json is not up to date: run node commands/glossary.cjs');
      process.exitCode = 1;
    }
    return;
  }
  fs.writeFileSync(HINTS, text);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
