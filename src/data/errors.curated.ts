/**
 * The errors page (`/error-classes/`), in four parts: how an error class is defined (`@ErrorDef`), its text in
 * the caller's language, wrapping an error of another library without leaking it, developer
 * errors with their fix, and an error that crosses services. Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate errors` (`commands/examples.cjs`);
 * its outputs go into `errors.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const ERRORS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'beginner',
    label: 'An error class of your own',
    summary:
      "Every kind of error is a class of its own, told apart by its name, never by a code: it extends the class of its status (`ConflictError` is 409, `NotFoundError` 404, ...), and `@ErrorDef(FQN, { message })` gives it its FQN and its message, with `{{param}}` places filled from its params. The FQN comes first: the namespace of the package (`FQN` of `src/namespace.ts`), to which the decorator adds the class name, or `FQN.of('OtherName')` for another name; it is never typed by hand. The older form with the FQN in the options, `@ErrorDef({ fqn, message })`, still works while the packages move; `leyyo/error-def-fqn` of `@leyyo/cli-eslint` rewrites it. The same error of another entity is the same class with another param. An HTTP answer carries the name, the message, the params, the time, the correlation id and the services it passed through (the time and the id are left out below); the stack and the causes stay in the logs. The classes of the packages are listed in the error catalog.",
    examples: [
      {
        id: 'errors-define',
        title: 'A bike someone else already rented',
        intro:
          'The handler throws; the transport answers. `FQN` is defined in the script here; in a package it comes from `src/namespace.ts`.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is rented until {{until}}' })
class BikeTakenError extends ConflictError {
  constructor(bikeId: string, until: string) {
    super({ bikeId, until });
  }
}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  book(): void {
    throw new BikeTakenError('b-17', '18:00');
  }
}

const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
const answer = await app.inject({ method: 'POST', path: '/rentals' });
const { time: _time, correlation: _correlation, ...body } = answer.body as Record<string, unknown>;
out('the answer', { status: answer.status, body });
await app.stop();`,
      },
    ],
    nest: "`throw new ConflictError('...')` of `@nestjs/common` gives `{ statusCode, message, error }`; a kind of its own is a subclass of `HttpException`, and a client tells kinds apart by the message or a code you add.",
  },
  {
    id: 'texts',
    level: 'expert',
    label: 'The text in the caller’s language',
    summary:
      'The message of an error is its English text; the answer carries the text of the caller’s language when one is known, found by the error’s FQN (then its class name) and filled with its params. The texts come from a text source set once at startup (`errorTexts.use(source)`; `errorTexts` is the process’s `ErrorTexts`): files of the packages and the application, or the text server, which can replace them while the service runs. The language is the one `@CallerLanguage` read; without a text the English one is sent, and `Content-Language` says so. Where no answer is made (a mail, a push message, the report of a job), `localizeError(error, locale, source)` gives the same text: it looks for a template by the key of a developer error, then the validator of a rule violation (`Integer#at-least`, then `Integer`), then the FQN of the class, then its name, and falls back to the error’s own message; a source is any `ErrorTextSource` (one method, `text(key, locale)`), and `MapErrorTextSource` falls back from `tr-TR` to `tr`. `formatErrorText(template, params)` is the filling alone, which `@ErrorDef` messages use too: `{{name}}` takes the param, an array is joined with commas, an object is written as JSON, and a place without a param stays as it is, so a missing param shows instead of an empty text.',
    examples: [
      {
        id: 'errors-texts',
        title: 'The same error in Turkish, German and English',
        intro: '`MapErrorTextSource` stands for the files; `de` has no text of this error.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, errorTexts, MapErrorTextSource } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerLanguage } from '@leyyo/caller-language';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Dock {{dockId}} has no free place' })
class DockFullError extends ConflictError {}

errorTexts.use(
  new MapErrorTextSource({
    tr: { 'velo.shop.DockFullError': '{{dockId}} istasyonunda boş yer yok' },
  }),
);

@Controller({ path: '/returns' })
@Public()
@CallerLanguage()
class ReturnsController {
  @Post()
  give(): void {
    throw new DockFullError({ dockId: 'Alsancak-3' });
  }
}

const app = await testKit.app({ classes: [ReturnsController, HttpServerHost] });
const result: Record<string, unknown> = {};
for (const language of ['tr-TR', 'de', 'en']) {
  const answer = await app.inject({ method: 'POST', path: '/returns', headers: { 'accept-language': language } });
  result[language] = {
    message: (answer.body as { message: string }).message,
    'Content-Language': answer.headers['Content-Language'],
  };
}
out('the answers', result);
await app.stop();`,
      },
      {
        id: 'errors-localize',
        title: 'The text of an error for a mail, outside an answer',
        intro:
          'A job that mails a refused return reads the text itself; the second template uses a param the error does not have.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, formatErrorText, localizeError, MapErrorTextSource } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Return of {{bikes}} refused at {{dock}}' })
class ReturnRefusedError extends ConflictError {}

const texts = new MapErrorTextSource({
  tr: { 'velo.shop.ReturnRefusedError': '{{dock}} istasyonu {{bikes}} iadesini reddetti' },
  de: { ReturnRefusedError: 'Rückgabe von {{bikes}} an {{dock}} abgelehnt ({{reason}})' },
});
const error = new ReturnRefusedError({ bikes: ['b-17', 'b-18'], dock: 'Alsancak-3' });
out('the message (English)', error.message);
out('by the FQN, tr-TR falls back to tr', localizeError(error, 'tr-TR', texts));
out('by the class name, a place without a param stays', localizeError(error, 'de', texts));
out('no text in fr: the message', localizeError(error, 'fr', texts));
out('formatErrorText alone', formatErrorText('{{dock}}: {{slots}}', { dock: 'Konak-1', slots: { free: 2, total: 12 } }));`,
      },
    ],
    nest: 'An exception filter of your own translates the message, with nestjs-i18n or another library, for each kind of answer.',
  },
  {
    id: 'wrap',
    level: 'expert',
    label: 'An error of another library, without leaking it',
    summary:
      'An error a driver or a library throws is wrapped in the class of what it means (`ServiceUnavailableError.from(e, ...)`): its own fields move to `sensitive`, its stack becomes a "Caused by" part of the stack, and it never reaches the answer or a log line as it was. A value of your own that must not be logged goes into `$sensitive`. `BaseError.cast` keeps an error that already is one of ours as it is.',
    examples: [
      {
        id: 'errors-wrap',
        title: 'The payment provider is down',
        intro: 'The provider’s error carries the request it failed on, with the card token.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, NotFoundError, ServiceUnavailableError } from '@leyyo/core';

class ProviderError extends Error {
  constructor(readonly request: { cardToken: string; amount: number }) {
    super('connect ETIMEDOUT 52.18.0.7:443');
  }
}

let wrapped: ServiceUnavailableError | undefined;
try {
  throw new ProviderError({ cardToken: 'tok_4242_visa', amount: 27 });
} catch (e) {
  wrapped = ServiceUnavailableError.from(e, 'The payment provider did not answer', {
    provider: 'kestrel-pay',
    $sensitive: { merchantKey: 'mk_live_9' },
  });
}
out('params, sent and logged', wrapped?.params);
out('sensitive, never logged', wrapped?.sensitive);
out('in JSON', JSON.stringify(wrapped).includes('tok_4242') ? 'the card token leaked' : 'no card token');
const ours = new NotFoundError('No rental r-9');
out('cast keeps ours', BaseError.cast(ours) === ours);`,
      },
    ],
    nest: 'A caught error is rethrown as an `HttpException`, or passed on as it is; what it carries reaches the log through its message and its own fields.',
  },
  {
    id: 'developer',
    level: 'expert',
    label: 'Developer errors: where, why and the fix',
    summary:
      'A mistake in the code or its setup is a `DeveloperError`: the only kind with a code, a kebab-case key a developer searches for, and with a `hint` (why) and a `fix` (the line to write). It is meant for the developer, never for a caller: a call that meets one is answered with a plain 500 (`InternalError`), and the details go to the log; on a developer machine also into `.TODO.md`.',
    examples: [
      {
        id: 'errors-developer',
        title: 'A route that reads a config section nobody defined',
        intro: 'The same mistake seen by the caller and by the developer.',
        kind: 'run',
        logs: false,
        code: `import { config, DeveloperError, logger } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class PricingConfig {}

@Controller({ path: '/prices' })
@Public()
class PricesController {
  @Get()
  list(): void {
    config.get(PricingConfig);
  }
}

const app = await testKit.app({ classes: [PricesController, HttpServerHost] });
const lines = logger.$testCapture();
const answer = await app.inject({ method: 'GET', path: '/prices' });
const { time: _time, correlation: _correlation, ...body } = answer.body as Record<string, unknown>;
out('the caller gets', { status: answer.status, body });
const logged = lines.find((l) => l.error?.code !== undefined)?.error;
out('the log has', { code: logged?.code, message: logged?.message, fix: logged?.params?.['fix'] });
void DeveloperError;
await app.stop();`,
      },
    ],
    nest: 'An `Error` of your own is answered as 500 `Internal server error`; its message is in the log, with no fix unless you write one into it.',
  },
  {
    id: 'services',
    level: 'expert',
    label: 'An error that crosses services',
    summary:
      'When a service calls another, the answer’s error becomes the same class again on the caller’s side (`reviveError`, which the HTTP client and the broker run): a `BikeTakenError` of the rentals service is a `BikeTakenError` in the shop, with its params, and the services it passed through are kept. Only classes the process knows are revived as themselves; another with a client status (4xx) becomes the class of that status, keeping its name and params, so `instanceof PaymentRequiredError` still works; a 5xx of an unknown class stays a plain error, hidden from the caller. What comes from another service is not trusted: `$sensitive` and the reserved `$` params it sent are dropped, so the status and the group are those of the class revived here. The `services` of the answer (the last 100) stay with the revived error in `errorServices`, an `ErrorServices` (`errorServices.find(error)`, `undefined` for an error made here), so a service that passes the error on as it is adds its own name to them; an error thrown as another class starts the list again. `reviveError` takes a `PublicError` (what `toPublicJSON` gives and a broker reply, gRPC and GraphQL carry: an `ErrorItem`, one error without stack, causes or sensitive values, with its items) or the whole `ErrorResponse` of an answer.',
    examples: [
      {
        id: 'errors-services',
        title: 'The shop reads the rentals service’s error',
        intro: 'The JSON stands for the answer the HTTP client got.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, errorServices, PaymentRequiredError, reviveError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Seat {{seat}} of tour {{tourId}} is taken' })
class SeatTakenError extends ConflictError {}

const known = reviveError({
  name: 'velo.shop.SeatTakenError',
  message: 'Seat 4 of tour t-9 is taken',
  params: { seat: 4, tourId: 't-9', $status: 409 },
  time: 0,
  services: ['tours-service', 'rentals-service'],
});
out('a class the shop knows', {
  isSeatTaken: known instanceof SeatTakenError,
  params: known.params,
  services: errorServices.find(known),
});
const unknown = reviveError({
  name: 'velo.billing.CardExpiredError',
  message: 'The card expired',
  params: { $status: 402 },
});
out('a class it does not know', {
  name: unknown.name,
  isPaymentRequired: unknown instanceof PaymentRequiredError,
  status: unknown.params['$status'],
});`,
      },
    ],
    nest: 'An HTTP client gets a status and a body; turning them back into an exception class is code of your own.',
  },
  {
    id: 'multiple',
    level: 'expert',
    label: 'Several errors as one',
    summary:
      'Work that goes on after a failure (an import of many rows, a batch of messages) collects its errors and answers them together: `MultipleError.of(items)`. Its status comes from its items: their common status when they share one, else 500 when any is a 5xx, else 400. The answer lists every item, one level deep (a nested `MultipleError` gives its own items), each with its name, message and params, so a client shows every refused row at once; the answer itself is named `leyyo.core.MultipleError`; the log line keeps each item with its stack. A `ValidationError` is one too, one item per refused field.',
    examples: [
      {
        id: 'errors-multiple',
        title: 'An import of bikes, row by row',
        intro:
          'Three imports: the same failure twice, two kinds of client failure, and one that hit the database.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, MultipleError, NotFoundError, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Frame {{frame}} is in use' })
class FrameTakenError extends ConflictError {}

const summary = (error: MultipleError) => {
  const { name, params, items } = error.toPublicJSON();
  return { name, status: params['$status'], items: items?.map((i) => \`\${i.name}: \${i.message}\`) };
};
out('two rows, one kind', summary(MultipleError.of([new FrameTakenError({ frame: 'TRK-1' }), new FrameTakenError({ frame: 'TRK-2' })])));
out(
  'a conflict and a missing model',
  summary(MultipleError.of([new FrameTakenError({ frame: 'TRK-3' }), MultipleError.of([new NotFoundError({ entity: 'model', id: 'm-9' })])])),
);
out('one row hit the database', summary(MultipleError.of([new FrameTakenError({ frame: 'TRK-4' }), new ServiceUnavailableError('The database did not answer')])));`,
      },
    ],
    nest: 'Nothing built in: a list of errors is a body you design, with the status chosen by hand.',
  },
  {
    id: 'groups',
    level: 'guru',
    label: 'Error groups',
    summary:
      'Every error belongs to a group, for those who watch errors rather than handle them: `developer` (a mistake in the code), `validation` (input that does not fit), `security` (authentication and authorization), `connection` (a remote service, a database, a broker), or a group an application adds with `defineErrorGroup`. A class takes its group with `@ErrorDef({ group })` and its subclasses inherit it; one error may say another with `$group`. The group is in every log line of the error (`ctx.errorGroup`, and `event.category` in ECS: `authentication`, `network`, `configuration`), so an alert or a dashboard follows a group, not a list of classes that grows. `BUILTIN_ERROR_GROUPS` lists the four built-in ones; `isErrorGroup(name)` says whether a name is one of them or was added, which a package checks before it takes a group from its config. A group is known before a class names it: `@ErrorDef({ group })` with a name nobody defined stops at the class (`leyyo.core.error.unknown-group`), so a typo never makes a group of its own, and `defineErrorGroup` takes kebab-case names only (`leyyo.core.error.invalid-group`). `InvalidValueError` is the ready class of the `validation` group for a value that does not fit (a wrong type, an unknown option) inside the code: it has no status, so it is answered as the hidden 500; input of a caller is refused with a `ValidationError` (422) instead.',
    examples: [
      {
        id: 'errors-groups',
        title: 'Billing errors, as a group of their own',
        intro: 'The group of the class, of a subclass, and of one error that says another.',
        kind: 'run',
        logs: false,
        code: `import { BUILTIN_ERROR_GROUPS, ConflictError, defineErrorGroup, defineNamespace, ErrorDef, InvalidValueError, isErrorGroup, ServiceUnavailableError, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

out('built in', BUILTIN_ERROR_GROUPS);
out('billing before', isErrorGroup('billing'));
defineErrorGroup('billing');
out('billing after', isErrorGroup('billing'));

@ErrorDef(FQN, { message: 'Invoice {{no}} is locked', group: 'billing' })
class InvoiceLockedError extends ConflictError {}
@ErrorDef(FQN, { message: 'Credit note {{no}} is locked' })
class CreditNoteLockedError extends InvoiceLockedError {}

out('groups', {
  InvoiceLockedError: new InvoiceLockedError({ no: 'INV-7' }).group,
  'CreditNoteLockedError (inherited)': new CreditNoteLockedError({ no: 'CN-2' }).group,
  'the bank did not answer': new ServiceUnavailableError('The bank did not answer', { $group: 'billing' }).group,
  'a plain 503': new ServiceUnavailableError('The cache did not answer').group,
});
out('in the JSON of a log line', new InvoiceLockedError({ no: 'INV-7' }).toJSON().group);

const invalid = new InvalidValueError({ field: 'tariff', value: 'hourly+' });
const answer = toErrorResult(invalid);
out('InvalidValueError', { message: invalid.message, group: invalid.group, answered: answer.ok ? undefined : { status: answer.status, name: answer.body.name } });`,
      },
    ],
    nest: 'No groups: a filter or an alert lists the exception classes it cares about.',
  },
  {
    id: 'everywhere',
    principles: ['single-source'],
    level: 'beginner',
    label: 'One error, the same on every transport',
    summary:
      'An error leaves a service in one shape, whatever carried the call. `toErrorResult` of `@leyyo/core` makes the answer of every transport: the status (`$status` when it is 400 to 599, else 500) and the body `ErrorResponse`, `{ name, message, params, items?, time, correlation?, services? }`, the name being the FQN of the class, the message in the caller’s language, the params masked as a log line masks them. HTTP sends that body (and the name as its status text), with the headers the error asked for (`errorHeaders.set(error, { ... })`, read with `errorHeaders.of`, an `ErrorHeaders`, its causes’ merged in; never in the params, so never shown or logged: the `WWW-Authenticate` of a 401); server-sent events send it in an `event: error` frame; a WebSocket answers it as `{ error }` in the reserved `error` message; GraphQL puts `name`, `status`, `params`, `items` and `correlation` into the `extensions` of its error; gRPC maps the status to its code (409 → `ALREADY_EXISTS`, 404 → `NOT_FOUND`) and carries the name and params in a `google.rpc.ErrorInfo` with the domain `leyyo`, plus a `LocalizedMessage`. A client of any of them tells errors apart the same way: by name, never by a code or a message. What differs is what a transport can carry: gRPC keeps no `time` and no `services`, and a dead letter of a broker, a failed job of a queue and the error of a saga keep the name only (the FQN of the class, never the message or the params).',
    examples: [
      {
        id: 'errors-everywhere',
        title: 'A taken bike, over HTTP, GraphQL and gRPC',
        intro:
          'One error class; the body `toErrorResult` makes, then what each transport answers with it. Times and correlation ids are left out.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, toErrorResult } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { graphqlErrors } from '@leyyo/graphql';
import { grpcStatus } from '@leyyo/grpc';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken' })
class BikeTakenError extends ConflictError {}

@Controller({ path: '/bikes' })
@Public()
class BikeController {
  @Post('/b-17/rent') rent() {
    throw new BikeTakenError({ bikeId: 'b-17' });
  }
}

const app = await testKit.app({ classes: [BikeController, HttpServerHost] });
const error = new BikeTakenError({ bikeId: 'b-17' });
const result = toErrorResult(error);
if (!result.ok) {
  const { time, ...body } = result.body;
  out('the body every transport takes (toErrorResult)', { status: result.status, body });
}

const http = await app.inject({ method: 'POST', path: '/bikes/b-17/rent' });
const { time, correlation, ...httpBody } = http.body as Record<string, unknown>;
out('HTTP', { status: http.status, statusText: http.statusText, body: httpBody });

const gql = graphqlErrors.from(error);
out('GraphQL error', { message: gql.message, extensions: gql.extensions });

if (!result.ok) {
  const failure = grpcStatus.failureOf(result.body, result.status, 'en');
  out('gRPC failure', { code: failure.code, codeName: grpcStatus.nameOf(failure.code), message: failure.message, details: failure.details.map((d) => d.type) });
  out('read back by a gRPC client', grpcStatus.errorOf(failure));
}
await app.stop();`,
      },
    ],
    nest: 'Each transport has its own exception layer: `HttpException` and filters for HTTP, `WsException` for gateways, `RpcException` for microservices, and GraphQL formats errors its own way; the same error answers in three shapes unless you write the mapping.',
  },
  {
    id: 'changing-answer',
    level: 'expert',
    label: 'Changing the answer, and what cannot be changed',
    summary:
      'The standard answer needs no code. An HTTP application that must answer otherwise (a client that wants RFC 9457, a status of its own for one error) adds error filters: `httpErrorFilters.add(filter)` for the whole application, also for the errors outside a route (a route not found, a body too large), and `@ErrorFilter(...)` on a controller or a route, asked first. A filter gets the error itself, the standard answer and its body, and answers another one or `undefined` to leave it to the next; `problemJsonFilter` is the ready RFC 9457 one. The error answer page of the HTTP server shows them running. WebSocket, GraphQL and gRPC have no filter: they always answer the standard body, so every client of those transports reads the same fields.',
    examples: [],
    nest: '`@Catch` exception filters, global or per controller, for HTTP; each transport has its own.',
  },
  {
    id: 'hidden',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'What a caller never sees',
    summary:
      'An error without a status, a developer error and every 5xx answer `InternalError` with the message `Internal error` and no params: a database error, a timeout of a driver or a mistake in the code never tells a caller how the service is built. The details go to the log, with the correlation id the caller got, so support finds them from the answer. A 5xx whose message is meant for the caller (a maintenance window, a dependency that is down by plan) says so with `@ErrorDef({ isShown: true })`. Sensitive values never leave either way: the fields of a wrapped error and `$sensitive` live in `sensitive`, which no answer and no log line writes.',
    examples: [
      {
        id: 'errors-hidden',
        title: 'Two 503s: one hidden, one shown',
        intro: 'The answers a caller gets; the token given as `$sensitive` is in neither.',
        kind: 'run',
        code: `import { defineNamespace, ErrorDef, ServiceUnavailableError, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.payments');

@ErrorDef(FQN, { message: 'The bank {{bank}} did not answer' })
class BankDownError extends ServiceUnavailableError {}
@ErrorDef(FQN, { message: 'Payments are paused until {{until}}', isShown: true })
class PaymentsPausedError extends ServiceUnavailableError {}

for (const error of [new BankDownError({ bank: 'ziraat', $sensitive: { token: 'tk_live_91' } }), new PaymentsPausedError({ until: '03:00' })]) {
  const result = toErrorResult(error);
  if (!result.ok) {
    const { time, ...body } = result.body;
    out(\`answer of \${error.name}\`, { status: result.status, body });
  }
}`,
      },
      {
        id: 'errors-masked-params',
        title: 'Personal data in the params of a shown error',
        intro:
          'The params of an answer pass the masking of a log line: a token is masked by its key at once; an e-mail and a phone number once the application names their keys (`LOG_PII_KEYS`, `logger.addPiiKeys`), or the field is `@Pii`.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, logger, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.accounts');

@ErrorDef(FQN, { message: 'The address is taken' })
class EmailTakenError extends ConflictError {}

const paramsOf = () => {
  const result = toErrorResult(new EmailTakenError({ email: 'ayse.kaya@example.com', phone: '+90 532 111 22 33', token: 'tk_live_91', plan: 'weekly' }));
  return result.ok ? undefined : result.body.params;
};
out('params of the answer', paramsOf());
logger.addPiiKeys(['email', 'phone']); // or LOG_PII_KEYS=email,phone
out('after the application names its keys', paramsOf());`,
      },
    ],
    nest: 'Exceptions that are not `HttpException` answer 500 `Internal server error`; an `HttpException` answers what it carries, so leaking is a matter of discipline.',
  },
  {
    id: 'logged',
    principles: ['separation-of-concerns'],
    level: 'expert',
    label: 'How an error is logged',
    summary:
      'An error is written once, where it is handled, in one shape: its name, the key of a developer error, `where`, its group, its message and its params without the `$` ones, the stack shortened, its causes and its items; `sensitive` never. An error logged a second time (by a caller that catches and logs again) is written short, with `alreadyLogged` saying who logged it and how often, so one failure is one full line. The first line marks the error under the symbol `ERROR_LOGGED`: a hidden property (no key of the JSON, never sent) holding the logger of that line, its time and the number of lines so far, which code that catches and passes errors on reads to tell whether one was logged already (a frozen error keeps its mark beside it, so the property is missing there while the log still writes it short). The mark is an `ErrorLoggedMark`; the error part of a line is a `LoggedError`, each of its causes a `LoggedCause`, and `handleUncaught` takes `UncaughtOptions`. The handlers of every transport log only what the service did wrong, the 5xx; a 4xx is the caller’s, answered and counted, not an error line. Params pass the same masking as any value (`@Pii`, `@Secret`, personal-looking keys and values), the text format adds the `where`, `why` and `fix` of a developer error, and `@leyyo/log-ecs` writes `error.type`, `error.message`, `error.stack_trace` and maps the group to `event.category`. An error nothing caught is written as a fatal line, the log flushed, and the process ends (`handleUncaught`). A trace gets the error too: `@leyyo/app-otel` records it on the span of the call and marks the span as failed only for a 5xx, the same line between the caller’s mistakes and the service’s that the logs draw.',
    examples: [
      {
        id: 'errors-logged',
        title: 'Logged, then logged again by a caller',
        intro: 'The same error twice: the full line, then the short one.',
        kind: 'run',
        code: `import { ConflictError, defineNamespace, ERROR_LOGGED, ErrorDef, logger } from '@leyyo/core';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Rental {{rentalId}} is {{hours}} hours overdue' })
class RentalOverdueError extends ConflictError {}

const log = logger.named('velo.rentals.Returns');
const error = new RentalOverdueError({ rentalId: 'r-41', hours: 30 });
log.error('the return was refused', error);
logger.named('velo.rentals.Api').error('the call failed', error); // a caller that logs it again
const mark = (error as unknown as Record<symbol, { logger?: string; count: number } | undefined>)[ERROR_LOGGED];
out('ERROR_LOGGED', { logger: mark?.logger, count: mark?.count, isEnumerable: Object.getOwnPropertyDescriptor(error, ERROR_LOGGED)?.enumerable });`,
      },
      {
        id: 'errors-uncaught',
        title: 'An error nothing caught',
        intro:
          'Once, in the entry point; the options are the exit code, how long the writer may flush, and the exit itself.',
        kind: 'code',
        source: 'src/main.ts of a service',
        code: `import { handleUncaught, lifecycle } from '@leyyo/core';

handleUncaught({ exitCode: 1, flushTimeoutMs: 2000 }); // a second call does nothing
await lifecycle.start();`,
        result: `// An uncaught exception or an unhandled rejection:
// 1. a fatal line, 'uncaught exception' or 'unhandled rejection', with the error
// 2. the log writer flushed, two seconds at most
// 3. process.exit(1): Kubernetes starts the pod again`,
      },
    ],
    nest: 'The default logger writes the stack of every exception it is given, as often as it is given; the shape depends on who logs.',
  },
  {
    id: 'watching',
    level: 'guru',
    label: 'Hearing every error as it is created',
    summary:
      'Some tools want every error, not only the ones that reach an answer: a debugger, a counter of a class, the error watch of the central application. `setErrorWatcher(fn)` of `@leyyo/core` hears every error created with `new`, `from`, `cast` or `MultipleError.of` (not those revived from another service, which their own service heard), inside the constructor, so it sees errors that are caught and handled too; a watcher that throws is warned about once and never replaces the error being made. `errorHub` of `@leyyo/app-hub` is the platform’s watcher: the central application turns on a watch by name (`velo.rentals.BikeTakenError`, `velo.rentals.*` or `*`, over `errors.watch-changed`), and every pod sends each matching error on `errors.raised` with its service, pod, correlation id and time, several of one kind folded into one with a count. It is off unless `HUB_ERRORS_CAN_WATCH` is on, signed with `HUB_ERRORS_SIGNING_KEY`, and limited by `HUB_ERRORS_MAX_WATCHED` (1000), `_WINDOW_MS` (10 000) and `_MAX_PER_SECOND` (20).',
    examples: [
      {
        id: 'errors-watching',
        title: 'A watcher that counts errors by name',
        intro: 'It hears an error that is caught and handled, and one wrapped from a library.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, ServiceUnavailableError, setErrorWatcher } from '@leyyo/core';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Dock {{dock}} is full' })
class DockFullError extends ConflictError {}

const heard = new Map<string, number>();
setErrorWatcher((error) => void heard.set(error.name, (heard.get(error.name) ?? 0) + 1));

try {
  throw new DockFullError({ dock: 'd-3' });
} catch {
  // handled: the caller tries the next dock
}
new DockFullError({ dock: 'd-4' });
ServiceUnavailableError.from(new Error('connect ECONNREFUSED 10.0.0.7:6379'), 'The cache did not answer');
setErrorWatcher(undefined);
out('heard', Object.fromEntries(heard));`,
      },
    ],
    nest: 'No counterpart: an exception filter sees only what reaches it, and only on the transport it is bound to.',
  },
  {
    id: 'classes',
    level: 'expert',
    label: 'A class for every status, and the pool of classes',
    summary:
      '`@leyyo/core` has a class for every 4xx and 5xx status, from `BadRequestError` to `NetworkAuthenticationRequiredError`, each with its FQN and its group (`UnauthorizedError` and `ForbiddenError` are `security`, `ServiceUnavailableError` and `GatewayTimeoutError` are `connection`); `HttpError` itself has no status and answers 500. An application error extends the class of its status and never sets `status` itself. `httpErrorRegistry.find(status)` (the one instance of `HttpErrorRegistry`) gives the class of a status (a client mapping an answer), `undefined` for a status without one (418, a 2xx), so a client writes `httpErrorRegistry.find(status) ?? HttpError`; `HTTP_ERROR_CLASSES` is the read-only map behind it, every status with its class, for a tool that lists or documents them all; and `errorPool` (an `ErrorPool`) holds every class `@ErrorDef` registered (its options are `ErrorDefOptions`), by FQN, by class name and by status: it is how an error answered by another service becomes its own class again, or, when the class is not known here, the class of its status. The base classes have FQNs too, `leyyo.core.BaseError`, `leyyo.core.MultipleError`, `leyyo.core.DeveloperError`, `leyyo.core.LateSetupError` and `leyyo.core.InvalidValueError` (given after the registry loads, since the file that defines them cannot use `@ErrorDef`), so answers, log lines, spans and saga runs show them under these names; the bare names an older service still sends (`MultipleError`) are found by class name and revive as before. `error.name` in the code stays the class name. `ERRORS_SERVICES_MAX` (20) keeps the last services an error went through (`1` only this one, `0` none), and `checkRevivable(error)` is the test helper that tells whether a class survives the trip: no own fields outside `params`, the same class and public JSON after a revive.',
    examples: [
      {
        id: 'errors-classes',
        title: 'The class of a status, and a class revived',
        intro:
          'A status a client got, and an error whose class this service knows and one it does not.',
        kind: 'run',
        logs: false,
        code: `import { checkRevivable, ConflictError, defineNamespace, ErrorDef, HTTP_ERROR_CLASSES, httpErrorRegistry, reviveError } from '@leyyo/core';

const FQN = defineNamespace('velo.rentals');

out('statuses', Object.fromEntries([404, 409, 418, 422, 429, 503].map((s) => [s, httpErrorRegistry.find(s)?.name ?? 'none'])));
out('HTTP_ERROR_CLASSES', { classes: HTTP_ERROR_CLASSES.size, '4xx': [...HTTP_ERROR_CLASSES.keys()].filter((s) => s < 500).length, '5xx': [...HTTP_ERROR_CLASSES.keys()].filter((s) => s >= 500).join(' ') });

@ErrorDef(FQN, { message: 'Bike {{bikeId}} has no helmet' })
class HelmetMissingError extends ConflictError {}
out('checkRevivable', checkRevivable(new HelmetMissingError({ bikeId: 'b-17' })));

const known = reviveError({ name: 'velo.rentals.HelmetMissingError', message: 'Bike b-17 has no helmet', params: { bikeId: 'b-17', $status: 409 } });
const unknown = reviveError({ name: 'velo.billing.CardExpiredError', message: 'The card expired', params: { $status: 409 } });
out('revived', {
  known: { class: known.constructor.name, isHelmetMissing: known instanceof HelmetMissingError, params: known.params },
  unknown: { class: unknown.constructor.name, name: unknown.name, isConflict: unknown instanceof ConflictError },
});`,
      },
    ],
    nest: '`HttpException` subclasses for common statuses (`NotFoundException`, `ConflictException`, ...); none carry an FQN, and a client never gets the class back.',
  },
  {
    id: 'inside',
    level: 'guru',
    label: 'Params, causes, and why errors have no field initializers',
    summary:
      'Params merge in a fixed order: the ones given, then the class’s `defParams`, then those of a wrapped error, nested `params` flattened, a conflict kept as both values, `$` keys reserved for the platform. `X.from(e)` wraps a value in the class `X`, moving the fields of the wrapped error to `sensitive` and keeping the nearest inner error’s `$status`; given an error that is an `X` already, it gives it back as it is, the new message and params left aside. `BaseError.cast(e)` keeps any BaseError as it is. Causes are kept in a chain (the nearest ten and the root, at most a hundred looked at), written as “Caused by” parts of the lazy stack. Errors are often made without running their constructor (`from`, `cast`, a revive), so a class of an error holds no field initializers: what it carries is in `params`, read through getters, which is what makes it survive the trip to another service; params are `ErrorParams`, a record whose `$` keys are the platform’s, and `toJSON` gives the `SerializedError` of a log (a `SerializedMultipleError` with its items), stack included, never for a caller. That path is `createError(ErrorClass, message, params)`, for a package that builds errors from data (a codec, a revive of its own): it makes a real error of the class without calling its constructor, with the class’s message when `message` is `undefined`, its params merged and placed into the message, and the stack starting at the caller; unlike `new`, the error watcher does not hear it. `networkErrors.isNetwork(e)` and `codeOf(e)` (a `NetworkErrors`, the one table of network codes of leyyo) tell a network failure (`ECONNREFUSED`, `ETIMEDOUT`, the codes of undici) in what a library threw, following its `cause` and the `errors` of an `AggregateError` five levels deep, so a driver wraps it in its own 503: `networkErrors.isNetwork(e) ? SqlUnavailableError.from(e) : e`.',
    examples: [
      {
        id: 'errors-inside',
        title: 'A driver failure, checked, wrapped, and wrapped again',
        intro:
          'An error built by `createError` (the `out` in its constructor never runs), then the network check on what the driver threw, the fields moved to `sensitive`, and `from` on an error that is of the class already.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, createError, defineNamespace, ErrorDef, networkErrors, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.fleet');

@ErrorDef(FQN, { message: 'The fleet service of {{region}} did not answer' })
class FleetDownError extends ServiceUnavailableError {
  constructor(region: string) {
    super({ region });
    out('the constructor ran for', region);
  }
}
const built = createError(FleetDownError, undefined, { region: 'aegean' });
out('createError: no constructor', { isFleetDown: built instanceof FleetDownError, message: built.message, params: built.params });

// What a driver throws: Node's error of a refused socket, or fetch failing with it as its cause.
const socket = Object.assign(new Error('connect ECONNREFUSED 10.0.0.7:7120'), { code: 'ECONNREFUSED', address: '10.0.0.7' });
const fetchFailed = new TypeError('fetch failed', { cause: socket });
out('network failures', { socket: networkErrors.isNetwork(socket), fetchFailed: networkErrors.codeOf(fetchFailed), plain: networkErrors.isNetwork(new Error('no rows')) });

const down = networkErrors.isNetwork(socket) ? FleetDownError.from(socket, undefined, { service: 'fleet', region: 'aegean' }) : socket;
out('wrapped', { class: down.constructor.name, params: (down as FleetDownError).params, sensitiveKeys: Object.keys((down as FleetDownError).sensitive) });
out('the stack names the causes', (down as FleetDownError).stack?.split('\\n').filter((l) => l.startsWith('Caused by')));
const again = BaseError.from(down, 'Starting the rental failed', { rentalId: 'r-41' });
out('from on an error of the class already gives it back', { same: again === down, params: (again as FleetDownError).params });`,
      },
    ],
    nest: 'An exception is a class like any other: fields, initializers, a `cause` if you pass one; nothing carries it across a service.',
  },
];
