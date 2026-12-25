'use strict';

/**
 * A measurement of leyyo/nest-vs-leyyo-mono as the site shows it: the README of its workspace,
 * cut into its sections, and the table of the topic in the root README ("at a glance"). The
 * README stays the one source: the page renders these texts as they are and adds no number and no
 * verdict of its own. Writes `src/data/measured-<workspace>.generated.json` for every topic of
 * `TOPICS`.
 *
 * Left out: the title, and the `sh` block with the command that runs the suite.
 *
 *   node commands/measured-readme.cjs           writes the files
 *   node commands/measured-readme.cjs --check   fails when one is not up to date
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..');
const REPO = path.join(SITE, '..', 'nest-vs-leyyo-mono');

/** The topics the site shows: the workspace and the title of its section in the root README. */
const TOPICS = {
  mistakes: 'Mistakes',
  rules: 'Rules (parametric bases)',
  contract: 'An HTTP API and its client',
  decorators: 'Decorators of the team',
  types: 'Generics and interfaces as DTOs',
  input: 'Hostile input',
  secrets: 'Personal data and secrets',
  tenancy: 'Multi-tenancy',
  'api-docs': 'API documents: two classes of one name',
  live: 'Changes while running',
  conflict: 'A unique conflict',
  'rate-limit': 'Rate limit on four transports',
  crud: 'A CRUD endpoint, a new field, a renamed field',
  sdk: 'One service using the SDK of another',
  list: 'A list endpoint: paging, filters, sort',
  roles: 'Roles and the current user',
  texts: "Texts in the caller's language",
  config: 'Config: a typed value with a default, and a secret added',
  testing: 'Testing: the unit test and the e2e test a team writes',
  trace: 'A 500 in production',
  'first-endpoint': 'Zero to the first endpoint',
  ide: 'The IDE experience: what tsserver finds, renames, completes and underlines',
  abort: 'The client leaves mid-request',
  idempotency: 'Idempotency: the same POST twice',
  'nightly-job': 'A nightly job across pods',
  'signup-email': 'An e-mail after sign-up',
  'soft-delete': 'Soft delete and restore',
  'history': 'The history of a record',
  'migration': 'A migration after a schema change',
  'db-down': 'The database down (nvl-57)',
  'lost-update': 'A lost update',
  context: 'The context of a call across two services',
  metrics: 'Prometheus metrics out of the box (nvl-33)',
  logs: 'Log fields in Elasticsearch and Kibana (nvl-32)',
  upload: 'A file upload',
  'first-minute': 'The first minute of a serverless function',
  'large-upload': 'Large uploads',
  'watch-loop': 'Save to running: the watch loop',
  'hung-downstream': 'A downstream service that hangs',
  'slow-client': 'A slow client (nvl-60)',
  'sse': 'Server-sent events with a slow reader (nvl-65)',
  soak: 'A soak test: an hour of steady load',
  'build-cost': 'The cost of building',
};
const isCheck = process.argv.includes('--check');

const slugOf = (title) =>
  title
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The lines of a text without its `sh` fences. */
const withoutShell = (lines) => {
  const kept = [];
  let isShell = false;
  for (const line of lines) {
    if (isShell) {
      if (line.startsWith('```')) isShell = false;
      continue;
    }
    if (/^```(sh|bash)\s*$/.test(line)) {
      isShell = true;
      continue;
    }
    kept.push(line);
  }
  return kept;
};

const ROOT = fs.readFileSync(path.join(REPO, 'README.md'), 'utf8');

/** Writes (or checks) the data of one topic; false when it failed. */
function run(workspace, rootTitle) {
  const OUT = path.join(SITE, 'src', 'data', `measured-${workspace}.generated.json`);
  const readme = fs.readFileSync(path.join(REPO, 'workspaces', workspace, 'README.md'), 'utf8');
  const sections = [];
  let current = { depth: 2, slug: 'how', title: 'How it was measured', lines: [] };
  let isFence = false;
  for (const line of withoutShell(readme.split('\n'))) {
    if (line.startsWith('```')) isFence = !isFence;
    const heading = isFence ? null : /^(#{1,3}) (.+)$/.exec(line);
    if (heading === null) {
      current.lines.push(line);
      continue;
    }
    if (heading[1].length === 1) continue;
    sections.push(current);
    current = { depth: heading[1].length, slug: slugOf(heading[2]), title: heading[2], lines: [] };
  }
  sections.push(current);

  const root = ROOT.split('\n');
  const start = root.findIndex((l) => l === `## ${rootTitle}`);
  if (start < 0) {
    console.error(`no "## ${rootTitle}" in the root README`);
    return false;
  }
  const end = root.findIndex((l, i) => i > start && l.startsWith('## '));
  // the tables of the section, each kept apart from the next
  const glance = root
    .slice(start + 1, end < 0 ? undefined : end)
    .join('\n')
    .split(/\n\s*\n/)
    .filter((block) => /^\s*\|/.test(block))
    .join('\n\n');

  // The pictures of the README (`![alt](docs/x.png)`): copied to `public/measured/<workspace>/`
  // and named by that address, so the page shows them as the README does.
  for (const section of sections) {
    section.lines = section.lines.map((line) =>
      line.replace(/^!\[([^\]]*)\]\(([^)\s]+\.(?:png|jpg|jpeg|webp|svg))\)$/, (whole, alt, file) => {
        if (/^[a-z]+:|^\//.test(file)) return whole;
        const name = path.basename(file);
        if (!isCheck) {
          const folder = path.join(SITE, 'public', 'measured', workspace);
          fs.mkdirSync(folder, { recursive: true });
          fs.copyFileSync(path.join(REPO, 'workspaces', workspace, file), path.join(folder, name));
        }
        return `![${alt}](/measured/${workspace}/${name})`;
      }),
    );
  }

  const data = {
    source: `workspaces/${workspace}/README.md`,
    glance,
    sections: sections.map((s) => ({
      depth: s.depth,
      slug: s.slug,
      title: s.title,
      text: s.lines.join('\n').trim(),
    })),
  };
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (isCheck) {
    if (fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === text) return true;
    console.error(`${path.basename(OUT)} is not up to date: run node commands/measured-readme.cjs`);
    return false;
  }
  fs.writeFileSync(OUT, text);
  console.log(`wrote ${data.sections.length} sections into ${path.relative(SITE, OUT)}`);
  return true;
}

const results = Object.entries(TOPICS).map(([workspace, rootTitle]) => run(workspace, rootTitle));

/**
 * A topic whose README still says RESULTS-PENDING has no numbers to show, so its page is not
 * published (the user, 2026-12-10): the page file is `src/pages/_measured-<workspace>.astro`
 * (Astro routes no file that starts with `_`) and the sidebar has no entry for it. When the topic
 * is measured, rename the file back and add the entry again; this check says which way is due.
 */
for (const workspace of Object.keys(TOPICS)) {
  const data = path.join(SITE, 'src', 'data', `measured-${workspace}.generated.json`);
  if (!fs.existsSync(data)) continue;
  const isPending = fs.readFileSync(data, 'utf8').includes('RESULTS-PENDING');
  const shown = path.join(SITE, 'src', 'pages', `measured-${workspace}.astro`);
  const hidden = path.join(SITE, 'src', 'pages', `_measured-${workspace}.astro`);
  if (isPending && fs.existsSync(shown)) {
    console.error(`measured-${workspace}: the README says RESULTS-PENDING; hide the page (rename it to _measured-${workspace}.astro, drop its sidebar entry)`);
    results.push(false);
  }
  if (!isPending && fs.existsSync(hidden)) {
    console.error(`measured-${workspace}: the README has its results; show the page (rename _measured-${workspace}.astro back, add its sidebar entry)`);
    results.push(false);
  }
}
/**
 * The scoreboard of the root README (between `<!-- scoreboard:start -->` and
 * `<!-- scoreboard:end -->`, asked of the measurements' owner on 2026-12-12): one row per criterion,
 * who is ahead and the deciding figure. The site's table at the top of the comparison is built from
 * it; the weights are the site's own (`src/data/measured-weights.ts`).
 */
function scoreboard() {
  const OUT = path.join(SITE, 'src', 'data', 'measured-scoreboard.generated.json');
  const start = ROOT.indexOf('<!-- scoreboard:start -->');
  const end = ROOT.indexOf('<!-- scoreboard:end -->');
  const cells = (line) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.trim().replace(/\\\|/g, '|'));
  const rows = [];
  const problems = [];
  if (start >= 0 && end > start) {
    const lines = ROOT.slice(start, end).split('\n').filter((l) => l.trim().startsWith('|'));
    const head = cells(lines[0] ?? '').map((c) => c.toLowerCase());
    const want = [
      'id',
      'topic',
      'criterion',
      'leyyo row',
      'nestjs row',
      'nestjs kind',
      'ahead',
      'margin',
      'figure',
      'tests',
      'tested',
    ];
    if (want.some((w, i) => head[i] !== w)) problems.push('scoreboard: the columns are not ' + want.join(', '));
    for (const line of lines.slice(2)) {
      const [id, topic, criterion, leyyoRow, nestRow, nestKind, ahead, margin, figure, tests, tested] = cells(line);
      if (!['documented', 'community', 'both'].includes(nestKind))
        problems.push(`scoreboard: ${id} has NestJS kind ${nestKind}`);
      if (!['leyyo', 'nest', 'equal'].includes(ahead)) problems.push(`scoreboard: ${id} has Ahead ${ahead}`);
      if (!['-', 'slight', 'clear', 'large'].includes(margin) || (ahead === 'equal') !== (margin === '-'))
        problems.push(`scoreboard: ${id} has Margin ${margin} with Ahead ${ahead}`);
      if (rows.some((r) => r.id === id)) problems.push(`scoreboard: ${id} twice`);
      const page = fs.existsSync(path.join(SITE, 'src', 'pages', `measured-${topic}.astro`))
        ? `/measured-${topic}/`
        : (TOPIC_PAGES[topic] ?? null);
      const title = (TOPICS[topic] ?? TOPIC_TITLES[topic] ?? topic).replace(/\s*\(nvl-\d+\)$/, '');
      rows.push({
        id,
        topic,
        title,
        page,
        criterion,
        leyyoRow,
        nestRow,
        nestKind,
        ahead,
        margin,
        figure,
        tests,
        tested,
      });
    }
  }
  for (const p of problems) console.error(p);
  const text = JSON.stringify({ rows }, null, 2) + '\n';
  if (isCheck) {
    if (fs.existsSync(OUT) && fs.readFileSync(OUT, 'utf8') === text) return problems.length === 0;
    console.error('measured-scoreboard.generated.json is not up to date: run node commands/measured-readme.cjs');
    return false;
  }
  fs.writeFileSync(OUT, text);
  console.log(`wrote ${rows.length} scoreboard rows into src/data/measured-scoreboard.generated.json`);
  return problems.length === 0;
}

/** The names of the topics that are not in `TOPICS` (sections of /measured-vs-nestjs/, cold start). */
const TOPIC_TITLES = {
  validation: 'Validation of the input',
  'output-routes': 'Answers and routes',
  di: 'Dependency injection',
  websocket: 'WebSocket',
  messaging: 'Messaging on Kafka',
  cron: 'Cron on several replicas',
  shutdown: 'Shutdown',
  interceptor: 'Interceptors and guards',
  cqrs: 'In-process events (CQRS)',
  graphql: 'GraphQL',
  lazy: 'Lazy loading',
  'lazy-curve': 'Where lazy loading pays',
  'cold-start': 'Cold start at 50 and at 200 routes',
  cycles: 'Circular dependencies',
  webhook: 'Webhooks',
  options: 'Module options',
  duplicate: 'A second copy of the framework',
  footprint: 'Footprint of a new application',
};

/** Topics whose page is not `/measured-<workspace>/`. */
const TOPIC_PAGES = {
  lazy: '/measured-lazy-loading/',
  'lazy-curve': '/measured-lazy-loading/',
  // The first topics are sections of /measured-vs-nestjs/ itself.
  validation: '/measured-vs-nestjs/#validation',
  'output-routes': '/measured-vs-nestjs/#output-routes',
  di: '/measured-vs-nestjs/#injection',
  websocket: '/measured-vs-nestjs/#websocket',
  messaging: '/measured-vs-nestjs/#messaging',
  cron: '/measured-vs-nestjs/#cron',
  shutdown: '/measured-vs-nestjs/#shutdown',
  interceptor: '/measured-vs-nestjs/#interceptors',
  cqrs: '/measured-vs-nestjs/#events',
  graphql: '/measured-vs-nestjs/#graphql',
};
results.push(scoreboard());

if (results.includes(false)) process.exit(1);
