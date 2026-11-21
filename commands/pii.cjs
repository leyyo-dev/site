'use strict';

/**
 * Writes `src/data/pii.generated.json`, the outputs of the personal data page (`/personal-data/`),
 * by running its examples. Run by hand on a developer machine, from the site's folder, after the
 * sibling repositories under `~/projects/leyyo` are built (their `dist/`); the Cloudflare build
 * only reads the generated file.
 *
 *   node commands/pii.cjs            writes the file
 *   node commands/pii.cjs --check    exits 1 when the file is out of date
 *
 * Every example of `src/data/pii.curated.ts` with `kind: 'run'` is run as it is shown: its imports
 * are gathered into one module, its body runs in a function of its own, `out(label, value)` records
 * an output, and every line it writes to the logger is recorded too (`logger.$testCapture()` of
 * `@leyyo/core`, which keeps the lines as the writers get them: masked). Times are left out of the
 * lines, so the file only changes when the code does.
 */

const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { SITE, workspaces, linkPackages, runTs, fail, writeOrCheck } = require('./catalog.cjs');

const CURATED = path.join(SITE, 'src', 'data', 'pii.curated.ts');
const GENERATED = path.join(SITE, 'src', 'data', 'pii.generated.json');
const IMPORT = /^import\s+(type\s+)?\{([^}]*)\}\s+from\s+'([^']+)';\s*$/;

/** The imports of an example and its body without them. */
function split(code, id) {
  const imports = [];
  const body = [];
  for (const line of code.split('\n')) {
    const m = IMPORT.exec(line);
    if (m === null) {
      if (/^import\s/.test(line)) throw new Error(`${id}: only one-line named imports: ${line}`);
      body.push(line);
      continue;
    }
    if (m[1] !== undefined) continue;
    for (const name of m[2].split(',').map((n) => n.trim()).filter((n) => n !== '')) {
      imports.push({ name, from: m[3] });
    }
  }
  return { imports, body: body.join('\n') };
}

/** The module that runs every example and records its outputs. */
function runModule(examples) {
  const byPackage = new Map();
  const parts = examples.map((e) => ({ e, ...split(e.code, e.id) }));
  for (const { imports, e } of parts) {
    for (const { name, from } of imports) {
      const seen = byPackage.get(from) ?? new Map();
      byPackage.set(from, seen);
      if (seen.has(name) && seen.get(name) !== from) throw new Error(`${e.id}: ${name} twice`);
      seen.set(name, from);
    }
  }
  if (!byPackage.get('@leyyo/core')?.has('logger')) {
    byPackage.set('@leyyo/core', (byPackage.get('@leyyo/core') ?? new Map()).set('logger', '@leyyo/core'));
  }
  const lines = [
    ...[...byPackage].map(([from, names]) => `import { ${[...names.keys()].join(', ')} } from '${from}';`),
    '',
    'const results: Record<string, unknown> = {};',
    '(globalThis as Record<string, unknown>).__piiResults = results;',
    '',
    'function plainOf(value: unknown): unknown {',
    '  return JSON.parse(JSON.stringify(value ?? null));',
    '}',
    '',
    'async function record(id: string, run: (out: (label: string, value: unknown) => void) => unknown): Promise<void> {',
    '  const outputs: { label: string; value: unknown }[] = [];',
    '  const captured = logger.$testCapture();',
    '  try {',
    '    await run((label, value) => outputs.push({ label, value: plainOf(value) }));',
    '    for (const line of captured) {',
    '      const { time: _time, ...rest } = line as unknown as Record<string, unknown>;',
    '      outputs.push({ label: `log line (${String(rest.level)})`, value: plainOf(rest) });',
    '    }',
    '    results[id] = { outputs };',
    '  } catch (e) {',
    '    results[id] = { error: String((e as Error)?.stack ?? e) };',
    '  }',
    '}',
    '',
  ];
  for (const { e, body } of parts) {
    lines.push(`await record('${e.id}', async (out) => {`);
    lines.push(body.split('\n').map((l) => (l === '' ? l : `  ${l}`)).join('\n'));
    lines.push('});');
  }
  return lines.join('\n');
}

/** A line as the page shows it: the parts a reader looks at, in a fixed order. */
function lineOf(value) {
  const keep = ['level', 'logger', 'message', 'fields', 'error', 'context'];
  const out = {};
  for (const key of keep) if (value[key] !== undefined) out[key] = value[key];
  if (out.context !== undefined) {
    // Ids of the run (a counter, a random correlation id) would change the file on every run.
    const { contextId: _id, correlationId: _corr, contextPath: _path, ...context } = out.context;
    out.context = { ...context, correlationId: '…' };
  }
  if (out.error !== undefined) {
    // The stack points into the run's own temporary file; a reader learns nothing from it.
    const { stack: _stack, ...error } = out.error;
    out.error = error;
  }
  return out;
}

async function main(isCheck) {
  const map = workspaces();
  linkPackages(map, 'leyyo-pii');
  const curated = await import(pathToFileURL(CURATED).href);
  const examples = curated.PII_SINKS.flatMap((s) => s.examples).filter((e) => e.kind === 'run');
  const ids = new Set();
  const problems = [];
  for (const e of examples) {
    if (ids.has(e.id)) problems.push(`${e.id}: two examples with this id`);
    ids.add(e.id);
  }
  if (problems.length > 0) return fail(problems);

  await runTs(runModule(examples), 'leyyo-pii');
  const results = globalThis.__piiResults;
  const out = {};
  for (const e of examples) {
    const r = results[e.id];
    if (r === undefined || r.error !== undefined) {
      problems.push(`${e.id}: the example failed:\n${r?.error ?? 'not run'}`);
      continue;
    }
    if (r.outputs.length === 0) {
      problems.push(`${e.id}: the example gave no output (no out(...) and no log line)`);
      continue;
    }
    out[e.id] = r.outputs.map((o) => ({
      label: o.label,
      // A class of an example has no FQN (in an application the build gives it one), so the core
      // names it with a counter of the run: `ContactDto$3` is shown as `ContactDto`.
      code: JSON.stringify(
        o.label.startsWith('log line') ? lineOf(o.value) : o.value,
        null,
        2,
      ).replace(/\b([A-Z]\w*)\$\d+\b/g, '$1'),
    }));
  }
  if (problems.length > 0) return fail(problems);

  const text = `${JSON.stringify({ outputs: out }, null, 2)}\n`;
  if (!writeOrCheck(GENERATED, text, isCheck, 'pii:generate')) return;
  console.log(
    isCheck
      ? `${examples.length} personal data examples: up to date`
      : `wrote ${examples.length} personal data examples into ${path.relative(SITE, GENERATED)}`,
  );
}

const args = process.argv.slice(2);
main(args.includes('--check')).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
