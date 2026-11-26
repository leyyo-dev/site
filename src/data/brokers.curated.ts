/**
 * The message broker page (`/brokers/`), in four parts: a broker, a message and its
 * headers, listeners and producers, groups; retries and dead letters, replaying them, a handler
 * that takes too long, data versions, topic names and policies, the errors and an optional broker,
 * the drivers, hooks over a broker, health and metrics; a driver of your own. The examples run on
 * `BrokerMemory` of `@leyyo/broker/testing` (nothing to install). Each example's code is shown as
 * it is written here and run as it is by `npm run examples:generate brokers`
 * (`commands/examples.cjs`); its outputs go into `brokers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const BROKERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A broker, a topic and a message',
    summary:
      'A broker carries what happened from the service that knows it to every service that cares: `orders.order-created` is published once, and billing, mail and the warehouse each handle it in their own time. A broker is set up once in `main.ts` with its driver, `BrokerKafka.configure(BROKER_KAFKA_CONFIG).attach()`; `BrokerHost` opens it at the start and closes it at the end. `publish(topic, { key, data, dataVersion })` sends a message; `subscribe({ topics, purpose, handler })` reads it in the group `<service>.<purpose>`. Topics are `<domain>.<event-name>` in kebab-case, never with a version, and are made when first used. The broker writes the headers itself: `data-version` and `content-type` on every message, and the `correlation-id` of the call that publishes (a request, another message), so the handler runs in a context with the same id and the logs of both services share it; the example publishes from no call, so it has none.',
    examples: [
      {
        id: 'brokers-connect',
        title: 'A rental is created, billing hears it',
        intro:
          'The memory broker here; the same code runs on Kafka, RabbitMQ, NATS and the clouds.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => {
    BrokerMemory.configure({}).attach(); // main.ts: BrokerKafka.configure(BROKER_KAFKA_CONFIG).attach()
  },
});
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const bus = brokers.get();
const heard: unknown[] = [];
const subscription = await bus.subscribe({
  topics: 'rentals.rental-created',
  purpose: 'billing', // group: <service>.billing
  handler: async (m) => void heard.push({ topic: m.topic, key: m.key, data: m.data, dataVersion: m.dataVersion, headers: Object.keys(m.headers).sort() }),
});
await bus.publish('rentals.rental-created', { key: 'r-1001', data: { bikeId: 'b-17', hours: 3 }, dataVersion: 2 });
await until(() => heard.length === 1);
out('the group', subscription.group);
out('billing heard', heard);
await app.stop();`,
      },
    ],
    nest: '`@nestjs/microservices` with a transport per broker (`Transport.KAFKA`, `Transport.RMQ`), `@EventPattern` handlers; retries, dead letters, versions and the correlation id are written by hand.',
  },
  {
    id: 'listeners',
    principles: ['inversion-of-control'],
    level: 'beginner',
    label: 'Listeners and producers',
    summary:
      "The event side of controllers and remotes. A `@Listener` class handles topics with its `@OnEvent` methods, which run through the handler pipeline of the core like a route: middleware, `@Input` that checks the data, duration limits; data that does not pass goes to the dead letters without retries. A `@Producer` class publishes with its `@Publish` methods, which check their data before anything is sent, against `@Input` or, without it, against the method’s input recorded in `types.json` by `leyyo gen` (an interface, named on `@Input` by its FQN when it is written: `@Input('velo.rentals.BikeRented')`), as a listener checks what it receives: data that does not fit is a `ValidationError` to the caller, and nothing is sent, so a malformed event never leaves the service. Both are injectable; the listeners subscribe at bootstrap, after the brokers open, and stop at shutdown, and the message itself is in the handler context (`ctx.get(EVENT_MESSAGE)`).",
    examples: [
      {
        id: 'brokers-listeners',
        title: 'A producer of rentals and a listener of billing',
        intro: 'The second rental has no bike: the producer refuses it, and nothing is sent.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output, type HandlerContext } from '@leyyo/core';
import { BrokerHost, EVENT_MESSAGE, Listener, OnEvent, Producer, Publish, published, type ProduceOptions } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { MinLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test';

class RentalCreatedDto {
  @Field('string') @MinLength(1) bikeId!: string;
  @Field('leyyo.core.Integer') hours!: number;
}

const invoices: unknown[] = [];

@Listener({ purpose: 'billing' })
class BillingListener {
  @OnEvent('rentals.rental-created')
  @Input(RentalCreatedDto)
  @Output('undefined')
  async created(data: RentalCreatedDto, ctx: HandlerContext): Promise<void> {
    invoices.push({ key: ctx.get(EVENT_MESSAGE).key, bikeId: data.bikeId, eur: data.hours * 9 });
  }
}

@Producer()
class RentalProducer {
  @Publish('rentals.rental-created', { dataVersion: 1 })
  @Input(RentalCreatedDto)
  created(data: RentalCreatedDto, options?: ProduceOptions): Promise<void> {
    return published(data, options); // replaced by @Producer
  }
}

const app = await testKit.app({ classes: [BrokerHost, BillingListener, RentalProducer], setup: () => void BrokerMemory.configure({}).attach() });
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const producer = app.get(RentalProducer);
await producer.created({ bikeId: 'b-17', hours: 3 }, { key: 'r-1001' });
try {
  await producer.created({ bikeId: '', hours: 2 } as RentalCreatedDto, { key: 'r-1002' });
} catch (e) {
  out('the producer refused', (e as Error).name);
}
await until(() => invoices.length === 1);
await new Promise((r) => setTimeout(r, 50));
out('invoices', invoices);
await app.stop();`,
      },
    ],
    nest: '`@EventPattern` on a controller method and `ClientProxy.emit(...)`; the data is checked by a `ValidationPipe` if one is bound, and a producer sends whatever it is given.',
  },
  {
    id: 'groups',
    level: 'beginner',
    label: 'Groups: who gets a message',
    summary:
      'A subscription reads in a group, `<service>.<purpose>`: the pods of one service share it, so each message is handled once by one of them, while another purpose (or another service) is another group and gets every message too. So billing and mail both hear every rental, and ten pods of billing share the work. `isBroadcast: true` gives every instance its own group (`<service>.<purpose>.<instance>`, from the pod’s `HOSTNAME`), for work every pod must do, such as clearing a cache. `fromBeginning` reads a new group from the oldest message the broker keeps.',
    examples: [
      {
        id: 'brokers-groups',
        title: 'Billing and mail each get every rental',
        intro: 'Two purposes, two groups; three messages.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BrokerHost], setup: () => void BrokerMemory.configure({}).attach() });
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const bus = brokers.get();
const got: Record<string, string[]> = { billing: [], mail: [] };
const billing = await bus.subscribe({ topics: 'rentals.rental-created', purpose: 'billing', handler: async (m) => void got.billing.push(m.key ?? '') });
const mail = await bus.subscribe({ topics: 'rentals.rental-created', purpose: 'mail', handler: async (m) => void got.mail.push(m.key ?? '') });
for (const key of ['r-1', 'r-2', 'r-3']) await bus.publish('rentals.rental-created', { key, data: { key } });
await until(() => got.billing.length === 3 && got.mail.length === 3);
out('groups', [billing.group, mail.group]);
out('each heard', got);
await app.stop();`,
      },
    ],
    nest: 'A consumer group of each transport, set by hand in its options; broadcast written per broker.',
  },
  {
    id: 'retries',
    principles: ['retry-backoff', 'graceful-degradation'],
    level: 'expert',
    label: 'Retries and dead letters',
    summary:
      'A handler that fails is tried again (`retries`, 3 by default), with a wait that doubles from `retryDelayMs` (1 s) up to `retryMaxDelayMs` (30 s), spread by ±20 %, and then moved to `<topic>.dlq` with `dlq-error` (the FQN of the error’s class), `dlq-attempts` and `dlq-topic` headers, so one bad message never blocks the ones behind it and is never lost. A dead letter keeps no credentials: the headers the logger masks (`authorization`, `cookie`, `x-api-key`, ...) are dropped. Data that fails its `@Input` goes to the dead letters at once, since a retry cannot fix it. The dead-letter step runs in the event context of the message’s last try, like the tries themselves: its log lines and the send to `.dlq` carry kind `event`, the message’s correlation id and the `messaging.*` attributes (topic, group, attempt), never the context of the code that delivered it (a memory driver delivers in the publisher’s). A stop (of the subscription, a pause, a close) ends a wait at once and aborts the running try’s signal with `BrokerUnavailableError`: the message comes again, never retried or sent to the dead letters.',
    examples: [
      {
        id: 'brokers-retries',
        title: 'A flaky handler, and one that always fails',
        intro:
          'Two retries and waits of 5 ms here; the dead letter is read from the memory broker.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => void BrokerMemory.configure({ retries: 2, retryDelayMs: 5, retryMaxDelayMs: 20 }).attach(), // BROKER_KAFKA_RETRIES, ...
});
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const bus = brokers.get() as BrokerMemory;
const tries: Record<string, number> = {};
await bus.subscribe({
  topics: 'payments.payment-captured',
  purpose: 'ledger',
  handler: async (m) => {
    const key = m.key ?? '';
    tries[key] = (tries[key] ?? 0) + 1;
    if (key === 'p-1' && tries[key] < 2) throw new Error('ledger is busy'); // works on the second try
    if (key === 'p-2') throw new Error('account a-9 is closed'); // never works
  },
});
await bus.publish('payments.payment-captured', { key: 'p-1', data: { eur: 27 } });
await bus.publish('payments.payment-captured', { key: 'p-2', data: { eur: 14 }, headers: { authorization: 'Bearer abc', 'shop-id': 'kadikoy' } });
await until(() => (bus.native.get('payments.payment-captured.dlq') ?? []).length === 1);
out('tries', tries);
const [dead] = bus.native.get('payments.payment-captured.dlq') ?? [];
out('the dead letter', { key: dead?.key, headers: Object.fromEntries(Object.entries(dead?.headers ?? {}).filter(([k]) => k.startsWith('dlq-') || k === 'authorization' || k === 'shop-id')) });
await app.stop();`,
      },
    ],
    nest: 'Retries and dead letters are the transport’s (RabbitMQ’s dead-letter exchange) or written by hand (Kafka); a token travels into the dead letters with the message.',
  },
  {
    id: 'replay',
    level: 'expert',
    label: 'Replaying the dead letters',
    summary:
      'Once the cause is fixed (the account opened, the bug deployed), `broker.replay(topic, { limit, idleMs })` moves the dead letters of `<topic>.dlq` back to `<topic>`, key, data and headers without the `dlq-*` ones, so its consumers try them again; it ends after `limit` messages or when none came for `idleMs` (5000), and answers how many it moved. Each message is sent before it leaves the dead letters: a stop between the two sends it twice, never loses it, so the handlers are idempotent. It runs as a task of the application, `broker.replay`, which `@leyyo/broker` defines when it loads (`brokerReplayTask`): `leyyo run broker.replay payments.payment-captured --limit 100` takes one or more topics (never their `.dlq`), `--broker <name>` (`main` by default), `--limit <n>` and `--idle-ms <ms>`, prints how many dead letters went back to each topic, and refuses anything else as a developer error (`leyyo.broker.replay.invalid-argument`) before it moves a message.',
    examples: [
      {
        id: 'brokers-replay',
        title: 'The account opened: replay the dead letter',
        intro:
          'The handler fails while `isOpen` is false; after the fix the replay brings the message back.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BrokerHost], setup: () => void BrokerMemory.configure({ retries: 1, retryDelayMs: 5 }).attach() });
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const bus = brokers.get() as BrokerMemory;
let isOpen = false;
const booked: string[] = [];
await bus.subscribe({
  topics: 'payments.payment-captured',
  purpose: 'ledger',
  handler: async (m) => {
    if (!isOpen) throw new Error('account a-9 is closed');
    booked.push(m.key ?? '');
  },
});
await bus.publish('payments.payment-captured', { key: 'p-2', data: { eur: 14 } });
await until(() => (bus.native.get('payments.payment-captured.dlq') ?? []).length === 1);
out('booked before the fix', booked);
isOpen = true; // the cause is fixed
out('replay', await bus.replay('payments.payment-captured', { idleMs: 100 })); // leyyo run broker.replay payments.payment-captured
await until(() => booked.length === 1);
out('booked after the replay', booked);
await app.stop();`,
      },
    ],
    nest: 'A script that reads the dead-letter queue and publishes again, written for each broker.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'expert',
    label: 'A handler that takes too long',
    summary:
      'One try of a handler takes at most `handlerTimeoutMs` (60 s). When it passes, the try’s `message.signal` is aborted with `HandlerTimeoutError`, and the broker waits up to `handlerGraceMs` (5 % of the timeout, at least a second) for the handler to end: one that ends failed with the timeout and is tried again like any failure; one that does not is logged and left to the broker’s own redelivery, so two tries of one message never run side by side in a process. A promise cannot be cancelled, so a handler honours its signal: it passes it to `fetch` and to the drivers it calls, and checks it between steps. `callTimeoutMs` (2 minutes) bounds every call of the broker itself (a connect, a publish with the creation of its topic).',
    examples: [
      {
        id: 'brokers-timeouts',
        title: 'A slow first try, aborted by its signal',
        intro:
          '`handlerTimeoutMs` is 50 here; the first try waits on its signal, the second is quick.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => void BrokerMemory.configure({ handlerTimeoutMs: 50, handlerGraceMs: 0, retries: 2, retryDelayMs: 5 }).attach(),
});
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const tries: string[] = [];
await brokers.get().subscribe({
  topics: 'bikes.battery-low',
  purpose: 'dispatch',
  handler: async (m) => {
    if (tries.length === 0) {
      tries.push('slow');
      await new Promise((resolve, reject) => m.signal.addEventListener('abort', () => reject(m.signal.reason), { once: true })); // honours its signal
    }
    tries.push('quick');
  },
});
await brokers.get().publish('bikes.battery-low', { key: 'b-17', data: { level: 9 } });
await until(() => tries.includes('quick'));
out('tries', tries);
await app.stop();`,
      },
    ],
    nest: 'No limit on a handler: a stuck one holds its partition, and nothing tells it to stop.',
  },
  {
    id: 'lease',
    principles: ['timeouts'],
    level: 'expert',
    label: 'Leases and fencing: a message another consumer took',
    summary:
      'On a queue-like broker a consumer holds a message under a lease while its handler runs, and the broker gives the message to another consumer once the lease runs out: the visibility of an SQS message, the ack wait of NATS JetStream, the channel a RabbitMQ message came on (it can be acknowledged only there). Retries in the process may outlast the lease, so the drivers keep it: SQS extends the visibility every third of it, NATS sends progress signals every half of `ackWaitMs`. When that fails (the network drops the extension, the connection or the channel closes), the message is the other consumer’s now, and a handler that goes on would run it a second time beside it, its late writes landing over the newer ones. Fencing stops it: the driver aborts the lease of the message (`leaseLost` of the `WireMessage` it hands the base), and the base aborts the handler’s `signal` with the reason (`BrokerUnavailableError`, `op`: `keep-hidden`, `working`, `channel`, or `lease`), stops waiting for it like at its timeout, and fails the message back without another try and without a dead letter, both of which belong to the consumer that has it now; a lease lost before a try starts means no try at all. Each case is a warning in the log. Kafka, Pub/Sub and Service Bus keep the lease in their library (the partitions of a group member, an ack deadline extended past every try, a lock renewed for at least 30 minutes), so their drivers cannot tell a lost lease and leave `leaseLost` out. Fencing ends what the process controls: a write a handler already sent, or one that ignores its signal, still lands, so a handler passes `signal` on and stays idempotent.',
    examples: [
      {
        id: 'brokers-lease',
        title: 'A message whose lease was lost',
        intro:
          'A memory broker whose first delivery of a message loses its lease after 50 ms stands for a driver whose extension failed; the retries would allow three more tries.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, BrokerSetup, BrokerUnavailableError, brokers, type BrokerSettings, type WireConsumer, type WireConsumerOptions } from '@leyyo/broker';
import { BrokerMemory, type BrokerMemoryOptions } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

class LeaseLosingBroker extends BrokerMemory {
  private readonly delivered = new Set<string>();
  constructor(name: string, settings: BrokerSettings<BrokerMemoryOptions, BrokerMemoryOptions>) {
    super(name, settings);
  }
  protected override consume(options: WireConsumerOptions): Promise<WireConsumer> {
    return super.consume({
      ...options,
      onMessage: (topic, wire) => {
        const id = wire.messageId ?? '';
        if (this.delivered.has(id)) return options.onMessage(topic, wire);
        this.delivered.add(id);
        const lease = new AbortController(); // what a failed SQS extension aborts
        setTimeout(() => lease.abort(new BrokerUnavailableError({ broker: 'main', op: 'keep-hidden' })), 50);
        return options.onMessage(topic, { ...wire, leaseLost: lease.signal });
      },
    });
  }
}

const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => void new BrokerSetup<LeaseLosingBroker, BrokerMemoryOptions>(undefined, (settings, n) => new LeaseLosingBroker(n, settings), undefined).configure({ retries: 3, retryDelayMs: 5 }).attach(),
});
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const bus = brokers.get() as BrokerMemory;
const seen: unknown[] = [];
await bus.subscribe({
  topics: 'rentals.rental-ended',
  purpose: 'invoices',
  handler: async (m) => {
    if (seen.length === 0) {
      // a slow invoice that listens to its signal
      await new Promise((resolve, reject) =>
        m.signal.addEventListener('abort', () => {
          const reason = m.signal.reason as Error & { params: Record<string, unknown> };
          seen.push({ key: m.key, stopped: reason.name, op: reason.params['op'] });
          reject(reason);
        }, { once: true }),
      );
    }
    seen.push({ key: m.key, done: true });
  },
});
await bus.publish('rentals.rental-ended', { key: 'r-1', data: {} });
await until(() => seen.length === 1);
// the broker gives r-1 again with the next delivery: here, the one of the next message
await bus.publish('rentals.rental-ended', { key: 'r-2', data: {} });
await until(() => seen.length === 3);
out('what the handler saw', seen);
out('dead letters', (bus.native.get('rentals.rental-ended.dlq') ?? []).length);
await app.stop();`,
      },
    ],
    nest: 'The visibility, ack wait or lock of each transport is extended by hand, if at all; the handler is not told when an extension fails and goes on beside the consumer that got the message.',
  },
  {
    id: 'versions',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Topic names, data versions and the headers the broker writes',
    summary:
      'A topic never carries a version: a breaking change of the data raises `dataVersion`, which travels in the `data-version` header on the same topic, and a handler dispatches on it, supporting the old and the new while producers move. A received message without the header is version 1; one whose version is no positive integer, or whose data is no JSON, goes to the dead letters at once, without a try (`BrokerDataVersionInvalidError` for the version), since trying again does not help and dropping it would lose it. The mistakes are developer errors before anything is sent: a topic that is not `<domain>.<event-name>` in kebab-case, a publish to `.dlq` (only the broker writes there), a data version that is no positive integer, a header the broker writes itself. Those are `RESERVED_HEADERS`: `correlation-id`, `data-version` and `content-type` on every message, `message-key` (`BROKER_KEY_HEADER`), where the drivers of a broker without a key of its own carry the key (RabbitMQ, NATS, SNS and SQS, Service Bus, the attributes of Pub/Sub), and `dlq-error`, `dlq-attempts`, `dlq-topic`, which a dead letter carries on `<topic>.dlq` (`BROKER_DLQ_SUFFIX`). A `baggage` header of the caller is not refused: its entries are kept, and the context fields marked `propagate` follow them.',
    examples: [
      {
        id: 'brokers-versions',
        title: 'Two versions on one topic, and the mistakes',
        intro: 'Version 2 splits `hours` into `minutes`; the handler reads both.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BrokerHost], setup: () => void BrokerMemory.configure({}).attach() });
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const bus = brokers.get();
const minutes: number[] = [];
await bus.subscribe({
  topics: 'rentals.rental-created',
  purpose: 'billing',
  handler: async (m) => {
    const data = m.data as { hours?: number; minutes?: number };
    minutes.push(m.dataVersion >= 2 ? (data.minutes ?? 0) : (data.hours ?? 0) * 60);
  },
});
await bus.publish('rentals.rental-created', { key: 'r-1', data: { hours: 2 } }); // version 1
await bus.publish('rentals.rental-created', { key: 'r-2', data: { minutes: 45 }, dataVersion: 2 });
await until(() => minutes.length === 2);
out('minutes, from both versions', minutes);

const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    out(what, { error: (e as Error).name, message: (e as Error).message });
  }
};
await failure('a topic in camel case', () => bus.publish('rentals.rentalCreated', { data: {} }));
await failure('a publish to the dead letters', () => bus.publish('rentals.rental-created.dlq', { data: {} }));
await failure('a data version of 0', () => bus.publish('rentals.rental-created', { data: {}, dataVersion: 0 }));
await failure('a header the broker writes', () => bus.publish('rentals.rental-created', { data: {}, headers: { 'correlation-id': 'mine' } }));
await app.stop();`,
      },
    ],
    nest: 'Versions in the topic name (`orders.created.v2`) or in the payload, by convention; nothing checks a topic name.',
  },
  {
    id: 'policies',
    principles: ['least-privilege', 'single-source'],
    level: 'expert',
    label: 'Topic policies: who may read and write',
    summary:
      'A topic may be given by its policy wherever it is given by its name: a `MessagingPolicy` of `@leyyo/core`, kept by the owning service in its types package, with its `owner`, the services that may read it (`access.readers`) and its category. A consumer outside the policy, or a declared producer outside it, is a developer error at the start (`leyyo.core.messaging.not-allowed`); a message published outside it still goes, with a warning. The endpoints a service declares and observes carry the policy, so a registry of the platform sees who reads and writes what.',
    examples: [
      {
        id: 'brokers-policies',
        title: 'A topic billing may read, and a service that may not',
        intro: 'The policy as the order service keeps it in its types package.',
        kind: 'code',
        code: `import type { MessagingPolicy } from '@leyyo/core';

export const RentalCreated = {
  target: 'rentals.rental-created',
  owner: 'rental-service',
  access: { readers: ['billing-service', 'mail-service'] },
  category: 'rental',
} as const satisfies MessagingPolicy;

// in billing-service: allowed
@Listener({ purpose: 'invoices' })
class BillingListener {
  @OnEvent(RentalCreated)
  @Input(RentalCreatedDto)
  async created(data: RentalCreatedDto): Promise<void> { /* ... */ }
}

// in marketing-service: leyyo.core.messaging.not-allowed at the start
@OnEvent(RentalCreated)`,
      },
    ],
    nest: 'Access is the broker’s ACLs, if set; nothing in the code says which service may read a topic.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a broker, and one it can run without',
    summary:
      'Every driver maps its library’s errors to the same classes: a server that cannot be reached or a broken connection is `BrokerUnavailableError` (503) and marks the broker down; a throttled call or a limit `BrokerQuotaError` (429); a call past `callTimeoutMs` `BrokerTimeoutError` (504); a message too large `BrokerMessageTooLargeError` (413); refused credentials `BrokerAuthenticationError`. `.optional()` lets the service start without the broker: its publishes fail at once until it is back, and its listeners subscribe when it is.',
    examples: [
      {
        id: 'brokers-errors',
        title: 'A broker that went away',
        intro: 'The connection is closed by hand to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BrokerHost], setup: () => void BrokerMemory.configure({}).attach() });
const bus = brokers.get();
await bus.close();
try {
  await bus.publish('rentals.rental-created', { key: 'r-1', data: {} });
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('a publish on a lost connection', { error: error.name, status: error.params['$status'], message: error.message });
}
await app.stop();`,
      },
      {
        id: 'brokers-optional',
        title: 'A broker the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { BROKER_KAFKA_CONFIG, BrokerKafka } from '@leyyo/broker-kafka';

BrokerKafka.named('audit').configure(BROKER_KAFKA_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its publishes fail at once with
// BrokerUnavailableError until it is back; its listeners subscribe once it is back`,
      },
    ],
    nest: 'Each client throws its own errors (`KafkaJSConnectionError`, an AMQP channel error), mapped by hand.',
  },
  {
    id: 'drivers',
    principles: ['12f-3'],
    level: 'expert',
    label: 'The drivers',
    summary:
      'Kafka (and Redpanda) through the official Confluent client, RabbitMQ through rabbitmq-client, NATS JetStream through nats.js, AWS SNS and SQS, Google Cloud Pub/Sub, Azure Service Bus. Every driver takes the same options under its prefix (`retries`, `retryDelayMs`, `retryMaxDelayMs`, `handlerTimeoutMs`, `handlerGraceMs`, `callTimeoutMs`, `maxTopics`, `isBaggageTrusted`), a broker named other than `main` reads `BROKER_{DRIVER}_{NAME}_*`, and `.native(...)` takes the library’s own options (TLS, SASL). The cloud drivers take their credentials from `@leyyo/cloud-aws`, `-gcp` and `-azure`, under their own prefix, and the platform’s own identity without them. `isBaggageTrusted` lets a listener take the context fields marked `propagate` from the W3C `baggage` header, only on a broker where every publisher is a service of the platform. Each driver has a setup class of its own (`BrokerKafkaSetup`, `BrokerRabbitmqSetup`, `BrokerNatsSetup`, `BrokerAwsSetup`, `BrokerGcpSetup`, `BrokerAzureSetup`), whose `.native(...)` takes the library’s options, and the values of the config win over them: the `brokers`, `clientId` and `ssl` of Kafka, the `url` of RabbitMQ, the servers and credentials of NATS, the `region` and `endpoint` of SNS and SQS (one options object for each client), the `projectId` and the emulator of Pub/Sub; Service Bus takes the options of its message client (retries, the WebSocket transport). Kafka and NATS add what only they know about a received message to its context, beside `messaging`: `kafkaCall.partition` and `kafkaCall.offset` (the offset as text, since it is a 64-bit number), `natsCall.stream` and `natsCall.sequence`, for a log line or an idempotency key.',
    examples: [
      {
        id: 'brokers-drivers',
        title: 'The setup line, per broker',
        intro: 'In `main.ts`; the listeners and producers do not change.',
        kind: 'code',
        code: `import { BROKER_KAFKA_CONFIG, BrokerKafka } from '@leyyo/broker-kafka';
import { BROKER_RABBITMQ_CONFIG, BrokerRabbitmq } from '@leyyo/broker-rabbitmq';
import { BROKER_AWS_CONFIG, BrokerAws } from '@leyyo/broker-aws';
import { BROKER_GCP_CONFIG, BrokerGcp } from '@leyyo/broker-gcp';
import { BROKER_NATS_CONFIG, BrokerNats } from '@leyyo/broker-nats';
import { BROKER_AZURE_CONFIG, BrokerAzure } from '@leyyo/broker-azure';

BrokerKafka.configure(BROKER_KAFKA_CONFIG).native({ sasl }).attach(); // BROKER_KAFKA_BROKERS, _RETRIES, ...
BrokerRabbitmq.named('jobs').configure(BROKER_RABBITMQ_CONFIG).attach(); // BROKER_RABBITMQ_JOBS_URL
BrokerNats.named('fleet').configure(BROKER_NATS_CONFIG).attach(); // JetStream; BROKER_NATS_FLEET_SERVERS, _ACK_WAIT_MS
BrokerAws.named('events').configure(BROKER_AWS_CONFIG).attach(); // SNS and SQS; BROKER_AWS_EVENTS_REGION, the pod's role
BrokerGcp.named('analytics').configure(BROKER_GCP_CONFIG).attach(); // Pub/Sub; ADC or BROKER_GCP_ANALYTICS_CREDENTIALS_JSON
BrokerAzure.named('billing').configure(BROKER_AZURE_CONFIG).attach(); // Service Bus; BROKER_AZURE_BILLING_NAMESPACE and Entra ID, or _CONNECTION_STRING

@Producer({ broker: 'events' }) // a producer of another broker than main
class FleetProducer { /* ... */ }

// in a listener of the Kafka broker: where the message came from
import { kafkaCall } from '@leyyo/broker-kafka';
log.info('invoice built', { partition: kafkaCall.partition, offset: kafkaCall.offset });`,
      },
    ],
    nest: 'One transport per broker, its options written by hand; the cloud brokers through custom transports.',
  },
  {
    id: 'hooks',
    level: 'expert',
    label: 'Hooks and requests over a broker',
    summary:
      '`brokerHookTransport(broker)` is the broker transport of every Leyyo hook: the events of the data sources, the hub and the schedulers travel on topics of their own, `leyyo.{channel}`, keyed so the events of one source keep their order. `consume(channel, handler, { mode })` reads them in a shared group (one pod takes each: a trigger) or a broadcast one (every pod: a pause, a cache clear). `request` sends a question with a new `request-id` header (`HOOK_REQUEST_ID_HEADER`) and a `reply-to` header (`HOOK_REPLY_TO_HEADER`) that names its answer’s topic, and waits for the answer on `leyyo.{channel}.reply`, matched by that id, which `brokerHookReplier(broker).answer(channel, handler)` gives on the other side; an error comes back as its own class. The `leyyo.` topics are Leyyo’s own: `publish` and `subscribe` refuse them, and only the platform’s services may read and write them.',
    examples: [
      {
        id: 'brokers-hooks',
        title: 'A question and its answer over the broker',
        intro: 'A scheduler service answers which jobs it has; another asks.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokerHookReplier, brokerHookTransport, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BrokerHost], setup: () => void BrokerMemory.configure({}).attach() });
const bus = brokers.get();
const stop = await brokerHookReplier(bus).answer('scheduler.jobs', async (query) => {
  const { shop } = query as { shop: string };
  return [{ job: 'nightly-invoices', shop }, { job: 'battery-report', shop }];
});
const transport = brokerHookTransport(bus, { timeoutMs: 2000 });
out('the answer', await transport.request?.('scheduler.jobs', { shop: 'kadikoy' }));
try {
  await bus.publish('leyyo.scheduler.jobs', { data: {} });
} catch (e) {
  out('a leyyo topic from code', { error: (e as Error).name, message: (e as Error).message });
}
await stop();
await app.stop();`,
      },
    ],
    nest: 'Request and reply of `ClientProxy.send(...)` with a reply queue per transport.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics, endpoints and pausing readers',
    summary:
      '`BrokerHost` gives every broker a non-critical health check, `broker-<name>`, which asks the server one cheap question (the topics of Kafka, a PING of NATS, one page of SNS topics) within `callTimeoutMs`. `brokerMetrics` counts `broker_messages_published_total`, `broker_messages_consumed_total` (`result`, a `ConsumeResult`: `ok` at the first try, `retried` after retries, `dead-letter`, `dropped` for a dead letter whose handler failed every try, read from a `.dlq` topic, which has no dead letters of its own and is logged as an error; `ConsumeResultItems` lists them for a dashboard) and `broker_message_duration_seconds`, retries included. A broker reports its endpoints through the hooks: the consumers it declares at `subscribe`, the producers it observes at their first publish, the Kafka partitions a pod holds. With `MESSAGING_COMMANDS=broker` its readers take the pause and the resume of the hub (`broker.pause-reader`), by service, pod, topic or group, so an operator stops a consumer in every pod while a downstream system is repaired, without a deploy.',
    examples: [
      {
        id: 'brokers-operations',
        title: 'What a hook hears',
        intro: 'A hook on the area, attached before the start.',
        kind: 'run',
        logs: false,
        code: `import { BrokerHost, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [BrokerHost],
  setup: () => {
    brokers.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, fields: e.fields }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    BrokerMemory.configure({ retries: 5 }).attach();
  },
});
await app.stop();
out('the hook heard', heard);`,
      },
    ],
    nest: 'Health indicators per transport with `@nestjs/terminus`; pausing a consumer is a deploy.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A broker the platform has no driver for gets one by extending `BrokerBase`, with a setup of `BrokerSetup`: the driver opens and closes its client, sends messages on the wire (`WireMessage`: topic, key, data as bytes, headers), starts a consumer (`WireConsumer`) for a group and topics, creates topics, reads its dead letters for a replay, answers the health question (`pingServer`) and maps its library’s errors (`errorClassOf`). It writes the key into `message-key` when its broker has no key, and names dead letter topics with `.dlq`. The base gives it the rest: the topic and header checks, the correlation id, data versions and baggage, retries and their waits, dead letters, handler timeouts and their grace, `callTimeoutMs` (`bounded`), the per-topic cache within `maxTopics` (`topicCache`), listeners and producers, metrics, health, hooks and endpoints. `brokerSuite` of `@leyyo/broker/testing/suite` is the shared suite every driver passes.',
    examples: [
      {
        id: 'brokers-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `BrokerMemory` is a complete one to read.',
        kind: 'code',
        code: `import { BrokerBase, BrokerSetup, BrokerUnavailableError, type BrokerErrorClass, type WireConsumer, type WireConsumerOptions, type WireMessage } from '@leyyo/broker';

export class BrokerAcme extends BrokerBase<AcmeClient, BrokerAcmeOptions> {
  static create(name?: string): BrokerSetup<BrokerAcme, BrokerAcmeOptions> { /* the setup */ }
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async send(client: AcmeClient, messages: readonly WireMessage[]): Promise<void> {
    await this.bounded('publish', () => client.produce(messages)); // within callTimeoutMs
  }
  protected async consume(client: AcmeClient, options: WireConsumerOptions): Promise<WireConsumer> {
    // a consumer of options.group over options.topics, calling options.onMessage(wireMessage)
  }
  protected async pingServer(client: AcmeClient): Promise<void> { /* one cheap question */ }
  protected errorClassOf(e: unknown): BrokerErrorClass | undefined {
    return isConnectionLost(e) ? BrokerUnavailableError : undefined;
  }
}

// test/acme.test.ts
brokerSuite(3, () => BrokerAcme.create().configure({ url: process.env.BROKER_ACME_URL! }));`,
      },
    ],
    nest: 'A custom transport strategy (`CustomTransportStrategy`) per broker, with retries and dead letters of its own.',
  },
];

/** The options every driver has, with their defaults. */
export const BROKERS_OPTIONS: readonly { option: string; does: string }[] = [
  { option: 'retries', does: '3; the tries after the first, then the dead letters (at most 100)' },
  {
    option: 'retryDelayMs, retryMaxDelayMs',
    does: '1000 and 30000; the wait doubles between them, ±20 %',
  },
  { option: 'handlerTimeoutMs', does: '60000; one try of a handler, its signal aborted after it' },
  {
    option: 'handlerGraceMs',
    does: '5 % of the timeout, at least 1000; the wait for a handler to end',
  },
  { option: 'callTimeoutMs', does: '120000, `0` for none; one call of the broker itself' },
  {
    option: 'maxTopics',
    does: '1000; the topics and clients the broker keeps, the least recently used dropped',
  },
  {
    option: 'isBaggageTrusted',
    does: 'whether listeners take the `propagate` context fields from `baggage`',
  },
];

/** What a broker does. */
export const BROKERS_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'brokers.get(name?)',
    does: 'the broker of the name (`BROKER_DEFAULT_NAME`, `main`, without one)',
  },
  {
    member: 'publish(topic, { key, data, dataVersion, headers })',
    does: 'sends a message; `publishMany` several',
  },
  {
    member: 'subscribe({ topics, purpose, handler, isBroadcast, fromBeginning, retries, ... })',
    does: 'reads in the group `<service>.<purpose>`; answers `{ group, stop() }`',
  },
  { member: 'replay(topic, { limit, idleMs })', does: 'moves the dead letters back to the topic' },
  { member: 'declare(topic)', does: 'declares a producer of a topic, for the endpoints' },
  { member: 'pauseReaders, resumeReaders', does: 'what the hub’s pause and resume call' },
  { member: 'ping()', does: 'one cheap question to the server; the health check' },
  { member: 'native', does: 'the library’s client' },
];

/** The setup of a broker, the same for every driver. */
export const BROKERS_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  {
    method: '.native(options)',
    takes: 'once: the library’s own options (TLS objects, SASL, credentials, timeouts)',
  },
  {
    method: '.optional()',
    takes: 'once: the service starts without the broker; its listeners subscribe once it is back',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this broker only, told when it opens and closes',
  },
  { method: '.attach()', takes: 'adds the broker to the pool; it opens at bootstrap' },
];
