/**
 * The mail classes page (`/mail-classes/`): `@leyyo/email-mail` of leyyo/email-mono, one class per
 * mail with its recipients, its subject, its body from a template and its files; the mailer that
 * sends and previews it, and the queue that sends it later. The examples write their templates and
 * texts into a folder of their own and make it the application's assets
 * (`packageAssets.useAppDir`), as `dist/assets` is in a service; they send through `EmailMemory`
 * of `@leyyo/email/testing`, so what the provider would get is shown as it is. They run one
 * process each (`npm run examples:generate mail-classes`, `isolate`), and their outputs go into
 * `mail-classes.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const FS = `import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { dirname, join } from 'node:path'; // hide`;

/**
 * Writes the files of the application's assets and makes the folder its assets: the build copies
 * `src/assets` to `dist/assets` in a service. Hidden in the natural display; the call
 * `assetsWith({...})` stays, as the files of `src/assets`.
 */
const ASSETS = `// hide-start
function assetsWith(files: Record<string, string>): void {
  const dir = mkdtempSync(join(tmpdir(), 'velo-'));
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  packageAssets.useAppDir(dir);
}
// hide-end`;

/** The mail every example sends: the bike of a rental is ready at its branch. */
const RENTAL_READY = `// src/rentals/rental-ready.mail.ts
interface Rental { id: string; bike: string; branch: string; rider: { name: string; email: string } }
interface RentalReadyData { name: string; bike: string; branch: string }

class RentalReadyMail extends Mail<RentalReadyData> {
  constructor(private readonly _rental: Rental) {
    super();
  }

  envelope(): MailEnvelope {
    return {
      to: { address: this._rental.rider.email, name: this._rental.rider.name },
      subject: \`Rental \${this._rental.id} is ready\`,
      tags: ['rental', 'kind=ready'],
    };
  }

  content(): MailContent<RentalReadyData> {
    return {
      template: 'emails/rental-ready', // src/assets/templates/emails/rental-ready.mustache
      data: { name: this._rental.rider.name, bike: this._rental.bike, branch: this._rental.branch },
    };
  }
}`;

const RENTAL = `{ id: 'R-1001', bike: 'b-17', branch: 'Kadıköy', rider: { name: 'Zofia & Ali', email: 'zofia@mail.example' } }`;

export const MAIL_CLASSES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'mail',
    principles: ['single-source'],
    level: 'build',
    label: 'One class per mail',
    summary:
      "A mail is a class that extends `Mail<D>`: `envelope()` says who gets it and under which subject (`to`, `cc`, `bcc`, `replyTo`, `from`, `subject`, `headers`, `tags`, in the types of `EmailMessage` of `@leyyo/email`; `from` is the connection’s own when missing), `content()` names its template and gives the data (`MailContent<D>`), and `attachments()` its files, none by default; it may answer a promise, for a file read from a store. `mailer.send(mail)` renders it and sends it through a connection of `@leyyo/email`: the one the mail names (`override readonly connection = 'billing'`), else the mailer’s (`mailer.configure({ connection })`), else `main`.\n\n**Two bodies from one name.** The HTML body is the template rendered by the HTML engine; the text body is the template of the same name rendered by a second engine with `escape: 'none'`, which reads files of its own extension, `.text`. The two differ only in their escaping: HTML escapes the values, a text body writes them as they are. Without a text engine, without a text template of that name, or with `mailer.configure({ text: false })`, the mail has an HTML body only; a text template that exists but fails to render fails the mail.\n\n**Why a class.** The subject, the recipients, the template and its data of one mail are in one file with one name, so a mail is found by its name, sent from several places the same way, previewed and tested without a provider. The data may hold personal data; nothing of it is logged.",
    examples: [
      {
        id: 'mail-classes-mail',
        title: 'The bike is ready, in HTML and in plain text',
        intro:
          'Velo wrote the “your bike is ready” mail in three services, each with its own subject and its own string of HTML. It is one class now. The rider’s name holds an `&`: the HTML body escapes it, the text body must not. The connection here keeps what it would send, so both bodies are shown as the provider gets them.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { packageAssets } from '@leyyo/core'; // hide
import { EmailMemory } from '@leyyo/email/testing'; // hide
import { Mail, mailer, type MailContent, type MailEnvelope } from '@leyyo/email-mail';
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}
// src/main.ts
assetsWith({ // the files of src/assets/templates, each shown with its text
  'templates/emails/rental-ready.mustache': '<p>Hi {{name}}, bike <b>{{bike}}</b> waits at {{branch}}.</p>',
  'templates/emails/rental-ready.text': 'Hi {{name}}, bike {{bike}} waits at {{branch}}.',
});
TemplateMustache.create().attach(); // the HTML engine: escapes HTML, reads .mustache
TemplateMustache.create('mail-text').template({ escape: 'none', extension: '.text' }).attach(); // the text bodies
const memory = EmailMemory.create().configure({ from: 'Velo <noreply@velo.example>' }).attach(); // hide
await memory.connect(); // hide

${RENTAL_READY}

// when the branch marks the bike ready
const sent = await mailer.send(new RentalReadyMail(${RENTAL}));
out('sent', sent);
out('what the provider gets', { to: memory.last!.to.map((a) => a.formatted), subject: memory.last!.subject, html: memory.last!.html, text: memory.last!.text, tags: memory.last!.tags }); // hide`,
      },
    ],
    nest: '`@nestjs-modules/mailer`: `mailerService.sendMail({ to, subject, template, context })` at each call site, the subject and the data repeated there; one engine per module, so a text body is a second call or a string written by hand.',
  },
  {
    id: 'subject',
    principles: ['single-source'],
    level: 'build',
    label: 'The subject in the reader’s language',
    summary:
      'The subject is a text as it is, or a text key, `{ root, key, params }` (`MailSubject`), shown in the language of the call by `texts.show` of `@leyyo/common-i18n`, the same language the `t` helper of the templates follows. A text missing in that language shows the text of a fallback language, or its key, and is warned once, so a mail is never held back for a missing translation. A worker, which has no `Accept-Language`, sets the language of the reader first: `callLanguage.prefer(user.language)` of `@leyyo/core`, then renders.',
    examples: [
      {
        id: 'mail-classes-subject',
        title: 'One mail for a rider in London and one in İstanbul',
        intro:
          'Riders in İstanbul got “Rental R-1001 is ready” over a Turkish body. The subject is a key of the language files now, with the rental’s number as its parameter; the same class gives both riders their own language.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { asl, callLanguage, packageAssets } from '@leyyo/core'; // hide
import { texts } from '@leyyo/common-i18n';
import { Mail, mailer, type MailContent, type MailEnvelope } from '@leyyo/email-mail';
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}
// src/main.ts
assetsWith({ // the files of src/assets: the language files and the template
  'i18n/en.json': JSON.stringify({ 'velo.mail': { 'rental-ready': 'Rental {{id}} is ready', greeting: 'Hi' } }),
  'i18n/tr.json': JSON.stringify({ 'velo.mail': { 'rental-ready': '{{id}} numaralı kiralamanız hazır', greeting: 'Merhaba' } }),
  'templates/emails/rental-ready.mustache': '<p>{{#t}}velo.mail:greeting{{/t}} {{name}}</p>',
});
const inCall = <T>(language: string, work: () => Promise<T>): Promise<T> => asl.run('http', () => { callLanguage.set(language); return work(); }); // hide
texts.load(); // the language files of the app and its packages
TemplateMustache.create().attach();

// src/rentals/rental-ready.mail.ts
class RentalReadyMail extends Mail<{ name: string }> {
  constructor(private readonly _rental: { id: string; rider: { name: string; email: string } }) {
    super();
  }

  envelope(): MailEnvelope {
    return {
      to: this._rental.rider.email,
      subject: { root: 'velo.mail', key: 'rental-ready', params: { id: this._rental.id } },
    };
  }

  content(): MailContent<{ name: string }> {
    return { template: 'emails/rental-ready', data: { name: this._rental.rider.name } };
  }
}

// the same mail, once in a call with Accept-Language: en and once with tr
const mail = new RentalReadyMail({ id: 'R-1001', rider: { name: 'Zofia', email: 'zofia@mail.example' } });
const english = await inCall('en', () => mailer.preview(mail));
const turkish = await inCall('tr', () => mailer.preview(mail));
out('english', { subject: english.subject, html: english.html });
out('turkish', { subject: turkish.subject, html: turkish.html });`,
      },
    ],
    nest: 'nestjs-i18n for the texts and `@nestjs-modules/mailer` for the mail, joined by hand: the subject translated at the call site before `sendMail`.',
  },
  {
    id: 'engines',
    principles: ['convention-over-configuration'],
    level: 'build',
    label: 'Which engine renders which body',
    summary:
      "Without a name the mailer takes the only attached engine that escapes HTML for the HTML bodies, and the only one with `escape: 'none'` for the text bodies, so the two lines of `main.ts` above are the whole setup. Several engines of a kind need a name: `mailer.configure({ html: 'mustache', text: 'mail-text' })` (`MailerOptions`; a `MailEngineRef` is the name of an engine or the engine itself). `text: false` turns the text bodies off. `mailer.options` reads what was set. Both mistakes are developer errors, thrown by the first mail and never at a guess: `leyyo.email.mail.no-engine` when no engine escapes HTML or the engine named is not attached, `leyyo.email.mail.many-engines` when several engines escape alike and the mailer names none.",
    examples: [
      {
        id: 'mail-classes-engines',
        title: 'Two HTML engines and no name',
        intro:
          'The reports team attached a second HTML engine for its own templates, and the mailer could no longer tell which one renders the mails. It refuses to guess; naming the engine fixes it.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { DeveloperError, packageAssets } from '@leyyo/core'; // hide
import { Mail, mailer, type MailContent, type MailEnvelope } from '@leyyo/email-mail';
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}
// src/main.ts
assetsWith({ 'templates/emails/rental-ready.mustache': '<p>Hi {{name}}, bike <b>{{bike}}</b> waits at {{branch}}.</p>' });
TemplateMustache.create().attach(); // the engine named mustache
TemplateMustache.create('reports').attach(); // a second engine that escapes HTML

${RENTAL_READY}

const mail = new RentalReadyMail(${RENTAL});
try {
  await mailer.preview(mail);
} catch (e) {
  out('refused', e instanceof DeveloperError ? e.code : e);
}

mailer.configure({ html: 'mustache' }); // src/main.ts, after the engines
out('html', (await mailer.preview(mail)).html);`,
      },
    ],
    nest: 'One template adapter per `MailerModule` (`HandlebarsAdapter`, `PugAdapter`, ...); a second engine is a second module or a render of your own.',
  },
  {
    id: 'preview',
    level: 'build',
    label: 'Preview a mail, and test it',
    summary:
      '`mailer.preview(mail)` renders the mail as `send` would give it to the connection and sends nothing: a `MailPreview` with the `connection` it would go through, the `template`, the recipients, the `subject` as shown, `html`, `text` and the files. It does not ask for the connection and does not check the message (the connection checks it on `send`), so it works in a route of the back office, in a story of the design team and in a test with no provider at all. A test that wants the send too attaches `EmailMemory` of `@leyyo/email/testing` and reads `memory.last`.',
    examples: [
      {
        id: 'mail-classes-preview',
        title: 'What the rider will see, before anything is sent',
        intro:
          'Support wanted to see the mail a rider gets before a new wording goes live. The back office renders the mail of a real rental and shows it; no connection is attached in this run, and nothing leaves.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { packageAssets } from '@leyyo/core'; // hide
import { Mail, mailer, type MailContent, type MailEnvelope } from '@leyyo/email-mail';
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}
// src/main.ts
assetsWith({
  'templates/emails/rental-ready.mustache': '<p>Hi {{name}}, bike <b>{{bike}}</b> waits at {{branch}}.</p>',
  'templates/emails/rental-ready.text': 'Hi {{name}}, bike {{bike}} waits at {{branch}}.',
});
TemplateMustache.create().attach();
TemplateMustache.create('mail-text').template({ escape: 'none', extension: '.text' }).attach();

${RENTAL_READY}

// GET /back-office/mails/rental-ready?rental=R-1001
const preview = await mailer.preview(new RentalReadyMail(${RENTAL}));
out('preview', preview);`,
      },
    ],
    nest: 'No preview in `@nestjs-modules/mailer` itself; a preview transport of nodemailer (`preview-email`) opens the sent mail in a browser on the developer’s machine.',
  },
  {
    id: 'queue',
    principles: ['retry-backoff'],
    level: 'scale',
    label: 'Send it later, from a worker',
    summary:
      'A request should not wait for a provider, and a mail should survive a provider that is down for a minute. `mailQueue.add(mail, options)` of the `@leyyo/email-mail/queue` entry renders the mail at once, in the language and with the data of the call, and adds the rendered message to the queue `emails.send-mail` (`MAIL_QUEUE`) of `@leyyo/queue`; it answers the id of the job. The options of a job pass through (`delayMs`, `priority`, `key`, `retries`, ...). `mailQueue.process({ concurrency })` starts the worker in the pods that send mail: each job goes through the e-mail connection of its name, and a mail the connection refuses fails the try, which the queue tries again while tries are left. Delivery is at least once, so a provider may get a mail twice after a crash between the send and the acknowledgement.\n\n**What a job holds.** The rendered message (`MailJobData`: the connection, the template’s name, the message, the files), never the mail class, so the worker needs neither the templates nor the texts, and a template changed after the job was added does not change the mail. Files are kept with the job, bytes in base64 (`MailJobAttachment`), so large files make large jobs: link to a file instead of attaching it where you can. An unknown e-mail connection is refused before anything is queued (`leyyo.email.not-found`).\n\n**Settings.** `mailQueue.configure({ connection, queue })` names the queue connection (`main` by default) and another queue (`MailQueueOptions`). `mailQueue.sendJob(data)` sends one job’s data, for a worker of the application’s own (`@OnJob`) or for jobs a platform pushes. `@leyyo/queue` is an optional peer dependency, loaded only by this entry: a service that sends its mails in the request installs nothing more.',
    examples: [
      {
        id: 'mail-classes-queue',
        title: 'The request answers; the worker sends the mail',
        intro:
          'Marking a bike ready took two seconds on the days the provider was slow, and a timeout there lost the mail. The route adds the rendered mail to a queue and answers; a worker sends it, and tries again when the provider is down. The provider fails the first try here.',
        kind: 'run',
        logs: false,
        code: `${FS}
import { packageAssets } from '@leyyo/core'; // hide
import { EmailUnavailableError } from '@leyyo/email'; // hide
import { EmailMemory } from '@leyyo/email/testing'; // hide
import { Mail, type MailContent, type MailEnvelope } from '@leyyo/email-mail';
import { mailQueue, MAIL_QUEUE } from '@leyyo/email-mail/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { TemplateMustache } from '@leyyo/template-mustache';

${ASSETS}
// src/main.ts
assetsWith({ 'templates/emails/rental-ready.mustache': '<p>Hi {{name}}, bike <b>{{bike}}</b> waits at {{branch}}.</p>' });
TemplateMustache.create().attach();
const memory = EmailMemory.create().configure({ from: 'Velo <noreply@velo.example>' }).attach(); // hide
await memory.connect(); // hide
const queue = QueueMemory.create().configure({}).attach(); // hide
await queue.connect(); // hide
await mailQueue.process({ concurrency: 5 }); // in the pods that send mail

${RENTAL_READY}

// POST /rentals/R-1001/ready: rendered now, sent by the worker
memory.failNext(new EmailUnavailableError({ connection: 'main', op: 'send' })); // hide
const jobId = await mailQueue.add(new RentalReadyMail(${RENTAL}), { retries: 2, retryDelayMs: 10 });
out('queued', { queue: MAIL_QUEUE, sentYet: memory.sent.length });

await queue.drain(); // hide
const job = await queue.findJob(MAIL_QUEUE, jobId); // hide
out('after the worker ran', { tries: job?.attempts, sent: memory.sent.length, subject: memory.last?.subject, html: memory.last?.html }); // hide`,
      },
    ],
    nest: 'BullMQ by hand: a processor of your own that calls `mailerService.sendMail`, with the job’s data shaped per team; the mail is rendered in the worker, so it needs the templates and the language of a caller who is gone.',
  },
  {
    id: 'errors',
    level: 'scale',
    label: 'What can fail, and where',
    summary:
      'The mailer adds two developer errors of its own (`leyyo.email.mail.no-engine`, `leyyo.email.mail.many-engines`, above); everything else comes as the packages below it throw it, so the handling a service already has keeps working. A missing HTML template is `leyyo.template.not-found` and a template that fails to render a `TemplateRenderError`, both of `@leyyo/template`; an unknown connection is `leyyo.email.not-found`, a message the checks refuse an `EmailInvalidError`, a provider that is down an `EmailUnavailableError`, all of `@leyyo/email`. With `mailQueue`, the render errors come to the caller of `add`, at once; the errors of the send come to the worker and count as a failed try.',
    examples: [],
    nest: 'The errors of nodemailer, of the template adapter and of the provider’s SDK, each in its own shape.',
  },
  {
    id: 'api',
    level: 'extend',
    label: 'What the package exports',
    summary:
      '`@leyyo/email-mail`: `Mail` (the base class of a mail), `mailer` (`send`, `preview`, `configure`, `options`; its type is `Mailer`) and the types `MailEnvelope`, `MailSubject`, `MailContent`, `MailerOptions`, `MailEngineRef` and `MailPreview`. `@leyyo/email-mail/queue`: `mailQueue` (`add`, `process`, `sendJob`, `configure`, `options`; its type is `MailQueue`), `MAIL_QUEUE` and the types `MailQueueOptions`, `MailQueueAddInput`, `MailQueueProcessOptions`, `MailJobData` and `MailJobAttachment`. Install it with its peers: `npm install @leyyo/core @leyyo/email @leyyo/email-mail @leyyo/template @leyyo/template-mustache`, and `@leyyo/queue` for the queue entry. The package is experimental: it has no stability promise yet.',
    examples: [],
    nest: '`MailerModule`, `MailerService` and the adapters of `@nestjs-modules/mailer`.',
  },
];
