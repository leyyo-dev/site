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
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SEARCH_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'An engine, an index and its documents',
    summary:
      'An engine is set up once in `main.ts` with its driver: `SearchElastic.configure(SEARCH_ELASTIC_CONFIG).attach()` reads `SEARCH_ELASTIC_*` at the start; `SearchHost` opens it when the application starts and closes it when it stops. An index has typed fields, `text` (searched by the query), `keyword`, `number`, `boolean` and `date`, arrays of them too; `ensureIndex` declares it and makes it, or adds new fields to it. Documents are written with `upsert` (an `id` and the fields), read back by id with `get`, removed with `delete`, counted with `count`, and found with `search`: a document matches when it has every word of the query, the last one also as a prefix, so `trail bl` finds what a user is still typing. Writes are visible to searches when `upsert` returns.',
    examples: [
      {
        id: 'search-connect',
        title: 'Bikes in a search index',
        intro: 'The memory engine here; the same code runs on every driver.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SearchHost],
  setup: () => {
    SearchMemory.configure({}).attach(); // main.ts: SearchElastic.configure(SEARCH_ELASTIC_CONFIG).attach()
  },
});
const catalog = searches.get();
await catalog.ensureIndex('bikes', {
  fields: { model: 'text', shop: 'keyword', hourlyEur: 'number', isElectric: 'boolean', tags: { type: 'keyword', isArray: true } },
});
await catalog.upsert('bikes', [
  { id: 'b-17', model: 'Trail Blazer 29', shop: 'kadikoy', hourlyEur: 9, isElectric: false, tags: ['mtb'] },
  { id: 'b-21', model: 'City Glide', shop: 'moda', hourlyEur: 6, isElectric: false, tags: ['city'] },
  { id: 'b-30', model: 'Volt Trail', shop: 'moda', hourlyEur: 14, isElectric: true, tags: ['mtb', 'e-bike'] },
]);
const ids = (r: { items: { id: string }[] }) => r.items.map((i) => i.id);
out('"trail"', ids(await catalog.search('bikes', { query: 'trail' })));
out('"trail bl", still typing', ids(await catalog.search('bikes', { query: 'trail bl' })));
out('get', await catalog.get('bikes', ['b-21', 'b-99']));
await catalog.delete('bikes', ['b-21']);
out('count after delete', await catalog.count('bikes'));
await app.stop();`,
      },
    ],
    nest: 'No search module: `@elastic/elasticsearch` or another client as a provider, its own query language and its own index mapping; moving from Elasticsearch to Meilisearch rewrites every query.',
  },
  {
    id: 'filters',
    level: 'beginner',
    label: 'Filters, sorts and pages, as the list endpoints send them',
    summary:
      'Beside the query a search takes the filters, sorts and pages of the list endpoints of the platform (`pag`): `where` with conditions joined by AND and groups joined by OR (`{ or: [...] }`), five levels deep; the operators of the field’s type (`eq`, `in`, `between`, `gt`, `includes`, `intersects`, `null`, and on a keyword `starts`, `contains`, `matches` with `*` and `?`); `orderBy`; `limit` and `offset`. The result is `{ items, limit, offset, total }`, the shape a list page reads. Without a sort a search with a query gives the best matches first, one without a query is sorted by `id`.',
    examples: [
      {
        id: 'search-filters',
        title: 'Electric or cheap mountain bikes, page by page',
        intro: 'A group of OR inside the AND, a sort and a window.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [SearchHost], setup: () => void SearchMemory.configure({}).attach() });
const catalog = searches.get();
await catalog.ensureIndex('bikes', { fields: { model: 'text', shop: 'keyword', hourlyEur: 'number', isElectric: 'boolean', tags: { type: 'keyword', isArray: true } } });
await catalog.upsert('bikes', [
  { id: 'b-1', model: 'Trail Blazer', shop: 'kadikoy', hourlyEur: 9, isElectric: false, tags: ['mtb'] },
  { id: 'b-2', model: 'Rock Hopper', shop: 'moda', hourlyEur: 12, isElectric: false, tags: ['mtb'] },
  { id: 'b-3', model: 'Volt Trail', shop: 'moda', hourlyEur: 14, isElectric: true, tags: ['mtb', 'e-bike'] },
  { id: 'b-4', model: 'Volt Ridge', shop: 'besiktas', hourlyEur: 16, isElectric: true, tags: ['mtb', 'e-bike'] },
  { id: 'b-5', model: 'City Glide', shop: 'moda', hourlyEur: 6, isElectric: false, tags: ['city'] },
]);
const request = {
  where: [
    { name: 'tags', op: 'includes', values: ['mtb'] },
    { or: [{ name: 'isElectric', op: 'eq', values: [true] }, { name: 'hourlyEur', op: 'lt', values: [10] }] },
  ],
  orderBy: [{ name: 'hourlyEur', direction: 'asc' }],
  limit: 2,
} as const;
const page = (r: { items: Record<string, unknown>[]; limit: number; offset: number; total: number }) => ({ items: r.items.map((i) => \`\${i.id} \${i.hourlyEur} EUR\`), limit: r.limit, offset: r.offset, total: r.total });
out('first page', page(await catalog.search('bikes', request)));
out('second page', page(await catalog.search('bikes', { ...request, offset: 2 })));
out('shops that start with "b" or "k"', (await catalog.search('bikes', { where: [{ or: [{ name: 'shop', op: 'starts', values: ['b'] }, { name: 'shop', op: 'starts', values: ['k'] }] }] })).items.map((i) => i.shop));
await app.stop();`,
      },
    ],
    nest: 'The filters of a list page are mapped by hand to the bool queries of Elasticsearch, the filter strings of Meilisearch or the `tsquery` of PostgreSQL, one engine at a time.',
  },
  {
    id: 'user-request',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'A request that comes from a user',
    summary:
      'The filters of a list page are chosen by a user, so the base checks every condition, sort and facet against the fields of the index before the engine sees it: an undeclared field, an operator of another type or wrong values is `SearchRequestError` (422) with the `reason`, never a developer error and never a query the engine runs blindly. A `matches` pattern is never a regular expression (`SearchRegexRefusedError`) and has at most 100 characters (`SearchPatternLengthError`); a value is escaped for the engine. A `limit` or `offset` out of range (`limit` 1 to 250, `offset + limit` at most 1000) is corrected to the nearest allowed value, and the result says which it used. A query with no letter or digit finds nothing without asking the engine.',
    examples: [
      {
        id: 'search-user-request',
        title: 'What a user may send',
        intro:
          'Each refused request answers its class, its status and its reason; a limit of 5000 is corrected.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [SearchHost], setup: () => void SearchMemory.configure({}).attach() });
const catalog = searches.get();
await catalog.ensureIndex('bikes', { fields: { model: 'text', shop: 'keyword', hourlyEur: 'number' } });
await catalog.upsert('bikes', [{ id: 'b-1', model: 'Trail Blazer', shop: 'kadikoy', hourlyEur: 9 }]);
const failure = async (what: string, request: Record<string, unknown>) => {
  try {
    await catalog.search('bikes', request);
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, status: error.params['$status'], message: error.message });
  }
};
await failure('a field the index lacks', { where: [{ name: 'ownerEmail', op: 'eq', values: ['a@b.c'] }] });
await failure('starts on a number', { where: [{ name: 'hourlyEur', op: 'starts', values: ['9'] }] });
await failure('a regular expression', { where: [{ name: 'shop', op: 'matches', values: ['/^(a+)+$/'] }] });
await failure('a sort on a text field', { orderBy: [{ name: 'model', direction: 'asc' }] });
const big = await catalog.search('bikes', { limit: 5000, offset: -3 });
out('limit 5000, offset -3', { limit: big.limit, offset: big.offset });
out('a query of "!!!"', (await catalog.search('bikes', { query: '!!!' })).total);
await app.stop();`,
      },
    ],
    nest: 'Each list endpoint checks the fields and operators a user sends by hand, or passes them to the engine and hopes; a regular expression of a user reaches Elasticsearch as it is.',
  },
  {
    id: 'facets',
    level: 'expert',
    label: 'Facets and highlights',
    summary:
      "`facets: ['shop', 'tags']` counts the values of keyword and boolean fields (arrays too, each value once per document) over every match, the 100 most frequent: the counts a filter panel shows next to each choice. `highlight: {}` marks the words of the query in the text fields of the page, per id and field; `pre` and `post` set the marks (`<em>` by default), `snippetWords` cuts a long field around its first match. The marking is done by the base, the same on every engine, and the text is HTML-escaped before it is marked, so a product name with a `<script>` in it is shown, never run.",
    examples: [
      {
        id: 'search-facets',
        title: 'A filter panel and the marked results',
        intro: 'The counts over every match, the marks over the page.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [SearchHost], setup: () => void SearchMemory.configure({}).attach() });
const catalog = searches.get();
await catalog.ensureIndex('bikes', { fields: { model: 'text', note: 'text', shop: 'keyword', tags: { type: 'keyword', isArray: true } } });
await catalog.upsert('bikes', [
  { id: 'b-1', model: 'Trail Blazer', note: 'A light frame for the forest trail above the coast road', shop: 'kadikoy', tags: ['mtb'] },
  { id: 'b-2', model: 'Volt Trail', note: 'Electric, for long trails <b>and</b> hills', shop: 'moda', tags: ['mtb', 'e-bike'] },
  { id: 'b-3', model: 'Trail Kid', note: 'Small wheels', shop: 'moda', tags: ['kids', 'mtb'] },
  { id: 'b-4', model: 'City Glide', note: 'Flat streets', shop: 'moda', tags: ['city'] },
]);
const result = await catalog.search('bikes', { query: 'trail', facets: ['shop', 'tags'], highlight: { snippetWords: 8 } });
out('found', result.items.map((i) => i.id));
out('facets', result.facets);
out('highlights', result.highlights);
await app.stop();`,
      },
    ],
    nest: 'Aggregations and highlights in the language of each engine; the marked text comes back as the engine made it, escaped or not.',
  },
  {
    id: 'text',
    level: 'expert',
    label: 'How an engine reads text: typos, synonyms, weights, languages',
    summary:
      "An index spec may say how its text is read, on the engines that can: `language` (`en`, `tr`, `de`, ...) for stems and stop words, for the index or per field; `weight` of a text field, 1 to 10, so a match in the model counts more than one in the note; `synonyms` (`[['bike', 'bicycle']]`); `typos`, whether a word also finds words a letter or two away. An engine that cannot do one refuses the spec with `leyyo.search.unsupported-setting` instead of ignoring it, so a setting never silently does nothing. The memory engine matches words as they are, folded; MiniSearch, in the process too, takes typos, synonyms and weights. Folding a word (`searchMatcher.fold`, used by the memory engine, its highlights and the synonym groups) composes it, lowercases it and turns the Turkish `İ` into `i`, so `İzmir`, `IZMIR` and `izmir` are one word; `searchMatcher.words` splits a text into runs of letters and digits that keep their combining marks (`café`). The dotless `ı` stays a letter of its own (`ısparta` is not `isparta`), and `I` lowercases to `i` whatever the language, since a Turkish-only rule would need the language of every field. The engines that analyze text themselves keep their own analyzers.",
    examples: [
      {
        id: 'search-text',
        title: 'The same index on the memory engine and on MiniSearch',
        intro:
          'A letter missing and a synonym: the memory engine finds neither and refuses the settings; MiniSearch finds both.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { SearchMinisearch } from '@leyyo/search-minisearch';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SearchHost],
  setup: () => {
    SearchMemory.named('plain').configure({}).attach();
    SearchMinisearch.named('smart').configure({}).attach();
  },
});
const docs = [
  { id: 'b-1', model: 'Trail Blazer', note: 'a mountain bicycle' },
  { id: 'b-2', model: 'City Glide', note: 'trail of the old tram' },
];
const spec = { fields: { model: { type: 'text', weight: 5 }, note: 'text' }, synonyms: [['bike', 'bicycle']], typos: true } as const;
const plain = searches.get('plain');
try {
  await plain.ensureIndex('bikes', spec);
} catch (e) {
  out('memory, with the settings', { error: (e as Error).name, message: (e as Error).message });
}
await plain.ensureIndex('bikes', { fields: { model: 'text', note: 'text' } });
await plain.upsert('bikes', docs);
const smart = searches.get('smart');
await smart.ensureIndex('bikes', spec);
await smart.upsert('bikes', docs);
for (const query of ['blazr', 'bike', 'trail']) {
  out(\`"\${query}"\`, {
    memory: (await plain.search('bikes', { query })).items.map((i) => i.id),
    minisearch: (await smart.search('bikes', { query })).items.map((i) => i.id),
  });
}
await app.stop();`,
      },
      {
        id: 'search-fold',
        title: 'Cities in Turkish, typed any way',
        intro:
          'Isparta written with the dotless `ı` by mistake is another word; İzmir in capitals is the same one.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searchMatcher, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [SearchHost], setup: () => void SearchMemory.configure({}).attach() });
const shops = searches.get();
await shops.ensureIndex('shops', { fields: { city: 'text' } });
await shops.upsert('shops', [
  { id: 's-1', city: 'İzmir' },
  { id: 's-2', city: 'Isparta' },
  { id: 's-3', city: 'ısparta' },
]);
out('the words', searchMatcher.words('İZMİR, Isparta ısparta café'));
for (const query of ['izmir', 'IZMIR', 'İzm', 'ISPARTA', 'ısparta']) {
  out(\`"\${query}"\`, (await shops.search('shops', { query })).items.map((i) => i.id));
}
out('highlighted', (await shops.search('shops', { query: 'izmir', highlight: {} })).highlights);
await app.stop();`,
      },
    ],
    nest: 'Analyzers, synonyms and boosts in the settings of each engine, each with its own names; a setting an engine lacks is ignored without a word.',
  },
  {
    id: 'nested',
    level: 'expert',
    label: 'Nested fields and arrays',
    summary:
      "A field of a nested object is declared with dots, `'address.city': 'keyword'`, and the documents hold the object as it is; conditions, sorts, facets and highlights name it with dots too. Up to four levels, no arrays of objects. A driver receives the documents flat (`address__city`), so the engines that have no nested objects (Typesense, Redis, PostgreSQL columns) index them all the same. Arrays of a type (`tags`) take `includes` (all of the values), `intersects` (at least one) and `not-intersects`.",
    examples: [
      {
        id: 'search-nested',
        title: 'Shops by city and by what they rent',
        intro: 'The documents hold the object; the search names its fields with dots.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [SearchHost], setup: () => void SearchMemory.configure({}).attach() });
const catalog = searches.get();
await catalog.ensureIndex('shops', {
  fields: { name: 'text', 'address.city': 'keyword', 'address.district': 'keyword', rents: { type: 'keyword', isArray: true } },
});
await catalog.upsert('shops', [
  { id: 's-1', name: 'Velo Kadikoy', address: { city: 'istanbul', district: 'kadikoy' }, rents: ['mtb', 'city'] },
  { id: 's-2', name: 'Velo Alsancak', address: { city: 'izmir', district: 'alsancak' }, rents: ['city', 'e-bike'] },
  { id: 's-3', name: 'Velo Moda', address: { city: 'istanbul', district: 'moda' }, rents: ['e-bike'] },
]);
out('in istanbul, by district', (await catalog.search('shops', {
  where: [{ name: 'address.city', op: 'eq', values: ['istanbul'] }],
  orderBy: [{ name: 'address.district', direction: 'asc' }],
})).items.map((i) => i.address));
out('renting mtb or e-bike', (await catalog.search('shops', { where: [{ name: 'rents', op: 'intersects', values: ['mtb', 'e-bike'] }] })).items.map((i) => i.id));
out('renting both city and e-bike', (await catalog.search('shops', { where: [{ name: 'rents', op: 'includes', values: ['city', 'e-bike'] }] })).items.map((i) => i.id));
await app.stop();`,
      },
    ],
    nest: 'Nested mappings of Elasticsearch, flattened fields by hand for the engines that have none.',
  },
  {
    id: 'writes',
    level: 'expert',
    label: 'Writes in bulk, and documents checked',
    summary:
      'A large write goes in requests of `batchSize` documents (500 by default, up to 10 000), one after another. A bulk load that need not read its writes at once passes `{ isWaiting: false }`: Elasticsearch and OpenSearch skip the refresh, Meilisearch and Algolia their task, Solr commits within a second. Every document is checked against the fields before anything is sent: an id is 1 to 200 letters, digits, `-` or `_`, given once per call; a value of the wrong type is refused. These are developer errors, not 4xx answers: documents come from the code, while a search request may come from a user. An index used without `ensureIndex` or `define` in the process is a developer error, since its fields are unknown.',
    examples: [
      {
        id: 'search-writes',
        title: 'Two thousand bikes in batches, and the documents refused',
        intro: '`count` after the load; then the mistakes, caught before the engine.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [SearchHost], setup: () => void SearchMemory.configure({}).attach() });
const catalog = searches.get();
await catalog.ensureIndex('bikes', { fields: { model: 'text', hourlyEur: 'number' } });
const many = Array.from({ length: 2000 }, (_, index) => ({ id: \`b-\${index}\`, model: \`Model \${index % 40}\`, hourlyEur: 5 + (index % 12) }));
await catalog.upsert('bikes', many, { batchSize: 1000, isWaiting: false });
out('count', await catalog.count('bikes'));

const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, message: error.message });
  }
};
await failure('an id twice', () => catalog.upsert('bikes', [{ id: 'b-1', model: 'A' }, { id: 'b-1', model: 'B' }]));
await failure('an id with a slash', () => catalog.upsert('bikes', [{ id: 'shops/b-1', model: 'A' }]));
await failure('a price as text', () => catalog.upsert('bikes', [{ id: 'b-9000', model: 'A', hourlyEur: 'nine' }]));
await failure('an index never declared', () => catalog.search('rentals', { query: 'x' }));
await app.stop();`,
      },
    ],
    nest: 'The bulk API of each engine, its batches and its refresh written by hand; a wrong document is found when the engine refuses it, halfway through a load.',
  },
  {
    id: 'records',
    principles: ['single-source'],
    level: 'expert',
    label: 'Records: leases and locks in the engine',
    summary:
      'A record is a small keyed text the driver keeps beside the indexes, for leases and locks across pods: a reindex that only one pod may run, the history of migrations. `setRecordIf(key, expected, next)` writes only while the record holds `expected` (`undefined`: while it is missing), atomically, in each engine’s own way (a version, a CAS, a duplicate key, one script); a write that lost to another answers `false`. Meilisearch, Typesense, Algolia, Azure AI Search and Manticore have no conditional write: `hasRecords` is `false` there and the records are refused, never faked.',
    examples: [
      {
        id: 'search-records',
        title: 'Two pods want to reindex',
        intro: 'The first takes the lease; the second loses until it is given back.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [SearchHost], setup: () => void SearchMemory.configure({}).attach() });
const catalog = searches.get();
out('has records', catalog.hasRecords);
const [first, second] = await Promise.all([
  catalog.setRecordIf('lease:reindex-bikes', undefined, 'pod-a|2026-11-22T10:05:00Z'),
  catalog.setRecordIf('lease:reindex-bikes', undefined, 'pod-b|2026-11-22T10:05:00Z'),
]);
out('both try to take it', { 'pod-a': first, 'pod-b': second, holder: await catalog.getRecord('lease:reindex-bikes') });
out('pod-a gives it back', await catalog.setRecordIf('lease:reindex-bikes', 'pod-a|2026-11-22T10:05:00Z', undefined));
out('pod-b takes it', await catalog.setRecordIf('lease:reindex-bikes', undefined, 'pod-b|2026-11-22T10:10:00Z'));
await app.stop();`,
      },
    ],
    nest: 'A lock in another store (Redis, the database) or none: two pods that reindex at once each drop and fill the index.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of an engine, and an engine it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: an engine that cannot be reached is `SearchUnavailableError` (503) and marks the connection down; a call that ran out of its time `SearchTimeoutError` (504); a rate limit `SearchQuotaError` (429); refused credentials `SearchAuthenticationError`; a call the engine could not run `SearchQueryError`; anything else `SearchEngineError`. A group or an operator an engine cannot run (text operators on Typesense, groups on Algolia) is refused with `leyyo.search.unsupported-filter`, and `filterOps` and `hasFilterGroups` say ahead what it runs. `.optional()` lets the service start without the engine: a list page then answers 503 for its search while the rest of the service works.',
    examples: [
      {
        id: 'search-errors',
        title: 'What an engine runs, and an engine that went away',
        intro: 'The connection is closed by hand to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [SearchHost], setup: () => void SearchMemory.configure({}).attach() });
const catalog = searches.get();
out('what the engine runs', { groups: catalog.hasFilterGroups, facets: catalog.hasFacets, operators: catalog.filterOps.length });
await catalog.ensureIndex('bikes', { fields: { model: 'text' } });
await catalog.close();
try {
  await catalog.search('bikes', { query: 'trail' });
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('a search on a lost connection', { error: error.name, status: error.params['$status'], message: error.message });
}
await app.stop();`,
      },
      {
        id: 'search-optional',
        title: 'An engine the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { SEARCH_MEILI_CONFIG, SearchMeili } from '@leyyo/search-meili';

SearchMeili.named('products').configure(SEARCH_MEILI_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its calls fail at once with
// SearchUnavailableError until it is back; its health check says required: false`,
      },
    ],
    nest: 'Each client throws its own errors (`ResponseError` of Elasticsearch, `MeiliSearchApiError`), mapped by hand; an operator the engine lacks fails at the engine or is dropped.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'expert',
    label: 'Engines by name, injected',
    summary:
      "A service may hold several engines: the product catalog on Elasticsearch, the help pages on MiniSearch in the process. `SearchElastic.named('catalog').configure(SEARCH_ELASTIC_CONFIG)` reads `SEARCH_ELASTIC_CATALOG_*`; `@InjectSearch('catalog')` gives a service the engine of a name, and `@InjectSearch(SearchElastic, 'catalog')` typed by its class, so `native` is the library’s client for what only that engine has (an alias switch, a custom analyzer). The health check lists the classes that inject it.",
    examples: [
      {
        id: 'search-inject',
        title: 'A service that searches the catalog',
        intro: 'The index is declared when the service starts; the search is one line.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSearch, SearchHost, SearchMemory, type SearchBase } from '@leyyo/search';
import { testKit } from '@leyyo/test';

@Injectable()
class BikeSearch {
  @InjectSearch('catalog') accessor catalog!: SearchBase;

  async load(): Promise<void> {
    await this.catalog.ensureIndex('bikes', { fields: { model: 'text', hourlyEur: 'number' } });
    await this.catalog.upsert('bikes', [{ id: 'b-17', model: 'Trail Blazer', hourlyEur: 9 }, { id: 'b-30', model: 'Volt Trail', hourlyEur: 14 }]);
  }

  async find(query: string, maxEur: number) {
    return this.catalog.search('bikes', { query, where: [{ name: 'hourlyEur', op: 'lte', values: [maxEur] }] });
  }
}

const app = await testKit.app({
  classes: [SearchHost, BikeSearch],
  setup: () => void SearchMemory.create('catalog').configure({}).attach(), // SearchElastic.named('catalog').configure(SEARCH_ELASTIC_CONFIG)
});
const service = app.get(BikeSearch);
await service.load();
out('trail, 10 EUR at most', (await service.find('trail', 10)).items);
await app.stop();`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; nothing tells which classes use it.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'The drivers, and indexes changed by migrations',
    summary:
      'The engines that run as servers (Elasticsearch, OpenSearch, Solr, Meilisearch, Typesense, Manticore), the full-text search of a database the service already has (PostgreSQL, MongoDB Atlas Search, Couchbase Search, the Redis Query Engine), the cloud services (Algolia, Azure AI Search) and the libraries in the process (FlexSearch, Fuse.js, MiniSearch, Orama). A driver on a database shares a connection the service attached already when its parameters match (`sharedWith` in its hook), so one PostgreSQL pool serves the SQL and the search. `ensureIndex` at the start keeps making what a process declares; what must happen once (a reindex into a new index and the switch of an alias) is a step of `@leyyo/search-migrate`, run under a lease record, or from a task on an engine without records. The drivers on a database the application may use for its own data (MongoDB, Couchbase, PostgreSQL) name every collection or table they make after the index behind a sealed prefix, `search_` by default (`prefix` of the options, `SEARCH_MONGO_PREFIX`, `SEARCH_COUCHBASE_PREFIX`, `SEARCH_POSTGRES_PREFIX`; an empty prefix for none), so the index `products` is `search_products` and never takes the name of a collection of the application; a driver of your own does the same with `prefixedName` of `SearchBase`. They never take a collection or a table they did not make for an index, nor drop it: PostgreSQL looks for the comment of its table, MongoDB for its search index `search` (and makes an index only of an empty collection), Couchbase for its `leyyo_words` analyzer and the type mapping of the collection. Their records store is prefixed too (`search_leyyo_search_records`). A prefix that is not lowercase snake_case of up to 30 characters is `leyyo.search.invalid-prefix`, and a name the prefix makes longer than PostgreSQL’s 63 characters `leyyo.search.long-index-name`. Coming from a version before the prefix (`@leyyo/search` 2.0.20), the indexes and the records are found under their new names, empty: reindex, or set an empty `prefix` to keep the old names.',
    examples: [
      {
        id: 'search-drivers',
        title: 'The setup line, per engine, and a migration',
        intro: 'In `main.ts` and in a migration file; the services do not change.',
        kind: 'code',
        code: `import { SEARCH_ELASTIC_CONFIG, SearchElastic } from '@leyyo/search-elastic';
import { SEARCH_MEILI_CONFIG, SearchMeili } from '@leyyo/search-meili';
import { SEARCH_POSTGRES_CONFIG, SearchPostgres } from '@leyyo/search-postgres';
import { SearchMinisearch } from '@leyyo/search-minisearch';
import { searchMigrations } from '@leyyo/search-migrate';

SearchElastic.named('catalog').configure(SEARCH_ELASTIC_CONFIG).attach(); // SEARCH_ELASTIC_CATALOG_NODES, _API_KEY
SearchMeili.named('products').configure(SEARCH_MEILI_CONFIG).attach();
SearchPostgres.named('orders').configure(SEARCH_POSTGRES_CONFIG).attach(); // shares the SQL pool of the same database
SearchMinisearch.named('help').configure({}).attach(); // in the process, rebuilt at start

// migrations/0002-bikes-with-tags.ts; run by leyyo run search.migrate, or at start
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
      {
        id: 'search-prefix',
        title: 'A search index next to the tables of the service',
        intro:
          'The orders service keeps its own `products` table; its search index of the same name gets the prefix.',
        kind: 'code',
        code: `import { SEARCH_POSTGRES_CONFIG, SearchPostgres } from '@leyyo/search-postgres';

SearchPostgres.named('orders').configure(SEARCH_POSTGRES_CONFIG).attach(); // SEARCH_POSTGRES_ORDERS_PREFIX unset: search_

await searches.get('orders').ensureIndex('products', { fields: { name: 'text' } }); // the table search_products
// SEARCH_POSTGRES_ORDERS_PREFIX=Search-  -> leyyo.search.invalid-prefix at the first call
// SEARCH_POSTGRES_ORDERS_PREFIX=''       -> the table products, as before 2.0.20`,
        result:
          'The index lives in the table `search_products`, marked by its comment; the service’s `products` table is never read or dropped as an index.',
      },
    ],
    nest: 'One client per engine, its configuration read by hand; migrations of an index written as scripts of their own.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`SearchHost` gives every engine a non-critical health check, `search-<name>`, and `searchMetrics` counts its operations: `search_operations_total` (`connection`, `op`, `result`) and `search_operation_duration_seconds`, with `op` one of `ensure-index`, `upsert`, `get`, `delete`, `count`, `search`, ... Index names, ids and the text of a query are never labels, so a user’s search never becomes a metric. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`searches.hook(...)`) is told when an engine opens and closes, with how it was configured; a secret field goes out as an HMAC digest.',
    examples: [
      {
        id: 'search-operations',
        title: 'What a hook hears',
        intro: 'A hook on the area, attached before the start.',
        kind: 'run',
        logs: false,
        code: `import { SearchHost, SearchMemory, searches } from '@leyyo/search';
import { SearchMinisearch } from '@leyyo/search-minisearch';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [SearchHost],
  setup: () => {
    searches.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    SearchMemory.configure({}).attach();
    SearchMinisearch.named('help').configure({ fuzzy: 0.2 }).attach();
  },
});
await app.stop();
out('the hook heard', heard);`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each engine; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'An engine the platform has no driver for gets one by extending `SearchBase`, with a setup of `SearchSetup`: the driver opens and closes its client (`open`, `shut`), checks it (`check`), makes, changes and removes indexes from their shape (`makeIndex`, `updateIndex`, `removeIndex`), writes, reads, deletes and counts documents, runs a search and maps its library’s errors (`errorClassOf`). It says what it runs (`filterOps`, `hasFilterGroups`, `hasFacets`, `languages`, ...), and the base refuses the rest before it is called. The base gives it the checks of every document, condition and sort, the flattening of nested fields, batches, highlights, pages, metrics, health and hooks. `searchMatcher` filters, sorts and pages documents in the process, for a driver that keeps them there; `searchQueryDsl` builds the query and the mapping Elasticsearch and OpenSearch share, for a driver of another engine of that family. `searchSuite` of `@leyyo/search/testing/suite` is the shared suite every driver passes (`@leyyo/search/testing` keeps only `SearchMemory` and loads without Vitest).',
    examples: [
      {
        id: 'search-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `SearchMemory` is a complete one to read.',
        kind: 'code',
        code: `import { SearchBase, SearchSetup, SearchUnavailableError, searchMatcher, type SearchErrorClass } from '@leyyo/search';

export class SearchAcme extends SearchBase<AcmeClient, SearchAcmeOptions> {
  static create(name?: string): SearchSetup<SearchAcme, SearchAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async check(client: AcmeClient): Promise<void> { /* the engine answers */ }
  protected async existsIndex(client: AcmeClient, index: string): Promise<boolean> { /* ... */ }
  protected async makeIndex(client: AcmeClient, index: string, shape: SearchIndexShape): Promise<void> { /* fields of the shape */ }
  // updateIndex, removeIndex, upsertDocuments, fetchDocuments, deleteDocuments, countDocuments
  protected async searchDocuments(client: AcmeClient, index: string, request: SearchRequest, shape: SearchIndexShape) {
    // compile the request into Acme's query; or, for documents kept in the process:
    // return searchMatcher.run(documents, request, shape);
  }
  protected errorClassOf(e: unknown): SearchErrorClass | undefined {
    return isConnectionLost(e) ? SearchUnavailableError : undefined;
  }
}

// test/acme.test.ts (searchSuite of @leyyo/search/testing/suite)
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
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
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
    does: 'the library’s client; its errors as the classes of the area',
  },
];
