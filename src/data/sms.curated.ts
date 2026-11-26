/**
 * The SMS page (`/sms/`), in four parts: a message and its numbers, the checks, the
 * parts a text takes; senders and their kinds, results per recipient, the drivers and what each
 * provider gets, errors and operations; the clouds and the Turkish providers, a driver of your
 * own. The examples send through `SmsMemory` of `@leyyo/sms/testing`, and through real drivers
 * pointed at a fake provider in the process (`baseUrl`). Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate sms` (`commands/examples.cjs`); its
 * outputs go into `sms.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SMS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'send',
    principles: ['inversion-of-control'],
    level: 'beginner',
    label: 'A message and its numbers',
    summary:
      "An application sends SMS through a named connection of `@leyyo/sms`, whatever the provider: Twilio, Vonage, Netgsm, AWS and the other drivers have the same `send(message)`, setup, lifecycle, health check, metrics and errors. A connection is set up once in `main.ts` (`SmsTwilio.configure(SMS_TWILIO_CONFIG)` reads `SMS_TWILIO_*`), opened at bootstrap by `SmsHost`; a class takes it with `@InjectSms()` (`main`) or `@InjectSms('otp')`, code anywhere with `smses.get(name)`. A message has `to` (one number or a list), `text` or `template`, `from`, `reference` (the caller’s id, sent back in delivery reports), `sendAt`, `validityMs` and `tags`. Numbers are E.164: spaces, `-`, `.` and parentheses are removed (`+1 (202) 555-0142`), a number given twice is sent once, a national number (`05321234567`) is refused. `send` answers a result per recipient. `SmsMemory` of `@leyyo/sms/testing` sends nothing and keeps every message as a driver gets it.",
    examples: [
      {
        id: 'sms-send',
        title: 'A rental is ready',
        intro:
          'Numbers written as people write them, one of them twice; the memory connection shows what every driver gets.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSms, SmsHost, type SmsBase } from '@leyyo/sms';
import { SmsMemory } from '@leyyo/sms/testing';
import { testKit } from '@leyyo/test';

@Injectable()
class RentalNotifier {
  @InjectSms() accessor sms!: SmsBase;

  ready(rental: { id: string; phones: string[] }) {
    return this.sms.send({ to: rental.phones, text: \`Rental \${rental.id} waits at the branch.\`, reference: rental.id, tags: ['rental'] });
  }
}

let memory!: SmsMemory;
const app = await testKit.app({
  classes: [SmsHost, RentalNotifier],
  setup: () => void (memory = SmsMemory.create().configure({ from: 'Velo' }).attach()), // main.ts: SmsTwilio.configure(SMS_TWILIO_CONFIG)
});
const sent = await app.get(RentalNotifier).ready({ id: 'R-1001', phones: ['+90 532 123 45 67', '+1 (202) 555-0142', '+905321234567'] });
out('send answered', sent);
const wire = memory.last!;
out('what a driver gets', { from: wire.from, to: wire.to, text: wire.text, counted: wire.counted, reference: wire.reference });
await app.stop();`,
      },
    ],
    nest: 'No SMS module: each provider’s SDK in a service of its own (`twilio`, `@vonage/server-sdk`), with its own number format and errors.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'beginner',
    label: 'Checked before anything is sent',
    summary:
      'An SMS costs money the moment it leaves, so `send` checks the message first and fails with `SmsInvalidError` (400), `field` naming the part: `to` (no number, a national number, more than 15 digits), `from` (a sender of no kind), `text` and `template` (none or both), `send-at` (a time that is not in the future), `validity`, `reference`, `tags`. A driver whose provider cannot schedule or limit the validity refuses `sendAt` or `validityMs`; what only helps the caller (`reference`, tags) is dropped where a provider has no place for it. There are no retries: a send that failed may have been delivered and would cost twice.',
    examples: [
      {
        id: 'sms-checks',
        title: 'Five messages that never leave',
        intro: 'Each refused with the field it is about.',
        kind: 'run',
        logs: false,
        code: `import { SmsHost } from '@leyyo/sms';
import { SmsMemory } from '@leyyo/sms/testing';
import { testKit } from '@leyyo/test';

let memory!: SmsMemory;
const app = await testKit.app({ classes: [SmsHost], setup: () => void (memory = SmsMemory.create().configure({ from: 'Velo' }).attach()) });
const tries: Record<string, Parameters<SmsMemory['send']>[0]> = {
  'a national number': { to: '05321234567', text: 'Hi' },
  'a sender of no kind': { to: '+905321234567', from: 'Velo Bikes Ltd', text: 'Hi' },
  'a text and a template': { to: '+905321234567', text: 'Hi', template: { id: 'SMS_1' } },
  'a time in the past': { to: '+905321234567', text: 'Hi', sendAt: new Date('2020-01-01T00:00:00Z') },
  'no text at all': { to: '+905321234567' },
};
const refused: Record<string, unknown> = {};
for (const [what, message] of Object.entries(tries)) {
  refused[what] = await memory.send(message).then(() => 'sent', (e: Error & { params: Record<string, unknown> }) => ({ error: e.name, field: e.params['field'] }));
}
out('refused', refused);
out('messages the connection got', memory.sent.length);
await app.stop();`,
      },
    ],
    nest: 'The provider refuses after the call, in its own words.',
  },
  {
    id: 'segments',
    level: 'beginner',
    label: 'The parts a text takes',
    summary:
      'A text is billed by the parts it takes. `smsSegmentTool.of(text)` counts them: GSM-7 when every character is in the default alphabet or its extension table (`€`, `[`, `{` take two septets), 160 septets in one part and 153 in each of more; otherwise UCS-2, 70 UTF-16 code units in one part and 67 in each of more, and a part never splits an extension character or a surrogate pair (3GPP TS 23.038 and 23.040). The national language shift tables are not used, so a Turkish text with `ş`, `ğ` or `ı` counts as UCS-2 here; a provider that uses them (Netgsm, Verimor) answers its own count, which wins in the results. One accented letter can triple the bill, which this shows before a campaign goes out.',
    examples: [
      {
        id: 'sms-segments',
        title: 'Five texts, five bills',
        intro: 'The encoding, the units and the parts of each.',
        kind: 'run',
        logs: false,
        code: `import { smsSegmentTool } from '@leyyo/sms';

const texts = {
  'plain': 'Rental R-1001 waits at the branch.',
  'with a euro sign': 'Your deposit of 20€ is back.',
  '200 plain letters': 'x'.repeat(200),
  'Turkish': 'Kiralamanız şubede sizi bekliyor.',
  'an emoji': 'Ride safe 🚲',
};
out('counted', Object.fromEntries(Object.entries(texts).map(([k, t]) => [k, smsSegmentTool.of(t)])));`,
      },
    ],
    nest: 'No counter; the provider’s bill says it afterwards.',
  },
  {
    id: 'senders',
    level: 'expert',
    label: 'Senders and their kinds',
    summary:
      'The sender (`from`) is one of three kinds, and a driver gets it with its kind: an alphanumeric sender id (`Velo`: 1 to 11 letters, digits and spaces, with a letter), a phone number in E.164, or a short code (3 to 8 digits). It falls back to the connection’s own `from` (`SMS_{DRIVER}_FROM`) and then to the provider’s default sender where it has one; a `from` of the options of no kind stops the connect (`leyyo.sms.wrong-from`). A driver lists the extra characters its provider is known to take in a sender id, `senderChars`, with the source in its README: Verimor `*`, `-` and `.`, Mobildev `.` (a header registered as `VELO A.S`). The base checks the union, so a sender the provider would refuse fails before the call, and an application cannot widen the list. A sender kept at the provider (a Twilio Messaging Service, Huawei’s channel number) is an option of the connection, not `from`: one named connection per sender reference.',
    examples: [
      {
        id: 'sms-senders',
        title: 'Three kinds, and a dot only Verimor takes',
        intro:
          'The memory connection takes the base’s characters; Verimor takes its own extra ones, before any call.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SmsHost } from '@leyyo/sms';
import { SmsMemory } from '@leyyo/sms/testing';
import { SmsVerimor } from '@leyyo/sms-verimor';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

const got: unknown[] = [];
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    got.push(JSON.parse(raw));
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('4470521'); // Verimor answers the campaign id as plain text
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;

let memory!: SmsMemory;
let verimor!: SmsVerimor;
const app = await testKit.app({
  classes: [SmsHost],
  setup: () => {
    FetchProvider.create().attach();
    memory = SmsMemory.create().configure({}).attach();
    verimor = SmsVerimor.named('tr').configure({ username: '908501234567', password: 'secret', baseUrl }).attach();
  },
});
for (const from of ['Velo', '+15550100', '78901']) {
  await memory.send({ to: '+905321234567', from, text: 'Hi' });
  out(from, memory.last!.from);
}
const refusal = (p: Promise<unknown>) => p.then((s) => s, (e: Error & { params: Record<string, unknown> }) => ({ error: e.name, field: e.params['field'] }));
out('VELO A.S through the base alone', await refusal(memory.send({ to: '+905321234567', from: 'VELO A.S', text: 'Hi' })));
out('VELO A.S through Verimor', await refusal(verimor.send({ to: '+905321234567', from: 'VELO A.S', text: 'Merhaba' })));
const body = got[0] as { messages: unknown[]; source_addr: string; username?: string; password?: string };
out('what Verimor got', { ...body, password: '<secret>' });
await app.stop();
fake.close();`,
      },
    ],
    nest: 'The sender is a string passed to the SDK; whether the provider takes it shows after the call.',
  },
  {
    id: 'results',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'Results per recipient',
    summary:
      'A provider may take a message for some recipients and refuse others: a number it cannot reach, a landline, a recipient who opted out. `send` answers `SmsSent` with a result per recipient in the order of `to` (`to`, `isAccepted`, the `messageId` of that recipient, `segments` as the provider bills them, the `reason` of a refusal), the `accepted` and `refused` numbers, and the `messageId` of the whole sending when the provider gives one. When every recipient is refused, `send` fails with `SmsRejectedError`. A driver whose provider takes one number per call (Twilio, Plivo, Telnyx, AWS, Mobildev) sends them through `deliverEach`, four at a time: a number the provider refuses is a refused result, any other error stops the send.',
    examples: [
      {
        id: 'sms-results',
        title: 'Twilio refuses one of three numbers',
        intro:
          'A fake Twilio, one call per number, answering its error 21614 (not a mobile number) for one of them.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { SmsHost, smses } from '@leyyo/sms';
import { SmsTwilio } from '@leyyo/sms-twilio';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

const calls: string[] = [];
let n = 0;
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const form = new URLSearchParams(raw);
    calls.push(\`\${req.method} \${req.url} To=\${form.get('To')} From=\${form.get('From')}\`);
    res.writeHead(form.get('To') === '+12025550199' ? 400 : 201, { 'content-type': 'application/json' });
    res.end(JSON.stringify(form.get('To') === '+12025550199'
      ? { code: 21614, message: "'To' number is not a valid mobile number", status: 400 }
      : { sid: \`SM\${String(++n).padStart(4, '0')}\`, num_segments: '1', status: 'queued' }));
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;

const app = await testKit.app({
  classes: [SmsHost],
  setup: () => {
    FetchProvider.create().attach();
    SmsTwilio.configure({ accountSid: 'AC00000000000000000000000000000000', authToken: 'secret', baseUrl, from: '+15550100' }).attach();
  },
});
const sent = await smses.get().send({ to: ['+12025550142', '+12025550199', '+12025550143'], text: 'Your bike is unlocked.' });
out('calls', calls.sort());
out('results', sent.results);
out('accepted and refused', { accepted: sent.accepted, refused: sent.refused });
await app.stop();
fake.close();`,
      },
    ],
    nest: 'One SDK call per number in a loop of your own; a refused number throws, and the loop decides what the others do.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'Errors, optional connections, health and metrics',
    summary:
      'Whatever the provider answers, the error is one of eight classes: `SmsInvalidError` (400, found before sending), `SmsRejectedError` (422, the provider refused the message), `SmsInvalidNumberError` (422, a number that cannot get an SMS), `SmsAuthenticationError` (refused credentials or sender: a problem of the setup), `SmsQuotaError` (429: a rate, a quota or the balance of the account), `SmsTimeoutError` (504, `callTimeoutMs`, `SMS_CALL_TIMEOUT_MS` 1 minute), `SmsUnavailableError` (503) and `SmsProviderError` (502), the provider’s error as the cause; a driver maps its provider’s codes first and the status after. A connection is required unless `.optional()`: one that cannot open is logged as down and tried again, its sends failing at once with `SmsUnavailableError`. `SmsHost` gives every connection a health check (`sms-<name>`), and `smsMetrics` counts `sms_sent_total{connection, outcome}`, `sms_send_duration_seconds` and `sms_segments_total` (the parts of the accepted recipients), the outcome being `ok`, `partial`, `invalid`, `rejected`, `invalid-number`, `quota`, `timeout`, `unavailable`, `authentication` or `error`; never a number, a text or a tag. `smses.hook(...)` hears connections open and close.',
    examples: [
      {
        id: 'sms-errors',
        title: 'Refused numbers, an empty balance, and a connection that is down',
        intro:
          'The memory connection refusing numbers and failing on demand, and an optional connection that cannot open.',
        kind: 'run',
        logs: false,
        code: `import { SmsHost, SmsQuotaError, SmsUnavailableError, smses } from '@leyyo/sms';
import { SmsMemory } from '@leyyo/sms/testing';
import { testKit } from '@leyyo/test';

let memory!: SmsMemory;
const app = await testKit.app({
  classes: [SmsHost],
  setup: () => {
    memory = SmsMemory.create().configure({ from: 'Velo' }).attach();
    SmsMemory.create('otp').configure({}).optional().attach().failOpen(new SmsUnavailableError({ connection: 'otp', op: 'connect' }));
  },
});
const outcome = (p: Promise<unknown>) => p.then((s) => s, (e: Error) => e.name);
memory.refuseNumbers(['+905321234568']);
const partly = (await memory.send({ to: ['+905321234567', '+905321234568'], text: 'Hi' })) as { accepted: string[]; refused: string[] };
out('one of two refused', { accepted: partly.accepted, refused: partly.refused });
out('every number refused', await outcome(memory.send({ to: '+905321234568', text: 'Hi' })));
memory.failNext(new SmsQuotaError({ connection: 'main', op: 'send' }));
out('the balance ran out', await outcome(memory.send({ to: '+905321234567', text: 'Hi' })));
out('the otp connection', await outcome(smses.get('otp').send({ to: '+905321234567', text: '481 203' })));
await app.stop();`,
      },
    ],
    nest: 'Each SDK throws its own errors; a 21614 of Twilio and an error code of Netgsm are two things to know.',
  },
  {
    id: 'at-a-time',
    principles: ['inversion-of-control'],
    level: 'expert',
    label: 'Sending at a time, whatever the driver',
    summary:
      '`sendAt` asks the provider to schedule a message, and not every provider can (a driver that cannot refuses it with `SmsInvalidError`, `send-at`). `smsSchedule.send(connection, message, options)` of `@leyyo/sms/delayed` schedules it in the application instead, as a delayed job of `@leyyo/delayed` (`SmsSendJob`): at its time the job sends the message through the connection of that name, with whatever driver the connection has then. The options (`SmsScheduleOptions`) are a `runAt` with a zone or a `delayMs`, a `key` and `onExists`, and the `records` the message is about (`recordTies.of(...)` of `@leyyo/delayed-entity`, loaded only then) with `skipWhen`: the message is not sent once they are gone, in the trash or moved on. It answers the delayed job (`ScheduledJob`), cancelled or moved with `delayedJobs`. The message takes no `sendAt` (`leyyo.sms.delayed.send-at`), and an unknown connection is `leyyo.sms.not-found`, both rejected by the promise of `send` (since 0.1.9); the message itself is checked when it is sent, so a wrong number parks the job at once, while an unavailable provider, a quota or a timeout is tried again. Delivery is at least once. `@leyyo/delayed` and `@leyyo/delayed-entity` are optional peers; every pod that runs delayed jobs imports `@leyyo/sms/delayed`, so the job is known there. The delayed jobs page has the rest: the stores, the retries, parking.',
    examples: [
      {
        id: 'sms-at-a-time',
        title: 'A rental reminder in three hours',
        intro:
          'The memory connection and the memory store of delayed jobs; a round runs at a time moved by hand. A national number is accepted when scheduled and refused when sent.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { SmsHost } from '@leyyo/sms';
import { smsSchedule } from '@leyyo/sms/delayed';
import { SmsMemory } from '@leyyo/sms/testing';
import { testKit } from '@leyyo/test';

const HOUR = 60 * 60 * 1000;
const later = (ms: number): Date => new Date(Date.now() + ms); // the time a round runs at

let memory!: SmsMemory;
const app = await testKit.app({
  classes: [SmsHost],
  setup: () => {
    memory = SmsMemory.create().configure({ from: 'Velo' }).attach(); // main.ts: SmsTwilio.configure(SMS_TWILIO_CONFIG)
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
  },
});
const reminder = await smsSchedule.send(
  'main',
  { to: '+90 532 123 45 67', text: 'Your rental R-1001 ends in an hour.', reference: 'R-1001' },
  { delayMs: 3 * HOUR, key: 'rental-end:R-1001' },
);
out('scheduled', reminder.outcome);
const wrong = await smsSchedule.send('main', { to: '0532 123 45 67', text: 'Your rental R-1002 ends in an hour.' }, { delayMs: 3 * HOUR });
out('in one hour', await delayedJobs.runDue(later(HOUR)));
out('in four hours', await delayedJobs.runDue(later(4 * HOUR)));
out('sent', memory.sent.map((m) => ({ to: m.to, text: m.text, reference: m.reference })));
const parked = await delayedJobs.find(wrong.id);
out('the wrong number', { attempt: parked?.attempt, isParked: parked?.parkedAt !== undefined, lastError: parked?.lastError });

const codeOf = async (f: () => Promise<unknown>) => {
  try {
    return await f();
  } catch (e) {
    return e instanceof DeveloperError ? e.code : String(e);
  }
};
out('with its own sendAt', await codeOf(() => smsSchedule.send('main', { to: '+905321234567', text: 'x', sendAt: later(HOUR) }, { delayMs: HOUR })));
out('an unknown connection', await codeOf(() => smsSchedule.send('otp', { to: '+905321234567', text: 'x' }, { delayMs: HOUR })));
await app.stop();`,
      },
    ],
    nest: 'A BullMQ delayed job and a processor that calls the provider’s SDK; a provider’s own schedule (Twilio’s `SendAt`) knows nothing of the records and is cancelled by hand.',
  },
  {
    id: 'providers',
    principles: ['least-privilege'],
    level: 'guru',
    label: 'The clouds, the Turkish providers, and what is not verified',
    summary:
      'The clouds take their credentials from the cloud packages: AWS End User Messaging SMS from `@leyyo/cloud-aws`, Azure Communication Services with an Entra ID token from `@leyyo/cloud-azure`; ACS with its access key, Alibaba Cloud, Tencent Cloud and Huawei Cloud sign their requests with `@leyyo/http-signers` (HMAC, ACS3, TC3, X-WSSE), without the clouds’ SDKs. Alibaba (in mainland China), Tencent and Huawei send only templates the provider approved, and Huawei’s channel number is an option of the connection. The Turkish providers (Netgsm with its token login, İleti Merkezi, Verimor, Mutlucell’s XML gateway, Mobildev’s XML API) take İYS options for commercial messages and answer their own part counts. Every driver has run against a fake of its provider; the runs on real accounts, and what the fakes could only guess (the reason AWS answers for a bad number, ACS’s other codes, the answers of Mutlucell and Verimor, Huawei’s digest form), are still to do. Delivery reports and verification codes (OTP) are planned as their own features, not on the base.',
    examples: [
      {
        id: 'sms-limits',
        title: 'The addresses, regions and limits the drivers know',
        intro:
          'Exported by the packages: the base’s literals and its concurrency of one-number-per-call drivers, then each driver’s regions, sandboxes and the limits a message is checked against before the call.',
        kind: 'run',
        logs: false,
        code: `import { SMS_DEFAULT_NAME, SMS_RECIPIENT_CONCURRENCY, SmsEncodingItems, SmsSenderKindItems } from '@leyyo/sms';
import { SMS_ACS_MAX_RECIPIENTS, SMS_ACS_MAX_TEXT, SMS_ACS_SCOPE } from '@leyyo/sms-acs';
import { SMS_ALIBABA_FRANKFURT_BASE_URL, SMS_ALIBABA_JAKARTA_BASE_URL, SMS_ALIBABA_SINGAPORE_BASE_URL } from '@leyyo/sms-alibaba';
import { SMS_HUAWEI_BEIJING_BASE_URL, SMS_HUAWEI_MAX_RECIPIENTS, SMS_HUAWEI_SINGAPORE_BASE_URL } from '@leyyo/sms-huawei';
import { SMS_TENCENT_INTL_ENDPOINT } from '@leyyo/sms-tencent';
import { SMS_SINCH_BASE_URLS, SMS_SINCH_OAUTH_BASE_URLS } from '@leyyo/sms-sinch';
import { SMS_NETGSM_MAX_RECIPIENTS, SMS_NETGSM_SANDBOX_URL } from '@leyyo/sms-netgsm';
import { SMS_ILETIMERKEZI_MAX_RECIPIENTS } from '@leyyo/sms-iletimerkezi';
import { SMS_VERIMOR_MAX_RECIPIENTS } from '@leyyo/sms-verimor';
import { SMS_MOBILDEV_TEST_URL } from '@leyyo/sms-mobildev';

out('the base', { defaultConnection: SMS_DEFAULT_NAME, oneNumberPerCallAtOnce: SMS_RECIPIENT_CONCURRENCY, encodings: SmsEncodingItems, senderKinds: SmsSenderKindItems });
out('regions and sandboxes', {
  alibaba: [SMS_ALIBABA_SINGAPORE_BASE_URL, SMS_ALIBABA_JAKARTA_BASE_URL, SMS_ALIBABA_FRANKFURT_BASE_URL],
  huawei: [SMS_HUAWEI_BEIJING_BASE_URL, SMS_HUAWEI_SINGAPORE_BASE_URL], tencent: SMS_TENCENT_INTL_ENDPOINT,
  sinch: { api: SMS_SINCH_BASE_URLS, oauth: SMS_SINCH_OAUTH_BASE_URLS }, netgsmSandbox: SMS_NETGSM_SANDBOX_URL, mobildevTest: SMS_MOBILDEV_TEST_URL,
  acsScope: SMS_ACS_SCOPE,
});
out('limits checked before the call', {
  acs: { recipients: SMS_ACS_MAX_RECIPIENTS, textLength: SMS_ACS_MAX_TEXT }, huawei: { recipients: SMS_HUAWEI_MAX_RECIPIENTS },
  netgsm: { recipients: SMS_NETGSM_MAX_RECIPIENTS }, iletimerkezi: { recipients: SMS_ILETIMERKEZI_MAX_RECIPIENTS }, verimor: { recipients: SMS_VERIMOR_MAX_RECIPIENTS },
});`,
      },
    ],
    nest: 'Each cloud’s SDK and credential chain; Turkish providers through hand-written HTTP clients.',
  },
  {
    id: 'own-driver',
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A driver extends `SmsBase<N, O, C>` and implements `open()`, `disconnect(native)`, `deliver(native, wire, signal)` (answering `SmsDelivery`: the results per recipient and a `batchId`) and `errorClassOf(e)`, with `pingServer` optional and `deliverEach(wire, signal, one)` for a provider that takes one number per call. It lists its `senderChars` with their source. `smsSuite` of `@leyyo/sms/testing/suite` is the behaviour every driver must have: the checks, partial results, the classes of its errors, one listed sender character taken and one unlisted refused.',
    examples: [],
    nest: 'A service around the provider’s SDK.',
  },
];

/** The drivers of the SMS area. */
export const SMS_DRIVERS: readonly { pkg: string; cls: string; config: string; speaks: string }[] =
  [
    {
      pkg: '@leyyo/sms-twilio',
      cls: 'SmsTwilio',
      config: 'SMS_TWILIO_CONFIG',
      speaks: 'Twilio Messages API, one number per call; a Messaging Service for `sendAt`',
    },
    {
      pkg: '@leyyo/sms-vonage',
      cls: 'SmsVonage',
      config: 'SMS_VONAGE_CONFIG',
      speaks: 'Vonage SMS API',
    },
    {
      pkg: '@leyyo/sms-plivo',
      cls: 'SmsPlivo',
      config: 'SMS_PLIVO_CONFIG',
      speaks: 'Plivo Message API, one number per call',
    },
    {
      pkg: '@leyyo/sms-telnyx',
      cls: 'SmsTelnyx',
      config: 'SMS_TELNYX_CONFIG',
      speaks: 'Telnyx Messaging API v2, one number per call',
    },
    {
      pkg: '@leyyo/sms-sinch',
      cls: 'SmsSinch',
      config: 'SMS_SINCH_CONFIG',
      speaks:
        'Sinch SMS REST API (batches), an API token or OAuth; `region` (`SmsSinchRegion`), delivery reports (`SmsSinchDeliveryReport`)',
    },
    {
      pkg: '@leyyo/sms-clicksend',
      cls: 'SmsClicksend',
      config: 'SMS_CLICKSEND_CONFIG',
      speaks: 'ClickSend REST API v3, a status per number',
    },
    {
      pkg: '@leyyo/sms-infobip',
      cls: 'SmsInfobip',
      config: 'SMS_INFOBIP_CONFIG',
      speaks: 'Infobip `sms/3/messages`, Basic',
    },
    {
      pkg: '@leyyo/sms-aws',
      cls: 'SmsAws',
      config: 'SMS_AWS_CONFIG',
      speaks: 'AWS End User Messaging SMS `SendTextMessage` (AWS SDK, `@leyyo/cloud-aws`)',
    },
    {
      pkg: '@leyyo/sms-acs',
      cls: 'SmsAcs',
      config: 'SMS_ACS_CONFIG',
      speaks: 'Azure Communication Services SMS, an access key or Entra ID, up to 100 numbers',
    },
    {
      pkg: '@leyyo/sms-alibaba',
      cls: 'SmsAlibaba',
      config: 'SMS_ALIBABA_CONFIG',
      speaks:
        'Alibaba Cloud `SendSms` (templates) and `SendMessageToGlobe` (texts), ACS3; the message type (`SmsAlibabaMessageType`)',
    },
    {
      pkg: '@leyyo/sms-tencent',
      cls: 'SmsTencent',
      config: 'SMS_TENCENT_CONFIG',
      speaks: 'Tencent Cloud `SendSms`, templates only, TC3',
    },
    {
      pkg: '@leyyo/sms-huawei',
      cls: 'SmsHuawei',
      config: 'SMS_HUAWEI_CONFIG',
      speaks:
        'Huawei Cloud `batchSendSms`, templates only, X-WSSE; the channel number is an option',
    },
    {
      pkg: '@leyyo/sms-netgsm',
      cls: 'SmsNetgsm',
      config: 'SMS_NETGSM_CONFIG',
      speaks:
        'Netgsm SMS API v3 with its token login; a sandbox address; options `encoding` (`SmsNetgsmEncoding`) and an İYS filter (`SmsNetgsmIysFilter`)',
    },
    {
      pkg: '@leyyo/sms-iletimerkezi',
      cls: 'SmsIletimerkezi',
      config: 'SMS_ILETIMERKEZI_CONFIG',
      speaks: 'İleti Merkezi `send-sms`, İYS options (`SmsIletimerkeziIysList`)',
    },
    {
      pkg: '@leyyo/sms-verimor',
      cls: 'SmsVerimor',
      config: 'SMS_VERIMOR_CONFIG',
      speaks:
        'Verimor `v2/send.json`, one campaign per message; sender characters `*` `-` `.`; `datacoding` (`SmsVerimorDatacoding`) and the İYS recipient type (`SmsVerimorIysRecipientType`)',
    },
    {
      pkg: '@leyyo/sms-mutlucell',
      cls: 'SmsMutlucell',
      config: 'SMS_MUTLUCELL_CONFIG',
      speaks:
        'Mutlucell XML gateway, Turkish numbers; `charset` (`SmsMutlucellCharset`) and the İYS recipient type (`SmsMutlucellIysRecipientType`)',
    },
    {
      pkg: '@leyyo/sms-mobildev',
      cls: 'SmsMobildev',
      config: 'SMS_MOBILDEV_CONFIG',
      speaks:
        'Mobildev XML API, one number per call; sender character `.`; `encoding` (`SmsMobildevEncoding`) and the İYS recipient type (`SmsMobildevIysRecipientType`)',
    },
  ];

/** The types of the SMS area. */
export const SMS_TYPES: readonly { name: string; is: string }[] = [
  {
    name: 'SmsMessage',
    is: 'what `send` takes: `to`, `text` or `template` (`SmsTemplate`, `{ id, data }`), `from`, `reference`, `sendAt`, `validityMs`, `tags`',
  },
  {
    name: 'SmsSent',
    is: 'what `send` answers: `results` (an `SmsRecipientResult` per recipient: `to`, `isAccepted`, `messageId`, `segments`, `reason`), `accepted`, `refused`, `messageId`',
  },
  {
    name: 'WireSms',
    is: 'what a driver gets: the sender with its kind (`WireSender`, `SmsSenderKind`), the numbers once each, the text with its count (`SmsSegments`, its `SmsEncoding`), the template; `smsSegmentTool` is an `SmsSegmentTool`',
  },
  { name: 'SmsDelivery', is: 'what `deliver` of a driver answers: the results and a `batchId`' },
  {
    name: 'SmsOptions',
    is: 'the options every driver shares: `from`, `connectTimeoutMs`, `callTimeoutMs`; `SmsSettings` their defaults; `SmsErrorClass` the classes `errorClassOf` answers',
  },
  {
    name: 'SmsSetup',
    is: 'what `SmsX.configure(...)` answers: `.named(name)`, `.optional()`, `.hook(...)`, `.attach()`; one per driver',
  },
  { name: 'SmsPool', is: '`smses`: `get(name?)`, `get(Class, name?)`, `hook(...)`' },
  { name: 'SmsHook', is: '`opened`, `closed` of a connection' },
  { name: 'SmsOutcome', is: 'the `outcome` label of `smsMetrics`' },
  {
    name: 'SmsSchedule',
    is: '`smsSchedule` of `@leyyo/sms/delayed`: `send(connection, message, options)`, with `SmsScheduleOptions` (`runAt` or `delayMs`, `key`, `onExists`, `records`, `skipWhen`)',
  },
  {
    name: 'SmsSendJob',
    is: 'the delayed job of `@leyyo/sms/delayed` that sends a scheduled SMS (`leyyo.sms.SmsSendJob`); its data is `SmsSendData`: `connection`, `message` without `sendAt`, `records`, `skipWhen`',
  },
];
