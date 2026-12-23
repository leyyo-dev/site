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
 * - the tags and format types of the rule packages of leyyo/rule-mono (`src/tags.ts` and
 *   `formats.ts` of `@leyyo/rule-types`, `@leyyo/rule-tr/types`, ...): which one names the
 *   validator's FQN, and whether it is branded (`Format`) or only constrained (`Constrained`);
 * - `src/data/validators.curated.ts`: the family, the example (field, `@Field` type, argument)
 *   and the NestJS line, which the code can't say;
 * - then it writes each example as a DTO class, compiles it with TypeScript and runs it against
 *   the built packages: the JSON Schema of the field is what `SchemaBuilder` of `@leyyo/doc` gives
 *   (the builder of the OpenAPI 3.1 document), the GraphQL is the SDL `schemaBuilder` of
 *   `@leyyo/graphql` prints for the input type. Each package is loaded once, from its own
 *   repository (`workspaces/<name>/dist`), never the copies in another repository's node_modules.
 */

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const {
  SITE,
  ruleTypeSources,
  dtoOf,
  workspaces,
  linkPackages,
  publicRules,
  tagsByFqn,
  typeLiteral,
  evaluate,
  runTs,
  fail,
  writeOrCheck,
} = require('./catalog.cjs');

const CURATED = path.join(SITE, 'src', 'data', 'validators.curated.ts');
const GENERATED = path.join(SITE, 'src', 'data', 'validators.generated.json');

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
// What the code says: format types (the manifests and the tags are read by catalog.cjs)

/**
 * The format types of the packages with rule tags (`@leyyo/rule-types`, `@leyyo/rule-tr/types`),
 * by FQN: `{ name, hasOptions, isBranded, primitive, module }`.
 */
function formatsByFqn() {
  const map = new Map();
  for (const { src, module } of ruleTypeSources()) {
    const file = path.join(src, 'formats.ts');
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8').replace(/\s+/g, ' ');
    const re =
      /export type (\w+)(<[^=]*?(?:= [^>]*?)?>)? = (Format|Constrained)<\s*'([^']+)'\s*(?:,\s*(\w+)\s*)?(?:,\s*(\w+)\s*)?>/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      map.set(m[4], {
        name: m[1],
        hasOptions: m[5] !== undefined && m[5] !== 'undefined',
        isBranded: m[3] === 'Format',
        primitive: m[6] ?? 'string',
        module,
      });
    }
  }
  return map;
}

/** The `import type` lines of names by their module: `[['Tckn', '@leyyo/rule-tr/types'], ...]`. */
function typeImports(pairs) {
  const byModule = new Map();
  for (const [name, module] of pairs) {
    const names = byModule.get(module) ?? [];
    if (!names.includes(name)) names.push(name);
    byModule.set(module, names);
  }
  return [...byModule].map(([module, names]) => `import type { ${names.join(', ')} } from '${module}';`);
}

// ---------------------------------------------------------------------------------------------
// The boxes

/** How a validator is written in each box, from the code and its curated example. */
function plan(v, curated, tag, format) {
  const ex = curated.example;
  // an argument that names what its setup defines is shown and run as it is, never evaluated here
  const value = ex.setup === undefined ? evaluate(ex.args) : undefined;
  const typeArg =
    ex.args === undefined ? '' : ex.setup === undefined ? typeLiteral(value) : undefined;
  const call = `@${v.name}(${ex.args ?? ''})`;
  const dto = { fqn: ex.dto, name: dtoOf(ex.dto) };
  if (ex.type === 'class') {
    // the keys of the class: the names a key rule lists, or the fields a comparison names
    // (`{ field, op, other }` of CompareFields, one or a list)
    const names = (Array.isArray(value) ? value : [value]).flatMap((n) =>
      typeof n === 'string' ? [n] : [n.field, n.other],
    );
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
    tagType = `${fieldTs} & ${tag.ns}.${tag.name}${ex.args === undefined ? '' : `<${typeArg}>`}`;
  }
  return {
    kind: 'field',
    call,
    field: ex.field,
    fieldType: ex.type,
    fieldTs,
    format,
    formatType,
    tag,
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
    // every decorator on its own line, above its member (the user, 2026-12-03)
    const fields = p.names.flatMap((n, i) => [
      ...(i === 0 ? [] : ['']),
      `  @Field('string | undefined')`,
      `  ${n}?: string;`,
    ]);
    return [call, `class ${p.dto.name} {`, ...fields, '}'].join('\n');
  }
  const lines = [];
  if (p.format?.isBranded && p.formatType !== undefined) {
    lines.push(`  @Field('${v.fqn}')`);
    if (p.formatType.includes('<')) lines.push(`  ${call}`);
    lines.push(`  ${p.field}!: ${p.fieldTs};`, '');
    lines.push(`  @Field('${p.fieldType}')`, `  ${call}`, `  ${p.field}AsSent!: ${p.fieldTs};`);
  } else {
    lines.push(`  @Field('${p.fieldType}')`, `  ${call}`, `  ${p.field}!: ${p.fieldTs};`);
  }
  return [`class ${p.dto.name} {`, ...lines, '}'].join('\n');
}

/**
 * The setup of an example (`example.setup`): its one-line imports, and the code that defines what
 * the decorator's argument names (`() => repairMachine`).
 */
function setupOf(curated) {
  const lines = (curated.example.setup ?? '').split('\n');
  const imports = lines.filter((l) => /^import\s/.test(l));
  const body = lines.filter((l) => !/^import\s/.test(l)).join('\n').trim();
  return { imports, body };
}

/** Imports and code above a box's class or shape: the box's own imports, then the setup's. */
function withSetup(imports, rest, curated) {
  const setup = setupOf(curated);
  // one import per module: the names of the same module joined, in the order they came
  const byModule = new Map();
  const other = [];
  for (const line of [...imports, ...setup.imports]) {
    const m = /^import \{ ([^}]*) \} from (['"][^'"]+['"]);$/.exec(line);
    if (m === null) other.push(line);
    else {
      const names = byModule.get(m[2]) ?? [];
      for (const n of m[1].split(',').map((x) => x.trim())) if (!names.includes(n)) names.push(n);
      byModule.set(m[2], names);
    }
  }
  const all = [
    ...[...byModule].map(([from, names]) => `import { ${names.join(', ')} } from ${from};`),
    ...new Set(other),
  ];
  return [all.join('\n'), ...(setup.body === '' ? [] : [setup.body]), rest].join('\n\n');
}

/** The decorator box: the imports and the class. */
function decoratorBox(p, v, curated) {
  const imports = [`import { Field } from '@leyyo/core';`];
  imports.push(
    v.package === '@leyyo/core'
      ? `import { Field, ${v.name} } from '@leyyo/core';`
      : `import { ${v.name} } from '${v.package}';`,
  );
  const head = v.package === '@leyyo/core' ? imports.slice(1) : imports;
  return withSetup(head, classOf(p, v.name, v), curated);
}

/** The interface box: a format type, a tag, or `defineShape` when a type can't say it. */
function interfaceBox(p, v, curated) {
  if (p.kind === 'class') {
    if (!p.tag || p.typeArg === undefined) throw new Error(`${v.fqn}: a class rule without a tag`);
    const fields = p.names.map((n) => `  ${n}?: string;`);
    return {
      form: 'tag',
      code: [
        ...typeImports([[p.tag.ns, p.tag.module]]),
        '',
        `interface ${p.dto.name} extends ${p.tag.ns}.${p.tag.name}<${p.typeArg}> {`,
        ...fields,
        '}',
      ].join('\n'),
    };
  }
  if (p.formatType !== undefined) {
    const lines = [`  ${p.field}: ${p.formatType};`];
    const names = [[p.formatType.replace(/<.*$/, ''), p.format.module]];
    if (p.format.isBranded) {
      if (p.tagType !== undefined) {
        lines.push(`  ${p.field}AsSent: ${p.tagType};`);
        names.push([p.tag.ns, p.tag.module]);
      }
    } else if (p.tagType !== undefined) {
      lines[0] += ` // or ${p.tagType}`;
      names.push([p.tag.ns, p.tag.module]);
    }
    return {
      form: 'format',
      code: [
        ...typeImports(names),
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
        ...typeImports([[p.tag.ns, p.tag.module]]),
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
    code: withSetup(shapeImport.split('\n'), [
      `interface ${p.dto.name} {`,
      `  ${p.field}: ${p.fieldTs};`,
      '}',
      '',
      `defineShape<${p.dto.name}>('${p.dto.fqn}', {`,
      `  ${p.field}: [${p.call.slice(1)}],`,
      '});',
    ].join('\n'), curated),
  };
}

// ---------------------------------------------------------------------------------------------
// The run

/** The module that defines every example class and records its JSON Schema and SDL. */
function runModule(rows) {
  const imports = new Map();
  const setupImports = new Set(rows.flatMap(({ c }) => setupOf(c).imports));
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
    ...setupImports,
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
  rows.forEach(({ v, p, c }, index) => {
    // A FQN per run (a class is defined once per FQN); its last segment names the GraphQL type.
    const parts = p.dto.fqn.split('.');
    const fqn = [...parts.slice(0, -1), `v${index}`, parts[parts.length - 1]].join('.');
    lines.push(`record('${v.fqn}', '${fqn}', () => {`);
    const setup = setupOf(c).body;
    if (setup !== '') lines.push(setup.split('\n').map((l) => `  ${l}`).join('\n'));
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
  linkPackages(map, 'leyyo-validators');
  const curatedModule = await import(pathToFileURL(CURATED).href);
  const curated = new Map(curatedModule.CURATED_VALIDATORS.map((c) => [c.fqn, c]));
  const found = new Map(publicRules(map, 'validator').map((v) => [v.fqn, v]));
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

  await runTs(runModule(rows), 'leyyo-validators');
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
      ...(tags.has(v.fqn) ? { tag: `${tags.get(v.fqn).ns}.${tags.get(v.fqn).name}` } : {}),
      decorator: decoratorBox(p, v, c),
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
  if (!writeOrCheck(GENERATED, text, isCheck, 'validators:generate')) return;
  if (isCheck) {
    console.log(`${out.length} validators: up to date`);
    return;
  }
  const emits = {};
  for (const o of out) emits[o.graphql.emits] = (emits[o.graphql.emits] ?? 0) + 1;
  const forms = {};
  for (const o of out) forms[o.interface.form] = (forms[o.interface.form] ?? 0) + 1;
  console.log(`wrote ${out.length} validators into ${path.relative(SITE, GENERATED)}`);
  console.log(`interface forms: ${JSON.stringify(forms)}; GraphQL emits: ${JSON.stringify(emits)}`);
}

const args = process.argv.slice(2);
main(args.includes('--check')).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
