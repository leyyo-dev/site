/**
 * The MQTT page (`/mqtt/`), in four parts: a connection, topics and filters, subscribers
 * and publishers, retained messages, shared subscriptions; payload formats and MQTT 3.1.1, a broker
 * inside the process, a handler that takes too long, a flood of devices, topic checks, the errors
 * and an optional connection, the drivers, health and hooks; a driver of your own. The examples run
 * on `MqttMemory` of `@leyyo/mqtt/testing`, and one on Aedes and MQTT.js over TCP in the process
 * (nothing to install). Each example's code is run as it is by
 * `npm run examples:generate mqtt` (`commands/examples.cjs`); its outputs go into
 * `mqtt.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each; lines of the test harness end with `// hide`. Edge cases and misuse errors are told in
 * the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const MQTT_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A connection, topics and filters',
    summary:
      "MQTT is the protocol of devices: bikes, locks and chargers send their readings and take their commands over a light connection that survives a bad network. A connection is set up once in `main.ts` with its driver, `MqttJs.named('devices').configure(MQTT_JS_CONFIG).attach()`; `MqttHost` checks its config at the start and closes it at the end; it opens at the start when a subscriber uses it (or `eager: true`), else on its first publish, and its library (MQTT.js, aws-crt) loads only then; the library itself is at `@leyyo/mqtt-js/sdk` and `@leyyo/mqtt-aws/sdk`. Topics are MQTT topics separated by `/`, a kebab-case domain first and ids after it (`devices/b-17/telemetry`); a filter takes `+` for one segment and `#` for the rest. `publish(topic, { data, qos })` sends, QoS 1 by default; `subscribe({ filters, handler })` listens, and a message is acknowledged once its handler ran, so a crash in between has it sent again. A received message carries its `topic`, the `filter` that matched it, its `data` and its `qos`. Payloads are JSON by default.",
    examples: [
      {
        id: 'mqtt-connect',
        title: 'Battery and position from every bike, on one filter',
        intro:
          'Each bike sends its battery and position every thirty seconds over the mobile network, which drops in tunnels and between buildings. The fleet service listens to all of them with one filter; a status message of a lock is on another topic and does not match. The memory server stands for MQTT.js against any broker, or AWS IoT Core; the same code runs on each.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: MqttJs.named('devices').configure(MQTT_JS_CONFIG).attach();
const app = await testKit.app({ classes: [MqttHost], setup: () => { MqttMemory.configure({}).attach(); } }); // hide
// src/fleet/telemetry.ts
const readings: unknown[] = [];
await mqtts.get().subscribe({
  filters: 'devices/+/telemetry', // + is one segment: any bike
  handler: async (message) => {
    readings.push({ topic: message.topic, data: message.data });
  },
});

// what the bikes send (QoS 0 for a reading the next one replaces anyway)
await mqtts.get().publish('devices/b-17/telemetry', { data: { battery: 81, lat: 40.99, lng: 29.03 } });
await mqtts.get().publish('devices/b-21/telemetry', { data: { battery: 64, lat: 40.98, lng: 29.04 }, qos: 0 });
await mqtts.get().publish('devices/b-17/status', { data: { lock: 'closed' } }); // no filter matches
await mqtts.get().drain(); // hide

out('readings', readings);
await app.stop(); // hide`,
      },
    ],
    nest: "The MQTT transport of `@nestjs/microservices` with `@MessagePattern('devices/+/telemetry')`; QoS, retained messages and shared subscriptions through the client’s own options.",
  },
  {
    id: 'subscribers',
    principles: ['inversion-of-control'],
    level: 'build',
    label: 'Subscribers and publishers',
    summary:
      "The declarative side: an `@MqttSubscriber` class handles filters with its `@OnTopic` methods, through the handler pipeline of the core (`@Input` checks what a device sent; the message is in `ctx.get(MQTT_MESSAGE)`); an `@MqttPublisher` class sends with its `@PublishTopic` methods, whose topic is a template filled from `options.params` (`devices/{deviceId}/commands`) and whose data is checked before it leaves, by `@Input` or, without it, against the method’s input recorded in `types.json` by `leyyo extract`: data that does not fit is a `ValidationError`, and nothing is sent. The body of a `@PublishTopic` method is only `return publishedTopic(command, options)`: `@MqttPublisher` replaces it with the code that fills the topic, checks and sends, and the placeholder keeps TypeScript content. A message comes from outside the service, so its handler runs in a context of kind `mqtt` and its writes follow the field rules like those of an HTTP call. Without `mqtt` in the decorator a class uses the connection `main`. A class run in an isolated worker (`@Isolated()`) opens no MQTT connection: its publishers send through the main thread’s open connection of the same name (`isolated.relay`, relay name `leyyo.mqtt.publish`), the data of a `text` or `binary` format as it is. `clearRetained` goes the same way (relay name `leyyo.mqtt.clear-retained`), and its refusal comes back as on the main thread (a filter given for a topic is `leyyo.mqtt.invalid-topic`). A connection taken by hand needs nothing attached there: `mqtts.get('devices')` in a worker is a stand-in for the main thread’s connection of that name, whose `publish` and `clearRetained` go to the main thread, while every other member (`subscribe`, `ping`, `drain`) is the developer error `leyyo.mqtt.isolated-not-relayed`, so nothing passes silently (the isolated workers page, /isolated-workers/#relay).",
    examples: [
      {
        id: 'mqtt-subscribers',
        title: 'A bike with an empty battery locks itself out of new rentals',
        intro:
          'A rider started a rental on a bike at 9 % and was stranded halfway up the hill. Now the fleet service watches the telemetry and tells a bike under 15 % to lock. The second subscription at the end stands for the lock of b-17, which receives the command.',
        kind: 'run',
        logs: false,
        code: `import { Field, Inject, Input, Output, type HandlerContext } from '@leyyo/core';
import { MQTT_MESSAGE, MqttHost, MqttPublisher, MqttSubscriber, OnTopic, PublishTopic, mqtts, publishedTopic, type PublishTopicOptions } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

class TelemetryDto {
  @Field('leyyo.core.Integer')
  battery!: number;
}
class CommandDto {
  @Field("'lock' | 'unlock' | 'beep'")
  action!: 'lock' | 'unlock' | 'beep';
}

// src/fleet/command.publisher.ts
@MqttPublisher()
class CommandPublisher {
  @PublishTopic('devices/{deviceId}/commands', { qos: 1 }) // {deviceId} is filled from options.params
  @Input(CommandDto)
  send(command: CommandDto, options: PublishTopicOptions): Promise<void> {
    return publishedTopic(command, options); // the body is replaced by @MqttPublisher
  }
}

// src/fleet/telemetry.subscriber.ts
@MqttSubscriber()
class TelemetrySubscriber {
  @Inject(CommandPublisher)
  accessor commands!: CommandPublisher;

  @OnTopic('devices/+/telemetry')
  @Input(TelemetryDto) // a device can send anything; this checks it
  @Output('undefined')
  async received(telemetry: TelemetryDto, ctx: HandlerContext): Promise<void> {
    const deviceId = ctx.get(MQTT_MESSAGE).topic.split('/')[1]!;
    if (telemetry.battery < 15) await this.commands.send({ action: 'lock' }, { params: { deviceId } });
  }
}

const app = await testKit.app({ classes: [MqttHost, TelemetrySubscriber, CommandPublisher], setup: () => { MqttMemory.configure({}).attach(); } }); // hide
// the lock of b-17: firmware on the bike, not code of the service
await mqtts.get().subscribe({
  filters: 'devices/b-17/commands',
  handler: async (message) => {
    out('command', message.data);
  },
});

// what b-17 and b-21 send
await mqtts.get().publish('devices/b-17/telemetry', { data: { battery: 9 } });
await mqtts.get().publish('devices/b-21/telemetry', { data: { battery: 70 } });
await mqtts.get().drain(); // hide
await mqtts.get().drain(); // hide
await app.stop(); // hide`,
      },
    ],
    nest: '`@MessagePattern` handlers and `ClientProxy.emit(...)`; topics with ids built by hand, the data checked only if a pipe is bound.',
  },
  {
    id: 'lazy-subscribers',
    level: 'scale',
    principles: ['single-source'],
    label: 'A subscriber loaded on its first message',
    summary:
      'A class of `@MqttSubscriber` is imported at start, since its decorators must run for it to be known. A subscriber that handles a rare message with a heavy class (a crash dump, a firmware check) need not be in memory on every pod until that message comes.\n\n**The declaration.** `mqttSubscribers.lazy(entry, { filters, mqtt?, qos?, group?, reason?, format? })` declares it by the FQN of its class, found through a unit of `@leyyo/core` (`defineUnit`): each declared filter makes a subscription of its own at start, all with the declared QoS, group and format, so the connection opens at bootstrap and the subscriber is held back like any other while listeners are off (`MQTT_LISTENERS=off`; `mqttSubscribers.held()` names its FQN); the file is imported on the first message, once (concurrent messages share the load, logged at `info` as `lazy subscriber loaded`), and a message goes to the method of the filter it matched. So a class whose methods name one filter each subscribes as an eager class (or a `@Lazy()` one) does, one subscription per `@OnTopic` method: a message that matches two of its filters comes to each of them, as it comes to two methods of an eager class. Filters that need another QoS, group or format go into another class, or the class takes `@Lazy()` and keeps the options on its `@OnTopic` methods.\n\n**The class itself.** The declaration is the only one: the class has `@MqttSubscriber()` and an `@OnTopic(filter)` per declared filter, both without options; options on them are `leyyo.mqtt.lazy-declared-twice`, filters that differ `lazy-filters-mismatch`; a malformed FQN or filter, an empty `filters`, a second declaration and a call after the start are refused at once, and an FQN that no unit lists stops the start (`leyyo.mqtt.lazy-without-unit`).\n\n**A failed load.** A failed load fails that message like a failing handler, never the subscription: it is logged (`an MQTT message could not be handled`) and acknowledged (QoS 1 and 2), so the message is lost, since MQTT has no retry and no dead letter; the next message loads again. Make a subscriber lazy only when it is rare or heavy and losing its messages while a deploy is broken is acceptable. It rests on `lazyHost` of `@leyyo/core`, as `listeners.lazy` and `scheduler.lazy` do; a unit loads whole.\n\n**Marked on the class.** A subscriber can instead keep its declaration on the class and be marked `@Lazy()` of `@leyyo/core`: no `mqttSubscribers.lazy` call and no unit. `leyyo extract` writes its record (kind `mqtt-subscriber`: the options of `@MqttSubscriber` and one `{ member, args }` per `@OnTopic` method, a filter or an array of filters and then its options, from literal values only; the `@OnTopic` methods of the classes of the package it extends count too: one with `@OnTopic` replaces the base’s handler on the same member, an override without it keeps the base’s, a change on a base class makes the record stale, and a base class that is no class of the package is reported and the class left out) into `src/leyyo/gen/lazy.ts`, which `main.ts` imports first. At start it subscribes from the record on the connection of its `@MqttSubscriber` with one subscription per `@OnTopic` method, with that method’s QoS, group, reason and format, as an eager class subscribes, where `mqttSubscribers.lazy` gives every filter the one set of declared options. Nothing is imported, a malformed filter stops the start (`leyyo.mqtt.invalid-filter`), and the class loads on its first message (`lazy subscriber loaded`).\n\n**A stale record.** A record that differs from the loaded class is the developer warning `leyyo.core.lazy.stale.record`, and the subscriber keeps the recorded subscriptions until the next start; a message of a recorded filter that the class no longer handles fails with `leyyo.mqtt.lazy-filters-mismatch`, is logged and acknowledged, so it is lost, never passed unhandled. With `LEYYO_LAZY=off` (tests) or a class imported early, it is mounted as an eager one. A class with a record that `mqttSubscribers.lazy` declares too stops the start (`leyyo.mqtt.duplicate-subscriber`), as does a record without a filter (`leyyo.mqtt.no-filters`).\n\n**Lazy and isolated.** A `@Lazy()` subscriber marked `@Isolated()` of `@leyyo/core` too is never loaded on the main thread: every message runs in a `worker_threads` worker of its own that ends after the message, so a rare heavy message frees what its handler imported (/isolated-workers/#why). It is opt-in per class; the other subscribers of the process stay on the main thread. `leyyo extract` writes `url` and `isolated: true` on its record, and the main thread subscribes from the record, one subscription per `@OnTopic` method with its options, as for any `@Lazy()` subscriber. The worker thread loads the class and handles the message in the context the connection opened (correlation id, messaging fields), forked into the `mqtt` context as on the main thread, with `ctx.get(MQTT_MESSAGE)` whole: topic, filter, data, headers, QoS, retained, duplicate. The topic names a device, so it is personal data (a `pii` field of the context, `mqttCall.topic`): the handler reads it as it is, and a log line of the worker writes it as `[Redacted]`, as a line of the main thread does. The handler’s signal (its `handlerTimeoutMs`, a stop of the subscriber, a close of the connection) aborts the worker thread’s (`isolated.signal`). An error of the handler is revived as its class, with the worker’s stack, and fails the message as a failing handler on the main thread does: logged (`an MQTT message could not be handled`) and acknowledged for QoS 1 and 2. What the handler publishes or clears goes out on the main thread’s connections (/isolated-workers/#relay). A filter the class no longer handles is `leyyo.mqtt.lazy-filters-mismatch`, a class of the FQN that is no subscriber `leyyo.mqtt.lazy-not-a-subscriber`. The cost: a message takes about 80 to 170 ms (a worker start, the core and the class imported again) against microseconds on the main thread, and the messages of one subscription are still handled one after the other. Keep it for the rare heavy message (a firmware report to parse, an export), never for telemetry; frequent work belongs on the main thread, or in a plain `@Isolated()` class the subscriber calls only for the heavy messages.',
    examples: [
      {
        id: 'mqtt-lazy-subscriber',
        title: 'Crash dumps, read by a class loaded on the first dump',
        intro:
          "A bike sends a crash dump a few times a month, and reading one pulls in a decoder every pod loaded at every deploy. The diagnostics subscriber is now declared by its FQN: the subscription is made at start, and the file is imported on the first dump. The entry stands for `() => import('./diagnostics.subscriber.ts')`; its module is written inline so the page runs in one file.",
        source: 'mqtt-mono workspaces/base/README.md "Lazy subscribers"; use case mqtt-u213',
        kind: 'run',
        code: `import { defineUnit, Fqn, Input, Output, logger, type HandlerContext } from '@leyyo/core';
import { config, Container, Lifecycle, Registry, testResets } from '@leyyo/core'; // hide
import { MQTT_MESSAGE, MqttHost, MqttSubscriber, OnTopic, mqttSubscribers, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

const log = logger.named('velo.fleet');

// src/fleet/fleet.unit.ts: imported at start; it names the file without importing it
defineUnit('velo.fleet.DiagnosticsUnit', {
  entries: {
    'velo.fleet.DiagnosticsSubscriber': async () => {
      // src/fleet/diagnostics.subscriber.ts, imported only on the first message
      @Fqn('velo.fleet.DiagnosticsSubscriber')
      @MqttSubscriber() // no options: mqttSubscribers.lazy is the only declaration
      class DiagnosticsSubscriber {
        @OnTopic('devices/+/crash-dump')
        @Input('string')
        @Output('undefined')
        async dumped(dump: string, ctx: HandlerContext): Promise<void> {
          log.info('crash dump read', { bike: ctx.get(MQTT_MESSAGE).topic.split('/')[1], dump });
        }
      }
      return { DiagnosticsSubscriber };
    },
  },
});

// the only declaration of the subscriber: its filters and the options of the subscription
mqttSubscribers.lazy('velo.fleet.DiagnosticsSubscriber', { filters: ['devices/+/crash-dump'], qos: 1 });

// hide-start
const lines = logger.$testCapture();
config.load({ sources: [testTool.source()] });
MqttMemory.configure({}).attach();
const container = new Container({ classes: (cls) => cls === MqttHost || cls.name === 'DiagnosticsSubscriber' });
const lifecycle = new Lifecycle({ container, registry: new Registry() });
await lifecycle.start();
// hide-end
// what b-17 and b-21 send
await mqtts.get().publish('devices/b-17/crash-dump', { data: 'brake-controller reset' });
await mqtts.get().publish('devices/b-21/crash-dump', { data: 'gps timeout' });
await mqtts.get().drain(); // hide
await mqtts.get().drain(); // hide
await lifecycle.stop(); // hide
await testResets.$testRun(); // hide
for (const line of lines) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool', 'leyyo.core.DeveloperWarning'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined, fields: { ...line.fields, loadMs: undefined } }); // hide`,
      },
      {
        id: 'mqtt-lazy-record',
        title: 'The device subscriber keeps its decorators',
        intro:
          'The subscriber of the bikes’ telemetry and status is heavy and rarely needed on most pods. Marked `@Lazy()`, it keeps its filters and their options on the class; `leyyo extract` records them, one subscription per method.',
        source:
          'mqtt-mono workspaces/base/README.md "A subscriber marked `@Lazy()`"; use case mqtt-u218',
        kind: 'code',
        result:
          'at start two subscriptions from the record: `devices/+/telemetry` with QoS 1 in the shared group `telemetry-writer`, and `devices/+/status` with `gateways/+/status` with the defaults; nothing is imported, and the first message loads the file.',
        code: `// src/devices/device.subscriber.ts: never imported at start (other code uses import type only)
import { Fqn, Input, Lazy } from '@leyyo/core';
import { MqttSubscriber, OnTopic } from '@leyyo/mqtt';

@Fqn('velo.devices.DeviceSubscriber')
@Lazy()
@MqttSubscriber({ mqtt: 'devices' })
export class DeviceSubscriber {
  @OnTopic('devices/+/telemetry', { qos: 1, group: 'telemetry-writer' })
  @Input(TelemetryDto)
  async received(data: TelemetryDto): Promise<void> { /* ... */ }

  @OnTopic(['devices/+/status', 'gateways/+/status'])
  @Input(StatusDto)
  async status(data: StatusDto): Promise<void> { /* ... */ }
}

// its record in src/leyyo/gen/lazy.ts (kind 'mqtt-subscriber'), written by leyyo extract
// data: {
//   options: { mqtt: 'devices' },
//   methods: [
//     { member: 'received', args: ['devices/+/telemetry', { qos: 1, group: 'telemetry-writer' }] },
//     { member: 'status', args: [['devices/+/status', 'gateways/+/status']] },
//   ],
// }`,
      },
      {
        id: 'mqtt-lazy-isolated',
        title: 'Firmware reports, each parsed in a worker of its own',
        intro:
          'After an update a bike sends a firmware report, a few a week over the whole fleet, and parsing one pulls in a decoder that stayed in the memory of the pod that happened to get it, until the next deploy. The subscriber is now `@Lazy() @Isolated()`: the main thread subscribes from the record, each report is parsed in a worker that ends with it, and a bike that reports a broken update gets its rollback command through the main thread’s connection.',
        source:
          'mqtt-mono workspaces/base/README.md "A subscriber marked `@Lazy() @Isolated()`"; tests mqtt-t245, mqtt-t246, mqtt-t247',
        kind: 'code',
        result:
          'at start one subscription to `devices/+/firmware-report` from the record, and the class is never loaded on the main thread. A report of b-17 runs in a worker thread in the `mqtt` context, with the correlation id the connection gave the message; `ctx.get(MQTT_MESSAGE).topic` is `devices/b-17/firmware-report` there, and the line `firmware report parsed` is written on the main thread with `topic: "[Redacted]"` and `bike: "b-17"`. The rollback command leaves on the main thread’s connection `devices`. A report the handler rejects is logged as `an MQTT message could not be handled` with the error’s own class and the frame `<isolated worker>` in its stack, and is acknowledged.',
        code: `// src/devices/firmware.subscriber.ts: loaded only in the worker of a message
import { Fqn, type HandlerContext, inject, Input, Isolated, Lazy, logger } from '@leyyo/core';
import { MQTT_MESSAGE, MqttSubscriber, OnTopic } from '@leyyo/mqtt';
import { parseFirmwareReport } from './firmware-decoder.ts'; // the heavy import

const log = logger.named('velo.devices.FirmwareSubscriber');

@Fqn('velo.devices.FirmwareSubscriber')
@Lazy()
@Isolated()
@MqttSubscriber({ mqtt: 'devices' })
export class FirmwareSubscriber {
  private readonly _commands = inject(CommandPublisher); // an @MqttPublisher

  @OnTopic('devices/+/firmware-report')
  @Input(FirmwareReportDto)
  async received(data: FirmwareReportDto, ctx: HandlerContext): Promise<void> {
    const { topic } = ctx.get(MQTT_MESSAGE); // whole in the code, masked in the line below
    const bike = topic.split('/')[1];
    const report = parseFirmwareReport(data);
    log.info('firmware report parsed', { topic, bike, version: report.version });

    if (report.isBroken) {
      // sent by the main thread's connection, in the context of this message
      await this._commands.send({ command: 'rollback' }, { params: { deviceId: bike } });
    }
  }
}`,
      },
    ],
    nest: 'A `@MessagePattern` handler lives in a module imported at start; nothing subscribes for a handler whose module is not loaded.',
  },
  {
    id: 'retained',
    level: 'build',
    label: 'Retained messages and shared subscriptions',
    summary:
      '`retain: true` keeps the last message of a topic on the server for every new subscriber: a dashboard that opens now sees the last state of each bike at once, without waiting for the next reading. `clearRetained(topic)` removes it, so a dashboard that subscribes after it gets nothing for that topic until the next retained message (from an isolated worker too, where the main thread’s connection makes the call); a message with an empty payload never reaches a handler. A shared subscription, `group` (`$share/<group>/...` on the wire), spreads the messages of a filter over the subscribers of the group, so the pods of a service share the telemetry instead of each storing every reading.',
    examples: [
      {
        id: 'mqtt-retained',
        title: 'The operations dashboard shows every bike at once, even at 7:00',
        intro:
          'The operations dashboard opened every morning blank: a parked bike sends its state only when it changes, so the map filled up over hours. Now a bike retains its state, and a dashboard that opens late gets the last one at once. When b-17 is retired, its state is cleared so no ghost bike stays on the map.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [MqttHost], setup: () => { MqttMemory.configure({}).attach(); } }); // hide
// what b-17 sent last night, when it was parked
await mqtts.get().publish('devices/b-17/state', { data: { lock: 'closed', battery: 81 }, retain: true });

// src/operations/dashboard.ts: opens in the morning
await mqtts.get().subscribe({
  filters: 'devices/+/state',
  handler: async (message) => {
    out('state', { topic: message.topic, data: message.data, isRetained: message.isRetained });
  },
});
await mqtts.get().drain(); // hide

// src/fleet/retire.service.ts: b-17 leaves the fleet
await mqtts.get().clearRetained('devices/b-17/state');
await app.stop(); // hide`,
      },
    ],
    nest: 'Options of the MQTT client (`retain`, `$share/...` topics) written by hand.',
  },
  {
    id: 'formats',
    level: 'scale',
    label: 'Payload formats, and MQTT 3.1.1',
    summary:
      "Devices often send what they can: a line of text, a few packed bytes. `format: 'text'` reads and writes strings, `format: 'binary'` bytes, JSON by default. On MQTT 5 the correlation id, the data version, own headers and the context fields marked `propagate` travel as user properties, and the subscriber takes the correlation id back; the baggage only from trusted publishers (`isBaggageTrusted`), since a device could set any context field. On MQTT 5 the trace travels too (the `traceparent` user property, written by `publish`), so a subscriber’s span continues the publisher’s trace. On MQTT 3.1.1 (`hasProperties` false) nothing travels beside the payload, so each message starts a trace of its own, and own headers are refused instead of lost: a publish with `headers` on a connection named `legacy` fails with `MQTT legacy has no user properties (MQTT 5) for headers`.",
    examples: [
      {
        id: 'mqtt-formats',
        title: 'A charger that speaks text, a lock that speaks bytes',
        intro:
          'The chargers at the stations come from one vendor and send a line of text; the locks come from another and send two bytes, to save battery. Each subscription says how its payload is read.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [MqttHost], setup: () => { MqttMemory.configure({}).attach(); } }); // hide
// src/stations/charger.ts
await mqtts.get().subscribe({
  filters: 'chargers/+/status',
  format: 'text',
  handler: async (message) => {
    out('charger', message.data);
  },
});

// src/fleet/lock.ts: byte 0 is locked (1) or open (0), byte 1 the battery in %
await mqtts.get().subscribe({
  filters: 'locks/+/state',
  format: 'binary',
  handler: async (message) => {
    const [isLocked, battery] = message.data as Uint8Array;
    out('lock', { isLocked: isLocked === 1, battery });
  },
});

// what a charger and a lock send
await mqtts.get().publish('chargers/c-3/status', { data: 'CHARGING 64%', format: 'text' });
await mqtts.get().publish('locks/l-9/state', { data: new Uint8Array([0x01, 0x51]), format: 'binary' });
await mqtts.get().drain(); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'Buffers parsed by hand; MQTT 5 properties through the client’s own options.',
  },
  {
    id: 'broker',
    level: 'scale',
    label: 'A broker inside the process',
    summary:
      'A service may be the broker itself: for a few hundred devices in a shop, or for tests, an MQTT broker in the process saves a server. The `mqtt-broker` area holds one provider, `AedesProvider` of `@leyyo/mqtt-aedes` (MQTT 3.1.1 over TCP); `MqttBrokerHost` starts it before the connections open and closes it after them. `.broker({ port, host, isAnonymousAllowed })` takes the Leyyo options (port 0 picks a free one), `.aedes(...)` the hooks of Aedes (`authenticate`, `authorizePublish`, `authorizeSubscribe`); a broker without authentication is refused unless it says it allows anonymous clients. In an isolated worker (`@Isolated()`) the embedded broker never starts: the hosts of the messaging areas do nothing there, and the worker’s publishes go through the main thread.\n\n**Nothing before the CONNACK.** Aedes restores the subscriptions of a persistent session before it answers the connect, so a message published meanwhile went out before the CONNACK, which MQTT forbids and after which MQTT.js never tells the client it is connected. The broker holds such a message until the CONNACK is sent.',
    examples: [
      {
        id: 'mqtt-broker',
        title: 'A small shop with its own broker, and no server to run',
        intro:
          'The shop in Bozcaada has forty bikes and no IT person. Running Mosquitto there for forty devices was one more thing to break, so the shop’s service is the broker itself. Aedes listens on a free port here; two MQTT.js connections reach it over TCP, as a bike and as the service would. Anonymous clients are allowed here, as in a test; a real shop sets `authenticate`.',
        kind: 'run',
        logs: false,
        code: `import { MqttBrokerHost, MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { AedesProvider } from '@leyyo/mqtt-aedes';
import { MqttJs } from '@leyyo/mqtt-js';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: the broker in the process, on a free port (0)
// AedesProvider.create().broker({ port: 0, isAnonymousAllowed: true }).attach();
// hide-start
let broker: AedesProvider | undefined;
const app = await testKit.app({
  classes: [MqttBrokerHost, MqttHost],
  setup: () => {
    broker = AedesProvider.create().broker({ port: 0, isAnonymousAllowed: true }).attach();
    MqttMemory.configure({}).attach();
  },
});
// hide-end

const url = \`mqtt://127.0.0.1:\${broker?.address?.port}\`;
const service = MqttJs.create('service').configure({ url, clientId: 'shop-service', protocolVersion: 4 }).attach();
const bike = MqttJs.create('bike').configure({ url, clientId: 'bike-b-17', protocolVersion: 4 }).attach();
await service.connect(); // hide
await bike.connect(); // hide
let isReceived = false; // hide

// src/fleet/telemetry.ts
await mqtts.get('service').subscribe({
  filters: 'devices/+/telemetry',
  handler: async (message) => {
    out('telemetry', { topic: message.topic, data: message.data });
    isReceived = true; // hide
  },
});

// what the bike sends
await mqtts.get('bike').publish('devices/b-17/telemetry', { data: { battery: 77 } });
for (let i = 0; i < 400 && !isReceived; i++) await new Promise((resolve) => setTimeout(resolve, 5)); // hide
await bike.close(); // hide
await service.close(); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'Aedes or Mosca started by hand beside the application, outside its lifecycle.',
  },
  {
    id: 'broker-cluster',
    level: 'scale',
    label: 'Several pods of the broker, on Redis',
    summary:
      "The broker inside the process keeps its subscriptions, retained messages and sessions in memory, so it works on one pod only. `@leyyo/mqtt-aedes-redis` (2.0.3, experimental, Node.js only, with `@leyyo/mqtt` 2.0.78 and `@leyyo/mqtt-aedes` 2.0.27) puts several pods behind one address: `.cluster(AedesRedis.create({ cache }))` keeps the subscriptions, retained messages, sessions, queued messages and wills of Aedes in Redis (`aedes-persistence-redis`), and a publish reaches the clients of the other pods over Redis pub/sub (`mqemitter-redis`). The Redis is the one of a `CacheIoredis` connection of `@leyyo/cache-ioredis`: one URL, one TLS policy, one place for the password; the broker makes three connections of its own from it (the store, the publishes, the subscriptions), so a pod holds four. Options: `cache` (`main`), `namespace` (`mqtt-broker`; every key and channel is under `<cache prefix>:<namespace>:`, so two brokers on one Redis stay apart), `packetTtlSeconds` (none: a message queued for a client that is away stays until it is taken) and `maxSessionDelivery` (1000). A pod that stops, is replaced or dies loses nothing in Redis: its clients find their session, queued and retained messages on another pod, and the wills of a dead pod’s clients are published by another after 3 to 7 minutes; a client id that connects to a second pod is closed on the first; QoS 2 is delivered once also when `PUBLISH` and `PUBREL` reach different pods. **Redis is the only copy**: Leyyo runs Redis as a cache, in memory without disk, and a Redis that restarts without its data takes every retained message, persistent session, queued message and will with it (connected clients keep receiving; a `clean: false` client that reconnects subscribes again). A fleet that must not lose them takes a Redis that persists and fails over, a durable persistence through `.aedes({ persistence, mq })`, or a broker of its own with `@leyyo/mqtt-js`. The restart without data was not run against a server (the test Redis is shared and not restarted). A Redis that cannot be reached at the start fails the start with `MqttUnavailableError` (503) and leaves no listening port; one lost while running is logged once per connection and once when it is back, and ioredis reconnects and subscribes again.\n\n**The health check.** The check of the broker, `mqtt-broker-<name>` (`aedes` by default, registered by `MqttBrokerHost`), asks the three connections: one that is reconnecting is told by its state, a ready one answers a `PING`. Unless all three answer and the link is up the check is `DOWN` with `{ cache, redis: { store, publish, subscribe } }` in its details.\n\n**A pod whose broker lost Redis is not ready** (`@leyyo/mqtt-aedes-redis` 2.0.6). The check of a clustered broker is critical (`isCritical` of `AedesRedis`), so the readiness report of the service is `DOWN`, `/infra/ready` answers 503 and Kubernetes sends the pod no new connection until Redis is back; then it is `UP` again by itself. A pod without its three connections refuses its publishers and closes every client that connects, so traffic sent to it would only fail. The pod is not restarted: the liveness probe asks no check, and a restart would not bring Redis back. Readiness is the pod’s, not the broker’s, so the HTTP and other endpoints of the same service get no traffic either meanwhile; a service that must keep answering without its broker runs the broker in a service of its own. Every pod shares the Redis, so all of them are not ready at once and the Service has no endpoint; a connection already open is not closed by the broker (keep-alive needs no Redis), and whether it survives depends on what stands in front: kube-proxy leaves open TCP connections of an endpoint it removed, a load balancer that drains unready targets cuts them. The broker of one pod, without `.cluster(...)`, depends on nothing and its check stays non-critical.\n\n**While Redis is away**, tried through a proxy that cuts the connections: a client that stays connected and sends nothing keeps its connection but receives nothing, also from publishers of its own pod, since every message goes through Redis; a publish with QoS 0 is dropped and the publisher’s connection closed; with QoS 1 the client gets its PUBACK, then the message is dropped and the connection closed, since Aedes acknowledges QoS 1 before it publishes, so **an acknowledged QoS 1 message can be lost**; with QoS 2 it gets no PUBREC and is closed, and a message sent again in its session once Redis is back is delivered once; a subscribe of a clean session gets its SUBACK at the command timeout of the cache connection, without the retained messages (logged), and takes messages once Redis is back; a connect, clean or persistent, is closed without a CONNACK, and a persistent session is found again with its subscriptions and its queue once Redis is back. A device that reconnects by itself gets in when Redis is back. A command of the store never reaches Redis after its client was told of the failure, so a late QoS 2 record never turns a message sent again into a duplicate.\n\n**One link of three connections.** After an outage ioredis brings the three connections back one by one, and a pod that worked with a part of them acknowledged QoS 2 messages it never delivered. So a pod takes messages only while all three are ready and the subscribing one has its subscriptions in Redis again (it answered a `PING` sent after its reconnect); until then the store and the publishing connection refuse a command at once and the health check is `DOWN`. A publish or a connect while only a part is back is closed, as while Redis is away. The cost: a pod whose subscribing connection alone drops closes its publishers for that time, where before it lost their messages for its own subscribers without a word. The pod logs once that its Redis connections are all back.\n\n**A QoS 2 publish that failed is repaired.** Aedes stores a client’s QoS 2 message, then publishes it; when Redis goes away between the two steps, the message sent again was answered as a duplicate and never delivered. Now the stored copy is removed, or, when the store fails too, the pod remembers the message (a warning, at most 10000), so it is published when it comes again. It holds for every persistence, also one passed through `.aedes(...)`. Not covered: a client that comes back on another pod after both failed.\n\nAedes speaks MQTT 3.1 and 3.1.1 and has **no shared subscriptions**: `$share/<group>/<filter>` is a plain filter, so clustering shares the broker’s state, not the work of its subscribers; load-shared consumers need an MQTT 5 broker. Another cache driver (`leyyo.mqtt.aedes-redis.not-ioredis`: the two libraries are written on ioredis), a **Redis Cluster**, and a proxy (`leyyo.mqtt.aedes-redis.topology`, with `topology` in its params: `cluster` or `proxy`) are refused when the broker starts, before a connection opens; none has an option that lets it through. A proxy has no pub/sub. On a Redis Cluster the broker ran (publishes between pods, sessions, wills), but a new subscriber of a filter with a wildcard got no retained message: the persistence scans the nodes itself for them, and the prefix of the keys does not reach that scan. The same cache connection still works as a cache; only the broker refuses it. For a Redis that fails over, give the broker one address that follows the primary (a managed Redis with a primary endpoint, a Service in front of the primary), or run it on **Redis Sentinel** (`mqtt-aedes-redis` 2.0.7): `.native({ sentinels, name, sentinelPassword, failoverDetector: true })` of the `CacheIoredis` connection; an empty `sentinels`, a missing `name` or `role: 'slave'` is refused at the start (`leyyo.mqtt.aedes-redis.sentinel-options`). The broker’s three connections ask the sentinels for the primary and leave the old one as soon as the switch is told; a pod takes messages only while all three are on one server, and during the failover it behaves as while Redis is away. **What a failover costs**, measured on 2026-12-24 (two pods, a primary, a replica and three sentinels on one machine, four publishers of about 35 messages a second): an ordered failover (`SENTINEL FAILOVER`) refused publishers for 0.2 to 0.3 s and lost up to a second of acknowledged messages for sessions that were away (QoS 1: 3 to 41, QoS 2: 2 to 34) and as many retained ones; a killed primary refused them for 4 s and lost 1 to 7 QoS 1 and no QoS 2 message; a frozen one 4 to 5 s, 40 QoS 1 and no QoS 2. A connected subscriber got every acknowledged QoS 2 message in all nine runs. `min-replicas-to-write 1` on the servers closes the window of the ordered failover (no QoS 2 lost in two runs), at the price of QoS 2 publishers refused for 11 s and a broker that stops with its one replica. Redis stays a cache: what must not be lost is published again. Fixed in `mqtt-aedes` 2.0.31: a SUBSCRIBE of several filters on a persistent session was never answered when a connection to Redis was lost on its way (the client is now closed and subscribes again), and a connected subscriber could lose a QoS 1 or 2 message that another arrived before; an overtaken message is now delivered late, not dropped. Opt-in: without `.cluster(...)` the broker is the single-pod one and installs neither library.",
    examples: [
      {
        id: 'mqtt-broker-cluster',
        title: 'The shops’ broker scales out with the service, on the Redis it already runs',
        intro:
          'The shop service now runs on three pods behind one address, and a deploy must not drop the sessions of the bikes. The broker keeps its state in the Redis of the `mqtt` cache connection; a bike that was away finds its queued commands on whichever pod it reaches.',
        kind: 'code',
        code: `// src/main.ts
import { CACHE_IOREDIS_CONFIG, CacheIoredis } from '@leyyo/cache-ioredis';
import { AedesProvider } from '@leyyo/mqtt-aedes';
import { AedesRedis } from '@leyyo/mqtt-aedes-redis';

CacheIoredis.create('mqtt').configure(CACHE_IOREDIS_CONFIG).attach(); // one server or a primary on Redis Sentinel; a Redis Cluster and a proxy are refused

AedesProvider.create()
  .aedes({ authenticate, authorizePublish, authorizeSubscribe })
  .cluster(AedesRedis.create({ cache: 'mqtt', packetTtlSeconds: 86_400 })) // a queued message lives a day
  .broker({ port: 1883, host: '0.0.0.0' })
  .attach();
// Redis is the only copy: a Redis restarted without its data loses the retained messages, sessions, queues and wills
// health: mqtt-broker-aedes is critical, so the pod is not ready while Redis is away (liveness stays up)`,
      },
    ],
    nest: 'Nothing; Aedes’s Redis persistence and emitter wired by hand, with a Redis connection of their own next to the application’s.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts', 'graceful-degradation'],
    level: 'scale',
    label: 'At least once, a handler that takes too long, a late message, a flood of devices',
    summary:
      "A message is acknowledged once its handler ran, also when it failed (logged): at least once, since a message acknowledged when it is only queued would be lost when the process dies; so a handler is idempotent. The messages of one subscription are handled one after the other. A handler takes at most `handlerTimeoutMs` (60 s) with one message: its signal (the second argument of the handler) aborts, the subscriber waits `handlerGraceMs` for it to end, and the message counts as failed and is acknowledged. A `stop()` aborts the signals with `MqttUnavailableError` and still acknowledges; after a `close()` a message whose aborted handler failed is not acknowledged and comes again in the next session; a pause aborts nothing. A subscriber holds at most `maxPending` messages (1000); one past it is dropped and acknowledged, counted `dropped` (eight readings at once behind a stuck first one, with `maxPending` 3: two are saved after it, five dropped), so a flood of devices never grows the memory without end. `callTimeoutMs` (2 minutes) bounds every call of the connection itself. A message may have a deadline, the time after which it is not handled anymore: `deadline` of a publish (`MqttPublishInput`, `PublishTopicOptions` of a `@PublishTopic` method), a `Date` or epoch milliseconds, sent as the `deadline` user property (`callDeadline.toMessage` of `@leyyo/core`, ISO 8601 in UTC), so it needs MQTT 5: on MQTT 3.1.1 a publish with one is refused (`leyyo.mqtt.no-properties`), and `deadline` among own headers is `leyyo.mqtt.reserved-header`. One rule for a late message, as in `@leyyo/broker`: a subscriber that gets it past its deadline does not run its handler, does not retry it and sends it nowhere; it is acknowledged, logged once as a warning and counted with the result `expired` of `mqtt_messages_received_total`, without a duration. A message in time gives its handler the time left as the deadline of its call (`callDeadline.remainingMs`, `callDeadline.signal`), so the HTTP and gRPC calls it makes send it on; the handler’s own `signal` is not aborted at the deadline (`handlerTimeoutMs` ends a handler). A deadline is given per message, never taken from the deadline of the call that publishes (`Request-Timeout`): a message published by a request is meant to outlive it. A value that is no ISO 8601 UTC time (a device may write anything) is ignored and the message handled. The server drops a late message too: on MQTT 5 a publish with a deadline also sets the Message Expiry Interval, the time left in whole seconds, rounded up and at least 1 (`expirySeconds` of `MqttWireOutgoing`, sent by every driver), so a message the server still holds past it (queued for a session that is away, a retained one) is never forwarded, and a retained message with a deadline leaves the server at its deadline. The server counts whole seconds on its own clock and only for what it still holds, so the subscriber’s check stays: it is exact to the millisecond and also covers a message that waited in the subscriber’s own backlog.\n\n**A message past its deadline.** `deadline` of a publish (`MqttPublishInput`, the options of a `@PublishTopic` method) is the time after which the message is not handled anymore, a `Date` or epoch milliseconds: `devices.publish(TOPIC, { data: { action: 'unlock' }, deadline: Date.now() + 30_000 })`, an unlock nobody waits for after half a minute. It travels as the `deadline` user property, so it needs MQTT 5; on MQTT 3.1.1 a publish with one is refused (`leyyo.mqtt.no-properties`). A subscriber that gets the message after it does not run its handler: the message is acknowledged like every message a subscriber gives up on, logged as a warning and counted with the result `expired`. The server drops it too: the publish sets the Message Expiry Interval of MQTT 5 from the time left. A message in time gives its handler the time left as the deadline of its call; the handler’s own `signal` is not aborted at the deadline (`handlerTimeoutMs` ends a handler). A value that is no ISO 8601 UTC time (a device may write anything) is ignored and the message handled.",
    examples: [
      {
        id: 'mqtt-timeouts',
        title: 'A stuck database write during a burst of readings',
        intro:
          'At 8:00 a whole station of bikes woke up at once and sent their readings, while the first write hung on a locked row. Before, the readings piled up in memory until the pod was killed. Now the stuck write is stopped after its time, the subscriber keeps a few readings and drops the rest (the next readings come thirty seconds later). `handlerTimeoutMs` is 50 and `maxPending` 3 here (`MQTT_JS_HANDLER_TIMEOUT_MS`, `MQTT_JS_MAX_PENDING`); `save` stands for the database write, given the signal.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [MqttHost],
  setup: () => { MqttMemory.configure({ handlerTimeoutMs: 50, handlerGraceMs: 0, maxPending: 3 }).attach(); },
});
const save = (seq: number, signal: AbortSignal): Promise<void> =>
  seq !== 1
    ? Promise.resolve()
    : new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
// hide-end
// src/fleet/readings.ts
const saved: number[] = [];
await mqtts.get().subscribe({
  filters: 'bikes/+/readings',
  handler: async (message, signal) => {
    const { seq } = message.data as { seq: number };
    await save(seq, signal); // the signal ends the write when the time is up
    saved.push(seq);
  },
});

// eight readings at once
for (let seq = 1; seq <= 8; seq++) {
  await mqtts.get().publish('bikes/b-17/readings', { data: { seq } });
}
await mqtts.get().drain();

out('saved', saved);
await app.stop(); // hide`,
      },
    ],
    nest: 'No limit and no bound: a stuck handler holds the subscription, a flood fills the memory.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Topic checks and policies',
    summary:
      'A topic’s first segment is a kebab-case domain, the others may hold ids; `+` and `#` belong to filters, never to a published topic. `prefix` (`MQTT_JS_PREFIX`) is a first segment on the wire only (`prod/devices/b-17/telemetry`), so environments share a broker. The mistakes are developer errors before anything is sent: a wildcard in a published topic or a domain of another form (`bikeDevices/b-17/telemetry`), both `A topic is <domain>/<segment>/..., the domain in kebab-case, without + or #`, and a data version that is no positive integer (`The data version 0 on MQTT main must be a positive integer`). A filter or a topic template may be given by its policy (`MessagingPolicy` of `@leyyo/core`): a subscriber outside its readers fails at the start. The topics received and published are never reported to the hooks, since a topic may name a device.',
    examples: [
      {
        id: 'mqtt-checks',
        title: 'Make every bike at Moda beep, the wrong way',
        intro:
          'A developer wanted every bike at the Moda station to beep at once and published to a filter. MQTT servers differ on what they do with that; the service refuses it before anything is sent. The right way is one command per bike, or a topic the bikes of a station subscribe to.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [MqttHost], setup: () => { MqttMemory.configure({}).attach(); } }); // hide
// src/stations/station.service.ts
try {
  await mqtts.get().publish('devices/+/commands', { data: { action: 'beep' } });
} catch (e) {
  out('message', (e as Error).message);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Topics by convention; nothing refuses a wildcard in a publish until the broker does.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a connection, and one it can run without',
    summary:
      "Every driver maps its library’s answers to the same classes: a server that cannot be reached, or a failed ping, is `MqttUnavailableError` (503) and marks the connection down; a message over the server’s packet limit `MqttMessageTooLargeError` (413); a message or a filter the server refused `MqttPublishRefusedError` or `MqttSubscriptionRefusedError` (403); a quota `MqttQuotaError` (429); an acknowledgement that did not come in time `MqttTimeoutError` (504); refused credentials `MqttAuthenticationError` (the CONNACK codes 4, 5, 0x86, 0x87, 0x8C).\n\n**An optional connection.** `.optional()` lets the service start without the connection: its subscribers subscribe once it is back, through the restore of the connection (`ConnectionSpec.restore` of the core, on the providers page), run each time it is back and again with backoff (1 s doubling up to 30 s) while one fails to subscribe, whatever the error; a refused subscription (403) is tried again without a cap, at most every 30 s. Until all are subscribed the health check is `DOWN`, with the waiting classes in `waiting` and `connection: 'restoring'`, which is what tells an operator; only a developer error (`leyyo.mqtt.duplicate-filter`) drops a subscriber, logged as `error`.\n\n**Persistent sessions.** A persistent session (`clean: false`) keeps its subscriptions on the server with the messages queued for them while the service is away. MQTT 5 ends a session without an expiry when its connection closes, so the MQTT.js driver sends one with the CONNECT of a persistent session: `sessionExpirySeconds` (`MQTT_JS_SESSION_EXPIRY_SECONDS`, read at every connect), else `properties.sessionExpiryInterval` of `.native(...)`, else one day (86 400); past it the server drops the session and its queued messages, so a service away longer starts afresh. MQTT 3.1.1 has no expiry (the server keeps the session as long as it wants), and a clean session sends none.\n\n**The queue at connect.** The server sends the queue of a persistent session as soon as the connection opens, for every filter at once, so the subscribers are registered on their connection before it opens, and stay registered while it is down or waits to subscribe again: each queued message finds its handler and is acknowledged only once it was handled. On MQTT 5 the subscription identifier of a subscriber comes from its filters (a hash of them with the prefix and the shared group, the same in every process), so a deploy that adds, removes or reorders subscribers leaves the others’ identifiers as they were, and the messages queued before it still name their subscribers; a message whose identifier names no subscriber that matches it goes to every subscriber whose filter matches, never acknowledged without a handler (at worst twice to one, as at-least-once allows). Subscribers held back at start (`listeners: false`, `MQTT_LISTENERS=off`) are not there when the queue comes, so a connection with held-back subscribers and a persistent session stops the start with `leyyo.mqtt.persistent-held-back`: use a clean session, or let the listeners start at bootstrap. A driver built on another connection speaks the area’s errors too: `connect` of `@leyyo/mqtt-aedes-redis` against a server that is away fails with `MqttUnavailableError`, never with the error of the cache connection below it or of the library, so one `catch` covers every driver.",
    examples: [
      {
        id: 'mqtt-errors',
        title: 'Unlock a bike while the broker is unreachable',
        intro:
          'A rider tapped “unlock” while the MQTT broker was being restarted. The app spun until it timed out, and the rider tapped again and again. Now the service says at once that the bike cannot be reached, logs it, and the app shows “try again in a moment” (503). The connection is closed by hand here (hidden) to stand for the restart.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { MqttHost, MqttUnavailableError, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [MqttHost], setup: () => { MqttMemory.configure({}).attach(); } }); // hide
await mqtts.get().publish('devices/b-1/commands', { data: { action: 'ping' } }); // hide
await mqtts.get().close(); // hide
const log = logger.named('velo.rentals');

// src/rentals/unlock.service.ts
async function unlock(bikeId: string): Promise<void> {
  try {
    await mqtts.get().publish(\`devices/\${bikeId}/commands\`, { data: { action: 'unlock' } });
  } catch (e) {
    if (e instanceof MqttUnavailableError) log.warn('unlock not sent: the broker is unreachable', { bikeId });
    throw e; // a ServiceUnavailableError: the route answers 503
  }
}

try {
  await unlock('b-17');
} catch (e) {
  out('message', (e as MqttUnavailableError).message); // what the 503 answer says
}
await app.stop(); // hide
for (const line of app.logs) if (!['leyyo.core.Lifecycle', 'leyyo.core.ProviderPool'].includes(line.logger)) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
      {
        id: 'mqtt-optional',
        title: 'A device connection the service can run without, and a session that waits',
        intro:
          'The fleet service must start even when the broker is down, and must not lose the readings sent while it was away for a deploy. A persistent session keeps its subscriptions and the queued messages on the server.',
        kind: 'code',
        code: `// src/main.ts
import { MQTT_JS_CONFIG, MqttJs } from '@leyyo/mqtt-js';

MqttJs.named('devices').configure(MQTT_JS_CONFIG).optional().attach();
// MQTT_JS_DEVICES_CLEAN=false: a persistent session keeps the subscriptions and the queued messages on the server
// MQTT_JS_DEVICES_SESSION_EXPIRY_SECONDS=604800: for a week after the connection closed (MQTT 5; one day by default)
// the subscribers are registered before the connection opens, so each queued reading finds its handler`,
      },
      {
        id: 'mqtt-persistent-held-back',
        title: 'A canary that holds its listeners back on a persistent session',
        intro:
          'The canary pod of the fleet service was to warm up before taking telemetry, so its listeners were held back until `mqttSubscribers.start(...)`. But the devices connection keeps a persistent session: the server would send the readings queued for it the moment the connection opened, with no handler there yet, and they would be acknowledged and lost. The start stops instead and says what to change. Nothing listens on port 1 here; the start stops before any connection opens.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Input, Output } from '@leyyo/core';
import { MqttHost, MqttSubscriber, OnTopic } from '@leyyo/mqtt';
import { MqttJs } from '@leyyo/mqtt-js';
import { testKit } from '@leyyo/test'; // hide

// src/devices/telemetry.subscriber.ts
@MqttSubscriber({ mqtt: 'devices' })
class TelemetrySubscriber {
  @OnTopic('devices/+/telemetry', { qos: 1 })
  @Input('string')
  @Output('undefined')
  async received(reading: string): Promise<void> {
    void reading; // stored by the telemetry writer
  }
}

// src/main.ts of the canary: MQTT_JS_DEVICES_CLEAN=false, MQTT_JS_DEVICES_LISTENERS=off
MqttJs.named('devices').configure({ url: 'mqtt://127.0.0.1:1', clean: false, listeners: false }).attach();

try {
  // the start: MqttHost compiles the subscribers before any connection opens
  await testKit.app({ classes: [MqttHost, TelemetrySubscriber] }); // hide
} catch (e) {
  if (e instanceof DeveloperError) out(e.code, e.message);
}`,
      },
    ],
    nest: 'The CONNACK codes and errors of the client, mapped by hand.',
  },
  {
    id: 'drivers',
    principles: ['12f-3'],
    level: 'scale',
    label: 'The drivers',
    summary:
      'MQTT.js speaks MQTT 3.1.1 and 5 over TCP, TLS and WebSocket to any broker (Mosquitto, EMQX, HiveMQ, a broker of the cloud); `@leyyo/mqtt-aws` speaks to AWS IoT Core on aws-crt, with X.509 certificates, SigV4 (the credentials of `@leyyo/cloud-aws`) or a custom authorizer; Aedes is the broker inside the process. Every driver takes the same options (`prefix`, `handlerTimeoutMs`, `handlerGraceMs`, `maxPending`, `callTimeoutMs`, `isBaggageTrusted`), and a connection named other than `main` reads `MQTT_JS_{NAME}_*`.',
    examples: [
      {
        id: 'mqtt-drivers',
        title: 'The setup line, per broker',
        intro:
          'Velo’s own bikes talk to an EMQX cluster, the scooters of a partner to AWS IoT Core, and the shop in Bozcaada runs its own broker. The subscribers and publishers never change; only `main.ts` does.',
        kind: 'code',
        code: `// src/main.ts
import { MQTT_JS_CONFIG, MqttJs } from '@leyyo/mqtt-js';
import { MQTT_AWS_CONFIG, MqttAws } from '@leyyo/mqtt-aws';
import { AedesProvider } from '@leyyo/mqtt-aedes';

MqttJs.named('devices').configure(MQTT_JS_CONFIG).attach(); // MQTT_JS_DEVICES_URL=mqtts://broker:8883, _CLIENT_ID, _USERNAME, _PASSWORD
MqttAws.named('iot').configure(MQTT_AWS_CONFIG).attach(); // AWS IoT Core: an X.509 certificate, SigV4 or an authorizer
AedesProvider.create().aedes({ authenticate, authorizePublish, authorizeSubscribe }).broker({ port: 1883 }).attach(); // a broker in the process

@MqttSubscriber({ mqtt: 'iot' }) // a subscriber of another connection than main
class FleetSubscriber { /* ... */ }`,
      },
    ],
    nest: 'One MQTT transport, its options written by hand; AWS IoT through its SDK beside it.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      '`connectionScope` of the options (`MqttConnectionScope`, a literal whose values `MqttConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when the connection is eager or a subscriber uses it, else on its first publish) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `mqtt.connectionScope` tells the scope, once the config is loaded for a connection that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (`MqttJs`, `MqttAws` and `MqttMemory`); `request` on one is the developer error `leyyo.mqtt.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when it opens. A connection of the `request` scope never opens at start, also on a driver that opens at start by default (`MqttMemory`): `eager: true` in its options, or `MQTT_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.mqtt.eager-request`, at `.attach()` for options in code or at start for a config, and `MQTT_EAGER=true` fails the start with it too while such connection is attached. A subscriber is refused on a connection of the `request` scope: the start fails with the developer error `leyyo.mqtt.request-inbound`, for a held or a lazy subscriber too, since a subscriber holds its subscription open for the life of the process while a client of that scope closes with its request. MQTT has no push mode, so a connection of the `request` scope only publishes. A direct `mqtt.subscribe(...)` on such a connection throws the same developer error, `leyyo.mqtt.request-inbound`, for the same reason.',
    examples: [
      {
        id: 'mqtt-connection-scope',
        title: 'The bike locks connection with one client per request, refused',
        intro:
          'The connection to the bike locks is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it, before any other check of the scope (`eager-request`, `request-inbound`) is asked.',
        source: 'mqtt-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { MqttConnectionScopeItems, MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', MqttConnectionScopeItems);
const app = await testKit.app({ classes: [MqttHost], setup: () => { MqttMemory.configure({}).attach(); } }); // hide
out('connectionScope', mqtts.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => MqttMemory.create('edge').configure({ connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'An MQTT client made in a provider lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`MqttHost` gives every connection a non-critical health check, `mqtt-<name>` (`UP` with `connection: 'idle'` before it opens, held subscribers as `held`; `MQTT_LISTENERS=off` holds them back until `mqttSubscribers.start(...)`, refused on a connection with a persistent session), and `mqttMetrics` counts the messages received by filter and their durations, never by topic, which may name a device. A hook (`mqtts.hook(...)`) is told when a connection opens and closes, and which endpoints it declares and observes: a subscriber’s filter with its QoS and group, a publisher by the template of its topic, never a concrete topic. With a tracer plugged into the core (`@leyyo/app-otel`), every message a subscriber handles runs in a span `process <filter>` (a `CONSUMER` span), named after the filter of the subscription that matched (`meters/+/reading`), not the topic, so the span names stay few; the subscriber method’s span (`INTERNAL`) is its child, and the lines written after the handler carry the trace ids. The span ends with `messaging.system` (`mqtt`), `messaging.destination.name` (the filter), `messaging.consumer.group.name` for a shared group, `ctx.kind` and `ctx.correlationId`; the topic, which may name a device, is no attribute. Without a tracer nothing is started.\n\n**The subscribers at the health check.** Past the ping the check lists the subscribers of the pod (`mqtt.subscribers()`) with their status: `running`, `starting`, `paused` or `down`. A `down` subscriber makes the check `DOWN`; the check is not critical, so the service turns `DEGRADED` and keeps its traffic.\n\n**The broker at the health check.** A broker inside the process has a non-critical check of its own, `mqtt-broker-<name>` (`aedes` by default): it fails with `MqttUnavailableError` while the broker does not listen, and a clustered one answers `DOWN` with the state of its Redis connections while it has lost Redis, so the service is `DEGRADED`.",
    examples: [
      {
        id: 'mqtt-operations',
        title: 'A log line when a connection opens and closes',
        intro:
          'Operations asked for one line in the log when each MQTT connection opens and closes, with the options it runs with. A hook on the area, attached in `main.ts` before the start. The options are reported, never a device’s topic.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const log = logger.named('velo.ops');

// src/main.ts
mqtts.hook({
  opened: (e) => log.info('mqtt opened', { name: e.name, tech: e.tech, options: e.fields }),
  closed: (e) => log.info('mqtt closed', { name: e.name }),
});
const app = await testKit.app({ classes: [MqttHost], setup: () => { MqttMemory.configure({ prefix: 'prod' }).attach(); } }); // hide
// the memory driver opens at the start; one of a server with no subscribers would open here, at its first publish
await mqtts.get().publish('devices/b-17/commands', { data: { action: 'ping' } });
await app.stop(); // hide
for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`,
      },
    ],
    nest: 'Health indicators and metrics written per client.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A broker client the platform has no driver for gets one by extending `MqttBase`, with a setup of `MqttSetup`: the driver opens and closes its client, publishes an outgoing message (`MqttWireOutgoing`: topic, payload, QoS, retain, properties), subscribes and unsubscribes filters (`MqttWireFilter`) and hands the incoming messages (`MqttWireIncoming`) to the base with a way to acknowledge them, pings the server and maps its library’s answers (`errorClassOf`); it says whether it carries properties (`hasProperties`). A broker inside the process is a provider of the `mqtt-broker` area (`MqttBrokerProvider`). The base gives the rest: the topic and filter checks, formats, the correlation id and baggage, acknowledgements after the handler, `maxPending`, handler timeouts, subscribers and publishers, metrics, health and hooks. `mqttSuite` of `@leyyo/mqtt-testing` is the shared suite every driver passes (`@leyyo/mqtt/testing` keeps only `MqttMemory` and loads without Vitest). A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor the area’s key decides: `false` on `MqttBase`, `true` on `MqttMemory`, which opens nothing real.',
    examples: [
      {
        id: 'mqtt-own-driver',
        title: 'The shape of a driver',
        intro:
          'A lock vendor ships its own MQTT client library with a proprietary sign-in, and Velo must use it. What the driver writes; `MqttMemory` is a complete one to read.',
        kind: 'code',
        code: `// src/mqtt-acme.ts
import { MqttBase, type MqttSetup, MqttUnavailableError, type MqttErrorClass, type MqttWireFilter, type MqttWireOutgoing } from '@leyyo/mqtt';

export class MqttAcme extends MqttBase<AcmeClient, MqttAcmeOptions> {
  static create(name?: string): MqttSetup<MqttAcme, MqttAcmeOptions> { /* the setup */ }
  override readonly hasProperties = true; // MQTT 5
  protected async open(): Promise<AcmeClient> { /* connect, from this.options(); client.on('message', (m) => this.receive(m)) */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close, without unsubscribing */ }
  protected async send(client: AcmeClient, message: MqttWireOutgoing): Promise<void> { /* publish, wait for the PUBACK */ }
  protected async addFilters(client: AcmeClient, filters: readonly MqttWireFilter[]): Promise<void> { /* SUBSCRIBE */ }
  protected errorClassOf(e: unknown): MqttErrorClass | undefined {
    return isConnectionLost(e) ? MqttUnavailableError : undefined;
  }
}

// test/acme.test.ts (mqttSuite of @leyyo/mqtt-testing)
mqttSuite(3, () => MqttAcme.create().configure({ url: process.env.MQTT_ACME_URL! }));`,
      },
    ],
    nest: 'A custom transport strategy for the client.',
  },
];

/** The setup of a connection, the same for every driver. */
export const MQTT_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes:
      'required, once: the options, or the config (FQN, class or arrow), read when the connection opens',
  },
  { method: '.native(options)', takes: 'once: the library’s own options; Leyyo’s win over them' },
  {
    method: '.optional()',
    takes:
      'once: the service starts without it; its subscribers subscribe once it is back, tried again until all are',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap with a subscriber or `eager` (the memory driver by default), else on its first publish',
  },
];

/** The options every driver has, with their defaults. */
export const MQTT_OPTIONS: readonly { option: string; does: string }[] = [
  { option: 'prefix', does: 'a first segment on the wire only, per environment' },
  {
    option: 'handlerTimeoutMs',
    does: '60000; one message of a handler, its signal aborted after it',
  },
  {
    option: 'handlerGraceMs',
    does: '5 % of the timeout, at least 1000; the wait for a handler to end',
  },
  {
    option: 'maxPending',
    does: '1000; the messages a subscriber holds, one more is dropped and acknowledged',
  },
  { option: 'callTimeoutMs', does: '120000, `0` for none; one call of the connection' },
  {
    option: 'isBaggageTrusted',
    does: 'whether subscribers take the `propagate` context fields from a device',
  },
];

/** What a connection does. */
export const MQTT_MEMBERS: readonly { member: string; does: string }[] = [
  { member: 'mqtts.get(name?)', does: 'the connection of the name (`main` without one)' },
  {
    member: 'publish(topic, { data, format, qos, retain, dataVersion, headers })',
    does: 'sends a message; QoS 1 by default',
  },
  {
    member: 'subscribe({ filters, handler, qos, group, format, handlerTimeoutMs, reason })',
    does: 'listens to filters (`+`, `#`), shared with `group`; answers a subscription to `stop()`',
  },
  { member: 'clearRetained(topic)', does: 'removes the retained message of a topic' },
  { member: 'drain()', does: 'waits for the messages received so far' },
  {
    member: 'declare(target)',
    does: 'declares a publisher before its first message, for the endpoints',
  },
  { member: 'ping()', does: 'the health check' },
];
