'use strict';

/**
 * Writes `src/data/pipes.generated.json`, the cards of the pipe page (`/stereotypes/pipe/`), from
 * the code. Run by hand on a developer machine, from the site's folder, after the sibling
 * repositories under `~/projects/leyyo` are built (their `dist/`); the Cloudflare build only reads
 * the generated file.
 *
 *   node commands/pipes.cjs            writes the file
 *   node commands/pipes.cjs --check    exits 1 when the file is out of date
 *
 * What it reads and runs:
 * - the public pipes: the `pipe` entries of every `dist/leyyo.manifest.json` with `isExported`
 *   (name, FQN, package, mode);
 * - the tags of `@leyyo/rule-types` (`workspaces/types/src/tags.ts` of leyyo/rule-mono): which one
 *   names the pipe's FQN;
 * - `src/data/pipes.curated.ts`: the family, the example (field, `@Field` type, argument, the value
 *   sent and returned) and the NestJS line, which the code can't say;
 * - then it writes each example as a DTO class, compiles it with TypeScript and runs it against
 *   the built packages, as a call does: the body sent goes through `parseInput` (the request box),
 *   the value the handler returns through `transform(…, 'response')` and `JSON.stringify` (the
 *   response box), and the same value through `redact` (the log box, shown when it differs from
 *   the answer).
 */

const path = require('node:path');
const util = require('node:util');
const { pathToFileURL } = require('node:url');
const {
  SITE,
  dtoOf,
  workspaces,
  linkPackages,
  publicRules,
  tagsByFqn,
  quote,
  typeLiteral,
  evaluate,
  runTs,
  fail,
  writeOrCheck,
} = require('./catalog.cjs');

const CURATED = path.join(SITE, 'src', 'data', 'pipes.curated.ts');
const GENERATED = path.join(SITE, 'src', 'data', 'pipes.generated.json');

/** TypeScript types of the `@Field` type expressions the examples use. */
const TS_TYPES = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  'string[]': 'string[]',
  'number[]': 'number[]',
  'Record<string, string>': 'Record<string, string>',
};
/** The directions of a mode: where a pipe of it changes a value. */
const DIRECTIONS = {
  beforeCast: 'request',
  beforeValidate: 'request',
  afterValidate: 'request',
  response: 'response',
  log: 'log',
};

// ---------------------------------------------------------------------------------------------
// The boxes

/** A value as the handler sees it: `'Ridgeway'`, `[ 'S', 'M' ]`, `{ frame: 'alloy' }`. */
const show = (value) =>
  util.inspect(value, { depth: 6, breakLength: 72, compact: 3, sorted: false });

/** The JSON body of one field, as sent or answered. */
const body = (field, value) =>
  value === undefined ? '{}' : JSON.stringify({ [field]: value }, null, 2);

/** How a pipe is written in each box, from the code and its curated example. */
function plan(p, curated, tag) {
  const ex = curated.example;
  const fieldTs = TS_TYPES[ex.type];
  if (fieldTs === undefined) throw new Error(`${p.fqn}: no TypeScript type for '${ex.type}'`);
  const typeArg = ex.args === undefined ? '' : typeLiteral(evaluate(ex.args));
  let tagType;
  if (tag && (ex.args === undefined || (tag.hasOptions && typeArg !== undefined))) {
    tagType = `${fieldTs} & leyyo.${tag.name}${ex.args === undefined ? '' : `<${typeArg}>`}`;
  }
  return {
    call: `@${p.name}(${ex.args ?? ''})`,
    field: ex.field,
    fieldType: ex.type,
    fieldTs,
    tagType,
    sent: evaluate(ex.sent),
    returned: ex.returned === undefined ? undefined : evaluate(ex.returned),
    dto: { fqn: ex.dto, name: dtoOf(ex.dto) },
  };
}

/** The class of a card, as shown and as run (`id` is the decorator's name in the run). */
function classOf(x, id, p) {
  const call = x.call.replace(`@${p.name}(`, `@${id}(`);
  // every decorator on its own line, above its member (the user, 2026-12-03)
  return [
    `class ${x.dto.name} {`,
    `  @Field(${quote(x.fieldType)})`,
    `  ${call}`,
    `  ${x.field}!: ${x.fieldTs};`,
    '}',
  ].join('\n');
}

/** The decorator box: the imports and the class. */
function decoratorBox(x, p) {
  const imports =
    p.package === '@leyyo/core'
      ? [`import { Field, ${p.name} } from '@leyyo/core';`]
      : [`import { Field } from '@leyyo/core';`, `import { ${p.name} } from '${p.package}';`];
  return `${imports.join('\n')}\n\n${classOf(x, p.name, p)}`;
}

/** The interface box: a tag, or `defineShape` when a type can't say it. */
function interfaceBox(x, p) {
  if (x.tagType !== undefined) {
    return {
      form: 'tag',
      code: [
        `import type { leyyo } from '@leyyo/rule-types';`,
        '',
        `interface ${x.dto.name} {`,
        `  ${x.field}: ${x.tagType};`,
        '}',
      ].join('\n'),
    };
  }
  const shapeImport =
    p.package === '@leyyo/core'
      ? `import { defineShape, ${p.name} } from '@leyyo/core';`
      : `import { defineShape } from '@leyyo/core';\nimport { ${p.name} } from '${p.package}';`;
  return {
    form: 'shape',
    note: 'No tag can say it: the `defineShape` form.',
    code: [
      shapeImport,
      '',
      `interface ${x.dto.name} {`,
      `  ${x.field}: ${x.fieldTs};`,
      '}',
      '',
      `defineShape<${x.dto.name}>('${x.dto.fqn}', {`,
      `  ${x.field}: [${x.call.slice(1)}],`,
      '});',
    ].join('\n'),
  };
}

// ---------------------------------------------------------------------------------------------
// The run

/** The module that defines every example class and runs it through the pipeline of a call. */
function runModule(rows) {
  const imports = new Map();
  const ids = new Map();
  for (const { p } of rows) {
    const id = `${p.name}_${ids.size}`;
    ids.set(p.fqn, id);
    if (!imports.has(p.package)) imports.set(p.package, []);
    imports.get(p.package).push(`${p.name} as ${id}`);
  }
  const lines = [
    `import { Field, setFqn, parseInput, transform, redact } from '@leyyo/core';`,
    ...[...imports].map(([pkg, names]) => `import { ${names.join(', ')} } from '${pkg}';`),
    '',
    'const results: Record<string, unknown> = {};',
    '(globalThis as Record<string, unknown>).__pipeResults = results;',
    '',
    'function record(fqn: string, dto: string, field: string, sent: unknown, returned: unknown, hasReturned: boolean, make: () => any): void {',
    '  try {',
    '    const cls = make();',
    '    setFqn(cls, dto);',
    '    const parsed = parseInput<Record<string, unknown>>({ [field]: sent }, cls);',
    '    const got = parsed[field];',
    '    const out = hasReturned ? Object.assign(new cls(), { [field]: returned }) : parsed;',
    '    const answer = JSON.parse(JSON.stringify(transform(out, "response")));',
    '    const logged = redact(out) as Record<string, unknown>;',
    '    results[fqn] = { got, out: out[field], answer: answer[field], isAnswerSet: Object.hasOwn(answer, field), logged: logged[field], isLoggedSet: Object.hasOwn(logged, field) };',
    '  } catch (e) {',
    '    results[fqn] = { error: String((e as Error)?.stack ?? e) };',
    '  }',
    '}',
    '',
  ];
  rows.forEach(({ p, x }, index) => {
    // A FQN per run (a class is defined once per FQN).
    const parts = x.dto.fqn.split('.');
    const fqn = [...parts.slice(0, -1), `p${index}`, parts[parts.length - 1]].join('.');
    const hasReturned = x.returned !== undefined;
    lines.push(
      `record('${p.fqn}', '${fqn}', '${x.field}', ${JSON.stringify(x.sent)}, ${hasReturned ? JSON.stringify(x.returned) : 'undefined'}, ${hasReturned}, () => {`,
    );
    lines.push(
      classOf(x, ids.get(p.fqn), p)
        .split('\n')
        .map((l) => `  ${l}`)
        .join('\n'),
    );
    lines.push(`  return ${x.dto.name};`);
    lines.push('});');
  });
  return lines.join('\n');
}

/** Equal values, the order of keys included (`SortedKeys` changes only the order). */
const isSame = (a, b) => util.isDeepStrictEqual(a, b) && show(a) === show(b);

/** The request, response and log boxes of a card, from its run. */
function runBoxes(x, p, r) {
  const direction = DIRECTIONS[p.mode];
  const problems = [];
  const changedIn = !isSame(x.sent, r.got);
  const request = {
    changes: changedIn,
    ...(changedIn ? {} : { note: 'Unchanged on the way in: the handler gets the value as it was sent.' }),
    code: [`// the body sent`, body(x.field, x.sent), '', `// the handler gets body.${x.field}`, show(r.got)].join('\n'),
  };
  // What the handler returns, as JSON would carry it without pipes.
  const plain = JSON.parse(JSON.stringify({ v: r.out })).v;
  const changedOut = !r.isAnswerSet || !isSame(plain, r.answer);
  const response = {
    changes: changedOut,
    ...(changedOut
      ? r.isAnswerSet
        ? {}
        : { note: 'Never sent: the answer leaves the field out.' }
      : { note: 'Unchanged on the way out: the answer carries the value as the handler returns it.' }),
    code: [
      `// the handler returns ${x.field}`,
      show(r.out),
      '',
      `// the body answered`,
      body(x.field, r.answer),
    ].join('\n'),
  };
  const loggedPlain = r.isLoggedSet ? r.logged : undefined;
  const changedLog = !isSame(r.out, loggedPlain);
  const log = changedLog
    ? {
        changes: true,
        code: [
          `// logged, and put into error params`,
          r.isLoggedSet ? `{ ${x.field}: ${show(r.logged)} }` : '{} // the field is left out',
        ].join('\n'),
      }
    : undefined;
  // The run must agree with the mode: a pipe changes a value only in its own direction.
  if (direction === 'request' && (!changedIn || changedOut || changedLog)) {
    problems.push(`${p.fqn}: a ${p.mode} pipe, but in ${changedIn} out ${changedOut} log ${changedLog}`);
  }
  if (direction === 'response' && (changedIn || !changedOut || changedLog)) {
    problems.push(`${p.fqn}: a response pipe, but in ${changedIn} out ${changedOut} log ${changedLog}`);
  }
  // A pipe of the logs may also keep its field out of the answer (`@Secret`), never change it.
  const isOutOk = !changedOut || !r.isAnswerSet;
  if (direction === 'log' && (changedIn || !isOutOk || !changedLog)) {
    problems.push(`${p.fqn}: a log pipe, but in ${changedIn} out ${changedOut} log ${changedLog}`);
  }
  return { request, response, ...(log === undefined ? {} : { log }), problems };
}

// ---------------------------------------------------------------------------------------------

async function main(isCheck) {
  const map = workspaces();
  linkPackages(map, 'leyyo-pipes');
  const curatedModule = await import(pathToFileURL(CURATED).href);
  const curated = new Map(curatedModule.CURATED_PIPES.map((c) => [c.fqn, c]));
  // A pipe with several modes (the text pipes since rule-227: on input, or in the answer where a
  // use says so) has no `mode` in its manifest record; its card shows the default, the first of
  // its modes (`modes` once the manifest records them), which for the text pipes is the input.
  const found = new Map(
    publicRules(map, 'pipe').map((p) => [
      p.fqn,
      p.mode === undefined ? { ...p, mode: p.modes?.[0] ?? 'beforeValidate' } : p,
    ]),
  );
  const problems = [];
  for (const fqn of found.keys()) {
    if (!curated.has(fqn)) problems.push(`${fqn}: a public pipe with no entry in ${path.relative(SITE, CURATED)}`);
  }
  for (const fqn of curated.keys()) {
    if (!found.has(fqn)) problems.push(`${fqn}: curated, but no built manifest has it as a public pipe`);
  }
  if (problems.length > 0) return fail(problems);

  const tags = tagsByFqn();
  const rows = [...curated.values()].map((c) => {
    const p = found.get(c.fqn);
    if (DIRECTIONS[p.mode] === undefined) throw new Error(`${p.fqn}: unknown mode '${p.mode}'`);
    return { p, c, x: plan(p, c, tags.get(p.fqn)) };
  });

  await runTs(runModule(rows), 'leyyo-pipes');
  const results = globalThis.__pipeResults;

  const out = [];
  for (const { p, x } of rows) {
    const r = results[p.fqn];
    if (r === undefined || r.error !== undefined) {
      problems.push(`${p.fqn}: the example failed:\n${r?.error ?? 'not run'}`);
      continue;
    }
    const boxes = runBoxes(x, p, r);
    problems.push(...boxes.problems);
    out.push({
      fqn: p.fqn,
      name: p.name,
      package: p.package,
      mode: p.mode,
      ...(tags.has(p.fqn) ? { tag: `leyyo.${tags.get(p.fqn).name}` } : {}),
      decorator: decoratorBox(x, p),
      interface: interfaceBox(x, p),
      request: boxes.request,
      response: boxes.response,
      ...(boxes.log === undefined ? {} : { log: boxes.log }),
    });
  }
  if (problems.length > 0) return fail(problems);

  const text = `${JSON.stringify({ pipes: out }, null, 2)}\n`;
  if (!writeOrCheck(GENERATED, text, isCheck, 'pipes:generate')) return;
  if (isCheck) {
    console.log(`${out.length} pipes: up to date`);
    return;
  }
  const modes = {};
  for (const o of out) modes[o.mode] = (modes[o.mode] ?? 0) + 1;
  const forms = {};
  for (const o of out) forms[o.interface.form] = (forms[o.interface.form] ?? 0) + 1;
  console.log(`wrote ${out.length} pipes into ${path.relative(SITE, GENERATED)}`);
  console.log(`modes: ${JSON.stringify(modes)}; interface forms: ${JSON.stringify(forms)}`);
}

const args = process.argv.slice(2);
main(args.includes('--check')).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
