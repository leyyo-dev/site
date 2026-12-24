/**
 * The data sources page (`/data-sources/`): the contract every data source area of leyyo shares
 * (sql, newsql, document, cache, bucket, search, vector, timeseries, graphdb, widecolumn, columnar,
 * broker, queue, pubsub, legacy, llm and the mqtt clients), written once: the names of a driver,
 * its setup, named instances, on-demand configs, `.native(...)`, the setup errors, drivers built on
 * another driver and the connection they share, the memory implementations, the errors and limits
 * of a connection, the settings that may change at run time. The leyyo rule behind it is `dsr`.
 * The examples run on `@leyyo/sql-sqlite` with a database in memory, `@leyyo/vector-sqlite` and
 * `VectorMemory`, nothing to install; each example's code is run as it is by
 * `node commands/examples.cjs data-sources`, and its outputs go into `data-sources.generated.json`.
 * The page draws them `natural` (`src/components/natural.ts`). Each example starts from a moment of
 * a Velo developer told in its intro and shows the code where it lives (`main.ts`, a repository, a
 * health job); the test kit that starts the application is hidden. The keys of the setup errors
 * are told in the summaries, not printed.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DATA_SOURCES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'names',
    level: 'build',
    principles: ['convention-over-configuration'],
    label: 'The names of a driver',
    summary:
      'Every name of a driver comes from its package, `@leyyo/{provider}-{driver}`: the provider is the area (`sql`, `cache`, `vector`), the driver the rest (`postgres`, `sqlite`, `aws`). `@leyyo/sql-postgres` has the class that goes into DI and the pool, `SqlPostgres`; its setup class, `SqlPostgresSetup`; its options interface, `SqlPostgresOptions`; its config class, `SqlPostgresConfig`, whose FQN `leyyo.sql.postgres.SqlPostgresConfig` is exported as the token `SQL_POSTGRES_CONFIG`; and its environment keys, `SQL_POSTGRES_{FIELD}`, the field in UPPER_SNAKE_CASE with nested fields joined (`pool.max` is `SQL_POSTGRES_POOL_MAX`) and the unit in the name (`connectTimeoutMs` is `SQL_POSTGRES_CONNECT_TIMEOUT_MS`). A driver of several words keeps them all: `@leyyo/document-cosmos` is `DocumentCosmos`, `@leyyo/bucket-fs` `BucketFs`. Why a naming rule and not a free choice per package: an operator who sets `SQL_POSTGRES_HOST` on Monday can guess `CACHE_REDIS_HOST` on Tuesday, and a developer who knows one driver can name the parts of every other without looking them up. The price is long names.',
    examples: [
      {
        id: 'data-sources-names',
        title: 'Which keys does the deploy have to set?',
        intro:
          'The platform team asked for the list of environment keys the rental service reads before they write its Helm values. Nobody had to grep the code: the driver is `@leyyo/sql-sqlite`, so its keys start with `SQL_SQLITE_`, and the config report lists every one of them with its status, never a value.',
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { SqlHost } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  SqlSqlite.configure(SQL_SQLITE_CONFIG); // the token is the FQN of the config class
}
// hide-start
const app = await testKit.app({ classes: [SqlHost], config: { SQL_SQLITE_FILE: ':memory:' }, setup: main });
// hide-end

// commands/list-keys.ts: what the platform team got
out('SQL_SQLITE_CONFIG', SQL_SQLITE_CONFIG);
const keys = config.report().filter((entry) => entry.section === SQL_SQLITE_CONFIG);
out('keys', keys.map((entry) => \`\${entry.key}: \${entry.status}\`));
await app.stop(); // hide`,
      },
    ],
    nest: 'No convention: each module names its own tokens, config keys and classes (`TypeOrmModule`, `DATABASE_HOST` or `DB_HOST`, `getDataSourceToken()`), and an application wraps them in a config namespace of its own (`registerAs(...)`).',
  },
  {
    id: 'setup',
    level: 'build',
    principles: ['12f-3'],
    label: 'Create, configure, attach',
    summary:
      'A connection is set up in `main.ts` with one chain. `{Driver}.create(name?)` gives the setup object; `.configure(...)`, called once, says where its settings come from; `.attach()` builds it and returns the DI class. The argument of `.configure` decides: an object is the options themselves (nothing is read from the environment); a string is the FQN token (`SQL_POSTGRES_CONFIG`); the config class (`SqlPostgresConfig`) or an arrow returning it (`() => SqlPostgresConfig`, for an import cycle) names the same config. A token, a class or an arrow is resolved at the start, after the config is loaded, never at `.attach()`, so never read the values yourself (`config.get(...)` before the load fails). The static `{Driver}.configure(...)` is `create().configure(...)` for `main`, and `{Driver}.named(name)` answers only `configure`, so a name always comes first. `.attach()` is optional: a setup left without it is attached when the application starts, before the connections open, in the order the setups were created; `.attach()` is for code that keeps the connection in a variable. Why a chain in `main.ts` and not a module: the place where an application says which databases it talks to is one file you can read top to bottom, and nothing connects because a package was imported.',
    examples: [
      {
        id: 'data-sources-setup',
        title: 'Four databases in one main.ts',
        intro:
          'Velo’s rental service talks to four SQLite files today: the shop, its reports, an archive and a scratch database for the tests of the day. Each line says where its settings come from in the way that fits it. Only the archive is kept in a variable, because the night job uses it before the container is up; so it is built on its own line and comes first in the pool.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite, SqlSqliteConfig } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
let archive: SqlSqlite | undefined;

function main(): void {
  SqlSqlite.configure({ file: ':memory:' }); // main: the options in code, no environment key
  SqlSqlite.named('shop').configure(SQL_SQLITE_CONFIG); // the token: reads SQL_SQLITE_SHOP_*
  SqlSqlite.named('reports').configure(SqlSqliteConfig); // the class: the same, SQL_SQLITE_REPORTS_*
  // An arrow when the config class sits in an import cycle; .attach() because the night job keeps it
  archive = SqlSqlite.named('archive').configure(() => SqlSqliteConfig).attach();
}
// hide-start
const app = await testKit.app({
  classes: [SqlHost],
  config: { SQL_SQLITE_SHOP_FILE: ':memory:', SQL_SQLITE_REPORTS_FILE: ':memory:', SQL_SQLITE_ARCHIVE_FILE: ':memory:' },
  setup: main,
});
// hide-end

// src/health/connections.job.ts: what the start-up check sees
out('connections', sqls.list().map((connection) => connection.name));
out('archive.isConnected', archive!.isConnected); // false: it opens on its first statement
await app.stop(); // hide`,
      },
    ],
    nest: "`TypeOrmModule.forRoot({ ... })` with the values, or `forRootAsync({ inject: [ConfigService], useFactory: (c) => ({ host: c.get('DB_HOST'), ... }) })`, where the application reads and checks each key itself.",
  },
  {
    id: 'named',
    level: 'build',
    label: 'Named instances',
    summary:
      "An instance without a name is `main`: `create()` and `create('main')` are the same instance and read `{PROVIDER}_{DRIVER}_*`. Any other name, in kebab-case, joins the prefix: `create('reports')` reads `SQL_POSTGRES_REPORTS_*`, `create('daily-reports')` `SQL_POSTGRES_DAILY_REPORTS_*`. The keys of a name come from a fork of the driver's config class that the driver makes for that name, once, under its own FQN (`leyyo.sql.postgres.SqlPostgresReportsConfig`), with the same fields, types, defaults and secrets, so the application writes no config for a second database. A name that is not kebab-case (`DailyReports`) is refused when the setup is built (`leyyo.{area}.invalid-name`). Why a pool by name rather than one provider per kind: a service often holds two databases of one kind (the shop and its reports), and each needs its own keys and its own health check.",
    examples: [
      {
        id: 'data-sources-named',
        title: 'Daily reports on their own database, with no config class written',
        intro:
          'Finance wanted a daily report that does not slow the shop down, on a database of its own. The developer wrote one line in `main.ts`; the deploy got one new key, and the config report shows which section read it.',
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { SqlHost } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  SqlSqlite.configure(SQL_SQLITE_CONFIG); // the shop: SQL_SQLITE_*
  SqlSqlite.named('daily-reports').configure(SQL_SQLITE_CONFIG); // the reports: SQL_SQLITE_DAILY_REPORTS_*
}
// hide-start
const app = await testKit.app({
  classes: [SqlHost],
  config: { SQL_SQLITE_FILE: ':memory:', SQL_SQLITE_DAILY_REPORTS_FILE: ':memory:' },
  setup: main,
});
// hide-end

// src/health/config.job.ts: each file key and the config it was read for
const files = config.report().filter((entry) => entry.key.endsWith('_FILE'));
out('files', files.map((entry) => \`\${entry.key} for \${entry.section}\`));
await app.stop(); // hide`,
      },
    ],
    nest: "A named data source, `TypeOrmModule.forRootAsync({ name: 'reports', ... })`, injected with `@InjectDataSource('reports')`; its keys are whatever the application reads in its factory.",
  },
  {
    id: 'on-demand',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Importing a driver needs no keys',
    summary:
      'The config class of a driver is an on-demand section: `config.load()` skips it, and it is read only when an instance names it in `.configure(...)`. So importing `@leyyo/sql-postgres` makes none of its keys required, an application that gives options sets no variable of the driver, and a service that imports several drivers (one per environment) needs only the keys of the ones it configures: with only options and an unconfigured `VectorSqlite` imported, the report lists no `SQL_` or `VECTOR_` key at all. When an instance does name the config, its keys are checked at the start like every config, and a missing one stops the start with the key in the error, before a connection is tried: a `ConfigLoadError` listing each key, its problem, a hint and a fix, the missing keys of every configured driver at once with the application’s own (in the test kit, whose `setup` runs inside the start, it comes as the cause of a `LifecycleHookError`, as here); the log has one `application start failed` line, and an entry point that only awaits the start exits with 1. Why stop the start: a pod that starts without its database key would only fail at the first request, minutes later, with a less clear error; Kubernetes keeps the old pods while the new one refuses to start.',
    examples: [
      {
        id: 'data-sources-on-demand-missing',
        title: 'The deploy forgot SQL_SQLITE_FILE',
        intro:
          'A new environment went up and the rental pod never got ready. The log said why on its first lines: the key, the config it belongs to, and how to fix it. Nothing tried to connect to a database with no file.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, ConfigLoadError } from '@leyyo/core';
import { SqlHost } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  SqlSqlite.configure(SQL_SQLITE_CONFIG); // reads SQL_SQLITE_FILE, which the deploy did not set
}

// src/start.ts: what the pod's log shows
try {
  // the start runs main(), then loads the config, before any connection is tried
  await testKit.app({ classes: [SqlHost], setup: main }); // hide
} catch (e) {
  // one ConfigLoadError with every missing key: the app's, the infra's and each driver's
  out('error', (e as Error).name);
  const load = e instanceof ConfigLoadError ? e : (e as BaseError).$causes.find((cause) => cause instanceof ConfigLoadError);
  out('problems', load?.items.map((item) => BaseError.cast(item).params));
}
await testKit.reset(); // hide`,
      },
    ],
    nest: 'A `Joi` or `class-validator` schema of `ConfigModule.forRoot({ validationSchema })` covers the whole application: every key it lists is required whether the module that needs it runs or not, unless the application marks it optional by hand.',
  },
  {
    id: 'memory',
    level: 'build',
    principles: ['solid-l'],
    label: 'Memory implementations for tests',
    summary:
      "Most areas have an implementation in the process, `{ProviderName}Memory`: `BrokerMemory`, `BucketMemory`, `CacheMemory`, `DocumentMemory`, `GraphdbMemory`, `LlmMemory`, `MqttMemory`, `PubsubMemory`, `QueueMemory`, `SearchMemory`, `TimeseriesMemory`, `VectorMemory`, `WidecolumnMemory`, and `LegacyFilesMemory` for the file transfers of legacy systems; SQL uses SQLite in memory (`file: ':memory:'`) instead. A memory implementation extends the base class of its area like every driver, so the code under test takes it through the same `@Inject...` and the same pool. It has no config class and reads no key: `.configure(...)` takes only options, and a config token is refused when the setup is built with the developer error `leyyo.core.config.no-config`, the same key in every area, its params `area` (`sql`, `cache`, ...) and `name` (the instance). Why a shared suite: each area ships one set of tests (`@leyyo/sql/testing`, `searchSuite`, ...) that the memory implementation and every driver must pass; a driver that cannot pass a test names it in `gaps`, with the reason. So a test that passes on memory says something true about Qdrant or PostgreSQL, and a fake that drifted from the real thing is caught in the package, not in your production.",
    examples: [
      {
        id: 'data-sources-memory',
        title: 'Testing “similar bikes” without a vector database on the laptop',
        intro:
          'The “similar bikes” box runs on Qdrant in production. A new developer should not need Qdrant to run the tests, so the test setup names the memory store; the service code does not know the difference.',
        kind: 'run',
        logs: false,
        code: `import { InjectVector, VectorHost, VectorMemory, type VectorBase } from '@leyyo/vector';
import { Injectable } from '@leyyo/core';
import { testKit } from '@leyyo/test'; // hide

// src/bikes/similar-bikes.service.ts
@Injectable()
class SimilarBikes {
  @InjectVector()
  accessor store!: VectorBase; // Qdrant in production, memory in the tests

  async remember(bikeId: string, looks: number[]): Promise<number> {
    await this.store.upsert('bikes', [{ id: bikeId, vector: looks, metadata: {} }]);
    return this.store.count('bikes');
  }
}

// test/setup.ts: main.ts in production says VectorQdrant.configure(VECTOR_QDRANT_CONFIG)
function testSetup(): void {
  VectorMemory.configure({}); // options only; a memory store reads no key
}
// hide-start
const app = await testKit.app({ classes: [SimilarBikes, VectorHost], setup: testSetup });
const similar = app.get(SimilarBikes);
await similar.store.createCollection('bikes', { dimension: 2, metric: 'cosine' });
// hide-end

const count = await similar.remember('b-17', [0.1, 0.9]);
out('store.tech', similar.store.tech);
out('count', count);
await app.stop(); // hide`,
      },
    ],
    nest: 'An in-memory database of the library when it has one (SQLite for TypeORM, `mongodb-memory-server`), or a mock of the repository written by the test; neither is held to the contract of the real one.',
  },
  {
    id: 'choosing',
    level: 'build',
    label: 'Choosing a driver',
    summary:
      'The contract makes a driver a line of `main.ts`: the repositories, the errors they catch, the health check and the metrics stay the same when SQLite in the tests becomes PostgreSQL in production, or Redis becomes Valkey. The move from a laptop to a server brings one rule with it: off loopback every driver connects with TLS and the server’s certificate verified, in every environment, so a plain `redis://`, `mongodb://` or `http://` address of another host, a database with `ssl: false` or a `rejectUnauthorized: false` is refused before the connection opens (`leyyo.core.transport.refused`), while `localhost` and `127.0.0.1` go as they are; the transport policy has the rule and its exceptions (/providers/#transport). Why one API per kind of store and not one API for every database: a SQL database, a vector store and a time series database answer different questions, and a single API would offer only what they all share. So each kind has its own calls, and inside a kind the drivers agree. Where it stops: a driver never hides what its database is. The statements are written in the database’s own dialect (`$1` on PostgreSQL, `?` on SQLite), features only one database has go through its own client (`native`), and what a driver cannot do is listed on its area’s page and in the `gaps` of its suite, not papered over. Which area fits a kind of data, and which driver fits a server, is a question of its own: the decision guide compares the areas, and each area page lists its drivers with what they can and cannot do.',
    examples: [
      {
        id: 'data-sources-choosing',
        title: 'SQLite in the tests, PostgreSQL in production, one repository',
        intro:
          'Velo started on SQLite on a laptop and moved to PostgreSQL when the first city went live. The bike repository did not change; the setup line did, and the keys of the deploy followed the driver.',
        kind: 'code',
        source: 'the leyyo dsr rule; the setups of the area pages',
        result:
          'tests: no key · development: SQL_SQLITE_FILE · production: SQL_POSTGRES_HOST, SQL_POSTGRES_DATABASE, SQL_POSTGRES_USER, SQL_POSTGRES_PASSWORD, ...',
        code: `// test/setup.ts
SqlSqlite.configure({ file: ':memory:' });

// src/main.ts, on a laptop
SqlSqlite.configure(SQL_SQLITE_CONFIG);

// src/main.ts, in production
SqlPostgres.configure(SQL_POSTGRES_CONFIG);

// src/fleet/bike.repo.ts: the same in all three
@Injectable()
class BikeRepo {
  @InjectSql()
  accessor db!: SqlBase;
}`,
      },
    ],
    nest: 'Changing the database is a change of the TypeORM options and often of the entities and the error handling (`QueryFailedError` codes differ per driver).',
  },
  {
    id: 'native',
    level: 'scale',
    label: 'The library’s own options',
    summary:
      'What no environment variable carries (a TLS object, `pg`’s `application_name`, a busy `timeout` of `node:sqlite`) goes to the library through `.native(...)` on the setup, typed with the library’s own options type. It is optional, called once, and works with options and with a config alike. Where it sets something the options set too, the options win and a warning names the overridden fields (`readOnly of .native(...) is overridden by isReadOnly`): SQLite says it when the connection is set up, the drivers on a server when it opens (at the start when eager, else on its first statement); the values themselves are never logged. A connection given `.native(...)` is never shared by a driver built on it, since the library would see other options. Once open, the library’s client is the `native` property of the connection, for what leyyo does not offer. Why the options win: the options are what the deploy and the code review see; a flag buried in a library object should never silently turn them around.',
    examples: [
      {
        id: 'data-sources-native',
        title: 'A read-only flag in the wrong place',
        intro:
          'Someone made the shop database “read-only” by passing `readOnly: true` to `node:sqlite` itself, and was surprised that inserts still worked. The leyyo option for it is `isReadOnly`; when both say something, leyyo’s option wins and the start logs a warning naming the field. The busy `timeout` has no leyyo option, so it goes through as it is.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  // readOnly is node:sqlite's spelling of isReadOnly: the options win, with a warning at the start
  SqlSqlite.configure({ file: ':memory:' }).native({ readOnly: true, timeout: 2000 });
}
// hide-start
const app = await testKit.app({ classes: [SqlHost], config: { DEPLOY_ENV: 'development' }, setup: main });
// hide-end

// src/fleet/bike-import.job.ts
const db = sqls.get(SqlSqlite);
await db.execute('CREATE TABLE bikes (id TEXT PRIMARY KEY)');
const { affected } = await db.execute("INSERT INTO bikes VALUES ('b-17')");
out('affected', affected);

// node:sqlite's own client, for what leyyo does not offer
const count = db.native.prepare('SELECT count(*) AS n FROM bikes').get();
out('count', count);
await app.stop(); // hide`,
      },
    ],
    nest: 'The extra options of TypeORM (`extra: { ... }`) go to the driver as they are; nothing tells when they and TypeORM’s own options set the same thing.',
  },
  {
    id: 'setup-errors',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Mistakes the setup refuses',
    summary:
      "A setup refuses what would make the connection other than the code says, each with a developer error that has a key, a hint and a fix, at the line that made it: a second `.configure(...)` or `.native(...)` (`leyyo.core.setup.repeated-option`: a second call would silently replace the first), a setup method after the setup is built (`leyyo.core.setup.attached`), a name attached twice, also `create()` beside `create('main')` (`leyyo.{area}.duplicate-name`), a setup without `.configure(...)` (`leyyo.{area}.missing-options`, at `.attach()` or at the start for one left unattached), the config of another driver (`leyyo.core.config.wrong-config`, the same key in every area, with `area`, `name`, `expected` and `actual`, the two config classes, when the options are read at the start) and reading `native` before the connection is open (`leyyo.{area}.not-open`). The setup is created by the application only: an attach from another package or from a constructor the container runs is refused too, so a library you install can never open a connection to your database behind your back.",
    examples: [],
    nest: 'A second `TypeOrmModule.forRoot` with the same name replaces the first without a word; a missing option is the driver’s own error when it connects.',
  },
  {
    id: 'errors',
    level: 'scale',
    principles: ['fail-fast', 'graceful-degradation', 'timeouts'],
    label: 'Errors and limits of a connection',
    summary:
      'Every connection is required by default: an eager one that cannot open at the start stops the start, because a service that runs without its database only fails later and less clearly, and one that opens on its first call (the default for most drivers) fails that call and tries again on the next. A required connection that opens at the start (eager, or one that takes calls or messages) is tried `CONNECTIONS_START_TRIES` times (9 by default) before the start fails, with growing, jittered waits between the tries up to `CONNECTIONS_START_MAX_WAIT_MS` (4000 by default, core 2.0.286: 0.5-1 s, 1-2 s, then 2-4 s each, about 13.5 to 27 s in all, so a database that comes up late is found within 4 s), each failed try logged, so a database that comes up seconds after the service does not fail the start. Only an unavailable server (`ServiceUnavailableError` and its subclasses) is tried again; any other error (refused credentials, a mistake of the setup) fails the start at once, and `1` tries once. A required connection left idle for its first use is opened by its health check first, so a database that is down reads `DOWN` before the first call: a required lazy connection opens at the first readiness probe. `.optional()` on the setup says, on purpose, that the service is useful without it (an archive, a recommendations store): the start goes on, the start waits for its open no longer than a background try may take (`CONNECTIONS_PROBE_TIMEOUT_MS`, 10 s by default; a driver that would wait 30 s for its server does not hold the start that long), and an open that ends later still brings it up; a mistake of the setup (a developer error) still stops the start. Then the connection is logged once as `connection down`, tried again in the background (1 s, doubling up to 30 s, with jitter so pods that lost the same server do not all come back at the same moment), and its calls fail at once instead of waiting for a network timeout. Every area has the same classes for what goes wrong with its server. Only a failure to reach it (refused, reset, unreachable, DNS, a closed connection) is `{Area}UnavailableError` (503, a `ServiceUnavailableError`), and only that one marks an optional connection down until a probe opens it again; a required connection is only logged as down, its calls keep reaching the library. Throttling and quotas of the server are `{Area}QuotaError` (429, a `TooManyRequestsError`), a call that took too long `{Area}TimeoutError` (504, a `GatewayTimeoutError`), a conflict between writes or transactions a conflict class (409, `SqlDeadlockError`, `SqlDuplicateError`); none of them takes a connection down, since a busy moment is not an outage. Every connect, pool acquire, call, stream and probe has a default time limit, a generous ceiling that only stops waiting for ever; on SQL (`SQL_TIMEOUT_DEFAULTS`) 10 s to connect and to wait for a free connection, 5 minutes for a statement, 60 s for a stream nobody reads and to wait for the file of a file database, 8 s to close. Each is a field of the options and the config (`{name}TimeoutMs`), and `0` turns it off where the library allows it.',
    examples: [
      {
        id: 'data-sources-errors',
        title: 'The archive disk is gone, and rentals go on',
        intro:
          'The archive volume of a pod was not mounted after a node move. Before, the whole service refused to start; the archive is only read by the monthly export, so its setup says `.optional()`. The service starts, rentals work, and the export fails at once with a 503 instead of hanging.',
        kind: 'run',
        logs: false,
        code: `import { connections } from '@leyyo/core';
import { SqlHost, SqlUnavailableError, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  // The service is useful without its archive; everything else stays required
  SqlSqlite.named('archive').configure({ file: './no-such-folder/archive.db' }).optional();
}
// hide-start
const app = await testKit.app({ classes: [SqlHost], setup: main });
// hide-end

// src/archive/monthly-export.job.ts: the first statement opens the archive, and fails
try {
  await sqls.get('archive').execute('SELECT 1');
} catch (e) {
  if (e instanceof SqlUnavailableError) out('error', e.name); // answered with a 503
}
const archive = connections.find('sql', 'archive');
out('archive.isUp', archive?.isUp); // marked down: the next statements fail at once
await app.stop(); // hide`,
      },
    ],
    nest: 'Each driver throws its own errors (`QueryFailedError` with a code, `MongoServerSelectionError`, `ECONNREFUSED`); an application maps them to statuses and decides what "down" means in a Terminus health indicator of its own.',
  },
  {
    id: 'late-attach',
    level: 'scale',
    label: 'A connection attached after the start began',
    summary:
      '`.attach()` works at any time: before the start, inside a bootstrap or a ready hook of the application (a driver chosen by the config, loaded with `await import(...)`), or while the application runs. The host of the area takes the connection in as it is attached, with no `before:` or other declaration by the application (`@OnBootstrap({ before: [SqlHost] })` works too, and stays allowed): `SqlHost` of `@leyyo/sql` (2.0.50), `RecordStoreHost` of `@leyyo/record` (0.1.11), `CacheHost` of `@leyyo/cache` (2.0.43), `DocumentHost` of `@leyyo/document` (2.0.43) and `SearchHost` of `@leyyo/search` (2.0.47). Before, the hook ran after the host had opened what was attached before the start, so the new connection was unknown to it and its first statement failed as unavailable, though the server was up. Now its first statement (command, call) opens it, an eager one before the application runs; it has its health check and closes at shutdown, like one attached before the start. The order of the hooks does not matter: whichever hook uses the connection first opens it, once, and a record store call made while its open is under way waits for that open instead of failing as unavailable. During the start a wrong config key or an eager connection that cannot open still stops the start, with the same error: the `ready` and `verify` hook `connectLate` of the host (`SqlHost.connectLate`, `CacheHost.connectLate`, ...) waits for the late opens and throws the first failure, so nothing fails silently. After the start such a failure is logged as an error (`A SQL connection attached after the start failed`) and the statement fails with it. The shutdown hook closes every attached connection, late ones included; one attached after it is not opened. The module of the area (or of a driver) must be imported before `lifecycle.start()`, as for every class with hooks: a host first loaded by an `import()` inside a hook never joins the start (core warns `leyyo.core.class.late.linked`). The virtual SQL layers keep their rule: a Kysely or knex instance attached after `SqlKyselyHost` or `SqlKnexHost` ran is never resolved and fails with the layer’s `not-resolved` developer error.\n\n**The other hosts join the same way.** `BrokerHost` of `@leyyo/broker`, `PubsubHost`, `QueueHost`, `MqttHost` and the embedded broker of `MqttBrokerHost` take a late connection in as well: it is known to `connections` with its health check at once, its config is read, an eager one opens once, the `connectLate` hook of `ready` and `verify` fails the start with the first error, a failure after the start is logged as an error (`A broker attached after the start failed`) and the next call fails with it, and the shutdown closes it. The hosts of the other data sources do the same: `BucketHost` of `@leyyo/bucket` (2.0.49), `ColumnarHost` of `@leyyo/columnar` (2.0.38), `EmailHost` of `@leyyo/email` (0.1.32), `GraphHost` of `@leyyo/graphdb` (2.0.44), `LegacyHost` of `@leyyo/legacy` (2.0.34), `LlmHost` of `@leyyo/llm` (2.0.40), `PaymentHost` of `@leyyo/payment` (0.1.40), `ScannerHost` of `@leyyo/scanner` (2.0.20), `SmsHost` of `@leyyo/sms` (0.1.37), `TimeseriesHost` of `@leyyo/timeseries` (2.0.49), `VectorHost` of `@leyyo/vector` (2.0.42) and `WidecolumnHost` of `@leyyo/widecolumn` (2.0.40) take a connection attached later as it is attached: its first call (or send) opens it, it has its health check and closes at shutdown; during the start its config is checked and an eager one opened before the application runs, so a wrong key or an unreachable server still stops the start (the `ready` or `verify` hook `connectLate` of the host, `BucketHost.connectLate`, ...), and while the application runs such a failure is logged as an error and the call fails. Their migrate hosts run no late pass; see the migrations page.\n\n**The stores of the features.** The packages that keep their state in a store open one attached after their start too, the way their start does, and keep the opens on the same watch of the core: `locks` of `@leyyo/lock` (its schema where `LOCK_SCHEMA_ON_START` says so, then `open()`, inside one open of the store, so a lock taken meanwhile waits for the table), a SQL key store of `@leyyo/protect` (prepared as it is attached; `list`, `insert` and `update` wait for it), an outbox of `@leyyo/outbox`, a `main` of `delayedJobs` (`@leyyo/delayed`: the schema, the open and the timer of the start it would have had), a run store of the flow engine and the file hooks and chunked uploaders of `@leyyo/file` and `@leyyo/file-chunked`. Before, one attached inside a ready hook after the host’s, or while the application runs, was neither opened nor reported, and in `development` and `test` its table was never made. What fails inside the start stops the start (the `verify` hook of the host waits for these opens); after the start the failure is logged as an error and never thrown into the caller of `attach()`, and the next use opens the store again. The memory check of a memory store attached late stays at its attach (the setups with a reason page, /setup-reasons/), and a memory `main` a first call already made still refuses a `main` attached later (`name-taken`). A WebSocket server (`@leyyo/ws`) and a gRPC server attached after their host’s `ready` hook are mounted with the host’s container and listen at `serve`, or at once while the application runs. A broker attached in time to a late hook still gets its `@Listener` and `@Producer` classes prepared; a source attached while the application runs gets no decorated classes (`@Listener`, `@Producer`, subscribers, workers). An area learns of every attach through `onAttach` of `provider.defineArea` (on the providers page). The hosts share one object for it, made by the core: `createAttachWatch<T>(resetKey?)` of `@leyyo/core` gives a new watch per call, and every data-source pool owns one at `pool.$leyyo.watch`, told after `onAdd`. A host watches it from its bootstrap to its shutdown, hands it the open a late attach began (`late`), and waits for those opens at `ready` and `verify` (`settle`), which throws the first failure. The watch is for the packages that define an area, not for applications.\n\n**Two are refused, by name.** Other packages add their routes to the HTTP server at `ready`, so what is attached after that would never be served: an HTTP server attached after `HttpServerHost` mounted is `leyyo.http.late-server` (`@leyyo/server` 2.0.136; in a ready hook after the host the start fails with it), and an API document with a path attached after the application got ready is `leyyo.doc.late-document` (attach it earlier, or give it `path: false`, which is attached at any time). For the same reason gRPC-Web adds its route at `ready`, before `HttpServerHost` mounts, like the document hosts.',
    examples: [
      {
        id: 'data-sources-late-attach',
        title: 'The database the config names, attached in a bootstrap hook',
        intro:
          'A service reads from its config which database it runs on, so it loads the driver and attaches the connection in a bootstrap hook, once the config is loaded. Nothing else is declared: `SqlHost` takes the connection in as it is attached.',
        kind: 'code',
        source: 'sql-mono/docs/use-cases.md (sql-u449), docs/design.md',
        result:
          'the connection opens on its first statement, has its health check and closes at shutdown; a wrong `SQL_POSTGRES_*` key still stops the start, through `SqlHost.connectLate`.',
        code: `// src/app-setup.ts
import { config, Injectable, OnBootstrap } from '@leyyo/core';

@Injectable()
class AppSetup {
  @OnBootstrap()
  async attach(): Promise<void> {
    if (config.get(StoreConfig).driver === 'postgres') {
      const { SqlPostgres, SQL_POSTGRES_CONFIG } = await import('@leyyo/sql-postgres');
      SqlPostgres.create().configure(SQL_POSTGRES_CONFIG).attach(); // opened by its first statement
    }
  }
}`,
      },
    ],
    nest: 'A connection that depends on the config is `TypeOrmModule.forRootAsync` with a factory: the module system orders it, and the data source is initialized with the module. A data source created later by hand (`new DataSource(...)`) is the application’s to initialize and to destroy.',
  },
  {
    id: 'run-time',
    level: 'scale',
    label: 'Settings while the service runs',
    summary:
      'The fields of a driver’s config that say which server and which data (host, database, file, bucket, user, password) are `@Sealed()`: they never change while the service runs, because a connection that moved to another database in the middle of a transaction would be a bug nobody could reproduce. The fields that tune a connection (pool sizes, time limits, retries, batch sizes) are not sealed, so they may one day change in place. Today they do not: a driver’s config has no path, so the core never changes it while running, and `config.onChange(...)` on it is refused (`leyyo.core.config.listen-no-section`). In `SqlSqliteConfig`, `file` and `isReadOnly` are sealed, `acquireTimeoutMs` and `streamIdleTimeoutMs` are not. A driver reads its settings when the connection opens, and a new pool size or time limit applies at the next start.',
    examples: [],
    nest: 'A `ConfigService` value is read once; changing a pool size means a restart, and nothing marks which keys may never change.',
  },
  {
    id: 'pools',
    principles: ['single-source'],
    level: 'extend',
    label: 'One pool behind every area',
    summary:
      'The named instances of an area (`sqls`, `brokers`, `caches` and the others) are all the same thing: a `DataSourcePool` made by `dataSourcePools.create` of `@leyyo/core` (2.0.260), in the 21 repositories of the areas. So what is true of one area is true of every one, without each area writing it again.\n\n**What every pool gives.** `get(name?)` answers the instance of the name (`main` without one) or throws the area’s own "not found" error, which lists the names attached. `get(Class, name?)` answers it typed by its class, and an instance of another class is the area’s "wrong class" error. `find(name?)` answers `undefined` instead of throwing, and `list()` every instance in the order they were attached. A read attaches the setups left without `.attach()` first, so an application without the area’s host finds them too. `hook(...)` attaches a hook of the area, from the application only.\n\n**The errors keep the area’s names.** The pool gives the values; each area writes its own key, message, hint and fix, so `leyyo.sql.not-found` stays what it was and its page stays where it was. Two keys are the pool’s own: `leyyo.core.data-source.wrong-class`, for an area that names no error of its own for it, and `leyyo.core.data-source.no-hooks`, for `hook(...)` on an area that has none.\n\n**For the author of an area** (a new kind of data source): `dataSourcePools.create({ ... })` with the area’s errors, its hooks when it has them, and the key it registers in `testResets`, so `testResets.$testRun()` empties it between tests.',
    examples: [],
    nest: 'Each module keeps its connections its own way: `getDataSourceToken(name)` for TypeORM, `getConnectionToken` for Mongoose, a provider string per queue, each with its own "not found".',
  },
  {
    id: 'built-on',
    level: 'extend',
    label: 'Drivers built on another driver',
    summary:
      'A driver that runs on the driver of another area (`vector-postgres`, `search-postgres`, `timeseries-postgres` and `queue-pgboss` on `sql-postgres`; `vector-sqlite` on `sql-sqlite`; the MongoDB and Couchbase drivers of vector, search and timeseries on those of document; their Redis drivers on `cache-redis`, `queue-bullmq` on `cache-ioredis`) keeps the names of its own package (`VectorSqlite`, `VECTOR_SQLITE_*`, `VECTOR_SQLITE_CONFIG`). Its config class extends the other driver’s config class under its own FQN and prefix, with `fallback` set to the other prefix: `VECTOR_SQLITE_FILE` wins, and without it `SQL_SQLITE_FILE` is read, so one set of keys serves both. A secret never falls back (`VECTOR_POSTGRES_PASSWORD` is set on its own), so a password given to one area never reaches another by accident, and the fork of a named instance has no fallback. Its options interface extends the other driver’s options. A driver that only speaks another server’s protocol (CockroachDB and YugabyteDB over `pg`, TiDB over `mysql2`) is not built on it: its config is its own, with no fallback and none of the other library’s aliases.',
    examples: [
      {
        id: 'data-sources-built-on',
        title: 'Bike vectors in the same SQLite file, with no new key',
        intro:
          'The “similar bikes” box moved into the SQLite file the service already had. The deploy sets only `SQL_SQLITE_FILE`; the vector store reads it through its fallback, and the report says so.',
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { VectorHost, vectors } from '@leyyo/vector';
import { VECTOR_SQLITE_CONFIG, VectorSqlite } from '@leyyo/vector-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  VectorSqlite.configure(VECTOR_SQLITE_CONFIG); // VECTOR_SQLITE_FILE, else SQL_SQLITE_FILE
}
// hide-start
const app = await testKit.app({
  classes: [VectorHost],
  config: { SQL_SQLITE_FILE: ':memory:', VECTOR_SQLITE_TIMEOUT_MS: 2000 },
  setup: main,
});
// hide-end

// src/health/config.job.ts: the keys the vector store was given, and through which name
const given = config.report().filter((entry) => entry.section === VECTOR_SQLITE_CONFIG && entry.status !== 'default');
out('given', given.map((entry) => ({ key: entry.key, alias: entry.alias, source: entry.source })));
await vectors.get().ping(); // the first call opens the store
out('isConnected', vectors.get().isConnected);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each module reads its own keys; two modules on the same database repeat them, or the application passes one `ConfigService` value to both factories by hand.',
  },
  {
    id: 'sharing',
    level: 'extend',
    label: 'One connection when the parameters are equal',
    summary:
      'When the application has also attached the root driver with the same connection parameters, a driver built on it uses that connection instead of opening its own, so one database is not held by two pools that each think they own the connection limit. The parameters are the fields of the root driver’s options, the password included; the dependent driver’s own fields (`schema` of `vector-postgres`) do not count, so a store in another schema still shares, while another `database` opens its own connection. They are compared deeply at the start, after the config is read, and never logged. `eager` is no parameter: it says when a connection opens, not where it goes, so two setups that differ only in it share; a dependent that shares a connection not yet open opens it at its own start. A connection with `.native(...)` on either side is never shared. The sharing instance is not the owner of the connection (`isOwned` is `false`), and the pool holds one connection. The shared connection stays the root’s: its lifecycle opens and closes it, its health check and metrics measure it, and the start logs once which instance shares which (`A knex shares a SQL connection`, with `knex` and `connection`). Parameters equal to those of two root connections stop the start with `leyyo.{area}.ambiguous-share`, naming them, since guessing which one would be wrong half the time. The virtual layers (`@leyyo/sql-knex`, `@leyyo/sql-kysely`) share the same way, an optional root connection too: one that is down at the start does not stop it, the layer’s `native` fails at once with `SqlUnavailableError` (503) while it is down, and the layer builds its client on its first use once the connection is back; `vector-sqlite` never shares, because its connection must allow extensions.',
    examples: [
      {
        id: 'data-sources-sharing',
        title: 'A knex query builder on the connection the service already has',
        intro:
          'The reports team likes knex for its query builder. Their knex gets the same options as the service’s SQLite connection, so it rides on that connection: one pool, one health check, and `isOwned` says the knex does not close it.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlKnex, SqlKnexHost, knexes } from '@leyyo/sql-knex';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
const shop = { file: ':memory:', isReadOnly: false };

function main(): void {
  SqlSqlite.configure(shop);
  SqlKnex.configure('sqlite', shop); // the same parameters: shared, not a second connection
}
// hide-start
const app = await testKit.app({ classes: [SqlHost, SqlKnexHost], setup: main });
// hide-end

// src/health/connections.job.ts
out('knex.isOwned', knexes.get().isOwned);
out('connections', sqls.list().map((connection) => connection.name));
await app.stop(); // hide`,
      },
    ],
    nest: 'Two TypeORM data sources on the same database are two pools; sharing one means passing its `DataSource` to the other library by hand.',
  },
];

/** The data source areas, with their page and their package. */
export const DATA_SOURCE_AREAS: readonly {
  area: string;
  pkg: string;
  href: string;
  label: string;
  base: string;
  memory: string;
}[] = [
  {
    area: 'sql',
    pkg: '@leyyo/sql',
    href: '/sql/',
    label: 'SQL',
    base: 'SqlBase',
    memory: '`@leyyo/sql-sqlite`, `:memory:`',
  },
  {
    area: 'newsql',
    pkg: '@leyyo/newsql',
    href: '/newsql/',
    label: 'NewSQL',
    base: 'the SQL drivers',
    memory: '-',
  },
  {
    area: 'document',
    pkg: '@leyyo/document',
    href: '/document/',
    label: 'Document stores',
    base: 'DocumentBase',
    memory: 'DocumentMemory',
  },
  {
    area: 'cache',
    pkg: '@leyyo/cache',
    href: '/cache/',
    label: 'Cache',
    base: 'CacheBase',
    memory: 'CacheMemory',
  },
  {
    area: 'bucket',
    pkg: '@leyyo/bucket',
    href: '/bucket/',
    label: 'File storage',
    base: 'BucketBase',
    memory: 'BucketMemory',
  },
  {
    area: 'scanner',
    pkg: '@leyyo/scanner',
    href: '/scanners/',
    label: 'Virus scanners',
    base: 'ScannerBase',
    memory: 'ScannerMemory',
  },
  {
    area: 'search',
    pkg: '@leyyo/search',
    href: '/search/',
    label: 'Search',
    base: 'SearchBase',
    memory: 'SearchMemory',
  },
  {
    area: 'vector',
    pkg: '@leyyo/vector',
    href: '/vector/',
    label: 'Vector stores',
    base: 'VectorBase',
    memory: 'VectorMemory',
  },
  {
    area: 'timeseries',
    pkg: '@leyyo/timeseries',
    href: '/timeseries/',
    label: 'Time series',
    base: 'TimeseriesBase',
    memory: 'TimeseriesMemory',
  },
  {
    area: 'graphdb',
    pkg: '@leyyo/graphdb',
    href: '/graphdb/',
    label: 'Graph databases',
    base: 'GraphdbBase',
    memory: 'GraphdbMemory',
  },
  {
    area: 'widecolumn',
    pkg: '@leyyo/widecolumn',
    href: '/widecolumn/',
    label: 'Wide-column stores',
    base: 'WidecolumnBase',
    memory: 'WidecolumnMemory',
  },
  {
    area: 'columnar',
    pkg: '@leyyo/columnar',
    href: '/columnar/',
    label: 'Columnar warehouses',
    base: 'ColumnarBase',
    memory: '`@leyyo/columnar-duckdb`, `:memory:`',
  },
  {
    area: 'broker',
    pkg: '@leyyo/broker',
    href: '/brokers/',
    label: 'Brokers',
    base: 'BrokerBase',
    memory: 'BrokerMemory',
  },
  {
    area: 'queue',
    pkg: '@leyyo/queue',
    href: '/queues/',
    label: 'Job queues',
    base: 'QueueBase',
    memory: 'QueueMemory',
  },
  {
    area: 'pubsub',
    pkg: '@leyyo/pubsub',
    href: '/pubsub/',
    label: 'Pub/sub',
    base: 'PubsubBase',
    memory: 'PubsubMemory',
  },
  {
    area: 'legacy',
    pkg: '@leyyo/legacy',
    href: '/legacy-systems/',
    label: 'Legacy systems',
    base: 'LegacyBase',
    memory: 'LegacyFilesMemory',
  },
  {
    area: 'llm',
    pkg: '@leyyo/llm',
    href: '/llm/',
    label: 'LLMs',
    base: 'LlmBase',
    memory: 'LlmMemory',
  },
  {
    area: 'mqtt',
    pkg: '@leyyo/mqtt',
    href: '/mqtt/',
    label: 'MQTT clients',
    base: 'MqttBase',
    memory: 'MqttMemory',
  },
];

/** The parts of a driver, by the example of `@leyyo/sql-postgres`. */
export const DATA_SOURCE_NAMES: readonly { what: string; form: string; example: string }[] = [
  {
    what: 'the class in DI and the pool',
    form: '{ProviderName}{DriverName}',
    example: 'SqlPostgres',
  },
  { what: 'its setup class', form: '{ProviderName}{DriverName}Setup', example: 'SqlPostgresSetup' },
  {
    what: 'the options interface',
    form: '{ProviderName}{DriverName}Options',
    example: 'SqlPostgresOptions',
  },
  {
    what: 'the config class',
    form: '{ProviderName}{DriverName}Config',
    example: 'SqlPostgresConfig',
  },
  {
    what: 'the config token, its FQN',
    form: '{PROVIDER}_{DRIVER}_CONFIG',
    example: 'SQL_POSTGRES_CONFIG',
  },
  {
    what: 'the environment keys',
    form: '{PROVIDER}_{DRIVER}_{FIELD}',
    example: 'SQL_POSTGRES_POOL_MAX',
  },
  {
    what: 'the keys of a named instance',
    form: '{PROVIDER}_{DRIVER}_{NAME}_{FIELD}',
    example: 'SQL_POSTGRES_REPORTS_HOST',
  },
  { what: 'the base class of the area', form: '{ProviderName}Base', example: 'SqlBase' },
];
