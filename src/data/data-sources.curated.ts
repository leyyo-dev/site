/**
 * The data sources page (`/data-sources/`): the contract every data source area of leyyo shares
 * (sql, newsql, document, cache, bucket, search, vector, timeseries, graphdb, widecolumn, columnar,
 * broker, queue, pubsub, legacy, llm and the mqtt clients), written once: the names of a driver,
 * its setup, named instances, on-demand configs, `.native(...)`, the setup errors, drivers built on
 * another driver and the connection they share, the memory implementations, the errors and limits
 * of a connection, the settings that may change at run time. The leyyo rule behind it is `dsr`.
 * The examples run on `@leyyo/sql-sqlite` with a database in memory, `@leyyo/vector-sqlite` and
 * `VectorMemory`, nothing to install; each example's code is run as it is shown by
 * `node commands/examples.cjs data-sources`, and its outputs go into `data-sources.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DATA_SOURCES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'names',
    level: 'beginner',
    principles: ['convention-over-configuration'],
    label: 'The names of a driver',
    summary:
      'Every name of a driver comes from its package, `@leyyo/{provider}-{driver}`: the provider is the area (`sql`, `cache`, `vector`), the driver the rest (`postgres`, `sqlite`, `aws`). `@leyyo/sql-postgres` has the class that goes into DI and the pool, `SqlPostgres`; its setup class, `SqlPostgresSetup`; its options interface, `SqlPostgresOptions`; its config class, `SqlPostgresConfig`, whose FQN `leyyo.sql.postgres.SqlPostgresConfig` is exported as the token `SQL_POSTGRES_CONFIG`; and its environment keys, `SQL_POSTGRES_{FIELD}`, the field in UPPER_SNAKE_CASE with nested fields joined (`pool.max` is `SQL_POSTGRES_POOL_MAX`) and the unit in the name (`connectTimeoutMs` is `SQL_POSTGRES_CONNECT_TIMEOUT_MS`). A driver of several words keeps them all: `@leyyo/document-cosmos` is `DocumentCosmos`, `@leyyo/bucket-fs` `BucketFs`. Knowing one driver, you can name the parts of every other without looking them up.',
    examples: [
      {
        id: 'data-sources-names',
        title: 'The parts of `@leyyo/sql-sqlite`',
        intro:
          'One connection read from its config; the report of the config lists every key the driver reads, never a value.',
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { SqlHost, sqls } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite, SqlSqliteConfig, SqlSqliteSetup } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  config: { SQL_SQLITE_FILE: ':memory:' },
  setup: () => void SqlSqlite.configure(SQL_SQLITE_CONFIG),
});
out('the names', {
  diClass: sqls.get().constructor.name,
  setupClass: SqlSqliteSetup.name,
  configClass: SqlSqliteConfig.name,
  token: SQL_SQLITE_CONFIG,
});
out(
  'the keys it reads',
  config.report().filter((r) => r.section === SQL_SQLITE_CONFIG).map((r) => ({ key: r.key, status: r.status })),
);
await app.stop();`,
      },
    ],
    nest: 'No convention: each module names its own tokens, config keys and classes (`TypeOrmModule`, `DATABASE_HOST` or `DB_HOST`, `getDataSourceToken()`), and an application wraps them in a config namespace of its own (`registerAs(...)`).',
  },
  {
    id: 'setup',
    level: 'beginner',
    principles: ['12f-3'],
    label: 'Create, configure, attach',
    summary:
      'A connection is set up in `main.ts` with one chain. `{Driver}.create(name?)` gives the setup object; `.configure(...)`, called once, says where its settings come from; `.attach()` builds it and returns the DI class. The argument of `.configure` decides: an object is the options themselves (nothing is read from the environment); a string is the FQN token (`SQL_POSTGRES_CONFIG`); the config class (`SqlPostgresConfig`) or an arrow returning it (`() => SqlPostgresConfig`, for an import cycle) names the same config. A token, a class or an arrow is resolved at the start, after the config is loaded, never at `.attach()`, so never pass the values yourself (`config.get(...)` before the load fails). The static `{Driver}.configure(...)` is `create().configure(...)` for `main`, and `{Driver}.named(name)` answers only `configure`, so a name always comes first. `.attach()` is optional: a setup left without it is attached when the application starts, before the connections open, in the order the setups were created; `.attach()` is for code that keeps the connection in a variable.',
    examples: [
      {
        id: 'data-sources-setup',
        title: 'Four ways to say where the settings are',
        intro:
          'Options, the token, the class and an arrow. Only `archive` calls `.attach()`: it is built on its line, so it comes first; the others are attached at the start, in the order they were created.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite, SqlSqliteConfig } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

let audit: SqlSqlite | undefined;
const app = await testKit.app({
  classes: [SqlHost],
  config: { SQL_SQLITE_SHOP_FILE: ':memory:', SQL_SQLITE_REPORTS_FILE: ':memory:', SQL_SQLITE_ARCHIVE_FILE: ':memory:' },
  setup: () => {
    SqlSqlite.configure({ file: ':memory:' }); // main: the options, no environment
    SqlSqlite.named('shop').configure(SQL_SQLITE_CONFIG); // the token: SQL_SQLITE_SHOP_*
    SqlSqlite.named('reports').configure(SqlSqliteConfig); // the class: SQL_SQLITE_REPORTS_*
    audit = SqlSqlite.named('archive').configure(() => SqlSqliteConfig).attach(); // an arrow, built here
  },
});
out('attached, in order', sqls.list().map((c) => ({ name: c.name, isConnected: c.isConnected })));
out('attach() returned it', audit === sqls.get('archive'));
await app.stop();`,
      },
    ],
    nest: "`TypeOrmModule.forRoot({ ... })` with the values, or `forRootAsync({ inject: [ConfigService], useFactory: (c) => ({ host: c.get('DB_HOST'), ... }) })`, where the application reads and checks each key itself.",
  },
  {
    id: 'named',
    level: 'beginner',
    label: 'Named instances',
    summary:
      "An instance without a name is `main`: `create()` and `create('main')` are the same instance and read `{PROVIDER}_{DRIVER}_*`. Any other name, in kebab-case, joins the prefix: `create('reports')` reads `SQL_POSTGRES_REPORTS_*`, `create('daily-reports')` `SQL_POSTGRES_DAILY_REPORTS_*`. The keys of a name come from a fork of the driver's config class that the driver makes for that name, once, under its own FQN (`leyyo.sql.postgres.SqlPostgresReportsConfig`), with the same fields, types, defaults and secrets, so the application writes no config for a second database. A name that is not kebab-case is refused when the setup is built.",
    examples: [
      {
        id: 'data-sources-named',
        title: 'The shop, its daily reports, and a name in the wrong case',
        intro: 'The report of the config names the section each key was read for.',
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { SqlHost } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  config: { SQL_SQLITE_FILE: ':memory:', SQL_SQLITE_DAILY_REPORTS_FILE: ':memory:' },
  setup: () => {
    SqlSqlite.configure(SQL_SQLITE_CONFIG);
    SqlSqlite.named('daily-reports').configure(SQL_SQLITE_CONFIG);
  },
});
out(
  'the file of each',
  config.report().filter((r) => r.key.endsWith('_FILE')).map((r) => ({ key: r.key, section: r.section, source: r.source })),
);
await app.stop();
out('a name in PascalCase', await testTool.rejectionCodeOf(() => SqlSqlite.named('DailyReports').configure({ file: ':memory:' }).attach()));
await testKit.reset();`,
      },
    ],
    nest: "A named data source, `TypeOrmModule.forRootAsync({ name: 'reports', ... })`, injected with `@InjectDataSource('reports')`; its keys are whatever the application reads in its factory.",
  },
  {
    id: 'on-demand',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'Importing a driver needs no keys',
    summary:
      'The config class of a driver is an on-demand section: `config.load()` skips it, and it is read only when an instance names it in `.configure(...)`. So importing `@leyyo/sql-postgres` makes none of its keys required, an application that gives options sets no variable of the driver, and a service that imports several drivers (one per environment) needs only the keys of the ones it configures. When an instance does name the config, its keys are checked at the start like every config, and a missing one stops the start with the key in the error, before a connection is tried.',
    examples: [
      {
        id: 'data-sources-on-demand',
        title: 'Two drivers imported, one configured, one key missing',
        intro:
          'The first start configures SQLite with options: no key of either driver is read. The second names the config and has no file.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, config, ConfigLoadError } from '@leyyo/core';
import { SqlHost } from '@leyyo/sql';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import { VectorSqlite } from '@leyyo/vector-sqlite';
import { testKit } from '@leyyo/test';

void VectorSqlite; // imported, never configured
const app = await testKit.app({ classes: [SqlHost], setup: () => void SqlSqlite.configure({ file: ':memory:' }) });
out('keys of the drivers read', config.report().filter((r) => r.key.startsWith('SQL_') || r.key.startsWith('VECTOR_')).length);
await app.stop();

const failed = await testKit.app({ classes: [SqlHost], setup: () => void SqlSqlite.configure(SQL_SQLITE_CONFIG) }).then(
  () => 'started',
  (e: BaseError) => {
    const load = e.$causes.find((c) => c instanceof ConfigLoadError);
    return { error: e.name, cause: load?.name, keys: load?.items.map((i) => ({ key: BaseError.cast(i).params['key'], problem: BaseError.cast(i).params['problem'] })) };
  },
);
out('the config named, its file missing', failed);
await testKit.reset();`,
      },
    ],
    nest: 'A `Joi` or `class-validator` schema of `ConfigModule.forRoot({ validationSchema })` covers the whole application: every key it lists is required whether the module that needs it runs or not, unless the application marks it optional by hand.',
  },
  {
    id: 'memory',
    level: 'beginner',
    label: 'Memory implementations for tests',
    summary:
      "Most areas have an implementation in the process, `{ProviderName}Memory`: `BrokerMemory`, `BucketMemory`, `CacheMemory`, `DocumentMemory`, `GraphdbMemory`, `LlmMemory`, `MqttMemory`, `PubsubMemory`, `QueueMemory`, `SearchMemory`, `TimeseriesMemory`, `VectorMemory`, `WidecolumnMemory`, and `LegacyFilesMemory` for the file transfers of legacy systems; SQL uses SQLite in memory (`file: ':memory:'`) instead. A memory implementation extends the base class of its area like every driver, so the code under test takes it through the same `@Inject...` and the same pool, and the shared suite of the area holds it to the same contract. It has no config class and reads no key: `.configure(...)` takes only options, and a config token is refused.",
    examples: [
      {
        id: 'data-sources-memory',
        title: 'A vector store in the process',
        intro: 'Options only; the token of a real driver is refused when the setup is built.',
        kind: 'run',
        logs: false,
        code: `import { testTool } from '@leyyo/core/testing';
import { VectorHost, VectorMemory, vectors } from '@leyyo/vector';
import { VECTOR_SQLITE_CONFIG } from '@leyyo/vector-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [VectorHost],
  setup: () => void VectorMemory.configure({}), // main.ts in production: VectorQdrant.configure(VECTOR_QDRANT_CONFIG)
});
const store = vectors.get();
await store.createCollection('bikes', { dimension: 2, metric: 'cosine' });
await store.upsert('bikes', [{ id: 'b-17', vector: [0.1, 0.9], metadata: {} }]);
out('the store', { class: store.constructor.name, tech: store.tech, count: await store.count('bikes') });
await app.stop();
out('a config token', await testTool.rejectionCodeOf(() => VectorMemory.named('docs').configure(VECTOR_SQLITE_CONFIG).attach()));
await testKit.reset();`,
      },
    ],
    nest: 'An in-memory database of the library when it has one (SQLite for TypeORM, `mongodb-memory-server`), or a mock of the repository written by the test; neither is held to the contract of the real one.',
  },
  {
    id: 'choosing',
    level: 'beginner',
    label: 'Choosing a driver',
    summary:
      'The contract makes a driver a line of `main.ts`: the repositories, the errors they catch, the health check and the metrics stay the same when SQLite in the tests becomes PostgreSQL in production, or Redis becomes Valkey. Which area fits a kind of data, and which driver fits a server, is a question of its own: the decision guide compares the areas, and each area page lists its drivers with what they can and cannot do.',
    examples: [
      {
        id: 'data-sources-choosing',
        title: 'The same repository, three environments',
        intro: 'Only the setup line changes; the key names follow the driver.',
        kind: 'code',
        source: 'the leyyo dsr rule; the setups of the area pages',
        result:
          'tests: no key · development: SQL_SQLITE_FILE · production: SQL_POSTGRES_HOST, SQL_POSTGRES_DATABASE, SQL_POSTGRES_USER, SQL_POSTGRES_PASSWORD, ...',
        code: `// test setup
SqlSqlite.configure({ file: ':memory:' });
// main.ts on a laptop
SqlSqlite.configure(SQL_SQLITE_CONFIG);
// main.ts in production
SqlPostgres.configure(SQL_POSTGRES_CONFIG);

// the repository, unchanged
@Injectable()
class BikeRepo {
  @InjectSql() accessor db!: SqlBase;
}`,
      },
    ],
    nest: 'Changing the database is a change of the TypeORM options and often of the entities and the error handling (`QueryFailedError` codes differ per driver).',
  },
  {
    id: 'native',
    level: 'expert',
    label: 'The library’s own options',
    summary:
      'What no environment variable carries (a TLS object, `pg`’s `application_name`, a busy `timeout` of `node:sqlite`) goes to the library through `.native(...)` on the setup, typed with the library’s own options type. It is optional, called once, and works with options and with a config alike. Where it sets something the options set too, the options win and a warning names the overridden fields; the values themselves are never logged. A connection given `.native(...)` is never shared by a driver built on it, since the library would see other options. Once open, the library’s client is the `native` property of the connection, for what leyyo does not offer.',
    examples: [
      {
        id: 'data-sources-native',
        title: 'A read-only flag in the wrong place',
        intro:
          '`readOnly` of `node:sqlite` is what `isReadOnly` of the options sets; the options win.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  // A developer machine; without it the start warns that the environment is not stated.
  config: { DEPLOY_ENV: 'development' },
  setup: () => void SqlSqlite.configure({ file: ':memory:' }).native({ readOnly: true, timeout: 2000 }),
});
const db = sqls.get(SqlSqlite);
await db.execute('CREATE TABLE bikes (id TEXT PRIMARY KEY)');
out('written', (await db.execute("INSERT INTO bikes VALUES ('b-17')")).affected);
out('the library’s client', db.native.constructor.name);
out('the warning', app.logs.filter((l) => l.level === 'warn').map((l) => ({ message: l.message, fields: l.fields })));
await app.stop();`,
      },
    ],
    nest: 'The extra options of TypeORM (`extra: { ... }`) go to the driver as they are; nothing tells when they and TypeORM’s own options set the same thing.',
  },
  {
    id: 'setup-errors',
    level: 'expert',
    principles: ['fail-fast'],
    label: 'Mistakes the setup refuses',
    summary:
      "A setup refuses what would make the connection other than the code says, each with a developer error that has a key, a hint and a fix, at the line that made it: a second `.configure(...)` or `.native(...)` (`leyyo.core.setup.repeated-option`: a second call would silently replace the first), a setup method after the setup is built (`leyyo.core.setup.attached`), a name attached twice, also `create()` beside `create('main')` (`leyyo.{area}.duplicate-name`), a setup without `.configure(...)` (`leyyo.{area}.missing-options`, at `.attach()` or at the start for one left unattached), the config of another driver (`leyyo.{area}.wrong-config`, at the start) and reading `native` before the connection is open (`leyyo.{area}.not-open`). The setup is created by the application only: an attach from another package or from a constructor the container runs is refused too.",
    examples: [
      {
        id: 'data-sources-setup-errors',
        title: 'Six mistakes, six keys',
        intro: 'The first four are refused on their line; the last two stop the start.',
        kind: 'run',
        logs: false,
        code: `import { testTool } from '@leyyo/core/testing';
import { SqlHost } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { VECTOR_SQLITE_CONFIG } from '@leyyo/vector-sqlite';
import { testKit } from '@leyyo/test';

const codes: Record<string, string | undefined> = {};
const app = await testKit.app({
  classes: [SqlHost],
  setup: async () => {
    const shop = SqlSqlite.create().configure({ file: ':memory:' });
    codes['a second .configure'] = await testTool.rejectionCodeOf(() => shop.configure({ file: 'shop.db' }));
    const db = shop.attach();
    codes['.native after .attach'] = await testTool.rejectionCodeOf(() => shop.native({ timeout: 2000 }));
    codes["create('main') beside create()"] = await testTool.rejectionCodeOf(() => SqlSqlite.create('main').configure({ file: ':memory:' }).attach());
    codes['native before the start'] = await testTool.rejectionCodeOf(() => db.native);
  },
});
await app.stop();
codes['no .configure'] = await testTool.rejectionCodeOf(testKit.app({ classes: [SqlHost], setup: () => void SqlSqlite.create('lost') }));
await testKit.reset();
codes['the config of another driver'] = await testTool.rejectionCodeOf(
  testKit.app({ classes: [SqlHost], config: { VECTOR_SQLITE_FILE: ':memory:' }, setup: () => void SqlSqlite.configure(VECTOR_SQLITE_CONFIG) }),
);
await testKit.reset();
out('refused', codes);`,
      },
    ],
    nest: 'A second `TypeOrmModule.forRoot` with the same name replaces the first without a word; a missing option is the driver’s own error when it connects.',
  },
  {
    id: 'errors',
    level: 'expert',
    principles: ['fail-fast'],
    label: 'Errors and limits of a connection',
    summary:
      'Every area has the same classes for what goes wrong with its server. Only a failure to reach it (refused, reset, unreachable, DNS, a closed connection) is `{Area}UnavailableError` (503), and only that one marks an optional connection down, so its calls fail at once until a probe in the background opens it again; a required connection is only logged as down, its calls keep reaching the library. Throttling and quotas of the server are `{Area}QuotaError` (429, a `TooManyRequestsError`), a call that took too long `{Area}TimeoutError` (504, a `GatewayTimeoutError`), a conflict between writes or transactions a conflict class (409, `SqlDeadlockError`, `SqlDuplicateError`); none of them takes a connection down, since a busy moment is not an outage. Every connect, pool acquire, call, stream and probe has a default time limit, a generous ceiling that only stops waiting for ever: on SQL 10 s to connect and to wait for a free connection, 5 minutes for a statement, 60 s for a stream nobody reads; each is a field of the options and the config (`{name}TimeoutMs`), and `0` turns it off where the library allows it.',
    examples: [
      {
        id: 'data-sources-errors',
        title: 'An optional database whose folder does not exist',
        intro:
          'The application starts without it; its statements fail at once with the unavailable error.',
        kind: 'run',
        logs: false,
        code: `import { GatewayTimeoutError, ServiceUnavailableError, TooManyRequestsError, connections } from '@leyyo/core';
import { SQL_TIMEOUT_DEFAULTS, SqlHost, SqlQuotaError, SqlTimeoutError, SqlUnavailableError, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  setup: () => void SqlSqlite.named('archive').configure({ file: './no-such-folder/archive.db' }).optional(),
});
const state = connections.find('sql', 'archive');
out('the connection', { isRequired: state?.isRequired, isUp: state?.isUp });
const failed = await sqls.get('archive').execute('SELECT 1').catch((e: SqlUnavailableError) => ({ error: e.name, status: e.params['$status'] }));
out('a statement', failed);
out('the classes', {
  unavailable: SqlUnavailableError.prototype instanceof ServiceUnavailableError,
  quota: SqlQuotaError.prototype instanceof TooManyRequestsError,
  timeout: SqlTimeoutError.prototype instanceof GatewayTimeoutError,
});
out('the default limits of SQL, ms', SQL_TIMEOUT_DEFAULTS);
await app.stop();`,
      },
    ],
    nest: 'Each driver throws its own errors (`QueryFailedError` with a code, `MongoServerSelectionError`, `ECONNREFUSED`); an application maps them to statuses and decides what "down" means in a Terminus health indicator of its own.',
  },
  {
    id: 'run-time',
    level: 'expert',
    label: 'Settings while the service runs',
    summary:
      'The fields of a driver’s config that say which server and which data (host, database, file, bucket, user, password) are `@Sealed()`: they never change while the service runs. The fields that tune a connection (pool sizes, time limits, retries, batch sizes) are not sealed, so they may one day change in place. Today they do not: a driver’s config has no path, so the core never changes it while running, and `config.onChange(...)` on it is refused. A driver reads its settings when the connection opens, and a new pool size or time limit applies at the next start.',
    examples: [
      {
        id: 'data-sources-run-time',
        title: 'What is sealed in the config of SQLite',
        intro: 'The file and the read-only flag are; the two time limits are not.',
        kind: 'run',
        logs: false,
        code: `import { config, registry, Sealed } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { SqlSqliteConfig } from '@leyyo/sql-sqlite';

const fields = ['file', 'isReadOnly', 'acquireTimeoutMs', 'streamIdleTimeoutMs'] as const;
out('sealed', Object.fromEntries(fields.map((f) => [f, registry.has(SqlSqliteConfig, registry.get(Sealed), f)])));
out('listening to it while running', await testTool.rejectionCodeOf(() => config.onChange(SqlSqliteConfig)));`,
      },
    ],
    nest: 'A `ConfigService` value is read once; changing a pool size means a restart, and nothing marks which keys may never change.',
  },
  {
    id: 'built-on',
    level: 'guru',
    label: 'Drivers built on another driver',
    summary:
      'A driver that runs on the driver of another area (`vector-postgres`, `search-postgres`, `timeseries-postgres` and `queue-pgboss` on `sql-postgres`; `vector-sqlite` on `sql-sqlite`; the MongoDB and Couchbase drivers of vector, search and timeseries on those of document; their Redis drivers on `cache-redis`, `queue-bullmq` on `cache-ioredis`) keeps the names of its own package (`VectorSqlite`, `VECTOR_SQLITE_*`, `VECTOR_SQLITE_CONFIG`). Its config class extends the other driver’s config class under its own FQN and prefix, with `fallback` set to the other prefix: `VECTOR_SQLITE_FILE` wins, and without it `SQL_SQLITE_FILE` is read, so one set of keys serves both. A secret never falls back (`VECTOR_POSTGRES_PASSWORD` is set on its own), and the fork of a named instance has no fallback. Its options interface extends the other driver’s options. A driver that only speaks another server’s protocol (CockroachDB and YugabyteDB over `pg`, TiDB over `mysql2`) is not built on it: its config is its own, with no fallback and none of the other library’s aliases.',
    examples: [
      {
        id: 'data-sources-built-on',
        title: 'A vector store that reads the file of the SQL connection',
        intro:
          'Only `SQL_SQLITE_FILE` is set; the report says the vector store read it through the fallback.',
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { VectorHost, vectors } from '@leyyo/vector';
import { VECTOR_SQLITE_CONFIG, VectorSqlite } from '@leyyo/vector-sqlite';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [VectorHost],
  config: { SQL_SQLITE_FILE: ':memory:', VECTOR_SQLITE_TIMEOUT_MS: 2000 },
  setup: () => void VectorSqlite.configure(VECTOR_SQLITE_CONFIG),
});
out(
  'where its keys came from',
  config.report().filter((r) => r.section === VECTOR_SQLITE_CONFIG && r.status !== 'default').map((r) => ({ key: r.key, alias: r.alias, source: r.source })),
);
out('the store', { class: vectors.get().constructor.name, isConnected: vectors.get().isConnected });
await app.stop();`,
      },
    ],
    nest: 'Each module reads its own keys; two modules on the same database repeat them, or the application passes one `ConfigService` value to both factories by hand.',
  },
  {
    id: 'sharing',
    level: 'guru',
    label: 'One connection when the parameters are equal',
    summary:
      'When the application has also attached the root driver with the same connection parameters, a driver built on it uses that connection instead of opening its own. The parameters are the fields of the root driver’s options, the password included; the dependent driver’s own fields (`schema`) do not count. They are compared deeply at the start, after the config is read, and never logged. A connection with `.native(...)` on either side is never shared. The shared connection stays the root’s: its lifecycle opens and closes it, its health check and metrics measure it, and the start logs once which instance shares which. Parameters equal to those of two root connections stop the start with `leyyo.{area}.ambiguous-share`, naming them. The virtual layers (`@leyyo/sql-knex`, `@leyyo/sql-kysely`) share the same way; `vector-sqlite` never shares, because its connection must allow extensions.',
    examples: [
      {
        id: 'data-sources-sharing',
        title: 'knex on the connection of the application, then on two',
        intro:
          'One attached SQLite connection with the same options is shared; with two the start stops.',
        kind: 'run',
        logs: false,
        code: `import { testTool } from '@leyyo/core/testing';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlKnex, SqlKnexHost, knexes } from '@leyyo/sql-knex';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

const options = { file: ':memory:', isReadOnly: false };
const app = await testKit.app({
  classes: [SqlHost, SqlKnexHost],
  setup: () => {
    SqlSqlite.configure(options);
    SqlKnex.configure('sqlite', options);
  },
});
const knex = knexes.get();
out('shared', { isOwned: knex.isOwned, sameConnection: knex.database === sqls.get(), connections: sqls.list().length });
out('the start said', app.logs.filter((l) => l.message.includes('shares')).map((l) => ({ message: l.message, fields: l.fields })));
await app.stop();

const twice = await testTool.rejectionCodeOf(
  testKit.app({
    classes: [SqlHost, SqlKnexHost],
    setup: () => {
      SqlSqlite.named('one').configure(options);
      SqlSqlite.named('two').configure(options);
      SqlKnex.configure('sqlite', options);
    },
  }),
);
out('two with the same parameters', twice);
await testKit.reset();`,
      },
      {
        id: 'data-sources-sharing-postgres',
        title: 'A PostgreSQL vector store beside the SQL connection',
        intro: 'The schema is the store’s own field; another database is another connection.',
        kind: 'code',
        source: 'vector-mono/workspaces/postgres/test/postgres.test.ts (vector-t160, vector-t161)',
        result:
          'shared.database === root · schema.database === root · other: its own connection · two roots: leyyo.vector.ambiguous-share',
        code: `const root = SqlPostgres.named('app').configure(SERVER).attach();
const shared = VectorPostgres.named('shared').configure(SERVER).attach();
const schema = VectorPostgres.named('schema').configure({ ...SERVER, schema: 'vectors' }).attach();
const other = VectorPostgres.named('other').configure({ ...SERVER, database: 'y' }).attach();
// at the start: shared and schema run on root's pool; other opens its own

SqlPostgres.named('one').configure(SERVER);
SqlPostgres.named('two').configure(SERVER);
VectorPostgres.configure(SERVER); // the start stops: leyyo.vector.ambiguous-share`,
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
