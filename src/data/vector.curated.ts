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
    level: 'build',
    label: 'A store, a collection and the closest records',
    summary:
      "A vector store keeps records of an id, a vector (an embedding a model made of a text, an image, a product) and metadata, and finds the records closest to a vector: the articles nearest a question, the products like the one on the screen. It is set up once in `main.ts` with its driver, `VectorQdrant.configure(VECTOR_QDRANT_CONFIG).attach()`; `VectorHost` checks its config at the start, opens it on its first call (or at the start with `eager: true`, `VECTOR_QDRANT_EAGER`, `VECTOR_EAGER`, which wins; the memory store opens at the start unless `eager: false`) and closes it at the end. Until then no library is loaded and readiness answers `UP` with `connection: 'idle'`, so a wrong secret or a store that is down shows on that first call; `.native` before it throws `leyyo.vector.not-open`. The client itself is at the driver’s `/sdk` entry (`import { qdrant } from '@leyyo/vector-qdrant/sdk'`), no longer at its main entry. A collection has a `dimension` (that of the model), a `metric` and the metadata `fields` it filters on. `upsert` writes records, `query` answers the `limit` closest ones with their distance, closest first, `get` (a record with its vector and metadata), `delete` and `count` do what they say. Why a base of its own and not a feature of the document store or of SQL: collections with a dimension and a metric, similarity queries and distances differ from both (vector-mono’s design, decision 2), and full-text search stays in the search area, since “which words match” and “what is close in meaning” are different questions. The vectors themselves come from the application or a model; the store never makes them.",
    examples: [
      {
        id: 'vector-connect',
        title: '“Bikes like this one” under the bike page',
        intro:
          'The product owner wanted a row of similar bikes under every bike page, and tags were not enough: a “trail” e-bike and a “mountain” bike look nothing alike in tags. Each bike now has a vector, three numbers here for how much it is a city bike, a mountain bike and electric; a real model gives 768 or 1536. When a bike is sold it leaves the store too. The memory store of `@leyyo/vector` stands for Qdrant; the same code runs on every driver.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorMemory, vectors } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: in production VectorQdrant.configure(VECTOR_QDRANT_CONFIG)
function main(): void {
  VectorMemory.configure({});
}
const app = await testKit.app({ classes: [VectorHost], setup: main }); // hide

// src/fleet/bike-vectors.ts: the collection has the model's dimension and the fields it filters on
const store = vectors.get();
await store.createCollection('bikes', { dimension: 3, metric: 'cosine', fields: { shop: 'string', hourlyEur: 'number' } });
await store.upsert('bikes', [
  { id: 'b-17', vector: [0.1, 0.9, 0.0], metadata: { shop: 'kadikoy', hourlyEur: 9 } }, // Trail Blazer
  { id: 'b-21', vector: [0.9, 0.1, 0.0], metadata: { shop: 'moda', hourlyEur: 6 } }, // City Glide
  { id: 'b-30', vector: [0.2, 0.7, 0.8], metadata: { shop: 'moda', hourlyEur: 14 } }, // Volt Trail
  { id: 'b-44', vector: [0.8, 0.0, 0.7], metadata: { shop: 'besiktas', hourlyEur: 12 } }, // Volt City
]);

// src/fleet/similar-bikes.controller.ts: closest first, with the distance
const onScreen = [0.15, 0.85, 0.1]; // a mountain bike, a little electric
const similar = await store.query('bikes', { vector: onScreen, limit: 3 });
out('similar', similar.map((m) => \`\${m.id} \${m.distance.toFixed(3)} \${m.metadata.shop}\`));

// src/fleet/retire-bike.listener.ts: City Glide is sold
await store.delete('bikes', ['b-21']);
out('count', await store.count('bikes'));
await app.stop(); // hide`,
      },
    ],
    nest: 'No vector module: the client of Qdrant, Pinecone or pgvector as a provider, each with its own calls, its own filters and its own form of score (a similarity here, a distance there).',
  },
  {
    id: 'metrics',
    level: 'build',
    label: 'Distances: one form on every store',
    summary:
      'A collection compares vectors by one `metric`: `cosine` (the angle, the usual choice for text embeddings), `euclidean` (the straight distance) or `dot` (the dot product, for vectors a model normalizes). Stores answer in different forms, a similarity where higher is closer, a distance where lower is; the base turns every answer into a distance, lower is closer: `cosine` is `1 - cosine similarity`, `euclidean` the L2 distance, `dot` the negative dot product. So a threshold (`distance < 0.2`) means the same on Qdrant and on pgvector. A store without a metric refuses the collection (`leyyo.vector.unsupported-metric`): sqlite-vec has no dot product. Why convert instead of passing the store’s own score: a threshold such as “similar enough below 0.2” is business logic, and it should not change meaning, or direction, when the store changes (vector-mono’s design, decision 3: pgvector’s form for all).',
    examples: [
      {
        id: 'vector-metrics',
        title: 'Which metric for the bike vectors?',
        intro:
          'The team was not sure which metric to pick, so they put the same three bikes under each and asked the same question. The order is often the same; the numbers are not, and on every one of them lower is closer.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorMemory, vectors } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}); } }); // hide
// scripts/compare-metrics.ts
const store = vectors.get();
const bikes = [
  { id: 'b-17', vector: [0.1, 0.9, 0.0] },
  { id: 'b-30', vector: [0.2, 0.7, 0.8] },
  { id: 'b-44', vector: [0.8, 0.0, 0.7] },
];

for (const metric of ['cosine', 'euclidean', 'dot'] as const) {
  await store.createCollection(\`bikes_\${metric}\`, { dimension: 3, metric }); // the metric is the collection's, for good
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
    level: 'build',
    label: 'The closest, among those that match',
    summary:
      'A query may take a `filter` on the metadata fields of the collection: conditions joined with AND, with `eq`, `not-eq`, `gt`, `gte`, `lt`, `lte`, `in` and `not-in`, on `string`, `number` and `boolean` fields. The store filters before it ranks, so `limit: 3` gives three matching records, never three records of which some are then dropped. A field must be declared in the collection’s `fields`; a store that cannot filter at all says so in `hasFilter` and refuses a filter instead of ignoring it (the memory store filters: `hasFilter` is `true`). Matches carry their vectors only when `includeVectors` asks. Why filter before ranking: a store that ranks first and drops afterwards answers two bikes when you asked for three, or none, and the page looks broken for no reason the rider can see.',
    examples: [
      {
        id: 'vector-filters',
        title: 'Similar bikes, but only at a shop near me and under 13 €',
        intro:
          'A rider in Moda does not want a similar bike in Kadikoy. The similar row now takes the shops near the rider and a price cap; the store filters first and then ranks, so two asked are two given.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorMemory, vectors } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}); } }); // hide
await vectors.get().createCollection('bikes', { dimension: 3, fields: { shop: 'string', hourlyEur: 'number', isElectric: 'boolean' } }); // hide
// hide-start
await vectors.get().upsert('bikes', [
  { id: 'b-17', vector: [0.1, 0.9, 0.0], metadata: { shop: 'kadikoy', hourlyEur: 9, isElectric: false } },
  { id: 'b-21', vector: [0.9, 0.1, 0.0], metadata: { shop: 'moda', hourlyEur: 6, isElectric: false } },
  { id: 'b-30', vector: [0.2, 0.7, 0.8], metadata: { shop: 'moda', hourlyEur: 14, isElectric: true } },
  { id: 'b-44', vector: [0.8, 0.0, 0.7], metadata: { shop: 'besiktas', hourlyEur: 12, isElectric: true } },
  { id: 'b-52', vector: [0.3, 0.8, 0.1], metadata: { shop: 'besiktas', hourlyEur: 8, isElectric: false } },
]);
// hide-end
// src/fleet/similar-bikes.controller.ts
const similar = await vectors.get().query('bikes', {
  vector: [0.15, 0.85, 0.1],
  limit: 2,
  filter: [
    { name: 'shop', op: 'in', values: ['moda', 'besiktas'] }, // the shops near the rider
    { name: 'hourlyEur', op: 'lt', values: [13] },
  ],
  includeVectors: true, // only when asked; vectors are large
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
    level: 'scale',
    label: 'What a call is checked for, and where',
    summary:
      'A call is checked in two places. The base checks its shape before anything is sent, a developer error on every driver: a `limit` outside 1 to 1000 (`Invalid query: the limit is an integer from 1 to 1000`), an id given twice in one `upsert` (`A record id is given twice`), a collection name that is not snake_case of 3 to 45 characters (`Bikes`), a vector that is no plain list of numbers. What the collection is (its dimension, its fields) is known to the store, since another process may have made it; a vector of another dimension or a filter on a field it did not declare is `VectorQueryError` (the memory store adds a `reason`: `wrong-dimension`, `undeclared-field`), the same class on every driver, instead of a different message from each library or a silent wrong answer. The metric is the collection’s and never changes; a new model with another dimension is a new collection, filled by a migration.',
    examples: [
      {
        id: 'vector-checks',
        title: 'The embedding model changed, and the store said so',
        intro:
          'Someone upgraded the embedding model in a config change, and the new vectors had another length. Before, one store accepted them and answered nonsense for weeks. Now the store refuses a vector of the wrong dimension with the same class on every driver, and the reason in its params.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorMemory, VectorQueryError, vectors } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}); } }); // hide
await vectors.get().createCollection('bikes', { dimension: 3, fields: { shop: 'string' } }); // made for the old model
// src/fleet/bike-vectors.listener.ts: a bike saved, embedded by the new model
try {
  await vectors.get().upsert('bikes', [{ id: 'b-1', vector: [0.1, 0.2, 0.3, 0.4] }]);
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
    level: 'scale',
    label: 'In the process: SQLite with sqlite-vec',
    summary:
      '`@leyyo/vector-sqlite` keeps the collections in SQLite with the sqlite-vec extension, on the `node:sqlite` of `@leyyo/sql-sqlite`: a file, or `:memory:` for tests and for data rebuilt at the start, nothing to run beside the service. Queries are exact and filters run on the JSON of the metadata. LanceDB and Faiss run in the process too. The same calls as on a server; only the metrics differ, and the store says which it has before a collection is made (`cosine` and `euclidean`): a `dot` collection is refused with `This vector store has no collections of this metric`.',
    examples: [
      {
        id: 'vector-sqlite',
        title: 'Similar bikes on a laptop, with nothing to run',
        intro:
          'A developer working on the similar row offline does not want Qdrant on the laptop. SQLite with sqlite-vec runs in the process; the store says which metrics it has before a collection is made.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, vectors } from '@leyyo/vector';
import { VectorSqlite } from '@leyyo/vector-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  VectorSqlite.configure({ file: ':memory:' }); // VECTOR_SQLITE_FILE, or SQL_SQLITE_FILE
}
const app = await testKit.app({ classes: [VectorHost], setup: main }); // hide

// src/fleet/bike-vectors.ts
const store = vectors.get();
out('metrics', store.metrics); // no dot product here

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
    level: 'scale',
    label: 'A store in a service, with the model that embeds',
    summary:
      '`@InjectVector(name)` gives a service the store of a name; `@InjectVector(VectorQdrant, name)` typed by its class, so `native` is the library’s client once the store is open. The store keeps vectors; making them is the work of a model (an embeddings API of `@leyyo/llm`, or one in the process), called by the service when a record is written and when a question comes. The service below stands in a word-count model for a real one, so the example runs without a key; what it shows is where each call goes.',
    examples: [
      {
        id: 'vector-inject',
        title: '“I came back late, what is the fee?”: help by meaning',
        intro:
          'Riders ask the help box in their own words, and the keyword search kept missing. The help service embeds each article once and each question as it comes, then asks the store for the closest article. `embed` stands for a real model and is hidden: it only marks which of a few words a text has, so the page runs without a key.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectVector, VectorHost, VectorMemory, type VectorBase } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const WORDS = ['return', 'late', 'fee', 'battery', 'charge', 'helmet', 'child'];
const embed = async (text: string) => WORDS.map((w) => (text.toLowerCase().includes(w) ? 1 : 0));
// hide-end
// src/help/help-search.service.ts
@Injectable()
class HelpSearch {
  @InjectVector('help')
  accessor help!: VectorBase; // VectorPostgres.named('help') in production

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

// src/main.ts
function main(): void {
  VectorMemory.create('help').configure({});
}
// hide-start
const app = await testKit.app({ classes: [VectorHost, HelpSearch], setup: main });
const helpSearch = app.get(HelpSearch);
await helpSearch.load({
  'a-1': 'The fee when you return a bike late',
  'a-2': 'How long an e-bike battery takes to charge',
  'a-3': 'A helmet for a child',
});
// hide-end

// src/help/help.controller.ts
out('late', await helpSearch.ask('I came back two hours late, what is the fee?'));
out('battery', await helpSearch.ask('how do I charge the battery'));
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; the model and the store wired by hand in each service.',
  },
  {
    id: 'langchain',
    level: 'scale',
    label: 'LangChain on any store',
    summary:
      '`@leyyo/vector-langchain` gives LangChain a vector store over any Leyyo store, so retrievers and chains run on the driver the service already set up: `new LangChainVectorStore(embeddings, { store, collection })`. A document is a record: its id (or a new UUID), its embedding, its metadata and its text in the field `textKey` (`text`); metadata that is not a flat text, number or boolean is left out. A filter is a Leyyo filter, and the score of a match is its distance, lower is closer. Why an adapter and not a driver: LangChain is a way to use a store, not a store, so it sits over any of them (vector-mono’s design, decision 6).',
    examples: [
      {
        id: 'vector-langchain',
        title: 'The support bot’s retriever, on the store the service already has',
        intro:
          'The support bot was built with LangChain and its own Qdrant setup, beside the one the service had. Now its retriever runs on the store the service set up. Any object with `embedDocuments` and `embedQuery` is a LangChain embeddings; the word model again (hidden) stands for a real one.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorMemory, vectors } from '@leyyo/vector';
import { LangChainVectorStore } from '@leyyo/vector-langchain';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const WORDS = ['return', 'late', 'fee', 'battery', 'charge', 'helmet'];
const one = (text: string) => WORDS.map((w) => (text.toLowerCase().includes(w) ? 1 : 0));
const embeddings = { embedDocuments: async (texts: string[]) => texts.map(one), embedQuery: async (text: string) => one(text) };
const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}); } }); // hide
await vectors.get().createCollection('help', { dimension: 6, fields: { text: 'string', lang: 'string' } });
// hide-end
// src/bot/retriever.ts
const store = new LangChainVectorStore(embeddings, { collection: 'help' }); // the store of the service
await store.addDocuments(
  [
    { pageContent: 'The fee when you return a bike late', metadata: { lang: 'en' } },
    { pageContent: 'How long a battery takes to charge', metadata: { lang: 'en' } },
  ],
  { ids: ['a-1', 'a-2'] },
);

const [[doc, distance]] = await store.similaritySearchWithScore('battery charge', 1);
out('text', doc.pageContent);
out('distance', distance); // a distance: lower is closer
await app.stop(); // hide`,
      },
    ],
    nest: 'A LangChain integration per store (`@langchain/qdrant`, `@langchain/pinecone`, ...), each with its own setup beside the one the service has.',
  },
  {
    id: 'markers',
    principles: ['single-source'],
    level: 'scale',
    label: 'Markers: leases and locks in the store',
    summary:
      'A marker is a small keyed text the driver keeps beside the collections, for leases and locks across pods: a re-embedding with a new model that only one pod may run, the history of migrations. `setMarkerIf(key, expected, next)` writes only while the marker holds `expected` (`undefined`: while it is missing), atomically; a write that lost answers `false`, and writing `undefined` over the value it holds removes it (`getMarker` then answers `undefined`). PostgreSQL, SQLite, MongoDB, Couchbase and Redis write them in their own atomic way; Pinecone, Qdrant, Milvus, Weaviate, Chroma, LanceDB and S3 Vectors have no conditional write, so `hasMarkers` is `false` there and a marker is refused, never faked. (It is called a marker, not a record, because a record is the vector row here.)',
    examples: [
      {
        id: 'vector-markers',
        title: 'Re-embedding the catalog, paid for once',
        intro:
          'Re-embedding the whole catalog with a new model costs real money per call, and on the first try three pods did it at the same time. Now the job takes a lease kept beside the collections; one pod runs it, the others are told no.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorMemory, vectors } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}); } }); // hide
// src/catalog/re-embed.job.ts
const lease = 'lease:re-embed';

async function tryReEmbed(pod: string): Promise<boolean> {
  // Written only while nobody holds it; atomic in the store's own way
  return vectors.get().setMarkerIf(lease, undefined, \`\${pod}|2026-11-22T11:00:00Z\`);
}

const [podA, podB] = await Promise.all([tryReEmbed('pod-a'), tryReEmbed('pod-b')]);
out('pod-a', podA);
out('pod-b', podB);
out('holder', await vectors.get().getMarker(lease));

const released = await vectors.get().setMarkerIf(lease, 'pod-a|2026-11-22T11:00:00Z', undefined); // done
out('released', released);
await app.stop(); // hide`,
      },
    ],
    nest: 'A lock in another store, or none: two pods re-embedding at once each pay the model for the whole set.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'scale',
    label: 'The errors of a store, and a store it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes: a store that cannot be reached is `VectorUnavailableError` (503) and marks the connection down; a call that ran out of its time `VectorTimeoutError` (504, `timeoutMs`, 5 minutes by default, its request aborted too); a rate limit `VectorQuotaError` (429), common on the cloud stores; refused credentials `VectorAuthenticationError`; a call the store could not run `VectorQueryError`; anything else `VectorDatabaseError`. `.optional()` lets the service start without the store: the features that need it answer 503 while the rest works. `VectorQdrant.named('docs').configure(VECTOR_QDRANT_CONFIG).optional()` is logged once when it is down as it opens (at the start when eager, else at its first call), probed in the background, its calls fail at once with `VectorUnavailableError` until it is back, and its health check says `required: false`. A driver built on another connection speaks the area’s errors too: `connect` of `@leyyo/vector-redis` against a server that is away fails with `VectorUnavailableError`, never with the error of the cache connection below it or of the library, so one `catch` covers every driver.",
    examples: [
      {
        id: 'vector-errors',
        title: 'Qdrant is down; the bike page is not',
        intro:
          'Qdrant restarted during a node upgrade. The similar row answered a quick 503 and the bike page simply left it out; renting went on. A hidden line closes the connection to stand for the lost one.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorMemory, VectorUnavailableError, vectors } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}); } }); // hide
await vectors.get().createCollection('bikes', { dimension: 3 }); // hide
await vectors.get().close(); // hide
// src/fleet/similar-bikes.controller.ts
try {
  await vectors.get().query('bikes', { vector: [0.1, 0.9, 0], limit: 3 });
} catch (e) {
  if (e instanceof VectorUnavailableError) out('503', e.message); // at once, no network timeout
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each client throws its own errors, mapped by hand; a Pinecone rate limit and a Qdrant timeout look nothing alike.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The drivers, and new models by migrations',
    summary:
      'Vector databases that run as servers (Qdrant, Milvus, Weaviate, Chroma), the vector search of a database the service already has (pgvector on PostgreSQL, Atlas Vector Search on MongoDB, the vector indexes of Couchbase 8, the Redis Query Engine), the cloud ones (Pinecone, Amazon S3 Vectors) and the ones in the process (SQLite with sqlite-vec, LanceDB, Faiss). A driver on a database falls back to that database’s keys (secrets excepted) and shares a connection the service attached already when its parameters match. A new embedding model means a new dimension, so a new collection: a step of `@leyyo/vector-migrate` makes it and embeds the texts again, under a lease marker, or from a task on a store without markers.',
    examples: [
      {
        id: 'vector-drivers',
        title: 'Four stores, and a bigger model by migration',
        intro:
          'Help articles on Qdrant, product vectors in the PostgreSQL the shop already has, a cloud index on Pinecone and a local file for the offline app. When the products moved to a larger model (3072 dimensions), a migration made the new collection and embedded the texts again, once.',
        kind: 'code',
        code: `// src/main.ts
import { VECTOR_PINECONE_CONFIG, VectorPinecone } from '@leyyo/vector-pinecone';
import { VECTOR_POSTGRES_CONFIG, VectorPostgres } from '@leyyo/vector-postgres';
import { VECTOR_QDRANT_CONFIG, VectorQdrant } from '@leyyo/vector-qdrant';
import { VectorSqlite } from '@leyyo/vector-sqlite';

VectorQdrant.named('docs').configure(VECTOR_QDRANT_CONFIG); // VECTOR_QDRANT_DOCS_URL, _API_KEY
VectorPostgres.named('products').configure(VECTOR_POSTGRES_CONFIG); // falls back to SQL_POSTGRES_*, shares its pool
VectorPinecone.named('cloud').configure(VECTOR_PINECONE_CONFIG);
VectorSqlite.named('local').configure({ file: './data/vectors.db' });

// src/migrations/0002-products-large-model.ts
import { vectorMigrations } from '@leyyo/vector-migrate';

vectorMigrations.define({
  connection: 'products',
  version: 2,
  name: 'products-large-model',
  up: async (store) => {
    await store.createCollection('products_v2', { dimension: 3072, metric: 'cosine' }); // a new model, a new collection
    // embed the product texts again with the new model into products_v2
  },
});`,
      },
    ],
    nest: 'One client per store, its configuration read by hand; a new model is a script of its own.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      '`connectionScope` of the options (`VectorConnectionScope`, a literal whose values `VectorConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when a store is eager, else on its first call) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `store.connectionScope` tells the scope, once the config is loaded for a store that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (`VectorMemory` included); `request` on one is the developer error `leyyo.vector.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when it opens: a `process` store is still left for its first call unless it is eager. A store of the `request` scope never opens at start, also on a driver that opens at start by default: `eager: true` in its options, or `VECTOR_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.vector.eager-request`, at `.attach()` for options in code or at start for a config, and `VECTOR_EAGER=true` fails the start with it too while such a store is attached.',
    examples: [
      {
        id: 'vector-connection-scope',
        title: 'The help-article store with one client per request, refused',
        intro:
          'The store of help articles is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it.',
        source: 'vector-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { VectorConnectionScopeItems, VectorHost, VectorMemory, vectors } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', VectorConnectionScopeItems);
const app = await testKit.app({ classes: [VectorHost], setup: () => { VectorMemory.configure({}); } }); // hide
out('connectionScope', vectors.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => VectorMemory.create('edge').configure({ connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'A vector client made in a provider lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`VectorHost` gives every store a non-critical health check, `vector-<name>` (`UP` with `connection: 'idle'` before it opens, without opening it), and `vectorMetrics` counts its operations: `vector_operations_total` (`connection`, `op`, `result`: `ok`, `not-found`, `error`) and `vector_operation_duration_seconds`. A collection, an id, a vector or a filter is never a label. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`vectors.hook(...)`) is told when a store opens and closes, with how it was configured; a secret field (an API key) goes out as an HMAC digest.",
    examples: [
      {
        id: 'vector-operations',
        title: 'Who connects to the help store, and how',
        intro:
          'Security asked which services hold a key to the vector stores. A hook in `main.ts` hears each store open (at the start when eager, else at its first call) and close at the end, with its API key as a digest; here it prints what it hears. The memory store stands for the real one and opens at the start by default.',
        kind: 'run',
        logs: false,
        code: `import { VectorHost, VectorMemory, vectors } from '@leyyo/vector';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  vectors.hook({
    opened: (e) => {
      out('opened', { area: e.area, tech: e.tech, name: e.name, driver: e.driver });
    },
    closed: (e) => {
      out('closed', e.name);
    },
  });
  VectorMemory.named('docs').configure({});
}
// hide-start
const app = await testKit.app({ classes: [VectorHost], setup: main });
await app.stop();
// hide-end`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each store; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A store the platform has no driver for gets one by extending `VectorBase`, with a setup of `VectorSetup`: the driver opens, closes and checks its client (`open`, `shut`, `check`), makes and removes collections from their shape, writes, reads, deletes and counts records, searches (`searchRecords`) and maps its library’s errors (`errorClassOf`). It turns its store’s score into the distance of the base, lower is closer, and says what it has (`metrics`, `hasFilter`, `hasMarkers`). `vectorDriverTool` gives the field and SQL names the drivers share, and `callSignal` the abort signal of each call, to hand to the library so a request that ran out of time ends too. The base gives it the checks of every call, the time limits, metrics, health and hooks. `vectorSuite` of `@leyyo/vector-testing` is the shared suite every driver passes. Why a shared suite: it is the contract written as tests, so a new store answers distances, filters and missing ids like the others, and a service that changes stores keeps its thresholds. A driver says in `static defaultEager` whether its stores open at the start when neither their `eager` nor the area’s key decides: `false` on `VectorBase`, `true` on `VectorMemory`, which opens nothing real.',
    examples: [
      {
        id: 'vector-own-driver',
        title: 'Acme’s vector service, as a driver',
        intro:
          'A partner runs a hosted vector service, Acme, that answers a similarity where higher is closer. The driver writes only what is about Acme and turns the similarity into a distance; `VectorMemory` is a complete one to read. Its test runs the shared suite against a real Acme account.',
        kind: 'code',
        code: `// src/acme/vector-acme.ts
import { VectorBase, type VectorSetup, VectorUnavailableError, type VectorCollectionShape, type VectorErrorClass, type VectorMetric, type VectorQuery } from '@leyyo/vector';
import { AcmeClient, isConnectionLost, type AcmeOptions } from 'acme-vectors';

export interface VectorAcmeOptions extends AcmeOptions {}

export class VectorAcme extends VectorBase<AcmeClient, VectorAcmeOptions> {
  static create(name?: string): VectorSetup<VectorAcme, VectorAcmeOptions> { /* the setup */ }
  override readonly metrics: readonly VectorMetric[] = ['cosine', 'euclidean']; // no dot product
  protected async open(): Promise<AcmeClient> {
    return new AcmeClient(this.options());
  }
  protected async shut(client: AcmeClient): Promise<void> {
    await client.close();
  }
  protected async check(client: AcmeClient): Promise<void> { /* the store answers */ }
  protected async makeCollection(client: AcmeClient, collection: string, shape: VectorCollectionShape): Promise<void> { /* ... */ }
  // existsCollection, removeCollection, upsertRecords, fetchRecords, deleteRecords, countRecords
  protected async searchRecords(client: AcmeClient, collection: string, query: VectorQuery, shape: VectorCollectionShape) {
    const hits = await client.search(collection, query, { signal: this.callSignal }); // ends with the call's time limit
    return hits.map((h) => ({ id: h.id, distance: 1 - h.similarity, metadata: h.payload })); // lower is closer
  }
  protected errorClassOf(e: unknown): VectorErrorClass | undefined {
    return isConnectionLost(e) ? VectorUnavailableError : undefined; // the rest: VectorDatabaseError
  }
}

// test/acme.test.ts: the contract every driver passes
import { vectorSuite } from '@leyyo/vector-testing';

vectorSuite(3, () => VectorAcme.create().configure({ url: process.env.VECTOR_ACME_URL! }));`,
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
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap when `eager` (the memory store by default), else on its first call',
  },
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
    does: 'the library’s client once open (before, `leyyo.vector.not-open`); its errors as the classes of the area',
  },
];
