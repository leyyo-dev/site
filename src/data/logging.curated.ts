/**
 * The logging page (`/platform/logging/`): a named logger and its lines, what a line never
 * carries, levels per logger while running (`@leyyo/log-levels`), the text form of a line and
 * developer warnings silenced with a reason. Each example's code is shown as it is written here and
 * run as it is by `npm run examples:generate logging` (`commands/examples.cjs`); its log lines
 * are outputs too, and go into `logging.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LOGGING_SECTIONS: readonly PiiSink[] = [
  {
    id: 'lines',
    label: 'A logger and its lines',
    summary:
      'A logger has a name, `leyyo.<area>.<Class>` in the packages and the FQN of the class in an application, so a level or a search can pick it. A line is a message and its fields, never a sentence with values glued in; `child` adds fields to every line, `tagged` puts lines into a family (`audit`, `security`), and a function of fields runs only when the line is written. Every line carries the call it was written in: its kind and its correlation id.',
    examples: [
      {
        id: 'logging-lines',
        title: 'A rental, logged as it is booked',
        intro: 'The boxes are the lines the logger wrote.',
        kind: 'run',
        code: `import { logger, NotFoundError } from '@leyyo/core';

const log = logger.named('velo.shop.RentalService');
const rentals = log.child({ shop: 'izmir' });

rentals.info('rental booked', { rentalId: 'r-1042', bikeId: 'b-17', hours: 3 });
rentals.tagged('audit').warn('price overridden', { rentalId: 'r-1042', by: 'desk-1' });
rentals.debug('price table', () => ({ rows: 240 })); // not written: debug is off by default
rentals.error('rental not closed', new NotFoundError('No rental r-9'), { rentalId: 'r-9' });`,
      },
    ],
    nest: '`new Logger(RentalService.name)` of `@nestjs/common` writes a message with an optional context; fields, tags and the correlation id of the call are code of your own or a library such as nestjs-pino.',
  },
  {
    id: 'masked',
    label: 'What a line never carries',
    summary:
      'Every line is masked before it is written, whoever wrote it: keys such as `authorization` and every key that ends with `token`, `password`, `secret` or `apiKey` (`apiToken`, `db_password`; more with `LOG_PII_KEYS`), Bearer and Basic credentials and JWTs in any value, also inside a text, the `@Pii` and `@Secret` fields of a DTO, the `sensitive` values of an error. An error is written once with its causes; a second line about the same error has only its head. Sizes are limited, so one huge value can not flood the logs. Words of a sentence stay (the Basic plan); other values (a card number in a field of any name) are masked by marking their field `@Pii`. Personal data has a page of its own.',
    examples: [
      {
        id: 'logging-masked',
        title: 'A careless line',
        intro: 'Everything here was given to the logger as it is.',
        kind: 'run',
        code: `import { logger, ServiceUnavailableError } from '@leyyo/core';

const log = logger.named('velo.shop.PaymentClient');
log.info('calling the provider', {
  url: 'https://pay.example/charge',
  headers: { authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.c2lnbmF0dXJl' },
  account: { user: 'velo-shop', password: 'hunter2', apiToken: 'kp_live_51', tokenCount: 2 },
  proxy: 'Basic dmVsbzpodW50ZXIy',
  note: 'retried with Basic dmVsbzpodW50ZXIy on the Basic plan',
});
const failed = new ServiceUnavailableError('The provider did not answer', {
  provider: 'kestrel-pay',
  $sensitive: { merchantKey: 'mk_live_9' },
});
log.error('charge failed', failed);
log.error('charge failed again', failed);`,
      },
    ],
    nest: 'The built-in `ConsoleLogger` writes what it is given; since 12.6 its `redact` option takes paths to mask, and a JWT in a text stays as it is.',
  },
  {
    id: 'levels',
    label: 'Levels per logger, while running',
    summary:
      'With `@leyyo/log-levels`, a level is set per logger name or per prefix (`velo.shop.*`); the longest match wins. Layers, later wins: the environment (`LOG_LEVELS_RULES`), the code, and over the air from the hub, so one class can be turned to `debug` on every pod of a running service and back again. An OTA change is written before it applies, at `warn` under `leyyo.audit`, which OTA can never silence.',
    examples: [
      {
        id: 'logging-levels',
        title: 'Debug for one class, quiet for the rest of the shop',
        intro: 'The same four lines before and after the change over the air.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { logLevels } from '@leyyo/log-levels';

logLevels.install(); // once at startup
logLevels.setLevels({ 'velo.shop.*': 'warn' });

const prices = logger.named('velo.shop.PriceService');
const stock = logger.named('velo.shop.StockService');
const write = (round: string) => {
  prices.debug('price table read', { round });
  prices.warn('price missing', { round });
  stock.info('stock counted', { round });
  stock.warn('stock low', { round });
};

write('before');
logLevels.ota.setLevels(
  { 'velo.shop.PriceService': 'debug' },
  { actor: 'ops', reason: 'ticket 4711' },
);
write('after');
out('the rule of PriceService', logLevels.match('velo.shop.PriceService'));
logLevels.resetLevels('ota').resetLevels('code');`,
      },
    ],
    nest: 'Levels are set once for the whole application (`app.useLogger([...levels])`); per class or while running is a logger library of your own.',
  },
  {
    id: 'text',
    label: 'A line as text, and as JSON',
    summary:
      'A line is a record; how it is written is the writer’s business. On a developer machine it is one readable text line; on a server JSON in the schema of the log store: leyyo’s own, or Elastic Common Schema with `@leyyo/log-ecs`. The writers of `@leyyo/log-mono` write to stdout (`@leyyo/log-stdout`) or through pino’s transports (`@leyyo/log-pino`); a writer that can not write the chosen format stops the start on a server.',
    examples: [
      {
        id: 'logging-text',
        title: 'The text form of a line',
        intro: '`renderText` is how the text writers write a record; the time is left out here.',
        kind: 'run',
        logs: false,
        code: `import { logger, renderText } from '@leyyo/core';

const lines = logger.$testCapture();
logger
  .named('velo.shop.RentalService')
  .child({ shop: 'izmir' })
  .info('rental booked', { rentalId: 'r-1042', hours: 3 });
const [record] = lines;
out('text', record === undefined ? '' : renderText(record).slice(13));`,
      },
    ],
    nest: 'The built-in logger writes text, or JSON with `json: true` since 11; a schema of a log store is a library of your own.',
  },
  {
    id: 'warnings',
    label: 'Developer warnings, silenced with a reason',
    summary:
      'A setup that works but is likely a mistake (an overrider that changes nothing, a route that says nothing about security) is a developer warning: written once, with a hint and a fix. When it is meant, `@Suppress(code, reason)` on the class silences it there and nowhere else; the reason is required, so the next developer knows why.',
    examples: [
      {
        id: 'logging-warnings',
        title: 'Two overriders that change nothing, one on purpose',
        intro: 'Only the one without `@Suppress` is warned about.',
        kind: 'run',
        logs: false,
        code: `import { Container, Injectable, Lifecycle, logger, Overridable, Overrider, Registry, Suppress } from '@leyyo/core';

@Injectable()
class MailService {
  @Overridable() send(to: string) {
    return \`sent to \${to}\`;
  }
}
@Injectable()
class SmsService {
  @Overridable() send(to: string) {
    return \`texted \${to}\`;
  }
}

@Overrider(MailService)
class MyMailService extends MailService {}

@Overrider(SmsService)
@Suppress('leyyo.core.override.empty', 'a placeholder until the SMS provider is chosen')
class MySmsService extends SmsService {}

const lines = logger.$testCapture();
const lifecycle = new Lifecycle({
  container: new Container({ classes: [MailService, SmsService] }),
  registry: new Registry(),
});
await lifecycle.start();
await lifecycle.stop();
out(
  'warned',
  lines
    .filter((l) => l.error?.code === 'leyyo.core.override.empty')
    .map((l) => ({ message: l.error?.message, fix: l.error?.params?.['fix'] })),
);
void MyMailService;
void MySmsService;`,
      },
    ],
    nest: 'Nothing like it: a warning of the framework is a log line, silenced by raising the level of its logger for everything else too.',
  },
];
