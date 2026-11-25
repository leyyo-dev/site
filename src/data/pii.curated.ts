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
   * Who the section is for, on pages split into levels: `beginner` (simple use), `expert`
   * (production and enterprise use, in detail), `guru` (writing a library, niche work).
   */
  readonly level?: SectionLevel;
  /**
   * The principles, methodologies and patterns the section shows, by their id in
   * `principles.ts` (`12f-3`, `solid-o`, `fail-fast`); shown as badges under its heading.
   */
  readonly principles?: readonly string[];
}

/** The levels a page may split its sections into, in reading order. */
export type SectionLevel = 'beginner' | 'expert' | 'guru';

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
      'A log line masks the fields marked as personal data, the values under known keys at any depth, credentials written as text, and personal data it has seen even when it shows up bare: a value of a call in that call’s lines, a value seen outside a call for ten minutes in every line. That memory is `knownPii` (the one `KnownPii` of the process): `@Pii`, `@Secret` and `pii` context fields feed it, and a package that reads personal data some other way (a column of an import it knows, a claim of a token) adds it with `knownPii.add(value)`; `knownPii.has(value)` is what the log asks. It is a safety net with bounds, not a guarantee: only strings of 5 to 256 characters that are neither digits only (a PIN, a year, an id) nor one lowercase word (`error`) are kept, so a common value never blinds unrelated fields; at most 10 000 values and 1 MiB for the process (`size`, `bytes`), the oldest going first; a value of a call stays in that call, so a caller can not blind the logs of others by sending their text as personal data. The masks themselves are `piiMasker`, the one `PiiMasker`: `full()` (`***`), `last(value, 4)`, `ends(value, start, end)` and `email(value)`; each takes any value, never throws, and shows nothing (`***`) when the value is too short to keep a part of it. A validator of personal data of your own gives one of them as its `mask`, so `@Pii` on its field masks in a shape a reader recognizes. `@Pii` takes `PiiOptions`; its `mask` is a `PiiMask`: `type` (the default, the mask of the field’s validator or type), `full`, `partial`, `none` or `remove`.',
    examples: [
      {
        id: 'log-dto',
        title: 'A DTO in a log line',
        intro:
          'The mask comes from the validator: `e***@mail.example` for an email, the last four characters with `partial`, nothing with `remove`. A field whose validator or type masks it is masked also without `@Pii`; a plain text without one stays.',
        kind: 'run',
        code: `import { Email, Field, Pii, Secret, logger, parseInput } from '@leyyo/core';

class PersonDto {
  @Field('leyyo.core.Email') @Pii() email!: string;
  @Field('leyyo.core.PlainText') @Pii({ mask: 'partial' }) phone!: string;
  @Field('leyyo.core.PlainText') @Pii({ mask: 'remove' }) birthDate!: string;
  @Field('leyyo.core.PlainText') @Secret() recoveryCode!: string;
  @Field('leyyo.core.Email') workEmail!: string;
  @Field('leyyo.core.PlainText') city!: string;
}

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
logger.info('Signed up', { person });`,
      },
      {
        id: 'log-keys',
        title: 'Keys and credentials, at any depth',
        intro:
          'Values under the keys of `BUILTIN_PII_KEYS` (and `LOG_PII_KEYS`) never reach a line, wherever they sit; a text that is a credential itself (`Bearer`, `Basic`, a JWT) neither.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';

logger.info('Calling the supplier', {
  request: {
    url: 'https://kestrel-parts.example/orders',
    headers: { Authorization: 'Bearer kp_live_93f2', Accept: 'application/json' },
    body: { orderId: 'o-1042', password: 'hunter2' },
  },
  note: 'Basic a2VzdHJlbDpodW50ZXIy',
});`,
      },
      {
        id: 'log-known',
        title: 'Seen once, masked where it shows up bare',
        intro:
          'A value that came in through a `@Pii` or `@Secret` field is remembered, so a line that writes it bare, without the DTO, masks it too: a value of a call for the lines of that call and its forks, gone with the call; a value seen outside a call (here, at the start) for ten minutes in the whole process. A name has no shape the log could recognize and `addressee` is no known key, so only the memory masks it; the city, not marked, stays.',
        kind: 'run',
        code: `import { Field, Pii, logger, parseInput } from '@leyyo/core';

class DeliveryDto {
  @Field('leyyo.core.PlainText') @Pii() recipientName!: string;
  @Field('leyyo.core.PlainText') city!: string;
}

parseInput({ recipientName: 'Liam Brown', city: 'Leeds' }, DeliveryDto);
// Later, somewhere else, without the DTO and under a key the log knows nothing of:
logger.warn('Parcel returned', { addressee: 'Liam Brown', city: 'Leeds' });`,
      },
      {
        id: 'log-known-added',
        title: 'Personal data a package reads itself',
        intro:
          'An importer knows its `owner` column is a person’s name and tells `knownPii`; the digits-only and one-word values are never kept.',
        kind: 'run',
        code: `import { knownPii, logger } from '@leyyo/core';

for (const value of ['Deniz Aydın', '35220', 'error']) {
  knownPii.add(value);
}
out('kept', { 'Deniz Aydın': knownPii.has('Deniz Aydın'), '35220': knownPii.has('35220'), error: knownPii.has('error') });
logger.info('Row imported', { owner: 'Deniz Aydın', zip: '35220', status: 'error' });`,
      },
      {
        id: 'log-masks',
        title: 'The masks of piiMasker',
        intro:
          'What a validator of your own gives as its `mask`; the last two values are too short to keep a part.',
        kind: 'run',
        logs: false,
        code: `import { piiMasker } from '@leyyo/core';

out('masks', {
  'full()': piiMasker.full(),
  'last(phone)': piiMasker.last('+905550100321'),
  'last(card number, 4)': piiMasker.last(4111111111111111, 4),
  'ends(iban, 2, 4)': piiMasker.ends('GB82WEST12345698765432', 2, 4),
  'email(address)': piiMasker.email('Emma.Clark@mail.example'),
  'last(1234)': piiMasker.last('1234'),
  'email(no @)': piiMasker.email('emma'),
});`,
      },
    ],
    nest: 'The Nest Logger writes what it is given. Masking is a redact list of the logger you add (pino `redact` paths) or code in every call; a DTO knows nothing of it.',
  },
  {
    id: 'errors',
    label: 'Errors',
    summary:
      'An error never echoes the value that broke a rule; its params are masked like the fields of a log line, in the log and in the answer alike, and values given as `$sensitive` are neither logged nor sent.',
    examples: [
      {
        id: 'error-validation',
        title: 'A wrong value is not sent back',
        intro:
          'The 422 answer names the field and the rule, never the value: a wrong email or card number does not come back in the body, nor in the log.',
        kind: 'run',
        code: `import { Field, Pii, ValidationError, parseInput } from '@leyyo/core';

class ContactDto {
  @Field('leyyo.core.Email') @Pii() email!: string;
}

try {
  parseInput({ email: 'emma.clark(at)mail.example' }, ContactDto);
} catch (e) {
  out('the answer', (e as ValidationError).toPublicJSON());
}`,
      },
      {
        id: 'error-params',
        title: 'Params masked in the log and in the answer',
        intro:
          'A DTO in the params of an error is masked in the log line and in the answer the same way; `$sensitive` keeps a value for the code that catches the error, never for a log or an answer.',
        kind: 'run',
        code: `import { BaseError, Field, Pii, logger, parseInput } from '@leyyo/core';

class ApplicantDto {
  @Field('leyyo.core.Email') @Pii() email!: string;
}
class SignUpRefusedError extends BaseError {}

const applicant = parseInput<ApplicantDto>({ email: 'noah@mail.example' }, ApplicantDto);
const error = new SignUpRefusedError('The sign-up was refused', {
  applicant,
  $sensitive: { token: 'one-time-7d1c' },
});
logger.error('Sign-up refused', error);
out('the answer', error.toPublicJSON());
out('error.sensitive, for the code only', error.sensitive);`,
      },
    ],
    nest: 'HttpException sends the object it is given; class-validator puts the wrong value into its error (`value` of a ValidationError) and the default exception factory copies the constraint messages, which may quote it.',
  },
  {
    id: 'response',
    principles: ['privacy-by-design'],
    label: 'Responses',
    summary:
      'An answer carries personal data: it is the caller’s own record. A secret never leaves, also when the handler returns the whole object.',
    examples: [
      {
        id: 'response-dto',
        title: 'The same DTO in the answer',
        intro:
          'The answer is the copy of the `response` mode: `@Pii` fields stay, `@Secret` fields are left out.',
        kind: 'run',
        code: `import { Field, Pii, Secret, parseInput, transform } from '@leyyo/core';

class SupplierAccountDto {
  @Field('leyyo.core.Email') @Pii() email!: string;
  @Field('leyyo.core.PlainText') @Secret() apiKey!: string;
}

const account = parseInput<SupplierAccountDto>(
  { email: 'orders@kestrel-parts.example', apiKey: 'kp_test_7f3a91c2e4' },
  SupplierAccountDto,
);
out('the body answered', JSON.parse(JSON.stringify(transform(account, 'response'))));`,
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
        title: 'Fields of the schema',
        intro: 'The JSON Schema `@leyyo/doc` writes for the fields of the class.',
        kind: 'run',
        code: `import { Field, Pii, Secret } from '@leyyo/core';
import { SchemaBuilder } from '@leyyo/doc';

class SupplierAccountDto {
  @Field('leyyo.core.Email') @Pii() email!: string;
  @Field('leyyo.core.PlainText') @Secret() apiKey!: string;
}

const builder = new SchemaBuilder({ refPrefix: '#/components/schemas/' });
out(
  'components.schemas.SupplierAccount.properties',
  Object.fromEntries(builder.fields(SupplierAccountDto).map((f) => [f.name, f.schema])),
);`,
      },
    ],
    nest: "`@ApiProperty({ writeOnly: true, format: 'password' })` by hand on each field; @nestjs/swagger has no mark for personal data.",
  },
  {
    id: 'context',
    label: 'The call context',
    summary:
      'A context field marked `pii` (the caller’s IP, user id) is masked in logs and error params and never leaves the service: not in the baggage of outgoing calls, not as a span attribute, not in a template.',
    examples: [
      {
        id: 'context-log',
        title: 'In a log line',
        intro:
          'A value set into a `pii` field is personal data from then on: a line that writes it, under any name, masks it.',
        kind: 'run',
        code: `import { asl, defineAslRules, defineNamespace, logger } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const userCtx = defineAslRules<{ userId: string; tenant: string }>(FQN.of('UserCtx'), {
  userId: { type: 'leyyo.core.PlainText', pii: true },
  tenant: { type: 'leyyo.core.PlainText' },
});

asl.run('http', () => {
  userCtx.setAll({ userId: 'u-emma-clark-1990', tenant: 'izmir' });
  logger.info('Order placed', { by: userCtx.userId, tenant: userCtx.tenant });
});`,
      },
      {
        id: 'context-rules',
        title: 'Refused where it would leave',
        intro:
          'A `pii` field that would be propagated, written as a span attribute or rendered stops the start.',
        kind: 'run',
        code: `import { DeveloperError, defineAslRules } from '@leyyo/core';

for (const [name, rule] of [
  ['propagate', { propagate: true }],
  ['attribute', { attribute: 'user.email' }],
  ['render', { render: true }],
] as const) {
  try {
    defineAslRules<{ email: string }>(\`velo.shop.Bad\${name}\`, {
      email: { type: 'leyyo.core.PlainText', pii: true, ...rule },
    });
  } catch (e) {
    out(name, (e as DeveloperError).code);
  }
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
        title: 'Dead letters without credentials',
        intro: 'A header whose name the logger masks is not stored with a dead letter.',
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
      'Personal data of the context never shows in a cache key, and a template never reads a secret, so neither a key list nor a mail holds one.',
    examples: [
      {
        id: 'stores-cache',
        title: 'Cache keys',
        intro: 'A cache that varies by a `pii` context field puts its hash into the key.',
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
        title: 'Templates',
        intro: 'A template that reads a `@Secret` config field fails as it is compiled.',
        kind: 'code',
        source: 'leyyo/template-mono, workspaces/base/src/template-helpers.ts',
        code: `{{#config}}velo.shop.MailConfig:smtpPassword{{/config}}`,
        result: `leyyo.core.DeveloperError [leyyo.template.secret-config]: A template never reads the secret config field velo.shop.MailConfig:smtpPassword`,
      },
    ],
    nest: 'Cache keys and template data are code of your own; nothing marks personal data in them.',
  },
];
