'use strict';

/**
 * Writes `src/data/catalogs.generated.json`, the data of the catalog pages (`/catalog/errors/`,
 * `/catalog/env/`, `/catalog/literals/`), from the built manifests of every leyyo repository
 * (`dist/leyyo.manifest.json`; the example repositories are left out). Run by hand on a developer
 * machine, from the site's folder; the Cloudflare build only reads the generated file.
 *
 *   node commands/manifest-catalogs.cjs            writes the file
 *   node commands/manifest-catalogs.cjs --check    exits 1 when the file is out of date
 *
 * - errors: every public error class with its parent, its message and params, and its status;
 *   a class without its own status takes the nearest one up its chain of parents.
 * - env: every config section (`@Config`) with its keys; every settings class (no keys: changed
 *   through the hub, never from the environment).
 * - literals: every public literal with its values.
 */

const path = require('node:path');
const { SITE, workspaces, manifestEntries, fail, writeOrCheck } = require('./catalog.cjs');

const GENERATED = path.join(SITE, 'src', 'data', 'catalogs.generated.json');

const byName = (a, b) => a.package.localeCompare(b.package) || a.name.localeCompare(b.name);

/** The status of an error: its own, or the nearest of its parents (same package first). */
function statusOf(entry, pkg, errors, seen = new Set()) {
  if (entry.status !== undefined) return { status: entry.status, isInherited: false };
  if (entry.parent === undefined || seen.has(entry.name)) return undefined;
  seen.add(entry.name);
  const parent =
    errors.find((e) => e.entry.name === entry.parent && e.pkg === pkg) ??
    errors.find((e) => e.entry.name === entry.parent && e.pkg === '@leyyo/core') ??
    errors.find((e) => e.entry.name === entry.parent);
  if (parent === undefined) return undefined;
  const found = statusOf(parent.entry, parent.pkg, errors, seen);
  return found === undefined ? undefined : { status: found.status, isInherited: true };
}

/**
 * The environment key of a config field. A section without a prefix reads the field's own key
 * (`NODE_ENV`), as the config engine does; the manifest writes `_NODE_ENV` for it today
 * (leyyo/cli-mono `workspaces/manifest/src/extract.ts`).
 */
function envOf(field, prefix) {
  if (field.env === undefined) return undefined;
  return prefix === '' && field.env.startsWith('_') ? field.env.slice(1) : field.env;
}

function fieldsOf(fields, prefix) {
  return (fields ?? []).map((f) => ({
    name: f.name,
    ...(prefix === undefined ? {} : { env: envOf(f, prefix) }),
    type: f.type,
    ...(f.initial === undefined ? {} : { initial: f.initial }),
    isOptional: f.isOptional === true,
    isSecret: f.isSecret === true,
  }));
}

function main(isCheck) {
  const all = manifestEntries(workspaces());
  const problems = [];
  const errors = all.filter((x) => x.entry.kind === 'error');
  const out = {
    errors: errors
      .map(({ pkg, entry }) => {
        const status = statusOf(entry, pkg, errors);
        return {
          name: entry.name,
          ...(entry.fqn === undefined ? {} : { fqn: entry.fqn }),
          package: pkg,
          ...(entry.parent === undefined ? {} : { parent: entry.parent }),
          ...(status === undefined ? {} : status),
          ...(entry.message === undefined ? {} : { message: entry.message }),
          params: entry.params ?? [],
        };
      })
      .sort(byName),
    configs: all
      .filter((x) => x.entry.kind === 'config')
      .map(({ pkg, entry }) => ({
        name: entry.name,
        ...(entry.fqn === undefined ? {} : { fqn: entry.fqn }),
        package: pkg,
        prefix: entry.prefix ?? '',
        fields: fieldsOf(entry.fields, entry.prefix ?? ''),
      }))
      .sort(byName),
    settings: all
      .filter((x) => x.entry.kind === 'settings')
      .map(({ pkg, entry }) => ({
        name: entry.name,
        ...(entry.fqn === undefined ? {} : { fqn: entry.fqn }),
        package: pkg,
        fields: fieldsOf(entry.fields, undefined),
      }))
      .sort(byName),
    literals: all
      .filter((x) => x.entry.kind === 'literal')
      .map(({ pkg, entry }) => ({
        name: entry.name,
        ...(entry.fqn === undefined ? {} : { fqn: entry.fqn }),
        package: pkg,
        values: entry.values ?? [],
      }))
      .sort(byName),
  };
  for (const c of out.configs) {
    if (c.fields.some((f) => f.env === undefined)) problems.push(`${c.name}: a field without its key`);
  }
  if (problems.length > 0) return fail(problems);
  const text = `${JSON.stringify(out, null, 2)}\n`;
  if (!writeOrCheck(GENERATED, text, isCheck, 'catalogs:generate')) return;
  const keys = out.configs.reduce((n, c) => n + c.fields.length, 0);
  console.log(
    `${isCheck ? 'up to date' : `wrote ${path.relative(SITE, GENERATED)}`}: ${out.errors.length} errors, ` +
      `${out.configs.length} config sections (${keys} keys), ${out.settings.length} settings, ` +
      `${out.literals.length} literals`,
  );
}

main(process.argv.slice(2).includes('--check'));
