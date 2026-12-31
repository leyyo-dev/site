import type { GlossaryTerm } from '../glossary.terms';

/** Databases, records and their stores. */
export const DATA_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'data source',
    meaning:
      'A store a service reads and writes: SQL, a document store, a cache, a bucket; in leyyo each has one API over many drivers.',
    href: '/data-sources/',
  },
  {
    term: 'driver',
    meaning:
      'The package that talks to one technology behind a common API (`@leyyo/sql-postgres`).',
    href: '/data-sources/',
  },
  {
    term: 'connection pool',
    meaning: 'Open connections kept and reused, so a query does not open a new one.',
    href: '/sql/',
  },
  {
    term: 'SQL',
    meaning: 'The query language of relational databases: tables, rows, joins, transactions.',
    href: '/sql/',
  },
  {
    term: 'NewSQL',
    meaning:
      'Distributed databases that keep SQL and transactions: CockroachDB, YugabyteDB, TiDB, Spanner.',
    href: '/newsql/',
  },
  {
    term: 'NoSQL',
    meaning: 'Databases that are not relational: document, key-value, wide-column, graph.',
    href: '/document/',
  },
  {
    term: 'document store',
    meaning:
      'A database of JSON documents by key, with indexes: MongoDB, Couchbase, Cosmos DB, Firestore.',
    href: '/document/',
  },
  {
    term: 'key-value store',
    meaning:
      'A database that keeps a value under a key and little more: Redis, DynamoDB in its simplest use.',
    href: '/cache/',
  },
  {
    term: 'wide-column',
    meaning:
      'Rows with many columns grouped in families, spread over many nodes: Cassandra, HBase, Bigtable.',
    href: '/widecolumn/',
  },
  {
    term: 'columnar database',
    meaning: 'A database that stores by column, fast at sums over many rows: ClickHouse, BigQuery.',
    href: '/columnar/',
    aliases: ['OLAP'],
  },
  {
    term: 'time series database',
    meaning: 'A database for values over time (metrics, readings): InfluxDB, TimescaleDB.',
    href: '/timeseries/',
  },
  {
    term: 'graph database',
    meaning: 'A database of nodes and edges, queried by paths: Neo4j, Neptune.',
    href: '/graphdb/',
  },
  {
    term: 'ORM',
    meaning:
      'Object-relational mapper: tables as classes, rows as objects (Prisma, TypeORM, Drizzle, Sequelize, MikroORM).',
    href: '/orm/',
  },
  {
    term: 'repository',
    meaning:
      'The object that reads and writes one entity; code asks it, never the store directly (stereotype `repository`).',
    href: '/entity/#define',
  },
  {
    term: 'entity',
    meaning:
      'In leyyo, a persisted record class (`@Entity`), with its isolation, relations, events and history.',
    href: '/entity/#define',
  },
  { term: 'record', meaning: 'One stored row or document of an entity.', href: '/entity/#define' },
  {
    term: 'schema',
    meaning:
      'The shape of the stored data: tables and columns, or the fields and indexes of a collection.',
    href: '/entity/#schema',
  },
  {
    term: 'migration',
    meaning: 'A versioned change of a schema, run once, in order, on every environment.',
    href: '/migrate/',
  },
  {
    term: 'seed',
    meaning: 'Data a database starts with, written once by a step like a migration.',
    href: '/migrate/',
  },
  { term: 'transaction', meaning: 'Writes that happen all together or not at all.', href: '/sql/' },
  {
    term: 'ACID',
    meaning: 'Atomic, consistent, isolated, durable: what a database transaction guarantees.',
    href: '/sql/',
  },
  {
    term: 'isolation level',
    meaning:
      'How much concurrent transactions see of each other: read committed, repeatable read, serializable.',
    href: '/sql/',
  },
  {
    term: 'eventual consistency',
    meaning:
      'Copies of the data agree after a while, not at once; reads may see the old value meanwhile.',
    href: '/refs-and-lookups/#current-historical',
  },
  {
    term: 'primary key',
    meaning: 'The column or columns that identify a row.',
    href: '/entity/#fields',
  },
  {
    term: 'foreign key',
    meaning: 'A column that points to the primary key of another table.',
    href: '/refs-and-lookups/#join-or-refs',
  },
  {
    term: 'index',
    meaning: 'A sorted structure that lets the database find rows without reading them all.',
    href: '/document/#indexes',
  },
  {
    term: 'unique constraint',
    meaning:
      'A rule that two rows may not share a value (an e-mail); the real guard against a taken value.',
    href: '/business-rules/#taken-values',
    aliases: ['unique index'],
  },
  {
    term: 'upsert',
    meaning: 'Insert a record, or update it when it is already there.',
    href: '/entity/#actions',
  },
  {
    term: 'join',
    meaning:
      'Reading related rows of several tables in one query; a ref stores what a record needs, so a read needs none.',
    href: '/refs-and-lookups/#no-join',
  },
  {
    term: 'denormalization',
    meaning: 'Storing a copy of related data next to the record, to read it without a join.',
    href: '/refs-and-lookups/#no-join',
  },
  {
    term: 'ref',
    meaning:
      'In leyyo, what a relation stores of its target: the ids, nested ids; names are filled in as lookups when read.',
    href: '/refs-and-lookups/#ref',
  },
  {
    term: 'lookup',
    meaning:
      'In leyyo, `{ id, name }` of a record or an enum value, sent out where a reference is shown (`BaseLookup`; `DisplayLookup` adds `icon`, `color`, `bgColor`, `url`).',
    href: '/refs-and-lookups/#lookup',
  },
  {
    term: 'relation',
    meaning: 'A link from one entity to another (`@Relation`), stored as a ref.',
    href: '/entity/#relations',
  },
  {
    term: 'cascade',
    meaning: 'An action on a record carried to the records that depend on it (trash, delete).',
    href: '/entity/#relations',
  },
  {
    term: 'soft delete',
    meaning:
      'Marking a record removed instead of deleting it at once, so no read finds it; leyyo’s trash, purged for good minutes later. leyyo brings no record back.',
    href: '/entity/#trash',
  },
  {
    term: 'purge',
    meaning: 'Deleting trashed records for good after their retention time (5 minutes by default).',
    href: '/entity/#trash',
  },
  {
    term: 'optimistic concurrency',
    meaning:
      'An update names the revision it read and is refused when someone wrote in between, instead of locking.',
    href: '/entity/#fields',
    aliases: ['optimistic locking'],
  },
  {
    term: 'revision',
    meaning: 'The version number of a record, raised by every write.',
    href: '/entity/#fields',
  },
  {
    term: 'pessimistic locking',
    meaning: 'Locking a row while it is read and changed, so no one else writes it meanwhile.',
    href: '/sql/',
  },
  {
    term: 'multi-tenancy',
    meaning:
      'One service serving many customers whose data must never mix; leyyo keeps it apart by isolation fields.',
    href: '/entity/#isolation',
    aliases: ['tenant'],
  },
  {
    term: 'isolation',
    meaning:
      'In leyyo, the fields that keep tenants apart (`tenant`), taken from the call context into every read and write.',
    href: '/entity/#isolation',
  },
  {
    term: 'system fields',
    meaning:
      'Fields the platform keeps on every record: who created and changed it, when, its revision.',
    href: '/entity/#system-fields',
    aliases: ['audit fields'],
  },
  { term: 'audit trail', meaning: 'Who changed what and when, kept for later.', href: '/history/' },
  {
    term: 'record history',
    meaning:
      'The changes of a record kept by a consumer of its lifecycle events; leyyo writes the events, the product keeps them.',
    href: '/history/',
  },
  {
    term: 'N+1',
    meaning:
      'One query for a list and one more for each item: 50 orders, 51 reads; a batch read makes it two.',
    href: '/graphql/#batch',
  },
  {
    term: 'filter',
    meaning:
      'The conditions of a list request (`where`), checked against the fields a service allows.',
    href: '/http-server/#lists',
  },
  {
    term: 'cursor',
    meaning:
      'A position in a result that the next page continues from; for a reader of a change feed, the date it kept.',
    href: '/sql/',
  },
  {
    term: 'prepared statement',
    meaning: 'A query sent once with placeholders and run with values, safe against SQL injection.',
    href: '/sql/',
    aliases: ['parameterized query'],
  },
  {
    term: 'SQL injection',
    meaning:
      'An attacker’s text run as part of a query, because the query was built by joining strings.',
    href: '/sql/',
  },
  {
    term: 'read replica',
    meaning: 'A copy of the database that serves reads, behind the primary that takes writes.',
    href: '/sql/',
  },
  {
    term: 'sharding',
    meaning: 'Splitting data over several databases by a key.',
    href: '/newsql/',
  },
  {
    term: 'TTL',
    meaning: 'Time to live: how long a record or a cached value is kept before it expires.',
    href: '/cache/#aside',
  },
  {
    term: 'URN',
    meaning:
      'In leyyo, `<entity>:<isolation values>:<id>` of a record: a derived key for events and logs, never stored.',
    href: '/entity/#events',
  },
  {
    term: 'view',
    meaning: 'In leyyo, the shape of a record sent to clients, projected and never stored.',
    href: '/dtos/#views',
  },
];
