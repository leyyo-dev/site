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
          'The handler throws; the transport answers. `FQN` is defined in the script here; in a package it comes from `src/namespace.ts`. The body also carries the time and the correlation id of the call, and `services`, the services it passed through (`rentals` here).',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, type ErrorResponse } from '@leyyo/core';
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
const body = answer.body as ErrorResponse;
out('status', answer.status);
out('name', body.name);
out('message', body.message);
out('params', body.params);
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
        intro:
          '`MapErrorTextSource` stands for the files. `de` has no text of this error, so a German caller gets the English one, and `Content-Language` says `en`.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, type ErrorResponse, errorTexts, MapErrorTextSource } from '@leyyo/core';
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
const returnBike = (language: string) =>
  app.inject({ method: 'POST', path: '/returns', headers: { 'accept-language': language } });

const turkish = await returnBike('tr-TR');
out('tr-TR', (turkish.body as ErrorResponse).message);
out('tr-TR language', turkish.headers['Content-Language']);

const german = await returnBike('de');
out('de', (german.body as ErrorResponse).message);
out('de language', german.headers['Content-Language']);
await app.stop();`,
      },
      {
        id: 'errors-localize',
        title: 'The text of an error for a mail, outside an answer',
        intro:
          'A job that mails a refused return reads the text itself. The Turkish text is found by the FQN for `tr-TR`; the German one by the class name, and it names a `reason` the error does not have; French has no text.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, localizeError, MapErrorTextSource } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Return of {{bikes}} refused at {{dock}}' })
class ReturnRefusedError extends ConflictError {}

const texts = new MapErrorTextSource({
  tr: { 'velo.shop.ReturnRefusedError': '{{dock}} istasyonu {{bikes}} iadesini reddetti' },
  de: { ReturnRefusedError: 'Rückgabe von {{bikes}} an {{dock}} abgelehnt ({{reason}})' },
});
const error = new ReturnRefusedError({ bikes: ['b-17', 'b-18'], dock: 'Alsancak-3' });
out('English', error.message);
out('Turkish', localizeError(error, 'tr-TR', texts));
out('German', localizeError(error, 'de', texts));
out('French', localizeError(error, 'fr', texts));`,
      },
      {
        id: 'errors-format',
        title: 'A template filled by hand',
        intro: 'The filling alone, with an object param written as JSON.',
        kind: 'run',
        logs: false,
        code: `import { formatErrorText } from '@leyyo/core';

const slots = { free: 2, total: 12 };
const line = formatErrorText('{{dock}}: {{slots}}', { dock: 'Konak-1', slots });
out('line', line);`,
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
        intro:
          'The provider’s client fails with an error that carries the request, card token included (a stand-in throws it here). `params` is what an answer and a log line may carry; `sensitive` is never written, and the JSON of the error holds no card token.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';

// hide-start
class ProviderError extends Error {
  constructor(readonly request: { cardToken: string; amount: number }) {
    super('connect ETIMEDOUT 52.18.0.7:443');
  }
}
const kestrelPay = {
  charge(request: { cardToken: string; amount: number }): Promise<void> {
    return Promise.reject(new ProviderError(request));
  },
};
// hide-end
try {
  await kestrelPay.charge({ cardToken: 'tok_4242_visa', amount: 27 });
} catch (e) {
  const error = ServiceUnavailableError.from(e, 'The payment provider did not answer', {
    provider: 'kestrel-pay',
    $sensitive: { merchantKey: 'mk_live_9' },
  });
  out('params', error.params);
  out('sensitive', error.sensitive);
}`,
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
        intro:
          'The caller gets a plain 500; the log line below has the key, the message, the hint and the fix (and `where`, the file and line of the call, left out here).',
        kind: 'run',
        code: `import { config, type ErrorResponse, logger } from '@leyyo/core';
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
const lines = logger.$testCapture(); // hide
const answer = await app.inject({ method: 'GET', path: '/prices' });
const body = answer.body as ErrorResponse;
out('status', answer.status);
out('name', body.name);
out('message', body.message);
const line = lines.find((l) => l.level === 'error'); // hide
out('log line (error)', { ...line, error: { ...line?.error, where: undefined } }); // hide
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
      'When a service calls another, the answer’s error becomes the same class again on the caller’s side (`reviveError`, which the HTTP client and the broker run): a `BikeTakenError` of the rentals service is a `BikeTakenError` in the shop, with its params, and the services it passed through are kept. Only classes the process knows are revived as themselves; another with a client status (4xx) becomes the class of that status, keeping its name and params, so `instanceof PaymentRequiredError` still works; a 5xx of an unknown class stays a plain error, hidden from the caller. What comes from another service is not trusted: `$sensitive` and any reserved `$` param are dropped (since core 2.0.104 a service sends none: the status travels as the HTTP status, the gRPC code, and `status` at the top of the answer), so the status and the group are those of the class revived here. For a class it does not know, the client status comes from `reviveError(json, status)`, the status the transport received, else `status` of the answer, else a `$status` in the params of a peer on an older core. The `services` of the answer (the last 100) stay with the revived error in `errorServices`, an `ErrorServices` (`errorServices.find(error)`, `undefined` for an error made here), so a service that passes the error on as it is adds its own name to them; an error thrown as another class starts the list again. `reviveError` takes a `PublicError` (what `toPublicJSON` gives and a broker reply, gRPC and GraphQL carry: an `ErrorItem`, one error without stack, causes or sensitive values, with its items) or the whole `ErrorResponse` of an answer.',
    examples: [
      {
        id: 'errors-services',
        title: 'The shop reads the rentals service’s error',
        intro: 'The JSON stands for the answer the HTTP client got.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, errorServices, reviveError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Seat {{seat}} of tour {{tourId}} is taken' })
class SeatTakenError extends ConflictError {}

const error = reviveError({
  name: 'velo.shop.SeatTakenError',
  message: 'Seat 4 of tour t-9 is taken',
  params: { seat: 4, tourId: 't-9' },
  status: 409,
  time: 0,
  services: ['tours-service', 'rentals-service'],
});
if (error instanceof SeatTakenError) {
  out('params', error.params);
  out('services', errorServices.find(error));
}`,
      },
      {
        id: 'errors-services-unknown',
        title: 'An error class the shop does not know',
        intro:
          'The billing service answers a 402 of its own class; the shop gets a `PaymentRequiredError` that keeps the name and the params.',
        kind: 'run',
        logs: false,
        code: `import { PaymentRequiredError, reviveError } from '@leyyo/core';

const error = reviveError({
  name: 'velo.billing.CardExpiredError',
  message: 'The card expired',
  params: {},
  status: 402,
  time: 0,
});
if (error instanceof PaymentRequiredError) {
  out('name', error.name);
  out('message', error.message);
}`,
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
          'Two rows are refused for different client reasons, so the answer is a 400 with both. Two refusals of one kind would answer 409; a row that hit the database, 500.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, ConflictError, defineNamespace, ErrorDef, MultipleError, NotFoundError, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Frame {{frame}} is in use' })
class FrameTakenError extends ConflictError {}

// Collected while the rows were imported; the import went on after each.
const refused: BaseError[] = [
  new FrameTakenError({ frame: 'TRK-3' }),
  new NotFoundError({ entity: 'model', id: 'm-9' }),
];

const result = toErrorResult(MultipleError.of(refused));
if (!result.ok) {
  out('status', result.status);
  out('name', result.body.name);
  out('items', result.body.items);
}`,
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
        intro:
          'The group is defined once at startup; a subclass inherits it, and one error of another class may say it with `$group`. A plain 503 stays in `connection`.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineErrorGroup, defineNamespace, ErrorDef, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

defineErrorGroup('billing');

@ErrorDef(FQN, { message: 'Invoice {{no}} is locked', group: 'billing' })
class InvoiceLockedError extends ConflictError {}
@ErrorDef(FQN, { message: 'Credit note {{no}} is locked' })
class CreditNoteLockedError extends InvoiceLockedError {}

const creditNote = new CreditNoteLockedError({ no: 'CN-2' });
out('credit note', creditNote.group);

const bankDown = new ServiceUnavailableError('The bank did not answer', { $group: 'billing' });
out('bank down', bankDown.group);

const cacheDown = new ServiceUnavailableError('The cache did not answer');
out('cache down', cacheDown.group);`,
      },
      {
        id: 'errors-groups-config',
        title: 'A group named in a config',
        intro:
          'A package that takes a group from its config checks the name first; `fleet` was never defined.',
        kind: 'run',
        logs: false,
        code: `import { BUILTIN_ERROR_GROUPS, isErrorGroup } from '@leyyo/core';

const alertGroup = 'fleet'; // read from the config
out('known', isErrorGroup(alertGroup));
out('built in', BUILTIN_ERROR_GROUPS);`,
      },
      {
        id: 'errors-groups-invalid',
        title: 'A value that does not fit, inside the code',
        intro:
          'An `InvalidValueError` has no status, so a caller who meets it gets the hidden 500.',
        kind: 'run',
        logs: false,
        code: `import { InvalidValueError, toErrorResult } from '@leyyo/core';

const error = new InvalidValueError({ field: 'tariff', value: 'hourly+' });
out('message', error.message);
out('group', error.group);

const result = toErrorResult(error);
if (!result.ok) {
  out('status', result.status);
  out('name', result.body.name);
}`,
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
      'An error leaves a service in one shape, whatever carried the call. `toErrorResult` of `@leyyo/core` makes the answer of every transport: the status (the error’s `$status` when it is 400 to 599, else 500) and the body `ErrorResponse`, `{ name, message, params, items?, status, time, correlation?, services? }`, the name being the FQN of the class, the message in the caller’s language, the params masked as a log line masks them and without the error’s own `$` params (`$status`, `$group`: they tell the server what to answer and stay with it, on every transport), the status at the top of the body instead, so a transport without a status of its own still carries it. An error class of your own without an FQN goes out under its bare class name, with the developer warning `leyyo.core.fqn.missing` once per class (`@ErrorDef(FQN, ...)` names it). HTTP sends that body (and the name as its status text), with the headers the error asked for (`errorHeaders.set(error, { ... })`, read with `errorHeaders.of`, an `ErrorHeaders`, its causes’ merged in; never in the params, so never shown or logged: the `WWW-Authenticate` of a 401); server-sent events send it in an `event: error` frame; a WebSocket answers it as `{ error }` in the reserved `error` message; GraphQL puts `name`, `status`, `params`, `items` and `correlation` into the `extensions` of its error; gRPC maps the status to its code (409 → `ALREADY_EXISTS`, 404 → `NOT_FOUND`) and carries the name and params in a `google.rpc.ErrorInfo` with the domain `leyyo`, plus a `LocalizedMessage`. A client of any of them tells errors apart the same way: by name, never by a code or a message. What differs is what a transport can carry: gRPC keeps no `time` and no `services`, and a dead letter of a broker, a failed job of a queue and the error of a saga keep the name only (the FQN of the class, never the message or the params).',
    examples: [
      {
        id: 'errors-everywhere',
        title: 'A taken bike over HTTP',
        intro:
          'The route throws; the answer has the status of the class, its FQN as the status text, and the body `toErrorResult` made (with the time, the correlation id and the services too).',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, type ErrorResponse } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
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
const answer = await app.inject({ method: 'POST', path: '/bikes/b-17/rent' });
const body = answer.body as ErrorResponse;
out('status', answer.status);
out('statusText', answer.statusText);
out('name', body.name);
out('params', body.params);
out('body.status', body.status);
await app.stop();`,
      },
      {
        id: 'errors-everywhere-graphql',
        title: 'A full tour in a GraphQL answer',
        intro: 'What a resolver that throws an error answers: the fields go into `extensions`.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef } from '@leyyo/core';
import { graphqlErrors } from '@leyyo/graphql';

const FQN = defineNamespace('velo.tours');

@ErrorDef(FQN, { message: 'Tour {{tourId}} is full' })
class TourFullError extends ConflictError {}

const error = graphqlErrors.from(new TourFullError({ tourId: 't-9' }));
out('message', error.message);
out('extensions', error.extensions);`,
      },
      {
        id: 'errors-everywhere-grpc',
        title: 'A taken dock slot over gRPC',
        intro:
          'The status of the answer, as the gRPC server sends it (`ALREADY_EXISTS` for a 409, with a `google.rpc.ErrorInfo` and a `google.rpc.LocalizedMessage` in its details), and the error a gRPC client reads back.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, toErrorResult } from '@leyyo/core';
import { grpcStatus } from '@leyyo/grpc';

const FQN = defineNamespace('velo.stations');

@ErrorDef(FQN, { message: 'Slot {{slot}} of {{dock}} is taken' })
class SlotTakenError extends ConflictError {}

const result = toErrorResult(new SlotTakenError({ dock: 'Konak-1', slot: 4 }));
if (!result.ok) {
  const failure = grpcStatus.failureOf(result.body, result.status, 'en');
  out('code', grpcStatus.nameOf(failure.code));
  out('message', failure.message);
  out('read back', grpcStatus.errorOf(failure));
}`,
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
        intro:
          'Both are 503s. The bank being down is hidden, and the token given as `$sensitive` is not in the answer; the pause is shown with its params.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, ErrorDef, ServiceUnavailableError, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.payments');

@ErrorDef(FQN, { message: 'The bank {{bank}} did not answer' })
class BankDownError extends ServiceUnavailableError {}
@ErrorDef(FQN, { message: 'Payments are paused until {{until}}', isShown: true })
class PaymentsPausedError extends ServiceUnavailableError {}

const bankDown = toErrorResult(new BankDownError({ bank: 'ziraat', $sensitive: { token: 'tk_live_91' } }));
if (!bankDown.ok) {
  out('bank down', bankDown.body.message);
  out('bank down params', bankDown.body.params);
}

const paused = toErrorResult(new PaymentsPausedError({ until: '03:00' }));
if (!paused.ok) {
  out('paused', paused.body.message);
  out('paused params', paused.body.params);
}`,
      },
      {
        id: 'errors-masked-params',
        title: 'Personal data in the params of a shown error',
        intro:
          'The params of an answer pass the masking of a log line. An e-mail, a phone number and a token are masked by their keys out of the box; a key of the application’s own (`licenseNo`) once it is named (`LOG_PII_KEYS`, `logger.addPiiKeys`), or its field is `@Pii`.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, logger, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.accounts');

@ErrorDef(FQN, { message: 'The address is taken' })
class EmailTakenError extends ConflictError {}

logger.addPiiKeys(['licenseNo']); // or LOG_PII_KEYS=licenseNo

const result = toErrorResult(
  new EmailTakenError({
    email: 'ayse.kaya@example.com',
    phone: '+90 532 111 22 33',
    token: 'tk_live_91',
    licenseNo: 'TR-35-889201',
    plan: 'weekly',
  }),
);
if (!result.ok) {
  out('params', result.body.params);
}`,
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
        intro:
          'The same error twice: the full line, then the short one. Code that passes errors on reads the mark under `ERROR_LOGGED` to see who logged it.',
        kind: 'run',
        code: `import { ConflictError, defineNamespace, ERROR_LOGGED, ErrorDef, type ErrorLoggedMark, logger } from '@leyyo/core';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Rental {{rentalId}} is {{hours}} hours overdue' })
class RentalOverdueError extends ConflictError {}

const log = logger.named('velo.rentals.Returns');
const error = new RentalOverdueError({ rentalId: 'r-41', hours: 30 });
log.error('the return was refused', error);
logger.named('velo.rentals.Api').error('the call failed', error); // a caller that logs it again

const mark = Reflect.get(error, ERROR_LOGGED) as ErrorLoggedMark | undefined;
out('logged by', mark?.logger);
out('lines', mark?.count);`,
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

const counts: Record<string, number> = {};
setErrorWatcher((error) => {
  counts[error.name] = (counts[error.name] ?? 0) + 1;
});

try {
  throw new DockFullError({ dock: 'd-3' });
} catch {
  // handled: the caller tries the next dock
}
ServiceUnavailableError.from(new Error('connect ECONNREFUSED 10.0.0.7:6379'), 'The cache did not answer');

out('counts', counts);
setErrorWatcher(undefined);`,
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
        title: 'The class of a status a client got',
        intro:
          'A client of a service that sends no body maps the status to a class; 418 has none, so it falls back to `HttpError`.',
        kind: 'run',
        logs: false,
        code: `import { HttpError, httpErrorRegistry } from '@leyyo/core';

const tooMany = httpErrorRegistry.find(429) ?? HttpError;
out('429', tooMany.name);

const teapot = httpErrorRegistry.find(418) ?? HttpError;
out('418', teapot.name);`,
      },
      {
        id: 'errors-classes-list',
        title: 'Every status that has a class',
        intro: '`HTTP_ERROR_CLASSES` holds 39 classes: 28 client statuses and 11 server statuses.',
        kind: 'run',
        logs: false,
        code: `import { HTTP_ERROR_CLASSES } from '@leyyo/core';

const serverStatuses = [...HTTP_ERROR_CLASSES.keys()].filter((status) => status >= 500);
out('5xx', serverStatuses);`,
      },
      {
        id: 'errors-classes-revivable',
        title: 'A test that a class survives the trip',
        intro: 'An empty list: nothing keeps the class from being revived as itself.',
        kind: 'run',
        logs: false,
        code: `import { checkRevivable, ConflictError, defineNamespace, ErrorDef } from '@leyyo/core';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} has no helmet' })
class HelmetMissingError extends ConflictError {}

const problems = checkRevivable(new HelmetMissingError({ bikeId: 'b-17' }));
out('problems', problems);`,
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
        title: 'A driver failure, checked and wrapped',
        intro:
          'What `fetch` throws when the fleet service refuses the connection: a `TypeError` with the socket’s error as its cause. The fields of the socket’s error (`code`, `address`) move to `sensitive`, and the stack ends with `Caused by: Error: connect ECONNREFUSED 10.0.0.7:7120`.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, ErrorDef, networkErrors, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.fleet');

@ErrorDef(FQN, { message: 'The fleet service of {{region}} did not answer' })
class FleetDownError extends ServiceUnavailableError {}

// hide-start
const fleetClient = {
  listBikes(): Promise<string[]> {
    const socket = Object.assign(new Error('connect ECONNREFUSED 10.0.0.7:7120'), { code: 'ECONNREFUSED', address: '10.0.0.7' });
    return Promise.reject(new TypeError('fetch failed', { cause: socket }));
  },
};
// hide-end
try {
  await fleetClient.listBikes();
} catch (e) {
  out('code', networkErrors.codeOf(e));
  if (networkErrors.isNetwork(e)) {
    const error = FleetDownError.from(e, undefined, { region: 'aegean' });
    out('message', error.message);
    out('params', error.params);
  }
}`,
      },
      {
        id: 'errors-inside-again',
        title: 'Wrapping an error that is of the class already',
        intro:
          'A caller wraps what it caught in `BaseError`; the error already is one, so `from` gives it back as it is, without the new message and params.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, defineNamespace, ErrorDef, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.billing');

@ErrorDef(FQN, { message: 'The invoice service of {{region}} did not answer' })
class InvoiceServiceDownError extends ServiceUnavailableError {}

const caught = new InvoiceServiceDownError({ region: 'aegean' });
const error = BaseError.from(caught, 'Starting the rental failed', { rentalId: 'r-41' });
out('message', error.message);
out('params', error.params);`,
      },
      {
        id: 'errors-inside-create',
        title: 'An error built from data',
        intro:
          'A codec builds the error with `createError`: a real `MapServiceDownError`, its message filled from the class, though its constructor never ran.',
        kind: 'run',
        logs: false,
        code: `import { createError, defineNamespace, ErrorDef, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.maps');

@ErrorDef(FQN, { message: 'The map service of {{region}} did not answer' })
class MapServiceDownError extends ServiceUnavailableError {
  constructor(region: string) {
    super({ region });
  }
}

const error = createError(MapServiceDownError, undefined, { region: 'aegean' });
out('message', error.message);
out('params', error.params);`,
      },
    ],
    nest: 'An exception is a class like any other: fields, initializers, a `cause` if you pass one; nothing carries it across a service.',
  },
];
