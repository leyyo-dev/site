'use strict';

/**
 * Writes `src/data/page-dates.generated.json`: for every page of the site with a file of its own
 * (`src/pages/<name>.astro`, `src/content/docs/<name>.mdx`; the pages made from a catalog, such
 * as `/e-<key>/`, have none), the day it was first published and the day it last changed. Shown
 * at the foot of each page (`src/components/PageDates.astro`) and, for the last week, on the home
 * page (`src/components/RecentPages.astro`).
 *
 * Read from the git history, never kept by hand:
 *
 * - published: the day of the first commit of the page's file;
 * - updated: the day (and `at`, the second, to put pages in order) of the last commit of the
 *   page's file or of a data file of its own: a file of `src/data/` the page imports that at most
 *   two pages import (`entity.curated.ts`, `entity.generated.json`), so a file every page shares
 *   (`versions.ts`), or one a component imports, never counts;
 * - a commit that changes more than 20 pages at once is a sweep (every decorator on its own line,
 *   a renamed word) and updates none of them;
 * - a file changed and not yet committed counts as changed today, so the file is right in the
 *   commit that carries the change. Run it before a commit; it is not part of `npm run check`,
 *   since a day that passes between the run and the commit would fail it.
 *
 * The title is the label of the page in the sidebar (`astro.config.mjs`, `src/data/groups.ts`),
 * else its name among the related pages; a measured topic gets "Measured: " in front, since its
 * label alone ("History") says too little outside its menu. A page without a title is left out
 * of the home page's list.
 *
 *   node commands/page-dates.cjs
 */

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { SITE } = require('./catalog.cjs');

const OUT = path.join(SITE, 'src', 'data', 'page-dates.generated.json');
const MAX_SHARED = 2;
/** A commit that changes more pages than this is a sweep (a style, a rename), not an edit of each. */
const MAX_SWEEP = 20;

const git = (...args) =>
  execFileSync('git', args, { cwd: SITE, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

/** `YYYY-MM-DD` of today, local. */
function today() {
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/**
 * The commits, oldest first: `{ day, at, files }`, `at` in seconds; then the files changed and
 * not yet committed as one commit of now.
 */
function commits() {
  const out = [];
  for (const line of git('log', '--reverse', '--format=@%cs %ct', '--name-only').split('\n')) {
    if (line.startsWith('@')) {
      const [day, at] = line.slice(1).split(' ');
      out.push({ day, at: Number(at), files: [] });
    } else if (line !== '') {
      out[out.length - 1].files.push(line);
    }
  }
  const dirty = git('status', '--porcelain')
    .split('\n')
    .map((l) => l.slice(3).trim())
    .filter((f) => f !== '');
  if (dirty.length > 0) out.push({ day: today(), at: Math.floor(Date.now() / 1000), files: dirty });
  return out;
}

/** The pages with a file of their own: `[address, file]`. */
function pages() {
  const out = [];
  for (const name of fs.readdirSync(path.join(SITE, 'src', 'pages'))) {
    if (!name.endsWith('.astro') || name.includes('[')) continue;
    const base = name.slice(0, -'.astro'.length);
    out.push([base === 'index' ? '/' : `/${base}/`, `src/pages/${name}`]);
  }
  for (const name of fs.readdirSync(path.join(SITE, 'src', 'content', 'docs'))) {
    const match = /^(.+)\.mdx?$/.exec(name);
    if (match === null) continue;
    out.push([match[1] === 'index' ? '/' : `/${match[1]}/`, `src/content/docs/${name}`]);
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}

/** The files of `src/data/` a page imports. */
function dataOf(file) {
  const text = fs.readFileSync(path.join(SITE, file), 'utf8');
  const out = [];
  for (const match of text.matchAll(/from\s+'((?:\.\.\/)+data\/[^']+)'/g)) {
    const base = `src/data/${match[1].replace(/^(?:\.\.\/)+data\//, '')}`;
    const found = [base, `${base}.ts`].find((f) => fs.existsSync(path.join(SITE, f)));
    if (found !== undefined) out.push(found);
  }
  return out;
}

/**
 * The titles by address: the label of the sidebar (`astro.config.mjs`, `src/data/groups.ts`),
 * else the name of the page among the related pages (`src/data/related.ts`).
 */
function titles() {
  const out = new Map();
  const text = (file) => fs.readFileSync(path.join(SITE, file), 'utf8');
  const unquote = (s) => s.slice(1, -1).replace(/\\(.)/g, '$1');
  const STRING = `('(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*")`;
  for (const match of text('src/data/related.ts').matchAll(new RegExp(`^\\s*'(/[a-z0-9-]+/)':\\s*${STRING},`, 'gm'))) {
    out.set(match[1], unquote(match[2]));
  }
  for (const file of ['src/data/groups.ts', 'astro.config.mjs']) {
    for (const object of text(file).matchAll(/\{[^{}]*\}/g)) {
      const label = new RegExp(`label:\\s*${STRING}`).exec(object[0]);
      const link = /(?:link:\s*'([^']+)'|slug:\s*'([^']+)')/.exec(object[0]);
      if (label === null || link === null) continue;
      const address = link[1] ?? `/${link[2]}/`;
      const isTopic = /^\/measured-/.test(address) && address !== '/measured-vs-nestjs/';
      out.set(address, (isTopic ? 'Measured: ' : '') + unquote(label[1]));
    }
  }
  out.set('/measured-vs-nestjs/', 'Measured against NestJS');
  return out;
}

function main() {
  const list = pages().map(([address, file]) => ({ address, file, data: dataOf(file) }));
  const uses = new Map();
  for (const page of list) {
    for (const file of new Set(page.data)) uses.set(file, (uses.get(file) ?? 0) + 1);
  }
  // A data file a component imports serves every page that component is on: shared.
  for (const name of fs.readdirSync(path.join(SITE, 'src', 'components'))) {
    if (!name.endsWith('.astro')) continue;
    for (const file of dataOf(`src/components/${name}`)) uses.set(file, MAX_SHARED + 1);
  }
  /** The pages a file belongs to: the page's own file, or a data file of its own. */
  const owners = new Map();
  for (const page of list) {
    const own = [page.file, ...page.data.filter((f) => uses.get(f) <= MAX_SHARED)];
    for (const file of own) owners.set(file, [...(owners.get(file) ?? []), page.address]);
  }
  const dates = new Map();
  for (const commit of commits()) {
    const touched = new Set(commit.files.flatMap((f) => owners.get(f) ?? []));
    const created = new Set(
      commit.files.filter((f) => owners.has(f) && /^src\/(pages|content)\//.test(f)).flatMap((f) => owners.get(f)),
    );
    for (const address of touched) {
      const known = dates.get(address);
      if (known === undefined) {
        // A page's own file comes first; a data file committed before its page does not publish it.
        if (created.has(address)) dates.set(address, { published: commit.day, updated: commit.day, at: commit.at });
      } else if (touched.size <= MAX_SWEEP) {
        known.updated = commit.day;
        known.at = commit.at;
      }
    }
  }
  const labels = titles();
  const out = {};
  for (const page of list) {
    const known = dates.get(page.address);
    if (known === undefined) continue;
    const title = labels.get(page.address);
    out[page.address] = { ...(title === undefined ? {} : { title }), ...known };
  }
  fs.writeFileSync(OUT, `${JSON.stringify({ pages: out }, null, 2)}\n`);
  console.log(`wrote ${path.relative(SITE, OUT)}: ${Object.keys(out).length} pages`);
}

main();
