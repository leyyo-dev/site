/**
 * The migrations page (`/migrate/`), in four parts: migrations in code, the history, SQL
 * files and their statements; files that changed after they ran, seeds of an environment, one pod
 * at a time (locks and leases), how a run is started, the areas and their stores; an area of your
 * own. The examples run the SQL area (`@leyyo/sql-migrate`) on SQLite in memory and the engine of
 * `@leyyo/migrate` itself (nothing to install). Each example's code is run as it is by
 * `npm run examples:generate migrate` (`commands/examples.cjs`); its outputs go into
 * `migrate.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, one scenario each; the stop of the test
 * kit is a hidden line.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const MIGRATE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-5'],
    level: 'build',
    label: 'Migrations, once each, in order',
    summary:
      'A migration is a versioned change of a data source: a table, a column, an index, a collection, a constraint. Every data source area of Leyyo runs them the same way, in Flyway’s model: forward only, each step once, in the order of its version, recorded in a history on the data source itself. A step is a file in the application’s assets (`migrations/{tech}/{connection}/V001__name.sql`) or code (`migrations.define({ connection, version, name, up })`); both run in one order. A second run finds every step applied and does nothing (a step in code has no checksum in the history), so the same command runs at every deploy. A mistake is fixed with a new step, never by editing one that ran.',
    examples: [
      {
        id: 'migrate-connect',
        title: 'Two steps, at two deploys',
        intro:
          'The SQL area on SQLite in memory; `sqlMigrate.migrate()` is what `leyyo run sql.migrate` runs at each deploy.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { migrations, sqlMigrate } from '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});

migrations.define({
  connection: 'main',
  version: 1,
  name: 'bikes',
  up: async (db) => {
    await db.execute('CREATE TABLE bikes (id TEXT PRIMARY KEY, model TEXT NOT NULL)');
  },
});
migrations.define({
  connection: 'main',
  version: 2,
  name: 'bikes-hourly-eur',
  up: async (db) => {
    await db.execute('ALTER TABLE bikes ADD COLUMN hourly_eur INTEGER NOT NULL DEFAULT 0');
  },
});

const [first] = await sqlMigrate.migrate();
out('applied', first!.applied.map((step) => \`V\${step.version} \${step.name}\`));

const [next] = await sqlMigrate.migrate(); // the next deploy
out('applied next time', next!.applied);

const { rows } = await sqls.get().execute('SELECT kind, version, name, checksum FROM leyyo_migrations ORDER BY version');
out('history', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'Migrations of the ORM (`typeorm migration:run`, Prisma Migrate) or a tool of its own, each with its own history table and its own commands per data source.',
  },
  {
    id: 'files',
    level: 'build',
    label: 'SQL files, and the statements in them',
    summary:
      'A SQL area keeps its steps as files in the database’s own dialect, by the connection’s type and name, so a project with PostgreSQL and MySQL keeps them apart: `src/assets/migrations/postgres/main/V001__create_orders.sql`. The version and the name come from the file name; a file of another form is a developer error. A file may hold several statements: it is cut at the `;` that ends each, outside quotes, comments, PostgreSQL’s dollar quotes and `BEGIN ... END` blocks, with the batch separators of SQL Server (`GO`) and Oracle (`/`). The history keeps the SHA-256 of each file, so a changed file is caught.',
    examples: [
      {
        id: 'migrate-files',
        title: 'A PostgreSQL file with a function',
        intro:
          'The splitter of `@leyyo/migrate` cuts it at the `;` that end statements, not those in a string, a comment or a function body.',
        kind: 'run',
        logs: false,
        code: `import { sqlSplitter } from '@leyyo/migrate';

const file = \`CREATE TABLE rentals (id TEXT PRIMARY KEY, note TEXT DEFAULT 'a; b');
CREATE FUNCTION touch() RETURNS trigger AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;
/* done; */ CREATE INDEX ix_rentals_note ON rentals (note);\`;

const statements = sqlSplitter.split(file, 'postgres');
out('statements', statements);`,
      },
      {
        id: 'migrate-files-mssql',
        title: 'A SQL Server batch',
        intro: 'Cut at `GO`.',
        kind: 'run',
        logs: false,
        code: `import { sqlSplitter } from '@leyyo/migrate';

const file = \`CREATE TABLE shops (id INT PRIMARY KEY)
GO
CREATE VIEW open_shops AS SELECT id FROM shops
GO\`;

const statements = sqlSplitter.split(file, 'mssql');
out('statements', statements);`,
      },
    ],
    nest: 'A SQL file run by a tool that splits at every `;`, inside a string or a function body too.',
  },
  {
    id: 'checksums',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'A file that changed after it ran',
    summary:
      'A step that ran is never run again, so editing it changes nothing on the databases where it ran, and something else on a new one: the environments drift apart silently. So a file whose SHA-256 differs from the one in the history stops the run with a `DeveloperError` before any step runs (`leyyo.migrate.changed-checksum`, line ends read as `\\n`, so a checkout on Windows is the same file). A step in the history whose file is gone is a warning. The engine of `@leyyo/migrate` does this for every area; the example gives it a file step as the SQL area reads one.',
    examples: [
      {
        id: 'migrate-checksums',
        title: 'V001 edited after it ran',
        intro: 'Someone adds a column to the file instead of writing V002.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { migrateEngine, stepFiles } from '@leyyo/migrate';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { sqlArea } from '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});

/** V001__shops.sql, as the SQL area reads it: its text and its checksum. */
function shopsFile(text: string) {
  return {
    kind: 'migration' as const,
    connection: 'main',
    version: 1,
    name: 'shops',
    origin: 'migrations/sqlite/main/V001__shops.sql',
    text,
    checksum: stepFiles.checksum(text),
  };
}

await migrateEngine.run(sqlArea.target(sqls.get()), 'migration', [shopsFile('CREATE TABLE shops (id TEXT PRIMARY KEY);\\n')]);

const edited = shopsFile('CREATE TABLE shops (id TEXT PRIMARY KEY, city TEXT);\\n');
try {
  await migrateEngine.run(sqlArea.target(sqls.get()), 'migration', [edited]);
} catch (e) {
  if (e instanceof DeveloperError) {
    out('error', e.message);
  }
}
await app.stop(); // hide`,
      },
      {
        id: 'migrate-checksums-crlf',
        title: 'The same file, checked out on Windows',
        intro: 'Its line ends are read as `\\n`: the same checksum, nothing to apply.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { migrateEngine, stepFiles } from '@leyyo/migrate';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { sqlArea } from '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});

/** V001__shops.sql, as the SQL area reads it: its text and its checksum. */
function shopsFile(text: string) {
  return {
    kind: 'migration' as const,
    connection: 'main',
    version: 1,
    name: 'shops',
    origin: 'migrations/sqlite/main/V001__shops.sql',
    text,
    checksum: stepFiles.checksum(text),
  };
}

await migrateEngine.run(sqlArea.target(sqls.get()), 'migration', [shopsFile('CREATE TABLE shops (id TEXT PRIMARY KEY);\\n')]);

const windows = shopsFile('CREATE TABLE shops (id TEXT PRIMARY KEY);\\r\\n');
const report = await migrateEngine.run(sqlArea.target(sqls.get()), 'migration', [windows]);
out('applied', report.applied);
await app.stop(); // hide`,
      },
    ],
    nest: 'Flyway and Prisma Migrate keep a checksum; TypeORM’s migrations keep none, so an edited migration goes unnoticed there.',
  },
  {
    id: 'seeds',
    level: 'scale',
    label: 'Seeds: the starting data of an environment',
    summary:
      'A seed is data an environment starts with: the demo shops of development, the test riders of a staging, the reference rows of production. Seeds are steps too, kept apart from migrations (their own versions, `S001__name`, their own rows in the history, of the kind `seed`), and each says the environments it belongs to; a run takes those of `DEPLOY_ENV`. They run after the migrations of the same connection, at the start (`*_SEED_ON_START`) or as a task (`leyyo run sql.seed`).',
    examples: [
      {
        id: 'migrate-seeds',
        title: 'Demo shops in development only',
        intro: '`DEPLOY_ENV` is `development` here; the production seed is left out.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { migrations, seeds, sqlMigrate } from '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [SqlHost],
  config: { DEPLOY_ENV: 'development' },
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
  },
});

migrations.define({
  connection: 'main',
  version: 3,
  name: 'shops',
  up: async (db) => {
    await db.execute('CREATE TABLE shops (id TEXT PRIMARY KEY, name TEXT)');
  },
});
seeds.define({
  connection: 'main',
  environments: ['development', 'test'],
  version: 1,
  name: 'demo-shops',
  run: async (db) => {
    await db.execute("INSERT INTO shops VALUES ('s-1', 'Demo Kadikoy'), ('s-2', 'Demo Moda')");
  },
});
seeds.define({
  connection: 'main',
  environments: ['production'],
  version: 2,
  name: 'flagship',
  run: async (db) => {
    await db.execute("INSERT INTO shops VALUES ('s-100', 'Velo Flagship')");
  },
});

await sqlMigrate.migrate();
const [report] = await sqlMigrate.seed();
out('seeded', report!.applied.map((step) => \`S\${step.version} \${step.name}\`));

const { rows } = await sqls.get().execute('SELECT name FROM shops ORDER BY id');
out('shops', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'Seeds of the ORM or a script per environment, run by hand.',
  },
  {
    id: 'one-pod',
    principles: ['single-source'],
    level: 'scale',
    label: 'One pod at a time: locks and leases',
    summary:
      'Ten pods of a new version start together, and each would run the migrations. So a run holds a lock of its data source: the database’s own where it has one (`pg_advisory_xact_lock` on PostgreSQL, `sp_getapplock`, `GET_LOCK`, the file lock of SQLite), else a lease kept in the data source with its conditional write (a lease document, a cell written with `putIf`, a record written with `setRecordIf`). One pod applies the steps; the others wait, up to 5 minutes (`MigrateLockTimeoutError`), then find them applied. A lease is renewed a third of its time before it ends (60 s by default) and is taken over once its holder’s time is up, so a pod that died does not block the next deploy; a pod that could not renew in time stops before its next step (`MigrateLeaseLostError`).',
    examples: [
      {
        id: 'migrate-one-pod',
        title: 'Three pods and one lease',
        intro:
          '`migrateLease.hold` over a lease store in memory, as an area without a lock of its own uses it.',
        kind: 'run',
        logs: false,
        code: `import { migrateLease, type LeaseStore } from '@leyyo/migrate';

/** A lease kept in memory; a real store writes it with its conditional write. */
let holder: { owner: string; until: number } | undefined;
const leases: LeaseStore = {
  take: async (owner, until) => {
    if (holder !== undefined && holder.until > Date.now()) return false;
    holder = { owner, until };
    return true;
  },
  renew: async (owner, until) => {
    if (holder?.owner !== owner) return false;
    holder = { owner, until };
    return true;
  },
  release: async (owner) => {
    if (holder?.owner === owner) holder = undefined;
  },
};
const alive = setInterval(() => undefined, 1000); // hide

async function startPod(name: string): Promise<void> {
  await migrateLease.hold(
    leases,
    async () => {
      out('running', name);
      await new Promise((resolve) => setTimeout(resolve, 30)); // the steps
    },
    { connection: 'main', waitMs: 2000 },
  );
}

await Promise.all([startPod('pod-a'), startPod('pod-b'), startPod('pod-c')]);
clearInterval(alive); // hide`,
      },
      {
        id: 'migrate-one-pod-timeout',
        title: 'Waiting longer than allowed',
        intro: 'Another pod holds the lease for a minute; this one waits 100 ms.',
        kind: 'run',
        logs: false,
        code: `import { MigrateLockTimeoutError, migrateLease, type LeaseStore } from '@leyyo/migrate';

/** A lease kept in memory; a real store writes it with its conditional write. */
let holder: { owner: string; until: number } | undefined;
const leases: LeaseStore = {
  take: async (owner, until) => {
    if (holder !== undefined && holder.until > Date.now()) return false;
    holder = { owner, until };
    return true;
  },
  renew: async (owner, until) => {
    if (holder?.owner !== owner) return false;
    holder = { owner, until };
    return true;
  },
  release: async (owner) => {
    if (holder?.owner === owner) holder = undefined;
  },
};
const alive = setInterval(() => undefined, 1000); // hide
holder = { owner: 'pod-x', until: Date.now() + 60_000 };

try {
  await migrateLease.hold(leases, async () => undefined, { connection: 'main', waitMs: 100 });
} catch (e) {
  if (e instanceof MigrateLockTimeoutError) {
    out('error', e.message);
  }
}
clearInterval(alive); // hide`,
      },
    ],
    nest: 'Prisma Migrate and knex take a lock; TypeORM’s `migrationsRun` takes none, so pods that start together run its migrations twice.',
  },
  {
    id: 'running',
    principles: ['12f-12'],
    level: 'scale',
    label: 'How a run is started',
    summary:
      'Migrations run as a task of the application, `leyyo run sql.migrate` (`leyyo migrate sql`), in a job of the deploy before the new pods take traffic, or at the start of every pod (`SQL_MIGRATE_ON_START`, `leyyo start --migrate`), where the lock keeps them one at a time. `--postgres reports` picks connections, repeated (`main` without a name); without arguments every attached connection with steps runs. Seeds run the same way (`leyyo run sql.seed`, `SQL_SEED_ON_START`), after every other bootstrap hook. A data source that has no conditional write (Meilisearch, Typesense, Algolia, Azure AI Search, Manticore, Pinecone, Qdrant, Druid, Pinot, ...) cannot keep two pods apart, so its migrations run only from a task, one process, and are refused at the start.',
    examples: [
      {
        id: 'migrate-running',
        title: 'A deploy job, and a start that migrates',
        intro: 'The commands and the keys, per area.',
        kind: 'code',
        code: `# a job of the deploy, before the new pods take traffic, with the environment of the pods
DEPLOY_ENV=staging
leyyo run sql.migrate                      # every attached SQL connection with steps
leyyo run sql.migrate -- --postgres reports  # only the PostgreSQL connection "reports"
leyyo run document.migrate
leyyo run search.migrate                   # the only way on Meilisearch, Typesense, ...
leyyo run sql.seed                         # the seeds of staging

# or at the start of every pod (the lock keeps them one at a time)
DEPLOY_ENV=staging
SQL_MIGRATE_ON_START=true
SQL_SEED_ON_START=true
DOCUMENT_MIGRATE_ON_START=true`,
      },
    ],
    nest: 'A script in the Dockerfile or the deploy, one per data source, kept by hand.',
  },
  {
    id: 'areas',
    level: 'scale',
    label: 'Every data source, one engine',
    summary:
      'Each data source area has its migrate package on the one engine of `@leyyo/migrate`: SQL (and the NewSQL databases, in its pool) with `.sql` files and code, document stores, wide-column databases (`.cql` files on Cassandra), graph databases (files in each database’s language), columnar databases (`.sql` files), search engines, vector stores and time series databases with code. What is the same everywhere: the order by version, the history on the data source, the checksums, the selection of connections, the tasks, the start keys and the errors. What each area adds: how it lists its connections, how it locks one and keeps its history there, and how a step runs (in a transaction where the store has one).',
    examples: [
      {
        id: 'migrate-areas',
        title: 'A step in four areas',
        intro: 'The same shape; each `up` gets the connection of its area.',
        kind: 'code',
        code: `import { migrations } from '@leyyo/sql-migrate';
import { documentMigrations } from '@leyyo/document-migrate';
import { searchMigrations } from '@leyyo/search-migrate';
import { vectorMigrations } from '@leyyo/vector-migrate';

migrations.define({ connection: 'main', version: 3, name: 'orders-total', up: (db) => db.execute('ALTER TABLE orders ADD COLUMN total NUMERIC') });
documentMigrations.define({ connection: 'main', version: 2, name: 'bikes-frame-unique', up: (db) => db.collection('bikes').ensureIndex({ name: 'ux_bikes_frame', fields: ['frame'], unique: true }) });
searchMigrations.define({ connection: 'catalog', version: 2, name: 'bikes-v2', up: (engine) => engine.ensureIndex('bikes_v2', { fields: { model: 'text', tags: { type: 'keyword', isArray: true } } }) });
vectorMigrations.define({ connection: 'docs', version: 2, name: 'large-model', up: (store) => store.createCollection('articles_v2', { dimension: 3072 }) });`,
      },
    ],
    nest: 'One migration tool per data source, when there is one at all.',
  },
  {
    id: 'own-area',
    principles: ['solid-o', 'dry'],
    level: 'extend',
    label: 'An area of your own',
    summary:
      'A data source of another kind gets its migrations by giving the engine what is its own: `createStepBooks(area)` for its books of migrations and seeds, a `MigrateArea` that lists its connections and makes a target for one, and a `MigrateTarget` that holds the lock while the engine works (its own, or `migrateLease.hold` over a `LeaseStore` written with the store’s conditional write), reads the history and applies a step. `migrateRunner.defineTasks(area)` makes its `leyyo run <area>.migrate` and `.seed`, and `migrateHooks.seedHook(...)` runs its seeds after the other bootstrap hooks. The order, the checksums, the selection, the errors and the reports come from the engine.',
    examples: [
      {
        id: 'migrate-own-area',
        title: 'The shape of an area',
        intro: 'What `@leyyo/document-migrate` writes, in short.',
        kind: 'code',
        code: `import { createStepBooks, migrateLease, migrateRunner, type MigrateArea, type MigrateTarget } from '@leyyo/migrate';

const books = createStepBooks<AcmeStore>('acme');
export const acmeMigrations = books.migrations;
export const acmeSeeds = books.seeds;

class AcmeMigrateTarget implements MigrateTarget<AcmeStore> {
  constructor(private readonly _store: AcmeStore) {}
  async hold<T>(work: (session) => Promise<T>): Promise<T> {
    return migrateLease.hold(acmeLeaseStore(this._store), () => work({
      applied: () => readHistory(this._store), // rows of kind, version, name, checksum
      apply: async (step) => { await step.run?.(this._store); return writeHistory(this._store, step); },
    }), { connection: this._store.name });
  }
}

export const acmeArea: MigrateArea<AcmeStore, AcmeStore> = {
  area: 'acme',
  migrations: acmeMigrations,
  seeds: acmeSeeds,
  connections: () => acmes.list(),
  target: (store) => new AcmeMigrateTarget(store),
};
migrateRunner.defineTasks(acmeArea); // leyyo run acme.migrate, acme.seed`,
      },
    ],
    nest: 'A migration tool written for each data source.',
  },
];

/** The areas and how each keeps one pod at a time. */
export const MIGRATE_AREAS: readonly { area: string; pkg: string; steps: string; lock: string }[] =
  [
    {
      area: 'sql',
      pkg: '@leyyo/sql-migrate',
      steps: '`.sql` files and code',
      lock: 'the database’s own lock; a lease row on Spanner',
    },
    { area: 'document', pkg: '@leyyo/document-migrate', steps: 'code', lock: 'a lease document' },
    {
      area: 'widecolumn',
      pkg: '@leyyo/widecolumn-migrate',
      steps: 'code; `.cql` files on Cassandra',
      lock: 'a lease cell (`putIf`)',
    },
    {
      area: 'graphdb',
      pkg: '@leyyo/graphdb-migrate',
      steps: 'code; files in each database’s language',
      lock: 'a lease record (`setRecordIf`)',
    },
    {
      area: 'columnar',
      pkg: '@leyyo/columnar-migrate',
      steps: '`.sql` files and code',
      lock: 'a lease record; none on Druid and Pinot',
    },
    {
      area: 'search',
      pkg: '@leyyo/search-migrate',
      steps: 'code',
      lock: 'a lease record; a task where the engine has none',
    },
    {
      area: 'vector',
      pkg: '@leyyo/vector-migrate',
      steps: 'code',
      lock: 'a lease marker; a task where the store has none',
    },
    {
      area: 'timeseries',
      pkg: '@leyyo/timeseries-migrate',
      steps: 'code',
      lock: 'a lease record; a task on plain records',
    },
  ];
