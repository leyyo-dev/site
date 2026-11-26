/**
 * The text client page (`/translations/`): the texts a text server produces and the side of the
 * services, leyyo/i18n-mono without `@leyyo/i18n-locale` (that one is `/locales/`): the produced
 * texts of `@leyyo/i18n` (catalogs, bundles, resources, their checks, the languages of a server,
 * catalog files, the topics, the contract a text server serves), the client of a service
 * (`@leyyo/i18n-client`: source modes, cache-aside, changes applied, a source of
 * `@leyyo/common-i18n`), its shared cache (`@leyyo/i18n-cache`), its HTTP channel
 * (`@leyyo/i18n-http`) and its change channels (`@leyyo/i18n-broker`, `@leyyo/i18n-webhook`).
 * The text server itself is not leyyo's: the page shows its contract and the client side only.
 *
 * The examples run in memory, one process each (`npm run examples:generate translations`,
 * `isolate`): `textReaderOf` of `@leyyo/i18n-client/testing` stands for the text server,
 * `BrokerMemory` of `@leyyo/broker/testing` for a broker, the in-process server of `@leyyo/test`
 * for HTTP. Their outputs go into `translations.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/**
 * A text server in memory: its catalogs and bundles, read through `textReaderOf`, every read noted
 * in `reads`. The language of a plain read is resolved as the server would (`textResolver.plain`,
 * English the default).
 */
const SERVER = `const catalogs: Record<string, TextDoc> = {
  'velo.rentals.BikeKind': { city: { en: 'City bike', tr: 'Şehir bisikleti' }, cargo: { en: 'Cargo bike', tr: 'Yük bisikleti' }, 'e-bike': { en: 'E-bike' } },
  'velo.rentals#errors': { BikeLockedError: { en: 'Bike {{bikeId}} is locked', tr: '{{bikeId}} kilitli' } },
  'velo.rentals.Bike#properties': { station: { en: 'Station', tr: 'İstasyon' }, frame: { en: 'Frame size', tr: 'Kadro boyu' } },
};
const bundles: Record<string, string[]> = {
  'velo.rentals.web-ui': ['velo.rentals.BikeKind', 'velo.rentals#errors', 'velo.rentals.Bike#properties'],
};
const reads: string[] = [];
const only = (names: readonly string[]) => names.filter((n) => Object.hasOwn(catalogs, n));
const reader = textReaderOf({
  bundles: async (names) => {
    reads.push(\`bundles \${names.join(', ')}\`);
    return Object.fromEntries(names.flatMap((b) => bundles[b] ?? []).map((c) => [c, catalogs[c]]));
  },
  catalogs: async (names) => {
    reads.push(\`catalogs \${names.join(', ')}\`);
    return Object.fromEntries(only(names).map((n) => [n, catalogs[n]]));
  },
  catalogTexts: async (names, language) => {
    reads.push(\`catalogs \${names.join(', ')} in \${language}\`);
    return Object.fromEntries(only(names).map((n) => [n, textResolver.plain(catalogs[n], language, 'en')]));
  },
});`;

/** An error as an output: its class, status and the params that name what was wrong. */
const ERR = `const errorOf = (e: unknown) => {
  const error = e as Error & { code?: string; params: Record<string, unknown> };
  return error.name === 'DeveloperError'
    ? { key: error.code }
    : { error: error.name, status: error.params['$status'], path: error.params['path'], reason: error.params['reason'] };
};`;

export const TRANSLATIONS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'model',
    level: 'beginner',
    principles: ['single-source', 'fail-fast'],
    label: 'Catalogs, bundles and resources',
    summary:
      'leyyo has no text server, not even a reference one: the text server is a separate service, and leyyo knows the texts only as it produced them; how the server made them (shared parts, references, variations) and where it keeps them is its own business. A catalog holds the texts of a model or a project, loaded whole: `{ name, type, values }`, named by an FQN with an optional part (`velo.rentals.Bike#properties`), each value a text in its languages. A resource holds the text fields of one record, read record by record, never whole: `{ entity, key, values }`, the key in the company’s own format (`3425678|03`), never parsed. A bundle names the catalogs an application reads together: `{ name, catalogs }`. `textCheck` of `@leyyo/i18n` checks each (`catalog`, `bundle`, `resource`) and fails with `InvalidTextError` (422) naming the path and the reason: a wrong name or type, a language that is no tag, a key that is `__proto__`, `constructor` or `prototype`, and what only a text server works with (`inherits`, `$ref`, `variations`).',
    examples: [
      {
        id: 'translations-model',
        title: 'A catalog, a bundle and a resource of Velo',
        intro: 'Four bodies a text server should never send are refused, each with its path.',
        kind: 'run',
        logs: false,
        code: `import { textCheck } from '@leyyo/i18n';

${ERR}

const catalog = textCheck.catalog({
  name: 'velo.rentals.BikeKind',
  type: 'enum',
  values: { city: { en: 'City bike', tr: 'Şehir bisikleti' }, cargo: { en: 'Cargo bike' } },
});
out('a catalog', catalog);
out('a bundle, each catalog once', textCheck.bundle({ name: 'velo.rentals.web-ui', catalogs: ['velo.rentals.BikeKind', 'velo.rentals#errors', 'velo.rentals.BikeKind'] }));
out('a resource', textCheck.resource({ entity: 'velo.catalog.Bike', key: '3425678|03', values: { name: { en: 'Velo Cargo 2', tr: 'Velo Yük 2' } } }));

const broken = {
  'a type it does not know': { name: 'velo.rentals.BikeKind', type: 'list', values: {} },
  'made from another catalog': { name: 'velo.rentals.BikeKind', type: 'enum', inherits: 'velo.base.Kind', values: {} },
  'a reference': { name: 'velo.rentals.BikeKind', type: 'enum', values: { city: { $ref: 'velo.base.Kind#city' } } },
  'a language that is no tag': { name: 'velo.rentals.BikeKind', type: 'enum', values: { city: { English: 'City bike' } } },
};
for (const [label, body] of Object.entries(broken)) {
  try {
    textCheck.catalog(body);
  } catch (e) {
    out(label, errorOf(e));
  }
}`,
      },
    ],
    nest: '`nestjs-i18n` knows JSON files per language with keys chosen by hand; texts per record (a product name) are columns of your own tables, translated by hand.',
  },
  {
    id: 'client',
    level: 'beginner',
    principles: ['separation-of-concerns'],
    label: 'Reading texts: the text client',
    summary:
      'A service reads the texts of a text server through `textClient` of `@leyyo/i18n-client`, set up once at start with `textClient.configure({ mode, reader, cache?, maxLocalEntries?, variations? })`. The client knows no transport: it reads through a `TextReader` (`httpTextReader` of `@leyyo/i18n-http`), sends through a `TextSender` and keeps a shared cache through a `TextSharedCache`. Without a language a read gives every published language (`TextDoc`: key → language → text): `catalogValues`, `bundleValues`; with one a plain text per key (`TextPlain`): `catalogPlain`, `bundlePlain`, the language resolved as the server resolves it, so `tr-TR` and `tr` share one read and an unpublished language gets the default. A bundle is read once and its catalogs flattened, each once. A name the server does not have is left out of the answer. Every read goes through the cache, so the second one never reaches the server.',
    examples: [
      {
        id: 'translations-client',
        title: 'The web UI of Velo reads its texts',
        intro:
          '`reads` lists every call that reached the in-memory text server; `textReaderOf` publishes Turkish and English, English the default.',
        kind: 'run',
        logs: false,
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';

${SERVER}

textClient.configure({ mode: 'server', reader });
out('the bundle in Turkish', await textClient.bundlePlain(['velo.rentals.web-ui'], 'tr'));
out('one catalog, every language', await textClient.catalogValues(['velo.rentals.BikeKind']));
out('tr-TR, and a name the server lacks', await textClient.catalogPlain(['velo.rentals.BikeKind', 'velo.rentals.Dock'], 'tr-TR'));
out('de, not published: the default', await textClient.catalogPlain(['velo.rentals.BikeKind'], 'de'));
out('the reads that reached the server', reads);`,
      },
    ],
    nest: 'Translations are files of the application, loaded at start; texts that change after a deploy need a loader of your own and a restart.',
  },
  {
    id: 'source',
    level: 'beginner',
    principles: ['single-source'],
    label: 'The texts of the server in errors and labels',
    summary:
      '`textClient.source(bundles, { isLive })` is a remote source of `@leyyo/common-i18n`: `texts.useRemote(source)` and `texts.loadRemote()` at start, and `errorTexts` and `texts.find` see the texts of the server over the files of the packages (the layers of Texts by FQN). Each catalog becomes the root the leyyo text rule gives it: `velo.rentals#errors` the root `velo.rentals.error` (a text per error class, so errors answer in the server’s words), an entity’s `#meta`, `#properties` and `#actions` the entity’s root under `meta`, `property` and `actions`; an enum or a project’s own catalog keeps its name. A source is read without variations. A live source (`isLive: true`, off by default) listens to its bundles through `textHub` and loads the texts again when one of them changes, so a new error text shows without a restart.',
    examples: [
      {
        id: 'translations-source',
        title: 'An error and a label in the words of the text server',
        intro: 'The application has no text files; every text below comes from the server.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, errorTexts } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';
import { textResolver, type TextDoc } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';

const FQN = defineNamespace('velo.rentals');

${SERVER}

@ErrorDef(FQN, { message: 'Bike {{bikeId}} cannot be rented' })
class BikeLockedError extends ConflictError {}

textClient.configure({ mode: 'server', reader });
texts.useRemote(textClient.source(['velo.rentals.web-ui']));
await texts.loadRemote();

const error = new BikeLockedError({ bikeId: 'b-17' });
out('the error', { tr: errorTexts.localize(error, 'tr'), en: errorTexts.localize(error, 'en') });
out('a field of an entity', texts.find('velo.rentals.Bike', 'property.frame', { language: 'tr' }));
out('a value of an enum', texts.find('velo.rentals.BikeKind', 'cargo', { language: 'tr' }));`,
      },
    ],
    nest: 'An exception filter of your own looks the message up in the files of nestjs-i18n; texts of a server are a custom loader.',
  },
  {
    id: 'cache',
    level: 'expert',
    principles: ['graceful-degradation', 'fail-fast'],
    label: 'Cache-aside, missing names and one read at a time',
    summary:
      'Every read goes through cache-aside with negative caching (the `cas` rule): the local cache of the pod, the shared cache when one is given, then the server. A found text is kept 10 minutes (`I18N_CLIENT_FOUND_TTL_SECONDS`, 600), a name the server does not have 5 (`I18N_CLIENT_MISSING_TTL_SECONDS`, 300), so a missing name never reaches the server again and again. Concurrent reads of one key that miss the cache go to the server once per pod and share its answer, its error too. A failing read caches nothing: the next read asks again. The variations and the language of a read are part of its key; every key of a catalog or a resource is listed under it, so a change clears all its variations and languages. The server’s languages are read once and kept `I18N_CLIENT_LANGUAGES_TTL_MS` (600 000).',
    examples: [
      {
        id: 'translations-cache',
        title: 'Five reads, three of them answered by the cache',
        intro: 'The server is down for one read, then back.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { textResolver, type TextDoc } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';

${SERVER}

let isDown = false;
textClient.configure({
  mode: 'server',
  reader: { ...reader, catalogs: (names, query) => (isDown ? Promise.reject(new ServiceUnavailableError('texts are restarting')) : reader.catalogs(names, query)) },
});

const [a, b] = await Promise.all([
  textClient.catalogValues(['velo.rentals.BikeKind']),
  textClient.catalogValues(['velo.rentals.BikeKind']),
]);
out('two reads at once', { same: JSON.stringify(a) === JSON.stringify(b), reads: reads.splice(0) });

await textClient.catalogValues(['velo.rentals.Dock']);
await textClient.catalogValues(['velo.rentals.Dock']);
out('a missing name, twice', reads.splice(0));

isDown = true;
try {
  await textClient.catalogValues(['velo.rentals#errors']);
} catch (e) {
  out('the server is down', (e as Error).name);
}
isDown = false;
out('back: read again, nothing was cached', { found: Object.keys(await textClient.catalogValues(['velo.rentals#errors'])), reads: reads.splice(0) });`,
      },
    ],
    nest: '`@nestjs/cache-manager` around each read by hand; missing keys, concurrent misses and failures are left to the code that calls it.',
  },
  {
    id: 'shared-cache',
    level: 'expert',
    principles: ['graceful-degradation'],
    label: 'The shared cache, and the local limit',
    summary:
      '`textCacheOf(ref)` of `@leyyo/i18n-cache` makes a cache of `@leyyo/cache` (Redis, Valkey, Memcached, ...) the shared cache of the client, given as itself or by the name it was attached under (`main` by default), found on first use. The pods of a service then read a text from the server once, and a change clears it for all of them; its keys are `i18n:...` under the cache’s own prefix, each listed under its catalog or resource (`i18n-keys:...`). The shared cache is only a cache: when it cannot be read its keys count as misses and the server answers them, when it cannot be written the texts stay local, and when it cannot be cleared (`TextCache.clear` on a change) the local cache is still cleared and the change applied, each a `warn` line. So a Redis outage never fails a text or a change. The one cost: a key the outage left in the shared cache keeps its old text for the other pods until its time to live ends (10 minutes, 5 for a missing name). The local cache of a pod is least-recently-used, at most `maxLocalEntries` (50 000, `TEXT_CACHE_MAX_LOCAL_ENTRIES`, `I18N_CLIENT_MAX_LOCAL_ENTRIES`): keys multiply by language, key and variation, and resource keys may come from requests. The first eviction is a warning, each one a debug line; raise the limit when the warning comes often.',
    examples: [
      {
        id: 'translations-shared-cache',
        title: 'A second pod, a Redis outage during a change, and a full local cache',
        intro:
          'A `Map` stands for Redis (`TextSharedCache` is five methods); configuring the client again starts with an empty local cache, as a new pod does.',
        kind: 'run',
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n';
import { textClient, type TextSharedCache } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';

${SERVER}

const store = new Map<string, string>();
const sets = new Map<string, Set<string>>();
let isRedisDown = false;
const up = () => {
  if (isRedisDown) throw new Error('connect ECONNREFUSED');
};
const redis: TextSharedCache = {
  getMany: async (keys) => (up(), keys.map((k) => store.get(k))),
  setMany: async (entries) => (up(), void entries.forEach(([k, v]) => store.set(k, v))),
  delete: async (keys) => (up(), keys.filter((k) => store.delete(k) || sets.delete(k)).length),
  addToSet: async (key, members) => (up(), void members.forEach((m) => (sets.get(key) ?? sets.set(key, new Set()).get(key))?.add(m))),
  members: async (key) => (up(), [...(sets.get(key) ?? [])]),
};

textClient.configure({ mode: 'server', reader, cache: redis });
await textClient.catalogValues(['velo.rentals.BikeKind']);
textClient.configure({ mode: 'server', reader, cache: redis }); // the second pod
await textClient.catalogValues(['velo.rentals.BikeKind']);
out('two pods, one read of the server', reads.splice(0));

isRedisDown = true;
textClient.configure({ mode: 'server', reader, cache: redis }); // a third pod, Redis down
out('Redis down: the server answers', Object.keys(await textClient.catalogValues(['velo.rentals.BikeKind'])));
// A change heard while Redis is down: the local cache is cleared and the change kept, nothing fails.
catalogs['velo.rentals.BikeKind'] = { ...catalogs['velo.rentals.BikeKind'], city: { en: 'Urban bike', tr: 'Şehir bisikleti' } };
await textClient.applyCatalogs({ catalogs: { 'velo.rentals.BikeKind': catalogs['velo.rentals.BikeKind'] } });
out('the change, on this pod', (await textClient.catalogValues(['velo.rentals.BikeKind']))['velo.rentals.BikeKind']?.['city']);
isRedisDown = false;
textClient.configure({ mode: 'server', reader, cache: redis }); // a fourth pod, Redis back
out('another pod, until the old key expires', (await textClient.catalogValues(['velo.rentals.BikeKind']))['velo.rentals.BikeKind']?.['city']);

textClient.configure({ mode: 'server', reader, maxLocalEntries: 2 });
reads.splice(0);
for (const name of ['velo.rentals.BikeKind', 'velo.rentals#errors', 'velo.rentals.Bike#properties', 'velo.rentals.BikeKind']) {
  await textClient.catalogValues([name]);
}
out('two entries at most: the first one was evicted', reads);`,
      },
    ],
    nest: 'A Redis store of `cache-manager`; a Redis outage fails the read unless each caller catches it.',
  },
  {
    id: 'variations',
    level: 'expert',
    label: 'Variations of a read',
    summary:
      'The variations of a read (a tenant, a device, a brand) belong to the application: no package knows a dimension or has a default. A service gives them as a function at setup (`variations: () => ({ tenant: [ctx.tenant] })`, from the fields of the running call) or with one read; the client sends them in the query (`?tenant=velo&device=mobile&device=tablet`, sorted) and keeps the answers apart per variations in its cache; the text server applies them. `language`, `lang`, `names`, `limit` and `offset` are the server’s own query keys, so a dimension of that name is `leyyo.i18n.client.reserved-variation`. On the server side `textCheck.variations(query)` reads them back from a query, the reserved keys and empty values left out.',
    examples: [
      {
        id: 'translations-variations',
        title: 'A tenant from the call, a device per read',
        intro:
          'The in-memory server notes the query of each read; the fourth read is answered by the cache.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { textCheck } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';

const queries: unknown[] = [];
const reader = textReaderOf({
  catalogs: async (names, query) => {
    queries.push(query);
    return Object.fromEntries(names.map((n) => [n, { title: { en: 'Rent a bike' } }]));
  },
});
let tenant = 'velo';
textClient.configure({ mode: 'server', reader, variations: () => ({ tenant: [tenant] }) });

await textClient.catalogValues(['velo.rentals']);
await textClient.catalogValues(['velo.rentals'], { device: ['tablet', 'mobile', 'mobile'] });
tenant = 'velo-kids';
await textClient.catalogValues(['velo.rentals']);
await textClient.catalogValues(['velo.rentals']);
out('the queries the server got', queries);

try {
  await textClient.catalogValues(['velo.rentals'], { lang: ['tr'] });
} catch (e) {
  out('a reserved dimension', (e as DeveloperError).code);
}
out('textCheck.variations', textCheck.variations({ names: ['velo.rentals'], language: 'tr', device: ['mobile', 'tablet', 'mobile'], brand: '' }));`,
      },
    ],
    nest: 'Variations are separate files or key prefixes chosen per project (`tenant1.title`), with a resolver of your own.',
  },
  {
    id: 'languages',
    level: 'expert',
    principles: ['graceful-degradation'],
    label: 'The languages of a text server',
    summary:
      "A text server sets its languages at start (decided 2026-11-09); `textLanguages` of `@leyyo/i18n` checks and applies them. `editable` are the codes of ISO 639-1 a text may be written in, `publishable` (a part of them) the ones reads give, `default` (one of those) what a read gets when its language is not published, and `aliases` read a language as another (`{ az: 'tr' }`, the key not published, the value published). Settings that break these rules stop the start (`leyyo.i18n.languages.*`); without settings every code is taken and English is the default (`textLanguages.open`). A read never fails on its language: `resolve` gives the published one (`tr-TR` is `tr`), its alias, else the default. A write refuses an unknown language (`UnknownLanguageError`) and one that is not editable (`LanguageNotEditableError`), both 422, and fills the default from the first filled language, so every text has the default. `publish` keeps only the published languages. `GET /leyyo/i18n/texts/languages` gives `map(settings)`, which the client reads to resolve a language as the server does. Locales (`pt-BR`) are the business of `@leyyo/i18n-locale` (Languages and locales).",
    examples: [
      {
        id: 'translations-languages',
        title: 'Turkish, English and Azerbaijani read as Turkish',
        intro: 'German is written but not published yet.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { textLanguages, type TextLanguages } from '@leyyo/i18n';

${ERR}

const settings: TextLanguages = textLanguages.check({ editable: ['en', 'tr', 'de'], publishable: ['en', 'tr'], default: 'en', aliases: { az: 'tr' } });
out('resolve', Object.fromEntries(['tr-TR', 'az', 'de', 'tlh', ''].map((l) => [l || '(none)', textLanguages.resolve(l, settings)])));
out('a write without the default', textLanguages.write({ tr: 'Kadro boyu', de: 'Rahmengröße' }, settings, { kind: 'catalog', name: 'velo.rentals.Bike#properties' }, 'values.frame'));
out('published', textLanguages.publish({ frame: { en: 'Frame size', tr: 'Kadro boyu', de: 'Rahmengröße' } }, settings));
out('what a client gets', textLanguages.map(settings));

for (const [label, value] of Object.entries({ 'an unknown language': { xx: 'Frame' }, 'a language not editable': { fr: 'Cadre' } })) {
  try {
    textLanguages.write(value, settings, { kind: 'catalog', name: 'velo.rentals.Bike#properties' }, 'values.frame');
  } catch (e) {
    out(label, { ...errorOf(e), language: (e as { params: Record<string, unknown> }).params['language'] });
  }
}
for (const bad of [
  { editable: ['en'], publishable: ['en', 'tr'], default: 'en' },
  { editable: ['en', 'tr'], publishable: ['tr'], default: 'en' },
  { editable: ['en', 'tr'], publishable: ['en', 'tr'], default: 'en', aliases: { tr: 'en' } },
  { editable: ['en', 'tr-TR'], publishable: ['en'], default: 'en' },
]) {
  try {
    textLanguages.check(bad as TextLanguages);
  } catch (e) {
    out('refused at start', (e as DeveloperError).code);
  }
}`,
      },
    ],
    nest: '`fallbackLanguage` of the module; which languages a translator may write is a rule of your own.',
  },
  {
    id: 'modes',
    level: 'expert',
    principles: ['single-source'],
    label: 'Source modes: who owns the resources',
    summary:
      'Every service picks one mode, never both. In `server` the text server owns the resources: the service reads them (`resourceValues`, `resourcePlain`, by entity and keys) and never sends one. In `app` the service owns them (the names of the products it sells) and sends each to the server with `sendResource(entity, key, values)` through its sender, over HTTP (`httpTextSender`) or a broker (`brokerTextSender`), and never reads them from the server. Catalogs are read from the server in both. A read in the `app` mode or a send in the `server` mode is `leyyo.i18n.client.wrong-mode`, a send without a sender `leyyo.i18n.client.no-sender`, a read before `configure` `leyyo.i18n.client.not-configured`, an unknown mode `leyyo.i18n.client.invalid-mode`.',
    examples: [
      {
        id: 'translations-modes',
        title: 'The catalog service reads product names; the shop sends its own',
        intro: 'A sender that only notes what it sends stands for HTTP or a broker.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import type { TextResourcePut } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';

const codeOf = async (run: () => Promise<unknown>) => run().then(() => 'done', (e) => (e as DeveloperError).code);
const reader = textReaderOf({
  resourceTexts: async (entity, keys, language) =>
    Object.fromEntries(keys.filter((k) => k === '3425678|03').map((k) => [k, { name: language === 'tr' ? 'Velo Yük 2' : 'Velo Cargo 2' }])),
});

out('before configure', await codeOf(() => textClient.catalogValues(['velo.rentals'])));

textClient.configure({ mode: 'server', reader });
out('server mode: a read', await textClient.resourcePlain('velo.catalog.Bike', ['3425678|03', '9999999|01'], 'tr'));
out('server mode: a send', await codeOf(() => textClient.sendResource('velo.catalog.Bike', '1|01', { name: { en: 'X' } })));

const sent: TextResourcePut[] = [];
textClient.configure({ mode: 'app', reader });
out('app mode without a sender', await codeOf(() => textClient.sendResource('velo.shop.Helmet', 'h-7', { name: { en: 'Kids helmet' } })));
textClient.configure({ mode: 'app', reader, sender: { send: async (resource) => void sent.push(resource) } });
await textClient.sendResource('velo.shop.Helmet', 'h-7', { name: { en: 'Kids helmet', tr: 'Çocuk kaskı' } });
out('app mode: sent', sent);
out('app mode: a read', await codeOf(() => textClient.resourcePlain('velo.shop.Helmet', ['h-7'], 'tr')));`,
      },
    ],
    nest: 'Each service keeps its own translation columns or files; nothing says which one owns a text.',
  },
  {
    id: 'changes',
    level: 'expert',
    principles: ['fail-fast'],
    label: 'Changes applied',
    summary:
      'The text server tells of every change; a service hears it by broker, which calls `textClient.applyCatalogs`, `applyResources` and `applyBundle`, or by webhook, which names only what changed and calls `textClient.forget` (below). What is sent is produced without variations (the server does not know the reader’s criteria): the client keeps it as the read without variations and clears the other variations and languages of that catalog, which are read again on their next use. A removed catalog or resource comes as `{}` and is kept as missing. A server whose catalogs take from each other tells of every catalog a change reaches. Every change is checked first (`textCheck.catalogsChange`, `resourcesChange`, `bundleChange`): a malformed one fails with `InvalidTextError` and nothing of it is applied. `textClient.onChange(listener)` hears the names of the catalogs and bundles applied; a listener that fails is logged. `clientTextNotifier()` of `@leyyo/i18n-client/testing` applies a server’s changes to the client of the same process, with no broker or webhook between them.',
    examples: [
      {
        id: 'translations-changes',
        title: 'A translator fixes a text, removes a catalog, and sends a broken change',
        intro:
          'The notifier stands for the broker or webhook between the text server and the service.',
        kind: 'run',
        logs: false,
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { clientTextNotifier, textReaderOf } from '@leyyo/i18n-client/testing';

${SERVER}
${ERR}

textClient.configure({ mode: 'server', reader });
textClient.onChange((names) => void reads.push(\`changed: \${names.join(', ')}\`));
await textClient.catalogPlain(['velo.rentals.BikeKind'], 'tr');

// the translator writes a new text on the server, which tells the service
catalogs['velo.rentals.BikeKind'] = { city: { en: 'City bike', tr: 'Kent bisikleti' }, cargo: { en: 'Cargo bike', tr: 'Yük bisikleti' } };
const notifier = clientTextNotifier();
await notifier.catalogsChanged({ catalogs: { 'velo.rentals.BikeKind': catalogs['velo.rentals.BikeKind'] } });
out('every language: kept from the change', await textClient.catalogValues(['velo.rentals.BikeKind']));
out('in Turkish: read again', await textClient.catalogPlain(['velo.rentals.BikeKind'], 'tr'));

await notifier.catalogsChanged({ catalogs: { 'velo.rentals#errors': {} } });
out('a removed catalog', await textClient.catalogValues(['velo.rentals#errors']));

try {
  await notifier.catalogsChanged({ catalogs: { 'velo.rentals.BikeKind': JSON.parse('{"__proto__": { "en": "x" }}') } });
} catch (e) {
  out('a broken change', errorOf(e));
}
out('what reached the server, and the changes heard', reads);`,
      },
    ],
    nest: 'A restart, or a cache eviction written by hand behind an endpoint of your own.',
  },
  {
    id: 'broker',
    level: 'expert',
    principles: ['12f-4'],
    label: 'Changes over a broker, heard by every pod',
    summary:
      "One topic per catalog, per entity and per bundle (`textTopics` of `@leyyo/i18n`), so a service hears only what it listens to: `{catalog}.i18n-catalog-changed` (`{ catalogs }`), `{entity}.i18n-resources-changed` (`{ entity, values }`, 100 resources at most per message), `{bundle}.i18n-bundle-changed` (`{ bundle, catalogs }`), the key the full name. A name becomes segments: `#` a dot, PascalCase kebab-case; two names may meet on one topic, and the key tells them apart. A service hears them through the hub of `@leyyo/core`: the application gives the hub its broker once (`hub.useTopics(brokerHubTopics('main'))`) and `textHub` of `@leyyo/i18n-client` needs each topic once, in every pod (`listenBundles`, `listenCatalogs`, `listenResources`); a catalog heard alone and through a bundle is one need, its change applied to `textClient` once and given to each listener. A bundle that gets new catalogs is listened to for them too. A malformed message is logged and dropped: delivering it again never makes it valid. `brokerTextNotifier('main')` of `@leyyo/i18n-broker/server` is the publisher of a text server.",
    examples: [
      {
        id: 'translations-broker',
        title: 'A bundle and a catalog heard over a broker',
        intro:
          '`BrokerMemory` stands for Kafka or RabbitMQ; the notifier is what a text server calls on a change. The live source reloads the error texts by itself.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, errorTexts, hub } from '@leyyo/core';
import { brokerHubTopics } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { texts } from '@leyyo/common-i18n';
import { textResolver, textTopics, type TextDoc } from '@leyyo/i18n';
import { textClient, textHub } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';
import { brokerTextNotifier } from '@leyyo/i18n-broker/server';

const FQN = defineNamespace('velo.rentals');

${SERVER}

@ErrorDef(FQN, { message: 'Bike {{bikeId}} cannot be rented' })
class BikeLockedError extends ConflictError {}

out('topics', [textTopics.catalog('velo.rentals.Bike#properties'), textTopics.resource('velo.catalog.Bike'), textTopics.bundle('velo.rentals.web-ui'), textTopics.putResource]);

const broker = BrokerMemory.create('main').configure({}).attach();
await broker.connect();
textClient.configure({ mode: 'server', reader });
hub.useTopics(brokerHubTopics(broker));
await hub.start();

const heard: string[] = [];
let next: () => void = () => undefined;
const arrived = () => new Promise<void>((resolve) => (next = resolve));
await textHub.listenBundles(['velo.rentals.web-ui'], (bundle, changed) => {
  heard.push(\`\${bundle}: \${Object.keys(changed).join(', ')}\`);
  next();
});
texts.useRemote(textClient.source(['velo.rentals.web-ui'], { isLive: true }));
await texts.loadRemote();
await textHub.whenSynced();
const error = new BikeLockedError({ bikeId: 'b-17' });
out('before', errorTexts.localize(error, 'tr'));

const server = brokerTextNotifier(broker);
let done = arrived();
await server.catalogsChanged({ catalogs: { 'velo.rentals#errors': { BikeLockedError: { en: 'Bike {{bikeId}} is held', tr: '{{bikeId}} başka bir kiralamada' } } } });
await done;
await texts.loadRemote();
out('after the change', errorTexts.localize(error, 'tr'));
out('the listener heard', heard);

await textHub.stop();
await hub.stop();
await broker.close();`,
      },
    ],
    nest: 'A consumer of your own per topic in `@nestjs/microservices`, and a cache eviction per pod written by hand.',
  },
  {
    id: 'puts',
    level: 'expert',
    label: 'Sending resources over a broker',
    summary:
      "A service in the `app` mode may send its resources over a broker: `brokerTextSender('main')` of `@leyyo/i18n-broker` publishes each on the command topic `i18n.put-resource`, keyed by the entity. On the text server, `serveTextPuts('main', store)` of `@leyyo/i18n-broker/server` takes them, checks each (`textCheck.resource`) and writes it with the store’s `putResource(value, by?)` (`TextPutTarget`); a resource that breaks the model is logged and dropped, never tried again. On an optional broker (`.optional()`) that is down, `serveTextPuts` does not fail the start: it logs once and serves the puts once the broker is back; on a required one it fails with `BrokerUnavailableError`.",
    examples: [
      {
        id: 'translations-puts',
        title: 'The shop sends the name of a helmet',
        intro: 'The store of the text server only notes what it is given.',
        kind: 'run',
        logs: false,
        code: `import { BrokerMemory } from '@leyyo/broker/testing';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';
import { brokerTextSender } from '@leyyo/i18n-broker';
import { serveTextPuts } from '@leyyo/i18n-broker/server';

const broker = BrokerMemory.create('main').configure({}).attach();
await broker.connect();

// the text server
const written: unknown[] = [];
let next: () => void = () => undefined;
const arrived = new Promise<void>((resolve) => (next = resolve));
const puts = await serveTextPuts(broker, { putResource: async (value) => (written.push(value), next(), value) });

// the shop, in the app mode
textClient.configure({ mode: 'app', reader: textReaderOf(), sender: brokerTextSender(broker) });
await textClient.sendResource('velo.shop.Helmet', 'h-7', { name: { en: 'Kids helmet', tr: 'Çocuk kaskı' } });
await arrived;
out('the store got', written);
await puts.stop();
await broker.close();`,
      },
    ],
    nest: 'A message pattern and a handler of your own on both sides.',
  },
  {
    id: 'webhook',
    level: 'expert',
    principles: ['secure-by-default', 'defense-in-depth'],
    label: 'Changes over a webhook',
    summary:
      '`textWebhookApi(options)` of `@leyyo/i18n-webhook` opens the one route a text server calls (`TextChangeApi`): `POST /leyyo/i18n/changes` under the service’s context path. It sits under `/leyyo/i18n/` on purpose: every route of an operation leyyo runs is `/leyyo/{area}/...` (`/leyyo/hooks`, `/leyyo/scheduler`, `/leyyo/cqrs`, `/leyyo/i18n`), the platform’s routes, not the application’s, so they never clash with its own. The text server sends through `@leyyo/webhook` (`/webhooks/#emit`): `webhookTextNotifier({ owner, endpointIds?, catalogs?, bundles?, entities? })` of `@leyyo/i18n-webhook/notifier` is a `TextNotifier` that emits a message to the endpoints the service (`owner`) has there, every one that takes the type or only `endpointIds`, for the catalogs, bundles and resource entities it wants, and `@leyyo/webhook` keeps, signs (Standard Webhooks) and tries each message again until the service answers. A notice names what changed and carries no texts: `i18n.catalogs-changed` (`{ catalogs }`), `i18n.resources-changed` (`{ entity, keys }`, the `server` mode, at most 1,000 keys a message) and `i18n.bundle-changed` (`{ bundle }`), the types in `TEXT_CHANGE_TYPES`; a catalog wanted alone and through a bundle is named once. Names only, because `@leyyo/webhook` keeps no order and tries again, so a notice may come late or twice: the service clears what it names with `textClient.forget({ catalogs, bundles, resources })` (the local cache of the pod and the shared one; for a bundle, its list of catalogs) and reads the texts again from the server when they are next used, so a late notice never brings back older texts. It fails closed: it does not open without `secrets` (`leyyo.i18n.webhook.no-secrets`), the `whsec_` secret of the service’s endpoint at the text server (or public keys `whpk_` with `endpointId`), a list or a function read on every call. `@VerifyWebhook` of `@leyyo/webhook-receiver` (`/webhook-receivers/#verify`) checks the signature before the body is read, so a caller without it gets 401 and never a 422 that shows the shape of a notice. Then the data is checked by its type (`InvalidTextError`, 422, when it breaks the model); a type it does not know is taken (204) and ignored, so a newer server never fails it; a notice repeated with its `webhook-id` runs once (`ids`: a store of handled ids shared by the pods, the memory of the pod by default). After the clearing, `onChange` gets the `TextChangeNotice` (`kind` `catalogs`, `resources` or `bundle`, with the names). The webhook opens once per process (`leyyo.i18n.webhook.opened-twice`).',
    examples: [
      {
        id: 'translations-webhook',
        title: 'The text server calls the webhook of the rentals service',
        intro:
          'The calls are signed as `@leyyo/webhook` signs them and sent with `app.inject` with the bytes of the body as they came (`rawBody`), as a provider sends them. Five calls: without a signature, with broken data, the notice, the same notice again, and a type of a newer server.',
        kind: 'run',
        logs: false,
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';
import { TEXT_CHANGE_TYPES, textWebhookApi, type TextChangeNotice } from '@leyyo/i18n-webhook';
import { HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { webhookSignature } from '@leyyo/webhook-signature';

${SERVER}

// The secret of the service's endpoint at the text server; in production from config.
const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
textClient.configure({ mode: 'server', reader });
await textClient.catalogValues(['velo.rentals.BikeKind']);
const heard: TextChangeNotice[] = [];
const TextWebhook = textWebhookApi({
  secrets: () => [SECRET],
  onChange: (notice) => void heard.push(notice),
});
const app = await testKit.app({ classes: [TextWebhook, HttpServerHost] });

// A call as a provider sends it: the bytes of the body as they came, parsed as JSON by the server.
const post = async (body: string, headers: Record<string, string>): Promise<string> => {
  const answer = await app.inject({
    method: 'POST', path: '/leyyo/i18n/changes',
    headers: { 'content-type': 'application/json', ...headers }, rawBody: body,
  });
  return answer.status < 300 ? String(answer.status) : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
};
const notice = (type: string, data: unknown) => JSON.stringify({ type, timestamp: '2026-11-26T09:00:00.000Z', data });
const signed = (id: string, body: string) => webhookSignature.sign({ id, body, secrets: [SECRET] });

const changed = notice(TEXT_CHANGE_TYPES.catalogs, { catalogs: ['velo.rentals.BikeKind'] });
const broken = notice(TEXT_CHANGE_TYPES.catalogs, { catalogs: 'velo.rentals.BikeKind' });
const newer = notice('i18n.glossary-changed', { glossary: 'velo' });
out('without a signature', await post(changed, {}));
out('broken data', await post(broken, signed('msg_1', broken)));
out('the notice', await post(changed, signed('msg_2', changed)));
out('the same notice again', await post(changed, signed('msg_2', changed)));
out('a type it does not know', await post(newer, signed('msg_3', newer)));
out('onChange heard', heard);
await textClient.catalogValues(['velo.rentals.BikeKind']);
out('the server was read again', reads);
await app.stop();`,
      },
    ],
    nest: 'A controller of your own with a guard for the signature over the raw body (`rawBody: true`), one for each sender; nothing stops it from parsing the body before the signature is checked, and the retries of the sender are yours to deduplicate.',
  },
  {
    id: 'one-pod',
    level: 'expert',
    label: 'A webhook reaches one pod',
    summary:
      'A webhook call lands on one pod behind the service’s load balancer. It clears the shared cache and the local cache of that pod; the other pods keep the old texts in their local cache until they expire (10 minutes for a found text, 5 for a missing one), with or without a shared cache. Every pod clears at once only through the hub: either the text server publishes on a broker in the first place, or the service relays the change on the text topics with `brokerTextNotifier` in `onChange`, with the texts read again (a notice carries only names), and the pods that listen through `textHub` (a live source, `listenBundles`, `listenResources`) apply it. The hub of the core only hears topics, so the webhook cannot publish by itself.',
    examples: [
      {
        id: 'translations-one-pod',
        title: 'Relaying a webhook to every pod',
        intro:
          'The service mounts the webhook and publishes the catalogs it names, read again, on the text topics.',
        kind: 'code',
        source: 'leyyo/i18n-mono workspaces/webhook/README.md',
        result:
          'the pod that got the call clears the catalogs, reads them again and publishes them; every pod whose textHub listens to those catalogs applies them from the broker',
        code: `import { brokerTextNotifier } from '@leyyo/i18n-broker/server';
import { textClient } from '@leyyo/i18n-client';
import { textWebhookApi } from '@leyyo/i18n-webhook';

const relay = brokerTextNotifier('main');
export const TextWebhook = textWebhookApi({
  secrets: () => [config.get(TextsConfig).webhookSecret],
  onChange: async (notice) => {
    if (notice.kind === 'catalogs') {
      await relay.catalogsChanged({ catalogs: await textClient.catalogValues(notice.catalogs) });
    }
  },
});`,
      },
    ],
    nest: 'Each pod keeps its own cache; a change reaches only the one that got the call.',
  },
  {
    id: 'http',
    level: 'expert',
    principles: ['least-privilege'],
    label: 'The HTTP channel and its headers',
    summary:
      '`httpTextReader(ref, options?)` of `@leyyo/i18n-http` reads the routes of `TextReadApi` through an `HttpClient` of `@leyyo/http` (the client itself, or the name it was attached under, found on first use); `httpTextSender(ref, options?)` writes a resource with `PUT /leyyo/i18n/resources/{entity}/{key}`, with the service’s name as `by`. A JWT comes from the `tokenProvider` of the `HttpClient` (made per request, `Authorization: Bearer ...`); other headers from `headers` (`TextHttpOptions`), a function called per request: `textHttpAuth.apiKey(key, header?)` of `@leyyo/i18n` puts a key in `Api-Key`, read anew for each request when it is a function. `Authorization` and the correlation header are the `HttpClient`’s, `Content-Type`, `Content-Length` and `Host` the channel’s: `textHttpAuth.resolve` refuses them (`leyyo.i18n.http.reserved-header`). An answer that is not a record of texts (`null`, a string, a list; languages without `publishable`) fails with `HttpClientBodyError` (502), never a native error later in the client. The retry, the circuit and the time limit are the `HttpClient`’s.',
    examples: [
      {
        id: 'translations-http-auth',
        title: 'The headers of a request',
        intro:
          'The key is read for every request, so a rotated secret takes effect without a restart.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { textHttpAuth } from '@leyyo/i18n';

let secret = 'k-2026-05';
const headers = textHttpAuth.apiKey(() => secret);
out('a request', await textHttpAuth.resolve(headers));
secret = 'k-2026-11';
out('after the rotation', await textHttpAuth.resolve(headers));
out('another header', await textHttpAuth.resolve(textHttpAuth.apiKey('k-1', 'Text-Key')));
try {
  await textHttpAuth.resolve(() => ({ 'Content-Type': 'text/plain', 'Api-Key': secret }));
} catch (e) {
  out('a header the channel writes', (e as DeveloperError).code);
}`,
      },
      {
        id: 'translations-http',
        title: 'main.ts of a service that reads a text server over HTTP',
        intro: 'This needs a text server, so it is shown as code.',
        kind: 'code',
        source: 'leyyo/i18n-mono workspaces/http/README.md',
        result:
          'every read is `GET /leyyo/i18n/texts/...` or `POST /leyyo/i18n/texts/.../pick` on the text server, with the JWT of the client and the API key of the channel',
        code: `import { HttpClient } from '@leyyo/http';
import { textHttpAuth } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textCacheOf } from '@leyyo/i18n-cache';
import { httpTextReader, httpTextSender } from '@leyyo/i18n-http';

new HttpClient({ name: 'texts', baseUrl: config.get(TextServerConfig).url, tokenProvider: () => makeJwt() }).attach();

textClient.configure({
  mode: 'app',
  reader: httpTextReader('texts'),
  sender: httpTextSender('texts', { headers: textHttpAuth.apiKey(() => secrets.textKey) }),
  cache: textCacheOf('main'),
});`,
      },
    ],
    nest: '`HttpService` of `@nestjs/axios` and an interceptor for the key; an unexpected answer fails later, inside the code that reads it.',
  },
  {
    id: 'files',
    level: 'guru',
    principles: ['single-source'],
    label: 'Catalog files: export, send, merge',
    summary:
      'Every export and import of a catalog is one file of one shape (`TextCatalogFile`, decided 2026-11-12): `{ version, name, type, data }`. `version` is the major and minor of `@leyyo/i18n` that wrote it (`textCatalogFiles.version`, `"2.0"` for every 2.0.x): the contract package stands for the server, and a file of another version is refused with `TextFileVersionError` (422). `data` is the catalog’s values; an empty text is one still to write, left for a translator. `textCatalogFiles.of(catalog)` writes one, `.read(json)` reads and checks it (empty texts left out), `.merge(current, incoming)` adds only the texts the current catalog lacks and never overwrites one, answering what it added. `leyyo texts export` of the CLI writes the files of a project from its sources (error classes, literals and enums, entity fields) and its `assets/i18n`; `leyyo texts send` merges them into the text server. A developer or a pipeline runs them once per release, never a service at start.',
    examples: [
      {
        id: 'translations-files',
        title: 'A release adds an error; a translator already wrote one',
        intro: 'The merge keeps the translator’s text and adds only what is new.',
        kind: 'run',
        logs: false,
        code: `import { textCatalogFiles, type TextCatalog } from '@leyyo/i18n';

${ERR}

const onServer: TextCatalog = { name: 'velo.rentals#errors', type: 'errors', values: { BikeLockedError: { en: 'Bike {{bikeId}} is locked', tr: '{{bikeId}} kilitli' } } };
const file = {
  version: textCatalogFiles.version,
  name: 'velo.rentals#errors',
  type: 'errors',
  data: {
    BikeLockedError: { en: 'Bike {{bikeId}} cannot be rented', tr: '' },
    DockFullError: { en: 'Dock {{dockId}} is full', tr: '' },
  },
};
const incoming = textCatalogFiles.read(file);
out('read: empty texts left out', incoming.values);
const merged = textCatalogFiles.merge(onServer, incoming);
out('merged', merged);
out('written back as a file', textCatalogFiles.of(merged.catalog));
try {
  textCatalogFiles.read({ ...file, version: '1.4' });
} catch (e) {
  out('a file of another version', { ...errorOf(e), version: (e as { params: Record<string, unknown> }).params['version'], expected: textCatalogFiles.version });
}`,
      },
    ],
    nest: 'i18n extraction tools per framework; merging into the files of translators is done by hand or by a translation platform.',
  },
  {
    id: 'contract',
    level: 'guru',
    principles: ['solid-d', 'bounded-context'],
    label: 'The contract of a text server',
    summary:
      'The text server is not part of leyyo: it is a separate service, and leyyo holds only the contract it serves (`@leyyo/i18n`) and the side of the services. `TextReadApi` (`/leyyo/i18n/texts`) is what the client reads: `GET /languages`, `GET /bundles?names=…` and `GET /catalogs?names=…` in every language, the same under `/{language}/…` in one, `POST /resources/{entity}/pick` (body `keys`) and `GET /resources/{entity}` (a page, `limit` and `offset`). A name that does not exist is left out; a language that is not published is read as its alias or the default, never an error; every query key but `language`, `lang`, `names`, `limit` and `offset` is a variation. `TextChangeApi` (`/leyyo`) is the webhook of a service. `TextCatalogApi` (`/leyyo/i18n/catalogs`), `TextBundleApi` (`/leyyo/i18n/bundles`) and `TextResourceApi` (`/leyyo/i18n/resources`) list, read, write and remove what a server keeps, with `by` naming who wrote it. In tests a service needs no server at all: `textReaderOf` stands for it (below).',
    examples: [
      {
        id: 'translations-contract',
        title: 'What a text server answers the client',
        intro:
          'The exchanges of `httpTextReader` with a text server; the server is a separate service, so this is shown as the contract, not run.',
        kind: 'code',
        source: 'leyyo/i18n-mono workspaces/base/src/api.ts',
        result:
          'a missing name is left out, an unpublished language is answered in the default, a text missing in the language falls back to the default, and `tenant` reaches the server as a variation',
        code: `GET /leyyo/i18n/texts/languages
→ 200 { "publishable": ["en", "tr"], "default": "en", "aliases": { "az": "tr" } }

GET /leyyo/i18n/texts/catalogs?names=velo.rentals.BikeKind
→ 200 { "velo.rentals.BikeKind": { "city": { "en": "City bike", "tr": "Şehir bisikleti" }, "cargo": { "en": "Cargo bike" } } }

GET /leyyo/i18n/texts/tr/catalogs?names=velo.rentals.BikeKind&names=velo.rentals.Dock&tenant=velo
→ 200 { "velo.rentals.BikeKind": { "city": "Şehir bisikleti", "cargo": "Cargo bike" } }

POST /leyyo/i18n/texts/tr/resources/velo.catalog.Bike/pick   { "keys": ["3425678|03"] }
→ 200 { "3425678|03": { "name": "Velo Yük 2" } }

PUT /leyyo/i18n/resources/velo.shop.Helmet/h-7   { "values": { "name": { "en": "Kids helmet" } }, "by": "shop" }
→ 200 { "entity": "velo.shop.Helmet", "key": "h-7", "values": { "name": { "en": "Kids helmet" } } }`,
      },
    ],
    nest: 'No shared contract: each service and the translation service agree on routes by hand.',
  },
  {
    id: 'testing',
    level: 'guru',
    label: 'Tests',
    summary:
      "`@leyyo/i18n-client/testing` has what a test of a service needs, and no test needs a text server. The main helper is `textReaderOf(overrides?)`: a `TextReader` with Turkish and English published, English the default, no aliases, and nothing found except what the overrides answer (`bundles`, `catalogs`, `catalogTexts`, `languages`, ...); a test configures the client with it, `textClient.configure({ mode: 'server', reader: textReaderOf({ catalogs: ... }) })`, where a service passes `httpTextReader`. Every example of this page runs on it. `clientTextNotifier()` is a `TextNotifier` that applies a server’s changes to `textClient` of the same process. `textClient.$testReset()` and `locales.$testReset()` forget the setup, the caches and the listeners; `testResets.$testRun()` of `@leyyo/core` runs every reset of the process, the webhook’s included, so each test configures its own. `textResolver.plain(doc, language, fallback?)` of `@leyyo/i18n` turns texts in every language into one language as a server does (the language, its base, the fallback), for a reader of a test.",
    examples: [
      {
        id: 'translations-testing',
        title: 'Two tests that each configure their own client',
        intro: 'Between them, the reset forgets the first setup and its cache.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, testResets } from '@leyyo/core';
import { textResolver } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';

const doc = { frame: { en: 'Frame size', tr: 'Kadro boyu' }, brake: { en: 'Brake' } };
out('textResolver.plain', { 'tr-TR': textResolver.plain(doc, 'tr-TR', 'en'), 'tr, no fallback': textResolver.plain(doc, 'tr') });

textClient.configure({ mode: 'server', reader: textReaderOf({ catalogTexts: async (names, language) => ({ 'velo.rentals.Bike#properties': textResolver.plain(doc, language, 'en') }) }) });
out('test 1', await textClient.catalogPlain(['velo.rentals.Bike#properties'], 'tr'));
await testResets.$testRun();
try {
  await textClient.catalogPlain(['velo.rentals.Bike#properties'], 'tr');
} catch (e) {
  out('test 2, before it configures', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'An in-memory loader of nestjs-i18n per test module, built by hand.',
  },
];

/** The kinds of a catalog (`TextCatalogType`), how each is named and what it holds. */
export const CATALOG_TYPES = [
  {
    type: 'enum',
    name: 'the FQN of the enum or literal',
    example: 'velo.rentals.BikeKind',
    keys: 'its values',
  },
  {
    type: 'errors',
    name: '`{project FQN}#errors`',
    example: 'velo.rentals#errors',
    keys: 'error class names',
  },
  {
    type: 'entity',
    name: '`{entity FQN}#meta`',
    example: 'velo.rentals.Bike#meta',
    keys: '`name` and the like',
  },
  {
    type: 'properties',
    name: '`{entity FQN}#properties`',
    example: 'velo.rentals.Bike#properties',
    keys: 'property names',
  },
  {
    type: 'actions',
    name: '`{entity FQN}#actions`',
    example: 'velo.rentals.Bike#actions',
    keys: 'action names',
  },
  {
    type: 'catalog',
    name: 'the project’s FQN',
    example: 'velo.rentals',
    keys: 'the project’s own texts (UI)',
  },
] as const;

/** The members of `textClient`. */
export const CLIENT_MEMBERS = [
  {
    member: 'configure(options)',
    what: 'the mode, the reader, the sender, the shared cache, the local limit, the variations',
  },
  { member: 'mode', what: '`server`, `app`, or `undefined` before `configure`' },
  {
    member: 'bundleValues(bundles, variations?)',
    what: 'the catalogs of the bundles, flattened, every language',
  },
  { member: 'bundlePlain(bundles, language, variations?)', what: 'the same in one language' },
  { member: 'catalogValues(catalogs, variations?)', what: 'catalogs in every language' },
  { member: 'catalogPlain(catalogs, language, variations?)', what: 'catalogs in one language' },
  {
    member: 'resourceValues(entity, keys, variations?)',
    what: 'resources by key, every language (`server` mode)',
  },
  {
    member: 'resourcePlain(entity, keys, language, variations?)',
    what: 'resources by key in one language (`server` mode)',
  },
  { member: 'sendResource(entity, key, values)', what: 'sends an owned resource (`app` mode)' },
  { member: 'source(bundles, { isLive }?)', what: 'a remote text source of `@leyyo/common-i18n`' },
  {
    member: 'onChange(listener)',
    what: 'hears the names of applied catalogs and bundles; returns the remover',
  },
  { member: 'applyCatalogs, applyResources, applyBundle', what: 'apply a change, checked first' },
  {
    member: 'forget({ catalogs?, bundles?, resources? })',
    what: 'clears what changed by name (`TextForget`), locally and in the shared cache; read again on next use',
  },
  { member: 'bundleCatalogs(bundle)', what: 'the catalogs of a bundle, read once and kept' },
  { member: '$testReset()', what: 'only for tests: forgets the setup and the local cache' },
] as const;

/** The members of `textHub`. */
export const HUB_MEMBERS = [
  {
    member: 'listenBundles(bundles, listener)',
    what: 'the bundles and their catalogs; a `BundleListener` gets the bundle and the changed catalogs',
  },
  {
    member: 'listenCatalogs(catalogs, listener)',
    what: 'catalogs; a `CatalogListener` gets the changed ones',
  },
  {
    member: 'listenResources(entities, listener)',
    what: 'resources of entities (`server` mode); a `ResourceListener` gets the entity and the values',
  },
  { member: 'whenSynced()', what: 'resolves when the hub follows every listening' },
  { member: 'stop()', what: 'stops every listening; each `TextListening` has its own `stop()`' },
] as const;

/** The developer errors of the packages, by key. */
export const TEXT_DEV_ERRORS = [
  {
    key: 'leyyo.i18n.client.not-configured',
    when: 'a read or a send before `textClient.configure`',
  },
  { key: 'leyyo.i18n.client.invalid-mode', when: 'a mode that is not `server` or `app`' },
  {
    key: 'leyyo.i18n.client.wrong-mode',
    when: 'a resource read in the `app` mode, a send in the `server` mode',
  },
  { key: 'leyyo.i18n.client.no-sender', when: '`sendResource` without a sender' },
  {
    key: 'leyyo.i18n.client.reserved-variation',
    when: 'a dimension named `language`, `lang`, `names`, `limit` or `offset`',
  },
  {
    key: 'leyyo.i18n.client.invalid-max-local-entries',
    when: '`maxLocalEntries` that is not a whole number of 1 or more',
  },
  {
    key: 'leyyo.i18n.client.invalid-config',
    when: 'an `I18N_CLIENT_*` value that is not a whole number of 1 or more, at the config load',
  },
  {
    key: 'leyyo.i18n.languages.unknown',
    when: 'a language of the server settings that is not of ISO 639-1',
  },
  { key: 'leyyo.i18n.languages.not-editable', when: 'a publishable language that is not editable' },
  { key: 'leyyo.i18n.languages.default-not-published', when: 'a default that is not publishable' },
  { key: 'leyyo.i18n.languages.alias-published', when: 'an alias that is a published language' },
  {
    key: 'leyyo.i18n.languages.alias-unpublished',
    when: 'an alias to a language that is not published',
  },
  {
    key: 'leyyo.i18n.http.reserved-header',
    when: '`Content-Type`, `Content-Length` or `Host` in `headers`',
  },
  { key: 'leyyo.i18n.webhook.no-secrets', when: '`textWebhookApi` without `secrets`' },
  { key: 'leyyo.i18n.webhook.opened-twice', when: 'a second `textWebhookApi` in the process' },
] as const;
