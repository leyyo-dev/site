/**
 * The MQTT page (`/mqtt/`), in four parts: a connection, topics and filters, subscribers
 * and publishers, retained messages, shared subscriptions; payload formats and MQTT 3.1.1, a broker
 * inside the process, a handler that takes too long, a flood of devices, topic checks, the errors
 * and an optional connection, the drivers, health and hooks; a driver of your own. The examples run
 * on `MqttMemory` of `@leyyo/mqtt/testing`, and one on Aedes and MQTT.js over TCP in the process
 * (nothing to install). Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate mqtt` (`commands/examples.cjs`); its outputs go into
 * `mqtt.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const MQTT_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A connection, topics and filters',
    summary:
      "MQTT is the protocol of devices: bikes, locks and chargers send their readings and take their commands over a light connection that survives a bad network. A connection is set up once in `main.ts` with its driver, `MqttJs.named('devices').configure(MQTT_JS_CONFIG).attach()`; `MqttHost` opens it at the start and closes it at the end. Topics are MQTT topics separated by `/`, a kebab-case domain first and ids after it (`devices/b-17/telemetry`); a filter takes `+` for one segment and `#` for the rest. `publish(topic, { data, qos })` sends, QoS 1 by default; `subscribe({ filters, handler })` listens, and a message is acknowledged once its handler ran, so a crash in between has it sent again. Payloads are JSON by default.",
    examples: [
      {
        id: 'mqtt-connect',
        title: 'Two bikes send their telemetry',
        intro:
          'The memory server here; the same code runs on MQTT.js against any broker and on AWS IoT Core.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [MqttHost],
  setup: () => {
    MqttMemory.configure({}).attach(); // main.ts: MqttJs.named('devices').configure(MQTT_JS_CONFIG).attach()
  },
});
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const mqtt = mqtts.get();
const readings: unknown[] = [];
await mqtt.subscribe({
  filters: 'devices/+/telemetry',
  handler: async (m) => void readings.push({ topic: m.topic, filter: m.filter, data: m.data, qos: m.qos }),
});
await mqtt.publish('devices/b-17/telemetry', { data: { battery: 81, lat: 40.99, lng: 29.03 } });
await mqtt.publish('devices/b-21/telemetry', { data: { battery: 64, lat: 40.98, lng: 29.04 }, qos: 0 });
await mqtt.publish('devices/b-17/status', { data: { lock: 'closed' } }); // no filter matches
await until(() => readings.length === 2);
out('received', readings);
await app.stop();`,
      },
    ],
    nest: "The MQTT transport of `@nestjs/microservices` with `@MessagePattern('devices/+/telemetry')`; QoS, retained messages and shared subscriptions through the client’s own options.",
  },
  {
    id: 'subscribers',
    principles: ['inversion-of-control'],
    level: 'beginner',
    label: 'Subscribers and publishers',
    summary:
      'The declarative side: an `@MqttSubscriber` class handles filters with its `@OnTopic` methods, through the handler pipeline of the core (`@Input` checks what a device sent; the message is in `ctx.get(MQTT_MESSAGE)`); an `@MqttPublisher` class sends with its `@PublishTopic` methods, whose topic is a template filled from `options.params` (`devices/{deviceId}/commands`) and whose data is checked before it leaves, by `@Input` or, without it, against the method’s input recorded in `types.json` by `leyyo gen`: data that does not fit is a `ValidationError`, and nothing is sent. A message comes from outside the service, so its handler runs in a context of kind `mqtt` and its writes follow the field rules like those of an HTTP call. Without `mqtt` in the decorator a class uses the connection `main`.',
    examples: [
      {
        id: 'mqtt-subscribers',
        title: 'A low battery opens a lock command',
        intro:
          'The subscriber hears the telemetry; the publisher sends a command to the bike named in the topic.',
        kind: 'run',
        logs: false,
        code: `import { Field, Inject, Input, Output, type HandlerContext } from '@leyyo/core';
import { MQTT_MESSAGE, MqttHost, MqttPublisher, MqttSubscriber, OnTopic, PublishTopic, mqtts, publishedTopic, type PublishTopicOptions } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { testKit } from '@leyyo/test';

class TelemetryDto {
  @Field('leyyo.core.Integer') battery!: number;
}
class CommandDto {
  @Field("'lock' | 'unlock' | 'beep'") action!: 'lock' | 'unlock' | 'beep';
}
const commands: unknown[] = [];

@MqttPublisher()
class CommandPublisher {
  @PublishTopic('devices/{deviceId}/commands', { qos: 1 })
  @Input(CommandDto)
  send(data: CommandDto, options: PublishTopicOptions): Promise<void> {
    return publishedTopic(data, options); // replaced by @MqttPublisher
  }
}

@MqttSubscriber()
class TelemetrySubscriber {
  @Inject(CommandPublisher) accessor publisher!: CommandPublisher;

  @OnTopic('devices/+/telemetry')
  @Input(TelemetryDto)
  @Output('undefined')
  async received(data: TelemetryDto, ctx: HandlerContext): Promise<void> {
    const deviceId = ctx.get(MQTT_MESSAGE).topic.split('/')[1] ?? '';
    if (data.battery < 15) await this.publisher.send({ action: 'lock' }, { params: { deviceId } });
  }
}

const app = await testKit.app({ classes: [MqttHost, TelemetrySubscriber, CommandPublisher], setup: () => void MqttMemory.configure({}).attach() });
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
await mqtts.get().subscribe({ filters: 'devices/+/commands', handler: async (m) => void commands.push({ topic: m.topic, data: m.data }) });
await mqtts.get().publish('devices/b-17/telemetry', { data: { battery: 9 } });
await mqtts.get().publish('devices/b-21/telemetry', { data: { battery: 70 } });
await until(() => commands.length === 1);
await new Promise((r) => setTimeout(r, 30));
out('commands sent', commands);
await app.stop();`,
      },
    ],
    nest: '`@MessagePattern` handlers and `ClientProxy.emit(...)`; topics with ids built by hand, the data checked only if a pipe is bound.',
  },
  {
    id: 'retained',
    level: 'beginner',
    label: 'Retained messages and shared subscriptions',
    summary:
      '`retain: true` keeps the last message of a topic on the server for every new subscriber: a dashboard that opens now sees the last state of each bike at once, without waiting for the next reading. `clearRetained(topic)` removes it; a message with an empty payload never reaches a handler. A shared subscription, `group` (`$share/<group>/...` on the wire), spreads the messages of a filter over the subscribers of the group, so the pods of a service share the telemetry instead of each storing every reading.',
    examples: [
      {
        id: 'mqtt-retained',
        title: 'The last state, for a dashboard that opens late',
        intro: 'The state is retained before the dashboard subscribes; then it is cleared.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [MqttHost], setup: () => void MqttMemory.configure({}).attach() });
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const mqtt = mqtts.get();
await mqtt.publish('devices/b-17/state', { data: { lock: 'closed', battery: 81 }, retain: true });
const dashboard: unknown[] = [];
const sub = await mqtt.subscribe({ filters: 'devices/+/state', handler: async (m) => void dashboard.push({ topic: m.topic, data: m.data, isRetained: m.isRetained }) });
await until(() => dashboard.length === 1);
out('the dashboard opens and sees', dashboard);
await sub.stop();
await mqtt.clearRetained('devices/b-17/state');
const later: unknown[] = [];
await mqtt.subscribe({ filters: 'devices/+/state', handler: async (m) => void later.push(m.topic) });
await new Promise((r) => setTimeout(r, 50));
out('after clearRetained, a new dashboard sees', later);
await app.stop();`,
      },
    ],
    nest: 'Options of the MQTT client (`retain`, `$share/...` topics) written by hand.',
  },
  {
    id: 'formats',
    level: 'expert',
    label: 'Payload formats, and MQTT 3.1.1',
    summary:
      "Devices often send what they can: a line of text, a few packed bytes. `format: 'text'` reads and writes strings, `format: 'binary'` bytes, JSON by default. On MQTT 5 the correlation id, the data version, own headers and the context fields marked `propagate` travel as user properties, and the subscriber takes the correlation id back; the baggage only from trusted publishers (`isBaggageTrusted`), since a device could set any context field. On MQTT 3.1.1 (`hasProperties` false) nothing travels beside the payload, and own headers are refused instead of lost.",
    examples: [
      {
        id: 'mqtt-formats',
        title: 'A charger that speaks text, a lock that speaks bytes',
        intro: 'The second connection acts as MQTT 3.1.1 (`hasProperties: false`).',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [MqttHost],
  setup: () => {
    MqttMemory.configure({}).attach();
    MqttMemory.named('legacy').configure({ hasProperties: false }).attach();
  },
});
const until = async (check: () => boolean) => { for (let i = 0; i < 200 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const mqtt = mqtts.get();
const got: unknown[] = [];
await mqtt.subscribe({ filters: 'chargers/+/status', format: 'text', handler: async (m) => void got.push({ text: m.data }) });
await mqtt.subscribe({ filters: 'locks/+/state', format: 'binary', handler: async (m) => void got.push({ bytes: [...(m.data as Uint8Array)] }) });
await mqtt.publish('chargers/c-3/status', { data: 'CHARGING 64%', format: 'text' });
await mqtt.publish('locks/l-9/state', { data: new Uint8Array([0x01, 0x51]), format: 'binary' });
await until(() => got.length === 2);
out('received', got);
try {
  await mqtts.get('legacy').publish('devices/b-17/telemetry', { data: {}, headers: { 'shop-id': 'kadikoy' } });
} catch (e) {
  out('own headers on MQTT 3.1.1', { error: (e as Error).name, message: (e as Error).message });
}
await app.stop();`,
      },
    ],
    nest: 'Buffers parsed by hand; MQTT 5 properties through the client’s own options.',
  },
  {
    id: 'broker',
    level: 'expert',
    label: 'A broker inside the process',
    summary:
      'A service may be the broker itself: for a few hundred devices in a shop, or for tests, an MQTT broker in the process saves a server. The `mqtt-broker` area holds one provider, `AedesProvider` of `@leyyo/mqtt-aedes` (MQTT 3.1.1 over TCP); `MqttBrokerHost` starts it before the connections open and closes it after them. `.broker({ port, host, isAnonymousAllowed })` takes the Leyyo options (port 0 picks a free one), `.aedes(...)` the hooks of Aedes (`authenticate`, `authorizePublish`, `authorizeSubscribe`); a broker without authentication is refused unless it says it allows anonymous clients.',
    examples: [
      {
        id: 'mqtt-broker',
        title: 'A device and the service, over TCP, in one process',
        intro:
          'Aedes on a free port; two MQTT.js connections reach it as a device and as the service would.',
        kind: 'run',
        logs: false,
        code: `import { MqttBrokerHost, MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { AedesProvider } from '@leyyo/mqtt-aedes';
import { MqttJs } from '@leyyo/mqtt-js';
import { testKit } from '@leyyo/test';

let broker: AedesProvider | undefined;
const app = await testKit.app({
  classes: [MqttBrokerHost, MqttHost],
  setup: () => {
    broker = AedesProvider.create().broker({ port: 0, isAnonymousAllowed: true }).attach(); // a test: no authentication
    MqttMemory.configure({}).attach(); // main, unused here
  },
});
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
const url = \`mqtt://127.0.0.1:\${broker?.address?.port}\`;
const service = MqttJs.create('service').configure({ url, clientId: 'fleet-service', protocolVersion: 4 }).attach();
const device = MqttJs.create('device').configure({ url, clientId: 'bike-b-17', protocolVersion: 4 }).attach();
await service.connect();
await device.connect();
const heard: unknown[] = [];
await mqtts.get('service').subscribe({ filters: 'devices/+/telemetry', handler: async (m) => void heard.push({ topic: m.topic, data: m.data }) });
await mqtts.get('device').publish('devices/b-17/telemetry', { data: { battery: 77 } });
await until(() => heard.length === 1);
out('the service heard, over TCP', heard);
await device.close();
await service.close();
await app.stop();`,
      },
    ],
    nest: 'Aedes or Mosca started by hand beside the application, outside its lifecycle.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts', 'graceful-degradation'],
    level: 'expert',
    label: 'At least once, a handler that takes too long, a flood of devices',
    summary:
      'A message is acknowledged once its handler ran, also when it failed (logged): at least once, since a message acknowledged when it is only queued would be lost when the process dies; so a handler is idempotent. The messages of one subscription are handled one after the other. A handler takes at most `handlerTimeoutMs` (60 s) with one message: its signal (the second argument of the handler) aborts, the subscriber waits `handlerGraceMs` for it to end, and the message counts as failed and is acknowledged. A `stop()` aborts the signals with `MqttUnavailableError` and still acknowledges; after a `close()` a message whose aborted handler failed is not acknowledged and comes again in the next session; a pause aborts nothing. A subscriber holds at most `maxPending` messages (1000); one past it is dropped and acknowledged, counted `dropped`, so a flood of devices never grows the memory without end. `callTimeoutMs` (2 minutes) bounds every call of the connection itself.',
    examples: [
      {
        id: 'mqtt-timeouts',
        title: 'A stuck write, and a burst of readings',
        intro: '`handlerTimeoutMs` 50 and `maxPending` 3 here.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [MqttHost],
  setup: () => void MqttMemory.configure({ handlerTimeoutMs: 50, handlerGraceMs: 0, maxPending: 3 }).attach(), // MQTT_JS_HANDLER_TIMEOUT_MS, MQTT_JS_MAX_PENDING
});
const mqtt = mqtts.get();
const done: number[] = [];
await mqtt.subscribe({
  filters: 'bikes/+/readings',
  handler: async (m, signal) => {
    const n = (m.data as { n: number }).n;
    if (n === 1) await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })); // stuck, honours its signal
    done.push(n);
  },
});
for (let n = 1; n <= 8; n++) await mqtt.publish('bikes/b-17/readings', { data: { n } });
await mqtt.drain();
out('handled after the stuck one', done);
out('dropped by maxPending', 8 - 1 - done.length);
await app.stop();`,
      },
    ],
    nest: 'No limit and no bound: a stuck handler holds the subscription, a flood fills the memory.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Topic checks and policies',
    summary:
      'A topic’s first segment is a kebab-case domain, the others may hold ids; `+` and `#` belong to filters, never to a published topic. `prefix` (`MQTT_JS_PREFIX`) is a first segment on the wire only (`prod/devices/b-17/telemetry`), so environments share a broker. The mistakes are developer errors before anything is sent: a wildcard in a published topic, a domain of another form, a data version that is no positive integer. A filter or a topic template may be given by its policy (`MessagingPolicy` of `@leyyo/core`): a subscriber outside its readers fails at the start. The topics received and published are never reported to the hooks, since a topic may name a device.',
    examples: [
      {
        id: 'mqtt-checks',
        title: 'Topics that are not topics',
        intro: 'Each answers a developer error.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [MqttHost], setup: () => void MqttMemory.configure({}).attach() });
const mqtt = mqtts.get();
const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    out(what, { error: (e as Error).name, message: (e as Error).message });
  }
};
await failure('a wildcard in a published topic', () => mqtt.publish('devices/+/commands', { data: {} }));
await failure('a domain in camel case', () => mqtt.publish('bikeDevices/b-17/telemetry', { data: {} }));
await failure('a data version of 0', () => mqtt.publish('devices/b-17/telemetry', { data: {}, dataVersion: 0 }));
await app.stop();`,
      },
    ],
    nest: 'Topics by convention; nothing refuses a wildcard in a publish until the broker does.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a connection, and one it can run without',
    summary:
      'Every driver maps its library’s answers to the same classes: a server that cannot be reached, or a failed ping, is `MqttUnavailableError` (503) and marks the connection down; a message over the server’s packet limit `MqttMessageTooLargeError` (413); a message or a filter the server refused `MqttPublishRefusedError` or `MqttSubscriptionRefusedError` (403); a quota `MqttQuotaError` (429); an acknowledgement that did not come in time `MqttTimeoutError` (504); refused credentials `MqttAuthenticationError` (the CONNACK codes 4, 5, 0x86, 0x87, 0x8C). `.optional()` lets the service start without the connection. A persistent session (`clean: false`) keeps its subscriptions on the server with the messages queued for them while the service is away. MQTT 5 ends a session without an expiry when its connection closes, so the MQTT.js driver sends one with the CONNECT of a persistent session: `sessionExpirySeconds` (`MQTT_JS_SESSION_EXPIRY_SECONDS`, read at every connect), else `properties.sessionExpiryInterval` of `.native(...)`, else one day (86 400); past it the server drops the session and its queued messages, so a service away longer starts afresh. MQTT 3.1.1 has no expiry (the server keeps the session as long as it wants), and a clean session sends none.',
    examples: [
      {
        id: 'mqtt-errors',
        title: 'A connection that went away',
        intro: 'The connection is closed by hand to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [MqttHost], setup: () => void MqttMemory.configure({}).attach() });
const mqtt = mqtts.get();
await mqtt.close();
try {
  await mqtt.publish('devices/b-17/commands', { data: { action: 'beep' } });
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('a publish on a lost connection', { error: error.name, status: error.params['$status'], message: error.message });
}
await app.stop();`,
      },
      {
        id: 'mqtt-optional',
        title: 'A connection the service can run without',
        intro: 'Where it is defined, in `main.ts`.',
        kind: 'code',
        code: `import { MQTT_JS_CONFIG, MqttJs } from '@leyyo/mqtt-js';

MqttJs.named('devices').configure(MQTT_JS_CONFIG).optional().attach();
// MQTT_JS_DEVICES_CLEAN=false: a persistent session keeps the subscriptions and the queued messages on the server
// MQTT_JS_DEVICES_SESSION_EXPIRY_SECONDS=604800: for a week after the connection closed (MQTT 5; one day by default)`,
      },
    ],
    nest: 'The CONNACK codes and errors of the client, mapped by hand.',
  },
  {
    id: 'drivers',
    principles: ['12f-3'],
    level: 'expert',
    label: 'The drivers',
    summary:
      'MQTT.js speaks MQTT 3.1.1 and 5 over TCP, TLS and WebSocket to any broker (Mosquitto, EMQX, HiveMQ, a broker of the cloud); `@leyyo/mqtt-aws` speaks to AWS IoT Core on aws-crt, with X.509 certificates, SigV4 (the credentials of `@leyyo/cloud-aws`) or a custom authorizer; Aedes is the broker inside the process. Every driver takes the same options (`prefix`, `handlerTimeoutMs`, `handlerGraceMs`, `maxPending`, `callTimeoutMs`, `isBaggageTrusted`), and a connection named other than `main` reads `MQTT_JS_{NAME}_*`.',
    examples: [
      {
        id: 'mqtt-drivers',
        title: 'The setup line, per broker',
        intro: 'In `main.ts`; the subscribers and publishers do not change.',
        kind: 'code',
        code: `import { MQTT_JS_CONFIG, MqttJs } from '@leyyo/mqtt-js';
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
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`MqttHost` gives every connection a non-critical health check, `mqtt-<name>`, and `mqttMetrics` counts the messages received by filter and their durations, never by topic, which may name a device. A hook (`mqtts.hook(...)`) is told when a connection opens and closes, and which endpoints it declares and observes: a subscriber’s filter with its QoS and group, a publisher by the template of its topic, never a concrete topic.',
    examples: [
      {
        id: 'mqtt-operations',
        title: 'What a hook hears',
        intro: 'A hook on the area, attached before the start.',
        kind: 'run',
        logs: false,
        code: `import { MqttHost, mqtts } from '@leyyo/mqtt';
import { MqttMemory } from '@leyyo/mqtt/testing';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [MqttHost],
  setup: () => {
    mqtts.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, fields: e.fields }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    MqttMemory.configure({ prefix: 'prod' }).attach();
  },
});
await app.stop();
out('the hook heard', heard);`,
      },
    ],
    nest: 'Health indicators and metrics written per client.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A broker client the platform has no driver for gets one by extending `MqttBase`, with a setup of `MqttSetup`: the driver opens and closes its client, publishes an outgoing message (`MqttWireOutgoing`: topic, payload, QoS, retain, properties), subscribes and unsubscribes filters (`MqttWireFilter`) and hands the incoming messages (`MqttWireIncoming`) to the base with a way to acknowledge them, pings the server and maps its library’s answers (`errorClassOf`); it says whether it carries properties (`hasProperties`). A broker inside the process is a provider of the `mqtt-broker` area (`MqttBrokerProvider`). The base gives the rest: the topic and filter checks, formats, the correlation id and baggage, acknowledgements after the handler, `maxPending`, handler timeouts, subscribers and publishers, metrics, health and hooks. `mqttSuite` of `@leyyo/mqtt/testing/suite` is the shared suite every driver passes (`@leyyo/mqtt/testing` keeps only `MqttMemory` and loads without Vitest).',
    examples: [
      {
        id: 'mqtt-own-driver',
        title: 'The shape of a driver',
        intro: 'What a driver writes; `MqttMemory` is a complete one to read.',
        kind: 'code',
        code: `import { MqttBase, MqttSetup, MqttUnavailableError, type MqttErrorClass, type MqttWireFilter, type MqttWireOutgoing } from '@leyyo/mqtt';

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

// test/acme.test.ts (mqttSuite of @leyyo/mqtt/testing/suite)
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
  { method: '.optional()', takes: 'once: the service starts without it' },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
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
