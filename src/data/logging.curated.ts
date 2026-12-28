/**
 * The logging page (`/logging/`): a named logger and its lines, what a line never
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
    level: 'build',
    label: 'A logger and its lines',
    summary:
      'A logger has a name, `leyyo.<area>.<Class>` in the packages and the FQN of the class in an application, so a level or a search can pick it. A line is a message and its fields, never a sentence with values glued in; `child` adds fields to every line, `tagged` puts lines into a family (`audit`, `security`), and a function of fields runs only when the line is written. Every line carries the call it was written in, its `LogContext`: the kind of the call (`http`, `event`, `app`), its correlation id, and the trace and span ids when a tracer is plugged in. A class that logs takes its logger with `@InjectLogger() accessor log!: Logger`: named after the class of the instance (its FQN in an application), made when it is first read, so a subclass logs under its own name and nothing is wired in a constructor; `logger.named(this)` is the same in code that is not a class member.',
    examples: [
      {
        id: 'logging-lines',
        title: 'Lines the support desk can search by rental',
        intro:
          'When a rider calls the Izmir shop about a rental, the desk searches the logs for its id. That only works when the id is a field, not a word glued into a sentence. So the rental service writes a message and its fields, the shop goes on every line once, and the price override the desk did by hand lands in the audit family. The boxes are the lines the logger wrote.',
        kind: 'run',
        code: `// src/rentals/rental.service.ts
import { logger, NotFoundError } from '@leyyo/core';

const log = logger.named('velo.shop.RentalService');
const izmir = log.child({ shop: 'izmir' }); // every line of this shop says so

izmir.info('rental booked', { rentalId: 'r-1042', bikeId: 'b-17', hours: 3 });

// the desk lowered the price by hand: audit wants to see that
izmir.tagged('audit').warn('price overridden', { rentalId: 'r-1042', by: 'desk-1' });

// debug is off by default, so the function never runs and the table is never counted
izmir.debug('price table', () => ({ rows: 240 }));

izmir.error('rental not closed', new NotFoundError('No rental r-9'), { rentalId: 'r-9' });`,
      },
      {
        id: 'logging-inject',
        title: 'Tell bike returns from e-bike returns in the logs',
        intro:
          'E-bikes came to Velo later, and their return needs a battery check, so `EbikeReturnService` extends the plain one. Nobody wanted to pass a logger name through constructors for that. The injected logger is named after the class of the instance, so each return logs under its own name.',
        kind: 'run',
        code: `// src/returns/return.service.ts
import { InjectLogger, type Logger } from '@leyyo/core';

class ReturnService {
  @InjectLogger()
  accessor log!: Logger; // made on first read, named after this.constructor

  close(rentalId: string): void {
    this.log.info('rental closed', { rentalId });
  }
}

// src/returns/ebike-return.service.ts
class EbikeReturnService extends ReturnService {}

new ReturnService().close('r-1042');
new EbikeReturnService().close('r-1043'); // logs as EbikeReturnService, with no code for it`,
      },
    ],
    nest: '`new Logger(RentalService.name)` of `@nestjs/common` writes a message with an optional context; fields, tags and the correlation id of the call are code of your own or a library such as nestjs-pino.',
  },
  {
    id: 'masked',
    principles: ['privacy-by-design'],
    level: 'build',
    label: 'What a line never carries',
    summary:
      "Every line is masked before it is written, whoever wrote it: keys such as `authorization` and every key that ends with `token`, `password`, `secret` or `apiKey` (`apiToken`, `db_password`; more with `LOG_PII_KEYS`), Bearer and Basic credentials and JWTs in any value, also inside a text, the `@Pii` and `@Secret` fields of a DTO, the `sensitive` values of an error. A message filled from a `@Pii` or `@Secret` param is written with the masked param wherever the error shows: in its own line, in the “Suppressed” sections a `MultipleError` adds to its stack, and as a value in a field of a line (`log.warn('retrying', { last: error })`). An error is written once with its causes; a second line about the same error has only its head. Sizes are limited, so one huge value can not flood the logs. Words of a sentence stay (the Basic plan); other values (a card number in a field of any name) are masked by marking their field `@Pii`. Personal data has a page of its own.",
    examples: [
      {
        id: 'logging-masked',
        title: 'Debug a payment call without leaking the keys',
        intro:
          'The payment provider was timing out, and a developer logged the whole request to see why: headers, account and all. Nobody had to remember which values were secret. The logger masked the token, the password, the credentials in the proxy and even the ones inside a sentence before any writer saw the line, and the error written twice is in full only once.',
        kind: 'run',
        code: `// src/payments/payment.client.ts
import { logger, ServiceUnavailableError } from '@leyyo/core';

const log = logger.named('velo.shop.PaymentClient');

// everything as it is, in a hurry
log.info('calling the provider', {
  url: 'https://pay.example/charge',
  headers: { authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhZGEifQ.c2lnbmF0dXJl' },
  account: { user: 'velo-shop', password: 'hunter2', apiToken: 'kp_live_51', tokenCount: 2 },
  proxy: 'Basic dmVsbzpodW50ZXIy',
  note: 'retried with Basic dmVsbzpodW50ZXIy on the Basic plan',
});
const failed = new ServiceUnavailableError('The provider did not answer', {
  provider: 'kestrel-pay',
  $sensitive: { merchantKey: 'mk_live_9' }, // never written
});
log.error('charge failed', failed);
log.error('charge failed again', failed); // the same error: only its head this time`,
      },
    ],
    nest: 'The built-in `ConsoleLogger` writes what it is given; since 12.6 its `redact` option takes paths to mask, and a JWT in a text stays as it is.',
  },
  {
    id: 'writers',
    principles: ['12f-11'],
    level: 'build',
    label: 'Where lines go: a writer',
    summary:
      'The logger builds and masks a line once; a writer only puts it somewhere. Without one the logger writes to the console, which is enough on a developer machine. A service attaches one writer at startup, before anything logs: `@leyyo/log-stdout` writes one line per record to stdout, what Kubernetes and every container platform collect; `@leyyo/log-pino` writes through pino, to stdout or a file or several targets at once in worker threads. `LOG_FORMAT` (or `logger.setFormat`, once) picks `text` or `json`; without it a developer machine gets text and a server JSON. A writer that can not write the format chosen stops the start on a server instead of losing every line.',
    examples: [
      {
        id: 'logging-writer',
        title: 'Get the rental service’s lines to the cluster’s log agent',
        intro:
          'The rental service moved into Kubernetes, and the cluster’s log agent collects whatever a pod writes to stdout, one JSON line per record. So `main.ts` attaches the stdout writer before anything logs. Here a stream stands in for `process.stdout` (hidden), so the page can show what reached it; a service leaves `stream` out. The time and the context are left out of the outputs; the second box is the same line as a developer sees it with `LOG_FORMAT=text`.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { logger } from '@leyyo/core';
import { renderText } from '@leyyo/core'; // hide
import { StdoutWriterProvider } from '@leyyo/log-stdout';
import { Writable } from 'node:stream'; // hide

// hide-start
const written: string[] = [];
const stream = new Writable({
  write(chunk, _encoding, done) {
    written.push(String(chunk));
    done();
  },
});
// hide-end
// first thing at startup, before anything logs
StdoutWriterProvider.create().stdout({ stream }).attach();
logger.setFormat('json'); // what the agent parses; LOG_FORMAT=json does the same

// src/rentals/rental.service.ts
const log = logger.named('velo.shop.RentalService').child({ shop: 'izmir' });
log.info('rental booked', { rentalId: 'r-1042', hours: 3 });

// lines wait for the next turn of the event loop; a task that ends now flushes them
await logger.flush();
// hide-start
const [json] = written.join('').trim().split('\\n').map((l) => JSON.parse(l) as Record<string, unknown>);
const { time, context, ...line } = json ?? {};
out('on stdout, as JSON', line);
const lines = logger.$testCapture();
log.info('rental booked', { rentalId: 'r-1042', hours: 3 });
const [record] = lines;
out('the same line as text', record === undefined ? '' : renderText(record).slice(13));
// hide-end`,
      },
      {
        id: 'logging-pino',
        title: 'Keep a log file on the old station box, and stdout too',
        intro:
          'One station still runs the service on a small box with no log agent, and the technician who visits it wants a file to read. pino writes to stdout and to a file at once; its transports run in worker threads, so a slow disk never holds up a rental. pino comes with the package; import it from there when you need it.',
        kind: 'code',
        source: 'log-mono/workspaces/pino/README.md',
        result:
          'every line goes to stdout and to ./logs/app.log, as JSON in the active schema; leyyo masked it before pino got it',
        code: `// src/main.ts
import { PinoWriterProvider } from '@leyyo/log-pino';

// on a pod: stdout, asynchronously
PinoWriterProvider.create().attach();

// on the station box: stdout and a file, through pino transports
PinoWriterProvider.create()
  .pino({
    transport: {
      targets: [
        { target: 'pino/file', options: { destination: 1 } },
        { target: 'pino/file', options: { destination: './logs/app.log', mkdir: true } },
      ],
    },
  })
  .attach();`,
      },
    ],
    nest: '`ConsoleLogger` writes to the console; anything else (pino, a file, several targets) is `nestjs-pino` or a logger class of your own given to `app.useLogger`, and it gets the message unmasked.',
  },
  {
    id: 'levels',
    principles: ['12f-3'],
    level: 'scale',
    label: 'Levels per logger, while running',
    summary:
      "With `@leyyo/log-levels`, a level is set per logger name or per prefix (`velo.shop.*`); the longest match wins. A prefix covers whole parts and its own name too: `velo.shop.*` is the logger `velo.shop` and `velo.shop.PriceService`, not `velo.shops`. It is `nameMatcher` of `@leyyo/core`, the one name rule the watched errors of the hub and the error reports read too. Layers, later wins: the environment (`LOG_LEVELS_RULES`), the code, and over the air from the hub, so one class can be turned to `debug` on every pod of a running service and back again. An OTA change is written before it applies, at `warn` under `leyyo.audit`, which OTA can never silence.\n\n**An end for a level.** A level set over the air may be `{ level, expiresAt }` in place of the level, `expiresAt` in milliseconds since the epoch. Each pod ends it by itself at that moment, also while the hub is away, and the layers below apply again. It is a moment and not a duration, so a pod that starts late never moves it; an end that has passed removes the rule of its key. A key holds one OTA rule: an ending rule replaces one without an end, which does not come back. Only OTA takes an end; `setLevels` in code rejects it. `logLevels.levels()` shows the `expiresAt` of a rule, and the types are `EndingLevel` and `OtaLevelPatch`.\n\n**Levels per call.** A call whose context matches gets a more verbose level in every logger: `logLevels.setCallLevels([{ when: { tenant: '42' }, level: 'debug', ttlMs: 3_600_000 }])` is debug for the calls of tenant 42. `when` names fields of the `defineAslRules` sets; every condition must hold, and a list of values means one of them. The rules of the code and of OTA need `ttlMs`, at most one day, and are dropped when it ends; those of the environment (`LOG_LEVELS_CALL`) have no end. A call is matched once, the first time one of its lines asks, and of several matching rules the most verbose holds; a rule only ever makes a logger more verbose, and the audit loggers are left out. A rule on a `propagate` field holds in every service the call passes; on another field only in the service that sets it.\n\n**Only some loggers.** A call rule may name its loggers: `logger: 'velo.orders.*'` next to `when`, a name or a prefix over whole parts, like the keys above. In `LOG_LEVELS_CALL` it comes last: `tenant:42=debug@0.1/velo.orders.*`. Without it, or with `*`, the rule holds for all loggers. Of several matching rules the most verbose still counts, not the longest pattern.\n\n**A part of the calls.** `sample` (0 to 1) holds a rule for part of the matching calls: `sample: 0.1` is one call of tenant 42 in ten (`=debug@0.1` in `LOG_LEVELS_CALL`). The call is rolled once (`0000` to `9999`), at the first line a sampled rule matches, where it enters; the roll goes on in `baggage` (`leyyo.log.Call.levelRoll`, four characters), so the services after it take the same decision and a call has one level all the way. A service that gets no roll, or one that is no roll, rolls itself. A call that logs nothing before it leaves is rolled when it leaves, whenever a sampled rule is loaded (`propagation.onOutbound` of `@leyyo/core`), so it never goes on without one.",
    examples: [
      {
        id: 'logging-levels',
        title: 'Find a wrong price on a running service, without a redeploy',
        intro:
          'A rider was charged the weekend price on a Tuesday, and only the price service knows why. The shop logs at `warn`, as it should on a busy day. Ops turned on `debug` for the price service alone, over the air, with the ticket as the reason; the change itself is written first, as an audit line, and the stock service stays quiet.',
        kind: 'run',
        code: `// src/main.ts
import { logger } from '@leyyo/core';
import { logLevels } from '@leyyo/log-levels';

logLevels.install(); // once at startup
logLevels.setLevels({ 'velo.shop.*': 'warn' });

// src/pricing/price.service.ts and src/stock/stock.service.ts
const prices = logger.named('velo.shop.PriceService');
const stock = logger.named('velo.shop.StockService');
prices.debug('price table read'); // not written: the shop is at warn
stock.warn('stock low');

// from the central application, on every pod
logLevels.ota.setLevels({ 'velo.shop.PriceService': 'debug' }, { actor: 'ops', reason: 'ticket 4711' });
prices.debug('price table read'); // written now
stock.info('stock counted'); // still quiet
out('rule', logLevels.match('velo.shop.PriceService')); // which rule decided
logLevels.resetLevels('ota').resetLevels('code'); // hide`,
      },
      {
        id: 'logging-levels-end',
        title: 'Debug for one shop’s orders, and a level that ends by itself',
        intro:
          'Only the Kadikoy shop saw orders go missing, so `debug` was turned on for its calls, and only in the order loggers: the payment lines of the same call stay out. For the stock count, ops set `debug` over the air with an end, so nobody has to remember to turn it off. The end is an hour away in production; here it is a moment, to show what happens after it.',
        kind: 'run',
        code: `// src/shop/branch.context.ts
import { asl, defineAslRules, defineNamespace, logger } from '@leyyo/core';
import { logLevels } from '@leyyo/log-levels';

const FQN = defineNamespace('velo.shop');
const branchCtx = defineAslRules<{ branchId: string }>(FQN.of('BranchCtx'), { branchId: 'leyyo.core.PlainText' });

// src/main.ts
// logLevels.install() ran once at startup, as above
logLevels.setLevels({ 'velo.*': 'info' });
logLevels.setCallLevels([
  { when: { branchId: 'kadikoy' }, logger: 'velo.orders.*', level: 'debug', ttlMs: 3_600_000 },
]);

const orders = logger.named('velo.orders.OrderService');
const payments = logger.named('velo.payments.PaymentService');

for (const branchId of ['kadikoy', 'izmir']) {
  asl.run('http', () => { // what the HTTP server does for every request
    branchCtx.set('branchId', branchId);
    orders.debug('order read', { branchId }); // written for kadikoy only
    payments.debug('payment read', { branchId }); // never: the rule names the order loggers
  });
}

// from the central application, on every pod
const expiresAt = Date.now() + 200; // in production: Date.now() + 3_600_000
logLevels.ota.setLevels({ 'velo.stock.*': { level: 'debug', expiresAt } }, { actor: 'ops', reason: 'ticket 4720' });
out('before the end', logLevels.match('velo.stock.CountService').level);

await new Promise((resolve) => setTimeout(resolve, 400));
out('after the end', logLevels.match('velo.stock.CountService').level); // the rule of the code again
logLevels.resetLevels('ota').resetLevels('code'); // hide`,
      },
    ],
    nest: 'Levels are set once for the whole application (`app.useLogger([...levels])`); per class or while running is a logger library of your own.',
  },
  {
    id: 'ecs',
    level: 'scale',
    label: 'Elastic: lines in Elastic Common Schema',
    summary:
      'With `@leyyo/log-ecs` attached, every JSON line is in Elastic Common Schema, the names Elasticsearch, Kibana and Elastic’s own dashboards know: `log.level`, `log.logger`, `message`, `service.name`, `error.type`, `error.stack_trace`, `event.duration` in nanoseconds. The fields of the call come under their OpenTelemetry names (`http.request.method`, `http.route`, `url.path`), the same names its span carries, and `trace.id` / `span.id` join a line to its trace. What has no ECS field goes under `ctx`: the correlation id, the error group, and the fields, params and causes as JSON texts, so a field an application invents never adds a column to the index. The `context` mapping picks values of the call context and says where each goes: an ECS field (`user.id`, `organization.id`), a label (a keyword under `labels`, filterable in Kibana) or an extra value (in `ctx.custom`, searchable, never mapped). Personal data marked in the context comes back masked from `read`.',
    examples: [
      {
        id: 'logging-ecs',
        title: 'Filter Kibana by shop when a booking is refused',
        intro:
          'Velo’s logs go to Elasticsearch, and the ops dashboard is built on Elastic’s own field names. On a busy Saturday the Izmir shop reported refused bookings, and ops wanted every refusal of that shop and that user in one filter. The service maps its call context once in `main.ts`: the user to an ECS field, the shop to a label, the plan to an extra value. The boxes are the lines the handler wrote, as Elasticsearch gets them; the time, the host, the process, the ids of the run and the rest of the stack are left out. The request comes from a test kit (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/shop/shop.context.ts
import { defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

// what every call of the shop knows about itself
const shopCtx = defineAslRules<{ userId: string; shopId: string; plan: string }>(FQN.of('ShopCtx'), {
  userId: 'leyyo.core.PlainText',
  shopId: 'leyyo.core.PlainText',
  plan: 'leyyo.core.PlainText',
});

// src/main.ts
import { EcsSchemaProvider } from '@leyyo/log-ecs';

// where each context value goes in Elasticsearch
const ecs = EcsSchemaProvider.create()
  .schema({
    context: (read, to) => {
      to.field('user.id', read(shopCtx.tokens.userId)); // an ECS field
      to.label('shop', read(shopCtx.tokens.shopId)); // labels.shop, a keyword to filter on
      to.extra('plan', read(shopCtx.tokens.plan)); // ctx.custom: searchable, never a column
    },
  })
  .attach();

// src/rentals/rentals.controller.ts
import { ConflictError, Field, Input, logger, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class BookDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  @Input(BookDto)
  @Output('undefined')
  book(input: BookDto): void {
    // in Velo the sign-in guard fills these; written here to keep it short
    shopCtx.set('userId', 'u-42');
    shopCtx.set('shopId', 'izmir');
    shopCtx.set('plan', 'basic');
    const log = logger.named('velo.shop.RentalService');
    log.info('booking', { bikeId: input.bikeId });
    const taken = new ConflictError(\`Bike \${input.bikeId} is taken\`, { bikeId: input.bikeId });
    log.warn('booking refused', taken);
    throw taken;
  }
}

// hide-start
const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
const lines = logger.$testCapture();
await app.inject({ method: 'POST', path: '/rentals', body: { bikeId: 'b-17' } });
await app.stop();
const RUN = ['@timestamp', 'host', 'process', 'trace', 'span', 'service'];
const shown = (line: Record<string, unknown>) => {
  const kept = Object.fromEntries(Object.entries(line).filter(([k]) => !RUN.includes(k)));
  const ctx = { ...(kept['ctx'] as Record<string, unknown>) };
  delete ctx['correlationId'];
  delete ctx['contextId'];
  const error = kept['error'] as Record<string, unknown> | undefined;
  const stack = error === undefined ? {} : { error: { ...error, stack_trace: String(error['stack_trace']).split('\\n')[0] + '\\n    at …' } };
  return { ...kept, ...stack, ctx };
};
const [booking, refused] = lines.filter((l) => l.logger === 'velo.shop.RentalService');
out('a line of the handler', booking === undefined ? {} : shown(ecs.toObject(booking)));
out('a line with an error', refused === undefined ? {} : shown(ecs.toObject(refused)));
// hide-end`,
      },
    ],
    nest: 'Nothing built in: `nestjs-pino` with `@elastic/ecs-pino-format`, and the fields of the request, the user and the error are mapped by hand in its `customProps` and serializers.',
  },
  {
    id: 'correlation',
    level: 'scale',
    label: 'One call across services, by its correlation id',
    summary:
      'A call has a correlation id from the moment it enters the platform (the `Correlation-Id` header of the caller, or a new one; a malformed one is replaced by a new one, and a debug line, `a malformed correlation id was replaced`, keeps its length and its first 32 characters), and every line written while it runs carries it, in every service it passes: the HTTP client, the remotes and the broker producers send it on by themselves, and the next service reads it into its own call. A search for one id in the log store finds the whole story of a request across services, in order, without anyone passing an id by hand; the error answer carries it too, so a user’s report leads to the lines. With `@leyyo/app-otel` the same lines also carry `trace.id`.',
    examples: [
      {
        id: 'logging-correlation',
        title: 'Follow one booking through two services',
        intro:
          'A rider complained that a booking at the Izmir shop took ages, and support wanted to see what happened. The booking had gone through the shop and the stock service, and nobody had ever passed an id between them by hand. One search for the call’s correlation id, `c-7f3a91`, found both services’ lines, in order. Here both services run in one process (hidden); the remote goes through the in-memory server as it would over the network. The box lists the lines of both services with the kind and the correlation id of their context.',
        kind: 'run',
        logs: false,
        code: `// stock-api/src/stock.api.ts: the contract both services share
import { Field, Inject, Input, logger, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Post } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class BikeIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class StockDto {
  @Field('leyyo.core.Integer')
  inStock!: number;
}
@HttpApi('/stock')
class StockApi {
  @Get('/:bikeId')
  @Input(BikeIdDto)
  @Output(StockDto)
  count(input: BikeIdDto): Promise<StockDto> {
    return contract(input);
  }
}

// stock-service/src/stock.controller.ts
@Controller()
@Public()
class StockController extends StockApi {
  override async count(input: BikeIdDto): Promise<StockDto> {
    logger.named('velo.stock.StockService').info('stock read', { bikeId: input.bikeId });
    return Object.assign(new StockDto(), { inStock: 3 });
  }
}

// shop-service/src/bookings.controller.ts
@Remote({ baseUrl: 'https://stock/shop-api', timeoutMs: 1000 })
class StockRemote extends StockApi {}

@Controller({ path: '/bookings' })
@Public()
class BookingsController {
  @Inject(StockRemote)
  accessor stock!: StockRemote;

  @Post()
  async book(): Promise<void> {
    const log = logger.named('velo.shop.RentalService');
    log.info('booking b-17');
    // no id passed here: the remote sends the call's correlation id on by itself
    const { inStock } = await this.stock.count(Object.assign(new BikeIdDto(), { bikeId: 'b-17' }));
    log.info('booked', { inStock });
  }
}

// hide-start
const app = await testKit.app({ classes: [StockController, StockRemote, BookingsController, HttpServerHost], http: { contextPath: 'shop-api' }, remote: true });
await app.inject({ method: 'POST', path: '/shop-api/bookings', headers: { 'correlation-id': 'c-7f3a91' } });
out(
  'the lines of both services',
  app.logs
    .filter((l) => l.logger.startsWith('velo.'))
    .map((l) => ({ logger: l.logger, message: l.message, kind: l.context?.kind, correlationId: l.context?.correlationId })),
);
await app.stop();
// hide-end`,
      },
    ],
    nest: 'An id passed by hand: a middleware reads it, an interceptor of the HTTP client sends it, and a logger library of your own (nestjs-cls with pino) writes it on every line.',
  },
  {
    id: 'template',
    level: 'scale',
    label: 'The index template, and the keywords',
    summary:
      'Elasticsearch guesses a type for a field it has never seen, and a guess is often wrong: a status that came first as a number refuses every later text, an id mapped as `text` can not be filtered or counted, and every new field of every application adds to the mapping until it hits its limit. So the schema comes with its mapping: `ecs.buildTemplate()` gives an Elasticsearch component template of every field the lines can hold, with its type. Exact values are `keyword` (filter, count, sort: `log.level`, `error.type`, `labels.*`), prose is `match_only_text` (search by words: `message`), numbers are `long`; `ctx` is never mapped dynamically, so its JSON texts stay one field each. The call fields of the packages loaded are added with their types. Put the template into the cluster once per release, before the first line of the new version arrives.',
    examples: [
      {
        id: 'logging-template',
        title: 'Stop Elasticsearch from guessing the log fields',
        intro:
          'Velo’s first week on Elasticsearch: `error.type` had been guessed as `text`, so the alert “more than ten `ConflictError`s a minute” could not count it, and a field one service invented made a column for all. The mapping now comes from the same code that writes the lines. The full list of fields and types is the table below; here, the shape Elasticsearch receives for the labels and the error. `ctx` is not mapped dynamically.',
        kind: 'run',
        logs: false,
        code: `// tools/log-template.ts
import { EcsSchemaProvider } from '@leyyo/log-ecs';

const ecs = EcsSchemaProvider.create().attach();
const template = ecs.buildTemplate();
const { properties, dynamic_templates } = template.template.mappings;
out('dynamic_templates', dynamic_templates); // labels.* as keywords: filter and count
out('error', properties['error']); // error.type a keyword, the message searched by words
// hide-start
const flat: Record<string, string> = {};
const walk = (props: Record<string, { type?: string; properties?: Record<string, unknown> }>, prefix: string) => {
  for (const [key, value] of Object.entries(props)) {
    if (value.type !== undefined) flat[prefix + key] = value.type;
    if (value.properties !== undefined) walk(value.properties as typeof props, \`\${prefix}\${key}.\`);
  }
};
walk(properties as Parameters<typeof walk>[0], '');
out('every field', flat);
// hide-end`,
      },
      {
        id: 'logging-template-install',
        title: 'Put the template in before the new version logs',
        intro:
          'A release that adds a call field must not let its first lines arrive before the mapping that types them. So Velo’s deploy pipeline writes the template in a step of its own, before the rollout; the service’s data stream uses it from its next rollover.',
        kind: 'code',
        source: 'A deploy step, written for this page; the template comes from @leyyo/log-ecs',
        result:
          'logs-velo.rentals-production is a data stream whose fields are typed by the template; Kibana filters labels.shop: izmir and error.type: ConflictError as exact values',
        code: `// tools/write-log-template.ts: a step of the deploy, before the rollout
import { writeFileSync } from 'node:fs';
import { EcsSchemaProvider } from '@leyyo/log-ecs';

const ecs = EcsSchemaProvider.create().attach();
writeFileSync('leyyo-logs.json', JSON.stringify(ecs.buildTemplate()));

// then, against Elasticsearch
PUT _component_template/leyyo-logs        (the body: leyyo-logs.json)

PUT _index_template/logs-velo
{
  "index_patterns": ["logs-velo.*-*"],
  "data_stream": {},
  "composed_of": ["logs@mappings", "logs@settings", "leyyo-logs"],
  "priority": 200
}

// or, for every logs-*-* stream of the cluster: the body as "logs@custom"`,
      },
    ],
    nest: 'No mapping comes with the logs: the fields are mapped by Elasticsearch’s guess, or by a template written and kept by hand.',
  },
  {
    id: 'pressure',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'When the target does not keep up',
    summary:
      'A log agent that stops reading, a slow disk or a full pipe must not take the service down with it. A writer never waits for its target in a call: what the target does not take waits in memory up to a limit (16 MiB by default; `LOG_STDOUT_MAX_BACKLOG_BYTES`, `LOG_PINO_MAX_BUFFER_BYTES`), and lines beyond it are dropped and counted (`writer.dropped`), reported on stderr at once and then at most once a minute. A broken pipe (`node app | head`) or a full disk stops the writer, never the process. At the end of a task or at shutdown `logger.flush()` waits for the lines, at most 5 seconds for stdout and 10 for pino, so a target that never answers can not hold up the stop.',
    examples: [
      {
        id: 'logging-pressure',
        title: 'Keep renting bikes when the log agent hangs',
        intro:
          'During a cluster upgrade the log agent on one node stopped reading for a few minutes. The stock count of the Alsancak branch kept logging, and rentals kept working: what the agent did not take waited up to the limit, the rest was dropped and counted, and stderr said so. Here a stream that takes 1 KB and never drains stands in for the hung agent (hidden), with the backlog limited to 2 KB so the page does not need 16 MiB of lines. When the agent goes away for good, the writer stops and the process goes on.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { logger } from '@leyyo/core';
import { StdoutWriterProvider } from '@leyyo/log-stdout';
import { Writable } from 'node:stream'; // hide

// hide-start
const stuck = new Writable({ highWaterMark: 1024, write() {} });
// hide-end
const agent = StdoutWriterProvider.create('agent')
  .stdout({ stream: stuck, isBuffered: false, maxBacklogBytes: 2048 })
  .attach();

// src/stock/stock-count.job.ts
const log = logger.named('velo.shop.StockService');
for (let index = 0; index < 100; index++) {
  log.info('stock counted', { branch: 'izmir-alsancak', bikes: index }); // never waits for the agent
}

out('agent.dropped.lines', agent.dropped.lines); // what never reached the agent, counted
stuck.destroy(); // hide`,
      },
    ],
    nest: 'Whatever the logger library does: `console.log` to a blocked pipe holds the event loop, pino’s destination drops or waits by its own options.',
  },
  {
    id: 'stack',
    level: 'scale',
    label: 'Shorter stacks',
    summary:
      'A stack of a Node.js service is mostly paths: the folder of the project, `node_modules`, the same npm scopes again and again. With `@leyyo/log-stack` installed, the project’s paths become `~/`, `node_modules/` becomes `$/`, an npm scope a letter (`@leyyo` is `#_`; more with `LOG_STACK_SHORTCUTS=v=velo`), `dist` and `src` are dropped and Node’s own frames left out. The legend is logged once at the start, so a shortened stack can always be read back.',
    examples: [
      {
        id: 'logging-stack',
        title: 'Read a stack on a phone during an outage',
        intro:
          'The on-call developer at Velo reads alerts on a phone, and a stack of the rental service was mostly `/srv/rentals/node_modules/@...` before the part that mattered. With the log stack installed, the project, `node_modules` and the scopes shrink to a few characters, and Node’s own frames go. `shorten` is what the logger applies to every stack it writes. The legend is logged once at the start (the working directory left out here).',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { logStack } from '@leyyo/log-stack';

logStack.addShortcut('v', 'velo').addPrefix('/srv/rentals'); // @velo is v, the pod's folder is ~/

// a stack as it came in the alert
const stack = [
  'ConflictError: Bike b-17 is taken',
  '    at RentalService.book (/srv/rentals/dist/rentals/rental.service.js:42:11)',
  '    at /srv/rentals/node_modules/@velo/catalog/dist/stock.js:17:5',
  '    at Pipeline.run (/srv/rentals/node_modules/@leyyo/core/dist/handler/pipeline.js:88:20)',
  '    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)',
].join('\\n');
out('shortened', logStack.shorten(stack).split('\\n'));

const legend = logStack.legend();
out('legend', legend.replace(process.cwd() + '/', '<working directory>/')); // hide`,
      },
    ],
    nest: 'Stacks are written as they are.',
  },
  {
    id: 'causes',
    level: 'build',
    label: 'Causes in the text log: `caused by:`',
    summary:
      'The text log of a developer machine shows the causes of an error too, nearest first, each under the error as `caused by: <name> [key, group]: <message>`. A developer error among them keeps its `where`, `why`, `fix` and `docs` lines, and the stack of the error follows the causes, so a developer error that another error wraps still tells what to do: a config that cannot load inside a lifecycle hook fails the hook with `LifecycleHookError`, and its `ConfigLoadError` names every key to set under it. A cause that is not a developer error gets its head line only; one an earlier line already wrote (`alreadyLogged`) is left out; at most 10 causes are written, the rest counted on one line (`caused by: …: [+3 more]`). The JSON log keeps the causes as fields of the error, as it keeps `where`, `hint` and `fix`.',
    examples: [
      {
        id: 'logging-causes',
        title: 'Know which key to fix when the start fails in a hook',
        intro:
          'A new developer on the fleet team copied the staging env file and typed the port as `five`. The fleet service opens its database in a bootstrap hook, so the start failed with the hook’s error, and on its own that would only say “a hook failed”. Under it, the cause names the key to fix. The text of the line is shown without its time and the stack frames; the config source and the lifecycle are hidden.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, Field, Injectable, OnBootstrap } from '@leyyo/core';
import { Container, Lifecycle, logger, Registry, renderText } from '@leyyo/core'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

// src/fleet/fleet-db.config.ts
@Config('velo.fleet.FleetDbConfig', { prefix: 'FLEET_DB', onDemand: true }) // built on its first read
class FleetDbConfig {
  @Field('leyyo.core.PlainText')
  host = 'localhost';

  @Field('leyyo.core.Integer')
  port = 5432;
}

// src/fleet/fleet.ts: the section is read in a hook, so its error comes wrapped in the hook's
@Injectable()
class Fleet {
  @OnBootstrap()
  open(): void {
    config.get(FleetDbConfig);
  }
}

config.useSources(testTool.source({ FLEET_DB_PORT: 'five' }, 'env')); // hide
const lines = logger.$testCapture(); // hide
const lifecycle = new Lifecycle({ container: new Container({ classes: [Fleet] }), registry: new Registry() }); // hide
// hide-start
await lifecycle.start().catch(() => undefined); // the start fails
const failed = lines.find((l) => l.error?.causes !== undefined && l.error.causes.length > 0);
const text = failed === undefined ? [] : renderText(failed).split('\\n').filter((line) => !/^ {4}(at |Caused by)/.test(line));
out('the text log', text.map((line, index) => (index === 0 ? line.slice(13).trim().replace(/durationMs=\\d+/, 'durationMs=…').replace(/  app#.*$/, '') : line)));
config.$testReset();
// hide-end`,
      },
    ],
    nest: 'The default logger prints the message and the stack of the outer error; a cause is in the stack only when the code that wrapped it chained it, without a fix.',
  },
  {
    id: 'warnings',
    level: 'scale',
    label: 'Developer warnings, silenced with a reason',
    summary:
      'A setup that works but is likely a mistake (an overrider that changes nothing, a route that says nothing about security) is a developer warning: written once, with a hint and a fix. When it is meant, `@Suppress(code, reason)` on the class silences it there and nowhere else; the reason is required, so the next developer knows why.',
    examples: [
      {
        id: 'logging-warnings',
        title: 'Keep an empty overrider on purpose, and say why',
        intro:
          'Velo’s rental service overrides the mail and SMS services of its shared notification package. The mail overrider was left empty after a refactor by mistake; the SMS one is empty on purpose, a placeholder until the SMS provider is chosen. The start warns about the first only, because the second says why it is empty. The box is the warning; the lifecycle is hidden.',
        kind: 'run',
        logs: false,
        code: `// packages/notifications/src/notifications.ts: Velo's shared package
import { Injectable, Overridable, Overrider, Suppress } from '@leyyo/core';
import { Container, Lifecycle, logger, Registry } from '@leyyo/core'; // hide

@Injectable()
class MailService {
  @Overridable()
  send(to: string) {
    return \`sent to \${to}\`;
  }
}
@Injectable()
class SmsService {
  @Overridable()
  send(to: string) {
    return \`texted \${to}\`;
  }
}

// src/notifications/velo-mail.service.ts: emptied by a refactor, nobody noticed
@Overrider(MailService)
class VeloMailService extends MailService {}

// src/notifications/velo-sms.service.ts
@Overrider(SmsService)
@Suppress('leyyo.core.override.empty', 'a placeholder until the SMS provider is chosen')
class VeloSmsService extends SmsService {}

// hide-start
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
// hide-end`,
      },
    ],
    nest: 'Nothing like it: a warning of the framework is a log line, silenced by raising the level of its logger for everything else too.',
  },
  {
    id: 'root',
    level: 'scale',
    label: 'The root logger: its settings in code',
    summary:
      '`logger` of `@leyyo/core` is the one `RootLogger` of the process (kept on `globalThis`, so two copies of the package share it): a logger like the named ones, plus what is set for every line. Each setting is taken once, at startup, and a second call stops with `leyyo.core.log.already-set`: `setFormat` (`LogFormatItems`: `json`, `text`), `setLimits` (any of `DEFAULT_LOG_LIMITS`: 8192 characters of a string, 100 items, 100 keys, 10 levels, 65 536 characters of a line; left out ones keep `LOG_MAX_*`; a value that is not a positive integer stops with `leyyo.core.log.invalid-limit`), `useRules` (the levels per name of a log package; `rulesChanged()` after they change) and `useStackShaper` (what `@leyyo/log-stack` plugs in). `addPiiKeys` adds keys at any time. It also answers: `levelOf(name)` (the rules’ level, else `LOG_LEVEL`, else `info`; `LogLevelItems` lists the levels, most severe first, to check a level that comes from outside), `names()` (the loggers used so far, which the hub declares), `piiKeys()` (every masked key with where it comes from: `builtin`, `env`, `code` or `rules`), `mask(value)` (a value as a line would hold it, without the size limits: what the params of an error answer pass through), `status()` (`{ lines, failed }`: lines the writer took and lines it threw on, which went to the console instead), `writer`, `schema` and `format` (the ones in effect), `verify()` (whether the writer writes the format and schema; the lifecycle runs it) and `flush()`. The types around it: a logger is named after a `LoggerTarget` (a name, or a class, function or object, read by its FQN or name), takes `LogFields` or `LazyFields` (a function of fields that runs only when the line is written) and writes at a `LineLevel` (every level but `silent`); `setLimits` takes a `Partial<LogLimits>`, `useRules` a `LogRules` (`levelOf(name)` and `piiKeys()` of a log package), `piiKeys()` gives `PiiKey`s with their `PiiKeySource`, `status()` a `LogStatus`.',
    examples: [
      {
        id: 'logging-root',
        title: 'Refuse a log level the admin form made up',
        intro:
          'Velo’s ops panel has a free text box for the level of a logger, and someone typed `verbose`, a level of another tool. The panel now checks the text against the levels leyyo knows and offers them as the choices instead.',
        kind: 'run',
        logs: false,
        code: `// src/admin/log-level.validator.ts
import { LogLevelItems } from '@leyyo/core';

function isLogLevel(text: string): boolean {
  return (LogLevelItems as readonly string[]).includes(text);
}

out('verbose', isLogLevel('verbose')); // not a leyyo level
out('LogLevelItems', LogLevelItems); // the choices, most severe first`,
      },
      {
        id: 'logging-root-effect',
        title: 'Ask a running service how it logs',
        intro:
          'Before a release, someone asked whether the shop really writes ECS JSON and which loggers it has. The service’s diagnostics route answers from the root logger itself instead of from someone’s memory of the config. Run after the examples above, in the same process: the ECS schema and the rules of `@leyyo/log-levels` are attached, and the loggers above were used. The limits are the defaults.',
        kind: 'run',
        logs: false,
        code: `// src/admin/logging-diagnostics.ts
import { DEFAULT_LOG_LIMITS, logger } from '@leyyo/core';

logger.named('velo.shop.TariffService').info('tariffs loaded', { count: 12 });

out('logger.format', logger.format);
out('logger.schema?.tech', logger.schema?.tech);
out('level', logger.levelOf('velo.shop.TariffService')); // the rules' level, else LOG_LEVEL, else info
out('loggers', logger.names().filter((name) => name.startsWith('velo.shop.')));
out('DEFAULT_LOG_LIMITS', DEFAULT_LOG_LIMITS);`,
      },
      {
        id: 'logging-root-pii',
        title: 'Mask the IBANs of partner payouts',
        intro:
          'Velo pays its station partners every week, and the payout lines carried their IBANs in clear, since `iban` is no key leyyo knows. One line in `main.ts` names it. `mask` shows a payout as a line would hold it: the e-mail and the token masked by the built-in keys, the IBAN by the new one.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { logger } from '@leyyo/core';

logger.addPiiKeys(['iban']);
out('own keys', logger.piiKeys().filter((key) => key.source !== 'builtin'));

// src/payouts/payout.service.ts
const payout = { customerEmail: 'ayse.kaya@example.com', iban: 'TR33 0006 1005 1978 6457 8413 26', apiToken: 'kp_live_51', plan: 'weekly' };
out('logger.mask(payout)', logger.mask(payout));`,
      },
    ],
    nest: '`app.useLogger(...)` and `Logger.overrideLogger(...)` pick the logger; limits, masked keys and levels per class are the work of the logger library you add.',
  },
  {
    id: 'own-writer',
    level: 'extend',
    label: 'A writer of your own',
    summary:
      'A writer for a target leyyo has no package for (a log database, a syslog socket, a queue) extends `LogWriterProvider`: it says which formats it writes (`formats`) and in which schemas (`schemas`, empty for all), and writes the line it gets. The line is built and masked already: `line.json()` in the active schema, `line.text()` or `this.text(line)` (which uses the `textFormatter` of the setup). It never formats, masks or limits a line itself. A writer that buffers overrides `flush`; its `create()` returns a `LogWriterSetup`, so it is attached like the others and its options are checked once. A writer with a bounded backlog reports what it drops the way the writers of the packages do, through `new LogDropReport(label, isSilent)`: `add(lines, bytes, limitBytes)` for every line or chunk it drops, and `counts` (`{ lines, bytes }`, its `dropped`); the report goes to stderr, because the writer’s own target is the one that is full, at once for the first drop and then at most once a minute, with the count since the last one. `isSilent` is for a writer that writes to stderr itself; `counts` is a `LogDroppedLines`. The options leyyo adds to every writer’s setup (`.writer(...)`, beside those of its own library) are its `LogWriterOptions`.',
    examples: [
      {
        id: 'logging-own-writer',
        title: 'Send the shop’s lines to the log store it already pays for',
        intro:
          "Velo’s shops already had a log store from their point-of-sale vendor, and leyyo has no package for it. The writer is a small class: it gets lines already built and masked, so it only puts them somewhere; the password below never reaches it. The store is an array here; a real writer sends a batch on `flush` too. The writer is labelled `shop-store:store`, in the `log-writer` area, and writes JSON only (`supports('text', 'leyyo')` is `false`).",
        kind: 'run',
        logs: false,
        code: `// src/logging/shop-store.writer.ts
import { logger, LogWriterProvider, LogWriterSetup, type LogFormat, type LogLine, type LogWriterSetupOptions, type ProviderFactory } from '@leyyo/core';

class ShopStoreWriter extends LogWriterProvider<unknown[]> {
  readonly formats: readonly LogFormat[] = ['json'];
  readonly native: unknown[] = [];

  static create(name?: string): LogWriterSetup<ShopStoreWriter> {
    const factory: ProviderFactory<ShopStoreWriter, LogWriterSetupOptions> = (o, n) => new ShopStoreWriter(n, o);
    return new LogWriterSetup(name, factory);
  }
  protected constructor(name: string | undefined, options: Readonly<LogWriterSetupOptions>) {
    super('shop-store', name, options.writer);
  }
  protected write(line: LogLine, _format: LogFormat): void {
    // the line is masked and limited already: only put it somewhere
    const { level, logger: name, message } = line.record;
    this.native.push({ level, logger: name, message, fields: line.record.fields });
  }
}

// src/main.ts
const store = ShopStoreWriter.create('store').attach();

// src/rentals/rental.service.ts
logger.named('velo.shop.RentalService').info('rental closed', { rentalId: 'r-1042', password: 'hunter2' });
out('store.native', store.native);`,
      },
    ],
    nest: 'A class implementing `LoggerService`, given to `app.useLogger`: it gets the message and its arguments as they were written, and masking, levels and the JSON shape are its own work.',
  },
  {
    id: 'own-schema',
    level: 'extend',
    label: 'A schema of your own',
    summary:
      'A log store with names of its own (Loki labels, a vendor’s JSON, the OpenTelemetry log data model) gets a schema provider: it extends `LogSchemaProvider`, turns a record into the object of a JSON line (`toObject`) and gives the `context` mapping its own targets (`createTarget`), so an application says where its values go in that store’s words. A schema is chosen once per process; every writer that writes JSON writes it, and a writer that lists `schemas` refuses one it does not know at the start. The `read` the `context` mapping gets is a `ContextReader`: it reads a token of the call scope, and a value the scope marks as personal data comes back masked, so a mapping can not leak it.',
    examples: [
      {
        id: 'logging-own-schema',
        title: 'Give a Loki-style store the labels it indexes',
        intro:
          'A partner city runs Velo on its own cluster, where logs go to a store that wants flat keys and a few stream labels, not ECS. A schema of their own turns each record into that shape, and the context mapping says the shop is a stream label, in the store’s own words. Built without attaching here, as the page already attached the ECS schema; an application attaches its one schema with `.attach()`.',
        kind: 'code',
        source: 'Written for this page, on the shape of log-mono/workspaces/ecs/src/ecs.ts',
        result:
          '{ "ts": "2026-11-21T10:00:00.000Z", "lvl": "info", "msg": "rental booked", "stream": { "service": "rentals", "shop": "izmir" }, "rentalId": "r-1042" }',
        code: `// src/logging/stream-schema.provider.ts
import { LogSchemaProvider, LogSchemaSetup, type LogRecord, type LogSchemaOptions, type LogSchemaSetupOptions, type ProviderFactory } from '@leyyo/core';

interface StreamTarget {
  /** A stream label: few values, indexed by the store. */
  stream(name: string, value: unknown): void;
}

export class StreamSchemaProvider extends LogSchemaProvider<StreamTarget> {
  static create(name?: string): LogSchemaSetup<StreamSchemaProvider, StreamTarget> {
    const factory: ProviderFactory<StreamSchemaProvider, LogSchemaSetupOptions<StreamTarget>> = (o, n) =>
      new StreamSchemaProvider(n, o.schema);
    return new LogSchemaSetup(name, factory);
  }
  protected constructor(name: string | undefined, options?: LogSchemaOptions<StreamTarget>) {
    super('stream', name, options);
  }
  toObject(record: LogRecord): Record<string, unknown> {
    return {
      ts: record.time.toISOString(),
      lvl: record.level,
      msg: record.message,
      stream: { service: 'rentals', ...(record.mapped?.['stream'] as object) },
      ...record.fields,
    };
  }
  protected createTarget(out: Record<string, unknown>): StreamTarget {
    const stream: Record<string, string> = {};
    return {
      stream: (name, value) => {
        if (value !== undefined) out['stream'] = Object.assign(stream, { [name]: String(value) });
      },
    };
  }
}

// src/main.ts (shopCtx: the context fields of the shop, as in the Elastic example)
StreamSchemaProvider.create()
  .schema({ context: (read, to) => to.stream('shop', read(shopCtx.tokens.shopId)) })
  .attach();`,
      },
    ],
    nest: 'A JSON shape is the logger library’s formatter (pino’s `formatters`, winston’s `format`), written per project.',
  },
];

/** The packages of logging, for the table of "What it is": what each adds and when it is needed. */
export const LOGGING_PACKAGES: readonly { name: string; adds: string; when: string }[] = [
  {
    name: '@leyyo/core',
    adds: 'The logger: named loggers, fields, tags, masking, limits, levels (`LOG_LEVEL`), the text and the `leyyo` JSON form, the console as the writer of last resort.',
    when: 'Always; every package logs through it.',
  },
  {
    name: '@leyyo/log-stdout',
    adds: 'A writer to stdout: buffered, one line per record, bounded when stdout is slow.',
    when: 'A service in a container; the usual choice.',
  },
  {
    name: '@leyyo/log-pino',
    adds: 'A writer through pino: its asynchronous destination and its transports (files, several targets, worker threads).',
    when: 'Files, several targets at once, or a pino transport of a log vendor.',
  },
  {
    name: '@leyyo/log-ecs',
    adds: 'The Elastic Common Schema for JSON lines, the context mapping to ECS fields and labels, and the index template.',
    when: 'The logs go to Elasticsearch or Kibana.',
  },
  {
    name: '@leyyo/log-levels',
    adds: 'Levels per logger name or prefix, from the environment, the code and over the air.',
    when: 'More than one level for the whole service, or changing a level without a deploy.',
  },
  {
    name: '@leyyo/log-stack',
    adds: 'Shorter stacks: the project as `~/`, `node_modules` as `$/`, scopes as letters, no Node frames.',
    when: 'Stacks are read by people often, or log volume counts.',
  },
  {
    name: '@leyyo/app-otel',
    adds: 'The trace and span ids on every line written in a span (`trace.id`, `span.id` in ECS).',
    when: 'Logs and traces are read together.',
  },
  {
    name: '@leyyo/app-hub',
    adds: 'The logger area of the hub: the central application sets levels and masked keys of running services.',
    when: 'Many services, run from one place.',
  },
];

/**
 * What each field of the ECS index template holds, for the reference table under the template.
 * The build stops when the template has a field without a note here.
 */
export const ECS_FIELD_NOTES: Readonly<Record<string, string>> = {
  '@timestamp': 'When the line was written, in UTC.',
  'log.level': '`trace` to `fatal`; filter on it.',
  'log.logger': 'The logger’s name: `velo.shop.RentalService`, `leyyo.server.HttpServer`.',
  message: 'The message, never with values glued in; searched by words.',
  'ecs.version': 'The ECS version the line follows.',
  tags: 'The families of the line (`audit`, `security`).',
  'service.name': 'The service, from its package.json.',
  'service.version': 'Its version, from its package.json.',
  'service.environment': '`DEPLOY_ENV`, else `NODE_ENV`, only when set.',
  'cloud.region': '`REGION` of the common config.',
  'host.hostname': 'The host; the pod’s name in Kubernetes.',
  'process.pid': 'The process id.',
  'process.thread.id':
    'The context id when it is a number, unique within the process like a thread id.',
  'process.command': 'The command of a CLI or a task run.',
  'process.exit.code': 'The exit code a CLI or a task ended with.',
  'event.duration': 'How long it took, in nanoseconds (ECS’s unit).',
  'event.category': '`authentication`, `network` or `configuration`, from the error group.',
  'error.type': 'The class of the error: errors are told apart by it.',
  'error.code': 'The key of a developer error (`leyyo.core.provider.attached`).',
  'error.message': 'Its message.',
  'error.stack_trace': 'Its stack, with its causes; shortened with `@leyyo/log-stack`.',
  'trace.id': 'The trace of the call (with `@leyyo/app-otel`).',
  'span.id': 'The span the line was written in.',
  'user.id': 'Set by the context mapping.',
  'organization.id': 'Set by the context mapping.',
  'ctx.kind': 'The kind of the call: `http`, `kafka`, `cron`, `grpc`...',
  'ctx.correlationId': 'The correlation id, the same in every service a request passes.',
  'ctx.contextId': 'The context id when it is a text.',
  'ctx.contextPath': 'The nested calls, joined with `>`.',
  'ctx.errorGroup': 'The error group: `security`, `connection`, `developer`...',
  'ctx.errorWhere': 'The line of the application’s code a developer error points at.',
  'ctx.errorOrigin.kind': 'The kind of the call that created the error, when another call logs it.',
  'ctx.errorOrigin.contextId': 'The context id of that call.',
  'ctx.errorOrigin.correlationId':
    'Its correlation id: from the line to the call where it went wrong.',
  'ctx.errorOrigin.traceId': 'Its trace.',
  'ctx.errorOrigin.spanId': 'Its span.',
  'ctx.alreadyLogged': 'Set when the error was written before; this line has only its head.',
  'ctx.truncated': 'Set when the line was cut to the limits.',
  'ctx.fields': 'The fields of the line, as a JSON text.',
  'ctx.params': 'The params of the error, as a JSON text.',
  'ctx.custom': 'The extra values of the context mapping, as a JSON text.',
  'ctx.causes': 'The causes of the error, as a JSON text.',
  'ctx.errorItems': 'The errors of a `MultipleError`, as a JSON text.',
  'ctx.problems': 'What went wrong while building the line (a mapping that threw), as a JSON text.',
  'code.function.name': 'The handler the call ran: `RentalsController.book`.',
  'messaging.system': 'The broker of a message: `kafka`, `nats`...',
  'messaging.destination.name': 'Its topic or queue.',
  'messaging.consumer.group.name': 'The consumer group.',
  'messaging.message.id': 'The id of the message.',
  'messaging.destination.partition.id': 'The partition a message was read from (Kafka).',
  'messaging.kafka.offset': 'Its offset in that partition (Kafka).',
  'faas.invocation_id': 'The invocation of a serverless function.',
  'faas.coldstart': 'Whether the invocation started the function.',
  'http.request.method': 'The method of an HTTP call.',
  'http.route': 'Its route template: `/rentals/:id`, never the path with ids.',
  'url.path': 'Its path.',
};

/** The environment variables of logging, in the order of the reference table: default and meaning. */
export const LOG_ENV_NOTES: Readonly<Record<string, { initial: string; text: string }>> = {
  LOG_LEVEL: {
    initial: 'info',
    text: 'The general level: `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`.',
  },
  LOG_FORMAT: {
    initial: 'text on a developer machine, json on a server',
    text: '`text` or `json`; `logger.setFormat` wins. It applies before the config loads too, and to a start that fails on its config, read from the environment and the config files.',
  },
  LOG_PII_KEYS: {
    initial: 'none',
    text: 'More keys to mask, beside `password`, `token`, `secret`, `apiKey`..., separated by `;` (`iban;taxNo`) or `,` (`iban, taxNo`). Read from the process before the config loads too, so every key masks from the first line on.',
  },
  LOG_MAX_STRING: {
    initial: '8192',
    text: 'Characters of one text value, stacks included; longer ones are cut and the line marked `truncated`.',
  },
  LOG_MAX_ITEMS: { initial: '100', text: 'Items of one array, set or map.' },
  LOG_MAX_KEYS: { initial: '100', text: 'Keys of one object.' },
  LOG_MAX_DEPTH: { initial: '10', text: 'Levels of nesting.' },
  LOG_MAX_LINE: { initial: '65536', text: 'Characters of the fields of a line as JSON.' },
  LOG_LEVELS_CALL: {
    initial: 'none',
    text: 'Levels for the calls that match fields of the context: `tenant:42|44=debug;user.id:7,tenant:42=trace@0.5` (`@0.5` holds a rule for half of the matching calls); a logger name or prefix comes last and keeps the rule to it (`tenant:42=debug/velo.orders.*`). These rules have no end.',
  },
  LOG_LEVELS_RULES: {
    initial: 'none',
    text: 'Levels by name or prefix: `velo.shop.*=debug;velo.shop.PriceService=trace` (`@leyyo/log-levels`).',
  },
  LOG_STDOUT_MAX_BACKLOG_BYTES: {
    initial: '16 MiB',
    text: 'What waits for a slow stdout; lines beyond it are dropped and counted.',
  },
  LOG_STDOUT_FLUSH_TIMEOUT_MS: {
    initial: '5000',
    text: 'The longest `logger.flush()` waits for stdout; `0` without a limit.',
  },
  LOG_PINO_MAX_BUFFER_BYTES: {
    initial: '16 MiB',
    text: 'What waits for a slow pino destination or transport.',
  },
  LOG_PINO_FLUSH_TIMEOUT_MS: {
    initial: '10000',
    text: 'The longest a flush waits for pino; `0` without a limit.',
  },
  LOG_STACK_SHORTCUTS: {
    initial: 'none',
    text: 'Letters for npm scopes: `v=velo;m=mercedes` (`@leyyo` is always `#_`).',
  },
  LOG_STACK_PREFIXES: {
    initial: 'none',
    text: 'More paths written as `~/`; the working directory always is.',
  },
  LOG_STACK_COMPACT: { initial: 'true', text: '`node_modules/` as `$/`.' },
  LOG_STACK_STRIP_DIRS: {
    initial: 'dist;src',
    text: 'Folders dropped at the start of paths; never `bin`.',
  },
};

/** The points of logging that matter most, each with the section that shows it. */
export const LOGGING_HIGHLIGHTS: readonly { title: string; text: string; section: string }[] = [
  {
    title: 'Named loggers',
    text: 'every line names who wrote it (`velo.shop.RentalService`), so a level, a search or an alert picks one class or a whole namespace',
    section: 'lines',
  },
  {
    title: 'Levels on and off while running',
    text: 'one class to `debug` on every pod, from the central application, signed, without a deploy, and back again',
    section: 'levels',
  },
  {
    title: 'Keywords for monitoring',
    text: 'every field has its Elasticsearch type: levels, loggers, error classes and labels are keywords to filter, count and alert on',
    section: 'template',
  },
  {
    title: 'No personal data, no secrets',
    text: 'tokens, passwords, keys ending in `token` or `secret`, `@Pii` and `@Secret` fields are masked before any writer sees a line',
    section: 'masked',
  },
  {
    title: 'An error written once',
    text: 'the first line has the error, its causes and its stack; a later line about the same error only its head and a count',
    section: 'masked',
  },
  {
    title: 'The call, in full',
    text: 'every line carries its call: the kind, the route, the user and tenant of the context mapping, the handler',
    section: 'ecs',
  },
  {
    title: 'Services joined by one id',
    text: 'the correlation id travels to every service a request reaches, so one search finds its whole story',
    section: 'correlation',
  },
  {
    title: 'Logs joined to traces',
    text: '`trace.id` and `span.id` on every line written in a span',
    section: 'ecs',
  },
  {
    title: 'Never in the way',
    text: 'a slow log agent costs dropped, counted lines, never a blocked call; sizes are cut, never flooded',
    section: 'pressure',
  },
  {
    title: 'Free when off',
    text: 'a line below its level is one empty call; fields given as a function are never built',
    section: 'lines',
  },
  {
    title: 'Changes are audited',
    text: 'a level changed from outside is written before it applies, under `leyyo.audit`, which the hub can never silence',
    section: 'levels',
  },
];
