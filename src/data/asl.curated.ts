/**
 * The call context page (`/call-context/`): how a context starts, its typed fields and
 * their rules, how it follows the call through `await` and timers, and how it crosses to another
 * service. Each example's code is run as it is by `npm run examples:generate asl`
 * (`commands/examples.cjs`); its outputs (the `out(...)` calls and the log lines it writes) go into
 * `asl.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, so an example reads as an application's
 * code, one scenario each. Edge cases and the other error keys are told in the summary.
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
      'A context holds the values of one call: who calls, for which tenant, in which language. A rule set names its fields once, with their types; a value set from a header (`"5"`) is cast to its type, and a field nobody set reads its default. Every call runs in a context of its kind (`http`, `event`, `cli`, ...): a transport starts it, a script or a test starts it with `asl.run`. Outside a call `asl.isActive` is `false` and every field reads `undefined`.',
    examples: [
      {
        id: 'asl-fields',
        title: 'The context of a shop',
        intro: 'The branch comes from a header, as text; the locale is left to its default.',
        kind: 'run',
        code: `import { asl, defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string; branch: number; locale: string }>(FQN.of('ShopContext'), {
  tenant: 'leyyo.core.PlainText',
  branch: 'leyyo.core.Integer',
  locale: { type: 'leyyo.core.PlainText', default: 'en' },
});

asl.run('http', () => {
  const branchHeader = '5';
  shop.setAll({ tenant: 'izmir', branch: branchHeader as unknown as number });

  out('context', { tenant: shop.tenant, branch: shop.branch, locale: shop.locale });
});

out('isActive', asl.isActive);`,
      },
    ],
    nest: 'nestjs-cls keeps a store per request (`ClsService.set` / `get`, typed through a `ClsStore` interface); a value is stored as it is given, with no type cast and no default per key.',
  },
  {
    id: 'follows',
    label: 'It follows the call',
    summary:
      'The context lives as long as the call and everything it starts: after an `await`, in a timer, in parallel work. Two calls at the same time never see each other’s values. Node.js carries it (`AsyncLocalStorage`); no value is passed by hand.',
    examples: [
      {
        id: 'asl-follows',
        title: 'Two shops asking at once',
        intro: '`priceList` reads the tenant after an `await`, with no parameter.',
        kind: 'run',
        code: `import { asl, defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('TenantContext'), {
  tenant: 'leyyo.core.PlainText',
});

async function priceList(): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 5));
  return \`prices of \${shop.tenant}\`;
}

const [izmir, berlin] = await Promise.all([
  asl.run('http', () => {
    shop.set('tenant', 'izmir');
    return priceList();
  }),
  asl.run('http', () => {
    shop.set('tenant', 'berlin');
    return priceList();
  }),
]);

out('izmir', izmir);
out('berlin', berlin);`,
      },
    ],
    nest: 'nestjs-cls carries its store through `AsyncLocalStorage` as well; work started outside a request (a timer of a cron job, a message handler) needs a store of its own (`cls.run`), set up by hand.',
  },
  {
    id: 'rules',
    label: 'Rules on a field',
    summary:
      'A field says how it may be set: once per call (`setOnce`, an identity or a tenant), only in some kinds of call (`kinds`, a topic only in an event), only with a value of its type. A wrong set fails at once with a `DeveloperError` naming the field and the call kind: `leyyo.core.asl.set-once` for a second set, `leyyo.core.asl.wrong-kind` for a field set in a kind its `kinds` leave out, `leyyo.core.asl.invalid-value` for a value that cannot be cast (a text for an `Integer`).',
    examples: [
      {
        id: 'asl-rules',
        title: 'The user of a call, set twice',
        intro: 'The identity is set once, by the security layer; a second set is a bug.',
        kind: 'run',
        code: `import { asl, defineAslRules, defineNamespace, DeveloperError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const userCtx = defineAslRules<{ userId: string; topic: string }>(FQN.of('UserContext'), {
  userId: { type: 'leyyo.core.PlainText', setOnce: true },
  topic: { type: 'leyyo.core.PlainText', kinds: ['event'] },
});

asl.run('http', () => {
  userCtx.set('userId', 'u-1042');
  try {
    userCtx.set('userId', 'u-2001');
  } catch (e) {
    out('error', (e as DeveloperError).code);
  }
});`,
      },
    ],
    nest: 'nestjs-cls stores any value under any key; rules like these are code of your own around `set`.',
  },
  {
    id: 'memo',
    label: 'Once per call',
    summary:
      'A value that costs something (the permissions of the caller, a tenant’s settings) is computed once per call and shared by everything in it, also by parallel work that asks before the first answer came: `asl.memo` keeps the value, or the pending promise, in the context of the call. The next call computes it again.',
    examples: [
      {
        id: 'asl-memo',
        title: 'The permissions of the caller',
        intro: 'Three checks of one call ask at once; the loader runs once per call.',
        kind: 'run',
        code: `import { asl, defineNamespace, logger, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const PERMISSIONS = token<Promise<string[]>>(FQN.of('Permissions'));

const permissions = () =>
  asl.memo(PERMISSIONS, async () => {
    logger.info('permissions loaded');
    return ['rentals.book', 'rentals.cancel'];
  });

await asl.run('http', async () => {
  const [canBook] = await Promise.all([permissions(), permissions(), permissions()]);
  out('permissions', canBook);
});

await asl.run('http', () => permissions());`,
      },
    ],
    nest: 'A request-scoped provider does the same (`Scope.REQUEST`), at the price of building its whole chain of providers again for every request.',
  },
  {
    id: 'across',
    label: 'Across services',
    summary:
      'A field marked `propagate` (the language, a tenant) travels to the services the call reaches, in the `baggage` header that clients of leyyo (`HttpClient`, brokers, gRPC) write on their own through `propagation.toHeaders`. Personal data never travels. On the other side a server calls `propagation.fromInbound` as a call starts, and the values are a suggestion: read only from a trusted kind of call (from an untrusted caller nothing is taken), and a local set replaces them, even of a `setOnce` field.',
    examples: [
      {
        id: 'asl-across',
        title: 'The headers of an outgoing call',
        intro: 'The user id is personal data: it stays home.',
        kind: 'run',
        code: `import { asl, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ locale: string; tenant: string; userId: string }>(FQN.of('TravelContext'), {
  locale: { type: 'leyyo.core.PlainText', propagate: true },
  tenant: { type: 'leyyo.core.PlainText', propagate: true, setOnce: true },
  userId: { type: 'leyyo.core.PlainText', pii: true },
});

const headers: Record<string, string> = {};
asl.run('http', () => {
  shop.setAll({ locale: 'tr', tenant: 'izmir', userId: 'u-emma-clark' });
  propagation.toHeaders(headers);
});

out('headers', headers);`,
      },
      {
        id: 'asl-across-inbound',
        title: 'Read on the other side',
        intro: 'A trusted caller’s tenant, replaced by the branch this service serves.',
        kind: 'run',
        code: `import { asl, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.billing');

const shop = defineAslRules<{ locale: string; tenant: string }>(FQN.of('TravelContext'), {
  locale: { type: 'leyyo.core.PlainText', propagate: true },
  tenant: { type: 'leyyo.core.PlainText', propagate: true, setOnce: true },
});

const headers = { baggage: 'velo.billing.TravelContext.locale=%22tr%22,velo.billing.TravelContext.tenant=%22izmir%22' };

asl.run('http', () => {
  propagation.fromInbound(headers, { trusted: true });
  out('locale', shop.locale);

  shop.set('tenant', 'berlin');
  out('tenant', shop.tenant);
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
      'Every unit of work writes a few small values about itself into its context, under the names of the OpenTelemetry semantic conventions: `callHandler` (the handler, and at the end `isOk`, `errorType`, `errorStatus`), `appCall` (the stage of the lifecycle, in its `app` context), `messaging` (the system, the destination, the group, the attempt of a message, in an `event` context) and `cliCall` (the command, the names of its options, never their values, and the exit code, in a `cli` context; `cliCall.command` is `undefined` in any other kind). A transport adds a set of its own (`http`: method, route, path). `callHandler.source` names the call within its kind in one bounded text, the same for every reader (logs, `createdBy` and `updatedBy` of the entities): every transport writes it when it opens the context, before the handler runs. `http` writes the route pattern, with the method in front unless it is `GET` (`/users/:id`, `PUT /users`); `graphql` the field it resolves (`createOrder`); `ws` the type of each message (the mounted path while the connection opens); `grpc` the service and the method (`orders.OrderService/Create`); `cron` the job, by its FQN; a message of a broker, of pub/sub or of a queue (`event`) its destination (`orders.order-created`); `mqtt` the subscription filter (`meters/+/reading`); the lifecycle the stage of `app`. Never an id or personal data, so it stays bounded for logs and metrics. Outside a call it is `undefined`. A CQRS command or query runs inside its caller’s context, so it keeps the caller’s source: a command sent from `PUT /orders` writes `PUT /orders`. A `cli` context has none yet. `callAttributes.read()` gives the fields whose rule names an `attribute`, under that name: the one place the log lines and the span of the call take them from, so a value never has two names. `callAttributes.fields()` lists those rules (`code.function.name`, `error.type`, `messaging.system`, `messaging.destination.name`, ...). A field of your own gets an attribute name with `attribute` in its rule; personal data never can (`leyyo.core.asl.attribute-pii`). None of these fields is propagated: they describe the call this process runs, not the ones it makes.',
    examples: [
      {
        id: 'asl-call-fields',
        title: 'The attributes of a request',
        intro: 'What the log lines and the span of `GET /bikes/b-17` carry.',
        kind: 'run',
        logs: false,
        code: `import { callAttributes, RawOutput } from '@leyyo/core';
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
    return callAttributes.read();
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] });
const res = await app.inject({ method: 'GET', path: '/bikes/b-17' });
out('attributes', res.body);
await app.stop(); // hide`,
      },
      {
        id: 'asl-call-source',
        title: 'The source of two routes',
        intro: 'The method stands in front of the route, unless it is `GET`.',
        kind: 'run',
        logs: false,
        code: `import { callHandler, RawOutput } from '@leyyo/core';
import { Get, Put } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Public } from '@leyyo/security';
import { testKit } from '@leyyo/test';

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

const app = await testKit.app({ classes: [BikesController, HttpServerHost] });

const found = await app.inject({ method: 'GET', path: '/bikes/b-17' });
out('GET', found.body);

const replaced = await app.inject({ method: 'PUT', path: '/bikes/b-17' });
out('PUT', replaced.body);
await app.stop(); // hide`,
      },
      {
        id: 'asl-call-source-job',
        title: 'The source of a job',
        intro: 'A scheduled job is named by its FQN.',
        kind: 'run',
        logs: false,
        code: `import { callHandler, defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler } from '@leyyo/scheduler';
import { schedulerTesting } from '@leyyo/scheduler/testing';

const FQN = defineNamespace('velo.fleet');

@Fqn(FQN)
@Scheduler({ pattern: '*/15 * * * *' })
class BatteryCheckScheduler extends BaseScheduler<{ source?: string }> {
  override run(): Promise<{ source?: string }> {
    return Promise.resolve({ source: callHandler.source });
  }
}

const run = await schedulerTesting.run(BatteryCheckScheduler);
out('result', run.result);`,
      },
    ],
    nest: 'Nothing is written for you: an interceptor of your own puts the handler name or the route into the logger context, and OpenTelemetry instrumentation names the span attributes on its own, apart from the logs.',
  },
  {
    id: 'call-scope',
    level: 'expert',
    label: 'Instances that live for one call',
    summary:
      "A class of `@Injectable({ scope: 'call' })` gets one instance per call, shared by everything in that call, and the call ends it: it implements `CallScoped`, whose `complete()` runs after a success before the answer is written, `fail(error)` after a failure, and `release()` always, last. A singleton reads the instance of the current call through an `@Inject` accessor, every time. The instances complete in the order they were made; when one `complete` throws, the call fails with its error, that instance and the ones not completed yet get `fail` with it (the ones before it stay completed, so make the one that may fail first), and every instance is released in reverse order, also when a `fail` or a `release` threw (those are logged, never thrown). A call that never reads the class makes none. Work that is not a request or a message runs as a call with `callRunner.run(kind, fn)`. Reading the class outside a call is the `DeveloperError` `leyyo.core.di.call-scope-outside-call`. Per-call data that needs no ending (a tenant, a language) belongs in a context field instead.",
    examples: [
      {
        id: 'asl-call-scope',
        title: 'A connection per call',
        intro: 'The connection commits after the booking and goes back to the pool.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, callRunner, Container, Inject, Injectable, type CallScoped } from '@leyyo/core';

const journal: string[] = [];

@Injectable({ scope: 'call' })
class Connection implements CallScoped {
  write(sql: string) {
    journal.push(sql);
  }
  complete() {
    journal.push('commit');
  }
  fail(error: BaseError) {
    journal.push(\`rollback (\${error.message})\`);
  }
  release() {
    journal.push('back to the pool');
  }
}

@Injectable()
class Rentals {
  @Inject(Connection) accessor db!: Connection;

  book(bikeId: string) {
    this.db.write(\`insert rental of \${bikeId}\`);
    return 'booked';
  }
}

const rentals = new Container({ classes: [Connection, Rentals] }).get(Rentals);

const answer = await callRunner.run('http', () => rentals.book('b-17'));
out('answer', answer);
out('journal', journal);`,
      },
      {
        id: 'asl-call-scope-fail',
        title: 'An audit trail that cannot complete',
        intro: 'The connection was made first, so it has committed; the trail is dropped.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, callRunner, Container, Inject, Injectable, type CallScoped } from '@leyyo/core';

const journal: string[] = [];

@Injectable({ scope: 'call' })
class Connection implements CallScoped {
  write(sql: string) {
    journal.push(\`connection: \${sql}\`);
  }
  complete() {
    journal.push('connection: commit');
  }
  fail(error: BaseError) {
    journal.push(\`connection: rollback (\${error.message})\`);
  }
  release() {
    journal.push('connection: back to the pool');
  }
}

@Injectable({ scope: 'call' })
class AuditTrail implements CallScoped {
  note(what: string) {
    journal.push(\`audit: \${what}\`);
  }
  complete() {
    throw new BaseError('Audit store is full');
  }
  fail(error: BaseError) {
    journal.push(\`audit: dropped (\${error.message})\`);
  }
  release() {
    journal.push('audit: released');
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

try {
  await callRunner.run('http', () => rentals.book('b-17'));
} catch (e) {
  out('error', (e as BaseError).message);
}
out('journal', journal);`,
      },
      {
        id: 'asl-call-scope-mistakes',
        title: 'Taken with inject() by a singleton',
        intro:
          '`inject()` reads a dependency once, as the instance is made; a singleton would keep the instance of the first call for ever. The error says how to fix it.',
        kind: 'run',
        logs: false,
        code: `import { callRunner, Container, DeveloperError, inject, Injectable, type CallScoped } from '@leyyo/core';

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

try {
  await callRunner.run('http', () => container.get(ReportService));
} catch (e) {
  out('error', (e as DeveloperError).code);
  out('fix', (e as DeveloperError).params['fix']);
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
      'The core does not need the context to run: it reads the call through `callScope()`, the `CallScope` that is plugged in, and `asl` (the one instance of the class `Asl`) plugs itself in with `setCallScope(asl)` when it is loaded, so `callScope()` answers `asl`. A package that only reads the call (its correlation id, a token of the caller) calls `callScope()?.find(KEY)` and works without a context too; `setCallScope` is for a scope of your own (a test that needs none: `setCallScope(undefined)`). A transport that runs nested work (a WebSocket message, a GraphQL resolver, a bulk sub-request) uses `asl.fork(kind, fn)`: a child context of its own kind that starts with a copy of the values and the correlation id, whose own sets never reach the parent; its `asl.contextPath` lists the contexts from the root (two in a fork). `asl.bind(fn)` ties a callback to the context for a library that would lose it; `asl.snapshot()` is a plain copy for a test or a log. A propagated field whose incoming values need a check of their own gets `aslInboundFilter(ruleSet.tokens.field, filter)`, set once next to its rule set: the filter answers the value to keep, or `undefined` to drop it. The language and the locale of a call get the same check from the language policy.',
    examples: [
      {
        id: 'asl-authors',
        title: 'Only known branches arrive',
        intro:
          '`headersFrom` stands for the service that sends the message; the receiver reads the tenant only when the filter keeps it.',
        kind: 'run',
        logs: false,
        code: `import { asl, aslInboundFilter, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('BranchContext'), {
  tenant: { type: 'leyyo.core.PlainText', propagate: true },
});

const BRANCHES = ['izmir', 'berlin'];
aslInboundFilter(shop.tokens.tenant, (value) => (BRANCHES.includes(value as string) ? value : undefined));

// hide-start
const headersFrom = (tenant: string): Record<string, string> => {
  const headers: Record<string, string> = {};
  asl.run('http', () => {
    shop.set('tenant', tenant);
    propagation.toHeaders(headers);
  });
  return headers;
};
// hide-end
asl.run('event', () => {
  propagation.fromHeaders(headersFrom('izmir'));
  out('tenant', shop.tenant);
});

asl.run('event', () => {
  propagation.fromHeaders(headersFrom('atlantis'));
  out('tenant', shop.tenant);
});`,
      },
      {
        id: 'asl-authors-fork',
        title: 'A WebSocket message in its own fork',
        intro: 'The message changes the tenant for itself; the connection keeps its own.',
        kind: 'run',
        logs: false,
        code: `import { asl, defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('SocketContext'), {
  tenant: 'leyyo.core.PlainText',
});

asl.run('http', () => {
  shop.set('tenant', 'izmir');

  asl.fork('ws', () => {
    shop.set('tenant', 'berlin');
    out('in the message', { kind: asl.kind, tenant: shop.tenant });
  });

  out('the connection', { kind: asl.kind, tenant: shop.tenant });
});`,
      },
    ],
    nest: 'nestjs-cls is a module of its own that the framework does not read; a library that wants the request id takes `ClsService` as a dependency, and a check of an incoming value is code of your own.',
  },
];
