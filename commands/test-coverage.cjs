'use strict';
/**
 * Writes `src/data/test-coverage.generated.json`, the coverage of every package that
 * `/package-status/` shows (site-32), from `coverage/leyyo.coverage.json` of each package (written by `leyyo-build coverage` and `leyyo publish`; gitignored). The
 * package writes that file with `leyyo-build coverage` of `@leyyo/build` after its last build, from
 * the `json-summary` reporter of Vitest, next to `dist/leyyo.manifest.json`, so the numbers are those
 * of the version that was published. A package without the file shows no coverage (a publish that
 * builds again, `x:prepublish` or `mono-publish.cjs`, empties `dist` after the step). Run by hand on
 * a developer machine, like the catalogs.
 *
 *   node commands/test-coverage.cjs            writes the file
 *   node commands/test-coverage.cjs --check    exits 1 when the file is out of date
 *
 * The file of a package: `{ "version": "2.0.88", "total": { "lines": { "pct": 93.1 }, "statements":
 * { "pct": … }, "functions": { "pct": … }, "branches": { "pct": … } } }`; `total` is the sum of the
 * package's own files (the summary's file entries below the package's folder), never the `total`
 * block of Vitest's `coverage-summary.json`, which in a monorepo covers every workspace; each metric
 * also has `total`, `covered` and `skipped`, and only the percentages are kept here.
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, workspaces, writeOrCheck } = require('./catalog.cjs');

const OUT = path.join(SITE, 'src', 'data', 'test-coverage.generated.json');
const METRICS = ['lines', 'statements', 'functions', 'branches'];

function main(isCheck) {
  const out = {};
  const problems = [];
  for (const [pkg, folder] of [...workspaces()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const file = path.join(folder, 'coverage', 'leyyo.coverage.json');
    // A private workspace is never published (an application, an example, a test-only workspace),
    // so the package lists of the site leave it out (the user, 2026-12-16).
    if (JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8')).private === true) continue;
    if (!fs.existsSync(file)) continue;
    let data;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
      problems.push(`${pkg}: ${path.relative(SITE, file)} is not JSON (${e.message})`);
      continue;
    }
    const total = data.total ?? {};
    const pct = Object.fromEntries(
      METRICS.filter((m) => typeof total[m]?.pct === 'number').map((m) => [m, Math.round(total[m].pct * 10) / 10]),
    );
    if (Object.keys(pct).length === 0) {
      problems.push(`${pkg}: ${path.relative(SITE, file)} has no total percentages`);
      continue;
    }
    out[pkg] = { ...(typeof data.version === 'string' ? { version: data.version } : {}), ...pct };
  }
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    process.exitCode = 1;
    return;
  }
  const text = `${JSON.stringify(out, null, 2)}\n`;
  if (!writeOrCheck(OUT, text, isCheck, 'test-coverage:generate')) return;
  console.log(`${isCheck ? 'up to date' : `wrote ${path.relative(SITE, OUT)}`}: ${Object.keys(out).length} packages with coverage`);
}

main(process.argv.includes('--check'));
