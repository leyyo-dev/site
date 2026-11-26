/**
 * The e-mail page (`/email/`), in four parts: a message and its sender, the checks
 * before a send, templates of the provider; the drivers and what each sends, errors, optional
 * connections, health and metrics; the clouds and their credentials, a driver of your own. The
 * examples send through `EmailMemory` of `@leyyo/email/testing`, and through real drivers pointed
 * at a fake provider in the process (`baseUrl`), so the request each provider gets is shown as it
 * is. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate email` (`commands/examples.cjs`); its outputs go into
 * `email.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** A fake provider in the process: it keeps what it got and answers as the provider would. */
const FAKE = `const got: { method: string; path: string; auth?: string; body: unknown }[] = [];
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const path = req.url ?? '';
    const auth = req.headers.authorization ?? req.headers['x-postmark-server-token'] ?? req.headers['api-key'];
    got.push({ method: req.method ?? '', path, auth: auth === undefined ? undefined : '<key>', body: raw === '' ? undefined : JSON.parse(raw) });
    const answer = (status: number, body?: unknown, headers: Record<string, string> = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    if (path === '/emails') return answer(200, { id: 're_8f2c' }); // Resend
    if (path === '/v3/scopes') return answer(200, { scopes: ['mail.send'] }); // SendGrid connect
    if (path === '/v3/mail/send') return answer(202, undefined, { 'x-message-id': 'sg_41aa' });
    if (path === '/server') return answer(200, { Name: 'velo' }); // Postmark connect
    if (path === '/email' || path === '/email/withTemplate') return answer(200, { MessageID: 'pm-77', ErrorCode: 0 });
    if (path === '/v3/account') return answer(200, { email: 'ops@velo.example' }); // Brevo connect
    if (path === '/v3/smtp/email') return answer(201, { messageId: '<201@smtp-relay.mailin.fr>' });
    answer(404, { message: 'not found' });
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;`;

export const EMAIL_SECTIONS: readonly PiiSink[] = [
  {
    id: 'send',
    principles: ['inversion-of-control'],
    level: 'beginner',
    label: 'A message and its sender',
    summary:
      "An application sends e-mail through a named connection of `@leyyo/email`, whatever the provider: `EmailSmtp`, `EmailResend`, `EmailSes` and the other drivers all have the same `send(message)`, setup, lifecycle, health check, metrics and errors, and the code that sends never names the provider. A connection is set up once in `main.ts` (`EmailResend.configure(EMAIL_RESEND_CONFIG)` reads `EMAIL_RESEND_*`), opened at bootstrap by `EmailHost` and closed at shutdown; a class takes it with `@InjectEmail()` (`main`) or `@InjectEmail('alerts')`, code anywhere with `emails.get(name)`. A message has `from`, `to`, `cc`, `bcc`, `replyTo`, `subject`, `text`, `html`, `attachments`, `headers` and `tags`; a recipient is a string (`Ada Lovelace <ada@mail.example>`) or `{ address, name }`, and `from` falls back to the connection’s own. `send` answers the provider’s `messageId` and the `accepted` addresses. `EmailMemory` of `@leyyo/email/testing` sends nothing and keeps every message as a driver gets it, for tests.",
    examples: [
      {
        id: 'email-send',
        title: 'A rental is ready',
        intro:
          'A service sends through the injected connection; the memory connection shows the message as every driver gets it.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { EmailHost, InjectEmail, type EmailBase } from '@leyyo/email';
import { EmailMemory } from '@leyyo/email/testing';
import { testKit } from '@leyyo/test';

@Injectable()
class RentalMailer {
  @InjectEmail() accessor email!: EmailBase;

  ready(rental: { id: string; email: string; name: string }) {
    return this.email.send({
      to: { address: rental.email, name: rental.name },
      cc: 'Branch Kadıköy <kadikoy@velo.example>',
      subject: 'Your rental is ready',
      text: \`Rental \${rental.id} waits at the branch.\`,
      html: \`<p>Rental <b>\${rental.id}</b> waits at the branch.</p>\`,
      tags: ['rental', 'kind=ready'],
    });
  }
}

let memory!: EmailMemory;
const app = await testKit.app({
  classes: [EmailHost, RentalMailer],
  setup: () => void (memory = EmailMemory.create().configure({ from: 'Velo <noreply@velo.example>' }).attach()), // main.ts: EmailResend.configure(EMAIL_RESEND_CONFIG)
});
const sent = await app.get(RentalMailer).ready({ id: 'R-1001', email: 'Zofia.Wojcik@Mail.Example', name: 'Zofia Wójcik' });
out('send answered', sent);
const wire = memory.last!;
out('what a driver gets', { from: wire.from.formatted, to: wire.to.map((a) => a.formatted), cc: wire.cc?.map((a) => a.formatted), recipients: wire.recipients, subject: wire.subject, tags: wire.tags });
await app.stop();`,
      },
    ],
    nest: '`@nestjs-modules/mailer` on nodemailer: SMTP or a nodemailer transport per provider, each with its own options and errors; a provider’s HTTP API needs its own SDK and its own service.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'beginner',
    label: 'Checked before anything is sent',
    summary:
      '`send` checks the message before a byte leaves and fails with `EmailInvalidError` (400), its `field` naming the part: at least one recipient in `to`, `cc` or `bcc`; a subject of one line; a text or an HTML body (or a template); addresses that are addresses; names, headers and file names without a line break (a line break in a header is how a message gets extra recipients injected); and no header the message’s own fields set (`From`, `To`, `Subject`, ...). A `from` of the connection that is no mailbox stops the connect (`leyyo.email.wrong-from`). The memory connection checks the same way, so a test finds a bad message before production does.',
    examples: [
      {
        id: 'email-checks',
        title: 'Five messages that never leave',
        intro: 'Each refused with the field it is about; nothing reaches the connection.',
        kind: 'run',
        logs: false,
        code: `import { EmailHost } from '@leyyo/email';
import { EmailMemory } from '@leyyo/email/testing';
import { testKit } from '@leyyo/test';

let memory!: EmailMemory;
const app = await testKit.app({ classes: [EmailHost], setup: () => void (memory = EmailMemory.create().configure({ from: 'noreply@velo.example' }).attach()) });
const tries: Record<string, Parameters<EmailMemory['send']>[0]> = {
  'no recipient': { subject: 'Hi', text: 'x' },
  'a subject of two lines': { to: 'ada@mail.example', subject: 'Hi\\nBcc: all@mail.example', text: 'x' },
  'a name with a line break': { to: { address: 'ada@mail.example', name: 'Ada\\r\\nBcc: all@mail.example' }, subject: 'Hi', text: 'x' },
  'a header the message sets': { to: 'ada@mail.example', subject: 'Hi', text: 'x', headers: { Bcc: 'all@mail.example' } },
  'no address': { to: 'ada at mail', subject: 'Hi', text: 'x' },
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
    nest: 'nodemailer checks little before it talks to the server; a header with a line break is the application’s to catch.',
  },
  {
    id: 'templates',
    level: 'beginner',
    label: 'Templates stored at the provider',
    summary:
      'A message carries its own content or a template stored at the provider: `template: { id, data }`, the provider’s id or name and its variables. With a template, `text` and `html` are refused and `subject` is optional (the template’s own when missing); each driver sends it in its provider’s fields (Resend `template.variables`, SendGrid `dynamic_template_data`, Postmark `TemplateModel`, Brevo `params`). A driver whose provider has no stored templates (SMTP, Microsoft Graph, Gmail, Yandex, ACS, Scaleway, Cloudflare, Oracle) refuses a template message, one whose provider numbers its templates (Brevo, Mailjet, Tencent) refuses an id that is no number, each before the call. `data` may hold personal data; the package never logs it.',
    examples: [
      {
        id: 'email-templates',
        title: 'A template, and two that are refused',
        intro:
          'The memory connection takes a template; a template with a body of its own is refused there, and Brevo refuses an id that is not a number before any call.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EmailHost } from '@leyyo/email';
import { EmailMemory } from '@leyyo/email/testing';
import { EmailBrevo } from '@leyyo/email-brevo';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

${FAKE}

let memory!: EmailMemory;
let brevo!: EmailBrevo;
const app = await testKit.app({
  classes: [EmailHost],
  setup: () => {
    FetchProvider.create().attach();
    memory = EmailMemory.create().configure({ from: 'noreply@velo.example' }).attach();
    brevo = EmailBrevo.named('newsletter').configure({ apiKey: 'xkeysib-test', baseUrl, from: 'news@velo.example' }).attach();
  },
});
await memory.send({ to: 'zofia@mail.example', template: { id: 'rental-ready', data: { name: 'Zofia', rental: 'R-1001' } } });
out('a template message, as a driver gets it', { template: memory.last!.template, subject: memory.last!.subject });

const refusal = (p: Promise<unknown>) => p.then(() => 'sent', (e: Error & { params: Record<string, unknown> }) => ({ error: e.name, field: e.params['field'] }));
out('a template with a body of its own', await refusal(memory.send({ to: 'zofia@mail.example', template: { id: 'rental-ready', data: {} }, text: 'Hi' })));
const before = got.length;
out('Brevo, an id that is not a number', await refusal(brevo.send({ to: 'zofia@mail.example', template: { id: 'rental-ready', data: {} } })));
out('calls to Brevo for it', got.length - before);
await app.stop();
fake.close();`,
      },
    ],
    nest: 'Templates are rendered in the application (Handlebars, Pug) or sent through each provider’s SDK with its own field names.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'The drivers, and what each provider gets',
    summary:
      'Nineteen drivers share the base and differ only in how they deliver. The HTTP drivers speak their provider’s API through `HttpClient` of `@leyyo/http`, without the provider’s SDK (the application attaches an http-client provider: `@leyyo/http-fetch` or `@leyyo/http-axios`); SMTP runs on nodemailer, SES and Yandex on the AWS SDK, Oracle on the OCI SDK. Each driver turns the same message into its provider’s body: recipients as `"Name" <address>` or objects, tags as the provider’s tags or categories, attachments in base64, a template in its fields. `baseUrl` points a driver at a proxy or a fake, as here, where one message goes to four providers and the requests they got are shown as they arrived (the keys left out). The connect of some drivers reads something free (SendGrid its scopes, Postmark its server, Brevo its account), so a wrong key stops the start; others make no call, and a wrong key shows at the first send.',
    examples: [
      {
        id: 'email-drivers',
        title: 'One message, four providers',
        intro:
          'Resend, SendGrid, Postmark and Brevo pointed at a fake provider; the requests as they arrived.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EmailHost, emails } from '@leyyo/email';
import { EmailResend } from '@leyyo/email-resend';
import { EmailSendgrid } from '@leyyo/email-sendgrid';
import { EmailPostmark } from '@leyyo/email-postmark';
import { EmailBrevo } from '@leyyo/email-brevo';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

${FAKE}

const app = await testKit.app({
  classes: [EmailHost],
  setup: () => {
    FetchProvider.create().attach(); // the http-client area the HTTP drivers send through
    const from = 'Velo <noreply@velo.example>';
    EmailResend.named('resend').configure({ apiKey: 're_test', baseUrl, from }).attach();
    EmailSendgrid.named('sendgrid').configure({ apiKey: 'SG.test', baseUrl, from }).attach();
    EmailPostmark.named('postmark').configure({ serverToken: 'pm-test', baseUrl, from }).attach();
    EmailBrevo.named('brevo').configure({ apiKey: 'xkeysib-test', baseUrl, from }).attach();
  },
});
out('connect calls', got.map((g) => \`\${g.method} \${g.path}\`));
got.length = 0;
const message = { to: { address: 'zofia@mail.example', name: 'Zofia Wójcik' }, subject: 'Your rental is ready', text: 'Rental R-1001 waits at the branch.', tags: ['rental'] };
for (const name of ['resend', 'sendgrid', 'postmark', 'brevo']) {
  const sent = await emails.get(name).send(message);
  const request = got.at(-1)!;
  out(name, { request: \`\${request.method} \${request.path}\`, body: request.body, messageId: sent.messageId });
}
await app.stop();
fake.close();`,
      },
      {
        id: 'email-limits',
        title: 'The addresses and limits each driver knows',
        intro:
          'Exported by the drivers: their default addresses (regions, sandboxes), the OAuth scope of the clouds, and the limits a message is checked against before the call.',
        kind: 'run',
        logs: false,
        code: `import { EMAIL_DEFAULT_NAME } from '@leyyo/email';
import { EMAIL_RESEND_BASE_URL } from '@leyyo/email-resend';
import { EMAIL_SENDGRID_BASE_URL } from '@leyyo/email-sendgrid';
import { EMAIL_POSTMARK_BASE_URL } from '@leyyo/email-postmark';
import { EMAIL_BREVO_BASE_URL } from '@leyyo/email-brevo';
import { EMAIL_MAILJET_BASE_URL } from '@leyyo/email-mailjet';
import { EMAIL_MAILGUN_BASE_URL, EMAIL_MAILGUN_EU_BASE_URL } from '@leyyo/email-mailgun';
import { EMAIL_SPARKPOST_BASE_URL, EMAIL_SPARKPOST_EU_BASE_URL } from '@leyyo/email-sparkpost';
import { EMAIL_MAILTRAP_BASE_URL, EMAIL_MAILTRAP_SANDBOX_URL } from '@leyyo/email-mailtrap';
import { EMAIL_ALIBABA_BASE_URL, EMAIL_ALIBABA_FRANKFURT_BASE_URL, EMAIL_ALIBABA_SINGAPORE_BASE_URL } from '@leyyo/email-alibaba';
import { EMAIL_TENCENT_ENDPOINT, EMAIL_TENCENT_INTL_ENDPOINT, EMAIL_TENCENT_MAX_ATTACHMENT_BYTES } from '@leyyo/email-tencent';
import { EMAIL_YANDEX_ENDPOINT, EMAIL_YANDEX_REGION } from '@leyyo/email-yandex';
import { EMAIL_AZURE_GRAPH_URL, EMAIL_AZURE_MAX_ATTACHMENT_BYTES, EMAIL_AZURE_SCOPE } from '@leyyo/email-azure';
import { EMAIL_GMAIL_API_URL, EMAIL_GMAIL_SCOPE } from '@leyyo/email-gmail';
import { EMAIL_ACS_API_VERSION, EMAIL_ACS_MAX_ATTACHMENT_BYTES, EMAIL_ACS_MAX_RECIPIENTS, EMAIL_ACS_SCOPE } from '@leyyo/email-acs';
import { EMAIL_SCALEWAY_BASE_URL, EMAIL_SCALEWAY_MAX_ATTACHMENT_BYTES, EMAIL_SCALEWAY_REGION } from '@leyyo/email-scaleway';
import { EMAIL_CLOUDFLARE_BASE_URL, EMAIL_CLOUDFLARE_MAX_ATTACHMENT_BYTES, EMAIL_CLOUDFLARE_MAX_RECIPIENTS } from '@leyyo/email-cloudflare';

const mb = (bytes: number) => \`\${Math.round((bytes / 1024 / 1024) * 10) / 10} MB\`;
out('the default connection', EMAIL_DEFAULT_NAME);
out('addresses', {
  resend: EMAIL_RESEND_BASE_URL, sendgrid: EMAIL_SENDGRID_BASE_URL, postmark: EMAIL_POSTMARK_BASE_URL, brevo: EMAIL_BREVO_BASE_URL, mailjet: EMAIL_MAILJET_BASE_URL,
  mailgun: [EMAIL_MAILGUN_BASE_URL, EMAIL_MAILGUN_EU_BASE_URL], sparkpost: [EMAIL_SPARKPOST_BASE_URL, EMAIL_SPARKPOST_EU_BASE_URL], mailtrap: [EMAIL_MAILTRAP_BASE_URL, EMAIL_MAILTRAP_SANDBOX_URL],
  alibaba: [EMAIL_ALIBABA_BASE_URL, EMAIL_ALIBABA_SINGAPORE_BASE_URL, EMAIL_ALIBABA_FRANKFURT_BASE_URL], tencent: [EMAIL_TENCENT_ENDPOINT, EMAIL_TENCENT_INTL_ENDPOINT],
  yandex: { endpoint: EMAIL_YANDEX_ENDPOINT, region: EMAIL_YANDEX_REGION }, azure: EMAIL_AZURE_GRAPH_URL, gmail: EMAIL_GMAIL_API_URL,
  acs: { apiVersion: EMAIL_ACS_API_VERSION }, scaleway: { base: EMAIL_SCALEWAY_BASE_URL, region: EMAIL_SCALEWAY_REGION }, cloudflare: EMAIL_CLOUDFLARE_BASE_URL,
});
out('scopes of the clouds', { azure: EMAIL_AZURE_SCOPE, acs: EMAIL_ACS_SCOPE, gmail: EMAIL_GMAIL_SCOPE });
out('limits checked before the call', {
  azure: { attachments: mb(EMAIL_AZURE_MAX_ATTACHMENT_BYTES) },
  acs: { attachments: mb(EMAIL_ACS_MAX_ATTACHMENT_BYTES), recipients: EMAIL_ACS_MAX_RECIPIENTS },
  tencent: { attachments: mb(EMAIL_TENCENT_MAX_ATTACHMENT_BYTES) },
  scaleway: { attachments: mb(EMAIL_SCALEWAY_MAX_ATTACHMENT_BYTES) },
  cloudflare: { attachments: mb(EMAIL_CLOUDFLARE_MAX_ATTACHMENT_BYTES), recipients: EMAIL_CLOUDFLARE_MAX_RECIPIENTS },
});`,
      },
    ],
    nest: 'One SDK per provider, each with its own client, message shape and errors; switching providers rewrites the service.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'Errors, by what they mean',
    summary:
      'Whatever the provider answers, the error is one of seven classes: `EmailInvalidError` (400, found before sending), `EmailRejectedError` (422, the provider refused this message), `EmailAuthenticationError` (refused credentials or sender: a problem of the setup), `EmailQuotaError` (429), `EmailTimeoutError` (504), `EmailUnavailableError` (503, the provider cannot be reached) and `EmailProviderError` (502, anything else), the provider’s own error as the cause. A driver maps its provider’s error names first and the HTTP status after (401 and 403 authentication, 429 quota, 408 and 504 timeout, 502 and 503 unavailable, another 4xx rejected). `callTimeoutMs` (`EMAIL_CALL_TIMEOUT_MS`, 1 minute) bounds one send; at its end the send fails with `EmailTimeoutError`, though the provider may still deliver it. There are no retries in the drivers: a send that should be retried goes through a queue.',
    examples: [
      {
        id: 'email-errors',
        title: 'What Resend answers, as the error classes',
        intro:
          'A fake Resend answering its own error names and statuses, then a send slower than its limit.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { EmailHost, emails } from '@leyyo/email';
import { toErrorResult } from '@leyyo/core';
import { EmailResend } from '@leyyo/email-resend';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

const answers = [
  [401, { name: 'invalid_api_key', message: 'API key is invalid' }],
  [429, { name: 'rate_limit_exceeded', message: 'Too many requests' }],
  [422, { name: 'validation_error', message: 'Invalid \\'to\\' field' }],
  [503, { name: 'internal_server_error', message: 'Unavailable' }],
] as const;
let next = 0;
const fake = createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    if (next >= answers.length) return void setTimeout(() => res.end('{}'), 300); // a slow answer
    const [status, body] = answers[next++]!;
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;

const app = await testKit.app({
  classes: [EmailHost],
  setup: () => {
    FetchProvider.create().attach();
    EmailResend.configure({ apiKey: 're_test', baseUrl, from: 'noreply@velo.example', callTimeoutMs: 100 }).attach();
  },
});
const results: string[] = [];
for (let i = 0; i <= answers.length; i++) {
  const e = await emails.get().send({ to: 'zofia@mail.example', subject: 'Hi', text: 'x' }).then(() => undefined, (x: unknown) => x);
  const answer = toErrorResult(e);
  results.push(answer.ok ? 'sent' : \`\${(e as Error).name}: a caller of the service gets \${answer.status} \${answer.body.name}\`);
}
out('errors', results);
await app.stop();
fake.close();`,
      },
    ],
    nest: 'Each SDK throws its own errors; a 429 of SendGrid and a 429 of SES are different classes to catch.',
  },
  {
    id: 'operations',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'Optional connections, health, metrics and hooks',
    summary:
      'Every connection is required: one that cannot open at bootstrap stops the start. A connection the application can run without says so, `.optional()`: when it cannot open it is logged once as down and tried again in the background, and its sends fail at once with `EmailUnavailableError` until it is back; a send that fails as unavailable marks it down the same way. `EmailHost` gives every connection a non-critical health check (`email-<name>`, the driver’s cheapest call), and `emailMetrics` counts every send, `email_sent_total{connection, outcome}` and `email_send_duration_seconds`, the outcome being `ok`, `invalid`, `rejected`, `quota`, `timeout`, `unavailable`, `authentication` or `error`; never an address, a subject or a tag. `emails.hook(...)` hears a connection open and close (`email.opened`, `email.closed`).',
    examples: [
      {
        id: 'email-operations',
        title: 'An alerts connection that is down',
        intro:
          'The application starts without it; its sends fail at once, the main connection sends.',
        kind: 'run',
        logs: false,
        code: `import { EmailHost, EmailUnavailableError, emails } from '@leyyo/email';
import { EmailMemory } from '@leyyo/email/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [EmailHost],
  setup: () => {
    EmailMemory.create().configure({ from: 'noreply@velo.example' }).attach();
    EmailMemory.create('alerts').configure({ from: 'alerts@velo.example' }).optional().attach()
      .failOpen(new EmailUnavailableError({ connection: 'alerts', op: 'connect' })); // a provider that cannot be reached
  },
});
out('the application started', true);
const message = { to: 'ops@velo.example', subject: 'Dock d-3 is full', text: 'x' };
out('alerts', await emails.get('alerts').send(message).then(() => 'sent', (e: Error) => e.name));
out('main', (await emails.get().send(message)).messageId);
await app.stop();`,
      },
    ],
    nest: 'A transport that fails to verify is the application’s to handle; health checks and metrics are written per project.',
  },
  {
    id: 'at-a-time',
    principles: ['inversion-of-control'],
    level: 'expert',
    label: 'Sending at a time, whatever the driver',
    summary:
      'A mail is sent when `send` is called. `emailSchedule.send(connection, message, options)` of `@leyyo/email/delayed` sends it at a time instead, as a delayed job of `@leyyo/delayed` (`EmailSendJob`): at its time the job sends the message through the connection of that name, with whatever driver the connection has then. The options (`EmailScheduleOptions`) are a `runAt` with a zone or a `delayMs`, a `key` and `onExists`, and the `records` the mail is about (`recordTies.of(...)` of `@leyyo/delayed-entity`, loaded only then) with `skipWhen`: the mail is not sent once they are gone, in the trash or moved on. It answers the delayed job (`ScheduledJob`), cancelled or moved with `delayedJobs`. The job keeps the connection’s name, the message and its attachments (`EmailSendData`): text as it is and bytes in base64 (`StoredAttachment`), turned back into the same bytes when it is sent, so large files make large jobs. An unknown connection is `leyyo.email.not-found`, rejected by the promise of `send` (since 0.1.8); the message itself is checked when it is sent, so a wrong address parks the job at once, while an unavailable provider, a quota or a timeout is tried again. Delivery is at least once. `@leyyo/delayed` and `@leyyo/delayed-entity` are optional peers; every pod that runs delayed jobs imports `@leyyo/email/delayed`, so the job is known there. The delayed jobs page has the rest: the stores, the retries, parking.',
    examples: [
      {
        id: 'email-at-a-time',
        title: 'An invoice tomorrow morning, with its PDF',
        intro:
          'The memory connection and the memory store of delayed jobs; a round runs at a time moved by hand. The job keeps the PDF in base64, and the driver gets its bytes back.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { EmailHost } from '@leyyo/email';
import { emailSchedule, type EmailSendData } from '@leyyo/email/delayed';
import { EmailMemory } from '@leyyo/email/testing';
import { testKit } from '@leyyo/test';

const HOUR = 60 * 60 * 1000;
const later = (ms: number): Date => new Date(Date.now() + ms); // the time a round runs at

let memory!: EmailMemory;
const app = await testKit.app({
  classes: [EmailHost],
  setup: () => {
    memory = EmailMemory.create().configure({ from: 'Velo <noreply@velo.example>' }).attach(); // main.ts: EmailResend.configure(EMAIL_RESEND_CONFIG)
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
  },
});
const pdf = new Uint8Array([37, 80, 68, 70, 45, 49, 46, 55]); // %PDF-1.7
const invoice = await emailSchedule.send(
  'main',
  {
    to: 'zofia@mail.example',
    subject: 'Your invoice inv-1042',
    text: 'Your invoice is attached.',
    attachments: [
      { filename: 'inv-1042.pdf', content: pdf, contentType: 'application/pdf' },
      { filename: 'note.txt', content: 'Thank you for riding with Velo.' },
    ],
  },
  { delayMs: 12 * HOUR, key: 'invoice-mail:inv-1042' },
);
out('the job keeps', ((await delayedJobs.find(invoice.id))?.data as EmailSendData).attachments);
const wrong = await emailSchedule.send('main', { to: 'zofia at mail.example', subject: 'Your invoice inv-1043', text: 'x' }, { delayMs: 12 * HOUR });
out('the next morning', await delayedJobs.runDue(later(13 * HOUR)));
out(
  'what the driver got',
  memory.sent.map((m) => ({ to: m.to.map((a) => a.address), subject: m.subject, attachments: m.attachments.map((a) => ({ filename: a.filename, content: a.filename.endsWith('.pdf') ? [...a.content] : Buffer.from(a.content).toString() })) })),
);
out('the wrong address', (await delayedJobs.find(wrong.id))?.lastError);
const codeOf = async (f: () => Promise<unknown>) => {
  try {
    return await f();
  } catch (e) {
    return e instanceof DeveloperError ? e.code : String(e);
  }
};
out('an unknown connection', await codeOf(() => emailSchedule.send('alerts', { to: 'ops@velo.example', subject: 's', text: 't' }, { delayMs: HOUR })));
await app.stop();`,
      },
    ],
    nest: 'A BullMQ delayed job per mail and a processor that calls the transport; attachments are the application’s to keep until then.',
  },
  {
    id: 'clouds',
    principles: ['least-privilege'],
    level: 'guru',
    label: 'The clouds and their credentials',
    summary:
      'Cloud drivers take their credentials from the cloud packages, never from keys of their own: Amazon SES and Yandex Postbox (its SES v2 compatible API) from `@leyyo/cloud-aws` (the pod’s role, a profile or keys); Microsoft Graph and Azure Communication Services from `@leyyo/cloud-azure` (an Entra ID application, a managed identity); Gmail from `@leyyo/cloud-gcp` (a service account with domain-wide delegation and the `subject` it sends as). Tencent Cloud SES, Azure Communication Services with its access key and Alibaba DirectMail sign their requests with `@leyyo/http-signers` (TC3-HMAC-SHA256, HMAC-SHA256, ACS3), without the clouds’ SDKs. Clouds that offer only SMTP (Huawei Cloud KooMessage) are reached with `EmailSmtp`; those without any send API (IBM, DigitalOcean, Hetzner, OVHcloud, Akamai) are listed in the platform’s to-do list. Every driver has run against fakes of its provider; the runs against real accounts are still to do.',
    examples: [],
    nest: 'Each cloud’s SDK with its own credential chain, configured per service.',
  },
  {
    id: 'own-driver',
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A driver extends `EmailBase<N, O, C>` and implements `open()` (the client: a nodemailer transport, an `HttpClient`), `disconnect(native)`, `deliver(native, wire, signal)` and `errorClassOf(e)`, with `pingServer` optional. The base gives `isNetworkCode(code)` and `classOfStatus(status)` for the mapping, `refuseTemplate(wire)` for a provider without stored templates and `numericTemplateId(template)` for one that numbers them. `emailSuite` of `@leyyo/email/testing/suite` is the behaviour every driver must have, run against the driver’s own fake: the checks, the classes of its errors, the fields its provider cannot take (`refuses`), its template message.',
    examples: [],
    nest: 'A custom nodemailer transport, or a service around the provider’s SDK.',
  },
];

/** The drivers of the e-mail area: the package, what it speaks, how it takes a template. */
export const EMAIL_DRIVERS: readonly {
  pkg: string;
  cls: string;
  config: string;
  speaks: string;
  templates: string;
}[] = [
  {
    pkg: '@leyyo/email-smtp',
    cls: 'EmailSmtp',
    config: 'EMAIL_SMTP_CONFIG',
    speaks:
      'any SMTP server or relay, on nodemailer (pooled, STARTTLS or implicit TLS); `native` is its nodemailer transport (`EmailSmtpTransport`), `.native(...)` takes nodemailer’s options',
    templates: 'refused',
  },
  {
    pkg: '@leyyo/email-resend',
    cls: 'EmailResend',
    config: 'EMAIL_RESEND_CONFIG',
    speaks: 'Resend `POST /emails`',
    templates: '`template.id`, `variables`',
  },
  {
    pkg: '@leyyo/email-sendgrid',
    cls: 'EmailSendgrid',
    config: 'EMAIL_SENDGRID_CONFIG',
    speaks: 'SendGrid `POST /v3/mail/send`',
    templates: '`template_id`, `dynamic_template_data`',
  },
  {
    pkg: '@leyyo/email-postmark',
    cls: 'EmailPostmark',
    config: 'EMAIL_POSTMARK_CONFIG',
    speaks: 'Postmark `POST /email`',
    templates: '`TemplateId` / `TemplateAlias`, `TemplateModel`',
  },
  {
    pkg: '@leyyo/email-mailgun',
    cls: 'EmailMailgun',
    config: 'EMAIL_MAILGUN_CONFIG',
    speaks: 'Mailgun `POST /v3/{domain}/messages` (multipart), US or EU',
    templates: '`template`, `t:variables`',
  },
  {
    pkg: '@leyyo/email-brevo',
    cls: 'EmailBrevo',
    config: 'EMAIL_BREVO_CONFIG',
    speaks: 'Brevo `POST /v3/smtp/email`',
    templates: '`templateId` (a number), `params`',
  },
  {
    pkg: '@leyyo/email-mailjet',
    cls: 'EmailMailjet',
    config: 'EMAIL_MAILJET_CONFIG',
    speaks: 'Mailjet Send API v3.1',
    templates: '`TemplateID` (a number), `Variables`',
  },
  {
    pkg: '@leyyo/email-sparkpost',
    cls: 'EmailSparkpost',
    config: 'EMAIL_SPARKPOST_CONFIG',
    speaks: 'SparkPost `POST /api/v1/transmissions`, US or EU',
    templates: '`template_id`, `substitution_data`',
  },
  {
    pkg: '@leyyo/email-mailtrap',
    cls: 'EmailMailtrap',
    config: 'EMAIL_MAILTRAP_CONFIG',
    speaks: 'Mailtrap `POST /api/send`, or its sandbox inbox',
    templates: '`template_uuid`, `template_variables`',
  },
  {
    pkg: '@leyyo/email-ses',
    cls: 'EmailSes',
    config: 'EMAIL_SES_CONFIG',
    speaks: 'Amazon SES API v2 `SendEmail` (AWS SDK, credentials of `@leyyo/cloud-aws`)',
    templates: '`TemplateName` / `TemplateArn`, `TemplateData`',
  },
  {
    pkg: '@leyyo/email-yandex',
    cls: 'EmailYandex',
    config: 'EMAIL_YANDEX_CONFIG',
    speaks: 'Yandex Cloud Postbox, its SES v2 compatible API',
    templates: 'refused',
  },
  {
    pkg: '@leyyo/email-azure',
    cls: 'EmailAzure',
    config: 'EMAIL_AZURE_CONFIG',
    speaks: 'Microsoft 365 through Microsoft Graph `sendMail` (Entra ID, `@leyyo/cloud-azure`)',
    templates: 'refused',
  },
  {
    pkg: '@leyyo/email-gmail',
    cls: 'EmailGmail',
    config: 'EMAIL_GMAIL_CONFIG',
    speaks:
      'Google Workspace through Gmail `messages.send` (domain-wide delegation, `@leyyo/cloud-gcp`)',
    templates: 'refused',
  },
  {
    pkg: '@leyyo/email-alibaba',
    cls: 'EmailAlibaba',
    config: 'EMAIL_ALIBABA_CONFIG',
    speaks: 'Alibaba Cloud DirectMail `SingleSendMail` (ACS3 signature)',
    templates: '`TemplateId`, `TemplateData`',
  },
  {
    pkg: '@leyyo/email-tencent',
    cls: 'EmailTencent',
    config: 'EMAIL_TENCENT_CONFIG',
    speaks: 'Tencent Cloud SES `SendEmail` (TC3-HMAC-SHA256)',
    templates: '`TemplateID` (a number), `TemplateData`',
  },
  {
    pkg: '@leyyo/email-acs',
    cls: 'EmailAcs',
    config: 'EMAIL_ACS_CONFIG',
    speaks: 'Azure Communication Services Email (access key or Entra ID)',
    templates: 'refused',
  },
  {
    pkg: '@leyyo/email-scaleway',
    cls: 'EmailScaleway',
    config: 'EMAIL_SCALEWAY_CONFIG',
    speaks: 'Scaleway Transactional Email',
    templates: 'refused',
  },
  {
    pkg: '@leyyo/email-cloudflare',
    cls: 'EmailCloudflare',
    config: 'EMAIL_CLOUDFLARE_CONFIG',
    speaks: 'Cloudflare Email Service `email/sending/send`',
    templates: 'refused',
  },
  {
    pkg: '@leyyo/email-oracle',
    cls: 'EmailOracle',
    config: 'EMAIL_ORACLE_CONFIG',
    speaks: 'Oracle Cloud Email Delivery `SubmitRawEmail` (OCI SDK)',
    templates: 'refused',
  },
];

/** The types of the e-mail area, for the table of the page. */
export const EMAIL_TYPES: readonly { name: string; is: string }[] = [
  {
    name: 'EmailMessage',
    is: 'what `send` takes: `from`, `to`, `cc`, `bcc`, `replyTo`, `subject`, `text`, `html`, `template`, `attachments`, `headers`, `tags`',
  },
  {
    name: 'EmailRecipient',
    is: 'a string (`Ada <ada@mail.example>`) or an `EmailAddress` (`{ address, name }`)',
  },
  {
    name: 'EmailAttachment',
    is: '`filename`, `content` (bytes or text, sent as UTF-8), `contentType`, `contentId` for an inline image',
  },
  {
    name: 'EmailTemplate',
    is: '`{ id, data }`: a template stored at the provider and its variables',
  },
  { name: 'EmailSent', is: 'what `send` answers: `messageId` and the `accepted` addresses' },
  {
    name: 'WireEmail',
    is: 'what a driver gets: a `WireContentEmail` (`subject`, `text`, `html`) or a `WireTemplateEmail` (`template` as a `WireTemplate`), every address a `WireAddress` (`address`, `name`, `formatted`), `recipients` once each, attachments as bytes (`WireAttachment`)',
  },
  {
    name: 'EmailOptions',
    is: 'the options every driver shares: `from`, `connectTimeoutMs`, `callTimeoutMs`; `EmailSettings` their defaults',
  },
  {
    name: 'EmailSetup',
    is: 'what `EmailX.configure(...)` answers: `.named(name)`, `.optional()`, `.hook(...)`, `.attach()`; each driver has its own (`EmailSmtpSetup`, `EmailResendSetup`, ...)',
  },
  { name: 'EmailPool', is: '`emails`: `get(name?)`, `get(Class, name?)`, `hook(...)`' },
  { name: 'EmailHook', is: '`opened`, `closed` of a connection' },
  { name: 'EmailOutcome', is: 'the `outcome` label of `emailMetrics`' },
  { name: 'EmailErrorClass', is: 'the classes `errorClassOf` of a driver answers' },
  {
    name: 'EmailSchedule',
    is: '`emailSchedule` of `@leyyo/email/delayed`: `send(connection, message, options)`, with `EmailScheduleOptions` (`runAt` or `delayMs`, `key`, `onExists`, `records`, `skipWhen`)',
  },
  {
    name: 'EmailSendJob',
    is: 'the delayed job of `@leyyo/email/delayed` that sends a scheduled mail (`leyyo.email.EmailSendJob`); its data is `EmailSendData`: `connection`, `message` without its attachments, `attachments` as `StoredAttachment`s (`filename`, `text` or `base64`, `contentType`, `contentId`), `records`, `skipWhen`',
  },
];
