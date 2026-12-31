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

/**
 * A fake provider in the process: it keeps what it got (`requests`) and answers as the provider
 * would. Hidden in the natural display: the intro of an example that uses it says what it stands for.
 */
const FAKE = `// hide-start
const requests: { method: string; path: string; body: unknown }[] = [];
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const path = req.url ?? '';
    requests.push({ method: req.method ?? '', path, body: raw === '' ? undefined : JSON.parse(raw) });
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
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;
// hide-end`;

export const EMAIL_SECTIONS: readonly PiiSink[] = [
  {
    id: 'send',
    principles: ['inversion-of-control'],
    level: 'build',
    label: 'A message and its sender',
    summary:
      'An application sends e-mail through a named connection of `@leyyo/email`, whatever the provider: `EmailSmtp`, `EmailResend`, `EmailSes` and the other drivers all have the same `send(message)`, setup, lifecycle, health check, metrics and errors, and the code that sends never names the provider. A connection is set up once in `main.ts` (`EmailResend.configure(EMAIL_RESEND_CONFIG)` reads `EMAIL_RESEND_*`), checked at bootstrap by `EmailHost`, opened on its first send (or at the start with `eager: true`, `EMAIL_<DRIVER>_EAGER`, `EMAIL_EAGER`) and closed at shutdown; a class takes it with `@InjectEmail()` (`main`) or `@InjectEmail(\'alerts\')`, code anywhere with `emails.get(name)`. A message has `from`, `to`, `cc`, `bcc`, `replyTo`, `subject`, `text`, `html`, `attachments`, `headers` and `tags`; a recipient is a string (`Ada Lovelace <ada@mail.example>`) or `{ address, name }`, and `from` falls back to the connection’s own. A driver gets every address with its name quoted (`"Zofia Wójcik" <Zofia.Wojcik@mail.example>`), the domain in lower case and the local part as it was, and `recipients`, every address of `to`, `cc` and `bcc` once. `send` answers the provider’s `messageId` and the `accepted` addresses. `EmailMemory` of `@leyyo/email/testing` sends nothing and keeps every message as a driver gets it, for tests. Why one API over nineteen providers: every e-mail provider does the same one thing, so `send` and its checks live in the base and a driver only delivers; moving from one provider to another is a line in `main.ts`, not a rewrite of every mailer. The HTTP drivers speak the provider’s JSON through `HttpClient` rather than its SDK, which would bring its own HTTP stack, retries and error shapes and none of the platform’s timeouts, logs or mocks; SES is the one exception, since signing every request and following AWS’s credential chain by hand would copy the SDK’s riskiest part. What a driver may not hide is what its provider lacks: stored templates, a message with only `cc` or `bcc`, a size limit. It refuses such a message with `EmailInvalidError` before the call, never drops a part quietly (the table of drivers below says which takes what).',
    examples: [
      {
        id: 'email-send',
        title: 'Tell the rider the bike is waiting',
        intro:
          'Zofia booked a bike for Saturday morning, and the branch in Kadıköy has it ready on Friday evening. She should hear it before she leaves home, and the branch wants a copy. The mailer never names the provider: `main.ts` attaches Resend in production; on this page a memory connection stands in for it and shows what the provider would get.',
        kind: 'run',
        logs: false,
        code: `import { container, Injectable } from '@leyyo/core';
import { InjectEmail, type EmailBase } from '@leyyo/email';
import { EmailHost } from '@leyyo/email'; // hide
import { EmailMemory } from '@leyyo/email/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = EmailMemory.create().configure({ from: 'Velo <noreply@velo.example>' }).attach(); // hide

// src/rentals/rental-mailer.service.ts
@Injectable()
class RentalMailer {
  // the main connection, whatever main.ts attached (EmailResend.configure(EMAIL_RESEND_CONFIG).attach() in production);
  // an accessor, since standard decorators can't decorate constructor parameters
  @InjectEmail()
  accessor email!: EmailBase;

  ready(rental: { id: string; email: string; name: string }) {
    return this.email.send({
      to: { address: rental.email, name: rental.name },
      cc: 'Branch Kadıköy <kadikoy@velo.example>', // the branch wants a copy
      subject: 'Your rental is ready',
      text: \`Rental \${rental.id} waits at the branch.\`, // for mail apps that show no HTML
      html: \`<p>Rental <b>\${rental.id}</b> waits at the branch.</p>\`,
      tags: ['rental', 'kind=ready'], // to find these mails in the provider's dashboard
    });
  }
}

const app = await testKit.app({ classes: [EmailHost, RentalMailer] }); // hide
// when the branch marks the bike ready
const mailer = container.get(RentalMailer); // what an @Inject accessor does in a controller
const sent = await mailer.ready({ id: 'R-1001', email: 'Zofia.Wojcik@Mail.Example', name: 'Zofia Wójcik' });
out('sent', sent);
out('what the provider gets', { from: memory.last!.from.formatted, to: memory.last!.to.map((a) => a.formatted), cc: memory.last!.cc?.map((a) => a.formatted) }); // hide
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs-modules/mailer` on nodemailer: SMTP or a nodemailer transport per provider, each with its own options and errors; a provider’s HTTP API needs its own SDK and its own service.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'build',
    label: 'Checked before anything is sent',
    summary:
      "`send` checks the message before a byte leaves and fails with `EmailInvalidError` (400), its `field` naming the part: at least one recipient in `to`, `cc` or `bcc` (else `to`); a subject of one line (`subject`); a text or an HTML body, or a template (`body`); addresses that are addresses, and names without a line break (the field of the address, `to` for a recipient of `to`); headers and file names without a line break; and no header the message’s own fields set (`From`, `To`, `Subject`, `Bcc`, ...; `headers`). A line break in a header is how a message gets extra recipients injected, as a name typed into a form can try. A `from` of the connection that is no mailbox stops the connect (`leyyo.email.wrong-from`). The memory connection checks the same way, so a test finds a bad message before production does. Why in the base and not in each driver: every driver then gets the same clean input, and a bad message never reaches a provider, never counts against its quota and never marks the connection down.\n\n**A Message-ID of the caller.** A send that is tried again (a job of a queue) makes a new message on every try, and a receiver that took an earlier try gets it twice. A message may carry its own `messageId` (`<id@domain>`), or only an `idempotencyKey`, from which the base makes `<key@domain>` with the domain of the sender, so every try carries the same `Message-ID` and the receiver drops the copy. A malformed one, a blank key or a key beside `messageId` is refused with `field: 'message-id'`. Only the drivers that write the message themselves keep it: `smtp`, `gmail`, `oracle` and the memory connection. The others send through APIs that make their own `Message-ID` and refuse a message with one before the call, rather than sending it without. `canSetMessageId` of a connection says which it is, and it is public (`@leyyo/email` 0.1.42), so an application that sends over whatever driver is attached asks first: `email.send({ ...message, ...(email.canSetMessageId ? { idempotencyKey: job.id } : {}) })`.",
    examples: [
      {
        id: 'email-checks',
        title: 'A sign-up form that tries to add a Bcc',
        intro:
          'Someone typed a line break and a `Bcc:` header into the name field of the sign-up form, hoping the welcome mail would go to a list of strangers. It never leaves the service.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { emails } from '@leyyo/email';
import { EmailHost } from '@leyyo/email'; // hide
import { EmailMemory } from '@leyyo/email/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

EmailMemory.create().configure({ from: 'noreply@velo.example' }).attach(); // hide
const app = await testKit.app({ classes: [EmailHost] }); // hide

// src/accounts/welcome.service.ts
async function sendWelcome(rider: { email: string; name: string }) {
  // no escaping here: send() refuses a line break in a name, a subject or a header
  await emails.get().send({ to: { address: rider.email, name: rider.name }, subject: 'Welcome to Velo', text: 'Your account is ready.' });
}

// src/accounts/sign-up.controller.ts: the name comes straight from the form
try {
  await sendWelcome({ email: 'ada@mail.example', name: 'Ada\\r\\nBcc: everyone@mail.example' });
} catch (e) {
  // a 400 for the form, and nobody got a mail
  out('error', (e as BaseError).name);
  out('field', (e as BaseError).params['field']);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'nodemailer checks little before it talks to the server; a header with a line break is the application’s to catch.',
  },
  {
    id: 'templates',
    level: 'build',
    label: 'Templates stored at the provider',
    summary:
      'A message carries its own content or a template stored at the provider: `template: { id, data }`, the provider’s id or name and its variables. With a template, `text` and `html` are refused (`EmailInvalidError`, field `body`) and `subject` is optional (the template’s own when missing); each driver sends it in its provider’s fields (Resend `template.variables`, SendGrid `dynamic_template_data`, Postmark `TemplateModel`, Brevo `params`). A driver whose provider has no stored templates (SMTP, Microsoft Graph, Gmail, Yandex, ACS, Scaleway, Cloudflare, Oracle) refuses a template message, one whose provider numbers its templates (Brevo, Mailjet, Tencent) refuses an id that is no number (`EmailInvalidError`, field `template`), each before the call: the provider never gets the request. `data` may hold personal data; the package never logs it. A driver refuses rather than renders the template itself: rendering would need the template’s text, which lives only at the provider; for templates kept in the repository, render them first with the template engines (`/templates/`) and send `text` and `html`.',
    examples: [
      {
        id: 'email-templates',
        title: 'Let marketing change the mail without a deploy',
        intro:
          'Marketing rewrote the “rental ready” mail three times in a month, and each time it waited for a deploy. Now the mail lives in the provider’s editor; the service sends only its id and the values to fill in, and the subject is the template’s own. A memory connection stands in for the provider here.',
        kind: 'run',
        logs: false,
        code: `import { emails } from '@leyyo/email';
import { EmailHost } from '@leyyo/email'; // hide
import { EmailMemory } from '@leyyo/email/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = EmailMemory.create().configure({ from: 'noreply@velo.example' }).attach(); // hide
const app = await testKit.app({ classes: [EmailHost] }); // hide

// src/rentals/rental-ready.mail.ts
async function sendRentalReady(rider: { email: string; name: string }, rentalId: string) {
  // no subject and no body: both are the template's, and marketing owns them
  return emails.get().send({
    to: rider.email,
    template: { id: 'rental-ready', data: { name: rider.name, rental: rentalId } },
  });
}

// when the branch marks the bike ready
const sent = await sendRentalReady({ email: 'zofia@mail.example', name: 'Zofia' }, 'R-1001');
out('sent', sent);
out('what the provider gets', memory.last!.template); // hide
await app.stop(); // hide`,
      },
      {
        id: 'email-templates-brevo',
        title: 'A template name where Brevo wants a number',
        intro:
          'The newsletter moved from Resend to Brevo on a Friday, and the job still sent the template by its name. Brevo numbers its templates, so the send fails before any call, in the job’s log, instead of as a silent bounce at the provider on Monday. A small fake Brevo runs in the process here.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import type { BaseError } from '@leyyo/core';
import { emails } from '@leyyo/email';
import { EmailHost } from '@leyyo/email'; // hide
import { EmailBrevo } from '@leyyo/email-brevo';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

${FAKE}

// src/main.ts
FetchProvider.create().attach(); // the HTTP drivers send through @leyyo/http
EmailBrevo.named('newsletter').configure({ apiKey: 'xkeysib-test', from: 'news@velo.example', baseUrl }).attach(); // baseUrl: a fake Brevo here
const app = await testKit.app({ classes: [EmailHost] }); // hide

// src/newsletter/newsletter.job.ts
try {
  await emails.get('newsletter').send({ to: 'zofia@mail.example', template: { id: 'spring-rides', data: {} } });
} catch (e) {
  out('error', (e as BaseError).name);
  out('field', (e as BaseError).params['field']);
}
await app.stop(); // hide
fake.close(); // hide`,
      },
    ],
    nest: 'Templates are rendered in the application (Handlebars, Pug) or sent through each provider’s SDK with its own field names.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The drivers, and what each provider gets',
    summary:
      'Nineteen drivers share the base and differ only in how they deliver. The HTTP drivers speak their provider’s API through `HttpClient` of `@leyyo/http`, without the provider’s SDK (the application attaches an http-client provider: `@leyyo/http-fetch` or `@leyyo/http-axios`); SMTP runs on nodemailer, SES and Yandex on the AWS SDK, Oracle on the OCI SDK. Each driver turns the same message into its provider’s body: recipients as `"Name" <address>` or objects, tags as the provider’s tags or categories, attachments in base64, a template in its fields. `baseUrl` points a driver at a proxy or a fake, as here, where one message goes to four providers and the requests they got are shown as they arrived.\n\n**Default addresses and limits.** Each driver exports its default addresses: `EMAIL_RESEND_BASE_URL` (`https://api.resend.com`), `EMAIL_SENDGRID_BASE_URL` (`https://api.sendgrid.com`), `EMAIL_POSTMARK_BASE_URL` (`https://api.postmarkapp.com`), `EMAIL_BREVO_BASE_URL` (`https://api.brevo.com`), `EMAIL_MAILJET_BASE_URL` (`https://api.mailjet.com`), `EMAIL_MAILGUN_BASE_URL` and `EMAIL_MAILGUN_EU_BASE_URL` (`https://api.eu.mailgun.net`), `EMAIL_SPARKPOST_BASE_URL` and `EMAIL_SPARKPOST_EU_BASE_URL` (`https://api.eu.sparkpost.com`), `EMAIL_MAILTRAP_BASE_URL` (`https://send.api.mailtrap.io`) and `EMAIL_MAILTRAP_SANDBOX_URL` (`https://sandbox.api.mailtrap.io`), `EMAIL_ALIBABA_BASE_URL` (`https://dm.aliyuncs.com/`), `EMAIL_ALIBABA_SINGAPORE_BASE_URL` and `EMAIL_ALIBABA_FRANKFURT_BASE_URL`, `EMAIL_TENCENT_ENDPOINT` (`https://ses.tencentcloudapi.com`) and `EMAIL_TENCENT_INTL_ENDPOINT`, `EMAIL_YANDEX_ENDPOINT` (`https://postbox.cloud.yandex.net`) with `EMAIL_YANDEX_REGION` (`ru-central1`), `EMAIL_AZURE_GRAPH_URL` (`https://graph.microsoft.com/v1.0/`), `EMAIL_GMAIL_API_URL` (`https://gmail.googleapis.com/gmail/v1/`), `EMAIL_ACS_API_VERSION` (`2025-09-01`), `EMAIL_SCALEWAY_BASE_URL` with `EMAIL_SCALEWAY_REGION` (`fr-par`) and `EMAIL_CLOUDFLARE_BASE_URL` (`https://api.cloudflare.com/client/v4/`); the OAuth scopes of the clouds, `EMAIL_AZURE_SCOPE` (`https://graph.microsoft.com/.default`), `EMAIL_ACS_SCOPE` (`https://communication.azure.com/.default`) and `EMAIL_GMAIL_SCOPE` (`https://www.googleapis.com/auth/gmail.send`); and the limits a message is checked against before the call: attachments up to `EMAIL_AZURE_MAX_ATTACHMENT_BYTES` (3 MB), `EMAIL_ACS_MAX_ATTACHMENT_BYTES` (7.5 MB), `EMAIL_TENCENT_MAX_ATTACHMENT_BYTES` (4 MB), `EMAIL_SCALEWAY_MAX_ATTACHMENT_BYTES` (1.5 MB) and `EMAIL_CLOUDFLARE_MAX_ATTACHMENT_BYTES` (18 MB), recipients up to `EMAIL_ACS_MAX_RECIPIENTS` and `EMAIL_CLOUDFLARE_MAX_RECIPIENTS` (50 each). The default connection is `EMAIL_DEFAULT_NAME` (`main`).\n\n**The check at connect.** The connect of some drivers reads something free (SendGrid its scopes, Postmark its server, Brevo its account), so a wrong key fails the open: at the start for an eager connection, else on the first send; others make no call, and a wrong key shows at the first send. Why not a call at connect for every driver: a driver reads something only when every key that can send may read it. Resend, Mailgun, SparkPost, Mailtrap, Mailjet and SES keys can be sending-only, and a call such a key may not make would stop a start that would have sent fine, so their `ping` only checks that the connection is open.',
    examples: [
      {
        id: 'email-drivers',
        title: 'The same mail through four providers',
        intro:
          'Velo moved from Resend to SendGrid in one country and Brevo in another; the mailer did not change. Four connections point at a fake provider in the process, and the box shows each request as the provider got it.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import { emails } from '@leyyo/email';
import { EmailHost } from '@leyyo/email'; // hide
import { EmailResend } from '@leyyo/email-resend';
import { EmailSendgrid } from '@leyyo/email-sendgrid';
import { EmailPostmark } from '@leyyo/email-postmark';
import { EmailBrevo } from '@leyyo/email-brevo';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

${FAKE}

// src/main.ts
const from = 'Velo <noreply@velo.example>'; // one connection per provider below; baseUrl points at the fake here
FetchProvider.create().attach(); // the http-client the HTTP drivers send through
EmailResend.named('resend').configure({ apiKey: 're_test', from, baseUrl }).attach();
EmailSendgrid.named('sendgrid').configure({ apiKey: 'SG.test', from, baseUrl }).attach();
EmailPostmark.named('postmark').configure({ serverToken: 'pm-test', from, baseUrl }).attach();
EmailBrevo.named('brevo').configure({ apiKey: 'xkeysib-test', from, baseUrl }).attach();
const app = await testKit.app({ classes: [EmailHost] }); // hide
requests.length = 0; // hide

// src/rentals/rental-ready.mail.ts: the same message, whoever delivers it
const message = {
  to: { address: 'zofia@mail.example', name: 'Zofia Wójcik' },
  subject: 'Your rental is ready',
  text: 'Rental R-1001 waits at the branch.',
  tags: ['rental'],
};
const sent = await emails.get('resend').send(message);
out('messageId', sent.messageId);

await emails.get('sendgrid').send(message);
await emails.get('postmark').send(message);
await emails.get('brevo').send(message);
out('what the providers got', requests); // hide
await app.stop(); // hide
fake.close(); // hide`,
      },
      {
        id: 'email-limits',
        title: 'A newsletter that fits Azure Communication Services',
        intro:
          'The spring newsletter goes to 120 riders with a 9 MB brochure, through Azure Communication Services, which takes at most 50 recipients a message and 7.5 MB of attachments. The drivers export their limits, so the job plans by them instead of finding out from a refusal halfway through the list.',
        kind: 'run',
        logs: false,
        code: `import { EMAIL_ACS_MAX_ATTACHMENT_BYTES, EMAIL_ACS_MAX_RECIPIENTS } from '@leyyo/email-acs';

// src/newsletter/newsletter-plan.ts
function planNewsletter(subscribers: string[], brochureBytes: number) {
  return {
    batches: Math.ceil(subscribers.length / EMAIL_ACS_MAX_RECIPIENTS), // 50 a message
    shouldLink: brochureBytes > EMAIL_ACS_MAX_ATTACHMENT_BYTES, // too big to attach: send a link instead
  };
}

// src/newsletter/newsletter.job.ts
out('plan', planNewsletter(
  Array.from({ length: 120 }, (_, index) => \`rider-\${index + 1}@mail.example\`),
  9 * 1024 * 1024, // the spring brochure
));`,
      },
    ],
    nest: 'One SDK per provider, each with its own client, message shape and errors; switching providers rewrites the service.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'Errors, by what they mean',
    summary:
      'Whatever the provider answers, the error is one of seven classes: `EmailInvalidError` (400, found before sending), `EmailRejectedError` (422, the provider refused this message), `EmailAuthenticationError` (refused credentials or sender: a problem of the setup), `EmailQuotaError` (429), `EmailTimeoutError` (504), `EmailUnavailableError` (503, the provider cannot be reached) and `EmailProviderError` (502, anything else), the provider’s own error as the cause. A caller of the service gets the quota (429) and the rejection (422) by their names; a timeout as `504`, an authentication error as `500` and a provider error as `502`, each named `leyyo.core.InternalError`: they are faults of the service, not of the caller. Resend’s `internal_server_error` is a provider error by its name, even with a 503. A driver maps its provider’s error names first and the HTTP status after (401 and 403 authentication, 429 quota, 408 and 504 timeout, 502 and 503 unavailable, another 4xx rejected). `callTimeoutMs` (`EMAIL_CALL_TIMEOUT_MS`, 1 minute) bounds one send; at its end the send fails with `EmailTimeoutError`, though the provider may still deliver it. There are no retries in the drivers: a send that failed may still have been delivered (a timeout after the provider took it), so sending again is the caller’s choice, and a queue (`/queues/`) or a delayed job is the place for it; a retry inside the driver would send some riders the same receipt twice.',
    examples: [
      {
        id: 'email-errors',
        title: 'Resend says “too many requests”',
        intro:
          'On the first sunny Saturday of spring every rental ended at once, and the receipts hit Resend’s rate limit. The service tells the quota apart by its class, and its caller gets a 429 it can retry later, not a vague 500. A fake Resend in the process answers `429 rate_limit_exceeded`.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import { toErrorResult } from '@leyyo/core';
import { EmailQuotaError, emails } from '@leyyo/email';
import { EmailHost } from '@leyyo/email'; // hide
import { EmailResend } from '@leyyo/email-resend';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const fake = createServer((req, res) => {
  req.resume();
  req.on('end', () => {
    res.writeHead(429, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ name: 'rate_limit_exceeded', message: 'Too many requests' }));
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;
// hide-end
// src/main.ts
FetchProvider.create().attach();
EmailResend.configure({ apiKey: 're_test', from: 'noreply@velo.example', baseUrl }).attach(); // baseUrl: the fake Resend
const app = await testKit.app({ classes: [EmailHost] }); // hide

// src/rentals/receipt.service.ts
try {
  await emails.get().send({ to: 'zofia@mail.example', subject: 'Your receipt', text: 'Thanks for riding.' });
} catch (e) {
  if (e instanceof EmailQuotaError) out('error', e.name);
  const reply = toErrorResult(e); // what a caller of the service gets
  if (!reply.ok) out('status', reply.status);
}
await app.stop(); // hide
fake.close(); // hide`,
      },
      {
        id: 'email-errors-timeout',
        title: 'A provider that hangs',
        intro:
          'One evening the provider took requests and answered none of them, and every “end rental” button spun until the phone gave up. Now the send gives up at its call limit (a minute by default, 100 ms here) and the rider’s request goes on; the mail may still arrive, which is why nothing resends it on its own.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import type { BaseError } from '@leyyo/core';
import { emails } from '@leyyo/email';
import { EmailHost } from '@leyyo/email'; // hide
import { EmailResend } from '@leyyo/email-resend';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const fake = createServer((req, res) => {
  req.resume();
  req.on('end', () => void setTimeout(() => res.end('{}'), 300));
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;
// hide-end
// src/main.ts
FetchProvider.create().attach();
EmailResend.configure({ apiKey: 're_test', from: 'noreply@velo.example', callTimeoutMs: 100, baseUrl }).attach(); // EMAIL_RESEND_CALL_TIMEOUT_MS in production
const app = await testKit.app({ classes: [EmailHost] }); // hide

// src/rentals/receipt.service.ts
try {
  await emails.get().send({ to: 'zofia@mail.example', subject: 'Your receipt', text: 'Thanks for riding.' });
} catch (e) {
  out('error', (e as BaseError).name);
}
await app.stop(); // hide
fake.close(); // hide`,
      },
    ],
    nest: 'Each SDK throws its own errors; a 429 of SendGrid and a 429 of SES are different classes to catch.',
  },
  {
    id: 'operations',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'Optional connections, health, metrics and hooks',
    summary:
      'Every connection is required: one that cannot open fails its first send, or the start when it is eager. A connection the application can run without says so, `.optional()`: when it cannot open it is logged once as down and tried again in the background, and its sends fail at once with `EmailUnavailableError` until it is back; a send that fails as unavailable marks it down the same way. `EmailHost` gives every connection a non-critical health check (`email-<name>`, the driver’s cheapest call), and `emailMetrics` counts every send, `email_sent_total{connection, outcome}` and `email_send_duration_seconds`, the outcome being `ok`, `invalid`, `rejected`, `quota`, `timeout`, `unavailable`, `authentication` or `error`; never an address, a subject or a tag. `emails.hook(...)` hears a connection open and close (`email.opened`, `email.closed`).',
    examples: [
      {
        id: 'email-operations',
        title: 'The alerts provider is down, the shop is not',
        intro:
          'Ops alerts go through a second provider, and one morning its region was down during a deploy. The shop should not stay down with it: the alerts connection is optional, so the start goes on, the alerts fail at once, and rental mails keep going out through the main connection. Memory connections stand in for both providers here.',
        kind: 'run',
        logs: false,
        code: `import { EmailUnavailableError, emails, type EmailMessage } from '@leyyo/email';
import { EmailHost } from '@leyyo/email'; // hide
import { EmailMemory } from '@leyyo/email/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/ops/dock-alert.service.ts
async function sendDockAlert(alert: EmailMessage): Promise<'alerts' | 'main'> {
  try {
    await emails.get('alerts').send(alert); // fails at once while the provider is down, no waiting
    return 'alerts';
  } catch (e) {
    if (!(e instanceof EmailUnavailableError)) throw e;
    await emails.get().send(alert); // ops still hears it, through the provider of the rental mails
    return 'main';
  }
}

// src/main.ts
// EmailResend.configure(EMAIL_RESEND_CONFIG).attach();
// EmailPostmark.named('alerts').configure(EMAIL_POSTMARK_CONFIG).optional().attach(); // the shop starts without it
// hide-start
EmailMemory.create().configure({ from: 'noreply@velo.example' }).attach();
EmailMemory.create('alerts').configure({ from: 'alerts@velo.example' }).optional().attach()
  .failOpen(new EmailUnavailableError({ connection: 'alerts', op: 'connect' }));
const app = await testKit.app({ classes: [EmailHost] });
// hide-end

// src/docks/dock-full.listener.ts: dock d-3 reports it is full
out('sentThrough', await sendDockAlert({ to: 'ops@velo.example', subject: 'Dock d-3 is full', text: 'Dock d-3 has no free slot.' }));
await app.stop(); // hide`,
      },
    ],
    nest: 'A transport that fails to verify is the application’s to handle; health checks and metrics are written per project.',
  },
  {
    id: 'at-a-time',
    principles: ['inversion-of-control'],
    level: 'scale',
    label: 'Sending at a time, whatever the driver',
    summary:
      'A mail is sent when `send` is called. `emailSchedule.send(connection, message, options)` of `@leyyo/email/delayed` sends it at a time instead, as a delayed job of `@leyyo/delayed` (`EmailSendJob`): at its time the job sends the message through the connection of that name, with whatever driver the connection has then. The options (`EmailScheduleOptions`) are a `runAt` with a zone or a `delayMs`, a `key` and `onExists`, and the `records` the mail is about (`recordTies.of(...)` of `@leyyo/delayed-entity`, loaded only then) with `skipWhen`: the mail is not sent once they are gone, in the trash or moved on. It answers the delayed job (`ScheduledJob`), cancelled or moved with `delayedJobs`. The job keeps the connection’s name, the message and its attachments (`EmailSendData`): text as it is and bytes in base64 (`StoredAttachment`), turned back into the same bytes when it is sent, so large files make large jobs. An unknown connection is `leyyo.email.not-found`, rejected by the promise of `send` (since 0.1.8); the message itself is checked when it is sent, so a wrong address parks the job at once, while an unavailable provider, a quota or a timeout is tried again. Delivery is at least once. `@leyyo/delayed` and `@leyyo/delayed-entity` are optional peers; every pod that runs delayed jobs imports `@leyyo/email/delayed`, so the job is known there. The delayed jobs page has the rest: the stores, the retries, parking.',
    examples: [
      {
        id: 'email-at-a-time',
        title: 'Send the invoice tomorrow morning, not at midnight',
        intro:
          'A rider ended a rental at 23:58 and wrote to support about the invoice that woke her up. Now the invoice mail is scheduled for the morning, with its PDF; the delayed job keeps the PDF in base64 and the driver gets the same bytes back. A memory store and a memory connection stand in for the database and the provider here.',
        kind: 'run',
        logs: false,
        code: `import { delayedJobs } from '@leyyo/delayed';
import { EmailHost } from '@leyyo/email'; // hide
import { emailSchedule, type EmailSendData } from '@leyyo/email/delayed';
import { EmailMemory } from '@leyyo/email/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = EmailMemory.create().configure({ from: 'Velo <noreply@velo.example>' }).attach(); // hide
delayedJobs.attachMemory(); // hide
const app = await testKit.app({ classes: [EmailHost] }); // hide

// src/billing/invoice-mail.service.ts
const HOUR = 60 * 60 * 1000; // the jobs wait in the database: main.ts called DelayedRecords.create().configure({ store: 'main' }).attach()

function scheduleInvoiceMail(invoiceId: string, rider: string, pdf: Uint8Array) {
  return emailSchedule.send(
    'main', // the connection's name; the job sends through whatever driver it has in the morning
    {
      to: rider,
      subject: \`Your invoice \${invoiceId}\`,
      text: 'Your invoice is attached.',
      attachments: [
        { filename: \`\${invoiceId}.pdf\`, content: pdf, contentType: 'application/pdf' },
        { filename: 'note.txt', content: 'Thank you for riding with Velo.' },
      ],
    },
    { delayMs: 12 * HOUR, key: \`invoice-mail:\${invoiceId}\` }, // one mail per invoice, even if called twice
  );
}

// the rental ended at 23:58 and the invoice is rendered
const invoice = await scheduleInvoiceMail('inv-1042', 'zofia@mail.example', new TextEncoder().encode('%PDF-1.7'));
// what the job keeps until the morning: the bytes in base64, the text as it is
const job = await delayedJobs.find(invoice.id);
out('stored', (job?.data as EmailSendData).attachments);

await delayedJobs.runDue(new Date(Date.now() + 13 * HOUR)); // hide
out('the PDF the provider got', new TextDecoder().decode(memory.last!.attachments[0]?.content)); // hide
await app.stop(); // hide`,
      },
      {
        id: 'email-at-a-time-wrong',
        title: 'A typo in an address, found the next morning',
        intro:
          'A reminder was scheduled for an address someone typed with “at” instead of “@”. The message is checked when it is sent, so the job is parked at once instead of being tried again all night; its last error says why, on the screen ops looks at in the morning.',
        kind: 'run',
        logs: false,
        code: `import { delayedJobs } from '@leyyo/delayed';
import { EmailHost } from '@leyyo/email'; // hide
import { emailSchedule } from '@leyyo/email/delayed';
import { EmailMemory } from '@leyyo/email/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

EmailMemory.create().configure({ from: 'Velo <noreply@velo.example>' }).attach(); // hide
delayedJobs.attachMemory(); // hide
const app = await testKit.app({ classes: [EmailHost] }); // hide

// src/rentals/return-reminder.service.ts
const HOUR = 60 * 60 * 1000;

function scheduleReturnReminder(rider: string) {
  // nothing checks the address now: the message is checked when the job sends it
  return emailSchedule.send(
    'main',
    { to: rider, subject: 'Your rental ends tomorrow', text: 'Bring the bike back by 18:00.' },
    { delayMs: 12 * HOUR },
  );
}

// the address came from an old import, as someone typed it
const reminder = await scheduleReturnReminder('zofia at mail.example');
await delayedJobs.runDue(new Date(Date.now() + 13 * HOUR)); // hide

// the next morning, on the parked jobs screen: parked at the first try, not retried all night
out('lastError', (await delayedJobs.find(reminder.id))?.lastError);
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ delayed job per mail and a processor that calls the transport; attachments are the application’s to keep until then.',
  },
  {
    id: 'clouds',
    principles: ['least-privilege'],
    level: 'extend',
    label: 'The clouds and their credentials',
    summary:
      'Cloud drivers take their credentials from the cloud packages, never from keys of their own: Amazon SES and Yandex Postbox (its SES v2 compatible API) from `@leyyo/cloud-aws` (the pod’s role, a profile or keys); Microsoft Graph and Azure Communication Services from `@leyyo/cloud-azure` (an Entra ID application, a managed identity); Gmail from `@leyyo/cloud-gcp` (a service account with domain-wide delegation and the `subject` it sends as). Tencent Cloud SES, Azure Communication Services with its access key and Alibaba DirectMail sign their requests with `@leyyo/http-signers` (TC3-HMAC-SHA256, HMAC-SHA256, ACS3), without the clouds’ SDKs. Clouds that offer only SMTP (Huawei Cloud KooMessage) are reached with `EmailSmtp`; those without any send API (IBM, DigitalOcean, Hetzner, OVHcloud, Akamai) are listed in the platform’s to-do list. Why not a key field in each driver: the drivers used to read their own credentials, each a little differently, some with a key pair only and none with a role or a web identity; one config per cloud means an e-mail driver, a bucket and an LLM of the same cloud take their credentials the same way and are checked the same way (`/cloud/`). Every driver has run against fakes of its provider; the runs against real accounts are still to do.',
    examples: [],
    nest: 'Each cloud’s SDK with its own credential chain, configured per service.',
  },
  {
    id: 'own-driver',
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A driver extends `EmailBase<N, O, C>` and implements `open()` (the client: a nodemailer transport, an `HttpClient`), `disconnect(native)`, `deliver(native, wire, signal)` and `errorClassOf(e)`, with `pingServer` optional. The base gives `isNetworkCode(code)` and `classOfStatus(status)` for the mapping, `refuseTemplate(wire)` for a provider without stored templates and `numericTemplateId(template)` for one that numbers them. `emailSuite` of `@leyyo/email-testing` is the behaviour every driver must have, run against the driver’s own fake: the checks, the classes of its errors, the fields its provider cannot take (`refuses`), its template message.',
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
