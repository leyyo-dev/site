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
 * in `reads`. Hidden in the natural display; the intro of an example that uses it says so. The language of a plain read is resolved as the server would (`textResolver.plain`,
 * English the default).
 */
const SERVER = `// hide-start
const catalogs: Record<string, TextDoc> = {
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
});
// hide-end`;

/** A `Map` standing for Redis as the shared cache; `isRedisDown` makes it unreachable. Hidden. */
const REDIS = `// hide-start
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
// hide-end`;

export const TRANSLATIONS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'model',
    level: 'build',
    principles: ['single-source', 'fail-fast'],
    label: 'Catalogs, bundles and resources',
    summary:
      'leyyo has no text server, not even a reference one: the text server is a separate service, and leyyo knows the texts only as it produced them; how the server made them (shared parts, references, variations) and where it keeps them is its own business. A catalog holds the texts of a model or a project, loaded whole: `{ name, type, values }`, named by an FQN with an optional part (`velo.rentals.Bike#properties`), each value a text in its languages. A resource holds the text fields of one record, read record by record, never whole: `{ entity, key, values }`, the key in the company’s own format (`3425678|03`), never parsed. A bundle names the catalogs an application reads together: `{ name, catalogs }`. `textCheck` of `@leyyo/i18n` checks each (`catalog`, `bundle`, `resource`) and fails with `InvalidTextError` (422) naming the path and the reason: a wrong name or type (path `type`, one of `enum`, `errors`, `entity`, `properties`, `actions`, `catalog`), a language that is no tag (path `values.city.English`: a language code such as `tr` or `tr-TR`), a key that is `__proto__`, `constructor` or `prototype`, and what only a text server works with (`inherits`, `$ref`, `variations`: “texts come as the text server produced them”). A bundle keeps each catalog once, in its first place.',
    examples: [
      {
        id: 'translations-model',
        title: 'One read per catalog, even when the bundle lists it twice',
        intro:
          'Two translators edited the web UI’s bundle in the same week, and each of them added the bike kinds. Neither was wrong, but the UI should not read one catalog twice. The check keeps each catalog once, in the place it first appeared.',
        kind: 'run',
        logs: false,
        code: `// src/texts/web-ui.bundle.ts
import { textCheck } from '@leyyo/i18n';

// The bundle as the two edits left it
const bundle = textCheck.bundle({
  name: 'velo.rentals.web-ui',
  catalogs: ['velo.rentals.BikeKind', 'velo.rentals#errors', 'velo.rentals.BikeKind'],
});
out('bundle.catalogs', bundle.catalogs); // the bike kinds once, still first`,
      },
      {
        id: 'translations-model-refused',
        title: 'Turn away texts the server has not finished',
        intro:
          'The text server was halfway through a migration when it sent the bike kinds, and `city` was still a reference to a shared catalog instead of a text. Resolving references is the server’s work, never a service’s, so the catalog is refused, and the error says where and why.',
        kind: 'run',
        logs: false,
        code: `// src/texts/catalog-intake.ts
import type { BaseError } from '@leyyo/core';
import { textCheck } from '@leyyo/i18n';

// What the server sent mid-migration
const body = { name: 'velo.rentals.BikeKind', type: 'enum', values: { city: { $ref: 'velo.base.Kind#city' } } };
try {
  textCheck.catalog(body);
} catch (e) {
  out('path', (e as BaseError).params['path']);
  out('reason', (e as BaseError).params['reason']); // a 422 for the server to fix
}`,
      },
    ],
    nest: '`nestjs-i18n` knows JSON files per language with keys chosen by hand; texts per record (a product name) are columns of your own tables, translated by hand.',
  },
  {
    id: 'client',
    level: 'build',
    principles: ['separation-of-concerns'],
    label: 'Reading texts: the text client',
    summary:
      'A service reads the texts of a text server through `textClient` of `@leyyo/i18n-client`, set up once at start with `textClient.configure({ mode, reader, cache?, maxLocalEntries?, variations? })`. The client knows no transport: it reads through a `TextReader` (`httpTextReader` of `@leyyo/i18n-http`), sends through a `TextSender` and keeps a shared cache through a `TextSharedCache`. Without a language a read gives every published language (`TextDoc`: key → language → text): `catalogValues`, `bundleValues`; with one a plain text per key (`TextPlain`): `catalogPlain`, `bundlePlain`, the language resolved as the server resolves it, so `tr-TR` and `tr` share one read and an unpublished language gets the default. A bundle is read once and its catalogs flattened, each once. A name the server does not have is left out of the answer. Every read goes through the cache, so the second one never reaches the server.',
    examples: [
      {
        id: 'translations-client',
        title: 'Show the web UI in the rider’s language',
        intro:
          'A rider in Izmir has a phone set to `tr-TR`; a tourist from Munich has one set to German, which Velo has not published yet. The web UI reads every text it shows through one bundle, in the rider’s language, and the tourist gets English, the default, rather than an empty screen. A stand-in text server that publishes Turkish and English answers here (hidden).',
        kind: 'run',
        logs: false,
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

${SERVER}

// src/main.ts: textClient.configure({ mode: 'server', reader: httpTextReader('texts') });
textClient.configure({ mode: 'server', reader }); // hide

// src/web-ui/web-ui.controller.ts
const izmir = await textClient.bundlePlain(['velo.rentals.web-ui'], 'tr-TR'); // tr-TR is read as tr
out('izmir', izmir);

const munich = await textClient.catalogPlain(['velo.rentals.BikeKind'], 'de'); // German is not out yet
out('munich', munich);
out('the reads that reached the server', reads); // hide`,
      },
    ],
    nest: 'Translations are files of the application, loaded at start; texts that change after a deploy need a loader of your own and a restart.',
  },
  {
    id: 'source',
    level: 'build',
    principles: ['single-source'],
    label: 'The texts of the server in errors and labels',
    summary:
      '`textClient.source(bundles, { isLive })` is a remote source of `@leyyo/common-i18n`: `texts.useRemote(source)` and `texts.loadRemote()` at start, and `errorTexts` and `texts.find` see the texts of the server over the files of the packages (the layers of Texts by FQN). Each catalog becomes the root the leyyo text rule gives it: `velo.rentals#errors` the root `velo.rentals.error` (a text per error class, so errors answer in the server’s words), an entity’s `#meta`, `#properties` and `#actions` the entity’s root under `meta`, `property` and `actions`; an enum or a project’s own catalog keeps its name. A source is read without variations. A live source (`isLive: true`, off by default) listens to its bundles through `textHub` and loads the texts again when one of them changes, so a new error text shows without a restart.',
    examples: [
      {
        id: 'translations-source',
        title: 'Let the translators word the error messages',
        intro:
          'Riders kept asking support what “Bike b-17 cannot be rented” meant. The translators rewrote it on the text server as “is locked”, in Turkish too, and the service now shows their words without a release; it keeps no text files of its own. A stand-in text server answers here (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/rentals/bike-locked.error.ts
import { ConflictError, defineNamespace, ErrorDef, errorTexts } from '@leyyo/core';
import { texts } from '@leyyo/common-i18n';
import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

const FQN = defineNamespace('velo.rentals');

${SERVER}

// The developer's wording; the text server's wins once it is loaded
@ErrorDef(FQN, { message: 'Bike {{bikeId}} cannot be rented' })
class BikeLockedError extends ConflictError {}

// src/main.ts
textClient.configure({ mode: 'server', reader }); // reader: httpTextReader('texts')
texts.useRemote(textClient.source(['velo.rentals.web-ui']));
await texts.loadRemote();

// src/rentals/rental.service.ts: a rider tries a locked bike
const error = new BikeLockedError({ bikeId: 'b-17' });
out('tr', errorTexts.localize(error, 'tr'));
out('en', errorTexts.localize(error, 'en'));
out('label', texts.find('velo.rentals.Bike', 'property.frame', { language: 'tr' })); // the frame field of the bike form`,
      },
    ],
    nest: 'An exception filter of your own looks the message up in the files of nestjs-i18n; texts of a server are a custom loader.',
  },
  {
    id: 'cache',
    level: 'scale',
    principles: ['graceful-degradation', 'fail-fast'],
    label: 'Cache-aside, missing names and one read at a time',
    summary:
      'Every read goes through cache-aside with negative caching (the `cas` rule): the local cache of the pod, the shared cache when one is given, then the server. A found text is kept 10 minutes (`I18N_CLIENT_FOUND_TTL_SECONDS`, 600), a name the server does not have 5 (`I18N_CLIENT_MISSING_TTL_SECONDS`, 300), so a missing name never reaches the server again and again. Concurrent reads of one key that miss the cache go to the server once per pod and share its answer, its error too. A failing read caches nothing: the next read asks again. The variations and the language of a read are part of its key; every key of a catalog or a resource is listed under it, so a change clears all its variations and languages. The server’s languages are read once and kept `I18N_CLIENT_LANGUAGES_TTL_MS` (600 000).',
    examples: [
      {
        id: 'translations-cache',
        title: 'Two widgets want the same texts at the same moment',
        intro:
          'The rental page has a header and a filter, and both need the bike kinds as the page opens. A third widget asks for the docks, which have no catalog on the server yet. The server is asked once for the kinds and once for the docks; after that, “no such catalog” is remembered too. A stand-in text server lists the reads that reached it (hidden).',
        kind: 'run',
        logs: false,
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

${SERVER}
textClient.configure({ mode: 'server', reader }); // hide

// src/web-ui/rental-page.ts
const [header, filter] = await Promise.all([
  textClient.catalogValues(['velo.rentals.BikeKind']), // the header
  textClient.catalogValues(['velo.rentals.BikeKind']), // the filter, at the same moment: one read for both
]);
out('kinds', Object.keys(filter['velo.rentals.BikeKind'] ?? {}));

// The dock widget, on every page load; the server has no such catalog
await textClient.catalogValues(['velo.rentals.Dock']);
await textClient.catalogValues(['velo.rentals.Dock']);
out('the reads that reached the server', reads); // hide
void header; // hide`,
      },
      {
        id: 'translations-cache-down',
        title: 'Ride out a restart of the text server',
        intro:
          'During a deploy the text server is gone for a few seconds, and one read lands right in that gap. It fails, and the failure is not cached, so the next read, once the server is back, gets the texts instead of a remembered error. A stand-in text server plays the restart (hidden).',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError, type BaseError } from '@leyyo/core';
import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

${SERVER}
// hide-start
let isDown = true;
textClient.configure({
  mode: 'server',
  reader: { ...reader, catalogs: (names, query) => (isDown ? Promise.reject(new ServiceUnavailableError('texts are restarting')) : reader.catalogs(names, query)) },
});
// hide-end

// src/rentals/error-texts.ts
try {
  await textClient.catalogValues(['velo.rentals#errors']);
} catch (e) {
  out('during', (e as BaseError).name); // this one call fails; nothing of it is kept
}
isDown = false; // hide

// A moment later, the server is back
const errors = await textClient.catalogValues(['velo.rentals#errors']);
out('after', Object.keys(errors));`,
      },
    ],
    nest: '`@nestjs/cache-manager` around each read by hand; missing keys, concurrent misses and failures are left to the code that calls it.',
  },
  {
    id: 'shared-cache',
    level: 'scale',
    principles: ['graceful-degradation'],
    label: 'The shared cache, and the local limit',
    summary:
      '`textCacheOf(ref)` of `@leyyo/i18n-cache` makes a cache of `@leyyo/cache` (Redis, Valkey, Memcached, ...) the shared cache of the client, given as itself or by the name it was attached under (`main` by default), found on first use. The pods of a service then read a text from the server once, and a change clears it for all of them; its keys are `i18n:...` under the cache’s own prefix, each listed under its catalog or resource (`i18n-keys:...`). The shared cache is only a cache: when it cannot be read its keys count as misses and the server answers them, when it cannot be written the texts stay local, and when it cannot be cleared (`TextCache.clear` on a change) the local cache is still cleared and the change applied, each a `warn` line. So a Redis outage never fails a text or a change. The one cost: a key the outage left in the shared cache keeps its old text for the other pods until its time to live ends (10 minutes, 5 for a missing name). The local cache of a pod is least-recently-used, at most `maxLocalEntries` (50 000, `TEXT_CACHE_MAX_LOCAL_ENTRIES`, `I18N_CLIENT_MAX_LOCAL_ENTRIES`): keys multiply by language, key and variation, and resource keys may come from requests. The first eviction is a warning, each one a debug line; raise the limit when the warning comes often.',
    examples: [
      {
        id: 'translations-shared-cache',
        title: 'Ten pods, one read of the text server',
        intro:
          'On a busy Saturday the rentals service scales to ten pods, and each new pod used to ask the text server for the same catalogs. With Redis as the shared cache, the first pod reads a catalog from the server and the others find it in Redis. A `Map` stands for Redis (`TextSharedCache` is five methods), a stand-in for the text server, and configuring the client again for a new pod (all hidden).',
        kind: 'run',
        logs: false,
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient, type TextSharedCache } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

${SERVER}
${REDIS}

// src/main.ts: textClient.configure({ mode: 'server', reader: httpTextReader('texts'), cache: textCacheOf('main') });
textClient.configure({ mode: 'server', reader, cache: redis }); // hide
await textClient.catalogValues(['velo.rentals.BikeKind']); // the first pod: from the text server
textClient.configure({ mode: 'server', reader, cache: redis }); // hide
await textClient.catalogValues(['velo.rentals.BikeKind']); // the next pod: from Redis
out('the reads that reached the server', reads); // hide`,
      },
      {
        id: 'translations-shared-cache-down',
        title: 'Redis goes down just as a translator fixes a word',
        intro:
          'Redis was unreachable for a minute one morning, and of course that was the minute a translator renamed “City bike” to “Urban bike”. Nothing failed: the text server answered the reads, the change was applied on this pod, and each step left a warning. The one cost: a pod that reads after Redis is back may still find the old word until its key expires. A `Map` stands for Redis and a stand-in for the text server (hidden).',
        kind: 'run',
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient, type TextSharedCache } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

${SERVER}
${REDIS}
// hide-start
textClient.configure({ mode: 'server', reader, cache: redis });
await textClient.catalogValues(['velo.rentals.BikeKind']);
isRedisDown = true;
textClient.configure({ mode: 'server', reader, cache: redis });
// hide-end

// src/web-ui/rental-page.ts: Redis is down, so the text server answers
const kinds = await textClient.catalogValues(['velo.rentals.BikeKind']);

// src/texts/texts.listener.ts: the translator's change, heard on the broker
const fixed = { city: { en: 'Urban bike', tr: 'Şehir bisikleti' }, cargo: { en: 'Cargo bike', tr: 'Yük bisikleti' }, 'e-bike': { en: 'E-bike' } };
catalogs['velo.rentals.BikeKind'] = fixed; // hide
await textClient.applyCatalogs({ catalogs: { 'velo.rentals.BikeKind': fixed } });
const now = await textClient.catalogValues(['velo.rentals.BikeKind']);
out('this pod', now['velo.rentals.BikeKind']?.['city']);
// hide-start
isRedisDown = false;
textClient.configure({ mode: 'server', reader, cache: redis });
out('another pod, until the old key expires', (await textClient.catalogValues(['velo.rentals.BikeKind']))['velo.rentals.BikeKind']?.['city']);
void kinds;
// hide-end`,
      },
      {
        id: 'translations-local-limit',
        title: 'Notice when the local cache is too small',
        intro:
          'Keys multiply by language and variation, so each pod’s local cache has a limit. Someone set it to two entries while testing and forgot it in the config. The third catalog pushes out the first, the first has to be read again, and the first eviction says so in a warning, which is how the mistake was found. A stand-in text server lists its reads (hidden).',
        kind: 'run',
        code: `import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

${SERVER}

// src/main.ts: TEXT_CACHE_MAX_LOCAL_ENTRIES=2, left over from a test (50 000 by default)
textClient.configure({ mode: 'server', reader, maxLocalEntries: 2 }); // reader: httpTextReader('texts')

// src/web-ui/rental-page.ts: the page reads its catalogs, then the bike kinds again
for (const name of ['velo.rentals.BikeKind', 'velo.rentals#errors', 'velo.rentals.Bike#properties', 'velo.rentals.BikeKind']) {
  await textClient.catalogValues([name]);
}
out('the reads that reached the server', reads); // hide`,
      },
    ],
    nest: 'A Redis store of `cache-manager`; a Redis outage fails the read unless each caller catches it.',
  },
  {
    id: 'variations',
    level: 'scale',
    label: 'Variations of a read',
    summary:
      'The variations of a read (a tenant, a device, a brand) belong to the application: no package knows a dimension or has a default. A service gives them as a function at setup (`variations: () => ({ tenant: [ctx.tenant] })`, from the fields of the running call) or with one read; the client sends them in the query (`?tenant=velo&device=mobile&device=tablet`, sorted) and keeps the answers apart per variations in its cache; the text server applies them. `language`, `lang`, `names`, `limit` and `offset` are the server’s own query keys, so a dimension of that name is `leyyo.i18n.client.reserved-variation`. On the server side `textCheck.variations(query)` reads them back from a query, the reserved keys and empty values left out, each value once and sorted: `?names=velo.rentals&language=tr&device=mobile&device=tablet&device=mobile&brand=` gives the device values `mobile` and `tablet`.',
    examples: [
      {
        id: 'translations-variations',
        title: 'Let the kids’ brand say it differently',
        intro:
          'Velo Kids runs on the same rental service as Velo, but its texts are friendlier, so the same key reads differently per brand. The tenant of the running call becomes a variation of every read, and a page may add a device of its own. A stand-in text server notes the query of each read (hidden); the last read never reaches it, the cache answers.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

// hide-start
const queries: unknown[] = [];
const reader = textReaderOf({
  catalogs: async (names, query) => {
    queries.push(query);
    return Object.fromEntries(names.map((n) => [n, { title: { en: 'Rent a bike' } }]));
  },
});
// hide-end
let tenant = 'velo'; // in the service: the tenant field of the running call

// Every read carries the brand of the call
textClient.configure({ mode: 'server', reader, variations: () => ({ tenant: [tenant] }) });

// src/web-ui/rental-page.ts
await textClient.catalogValues(['velo.rentals']); // a Velo rider
await textClient.catalogValues(['velo.rentals'], { device: ['tablet', 'mobile', 'mobile'] }); // the page adds its devices
tenant = 'velo-kids'; // a call of the kids’ brand
await textClient.catalogValues(['velo.rentals']); // a Velo Kids rider: a read of its own
await textClient.catalogValues(['velo.rentals']); // the next Velo Kids rider: from the cache
out('the queries the server got', queries); // hide`,
      },
    ],
    nest: 'Variations are separate files or key prefixes chosen per project (`tenant1.title`), with a resolver of your own.',
  },
  {
    id: 'languages',
    level: 'scale',
    principles: ['graceful-degradation'],
    label: 'The languages of a text server',
    summary:
      "A text server sets its languages at start (decided 2026-11-09); `textLanguages` of `@leyyo/i18n` checks and applies them. `editable` are the codes of ISO 639-1 a text may be written in, `publishable` (a part of them) the ones reads give, `default` (one of those) what a read gets when its language is not published, and `aliases` read a language as another (`{ az: 'tr' }`, the key not published, the value published). Settings that break these rules stop the start (`leyyo.i18n.languages.*`: a publishable language that is not editable `not-editable`, a default that is not publishable `default-not-published`, an alias that is itself published `alias-published`, an alias to an unpublished language `alias-unpublished`, a code that is not of ISO 639-1 such as `tr-TR` `unknown`); without settings every code is taken and English is the default (`textLanguages.open`). A read never fails on its language: `resolve` gives the published one (`tr-TR` is `tr`), its alias, else the default. A language of no tag (`tlh`) or none at all resolves to the default too. A write refuses an unknown language (`UnknownLanguageError`) and one that is not editable (`LanguageNotEditableError`), both 422 with the path of the text (`values.frame.xx`) and the `language`, and fills the default from the first filled language, so every text has the default. `publish` keeps only the published languages. `GET /leyyo/i18n/texts/languages` gives `map(settings)`, which the client reads to resolve a language as the server does. Locales (`pt-BR`) are the business of `@leyyo/i18n-locale` (Languages and locales).",
    examples: [
      {
        id: 'translations-languages',
        title: 'Azerbaijani riders read Turkish',
        intro:
          'Velo opened in Baku before anyone had written a word of Azerbaijani, and Turkish reads close enough to start with. The text server publishes Turkish and English; German is being written but is not out yet. Every rider gets texts: a read never fails on its language.',
        kind: 'run',
        logs: false,
        code: `// src/languages.ts of the text server, read at its start
import { textLanguages, type TextLanguages } from '@leyyo/i18n';

const settings: TextLanguages = textLanguages.check({
  editable: ['en', 'tr', 'de'], // German is being written
  publishable: ['en', 'tr'],
  default: 'en',
  aliases: { az: 'tr' }, // Baku reads Turkish for now
});

out('tr-TR', textLanguages.resolve('tr-TR', settings)); // a phone in Izmir
out('az', textLanguages.resolve('az', settings)); // a phone in Baku
out('de', textLanguages.resolve('de', settings)); // a phone in Munich, until German is out
out('languages', textLanguages.map(settings)); // what clients read from GET /leyyo/i18n/texts/languages`,
      },
      {
        id: 'translations-languages-write',
        title: 'A translator who writes Turkish and German, but no English',
        intro:
          'Elif translates the bike form into Turkish and German and leaves English for a colleague. Every text must have the default language, so the write fills English from the first language she filled; and what riders read carries only the published languages, so her German waits.',
        kind: 'run',
        logs: false,
        code: `// src/texts/text-editor.service.ts of the text server
import { textLanguages, type TextLanguages } from '@leyyo/i18n';

const settings: TextLanguages = textLanguages.check({ editable: ['en', 'tr', 'de'], publishable: ['en', 'tr'], default: 'en', aliases: { az: 'tr' } });

// Elif saves the frame size label
const written = textLanguages.write({ tr: 'Kadro boyu', de: 'Rahmengröße' }, settings, { kind: 'catalog', name: 'velo.rentals.Bike#properties' }, 'values.frame');
out('written', written); // English filled from her Turkish until someone writes it

// Later, with English written, what goes out to readers
const published = textLanguages.publish({ frame: { en: 'Frame size', tr: 'Kadro boyu', de: 'Rahmengröße' } }, settings);
out('published', published);`,
      },
    ],
    nest: '`fallbackLanguage` of the module; which languages a translator may write is a rule of your own.',
  },
  {
    id: 'modes',
    level: 'scale',
    principles: ['single-source'],
    label: 'Source modes: who owns the resources',
    summary:
      'Every service picks one mode, never both. In `server` the text server owns the resources: the service reads them (`resourceValues`, `resourcePlain`, by entity and keys) and never sends one. In `app` the service owns them (the names of the products it sells) and sends each to the server with `sendResource(entity, key, values)` through its sender, over HTTP (`httpTextSender`) or a broker (`brokerTextSender`), and never reads them from the server. Catalogs are read from the server in both. A read in the `app` mode or a send in the `server` mode is `leyyo.i18n.client.wrong-mode`, a send without a sender `leyyo.i18n.client.no-sender`, a read before `configure` `leyyo.i18n.client.not-configured`, an unknown mode `leyyo.i18n.client.invalid-mode`.',
    examples: [
      {
        id: 'translations-modes',
        title: 'The shop names its own helmets',
        intro:
          'The shop starts selling a kids’ helmet. Its name, in English and Turkish, is typed by the shop’s staff and belongs to the shop, not to the text server, so in the `app` mode the shop sends it there after the save. The sender is a stand-in that notes what it sent (hidden); in production it is HTTP or a broker.',
        kind: 'run',
        logs: false,
        code: `import type { TextResourcePut } from '@leyyo/i18n'; // hide
import { textClient } from '@leyyo/i18n-client';
import { httpTextReader } from '@leyyo/i18n-http';

// hide-start
const sent: TextResourcePut[] = [];
const sender = { send: async (resource: TextResourcePut) => void sent.push(resource) };
// hide-end
// src/main.ts: sender is httpTextSender('texts') or brokerTextSender('main')
textClient.configure({ mode: 'app', reader: httpTextReader('texts'), sender });

// src/shop/helmets.service.ts, after the helmet is saved
await textClient.sendResource('velo.shop.Helmet', 'h-7', { name: { en: 'Kids helmet', tr: 'Çocuk kaskı' } });
out('sent', sent); // hide`,
      },
      {
        id: 'translations-modes-server',
        title: 'Show product names the text server owns',
        intro:
          'In the catalog service it is the other way round: the product team writes the bike names on the text server, and the service only reads them, by key, in the rider’s language. The product page asks for two models; one of them has no name yet and is simply left out. A stand-in text server answers (hidden).',
        kind: 'run',
        logs: false,
        code: `import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide

// hide-start
const reader = textReaderOf({
  resourceTexts: async (entity, keys, language) =>
    Object.fromEntries(keys.filter((k) => k === '3425678|03').map((k) => [k, { name: language === 'tr' ? 'Velo Yük 2' : 'Velo Cargo 2' }])),
});
// hide-end
// src/main.ts
textClient.configure({ mode: 'server', reader }); // reader: httpTextReader('texts')

// src/catalog/product.controller.ts: the keys in the company's own format
const names = await textClient.resourcePlain('velo.catalog.Bike', ['3425678|03', '9999999|01'], 'tr');
out('names', names); // 9999999|01 has no name yet`,
      },
    ],
    nest: 'Each service keeps its own translation columns or files; nothing says which one owns a text.',
  },
  {
    id: 'changes',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Changes applied',
    summary:
      'The text server tells of every change; a service hears it by broker, which calls `textClient.applyCatalogs`, `applyResources` and `applyBundle`, or by webhook, which names only what changed and calls `textClient.forget` (below). What is sent is produced without variations (the server does not know the reader’s criteria): the client keeps it as the read without variations and clears the other variations and languages of that catalog, which are read again on their next use. A removed catalog or resource comes as `{}` and is kept as missing. A server whose catalogs take from each other tells of every catalog a change reaches. Every change is checked first (`textCheck.catalogsChange`, `resourcesChange`, `bundleChange`): a malformed one fails with `InvalidTextError` and nothing of it is applied (a key `__proto__` in a catalog: path `catalogs.velo.rentals.BikeKind.__proto__`). `textClient.onChange(listener)` hears the names of the catalogs and bundles applied; a listener that fails is logged. `clientTextNotifier()` of `@leyyo/i18n-client/testing` applies a server’s changes to the client of the same process, with no broker or webhook between them.',
    examples: [
      {
        id: 'translations-changes',
        title: 'A translator changes a word, and the page follows',
        intro:
          'The Ankara team thought “Kent bisikleti” sounded more natural than “Şehir bisikleti”, and a translator changed it on the text server. The change reaches the service (by broker or webhook; a stand-in notifier carries it here, hidden), the next Turkish read shows the new word, and the service’s listener hears which catalog changed. A stand-in text server answers the reads (hidden).',
        kind: 'run',
        logs: true,
        code: `import { logger } from '@leyyo/core';
import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient } from '@leyyo/i18n-client';
import { clientTextNotifier, textReaderOf } from '@leyyo/i18n-client/testing'; // hide

${SERVER}
textClient.configure({ mode: 'server', reader }); // hide

// src/texts/texts.listener.ts: a line in the log for every change
textClient.onChange((names) => logger.named('velo.rentals.Texts').info('texts changed', { names }));

// src/web-ui/rental-page.ts
const before = await textClient.catalogPlain(['velo.rentals.BikeKind'], 'tr');
out('before', before['velo.rentals.BikeKind']?.['city']);

// hide-start
catalogs['velo.rentals.BikeKind'] = { city: { en: 'City bike', tr: 'Kent bisikleti' }, cargo: { en: 'Cargo bike', tr: 'Yük bisikleti' } };
await clientTextNotifier().catalogsChanged({ catalogs: { 'velo.rentals.BikeKind': catalogs['velo.rentals.BikeKind'] } });
// hide-end
// The translator saved; the next render of the page
const after = await textClient.catalogPlain(['velo.rentals.BikeKind'], 'tr');
out('after', after['velo.rentals.BikeKind']?.['city']);`,
      },
    ],
    nest: 'A restart, or a cache eviction written by hand behind an endpoint of your own.',
  },
  {
    id: 'broker',
    level: 'scale',
    principles: ['12f-4'],
    label: 'Changes over a broker, heard by every pod',
    summary:
      "One topic per catalog, per entity and per bundle (`textTopics` of `@leyyo/i18n`), so a service hears only what it listens to: `{catalog}.i18n-catalog-changed` (`{ catalogs }`), `{entity}.i18n-resources-changed` (`{ entity, values }`, 100 resources at most per message), `{bundle}.i18n-bundle-changed` (`{ bundle, catalogs }`), the key the full name. A name becomes segments: `#` a dot, PascalCase kebab-case (`textTopics.catalog('velo.rentals.Bike#properties')` is `velo.rentals.bike.properties.i18n-catalog-changed`, `textTopics.resource('velo.catalog.Bike')` `velo.catalog.bike.i18n-resources-changed`, `textTopics.bundle('velo.rentals.web-ui')` `velo.rentals.web-ui.i18n-bundle-changed`, `textTopics.putResource` `leyyo.i18n.put-resource`); two names may meet on one topic, and the key tells them apart. A service hears them through the hub of `@leyyo/core`: the application gives the hub its broker once (`hub.useTopics(brokerHubTopics('main'))`) and `textHub` of `@leyyo/i18n-client` needs each topic once, in every pod (`listenBundles`, `listenCatalogs`, `listenResources`); a catalog heard alone and through a bundle is one need, its change applied to `textClient` once and given to each listener. A bundle that gets new catalogs is listened to for them too. A malformed message is logged and dropped: delivering it again never makes it valid. `brokerTextNotifier('main')` of `@leyyo/i18n-broker/server` is the publisher of a text server.",
    examples: [
      {
        id: 'translations-broker',
        title: 'A clearer error text on every pod, without a restart',
        intro:
          'Riders read “b-17 kilitli” and thought the bike was broken, when it was only in someone else’s rental. A translator rewrote the text, the text server published the change on the broker, and every pod of the rentals service picked it up: with a live source the error texts reload themselves. `BrokerMemory` stands for Kafka or RabbitMQ, a stand-in for the text server, and the change is published as the text server publishes it (all hidden).',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, errorTexts, hub, logger } from '@leyyo/core';
import { brokerHubTopics } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { texts } from '@leyyo/common-i18n';
import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient, textHub } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide
import { brokerTextNotifier } from '@leyyo/i18n-broker/server'; // hide

const FQN = defineNamespace('velo.rentals');

${SERVER}

// src/rentals/bike-locked.error.ts
@ErrorDef(FQN, { message: 'Bike {{bikeId}} cannot be rented' })
class BikeLockedError extends ConflictError {}

// hide-start
const broker = BrokerMemory.create('main').configure({}).attach();
await broker.connect();
let next: () => void = () => undefined;
// hide-end
// src/main.ts
textClient.configure({ mode: 'server', reader }); // reader: httpTextReader('texts')
hub.useTopics(brokerHubTopics('main'));
await hub.start();
texts.useRemote(textClient.source(['velo.rentals.web-ui'], { isLive: true })); // reloads on a change
await texts.loadRemote();
await textHub.listenBundles(['velo.rentals.web-ui'], (bundle, changed) => {
  logger.named('velo.rentals.Texts').info('bundle changed', { bundle, catalogs: Object.keys(changed) });
  next(); // hide
});
await textHub.whenSynced();

// src/rentals/rental.service.ts: a rider tries a bike someone else has
const error = new BikeLockedError({ bikeId: 'b-17' });
out('before', errorTexts.localize(error, 'tr'));
// hide-start
const arrived = new Promise<void>((resolve) => (next = resolve));
await brokerTextNotifier(broker).catalogsChanged({ catalogs: { 'velo.rentals#errors': { BikeLockedError: { en: 'Bike {{bikeId}} is held', tr: '{{bikeId}} başka bir kiralamada' } } } });
await arrived;
await texts.loadRemote();
// hide-end
out('after', errorTexts.localize(error, 'tr'));
// hide-start
await textHub.stop();
await hub.stop();
await broker.close();
// hide-end`,
      },
    ],
    nest: 'A consumer of your own per topic in `@nestjs/microservices`, and a cache eviction per pod written by hand.',
  },
  {
    id: 'puts',
    level: 'scale',
    label: 'Sending resources over a broker',
    summary:
      "A service in the `app` mode may send its resources over a broker: `brokerTextSender('main')` of `@leyyo/i18n-broker` publishes each on the command topic `leyyo.i18n.put-resource` (named so since `@leyyo/i18n` 2.0.23 and `@leyyo/i18n-broker` 2.0.17; only Leyyo’s command topics, hub channels and hub endpoints start with `leyyo`), keyed by the entity. On NATS it is kept 7 days, as the application’s topics, its dead letters 14 (`@leyyo/broker-nats` 2.0.45), while Leyyo’s other topics keep a message a day. On the text server, `serveTextPuts('main', store)` of `@leyyo/i18n-broker/server` takes them, checks each (`textCheck.resource`) and writes it with the store’s `putResource(value, by?)` (`TextPutTarget`); a resource that breaks the model is logged and dropped, never tried again. On an optional broker (`.optional()`) that is down, `serveTextPuts` does not fail the start: it logs once and serves the puts once the broker is back; on a required one it fails with `BrokerUnavailableError`.",
    examples: [
      {
        id: 'translations-puts',
        title: 'Send helmet names that survive a restart of the text server',
        intro:
          'The text server is deployed a few times a week, and the shop saves helmets whenever it likes. So the shop sends its names on the broker instead of over HTTP: a text server that is restarting loses none of them. `BrokerMemory` stands for the broker, and the text server’s store on the other end notes what it is given (hidden).',
        kind: 'run',
        logs: false,
        code: `import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { textClient } from '@leyyo/i18n-client';
import { httpTextReader } from '@leyyo/i18n-http';
import { brokerTextSender } from '@leyyo/i18n-broker';
import { serveTextPuts } from '@leyyo/i18n-broker/server'; // hide

// hide-start
const broker = BrokerMemory.create('main').configure({}).attach();
await broker.connect();
const written: unknown[] = [];
let next: () => void = () => undefined;
const arrived = new Promise<void>((resolve) => (next = resolve));
const puts = await serveTextPuts(broker, { putResource: async (value) => (written.push(value), next(), value) }); // the text server
// hide-end
// src/main.ts of the shop: reads over HTTP, sends over the broker
textClient.configure({ mode: 'app', reader: httpTextReader('texts'), sender: brokerTextSender('main') });

// src/shop/helmets.service.ts, after the helmet is saved
await textClient.sendResource('velo.shop.Helmet', 'h-7', { name: { en: 'Kids helmet', tr: 'Çocuk kaskı' } });
// hide-start
await arrived;
out('the text server stored', written);
await puts.stop();
await broker.close();
// hide-end`,
      },
    ],
    nest: 'A message pattern and a handler of your own on both sides.',
  },
  {
    id: 'webhook',
    level: 'scale',
    principles: ['secure-by-default', 'defense-in-depth'],
    label: 'Changes over a webhook',
    summary:
      '`textWebhookApi(options)` of `@leyyo/i18n-webhook` opens the one route a text server calls (`TextChangeApi`): `POST /leyyo/i18n/changes` under the service’s context path. It sits under `/leyyo/i18n/` on purpose: every route of an operation leyyo runs is `/leyyo/{area}/...` (`/leyyo/hooks`, `/leyyo/scheduler`, `/leyyo/cqrs`, `/leyyo/i18n`), the platform’s routes, not the application’s, so they never clash with its own. The text server sends through `@leyyo/webhook` (`/webhooks/#emit`): `webhookTextNotifier({ owner, endpointIds?, catalogs?, bundles?, entities? })` of `@leyyo/i18n-webhook/notifier` is a `TextNotifier` that emits a message to the endpoints the service (`owner`) has there, every one that takes the type or only `endpointIds`, for the catalogs, bundles and resource entities it wants, and `@leyyo/webhook` keeps, signs (Standard Webhooks) and tries each message again until the service answers. A notice names what changed and carries no texts: `i18n.catalogs-changed` (`{ catalogs }`), `i18n.resources-changed` (`{ entity, keys }`, the `server` mode, at most 1,000 keys a message) and `i18n.bundle-changed` (`{ bundle }`), the types in `TEXT_CHANGE_TYPES`; a catalog wanted alone and through a bundle is named once. Names only, because `@leyyo/webhook` keeps no order and tries again, so a notice may come late or twice: the service clears what it names with `textClient.forget({ catalogs, bundles, resources })` (the local cache of the pod and the shared one; for a bundle, its list of catalogs) and reads the texts again from the server when they are next used, so a late notice never brings back older texts. It fails closed: it does not open without `secrets` (`leyyo.i18n.webhook.no-secrets`), the `whsec_` secret of the service’s endpoint at the text server (or public keys `whpk_` with `endpointId`), a list or a function read on every call. `@VerifyWebhook` of `@leyyo/webhook-receiver` (`/webhook-receivers/#verify`) checks the signature before the body is read, so a caller without it gets 401 (`WebhookHeaderAbsentError` when the headers are missing) and never a 422 that shows the shape of a notice. Then the data is checked by its type (`InvalidTextError`, 422, when it breaks the model); a type it does not know is taken (204) and ignored, so a newer server never fails it; a notice repeated with its `webhook-id` runs once (`ids`: a store of handled ids shared by the pods, the memory of the pod by default). After the clearing, `onChange` gets the `TextChangeNotice` (`kind` `catalogs`, `resources` or `bundle`, with the names). The webhook opens once per process (`leyyo.i18n.webhook.opened-twice`).',
    examples: [
      {
        id: 'translations-webhook',
        title: 'Hear about changed texts without running a broker',
        intro:
          'The rentals service of a small partner city runs without a broker, so the text server calls its webhook instead. The route checks the signature before anything else, handles a notice once even when it arrives twice, and quietly takes the types of a newer server. Under the code are five calls as they reach the service (hidden): one unsigned, one with broken data, the notice, the same notice again, and a type it does not know yet.',
        kind: 'run',
        logs: false,
        code: `import { logger } from '@leyyo/core';
import { textResolver, type TextDoc } from '@leyyo/i18n'; // hide
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing'; // hide
import { TEXT_CHANGE_TYPES, textWebhookApi } from '@leyyo/i18n-webhook';
import { HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { webhookSignature } from '@leyyo/webhook-signature'; // hide

${SERVER}

// src/texts/text-webhook.ts
const SECRET = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'; // from config: this service's endpoint secret at the text server
const TextWebhook = textWebhookApi({
  secrets: () => [SECRET],
  onChange: (notice) => logger.named('velo.rentals.Texts').info('texts changed', { ...notice }),
});

// src/main.ts
textClient.configure({ mode: 'server', reader }); // reader: httpTextReader('texts')
// hide-start
await textClient.catalogValues(['velo.rentals.BikeKind']);
const app = await testKit.app({ classes: [TextWebhook, HttpServerHost] });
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
out('POST /leyyo/i18n/changes, unsigned', await post(changed, {}));
out('signed, broken data', await post(broken, signed('msg_1', broken)));
out('signed, the notice', await post(changed, signed('msg_2', changed)));
out('the same notice again', await post(changed, signed('msg_2', changed)));
out('a type it does not know', await post(newer, signed('msg_3', newer)));
out('logged', app.logs.filter((l) => l.logger === 'velo.rentals.Texts').map((l) => \`\${l.message} \${JSON.stringify(l.fields)}\`));
await textClient.catalogValues(['velo.rentals.BikeKind']);
out('the reads that reached the server', reads);
await app.stop();
// hide-end`,
      },
    ],
    nest: 'A controller of your own with a guard for the signature over the raw body (`rawBody: true`), one for each sender; nothing stops it from parsing the body before the signature is checked, and the retries of the sender are yours to deduplicate.',
  },
  {
    id: 'one-pod',
    level: 'scale',
    label: 'A webhook reaches one pod',
    summary:
      'A webhook call lands on one pod behind the service’s load balancer. It clears the shared cache and the local cache of that pod; the other pods keep the old texts in their local cache until they expire (10 minutes for a found text, 5 for a missing one), with or without a shared cache. Every pod clears at once only through the hub: either the text server publishes on a broker in the first place, or the service relays the change on the text topics with `brokerTextNotifier` in `onChange`, with the texts read again (a notice carries only names), and the pods that listen through `textHub` (a live source, `listenBundles`, `listenResources`) apply it. The hub of the core only hears topics, so the webhook cannot publish by itself.',
    examples: [
      {
        id: 'translations-one-pod',
        title: 'Pass a webhook on to every pod',
        intro:
          'After the rentals service grew to six pods, a fixed word showed on one of them and not on the others for ten minutes: the webhook had reached only one pod. Now that pod reads the named catalogs again and publishes them on the text topics, where every pod hears them.',
        kind: 'code',
        source: 'leyyo/i18n-mono workspaces/webhook/README.md',
        result:
          'the pod that got the call clears the catalogs, reads them again and publishes them; every pod whose textHub listens to those catalogs applies them from the broker',
        code: `// src/texts/text-webhook.ts
import { brokerTextNotifier } from '@leyyo/i18n-broker/server';
import { textClient } from '@leyyo/i18n-client';
import { textWebhookApi } from '@leyyo/i18n-webhook';

const relay = brokerTextNotifier('main');
export const TextWebhook = textWebhookApi({
  secrets: () => [config.get(TextsConfig).webhookSecret],
  onChange: async (notice) => {
    // A notice carries only names: read the texts again, then tell every pod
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
    level: 'scale',
    principles: ['least-privilege'],
    label: 'The HTTP channel and its headers',
    summary:
      '`httpTextReader(ref, options?)` of `@leyyo/i18n-http` reads the routes of `TextReadApi` through an `HttpClient` of `@leyyo/http` (the client itself, or the name it was attached under, found on first use); `httpTextSender(ref, options?)` writes a resource with `PUT /leyyo/i18n/resources/{entity}/{key}`, with the service’s name as `by`. A JWT comes from the `tokenProvider` of the `HttpClient` (made per request, `Authorization: Bearer ...`); other headers from `headers` (`TextHttpOptions`), a function called per request: `textHttpAuth.apiKey(key, header?)` of `@leyyo/i18n` puts a key in `Api-Key`, read anew for each request when it is a function. `Authorization` and the correlation header are the `HttpClient`’s, `Content-Type`, `Content-Length` and `Host` the channel’s: `textHttpAuth.resolve` refuses them (`leyyo.i18n.http.reserved-header`). An answer that is not a record of texts (`null`, a string, a list; languages without `publishable`) fails with `HttpClientBodyError` (502), never a native error later in the client. The retry, the circuit and the time limit are the `HttpClient`’s.',
    examples: [
      {
        id: 'translations-http-auth',
        title: 'Rotate the API key of the text server without a restart',
        intro:
          'Security rotates the text server’s key every six months, and nobody wants to restart forty pods for it. The channel asks for the key on every request, so the new one is used from the next request on.',
        kind: 'run',
        logs: false,
        code: `// src/texts/text-server.auth.ts
import { textHttpAuth } from '@leyyo/i18n';

let secret = 'k-2026-05'; // kept fresh from the secret store
const headers = textHttpAuth.apiKey(() => secret);
out('may', await textHttpAuth.resolve(headers)); // the headers of a request today

// November: the secret store hands out the new key
secret = 'k-2026-11';
out('november', await textHttpAuth.resolve(headers)); // the headers of the next request`,
      },
      {
        id: 'translations-http',
        title: 'Wire the shop to the text server over HTTP',
        intro:
          'The whole setup of the shop’s texts, as it sits in `main.ts`: one HTTP client for the text server, the reader and the sender on it, and Redis as the shared cache. It needs a real text server, so it is shown as code.',
        kind: 'code',
        source: 'leyyo/i18n-mono workspaces/http/README.md',
        result:
          'every read is `GET /leyyo/i18n/texts/...` or `POST /leyyo/i18n/texts/.../pick` on the text server, with the JWT of the client and the API key of the channel',
        code: `// src/main.ts
import { HttpClient } from '@leyyo/http';
import { textHttpAuth } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textCacheOf } from '@leyyo/i18n-cache';
import { httpTextReader, httpTextSender } from '@leyyo/i18n-http';

// The client carries the service's JWT; the address comes from config
new HttpClient({ name: 'texts', baseUrl: config.get(TextServerConfig).url, tokenProvider: () => makeJwt() }).attach();

textClient.configure({
  mode: 'app', // the shop owns its product names
  reader: httpTextReader('texts'),
  sender: httpTextSender('texts', { headers: textHttpAuth.apiKey(() => secrets.textKey) }), // the key, read per request
  cache: textCacheOf('main'), // Redis, shared by the pods
});`,
      },
    ],
    nest: '`HttpService` of `@nestjs/axios` and an interceptor for the key; an unexpected answer fails later, inside the code that reads it.',
  },
  {
    id: 'files',
    level: 'extend',
    principles: ['single-source'],
    label: 'Catalog files: export, send, merge',
    summary:
      'Every export and import of a catalog is one file of one shape (`TextCatalogFile`, decided 2026-11-12): `{ version, name, type, data }`. `version` is the major and minor of `@leyyo/i18n` that wrote it (`textCatalogFiles.version`, `"2.0"` for every 2.0.x): the contract package stands for the server, and a file of another version is refused with `TextFileVersionError` (422). `data` is the catalog’s values; an empty text is one still to write, left for a translator. `textCatalogFiles.of(catalog)` writes one, `.read(json)` reads and checks it (empty texts left out: an exported text still to write never reaches the server), `.merge(current, incoming)` adds only the texts the current catalog lacks and never overwrites one, answering what it added. `leyyo texts export` of the CLI writes the files of a project from its sources (error classes, literals and enums, entity fields) and its `assets/i18n`; `leyyo texts send` merges them into the text server. A developer or a pipeline runs them once per release, never a service at start.',
    examples: [
      {
        id: 'translations-files',
        title: 'Ship a new error without overwriting the translators',
        intro:
          'This release adds `DockFullError`, and the export also carries the developer’s old wording of `BikeLockedError`, which a translator has long since improved on the server. The merge adds only what the server lacks, so the translator’s words stay, and the empty Turkish texts never reach the server: they are left for a translator to write.',
        kind: 'run',
        logs: false,
        code: `// scripts/merge-error-texts.ts, run by the release pipeline
import { textCatalogFiles, type TextCatalog } from '@leyyo/i18n';

// The catalog as the text server keeps it, a translator's wording included
const onServer: TextCatalog = { name: 'velo.rentals#errors', type: 'errors', values: { BikeLockedError: { en: 'Bike {{bikeId}} is locked', tr: '{{bikeId}} kilitli' } } };
// What leyyo texts export wrote from the code of this release
const exported = {
  version: textCatalogFiles.version,
  name: 'velo.rentals#errors',
  type: 'errors',
  data: {
    BikeLockedError: { en: 'Bike {{bikeId}} cannot be rented', tr: '' },
    DockFullError: { en: 'Dock {{dockId}} is full', tr: '' },
  },
};

const merged = textCatalogFiles.merge(onServer, textCatalogFiles.read(exported));
out('added', merged.added); // only the new error's English
out('file', textCatalogFiles.of(merged.catalog)); // what goes back to the server`,
      },
    ],
    nest: 'i18n extraction tools per framework; merging into the files of translators is done by hand or by a translation platform.',
  },
  {
    id: 'contract',
    level: 'extend',
    principles: ['solid-d', 'bounded-context'],
    label: 'The contract of a text server',
    summary:
      "The text server is not part of leyyo: it is a separate service, and leyyo holds only the contract it serves (`@leyyo/i18n`) and the side of the services. A text server of any namespace serves the contracts by extending them, `@Fqn('velo.texts.ReadController') @Controller() class ReadController extends TextReadApi` (`@leyyo/server` 2.0.160 or later; not from a `@Lazy()` controller): the paths stay under `/leyyo/`, and a route the class adds itself there is refused. `TextReadApi` (`/leyyo/i18n/texts`) is what the client reads: `GET /languages`, `GET /bundles?names=…` and `GET /catalogs?names=…` in every language, the same under `/{language}/…` in one, `POST /resources/{entity}/pick` (body `keys`) and `GET /resources/{entity}` (a page, `limit` and `offset`). A name that does not exist is left out; a language that is not published is read as its alias or the default, never an error; every query key but `language`, `lang`, `names`, `limit` and `offset` is a variation. `TextChangeApi` (`/leyyo`) is the webhook of a service. `TextCatalogApi` (`/leyyo/i18n/catalogs`), `TextBundleApi` (`/leyyo/i18n/bundles`) and `TextResourceApi` (`/leyyo/i18n/resources`) list, read, write and remove what a server keeps, with `by` naming who wrote it. In tests a service needs no server at all: `textReaderOf` stands for it (below).",
    examples: [
      {
        id: 'translations-contract',
        title: 'What your text server must answer',
        intro:
          'Velo’s platform team wrote its own text server, and this is what they had to get right: the exchanges `httpTextReader` and `httpTextSender` have with it. The server is a separate service, so this is the contract, not a run.',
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
    level: 'extend',
    label: 'Tests',
    summary:
      "`@leyyo/i18n-client/testing` has what a test of a service needs, and no test needs a text server. The main helper is `textReaderOf(overrides?)`: a `TextReader` with Turkish and English published, English the default, no aliases, and nothing found except what the overrides answer (`bundles`, `catalogs`, `catalogTexts`, `languages`, ...); a test configures the client with it, `textClient.configure({ mode: 'server', reader: textReaderOf({ catalogs: ... }) })`, where a service passes `httpTextReader`. Every example of this page runs on it. `clientTextNotifier()` is a `TextNotifier` that applies a server’s changes to `textClient` of the same process. `textClient.$testReset()` and `locales.$testReset()` forget the setup, the caches and the listeners; `testResets.$testRun()` of `@leyyo/core` runs every reset of the process, the webhook’s included, so each test configures its own. `textResolver.plain(doc, language, fallback?)` of `@leyyo/i18n` turns texts in every language into one language as a server does (the language, its base, the fallback), for a reader of a test.",
    examples: [
      {
        id: 'translations-testing',
        title: 'Test the bike form’s labels without a text server',
        intro:
          'The bike form’s tests used to need the staging text server, and failed whenever it was down. Now a small helper gives each test its own stand-in with the labels it needs, and the reset between tests means a test that forgets to call it fails at once instead of quietly reading the last test’s texts.',
        kind: 'run',
        logs: false,
        code: `// test/support/bike-texts.ts
import { DeveloperError, testResets } from '@leyyo/core';
import { textResolver } from '@leyyo/i18n';
import { textClient } from '@leyyo/i18n-client';
import { textReaderOf } from '@leyyo/i18n-client/testing';

const labels = { frame: { en: 'Frame size', tr: 'Kadro boyu' }, brake: { en: 'Brake' } };

function useBikeTexts(): void {
  textClient.configure({
    mode: 'server',
    // in one language as a server gives it: the language, its base, then English
    reader: textReaderOf({ catalogTexts: async (names, language) => ({ 'velo.rentals.Bike#properties': textResolver.plain(labels, language, 'en') }) }),
  });
}

// test/bike-form.test.ts: the Turkish form
useBikeTexts();
const turkish = await textClient.catalogPlain(['velo.rentals.Bike#properties'], 'tr');
out('turkish', turkish); // brake has no Turkish yet: English

// test/setup.ts, after every test
await testResets.$testRun();

// test/bike-list.test.ts forgot useBikeTexts()
try {
  await textClient.catalogPlain(['velo.rentals.Bike#properties'], 'tr');
} catch (e) {
  out('e.code', (e as DeveloperError).code);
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
