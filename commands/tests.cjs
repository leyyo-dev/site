'use strict';

/**
 * The test catalog of the site (`src/data/tests.generated.json`): every numbered test of every
 * leyyo repository (`[file.suite.case] name`, the rule `tst.1.4`), read statically from its
 * `*.test.ts` without running or building anything, and the links of each repository's
 * `docs/use-cases.md` to them. Run by hand on a developer machine, from the site's folder; the
 * Cloudflare build only reads the generated file.
 *
 *   node commands/tests.cjs              writes the file
 *   node commands/tests.cjs --check      exits 1 when the file is out of date or a link is broken
 *   node commands/tests.cjs --gaps       lists the built use cases no test proves (a warning)
 *   node commands/tests.cjs --stale      also lists the old-form links whose tests were renumbered
 *   node commands/tests.cjs --mistakes   lists the tests that look like a common mistake
 *                                        (a refusal, a developer error or warning) and no section
 *                                        links yet, for the writer of the use cases
 *
 * Ids follow the org rules `tst.2` and `tdo.3`: a test is `[server-t1290] name` (its project, the
 * repository's folder without `-mono`, and a number unique in the project); a `describe` carries
 * no id and is the test's suite. A section `## Title` of `docs/use-cases.md` is a use case; label
 * lines at its end give its ids and the tests they name, with an optional text after ` — `:
 *
 *   **server-u43** server-t1290, server-t1291          the use case (planned: no tests)
 *   **server-e44** server-t1292                        an edge case of it
 *   **server-d45** server-t1295 — @HasRole alone ...   a mistake not to make
 *
 * Until every repository is renumbered, the old forms are read too: tests `[1.4.3] name`
 * (numbered per package), headings `## [server-42] Title` with `(planned ...)`, and the lines
 * `**Proven by.** @leyyo/server [1.4.3]`, `**Edge cases.** ...`, `**Don't do it.** ...`.
 *
 * Test ids never change, so a link stays right; a link to an id that does not exist fails the
 * command. A linked test is a use case, an edge case or a mistake; the others are internal and
 * appear only in the full catalog of their package.
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE = path.resolve(__dirname, '..');
const LEYYO = path.resolve(SITE, '..');
const OUT = path.join(SITE, 'src', 'data', 'tests.generated.json');
/** The text of every use case by repository, for the pages `/u-<repo>/` and the Scenarios parts. */
const USE_CASES_OUT = path.join(SITE, 'src', 'data', 'use-cases.generated.json');
/** The mistakes not to make, for the Common mistakes page: small, so the page never reads the catalog. */
const MISTAKES_OUT = path.join(SITE, 'src', 'data', 'mistakes.generated.json');
const SKIP = new Set(['node_modules', 'dist', 'coverage', '.git', '_backup', 'site', 'legacy-mono-old']);
const KINDS = { 'Proven by': 'use-case', 'Edge cases': 'edge-case', "Don't do it": 'mistake' };
const LABEL_KINDS = { u: 'use-case', e: 'edge-case', d: 'mistake' };
const NEW_TEST_ID = /^[a-z0-9]+-t\d+$/;

/** Folders with a package.json: a repository's root and its workspaces. */
function packagesOf(repo) {
  const dirs = [repo];
  const ws = path.join(repo, 'workspaces');
  if (fs.existsSync(ws)) for (const w of fs.readdirSync(ws)) dirs.push(path.join(ws, w));
  return dirs.filter((d) => fs.existsSync(path.join(d, 'package.json')));
}

/**
 * A shared suite or helper that defines tests (`src/testing`, `src/vitest`, `test/`): read like
 * `next-id.cjs --check` does, but only its tests with a final id count (`[server-t81] ...`).
 */
const isSuiteFile = (file) => file.endsWith('.ts') && !file.endsWith('.d.ts') && /[\\/](test|testing|vitest)[\\/]/.test(file);

/** The test files of a package: `test/` and `src/`, never another package's folder. */
function testFilesOf(dir) {
  const out = [];
  const walk = (d) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name.startsWith('.') || SKIP.has(e.name) || e.name === 'workspaces') continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(test|spec)\.ts$/.test(e.name) || isSuiteFile(full)) out.push(full);
    }
  };
  walk(path.join(dir, 'test'));
  walk(path.join(dir, 'src'));
  return out;
}

/** The tests of a file with their ids, and the `describe` each stands in (its suite). */
function testsOf(file) {
  const text = fs.readFileSync(file, 'utf8');
  const isTest = /\.(test|spec)\.ts$/.test(file);
  const lineOf = (index) => text.slice(0, index).split('\n').length;
  const found = [];
  const suites = []; // the open describes: { indent, name }
  let dynamic = 0;
  // A call at the start of its line, as the formatter writes it: never one inside a string of the
  // test (a test of a code generator that writes tests). `test.skipIf(cond)(...)` and
  // `test.runIf(cond)(...)` are tests too (scheduler-t227), also with a call in the condition (orm-t244), and so is `test('9.1')(...)` of a shared suite,
  // whose first call only picks the test function (widecolumn-t165).
  const re = /^([ \t]*)(describe|test|it)(?:\.(?:each\((?:[^()]|\([^()]*\))*\)|skipIf\((?:[^()]|\([^()]*\))*\)|runIf\((?:[^()]|\([^()]*\))*\)|skip|only|todo|concurrent))?(?:\('[^'\n]*'\))?\(\s*(['"`])((?:\\.|(?!\3).)*)\3/gms;
  for (const m of text.matchAll(re)) {
    const indent = m[1].length;
    while (suites.length > 0 && suites[suites.length - 1].indent >= indent) suites.pop();
    const raw = m[4];
    const isDynamic = m[3] === '`' && raw.includes('${');
    const name = raw.replace(/\\(['"`\\])/g, '$1');
    const id = /^\[([a-z0-9]+-t\d+|\d+(?:\.\d+)*)\]\s*(.*)$/s.exec(name);
    if (m[2] === 'describe') {
      suites.push({ indent, name: (id === null ? name : id[2]).trim() });
      continue;
    }
    if (isDynamic && id === null) {
      dynamic += 1;
      continue;
    }
    if (id === null) continue;
    if (!isTest && !NEW_TEST_ID.test(id[1])) continue;
    const suite = suites.length > 0 ? suites.map((x) => x.name).join(' › ') : null;
    found.push({ id: id[1], name: id[2].trim(), suite, index: m.index, line: lineOf(m.index) });
  }
  // What a test asserts, to find mistakes: the text from its start to the next test.
  for (let i = 0; i < found.length; i++) {
    const end = i + 1 < found.length ? found[i + 1].index : text.length;
    const body = text.slice(found[i].index, end);
    found[i].isDeveloper = /DeveloperError|DeveloperWarning|developerWarnings|\.code,\s*'[a-z]/.test(body);
  }
  return { found, dynamic };
}

/** The sections of a repository's `docs/use-cases.md` with their label lines. */
function useCasesOf(repo) {
  const file = path.join(repo, 'docs', 'use-cases.md');
  if (!fs.existsSync(file)) return [];
  const sections = [];
  let current;
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    const h = /^## (?:\[([a-z0-9-]+-\d+)\]\s*)?(.+)$/.exec(line);
    if (h !== null) {
      const title = h[2].trim();
      current = { id: h[1] ?? null, title, isPlanned: /\(planned\b/i.test(title), line: index + 1, labels: [], links: [], body: [] };
      sections.push(current);
      return;
    }
    if (current === undefined) return;
    if (!/^\*\*[a-z0-9]+-[ued]\d+\*\*/.test(line) && !/^\*\*(Proven by|Edge cases|Don't do it)\.\*\*/.test(line)) current.body.push(line);
    // The final form: **server-u43** server-t1290, server-t1291 — text
    const n = /^\*\*([a-z0-9]+-([ued])\d+)\*\*\s*(.*)$/.exec(line);
    if (n !== null) {
      const [ids, ...rest] = n[3].split(' — ');
      const text = rest.join(' — ').trim() || null;
      const tests = [...ids.matchAll(/\b[a-z0-9]+-t\d+\b/g)].map((x) => x[0]);
      const kind = LABEL_KINDS[n[2]];
      current.labels.push({ id: n[1], kind, text, tests });
      if (kind === 'use-case') {
        current.id ??= n[1];
        if (tests.length === 0) current.isPlanned = true;
      }
      for (const id of tests) current.links.push({ kind, id, label: n[1], text, line: index + 1 });
      return;
    }
    // The old form: **Proven by.** @leyyo/server [1.4.3], [1.17.3]; @leyyo/security [10.2.4]
    const l = /^\*\*(Proven by|Edge cases|Don't do it)\.\*\*\s*(.+)$/.exec(line);
    if (l === null) return;
    let pkg;
    for (const part of l[2].split(/[;,]/)) {
      const p = /@leyyo\/[a-z0-9-]+/.exec(part);
      if (p !== null) pkg = p[0];
      for (const id of part.matchAll(/\[(\d+(?:\.\d+)+)\]/g)) {
        current.links.push({ kind: KINDS[l[1]], package: pkg, id: id[1], label: null, text: null, line: index + 1 });
      }
    }
  });
  return sections;
}

/** The text of `docs/use-cases.md` before its first use case: what the repository's use cases are about. */
function introOf(repo) {
  const file = path.join(repo, 'docs', 'use-cases.md');
  if (!fs.existsSync(file)) return '';
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const end = lines.findIndex((l) => l.startsWith('## '));
  return lines
    .slice(0, end < 0 ? lines.length : end)
    .filter((l) => !l.startsWith('# '))
    .join('\n')
    .trim();
}

const slugOf = (title) =>
  title
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function main() {
  const isCheck = process.argv.includes('--check');
  const isMistakes = process.argv.includes('--mistakes');
  const packages = [];
  const useCases = [];
  const intros = new Map();
  const problems = [];
  // A link of the old form whose test was renumbered (tst.2): a warning until its line is rewritten.
  const stale = [];
  let dynamic = 0;
  for (const name of fs.readdirSync(LEYYO).sort()) {
    const repo = path.join(LEYYO, name);
    if (SKIP.has(name) || name.startsWith('.') || !fs.statSync(repo).isDirectory()) continue;
    for (const dir of packagesOf(repo)) {
      const json = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      if (typeof json.name !== 'string' || !json.name.startsWith('@leyyo/')) continue;
      if (dir === repo && fs.existsSync(path.join(repo, 'workspaces'))) continue; // a monorepo root
      const tests = [];
      for (const file of testFilesOf(dir).sort()) {
        const { found, dynamic: d } = testsOf(file);
        dynamic += d;
        const rel = path.relative(repo, file).split(path.sep).join('/');
        for (const t of found) {
          tests.push({ id: t.id, name: t.name, suite: t.suite, file: rel, line: t.line, isDeveloper: t.isDeveloper });
        }
      }
      if (tests.length > 0) packages.push({ name: json.name, repo: name, tests, isPrivate: json.private === true });
    }
    for (const s of useCasesOf(repo)) useCases.push({ repo: name, id: s.id, title: s.title, isPlanned: s.isPlanned, slug: s.id ?? slugOf(s.title), line: s.line, labels: s.labels, links: s.links, body: s.body.join('\n').trim() });
    if (fs.existsSync(path.join(repo, 'docs', 'use-cases.md'))) intros.set(name, introOf(repo));
  }

  // Links: every id exists (a new id in its project, an old one in its package); each linked test
  // gets its kind.
  const byPackage = new Map(packages.map((p) => [p.name, new Map(p.tests.filter((t) => !NEW_TEST_ID.test(t.id)).map((t) => [t.id, t]))]));
  const byId = new Map(packages.flatMap((p) => p.tests.filter((t) => NEW_TEST_ID.test(t.id)).map((t) => [t.id, t])));
  for (const u of useCases) {
    for (const l of u.links) {
      const where = `${u.repo}/docs/use-cases.md:${l.line}`;
      let t;
      if (NEW_TEST_ID.test(l.id)) {
        t = byId.get(l.id);
        if (t === undefined) problems.push(`${where}: no test ${l.id}`);
      } else if (l.package === undefined) stale.push(`${where}: [${l.id}] names no package (@leyyo/... before the ids)`);
      else if (!byPackage.has(l.package)) stale.push(`${where}: no tests of ${l.package}`);
      else {
        t = byPackage.get(l.package).get(l.id);
        if (t === undefined) stale.push(`${where}: ${l.package} has no test [${l.id}]`);
      }
      if (t !== undefined) (t.links ??= []).push({ kind: l.kind, repo: u.repo, slug: u.slug, title: u.title, label: l.label, text: l.text });
    }
  }
  for (const p of packages) {
    for (const t of p.tests) {
      const kinds = new Set((t.links ?? []).map((l) => l.kind));
      t.kind = kinds.has('mistake') ? 'mistake' : kinds.has('use-case') ? 'use-case' : kinds.has('edge-case') ? 'edge-case' : 'internal';
      t.isMistakeCandidate = t.kind === 'internal' && (t.isDeveloper || /^(refuses|rejects|fails|throws|warns|stops)\b/i.test(t.name));
      delete t.isDeveloper;
    }
  }
  // A private package (an application, an example) is never published, so its tests are not
  // listed (the user, 2026-12-16); only those a use case names stay, as the proof of that use case.
  for (let index = packages.length - 1; index >= 0; index -= 1) {
    const p = packages[index];
    if (p.isPrivate) p.tests = p.tests.filter((t) => t.kind !== 'internal');
    delete p.isPrivate;
    if (p.tests.length === 0) packages.splice(index, 1);
  }
  const total = packages.reduce((s, p) => s + p.tests.length, 0);
  // An id given twice in a package (a numbering mistake of its tests) cannot be linked.
  const duplicates = [];
  const seen = new Map();
  for (const p of packages) {
    for (const t of p.tests) {
      const key = NEW_TEST_ID.test(t.id) ? t.id : `${p.name} [${t.id}]`;
      if (seen.has(key)) duplicates.push(`${key}: ${seen.get(key)} and ${p.repo}/${t.file}:${t.line}`);
      else seen.set(key, `${p.repo}/${t.file}:${t.line}`);
    }
  }

  // A built use case no test proves: a warning (tdo.3), and a list of test gaps with --gaps.
  const gaps = useCases.filter((u) => !u.isPlanned && !u.links.some((l) => l.kind === 'use-case'));
  if (process.argv.includes('--gaps')) {
    for (const u of gaps) console.log(`${u.repo}/docs/use-cases.md:${u.line}: ${u.id ?? ''} ${u.title}`);
    return;
  }
  if (isMistakes) {
    for (const p of packages) {
      const list = p.tests.filter((t) => t.isMistakeCandidate);
      if (list.length === 0) continue;
      console.log(`\n${p.name} (${p.repo}): ${list.length}`);
      for (const t of list) console.log(`  [${t.id}] ${t.name}  (${t.file}:${t.line})`);
    }
    return;
  }
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    console.error(`${problems.length} broken link(s)`);
    process.exitCode = 1;
    return;
  }
  // Every `d` line (and old `**Don't do it.**` line) with its tests, in the order of the use cases.
  const mistakes = [];
  for (const u of useCases) {
    const groups = new Map();
    for (const l of u.links.filter((x) => x.kind === 'mistake')) {
      const t = NEW_TEST_ID.test(l.id) ? byId.get(l.id) : byPackage.get(l.package)?.get(l.id);
      if (t === undefined) continue;
      const key = l.label ?? 'old';
      if (!groups.has(key)) groups.set(key, { id: l.label, text: l.text, tests: [] });
      const pkg = packages.find((p) => p.tests.includes(t));
      groups.get(key).tests.push({ id: t.id, name: t.name, package: pkg.name, file: t.file, line: t.line });
    }
    for (const g of groups.values()) mistakes.push({ repo: u.repo, slug: u.slug, title: u.title, ...g });
  }
  const mistakesText = `${JSON.stringify({ mistakes })}\n`;
  // Every use case with its text and the tests of each label, by repository.
  const testOf = (id) => {
    const t = byId.get(id);
    if (t === undefined) return null;
    const pkg = packages.find((p) => p.tests.includes(t));
    return { id: t.id, name: t.name, package: pkg.name, file: t.file, line: t.line };
  };
  const repos = [...intros.keys()].map((repo) => ({
    repo,
    intro: intros.get(repo),
    cases: useCases
      .filter((u) => u.repo === repo)
      .map((u) => ({
        id: u.id,
        slug: u.slug,
        title: u.title,
        isPlanned: u.isPlanned,
        line: u.line,
        body: u.body,
        labels: u.labels.map((l) => ({ id: l.id, kind: l.kind, text: l.text, tests: l.tests.map(testOf).filter((t) => t !== null) })),
      })),
  })).filter((r) => r.cases.length > 0);
  const useCasesText = `${JSON.stringify({ repos })}\n`;
  const data = { total, dynamic, packages, useCases: useCases.map(({ line, body, ...u }) => ({ ...u, links: u.links.map(({ line: _, ...l }) => l) })) };
  const text = `${JSON.stringify(data)}\n`;
  if (isCheck) {
    const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    const oldMistakes = fs.existsSync(MISTAKES_OUT) ? fs.readFileSync(MISTAKES_OUT, 'utf8') : '';
    const oldUseCases = fs.existsSync(USE_CASES_OUT) ? fs.readFileSync(USE_CASES_OUT, 'utf8') : '';
    if (old !== text || oldMistakes !== mistakesText || oldUseCases !== useCasesText) {
      console.error('src/data/tests.generated.json, mistakes.generated.json or use-cases.generated.json is out of date (npm run tests:generate)');
      process.exitCode = 1;
    } else console.log(`${total} tests: up to date`);
    return;
  }
  fs.writeFileSync(OUT, text);
  fs.writeFileSync(MISTAKES_OUT, mistakesText);
  fs.writeFileSync(USE_CASES_OUT, useCasesText);
  for (const d of duplicates) console.warn(`duplicate id ${d}`);
  if (stale.length > 0) {
    if (process.argv.includes('--stale')) for (const x of stale) console.warn(x);
    const files = [...new Set(stale.map((x) => x.split(':')[0]))].join(', ');
    console.warn(`${stale.length} old-form link(s) to renumbered tests in ${files} (--stale lists them)`);
  }
  if (gaps.length > 0) console.warn(`${gaps.length} built use case(s) without tests on their use-case line (--gaps lists them)`);
  const linked = packages.flatMap((p) => p.tests).filter((t) => t.kind !== 'internal').length;
  const candidates = packages.flatMap((p) => p.tests).filter((t) => t.isMistakeCandidate).length;
  console.log(`${total} tests in ${packages.length} packages (${dynamic} with a dynamic name left out), ${useCases.length} use-case sections, ${linked} tests linked, ${candidates} mistake candidates`);
}

main();
