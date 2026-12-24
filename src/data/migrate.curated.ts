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
      'A migration is a versioned change of a data source: a table, a column, an index, a collection, a constraint. Every data source area of Leyyo runs them the same way, in Flyway’s model: forward only, each step once, in the order of its version, recorded in a history on the data source itself. A step is a file in the application’s assets (`migrations/{tech}/{connection}/V001__name.sql`) or code (`migrations.define({ connection, version, name, up })`); both run in one order. A second run finds every step applied and does nothing (a step in code has no checksum in the history), so the same command runs at every deploy. A mistake is fixed with a new step, never by editing one that ran. Why forward only, with no down steps: a down step is code that runs only on the worst day, is rarely tested, and cannot give back the data an up step dropped; a new step that fixes the mistake is tested like every other.',
    examples: [
      {
        id: 'migrate-connect',
        title: 'A price column, added at Tuesday’s deploy',
        intro:
          'The bikes table needed an hourly price. The developer wrote it as a second step instead of editing the first, and the deploy job ran the migrations as it does every time. The next deploy found both applied and did nothing, so the same command runs at every deploy. SQLite in memory stands for the service’s database; `sqlMigrate.migrate()` is what `leyyo run sql.migrate` runs.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { migrations, sqlMigrate } from '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
function main(): void {
  SqlSqlite.create().configure({ file: ':memory:' });
}
const app = await testKit.app({ classes: [SqlHost], setup: main }); // hide

// src/migrations/fleet.ts: steps in code; a file V001__bikes.sql would do the same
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
  version: 2, // a new step, never an edit of V1
  name: 'bikes-hourly-eur',
  up: async (db) => {
    await db.execute('ALTER TABLE bikes ADD COLUMN hourly_eur INTEGER NOT NULL DEFAULT 0');
  },
});

// commands/deploy.ts: Tuesday's deploy, then Wednesday's
const [tuesday] = await sqlMigrate.migrate();
out('applied', tuesday!.applied.map((step) => \`V\${step.version} \${step.name}\`));
const [wednesday] = await sqlMigrate.migrate();
out('applied next time', wednesday!.applied);

const { rows } = await sqls.get().execute('SELECT kind, version, name, checksum FROM leyyo_migrations ORDER BY version');
out('history', rows); // a step in code has no checksum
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
      "A SQL area keeps its steps as files in the database’s own dialect, by the connection’s type and name, so a project with PostgreSQL and MySQL keeps them apart: `src/assets/migrations/postgres/main/V001__create_orders.sql`. The version and the name come from the file name; a file of another form is a developer error. A file may hold several statements: it is cut at the `;` that ends each, outside quotes, comments, PostgreSQL’s dollar quotes and `BEGIN ... END` blocks, with the batch separators of SQL Server (`GO`) and Oracle (`/`). The history keeps the SHA-256 of each file, so a changed file is caught. `stepFiles` reads the file steps through a `StepSource`; the default, `assetStepSource`, reads the application’s assets through the asset source of `@leyyo/core` (`packageAssets.source` at `packageAssets.appDir`): on Node.js the files on the disk, and on a runtime without a file system (an edge runtime) the bundled files of `packageAssets.useSource(new BundledAssetSource(files))`, under the keys `app/migrations/{tech}/{connection}/V001__name.{ext}` and `app/seeds/{tech}/{connection}/{environment}/S001__name.{ext}`, with nothing else to set. Files of another extension and sub-folders are skipped. An application with its steps elsewhere (a manifest generated at build time, a key-value store) gives a source of its own before the tasks run, `stepFiles.useSource({ name, list(folder), read(folder, name) })`, a folder given as its parts below the assets (`['migrations', 'postgres', 'main']`), never as a path; `stepFiles.source` is the source in use, and `stepFiles.useSource(assetStepSource)` sets the default again. A source must give the same text for the same file wherever it runs, since the checksum is taken from it. SQL Server’s batches are cut at `GO` on a line of its own (`CREATE TABLE shops (...)`, `GO`, `CREATE VIEW open_shops ...`, `GO` are two statements), Oracle’s at `/`. Why the engine cuts the file itself: most drivers run one statement per call, and a naive split at every `;` breaks the first trigger or function you write.",
    examples: [
      {
        id: 'migrate-files',
        title: 'A trigger that touches updated_at, in a migration file',
        intro:
          'A PostgreSQL step adds the rentals table, a trigger function and an index. An older tool split it at every `;` and broke the function in half; here it is cut only at the `;` that ends a statement, not one in a string, a comment or the function body.',
        kind: 'run',
        logs: false,
        code: `import { sqlSplitter } from '@leyyo/migrate';

// src/assets/migrations/postgres/main/V004__rentals.sql
const file = \`CREATE TABLE rentals (id TEXT PRIMARY KEY, note TEXT DEFAULT 'a; b');
CREATE FUNCTION touch() RETURNS trigger AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;
/* done; */ CREATE INDEX ix_rentals_note ON rentals (note);\`;

// what the engine sends to the database, one statement at a time
const statements = sqlSplitter.split(file, 'postgres');
out('statements', statements);`,
      },
      {
        id: 'migrate-step-source',
        title: 'Steps from a manifest built with the bundle',
        intro:
          'The rentals edge function has no file system: its build writes the migration files into a manifest that ships in the bundle. A step source of two functions reads them from there; the versions, names and checksums are the ones the same files give on the disk.',
        source:
          'migrate-mono workspaces/base/README.md "Where the steps come from"; use case migrate-u20',
        kind: 'run',
        logs: false,
        code: `import { assetStepSource, stepFiles, type StepSource } from '@leyyo/migrate';

// written by the build next to the bundle: the files below the assets, by their path
const manifest: Record<string, string> = {
  'migrations/postgres/main/V001__create_rentals.sql': 'CREATE TABLE rentals (id TEXT PRIMARY KEY);',
  'migrations/postgres/main/V002__add_note.sql': 'ALTER TABLE rentals ADD COLUMN note TEXT;',
};

// src/main.ts: before the tasks run
const manifestSource: StepSource = {
  name: 'manifest',
  // the names in a folder, given as its parts; undefined when there is no such folder
  list: (folder) => {
    const prefix = \`\${folder.join('/')}/\`;
    const names = Object.keys(manifest).filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
    return names.length === 0 ? undefined : names;
  },
  // a file: where it comes from and its text, as it is
  read: (folder, name) => {
    const key = \`\${folder.join('/')}/\${name}\`;
    const text = manifest[key];
    return text === undefined ? undefined : { origin: \`manifest:\${key}\`, text };
  },
};
stepFiles.useSource(manifestSource);
out('stepFiles.source.name', stepFiles.source.name);

// what the SQL area reads for its connection main
const steps = stepFiles.read('migration', 'main', ['postgres', 'main'], 'sql');
out('steps', steps.map((step) => ({ version: step.version, name: step.name, origin: step.origin, checksum: step.checksum })));

stepFiles.useSource(assetStepSource); // the default again: the assets, on the disk or bundled`,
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
      'A step that ran is never run again, so editing it changes nothing on the databases where it ran, and something else on a new one: the environments drift apart silently. So a file whose SHA-256 differs from the one in the history stops the run with a `DeveloperError` before any step runs (`leyyo.migrate.changed-checksum`, SHA-256 of the text as read, a byte order mark included, line ends read as `\\n`, so a checkout on Windows is the same file, and a step read from the disk or from a bundle keeps its checksum). A step in the history whose file is gone is a warning. The engine of `@leyyo/migrate` does this for every area; the example gives it a file step as the SQL area reads one. Why a checksum: the history says a step ran, not what it was; without the checksum the edit above would be invisible. Prisma Migrate keeps one too (in `_prisma_migrations`), Flyway as well; knex and TypeORM keep none, so an edited migration goes unnoticed there.',
    examples: [
      {
        id: 'migrate-checksums',
        title: 'Someone edited V001 instead of writing V002',
        intro:
          'A developer needed a city on the shops and added it to V001, which had run in production weeks ago. Their laptop got the column, production would never have: the deploy stopped before any step ran, naming the file. The same file checked out on Windows, with `\\r\\n` line ends, is not a change. The engine of `@leyyo/migrate` is given the file as the SQL area reads it from the assets.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { migrateEngine, stepFiles } from '@leyyo/migrate';
import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { sqlArea } from '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [SqlHost], setup: () => { SqlSqlite.create().configure({ file: ':memory:' }); } }); // hide
// src/assets/migrations/sqlite/main/V001__shops.sql, as the SQL area reads it
function shopsFile(text: string) {
  return {
    kind: 'migration' as const,
    connection: 'main',
    version: 1,
    name: 'shops',
    origin: 'migrations/sqlite/main/V001__shops.sql',
    text,
    checksum: stepFiles.checksum(text), // SHA-256, line ends read as \\n
  };
}

// commands/deploy.ts
const run = (text: string) => migrateEngine.run(sqlArea.target(sqls.get()), 'migration', [shopsFile(text)]);
await run('CREATE TABLE shops (id TEXT PRIMARY KEY);\\n'); // weeks ago

const windows = await run('CREATE TABLE shops (id TEXT PRIMARY KEY);\\r\\n'); // a checkout on Windows
out('applied', windows.applied);

try {
  await run('CREATE TABLE shops (id TEXT PRIMARY KEY, city TEXT);\\n'); // the edit
} catch (e) {
  if (e instanceof DeveloperError) out('error', e.message);
}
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
      'A seed is data an environment starts with: the demo shops of development, the test riders of a staging, the reference rows of production. Seeds are steps too, kept apart from migrations (their own versions, `S001__name`, their own rows in the history, of the kind `seed`), and each says the environments it belongs to; a run takes those of `DEPLOY_ENV` (`deployment.environment` of `@leyyo/core`): a process that states neither `DEPLOY_ENV` nor `NODE_ENV` runs the seeds of `production`, never the demo data of development. They run after the migrations of the same connection, at the start (`*_SEED_ON_START`) or as a task (`leyyo run sql.seed`). Why seeds of entity tables are TS steps through the entity repository and never SQL files: an `INSERT` would skip the system fields, the cache invalidation and the outbox events the repository writes (sql-mono’s design, section 13).',
    examples: [
      {
        id: 'migrate-seeds',
        title: 'Demo shops for the developers, the flagship for production',
        intro:
          'A new developer opened the app on their laptop and saw no shops at all. The demo shops are now a seed of `development` and `test`; the flagship shop of production is a seed of its own. This run is in development, so the flagship is left out.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { migrations, seeds, sqlMigrate } from '@leyyo/sql-migrate';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: DEPLOY_ENV=development on a laptop
function main(): void {
  SqlSqlite.create().configure({ file: ':memory:' });
}
const app = await testKit.app({ classes: [SqlHost], config: { DEPLOY_ENV: 'development' }, setup: main }); // hide

// src/migrations/shops.ts
migrations.define({
  connection: 'main',
  version: 3,
  name: 'shops',
  up: async (db) => {
    await db.execute('CREATE TABLE shops (id TEXT PRIMARY KEY, name TEXT)');
  },
});

// src/seeds/shops.ts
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

// commands/start-dev.ts: the migrations first, then the seeds of this environment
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
    label: 'One pod at a time: the lock of a run',
    summary:
      "Ten pods of a new version start together, and each would run the migrations. So a run holds a lock of its data source: the database’s own where it has one (`pg_advisory_xact_lock` on PostgreSQL, `sp_getapplock`, `GET_LOCK`, the file lock of SQLite), else `migrateLock.hold(work, { connection })` on `@leyyo/lock`: the lock `migrate:<connection>` in the lock store the application attaches (`LockRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/lock-records`, or `@leyyo/lock-cache` on Redis), judged by that store’s clock, renewed every third of the lease (60 s by default) and freed at the end. One pod applies the steps; the others wait, up to 5 minutes (`MigrateLockTimeoutError`, naming the connection), then find them applied. `held.check()` before every step asks the lock store, and a lease that ran out or was taken fails it (`MigrateLeaseLostError`); `held.fence` rises with every holder, for a store that can refuse a lower one. An application whose migrations run on such a store attaches a lock store at start; without one the run (at start or as a task) stops before any step with the developer error `leyyo.migrate.no-lock-store`. Until 2026-12-02 each area kept a lease record of its own in the data source (`migrateLease` over a `LeaseStore`); it was removed, since each copy judged its lease by the clock of the pod that wrote it, so pods with skewed clocks could both hold one, and none had a fence. Why a lock at all: two pods that both run `ALTER TABLE ... ADD COLUMN` fail at best and leave half a history at worst. Prisma Migrate takes a lock too (an advisory lock on PostgreSQL), and knex keeps a lock table; TypeORM’s `migrationsRun` takes none, so pods that start together run its migrations twice.",
    examples: [
      {
        id: 'migrate-one-pod',
        title: 'Ten pods start; one migrates',
        intro:
          'The first deploy with migrations at the start scaled to ten pods, and the team held its breath. The pods took the lock one after the other, never two at once: the first ran the steps, and each one after it, holding the lock in its turn, found the steps applied and had nothing to do. The memory lock store of `@leyyo/lock` stands in here for the one production attaches (hidden), and the work only prints which pod holds the lock and its fence; three pods are enough to show it.',
        kind: 'run',
        logs: false,
        code: `import { migrateLock } from '@leyyo/migrate';
import { locks } from '@leyyo/lock'; // hide

locks.attachMemory(); // hide
// what each pod does at its start, on a store without a lock of its own
async function startPod(name: string): Promise<void> {
  await migrateLock.hold(
    async (held) => {
      out('running', { pod: name, fence: held.fence });
      await held.check(); // before every step: is the lock still ours?
      await new Promise((resolve) => setTimeout(resolve, 30)); // the steps
    },
    { connection: 'mongodb/main', waitMs: 2000 }, // 5 minutes by default
  );
}

await Promise.all([startPod('pod-a'), startPod('pod-b'), startPod('pod-c')]);`,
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
      "Migrations run as a task of the application, `leyyo run sql.migrate` (`leyyo migrate sql`), in a job of the deploy before the new pods take traffic, or at the start of every pod (`SQL_MIGRATE_ON_START`, `leyyo start --migrate`), where the lock keeps them one at a time. `--postgres reports` picks connections, repeated (`main` without a name); without arguments every attached connection with steps runs. The tasks and the start switches exist once the application imports the package; an application whose steps are SQL files only imports it for that, `import '@leyyo/sql-migrate'` in `src/main.ts`. A step that fails is logged as `Step failed` with its version, its name and its file, since the error of the database names no step; the error itself goes on as it is. Seeds run the same way (`leyyo run sql.seed`, `SQL_SEED_ON_START`), after every other bootstrap hook. A data source that has no conditional write (Meilisearch, Typesense, Algolia, Azure AI Search, Manticore, Pinecone, Qdrant, Druid, Pinot, ...) cannot keep two pods apart, so its migrations run only from a task, one process, and are refused at the start. Why a task in a deploy job is the default advice: the new pods never take traffic before the schema is ready, and a failed migration stops the deploy instead of a crash-looping pod.\n\n**A source attached late.** A connection attached after the migrations of the start ran still gets its steps in that start: one attached inside a bootstrap hook is migrated (or checked) and seeded at the end of bootstrap, one attached inside a ready hook at `verify`, after every ready hook, its migrations always before its seeds, and a failing step stops the start. One attached while the application runs gets nothing by itself, since no start is left to fail: the application runs its steps and handles the error, `await sqlMigrate.migrate(['--postgres', 'tenant-7'])`, then `sqlMigrate.seed(...)`. It is told so once per source, by one developer warning per area: `leyyo.sql.migrate.late.source` (a connection), `leyyo.document.migrate.late.source` (a store) and `leyyo.search.migrate.late.source` (an engine), with the name, the `driver`, what the start would have run (`skipped`: `migrations`, `seeds`) and the call that runs it as its `fix`. It is logged only when migrations or seeds run at the start (`SQL_MIGRATE_ON_START`, `SQL_SEED_ON_START` and their siblings), never for a source attached during the start and never in a task; nothing is run, opened or counted for it. An application that attaches sources on purpose (a tenant per connection) and migrates them itself silences the key in the warning settings of `@leyyo/core` (2.0.270 or later). The migrate hosts of columnar, graphdb, timeseries, vector and widecolumn have no such late pass: their steps run once at the start, over the sources attached by then, so a source attached after a pass, inside a later hook or while the application runs, gets none of it, and one developer warning per source says so, `leyyo.columnar.migrate.late.source`, `leyyo.graphdb.migrate.late.source`, `leyyo.timeseries.migrate.late.source`, `leyyo.vector.migrate.late.source` and `leyyo.widecolumn.migrate.late.source`, with what was skipped (`migrations`, `seeds`); nothing is opened or run for it. Call the area’s `migrate(['--<tech>', name])` (and `seed(...)`) after the attach, as `timeseriesMigrate.migrate(...)`, or attach it in a bootstrap hook that runs before the area’s host (`@OnBootstrap({ before: [TimeseriesHost] })`).",
    examples: [
      {
        id: 'migrate-running',
        title: 'The deploy job of the rental service',
        intro:
          'The rental service migrates in a job of its Helm chart, with the environment of its pods, before the new pods take traffic. A smaller service just sets the start keys.',
        kind: 'code',
        code: `# deploy/migrate-job.env: a job of the deploy, with the environment of the pods
DEPLOY_ENV=staging
leyyo run sql.migrate                        # every attached SQL connection with steps
leyyo run sql.migrate -- --postgres reports  # only the PostgreSQL connection "reports"
leyyo run document.migrate
leyyo run search.migrate                     # the only way on Meilisearch, Typesense, ...
leyyo run sql.seed                           # the seeds of staging

# deploy/pod.env: or at the start of every pod (the lock keeps them one at a time)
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
      'Each data source area has its migrate package on the one engine of `@leyyo/migrate`: SQL (and the NewSQL databases, in its pool) with `.sql` files and code, document stores, wide-column databases (`.cql` files on Cassandra), graph databases (files in each database’s language), columnar databases (`.sql` files), search engines, vector stores and time series databases with code. What is the same everywhere: the order by version, the history on the data source, the checksums, the selection of connections, the tasks, the start keys and the errors. What each area adds: how it lists its connections, how it locks one and keeps its history there, and how a step runs (in a transaction where the store has one). Why one engine for every area: a service with PostgreSQL, MongoDB and OpenSearch learns one model, one history format and one set of commands, not three tools with three ideas of what “applied” means.',
    examples: [
      {
        id: 'migrate-areas',
        title: 'One release, four kinds of data source',
        intro:
          'The release that added order totals also needed a unique frame number on bikes in MongoDB, a new search index and a vector collection for a larger embedding model. Four steps, the same shape; each `up` gets the connection of its area.',
        kind: 'code',
        code: `// src/migrations/release-14.ts
import { documentMigrations } from '@leyyo/document-migrate';
import { searchMigrations } from '@leyyo/search-migrate';
import { migrations } from '@leyyo/sql-migrate';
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
      'A data source of another kind gets its migrations by giving the engine what is its own: `createStepBooks(area)` for its books of migrations and seeds, a `MigrateArea` that lists its connections and makes a target for one, and a `MigrateTarget` that holds the lock while the engine works (its own, or `migrateLock.hold` on the lock store the application attaches), reads the history and applies a step. Its file steps are read through the step source of `stepFiles` (the assets by default, a source of the application’s own when it set one), so an area needs no file system of its own. `migrateRunner.defineTasks(area)` makes its `leyyo run <area>.migrate` and `.seed`, and `migrateHooks.seedHook(...)` runs its seeds after the other bootstrap hooks. The order, the checksums, the selection, the errors and the reports come from the engine.',
    examples: [
      {
        id: 'migrate-own-area',
        title: 'Migrations for Acme, a store of another kind',
        intro:
          'A partner’s store, Acme, has a pool of its own (`acmes`) and a conditional write. Its migrate package gives the engine only what is Acme’s: its connections, the lock of a run, and how a step and its history row are written. This is `@leyyo/document-migrate`, in short.',
        kind: 'code',
        code: `// src/acme-migrate/area.ts
import { createStepBooks, migrateLock, migrateRunner, type MigrateArea, type MigrateTarget } from '@leyyo/migrate';
import { acmes, type AcmeStore } from '@acme/store';
import { readHistory, writeHistory } from './history.ts';

const books = createStepBooks<AcmeStore>('acme');
export const acmeMigrations = books.migrations;
export const acmeSeeds = books.seeds;

class AcmeMigrateTarget implements MigrateTarget<AcmeStore> {
  constructor(private readonly _store: AcmeStore) {}

  async hold<T>(work: (session) => Promise<T>): Promise<T> {
    // One process at a time: the lock migrate:<connection> in the application's lock store
    return migrateLock.hold(() => work({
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
