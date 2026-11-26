/**
 * The vector store page (`/vector/`), in four parts: a store, a collection and the closest
 * records, distances and metrics, filters on metadata; the checks of a call, SQLite in the
 * process, a store injected into a service that embeds text, LangChain over any store, markers
 * for leases, the errors, the drivers and migrations, health and hooks; a driver of your own. The
 * examples run on `VectorMemory` of `@leyyo/vector` and on the SQLite driver with an in-memory
 * database (nothing to install); the vectors have three dimensions so a reader can follow them,
 * where a model gives hundreds. Each example's code is shown as it is written here and run as it
 * is by `npm run examples:generate vector` (`commands/examples.cjs`); its outputs go into
 * `vector.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each. The test kit and the stand-in drivers are hidden lines (`// hide`); edge cases and
 * misuse errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const VECTOR_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A store, a collection and the closest records',
    summary:
      'A vector store keeps records of an id, a vector (an embedding a model made of a text, an image, a product) and metadata, and finds the records closest to a vector: the articles nearest a question, the products like the one on the screen. It is set up once in `main.ts` with its driver, `VectorQdrant.configure(VECTOR_QDRANT_CONFIG).attach()`; `VectorHost` opens it at the start and closes it at the end. A collection has a `dimension` (that of the model), a `metric` and the metadata `fields` it filters on. `upsert` writes records, `query` answers the `limit` closest ones with their distance, closest first, `get` (a record with its vector and metadata), `delete` and `count` do what they say.',
    examples: [
      {
        id: 'vector-connect',
        title: 'Bikes like the one on the screen',
        intro:
          'Three dimensions here, how much a bike is for the city, the mountain and electric; a model gives 768 or 1536. The memory store of `@leyyo/vector` stands for Qdrant; the same code runs on every driver.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

// main.ts: VectorQdrant.configure(VECTOR_QDRANT_CONFIG).attach();
const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}).attach(); } }); // hide
const store = vectors.get();
await store.createCollection('bikes', { dimension: 3, metric: 'cosine', fields: { shop: 'string', hourlyEur: 'number' } });
await store.upsert('bikes', [
  { id: 'b-17', vector: [0.1, 0.9, 0.0], metadata: { shop: 'kadikoy', hourlyEur: 9 } }, // Trail Blazer
  { id: 'b-21', vector: [0.9, 0.1, 0.0], metadata: { shop: 'moda', hourlyEur: 6 } }, // City Glide
  { id: 'b-30', vector: [0.2, 0.7, 0.8], metadata: { shop: 'moda', hourlyEur: 14 } }, // Volt Trail
  { id: 'b-44', vector: [0.8, 0.0, 0.7], metadata: { shop: 'besiktas', hourlyEur: 12 } }, // Volt City
]);

const onScreen = [0.15, 0.85, 0.1]; // a mountain bike, a little electric
const similar = await store.query('bikes', { vector: onScreen, limit: 3 });
out('similar', similar.map((m) => \`\${m.id} \${m.distance.toFixed(3)} \${m.metadata.shop}\`));
await app.stop(); // hide`,
      },
      {
        id: 'vector-connect-get',
        title: 'A bike leaves the fleet',
        intro: 'Read by its id with its vector, then removed.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}).attach(); } }); // hide
const store = vectors.get();
await store.createCollection('bikes', { dimension: 3, fields: { shop: 'string' } });
await store.upsert('bikes', [
  { id: 'b-17', vector: [0.1, 0.9, 0.0], metadata: { shop: 'kadikoy' } },
  { id: 'b-21', vector: [0.9, 0.1, 0.0], metadata: { shop: 'moda' } },
]);

const [cityGlide] = await store.get('bikes', ['b-21']);
out('b-21', cityGlide);

await store.delete('bikes', ['b-21']);
out('count', await store.count('bikes'));
await app.stop(); // hide`,
      },
    ],
    nest: 'No vector module: the client of Qdrant, Pinecone or pgvector as a provider, each with its own calls, its own filters and its own form of score (a similarity here, a distance there).',
  },
  {
    id: 'metrics',
    level: 'beginner',
    label: 'Distances: one form on every store',
    summary:
      'A collection compares vectors by one `metric`: `cosine` (the angle, the usual choice for text embeddings), `euclidean` (the straight distance) or `dot` (the dot product, for vectors a model normalizes). Stores answer in different forms, a similarity where higher is closer, a distance where lower is; the base turns every answer into a distance, lower is closer: `cosine` is `1 - cosine similarity`, `euclidean` the L2 distance, `dot` the negative dot product. So a threshold (`distance < 0.2`) means the same on Qdrant and on pgvector. A store without a metric refuses the collection (`leyyo.vector.unsupported-metric`): sqlite-vec has no dot product.',
    examples: [
      {
        id: 'vector-metrics',
        title: 'The same records under three metrics',
        intro: 'The order is often the same; the numbers are not, and lower is always closer.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}).attach(); } }); // hide
const store = vectors.get();
const bikes = [
  { id: 'b-17', vector: [0.1, 0.9, 0.0] },
  { id: 'b-30', vector: [0.2, 0.7, 0.8] },
  { id: 'b-44', vector: [0.8, 0.0, 0.7] },
];

for (const metric of ['cosine', 'euclidean', 'dot'] as const) {
  await store.createCollection(\`bikes_\${metric}\`, { dimension: 3, metric });
  await store.upsert(\`bikes_\${metric}\`, bikes);
  const similar = await store.query(\`bikes_\${metric}\`, { vector: [0.15, 0.85, 0.1], limit: 3 });
  out(metric, similar.map((m) => \`\${m.id} \${m.distance.toFixed(3)}\`));
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client returns its own score; a threshold written for one store means something else on the next.',
  },
  {
    id: 'filters',
    level: 'beginner',
    label: 'The closest, among those that match',
    summary:
      'A query may take a `filter` on the metadata fields of the collection: conditions joined with AND, with `eq`, `not-eq`, `gt`, `gte`, `lt`, `lte`, `in` and `not-in`, on `string`, `number` and `boolean` fields. The store filters before it ranks, so `limit: 3` gives three matching records, never three records of which some are then dropped. A field must be declared in the collection’s `fields`; a store that cannot filter at all says so in `hasFilter` and refuses a filter instead of ignoring it (the memory store filters: `hasFilter` is `true`). Matches carry their vectors only when `includeVectors` asks.',
    examples: [
      {
        id: 'vector-filters',
        title: 'Like this one, in Moda or Besiktas, under 13 EUR',
        intro: 'The same question as before, with conditions.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}).attach(); } }); // hide
const store = vectors.get();
await store.createCollection('bikes', { dimension: 3, fields: { shop: 'string', hourlyEur: 'number', isElectric: 'boolean' } });
await store.upsert('bikes', [
  { id: 'b-17', vector: [0.1, 0.9, 0.0], metadata: { shop: 'kadikoy', hourlyEur: 9, isElectric: false } },
  { id: 'b-21', vector: [0.9, 0.1, 0.0], metadata: { shop: 'moda', hourlyEur: 6, isElectric: false } },
  { id: 'b-30', vector: [0.2, 0.7, 0.8], metadata: { shop: 'moda', hourlyEur: 14, isElectric: true } },
  { id: 'b-44', vector: [0.8, 0.0, 0.7], metadata: { shop: 'besiktas', hourlyEur: 12, isElectric: true } },
  { id: 'b-52', vector: [0.3, 0.8, 0.1], metadata: { shop: 'besiktas', hourlyEur: 8, isElectric: false } },
]);

const similar = await store.query('bikes', {
  vector: [0.15, 0.85, 0.1],
  limit: 2,
  filter: [
    { name: 'shop', op: 'in', values: ['moda', 'besiktas'] },
    { name: 'hourlyEur', op: 'lt', values: [13] },
  ],
  includeVectors: true,
});
out('similar', similar.map((m) => ({ id: m.id, vector: m.vector, metadata: m.metadata })));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each store has its own filter language (a Qdrant `must`, a Pinecone `$in`, a `WHERE` on pgvector), written for each.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'What a call is checked for, and where',
    summary:
      'A call is checked in two places. The base checks its shape before anything is sent, a developer error on every driver: a `limit` outside 1 to 1000 (`Invalid query: the limit is an integer from 1 to 1000`), an id given twice in one `upsert` (`A record id is given twice`), a collection name that is not snake_case of 3 to 45 characters (`Bikes`), a vector that is no plain list of numbers. What the collection is (its dimension, its fields) is known to the store, since another process may have made it; a vector of another dimension or a filter on a field it did not declare is `VectorQueryError` (the memory store adds a `reason`: `wrong-dimension`, `undeclared-field`), the same class on every driver, instead of a different message from each library or a silent wrong answer. The metric is the collection’s and never changes; a new model with another dimension is a new collection, filled by a migration.',
    examples: [
      {
        id: 'vector-checks',
        title: 'An embedding of another model',
        intro:
          'The collection was made for three dimensions; a vector of four comes from a model that changed. The store refuses it with the same class on every driver.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorQueryError, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}).attach(); } }); // hide
const store = vectors.get();
await store.createCollection('bikes', { dimension: 3, fields: { shop: 'string' } });

try {
  await store.upsert('bikes', [{ id: 'b-1', vector: [0.1, 0.2, 0.3, 0.4] }]);
} catch (e) {
  if (e instanceof VectorQueryError) {
    out('message', e.message);
    out('reason', e.params['reason']);
  }
}
await app.stop(); // hide`,
      },
    ],
    nest: 'The library or the server finds the mistake, each with its own message; a vector of the wrong size reaches Pinecone and fails there.',
  },
  {
    id: 'sqlite',
    level: 'expert',
    label: 'In the process: SQLite with sqlite-vec',
    summary:
      '`@leyyo/vector-sqlite` keeps the collections in SQLite with the sqlite-vec extension, on the `node:sqlite` of `@leyyo/sql-sqlite`: a file, or `:memory:` for tests and for data rebuilt at the start, nothing to run beside the service. Queries are exact and filters run on the JSON of the metadata. LanceDB and Faiss run in the process too. The same calls as on a server; only the metrics differ, and the store says which it has before a collection is made (`cosine` and `euclidean`): a `dot` collection is refused with `This vector store has no collections of this metric`.',
    examples: [
      {
        id: 'vector-sqlite',
        title: 'The same bikes in SQLite',
        intro: 'An in-memory database; the store says which metrics it has.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorSqlite } from '@leyyo/vector-sqlite';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [VectorHost],
  setup: () => {
// hide-end
VectorSqlite.configure({ file: ':memory:' }).attach(); // VECTOR_SQLITE_FILE, or SQL_SQLITE_FILE
// hide-start
  },
});
// hide-end
const store = vectors.get();
out('metrics', store.metrics);

await store.createCollection('bikes', { dimension: 3, metric: 'cosine', fields: { shop: 'string' } });
await store.upsert('bikes', [
  { id: 'b-17', vector: [0.1, 0.9, 0.0], metadata: { shop: 'kadikoy' } },
  { id: 'b-30', vector: [0.2, 0.7, 0.8], metadata: { shop: 'moda' } },
  { id: 'b-44', vector: [0.8, 0.0, 0.7], metadata: { shop: 'besiktas' } },
]);
const similar = await store.query('bikes', { vector: [0.15, 0.85, 0.1], limit: 2 });
out('similar', similar.map((m) => \`\${m.id} \${m.distance.toFixed(3)}\`));
await app.stop(); // hide`,
      },
    ],
    nest: 'sqlite-vec loaded by hand into a connection, its virtual tables and SQL written by hand.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'expert',
    label: 'A store in a service, with the model that embeds',
    summary:
      '`@InjectVector(name)` gives a service the store of a name; `@InjectVector(VectorQdrant, name)` typed by its class, so `native` is the library’s client. The store keeps vectors; making them is the work of a model (an embeddings API of `@leyyo/llm`, or one in the process), called by the service when a record is written and when a question comes. The service below stands in a word-count model for a real one, so the example runs without a key; what it shows is where each call goes.',
    examples: [
      {
        id: 'vector-inject',
        title: 'Help articles found by a question',
        intro:
          'The service embeds the articles once and each question as it comes. `embed` stands for a model (hidden): it marks which of a few words a text has.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectVector, VectorHost, type VectorBase } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const WORDS = ['return', 'late', 'fee', 'battery', 'charge', 'helmet', 'child'];
const embed = async (text: string) => WORDS.map((w) => (text.toLowerCase().includes(w) ? 1 : 0));
// hide-end
@Injectable()
class HelpSearch {
  @InjectVector('help') accessor help!: VectorBase;

  async load(articles: Record<string, string>): Promise<void> {
    await this.help.createCollection('articles', { dimension: 7, fields: { title: 'string' } });
    const records = await Promise.all(Object.entries(articles).map(async ([id, title]) => ({ id, vector: await embed(title), metadata: { title } })));
    await this.help.upsert('articles', records);
  }

  async ask(question: string) {
    const [best] = await this.help.query('articles', { vector: await embed(question), limit: 1 });
    return best?.metadata.title;
  }
}

// main.ts: VectorPostgres.named('help').configure(VECTOR_POSTGRES_CONFIG).attach();
// hide-start
const app = await testKit.app({
  classes: [VectorHost, HelpSearch],
  setup: () => { VectorMemory.create('help').configure({}).attach(); },
});
// hide-end
const helpSearch = app.get(HelpSearch);
await helpSearch.load({
  'a-1': 'The fee when you return a bike late',
  'a-2': 'How long an e-bike battery takes to charge',
  'a-3': 'A helmet for a child',
});

out('late', await helpSearch.ask('I came back two hours late, what is the fee?'));
out('battery', await helpSearch.ask('how do I charge the battery'));
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; the model and the store wired by hand in each service.',
  },
  {
    id: 'langchain',
    level: 'expert',
    label: 'LangChain on any store',
    summary:
      '`@leyyo/vector-langchain` gives LangChain a vector store over any Leyyo store, so retrievers and chains run on the driver the service already set up: `new LangChainVectorStore(embeddings, { store, collection })`. A document is a record: its id (or a new UUID), its embedding, its metadata and its text in the field `textKey` (`text`); metadata that is not a flat text, number or boolean is left out. A filter is a Leyyo filter, and the score of a match is its distance, lower is closer.',
    examples: [
      {
        id: 'vector-langchain',
        title: 'A retriever of LangChain over the store',
        intro:
          'Any object with `embedDocuments` and `embedQuery` is a LangChain embeddings; here the word model again (hidden). The memory store stands for the one the service set up.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { LangChainVectorStore } from '@leyyo/vector-langchain';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const WORDS = ['return', 'late', 'fee', 'battery', 'charge', 'helmet'];
const one = (text: string) => WORDS.map((w) => (text.toLowerCase().includes(w) ? 1 : 0));
const embeddings = { embedDocuments: async (texts: string[]) => texts.map(one), embedQuery: async (text: string) => one(text) };
const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}).attach(); } });
// hide-end
await vectors.get().createCollection('help', { dimension: 6, fields: { text: 'string', lang: 'string' } });
const store = new LangChainVectorStore(embeddings, { collection: 'help' });
await store.addDocuments(
  [
    { pageContent: 'The fee when you return a bike late', metadata: { lang: 'en' } },
    { pageContent: 'How long a battery takes to charge', metadata: { lang: 'en' } },
  ],
  { ids: ['a-1', 'a-2'] },
);

const [[doc, distance]] = await store.similaritySearchWithScore('battery charge', 1);
out('text', doc.pageContent);
out('distance', distance);
await app.stop(); // hide`,
      },
    ],
    nest: 'A LangChain integration per store (`@langchain/qdrant`, `@langchain/pinecone`, ...), each with its own setup beside the one the service has.',
  },
  {
    id: 'markers',
    principles: ['single-source'],
    level: 'expert',
    label: 'Markers: leases and locks in the store',
    summary:
      'A marker is a small keyed text the driver keeps beside the collections, for leases and locks across pods: a re-embedding with a new model that only one pod may run, the history of migrations. `setMarkerIf(key, expected, next)` writes only while the marker holds `expected` (`undefined`: while it is missing), atomically; a write that lost answers `false`, and writing `undefined` over the value it holds removes it (`getMarker` then answers `undefined`). PostgreSQL, SQLite, MongoDB, Couchbase and Redis write them in their own atomic way; Pinecone, Qdrant, Milvus, Weaviate, Chroma, LanceDB and S3 Vectors have no conditional write, so `hasMarkers` is `false` there and a marker is refused, never faked. (It is called a marker, not a record, because a record is the vector row here.)',
    examples: [
      {
        id: 'vector-markers',
        title: 'Two pods want to re-embed',
        intro: 'Both start at once; one takes the lease, the other waits for it.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}).attach(); } }); // hide
const store = vectors.get();
const lease = 'lease:re-embed';

const [podA, podB] = await Promise.all([
  store.setMarkerIf(lease, undefined, 'pod-a|2026-11-22T11:00:00Z'),
  store.setMarkerIf(lease, undefined, 'pod-b|2026-11-22T11:00:00Z'),
]);
out('pod-a', podA);
out('pod-b', podB);
out('holder', await store.getMarker(lease));

const released = await store.setMarkerIf(lease, 'pod-a|2026-11-22T11:00:00Z', undefined); // pod-a is done
out('released', released);
await app.stop(); // hide`,
      },
    ],
    nest: 'A lock in another store, or none: two pods re-embedding at once each pay the model for the whole set.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'expert',
    label: 'The errors of a store, and a store it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: a store that cannot be reached is `VectorUnavailableError` (503) and marks the connection down; a call that ran out of its time `VectorTimeoutError` (504, `timeoutMs`, 5 minutes by default, its request aborted too); a rate limit `VectorQuotaError` (429), common on the cloud stores; refused credentials `VectorAuthenticationError`; a call the store could not run `VectorQueryError`; anything else `VectorDatabaseError`. `.optional()` lets the service start without the store: the features that need it answer 503 while the rest works.',
    examples: [
      {
        id: 'vector-errors',
        title: 'A store that went away',
        intro: 'A hidden line closes the connection to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorUnavailableError, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}).attach(); } }); // hide
const store = vectors.get();
await store.createCollection('bikes', { dimension: 3 });
await store.close(); // hide

try {
  await store.query('bikes', { vector: [0.1, 0.9, 0], limit: 3 });
} catch (e) {
  if (e instanceof VectorUnavailableError) out('503', e.message);
}
await app.stop(); // hide`,
      },
      {
        id: 'vector-optional',
        title: 'A store the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { VECTOR_QDRANT_CONFIG, VectorQdrant } from '@leyyo/vector-qdrant';

VectorQdrant.named('docs').configure(VECTOR_QDRANT_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its calls fail at once with
// VectorUnavailableError until it is back; its health check says required: false`,
      },
    ],
    nest: 'Each client throws its own errors, mapped by hand; a Pinecone rate limit and a Qdrant timeout look nothing alike.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'The drivers, and new models by migrations',
    summary:
      'Vector databases that run as servers (Qdrant, Milvus, Weaviate, Chroma), the vector search of a database the service already has (pgvector on PostgreSQL, Atlas Vector Search on MongoDB, the vector indexes of Couchbase 8, the Redis Query Engine), the cloud ones (Pinecone, Amazon S3 Vectors) and the ones in the process (SQLite with sqlite-vec, LanceDB, Faiss). A driver on a database falls back to that database’s keys (secrets excepted) and shares a connection the service attached already when its parameters match. A new embedding model means a new dimension, so a new collection: a step of `@leyyo/vector-migrate` makes it and embeds the texts again, under a lease marker, or from a task on a store without markers.',
    examples: [
      {
        id: 'vector-drivers',
        title: 'The setup line, per store, and a migration',
        intro: 'In `main.ts` and in a migration file; the services do not change.',
        kind: 'code',
        code: `import { VECTOR_QDRANT_CONFIG, VectorQdrant } from '@leyyo/vector-qdrant';
import { VECTOR_POSTGRES_CONFIG, VectorPostgres } from '@leyyo/vector-postgres';
import { VECTOR_PINECONE_CONFIG, VectorPinecone } from '@leyyo/vector-pinecone';
import { VectorSqlite } from '@leyyo/vector-sqlite';
import { vectorMigrations } from '@leyyo/vector-migrate';

VectorQdrant.named('docs').configure(VECTOR_QDRANT_CONFIG).attach(); // VECTOR_QDRANT_DOCS_URL, _API_KEY
VectorPostgres.named('products').configure(VECTOR_POSTGRES_CONFIG).attach(); // falls back to SQL_POSTGRES_*, shares its pool
VectorPinecone.named('cloud').configure(VECTOR_PINECONE_CONFIG).attach();
VectorSqlite.named('local').configure({ file: './data/vectors.db' }).attach();

// migrations/0002-products-large-model.ts
vectorMigrations.define({
  connection: 'products',
  version: 2,
  name: 'products-large-model',
  up: async (store) => {
    await store.createCollection('products_v2', { dimension: 3072, metric: 'cosine' });
    // embed the product texts again with the new model into products_v2
  },
});`,
      },
    ],
    nest: 'One client per store, its configuration read by hand; a new model is a script of its own.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`VectorHost` gives every store a non-critical health check, `vector-<name>`, and `vectorMetrics` counts its operations: `vector_operations_total` (`connection`, `op`, `result`: `ok`, `not-found`, `error`) and `vector_operation_duration_seconds`. A collection, an id, a vector or a filter is never a label. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`vectors.hook(...)`) is told when a store opens and closes, with how it was configured; a secret field (an API key) goes out as an HMAC digest.',
    examples: [
      {
        id: 'vector-operations',
        title: 'What a hook hears',
        intro:
          'A hook on the area, added in `main.ts` before the start; it hears the connection open at the start and close at the end. The memory store stands for the real one.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorMemory } from '@leyyo/vector'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [VectorHost],
  setup: () => {
// hide-end
vectors.hook({
  opened: (e) => {
    out('opened', { area: e.area, tech: e.tech, name: e.name, driver: e.driver });
  },
  closed: (e) => {
    out('closed', e.name);
  },
});
// hide-start
    VectorMemory.named('docs').configure({}).attach();
  },
});
await app.stop();
// hide-end`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each store; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A store the platform has no driver for gets one by extending `VectorBase`, with a setup of `VectorSetup`: the driver opens, closes and checks its client (`open`, `shut`, `check`), makes and removes collections from their shape, writes, reads, deletes and counts records, searches (`searchRecords`) and maps its library’s errors (`errorClassOf`). It turns its store’s score into the distance of the base, lower is closer, and says what it has (`metrics`, `hasFilter`, `hasMarkers`). `vectorDriverTool` gives the field and SQL names the drivers share, and `callSignal` the abort signal of each call, to hand to the library so a request that ran out of time ends too. The base gives it the checks of every call, the time limits, metrics, health and hooks. `vectorSuite` of `@leyyo/vector/testing/suite` is the shared suite every driver passes.',
    examples: [
      {
        id: 'vector-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `VectorMemory` is a complete one to read.',
        kind: 'code',
        code: `import { VectorBase, VectorSetup, VectorUnavailableError, type VectorErrorClass, type VectorMetric } from '@leyyo/vector';

export class VectorAcme extends VectorBase<AcmeClient, VectorAcmeOptions> {
  static create(name?: string): VectorSetup<VectorAcme, VectorAcmeOptions> { /* the setup */ }
  override readonly metrics: readonly VectorMetric[] = ['cosine', 'euclidean'];
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async check(client: AcmeClient): Promise<void> { /* the store answers */ }
  protected async makeCollection(client: AcmeClient, collection: string, shape: VectorCollectionShape): Promise<void> { /* ... */ }
  // existsCollection, removeCollection, upsertRecords, fetchRecords, deleteRecords, countRecords
  protected async searchRecords(client: AcmeClient, collection: string, query: VectorQuery, shape: VectorCollectionShape) {
    const hits = await client.search(collection, query, { signal: this.callSignal });
    return hits.map((h) => ({ id: h.id, distance: 1 - h.similarity, metadata: h.payload })); // lower is closer
  }
  protected errorClassOf(e: unknown): VectorErrorClass | undefined {
    return isConnectionLost(e) ? VectorUnavailableError : undefined;
  }
}`,
      },
    ],
    nest: 'A service of your own around the client; nothing it shares with the services of other stores.',
  },
];

/** The setup of a store connection, the same for every driver. */
export const VECTOR_SETUP: readonly { method: string; takes: string }[] = [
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
    takes: 'once: the service starts without the store; a probe opens it later',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
];

/** What a store does. */
export const VECTOR_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'vectors.get(name?), vectors.get(Class, name?)',
    does: 'the store of the name (`main` without one), typed by its class',
  },
  {
    member: 'createCollection(collection, { dimension, metric, fields })',
    does: 'a collection of vectors of one size, compared by one metric',
  },
  { member: 'hasCollection, dropCollection', does: 'whether a collection exists; removes it' },
  { member: 'upsert(collection, records)', does: 'records of an id, a vector and metadata' },
  { member: 'get(collection, ids)', does: 'records by id, those found' },
  { member: 'delete(collection, ids)', does: 'removes records by id' },
  {
    member: 'query(collection, { vector, limit, filter, includeVectors })',
    does: 'the closest records that match, with their distance, closest first',
  },
  { member: 'count(collection)', does: 'how many records the collection holds' },
  {
    member: 'metrics, hasFilter',
    does: 'what the store has, asked before a collection or a query',
  },
  {
    member: 'hasMarkers, getMarker, setMarkerIf',
    does: 'small keyed texts written atomically, for leases',
  },
  { member: 'ping()', does: 'answers when the store does; the health check uses it' },
  {
    member: 'native, mapError(e, op?)',
    does: 'the library’s client; its errors as the classes of the area',
  },
];
