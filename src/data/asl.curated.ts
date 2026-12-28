/**
 * The call context page (`/call-context/`): how a context starts, its typed fields and
 * their rules, how it follows the call through `await` and timers, and how it crosses to another
 * service. Each example's code is run as it is by `npm run examples:generate asl`
 * (`commands/examples.cjs`); its outputs (the `out(...)` calls and the log lines it writes) go into
 * `asl.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`. Each example starts from a moment of a
 * Velo developer told in its intro and shows the code where it lives in the app, with its file
 * name; the harness that stands for the running service is hidden (`// hide`). Edge cases and the
 * other error keys are told in the summary, with the reasons behind the design.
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
      'A context holds the values of one call: who calls, for which tenant, in which language. A rule set names its fields once, with their types; a value set from a header (`"5"`) is cast to its type, and a field nobody set reads its default. The types are written as names (`leyyo.core.Integer`), not as TypeScript types, because TypeScript types are gone when the code runs and standard decorators carry none; leyyo names its types by FQN, and that is what lets the context turn a header’s `"5"` into the number 5. Every call runs in a context of its kind (`http`, `event`, `cli`, ...): a transport starts it for each request or message, so application code only reads and sets fields; a script or a test starts one with `asl.run`. Outside a call `asl.isActive` is `false` and every field reads `undefined`.',
    examples: [
      {
        id: 'asl-fields',
        title: 'The branch arrives as text and is read as a number',
        intro:
          'The kiosks in the shops send their branch in a header, and every header is text. The pricing code compared `branch === 5` and never matched. With a rule set the branch is cast once, where it is set, and the locale nobody sent reads its default.',
        kind: 'run',
        logs: false,
        code: `// src/shop/shop.context.ts
import { asl, defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop'); // in a package: src/leyyo/namespace.ts

const shop = defineAslRules<{ tenant: string; branch: number; locale: string }>(FQN.of('ShopContext'), {
  tenant: 'leyyo.core.PlainText',
  branch: 'leyyo.core.Integer', // a header's "5" becomes 5
  locale: { type: 'leyyo.core.PlainText', default: 'en' },
});

// src/shop/kiosk.middleware.ts
function readKioskHeaders(headers: Record<string, string>): void {
  shop.setAll({ tenant: headers['tenant'], branch: headers['branch'] as unknown as number });
}

asl.run('http', () => { // what the HTTP server does for every request
  readKioskHeaders({ tenant: 'izmir', branch: '5' });
  out('shop.branch', shop.branch);
  out('shop.locale', shop.locale);
});`,
      },
    ],
    nest: 'nestjs-cls keeps a store per request (`ClsService.set` / `get`, typed through a `ClsStore` interface); a value is stored as it is given, with no type cast and no default per key.',
  },
  {
    id: 'follows',
    label: 'It follows the call',
    summary:
      'The context lives as long as the call and everything it starts: after an `await`, in a timer, in parallel work. Two calls at the same time never see each other’s values. Node.js carries it (`AsyncLocalStorage`); no value is passed by hand. Why a context and not a service built for each request: a per-request service has to be rebuilt with everything that depends on it on every request, and the idea fits HTTP only; the context is a lookup in a map of the current call, and it works the same for a message, a job or a command.',
    examples: [
      {
        id: 'asl-follows',
        title: 'Two shops ask for prices at the same moment',
        intro:
          'Izmir and Berlin open at nine, and their kiosks ask for the price list in the same millisecond. `priceList` waits for the database and then reads the tenant, with no parameter for it, and each shop gets its own list.',
        kind: 'run',
        logs: false,
        code: `// src/prices/price.service.ts
import { asl, defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('TenantContext'), {
  tenant: 'leyyo.core.PlainText',
});

async function priceList(): Promise<string> {
  await new Promise((resolve) => setTimeout(resolve, 5)); // the database takes its time
  return \`prices of \${shop.tenant}\`; // still the tenant of this call
}

// two requests at once, as the HTTP server runs them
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
      'A field says how it may be set: once per call (`setOnce`, an identity or a tenant), only in some kinds of call (`kinds`, a topic only in an event), only with a value of its type. A wrong set fails at once with a `DeveloperError` naming the field and the call kind: `leyyo.core.asl.set-once` for a second set, `leyyo.core.asl.wrong-kind` for a field set in a kind its `kinds` leave out, `leyyo.core.asl.invalid-value` for a value that cannot be cast (a text for an `Integer`). It is a developer error and not a quiet overwrite, because a second set is a bug in the code, and a quiet overwrite would hide it. The tenant or the identity a call started with stays for the whole call, so code further down cannot switch the rest of the call to another one without it showing.',
    examples: [
      {
        id: 'asl-rules',
        title: 'The caller is set once, by the security layer',
        intro:
          'A helper written for an admin screen “switched” the user of the call to the customer it was looking at, and the audit log blamed the customer. The identity is now `setOnce`: authentication sets it, and a second set stops the call with a message that says which field it was.',
        kind: 'run',
        logs: false,
        code: `// src/security/user.context.ts
import { asl, defineAslRules, defineNamespace, type DeveloperError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const userCtx = defineAslRules<{ userId: string; topic: string }>(FQN.of('UserContext'), {
  userId: { type: 'leyyo.core.PlainText', setOnce: true }, // set by authentication, then frozen
  topic: { type: 'leyyo.core.PlainText', kinds: ['event'] }, // only a message has a topic
});

asl.run('http', () => { // what the HTTP server does for every request
  userCtx.set('userId', 'u-1042'); // authentication

  try {
    userCtx.set('userId', 'u-2001'); // the admin helper
  } catch (e) {
    out('(e as DeveloperError).code', (e as DeveloperError).code);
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
      'A value that costs something (the permissions of the caller, a tenant’s settings) is computed once per call and shared by everything in it, also by parallel work that asks before the first answer came: `asl.memo` keeps the value, or the pending promise, in the context of the call. The next call computes it again, so a change of permissions is seen by the next request and never leaks from one caller to another. The key is a `token<T>(fqn)`, a typed key whose FQN starts with the namespace of its package, so it never clashes with another package’s key the way a bare string could.',
    examples: [
      {
        id: 'asl-memo',
        title: 'Permissions loaded once, however many checks ask',
        intro:
          'Booking a bike runs three checks, and each one asked the permission service again: three round trips for one tap. With `asl.memo` the first check loads them and the other two wait for the same promise. The log shows one load per request.',
        kind: 'run',
        code: `// src/security/permissions.ts
import { asl, defineNamespace, logger, token } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');
const PERMISSIONS = token<Promise<string[]>>(FQN.of('Permissions'));

const permissions = () =>
  asl.memo(PERMISSIONS, async () => {
    logger.info('permissions loaded'); // the round trip to the permission service
    return ['rentals.book', 'rentals.cancel'];
  });

// a booking: three checks ask at once
await asl.run('http', async () => {
  const [granted] = await Promise.all([permissions(), permissions(), permissions()]);
  out('granted', granted);
});

// the next request loads them again
await asl.run('http', () => permissions());`,
      },
    ],
    nest: 'A request-scoped provider does the same (`Scope.REQUEST`), at the price of building its whole chain of providers again for every request.',
  },
  {
    id: 'across',
    label: 'Across services',
    summary:
      'A field marked `propagate` (the language, a tenant) travels to the services the call reaches, in the W3C `baggage` header that the clients of leyyo (`HttpClient` and `GrpcClient` for a service of the same system, never for a third party; brokers) write on their own through `propagation.toHeaders`: one entry per field, its FQN as the key and its value as percent-encoded JSON. A standard header is used because one header serves HTTP calls and the headers of messages alike, and OpenTelemetry shares it. Only marked fields travel, and personal data never does: a field marked both `pii` and `propagate` is refused when the rule set is defined (`leyyo.core.asl.propagate-pii`). Every propagated field is bounded, since it ends up in a header: a text by `maxLength` and a list or a map by `maxItems` in its rule, numbers, flags, dates and enums by their type. At start the worst case of all propagated fields, counted in header bytes, must fit `PROPAGATION_MAX_BYTES` (4096 by default): a field without a bound is `leyyo.core.propagation.unbounded`, a sum past the budget `leyyo.core.propagation.over-budget`, and a value past its limit is refused when set (`leyyo.core.asl.over-limit`). `propagation.onOutbound(callback)` runs a callback first in every `toHeaders`, so a package can make a field only when a call leaves. On the other side a server calls `propagation.fromInbound` as a call starts, and the values are a suggestion: nothing is trusted by default, so the baggage is read only from a kind of call the service trusts (its transport’s `isBaggageTrusted`, or `PROPAGATION_TRUSTED_KINDS`), and a local set replaces an incoming value, even of a `setOnce` field; only then is the field frozen.',
    examples: [
      {
        id: 'asl-across',
        title: 'The shop calls billing, and the language goes along',
        intro:
          'A Turkish rider got an English invoice, because billing never knew the language the shop had read. Marked `propagate`, the locale and the tenant ride along in `baggage`; the user id is personal data and stays home.',
        kind: 'run',
        logs: false,
        code: `// src/shop/travel.context.ts
import { asl, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const travel = defineAslRules<{ locale: string; tenant: string; userId: string }>(FQN.of('TravelContext'), {
  locale: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 35 },
  tenant: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 36, setOnce: true },
  userId: { type: 'leyyo.core.PlainText', pii: true }, // never leaves the service
});

const headers: Record<string, string> = {};
asl.run('http', () => {
  travel.setAll({ locale: 'tr', tenant: 'izmir', userId: 'u-emma-clark' });
  propagation.toHeaders(headers); // what HttpClient does before each request
});

out('headers', headers);`,
      },
      {
        id: 'asl-across-inbound',
        title: 'Billing reads it, and keeps the last word',
        intro:
          'Billing trusts the shop, so it takes the locale. The tenant it serves is its own decision: the incoming value is only a suggestion, and billing’s own set replaces it.',
        kind: 'run',
        logs: false,
        code: `// src/billing/travel.context.ts
import { asl, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.billing');

const travel = defineAslRules<{ locale: string; tenant: string }>(FQN.of('TravelContext'), {
  locale: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 35 },
  tenant: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 36, setOnce: true },
});

// the headers of the shop's request
const headers = { baggage: 'velo.billing.TravelContext.locale=%22tr%22,velo.billing.TravelContext.tenant=%22izmir%22' };

asl.run('http', () => {
  propagation.fromInbound(headers, { trusted: true }); // what the server does as the call starts
  out('travel.locale', travel.locale);

  travel.set('tenant', 'berlin'); // billing's own value wins, then the field is frozen
  out('travel.tenant', travel.tenant);
});`,
      },
    ],
    nest: 'nestjs-cls stays in the process; carrying a value to another service means writing it into the request by hand (or through OpenTelemetry baggage), and reading it back on the other side.',
  },
  {
    id: 'call-fields',
    level: 'scale',
    label: 'What a call knows about itself',
    summary:
      'Every unit of work writes a few small values about itself into its context, under the names of the OpenTelemetry semantic conventions: `callHandler` (the handler, and at the end `isOk`, `errorType`, `errorStatus`), `appCall` (the stage of the lifecycle, in its `app` context), `messaging` (the system, the destination, the group, the attempt of a message, in an `event` context) and `cliCall` (the command, the names of its options, never their values, and the exit code, in a `cli` context; `cliCall.command` is `undefined` in any other kind). A transport adds a set of its own (`http`: method, route, path). `callHandler.source` names the call within its kind in one bounded text, the same for every reader (logs, `createdBy` and `updatedBy` of the entities): every transport writes it when it opens the context, before the handler runs. `http` writes the route pattern, with the method in front unless it is `GET` (`/users/:id`, `PUT /users`); `graphql` the field it resolves (`createOrder`); `ws` the type of each message (the mounted path while the connection opens); `grpc` the service and the method (`orders.OrderService/Create`); `cron` the job, by its FQN; a message of a broker, of pub/sub or of a queue (`event`) its destination (`orders.order-created`); `mqtt` the subscription filter (`meters/+/reading`); the lifecycle the stage of `app`. Never an id or personal data, so it stays bounded for logs and metrics. Outside a call it is `undefined`. A CQRS command or query runs inside its caller’s context, so it keeps the caller’s source: a command sent from `PUT /orders` writes `PUT /orders`. A `cli` context has none yet. `callAttributes.read()` gives the fields whose rule names an `attribute`, under that name: the one place the log lines and the span of the call take them from, so a value never has two names. `callAttributes.fields()` lists those rules (`code.function.name`, `error.type`, `messaging.system`, `messaging.destination.name`, ...). A field of your own gets an attribute name with `attribute` in its rule; personal data never can (`leyyo.core.asl.attribute-pii`). None of these fields is propagated: they describe the call this process runs, not the ones it makes.',
    examples: [
      {
        id: 'asl-call-fields',
        title: 'What the logs of a request say about it',
        intro:
          'The on-call developer searched the logs for “the request that replaced b-17” and found a hundred lines that said nothing about where they came from. Every line and span of a call now carries what the call is; here the controller sends it back so we can look at it. `request` is a call to the running service, as the fleet tool makes it.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bikes.controller.ts
import { callAttributes, callHandler, RawOutput } from '@leyyo/core';
import { Get, Put } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { Public } from '@leyyo/security';
import { testKit } from '@leyyo/test'; // hide

@Controller({ path: '/bikes' })
@Public()
class BikesController {
  @Get('/:bikeId')
  @RawOutput()
  find() {
    return callAttributes.read(); // what every log line and the span of this call carry
  }

  @Put('/:bikeId')
  @RawOutput()
  replace() {
    return { source: callHandler.source }; // what createdBy and updatedBy would say
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] }); // hide
const request = async (line: string, body?: unknown, headers?: Record<string, string>) => { const [method, path] = line.split(' '); const res = await app.inject({ method, path, body, headers } as never); return { status: res.status, body: res.body, contentType: res.contentType }; }; // hide
const found = await request('GET /bikes/b-17');
out('found.body', found.body);

const replaced = await request('PUT /bikes/b-17');
out('replaced.body', replaced.body); // GET would have no method in front
await app.stop(); // hide`,
      },
      {
        id: 'asl-call-source-job',
        title: 'A job is named by its FQN',
        intro:
          'Batteries are checked every quarter of an hour; a bike updated by that job says so in `updatedBy`, by the FQN of the job class, which does not change when the file moves. `run` is one run of the job, as the scheduler starts it.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/battery-check.scheduler.ts
import { callHandler, defineNamespace, Fqn } from '@leyyo/core';
import { BaseScheduler, Scheduler } from '@leyyo/scheduler';
import { schedulers } from '@leyyo/scheduler'; // hide
import { schedulerTesting } from '@leyyo/scheduler/testing'; // hide

const FQN = defineNamespace('velo.fleet');

@Fqn(FQN)
@Scheduler({ pattern: '*/15 * * * *' })
class BatteryCheckScheduler extends BaseScheduler<{ source?: string }> {
  override run(): Promise<{ source?: string }> {
    return Promise.resolve({ source: callHandler.source });
  }
}

schedulers.attachMemory('main', { memory: { reason: 'an example' } }); // hide
const run = await schedulerTesting.run(BatteryCheckScheduler); // hide
out('run.result', run.result);`,
      },
    ],
    nest: 'Nothing is written for you: an interceptor of your own puts the handler name or the route into the logger context, and OpenTelemetry instrumentation names the span attributes on its own, apart from the logs.',
  },
  {
    id: 'call-scope',
    level: 'scale',
    label: 'Instances that live for one call',
    summary:
      "A class of `@Injectable({ scope: 'call' })` gets one instance per call, shared by everything in that call, and the call ends it: it implements `CallScoped`, whose `complete()` runs after a success before the answer is written, `fail(error)` after a failure, and `release()` always, last. A singleton reads the instance of the current call through an `@Inject` accessor, every time. Unlike a request scope that spreads to everything depending on it, a call scope does not spread: the singleton stays a singleton, only the call-scoped instances are built per call, and the transport ends them the same way for HTTP, messages, queues, gRPC, WebSocket messages and GraphQL operations. The instances complete in the order they were made; when one `complete` throws, the call fails with its error, that instance and the ones not completed yet get `fail` with it (the ones before it stay completed, so make the one that may fail first), and every instance is released in reverse order, also when a `fail` or a `release` threw (those are logged, never thrown). A call that never reads the class makes none. Work that is not a request or a message runs as a call with `callRunner.run(kind, fn)`. One part of a call that goes on later (an event of a GraphQL subscription) runs with `{ isForked: true }`: in a fork of the active context, so the caller’s identity, roles and tenant stay, with call-scoped instances of its own that end with that part; without it the work starts a context of its own, without the caller’s values. Reading the class outside a call is the `DeveloperError` `leyyo.core.di.call-scope-outside-call`. A singleton that takes it with `inject()` or as a factory dependency would keep the instance of the first call for ever: that is `leyyo.core.di.call-scope-captured`, and its `fix` param names the accessor to write instead (`@Inject(UnitOfWork) accessor dep!: UnitOfWork;`). Per-call data that needs no ending (a tenant, a language) belongs in a context field instead.",
    examples: [
      {
        id: 'asl-call-scope',
        title: 'A database connection per request, committed when it worked',
        intro:
          'The booking code opened a transaction and forgot to commit it in one branch out of five. Now the connection lives for the call: the booking only writes, the call commits after a success and gives the connection back to the pool, whatever path the code took.',
        kind: 'run',
        logs: false,
        code: `// src/db/connection.ts
import { type BaseError, callRunner, Container, Inject, Injectable, type CallScoped } from '@leyyo/core';

const journal: string[] = []; // what the database saw

@Injectable({ scope: 'call' })
class Connection implements CallScoped {
  write(sql: string) {
    journal.push(sql);
  }
  complete() {
    journal.push('commit'); // the call went well
  }
  fail(error: BaseError) {
    journal.push(\`rollback (\${error.message})\`);
  }
  release() {
    journal.push('back to the pool'); // always, last
  }
}

// src/rentals/rentals.service.ts
@Injectable()
class Rentals {
  @Inject(Connection)
  accessor db!: Connection; // the connection of the current call, read each time

  book(bikeId: string) {
    this.db.write(\`insert rental of \${bikeId}\`);
    return 'booked';
  }
}

const rentals = new Container({ classes: [Connection, Rentals] }).get(Rentals); // hide
const answer = await callRunner.run('http', () => rentals.book('b-17')); // a request, as the server runs it
out('answer', answer);
out('journal', journal);`,
      },
      {
        id: 'asl-call-scope-fail',
        title: 'The audit store is full after the booking was written',
        intro:
          'An audit trail joined the call, and one night its store was full. The connection was made first, so it had committed when the trail failed; the trail is dropped, the call fails with its error, and both are released, last made first back.',
        kind: 'run',
        logs: false,
        code: `// src/audit/audit-trail.ts
import { BaseError, callRunner, Container, Inject, Injectable, type CallScoped } from '@leyyo/core';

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
    throw new BaseError('Audit store is full'); // the night it happened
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
  @Inject(Connection)
  accessor db!: Connection;

  @Inject(AuditTrail)
  accessor audit!: AuditTrail;

  book(bikeId: string) {
    this.db.write(\`insert rental of \${bikeId}\`); // made first, completes first
    this.audit.note(\`booked \${bikeId}\`);
    return 'booked';
  }
}

const rentals = new Container({ classes: [Connection, AuditTrail, Rentals] }).get(Rentals); // hide
try {
  await callRunner.run('http', () => rentals.book('b-17'));
} catch (e) {
  out('(e as BaseError).message', (e as BaseError).message);
}
out('journal', journal);`,
      },
    ],
    nest: '`Scope.REQUEST` builds the class and every class that depends on it again for each request, and Nest calls no method when the request ends: committing or rolling back is code of your own in an interceptor.',
  },
  {
    id: 'authors',
    level: 'extend',
    label: 'For package authors: the scope, forks and inbound filters',
    summary:
      'The core does not need the context to run: it reads the call through `callScope()`, the `CallScope` that is plugged in, and `asl` (the one instance of the class `Asl`) plugs itself in with `setCallScope(asl)` when it is loaded, so `callScope()` answers `asl`. A package that only reads the call (its correlation id, a token of the caller) calls `callScope()?.find(KEY)` and works without a context too; `setCallScope` is for a scope of your own (a test that needs none: `setCallScope(undefined)`). A transport that runs nested work (a WebSocket message, a GraphQL resolver, a bulk sub-request) uses `asl.fork(kind, fn)`: a child context of its own kind that starts with a copy of the values and the correlation id, whose own sets never reach the parent; its `asl.contextPath` lists the contexts from the root (two in a fork). A `CallScope` of your own may give `fork(kind, fn)` too; `callRunner.run(kind, fn, { isForked: true })` uses it, and runs a new context when the scope has none. `asl.bind(fn)` ties a callback to the context for a library that would lose it; `asl.snapshot()` is a plain copy for a test or a log. A propagated field whose incoming values need a check of their own gets `aslInboundFilter(ruleSet.tokens.field, filter)`, set once next to its rule set: the filter answers the value to keep, or `undefined` to drop it. The language and the locale of a call get the same check from the language policy.',
    examples: [
      {
        id: 'asl-authors',
        title: 'Only branches that exist arrive',
        intro:
          'A test client sent `tenant=atlantis`, and the reports grew a branch nobody owns. A filter next to the rule set keeps the known branches and drops the rest. `headersFrom` stands for the service that sends the message.',
        kind: 'run',
        logs: false,
        code: `// src/shop/branch.context.ts
import { asl, aslInboundFilter, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const branch = defineAslRules<{ tenant: string }>(FQN.of('BranchContext'), {
  tenant: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 36 },
});

const BRANCHES = ['izmir', 'berlin'];
aslInboundFilter(branch.tokens.tenant, (value) => (BRANCHES.includes(value as string) ? value : undefined));

// hide-start
const headersFrom = (tenant: string): Record<string, string> => {
  const headers: Record<string, string> = {};
  asl.run('http', () => {
    branch.set('tenant', tenant);
    propagation.toHeaders(headers);
  });
  return headers;
};
// hide-end
// two messages, as a consumer reads them
asl.run('event', () => {
  propagation.fromHeaders(headersFrom('izmir'));
  out('branch.tenant', branch.tenant);
});

asl.run('event', () => {
  propagation.fromHeaders(headersFrom('atlantis'));
  out('branch.tenant', branch.tenant); // dropped by the filter
});`,
      },
      {
        id: 'asl-authors-fork',
        title: 'A WebSocket message that changes the tenant for itself',
        intro:
          'One socket, many messages: a message that switches to Berlin must not switch the connection. A transport runs each message in a fork, which starts with a copy of the connection’s values and keeps its own changes.',
        kind: 'run',
        logs: false,
        code: `// what a WebSocket transport does for each message
import { asl, defineAslRules, defineNamespace } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const socket = defineAslRules<{ tenant: string }>(FQN.of('SocketContext'), {
  tenant: 'leyyo.core.PlainText',
});

asl.run('http', () => { // the connection
  socket.set('tenant', 'izmir');

  asl.fork('ws', () => { // one message
    socket.set('tenant', 'berlin');
    out('in the message', { kind: asl.kind, tenant: socket.tenant });
  });

  out('the connection', { kind: asl.kind, tenant: socket.tenant });
});`,
      },
    ],
    nest: 'nestjs-cls is a module of its own that the framework does not read; a library that wants the request id takes `ClsService` as a dependency, and a check of an incoming value is code of your own.',
  },
];
