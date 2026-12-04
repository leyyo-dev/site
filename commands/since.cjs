'use strict';

/**
 * Writes `src/data/since.generated.json`, the data of the "since" marks of the catalogs and the
 * object pages (site-28): the version an object first appeared in, from the built packages of
 * every leyyo repository (`workspaces()` of `catalog.cjs`; the example repositories are left out).
 * Run by hand on a developer machine, from the site's folder, after the packages are built; the
 * Cloudflare build only reads the generated file.
 *
 *   node commands/since.cjs            writes the file
 *   node commands/since.cjs --check    exits 1 when it is out of date
 *
 * The source of a package is the `since` map of its manifest (`dist/leyyo.manifest.json`, written
 * by `leyyo-build manifest` of `@leyyo/build` from the committed `leyyo.since.json`): one entry per
 * FQN, `<class FQN>`, `<class FQN>.<member>` or `<literal FQN>#<value>`, each `major.minor.0`.
 *
 * Everything that existed when the map began is the baseline, `2.0.0`; the site prints a mark only
 * for another version ("since 2.1"; the user, 2026-12-04), so only those entries are kept. A
 * manifest without the map is from before it, and all of it is the baseline.
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, LEYYO, workspaces, writeOrCheck } = require('./catalog.cjs');

const GENERATED = path.join(SITE, 'src', 'data', 'since.generated.json');
/** Repositories whose packages are examples, not part of the platform (as `deprecations.cjs`). */
const EXAMPLE_REPOS = new Set(['playbook-mono', 'samples-mono']);
/** The version of everything that existed when the map began; never printed. */
const BASELINE = '2.0.0';

function main(isCheck) {
  const since = new Map();
  let packages = 0;
  for (const [, folder] of workspaces()) {
    const repo = path.relative(LEYYO, folder).split(path.sep)[0];
    if (EXAMPLE_REPOS.has(repo)) continue;
    const file = path.join(folder, 'dist', 'leyyo.manifest.json');
    if (!fs.existsSync(file)) continue;
    const map = JSON.parse(fs.readFileSync(file, 'utf8')).since;
    if (map === null || typeof map !== 'object') continue;
    packages += 1;
    for (const [fqn, version] of Object.entries(map)) {
      if (typeof version !== 'string' || version === BASELINE) continue;
      // Two packages that define one FQN: the earlier version is when it first appeared.
      const known = since.get(fqn);
      if (known === undefined || compare(version, known) < 0) since.set(fqn, version);
    }
  }
  const sorted = Object.fromEntries([...since].sort((a, b) => a[0].localeCompare(b[0])));
  const text = `${JSON.stringify({ baseline: BASELINE, since: sorted }, null, 2)}\n`;
  if (writeOrCheck(GENERATED, text, isCheck, 'since:generate') && !isCheck) {
    console.log(
      `wrote ${path.relative(SITE, GENERATED)}: ${since.size} objects after ${BASELINE}, ${packages} packages with a since map`,
    );
  }
}

/** Compares two `major.minor.patch` versions by their numbers. */
function compare(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  for (let index = 0; index < 3; index += 1) {
    if ((x[index] ?? 0) !== (y[index] ?? 0)) return (x[index] ?? 0) - (y[index] ?? 0);
  }
  return 0;
}

main(process.argv.includes('--check'));
