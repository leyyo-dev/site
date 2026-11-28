'use strict';

/**
 * Writes the list of the published packages of leyyo (`src/data/packages.generated.json`), grouped
 * by the repository (monorepo) they live in, for the packages page. Run by hand on a developer
 * machine, from the site's folder, after the sibling repositories under `~/projects/leyyo` are
 * built; the Cloudflare build only reads the generated file.
 *
 *   node commands/packages.cjs           writes the file
 *   node commands/packages.cjs --check   exits 1 when the file is out of date
 *
 * A package is listed when it is a component (`x-be-component`, `x-js-component`,
 * `x-nj-component`, `x-ng-component` in its keywords) and not private: applications, examples and
 * monorepo roots are left out. Versions are not written, so the file only changes when a package
 * is added, removed, renamed or described anew. `stability` is the keyword `stable` or
 * `experimental` of the package (common-222; `null` without one); it is left out of the tags.
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, workspaces, writeOrCheck } = require('./catalog.cjs');

const COMPONENTS = ['x-be-component', 'x-js-component', 'x-nj-component', 'x-ng-component'];
/** The keywords that say what a package promises (common-222). */
const STABILITIES = ['stable', 'experimental'];
const LEYYO = path.resolve(SITE, '..');

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

/** The repositories and their published packages, sorted by name. */
function collect() {
  const repos = new Map();
  for (const [name, folder] of workspaces()) {
    const pkg = readJson(path.join(folder, 'package.json'));
    const keywords = Array.isArray(pkg.keywords) ? pkg.keywords : [];
    const type = keywords.find((k) => COMPONENTS.includes(k));
    if (pkg.private === true || type === undefined) continue;
    const repo = path.relative(LEYYO, folder).split(path.sep)[0];
    const rootFile = path.join(LEYYO, repo, 'package.json');
    const root = fs.existsSync(rootFile) ? readJson(rootFile) : {};
    const entry = repos.get(repo) ?? {
      repo,
      description: typeof root.description === 'string' ? root.description : '',
      packages: [],
    };
    entry.packages.push({
      name,
      description: typeof pkg.description === 'string' ? pkg.description : '',
      type,
      stability: STABILITIES.find((s) => keywords.includes(s)) ?? null,
      tags: keywords.filter(
        (k) => !k.startsWith('x-') && k !== 'leyyo' && k !== 'typescript' && !STABILITIES.includes(k),
      ),
    });
    repos.set(repo, entry);
  }
  return [...repos.values()]
    .map((r) => ({ ...r, packages: r.packages.sort((a, b) => a.name.localeCompare(b.name)) }))
    .sort((a, b) => a.repo.localeCompare(b.repo));
}

function main(args) {
  const repos = collect();
  const text = `${JSON.stringify({ repos }, null, 2)}\n`;
  const file = path.join(SITE, 'src', 'data', 'packages.generated.json');
  if (!writeOrCheck(file, text, args.includes('--check'), 'packages:generate')) return;
  const count = repos.reduce((n, r) => n + r.packages.length, 0);
  console.log(`${count} packages in ${repos.length} repositories`);
}

main(process.argv.slice(2));
