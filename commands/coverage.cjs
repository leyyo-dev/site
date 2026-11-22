'use strict';

/**
 * How much of what the packages offer the site names: every name a published `@leyyo/*` package
 * exports from its entry points (functions, instances, classes, decorators, types, config and
 * settings classes, errors), and whether a page or a curated file of the site writes it. A name
 * the site never writes is a feature nobody can read about. Run by hand on a developer machine,
 * from the site's folder, after the sibling repositories are built (their `dist/`).
 *
 *   node commands/coverage.cjs                    the summary per repository
 *   node commands/coverage.cjs <repo|package>...  the names each one lacks (`server-mono`, `@leyyo/server`)
 *   node commands/coverage.cjs --json             everything, as JSON
 *
 * `commands/coverage.ignore.json` lists patterns of names that need no words of their own, each
 * with its reason (the setup and options types of every driver, internal types).
 *
 * The site's text is its pages (`src/pages`, `src/content`) and its curated data (`src/data/*.ts`,
 * `src/data/cli/*.ts`); generated files are left out, so a name listed only by a catalog the build
 * makes from the manifests (an error class in the error catalog) counts as not written.
 */

const fs = require('node:fs');
const path = require('node:path');
const { workspaces } = require('./catalog.cjs');

const SITE = path.resolve(__dirname, '..');

/** The text of every page and curated file of the site. */
function siteText() {
  const files = [];
  const walk = (dir, test) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full, test);
      else if (test(e.name)) files.push(full);
    }
  };
  walk(path.join(SITE, 'src', 'pages'), (n) => /\.(astro|md|mdx)$/.test(n));
  walk(path.join(SITE, 'src', 'content'), (n) => /\.(md|mdx)$/.test(n));
  walk(path.join(SITE, 'src', 'data'), (n) => n.endsWith('.ts'));
  return files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
}

/** The `.d.ts` files of a package's entry points (`exports`, else `types`), `testing` left out. */
function entriesOf(dir) {
  const json = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const out = new Set();
  const add = (value) => {
    if (typeof value === 'string' && value.endsWith('.d.ts')) out.add(path.join(dir, value));
  };
  const exp = json.exports;
  if (exp !== undefined && typeof exp === 'object') {
    for (const [key, value] of Object.entries(exp)) {
      if (/testing|editor|cli/.test(key)) continue;
      if (typeof value === 'object' && value !== null) add(value.types);
    }
  }
  add(json.types);
  if (out.size === 0 && fs.existsSync(path.join(dir, 'dist', 'index.d.ts'))) out.add(path.join(dir, 'dist', 'index.d.ts'));
  return [...out].filter((f) => fs.existsSync(f));
}

/** The names a declaration file exports, following `export ... from './x.js'` into the package. */
function exportsOf(file, seen = new Set()) {
  if (seen.has(file) || !fs.existsSync(file)) return [];
  seen.add(file);
  const text = fs.readFileSync(file, 'utf8');
  const names = [];
  for (const m of text.matchAll(/export\s+(?:declare\s+)?(?:abstract\s+)?(const|let|function|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g)) {
    names.push({ name: m[2], kind: m[1] });
  }
  for (const m of text.matchAll(/export\s+(type\s+)?\{([^}]*)\}(?:\s+from\s+['"]([^'"]+)['"])?/g)) {
    for (const part of m[2].split(',')) {
      const p = part.trim().replace(/^type\s+/, '');
      if (p === '') continue;
      const name = (p.split(/\s+as\s+/)[1] ?? p).trim();
      if (name === 'default') continue;
      names.push({ name, kind: m[1] !== undefined || /^type\s/.test(part.trim()) ? 'type' : 'value' });
    }
  }
  for (const m of text.matchAll(/export\s+\*\s+from\s+['"]([^'"]+)['"]/g)) {
    if (!m[1].startsWith('.')) continue;
    const next = path.resolve(path.dirname(file), m[1]).replace(/\.js$/, '.d.ts');
    names.push(...exportsOf(next.endsWith('.d.ts') ? next : `${next}.d.ts`, seen));
  }
  return names;
}

function main() {
  const args = process.argv.slice(2);
  const isJson = args.includes('--json');
  const wanted = args.filter((a) => !a.startsWith('--'));
  const text = siteText();
  const ignoreFile = path.join(__dirname, 'coverage.ignore.json');
  const ignored = fs.existsSync(ignoreFile)
    ? JSON.parse(fs.readFileSync(ignoreFile, 'utf8')).patterns.map((p) => new RegExp(p.pattern))
    : [];
  const isIgnored = (name) => ignored.some((re) => re.test(name));
  const written = (name) => new RegExp(`(^|[^\\w$])${name.replace(/\$/g, '\\$')}([^\\w$]|$)`).test(text);
  // A name a catalog of the site lists (an error class, a config section) is listed, not explained.
  const catalogText = fs.readFileSync(path.join(SITE, 'src', 'data', 'catalogs.generated.json'), 'utf8');
  const listed = (name) => catalogText.includes(`"${name}"`) || catalogText.includes(`.${name}"`);
  const rows = [];
  for (const [pkg, dir] of workspaces()) {
    const json = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (json.private === true) continue;
    const repo = path.relative(path.resolve(SITE, '..'), dir).split(path.sep)[0];
    const seen = new Map();
    for (const entry of entriesOf(dir)) for (const e of exportsOf(entry)) if (!seen.has(e.name) && !isIgnored(e.name)) seen.set(e.name, e.kind);
    const names = [...seen].map(([name, kind]) => ({ name, kind, isWritten: written(name), isListed: listed(name) }));
    rows.push({ repo, package: pkg, total: names.length, missing: names.filter((n) => !n.isWritten) });
  }
  if (isJson) {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return;
  }
  if (wanted.length > 0) {
    for (const r of rows.filter((x) => wanted.includes(x.repo) || wanted.includes(x.package))) {
      const values = r.missing.filter((m) => m.kind !== 'type' && m.kind !== 'interface' && !m.isListed);
      const catalogOnly = r.missing.filter((m) => m.isListed);
      const types = r.missing.filter((m) => m.kind === 'type' || m.kind === 'interface');
      console.log(`\n${r.package} (${r.repo}): ${r.total - r.missing.length} of ${r.total} written`);
      if (values.length > 0) console.log(`  not written: ${values.map((m) => m.name).join(', ')}`);
      if (catalogOnly.length > 0) console.log(`  only in a catalog: ${catalogOnly.map((m) => m.name).join(', ')}`);
      if (types.length > 0) console.log(`  types not written: ${types.map((m) => m.name).join(', ')}`);
    }
    return;
  }
  const byRepo = new Map();
  for (const r of rows) {
    const x = byRepo.get(r.repo) ?? { total: 0, missing: 0, values: 0, packages: 0 };
    x.total += r.total;
    x.missing += r.missing.length;
    x.values += r.missing.filter((m) => m.kind !== 'type' && m.kind !== 'interface' && !m.isListed).length;
    x.packages += 1;
    byRepo.set(r.repo, x);
  }
  const all = [...byRepo].sort((a, b) => b[1].values - a[1].values);
  console.log('repository                packages  names  written  not written (values, not in a catalog)');
  for (const [repo, x] of all) {
    const pct = x.total === 0 ? 100 : Math.round(((x.total - x.missing) / x.total) * 100);
    console.log(`${repo.padEnd(26)}${String(x.packages).padStart(8)}${String(x.total).padStart(7)}${`${pct}%`.padStart(9)}  ${x.missing} (${x.values})`);
  }
  const total = rows.reduce((s, r) => s + r.total, 0);
  const missing = rows.reduce((s, r) => s + r.missing.length, 0);
  console.log(`\n${rows.length} packages, ${total} exported names, ${total - missing} written on the site (${Math.round(((total - missing) / total) * 100)}%)`);
}

main();
