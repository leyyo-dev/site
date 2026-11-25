'use strict';
/**
 * Writes `src/data/real-runs.generated.json`, the last run of each package against a real server or
 * account that `/package-status/` shows (site-33), from the committed `docs/real-runs.json` of every
 * leyyo repository. A suite that ran against something real adds a line there when it passes (or
 * fails); the site keeps the newest line of each package and target. Run by hand, like the catalogs.
 *
 *   node commands/real-runs.cjs            writes the file
 *   node commands/real-runs.cjs --check    exits 1 when the file is out of date
 *
 * The file of a repository:
 *   { "runs": [ { "package": "@leyyo/graphdb-neptune", "target": "Amazon Neptune 1.4",
 *     "kind": "account", "date": "2026-11-25", "result": "pass", "tests": 41 } ] }
 * - kind: `account` (a cloud service or a paid plan), `server` (a real server the team runs),
 *   `container` (the image of the Docker catalog), `emulator` (an emulator of a cloud service)
 * - result: `pass` or `fail`; date: YYYY-MM-DD; tests: optional, the number of tests that ran
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, LEYYO, writeOrCheck } = require('./catalog.cjs');

const OUT = path.join(SITE, 'src', 'data', 'real-runs.generated.json');
const KINDS = new Set(['account', 'server', 'container', 'emulator']);
const RESULTS = new Set(['pass', 'fail']);

function main(isCheck) {
  const latest = new Map();
  const problems = [];
  for (const repo of fs.readdirSync(LEYYO, { withFileTypes: true })) {
    if (!repo.isDirectory() || repo.name.startsWith('.') || repo.name === 'site') continue;
    const file = path.join(LEYYO, repo.name, 'docs', 'real-runs.json');
    if (!fs.existsSync(file)) continue;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      problems.push(`${repo.name}/docs/real-runs.json is not JSON (${e.message})`);
      continue;
    }
    for (const [i, r] of (data.runs ?? []).entries()) {
      const where = `${repo.name}/docs/real-runs.json runs[${i}]`;
      if (typeof r.package !== 'string' || typeof r.target !== 'string') problems.push(`${where}: package and target are required`);
      else if (!KINDS.has(r.kind)) problems.push(`${where}: kind is one of ${[...KINDS].join(', ')}`);
      else if (!RESULTS.has(r.result)) problems.push(`${where}: result is pass or fail`);
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date ?? '')) problems.push(`${where}: date is YYYY-MM-DD`);
      else {
        const key = `${r.package}|${r.target}`;
        const known = latest.get(key);
        if (known === undefined || known.date < r.date) {
          latest.set(key, {
            package: r.package,
            target: r.target,
            kind: r.kind,
            date: r.date,
            result: r.result,
            ...(typeof r.tests === 'number' ? { tests: r.tests } : {}),
            repo: repo.name,
          });
        }
      }
    }
  }
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    process.exitCode = 1;
    return;
  }
  // By package: its targets, newest first.
  const out = {};
  for (const r of [...latest.values()].sort((a, b) => a.package.localeCompare(b.package) || b.date.localeCompare(a.date) || a.target.localeCompare(b.target))) {
    const { package: pkg, ...run } = r;
    (out[pkg] ??= []).push(run);
  }
  const text = `${JSON.stringify(out, null, 2)}\n`;
  if (!writeOrCheck(OUT, text, isCheck, 'real-runs:generate')) return;
  console.log(`${isCheck ? 'up to date' : `wrote ${path.relative(SITE, OUT)}`}: ${Object.keys(out).length} packages with real runs`);
}

main(process.argv.includes('--check'));
