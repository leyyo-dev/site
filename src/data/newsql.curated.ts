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
    level: 'beginner',
    label: 'A NewSQL connection is a SQL connection',
    summary:
      'A NewSQL database (CockroachDB, YugabyteDB, TiDB, Google Cloud Spanner) is SQL spread over many nodes: it keeps transactions and SQL while it grows by adding servers and survives the loss of one. So its driver is a driver of `@leyyo/sql`: the connection is set up like any other in `main.ts`, lives in the same pool (`sqls`), is injected with `@InjectSql`, is opened and closed by `SqlHost`, and has the same `execute`, `transaction`, `@Transactional`, `stream`, `batch` and errors as the SQL page shows. A driver that speaks another database’s protocol extends that driver: CockroachDB and YugabyteDB are a `SqlPostgres` on its `pg`, TiDB a `SqlMysql` on its `mysql2`, each with its own `tech` (`cockroachdb`, `yugabytedb`, `tidb`, `spanner`), its own config (`NEWSQL_COCKROACHDB_*`, never the keys of PostgreSQL, which name another server) and its own default port.',
    examples: [
      {
        id: 'newsql-connect',
        title: 'Four NewSQL connections in the pool of SQL',
        intro:
          'Set up and attached, not opened (no server here); `SqlHost` would open them at the start.',
        kind: 'run',
        logs: false,
        code: `import { sqls } from '@leyyo/sql';
import { NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { NewsqlYugabytedb } from '@leyyo/newsql-yugabytedb';
import { NewsqlTidb } from '@leyyo/newsql-tidb';
import { NewsqlSpanner } from '@leyyo/newsql-spanner';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [], // with SqlHost here, the start would open them
  setup: () => {
    NewsqlCockroachdb.create('orders').configure({ host: 'crdb.internal', database: 'velo', user: 'velo' }).attach(); // NEWSQL_COCKROACHDB_ORDERS_*
    NewsqlYugabytedb.create('ledger').configure({ host: 'yb.internal', database: 'velo', user: 'velo' }).attach();
    NewsqlTidb.create('events').configure({ host: 'tidb.internal', database: 'velo', user: 'velo' }).attach();
    NewsqlSpanner.create('accounts').configure({ projectId: 'velo-prod', instance: 'main', database: 'accounts' }).attach();
  },
});

out('connections', sqls.list().map((connection) => \`\${connection.name}: \${connection.tech}\`));
await app.stop(); // hide`,
      },
      {
        id: 'newsql-connect-typed',
        title: 'The ledger, by the class it extends',
        intro:
          'YugabyteDB is a `SqlPostgres`, so a service asks for it as one and gets the typed client of `pg`.',
        kind: 'run',
        logs: false,
        code: `import { sqls } from '@leyyo/sql';
import { SqlPostgres } from '@leyyo/sql-postgres';
import { NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { NewsqlYugabytedb } from '@leyyo/newsql-yugabytedb';
import { NewsqlTidb } from '@leyyo/newsql-tidb';
import { NewsqlSpanner } from '@leyyo/newsql-spanner';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [], // with SqlHost here, the start would open them
  setup: () => {
    NewsqlCockroachdb.create('orders').configure({ host: 'crdb.internal', database: 'velo', user: 'velo' }).attach(); // NEWSQL_COCKROACHDB_ORDERS_*
    NewsqlYugabytedb.create('ledger').configure({ host: 'yb.internal', database: 'velo', user: 'velo' }).attach();
    NewsqlTidb.create('events').configure({ host: 'tidb.internal', database: 'velo', user: 'velo' }).attach();
    NewsqlSpanner.create('accounts').configure({ projectId: 'velo-prod', instance: 'main', database: 'accounts' }).attach();
  },
});

const ledger = sqls.get(SqlPostgres, 'ledger');
out('ledger.tech', ledger.tech);
await app.stop(); // hide`,
      },
    ],
    nest: 'The `postgres` or `mysql` driver of TypeORM or Prisma pointed at CockroachDB or TiDB, with the differences (retries, error codes, default ports) handled by hand.',
  },
  {
    id: 'params',
    level: 'beginner',
    label: 'Parameters, in each dialect',
    summary:
      'Values go into a statement as parameters, written the way the protocol writes them: `$1`, `$2` on CockroachDB and YugabyteDB, `?` (an array) or `:name` (an object) on TiDB, `@name` (an object) on Spanner. The statement itself is the database’s own SQL; the driver does not translate it. Spanner checks the type of every parameter against its use, so the driver sends a type with each (`INT64` for an integer, `FLOAT64` otherwise, `JSON` for an object), and a `NewsqlSpannerParam` gives one where the value cannot tell it (a null for an `INT64` column).',
    examples: [
      {
        id: 'newsql-params',
        title: 'The same update on each database',
        intro: 'In a service; only the parameters are written differently.',
        kind: 'code',
        code: `// CockroachDB, YugabyteDB
await sqls.get('orders').execute('UPDATE bikes SET hourly_eur = $1 WHERE id = $2', [9, 'b-17']);

// TiDB
await sqls.get('events').execute('UPDATE bikes SET hourly_eur = :eur WHERE id = :id', { eur: 9, id: 'b-17' });

// Spanner: named, typed; a null for an INT64 column says its type
import { NewsqlSpannerParam } from '@leyyo/newsql-spanner';
await sqls.get('accounts').execute('UPDATE riders SET age = @age, note = @note WHERE id = @id', {
  id: 'u-7',
  age: new NewsqlSpannerParam(null, 'int64'),
  note: null, // STRING
});`,
      },
    ],
    nest: "The parameters of each library, and Spanner’s types by hand (`{ type: 'int64' }` beside every value).",
  },
  {
    id: 'retries',
    principles: ['retry-backoff'],
    level: 'expert',
    label: 'Transactions the database asks to run again',
    summary:
      'A distributed database keeps transactions serializable by stopping one of two that conflict and asking the client to run it again: CockroachDB’s `40001` ("restart transaction"), YugabyteDB’s "Restart read required", TiDB’s write conflict (`9007`), Spanner’s `ABORTED`. Each driver maps them to the one class `SqlDeadlockError`, so the answer is written once: `retries` of a transaction (or of `@Transactional`) runs the whole work again that many times, after 50, 100, 200 ms and so on (at most a second, ±20 %). A transaction runs once by default (a restart is then thrown as `SqlDeadlockError` and the work rolled back), because running work twice is only safe when it is idempotent; an outcome the database cannot tell (an ambiguous commit, `40003`) is never retried.',
    examples: [
      {
        id: 'newsql-retries',
        title: 'A booking that conflicts twice, then commits',
        intro:
          'SQLite in memory stands for the database; `book` throws the error a NewSQL driver maps a restart to, the first two times.',
        kind: 'run',
        logs: false,
        code: `import { SqlDeadlockError, SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const db = sqls.get();
await db.execute('CREATE TABLE bookings (id TEXT PRIMARY KEY, bike_id TEXT NOT NULL)');

let attempts = 0;
async function book(id: string): Promise<void> {
  attempts++;
  await db.execute('INSERT INTO bookings VALUES (?, ?)', [id, 'b-17']);
  if (attempts <= 2) throw new SqlDeadlockError({ database: 'main', op: 'commit' }); // CockroachDB's 40001, twice
}

await db.transaction(() => book('k-1'), { retries: 3 });
out('attempts', attempts);

const { rows } = await db.execute('SELECT id FROM bookings');
out('bookings', rows);
await app.stop(); // hide`,
      },
      {
        id: 'newsql-retries-once',
        title: 'The same booking without retries',
        intro: 'The transaction runs once; its insert is rolled back.',
        kind: 'run',
        logs: false,
        code: `import { SqlDeadlockError, SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const db = sqls.get();
await db.execute('CREATE TABLE bookings (id TEXT PRIMARY KEY, bike_id TEXT NOT NULL)');

let attempts = 0;
async function book(id: string): Promise<void> {
  attempts++;
  await db.execute('INSERT INTO bookings VALUES (?, ?)', [id, 'b-17']);
  if (attempts <= 2) throw new SqlDeadlockError({ database: 'main', op: 'commit' }); // CockroachDB's 40001, twice
}

try {
  await db.transaction(() => book('k-2'));
} catch (e) {
  if (e instanceof SqlDeadlockError) {
    out('error', e.name);
  }
}

const { rows } = await db.execute('SELECT id FROM bookings');
out('bookings', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'A retry loop written around each transaction, matching `40001` on CockroachDB, `9007` on TiDB and `ABORTED` on Spanner by hand.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of each database, as the classes of SQL',
    summary:
      'Each driver maps its database’s own codes to the classes of `@leyyo/sql`, on top of those of the protocol it speaks: a conflict to retry is `SqlDeadlockError` (409), a node or a region that cannot answer `SqlUnavailableError` (503, the only one that marks the connection down), a statement stopped for its time `SqlTimeoutError` (504), a limit of the cluster (too many connections, a busy TiKV, `RESOURCE_EXHAUSTED`) `SqlQuotaError` or `NewsqlQuotaError` (429), a duplicate key `SqlDuplicateError` (409). By database: CockroachDB `40001` (restart transaction) is `SqlDeadlockError`, `40003` (an ambiguous result) `SqlUnavailableError`, `57014` (statement timeout) `SqlTimeoutError`, `53300` (too many connections) `SqlQuotaError`; YugabyteDB `XX000` with "Restart read required" `SqlDeadlockError`; TiDB `9007` (write conflict) `SqlDeadlockError`, `9005` (region unavailable) `SqlUnavailableError`, `9003` (TiKV busy) `NewsqlQuotaError`; Spanner `ABORTED` (10) `SqlDeadlockError`, `ALREADY_EXISTS` (6) `SqlDuplicateError`, `RESOURCE_EXHAUSTED` (8) `NewsqlQuotaError`. A driver’s `mapError(e, op)` does the mapping. So a service catches the same class on PostgreSQL and on CockroachDB, and moving between them changes no handler.',
    examples: [
      {
        id: 'newsql-errors',
        title: 'A rider who signs up twice, on Spanner',
        intro: 'The same handler as on PostgreSQL.',
        kind: 'code',
        code: `@Injectable()
export class RiderService {
  @InjectSql('accounts') accessor db!: SqlBase;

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
    level: 'expert',
    label: 'Statements stopped on the server',
    summary:
      'A statement that runs too long must stop on the server too, not only in the client that gave up. CockroachDB and YugabyteDB take `statementTimeoutMs` (5 minutes) at connect as their `statement_timeout`, so the server cancels the statement itself (`SqlTimeoutError`); a stream reads through a cursor, each `FETCH` bounded the same way. TiDB destroys the connection and stops the statement with `KILL QUERY`, which TiDB routes to the right server with its global kill (since 6.1), within `killTimeoutMs` (5 s). Spanner makes the time the deadline of the gRPC call, so Spanner stops the statement; a schema change, whose backfill can take far longer, has its own `schemaTimeoutMs` (30 minutes) and is cancelled on the server past it.',
    examples: [
      {
        id: 'newsql-timeouts',
        title: 'The limits, per connection',
        intro: 'In `main.ts`; each is also a key of the environment.',
        kind: 'code',
        code: `import { NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { NewsqlTidb } from '@leyyo/newsql-tidb';
import { NewsqlSpanner } from '@leyyo/newsql-spanner';

NewsqlCockroachdb.create('orders')
  .configure({ host, database, user, password, statementTimeoutMs: 10_000 }) // NEWSQL_COCKROACHDB_ORDERS_STATEMENT_TIMEOUT_MS
  .attach();
NewsqlTidb.create('events')
  .configure({ host, database, user, password, statementTimeoutMs: 30_000, killTimeoutMs: 5_000 }) // KILL QUERY within 5 s
  .attach();
NewsqlSpanner.create('accounts')
  .configure({ projectId, instance, database, statementTimeoutMs: 20_000, schemaTimeoutMs: 3_600_000 }) // a backfill of an hour
  .attach();`,
      },
    ],
    nest: 'A timeout of the client, if set; the statement goes on on the server.',
  },
  {
    id: 'spanner',
    level: 'expert',
    label: 'Spanner: a project, not a host',
    summary:
      'Spanner is not reached by host and user: the options name the project, the instance and the database, and the credentials are those of `@leyyo/cloud-gcp` (a service account key or a Workload Identity Federation configuration in `credentialsJson`, `impersonateServiceAccount`, or Application Default Credentials; none on the emulator, `SPANNER_EMULATOR_HOST`). `execute` runs a query in a single-use read-only transaction, a DML statement in a read-write transaction of its own, and a schema change through `updateSchema`, waiting until it is done. `transaction(work)` is a read-write transaction of Spanner, a read-only one a strong snapshot; Spanner is serializable whatever `isolation` asks. Mutations and stale reads go through `native`, the client’s `Database`.',
    examples: [
      {
        id: 'newsql-spanner',
        title: 'Spanner on Google Cloud, and on the emulator',
        intro: 'In `main.ts` and in a service.',
        kind: 'code',
        code: `import { NEWSQL_SPANNER_CONFIG, NewsqlSpanner } from '@leyyo/newsql-spanner';

NewsqlSpanner.create('accounts').configure(NEWSQL_SPANNER_CONFIG).attach();
// NEWSQL_SPANNER_ACCOUNTS_PROJECT_ID (or GOOGLE_CLOUD_PROJECT), _INSTANCE, _DATABASE,
// _CREDENTIALS_JSON (secret) or _IMPERSONATE_SERVICE_ACCOUNT; locally SPANNER_EMULATOR_HOST=localhost:9010

const accounts = sqls.get('accounts');
await accounts.execute('CREATE TABLE riders (id STRING(36) NOT NULL, name STRING(MAX)) PRIMARY KEY (id)'); // waits for updateSchema
await accounts.transaction(async () => {
  await accounts.execute('INSERT INTO riders (id, name) VALUES (@id, @name)', { id: 'u-7', name: 'Ada' });
}, { retries: 3 }); // ABORTED runs it again; the work is idempotent here`,
      },
    ],
    nest: '`@google-cloud/spanner` as a provider, with its own transactions and types; nothing shared with the other SQL connections of the service.',
  },
  {
    id: 'knex',
    level: 'expert',
    label: 'Knex, and the rest of SQL',
    summary:
      "A service that builds its statements with Knex keeps doing so: `import '@leyyo/newsql-cockroachdb/knex'` (or `-yugabytedb/knex`, `-tidb/knex`) registers the type of `@leyyo/sql-knex`, and `SqlKnex.create().configure('cockroachdb').attach()` builds on the NewSQL connection. Knex has no Spanner dialect, so there is none for it. Everything else of SQL is the same and lives on the SQL page: transactions and `@Transactional` with their propagation, streams through a cursor, batches, named connections, health checks and metrics (`op` and `result` of `sql_operations_total`, with the driver’s `tech`), hooks (`sqls.hook(...)` hears the NewSQL connections open with their own `tech`), migrations of `@leyyo/sql-migrate`.",
    examples: [
      {
        id: 'newsql-knex',
        title: 'Knex on CockroachDB',
        intro: 'In `main.ts` and in a repository.',
        kind: 'code',
        code: `import '@leyyo/newsql-cockroachdb/knex';
import { NEWSQL_COCKROACHDB_CONFIG, NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { SqlKnex } from '@leyyo/sql-knex';

NewsqlCockroachdb.create().configure(NEWSQL_COCKROACHDB_CONFIG).attach();
SqlKnex.create().configure('cockroachdb').attach();

const cheap = await knex('bikes').where('hourly_eur', '<', 10).orderBy('hourly_eur').select('id', 'model');`,
      },
    ],
    nest: 'Knex or an ORM configured for PostgreSQL and pointed at CockroachDB; its retries and error codes are not the ORM’s concern.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'The drivers',
    summary:
      'CockroachDB (port 26257) and YugabyteDB YSQL (5433) on the `pg` of `@leyyo/sql-postgres`, TiDB (4000) on the `mysql2` of `@leyyo/sql-mysql`, Spanner on `@google-cloud/spanner`. The protocol’s library is a peer dependency, so a process that also talks to PostgreSQL keeps one `pg`. Every driver on a host reads the same server keys under its prefix (`_HOST`, `_PORT`, `_DATABASE`, `_USER`, `_PASSWORD`, `_POOL_*`, the timeouts, `_SSL`), with no aliases: `PGHOST` and `SQL_POSTGRES_*` name another server. One host per connection: YugabyteDB’s smart driver (load balancing over the nodes) is not used; a load balancer in front of the cluster does that work.',
    examples: [
      {
        id: 'newsql-drivers',
        title: 'The setup line, per database',
        intro: 'In `main.ts`; the services do not change.',
        kind: 'code',
        code: `import { NEWSQL_COCKROACHDB_CONFIG, NewsqlCockroachdb } from '@leyyo/newsql-cockroachdb';
import { NEWSQL_YUGABYTEDB_CONFIG, NewsqlYugabytedb } from '@leyyo/newsql-yugabytedb';
import { NEWSQL_TIDB_CONFIG, NewsqlTidb } from '@leyyo/newsql-tidb';

NewsqlCockroachdb.create().configure(NEWSQL_COCKROACHDB_CONFIG).attach(); // NEWSQL_COCKROACHDB_HOST, _PORT (26257), _DATABASE, _USER, _PASSWORD
NewsqlYugabytedb.create('ledger').configure(NEWSQL_YUGABYTEDB_CONFIG).attach(); // NEWSQL_YUGABYTEDB_LEDGER_* (5433)
NewsqlTidb.create('events')
  .configure(NEWSQL_TIDB_CONFIG) // NEWSQL_TIDB_EVENTS_* (4000)
  .native({ ssl: { minVersion: 'TLSv1.2' } }) // mysql2's own options
  .attach();`,
      },
    ],
    nest: 'The configuration of each library read by hand; a variable of the protocol (`PGHOST`) may point the driver at the wrong server.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A NewSQL driver of your own',
    summary:
      'A NewSQL database that speaks the PostgreSQL or MySQL protocol gets a driver by extending that driver (`SqlPostgres`, `SqlMysql`) and implementing `NewsqlBase` of `@leyyo/newsql`: its own `tech` and `defaultPort`, a config class that extends `NewsqlServerConfig` under its own prefix, `newsqlPorts.withDefault(options, library, port)` for the port when none is given, and `errorClassOf` for the codes its database adds (a restart to `SqlDeadlockError`, a lost node to `SqlUnavailableError`), falling back to the protocol’s mapping. A database with its own client extends `SqlBase` instead, as Spanner does. The shared suite of `@leyyo/sql` runs against it like against every SQL driver.',
    examples: [
      {
        id: 'newsql-own-driver',
        title: 'The shape of a driver on the PostgreSQL protocol',
        intro: 'What CockroachDB’s driver writes, in short.',
        kind: 'code',
        code: `import { Config } from '@leyyo/core';
import { SqlDeadlockError, SqlUnavailableError, type SqlErrorClass } from '@leyyo/sql';
import { SqlPostgres, type SqlPostgresOptions } from '@leyyo/sql-postgres';
import { NewsqlServerConfig, newsqlPorts, type NewsqlBase } from '@leyyo/newsql';

export const NEWSQL_ACME_CONFIG = 'acme.newsql.NewsqlAcmeConfig';
@Config(NEWSQL_ACME_CONFIG, { prefix: 'NEWSQL_ACME', onDemand: true })
export class NewsqlAcmeConfig extends NewsqlServerConfig implements SqlPostgresOptions {}

const CODES: Readonly<Record<string, SqlErrorClass>> = {
  'AC001': SqlDeadlockError, // the database asks to run the transaction again
  'AC002': SqlUnavailableError, // a node of the cluster is gone
};

export class NewsqlAcme extends SqlPostgres implements NewsqlBase {
  readonly defaultPort: number = 26300;
  // static create(name?): the setup, with tech 'acme' and NEWSQL_ACME_CONFIG
  protected override open(options: SqlPostgresOptions) {
    return super.open(newsqlPorts.withDefault(options, this.$leyyo.library, this.defaultPort));
  }
  protected override errorClassOf(e: unknown): SqlErrorClass | undefined {
    const code = typeof e === 'object' && e !== null && 'code' in e ? String(e.code) : undefined;
    return (code === undefined ? undefined : CODES[code]) ?? super.errorClassOf(e);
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
