'use strict';
/**
 * The ledger of what the platform removed (site-28): `src/data/removed.json`, committed. A page
 * whose object, environment key or developer error key is gone from the generated data stays on
 * the site with "removed in <package> <version>" (or "moved to ..."), since services on older
 * versions still print its address. The generators call `track` with the list they wrote last
 * time and the one they write now; what is gone is added to the ledger with its last form, and what
 * comes back is taken out of it.
 *
 * The version is the one of the package in the local repositories when the generator notices the
 * removal, so the generators run after the package with the change is published (its version
 * raised), as they do for every other change.
 *
 * A package that is missing from the local repositories (not built, or not checked out) is not a
 * removal: its entries stay out of the ledger and the generator stops, naming it, unless it is
 * given with `--gone <package>` (a package dropped on purpose).
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, LEYYO } = require('./catalog.cjs');

const LEDGER = path.join(SITE, 'src', 'data', 'removed.json');

/** The ledger, `{ objects, envKeys, errorKeys }`, each sorted by its key. */
function load() {
  const empty = { objects: [], envKeys: [], errorKeys: [] };
  if (!fs.existsSync(LEDGER)) return empty;
  return { ...empty, ...JSON.parse(fs.readFileSync(LEDGER, 'utf8')) };
}

/** The text of the ledger as it is written. */
function textOf(ledger) {
  return `${JSON.stringify(ledger, null, 2)}\n`;
}

/** The packages given with `--gone <package>`. */
function gonePackages(argv) {
  const out = new Set();
  argv.forEach((a, i) => {
    if (a === '--gone' && argv[i + 1] !== undefined) out.add(argv[i + 1]);
  });
  return out;
}

/**
 * The versions of the `@leyyo/*` packages in the local repositories (a repository's root and its
 * `workspaces/*`), built or not.
 */
function packageVersions() {
  const map = new Map();
  for (const repo of fs.readdirSync(LEYYO, { withFileTypes: true })) {
    if (!repo.isDirectory() || repo.name.startsWith('.') || repo.name === 'node_modules') continue;
    const root = path.join(LEYYO, repo.name);
    const ws = path.join(root, 'workspaces');
    const dirs = [root, ...(fs.existsSync(ws) ? fs.readdirSync(ws).map((w) => path.join(ws, w)) : [])];
    for (const dir of dirs) {
      const file = path.join(dir, 'package.json');
      if (!fs.existsSync(file)) continue;
      const { name, version } = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (typeof name === 'string' && name.startsWith('@leyyo/') && !map.has(name)) map.set(name, version);
    }
  }
  return map;
}

/**
 * Updates one list of the ledger.
 * @param {object} options
 * @param {object[]} options.list The entries of the ledger of this kind.
 * @param {object[]} options.before What the generator wrote last time.
 * @param {object[]} options.now What it writes now.
 * @param {(x: object) => string} options.keyOf The key of an entry (its FQN, its name).
 * @param {(x: object) => string | undefined} options.packageOf The package of an entry.
 * @param {(gone: object, now: object[]) => string | undefined} [options.movedTo] The key of the
 * entry that took its place, when one did.
 * @param {Map<string, string>} options.versions The versions of the local packages
 * (`packageVersions()`).
 * @param {Set<string>} options.gone The packages dropped on purpose.
 * @param {string[]} options.problems Where a package that is missing is reported.
 * @returns {object[]} The new list, sorted.
 */
function track({ list, before, now, keyOf, packageOf, movedTo, versions, gone, problems }) {
  const nowKeys = new Set(now.map(keyOf));
  const kept = list.filter((x) => !nowKeys.has(x.key));
  const known = new Set(kept.map((x) => x.key));
  for (const last of before) {
    const key = keyOf(last);
    if (nowKeys.has(key) || known.has(key)) continue;
    const pkg = packageOf(last);
    const version = pkg === undefined ? undefined : versions.get(pkg);
    if (pkg !== undefined && version === undefined && !gone.has(pkg)) {
      problems.push(
        `${key}: its package ${pkg} is not in the local repositories; build it, or record it as removed with --gone ${pkg}`,
      );
      continue;
    }
    const moved = movedTo?.(last, now);
    kept.push({
      key,
      package: pkg,
      removedIn: version ?? 'its last version',
      ...(moved === undefined ? {} : { movedTo: moved }),
      last,
    });
    known.add(key);
  }
  return kept.sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * Writes the ledger, or in a check fails when it is out of date.
 * @returns {boolean} Whether it is up to date or was written.
 */
function save(ledger, isCheck, problems) {
  const text = textOf(ledger);
  const old = fs.existsSync(LEDGER) ? fs.readFileSync(LEDGER, 'utf8') : textOf(load());
  if (isCheck) {
    if (old !== text) problems.push(`${path.relative(SITE, LEDGER)} is out of date`);
    return old === text;
  }
  if (old !== text || !fs.existsSync(LEDGER)) fs.writeFileSync(LEDGER, text);
  return true;
}

module.exports = { LEDGER, load, track, save, gonePackages, packageVersions };
