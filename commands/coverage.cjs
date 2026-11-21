'use strict';

/**
 * Document coverage of the site: which public entries of the built manifests (validators, pipes,
 * errors, config sections, literals, decorators, ...) a page of the site names. Run by hand on a
 * developer machine, from the site's folder, after the sibling repositories are built.
 *
 *   node commands/coverage.cjs               a line per kind: named on a page / public
 *   node commands/coverage.cjs --list        and the entries no page names, by repository
 *   node commands/coverage.cjs --list error  only the entries of one kind
 *
 * An entry counts as named when its FQN, or its name as a whole word (four characters or more),
 * appears in a file of `src/` (pages, data, generated catalogs). The manifest knows only what has
 * a stereotype: plain exported functions and classes (`piiMasker`, `Either`) are not measured.
 * Samples are measured on their own: `npm run samples:coverage`.
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, workspaces, manifestEntries } = require('./catalog.cjs');

const SOURCES = /\.(ts|json|astro|md|mdx)$/;

/** Every file of `src/`, as one text. */
function siteText() {
  const walk = (dir) =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  return walk(path.join(SITE, 'src'))
    .filter((f) => SOURCES.test(f))
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n');
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether a page names the entry: its FQN, or its name as a whole word. */
function isNamed(entry, text) {
  if (entry.fqn !== undefined && text.includes(entry.fqn)) return true;
  return entry.name.length > 3 && new RegExp(`(?<![\\w.])@?${escape(entry.name)}(?!\\w)`).test(text);
}

/** Where an entry lives: its repository and workspace, or the folder of `@leyyo/core`. */
function placeOf(pkg, repo, entry) {
  if (pkg === '@leyyo/core') return `core/${(entry.file ?? '').split('/')[1] ?? '?'}`;
  return `${repo} ${pkg}`;
}

function main(args) {
  const isList = args.includes('--list');
  const kind = args.find((a) => !a.startsWith('--'));
  const text = siteText();
  const all = manifestEntries(workspaces()).map((x) => ({ ...x, isNamed: isNamed(x.entry, text) }));
  const kinds = new Map();
  for (const x of all) {
    const k = kinds.get(x.entry.kind) ?? { total: 0, named: 0 };
    k.total++;
    if (x.isNamed) k.named++;
    kinds.set(x.entry.kind, k);
  }
  const named = all.filter((x) => x.isNamed).length;
  const percent = all.length === 0 ? 0 : Math.round((named / all.length) * 100);
  console.log(`${named} of ${all.length} public entries are named on a page (${percent}%)`);
  for (const [k, v] of [...kinds].sort((a, b) => b[1].total - a[1].total)) {
    console.log(`${k.padEnd(12)} ${String(v.named).padStart(4)} / ${v.total}`);
  }
  if (!isList) return;
  const missing = all.filter((x) => !x.isNamed && (kind === undefined || x.entry.kind === kind));
  const places = new Map();
  for (const x of missing) {
    const place = placeOf(x.pkg, x.repo, x.entry);
    places.set(place, [...(places.get(place) ?? []), `${x.entry.kind} ${x.entry.name}`]);
  }
  console.log(`\n${missing.length} entries no page names${kind === undefined ? '' : ` (${kind})`}:`);
  for (const [place, names] of [...places].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`${place} (${names.length}): ${names.join(', ')}`);
  }
}

main(process.argv.slice(2));
