'use strict';

/**
 * Writes the outputs of the pages whose examples run (`src/data/<page>.generated.json`), by
 * running them. Run by hand on a developer machine, from the site's folder, after the sibling
 * repositories under `~/projects/leyyo` are built (their `dist/`); the Cloudflare build only reads
 * the generated files.
 *
 *   node commands/examples.cjs                writes the file of every page
 *   node commands/examples.cjs asl            writes the file of one page
 *   node commands/examples.cjs --check [asl]  exits 1 when a file is out of date
 *
 * A page is a curated file in `src/data/` (`PAGES` below) that exports its sections, each with
 * `examples`. Every example with `kind: 'run'` is run as it is shown: its imports are gathered
 * into one module, its body runs in a function of its own, `out(label, value)` records an output,
 * and every line it writes to the logger is recorded too (`logger.$testCapture()` of `@leyyo/core`,
 * which keeps the lines as the writers get them: masked). Times and the ids of a run are left out,
 * so a file only changes when the code does.
 *
 * Imports are one line each: named (`import { a, b } from 'x';`), type-only (left out of the run)
 * or bare (`import 'x';`), each with an optional comment after it (`// hide`). Every module an
 * example imports is loaded, also when the example never uses the names it imports from it.
 *
 * An example with `compiled: '<file>'` shows its declarations as an application has them: the part
 * of its code above a line `// compiled-end` (all of it without one), its hidden lines left out,
 * goes through `leyyo gen` (`generateTypes` of `@leyyo/cli-manifest`, in a package of its own with
 * the namespace of the example) and through TypeScript with the compiler options of `leyyo new`
 * (`templates/app/tsconfig.json.tpl` of leyyo/cli-mono: standard decorators, ES2025, ES modules).
 * The records `leyyo gen` wrote are the application's `assets/leyyo/types.json` while the example
 * runs, so an interface is checked as it is in an application; the file keeps the TypeScript, the
 * JavaScript (the two helpers TypeScript writes into every file with decorators left out) and the
 * records under `compiled`, and the page shows them side by side.
 */

const childProcess = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { SITE, workspaces, linkPackages, runTs, fail, writeOrCheck } = require('./catalog.cjs');

/**
 * The compiler options of an application made by `leyyo new` (`templates/app/tsconfig.json.tpl`
 * of leyyo/cli-mono), for the JavaScript of a `compiled` example; the file is compiled as an ES
 * module, as in the application's package (`"type": "module"`).
 */
const LEYYO_NEW_OPTIONS = {
  module: 'nodenext',
  target: 'ES2025',
  lib: ['ES2025', 'esnext.decorators'],
  strict: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: true,
  noImplicitOverride: true,
  verbatimModuleSyntax: true,
  isolatedModules: true,
  allowImportingTsExtensions: true,
  rewriteRelativeImportExtensions: true,
  resolveJsonModule: true,
  skipLibCheck: true,
};
/** The line that ends the compiled part of an example. */
const COMPILED_END = /^\s*\/\/ compiled-end\s*$/m;
/** The helpers TypeScript writes at the top of every file with decorators (`var __esDecorate = ...`). */
const TS_HELPER = /^var (__\w+) = \(this && this\.\1\) \|\| function [\s\S]*?\n\};\n/gm;
/** The folder of the linked packages (`linkPackages`), where `leyyo gen` runs. */
let linkedDir;
/** The workspaces of the leyyo repositories, by package name. */
let workspaceMap;
/** What `compiledOf` found, by example id. */
const compiledCache = new Map();

/** The pages whose examples run: their curated file, the export of its sections, their output. */
const PAGES = {
  pii: { curated: 'pii.curated.ts', sections: 'PII_SINKS', noun: 'personal data' },
  asl: { curated: 'asl.curated.ts', sections: 'ASL_SECTIONS', noun: 'call context' },
  carry: { curated: 'carry.curated.ts', sections: 'CARRY_SECTIONS', noun: 'carrying values' },
  headers: { curated: 'headers.curated.ts', sections: 'HEADERS_SECTIONS', noun: 'reading headers' },
  di: { curated: 'di.curated.ts', sections: 'DI_SECTIONS', noun: 'dependency injection' },
  decorators: { curated: 'decorators.curated.ts', sections: 'DECORATOR_SECTIONS', noun: 'decorator utilities' },
  lazy: { curated: 'lazy.curated.ts', sections: 'LAZY_SECTIONS', noun: 'lazy loading' },
  isolated: { curated: 'isolated.curated.ts', sections: 'ISOLATED_SECTIONS', noun: 'isolated workers' },
  'host-root': { curated: 'host-root.curated.ts', sections: 'HOST_ROOT_SECTIONS', noun: 'host-root files', isolate: true },
  'after-answer': { curated: 'after-answer.curated.ts', sections: 'AFTER_ANSWER_SECTIONS', noun: 'work after the answer', isolate: true },
  'several-services': { curated: 'several-services.curated.ts', sections: 'SEVERAL_SERVICES_SECTIONS', noun: 'several services in one project' },
  reasons: { curated: 'reasons.curated.ts', sections: 'REASONS_SECTIONS', noun: 'setups with a reason', isolate: true },
  billing: { curated: 'billing.curated.ts', sections: 'BILLING_SECTIONS', noun: 'billing', isolate: true },
  'error-reports': { curated: 'error-reports.curated.ts', sections: 'ERROR_REPORTS_SECTIONS', noun: 'error reports', isolate: true },
  scheduled: { curated: 'scheduled.curated.ts', sections: 'SCHEDULED_SECTIONS', noun: 'scheduled entry point', isolate: true },
  deprecating: { curated: 'deprecating.curated.ts', sections: 'DEPRECATING_SECTIONS', noun: 'deprecating an API', isolate: true },
  types: { curated: 'types.curated.ts', sections: 'TYPES_SECTIONS', noun: 'types' },
  rules: { curated: 'rules.curated.ts', sections: 'RULES_SECTIONS', noun: 'rules' },
  override: { curated: 'override.curated.ts', sections: 'OVERRIDE_SECTIONS', noun: 'override' },
  config: { curated: 'config.curated.ts', sections: 'CONFIG_SECTIONS', noun: 'config' },
  settings: { curated: 'settings.curated.ts', sections: 'SETTINGS_SECTIONS', noun: 'settings' },
  // Each example attaches its own security provider, as an application does once at startup, and
  // the start checks every security decorator of the process: each example runs in a process of
  // its own (`isolate`), as each application does.
  security: { curated: 'security.curated.ts', sections: 'SECURITY_SECTIONS', noun: 'security', isolate: true },
  'from-nestjs': { curated: 'from-nestjs.curated.ts', sections: 'FROM_NESTJS_SECTIONS', noun: 'coming from NestJS', isolate: true },
  entity: { curated: 'entity.curated.ts', sections: 'ENTITY_SECTIONS', noun: 'entity', isolate: true },
  records: { curated: 'records.curated.ts', sections: 'RECORDS_SECTIONS', noun: 'records', isolate: true },
  refs: { curated: 'refs.curated.ts', sections: 'REFS_SECTIONS', noun: 'refs and lookups', isolate: true },
  scheduler: { curated: 'scheduler.curated.ts', sections: 'SCHEDULER_SECTIONS', noun: 'scheduler', isolate: true },
  llm: { curated: 'llm.curated.ts', sections: 'LLM_SECTIONS', noun: 'LLM', isolate: true },
  resilience: { curated: 'resilience.curated.ts', sections: 'RESILIENCE_SECTIONS', noun: 'resilience', isolate: true },
  utilities: { curated: 'utilities.curated.ts', sections: 'UTILITIES_SECTIONS', noun: 'utilities', isolate: true },
  'legacy-systems': { curated: 'legacy.curated.ts', sections: 'LEGACY_SECTIONS', noun: 'legacy systems', isolate: true },
  templates: { curated: 'templates.curated.ts', sections: 'TEMPLATES_SECTIONS', noun: 'templates', isolate: true },
  'text-tools': { curated: 'text-tools.curated.ts', sections: 'TEXT_TOOLS_SECTIONS', noun: 'text tools', isolate: true },
  grpc: { curated: 'grpc.curated.ts', sections: 'GRPC_SECTIONS', noun: 'gRPC', isolate: true },
  graphql: { curated: 'graphql.curated.ts', sections: 'GRAPHQL_SECTIONS', noun: 'GraphQL', isolate: true },
  websocket: { curated: 'websocket.curated.ts', sections: 'WEBSOCKET_SECTIONS', noun: 'WebSocket', isolate: true },
  cqrs: { curated: 'cqrs.curated.ts', sections: 'CQRS_SECTIONS', noun: 'commands and queries', isolate: true },
  translations: { curated: 'translations.curated.ts', sections: 'TRANSLATIONS_SECTIONS', noun: 'text client', isolate: true },
  locales: { curated: 'locales.curated.ts', sections: 'LOCALES_SECTIONS', noun: 'locales', isolate: true },
  'data-protection': { curated: 'data-protection.curated.ts', sections: 'DATA_PROTECTION_SECTIONS', noun: 'data protection', isolate: true },
  history: { curated: 'history.curated.ts', sections: 'HISTORY_SECTIONS', noun: 'record history', isolate: true },
  errors: { curated: 'errors.curated.ts', sections: 'ERRORS_SECTIONS', noun: 'errors' },
  literals: { curated: 'literals.curated.ts', sections: 'LITERALS_SECTIONS', noun: 'literals', isolate: true },
  logging: { curated: 'logging.curated.ts', sections: 'LOGGING_SECTIONS', noun: 'logging' },
  handlers: { curated: 'handlers.curated.ts', sections: 'HANDLERS_SECTIONS', noun: 'handlers' },
  dtos: { curated: 'dtos.curated.ts', sections: 'DTOS_SECTIONS', noun: 'DTOs' },
  lifecycle: { curated: 'lifecycle.curated.ts', sections: 'LIFECYCLE_SECTIONS', noun: 'lifecycle' },
  providers: { curated: 'providers.curated.ts', sections: 'PROVIDERS_SECTIONS', noun: 'providers' },
  hub: { curated: 'hub.curated.ts', sections: 'HUB_SECTIONS', noun: 'hub' },
  observability: { curated: 'observability.curated.ts', sections: 'OBSERVABILITY_SECTIONS', noun: 'observability' },
  stereotypes: { curated: 'stereotypes.curated.ts', sections: 'STEREOTYPES_SECTIONS', noun: 'stereotypes' },
  editor: { curated: 'editor.curated.ts', sections: 'EDITOR_SECTIONS', noun: 'editor' },
  sql: { curated: 'sql.curated.ts', sections: 'SQL_SECTIONS', noun: 'SQL' },
  'state-machines': { curated: 'state-machines.curated.ts', sections: 'STATE_MACHINES_SECTIONS', noun: 'state machines' },
  'delayed-jobs': { curated: 'delayed-jobs.curated.ts', sections: 'DELAYED_JOBS_SECTIONS', noun: 'delayed jobs' },
  // The pool of connectors is one per process: each example attaches its own in a process of its own.
  'flow-engine': { curated: 'flow-engine.curated.ts', sections: 'FLOW_ENGINE_SECTIONS', noun: 'flow engine', isolate: true },
  'data-sources': { curated: 'data-sources.curated.ts', sections: 'DATA_SOURCES_SECTIONS', noun: 'data sources' },
  'dev-errors': { curated: 'devErrors.curated.ts', sections: 'DEV_ERRORS_SECTIONS', noun: 'developer errors' },
  'rules-driven': { curated: 'rules-driven.curated.ts', sections: 'RULES_DRIVEN_SECTIONS', noun: 'rule-driven' },
  testing: { curated: 'testing.curated.ts', sections: 'TESTING_SECTIONS', noun: 'testing' },
  'http-api': { curated: 'http-api.curated.ts', sections: 'HTTP_API_SECTIONS', noun: 'HTTP API' },
  remote: { curated: 'remote.curated.ts', sections: 'REMOTE_SECTIONS', noun: 'remote' },
  together: { curated: 'together.curated.ts', sections: 'TOGETHER_SECTIONS', noun: 'server and remote' },
  document: { curated: 'document.curated.ts', sections: 'DOCUMENT_SECTIONS', noun: 'document store' },
  cache: { curated: 'cache.curated.ts', sections: 'CACHE_SECTIONS', noun: 'cache' },
  bucket: { curated: 'bucket.curated.ts', sections: 'BUCKET_SECTIONS', noun: 'object storage' },
  uploads: { curated: 'uploads.curated.ts', sections: 'UPLOADS_SECTIONS', noun: 'file uploads' },
  scanners: { curated: 'scanners.curated.ts', sections: 'SCANNERS_SECTIONS', noun: 'virus scanners' },
  search: { curated: 'search.curated.ts', sections: 'SEARCH_SECTIONS', noun: 'search' },
  vector: { curated: 'vector.curated.ts', sections: 'VECTOR_SECTIONS', noun: 'vector store' },
  columnar: { curated: 'columnar.curated.ts', sections: 'COLUMNAR_SECTIONS', noun: 'columnar database' },
  widecolumn: { curated: 'widecolumn.curated.ts', sections: 'WIDECOLUMN_SECTIONS', noun: 'wide-column database' },
  timeseries: { curated: 'timeseries.curated.ts', sections: 'TIMESERIES_SECTIONS', noun: 'time series database' },
  graphdb: { curated: 'graphdb.curated.ts', sections: 'GRAPHDB_SECTIONS', noun: 'graph database' },
  newsql: { curated: 'newsql.curated.ts', sections: 'NEWSQL_SECTIONS', noun: 'NewSQL' },
  orm: { curated: 'orm.curated.ts', sections: 'ORM_SECTIONS', noun: 'ORM adapters' },
  migrate: { curated: 'migrate.curated.ts', sections: 'MIGRATE_SECTIONS', noun: 'migrations' },
  brokers: { curated: 'brokers.curated.ts', sections: 'BROKERS_SECTIONS', noun: 'brokers' },
  pubsub: { curated: 'pubsub.curated.ts', sections: 'PUBSUB_SECTIONS', noun: 'pub/sub' },
  pitfalls: { curated: 'pitfalls.curated.ts', sections: 'PITFALLS_SECTIONS', noun: 'developer pitfalls', isolate: true },
  queues: { curated: 'queues.curated.ts', sections: 'QUEUES_SECTIONS', noun: 'job queues' },
  mqtt: { curated: 'mqtt.curated.ts', sections: 'MQTT_SECTIONS', noun: 'MQTT' },
  // The store of `locks` is one per process: each example attaches its own in a process of its own.
  locks: { curated: 'locks.curated.ts', sections: 'LOCKS_SECTIONS', noun: 'distributed locks', isolate: true },
  'local-events': { curated: 'local-events.curated.ts', sections: 'LOCAL_EVENTS_SECTIONS', noun: 'local events' },
  outbox: { curated: 'outbox.curated.ts', sections: 'OUTBOX_SECTIONS', noun: 'outbox and sagas' },
  'outbox-messages': { curated: 'outbox-messages.curated.ts', sections: 'OUTBOX_MESSAGES_SECTIONS', noun: 'outbox', isolate: true },
  manifest: { curated: 'manifest.curated.ts', sections: 'MANIFEST_SECTIONS', noun: 'manifest' },
  'api-docs': { curated: 'api-docs.curated.ts', sections: 'API_DOCS_SECTIONS', noun: 'API documents' },
  texts: { curated: 'texts.curated.ts', sections: 'TEXTS_SECTIONS', noun: 'texts' },
  email: { curated: 'email.curated.ts', sections: 'EMAIL_SECTIONS', noun: 'e-mail' },
  'hosting-platforms': { curated: 'hosting-platforms.curated.ts', sections: 'PLATFORMS_SECTIONS', noun: 'hosting platforms', isolate: true },
  asserts: { curated: 'asserts.curated.ts', sections: 'ASSERTS_SECTIONS', noun: 'asserts', isolate: true },
  'mail-classes': { curated: 'mail-classes.curated.ts', sections: 'MAIL_CLASSES_SECTIONS', noun: 'mail classes', isolate: true },
  sms: { curated: 'sms.curated.ts', sections: 'SMS_SECTIONS', noun: 'SMS' },
  chat: { curated: 'chat.curated.ts', sections: 'CHAT_SECTIONS', noun: 'chat' },
  payments: { curated: 'payments.curated.ts', sections: 'PAYMENTS_SECTIONS', noun: 'payments' },
  cloud: { curated: 'cloud.curated.ts', sections: 'CLOUD_SECTIONS', noun: 'cloud credentials' },
  webhooks: { curated: 'webhooks.curated.ts', sections: 'WEBHOOKS_SECTIONS', noun: 'webhooks', isolate: true },
  'webhook-stores': { curated: 'webhook-stores.curated.ts', sections: 'WEBHOOK_STORES_SECTIONS', noun: 'webhook stores', isolate: true },
  'webhook-routes': { curated: 'webhook-routes.curated.ts', sections: 'WEBHOOK_ROUTES_SECTIONS', noun: 'webhook routes', isolate: true },
  'webhook-signatures': { curated: 'webhook-signatures.curated.ts', sections: 'WEBHOOK_SIGNATURES_SECTIONS', noun: 'webhook signatures' },
  'webhook-receivers': { curated: 'webhook-receivers.curated.ts', sections: 'WEBHOOK_RECEIVERS_SECTIONS', noun: 'webhook receivers', isolate: true },
  'address-guard': { curated: 'address-guard.curated.ts', sections: 'ADDRESS_GUARD_SECTIONS', noun: 'address guard', isolate: true },
  // Each example sets the ports of an edge runtime (the asset source, the process host), which stay
  // for the rest of a process: each runs in a process of its own.
  // Each example starts a server of its own on a free port, with its uploaders.
  chunked: { curated: 'chunked.curated.ts', sections: 'CHUNKED_SECTIONS', noun: 'chunked uploads', isolate: true },
  edge: { curated: 'edge.curated.ts', sections: 'EDGE_SECTIONS', noun: 'edge runtimes', isolate: true },
  // Each example attaches the HTTP server of a function platform and starts the application with
  // its first call, once per process.
  serverless: { curated: 'serverless.curated.ts', sections: 'SERVERLESS_SECTIONS', noun: 'serverless functions', isolate: true },
  sessions: { curated: 'sessions.curated.ts', sections: 'SESSIONS_SECTIONS', noun: 'cookies, sessions and limits' , isolate: true },
  // Each example starts an in-memory server with a memory file hook (and bucket) of its own.
  'file-downloads': { curated: 'file-downloads.curated.ts', sections: 'FILE_DOWNLOADS_SECTIONS', noun: 'file downloads', isolate: true },
  'direct-uploads': { curated: 'direct-uploads.curated.ts', sections: 'DIRECT_UPLOADS_SECTIONS', noun: 'direct uploads', isolate: true },
};
/**
 * The tags of `taggedOf` in a recorded value; `runPage` writes them as `undefined` and
 * `new Date("…")`. `undefined` is kept where JSON would write `null` (the value itself, an item
 * of an array); a property whose value is `undefined` is left out, as JSON does, so an object
 * shows only the fields it has.
 */
const UNDEFINED_TAG = '\\u0000undefined';
const DATE_TAG = '\\u0000date:';
/** A one-line named import (`import { a, b } from 'x';`), with an optional comment after it. */
const IMPORT = /^import\s+(type\s+)?\{([^}]*)\}\s+from\s+'([^']+)';\s*(?:\/\/.*)?$/;
/** A one-line import of a module for its side effect (`import 'x';`). */
const BARE_IMPORT = /^import\s+'([^']+)';\s*(?:\/\/.*)?$/;

/** The imports of an example and its body without them. */
function split(code, id) {
  const imports = [];
  const body = [];
  for (const line of code.split('\n')) {
    const bare = BARE_IMPORT.exec(line);
    if (bare !== null) {
      imports.push({ from: bare[1] });
      continue;
    }
    const m = IMPORT.exec(line);
    if (m === null) {
      if (/^import\s/.test(line)) throw new Error(`${id}: only one-line named or bare imports: ${line}`);
      body.push(line);
      continue;
    }
    if (m[1] !== undefined) continue;
    imports.push({ from: m[3] });
    for (const name of m[2].split(',').map((n) => n.trim()).filter((n) => n !== '')) {
      // Erased by TypeScript; another example of the page may import the same name as a value.
      if (name.startsWith('type ')) continue;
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
      if (name === undefined) continue;
      if (seen.has(name) && seen.get(name) !== from) throw new Error(`${e.id}: ${name} twice`);
      seen.set(name, from);
    }
  }
  if (!byPackage.get('@leyyo/core')?.has('logger')) {
    byPackage.set('@leyyo/core', (byPackage.get('@leyyo/core') ?? new Map()).set('logger', '@leyyo/core'));
  }
  // An example with records of `leyyo gen` reads them as the application's types.json.
  const hasRecords = examples.some((e) => recordsDirOf(e) !== undefined);
  if (hasRecords) {
    const core = byPackage.get('@leyyo/core') ?? new Map();
    for (const name of ['packageAssets', 'typeRecords']) if (!core.has(name)) core.set(name, '@leyyo/core');
    byPackage.set('@leyyo/core', core);
  }
  // TypeScript drops a named import that the code never uses; the bare import after it keeps the
  // module loaded, so an import an example writes only for its side effect (a package attaching
  // itself on load) runs as it does in an application.
  const lines = [
    ...[...byPackage].flatMap(([from, names]) => [
      ...(names.size > 0 ? [`import { ${[...names.keys()].join(', ')} } from '${from}';`] : []),
      `import '${from}';`,
    ]),
    '',
    'const results: Record<string, unknown> = {};',
    '(globalThis as Record<string, unknown>).__exampleResults = results;',
    '',
    'function plainOf(value: unknown): unknown {',
    '  return JSON.parse(JSON.stringify(value ?? null));',
    '}',
    '',
    // An output keeps what JSON loses: `undefined` and a `Date` become tagged strings, which
    // `runPage` writes as `undefined` and `new Date("…")` (`src/components/natural.ts` reads them).
    'function taggedOf(value: unknown): unknown {',
    '  const text = JSON.stringify(value, function (this: Record<string, unknown>, key: string, v: unknown) {',
    '    const raw = this[key];',
    `    if (raw instanceof Date && !Number.isNaN(raw.getTime())) return '${DATE_TAG}' + raw.toISOString();`,
    `    const isItem = Array.isArray(this) || (key === '' && Object.keys(this).length === 1);`,
    `    if (v === undefined && isItem) return '${UNDEFINED_TAG}';`,
    '    return v;',
    '  });',
    '  return text === undefined ? null : JSON.parse(text);',
    '}',
    '',
    'async function record(id: string, run: (out: (label: string, value: unknown) => void) => unknown): Promise<void> {',
    '  const outputs: { label: string; value: unknown }[] = [];',
    '  const captured = logger.$testCapture();',
    '  try {',
    '    await run((label, value) => outputs.push({ label, value: taggedOf(value) }));',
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
    const records = recordsDirOf(e);
    if (records !== undefined) {
      lines.push(`const appDirOf_${e.id.replace(/\W/g, '_')} = packageAssets.appDir;`);
      lines.push(`packageAssets.useAppDir(${JSON.stringify(records)});`);
      lines.push('typeRecords.$testReset();');
    }
    lines.push(`await record('${e.id}', async (out) => {`);
    // A declaration is exported as in the application's module (`leyyo gen` records exported
    // shapes); in the function an example runs in it is a local one.
    const local = e.compiled === undefined ? body : body.replace(/^export (?=(class|interface|type|const|function) )/gm, '');
    lines.push(local.split('\n').map((l) => (l === '' ? l : `  ${l}`)).join('\n'));
    lines.push('});');
    if (records !== undefined) {
      lines.push(`packageAssets.useAppDir(appDirOf_${e.id.replace(/\W/g, '_')});`);
      lines.push('typeRecords.$testReset();');
    }
  }
  return lines.join('\n');
}

/** The folder of the `assets` whose `leyyo/types.json` the example reads, or `undefined`. */
function recordsDirOf(e) {
  if (e.compiled === undefined) return undefined;
  return compiledOf(e).assets;
}

/**
 * The compiled part of an example (`compiled`): its TypeScript, the JavaScript of the options of
 * `leyyo new`, and what `leyyo gen` recorded for it (`assets` is the folder of its types.json).
 */
function compiledOf(e) {
  const known = compiledCache.get(e.id);
  if (known !== undefined) return known;
  const { exampleDisplay } = requireNatural();
  const end = COMPILED_END.exec(e.code);
  const ts = exampleDisplay.visible(end === null ? e.code : e.code.slice(0, end.index)).trim();
  const typescript = require(path.join(SITE, 'node_modules', 'typescript'));
  const options = typescript.convertCompilerOptionsFromJson(LEYYO_NEW_OPTIONS, SITE).options;
  const emitted = typescript.transpileModule(ts, { fileName: `${e.compiled}.mts`, compilerOptions: options });
  const helpers = [];
  const js = emitted.outputText
    .replace(TS_HELPER, (_text, name) => {
      helpers.push(name);
      return '';
    })
    .trim();
  const shownJs =
    helpers.length === 0
      ? js
      : `// ${helpers.join(', ')}: the helpers TypeScript writes into every file with decorators\n${js}`;
  const generated = genOf(e, ts);
  const result = { file: e.compiled, ts, js: shownJs, ...generated };
  compiledCache.set(e.id, result);
  return result;
}

/** natural.ts of the site, read by Node.js as it is (type stripping). */
let naturalModule;
function requireNatural() {
  if (naturalModule === undefined) {
    naturalModule = require(path.join(SITE, 'src', 'components', 'natural.ts'));
  }
  return naturalModule;
}

/**
 * Runs `leyyo gen` over the compiled part of an example, in a package of its own next to the linked
 * packages, in a process of its own (ts-morph is large): its namespace (`defineNamespace('velo.x')`
 * of the example) in `src/leyyo/namespace.ts`, as `leyyo new` writes it. Nothing without a namespace.
 */
function genOf(e, ts) {
  const namespace = /^const FQN = defineNamespace\('([^']+)'\);$/m.exec(ts);
  if (namespace === null) return {};
  const dir = path.join(linkedDir, 'gen', e.id);
  fs.mkdirSync(path.join(dir, 'src', 'leyyo'), { recursive: true });
  const deps = Object.fromEntries(
    [...new Set([...e.code.matchAll(/from '(@leyyo\/[^']+)'/g)].map((m) => m[1].split('/').slice(0, 2).join('/')))]
      .sort()
      .map((name) => [name, '*']),
  );
  // an application with entities depends on their types, as `leyyo new` and `leyyo add` leave it:
  // `leyyo gen` writes the lookup and ref types of its entities into src/leyyo.models.gen.ts
  if (deps['@leyyo/entity'] !== undefined) deps['@leyyo/entity-types'] = '*';
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    // As a library: an application records only the interfaces its handlers reach, merged with the
    // types of every package, and the page shows the types of the example alone.
    JSON.stringify({ name: '@velo/rentals', version: '1.0.0', type: 'module', keywords: ['x-be-component'], dependencies: deps }),
  );
  fs.writeFileSync(
    path.join(dir, 'src', 'leyyo', 'namespace.ts'),
    `import { defineNamespace } from '@leyyo/core';\n\nexport const FQN = defineNamespace('${namespace[1]}');\n`,
  );
  fs.writeFileSync(
    path.join(dir, 'src', `${e.compiled}.ts`),
    ts.replace(namespace[0], "import { FQN } from './leyyo/namespace.ts';"),
  );
  const manifest = pathToFileURL(path.join(workspaceMap.get('@leyyo/cli-manifest'), 'dist', 'index.js')).href;
  const script = [
    `import { dependencyManifests, generateTypes } from ${JSON.stringify(manifest)};`,
    `const r = generateTypes(${JSON.stringify(dir)}, dependencyManifests(${JSON.stringify(dir)}), { isWrite: true });`,
    'console.log(JSON.stringify({ problems: [...r.problems, ...r.foreign], warnings: r.warnings }));',
  ].join('\n');
  const run = childProcess.spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(`${e.id}: leyyo gen failed:\n${run.stderr}`);
  const { problems, warnings } = JSON.parse(run.stdout.trim().split('\n').pop());
  if (problems.length > 0 || warnings.length > 0) {
    throw new Error(`${e.id}: leyyo gen found problems:\n${JSON.stringify([...problems, ...warnings], null, 2)}`);
  }
  const file = JSON.parse(fs.readFileSync(path.join(dir, 'src', 'assets', 'leyyo', 'types.json'), 'utf8'));
  const isEmpty = Object.keys(file.types).length === 0 && Object.keys(file.handlers).length === 0;
  if (isEmpty) return {};
  const shown = {
    ...(Object.keys(file.types).length > 0 ? { types: file.types } : {}),
    ...(Object.keys(file.handlers).length > 0 ? { handlers: file.handlers } : {}),
  };
  return { assets: path.join(dir, 'src', 'assets'), types: JSON.stringify(shown, null, 2) };
}

/** A line as the page shows it: the parts a reader looks at, in a fixed order. */
function lineOf(value) {
  const keep = ['level', 'logger', 'message', 'tags', 'fields', 'error', 'context'];
  const out = {};
  for (const key of keep) if (value[key] !== undefined) out[key] = value[key];
  if (out.context !== undefined) {
    // Ids of the run (a counter, a random correlation id) would change the file on every run; a
    // correlation id an example gave (`c-7f3a91`) stays.
    const { contextId: _id, correlationId, contextPath: _path, ...context } = out.context;
    const isRandom = /^[0-9a-f-]{36}$/.test(correlationId ?? '');
    out.context = { ...context, correlationId: isRandom ? '…' : correlationId };
  }
  if (out.error !== undefined) {
    // The stack points into the run's own temporary file; a reader learns nothing from it.
    const { stack: _stack, where: _where, ...error } = out.error;
    out.error = error;
  }
  return out;
}

/** Runs the examples of one page and writes (or checks) its generated file. */
async function runPage(id, isCheck, raw = {}) {
  const page = PAGES[id];
  const generated = path.join(SITE, 'src', 'data', `${id}.generated.json`);
  const curated = await import(pathToFileURL(path.join(SITE, 'src', 'data', page.curated)).href);
  const examples = curated[page.sections]
    .flatMap((s) => s.examples)
    .filter((e) => e.kind === 'run');
  const ids = new Set();
  const problems = [];
  for (const e of examples) {
    if (ids.has(e.id)) problems.push(`${e.id}: two examples with this id`);
    ids.add(e.id);
  }
  if (problems.length > 0) return fail(problems);

  if (raw.example !== undefined) {
    // A child of an isolated page: one example, its raw results to the parent's file.
    globalThis.__exampleResults = undefined;
    await runTs(runModule(examples.filter((e) => e.id === raw.example)), `leyyo-examples-${id}-${raw.example}`);
    fs.writeFileSync(raw.out, JSON.stringify(globalThis.__exampleResults ?? {}));
    return;
  }
  let results;
  if (page.isolate === true) {
    results = {};
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `leyyo-examples-${id}-`));
    for (const e of examples) {
      const file = path.join(dir, `${e.id}.json`);
      childProcess.spawnSync(process.execPath, [__filename, id, `--raw-example=${e.id}`, `--raw-out=${file}`], {
        stdio: 'inherit',
      });
      Object.assign(results, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
    }
  } else {
    globalThis.__exampleResults = undefined;
    await runTs(runModule(examples), `leyyo-examples-${id}`);
    results = globalThis.__exampleResults;
  }
  const out = {};
  for (const e of examples) {
    const r = results[e.id];
    if (r === undefined || r.error !== undefined) {
      problems.push(`${e.id}: the example failed:\n${r?.error ?? 'not run'}`);
      continue;
    }
    const shown = e.logs === false ? r.outputs.filter((o) => !o.label.startsWith('log line')) : r.outputs;
    if (shown.length === 0) {
      problems.push(`${e.id}: the example gave no output (no out(...) and no log line shown)`);
      continue;
    }
    out[e.id] = shown.map((o) => ({
      label: o.label,
      // A class of an example has no FQN (in an application the build gives it one), so the core
      // names it with a counter of the run: `ContactDto$3` is shown as `ContactDto`.
      code: JSON.stringify(
        o.label.startsWith('log line') ? lineOf(o.value) : o.value,
        null,
        2,
      )
        .replace(/\b([A-Z]\w*)\$\d+\b/g, '$1')
        .replace(/"\\u0000undefined"/g, 'undefined')
        .replace(/"\\u0000date:([^"]*)"/g, 'new Date("$1")'),
    }));
  }
  if (problems.length > 0) return fail(problems);

  const compiled = {};
  for (const e of examples) {
    if (e.compiled === undefined) continue;
    const { file, ts, js, types } = compiledOf(e);
    compiled[e.id] = { file, ts, js, ...(types === undefined ? {} : { types }) };
  }
  const text = `${JSON.stringify({ outputs: out, ...(Object.keys(compiled).length > 0 ? { compiled } : {}) }, null, 2)}\n`;
  if (!writeOrCheck(generated, text, isCheck, `examples:generate ${id}`)) return;
  console.log(
    isCheck
      ? `${examples.length} ${page.noun} examples: up to date`
      : `wrote ${examples.length} ${page.noun} examples into ${path.relative(SITE, generated)}`,
  );
}

async function main(args) {
  // The examples run as on a developer machine: without it an unset DEPLOY_ENV acts as production
  // (common-2237), which asks for the records of a build and refuses memory drivers. An example
  // about production sets the environment itself.
  process.env['DEPLOY_ENV'] ??= 'development';
  const isCheck = args.includes('--check');
  const asked = args.filter((a) => !a.startsWith('--'));
  const unknown = asked.filter((a) => PAGES[a] === undefined);
  if (unknown.length > 0) return fail([`no page ${unknown.join(', ')}; pages: ${Object.keys(PAGES).join(', ')}`]);
  const pages = asked.length > 0 ? asked : Object.keys(PAGES);
  if (pages.length > 1) {
    // Each page in a process of its own: what a page leaves in the process (config sections, units
    // of the catalog, overriders) never reaches the next one.
    for (const id of pages) {
      const run = childProcess.spawnSync(process.execPath, [__filename, id, ...(isCheck ? ['--check'] : [])], {
        stdio: 'inherit',
      });
      if (run.status !== 0) process.exitCode = 1;
    }
    return;
  }
  workspaceMap = workspaces();
  linkedDir = linkPackages(workspaceMap, 'leyyo-examples');
  // The examples run as a service of Velo: `systemInfo` of @leyyo/core reads the service's name
  // from the package.json of the script it was started with (`rentals` in an error's `services`).
  const service = fs.mkdtempSync(path.join(os.tmpdir(), 'leyyo-examples-service-'));
  fs.writeFileSync(path.join(service, 'package.json'), JSON.stringify({ name: '@velo/rentals' }));
  process.argv[1] = path.join(service, 'main.js');
  // `npm run` sets npm_package_* of the site, which systemInfo falls back to for what the service's
  // package.json leaves out (version, description): the output must not depend on how it was run.
  for (const key of Object.keys(process.env)) if (key.startsWith('npm_package_')) delete process.env[key];
  const rawOf = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  await runPage(pages[0], isCheck, { example: rawOf('raw-example'), out: rawOf('raw-out') });
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
