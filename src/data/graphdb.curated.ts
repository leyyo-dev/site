/**
 * The graph database page (`/graphdb/`), in four parts: a connection, nodes and edges,
 * traversals and shortest paths, queries in the database's own language; constraints,
 * transactions, records for leases, a service injected, time limits and the HTTP drivers, the
 * errors, the drivers and migrations, health and hooks; a driver of your own. The examples run on
 * `GraphdbMemory` of `@leyyo/graphdb/testing` (nothing to install) through its `MemoryGraph`; the
 * memory graph runs no query language, so the queries are shown in the language of each database.
 * Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate graphdb` (`commands/examples.cjs`); its outputs go into
 * `graphdb.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`). Each example starts from a
 * moment of a Velo developer (a route planner, a sign-up that ran twice, a nightly job) told in its
 * intro and shows the code where it lives, with its file name; the test kit is hidden (`// hide`);
 * edge cases and misuse errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const GRAPHDB_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A connection, nodes and edges',
    summary:
      "A graph database keeps nodes (a person, a station, a bike) with labels and properties, and edges between them with a type and properties (`KNOWS`, `ROUTE { km: 2.4 }`). A question that follows links (who rode with whom, which stations connect, what a user may reach through their groups) is a walk over edges, not a join of tables. A connection is set up once in `main.ts` with its driver, `GraphdbNeo4j.configure(GRAPHDB_NEO4J_CONFIG).attach()`; `GraphHost` checks its config at the start, opens it on its first call (or at the start with `eager: true`, `GRAPHDB_NEO4J_EAGER`, `GRAPHDB_EAGER`, which wins; the memory graph opens at the start unless `eager: false`) and closes it at the end. Until then no library is loaded and readiness answers `UP` with `connection: 'idle'`, so a wrong password or a server that is down shows on that first call; `.native` before it throws `leyyo.graphdb.not-open`. The library itself is at the driver’s `/sdk` entry (`import { neo4j } from '@leyyo/graphdb-neo4j/sdk'`), no longer at its main entry. Code runs queries in the database’s own language with `execute`; the memory graph of the tests runs none, and offers the graph itself (`native`, a `MemoryGraph`) to build and walk; `getNode` of an id it does not hold is `GraphQueryError` (`No node n404 in the memory graph`). Why `execute` in the database’s own language and no common graph API: Cypher, AQL, Gremlin and DQL differ in what they can say, and a common subset would lose the very walks you picked a graph database for (decision 2 of graphdb-mono’s design).",
    examples: [
      {
        id: 'graphdb-connect',
        title: 'Is the station map a graph? Drawing it before buying anything',
        intro:
          'Before the team asked for a Neo4j server, they drew the station map in the memory graph to see whether a graph helps at all. `MemoryGraph` is the `native` of `GraphdbMemory` and lives in the process; on Neo4j the same nodes and edges are a `CREATE`, on ArangoDB an insert.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: the memory graph for the sketch, GraphdbNeo4j.configure(GRAPHDB_NEO4J_CONFIG) later
function main(): void {
  GraphdbMemory.configure({});
}
const app = await testKit.app({ classes: [GraphHost], setup: main }); // hide

// scripts/station-map.ts: three stations on the coast, and the routes between them
const map = graphs.get(GraphdbMemory).native;
const kadikoy = map.addNode('Station', { name: 'Kadikoy', docks: 20 });
const moda = map.addNode('Station', { name: 'Moda', docks: 12 });
const fener = map.addNode(['Station', 'Coastal'], { name: 'Fenerbahce', docks: 16 }); // two labels
map.addEdge('ROUTE', kadikoy.id, moda.id, { km: 1.4 });
map.addEdge('ROUTE', moda.id, fener.id, { km: 2.1 });

const coastal = map.findNodes({ label: 'Coastal' });
out('coastal', coastal.map((n) => n.properties.name));
const fromKadikoy = map.findEdges({ from: kadikoy.id });
out('from kadikoy', fromKadikoy.map((e) => \`\${map.getNode(e.to).properties.name} \${e.properties.km} km\`));
await app.stop(); // hide`,
      },
    ],
    nest: 'No module for graph databases: `neo4j-driver` or `arangojs` as a provider, each with its own session, its own result type and its own errors.',
  },
  {
    id: 'walks',
    level: 'build',
    label: 'Neighbours, walks and the shortest path',
    summary:
      "What a graph is for: the neighbours of a node over edges of a type and a direction (`out`, `in`, `both`), the nodes within a depth (friends of friends, the stations two rides away), and the shortest path between two nodes. In a database each is one query (`MATCH p = shortestPath(...)` in Cypher, `FOR v IN 1..2 OUTBOUND` in AQL, `repeat(out()).times(2)` in Gremlin); the memory graph walks its own nodes the same way (Ada’s neighbours over `RODE_WITH` with `direction: 'out'` are only Bora, with `both` Bora and Deniz), so a test builds the graph a service expects and checks what the walk finds.",
    examples: [
      {
        id: 'graphdb-walks',
        title: '“Riders you may know”: two rides away',
        intro:
          'The product owner wants a “ride with friends” feature: people a rider shared a ride with, people two rides away, and how far apart two riders are. In SQL that is a join per step; in a graph it is a walk. The walk below runs in the memory graph; on Neo4j it is one `MATCH`.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [GraphHost], setup: () => { GraphdbMemory.configure({}); } }); // hide
// scripts/rides.ts: five riders and the rides they shared
const rides = graphs.get(GraphdbMemory).native;
const [ada, bora, cem, deniz, ece] = ['Ada', 'Bora', 'Cem', 'Deniz', 'Ece'].map((name) => rides.addNode('Rider', { name }));
rides.addEdge('RODE_WITH', ada.id, bora.id, { on: '2026-11-20' });
rides.addEdge('RODE_WITH', bora.id, cem.id, { on: '2026-11-21' });
rides.addEdge('RODE_WITH', cem.id, ece.id, { on: '2026-11-21' });
rides.addEdge('RODE_WITH', deniz.id, ada.id, { on: '2026-11-22' });

// A shared ride has no direction: Deniz invited Ada, they still rode together
const rodeWith = { type: 'RODE_WITH', direction: 'both' } as const;

const friends = rides.neighbors(ada.id, rodeWith);
out('friends', friends.map((n) => n.properties.name));
const nearby = rides.traverse(ada.id, { ...rodeWith, maxDepth: 2 });
out('within two rides', nearby.map((n) => n.properties.name));
const path = rides.shortestPath(ada.id, ece.id, rodeWith) ?? [];
out('ada to ece', path.map((n) => n.properties.name));
await app.stop(); // hide`,
      },
    ],
    nest: 'A walk written in the language of the database the module wraps; a test needs that database, or mocks its driver.',
  },
  {
    id: 'queries',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'Queries in the database’s own language',
    summary:
      '`execute(query, params)` runs one query in the language of the database (Cypher on Neo4j, Memgraph and Neptune; AQL on ArangoDB; DQL on Dgraph; SQL, Cypher or Gremlin on ArcadeDB; Gremlin on any Gremlin Server) and answers `{ rows }`. The base does not translate: each language keeps what it is good at. Values are named parameters, never pasted into the text, on every driver. What is the same is the connection, the parameters, the time limits, the transactions, the records and the errors. The price of no translation is that moving from Neo4j to ArangoDB means rewriting the queries; the rest of the service (setup, errors, records, health) stays. On Dgraph (graphdb-dgraph 2.0.22) `execute` also writes: an upsert block or a mutation block of RDF N-Quads, as Dgraph’s `/mutate` takes them, runs as a write committed at once, and its row is the JSON of the upsert’s query with, under `uids`, the uids of the blank nodes it created (empty when the upsert found the node and wrote nothing).',
    examples: [
      {
        id: 'graphdb-queries',
        title: 'Stations two routes away, in the words of each database',
        intro:
          'The route planner asks one question: which stations can I reach in two hops from here? Here is that question on each kind of database Velo has tried; the station name is a parameter in every one of them, never pasted into the text.',
        kind: 'code',
        code: `// src/routes/reachable.ts
import { graphs } from '@leyyo/graphdb';

export async function reachableFrom(name: string) {
  // Neo4j, Memgraph, Neptune: Cypher
  await graphs.get('stations').execute(
    'MATCH (:Station { name: $name })-[:ROUTE*1..2]->(s:Station) RETURN DISTINCT s.name AS name',
    { name },
  );
  // ArangoDB: AQL
  await graphs.get('stations').execute(
    'FOR s IN Station FILTER s.name == @name FOR v IN 1..2 OUTBOUND s ROUTE RETURN DISTINCT v.name',
    { name },
  );
  // A Gremlin Server (JanusGraph, Cosmos DB): Gremlin
  await graphs.get('stations').execute(
    "g.V().has('Station', 'name', name).repeat(out('ROUTE')).times(2).emit().dedup().values('name')",
    { name },
  );
  // Dgraph: DQL, whose variables start with $
  await graphs.get('stations').execute(
    'query q($name: string) { s(func: eq(name, $name)) { route { name route { name } } } }',
    { $name: name },
  );
}`,
      },
    ],
    nest: 'Each client runs its own language with its own parameters and result type (`Record` of neo4j-driver, a cursor of arangojs, a traversal of gremlin).',
  },
  {
    id: 'constraints',
    level: 'scale',
    label: 'Unique constraints, and the conflict they raise',
    summary:
      'A unique constraint of a label and a property (one station per name, one person per email) is made once, by a migration, and the database then refuses a second node with the same value: `GraphConstraintError` (409) on every driver, never a code of Neo4j or an error number of ArangoDB. `GraphConflictError` (409) is the other kind: two transactions that changed the same node, one of which the database stopped (a deadlock, a write conflict); it is worth one retry. The memory graph keeps unique constraints too, so a test of the code that handles the conflict needs no server.',
    examples: [
      {
        id: 'graphdb-constraints',
        title: 'A rider who tapped “sign up” twice',
        intro:
          'A rider on a slow network tapped “sign up” twice, and the social graph got two Adas with one e-mail. Now a unique constraint keeps one rider per e-mail: the second write is a `GraphConstraintError`, answered as a 409, and the first rider stays. On Neo4j a migration makes the constraint; the memory graph takes it with `addUnique`, so the handling is tested without a server.',
        kind: 'run',
        logs: false,
        code: `import { GraphConstraintError, GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [GraphHost], setup: () => { GraphdbMemory.configure({}); } }); // hide
// src/riders/sign-up.service.ts
const social = graphs.get(GraphdbMemory).native;

function signUp(name: string, email: string): void {
  try {
    social.addNode('Rider', { name, email });
  } catch (e) {
    if (!(e instanceof GraphConstraintError)) throw e;
    out('409', e.message); // the second tap: the rider already exists
  }
}

// On Neo4j a migration does this once: CREATE CONSTRAINT FOR (r:Rider) REQUIRE r.email IS UNIQUE
social.addUnique('Rider', 'email');

signUp('Ada', 'ada@velo.example');
signUp('Ada', 'ada@velo.example'); // the second tap
const riders = social.findNodes({ label: 'Rider' });
out('riders', riders.map((n) => n.properties.name));
await app.stop(); // hide`,
      },
    ],
    nest: 'A `Neo4jError` with the code `Neo.ClientError.Schema.ConstraintValidationFailed`, an `ArangoError` 1210, each matched by hand.',
  },
  {
    id: 'transactions',
    principles: ['single-source'],
    level: 'scale',
    label: 'Transactions',
    summary:
      "`transaction(work)` runs the queries of `tx.execute` together: committed when the work ends, rolled back when it throws, the work’s error coming out as it is and a failure of the database mapped like the errors of `execute`. Moving a bike from one station to another is two edges changed at once, never one without the other. Neo4j, Memgraph, ArangoDB (which names the collections it writes: `{ write: ['docks'] }`) and ArcadeDB have them, Gremlin on a graph that has them; Dgraph, Neptune and TinkerGraph refuse with `leyyo.graphdb.no-transactions` instead of running the queries one by one, and so does the memory graph. Why refuse rather than run the queries one by one where the database has no transactions: a bike half moved (gone from one station, not at the other) is worse than an error you see in the tests. Dgraph has transactions since graphdb-dgraph 2.0.22: the writes of the work are committed together when it ends and discarded when it throws, and a transaction Dgraph aborts at its commit because another one wrote the same data is `GraphConflictError`.",
    examples: [
      {
        id: 'graphdb-transactions',
        title: 'A bike moved between stations, never lost in between',
        intro:
          'When a van moves bike b-17 from Kadikoy to Moda, the bike must leave one station and arrive at the other together; once, the second query failed and the bike vanished from the map for a day. Both queries now run in one transaction on Neo4j. On the memory graph the same call fails at once with `memory (main) runs no transactions`.',
        kind: 'code',
        code: `// src/fleet/bike-move.service.ts
import { graphs } from '@leyyo/graphdb';

export async function moveBike(bike: string, to: string): Promise<void> {
  await graphs.get('stations').transaction(async (tx) => {
    await tx.execute('MATCH (b:Bike { id: $bike })-[d:DOCKED_AT]->() DELETE d', { bike });
    await tx.execute('MATCH (b:Bike { id: $bike }), (s:Station { name: $to }) CREATE (b)-[:DOCKED_AT { since: datetime() }]->(s)', { bike, to });
  }); // committed together; a throw in between rolls both back
}

// src/fleet/bike-move.arango.ts: ArangoDB wants the collections a transaction writes
export async function moveBikeOnArango(bike: string, to: string): Promise<void> {
  await graphs.get('stations').transaction(async (tx) => { /* the same two steps in AQL */ }, { write: ['docked_at'] });
}`,
      },
    ],
    nest: 'A session and a transaction of neo4j-driver, `db.beginTransaction` of arangojs: each written for its database, and a database without them runs the work in pieces.',
  },
  {
    id: 'streams',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Large answers as streams',
    summary:
      "`execute` collects every row of an answer into `rows`; a query over a large part of the graph (the night’s export, a reindex) is read with `stream(query, params?)` instead (graphdb 2.0.43), an `AsyncIterable` of rows with the shape and the names of `stream` of `@leyyo/sql`. The driver reads `streamBatchRows` rows from the server at a time (1000 by default, `0` leaves it to the library, at most 1000000) and asks for the next batch only when the loop wants more, so at most one batch waits in memory. Nothing runs before the first row is asked for. The last row, a `break`, a `return`, an error in the loop or a failed read gives the session or cursor back; a reader that takes no row for `streamIdleTimeoutMs` (60 seconds by default, `0` turns it off) loses the stream, the session goes back at once and its next read is `GraphTimeoutError`, which never marks the connection down. A failed read is mapped like an error of `execute`, with `op: 'stream'`, and a stream is one `stream` operation in the metrics however many rows it read (a loop broken off is `ok`). There is no deadline per call: the limit is the connection’s `queryTimeoutMs`, and on Neo4j and Memgraph it is the transaction’s, so it runs until the last row is read and a long stream needs a longer one. `tx.stream(query, params?)` reads inside a transaction, next to `tx.execute`, and sees what it sees; a read after the work ended is `leyyo.graphdb.transaction-ended`, and the idle limit does not apply there. On Neo4j, read a `tx.stream` to its end (or break off) before the next query, or the driver buffers the rest. What each driver does: Neo4j and Memgraph pull batches as the loop reads (`fetchSize`), a real backpressure; ArangoDB reads a streaming cursor batch by batch (`batchSize`), whose `ttl` is the idle limit and 5 seconds (at least 30), killed when the loop leaves; Gremlin gets the batches as the server sends them (`batchSize`), but its protocol has no pull, so a slow reader does not slow the server, what came waits in memory, and the rest the server still sends after a `break` is dropped; ArcadeDB and Neptune read their one HTTP answer whole and Dgraph its one row, and give the rows one by one; the memory graph refuses, as it refuses `execute` (`leyyo.graphdb.memory.no-query`). Why read whole rather than refuse where the database has no cursor: its answer arrives whole whatever the client does, and a refusal would make every caller branch on the driver, so code written against `stream` runs on every driver and gets the bounded memory where the database can give it (section 13 of graphdb-mono’s design).",
    examples: [
      {
        id: 'graphdb-streams',
        title: 'Every stop of a region for the night’s reindex',
        intro:
          'The nightly reindex exports every stop of a region’s routes: millions of rows, which `execute` would hold in memory at once. It reads them as a stream instead and stops at the first stop that fails its check; the `break` gives the session back. The memory graph runs no query, so this is the code as it runs on Neo4j.',
        source: 'graphdb-mono workspaces/base/README.md "Streams", docs/use-cases.md',
        kind: 'code',
        code: `// src/search/reindex.job.ts
import { graphs } from '@leyyo/graphdb';

interface Stop {
  no: string;
  at: string;
}

export async function reindexStops(index: { add(stop: Stop): Promise<void> }): Promise<void> {
  const routes = graphs.get('routes');
  for await (const stop of routes.stream<Stop>('MATCH (s:Stop) RETURN s.no AS no, s.at AS at')) {
    if (stop.at === '') break; // ends the query, gives the session back
    await index.add(stop); // the next batch is pulled only when the loop wants it
  }
}

// src/depots/close-depot.ts: read the parcels and move each one, all or nothing
export async function closeDepot(from: string, to: string): Promise<void> {
  await graphs.get('routes').transaction(async (tx) => {
    for await (const parcel of tx.stream<{ id: string }>('MATCH (p:Parcel {depot: $from}) RETURN p.id AS id', { from })) {
      await tx.execute('MATCH (p:Parcel {id: $id}) SET p.depot = $to', { id: parcel.id, to });
    }
  });
}

// src/main.ts: GRAPHDB_NEO4J_ROUTES_STREAM_BATCH_ROWS=500, GRAPHDB_NEO4J_ROUTES_STREAM_IDLE_TIMEOUT_MS=30000`,
      },
    ],
    nest: 'Nothing for graphs: the session, the cursor and their cleanup written per library, and a `break` that forgets to close the session leaks it.',
  },
  {
    id: 'records',
    principles: ['single-source'],
    level: 'scale',
    label: 'Records: leases in the graph',
    summary:
      'A record is a small keyed text kept in the database itself (a `LeyyoRecord` node with a unique key on Neo4j, Memgraph and Neptune, a collection on ArangoDB, an `@upsert` index on Dgraph), for leases and locks across pods: a nightly recomputation of recommendations only one pod runs, the history of migrations. `setRecordIf(key, expected, next)` writes only while the record holds `expected`, atomically; a write that lost answers `false`. A Gremlin graph without transactions has none and refuses them.',
    examples: [
      {
        id: 'graphdb-records',
        title: 'Recommendations recomputed once a night, not once per pod',
        intro:
          'At four in the morning every pod recomputed the “riders you may know” suggestions, and the graph was busy for an hour. Now the job asks for a lease kept in the graph itself; one pod gets it, the others are told they lost. The pod that ran it gives the lease back.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [GraphHost], setup: () => { GraphdbMemory.configure({}); } }); // hide
// src/social/recommendations.job.ts
const lease = 'lease:recommendations';

async function tryRecompute(pod: string): Promise<boolean> {
  // Written only while nobody holds the lease; a LeyyoRecord node with a unique key on Neo4j
  return graphs.get().setRecordIf(lease, undefined, \`\${pod}|2026-11-22T04:00:00Z\`);
}

const [podA, podB] = await Promise.all([tryRecompute('pod-a'), tryRecompute('pod-b')]);
out('pod-a', podA);
out('pod-b', podB);
out('holder', await graphs.get().getRecord(lease));

const released = await graphs.get().setRecordIf(lease, 'pod-a|2026-11-22T04:00:00Z', undefined); // done
out('released', released);
await app.stop(); // hide`,
      },
    ],
    nest: 'A lock in another store, or a lock node written by hand without a constraint, which two pods can both create.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'scale',
    label: 'A service injected, and how it is tested',
    summary:
      '`@InjectGraph(name)` gives a service the connection of a name; `@InjectGraph(GraphdbNeo4j, name)` typed by its class, so `native` is the library’s client (a reactive session, the driver’s own bookmarks). A service holds the queries in its database’s language; its tests run them against that database (a container, the URLs in each driver’s `CONTRIBUTING.md`), since the memory graph runs none. The memory graph serves the code around the queries: what is built from their rows, a walk that a service keeps in the process, a conflict and its handling. The health check of the connection lists the classes that inject it. Why the memory graph runs no query language: the drivers share none, so a fake Cypher would pass tests the real Neo4j fails; it refuses every query instead of pretending.',
    examples: [
      {
        id: 'graphdb-inject',
        title: 'Riders you may know, as a service',
        intro:
          'The “ride with friends” feature went live on Neo4j: friends of friends a rider has not ridden with yet, the ones with the most shared friends first. The query lives in a service with the `social` connection injected; its test runs it against a Neo4j container.',
        kind: 'code',
        code: `// src/social/rider-suggestions.service.ts
import { Injectable } from '@leyyo/core';
import { InjectGraph, type GraphdbBase } from '@leyyo/graphdb';

interface Suggestion {
  id: string;
  name: string;
  shared: number;
}

@Injectable()
export class RiderSuggestions {
  @InjectGraph('social')
  accessor social!: GraphdbBase;

  async of(riderId: string, limit = 5): Promise<Suggestion[]> {
    const { rows } = await this.social.execute<Suggestion>(
      \`MATCH (me:Rider { id: $id })-[:RODE_WITH]-(friend)-[:RODE_WITH]-(other:Rider)
       WHERE other <> me AND NOT (me)-[:RODE_WITH]-(other)
       RETURN other.id AS id, other.name AS name, count(friend) AS shared
       ORDER BY shared DESC LIMIT $limit\`,
      { id: riderId, limit },
    );
    return rows;
  }
}

// src/main.ts
import { GRAPHDB_NEO4J_CONFIG, GraphdbNeo4j } from '@leyyo/graphdb-neo4j';

GraphdbNeo4j.named('social').configure(GRAPHDB_NEO4J_CONFIG); // GRAPHDB_NEO4J_SOCIAL_URL, _USER, _PASSWORD`,
      },
    ],
    nest: 'A provider with a token of your own holding the driver; nothing tells which classes use it.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Time limits, and the drivers over HTTP',
    summary:
      'A walk without a bound (`[:ROUTE*]`) may run for minutes. `queryTimeoutMs` (5 minutes, `0` for none) bounds every query and the opening of the connection. Where the server keeps the limit itself (Neo4j, Memgraph, ArangoDB’s `maxRuntime`, Gremlin’s `evaluationTimeout`, Dgraph’s deadline) the client waits that long plus a grace (5 %, at least a second), so the server stops the query first and none is left running after the client gave up; it fails with `GraphTimeoutError` (504). ArcadeDB and Neptune speak HTTP through the `http-client` area of `@leyyo/http`: the application attaches a provider (`FetchProvider.create().attach()` of `@leyyo/http-fetch`), and a timeout of the provider is a `GraphTimeoutError` too; Neptune signs its requests with SigV4, with the AWS credentials of `@leyyo/cloud-aws`. Why the client waits a little longer than the server: if the client gave up first, the query would go on running on the server for nobody; letting the server stop it first leaves nothing behind.',
    examples: [
      {
        id: 'graphdb-timeouts',
        title: 'Ten seconds for the social graph, and Neptune for fraud',
        intro:
          'A walk without a bound once ran for minutes and held a pod’s connection. The social graph now has ten seconds per query. The fraud team’s Neptune speaks HTTP, so the service attaches an HTTP client provider once and the Neptune driver sends through it.',
        kind: 'code',
        code: `// src/main.ts
import { GRAPHDB_NEPTUNE_CONFIG, GraphdbNeptune } from '@leyyo/graphdb-neptune';
import { GRAPHDB_NEO4J_CONFIG, GraphdbNeo4j } from '@leyyo/graphdb-neo4j';
import { FetchProvider } from '@leyyo/http-fetch';

// GRAPHDB_NEO4J_SOCIAL_QUERY_TIMEOUT_MS=10000 in the deploy
GraphdbNeo4j.named('social').configure(GRAPHDB_NEO4J_CONFIG);

FetchProvider.create(); // the http-client area: ArcadeDB and Neptune send their requests through it
// GRAPHDB_NEPTUNE_FRAUD_URL; _REGION and the AWS credentials of @leyyo/cloud-aws sign the requests
GraphdbNeptune.named('fraud').configure(GRAPHDB_NEPTUNE_CONFIG);`,
      },
    ],
    nest: 'The timeout of each driver, if set; the query goes on on the server when the client gives up.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a database, and one it can run without',
    summary:
      "Every driver maps its library’s errors to the same classes: a server that cannot be reached or a broken connection is `GraphUnavailableError` (503) and marks the connection down; a query that ran out of time `GraphTimeoutError` (504); a throttled one or a limit `GraphQuotaError` (429); a unique constraint `GraphConstraintError` and a conflict of transactions `GraphConflictError` (409); refused credentials `GraphAuthenticationError`; a query the database could not run `GraphQueryError`; anything else `GraphDatabaseError`. An error of the work of a transaction never marks the connection down. `.optional()` lets the service start without the database: the recommendations answer 503 while the rest works. `.optional()` lets the service start without the database: `GraphdbNeo4j.named('recommendations').configure(GRAPHDB_NEO4J_CONFIG).optional()` is logged once when it is down as it opens (at the start when eager, else at its first call), probed in the background, its queries fail at once with `GraphUnavailableError` until it is back, and its health check says `required: false`. Why a throttled query is a 429 and not a 503: a busy server is not a lost one, so only a broken connection takes it out of service.",
    examples: [
      {
        id: 'graphdb-errors',
        title: 'The graph is down; rentals are not',
        intro:
          'Neo4j was restarted for an upgrade in the middle of the afternoon. The suggestions box answered a quick 503 and the app hid it; renting a bike never touched the graph and went on. A hidden line closes the connection to stand for the lost one.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, GraphUnavailableError, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [GraphHost], setup: () => { GraphdbMemory.configure({}); } }); // hide
await graphs.get().close(); // hide
// src/social/recommendations.job.ts
try {
  await graphs.get().getRecord('lease:recommendations');
} catch (e) {
  if (e instanceof GraphUnavailableError) out('503', e.message); // at once, no network timeout
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each driver throws its own errors (`Neo4jError` with a code, `ArangoError` with a number, a `ResponseError` of Gremlin), mapped by hand.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The drivers, and constraints made by migrations',
    summary:
      'Neo4j and Memgraph over Bolt, Dgraph over gRPC, ArangoDB on arangojs, ArcadeDB and AWS Neptune over HTTP, and any Gremlin Server (JanusGraph, TinkerGraph, Azure Cosmos DB for Gremlin). Every driver takes the same server options (`url`, `database`, `user`, `password`, `pool`, `connectTimeoutMs`, `queryTimeoutMs`) under its prefix. Constraints, indexes and the graph’s shape are made once by a migration of `@leyyo/graphdb-migrate`, as files in the database’s language or steps in code, run under a lease record, never by every pod at its start. A run whose history write loses its compare-and-set (another runner wrote the history since it was read) stops with `MigrateLeaseLostError` since `@leyyo/graphdb-migrate` 2.0.6; the step it just ran stays unrecorded and runs again next time, so steps are written to run again. Why constraints by a migration and not at every start: ten pods creating the same constraint at the same moment race each other, and a constraint on a big graph takes a while; once, under a lease, is enough.',
    examples: [
      {
        id: 'graphdb-drivers',
        title: 'Three graph databases, one main.ts, and the e-mail constraint',
        intro:
          'Each team picked the graph that fits: Neo4j for the social graph, ArangoDB for the station network, a Gremlin server for fraud rings. One setup line each; the unique e-mail of a rider is made once, by a migration.',
        kind: 'code',
        code: `// src/main.ts
import { GRAPHDB_ARANGO_CONFIG, GraphdbArango } from '@leyyo/graphdb-arango';
import { GRAPHDB_GREMLIN_CONFIG, GraphdbGremlin } from '@leyyo/graphdb-gremlin';
import { GRAPHDB_NEO4J_CONFIG, GraphdbNeo4j } from '@leyyo/graphdb-neo4j';

GraphdbNeo4j.named('social').configure(GRAPHDB_NEO4J_CONFIG); // GRAPHDB_NEO4J_SOCIAL_URL, _USER, _PASSWORD, _DATABASE
GraphdbArango.named('stations').configure(GRAPHDB_ARANGO_CONFIG);
GraphdbGremlin.named('fraud').configure(GRAPHDB_GREMLIN_CONFIG); // JanusGraph, Cosmos DB

// src/migrations/0002-rider-email.ts
import { graphdbMigrations } from '@leyyo/graphdb-migrate';

graphdbMigrations.define({
  connection: 'social',
  version: 2,
  name: 'rider-email-unique',
  up: async (db) => {
    // IF NOT EXISTS: a step may run again after a lost lease
    await db.execute('CREATE CONSTRAINT rider_email IF NOT EXISTS FOR (r:Rider) REQUIRE r.email IS UNIQUE');
  },
});`,
      },
    ],
    nest: 'One driver per database, its configuration read by hand; constraints made by a script of their own.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      '`connectionScope` of the options (`GraphdbConnectionScope`, a literal whose values `GraphdbConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when a connection is eager, else on its first call) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `connection.connectionScope` tells the scope, once the config is loaded for a connection that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (Neo4j, Memgraph, ArangoDB, ArcadeDB, Dgraph, Gremlin, Neptune and the memory graph); `request` on one is the developer error `leyyo.graphdb.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when it opens: a `process` connection is still left for its first call unless it is eager. A connection of the `request` scope never opens at start, also on a driver that opens at start by default: `eager: true` in its options, or `GRAPHDB_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.graphdb.eager-request`, at `.attach()` for options in code or at start for a config, and `GRAPHDB_EAGER=true` fails the start with it too while such a connection is attached.',
    examples: [
      {
        id: 'graphdb-connection-scope',
        title: 'The route graph with one client per request, refused',
        intro:
          'The graph of stations and routes is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it.',
        source: 'graphdb-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { GraphdbConnectionScopeItems, GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', GraphdbConnectionScopeItems);
const app = await testKit.app({ classes: [GraphHost], setup: () => { GraphdbMemory.configure({}); } }); // hide
out('connectionScope', graphs.get(GraphdbMemory).connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => GraphdbMemory.create('edge').configure({ connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'A Neo4j driver made in a provider lives as long as the module; a per-request session is written by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`GraphHost` gives every connection a non-critical health check, `graphdb-<name>` (a trivial query; `UP` with `connection: 'idle'` before it opens, without opening it), and `graphdbMetrics` counts its operations: `graphdb_operations_total` (`connection`, `op`: `connect`, `execute`, `ping`; `result`: `ok`, `conflict`, `error`) and `graphdb_operation_duration_seconds`. The query, its parameters, node ids and labels are never labels of a metric. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`graphs.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field (the password) goes out as an HMAC digest.",
    examples: [
      {
        id: 'graphdb-operations',
        title: 'Who connects to the social graph, and with what',
        intro:
          'Security wanted to know which services connect to the social graph and with which settings. A hook in `main.ts` hears the connection open (at the start when eager, else at its first call) and close at the end; here it prints what it hears, with the memory graph standing for Neo4j (it opens at the start by default).',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  graphs.hook({
    opened: (e) => {
      out('opened', { area: e.area, tech: e.tech, name: e.name, driver: e.driver });
    },
    closed: (e) => {
      out('closed', e.name);
    },
  });
  GraphdbMemory.named('social').configure({});
}
// hide-start
const app = await testKit.app({ classes: [GraphHost], setup: main });
await app.stop();
// hide-end`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each database; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A database the platform has no driver for gets one by extending `GraphdbBase`, with a setup of `GraphdbSetup` and a config that extends `GraphdbServerConfig`: the driver opens and closes its client (`open`, `shut`), names its health query (`pingQuery`), runs one query (`run`), begins a transaction where it has them (`begin`), reads and writes records (`readRecord`, `writeRecordIf`, with `prepareRecords` for a constraint) and maps its library’s errors (`errorClassOf`). A driver whose database speaks HTTP sends through `graphHttp.post(...)`, so the timeout, the body and the errors are handled in one place. The base gives it the time limits and their grace, the checks of record keys and options, metrics, health and hooks. `graphSuite` of `@leyyo/graphdb-testing` is the shared suite every driver passes. Why a shared suite: it is the contract written as tests, so a new driver answers like the others in the cases nobody remembers (a lost lease, a constraint, a closed connection), and a service that changes its database keeps its behaviour. A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor `GRAPHDB_EAGER` decides: `false` on `GraphdbBase`, `true` on `GraphdbMemory`, which opens nothing real; it loads its library in `open` with `await import(...)` and re-exports it from its `/sdk` entry only.',
    examples: [
      {
        id: 'graphdb-own-driver',
        title: 'Acme’s graph server, as a driver',
        intro:
          'A partner runs a graph server of its own, Acme, with an HTTP API. The driver writes only what is about Acme; the ArcadeDB driver is a short one over HTTP to read. Its test runs the shared suite against a real Acme server.',
        kind: 'code',
        code: `// src/acme/graphdb-acme.ts
import { GraphdbBase, type GraphdbSetup, GraphUnavailableError, graphHttp, type GraphErrorClass, type GraphParams } from '@leyyo/graphdb';
import { AcmeClient, isConnectionLost, type AcmeOptions } from 'acme-graph';

export interface GraphdbAcmeOptions extends AcmeOptions {}

export class GraphdbAcme extends GraphdbBase<AcmeClient, GraphdbAcmeOptions> {
  static create(name?: string): GraphdbSetup<GraphdbAcme, GraphdbAcmeOptions> { /* the setup */ }
  protected readonly pingQuery = 'RETURN 1'; // the health check's query
  protected async open(): Promise<AcmeClient> {
    return new AcmeClient(this.options());
  }
  protected async shut(client: AcmeClient): Promise<void> {
    await client.close();
  }
  protected async run<R>(client: AcmeClient, query: string, params?: GraphParams): Promise<R[]> {
    // graphHttp: the time limit, the body and the errors handled in one place
    const answer = await graphHttp.post({ url: \`\${client.url}/query\`, headers: client.headers, body: JSON.stringify({ query, params }) });
    return answer.json.rows as R[];
  }
  protected async begin(client: AcmeClient) { /* a transaction: execute, commit, rollback */ }
  protected async readRecord(client: AcmeClient, key: string) { /* ... */ }
  protected async writeRecordIf(client: AcmeClient, key: string, expected?: string, next?: string) { /* atomic */ }
  protected errorClassOf(e: unknown): GraphErrorClass | undefined {
    return isConnectionLost(e) ? GraphUnavailableError : undefined; // the rest: GraphDatabaseError
  }
}

// test/acme.test.ts: the contract every driver passes
import { graphSuite } from '@leyyo/graphdb-testing';

graphSuite(3, () => GraphdbAcme.create().configure({ url: process.env.GRAPHDB_ACME_URL! }));`,
      },
    ],
    nest: 'A service of your own around the client; nothing it shares with the services of other databases.',
  },
];

/** The setup of a connection, the same for every driver. */
export const GRAPHDB_SETUP: readonly { method: string; takes: string }[] = [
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
    takes: 'once: the service starts without the database; a probe opens it later',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap when `eager` (the memory graph by default), else on its first call',
  },
];

/** What a connection does. */
export const GRAPHDB_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'graphs.get(name?), graphs.get(Class, name?)',
    does: 'the connection of the name (`main` without one), typed by its class',
  },
  {
    member: 'execute(query, params?)',
    does: 'one query in the database’s own language, named parameters; `{ rows }`',
  },
  {
    member: 'transaction(work, options?)',
    does: 'the queries of `tx.execute`, committed together or rolled back',
  },
  {
    member: 'getRecord, setRecordIf',
    does: 'small keyed texts in the database, written atomically, for leases',
  },
  {
    member: 'stream(query, params?), tx.stream(...)',
    does: 'the rows of a large answer one by one, `streamBatchRows` at a time; breaking off gives the session back',
  },
  { member: 'ping()', does: 'a trivial query; the health check uses it' },
  {
    member: 'native, mapError(e, op?)',
    does: 'the library’s client once open (before, `leyyo.graphdb.not-open`); its errors as the classes of the area',
  },
];

/** The server options every driver takes (`GraphdbServerOptions`). */
export const GRAPHDB_OPTIONS: readonly { option: string; does: string }[] = [
  {
    option: 'url',
    does: 'the server: `neo4j://`, `bolt://`, `http(s)://`, `ws(s)://`, a gRPC address',
  },
  { option: 'database', does: 'the database (or graph) on the server' },
  { option: 'user, password', does: 'the credentials; the password is a secret' },
  { option: 'pool', does: 'the size of the connection pool, where the library has one' },
  { option: 'connectTimeoutMs', does: 'how long opening the connection may take' },
  {
    option: 'queryTimeoutMs',
    does: '300000 (5 minutes), `0` for none; a query, and opening the connection',
  },
  {
    option: 'streamBatchRows',
    does: 'the rows a stream reads from the server at a time: 1000, `0` leaves it to the library',
  },
  {
    option: 'streamIdleTimeoutMs',
    does: '60000 (a minute), `0` for none; a reader that takes no row that long loses the stream',
  },
  {
    option: 'eager',
    does: 'opens the connection at the start instead of on its first call; off (on for the memory graph), `GRAPHDB_EAGER` wins',
  },
];
