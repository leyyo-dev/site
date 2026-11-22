'use strict';

/**
 * Writes the data of the standards page (`src/data/standards.generated.json`) from the catalog of
 * external standards, leyyo/common-mono's `docs/standards.md`: each row (rule, description,
 * packages) with its group (`src/data/standards.groups.ts`), the repository of each package (from
 * `src/data/packages.generated.json`, for the link to the packages page) and the number of `@see`
 * tags that name the rule in the sources of the leyyo repositories. Run by hand on a developer
 * machine, from the site's folder; the Cloudflare build only reads the generated file.
 *
 *   node commands/standards.cjs           writes the file
 *   node commands/standards.cjs --check   exits 1 when the file is out of date
 */

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SITE = path.resolve(__dirname, '..');
const LEYYO = path.resolve(SITE, '..');
const CATALOG = path.join(LEYYO, 'common-mono', 'docs', 'standards.md');
const OUT = path.join(SITE, 'src', 'data', 'standards.generated.json');
const SKIP = new Set(['node_modules', 'dist', 'coverage', '.git', '_backup', 'site']);

/** The rows of the catalog's table. */
function rowsOf(text) {
  const rows = [];
  for (const line of text.split('\n')) {
    if (!line.startsWith('|') || /^\|\s*-/.test(line) || line.startsWith('| Rule')) continue;
    const cells = line.replace(/^\|/, '').replace(/\|\s*$/, '').split(' | ').map((c) => c.trim());
    if (cells.length < 3) continue;
    rows.push({
      rule: cells[0],
      description: cells[1],
      packages: cells[2].split(/[;,]\s*/).map((p) => p.trim()).filter((p) => p !== ''),
    });
  }
  return rows;
}

/** Every `.ts` file under the `src` folders of the leyyo repositories. */
function sourcesOf(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourcesOf(full, out);
    else if (entry.name.endsWith('.ts') && full.includes(`${path.sep}src${path.sep}`)) out.push(full);
  }
  return out;
}

/** The text an `@see` writes for a rule: its name without a parenthesis (`gRPC-Web`, `ISO 8601`). */
const seeKeyOf = (rule) => rule.replace(/\s*\(.*\)$/, '').trim();

async function main() {
  const isCheck = process.argv.includes('--check');
  const rows = rowsOf(fs.readFileSync(CATALOG, 'utf8'));
  const { STANDARDS_GROUPS } = await import(pathToFileURL(path.join(SITE, 'src', 'data', 'standards.groups.ts')).href);
  const problems = [];
  const groupOf = new Map();
  for (const g of STANDARDS_GROUPS) {
    for (const rule of g.rules) {
      if (groupOf.has(rule)) problems.push(`${rule}: in two groups`);
      groupOf.set(rule, g.id);
    }
  }
  const known = new Set(rows.map((r) => r.rule));
  for (const rule of groupOf.keys()) if (!known.has(rule)) problems.push(`${rule}: a group names it, the catalog lacks it`);
  for (const r of rows) if (!groupOf.has(r.rule)) problems.push(`${r.rule}: no group in src/data/standards.groups.ts`);

  const packages = JSON.parse(fs.readFileSync(path.join(SITE, 'src', 'data', 'packages.generated.json'), 'utf8'));
  const repoOf = new Map();
  for (const repo of packages.repos ?? []) {
    for (const p of repo.packages ?? []) repoOf.set(String(p.name).replace(/^@leyyo\//, ''), repo.repo);
  }

  const counts = new Map(rows.map((r) => [r.rule, 0]));
  const keys = rows.map((r) => ({ rule: r.rule, key: seeKeyOf(r.rule) })).sort((a, b) => b.key.length - a.key.length);
  for (const file of sourcesOf(LEYYO)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const m of text.matchAll(/@see\s+([^\n*]+)/g)) {
      const said = m[1].trim();
      const hit = keys.find((k) => said === k.key || said.startsWith(`${k.key} `) || said.startsWith(`${k.key},`) || said.startsWith(`${k.key}:`));
      if (hit !== undefined) counts.set(hit.rule, (counts.get(hit.rule) ?? 0) + 1);
    }
  }

  const data = {
    collected: (/Collected on (\d{4}-\d{2}-\d{2})/.exec(fs.readFileSync(CATALOG, 'utf8')) ?? [])[1] ?? null,
    rows: rows.map((r) => ({
      ...r,
      group: groupOf.get(r.rule) ?? null,
      packages: r.packages.map((name) => ({ name, repo: repoOf.get(name) ?? null })),
      sees: counts.get(r.rule) ?? 0,
    })),
  };
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    console.error(`${problems.length} problem(s)`);
    process.exitCode = 1;
    return;
  }
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (isCheck) {
    const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (old !== text) {
      console.error('src/data/standards.generated.json is out of date (npm run standards:generate)');
      process.exitCode = 1;
    } else console.log(`${rows.length} standards: up to date`);
    return;
  }
  fs.writeFileSync(OUT, text);
  console.log(`wrote ${rows.length} standards in ${STANDARDS_GROUPS.length} groups into ${path.relative(SITE, OUT)}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
