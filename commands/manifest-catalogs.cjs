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
 *   through the hub, never from the environment). The manifest sees the fields a class declares
 *   itself; the fields it inherits, or gets from a mixin (`awsCredentials.fieldsOf(Base)` of
 *   `@leyyo/cloud-aws`), are read at run time: each config class is loaded from its package and its
 *   fields are taken from the core (`fieldsOf`), keyed the way the config engine keys them.
 * - literals: every public literal with its values.
 * - areas: every provider area with its base class and the providers that extend it, each with
 *   its `direction` when its class or one it extends declares one (`static direction`).
 * - drivers: every driver of a data source (the manifest's kind `driver`: a class with `create`
 *   and a `static direction`), with its direction (`inbound`, `outbound`, `mixed`), its source and
 *   its area: the base class at the top of its parents (`QueueBase` → `queue`), when the base
 *   package of that area (`@leyyo/queue`) is there. A driver has no FQN, so it is no object.
 * - objects: every exported object with an FQN, for its page `/o-<fqn>/` (site-31): its kind,
 *   package, source and what its kind records (status, message, values, targets, routes, fields).
 *   A config section whose FQN is a constant (`@Config(BROKER_KAFKA_CONFIG, ...)`) takes it from
 *   the class at run time; a section made with `forkConfig` names its base (`forkOf`), and the
 *   config of a data source driver, which a named instance reads under `<PREFIX>_<NAME>_*`, says
 *   so (`isNamed`).
 */

const fs = require('node:fs');
const path = require('node:path');
const {
  SITE,
  LEYYO,
  workspaces,
  publicWorkspaces,
  linkPackages,
  manifestEntries,
  fail,
  writeOrCheck,
} = require('./catalog.cjs');
const removed = require('./removed.cjs');

const GENERATED = path.join(SITE, 'src', 'data', 'catalogs.generated.json');

const byName = (a, b) => a.package.localeCompare(b.package) || a.name.localeCompare(b.name);

/**
 * A manifest reference (cli-manifest 2.0.107): `Name` (same package), `ns.Name` (an FQN) or
 * `@package/Name` (another package, a subpath kept), or `file#Name` (cli-manifest 2.0.110: a name
 * two classes of the package share); type arguments may follow. Older manifests
 * carry the bare name. The object's name is what follows the last `#`, `.` or `/`, before a `<`.
 */
function refName(ref) {
  const bare = (ref ?? '').replace(/<[\s\S]*$/, '').trim();
  return bare.slice(Math.max(bare.lastIndexOf('.'), bare.lastIndexOf('/'), bare.lastIndexOf('#')) + 1);
}

/** The package a reference names (`@leyyo/broker/BrokerBase` → `@leyyo/broker`); `undefined` otherwise. */
function refPackage(ref) {
  const bare = (ref ?? '').replace(/<[\s\S]*$/, '').trim();
  if (!bare.startsWith('@')) return undefined;
  const parts = bare.split('/');
  return parts.slice(0, 2).join('/');
}

/** The error a reference points to: by FQN, by its package, then same package, core, any. */
function findParent(ref, pkg, errors) {
  const bare = (ref ?? '').replace(/<[\s\S]*$/, '').trim();
  const name = refName(ref);
  const from = refPackage(ref);
  return (
    errors.find((e) => e.entry.fqn !== undefined && e.entry.fqn === bare) ??
    (from === undefined ? undefined : errors.find((e) => e.entry.name === name && e.pkg === from)) ??
    errors.find((e) => e.entry.name === name && e.pkg === pkg) ??
    errors.find((e) => e.entry.name === name && e.pkg === '@leyyo/core') ??
    errors.find((e) => e.entry.name === name)
  );
}

/** The status of an error: its own, or the nearest of its parents (same package first). */
function statusOf(entry, pkg, errors, seen = new Set()) {
  if (entry.status !== undefined) return { status: entry.status, isInherited: false };
  if (entry.parent === undefined || seen.has(entry.name)) return undefined;
  seen.add(entry.name);
  const parent = findParent(entry.parent, pkg, errors);
  if (parent === undefined) return undefined;
  const found = statusOf(parent.entry, parent.pkg, errors, seen);
  return found === undefined ? undefined : { status: found.status, isInherited: true };
}

/** The parameter lists of the constructors a class declares itself, from its source; overloads first. */
function ownConstructors(file, name) {
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const start = text.search(new RegExp(`class ${name}\\b`));
  if (start < 0) return [];
  const open = text.indexOf('{', start);
  let depth = 0;
  let end = open;
  for (; end < text.length; end++) {
    if (text[end] === '{') depth++;
    else if (text[end] === '}' && --depth === 0) break;
  }
  const body = text.slice(open, end);
  const found = [];
  for (const m of body.matchAll(/^ {2}constructor\(/gm)) {
    let i = m.index + m[0].length;
    let level = 1;
    const from = i;
    for (; i < body.length && level > 0; i++) {
      if (body[i] === '(') level++;
      else if (body[i] === ')') level--;
    }
    const params = body
      .slice(from, i - 1)
      .replace(/\b(?:private|protected|public|readonly|override)\s+/g, '')
      .replace(/\s+/g, ' ')
      .replace(/,\s*$/, '')
      .trim();
    found.push({ params, isOverload: /^\s*;/.test(body.slice(i)) });
  }
  const overloads = found.filter((f) => f.isOverload);
  return (overloads.length > 0 ? overloads : found).map((f) => f.params);
}

/**
 * The constructors of an error that differ from the two of `BaseError` (`(params?)` and
 * `(message?, params?)`): its own, or the nearest of its parents (site-47).
 */
function constructorsOf(entry, pkg, errors, folders, seen = new Set()) {
  if (entry.name === 'BaseError' || seen.has(entry.name)) return undefined;
  seen.add(entry.name);
  const own = ownConstructors(path.join(folders.get(pkg) ?? '', entry.file), entry.name);
  if (own.length > 0) return own;
  if (entry.parent === undefined) return undefined;
  const parent = findParent(entry.parent, pkg, errors);
  return parent === undefined ? undefined : constructorsOf(parent.entry, parent.pkg, errors, folders);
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


/** `poolSize` → `POOL_SIZE`, as the config engine names keys (`keyOfName(..., 'upper-snake')`). */
function upperSnake(name) {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
    .toUpperCase();
}

/** A type node of the core as TypeScript writes it: `leyyo.core.Integer | undefined`. */
function textOf(node) {
  if (node === undefined || node === null) return 'unknown';
  switch (node.kind) {
    case 'ref':
      return node.args !== undefined && node.args.length > 0
        ? `${node.name}<${node.args.map(textOf).join(', ')}>`
        : node.name;
    case 'array':
      return `${textOf(node.item)}[]`;
    case 'tuple':
      return `[${node.items.map(textOf).join(', ')}]`;
    case 'union':
      return node.items.map(textOf).join(' | ');
    case 'intersection':
      return node.items.map(textOf).join(' & ');
    case 'literal':
      return JSON.stringify(node.value).replace(/^"|"$/g, "'");
    default:
      return 'unknown';
  }
}

const hasUndefined = (node) =>
  node?.kind === 'union' && node.items.some((i) => i.kind === 'ref' && i.name === 'undefined');

/** The nested config class of a field (`pool: SqlPoolConfig`), as the config engine finds it. */
function nestedOf(core, node) {
  const real =
    node?.kind === 'union'
      ? node.items.find((i) => !(i.kind === 'ref' && ['undefined', 'null'].includes(i.name)))
      : node;
  if (real?.kind !== 'ref' || (real.args ?? []).length > 0) return undefined;
  const cls = core.classOfNode(real);
  return cls !== undefined && core.fieldsOf(cls).length > 0 ? cls : undefined;
}

/** The keys of a config class and of its nested classes (`POOL_MIN` of `pool.min`). */
function fieldsOfClass(core, secret, cls, prefix, path) {
  let defaults = {};
  try {
    defaults = new cls();
  } catch {
    defaults = {};
  }
  return core.fieldsOf(cls).flatMap((f) => {
    const env = prefix === '' ? upperSnake(f.name) : `${prefix}_${upperSnake(f.name)}`;
    const name = path === '' ? f.name : `${path}.${f.name}`;
    const nested = nestedOf(core, f.node);
    if (nested !== undefined) return fieldsOfClass(core, secret, nested, env, name);
    const isSecret = core.registry.decoratorsOf(cls, { member: f.name }).some((d) => d.def.isA(secret));
    const value = defaults?.[f.name];
    return [
      {
        name,
        env,
        type: textOf(f.node),
        ...(value === undefined || typeof value === 'object' ? {} : { initial: String(value) }),
        isOptional: hasUndefined(f.node),
        isSecret,
      },
    ];
  });
}

/**
 * The fields of the config classes as the core sees them at run time, by `package|class`: every
 * field the class has, declared, inherited or added by a mixin. A package that does not load (a
 * missing native library) is left to its manifest, with a line on the console.
 */
async function runtimeFields(configEntries) {
  const map = new Map();
  const classes = new Map();
  linkPackages(workspaces(), 'leyyo-catalogs');
  const core = await import('@leyyo/core');
  const secret = core.registry.get(core.Secret);
  const folders = workspaces();
  for (const { pkg, entry } of configEntries) {
    // An application exports nothing to load; its manifest is all there is.
    const manifest = JSON.parse(fs.readFileSync(path.join(folders.get(pkg) ?? '', 'package.json'), 'utf8'));
    if (manifest.main === undefined && manifest.exports === undefined) continue;
    let cls;
    try {
      cls = (await import(pkg))[entry.name];
    } catch (e) {
      console.warn(`${pkg}: not loaded (${String(e?.message ?? e).split('\n')[0]}); its manifest is used`);
      continue;
    }
    if (typeof cls !== 'function') continue;
    const fields = fieldsOfClass(core, secret, cls, entry.prefix ?? '', '');
    map.set(`${pkg}|${entry.name}`, fields);
    classes.set(`${pkg}|${entry.name}`, cls);
  }
  // The FQN of each class, and the section a `forkConfig` copy extends.
  const meta = new Map();
  const keyOf = new Map([...classes].map(([key, cls]) => [cls, key]));
  for (const [key, cls] of classes) {
    const fqn = core.getFqn(cls);
    // The first config among its ancestors: a fork may extend a class that is no config itself
    // (`BucketSftpConfig` -> `BucketSftpFields` -> `LegacySftpConfig`).
    let base;
    for (let parent = Object.getPrototypeOf(cls); typeof parent === 'function' && base === undefined; parent = Object.getPrototypeOf(parent)) {
      base = keyOf.get(parent);
    }
    meta.set(key, {
      ...(typeof fqn === 'string' ? { fqn } : {}),
      ...(base === undefined ? {} : { forkOf: base }),
    });
  }
  return { fields: map, meta };
}

/**
 * The areas whose drivers take named instances: a base setup that reads the driver's config
 * through `sourceSettings.of(..., { area: '<area>', ... })` forks it per name
 * (`<PREFIX>_<NAME>_*`). A config of a package `@leyyo/<area>-*` (not `-migrate`) is the config of
 * such a driver.
 */
function namedAreas(folders) {
  const areas = new Set();
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, d.name);
      if (d.isDirectory()) walk(full);
      else if (d.name.endsWith('.ts') && !d.name.endsWith('.test.ts')) {
        const text = fs.readFileSync(full, 'utf8');
        for (const m of text.matchAll(/sourceSettings\.of\([^)]*?area: '([a-z0-9-]+)'/gs)) areas.add(m[1]);
      }
    }
  };
  for (const folder of folders.values()) {
    const src = path.join(folder, 'src');
    if (fs.existsSync(src)) walk(src);
  }
  return areas;
}

/** The fields of an entry an object page shows, by kind; the big ones (configs) live elsewhere. */
const OBJECT_FIELDS = [
  'parent',
  'message',
  'params',
  'values',
  'targets',
  'contexts',
  'repeat',
  'conflicts',
  'mode',
  'routes',
  'path',
  'contract',
  'model',
  'prefix',
];

/**
 * The fields of a config: those of its manifest, in the order of the class at run time, with the
 * fields only the run time knows (inherited, from a mixin) added where the class has them. A field
 * of the manifest whose keys are nested (`LINK_BASE_URL` of `link`) stays as the manifest has it.
 */
function mergeFields(staticFields, live) {
  if (live === undefined) return staticFields;
  const byEnv = new Map(staticFields.map((f) => [f.env, f]));
  const used = new Set();
  const out = [];
  for (const f of live) {
    const own = byEnv.get(f.env);
    if (own !== undefined) {
      out.push(own);
      used.add(own.env);
      continue;
    }
    const nested = staticFields.filter((s) => s.env !== undefined && s.env.startsWith(`${f.env}_`));
    if (nested.length > 0) {
      for (const n of nested) if (!used.has(n.env)) out.push(n), used.add(n.env);
      continue;
    }
    out.push(f);
  }
  for (const f of staticFields) if (!used.has(f.env)) out.push(f);
  return out;
}

/**
 * Bases of providers that are neither an area's class nor an exported provider: a provider that
 * extends one of them is in the area of the class given here.
 */
const PROVIDER_BASES = { HttpFunctionProvider: 'HttpServerProvider', NodeHttpServerProvider: 'HttpServerProvider', FetchServerProvider: 'HttpServerProvider' };

/** Area classes whose type parameter is not the library's object (`native`): the log schema's is its targets. */
const NOT_NATIVE = new Set(['LogSchemaProvider']);

/** The area of a provider entry, through its parent class; `undefined` when none is found. */
function areaOf(entry, areas, providers, seen = new Set()) {
  if (entry.area !== undefined) return entry.area;
  const parent = refName(entry.parent);
  if (parent === '' || seen.has(parent)) return undefined;
  seen.add(parent);
  const base = areas.find((a) => a.entry.name === parent);
  if (base !== undefined) return base.entry.area;
  const via = PROVIDER_BASES[parent];
  if (via !== undefined) return areas.find((a) => a.entry.name === via)?.entry.area;
  const up = providers.find((x) => x.entry.name === parent);
  return up === undefined ? undefined : areaOf(up.entry, areas, providers, seen);
}

/** What a connection does with its server: `ConnectionDirectionItems` of `@leyyo/core`. */
const DIRECTIONS = ['inbound', 'outbound', 'mixed'];

/** A parent as one line: the manifest keeps the line breaks of long type arguments. */
function parentText(parent) {
  return parent
    .replace(/\s+/g, ' ')
    .replace(/<\s+/g, '<')
    .replace(/,?\s+>/g, '>')
    .trim();
}

/** `Widecolumn` → `widecolumn`, `HttpClient` → `http-client`. */
function kebab(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * The area of a driver entry: the base class at the top of its parents (`BucketR2` → `BucketS3` →
 * `BucketBase` → `bucket`), when the area has its base package (`@leyyo/bucket`); `undefined`
 * otherwise. A driver of another repository's base is in that base's area (`NewsqlCockroach`
 * extends `SqlPostgres`: `sql`).
 */
function driverAreaOf({ pkg, entry }, drivers, folders, seen = new Set()) {
  const parent = refName(entry.parent);
  if (parent === '' || seen.has(parent)) return undefined;
  seen.add(parent);
  const up =
    drivers.find((x) => x.entry.name === parent && x.pkg === pkg) ??
    drivers.find((x) => x.entry.name === parent);
  if (up !== undefined) return driverAreaOf(up, drivers, folders, seen);
  const base = /^([A-Z][A-Za-z0-9]*)Base$/.exec(parent);
  if (base === null) return undefined;
  const area = kebab(base[1]);
  return folders.has(`@leyyo/${area}`) ? area : undefined;
}

async function main(isCheck) {
  const all = manifestEntries(publicWorkspaces());
  const runtime = await runtimeFields(all.filter((x) => x.entry.kind === 'config'));
  const live = runtime.fields;
  const folders = publicWorkspaces();
  const named = namedAreas(folders);
  // A migrate package of an area runs migrations; it is no driver.
  const isNamedConfig = (pkg) =>
    !pkg.endsWith('-migrate') && [...named].some((a) => pkg.startsWith(`@leyyo/${a}-`));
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
      .map(({ pkg, entry }) => {
        const meta = runtime.meta.get(`${pkg}|${entry.name}`) ?? {};
        const fqn = entry.fqn ?? meta.fqn;
        const base = meta.forkOf === undefined ? undefined : runtime.meta.get(meta.forkOf);
        return {
        name: entry.name,
        ...(fqn === undefined ? {} : { fqn }),
        package: pkg,
        ...(base === undefined
          ? {}
          : { forkOf: base.fqn ?? meta.forkOf.split('|')[1] }),
        ...(isNamedConfig(pkg) ? { isNamed: true } : {}),
        prefix: entry.prefix ?? '',
        fields: mergeFields(fieldsOf(entry.fields, entry.prefix ?? ''), live.get(`${pkg}|${entry.name}`)),
        };
      })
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
  const areaEntries = all.filter((x) => x.entry.kind === 'area');
  const providerEntries = all.filter((x) => x.entry.kind === 'provider');
  out.areas = areaEntries
    .map(({ pkg, entry }) => ({
      area: entry.area,
      base: entry.name,
      package: pkg,
      providers: providerEntries
        .filter((x) => areaOf(x.entry, areaEntries, providerEntries) === entry.area)
        .map((x) => ({
          name: x.entry.name,
          package: x.pkg,
          ...(/<(.+)>$/.test(x.entry.parent ?? '') && !NOT_NATIVE.has(entry.name)
            ? { native: /<(.+)>$/.exec(x.entry.parent)[1] }
            : {}),
          ...(x.entry.direction === undefined ? {} : { direction: x.entry.direction }),
        }))
        .sort((a, b) => a.package.localeCompare(b.package) || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.area.localeCompare(b.area));
  for (const x of providerEntries) {
    if (areaOf(x.entry, areaEntries, providerEntries) === undefined) {
      problems.push(`${x.entry.name} (${x.pkg}): its area is not found; add its base to PROVIDER_BASES`);
    }
  }
  for (const c of out.configs) {
    if (c.fields.some((f) => f.env === undefined)) problems.push(`${c.name}: a field without its key`);
  }
  const configFqn = new Map(out.configs.map((c) => [`${c.package}|${c.name}`, c.fqn]));
  const sourceOf = (pkg, repo, file) =>
    path.join(path.relative(path.join(LEYYO, repo), folders.get(pkg) ?? ''), file).split(path.sep).join('/');
  const driverEntries = all.filter((x) => x.entry.kind === 'driver');
  out.drivers = driverEntries
    .map((x) => {
      const area = driverAreaOf(x, driverEntries, folders);
      return {
        name: x.entry.name,
        package: x.pkg,
        repo: x.repo,
        ...(area === undefined ? {} : { area }),
        direction: x.entry.direction,
        ...(x.entry.doc === undefined ? {} : { doc: x.entry.doc }),
        ...(x.entry.parent === undefined ? {} : { parent: parentText(x.entry.parent) }),
        file: x.entry.file,
        source: sourceOf(x.pkg, x.repo, x.entry.file),
        line: x.entry.line,
      };
    })
    .sort(byName);
  const seenDriver = new Set();
  for (const d of out.drivers) {
    const key = `${d.package}|${d.name}`;
    if (seenDriver.has(key)) problems.push(`${d.name} (${d.package}): two driver entries`);
    seenDriver.add(key);
    if (!DIRECTIONS.includes(d.direction)) {
      problems.push(`${d.name} (${d.package}): a driver without a direction (${d.direction})`);
    }
  }
  for (const a of out.areas) {
    for (const p of a.providers) {
      if (p.direction !== undefined && !DIRECTIONS.includes(p.direction)) {
        problems.push(`${p.name} (${p.package}): an unknown direction (${p.direction})`);
      }
    }
  }
  out.objects = all
    .map(({ pkg, repo, entry }) => ({ pkg, repo, entry, fqn: entry.fqn ?? (entry.kind === 'config' ? configFqn.get(`${pkg}|${entry.name}`) : undefined) }))
    .filter((x) => x.fqn !== undefined)
    .map(({ pkg, repo, entry, fqn }) => {
      const status = entry.kind === 'error' ? statusOf(entry, pkg, errors) : undefined;
      const constructors = entry.kind === 'error' ? constructorsOf(entry, pkg, errors, folders) : undefined;
      const extra = Object.fromEntries(OBJECT_FIELDS.filter((k) => entry[k] !== undefined).map((k) => [k, entry[k]]));
      const fields = ['config', 'settings'].includes(entry.kind) ? undefined : entry.fields;
      return {
        fqn,
        kind: entry.kind,
        name: entry.name,
        package: pkg,
        repo,
        source: sourceOf(pkg, repo, entry.file),
        line: entry.line,
        ...(status === undefined ? {} : status),
        ...(constructors === undefined ? {} : { constructors }),
        ...extra,
        ...(fields === undefined ? {} : { fields }),
      };
    })
    .sort((a, b) => a.fqn.localeCompare(b.fqn));
  const seenFqn = new Map();
  for (const o of out.objects) {
    if (seenFqn.has(o.fqn)) problems.push(`${o.fqn}: two objects (${seenFqn.get(o.fqn)}, ${o.package})`);
    seenFqn.set(o.fqn, o.package);
  }
  // What is gone since the last run stays on the site (site-28).
  const before = fs.existsSync(GENERATED) ? JSON.parse(fs.readFileSync(GENERATED, 'utf8')) : {};
  const ledger = removed.load();
  const versions = removed.packageVersions();
  const gone = removed.gonePackages(process.argv);
  ledger.objects = removed.track({
    list: ledger.objects,
    before: before.objects ?? [],
    now: out.objects,
    keyOf: (o) => o.fqn,
    packageOf: (o) => o.package,
    // Moved: one object of the same kind and name under another FQN.
    movedTo: (g, now) => {
      const same = now.filter((o) => o.kind === g.kind && o.name === g.name);
      return same.length === 1 ? same[0].fqn : undefined;
    },
    versions,
    gone,
    problems,
  });
  const envKeysOf = (configs) =>
    (configs ?? []).flatMap((c) =>
      c.fields.map((f) => ({
        key: f.env,
        field: f,
        section: { name: c.name, ...(c.fqn === undefined ? {} : { fqn: c.fqn }), package: c.package, prefix: c.prefix },
      })),
    );
  ledger.envKeys = removed.track({
    list: ledger.envKeys,
    before: envKeysOf(before.configs),
    now: envKeysOf(out.configs),
    keyOf: (e) => e.key,
    packageOf: (e) => e.section.package,
    versions,
    gone,
    problems,
  });
  if (problems.length > 0) return fail(problems);
  if (!removed.save(ledger, isCheck, problems)) return fail(problems);
  const text = `${JSON.stringify(out, null, 2)}\n`;
  if (!writeOrCheck(GENERATED, text, isCheck, 'catalogs:generate')) return;
  const keys = out.configs.reduce((n, c) => n + c.fields.length, 0);
  console.log(
    `${isCheck ? 'up to date' : `wrote ${path.relative(SITE, GENERATED)}`}: ${out.errors.length} errors, ` +
      `${out.configs.length} config sections (${keys} keys), ${out.settings.length} settings, ` +
      `${out.literals.length} literals, ${out.areas.length} provider areas, ${out.objects.length} objects, ` +
      `${out.drivers.length} drivers (${DIRECTIONS.map((d) => `${out.drivers.filter((x) => x.direction === d).length} ${d}`).join(', ')}; ` +
      `${out.drivers.filter((x) => x.area === undefined).length} without an area)`,
  );
}

main(process.argv.slice(2).includes('--check')).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
