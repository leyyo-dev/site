/**
 * The commands and queries page (`/cqrs/`): `@leyyo/cqrs` (`@Command` / `@Query` DTOs, one handler
 * each, `commands.send` / `queries.ask`), `@leyyo/cqrs-http` (`cqrsHttp`, `cqrsHttpReceiver`) and
 * `@leyyo/cqrs-queue` (`cqrsQueue`, `cqrsQueueWorker`, `cqrsQueueReplies`). The examples run as they are shown, one
 * process each (`npm run examples:generate cqrs`, `isolate`), in memory: `testKit.app` of
 * `@leyyo/test` for the application, its in-memory HTTP server for the other service, and
 * `QueueMemory` of `@leyyo/queue/testing` for the job queue. Their outputs go into
 * `cqrs.generated.json`; job ids and durations are left out of them.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const CQRS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'commands',
    level: 'beginner',
    principles: ['separation-of-concerns', 'solid-s'],
    label: 'A command and its handler',
    summary:
      'A command is something to do: it may change state and returns at most one value, the id of a new record. Its class is a DTO marked `@Command()` that extends `CommandDto<R>`, `R` being what the handler returns (`void` when left out); `CommandDto` adds no field and no code, it only carries `R` to `commands.send`. Its fields carry the rules of `@leyyo/core` (`@Field`), like any DTO. The class has exactly one handler, `@CommandHandler(Class)`, a class the container creates like a service (so it takes `inject(...)`) and that implements `CommandExecutor<C>`, whose `execute(command)` is checked against `R`. `await commands.send(command)` validates the command with the field rules of its class first, so an invalid one never reaches the handler (`ValidationError`, 422), then runs the handler in the context of the caller (its correlation id, its user) and resolves with its result. The handlers are found when the application starts and forgotten after it stopped: `commands.has(Class)` says whether a class has one now.',
    examples: [
      {
        id: 'cqrs-commands',
        title: 'Starting a rental',
        intro:
          '`testKit.app` starts an application with only these classes, as `main.ts` would with the classes it imports.',
        kind: 'run',
        logs: false,
        code: `import { Field, inject, Injectable, ValidationError } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, commands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';

@Injectable()
class RentalStore {
  readonly rentals = new Map<string, { bikeId: string; riderId: string }>();
}

@Command()
class StartRental extends CommandDto<string> {
  @Field('leyyo.core.PlainText') bikeId!: string;
  @Field('leyyo.core.PlainText') riderId!: string;
}

@CommandHandler(StartRental)
class StartRentalHandler implements CommandExecutor<StartRental> {
  private readonly _store = inject(RentalStore);

  execute(command: StartRental): string {
    const id = \`r-\${this._store.rentals.size + 1}\`;
    this._store.rentals.set(id, { bikeId: command.bikeId, riderId: command.riderId });
    return id;
  }
}

const app = await testKit.app({ classes: [RentalStore, StartRentalHandler] });
const id = await commands.send(Object.assign(new StartRental(), { bikeId: 'b-17', riderId: 'u-42' }));
out('the new rental', { id, stored: app.get(RentalStore).rentals.get(id) });

try {
  await commands.send(Object.assign(new StartRental(), { bikeId: 'b-17' }));
} catch (e) {
  const error = e as ValidationError;
  out('without a rider', {
    error: error.name,
    status: error.params['$status'],
    fields: error.items.map((i) => i.params['path']),
    rentals: app.get(RentalStore).rentals.size,
  });
}
out('a handler while it runs', commands.has(StartRental));
await app.stop();
out('a handler after the stop', commands.has(StartRental));`,
      },
    ],
    nest: '`@nestjs/cqrs`: `@CommandHandler`, `ICommandHandler` and `CommandBus.execute` (the result typed with `Command<R>`). The bus does nothing around the handler: the `ValidationPipe` runs on controllers, so a command built in code is never checked.',
  },
  {
    id: 'queries',
    level: 'beginner',
    principles: ['separation-of-concerns'],
    label: 'A query and its handler',
    summary:
      'A query only reads and returns its answer. The pattern is the same as for a command: `@Query()` on a DTO that extends `QueryDto<R>` (here `R` is required), one `@QueryHandler(Class)` that implements `QueryExecutor<Q>`, and `await queries.ask(query)`, which validates the query, runs its handler and resolves with the answer, typed `R`. A query never takes part in a transaction, and its line is written at `debug`, where a command’s is `info`. Keeping the two apart lets the reading side change (a cache, a read model, another database) without touching the commands.',
    examples: [
      {
        id: 'cqrs-queries',
        title: 'The rentals of a rider',
        intro:
          'The answer is typed `RentalView[]`, from `QueryDto<RentalView[]>`; a limit that is not a whole number never reaches the handler.',
        kind: 'run',
        logs: false,
        code: `import { Field, ValidationError } from '@leyyo/core';
import { queries, Query, QueryDto, QueryHandler, type QueryExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';

interface RentalView {
  id: string;
  bikeId: string;
}

const rentals: Record<string, RentalView[]> = {
  'u-42': [{ id: 'r-1', bikeId: 'b-17' }, { id: 'r-4', bikeId: 'b-30' }],
};

@Query()
class ListRentals extends QueryDto<RentalView[]> {
  @Field('leyyo.core.PlainText') riderId!: string;
  @Field('leyyo.core.Integer') limit!: number;
}

@QueryHandler(ListRentals)
class ListRentalsHandler implements QueryExecutor<ListRentals> {
  execute(query: ListRentals): RentalView[] {
    return (rentals[query.riderId] ?? []).slice(0, query.limit);
  }
}

const app = await testKit.app({ classes: [ListRentalsHandler] });
out('u-42, at most 1', await queries.ask(Object.assign(new ListRentals(), { riderId: 'u-42', limit: 1 })));
out('u-7', await queries.ask(Object.assign(new ListRentals(), { riderId: 'u-7', limit: 10 })));
try {
  await queries.ask(Object.assign(new ListRentals(), { riderId: 'u-42', limit: 'all' }));
} catch (e) {
  out('limit: "all"', { error: (e as Error).name, fields: (e as ValidationError).items.map((i) => i.params['path']) });
}
await app.stop();`,
      },
    ],
    nest: '`@QueryHandler`, `IQueryHandler` and `QueryBus.execute` of `@nestjs/cqrs`, again without validation, logging or metrics around the handler.',
  },
  {
    id: 'start-checks',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'Mistakes fail the start, not the first call',
    summary:
      'After the bootstrap hooks the lifecycle finds the handlers among the classes of the application and checks them; a mistake stops the start with a `DeveloperError` whose `fix` holds the code to write: a `@Command()` or `@Query()` class with neither a handler nor a route (`leyyo.cqrs.no-handler`, with the class names in `messages`), two handlers of one class (`duplicate-handler`), a handler of a class without `@Command()` / `@Query()` (`not-a-message`), a handler without `execute` (`no-execute`), `{ transaction: true }` without a configured transaction (`no-transaction`), and a class both routed and handled in one service (`routed-and-handled`). Sending a message that has no handler (before the start, after the stop, a plain object) is `leyyo.cqrs.unknown-message`. The check covers every command and query class the process loaded, so a sending service routes every class it imports from a contracts package.',
    examples: [
      {
        id: 'cqrs-start-checks',
        title: 'A command without a handler, and one with two',
        intro: 'Each start is an application of its own, with the classes it lists.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Field } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, commands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';

@Command()
class EndRental extends CommandDto {
  @Field('leyyo.core.PlainText') rentalId!: string;
}

const refusal = async (classes: Function[]) => {
  try {
    await testKit.app({ classes: classes as never });
    return 'started';
  } catch (e) {
    const error = e as DeveloperError;
    const { hint: _hint, fix: _fix, $code: _code, ...params } = error.params as Record<string, unknown>;
    return { error: error.name, key: error.code, params };
  }
};

out('no handler', await refusal([]));

@CommandHandler(EndRental)
class EndRentalHandler implements CommandExecutor<EndRental> {
  execute(): void {}
}
@CommandHandler(EndRental)
class CloseRentalHandler implements CommandExecutor<EndRental> {
  execute(): void {}
}
out('two handlers', await refusal([EndRentalHandler, CloseRentalHandler]));

try {
  await commands.send(Object.assign(new EndRental(), { rentalId: 'r-1' }));
} catch (e) {
  out('sent while no application runs', { key: (e as DeveloperError).code });
}`,
      },
    ],
    nest: '`CommandHandlerNotFoundException` when the command is executed, maybe days after the deploy; a second handler for one class silently replaces the first.',
  },
  {
    id: 'transactions',
    level: 'expert',
    label: 'Commands in a transaction',
    summary:
      'The package opens no transaction itself: the application says once how one runs, `commands.configure({ transaction })`, a `CommandTransaction` that calls `work` inside a transaction of its data source, commits when it resolves and rolls back when it rejects (`(work) => database.transaction(work)`). A handler marked `@CommandHandler(Class, { transaction: true })` then runs inside it, after the validation, so an invalid command never opens one; the other handlers run without. Queries never take part in one. A transactional handler without a configured transaction fails the start (`leyyo.cqrs.no-transaction`), so a forgotten setup never runs writes outside a transaction. Events a handler publishes belong in the same transaction: the outbox of an entity is written with the record (the Outbox and sagas page).',
    examples: [
      {
        id: 'cqrs-transactions',
        title: 'Paying a rental: one commits, one rolls back',
        intro: '`steps` stands for what the database sees.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, Field } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, commands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';

const steps: string[] = [];
commands.configure({
  transaction: async (work) => {
    steps.push('begin');
    try {
      const result = await work();
      steps.push('commit');
      return result;
    } catch (e) {
      steps.push('rollback');
      throw e;
    }
  },
});

@Command()
class PayRental extends CommandDto<string> {
  @Field('leyyo.core.PlainText') rentalId!: string;
  @Field('leyyo.core.Integer') amountCents!: number;
}

@CommandHandler(PayRental, { transaction: true })
class PayRentalHandler implements CommandExecutor<PayRental> {
  execute(command: PayRental): string {
    steps.push(\`insert payment of \${command.amountCents}\`);
    if (command.amountCents > 10_000) throw new ConflictError('over the card limit', { rentalId: command.rentalId });
    steps.push('update rental');
    return \`p-\${command.rentalId}\`;
  }
}

const app = await testKit.app({ classes: [PayRentalHandler] });
out('paid', await commands.send(Object.assign(new PayRental(), { rentalId: 'r-1', amountCents: 800 })));
out('the steps', steps.splice(0));
await commands.send(Object.assign(new PayRental(), { rentalId: 'r-2', amountCents: 20_000 })).catch((e: Error) => out('refused', e.name));
out('the steps', steps.splice(0));
await commands.send(Object.assign(new PayRental(), { rentalId: 'r-3', amountCents: 'lots' })).catch((e: Error) => out('invalid', e.name));
out('the steps', steps.splice(0));
await app.stop();`,
      },
    ],
    nest: 'No transaction in `@nestjs/cqrs`: a transaction is opened in each handler, or a base handler class or a CLS-based transactional library wraps them.',
  },
  {
    id: 'observability',
    level: 'expert',
    label: 'Logs, metrics and traces of every call',
    summary:
      'Every call writes one line (`info` for commands, `debug` for queries) on the logger `leyyo.cqrs.CqrsBus`: `command handled` with the class name under `command` (or `query`), the `handler` and `durationMs`; a routed call writes `command sent` with `transport` (`queue`, `http`) instead of `handler`; a failure writes `command invalid` or `command failed` with only the `error` name, since the error itself is logged once by whoever handles it. The calls are counted through `metricFactory` of `@leyyo/core`, so they show on `/infra/metrics` once `@leyyo/app-infra` is imported: `cqrs_commands_total{name, result}`, `cqrs_command_duration_seconds{name}`, `cqrs_queries_total{name, result}`, `cqrs_query_duration_seconds{name}`, `result` being `ok`, `invalid` (the field rules refused it) or `failed`. Labels hold the class name, never a field. With a tracer (`@leyyo/app-otel`) every call runs in a span of its own, `command StartRental`, a child of the caller’s span. Nothing is measured while no metrics package is plugged into the core.',
    examples: [
      {
        id: 'cqrs-observability',
        title: 'Three calls, as the metrics count them',
        intro:
          '`testTool.infra().plug()` stands for `@leyyo/app-infra`; the durations are left out.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Field } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { Command, CommandDto, CommandHandler, commands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';

@Command()
class LockBike extends CommandDto {
  @Field('leyyo.core.PlainText') bikeId!: string;
}

@CommandHandler(LockBike)
class LockBikeHandler implements CommandExecutor<LockBike> {
  execute(command: LockBike): void {
    if (command.bikeId === 'b-0') throw new DeveloperError('velo.fleet.no-such-bike');
  }
}

const infra = testTool.infra().plug(); // stands for @leyyo/app-infra
const app = await testKit.app({ classes: [LockBikeHandler] });
for (const bikeId of ['b-17', 'b-0', undefined]) {
  await commands.send(Object.assign(new LockBike(), { bikeId })).catch(() => undefined);
}
out('cqrs_commands_total', infra.metrics.get('cqrs_commands_total')?.calls.map((c) => c.labels));
out('cqrs_command_duration_seconds', infra.metrics.get('cqrs_command_duration_seconds')?.calls.map((c) => c.labels));
await app.stop();`,
      },
    ],
    nest: 'Nothing around the bus: an interceptor does not see `CommandBus.execute`, so logging, metrics and spans are a wrapper each team writes.',
  },
  {
    id: 'routes',
    level: 'expert',
    principles: ['solid-d', 'bounded-context'],
    label: 'One call wherever the handler is',
    summary:
      'A command or a query may be handled by another service. The service that sends it routes its class to a transport once, before the start: `commands.route(Class, transport)`, `queries.route(Class, transport)`, or a list of classes for the same transport (`commands.route([LockBike, UnlockBike], fleet)`). A list is routed all or none: every class is checked first, a class given twice in it too, so one wrong class leaves the others unrouted and the start never runs with half a list. There is no way to route a whole contracts package at once, on purpose: what leaves a service stays named in its code. `commands.send` and `queries.ask` stay the one call: the message is validated here (an invalid one never leaves) and handed to the transport instead of a local handler, and the call is logged, counted and traced as a local one, with `transport` in its line. On the other side the transport’s receiver runs the local handler through `commands.receive(Class, data, received?)` (`queries.receive`): the fields are cast back into the class and validated again, and the transaction, the line, the metrics and the span apply as for a local call. A routed class needs no handler here, and one here as well fails the start (`leyyo.cqrs.routed-and-handled`): a class is handled in one place. A class routed twice is `leyyo.cqrs.duplicate-route`, a class without `@Command()` / `@Query()` `leyyo.cqrs.not-a-message`, and a query routed to a transport that brings no answer back (a queue) `leyyo.cqrs.transport-kind`. `commands.isRouted(Class)` tells a routed class. The classes are the handling service’s contract: they live in its `{name}-contracts` package, as its gRPC contracts do, and both sides import the same class with the same field rules. On the wire a class is named by its class name, so a name is used once per service. Moving a handler to another service changes one line at start, never the callers.',
    examples: [
      {
        id: 'cqrs-routes',
        title: 'The fleet service moves out of the rentals service',
        intro:
          'Two transports ship with Leyyo, HTTP and a job queue (both below); this one is a stand-in that records what it carries. Routing a query to a queue shows the check, and two refused lists show that a list is routed all or none.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Field } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, commands, queries, Query, QueryDto, type CommandExecutor, type CqrsCall, type CqrsTransport } from '@leyyo/cqrs';
import { cqrsQueue } from '@leyyo/cqrs-queue';
import { testKit } from '@leyyo/test';

// From @velo/fleet-contracts; the handlers live in the fleet service.
@Command()
class LockBike extends CommandDto<string> {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
@Command()
class UnlockBike extends CommandDto<string> {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
// Handled in this service.
@Command()
class ReportBike extends CommandDto {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
@CommandHandler(ReportBike)
class ReportBikeHandler implements CommandExecutor<ReportBike> {
  execute(): void {}
}
@Query()
class FindBike extends QueryDto<{ id: string; isLocked: boolean }> {
  @Field('leyyo.core.PlainText') bikeId!: string;
}

const carried: unknown[] = [];
const fleet: CqrsTransport = {
  tech: 'recorder',
  canCarryQueries: true,
  send: async (message: object, call: CqrsCall) => {
    carried.push({ call, message: { ...message } });
    return call.isQuery ? { id: 'b-17', isLocked: true } : 'locked';
  },
};
commands.route([LockBike, UnlockBike], fleet); // a list: all or none
queries.route(FindBike, fleet);

const app = await testKit.app({ classes: [ReportBikeHandler] }); // none for the routed classes
out('send', await commands.send(Object.assign(new LockBike(), { bikeId: 'b-17' })));
out('ask', await queries.ask(Object.assign(new FindBike(), { bikeId: 'b-17' })));
await commands.send(Object.assign(new LockBike(), {})).catch((e: Error) => out('invalid, never carried', e.name));
out('what the transport carried', carried);
out('routed', { LockBike: commands.isRouted(LockBike), UnlockBike: commands.isRouted(UnlockBike), handledHere: commands.has(LockBike) });

for (const route of [
  () => commands.route(LockBike, fleet),
  () => queries.route(FindBike, cqrsQueue('fleet.find-bike')),
  () => commands.route([ReportBike, UnlockBike], fleet), // UnlockBike is routed already
  () => commands.route([ReportBike, ReportBike], fleet), // the same class twice
]) {
  try {
    route();
  } catch (e) {
    out('refused', (e as DeveloperError).code);
  }
}
out('ReportBike, after the refused lists', { routed: commands.isRouted(ReportBike), handledHere: commands.has(ReportBike) });
await app.stop();`,
      },
    ],
    nest: 'Two APIs: `CommandBus.execute` inside the process, `ClientProxy.send` / `emit` to another service. Moving a handler rewrites every caller, and the sending side validates nothing unless the team adds it.',
  },
  {
    id: 'over-http',
    level: 'expert',
    principles: ['secure-by-default'],
    label: 'Commands and queries over HTTP',
    summary:
      '`@leyyo/cqrs-http` carries commands and queries to another service and brings their answer back. The sending side routes a class with `cqrsHttp(client, path?)`: every call is validated, then posted with its fields as JSON to `POST {baseUrl}/leyyo/cqrs/commands/{Name}` (`/queries/{Name}`) through an `HttpClient` of `@leyyo/http`, named in `httpClients` (found at the first call, so it may be attached later) or given itself; `path` replaces `/leyyo/cqrs` (`CQRS_HTTP_PATH`) when a gateway serves it elsewhere. `send` and `ask` resolve with what the handler of the other side returned, read as JSON (dates are strings there). The client sends the correlation id, the baggage and its token as for any request, and never posts twice unless its `retry` says so. The handling side serves its classes with `cqrsHttpReceiver.serve({ commands, queries }, { authorize })`, called at import: it makes one controller (later calls add classes) that answers 200 with what the handler returned (no body for nothing). The endpoints change state, so they are never open: `authorize(call, ctx)` is required (`leyyo.cqrs.http.no-authorize` without it), runs before every call after the application’s middleware wrote the caller into the context, and sees a `CqrsHttpCall` (`kind`, `name`, `type`, `permission`); `false` answers 403 `ForbiddenError`, a thrown `UnauthorizedError` 401. A class given as `{ type, permission }` also needs that permission, asked of `permissionCheck` of `@leyyo/core` with no fallback, so without a security package it is 403. Only the classes given are served: another name is 404 `CqrsMessageNotFoundError`. An error comes back as its class, revived by the client: `ConflictError`, a registered class of the contracts package, `ValidationError` (422) with the fields the other side refused. A timeout or a network failure is the client’s own error (the Remote client page).',
    examples: [
      {
        id: 'cqrs-over-http',
        title: 'The rentals service asks the fleet service',
        intro:
          '`remote: true` sends every request of the client to the application’s own in-memory server, so one process plays both services; each contract class is made twice, as each service imports its own copy of `@velo/fleet-contracts`.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, Field } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, commands, queries, Query, QueryDto, QueryHandler, type CommandExecutor, type QueryExecutor } from '@leyyo/cqrs';
import { cqrsHttp, cqrsHttpReceiver, CqrsMessageNotFoundError } from '@leyyo/cqrs-http';
import { HttpClient } from '@leyyo/http';
import { HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

// @velo/fleet-contracts, as each service imports it.
const contracts = () => {
  @Command()
  class LockBike extends CommandDto<string> {
    @Field('leyyo.core.PlainText') bikeId!: string;
  }
  @Command()
  class RetireBike extends CommandDto {
    @Field('leyyo.core.PlainText') bikeId!: string;
  }
  @Query()
  class FindBike extends QueryDto<{ id: string; model: string }> {
    @Field('leyyo.core.PlainText') bikeId!: string;
  }
  return { LockBike, RetireBike, FindBike };
};
const rentals = contracts();
const fleet = contracts();

// The fleet service: its handlers and its endpoints.
@CommandHandler(fleet.LockBike)
class LockBikeHandler implements CommandExecutor<InstanceType<typeof fleet.LockBike>> {
  execute(command: InstanceType<typeof fleet.LockBike>): string {
    if (command.bikeId === 'b-30') throw new ConflictError('the bike is rented', { bikeId: command.bikeId });
    return \`lock-\${command.bikeId}\`;
  }
}
@CommandHandler(fleet.RetireBike)
class RetireBikeHandler implements CommandExecutor<InstanceType<typeof fleet.RetireBike>> {
  execute(): void {}
}
@QueryHandler(fleet.FindBike)
class FindBikeHandler implements QueryExecutor<InstanceType<typeof fleet.FindBike>> {
  execute(query: InstanceType<typeof fleet.FindBike>): { id: string; model: string } {
    return { id: query.bikeId, model: 'Trail Blazer' };
  }
}
const callers: unknown[] = [];
const controller = cqrsHttpReceiver.serve(
  { commands: [fleet.LockBike], queries: [fleet.FindBike] }, // RetireBike is not served
  { authorize: (call) => (callers.push({ kind: call.kind, name: call.name }), true) },
);

// The rentals service: the same classes, routed.
commands.route(rentals.LockBike, cqrsHttp('fleet'));
commands.route(rentals.RetireBike, cqrsHttp('fleet'));
queries.route(rentals.FindBike, cqrsHttp('fleet'));

const app = await testKit.app({
  classes: [HttpServerHost, controller, LockBikeHandler, RetireBikeHandler, FindBikeHandler],
  remote: true,
  setup: () => void new HttpClient({ name: 'fleet', baseUrl: 'http://fleet.test' }).attach(),
});
out('send LockBike', await commands.send(Object.assign(new rentals.LockBike(), { bikeId: 'b-17' })));
out('ask FindBike', await queries.ask(Object.assign(new rentals.FindBike(), { bikeId: 'b-17' })));
try {
  await commands.send(Object.assign(new rentals.LockBike(), { bikeId: 'b-30' }));
} catch (e) {
  out('a rented bike', { isConflictError: e instanceof ConflictError, message: (e as Error).message });
}
try {
  await commands.send(Object.assign(new rentals.RetireBike(), { bikeId: 'b-17' }));
} catch (e) {
  out('not served there', { isNotFound: e instanceof CqrsMessageNotFoundError, message: (e as Error).message });
}
out('authorize saw', callers);
const raw = await app.inject({ method: 'POST', path: '/leyyo/cqrs/commands/LockBike', body: {} });
out('a body the field rules refuse', { status: raw.status, name: (raw.body as { name: string }).name });
await app.stop();`,
      },
    ],
    nest: 'One controller method per command, or `@MessagePattern` on a request/reply transport; the other side’s errors come back as plain objects unless a filter and a mapper are written on both sides, and nothing makes the endpoint check its caller.',
  },
  {
    id: 'http-protection',
    level: 'expert',
    principles: ['least-privilege', 'secure-by-default'],
    label: 'Who may call the HTTP endpoints',
    summary:
      "Three gates stand before a handler of `cqrsHttpReceiver`. The application’s own middleware runs first (`pipeline.use(...)`, e.g. `@Authenticate` of `@leyyo/security`) and writes the caller into the context. Then `authorize(call, ctx)` decides for the classes served with it: a service checks the caller there (`ctx.find(AUTH_SCHEME) === 'jwt'`, the calling service), and one that trusts every caller says so with `authorize: () => true`. Last, a class served as `{ type, permission }` needs that permission of `permissionCheck`; there is no fallback, so the class is closed until a security package answers. Each `serve` call keeps its own options for its classes. The routes follow the maintenance commands of the hub like the application’s own controllers (503 `RouteMaintenanceError`, with `Retry-After` when the end is known): every route, the path, or `controller: 'CqrsController'`, although the controller’s FQN is in Leyyo’s scope, whose probes and metrics maintenance never turns off. A served class must be `@Command()` (in `commands`) or `@Query()` (in `queries`), else `leyyo.cqrs.http.not-a-message`; two classes of one name are `leyyo.cqrs.http.duplicate-name`; a served class without its local handler fails the start (`leyyo.cqrs.http.no-handler`, checked by `cqrsHttpReceiver.checkHandlers()`, which the lifecycle runs after the handlers are found).",
    examples: [
      {
        id: 'cqrs-http-protection',
        title: 'Retiring a bike needs fleet.retire',
        intro:
          'The requests come straight to the endpoint here; `permissionCheck.use` stands for a security package.',
        kind: 'run',
        logs: false,
        code: `import { Field, permissionCheck } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { cqrsHttpReceiver } from '@leyyo/cqrs-http';
import { HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

@Command()
class RetireBike extends CommandDto {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
@CommandHandler(RetireBike)
class RetireBikeHandler implements CommandExecutor<RetireBike> {
  execute(): void {}
}

try {
  (cqrsHttpReceiver.serve as (served: object) => unknown)({ commands: [RetireBike] });
} catch (e) {
  out('serve without authorize', (e as { code: string }).code);
}
let isTrusted = false;
const controller = cqrsHttpReceiver.serve(
  { commands: [{ type: RetireBike, permission: 'fleet.retire' }] },
  { authorize: () => isTrusted },
);
const app = await testKit.app({ classes: [HttpServerHost, controller, RetireBikeHandler] });
const retire = async () => {
  const reply = await app.inject({ method: 'POST', path: '/leyyo/cqrs/commands/RetireBike', body: { bikeId: 'b-17' } });
  return { status: reply.status, name: (reply.body as { name?: string } | undefined)?.name };
};
out('authorize says no', await retire());
isTrusted = true;
out('trusted, no security package', await retire());
permissionCheck.use((action) => (action === 'fleet.retire' ? true : undefined));
out('trusted, with the permission', await retire());
await app.stop();`,
      },
    ],
    nest: 'Guards on each controller, if someone remembers them; a microservice message pattern has no guard unless one is added.',
  },
  {
    id: 'through-a-queue',
    level: 'expert',
    principles: ['retry-backoff', 'least-privilege'],
    label: 'Commands through a job queue',
    summary:
      "`@leyyo/cqrs-queue` carries commands that must survive a restart and may run later. The sending side routes with `cqrsQueue(target)`: every command sent is validated, then added as a job with its fields as JSON (bigints as digits, dates as ISO text) on the `main` connection of `@leyyo/queue`; `{ queue, connection, job }` names another connection and the options of every job (`CqrsJobOptions`: `priority`, `delayMs`, `retries`, `retryDelayMs`, `isBackoff`, `dataVersion`, `headers`), and the queue may be given by its `MessagingPolicy`. A malformed queue name fails where the route is written. `send` resolves with the id of the job once it is added; the handler runs later in the other service and what it returns goes nowhere, unless the route names a reply queue (`reply`, next section). Queries cannot go through a queue (`leyyo.cqrs.transport-kind`). The handling side calls `cqrsQueueWorker(Class, target, { concurrency, authorize })` at import: it makes a `@Worker` class with one `@OnJob` for the queue, named `{Class}QueueWorker`, which `QueueHost` starts with the other workers (an application that lists its own `classes` lists it too). Every job runs the local handler through `commands.receive`, in an `event` context with the correlation id of the call that sent it. Data that fails the field rules fails the job at once (`ValidationError`); an error of the handler is a failed try, tried again as the queue says. The job’s `dataVersion` reaches the handler as the second argument of `execute` (`CqrsReceived`), while the fields are still validated with the current class, so a breaking change rolls out while old jobs drain. A queue carries no caller: without `authorize` whoever can add jobs is trusted and the command runs as the system, so keep the writers of the queue to the services of its policy. `authorize(call, ctx)` sees a `CqrsQueueCall` (`type`, `name`, `queue`, `jobId`, `attempt`, `dataVersion`, `headers`, `data`); `false` fails the try with `ForbiddenError` (tried again as the queue says), and an error it throws fails the try with that error. So the sender can name itself, its route gives every job own headers: `cqrsQueue({ queue, job: { headers: { Caller: 'sales-service' } } })`, which `authorize` reads as `call.headers['Caller']`. The connection writes `content-type`, the correlation id and `data-version` itself; a route that names one of them (in any case) fails at its first send with `leyyo.queue.reserved-header`. Nothing else of the call travels: no token and no headers of the HTTP request that led to the command, since a token would sit in the queue’s store and could expire before the last retry. A header is a claim, not a proof: whoever can add jobs to the queue can write it too, so `authorize` sorts the jobs of the services that keep to the contract (a sender of another service, an old version), and the writers of the queue are still kept to its policy. Delivery is at least once, as on every queue: a handler is safe to run twice (the Job queues page).",
    examples: [
      {
        id: 'cqrs-through-a-queue',
        title: 'Servicing a bike, queued',
        intro:
          'One process plays both services on the memory queue: a copy of the contract is routed, the other handled. The workshop accepts the jobs of the sales service on version 2 of the contract; the second job was added by hand by a sender still on version 1 that does not name itself.',
        source: 'cqrs-mono/docs/use-cases.md (cqrs-u6), workspaces/queue/test/queue.test.ts',
        kind: 'run',
        logs: false,
        code: `import { asl, Field } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, commands, type CommandExecutor, type CqrsReceived } from '@leyyo/cqrs';
import { cqrsQueue, CqrsQueueHost, cqrsQueueWorker } from '@leyyo/cqrs-queue';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

const contract = () => {
  @Command()
  class ServiceBike extends CommandDto {
    @Field('leyyo.core.PlainText') bikeId!: string;
    @Field('leyyo.core.PlainText') reason!: string;
  }
  return ServiceBike;
};
const Sent = contract();
const Handled = contract();

const serviced: unknown[] = [];
@CommandHandler(Handled)
class ServiceBikeHandler implements CommandExecutor<InstanceType<typeof Handled>> {
  execute(command: InstanceType<typeof Handled>, received?: CqrsReceived): void {
    serviced.push({ bikeId: command.bikeId, correlationId: asl.correlationId, dataVersion: received?.dataVersion });
  }
}
const asked: unknown[] = [];
const worker = cqrsQueueWorker(Handled, 'workshop.service-bike', {
  // The sales service on version 2 of the contract; a header is what the sender says, not a proof.
  authorize: (call) => {
    asked.push({ name: call.name, attempt: call.attempt, dataVersion: call.dataVersion, headers: call.headers });
    return call.headers['Caller'] === 'sales-service' && call.dataVersion >= 2;
  },
});
// The sending service names itself on every job of the route.
commands.route(Sent, cqrsQueue({ queue: 'workshop.service-bike', job: { dataVersion: 2, retries: 0, headers: { Caller: 'sales-service' } } }));

const app = await testKit.app({
  classes: [QueueHost, CqrsQueueHost, worker, ServiceBikeHandler],
  setup: () => void QueueMemory.configure({}).attach(),
});
const until = async (check: () => boolean) => { for (let i = 0; i < 400 && !check(); i++) await new Promise((r) => setTimeout(r, 5)); };
out('the worker class', worker.name);
const jobId = await asl.run('http', () => commands.send(Object.assign(new Sent(), { bikeId: 'b-17', reason: 'brakes' })), { correlationId: 'c-7f3a91' });
out('send answers the job id', typeof jobId);
await until(() => serviced.length === 1);
out('the handler saw', serviced);
const queue = queues.get();
const old = await queue.add('workshop.service-bike', { data: { bikeId: 'b-30', reason: 'flat tyre' }, dataVersion: 1, retries: 0 });
await until(() => asked.length === 2);
for (let i = 0; i < 40; i++) await new Promise((r) => setTimeout(r, 5));
out('authorize was asked', asked);
out('the job of version 1', (await queue.findJob('workshop.service-bike', old))?.state);
// A header the connection writes itself cannot be given by a route.
const reserved = cqrsQueue({ queue: 'workshop.service-bike', job: { headers: { 'Data-Version': '3' } } });
try {
  await reserved.send({ bikeId: 'b-41', reason: 'chain' }, { name: 'ServiceBike', isQuery: false });
} catch (e) {
  out('a route naming data-version', (e as { code?: string }).code);
}
await app.stop();`,
      },
    ],
    nest: 'A `@nestjs/bullmq` producer on one side and a `@Processor` on the other that calls the handler by hand; validation, the transaction and the logging of the bus are skipped, and nothing asks who added the job.',
  },
  {
    id: 'queue-replies',
    level: 'expert',
    principles: ['retry-backoff', 'fail-fast'],
    label: 'The result of a queued command: a reply queue',
    summary:
      "A command through a queue resolves with the id of its job, but the sender sometimes needs what the handler returned (the id of a payment) and must not wait for it in memory: the pod that sent it may stop before the answer comes. A route with `reply` names a queue for the answers: `cqrsQueue({ queue: 'payments.charge-card', reply: 'payments.replies' })` adds the header `Reply-To` to every job, and the worker of the other service, `cqrsQueueWorker` as before, answers there once per job with a `CqrsQueueReply`: `jobId` (the id that `commands.send` answered, so the sender matches the reply to what it sent), `command` (the class name) and either `result` (what the handler returned, as JSON; `null` for nothing) or `error` (`name`, the FQN of the error class; `message`; `params`, without the error’s own `$` fields such as its HTTP status `$status`, which stay inside the service). Only a refusal is answered as an error: a `DeveloperError` or a 4xx error other than 408 and 429 (`ConflictError`, `ForbiddenError`, `ValidationError` of data that breaks the field rules). A refusal ends the job without another try, since trying again would refuse again. A runtime failure (a 5xx error, 408, 429, an error that is not of Leyyo) fails the try as usual and is answered only when a later try succeeds or refuses; a job that fails for good sends no reply, so the sender waits with a timeout. The sending service takes the replies with `cqrsQueueReplies(queue, handle, { connection?, concurrency? })`, called at import like `cqrsQueueWorker`: it makes a `@Worker` class named after the queue (`PaymentsRepliesReplyWorker`) that hands every reply to `handle` (`CqrsQueueReplyHandler`) on whichever pod takes it; nothing waits in memory, so a reply survives the pod that sent the command, and an error of `handle` fails the try, tried again as the queue says. The worker answers on its own connection, so both services share the queue system. The types do not tell a queued answer from a handler’s: `ChargeCard extends CommandDto<string>` keeps the handler’s result (the payment id), and `commands.send` is typed with it on every route, while through a queue it resolves with the job id, a string as well; the route decides, so write it next to the route. A `@leyyo/flow-saga` step waits for the reply with `awaitReply` (`cqrsQueueReplies('payments.replies', (reply) => sagas.reply(reply))`), and a refusal undoes the steps before it. The same round trip ran on the memory queue, on BullMQ (Redis) and on SQS (ElasticMQ).",
    examples: [
      {
        id: 'cqrs-queue-replies',
        title: 'Charging a rental through the payments queue',
        intro:
          'One process plays both services on the memory queue, as above. Three charges: one the bank takes, one it declines (a `ConflictError`, a refusal), and one that meets a busy bank first (a `ServiceUnavailableError`, a runtime failure) and passes on the second try. Job ids differ on every run, so the replies are shown by what was sent.',
        source:
          'cqrs-mono/docs/use-cases.md (cqrs-u11), workspaces/queue/test/queue.test.ts (cqrs-t59, cqrs-t60)',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, Field, ServiceUnavailableError } from '@leyyo/core';
import { Command, CommandDto, CommandHandler, commands, type CommandExecutor } from '@leyyo/cqrs';
import { cqrsQueue, CqrsQueueHost, cqrsQueueReplies, cqrsQueueWorker, type CqrsQueueReply } from '@leyyo/cqrs-queue';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing';
import { testKit } from '@leyyo/test';

// The handler returns the id of the payment; through the queue, send answers the job id.
const contract = () => {
  @Command()
  class ChargeCard extends CommandDto<string> {
    @Field('leyyo.core.PlainText') rentalId!: string;
    @Field('leyyo.core.Integer') amountCents!: number;
  }
  return ChargeCard;
};
const Sent = contract();
const Handled = contract();

// The payments service.
const tries: Record<string, number> = {};
@CommandHandler(Handled)
class ChargeCardHandler implements CommandExecutor<InstanceType<typeof Handled>> {
  execute(command: InstanceType<typeof Handled>): string {
    tries[command.rentalId] = (tries[command.rentalId] ?? 0) + 1;
    if (command.amountCents > 10_000) throw new ConflictError('the card was declined', { rentalId: command.rentalId });
    if (command.rentalId === 'r-12' && tries['r-12'] === 1) throw new ServiceUnavailableError('the bank is busy');
    return \`pay-\${command.rentalId}\`;
  }
}
const worker = cqrsQueueWorker(Handled, 'payments.charge-card');

// The rentals service: the route names the reply queue, and a worker of its own takes the replies.
commands.route(Sent, cqrsQueue({ queue: 'payments.charge-card', reply: 'payments.replies', job: { retries: 2, retryDelayMs: 1 } }));
const replies: CqrsQueueReply[] = [];
const replyWorker = cqrsQueueReplies('payments.replies', (reply) => {
  replies.push(reply); // a saga goes on here: sagas.reply(reply)
});

const app = await testKit.app({
  classes: [QueueHost, CqrsQueueHost, worker, replyWorker, ChargeCardHandler],
  setup: () => void QueueMemory.configure({}).attach(),
});
out('the reply worker', replyWorker.name);
const sent = new Map<unknown, string>();
for (const [rentalId, amountCents] of [['r-10', 4_500], ['r-11', 25_000], ['r-12', 3_000]] as const) {
  const jobId = await commands.send(Object.assign(new Sent(), { rentalId, amountCents }));
  sent.set(jobId, rentalId);
}
for (let i = 0; i < 400 && replies.length < 3; i++) await new Promise((r) => setTimeout(r, 5));
for (const reply of [...replies].sort((a, b) => (sent.get(a.jobId) ?? '').localeCompare(sent.get(b.jobId) ?? ''))) {
  const { jobId, ...rest } = reply;
  out(\`the reply for \${sent.get(jobId) ?? '?'}\`, rest);
}
out('tries of the handler', tries);
const declined = [...sent].find(([, rentalId]) => rentalId === 'r-11')?.[0] as string;
out('the declined job', (await queues.get().findJob('payments.charge-card', declined))?.state);
await app.stop();`,
      },
      {
        id: 'cqrs-queue-replies-servers',
        title: 'The same route on BullMQ or SQS',
        intro:
          'Only the connection changes; the route, the worker and the reply worker stay as above. Both services attach a connection to the same queue system (the names of the queues are the contract).',
        kind: 'code',
        code: `import { QUEUE_BULLMQ_CONFIG, QueueBullmq } from '@leyyo/queue-bullmq';
import { QUEUE_AWS_CONFIG, QueueAws } from '@leyyo/queue-aws';

// BullMQ: QUEUE_BULLMQ_URL, a Redis that keeps its data (AOF), not the cache.
QueueBullmq.create().configure(QUEUE_BULLMQ_CONFIG).attach();
// or SQS: QUEUE_AWS_REGION (and QUEUE_AWS_ENDPOINT for ElasticMQ on a developer machine).
QueueAws.create().configure(QUEUE_AWS_CONFIG).attach();

commands.route(ChargeCard, cqrsQueue({ queue: 'payments.charge-card', reply: 'payments.replies' }));
cqrsQueueReplies('payments.replies', (reply) => sagas.reply(reply));`,
        result:
          "The tests of cqrs-mono (cqrs-t64, cqrs-t65) run this round trip on BullMQ (`my-redis`) and SQS (`my-elasticmq`): one command sent, `{ jobId, command: 'PackOrder', result: 'box-o-b1' }` back on the reply queue, the `jobId` the one `commands.send` answered.",
      },
    ],
    nest: '`ClientProxy.send` with a `@MessagePattern` gives request and reply, but the caller waits in memory: a reply that comes after its pod stopped is lost, and a refusal and a runtime failure come back alike.',
  },
  {
    id: 'start-and-stop',
    level: 'expert',
    label: 'While the service starts and stops',
    summary:
      'The lifecycle mounts the handlers after the bootstrap hooks and forgets them after the drain, but a queue’s workers start at bootstrap and stop at shutdown, outside that order. Two rules keep jobs from failing with `leyyo.cqrs.unknown-message` then. A message received through `commands.receive` while the application starts waits until the handlers are mounted (and fails as usual if the start fails). And a host may hold the handlers past the drain: `cqrsLifecycle.hold()` keeps them mounted until the matching `cqrsLifecycle.release()`; the last release forgets them when the lifecycle has let them go already. `CqrsQueueHost` of `@leyyo/cqrs-queue` does it for the queues (hold before `QueueHost` starts the workers, release after it stopped them); it joins the application when the package is imported, so there is nothing to write unless the application lists its own `classes`, where it belongs next to `QueueHost`.',
    examples: [
      {
        id: 'cqrs-start-and-stop',
        title: 'A hold keeps the handlers past the drain',
        intro:
          '`testTool.lifecycle` of `@leyyo/core/testing` starts and stops the lifecycle alone; `testKit.app` would also put every state back when it stops.',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { Command, CommandDto, CommandHandler, commands, cqrsLifecycle, type CommandExecutor } from '@leyyo/cqrs';

@Command()
class ParkBike extends CommandDto {
  @Field('leyyo.core.PlainText') bikeId!: string;
}
@CommandHandler(ParkBike)
class ParkBikeHandler implements CommandExecutor<ParkBike> {
  execute(): void {}
}

const lifecycle = testTool.lifecycle([ParkBikeHandler]);
await lifecycle.start();
cqrsLifecycle.hold(); // a host whose consumers stop after the drain
await lifecycle.stop();
out('stopped, held', commands.has(ParkBike));
await commands.receive(ParkBike, { bikeId: 'b-17' }).then(() => out('a late job', 'handled'));
cqrsLifecycle.release();
out('released', commands.has(ParkBike));`,
      },
    ],
    nest: 'The order of `onModuleInit` and `onModuleDestroy` across modules decides it; teams find out under load.',
  },
  {
    id: 'own-transport',
    level: 'guru',
    principles: ['solid-o'],
    label: 'A transport of your own',
    summary:
      'A transport is any `CqrsTransport`: `tech` (what its log line names), `canCarryQueries` (only one that brings an answer back) and `send(message, call)`, which gets the message already validated and a `CqrsCall` (`name`, the class name, the same in both services; `isQuery`) and resolves with what comes back. Its own errors, and the ones that came back, are thrown as they are. The receiving side never runs a handler itself: it calls `commands.receive(Class, data, { dataVersion })` or `queries.receive(Class, data)` with the fields as they travelled, so the casting, the field rules, the transaction, the line, the metrics and the span are those of a local call; it finds the class by the name it received, from the classes it serves (never from a name the caller chose freely). Write the data as plain JSON (`serialize` of `@leyyo/core`, as the queue transport does) and name the class by `call.name`. A gRPC transport, a broker with replies or a function call of a cloud provider all fit this shape.',
    examples: [
      {
        id: 'cqrs-own-transport',
        title: 'A transport over a channel, with its receiver',
        intro:
          'The channel stands for the network: the message goes as JSON, the receiver finds the class among the ones it serves.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Field, serialize } from '@leyyo/core';
import { CommandHandler, commands, Command, CommandDto, type CommandExecutor, type CqrsCall, type CqrsTransport } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';

const contract = () => {
  @Command()
  class ChargeRider extends CommandDto<string> {
    @Field('leyyo.core.PlainText') riderId!: string;
    @Field('leyyo.core.Integer') amountCents!: number;
  }
  return ChargeRider;
};
const Sent = contract();
const Handled = contract();

// The receiving side: the classes it serves, by name.
const served = new Map<string, Function>([['ChargeRider', Handled]]);
const receive = async (json: string) => {
  const { name, data } = JSON.parse(json) as { name: string; data: unknown };
  const cls = served.get(name);
  if (cls === undefined) throw new DeveloperError('velo.channel.not-served', \`\${name} is not served\`);
  return commands.receive(cls as never, data);
};

class ChannelTransport implements CqrsTransport {
  readonly tech = 'channel';
  readonly canCarryQueries = false;
  sent: string[] = [];
  async send(message: object, call: CqrsCall): Promise<unknown> {
    const json = JSON.stringify({ name: call.name, data: serialize(message) });
    this.sent.push(json);
    return receive(json); // the network
  }
}

@CommandHandler(Handled)
class ChargeRiderHandler implements CommandExecutor<InstanceType<typeof Handled>> {
  execute(command: InstanceType<typeof Handled>): string {
    return \`charged \${command.amountCents} to \${command.riderId}\`;
  }
}

const channel = new ChannelTransport();
commands.route(Sent, channel);
const app = await testKit.app({ classes: [ChargeRiderHandler] });
out('the answer', await commands.send(Object.assign(new Sent(), { riderId: 'u-42', amountCents: 800 })));
out('on the wire', channel.sent);
await commands.receive(Handled, { riderId: 'u-42', amountCents: 'all' }).catch((e: Error) => out('received data the rules refuse', e.name));
await app.stop();`,
      },
    ],
    nest: 'A custom transport strategy and `ClientProxy` of `@nestjs/microservices`, a different API from the in-process `CommandBus`.',
  },
  {
    id: 'testing',
    level: 'guru',
    label: 'Testing handlers and routes',
    summary:
      'A handler is a class: a unit test creates it with its dependencies and calls `execute`. A test of the bus starts the handlers with `testKit.app({ classes })` of `@leyyo/test` (or `testTool.lifecycle(classes)` of `@leyyo/core/testing`) and stops them after; `commands.$testReset()` and `queries.$testReset()` forget the handlers, the routes, the transaction and the classes loaded so far, so the start check of the next test does not ask for their handlers, and `cqrsLifecycle.$testReset()`, `cqrsHttpReceiver.$testReset()` the holds and the served classes. To test both sides of a transport in one process, make each contract class twice (one routed, one handled): one class cannot be both. Over HTTP, `remote: true` of `testKit.app` (or `MemoryHttpProvider` with `MemoryHttpClientProvider` of `@leyyo/http/testing`) needs no network; through a queue, `QueueMemory` of `@leyyo/queue/testing`, and the class `cqrsQueueWorker` returns goes to `workers.mount({ workers })`.',
    examples: [
      {
        id: 'cqrs-testing',
        title: 'A test file of the rentals service',
        intro:
          'Each test starts its own application and stops it, so the handlers never leak into the next test.',
        kind: 'code',
        result:
          'The test passes without a database, a server or a queue; `$testReset` keeps the start check of the next test from asking for handlers of classes this file loaded.',
        code: `import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { commands, queries } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';
import { RentalStore, StartRental, StartRentalHandler } from '../src/rentals';

afterEach(() => {
  commands.$testReset();
  queries.$testReset();
});

describe('StartRental', () => {
  test('[rentals-t12] the handler stores the rental and answers its id', async () => {
    const app = await testKit.app({ classes: [RentalStore, StartRentalHandler] });
    try {
      const id = await commands.send(Object.assign(new StartRental(), { bikeId: 'b-17', riderId: 'u-42' }));
      assert.equal(app.get(RentalStore).rentals.get(id)?.bikeId, 'b-17');
    } finally {
      await app.stop();
    }
  });
});`,
      },
    ],
    nest: '`Test.createTestingModule` with `CqrsModule` and the handlers as providers; the bus is mocked or the handler is called directly.',
  },
];

/** The members of `commands` and `queries`. */
export const CQRS_MEMBERS = [
  {
    member: 'commands.send(command)',
    what: 'validates, runs the one handler (or the route) and resolves with its result; `R` of `CommandDto<R>`',
  },
  {
    member: 'queries.ask(query)',
    what: 'validates, runs the one handler (or the route) and resolves with its answer; `R` of `QueryDto<R>`',
  },
  {
    member: 'commands.configure({ transaction })',
    what: 'how a transaction runs, for handlers with `{ transaction: true }`; call before the start',
  },
  {
    member: 'commands.route(Class | Class[], transport), queries.route',
    what: 'sends the class, or each class of a list, through a transport instead of a local handler; a list all or none (every class checked first); call before the start',
  },
  {
    member: 'commands.receive(Class, data, received?), queries.receive',
    what: 'runs a message that came through a transport with the local handler, cast and validated; waits while the application starts',
  },
  { member: 'commands.has(Class), queries.has', what: 'whether the class has a handler now' },
  { member: 'commands.isRouted(Class), queries.isRouted', what: 'whether the class is routed' },
  {
    member: 'commands.$testReset(), queries.$testReset()',
    what: 'only for tests: forgets handlers, routes, the transaction and the classes so far',
  },
  {
    member: 'cqrsLifecycle.hold(), .release()',
    what: 'keeps the handlers mounted past the drain until the last release',
  },
  { member: 'cqrsLifecycle.$testReset()', what: 'only for tests: forgets the holds' },
] as const;

/** The developer errors of the three packages, by key. */
export const CQRS_DEV_ERRORS = [
  {
    key: 'leyyo.cqrs.no-handler',
    when: 'a `@Command` / `@Query` class with neither a handler nor a route, at start',
  },
  { key: 'leyyo.cqrs.duplicate-handler', when: 'two handlers of one class, at start' },
  {
    key: 'leyyo.cqrs.not-a-message',
    when: 'a handler, or a route, of a class without `@Command()` / `@Query()`',
  },
  { key: 'leyyo.cqrs.no-execute', when: 'a handler class without `execute`, at start' },
  {
    key: 'leyyo.cqrs.no-transaction',
    when: '`{ transaction: true }` without `commands.configure({ transaction })`, at start',
  },
  {
    key: 'leyyo.cqrs.routed-and-handled',
    when: 'a class routed and handled in one service, at start',
  },
  {
    key: 'leyyo.cqrs.duplicate-route',
    when: 'a class routed twice, or given twice in one list; a list with one refused class routes none of it',
  },
  {
    key: 'leyyo.cqrs.transport-kind',
    when: 'a query routed to a transport without answers (a queue)',
  },
  {
    key: 'leyyo.cqrs.unknown-message',
    when: 'a message sent with no handler and no route: before the start, after the stop, a plain object',
  },
  { key: 'leyyo.cqrs.http.no-authorize', when: '`cqrsHttpReceiver.serve` without `authorize`' },
  {
    key: 'leyyo.cqrs.http.not-a-message',
    when: 'a served class without `@Command()` (in `commands`) or `@Query()` (in `queries`)',
  },
  { key: 'leyyo.cqrs.http.duplicate-name', when: 'two served classes of one name' },
  { key: 'leyyo.cqrs.http.no-handler', when: 'a served class without its local handler, at start' },
  {
    key: 'leyyo.cqrs.http.no-request',
    when: 'the endpoint run outside an HTTP request (call `commands.receive` instead)',
  },
  {
    key: 'leyyo.cqrs.queue.circular-message',
    when: 'a command sent to a queue that contains itself',
  },
] as const;
