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
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const GRAPHDB_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A connection, nodes and edges',
    summary:
      'A graph database keeps nodes (a person, a station, a bike) with labels and properties, and edges between them with a type and properties (`KNOWS`, `ROUTE { km: 2.4 }`). A question that follows links (who rode with whom, which stations connect, what a user may reach through their groups) is a walk over edges, not a join of tables. A connection is set up once in `main.ts` with its driver, `GraphdbNeo4j.configure(GRAPHDB_NEO4J_CONFIG).attach()`; `GraphHost` opens it at the start and closes it at the end. Code runs queries in the database’s own language with `execute`; the memory graph of the tests runs none, and offers the graph itself (`native`, a `MemoryGraph`) to build and walk.',
    examples: [
      {
        id: 'graphdb-connect',
        title: 'Stations and the routes between them',
        intro:
          'The memory graph here; the same nodes and edges are a `CREATE` on Neo4j or an insert on ArangoDB.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [GraphHost],
  setup: () => {
    GraphdbMemory.configure({}).attach(); // main.ts: GraphdbNeo4j.configure(GRAPHDB_NEO4J_CONFIG).attach()
  },
});
const graph = graphs.get(GraphdbMemory).native;
const kadikoy = graph.addNode('Station', { name: 'Kadikoy', docks: 20 });
const moda = graph.addNode('Station', { name: 'Moda', docks: 12 });
const fener = graph.addNode(['Station', 'Coastal'], { name: 'Fenerbahce', docks: 16 });
graph.addEdge('ROUTE', kadikoy.id, moda.id, { km: 1.4 });
graph.addEdge('ROUTE', moda.id, fener.id, { km: 2.1 });
out('a node', graph.getNode(fener.id));
out('coastal stations', graph.findNodes({ label: 'Coastal' }).map((n) => n.properties.name));
out('routes out of Kadikoy', graph.findEdges({ from: kadikoy.id }).map((e) => ({ type: e.type, to: graph.getNode(e.to).properties.name, km: e.properties.km })));
try {
  await graphs.get().execute('MATCH (s:Station) RETURN s');
} catch (e) {
  out('a query on the memory graph', { error: (e as Error).name, message: (e as Error).message });
}
await app.stop();`,
      },
    ],
    nest: 'No module for graph databases: `neo4j-driver` or `arangojs` as a provider, each with its own session, its own result type and its own errors.',
  },
  {
    id: 'walks',
    level: 'beginner',
    label: 'Neighbours, walks and the shortest path',
    summary:
      'What a graph is for: the neighbours of a node over edges of a type and a direction (`out`, `in`, `both`), the nodes within a depth (friends of friends, the stations two rides away), and the shortest path between two nodes. In a database each is one query (`MATCH p = shortestPath(...)` in Cypher, `FOR v IN 1..2 OUTBOUND` in AQL, `repeat(out()).times(2)` in Gremlin); the memory graph walks its own nodes the same way, so a test builds the graph a service expects and checks what the walk finds.',
    examples: [
      {
        id: 'graphdb-walks',
        title: 'Riders who rode together, two steps away',
        intro: 'People and the rides they shared; who Ada reaches, and how far Ada is from Ece.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [GraphHost], setup: () => void GraphdbMemory.configure({}).attach() });
const graph = graphs.get(GraphdbMemory).native;
const person = (name: string) => graph.addNode('Rider', { name });
const [ada, bora, cem, deniz, ece] = ['Ada', 'Bora', 'Cem', 'Deniz', 'Ece'].map(person);
graph.addEdge('RODE_WITH', ada.id, bora.id, { on: '2026-11-20' });
graph.addEdge('RODE_WITH', bora.id, cem.id, { on: '2026-11-21' });
graph.addEdge('RODE_WITH', cem.id, ece.id, { on: '2026-11-21' });
graph.addEdge('RODE_WITH', deniz.id, ada.id, { on: '2026-11-22' });
const names = (nodes: { properties: Record<string, unknown> }[]) => nodes.map((n) => n.properties.name);
out('Ada rode with (out)', names(graph.neighbors(ada.id, { type: 'RODE_WITH', direction: 'out' })));
out('Ada rode with (both ways)', names(graph.neighbors(ada.id, { type: 'RODE_WITH', direction: 'both' })));
out('within two rides of Ada', names(graph.traverse(ada.id, { type: 'RODE_WITH', direction: 'both', maxDepth: 2 })));
out('from Ada to Ece', names(graph.shortestPath(ada.id, ece.id, { type: 'RODE_WITH', direction: 'both' }) ?? []));
await app.stop();`,
      },
    ],
    nest: 'A walk written in the language of the database the module wraps; a test needs that database, or mocks its driver.',
  },
  {
    id: 'queries',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'Queries in the database’s own language',
    summary:
      '`execute(query, params)` runs one query in the language of the database (Cypher on Neo4j, Memgraph and Neptune; AQL on ArangoDB; DQL on Dgraph; SQL, Cypher or Gremlin on ArcadeDB; Gremlin on any Gremlin Server) and answers `{ rows }`. The base does not translate: each language keeps what it is good at. Values are named parameters, never pasted into the text, on every driver. What is the same is the connection, the parameters, the time limits, the transactions, the records and the errors.',
    examples: [
      {
        id: 'graphdb-queries',
        title: 'The stations two routes away, in four languages',
        intro: 'In a service; the parameter is a value in each.',
        kind: 'code',
        code: `// Neo4j, Memgraph, Neptune: Cypher
await graphs.get('stations').execute(
  'MATCH (:Station { name: $name })-[:ROUTE*1..2]->(s:Station) RETURN DISTINCT s.name AS name',
  { name: 'Kadikoy' },
);

// ArangoDB: AQL
await graphs.get('stations').execute(
  'FOR s IN Station FILTER s.name == @name FOR v IN 1..2 OUTBOUND s ROUTE RETURN DISTINCT v.name',
  { name: 'Kadikoy' },
);

// a Gremlin Server (JanusGraph, Cosmos DB): Gremlin
await graphs.get('stations').execute(
  "g.V().has('Station', 'name', name).repeat(out('ROUTE')).times(2).emit().dedup().values('name')",
  { name: 'Kadikoy' },
);

// Dgraph: DQL
await graphs.get('stations').execute(
  'query q($name: string) { s(func: eq(name, $name)) { route { name route { name } } } }',
  { $name: 'Kadikoy' },
);`,
      },
    ],
    nest: 'Each client runs its own language with its own parameters and result type (`Record` of neo4j-driver, a cursor of arangojs, a traversal of gremlin).',
  },
  {
    id: 'constraints',
    level: 'expert',
    label: 'Unique constraints, and the conflict they raise',
    summary:
      'A unique constraint of a label and a property (one station per name, one person per email) is made once, by a migration, and the database then refuses a second node with the same value: `GraphConstraintError` (409) on every driver, never a code of Neo4j or an error number of ArangoDB. `GraphConflictError` (409) is the other kind: two transactions that changed the same node, one of which the database stopped (a deadlock, a write conflict); it is worth one retry. The memory graph keeps unique constraints too, so a test of the code that handles the conflict needs no server.',
    examples: [
      {
        id: 'graphdb-constraints',
        title: 'One rider per email',
        intro: 'The second node with the same email is refused; the first stays.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [GraphHost], setup: () => void GraphdbMemory.configure({}).attach() });
const graph = graphs.get(GraphdbMemory).native;
graph.addUnique('Rider', 'email'); // a migration: CREATE CONSTRAINT FOR (r:Rider) REQUIRE r.email IS UNIQUE
graph.addNode('Rider', { name: 'Ada', email: 'ada@velo.example' });
try {
  graph.addNode('Rider', { name: 'Ada Two', email: 'ada@velo.example' });
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('a second rider with the email', { error: error.name, status: error.params['$status'], message: error.message });
}
out('riders', graph.findNodes({ label: 'Rider' }).map((n) => n.properties.name));
await app.stop();`,
      },
    ],
    nest: 'A `Neo4jError` with the code `Neo.ClientError.Schema.ConstraintValidationFailed`, an `ArangoError` 1210, each matched by hand.',
  },
  {
    id: 'transactions',
    principles: ['single-source'],
    level: 'expert',
    label: 'Transactions',
    summary:
      "`transaction(work)` runs the queries of `tx.execute` together: committed when the work ends, rolled back when it throws, the work’s error coming out as it is and a failure of the database mapped like the errors of `execute`. Moving a bike from one station to another is two edges changed at once, never one without the other. Neo4j, Memgraph, ArangoDB (which names the collections it writes: `{ write: ['docks'] }`) and ArcadeDB have them, Gremlin on a graph that has them; Dgraph, Neptune and TinkerGraph refuse with `leyyo.graphdb.no-transactions` instead of running the queries one by one, and so does the memory graph.",
    examples: [
      {
        id: 'graphdb-transactions',
        title: 'A bike moved between stations, all or nothing',
        intro: 'In a service on Neo4j; the memory graph below refuses a transaction, as it says.',
        kind: 'code',
        code: `await graphs.get('stations').transaction(async (tx) => {
  await tx.execute('MATCH (b:Bike { id: $bike })-[d:DOCKED_AT]->() DELETE d', { bike: 'b-17' });
  await tx.execute('MATCH (b:Bike { id: $bike }), (s:Station { name: $to }) CREATE (b)-[:DOCKED_AT { since: datetime() }]->(s)', { bike: 'b-17', to: 'Moda' });
}); // committed together; a throw in between rolls both back

// ArangoDB names the collections it writes
await graphs.get('stations').transaction(async (tx) => { /* ... */ }, { write: ['docked_at'] });`,
      },
      {
        id: 'graphdb-no-transactions',
        title: 'A database without transactions says so',
        intro:
          'The memory graph, like Dgraph and Neptune, refuses rather than run the work without one.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [GraphHost], setup: () => void GraphdbMemory.configure({}).attach() });
try {
  await graphs.get().transaction(async (tx) => tx.execute('RETURN 1'));
} catch (e) {
  out('a transaction', { error: (e as Error).name, message: (e as Error).message });
}
await app.stop();`,
      },
    ],
    nest: 'A session and a transaction of neo4j-driver, `db.beginTransaction` of arangojs: each written for its database, and a database without them runs the work in pieces.',
  },
  {
    id: 'records',
    principles: ['single-source'],
    level: 'expert',
    label: 'Records: leases in the graph',
    summary:
      'A record is a small keyed text kept in the database itself (a `LeyyoRecord` node with a unique key on Neo4j, Memgraph and Neptune, a collection on ArangoDB, an `@upsert` index on Dgraph), for leases and locks across pods: a nightly recomputation of recommendations only one pod runs, the history of migrations. `setRecordIf(key, expected, next)` writes only while the record holds `expected`, atomically; a write that lost answers `false`. A Gremlin graph without transactions has none and refuses them.',
    examples: [
      {
        id: 'graphdb-records',
        title: 'Two pods want to recompute the recommendations',
        intro: 'One takes the lease; the other is told it lost.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [GraphHost], setup: () => void GraphdbMemory.configure({}).attach() });
const db = graphs.get();
const [a, b] = await Promise.all([
  db.setRecordIf('lease:recommendations', undefined, 'pod-a|2026-11-22T04:00:00Z'),
  db.setRecordIf('lease:recommendations', undefined, 'pod-b|2026-11-22T04:00:00Z'),
]);
out('both try', { 'pod-a': a, 'pod-b': b, holder: await db.getRecord('lease:recommendations') });
out('pod-a is done', await db.setRecordIf('lease:recommendations', 'pod-a|2026-11-22T04:00:00Z', undefined));
await app.stop();`,
      },
    ],
    nest: 'A lock in another store, or a lock node written by hand without a constraint, which two pods can both create.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control', '12f-3'],
    level: 'expert',
    label: 'A service injected, and how it is tested',
    summary:
      '`@InjectGraph(name)` gives a service the connection of a name; `@InjectGraph(GraphdbNeo4j, name)` typed by its class, so `native` is the library’s client (a reactive session, the driver’s own bookmarks). A service holds the queries in its database’s language; its tests run them against that database (a container, the URLs in each driver’s `CONTRIBUTING.md`), since the memory graph runs none. The memory graph serves the code around the queries: what is built from their rows, a walk that a service keeps in the process, a conflict and its handling. The health check of the connection lists the classes that inject it.',
    examples: [
      {
        id: 'graphdb-inject',
        title: 'Riders a user may know',
        intro: 'A service on Neo4j: the friends of friends a user has not ridden with yet.',
        kind: 'code',
        code: `import { Injectable } from '@leyyo/core';
import { InjectGraph, type GraphdbBase } from '@leyyo/graphdb';

@Injectable()
class RiderSuggestions {
  @InjectGraph('social') accessor social!: GraphdbBase;

  async of(riderId: string, limit = 5): Promise<{ id: string; name: string; shared: number }[]> {
    const { rows } = await this.social.execute<{ id: string; name: string; shared: number }>(
      \`MATCH (me:Rider { id: $id })-[:RODE_WITH]-(friend)-[:RODE_WITH]-(other:Rider)
       WHERE other <> me AND NOT (me)-[:RODE_WITH]-(other)
       RETURN other.id AS id, other.name AS name, count(friend) AS shared
       ORDER BY shared DESC LIMIT $limit\`,
      { id: riderId, limit },
    );
    return rows;
  }
}

// main.ts
GraphdbNeo4j.named('social').configure(GRAPHDB_NEO4J_CONFIG).attach(); // GRAPHDB_NEO4J_SOCIAL_URL, _USER, _PASSWORD`,
      },
    ],
    nest: 'A provider with a token of your own holding the driver; nothing tells which classes use it.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'expert',
    label: 'Time limits, and the drivers over HTTP',
    summary:
      'A walk without a bound (`[:ROUTE*]`) may run for minutes. `queryTimeoutMs` (5 minutes, `0` for none) bounds every query and the opening of the connection. Where the server keeps the limit itself (Neo4j, Memgraph, ArangoDB’s `maxRuntime`, Gremlin’s `evaluationTimeout`, Dgraph’s deadline) the client waits that long plus a grace (5 %, at least a second), so the server stops the query first and none is left running after the client gave up; it fails with `GraphTimeoutError` (504). ArcadeDB and Neptune speak HTTP through the `http-client` area of `@leyyo/http`: the application attaches a provider (`FetchProvider.create().attach()` of `@leyyo/http-fetch`), and a timeout of the provider is a `GraphTimeoutError` too; Neptune signs its requests with SigV4, with the AWS credentials of `@leyyo/cloud-aws`.',
    examples: [
      {
        id: 'graphdb-timeouts',
        title: 'A limit per connection, and the provider of the HTTP drivers',
        intro: 'In `main.ts`.',
        kind: 'code',
        code: `import { FetchProvider } from '@leyyo/http-fetch';
import { GRAPHDB_NEPTUNE_CONFIG, GraphdbNeptune } from '@leyyo/graphdb-neptune';
import { GraphdbNeo4j } from '@leyyo/graphdb-neo4j';

GraphdbNeo4j.named('social')
  .configure({ url: 'neo4j://graph:7687', user: 'velo', password, queryTimeoutMs: 10_000 }) // GRAPHDB_NEO4J_SOCIAL_QUERY_TIMEOUT_MS
  .attach();

FetchProvider.create().attach(); // the http-client area: ArcadeDB and Neptune send their requests through it
GraphdbNeptune.named('fraud').configure(GRAPHDB_NEPTUNE_CONFIG).attach(); // GRAPHDB_NEPTUNE_FRAUD_URL; _REGION and the AWS credentials of @leyyo/cloud-aws for SigV4`,
      },
    ],
    nest: 'The timeout of each driver, if set; the query goes on on the server when the client gives up.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a database, and one it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: a server that cannot be reached or a broken connection is `GraphUnavailableError` (503) and marks the connection down; a query that ran out of time `GraphTimeoutError` (504); a throttled one or a limit `GraphQuotaError` (429); a unique constraint `GraphConstraintError` and a conflict of transactions `GraphConflictError` (409); refused credentials `GraphAuthenticationError`; a query the database could not run `GraphQueryError`; anything else `GraphDatabaseError`. An error of the work of a transaction never marks the connection down. `.optional()` lets the service start without the database: the recommendations answer 503 while the rest works.',
    examples: [
      {
        id: 'graphdb-errors',
        title: 'A node that is not there, and a connection that went away',
        intro: 'The connection is closed by hand to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [GraphHost], setup: () => void GraphdbMemory.configure({}).attach() });
const db = graphs.get(GraphdbMemory);
const failure = async (what: string, call: () => unknown) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, status: error.params['$status'] ?? null, message: error.message });
  }
};
await failure('a node that is not there', () => db.native.getNode('n404'));
await db.close();
await failure('a record on a lost connection', () => db.getRecord('lease:recommendations'));
await app.stop();`,
      },
      {
        id: 'graphdb-optional',
        title: 'A database the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { GRAPHDB_NEO4J_CONFIG, GraphdbNeo4j } from '@leyyo/graphdb-neo4j';

GraphdbNeo4j.named('recommendations').configure(GRAPHDB_NEO4J_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its queries fail at once with
// GraphUnavailableError until it is back; its health check says required: false`,
      },
    ],
    nest: 'Each driver throws its own errors (`Neo4jError` with a code, `ArangoError` with a number, a `ResponseError` of Gremlin), mapped by hand.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'The drivers, and constraints made by migrations',
    summary:
      'Neo4j and Memgraph over Bolt, Dgraph over gRPC, ArangoDB on arangojs, ArcadeDB and AWS Neptune over HTTP, and any Gremlin Server (JanusGraph, TinkerGraph, Azure Cosmos DB for Gremlin). Every driver takes the same server options (`url`, `database`, `user`, `password`, `pool`, `connectTimeoutMs`, `queryTimeoutMs`) under its prefix. Constraints, indexes and the graph’s shape are made once by a migration of `@leyyo/graphdb-migrate`, as files in the database’s language or steps in code, run under a lease record, never by every pod at its start.',
    examples: [
      {
        id: 'graphdb-drivers',
        title: 'The setup line, per database, and a migration',
        intro: 'In `main.ts` and in a migration file; the services keep their queries.',
        kind: 'code',
        code: `import { GRAPHDB_NEO4J_CONFIG, GraphdbNeo4j } from '@leyyo/graphdb-neo4j';
import { GRAPHDB_ARANGO_CONFIG, GraphdbArango } from '@leyyo/graphdb-arango';
import { GRAPHDB_GREMLIN_CONFIG, GraphdbGremlin } from '@leyyo/graphdb-gremlin';
import { graphdbMigrations } from '@leyyo/graphdb-migrate';

GraphdbNeo4j.named('social').configure(GRAPHDB_NEO4J_CONFIG).attach(); // GRAPHDB_NEO4J_SOCIAL_URL, _USER, _PASSWORD, _DATABASE
GraphdbArango.named('stations').configure(GRAPHDB_ARANGO_CONFIG).attach();
GraphdbGremlin.named('fraud').configure(GRAPHDB_GREMLIN_CONFIG).attach(); // JanusGraph, Cosmos DB

// migrations/0002-rider-email.ts
graphdbMigrations.define({
  connection: 'social',
  version: 2,
  name: 'rider-email-unique',
  up: async (db) => {
    await db.execute('CREATE CONSTRAINT rider_email IF NOT EXISTS FOR (r:Rider) REQUIRE r.email IS UNIQUE');
  },
});`,
      },
    ],
    nest: 'One driver per database, its configuration read by hand; constraints made by a script of their own.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`GraphHost` gives every connection a non-critical health check, `graphdb-<name>` (a trivial query), and `graphdbMetrics` counts its operations: `graphdb_operations_total` (`connection`, `op`: `connect`, `execute`, `ping`; `result`: `ok`, `conflict`, `error`) and `graphdb_operation_duration_seconds`. The query, its parameters, node ids and labels are never labels of a metric. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`graphs.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field (the password) goes out as an HMAC digest.',
    examples: [
      {
        id: 'graphdb-operations',
        title: 'What a hook hears',
        intro: 'A hook on the area, attached before the start.',
        kind: 'run',
        logs: false,
        code: `import { GraphHost, graphs } from '@leyyo/graphdb';
import { GraphdbMemory } from '@leyyo/graphdb/testing';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [GraphHost],
  setup: () => {
    graphs.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, driver: e.driver }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    GraphdbMemory.named('social').configure({}).attach();
  },
});
await app.stop();
out('the hook heard', heard);`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each database; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A database the platform has no driver for gets one by extending `GraphdbBase`, with a setup of `GraphdbSetup` and a config that extends `GraphdbServerConfig`: the driver opens and closes its client (`open`, `shut`), names its health query (`pingQuery`), runs one query (`run`), begins a transaction where it has them (`begin`), reads and writes records (`readRecord`, `writeRecordIf`, with `prepareRecords` for a constraint) and maps its library’s errors (`errorClassOf`). A driver whose database speaks HTTP sends through `graphHttp.post(...)`, so the timeout, the body and the errors are handled in one place. The base gives it the time limits and their grace, the checks of record keys and options, metrics, health and hooks. `graphSuite` of `@leyyo/graphdb/testing/suite` is the shared suite every driver passes.',
    examples: [
      {
        id: 'graphdb-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; the ArcadeDB driver is a short one over HTTP to read.',
        kind: 'code',
        code: `import { GraphdbBase, GraphdbSetup, GraphUnavailableError, graphHttp, type GraphErrorClass, type GraphParams } from '@leyyo/graphdb';

export class GraphdbAcme extends GraphdbBase<AcmeClient, GraphdbAcmeOptions> {
  static create(name?: string): GraphdbSetup<GraphdbAcme, GraphdbAcmeOptions> { /* the setup */ }
  protected readonly pingQuery = 'RETURN 1';
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async run<R>(client: AcmeClient, query: string, params?: GraphParams): Promise<R[]> {
    const answer = await graphHttp.post({ url: \`\${client.url}/query\`, headers: client.headers, body: JSON.stringify({ query, params }) }); // timeout, body, errors in one place
    return answer.json.rows as R[];
  }
  protected async begin(client: AcmeClient) { /* a native transaction: execute, commit, rollback */ }
  protected async readRecord(client: AcmeClient, key: string) { /* ... */ }
  protected async writeRecordIf(client: AcmeClient, key: string, expected?: string, next?: string) { /* atomic */ }
  protected errorClassOf(e: unknown): GraphErrorClass | undefined {
    return isConnectionLost(e) ? GraphUnavailableError : undefined;
  }
}

// test/acme.test.ts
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
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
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
  { member: 'ping()', does: 'a trivial query; the health check uses it' },
  {
    member: 'native, mapError(e, op?)',
    does: 'the library’s client; its errors as the classes of the area',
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
];
