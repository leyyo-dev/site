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
    level: 'build',
    label: 'A message and its numbers',
    summary:
      "An application sends SMS through a named connection of `@leyyo/sms`, whatever the provider: Twilio, Vonage, Netgsm, AWS and the other drivers have the same `send(message)`, setup, lifecycle, health check, metrics and errors. A connection is set up once in `main.ts` (`SmsTwilio.configure(SMS_TWILIO_CONFIG)` reads `SMS_TWILIO_*`), checked at bootstrap by `SmsHost` (the `from` too) and opened on its first send (or at the start with `eager: true`, `SMS_<DRIVER>_EAGER`, `SMS_EAGER`); a class takes it with `@InjectSms()` (`main`) or `@InjectSms('otp')`, code anywhere with `smses.get(name)`. A message has `to` (one number or a list), `text` or `template`, `from`, `reference` (the caller’s id, sent back in delivery reports), `sendAt`, `validityMs` and `tags`. Numbers are E.164: spaces, `-`, `.` and parentheses are removed (`+1 (202) 555-0142`), a number given twice is sent once, a national number (`05321234567`) is refused. `send` answers a result per recipient. `SmsMemory` of `@leyyo/sms/testing` sends nothing and keeps every message as a driver gets it. Why one API over many providers: a team that sends codes in Turkey through Netgsm and receipts abroad through Twilio writes one notifier, and moving a country to another provider is a line in `main.ts`. Why E.164 only: the base never guesses a country, since a wrong guess sends a paid text to a stranger; each driver turns the number into its provider’s form (without `+`, `90…`, `00…`). A wrong key shows where it can be seen early: a value that cannot be one fails the open, on the first send or at the start when eager (a Twilio account that is no `AC` and 32 hex digits, since it is part of every call’s address); a key of the right shape is tried only at the first send, because most providers have no free call every sending key may make.",
    examples: [
      {
        id: 'sms-send',
        title: 'Text the rider when the bike is ready',
        intro:
          'Zofia rents two bikes for herself and her brother, and the booking form took both phones the way people type them, one of them twice. Both should hear that the bikes are ready, once each. The notifier never names the provider: `main.ts` attaches Twilio in production; a memory connection stands in for it here.',
        kind: 'run',
        logs: false,
        code: `import { container, Injectable } from '@leyyo/core';
import { InjectSms, type SmsBase } from '@leyyo/sms';
import { SmsHost } from '@leyyo/sms'; // hide
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = SmsMemory.create().configure({ from: 'Velo' }).attach(); // hide

// src/rentals/rental-notifier.service.ts
@Injectable()
class RentalNotifier {
  @InjectSms()
  accessor sms!: SmsBase; // the main connection: SmsTwilio.configure(SMS_TWILIO_CONFIG).attach() in main.ts

  ready(rental: { id: string; phones: string[] }) {
    return this.sms.send({
      to: rental.phones,
      text: \`Rental \${rental.id} waits at the branch.\`,
      reference: rental.id, // comes back in the delivery reports
      tags: ['rental'],
    });
  }
}

const app = await testKit.app({ classes: [SmsHost, RentalNotifier] }); // hide
// when the branch marks the bikes ready; the phones as the form took them
const notifier = container.get(RentalNotifier);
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
    level: 'build',
    label: 'Checked before anything is sent',
    summary:
      'An SMS costs money the moment it leaves, so `send` checks the message first and fails with `SmsInvalidError` (400), `field` naming the part: `to` (no number, a national number, more than 15 digits), `from` (a sender of no kind), `text` and `template` (none or both), `send-at` (a time that is not in the future), `validity`, `reference`, `tags`. A driver whose provider cannot schedule or limit the validity refuses `sendAt` or `validityMs`; what only helps the caller (`reference`, tags) is dropped where a provider has no place for it. There are no retries in the drivers: a send that failed may still have been delivered, and a second try would cost twice and send the rider the same text twice; whether to send again is the caller’s choice, through a queue or a delayed job.',
    examples: [
      {
        id: 'sms-checks',
        title: 'A phone number from the old CRM',
        intro:
          'The service reminders went out to riders imported from the old CRM, which kept phones without a country code. `05321234567` is a Turkish mobile to a person and nothing to a provider in Ireland, and an SMS costs money the moment it leaves, so the message is refused before any call.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { smses } from '@leyyo/sms';
import { SmsHost } from '@leyyo/sms'; // hide
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

SmsMemory.create().configure({ from: 'Velo' }).attach(); // hide
const app = await testKit.app({ classes: [SmsHost] }); // hide

// src/service/service-reminder.job.ts
function remindServiced(customer: { name: string; phone: string }) {
  return smses.get().send({ to: customer.phone, text: 'Your bike is serviced and ready.' });
}

try {
  await remindServiced({ name: 'Elif Aydın', phone: '05321234567' }); // as the old CRM kept it
} catch (e) {
  // the base never guesses a country: the import has to fix the number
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
    level: 'build',
    label: 'The parts a text takes',
    summary:
      "A text is billed by the parts it takes. `smsSegmentTool.of(text)` counts them: GSM-7 when every character is in the default alphabet or its extension table (`€`, `[`, `{` take two septets), 160 septets in one part and 153 in each of more; otherwise UCS-2, 70 UTF-16 code units in one part and 67 in each of more, and a part never splits an extension character or a surrogate pair (3GPP TS 23.038 and 23.040). With `{ shift: 'turkish' }` a text the default alphabet cannot take is counted with the Turkish single shift table first: `ç ğ ı ş Ğ İ Ş` take two septets, and its header leaves 155 septets in one part and 149 in each of more. The national tables are sub-entries, one per language, so a process holds only those it counts with: `@leyyo/sms/shift/turkish` (`turkishShiftTable`), `/spanish` (`spanishShiftTable`) and `/portuguese` (`portugueseShiftTable`), each attached once at start with `smsShiftTables.attach(table)`. A driver whose provider sends Turkish texts that way sets `shiftTable` and attaches its table itself (Netgsm, Verimor, Mutlucell); without one a Turkish text counts as UCS-2. Counting with a table nobody attached is the developer error `leyyo.sms.shift.not-attached`; a letter of another language’s table is UCS-2 still, the locking shift tables are not counted, and a provider’s own count still wins in the results. One accented letter can triple the bill, which this shows before a campaign goes out. Why the base counts at all, when the provider answers its own count afterwards: by then the money is spent; counting before lets a job pick the cheaper wording or warn whoever wrote the text.\n\n**What a provider would change or drop.** A driver refuses a text its provider would not send as written, instead of letting it go wrong: Primotexto replaces every character outside GSM-7 with `?`, so such a text is refused unless `shouldReplaceChars` says to send it anyway; kwtSMS refuses a text with an emoji, or leaves it in its queue without an error, so the driver refuses it first.",
    examples: [
      {
        id: 'sms-segments',
        title: 'One part or three: check before the campaign goes out',
        intro:
          'Marketing wants to tell every rider their deposit is back, in English and in Turkish, and asked what it will cost. The Turkish text is longer and has `ü` and `ş` in it; counting the parts before the campaign shows the difference, and how much less it takes through a provider that sends it with the Turkish shift table, as Netgsm does.',
        kind: 'run',
        logs: false,
        code: `import { smsSegmentTool, smsShiftTables } from '@leyyo/sms';
import { turkishShiftTable } from '@leyyo/sms/shift/turkish';

// src/main.ts
smsShiftTables.attach(turkishShiftTable); // once, at start

// src/campaigns/campaign-preview.service.ts
function partsOf(text: string, shift?: 'turkish') {
  return smsSegmentTool.of(text, { shift }); // what the editor shows next to each text, before anyone pays
}

const english = partsOf('Your deposit of 20€ is back.'); // € is GSM-7, but takes two septets
out('english', english);

const text = 'Depozitonuz iade edildi, iyi sürüşler dileriz! Kiralamanız için teşekkür ederiz, şubemizde görüşmek üzere.';
out('turkish', partsOf(text));
out('turkish, through Netgsm', partsOf(text, 'turkish')); // the Turkish shift table: ş, ğ, ı take two septets`,
      },
    ],
    nest: 'No counter; the provider’s bill says it afterwards.',
  },
  {
    id: 'senders',
    level: 'scale',
    label: 'Senders and their kinds',
    summary:
      'The sender (`from`) is one of three kinds, and a driver gets it with its kind: an alphanumeric sender id (`Velo`: 1 to 11 letters, digits and spaces, with a letter), a phone number in E.164, or a short code (3 to 8 digits): `Velo` reaches a driver with the kind `alphanumeric`, `+15550100` with `phone`, `78901` with `short-code`. It falls back to the connection’s own `from` (`SMS_{DRIVER}_FROM`) and then to the provider’s default sender where it has one; a `from` of the options of no kind stops the connect (`leyyo.sms.wrong-from`). A driver lists the extra characters its provider is known to take in a sender id, `senderChars`, with the source in its README: Verimor `*`, `-` and `.`, Mobildev `.` (a header registered as `VELO A.S`). The base checks the union, so a sender the provider would refuse fails before the call (`VELO A.S` through the memory connection, which adds no characters, is `SmsInvalidError` with field `from`), and an application cannot widen the list. A sender kept at the provider (a Twilio Messaging Service, Huawei’s channel number) is an option of the connection, not `from`: one named connection per sender reference.',
    examples: [
      {
        id: 'sms-senders',
        title: 'A registered header with a dot, on Verimor',
        intro:
          'The company’s SMS header is registered with the operators as `VELO A.S`, dot and all. The base alone refuses the dot, since most providers would; Verimor documents that it takes it, so a connection of Verimor sends it. A fake Verimor in the process stands at `baseUrl`.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import { smses } from '@leyyo/sms';
import { SmsHost } from '@leyyo/sms'; // hide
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
// src/main.ts
FetchProvider.create().attach(); // the HTTP drivers send through @leyyo/http
SmsVerimor.named('tr').configure({ username: '908501234567', password: 'secret', baseUrl }).attach();
const app = await testKit.app({ classes: [SmsHost] }); // hide

// src/rentals/rental-notifier.service.ts
function notifyInTurkey(phone: string, text: string) {
  return smses.get('tr').send({ to: phone, from: 'VELO A.S', text }); // the header as the operators registered it
}

const sent = await notifyInTurkey('+905321234567', 'Merhaba');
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
    level: 'scale',
    label: 'Results per recipient',
    summary:
      "A provider may take a message for some recipients and refuse others: a number it cannot reach, a landline, a recipient who opted out. `send` answers `SmsSent` with a result per recipient in the order of `to` (`to`, `isAccepted`, the `messageId` of that recipient, `segments` as the provider bills them, the `reason` of a refusal), the `accepted` and `refused` numbers, and the `messageId` of the whole sending when the provider gives one. When every recipient is refused, `send` fails with `SmsRejectedError`. A driver whose provider takes one number per call (Twilio, Plivo, Telnyx, AWS, Mobildev) sends them through `deliverEach`, four at a time: a number the provider refuses is a refused result, any other error stops the send (no recipient starts after it, and the calls on their way end) and is thrown. Since 0.1.23 that error says what became of each recipient, so a send again never texts anyone twice: `sensitive['recipients']` holds the numbers (`SmsRecipientOutcomes`; numbers are personal data, so never in the params or the log line) and `params.recipients` their counts, in four lists. `accepted`: the provider took the message, never send again. `refused`: the provider refused the number or the message, again fails again. `unknown`: the call timed out, broke once made (`ECONNRESET`, ...) or got a 5xx, so it may have gone, and their delivery reports say, not a blind send again. `unsent`: the message never reached the provider (never tried, refused at once with a 429, a 401 or another 4xx, a connection refused or never made), safe to send again. A provider that takes every recipient in one call puts them all in one list. The error keeps its class, so a catch by class works as before. Why lists and not a retry: no SMS provider of the drivers takes an idempotency key for a send, so these lists are the only guard against a second text.\n\n**A recipient the answer leaves out.** When a provider answers for some of the numbers and says nothing of another, that one is a refused result with the reason `not-answered`, so no message id of the accepted ones is lost. It is not a plain refusal: the provider may have taken it, so do not send it again blindly. When the answer accepts none, the send fails with `SmsProviderError` and every recipient is `unknown`.\n\n**An empty balance that looks like refusals.** Jusibe has no error codes: with an empty balance it answers as if every recipient were refused, so a run of refusals there is a reason to look at the account first.",
    examples: [
      {
        id: 'sms-results',
        title: 'One of three numbers is a landline',
        intro:
          'A school class rents bikes for a trip, and the teacher’s list has three phones, one of them the school office’s landline. Twilio takes one number per call and refuses that one (its error 21614); the other two still get the text, and the result says which one did not. A fake Twilio in the process stands at `baseUrl`.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import { smses } from '@leyyo/sms';
import { SmsHost } from '@leyyo/sms'; // hide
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
// src/main.ts
FetchProvider.create().attach();
SmsTwilio.configure({ accountSid: 'AC00000000000000000000000000000000', authToken: 'secret', from: '+15550100', baseUrl }).attach();
const app = await testKit.app({ classes: [SmsHost] }); // hide

// src/rentals/group-rental.service.ts
function unlockAll(phones: string[]) {
  return smses.get().send({ to: phones, text: 'Your bikes are unlocked.' }); // one call per number at Twilio, four at a time
}

const sent = await unlockAll(['+12025550142', '+12025550199', '+12025550143']);
out('results', sent.results);
out('refused', sent.refused); // shown to the teacher: fix this number
await app.stop(); // hide
fake.close(); // hide`,
      },
      {
        id: 'sms-results-resend',
        title: 'A rate limit in the middle of a group, and a send again that texts nobody twice',
        intro:
          'A guide unlocks the bikes of a tour group of three, and Twilio’s rate limit refuses the message for one of them; the other two already have it. The error says what became of each phone, so the service sends again only to the one that never got it, and the other two get no second text. A fake Twilio in the process answers 429 once for that phone.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import type { BaseError } from '@leyyo/core';
import { smses, type SmsRecipientOutcomes } from '@leyyo/sms';
import { SmsHost } from '@leyyo/sms'; // hide
import { SmsTwilio } from '@leyyo/sms-twilio';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// hide-start
let isLimited = true;
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const to = new URLSearchParams(raw).get('To') ?? '';
    const isRefused = isLimited && to === '+12025550143';
    if (isRefused) isLimited = false;
    res.writeHead(isRefused ? 429 : 201, { 'content-type': 'application/json' });
    res.end(JSON.stringify(isRefused
      ? { code: 20429, message: 'Too Many Requests', status: 429 }
      : { sid: \`SM\${to.slice(-4)}\`, num_segments: '1', status: 'queued' }));
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;
// hide-end
// src/main.ts
FetchProvider.create().attach();
SmsTwilio.configure({ accountSid: 'AC00000000000000000000000000000000', authToken: 'secret', from: '+15550100', baseUrl }).attach();
const app = await testKit.app({ classes: [SmsHost] }); // hide

// src/tours/tour-unlock.service.ts
const text = 'Your bikes are unlocked.';
try {
  await smses.get().send({ to: ['+12025550142', '+12025550143', '+12025550144'], text });
} catch (e) {
  const recipients = (e as BaseError).sensitive['recipients'] as SmsRecipientOutcomes | undefined;
  out('error', (e as BaseError).name);
  out('recipients', (e as BaseError).params['recipients']); // the counts; the numbers stay in sensitive
  if (recipients !== undefined && recipients.unsent.length > 0) {
    const again = await smses.get().send({ to: recipients.unsent, text }); // never the accepted or the unknown ones
    out('sent again to', again.accepted);
  }
}
await app.stop(); // hide
fake.close(); // hide`,
      },
    ],
    nest: 'One SDK call per number in a loop of your own; a refused number throws, and the loop decides what the others do.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'Errors, optional connections, health and metrics',
    summary:
      "Whatever the provider answers, the error is one of eight classes: `SmsInvalidError` (400, found before sending), `SmsRejectedError` (422, the provider refused the message), `SmsInvalidNumberError` (422, a number that cannot get an SMS), `SmsAuthenticationError` (refused credentials or sender: a problem of the setup), `SmsQuotaError` (429: a rate, a quota or the balance of the account), `SmsTimeoutError` (504, `callTimeoutMs`, `SMS_CALL_TIMEOUT_MS` 1 minute), `SmsUnavailableError` (503) and `SmsProviderError` (502), the provider’s error as the cause; a driver maps its provider’s codes first and the status after. A connection is required unless `.optional()`: one that cannot open is logged as down and tried again, its sends failing at once with `SmsUnavailableError`. `SmsHost` gives every connection a health check (`sms-<name>`; `UP` with `connection: 'idle'` until its first send), and `smsMetrics` counts `sms_sent_total{connection, outcome}`, `sms_send_duration_seconds` and `sms_segments_total` (the parts of the accepted recipients), the outcome being `ok`, `partial`, `invalid`, `rejected`, `invalid-number`, `quota`, `timeout`, `unavailable`, `authentication` or `error`; never a number, a text or a tag. `smses.hook(...)` hears connections open and close. In a test, `SmsMemory` refuses chosen numbers (`refuseNumbers`), fails the next send (`failNext`) or its open (`failOpen`).\n\n**A ping that makes no call.** A provider without a cheap question to ask (SendHub, 1s2U) has a `ping` that only checks the settings, so a wrong key shows on the first send, not at the health check.",
    examples: [
      {
        id: 'sms-errors',
        title: 'The SMS balance ran out',
        intro:
          'Nobody topped up the SMS account over a long weekend, and on Monday morning riders could not log in. The provider’s “no credit” is a quota, like a rate limit, so the login-code service offers the code by e-mail instead of failing with a 500. A memory connection stands in for the provider and answers with the quota error.',
        kind: 'run',
        logs: false,
        code: `import { SmsQuotaError, smses } from '@leyyo/sms';
import { SmsHost } from '@leyyo/sms'; // hide
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = SmsMemory.create().configure({ from: 'Velo' }).attach(); // hide
const app = await testKit.app({ classes: [SmsHost] }); // hide
memory.failNext(new SmsQuotaError({ connection: 'main', op: 'send' })); // hide

// src/auth/login-code.service.ts
try {
  await smses.get().send({ to: '+905321234567', text: 'Your Velo code is 481 203' });
} catch (e) {
  if (!(e instanceof SmsQuotaError)) throw e; // any other error is a 5xx, as it should be
  // a rate, a quota or an empty balance: retry later, or offer the code by e-mail
  out('error', e.name);
}
await app.stop(); // hide`,
      },
      {
        id: 'sms-errors-optional',
        title: 'The login codes provider is down, the shop is not',
        intro:
          'Login codes go through a second provider, and one deploy happened while its API was down. The shop should start anyway: the `otp` connection is optional, so its sends fail at once until it is back, and nothing else waits for it. Memory connections stand in for both providers here.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { SmsUnavailableError, smses } from '@leyyo/sms';
import { SmsHost } from '@leyyo/sms'; // hide
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/auth/login-code.service.ts
// hide-start
SmsMemory.create().configure({ from: 'Velo' }).attach();
SmsMemory.create('otp').configure({}).optional().attach().failOpen(new SmsUnavailableError({ connection: 'otp', op: 'connect' }));
const app = await testKit.app({ classes: [SmsHost] });
// hide-end
try {
  // main.ts: SmsVonage.named('otp').configure(SMS_VONAGE_CONFIG).optional().attach()
  await smses.get('otp').send({ to: '+905321234567', text: 'Your Velo code is 481 203' });
} catch (e) {
  out('otp', (e as BaseError).name); // at once, no minute of waiting: offer the e-mail code
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each SDK throws its own errors; a 21614 of Twilio and an error code of Netgsm are two things to know.',
  },
  {
    id: 'at-a-time',
    principles: ['inversion-of-control'],
    level: 'scale',
    label: 'Sending at a time, whatever the driver',
    summary:
      '`sendAt` asks the provider to schedule a message, and not every provider can (a driver that cannot refuses it with `SmsInvalidError`, `send-at`). `smsSchedule.send(connection, message, options)` of `@leyyo/sms/delayed` schedules it in the application instead, as a delayed job of `@leyyo/delayed` (`SmsSendJob`): at its time the job sends the message through the connection of that name, with whatever driver the connection has then. The options (`SmsScheduleOptions`) are a `runAt` with a zone or a `delayMs`, a `key` and `onExists`, and the `records` the message is about (`recordTies.of(...)` of `@leyyo/delayed-entity`, loaded only then) with `skipWhen`: the message is not sent once they are gone, in the trash or moved on. It answers the delayed job (`ScheduledJob`), cancelled or moved with `delayedJobs`. The message takes no `sendAt` (`leyyo.sms.delayed.send-at`), and an unknown connection is `leyyo.sms.not-found`, both rejected by the promise of `send` (since 0.1.9); the message itself is checked when it is sent, so a wrong number parks the job at once, and a send of which nothing may have gone (an unavailable provider, a quota) is tried again. A send that may have gone to some recipients is never tried again as it is (since 0.1.23): its `unsent` recipients go in a job of their own after `SMS_RESEND_DELAY_MS` (a minute, keyed by the first job, so a try again schedules it once), and when some are `unknown` (a timeout, a 5xx, a connection broken once made) the job is parked at once with `SmsUncertainSendError` (422, `params.recipients.unknown` counts them), never tried again, so nobody gets the message twice; their delivery reports say whether it went. It is a 422 since 0.1.25 and was a 409 before: delayed jobs try a 409 again, which would have sent the message a second time to the recipients it may have reached. Rescheduling that parked job sends to every recipient again. Only a pod that dies right after the send and before the job is removed sends it again. `@leyyo/delayed` and `@leyyo/delayed-entity` are optional peers; every pod that runs delayed jobs imports `@leyyo/sms/delayed`, so the job is known there. The delayed jobs page has the rest: the stores, the retries, parking.\n\n**Whole seconds, and no guessed time zone.** A provider that takes whole seconds gets the time rounded up, so a message never goes early. A driver whose provider does not document the time zone of its schedule field refuses `sendAt` rather than guess (FireText, Taqnyat; SendPulse has no schedule at all): a guess could send hours off.',
    examples: [
      {
        id: 'sms-at-a-time',
        title: 'Remind the rider an hour before the rental ends',
        intro:
          'Riders lose track of time and pay late fees, and support spends Mondays refunding them. When a rental starts, the service schedules a reminder for an hour before its end. Twilio could schedule it itself, Netgsm could not; the application’s own schedule works with any driver and knows when the rental is ended early. A memory store and a memory connection stand in for the database and the provider.',
        kind: 'run',
        logs: false,
        code: `import { delayedJobs } from '@leyyo/delayed';
import { SmsHost } from '@leyyo/sms'; // hide
import { smsSchedule } from '@leyyo/sms/delayed';
import { SmsMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = SmsMemory.create().configure({ from: 'Velo' }).attach(); // hide
delayedJobs.attachMemory(); // hide
const app = await testKit.app({ classes: [SmsHost] }); // hide

// src/rentals/rental-reminder.service.ts
const HOUR = 60 * 60 * 1000; // the jobs wait in the database: main.ts called DelayedRecords.create().configure({ store: 'main' }).attach()

function remindBeforeEnd(rental: { id: string; phone: string; hours: number }) {
  return smsSchedule.send(
    'main',
    { to: rental.phone, text: \`Your rental \${rental.id} ends in an hour.\`, reference: rental.id },
    { delayMs: (rental.hours - 1) * HOUR, key: \`rental-end:\${rental.id}\` }, // one reminder per rental, even if started twice
  );
}

// when a three-hour rental starts
const reminder = await remindBeforeEnd({ id: 'R-1001', phone: '+90 532 123 45 67', hours: 3 });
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
    level: 'scale',
    label: 'Delivery reports, verified',
    summary:
      "A sent SMS is not a delivered one: the provider calls back later to say what happened. `report({ url, headers, body })` of a connection (`@leyyo/sms` since 0.1.12) takes that call exactly as it came, the full address with its query, the headers and the raw body before any parsing, checks it, and answers one `SmsReport` per message and recipient, the same for every provider: `messageId` (the `messageId` of the result of `send`), `to` in E.164 when the provider says it, `status`, the provider’s own `providerStatus`, the `reason` of a failure and `at` (ISO 8601) when the provider gives them.\n\n**Statuses and errors.** `status` is a `SmsReportStatus` (`SmsReportStatusItems`): `queued` (at the provider), `sent` (handed to the operator), `delivered` (on the handset), `failed`, `expired` (its validity ended first), `rejected` (refused by the provider or the operator) and `unknown` (no receipt that tells). A call that cannot be verified, a body that cannot be read included, is `SmsReportSignatureError` (401); a driver without delivery reports is the developer error `leyyo.sms.report.unsupported`. Reports may come twice and out of order: act on the latest `at` of a `messageId`.\n\n**Signatures and secrets.** Twilio (0.1.7), Plivo (0.1.6) and Telnyx (0.1.7) sign their calls, and the driver checks the signature: Twilio’s `X-Twilio-Signature`, a base64 HMAC-SHA1 keyed with the Auth Token over the address it called (`statusCallback` of the options, else the address of the call) and every field sorted by name (`leyyo.sms.twilio.report-setup` without the token or an address); Plivo’s `X-Plivo-Signature-V2`, an HMAC-SHA256 over the address without its query and the nonce; Telnyx’s `telnyx-signature-ed25519` over the timestamp and the body, under the account’s `publicKey`, the timestamp within 5 minutes. Bird follows Standard Webhooks: `webhook-id`, `webhook-timestamp` and `webhook-signature`, an HMAC-SHA256 of the id, the timestamp and the raw body under the endpoint’s `webhookSecret` or the workspace’s `callbackSecret` (`whsec_...`), a match under either taken during a rotation, the timestamp within 5 minutes. Sinch through the Conversation API (`api: 'conversation'`) checks `x-sinch-webhook-signature`, a base64 HMAC-SHA256 of the raw body, the nonce and the timestamp under its `webhookSecret`. AWS reads what an HTTPS subscription of an Amazon SNS topic posts: only the topic of `reportTopicArn` (`SMS_AWS_REPORT_TOPIC_ARN`) is taken, its SNS signature verified with a certificate fetched only from Amazon’s own host, and the subscription confirmed by the driver. Vonage, with `signatureSecret`, verifies the `sig` of signed receipts with the account’s `signatureMethod`, the `timestamp` within 5 minutes. The others sign nothing, so the callback address given to the provider carries a secret, `?secret=<reportSecret>`, checked in constant time: Vonage (0.1.7) for an account without signed receipts (with both set, both are checked), Infobip (0.1.6) and Sinch (0.1.6), and since then Alibaba (0.1.10), Huawei (0.1.8), İleti Merkezi (0.1.9), Verimor (0.1.9), Tencent, ClickSend, Netgsm and Azure Communication Services (Event Grid signs no event; its validation is answered only towards Event Grid’s own host), each with `SMS_<DRIVER>_REPORT_SECRET`; without one the report is the developer error `leyyo.sms.report.no-secret`. Yandex Cloud posts no delivery report to an address, so its `report` is `leyyo.sms.report.unsupported`. Each README has a “Delivery reports” section with its statuses.\n\n**On a route.** On a route of `@leyyo/server`, `@SmsReports(connection?)` of `@leyyo/sms-http` (0.1.0) does it (the connection by its name in `smses`, `main` without one): it hands the address of the call (built from `X-Forwarded-Proto`, `X-Forwarded-Host` or `Host`, the path and the query), its headers and its raw body (`HttpRequest.rawBody`) to `report` before the other checks and the input pipeline, so a forged report never reaches the handler, which reads the reports with `ctx.get(SMS_REPORTS)`. Behind a gateway that rewrites the address, set the callback address in the driver’s options (`statusCallback` of Twilio, `statusUrl` of Plivo): the signature is checked over that one. The decorator is the route’s security (tags `security` and `secures-itself`, FQN `leyyo.sms.http.SmsReports`); on an application that secures every route, put `@Public()` next to it.\n\n**Writing a driver.** A driver writes `reportsOf(wire)` (a `WireReport`: the address, the headers in lower case, the body as text and as bytes) with the helpers `refuseReport`, `reportFormOf`, `reportJsonOf` and `checkReportSecret` of `SmsBase`; `SmsNotification` is what `report` takes.\n\n**Providers without reports.** A driver reads only a callback its provider documents: Kavenegar, Taqnyat, SendPulse, SendPK and kwtSMS have no delivery reports, since their callbacks are not documented or do not exist, so `report` of them refuses. A provider that signs nothing is checked by the secret in the address of the callback (Primotexto, EasySendSMS); one that signs is checked by its signature (SendSMS.ro, SMSC.ua, TurboSMS). An address that carries the report secret (`?secret=`) is a `@Secret()` field of its driver’s config, so it is never logged or shown.\n\n**What a status means.** iSMS reports `DELIVERED` when it handed the message to the operator, so the driver reads it as `sent`, not as delivered. SMS Misr has no delivery reports; SMSMessenger signs its reports.",
    examples: [
      {
        id: 'sms-reports',
        title: 'Know which texts never arrived',
        intro:
          'Support keeps hearing “I never got the code”, and nobody could say whether the text left, reached the operator or died on the way. Twilio calls back with the fate of every message; the route takes only calls Twilio signed, and logs each report. Anyone who finds the address could post a fake “delivered”, so a call with the same body and no valid signature never reaches the handler. The calls are sent to the application in the process here, with the bytes of the body as they came.',
        kind: 'run',
        logs: false,
        code: `import { createHmac } from 'node:crypto'; // hide
import { defineNamespace, Fqn, Input, logger, Output, type HandlerContext } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { SmsHost } from '@leyyo/sms'; // hide
import { SMS_REPORTS, SmsReports } from '@leyyo/sms-http';
import { SmsTwilio } from '@leyyo/sms-twilio';
import { FetchProvider } from '@leyyo/http-fetch';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

// src/notify/sms-report.api.ts
const log = logger.named('velo.notify.SmsReports');

// the contract of the route; the controller below serves it
@HttpApi('/sms')
class SmsReportApi {
  @Post('/twilio/status')
  @SmsReports('twilio') // verified against the raw body, before anything parses the call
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

// src/notify/sms-report.controller.ts
const FQN = defineNamespace('velo.notify');

@Fqn(FQN) // a name that lasts: logs and errors name the class by it, through a rename or a minifier
@Controller()
class SmsReportController extends SmsReportApi {}

// src/main.ts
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
          'At Velo the API gateway puts every provider callback on a queue as it came, so a slow consumer never makes Vonage wait, and a consumer reads them later. Vonage signs nothing, so the address given to Vonage carries a secret, and `report` checks it wherever the call is read: in a route or, as here, in a queue consumer.',
        kind: 'run',
        logs: false,
        code: `import { smses } from '@leyyo/sms';
import { SmsHost } from '@leyyo/sms'; // hide
import { SmsVonage } from '@leyyo/sms-vonage';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
FetchProvider.create().attach();
SmsVonage.named('vonage').configure({ apiKey: 'velo-key', apiSecret: 'velo-secret', reportSecret: 'r3p0rt-s3cret' }).attach(); // SMS_VONAGE_REPORT_SECRET
const app = await testKit.app({ classes: [SmsHost] }); // hide

// src/notify/receipts.consumer.ts: a callback as the gateway kept it, address, headers and body
const call = {
  url: 'https://api.velo.example/sms/vonage/receipts?secret=r3p0rt-s3cret',
  headers: { 'content-type': 'application/json' },
  body: '{"msisdn":"905321234567","to":"Velo","messageId":"0A0000000123ABCD1","status":"delivered","err-code":"0","message-timestamp":"2026-11-26 09:14:03"}',
};
const reports = await smses.get('vonage').report(call); // a wrong secret throws SmsReportSignatureError
out('reports', reports); // reports may come twice or late: act on the latest \`at\` of a messageId
await app.stop(); // hide`,
      },
    ],
    nest: 'A controller per provider that checks its signature by hand (`twilio.validateRequest`), with the raw body kept by a middleware written for it; providers that sign nothing are often left unchecked.',
  },
  {
    id: 'verify',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'One-time codes the application never sees',
    summary:
      "`@leyyo/sms/verify` is an area of its own for the providers’ verification APIs (Twilio Verify, Vonage Verify, Infobip 2FA, Sinch Verification): the provider makes the code, sends it, keeps it and checks it, so the application stores no code, and the id holds no number and no code. A driver is the `/verify` entry of its provider’s package: `SmsVerifyTwilio` of `@leyyo/sms-twilio/verify`, `SmsVerifyVonage` of `@leyyo/sms-vonage/verify`, `SmsVerifyInfobip` of `@leyyo/sms-infobip/verify` and `SmsVerifySinch` of `@leyyo/sms-sinch/verify`, each with its own config (`SmsVerifyTwilio.configure(SMS_VERIFY_TWILIO_CONFIG)` reads `SMS_VERIFY_TWILIO_*`; `SMS_VERIFY_EAGER` for all). `sendCode({ to, channel?, locale? })` starts a verification, `channel` being `sms` (the default), `voice` or `email` where the driver offers it, and answers `{ verificationId, to, channel, status: 'pending' }`; `checkCode({ verificationId, code })` answers `{ verificationId, status, isApproved }`. A class takes a connection with `@InjectSmsVerify()` (`main`) or `@InjectSmsVerify(name)`, code anywhere with `smsVerifies.get(name)`.\n\n**A wrong code is an answer.** The providers answer a wrong code each their own way (a 200 with `pending` at Twilio, a 400 at Vonage, a 200 with `pinError` at Infobip); here it is a status, never an error: `pending` (sent, also after a wrong code that may be tried again), `approved`, `expired`, `failed` (no try left, or canceled). Only a verification the provider no longer knows is an error, `SmsVerifyNotFoundError` (404): start a new one. Checked before the driver (`SmsVerifyInvalidError`, 400, with `field`): `to` (E.164, or an e-mail address for `email`), `channel`, `locale` (a language tag), `verification-id`, `code` (3 to 12 letters and digits). The other errors are `SmsVerifyUnavailableError` (503, the only one that marks an optional connection down), `SmsVerifyAuthenticationError`, `SmsVerifyQuotaError` (429), `SmsVerifyTimeoutError` (504, `callTimeoutMs`, 1 minute), `SmsVerifyRejectedError` (422) and `SmsVerifyProviderError` (502), the provider’s code as `reason`.\n\n**Health, metrics and tests.** `SmsVerifyHost` (it joins on import) opens eager connections at start, checks every config and gives each connection a health check, `smsverify-<name>`; the metrics are `smsverify_calls_total{connection, op, outcome}`, `smsverify_call_duration_seconds` and `smsverify_checks_total{connection, status}`, never a number, a code or an id as a label. In tests, `SmsVerifyMemory` of `@leyyo/sms/testing` sends nothing and keeps the code, which a test reads with `codeOf(verificationId)` as the user would read the message; it has `failNext(e)`, `failOpen(e)` and the options `codeLength`, `ttlMs`, `maxAttempts` and `channels`. `smsVerifySuite` of `@leyyo/sms-testing` is the behaviour every verification driver must have. Why at the provider: making the code, storing it hashed, expiring it, counting wrong tries and limiting resends is security code every team writes again, and switching the provider changes the setup line only.",
    examples: [
      {
        id: 'sms-verify',
        title: 'Confirm the rider’s phone at sign-up',
        intro:
          'Velo confirms a rider’s phone number before the first rental. Riders mistype codes, and a mistyped code should ask them to try again, not end in a 500. The service never sees the code: Twilio Verify makes it, sends it and checks it in production; a memory connection stands in for it here, and the code it would have sent is read from it.',
        kind: 'run',
        logs: false,
        code: `import { container, Injectable } from '@leyyo/core';
import { InjectSmsVerify, type SmsVerifyBase } from '@leyyo/sms/verify';
import { SmsVerifyHost } from '@leyyo/sms/verify'; // hide
import { SmsVerifyMemory } from '@leyyo/sms/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = SmsVerifyMemory.create().configure({}).attach(); // hide

// src/riders/phone-confirmation.service.ts
@Injectable()
class PhoneConfirmation {
  @InjectSmsVerify()
  accessor verify!: SmsVerifyBase; // main.ts: SmsVerifyTwilio.configure(SMS_VERIFY_TWILIO_CONFIG).attach()

  start(phone: string) {
    return this.verify.sendCode({ to: phone }); // the provider makes the code and texts it
  }

  async confirm(verificationId: string, code: string) {
    const { isApproved, status } = await this.verify.checkCode({ verificationId, code });
    return isApproved ? 'confirmed' : status; // 'pending': wrong, try again; 'expired' or 'failed': send a new one
  }
}

const app = await testKit.app({ classes: [SmsVerifyHost, PhoneConfirmation] }); // hide
// when the rider asks for a code, and when they type it
const confirmation = container.get(PhoneConfirmation);
const { verificationId } = await confirmation.start('+905321234567');
// hide-start
const typed = memory.codeOf(verificationId)!;
const mistyped = typed.slice(0, -1) + (typed.endsWith('0') ? '1' : '0');
// hide-end
out('a mistyped code', await confirmation.confirm(verificationId, mistyped));
out('the code from the text', await confirmation.confirm(verificationId, typed));
await app.stop(); // hide`,
      },
    ],
    nest: 'No verification abstraction: the provider’s SDK in a provider of your own, with the `try/catch` that tells a wrong code from an expired one from a provider that is down, and its own health indicator, metrics and timeout; a new provider changes every caller.',
  },
  {
    id: 'notifications',
    level: 'extend',
    label: 'The SMS channel of entity notifications',
    summary:
      '`@leyyo/sms/notification` is the SMS channel of the notifications of `@leyyo/entity` (an optional peer, only its types): what a record hook sends with `ctx.notify(recipients, notification)` goes out as an SMS through the SMS connection of a name, whatever driver is attached to it. `notifier.use(new SmsNotificationChannel())` adds the channel `sms` on the connection `main`. The SMS goes to the recipient’s address of the channel (`addresses.sms`, E.164); without one the delivery fails with `leyyo.sms.notification.no-address`. Its content is what the notification renders for the channel: `{ text }` or `{ template: { id, data } }`, with an optional `from`; anything else is `leyyo.sms.notification.no-content`. So a notification says once who hears what, and each channel renders its own form of it.',
    examples: [
      {
        id: 'sms-notification',
        title: 'The bike is ready, in the inbox and by SMS',
        intro:
          'Customers kept missing the inbox note that their bike was ready. The same notification now also goes out as an SMS, with a text of its own, and the hook that sends it did not change.',
        kind: 'code',
        result: 'the inbox gets `{ bike: "B-7" }`, the phone gets “Your bike is ready.”',
        code: `// src/main.ts
import { notifier } from '@leyyo/entity';
import { SmsNotificationChannel } from '@leyyo/sms/notification';

notifier.use(new SmsNotificationChannel()); // the channel sms, through the connection main

// src/rental/bike-ready.notification.ts
class BikeReady extends EntityNotification {
  readonly name = 'velo.rental.BikeReady';
  override readonly channels = ['inbox', 'sms'];
  override render(channel: string): NotificationContent {
    return channel === 'sms' ? { text: 'Your bike is ready.' } : this.toData();
  }
  toData(): NotificationContent {
    return { bike: 'B-7' };
  }
}

// in a record hook
await ctx.notify({ id: customer.id, addresses: { sms: '+12025550142' } }, new BikeReady());`,
      },
    ],
    nest: 'Nothing built in: each feature calls the SMS SDK itself, next to its mail and its push code.',
  },
  {
    id: 'providers',
    principles: ['least-privilege'],
    level: 'extend',
    label: 'The clouds, the Turkish providers, and what is not verified',
    summary:
      "The clouds take their credentials from the cloud packages: AWS End User Messaging SMS from `@leyyo/cloud-aws`, Azure Communication Services with an Entra ID token from `@leyyo/cloud-azure`; ACS with its access key, Alibaba Cloud, Tencent Cloud and Huawei Cloud sign their requests with `@leyyo/http-signers` (HMAC, ACS3, TC3, X-WSSE), without the clouds’ SDKs; Yandex Cloud Notification Service (`@leyyo/sms-yandex`, Russian numbers only) takes an IAM token as Bearer or the static access key of a service account, its requests signed with AWS Signature V4 by `awsSigV4Signer`, without `@aws-sdk/client-sns`. Bird (`@leyyo/sms-bird`) speaks the current Bird platform API (`bk_` keys, a host per region), not the legacy MessageBird API. Alibaba (in mainland China), Tencent and Huawei send only templates the provider approved, and Huawei’s channel number is an option of the connection; an account of Alibaba’s international site sends its templates to the Chinese mainland through `SendMessageWithTemplate` with `templateApi: 'send-message-with-template'` (`SMS_ALIBABA_TEMPLATE_API`; `send-sms` stays the default). Sinch put its standalone SMS REST API on end of sale on 15 April 2026 and points new projects to the SMS channel of its Conversation API; `api: 'conversation'` (`SMS_SINCH_API`) sends through it with the same driver. The Turkish providers (Netgsm with its token login, İleti Merkezi, Verimor, Mutlucell’s XML gateway, Mobildev’s XML API) take İYS options for commercial messages and answer their own part counts. The five refuse a sender id that breaks BTK’s decision 2025/DK-YED/398 before the call (`SmsInvalidError`, `field` `from`), and as the connection’s own sender at start (`leyyo.sms.<driver>.wrong-sender-id`): since 2026-04-01 an alphanumeric sender id in Turkey has 3 to 11 characters, does not start or end with a space, has no two spaces in a row and no `O` or `I` standing in for a digit. Every driver has run against a fake of its provider; the runs on real accounts, and what the fakes could only guess (the reason AWS answers for a bad number, ACS’s other codes, the answers of Mutlucell and Verimor, Huawei’s digest form), are still to do. Bird and Yandex, experimental like the others, have run only against a fake of their API too (their `test/live.test.ts` sends one real SMS when a key is set), and a signed Vonage send has not been run against Vonage yet (no account with a signature secret at hand). Verification codes (OTP) and delivery reports have their sections above. The packages export what they know: the base `SMS_DEFAULT_NAME` (`main`), `SMS_RECIPIENT_CONCURRENCY` (4 calls at once for the drivers that take one number per call), `SmsEncodingItems` (`gsm-7`, `ucs-2`) and `SmsSenderKindItems` (`alphanumeric`, `phone`, `short-code`); the regions `SMS_ALIBABA_SINGAPORE_BASE_URL`, `SMS_ALIBABA_JAKARTA_BASE_URL` and `SMS_ALIBABA_FRANKFURT_BASE_URL` (`https://dysmsapi.eu-central-1.aliyuncs.com/`), `SMS_HUAWEI_BEIJING_BASE_URL` and `SMS_HUAWEI_SINGAPORE_BASE_URL`, `SMS_TENCENT_INTL_ENDPOINT` (`https://sms.intl.tencentcloudapi.com`), `SMS_SINCH_BASE_URLS` (`us`, `eu`, `au`, `br`, `ca`), `SMS_SINCH_OAUTH_BASE_URLS` (`us`, `eu`) and `SMS_SINCH_CONVERSATION_BASE_URLS`; the test addresses `SMS_NETGSM_SANDBOX_URL` (`https://ext-sandbox.netgsm.com.tr`) and `SMS_MOBILDEV_TEST_URL` (`https://test-xmlapi.mobildev.com`); `SMS_ACS_SCOPE` (`https://communication.azure.com/.default`); and the limits checked before the call: `SMS_ACS_MAX_RECIPIENTS` (100) and `SMS_ACS_MAX_TEXT` (2,048 characters), `SMS_HUAWEI_MAX_RECIPIENTS` (500), `SMS_NETGSM_MAX_RECIPIENTS` (100), `SMS_ILETIMERKEZI_MAX_RECIPIENTS` and `SMS_VERIMOR_MAX_RECIPIENTS` (50,000), `SMS_YANDEX_MAX_TEXT` (1,600 characters, 10 segments).\n\n**What surprises with some providers.** SMSEagle is a device in your own network, so its `baseUrl` is required, and plain `http` to it needs `insecure` with a reason or a trusted host, as every connection does. Jusibe sends to Nigerian numbers only and SendHub to +1 numbers only; a number of another country is refused before the call. iSMS takes calls only from an IP whitelisted in its panel, and `agreedTerm` of its options accepts its terms. SMSMessenger has no sender field, so a `from` is refused rather than dropped. CheapGlobalSMS takes one recipient a call, so a message to many is one call each.",
    examples: [
      {
        id: 'sms-limits',
        title: 'A campaign split for Netgsm',
        intro:
          'The deposit campaign goes to 250 riders in Turkey through Netgsm, which takes at most 100 numbers a call. The drivers export their limits, so the campaign job splits the list by them instead of finding out from a refusal after the first hundred.',
        kind: 'run',
        logs: false,
        code: `import { SMS_NETGSM_MAX_RECIPIENTS } from '@leyyo/sms-netgsm';

// src/campaigns/campaign.job.ts
function batchesOf(numbers: string[]): string[][] {
  const batches: string[][] = [];
  for (let at = 0; at < numbers.length; at += SMS_NETGSM_MAX_RECIPIENTS) {
    batches.push(numbers.slice(at, at + SMS_NETGSM_MAX_RECIPIENTS)); // one call each
  }
  return batches;
}

const riders = Array.from({ length: 250 }, (_, index) => \`+90532\${String(index).padStart(7, '0')}\`);
out('batchSizes', batchesOf(riders).map((batch) => batch.length));`,
      },
    ],
    nest: 'Each cloud’s SDK and credential chain; Turkish providers through hand-written HTTP clients.',
  },
  {
    id: 'own-driver',
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A driver extends `SmsBase<N, O, C>` and implements `open()`, `disconnect(native)`, `deliver(native, wire, signal)` (answering `SmsDelivery`: the results per recipient and a `batchId`) and `errorClassOf(e)`, with `pingServer` optional and `deliverEach(wire, signal, one)` for a provider that takes one number per call. It lists its `senderChars` with their source. `smsSuite` of `@leyyo/sms-testing` is the behaviour every driver must have: the checks, partial results, the classes of its errors, one listed sender character taken and one unlisted refused.',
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
      speaks:
        'Twilio Messages API, one number per call; a Messaging Service for `sendAt`; Twilio Verify in `/verify`',
    },
    {
      pkg: '@leyyo/sms-vonage',
      cls: 'SmsVonage',
      config: 'SMS_VONAGE_CONFIG',
      speaks:
        'Vonage SMS API; signed requests and receipts with `signatureSecret` and `signatureMethod` (`SmsVonageSignatureMethod`); Vonage Verify in `/verify`',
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
      pkg: '@leyyo/sms-bird',
      cls: 'SmsBird',
      config: 'SMS_BIRD_CONFIG',
      speaks:
        'Bird platform SMS API (`bk_` keys, `us1` or `eu1`), one number per call; delivery reports signed by Standard Webhooks',
    },
    {
      pkg: '@leyyo/sms-sinch',
      cls: 'SmsSinch',
      config: 'SMS_SINCH_CONFIG',
      speaks:
        "Sinch SMS REST API (batches), an API token or OAuth, or the SMS channel of the Conversation API (`api: 'conversation'`); `region` (`SmsSinchRegion`), delivery reports (`SmsSinchDeliveryReport`); Sinch Verification in `/verify`",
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
      speaks: 'Infobip `sms/3/messages`, Basic; Infobip 2FA in `/verify`',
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
        'Alibaba Cloud `SendSms` (templates) and `SendMessageToGlobe` (texts), ACS3; the message type (`SmsAlibabaMessageType`); `templateApi` for `SendMessageWithTemplate`',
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
      pkg: '@leyyo/sms-yandex',
      cls: 'SmsYandex',
      config: 'SMS_YANDEX_CONFIG',
      speaks:
        'Yandex Cloud Notification Service `Publish`, Russian numbers only, one number per call; an IAM token or a static access key (AWS Signature V4); no delivery reports',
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
    {
      pkg: '@leyyo/sms-bandwidth',
      cls: 'SmsBandwidth',
      config: 'SMS_BANDWIDTH_CONFIG',
      speaks: 'Bandwidth Messaging API v2, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-bulksmsnigeria',
      cls: 'SmsBulksmsnigeria',
      config: 'SMS_BULKSMSNIGERIA_CONFIG',
      speaks: 'BulkSMSNigeria REST API v2, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-cellsynt',
      cls: 'SmsCellsynt',
      config: 'SMS_CELLSYNT_CONFIG',
      speaks:
        'Cellsynt HTTP SMS gateway, the user name and password in the form body, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-clickatell',
      cls: 'SmsClickatell',
      config: 'SMS_CLICKATELL_CONFIG',
      speaks: 'Clickatell One API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-cm',
      cls: 'SmsCm',
      config: 'SMS_CM_CONFIG',
      speaks:
        'CM.com Business Messaging API, the SMS channel only, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-dexatel',
      cls: 'SmsDexatel',
      config: 'SMS_DEXATEL_CONFIG',
      speaks:
        'Dexatel Messages API, the SMS channel only, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-esms',
      cls: 'SmsEsms',
      config: 'SMS_ESMS_CONFIG',
      speaks:
        'eSMS (Vietnam) customer care SMS API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-gatewayapi',
      cls: 'SmsGatewayapi',
      config: 'SMS_GATEWAYAPI_CONFIG',
      speaks:
        'GatewayAPI Mobile Messaging API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-kaleyra',
      cls: 'SmsKaleyra',
      config: 'SMS_KALEYRA_CONFIG',
      speaks: 'Kaleyra.io SMS API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-messente',
      cls: 'SmsMessente',
      config: 'SMS_MESSENTE_CONFIG',
      speaks:
        'Messente Omnichannel API, the SMS channel only, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-mitto',
      cls: 'SmsMitto',
      config: 'SMS_MITTO_CONFIG',
      speaks: 'Mitto SMS API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-mocean',
      cls: 'SmsMocean',
      config: 'SMS_MOCEAN_CONFIG',
      speaks: 'MoceanSMS REST API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-msg91',
      cls: 'SmsMsg91',
      config: 'SMS_MSG91_CONFIG',
      speaks: 'MSG91 Flow API (Send SMS), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-octopush',
      cls: 'SmsOctopush',
      config: 'SMS_OCTOPUSH_CONFIG',
      speaks: 'Octopush HTTP API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-ovh',
      cls: 'SmsOvh',
      config: 'SMS_OVH_CONFIG',
      speaks:
        'OVHcloud API, the SMS jobs of a service, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-seven',
      cls: 'SmsSeven',
      config: 'SMS_SEVEN_CONFIG',
      speaks: 'seven.io REST API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-skebby',
      cls: 'SmsSkebby',
      config: 'SMS_SKEBBY_CONFIG',
      speaks: 'Skebby REST API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsapi',
      cls: 'SmsSmsapi',
      config: 'SMS_SMSAPI_CONFIG',
      speaks:
        'SMSAPI HTTP API with an OAuth token, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsfactor',
      cls: 'SmsSmsfactor',
      config: 'SMS_SMSFACTOR_CONFIG',
      speaks: 'SMSFactor SMS API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsglobal',
      cls: 'SmsSmsglobal',
      config: 'SMS_SMSGLOBAL_CONFIG',
      speaks: 'SMSGlobal REST API v2, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsru',
      cls: 'SmsSmsru',
      config: 'SMS_SMSRU_CONFIG',
      speaks:
        'SMS.ru HTTP API, the `api_id` in the form body, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsto',
      cls: 'SmsSmsto',
      config: 'SMS_SMSTO_CONFIG',
      speaks: 'SMS.to SMS API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-spirius',
      cls: 'SmsSpirius',
      config: 'SMS_SPIRIUS_CONFIG',
      speaks: 'Spirius REST SMS API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-textmagic',
      cls: 'SmsTextmagic',
      config: 'SMS_TEXTMAGIC_CONFIG',
      speaks: 'Textmagic REST API v2, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-tyntec',
      cls: 'SmsTyntec',
      config: 'SMS_TYNTEC_CONFIG',
      speaks: 'tyntec SMS API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-websms',
      cls: 'SmsWebsms',
      config: 'SMS_WEBSMS_CONFIG',
      speaks: 'websms REST API, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-aspsms',
      cls: 'SmsAspsms',
      config: 'SMS_ASPSMS_CONFIG',
      speaks:
        'ASPSMS JSON API (Switzerland), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-cpsms',
      cls: 'SmsCpsms',
      config: 'SMS_CPSMS_CONFIG',
      speaks: 'CPSMS.dk HTTP API (Denmark), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-firetext',
      cls: 'SmsFiretext',
      config: 'SMS_FIRETEXT_CONFIG',
      speaks: 'FireText SMS API (UK), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-kavenegar',
      cls: 'SmsKavenegar',
      config: 'SMS_KAVENEGAR_CONFIG',
      speaks: 'Kavenegar REST API (Iran), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-labsmobile',
      cls: 'SmsLabsmobile',
      config: 'SMS_LABSMOBILE_CONFIG',
      speaks:
        'LabsMobile http/POST JSON API (Spain, Latin America), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-altiria',
      cls: 'SmsAltiria',
      config: 'SMS_ALTIRIA_CONFIG',
      speaks:
        'Altiria REST API at `api.altiria.com` (Spain, Latin America), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-taqnyat',
      cls: 'SmsTaqnyat',
      config: 'SMS_TAQNYAT_CONFIG',
      speaks:
        'Taqnyat SMS API (Saudi Arabia), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-turbosms',
      cls: 'SmsTurbosms',
      config: 'SMS_TURBOSMS_CONFIG',
      speaks:
        'TurboSMS HTTP API (Ukraine), SMS only, never Viber, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-primotexto',
      cls: 'SmsPrimotexto',
      config: 'SMS_PRIMOTEXTO_CONFIG',
      speaks:
        'Primotexto API (France), a notification or a marketing message, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-sendpulse',
      cls: 'SmsSendpulse',
      config: 'SMS_SENDPULSE_CONFIG',
      speaks:
        'SendPulse SMS API (Ukraine) with OAuth client credentials, one campaign per recipient, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-sendpk',
      cls: 'SmsSendpk',
      config: 'SMS_SENDPK_CONFIG',
      speaks:
        'SendPK API (Pakistan), approved templates only, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-sendsms',
      cls: 'SmsSendsms',
      config: 'SMS_SENDSMS_CONFIG',
      speaks:
        'SendSMS.ro sendSMS Hub API (Romania), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsc',
      cls: 'SmsSmsc',
      config: 'SMS_SMSC_CONFIG',
      speaks:
        'SMSC.ua API (Ukraine), an outcome per number, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-1s2u',
      cls: 'Sms1s2u',
      config: 'SMS_1S2U_CONFIG',
      speaks:
        '1s2U API (FQN prefix `leyyo.sms.sms-1s2u`, since a segment never starts with a digit), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-easysendsms',
      cls: 'SmsEasysendsms',
      config: 'SMS_EASYSENDSMS_CONFIG',
      speaks:
        'EasySendSMS API, one number per call, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-kwtsms',
      cls: 'SmsKwtsms',
      config: 'SMS_KWTSMS_CONFIG',
      speaks:
        'kwtSMS API (Kuwait), the numbers validated first, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smseagle',
      cls: 'SmsSmseagle',
      config: 'SMS_SMSEAGLE_CONFIG',
      speaks:
        'SMSEagle API v2, a hardware SMS gateway in your own network (`baseUrl` is required), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsmisr',
      cls: 'SmsSmsmisr',
      config: 'SMS_SMSMISR_CONFIG',
      speaks:
        'SMS Misr API v2 (Egypt), templates for one-time codes only, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-isms',
      cls: 'SmsIsms',
      config: 'SMS_ISMS_CONFIG',
      speaks:
        'iSMS JSON API (Malaysia), from a whitelisted IP, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-jusibe',
      cls: 'SmsJusibe',
      config: 'SMS_JUSIBE_CONFIG',
      speaks:
        'Jusibe HTTP API (Nigeria), Nigerian numbers only, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsmessenger',
      cls: 'SmsSmsmessenger',
      config: 'SMS_SMSMESSENGER_CONFIG',
      speaks:
        'SMSMessenger REST API (South Africa), no sender of your own, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-cheapglobalsms',
      cls: 'SmsCheapglobalsms',
      config: 'SMS_CHEAPGLOBALSMS_CONFIG',
      speaks:
        'CheapGlobalSMS HTTP API v1, one call per recipient, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-sendhub',
      cls: 'SmsSendhub',
      config: 'SMS_SENDHUB_CONFIG',
      speaks:
        'SendHub REST API, +1 numbers only, through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smspoh',
      cls: 'SmsSmspoh',
      config: 'SMS_SMSPOH_CONFIG',
      speaks: 'SMSPoh REST API v3 (Myanmar), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsir',
      cls: 'SmsSmsir',
      config: 'SMS_SMSIR_CONFIG',
      speaks: 'SMS.ir REST API v1 (Iran), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-asanak',
      cls: 'SmsAsanak',
      config: 'SMS_ASANAK_CONFIG',
      speaks: 'Asanak web service v2 (Iran), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsgatewayhub',
      cls: 'SmsSmsgatewayhub',
      config: 'SMS_SMSGATEWAYHUB_CONFIG',
      speaks:
        'SMSGatewayHub SMS API (India), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-unisender',
      cls: 'SmsUnisender',
      config: 'SMS_UNISENDER_CONFIG',
      speaks:
        'Unisender HTTP API, the method `sendSms` (Russia and Belarus), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-smsmasivos',
      cls: 'SmsSmsmasivos',
      config: 'SMS_SMSMASIVOS_CONFIG',
      speaks: 'SMS Masivos SMS API (Mexico), through `HttpClient` of `@leyyo/http`, without an SDK',
    },
    {
      pkg: '@leyyo/sms-ebulksms',
      cls: 'SmsEbulksms',
      config: 'SMS_EBULKSMS_CONFIG',
      speaks: 'EbulkSMS JSON API (Nigeria), through `HttpClient` of `@leyyo/http`, without an SDK',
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
    is: 'the options every driver shares: `from`, `connectTimeoutMs`, `callTimeoutMs`, `eager`; `SmsSettings` their defaults; `SmsErrorClass` the classes `errorClassOf` answers',
  },
  {
    name: 'SmsSetup',
    is: 'what `SmsX.configure(...)` answers: `.named(name)`, `.optional()`, `.hook(...)`, `.attach()`; one per driver',
  },
  { name: 'SmsPool', is: '`smses`: `get(name?)`, `get(Class, name?)`, `hook(...)`' },
  { name: 'SmsHook', is: '`opened`, `closed` of a connection' },
  { name: 'SmsOutcome', is: 'the `outcome` label of `smsMetrics`' },
  {
    name: 'SmsVerifyBase',
    is: 'a verification connection of `@leyyo/sms/verify`: `sendCode({ to, channel?, locale? })`, `checkCode({ verificationId, code })`; `smsVerifies`, `@InjectSmsVerify(name?)`, `SmsVerifyHost`',
  },
  {
    name: 'SmsSchedule',
    is: '`smsSchedule` of `@leyyo/sms/delayed`: `send(connection, message, options)`, with `SmsScheduleOptions` (`runAt` or `delayMs`, `key`, `onExists`, `records`, `skipWhen`)',
  },
  {
    name: 'SmsSendJob',
    is: 'the delayed job of `@leyyo/sms/delayed` that sends a scheduled SMS (`leyyo.sms.SmsSendJob`); its data is `SmsSendData`: `connection`, `message` without `sendAt`, `records`, `skipWhen`',
  },
];
