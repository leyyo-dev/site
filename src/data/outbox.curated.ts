/**
 * The outbox and sagas page (`/outbox-sagas/`), in four parts: a record and its event in
 * one write, the relay, a saga of commands; a send that fails, compensation, retries and timeouts,
 * keys and idempotent starts, mistakes; a run taken over after a crash, order and claims, why not
 * Temporal. The examples run the outbox of `@leyyo/entity` on its memory store and `@leyyo/flow-saga`
 * with commands of `@leyyo/cqrs` handled in the process. Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate outbox` (`commands/examples.cjs`);
 * its outputs go into `outbox.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The entity and the repository of an outbox example, named per example (FQNs are process-wide). */
const entityOf = (name: string): string => `@Entity(FQN)
class ${name} {
  @Field('string') id!: string;
  @Field('string') bike!: string;
  @Field('string') status!: string;
}
class ${name}Repo extends Repo {
  constructor() {
    super(${name}, { collection: '${name.toLowerCase()}s' });
  }
}`;

/** The commands, handlers and saga of a saga example: a rental reserves, charges and unlocks. */
const commandsOf = (saga: string): string => `const FQN = defineNamespace('velo.rental');

@Command()
class ReserveBike extends CommandDto<string> {
  @Field('string') bike!: string;
  @Field('string') key!: string;
}
@Command()
class ReleaseBike extends CommandDto {
  @Field('string') reservation!: string;
}
@Command()
class ChargeCard extends CommandDto<string> {
  @Field('number') amount!: number;
  @Field('string') key!: string;
}
@Command()
class RefundCard extends CommandDto {
  @Field('string') payment!: string;
}
@Command()
class UnlockBike extends CommandDto {
  @Field('string') bike!: string;
}

const calls: string[] = [];
const script = { charge: 'ok', unlock: 'ok', refund: 'ok', busyLeft: 0 };

@CommandHandler(ReserveBike)
class ReserveBikeHandler implements CommandExecutor<ReserveBike> {
  execute(c: ReserveBike): string {
    calls.push(\`reserve \${c.bike}\`);
    return \`res-\${c.bike}\`;
  }
}
@CommandHandler(ReleaseBike)
class ReleaseBikeHandler implements CommandExecutor<ReleaseBike> {
  execute(c: ReleaseBike): void {
    calls.push(\`release \${c.reservation}\`);
  }
}
@CommandHandler(ChargeCard)
class ChargeCardHandler implements CommandExecutor<ChargeCard> {
  execute(c: ChargeCard): string {
    calls.push(\`charge \${c.amount}\`);
    if (script.charge === 'busy' && script.busyLeft-- > 0) throw new ServiceUnavailableError('the payment service is busy');
    if (script.charge === 'down') throw new ServiceUnavailableError('the payment service is down');
    return \`pay-\${c.amount}\`;
  }
}
@CommandHandler(RefundCard)
class RefundCardHandler implements CommandExecutor<RefundCard> {
  execute(c: RefundCard): void {
    calls.push(c.payment === '' ? 'refund: nothing was charged' : \`refund \${c.payment}\`);
    if (script.refund === 'down') throw new ServiceUnavailableError('the payment service is down');
  }
}
@CommandHandler(UnlockBike)
class UnlockBikeHandler implements CommandExecutor<UnlockBike> {
  execute(c: UnlockBike): void {
    calls.push(\`unlock \${c.bike}\`);
    if (script.unlock === 'refuse') throw new ConflictError('The bike is out of order', { bike: c.bike });
  }
}
const CLASSES = [EntityStoreHost, SagaHost, ReserveBikeHandler, ReleaseBikeHandler, ChargeCardHandler, RefundCardHandler, UnlockBikeHandler];

const startRental = sagas.define<{ bike: string; amount: number }>({
  fqn: FQN.of('${saga}'),
  steps: [
    {
      name: 'reserve-bike',
      run: (d, ctx) => Object.assign(new ReserveBike(), { bike: d.bike, key: ctx.key }),
      compensate: (d, r) => Object.assign(new ReleaseBike(), { reservation: r['reserve-bike'] as string }),
    },
    {
      name: 'charge-card',
      run: (d, ctx) => Object.assign(new ChargeCard(), { amount: d.amount, key: ctx.key }),
      compensate: (d, r) => Object.assign(new RefundCard(), { payment: (r['charge-card'] as string | undefined) ?? '' }),
      retry: { times: 2, delayMs: 5 },
    },
    { name: 'unlock-bike', run: (d) => Object.assign(new UnlockBike(), { bike: d.bike }) },
  ],
});`;

const importsOf = (
  entity = 'EntityStoreHost',
): string => `import { ConflictError, defineNamespace, Field, ServiceUnavailableError } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { ${entity} } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test';`;

export const OUTBOX_SECTIONS: readonly PiiSink[] = [
  {
    id: 'outbox',
    principles: ['single-source'],
    level: 'beginner',
    label: 'A record and its event, one write',
    summary:
      'A service that saves a record and then publishes its event can lose one of them: the pod dies between the two, the broker is down, the save is rolled back after the publish. The outbox closes that gap. Every write of a repository of `@leyyo/entity` puts its events into the `outbox` collection of the same store, in the transaction of the record: the record and its events are written together or not at all. Every write leaves its lifecycle event (`{entity}.record-created`, `.record-updated`, `.record-trashed`, `.record-recovered`, `.record-removed`), and a caller adds its own with `events` on `insert` and `update`. Each event is keyed by the record’s URN and numbered within its write (`revision`, `seq`), so the events of one record keep their order. Nothing is published yet: the relay does that, after the write.',
    examples: [
      {
        id: 'outbox-write',
        title: 'A rental and the event that it started',
        intro:
          'The record’s own event and the caller’s, in one transaction; a write that fails leaves neither.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo, entityStores } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rental');

${entityOf('Rental')}

const app = await testKit.app({ setup: () => void MemoryEntityStore.create().attach() });
const rentals = new RentalRepo();
const outbox = async () => (await entityStores.get().collection('outbox').find({ isConsistent: true })).map((r) => r.value);

const rental = await rentals.insert(
  { bike: 'b-17', status: 'open' },
  { events: [{ topic: 'velo.rental.rental-started', data: { bike: 'b-17' } }] },
);
out(
  'waiting in the outbox',
  (await outbox()).map((e) => ({ topic: e['topic'], key: String(e['key']).replace(rental['id'] as string, '<id>'), revision: e['revision'], seq: e['seq'] })),
);

const stale = await rentals.update(rental['id'] as string, { status: 'closed' }, { revision: 7, events: [{ topic: 'velo.rental.rental-closed', data: {} }] }).catch((e: Error) => e.name);
out('an update with a stale revision', stale);
out('events waiting after it', (await outbox()).length);
await app.stop();`,
      },
    ],
    nest: 'No outbox: a TypeORM transaction and a separate `client.emit(...)` of `@nestjs/microservices`, with the gap between them left to the application (or a hand-written outbox table and poller).',
  },
  {
    id: 'relay',
    principles: ['retry-backoff'],
    level: 'beginner',
    label: 'The relay',
    summary:
      "`OutboxRelay` reads the oldest events, sends each and deletes it once sent: to a broker (`new OutboxRelay({ broker: brokers.get('main') })`, every event on its own topic with the URN as its key, so a partitioned broker keeps a record’s events in one partition), or, in a service without a broker, to handlers in the same process (`{ handlers: [worker, feeder] }`), one after the other. `entityLoops.add(relay)` hands it to the lifecycle: started when the application is ready, stopped when it drains; it runs a round, waits `OutboxSettings.intervalMs` (1 s) when it found less than a batch, and runs again. Delivery is at least once: a pod that dies after the send and before the delete sends the event again, so handlers are idempotent.",
    examples: [
      {
        id: 'outbox-handlers',
        title: 'Two writes, relayed in order',
        intro:
          'Handlers in the process stand in for the broker here; the relay sends to either the same way.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, OutboxRelay, Repo, type OutboxHandler } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rental');

${entityOf('Ride')}

const app = await testKit.app({ setup: () => void MemoryEntityStore.create().attach() });
const got: string[] = [];
const audit: OutboxHandler = { handle: async (topic) => void got.push(\`audit \${topic}\`) };
const stats: OutboxHandler = { handle: async (topic) => void got.push(\`stats \${topic}\`) };

const rides = new RideRepo();
const rental = await rides.insert({ bike: 'b-17', status: 'open' });
await rides.update(rental['id'] as string, { status: 'closed' }, { revision: 1, events: [{ topic: 'velo.rental.rental-closed', data: { minutes: 25 } }] });

// main.ts: entityLoops.add(new OutboxRelay({ broker: brokers.get('main') }))
const relay = new OutboxRelay({ handlers: [audit, stats] });
out('sent by one round', await relay.runOnce());
out('handled', got);
out('sent by the next round', await relay.runOnce());
await app.stop();`,
      },
    ],
    nest: 'A cron job or an interval that polls an outbox table and calls `client.emit(...)`, written per project.',
  },
  {
    id: 'saga',
    principles: ['separation-of-concerns'],
    level: 'beginner',
    label: 'A saga of commands',
    summary:
      "A business process that crosses services has no transaction to lean on: starting a rental reserves the bike (the fleet service), charges the card (payments) and unlocks the bike (the lock service). `sagas.define` of `@leyyo/flow-saga` lists the steps in order; each step answers a command of `@leyyo/cqrs`, sent through `commands.send`, so it is handled in the process or routed to the service that owns it, with the validation, the log line, the metrics and the span of the bus. What a step’s handler returns is kept under its name (`results['reserve-bike']`) for the later steps and the compensations. The state of every run is a record of the entity `leyyo.flow.saga.SagaRun`, written after every step with its revision, and its end goes to the outbox in the same transaction as its last state: `{saga}.completed`, `.compensated` or `.failed`.",
    examples: [
      {
        id: 'saga-start',
        title: 'A rental that starts',
        intro: 'Three commands, each handled in the process; the end event waits in the outbox.',
        kind: 'run',
        logs: false,
        code: `${importsOf('EntityStoreHost, entityStores')}

${commandsOf('StartRental')}

const app = await testKit.app({ classes: CLASSES, setup: () => void MemoryEntityStore.create().attach() });
const run = await startRental.start({ bike: 'b-17', amount: 12 });
out('status', run.status);
out('results', run.results);
out('commands', calls);
out('topics', startRental.topics);
const events = await entityStores.get().collection('outbox').find({ isConsistent: true });
out('end events waiting', events.map((r) => r.value['topic']));
await app.stop();`,
      },
    ],
    nest: 'Sagas of `@nestjs/cqrs`: a stream of events mapped to commands (`@Saga() ... ofType(...)`), with no state, no compensation and no recovery; those are written by hand.',
  },
  {
    id: 'outbox-failures',
    nest: 'Whatever the hand-written poller does: usually a retry count in the outbox table, and no rule that keeps the later events of a record behind a failed one.',
    principles: ['retry-backoff', 'graceful-degradation'],
    level: 'expert',
    label: 'A send that fails',
    summary:
      'Two kinds of failure, told apart by the error. An unavailable broker or handler (`ServiceUnavailableError`) stops the round: nothing is wrong with the events, so none counts a failure and they all wait for the next round. Any other failure is the event’s own: it counts `attempts`, keeps the name of the error in `failure` and waits until `retryAt` (`OutboxSettings.retryMs`, 1 s, doubling up to 5 minutes), while the round goes on with the events of other records. The later events of its record wait behind it, so no event passes an earlier one of its record. After `OutboxSettings.maxAttempts` (10) failures the event is parked (`parkedAt`) and logged as an error: it stays in the outbox, is never sent again, and the events of its record go on; an operator removes `parkedAt` to send it once more.',
    examples: [
      {
        id: 'outbox-failures',
        title: 'A handler that refuses, then one that is down',
        intro:
          'The refused event waits and holds back the later event of its record; then it is parked.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, Field, ServiceUnavailableError } from '@leyyo/core';
import { Entity, OutboxRelay, Repo, entityStores } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rental');

${entityOf('Trip')}

const app = await testKit.app({ setup: () => void MemoryEntityStore.create().attach() });
const outbox = async () => (await entityStores.get().collection('outbox').find({ isConsistent: true })).map((r) => r.value);
const state = { mode: 'refuse' };
const got: string[] = [];
const billing = {
  handle: async (topic: string) => {
    if (state.mode === 'down') throw new ServiceUnavailableError('billing is down');
    if (state.mode === 'refuse' && topic.endsWith('record-created')) throw new ConflictError('The tariff of the bike is missing');
    got.push(topic);
  },
};

const trips = new TripRepo();
const rental = await trips.insert({ bike: 'b-17', status: 'open' });
await trips.update(rental['id'] as string, { status: 'closed' }, { revision: 1 });
const relay = new OutboxRelay({ handlers: [billing], retryMs: 5, maxAttempts: 2 });

out('sent by the first round', await relay.runOnce());
out('waiting', (await outbox()).map((e) => ({ topic: e['topic'], attempts: e['attempts'], failure: e['failure'] })));
await new Promise((r) => setTimeout(r, 20));
out('sent by the second round', await relay.runOnce());
out('parked', (await outbox()).filter((e) => e['parkedAt'] !== undefined).map((e) => e['topic']));
out('handled', got);

state.mode = 'down';
await trips.insert({ bike: 'b-18', status: 'open' });
const round = await relay.runOnce().catch((e: Error) => e.name);
out('a round while billing is down', round);
out('attempts of the new event', (await outbox()).filter((e) => e['parkedAt'] === undefined).map((e) => e['attempts'] ?? 0));
await app.stop();`,
      },
    ],
  },
  {
    id: 'compensation',
    nest: 'No compensation in `@nestjs/cqrs`: a saga maps events to the next command; undoing is more events and handlers written by hand.',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'Compensation',
    summary:
      'When a step fails, the steps that completed are undone from the last one back, each by its `compensate` command; a step without one is skipped. A refusal (an error with a 4xx status but 408 and 429, or a `DeveloperError`) means the handler did nothing, so the refused step itself is not undone. The run ends `compensated`, with the error that started it (`error`: step, name, message). A compensation that keeps failing stops the run as `failed`, logged as an error, with the steps before it left as they are and `compensationError` set: a person looks at it (`sagas.runs.list` with `status` `failed`). Compensating commands must do nothing harmful when there is nothing to undo.',
    examples: [
      {
        id: 'saga-compensate',
        title: 'A bike out of order, then a refund that fails',
        intro:
          'The first run is undone in reverse order, the step without a compensation skipped; in the second the refund is tried as the charge would be, then the run fails.',
        kind: 'run',
        logs: false,
        code: `${importsOf()}

${commandsOf('StartRide')}

const app = await testKit.app({ classes: CLASSES, setup: () => void MemoryEntityStore.create().attach() });
script.unlock = 'refuse';
const undone = await startRental.start({ bike: 'b-17', amount: 12 });
out('status', undone.status);
out('error', undone.error);
out('commands', calls.splice(0));

script.refund = 'down';
const stuck = await startRental.start({ bike: 'b-18', amount: 9 });
out('status of the second', stuck.status);
out('compensation error', stuck.compensationError);
out('commands of the second', calls.splice(0));
await app.stop();`,
      },
    ],
  },
  {
    id: 'retries',
    nest: 'Retries and timeouts per handler, written by hand or with a library such as `p-retry`; nothing counts the tries across pods.',
    principles: ['retry-backoff', 'timeouts'],
    level: 'expert',
    label: 'Retries and timeouts',
    summary:
      'Any failure that is not a refusal (a 5xx, a timeout, an error without a status) is a runtime failure: the step is tried again with backoff, by its `retry` (`{ times, delayMs, maxDelayMs }`) or by `SagaSettings` (3 more tries, 200 ms doubling up to 10 s). The tries are counted in the run (`attempts`), so they go on counting after another pod took the run over. `timeoutMs` ends a try with `SagaStepTimeoutError`, a runtime failure too. After the last try the step’s effect is unknown (the call may have timed out after the work was done), so its compensation runs as well, then those of the steps before it. `sagas.isRetryable` is the rule; a step passes its own `isRetryable` when its service says otherwise.',
    examples: [
      {
        id: 'saga-retries',
        title: 'A busy payment service, then one that is down',
        intro:
          'Two busy answers are tried again; a service that stays down is undone, its own step too: the refund finds nothing charged and does nothing.',
        kind: 'run',
        logs: false,
        code: `${importsOf()}

${commandsOf('StartTrip')}

const app = await testKit.app({ classes: CLASSES, setup: () => void MemoryEntityStore.create().attach() });
Object.assign(script, { charge: 'busy', busyLeft: 2 });
const busy = await startRental.start({ bike: 'b-17', amount: 12 });
out('status', busy.status);
out('commands', calls.splice(0));

script.charge = 'down';
const down = await startRental.start({ bike: 'b-18', amount: 9 });
out('status when it stays down', down.status);
out('error', down.error);
out('commands when it stays down', calls.splice(0));
await app.stop();`,
      },
    ],
  },
  {
    id: 'keys',
    nest: 'Idempotency keys are the application’s own; nothing keeps a process from starting twice.',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Keys and idempotent starts',
    summary:
      'A step runs at least once and may run twice: a retry, a pod that died after the command and before the run was written, a step slower than the lease. So every command carries `ctx.key`, `{runId}.{step}` (and `{runId}.{step}.compensate`), the same on every try, and its handler keeps it: a second charge with the same key answers the first payment. A start is idempotent too: `start(data, { id })` with an id used before answers that run as it is stored and starts nothing, so a request sent twice (a retry of the client, a message delivered again) starts one rental. The id of a run of another saga is a developer error.',
    examples: [
      {
        id: 'saga-keys',
        title: 'The same start twice, and the key of a step',
        intro: 'The second start answers the first run; the key names the run and the step.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { EntityStoreHost } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rental');

@Command()
class ChargeCard extends CommandDto<string> {
  @Field('number') amount!: number;
  @Field('string') key!: string;
}
const payments = new Map<string, string>(); // what a payment service keeps by key
@CommandHandler(ChargeCard)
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
const refundRental = sagas.define<{ amount: number }>({
  fqn: FQN.of('RefundRental'),
  steps: [{ name: 'charge-card', run: (d, ctx) => Object.assign(new ChargeCard(), { amount: -d.amount, key: ctx.key }) }],
});

const app = await testKit.app({ classes: [EntityStoreHost, SagaHost, ChargeCardHandler], setup: () => void MemoryEntityStore.create().attach() });
const first = await chargeRental.start({ amount: 12 }, { id: 'rental-r-41' });
const again = await chargeRental.start({ amount: 12 }, { id: 'rental-r-41' });
out('same run', { id: again.id, revision: again._revision === first._revision, results: again.results });
out('keys the payment service kept', [...payments.keys()]);
const taken = await refundRental.start({ amount: 12 }, { id: 'rental-r-41' }).catch((e: Error) => e.message);
out('the id of another saga', taken);
await app.stop();`,
      },
    ],
  },
  {
    id: 'mistakes',
    nest: 'Most of these show up at run time: a wrong topic when the broker refuses it, a saga without steps never.',
    level: 'expert',
    label: 'Mistakes',
    summary:
      'Mistakes in the code fail at once with a developer error, a kebab-case key and a hint, never later in production. A relay sends to a broker or to handlers, one of them. An event topic is the caller’s own, dotted lowercase kebab-case, never starting with `leyyo.` and never ending in `.dlq` (the broker refuses those). A saga needs steps, each with a kebab-case name of its own and a `run`; its FQN gives its topics, so one that gives no valid topic is refused when it is defined, and so is a second saga of the same FQN.',
    examples: [
      {
        id: 'outbox-mistakes',
        title: 'The developer errors of the outbox and of sagas',
        intro: 'Each is thrown where the mistake is written.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, OutboxRelay, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rental');

${entityOf('Booking')}

async function attempt(what: string, work: () => unknown): Promise<void> {
  try {
    await work();
    out(what, 'accepted');
  } catch (e) {
    out(what, { error: (e as Error).name, message: (e as Error).message });
  }
}

const app = await testKit.app({ setup: () => void MemoryEntityStore.create().attach() });
const bookings = new BookingRepo();
await attempt('a relay with no target', () => new OutboxRelay({}));
await attempt('an event topic of the platform', () => bookings.insert({ bike: 'b-17', status: 'open' }, { events: [{ topic: 'leyyo.rental.started', data: {} }] }));
await attempt('a saga without steps', () => sagas.define({ fqn: FQN.of('Empty'), steps: [] }));
await attempt('a step without a kebab-case name', () => sagas.define({ fqn: FQN.of('Odd'), steps: [{ name: 'Charge Card', run: () => ({}) as never }] }));
await attempt('a saga of the platform', () => sagas.define({ fqn: 'leyyo.rental.Mine', steps: [{ name: 'step', run: () => ({}) as never }] }));
await app.stop();`,
      },
    ],
  },
  {
    id: 'recovery',
    nest: 'No state, so nothing to take over: a process cut short by a crash stays where it stopped unless the application keeps its own state.',
    principles: ['graceful-degradation'],
    level: 'guru',
    label: 'A run taken over after a crash',
    summary:
      'A driver holds its run with a lease (`owner`, `leaseUntil`, renewed before every try, `SagaSettings.leaseMs` 60 s, longer than any step’s `timeoutMs`). The recovery is `FlowHost` of `@leyyo/flow`, shared with the runs of the flow engine: `@leyyo/flow-saga` registers `sagas.recover(now)` with `flowRecoveries` as `leyyo.flow.saga` when it loads, and from the ready stage to the drain `FlowHost` runs every registered recovery once at start and again every `FlowSettings.intervalMs` (10 s, the one interval of every kind of flow run; `SagaSettings.intervalMs` is gone since `@leyyo/flow-saga` 2.0.17). `SagaHost` still joins the lifecycle when the package is imported, but only makes the repository of the runs at bootstrap, so `leyyo run entity.schema` plans its collection; an application lists both hosts; the example below runs one round itself. A round of the sagas lists the `running` and `compensating` runs of the sagas defined in this process whose lease ran out (at most `batchSize`), claims each with a revision update and drives it on from the step it reached. Every write of a run checks its revision, so a driver whose run was taken over stops at its next write and `start` answers the run as it is stored. A run whose saga has other steps now ends `failed` (`leyyo.flow.saga.steps-changed`, logged) and never runs the wrong step.',
    examples: [
      {
        id: 'saga-recovery',
        title: 'A pod died after the charge',
        intro:
          'The run is left with its lease over; one round of the recovery, as FlowHost runs it, finishes it.',
        kind: 'run',
        logs: false,
        code: `${importsOf()}
import { flowRecoveries } from '@leyyo/flow';

${commandsOf('StartBooking')}

const app = await testKit.app({ classes: CLASSES, setup: () => void MemoryEntityStore.create().attach() });
// What a pod that died left: two steps done, the third not, its lease over.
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
out('runs taken over', await flowRecoveries.runAll()); // a round of FlowHost: sagas.recover(now) is registered as leyyo.flow.saga
out('commands', calls);
out('status', (await startRental.find('rental-r-77'))?.status);
await app.stop();`,
      },
    ],
  },
  {
    id: 'order',
    nest: 'Whatever the poller does; ordering and two pods polling at once are left to the application.',
    level: 'guru',
    label: 'Order and claims',
    summary:
      'The relay sends by `createdAt`, the record’s `revision` after the write, and `seq`, the event’s place in its write (the lifecycle event, the repository’s other events, then the caller’s in the order given), so the events of one write go out as they were written, also within one millisecond, and the writes of one record by their growing revisions. Every pod may run a relay. Before it sends an event, a relay claims it under the record’s CAS (`claimedBy`, `claimedUntil`, `OutboxSettings.leaseMs` 60 s); a relay that finds an event claimed by another, or loses the CAS, sends neither it nor a later event of its record in that round. So two relays never send one event at once, a slow pod never lets another send revision 2 before its revision 1, and a relay that dies holds its event only until its claim ends. The outbox index is `createdAt, revision, seq`, made by `leyyo run entity.schema` with the record collections.',
    examples: [],
  },
  {
    id: 'temporal',
    nest: 'The same choice: Temporal’s TypeScript SDK beside NestJS, with activities that reach the providers of the application.',
    level: 'guru',
    label: 'Why not Temporal',
    summary:
      'Temporal (and Cadence, AWS Step Functions) keeps the state of long processes and does waits of days, human approvals, signals and timers well. It is not the first driver: it needs a cluster next to every application with a saga; workflow code runs in a deterministic sandbox where the call context and the DI of `@leyyo/core` do not exist; and its state lives outside the service’s database, so the end of a run cannot go to the outbox in the transaction of its state. Most sagas of a service are a few commands that answer within seconds, which the entity store and the outbox the service has already cover. A Temporal driver comes when long processes are needed; the step definitions (`run` and `compensate` as commands) stay as they are. For now a step’s command must answer: one handled in the process or over HTTP (`@leyyo/cqrs-http`); a command routed to a queue answers only the id of its job, and waiting for its reply is planned.',
    examples: [],
  },
  {
    id: 'packages',
    nest: '`@nestjs/cqrs` for commands, events and sagas; the outbox and the state of a process are not part of it.',
    level: 'guru',
    label: 'The packages',
    summary:
      '`@leyyo/entity` holds the outbox: `OutboxRelay`, `OutboxSettings`, `entityLoops`, the event types (`OutboxEvent`, `RecordOutboxEvent`, `EntityEventData`), on every entity store with transactions (the document stores, SQL, the memory store of its tests). `@leyyo/flow-saga` holds `sagas.define`, the driver, the run entity `leyyo.flow.saga.SagaRun`, `SagaSettings` and `SagaHost` (the repository of the runs at bootstrap); it needs `@leyyo/cqrs` for the commands, `@leyyo/entity` for the runs, `@leyyo/flow` for the recovery (`FlowHost`, `flowRecoveries`, `FlowSettings`) and `@leyyo/util-retry` for the waits between tries (all peers). It lives in leyyo/flow-mono next to the state machines of `@leyyo/flow-fsm`; it was `@leyyo/saga` until 2026-11-25, with the same API and its FQNs, developer error keys and text keys under `leyyo.saga.` instead of `leyyo.flow.saga.`. The flow engine of `@leyyo/flow-engine` lives there too: the sagas share `@leyyo/flow` with it, one recovery host for both kinds of run, and are to take their waits and deadlines from its delayer next; each keeps its own run record and model. `sagas.configure({ store, collection, outboxCollection })` before the start moves the runs to another store or collection (`main`, `saga_runs`, `outbox` by default).',
    examples: [],
  },
];

/** The settings of the relay and of the sagas, in the application’s settings (`assets/settings`). */
export const OUTBOX_SETTINGS: readonly { name: string; value: string; does: string }[] = [
  { name: 'leyyo.entity.OutboxSettings.batchSize', value: '100', does: 'events per round' },
  {
    name: 'leyyo.entity.OutboxSettings.intervalMs',
    value: '1000',
    does: 'the wait after a round that found less than a batch',
  },
  {
    name: 'leyyo.entity.OutboxSettings.retryMs',
    value: '1000',
    does: 'the first wait after an event failed, doubling up to 5 minutes',
  },
  {
    name: 'leyyo.entity.OutboxSettings.maxAttempts',
    value: '10',
    does: 'failures before an event is parked',
  },
  {
    name: 'leyyo.entity.OutboxSettings.leaseMs',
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
];

/** The exported names of `@leyyo/flow-saga`, for the members table of the page. */
export const SAGA_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'sagas',
    does: '`define(spec)`, `find(fqn)`, `fqns`, `configure(storage)`, `runs` (the repository of the runs), `recover(now?)` (registered with `flowRecoveries` as `leyyo.flow.saga`), `isRetryable(error)`; `$testReset()` for tests. Its type is `Sagas`',
  },
  {
    name: 'Saga',
    does: '`fqn`, `steps` (the names in order), `topics`, `start(data, options?)`, `find(id)`: what `define` gives',
  },
  {
    name: 'SagaSpec',
    does: '`{ fqn, steps }` of `define`: the application’s FQN, which gives the topics, and one step at least',
  },
  {
    name: 'SagaStep',
    does: '`{ name, run, compensate?, retry?, timeoutMs?, isRetryable? }`: a kebab-case name, the command of the step and the one that undoes it',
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
    does: 'a run as the repository answers it: `id`, `saga`, `status`, `step`, `steps`, `data`, `results`, `error?`, `compensationError?`, `attempts`, `owner?`, `leaseUntil?`, `finishedAt?`, `createdAt`, `updatedAt`, `_revision`',
  },
  {
    name: 'SagaRun',
    does: 'the entity of the runs, FQN `leyyo.flow.saga.SagaRun`, collection `saga_runs` of the store `main` by default',
  },
  {
    name: 'SagaRunError',
    does: '`{ step?, name, message }`: an error a run keeps; `name` is the FQN of its class',
  },
  {
    name: 'SagaStatusItems',
    does: '`running`, `compensating`, `completed`, `compensated`, `failed` (`SagaStatus`)',
  },
  {
    name: 'SagaStorage',
    does: '`{ store?, collection?, outboxCollection? }` of `sagas.configure`: `main`, `saga_runs`, `outbox` by default',
  },
  {
    name: 'SagaSettings',
    does: '`leaseMs`, `batchSize`, `retryTimes`, `retryDelayMs`, `retryMaxDelayMs` (see the settings); the interval of the recovery is `FlowSettings.intervalMs` of `@leyyo/flow`',
  },
  {
    name: 'SagaHost',
    does: 'makes the repository of the runs at bootstrap; joins the lifecycle when the package is imported. The recovery runs in `FlowHost` of `@leyyo/flow`',
  },
  {
    name: 'SagaStepTimeoutError',
    does: 'a try of a step took longer than its `timeoutMs` (`saga`, `step`, `timeoutMs`); a runtime failure, tried again',
  },
];
