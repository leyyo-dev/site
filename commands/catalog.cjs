'use strict';

/**
 * What the catalog generators (`validators.cjs`, `pipes.cjs`) share: the packages of leyyo, each
 * loaded from its own repository, the rules of the built manifests, the rule tags of
 * leyyo/rule-mono (`@leyyo/rule-types`, `@leyyo/rule-tr/types`), and values written as type arguments.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { registerHooks } = require('node:module');
const { pathToFileURL } = require('node:url');

const SITE = path.resolve(__dirname, '..');
const LEYYO = path.resolve(SITE, '..');
const RULE_TYPES = path.join(LEYYO, 'rule-mono', 'workspaces', 'types', 'src');
const GRAPHQL = path.join(LEYYO, 'graphql-mono', 'workspaces', 'base', 'dist', 'index.js');

/** The class name of a Velo FQN: `velo.catalog.Review` → `ReviewDto`. */
const dtoOf = (fqn) => `${fqn.split('.').pop()}Dto`;

/** `@leyyo/x` → the folder of its workspace, for every built workspace under `~/projects/leyyo`. */
function workspaces() {
  const map = new Map();
  // LEYYO_SITE_REPOS="cli-mono=.refactor-wt/cli-mono": another checkout of a repository, when its
  // folder under ~/projects/leyyo is on a branch that is not the published one. Read only.
  const others = new Map(
    (process.env['LEYYO_SITE_REPOS'] ?? '')
      .split(',')
      .filter((pair) => pair.includes('='))
      .map((pair) => [pair.split('=')[0].trim(), path.resolve(LEYYO, pair.split('=')[1].trim())]),
  );
  for (const repo of fs.readdirSync(LEYYO, { withFileTypes: true })) {
    if (!repo.isDirectory() || repo.name.startsWith('.') || repo.name === 'node_modules') continue;
    const root = others.get(repo.name) ?? path.join(LEYYO, repo.name);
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
 * The workspaces the lists of the site show: without the private ones (`"private": true`: an
 * application, an example, a test-only workspace), which are never published (the user,
 * 2026-12-16). Linking and running still use `workspaces()`.
 */
function publicWorkspaces() {
  const map = new Map();
  for (const [name, dir] of workspaces()) {
    const json = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (json.private !== true) map.set(name, dir);
  }
  return map;
}

/**
 * Makes every `@leyyo/*` import resolve to its own repository: a folder of links
 * (`node_modules/@leyyo/x` → the workspace), from which the import is resolved again. Other
 * imports resolve as usual, from the repository of the importing file; `graphql` from
 * leyyo/graphql-mono, so a script prints with the copy the schema was built with.
 */
function linkPackages(map, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
  fs.mkdirSync(path.join(dir, 'node_modules', '@leyyo'), { recursive: true });
  for (const [name, folder] of map) fs.symlinkSync(folder, path.join(dir, 'node_modules', name));
  const anchor = pathToFileURL(path.join(dir, 'anchor.mjs')).href;
  const graphql = pathToFileURL(GRAPHQL).href;
  // OpenTelemetry from the folder of @leyyo/app-otel, so an example gets the copy the package uses.
  const otelFolder = map.get('@leyyo/app-otel');
  const otel = otelFolder === undefined ? undefined : pathToFileURL(path.join(otelFolder, 'package.json')).href;
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier.startsWith('@leyyo/')) return next(specifier, { ...context, parentURL: anchor });
      if (specifier === 'graphql') return next(specifier, { ...context, parentURL: graphql });
      if (otel !== undefined && specifier.startsWith('@opentelemetry/')) {
        return next(specifier, { ...context, parentURL: otel });
      }
      return next(specifier, context);
    },
  });
  return dir;
}

/** The public rules of one kind (`validator`, `pipe`) in the built manifests. */
function publicRules(map, kind) {
  const list = [];
  for (const [pkg, folder] of map) {
    const file = path.join(folder, 'dist', 'leyyo.manifest.json');
    if (!fs.existsSync(file)) continue;
    for (const e of JSON.parse(fs.readFileSync(file, 'utf8')).entries ?? []) {
      if (e.kind !== kind || !e.isExported) continue;
      list.push({
        name: e.name,
        fqn: e.fqn,
        package: pkg,
        targets: e.targets ?? ['field'],
        ...(e.mode === undefined ? {} : { mode: e.mode }),
      });
    }
  }
  return list;
}

/** Repositories whose packages are examples, not part of the platform; their entries are left out. */
const EXAMPLE_REPOS = new Set(['playbook-mono', 'samples-mono']);

/**
 * Every exported entry of the built manifests, with its package and repository:
 * `{ pkg, repo, entry }`. Example repositories are left out.
 */
function manifestEntries(map) {
  const list = [];
  for (const [pkg, folder] of map) {
    const repo = path.relative(LEYYO, folder).split(path.sep)[0];
    if (EXAMPLE_REPOS.has(repo)) continue;
    const file = path.join(folder, 'dist', 'leyyo.manifest.json');
    if (!fs.existsSync(file)) continue;
    for (const entry of JSON.parse(fs.readFileSync(file, 'utf8')).entries ?? []) {
      if (entry.isExported) list.push({ pkg, repo, entry });
    }
  }
  return list;
}

/**
 * The packages of leyyo/rule-mono that hold rule tags: each workspace with a `src/tags.ts` that one
 * of its entries exports as a namespace (`export type * as tr from './tags.ts'`). `@leyyo/rule-types`
 * exports `leyyo` from its index; `@leyyo/rule-tr` exports `tr` from its `/types` subpath.
 * `{ src, module, ns }`: the `src` folder, the import path of the entry and the namespace.
 */
function ruleTypeSources() {
  const root = path.join(LEYYO, 'rule-mono', 'workspaces');
  const list = [];
  for (const ws of fs.readdirSync(root).sort()) {
    const src = path.join(root, ws, 'src');
    const pkgFile = path.join(root, ws, 'package.json');
    if (!fs.existsSync(path.join(src, 'tags.ts')) || !fs.existsSync(pkgFile)) continue;
    const name = JSON.parse(fs.readFileSync(pkgFile, 'utf8')).name;
    for (const [file, module] of [['index.ts', name], ['types.ts', `${name}/types`]]) {
      const entry = path.join(src, file);
      if (!fs.existsSync(entry)) continue;
      const ns = /^export type \* as (\w+) from '\.\/tags(?:\.ts)?';/m.exec(fs.readFileSync(entry, 'utf8'))?.[1];
      if (ns !== undefined) {
        list.push({ src, module, ns });
        break;
      }
    }
  }
  return list;
}

/** The rule tags of leyyo/rule-mono, by FQN: `{ name, hasOptions, module, ns }`. */
function tagsByFqn() {
  const map = new Map();
  for (const { src, module, ns } of ruleTypeSources()) {
    const text = fs.readFileSync(path.join(src, 'tags.ts'), 'utf8');
    for (const chunk of text.split(/^export interface /m).slice(1)) {
      const name = /^\w+/.exec(chunk)[0];
      const fqn = /readonly fqn: '([^']+)'/.exec(chunk)?.[1];
      if (fqn !== undefined) map.set(fqn, { name, hasOptions: /readonly options: /.test(chunk), module, ns });
    }
  }
  return map;
}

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
    return `{ ${parts.map(([k, v]) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : quote(k)}: ${v}`).join('; ')} }`;
  }
  return undefined;
}

/** The value of a source written in plain TypeScript without types (`"{ max: 3 }"`). */
function evaluate(source) {
  return source === undefined ? undefined : new Function(`return (${source});`)();
}

/** Compiles a TypeScript module and imports it from a folder of its own. */
async function runTs(source, prefix) {
  const ts = require(path.join(SITE, 'node_modules', 'typescript'));
  const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-run-`));
  const file = path.join(dir, 'examples.mjs');
  fs.writeFileSync(file, compiled.outputText);
  await import(pathToFileURL(file).href);
}

/** Prints the problems and makes the command fail. */
function fail(problems) {
  for (const p of problems) console.error(p);
  console.error(`${problems.length} problem(s)`);
  process.exitCode = 1;
}

/** Writes a generated file, or with `--check` fails when it is out of date. */
function writeOrCheck(file, text, isCheck, script) {
  if (isCheck) {
    const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    if (old !== text) {
      fail([`${path.relative(SITE, file)} is out of date (npm run ${script})`]);
      return false;
    }
    return true;
  }
  fs.writeFileSync(file, text);
  return true;
}

module.exports = {
  SITE,
  LEYYO,
  RULE_TYPES,
  ruleTypeSources,
  dtoOf,
  workspaces,
  publicWorkspaces,
  linkPackages,
  publicRules,
  manifestEntries,
  tagsByFqn,
  quote,
  typeLiteral,
  evaluate,
  runTs,
  fail,
  writeOrCheck,
};
