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
      'When a step fails, the steps that completed are undone from the last one back, each by its `compensate` command; a step without one is skipped. A refusal (an error with a 4xx status but 408 and 429, or a `DeveloperError`) means the handler did nothing, so the refused step itself is not undone. The run ends `compensated`, with the error that started it (`error`: step, name, message). A compensation that keeps failing stops the run as `failed`, logged as an error, with the steps before it left as they are and `compensationError` set: a person looks at it (`sagas.runs.list` with `status` `failed`) and tries the compensation again or closes the run (see a person handles a failed run). Compensating commands must do nothing harmful when there is nothing to undo.',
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
    id: 'saga-waits',
    nest: 'A status column, a cron job that scans it and a webhook handler that moves it, with the undo written by hand; `@nestjs/cqrs` sagas keep no state to wait with.',
    principles: ['timeouts', 'graceful-degradation'],
    level: 'expert',
    label: 'Waiting for an event, and deadlines',
    summary:
      "A rental paid by bank transfer reserves the bike, waits up to three days for the money and unlocks it; if the money does not come, the reservation is released, and no rental stays open for more than a week whatever its steps do. A step gives `waitFor` (`SagaWait`: `event`, a dotted lowercase kebab-case name; `key`, a function of the data and the results that answers the correlation key, the order’s id; and an optional `timeoutMs`) instead of `run`, never both. A run that reaches it is `waiting` (a status of its own in `SagaStatusItems`), holds no lease, and keeps the event and key (`waitKey`) and the end of the wait (`waitUntil`) as filterable fields of its record. `sagas.signal(event, key, data)`, called by the handler of the bank’s webhook, finds the waiting runs of that event and key by a query, claims each with its revision, keeps `data` as the step’s result and drives the run on; it answers how many runs went on, and a signal nobody waits for answers 0 and is not kept. A wait past its `timeoutMs` fails with `SagaWaitTimeoutError` (FQN `leyyo.flow.saga.SagaWaitTimeoutError`), and the steps before it are undone as after a refused step: the run ends `compensated`. `timeoutMs` of the saga (`SagaSpec.timeoutMs`, a whole number from 1, else `leyyo.flow.saga.invalid-timeout`) bounds the whole run from its start (`deadline` of the record): past it the run fails with `SagaTimeoutError` (FQN `leyyo.flow.saga.SagaTimeoutError`) while it waits, while a step is tried again (no more tries) or before its next step, and what it did is undone, a step that may have run included. The times are woken by a `FlowDelayer` of `@leyyo/flow`, the contract the flow engine uses too: timers of this process until `sagas.use({ delayer })` attaches another, `delayedDelayer('leyyo.flow.saga', (id, at) => sagas.wake(id, at))` of `@leyyo/flow-entity` in production, so a wait of days survives deploys. `sagas.wake(runId, at)` is what the delayer calls: it ends a wait or a deadline due at `at` and leaves a run that is not due as it is, so an early or a second wake does nothing; and the recovery round of `FlowHost` also wakes the waiting runs whose time passed, in case a wake was lost.",
    examples: [
      {
        id: 'saga-waits',
        title: 'A rental paid by bank transfer',
        intro:
          'The run waits for the transfer of its order; another order’s transfer moves nothing; a wait that runs out, and a week that runs out, release the bike. The delayer here only records what it is asked.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { EntityStoreHost } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rental');
const DAY = 86_400_000;

@Command()
class HoldBike extends CommandDto<string> {
  @Field('string') bike!: string;
}
@Command()
class FreeBike extends CommandDto {
  @Field('string') hold!: string;
}
@Command()
class OpenLock extends CommandDto {
  @Field('string') bike!: string;
}
const calls: string[] = [];
@CommandHandler(HoldBike)
class HoldBikeHandler implements CommandExecutor<HoldBike> {
  execute(c: HoldBike): string {
    calls.push(\`hold \${c.bike}\`);
    return \`hold-\${c.bike}\`;
  }
}
@CommandHandler(FreeBike)
class FreeBikeHandler implements CommandExecutor<FreeBike> {
  execute(c: FreeBike): void {
    calls.push(\`free \${c.hold}\`);
  }
}
@CommandHandler(OpenLock)
class OpenLockHandler implements CommandExecutor<OpenLock> {
  execute(c: OpenLock): void {
    calls.push(\`open \${c.bike}\`);
  }
}

const payByTransfer = sagas.define<{ bike: string; orderId: string }>({
  fqn: FQN.of('PayByTransfer'),
  timeoutMs: 7 * DAY, // the whole run
  steps: [
    {
      name: 'hold-bike',
      run: (d) => Object.assign(new HoldBike(), { bike: d.bike }),
      compensate: (d, r) => Object.assign(new FreeBike(), { hold: r['hold-bike'] as string }),
    },
    { name: 'paid', waitFor: { event: 'velo.payments.transfer-received', key: (d) => d.orderId, timeoutMs: 3 * DAY } },
    { name: 'open-lock', run: (d) => Object.assign(new OpenLock(), { bike: d.bike }) },
  ],
});

const app = await testKit.app({ classes: [EntityStoreHost, SagaHost, HoldBikeHandler, FreeBikeHandler, OpenLockHandler], setup: () => void MemoryEntityStore.create().attach() });
const asked: number[] = []; // main.ts: sagas.use({ delayer: delayedDelayer('leyyo.flow.saga', (id, at) => sagas.wake(id, at)) })
sagas.use({ delayer: { schedule: async (_id, at) => void asked.push(Math.round((Date.parse(at) - Date.now()) / DAY)) } });
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const run = await payByTransfer.start({ bike: 'b-17', orderId: 'R-1042' }, { id: 'rental-r-1042' });
out('waiting', { status: run.status, waitKey: run.waitKey, hasWaitUntil: run.waitUntil !== undefined, hasDeadline: run.deadline !== undefined, owner: run.owner ?? null, delayerAskedInDays: asked });
out('the transfer of another order', await sagas.signal('velo.payments.transfer-received', 'R-9999', { iban: 'NL02 ABNA 0123 4567 89' }));
out('the transfer of this order', await sagas.signal('velo.payments.transfer-received', 'R-1042', { iban: 'NL91 ABNA 0417 1643 00' }));
const paid = await payByTransfer.find('rental-r-1042');
out('paid', { status: paid?.status, results: paid?.results, commands: calls.splice(0) });

const unpaid = await payByTransfer.start({ bike: 'b-18', orderId: 'R-1043' }, { id: 'rental-r-1043' });
out('woken after one day', (await sagas.wake(unpaid.id, inDays(1)))?.status);
const released = await sagas.wake(unpaid.id, inDays(4));
out('no transfer in three days', { status: released?.status, error: released?.error, commands: calls.splice(0) });

const slow = sagas.define<{ bike: string; orderId: string }>({
  fqn: FQN.of('PayByOpenTransfer'),
  timeoutMs: 7 * DAY,
  steps: [
    {
      name: 'hold-bike',
      run: (d) => Object.assign(new HoldBike(), { bike: d.bike }),
      compensate: (d, r) => Object.assign(new FreeBike(), { hold: r['hold-bike'] as string }),
    },
    { name: 'paid', waitFor: { event: 'velo.payments.transfer-received', key: (d) => d.orderId } }, // no limit of its own
  ],
});
const forgotten = await slow.start({ bike: 'b-19', orderId: 'R-1044' }, { id: 'rental-r-1044' });
const late = await sagas.wake(forgotten.id, inDays(8));
out('a wait without its own limit, past the week', { status: late?.status, error: late?.error, commands: calls.splice(0) });
await app.stop();`,
      },
    ],
  },
  {
    id: 'saga-replies',
    nest: 'A queued command and its answer are two messages; the service keeps a table of pending requests by correlation id and a cron that expires them, and the undo is written by hand.',
    principles: ['timeouts', 'bounded-context'],
    level: 'expert',
    label: 'Waiting for the reply of a queued command',
    summary:
      "A rental charges the card through the payments service’s queue, the next step needs the id of the payment, and a declined card must undo the reservation. A command routed to a queue answers only the id of its job (`commands.send` resolves when the job is queued), so a step that needs what the handler returned gives `awaitReply` (`SagaReplyWait`: `{ timeoutMs? }`, a whole number of milliseconds from 1, for ever when missing) next to its `run`, never on a `waitFor` step. Its command goes through a queue with a reply queue: `cqrsQueue({ queue, reply })` of `@leyyo/cqrs-queue`, whose worker in the other service answers on the reply queue, and `cqrsQueueReplies(queue, handle)` in this service takes the replies on whichever of its pods (see the commands and queries page). The run sends the command once (its retries and its `timeoutMs` bound the sending, as for any step), keeps the job id as the step’s result for now, and is `waiting` for the event `leyyo.cqrs.reply` keyed by that job id (`waitKey`), with no lease, like a `waitFor`; past `timeoutMs` its end is woken by the delayer of `sagas.use`. `sagas.reply(reply)` hands a reply on (`SagaReply`: `jobId`, `result?`, `error?` with the `name`, an FQN, and `message`; a `CqrsQueueReply` fits it as it is): `cqrsQueueReplies('payments.replies', (reply) => sagas.reply(reply))`. It finds the run waiting for that job by a query and claims it with its revision, as `sagas.signal` does (it is `sagas.signal('leyyo.cqrs.reply', reply.jobId, reply)`), and answers how many runs went on. The run writes its wait right after the send, so a worker faster than that write answers before any run waits. A reply that finds no waiting run is therefore kept (since `@leyyo/flow-saga` 2.0.23): `sagas.reply` stores it as a `SagaEarlyReply` (FQN `leyyo.flow.saga.SagaEarlyReply`, its id the job id, in the collection `{collection}_replies` next to the runs, `saga_runs_replies` by default), signals once more, so a run that saved its wait in between takes it at once, and answers 0. A run that saves its wait later reads the kept reply right after that write and goes on without waiting: the step’s result is written and `waitKey` and `waitUntil` are cleared, as on every end of a wait, and only once that write is done is the kept reply removed, so a write that fails loses no reply (since 2.0.24; before, the reply was removed first, and a run that took it kept its `waitKey`). So the handle of `cqrsQueueReplies` never fails on 0: the reply is not lost, and the same reply delivered twice is kept once. A kept reply carries `keptAt` (ISO 8601, filterable); a reply of a job no run will ever wait for (one of another service, a run started again with another id) is dropped by the recovery round once it is older than `SagaSettings.replyKeepMs` (7 days by default; at most `batchSize` a round), so the collection does not grow for ever. `SagaHost` makes the repository of the kept replies at bootstrap with that of the runs, so `leyyo run entity.schema` plans `saga_runs_replies` too. A reply with a `result` makes it the step’s result and the run goes on. A reply with an `error` is a refusal of the handler (a 4xx error, a `DeveloperError`), which did nothing: the steps before are undone and the run ends `compensated` with the error’s `name` and `message` as its `error`; the step itself is not undone. A reply that never comes (a job that failed for good sends none) fails the wait with `SagaWaitTimeoutError` when `timeoutMs` runs out, and here the step is undone too, since its command may have run: its `compensate` gets the job id as the step’s result, so the undo is keyed by what the command carried (`ctx.key`), never by the payment id it never learned. `sagas.define` refuses an `awaitReply` without `run`, or with a `timeoutMs` that is no whole number from 1, as `leyyo.flow.saga.invalid-step`. On Temporal the same steps wait the same way, with `temporalSagas.reply` (see the same sagas on Temporal).",
    examples: [
      {
        id: 'saga-replies',
        title: 'A rental charged through the payments queue',
        intro:
          'The charge goes to the payments service’s queue and the run waits for its reply: a payment, a declined card, a reply that never comes, a reply faster than the run, kept until it waits, and a reply no run takes, dropped by the recovery after 7 days. The route here stands in for `cqrsQueue({ queue, reply })`: like it, `send` queues the command and answers the id of its job; the example then hands on the replies that `cqrsQueueReplies` would take. The delayer only records what it is asked.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, defineNamespace, Field } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, commands, type CommandExecutor, type CqrsTransport } from '@leyyo/cqrs';
import { EntityStoreHost, entityStores } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { SagaHost, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rental');
const DAY = 86_400_000;

@Command()
class HoldBike extends CommandDto<string> {
  @Field('string') bike!: string;
}
@Command()
class FreeBike extends CommandDto {
  @Field('string') hold!: string;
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
class OpenLock extends CommandDto {
  @Field('string') bike!: string;
}
const calls: string[] = [];
@CommandHandler(HoldBike)
class HoldBikeHandler implements CommandExecutor<HoldBike> {
  execute(c: HoldBike): string {
    calls.push(\`hold \${c.bike}\`);
    return \`hold-\${c.bike}\`;
  }
}
@CommandHandler(FreeBike)
class FreeBikeHandler implements CommandExecutor<FreeBike> {
  execute(c: FreeBike): void {
    calls.push(\`free \${c.hold}\`);
  }
}
@CommandHandler(RefundCard)
class RefundCardHandler implements CommandExecutor<RefundCard> {
  execute(c: RefundCard): void {
    calls.push(\`refund \${c.payment}\`);
  }
}
@CommandHandler(OpenLock)
class OpenLockHandler implements CommandExecutor<OpenLock> {
  execute(c: OpenLock): void {
    calls.push(\`open \${c.bike}\`);
  }
}

// main.ts: commands.route(ChargeCard, cqrsQueue({ queue: 'payments.charge-card', reply: 'payments.replies' }));
//          cqrsQueueReplies('payments.replies', (reply) => sagas.reply(reply));
let jobs = 0;
const early: number[] = []; // what sagas.reply answered to a reply faster than the run
const paymentsQueue: CqrsTransport = {
  tech: 'queue',
  canCarryQueries: false,
  send: async (command) => {
    const jobId = \`job-\${++jobs}\`;
    calls.push(\`queued \${jobId}: charge \${(command as ChargeCard).amount}\`);
    // A worker faster than the saga: its reply comes before the run saved its wait.
    if ((command as ChargeCard).amount === 5) early.push(await sagas.reply({ jobId, result: 'pay-5' }));
    return jobId;
  },
};
commands.route(ChargeCard, paymentsQueue);

const rentByCard = sagas.define<{ bike: string; amount: number }>({
  fqn: FQN.of('RentByCard'),
  steps: [
    {
      name: 'hold-bike',
      run: (d) => Object.assign(new HoldBike(), { bike: d.bike }),
      compensate: (d, r) => Object.assign(new FreeBike(), { hold: r['hold-bike'] as string }),
    },
    {
      name: 'charge-card',
      awaitReply: { timeoutMs: DAY }, // the payments service answers on a reply queue
      run: (d, ctx) => Object.assign(new ChargeCard(), { amount: d.amount, key: ctx.key }),
      compensate: (d, r) => Object.assign(new RefundCard(), { payment: r['charge-card'] as string }),
    },
    { name: 'open-lock', run: (d) => Object.assign(new OpenLock(), { bike: d.bike }) },
  ],
});

const app = await testKit.app({ classes: [EntityStoreHost, SagaHost, HoldBikeHandler, FreeBikeHandler, RefundCardHandler, OpenLockHandler], setup: () => void MemoryEntityStore.create().attach() });
const asked: number[] = []; // main.ts: sagas.use({ delayer: delayedDelayer('leyyo.flow.saga', (id, at) => sagas.wake(id, at)) })
sagas.use({ delayer: { schedule: async (_id, at) => void asked.push(Math.round((Date.parse(at) - Date.now()) / DAY)) } });
const shown = (run: { status: string; results: object; error?: object; waitKey?: string } | undefined) => ({ status: run?.status, results: run?.results, ...(run?.error === undefined ? {} : { error: run.error }), ...(run?.waitKey === undefined ? {} : { waitKey: run.waitKey }) });

const run = await rentByCard.start({ bike: 'b-17', amount: 12 }, { id: 'rental-r-51' });
out('waiting for the reply', { ...shown(run), delayerAskedInDays: asked.splice(0), commands: calls.splice(0) });
out('the reply of another job', await sagas.reply({ jobId: 'job-9', result: 'pay-99' }));
out('the reply of its job', await sagas.reply({ jobId: 'job-1', result: 'pay-12' }));
out('paid', { ...shown(await rentByCard.find('rental-r-51')), commands: calls.splice(0) });

await rentByCard.start({ bike: 'b-18', amount: 9 }, { id: 'rental-r-52' });
await sagas.reply({ jobId: 'job-2', error: { name: 'velo.payments.CardDeclinedError', message: 'The card was declined' } });
out('a declined card', { ...shown(await rentByCard.find('rental-r-52')), commands: calls.splice(0) });

const silent = await rentByCard.start({ bike: 'b-19', amount: 7 }, { id: 'rental-r-53' });
const late = await sagas.wake(silent.id, new Date(Date.now() + 2 * DAY).toISOString()); // no reply in a day
out('no reply in a day', { ...shown(late), commands: calls.splice(0) });

const fast = await rentByCard.start({ bike: 'b-20', amount: 5 }, { id: 'rental-r-54' });
out('a reply before the wait', { sagasReplyAnswered: early, ...shown(fast), commands: calls.splice(0) });
const kept = await entityStores.get().collection('saga_runs_replies').find({ isConsistent: true });
out('replies still kept', kept.map((r) => ({ id: r.value['id'], hasKeptAt: typeof r.value['keptAt'] === 'string' }))); // job-9: no run will ever wait for it
const keptIds = async () => (await entityStores.get().collection('saga_runs_replies').find({ isConsistent: true })).map((r) => r.value['id']);
await sagas.recover(new Date(Date.now() + DAY)); // a recovery round of FlowHost, a day later
out('kept a day later', await keptIds());
await sagas.recover(new Date(Date.now() + 8 * DAY)); // past SagaSettings.replyKeepMs, 7 days
out('kept 8 days later', await keptIds());

out(
  'awaitReply on a wait',
  (() => {
    try {
      sagas.define({ fqn: FQN.of('Odd'), steps: [{ name: 'paid', waitFor: { event: 'velo.payments.paid', key: () => 'k' }, awaitReply: {} }] });
      return 'defined';
    } catch (e) {
      return e instanceof DeveloperError ? { code: e.code, message: e.message } : String(e);
    }
  })(),
);
await app.stop();`,
      },
    ],
  },
  {
    id: 'saga-failed',
    nest: 'A failed process is a row someone edits in the database, or a dead-letter message someone replays by hand.',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'A person handles a failed run, and the metrics',
    summary:
      'A run whose compensation kept failing ends `failed` and waits for a person: the payment service was down for an hour, and the refund never went through. Once the service is back, `sagas.retryCompensation(id)` claims the run with its revision, turns it to `compensating` from the step where it stopped (its `attempts` from 0, `compensationError` and `finishedAt` cleared) and drives the compensation to its end, answering the run as it ended: `compensated`, or `failed` again with a new `compensationError`. When the undo was done by hand instead, `sagas.close(id, note?)` marks the run handled: it stays `failed`, with `closedAt` and the `closeNote`, so the failed runs a person still has to look at are those with `status` `failed` and no `closedAt` (both fields filterable). Both refuse a run that is not `failed`, or one already closed, with `SagaRunNotFailedError` (409, FQN `leyyo.flow.saga.SagaRunNotFailedError`, `status` `closed` for a closed one), and an id no run has with `RecordNotFoundError`. Every run that ends is measured through `metricFactory` of `@leyyo/core` (nothing until the application plugs a metrics package in, `@leyyo/app-infra`): `saga_runs_total` (`saga`, `status`) counts the runs by how they ended (`completed`, `compensated`, `failed`, each time a run ends, a run tried again included), and `saga_run_duration_seconds` (`saga`, `status`) measures them from their start. Both live in `sagaMetrics` (public since 2.0.21, type `SagaMetrics`): `sagaMetrics.finished(saga, status, seconds)` is what a driver calls when a run ends, so `@leyyo/flow-saga-temporal` counts its runs in the same two metrics; an application never calls it.',
    examples: [
      {
        id: 'saga-failed',
        title: 'A refund that failed, tried again; another closed by hand',
        intro:
          'The refund fails while the payment service is down; once it is back, the compensation is tried again; another run is closed with a note; the metrics count how the runs ended.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, Field, metricFactory, ServiceUnavailableError, type MetricLabels } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { EntityStoreHost } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { SagaHost, SagaRunNotFailedError, sagas } from '@leyyo/flow-saga';
import { testKit } from '@leyyo/test';

${commandsOf('StartTour')}

const counted = new Map<string, number>(); // main.ts: import '@leyyo/app-infra'
const countOf = (name: string) => ({
  inc: (labels: MetricLabels, value = 1) => void counted.set(name + ' ' + JSON.stringify(labels), (counted.get(name + ' ' + JSON.stringify(labels)) ?? 0) + value),
  dec: () => undefined,
  observe: (labels: MetricLabels) => void counted.set(name + ' ' + JSON.stringify(labels), (counted.get(name + ' ' + JSON.stringify(labels)) ?? 0) + 1),
});
metricFactory.use({ createCounter: (s) => countOf(s.name), createHistogram: (s) => countOf(s.name), createGauge: (s) => countOf(s.name) });
const app = await testKit.app({ classes: CLASSES, setup: () => void MemoryEntityStore.create().attach() });

Object.assign(script, { unlock: 'refuse', refund: 'down' });
const stuck = await startRental.start({ bike: 'b-17', amount: 12 }, { id: 'tour-1' });
out('failed', { status: stuck.status, compensationError: stuck.compensationError, commands: calls.splice(0) });
script.refund = 'ok'; // the payment service is back
const retried = await sagas.retryCompensation('tour-1');
out('the compensation tried again', { status: retried.status, commands: calls.splice(0) });
out('closing it now', await sagas.close('tour-1').catch((e: unknown) => (e instanceof SagaRunNotFailedError ? e.message : String(e))));

script.refund = 'down';
await startRental.start({ bike: 'b-18', amount: 9 }, { id: 'tour-2' });
const open = async () => (await sagas.runs.list({ where: [{ name: 'status', op: 'eq', values: ['failed'] }, { name: 'closedAt', op: 'undefined' }] } as never)).items.map((r) => r['id']);
out('failed runs to look at', await open());
const closed = await sagas.close('tour-2', 'refunded by hand in the payment console');
out('closed', { status: closed.status, closeNote: closed.closeNote, hasClosedAt: closed.closedAt !== undefined, left: await open() });
out('closed twice', await sagas.close('tour-2').catch((e: unknown) => (e instanceof SagaRunNotFailedError ? e.message : String(e))));
out('the metrics', [...counted].filter(([key]) => key.startsWith('saga_')).map(([key, value]) => key + ' ' + String(value)));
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
      'Mistakes in the code fail at once with a developer error, a kebab-case key and a hint, never later in production. A relay sends to a broker or to handlers, one of them. An event topic is the caller’s own, dotted lowercase kebab-case, never starting with `leyyo.` and never ending in `.dlq` (the broker refuses those). A saga needs steps, each with a kebab-case name of its own and a `run` or a `waitFor`, never both (a `waitFor` with an event name, a key function and a `timeoutMs` from 1 when given; an `awaitReply` only beside a `run`, with a `timeoutMs` from 1 when given), and a saga `timeoutMs` is a whole number from 1; its FQN gives its topics, so one that gives no valid topic is refused when it is defined, and so is a second saga of the same FQN.',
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
      'A driver holds its run with a lease (`owner`, `leaseUntil`, renewed before every try, `SagaSettings.leaseMs` 60 s, longer than any step’s `timeoutMs`). The recovery is `FlowHost` of `@leyyo/flow`, shared with the runs of the flow engine: `@leyyo/flow-saga` registers `sagas.recover(now)` with `flowRecoveries` as `leyyo.flow.saga` when it loads, and from the ready stage to the drain `FlowHost` runs every registered recovery once at start and again every `FlowSettings.intervalMs` (10 s, the one interval of every kind of flow run; `SagaSettings.intervalMs` is gone since `@leyyo/flow-saga` 2.0.17). `SagaHost` still joins the lifecycle when the package is imported, but only makes the repositories of the runs and of the kept early replies at bootstrap, so `leyyo run entity.schema` plans their collections; an application lists both hosts; the example below runs one round itself. A round of the sagas lists the `running` and `compensating` runs of the sagas defined in this process whose lease ran out (at most `batchSize`), claims each with a revision update and drives it on from the step it reached. Every write of a run checks its revision, so a driver whose run was taken over stops at its next write and `start` answers the run as it is stored. A run whose saga has other steps now ends `failed` (`leyyo.flow.saga.steps-changed`, logged) and never runs the wrong step. The same round also wakes the `waiting` runs whose wait or deadline passed (`waitUntil`, `deadline`), in case the delayer lost a wake (see waiting for an event), and counts them with the runs it took over; last it drops the early replies of queued commands kept longer than `SagaSettings.replyKeepMs` (see waiting for the reply of a queued command), which it does not count. A process that defines no saga recovers no run, but still drops its kept replies past `replyKeepMs` (2.0.25).',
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
    nest: 'Temporal’s TypeScript SDK beside NestJS: workflows and activities written for Temporal alone, with activities that reach the providers of the application by hand.',
    principles: ['separation-of-concerns'],
    level: 'guru',
    label: 'The same sagas on Temporal',
    summary:
      'Temporal (and Cadence, AWS Step Functions) keeps the state of long processes on a cluster of its own, with its history in Temporal’s UI. When a company runs Temporal already, or a saga waits for days, `@leyyo/flow-saga-temporal` runs the sagas of `sagas.define` there, unchanged: one way to write a saga, two places to keep it. `Saga.spec` (new in `@leyyo/flow-saga` 2.0.19) is the definition as `define` checked it, and the driver plans a run from it. One workflow, `leyyoSaga`, runs every saga from that plan (the step names and kinds, `retry`, `timeoutMs`, the events of the waits; never the functions, which stay in the worker). Two processes take part, often the same one: the one that starts runs calls `temporalSagas.use({ client, taskQueue?, onEnd? })` with a `Client` of `@temporalio/client`, then `start(saga, data, { id })`, `result(id)`, `find(id)` (the query `leyyo.flow.saga.state`: where the run is now, its `waiting` event and key) and `signal(id, event, key, data)`; the one that runs the steps defines the same sagas and command handlers and runs `temporalSagas.worker({ connection, namespace?, taskQueue? })`, a `Worker` of `@temporalio/worker` in the client’s namespace unless `namespace` is given, which it runs (`worker.run()`) and shuts down at the drain (`worker.shutdown()`). A run answers as `TemporalSagaRun`: `id`, `saga`, `status`, `results`, `error?`, `compensationError?`, `waiting?`, `startedAt`, `finishedAt?`, `closedAt?` and `closeNote?` (times in ISO 8601, UTC, all of them Temporal’s: `start` reads the start time of the workflow it started, so its `startedAt` is that of every later answer; before 0.1.5 it was the starting process’s clock). The id of a run is never used twice: `start` sends the workflow with Temporal’s `workflowIdReusePolicy` `REJECT_DUPLICATE` and the saga’s FQN in its memo (`memo.saga`), so a start sent again with the id of a run answers that run as it is (its state from the query while it runs, its result once it ended) and never does its work again, and the id of a run of another saga is the developer error `leyyo.flow.temporal.id-taken` (`id` and `saga` in its params). What maps to what: each `run` step and each `compensate` is an activity that builds the command with the step’s function in the worker and sends it with `commands.send` of `@leyyo/cqrs`, its key `{runId}.{step}` (`.compensate` added) and its `attempt` Temporal’s; an error leaves as an `ApplicationFailure` named by the FQN of its class, non-retryable when it is a refusal (`sagas.isRetryable`, or the step’s `isRetryable`), so Temporal tries again only runtime failures, with the step’s `retry` or `SagaSettings` (`times` + 1 attempts, `delayMs` doubling up to `maxDelayMs`), each try bounded by the step’s `timeoutMs` (one minute when it has none); a try past it is `leyyo.flow.saga.SagaStepTimeoutError`, a runtime failure tried again like the others, as on the entity store. After a failure the completed steps are undone in reverse order, the failed one too when it failed at runtime. A compensation that keeps failing leaves the run `failed` with `compensationError`, and its workflow stays open, waiting for a person, as on the entity store: `temporalSagas.retryCompensation(id)` runs the compensations left again, from the one that failed, and answers the run as it ended (`compensated`, or `failed` again with a new `compensationError`); `temporalSagas.close(id, note?)` marks it handled (`closedAt`, `closeNote`; it stays `failed`) and lets its workflow end. Both are Temporal workflow updates (`leyyo.flow.saga.retry-compensation`, `leyyo.flow.saga.close`) whose validators refuse a run that is not `failed`, or is closed, with `SagaRunNotFailedError` of `@leyyo/flow-saga` (409, `status` `closed` for a closed run), before anything is written to its history; a workflow no longer open is refused the same way, its `status` the run’s when the saga ended it (`completed`, `compensated`, or `closed` once closed) and Temporal’s own in lower case when Temporal ended it (`terminated`, `cancelled`, `timed_out`; before 0.1.5 such a run was called `failed`). `result(id)` is the update `leyyo.flow.saga.ended`: it answers once the run ended (`completed`, `compensated` or `failed`) and its end was handled (`onEnd` done, or given up after its tries), so a caller that reads the result never runs ahead of the end event. A `waitFor` step computes its key in the worker and waits for the signal `leyyo.flow.saga.event` with its event and that key, at most the `timeoutMs` of its `waitFor` (else `SagaWaitTimeoutError`; the step’s own `timeoutMs` bounds its tries, never its wait). The run keeps the signals of the events its waits take in an inbox until a wait takes the one with its event and key, so a payment that arrives before the run reaches its wait is not lost, and one with another key is not taken; an event no wait of the saga takes is dropped as it comes, logged as the info line `an event no wait of the saga takes was dropped` (`id`, `event`) by the worker’s Temporal logger, and the inbox holds at most 100, the oldest dropped with the warning `an event of a saga run was dropped: too many waited`. To signal by event and key without knowing the run, as `sagas.signal` does on the entity store, the process calls `temporalSagas.prepare()` once at start, after `use`: it registers the search attribute `LeyyoSagaWait` (a keyword list) in the client’s namespace when it is missing, and every run started after it keeps its wait there as `{event}|{key}`; then `temporalSagas.signalWaiting(event, key, data?)` lists the running runs with that wait through Temporal’s visibility, signals each and answers how many. Visibility follows a run a moment later (eventually consistent), so a run that reached its wait in the last moments may be missed, and runs started before `prepare` are never found; without `prepare`, `signalWaiting` is the developer error `leyyo.flow.temporal.not-prepared`. A saga’s `timeoutMs` is a cancellation scope around each step (`SagaTimeoutError`, and what was done is undone). The end of a run is an activity: on its first attempt it counts the run with `sagaMetrics` of `@leyyo/flow-saga` (`saga_runs_total` and `saga_run_duration_seconds`, labels `saga` and `status`, the same metrics as the entity store, so one dashboard sees both) and logs a line (`saga completed`, `saga compensated`, or the error `a saga run failed in its compensation`); then, and on each try that follows, it calls `onEnd(topic, run)` with the topic of the end (`{saga}.completed`, `.compensated`, `.failed`, from `saga.topics`). It is tried 5 times (200 ms apart at first, doubling); when it keeps failing, the worker’s Temporal logger writes `the end of a saga run was not handled` and the run ends anyway, so a broker that is down never keeps a run open. A run that ends again after `retryCompensation` is counted and given to `onEnd` again; `close` is neither. A workflow Temporal closed by itself (terminated, cancelled, timed out) is answered by `result` and by a `start` with its id as `failed` with the error `leyyo.flow.temporal.WorkflowClosedError` (409, `id` and Temporal’s `status` in its params): its last state from the query when a worker can still replay it, else what Temporal describes (the saga from the memo, the start and close times); it gets no end event and no metric. Most sagas of a service are a few commands that answer in seconds; the entity store and the outbox it already has cover them, without a cluster next to the service. Either way a step’s command must answer: one handled in the process or over HTTP (`@leyyo/cqrs-http`); a command routed to a queue answers only the id of its job, and a step that needs its result waits for its reply with `awaitReply` (see waiting for the reply of a queued command), on Temporal too: the activity sends the command and the workflow waits, at most the `timeoutMs` of `awaitReply`, for the event `leyyo.cqrs.reply` keyed by the job id, which `temporalSagas.reply(reply)` (`TemporalSagaReply`: `jobId`, `result?`, `error?`, the shape of `SagaReply`) hands on through `signalWaiting`, so it needs `prepare` (else `leyyo.flow.temporal.not-prepared`) and is found only once visibility sees the wait. A reply that comes before that finds no run, which a fast queue makes likely, and nothing is kept on Temporal: `reply` throws `ReplyNotTakenError` (503, FQN `leyyo.flow.temporal.ReplyNotTakenError`, `jobId` in its params; since 0.1.6), a runtime failure, so the handle of `cqrsQueueReplies` fails its try and the reply queue tries the reply again, until the run waits and visibility sees it, or the queue ends the reply as a failed job. It never answers 0. A refusal in the reply ends the step as a refusal (a non-retryable failure named by the error’s FQN), so the steps before are undone; a wait that runs out is `leyyo.flow.saga.SagaWaitTimeoutError`, and the step is undone too, its compensation given the job id.',
    examples: [
      {
        id: 'saga-temporal',
        title: 'The rental saga on a Temporal cluster',
        intro:
          'The definitions are those of the built-in runner; only the start and the worker change. It needs a Temporal server, so the output below is from a run of this code against the local server `my-temporal` on 2026-11-26 (`@leyyo/flow-saga-temporal` 0.1.6 with `@leyyo/flow-saga` 2.0.23), with the ids made short (the real run gave each id a suffix of its own, since an id is never used twice) and `startedAt` and `finishedAt` left out after the first answers. For the step that waits for a reply, the charge is handled in the worker and its answer stands in for the id of a job.',
        kind: 'code',
        source: 'leyyo/flow-mono workspaces/saga-temporal/README.md',
        code: `import { defineNamespace, type DeveloperError } from '@leyyo/core';
import { brokers } from '@leyyo/broker';
import { SagaRunNotFailedError, sagas } from '@leyyo/flow-saga';
import { temporalSagas, type ReplyNotTakenError } from '@leyyo/flow-saga-temporal';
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

const address = config.temporalAddress; // 127.0.0.1:17233 for my-temporal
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

out('start', await temporalSagas.start(startRental, { bike: 'b-17', amount: 12 }, { id: 'rental-r-41' }));
out('result', await temporalSagas.result('rental-r-41'));
out('again', await temporalSagas.start(startRental, { bike: 'b-17', amount: 12 }, { id: 'rental-r-41' })); // answered, never run again
out(
  'other saga',
  await temporalSagas
    .start(payByTransfer, { bike: 'b-17', orderId: 'R-41' }, { id: 'rental-r-41' })
    .catch((e: DeveloperError) => ({ code: e.code, message: e.message })),
);

script.unlock = 'refuse'; // the lock service answers 409
await temporalSagas.start(startRental, { bike: 'b-18', amount: 9 }, { id: 'rental-r-42' });
out('refused', await temporalSagas.result('rental-r-42'));

await temporalSagas.start(payByTransfer, { bike: 'b-19', orderId: 'R-1042' }, { id: 'rental-r-1042' });
out('waiting', await temporalSagas.find('rental-r-1042')); // once it reached the wait
await temporalSagas.signal('rental-r-1042', 'velo.payments.transfer-received', 'R-9999', { amount: 99 }); // another key
out('other key', (await temporalSagas.find('rental-r-1042')).status);
await temporalSagas.signal('rental-r-1042', 'velo.payments.transfer-received', 'R-1042', { amount: 12 }); // run, event, key, data
out('paid', await temporalSagas.result('rental-r-1042'));

await temporalSagas.start(payByTransfer, { bike: 'b-20', orderId: 'R-1043' }, { id: 'rental-r-1043' });
await temporalSagas.signal('rental-r-1043', 'velo.payments.transfer-received', 'R-1043', { amount: 9 }); // before its wait
out('paid early', await temporalSagas.result('rental-r-1043'));

// The unlock refuses and the refund is down: the run fails and its workflow stays open.
script.refund = 'down';
await temporalSagas.start(startRental, { bike: 'b-21', amount: 7 }, { id: 'rental-r-44' });
out('failed', await temporalSagas.result('rental-r-44'));
out('still down', (await temporalSagas.retryCompensation('rental-r-44')).status);
script.refund = 'ok'; // the payment service is back
out('retried', await temporalSagas.retryCompensation('rental-r-44'));
const refused = (e: SagaRunNotFailedError) => e.message;
out('retry again', await temporalSagas.retryCompensation('rental-r-44').catch(refused));
script.refund = 'down';
await temporalSagas.start(startRental, { bike: 'b-22', amount: 8 }, { id: 'rental-r-45' });
await temporalSagas.result('rental-r-45');
out('closed', await temporalSagas.close('rental-r-45', 'refunded by hand')); // done by hand instead
out('close again', await temporalSagas.close('rental-r-45').catch(refused));
script.unlock = 'ok';
script.refund = 'ok';

// Signals by event and key: prepare once at start, after use.
out('unprepared', await temporalSagas.signalWaiting('velo.payments.transfer-received', 'R-1044').catch((e: DeveloperError) => e.code));
await temporalSagas.prepare();
await temporalSagas.start(payByTransfer, { bike: 'b-23', orderId: 'R-1044' }, { id: 'rental-r-1044' });
await temporalSagas.start(payByTransfer, { bike: 'b-24', orderId: 'R-1044' }, { id: 'rental-r-1045' });
// once both reached their wait, and visibility saw it (polled every 100 ms)
out('signalled', await temporalSagas.signalWaiting('velo.payments.transfer-received', 'R-1044', { amount: 30 }));

// The reply of a queued command, as cqrsQueueReplies('payments.replies', (reply) => temporalSagas.reply(reply)) hands it on;
// before visibility saw the wait it throws ReplyNotTakenError, and the reply queue tries it again.
await temporalSagas.start(rentByCard, { bike: 'b-26', amount: 12 }, { id: 'rental-r-51' });
const notTaken = (e: ReplyNotTakenError) => e.message;
out('too early', await temporalSagas.reply({ jobId: 'pay-12', result: 'payment-12' }).catch(notTaken));
out('reply', await temporalSagas.reply({ jobId: 'pay-12', result: 'payment-12' })); // tried again, once visibility saw the wait
out('replied', await temporalSagas.result('rental-r-51'));
await temporalSagas.start(rentByCard, { bike: 'b-28', amount: 9 }, { id: 'rental-r-52' });
await temporalSagas.reply({ jobId: 'pay-9', error: { name: 'velo.payments.CardDeclinedError', message: 'The card was declined' } });
out('declined', await temporalSagas.result('rental-r-52'));
out('nobody waits', await temporalSagas.reply({ jobId: 'pay-999', result: 'payment-999' }).catch(notTaken));

// A workflow Temporal closed by itself (here terminated by hand).
await temporalSagas.start(payByTransfer, { bike: 'b-25', orderId: 'R-1046' }, { id: 'rental-r-1046' });
await new Client({ connection }).workflow.getHandle('rental-r-1046').terminate('by hand');
out('terminated', await temporalSagas.result('rental-r-1046'));
out('retry it', await temporalSagas.retryCompensation('rental-r-1046').catch(refused));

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
    level: 'guru',
    label: 'On Temporal: what differs, and testing',
    summary:
      'The definitions are the same; who keeps the run is not. The state is Temporal’s history, not a record of `leyyo.flow.saga.SagaRun`: there is no `sagas.runs` list of these runs (Temporal’s UI and its visibility list them), no `recover` (Temporal resumes a workflow on another worker when one dies, so neither `FlowHost` nor a delayer of `sagas.use` is needed for them), and no outbox: the end goes to `onEnd`, an activity tried 5 times and then given up with a log line, so publishing there is at least once while the broker answers, never in the transaction of a state, and an end that never got out is found in the worker’s log, not in an outbox. The failed runs a person handles are the same: `retryCompensation(id)` and `close(id, note?)` of `temporalSagas` do what those of `sagas` do, with the same `SagaRunNotFailedError`; on Temporal a failed run is an open workflow until one of them is called, so the runs still to look at are the workflows still running whose state (`find`) is `failed`; a closed one has ended. The metrics are the same `saga_runs_total` and `saga_run_duration_seconds` of `sagaMetrics`, and `TemporalSagaRun` carries `startedAt`, `finishedAt`, `closedAt` and `closeNote` like the record. Signals come two ways: `signal(id, event, key, data)` names its run (an id no run has fails with Temporal’s `WorkflowNotFoundError`), and `signalWaiting(event, key, data)` finds the waiting runs by event and key like `sagas.signal(event, key, data)`, after `prepare()` and only through Temporal’s visibility, which is eventually consistent: a run that reached its wait a moment ago may not be found yet, where the entity store reads its runs at once. The replies of queued commands take the second way: `temporalSagas.reply` finds the run waiting for the job through visibility, so a reply that comes right after the send often finds no run yet: `temporalSagas.reply` then throws `ReplyNotTakenError` and the reply queue tries it again, where `sagas.reply` keeps the early reply in the entity store for the run to take. Either way the run keeps what it is sent until a wait takes the signal with its event and key, so one sent before the run reached its wait is taken there, one with another key stays unused, and one of an event the saga never waits for is dropped. `start` answers a new run as it starts (`running`, no results) and `result(id)` waits for its end; a start with the id of a run answers that run as it is, running or ended, and never starts it again, and the id of another saga’s run is `leyyo.flow.temporal.id-taken`. The saga is read from the memo of the workflow; a run started by 0.1.1 or earlier has none and is answered whatever saga asks. A workflow ended outside the saga (terminated in Temporal’s UI, cancelled, past a workflow timeout) has no counterpart on the entity store: it is answered `failed` with `leyyo.flow.temporal.WorkflowClosedError`, without an end event or a metric. A try past the step’s `timeoutMs` is `leyyo.flow.saga.SagaStepTimeoutError`, as on the entity store. A wait is bounded only by the `timeoutMs` of its `waitFor`, up to 10000 days without one; the step’s own `timeoutMs` never bounds a wait. A worker meets a step it does not define (another version of the saga, a saga not defined in it) with the non-retryable `leyyo.core.DeveloperError`, so every worker on a task queue defines every saga started there. Testing: the steps are plain commands, so their logic is tested on the built-in runner with the memory entity store (the examples above), and the Temporal side against a real server: the package’s own suite runs against `my-temporal` when `FLOW_TEMPORAL_ADDRESS` is set (in the namespace of `FLOW_TEMPORAL_NAMESPACE`, `default` without it) and is skipped without the address, each run on a task queue of its own so leftovers of an earlier run never reach it; it uses no `@temporalio/testing` environment, so a run needs the server, and a test of `signalWaiting` polls until visibility sees the wait.',
    examples: [
      {
        id: 'saga-temporal-test',
        title: 'A test of the sagas on Temporal',
        intro:
          'As the package’s own suite does it: skipped without the server, a task queue per run, the worker shut down at the end.',
        kind: 'code',
        source: 'leyyo/flow-mono workspaces/saga-temporal/test/temporal.test.ts',
        code: `import { afterAll, beforeAll, describe, test } from 'vitest';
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
        result: `FLOW_TEMPORAL_ADDRESS=127.0.0.1:17233 npx vitest run   the suite runs against my-temporal (namespace default)
npx vitest run                                         the suite is skipped`,
      },
    ],
  },
  {
    id: 'packages',
    nest: '`@nestjs/cqrs` for commands, events and sagas; the outbox and the state of a process are not part of it.',
    level: 'guru',
    label: 'The packages',
    summary:
      '`@leyyo/entity` holds the outbox: `OutboxRelay`, `OutboxSettings`, `entityLoops`, the event types (`OutboxEvent`, `RecordOutboxEvent`, `EntityEventData`), on every entity store with transactions (the document stores, SQL, the memory store of its tests). `@leyyo/flow-saga` holds `sagas.define`, the driver, the run entity `leyyo.flow.saga.SagaRun`, `SagaSettings` and `SagaHost` (the repository of the runs at bootstrap); it needs `@leyyo/cqrs` for the commands, `@leyyo/entity` for the runs, `@leyyo/flow` for the recovery (`FlowHost`, `flowRecoveries`, `FlowSettings`) and `@leyyo/util-retry` for the waits between tries (all peers). It lives in leyyo/flow-mono next to the state machines of `@leyyo/flow-fsm`; it was `@leyyo/saga` until 2026-11-25, with the same API and its FQNs, developer error keys and text keys under `leyyo.saga.` instead of `leyyo.flow.saga.`. The flow engine of `@leyyo/flow-engine` lives there too: the sagas share `@leyyo/flow` with it, one recovery host for both kinds of run and one delayer contract for their waits and deadlines (`sagas.use({ delayer })`, `delayedDelayer` of `@leyyo/flow-entity` in production); each keeps its own run record and model. `sagas.configure({ store, collection, outboxCollection })` before the start moves the runs to another store or collection (`main`, `saga_runs`, `outbox` by default). `@leyyo/flow-saga-temporal` (0.1.6, since 2026-11-26; skip 0.1.3, which does not load from its build) runs the same sagas on Temporal; it needs `@leyyo/core`, `@leyyo/cqrs`, `@leyyo/flow-saga` 2.0.22 or later (the first that types `awaitReply`; the peer range says so since 0.1.6, 0.1.5 declared 2.0.21, the first with `sagaMetrics` public, and 0.1.4 2.0.19) and `@temporalio/activity`, `client`, `common`, `proto`, `worker` and `workflow` 1.27 or later, all peers (see the same sagas on Temporal).',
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
    does: 'the entity of the runs, FQN `leyyo.flow.saga.SagaRun`, collection `saga_runs` of the store `main` by default',
  },
  {
    name: 'SagaEarlyReply',
    does: 'the entity of a reply that came before its run waited for it, FQN `leyyo.flow.saga.SagaEarlyReply` (`id` the job id, `reply`), in the collection `{collection}_replies` (`saga_runs_replies` by default) of the runs’ store; kept by `sagas.reply` with `keptAt` (ISO 8601, filterable), dropped once the run that saved its wait wrote it as its step’s result, or by the recovery after `SagaSettings.replyKeepMs`. Since 2.0.23; `keptAt` and the expiry since 2.0.24',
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
    does: '`{ store?, collection?, outboxCollection? }` of `sagas.configure`: `main`, `saga_runs`, `outbox` by default',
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
    does: '`finished(saga, status, seconds)`: counts a run that ended in `saga_runs_total` and measures it in `saga_run_duration_seconds` (labels `saga`, `status`), made through `metricFactory` of `@leyyo/core` at the first use; for drivers (the entity store, `@leyyo/flow-saga-temporal`), never called by the application. `$testReset()` for tests (also run by `testResets`). Public since 2.0.21; its type is `SagaMetrics`',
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
    value: '`127.0.0.1:17233`',
    does: 'the address of the local server `my-temporal`, read only by the package’s tests (skipped without it); the package reads no environment, the application passes its client and connection',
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
