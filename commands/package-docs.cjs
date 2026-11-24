'use strict';

/**
 * Copies the docs of every published package (`dist/llms.md`, written by `leyyo-build manifest`)
 * to `public/p-<name>.md` (`@leyyo/core` -> `/p-core.md`), so the site serves them as they were
 * published and `commands/llms.cjs` lists them in `llms.txt` (site-8). The packages are those of
 * `src/data/packages.generated.json`; the docs are the ones of the version built in the sibling
 * repositories under `~/projects/leyyo`, and each names its version in its first line. Run by hand
 * after a republish; the Cloudflare build only reads the copies.
 *
 *   node commands/package-docs.cjs           copies the docs, removes those of packages that left
 *   node commands/package-docs.cjs --check   exits 1 when a copy is missing, out of date or left over
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, workspaces } = require('./catalog.cjs');

const PUBLIC = path.join(SITE, 'public');
const PREFIX = 'p-';
const isCheck = process.argv.includes('--check');

/** The file name of a package's copy: `@leyyo/core` -> `p-core.md`. */
const fileOf = (name) => `${PREFIX}${name.replace(/^@leyyo\//, '')}.md`;

function main() {
  const listed = require(path.join(SITE, 'src/data/packages.generated.json'));
  const names = listed.repos.flatMap((r) => r.packages.map((p) => p.name));
  const folders = workspaces();
  const problems = [];
  const wanted = new Set();
  let changed = 0;
  for (const name of names) {
    const folder = folders.get(name);
    const source = folder === undefined ? undefined : path.join(folder, 'dist', 'llms.md');
    if (source === undefined || !fs.existsSync(source)) {
      problems.push(`${name}: no dist/llms.md (build it with @leyyo/build ^2.0.32)`);
      continue;
    }
    const file = path.join(PUBLIC, fileOf(name));
    wanted.add(path.basename(file));
    const text = fs.readFileSync(source, 'utf8');
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined;
    if (old === text) continue;
    changed += 1;
    if (isCheck) problems.push(`${path.relative(SITE, file)} is out of date (npm run package-docs:generate)`);
    else fs.writeFileSync(file, text);
  }
  for (const entry of fs.readdirSync(PUBLIC)) {
    if (!entry.startsWith(PREFIX) || !entry.endsWith('.md') || wanted.has(entry)) continue;
    changed += 1;
    if (isCheck) problems.push(`public/${entry} belongs to no package (npm run package-docs:generate)`);
    else fs.rmSync(path.join(PUBLIC, entry));
  }
  for (const p of problems) console.error(p);
  if (problems.length > 0) process.exitCode = 1;
  if (!isCheck) console.log(`package docs: ${wanted.size} packages, ${changed} files changed`);
}

main();
