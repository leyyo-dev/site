/**
 * The ORM adapters page (`/orm/`), in four parts: keep the ORM a project has, columns from
 * `@Field`, Drizzle's typed schema on a shared connection; Sequelize, pairs and search, errors as
 * the classes of SQL, Prisma, MikroORM and Mongoose, the lifecycle, health and metrics, moving to
 * Leyyo's own data layer; what an adapter is made of. The examples run TypeORM, Sequelize and
 * Drizzle on SQLite in memory (nothing to install); Prisma, MikroORM and Mongoose are code. Each
 * example's code is run as it is by `npm run examples:generate orm` (`commands/examples.cjs`); its
 * outputs go into `orm.generated.json`. The page draws them `natural`
 * (`src/components/natural.ts`): each `out('label', expr);` is shown as `console.log(expr);`, one
 * scenario each; the stop of the test kit is a hidden line.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const ORM_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'Keep the ORM a project has',
    summary:
      'A project that moves to Leyyo keeps its ORM: thin adapters put Prisma, TypeORM, MikroORM, Drizzle, Sequelize and Mongoose into the platform without rewriting the data layer. The connection’s settings are those of Leyyo’s SQL driver of the type (`SQL_POSTGRES_*`, with its checks and its time limits), the instance opens at bootstrap and closes at shutdown, it is injected (`@InjectTypeorm`, `@InjectSequelize`, ...), has a health check and metrics, and its errors come out as the classes of `@leyyo/sql`. TypeORM, MikroORM, Sequelize and Mongoose take their entities from the `@Field`s of a DTO class, since their own decorators need legacy decorators and `reflect-metadata`, which a Leyyo project never turns on. The ORM’s own API stays: `repository(Bike)` is TypeORM’s repository.',
    examples: [
      {
        id: 'orm-connect',
        title: 'TypeORM, with an entity made of a DTO',
        intro: "On SQLite in memory; `configure('postgres')` reads `SQL_POSTGRES_*` instead.",
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorm, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test';

@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer') @PrimaryKey({ generated: 'increment' }) id!: number;
  @Field('string') model!: string;
  @Field("'city' | 'mtb' | 'e-bike'") kind!: 'city' | 'mtb' | 'e-bike';
  @Field('number') hourlyEur!: number;
}

const app = await testKit.app({
  classes: [OrmTypeormHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Bike).native({ synchronize: true }).attach();
  },
});
const bikes = typeorms.get().repository(Bike);
await bikes.save([
  { model: 'Trail Blazer', kind: 'mtb', hourlyEur: 9 },
  { model: 'City Glide', kind: 'city', hourlyEur: 6 },
  { model: 'Volt City', kind: 'e-bike', hourlyEur: 11 },
]);

const cheap = await bikes.find({ where: { hourlyEur: typeorm.LessThan(10) }, order: { hourlyEur: 'ASC' } });
out('cheap', cheap);
await app.stop(); // hide`,
      },
      {
        id: 'orm-connect-one',
        title: 'One bike by its id',
        intro: 'The repository is TypeORM’s own.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorm, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test';

@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer') @PrimaryKey({ generated: 'increment' }) id!: number;
  @Field('string') model!: string;
  @Field("'city' | 'mtb' | 'e-bike'") kind!: 'city' | 'mtb' | 'e-bike';
  @Field('number') hourlyEur!: number;
}

const app = await testKit.app({
  classes: [OrmTypeormHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Bike).native({ synchronize: true }).attach();
  },
});
const bikes = typeorms.get().repository(Bike);
await bikes.save([
  { model: 'Trail Blazer', kind: 'mtb', hourlyEur: 9 },
  { model: 'City Glide', kind: 'city', hourlyEur: 6 },
  { model: 'Volt City', kind: 'e-bike', hourlyEur: 11 },
]);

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
    level: 'beginner',
    label: 'Columns from `@Field`, and from the validators',
    summary:
      'One class is the DTO of the API, the type of the validators and the entity of the ORM. The adapter reads its `@Field`s: the type gives the column (`string` a text, `leyyo.core.Integer` an integer, `number` a double, a union of literals an enum (TypeORM’s `simple-enum` on SQLite), a `List` or a DTO class JSON (`simple-json`), `date` a `datetime`), `undefined` or `null` in the type makes it nullable, and the validators give their limits (`@MaxLength(40)` a `varchar(40)`). The table is the class name in snake_case unless the entity decorator names it. A type name the platform does not know (`text`, `integer`) is read as `unknown`, so a field takes the platform’s names: `string`, `leyyo.core.Integer`, `number`, `boolean`, `date`.',
    examples: [
      {
        id: 'orm-fields',
        title: 'The table TypeORM made',
        intro: 'Read back from SQLite after the start; `synchronize` made it from the `@Field`s.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { Index, OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorms } from '@leyyo/orm-typeorm';
import { MaxLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test';

@TypeormEntity()
class RentalShop {
  @Field('leyyo.core.Integer') @PrimaryKey({ generated: 'increment' }) id!: number;
  @Field('string') @MaxLength(40) @Index({ isUnique: true }) name!: string;
  @Field("'open' | 'closed'") state!: 'open' | 'closed';
  @Field('leyyo.core.Integer | undefined') docks?: number;
  @Field('List<string>') tags!: string[];
  @Field('date') openedAt!: Date;
}

const app = await testKit.app({
  classes: [OrmTypeormHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(RentalShop).native({ synchronize: true }).attach();
  },
});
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
    level: 'beginner',
    label: 'Drizzle: its typed schema, on a shared connection',
    summary:
      'Drizzle keeps its schema as it is: tables written in TypeScript, which type every query. The adapter runs it on a connection of Leyyo’s SQL driver: an attached connection with the same parameters is shared (one pool, one set of limits), or the adapter opens its own. On PostgreSQL it runs on the pool of `@leyyo/sql-postgres`, on MySQL on that of `@leyyo/sql-mysql`, on SQLite on the `node:sqlite` of `@leyyo/sql-sqlite` through a proxy, holding the one connection for each statement and each transaction. The tables are made with Drizzle Kit or SQL, never by the adapter.',
    examples: [
      {
        id: 'orm-drizzle',
        title: 'Drizzle on the SQLite connection the service already has',
        intro: 'A typed query of Drizzle.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { OrmDrizzle, OrmDrizzleHost, drizzle, drizzles, sqlite } from '@leyyo/orm-drizzle';
import { testKit } from '@leyyo/test';

const bikes = sqlite.sqliteTable('bikes', {
  id: sqlite.integer().primaryKey({ autoIncrement: true }),
  model: sqlite.text().notNull(),
  hourlyEur: sqlite.integer('hourly_eur').notNull(),
});

const app = await testKit.app({
  classes: [SqlHost, OrmDrizzleHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    OrmDrizzle.create().configure('sqlite', { file: ':memory:' }).schema({ bikes }).attach(); // the same parameters: shared
  },
});
await sqls.get().execute('CREATE TABLE bikes (id INTEGER PRIMARY KEY AUTOINCREMENT, model TEXT NOT NULL, hourly_eur INTEGER NOT NULL)');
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
await app.stop(); // hide`,
      },
      {
        id: 'orm-drizzle-shared',
        title: 'One connection for both',
        intro: 'The pool of SQL has one connection; what Drizzle wrote is there.',
        kind: 'run',
        logs: false,
        code: `import { SqlHost, sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { OrmDrizzle, OrmDrizzleHost, drizzle, drizzles, sqlite } from '@leyyo/orm-drizzle';
import { testKit } from '@leyyo/test';

const bikes = sqlite.sqliteTable('bikes', {
  id: sqlite.integer().primaryKey({ autoIncrement: true }),
  model: sqlite.text().notNull(),
  hourlyEur: sqlite.integer('hourly_eur').notNull(),
});

const app = await testKit.app({
  classes: [SqlHost, OrmDrizzleHost],
  setup: () => {
    SqlSqlite.create().configure({ file: ':memory:' }).attach();
    OrmDrizzle.create().configure('sqlite', { file: ':memory:' }).schema({ bikes }).attach(); // the same parameters: shared
  },
});
await sqls.get().execute('CREATE TABLE bikes (id INTEGER PRIMARY KEY AUTOINCREMENT, model TEXT NOT NULL, hourly_eur INTEGER NOT NULL)');
const db = drizzles.get().native;
await db.insert(bikes).values([
  { model: 'Trail Blazer', hourlyEur: 9 },
  { model: 'City Glide', hourlyEur: 6 },
  { model: 'Volt City', hourlyEur: 11 },
]);

out('connections', sqls.list().map((connection) => connection.name));

const { rows } = await sqls.get().execute('SELECT model FROM bikes ORDER BY id');
out('rows', rows);
await app.stop(); // hide`,
      },
    ],
    nest: 'Drizzle on a pool created by hand beside the one the rest of the service uses.',
  },
  {
    id: 'sequelize',
    level: 'expert',
    label: 'Sequelize, with models from `@Field`',
    summary:
      'Sequelize defines its models from the `@Field`s of a class too, with `@SequelizeModel`, `@PrimaryKey`, `@Index` and the associations (`@BelongsTo`, `@HasMany`, `@HasOne`, `@BelongsToMany`). `model(Class)` is Sequelize’s model, with its own queries and operators (`sequelize.Op`). The connection’s settings come from Leyyo’s SQL driver of the type; on SQLite Sequelize runs on `sqlite3`, which the adapter installs.',
    examples: [
      {
        id: 'orm-sequelize',
        title: 'Shops and their bikes',
        intro:
          'Two models and a `BelongsTo`; `sync()` makes the tables here, a migration does in production.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { BelongsTo, OrmSequelize, OrmSequelizeHost, PrimaryKey as Key, SequelizeModel, sequelize, sequelizes } from '@leyyo/orm-sequelize';
import { testKit } from '@leyyo/test';

@SequelizeModel('shops')
class Shop {
  @Field('leyyo.core.Integer') @Key({ generated: 'increment' }) id!: number;
  @Field('string') name!: string;
}

@SequelizeModel('bikes')
class Bike {
  @Field('leyyo.core.Integer') @Key({ generated: 'increment' }) id!: number;
  @Field('string') model!: string;
  @Field('number') hourlyEur!: number;
  @Field('leyyo.core.Integer | undefined') shopId?: number;
  @Field('unknown | undefined') @BelongsTo(() => Shop, { foreignKey: 'shopId' }) shop?: unknown;
}

const app = await testKit.app({
  classes: [OrmSequelizeHost],
  setup: () => {
    OrmSequelize.create().configure('sqlite', { file: ':memory:' }).models(Shop, Bike).attach();
  },
});
const db = sequelizes.get();
await db.native.sync();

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
    id: 'pairs-search',
    level: 'expert',
    label: 'Pairs and search, on every adapter',
    summary:
      "A list page needs pairs for its pickers (`{ id, name, icon, color, url }`, the shape every Leyyo front end reads) and a search over the records. The adapters give both the way entity-mono does: `@InPair()` names the field of a pair, `@Search('high' | 'middle')` puts a field into the index of an engine of `@leyyo/search`, and `.search()` attaches the engine. The adapter writes every saved or removed entity into the index (after the commit where the ORM tells it), `pairs` answers a page in the shape of the list endpoints, `pairsOf` the pairs of some ids in their order, `search` the full search, and `reindex` writes every row again after a bulk change the hooks did not see. A failure of the engine is logged, never thrown to the writer whose row is already written. The engine is opened before the adapter makes its indexes: today the host of an adapter does not wait for `SearchHost` at the start, so the example opens the engine first.",
    examples: [
      {
        id: 'orm-pairs-search',
        title: 'A bike picker',
        intro:
          'TypeORM on SQLite, the memory search engine of `@leyyo/search`; the picker types "trail".',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { InPair, Search } from '@leyyo/orm';
import { SearchHost, SearchMemory } from '@leyyo/search';
import { OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test';

@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer') @PrimaryKey({ generated: 'increment' }) id!: number;
  @Field('string') @InPair() @Search('high') model!: string;
  @Field("'city' | 'mtb' | 'e-bike'") @Search('middle') kind!: 'city' | 'mtb' | 'e-bike';
}

const engine = SearchMemory.configure({}).attach();
await engine.connect(); // opened before the start (see the summary)
const app = await testKit.app({
  classes: [OrmTypeormHost, SearchHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Bike).native({ synchronize: true }).search().attach();
  },
});
const db = typeorms.get();
await db.repository(Bike).save([
  { model: 'Trail Blazer', kind: 'mtb' },
  { model: 'Volt Trail', kind: 'e-bike' },
  { model: 'City Glide', kind: 'city' },
]);

const page = await db.pairs(Bike, { query: 'trail', offset: 0, limit: 10 });
out('page', page);
await app.stop(); // hide`,
      },
      {
        id: 'orm-pairs-of',
        title: 'The pairs of some ids',
        intro: 'In the order of the ids, as a form shows the bikes it holds.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { InPair, Search } from '@leyyo/orm';
import { SearchHost, SearchMemory } from '@leyyo/search';
import { OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test';

@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer') @PrimaryKey({ generated: 'increment' }) id!: number;
  @Field('string') @InPair() @Search('high') model!: string;
  @Field("'city' | 'mtb' | 'e-bike'") @Search('middle') kind!: 'city' | 'mtb' | 'e-bike';
}

const engine = SearchMemory.configure({}).attach();
await engine.connect(); // opened before the start (see the summary)
const app = await testKit.app({
  classes: [OrmTypeormHost, SearchHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Bike).native({ synchronize: true }).search().attach();
  },
});
const db = typeorms.get();
await db.repository(Bike).save([
  { model: 'Trail Blazer', kind: 'mtb' },
  { model: 'Volt Trail', kind: 'e-bike' },
  { model: 'City Glide', kind: 'city' },
]);

const pairs = await db.pairsOf(Bike, ['3', '1']);
out('pairs', pairs);
await app.stop(); // hide`,
      },
      {
        id: 'orm-search',
        title: 'A search over the bikes',
        intro: 'The filter of a list page, answered by the engine.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { InPair, Search } from '@leyyo/orm';
import { SearchHost, SearchMemory } from '@leyyo/search';
import { OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test';

@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer') @PrimaryKey({ generated: 'increment' }) id!: number;
  @Field('string') @InPair() @Search('high') model!: string;
  @Field("'city' | 'mtb' | 'e-bike'") @Search('middle') kind!: 'city' | 'mtb' | 'e-bike';
}

const engine = SearchMemory.configure({}).attach();
await engine.connect(); // opened before the start (see the summary)
const app = await testKit.app({
  classes: [OrmTypeormHost, SearchHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Bike).native({ synchronize: true }).search().attach();
  },
});
const db = typeorms.get();
await db.repository(Bike).save([
  { model: 'Trail Blazer', kind: 'mtb' },
  { model: 'Volt Trail', kind: 'e-bike' },
  { model: 'City Glide', kind: 'city' },
]);

const found = await db.search(Bike, { where: [{ name: 'kind', op: 'eq', values: ['e-bike'] }] });
out('models', found.items.map((bike) => bike.model));
await app.stop(); // hide`,
      },
    ],
    nest: 'Pickers and search written per entity: a query for the names, a search engine fed by hand.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'Errors as the classes of SQL',
    summary:
      "Every ORM throws its own errors: Prisma’s `P2002`, Sequelize’s `UniqueConstraintError`, MikroORM’s classes, MongoDB’s `11000`, TypeORM’s `QueryFailedError` around the driver’s error. Each adapter’s `mapError(e)` turns them (a taken key: TypeORM’s `QueryFailedError` becomes `SqlDuplicateError`, 409) into the classes of `@leyyo/sql` (`SqlDuplicateError`, `SqlIntegrityError`, `SqlDeadlockError`, `SqlUnavailableError`, `SqlTimeoutError`), from the ORM’s code or from the library’s error inside it mapped by the Leyyo connection; other errors stay as they are. The error carries the params its message needs: the database and the operation (`mapError(e, op?)`, `execute` by default), and what the ORM’s error tells, the failed constraint, or for a taken key of MongoDB its collection, index and key fields (never their values). A taken key also gets its `table` and its `fields` (`error.table`, `error.fields` of `SqlDuplicateError`, or `DocumentExistsError.fields` on MongoDB), never the values: Prisma’s `meta.target`, Sequelize’s `fields` (which carry the values too; only the names are kept), MongoDB’s `keyPattern`, and for an error the Leyyo connection maps, what that SQL driver reads. So a sign-up shows “this e-mail is taken” under its field with one check, `e.fields.includes('email')`, whatever ORM writes the row, and needs no async validator (the rules page tells why). When the ORM itself does not describe the duplicate, the driver under it does: SQLite’s “UNIQUE constraint failed: shops.name” gives `table` and `fields` to TypeORM on better-sqlite3, PostgreSQL’s `detail` to MikroORM (`@leyyo/orm` 2.0.19). So a handler catches the same class whatever ORM a repository uses. An instance that cannot open is `OrmUnavailableError` (503); `.optional()` lets the service start without it.",
    examples: [
      {
        id: 'orm-errors',
        title: 'A shop name taken twice',
        intro:
          'TypeORM throws its `QueryFailedError`; `mapError` makes the class of SQL of it, its message filled.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { SqlDuplicateError } from '@leyyo/sql';
import { Index, OrmTypeorm, OrmTypeormHost, PrimaryKey, TypeormEntity, typeorms } from '@leyyo/orm-typeorm';
import { testKit } from '@leyyo/test';

@TypeormEntity('shops')
class Shop {
  @Field('leyyo.core.Integer') @PrimaryKey({ generated: 'increment' }) id!: number;
  @Field('string') @Index({ isUnique: true }) name!: string;
}

const app = await testKit.app({
  classes: [OrmTypeormHost],
  setup: () => {
    OrmTypeorm.create().configure('sqlite', { file: ':memory:' }).entities(Shop).native({ synchronize: true }).attach();
  },
});
const db = typeorms.get();
await db.repository(Shop).save({ name: 'Kadikoy' });

try {
  await db.repository(Shop).insert({ name: 'Kadikoy' });
} catch (e) {
  const error = db.mapError(e);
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
    level: 'expert',
    label: 'Prisma, MikroORM and Mongoose',
    summary:
      'Prisma keeps its schema file and its generated client: the adapter gives the client the connection of `@leyyo/sql-postgres` (shared when one is attached) and `native` is the client, typed by it. MikroORM takes entities from `@Field` through its `EntitySchema`, on a shared pg pool. Mongoose takes schemas from `@Field` (with the validators’ limits as its own `maxlength`, `min`, `max`) on a store of `@leyyo/document-mongodb`, `DOCUMENT_MONGODB_*`. The three have pairs and search too (Prisma’s through its setup), the same lifecycle and the same error mapping.',
    examples: [
      {
        id: 'orm-others',
        title: 'The setup line of each',
        intro: 'In `main.ts`, and a repository each.',
        kind: 'code',
        code: `import { OrmPrisma } from '@leyyo/orm-prisma';
import { OrmMikroorm } from '@leyyo/orm-mikroorm';
import { OrmMongoose } from '@leyyo/orm-mongoose';
import { PrismaClient } from './generated/prisma/client.ts';

OrmPrisma.create().configure('postgres').client(PrismaClient).attach(); // SQL_POSTGRES_*
OrmMikroorm.create('catalog').configure('postgres').entities(Book, Author).search().attach();
OrmMongoose.create('content').configure().models(Note, User).attach(); // DOCUMENT_MONGODB_CONTENT_*

@Injectable()
class NoteService {
  @InjectPrisma() accessor prisma!: OrmPrisma<PrismaClient>;
  @InjectMongoose('content') accessor content!: OrmMongoose;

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
    level: 'expert',
    label: 'Lifecycle, health and metrics',
    summary:
      'Every instance is a connection of `@leyyo/core` in its area (`orm-typeorm`, `orm-prisma`, ...): a required one that cannot open stops the start, an optional one (`.optional()`) is logged as down once and tried again in the background. Its host opens it at bootstrap and closes it at shutdown, and it gets a non-critical health check, `orm-typeorm-<name>` (`SELECT 1`). Every query is measured by its first keyword (`select`, `insert`, ...; never the query): `typeorm_queries_total` (`connection`, `statement`, `result`) and its duration, the same for each adapter. A pool the ORM opens itself gets the time limits of Leyyo’s SQL drivers (connect and acquire 10 s, statement 5 minutes), so it is bounded like any other connection.',
    examples: [
      {
        id: 'orm-operations',
        title: 'An optional instance, and a limit of its own',
        intro: 'In `main.ts`.',
        kind: 'code',
        code: `OrmTypeorm.create('reports')
  .configure('postgres', { host, database, user, password, statementTimeoutMs: 30_000 }) // or SQL_POSTGRES_REPORTS_*
  .entities(DailyReport)
  .optional() // the service starts without it; /infra/ready says not required
  .attach();
// health: orm-typeorm-reports; metrics: typeorm_queries_total{connection="reports",statement="select",result="ok"}`,
      },
    ],
    nest: 'Health indicators and metrics written per ORM; a pool without a statement timeout unless set by hand.',
  },
  {
    id: 'moving',
    level: 'expert',
    label: 'Moving to Leyyo’s own data layer',
    summary:
      'The adapters stay thin on purpose: they keep a project running while it moves. What they do not offer belongs to Leyyo’s own data layer: the entity repositories of `@leyyo/entity` (portions, related rows kept current on write, soft delete and trash, history, the list endpoints of `pag` from one declaration) on SQL or a document store. A project moves one entity at a time: the class is already a DTO with `@Field`s, so it becomes an entity of entity-mono and its repository changes, while the other entities stay on the ORM.',
    examples: [
      {
        id: 'orm-moving',
        title: 'The same class, on the ORM and on entity-mono',
        intro: 'The fields stay; the decorator of the entity and the repository change.',
        kind: 'code',
        code: `// on the TypeORM adapter
@TypeormEntity('bikes')
class Bike {
  @Field('leyyo.core.Integer') @PrimaryKey({ generated: 'increment' }) id!: number;
  @Field('string') @InPair() @Search('high') model!: string;
}
typeorms.get().repository(Bike).find({ where: { model: 'Volt' } });

// on entity-mono: the same fields, an entity of its own, the repository of the platform
const FQN = defineNamespace('velo.fleet');

@Entity(FQN)
class Bike {
  @Field('string') id!: string;
  @Field('string') @InPair() @Search('high') model!: string;
}
// list, pairs, search, trash, history and the list endpoints from this one declaration`,
      },
    ],
    nest: 'Moving off an ORM is a rewrite of every repository at once.',
  },
  {
    id: 'own-adapter',
    principles: ['solid-o', 'dry'],
    level: 'guru',
    label: 'What an adapter is made of',
    summary:
      'Every adapter is built of the same parts of `@leyyo/orm`, so a new one (Objection, Kysely, ...) is short: `createOrmPool(kind)` for its named instances, `OrmSetup` for its setup (each method once, required ones checked at `.attach()`, `.optional()`), `ormModel.fields(Class)` for the models of the `@Field`s (each field with its `kind`, `isRequired`, `isNullable`, the literal `values` of a union, and the limits of the validators: `maxLength`, `minimum`, `maximum`; a `| null` field is nullable and not required, a type name the platform does not know is the kind `unknown`), `ormRelational.create(...)` for the entity, key, index and relation decorators under its own names, `ormInject.create(...)` for `@Inject{Adapter}`, `ormHost.open` and `.close` for the lifecycle, `ormShare.find(...)` to share an attached Leyyo connection, `ormSqlType` for `.configure(type)` and the time limits, `ormErrorMapper.map(...)` for the errors and `OrmListing` for pairs and search.',
    examples: [
      {
        id: 'orm-own-adapter',
        title: 'What `ormModel.fields` gives an adapter',
        intro:
          'The model of a class, from which an adapter builds its schema; `note` has a type name the platform does not know.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { ormModel } from '@leyyo/orm';
import { Max, MaxLength, Min } from '@leyyo/rule-validator';

class Rental {
  @Field('string') @MaxLength(36) id!: string;
  @Field('leyyo.core.Integer') @Min(1) @Max(12) hours!: number;
  @Field("'open' | 'closed'") state!: 'open' | 'closed';
  @Field('date | null') endedAt!: Date | null;
  @Field('List<string>') stops!: string[];
  @Field('text') note!: string; // not a type of the platform
}

const fields = ormModel.fields(Rental);
out('kinds', fields.map((field) => \`\${field.name}: \${field.kind}\${field.isNullable ? ' | null' : ''}\`));

const hours = fields.find((field) => field.name === 'hours')!;
out('hours', { minimum: hours.minimum, maximum: hours.maximum, isRequired: hours.isRequired });`,
      },
    ],
    nest: 'Each ORM integration written from scratch, with its own module, configuration and error filter.',
  },
];
