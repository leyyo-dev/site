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
const MODEL = `const CATALOG = defineNamespace('velo.catalog');
const FLEET = defineNamespace('velo.fleet');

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
  // inPortion: whoever stores a brand stores its country with it
  @Field('object') @Relation(() => Country, { inPortion: true }) country!: { id: string };
}

@Entity(FLEET, { isolation: ['tenant'], mode: 'current' })
class Bike {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @InPair('name') frameNo!: string;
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

export const PORTIONS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'portion',
    level: 'beginner',
    label: 'A portion: what is stored',
    summary:
      'A relation goes in as `{ id }` and is stored as a portion: the id of the related record and the ids of what that record marks `inPortion`, nested as deep as the marks go, and nothing else: no name, no text, no number. The repository reads them from the source at the write, so the caller sends one id and the record keeps the whole chain (a bike keeps its brand and the brand’s country). Every entity has one portion shape, the same wherever it is stored, checked when the entity is defined.',
    examples: [
      {
        id: 'portions-stored',
        title: 'A bike stores its brand and the brand’s country',
        intro: 'The caller sends the brand’s id only.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });
out('bike.brand', bike.brand);`,
      },
    ],
    nest: 'A foreign key (`brandId`), with the brand’s country one more join away; or a copy of the brand’s name in the bike that goes stale when the brand is renamed.',
  },
  {
    id: 'no-join',
    level: 'beginner',
    label: 'Why no join is needed',
    summary:
      'Since the chain of ids is in the record, a list filters, sorts and groups by it in one query on one collection: "the bikes of Italian brands" is a condition on `brand.country.id`, with no join and no second query, on every store, a document store as well as SQL. That is the reason a portion holds ids and not names: an id never changes, so what is stored is never stale, and an index on it serves every list.',
    examples: [
      {
        id: 'portions-filter',
        title: 'The bikes of Italian brands',
        intro: 'One condition on the stored chain.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });
await bikes.insert({ id: 'NV-7', frameNo: 'NV-7', brand: { id: 'nordvind' } });
await bikes.insert({ id: 'VX-1043', frameNo: 'VX-1043', brand: { id: 'corvelli' } });

const italian = await bikes.list({ where: [{ name: 'brand.country.id', op: 'eq', values: ['IT'] }] });
out('frame numbers', italian.items.map((bike) => bike.frameNo));`,
      },
    ],
    nest: 'A join of bikes, brands and countries, or a query of the brands of Italy first and an `IN` of their ids; with the brands in another service, a call to it before every list.',
  },
  {
    id: 'pair',
    level: 'beginner',
    label: 'A pair: what is shown',
    summary:
      'A pair is how a record is shown inside another: `{ id, name, icon?, color?, bgColor?, url? }`, the same keys for every entity, so a front end draws every relation, picker and suggestion the same way. `@InPair(key)` says which field fills a key (an `@I18n` field gives `name` in the caller’s language). Pairs are never stored: `views` fills every portion of a list with its pair at the read, nested levels too, with one read per target entity for the whole list, never one per record (no N+1). So a renamed brand shows its new name at once, in every record that stores it. A list that asks for `?fields=brand` gets the portion filled with its pair as usual; a path below it (`fields=brand.country.id`) sends the stored ids as they are, without pairs, since the cut portion has no id of its own to name.',
    examples: [
      {
        id: 'portions-pairs',
        title: 'The bike in two languages',
        intro:
          'The stored record stays the same; the view is filled at every read, in the caller’s language.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });

const view = await bikes.viewOf(bike);
out('view.brand', view['brand']);

language = 'tr'; // the next caller asks in Turkish (Accept-Language: tr)
const turkish = await bikes.viewOf(bike);
out('turkish.brand', turkish['brand']);`,
      },
      {
        id: 'portions-pairs-rename',
        title: 'A brand renamed',
        intro: 'Nothing is rewritten in the bike; the next view shows the new name.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });
await brands.update('corvelli', { title: 'Corvelli Bici' });

const view = await bikes.viewOf(bike);
out('view.brand.name', (view['brand'] as { name: string }).name);`,
      },
      {
        id: 'portions-pairs-picker',
        title: 'The brands of a picker',
        intro: 'The pairs of some brands, for a select box.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

const options = await brands.pairs(['corvelli', 'nordvind']);
out('options', options);`,
      },
      {
        id: 'portions-pairs-fields',
        title: 'A list that asks for ?fields=brand',
        intro: 'The record is cut to the portion, and the view still fills its pair.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });

const [row] = await bikes.views([bikes.pick(bike, bikes.selectOf('brand', 'list'))]);
out('row', row);`,
      },
      {
        id: 'portions-pairs-path',
        title: 'A list that asks for ?fields=brand.country.id',
        intro: 'A path below the portion: the stored ids as they are, without pairs.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });

const [row] = await bikes.views([bikes.pick(bike, bikes.selectOf('brand.country.id', 'list'))]);
out('row', row);`,
      },
    ],
    nest: 'A select of the name per relation, a DTO per shape, and a name copied into the record or read again per row.',
  },
  {
    id: 'current-historical',
    level: 'expert',
    label: 'Current or historical: when the source changes',
    summary:
      'The ids of a portion can change: a brand moves to another country. Each relation says what its owners do: `current` follows the source (a bike shows its brand’s country of today), `historical` keeps it as it was written (a sale keeps the brand’s country of the day it was sold). A change of a portion leaves `{entity}.portion-changed` in the outbox, and `EntityWorker` rewrites the records that store it on a `current` path, in the background, batch by batch; a `historical` path is never touched. The entity gives the default (facts `historical`, master data `current`), a field overrides it.',
    examples: [
      {
        id: 'portions-current',
        title: 'A brand moves; the bike follows, the sale does not',
        intro:
          'No broker here: the worker is a handler of the outbox relay, which a service runs in the background and the example drains by hand.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS.replace('Relation, Repo }', 'OutboxRelay, Relation, Repo, EntityWorker }')}
import { drainOutbox } from '@leyyo/entity/testing';

${MODEL.replace("const FLEET = defineNamespace('velo.fleet');", "const FLEET = defineNamespace('velo.fleet');\nconst SALES = defineNamespace('velo.sales');")}

@Entity(SALES, { isolation: ['tenant'], mode: 'historical' })
class Sale {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('object') @Relation(() => Brand) brand!: { id: string };
}

${SETUP}
${REPOS}
const sales = new (class extends Repo<Sale> { constructor() { super(Sale, { collection: 'sales', ids: 'given' }); } })(); // hide
const relay = new OutboxRelay({ handlers: [new EntityWorker()] });

await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });
await sales.insert({ id: 'S-1', brand: { id: 'corvelli' } });
await drainOutbox(relay); // hide

await brands.update('corvelli', { country: { id: 'DK' } });
await drainOutbox(relay); // brand.portion-changed: the worker rewrites the current paths

const bike = await bikes.get('VX-1042');
out('bike.brand', bike.brand);

const sale = await sales.get('S-1');
out('sale.brand', sale.brand);`,
      },
    ],
    nest: 'No such choice: a join always shows today’s value, and keeping the past means copying the values into the fact by hand.',
  },
  {
    id: 'gone',
    level: 'expert',
    label: 'A source that is gone',
    summary:
      "A view never fails because of a relation: a source that was removed, is in the trash, or cannot be read right now shows as `{ id, name: '?id' }`, so the record keeps its relation on screen and a list never breaks. A view never tells a deleted source from one that never existed; inside the service the repository still knows. Going in it is the other way: a write that names a source that does not exist fails with `RelationNotFoundError`. What an owner does when its source is trashed is the relation’s `onDelete`: `keep` (the default), `mark`, or `cascade` (a part of it goes with it), done by `EntityWorker`.",
    examples: [
      {
        id: 'portions-gone',
        title: 'A bike of a removed brand',
        intro: 'The view keeps the id and marks the name.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${MODEL}

${SETUP}
${REPOS}

const bike = await bikes.insert({ id: 'VX-1042', frameNo: 'VX-1042', brand: { id: 'corvelli' } });
await brands.remove('corvelli');

const view = await bikes.viewOf(bike);
out('view.brand', view['brand']);`,
      },
      {
        id: 'portions-gone-write',
        title: 'A bike of a brand nobody made',
        intro: 'Going in, a relation must exist.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS.replace('Relation, Repo }', 'Relation, RelationNotFoundError, Repo }')}

${MODEL}

${SETUP}
${REPOS}

try {
  await bikes.insert({ id: 'VX-9', frameNo: 'VX-9', brand: { id: 'rondine' } });
} catch (e) {
  if (e instanceof RelationNotFoundError) {
    out('error', e.message);
  }
}`,
      },
    ],
    nest: 'A relation that comes back `null` or `undefined`, and a front end that breaks on it.',
  },
  {
    id: 'writers',
    level: 'expert',
    label: 'Who wrote: pairs without a portion',
    summary:
      "`createdBy` and `updatedBy` are relations too, to users and clients of other services, but they break the portion rule on purpose: a portion is kept current by a worker when its source changes, and these ids sit in every record of every entity, so they are stored as plain ids (`{ user, client, actor, kind, source }`) and named only when read. `views` turns `user`, `actor` and `client` into pairs: the users through `users.hook(...)` (the users service), the clients through `clients.hook(...)` (the OIDC service), one ask per hook for all the records of an answer, like the pairs of a portion. A pair the hook gave is kept 10 minutes in the process; an id it did not know is asked again next time. Without a hook a part is `{ id, name: id }`; an unknown id or a failing hook is `{ id, name: '?id' }`, the same mark as a source that is gone. Events and history keep the ids.",
    examples: [
      {
        id: 'portions-writers',
        title: 'Who created each bike',
        intro:
          'Three bikes, inserted by Emma (`u-emma`), Deniz (`u-deniz`) and a user who has left (`u-left`); the users hook stands for the users service and knows the first two.',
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
const NAMES: Record<string, string> = { 'u-emma': 'Emma Lind', 'u-deniz': 'Deniz Kaya' };

users.hook({
  pairs: async (ids) => ids.flatMap((id) => (NAMES[id] === undefined ? [] : [{ id, name: NAMES[id] }])),
});

const page = await bikes.list();
const rows = await bikes.views(page.items);
out('createdBy', rows.map((row) => row['createdBy']));`,
      },
    ],
    nest: 'A `createdById` per table and a join to the users table, or a call to the users service per row; a user of another service has no table to join.',
  },
  {
    id: 'remote',
    level: 'expert',
    label: 'Pairs and portions from another service',
    summary:
      'A relation may point to an entity of another service: an order line of the sales service stores the bike model of the catalog service. Its pair source is the catalog’s `@Remote` (`pairSources.remote(BikeModel, remote)`): the portion is read through its `portionsOf` route at the write, the pairs through `pairsOf` at the read, one call per target for a whole list, and a code the caller sent instead of an id through `portionsByCode`. The catalog serves those routes from `EntityApi`, only to a service’s machine token. Pairs are kept 5 minutes per pod, or shared by the pods through a cache, and cleared in every pod when a pair changes (`RelationSettings`).',
    examples: [
      {
        id: 'portions-remote',
        title: 'An order line with the model of the catalog',
        intro:
          'The sales service declares the relation like any other, and names where the model comes from.',
        kind: 'code',
        result:
          '`lines.views(docs)` answers `model: { id: "corvelli-rondine", name: "Rondine" }` with one `POST /models/pairs` for the whole list; a model that is gone shows as `{ id, name: "?corvelli-rondine" }`',
        code: `const FQN = defineNamespace('velo.orders');

@Entity(FQN, { isolation: ['tenant'], mode: 'historical' })
class OrderLine {
  @Field('object') @Relation(() => BikeModel) model!: { id: string };
  @Field('object') @Relation(() => Branch) branch!: { id: string };
  @Field('leyyo.core.Integer') quantity!: number;
}

// main.ts, once: the catalog's entity, through its remote
pairSources.remote(BikeModel, container.get(BikeModelRemote));

// the catalog service
@HttpApi('/models')
export class BikeModelApi extends EntityApi(BikeModel) {}
@Remote({ baseUrl: () => config.get(CatalogConfig).url, tokenProvider: oidcClientCredentials({ ... }) })
export class BikeModelRemote extends BikeModelApi {}`,
      },
    ],
    nest: 'A route for the names in the other service, two DTOs, a call and a merge per relation, written in every service that shows the relation.',
  },
];
