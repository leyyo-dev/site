/**
 * The portions and pairs page (`/portions-and-pairs/`): how `@leyyo/entity` stores a relation (a
 * portion: ids only, nested by `inPortion`) and shows it (a pair: the display shape, filled at the
 * read), why that needs no join and no N+1, how a portion follows its source (`current`) or keeps
 * the past (`historical`), what a view shows of a source that is gone, and pairs from another
 * service. The examples run on `MemoryEntityStore` of `@leyyo/entity/testing`, one process each
 * (`npm run examples:generate portions`, `isolate`); outputs in `portions.generated.json`. The page
 * draws them `natural` (`src/components/natural.ts`): `out('label', expr);` is shown as
 * `console.log(expr);`, and the store, the caller and the repositories with their first records are
 * hidden lines (`// hide-start` … `// hide-end`), told in the page's intro.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The entities of every example: a country, a brand of it, a bike of a brand, a sale of a bike. */
const MODEL = `// src/catalog/catalog.entities.ts
const CATALOG = defineNamespace('velo.catalog');

@Entity(CATALOG, { mode: 'current' })
class Country {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('unknown') @I18n() @InPair('name') name!: Record<string, string>;
  @Field('leyyo.core.PlainText') @InPair('icon') flag!: string;
}

@Entity(CATALOG, { mode: 'current' })
class Brand {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') title!: string;
  // inPortion: whoever stores a brand stores its country's id with it
  @Field('object') @Relation(() => Country, { inPortion: true }) country!: { id: string };
}

// src/fleet/bike.entity.ts
const FLEET = defineNamespace('velo.fleet');

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') frameNo!: string; // what a pair of a bike calls its name
  // the caller sends { id }; the brand's country comes along, since Brand marks it inPortion
  @Field('object') @Relation(() => Brand, { inPortion: true }) @Filterable() brand!: { id: string };
}`;

const REPOS = `// hide-start
const countries = new (class extends Repo<Country> { constructor() { super(Country, { collection: 'countries', ids: 'given' }); } })();
const brands = new (class extends Repo<Brand> { constructor() { super(Brand, { collection: 'brands', ids: 'given' }); } })();
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })();
await countries.insert({ id: 'IT', name: { en: 'Italy', tr: 'İtalya' }, flag: 'it.svg' });
await countries.insert({ id: 'DK', name: { en: 'Denmark', tr: 'Danimarka' }, flag: 'dk.svg' });
await brands.insert({ id: 'corvelli', title: 'Corvelli', country: { id: 'IT' } });
await brands.insert({ id: 'nordvind', title: 'Nordvind', country: { id: 'DK' } });
// hide-end`;

const IMPORTS = `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Filterable, I18n, InPair, Relation, Repo } from '@leyyo/entity';
// hide-start
import { entityContext } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
// hide-end`;

const SETUP = `await MemoryEntityStore.create().attach().connect(); // hide
let language = 'en'; // hide
entityContext.use({ user: () => 'u-emma', language: () => language, isolation: { tenant: () => 'velo-istanbul' } }); // hide`;

/**
 * The rental screen of the section `join-or-portions`: five entities around a rental. The same
 * model and records ran on PostgreSQL 16 for the SQL of `ISSUED_SQL`.
 */
const RENTAL_MODEL = `// src/entities.ts: the five entities around a rental, in three namespaces
const CATALOG = defineNamespace('velo.catalog');
const FLEET = defineNamespace('velo.fleet');
const RENTALS = defineNamespace('velo.rentals');

@Entity(CATALOG, { mode: 'current' })
class BikeModel {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') name!: string;
}

@Entity(CATALOG, { mode: 'current' })
class Accessory {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') name!: string;
}

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Station {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') name!: string;
}

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') frameNo!: string;
  @Field('object') @Relation(() => BikeModel, { inPortion: true }) model!: { id: string };
  @Field('object') @Relation(() => Station, { inPortion: true }) station!: { id: string };
}

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Rider {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') fullName!: string;
}

@Entity(RENTALS, { isolation: ['tenant'], mode: 'current' })
class Rental {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() status!: string;
  @Field('object') @Relation(() => Bike) @Filterable() bike!: { id: string };
  @Field('object') @Relation(() => Rider) rider!: { id: string };
  @Field('object[]') @Relation(() => Accessory, { isMany: true }) extras!: { id: string }[];
}`;

const RENTAL_REPOS = `// hide-start
const repo = <T,>(entity: new () => T, collection: string) => new (class extends Repo<T> { constructor() { super(entity, { collection, ids: 'given' }); } })();
const models = repo(BikeModel, 'bike_models');
const accessories = repo(Accessory, 'accessories');
const stations = repo(Station, 'stations');
const bikes = repo(Bike, 'bikes');
const riders = repo(Rider, 'riders');
const rentals = repo(Rental, 'rentals');
await models.insert({ id: 'rondine', name: 'Corvelli Rondine' });
await models.insert({ id: 'fjord', name: 'Nordvind Fjord' });
await accessories.insert({ id: 'helmet', name: 'Helmet' });
await accessories.insert({ id: 'child-seat', name: 'Child seat' });
await accessories.insert({ id: 'lock', name: 'D-lock' });
await stations.insert({ id: 'kadikoy', name: 'Kadıköy Pier' });
await stations.insert({ id: 'besiktas', name: 'Beşiktaş Square' });
await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', model: { id: 'rondine' }, station: { id: 'kadikoy' } });
await bikes.insert({ id: 'VX-1043', frameNo: 'VX-1043', model: { id: 'rondine' }, station: { id: 'kadikoy' } });
await bikes.insert({ id: 'NV-7', frameNo: 'NV-7', model: { id: 'fjord' }, station: { id: 'kadikoy' } });
await bikes.insert({ id: 'NV-8', frameNo: 'NV-8', model: { id: 'fjord' }, station: { id: 'besiktas' } });
await riders.insert({ id: 'r-emma', fullName: 'Emma Lind' });
await riders.insert({ id: 'r-deniz', fullName: 'Deniz Kaya' });
await riders.insert({ id: 'r-ali', fullName: 'Ali Demir' });
await rentals.insert({ id: 'R-1', status: 'open', bike: { id: 'VX-1042' }, rider: { id: 'r-emma' }, extras: [{ id: 'helmet' }, { id: 'lock' }] });
await rentals.insert({ id: 'R-2', status: 'open', bike: { id: 'VX-1043' }, rider: { id: 'r-deniz' }, extras: [{ id: 'helmet' }, { id: 'child-seat' }, { id: 'lock' }] });
await rentals.insert({ id: 'R-3', status: 'open', bike: { id: 'NV-7' }, rider: { id: 'r-ali' }, extras: [] });
await rentals.insert({ id: 'R-4', status: 'open', bike: { id: 'NV-8' }, rider: { id: 'r-emma' }, extras: [{ id: 'helmet' }] });
await rentals.insert({ id: 'R-5', status: 'closed', bike: { id: 'VX-1042' }, rider: { id: 'r-deniz' }, extras: [{ id: 'lock' }] });
// hide-end`;

/**
 * The open rentals at Kadıköy Pier as a relational schema reads them: the query a developer writes
 * by hand, run on PostgreSQL 16 against tables of the same records (`rental_extras` for the many
 * relation). It answered 6 rows for 3 rentals.
 */
export const JOIN_SQL = `SELECT r.id, ri.full_name AS rider, b.frame_no, m.name AS model, s.name AS station, a.name AS extra
FROM rentals r
JOIN riders ri ON ri.id = r.rider_id
JOIN bikes b ON b.id = r.bike_id
JOIN bike_models m ON m.id = b.model_id
JOIN stations s ON s.id = b.station_id
LEFT JOIN rental_extras x ON x.rental_id = r.id
LEFT JOIN accessories a ON a.id = x.accessory_id
WHERE r.status = $1 AND s.id = $2
ORDER BY r.id, a.name
-- $1 = 'open', $2 = 'kadikoy'`;

/** The 6 rows the join answered, as psql prints them. */
export const JOIN_ROWS = ` id  |   rider    | frame_no |      model       |   station    |   extra
-----+------------+----------+------------------+--------------+------------
 R-1 | Emma Lind  | VX-1042  | Corvelli Rondine | Kadıköy Pier | D-lock
 R-1 | Emma Lind  | VX-1042  | Corvelli Rondine | Kadıköy Pier | Helmet
 R-2 | Deniz Kaya | VX-1043  | Corvelli Rondine | Kadıköy Pier | Child seat
 R-2 | Deniz Kaya | VX-1043  | Corvelli Rondine | Kadıköy Pier | D-lock
 R-2 | Deniz Kaya | VX-1043  | Corvelli Rondine | Kadıköy Pier | Helmet
 R-3 | Ali Demir  | NV-7     | Nordvind Fjord   | Kadıköy Pier |
(6 rows)`;

/**
 * The statements `rentals.list(...)` and `rentals.views(...)` sent for the same read, on
 * `@leyyo/entity-postgres` 2.0.15 and PostgreSQL 16: captured from the `pg` driver (8.23.1) by
 * wrapping `Client.prototype.query` around the run, verbatim, in the order they were sent. The
 * schema of the run was `velo_portions`.
 */
export const ISSUED_SQL = `-- rentals.list(...): the page and its total, sent together
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_portions"."rentals" d WHERE ((d."value" #> '{tenant,id}') = $1::jsonb) AND ((d."value" #> '{_revision}') IS NOT NULL) AND ((d."value" #> '{_trashId}') IS NULL) AND ((d."value" #> '{status}') = $2::jsonb) AND ((d."value" #> '{bike,station,id}') = $3::jsonb) ORDER BY (d."value" #> '{id}') ASC NULLS FIRST LIMIT 20 OFFSET 0
-- params: ["\\"velo-istanbul\\"","\\"open\\"","\\"kadikoy\\""]
SELECT COUNT(*) AS n FROM "velo_portions"."rentals" d WHERE ((d."value" #> '{tenant,id}') = $1::jsonb) AND ((d."value" #> '{_revision}') IS NOT NULL) AND ((d."value" #> '{_trashId}') IS NULL) AND ((d."value" #> '{status}') = $2::jsonb) AND ((d."value" #> '{bike,station,id}') = $3::jsonb)
-- params: ["\\"velo-istanbul\\"","\\"open\\"","\\"kadikoy\\""]

-- rentals.views(page.items): one read by key per target entity, all sent at once
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_portions"."bikes" d WHERE d."key" IN ($1, $2, $3)
-- params: ["velo-istanbul::VX-1042","velo-istanbul::VX-1043","velo-istanbul::NV-7"]
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_portions"."bike_models" d WHERE d."key" IN ($1, $2)
-- params: ["rondine","fjord"]
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_portions"."stations" d WHERE d."key" = $1
-- params: ["velo-istanbul::kadikoy"]
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_portions"."accessories" d WHERE d."key" IN ($1, $2, $3)
-- params: ["helmet","lock","child-seat"]
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_portions"."riders" d WHERE d."key" IN ($1, $2, $3)
-- params: ["velo-istanbul::r-emma","velo-istanbul::r-deniz","velo-istanbul::r-ali"]`;

/** The same read again, right after, in the same process: the pairs came from its pair cache. */
export const ISSUED_AGAIN_SQL = `-- rentals.list(...): as before
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_portions"."rentals" d WHERE ... LIMIT 20 OFFSET 0
SELECT COUNT(*) AS n FROM "velo_portions"."rentals" d WHERE ...
-- rentals.views(page.items): no statement; every pair was in the pod's pair cache`;

export const PORTIONS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'portion',
    level: 'build',
    label: 'A portion: what is stored',
    summary:
      'A relation goes in as `{ id }` and is stored as a portion: the id of the related record and the ids of what that record marks `inPortion`, nested as deep as the marks go, and nothing else: no name, no text, no number. The repository reads them from the source at the write, so the caller sends one id and the record keeps the whole chain (a bike keeps its brand and the brand’s country). Every entity has one portion shape, the same wherever it is stored, checked when the entity is defined.',
    examples: [
      {
        id: 'portions-stored',
        title: 'Add a bike by its brand, get the country for free',
        intro:
          'The fleet app has one dropdown, the brand, and nobody wants to pick a country as well. The repository looks the brand up when the bike is written and stores the country’s id with it, because `Brand` marks its country `inPortion`.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

// src/fleet/bike.service.ts: what the "add bike" form sends
const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });
out('bike.brand', bike.brand); // ids only: no name to go stale`,
      },
    ],
    nest: 'A foreign key (`brandId`), with the brand’s country one more join away; or a copy of the brand’s name in the bike that goes stale when the brand is renamed.',
  },
  {
    id: 'no-join',
    level: 'build',
    label: 'Why no join is needed',
    summary:
      'Since the chain of ids is in the record, a list filters, sorts and groups by it in one query on one collection: "the bikes of Italian brands" is a condition on `brand.country.id`, with no join and no second query, on every store, a document store as well as SQL. That is the reason a portion holds ids and not names: an id never changes, so what is stored is never stale, and `leyyo run entity.schema` indexes the relation\u2019s own id (`brand.id`); a deeper path (`brand.country.id`) is read from the same record, without an index of its own.',
    examples: [
      {
        id: 'portions-filter',
        title: 'The Italian bikes for the spring campaign',
        intro:
          'Marketing wants a “ride Italian” week and asks which bikes qualify. The country is two relations away (bike → brand → country), and still it is one condition on the bikes, since the country’s id is stored in each bike.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}
// hide-start
await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });
await bikes.insert({ id: 'NV-7', frameNo: 'NV-7', brand: { id: 'nordvind' } });
await bikes.insert({ id: 'VX-1043', frameNo: 'VX-1043', brand: { id: 'corvelli' } });
// hide-end

// src/campaigns/campaign.service.ts
const italian = await bikes.list({ where: [{ name: 'brand.country.id', op: 'eq', values: ['IT'] }] });
out('frame numbers', italian.items.map((bike) => bike.frameNo));`,
      },
    ],
    nest: 'A join of bikes, brands and countries, or a query of the brands of Italy first and an `IN` of their ids; with the brands in another service, a call to it before every list.',
  },
  {
    id: 'pair',
    level: 'build',
    label: 'A pair: what is shown',
    summary:
      'A pair is how a record is shown inside another: `{ id, name, icon?, color?, bgColor?, url? }`, the same keys for every entity, so a front end draws every relation, picker and suggestion with one component. `@InPair(key)` says which field fills a key (an `@I18n` field gives `name` in the caller’s language). Pairs are never stored: `views` (`viewOf` for one record) fills every portion of a list with its pair at the read, nested levels too, with one read per target entity for the whole list, never one per record (no N+1). So a renamed brand shows its new name at once, in every record that stores it, and nothing is rewritten. `pairs(ids)` gives the pairs of some records, for a picker. A list that asks for `?fields=brand` gets the portion filled with its pair as usual; a path below it (`fields=brand.country.id`) sends the stored ids as they are, without pairs, since the cut portion has no id of its own to name. A pair can carry the values of its use in one record too: `PairWrap<T, E>` of `@leyyo/entity-types` (since 2.0.21) is `{ pair: T, custom?: E }`, the pair of the target and the fields that belong to this one link, never to the target itself (the caption of a manual on this bike, the role of a person on this project). A field of the target itself extends the pair instead; a field of its use goes into `custom`. `FileWrap` of `@leyyo/file-types` is the first user: a file with its caption in one record (`/entity/#files`).',
    examples: [
      {
        id: 'portions-pairs',
        title: 'The bike page, in Turkish, after a rebrand',
        intro:
          'Half of the Istanbul riders use the app in Turkish, and last week Corvelli renamed itself Corvelli Bici. Neither needed a migration: the bike stores ids, and its page is filled at every read, in the language of whoever asks.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}
const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } }); // hide

// src/fleet/bike.controller.ts: GET /bikes/VX-1042
const view = await bikes.viewOf(bike);
out('view.brand', view['brand']);

language = 'tr'; // the next rider asks with Accept-Language: tr
const turkish = await bikes.viewOf(bike);
out('turkish.brand', turkish['brand']);

// src/catalog/brand.service.ts: the rebrand, one write to the brand and none to its bikes
await brands.update('corvelli', { title: 'Corvelli Bici' });
const after = await bikes.viewOf(bike);
out('after.brand.name', (after['brand'] as { name: string }).name);`,
      },
      {
        id: 'portions-pairs-fields',
        title: 'A brand picker, and a list that asks for less',
        intro:
          'The front end has one component for every relation, picker and suggestion, since every pair has the same keys. The picker asks for the brands’ pairs; the bike list on a slow phone asks only for `?fields=brand`, and a report only for the country’s id below it.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}
const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } }); // hide

// src/catalog/brand.controller.ts: the options of the brand picker
const options = await brands.pairs(['corvelli', 'nordvind']);
out('options', options);

// src/fleet/bike.controller.ts: GET /bikes?fields=brand, the portion still gets its pair
const [lean] = await bikes.views([bikes.pick(bike, bikes.selectOf('brand', 'list'))]);
out('lean', lean);

// GET /bikes?fields=brand.country.id: a path below it, so the stored ids as they are
const [ids] = await bikes.views([bikes.pick(bike, bikes.selectOf('brand.country.id', 'list'))]);
out('ids', ids);`,
      },
    ],
    nest: 'A select of the name per relation, a DTO per shape, and a name copied into the record or read again per row.',
  },
  {
    id: 'join-or-portions',
    level: 'scale',
    label: 'A join next to portions: the SQL of both',
    summary:
      'The screen of open rentals at Kadıköy Pier needs five related entities together: each rental with its rider, its bike, the bike’s model and station, and its extras (a many relation: helmet, lock, child seat). A relational schema answers it with one statement of six joins. A repository answers it with a list of the rentals, filtered on the station id their portions store, and one read by key per target entity to fill the pairs. Both ran on PostgreSQL 16 with the same records (5 rentals, 3 of them open at Kadıköy Pier); the SQL of each, and what it costs, follows the example. It is the trade the top of the page describes: no join and the same code on every store, paid for with a copy of ids that a worker keeps current.',
    examples: [
      {
        id: 'portions-join-rentals',
        title: 'The station manager’s screen: open rentals at Kadıköy Pier',
        intro:
          'The manager at Kadıköy Pier wants one screen: who has which bike, which model, and what they took along. Below are the entities as a developer declares them, and the read behind the screen; hidden lines create the repositories and the records (2 models, 3 accessories, 2 stations, 4 bikes, 3 riders and 5 rentals).',
        kind: 'run',
        logs: false,
        code: `${IMPORTS.replace('I18n, ', '')}

${RENTAL_MODEL}

${SETUP}
${RENTAL_REPOS}

// src/rentals/station-screen.service.ts
const page = await rentals.list({
  where: [
    { name: 'status', op: 'eq', values: ['open'] },
    { name: 'bike.station.id', op: 'eq', values: ['kadikoy'] }, // the station's id is stored in each rental
  ],
  orderBy: [{ name: 'id', direction: 'asc' }],
});
const rows = await rentals.views(page.items); // one read per target entity, for the whole page

const screen = rows.map(({ id, rider, bike, extras }) => ({ id, rider, bike, extras }));
out('screen', screen);`,
      },
    ],
    nest: 'The join of the first box, written in a repository method or emitted by the ORM: TypeORM’s `relations` option loads relations with LEFT JOINs by default, so `find({ relations: { rider: true, bike: { model: true, station: true }, extras: true } })` reads the same multiplied rows and folds them back into entities.',
  },
  {
    id: 'current-historical',
    level: 'scale',
    label: 'Current or historical: when the source changes',
    summary:
      'The ids of a portion can change: a brand moves to another country. Each relation says what its owners do: `current` follows the source (a bike shows its brand’s country of today), `historical` keeps it as it was written (a sale keeps the brand’s country of the day it was sold, which is what its invoice and its taxes were based on). A change of a portion leaves `{entity}.portion-changed` in the outbox, and `EntityWorker` rewrites the records that store it on a `current` path, in the background, batch by batch; a `historical` path is never touched. The entity gives the default (facts `historical`, master data `current`), a field overrides it. On this page the worker runs as a handler of an `OutboxRelay`, which a service runs in the background and the example drains by hand.',
    examples: [
      {
        id: 'portions-current',
        title: 'Corvelli moves to Denmark: the bike follows, last year’s sale does not',
        intro:
          'Corvelli was bought by a Danish group, and the catalog team moved it. The fleet should show Denmark from now on, but the sale of last spring was an Italian bike, and its invoice must keep saying so.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS.replace('Relation, Repo }', 'OutboxRelay, Relation, Repo, EntityWorker }')}
import { drainOutbox } from '@leyyo/entity/testing'; // hide

${MODEL}

// src/sales/sale.entity.ts: a sale is a fact, so it keeps what was true that day
const SALES = defineNamespace('velo.sales');

@Entity(SALES, { isolation: ['tenant'], mode: 'historical' })
class Sale {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('object') @Relation(() => Brand) brand!: { id: string };
}

${SETUP}
${REPOS}
const sales = new (class extends Repo<Sale> { constructor() { super(Sale, { collection: 'sales', ids: 'given' }); } })(); // hide
// src/main.ts: the relay hands the outbox to the worker, in the background
const relay = new OutboxRelay({ handlers: [new EntityWorker()] });
// hide-start
await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });
await sales.insert({ id: 'S-1', brand: { id: 'corvelli' } });
await drainOutbox(relay);
// hide-end

// src/catalog/brand.service.ts
await brands.update('corvelli', { country: { id: 'DK' } });
await drainOutbox(relay); // hide

const bike = await bikes.get('VX-1042');
out('bike.brand', bike.brand); // rewritten by the worker

const sale = await sales.get('S-1');
out('sale.brand', sale.brand); // never touched`,
      },
    ],
    nest: 'No such choice: a join always shows today’s value, and keeping the past means copying the values into the fact by hand.',
  },
  {
    id: 'gone',
    level: 'scale',
    label: 'A source that is gone',
    summary:
      "A view never fails because of a relation: a source that was removed, is in the trash, or cannot be read right now shows as `{ id, name: '?id' }`, so the record keeps its relation on screen and a list never breaks. A view never tells a deleted source from one that never existed; inside the service the repository still knows. Going in it is the other way: a write that names a source that does not exist fails with `RelationNotFoundError`. What an owner does when its source is trashed is the relation’s `onDelete`: `keep` (the default), `mark`, or `cascade` (a part of it goes with it), done by `EntityWorker`.",
    examples: [
      {
        id: 'portions-gone',
        title: 'A brand removed by mistake, and a brand nobody made',
        intro:
          'Someone in the catalog team removed Corvelli while cleaning up, and the fleet list kept working: the bike shows its brand as `?corvelli` until someone puts it back. Going in it is strict: a bike with a typo for a brand is refused.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS.replace('Relation, Repo }', 'Relation, RelationNotFoundError, Repo }')}

${MODEL}

${SETUP}
${REPOS}
const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } }); // hide

// src/catalog/brand.service.ts: the clean-up
await brands.remove('corvelli');

// src/fleet/bike.controller.ts: GET /bikes/VX-1042 still answers
const view = await bikes.viewOf(bike);
out('view.brand', view['brand']);

// POST /bikes with a brand that does not exist
try {
  await bikes.insert({ id: 'VX-9', frameNo: 'VX-9', brand: { id: 'rondine' } }); // a model's id, typed as a brand
} catch (e) {
  if (e instanceof RelationNotFoundError) out('error', e.message);
}`,
      },
    ],
    nest: 'A relation that comes back `null` or `undefined`, and a front end that breaks on it.',
  },
  {
    id: 'writers',
    level: 'scale',
    label: 'Who wrote: pairs without a portion',
    summary:
      "`createdBy` and `updatedBy` are relations too, to users and clients of other services, but they break the portion rule on purpose: a portion is kept current by a worker when its source changes, and these ids sit in every record of every entity, so they are stored as plain ids (`{ user, client, actor, kind, source }`) and named only when read. `views` turns `user`, `actor` and `client` into pairs: the users through `users.hook(...)` (the users service), the clients through `clients.hook(...)` (the OIDC service), one ask per hook for all the records of an answer, like the pairs of a portion. A pair the hook gave is kept 10 minutes in the process; an id it did not know is asked again next time. Without a hook a part is `{ id, name: id }`; an unknown id or a failing hook is `{ id, name: '?id' }`, the same mark as a source that is gone. Events and history keep the ids.",
    examples: [
      {
        id: 'portions-writers',
        title: '“Who added this bike?”',
        intro:
          'The fleet list got a “created by” column. Three bikes were added by Emma (`u-emma`), Deniz (`u-deniz`) and a colleague who has since left (`u-left`). The users service names them through a hook, asked once for the whole list; here the hook is a small map that knows the first two.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS.replace('Relation, Repo }', 'Relation, Repo, users }')}

${MODEL}

// hide-start
await MemoryEntityStore.create().attach().connect();
let user = 'u-emma';
entityContext.use({ user: () => user, language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
${REPOS.replace('// hide-start\n', '').replace('\n// hide-end', '')}
for (const [id, by] of [['VX-1042', 'u-emma'], ['VX-1043', 'u-deniz'], ['NV-7', 'u-left']] as const) {
  user = by;
  await bikes.insert({ id, frameNo: id, brand: { id: id.startsWith('NV') ? 'nordvind' : 'corvelli' } });
}
// hide-end
// src/main.ts: the users service names user ids (a map here)
const NAMES: Record<string, string> = { 'u-emma': 'Emma Lind', 'u-deniz': 'Deniz Kaya' };
users.hook({
  pairs: async (ids) => ids.flatMap((id) => (NAMES[id] === undefined ? [] : [{ id, name: NAMES[id] }])),
});

// src/fleet/bike.controller.ts: GET /bikes
const page = await bikes.list();
const rows = await bikes.views(page.items);
out('createdBy', rows.map((row) => row['createdBy']));`,
      },
    ],
    nest: 'A `createdById` per table and a join to the users table, or a call to the users service per row; a user of another service has no table to join.',
  },
  {
    id: 'remote',
    level: 'scale',
    label: 'Pairs and portions from another service',
    summary:
      'A relation may point to an entity of another service: an order line of the sales service stores the bike model of the catalog service. Its pair source is the catalog’s `@Remote` (`pairSources.remote(BikeModel, remote)`): the portion is read through its `portionsOf` route at the write, the pairs through `pairsOf` at the read, one call per target for a whole list, and a code the caller sent instead of an id through `portionsByCode`. The catalog serves those routes from `EntityApi`, only to a service’s machine token. Pairs are kept 5 minutes per pod, or shared by the pods through a cache, and cleared in every pod when a pair changes (`RelationSettings`).',
    examples: [
      {
        id: 'portions-remote',
        title: 'Order lines that name models of the catalog service',
        intro:
          'Bike models live in the catalog service, orders in the sales service. The sales team declares the relation like any other and says once where models come from; the catalog adds two lines to serve them.',
        kind: 'code',
        result:
          '`lines.views(docs)` answers `model: { id: "corvelli-rondine", name: "Rondine" }` with one `POST /models/pairs` for the whole list; a model that is gone shows as `{ id, name: "?corvelli-rondine" }`',
        code: `// sales service, src/orders/order-line.entity.ts
const FQN = defineNamespace('velo.orders');

@Entity(FQN, { isolation: ['tenant'], mode: 'historical' })
class OrderLine {
  @Field('object') @Relation(() => BikeModel) model!: { id: string }; // an entity of the catalog
  @Field('object') @Relation(() => Branch) branch!: { id: string };
  @Field('leyyo.core.Integer') quantity!: number;
}

// sales service, src/main.ts, once: models come through the catalog's remote
pairSources.remote(BikeModel, container.get(BikeModelRemote));

// catalog service, src/models/bike-model.api.ts
@HttpApi('/models')
export class BikeModelApi extends EntityApi(BikeModel) {}
@Remote({ baseUrl: () => config.get(CatalogConfig).url, tokenProvider: oidcClientCredentials({ ... }) })
export class BikeModelRemote extends BikeModelApi {}`,
      },
    ],
    nest: 'A route for the names in the other service, two DTOs, a call and a merge per relation, written in every service that shows the relation.',
  },
];
