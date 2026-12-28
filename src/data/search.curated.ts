/**
 * The search page (`/search/`), in four parts: an engine, its indexes and documents, the
 * filters of the list endpoints, a request that comes from a user; facets and highlights, how an
 * engine reads text, nested fields, writes in bulk, records for leases, the errors, engines by
 * name, the drivers and migrations, health and hooks; a driver of your own. The examples run on
 * `SearchMemory` of `@leyyo/search` and on the MiniSearch driver, both in the process (nothing to
 * install). Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate search` (`commands/examples.cjs`); its outputs go into
 * `search.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each. The test kit and the stand-in drivers are hidden lines (`// hide`); edge cases and
 * misuse errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SEARCH_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'An engine, an index and its documents',
    summary:
      "An engine is set up once in `main.ts` with its driver: `SearchElastic.configure(SEARCH_ELASTIC_CONFIG).attach()` reads `SEARCH_ELASTIC_*` at the start; `SearchHost` checks its config at the start, opens it on its first call (or at the start with `eager: true`, `SEARCH_ELASTIC_EAGER`, `SEARCH_EAGER`, which wins; the memory engine opens at the start unless `eager: false`) and closes it when it stops. Until then no library is loaded, the in-process engines (FlexSearch, Fuse.js, Orama, MiniSearch) included, and readiness answers `UP` with `connection: 'idle'`, so a wrong secret or an engine that is down shows on that first call; `.native` before it throws `leyyo.search.not-open`. The client itself is at the driver’s `/sdk` entry (`import { elasticsearch } from '@leyyo/search-elastic/sdk'`), no longer at its main entry. An index has typed fields, `text` (searched by the query), `keyword`, `number`, `boolean` and `date`, arrays of them too; `ensureIndex` declares it and makes it, or adds new fields to it. Documents are written with `upsert` (an `id` and the fields), read back by id with `get` (an id that is not there is left out of the answer), removed with `delete`, counted with `count`, and found with `search`: a document matches when it has every word of the query, the last one also as a prefix, so `trail bl` finds what a user is still typing. Writes are visible to searches when `upsert` returns. Why a search engine apart from the document store and not a feature of it: the store keeps the records and answers by id, the engine keeps words and answers “which ids match”; leyyo/entity-mono asks the index for the ids and then the store for the records (search-mono’s design, section 1), so an engine can be swapped or rebuilt from the store without touching the data. Vectors have their own area too, since similarity by distance is a third kind of question.",
    examples: [
      {
        id: 'search-connect',
        title: 'The search box finds “Trail Blazer” while the rider is still typing',
        intro:
          'Riders complained that the search box found nothing until they had typed a whole word. Now the last word counts as a prefix, so `trail bl` already finds the Trail Blazer. When a bike leaves the fleet it leaves the index too. The memory engine of `@leyyo/search` stands for Elasticsearch here; the same code runs on every driver.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: in production SearchElastic.configure(SEARCH_ELASTIC_CONFIG), reading SEARCH_ELASTIC_*
function main(): void {
  SearchMemory.configure({});
}
const app = await testKit.app({ classes: [SearchHost], setup: main }); // hide

// src/catalog/bike-index.ts: the index and its typed fields, declared at the start
const catalog = searches.get();
await catalog.ensureIndex('bikes', {
  fields: { model: 'text', shop: 'keyword', hourlyEur: 'number', isElectric: 'boolean', tags: { type: 'keyword', isArray: true } },
});
await catalog.upsert('bikes', [
  { id: 'b-17', model: 'Trail Blazer 29', shop: 'kadikoy', hourlyEur: 9, isElectric: false, tags: ['mtb'] },
  { id: 'b-21', model: 'City Glide', shop: 'moda', hourlyEur: 6, isElectric: false, tags: ['city'] },
  { id: 'b-30', model: 'Volt Trail', shop: 'moda', hourlyEur: 14, isElectric: true, tags: ['mtb', 'e-bike'] },
]);

// src/catalog/search-box.controller.ts: every word must match, the last one as a prefix
const typing = await catalog.search('bikes', { query: 'trail bl' });
out('trail bl', typing.items.map((i) => i.id));

// src/fleet/retire-bike.listener.ts: b-21 is sold
await catalog.delete('bikes', ['b-21']);
const left = await catalog.get('bikes', ['b-21', 'b-17']); // an id that is not there is left out
out('left', left.map((i) => i.id));
await app.stop(); // hide`,
      },
    ],
    nest: 'No search module: `@elastic/elasticsearch` or another client as a provider, its own query language and its own index mapping; moving from Elasticsearch to Meilisearch rewrites every query.',
  },
  {
    id: 'filters',
    level: 'build',
    label: 'Filters, sorts and pages, as the list endpoints send them',
    summary:
      "Beside the query a search takes the filters, sorts and pages of the list endpoints of the platform (`pag`): `where` with conditions joined by AND and groups joined by OR (`{ or: [...] }`), five levels deep; the operators of the field’s type (`eq`, `in`, `between`, `gt`, `includes`, `intersects`, `null`, and on a keyword `starts`, `contains`, `matches` with `*` and `?`); `orderBy`; `limit` and `offset`. The result is `{ items, limit, offset, total }`, the shape a list page reads. A group may hold any conditions: shops whose name `starts` with `b` or with `k` is `{ or: [{ name: 'shop', op: 'starts', values: ['b'] }, { name: 'shop', op: 'starts', values: ['k'] }] }`. Without a sort a search with a query gives the best matches first, one without a query is sorted by `id`. Why the shape of the list endpoints: a list page sends its `FilterRequest` and it goes to the engine as it is, with no mapping to write per page (search-mono’s design, decision 2).",
    examples: [
      {
        id: 'search-filters',
        title: 'Mountain bikes that are electric or cheap, two per page',
        intro:
          'The mountain bike page has two quick filters, “electric” and “under 10 €”, and a rider may tick both: either one will do. That is an OR group inside the AND of the page, sorted by price and cut into pages of two.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches, type SearchRequest } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
const catalog = searches.get(); // hide
await catalog.ensureIndex('bikes', { fields: { model: 'text', hourlyEur: 'number', isElectric: 'boolean', tags: { type: 'keyword', isArray: true } } }); // hide
// hide-start
await catalog.upsert('bikes', [
  { id: 'b-1', model: 'Trail Blazer', hourlyEur: 9, isElectric: false, tags: ['mtb'] },
  { id: 'b-2', model: 'Rock Hopper', hourlyEur: 12, isElectric: false, tags: ['mtb'] },
  { id: 'b-3', model: 'Volt Trail', hourlyEur: 14, isElectric: true, tags: ['mtb', 'e-bike'] },
  { id: 'b-4', model: 'Volt Ridge', hourlyEur: 16, isElectric: true, tags: ['mtb', 'e-bike'] },
  { id: 'b-5', model: 'City Glide', hourlyEur: 6, isElectric: false, tags: ['city'] },
]);
// hide-end
// src/catalog/mtb-page.controller.ts: what the page sends, as a list endpoint receives it
const request: SearchRequest = {
  where: [
    { name: 'tags', op: 'includes', values: ['mtb'] },
    { or: [{ name: 'isElectric', op: 'eq', values: [true] }, { name: 'hourlyEur', op: 'lt', values: [10] }] },
  ],
  orderBy: [{ name: 'hourlyEur', direction: 'asc' }],
  limit: 2,
};
const first = await searches.get().search('bikes', request);
out('first page', first.items.map((i) => i.id));
out('total', first.total);

const second = await searches.get().search('bikes', { ...request, offset: 2 }); // "next page"
out('second page', second.items.map((i) => i.id));
await app.stop(); // hide`,
      },
    ],
    nest: 'The filters of a list page are mapped by hand to the bool queries of Elasticsearch, the filter strings of Meilisearch or the `tsquery` of PostgreSQL, one engine at a time.',
  },
  {
    id: 'user-request',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'A request that comes from a user',
    summary:
      'The filters of a list page are chosen by a user, so the base checks every condition, sort and facet against the fields of the index before the engine sees it: an undeclared field, an operator of another type or wrong values is `SearchRequestError` (422) with the `reason`, never a developer error and never a query the engine runs blindly: `starts` on the number `hourlyEur` answers `starts does not fit the number field hourlyEur`, a sort on the text `model` `model is not a declared keyword, number or date field to sort by`. A `matches` pattern is never a regular expression (`/^(a+)+$/` is `SearchRegexRefusedError`, 422) and has at most 100 characters (`SearchPatternLengthError`); a value is escaped for the engine. A `limit` or `offset` out of range (`limit` 1 to 250, `offset + limit` at most 1000) is corrected to the nearest allowed value, and the result says which it used: `limit: 5000, offset: -3` runs as 250 and 0. A query with no letter or digit finds nothing without asking the engine. Why a 422 and not a developer error: the filter came from a user, so a wrong one is the user’s mistake to be told, while a wrong document (next sections) is the code’s.',
    examples: [
      {
        id: 'search-user-request',
        title: 'Someone fiddles with the list URL',
        intro:
          'A curious user changed the address of the bike list to filter on `ownerEmail` and to ask for 5000 bikes from offset -3. The filter on a field the index does not have is a 422, never a query the engine runs blindly; the page size is corrected, and the answer says which values it used.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, SearchRequestError, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
await searches.get().ensureIndex('bikes', { fields: { model: 'text', shop: 'keyword', hourlyEur: 'number' } }); // hide
await searches.get().upsert('bikes', [{ id: 'b-1', model: 'Trail Blazer' }]); // hide
// src/catalog/bike-list.controller.ts
const catalog = searches.get();
try {
  await catalog.search('bikes', { where: [{ name: 'ownerEmail', op: 'eq', values: ['a@b.c'] }] });
} catch (e) {
  if (e instanceof SearchRequestError) out('422', e.message); // the field is not in the index
}

const page = await catalog.search('bikes', { limit: 5000, offset: -3 });
out('limit', page.limit);
out('offset', page.offset);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each list endpoint checks the fields and operators a user sends by hand, or passes them to the engine and hopes; a regular expression of a user reaches Elasticsearch as it is.',
  },
  {
    id: 'facets',
    level: 'scale',
    label: 'Facets and highlights',
    summary:
      "`facets: ['shop', 'tags']` counts the values of keyword and boolean fields (arrays too, each value once per document) over every match, the 100 most frequent: the counts a filter panel shows next to each choice. `highlight: {}` marks the words of the query in the text fields of the page, per id and field; `pre` and `post` set the marks (`<em>` by default), `snippetWords` cuts a long field around its first match. The marking is done by the base, the same on every engine, and the text is HTML-escaped before it is marked, so a product name with a `<script>` in it is shown, never run.",
    examples: [
      {
        id: 'search-facets',
        title: 'The filter panel counts, and “trail” in bold',
        intro:
          'The design of the new catalog page shows, beside each filter, how many bikes it would leave, and the matched word in bold in each result. One search answers both. A note with `<b>` in it, typed by a shop manager, is escaped before it is marked, so it shows as text and runs nothing.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
await searches.get().ensureIndex('bikes', { fields: { model: 'text', note: 'text', shop: 'keyword', tags: { type: 'keyword', isArray: true } } }); // hide
// hide-start
await searches.get().upsert('bikes', [
  { id: 'b-1', model: 'Trail Blazer', note: 'A light frame for the forest trail above the coast road', shop: 'kadikoy', tags: ['mtb'] },
  { id: 'b-2', model: 'Volt Trail', note: 'Electric, for long trails <b>and</b> hills', shop: 'moda', tags: ['mtb', 'e-bike'] },
  { id: 'b-3', model: 'Trail Kid', note: 'Small wheels', shop: 'moda', tags: ['kids', 'mtb'] },
  { id: 'b-4', model: 'City Glide', note: 'Flat streets', shop: 'moda', tags: ['city'] },
]);
// hide-end
// src/catalog/catalog-page.controller.ts
const result = await searches.get().search('bikes', {
  query: 'trail',
  facets: ['shop', 'tags'], // the counts beside each filter, over every match
  highlight: { snippetWords: 8 }, // <em> around the matched words, a long note cut around them
});
out('facets', result.facets);
out('highlights', result.highlights);
await app.stop(); // hide`,
      },
    ],
    nest: 'Aggregations and highlights in the language of each engine; the marked text comes back as the engine made it, escaped or not.',
  },
  {
    id: 'text',
    level: 'scale',
    label: 'How an engine reads text: typos, synonyms, weights, languages',
    summary:
      "An index spec may say how its text is read, on the engines that can: `language` (`en`, `tr`, `de`, ...) for stems and stop words, for the index or per field; `weight` of a text field, 1 to 10, so a match in the model counts more than one in the note; `synonyms` (`[['bike', 'bicycle']]`); `typos`, whether a word also finds words a letter or two away. An engine that cannot do one refuses the spec with `leyyo.search.unsupported-setting` instead of ignoring it, so a setting never silently does nothing. The memory engine matches words as they are, folded, and refuses such a spec (`The memory engine plain has no weights of text fields (model)`), so on it `blazr` and `bike` find nothing; MiniSearch, in the process too, takes typos, synonyms and weights. A prefix is folded the same way: `İzm` finds İzmir. Folding a word (`searchMatcher.fold`, used by the memory engine, its highlights and the synonym groups) composes it, lowercases it and turns the Turkish `İ` into `i`, so `İzmir`, `IZMIR` and `izmir` are one word; `searchMatcher.words` splits a text into runs of letters and digits that keep their combining marks (`café`). The dotless `ı` stays a letter of its own (`ısparta` is not `isparta`), and `I` lowercases to `i` whatever the language, since a Turkish-only rule would need the language of every field. The engines that analyze text themselves keep their own analyzers. Why refuse instead of ignoring: a synonym list that one engine silently drops makes a search that works in staging and not in production; an error at the first call is found on the first day.",
    examples: [
      {
        id: 'search-text',
        title: 'The help pages forgive a typo',
        intro:
          'The help pages of the app are searched in the process with MiniSearch. Riders type “blazr” and “bike” when the page says “Blazer” and “bicycle”, so the index allows typos, knows one synonym, and counts a match in the model five times a match in the note.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, searches } from '@leyyo/search';
import { SearchMinisearch } from '@leyyo/search-minisearch';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  SearchMinisearch.configure({}); // in the process: empty after every start, opened on its first call
}
const app = await testKit.app({ classes: [SearchHost], setup: main }); // hide

// src/help/help-index.ts
const help = searches.get();
await help.ensureIndex('bikes', {
  fields: { model: { type: 'text', weight: 5 }, note: 'text' },
  synonyms: [['bike', 'bicycle']],
  typos: true, // a word a letter or two away matches too
});
await help.upsert('bikes', [
  { id: 'b-1', model: 'Trail Blazer', note: 'a mountain bicycle' },
  { id: 'b-2', model: 'City Glide', note: 'trail of the old tram' },
]);

// src/help/help-search.controller.ts
const typo = await help.search('bikes', { query: 'blazr' });
out('blazr', typo.items.map((i) => i.id));
const synonym = await help.search('bikes', { query: 'bike' });
out('bike', synonym.items.map((i) => i.id));
await app.stop(); // hide`,
      },
      {
        id: 'search-fold',
        title: 'İzmir, IZMIR or izmir: one city',
        intro:
          'A rider in Izmir typed the city in capitals on a phone without Turkish letters and found no shop. Words are folded now, so `IZMIR` finds İzmir; Isparta typed with a dotless `ı` by mistake stays another word, because `ı` is a letter of its own.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searchMatcher, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
await searches.get().ensureIndex('shops', { fields: { city: 'text' } }); // hide
await searches.get().upsert('shops', [{ id: 's-1', city: 'İzmir' }, { id: 's-2', city: 'Isparta' }, { id: 's-3', city: 'ısparta' }]); // hide
// src/shops/shop-search.controller.ts
const shops = searches.get();
const capitals = await shops.search('shops', { query: 'IZMIR', highlight: {} });
out('IZMIR', capitals.items.map((i) => i.id));
out('highlights', capitals.highlights);

const dotless = await shops.search('shops', { query: 'ısparta' });
out('ısparta', dotless.items.map((i) => i.id));

// How a text is cut into words: runs of letters and digits, combining marks kept
out('words', searchMatcher.words('İZMİR, Isparta ısparta café'));
await app.stop(); // hide`,
      },
    ],
    nest: 'Analyzers, synonyms and boosts in the settings of each engine, each with its own names; a setting an engine lacks is ignored without a word.',
  },
  {
    id: 'nested',
    level: 'scale',
    label: 'Nested fields and arrays',
    summary:
      "A field of a nested object is declared with dots, `'address.city': 'keyword'`, and the documents hold the object as it is; conditions, sorts, facets and highlights name it with dots too. Up to four levels, no arrays of objects. A driver receives the documents flat (`address__city`), so the engines that have no nested objects (Typesense, Redis, PostgreSQL columns) index them all the same. Arrays of a type (`tags`) take `includes` (all of the values), `intersects` (at least one) and `not-intersects`. Why flatten for the driver: Typesense, Redis and PostgreSQL columns have no nested objects, so the base flattens once and every engine indexes the same document; the application never sees the flat names.",
    examples: [
      {
        id: 'search-nested',
        title: 'Shops in Istanbul, and what they rent',
        intro:
          'The shop finder filters by city and orders by district, and a rider who wants a mountain bike or an e-bike sees every shop that rents either. The shop documents keep their address as an object; the search names its fields with dots.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
// src/shops/shop-index.ts
const catalog = searches.get();
await catalog.ensureIndex('shops', {
  fields: { name: 'text', 'address.city': 'keyword', 'address.district': 'keyword', rents: { type: 'keyword', isArray: true } },
});
await catalog.upsert('shops', [
  { id: 's-1', name: 'Velo Kadikoy', address: { city: 'istanbul', district: 'kadikoy' }, rents: ['mtb', 'city'] },
  { id: 's-2', name: 'Velo Alsancak', address: { city: 'izmir', district: 'alsancak' }, rents: ['city', 'e-bike'] },
  { id: 's-3', name: 'Velo Moda', address: { city: 'istanbul', district: 'moda' }, rents: ['e-bike'] },
]);

// src/shops/shop-finder.controller.ts
const istanbul = await catalog.search('shops', {
  where: [{ name: 'address.city', op: 'eq', values: ['istanbul'] }],
  orderBy: [{ name: 'address.district', direction: 'asc' }],
});
out('istanbul', istanbul.items.map((i) => i.name));

const either = await catalog.search('shops', { where: [{ name: 'rents', op: 'intersects', values: ['mtb', 'e-bike'] }] }); // at least one
out('mtb or e-bike', either.items.map((i) => i.id));

const both = await catalog.search('shops', { where: [{ name: 'rents', op: 'includes', values: ['city', 'e-bike'] }] }); // all of them
out('city and e-bike', both.items.map((i) => i.id));
await app.stop(); // hide`,
      },
    ],
    nest: 'Nested mappings of Elasticsearch, flattened fields by hand for the engines that have none.',
  },
  {
    id: 'writes',
    level: 'scale',
    label: 'Writes in bulk, and documents checked',
    summary:
      'A large write goes in requests of `batchSize` documents (500 by default, up to 10 000), one after another. A bulk load that need not read its writes at once passes `{ isWaiting: false }`: Elasticsearch and OpenSearch skip the refresh, Meilisearch and Algolia their task, Solr commits within a second. Every document is checked against the fields before anything is sent: an id is 1 to 200 letters, digits, `-` or `_`, given once per call; a value of the wrong type is refused (`Invalid document: hourlyEur is a number value`). These are developer errors, not 4xx answers: documents come from the code, while a search request may come from a user. An index used without `ensureIndex` or `define` in the process is a developer error, since its fields are unknown.',
    examples: [
      {
        id: 'search-writes',
        title: 'The nightly reload of two thousand bikes',
        intro:
          'Every night the fleet is loaded again from the rentals database. Nobody searches at three in the morning, so the job does not wait for each batch to become searchable, and sends a thousand bikes per request instead of five hundred.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
await searches.get().ensureIndex('bikes', { fields: { model: 'text', hourlyEur: 'number' } }); // hide
// src/catalog/nightly-reload.job.ts
const fleet = Array.from({ length: 2000 }, (_, index) => ({ id: \`b-\${index}\`, model: \`Model \${index % 40}\`, hourlyEur: 5 + (index % 12) }));
await searches.get().upsert('bikes', fleet, { batchSize: 1000, isWaiting: false }); // no refresh per batch
out('count', await searches.get().count('bikes'));
await app.stop(); // hide`,
      },
    ],
    nest: 'The bulk API of each engine, its batches and its refresh written by hand; a wrong document is found when the engine refuses it, halfway through a load.',
  },
  {
    id: 'records',
    principles: ['single-source'],
    level: 'scale',
    label: 'Records: leases and locks in the engine',
    summary:
      'A record is a small keyed text the driver keeps beside the indexes, for leases and locks across pods: a reindex that only one pod may run, the history of migrations. `setRecordIf(key, expected, next)` writes only while the record holds `expected` (`undefined`: while it is missing), atomically, in each engine’s own way (a version, a CAS, a duplicate key, one script; the in-process engines keep them in the connection’s memory); a write that lost to another answers `false`. A record call is a call on the engine like any other, in-process engines too: an engine left idle opens on its first record call, an optional engine that is down fails it at once with `SearchUnavailableError`, and it is measured (`get-record`, `set-record`), so the lease or the history of a migration or a seed run is the engine’s first use. Meilisearch, Typesense, Algolia, Azure AI Search and Manticore have no conditional write: `hasRecords` is `false` there and the records are refused, never faked. Why refuse instead of faking a lock on those engines: a lease without a conditional write is two pods that both think they won.',
    examples: [
      {
        id: 'search-records',
        title: 'Two pods want to rebuild the index',
        intro:
          'A deploy started two pods at once and both began to drop and fill the bikes index; for a minute the search box found nothing. Now the rebuild takes a lease kept beside the indexes: pod A gets it, pod B is told no, and gets it once A gives it back.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
// src/catalog/reindex.job.ts
const lease = 'lease:reindex-bikes';

async function tryReindex(pod: string, at: string): Promise<boolean> {
  // Written only while nobody holds the lease, atomically in the engine's own way
  return searches.get().setRecordIf(lease, undefined, \`\${pod}|\${at}\`);
}

const [podA, podB] = await Promise.all([tryReindex('pod-a', '2026-11-22T10:05:00Z'), tryReindex('pod-b', '2026-11-22T10:05:00Z')]);
out('pod-a', podA);
out('pod-b', podB);
out('holder', await searches.get().getRecord(lease));

const released = await searches.get().setRecordIf(lease, 'pod-a|2026-11-22T10:05:00Z', undefined); // pod A is done
out('released', released);
out('pod-b again', await tryReindex('pod-b', '2026-11-22T10:10:00Z'));
await app.stop(); // hide`,
      },
    ],
    nest: 'A lock in another store (Redis, the database) or none: two pods that reindex at once each drop and fill the index.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of an engine, and an engine it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes: an engine that cannot be reached is `SearchUnavailableError` (503) and marks the connection down; a call that ran out of its time `SearchTimeoutError` (504); a rate limit `SearchQuotaError` (429); refused credentials `SearchAuthenticationError`; a call the engine could not run `SearchQueryError`; anything else `SearchEngineError`. A group or an operator an engine cannot run (text operators on Typesense, groups on Algolia) is refused with `leyyo.search.unsupported-filter`, and `filterOps` and `hasFilterGroups` say ahead what it runs. `filterOps` (17 operators on the memory engine), `hasFilterGroups` and `hasFacets` tell a list page what it may offer. `.optional()` lets the service start without the engine: a list page then answers 503 for its search while the rest of the service works. `SearchMeili.named('products').configure(SEARCH_MEILI_CONFIG).optional()` is logged once when it is down as it opens (at the start when eager, else at its first call), probed in the background, its calls fail at once with `SearchUnavailableError` until it is back, and its health check says `required: false`. Its migrations and seeds (`@leyyo/search-migrate`) do not stop the start either: they are skipped with a warning and run when the engine is back (`Connection.onRestore` of the core), the migrations first, tried again with backoff until they succeed, and the health check is `DOWN` meanwhile; a required engine that is down still stops the start. A driver built on another connection speaks the area’s errors too: `connect` of `@leyyo/search-redis` against a server that is away fails with `SearchUnavailableError`, never with the error of the cache connection below it or of the library, so one `catch` covers every driver.",
    examples: [
      {
        id: 'search-errors',
        title: 'Elasticsearch is down; the bike list still answers',
        intro:
          'Elasticsearch went down during a cluster upgrade. The search box answered a quick 503 and the app showed “search is resting, browse by shop”; renting went on. A hidden line closes the connection to stand for the lost one.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, SearchUnavailableError, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
await searches.get().ensureIndex('bikes', { fields: { model: 'text' } }); // hide
await searches.get().close(); // hide
// src/catalog/search-box.controller.ts
try {
  await searches.get().search('bikes', { query: 'trail' });
} catch (e) {
  if (e instanceof SearchUnavailableError) out('503', e.message); // at once, no network timeout
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client throws its own errors (`ResponseError` of Elasticsearch, `MeiliSearchApiError`), mapped by hand; an operator the engine lacks fails at the engine or is dropped.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'scale',
    label: 'Engines by name, injected',
    summary:
      "A service may hold several engines: the product catalog on Elasticsearch, the help pages on MiniSearch in the process. `SearchElastic.named('catalog').configure(SEARCH_ELASTIC_CONFIG)` reads `SEARCH_ELASTIC_CATALOG_*`; `@InjectSearch('catalog')` gives a service the engine of a name, and `@InjectSearch(SearchElastic, 'catalog')` typed by its class, so `native` is the library’s client for what only that engine has (an alias switch, a custom analyzer). The health check lists the classes that inject it.",
    examples: [
      {
        id: 'search-inject',
        title: 'Bikes under a budget, as a service',
        intro:
          'The “trail bikes under 10 €” box on the home page is a service with the `catalog` engine injected. It declares its index when it loads and searches in one line; in production `catalog` is Elasticsearch, on this page the memory engine.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSearch, SearchHost, SearchMemory, type SearchBase } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide

// src/catalog/bike-search.service.ts
@Injectable()
class BikeSearch {
  @InjectSearch('catalog')
  accessor catalog!: SearchBase; // SearchElastic.named('catalog') in production

  async load(): Promise<void> {
    await this.catalog.ensureIndex('bikes', { fields: { model: 'text', hourlyEur: 'number' } });
    await this.catalog.upsert('bikes', [{ id: 'b-17', model: 'Trail Blazer', hourlyEur: 9 }, { id: 'b-30', model: 'Volt Trail', hourlyEur: 14 }]);
  }

  async find(query: string, maxEur: number) {
    return this.catalog.search('bikes', { query, where: [{ name: 'hourlyEur', op: 'lte', values: [maxEur] }] });
  }
}

// src/main.ts
function main(): void {
  SearchMemory.create('catalog').configure({});
}
// hide-start
const app = await testKit.app({ classes: [SearchHost, BikeSearch], setup: main });
const bikeSearch = app.get(BikeSearch);
await bikeSearch.load();
// hide-end

// src/home/budget-box.controller.ts
const cheap = await bikeSearch.find('trail', 10);
out('bikes', cheap.items);
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; nothing tells which classes use it.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The drivers, and indexes changed by migrations',
    summary:
      "The engines that run as servers (Elasticsearch, OpenSearch, Solr, Meilisearch, Typesense, Manticore), the full-text search of a database the service already has (PostgreSQL, MongoDB Atlas Search, Couchbase Search, the Redis Query Engine), the cloud services (Algolia, Azure AI Search) and the libraries in the process (FlexSearch, Fuse.js, MiniSearch, Orama). A driver on a database shares a connection the service attached already when its parameters match (`sharedWith` in its hook), so one PostgreSQL pool serves the SQL and the search. `ensureIndex` at the start keeps making what a process declares; what must happen once (a reindex into a new index and the switch of an alias) is a step of `@leyyo/search-migrate`, run under a lease record, or from a task on an engine without records. A run whose history write loses its compare-and-set (another runner wrote the history since it was read, so the lease no longer guards it) stops with `MigrateLeaseLostError` since `@leyyo/search-migrate` 2.0.6; the step it just ran stays unrecorded and runs again next time, so steps are written to run again. The drivers on a database the application may use for its own data (MongoDB, Couchbase, PostgreSQL) name every collection or table they make after the index behind a sealed prefix, `search_` by default (`prefix` of the options, `SEARCH_MONGO_PREFIX`, `SEARCH_COUCHBASE_PREFIX`, `SEARCH_POSTGRES_PREFIX`; an empty prefix for none), so the index `products` is `search_products` and never takes the name of a collection of the application; a driver of your own does the same with `prefixedName` of `SearchBase`. They never take a collection or a table they did not make for an index, nor drop it: PostgreSQL looks for the comment of its table, MongoDB for its search index `search` (and makes an index only of an empty collection), Couchbase for its `leyyo_words` analyzer and the type mapping of the collection. Their records store is prefixed too (`search_leyyo_search_records`). A prefix that is not lowercase snake_case of up to 30 characters is `leyyo.search.invalid-prefix`, and a name the prefix makes longer than PostgreSQL’s 63 characters `leyyo.search.long-index-name`. Coming from a version before the prefix (`@leyyo/search` 2.0.20), the indexes and the records are found under their new names, empty: reindex, or set an empty `prefix` to keep the old names. Why a sealed prefix: an index named `products` on the database the service already uses would otherwise take, or drop, the service’s own `products` table. On the Redis Query Engine, Redis scans the keys for a new index in the background, and a search during that scan can miss a document; so `ensureIndex` returns only when the scan is over. The time grows with the number of keys of the whole database, not of the index, and it is a part of the call’s `timeoutMs`: `SearchTimeoutError` with `reason: 'not-ready'` when that ends first (the index exists then and the scan goes on).",
    examples: [
      {
        id: 'search-drivers',
        title: 'Four engines, a prefix, and a reindex done once',
        intro:
          'The catalog runs on Elasticsearch, the products of the shop on Meilisearch, the order search on the PostgreSQL the orders service already has, and the help pages in the process. The orders database has a `products` table of its own, so the index of that name becomes `search_products`. Adding tags to bikes needed a new index and a copy: a migration, done once.',
        kind: 'code',
        code: `// src/main.ts
import { SEARCH_ELASTIC_CONFIG, SearchElastic } from '@leyyo/search-elastic';
import { SEARCH_MEILI_CONFIG, SearchMeili } from '@leyyo/search-meili';
import { SearchMinisearch } from '@leyyo/search-minisearch';
import { SEARCH_POSTGRES_CONFIG, SearchPostgres } from '@leyyo/search-postgres';

SearchElastic.named('catalog').configure(SEARCH_ELASTIC_CONFIG); // SEARCH_ELASTIC_CATALOG_NODES, _API_KEY
SearchMeili.named('products').configure(SEARCH_MEILI_CONFIG);
// Shares the SQL pool of the same database; SEARCH_POSTGRES_ORDERS_PREFIX unset: search_
SearchPostgres.named('orders').configure(SEARCH_POSTGRES_CONFIG);
SearchMinisearch.named('help').configure({}); // in the process, opened on its first call

// src/orders/order-index.ts
import { searches } from '@leyyo/search';

await searches.get('orders').ensureIndex('products', { fields: { name: 'text' } }); // the table search_products
// SEARCH_POSTGRES_ORDERS_PREFIX=Search-  -> leyyo.search.invalid-prefix at the first call
// SEARCH_POSTGRES_ORDERS_PREFIX=''       -> the table products, as before 2.0.20

// src/migrations/0002-bikes-with-tags.ts: run by leyyo run search.migrate, or at start
import { searchMigrations } from '@leyyo/search-migrate';

searchMigrations.define({
  connection: 'catalog',
  version: 2,
  name: 'bikes-with-tags',
  up: async (catalog) => {
    await catalog.ensureIndex('bikes_v2', { fields: { model: 'text', tags: { type: 'keyword', isArray: true } } });
    // copy bikes_v1 into bikes_v2, then switch the alias through catalog.native
  },
});`,
      },
    ],
    nest: 'One client per engine, its configuration read by hand; migrations of an index written as scripts of their own.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      '`connectionScope` of the options (`SearchConnectionScope`, a literal whose values `SearchConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when an engine is eager, else on its first call) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `engine.connectionScope` tells the scope, once the config is loaded for an engine that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (the in-process ones (FlexSearch, Fuse.js, Orama, MiniSearch) and `SearchMemory` included); `request` on one is the developer error `leyyo.search.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when it opens: a `process` engine is still left for its first call unless it is eager. An engine of the `request` scope never opens at start, also on a driver that opens at start by default: `eager: true` in its options, or `SEARCH_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.search.eager-request`, at `.attach()` for options in code or at start for a config, and `SEARCH_EAGER=true` fails the start with it too while such an engine is attached.',
    examples: [
      {
        id: 'search-connection-scope',
        title: 'The catalog engine with one client per request, refused',
        intro:
          'The bike catalog search is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it instead of sharing a socket the runtime forbids.',
        source: 'search-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { SearchConnectionScopeItems, SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', SearchConnectionScopeItems);
const app = await testKit.app({ classes: [SearchHost], setup: () => { SearchMemory.configure({}); } }); // hide
out('connectionScope', searches.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => SearchMemory.create('edge').configure({ connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'An Elasticsearch client made by its module lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`SearchHost` gives every engine a non-critical health check, `search-<name>` (`UP` with `connection: 'idle'` before it opens, without opening it), and `searchMetrics` counts its operations: `search_operations_total` (`connection`, `op`, `result`) and `search_operation_duration_seconds`, with `op` one of `ensure-index`, `has-index`, `drop-index`, `upsert`, `get`, `delete`, `count`, `search`, `get-record`, `set-record` or `ping`. Index names, ids and the text of a query are never labels, so a user’s search never becomes a metric. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`searches.hook(...)`) is told when an engine opens and closes, with how it was configured; a secret field goes out as an HMAC digest.",
    examples: [
      {
        id: 'search-operations',
        title: 'What the platform hears when the engines connect',
        intro:
          'The platform team keeps a list of which service uses which search engine, with which settings. A hook in `main.ts` hears both engines open, and close at the end: the memory engine, which stands for the main one, at the start (it is eager by default), MiniSearch at its first call; here it prints what it hears.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { SearchMinisearch } from '@leyyo/search-minisearch';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  searches.hook({
    opened: (e) => {
      out('opened', { area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields });
    },
    closed: (e) => {
      out('closed', e.name);
    },
  });
  SearchMinisearch.named('help').configure({ fuzzy: 0.2 });
  SearchMemory.configure({});
}
const app = await testKit.app({ classes: [SearchHost], setup: main }); // hide
// MiniSearch is not eager, so its first call opens it
await searches.get('help').ping();
await app.stop(); // hide`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each engine; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'An engine the platform has no driver for gets one by extending `SearchBase`, with a setup of `SearchSetup`: the driver opens and closes its client (`open`, `shut`), checks it (`check`), makes, changes and removes indexes from their shape (`makeIndex`, `updateIndex`, `removeIndex`), writes, reads, deletes and counts documents, runs a search and maps its library’s errors (`errorClassOf`). It says what it runs (`filterOps`, `hasFilterGroups`, `hasFacets`, `languages`, ...), and the base refuses the rest before it is called. The base gives it the checks of every document, condition and sort, the flattening of nested fields, batches, highlights, pages, metrics, health and hooks. `searchMatcher` filters, sorts and pages documents in the process, for a driver that keeps them there; `searchQueryDsl` builds the query and the mapping Elasticsearch and OpenSearch share, for a driver of another engine of that family. `searchSuite` of `@leyyo/search-testing` is the shared suite every driver passes (`@leyyo/search/testing` keeps only `SearchMemory` and loads without Vitest). Why a shared suite: it is the contract written as tests, so a new engine answers like the others in the cases nobody remembers (a word as a prefix, an id read back in order, a filter it cannot run), and a driver that cannot pass a test names it in `gaps`, with the reason, instead of failing quietly in production. A driver says in `static defaultEager` whether its engines open at the start when neither their `eager` nor the area’s key decides: `false` on `SearchBase`, `true` on `SearchMemory`, which opens nothing real.',
    examples: [
      {
        id: 'search-own-driver',
        title: 'Acme’s search service, as a driver',
        intro:
          'A partner sells a hosted search service, Acme. The driver writes only what is about Acme; `SearchMemory` is a complete one to read. Its test runs the shared suite against a real Acme account.',
        kind: 'code',
        code: `// src/acme/search-acme.ts
import { SearchBase, type SearchSetup, SearchUnavailableError, type SearchErrorClass, type SearchIndexShape, type SearchRequest } from '@leyyo/search';
import { AcmeClient, isConnectionLost, type AcmeOptions } from 'acme-search';

export interface SearchAcmeOptions extends AcmeOptions {}

export class SearchAcme extends SearchBase<AcmeClient, SearchAcmeOptions> {
  static create(name?: string): SearchSetup<SearchAcme, SearchAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> {
    return new AcmeClient(this.options());
  }
  protected async shut(client: AcmeClient): Promise<void> {
    await client.close();
  }
  protected async check(client: AcmeClient): Promise<void> { /* the engine answers */ }
  protected async existsIndex(client: AcmeClient, index: string): Promise<boolean> { /* ... */ }
  protected async makeIndex(client: AcmeClient, index: string, shape: SearchIndexShape): Promise<void> { /* fields of the shape */ }
  // updateIndex, removeIndex, upsertDocuments, fetchDocuments, deleteDocuments, countDocuments
  protected async searchDocuments(client: AcmeClient, index: string, request: SearchRequest, shape: SearchIndexShape) {
    // compile the request into Acme's query; the base already checked every field and operator
  }
  protected errorClassOf(e: unknown): SearchErrorClass | undefined {
    return isConnectionLost(e) ? SearchUnavailableError : undefined; // the rest: SearchEngineError
  }
}

// test/acme.test.ts: the contract every driver passes
import { searchSuite } from '@leyyo/search-testing';

searchSuite(3, { attach: (name) => SearchAcme.create(name).configure({ url: process.env.SEARCH_ACME_URL! }).attach() });`,
      },
    ],
    nest: 'A service of your own around the client; nothing it shares with the services of other engines.',
  },
];

/** The setup of an engine connection, the same for every driver. */
export const SEARCH_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  {
    method: '.native(options)',
    takes: 'once: the library’s own options, which no environment variable carries',
  },
  {
    method: '.optional()',
    takes: 'once: the service starts without the engine; a probe opens it later',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap when `eager` (the memory engine by default), else on its first call',
  },
];

/** What an engine does. */
export const SEARCH_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'searches.get(name?), searches.get(Class, name?)',
    does: 'the engine of the name (`main` without one), typed by its class',
  },
  {
    member: 'ensureIndex(index, spec), define(index, spec)',
    does: 'declares an index and makes it (or adds fields); `define` only declares it',
  },
  { member: 'hasIndex, dropIndex', does: 'whether an index exists; removes it' },
  {
    member: 'upsert(index, documents, { batchSize, isWaiting })',
    does: 'writes documents by id, in batches',
  },
  { member: 'get(index, ids)', does: 'documents by id, those found' },
  { member: 'delete(index, ids, options)', does: 'removes documents by id' },
  { member: 'count(index)', does: 'how many documents the index holds' },
  {
    member: 'search(index, request)',
    does: '`query`, `where`, `orderBy`, `limit`, `offset`, `facets`, `highlight`; answers `{ items, limit, offset, total, facets?, highlights? }`',
  },
  {
    member: 'filterOps, hasFilterGroups, hasFacets, languages',
    does: 'what the engine runs, asked before a search',
  },
  {
    member: 'hasRecords, getRecord, setRecordIf',
    does: 'small keyed texts written atomically, for leases',
  },
  { member: 'ping()', does: 'answers when the engine does; the health check uses it' },
  {
    member: 'native, mapError(e, op?)',
    does: 'the library’s client once open (before, `leyyo.search.not-open`); its errors as the classes of the area',
  },
];
