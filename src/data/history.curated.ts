/**
 * The record history page (`/history/`): a history consumer of your own. leyyo keeps no history:
 * no store, no reader, no service and no UI of it (the rule `prd.11`, 2026-12-23: a feature whose
 * other side is a product outside leyyo belongs to the product). What `@leyyo/entity` gives is the
 * lifecycle events of the records, written only when a reader is declared, and the values of the
 * fields in them (all but the `@IgnoreHistory` ones) for a reader that keeps a history (`hasValues: true`); the consumer
 * that keeps them is the product's. Sources: entity-mono `workspaces/base/README.md` ("Lifecycle
 * events", "Soft delete"), `docs/design.md` ("Lifecycle events, only for a reader"),
 * `src/outbox.ts` (`EntityEventData`, `HistoryValue`), `test/history.test.ts`; broker-mono
 * `workspaces/base/README.md` ("Listeners and producers").
 *
 * The examples run on the memory record store of `@leyyo/record/testing`, the relay drained once
 * (`drainOutbox` of `@leyyo/entity/testing`) and, for a listener, the memory broker of
 * `@leyyo/broker/testing`. Each runs in a process of its own (`node commands/examples.cjs
 * history`, `isolate`); their outputs go into `history.generated.json`. The page draws them
 * `natural` (`src/components/natural.ts`): hidden lines (`// hide`) start the store, the caller
 * and the test application, as told in each example's intro.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The hidden imports of the store and the caller. */
const HARNESS = `// hide-start
import { entityContext } from '@leyyo/entity';
import { MemoryRecordStore } from '@leyyo/record/testing';
// hide-end`;

/** The memory record store and the caller: Defne in the back office, in the branch Kadıköy. */
const SETUP = `// hide-start
await MemoryRecordStore.create().attach().connect();
entityContext.use({ client: () => 'velo-backoffice', user: () => 'defne-yildirim', language: () => 'en', isolation: { branch: () => 'kadikoy' } });
// hide-end`;

/** The bike of the fleet service: `status` is kept in a history, `batteryPct` is kept out. */
const BIKE = `const FQN = defineNamespace('velo.fleet');

@Entity(FQN, { isolation: ['branch'] })
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  status!: string;

  @Field('leyyo.core.Integer')
  @IgnoreHistory() // a reading that changes all day
  batteryPct!: number;
}

class BikeRepo extends Repo<Bike> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}`;

/** The history listener of the back office, writing its own table (a map here). */
const LISTENER = `// back office, src/audit/bike-history.listener.ts
type HistoryRow = Pick<EntityEventData, 'at' | 'by' | 'isSystem' | 'values'> & { event: string; revision: number };
const bikeHistory = new Map<string, HistoryRow>(); // in an application: its own table, keyed the same way
let lastEvent: EntityEventData | undefined; // hide

@Listener({ purpose: 'history' })
class BikeHistoryListener {
  @OnEvent('velo.fleet.bike.record-created')
  @Input('unknown')
  @Output('undefined')
  async created(data: unknown, ctx: HandlerContext): Promise<void> {
    this._keep(ctx.get(EVENT_MESSAGE).topic, data);
  }

  @OnEvent('velo.fleet.bike.record-updated')
  @Input('unknown')
  @Output('undefined')
  async updated(data: unknown, ctx: HandlerContext): Promise<void> {
    this._keep(ctx.get(EVENT_MESSAGE).topic, data);
  }

  private _keep(topic: string, data: unknown): void {
    if (!entityEventCheck.isRecord(topic, data)) return; // another shape: logged and skipped
    lastEvent = data; // hide
    // at least once: a copy has the key of a row already kept
    const key = [data.entity, JSON.stringify(data.isolation ?? {}), data.id, data.revision].join('|');
    if (bikeHistory.has(key)) return;
    const event = topic.slice(topic.lastIndexOf('.') + 1);
    bikeHistory.set(key, { event, revision: data.revision, at: data.at, by: data.by, isSystem: data.isSystem, values: data.values });
  }
}`;

/** The test application with the memory broker and the listener. */
const APP = `// hide-start
const app = await testKit.app({
  classes: [BrokerHost, BikeHistoryListener],
  config: { DEPLOY_ENV: 'development' },
  setup: () => {
    BrokerMemory.configure({}).attach();
  },
});
const relay = EntityOutbox.create().configure({ broker: 'main' }).attach();
const deliver = async (): Promise<void> => {
  await drainOutbox(relay);
  await (brokers.get() as BrokerMemory).drain();
};
// hide-end`;

/** The imports of a listener example. */
const LISTENER_IMPORTS = `import { defineNamespace, Field, Input, Output, type HandlerContext } from '@leyyo/core';
import { BrokerHost, brokers, EVENT_MESSAGE, Listener, OnEvent } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { entities, Entity, entityEventCheck, IgnoreHistory, Repo } from '@leyyo/entity';
import type { EntityEventData } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox'; // hide
import { drainOutbox } from '@leyyo/entity/testing'; // hide
import { testKit } from '@leyyo/test'; // hide`;

export const HISTORY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'what-leyyo-gives',
    level: 'build',
    principles: ['separation-of-concerns', 'single-source'],
    label: 'What leyyo gives a history',
    summary:
      "leyyo keeps no history of records: no store, no reader, no service and no screen of it. A history, like a trash that keeps deleted records and brings them back, is a product of its own, and leyyo only tells it what happened. A repository of `@leyyo/entity` writes a lifecycle event into the outbox, in the transaction of the write, only when something reads it: `{entity}.record-created`, `.record-updated`, `.record-trashed` and `.record-removed` (`velo.fleet.bike.record-updated`). Without a reader a write is its record alone: nothing is written, copied or protected for a history, and nothing is logged about one.\n\n**Declaring a history.** A history is a reader that keeps the values: `entities.hook({ lifecycle: { hasValues: true } }, { models: [Bike] })`, where the application is set up (`events` names the events, all four when missing; `models` the entities, every entity when missing). For it, `record-created` and `record-updated` carry the values of every declared field (`values`: `{ status: { before: 'ready', after: 'rented' } }`, a create only `after`), and `record-trashed` and `record-removed` those the record held when it went, each as `before`, so a product that keeps deleted records has what was deleted. `@IgnoreHistory()` keeps the values of a field out, a counter, a large text or an embedding: it is still named in `fields` of `record-updated` when it changed (since `@leyyo/entity` 2.0.153; before, a field went in only when marked `@InHistory`, which is gone). The id, the isolation, the dates and the users are not repeated, since they stand in the event; a stored field the class does not declare, and an internal one, is only named. A field added later is in the history from then on, so a large one needs its mark when it is written. Without a reader that keeps a history no value is copied and the events carry none.\n\n**The data.** Every event is an `EntityEventData`: the record (`entity`, `id`, `revision`, `isolation`), when (`at`, ISO 8601), who (`by`, the `SysUser` of the call: `user`, `client`, `actor`, `kind`, `source`), whether the repository wrote it on its own (`isSystem`: the workers’ jobs, cascades, the trash purge), the changed stored fields of an update (`fields`), the trash id of a trash (`trashId`) and the values. There is no `record-recovered`: nothing in leyyo brings a trashed record back; a product that does restores it with an `insert`.",
    examples: [
      {
        id: 'history-values',
        title: 'What a history hears when a bike is rented and trashed',
        intro:
          'The back office wants an audit of the bikes: who changed the status, from what to what. The fleet service declares a history reader of `Bike`; from then on its writes leave events with the values of `status`; `batteryPct`, a reading that changes all day, is `@IgnoreHistory`. Here a handler of the outbox prints them; hidden lines start the memory store, sign Defne in at the Kadıköy branch and drain the relay once.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { entities, Entity, IgnoreHistory, Repo } from '@leyyo/entity';
import type { EntityEventData } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing'; // hide
${HARNESS}

// fleet service, src/fleet/bike.entity.ts
${BIKE}

${SETUP}
// fleet service, src/main.ts: the audit of the back office keeps a history of the bikes
entities.hook({ lifecycle: { hasValues: true } }, { models: [Bike] });

const bikes = new BikeRepo();
const bike = await bikes.insert({ status: 'ready', batteryPct: 100 });
await bikes.update(bike.id, { status: 'rented', batteryPct: 64 });
await bikes.trash(bike.id);

// what the history consumer is handed
const outbox = EntityOutbox.create()
  .configure({
    handlers: [
      {
        handle: async (topic, data) => {
          const { revision, by, isSystem, fields, values } = data as EntityEventData;
          out(topic, { revision, by, isSystem, fields, values });
        },
      },
    ],
  })
  .attach();
await drainOutbox(outbox); // hide`,
      },
    ],
    nest: 'No record history in NestJS: an entity subscriber of TypeORM (`EntitySubscriberInterface`, `afterUpdate`) that writes an audit table of your own, and sees only what goes through TypeORM.',
  },
  {
    id: 'consumer',
    level: 'build',
    principles: ['separation-of-concerns', 'bounded-context'],
    label: 'The consumer: a listener with a table of its own',
    summary:
      "The consumer is the product’s code: what it keeps, where and for how long, and who may read it. A common shape is a `@Listener` of `@leyyo/broker` with an `@OnEvent` method per topic it keeps (`@OnEvent('velo.fleet.bike.record-updated')`), writing a table or a collection of its own. Its methods run through the handler pipeline of `@leyyo/core`, so `@Input` checks the data; with `@Input('unknown')` the consumer checks the shape itself with `entityEventCheck.isRecord(topic, data)` of `@leyyo/entity`, as leyyo’s own handlers do, and skips data of another shape. The listener’s group is named after its purpose (`<service>.history`), so every pod of the consumer shares the work.\n\n**Who declares it.** The writing service cannot see a consumer in another service, so the writing service declares it, where it is set up: `entities.hook({ lifecycle: { events: ['record-created', 'record-updated'], hasValues: true } }, { models: [Bike] })`. The relay (`EntityOutbox.create().configure({ broker: 'main' }).attach()` of `@leyyo/entity/outbox`) sends the events to the broker, oldest first; an attached relay alone is not a reader and turns no event on.",
    examples: [
      {
        id: 'history-listener',
        title: 'The audit table of the back office',
        intro:
          'The back office keeps the history of the bikes in a table of its own, filled by a listener. The fleet service declares it as the reader and runs the relay; the memory broker stands for Kafka, and a map stands for the table. Hidden lines start the memory store, sign Defne in, start the application with the listener and deliver the outbox once (`deliver`).',
        kind: 'run',
        logs: false,
        code: `${LISTENER_IMPORTS}
${HARNESS}

// fleet service, src/fleet/bike.entity.ts
${BIKE}

${LISTENER}

${SETUP}
${APP}
// fleet service, src/main.ts: the back office keeps a history of the bikes
entities.hook({ lifecycle: { events: ['record-created', 'record-updated'], hasValues: true } }, { models: [Bike] });

const bikes = new BikeRepo();
const bike = await bikes.insert({ status: 'ready', batteryPct: 100 });
await bikes.update(bike.id, { status: 'rented', batteryPct: 64 });
await bikes.update(bike.id, { batteryPct: 51 }); // only @IgnoreHistory changed: named, no values
await deliver(); // hide

out('rows', [...bikeHistory.values()].map((row) => ({ event: row.event, revision: row.revision, by: row.by.user, values: row.values })));
await app.stop(); // hide`,
      },
    ],
    nest: 'A consumer of `@nestjs/microservices` (`@EventPattern`) that writes an audit table of your own, with the shape of the event and its check written by hand.',
  },
  {
    id: 'delivery',
    level: 'scale',
    principles: ['retry-backoff', 'graceful-degradation'],
    label: 'At least once, in any order',
    summary:
      'The relay and the broker deliver at least once: a retry is safer than a lost event, so the same event may come twice, and a consumer meets it twice without keeping it twice. The record’s key is enough for that: `entity`, `isolation`, `id` and `revision` name one write, so a row is kept once by them (an `INSERT ... ON CONFLICT DO NOTHING` on a unique index of the consumer’s table). The isolation is part of the key since record ids may repeat across tenants. On a broker the relay also sends the id of the event in the `event-id` header (`EVENT_ID_HEADER` of `@leyyo/entity`), the same at every try, so a consumer can drop a copy by the event itself.\n\n**Order.** The events of one record keep their order on the broker (their key is the record’s URN), but a consumer never depends on it: it reads its rows by `revision` (or `at`), so an event that comes late takes its place. One bad message never stops the consumer: data of another shape is skipped and the next message comes.',
    examples: [
      {
        id: 'history-duplicate',
        title: 'A retry sends an update twice',
        intro:
          'During a deploy the broker sent an update of a bike again, after a later update was kept. The audit table keeps one row per write, and the history is read by revision. Hidden lines start the store, the application with the listener of the previous example, and send the copy as a retry would.',
        kind: 'run',
        logs: false,
        code: `${LISTENER_IMPORTS}
${HARNESS}

// fleet service, src/fleet/bike.entity.ts
${BIKE}

${LISTENER}

${SETUP}
${APP}
entities.hook({ lifecycle: { events: ['record-created', 'record-updated'], hasValues: true } }, { models: [Bike] });

const bikes = new BikeRepo();
const bike = await bikes.insert({ status: 'ready', batteryPct: 100 });
await bikes.update(bike.id, { status: 'rented', batteryPct: 64 });
await deliver(); // hide
const rented = lastEvent!; // hide
await bikes.update(bike.id, { status: 'returned', batteryPct: 40 });
await deliver(); // hide
// hide-start
// the copy of revision 2 a retry sends after revision 3 was kept
await brokers.get().publish('velo.fleet.bike.record-updated', { key: \`velo.fleet.Bike:\${bike.id}\`, data: rented });
await (brokers.get() as BrokerMemory).drain();
// hide-end

// back office, src/audit/bike-history.ts: the history of a bike, by revision
const history = [...bikeHistory.values()].sort((a, b) => a.revision - b.revision);
out('history', history.map((row) => \`\${row.revision} \${row.event} \${String(row.values?.['status']?.after)}\`));
await app.stop(); // hide`,
      },
    ],
    nest: 'A consumer of your own that inserts every message, so a retry writes the row twice, and an order of arrival that becomes the order of the audit.',
  },
  {
    id: 'late-reader',
    level: 'scale',
    principles: ['single-source'],
    label: 'A history that starts late',
    summary:
      'A reader counts from the moment it is declared: the need is asked at every write, so a hook added while the application runs gets the events from then on, and `repo.hasLifecycle(event)` says whether an event is written now. The writes made before left no event, and none is written for them afterwards: a history that starts late first sees an older record as a `record-updated` at its current revision, without a `record-created`. A consumer that needs the records as they were when it started reads them once from their service, and keeps the events from then on. On a store that makes no collection by itself (the SQL stores) run the schema step again when the first reader appears, so the outbox collection exists.',
    examples: [
      {
        id: 'history-late',
        title: 'The audit switched on after the bikes were bought',
        intro:
          'The fleet ran for months before the back office asked for an audit; the bikes it had were written when no one read their events. Hidden lines start the memory store, sign Defne in and drain the relay once.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { entities, Entity, IgnoreHistory, Repo } from '@leyyo/entity';
import type { EntityEventData } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing'; // hide
${HARNESS}

// fleet service, src/fleet/bike.entity.ts
${BIKE}

${SETUP}
const bikes = new BikeRepo();
const bike = await bikes.insert({ status: 'ready', batteryPct: 100 }); // months ago: nobody reads
out('before the hook', bikes.hasLifecycle('record-created'));

// fleet service, src/main.ts, a later release: the audit of the back office
entities.hook({ lifecycle: { hasValues: true } }, { models: [Bike] });
out('after the hook', bikes.hasLifecycle('record-created'));
await bikes.update(bike.id, { status: 'rented' });

const outbox = EntityOutbox.create()
  .configure({
    handlers: [
      {
        handle: async (topic, data) => {
          const { revision, values } = data as EntityEventData;
          out(topic, { revision, values }); // the first the audit hears of this bike
        },
      },
    ],
  })
  .attach();
await drainOutbox(outbox); // hide`,
      },
    ],
    nest: 'A TypeORM subscriber sees the writes made after its deploy too; the rows written before are copied into the audit table by a script of your own.',
  },
  {
    id: 'protected-values',
    level: 'scale',
    principles: ['privacy-by-design', 'fail-fast'],
    label: 'Personal and encrypted values',
    summary:
      "A field in the history that is `@Pii` (of `@leyyo/core`) or `@Encrypted`, or whose DTO has a `@Pii` field at any depth, leaves the service of the record only protected: its value goes into the event as a payload of `@leyyo/protect`, marked `isProtected: true`, so a copy of the consumer’s table leaks no personal data. The payload is protected with a chain of purposes: `entity`, `history`, the entity’s FQN, the field, then one per isolation value in the order of the event (`branch=kadikoy`; `branch#sha256=<hex of the value>` when `branch=<value>` passes 256 characters). A consumer that holds the key ring of the writing service opens it with the same chain: `dataProtection.forPurpose('entity').forPurpose('history').forPurpose(fqn).forPurpose(field).forPurpose('branch=kadikoy')`; one without it keeps the payload as it came.\n\n**Without data protection.** With a reader that keeps a history and no data protection set up, such a field is the developer error `leyyo.entity.history-without-protection`, at the first use of the repository, or, for a reader declared later, at the first create, update or delete after it; the write is refused and the record stays, so a value never goes out in clear by mistake. Without such a reader it is no error, since no value is copied.\n\n**Secrets, three ways.** A history outlives the record and more people read it, so the value of a `@Secret` field (of `@leyyo/core`) is never written there unless the field says so (since `@leyyo/entity` 2.0.155; before, it went protected like a `@Pii` one): that it changed is still told in `fields`. `@MaskHistory()` writes `***` for each value, with `isMasked: true` (`null` stays `null`), and needs no data protection. `@KeepHistory({ reason })` keeps the value, protected (`isProtected: true`): the reason is required, so the code does not compile without one, and an empty one is the developer error `leyyo.entity.keep-history-without-reason`; it stands in the announced model (`EntityModelInfo.history`, `model.history` of the manifest: `{ doorCode: { mode: 'kept', reason } }`), never in an event. The marks may stand on a `@Pii` or `@Encrypted` field too; two marks on one field, or `@KeepHistory` on a field that is none of the three, are `leyyo.entity.history-marks`. A `@Secret` field inside a DTO is left out of the DTO’s value, which then says `isPartial: true`; `@KeepHistory` on the field that holds the DTO keeps it. Whoever restores a record from a history skips the masked values and knows a partial one lacks something: neither may overwrite what the record holds.",
    examples: [
      {
        id: 'history-protected',
        title: 'The customer’s e-mail in the history, without the e-mail',
        intro:
          'The data protection officer asked one question before the audit went live: “what if someone copies its table?” The e-mail of an order arrives as a payload of `@leyyo/protect`; the total is a plain value. Hidden lines make a master key for the run, start the key ring in memory and the store, sign Defne in and drain the relay once.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto'; // hide
import { config, defineNamespace, Field, Pii } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { entities, Entity, Repo } from '@leyyo/entity';
import type { EntityEventData } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { drainOutbox } from '@leyyo/entity/testing'; // hide
import { dataProtection, keyRing } from '@leyyo/protect';
${HARNESS}

// shop service, src/orders/order.entity.ts
const FQN = defineNamespace('velo.shop');

@Entity(FQN, { isolation: ['branch'] })
class Order {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Email')
  @Pii()
  email!: string;

  @Field('leyyo.core.Integer')
  total!: number;
}

class OrderRepo extends Repo<Order> {
  constructor() {
    super(Order, { collection: 'orders' });
  }
}

// hide-start
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
dataProtection.attachMemory('main', { memory: { reason: 'an example' } });
await keyRing.refresh();
// hide-end
${SETUP}
entities.hook({ lifecycle: { events: ['record-created'], hasValues: true } }, { models: [Order] });
await new OrderRepo().insert({ email: 'ayse@example.com', total: 1499 });

// back office, src/audit/order-history.handler.ts
const emails = dataProtection.forPurpose('entity').forPurpose('history').forPurpose('velo.shop.Order').forPurpose('email').forPurpose('branch=kadikoy');
const outbox = EntityOutbox.create()
  .configure({
    handlers: [
      {
        handle: async (topic, data) => {
          const { email, total } = (data as EntityEventData).values!;
          out('total', total);
          out('email.isProtected', email!.isProtected);
          out('payload has the e-mail', String(email!.after).includes('ayse')); // what a copy of the table shows
          out('opened with the key ring', JSON.parse(emails.unprotect(String(email!.after))));
        },
      },
    ],
  })
  .attach();
await drainOutbox(outbox); // hide`,
      },
      {
        id: 'history-unprotected',
        title: 'A history declared before data protection was set up',
        intro:
          'A new service declared a history of its callbacks, whose phone number is `@Pii`, before anyone set up `@leyyo/protect`. The first write is refused instead of sending the number in clear. Hidden lines start the memory store and sign Defne in.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Field, Pii } from '@leyyo/core';
import { entities, Entity, Repo } from '@leyyo/entity';
${HARNESS}

const FQN = defineNamespace('velo.workshop');

@Entity(FQN, { isolation: ['branch'] })
class Callback {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  @Pii()
  phone!: string;
}

class CallbackRepo extends Repo<Callback> {
  constructor() {
    super(Callback, { collection: 'callbacks' });
  }
}

${SETUP}
entities.hook({ lifecycle: { hasValues: true } }, { models: [Callback] });
try {
  await new CallbackRepo().insert({ phone: '+90 555 014 2042' });
} catch (e) {
  out('code', (e as DeveloperError).code);
  out('params', (e as DeveloperError).params);
}`,
      },
    ],
    nest: 'The audit table copies the column as it is, personal data included, or the team leaves the column out of the audit.',
  },
  {
    id: 'reads',
    level: 'scale',
    principles: ['privacy-by-design', 'separation-of-concerns'],
    label: 'Who read which records',
    summary:
      "A history tells who changed a record; for health records, salaries or customers a product may also have to tell who looked at it. Since `@leyyo/entity` 2.0.154 a reader of reads is declared like a history, for the entities where it matters: `entities.hook({ reads: {} }, { models: [Patient, Salary] })`, or `entities.hook({ reads: { except: [Country] } })` for every entity but some. Off by default: without such a reader nothing is kept. The repositories then write who read which records to the outbox, and the product keeps them as it keeps a history, in a consumer of its own.\n\n**One event holds many reads** (`{entity}.records-read`, `EntityReadsData`): `{ kind, ids, by, at, address, permission, isolation, correlationId }`, where `kind` is `record` (by ids or a unique value), `list`, `report` (no record shown) or `raw`. `by.source` names the route (`GET /patients/:id`), `address` is what `entityContext.use({ address })` reads, and `permission` what `entityContext.use({ permission })` reads. What counts: `find`, `get`, `getMany`, `findBy`, `getBy`, `list`, `report`, `raw` and the same of `across()`. A list is one read with the ids it showed, never one per record; a record asked several times in one call is one read; one that was not found, or that the caller may not read, is none, and neither are `exists`, refs, lookups and the repository’s own reads. `await entities.withoutReads(() => ...)` leaves out a route or a job that shows the records to no one.\n\n**Never a value.** Of a filter only the names of its fields go, and whether there was a search text, since the email someone looked for is personal too. The ids, the user and the address are personal data all the same: the product says how long it keeps them.\n\n**A read never waits for its trace.** Reads are kept in the process and written together after a second (at once from 500 on), and when the application stops. A store that takes no write fails no read: they are tried again every 5 s, the newest 10,000 of an entity are kept, and lost ones are counted. This is a record of use, not a gate. The outbox collection is made by the schema step once a reader is declared (`leyyo run entity.schema`).\n\n**Are the reads being written?** A trail with a gap nobody noticed is worse than none, so the reads that wait tell their health without the log. `entities.readsHealth()` answers `{ entity, waiting, oldestAgeMs?, failedWrites, lost, isFailing }` for each entity, and a hook with `readsHealth(health)` is called when a write fails, when reads are lost and when a write works again. Four metrics say the same, with the entity as their only label: `entity_reads_waiting`, `entity_reads_oldest_seconds` (both as of the last try to write), `entity_reads_write_failures_total` and `entity_reads_lost_total`. None tells an id, a user or a filter.\n\n**Two kinds of loss.** A known one is in `lost`: reads past the 10,000, or still waiting at a stop while no store takes them. After an overflow the next event the process writes says it too (`EntityReadsData.lost`), so the trail itself shows the gap. An unknown one is what a killed process still held, usually the reads of its last second, and no count has it. Look for a pod that ended while its `entity_reads_waiting` was above 0; that last value is an estimate, not a count. `@IgnoreAudit('<reason>')` (`@leyyo/entity` 2.0.168) says what `withoutReads` does as a mark: on an entity its ordinary reads are not kept (`raw` and `across()` still are, as they pass its isolation), on a method every read inside it. The reason is required, and the start stops on a class that is no entity and on a method that also has `@Audited` of `@leyyo/security-audit`: a change, an export or a secret shown is never left out.",
    examples: [
      {
        id: 'history-reads',
        title: 'Who looked at a patient’s record',
        intro:
          'The clinic must answer a patient who asks who opened their record. The service declares a reader of reads for `Patient` and says where a call came from; every read of a patient then leaves its trace in the outbox, without a value of the record.',
        source: 'entity-mono workspaces/base/README.md, "Who read what" (entity-u1194)',
        kind: 'code',
        result:
          "`GET /patients/p-7` leaves `clinic.records.patient.records-read` with `{ kind: 'record', ids: ['p-7'], by: { user: 'dr-aydin', source: 'GET /patients/:id' }, address: '10.0.4.17', … }`; a list of 20 patients is one read with 20 ids.",
        code: `// clinic service, src/main.ts
entities.hook({ reads: {} }, { models: [Patient] });
entityContext.use({ address: () => caller.ip }); // where a read came from

// a nightly export that shows the records to no one
await entities.withoutReads(() => exportPatients());`,
      },
      {
        id: 'history-reads-health',
        title: 'The outbox was down, and nobody knew the trail had a gap',
        intro:
          'The database of the outbox refused writes for an hour. The clinic went on working, as it should, but the auditors later found patients without a single read that hour. Now the on-call is told when writing starts to fail, when reads are lost and when it works again.',
        source:
          'entity-mono workspaces/base/README.md, "Who read what" (entity-t1224 to entity-t1227)',
        kind: 'code',
        result:
          'The first failed write calls the hook with `isFailing: true`, the first one that works again with `isFailing: false`; `lost` above its last value means the trail has a gap of that many reads.',
        code: `// clinic service, src/main.ts
entities.hook(
  {
    reads: {},
    readsHealth: ({ entity, waiting, lost, isFailing }) =>
      log.warn(isFailing ? 'reads are not written' : 'reads are written again', { entity, waiting, lost }),
  },
  { models: [Patient] },
);

// GET /admin/reads-health
return entities.readsHealth();`,
      },
    ],
    nest: 'An interceptor of your own that logs the ids of each answer, with the user and the route; a list, a filter and a failed read are told apart by hand.',
  },
];
