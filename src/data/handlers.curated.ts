/**
 * The handlers page (`/handlers/`), in four parts: a route with its input and output, the three kinds of
 * middleware of your own and their order, time limits, and answers streamed item by item. Each
 * example's code is shown as it is written here and run as it is by
 * `npm run examples:generate handlers` (`commands/examples.cjs`); its outputs go into
 * `handlers.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`. Each example starts from a moment of a
 * Velo developer told in its intro and shows the code where it lives in the app, with its file
 * name; the in-memory application that stands for the running service is hidden (`// hide`).
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const HANDLERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'route',
    level: 'build',
    label: 'A route, its input and its output',
    summary:
      'A handler is a method of a controller. `@Input` names the DTO of its input: the body is cast, checked and refused with every problem at its path before the handler runs (422), so the handler gets a typed, valid object. `@Output` names the DTO of its answer: the output pipes run, and fields that never leave (`@Exclude`, `@Secret`) are left out, whatever the handler returned. The same handler serves HTTP, GraphQL, WebSocket or a message, by its decorators. A handler never runs with an input or an output nothing checks: one that takes a parameter of unknown type is refused at the start (`leyyo.core.handler.untyped-input`), since nothing would validate it and a body could set any field; one with a parameter and no output type is refused too (`leyyo.core.handler.untyped-output`), since nothing would keep a `passwordHash` out of the answer. The types come from `@Input` and `@Output`, or from the signature that `leyyo extract` records; a handler that takes no input at all says `@NoInput()`.',
    examples: [
      {
        id: 'handlers-route',
        title: 'Booking a rental, and a booking the form got wrong',
        intro:
          'The rental form sends the hours as text, and once sent “three”. The handler sees a number or never runs; the desk’s note for the staff (“give the blue helmet”) never reaches the rider’s app. `request` is a rider’s call to the running service.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rentals.controller.ts
import { Exclude, Field, Input, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { MinLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class NewRentalDto {
  @Field('leyyo.core.PlainText')
  @MinLength(3)
  bikeId!: string;

  @Field('leyyo.core.Integer')
  hours!: number; // "3" arrives, 3 is read
}

class RentalView {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Integer')
  totalEur!: number;

  @Field('leyyo.core.PlainText')
  @Exclude()
  deskNote!: string; // for the staff only
}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  @Input(NewRentalDto)
  @Output(RentalView)
  book(input: NewRentalDto): RentalView {
    return Object.assign(new RentalView(), {
      id: 'r-1042',
      totalEur: input.hours * 9,
      deskNote: 'regular, give the blue helmet',
    });
  }
}

const app = await testKit.app({ classes: [RentalsController, HttpServerHost] }); // hide
const request = async (line: string, body?: unknown, headers?: Record<string, string>) => { const [method, path] = line.split(' '); const res = await app.inject({ method, path, body, headers } as never); return { status: res.status, body: res.body, contentType: res.contentType }; }; // hide
const booked = await request('POST /rentals', { bikeId: 'b-17', hours: '3' });
out('booked.status', booked.status);
out('booked.body', booked.body);

const wrong = await request('POST /rentals', { bikeId: 'b', hours: 'three' });
out('wrong.status', wrong.status); // the handler never ran
const { items } = wrong.body as { items: { message: string }[] };
out('problems', items.map((i) => i.message));
await app.stop(); // hide`,
      },
    ],
    nest: '`@Body() dto: NewRentalDto` with a global `ValidationPipe({ transform: true })`, and `ClassSerializerInterceptor` for the answer; the type of the answer is not declared to the framework.',
  },
  {
    id: 'middleware',
    level: 'scale',
    label: 'Middleware of your own, in a fixed order',
    summary:
      "Three kinds, each defined once and written as a decorator on a controller or a method (or `pipeline.use` for the whole application): an enricher writes into the call’s context, a check answers yes or no and its `false` is the error it names, an interceptor wraps the handler. They run in that order: enrichers, the checks of the request, the input pipeline, the checks of the input, interceptors, the handler; `after` orders two of one kind. The order follows what each step needs: a check of the request (is the shop open?) needs only what the enrichers wrote, so it runs before the body is even read; a check of the input (`stage: 'input'`) needs the checked input, so it runs after it; an interceptor wraps only work that is allowed to run. A middleware lists the transports it joins (`http`, `ws`, `event`, ...). Every middleware and every handler gets the call as `ctx` (a `HandlerContext`) instead of a request object of HTTP: the caller’s request is `CALL_REQUEST` on every transport (its headers, query and address), so the same check runs unchanged on HTTP, on each WebSocket message, on gRPC metadata and on the headers of a broker message or a queue job.",
    examples: [
      {
        id: 'handlers-middleware',
        title: 'The Berlin shop is closed, and Izmir rents for 8 hours at most',
        intro:
          'Two rules from the shops: Berlin is closed for the winter, and Izmir rents a bike for at most 8 hours. Each rule is a check, the shop comes from an enricher, and a trace interceptor wraps the handler. Every piece writes into `trace`, so the order shows; a refused call stops at its check, and nothing after it runs. `request` is a kiosk’s call to the running service, with the shop in a header.',
        kind: 'run',
        logs: false,
        code: `// src/shop/shop.middleware.ts
import type { HandlerContext } from '@leyyo/core';
import { defineCheck, defineEnricher, defineInterceptor, defineNamespace, Field, ForbiddenError, Input, Output, token } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

const SHOP = token<string>(FQN.of('Shop'));
const trace: string[] = [];

// an enricher: which shop this call is for
const shopDef = defineEnricher({ fqn: FQN.of('CurrentShop'), contexts: ['http'] });
const CurrentShop = shopDef.factory(() => shopDef.decorate());
shopDef.setCallback((ctx) => {
  trace.push('enricher: shop');
  ctx.set(SHOP, ctx.get(HTTP_REQUEST).headers['shop'] ?? 'izmir');
});

// a check of the request: before the body is read
class ShopClosedError extends ForbiddenError {
  static override readonly defMessage: string = 'The shop is closed';
}
const openDef = defineCheck({
  fqn: FQN.of('ShopOpen'),
  contexts: ['http'],
  after: [CurrentShop], // needs the shop
  failure: ShopClosedError, // what its false means
});
const ShopOpen = openDef.factory(() => openDef.decorate());
openDef.setCallback((ctx) => {
  trace.push('check: open');
  return ctx.get(SHOP) !== 'berlin';
});

// a check of the input: after the body is checked
class TooLongError extends ForbiddenError {
  static override readonly defMessage: string = 'Rentals of this shop are at most 8 hours';
}
const lengthDef = defineCheck({ fqn: FQN.of('ShopLength'), contexts: ['http'], stage: 'input', failure: TooLongError });
const ShopLength = lengthDef.factory(() => lengthDef.decorate());
lengthDef.setCallback((ctx) => {
  trace.push('check of the input: hours');
  return (ctx.input as { hours: number }).hours <= 8;
});

// an interceptor: around the handler
const traceDef = defineInterceptor({ fqn: FQN.of('Trace'), contexts: ['http'] });
const Trace = traceDef.factory(() => traceDef.decorate());
traceDef.setCallback(async (_ctx, _options, call) => {
  trace.push('interceptor: before');
  const result = await call();
  trace.push('interceptor: after');
  return result;
});

class BookDto {
  @Field('leyyo.core.Integer')
  hours!: number;
}

// src/shop/book.controller.ts
@Controller({ path: '/book' })
@Public()
@CurrentShop()
@ShopOpen()
class BookController {
  @Post()
  @Input(BookDto)
  @ShopLength()
  @Trace()
  @Output('undefined')
  book(_input: BookDto, ctx: HandlerContext): void {
    trace.push(\`handler: \${ctx.get(SHOP)}\`); // the call, not an HTTP request object
  }
}

const app = await testKit.app({ classes: [BookController, HttpServerHost] }); // hide
const request = async (line: string, body?: unknown, headers?: Record<string, string>) => { const [method, path] = line.split(' '); const res = await app.inject({ method, path, body, headers } as never); return { status: res.status, body: res.body, contentType: res.contentType }; }; // hide
const booked = await request('POST /book', { hours: 3 }, { shop: 'izmir' });
out('booked.status', booked.status);
out('trace', trace);

const berlin = await request('POST /book', { hours: 3 }, { shop: 'berlin' });
out('berlin.status', berlin.status);
out('berlin.body.message', (berlin.body as { message: string }).message);

const tooLong = await request('POST /book', { hours: 12 }, { shop: 'izmir' });
out('tooLong.body.message', (tooLong.body as { message: string }).message);
await app.stop(); // hide`,
      },
    ],
    nest: 'Middleware, guards, pipes and interceptors, four mechanisms with their own registration; a guard answers `false` with the same 403 for every guard, and a guard runs before the pipes, so it can not read the checked input.',
  },
  {
    id: 'time',
    level: 'scale',
    label: 'Time limits',
    summary:
      '`@Timeout(ms)` ends a call that takes longer with 504 (`HandlerTimeoutError` in the log; the caller gets the plain answer of a 5xx, `leyyo.core.InternalError`); the work itself goes on, as JavaScript can not cancel a promise, so the handler should stop what it can. Every call is measured from end to end, errors included, and its duration is logged at the level its limits give (`@Duration({ expectedMs, warnMs, errorMs })` per class or method, the application’s limits otherwise): a slow handler shows up in the logs without code of its own. A call refused by a client error (a 404, a 422) writes nothing at `info` on the defaults (core 2.0.276): its duration line stays at the level of its duration kind and the error itself (`handler refused the call`) is at `debug`, as is a call whose caller went away; the access line of the server is where refused calls show, with their status. A transport runs one call with `plan.invoke(raw, prepare?, after?)`: `prepare(ctx)` in the call’s context before anything else, `after(ctx)` once its outcome is written, for what the call left there; what `after` throws is logged (`after of the call failed`), never thrown.',
    examples: [
      {
        id: 'handlers-time',
        title: 'A live price list that hangs, and a report that is getting slow',
        intro:
          'The live prices call a partner who sometimes never answers, and riders stared at a spinner. Now the route gives up after 30 ms with a 504. The monthly report is allowed its time, but when it passes 20 ms the line that ends the call is a warning, so the slowdown is seen before anyone complains. `request` is a rider’s call to the running service.',
        kind: 'run',
        logs: false,
        code: `// src/prices/prices.controller.ts
import { Duration, logger, Timeout } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

@Controller({ path: '/prices' })
@Public()
class PricesController {
  @Get('/live')
  @Timeout(30) // the rider waits no longer
  async live(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 200)); // the partner, not answering
  }

  @Get('/report')
  @Duration({ expectedMs: 5, warnMs: 20, errorMs: 1000 })
  async report(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
}

const app = await testKit.app({ classes: [PricesController, HttpServerHost] }); // hide
const request = async (line: string, body?: unknown, headers?: Record<string, string>) => { const [method, path] = line.split(' '); const res = await app.inject({ method, path, body, headers } as never); return { status: res.status, body: res.body, contentType: res.contentType }; }; // hide
const lines = logger.$testCapture(); // hide
const live = await request('GET /prices/live');
out('live.status', live.status);
out('live.body.name', (live.body as { name: string }).name); // a plain 5xx for the caller

await request('GET /prices/report');
// hide-start
const line = lines.find((l) => l.message === 'handler finished');
out('logged', { level: line?.level, message: line?.message, target: line?.fields?.['target'] });
await app.stop();
// hide-end`,
      },
    ],
    nest: 'No time limit of the framework: an interceptor of your own with rxjs `timeout()`; durations are a logger or a metrics library of your own.',
  },
  {
    id: 'streams',
    level: 'scale',
    label: 'An answer item by item',
    summary:
      'A handler that returns an async iterable streams its items, each through the output pipeline: NDJSON by default, server-sent events when the client asks for them (`Accept: text/event-stream`) or the route is an `@EventStream`. A failure ends an event stream with an `error` event; a client that goes away stops the handler’s iterator; a reader too slow to keep up is cut after a time limit, so a stuck socket never holds memory. Function platforms read the stream to its end and send it at once, as the in-memory server below does.',
    examples: [
      {
        id: 'handlers-streams',
        title: 'The station screen watches bikes coming back',
        intro:
          'The screen at the station shows bikes as they are returned. The same handler answers NDJSON to the fleet tool and events to the browser, which asks for `text/event-stream`; each item still goes through `@Output`. `request` is a call to the running service.',
        kind: 'run',
        logs: false,
        code: `// src/returns/returns.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class ReturnView {
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.PlainText')
  dock!: string;
}

@Controller({ path: '/returns' })
@Public()
class ReturnsController {
  @Get()
  @Output(ReturnView) // each item is cast and filtered
  async *watch(): AsyncGenerator<ReturnView> {
    for (const [bikeId, dock] of [['b-17', 'Alsancak-3'], ['b-21', 'Konak-1']]) {
      yield Object.assign(new ReturnView(), { bikeId, dock });
    }
  }
}

const app = await testKit.app({ classes: [ReturnsController, HttpServerHost] }); // hide
const request = async (line: string, body?: unknown, headers?: Record<string, string>) => { const [method, path] = line.split(' '); const res = await app.inject({ method, path, body, headers } as never); return { status: res.status, body: res.body, contentType: res.contentType }; }; // hide
const fleetTool = await request('GET /returns');
out('fleetTool.contentType', fleetTool.contentType);
out('fleetTool.body', fleetTool.body);

const browser = await request('GET /returns', undefined, { accept: 'text/event-stream' });
out('browser.contentType', browser.contentType);
out('browser.body', browser.body);
await app.stop(); // hide`,
      },
    ],
    nest: '`@Sse()` with an rxjs `Observable<MessageEvent>`; NDJSON is a `StreamableFile` or the response object written by hand.',
  },
  {
    id: 'commands',
    level: 'build',
    label: 'A command of the application’s own command line',
    summary:
      'An import, a backfill or a one-off repair needs the application’s config, services and connections, but is run by a person with arguments: `node dist/main.js import-users --file users.csv --dry-run`. `@Command({ name, description, options, help })` of `@leyyo/core` (2.0.267) makes a class such a command: the container creates it (it injects like a service, without `@Injectable`), the start registers it as a task under its name, and the first argument of the process selects it. The class implements `CommandHandler` (`run(options, args)`): `options` cast into the DTO of the command, `args` the arguments that are no options (`import-users a.csv b.csv`, and all after `--`). `name` is kebab-case, dotted when it has an area (`users.import`), never `list` or `help`; `description` is one sentence for `--help`, and `help` one sentence per option, by field name.\n\n**The options are a DTO.** Each field is an option, `--dry-run` for `dryRun`, cast and validated by the same input pipeline as a request (`--batch-size 50` is an integer with its `min` and its default): `--name value` or `--name=value`, a boolean as `--name` or `--no-name`, a list by repeating the option, and `--` ends the options. A command without a DTO takes no options.\n\n**Help and exit codes.** `--help` lists the commands, `<command> --help` its options with their types, defaults and what is required, read from the DTO, and the start ends there. The command runs as a task runs: the bootstrap stage only (no server listens, no consumer takes messages), the command, the shutdown, exit code 0; 1 when `run` throws; 2 for a usage error. A usage error is `CommandUsageError`: a command nothing defines, an option the command does not declare, an option without its value, or options that do not pass the DTO (its first cause is the `ValidationError`); the start prints its message and its `usage` on stderr, without a log line, before anything opens, since it is the caller’s mistake, not a failure of the application. A command is a task, so `leyyo run <command>` reaches it as well.\n\n**From the CLI.** `leyyo g command import-users --fields file:text,batchSize:integer=100` (cli 2.0.150) writes `src/commands/import-users.command.ts`: the options DTO, the `@Command` class with `run()` and its test; `leyyo list commands` shows the commands of an application, or of every workspace of a monorepo, with their descriptions and options, as `--help` writes them, read from the sources without starting anything (the CLI page). Why this way: one way to describe input; the DTO a developer already writes for a body or a query describes the options too, with the same types and rules, and the help cannot drift from what is checked.\n\n**Proven end to end.** In an application of `leyyo new` installed from the registry, the file and the test of `leyyo g command` pass the project’s check as they are written; the scaffold fails by its own key until `run` is written; then `node dist/main.js import-users --file x.csv --batch-size 5` ends with 0 and the options cast (`batchSize: 5`, 100 without the flag), `--help` with 0, an unknown command and an option that is no integer or is missing with 2 (cli 2.0.152).',
    examples: [
      {
        id: 'handlers-command',
        title: 'Importing the riders of a partner from a file',
        intro:
          'A partner shop sent its riders as a CSV, and the first import was a script that opened its own database connection with a password copied from a `.env`. Now it is a command of the rentals service: it runs with the service’s config and its `RiderService`, and a wrong option is refused before anything opens.',
        kind: 'code',
        code: `// src/commands/import-riders.command.ts
import { Command, Dto, Field, inject, type CommandHandler } from '@leyyo/core';
import { RiderService } from '../riders/rider.service.ts';

@Dto()
class ImportRidersOptions {
  @Field('leyyo.core.PlainText')
  file!: string;

  @Field('leyyo.core.Integer<{ min: 1, default: 100 }>')
  batchSize!: number;

  @Field('boolean | undefined')
  dryRun?: boolean;
}

@Command({
  name: 'import-riders',
  description: 'Imports riders from a CSV file',
  options: ImportRidersOptions,
  help: { file: 'The CSV file to read' },
})
export class ImportRidersCommand implements CommandHandler<ImportRidersOptions> {
  private readonly riders = inject(RiderService);

  async run(options: ImportRidersOptions): Promise<void> {
    await this.riders.importFile(options.file, { batchSize: options.batchSize, dryRun: options.dryRun === true });
  }
}

// $ node dist/main.js import-riders --file riders.csv --batch-size 50 --dry-run   exit code 0
// $ node dist/main.js import-riders --help                                       its options
// $ node dist/main.js import-riders --batch-size 0                               exit code 2`,
        result:
          'A missing --file or a --batch-size below 1 is a CommandUsageError: its message and the usage on stderr, exit code 2; a run that throws exits with 1.',
      },
    ],
    nest: 'nest-commander adds commands through a second entry and a `CommandFactory`, with its own option parsers next to the DTOs of the routes.',
  },
  {
    id: 'transport',
    level: 'extend',
    label: 'A transport of your own',
    summary:
      'Every transport of leyyo (HTTP, GraphQL, gRPC, WebSocket, events, cron, MQTT) runs its handlers through the same pipeline, and a new one does too: it names its context (`registry.defineContext`), defines a host decorator for its classes (`defineHost`) and an endpoint decorator for their methods (`defineEndpoint`), and compiles each handler once at startup (`compileHandler`). A call is `plan.invoke(raw)`: the enrichers, the checks, the input pipeline, the interceptors, the handler, the output cast and the response pipes, with a time limit, in a context of its own; it never throws, it answers a result. Middleware that names no contexts runs on the new transport as it is; one that names its contexts (`@Timeout` of the core: http, graphql, grpc, ...) is refused there when the handler is compiled (`leyyo.core.middleware.wrong-context`), so it never seems to work while it does nothing. An input that fails its checks comes back as a result with the error (a `ValidationError` with the paths of the problems).',
    examples: [
      {
        id: 'handlers-transport',
        title: 'Rent a bike by text message',
        intro:
          'In a village with weak data, riders asked to rent by SMS. The SMS gateway posts each text to us; a small transport of our own turns it into a call through the same pipeline, so the input is checked like any request. No server here: the transport is the code that calls `invoke`.',
        kind: 'run',
        logs: false,
        code: `// src/sms/sms.transport.ts
import { compileHandler, Container, defineEndpoint, defineHost, defineNamespace, Field, Input, Output, registry } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.sms');

registry.defineContext('sms');
const hostDef = defineHost({ fqn: FQN.of('SmsHandler'), context: 'sms' });
const SmsHandler = hostDef.factory(() => hostDef.decorate());
const keywordDef = defineEndpoint<string>({ fqn: FQN.of('OnKeyword'), context: 'sms' });
const OnKeyword = keywordDef.factory((keyword: string) => keywordDef.decorate(keyword));

class TextDto {
  @Field('leyyo.core.PlainText')
  from!: string;

  @Field('leyyo.core.PlainText')
  @MinLength(2)
  body!: string;
}
class ReplyDto {
  @Field('leyyo.core.PlainText')
  text!: string;
}

// src/sms/rental.texts.ts
@SmsHandler()
class RentalTexts {
  @OnKeyword('RENT')
  @Input(TextDto)
  @Output(ReplyDto)
  rent(input: TextDto): ReplyDto {
    return Object.assign(new ReplyDto(), { text: \`Bike \${input.body.split(' ')[1]} is yours for an hour\` });
  }
}

// The transport, once at startup: one plan per handler.
const container = new Container({ classes: [RentalTexts] }); // hide
const plan = compileHandler(RentalTexts, 'rent', { container });
// every text the gateway posts
const reply = await plan.invoke({ from: '+90 555 010 2030', body: 'RENT b-17' });
if (reply.ok) out('reply.body', reply.body); // what the gateway texts back`,
      },
    ],
    nest: 'A custom transport strategy of `@nestjs/microservices` (`CustomTransportStrategy`) with `@MessagePattern`; the pipes, guards and interceptors run, configured per transport.',
  },
  {
    id: 'transport-tools',
    level: 'extend',
    label: 'For transport authors: hosts, middleware definitions and time',
    summary:
      'A transport finds its classes with `hostOf(cls)`: the entry of the host decorator a class carries (category `host`), or `undefined`. A middleware definition is a `MiddlewareDef`, the `DecoratorDef` that `defineEnricher`, `defineCheck` and `defineInterceptor` answer (`registry.get(decorator)` gives it back): it adds `middlewareKind` (`enricher`, `check`, `interceptor`), the `stage` (`request` unless it is `input`) and `failure` of a check, what an interceptor `wraps`, its `after` order, and `setCallback` (once, before the lock; `hasCallback` tells whether it was set, and a middleware without one fails `compileHandler`). Durations go through `durationLimits`: `validate` refuses limits that are not positive and ascending (`leyyo.core.duration.invalid-limits`, what `@Duration` runs as the class is defined), `merge` takes them key by key with the later winning (application, class, method), `classify` names the highest limit a duration passed (`expected`, `info`, `warn`, `error`, the log level of the line). The messaging areas (brokers, MQTT, pub/sub, queues) share `timeLimits`: `graceOf(timeoutMs)` is the time a handler that ran out of its time still gets before it is given up (5 % of the timeout, at least a second, unless `handlerGraceMs` is set: `graceOf(10_000)` is 1000, `graceOf(60_000)` is 3000), `outlasts(work, ms)` answers whether the work is still running after `ms` (`false` for work that ends in time) and clears its timer either way.',
    examples: [
      {
        id: 'handlers-transport-tools',
        title: 'The SMS transport picks its classes',
        intro:
          'An application has hundreds of classes; the SMS transport wants only those that carry its host decorator, and asks the registry instead of a list kept by hand.',
        kind: 'run',
        logs: false,
        code: `// src/sms/sms.transport.ts
import { defineHost, defineNamespace, hostOf } from '@leyyo/core';

const FQN = defineNamespace('velo.sms');

const hostDef = defineHost({ fqn: FQN.of('TextHandler'), context: 'http' });
const TextHandler = hostDef.factory(() => hostDef.decorate());

@TextHandler()
class RentalTexts {}
class PriceFormatter {}

const hosts = [RentalTexts, PriceFormatter].filter((cls) => hostOf(cls) !== undefined).map((cls) => cls.name);
out('hosts', hosts);
out('hostOf(RentalTexts)?.def.fqn', hostOf(RentalTexts)?.def.fqn);`,
      },
      {
        id: 'handlers-transport-tools-durations',
        title: 'The level of a slow text',
        intro:
          'The application expects a call in 100 ms and warns at a second; the SMS handlers are stricter and warn at 400 ms. The transport merges the two and asks which level a duration reached.',
        kind: 'run',
        logs: false,
        code: `// src/sms/sms.transport.ts
import { durationLimits } from '@leyyo/core';

const limits = durationLimits.merge({ expectedMs: 100, warnMs: 1000 }, { warnMs: 400 }); // application, then method
out('limits', limits);

out('durationLimits.classify(250, limits)', durationLimits.classify(250, limits));
out('durationLimits.classify(900, limits)', durationLimits.classify(900, limits));`,
      },
    ],
    nest: 'Nest has no shared helpers for a transport: a custom strategy decides its own time limits and finds its handlers by the patterns it was given.',
  },
  {
    id: 'author-options',
    level: 'extend',
    label: 'For package authors: streamed inputs and typed-by-schema tags',
    summary:
      'Three options of the pipeline for whoever defines endpoint and middleware decorators. `compileHandler(cls, member, { streamInput: true })` compiles a handler that takes a stream (a gRPC client or bidi stream): the transport passes an async iterable as the raw input, `@Input` is the type of one item, and each item goes through the input pipeline as the handler reads it, not the whole value at once; a bad item ends the stream with the error a unary input would get (a `ValidationError`, 422). It is explicit: without it an iterable input is refused as a whole, and with it a raw input that is not an async iterable fails the call with the developer error `leyyo.core.handler.not-a-stream`. An endpoint decorator whose transport types the input and the answer by a schema of its own (the `.proto` of a proto-first gRPC method, the SDL of a schema-first GraphQL field) says so with `defineEndpoint({ ..., typedBySchema: true })`, which tags it `TYPED_BY_SCHEMA_TAG` (`typed-by-schema`; per handler, the `typedBySchema` option of `compileHandler`): its handlers are not refused without `@Input` / `@Output`, get the input as the transport decoded it, and their result goes back as it is. A middleware that makes the answer from the result itself (`@Download` of `@leyyo/server` writes it as a file) carries `ANSWERS_RESULT_TAG` (`answers-result`) in its `tags`: a handler with it may return a value without `@Output`. One that only sometimes answers (a redirect whose address may be `undefined`) is not tagged, since the result then goes out as usual.',
    examples: [
      {
        id: 'handlers-author-options',
        title: 'Odometer readings uploaded as a stream',
        intro:
          'The e-bikes upload their odometer readings in one long stream at night. Each reading is checked as the handler reads it, so a bad one stops that upload without waiting for the end. No server: the transport is the code that calls `invoke`.',
        kind: 'run',
        logs: false,
        code: `// an RPC package and src/fleet/odometer.service.ts
import { compileHandler, Container, defineEndpoint, defineHost, defineNamespace, Field, Input, RawOutput, registry } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.rpc');

registry.defineContext('velo-rpc');
const hostDef = defineHost({ fqn: FQN.of('RpcService'), context: 'velo-rpc' });
const RpcService = hostDef.factory(() => hostDef.decorate());
const methodDef = defineEndpoint<string>({ fqn: FQN.of('RpcMethod'), context: 'velo-rpc' });
const RpcMethod = methodDef.factory((name: string) => methodDef.decorate(name));

class ReadingDto {
  @Field('leyyo.core.PlainText')
  @MinLength(2)
  bikeId!: string;

  @Field('leyyo.core.Integer')
  km!: number;
}

@RpcService()
class Odometer {
  @RpcMethod('Upload')
  @Input(ReadingDto)
  @RawOutput()
  async upload(readings: AsyncIterable<ReadingDto>) {
    let km = 0;
    for await (const reading of readings) km += reading.km;
    return { km };
  }
}

async function* stream(items: unknown[]) {
  for (const item of items) yield item;
}

const container = new Container({ classes: [Odometer] }); // hide
const upload = compileHandler(Odometer, 'upload', { container, streamInput: true });

const total = await upload.invoke(stream([{ bikeId: 'b-17', km: '12' }, { bikeId: 'b-17', km: 30 }]));
if (total.ok) out('total.body', total.body);

const refused = await upload.invoke(stream([{ bikeId: 'b-17', km: 5 }, { bikeId: 'b', km: 1 }]));
if (!refused.ok) out('refused.error.name', refused.error.name); // a 422, the second reading had no bike id`,
      },
      {
        id: 'handlers-author-options-tags',
        title: 'Handlers without @Output, and why they may be',
        intro:
          'The mileage service is proto-first: its `.proto` already types every method, and writing DTOs again would be two truths. The export is written as a file by a middleware, so its result is never sent as it is. Both say so, and neither is refused.',
        kind: 'run',
        logs: false,
        code: `// a gRPC-like package and src/fleet/mileage.service.ts
import { ANSWERS_RESULT_TAG, compileHandler, Container, defineEndpoint, defineHost, defineInterceptor, defineNamespace, registry } from '@leyyo/core';

const FQN = defineNamespace('velo.proto');

registry.defineContext('velo-proto');
const hostDef = defineHost({ fqn: FQN.of('ProtoService'), context: 'velo-proto' });
const ProtoService = hostDef.factory(() => hostDef.decorate());
const methodDef = defineEndpoint<string>({ fqn: FQN.of('ProtoMethod'), context: 'velo-proto', typedBySchema: true });
const ProtoMethod = methodDef.factory((name: string) => methodDef.decorate(name));
const plainDef = defineEndpoint<string>({ fqn: FQN.of('PlainMethod'), context: 'velo-proto' });
const PlainMethod = plainDef.factory((name: string) => plainDef.decorate(name));
const asFileDef = defineInterceptor({ fqn: FQN.of('AsFile'), contexts: ['velo-proto'], tags: [ANSWERS_RESULT_TAG] });
const AsFile = asFileDef.factory(() => asFileDef.decorate());
asFileDef.setCallback(async (_ctx, _options, call) => \`file of \${JSON.stringify(await call())}\`);

@ProtoService()
class Mileage {
  @ProtoMethod('Total') // the .proto types it
  total(input: { bikeId: string }) {
    return { bikeId: input.bikeId, km: 120 };
  }

  @PlainMethod('Export')
  @AsFile() // answers the result itself
  exportAll() {
    return { rows: 2 };
  }
}

const container = new Container({ classes: [Mileage] }); // hide

const total = await compileHandler(Mileage, 'total', { container }).invoke({ bikeId: 'b-17' });
if (total.ok) out('total.body', total.body);

const exported = await compileHandler(Mileage, 'exportAll', { container }).invoke(undefined);
if (exported.ok) out('exported.body', exported.body);`,
      },
    ],
    nest: 'A client stream of `@nestjs/microservices` gRPC is an rxjs `Observable` of raw messages; a `ValidationPipe` does not see its items, and an untyped answer is never refused.',
  },
];
