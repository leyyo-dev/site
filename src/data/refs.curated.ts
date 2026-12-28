/**
 * The refs and lookups page (`/refs-and-lookups/`): how `@leyyo/entity` stores a relation (a
 * ref: ids only, nested by `inRef`) and shows it (a lookup: the display shape, filled at the
 * read), why that needs no join and no N+1, how a ref follows its source (`current`) or keeps
 * the past (`historical`), what a view shows of a source that is gone, and lookups from another
 * service. The examples run on `MemoryRecordStore` of `@leyyo/record/testing`, one process each
 * (`npm run examples:generate refs`, `isolate`); outputs in `refs.generated.json`. The page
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
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('unknown')
  @I18n()
  @InLookup('name')
  name!: Record<string, string>;

  @Field('leyyo.core.PlainText')
  @InLookup('icon')
  flag!: string;
}

@Entity(CATALOG, { mode: 'current' })
class Brand {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  title!: string;
  // inRef: whoever stores a brand stores its country's id with it
  @Field('object')
  @Relation(() => Country, { inRef: true })
  country!: { id: string };
}

// src/fleet/bike.entity.ts
const FLEET = defineNamespace('velo.fleet');

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  frameNo!: string; // what a lookup of a bike calls its name
  // the caller sends { id }; the brand's country comes along, since Brand marks it inRef
  @Field('object')
  @Relation(() => Brand, { inRef: true })
  @Filterable()
  brand!: { id: string };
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
import { Entity, Filterable, I18n, InLookup, Relation, Repo } from '@leyyo/entity';
// hide-start
import { entityContext } from '@leyyo/entity';
import { MemoryRecordStore } from '@leyyo/record/testing';
// hide-end`;

const SETUP = `await MemoryRecordStore.create().attach().connect(); // hide
let language = 'en'; // hide
entityContext.use({ user: () => 'u-emma', language: () => language, isolation: { tenant: () => 'velo-istanbul' } }); // hide`;

/**
 * The rental screen of the section `join-or-refs`: five entities around a rental. The same
 * model and records ran on PostgreSQL 16 for the SQL of `ISSUED_SQL`.
 */
const RENTAL_MODEL = `// src/entities.ts: the five entities around a rental, in three namespaces
const CATALOG = defineNamespace('velo.catalog');
const FLEET = defineNamespace('velo.fleet');
const RENTALS = defineNamespace('velo.rentals');

@Entity(CATALOG, { mode: 'current' })
class BikeModel {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  name!: string;
}

@Entity(CATALOG, { mode: 'current' })
class Accessory {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  name!: string;
}

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Station {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  name!: string;
}

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  frameNo!: string;

  @Field('object')
  @Relation(() => BikeModel, { inRef: true })
  model!: { id: string };

  @Field('object')
  @Relation(() => Station, { inRef: true })
  station!: { id: string };
}

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Rider {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  fullName!: string;
}

@Entity(RENTALS, { isolation: ['tenant'], mode: 'current' })
class Rental {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Filterable()
  status!: string;

  @Field('object')
  @Relation(() => Bike)
  @Filterable()
  bike!: { id: string };

  @Field('object')
  @Relation(() => Rider)
  rider!: { id: string };

  @Field('object[]')
  @Relation(() => Accessory, { isMany: true })
  extras!: { id: string }[];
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
 * `@leyyo/record-postgres` 2.0.15 and PostgreSQL 16: captured from the `pg` driver (8.23.1) by
 * wrapping `Client.prototype.query` around the run, verbatim, in the order they were sent. The
 * schema of the run was `velo_refs`.
 */
export const ISSUED_SQL = `-- rentals.list(...): the page and its total, sent together
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_refs"."rentals" d WHERE ((d."value" #> '{tenant,id}') = $1::jsonb) AND ((d."value" #> '{_revision}') IS NOT NULL) AND ((d."value" #> '{_trashId}') IS NULL) AND ((d."value" #> '{status}') = $2::jsonb) AND ((d."value" #> '{bike,station,id}') = $3::jsonb) ORDER BY (d."value" #> '{id}') ASC NULLS FIRST LIMIT 20 OFFSET 0
-- params: ["\\"velo-istanbul\\"","\\"open\\"","\\"kadikoy\\""]
SELECT COUNT(*) AS n FROM "velo_refs"."rentals" d WHERE ((d."value" #> '{tenant,id}') = $1::jsonb) AND ((d."value" #> '{_revision}') IS NOT NULL) AND ((d."value" #> '{_trashId}') IS NULL) AND ((d."value" #> '{status}') = $2::jsonb) AND ((d."value" #> '{bike,station,id}') = $3::jsonb)
-- params: ["\\"velo-istanbul\\"","\\"open\\"","\\"kadikoy\\""]

-- rentals.views(page.items): one read by key per target entity, all sent at once
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_refs"."bikes" d WHERE d."key" IN ($1, $2, $3)
-- params: ["velo-istanbul::VX-1042","velo-istanbul::VX-1043","velo-istanbul::NV-7"]
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_refs"."bike_models" d WHERE d."key" IN ($1, $2)
-- params: ["rondine","fjord"]
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_refs"."stations" d WHERE d."key" = $1
-- params: ["velo-istanbul::kadikoy"]
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_refs"."accessories" d WHERE d."key" IN ($1, $2, $3)
-- params: ["helmet","lock","child-seat"]
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_refs"."riders" d WHERE d."key" IN ($1, $2, $3)
-- params: ["velo-istanbul::r-emma","velo-istanbul::r-deniz","velo-istanbul::r-ali"]`;

/** The same read again, right after, in the same process: the lookups came from its lookup cache. */
export const ISSUED_AGAIN_SQL = `-- rentals.list(...): as before
SELECT d."key" AS "key", d."value" AS "value", d."cas" AS "cas" FROM "velo_refs"."rentals" d WHERE ... LIMIT 20 OFFSET 0
SELECT COUNT(*) AS n FROM "velo_refs"."rentals" d WHERE ...
-- rentals.views(page.items): no statement; every lookup was in the pod's lookup cache`;

export const REFS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'ref',
    level: 'build',
    label: 'A ref: what is stored',
    summary:
      'A relation goes in as `{ id }` and is stored as a ref: the id of the related record and the ids of what that record marks `inRef`, nested as deep as the marks go, and nothing else: no name, no text, no number. The repository reads them from the source at the write, so the caller sends one id and the record keeps the whole chain (a bike keeps its brand and the brand’s country). Every entity has one ref shape, the same wherever it is stored, checked when the entity is defined.',
    examples: [
      {
        id: 'refs-stored',
        title: 'Add a bike by its brand, get the country for free',
        intro:
          'The fleet app has one dropdown, the brand, and nobody wants to pick a country as well. The repository looks the brand up when the bike is written and stores the country’s id with it, because `Brand` marks its country `inRef`.',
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
      'Since the chain of ids is in the record, a list filters, sorts and groups by it in one query on one collection: "the bikes of Italian brands" is a condition on `brand.country.id`, with no join and no second query, on every store, a document store as well as SQL. That is the reason a ref holds ids and not names: an id never changes, so what is stored is never stale, and `leyyo run entity.schema` indexes the relation\u2019s own id (`brand.id`); a deeper path (`brand.country.id`) is read from the same record, without an index of its own.',
    examples: [
      {
        id: 'refs-filter',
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
    id: 'lookup',
    level: 'build',
    label: 'A lookup: what is shown',
    summary:
      'A lookup is how a record is shown inside another: `{ id, name, icon?, color?, bgColor?, url? }`, the same keys for every entity, so a front end draws every relation, picker and suggestion with one component. `@InLookup(key)` says which field fills a key (an `@I18n` field gives `name` in the caller’s language); a key may also be computed, `@Entity(fqn, { lookup: { name: (d) => ... } })`, and the function then gets the record without its `@Encrypted` and `@Secret` fields, as a lookup goes into other records, caches and search documents in clear. Lookups are never stored: `views` (`viewOf` for one record) fills every ref of a list with its lookup at the read, nested levels too, with one read per target entity for the whole list, never one per record (no N+1). So a renamed brand shows its new name at once, in every record that stores it, and nothing is rewritten. `lookups(ids)` gives the lookups of some records, for a picker. A list that asks for `?fields=brand` gets the ref filled with its lookup as usual; a path below it (`fields=brand.country.id`) sends the stored ids as they are, without lookups, since the cut ref has no id of its own to name. A lookup can carry the values of its use in one record too: `LookupWrap<T, E>` of `@leyyo/entity-types` (since 2.0.21) is `{ lookup: T, custom?: E }`, the lookup of the target and the fields that belong to this one link, never to the target itself (the caption of a manual on this bike, the role of a person on this project). A field of the target itself extends the lookup instead; a field of its use goes into `custom`. `FileWrap` of `@leyyo/file-types` is the first user: a file with its caption in one record (`/entity/#files`).',
    examples: [
      {
        id: 'refs-lookups',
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
        id: 'refs-lookups-fields',
        title: 'A brand picker, and a list that asks for less',
        intro:
          'The front end has one component for every relation, picker and suggestion, since every lookup has the same keys. The picker asks for the brands’ lookups; the bike list on a slow phone asks only for `?fields=brand`, and a report only for the country’s id below it.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}
const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } }); // hide

// src/catalog/brand.controller.ts: the options of the brand picker
const options = await brands.lookups(['corvelli', 'nordvind']);
out('options', options);

// src/fleet/bike.controller.ts: GET /bikes?fields=brand, the ref still gets its lookup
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
    id: 'named-types',
    level: 'build',
    label: 'Two types per model: `BrandLookup` and `BrandRef`',
    summary:
      "Every entity, literal and enum has two types named after it: `{Model}Lookup`, its short form for a combo or a menu, and `{Model}Ref`, the form other records store. They are aliases of the types of `@leyyo/entity-types`, which a front end imports too: `BaseLookup<I>` is `{ id, name }`, `DisplayLookup<I>` adds the optional `icon`, `color`, `bgColor` and `url`, and `BaseRef<I>` is `{ id }`. Nobody writes the aliases: `leyyo extract` writes them into `src/leyyo/gen/models.ts`, the third generated file next to `types.json` and `leyyo/gen/lazy.ts`, for a package that depends on `@leyyo/entity-types`. Which lookup an entity has is never declared, it follows from its sources: an entity is on `DisplayLookup` when a display key has one (an `@InLookup('icon')` field, or a function in `@Entity(fqn, { lookup: { color: ... } })`), else on `BaseLookup`; the id type is the type of its `id` field. A literal or an enum is on `BaseLookup` over its own type, on `DisplayLookup` when its definition gives `display` values (next section). A type of that name the package writes itself wins. An entity whose ref embeds other refs (`inRef`) gets no alias: its ref is an interface of its own, and `leyyo extract` warns until it exists. `leyyo extract --check` fails while the file is out of date, `--watch` writes it with the others, `leyyo doctor` reports a missing one, and a library exports the types from its index (`export type * from './leyyo/gen/models.ts';`). Never edit the file; commit it.",
    examples: [
      {
        id: 'refs-named-types',
        title: 'Type the bike’s brand without writing `{ id: string }` again',
        intro:
          "The fleet team had `{ id: string }` on every relation and a `{ id, name, icon? }` of its own in every controller. After `leyyo extract` both have a name. `Country` has a flag (`@InLookup('icon')`), so its lookup is a `DisplayLookup`; `Brand` stores its country with it and `Bike` its brand (`inRef`), so those two refs are written by hand, once, and `leyyo extract` warns until they are.",
        kind: 'code',
        result:
          'The first file is written by `leyyo extract`; the other two are the refs the developer writes, because each embeds another.',
        code: `// src/leyyo/gen/models.ts (written by leyyo extract; never edited, committed)
import type { BaseLookup, BaseRef, DisplayLookup } from '@leyyo/entity-types';
import type { BikeStatus } from './fleet/bike-status.ts';

export type BikeLookup = BaseLookup<string>;
export type BikeStatusLookup = DisplayLookup<BikeStatus>;
export type BikeStatusRef = BaseRef<BikeStatus>;
export type BrandLookup = BaseLookup<string>;
export type CountryLookup = DisplayLookup<string>;
export type CountryRef = BaseRef<string>;

// src/catalog/brand-ref.ts (by hand: a brand's ref carries its country)
import type { BaseRef } from '@leyyo/entity-types';
import type { CountryRef } from '../leyyo/gen/models.ts';

export interface BrandRef extends BaseRef<string> {
  country: CountryRef;
}

// src/fleet/bike-ref.ts (by hand too: a bike's ref carries its brand)
export interface BikeRef extends BaseRef<string> {
  brand: BrandRef;
}

// src/fleet/bike.entity.ts
@Field('object')
@Relation(() => Brand, { inRef: true })
@Filterable()
brand!: BrandRef;`,
      },
    ],
    nest: 'A DTO per shape, written by hand for every entity: `BrandSummaryDto`, `BrandIdDto`, and the same again in the front end.',
  },
  {
    id: 'display',
    level: 'build',
    label: 'Display fields of a literal or an enum',
    summary:
      'A status is shown with a colour, a country with a flag. `defineLiteral` and `defineEnum` of `@leyyo/core` take `display`: by value, the fields of a `DisplayLookup` (`icon`, `color`, `bgColor`, `url`, each optional). A field that stores such a value (`@Enum(Items)`) is stored as a ref, `{ id }`, and shown as a lookup: the view fills `name` from the texts of the list in the caller’s language (the value itself without a text) and the display fields next to it. `valueDisplays.of(Items)` gives the fields of every value, `valueDisplays.find(Items, value)` those of one (both by the FQN too); a value without an entry has none. `display` is written in place in the call, since `leyyo extract` reads it from the source to put the list on `DisplayLookup`, and it changes nothing of the type: cast, schema and texts stay as they are. The definition is checked before anything is registered, each a developer error: `leyyo.core.display.unknown-value` for a key that is not a value, `leyyo.core.display.unknown-field` for a field other than the four, `leyyo.core.display.invalid-field` for an entry that is not an object or a field that is not a non-empty text. Two more shapes of `@leyyo/entity-types` sit next to a value without being relations, so they are dimensions, not refs: `DateDimension` (the parts `@DateParts()` stores next to a date) and `MoneyDimension` (an amount in every exchange currency, `@Exchange`); `UnitDimension` (a quantity in every unit of its kind) is declared, with no decorator yet.',
    examples: [
      {
        id: 'refs-display',
        title: 'A red badge for a bike in repair, from one place',
        intro:
          'The fleet screen, the mobile app and the workshop tablet each had their own table of status colours, and one of them showed bikes in repair in green. The colours moved next to the list of values; every view now carries them, so a front end draws the badge from what it is sent.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, defineNamespace, Field, valueDisplays } from '@leyyo/core';
import { Entity, Enum, InLookup, Repo } from '@leyyo/entity';
// hide-start
import { entityContext } from '@leyyo/entity';
import { MemoryRecordStore } from '@leyyo/record/testing';
// hide-end

// src/fleet/bike-status.ts
const FLEET = defineNamespace('velo.fleet');

const ITEMS = ['available', 'rented', 'in-repair'] as const;
type BikeStatus = (typeof ITEMS)[number];
const BikeStatusItems: readonly [BikeStatus, ...BikeStatus[]] = ITEMS;
defineLiteral(BikeStatusItems, FLEET.of('BikeStatus'), {
  display: {
    available: { icon: 'check', color: '#1b5e20', bgColor: '#e8f5e9' },
    'in-repair': { icon: 'wrench', color: '#b71c1c', bgColor: '#ffebee' },
  },
});

// src/fleet/bike.entity.ts
@Entity(FLEET, { mode: 'current' })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @InLookup('name')
  frameNo!: string;

  @Field('object')
  @Enum(BikeStatusItems)
  status!: { id: BikeStatus };
}

await MemoryRecordStore.create().attach().connect(); // hide
entityContext.use({ user: () => 'u-emma', language: () => 'en' }); // hide
const bikes = new (class extends Repo<Bike> { constructor() { super(Bike, { collection: 'bikes', ids: 'given' }); } })(); // hide

// src/fleet/bike.service.ts
const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', status: { id: 'in-repair' } });
out('stored', bike.status); // a ref: the value only

const view = await bikes.viewOf(bike);
out('shown', view['status']); // a lookup with its badge

const rented = await bikes.viewOf(await bikes.update('VX-1042', { status: { id: 'rented' } }));
out('rented', rented['status']); // no entry, so no display fields

out('one value', valueDisplays.find(BikeStatusItems, 'available'));`,
      },
    ],
    nest: 'A map of colours in the front end, or a `StatusDto` with the colours written per endpoint.',
  },
  {
    id: 'types-package',
    level: 'scale',
    label: 'Lookup and ref types for the front end: the `-types` package',
    summary:
      'A front end shares types with a service, never code: it imports from the service’s `-types` package (its name ends with `-types`), which holds the literals, the enums and the DTO types, and nothing that runs on a server. So that is where the lookup and ref types of a literal live. `leyyo extract` writes them there, for the type under each literal marker (`// leyyo-define:literal`) and for each exported `enum`, as `BaseLookup<X>` and `BaseRef<X>`; the package needs `@leyyo/entity-types` in its dependencies (without it nothing is written, and `leyyo extract` warns) and exports the module from its index, which `leyyo extract` asks for until it is there. The service registers the list (`defineLiteral(ChannelItems, ...)` with `ChannelItems` from the `-types` package) and writes no alias for it: the type is not its own. When the service gives the values display fields, the lookup is a `DisplayLookup`, and only the service’s source says so, which `leyyo extract` of the `-types` package cannot see; that one line is written by hand in the `-types` package, where a type of the same name wins over the alias, and the service’s `leyyo extract` warns until it exists. One case gets aliases from nobody: a literal whose type comes from a package that is neither the one that registers it nor a `-types` package; move the list into the `-types` package. The packages of leyyo itself (`@leyyo/...`) get no module and no warnings.',
    examples: [
      {
        id: 'refs-types-package',
        title: 'The sales channel, typed once for the service and the web app',
        intro:
          'Velo’s shop service and its web app both show where an order came from. The list lives in `@velo/shop-types`; the service registers it with an icon per channel. Its `leyyo extract` then said: the display values of `Channel` give its lookup display fields, write `export type ChannelLookup = DisplayLookup<Channel>;` in `@velo/shop-types`. With that line the web app’s badge and the service’s DTO name the same type, and the web app installs no server code.',
        kind: 'code',
        result:
          'The generated file keeps `ChannelRef` and the two types of `Priority`; `ChannelLookup` is the hand-written one, so no alias is written for it.',
        code: `// shop-types/src/channel.ts
import type { DisplayLookup } from '@leyyo/entity-types';

// leyyo-define:literal
const ITEMS = ['web', 'store', 'phone'] as const;
export type Channel = (typeof ITEMS)[number];
export const ChannelItems: readonly [Channel, ...Channel[]] = ITEMS;

// by hand: the service gives the values icons, which only its own source says
export type ChannelLookup = DisplayLookup<Channel>;

// shop-types/src/leyyo/gen/models.ts (written by leyyo extract)
import type { BaseLookup, BaseRef } from '@leyyo/entity-types';
import type { Channel } from './channel.ts';
import type { Priority } from './priority.ts';

export type ChannelRef = BaseRef<Channel>;
export type PriorityLookup = BaseLookup<Priority>;
export type PriorityRef = BaseRef<Priority>;

// shop-types/src/index.ts
export { ChannelItems, type Channel, type ChannelLookup } from './channel.ts';
export { Priority } from './priority.ts';
export type * from './leyyo/gen/models.ts';

// shop/src/channel.ts (the service: it registers the list, and writes no alias for it)
import { defineLiteral } from '@leyyo/core';
import { ChannelItems } from '@velo/shop-types';
import { FQN } from './leyyo/namespace.ts';

defineLiteral(ChannelItems, FQN.of('Channel'), {
  display: { web: { icon: 'globe' }, store: { icon: 'shop', color: '#1565c0' } },
});

// web/src/order-badge.ts (the front end: types only, from the -types package)
import type { ChannelLookup, ChannelRef } from '@velo/shop-types';

export interface OrderRow {
  id: string;
  channel: ChannelLookup; // as a view sends it: { id, name, icon?, color? }
}
export interface OrderDraft {
  channel: ChannelRef; // as a write takes it: { id }
}`,
      },
    ],
    nest: 'The front end copies the enum and writes its own `{ id, name }` types, or imports the service’s package and its decorators with it.',
  },
  {
    id: 'join-or-refs',
    level: 'scale',
    label: 'A join next to refs: the SQL of both',
    summary:
      'The screen of open rentals at Kadıköy Pier needs five related entities together: each rental with its rider, its bike, the bike’s model and station, and its extras (a many relation: helmet, lock, child seat). A relational schema answers it with one statement of six joins. A repository answers it with a list of the rentals, filtered on the station id their refs store, and one read by key per target entity to fill the lookups. Both ran on PostgreSQL 16 with the same records (5 rentals, 3 of them open at Kadıköy Pier); the SQL of each, and what it costs, follows the example. It is the trade the top of the page describes: no join and the same code on every store, paid for with a copy of ids that a worker keeps current.',
    examples: [
      {
        id: 'refs-join-rentals',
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
      'The ids of a ref can change: a brand moves to another country. Each relation says what its owners do: `current` follows the source (a bike shows its brand’s country of today), `historical` keeps it as it was written (a sale keeps the brand’s country of the day it was sold, which is what its invoice and its taxes were based on). A change of a ref leaves `{entity}.ref-changed` in the outbox, and `EntityWorker` rewrites the records that store it on a `current` path, in the background, batch by batch; a `historical` path is never touched. The entity gives the default (facts `historical`, master data `current`), a field overrides it. On this page the worker runs as a handler of the outbox (`EntityOutbox` of `@leyyo/entity/outbox`), whose relay a service runs in the background and the example drains by hand.',
    examples: [
      {
        id: 'refs-current',
        title: 'Corvelli moves to Denmark: the bike follows, last year’s sale does not',
        intro:
          'Corvelli was bought by a Danish group, and the catalog team moved it. The fleet should show Denmark from now on, but the sale of last spring was an Italian bike, and its invoice must keep saying so.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS.replace('Relation, Repo }', 'Relation, Repo, EntityWorker }')}
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing'; // hide

${MODEL}

// src/sales/sale.entity.ts: a sale is a fact, so it keeps what was true that day
const SALES = defineNamespace('velo.sales');

@Entity(SALES, { isolation: ['tenant'], mode: 'historical' })
class Sale {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('object')
  @Relation(() => Brand)
  brand!: { id: string };
}

${SETUP}
${REPOS}
const sales = new (class extends Repo<Sale> { constructor() { super(Sale, { collection: 'sales', ids: 'given' }); } })(); // hide
// src/main.ts: the relay hands the outbox to the worker, in the background
const relay = EntityOutbox.create().configure({ handlers: [new EntityWorker()] }).attach();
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
      "A view never fails because of a relation: a source that was removed, is in the trash, or cannot be read right now shows as `{ id, name: '?id' }`, so the record keeps its relation on screen and a list never breaks. A view never tells a deleted source from one that never existed; inside the service the repository still knows. Going in it is the other way: a write that names a source that does not exist fails with `RelationNotFoundError`, and so does one that names a source the caller may not see, read through its query filter, so the refusal never tells a hidden record from a missing one (a source the record already held is not read again). What an owner does when its source is trashed is the relation’s `onDelete`: `keep` (the default), `mark`, or `cascade` (a part of it goes with it, the default of a `role: \'parent\'` relation), done by `EntityWorker`.",
    examples: [
      {
        id: 'refs-gone',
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
    label: 'Who wrote: lookups without a ref',
    summary:
      "`createdBy` and `updatedBy` are relations too, to users and clients of other services, but they break the ref rule on purpose: a ref is kept current by a worker when its source changes, and these ids sit in every record of every entity, so they are stored as plain ids (`{ user, client, actor, kind, source }`) and named only when read. `views` turns `user`, `actor` and `client` into lookups: the users through `users.hook(...)` (the users service), the clients through `clients.hook(...)` (the OIDC service), one ask per hook for all the records of an answer, like the lookups of a ref. A lookup the hook gave is kept 10 minutes in the process; an id it did not know is asked again next time. Without a hook a part is `{ id, name: id }`; an unknown id or a failing hook is `{ id, name: '?id' }`, the same mark as a source that is gone. Events and history keep the ids.",
    examples: [
      {
        id: 'refs-writers',
        title: '“Who added this bike?”',
        intro:
          'The fleet list got a “created by” column. Three bikes were added by Emma (`u-emma`), Deniz (`u-deniz`) and a colleague who has since left (`u-left`). The users service names them through a hook, asked once for the whole list; here the hook is a small map that knows the first two.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS.replace('Relation, Repo }', 'Relation, Repo, users }')}

${MODEL}

// hide-start
await MemoryRecordStore.create().attach().connect();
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
  lookups: async (ids) => ids.flatMap((id) => (NAMES[id] === undefined ? [] : [{ id, name: NAMES[id] }])),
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
    label: 'Lookups and refs from another service',
    summary:
      'A relation may point to an entity of another service: an order line of the sales service stores the bike model of the catalog service. Its lookup source is the catalog’s `@Remote` (`lookupSources.remote(BikeModel, remote)`): the ref is read through its `refsOf` route at the write, the lookups through `lookupsOf` at the read, one call per target for a whole list, and a code the caller sent instead of an id through `refsByCode`. The catalog serves those routes from `EntityApi`, only to a service’s machine token. They are secured only when the API serves them, so a public entity API (`@Public()`, with routes that leave the ref routes out) needs no security provider. Lookups are kept 5 minutes per pod, or shared by the pods through a cache, and cleared in every pod when a lookup changes (`RelationSettings`).',
    examples: [
      {
        id: 'refs-remote',
        title: 'Order lines that name models of the catalog service',
        intro:
          'Bike models live in the catalog service, orders in the sales service. The sales team declares the relation like any other and says once where models come from; the catalog adds two lines to serve them.',
        kind: 'code',
        result:
          '`lines.views(docs)` answers `model: { id: "corvelli-rondine", name: "Rondine" }` with one `POST /models/lookups` for the whole list; a model that is gone shows as `{ id, name: "?corvelli-rondine" }`',
        code: `// sales service, src/orders/order-line.entity.ts
const FQN = defineNamespace('velo.orders');

@Entity(FQN, { isolation: ['tenant'], mode: 'historical' })
class OrderLine {
  @Field('object')
  @Relation(() => BikeModel)
  model!: { id: string }; // an entity of the catalog

  @Field('object')
  @Relation(() => Branch)
  branch!: { id: string };

  @Field('leyyo.core.Integer')
  quantity!: number;
}

// sales service, src/main.ts, once: models come through the catalog's remote
lookupSources.remote(BikeModel, container.get(BikeModelRemote));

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
