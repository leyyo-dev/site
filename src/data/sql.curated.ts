/**
 * The SQL page (`/sql/`), in four parts: a connection and its statements, named connections
 * from the environment; transactions, the errors of a database, streams and batches, health,
 * metrics and hooks; a driver of your own. The examples run on `@leyyo/sql-sqlite` with a database
 * in memory (`node:sqlite`, nothing to install); every driver behaves the same. Each example's code
 * is run as it is by `npm run examples:generate sql` (`commands/examples.cjs`); its outputs go into
 * `sql.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, so an example reads as an application's
 * code, one scenario each; the stop of the test kit is a hidden line.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SQL_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A connection and its statements',
    summary:
      'A connection is set up once in `main.ts` with its driver: `SqlPostgres.create().configure(...).attach()`; it opens when the application starts and closes when it stops. A class takes it with `@InjectSql()` and runs statements with `execute(sql, params)`, the parameters written as the database writes them (`$1` for PostgreSQL, `?` for SQLite and MySQL), never glued into the text. The answer is `{ rows, affected }` on every driver, so a repository moves from SQLite in its tests to PostgreSQL in production without a change.',
    examples: [
      {
        id: 'sql-connect',
        title: 'Bikes in a database',
        intro: 'SQLite in memory here; the same code runs on PostgreSQL with `$1` for `?`.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSql, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class BikeRepo {
  @InjectSql() accessor db!: SqlBase;

  async create(id: string, model: string, hourlyEur: number): Promise<number> {
    const { affected } = await this.db.execute('INSERT INTO bikes (id, model, hourly_eur) VALUES (?, ?, ?)', [id, model, hourlyEur]);
    return affected;
  }

  async cheaperThan(eur: number) {
    const { rows } = await this.db.execute('SELECT id, model FROM bikes WHERE hourly_eur < ? ORDER BY id', [eur]);
    return rows;
  }
}

const app = await testKit.app({
  classes: [BikeRepo, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach(); // main.ts
  },
});
const bikes = app.get(BikeRepo);
await bikes.db.execute('CREATE TABLE bikes (id TEXT PRIMARY KEY, model TEXT NOT NULL, hourly_eur INTEGER NOT NULL)');

const inserted = await bikes.create('b-17', 'Trail Blazer', 9);
out('inserted', inserted);
await bikes.create('b-21', 'City Glide', 6);

const cheap = await bikes.cheaperThan(8);
out('cheap', cheap);
await app.stop(); // hide`,
      },
    ],
    nest: 'TypeORM or Prisma in a module of your own, or a `pg` pool as a provider; each library answers in its own shape, and its connection is opened and closed by code you write.',
  },
  {
    id: 'named',
    level: 'beginner',
    label: 'Connections by name, from the environment',
    summary:
      "A driver reads its keys from the environment when it is given its config instead of options: `SqlPostgres.create().configure(SQL_POSTGRES_CONFIG)` reads `SQL_POSTGRES_HOST`, `SQL_POSTGRES_PASSWORD`, ... at the start, checked and masked like every config. A second connection has a name, `create('reports')`, and reads its own keys (`SQL_POSTGRES_REPORTS_*`) from a copy of the driver’s config, with no config written by the application. A class asks for it by name (`@InjectSql('reports')`, or `@InjectSql(SqlPostgres, 'reports')` for the driver’s typed client), and `sqls.get(name)` finds it anywhere: the same connection a class was given (`sqls.get()` is `main`).",
    examples: [
      {
        id: 'sql-named',
        title: 'The shop database and the reports database',
        intro: 'The environment of the deploy names a file for each.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSql, SqlHost, sqls, type SqlBase } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class ReportService {
  @InjectSql('reports') accessor reports!: SqlBase;
  @InjectSql(SqlSqlite) accessor shop!: SqlSqlite; // the driver's class: native is typed
}

const app = await testKit.app({
  classes: [ReportService, SqlHost],
  config: { SQL_SQLITE_FILE: ':memory:', SQL_SQLITE_REPORTS_FILE: ':memory:' }, // the environment of the deploy
  setup: () => {
    SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_*
    SqlSqlite.create('reports').configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_REPORTS_*
  },
});

out('connections', sqls.list().map((connection) => connection.name));
await app.stop(); // hide`,
      },
      {
        id: 'sql-named-report',
        title: 'Where the files came from',
        intro:
          '`report()` of the config tells the source of every key; the test kit gives them here, a deploy its environment.',
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { SqlHost } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  config: { SQL_SQLITE_FILE: ':memory:', SQL_SQLITE_REPORTS_FILE: ':memory:' },
  setup: () => {
    SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
    SqlSqlite.create('reports').configure(SQL_SQLITE_CONFIG).attach();
  },
});

const files = config.report().filter((entry) => entry.key.endsWith('_FILE'));
out('files', files.map((entry) => \`\${entry.key} from \${entry.source}\`));
await app.stop(); // hide`,
      },
    ],
    nest: 'A second TypeORM data source by name (`TypeOrmModule.forRootAsync({ name })`) with its own `ConfigService` keys, written by the application.',
  },
  {
    id: 'transactions',
    level: 'expert',
    label: 'Transactions',
    summary:
      '`transaction(work, options?)` runs the statements of `work` on one connection: committed when it ends, rolled back when it throws, and the error thrown again as it is. Inside it, every statement of the same connection joins it, also those of a repository that knows nothing of the transaction, so a service writes `@Transactional()` on its method, Spring’s way, and its repositories stay as they are. `isolation` and `isReadOnly` are the database’s own; `retries` runs the whole work again after a deadlock or a serialization failure; `propagation` says what an open transaction does: `required` (join or open), `requires-new`, `supports`, `mandatory`, `never`, `not-supported`.',
    examples: [
      {
        id: 'sql-transactions',
        title: 'A rental that takes a bike out of stock',
        intro: 'The second rental of the same bike fails half-way; nothing of it stays.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, Injectable, Inject } from '@leyyo/core';
import { InjectSql, SqlHost, Transactional, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class StockRepo {
  @InjectSql() accessor db!: SqlBase;

  async takeOut(bikeId: string): Promise<void> {
    const { affected } = await this.db.execute('UPDATE bikes SET in_stock = 0 WHERE id = ? AND in_stock = 1', [bikeId]);
    if (affected === 0) throw new ConflictError(\`Bike \${bikeId} is out\`, { bikeId });
  }
}

@Injectable()
class RentalService {
  @InjectSql() accessor db!: SqlBase;
  @Inject(StockRepo) accessor stock!: StockRepo;

  @Transactional() // the statements of the repository join it
  async rent(rentalId: string, bikeId: string): Promise<void> {
    await this.db.execute('INSERT INTO rentals (id, bike_id) VALUES (?, ?)', [rentalId, bikeId]);
    await this.stock.takeOut(bikeId);
  }
}

const app = await testKit.app({
  classes: [StockRepo, RentalService, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const rentals = app.get(RentalService);
const { db } = rentals;
await db.execute('CREATE TABLE bikes (id TEXT PRIMARY KEY, in_stock INTEGER NOT NULL)');
await db.execute('CREATE TABLE rentals (id TEXT PRIMARY KEY, bike_id TEXT NOT NULL)');
await db.execute("INSERT INTO bikes VALUES ('b-17', 1)");

await rentals.rent('r-1', 'b-17');
try {
  await rentals.rent('r-2', 'b-17');
} catch (e) {
  out('error', (e as ConflictError).message);
}

const { rows } = await db.execute('SELECT id FROM rentals');
out('rentals', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'TypeORM’s `dataSource.transaction(manager => ...)` hands a manager down to every repository by hand; `@Transactional` comes from a library (typeorm-transactional) with its own setup.',
  },
  {
    id: 'errors',
    level: 'expert',
    label: 'The errors of a database, by class',
    summary:
      'An error of the library is turned into a class of what it means, the same for every driver: a key that is taken is `SqlDuplicateError` (409), a constraint that failed (a `NOT NULL` column left out) `SqlIntegrityError` (422), a deadlock `SqlDeadlockError` (409), a statement that took too long `SqlTimeoutError` (504), a server that can not be reached `SqlUnavailableError` (503), a limit of the server `SqlQuotaError` (429), refused credentials `SqlAuthenticationError`, and a trigger’s own message `SqlRaisedError`, its message the trigger’s text. The message of the others names the connection and what failed (`SQL database main rejected the statement: the key is taken (execute)`). The library’s error is the cause, in the logs; an answer never carries a query, a host or a value of the row.',
    examples: [
      {
        id: 'sql-errors',
        title: 'A rider who signs up twice',
        intro: 'The e-mail is the key; the second sign-up is answered with a 409.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSql, SqlDuplicateError, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class Db {
  @InjectSql() accessor db!: SqlBase;
}

const app = await testKit.app({
  classes: [Db, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const { db } = app.get(Db);
await db.execute('CREATE TABLE riders (email TEXT PRIMARY KEY, name TEXT NOT NULL)');
await db.execute("INSERT INTO riders VALUES ('ada@velo.example', 'Ada')");

try {
  await db.execute('INSERT INTO riders VALUES (?, ?)', ['ada@velo.example', 'Ada L.']);
} catch (e) {
  if (e instanceof SqlDuplicateError) {
    out('error', e.message);
  }
}
await app.stop(); // hide`,
      },
      {
        id: 'sql-errors-raised',
        title: 'A trigger that says no',
        intro: 'The message of the trigger comes through as it is, in a `SqlRaisedError`.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSql, SqlHost, SqlRaisedError, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class Db {
  @InjectSql() accessor db!: SqlBase;
}

const app = await testKit.app({
  classes: [Db, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const { db } = app.get(Db);
await db.execute('CREATE TABLE riders (email TEXT PRIMARY KEY, name TEXT NOT NULL)');
await db.execute(\`CREATE TRIGGER no_test_riders BEFORE INSERT ON riders WHEN NEW.email LIKE '%@test.example'
  BEGIN SELECT RAISE(ABORT, 'test addresses are not riders'); END\`);

try {
  await db.execute('INSERT INTO riders VALUES (?, ?)', ['x@test.example', 'X']);
} catch (e) {
  if (e instanceof SqlRaisedError) {
    out('error', e.message);
  }
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A `QueryFailedError` of TypeORM with the driver’s code (`23505`, `ER_DUP_ENTRY`, `SQLITE_CONSTRAINT`) to read and map per database, by code of your own.',
  },
  {
    id: 'stream-batch',
    level: 'expert',
    label: 'Many rows: streams and batches',
    summary:
      '`stream(sql, params)` reads the rows of a select as they come (a server-side cursor on PostgreSQL, row streams elsewhere), so an export of a million rows never holds them all in memory; breaking off the loop ends the statement, and a stream nobody reads for `streamIdleTimeoutMs` (60 s) gives its connection back. `batch(sql, paramSets)` runs one statement for many parameter sets in one transaction, all or none. Every default time limit is a generous ceiling (a statement 5 minutes, a free connection of the pool 10 seconds) that only stops a caller from waiting for ever; each is an option of the driver, and `0` turns it off.',
    examples: [
      {
        id: 'sql-stream-batch',
        title: 'A thousand rentals in one batch',
        intro: 'One statement, a thousand parameter sets, one transaction.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSql, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class Db {
  @InjectSql() accessor db!: SqlBase;
}

const app = await testKit.app({
  classes: [Db, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const { db } = app.get(Db);
await db.execute('CREATE TABLE rentals (id TEXT PRIMARY KEY, minutes_late INTEGER NOT NULL)');

const rentals = Array.from({ length: 1000 }, (_, index) => [\`r-\${index + 1}\`, index % 7 === 0 ? 20 + index : 0]);
const result = await db.batch('INSERT INTO rentals (id, minutes_late) VALUES (?, ?)', rentals);
out('result', result);
await app.stop(); // hide`,
      },
      {
        id: 'sql-stream',
        title: 'The three latest returns, streamed',
        intro: 'The loop stops after three rows, and that ends the statement.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSql, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class Db {
  @InjectSql() accessor db!: SqlBase;
}

const app = await testKit.app({
  classes: [Db, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const { db } = app.get(Db);
await db.execute('CREATE TABLE rentals (id TEXT PRIMARY KEY, minutes_late INTEGER NOT NULL)');
const rentals = Array.from({ length: 1000 }, (_, index) => [\`r-\${index + 1}\`, index % 7 === 0 ? 20 + index : 0]); // hide
await db.batch('INSERT INTO rentals (id, minutes_late) VALUES (?, ?)', rentals); // hide

const late: unknown[] = [];
for await (const row of db.stream('SELECT id, minutes_late FROM rentals WHERE minutes_late > 0 ORDER BY minutes_late DESC')) {
  late.push(row);
  if (late.length === 3) break;
}
out('late', late);
await app.stop(); // hide`,
      },
      {
        id: 'sql-batch-all-or-none',
        title: 'A batch with a taken key',
        intro: 'The second set fails, so the first is not kept either.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSql, SqlDuplicateError, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class Db {
  @InjectSql() accessor db!: SqlBase;
}

const app = await testKit.app({
  classes: [Db, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const { db } = app.get(Db);
await db.execute('CREATE TABLE rentals (id TEXT PRIMARY KEY, minutes_late INTEGER NOT NULL)');
await db.execute("INSERT INTO rentals VALUES ('r-1', 0)");

try {
  await db.batch('INSERT INTO rentals (id, minutes_late) VALUES (?, ?)', [['r-2000', 5], ['r-1', 5]]);
} catch (e) {
  if (e instanceof SqlDuplicateError) {
    out('error', e.message);
  }
}

const { rows } = await db.execute("SELECT id FROM rentals WHERE id = 'r-2000'");
out('rows', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each library has its own (`createQueryBuilder().stream()`, `prisma.$queryRaw` without streams, `insert().values([...])`), with their own limits.',
  },
  {
    id: 'operations',
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      'Every connection has a health check (`sql-<name>`, a ping, not critical: a database that is down makes the service `DEGRADED`, never restarts every pod; its check resolves while the database answers and throws when it does not) and two metrics, `sql_queries_total{connection, result}` and `sql_query_duration_seconds{connection}`, created at their first use through the core, so `@leyyo/app-infra` serves them when it is imported; the text of a statement never becomes a label. Hooks are told when a connection opens and closes, with how it was configured and where each key came from; a secret goes out only as a digest. A connection the service can run without says `.optional()`.',
    examples: [
      {
        id: 'sql-operations',
        title: 'The health check of the shop database',
        intro: 'The recorder of the test kit stands for `@leyyo/app-infra`.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { InjectSql, SqlHost, sqls, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class Db {
  @InjectSql() accessor db!: SqlBase;
}

const infra = testTool.infra().plug(); // stands for @leyyo/app-infra
const app = await testKit.app({
  classes: [Db, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const { db } = app.get(Db);

const check = infra.checks.get('sql-main')!;
out('check.critical', check.critical);
await check.check(new AbortController().signal); // resolves while the database answers
await app.stop(); // hide`,
      },
      {
        id: 'sql-operations-metrics',
        title: 'Its metrics',
        intro: 'A statement that works and one that fails.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { InjectSql, SqlHost, sqls, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

@Injectable()
class Db {
  @InjectSql() accessor db!: SqlBase;
}

const infra = testTool.infra().plug(); // stands for @leyyo/app-infra
const app = await testKit.app({
  classes: [Db, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const { db } = app.get(Db);

await db.execute('SELECT 1');
await db.execute('SELECT * FROM nowhere').catch(() => undefined);

const queries = infra.metrics.get('sql_queries_total')!;
out('sql_queries_total', queries.calls.map((call) => ({ labels: call.labels, value: call.value })));
await app.stop(); // hide`,
      },
      {
        id: 'sql-operations-hook',
        title: 'A hook on the opened connections',
        intro: 'Told how each connection was configured.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
    sqls.hook({
      opened: (event) => {
        out('opened', { area: event.area, tech: event.tech, name: event.name, given: event.given, fields: event.fields });
      },
    });
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
await app.stop(); // hide`,
      },
    ],
    nest: '`TypeOrmHealthIndicator` of Terminus listed by hand; metrics and connection events are code of your own.',
  },
  {
    id: 'own-driver',
    principles: ['solid-d', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A database the platform has no driver for (a fork of PostgreSQL, a SQL engine of a cloud) gets one by extending `SqlBase` and `SqlSetup`: the driver opens its library’s client, runs a statement, maps its library’s errors to the classes above (`mapError`, with `isConstraintFailure`, `fieldOf` and the socket codes the base knows), and names its config by the `dsr` rule (`Sql{Driver}Config`, `SQL_{DRIVER}_*`). The lifecycle, the pool, the names, the health check, the metrics, the hooks, transactions and `@Transactional`, streams and batches are the base’s. `sqlSuite` of `@leyyo/sql/testing/suite` runs the tests every driver passes, and the shared data source suite the contract of the area.',
    examples: [
      {
        id: 'sql-own-driver',
        title: 'The parts of a driver',
        intro: 'What a driver writes; the rest comes from the base.',
        kind: 'code',
        source: 'sql-mono/workspaces/base/README.md, the leyyo dsr rule',
        result:
          'SqlAcme.create().configure(SQL_ACME_CONFIG).attach() works like every driver: SQL_ACME_* keys, @InjectSql, transactions, errors by class, sql-main health, sql_queries_total',
        code: `// @velo/sql-acme
@Config(SQL_ACME_CONFIG, { prefix: 'SQL_ACME', onDemand: true })
export class SqlAcmeConfig implements SqlAcmeOptions {
  @Field('leyyo.core.PlainText') @Alias('ACME_HOST') @Sealed() host!: string;
  @Field('leyyo.core.PlainText') @Secret() @Sealed() password!: string;
  @Field(SqlPoolConfig) pool = new SqlPoolConfig();
}

export class SqlAcme extends SqlBase<AcmePool, SqlAcmeOptions> {
  protected async open(options: SqlAcmeOptions): Promise<AcmePool> { ... }      // the library's client
  protected async run(sql: string, params: unknown[]): Promise<SqlResult> { ... } // one statement
  override mapError(e: unknown, op?: string): BaseError { ... }                  // its errors, by class
}

// test/driver.test.ts
sqlSuite(1, () => SqlAcme.create().configure({ host: 'localhost', password: 'x' }).attach());
dataSourceContractSuite(2, { area: 'sql', tech: 'acme', pool: sqls, ... });`,
      },
    ],
    nest: 'A TypeORM driver is part of TypeORM; a database it does not know is a fork of it or a raw client in a provider.',
  },
];

/** The setup methods every driver has. */
export const SQL_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  {
    method: '.native(options)',
    takes: 'optional, once: the library’s own options no variable carries',
  },
  { method: '.hook(h, options?)', takes: 'optional: a hook of this connection only' },
  { method: '.optional()', takes: 'optional, once: the application starts without it' },
  { method: '.attach()', takes: 'adds it to the pool; it opens when the application starts' },
];

/** What a connection does. */
export const SQL_MEMBERS: readonly { member: string; does: string }[] = [
  { member: 'execute(sql, params?)', does: 'one statement: `{ rows, affected }`' },
  {
    member: 'transaction(work, options?)',
    does: 'the statements of `work`, committed or rolled back together',
  },
  { member: 'stream(sql, params?)', does: 'the rows of a select as they come' },
  { member: 'batch(sql, paramSets)', does: 'one statement for many parameter sets, all or none' },
  { member: 'native', does: 'the library’s client, once the connection is open' },
  { member: 'sqls.get(name?)', does: 'the connection of a name (`main` without one)' },
];
