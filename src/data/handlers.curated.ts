/**
 * The handlers page (`/handlers/`), in four parts: a route with its input and output, the three kinds of
 * middleware of your own and their order, time limits, and answers streamed item by item. Each
 * example's code is shown as it is written here and run as it is by
 * `npm run examples:generate handlers` (`commands/examples.cjs`); its outputs go into
 * `handlers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const HANDLERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'route',
    level: 'beginner',
    label: 'A route, its input and its output',
    summary:
      'A handler is a method of a controller. `@Input` names the DTO of its input: the body is cast, checked and refused with every problem at its path before the handler runs, so the handler gets a typed, valid object. `@Output` names the DTO of its answer: the output pipes run, and fields that never leave (`@Exclude`, `@Secret`) are left out, whatever the handler returned. The same handler serves HTTP, GraphQL, WebSocket or a message, by its decorators.',
    examples: [
      {
        id: 'handlers-route',
        title: 'Booking a rental',
        intro:
          'The handler sees `input.hours` as a number; the answer leaves out the internal note.',
        kind: 'run',
        logs: false,
        code: `import { Exclude, Field, Input, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { MinLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class NewRentalDto {
  @Field('leyyo.core.PlainText') @MinLength(3) bikeId!: string;
  @Field('leyyo.core.Integer') hours!: number;
}

class RentalView {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.Integer') totalEur!: number;
  @Field('leyyo.core.PlainText') @Exclude() deskNote!: string;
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

const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
const ok = await app.inject({ method: 'POST', path: '/rentals', body: { bikeId: 'b-17', hours: '3' } });
out('a good body', { status: ok.status, body: ok.body });
const bad = await app.inject({ method: 'POST', path: '/rentals', body: { bikeId: 'b', hours: 'three' } });
out('a bad body', {
  status: bad.status,
  paths: (bad.body as { items: { params: { path: string } }[] }).items.map((i) => i.params.path),
});
await app.stop();`,
      },
    ],
    nest: '`@Body() dto: NewRentalDto` with a global `ValidationPipe({ transform: true })`, and `ClassSerializerInterceptor` for the answer; the type of the answer is not declared to the framework.',
  },
  {
    id: 'middleware',
    level: 'expert',
    label: 'Middleware of your own, in a fixed order',
    summary:
      'Three kinds, each defined once and written as a decorator on a controller or a method (or `pipeline.use` for the whole application): an enricher writes into the call’s context, a check answers yes or no and its `false` is the error it names, an interceptor wraps the handler. They run in that order: enrichers, the checks of the request, the input pipeline, the checks of the input, interceptors, the handler; `after` orders two of one kind. A middleware lists the transports it joins (`http`, `ws`, `event`, ...).',
    examples: [
      {
        id: 'handlers-middleware',
        title: 'The shop of the call, its opening hours and a trace',
        intro: 'Each call writes down what ran; the last two are refused by a check.',
        kind: 'run',
        logs: false,
        code: `import type { HandlerContext } from '@leyyo/core';
import { defineCheck, defineEnricher, defineInterceptor, defineNamespace, Field, ForbiddenError, Input, Output, token } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.shop');

const SHOP = token<string>(FQN.of('Shop'));
const steps: string[] = [];

const shopDef = defineEnricher({ fqn: FQN.of('CurrentShop'), contexts: ['http'] });
const CurrentShop = shopDef.factory(() => shopDef.decorate());
shopDef.setCallback((ctx) => {
  steps.push('enricher: shop');
  ctx.set(SHOP, ctx.get(HTTP_REQUEST).headers['shop'] ?? 'izmir');
});

class ShopClosedError extends ForbiddenError {
  static override readonly defMessage: string = 'The shop is closed';
}
const openDef = defineCheck({
  fqn: FQN.of('ShopOpen'),
  contexts: ['http'],
  after: [CurrentShop],
  failure: ShopClosedError,
});
const ShopOpen = openDef.factory(() => openDef.decorate());
openDef.setCallback((ctx) => {
  steps.push('check: open');
  return ctx.get(SHOP) !== 'berlin';
});

class TooLongError extends ForbiddenError {
  static override readonly defMessage: string = 'Rentals of this shop are at most 8 hours';
}
const lengthDef = defineCheck({ fqn: FQN.of('ShopLength'), contexts: ['http'], stage: 'input', failure: TooLongError });
const ShopLength = lengthDef.factory(() => lengthDef.decorate());
lengthDef.setCallback((ctx) => {
  steps.push('check of the input: hours');
  return (ctx.input as { hours: number }).hours <= 8;
});

const traceDef = defineInterceptor({ fqn: FQN.of('Trace'), contexts: ['http'] });
const Trace = traceDef.factory(() => traceDef.decorate());
traceDef.setCallback(async (_ctx, _options, call) => {
  steps.push('interceptor: before');
  const result = await call();
  steps.push('interceptor: after');
  return result;
});

class BookDto {
  @Field('leyyo.core.Integer') hours!: number;
}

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
    steps.push(\`handler: \${ctx.get(SHOP)}\`);
  }
}

const app = await testKit.app({ classes: [BookController, HttpServerHost] });
const result: Record<string, unknown> = {};
for (const [label, call] of Object.entries({
  'izmir, 3 hours': { headers: { shop: 'izmir' }, body: { hours: 3 } },
  'berlin, 3 hours': { headers: { shop: 'berlin' }, body: { hours: 3 } },
  'izmir, 12 hours': { headers: { shop: 'izmir' }, body: { hours: 12 } },
})) {
  steps.length = 0;
  const answer = await app.inject({ method: 'POST', path: '/book', ...call });
  result[label] = {
    status: answer.status,
    ...(answer.status < 400 ? {} : { message: (answer.body as { message: string }).message }),
    steps: [...steps],
  };
}
out('three calls', result);
await app.stop();`,
      },
    ],
    nest: 'Middleware, guards, pipes and interceptors, four mechanisms with their own registration; a guard answers `false` with the same 403 for every guard, and a guard runs before the pipes, so it can not read the checked input.',
  },
  {
    id: 'time',
    level: 'expert',
    label: 'Time limits',
    summary:
      '`@Timeout(ms)` ends a call that takes longer with 504 (`HandlerTimeoutError` in the log; the caller gets the plain answer of a 5xx); the work itself goes on, as JavaScript can not cancel a promise, so the handler should stop what it can. Every call is measured from end to end, errors included, and its duration is logged at the level its limits give (`@Duration({ warnMs, errorMs })` per class or method, the application’s limits otherwise): a slow handler shows up in the logs without code of its own.',
    examples: [
      {
        id: 'handlers-time',
        title: 'A price list that takes too long',
        intro: 'The first route gives up after 30 ms; the second is measured against its limits.',
        kind: 'run',
        logs: false,
        code: `import { Duration, logger, Timeout } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

@Controller({ path: '/prices' })
@Public()
class PricesController {
  @Get('/live')
  @Timeout(30)
  async live(): Promise<void> {
    await wait(200);
  }

  @Get('/report')
  @Duration({ expectedMs: 5, warnMs: 20, errorMs: 1000 })
  async report(): Promise<void> {
    await wait(40);
  }
}

const app = await testKit.app({ classes: [PricesController, HttpServerHost] });
const live = await app.inject({ method: 'GET', path: '/prices/live' });
out('/prices/live', { status: live.status, body: (live.body as { name: string }).name });

const lines = logger.$testCapture();
const report = await app.inject({ method: 'GET', path: '/prices/report' });
const line = lines.find((l) => l.message === 'handler finished');
out('/prices/report', {
  status: report.status,
  logged: { level: line?.level, message: line?.message, target: line?.fields?.['target'] },
});
await app.stop();`,
      },
    ],
    nest: 'No time limit of the framework: an interceptor of your own with rxjs `timeout()`; durations are a logger or a metrics library of your own.',
  },
  {
    id: 'streams',
    level: 'expert',
    label: 'An answer item by item',
    summary:
      'A handler that returns an async iterable streams its items, each through the output pipeline: NDJSON by default, server-sent events when the client asks for them (`Accept: text/event-stream`) or the route is an `@EventStream`. A failure ends an event stream with an `error` event; a client that goes away stops the handler’s iterator; a reader too slow to keep up is cut after a time limit, so a stuck socket never holds memory. Function platforms read the stream to its end and send it at once.',
    examples: [
      {
        id: 'handlers-streams',
        title: 'Bikes coming back, as NDJSON and as events',
        intro:
          'The in-memory server of the test kit reads the stream whole, as a function platform does.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class ReturnView {
  @Field('leyyo.core.PlainText') bikeId!: string;
  @Field('leyyo.core.PlainText') dock!: string;
}

@Controller({ path: '/returns' })
@Public()
class ReturnsController {
  @Get()
  @Output(ReturnView)
  async *watch(): AsyncGenerator<ReturnView> {
    for (const [bikeId, dock] of [['b-17', 'Alsancak-3'], ['b-21', 'Konak-1']]) {
      yield Object.assign(new ReturnView(), { bikeId, dock });
    }
  }
}

const app = await testKit.app({ classes: [ReturnsController, HttpServerHost] });
const ndjson = await app.inject({ method: 'GET', path: '/returns' });
out('NDJSON', { type: ndjson.contentType, body: ndjson.body });
const events = await app.inject({ method: 'GET', path: '/returns', headers: { accept: 'text/event-stream' } });
out('server-sent events', { type: events.contentType, body: events.body });
await app.stop();`,
      },
    ],
    nest: '`@Sse()` with an rxjs `Observable<MessageEvent>`; NDJSON is a `StreamableFile` or the response object written by hand.',
  },
  {
    id: 'transport',
    level: 'guru',
    label: 'A transport of your own',
    summary:
      'Every transport of leyyo (HTTP, GraphQL, gRPC, WebSocket, events, cron, MQTT) runs its handlers through the same pipeline, and a new one does too: it names its context (`registry.defineContext`), defines a host decorator for its classes (`defineHost`) and an endpoint decorator for their methods (`defineEndpoint`), and compiles each handler once at startup (`compileHandler`). A call is `plan.invoke(raw)`: the enrichers, the checks, the input pipeline, the interceptors, the handler, the output cast and the response pipes, with a time limit, in a context of its own; it never throws, it answers a result. Middleware that names no contexts runs on the new transport as it is; one that names its contexts (`@Timeout` of the core: http, graphql, grpc, ...) is refused there when the handler is compiled, so it never seems to work while it does nothing.',
    examples: [
      {
        id: 'handlers-transport',
        title: 'Text messages as a transport',
        intro: 'A customer texts a keyword; the handler answers what the SMS gateway sends back.',
        kind: 'run',
        logs: false,
        code: `import { compileHandler, Container, defineEndpoint, defineHost, defineNamespace, Field, Input, Output, registry, Timeout } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.sms');

registry.defineContext('sms');
const hostDef = defineHost({ fqn: FQN.of('SmsHandler'), context: 'sms' });
const SmsHandler = hostDef.factory(() => hostDef.decorate());
const keywordDef = defineEndpoint<string>({ fqn: FQN.of('OnKeyword'), context: 'sms' });
const OnKeyword = keywordDef.factory((keyword: string) => keywordDef.decorate(keyword));

class TextDto {
  @Field('leyyo.core.PlainText') from!: string;
  @Field('leyyo.core.PlainText') @MinLength(2) body!: string;
}
class ReplyDto {
  @Field('leyyo.core.PlainText') text!: string;
}

@SmsHandler()
class RentalTexts {
  @OnKeyword('RENT')
  @Input(TextDto)
  @Output(ReplyDto)
  rent(input: TextDto): ReplyDto {
    return Object.assign(new ReplyDto(), { text: \`Bike \${input.body.split(' ')[1]} is yours for an hour\` });
  }
}

@SmsHandler()
class SlowTexts {
  @OnKeyword('REPORT')
  @Timeout(1000) // names the contexts it runs in; sms is not one of them
  report(): void {}
}

// The transport, once at startup: one plan per handler.
const container = new Container({ classes: [RentalTexts, SlowTexts] });
const plan = compileHandler(RentalTexts, 'rent', { container });
out('the plan', { context: plan.context, keyword: plan.endpoints[0]?.options });
try {
  compileHandler(SlowTexts, 'report', { container });
} catch (e) {
  out('a middleware of other contexts', (e as { code: string }).code);
}

// Every text that comes in:
for (const raw of [{ from: '+90 555 010 2030', body: 'RENT b-17' }, { from: '+90 555 010 2030', body: 'R' }]) {
  const result = await plan.invoke(raw);
  out(\`"\${raw.body}"\`, result.ok ? result.body : { error: result.error.name, paths: (result.error as { items?: { params: { path: string } }[] }).items?.map((i) => i.params.path) });
}`,
      },
    ],
    nest: 'A custom transport strategy of `@nestjs/microservices` (`CustomTransportStrategy`) with `@MessagePattern`; the pipes, guards and interceptors run, configured per transport.',
  },
  {
    id: 'transport-tools',
    level: 'guru',
    label: 'For transport authors: hosts, middleware definitions and time',
    summary:
      'A transport finds its classes with `hostOf(cls)`: the entry of the host decorator a class carries (category `host`), or `undefined`. A middleware definition is a `MiddlewareDef`, the `DecoratorDef` that `defineEnricher`, `defineCheck` and `defineInterceptor` answer: it adds `middlewareKind` (`enricher`, `check`, `interceptor`), the `stage` and `failure` of a check, what an interceptor `wraps`, its `after` order, and `setCallback` (once, before the lock; a middleware without one fails `compileHandler`). Durations go through `durationLimits`: `validate` refuses limits that are not positive and ascending (`leyyo.core.duration.invalid-limits`, what `@Duration` runs as the class is defined), `merge` takes them key by key with the later winning (application, class, method), `classify` names the highest limit a duration passed (`expected`, `info`, `warn`, `error`, the log level of the line). The messaging areas (brokers, MQTT, pub/sub, queues) share `timeLimits`: `graceOf(timeoutMs)` is the time a handler that ran out of its time still gets before it is given up (5 % of the timeout, at least a second, unless `handlerGraceMs` is set), `outlasts(work, ms)` answers whether the work is still running after `ms` and clears its timer either way.',
    examples: [
      {
        id: 'handlers-transport-tools',
        title: 'The tools a transport uses, one by one',
        intro: 'No server: each call as a transport makes it.',
        kind: 'run',
        logs: false,
        code: `import { defineCheck, defineHost, defineNamespace, DeveloperError, durationLimits, ForbiddenError, hostOf, MiddlewareDef, registry, timeLimits } from '@leyyo/core';

const SMS = defineNamespace('velo.sms');
const SHOP = defineNamespace('velo.shop');

const hostDef = defineHost({ fqn: SMS.of('TextHandler'), context: 'http' });
const TextHandler = hostDef.factory(() => hostDef.decorate());
@TextHandler()
class RentalTexts {}
class Helper {}
out('hosts', { RentalTexts: hostOf(RentalTexts)?.def.fqn ?? null, Helper: hostOf(Helper)?.def.fqn ?? null });

const hoursDef = defineCheck({ fqn: SHOP.of('OpeningHours'), contexts: ['http'], failure: ForbiddenError });
const OpeningHours = hoursDef.factory(() => hoursDef.decorate());
const def = registry.get(OpeningHours);
out('a middleware definition', {
  isMiddlewareDef: def instanceof MiddlewareDef,
  kind: def.middlewareKind,
  stage: def.stage,
  failure: def.failure?.name,
  hasCallback: def.hasCallback,
});

const limits = durationLimits.merge({ expectedMs: 100, warnMs: 1000 }, { warnMs: 400 });
out('merged limits', limits);
out('classified', [50, 250, 900].map((ms) => \`\${ms} ms: \${durationLimits.classify(ms, limits)}\`));
try {
  durationLimits.validate({ warnMs: 500, errorMs: 200 });
} catch (e) {
  out('limits out of order', (e as DeveloperError).code);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
out('grace', { 'of 10 s': timeLimits.graceOf(10_000), 'of 60 s': timeLimits.graceOf(60_000) });
out('outlasts', {
  'a 5 ms job, 50 ms limit': await timeLimits.outlasts(wait(5), 50),
  'a 50 ms job, 5 ms limit': await timeLimits.outlasts(wait(50), 5),
});`,
      },
    ],
    nest: 'Nest has no shared helpers for a transport: a custom strategy decides its own time limits and finds its handlers by the patterns it was given.',
  },
  {
    id: 'author-options',
    level: 'guru',
    label: 'For package authors: streamed inputs and typed-by-schema tags',
    summary:
      'Three options of the pipeline for whoever defines endpoint and middleware decorators. `compileHandler(cls, member, { streamInput: true })` compiles a handler that takes a stream (a gRPC client or bidi stream): the transport passes an async iterable as the raw input, `@Input` is the type of one item, and each item goes through the input pipeline as the handler reads it, not the whole value at once; a bad item ends the stream with the error a unary input would get (a `ValidationError`, 422). It is explicit: without it an iterable input is refused as a whole, and with it a raw input that is not an async iterable fails the call with the developer error `leyyo.core.handler.not-a-stream`. An endpoint decorator whose transport types the input and the answer by a schema of its own (the `.proto` of a proto-first gRPC method, the SDL of a schema-first GraphQL field) says so with `defineEndpoint({ ..., typedBySchema: true })`, which tags it `TYPED_BY_SCHEMA_TAG` (`typed-by-schema`; per handler, the `typedBySchema` option of `compileHandler`): its handlers are not refused without `@Input` / `@Output`, get the input as the transport decoded it, and their result goes back as it is. A middleware that makes the answer from the result itself (`@Download` of `@leyyo/server` writes it as a file) carries `ANSWERS_RESULT_TAG` (`answers-result`) in its `tags`: a handler with it may return a value without `@Output`. One that only sometimes answers (a redirect whose address may be `undefined`) is not tagged, since the result then goes out as usual.',
    examples: [
      {
        id: 'handlers-author-options',
        title:
          'An upload read item by item, a schema-typed endpoint, a result-answering middleware',
        intro: 'No server: the transport is the loop that calls `invoke`.',
        kind: 'run',
        logs: false,
        code: `import { ANSWERS_RESULT_TAG, compileHandler, Container, defineEndpoint, defineHost, defineInterceptor, defineNamespace, Field, Input, RawOutput, registry, TYPED_BY_SCHEMA_TAG } from '@leyyo/core';
import { MinLength } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.rpc');

registry.defineContext('velo-rpc');
const hostDef = defineHost({ fqn: FQN.of('RpcService'), context: 'velo-rpc' });
const RpcService = hostDef.factory(() => hostDef.decorate());
const methodDef = defineEndpoint<string>({ fqn: FQN.of('RpcMethod'), context: 'velo-rpc' });
const RpcMethod = methodDef.factory((name: string) => methodDef.decorate(name));
const protoDef = defineEndpoint<string>({ fqn: FQN.of('ProtoMethod'), context: 'velo-rpc', typedBySchema: true });
const ProtoMethod = protoDef.factory((name: string) => protoDef.decorate(name));
const asFileDef = defineInterceptor({ fqn: FQN.of('AsFile'), contexts: ['velo-rpc'], tags: [ANSWERS_RESULT_TAG] });
const AsFile = asFileDef.factory(() => asFileDef.decorate());
asFileDef.setCallback(async (_ctx, _options, call) => \`file of \${JSON.stringify(await call())}\`);

class ReadingDto {
  @Field('leyyo.core.PlainText') @MinLength(2) bikeId!: string;
  @Field('leyyo.core.Integer') km!: number;
}

@RpcService()
class Odometer {
  @RpcMethod('Upload')
  @Input(ReadingDto)
  @RawOutput()
  async upload(readings: AsyncIterable<ReadingDto>) {
    let km = 0;
    for await (const r of readings) km += r.km;
    return { km };
  }

  @ProtoMethod('Total') // the .proto types it: no @Input, no @Output
  total(input: { bikeId: string }) {
    return { bikeId: input.bikeId, km: 120 };
  }

  @RpcMethod('Export')
  @AsFile() // answers the result itself: no @Output
  exportAll() {
    return { rows: 2 };
  }
}

async function* stream(items: unknown[]) {
  for (const item of items) yield item;
}
const container = new Container({ classes: [Odometer] });
const upload = compileHandler(Odometer, 'upload', { container, streamInput: true });
const ok = await upload.invoke(stream([{ bikeId: 'b-17', km: '12' }, { bikeId: 'b-17', km: 30 }]));
const bad = await upload.invoke(stream([{ bikeId: 'b-17', km: 5 }, { bikeId: 'b', km: 1 }]));
const notStream = await upload.invoke({ bikeId: 'b-17', km: 5 });
out('streamed input', {
  ok: ok.ok ? ok.body : null,
  aBadItem: bad.ok ? null : { status: bad.status, name: bad.error.name },
  notAStream: notStream.ok ? null : { status: notStream.status },
});
out('tags', { TYPED_BY_SCHEMA_TAG, ANSWERS_RESULT_TAG });
const total = await compileHandler(Odometer, 'total', { container }).invoke({ bikeId: 'b-17' });
const exported = await compileHandler(Odometer, 'exportAll', { container }).invoke(undefined);
out('typed by schema', total.ok ? total.body : total.error.name);
out('answered by the middleware', exported.ok ? exported.body : exported.error.name);`,
      },
    ],
    nest: 'A client stream of `@nestjs/microservices` gRPC is an rxjs `Observable` of raw messages; a `ValidationPipe` does not see its items, and an untyped answer is never refused.',
  },
];
