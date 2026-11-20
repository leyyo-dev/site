'use strict';

/**
 * Writes `src/data/validators.generated.json`, the cards of the validator page
 * (`/stereotypes/validator/`), from the code. Run by hand on a developer machine, from the site's
 * folder, after the sibling repositories under `~/projects/leyyo` are built (their `dist/`); the
 * Cloudflare build only reads the generated file.
 *
 *   node commands/validators.cjs            writes the file
 *   node commands/validators.cjs --check    exits 1 when the file is out of date
 *
 * What it reads and runs:
 * - the public validators: the `validator` entries of every `dist/leyyo.manifest.json` with
 *   `isExported` (name, FQN, package, targets);
 * - the tags and format types of `@leyyo/rule-types` (`workspaces/types/src/tags.ts`,
 *   `formats.ts` of leyyo/rule-mono): which one names the validator's FQN, and whether it is
 *   branded (`Format`) or only constrained (`Constrained`);
 * - `src/data/validators.curated.ts`: the family, the example (field, `@Field` type, argument)
 *   and the NestJS line, which the code can't say;
 * - then it writes each example as a DTO class, compiles it with TypeScript and runs it against
 *   the built packages: the JSON Schema of the field is what `SchemaBuilder` of `@leyyo/doc` gives
 *   (the builder of the OpenAPI 3.1 document), the GraphQL is the SDL `schemaBuilder` of
 *   `@leyyo/graphql` prints for the input type. Each package is loaded once, from its own
 *   repository (`workspaces/<name>/dist`), never the copies in another repository's node_modules.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { registerHooks } = require('node:module');
const { pathToFileURL } = require('node:url');

const SITE = path.resolve(__dirname, '..');
const LEYYO = path.resolve(SITE, '..');
const CURATED = path.join(SITE, 'src', 'data', 'validators.curated.ts');
const GENERATED = path.join(SITE, 'src', 'data', 'validators.generated.json');
const RULE_TYPES = path.join(LEYYO, 'rule-mono', 'workspaces', 'types', 'src');
const GRAPHQL = path.join(LEYYO, 'graphql-mono', 'workspaces', 'base', 'dist', 'index.js');

/** The class name of a Velo FQN: `velo.catalog.Review` → `ReviewDto`. */
const dtoOf = (fqn) => `${fqn.split('.').pop()}Dto`;
/** GraphQL scalars of leyyo itself that a field's type gives, not its validator. */
const TYPE_SCALARS = new Set(['String', 'Int', 'Float', 'Boolean', 'ID', 'DateTime', 'JSON', 'Long']);
/** TypeScript types of the `@Field` type expressions the examples use. */
const TS_TYPES = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  date: 'Date',
  unknown: 'unknown',
  'string[]': 'string[]',
  'number[]': 'number[]',
};
const PRIMITIVE_TS = { string: 'string', number: 'number', boolean: 'boolean', bigint: 'bigint', date: 'Date' };

// ---------------------------------------------------------------------------------------------
// The packages of leyyo, each from its own repository

/** `@leyyo/x` → the folder of its workspace, for every built workspace under `~/projects/leyyo`. */
function workspaces() {
  const map = new Map();
  for (const repo of fs.readdirSync(LEYYO, { withFileTypes: true })) {
    if (!repo.isDirectory() || repo.name.startsWith('.') || repo.name === 'node_modules') continue;
    const root = path.join(LEYYO, repo.name);
    const dirs = [root];
    const ws = path.join(root, 'workspaces');
    if (fs.existsSync(ws)) dirs.push(...fs.readdirSync(ws).map((w) => path.join(ws, w)));
    for (const dir of dirs) {
      const file = path.join(dir, 'package.json');
      if (!fs.existsSync(file) || !fs.existsSync(path.join(dir, 'dist'))) continue;
      const name = JSON.parse(fs.readFileSync(file, 'utf8')).name;
      if (typeof name === 'string' && name.startsWith('@leyyo/') && !map.has(name)) {
        map.set(name, dir);
      }
    }
  }
  return map;
}

/**
 * Makes every `@leyyo/*` import resolve to its own repository: a folder of links
 * (`node_modules/@leyyo/x` → the workspace), from which the import is resolved again. Other
 * imports resolve as usual, from the repository of the importing file; `graphql` from
 * leyyo/graphql-mono, so the script prints with the copy the schema was built with.
 */
function linkPackages(map) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-validators-'));
  fs.mkdirSync(path.join(dir, 'node_modules', '@leyyo'), { recursive: true });
  for (const [name, folder] of map) fs.symlinkSync(folder, path.join(dir, 'node_modules', name));
  const anchor = pathToFileURL(path.join(dir, 'anchor.mjs')).href;
  const graphql = pathToFileURL(GRAPHQL).href;
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith('@leyyo/')) return next(specifier, { ...context, parentURL: anchor });
      if (specifier === 'graphql') return next(specifier, { ...context, parentURL: graphql });
      return next(specifier, context);
    },
  });
  return dir;
}

// ---------------------------------------------------------------------------------------------
// What the code says: manifests, tags, format types

/** The public validators of the built manifests: name, FQN, package, targets. */
function publicValidators(map) {
  const list = [];
  for (const [pkg, folder] of map) {
    const file = path.join(folder, 'dist', 'leyyo.manifest.json');
    if (!fs.existsSync(file)) continue;
    for (const e of JSON.parse(fs.readFileSync(file, 'utf8')).entries ?? []) {
      if (e.kind !== 'validator' || !e.isExported) continue;
      list.push({ name: e.name, fqn: e.fqn, package: pkg, targets: e.targets ?? ['field'] });
    }
  }
  return list;
}

/** The tags of `@leyyo/rule-types`, by FQN: `{ name, hasOptions }`. */
function tagsByFqn() {
  const text = fs.readFileSync(path.join(RULE_TYPES, 'tags.ts'), 'utf8');
  const map = new Map();
  for (const chunk of text.split(/^export interface /m).slice(1)) {
    const name = /^\w+/.exec(chunk)[0];
    const fqn = /readonly fqn: '([^']+)'/.exec(chunk)?.[1];
    if (fqn !== undefined) map.set(fqn, { name, hasOptions: /readonly options: /.test(chunk) });
  }
  return map;
}

/** The format types of `@leyyo/rule-types`, by FQN: `{ name, hasOptions, isBranded, primitive }`. */
function formatsByFqn() {
  const text = fs.readFileSync(path.join(RULE_TYPES, 'formats.ts'), 'utf8').replace(/\s+/g, ' ');
  const map = new Map();
  const re =
    /export type (\w+)(<[^=]*?(?:= [^>]*?)?>)? = (Format|Constrained)<\s*'([^']+)'\s*(?:,\s*(\w+)\s*)?(?:,\s*(\w+)\s*)?>/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    map.set(m[4], {
      name: m[1],
      hasOptions: m[5] !== undefined && m[5] !== 'undefined',
      isBranded: m[3] === 'Format',
      primitive: m[6] ?? 'string',
    });
  }
  return map;
}

// ---------------------------------------------------------------------------------------------
// The boxes

const quote = (s) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** A value as a type argument (`{ min: 3; max: 20 }`); `undefined` when a type can't hold it. */
function typeLiteral(value) {
  if (value === null) return 'null';
  if (typeof value === 'string') return quote(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) {
    const items = value.map(typeLiteral);
    return items.includes(undefined) ? undefined : `[${items.join(', ')}]`;
  }
  if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const parts = Object.entries(value).map(([k, v]) => [k, typeLiteral(v)]);
    if (parts.some(([, v]) => v === undefined)) return undefined;
    return `{ ${parts.map(([k, v]) => `${k}: ${v}`).join('; ')} }`;
  }
  return undefined;
}

/** The value of an example's argument; its source is plain TypeScript without types. */
function evaluate(source) {
  return source === undefined ? undefined : new Function(`return (${source});`)();
}

/** How a validator is written in each box, from the code and its curated example. */
function plan(v, curated, tag, format) {
  const ex = curated.example;
  const value = evaluate(ex.args);
  const typeArg = ex.args === undefined ? '' : typeLiteral(value);
  const call = `@${v.name}(${ex.args ?? ''})`;
  const dto = { fqn: ex.dto, name: dtoOf(ex.dto) };
  if (ex.type === 'class') {
    const names = value;
    return { kind: 'class', call, names, tag, typeArg, dto };
  }
  const tsType = format ? PRIMITIVE_TS[format.primitive] : TS_TYPES[ex.type];
  if (tsType === undefined) throw new Error(`${v.fqn}: no TypeScript type for '${ex.type}'`);
  const fieldTs = TS_TYPES[ex.type] ?? tsType;
  // A format type with the options of the example, when one names the validator and works.
  let formatType;
  if (format && curated.brokenFormat === undefined) {
    if (ex.args === undefined) formatType = format.name;
    else if (format.hasOptions && typeArg !== undefined) formatType = `${format.name}<${typeArg}>`;
    else if (format.name === 'Cased' && typeArg !== undefined) formatType = `Cased<${typeArg}>`;
  }
  let tagType;
  if (tag && (ex.args === undefined || (tag.hasOptions && typeArg !== undefined))) {
    tagType = `${fieldTs} & leyyo.${tag.name}${ex.args === undefined ? '' : `<${typeArg}>`}`;
  }
  return {
    kind: 'field',
    call,
    field: ex.field,
    fieldType: ex.type,
    fieldTs,
    format,
    formatType,
    tagType,
    dto,
  };
}

/**
 * The class of a card, as shown and as run (`id` is the decorator's name in the run, which may be
 * an alias: two packages export an `IsCountry`). A branded format gets a second field: the format
 * type (its canonical pipe, then the validator) next to the validator alone.
 */
function classOf(p, id, v) {
  const call = p.call.replace(`@${v.name}(`, `@${id}(`);
  if (p.kind === 'class') {
    const fields = p.names.map((n) => `  @Field('string | undefined') ${n}?: string;`);
    return [call, `class ${p.dto.name} {`, ...fields, '}'].join('\n');
  }
  const lines = [];
  if (p.format?.isBranded && p.formatType !== undefined) {
    const extra = p.formatType.includes('<') ? ` ${call}` : '';
    lines.push(`  @Field('${v.fqn}')${extra} ${p.field}!: ${p.fieldTs};`);
    lines.push(`  @Field('${p.fieldType}') ${call} ${p.field}AsSent!: ${p.fieldTs};`);
  } else {
    lines.push(`  @Field('${p.fieldType}') ${call} ${p.field}!: ${p.fieldTs};`);
  }
  return [`class ${p.dto.name} {`, ...lines, '}'].join('\n');
}

/** The decorator box: the imports and the class. */
function decoratorBox(p, v) {
  const imports = [`import { Field } from '@leyyo/core';`];
  imports.push(
    v.package === '@leyyo/core'
      ? `import { Field, ${v.name} } from '@leyyo/core';`
      : `import { ${v.name} } from '${v.package}';`,
  );
  const head = v.package === '@leyyo/core' ? imports.slice(1) : imports;
  return `${head.join('\n')}\n\n${classOf(p, v.name, v)}`;
}

/** The interface box: a format type, a tag, or `defineShape` when a type can't say it. */
function interfaceBox(p, v, curated) {
  if (p.kind === 'class') {
    if (!p.tag || p.typeArg === undefined) throw new Error(`${v.fqn}: a class rule without a tag`);
    const fields = p.names.map((n) => `  ${n}?: string;`);
    return {
      form: 'tag',
      code: [
        `import type { leyyo } from '@leyyo/rule-types';`,
        '',
        `interface ${p.dto.name} extends leyyo.${p.tag.name}<${p.typeArg}> {`,
        ...fields,
        '}',
      ].join('\n'),
    };
  }
  if (p.formatType !== undefined) {
    const lines = [`  ${p.field}: ${p.formatType};`];
    const names = [p.formatType.replace(/<.*$/, '')];
    if (p.format.isBranded) {
      if (p.tagType !== undefined) {
        lines.push(`  ${p.field}AsSent: ${p.tagType};`);
        names.push('leyyo');
      }
    } else if (p.tagType !== undefined) {
      lines[0] += ` // or ${p.tagType}`;
      names.push('leyyo');
    }
    return {
      form: 'format',
      code: [
        `import type { ${names.join(', ')} } from '@leyyo/rule-types';`,
        '',
        `interface ${p.dto.name} {`,
        ...lines,
        '}',
      ].join('\n'),
    };
  }
  if (p.tagType !== undefined) {
    return {
      form: 'tag',
      ...(curated.brokenFormat === undefined ? {} : { note: `Tag form: ${curated.brokenFormat}.` }),
      code: [
        `import type { leyyo } from '@leyyo/rule-types';`,
        '',
        `interface ${p.dto.name} {`,
        `  ${p.field}: ${p.tagType};`,
        '}',
      ].join('\n'),
    };
  }
  const from = v.package === '@leyyo/core' ? '' : `\nimport { ${v.name} } from '${v.package}';`;
  const shapeImport =
    v.package === '@leyyo/core'
      ? `import { defineShape, ${v.name} } from '@leyyo/core';`
      : `import { defineShape } from '@leyyo/core';${from}`;
  return {
    form: 'shape',
    note: 'No type or tag can say it: the `defineShape` form.',
    code: [
      shapeImport,
      '',
      `interface ${p.dto.name} {`,
      `  ${p.field}: ${p.fieldTs};`,
      '}',
      '',
      `defineShape<${p.dto.name}>('${p.dto.fqn}', {`,
      `  ${p.field}: [${p.call.slice(1)}],`,
      '});',
    ].join('\n'),
  };
}

// ---------------------------------------------------------------------------------------------
// The run

/** The module that defines every example class and records its JSON Schema and SDL. */
function runModule(rows) {
  const imports = new Map();
  const ids = new Map();
  for (const { v } of rows) {
    const id = `${v.name}_${ids.size}`;
    ids.set(v.fqn, id);
    if (!imports.has(v.package)) imports.set(v.package, []);
    imports.get(v.package).push(`${v.name} as ${id}`);
  }
  const lines = [
    `import { Field, Input, Output, setFqn, classRulesOf } from '@leyyo/core';`,
    `import { SchemaBuilder } from '@leyyo/doc';`,
    `import { GraphqlMutation, GraphqlQuery, GraphqlResolver, schemaBuilder } from '@leyyo/graphql';`,
    `import { printSchema } from 'graphql';`,
    ...[...imports].map(([pkg, names]) => `import { ${names.join(', ')} } from '${pkg}';`),
    '',
    'const results: Record<string, unknown> = {};',
    '(globalThis as Record<string, unknown>).__validatorResults = results;',
    '',
    'function record(fqn: string, dto: string, make: () => any): void {',
    '  try {',
    '    const cls = make();',
    '    setFqn(cls, dto);',
    `    const json = new SchemaBuilder({ refPrefix: '#/components/schemas/' });`,
    '    const fields = Object.fromEntries(json.fields(cls).map((f) => [f.name, f.schema]));',
    '    const parts = classRulesOf(cls).map((r) =>',
    "      r.spec.properties?.['json-schema']?.(r.options, {",
    "        direction: 'input', owner: cls, field: '', scope: 'self', node: { kind: 'ref', name: 'object' },",
    '      } as never),',
    '    );',
    '    class Wrap {',
    '      @Field(cls) example!: unknown;',
    '    }',
    "    setFqn(Wrap, dto + 'Request');",
    '    @GraphqlResolver()',
    '    class Resolver {',
    "      @GraphqlQuery() @Output('boolean') ok(): boolean { return true; }",
    "      @GraphqlMutation() @Input(Wrap) @Output('boolean') save(): boolean { return true; }",
    '    }',
    '    const sdl = printSchema(schemaBuilder.build([Resolver]));',
    '    results[fqn] = { fields, parts, sdl };',
    '  } catch (e) {',
    '    results[fqn] = { error: String((e as Error)?.stack ?? e) };',
    '  }',
    '}',
    '',
  ];
  rows.forEach(({ v, p }, index) => {
    // A FQN per run (a class is defined once per FQN); its last segment names the GraphQL type.
    const parts = p.dto.fqn.split('.');
    const fqn = [...parts.slice(0, -1), `v${index}`, parts[parts.length - 1]].join('.');
    lines.push(`record('${v.fqn}', '${fqn}', () => {`);
    lines.push(
      classOf(p, ids.get(v.fqn), v)
        .split('\n')
        .map((l) => `  ${l}`)
        .join('\n'),
    );
    lines.push(`  return ${p.dto.name};`);
    lines.push('});');
  });
  return lines.join('\n');
}

/** The block `input ReviewInput { ... }` of an SDL and the definitions of the scalars it names. */
function graphqlOf(sdl, dto) {
  const head = `input ${dto.name.replace(/Dto$/, '')}Input {`;
  const start = sdl.indexOf(head);
  if (start < 0) throw new Error(`no ${head} in\n${sdl}`);
  // The block may hold descriptions with braces; it ends at the first line that is `}`.
  const end = sdl.indexOf('\n}', start) + 2;
  const block = sdl.slice(start, end);
  const used = new Set([...block.matchAll(/:\s*\[?(\w+)/g)].map((m) => m[1]));
  const scalars = [];
  for (const name of used) {
    if (TYPE_SCALARS.has(name)) continue;
    const at = sdl.indexOf(`scalar ${name}`);
    if (at < 0) continue;
    // The scalar's description stands right above it.
    const before = sdl.slice(0, at);
    const desc = before.endsWith('"""\n')
      ? before.slice(before.lastIndexOf('"""', before.length - 5))
      : '';
    scalars.push(desc + sdl.slice(at, sdl.indexOf('\n', at) < 0 ? undefined : sdl.indexOf('\n', at)));
  }
  const hasDescription = block.includes('"""');
  const emits =
    scalars.length > 0 && hasDescription
      ? 'scalar and description'
      : scalars.length > 0
        ? 'scalar'
        : hasDescription
          ? 'description'
          : 'nothing';
  return { code: [block, ...scalars].join('\n\n'), emits };
}

// ---------------------------------------------------------------------------------------------

async function main(isCheck) {
  const map = workspaces();
  linkPackages(map);
  const curatedModule = await import(pathToFileURL(CURATED).href);
  const curated = new Map(curatedModule.CURATED_VALIDATORS.map((c) => [c.fqn, c]));
  const found = new Map(publicValidators(map).map((v) => [v.fqn, v]));
  const problems = [];
  for (const fqn of found.keys()) {
    if (!curated.has(fqn)) problems.push(`${fqn}: a public validator with no entry in ${path.relative(SITE, CURATED)}`);
  }
  for (const fqn of curated.keys()) {
    if (!found.has(fqn)) problems.push(`${fqn}: curated, but no built manifest has it as a public validator`);
  }
  if (problems.length > 0) return fail(problems);

  const tags = tagsByFqn();
  const formats = formatsByFqn();
  const rows = [...curated.values()].map((c) => {
    const v = found.get(c.fqn);
    return { v, c, p: plan(v, c, tags.get(v.fqn), formats.get(v.fqn)) };
  });

  const ts = require(path.join(SITE, 'node_modules', 'typescript'));
  const source = runModule(rows);
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-validators-run-'));
  const file = path.join(dir, 'examples.mjs');
  fs.writeFileSync(file, compiled.outputText);
  await import(pathToFileURL(file).href);
  const results = globalThis.__validatorResults;

  const out = [];
  for (const { v, c, p } of rows) {
    const r = results[v.fqn];
    if (r === undefined || r.error !== undefined) {
      problems.push(`${v.fqn}: the example failed:\n${r?.error ?? 'not run'}`);
      continue;
    }
    const iface = interfaceBox(p, v, c);
    let jsonSchema;
    if (p.kind === 'class') {
      const part = r.parts.find((x) => x !== undefined);
      jsonSchema = {
        note: 'The OpenAPI document shows no part of a rule on a class: @leyyo/doc reads the rules of fields only. On a field of an object type the validator gives this part:',
        code: JSON.stringify(part ?? {}, null, 2),
      };
    } else {
      jsonSchema = { code: JSON.stringify(r.fields, null, 2) };
    }
    const graphql = graphqlOf(r.sdl, p.dto);
    out.push({
      fqn: v.fqn,
      name: v.name,
      package: v.package,
      targets: v.targets,
      ...(p.kind === 'field' && p.format ? { format: { name: p.format.name, isBranded: p.format.isBranded } } : {}),
      ...(tags.has(v.fqn) ? { tag: `leyyo.${tags.get(v.fqn).name}` } : {}),
      decorator: decoratorBox(p, v),
      interface: iface,
      jsonSchema,
      graphql: {
        emits: graphql.emits,
        ...(graphql.emits === 'nothing' ? { note: 'No counterpart in the schema: the field keeps its plain type.' } : {}),
        code: graphql.code,
      },
    });
  }
  if (problems.length > 0) return fail(problems);

  const text = `${JSON.stringify({ validators: out }, null, 2)}\n`;
  if (isCheck) {
    const old = fs.existsSync(GENERATED) ? fs.readFileSync(GENERATED, 'utf8') : '';
    if (old !== text) return fail([`${path.relative(SITE, GENERATED)} is out of date (npm run validators:generate)`]);
    console.log(`${out.length} validators: up to date`);
    return;
  }
  fs.writeFileSync(GENERATED, text);
  const emits = {};
  for (const o of out) emits[o.graphql.emits] = (emits[o.graphql.emits] ?? 0) + 1;
  const forms = {};
  for (const o of out) forms[o.interface.form] = (forms[o.interface.form] ?? 0) + 1;
  console.log(`wrote ${out.length} validators into ${path.relative(SITE, GENERATED)}`);
  console.log(`interface forms: ${JSON.stringify(forms)}; GraphQL emits: ${JSON.stringify(emits)}`);
}

function fail(problems) {
  for (const p of problems) console.error(p);
  console.error(`${problems.length} problem(s)`);
  process.exitCode = 1;
}

const args = process.argv.slice(2);
main(args.includes('--check')).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
