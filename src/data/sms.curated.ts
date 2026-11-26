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
        title: 'Text the rider when the bike is ready',
        intro:
          'A rental can have two phones on it, written the way people write them; one of them came in twice. The notifier never names the provider: `main.ts` attached Twilio, and a test attaches the memory connection instead.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectSms, SmsHost, type SmsBase } from '@leyyo/sms';
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// rental-notifier.service.ts
@Injectable()
class RentalNotifier {
  @InjectSms() accessor sms!: SmsBase; // the main connection, whatever main.ts attached

  ready(rental: { id: string; phones: string[] }) {
    return this.sms.send({
      to: rental.phones,
      text: \`Rental \${rental.id} waits at the branch.\`,
      reference: rental.id, // comes back in the delivery reports
      tags: ['rental'],
    });
  }
}

// main.ts: SmsTwilio.configure(SMS_TWILIO_CONFIG).attach();
const memory = SmsMemory.create().configure({ from: 'Velo' }).attach(); // hide
const app = await testKit.app({ classes: [SmsHost, RentalNotifier] }); // hide
const notifier = app.get(RentalNotifier); // hide

const sent = await notifier.ready({ id: 'R-1001', phones: ['+90 532 123 45 67', '+1 (202) 555-0142', '+905321234567'] });
out('sent', sent);
out('what the provider gets', { from: memory.last!.from, to: memory.last!.to, counted: memory.last!.counted }); // hide
await app.stop(); // hide`,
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
        title: 'A phone number from the old CRM',
        intro:
          'The numbers imported from the old CRM have no country code. An SMS costs money the moment it leaves, so the message is refused before any call.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { SmsHost, smses } from '@leyyo/sms';
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

SmsMemory.create().configure({ from: 'Velo' }).attach(); // hide
const app = await testKit.app({ classes: [SmsHost] }); // hide

const customer = { name: 'Elif Aydın', phone: '05321234567' }; // as the CRM kept it
try {
  await smses.get().send({ to: customer.phone, text: 'Your bike is serviced and ready.' });
} catch (e) {
  out('error', (e as BaseError).name);
  out('field', (e as BaseError).params['field']);
}
await app.stop(); // hide`,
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
        title: 'One part or three: check before the campaign goes out',
        intro:
          'Marketing wants to tell every rider their deposit is back, in English and in Turkish. Counting the parts first shows what each text will cost.',
        kind: 'run',
        logs: false,
        code: `import { smsSegmentTool } from '@leyyo/sms';

const english = smsSegmentTool.of('Your deposit of 20€ is back.');
out('english', english);

const turkish = smsSegmentTool.of('Depozitonuz iade edildi, iyi sürüşler dileriz! Kiralamanız için teşekkür ederiz, şubemizde görüşmek üzere.');
out('turkish', turkish);`,
      },
    ],
    nest: 'No counter; the provider’s bill says it afterwards.',
  },
  {
    id: 'senders',
    level: 'expert',
    label: 'Senders and their kinds',
    summary:
      'The sender (`from`) is one of three kinds, and a driver gets it with its kind: an alphanumeric sender id (`Velo`: 1 to 11 letters, digits and spaces, with a letter), a phone number in E.164, or a short code (3 to 8 digits): `Velo` reaches a driver with the kind `alphanumeric`, `+15550100` with `phone`, `78901` with `short-code`. It falls back to the connection’s own `from` (`SMS_{DRIVER}_FROM`) and then to the provider’s default sender where it has one; a `from` of the options of no kind stops the connect (`leyyo.sms.wrong-from`). A driver lists the extra characters its provider is known to take in a sender id, `senderChars`, with the source in its README: Verimor `*`, `-` and `.`, Mobildev `.` (a header registered as `VELO A.S`). The base checks the union, so a sender the provider would refuse fails before the call (`VELO A.S` through the memory connection, which adds no characters, is `SmsInvalidError` with field `from`), and an application cannot widen the list. A sender kept at the provider (a Twilio Messaging Service, Huawei’s channel number) is an option of the connection, not `from`: one named connection per sender reference.',
    examples: [
      {
        id: 'sms-senders',
        title: 'A registered header with a dot, on Verimor',
        intro:
          'The company’s SMS header is registered as `VELO A.S`. The base alone refuses the dot; Verimor is known to take it, so a connection of Verimor sends it. A fake Verimor in the process stands at `baseUrl`.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import { SmsHost, smses } from '@leyyo/sms';
import { SmsVerimor } from '@leyyo/sms-verimor';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const requests: Record<string, unknown>[] = [];
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    requests.push(JSON.parse(raw));
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('4470521'); // Verimor answers the campaign id as plain text
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;
// hide-end
// main.ts
FetchProvider.create().attach();
SmsVerimor.named('tr').configure({ username: '908501234567', password: 'secret', baseUrl }).attach();
const app = await testKit.app({ classes: [SmsHost] }); // hide

const sent = await smses.get('tr').send({ to: '+905321234567', from: 'VELO A.S', text: 'Merhaba' });
out('sent', sent);
out('what Verimor got', { ...requests[0], password: '<secret>' }); // hide
await app.stop(); // hide
fake.close(); // hide`,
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
        title: 'One of three numbers is a landline',
        intro:
          'A group rental lists three phones, and one of them is the office landline. Twilio takes one number per call and refuses that one (its error 21614); the other two still get the text. A fake Twilio in the process stands at `baseUrl`.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import { SmsHost, smses } from '@leyyo/sms';
import { SmsTwilio } from '@leyyo/sms-twilio';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const answered = new Map<string, string>();
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const to = new URLSearchParams(raw).get('To') ?? '';
    const isLandline = to === '+12025550199';
    res.writeHead(isLandline ? 400 : 201, { 'content-type': 'application/json' });
    if (!isLandline) answered.set(to, \`SM\${to.slice(-4)}\`);
    res.end(JSON.stringify(isLandline
      ? { code: 21614, message: "'To' number is not a valid mobile number", status: 400 }
      : { sid: answered.get(to), num_segments: '1', status: 'queued' }));
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;
// hide-end
// main.ts
FetchProvider.create().attach();
SmsTwilio.configure({ accountSid: 'AC00000000000000000000000000000000', authToken: 'secret', from: '+15550100', baseUrl }).attach();
const app = await testKit.app({ classes: [SmsHost] }); // hide

const sent = await smses.get().send({ to: ['+12025550142', '+12025550199', '+12025550143'], text: 'Your bikes are unlocked.' });
out('results', sent.results);
out('refused', sent.refused);
await app.stop(); // hide
fake.close(); // hide`,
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
      'Whatever the provider answers, the error is one of eight classes: `SmsInvalidError` (400, found before sending), `SmsRejectedError` (422, the provider refused the message), `SmsInvalidNumberError` (422, a number that cannot get an SMS), `SmsAuthenticationError` (refused credentials or sender: a problem of the setup), `SmsQuotaError` (429: a rate, a quota or the balance of the account), `SmsTimeoutError` (504, `callTimeoutMs`, `SMS_CALL_TIMEOUT_MS` 1 minute), `SmsUnavailableError` (503) and `SmsProviderError` (502), the provider’s error as the cause; a driver maps its provider’s codes first and the status after. A connection is required unless `.optional()`: one that cannot open is logged as down and tried again, its sends failing at once with `SmsUnavailableError`. `SmsHost` gives every connection a health check (`sms-<name>`), and `smsMetrics` counts `sms_sent_total{connection, outcome}`, `sms_send_duration_seconds` and `sms_segments_total` (the parts of the accepted recipients), the outcome being `ok`, `partial`, `invalid`, `rejected`, `invalid-number`, `quota`, `timeout`, `unavailable`, `authentication` or `error`; never a number, a text or a tag. `smses.hook(...)` hears connections open and close. In a test, `SmsMemory` refuses chosen numbers (`refuseNumbers`), fails the next send (`failNext`) or its open (`failOpen`).',
    examples: [
      {
        id: 'sms-errors',
        title: 'The SMS balance ran out',
        intro:
          'Nobody topped up the account over the weekend. The provider’s “no credit” is a quota, like a rate limit, so the code service tells the rider to try again later instead of failing with a 500.',
        kind: 'run',
        logs: false,
        code: `import { SmsHost, SmsQuotaError, smses } from '@leyyo/sms';
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = SmsMemory.create().configure({ from: 'Velo' }).attach(); // hide
const app = await testKit.app({ classes: [SmsHost] }); // hide
memory.failNext(new SmsQuotaError({ connection: 'main', op: 'send' })); // hide

// login-code.service.ts
try {
  await smses.get().send({ to: '+905321234567', text: 'Your Velo code is 481 203' });
} catch (e) {
  if (!(e instanceof SmsQuotaError)) throw e;
  out('error', e.name); // retry later, or offer the code by e-mail
}
await app.stop(); // hide`,
      },
      {
        id: 'sms-errors-optional',
        title: 'The login codes provider is down, the shop is not',
        intro:
          'Login codes go through a second provider. When it cannot be reached at start the shop starts anyway; its sends fail at once until it is back.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { SmsHost, SmsUnavailableError, smses } from '@leyyo/sms';
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// main.ts
// SmsTwilio.configure(SMS_TWILIO_CONFIG).attach();
// SmsVonage.named('otp').configure(SMS_VONAGE_CONFIG).optional().attach(); // the shop runs without it
// hide-start
SmsMemory.create().configure({ from: 'Velo' }).attach();
SmsMemory.create('otp').configure({}).optional().attach().failOpen(new SmsUnavailableError({ connection: 'otp', op: 'connect' }));
const app = await testKit.app({ classes: [SmsHost] });
// hide-end

try {
  await smses.get('otp').send({ to: '+905321234567', text: 'Your Velo code is 481 203' });
} catch (e) {
  out('otp', (e as BaseError).name);
}
await app.stop(); // hide`,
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
        title: 'Remind the rider an hour before the rental ends',
        intro:
          'Riders forget the time and pay late fees. When a rental starts, the service schedules a reminder for an hour before its end; Twilio could schedule it too, but Netgsm could not, and the application’s schedule works with any driver.',
        kind: 'run',
        logs: false,
        code: `import { delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing'; // hide
import { SmsHost } from '@leyyo/sms';
import { smsSchedule } from '@leyyo/sms/delayed';
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const HOUR = 60 * 60 * 1000;
// main.ts: SmsTwilio.configure(SMS_TWILIO_CONFIG).attach(); delayedJobs.use(sqlDelayedStore('main'));
const memory = SmsMemory.create().configure({ from: 'Velo' }).attach(); // hide
delayedJobs.use(memoryDelayedStore()); // hide
const app = await testKit.app({ classes: [SmsHost] }); // hide

// rental.service.ts, when a three-hour rental starts
const reminder = await smsSchedule.send(
  'main',
  { to: '+90 532 123 45 67', text: 'Your rental R-1001 ends in an hour.', reference: 'R-1001' },
  { delayMs: 2 * HOUR, key: 'rental-end:R-1001' }, // one reminder per rental
);
out('outcome', reminder.outcome);

await delayedJobs.runDue(new Date(Date.now() + 2 * HOUR + 1000)); // hide
out('two hours later, the provider got', { to: memory.last!.to, text: memory.last!.text }); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ delayed job and a processor that calls the provider’s SDK; a provider’s own schedule (Twilio’s `SendAt`) knows nothing of the records and is cancelled by hand.',
  },
  {
    id: 'reports',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'Delivery reports, verified',
    summary:
      'A sent SMS is not a delivered one: the provider calls back later to say what happened. `report({ url, headers, body })` of a connection (`@leyyo/sms` since 0.1.12) takes that call exactly as it came, the full address with its query, the headers and the raw body before any parsing, checks it, and answers one `SmsReport` per message and recipient, the same for every provider: `messageId` (the `messageId` of the result of `send`), `to` in E.164 when the provider says it, `status`, the provider’s own `providerStatus`, the `reason` of a failure and `at` (ISO 8601) when the provider gives them. `status` is a `SmsReportStatus` (`SmsReportStatusItems`): `queued` (at the provider), `sent` (handed to the operator), `delivered` (on the handset), `failed`, `expired` (its validity ended first), `rejected` (refused by the provider or the operator) and `unknown` (no receipt that tells). A call that cannot be verified, a body that cannot be read included, is `SmsReportSignatureError` (401); a driver without delivery reports is the developer error `leyyo.sms.report.unsupported`. Reports may come twice and out of order: act on the latest `at` of a `messageId`. Twilio (0.1.7), Plivo (0.1.6) and Telnyx (0.1.7) sign their calls, and the driver checks the signature: Twilio’s `X-Twilio-Signature`, a base64 HMAC-SHA1 keyed with the Auth Token over the address it called (`statusCallback` of the options, else the address of the call) and every field sorted by name (`leyyo.sms.twilio.report-setup` without the token or an address); Plivo’s `X-Plivo-Signature-V2`, an HMAC-SHA256 over the address without its query and the nonce; Telnyx’s `telnyx-signature-ed25519` over the timestamp and the body, under the account’s `publicKey`, the timestamp within 5 minutes. The others sign nothing, so the callback address given to the provider carries a secret, `?secret=<reportSecret>`, checked in constant time: Vonage (0.1.7), Infobip (0.1.6) and Sinch (0.1.6), and since then Alibaba (0.1.10), Huawei (0.1.8), İleti Merkezi (0.1.9) and Verimor (0.1.9), each with `SMS_<DRIVER>_REPORT_SECRET`; without one the report is the developer error `leyyo.sms.report.no-secret`. Each README has a “Delivery reports” section with its statuses. On a route of `@leyyo/server`, `@SmsReports(connection?)` of `@leyyo/sms-http` (0.1.0) does it (the connection by its name in `smses`, `main` without one): it hands the address of the call (built from `X-Forwarded-Proto`, `X-Forwarded-Host` or `Host`, the path and the query), its headers and its raw body (`HttpRequest.rawBody`) to `report` before the other checks and the input pipeline, so a forged report never reaches the handler, which reads the reports with `ctx.get(SMS_REPORTS)`. Behind a gateway that rewrites the address, set the callback address in the driver’s options (`statusCallback` of Twilio, `statusUrl` of Plivo): the signature is checked over that one. The decorator is the route’s security (tags `security` and `secures-itself`, FQN `leyyo.sms.http.SmsReports`); on an application that secures every route, put `@Public()` next to it. A driver writes `reportsOf(wire)` (a `WireReport`: the address, the headers in lower case, the body as text and as bytes) with the helpers `refuseReport`, `reportFormOf`, `reportJsonOf` and `checkReportSecret` of `SmsBase`; `SmsNotification` is what `report` takes.',
    examples: [
      {
        id: 'sms-reports',
        title: 'Know which texts never arrived',
        intro:
          'Support keeps hearing “I never got the code”. Twilio calls back with the fate of every message; the route takes only calls Twilio signed, and logs each report. A forged call with the same body never reaches the handler. The calls are sent to the application in the process, with the bytes of the body as they came.',
        kind: 'run',
        logs: false,
        code: `import { createHmac } from 'node:crypto'; // hide
import { defineNamespace, Fqn, Input, logger, Output, type HandlerContext } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { SmsHost } from '@leyyo/sms';
import { SMS_REPORTS, SmsReports } from '@leyyo/sms-http';
import { SmsTwilio } from '@leyyo/sms-twilio';
import { FetchProvider } from '@leyyo/http-fetch';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.notify');
const log = logger.named('velo.notify.SmsReports');

// sms-report.api.ts
@HttpApi('/sms')
class SmsReportApi {
  @Post('/twilio/status')
  @SmsReports('twilio') // verified before anything reads the call
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  twilio(_input: unknown, ctx?: HandlerContext): Promise<void> {
    for (const report of ctx?.get(SMS_REPORTS) ?? []) {
      log.info('delivery report', { messageId: report.messageId, status: report.status, reason: report.reason });
    }
    return Promise.resolve();
  }
}

@Fqn(FQN)
@Controller()
class SmsReportController extends SmsReportApi {}

// main.ts
FetchProvider.create().attach();
SmsTwilio.named('twilio').configure({
  accountSid: 'AC00000000000000000000000000000000',
  authToken: 'velo-auth-token',
  statusCallback: 'https://api.velo.example/sms/twilio/status', // the address Twilio signs
}).attach();
// hide-start
const app = await testKit.app({ classes: [SmsHost, SmsReportController, HttpServerHost] });
const fields = { AccountSid: 'AC00000000000000000000000000000000', ErrorCode: '30003', MessageSid: 'SM5f0c2a', MessageStatus: 'undelivered', To: '+905321234567' };
const body = new URLSearchParams(fields).toString();
const signed = 'https://api.velo.example/sms/twilio/status' + Object.entries(fields).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + v).join('');
const signature = createHmac('sha1', 'velo-auth-token').update(signed).digest('base64');
const form = { 'content-type': 'application/x-www-form-urlencoded' };
const signedCall = await app.inject({ method: 'POST', path: '/sms/twilio/status', headers: { ...form, 'x-twilio-signature': signature }, rawBody: body });
out('POST /sms/twilio/status, signed by Twilio', signedCall.status);
const forged = await app.inject({ method: 'POST', path: '/sms/twilio/status', headers: { ...form, 'x-twilio-signature': 'bm90LXR3aWxpbw==' }, rawBody: body });
out('the same call, forged', { status: forged.status, error: (forged.body as { name: string }).name });
out('logged', app.logs.filter((l) => l.logger === 'velo.notify.SmsReports').map((l) => \`\${l.level} \${l.message} \${JSON.stringify(l.fields)}\`));
await app.stop();
// hide-end`,
      },
      {
        id: 'sms-reports-secret',
        title: 'Vonage receipts that came through a queue',
        intro:
          'The API gateway puts every callback on a queue as it came, and a consumer reads them later. Vonage signs nothing, so the address given to Vonage carries a secret, and `report` checks it wherever the call is read.',
        kind: 'run',
        logs: false,
        code: `import { SmsHost, smses } from '@leyyo/sms';
import { SmsVonage } from '@leyyo/sms-vonage';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// main.ts
FetchProvider.create().attach();
SmsVonage.named('vonage').configure({ apiKey: 'velo-key', apiSecret: 'velo-secret', reportSecret: 'r3p0rt-s3cret' }).attach();
const app = await testKit.app({ classes: [SmsHost] }); // hide

// receipts.consumer.ts: a callback as the gateway kept it
const call = {
  url: 'https://api.velo.example/sms/vonage/receipts?secret=r3p0rt-s3cret',
  headers: { 'content-type': 'application/json' },
  body: '{"msisdn":"905321234567","to":"Velo","messageId":"0A0000000123ABCD1","status":"delivered","err-code":"0","message-timestamp":"2026-11-26 09:14:03"}',
};
const reports = await smses.get('vonage').report(call);
out('reports', reports);
await app.stop(); // hide`,
      },
    ],
    nest: 'A controller per provider that checks its signature by hand (`twilio.validateRequest`), with the raw body kept by a middleware written for it; providers that sign nothing are often left unchecked.',
  },
  {
    id: 'providers',
    principles: ['least-privilege'],
    level: 'guru',
    label: 'The clouds, the Turkish providers, and what is not verified',
    summary:
      'The clouds take their credentials from the cloud packages: AWS End User Messaging SMS from `@leyyo/cloud-aws`, Azure Communication Services with an Entra ID token from `@leyyo/cloud-azure`; ACS with its access key, Alibaba Cloud, Tencent Cloud and Huawei Cloud sign their requests with `@leyyo/http-signers` (HMAC, ACS3, TC3, X-WSSE), without the clouds’ SDKs. Alibaba (in mainland China), Tencent and Huawei send only templates the provider approved, and Huawei’s channel number is an option of the connection. The Turkish providers (Netgsm with its token login, İleti Merkezi, Verimor, Mutlucell’s XML gateway, Mobildev’s XML API) take İYS options for commercial messages and answer their own part counts. Every driver has run against a fake of its provider; the runs on real accounts, and what the fakes could only guess (the reason AWS answers for a bad number, ACS’s other codes, the answers of Mutlucell and Verimor, Huawei’s digest form), are still to do. Verification codes (OTP) are planned as a feature of their own; delivery reports have their section above. The packages export what they know: the base `SMS_DEFAULT_NAME` (`main`), `SMS_RECIPIENT_CONCURRENCY` (4 calls at once for the drivers that take one number per call), `SmsEncodingItems` (`gsm-7`, `ucs-2`) and `SmsSenderKindItems` (`alphanumeric`, `phone`, `short-code`); the regions `SMS_ALIBABA_SINGAPORE_BASE_URL`, `SMS_ALIBABA_JAKARTA_BASE_URL` and `SMS_ALIBABA_FRANKFURT_BASE_URL` (`https://dysmsapi.eu-central-1.aliyuncs.com/`), `SMS_HUAWEI_BEIJING_BASE_URL` and `SMS_HUAWEI_SINGAPORE_BASE_URL`, `SMS_TENCENT_INTL_ENDPOINT` (`https://sms.intl.tencentcloudapi.com`), `SMS_SINCH_BASE_URLS` (`us`, `eu`, `au`, `br`, `ca`) and `SMS_SINCH_OAUTH_BASE_URLS` (`us`, `eu`); the test addresses `SMS_NETGSM_SANDBOX_URL` (`https://ext-sandbox.netgsm.com.tr`) and `SMS_MOBILDEV_TEST_URL` (`https://test-xmlapi.mobildev.com`); `SMS_ACS_SCOPE` (`https://communication.azure.com/.default`); and the limits checked before the call: `SMS_ACS_MAX_RECIPIENTS` (100) and `SMS_ACS_MAX_TEXT` (2,048 characters), `SMS_HUAWEI_MAX_RECIPIENTS` (500), `SMS_NETGSM_MAX_RECIPIENTS` (100), `SMS_ILETIMERKEZI_MAX_RECIPIENTS` and `SMS_VERIMOR_MAX_RECIPIENTS` (50,000).',
    examples: [
      {
        id: 'sms-limits',
        title: 'A campaign split for Netgsm',
        intro:
          'Netgsm takes at most 100 numbers a call, and the drivers export their limits, so the campaign job splits the list by them instead of finding out from a refusal.',
        kind: 'run',
        logs: false,
        code: `import { SMS_NETGSM_MAX_RECIPIENTS } from '@leyyo/sms-netgsm';

// campaign.job.ts
const riders = Array.from({ length: 250 }, (_, index) => \`+90532\${String(index).padStart(7, '0')}\`);
const calls = Math.ceil(riders.length / SMS_NETGSM_MAX_RECIPIENTS);
out('calls', calls);`,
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
