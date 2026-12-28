/**
 * The ORM adapters page (`/orm/`), in four parts: keep the ORM a project has, columns from
 * `@Field`, Drizzle's typed schema on a shared connection; Sequelize, lookups and search, errors as
 * the classes of SQL, Prisma, MikroORM and Mongoose, the lifecycle, health and metrics, moving to
 * Leyyo's own data layer; what an adapter is made of. The examples run TypeORM, Sequelize and
 * Drizzle on SQLite in memory (nothing to install); Prisma, MikroORM and Mongoose are code. Each
 * example's code is run as it is by `npm run examples:generate orm` (`commands/examples.cjs`); its
 * outputs go into `orm.generated.json`. The page draws them `natural`
 * (`src/components/natural.ts`). Each example starts from a moment of a Velo team moving a NestJS
 * service to Leyyo with its ORM, and shows the code where it lives (an entity file, `main.ts`, a
 * repository); the test kit is hidden.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const ORM_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'Keep the ORM a project has',
    summary:
      "A project that moves to Leyyo keeps its ORM: thin adapters put Prisma, TypeORM, MikroORM, Drizzle, Sequelize and Mongoose into the platform without rewriting the data layer. The connection’s settings are those of Leyyo’s SQL driver of the type (`SQL_POSTGRES_*`, with its checks and its time limits), the instance opens at bootstrap and closes at shutdown, it is injected (`@InjectTypeorm`, `@InjectSequelize`, ...), has a health check and metrics, and its errors come out as the classes of `@leyyo/sql`. TypeORM, MikroORM, Sequelize and Mongoose take their entities from the `@Field`s of a DTO class, since their own decorators need legacy decorators and `reflect-metadata`, which a Leyyo project never turns on. The ORM’s own API stays: `repository(Bike)` is TypeORM’s repository. Why adapters exist next to Leyyo’s own entity layer: the biggest fear of a team moving from NestJS is rewriting the data layer, so the framework moves first and the data layer later, one entity at a time, or never. They stay thin on purpose: a second ORM layer competing with entity-mono is exactly what they must not become (common-mono/docs/orm-adapters.md, “Neden değerli?”).\n\n**SQLite with several processes on one file.** A transaction of Drizzle, MikroORM, Prisma and Sequelize (orm-drizzle 2.0.31, orm-mikroorm 2.0.34, orm-prisma 2.0.28, orm-sequelize 2.0.33, orm-typeorm 2.0.33) takes the write lock when it starts (`BEGIN IMMEDIATE`), as those of `@leyyo/sql-sqlite`, and waits for it at most `busyTimeoutMs` of the driver (5 s by default; the wait blocks the event loop). With SQLite’s plain `BEGIN` a write after a read fails at once while another process writes, whatever the timeout; so processes that read before they write now wait for each other and lose no update, and their transactions run one after another. Sequelize has a transaction that only reads (`readOnly: true`), which takes no write lock and runs beside a writer, and its `isReadOnly` of the driver’s settings opens the file for reading only; Sequelize’s own options (`type` of a transaction, `transactionType` of `.native(...)`) win. Use one library per file in a process: Prisma’s, TypeORM’s and Sequelize’s SQLite library is another copy of SQLite than the `node:sqlite` of `@leyyo/sql-sqlite`, two copies in one process do not see each other’s file locks, and both writing damages the file. So such an instance on the file of an attached `SqlSqlite` is refused at the start, and the other way round when it opens (`leyyo.sql.sqlite.second-library`); Drizzle and MikroORM run on the connection of `SqlSqlite` itself. Several processes may start TypeORM with `migrationsRun: true` on one file: the pending migrations are read inside the transaction that holds the write lock, so one process runs them and the others wait at most `busyTimeoutMs` and find nothing left (TypeORM alone reads them before it, and the second process fails). That is `migrationsTransactionMode: 'all'`, the default. With `each` or `none` (orm-typeorm 2.0.35) no one transaction holds the file, so a process with something pending first locks an empty database beside it, `{file}-migrations-lock`, and waits without blocking, at most 10 minutes; the empty file stays and is never read.\n\n**Several pods with migrations on a server** (orm-typeorm 2.0.35), all started with `migrationsRun: true`. On PostgreSQL, MySQL and SQL Server, in every `migrationsTransactionMode`, a process with something pending takes a lock of the database first (`pg_try_advisory_xact_lock`, `GET_LOCK`, `sp_getapplock`) and TypeORM reads what is pending again under it, so one process runs each migration and the others find nothing left; TypeORM alone takes no lock, and all but one fail. The lock needs one connection beside the pool while migrations run, none when nothing is pending. A process asks for it at most 10 minutes, then its start fails with `OrmUnavailableError` (`migrations-lock`); `runMigrations()` of `native` does the same. Oracle is not covered, since its locks need a grant (`DBMS_LOCK`): run migrations from one process there.",
    examples: [
      {
        id: 'orm-connect',
        title: 'The fleet service moves to Leyyo and keeps TypeORM',
        intro:
          "The fleet service had two years of TypeORM repositories when the team moved it from NestJS. They did not want to touch the data layer in the same sprint, so the repositories stayed TypeORM’s; only the entity lost its legacy decorators and took the `@Field`s of the DTO it already had. On this page it runs on SQLite in memory; `configure('postgres')` reads `SQL_POSTGRES_*` instead.",
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorm, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test'; // hide

// src/fleet/bike.ts: the DTO of the API and the entity, one class
@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer')
  @PrimaryKey({ generated: 'increment' })
  id!: number;

  @Field('string')
  model!: string;

  @Field("'city' | 'mtb' | 'e-bike'")
  kind!: 'city' | 'mtb' | 'e-bike';

  @Field('number')
  hourlyEur!: number;
}

// src/main.ts
function main(): void {
  // synchronize makes the table for this page; in production a migration does
  OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Bike).native({ synchronize: true });
}
const app = await testKit.app({ classes: [OrmTypeormHost], setup: main }); // hide

// src/fleet/bike.repo.ts: TypeORM's own repository, as before
const bikes = typeorms.get().repository(Bike);
await bikes.save([
  { model: 'Trail Blazer', kind: 'mtb', hourlyEur: 9 },
  { model: 'City Glide', kind: 'city', hourlyEur: 6 },
  { model: 'Volt City', kind: 'e-bike', hourlyEur: 11 },
]);
const cheap = await bikes.find({ where: { hourlyEur: typeorm.LessThan(10) }, order: { hourlyEur: 'ASC' } });
out('cheap', cheap);
const bike = await bikes.findOneBy({ id: 3 });
out('bike', bike);
await app.stop(); // hide`,
      },
    ],
    nest: '`TypeOrmModule.forRoot(...)` with decorated entities (`@Entity`, `@Column`, `experimentalDecorators`, `reflect-metadata`), its connection read by hand.',
  },
  {
    id: 'fields',
    principles: ['single-source'],
    level: 'build',
    label: 'Columns from `@Field`, and from the validators',
    summary:
      'One class is the DTO of the API, the type of the validators and the entity of the ORM. The adapter reads its `@Field`s: the type gives the column (`string` a text, `leyyo.core.Integer` an integer, `number` a double, a union of literals an enum (TypeORM’s `simple-enum` on SQLite), a `List` or a DTO class JSON (`simple-json`), `date` a `datetime`), `undefined` or `null` in the type makes it nullable, and the validators give their limits (`@MaxLength(40)` a `varchar(40)`). The table is the class name in snake_case unless the entity decorator names it. A type name no module defines (`text`, `integer`: database words) is the developer error `leyyo.orm.unknown-field-type`, never a JSON column, so a field takes the platform’s names: `string`, `leyyo.core.Integer`, `number`, `boolean`, `date`. Why `@Field` and not TypeORM’s `@Column`: TypeORM’s decorators are legacy decorators with `reflect-metadata`, and a TypeScript project compiles either legacy or standard decorators, never both; letting them in would pull the whole project back to legacy mode. Reading the `@Field`s also means the length a validator allows and the length of the column can never disagree.',
    examples: [
      {
        id: 'orm-fields',
        title: 'A shop name may be 40 characters, in the API and in the table',
        intro:
          'Support found shop names cut at 32 characters: the validator allowed 40, the column 32. Now there is one class: `@MaxLength(40)` is the rule of the API and the `varchar(40)` of the table. Read back from SQLite after the start, this is the table TypeORM made from the `@Field`s.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Index, OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorms } from '@leyyo/orm-typeorm';
import { MaxLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test'; // hide

// src/shops/rental-shop.ts
@TypeormEntity() // the table: rental_shop, the class name in snake_case
class RentalShop {
  @Field('leyyo.core.Integer')
  @PrimaryKey({ generated: 'increment' })
  id!: number;

  @Field('string')
  @MaxLength(40)
  @Index({ isUnique: true })
  name!: string; // varchar(40), unique

  @Field("'open' | 'closed'")
  state!: 'open' | 'closed'; // an enum

  @Field('leyyo.core.Integer | undefined')
  docks?: number; // nullable

  @Field('List<string>')
  tags!: string[]; // JSON

  @Field('date')
  openedAt!: Date;
}
// hide-start
const app = await testKit.app({
  classes: [OrmTypeormHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(RentalShop).native({ synchronize: true });
  },
});
// hide-end

// scripts/show-table.ts: what TypeORM knows of the table
const shops = typeorms.get().native.getMetadata(RentalShop);
out('table', shops.tableName);
out('columns', shops.columns.map((column) => \`\${column.databaseName} \${column.type}\${column.length ? \`(\${column.length})\` : ''}\${column.isNullable ? ' null' : ''}\`));
out('state', shops.findColumnWithPropertyName('state')?.enum);
await app.stop(); // hide`,
      },
    ],
    nest: 'An entity class beside the DTO class, the same fields written twice, with `@Column({ length: 40 })` beside `@MaxLength(40)`.',
  },
  {
    id: 'drizzle',
    level: 'build',
    label: 'Drizzle: its typed schema, on a shared connection',
    summary:
      'Drizzle keeps its schema as it is: tables written in TypeScript, which type every query. The adapter runs it on a connection of Leyyo’s SQL driver: an attached connection with the same parameters is shared (one pool, one set of limits), or the adapter opens its own. On PostgreSQL it runs on the pool of `@leyyo/sql-postgres`, on MySQL on that of `@leyyo/sql-mysql`, on SQLite on the `node:sqlite` of `@leyyo/sql-sqlite` through a proxy, holding the one connection for each statement and each transaction. The tables are made with Drizzle Kit or SQL, never by the adapter. Why share the connection: two pools on one database each think they own its connection limit, and the time limits of one would not bound the other.\n\n**In a `@Transactional` method.** A transaction of the Leyyo connection (`@Transactional`, `database.transaction(...)` of `@leyyo/sql`) covers the statements of Drizzle on PostgreSQL, MySQL and SQLite alike: inside its work they run on the client the transaction holds (`database.activeNative()`, read at every statement), so they are committed and rolled back with it, next to the connection’s own statements, with nothing to pass. A `native.transaction(...)` inside it is a savepoint of that transaction (`database.savepoint`), so a throw or `tx.rollback()` undoes only its own statements; its isolation and access mode stay those of the open transaction. Outside one, a Drizzle transaction is its own and gives its client back. `native` stays the one object the code uses: it follows the transaction of each call, also when the application kept a reference to it. On SQLite a statement of another call is not in the transaction and waits for it; on PostgreSQL and MySQL it runs on another client of the pool. Prisma on PostgreSQL, on the shared pg pool, joins such a transaction too (see the Prisma section below); MikroORM joins on PostgreSQL, MySQL and SQLite, where it runs on the connection of the Leyyo driver: a `flush()` is committed and rolled back with the transaction, and a transaction of MikroORM inside it (`em.transactional(...)`, the one a `flush()` opens) is a savepoint whose isolation level is not applied. TypeORM and Sequelize do not join on any type, nor do MikroORM on SQL Server and Oracle and Prisma on its other database types (a pool of their own): their statements commit on their own, also when the transaction rolls back, so keep the writes that belong together on one side, in the ORM’s own transaction or on the Leyyo connection.',
    examples: [
      {
        id: 'orm-drizzle',
        title: 'Drizzle for the pricing team, on the connection the service already has',
        intro:
          'The pricing team likes Drizzle for its typed queries; the service already had a SQLite connection of `@leyyo/sql-sqlite`. Drizzle gets the same parameters, so it rides on that connection: one pool, and what Drizzle writes the plain SQL connection reads.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { OrmDrizzle, OrmDrizzleHost, drizzle, drizzles, sqlite } from '@leyyo/orm-drizzle';
import { testKit } from '@leyyo/test'; // hide

// src/pricing/schema.ts: Drizzle's own schema, as it was
const bikes = sqlite.sqliteTable('bikes', {
  id: sqlite.integer().primaryKey({ autoIncrement: true }),
  model: sqlite.text().notNull(),
  hourlyEur: sqlite.integer('hourly_eur').notNull(),
});

// src/main.ts
const shop = { file: ':memory:' };

function main(): void {
  SqlSqlite.create().configure(shop);
  OrmDrizzle.create().configure('sqlite', shop).schema({ bikes }); // the same parameters: shared
}
const app = await testKit.app({ classes: [SqlHost, OrmDrizzleHost], setup: main }); // hide
await sqls.get().execute('CREATE TABLE bikes (id INTEGER PRIMARY KEY AUTOINCREMENT, model TEXT NOT NULL, hourly_eur INTEGER NOT NULL)'); // hide

// src/pricing/pricing.repo.ts: typed by the schema
const db = drizzles.get().native;
await db.insert(bikes).values([
  { model: 'Trail Blazer', hourlyEur: 9 },
  { model: 'City Glide', hourlyEur: 6 },
  { model: 'Volt City', hourlyEur: 11 },
]);
const cheap = await db
  .select({ model: bikes.model, eur: bikes.hourlyEur })
  .from(bikes)
  .where(drizzle.lt(bikes.hourlyEur, 10))
  .orderBy(bikes.hourlyEur);
out('cheap', cheap);

// src/health/connections.job.ts: one connection in the pool for both
out('connections', sqls.list().map((connection) => connection.name));
await app.stop(); // hide`,
      },
    ],
    nest: 'Drizzle on a pool created by hand beside the one the rest of the service uses.',
  },
  {
    id: 'sequelize',
    level: 'scale',
    label: 'Sequelize, with models from `@Field`',
    summary:
      'Sequelize defines its models from the `@Field`s of a class too, with `@SequelizeModel`, `@PrimaryKey`, `@Index` and the associations (`@BelongsTo`, `@HasMany`, `@HasOne`, `@BelongsToMany`). `model(Class)` is Sequelize’s model, with its own queries and operators (`sequelize.Op`). The connection’s settings come from Leyyo’s SQL driver of the type; on SQLite Sequelize runs on `sqlite3`, which the adapter installs.',
    examples: [
      {
        id: 'orm-sequelize',
        title: 'The shops service keeps Sequelize and its associations',
        intro:
          'The shops service came from an older Express app with Sequelize models and a `BelongsTo` between bikes and shops. The models are now classes with `@Field`s, and the queries are Sequelize’s as before. `sync()` makes the tables here; in production a migration does.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { BelongsTo, OrmSequelize, OrmSequelizeHost, PrimaryKey as Key, SequelizeModel, sequelize, sequelizes } from '@leyyo/orm-sequelize';
import { testKit } from '@leyyo/test'; // hide

// src/shops/shop.ts
@SequelizeModel('shops')
class Shop {
  @Field('leyyo.core.Integer')
  @Key({ generated: 'increment' })
  id!: number;

  @Field('string')
  name!: string;
}

// src/fleet/bike.ts
@SequelizeModel('bikes')
class Bike {
  @Field('leyyo.core.Integer')
  @Key({ generated: 'increment' })
  id!: number;

  @Field('string')
  model!: string;

  @Field('number')
  hourlyEur!: number;

  @Field('leyyo.core.Integer | undefined')
  shopId?: number;

  @Field('unknown | undefined')
  @BelongsTo(() => Shop, { foreignKey: 'shopId' })
  shop?: unknown;
}

// src/main.ts
function main(): void {
  OrmSequelize.create().configure('sqlite', { file: ':memory:' }).models(Shop, Bike);
}
const app = await testKit.app({ classes: [OrmSequelizeHost], setup: main }); // hide
await sequelizes.get().native.sync(); // hide

// src/fleet/cheap-bikes.ts
const db = sequelizes.get();
const kadikoy = await db.model(Shop).create({ name: 'Kadikoy' });
await db.model(Bike).bulkCreate([
  { model: 'Trail Blazer', hourlyEur: 9, shopId: kadikoy.get('id') },
  { model: 'Volt City', hourlyEur: 11, shopId: kadikoy.get('id') },
]);
const cheap = await db.model(Bike).findAll({ where: { hourlyEur: { [sequelize.Op.lt]: 10 } }, include: 'shop' });
out('cheap', cheap.map((bike) => \`\${bike.get('model')} at \${(bike.get('shop') as typeof kadikoy).get('name')}\`));
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/sequelize` with `sequelize-typescript` models (legacy decorators) beside the DTOs.',
  },
  {
    id: 'lookups-search',
    level: 'scale',
    label: 'Lookups and search, on every adapter',
    summary:
      "A list page needs lookups for its pickers (`{ id, name, icon, color, url }`, the shape every Leyyo front end reads) and a search over the records. The adapters give both the way entity-mono does: `@InLookup()` names the field of a lookup, `@Search('high' | 'middle')` puts a field into the index of an engine of `@leyyo/search`, and `.search()` attaches the engine. The adapter writes every saved or removed entity into the index (after the commit where the ORM tells it), `lookups` answers a page in the shape of the list endpoints, `lookupsOf` the lookups of some ids in their order, `search` the full search, and `reindex` writes every row again after a bulk change the hooks did not see. A `@Secret` field never goes into the index, also with `@Search`, and a `@Pii` one only as a `@Search` field, a choice the model made on purpose; neither is searched as a `low` text, since an index is a copy outside the database’s protections. A failure of the engine is logged, never thrown to the writer whose row is already written. The engine is opened before the adapter makes its indexes: today the host of an adapter does not wait for `SearchHost` at the start, so the example opens the engine first. Why the index is written by the adapter and never by the writer’s code: a search fed by hand forgets the one save path nobody remembered, and why an engine failure is only logged: the row is already in the database, and failing the writer would make it retry a write that succeeded.",
    examples: [
      {
        id: 'orm-lookups-search',
        title: 'The bike picker of the rental form',
        intro:
          'The rental form has a bike picker: the agent types “trail” and gets a page of bikes, an edit form shows the bikes it already holds in their order, and the list page filters e-bikes. Three answers, one entity on TypeORM, the memory search engine of `@leyyo/search` standing in for OpenSearch.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { InLookup, Search } from '@leyyo/orm';
import { SearchHost, SearchMemory } from '@leyyo/search';
import { OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test'; // hide

// src/fleet/bike.ts
@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer')
  @PrimaryKey({ generated: 'increment' })
  id!: number;

  @Field('string')
  @InLookup()
  @Search('high')
  model!: string; // the name of a lookup, searched first

  @Field("'city' | 'mtb' | 'e-bike'")
  @Search('middle')
  kind!: 'city' | 'mtb' | 'e-bike';
}

// src/main.ts: the adapter's host starts after SearchHost, so its index is made once the engine is open
function main(): void {
  SearchMemory.configure({});
  OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Bike).native({ synchronize: true }).search();
}
const app = await testKit.app({ classes: [OrmTypeormHost, SearchHost], setup: main }); // hide
const db = typeorms.get(); // hide
await db.repository(Bike).save([{ model: 'Trail Blazer', kind: 'mtb' }, { model: 'Volt Trail', kind: 'e-bike' }, { model: 'City Glide', kind: 'city' }]); // hide

// src/fleet/bike-picker.controller.ts: the picker typed "trail"
const page = await typeorms.get().lookups(Bike, { query: 'trail', offset: 0, limit: 10 });
out('page', page);

// the edit form holds bikes 3 and 1, in that order
const held = await typeorms.get().lookupsOf(Bike, ['3', '1']);
out('held', held);

// the list page, filtered to e-bikes
const found = await typeorms.get().search(Bike, { where: [{ name: 'kind', op: 'eq', values: ['e-bike'] }] });
out('models', found.items.map((bike) => bike.model));
await app.stop(); // hide`,
      },
    ],
    nest: 'Pickers and search written per entity: a query for the names, a search engine fed by hand.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'Errors as the classes of SQL',
    summary:
      "Every ORM throws its own errors: Prisma’s `P2002`, Sequelize’s `UniqueConstraintError`, MikroORM’s classes, MongoDB’s `11000`, TypeORM’s `QueryFailedError` around the driver’s error. Each adapter’s `mapError(e)` turns them (a taken key: TypeORM’s `QueryFailedError` becomes `SqlDuplicateError`, 409) into the classes of `@leyyo/sql` (`SqlDuplicateError`, `SqlIntegrityError`, `SqlDeadlockError`, `SqlUnavailableError`, `SqlTimeoutError`), from the ORM’s code or from the library’s error inside it mapped by the Leyyo connection; other errors stay as they are. The error carries the params its message needs: the database and the operation (`mapError(e, op?)`, `execute` by default), and what the ORM’s error tells, the failed constraint, or for a taken key of MongoDB its collection, index and key fields (never their values). A taken key also gets its `table` and its `fields` (`error.table`, `error.fields` of `SqlDuplicateError`, or `DocumentExistsError.fields` on MongoDB), never the values: Prisma’s `meta.target`, Sequelize’s `fields` (which carry the values too; only the names are kept), MongoDB’s `keyPattern`, and for an error the Leyyo connection maps, what that SQL driver reads. So a sign-up shows “this e-mail is taken” under its field with one check, `e.fields.includes('email')`, whatever ORM writes the row, and needs no async validator (the rules page tells why). When the ORM itself does not describe the duplicate, the driver under it does: SQLite’s “UNIQUE constraint failed: shops.name” gives `table` and `fields` to TypeORM on better-sqlite3, PostgreSQL’s `detail` to MikroORM (`@leyyo/orm` 2.0.19). So a handler catches the same class whatever ORM a repository uses. An instance that cannot open is `OrmUnavailableError` (503); `.optional()` lets the service start without it.",
    examples: [
      {
        id: 'orm-errors',
        title: '“This shop name is taken”, under the right field',
        intro:
          'An operator added the Kadikoy shop twice from two browser tabs. TypeORM threw its `QueryFailedError` with a SQLite text inside; `mapError` turns it into `SqlDuplicateError`, a 409 with the table and the fields of the key, so the form shows the message under the name field. The value itself is never in the error.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { SqlDuplicateError } from '@leyyo/sql';
import { Index, OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test'; // hide

// src/shops/shop.ts
@TypeormEntity('shops')
class Shop {
  @Field('leyyo.core.Integer')
  @PrimaryKey({ generated: 'increment' })
  id!: number;

  @Field('string')
  @Index({ isUnique: true })
  name!: string;
}
// hide-start
const app = await testKit.app({
  classes: [OrmTypeormHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Shop).native({ synchronize: true });
  },
});
await typeorms.get().repository(Shop).save({ name: 'Kadikoy' }); // the first tab
// hide-end

// src/shops/shop.service.ts: the second tab
const db = typeorms.get();
try {
  await db.repository(Shop).insert({ name: 'Kadikoy' });
} catch (e) {
  const error = db.mapError(e); // TypeORM's error, as the class of SQL
  if (error instanceof SqlDuplicateError) {
    out('error', error.message);
    out('taken', { table: error.table, fields: error.fields }); // which key, never its value
  }
}
await app.stop(); // hide`,
      },
    ],
    nest: "An exception filter per ORM, matching `QueryFailedError` with `code === '23505'` or Prisma’s `P2002` by hand.",
  },
  {
    id: 'others',
    level: 'scale',
    label: 'Prisma, MikroORM and Mongoose',
    summary:
      'Prisma keeps its schema file and its generated client: the adapter gives the client the connection of `@leyyo/sql-postgres` (shared when one is attached) and `native` is the client, typed by it. MikroORM takes entities from `@Field` through its `EntitySchema`, on a shared pg pool. Mongoose takes schemas from `@Field` (with the validators’ limits as its own `maxlength`, `min`, `max`) on a store of `@leyyo/document-mongodb`, `DOCUMENT_MONGODB_*`. The three have lookups and search too (Prisma’s through its setup), the same lifecycle and the same error mapping.\n\n**Prisma in a `@Transactional` method.** On PostgreSQL, where Prisma runs on the pool of the Leyyo connection, a transaction of that connection (`@Transactional`, `database.transaction(...)` of `@leyyo/sql`) covers the statements of Prisma (since 2026-12-23): inside its work they run on the client the transaction holds, so they are committed and rolled back with it, next to the connection’s own statements, and the injected client stays the object the code uses. A `native.$transaction(...)` inside it is a savepoint of that transaction: a throw undoes only its own writes, and the isolation level it asks for is not applied. Outside one, a `$transaction` is Prisma’s own. The other database types of Prisma run on a pool of their own and do not join.\n\n**MikroORM on SQL Server and Oracle.** MikroORM’s `mssql` and `oracle` drivers make pools of their own and take no outside one, so the instance opens one from the settings of `@leyyo/sql-mssql` or `@leyyo/sql-oracle` (`SQL_ORACLE_*`; `database` is the service of the address, `FREEPDB1`), and `database` of the adapter refuses there. These pools follow the transport policy of the core like every connection: off loopback the connection is encrypted with the server’s certificate verified (`tcps` on Oracle), and `ssl: false` off loopback is refused with `leyyo.core.transport.refused` unless a reason is given.',
    examples: [
      {
        id: 'orm-others',
        title: 'Notes on Prisma, the catalog on MikroORM, drafts on Mongoose',
        intro:
          'Three services of Velo came with three ORMs. Each keeps its own: Prisma its schema file and generated client, MikroORM and Mongoose their models, now taken from `@Field`. The setup is one line each; the repositories read as before.',
        kind: 'code',
        code: `// src/main.ts
import { OrmMikroorm } from '@leyyo/orm-mikroorm';
import { OrmMongoose } from '@leyyo/orm-mongoose';
import { OrmPrisma } from '@leyyo/orm-prisma';
import { Author, Book } from './catalog/book.ts';
import { PrismaClient } from './generated/prisma/client.ts';
import { Note, User } from './notes/note.ts';

OrmPrisma.create().configure('postgres').client(PrismaClient); // SQL_POSTGRES_*
OrmMikroorm.create('catalog').configure('postgres').entities(Book, Author).search();
OrmMongoose.create('content').configure().models(Note, User); // DOCUMENT_MONGODB_CONTENT_*

// src/notes/note.service.ts
import { Injectable } from '@leyyo/core';
import { InjectMongoose, type OrmMongoose } from '@leyyo/orm-mongoose';
import { InjectPrisma, type OrmPrisma } from '@leyyo/orm-prisma';

@Injectable()
export class NoteService {
  @InjectPrisma()
  accessor prisma!: OrmPrisma<PrismaClient>; // native is Prisma's typed client

  @InjectMongoose('content')
  accessor content!: OrmMongoose;

  find(id: number) {
    return this.prisma.native.note.findUnique({ where: { id } });
  }

  drafts() {
    return this.content.model(Note).find({ status: 'draft' }).lean();
  }
}`,
      },
    ],
    nest: '`PrismaService extends PrismaClient`, `MikroOrmModule.forRoot`, `MongooseModule.forRoot` with `@Schema` classes: three modules, three ways to configure, three kinds of errors.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Lifecycle, health and metrics',
    summary:
      'Every instance is a connection of `@leyyo/core` in its area (`orm-typeorm`, `orm-prisma`, ...): a required one that cannot open stops the start, an optional one (`.optional()`) is logged as down once and tried again in the background. The search of the lookups follows its engine: an optional engine that is down at the start (or does not answer in time) never stops it; `attachSearch` makes the indexes when the engine comes back (`Connection.onRestore` of the core), or before the first search or index write that finds it up, and until then a search fails with `SearchUnavailableError` (503) and an index write is logged for a `reindex`. Its host opens it at bootstrap and closes it at shutdown, and it gets a non-critical health check, `orm-typeorm-<name>` (`SELECT 1`). Every query is measured by its first keyword (`select`, `insert`, ...; never the query): `typeorm_queries_total` (`connection`, `statement`, `result`) and its duration, the same for each adapter. A pool the ORM opens itself gets the time limits of Leyyo’s SQL drivers (connect and acquire 10 s, statement 5 minutes), so it is bounded like any other connection.',
    examples: [
      {
        id: 'orm-operations',
        title: 'The reports database may be down; the fleet may not',
        intro:
          'The daily reports run on a TypeORM instance of their own. When its database is down the fleet must go on, and a report query that runs for minutes must stop; so the instance is optional and has its own statement limit.',
        kind: 'code',
        code: `// src/main.ts
import { OrmTypeorm } from '@leyyo/orm-typeorm';
import { DailyReport } from './reports/daily-report.ts';

OrmTypeorm.create('reports')
  .configure('postgres') // SQL_POSTGRES_REPORTS_*, with SQL_POSTGRES_REPORTS_STATEMENT_TIMEOUT_MS=30000
  .entities(DailyReport)
  .optional(); // the service starts without it; /infra/ready says not required
// health: orm-typeorm-reports; metrics: typeorm_queries_total{connection="reports",statement="select",result="ok"}`,
      },
    ],
    nest: 'Health indicators and metrics written per ORM; a pool without a statement timeout unless set by hand.',
  },
  {
    id: 'moving',
    level: 'scale',
    label: 'Moving to Leyyo’s own data layer',
    summary:
      'The adapters stay thin on purpose: they keep a project running while it moves. What they do not offer belongs to Leyyo’s own data layer: the entity repositories of `@leyyo/entity` (refs, related rows kept current on write, soft delete and trash, history, the list endpoints of `pag` from one declaration) on SQL or a document store. A project moves one entity at a time: the class is already a DTO with `@Field`s, so it becomes an entity of entity-mono and its repository changes, while the other entities stay on the ORM.',
    examples: [
      {
        id: 'orm-moving',
        title: 'Bikes leave TypeORM; shops stay for now',
        intro:
          'Six months after the move, the fleet team wanted the trash and the history of bikes that entity-mono gives. The `Bike` class was already a DTO with `@Field`s, so its fields stayed; its entity decorator and its repository changed. The shops stayed on TypeORM.',
        kind: 'code',
        code: `// src/fleet/bike.ts, before: on the TypeORM adapter
@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer')
  @PrimaryKey({ generated: 'increment' })
  id!: number;

  @Field('string')
  @InLookup()
  @Search('high')
  model!: string;
}
typeorms.get().repository(Bike).find({ where: { model: 'Volt' } });

// src/fleet/bike.ts, after: an entity of entity-mono, the repository of the platform
const FQN = defineNamespace('velo.fleet');

@Entity(FQN)
class Bike {
  @Field('string')
  id!: string;

  @Field('string')
  @InLookup()
  @Search('high')
  model!: string;
}
// list, lookups, search, trash, history and the list endpoints from this one declaration`,
      },
    ],
    nest: 'Moving off an ORM is a rewrite of every repository at once.',
  },
  {
    id: 'own-adapter',
    principles: ['solid-o', 'dry'],
    level: 'extend',
    label: 'What an adapter is made of',
    summary:
      "Every adapter is built of the same parts of `@leyyo/orm`, so a new one (Objection, Kysely, ...) is short: `createOrmPool(kind)` for its named instances, `OrmSetup` for its setup (each method once, required ones checked at `.attach()`, `.optional()`), `ormModel.fields(Class)` for the models of the `@Field`s (each field with its `kind`, `isRequired`, `isNullable`, the literal `values` of a union, and the limits of the validators: `maxLength`, `minimum`, `maximum`; a `| null` field is nullable and not required, a type name no module defines, such as `@Field('text')`, is the developer error `leyyo.orm.unknown-field-type`), `ormRelational.create(...)` for the entity, key, index and relation decorators under its own names, `ormInject.create(...)` for `@Inject{Adapter}`, `ormHost.open` and `.close` for the lifecycle, `ormShare.find(...)` to share an attached Leyyo connection, `ormSqlType` for `.configure(type)` and the time limits, `ormErrorMapper.map(...)` for the errors and `OrmListing` for lookups and search.",
    examples: [
      {
        id: 'orm-own-adapter',
        title: 'What an Objection adapter would read from a rental',
        intro:
          'Someone wants Objection.js next. The first thing an adapter does is read the model of a class: each field’s kind, whether it may be null, the literal values of a union and the limits of the validators.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { ormModel } from '@leyyo/orm';
import { Max, MaxLength, Min } from '@leyyo/rule-validator';

// src/rentals/rental.ts
class Rental {
  @Field('string')
  @MaxLength(36)
  id!: string;

  @Field('leyyo.core.Integer')
  @Min(1)
  @Max(12)
  hours!: number;

  @Field("'open' | 'closed'")
  state!: 'open' | 'closed';

  @Field('date | null')
  endedAt!: Date | null;

  @Field('List<string>')
  stops!: string[];

}

// src/objection/schema.ts: where the adapter builds its schema
const fields = ormModel.fields(Rental);
out('kinds', fields.map((field) => \`\${field.name}: \${field.kind}\${field.isNullable ? ' | null' : ''}\`));

const hours = fields.find((field) => field.name === 'hours')!;
out('hours', { minimum: hours.minimum, maximum: hours.maximum, isRequired: hours.isRequired });`,
      },
    ],
    nest: 'Each ORM integration written from scratch, with its own module, configuration and error filter.',
  },
];
