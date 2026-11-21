/**
 * The errors page (`/errors/error-classes/`), in four parts: how an error class is defined (`@ErrorDef`), its text in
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
      'Every kind of error is a class of its own, told apart by its name, never by a code: it extends the class of its status (`ConflictError` is 409, `NotFoundError` 404, ...), and `@ErrorDef` gives it its FQN and its message, with `{{param}}` places filled from its params. The same error of another entity is the same class with another param. An HTTP answer carries the name, the message, the params, the time, the correlation id and the services it passed through (the time and the id are left out below); the stack and the causes stay in the logs. The classes of the packages are listed in the error catalog.',
    examples: [
      {
        id: 'errors-define',
        title: 'A bike someone else already rented',
        intro: 'The handler throws; the transport answers.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, ErrorDef } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

@ErrorDef({ fqn: 'velo.shop.BikeTakenError', message: 'Bike {{bikeId}} is rented until {{until}}' })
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
      'The message of an error is its English text; the answer carries the text of the caller’s language when one is known, found by the error’s FQN (then its class name) and filled with its params. The texts come from a text source set once at startup: files of the packages and the application, or the text server, which can replace them while the service runs. The language is the one `@CallerLanguage` read; without a text the English one is sent, and `Content-Language` says so.',
    examples: [
      {
        id: 'errors-texts',
        title: 'The same error in Turkish, German and English',
        intro: '`MapErrorTextSource` stands for the files; `de` has no text of this error.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, ErrorDef, errorTexts, MapErrorTextSource } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { CallerLanguage } from '@leyyo/caller-language';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

@ErrorDef({ fqn: 'velo.shop.DockFullError', message: 'Dock {{dockId}} has no free place' })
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
      'When a service calls another, the answer’s error becomes the same class again on the caller’s side (`reviveError`, which the HTTP client and the broker run): a `BikeTakenError` of the rentals service is a `BikeTakenError` in the shop, with its params, and the services it passed through are kept. Only classes the process knows are revived as themselves; another with a client status (4xx) becomes the class of that status, keeping its name and params, so `instanceof PaymentRequiredError` still works; a 5xx of an unknown class stays a plain error, hidden from the caller.',
    examples: [
      {
        id: 'errors-services',
        title: 'The shop reads the rentals service’s error',
        intro: 'The JSON stands for the answer the HTTP client got.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, ErrorDef, PaymentRequiredError, reviveError } from '@leyyo/core';

@ErrorDef({ fqn: 'velo.shop.SeatTakenError', message: 'Seat {{seat}} of tour {{tourId}} is taken' })
class SeatTakenError extends ConflictError {}

const known = reviveError({
  name: 'velo.shop.SeatTakenError',
  message: 'Seat 4 of tour t-9 is taken',
  params: { seat: 4, tourId: 't-9', $status: 409 },
});
out('a class the shop knows', {
  isSeatTaken: known instanceof SeatTakenError,
  params: known.params,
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
      'Work that goes on after a failure (an import of many rows, a batch of messages) collects its errors and answers them together: `MultipleError.of(items)`. Its status comes from its items: their common status when they share one, else 500 when any is a 5xx, else 400. The answer lists every item, one level deep (a nested `MultipleError` gives its own items), each with its name, message and params, so a client shows every refused row at once; the log line keeps each item with its stack. A `ValidationError` is one too, one item per refused field.',
    examples: [
      {
        id: 'errors-multiple',
        title: 'An import of bikes, row by row',
        intro:
          'Three imports: the same failure twice, two kinds of client failure, and one that hit the database.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, ErrorDef, MultipleError, NotFoundError, ServiceUnavailableError } from '@leyyo/core';

@ErrorDef({ fqn: 'velo.shop.FrameTakenError', message: 'Frame {{frame}} is in use' })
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
      'Every error belongs to a group, for those who watch errors rather than handle them: `developer` (a mistake in the code), `validation` (input that does not fit), `security` (authentication and authorization), `connection` (a remote service, a database, a broker), or a group an application adds with `defineErrorGroup`. A class takes its group with `@ErrorDef({ group })` and its subclasses inherit it; one error may say another with `$group`. The group is in every log line of the error (`ctx.errorGroup`, and `event.category` in ECS: `authentication`, `network`, `configuration`), so an alert or a dashboard follows a group, not a list of classes that grows.',
    examples: [
      {
        id: 'errors-groups',
        title: 'Billing errors, as a group of their own',
        intro: 'The group of the class, of a subclass, and of one error that says another.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineErrorGroup, ErrorDef, ServiceUnavailableError } from '@leyyo/core';

defineErrorGroup('billing');

@ErrorDef({ fqn: 'velo.shop.InvoiceLockedError', message: 'Invoice {{no}} is locked', group: 'billing' })
class InvoiceLockedError extends ConflictError {}
@ErrorDef({ fqn: 'velo.shop.CreditNoteLockedError', message: 'Credit note {{no}} is locked' })
class CreditNoteLockedError extends InvoiceLockedError {}

out('groups', {
  InvoiceLockedError: new InvoiceLockedError({ no: 'INV-7' }).group,
  'CreditNoteLockedError (inherited)': new CreditNoteLockedError({ no: 'CN-2' }).group,
  'the bank did not answer': new ServiceUnavailableError('The bank did not answer', { $group: 'billing' }).group,
  'a plain 503': new ServiceUnavailableError('The cache did not answer').group,
});
out('in the JSON of a log line', new InvoiceLockedError({ no: 'INV-7' }).toJSON().group);`,
      },
    ],
    nest: 'No groups: a filter or an alert lists the exception classes it cares about.',
  },
];
