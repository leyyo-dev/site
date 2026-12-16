'use strict';

/**
 * Writes `src/data/deprecations.generated.json`, the data of the deprecated objects page
 * (`/deprecations/`, site-28) and of the deprecated marks of the catalogs, and the `ledger` list of
 * `src/data/removed.json`, from the built packages of every leyyo repository (`workspaces()` of
 * `catalog.cjs`, the folders the examples link; the example repositories are left out). Run by
 * hand on a developer machine, from the site's folder, after the packages are built; the
 * Cloudflare build only reads the generated files.
 *
 *   node commands/deprecations.cjs            writes the files
 *   node commands/deprecations.cjs --check    exits 1 when one is out of date
 *
 * The source of a package is its ledger, `dist/leyyo.removed.json` (written by `leyyo-build
 * manifest` of `@leyyo/build` from the committed `leyyo.removed.json`):
 *
 * - its `deprecated` gives the deprecated objects of the package; the file, the line, the days and
 *   the JSDoc mark come from the `deprecations` of its manifest (`dist/leyyo.manifest.json`). An
 *   object with only the JSDoc tag is not in the ledger (it has no versions); it is taken from the
 *   manifest, so the page still shows the mark that is missing.
 * - its `removed` gives the objects that a version of the package removed: `ledger` of
 *   `src/data/removed.json`, one row per object, `{ key, package, removedIn, last }`, `last` being
 *   the ledger's entry. The rows of a package that is not built here stay as they are; the tools of
 *   the packages never prune `removed`, so neither does the site.
 *
 * A package without a ledger (built before `@leyyo/build` wrote one, or one that never deprecated
 * anything) falls back to the `deprecations` of its manifest, and adds no removed rows; a
 * manifest without that list adds nothing. While no package has removed rows, `removed.json` keeps
 * no `ledger` key at all.
 *
 * Each deprecation is a `ManifestDeprecation` of `@leyyo/cli-manifest` with its package and
 * repository: a class or a public member (`@Deprecated` of `@leyyo/core`, the JSDoc `@deprecated`
 * tag, or both), a value of a literal or an enum (`<FQN>#<value>`), an old config key of `@Alias`
 * (`<config FQN>.<field>#<KEY>`).
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, LEYYO, publicWorkspaces, writeOrCheck, fail } = require('./catalog.cjs');
const removedLedger = require('./removed.cjs');

const GENERATED = path.join(SITE, 'src', 'data', 'deprecations.generated.json');
/** Repositories whose packages are examples, not part of the platform (as `manifestEntries`). */
const EXAMPLE_REPOS = new Set(['playbook-mono', 'samples-mono']);
/** The parts of a deprecation the page shows, in the order they are written. */
const PARTS = ['since', 'removeIn', 'use', 'deprecatedAt', 'sunset'];
/** The parts of a ledger entry, in the order `@leyyo/build` writes them. */
const LEDGER_PARTS = ['since', 'removeIn', 'use'];

/** The JSON of `file`, or `undefined` when it is missing. */
function readJson(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : undefined;
}

/** The ledger of a package folder, `{ deprecated, removed }`, or `undefined` without one. */
function ledgerOf(folder) {
  const json = readJson(path.join(folder, 'dist', 'leyyo.removed.json'));
  if (json === undefined) return undefined;
  return {
    deprecated: Array.isArray(json.deprecated) ? json.deprecated : [],
    removed: Array.isArray(json.removed) ? json.removed : [],
  };
}

/** A row of the page from a manifest's deprecation (and the ledger's entry, when there is one). */
function entryOf(d, ledgerEntry, pkg, repo, folder) {
  const entry = { fqn: d.fqn, kind: d.kind, package: pkg, repo };
  const source = ledgerEntry ?? d;
  for (const part of PARTS) {
    const value = LEDGER_PARTS.includes(part) ? source[part] : d[part];
    if (typeof value === 'string') entry[part] = value;
  }
  if (typeof d.file === 'string') {
    entry.file = path
      .relative(path.join(LEYYO, repo), path.join(folder, d.file))
      .split(path.sep)
      .join('/');
    entry.line = d.line;
  }
  entry.isDecorated = ledgerEntry !== undefined || d.isDecorated === true;
  if (typeof d.isTagged === 'boolean') entry.isTagged = d.isTagged;
  return entry;
}

/** The FQN and kind of an entry, as one key. */
const idOf = (d) => `${d.fqn}\n${d.kind}`;

/**
 * The deprecations and the removed objects of every built package: `{ deprecations, removed }`,
 * the deprecations sorted by FQN, then kind, then package; `removed` by package (only the packages
 * with a ledger), each `{ removedIn?, fqn, kind, ... }` as the ledger wrote it.
 */
function collect(map) {
  const list = [];
  const removed = new Map();
  for (const [pkg, folder] of map) {
    const repo = path.relative(LEYYO, folder).split(path.sep)[0];
    if (EXAMPLE_REPOS.has(repo)) continue;
    const manifest = readJson(path.join(folder, 'dist', 'leyyo.manifest.json'));
    const fromManifest = manifest?.deprecations ?? [];
    const ledger = ledgerOf(folder);
    if (ledger === undefined) {
      for (const d of fromManifest) list.push(entryOf(d, undefined, pkg, repo, folder));
      continue;
    }
    const byId = new Map(fromManifest.map((d) => [idOf(d), d]));
    for (const l of ledger.deprecated) {
      list.push(entryOf(byId.get(idOf(l)) ?? l, l, pkg, repo, folder));
    }
    // Only the JSDoc tag: not in the ledger, still a mark to show.
    for (const d of fromManifest) {
      if (d.isDecorated !== true) list.push(entryOf(d, undefined, pkg, repo, folder));
    }
    removed.set(pkg, { repo, rows: ledger.removed });
  }
  list.sort(
    (a, b) =>
      a.fqn.localeCompare(b.fqn, 'en') ||
      a.kind.localeCompare(b.kind, 'en') ||
      a.package.localeCompare(b.package, 'en'),
  );
  return { deprecations: list, removed };
}

/**
 * The `ledger` list of `src/data/removed.json`: the rows of the packages not built here as they
 * are, and the `removed` of every package with a ledger, sorted by key, then package.
 */
function ledgerRows(previous, removed) {
  const kept = previous.filter((r) => !removed.has(r.package));
  const rows = [...removed].flatMap(([pkg, { repo, rows: list }]) =>
    list.map((r) => {
      const last = { fqn: r.fqn, kind: r.kind };
      for (const part of LEDGER_PARTS) if (typeof r[part] === 'string') last[part] = r[part];
      last.package = pkg;
      last.repo = repo;
      return {
        key: r.fqn,
        package: pkg,
        removedIn: typeof r.removedIn === 'string' ? r.removedIn : 'its last version',
        last,
      };
    }),
  );
  return [...kept, ...rows].sort(
    (a, b) =>
      a.key.localeCompare(b.key, 'en') ||
      a.last.kind.localeCompare(b.last.kind, 'en') ||
      a.package.localeCompare(b.package, 'en'),
  );
}

function main() {
  const isCheck = process.argv.includes('--check');
  const { deprecations, removed } = collect(publicWorkspaces());
  const ledger = removedLedger.load();
  const rows = ledgerRows(ledger.ledger ?? [], removed);
  if (rows.length > 0) ledger.ledger = rows;
  else delete ledger.ledger;
  const problems = [];
  if (!removedLedger.save(ledger, isCheck, problems)) return fail(problems);
  const text = `${JSON.stringify({ deprecations }, null, 2)}\n`;
  if (!writeOrCheck(GENERATED, text, isCheck, 'deprecations:generate')) return;
  if (!isCheck) {
    console.log(
      `${path.relative(SITE, GENERATED)}: ${deprecations.length} deprecations; ` +
        `${removed.size} packages with a ledger, ${rows.length} removed objects in removed.json`,
    );
  }
}

if (require.main === module) main();

module.exports = { collect, ledgerRows };
