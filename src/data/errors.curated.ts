/**
 * The errors page (`/error-classes/`), in four parts: how an error class is defined (`@ErrorDef`), its text in
 * the caller's language, wrapping an error of another library without leaking it, developer
 * errors with their fix, and an error that crosses services. Each example starts from a moment of
 * a Velo developer told in its intro, with the file it lives in. Each example's code is shown as it is
 * written here and run as it is by `npm run examples:generate errors` (`commands/examples.cjs`);
 * its outputs go into `errors.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const ERRORS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'build',
    label: 'An error class of your own',
    summary:
      "Every kind of error is a class of its own, told apart by its name, never by a code: it extends the class of its status (`ConflictError` is 409, `NotFoundError` 404, ...), and `@ErrorDef(FQN, { message })` gives it its FQN and its message, with `{{param}}` places filled from its params. Why a class and not a code? A class is what `catch` and `instanceof` already understand, it travels to the next service and comes back as the same class there, and its FQN is the key of its texts in every language; a code would be a second name to keep in step with the class. The same error of another entity is the same class with another param. The FQN comes first: the namespace of the package (`FQN` of `src/leyyo/namespace.ts`), to which the decorator adds the class name, or `FQN.of('OtherName')` for another name; it is never typed by hand. The FQN is the name the error has outside the process (in an answer, a log line, another service), where a bare class name could clash with another package’s. The older form with the FQN in the options, `@ErrorDef({ fqn, message })`, still works while the packages move; `leyyo/error-def-fqn` of `@leyyo/cli-eslint` rewrites it. The message given to `@ErrorDef` is the default text, in English. It can be translated: `errorI18n` of the core is the error text source of the process (`errorI18n.use(source)`: an `ErrorI18nSource` of your own, or the texts of `@leyyo/common-i18n`, which takes that place as soon as it is imported and reads the files of the packages and the text server, where `velo.shop.BikeTakenError` is the text `BikeTakenError` under the root `velo.shop.error`), and `errorI18n.localize(error)` answers the message in the locale of the call (`callLanguage.locale`, set from `Accept-Language`), falling back to the error’s own message; the params fill the places in every language. An HTTP answer carries the name, the message, the params, the time, the correlation id and the services it passed through; the stack and the causes stay in the logs. The classes of the packages are listed in the error catalog.",
    examples: [
      {
        id: 'errors-define',
        title: 'Two riders, one bike',
        intro:
          'Two riders tapped “Rent” on bike b-17 within a second. The second one used to get a 500 and a spinner; now the service throws an error of its own, and the app reads its name and shows “rented until 18:00” from the params. The body also carries the time, the correlation id and `services`, the services it passed through (`rentals` here), left out below. `app` stands for the running service.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/bike-taken.error.ts
import { ConflictError, defineNamespace, ErrorDef, type ErrorResponse } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop'); // in a package: src/leyyo/namespace.ts

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is rented until {{until}}' }) // the default text; each caller reads it in its own language (errorI18n)
class BikeTakenError extends ConflictError {
  constructor(bikeId: string, until: string) {
    super({ bikeId, until });
  }
}

// src/rentals/rentals.controller.ts
@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  book(): void {
    throw new BikeTakenError('b-17', '18:00'); // the transport turns it into the answer
  }
}

const app = await testKit.app({ classes: [RentalsController, HttpServerHost] }); // hide
const answer = await app.inject({ method: 'POST', path: '/rentals' });
out('answer.status', answer.status);
out('answer.statusText', answer.statusText);

const { name, message, params } = answer.body as ErrorResponse; // what the app reads
out('name', name);
out('message', message);
out('params', params);
await app.stop(); // hide`,
      },
    ],
    nest: "`throw new ConflictError('...')` of `@nestjs/common` gives `{ statusCode, message, error }`; a kind of its own is a subclass of `HttpException`, and a client tells kinds apart by the message or a code you add.",
  },
  {
    id: 'texts',
    level: 'scale',
    label: 'The text in the caller’s language',
    summary:
      'The message of an error is its English text; the answer carries the text of the caller’s language when one is known, found by the error’s FQN (then its class name) and filled with its params. The texts come from a text source set once at startup (`errorI18n.use(source)`; `errorI18n` is the process’s `ErrorTexts`): files of the packages and the application, or the text server, which can replace them while the service runs. The language is the one `@CallerLanguage` read; without a text the English one is sent, and `Content-Language` says so. Where no answer is made (a mail, a push message, the report of a job), `localizeError(error, locale, source)` gives the same text: it looks for a template by the key of a developer error, then the validator of a rule violation (`Integer#at-least`, then `Integer`), then the FQN of the class, then its name, and falls back to the error’s own message; a source is any `ErrorI18nSource` (one method, `text(key, locale)`), and a fallback (`tr-TR` to `tr`) is the source’s own. `formatErrorText(template, params)` is the filling alone, which `@ErrorDef` messages use too: `{{name}}` takes the param, an array is joined with commas, an object is written as JSON (`{{slots}}` of `{ free: 2, total: 12 }` is `{"free":2,"total":12}`), and a place without a param stays as it is, so a missing param shows instead of an empty text.',
    examples: [
      {
        id: 'errors-texts',
        title: 'A full dock, told in Turkish and in English',
        intro:
          'Velo opened in Izmir, and a rider returning a bike to a full dock read an English sentence on a Turkish phone. The application now has a Turkish text for the error; a German tourist gets the English default, and `Content-Language` says `en`, so the app knows it is not German. `MapErrorTextSource` stands for the text files here.',
        kind: 'run',
        logs: false,
        code: `// src/returns/dock-full.error.ts
import { ConflictError, defineNamespace, ErrorDef, type ErrorI18nSource, type ErrorResponse, errorI18n } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerLanguage } from '@leyyo/caller-language';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Dock {{dockId}} has no free place' }) // the English default
class DockFullError extends ConflictError {}

// src/main.ts: once at the start; with @leyyo/common-i18n the files of src/assets/i18n do this
const texts: Record<string, string> = { 'velo.shop.DockFullError': '{{dockId}} istasyonunda boş yer yok' };
const source: ErrorI18nSource = { text: (key, locale) => (locale.startsWith('tr') ? texts[key] : undefined) };
errorI18n.use(source);

// src/returns/returns.controller.ts
@Controller({ path: '/returns' })
@Public()
@CallerLanguage() // reads Accept-Language into the call
class ReturnsController {
  @Post()
  give(): void {
    throw new DockFullError({ dockId: 'Alsancak-3' });
  }
}

const app = await testKit.app({ classes: [ReturnsController, HttpServerHost] }); // hide
const turkish = await app.inject({ method: 'POST', path: '/returns', headers: { 'accept-language': 'tr-TR' } });
out('(turkish.body as ErrorResponse).message', (turkish.body as ErrorResponse).message);

const german = await app.inject({ method: 'POST', path: '/returns', headers: { 'accept-language': 'de' } });
out('(german.body as ErrorResponse).message', (german.body as ErrorResponse).message);
out("german.headers['Content-Language']", german.headers['Content-Language']);
await app.stop(); // hide`,
      },
      {
        id: 'errors-localize',
        title: 'The same text in a mail, where there is no answer',
        intro:
          'When a return is refused at night, a job mails the rider the next morning, and there is no HTTP answer to carry a language. The job reads the text itself. The Turkish text is found by the FQN for `tr-TR`; the German one by the class name, and it names a `reason` the error does not have, so `{{reason}}` stays visible instead of vanishing; French has no text and falls back to the English default.',
        kind: 'run',
        logs: false,
        code: `// src/returns/refused-return.mail.ts
import { ConflictError, defineNamespace, ErrorDef, type ErrorI18nSource, localizeError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Return of {{bikes}} refused at {{dock}}' }) // the default text; each caller reads it in its own language (errorI18n)
class ReturnRefusedError extends ConflictError {}

const byLanguage: Record<string, Record<string, string>> = {
  tr: { 'velo.shop.ReturnRefusedError': '{{dock}} istasyonu {{bikes}} iadesini reddetti' },
  de: { ReturnRefusedError: 'Rückgabe von {{bikes}} an {{dock}} abgelehnt ({{reason}})' },
};
// asked with the FQN of the class, then with its name; tr-TR falls back to tr here
const texts: ErrorI18nSource = { text: (key, locale) => byLanguage[locale.slice(0, 2)]?.[key] };
const error = new ReturnRefusedError({ bikes: ['b-17', 'b-18'], dock: 'Alsancak-3' }); // a list is joined with commas

// the subject line of the mail, in the rider's language
out("localizeError(error, 'tr-TR', texts)", localizeError(error, 'tr-TR', texts));
out("localizeError(error, 'de', texts)", localizeError(error, 'de', texts));
out("localizeError(error, 'fr', texts)", localizeError(error, 'fr', texts));`,
      },
    ],
    nest: 'An exception filter of your own translates the message, with nestjs-i18n or another library, for each kind of answer.',
  },
  {
    id: 'wrap',
    level: 'scale',
    label: 'An error of another library, without leaking it',
    summary:
      'An error a driver or a library throws is wrapped in the class of what it means (`ServiceUnavailableError.from(e, ...)`): its own fields move to `sensitive`, its stack becomes a "Caused by" part of the stack, and it never reaches the answer or a log line as it was. A value of your own that must not be logged goes into `$sensitive`. `BaseError.cast` keeps an error that already is one of ours as it is.',
    examples: [
      {
        id: 'errors-wrap',
        title: 'The payment provider is down, and its error holds a card token',
        intro:
          'The payment provider’s client fails with an error that carries the whole request, card token included, and one day that error was logged as it was. Now it is wrapped in what it means for Velo, a 503: `params` is what an answer and a log line may carry; `sensitive` is never written anywhere. The provider’s client is a stand-in here.',
        kind: 'run',
        logs: false,
        code: `// src/payments/payment.service.ts
import { ServiceUnavailableError } from '@leyyo/core';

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
    $sensitive: { merchantKey: 'mk_live_9' }, // ours, and never to be logged either
  });
  out('error.params', error.params);
  out('error.sensitive', error.sensitive); // only code that reads it on purpose sees this
}`,
      },
    ],
    nest: 'A caught error is rethrown as an `HttpException`, or passed on as it is; what it carries reaches the log through its message and its own fields.',
  },
  {
    id: 'developer',
    level: 'scale',
    label: 'Developer errors: where, why and the fix',
    summary:
      'A mistake in the code or its setup is a `DeveloperError`: the only kind with a code, a kebab-case key a developer searches for, and with a `hint` (why) and a `fix` (the line to write). It is meant for the developer, never for a caller: a call that meets one is answered with a plain 500 (`leyyo.core.InternalError`), and the details go to the log; on a developer machine also into `.TODO.md`. Its key also has a page of its own on this site (`address` in the log line).',
    examples: [
      {
        id: 'errors-developer',
        title: 'A price list that reads a config nobody marked',
        intro:
          'A new developer added `PricingConfig` and read it in the price route, but forgot to mark it `@Config`. The rider sees a plain 500; the developer finds a log line with the key, the message, why it happened and the line to write (and `where`, the file and line of the call, left out here). `app` stands for the running service.',
        kind: 'run',
        code: `// src/prices/prices.controller.ts
import { config, type ErrorResponse, logger } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class PricingConfig {} // @Config is missing

@Controller({ path: '/prices' })
@Public()
class PricesController {
  @Get()
  list(): void {
    config.get(PricingConfig);
  }
}

const app = await testKit.app({ classes: [PricesController, HttpServerHost] }); // hide
const lines = logger.$testCapture(); // hide
const answer = await app.inject({ method: 'GET', path: '/prices' });
out('answer.status', answer.status);
out('(answer.body as ErrorResponse).message', (answer.body as ErrorResponse).message); // all the rider learns
const line = lines.find((l) => l.level === 'error'); // hide
out('log line (error)', { ...line, error: { ...line?.error, where: undefined } }); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'An `Error` of your own is answered as 500 `Internal server error`; its message is in the log, with no fix unless you write one into it.',
  },
  {
    id: 'services',
    level: 'scale',
    label: 'An error that crosses services',
    summary:
      'When a service calls another, the answer’s error becomes the same class again on the caller’s side (`reviveError`, which the broker and the HTTP client run; the HTTP client only for a service of the same system, never for the answer of a third party): a `BikeTakenError` of the rentals service is a `BikeTakenError` in the shop, with its params, and the services it passed through are kept. This is why an error has an FQN and keeps all it carries in `params`: the name finds the class on the other side, and the params are all that has to travel. Only classes the process knows are revived as themselves; another with a client status (4xx) becomes the class of that status, keeping its name and params, so `instanceof PaymentRequiredError` still works; a 5xx of an unknown class stays a plain error, hidden from the caller. What comes from another service is not trusted: `$sensitive` and any reserved `$` param are dropped (since core 2.0.104 a service sends none: the status travels as the HTTP status, the gRPC code, and `status` at the top of the answer), so the status and the group are those of the class revived here. For a class it does not know, the client status comes from `reviveError(json, status)`, the status the transport received, else `status` of the answer, else a `$status` in the params of a peer on an older core. The `services` of the answer (the last 100) stay with the revived error in `errorServices`, an `ErrorServices` (`errorServices.find(error)`, `undefined` for an error made here), so a service that passes the error on as it is adds its own name to them; an error thrown as another class starts the list again. `reviveError` takes a `PublicError` (what `toPublicJSON` gives and a broker reply, gRPC and GraphQL carry: an `ErrorItem`, one error without stack, causes or sensitive values, with its items) or the whole `ErrorResponse` of an answer.',
    examples: [
      {
        id: 'errors-services',
        title: 'The shop books a tour and pays for it',
        intro:
          'The shop books a guided tour through the tours service and charges the rider through billing. The tours service’s `SeatTakenError` is a class the shop knows (it is in the types package of tours), so it comes back as that class, with the services it passed. Billing’s `CardExpiredError` is not, so it comes back as the class of its status, 402, keeping its name. The JSON stands for the answers the HTTP client got.',
        kind: 'run',
        logs: false,
        code: `// src/tours/tour-booking.service.ts
import { ConflictError, defineNamespace, ErrorDef, errorServices, PaymentRequiredError, reviveError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Seat {{seat}} of tour {{tourId}} is taken' }) // the default text; each caller reads it in its own language (errorI18n)
class SeatTakenError extends ConflictError {}

const fromTours = reviveError({
  name: 'velo.shop.SeatTakenError',
  message: 'Seat 4 of tour t-9 is taken',
  params: { seat: 4, tourId: 't-9' },
  status: 409,
  time: 0,
  services: ['tours-service', 'rentals-service'],
});
if (fromTours instanceof SeatTakenError) out('errorServices.find(fromTours)', errorServices.find(fromTours)); // offer another seat

const fromBilling = reviveError({ name: 'velo.billing.CardExpiredError', message: 'The card expired', params: {}, status: 402, time: 0 });
if (fromBilling instanceof PaymentRequiredError) out('fromBilling.name', fromBilling.name); // ask for another card`,
      },
    ],
    nest: 'An HTTP client gets a status and a body; turning them back into an exception class is code of your own.',
  },
  {
    id: 'multiple',
    level: 'scale',
    label: 'Several errors as one',
    summary:
      'Work that goes on after a failure (an import of many rows, a batch of messages) collects its errors and answers them together: `MultipleError.of(items)`. Its status comes from its items: their common status when they share one (two refusals of one kind answer 409), else 500 when any is a 5xx, else 400. The answer lists every item, one level deep (a nested `MultipleError` gives its own items), each with its name, message and params, so a client shows every refused row at once; the answer itself is named `leyyo.core.MultipleError`; the log line keeps each item with its stack. A `ValidationError` is one too, one item per refused field, and so is the `TypeCheckError` of a cast: a `TypeMismatchError` per wrong field and a `RuleViolationError` per broken rule of a format inside it, each with its path.',
    examples: [
      {
        id: 'errors-multiple',
        title: 'A supplier’s file of bikes, with two bad rows',
        intro:
          'The supplier uploads its bikes as a file, and the first version of the import stopped at the first bad row, so they fixed one row per upload. Now the import goes on after each refusal and answers them all at once: two rows refused for different client reasons make a 400.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-import.ts
import { type BaseError, ConflictError, defineNamespace, ErrorDef, MultipleError, NotFoundError, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Frame {{frame}} is in use' }) // the default text; each caller reads it in its own language (errorI18n)
class FrameTakenError extends ConflictError {}

// collected while the rows were imported; the import went on after each
const refused: BaseError[] = [new FrameTakenError({ frame: 'TRK-3' }), new NotFoundError({ entity: 'model', id: 'm-9' })];

const result = toErrorResult(MultipleError.of(refused)); // what every transport answers
if (!result.ok) out('result.status', result.status);
if (!result.ok) out('result.body.items', result.body.items);`,
      },
    ],
    nest: 'Nothing built in: a list of errors is a body you design, with the status chosen by hand.',
  },
  {
    id: 'groups',
    level: 'extend',
    label: 'Error groups',
    summary:
      'Every error belongs to a group, for those who watch errors rather than handle them: `developer` (a mistake in the code), `validation` (input that does not fit), `security` (authentication and authorization), `connection` (a remote service, a database, a broker), or a group an application adds with `defineErrorGroup`. A class takes its group with `@ErrorDef({ group })` and its subclasses inherit it; one error may say another with `$group`. The group is in every log line of the error (`ctx.errorGroup`, and `event.category` in ECS: `authentication`, `network`, `configuration`), so an alert or a dashboard follows a group, not a list of classes that grows. `BUILTIN_ERROR_GROUPS` lists the four built-in ones; `isErrorGroup(name)` says whether a name is one of them or was added (`false` for a `fleet` nobody defined), which a package checks before it takes a group from its config. A group is known before a class names it: `@ErrorDef({ group })` with a name nobody defined stops at the class (`leyyo.core.error.unknown-group`), so a typo never makes a group of its own, and `defineErrorGroup` takes kebab-case names only (`leyyo.core.error.invalid-group`). `InvalidValueError` is the ready class of the `validation` group for a value that does not fit (a wrong type, an unknown option) inside the code; its message is `Invalid value`, and it has no status, so it is answered as the hidden 500 (`leyyo.core.InternalError`); input of a caller is refused with a `ValidationError` (422) instead.',
    examples: [
      {
        id: 'errors-groups',
        title: 'An alert for billing, whatever class the error is',
        intro:
          'Finance wanted to be paged for anything that goes wrong in billing, and the list of billing error classes kept growing. The group is defined once at the start; a subclass inherits it, a 503 from the bank says it with `$group`, and a 503 from the cache stays in `connection`, so finance is not woken up for it.',
        kind: 'run',
        logs: false,
        code: `// src/billing/billing.errors.ts
import { ConflictError, defineErrorGroup, defineNamespace, ErrorDef, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

defineErrorGroup('billing'); // at the start, before any class names it

@ErrorDef(FQN, { message: 'Invoice {{no}} is locked', group: 'billing' }) // the default text; each caller reads it in its own language (errorI18n)
class InvoiceLockedError extends ConflictError {}
@ErrorDef(FQN, { message: 'Credit note {{no}} is locked' })
class CreditNoteLockedError extends InvoiceLockedError {} // billing too, by inheritance

out("new CreditNoteLockedError({ no: 'CN-2' }).group", new CreditNoteLockedError({ no: 'CN-2' }).group);
out('bankDown.group', new ServiceUnavailableError('The bank did not answer', { $group: 'billing' }).group);
out('cacheDown.group', new ServiceUnavailableError('The cache did not answer').group);`,
      },
    ],
    nest: 'No groups: a filter or an alert lists the exception classes it cares about.',
  },
  {
    id: 'everywhere',
    principles: ['single-source'],
    level: 'build',
    label: 'One error, the same on every transport',
    summary:
      "An error leaves a service in one shape, whatever carried the call. `toErrorResult` of `@leyyo/core` makes the answer of every transport: the status (the error’s `$status` when it is 400 to 599, else 500) and the body `ErrorResponse`, `{ name, message, params, items?, status, time, correlation?, services? }`, the name being the FQN of the class, the message in the caller’s language, the params masked as a log line masks them and without the error’s own `$` params (`$status`, `$group`: they tell the server what to answer and stay with it, on every transport), the status at the top of the body instead, so a transport without a status of its own still carries it. An error class of your own without an FQN goes out under its bare class name, with the developer warning `leyyo.core.fqn.missing` once per class (`@ErrorDef(FQN, ...)` names it). HTTP sends that body (and the name as its status text, as the first example of this page shows), with the headers the error asked for (`errorHeaders.set(error, { ... })`, read with `errorHeaders.of`, an `ErrorHeaders`, its causes’ merged in; never in the params, so never shown or logged: the `WWW-Authenticate` of a 401); server-sent events send it in an `event: error` frame; a WebSocket answers it as `{ error }` in the reserved `error` message; GraphQL puts `name`, `status`, `params`, `items` and `correlation` into the `extensions` of its error; gRPC maps the status to its code (409 → `ALREADY_EXISTS`, 404 → `NOT_FOUND`) and carries the name and params in a `google.rpc.ErrorInfo` with the domain `leyyo`, plus a `LocalizedMessage`. A client of any of them tells errors apart the same way: by name, never by a code or a message. What differs is what a transport can carry: gRPC keeps no `time` and no `services`, and a dead letter of a broker, a failed job of a queue and the error of a saga keep the name only (the FQN of the class, never the message or the params).\n\n**The shapes for a front end.** `@leyyo/core/wire` holds the shapes core sends, for a front end or another runtime that must not load core (it runs on Node.js). As types only: `ErrorResponse` (the body of an error answer), `PublicError`, `ErrorItem` and `ErrorParams`, imported with `import type { ErrorResponse } from '@leyyo/core/wire'`; the module imports nothing of Node.js or of core. `LanguageCodeItems` and `LanguageCode`, the ISO 639-1 codes (`leyyo.core.LanguageCode`), come as a list too, which loads in a browser, with the same values as the core’s.",
    examples: [
      {
        id: 'errors-everywhere',
        title: 'A taken dock slot, for the web app and for the dock kiosk',
        intro:
          'The web app talks GraphQL to the stations service, and the kiosk on each dock talks gRPC. Both meet the same taken slot, and both read the same name and params from it, so the two teams wrote one error screen between them. Here is what each transport sends, and what the gRPC client reads back.',
        kind: 'run',
        logs: false,
        code: `// src/stations/slot-taken.error.ts
import { ConflictError, defineNamespace, ErrorDef, toErrorResult } from '@leyyo/core';
import { graphqlErrors } from '@leyyo/graphql';
import { grpcStatus } from '@leyyo/grpc';

const FQN = defineNamespace('velo.stations');

@ErrorDef(FQN, { message: 'Slot {{slot}} of {{dock}} is taken' }) // the default text; each caller reads it in its own language (errorI18n)
class SlotTakenError extends ConflictError {}

const error = new SlotTakenError({ dock: 'Konak-1', slot: 4 });

// what a resolver that throws it answers to the web app
out('graphqlErrors.from(error).extensions', graphqlErrors.from(error).extensions);

// what the gRPC server sends to the kiosk, and what the kiosk's client reads back
const result = toErrorResult(error);
if (!result.ok) {
  const failure = grpcStatus.failureOf(result.body, result.status, 'en');
  out('grpcStatus.nameOf(failure.code)', grpcStatus.nameOf(failure.code));
  out('grpcStatus.errorOf(failure)', grpcStatus.errorOf(failure));
}`,
      },
    ],
    nest: 'Each transport has its own exception layer: `HttpException` and filters for HTTP, `WsException` for gateways, `RpcException` for microservices, and GraphQL formats errors its own way; the same error answers in three shapes unless you write the mapping.',
  },
  {
    id: 'changing-answer',
    level: 'scale',
    label: 'Changing the answer, and what cannot be changed',
    summary:
      'The standard answer needs no code. An HTTP application that must answer otherwise (a client that wants RFC 9457, a status of its own for one error) adds error filters: `httpErrorFilters.add(filter)` for the whole application, also for the errors outside a route (a route not found, a body too large), and `@ErrorFilter(...)` on a controller or a route, asked first. A filter gets the error itself, the standard answer and its body, and answers another one or `undefined` to leave it to the next; `problemJsonFilter` is the ready RFC 9457 one. The error answer page of the HTTP server shows them running. WebSocket, GraphQL and gRPC have no filter: they always answer the standard body, so every client of those transports reads the same fields.',
    examples: [],
    nest: '`@Catch` exception filters, global or per controller, for HTTP; each transport has its own.',
  },
  {
    id: 'hidden',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'What a caller never sees',
    summary:
      'An error without a status, a developer error and every 5xx answer `leyyo.core.InternalError` with the message `Internal error` and no params: a database error, a timeout of a driver or a mistake in the code never tells a caller how the service is built. Two of them keep a name of their own, each without params: a hidden 503 answers `leyyo.core.ServiceUnavailableError` and a hidden 504 `leyyo.core.GatewayTimeoutError`, so a caller can tell “try again” from “broken” by name alone. The details go to the log, with the correlation id the caller got, so support finds them from the answer. A 5xx whose message is meant for the caller (a maintenance window, a dependency that is down by plan) says so with `@ErrorDef({ isShown: true })`. Sensitive values never leave either way: the fields of a wrapped error and `$sensitive` live in `sensitive`, which no answer and no log line writes. The params of an answer pass the masking of a log line: an e-mail, a phone number and a token are masked by their keys out of the box, a key of the application’s own once it is named (`LOG_PII_KEYS`, `logger.addPiiKeys`) or its field is `@Pii`.',
    examples: [
      {
        id: 'errors-hidden',
        title: 'The bank is down, or payments are paused: only one is the rider’s business',
        intro:
          'Both are 503s. When the bank does not answer, the rider learns nothing about Velo’s banks (and the token given as `$sensitive` goes nowhere); when payments are paused for the nightly settlement, the rider should know until when.',
        kind: 'run',
        logs: false,
        code: `// src/payments/payment.errors.ts
import { defineNamespace, ErrorDef, ServiceUnavailableError, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.payments');

@ErrorDef(FQN, { message: 'The bank {{bank}} did not answer' }) // the default text; each caller reads it in its own language (errorI18n)
class BankDownError extends ServiceUnavailableError {}
@ErrorDef(FQN, { message: 'Payments are paused until {{until}}', isShown: true }) // meant for the rider
class PaymentsPausedError extends ServiceUnavailableError {}

const bankDown = toErrorResult(new BankDownError({ bank: 'ziraat', $sensitive: { token: 'tk_live_91' } }));
if (!bankDown.ok) out('bankDown.body.message', bankDown.body.message);
if (!bankDown.ok) out('bankDown.body.params', bankDown.body.params);

const paused = toErrorResult(new PaymentsPausedError({ until: '03:00' }));
if (!paused.ok) out('paused.body.message', paused.body.message);`,
      },
      {
        id: 'errors-masked-params',
        title: 'An e-mail that is taken, without showing the e-mail',
        intro:
          'Sign-up answers that an address is taken, and someone put the whole form into the params “for debugging”. The answer masks them the way a log line does: the e-mail, the phone and the token by their keys, and the driving licence number once the application names its key.',
        kind: 'run',
        logs: false,
        code: `// src/accounts/email-taken.error.ts
import { ConflictError, defineNamespace, ErrorDef, logger, toErrorResult } from '@leyyo/core';

const FQN = defineNamespace('velo.accounts');

@ErrorDef(FQN, { message: 'The address is taken' }) // the default text; each caller reads it in its own language (errorI18n)
class EmailTakenError extends ConflictError {}

logger.addPiiKeys(['licenseNo']); // src/main.ts, or LOG_PII_KEYS=licenseNo

const result = toErrorResult(
  new EmailTakenError({ email: 'ayse.kaya@example.com', phone: '+90 532 111 22 33', token: 'tk_live_91', licenseNo: 'TR-35-889201', plan: 'weekly' }),
);
if (!result.ok) out('result.body.params', result.body.params);`,
      },
    ],
    nest: 'Exceptions that are not `HttpException` answer 500 `Internal server error`; an `HttpException` answers what it carries, so leaking is a matter of discipline.',
  },
  {
    id: 'logged',
    principles: ['separation-of-concerns'],
    level: 'scale',
    label: 'How an error is logged',
    summary:
      "An error is written once, where it is handled, in one shape: its name, the key of a developer error, `where`, its group, its message and its params without the `$` ones, the stack shortened, its causes and its items; `sensitive` never. An error logged a second time (by a caller that catches and logs again) is written short, with `alreadyLogged: { logger, count }` saying who logged it and how often (`logger` wrote it first; `count` is the times it has been written so far, this line included: 2 on the first repeat), so one failure is one full line. The first line marks the error under the symbol `ERROR_LOGGED`: a hidden property (no key of the JSON, never sent) holding the logger of that line, its time and the number of lines so far, which code that catches and passes errors on reads to tell whether one was logged already (a frozen error keeps its mark beside it, so the property is missing there while the log still writes it short). The mark is an `ErrorLoggedMark`; the error part of a line is a `LoggedError`, each of its causes a `LoggedCause`, and `handleUncaught` takes `UncaughtOptions`. The handlers of every transport log only what the service did wrong, the 5xx; a 4xx is the caller’s, answered and counted, not an error line. Params pass the same masking as any value (`@Pii`, `@Secret`, personal-looking keys and values), the text format adds the `where`, `why` and `fix` of a developer error, and `@leyyo/log-ecs` writes `error.type`, `error.message`, `error.stack_trace` and maps the group to `event.category`. An error nothing caught is written as a fatal line, the log flushed, and the process ends (`handleUncaught`). A trace gets the error too: `@leyyo/app-otel` records it on the span of the call and marks the span as failed only for a 5xx, the same line between the caller’s mistakes and the service’s that the logs draw.\n\n**Errors without frames.** An error made in great numbers whose place says nothing is marked `@ErrorDef({ hasFrames: false })` (core 2.0.281): it captures no frames, which is a large part of what making an error costs, and its `stack` is its name and message with the \"Caused by\" sections. The items of a `ValidationError` (a field that does not fit, a broken rule) are such errors, while the `ValidationError` itself keeps its frames; so is the `RouteNotFoundError` of `@leyyo/server` 2.0.147. Leave it out where the stack is how you find the place.\n\n**Params that stay inside.** Params that tell the inside of the service (the name of a connection or a driver, a constraint, a table) are marked on the class with `@ErrorDef({ internalParams: ['connection', 'table'] })` (core 2.0.285). The code that catches the error reads them in `params` and the log writes them, but no caller gets them: the error’s JSON leaves them out, and its message and its localized texts drop their placeholders. A subclass adds its own to those of its base. The error classes of 21 repositories of data sources and providers mark theirs, so a connection, driver or table name no longer reaches a caller.",
    examples: [
      {
        id: 'errors-logged',
        title: 'One overdue rental, logged by two layers',
        intro:
          'The returns service logged the error, then the API layer above it caught it and logged it again, and the on-call developer counted two problems where there was one. The second line is now short and says who logged it first; code that passes errors on can read the same mark.',
        kind: 'run',
        code: `// src/returns/return.service.ts
import { ConflictError, defineNamespace, ERROR_LOGGED, ErrorDef, type ErrorLoggedMark, logger } from '@leyyo/core';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Rental {{rentalId}} is {{hours}} hours overdue' }) // the default text; each caller reads it in its own language (errorI18n)
class RentalOverdueError extends ConflictError {}

const error = new RentalOverdueError({ rentalId: 'r-41', hours: 30 });
logger.named('velo.rentals.Returns').error('the return was refused', error);

// src/api/api.handler.ts: a layer above that logs again
logger.named('velo.rentals.Api').error('the call failed', error);

const mark = Reflect.get(error, ERROR_LOGGED) as ErrorLoggedMark | undefined; // a hidden property, never sent
out('mark?.logger', mark?.logger);`,
      },
      {
        id: 'errors-uncaught',
        title: 'An error nothing caught',
        intro:
          'Once, in the entry point. A promise somebody forgot to await must not leave the pod half alive: the error is written, the log flushed, and the process ends, so Kubernetes starts a clean one.',
        kind: 'code',
        source: 'src/main.ts of a service',
        code: `import { handleUncaught, lifecycle } from '@leyyo/core';

handleUncaught({ exitCode: 1, flushTimeoutMs: 2000 }); // a second call does nothing
await lifecycle.start();`,
        result: `// An uncaught exception or an unhandled rejection:
// 1. a fatal line, 'uncaught exception' or 'unhandled rejection', with the error
// 2. the log writer flushed, two seconds at most
// 3. process.exit(1): Kubernetes starts the pod again
// A start that fails is no uncaught error: one 'application start failed' line of
// leyyo.core.Lifecycle (error, with durationMs and the error), then exit 1, no fatal line`,
      },
    ],
    nest: 'The default logger writes the stack of every exception it is given, as often as it is given; the shape depends on who logs.',
  },
  {
    id: 'origin',
    level: 'scale',
    label: 'The call an error was created in',
    summary:
      'A log line reads the context of the moment it is written. An error that is kept and written later (a shared promise that several calls wait for, work after the answer, an error handed to another call) would then stand under the wrong call, or under none. So every Leyyo error keeps the ids of the call it was created in, and `errorOrigin.find(error)` of `@leyyo/core` (2.0.323) gives them: `kind`, `contextId`, `contextPath`, `correlationId`, `traceId`, `spanId`.\n\n**Only ids.** The tenant, the user and the other values of the call are found by its correlation id in the logs; the error never holds its request in memory. `correlationId` is missing while nothing has asked the call for one: an error never makes it.\n\n**What keeps it.** `X.from(error)` keeps the origin of the Leyyo error it wraps, and each item of a `MultipleError` keeps its own. It is `undefined` for an error created outside a call, one received from another service (a revived error) and one that is not a Leyyo error.\n\n**Where it shows.** In no answer, `toJSON` or spread. A log line writes it as `error.origin` (in the text form `created in: http #7 (<correlation id>)`) only when the line belongs to another flow, another correlation id, or to no call; a line of the same call would only repeat itself.\n\n**In reports and log schemas.** The same holds past the log line. A report of `@leyyo/error` made from another call than the error’s own, or outside any call, carries the correlation id, the trace, the span and the context kind of the error’s call, and its `attributes` (the route, the caller) are empty then, since they would describe the wrong call. The ECS schema of `@leyyo/log-ecs` writes `ctx.errorOrigin.kind`, `contextId`, `correlationId`, `traceId` and `spanId`, mapped as keywords in its index template; the OpenTelemetry schema of `@leyyo/log-otel` writes `leyyo.error.origin.kind`, `.context_id`, `.correlation_id` and `.trace_id`. All only when the line or the report belongs to another flow than the error.',
    examples: [
      {
        id: 'errors-origin',
        title: 'A failed price load, logged by the call that came second',
        intro:
          'Two requests asked for the same price table, and the second waited for the load the first had started. The load failed. The second request logged the error, and the on-call developer searched its correlation id and found no database call at all: the failure belonged to the first. Now the error still names its own call.',
        kind: 'run',
        code: `// src/prices/price.service.ts
import { asl, errorOrigin, logger, ServiceUnavailableError } from '@leyyo/core';

// the first request starts the load, which fails in its call
const failed = asl.run('http', () => new ServiceUnavailableError('the price table could not be loaded'), {
  correlationId: 'req-first',
});

// the second request waited for the same load and handles its error
asl.run(
  'http',
  () => {
    const origin = errorOrigin.find(failed);
    out('origin?.kind', origin?.kind);
    out('origin?.correlationId', origin?.correlationId);
    out('asl.correlationId', asl.correlationId);
    logger.named('velo.prices.Prices').error('the price table is missing', failed); // error.origin: another flow
  },
  { correlationId: 'req-second' },
);

// an error made outside a call has none
out('outside', errorOrigin.find(new ServiceUnavailableError('at start')));`,
      },
    ],
    nest: 'An exception carries no trace of its request: a filter or a logger reads the request of the moment it runs (a request-scoped provider, `nestjs-cls`), so an error handled in another request is logged under that one.',
  },
  {
    id: 'watching',
    level: 'extend',
    label: 'Hearing every error as it is created',
    summary:
      'Some tools want every error, not only the ones that reach an answer: a debugger, a counter of a class, the error watch of the central application. `setErrorWatcher(fn)` of `@leyyo/core` hears every error created with `new`, `from`, `cast` or `MultipleError.of` (not those revived from another service, which their own service heard), inside the constructor, so it sees errors that are caught and handled too; a watcher that throws is warned about once and never replaces the error being made. `errorHub` of `@leyyo/app-hub` is the platform’s watcher: the central application turns on a watch by name (`velo.rentals.BikeTakenError`, `velo.rentals.*` or `*`, over `errors.watch-changed`), and every pod sends each matching error on `errors.raised` with its service, pod, correlation id and time, several of one kind folded into one with a count. It is off unless `HUB_ERRORS_CAN_WATCH` is on, signed with `HUB_ERRORS_SIGNING_KEY`, and limited by `HUB_ERRORS_MAX_WATCHED` (1000), `_WINDOW_MS` (10 000) and `_MAX_PER_SECOND` (20).',
    examples: [
      {
        id: 'errors-watching',
        title: 'How often is a dock full, even when nobody sees an error?',
        intro:
          'Operations asked how often riders meet a full dock. The app catches that error and quietly suggests the next dock, so it never reaches a log. A watcher hears every error as it is made, the handled ones and those wrapped from a library too.',
        kind: 'run',
        logs: false,
        code: `// src/ops/error-counter.ts
import { ConflictError, defineNamespace, ErrorDef, ServiceUnavailableError, setErrorWatcher } from '@leyyo/core';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Dock {{dock}} is full' }) // the default text; each caller reads it in its own language (errorI18n)
class DockFullError extends ConflictError {}

const counts: Record<string, number> = {};
setErrorWatcher((error) => {
  counts[error.name] = (counts[error.name] ?? 0) + 1;
});

try {
  throw new DockFullError({ dock: 'd-3' });
} catch {
  // handled: the app suggests the next dock
}
ServiceUnavailableError.from(new Error('connect ECONNREFUSED 10.0.0.7:6379'), 'The cache did not answer');

out('counts', counts);
setErrorWatcher(undefined); // hide`,
      },
    ],
    nest: 'No counterpart: an exception filter sees only what reaches it, and only on the transport it is bound to.',
  },
  {
    id: 'classes',
    level: 'scale',
    label: 'A class for every status, and the pool of classes',
    summary:
      '`@leyyo/core` has a class for every 4xx and 5xx status, from `BadRequestError` to `NetworkAuthenticationRequiredError`, each with its FQN and its group (`UnauthorizedError` and `ForbiddenError` are `security`, `ServiceUnavailableError` and `GatewayTimeoutError` are `connection`); `HttpError` itself has no status and answers 500. An application error extends the class of its status and never sets `status` itself. `httpErrorRegistry.find(status)` (the one instance of `HttpErrorRegistry`) gives the class of a status (a client mapping an answer), `undefined` for a status without one (418, a 2xx), so a client writes `httpErrorRegistry.find(status) ?? HttpError`; `HTTP_ERROR_CLASSES` is the read-only map behind it, every status with its class (39: 28 client statuses and 11 server statuses, 500 to 508, 510 and 511), for a tool that lists or documents them all; and `errorPool` (an `ErrorPool`) holds every class `@ErrorDef` registered (its options are `ErrorDefOptions`), by FQN, by class name and by status: it is how an error answered by another service becomes its own class again, or, when the class is not known here, the class of its status. The base classes have FQNs too, `leyyo.core.BaseError`, `leyyo.core.MultipleError`, `leyyo.core.DeveloperError`, `leyyo.core.LateSetupError` and `leyyo.core.InvalidValueError` (given after the registry loads, since the file that defines them cannot use `@ErrorDef`), so answers, log lines, spans and saga runs show them under these names; the bare names an older service still sends (`MultipleError`) are found by class name and revive as before. `error.name` in the code stays the class name. `ERRORS_SERVICES_MAX` (20) keeps the last services an error went through (`1` only this one, `0` none), and `checkRevivable(error)` is the test helper that tells whether a class survives the trip: no own fields outside `params`, the same class and public JSON after a revive; an empty list means it does.',
    examples: [
      {
        id: 'errors-classes',
        title: 'A partner API that answers with a bare status',
        intro:
          'The weather API Velo uses to warn riders of storms answers errors with a status and no body. The client turns the status into the class of that status, so the code above it catches a `TooManyRequestsError` like any other; a status without a class (418, the teapot) falls back to `HttpError`.',
        kind: 'run',
        logs: false,
        code: `// src/weather/weather.client.ts
import { HttpError, httpErrorRegistry } from '@leyyo/core';

function errorOf(status: number): HttpError {
  const ErrorClass = httpErrorRegistry.find(status) ?? HttpError;
  return new ErrorClass({ api: 'weather' });
}

out('errorOf(429).name', errorOf(429).name);
out('errorOf(418).name', errorOf(418).name);`,
      },
    ],
    nest: '`HttpException` subclasses for common statuses (`NotFoundException`, `ConflictException`, ...); none carry an FQN, and a client never gets the class back.',
  },
  {
    id: 'inside',
    level: 'extend',
    label: 'Params, causes, and why errors have no field initializers',
    summary:
      "Params merge in a fixed order: the ones given, then the class’s `defParams`, then those of a wrapped error, nested `params` flattened, a conflict kept as both values, `$` keys reserved for the platform. `X.from(e)` wraps a value in the class `X`, moving the fields of the wrapped error to `sensitive` and keeping the nearest inner error’s `$status`; given an error that is an `X` already, it gives it back as it is, the new message and params left aside (`BaseError.from(invoiceServiceDown, 'Starting the rental failed', { rentalId })` is still the invoice error, with its own message and params). `BaseError.cast(e)` keeps any BaseError as it is. Causes are kept in a chain (the nearest ten and the root, at most a hundred looked at), written as “Caused by” parts of the lazy stack. Errors are often made without running their constructor (`from`, `cast`, a revive), so a class of an error holds no field initializers: what it carries is in `params`, read through getters, which is what makes it survive the trip to another service; params are `ErrorParams`, a record whose `$` keys are the platform’s, and `toJSON` gives the `SerializedError` of a log (a `SerializedMultipleError` with its items), stack included, never for a caller. That path is `createError(ErrorClass, message, params)`, for a package that builds errors from data (a codec, a revive of its own): it makes a real error of the class without calling its constructor, with the class’s message when `message` is `undefined`, its params merged and placed into the message, and the stack starting at the caller; unlike `new`, the error watcher does not hear it. `networkErrors.isNetwork(e)` and `codeOf(e)` (a `NetworkErrors`, the one table of network codes of leyyo) tell a network failure (`ECONNREFUSED`, `ETIMEDOUT`, the codes of undici) in what a library threw, following its `cause` and the `errors` of an `AggregateError` five levels deep, so a driver wraps it in its own 503: `networkErrors.isNetwork(e) ? SqlUnavailableError.from(e) : e`.",
    examples: [
      {
        id: 'errors-inside',
        title: 'The fleet service refuses the connection',
        intro:
          'When the fleet service restarts, `fetch` throws a `TypeError` with the socket’s error as its cause, and the rental page answered 500 with no word of why. The client checks whether it is a network failure, following the causes, and wraps it in the 503 of what it means. The fields of the socket’s error (`code`, `address`) move to `sensitive`, and the stack ends with `Caused by: Error: connect ECONNREFUSED 10.0.0.7:7120`. The failing client is a stand-in here.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/fleet.client.ts
import { defineNamespace, ErrorDef, networkErrors, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.fleet');

@ErrorDef(FQN, { message: 'The fleet service of {{region}} did not answer' }) // the default text; each caller reads it in its own language (errorI18n)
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
  out('networkErrors.codeOf(e)', networkErrors.codeOf(e)); // found in the cause
  if (networkErrors.isNetwork(e)) {
    const error = FleetDownError.from(e, undefined, { region: 'aegean' }); // undefined: the class's message
    out('error.message', error.message);
  }
}`,
      },
      {
        id: 'errors-inside-create',
        title: 'An error built from data, for a codec',
        intro:
          'The map service talks to Velo over a binary protocol, and its codec turns an error frame into an error. It can not call the constructor, which takes a region and nothing else; `createError` makes a real `MapServiceDownError` without it, its message filled from the class. This is also why an error class keeps what it carries in `params`, not in fields: a field initializer would never run.',
        kind: 'run',
        logs: false,
        code: `// src/maps/map-frame.codec.ts
import { createError, defineNamespace, ErrorDef, ServiceUnavailableError } from '@leyyo/core';

const FQN = defineNamespace('velo.maps');

@ErrorDef(FQN, { message: 'The map service of {{region}} did not answer' }) // the default text; each caller reads it in its own language (errorI18n)
class MapServiceDownError extends ServiceUnavailableError {
  constructor(region: string) {
    super({ region });
  }
}

const frame = { error: 'velo.maps.MapServiceDownError', region: 'aegean' }; // as the codec decoded it
const error = createError(MapServiceDownError, undefined, { region: frame.region });
out('error.name', error.name); // the class itself, though its constructor never ran
out('error.message', error.message);`,
      },
    ],
    nest: 'An exception is a class like any other: fields, initializers, a `cause` if you pass one; nothing carries it across a service.',
  },
];
