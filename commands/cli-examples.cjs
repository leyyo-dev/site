'use strict';

/**
 * Writes the outputs of the command pages of the CLI section (`src/data/cli.generated.json`), by
 * running their examples with the latest `@leyyo/cli-runner` of the registry, installed into a
 * temporary folder of its own (the machine's global copy may be older and is never touched).
 * Run by hand on a developer machine, from the site's folder,
 * with Verdaccio running (the new monorepo installs its packages from it); the Cloudflare build
 * only reads the generated file.
 *
 *   node commands/cli-examples.cjs              runs every page's examples
 *   node commands/cli-examples.cjs --keep       keeps the work folder and prints where it is
 *   node commands/cli-examples.cjs --guide      runs only the getting-started steps and the
 *                                               tutorial after them, keeping the other outputs
 *
 * Every page is a file in `src/data/cli/` that exports `COMMAND` (see `types.ts` there). The
 * examples share one work folder: a `cluster.yaml`, a bare git remote and the monorepo
 * `leyyo new velo` makes, installed and committed once (not shown on the pages); then the
 * examples of every page run in the order of their `order`, so a command that reads what another
 * wrote comes after it. Each command's output (stdout and stderr together) is kept as the
 * terminal shows it, without the times at the start of the log lines, the stack lines of an
 * error and the absolute paths of the work folder (`~/work`).
 *
 * After the command pages come the steps of the getting-started page (`getting-started.ts`), and
 * after them the tutorials (`TUTORIALS`), each going on in the project the steps before it made
 * (`my-api`).
 */

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SITE = path.resolve(__dirname, '..');
/** The tutorials of the site, run after the getting-started steps in this order (`src/data/`). */
const TUTORIALS = [
  'tutorial-rentals.ts',
  'tutorial-events.ts',
  'tutorial-security.ts',
  'tutorial-entities.ts',
  'tutorial-production.ts',
  'tutorial-testing.ts',
  'tutorial-live.ts',
  'tutorial-uploads.ts',
  'tutorial-from-nestjs.ts',
];
const DATA = path.join(SITE, 'src', 'data', 'cli');
const OUT = path.join(SITE, 'src', 'data', 'cli.generated.json');

/** What the pages never show: the folder of the work, its remote and the first commit. */
const SETUP = [
  `printf "name: velo\\nfolders: ['.']\\nprefixes: [xx-]\\nregistry:\\n  default: verdaccio\\n  available: { verdaccio: 'http://localhost:4873' }\\n" > cluster.yaml`,
  'git init -q --bare origin.git',
  'leyyo new velo --mono --scope @velo --github velo-bikes --fqn velo.rental',
  'cd velo-mono && git config user.email dev@velo.test && git config user.name "Velo Dev"',
  'cd velo-mono && git remote add origin ../origin.git',
  'cd velo-mono && npm install --no-audit --no-fund',
  'cd velo-mono && git add -A && git commit -q -m "velo-mono: the first commit" && git push -q -u origin HEAD',
];

/** The bin folder of the CLI installed for the run, put first on the PATH. */
let toolsBin = '';

/**
 * A git config of Velo for every command: `leyyo new` writes the author from git's `user.name`,
 * and the outputs go onto a public site, so they never carry the name of the machine's user.
 */
const GIT_CONFIG = path.join(os.tmpdir(), 'leyyo-cli-examples.gitconfig');
fs.writeFileSync(GIT_CONFIG, '[user]\n\tname = Velo Dev\n\temail = dev@velo.test\n[init]\n\tdefaultBranch = main\n');

function sh(command, cwd, env) {
  const r = childProcess.spawnSync('bash', ['-c', `exec 2>&1\n${command}`], {
    cwd,
    env: {
      ...process.env,
      NO_COLOR: '1',
      FORCE_COLOR: '0',
      ...(toolsBin === '' ? {} : { PATH: `${toolsBin}${path.delimiter}${process.env.PATH ?? ''}` }),
      // Projects the examples start from (a NestJS project to convert), copied by a `prepare`.
      FIXTURES: path.join(__dirname, 'cli-fixtures'),
      // The compose profiles of the test containers a step started, one per line (see `stopStarted`).
      LEYYO_SITE_STARTED: STARTED,
      GIT_CONFIG_GLOBAL: GIT_CONFIG,
      GIT_CONFIG_NOSYSTEM: '1',
      // A fixed time for every commit, so a commit of the same files has the same hash on every run.
      GIT_AUTHOR_DATE: '2026-11-25T09:00:00Z',
      GIT_COMMITTER_DATE: '2026-11-25T09:00:00Z',
      ...env,
    },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return { code: r.status ?? 1, text: r.stdout ?? '' };
}

/** The output as a page shows it. */
function clean(text, work, maxLines) {
  const real = fs.realpathSync(work);
  let lines = text
    .replace(/\x1b\[[0-9;]*m/g, '')
    .split('\n')
    .filter((l) => !/^\s+at\s/.test(l))
    // npm's notes that come and go with its cache: not part of what the command does.
    .filter((l) => !/^npm warn exec /.test(l))
    .map((l) => l.replace(/^\d\d:\d\d:\d\d\.\d{3}\s{2}/, ''))
    .map((l) => l.split(real).join('~/work').split(work).join('~/work'))
    .map((l) => l.split(fs.realpathSync(os.tmpdir())).join('$TMPDIR').split(os.tmpdir()).join('$TMPDIR'))
    .map((l) => l.split(os.homedir()).join('~'))
    // The JSON log lines of an application: no time, no random correlation id.
    .map((l) => l.replace(/"time":"[^"]*",/, '').replace(/"correlationId":"[0-9a-f-]{36}"/, '"correlationId":"…"'))
    // What changes on every run: how long npm took, how long a call took.
    .map((l) => l.replace(/^(added \d+ packages?|up to date) in [\d.]+m?s/, '$1').replace(/"durationMs":\d+(\.\d+)?/g, '"durationMs":…'))
    // How long a test took (Vitest's lines of a file and a test).
    .map((l) => l.replace(/^(\s*✓ .*?) \d+ms$/, '$1'))
    // The caches of the machine (`leyyo caches`): their sizes and counts grow with every run.
    .map((l) => (/leyyo\.cli\.Cli  (compile cache|leyyo temp folders) /.test(l) ? l.replace(/(size|staleSize)="[^"]*"/g, '$1="…"').replace(/ (count|stale)=\d+/g, ' $1=…') : l))
    .map((l) => l.replace(/\s+$/, ''));
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  if (maxLines !== undefined && lines.length > maxLines) {
    const cut = lines.length - maxLines;
    lines = [...lines.slice(0, maxLines), `… ${cut} more line${cut === 1 ? '' : 's'}`];
  }
  return lines.join('\n');
}

async function commandsOf() {
  const files = fs.readdirSync(DATA).filter((f) => f.endsWith('.ts') && f !== 'types.ts' && f !== 'index.ts');
  const list = [];
  for (const f of files) {
    const mod = await import(pathToFileURL(path.join(DATA, f)).href);
    if (mod.COMMAND === undefined) throw new Error(`${f}: no COMMAND export`);
    if (`${mod.COMMAND.name}.ts` !== f) throw new Error(`${f}: its name is ${mod.COMMAND.name}`);
    list.push(mod.COMMAND);
  }
  const index = fs.readFileSync(path.join(DATA, 'index.ts'), 'utf8');
  for (const c of list) {
    if (!index.includes(`from './${c.name}.ts'`)) throw new Error(`${c.name}.ts is not listed in src/data/cli/index.ts`);
  }
  return list.sort((a, b) => a.order - b.order);
}

/** Runs one example in the work folder: its preparation, commands, files and cleanup. */
function runExample(e, work, problems) {
  const cwd = path.join(work, e.cwd ?? 'velo-mono');
  fs.mkdirSync(cwd, { recursive: true });
  for (const step of e.prepare ?? []) {
    const r = sh(step, cwd);
    if (r.code !== 0) problems.push(`${e.id}: prepare failed: ${step}\n${r.text}`);
  }
  const list = [];
  for (const command of e.commands) {
    const r = sh(command, cwd);
    if (r.code !== 0 && e.mayFail !== true) problems.push(`${e.id}: exit ${r.code}: ${command}\n${clean(r.text, work)}`);
    list.push({ label: `$ ${command}`, code: clean(r.text, work, e.maxLines) || '(no output)' });
  }
  for (const file of e.files ?? []) {
    const full = path.join(cwd, file);
    if (!fs.existsSync(full)) {
      problems.push(`${e.id}: no file ${file}`);
      continue;
    }
    list.push({ label: file, code: clean(fs.readFileSync(full, 'utf8'), work, e.maxLines), isFile: true });
  }
  for (const step of e.cleanup ?? []) {
    const r = sh(step, cwd);
    if (r.code !== 0) problems.push(`${e.id}: cleanup failed: ${step}\n${r.text}`);
  }
  return list;
}

/** The file where steps write the names of the containers they started. */
const STARTED = path.join(os.tmpdir(), `leyyo-site-started-${process.pid}.txt`);

/** The compose file of the leyyo test containers (the docker-compose repository). */
const COMPOSE_FILE = path.join(os.homedir(), 'projects', 'leyyo', 'docker-compose', 'test-containers', 'compose.yaml');

/**
 * Stops the test containers that a step of this run started, by their compose profile (dck.3.8
 * of the rules): one that already ran when the step looked stays as it is. The container is kept.
 */
function stopStarted() {
  if (!fs.existsSync(STARTED)) return;
  const profiles = [...new Set(fs.readFileSync(STARTED, 'utf8').split('\n').filter((n) => n !== ''))];
  fs.rmSync(STARTED, { force: true });
  for (const profile of profiles) {
    childProcess.spawnSync('docker', ['compose', '-f', COMPOSE_FILE, '--profile', profile, 'stop'], {
      stdio: 'ignore',
    });
    console.log(`stopped ly-${profile}, started by this run`);
  }
}

async function main() {
  const isKeep = process.argv.includes('--keep');
  const isGuide = process.argv.includes('--guide');
  const commands = isGuide ? [] : await commandsOf();
  const ids = new Set();
  for (const c of commands) {
    for (const e of c.examples) {
      if (ids.has(e.id)) throw new Error(`${e.id}: two examples with this id`);
      ids.add(e.id);
    }
  }
  // The latest published CLI, in a folder of its own (the machine's global one may be older).
  const tools = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-site-cli-tools-'));
  const installed = sh('npm init -y >/dev/null && npm install --no-audit --no-fund @leyyo/cli-runner@latest', tools);
  if (installed.code !== 0) throw new Error(`installing @leyyo/cli-runner failed\n${installed.text}`);
  toolsBin = path.join(tools, 'node_modules', '.bin');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-site-cli-'));
  const problems = [];
  for (const step of isGuide ? [] : SETUP) {
    const r = sh(step, work);
    if (r.code !== 0) throw new Error(`setup failed: ${step}\n${r.text}`);
  }
  const version = sh('npm ls @leyyo/cli-runner @leyyo/cli --depth 1', tools).text;
  // A guide run keeps the outputs of the command pages and replaces only its own.
  const outputs = isGuide && fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')).outputs : {};
  for (const c of commands) {
    for (const e of c.examples) {
      outputs[e.id] = runExample(e, work, problems);
      console.log(`ran ${e.id}`);
    }
  }
  // The steps of the getting-started page, after the command pages, in the same work folder.
  const guide = (await import(pathToFileURL(path.join(SITE, 'src', 'data', 'getting-started.ts')).href)).GUIDE_EXAMPLES;
  // The tutorials, in order: each goes on in the project the one before it left.
  const tutorials = [];
  for (const name of TUTORIALS) {
    tutorials.push(...(await import(pathToFileURL(path.join(SITE, 'src', 'data', name)).href)).TUTORIAL_EXAMPLES);
  }
  for (const e of [...guide, ...tutorials]) {
    if (ids.has(e.id)) throw new Error(`${e.id}: two examples with this id`);
    ids.add(e.id);
    outputs[e.id] = runExample(e, work, problems);
    console.log(`ran ${e.id}`);
  }
  const runner = /@leyyo\/cli-runner@([\w.-]+)/.exec(version)?.[1];
  const cli = /@leyyo\/cli@([\w.-]+)/.exec(version)?.[1];
  fs.writeFileSync(OUT, `${JSON.stringify({ runner: runner ?? null, cli: cli ?? null, outputs }, null, 2)}\n`);
  if (isKeep) console.log(`work folder: ${work}`);
  else fs.rmSync(work, { recursive: true, force: true });
  fs.rmSync(tools, { recursive: true, force: true });
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    console.error(`${problems.length} problem(s)`);
    process.exitCode = 1;
  }
  console.log(`wrote ${ids.size} examples of ${commands.length} commands into ${path.relative(SITE, OUT)}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(stopStarted);
