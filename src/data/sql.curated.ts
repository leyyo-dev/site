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
    level: 'build',
    label: 'A connection and its statements',
    summary:
      "A connection is set up once in `main.ts` with its driver: `SqlPostgres.create().configure(...).attach()`; `SqlHost` checks its config at the start, opens it on its first statement (or at the start with `eager: true`, `SQL_{DRIVER}_EAGER`, `SQL_EAGER`, which wins; Oracle in thick mode, `libDir`, is eager by default) and closes it when it stops. Its library (`pg`, `mysql2`, `mssql`, `oracledb`, `node:sqlite`) loads only then, so a wrong password or a server that is down shows on that first statement; readiness answers `UP` with `connection: 'idle'` until then, and `.native` before it throws `leyyo.sql.not-open`. The library itself is at the driver’s `/sdk` entry, `import { pg } from '@leyyo/sql-postgres/sdk'` (breaking: the main entry no longer re-exports `pg`, `mysql`, `mssql` or `oracledb`). The query builders follow the same rule: `import { knex, type Knex } from '@leyyo/sql-knex/sdk'`, `import { kysely } from '@leyyo/sql-kysely/sdk'`, still the only knex and Kysely of the process, never installed by the application. A class takes it with `@InjectSql()` and runs statements with `execute(sql, params)`, the parameters written as the database writes them (`$1` for PostgreSQL, `?` for SQLite and MySQL), never glued into the text: the driver sends them apart from the statement, so a value can never change what the statement does. The answer is `{ rows, affected }` on every driver, so a repository moves from SQLite in its tests to PostgreSQL in production without a change. `@leyyo/sql` is a thin layer on purpose, not a data access library: one `execute` for plain statements and the driver’s own client (`native`) for everything else, so nothing stands between you and the database you chose; the price is that there is no query builder or ORM inside it (Knex comes as a package of its own on top of a connection, `@leyyo/sql-knex`). SQLite runs on `node:sqlite`, built into Node.js, so a test needs nothing installed; it is synchronous, and `execute` stays async only so that every driver has the same signature. A statement that finds the file locked by another process or connection waits at most `busyTimeoutMs` (`SQL_SQLITE_BUSY_TIMEOUT_MS`, 5000 by default since sql-sqlite 2.0.33, before: no wait), then fails with `SqlTimeoutError`; `0` never waits, and `timeout` of `.native(...)` wins over it. Since `node:sqlite` is synchronous the wait blocks the event loop: no request, health check or timer runs meanwhile, so a server that must never freeze that long takes a lower value and retries. The driver sets no journal mode: a file has SQLite’s default until a setup step runs `PRAGMA journal_mode = WAL`. Since 2.0.34 a transaction takes the write lock when it starts (`BEGIN IMMEDIATE`), so processes that read before they write wait for each other and lose no update; one declared `isReadOnly: true` (`transaction(work, { isReadOnly: true })`, `@Transactional({ isReadOnly: true })`) takes no write lock and runs beside the others, and a write inside it is refused. A second connection of one process on the same file, whose write would wait for a transaction the first holds open across an `await`, fails at once with the developer error `leyyo.sql.sqlite.second-connection`, which names the other connection, instead of freezing the process: use one connection per file in a process. Two copies of SQLite in one process do not see each other’s file locks either, and both writing damages the file, WAL or not: since 2.0.35 an instance of `@leyyo/orm-prisma`, `-typeorm` or `-sequelize` on the file of an attached `SqlSqlite` is refused at the start, and a `SqlSqlite` on the file of an open one when it opens (`leyyo.sql.sqlite.second-library`); no reason lifts it. Use one library for the file (Drizzle, MikroORM, knex and Kysely run on the connection of `SqlSqlite`), or give one a file or a process of its own. When both are `isReadOnly` the file is safe, but a transaction may read half of a change another process writes, so outside development and test one of the two says why that is fine: `secondLibrary: { reason: \'the file is never written\' }` or `SQL_SQLITE_SECOND_LIBRARY_REASON`.",
    examples: [
      {
        id: 'sql-connect',
        title: 'A “budget bikes” filter for the app',
        intro:
          'The product owner wants a filter in the app: every bike under 8 € an hour. The repository is a plain class with the connection injected; here it runs on SQLite in memory, in production the same class runs on PostgreSQL, with `$1` where this one writes `?`.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.repo.ts
import { Injectable } from '@leyyo/core';
import { InjectSql, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class BikeRepo {
  @InjectSql()
  accessor db!: SqlBase;

  async add(id: string, model: string, hourlyEur: number): Promise<number> {
    // Values travel as parameters, so a model called "O'Neill" is just a name
    const { affected } = await this.db.execute('INSERT INTO bikes (id, model, hourly_eur) VALUES (?, ?, ?)', [id, model, hourlyEur]);
    return affected;
  }

  async cheaperThan(eur: number) {
    const { rows } = await this.db.execute('SELECT id, model FROM bikes WHERE hourly_eur < ? ORDER BY id', [eur]);
    return rows;
  }
}

// src/main.ts
function main(): void {
  SqlSqlite.create().configure({ file: ':memory:' }).attach(); // opens on its first statement, closes at stop
}
// hide-start
const app = await testKit.app({ classes: [BikeRepo, SqlHost], setup: main });
const bikes = app.get(BikeRepo);
await bikes.db.execute('CREATE TABLE bikes (id TEXT PRIMARY KEY, model TEXT NOT NULL, hourly_eur INTEGER NOT NULL)');
// hide-end

const inserted = await bikes.add('b-17', 'Trail Blazer', 9);
out('inserted', inserted);
await bikes.add('b-21', 'City Glide', 6);

const budget = await bikes.cheaperThan(8);
out('budget', budget);
await app.stop(); // hide`,
      },
    ],
    nest: 'TypeORM or Prisma in a module of your own, or a `pg` pool as a provider; each library answers in its own shape, and its connection is opened and closed by code you write.',
  },
  {
    id: 'named',
    level: 'build',
    label: 'Connections by name, from the environment',
    summary:
      "A driver reads its keys from the environment when it is given its config instead of options: `SqlPostgres.create().configure(SQL_POSTGRES_CONFIG)` reads `SQL_POSTGRES_HOST`, `SQL_POSTGRES_PASSWORD`, ... at the start, checked and masked like every config. A second connection has a name, `create('reports')`, and reads its own keys (`SQL_POSTGRES_REPORTS_*`) from a copy of the driver’s config, with no config written by the application. A class asks for it by name (`@InjectSql('reports')`), or by the driver’s class (`@InjectSql(SqlPostgres)`, `@InjectSql(SqlPostgres, 'reports')`) when it needs the driver’s typed client (`native`); `sqls.get(name)` finds the same connection anywhere, outside a class too (`sqls.get()` is `main`), and `sqls.list()` lists them. `config.report()` tells where every key came from. A database is not a provider of the platform, chosen once per service: a service may hold several of a kind, each with its own connections, so they live in a pool by name and are injected by name.\n\n**The host that is checked.** Off loopback a connection goes over TLS with the server’s certificate verified (the transport policy, /providers/#transport), and the PostgreSQL driver checks the server pg really reaches, not only the `host` key. A `connectionString` given in `.native(...)` wins over `host` and `port`, as it does in pg, so its host and port are the ones checked and the ones the refusal and the list of exceptions name (its `host` and `port` query parameters and a socket folder are read as pg reads them); a `host` of `127.0.0.1` with `ssl: false` beside a connection string to `db.internal` is refused all the same. An empty host is `localhost`, given to pg as such and checked as loopback, so it never falls to `PGHOST` behind the config, and a connection string without a host is refused (`leyyo.core.transport.invalid`), since pg would take `PGHOST` there. Why: a check of an address the driver never dials proves nothing.",
    examples: [
      {
        id: 'sql-named',
        title: 'Month-end reports that no longer slow down checkout',
        intro:
          'Every first of the month the finance report ran on the shop database, and riders waited at the checkout. Now the reports read a replica of their own: a second connection with a name, its file (its host, in production) set by the deploy.',
        kind: 'run',
        logs: false,
        code: `// src/reports/report.service.ts
import { config, Injectable } from '@leyyo/core';
import { InjectSql, SqlHost, sqls, type SqlBase } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class ReportService {
  @InjectSql('reports')
  accessor reports!: SqlBase; // the replica, never the checkout's database

  @InjectSql(SqlSqlite)
  accessor shop!: SqlSqlite; // by the driver's class: its native client is typed
}

// src/main.ts: no options in the code, each connection reads its keys from the environment
function main(): void {
  SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_*
  SqlSqlite.create('reports').configure(SQL_SQLITE_CONFIG).attach(); // SQL_SQLITE_REPORTS_*
}
// hide-start
const app = await testKit.app({
  classes: [ReportService, SqlHost],
  config: { SQL_SQLITE_FILE: ':memory:', SQL_SQLITE_REPORTS_FILE: ':memory:' },
  setup: main,
});
// hide-end

// What the start-up check prints: which connections, and where their files came from
out('connections', sqls.list().map((connection) => connection.name));
const files = config.report().filter((entry) => entry.key.endsWith('_FILE'));
out('files', files.map((entry) => \`\${entry.key} from \${entry.source}\`));
await app.stop(); // hide`,
      },
    ],
    nest: 'A second TypeORM data source by name (`TypeOrmModule.forRootAsync({ name })`) with its own `ConfigService` keys, written by the application.',
  },
  {
    id: 'transactions',
    level: 'scale',
    label: 'Transactions',
    summary:
      '`transaction(work, options?)` runs the statements of `work` on one connection: committed when it ends, rolled back when it throws, and the error thrown again as it is. Inside it, every statement of the same connection joins it, also those of a repository that knows nothing of the transaction (the open transaction travels with the call, not as a parameter), so a service writes `@Transactional()` on its method, Spring’s way, and its repositories stay as they are. It goes on an instance method; on a static one it would run without a transaction, so it fails as the class is defined (`leyyo.core.method-interceptor.static`). `isolation` and `isReadOnly` are the database’s own; `retries` runs the whole work again after a deadlock or a serialization failure; `propagation` says what an open transaction does: `required` (join or open), `requires-new`, `supports`, `mandatory`, `never`, `not-supported`.\n\n**After the commit.** `tx.afterCommit(work)` (since 2.0.38) runs `work` once the transaction committed, in the order given, and never after a rollback; in a transaction that joined an open one it waits for that one’s commit. A work that throws is logged and the others still run: the data is committed already, so nothing can be taken back. It is for what must follow a commit and may be lost with the pod (a cache cleared, a metric); a message that must not be lost is written into an outbox in the transaction instead, and the memory outbox of `@leyyo/outbox` sends from this hook.\n\n**knex and Kysely in a transaction.** `SqlKnex.native` of `@leyyo/sql-knex` and `SqlKysely.native` of `@leyyo/sql-kysely` (since 2026-12-23) follow the open transaction of the running call (knex on all five types, Kysely on PostgreSQL, MySQL and SQLite): inside a `@Transactional` method or a `database.transaction(...)` they run on the connection the transaction holds (`database.activeNative()`, read at every statement), so their statements are committed and rolled back with it, next to the connection’s own. Nothing is passed; the injected instance stays the object the code uses. A knex or Kysely transaction begun inside is a savepoint of the open one: a throw undoes only its statements, and the isolation level it asks for is not applied. Outside one, a transaction of knex or Kysely is the library’s own. On SQL Server the transaction’s one connection runs one request at a time, so await the statements of knex and of the connection one after the other inside it. A type another package registers runs outside the transaction until it says how (`heldOf` for knex, `isJoining` for Kysely). A layer that builds its own Kysely on a type’s dialect (`sqlKyselyTypes.find(type).dialectOf(db)`) joins the same way by wrapping it: `new SqlKyselyJoinDialect(dialect, db)` when the entry says `isJoining`.\n\n**Firebird.** On `@leyyo/sql-firebird` a statement outside a transaction runs in a transaction of its own, committed when it ends. Firebird never waits for a change of its system tables: a schema statement (`CREATE`, `ALTER`, `DROP`, ...) run while another transaction changes the schema fails at once with an update conflict. Outside a transaction the driver runs such a statement again, up to 4 times after short waits, since the refused statement changed nothing; after them, and in a transaction, the conflict is `SqlDeadlockError`. Open transactions leave one connection of the pool free for the work beside them (`outsideTransaction`, `requires-new`, a counter), since `@leyyo/sql` 2.0.60: with `pool.max` 10 at most 9 are open at once, and the next one waits its turn, at most `pool.acquireTimeoutMs` (`SqlTimeoutError`, `op` `acquire`). Before, transactions could take the whole pool, and when each then needed a second connection all of them waited for each other until the timeout. A pool of 2 now runs one transaction at a time, so raise `pool.max` where two must be open at once; a pool of 1 has none to leave.',
    examples: [
      {
        id: 'sql-transactions',
        title: 'Two riders, one bike, one rental',
        intro:
          'Two riders tapped “rent” on the same bike within a second, and both got a rental, with one bike. The rental and the stock change now happen together: when the stock says no, the rental row goes too.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/stock.repo.ts
import { ConflictError, Injectable, Inject } from '@leyyo/core';
import { InjectSql, SqlHost, Transactional, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class StockRepo {
  @InjectSql()
  accessor db!: SqlBase;

  async takeOut(bikeId: string): Promise<void> {
    // Only a bike still in stock moves; the second rider finds none
    const { affected } = await this.db.execute('UPDATE bikes SET in_stock = 0 WHERE id = ? AND in_stock = 1', [bikeId]);
    if (affected === 0) throw new ConflictError(\`Bike \${bikeId} is out\`, { bikeId });
  }
}

// src/rentals/rental.service.ts
@Injectable()
class RentalService {
  @InjectSql()
  accessor db!: SqlBase;

  @Inject(StockRepo)
  accessor stock!: StockRepo;

  @Transactional() // the repository's statement joins it without being told
  async rent(rentalId: string, bikeId: string): Promise<void> {
    await this.db.execute('INSERT INTO rentals (id, bike_id) VALUES (?, ?)', [rentalId, bikeId]);
    await this.stock.takeOut(bikeId);
  }
}
// hide-start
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
// hide-end

await rentals.rent('r-1', 'b-17'); // the first rider
try {
  await rentals.rent('r-2', 'b-17'); // the second, a second later
} catch (e) {
  out('error', (e as ConflictError).message); // answered with a 409
}

const { rows } = await db.execute('SELECT id FROM rentals');
out('rentals', rows); // r-2 was rolled back
await app.stop(); // hide`,
      },
    ],
    nest: 'TypeORM’s `dataSource.transaction(manager => ...)` hands a manager down to every repository by hand; `@Transactional` comes from a library (typeorm-transactional) with its own setup.',
  },
  {
    id: 'errors',
    level: 'scale',
    label: 'The errors of a database, by class',
    summary:
      "An error of the library is turned into a class of what it means, the same for every driver, so code catches `SqlDuplicateError` instead of reading `23505` on PostgreSQL and `ER_DUP_ENTRY` on MySQL: a key that is taken is `SqlDuplicateError` (409), a constraint that failed (a `NOT NULL` column left out) `SqlIntegrityError` (422), a deadlock `SqlDeadlockError` (409), a statement that took too long `SqlTimeoutError` (504), a server that can not be reached `SqlUnavailableError` (503), a limit of the server `SqlQuotaError` (429), refused credentials `SqlAuthenticationError`, and a trigger’s own message `SqlRaisedError`, its message the trigger’s text. The message of the others names the connection and what failed (`SQL database main rejected the statement: the key is taken (execute)`). The library’s error is the cause, in the logs; an answer never carries a query, a host or a value of the row. Why so many classes: a different status is a different class, so a caller catches the meaning, never a code; and only `SqlUnavailableError` marks an optional connection down, so one refused right or one slow statement never takes the whole database out of service. A taken key also says which key it was: `e.table` and `e.fields` of `SqlDuplicateError` (the columns of the key, a list, since a key may span several), never the values, which are often an e-mail address or a phone number and would land in logs and answers. That is what a sign-up needs to show “already taken” under the right field without an async validator or a query before the write (the rules page tells why). Each database tells it its own way: PostgreSQL in the `detail` of its error (`Key (email)=(...)`), SQLite and Oracle 23ai in the message, MySQL and SQL Server never, they name only the constraint. For them, for an older Oracle and for a key over an expression (`lower(email)`), the setup declares the fields once: `.uniques({ uq_users_email: ['email'] })` maps a constraint or index name (or `table.name`, for MySQL’s `PRIMARY`) to its fields, names compared without regard to case, and a declared constraint wins over what the database tells. A key that is neither told nor declared has `fields` empty, so the check `e.fields.includes('email')` fails safe: the error goes on as a plain 409. The messages are the English defaults: when an error goes out in an answer, `errorTexts` of `@leyyo/core` gives it in the caller’s language if the service has a text for that class, its params filling the placeholders.",
    examples: [
      {
        id: 'sql-errors',
        title: 'A rider who signs up twice, and a tester who signs up at all',
        intro:
          'Ada tapped “sign up” twice on a slow connection; the e-mail is the key, so the second one is a 409 the app can turn into “you already have an account”. And since QA kept leaving test riders in production, a trigger now refuses their addresses, and its words reach the caller as they are.',
        kind: 'run',
        logs: false,
        code: `// src/riders/signup.service.ts
import { Injectable } from '@leyyo/core';
import { InjectSql, SqlDuplicateError, SqlHost, SqlRaisedError, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class SignupService {
  @InjectSql()
  accessor db!: SqlBase;

  async signUp(email: string, name: string): Promise<string> {
    try {
      await this.db.execute('INSERT INTO riders (email, name) VALUES (?, ?)', [email, name]);
      return 'welcome';
    } catch (e) {
      if (e instanceof SqlDuplicateError) return \`409: \${e.message}\`; // the same class on every database
      if (e instanceof SqlRaisedError) return \`refused: \${e.message}\`; // the trigger's own words
      throw e;
    }
  }
}
// hide-start
const app = await testKit.app({
  classes: [SignupService, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const signup = app.get(SignupService);
await signup.db.execute('CREATE TABLE riders (email TEXT PRIMARY KEY, name TEXT NOT NULL)');
await signup.db.execute(\`CREATE TRIGGER no_test_riders BEFORE INSERT ON riders WHEN NEW.email LIKE '%@test.example'
  BEGIN SELECT RAISE(ABORT, 'test addresses are not riders'); END\`);
// hide-end

const first = await signup.signUp('ada@velo.example', 'Ada');
out('first', first);
const again = await signup.signUp('ada@velo.example', 'Ada L.'); // the second tap
out('again', again);
const tester = await signup.signUp('x@test.example', 'X');
out('tester', tester);
await app.stop(); // hide`,
      },
      {
        id: 'sql-errors-fields',
        title: 'Which key was taken: the phone, or the e-mail in capitals',
        intro:
          'The sign-up form shows “already taken” under the field that clashed, so the service must know which unique key said no; riders has two, the phone and the e-mail. Then Ada signed up again as `ADA@velo.example`, so the e-mail is now unique without regard to case, through an index over `lower(email)`. SQLite names the columns of a plain key in its message, but an index over an expression has no column to name, so the setup declares its field once with `.uniques(...)`. MySQL and SQL Server never name the columns at all; there every unique key the code cares about is declared this way. The table and its index come from a migration, left out here.',
        kind: 'run',
        logs: false,
        source:
          'sql-mono/docs/use-cases.md (sql-u291), workspaces/base/README.md (A taken unique value as the error of its field)',
        code: `// src/main.ts
import { SqlDuplicateError, SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
// hide-end
SqlSqlite.create()
  .configure({ file: ':memory:' })
  .uniques({ ux_riders_email: ['email'] }) // the index over lower(email) keeps the e-mail unique
  .attach();
// hide-start
  },
});
// hide-end

// src/riders/rider.repository.ts
const db = sqls.get(); // the connection named main
// hide-start
await db.execute('CREATE TABLE riders (email TEXT NOT NULL, phone TEXT NOT NULL UNIQUE)');
await db.execute('CREATE UNIQUE INDEX ux_riders_email ON riders (lower(email))');
// hide-end

async function addRider(email: string, phone: string): Promise<void> {
  await db.execute('INSERT INTO riders (email, phone) VALUES (?, ?)', [email, phone]);
}

await addRider('ada@velo.example', '+90 555 0101');
try {
  await addRider('grace@velo.example', '+90 555 0101'); // Grace typed Ada's phone
} catch (e) {
  if (e instanceof SqlDuplicateError) out('e.params', e.params); // the table and the fields, never the number
}
try {
  await addRider('ADA@velo.example', '+90 555 0199'); // Ada again, in capitals
} catch (e) {
  if (e instanceof SqlDuplicateError) out('e.fields', e.fields); // from .uniques(...)
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A `QueryFailedError` of TypeORM with the driver’s code (`23505`, `ER_DUP_ENTRY`, `SQLITE_CONSTRAINT`) to read and map per database, by code of your own.',
  },
  {
    id: 'stream-batch',
    level: 'scale',
    label: 'Many rows: streams and batches',
    summary:
      '`stream(sql, params)` reads the rows of a select as they come (a server-side cursor on PostgreSQL, row streams elsewhere), so an export of a million rows never holds them all in memory; breaking off the loop ends the statement, and a stream nobody reads for `streamIdleTimeoutMs` (60 s) gives its connection back. `batch(sql, paramSets)` runs one statement for many parameter sets in one transaction, all or none: one set that fails (a taken key) leaves none of the others behind, and the error says `(transaction)`. Every default time limit is a generous ceiling (a statement 5 minutes, a free connection of the pool 10 seconds) that only stops a caller from waiting for ever; each is an option of the driver, and `0` turns it off.',
    examples: [
      {
        id: 'sql-stream-batch',
        title: 'The nightly import from the old booking system, all or nothing',
        intro:
          'Until the old booking system is switched off, its rentals arrive every night as one file. Half an import is worse than none (finance would bill half the riders), so the whole file goes in one batch: a thousand rows, one statement, one transaction. The night a file repeated an old rental, nothing of it was kept.',
        kind: 'run',
        logs: false,
        code: `// src/legacy/booking-import.job.ts
import { Injectable } from '@leyyo/core';
import { InjectSql, SqlDuplicateError, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

type Row = [id: string, minutesLate: number];

@Injectable()
class BookingImport {
  @InjectSql()
  accessor db!: SqlBase;

  async run(rows: Row[]) {
    return this.db.batch('INSERT INTO rentals (id, minutes_late) VALUES (?, ?)', rows);
  }
}
// hide-start
const app = await testKit.app({
  classes: [BookingImport, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const job = app.get(BookingImport);
const { db } = job;
await db.execute('CREATE TABLE rentals (id TEXT PRIMARY KEY, minutes_late INTEGER NOT NULL)');
const monday: Row[] = Array.from({ length: 1000 }, (_, index) => [\`r-\${index + 1}\`, index % 7 === 0 ? 20 + index : 0]);
// hide-end

const imported = await job.run(monday); // a thousand rentals from Monday's file
out('imported', imported);

try {
  await job.run([['r-2000', 5], ['r-1', 5]]); // Tuesday's file repeats r-1
} catch (e) {
  if (e instanceof SqlDuplicateError) out('error', e.message);
}
const { rows } = await db.execute("SELECT id FROM rentals WHERE id = 'r-2000'");
out('rows', rows); // r-2000 did not stay either
await app.stop(); // hide`,
      },
      {
        id: 'sql-stream',
        title: 'The late-returns export, a row at a time',
        intro:
          'Operations downloads the late returns as a CSV every Monday. The table grows every week and the export pod has little memory, so the rows are streamed: each one becomes a line as it arrives, and none waits in an array.',
        kind: 'run',
        logs: false,
        code: `// src/reports/late-returns.export.ts
import { Injectable } from '@leyyo/core';
import { InjectSql, SqlHost, type SqlBase } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class LateReturnsExport {
  @InjectSql()
  accessor db!: SqlBase;

  async *csv(): AsyncGenerator<string> {
    yield 'rental,minutes_late';
    const late = this.db.stream('SELECT id, minutes_late FROM rentals WHERE minutes_late > 0 ORDER BY minutes_late DESC');
    for await (const row of late) {
      yield \`\${row.id},\${row.minutes_late}\`; // leaving this loop early would end the statement
    }
  }
}
// hide-start
const app = await testKit.app({
  classes: [LateReturnsExport, SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});
const exporter = app.get(LateReturnsExport);
await exporter.db.execute('CREATE TABLE rentals (id TEXT PRIMARY KEY, minutes_late INTEGER NOT NULL)');
const rentals = Array.from({ length: 1000 }, (_, index) => [\`r-\${index + 1}\`, index % 7 === 0 ? 20 + index : 0]);
await exporter.db.batch('INSERT INTO rentals (id, minutes_late) VALUES (?, ?)', rentals);
// hide-end

const lines: string[] = []; // the HTTP response, in the controller
for await (const line of exporter.csv()) lines.push(line);

out('lines.length', lines.length);
out('top', lines.slice(0, 4));
await app.stop(); // hide`,
      },
    ],
    nest: 'Each library has its own (`createQueryBuilder().stream()`, `prisma.$queryRaw` without streams, `insert().values([...])`), with their own limits.',
  },
  {
    id: 'operations',
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "Every connection has a health check (`sql-<name>`, a ping, not critical: a database that is down makes the service `DEGRADED`, never restarts every pod, since a restart does not bring a database back; its check resolves while the database answers and throws when it does not) and two metrics, `sql_queries_total{connection, result}` and `sql_query_duration_seconds{connection}`, created at their first use through the core, so `@leyyo/app-infra` serves them when it is imported; a connection not opened yet is `UP` with `connection: 'idle'` without a ping, and the ping never opens it; the text of a statement never becomes a label (each different text would be a new series). Hooks (`sqls.hook({ opened, closed })`) are told when a connection opens and closes, with how it was configured (`given`: options or config) and its fields; a secret goes out only as a digest. A connection the service can run without says `.optional()`.",
    examples: [
      {
        id: 'sql-operations',
        title: 'What the on-call engineer sees when the database stumbles',
        intro:
          'At 3 a.m. the database had a hiccup, and the old service restarted every pod, which made it worse. Here the check of the database is not critical: the service says `DEGRADED` and keeps answering what it can, while the metrics count what failed. The recorder of the test kit stands for `@leyyo/app-infra` on this page.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { testTool } from '@leyyo/core/testing'; // hide
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

const infra = testTool.infra().plug(); // hide
function main(): void {
  SqlSqlite.create().configure({ file: ':memory:' }).attach(); // its check and metrics come with it
}
const app = await testKit.app({ classes: [SqlHost], setup: main }); // hide

// One statement that works, one that does not
const db = sqls.get();
await db.execute('SELECT 1');
await db.execute('SELECT * FROM nowhere').catch(() => undefined);

// What /health and /metrics are built from
const check = infra.checks.get('sql-main')!; // infra: what @leyyo/app-infra serves (a recorder here)
out('check.critical', check.critical); // a down database degrades, it never restarts the pods
await check.check(new AbortController().signal); // resolves while the database answers
const queries = infra.metrics.get('sql_queries_total')!;
out('sql_queries_total', queries.calls.map((call) => ({ labels: call.labels, value: call.value })));
await app.stop(); // hide`,
      },
      {
        id: 'sql-operations-hook',
        title: 'A line in the audit log for every connection',
        intro:
          'The security review asked where each database connection gets its settings from. A hook is told when a connection opens, with how it was configured; a password would arrive only as a digest.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

function main(): void {
  sqls.hook({
    opened: (event) => {
      out('opened', { area: event.area, tech: event.tech, name: event.name, given: event.given, fields: event.fields });
    },
  });
  SqlSqlite.create().configure({ file: ':memory:' }).attach();
}
const app = await testKit.app({ classes: [SqlHost], setup: main }); // hide
// a connection opens on its first statement, so the hook hears it then
await sqls.get().execute('SELECT 1');
await app.stop(); // hide`,
      },
    ],
    nest: '`TypeOrmHealthIndicator` of Terminus listed by hand; metrics and connection events are code of your own.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one pool for the process',
    summary:
      '`connectionScope` of the options (`SqlConnectionScope`, a literal whose values `SqlConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when it is eager, else on its first statement) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. The drivers of leyyo/sql-mono run on Node.js pools and take `process` only; `request` on them is a developer error at attach (`leyyo.sql.unsupported-scope`). A driver that runs per request (an edge driver) adds it to its `connectionScopes`. A connection of the `request` scope never opens at start, also on a driver that opens at start by default: `eager: true` in its options, or `SQL_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.sql.eager-request`, at `.attach()` for options in code or at start for a config, and `SQL_EAGER=true` fails the start with it too while such a connection is attached.',
    examples: [
      {
        id: 'sql-connection-scope',
        title: 'SQLite with one client per request, refused',
        intro:
          'The connection is tried with one client per request, as a Worker would need. The SQLite driver runs on one database for the process, so the attach refuses it.',
        source: 'sql-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { SqlConnectionScopeItems, SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', SqlConnectionScopeItems);
const app = await testKit.app({ classes: [SqlHost], setup: () => { SqlSqlite.create().configure({ file: ':memory:' }).attach(); } }); // hide
out('connectionScope', sqls.get().connectionScope); // process: one client for the process

// one client per request: no driver of this repository runs it
out('request', testTool.codeOf(() => SqlSqlite.create().configure({ file: ':memory:', connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'A TypeORM data source or a `pg` pool lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'own-driver',
    principles: ['solid-d', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A database the platform has no driver for (a fork of PostgreSQL, a SQL engine of a cloud) gets one by extending `SqlBase` and `SqlSetup`: the driver opens its library’s client, runs a statement, maps its library’s errors to the classes above (`mapError`, with `isConstraintFailure`, `fieldOf` and the socket codes the base knows), and names its config by the `dsr` rule (`Sql{Driver}Config`, `SQL_{DRIVER}_*`). The lifecycle, the pool, the names, the health check, the metrics, the hooks, transactions and `@Transactional`, streams and batches are the base’s. `sqlSuite` of `@leyyo/sql-testing` runs the tests every driver passes, and the shared data source suite the contract of the area. A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor `SQL_EAGER` decides (`false` on `SqlBase`), and overrides `eagerOf(options)` when it depends on the options, as Oracle’s thick mode does; it loads its library in `open` with `await import(...)` and re-exports it from its `/sdk` entry only.',
    examples: [
      {
        id: 'sql-own-driver',
        title: 'A driver for the database the data team chose',
        intro:
          'The data team moved the reports to a SQL engine we have no driver for. A driver writes three methods and a config; everything else, from the pool to `@Transactional`, comes from the base, and two suites check it behaves like every other driver.',
        kind: 'code',
        source: 'sql-mono/workspaces/base/README.md, the leyyo dsr rule',
        result:
          'SqlAcme.create().configure(SQL_ACME_CONFIG).attach() works like every driver: SQL_ACME_* keys, @InjectSql, transactions, errors by class, sql-main health, sql_queries_total',
        code: `// packages/sql-acme/src/sql-acme.ts
@Config(SQL_ACME_CONFIG, { prefix: 'SQL_ACME', onDemand: true })
export class SqlAcmeConfig implements SqlAcmeOptions {
  @Field('leyyo.core.PlainText')
  @Alias('ACME_HOST')
  @Sealed()
  host!: string;

  @Field('leyyo.core.PlainText')
  @Secret()
  @Sealed()
  password!: string; // goes out only as a digest

  @Field(SqlPoolConfig)
  pool = new SqlPoolConfig();
}

export class SqlAcme extends SqlBase<AcmePool, SqlAcmeOptions> {
  protected async open(options: SqlAcmeOptions): Promise<AcmePool> { ... }      // the library's client
  protected async run(sql: string, params: unknown[]): Promise<SqlResult> { ... } // one statement
  override mapError(e: unknown, op?: string): BaseError { ... }                  // its errors, by class
}

// packages/sql-acme/test/driver.test.ts: what every driver passes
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
  {
    method: '.attach()',
    takes:
      'adds it to the pool; it opens at bootstrap when `eager` (Oracle in thick mode by default), else on its first statement',
  },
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
