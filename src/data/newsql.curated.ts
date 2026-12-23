/**
 * The NewSQL page (`/newsql/`), in four parts: a NewSQL connection is a SQL connection,
 * parameters in each dialect; transactions the database asks to run again, the errors of each
 * database mapped to the classes of `@leyyo/sql`, statements stopped on the server, Spanner's
 * parameter types and schema changes, Knex, the drivers; a NewSQL driver of your own. The drivers
 * need their servers, so the examples that run build the connections without opening them (their
 * setup, their place in the pool) and run transactions on SQLite in memory; the rest is code. Each
 * example's code is run as it is by `npm run examples:generate newsql` (`commands/examples.cjs`);
 * its outputs go into `newsql.generated.json`. The page draws them `natural`
 * (`src/components/natural.ts`): each `out('label', expr);` is shown as `console.log(expr);`, one
 * scenario each; the stop of the test kit is a hidden line.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const NEWSQL_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A NewSQL connection is a SQL connection',
    summary:
      'A NewSQL database (CockroachDB, YugabyteDB, TiDB, Google Cloud Spanner) is SQL spread over many nodes: it keeps transactions and SQL while it grows by adding servers and survives the loss of one. So its driver is a driver of `@leyyo/sql`: the connection is set up like any other in `main.ts`, lives in the same pool (`sqls`), is injected with `@InjectSql`, is opened by `SqlHost` on its first statement (at the start when eager, or with `SQL_EAGER`) and closed by it at the end, and has the same `execute`, `transaction`, `@Transactional`, `stream`, `batch` and errors as the SQL page shows. A driver that speaks another database’s protocol extends that driver: CockroachDB and YugabyteDB are a `SqlPostgres` on its `pg`, TiDB a `SqlMysql` on its `mysql2`, each with its own `tech` (`cockroachdb`, `yugabytedb`, `tidb`, `spanner`), its own config (`NEWSQL_COCKROACHDB_*`, never the keys of PostgreSQL, which name another server) and its own default port. Why no pool of its own: a NewSQL database is a SQL database, so everything built on SQL connections (knex, migrations with one history and one lock) works on it without knowing it; `NewsqlBase` is an interface, not a base class, because the drivers already extend the classes of `@leyyo/sql-postgres` and `@leyyo/sql-mysql` (newsql-mono’s design, section 2).',
    examples: [
      {
        id: 'newsql-connect',
        title: 'Orders on CockroachDB, the ledger on YugabyteDB, the same pool',
        intro:
          'Velo opened in a second country and the orders database had to survive a lost data centre. The orders moved to CockroachDB and the ledger to YugabyteDB; the repositories kept `@InjectSql`, and the ledger service still asks for a `SqlPostgres`, because YugabyteDB is one. There is no server on this page, so the connections are set up and not opened; `SqlHost` would open each on its first statement, or at the start when eager.',
        kind: 'run',
        logs: false,
        code: `import { sqls } from '@leyyo/sql';
import { SqlPostgres } from '@leyyo/sql-postgres';
import { NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { NewsqlSpanner } from '@leyyo/newsql-spanner';
import { NewsqlTidb } from '@leyyo/newsql-tidb';
import { NewsqlYugabytedb } from '@leyyo/newsql-yugabytedb';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  NewsqlCockroachdb.create('orders').configure({ host: 'crdb.internal', database: 'velo', user: 'velo' }).attach(); // NEWSQL_COCKROACHDB_ORDERS_*
  NewsqlYugabytedb.create('ledger').configure({ host: 'yb.internal', database: 'velo', user: 'velo' }).attach();
  NewsqlTidb.create('events').configure({ host: 'tidb.internal', database: 'velo', user: 'velo' }).attach();
  NewsqlSpanner.create('accounts').configure({ projectId: 'velo-prod', instance: 'main', database: 'accounts' }).attach();
}
const app = await testKit.app({ classes: [], setup: main }); // hide

// src/health/connections.job.ts: one pool for every SQL database
out('connections', sqls.list().map((connection) => \`\${connection.name}: \${connection.tech}\`));

// src/ledger/ledger.service.ts: YugabyteDB is a SqlPostgres, with pg's typed client
const ledger = sqls.get(SqlPostgres, 'ledger');
out('ledger.tech', ledger.tech);
await app.stop(); // hide`,
      },
    ],
    nest: 'The `postgres` or `mysql` driver of TypeORM or Prisma pointed at CockroachDB or TiDB, with the differences (retries, error codes, default ports) handled by hand.',
  },
  {
    id: 'params',
    level: 'build',
    label: 'Parameters, in each dialect',
    summary:
      'Values go into a statement as parameters, written the way the protocol writes them: `$1`, `$2` on CockroachDB and YugabyteDB, `?` (an array) or `:name` (an object) on TiDB, `@name` (an object) on Spanner. The statement itself is the database’s own SQL; the driver does not translate it. Spanner checks the type of every parameter against its use, so the driver sends a type with each (`INT64` for an integer, `FLOAT64` otherwise, `JSON` for an object), and a `NewsqlSpannerParam` gives one where the value cannot tell it (a null for an `INT64` column).',
    examples: [
      {
        id: 'newsql-params',
        title: 'A price change, written for each database',
        intro:
          'Raising the hourly price of bike b-17 is one line of SQL; the values travel as parameters, spelled as each database spells them. On Spanner a null says nothing about its type, so the age column gets a typed parameter.',
        kind: 'code',
        code: `// src/fleet/pricing.repo.ts
import { sqls } from '@leyyo/sql';
import { NewsqlSpannerParam } from '@leyyo/newsql-spanner';

export async function setPrice(bikeId: string, eur: number): Promise<void> {
  // CockroachDB, YugabyteDB: $1, $2
  await sqls.get('orders').execute('UPDATE bikes SET hourly_eur = $1 WHERE id = $2', [eur, bikeId]);
  // TiDB: :name, from an object
  await sqls.get('events').execute('UPDATE bikes SET hourly_eur = :eur WHERE id = :id', { eur, id: bikeId });
}

// src/riders/rider.repo.ts: Spanner checks every parameter's type against its column
export async function forgetAge(riderId: string): Promise<void> {
  await sqls.get('accounts').execute('UPDATE riders SET age = @age, note = @note WHERE id = @id', {
    id: riderId,
    age: new NewsqlSpannerParam(null, 'int64'), // a null for an INT64 column says its type
    note: null, // STRING, the default for a null
  });
}`,
      },
    ],
    nest: "The parameters of each library, and Spanner’s types by hand (`{ type: 'int64' }` beside every value).",
  },
  {
    id: 'retries',
    principles: ['retry-backoff'],
    level: 'scale',
    label: 'Transactions the database asks to run again',
    summary:
      'A distributed database keeps transactions serializable by stopping one of two that conflict and asking the client to run it again: CockroachDB’s `40001` ("restart transaction"), YugabyteDB’s "Restart read required", TiDB’s write conflict (`9007`), Spanner’s `ABORTED`. Each driver maps them to the one class `SqlDeadlockError`, so the answer is written once: `retries` of a transaction (or of `@Transactional`) runs the whole work again that many times, after 50, 100, 200 ms and so on (at most a second, ±20 %). A transaction runs once by default (a restart is then thrown as `SqlDeadlockError` and the work rolled back), because running work twice is only safe when it is idempotent; an outcome the database cannot tell (an ambiguous commit, `40003`) is never retried.\n\n**The library’s own client in a transaction.** Inside a transaction (`transaction(...)`, `@Transactional`) `db.activeNative()` of `@leyyo/sql` is the client of the library that holds it, for the statements of an ORM, a query builder or the library itself that must run in it: pg’s `PoolClient` on CockroachDB and YugabyteDB, mysql2’s `PoolConnection` on TiDB, the library’s `Transaction` on Spanner (the strong `Snapshot` of a read-only one, which only reads); `undefined` outside a transaction. Its statements are committed and rolled back with the transaction, checked on each driver by the shared suite. Never commit, roll back or release it yourself (on TiDB neither destroy it nor run DDL on it; on Spanner never call its `begin`, `commit`, `rollback` or `end`); the rules are in the README of `@leyyo/sql`. On Spanner its own calls (`runUpdate`, `batchUpdate`, `insert` and the other mutations, `read`) so join a Leyyo transaction without a second way to begin one, in the library’s own form: a JS number is a FLOAT64 unless `types` says `int64`.',
    examples: [
      {
        id: 'newsql-retries',
        title: 'Two riders, one bike, and a database that says “try again”',
        intro:
          'At rush hour two riders booked the same bike at the same moment, and CockroachDB stopped one booking with `40001`, “restart transaction”. That is normal on a distributed database, not a failure: the booking runs again and commits. SQLite in memory stands for CockroachDB here, and a hidden stand-in throws the error the CockroachDB driver maps a restart to, the first two times. Booking is safe to run again, which is why this one says `retries: 3`.',
        kind: 'run',
        logs: false,
        code: `import { SqlDeadlockError, SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: in production NewsqlCockroachdb.configure(NEWSQL_COCKROACHDB_CONFIG)
function main(): void {
  SqlSqlite.create().configure({ file: ':memory:' });
}
const app = await testKit.app({ classes: [SqlHost], setup: main }); // hide
await sqls.get().execute('CREATE TABLE bookings (id TEXT PRIMARY KEY, bike_id TEXT NOT NULL)'); // hide
let attempts = 0; // hide

// src/bookings/booking.service.ts
async function book(id: string, bikeId: string): Promise<void> {
  attempts++; // hide
  await sqls.get().execute('INSERT INTO bookings VALUES (?, ?)', [id, bikeId]);
  if (attempts <= 2) throw new SqlDeadlockError({ database: 'main', op: 'commit' }); // hide
}

// The whole booking runs again after 50, 100, 200 ms; its insert is rolled back each time
await sqls.get().transaction(() => book('k-1', 'b-17'), { retries: 3 });
out('attempts', attempts);
const { rows } = await sqls.get().execute('SELECT id FROM bookings');
out('bookings', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'A retry loop written around each transaction, matching `40001` on CockroachDB, `9007` on TiDB and `ABORTED` on Spanner by hand.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of each database, as the classes of SQL',
    summary:
      'Each driver maps its database’s own codes to the classes of `@leyyo/sql`, on top of those of the protocol it speaks: a conflict to retry is `SqlDeadlockError` (409), a node or a region that cannot answer `SqlUnavailableError` (503, the only one that marks the connection down), a statement stopped for its time `SqlTimeoutError` (504), a limit of the cluster (too many connections, a busy TiKV, `RESOURCE_EXHAUSTED`) `SqlQuotaError` or `NewsqlQuotaError` (429), a duplicate key `SqlDuplicateError` (409). By database: CockroachDB `40001` (restart transaction) is `SqlDeadlockError`, `40003` (an ambiguous result) `SqlUnavailableError`, `57014` (statement timeout) `SqlTimeoutError`, `53300` (too many connections) `SqlQuotaError`; YugabyteDB `XX000` with "Restart read required" `SqlDeadlockError`; TiDB `9007` (write conflict) `SqlDeadlockError`, `9005` (region unavailable) `SqlUnavailableError`, `9003` (TiKV busy) `NewsqlQuotaError`; Spanner `ABORTED` (10) `SqlDeadlockError`, `ALREADY_EXISTS` (6) `SqlDuplicateError`, `RESOURCE_EXHAUSTED` (8) `NewsqlQuotaError`. A driver’s `mapError(e, op)` does the mapping. So a service catches the same class on PostgreSQL and on CockroachDB, and moving between them changes no handler.',
    examples: [
      {
        id: 'newsql-errors',
        title: 'A rider who signs up twice, on Spanner as on PostgreSQL',
        intro:
          'The accounts moved from PostgreSQL to Spanner, and the sign-up code did not change: a taken id is `SqlDuplicateError` on both, so the handler that turns it into “already registered” stayed as it was.',
        kind: 'code',
        code: `// src/riders/rider.service.ts
import { Injectable } from '@leyyo/core';
import { InjectSql, SqlDuplicateError, type SqlBase } from '@leyyo/sql';

@Injectable()
export class RiderService {
  @InjectSql('accounts')
  accessor db!: SqlBase;

  async signUp(id: string, name: string): Promise<'created' | 'taken'> {
    try {
      await this.db.execute('INSERT INTO riders (id, name) VALUES (@id, @name)', { id, name });
      return 'created';
    } catch (e) {
      if (e instanceof SqlDuplicateError) return 'taken'; // ALREADY_EXISTS (6) on Spanner, 23505 on CockroachDB
      throw e;
    }
  }
}`,
        result:
          "`signUp('u-7', 'Ada')` twice: `'created'`, then `'taken'`; on CockroachDB, YugabyteDB, TiDB and PostgreSQL alike.",
      },
    ],
    nest: 'The codes of each database matched by hand, beside those of the protocol it speaks.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Statements stopped on the server',
    summary:
      'A statement that runs too long must stop on the server too, not only in the client that gave up. CockroachDB and YugabyteDB take `statementTimeoutMs` (5 minutes) at connect as their `statement_timeout`, so the server cancels the statement itself (`SqlTimeoutError`); a stream reads through a cursor, each `FETCH` bounded the same way. TiDB destroys the connection and stops the statement with `KILL QUERY`, which TiDB routes to the right server with its global kill (since 6.1), within `killTimeoutMs` (5 s). Spanner makes the time the deadline of the gRPC call, so Spanner stops the statement; a schema change, whose backfill can take far longer, has its own `schemaTimeoutMs` (30 minutes) and is cancelled on the server past it.',
    examples: [
      {
        id: 'newsql-timeouts',
        title: 'Ten seconds for orders, an hour for a Spanner backfill',
        intro:
          'An order search without an index once kept a CockroachDB node busy long after the app had given up. Each connection now has a limit the server itself enforces; Spanner’s schema changes get their own, longer one, since adding an index to a big table backfills for a while.',
        kind: 'code',
        code: `// src/main.ts
import { NEWSQL_COCKROACHDB_CONFIG, NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { NewsqlSpanner } from '@leyyo/newsql-spanner';
import { NewsqlTidb } from '@leyyo/newsql-tidb';

// NEWSQL_COCKROACHDB_ORDERS_STATEMENT_TIMEOUT_MS=10000: the server cancels the statement itself
NewsqlCockroachdb.create('orders').configure(NEWSQL_COCKROACHDB_CONFIG);

// TiDB: the connection is dropped and KILL QUERY sent within 5 s
NewsqlTidb.create('events').configure({ host: 'tidb.internal', database: 'velo', user: 'velo', statementTimeoutMs: 30_000, killTimeoutMs: 5_000 });

// Spanner: the deadline of the call; a backfill of an hour for schema changes
NewsqlSpanner.create('accounts').configure({ projectId: 'velo-prod', instance: 'main', database: 'accounts', statementTimeoutMs: 20_000, schemaTimeoutMs: 3_600_000 });`,
      },
    ],
    nest: 'A timeout of the client, if set; the statement goes on on the server.',
  },
  {
    id: 'spanner',
    level: 'scale',
    label: 'Spanner: a project, not a host',
    summary:
      'Spanner is not reached by host and user: the options name the project, the instance and the database, and the credentials are those of `@leyyo/cloud-gcp` (a service account key or a Workload Identity Federation configuration in `credentialsJson`, `impersonateServiceAccount`, or Application Default Credentials; none on the emulator, `SPANNER_EMULATOR_HOST`). `execute` runs a query in a single-use read-only transaction, a DML statement in a read-write transaction of its own, and a schema change through `updateSchema`, waiting until it is done. `transaction(work)` is a read-write transaction of Spanner, a read-only one a strong snapshot; Spanner is serializable whatever `isolation` asks. Mutations and stale reads go through `native`, the client’s `Database`; inside a transaction, mutations and the library’s other calls go through `db.activeNative()`, the `Transaction` that holds it (above). Why credentials through `@leyyo/cloud-gcp` and never a key in the config of the driver: the same service account serves every Google service the app uses, and Workload Identity needs no key at all.',
    examples: [
      {
        id: 'newsql-spanner',
        title: 'Rider accounts on Spanner, and on the emulator on a laptop',
        intro:
          'Rider accounts live on Spanner in production. On a laptop the developer runs the Spanner emulator and sets one variable; the code is the same.',
        kind: 'code',
        code: `// src/main.ts
import { NEWSQL_SPANNER_CONFIG, NewsqlSpanner } from '@leyyo/newsql-spanner';

// NEWSQL_SPANNER_ACCOUNTS_PROJECT_ID (or GOOGLE_CLOUD_PROJECT), _INSTANCE, _DATABASE,
// _CREDENTIALS_JSON (secret) or _IMPERSONATE_SERVICE_ACCOUNT; locally SPANNER_EMULATOR_HOST=localhost:9010
NewsqlSpanner.create('accounts').configure(NEWSQL_SPANNER_CONFIG);

// src/riders/rider.setup.ts
import { sqls } from '@leyyo/sql';

const accounts = sqls.get('accounts');
await accounts.execute('CREATE TABLE riders (id STRING(36) NOT NULL, name STRING(MAX)) PRIMARY KEY (id)'); // waits for updateSchema
await accounts.transaction(async () => {
  await accounts.execute('INSERT INTO riders (id, name) VALUES (@id, @name)', { id: 'u-7', name: 'Ada' });
}, { retries: 3 }); // ABORTED runs it again; inserting one rider is safe to repeat`,
      },
    ],
    nest: '`@google-cloud/spanner` as a provider, with its own transactions and types; nothing shared with the other SQL connections of the service.',
  },
  {
    id: 'knex',
    level: 'scale',
    label: 'Knex, and the rest of SQL',
    summary:
      "A service that builds its statements with Knex keeps doing so: `import '@leyyo/newsql-cockroachdb/knex'` (or `-yugabytedb/knex`, `-tidb/knex`) registers the type of `@leyyo/sql-knex`, and `SqlKnex.create().configure('cockroachdb').attach()` builds on the NewSQL connection. Inside a transaction of that connection (`@Transactional`, `database.transaction(...)`) the knex of these three types runs on the client the transaction holds, so its statements are committed and rolled back with it, and a knex transaction begun inside is a savepoint of it. Knex has no Spanner dialect, so there is none for it. Everything else of SQL is the same and lives on the SQL page: transactions and `@Transactional` with their propagation, streams through a cursor, batches, named connections, health checks and metrics (`op` and `result` of `sql_operations_total`, with the driver’s `tech`), hooks (`sqls.hook(...)` hears the NewSQL connections open with their own `tech`), migrations of `@leyyo/sql-migrate`.",
    examples: [
      {
        id: 'newsql-knex',
        title: 'The reports team keeps its knex queries on CockroachDB',
        intro:
          'The reports were written with knex on PostgreSQL. After the move to CockroachDB, one import registers the dialect and the same query builder runs on the new connection.',
        kind: 'code',
        code: `// src/main.ts
import '@leyyo/newsql-cockroachdb/knex'; // registers the cockroachdb type of @leyyo/sql-knex
import { NEWSQL_COCKROACHDB_CONFIG, NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { SqlKnex } from '@leyyo/sql-knex';

NewsqlCockroachdb.create().configure(NEWSQL_COCKROACHDB_CONFIG);
SqlKnex.create().configure('cockroachdb');

// src/reports/cheap-bikes.report.ts
import { knexes } from '@leyyo/sql-knex';

export async function cheapBikes() {
  const knex = knexes.get().native;
  return knex('bikes').where('hourly_eur', '<', 10).orderBy('hourly_eur').select('id', 'model');
}`,
      },
    ],
    nest: 'Knex or an ORM configured for PostgreSQL and pointed at CockroachDB; its retries and error codes are not the ORM’s concern.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The drivers',
    summary:
      "CockroachDB (port 26257) and YugabyteDB YSQL (5433) on the `pg` of `@leyyo/sql-postgres`, TiDB (4000) on the `mysql2` of `@leyyo/sql-mysql`, Spanner on `@google-cloud/spanner`. The protocol’s library is a peer dependency, so a process that also talks to PostgreSQL keeps one `pg`. CockroachDB’s `INT` is `INT8`, 64-bit, and pg gives it as a string, so no digit is lost; a column declared `INT4` (or `INT2`) comes back as a number. Every driver on a host reads the same server keys under its prefix (`_HOST`, `_PORT`, `_DATABASE`, `_USER`, `_PASSWORD`, `_POOL_*`, the timeouts, `_SSL`, `_EAGER`), with no aliases: `PGHOST` and `SQL_POSTGRES_*` name another server. One host per connection: YugabyteDB’s smart driver (load balancing over the nodes) is not used; a load balancer in front of the cluster does that work. A connection opens on its first statement; `NEWSQL_{DRIVER}_EAGER` (`NEWSQL_TIDB_EVENTS_EAGER` for a named one) opens it at the start, and there is no `NEWSQL_EAGER`: the connections are in the `sql` area, so `SQL_EAGER` of `SqlConfig` is their area key and wins over both. Spanner’s library is at `@leyyo/newsql-spanner/sdk` (`import { spanner } from '@leyyo/newsql-spanner/sdk'`), no longer at its main entry; the others use the `pg` and `mysql2` of their parent drivers’ `/sdk`. Why no aliases such as `PGHOST`: a variable of the protocol names a PostgreSQL server, and a CockroachDB connection that picked it up by accident would talk to the wrong database.",
    examples: [
      {
        id: 'newsql-drivers',
        title: 'The setup line, per database',
        intro:
          'The orders, the ledger and the events each on their own database; the repositories do not know which. TiDB gets a TLS option that only `mysql2` knows, through `.native(...)`.',
        kind: 'code',
        code: `// src/main.ts
import { NEWSQL_COCKROACHDB_CONFIG, NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { NEWSQL_TIDB_CONFIG, NewsqlTidb } from '@leyyo/newsql-tidb';
import { NEWSQL_YUGABYTEDB_CONFIG, NewsqlYugabytedb } from '@leyyo/newsql-yugabytedb';

NewsqlCockroachdb.create().configure(NEWSQL_COCKROACHDB_CONFIG); // NEWSQL_COCKROACHDB_HOST, _PORT (26257), _DATABASE, _USER, _PASSWORD
NewsqlYugabytedb.create('ledger').configure(NEWSQL_YUGABYTEDB_CONFIG); // NEWSQL_YUGABYTEDB_LEDGER_* (5433)
NewsqlTidb.create('events')
  .configure(NEWSQL_TIDB_CONFIG) // NEWSQL_TIDB_EVENTS_* (4000)
  .native({ ssl: { minVersion: 'TLSv1.2' } }); // mysql2's own options`,
      },
    ],
    nest: 'The configuration of each library read by hand; a variable of the protocol (`PGHOST`) may point the driver at the wrong server.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A NewSQL driver of your own',
    summary:
      'A NewSQL database that speaks the PostgreSQL or MySQL protocol gets a driver by extending that driver (`SqlPostgres`, `SqlMysql`) and implementing `NewsqlBase` of `@leyyo/newsql`: its own `tech` and `defaultPort`, a config class that extends `NewsqlServerConfig` under its own prefix, `newsqlPorts.withDefault(options, library, port)` for the port when none is given, and `errorClassOf` for the codes its database adds (a restart to `SqlDeadlockError`, a lost node to `SqlUnavailableError`), falling back to the protocol’s mapping. A database with its own client extends `SqlBase` instead, as Spanner does. The shared suite of `@leyyo/sql` runs against it like against every SQL driver. Why reuse the protocol’s driver instead of writing a new one: the pool, the cursor streams, the parameter spelling and most error codes are already right, so the driver holds only what its database adds.',
    examples: [
      {
        id: 'newsql-own-driver',
        title: 'Acme, a database on the PostgreSQL protocol',
        intro:
          'A partner’s database, Acme, speaks the PostgreSQL protocol and adds two error codes of its own. Its driver is CockroachDB’s, in short: a `SqlPostgres` with its own port, its own keys and its own codes.',
        kind: 'code',
        code: `// src/acme/newsql-acme.ts
import { Config } from '@leyyo/core';
import { NewsqlServerConfig, newsqlPorts, type NewsqlBase } from '@leyyo/newsql';
import { SqlDeadlockError, SqlUnavailableError, type SqlErrorClass } from '@leyyo/sql';
import { SqlPostgres, type SqlPostgresOptions } from '@leyyo/sql-postgres';

export const NEWSQL_ACME_CONFIG = 'acme.newsql.NewsqlAcmeConfig';

@Config(NEWSQL_ACME_CONFIG, { prefix: 'NEWSQL_ACME', onDemand: true }) // read only when configured
export class NewsqlAcmeConfig extends NewsqlServerConfig implements SqlPostgresOptions {}

const CODES: Readonly<Record<string, SqlErrorClass>> = {
  AC001: SqlDeadlockError, // the database asks to run the transaction again
  AC002: SqlUnavailableError, // a node of the cluster is gone
};

export class NewsqlAcme extends SqlPostgres implements NewsqlBase {
  readonly defaultPort: number = 26300;
  // static create(name?): the setup, with tech 'acme' and NEWSQL_ACME_CONFIG
  protected override open(options: SqlPostgresOptions) {
    return super.open(newsqlPorts.withDefault(options, this.$leyyo.library, this.defaultPort));
  }
  protected override errorClassOf(e: unknown): SqlErrorClass | undefined {
    const code = typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : undefined;
    return (code === undefined ? undefined : CODES[code]) ?? super.errorClassOf(e); // then PostgreSQL's codes
  }
}`,
      },
    ],
    nest: 'A custom driver class of the ORM, if it allows one; error codes matched in each service otherwise.',
  },
];

/** The four drivers, what they speak and their default ports. */
export const NEWSQL_DRIVERS: readonly {
  pkg: string;
  database: string;
  extends: string;
  port: string;
  params: string;
}[] = [
  {
    pkg: '@leyyo/newsql-cockroachdb',
    database: 'CockroachDB',
    extends: '`SqlPostgres`, on `pg`',
    port: '26257',
    params: '`$1`',
  },
  {
    pkg: '@leyyo/newsql-yugabytedb',
    database: 'YugabyteDB (YSQL)',
    extends: '`SqlPostgres`, on `pg`',
    port: '5433',
    params: '`$1`',
  },
  {
    pkg: '@leyyo/newsql-tidb',
    database: 'TiDB',
    extends: '`SqlMysql`, on `mysql2`',
    port: '4000',
    params: '`?`, `:name`',
  },
  {
    pkg: '@leyyo/newsql-spanner',
    database: 'Google Cloud Spanner (GoogleSQL)',
    extends: '`SqlBase`, on `@google-cloud/spanner`',
    port: '-',
    params: '`@name`, typed',
  },
];

/** What each database asks to retry, and how its driver names it. */
export const NEWSQL_RETRIES: readonly { database: string; codes: string }[] = [
  {
    database: 'CockroachDB',
    codes: '`40001` (restart transaction); `40003` (ambiguous) is never retried',
  },
  {
    database: 'YugabyteDB',
    codes: '`40001`, and `XX000` with "Restart read required", "Try again" or a conflict',
  },
  {
    database: 'TiDB',
    codes: 'write conflict `9007`, retryable `8022`, `8002`, changed schema `8027`, `8028`',
  },
  { database: 'Spanner', codes: '`ABORTED`' },
];
