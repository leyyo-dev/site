/**
 * The personal data page (`/personal-data/`): where a value marked as personal data may leave a
 * service, and what leyyo does there. Each example's code is shown as it is written here and run
 * as it is by `npm run examples:generate pii` (`commands/examples.cjs`) against the built packages; its outputs
 * (the `out(...)` calls and the log lines the example writes) go into `pii.generated.json`. The
 * examples of other packages that need a server (a broker, a cache) are quoted from their code
 * instead (`kind: 'code'`), with the file they come from.
 *
 * Plain TypeScript with no imports, so Node.js reads it as it is (type stripping).
 */

/** One example: code that runs, or a quote of the code of a package. */
export interface PiiExample {
  readonly id: string;
  readonly title: string;
  /** One or two sentences above the boxes; `code` in backticks. */
  readonly intro: string;
  /**
   * `run`: the code runs, every `out(label, value)` and every log line it writes is an output.
   * `code`: a quote of a package's code, with `source` naming the file.
   */
  readonly kind: 'run' | 'code';
  readonly code: string;
  /** For `kind: 'code'`: the repository file the quote comes from. */
  readonly source?: string;
  /** For `kind: 'code'`: what happens, as a short output box. */
  readonly result?: string;
  /**
   * For `kind: 'run'`: whether the log lines the example writes are outputs too; true by default.
   * `false` for an example whose lines only tell of its setup (a lifecycle that starts and stops).
   */
  readonly logs?: boolean;
  /**
   * For `kind: 'run'`: the name of the file its declarations are in (`'rental'`), to show them as
   * they are at run time: the code above a line `// compiled-end` (all of it without one) as
   * `rental.ts`, the JavaScript it compiles to as `rental.js`, and the records `leyyo extract` wrote
   * for it, which the example reads while it runs (`commands/examples.cjs`).
   */
  readonly compiled?: string;
}

/** A place a value can leave the service. */
export interface PiiSink {
  readonly id: string;
  readonly label: string;
  /** What leyyo does there, in one sentence. */
  readonly summary: string;
  readonly examples: readonly PiiExample[];
  /** The NestJS 12.6 way. */
  readonly nest: string;
  /**
   * Who the section is for, on pages split into levels: `build` (a simple application), `scale`
   * (enterprise microservices, in detail), `extend` (writing code for leyyo: a package, a driver).
   */
  readonly level?: SectionLevel;
  /**
   * The principles, methodologies and patterns the section shows, by their id in
   * `principles.ts` (`12f-3`, `solid-o`, `fail-fast`); shown as badges under its heading.
   */
  readonly principles?: readonly string[];
}

/** The levels a page may split its sections into, in reading order. */
/**
 * The reader a section is for (the user, 2026-11-27, for every page; the names are Claude's):
 * `build` writes a simple application, `scale` runs enterprise microservices, `extend` writes code
 * for leyyo itself (a package, a driver, a decorator). The fourth reader, `learn`, is served by
 * the first part of a page ("What it is"), the tutorials and Start here.
 */
export type SectionLevel = 'build' | 'scale' | 'extend';

/** The ways a value is marked as personal data, as the matrix of the page lists them. */
export const PII_MARKS = [
  { id: 'pii', label: '`@Pii()`, or a validator of personal data, on a DTO field' },
  { id: 'secret', label: '`@Secret()` / `Secret<T>`' },
  { id: 'keys', label: 'Keys: `password`, `token`, `apiKey`, ... and `LOG_PII_KEYS`' },
  { id: 'context', label: 'A context field with `pii: true`' },
] as const;

/** What each sink does with each mark: the matrix at the top of the page. */
export const PII_MATRIX: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  log: { pii: 'masked', secret: '`***`', keys: '`[Redacted]`', context: 'masked' },
  errors: {
    pii: 'masked in the log and in the answer; a validation error sends no value',
    secret: '`***` in the log and in the answer',
    keys: '`[Redacted]` in the log and in the answer',
    context: 'masked in the log and in the answer',
  },
  response: { pii: 'sent', secret: 'never sent', keys: 'sent', context: 'not part of it' },
  openapi: {
    pii: '`x-pii`',
    secret: '`x-pii`, `writeOnly`, `format: password`',
    keys: '-',
    context: '-',
  },
  context: {
    pii: '-',
    secret: '-',
    keys: '-',
    context: 'never propagated, never a span attribute',
  },
  events: {
    pii: 'sent in the message, masked in its log line',
    secret: 'never sent in an answer; a message carries what the code puts in it',
    keys: 'dropped from dead letters',
    context: 'never in the headers',
  },
  stores: {
    pii: '-',
    secret: 'never read by a template',
    keys: '-',
    context: 'hashed in cache keys',
  },
};

export const PII_SINKS: readonly PiiSink[] = [
  {
    id: 'log',
    principles: ['privacy-by-design'],
    label: 'Log lines',
    summary:
      'A log line masks the fields marked as personal data, the values under known keys at any depth, credentials written as text, and personal data it has seen even when it shows up bare: a value of a call in that call’s lines, a value seen outside a call for ten minutes in every line. That memory is `knownPii` (the one `KnownPii` of the process): `@Pii`, `@Secret` and `pii` context fields feed it, and a package that reads personal data some other way (a column of an import it knows, a claim of a token) adds it with `knownPii.add(value)`; `knownPii.has(value)` is what the log asks. It is a safety net with bounds, not a guarantee: only strings of 5 to 256 characters that are neither digits only (a PIN, a year, an id) nor one lowercase word (`error`) are kept, so a common value never blinds unrelated fields (adding `35220` or `error` keeps nothing); at most 10 000 values and 1 MiB for the process (`size`, `bytes`), the oldest going first; a value of a call stays in that call, so a caller can not blind the logs of others by sending their text as personal data. The masks themselves are `piiMasker`, the one `PiiMasker`: `full()` (`***`), `last(value, 4)`, `ends(value, start, end)` and `email(value)`; each takes any value, never throws, and shows nothing (`***`) when the value is too short to keep a part of it (`last` of `1234`, `email` of `emma`). A validator of personal data of your own gives one of them as its `mask`, so `@Pii` on its field masks in a shape a reader recognizes. `@Pii` takes `PiiOptions`; its `mask` is a `PiiMask`: `type` (the default, the mask of the field’s validator or type), `full`, `partial`, `none` or `remove`.',
    examples: [
      {
        id: 'log-dto',
        title: 'Log a sign-up without logging the rider',
        intro:
          'Support wants a line for every sign-up, and Velo’s privacy officer wants no rider in the logs. The DTO says what is personal, so the log line needs no care at the call: an email is masked as `e***@mail.example`, a `partial` phone keeps its last four digits, a `remove` field is left out. A field whose validator masks it is masked also without `@Pii` (the work email); a plain text without one, the city, stays.',
        kind: 'run',
        code: `// src/riders/person.dto.ts
import { Field, Pii, Secret, logger, parseInput } from '@leyyo/core';

class PersonDto {
  @Field('leyyo.core.Email')
  @Pii()
  email!: string;

  @Field('leyyo.core.PlainText')
  @Pii({ mask: 'partial' })
  phone!: string; // support asks for the last digits

  @Field('leyyo.core.PlainText')
  @Pii({ mask: 'remove' })
  birthDate!: string; // no line ever needs it

  @Field('leyyo.core.PlainText')
  @Secret()
  recoveryCode!: string;

  @Field('leyyo.core.Email')
  workEmail!: string; // its validator masks it anyway

  @Field('leyyo.core.PlainText')
  city!: string;
}

// src/riders/sign-up.service.ts
const person = parseInput<PersonDto>(
  {
    email: 'Emma.Clark@mail.example',
    phone: '+905550100000',
    birthDate: '1990-04-13',
    recoveryCode: 'rc-4417-9902',
    workEmail: 'emma@velo.example',
    city: 'Izmir',
  },
  PersonDto,
);
logger.info('Signed up', { person }); // the whole rider, written without a second thought`,
      },
      {
        id: 'log-keys',
        title: 'Log the call to a supplier, not its key',
        intro:
          'A call to Kestrel, the parts supplier, failed at night, and the on-call engineer wants the whole request in the log. Values under the keys of `BUILTIN_PII_KEYS` (and `LOG_PII_KEYS`) never reach a line, wherever they sit; a text that is a credential itself (`Bearer`, `Basic`, a JWT) neither.',
        kind: 'run',
        code: `// src/parts/parts-supplier.client.ts
import { logger } from '@leyyo/core';

// Everything the engineer may need, written as it is
logger.info('Calling the supplier', {
  request: {
    url: 'https://kestrel-parts.example/orders',
    headers: { Authorization: 'Bearer kp_live_93f2', Accept: 'application/json' },
    body: { orderId: 'o-1042', password: 'hunter2' },
  },
  note: 'Basic a2VzdHJlbDpodW50ZXIy', // a credential, under a key nobody thought of
});`,
      },
      {
        id: 'log-known',
        title: 'A name that slips into a log line on its own',
        intro:
          'Weeks later someone at Velo logs a returned parcel with the addressee’s name, bare, under a key the log knows nothing of. The name came in through a `@Pii` field once, so the log remembers it: a value of a call for the lines of that call and its forks, gone with the call; a value seen outside a call (here, at the start) for ten minutes in the whole process. The city, not marked, stays.',
        kind: 'run',
        code: `// src/deliveries/delivery.dto.ts
import { Field, Pii, logger, parseInput } from '@leyyo/core';

class DeliveryDto {
  @Field('leyyo.core.PlainText')
  @Pii()
  recipientName!: string;

  @Field('leyyo.core.PlainText')
  city!: string;
}

// src/deliveries/deliveries.service.ts
parseInput({ recipientName: 'Liam Brown', city: 'Leeds' }, DeliveryDto);

// src/returns/returns.service.ts
// No DTO here: the name is just a string now
logger.warn('Parcel returned', { addressee: 'Liam Brown', city: 'Leeds' });`,
      },
      {
        id: 'log-known-added',
        title: 'Owners of an imported spreadsheet',
        intro:
          'Partners send their fleet as a spreadsheet, and its `owner` column is a person’s name. No DTO marks it, so the importer tells `knownPii` itself. Every line that writes the name afterwards masks it; the zip code and the status stay, as they are too common to remember.',
        kind: 'run',
        code: `// src/fleet/fleet-import.job.ts
import { knownPii, logger } from '@leyyo/core';

const row = { owner: 'Deniz Aydın', zip: '35220', status: 'error' };
knownPii.add(row.owner); // the importer knows this column is a person

logger.info('Row imported', row);`,
      },
      {
        id: 'log-masks',
        title: 'Enough of a number to recognize it',
        intro:
          'Velo’s support screen shows a rider’s phone, card and IBAN so an agent can ask “the card ending in 1111?” without seeing the rest. These are the masks a validator of your own gives as its `mask`.',
        kind: 'run',
        logs: false,
        code: `// src/support/rider-summary.ts
import { piiMasker } from '@leyyo/core';

const phone = piiMasker.last('+905550100321');
out('phone', phone);

const card = piiMasker.last(4111111111111111, 4); // "the card ending in 1111?"
out('card', card);

const iban = piiMasker.ends('GB82WEST12345698765432', 2, 4); // the country and the last four
out('iban', iban);

const email = piiMasker.email('Emma.Clark@mail.example');
out('email', email);`,
      },
    ],
    nest: 'The Nest Logger writes what it is given. Masking is a redact list of the logger you add (pino `redact` paths) or code in every call; a DTO knows nothing of it.',
  },
  {
    id: 'errors',
    label: 'Errors',
    summary:
      "An error never echoes the value that broke a rule; its params are masked like the fields of a log line, in the log and in the answer alike, and values given as `$sensitive` are neither logged nor sent: they stay in `error.sensitive` for the code that catches the error. A message filled from such a param is masked wherever the error is written: the items of a `MultipleError` in the “Suppressed” sections of its stack, and an error put into a field of a line (`log.warn('retrying', { last: error })`), too. No `$` param (`$status`, `$sensitive`) travels in `toPublicJSON`; a validation error answers the rule and the path of each field (`$.email`, `leyyo.core.Email`), never its value.",
    examples: [
      {
        id: 'error-validation',
        title: 'A mistyped email is not echoed back',
        intro:
          'A rider types their email with `(at)`. The 422 answer names the field and the rule, never the value, so the wrong address does not come back in the body, nor in the log.',
        kind: 'run',
        code: `// src/leyyo/namespace.ts
import { defineNamespace, Field, Fqn, Pii, type ValidationError, parseInput } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// src/riders/contact.dto.ts
@Fqn(FQN) // its name in errors and contracts: velo.shop.ContactDto
class ContactDto {
  @Field('leyyo.core.Email')
  @Pii()
  email!: string;
}

// src/riders/contact.controller.ts
try {
  parseInput({ email: 'emma.clark(at)mail.example' }, ContactDto);
} catch (e) {
  const answer = (e as ValidationError).toPublicJSON(); // the body of the 422
  out('answer', answer);
}`,
      },
      {
        id: 'error-params',
        title: 'An error about an applicant, with a token the retry needs',
        intro:
          'When Velo refuses a sign-up, the error carries the applicant, so the log line helps support, and a one-time token the retry code needs. The applicant is masked in the log line and in the answer the same way; `$sensitive` keeps the token for the code that catches the error, never for a log or an answer.',
        kind: 'run',
        code: `// src/leyyo/namespace.ts
import { ConflictError, defineNamespace, ErrorDef, Field, Pii, logger, parseInput } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// src/riders/applicant.dto.ts
class ApplicantDto {
  @Field('leyyo.core.Email')
  @Pii()
  email!: string;
}

// src/riders/sign-up-refused.error.ts
@ErrorDef(FQN, { message: 'The sign-up was refused' })
class SignUpRefusedError extends ConflictError {}

// src/riders/sign-up.service.ts
const applicant = parseInput<ApplicantDto>({ email: 'noah@mail.example' }, ApplicantDto);
const error = new SignUpRefusedError({
  applicant, // for support, masked wherever it goes
  $sensitive: { token: 'one-time-7d1c' }, // for the retry, nowhere else
});
logger.error('Sign-up refused', error);

const answer = error.toPublicJSON(); // what the rider's app gets
out('answer', answer);
out('token', error.sensitive['token']); // only the code that caught it reads this`,
      },
    ],
    nest: 'HttpException sends the object it is given; class-validator puts the wrong value into its error (`value` of a ValidationError) and the default exception factory copies the constraint messages, which may quote it.',
  },
  {
    id: 'response',
    principles: ['privacy-by-design'],
    label: 'Responses',
    summary:
      'An answer carries personal data: it is the caller’s own record. A secret never leaves, also when the handler returns the whole object. GraphQL follows the same pipeline: a `@Pii` field is sent as it is, and a `@Secret` field is not a field of the GraphQL type at all, so an operation that selects it is refused as invalid instead of answering `null` (/graphql/#field-rules).',
    examples: [
      {
        id: 'response-dto',
        title: 'The supplier account page, without its API key',
        intro:
          'The account page of a Velo supplier returns the whole account object, as handlers do. The answer is the copy of the `response` mode: `@Pii` fields stay (it is the caller’s own record), `@Secret` fields are left out.',
        kind: 'run',
        code: `// src/suppliers/supplier-account.dto.ts
import { Field, Pii, Secret, parseInput, transform } from '@leyyo/core';

class SupplierAccountDto {
  @Field('leyyo.core.Email')
  @Pii()
  email!: string;

  @Field('leyyo.core.PlainText')
  @Secret()
  apiKey!: string;
}

// src/suppliers/supplier-account.controller.ts
const account = parseInput<SupplierAccountDto>(
  { email: 'orders@kestrel-parts.example', apiKey: 'kp_test_7f3a91c2e4' },
  SupplierAccountDto,
);
const body = transform(account, 'response'); // what the route sends: the whole object, minus the key
out('body', body);`,
      },
    ],
    nest: 'An answer is the object the handler returns; a secret stays out only with `@Exclude()` of class-transformer and `ClassSerializerInterceptor` on the route.',
  },
  {
    id: 'openapi',
    label: 'The OpenAPI document',
    summary:
      'The document says which fields are personal data (`x-pii`), so gateways, data catalogs and reviewers see it; a secret is `writeOnly` and a password field in Swagger UI.',
    examples: [
      {
        id: 'openapi-fields',
        title: 'Tell the data catalog which fields are personal',
        intro:
          'Velo’s privacy team keeps a catalog that reads the OpenAPI document of every service. The JSON Schema `@leyyo/doc` writes for the class marks both fields `x-pii`, and the API key `writeOnly` with `format: password`; nobody fills in a spreadsheet by hand.',
        kind: 'run',
        code: `// src/suppliers/supplier-account.dto.ts
import { Field, Pii, Secret } from '@leyyo/core';
import { SchemaBuilder } from '@leyyo/doc';

class SupplierAccountDto {
  @Field('leyyo.core.Email')
  @Pii()
  email!: string;

  @Field('leyyo.core.PlainText')
  @Secret()
  apiKey!: string;
}

// What the document says of each field
const builder = new SchemaBuilder({ refPrefix: '#/components/schemas/' });
const [email, apiKey] = builder.fields(SupplierAccountDto);
out('email', email?.schema);
out('apiKey', apiKey?.schema);`,
      },
    ],
    nest: "`@ApiProperty({ writeOnly: true, format: 'password' })` by hand on each field; @nestjs/swagger has no mark for personal data.",
  },
  {
    id: 'context',
    label: 'The call context',
    summary:
      'A context field marked `pii` (the caller’s IP, user id) is masked in logs and error params and never leaves the service: not in the baggage of outgoing calls, not as a span attribute, not in a template. A rule that would let it out is refused when it is defined: `propagate: true` is `leyyo.core.asl.propagate-pii`, an `attribute` is `leyyo.core.asl.attribute-pii`, `render: true` is `leyyo.core.asl.render-pii`.',
    examples: [
      {
        id: 'context-log',
        title: 'The user id of the call, in a log line',
        intro:
          'Velo’s auth middleware puts the user id into the call context, marked `pii`. From then on it is personal data: a line that writes it, under any name, masks it; the tenant, not marked, stays.',
        kind: 'run',
        code: `// src/auth/user.context.ts
import { asl, defineAslRules, defineNamespace, logger } from '@leyyo/core';

const FQN = defineNamespace('velo.shop'); // src/leyyo/namespace.ts in the app

const userCtx = defineAslRules<{ userId: string; tenant: string }>(FQN.of('UserCtx'), {
  userId: { type: 'leyyo.core.PlainText', pii: true },
  tenant: { type: 'leyyo.core.PlainText' },
});

// The server runs every call like this
asl.run('http', () => {
  userCtx.setAll({ userId: 'u-emma-clark-1990', tenant: 'izmir' }); // the auth middleware
  logger.info('Order placed', { by: userCtx.userId, tenant: userCtx.tenant }); // the orders service
});`,
      },
      {
        id: 'context-rules',
        title: 'The email on every span, refused at start',
        intro:
          'Someone on the team wants the user’s email on every trace, to find a rider’s requests faster. A `pii` field written as a span attribute would send it to the tracing vendor, so the rule is refused when it is defined, before the service serves a call.',
        kind: 'run',
        code: `// src/auth/traced-user.context.ts
import { type DeveloperError, defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

try {
  defineAslRules<{ email: string }>(FQN.of('TracedUserCtx'), {
    email: { type: 'leyyo.core.PlainText', pii: true, attribute: 'user.email' }, // would ship it to the vendor
  });
} catch (e) {
  out('e.code', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'nestjs-cls keeps what you put in it, with no mark for personal data; OpenTelemetry attributes and propagation are set by hand.',
  },
  {
    id: 'events',
    label: 'Events and messages',
    summary:
      'A message is data: its body carries what the code puts in it, for the consumer’s work, and is masked only in the log line about it. Credentials in its headers are dropped from dead letters, which are kept for days and go back to the topic on a replay.',
    examples: [
      {
        id: 'events-dlq',
        title: 'Dead letters that keep no credentials',
        intro:
          'Dead letters are kept for days and replayed onto the topic, so a token in their headers would outlive its call. The broker drops every header whose name the logger masks before it stores one.',
        kind: 'code',
        source: 'leyyo/broker-mono, workspaces/base/src/base.ts',
        code: `private _storedHeaders(headers: Readonly<Record<string, string>>): Record<string, string> {
  const secret = new Set(logger.piiKeys().map((i) => i.key));
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => !secret.has(name.toLowerCase())),
  );
}`,
        result: `// headers of the failed message
{ "authorization": "Bearer …", "correlation-id": "c-7f3a", "content-type": "application/json" }

// headers stored with the dead letter
{ "correlation-id": "c-7f3a", "content-type": "application/json" }`,
      },
    ],
    nest: 'The microservice transports of Nest store and replay what they get; a dead letter (where the broker has one) keeps every header.',
  },
  {
    id: 'stores',
    principles: ['privacy-by-design'],
    label: 'Caches and templates',
    summary:
      'Personal data of the context never shows in a cache key, and a template never reads a secret or a config field of personal data, so neither a key list nor a mail holds one. A config object a template writes leaves as the log copies it, its `@Pii` and `@Secret` values masked.',
    examples: [
      {
        id: 'stores-cache',
        title: 'A cache keyed by the user, without the user in the key',
        intro:
          'A cache that varies by a `pii` context field puts the field’s hash into the key, so a list of the keys in Redis names nobody.',
        kind: 'code',
        source: 'leyyo/cache-mono, workspaces/aside/src/cacheable.ts',
        code: `// Personal data never shows in a key of the cache.
return asl.isPii(token)
  ? \`#\${createHash('sha256').update(text).digest('hex').slice(0, 32)}\`
  : encodeURIComponent(text);`,
        result: `// the key of order-1042 for the user u-emma-clark-1990
order-1042|#af84a9e35d809066bac7e1b9046aea2a`,
      },
      {
        id: 'stores-template',
        title: 'A mail template that cannot read the SMTP password',
        intro:
          'A template that reads a `@Secret` config field fails as it is compiled, long before a mail could carry it.',
        kind: 'code',
        source: 'leyyo/template-mono, workspaces/base/src/template-helpers.ts',
        code: `{{#config}}velo.shop.MailConfig:smtpPassword{{/config}}`,
        result: `leyyo.core.DeveloperError [leyyo.template.secret-config]: A template never reads the secret config field velo.shop.MailConfig:smtpPassword`,
      },
    ],
    nest: 'Cache keys and template data are code of your own; nothing marks personal data in them.',
  },
];
