/**
 * The outbox and sagas page (`/outbox-sagas/`), in four parts: a record and its event in
 * one write, the relay, a saga of commands; a send that fails, compensation, retries and timeouts,
 * keys and idempotent starts, waiting for an event and deadlines, waiting for the reply of a
 * queued command, failed runs and the metrics,
 * mistakes; a run taken over after a crash, order and claims, the same sagas on Temporal and
 * what differs there. The examples run the outbox of `@leyyo/entity` on its memory store and `@leyyo/flow-saga`
 * with commands of `@leyyo/cqrs` handled in the process. Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate outbox` (`commands/examples.cjs`);
 * its outputs go into `outbox.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`). Each example starts from a
 * moment of a Velo developer told in its intro and shows the code where it lives in the app, with
 * its file name; the test application, the memory store and the stand-in services are hidden
 * (`// hide`), and the intro says what they stand for.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The entity and the repository of an outbox example, named per example (FQNs are process-wide). */
const entityOf = (name: string): string => `@Entity(FQN)
class ${name} {
  @Field('string')
  id!: string;

  @Field('string')
  bike!: string;

  @Field('string')
  status!: string;
}
class ${name}Repo extends Repo {
  constructor() {
    super(${name}, { collection: '${name.toLowerCase()}s', ids: 'given' });
  }
}`;

/** The test application of an outbox example (hidden on the page). */
const OUTBOX_APP =
  'const app = await testKit.app({ setup: () => void MemoryRecordStore.create().attach() }); // hide';

/**
 * The commands and the saga of a saga example: a rental reserves, charges and unlocks. The
 * handlers stand in for the fleet, payment and lock services and are hidden on the page; `sent`
 * lists the commands they got, `services` says how each answers.
 */
const commandsOf = (saga: string): string => `const FQN = defineNamespace('velo.rental');

// The commands of the fleet, payment and lock services (in the app, from their types packages)
@CqrsCommand()
class ReserveBike extends CommandDto<string> {
  @Field('string')
  bike!: string;

  @Field('string')
  key!: string;
}
@CqrsCommand()
class ReleaseBike extends CommandDto {
  @Field('string')
  reservation!: string;
}
@CqrsCommand()
class ChargeCard extends CommandDto<string> {
  @Field('number')
  amount!: number;

  @Field('string')
  key!: string;
}
@CqrsCommand()
class RefundCard extends CommandDto {
  @Field('string')
  payment!: string;
}
@CqrsCommand()
class UnlockBike extends CommandDto {
  @Field('string')
  bike!: string;
}

// hide-start
const sent: string[] = [];
const services = { charge: 'ok', unlock: 'ok', refund: 'ok', busyLeft: 0 };
@CqrsCommandHandler(ReserveBike)
class ReserveBikeHandler implements CommandExecutor<ReserveBike> {
  execute(c: ReserveBike): string {
    sent.push(\`reserve \${c.bike}\`);
    return \`res-\${c.bike}\`;
  }
}
@CqrsCommandHandler(ReleaseBike)
class ReleaseBikeHandler implements CommandExecutor<ReleaseBike> {
  execute(c: ReleaseBike): void {
    sent.push(\`release \${c.reservation}\`);
  }
}
@CqrsCommandHandler(ChargeCard)
class ChargeCardHandler implements CommandExecutor<ChargeCard> {
  execute(c: ChargeCard): string {
    sent.push(\`charge \${c.amount}\`);
    if (services.charge === 'busy' && services.busyLeft-- > 0) throw new ServiceUnavailableError('the payment service is busy');
    if (services.charge === 'down') throw new ServiceUnavailableError('the payment service is down');
    return \`pay-\${c.amount}\`;
  }
}
@CqrsCommandHandler(RefundCard)
class RefundCardHandler implements CommandExecutor<RefundCard> {
  execute(c: RefundCard): void {
    sent.push(c.payment === '' ? 'refund: nothing was charged' : \`refund \${c.payment}\`);
    if (services.refund === 'down') throw new ServiceUnavailableError('the payment service is down');
  }
}
@CqrsCommandHandler(UnlockBike)
class UnlockBikeHandler implements CommandExecutor<UnlockBike> {
  execute(c: UnlockBike): void {
    sent.push(\`unlock \${c.bike}\`);
    if (services.unlock === 'refuse') throw new ConflictError('The bike is out of order', { bike: c.bike });
  }
}
const HANDLERS = [ReserveBikeHandler, ReleaseBikeHandler, ChargeCardHandler, RefundCardHandler, UnlockBikeHandler];
// hide-end

// No transaction spans the three services, so every step that can be undone says how
const startRental = sagas.define<{ bike: string; amount: number }>({
  fqn: FQN.of('${saga}'),
  steps: [
    {
      name: 'reserve-bike',
      run: (d, ctx) => Object.assign(new ReserveBike(), { bike: d.bike, key: ctx.key }),
      compensate: (d, r) => Object.assign(new ReleaseBike(), { reservation: r['reserve-bike'] as string }), // give the bike back
    },
    {
      name: 'charge-card',
      run: (d, ctx) => Object.assign(new ChargeCard(), { amount: d.amount, key: ctx.key }), // payments charges once per key
      compensate: (d, r) => Object.assign(new RefundCard(), { payment: (r['charge-card'] as string | undefined) ?? '' }), // a refund of nothing does nothing
      retry: { times: 2, delayMs: 5 }, // payments is busy now and then
    },
    { name: 'unlock-bike', run: (d) => Object.assign(new UnlockBike(), { bike: d.bike }) }, // once the lock opens, the ride has begun
  ],
});`;

const importsOf = (
  entity = 'RecordStoreHost',
): string => `import { ConflictError, defineNamespace, Field, ServiceUnavailableError } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { ${entity} } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test'; // hide`;

/** The test application of a saga example (hidden on the page). */
const SAGA_APP =
  'const app = await testKit.app({ classes: [RecordStoreHost, SagaHost, ...HANDLERS], setup: () => void MemoryRecordStore.create().attach() }); // hide';

/** The intro sentence of a saga example whose services are stand-ins. */
const STAND_INS =
  'The fleet, payment and lock services are stand-ins here, command handlers in the same process (hidden), and `sent` is the list of commands they received, as their logs would show it. The runs are kept on the memory record store; in the app they live in the database the service already has.';

/** The commands, handlers and stand-ins of the bank transfer examples (`waitFor`). */
const transferOf = (): string => `const FQN = defineNamespace('velo.rental');
const DAY = 86_400_000;

@CqrsCommand()
class HoldBike extends CommandDto<string> {
  @Field('string')
  bike!: string;
}
@CqrsCommand()
class FreeBike extends CommandDto {
  @Field('string')
  hold!: string;
}
@CqrsCommand()
class OpenLock extends CommandDto {
  @Field('string')
  bike!: string;
}
// hide-start
const sent: string[] = [];
@CqrsCommandHandler(HoldBike)
class HoldBikeHandler implements CommandExecutor<HoldBike> {
  execute(c: HoldBike): string {
    sent.push(\`hold \${c.bike}\`);
    return \`hold-\${c.bike}\`;
  }
}
@CqrsCommandHandler(FreeBike)
class FreeBikeHandler implements CommandExecutor<FreeBike> {
  execute(c: FreeBike): void {
    sent.push(\`free \${c.hold}\`);
  }
}
@CqrsCommandHandler(OpenLock)
class OpenLockHandler implements CommandExecutor<OpenLock> {
  execute(c: OpenLock): void {
    sent.push(\`open \${c.bike}\`);
  }
}
const HANDLERS = [HoldBikeHandler, FreeBikeHandler, OpenLockHandler];
// hide-end`;

/** The steps of a rental paid by bank transfer, for `transferOf`. */
const transferSagaOf = (
  saga: string,
): string => `// The bike is held while the money is on its way; no ride starts before it arrives
const payByTransfer = sagas.define<{ bike: string; orderId: string }>({
  fqn: FQN.of('${saga}'),
  timeoutMs: 7 * DAY, // no rental stays open longer than a week, whatever its steps do
  steps: [
    {
      name: 'hold-bike',
      run: (d) => Object.assign(new HoldBike(), { bike: d.bike }),
      compensate: (d, r) => Object.assign(new FreeBike(), { hold: r['hold-bike'] as string }),
    },
    // wait for the bank, by the order id the rider wrote on the transfer
    { name: 'paid', waitFor: { event: 'velo.payments.transfer-received', key: (d) => d.orderId, timeoutMs: 3 * DAY } },
    { name: 'open-lock', run: (d) => Object.assign(new OpenLock(), { bike: d.bike }) },
  ],
});`;

/** The setup of a waiting example: the app, and a delayer that wakes nothing (`sagas.wake` does). */
const WAIT_APP = `${SAGA_APP}
// main.ts: sagas.use({ delayer: delayedDelayer('leyyo.flow.saga', (id, at) => sagas.wake(id, at)) })
sagas.use({ delayer: { schedule: async () => undefined } }); // hide
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString(); // hide`;

/** The commands, handlers and the stand-in of the payments queue of the reply examples. */
const queueOf = (saga: string): string => `const FQN = defineNamespace('velo.rental');
const DAY = 86_400_000;

@CqrsCommand()
class HoldBike extends CommandDto<string> {
  @Field('string')
  bike!: string;
}
@CqrsCommand()
class FreeBike extends CommandDto {
  @Field('string')
  hold!: string;
}
@CqrsCommand()
class ChargeCard extends CommandDto<string> {
  @Field('number')
  amount!: number;

  @Field('string')
  key!: string;
}
@CqrsCommand()
class RefundCard extends CommandDto {
  @Field('string')
  payment!: string;
}
@CqrsCommand()
class OpenLock extends CommandDto {
  @Field('string')
  bike!: string;
}
// hide-start
const sent: string[] = [];
@CqrsCommandHandler(HoldBike)
class HoldBikeHandler implements CommandExecutor<HoldBike> {
  execute(c: HoldBike): string {
    sent.push(\`hold \${c.bike}\`);
    return \`hold-\${c.bike}\`;
  }
}
@CqrsCommandHandler(FreeBike)
class FreeBikeHandler implements CommandExecutor<FreeBike> {
  execute(c: FreeBike): void {
    sent.push(\`free \${c.hold}\`);
  }
}
@CqrsCommandHandler(RefundCard)
class RefundCardHandler implements CommandExecutor<RefundCard> {
  execute(c: RefundCard): void {
    sent.push(\`refund \${c.payment}\`);
  }
}
@CqrsCommandHandler(OpenLock)
class OpenLockHandler implements CommandExecutor<OpenLock> {
  execute(c: OpenLock): void {
    sent.push(\`open \${c.bike}\`);
  }
}
const HANDLERS = [HoldBikeHandler, FreeBikeHandler, RefundCardHandler, OpenLockHandler];
let jobs = 0;
let isWorkerFast = false;
const paymentsQueue: CqrsTransport = {
  tech: 'queue',
  canCarryQueries: false,
  send: async (command) => {
    const jobId = \`job-\${++jobs}\`;
    sent.push(\`queued \${jobId}: charge \${(command as ChargeCard).amount}\`);
    if (isWorkerFast) await sagas.reply({ jobId, result: \`pay-\${(command as ChargeCard).amount}\` });
    return jobId;
  },
};
cqrsCommands.route(ChargeCard, paymentsQueue);
// hide-end
// main.ts: cqrsCommands.route(ChargeCard, cqrsQueue({ queue: 'payments.charge-card', reply: 'payments.replies' }));
//          cqrsQueueReplies('payments.replies', (reply) => sagas.reply(reply));

const rentByCard = sagas.define<{ bike: string; amount: number }>({
  fqn: FQN.of('${saga}'),
  steps: [
    {
      name: 'hold-bike',
      run: (d) => Object.assign(new HoldBike(), { bike: d.bike }),
      compensate: (d, r) => Object.assign(new FreeBike(), { hold: r['hold-bike'] as string }),
    },
    {
      name: 'charge-card',
      awaitReply: { timeoutMs: DAY }, // the queue answers only a job id; the payment id comes on the reply queue
      run: (d, ctx) => Object.assign(new ChargeCard(), { amount: d.amount, key: ctx.key }),
      compensate: (d, r) => Object.assign(new RefundCard(), { payment: r['charge-card'] as string }),
    },
    { name: 'open-lock', run: (d) => Object.assign(new OpenLock(), { bike: d.bike }) },
  ],
});

const app = await testKit.app({ classes: [RecordStoreHost, SagaHost, ...HANDLERS], setup: () => void MemoryRecordStore.create().attach() }); // hide
sagas.use({ delayer: { schedule: async () => undefined } }); // hide`;

const queueImportsOf = (
  entity = 'RecordStoreHost',
): string => `import { defineNamespace, Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor, type CqrsTransport } from '@leyyo/cqrs';
import { ${entity} } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test'; // hide`;

const QUEUE_INTRO =
  'The fleet and lock services are stand-ins (hidden), and so is the payments queue: like `cqrsQueue({ queue, reply })`, its `send` queues the command and answers the id of its job (`job-1`, ...). `sent` is what the services received. The example hands on the replies that `cqrsQueueReplies` would take off the reply queue.';

export const OUTBOX_SECTIONS: readonly PiiSink[] = [
  {
    id: 'outbox',
    principles: ['single-source'],
    level: 'build',
    label: 'A record and its event, one write',
    summary:
      'Saving a rental and then publishing "rental started" are two writes to two systems, and sooner or later one happens without the other: the pod dies between the two, the broker is down, or the save is rolled back after the publish went out. Then billing never hears of a rental, or hears of one that does not exist. The outbox closes that gap. A write of a repository of `@leyyo/entity` puts its events into the `leyyo_broker_outbox` collection of the same store (`ENTITY_OUTBOX_COLLECTION` of `@leyyo/entity/outbox`; `outbox` before `@leyyo/entity` 2.0.171), in the transaction of the record: the record and its events are written together or not at all, so an update refused on a stale revision (`RevisionConflictError`) adds no event either. A write leaves its lifecycle event (`{entity}.record-created`, `.record-updated`, `.record-trashed`, `.record-removed`) only when something reads it (since entity 2.0.129): leyyo’s own readers (a relation that marks or cascades, a feed, a stored rollup) are found by themselves, every other one is declared by the writing service with `entities.hook({ lifecycle: { events? } }, { models? })`, a reader in another service too. An attached relay alone is not a reader. A caller adds its own events with `events` on `insert` and `update`. Each event is keyed by the record’s URN and numbered within its write (`revision`, `seq`), so the events of one record keep their order. Nothing is published yet: the relay does that, after the write. Why it is built this way: the database already has a transaction and the broker cannot join it, so the event is written where the transaction is and sent afterwards. The cost is one outbox row per event something reads, in a transaction with the record; a write nothing reads the events of is its record alone, without a transaction (on PostgreSQL, over 1 000 writes: a create 1 statement instead of 4, an update 2 instead of 6). A trash needs a transaction, so a repository refuses a store without transactions the first time it uses it (`leyyo.entity.no-transactions`), never on a later write.',
    examples: [
      {
        id: 'outbox-write',
        title: 'Billing never heard of forty rentals',
        intro:
          'A pod restarted between `save()` and `publish()` during a deploy, and billing never heard of forty rentals; finance found them a month later. Now the rental and its "started" event are one write. The store is the memory record store here (hidden); in the app it is the database the rentals already live in.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.service.ts
import { defineNamespace, Field } from '@leyyo/core';
import { entities, Entity, Repo } from '@leyyo/entity';
import { ENTITY_OUTBOX_COLLECTION } from '@leyyo/entity/outbox';
import { recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rental');

${entityOf('Rental')}

${OUTBOX_APP}
entities.hook({ lifecycle: { events: ['record-created'] } }, { models: [Rental] }); // billing reads them
const rentals = new RentalRepo();

async function startRental(id: string, bike: string): Promise<void> {
  // The rental and the news of it: both are written, or neither
  await rentals.insert({ id, bike, status: 'open' }, { events: [{ topic: 'velo.rental.rental-started', data: { bike } }] });
}

await startRental('r-1042', 'b-17');

// A look into the outbox table: the record's own event and ours, waiting for the relay
const outbox = await recordStores.get().collection(ENTITY_OUTBOX_COLLECTION).find({ isConsistent: true });
const waiting = outbox.map(({ value: e }) => ({ topic: e['topic'], key: e['key'], revision: e['revision'], seq: e['seq'] }));
out('waiting', waiting);
await app.stop(); // hide`,
      },
    ],
    nest: 'The official `@nestjs/outbox` (1.0) adds the message to the caller’s transaction (`outbox.add(tx, message)`) and relays it after the commit; without it, a TypeORM transaction and a separate `client.emit(...)` of `@nestjs/microservices`, with the gap between them left to the application.',
  },
  {
    id: 'relay',
    principles: ['retry-backoff'],
    level: 'build',
    label: 'The relay',
    summary:
      "The relay of `@leyyo/outbox` reads the oldest events, sends each and deletes it once sent. `EntityOutbox.create().configure({ ... }).attach()`, from the subpath `@leyyo/entity/outbox`, sets up the outbox `main` of the repositories: to a broker (`{ broker: 'main' }`, named, loaded with the first event, or given; every event on its own topic with the URN as its key, so a partitioned broker keeps a record’s events in one partition), or, in a service without a broker, to handlers in the same process (`{ handlers: [worker, feeder] }`, each an `OutboxHandler`), one after the other. `OutboxHost` of `@leyyo/outbox` puts the outboxes into the lifecycle: it starts the relays once the start succeeded and stops them at drain; a relay waits `OutboxSettings.intervalMs` (1 s) between rounds when nothing was due. `outbox.runOnce()` sends one batch by hand and answers how many events it sent; the next round finds nothing left. `outboxes.get('main').tick(deadline)` sends batches for a platform cron. Delivery is at least once: a pod that dies after the send and before the delete sends the event again, so a handler is written to take the same event twice (a receipt keyed by the rental, a counter that remembers what it counted). Which pod runs it? Every pod may: a relay claims each event before it sends it, so two relays never send one event (see order and claims).",
    examples: [
      {
        id: 'outbox-handlers',
        title: 'Receipts and ride stats, before there is a broker',
        intro:
          'Velo’s rental service runs alone for now, with no Kafka to talk to; the receipt mailer and the ride stats live in the same process. They should still hear of a ride only once it is saved, and in the order it happened: opened, then closed.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { defineNamespace, Field } from '@leyyo/core';
import { entities, Entity, Repo, type OutboxHandler } from '@leyyo/entity';
import { ENTITY_OUTBOX_COLLECTION, EntityOutbox } from '@leyyo/entity/outbox';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rental');

${entityOf('Ride')}

const handled: string[] = []; // what the two handlers did, in order
const receipts: OutboxHandler = { handle: async (topic) => void handled.push(\`receipts \${topic}\`) };
const stats: OutboxHandler = { handle: async (topic) => void handled.push(\`stats \${topic}\`) };

${OUTBOX_APP}
entities.hook({ lifecycle: {} }, { models: [Ride] }); // the two handlers read the rides' events
const rides = new RideRepo();
await rides.insert({ id: 'ride-7', bike: 'b-17', status: 'open' });
await rides.update('ride-7', { status: 'closed' }, { revision: 1, events: [{ topic: 'velo.rental.rental-closed', data: { minutes: 25 } }] });

// In the app OutboxHost of @leyyo/outbox starts the relay, and it runs a round every second
const outbox = EntityOutbox.create().configure({ handlers: [receipts, stats] }).attach(); // later: { broker: 'main' }
const sentCount = await outbox.runOnce();
out('sentCount', sentCount);
out('handled', handled);
await app.stop(); // hide`,
      },
    ],
    nest: 'A cron job or an interval that polls an outbox table and calls `client.emit(...)`, written per project.',
  },
  {
    id: 'saga',
    principles: ['separation-of-concerns'],
    level: 'build',
    label: 'A saga of commands',
    summary:
      "A business process that crosses services has no transaction to lean on: starting a rental reserves the bike (the fleet service), charges the card (payments) and unlocks the bike (the lock service), each in a database of its own. So every step that can be undone has a compensating step, and when a later step fails the completed ones are undone in reverse order: that is a saga. `sagas.define` of `@leyyo/flow-saga` lists the steps in order; each step answers a command of `@leyyo/cqrs`, sent through `cqrsCommands.send`, so it is handled in the process or routed to the service that owns it, with the validation, the log line, the metrics and the span of the bus. leyyo chose orchestration over choreography here: one definition lists the steps in order and a driver runs them, rather than each service reacting to the events of the others. Why: the order of the steps and how far a run got are kept in one place, its run record, so a failure knows exactly which steps to undo and a run left by a pod that died is taken over from that record; with choreography that state is spread over the services, and no one place can tell what to undo. What a step’s handler returns is kept under its name (`results['reserve-bike']`) for the later steps and the compensations; a step whose handler returns nothing keeps `null`. The state of every run is a record of the entity `leyyo.flow.saga.SagaRun`, written after every step with its revision, and its end goes to the outbox in the same transaction as its last state: `{saga}.completed`, `.compensated` or `.failed` (`saga.topics` names the three, `velo.rental.start-rental.completed` and so on).",
    examples: [
      {
        id: 'saga-start',
        title: 'Starting a rental across three services',
        intro: `A rider taps "Start ride": the fleet reserves the bike, payments charges the card, the lock opens. ${STAND_INS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/start-rental.saga.ts
${importsOf('RecordStoreHost, recordStores')}

${commandsOf('StartRental')}

${SAGA_APP}

const rental = await startRental.start({ bike: 'b-17', amount: 12 });
out('rental.status', rental.status);
out('rental.results', rental.results);
out('sent', sent);

// The end of the run waits in the outbox, written with its last state
const outbox = await recordStores.get().collection(ENTITY_OUTBOX_COLLECTION).find({ isConsistent: true });
out('topics', outbox.map((r) => r.value['topic']));
await app.stop(); // hide`,
      },
    ],
    nest: 'The official `@nestjs/workflows` (1.0): durable workflows as plain async code with journaled steps, timers, signals and compensations on PostgreSQL or MySQL (not measured here). The sagas of `@nestjs/cqrs` are a stream of events mapped to commands (`@Saga() ... ofType(...)`), with no state, no compensation and no recovery.',
  },
  {
    id: 'outbox-failures',
    nest: 'Whatever the hand-written poller does: usually a retry count in the outbox table, and no rule that keeps the later events of a record behind a failed one.',
    principles: ['retry-backoff', 'graceful-degradation'],
    level: 'scale',
    label: 'A send that fails',
    summary:
      'Two kinds of failure, told apart by the error. An unavailable broker or handler (`ServiceUnavailableError`) stops the round: the round throws it, nothing is wrong with the events, so none counts a failure (their `attempts` stay 0) and they all wait for the next round; an hour of broker outage never parks a healthy event. Any other failure is the event’s own: it counts `attempts`, keeps the name of the error in `failure` and waits until `retryAt` (`OutboxSettings` of `@leyyo/outbox`: `retryMs`, 1 s, doubling up to 5 minutes), while the round goes on with the events of other records. The later events of its record wait behind it, so a consumer never sees an update of a trip before its creation. After `OutboxSettings.maxAttempts` (10) failures the event is parked (`parkedAt`) and logged as an error: it stays in the outbox and holds the later events of its record until an operator removes `parkedAt`, while the events of other records flow. A `DeveloperError` (a mistake in the code or its setup) parks it at the first failure, since a retry would not fix it, and so does an error with a client status (4xx) other than 408, 409, 423, 425 and 429, since the target refuses the message as it is.',
    examples: [
      {
        id: 'outbox-failures',
        title: 'A rejected event, and the update that waits behind it',
        intro:
          'Billing had no tariff yet for a new e-bike model and rejected the trip’s "created" event. The trip’s update waited behind it, so billing never saw an update of a trip it did not know. With `maxAttempts: 2` the second rejection parks the event for a person; the update keeps waiting behind it until someone removes `parkedAt`, and the events of other trips go on.',
        kind: 'run',
        logs: false,
        code: `// src/billing/billing.handler.ts
import { ConflictError, defineNamespace, Field } from '@leyyo/core';
import { entities, Entity, Repo, type OutboxHandler } from '@leyyo/entity';
import { ENTITY_OUTBOX_COLLECTION, EntityOutbox } from '@leyyo/entity/outbox';
import { recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rental');

${entityOf('Trip')}

const billed: string[] = [];
const billing: OutboxHandler = {
  handle: async (topic) => {
    if (topic.endsWith('record-created')) throw new ConflictError('The tariff of the bike is missing');
    billed.push(topic);
  },
};
const outboxEvents = async () => (await recordStores.get().collection(ENTITY_OUTBOX_COLLECTION).find({ isConsistent: true })).map((r) => r.value);

${OUTBOX_APP}
entities.hook({ lifecycle: {} }, { models: [Trip] }); // billing reads the trips' events
const trips = new TripRepo();
await trips.insert({ id: 'trip-3', bike: 'b-17', status: 'open' });
await trips.update('trip-3', { status: 'closed' }, { revision: 1 });
const outbox = EntityOutbox.create().configure({ handlers: [billing], retryMs: 5, maxAttempts: 2 }).attach();

out('first round', await outbox.runOnce());
out('waiting', (await outboxEvents()).map((e) => ({ topic: e['topic'], attempts: e['attempts'], failure: e['failure'] })));

await new Promise((resolve) => setTimeout(resolve, 20)); // hide
out('second round', await outbox.runOnce());
out('parked', (await outboxEvents()).filter((e) => e['parkedAt'] !== undefined).map((e) => e['topic']));
out('billed', billed);
await app.stop(); // hide`,
      },
      {
        id: 'outbox-failures-down',
        title: 'Billing is down for a deploy',
        intro:
          'Billing deploys twice a day and is gone for a minute each time. Those minutes say nothing about the events, so the round stops at once and the event waits for the next one, with no failure counted against it.',
        kind: 'run',
        logs: false,
        code: `// src/billing/billing.handler.ts
import { defineNamespace, Field, ServiceUnavailableError } from '@leyyo/core';
import { entities, Entity, Repo, type OutboxHandler } from '@leyyo/entity';
import { EntityOutbox } from '@leyyo/entity/outbox';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rental');

${entityOf('Tour')}

const billing: OutboxHandler = {
  handle: async () => {
    throw new ServiceUnavailableError('billing is down'); // what the client throws while billing restarts
  },
};

${OUTBOX_APP}
entities.hook({ lifecycle: {} }, { models: [Tour] }); // billing reads the tours' events
const tours = new TourRepo();
await tours.insert({ id: 'tour-8', bike: 'b-18', status: 'open' });
const outbox = EntityOutbox.create().configure({ handlers: [billing] }).attach();

try {
  await outbox.runOnce();
} catch (e) {
  out('error', (e as Error).name);
}
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'compensation',
    nest: 'Compensations are steps of a workflow of `@nestjs/workflows`; in `@nestjs/cqrs` a saga maps events to the next command, and undoing is more events and handlers written by hand.',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'Compensation',
    summary:
      'When a step fails, the steps that completed are undone from the last one back, each by its `compensate` command; a step without one is skipped. Why in reverse: a later step may build on the earlier ones (its command and its compensation read their `results`), so what depends on a step is undone before that step. A refusal (an error with a 4xx status but 408 and 429, or a `DeveloperError`) means the handler did nothing, so the refused step itself is not undone. The run ends `compensated`, with the error that started it (`error`: step, name, message). A compensation that keeps failing is tried as the step would be (here three refunds), then stops the run as `failed`, logged as an error, with the steps before it left as they are and `compensationError` set. The driver does not guess what a half-done undo left behind; a person looks at it (`sagas.runs.list` with `status` `failed`) and tries the compensation again or closes the run (see a person handles a failed run). A compensating command must do nothing harmful when there is nothing to undo, since it may run for a step whose effect is unknown (see retries).',
    examples: [
      {
        id: 'saga-compensate',
        title: 'A bike that will not unlock',
        intro: `The rider was charged, then the lock said the bike was out of order (a 409). The charge is refunded and the reservation released, last step first; the refused unlock did nothing, so it is not undone. ${STAND_INS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/start-rental.saga.ts
${importsOf()}

${commandsOf('StartRide')}

${SAGA_APP}
services.unlock = 'refuse'; // hide

const rental = await startRental.start({ bike: 'b-17', amount: 12 });
out('rental.status', rental.status);
out('rental.error', rental.error);
out('sent', sent);
await app.stop(); // hide`,
      },
      {
        id: 'saga-compensate-failed',
        title: 'The refund fails too: a person takes over',
        intro: `The bike is out of order again, and this time payments is down when the refund goes out. Three refunds fail; the run stops as \`failed\` and keeps the reservation as it is, so nobody guesses what state things are in. ${STAND_INS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/start-rental.saga.ts
${importsOf()}

${commandsOf('StartRideRefund')}

${SAGA_APP}
Object.assign(services, { unlock: 'refuse', refund: 'down' }); // hide

const rental = await startRental.start({ bike: 'b-18', amount: 9 });
out('rental.status', rental.status);
out('rental.compensationError', rental.compensationError);
out('sent', sent);
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'retries',
    nest: 'Retries and timeouts per handler, written by hand or with a library such as `p-retry`; nothing counts the tries across pods.',
    principles: ['retry-backoff', 'timeouts'],
    level: 'scale',
    label: 'Retries and timeouts',
    summary:
      'Any failure that is not a refusal (a 5xx, a timeout, an error without a status) is a runtime failure: the step is tried again with backoff, by its `retry` (`{ times, delayMs, maxDelayMs }`) or by `SagaSettings` (3 more tries, 200 ms doubling up to 10 s); the waits are those of `@leyyo/util-retry`. The tries are counted in the run (`attempts`), so they go on counting after another pod took the run over. `timeoutMs` ends a try with `SagaStepTimeoutError`, a runtime failure too; the command may still finish later, which is why every command carries a key (next section). After the last try the step’s effect is unknown (the call may have timed out after the work was done), so its compensation runs as well, then those of the steps before it. `sagas.isRetryable` is the rule; a step passes its own `isRetryable` when its service says otherwise.',
    examples: [
      {
        id: 'saga-retries',
        title: 'Payments answers 503 at lunchtime',
        intro: `At noon the payment provider is overloaded and answers 503 twice, then the charge goes through. The rider waits a few milliseconds longer and never notices. ${STAND_INS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/start-rental.saga.ts
${importsOf()}

${commandsOf('StartTrip')}

${SAGA_APP}
Object.assign(services, { charge: 'busy', busyLeft: 2 }); // hide

const rental = await startRental.start({ bike: 'b-17', amount: 12 });
out('rental.status', rental.status);
out('sent', sent);
await app.stop(); // hide`,
      },
      {
        id: 'saga-retries-down',
        title: 'Payments stays down',
        intro: `After the last try nobody knows whether the card was charged: the call may have timed out after the money moved. So the charge is undone too; here the refund finds nothing charged and does nothing. ${STAND_INS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/start-rental.saga.ts
${importsOf()}

${commandsOf('StartTripDown')}

${SAGA_APP}
services.charge = 'down'; // hide

const rental = await startRental.start({ bike: 'b-18', amount: 9 });
out('rental.status', rental.status);
out('rental.error', rental.error);
out('sent', sent);
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'keys',
    nest: 'Idempotency keys are the application’s own; nothing keeps a process from starting twice.',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Keys and idempotent starts',
    summary:
      'A step runs at least once and may run twice: a retry, a pod that died after the command and before the run was written, a step slower than the lease. So every command carries `ctx.key`, `{runId}.{step}` (and `{runId}.{step}.compensate`), the same on every try, and its handler keeps it: a second charge with the same key answers the first payment. A start is idempotent too: `start(data, { id })` with an id used before answers that run as it is stored (the same revision) and starts nothing, so a request sent twice (a retry of the client, a message delivered again) starts one rental. The id of a run of another saga is a developer error (`The id rental-r-41 is a run of the saga velo.rental.ChargeRental, not of velo.rental.RefundRental`).',
    examples: [
      {
        id: 'saga-keys',
        title: 'A rider taps "Start" twice',
        intro:
          'The rider’s phone lost signal after the tap, the app sent the start again, and the rider was charged twice. Now the app sends the rental’s id with the start, and the payment service keeps its charges by the key of the command.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/charge-rental.saga.ts
import { defineNamespace, Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rental');

@CqrsCommand()
class ChargeCard extends CommandDto<string> {
  @Field('number')
  amount!: number;

  @Field('string')
  key!: string;
}

// The payment service's side: one charge per key, however often it is asked
const payments = new Map<string, string>();
@CqrsCommandHandler(ChargeCard)
class ChargeCardHandler implements CommandExecutor<ChargeCard> {
  execute(c: ChargeCard): string {
    if (!payments.has(c.key)) payments.set(c.key, \`pay-\${payments.size + 1}\`);
    return payments.get(c.key)!;
  }
}

const chargeRental = sagas.define<{ amount: number }>({
  fqn: FQN.of('ChargeRental'),
  steps: [{ name: 'charge-card', run: (d, ctx) => Object.assign(new ChargeCard(), { amount: d.amount, key: ctx.key }) }],
});

const app = await testKit.app({ classes: [RecordStoreHost, SagaHost, ChargeCardHandler], setup: () => void MemoryRecordStore.create().attach() }); // hide

// The app sends the rental's id; the second tap answers the first run
await chargeRental.start({ amount: 12 }, { id: 'rental-r-41' });
const again = await chargeRental.start({ amount: 12 }, { id: 'rental-r-41' });
out('again.results', again.results);
out('charges', [...payments.keys()]);
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'saga-waits',
    nest: 'A status column, a cron job that scans it and a webhook handler that moves it, with the undo written by hand; `@nestjs/cqrs` sagas keep no state to wait with.',
    principles: ['timeouts', 'graceful-degradation'],
    level: 'scale',
    label: 'Waiting for an event, and deadlines',
    summary:
      "A rental paid by bank transfer holds the bike, waits up to three days for the money and unlocks it; if the money does not come, the bike is released, and no rental stays open for more than a week whatever its steps do. A step gives `waitFor` (`SagaWait`: `event`, a dotted lowercase kebab-case name; `key`, a function of the data and the results that answers the correlation key, the order’s id; and an optional `timeoutMs`) instead of `run`, never both. A run that reaches it is `waiting` (a status of its own in `SagaStatusItems`), holds no lease (no `owner`), and keeps the event and key (`waitKey`) and the end of the wait (`waitUntil`) as filterable fields of its record, beside its `deadline`. Nothing sits in memory for three days: the wait is a row in the database, so a deploy in between changes nothing. `sagas.signal(event, key, data)`, called by the handler of the bank’s webhook, finds the waiting runs of that event and key by a query, claims each with its revision, keeps `data` as the step’s result and drives the run on; it answers how many runs went on, and a signal nobody waits for answers 0 and is not kept. A wait past its `timeoutMs` fails with `SagaWaitTimeoutError` (FQN `leyyo.flow.saga.SagaWaitTimeoutError`), and the steps before it are undone as after a refused step: the run ends `compensated`. `timeoutMs` of the saga (`SagaSpec.timeoutMs`, a whole number from 1, else `leyyo.flow.saga.invalid-timeout`) bounds the whole run from its start (`deadline` of the record): past it the run fails with `SagaTimeoutError` (FQN `leyyo.flow.saga.SagaTimeoutError`, `The saga velo.rental.PayByOpenTransfer took longer than 604800000 ms`) while it waits, also on a wait with no `timeoutMs` of its own, while a step is tried again (no more tries) or before its next step, and what it did is undone, a step that may have run included. The times are woken by a `FlowDelayer` of `@leyyo/flow`, the contract the flow engine uses too: the run asks it for the end of its deadline (7 days here) and of its wait (3 days); timers of this process until `sagas.use({ delayer })` attaches another, `delayedDelayer('leyyo.flow.saga', (id, at) => sagas.wake(id, at))` of `@leyyo/flow-entity` in production, so a wait of days survives deploys. `sagas.wake(runId, at)` is what the delayer calls: it ends a wait or a deadline due at `at` and leaves a run that is not due as it is (woken after one day, the run is still `waiting`), so an early or a second wake does nothing; and the recovery round of `FlowHost` also wakes the waiting runs whose time passed, in case a wake was lost.",
    examples: [
      {
        id: 'saga-waits',
        title: 'A rental paid by bank transfer',
        intro:
          'Corporate customers pay by bank transfer, and the money takes a day or two. The bike is held meanwhile; the bank’s webhook tells the saga when the transfer of its order arrived, and a transfer for another order moves nothing. The fleet and lock services are stand-ins (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/rentals/pay-by-transfer.saga.ts
import { defineNamespace, Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test'; // hide

${transferOf()}

${transferSagaOf('PayByTransfer')}

${WAIT_APP}

const rental = await payByTransfer.start({ bike: 'b-17', orderId: 'R-1042' }, { id: 'rental-r-1042' });
out('rental.status', rental.status);

// src/payments/bank-webhook.controller.ts: the bank tells us a transfer arrived
out('other order', await sagas.signal('velo.payments.transfer-received', 'R-9999', { iban: 'NL02 ABNA 0123 4567 89' }));
out('this order', await sagas.signal('velo.payments.transfer-received', 'R-1042', { iban: 'NL91 ABNA 0417 1643 00' }));

const paid = await payByTransfer.find('rental-r-1042');
out('paid?.status', paid?.status);
out('paid?.results', paid?.results);
await app.stop(); // hide`,
      },
      {
        id: 'saga-waits-timeout',
        title: 'No transfer in three days',
        intro:
          'Some customers change their mind and never pay. Three days later the delayer wakes the run (`sagas.wake` is what it calls), the wait ends with an error, and the bike goes back on the street.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/pay-by-transfer.saga.ts
import { defineNamespace, Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test'; // hide

${transferOf()}

${transferSagaOf('PayByLateTransfer')}

${WAIT_APP}

const rental = await payByTransfer.start({ bike: 'b-18', orderId: 'R-1043' }, { id: 'rental-r-1043' });

const released = await sagas.wake(rental.id, inDays(4)); // the delayer, once the three days are over
out('released?.status', released?.status);
out('released?.error', released?.error);
out('sent', sent);
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'saga-replies',
    nest: 'A queued command and its answer are two messages; the service keeps a table of pending requests by correlation id and a cron that expires them, and the undo is written by hand.',
    principles: ['timeouts', 'bounded-context'],
    level: 'scale',
    label: 'Waiting for the reply of a queued command',
    summary:
      "A rental charges the card through the payments service’s queue, the next step needs the id of the payment, and a declined card must undo the hold. A command routed to a queue answers only the id of its job (`cqrsCommands.send` resolves when the job is queued), so a step that needs what the handler returned gives `awaitReply` (`SagaReplyWait`: `{ timeoutMs? }`, a whole number of milliseconds from 1, for ever when missing) next to its `run`, never on a `waitFor` step.\n\n**The queue and the wait.** Its command goes through a queue with a reply queue: `cqrsQueue({ queue, reply })` of `@leyyo/cqrs-queue`, whose worker in the other service answers on the reply queue, and `cqrsQueueReplies(queue, handle)` in this service takes the replies on whichever of its pods (see the commands and queries page). The run sends the command once (its retries and its `timeoutMs` bound the sending, as for any step), keeps the job id as the step’s result for now, and is `waiting` for the event `leyyo.cqrs.reply` keyed by that job id (`waitKey`), with no lease, like a `waitFor`; past `timeoutMs` its end is woken by the delayer of `sagas.use`.\n\n**Handing a reply on.** `sagas.reply(reply)` hands a reply on (`SagaReply`: `jobId`, `result?`, `error?` with the `name`, an FQN, and `message`; a `CqrsQueueReply` fits it as it is): `cqrsQueueReplies('payments.replies', (reply) => sagas.reply(reply))`. It finds the run waiting for that job by a query and claims it with its revision, as `sagas.signal` does (it is `sagas.signal('leyyo.cqrs.reply', reply.jobId, reply)`), and answers how many runs went on. A reply with a `result` makes it the step’s result and the run goes on. A reply with an `error` is a refusal of the handler (a 4xx error, a `DeveloperError`), which did nothing: the steps before are undone and the run ends `compensated` with the error’s `name` and `message` as its `error`; the step itself is not undone.\n\n**A reply before the wait.** Replies do not always come on time. Too early: the run writes its wait right after the send, so a worker faster than that write answers before any run waits. Such a reply is kept (since `@leyyo/flow-saga` 2.0.23): `sagas.reply` stores it as a `SagaEarlyReply` (FQN `leyyo.flow.saga.SagaEarlyReply`, its id the job id, in the collection `{collection}_replies` next to the runs, `leyyo_saga_runs_replies` by default), signals once more, so a run that saved its wait in between takes it at once, and answers 0. A run that saves its wait later reads the kept reply right after that write and goes on without waiting: the step’s result is written and `waitKey` and `waitUntil` are cleared, as on every end of a wait, and only once that write is done is the kept reply removed, so a write that fails loses no reply (since 2.0.24; before, the reply was removed first, and a run that took it kept its `waitKey`). So the handle of `cqrsQueueReplies` never fails on 0: the reply is not lost, and the same reply delivered twice is kept once.\n\n**Dropping kept replies.** A kept reply carries `keptAt` (ISO 8601, filterable); a reply of a job no run will ever wait for (one of another service, a run started again with another id) is dropped by the recovery round once it is older than `SagaSettings.replyKeepMs` (7 days by default; at most `batchSize` a round; still kept a day later), so the collection does not grow for ever. `SagaHost` makes the repository of the kept replies at bootstrap with that of the runs, so `leyyo run entity.schema` plans `leyyo_saga_runs_replies` too.\n\n**A reply that never comes.** Never: a reply that never comes (a job that failed for good sends none) fails the wait with `SagaWaitTimeoutError` when `timeoutMs` runs out, and here the step is undone too, since its command may have run: its `compensate` gets the job id as the step’s result, so the undo is keyed by what the command carried (`ctx.key`), never by the payment id it never learned.\n\n**The definition check and Temporal.** `sagas.define` refuses an `awaitReply` without `run`, or with a `timeoutMs` that is no whole number from 1, as `leyyo.flow.saga.invalid-step` (`Invalid awaitReply in a step of the saga ...`). On Temporal the same steps wait the same way, with `temporalSagas.reply` (see the same sagas on Temporal).",
    examples: [
      {
        id: 'saga-replies',
        title: 'A card charged through the payments queue, and a card declined',
        intro: `Payments moved its card charges onto a queue to survive its traffic peaks, so the rental no longer gets the payment id in the answer; it waits for the reply of its job. ${QUEUE_INTRO}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/rent-by-card.saga.ts
${queueImportsOf()}

${queueOf('RentByCard')}

const rental = await rentByCard.start({ bike: 'b-17', amount: 12 }, { id: 'rental-r-51' });
out('rental.status', rental.status);

// what cqrsQueueReplies hands on: the reply of another job moves nothing
out('other job', await sagas.reply({ jobId: 'job-9', result: 'pay-99' }));
out('its job', await sagas.reply({ jobId: 'job-1', result: 'pay-12' }));
out('results', (await rentByCard.find('rental-r-51'))?.results);

// A declined card: the hold is released; the charge did nothing, so there is no refund
await rentByCard.start({ bike: 'b-18', amount: 9 }, { id: 'rental-r-52' });
await sagas.reply({ jobId: 'job-2', error: { name: 'velo.payments.CardDeclinedError', message: 'The card was declined' } });
const declined = await rentByCard.find('rental-r-52');
out('declined?.error', declined?.error);
out('sent', sent);
await app.stop(); // hide`,
      },
      {
        id: 'saga-replies-early',
        title: 'Replies that come too early, never, or for nobody',
        intro: `Queues do not keep anyone’s schedule. One reply overtakes its run, one never comes because the payments job failed for good, and one belongs to a job of another service. ${QUEUE_INTRO}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/rent-by-card.saga.ts
${queueImportsOf('RecordStoreHost, recordStores')}

${queueOf('RentByCardLate')}
const keptReplies = async () => (await recordStores.get().collection('leyyo_saga_runs_replies').find({ isConsistent: true })).map((r) => r.value['id']); // hide

// Too early: the payments worker answers before the run saved its wait; the reply is kept for it
isWorkerFast = true; // hide
const fast = await rentByCard.start({ bike: 'b-20', amount: 5 }, { id: 'rental-r-54' });
out('fast.status', fast.status);
isWorkerFast = false; // hide

// Never: a day passes without a reply; the charge is undone by its job id, since it may have run
const silent = await rentByCard.start({ bike: 'b-19', amount: 7 }, { id: 'rental-r-53' });
const late = await sagas.wake(silent.id, new Date(Date.now() + 2 * DAY).toISOString()); // the delayer, after a day
out('late?.error', late?.error);

// For nobody: kept for a week in case its run comes, then dropped by the recovery
out('stray', await sagas.reply({ jobId: 'job-9', result: 'pay-99' }));
out('kept', await keptReplies());
await sagas.recover(new Date(Date.now() + 8 * DAY)); // a recovery round of FlowHost, eight days later
out('kept', await keptReplies());
out('sent', sent);
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'saga-failed',
    nest: 'A failed process is a row someone edits in the database, or a dead-letter message someone replays by hand.',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'A person handles a failed run, and the metrics',
    summary:
      'A run whose compensation kept failing ends `failed` and waits for a person: the payment service was down for an hour, and the refund never went through. Once the service is back, `sagas.retryCompensation(id)` claims the run with its revision, turns it to `compensating` from the step where it stopped (its `attempts` from 0, `compensationError` and `finishedAt` cleared) and drives the compensation to its end, answering the run as it ended: `compensated`, or `failed` again with a new `compensationError`. When the undo was done by hand instead, `sagas.close(id, note?)` marks the run handled: it stays `failed`, with `closedAt` and the `closeNote`, so the failed runs a person still has to look at are those with `status` `failed` and no `closedAt` (both fields filterable). Both refuse a run that is not `failed`, or one already closed, with `SagaRunNotFailedError` (409, FQN `leyyo.flow.saga.SagaRunNotFailedError`, `status` `closed` for a closed one: `The run tour-2 of the saga velo.rental.StartTour is closed, not failed`), and an id no run has with `RecordNotFoundError`. Every run that ends is measured through `metricFactory` of `@leyyo/core` (nothing until the application plugs a metrics package in, `@leyyo/app-infra`): `saga_runs_total` (`saga`, `status`) counts the runs by how they ended (`completed`, `compensated`, `failed`, each time a run ends, a run tried again included: a run retried after a failure counts once as `failed` and once as `compensated`), and `saga_run_duration_seconds` (`saga`, `status`) measures them from their start. Both live in `sagaMetrics` (public since 2.0.21, type `SagaMetrics`): `sagaMetrics.finished(saga, status, seconds)` is what a driver calls when a run ends, so `@leyyo/flow-saga-temporal` counts its runs in the same two metrics; an application never calls it.',
    examples: [
      {
        id: 'saga-failed',
        title: 'Monday morning: two rentals failed over the weekend',
        intro: `Payments was down on Saturday night, and two refunds never went through. On Monday the support desk lists the failed runs: one refund is tried again now that payments is back, the other the payment team already did by hand in their console, so that run is only closed with a note. ${STAND_INS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/start-rental.saga.ts
${importsOf()}

${commandsOf('StartTour')}

${SAGA_APP}
Object.assign(services, { unlock: 'refuse', refund: 'down' }); // hide
await startRental.start({ bike: 'b-17', amount: 12 }, { id: 'tour-1' }); // hide
await startRental.start({ bike: 'b-18', amount: 9 }, { id: 'tour-2' }); // hide
services.refund = 'ok'; // hide
sent.length = 0; // hide

// src/support/failed-rentals.service.ts: the runs a person still has to look at, failed and not closed yet
async function toLookAt(): Promise<unknown[]> {
  const failed = await sagas.runs.list({ where: [{ name: 'status', op: 'eq', values: ['failed'] }, { name: 'closedAt', op: 'undefined' }] } as never);
  return failed.items.map((r) => r['id']);
}
out('to look at', await toLookAt());

const retried = await sagas.retryCompensation('tour-1'); // payments is back: refund, then release
out('retried.status', retried.status);
out('sent', sent);

const closed = await sagas.close('tour-2', 'refunded by hand in the payment console');
out('closed.closeNote', closed.closeNote);
out('to look at', await toLookAt());
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'mistakes',
    nest: 'Most of these show up at run time: a wrong topic when the broker refuses it, a saga without steps never.',
    level: 'scale',
    label: 'Mistakes',
    summary:
      'Mistakes in the code fail at once with a developer error, a kebab-case key and a hint, never later in production. An entity outbox sends to a broker or to handlers, one of them (`leyyo.entity.outbox.invalid-target`: `An entity outbox sends to a broker or to handlers in the process, one of them`). An event topic is the caller’s own, dotted lowercase kebab-case, never starting with `leyyo.` (the platform’s own topics live there) and never ending in `.dlq` (the broker refuses those). A saga needs steps (`The saga velo.rental.Empty has no steps`), each with a kebab-case name of its own (`Charge Card` is `Invalid name in a step of the saga ...`) and a `run` or a `waitFor`, never both (a `waitFor` with an event name, a key function and a `timeoutMs` from 1 when given; an `awaitReply` only beside a `run`, with a `timeoutMs` from 1 when given), and a saga `timeoutMs` is a whole number from 1; its FQN gives its topics, so one that gives no valid topic is refused when it is defined (`leyyo.rental.Mine cannot name a saga`), and so is a second saga of the same FQN.',
    examples: [
      {
        id: 'outbox-mistakes',
        title: 'A topic copied from the platform’s docs',
        intro:
          'A new teammate named the event `leyyo.rental.started`, after the topics they saw in the logs. The insert fails before anything is written, with a message that says why.',
        kind: 'run',
        logs: false,
        code: `// src/bookings/booking.service.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rental');

${entityOf('Booking')}

${OUTBOX_APP}
const bookings = new BookingRepo();

try {
  await bookings.insert({ id: 'bk-1', bike: 'b-17', status: 'open' }, { events: [{ topic: 'leyyo.rental.started', data: {} }] });
} catch (e) {
  out('message', (e as Error).message);
}
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'recovery',
    nest: 'A workflow of `@nestjs/workflows` survives a restart (not measured here); a saga of `@nestjs/cqrs` keeps no state, so a process cut short by a crash stays where it stopped.',
    principles: ['graceful-degradation'],
    level: 'extend',
    label: 'A run taken over after a crash',
    summary:
      'A driver holds its run with a lease (`owner`, `leaseUntil`, renewed before every try, `SagaSettings.leaseMs` 60 s, longer than any step’s `timeoutMs`). Why a lease and not a lock in memory: the run is a record in the database, and a pod that dies takes its memory with it; a lease simply runs out, and another pod sees that.\n\n**Who runs the recovery.** The recovery is `FlowHost` of `@leyyo/flow`, shared with the runs of the flow engine: `@leyyo/flow-saga` registers `sagas.recover(now)` with `flowRecoveries` as `leyyo.flow.saga` when it loads, and from the ready stage to the drain `FlowHost` runs every registered recovery once at start and again every `FlowSettings.intervalMs` (10 s, the one interval of every kind of flow run; `SagaSettings.intervalMs` is gone since `@leyyo/flow-saga` 2.0.17). `SagaHost` still joins the lifecycle when the package is imported, but only makes the repositories of the runs and of the kept early replies at bootstrap, so `leyyo run entity.schema` plans their collections; an application lists both hosts; the example below runs one round itself (`flowRecoveries.runAll()`, which answers how many runs it took over).\n\n**A round of the sagas.** A round of the sagas lists the `running` and `compensating` runs of the sagas defined in this process whose lease ran out (at most `batchSize`), claims each with a revision update and drives it on from the step it reached. Every write of a run checks its revision, so a driver whose run was taken over stops at its next write and `start` answers the run as it is stored. A run whose saga has other steps now ends `failed` (`leyyo.flow.saga.steps-changed`, logged) and never runs the wrong step. The same round also wakes the `waiting` runs whose wait or deadline passed (`waitUntil`, `deadline`), in case the delayer lost a wake (see waiting for an event), and counts them with the runs it took over; last it drops the early replies of queued commands kept longer than `SagaSettings.replyKeepMs` (see waiting for the reply of a queued command), which it does not count. A process that defines no saga recovers no run, but still drops its kept replies past `replyKeepMs` (2.0.25).\n\n**The tenant of a run.** A run taken over, woken or signalled goes on outside the call that started it, so it keeps that call’s tenant: `start` keeps the isolation values the call has for the isolation names of the process’s repositories (`isolation` of the run), and every step and compensation runs in them (`entityContext.runIn`, since 2.0.28), so a run recovered on a pod that serves another tenant still writes as its own. Only the isolation is kept, never the caller’s identity or permissions. A run is read and moved by its id only in its own tenant (since 2026-12-02): `saga.find`, `sagas.retryCompensation` and `sagas.close` of a call of another tenant answer it as missing (`RecordNotFoundError`), and `start` with the id of another tenant’s run is `leyyo.flow.saga.id-taken` without showing the run; a call without isolation values (a job, the system) reaches any run, and `sagas.runs` is the plain repository of every tenant’s runs.\n\n**A refusal outside the starting call.** Since the run keeps no identity, a run that goes on outside its starting call (a take-over by `recover`, a wake, an event, a reply) has no caller, so a step refused there as not authenticated or not authorized (`UnauthorizedError`, `ForbiddenError` and their subclasses, 401 and 403) is not a refusal of the work: the run stops `failed` with the refusal as its `error`, nothing undone, logged as an error. Why not compensate: undoing what the starting caller was allowed to do would lose it, and retrying with a renewed identity would mean keeping a credential in the run store. A person decides: `sagas.retryCompensation(id)` undoes it in that person’s own call and rights, `sagas.close(id)` closes it as handled. The same refusal in the call that started the run undoes the steps as any refusal does; a step a resumed run must be able to run takes a service identity instead of a user’s.',
    examples: [
      {
        id: 'saga-recovery',
        title: 'A pod died right after the charge',
        intro: `Kubernetes moved a pod to another node in the middle of a rental: the bike was reserved and the card charged, but the lock never opened. The record below is what the pod left behind, its lease run out. The next round of the recovery, on any other pod, sends the one command left; the reservation and the charge are not sent again. ${STAND_INS}`,
        kind: 'run',
        logs: false,
        code: `// src/rentals/start-rental.saga.ts
${importsOf()}
import { flowRecoveries } from '@leyyo/flow';

${commandsOf('StartBooking')}

${SAGA_APP}

// What the pod that died left in leyyo_saga_runs
await sagas.runs.insert({
  id: 'rental-r-77',
  saga: 'velo.rental.StartBooking',
  status: 'running',
  step: 2,
  steps: ['reserve-bike', 'charge-card', 'unlock-bike'],
  data: { bike: 'b-17', amount: 12 },
  results: { 'reserve-bike': 'res-b-17', 'charge-card': 'pay-12' },
  attempts: 1,
  owner: 'pod-that-died',
  leaseUntil: new Date(Date.now() - 1000).toISOString(),
});

await flowRecoveries.runAll(); // one round, as FlowHost runs it every 10 seconds
out('sent', sent);

const rental = await startRental.find('rental-r-77');
out('rental?.status', rental?.status);
await app.stop(); // hide`,
      },
    ],
  },
  {
    id: 'order',
    nest: 'Whatever the poller does; ordering and two pods polling at once are left to the application.',
    level: 'extend',
    label: 'Order and claims',
    summary:
      'The relay sends by `createdAt`, the record’s `revision` after the write, and `seq`, the event’s place in its write (the lifecycle event, the repository’s other events, then the caller’s in the order given), so the events of one write go out as they were written, also within one millisecond, and the writes of one record by their growing revisions. Every pod may run a relay. Before it sends an event, a relay claims it under the record’s CAS (`claimedBy`, `claimedUntil`, `OutboxSettings.leaseMs` 60 s); a relay that finds an event claimed by another, or loses the CAS, sends neither it nor a later event of its record in that round. So two relays never send one event at once, a slow pod never lets another send revision 2 before its revision 1, and a relay that dies holds its event only until its claim ends. Why claims and not one elected leader relay: a claim needs only the event’s own record and the CAS every store already has, while an election needs a lock or a lease kept somewhere else, and a dead leader stops the whole outbox until a new one takes over; a dead relay here holds only the events it claimed, and the other relays go on. The outbox index is `createdAt, revision, seq`, made by `leyyo run entity.schema` with the record collections.',
    examples: [],
  },
  {
    id: 'temporal',
    nest: 'Temporal’s TypeScript SDK beside NestJS: workflows and activities written for Temporal alone, with activities that reach the providers of the application by hand.',
    principles: ['separation-of-concerns'],
    level: 'extend',
    label: 'The same sagas on Temporal',
    summary:
      'Temporal (and Cadence, AWS Step Functions) keeps the state of long processes on a cluster of its own, with its history in Temporal’s UI. When a company runs Temporal already, or a saga waits for days, `@leyyo/flow-saga-temporal` runs the sagas of `sagas.define` there, unchanged: one way to write a saga, two places to keep it. `Saga.spec` (new in `@leyyo/flow-saga` 2.0.19) is the definition as `define` checked it, and the driver plans a run from it. One workflow, `leyyoSaga`, runs every saga from that plan (the step names and kinds, `retry`, `timeoutMs`, the events of the waits; never the functions, which stay in the worker).\n\n**The two processes.** Two processes take part, often the same one: the one that starts runs calls `temporalSagas.use({ client, taskQueue?, onEnd? })` with a `Client` of `@temporalio/client`, then `start(saga, data, { id })`, `result(id)`, `find(id)` (the query `leyyo.flow.saga.state`: where the run is now, its `waiting` event and key) and `signal(id, event, key, data)`; the one that runs the steps defines the same sagas and command handlers and runs `temporalSagas.worker({ connection, namespace?, taskQueue? })`, a `Worker` of `@temporalio/worker` in the client’s namespace unless `namespace` is given, which it runs (`worker.run()`) and shuts down at the drain (`worker.shutdown()`).\n\n**A run and its id.** A run answers as `TemporalSagaRun`: `id`, `saga`, `status`, `results`, `error?`, `compensationError?`, `waiting?`, `startedAt`, `finishedAt?`, `closedAt?` and `closeNote?` (times in ISO 8601, UTC, all of them Temporal’s: `start` reads the start time of the workflow it started, so its `startedAt` is that of every later answer; before 0.1.5 it was the starting process’s clock). The id of a run is never used twice: `start` sends the workflow with Temporal’s `workflowIdReusePolicy` `REJECT_DUPLICATE` and the saga’s FQN in its memo (`memo.saga`), so a start sent again with the id of a run answers that run as it is (its state from the query while it runs, its result once it ended) and never does its work again, and the id of a run of another saga is the developer error `leyyo.flow.temporal.id-taken` (`id` and `saga` in its params).\n\n**Steps as activities.** What maps to what: each `run` step and each `compensate` is an activity that builds the command with the step’s function in the worker and sends it with `cqrsCommands.send` of `@leyyo/cqrs`, its key `{runId}.{step}` (`.compensate` added) and its `attempt` Temporal’s; an error leaves as an `ApplicationFailure` named by the FQN of its class, non-retryable when it is a refusal (`sagas.isRetryable`, or the step’s `isRetryable`), so Temporal tries again only runtime failures, with the step’s `retry` or `SagaSettings` (`times` + 1 attempts, `delayMs` doubling up to `maxDelayMs`), each try bounded by the step’s `timeoutMs` (one minute when it has none); a try past it is `leyyo.flow.saga.SagaStepTimeoutError`, a runtime failure tried again like the others, as on the record store. After a failure the completed steps are undone in reverse order, the failed one too when it failed at runtime.\n\n**A compensation that keeps failing.** A compensation that keeps failing leaves the run `failed` with `compensationError`, and its workflow stays open, waiting for a person, as on the record store: `temporalSagas.retryCompensation(id)` runs the compensations left again, from the one that failed, and answers the run as it ended (`compensated`, or `failed` again with a new `compensationError`); `temporalSagas.close(id, note?)` marks it handled (`closedAt`, `closeNote`; it stays `failed`) and lets its workflow end. Both are Temporal workflow updates (`leyyo.flow.saga.retry-compensation`, `leyyo.flow.saga.close`) whose validators refuse a run that is not `failed`, or is closed, with `SagaRunNotFailedError` of `@leyyo/flow-saga` (409, `status` `closed` for a closed run), before anything is written to its history; a workflow no longer open is refused the same way, its `status` the run’s when the saga ended it (`completed`, `compensated`, or `closed` once closed) and Temporal’s own in lower case when Temporal ended it (`terminated`, `cancelled`, `timed_out`; before 0.1.5 such a run was called `failed`).\n\n**Reading the result.** `result(id)` is the update `leyyo.flow.saga.ended`: it answers once the run ended (`completed`, `compensated` or `failed`) and its end was handled (`onEnd` done, or given up after its tries), so a caller that reads the result never runs ahead of the end event.\n\n**Waits and signals.** A `waitFor` step computes its key in the worker and waits for the signal `leyyo.flow.saga.event` with its event and that key, at most the `timeoutMs` of its `waitFor` (else `SagaWaitTimeoutError`; the step’s own `timeoutMs` bounds its tries, never its wait). The run keeps the signals of the events its waits take in an inbox until a wait takes the one with its event and key, so a payment that arrives before the run reaches its wait is not lost, and one with another key is not taken; an event no wait of the saga takes is dropped as it comes, logged as the info line `an event no wait of the saga takes was dropped` (`id`, `event`) by the worker’s Temporal logger, and the inbox holds at most 100, the oldest dropped with the warning `an event of a saga run was dropped: too many waited`.\n\n**Signalling by event and key.** To signal by event and key without knowing the run, as `sagas.signal` does on the record store, the process calls `temporalSagas.prepare()` once at start, after `use`: it registers the search attribute `LeyyoSagaWait` (a keyword list) in the client’s namespace when it is missing, and every run started after it keeps its wait there as `{event}|{key}`; then `temporalSagas.signalWaiting(event, key, data?)` lists the running runs with that wait through Temporal’s visibility, signals each and answers how many. Visibility follows a run a moment later (eventually consistent), so a run that reached its wait in the last moments may be missed, and runs started before `prepare` are never found; without `prepare`, `signalWaiting` is the developer error `leyyo.flow.temporal.not-prepared`. A saga’s `timeoutMs` is a cancellation scope around each step (`SagaTimeoutError`, and what was done is undone).\n\n**The end of a run.** The end of a run is an activity: on its first attempt it counts the run with `sagaMetrics` of `@leyyo/flow-saga` (`saga_runs_total` and `saga_run_duration_seconds`, labels `saga` and `status`, the same metrics as the record store, so one dashboard sees both) and logs a line (`saga completed`, `saga compensated`, or the error `a saga run failed in its compensation`); then, and on each try that follows, it calls `onEnd(topic, run)` with the topic of the end (`{saga}.completed`, `.compensated`, `.failed`, from `saga.topics`). It is tried 5 times (200 ms apart at first, doubling); when it keeps failing, the worker’s Temporal logger writes `the end of a saga run was not handled` and the run ends anyway, so a broker that is down never keeps a run open. A run that ends again after `retryCompensation` is counted and given to `onEnd` again; `close` is neither.\n\n**A workflow Temporal closed.** A workflow Temporal closed by itself (terminated, cancelled, timed out) is answered by `result` and by a `start` with its id as `failed` with the error `leyyo.flow.temporal.WorkflowClosedError` (409, `id` and Temporal’s `status` in its params): its last state from the query when a worker can still replay it, else what Temporal describes (the saga from the memo, the start and close times); it gets no end event and no metric.\n\n**Choosing between the two.** Which one to pick: most sagas of a service are a few commands that answer in seconds, and the record store and the outbox it already has cover them, without a cluster next to the service; Temporal pays off when the company runs it already. Either way a step’s command must answer: one handled in the process or over HTTP (`@leyyo/cqrs-http`); a command routed to a queue answers only the id of its job, and a step that needs its result waits for its reply with `awaitReply` (see waiting for the reply of a queued command), on Temporal too: the activity sends the command and the workflow waits, at most the `timeoutMs` of `awaitReply`, for the event `leyyo.cqrs.reply` keyed by the job id, which `temporalSagas.reply(reply)` (`TemporalSagaReply`: `jobId`, `result?`, `error?`, the shape of `SagaReply`) hands on through `signalWaiting`, so it needs `prepare` (else `leyyo.flow.temporal.not-prepared`) and is found only once visibility sees the wait.\n\n**A reply before the wait.** A reply that comes before that finds no run, which a fast queue makes likely, and nothing is kept on Temporal: `reply` throws `ReplyNotTakenError` (503, FQN `leyyo.flow.temporal.ReplyNotTakenError`, `jobId` in its params; since 0.1.6), a runtime failure, so the handle of `cqrsQueueReplies` fails its try and the reply queue tries the reply again, until the run waits and visibility sees it, or the queue ends the reply as a failed job. It never answers 0. A refusal in the reply ends the step as a refusal (a non-retryable failure named by the error’s FQN), so the steps before are undone; a wait that runs out is `leyyo.flow.saga.SagaWaitTimeoutError`, and the step is undone too, its compensation given the job id.',
    examples: [
      {
        id: 'saga-temporal',
        title: 'The rental sagas on the company’s Temporal cluster',
        intro:
          'Velo was bought by a company that runs everything long on Temporal, and its platform team asked for the rental sagas there too. The definitions stay as they are; only the start and the worker change. It needs a Temporal server, so the output below is from a run of this code against a local Temporal server (`ly-temporal` of the leyyo test containers) on 2026-11-26 (`@leyyo/flow-saga-temporal` 0.1.6 with `@leyyo/flow-saga` 2.0.23), with the ids made short (the real run gave each id a suffix of its own, since an id is never used twice) and `startedAt` and `finishedAt` left out after the first answers. For the step that waits for a reply, the charge is handled in the worker and its answer stands in for the id of a job.',
        kind: 'code',
        source: 'leyyo/flow-mono workspaces/saga-temporal/README.md',
        code: `// src/rentals/rental-sagas.temporal.ts
import { defineNamespace, DeveloperError } from '@leyyo/core';
import { brokers } from '@leyyo/broker';
import { SagaRunNotFailedError, sagas } from '@leyyo/flow-saga';
import { ReplyNotTakenError, temporalSagas } from '@leyyo/flow-saga-temporal';
import { Client, Connection } from '@temporalio/client';
import { NativeConnection } from '@temporalio/worker';

const FQN = defineNamespace('velo.rental');
// ReserveBike, ChargeCard, UnlockBike, ... and their handlers as in "A saga of commands".
const startRental = sagas.define<{ bike: string; amount: number }>({
  fqn: FQN.of('StartRental'),
  steps: [reserveBike, chargeCard, unlockBike], // the same SagaStep objects
});
const payByTransfer = sagas.define<{ bike: string; orderId: string }>({
  fqn: FQN.of('PayByTransfer'),
  steps: [
    reserveBike,
    { name: 'paid', waitFor: { event: 'velo.payments.transfer-received', key: (d) => d.orderId, timeoutMs: 3 * 86_400_000 } },
    unlockBike,
  ],
});
const rentByCard = sagas.define<{ bike: string; amount: number }>({
  fqn: FQN.of('RentByCard'),
  steps: [reserveBike, { ...chargeCard, awaitReply: { timeoutMs: 86_400_000 } }, unlockBike], // the charge goes through a queue
});

const address = config.temporalAddress; // 127.0.0.1:47233 for ly-temporal
const connection = await Connection.connect({ address });
// The process that starts runs; there is no outbox on Temporal, so onEnd publishes the end.
temporalSagas.use({
  client: new Client({ connection }),
  taskQueue: 'velo-rental-sagas', // leyyo-sagas by default
  onEnd: async (topic, run) => {
    await brokers.get().publish(topic, { key: run.id, data: run });
  },
});
// The process that runs the steps (here the same one).
const worker = await temporalSagas.worker({ connection: await NativeConnection.connect({ address }) });
const running = worker.run();

// start: a rental, and the same request sent again
const rental = await temporalSagas.start(startRental, { bike: 'b-17', amount: 12 }, { id: 'rental-r-41' });
console.log(rental); // start
console.log(await temporalSagas.result('rental-r-41')); // result
console.log(await temporalSagas.start(startRental, { bike: 'b-17', amount: 12 }, { id: 'rental-r-41' })); // again: answered, never run again
try {
  await temporalSagas.start(payByTransfer, { bike: 'b-17', orderId: 'R-41' }, { id: 'rental-r-41' });
} catch (e) {
  if (e instanceof DeveloperError) console.log({ code: e.code, message: e.message }); // other saga
}

// a bike out of order: the lock service answers 409
await temporalSagas.start(startRental, { bike: 'b-18', amount: 9 }, { id: 'rental-r-42' });
console.log(await temporalSagas.result('rental-r-42')); // refused

// a rental paid by bank transfer
await temporalSagas.start(payByTransfer, { bike: 'b-19', orderId: 'R-1042' }, { id: 'rental-r-1042' });
console.log(await temporalSagas.find('rental-r-1042')); // waiting, once it reached the wait
await temporalSagas.signal('rental-r-1042', 'velo.payments.transfer-received', 'R-9999', { amount: 99 }); // another key
console.log((await temporalSagas.find('rental-r-1042')).status); // other key
await temporalSagas.signal('rental-r-1042', 'velo.payments.transfer-received', 'R-1042', { amount: 12 }); // run, event, key, data
console.log(await temporalSagas.result('rental-r-1042')); // paid

await temporalSagas.start(payByTransfer, { bike: 'b-20', orderId: 'R-1043' }, { id: 'rental-r-1043' });
await temporalSagas.signal('rental-r-1043', 'velo.payments.transfer-received', 'R-1043', { amount: 9 }); // before its wait
console.log(await temporalSagas.result('rental-r-1043')); // paid early

// the unlock refuses and the refund is down: the run fails and its workflow stays open
await temporalSagas.start(startRental, { bike: 'b-21', amount: 7 }, { id: 'rental-r-44' });
console.log(await temporalSagas.result('rental-r-44')); // failed
console.log((await temporalSagas.retryCompensation('rental-r-44')).status); // still down
// ... the payment service is back
console.log(await temporalSagas.retryCompensation('rental-r-44')); // retried
try {
  await temporalSagas.retryCompensation('rental-r-44');
} catch (e) {
  if (e instanceof SagaRunNotFailedError) console.log(e.message); // retry again
}

// a refund done by hand
await temporalSagas.start(startRental, { bike: 'b-22', amount: 8 }, { id: 'rental-r-45' });
await temporalSagas.result('rental-r-45');
console.log(await temporalSagas.close('rental-r-45', 'refunded by hand')); // closed
try {
  await temporalSagas.close('rental-r-45');
} catch (e) {
  if (e instanceof SagaRunNotFailedError) console.log(e.message); // close again
}

// signals by event and key: prepare once at start, after use
try {
  await temporalSagas.signalWaiting('velo.payments.transfer-received', 'R-1044');
} catch (e) {
  if (e instanceof DeveloperError) console.log(e.code); // unprepared
}
await temporalSagas.prepare();
await temporalSagas.start(payByTransfer, { bike: 'b-23', orderId: 'R-1044' }, { id: 'rental-r-1044' });
await temporalSagas.start(payByTransfer, { bike: 'b-24', orderId: 'R-1044' }, { id: 'rental-r-1045' });
// once both reached their wait, and visibility saw it (polled every 100 ms)
console.log(await temporalSagas.signalWaiting('velo.payments.transfer-received', 'R-1044', { amount: 30 })); // signalled

// the reply of a queued command, as cqrsQueueReplies('payments.replies', (reply) => temporalSagas.reply(reply)) hands it on
await temporalSagas.start(rentByCard, { bike: 'b-26', amount: 12 }, { id: 'rental-r-51' });
try {
  await temporalSagas.reply({ jobId: 'pay-12', result: 'payment-12' });
} catch (e) {
  if (e instanceof ReplyNotTakenError) console.log(e.message); // too early: the reply queue tries it again
}
console.log(await temporalSagas.reply({ jobId: 'pay-12', result: 'payment-12' })); // reply, once visibility saw the wait
console.log(await temporalSagas.result('rental-r-51')); // replied

await temporalSagas.start(rentByCard, { bike: 'b-28', amount: 9 }, { id: 'rental-r-52' });
await temporalSagas.reply({ jobId: 'pay-9', error: { name: 'velo.payments.CardDeclinedError', message: 'The card was declined' } });
console.log(await temporalSagas.result('rental-r-52')); // declined
try {
  await temporalSagas.reply({ jobId: 'pay-999', result: 'payment-999' });
} catch (e) {
  if (e instanceof ReplyNotTakenError) console.log(e.message); // nobody waits
}

// a workflow Temporal closed by itself (here terminated by hand)
await temporalSagas.start(payByTransfer, { bike: 'b-25', orderId: 'R-1046' }, { id: 'rental-r-1046' });
await new Client({ connection }).workflow.getHandle('rental-r-1046').terminate('by hand');
console.log(await temporalSagas.result('rental-r-1046')); // terminated
try {
  await temporalSagas.retryCompensation('rental-r-1046');
} catch (e) {
  if (e instanceof SagaRunNotFailedError) console.log(e.message); // retry it
}

worker.shutdown(); // at the drain
await running;`,
        result: `start        { id: 'rental-r-41', saga: 'velo.rental.StartRental', status: 'running', results: {},
               startedAt: '2026-11-26T11:31:37.215Z' }
result       { id: 'rental-r-41', saga: 'velo.rental.StartRental', status: 'completed',
               results: { 'reserve-bike': 'res-b-17', 'charge-card': 'pay-12', 'unlock-bike': null },
               startedAt: '2026-11-26T11:31:37.215Z', finishedAt: '2026-11-26T11:31:37.412Z' }
again        the same completed run, as result answered it
             commands: reserve b-17, charge 12, unlock b-17 (each once, the second start sent none)
other saga   { code: 'leyyo.flow.temporal.id-taken',
               message: 'The id rental-r-41 is a run of velo.rental.StartRental, not of velo.rental.PayByTransfer' }
refused      { id: 'rental-r-42', saga: 'velo.rental.StartRental', status: 'compensated',
               results: { 'reserve-bike': 'res-b-18', 'charge-card': 'pay-9' },
               error: { step: 'unlock-bike', name: 'leyyo.core.ConflictError', message: 'The bike is out of order' } }
             commands: reserve b-18, charge 9, unlock b-18, refund pay-9, release res-b-18
waiting      { id: 'rental-r-1042', saga: 'velo.rental.PayByTransfer', status: 'waiting',
               results: { 'reserve-bike': 'res-b-19' },
               waiting: { event: 'velo.payments.transfer-received', key: 'R-1042' } }
other key    'waiting' (read 500 ms after the signal of R-9999)
paid         { id: 'rental-r-1042', saga: 'velo.rental.PayByTransfer', status: 'completed',
               results: { 'reserve-bike': 'res-b-19', paid: { amount: 12 }, 'unlock-bike': null } }
paid early   { id: 'rental-r-1043', saga: 'velo.rental.PayByTransfer', status: 'completed',
               results: { 'reserve-bike': 'res-b-20', paid: { amount: 9 }, 'unlock-bike': null } }
failed       { id: 'rental-r-44', saga: 'velo.rental.StartRental', status: 'failed',
               results: { 'reserve-bike': 'res-b-21', 'charge-card': 'pay-7' },
               error: { step: 'unlock-bike', name: 'leyyo.core.ConflictError', message: 'The bike is out of order' },
               compensationError: { step: 'charge-card', name: 'leyyo.core.ServiceUnavailableError',
                                    message: 'the payment service is down' } }
             the worker logs the error 'a saga run failed in its compensation'
still down   'failed' (a new compensationError, the same step)
retried      { id: 'rental-r-44', saga: 'velo.rental.StartRental', status: 'compensated',
               results: { 'reserve-bike': 'res-b-21', 'charge-card': 'pay-7' },
               error: { step: 'unlock-bike', name: 'leyyo.core.ConflictError', message: 'The bike is out of order' } }
             commands: refund pay-7, release res-b-21
retry again  'The run rental-r-44 of the saga velo.rental.StartRental is compensated, not failed'
closed       { id: 'rental-r-45', saga: 'velo.rental.StartRental', status: 'failed', ...,
               closedAt: '…', closeNote: 'refunded by hand' }
close again  'The run rental-r-45 of the saga velo.rental.StartRental is closed, not failed'
unprepared   'leyyo.flow.temporal.not-prepared'
signalled    2 (found on the second poll; both runs completed with paid: { amount: 30 })
too early    'No run waits for the reply of the job pay-12 yet' (ReplyNotTakenError, 503: visibility had not seen the wait)
reply        1 (the second try, 100 ms later)
replied      { id: 'rental-r-51', saga: 'velo.rental.RentByCard', status: 'completed',
               results: { 'reserve-bike': 'res-b-26', 'charge-card': 'payment-12', 'unlock-bike': null } }
declined     { id: 'rental-r-52', saga: 'velo.rental.RentByCard', status: 'compensated',
               results: { 'reserve-bike': 'res-b-28', 'charge-card': 'pay-9' },
               error: { step: 'charge-card', name: 'velo.payments.CardDeclinedError', message: 'The card was declined' } }
             commands: reserve b-28, charge 9, release res-b-28 (no refund: the refused charge did nothing)
nobody waits 'No run waits for the reply of the job pay-999 yet' (ReplyNotTakenError, 503; the reply queue tries it
             again until it ends the reply as a failed job)
terminated   { id: 'rental-r-1046', saga: 'velo.rental.PayByTransfer', status: 'failed',
               results: { 'reserve-bike': 'res-b-25' },
               error: { name: 'leyyo.flow.temporal.WorkflowClosedError',
                        message: 'Temporal closed the workflow rental-r-1046: TERMINATED' } }
retry it     'The run rental-r-1046 of the saga velo.rental.PayByTransfer is terminated, not failed'
onEnd        velo.rental.start-rental.completed rental-r-41
             velo.rental.start-rental.compensated rental-r-42
             velo.rental.pay-by-transfer.completed rental-r-1042
             velo.rental.pay-by-transfer.completed rental-r-1043
             velo.rental.start-rental.failed rental-r-44 (twice: its end, and the retry while still down)
             velo.rental.start-rental.compensated rental-r-44 (after the retry that worked)
             velo.rental.start-rental.failed rental-r-45 (close sends none)
             velo.rental.pay-by-transfer.completed rental-r-1044, rental-r-1045
             velo.rental.rent-by-card.completed rental-r-51
             velo.rental.rent-by-card.compensated rental-r-52
             none for rental-r-1046
saga_runs_total  one per end above, by saga and status (StartRental completed 1, compensated 2, failed 3;
                 PayByTransfer completed 4; RentByCard completed 1, compensated 1)`,
      },
    ],
  },
  {
    id: 'temporal-differences',
    nest: 'A Temporal workflow is tested with `@temporalio/testing` (a local test server, time skipping) apart from the rest of the application.',
    principles: ['graceful-degradation'],
    level: 'extend',
    label: 'On Temporal: what differs, and testing',
    summary:
      'The definitions are the same; who keeps the run is not. The state is Temporal’s history, not a record of `leyyo.flow.saga.SagaRun`: there is no `sagas.runs` list of these runs (Temporal’s UI and its visibility list them), no `recover` (Temporal resumes a workflow on another worker when one dies, so neither `FlowHost` nor a delayer of `sagas.use` is needed for them), and no outbox: the end goes to `onEnd`, an activity tried 5 times and then given up with a log line, so publishing there is at least once while the broker answers, never in the transaction of a state, and an end that never got out is found in the worker’s log, not in an outbox.\n\n**Failed runs and metrics.** The failed runs a person handles are the same: `retryCompensation(id)` and `close(id, note?)` of `temporalSagas` do what those of `sagas` do, with the same `SagaRunNotFailedError`; on Temporal a failed run is an open workflow until one of them is called, so the runs still to look at are the workflows still running whose state (`find`) is `failed`; a closed one has ended. The metrics are the same `saga_runs_total` and `saga_run_duration_seconds` of `sagaMetrics`, and `TemporalSagaRun` carries `startedAt`, `finishedAt`, `closedAt` and `closeNote` like the record.\n\n**Signals and replies.** Signals come two ways: `signal(id, event, key, data)` names its run (an id no run has fails with Temporal’s `WorkflowNotFoundError`), and `signalWaiting(event, key, data)` finds the waiting runs by event and key like `sagas.signal(event, key, data)`, after `prepare()` and only through Temporal’s visibility, which is eventually consistent: a run that reached its wait a moment ago may not be found yet, where the record store reads its runs at once. The replies of queued commands take the second way: `temporalSagas.reply` finds the run waiting for the job through visibility, so a reply that comes right after the send often finds no run yet: `temporalSagas.reply` then throws `ReplyNotTakenError` and the reply queue tries it again, where `sagas.reply` keeps the early reply in the record store for the run to take. Either way the run keeps what it is sent until a wait takes the signal with its event and key, so one sent before the run reached its wait is taken there, one with another key stays unused, and one of an event the saga never waits for is dropped.\n\n**Starts, ids and closed workflows.** `start` answers a new run as it starts (`running`, no results) and `result(id)` waits for its end; a start with the id of a run answers that run as it is, running or ended, and never starts it again, and the id of another saga’s run is `leyyo.flow.temporal.id-taken`. The saga is read from the memo of the workflow; a run started by 0.1.1 or earlier has none and is answered whatever saga asks. A workflow ended outside the saga (terminated in Temporal’s UI, cancelled, past a workflow timeout) has no counterpart on the record store: it is answered `failed` with `leyyo.flow.temporal.WorkflowClosedError`, without an end event or a metric.\n\n**Timeouts and workers.** A try past the step’s `timeoutMs` is `leyyo.flow.saga.SagaStepTimeoutError`, as on the record store. A wait is bounded only by the `timeoutMs` of its `waitFor`, up to 10000 days without one; the step’s own `timeoutMs` never bounds a wait. A worker meets a step it does not define (another version of the saga, a saga not defined in it) with the non-retryable `leyyo.core.DeveloperError`, so every worker on a task queue defines every saga started there.\n\n**How it is tested.** Testing: the steps are plain commands, so their logic is tested on the built-in runner with the memory record store (the examples above), and the Temporal side against a real server: the package’s own suite runs against `ly-temporal` when `FLOW_TEMPORAL_ADDRESS` is set (in the namespace of `FLOW_TEMPORAL_NAMESPACE`, `default` without it) and is skipped without the address, each run on a task queue of its own so leftovers of an earlier run never reach it; it uses no `@temporalio/testing` environment, so a run needs the server, and a test of `signalWaiting` polls until visibility sees the wait.',
    examples: [
      {
        id: 'saga-temporal-test',
        title: 'Testing the sagas against a real Temporal server',
        intro:
          'The step logic is already tested on the built-in runner; what is left is whether the sagas really run on Temporal. This is how the package’s own suite does it: skipped on a laptop without the server, a task queue per run so leftovers of an earlier run never reach it, and the worker shut down at the end.',
        kind: 'code',
        source: 'leyyo/flow-mono workspaces/saga-temporal/test/temporal.test.ts',
        code: `// test/rental-sagas.temporal.test.ts
import { afterAll, beforeAll, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { temporalSagas } from '@leyyo/flow-saga-temporal';
import { Client, Connection } from '@temporalio/client';
import { NativeConnection, type Worker } from '@temporalio/worker';

const address = process.env['FLOW_TEMPORAL_ADDRESS'];
const namespace = process.env['FLOW_TEMPORAL_NAMESPACE'] ?? 'default';
let worker: Worker | undefined;
let running: Promise<void> | undefined;

describe.skipIf(address === undefined)('rentals on Temporal', () => {
  beforeAll(async () => {
    const taskQueue = \`velo-rental-test-\${randomUUID()}\`;
    temporalSagas.use({ client: new Client({ connection: await Connection.connect({ address: address ?? '' }), namespace }), taskQueue });
    worker = await temporalSagas.worker({ connection: await NativeConnection.connect({ address: address ?? '' }), taskQueue });
    running = worker.run();
  }, 120_000);
  afterAll(async () => {
    worker?.shutdown();
    await running;
  });

  test('a rental completes', async () => {
    const id = \`rental-\${randomUUID()}\`;
    await temporalSagas.start(startRental, { bike: 'b-17', amount: 12 }, { id });
    assert.equal((await temporalSagas.result(id)).status, 'completed');
  }, 60_000);
});`,
        result: `FLOW_TEMPORAL_ADDRESS=127.0.0.1:47233 npx vitest run   the suite runs against ly-temporal (namespace default)
npx vitest run                                         the suite is skipped`,
      },
    ],
  },
  {
    id: 'packages',
    nest: '`@nestjs/cqrs` for commands, events and sagas; the outbox and durable processes are the official `@nestjs/outbox` and `@nestjs/workflows` (1.0).',
    level: 'extend',
    label: 'The packages',
    summary:
      '`@leyyo/entity` holds the outbox of the repositories: its setup `EntityOutbox` (the subpath `@leyyo/entity/outbox`), the event types (`OutboxEvent`, `RecordOutboxEvent`, `EntityEventData`), on every record store with transactions (the document stores, SQL, the memory store of its tests). `@leyyo/outbox` holds the relay that sends it, `OutboxSettings`, `outboxes` and `OutboxHost`, which starts the relays with the application. `@leyyo/flow-saga` holds `sagas.define`, the driver, the run entity `leyyo.flow.saga.SagaRun`, `SagaSettings` and `SagaHost` (the repository of the runs at bootstrap); it needs `@leyyo/cqrs` for the commands, `@leyyo/entity` for the runs, `@leyyo/flow` for the recovery (`FlowHost`, `flowRecoveries`, `FlowSettings`) and `@leyyo/util-retry` for the waits between tries (all peers). It lives in leyyo/flow-mono next to the state machines of `@leyyo/flow-fsm`; it was `@leyyo/saga` until 2026-11-25, with the same API and its FQNs, developer error keys and text keys under `leyyo.saga.` instead of `leyyo.flow.saga.`. The flow engine of `@leyyo/flow-engine` lives there too: the sagas share `@leyyo/flow` with it, one recovery host for both kinds of run and one delayer contract for their waits and deadlines (`sagas.use({ delayer })`, `delayedDelayer` of `@leyyo/flow-entity` in production); each keeps its own run record and model. `sagas.configure({ store, collection, outboxCollection })` before the start moves the runs to another store or collection (`main`, `leyyo_saga_runs`, `leyyo_broker_outbox` (`ENTITY_OUTBOX_COLLECTION` of `@leyyo/entity/outbox`) by default). `@leyyo/flow-saga-temporal` (0.1.6, since 2026-11-26; skip 0.1.3, which does not load from its build) runs the same sagas on Temporal; it needs `@leyyo/core`, `@leyyo/cqrs`, `@leyyo/flow-saga` 2.0.22 or later (the first that types `awaitReply`; the peer range says so since 0.1.6, 0.1.5 declared 2.0.21, the first with `sagaMetrics` public, and 0.1.4 2.0.19) and `@temporalio/activity`, `client`, `common`, `proto`, `worker` and `workflow` 1.27 or later, all peers (see the same sagas on Temporal).',
    examples: [],
  },
];

/** The settings of the relay and of the sagas, in the application’s settings (`assets/settings`). */
export const OUTBOX_SETTINGS: readonly { name: string; value: string; does: string }[] = [
  {
    name: 'leyyo.outbox.OutboxSettings.batchSize',
    value: '100',
    does: 'messages a relay claims per round',
  },
  {
    name: 'leyyo.outbox.OutboxSettings.intervalMs',
    value: '1000',
    does: 'the wait between rounds when nothing was due',
  },
  {
    name: 'leyyo.outbox.OutboxSettings.retryMs',
    value: '1000',
    does: 'the first wait after an event failed, doubling up to 5 minutes',
  },
  {
    name: 'leyyo.outbox.OutboxSettings.maxAttempts',
    value: '10',
    does: 'failures before an event is parked',
  },
  {
    name: 'leyyo.outbox.OutboxSettings.leaseMs',
    value: '60000',
    does: 'how long a relay holds the event it sends',
  },
  {
    name: 'leyyo.flow.FlowSettings.intervalMs',
    value: '10000',
    does: 'the wait between two recovery rounds of `FlowHost`, for the sagas and the flow engine alike',
  },
  {
    name: 'leyyo.flow.saga.SagaSettings.leaseMs',
    value: '60000',
    does: 'how long a driver holds a run; longer than any step’s timeout',
  },
  {
    name: 'leyyo.flow.saga.SagaSettings.batchSize',
    value: '50',
    does: 'runs a recovery round takes at most (1 to 100)',
  },
  {
    name: 'leyyo.flow.saga.SagaSettings.retryTimes',
    value: '3',
    does: 'tries after the first, for steps without `retry`',
  },
  {
    name: 'leyyo.flow.saga.SagaSettings.retryDelayMs',
    value: '200',
    does: 'the first wait of a step, doubled with every try',
  },
  {
    name: 'leyyo.flow.saga.SagaSettings.retryMaxDelayMs',
    value: '10000',
    does: 'the longest wait of a step',
  },
  {
    name: 'leyyo.flow.saga.SagaSettings.replyKeepMs',
    value: '604800000',
    does: 'how long a reply that came before its run waited is kept (7 days); the recovery drops older ones no run took. Since 2.0.24',
  },
];

/** The exported names of `@leyyo/flow-saga`, for the members table of the page. */
export const SAGA_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'sagas',
    does: '`define(spec)`, `find(fqn)`, `fqns`, `configure(storage)`, `use({ delayer })`, `runs` (the repository of the runs), `signal(event, key, data?)`, `reply(reply)` (the reply of a queued command for a step with `awaitReply`; how many runs went on, 0 when it was kept as a `SagaEarlyReply` for a run not waiting yet), `wake(runId, at?)` (what the delayer calls), `retryCompensation(id)`, `close(id, note?)`, `recover(now?)` (registered with `flowRecoveries` as `leyyo.flow.saga`), `isRetryable(error)`; `$testReset()` for tests. Its type is `Sagas`',
  },
  {
    name: 'Saga',
    does: '`fqn`, `steps` (the names in order), `topics`, `spec` (the definition as `define` checked it, which another driver runs: `@leyyo/flow-saga-temporal`), `start(data, options?)`, `find(id)`: what `define` gives',
  },
  {
    name: 'SagaSpec',
    does: '`{ fqn, steps, timeoutMs? }` of `define`: the application’s FQN, which gives the topics, one step at least, and how long a whole run may take',
  },
  {
    name: 'SagaStep',
    does: '`{ name, run?, waitFor?, awaitReply?, compensate?, retry?, timeoutMs?, isRetryable? }`: a kebab-case name, the command of the step (or the event it waits for), whether it waits for the reply of its queued command, and the one that undoes it',
  },
  {
    name: 'SagaStepContext',
    does: '`{ runId, saga, step, key, attempt, results }`: what `run` and `compensate` get; `key` is `{runId}.{step}` (`.compensate` added for the compensation)',
  },
  {
    name: 'SagaResults',
    does: 'what the completed steps returned (JSON), by step name',
  },
  {
    name: 'SagaStartOptions',
    does: '`{ id? }`: the id of the run, so a start sent twice starts one run',
  },
  {
    name: 'SagaTopics',
    does: '`{ completed, compensated, failed }`: the topics of the end events, `{saga}.completed` and so on',
  },
  {
    name: 'SagaRunRecord',
    does: 'a run as the repository answers it: `id`, `saga`, `status`, `step`, `steps`, `data`, `results`, `error?`, `compensationError?`, `attempts`, `owner?`, `leaseUntil?`, `waitKey?`, `waitUntil?`, `deadline?`, `closedAt?`, `closeNote?`, `finishedAt?`, `createdAt`, `updatedAt`, `_revision`',
  },
  {
    name: 'SagaRun',
    does: 'the entity of the runs, FQN `leyyo.flow.saga.SagaRun`, collection `leyyo_saga_runs` of the store `main` by default',
  },
  {
    name: 'SagaEarlyReply',
    does: 'the entity of a reply that came before its run waited for it, FQN `leyyo.flow.saga.SagaEarlyReply` (`id` the job id, `reply`), in the collection `{collection}_replies` (`leyyo_saga_runs_replies` by default) of the runs’ store; kept by `sagas.reply` with `keptAt` (ISO 8601, filterable), dropped once the run that saved its wait wrote it as its step’s result, or by the recovery after `SagaSettings.replyKeepMs`. Since 2.0.23; `keptAt` and the expiry since 2.0.24',
  },
  {
    name: 'SagaRunError',
    does: '`{ step?, name, message }`: an error a run keeps; `name` is the FQN of its class',
  },
  {
    name: 'SagaStatusItems',
    does: '`running`, `waiting`, `compensating`, `completed`, `compensated`, `failed` (`SagaStatus`)',
  },
  {
    name: 'SagaStorage',
    does: '`{ store?, collection?, outboxCollection? }` of `sagas.configure`: `main`, `leyyo_saga_runs`, `leyyo_broker_outbox` (`ENTITY_OUTBOX_COLLECTION` of `@leyyo/entity/outbox`) by default',
  },
  {
    name: 'SagaSettings',
    does: '`leaseMs`, `batchSize`, `retryTimes`, `retryDelayMs`, `retryMaxDelayMs`, `replyKeepMs` (see the settings); the interval of the recovery is `FlowSettings.intervalMs` of `@leyyo/flow`',
  },
  {
    name: 'SagaHost',
    does: 'makes the repositories of the runs and of the kept early replies at bootstrap (since 2.0.24 the replies too); joins the lifecycle when the package is imported. The recovery runs in `FlowHost` of `@leyyo/flow`',
  },
  {
    name: 'SagaStepTimeoutError',
    does: 'a try of a step took longer than its `timeoutMs` (`saga`, `step`, `timeoutMs`); a runtime failure, tried again',
  },
  {
    name: 'SagaReplyWait',
    does: '`{ timeoutMs? }` of a step’s `awaitReply`: how long it waits for the reply of its queued command, for ever when missing',
  },
  {
    name: 'SagaReply',
    does: '`{ jobId, result?, error?: { name, message } }`: the reply of a queued command as `sagas.reply` takes it (a `CqrsQueueReply` of `@leyyo/cqrs-queue` fits)',
  },
  {
    name: 'SagaWait',
    does: '`{ event, key, timeoutMs? }` of a step’s `waitFor`: the event, its correlation key from the data and the results, and how long it waits',
  },
  {
    name: 'SagaWaitTimeoutError',
    does: 'a waiting step’s event did not come within its `timeoutMs` (`saga`, `step`, `timeoutMs`); the completed steps are undone',
  },
  {
    name: 'SagaTimeoutError',
    does: 'a run took longer than its saga’s `timeoutMs` (`saga`, `timeoutMs`); what it did is undone',
  },
  {
    name: 'SagaRunNotFailedError',
    does: '409: `retryCompensation` or `close` of a run that is not `failed`, or is closed (`id`, `saga`, `status`); on Temporal too',
  },
  {
    name: 'sagaMetrics',
    does: '`finished(saga, status, seconds)`: counts a run that ended in `saga_runs_total` and measures it in `saga_run_duration_seconds` (labels `saga`, `status`), made through `metricFactory` of `@leyyo/core` at the first use; for drivers (the record store, `@leyyo/flow-saga-temporal`), never called by the application. `$testReset()` for tests (also run by `testResets`). Public since 2.0.21; its type is `SagaMetrics`',
  },
];

/** How the sagas on Temporal are set up: the parts of `temporalSagas`, and the key of the tests. */
export const TEMPORAL_SETUP: readonly { name: string; value: string; does: string }[] = [
  {
    name: 'use({ client })',
    value: 'none',
    does: 'the `Client` of `@temporalio/client` for the application’s namespace; every call of `temporalSagas` but `worker` before it throws `leyyo.flow.temporal.no-client`',
  },
  {
    name: 'use({ taskQueue })',
    value: '`leyyo-sagas`',
    does: 'the task queue of the workflows and activities; the worker takes it too when it gives none',
  },
  {
    name: 'use({ onEnd })',
    value: 'a log line only',
    does: '`(topic, run) => Promise<void>`: what the end of a run does, an activity tried 5 times (200 ms apart at first, doubling), then logged by the worker; the run ends anyway',
  },
  {
    name: 'prepare()',
    value: 'not prepared',
    does: 'once at start, after `use`: registers the keyword-list search attribute `LeyyoSagaWait` in the client’s namespace (when missing) and keeps the wait of every run started from then on as `{event}|{key}`; without it `signalWaiting` throws `leyyo.flow.temporal.not-prepared`',
  },
  {
    name: 'worker({ connection })',
    value: 'none',
    does: 'the `NativeConnection` of `@temporalio/worker`',
  },
  {
    name: 'worker({ namespace })',
    value: 'the client’s namespace, else `default`',
    does: 'the Temporal namespace of the worker; it follows the client given to `use`, so give it only for a worker of another namespace',
  },
  {
    name: 'worker({ taskQueue })',
    value: 'the one of `use`, else `leyyo-sagas`',
    does: 'the task queue the worker polls',
  },
  {
    name: 'FLOW_TEMPORAL_ADDRESS',
    value: '`127.0.0.1:47233`',
    does: 'the address of the local server `ly-temporal`, read only by the package’s tests (skipped without it); the package reads no environment, the application passes its client and connection',
  },
  {
    name: 'FLOW_TEMPORAL_NAMESPACE',
    value: '`default`',
    does: 'the namespace the package’s tests give the client and the worker; read only by the tests',
  },
];

/** The exported names of `@leyyo/flow-saga-temporal`, for the members table of the page. */
export const TEMPORAL_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'temporalSagas',
    does: '`use(parts)`, `start(saga, data, { id? })`, `result(id)` (after the end was handled), `find(id)`, `signal(id, event, key, data?)`, `retryCompensation(id)` and `close(id, note?)` (a failed run; else `SagaRunNotFailedError`), `prepare()`, `signalWaiting(event, key, data?)` (how many runs it signalled), `reply(reply)` (the reply of a queued command for a step with `awaitReply`, after `prepare`; `ReplyNotTakenError` when no run waits for it yet), `worker({ connection, namespace?, taskQueue? })`. A start with the id of a run answers that run; another saga’s id is `leyyo.flow.temporal.id-taken`. Its type is `TemporalSagas`',
  },
  {
    name: 'TemporalSagaReply',
    does: '`{ jobId, result?, error?: { name, message } }`: the reply of a queued command as `temporalSagas.reply` takes it, the shape of `SagaReply`',
  },
  {
    name: 'TemporalSagaParts',
    does: '`{ client, taskQueue?, onEnd? }` of `use`',
  },
  {
    name: 'TemporalSagaRun',
    does: '`{ id, saga, status, results, error?, compensationError?, waiting?, startedAt, finishedAt?, closedAt?, closeNote? }`: a run as `start`, `find`, `result`, `retryCompensation` and `close` answer it; `waiting` is `{ event, key }`, the times ISO 8601 in UTC',
  },
  {
    name: 'TemporalSagaStatus',
    does: '`running`, `waiting`, `compensating`, `completed`, `compensated`, `failed`, as `SagaStatusItems` of `@leyyo/flow-saga`',
  },
  {
    name: 'TemporalSagaError',
    does: '`{ step?, name, message }`: the error a run keeps; `name` is the FQN of the error’s class',
  },
  {
    name: 'SagaEndHandler',
    does: '`(topic, run) => Promise<void>`: the type of `onEnd`',
  },
  {
    name: 'SagaActivities',
    does: '`runStep`, `compensateStep`, `waitKey`, `finished`: the activities the worker registers, by these names, for the workflow `leyyoSaga`; never called by the application',
  },
  {
    name: 'ReplyNotTakenError',
    does: '503, FQN `leyyo.flow.temporal.ReplyNotTakenError` (`jobId`): `temporalSagas.reply` found no run waiting for the reply (it does not wait yet, or visibility has not seen it), a runtime failure, so the reply queue tries it again. Since 0.1.6',
  },
  {
    name: 'WorkflowClosedError',
    does: '409, FQN `leyyo.flow.temporal.WorkflowClosedError` (`id`, `status`): the `error` of a run whose workflow Temporal closed without its end (terminated, cancelled, timed out), answered as `failed`',
  },
];
