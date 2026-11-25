/**
 * The call context page (`/call-context/`): how a context starts, its typed fields and
 * their rules, how it follows the call through `await` and timers, and how it crosses to another
 * service. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate asl` (`commands/examples.cjs`); its outputs (the `out(...)` calls and
 * the log lines it writes) go into `asl.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiExample, PiiSink } from './pii.curated.ts';

/** A section of the page: what it shows, its examples, the NestJS 12.6 way. */
export type AslSection = PiiSink;
export type AslExample = PiiExample;

export const ASL_SECTIONS: readonly AslSection[] = [
  {
    id: 'fields',
    label: 'Typed fields, cast where they are set',
    summary:
      'A context holds the values of one call: who calls, for which tenant, in which language. A rule set names its fields once, with their types; a value set from a header (`"5"`) is cast to its type, and a field nobody set reads its default.',
    examples: [
      {
        id: 'asl-fields',
        title: 'A rule set and a call',
        intro:
          'Every call runs in a context of its kind (`http`, `event`, `cli`, ...); a transport starts it, a test starts it with `asl.run`.',
        kind: 'run',
        code: `import { asl, defineAslRules } from '@leyyo/core';

const shop = defineAslRules<{ tenant: string; branch: number; locale: string }>(
  'velo.shop.ShopContext',
  {
    tenant: 'leyyo.core.PlainText',
    branch: 'leyyo.core.Integer',
    locale: { type: 'leyyo.core.PlainText', default: 'en' },
  },
);

asl.run('http', () => {
  shop.setAll({ tenant: 'izmir', branch: '5' as unknown as number });
  out('read in the call', { tenant: shop.tenant, branch: shop.branch, locale: shop.locale });
});
out('read outside a call', { tenant: shop.tenant ?? null, isActive: asl.isActive });`,
      },
    ],
    nest: 'nestjs-cls keeps a store per request (`ClsService.set` / `get`, typed through a `ClsStore` interface); a value is stored as it is given, with no type cast and no default per key.',
  },
  {
    id: 'follows',
    label: 'It follows the call',
    summary:
      'The context lives as long as the call and everything it starts: after an `await`, in a timer, in parallel work. Two calls at the same time never see each other’s values.',
    examples: [
      {
        id: 'asl-follows',
        title: 'Through await and timers, apart from other calls',
        intro: 'Node.js carries the context (`AsyncLocalStorage`); no value is passed by hand.',
        kind: 'run',
        code: `import { asl, defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('TenantContext'), {
  tenant: 'leyyo.core.PlainText',
});
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function priceList(): Promise<string> {
  await pause(5);
  return \`prices of \${shop.tenant ?? 'nobody'}\`;
}

const [izmir, berlin] = await Promise.all([
  asl.run('http', async () => {
    shop.set('tenant', 'izmir');
    return priceList();
  }),
  asl.run('http', async () => {
    shop.set('tenant', 'berlin');
    return priceList();
  }),
]);
out('two calls at once', { izmir, berlin });`,
      },
    ],
    nest: 'nestjs-cls carries its store through `AsyncLocalStorage` as well; work started outside a request (a timer of a cron job, a message handler) needs a store of its own (`cls.run`), set up by hand.',
  },
  {
    id: 'rules',
    label: 'Rules on a field',
    summary:
      'A field says how it may be set: once per call (`setOnce`, an identity or a tenant), only in some kinds of call (`kinds`, a topic only in an event), only with a value of its type. A wrong set fails at once, with the field and the call kind.',
    examples: [
      {
        id: 'asl-rules',
        title: 'Set once, the right kind, the right type',
        intro: 'Each broken rule is a developer error with a key of its own.',
        kind: 'run',
        code: `import { asl, defineAslRules, DeveloperError } from '@leyyo/core';

const userCtx = defineAslRules<{ userId: string; topic: string; quota: number }>(
  'velo.shop.UserContext',
  {
    userId: { type: 'leyyo.core.PlainText', setOnce: true },
    topic: { type: 'leyyo.core.PlainText', kinds: ['event'] },
    quota: 'leyyo.core.Integer',
  },
);

const keyOf = (set: () => void): string => {
  try {
    set();
    return 'set';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};

asl.run('http', () => {
  userCtx.set('userId', 'u-1042');
  out('setOnce, a second time', keyOf(() => userCtx.set('userId', 'u-2001')));
  out('kinds: [event], in an http call', keyOf(() => userCtx.set('topic', 'orders.order-placed')));
  out('an Integer given a text', keyOf(() => userCtx.set('quota', 'many' as unknown as number)));
});`,
      },
    ],
    nest: 'nestjs-cls stores any value under any key; rules like these are code of your own around `set`.',
  },
  {
    id: 'memo',
    label: 'Once per call',
    summary:
      'A value that costs something (the permissions of the caller, a tenant’s settings) is computed once per call and shared by everything in it, also by parallel work that asks before the first answer came.',
    examples: [
      {
        id: 'asl-memo',
        title: 'Computed once, asked three times',
        intro: '`asl.memo` keeps the value, or the pending promise, in the context of the call.',
        kind: 'run',
        code: `import { asl, defineNamespace, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const PERMISSIONS = token<Promise<string[]>>(FQN.of('Permissions'));
let loads = 0;
const permissions = () =>
  asl.memo(PERMISSIONS, async () => {
    loads++;
    return ['rentals.book', 'rentals.cancel'];
  });

await asl.run('http', async () => {
  const [a, b, c] = await Promise.all([permissions(), permissions(), permissions()]);
  out('in one call', { loads, isSame: a === b && b === c });
});
await asl.run('http', () => permissions());
out('after a second call', { loads });`,
      },
    ],
    nest: 'A request-scoped provider does the same (`Scope.REQUEST`), at the price of building its whole chain of providers again for every request.',
  },
  {
    id: 'across',
    label: 'Across services',
    summary:
      'A field marked `propagate` (the language, a tenant) travels to the services the call reaches, in the `baggage` header that clients of leyyo write on their own. Personal data never travels. On the other side the values are a suggestion: read only from a trusted kind of call, and a local set replaces them, even of a `setOnce` field.',
    examples: [
      {
        id: 'asl-across',
        title: 'The headers of an outgoing call, read on the other side',
        intro:
          'Clients of leyyo (`HttpClient`, brokers, gRPC) call `propagation.toHeaders`; a server calls `fromInbound` as a call starts.',
        kind: 'run',
        code: `import { asl, defineAslRules, propagation } from '@leyyo/core';

const shop = defineAslRules<{ locale: string; tenant: string; userId: string }>(
  'velo.shop.TravelContext',
  {
    locale: { type: 'leyyo.core.PlainText', propagate: true },
    tenant: { type: 'leyyo.core.PlainText', propagate: true, setOnce: true },
    userId: { type: 'leyyo.core.PlainText', pii: true },
  },
);

const headers: Record<string, string> = {};
asl.run('http', () => {
  shop.setAll({ locale: 'tr', tenant: 'izmir', userId: 'u-emma-clark' });
  propagation.toHeaders(headers);
});
out('the outgoing headers', headers);

asl.run('http', () => {
  propagation.fromInbound(headers, { trusted: false });
  out('from an untrusted caller', { locale: shop.locale ?? null, tenant: shop.tenant ?? null });
});
asl.run('http', () => {
  propagation.fromInbound(headers, { trusted: true });
  shop.set('tenant', 'berlin');
  out('from a trusted caller, then set here', { locale: shop.locale, tenant: shop.tenant });
});`,
      },
    ],
    nest: 'nestjs-cls stays in the process; carrying a value to another service means writing it into the request by hand (or through OpenTelemetry baggage), and reading it back on the other side.',
  },
  {
    id: 'call-fields',
    level: 'expert',
    label: 'What a call knows about itself',
    summary:
      'Every unit of work writes a few small values about itself into its context, under the names of the OpenTelemetry semantic conventions: `callHandler` (the handler, and at the end `isOk`, `errorType`, `errorStatus`), `appCall` (the stage of the lifecycle, in its `app` context), `messaging` (the system, the destination, the group, the attempt of a message, in an `event` context) and `cliCall` (the command, the names of its options, never their values, and the exit code, in a `cli` context). A transport adds a set of its own (`http`: method, route, path). `callHandler.source` names the call within its kind in one bounded text, the same for every reader (logs, `createdBy` and `updatedBy` of the entities): every transport writes it when it opens the context. `http` writes the route pattern, with the method in front unless it is `GET` (`/users/:id`, `PUT /users`); `graphql` the field it resolves (`createOrder`); `ws` the type of each message (the mounted path while the connection opens); `grpc` the service and the method (`orders.OrderService/Create`); `cron` the job, by its FQN; a message of a broker, of pub/sub or of a queue (`event`) its destination (`orders.order-created`); `mqtt` the subscription filter (`meters/+/reading`); the lifecycle the stage of `app`. Never an id or personal data, so it stays bounded for logs and metrics. A CQRS command or query runs inside its caller’s context, so it keeps the caller’s source: a command sent from `PUT /orders` writes `PUT /orders`. A `cli` context has none yet. `callAttributes.read()` gives the fields whose rule names an `attribute`, under that name: the one place the log lines and the span of the call take them from, so a value never has two names. None of these fields is propagated: they describe the call this process runs, not the ones it makes.',
    examples: [
      {
        id: 'asl-call-fields',
        title: 'Read inside a handler',
        intro:
          'A field of your own gets an attribute name with `attribute` in its rule; personal data never can (`leyyo.core.asl.attribute-pii`).',
        kind: 'run',
        logs: false,
        code: `import { callAttributes, callHandler, cliCall, RawOutput } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Public } from '@leyyo/security';
import { testKit } from '@leyyo/test';

@Controller({ path: '/bikes' })
@Public()
class BikesController {
  @Get('/:bikeId')
  @RawOutput()
  find() {
    return {
      handler: callHandler.name,
      attributes: callAttributes.read(),
      cliCommand: cliCall.command ?? null,
    };
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] });
const res = await app.inject({ method: 'GET', path: '/bikes/b-17' });
out('in the handler', res.body);
out('fields that name an attribute', callAttributes.fields().map((f) => f.attribute).slice(0, 6));
await app.stop();`,
      },
      {
        id: 'asl-call-source',
        title: 'The source of two routes and a job',
        intro: 'Each transport writes it before the handler runs; the handler only reads it.',
        kind: 'run',
        logs: false,
        code: `import { callHandler, defineNamespace, Fqn, RawOutput } from '@leyyo/core';
import { Get, Put } from '@leyyo/common-http';
import { BaseScheduler, Scheduler } from '@leyyo/scheduler';
import { schedulerTesting } from '@leyyo/scheduler/testing';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Public } from '@leyyo/security';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.fleet');

@Controller({ path: '/bikes' })
@Public()
class BikesController {
  @Get('/:bikeId')
  @RawOutput()
  find() {
    return { source: callHandler.source };
  }

  @Put('/:bikeId')
  @RawOutput()
  replace() {
    return { source: callHandler.source };
  }
}

@Fqn(FQN)
@Scheduler({ pattern: '*/15 * * * *' })
class BatteryCheckScheduler extends BaseScheduler<{ source?: string }> {
  override run(): Promise<{ source?: string }> {
    return Promise.resolve({ source: callHandler.source });
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] });
out('GET /bikes/b-17', (await app.inject({ method: 'GET', path: '/bikes/b-17' })).body);
out('PUT /bikes/b-17', (await app.inject({ method: 'PUT', path: '/bikes/b-17' })).body);
await app.stop();
out('a run of the job', (await schedulerTesting.run(BatteryCheckScheduler)).result);
out('outside a call', callHandler.source ?? null);`,
      },
    ],
    nest: 'Nothing is written for you: an interceptor of your own puts the handler name or the route into the logger context, and OpenTelemetry instrumentation names the span attributes on its own, apart from the logs.',
  },
  {
    id: 'call-scope',
    level: 'expert',
    label: 'Instances that live for one call',
    summary:
      "A class of `@Injectable({ scope: 'call' })` gets one instance per call, shared by everything in that call, and the call ends it: it implements `CallScoped`, whose `complete()` runs after a success before the answer is written, `fail(error)` after a failure, and `release()` always, last. The instances complete in the order they were made; when one `complete` throws, the call fails, that instance and the ones not completed yet get `fail` with its error (the ones before it stay completed, so make the one that may fail first), and every instance is released in reverse order, also when a `fail` or a `release` threw (those are logged, never thrown). A call that never reads the class makes none. Work that is not a request or a message runs as a call with `callRunner.run(kind, fn)`. Per-call data that needs no ending (a tenant, a language) belongs in a context field instead.",
    examples: [
      {
        id: 'asl-call-scope',
        title: 'Two instances, a complete that fails',
        intro:
          'A singleton reads the instance of the current call through its accessor, every time.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, callRunner, Container, Inject, Injectable, type CallScoped } from '@leyyo/core';

const steps: string[] = [];

@Injectable({ scope: 'call' })
class Connection implements CallScoped {
  write(what: string) {
    steps.push(\`connection: \${what}\`);
  }
  complete() {
    steps.push('connection: commit');
  }
  fail(error: BaseError) {
    steps.push(\`connection: rollback (\${error.message})\`);
  }
  release() {
    steps.push('connection: back to the pool');
  }
}

@Injectable({ scope: 'call' })
class AuditTrail implements CallScoped {
  note(what: string) {
    steps.push(\`audit: \${what}\`);
  }
  complete() {
    throw new BaseError('Audit store is full');
  }
  fail(error: BaseError) {
    steps.push(\`audit: dropped (\${error.message})\`);
  }
  release() {
    steps.push('audit: released');
  }
}

@Injectable()
class Rentals {
  @Inject(Connection) accessor db!: Connection;
  @Inject(AuditTrail) accessor audit!: AuditTrail;

  book(bikeId: string) {
    this.db.write(\`insert rental of \${bikeId}\`);
    this.audit.note(\`booked \${bikeId}\`);
    return 'booked';
  }
}

const rentals = new Container({ classes: [Connection, AuditTrail, Rentals] }).get(Rentals);
const answer = await callRunner.run('http', () => rentals.book('b-17')).catch((e: BaseError) => e.message);
out('the call answers', answer);
out('in order', steps);`,
      },
      {
        id: 'asl-call-scope-mistakes',
        title: 'Kept beyond its call, or read outside one',
        intro:
          '`inject()` reads a dependency once, as the instance is made; a singleton would keep the instance of the first call for ever.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, callRunner, Container, DeveloperError, inject, Injectable, type CallScoped } from '@leyyo/core';

@Injectable({ scope: 'call' })
class UnitOfWork implements CallScoped {
  complete() {}
  fail() {}
  release() {}
}

@Injectable()
class ReportService {
  readonly work = inject(UnitOfWork);
}

const container = new Container({ classes: [UnitOfWork, ReportService] });
const keyOf = (e: unknown) => ({ code: (e as DeveloperError).code, fix: (e as DeveloperError).params['fix'] });

await callRunner
  .run('http', () => container.get(ReportService))
  .catch((e: BaseError) => out('a singleton taking it with inject()', keyOf(e)));
try {
  container.get(UnitOfWork);
} catch (e) {
  out('read outside a call', keyOf(e));
}`,
      },
    ],
    nest: '`Scope.REQUEST` builds the class and every class that depends on it again for each request, and Nest calls no method when the request ends: committing or rolling back is code of your own in an interceptor.',
  },
  {
    id: 'authors',
    level: 'guru',
    label: 'For package authors: the scope, forks and inbound filters',
    summary:
      'The core does not need the context to run: it reads the call through `callScope()`, the `CallScope` that is plugged in, and `asl` (the one instance of the class `Asl`) plugs itself in with `setCallScope(asl)` when it is loaded. A package that only reads the call (its correlation id, a token of the caller) calls `callScope()?.find(KEY)` and works without a context too; `setCallScope` is for a scope of your own (a test that needs none: `setCallScope(undefined)`). A transport that runs nested work (a WebSocket message, a GraphQL resolver, a bulk sub-request) uses `asl.fork(kind, fn)`: a child context that starts with a copy of the values and the correlation id, whose own sets never reach the parent; `asl.bind(fn)` ties a callback to the context for a library that would lose it; `asl.snapshot()` is a plain copy for a test or a log. A propagated field whose incoming values need a check of their own gets `aslInboundFilter(ruleSet.tokens.field, filter)`, set once next to its rule set: the filter answers the value to keep, or `undefined` to drop it.',
    examples: [
      {
        id: 'asl-authors',
        title: 'The scope, a fork and a filtered field',
        intro:
          'The language and the locale of a call get the same check from the language policy; this is how a field of your own gets one.',
        kind: 'run',
        logs: false,
        code: `import { asl, aslInboundFilter, callScope, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

out('the plugged-in scope is asl', callScope() === asl);

const shop = defineAslRules<{ tenant: string }>(FQN.of('BranchContext'), {
  tenant: { type: 'leyyo.core.PlainText', propagate: true },
});
const BRANCHES = ['izmir', 'berlin'];
aslInboundFilter(shop.tokens.tenant, (value) => (BRANCHES.includes(value as string) ? value : undefined));

for (const tenant of ['izmir', 'atlantis']) {
  const headers: Record<string, string> = {};
  asl.run('http', () => {
    shop.set('tenant', tenant);
    propagation.toHeaders(headers);
  });
  asl.run('event', () => {
    propagation.fromHeaders(headers);
    out(\`\${tenant} arrives as\`, shop.tenant ?? null);
  });
}

asl.run('http', () => {
  shop.set('tenant', 'izmir');
  asl.fork('ws', () => {
    shop.set('tenant', 'berlin');
    out('in the fork', { kind: asl.kind, tenant: shop.tenant, path: asl.contextPath?.length });
  });
  out('the parent keeps', { kind: asl.kind, tenant: shop.tenant });
});`,
      },
    ],
    nest: 'nestjs-cls is a module of its own that the framework does not read; a library that wants the request id takes `ClsService` as a dependency, and a check of an incoming value is code of your own.',
  },
];
