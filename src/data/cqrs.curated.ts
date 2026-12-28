/**
 * The commands and queries page (`/cqrs/`): `@leyyo/cqrs` (`@CqrsCommand` / `@CqrsQuery` DTOs, one handler
 * each, `cqrsCommands.send` / `cqrsQueries.ask`), `@leyyo/cqrs-http` (`cqrsHttp`, `cqrsHttpReceiver`) and
 * `@leyyo/cqrs-queue` (`cqrsQueue`, `cqrsQueueWorker`, `cqrsQueueReplies`). The examples run as they are shown, one
 * process each (`npm run examples:generate cqrs`, `isolate`), in memory: `testKit.app` of
 * `@leyyo/test` for the application, its in-memory HTTP server for the other service, and
 * `QueueMemory` of `@leyyo/queue/testing` for the job queue. Their outputs go into
 * `cqrs.generated.json`; job ids and durations are left out of them.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each; lines of the test harness end with `// hide`. Edge cases and misuse errors are told in
 * the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const CQRS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'commands',
    level: 'build',
    principles: ['separation-of-concerns', 'solid-s'],
    label: 'A command and its handler',
    summary:
      'A command is something to do: it may change state and returns at most one value, the id of a new record. Its class is a DTO marked `@CqrsCommand()` that extends `CommandDto<R>`, `R` being what the handler returns (`void` when left out); `CommandDto` adds no field and no code, it only carries `R` to `cqrsCommands.send`. Its fields carry the rules of `@leyyo/core` (`@Field`), like any DTO. The class has exactly one handler, `@CqrsCommandHandler(Class)`, a class the container creates like a service (so it takes `inject(...)`) and that implements `CommandExecutor<C>`, whose `execute(command)` is checked against `R`. `await cqrsCommands.send(command)` validates the command with the field rules of its class first, so an invalid one never reaches the handler (`ValidationError`, 422), then runs the handler in the context of the caller (its correlation id, its user) and resolves with its result. The handlers are found when the application starts and forgotten after it stopped: `commands.has(Class)` says whether a class has one now. `@Infer` is the suggested form where a class is needed: each type is written once, in TypeScript, so a `@Field` can never drift from it, and the rules sit in the types. Under the example the TypeScript and the JavaScript it becomes stand side by side, with the record `leyyo extract` keeps.',
    examples: [
      {
        id: 'cqrs-commands',
        title: 'Start a rental with one command',
        intro:
          'A rider taps “Unlock” on bike b-17, and a rental starts. That is Velo’s first command: the handler stores the rental and answers its id, the one value a command may give back. The service is started with these classes as `main.ts` starts it (hidden).',
        kind: 'run',
        logs: false,
        compiled: 'start-rental',
        code: `// src/rentals/rental.store.ts
import { Field, inject, Injectable } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class RentalStore {
  readonly rentals = new Map<string, { bikeId: string; riderId: string }>(); // the database, for now
}

// src/rentals/start-rental.command.ts
@CqrsCommand()
class StartRental extends CommandDto<string> { // string: the id of the new rental

  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.PlainText')
  riderId!: string;
}

// src/rentals/start-rental.handler.ts
@CqrsCommandHandler(StartRental)
class StartRentalHandler implements CommandExecutor<StartRental> {
  private readonly _store = inject(RentalStore);

  execute(command: StartRental): string {
    const id = \`r-\${this._store.rentals.size + 1}\`;
    this._store.rentals.set(id, { bikeId: command.bikeId, riderId: command.riderId });
    return id;
  }
}
// compiled-end

const app = await testKit.app({ classes: [RentalStore, StartRentalHandler] }); // hide

// src/rentals/rentals.controller.ts: POST /rentals
const rentalId = await cqrsCommands.send(Object.assign(new StartRental(), { bikeId: 'b-17', riderId: 'u-42' }));
out('rentalId', rentalId);
out('rental', app.get(RentalStore).rentals.get(rentalId)); // hide
await app.stop(); // hide`,
      },
      {
        id: 'cqrs-commands-infer',
        title: 'The same command, each type written once (suggested)',
        intro:
          'A week later someone renamed `riderId` in the TypeScript type and forgot the `@Field` next to it. With `@Infer` there is nothing to forget: the command stays a class, since it is sent and routed by its class, but its fields take their types from TypeScript, recorded by `leyyo extract`. A rental without a rider is still refused. The service is started as before (hidden).',
        kind: 'run',
        logs: false,
        compiled: 'start-rental',
        code: `// src/rentals/rental.store.ts
import { defineNamespace, Fqn, Infer, inject, Injectable, type ValidationError } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor } from '@leyyo/cqrs';
import type { PlainText } from '@leyyo/rule-types';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rentals');

@Injectable()
export class RentalStore {
  readonly rentals = new Map<string, { bikeId: string; riderId: string }>();
}

// src/rentals/start-rental.command.ts
@Fqn(FQN)
@CqrsCommand()
@Infer()
export class StartRental extends CommandDto<string> {
  bikeId!: PlainText;
  riderId!: PlainText; // the type is the rule
}

// src/rentals/start-rental.handler.ts
@CqrsCommandHandler(StartRental)
export class StartRentalHandler implements CommandExecutor<StartRental> {
  private readonly _store = inject(RentalStore);

  execute(command: StartRental): string {
    const id = \`r-\${this._store.rentals.size + 1}\`;
    this._store.rentals.set(id, { bikeId: command.bikeId, riderId: command.riderId });
    return id;
  }
}
// compiled-end

const app = await testKit.app({ classes: [RentalStore, StartRentalHandler] }); // hide

// src/rentals/rentals.controller.ts: POST /rentals
const rentalId = await cqrsCommands.send(Object.assign(new StartRental(), { bikeId: 'b-17', riderId: 'u-42' }));
out('rentalId', rentalId);

// A request that lost its rider on the way
try {
  await cqrsCommands.send(Object.assign(new StartRental(), { bikeId: 'b-18' }));
} catch (e) {
  out('refused', (e as ValidationError).items.map((item) => item.message)); // a 422; the handler never ran
}
await app.stop(); // hide`,
      },
      {
        id: 'cqrs-commands-invalid',
        title: 'An app update that forgot the rider',
        intro:
          'One Friday a build of the mobile app sent rentals without a rider id. The field rules refused every one of them before the handler ran, so no half rental ever reached the database, and the 422s pointed straight at the missing field. The service runs the handler of the first example (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rentals.controller.ts
import { Field, ValidationError } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test'; // hide

// hide-start
@CqrsCommand()
class StartRental extends CommandDto<string> {
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.PlainText')
  riderId!: string;
}

@CqrsCommandHandler(StartRental)
class StartRentalHandler implements CommandExecutor<StartRental> {
  execute(): string {
    return 'r-1';
  }
}

const app = await testKit.app({ classes: [StartRentalHandler] });
// hide-end

// The body as the broken build sent it
try {
  await cqrsCommands.send(Object.assign(new StartRental(), { bikeId: 'b-17' }));
} catch (e) {
  if (e instanceof ValidationError) {
    out('paths', e.items.map((item) => item.params['path']));
  }
}
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/cqrs`: `@CqrsCommandHandler`, `ICommandHandler` and `CommandBus.execute` (the result typed with `Command<R>`). The bus does nothing around the handler: the `ValidationPipe` runs on controllers, so a command built in code is never checked.',
  },
  {
    id: 'queries',
    level: 'build',
    principles: ['separation-of-concerns'],
    label: 'A query and its handler',
    summary:
      'A query only reads and returns its answer. The pattern is the same as for a command: `@CqrsQuery()` on a DTO that extends `QueryDto<R>` (here `R` is required), one `@CqrsQueryHandler(Class)` that implements `QueryExecutor<Q>`, and `await cqrsQueries.ask(query)`, which validates the query, runs its handler and resolves with the answer, typed `R`; a `limit` of `"all"` for an `Integer` field is a `ValidationError` naming `$.limit`, and the handler never runs. A query never takes part in a transaction, and its line is written at `debug`, where a command’s is `info`. Keeping the two apart lets the reading side change (a cache, a read model, another database) without touching the commands.',
    examples: [
      {
        id: 'cqrs-queries',
        title: 'Show a rider their last ride',
        intro:
          'The app’s home screen shows the rider’s last ride. A query reads and answers; its answer is typed `RentalView[]`, from `QueryDto<RentalView[]>`, so the screen’s code knows what it gets. A map stands for the read model (hidden), and the service starts as before (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/rentals/list-rentals.query.ts
import { Field } from '@leyyo/core';
import { cqrsQueries, CqrsQuery, QueryDto, CqrsQueryHandler, type QueryExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test'; // hide

interface RentalView {
  id: string;
  bikeId: string;
}

// hide-start
const rentalsOf: Record<string, RentalView[]> = {
  'u-42': [{ id: 'r-1', bikeId: 'b-17' }, { id: 'r-4', bikeId: 'b-30' }],
};
// hide-end

@CqrsQuery()
class ListRentals extends QueryDto<RentalView[]> {
  @Field('leyyo.core.PlainText')
  riderId!: string;

  @Field('leyyo.core.Integer')
  limit!: number;
}

// src/rentals/list-rentals.handler.ts
@CqrsQueryHandler(ListRentals)
class ListRentalsHandler implements QueryExecutor<ListRentals> {
  execute(query: ListRentals): RentalView[] {
    return (rentalsOf[query.riderId] ?? []).slice(0, query.limit); // newest first in the read model
  }
}

const app = await testKit.app({ classes: [ListRentalsHandler] }); // hide

// src/home/home.controller.ts: the rider's home screen
const latest = await cqrsQueries.ask(Object.assign(new ListRentals(), { riderId: 'u-42', limit: 1 }));
out('latest', latest);
await app.stop(); // hide`,
      },
    ],
    nest: '`@CqrsQueryHandler`, `IQueryHandler` and `QueryBus.execute` of `@nestjs/cqrs`, again without validation, logging or metrics around the handler.',
  },
  {
    id: 'start-checks',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Mistakes fail the start, not the first call',
    summary:
      'After the bootstrap hooks the lifecycle finds the handlers among the classes of the application and checks them; a mistake stops the start with a `DeveloperError` whose `fix` holds the code to write: a `@CqrsCommand()` or `@CqrsQuery()` class with neither a handler nor a route (`leyyo.cqrs.no-handler`, with the class names in `messages`), two handlers of one class (`duplicate-handler`), a handler of a class without `@CqrsCommand()` / `@CqrsQuery()` (`not-a-message`), a handler without `execute` (`no-execute`), `{ transaction: true }` without a configured transaction (`no-transaction`), and a class both routed and handled in one service (`routed-and-handled`). Sending a message that has no handler (before the start, after the stop, a plain object) is `leyyo.cqrs.unknown-message`. The check covers every command and query class the process loaded, so a sending service routes every class it imports from a contracts package.',
    examples: [
      {
        id: 'cqrs-start-checks',
        title: 'Find the missing handler at the deploy, not at the end of a ride',
        intro:
          '`EndRental` was merged into the rentals service, but its handler was still on someone’s branch. In Nest that shows up when the first rider tries to end a ride. Here the service refused to start, and the error named the class, so the deploy stopped instead.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/end-rental.command.ts
import { type DeveloperError, Field } from '@leyyo/core';
import { CqrsCommand, CommandDto } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';

@CqrsCommand()
class EndRental extends CommandDto {
  @Field('leyyo.core.PlainText')
  rentalId!: string;
}

// src/main.ts: the deploy starts the service, without EndRental's handler
try {
  await testKit.app({ classes: [] });
} catch (e) {
  const error = e as DeveloperError;
  out('error.code', error.code);
  out('messages', error.params['messages']); // the classes with no handler
}`,
      },
    ],
    nest: '`CommandHandlerNotFoundException` when the command is executed, maybe days after the deploy; a second handler for one class silently replaces the first.',
  },
  {
    id: 'transactions',
    level: 'scale',
    label: 'Commands in a transaction',
    summary:
      'The package opens no transaction itself: the application says once how one runs, `cqrsCommands.configure({ transaction })`, a `CommandTransaction` that calls `work` inside a transaction of its data source, commits when it resolves and rolls back when it rejects (`(work) => database.transaction(work)`). A handler marked `@CqrsCommandHandler(Class, { transaction: true })` then runs inside it, after the validation, so an invalid command never opens one; the other handlers run without. Queries never take part in one. A transactional handler without a configured transaction fails the start (`leyyo.cqrs.no-transaction`), so a forgotten setup never runs writes outside a transaction. Events a handler publishes belong in the same transaction: the outbox of an entity is written with the record (the Outbox and sagas page).',
    examples: [
      {
        id: 'cqrs-transactions',
        title: 'Pay for a rental in one transaction',
        intro:
          'Paying a rental writes twice: the payment, and the rental marked as paid. Both or neither, so the handler asks for a transaction and the bus opens it around `execute`. A stand-in database notes what it is told (hidden); in the service the transaction is the data source’s own.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const database: string[] = [];
const db = {
  transaction: async <T>(work: () => Promise<T>): Promise<T> => {
    database.push('begin');
    try {
      const result = await work();
      database.push('commit');
      return result;
    } catch (e) {
      database.push('rollback');
      throw e;
    }
  },
};
// hide-end
// Once, for every handler that asks for a transaction
cqrsCommands.configure({ transaction: (work) => db.transaction(work) });

// src/payments/pay-rental.handler.ts
@CqrsCommand()
class PayRental extends CommandDto<string> {
  @Field('leyyo.core.PlainText')
  rentalId!: string;

  @Field('leyyo.core.Integer')
  amountCents!: number;
}

@CqrsCommandHandler(PayRental, { transaction: true })
class PayRentalHandler implements CommandExecutor<PayRental> {
  execute(command: PayRental): string {
    database.push(\`insert payment of \${command.amountCents}\`);
    database.push('update rental');
    return \`p-\${command.rentalId}\`;
  }
}

const app = await testKit.app({ classes: [PayRentalHandler] }); // hide

// src/payments/payments.controller.ts: the rider pays 8 euros
const paymentId = await cqrsCommands.send(Object.assign(new PayRental(), { rentalId: 'r-1', amountCents: 800 }));
out('paymentId', paymentId);
out('database', database); // what the database saw
await app.stop(); // hide`,
      },
      {
        id: 'cqrs-transactions-rollback',
        title: 'A charge over the card limit leaves nothing behind',
        intro:
          'A group booked six cargo bikes for a weekend, 200 euros on one card, over its limit. The payment row was already written when the handler noticed; the transaction rolled it back, and the rider got the error instead of a rental marked half paid. The stand-in database is hidden again.',
        kind: 'run',
        logs: false,
        code: `// src/payments/pay-rental.handler.ts
import { ConflictError, Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const database: string[] = [];
cqrsCommands.configure({
  transaction: async (work) => {
    database.push('begin');
    try {
      const result = await work();
      database.push('commit');
      return result;
    } catch (e) {
      database.push('rollback');
      throw e;
    }
  },
});
// hide-end

@CqrsCommand()
class PayRental extends CommandDto<string> {
  @Field('leyyo.core.PlainText')
  rentalId!: string;

  @Field('leyyo.core.Integer')
  amountCents!: number;
}

@CqrsCommandHandler(PayRental, { transaction: true })
class PayRentalHandler implements CommandExecutor<PayRental> {
  execute(command: PayRental): string {
    database.push(\`insert payment of \${command.amountCents}\`);
    if (command.amountCents > 10_000) throw new ConflictError('over the card limit', { rentalId: command.rentalId });
    database.push('update rental');
    return \`p-\${command.rentalId}\`;
  }
}

const app = await testKit.app({ classes: [PayRentalHandler] }); // hide

// src/payments/payments.controller.ts: the weekend booking
try {
  await cqrsCommands.send(Object.assign(new PayRental(), { rentalId: 'r-2', amountCents: 20_000 }));
} catch (e) {
  out('e.message', (e as ConflictError).message); // a 409 for the rider
}
out('database', database); // the payment row is gone again
await app.stop(); // hide`,
      },
    ],
    nest: 'No transaction in `@nestjs/cqrs`: a transaction is opened in each handler, or a base handler class or a CLS-based transactional library wraps them.',
  },
  {
    id: 'observability',
    level: 'scale',
    label: 'Logs, metrics and traces of every call',
    summary:
      'Every call writes one line (`info` for commands, `debug` for queries) on the logger `leyyo.cqrs.CqrsBus`: `command handled` with the class name under `command` (or `query`), the `handler` and `durationMs`; a routed call writes `command sent` with `transport` (`queue`, `http`) instead of `handler`; a failure writes `command invalid` or `command failed` with only the `error` name, since the error itself is logged once by whoever handles it. The calls are counted through `metricFactory` of `@leyyo/core`, so they show on `/infra/metrics` once `@leyyo/app-infra` is imported: `cqrs_commands_total{name, result}`, `cqrs_command_duration_seconds{name}`, `cqrs_queries_total{name, result}`, `cqrs_query_duration_seconds{name}`, `result` being `ok`, `invalid` (the field rules refused it) or `failed`. Labels hold the class name, never a field. With a tracer (`@leyyo/app-otel`) every call runs in a span of its own, `command StartRental`, a child of the caller’s span. Nothing is measured while no metrics package is plugged into the core.',
    examples: [
      {
        id: 'cqrs-observability',
        title: 'See failing locks on the dashboard before support does',
        intro:
          'One Monday the lock command started failing for a few bikes, and the dashboard showed it before the first rider called: every command is counted by its class and its result, with no line of metrics code in the handler. Here one lock works, one fails in the handler, and one arrives without a bike. A stand-in for `@leyyo/app-infra` collects the counts (hidden); durations are left out.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/lock-bike.handler.ts
import { DeveloperError, Field } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test'; // hide

@CqrsCommand()
class LockBike extends CommandDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@CqrsCommandHandler(LockBike)
class LockBikeHandler implements CommandExecutor<LockBike> {
  execute(command: LockBike): void {
    if (command.bikeId === 'b-0') throw new DeveloperError('velo.fleet.no-such-bike'); // the bug of that Monday
  }
}

const infra = testTool.infra().plug(); // hide
const app = await testKit.app({ classes: [LockBikeHandler] }); // hide

// src/fleet/locks.controller.ts: three riders end their rides
await cqrsCommands.send(Object.assign(new LockBike(), { bikeId: 'b-17' }));
await cqrsCommands.send(Object.assign(new LockBike(), { bikeId: 'b-0' })).catch(() => undefined);
await cqrsCommands.send(Object.assign(new LockBike(), {})).catch(() => undefined);

// hide-start
const counted = infra.metrics.get('cqrs_commands_total')?.calls.map((call) => call.labels);
out('cqrs_commands_total on /infra/metrics', counted);
await app.stop();
// hide-end`,
      },
    ],
    nest: 'Nothing around the bus: an interceptor does not see `CommandBus.execute`, so logging, metrics and spans are a wrapper each team writes.',
  },
  {
    id: 'routes',
    level: 'scale',
    principles: ['solid-d', 'bounded-context'],
    label: 'One call wherever the handler is',
    summary:
      'A command or a query may be handled by another service. The service that sends it routes its class to a transport once, before the start: `cqrsCommands.route(Class, transport)`, `cqrsQueries.route(Class, transport)`, or a list of classes for the same transport (`cqrsCommands.route([LockBike, UnlockBike], fleet)`). A list is routed all or none: every class is checked first, a class given twice in it too, so one wrong class leaves the others unrouted and the start never runs with half a list. There is no way to route a whole contracts package at once, on purpose: what leaves a service stays named in its code. `cqrsCommands.send` and `cqrsQueries.ask` stay the one call: the message is validated here (an invalid one never leaves) and handed to the transport instead of a local handler, and the call is logged, counted and traced as a local one, with `transport` in its line. On the other side the transport’s receiver runs the local handler through `cqrsCommands.receive(Class, data, received?)` (`cqrsQueries.receive`): the fields are cast back into the class and validated again, and the transaction, the line, the metrics and the span apply as for a local call. A routed class needs no handler here, and one here as well fails the start (`leyyo.cqrs.routed-and-handled`): a class is handled in one place. A class routed twice is `leyyo.cqrs.duplicate-route`, a class without `@CqrsCommand()` / `@CqrsQuery()` `leyyo.cqrs.not-a-message`, and a query routed to a transport that brings no answer back (a queue) `leyyo.cqrs.transport-kind`. `commands.isRouted(Class)` tells a routed class. The classes are the handling service’s contract: they live in its `{name}-contracts` package, as its gRPC contracts do, and both sides import the same class with the same field rules. On the wire a class is named by its class name, so a name is used once per service. Moving a handler to another service changes one line at start, never the callers.',
    examples: [
      {
        id: 'cqrs-routes',
        title: 'Move the fleet into its own service without touching a caller',
        intro:
          'The fleet code grew big enough to become a service of its own. The rentals service kept every `cqrsCommands.send` and `cqrsQueries.ask` as it was; the only new lines route the fleet’s classes to a transport at start. Two transports ship with Leyyo, HTTP and a job queue (both below); here `fleet` is a stand-in that prints what it carries and answers for the fleet service (hidden).',
        kind: 'run',
        logs: false,
        code: `import { Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, cqrsQueries, CqrsQuery, QueryDto, type CommandExecutor, type CqrsCall, type CqrsTransport } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test'; // hide

// packages/fleet-contracts/src/bikes.ts: the handlers now live in the fleet service
@CqrsCommand()
class LockBike extends CommandDto<string> {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
@CqrsCommand()
class UnlockBike extends CommandDto<string> {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
@CqrsQuery()
class FindBike extends QueryDto<{ id: string; isLocked: boolean }> {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

// src/reports/report-bike.handler.ts: this one stays in the rentals service
@CqrsCommand()
class ReportBike extends CommandDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
@CqrsCommandHandler(ReportBike)
class ReportBikeHandler implements CommandExecutor<ReportBike> {
  execute(): void {}
}

// hide-start
const fleet: CqrsTransport = {
  tech: 'recorder',
  canCarryQueries: true,
  send: async (message: object, call: CqrsCall) => {
    out('carried', { call, message: { ...message } });
    return call.isQuery ? { id: 'b-17', isLocked: true } : 'locked';
  },
};
// hide-end
// src/main.ts: the one change of the move
cqrsCommands.route([LockBike, UnlockBike], fleet);
cqrsQueries.route(FindBike, fleet);
const app = await testKit.app({ classes: [ReportBikeHandler] }); // hide

// src/rentals/end-ride.service.ts: as it was before the move
const lock = await cqrsCommands.send(Object.assign(new LockBike(), { bikeId: 'b-17' }));
out('lock', lock);

const bike = await cqrsQueries.ask(Object.assign(new FindBike(), { bikeId: 'b-17' }));
out('bike', bike);
await app.stop(); // hide`,
      },
    ],
    nest: 'Two APIs: `CommandBus.execute` inside the process, `ClientProxy.send` / `emit` to another service. Moving a handler rewrites every caller, and the sending side validates nothing unless the team adds it.',
  },
  {
    id: 'over-http',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'Commands and queries over HTTP',
    summary:
      "`@leyyo/cqrs-http` carries commands and queries to another service and brings their answer back. The sending side routes a class with `cqrsHttp(client, path?)`: every call is validated, then posted with its fields as JSON to `POST {baseUrl}/leyyo/cqrs/commands/{Name}` (`/queries/{Name}`) through an `HttpClient` of `@leyyo/http`, named in `httpClients` (found at the first call, so it may be attached later) or given itself; `path` replaces `/leyyo/cqrs` (`CQRS_HTTP_PATH`) when a gateway serves it elsewhere. `send` and `ask` resolve with what the handler of the other side returned, read as JSON (dates are strings there). The client is one for a service of the same system, so it has a `tokenProvider` or says `audience: 'internal'`: it then sends the correlation id, the baggage and its token as for any request, and the errors of the other side come back as their classes (a client without either is taken for a third party’s, which gets no context and whose errors are only the class of their status). It never posts twice unless the client’s `retry` names `POST`. The handling side serves its classes with `cqrsHttpReceiver.serve({ commands, queries }, { authorize })`, called at import: it makes one controller (later calls add classes) that answers 200 with what the handler returned (no body for nothing). The endpoints change state, so they are never open: `authorize(call, ctx)` is required (`leyyo.cqrs.http.no-authorize` without it), runs before every call after the application’s middleware wrote the caller into the context, and sees a `CqrsHttpCall` (`kind`, `name`, `type`, `permission`); `false` answers 403 `ForbiddenError`, a thrown `UnauthorizedError` 401. A class given as `{ type, permission }` also needs that permission, asked of `permissionCheck` of `@leyyo/core` with no fallback, so without a security package it is 403. Only the classes given are served: another name is 404 `CqrsMessageNotFoundError` (`No command RetireBike is served here`), and a body the field rules refuse is 422 `ValidationError` before the handler runs. An error comes back as its class, revived by the client: `ConflictError`, a registered class of the contracts package, `ValidationError` (422) with the fields the other side refused. A timeout or a network failure is the client’s own error (the Remote client page).",
    examples: [
      {
        id: 'cqrs-over-http',
        title: 'Ask the fleet service over HTTP, its errors included',
        intro:
          'With the fleet in its own service, the rentals service locks bikes and looks them up over HTTP. When a bike is already rented, the fleet’s `ConflictError` comes back as a `ConflictError`, not as a status code to decode. One process plays both services here: the HTTP client goes to the process’s own in-memory server, and each contract class is made twice, as each service imports its own copy of `@velo/fleet-contracts` (hidden).',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, cqrsQueries, CqrsQuery, QueryDto, CqrsQueryHandler, type CommandExecutor, type QueryExecutor } from '@leyyo/cqrs';
import { cqrsHttp, cqrsHttpReceiver } from '@leyyo/cqrs-http';
import { HttpClient } from '@leyyo/http'; // hide
import { HttpServerHost } from '@leyyo/server'; // hide
import { testKit } from '@leyyo/test'; // hide

// packages/fleet-contracts/src/bikes.ts
const contracts = () => {
  @CqrsCommand()
  class LockBike extends CommandDto<string> {
    @Field('leyyo.core.PlainText')
    bikeId!: string;
  }
  @CqrsQuery()
  class FindBike extends QueryDto<{ id: string; model: string }> {
    @Field('leyyo.core.PlainText')
    bikeId!: string;
  }
  return { LockBike, FindBike };
};
const rentals = contracts(); // hide
const fleet = contracts(); // hide

// fleet-service/src/bikes.handlers.ts
@CqrsCommandHandler(fleet.LockBike)
class LockBikeHandler implements CommandExecutor<InstanceType<typeof fleet.LockBike>> {
  execute(command: InstanceType<typeof fleet.LockBike>): string {
    if (command.bikeId === 'b-30') throw new ConflictError('the bike is rented', { bikeId: command.bikeId });
    return \`lock-\${command.bikeId}\`;
  }
}
@CqrsQueryHandler(fleet.FindBike)
class FindBikeHandler implements QueryExecutor<InstanceType<typeof fleet.FindBike>> {
  execute(query: InstanceType<typeof fleet.FindBike>): { id: string; model: string } {
    return { id: query.bikeId, model: 'Trail Blazer' };
  }
}
// fleet-service/src/main.ts: the endpoints of those classes
const controller = cqrsHttpReceiver.serve(
  { commands: [fleet.LockBike], queries: [fleet.FindBike] },
  { authorize: () => true }, // trusts every caller for now; the next section checks them
);

// rentals-service/src/main.ts: the same classes, routed to the fleet's HTTP client
cqrsCommands.route(rentals.LockBike, cqrsHttp('fleet'));
cqrsQueries.route(rentals.FindBike, cqrsHttp('fleet'));
// hide-start
const app = await testKit.app({
  classes: [HttpServerHost, controller, LockBikeHandler, FindBikeHandler],
  remote: true,
  setup: () => { new HttpClient({ name: 'fleet', baseUrl: 'https://fleet.test', audience: 'internal' }).attach(); },
});
// hide-end

// rentals-service/src/rentals/start-ride.service.ts
const lock = await cqrsCommands.send(Object.assign(new rentals.LockBike(), { bikeId: 'b-17' }));
out('lock', lock);

const bike = await cqrsQueries.ask(Object.assign(new rentals.FindBike(), { bikeId: 'b-17' }));
out('bike', bike);

// b-30 is in someone else's rental
try {
  await cqrsCommands.send(Object.assign(new rentals.LockBike(), { bikeId: 'b-30' }));
} catch (e) {
  if (e instanceof ConflictError) {
    out('e.message', e.message); // the fleet's own error class, revived here
  }
}
await app.stop(); // hide`,
      },
    ],
    nest: 'One controller method per command, or `@MessagePattern` on a request/reply transport; the other side’s errors come back as plain objects unless a filter and a mapper are written on both sides, and nothing makes the endpoint check its caller.',
  },
  {
    id: 'http-protection',
    level: 'scale',
    principles: ['least-privilege', 'secure-by-default'],
    label: 'Who may call the HTTP endpoints',
    summary:
      "Three gates stand before a handler of `cqrsHttpReceiver`. The application’s own middleware runs first (`pipeline.use(...)`, e.g. `@Authenticate` of `@leyyo/security`) and writes the caller into the context. Then `authorize(call, ctx)` decides for the classes served with it: a service checks the caller there (`ctx.find(AUTH_SCHEME) === 'jwt'`, the calling service), and one that trusts every caller says so with `authorize: () => true`. Last, a class served as `{ type, permission }` needs that permission of `permissionCheck`; there is no fallback, so the class is closed until a security package answers. Each `serve` call keeps its own options for its classes. The routes follow the maintenance commands of the hub like the application’s own controllers (503 `RouteMaintenanceError`, with `Retry-After` when the end is known): every route, the path, or `controller: 'CqrsController'`, although the controller’s FQN is in Leyyo’s scope, whose probes and metrics maintenance never turns off. A served class must be `@CqrsCommand()` (in `cqrsCommands`) or `@CqrsQuery()` (in `cqrsQueries`), else `leyyo.cqrs.http.not-a-message`; two classes of one name are `leyyo.cqrs.http.duplicate-name`; a served class without its local handler fails the start (`leyyo.cqrs.http.no-handler`, checked by `cqrsHttpReceiver.checkHandlers()`, which the lifecycle runs after the handlers are found).",
    examples: [
      {
        id: 'cqrs-http-protection',
        title: 'Only the fleet managers retire a bike',
        intro:
          'Retiring a bike takes it off the map for good, so the fleet service serves `RetireBike` only to callers with `fleet.retire`. The security package was not wired in yet on the day this endpoint went live, and the endpoint stayed closed rather than open: no one answers for the permission, so it is a 403. The request comes straight to the endpoint here.',
        kind: 'run',
        logs: false,
        code: `// fleet-service/src/main.ts
import { Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { cqrsHttpReceiver } from '@leyyo/cqrs-http';
import { HttpServerHost } from '@leyyo/server'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
@CqrsCommand()
class RetireBike extends CommandDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
@CqrsCommandHandler(RetireBike)
class RetireBikeHandler implements CommandExecutor<RetireBike> {
  execute(): void {}
}
// hide-end

const controller = cqrsHttpReceiver.serve(
  { commands: [{ type: RetireBike, permission: 'fleet.retire' }] },
  { authorize: () => true }, // the caller is fine; the permission is asked on top
);
const app = await testKit.app({ classes: [HttpServerHost, controller, RetireBikeHandler] }); // hide

const reply = await app.inject({ method: 'POST', path: '/leyyo/cqrs/commands/RetireBike', body: { bikeId: 'b-17' } });
out('status', reply.status);
out('name', (reply.body as { name: string }).name);
await app.stop(); // hide`,
      },
      {
        id: 'cqrs-http-protection-permission',
        title: 'A fleet manager retires a worn-out bike',
        intro:
          'A week later the security package was in, and Ayşe from fleet management has `fleet.retire`. `permissionCheck.use` stands for that package here, granting the permission to this caller.',
        kind: 'run',
        logs: false,
        code: `// fleet-service/src/main.ts
import { Field, permissionCheck } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { cqrsHttpReceiver } from '@leyyo/cqrs-http';
import { HttpServerHost } from '@leyyo/server'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
@CqrsCommand()
class RetireBike extends CommandDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
@CqrsCommandHandler(RetireBike)
class RetireBikeHandler implements CommandExecutor<RetireBike> {
  execute(): void {}
}
// hide-end

const controller = cqrsHttpReceiver.serve(
  { commands: [{ type: RetireBike, permission: 'fleet.retire' }] },
  { authorize: () => true },
);
permissionCheck.use((action) => (action === 'fleet.retire' ? true : undefined)); // the security package's answer
const app = await testKit.app({ classes: [HttpServerHost, controller, RetireBikeHandler] }); // hide

const reply = await app.inject({ method: 'POST', path: '/leyyo/cqrs/commands/RetireBike', body: { bikeId: 'b-17' } });
out('status', reply.status);
await app.stop(); // hide`,
      },
    ],
    nest: 'Guards on each controller, if someone remembers them; a microservice message pattern has no guard unless one is added.',
  },
  {
    id: 'through-a-queue',
    level: 'scale',
    principles: ['retry-backoff', 'least-privilege'],
    label: 'Commands through a job queue',
    summary:
      "`@leyyo/cqrs-queue` carries commands that must survive a restart and may run later. The sending side routes with `cqrsQueue(target)`: every command sent is validated, then added as a job with its fields as JSON (bigints as digits, dates as ISO text) on the `main` connection of `@leyyo/queue`; `{ queue, connection, job }` names another connection and the options of every job (`CqrsJobOptions`: `priority`, `delayMs`, `retries`, `retryDelayMs`, `isBackoff`, `dataVersion`, `headers`), and the queue may be given by its `MessagingPolicy`. A malformed queue name fails where the route is written. `send` resolves with the id of the job once it is added; the handler runs later in the other service and what it returns goes nowhere, unless the route names a reply queue (`reply`, next section). Queries cannot go through a queue (`leyyo.cqrs.transport-kind`).\n\n**The handling side.** The handling side calls `cqrsQueueWorker(Class, target, { concurrency, authorize })` at import: it makes a `@Worker` class with one `@OnJob` for the queue, named `{Class}QueueWorker`, which `QueueHost` starts with the other workers (an application that lists its own `classes` lists it too). Every job runs the local handler through `cqrsCommands.receive`, in an `event` context with the correlation id of the call that sent it. Data that fails the field rules fails the job at once (`ValidationError`); an error of the handler is a failed try, tried again as the queue says. The job’s `dataVersion` reaches the handler as the second argument of `execute` (`CqrsReceived`), while the fields are still validated with the current class, so a breaking change rolls out while old jobs drain.\n\n**Authorizing a job.** A queue carries no caller: without `authorize` whoever can add jobs is trusted and the command runs as the system, so keep the writers of the queue to the services of its policy. `authorize(call, ctx)` sees a `CqrsQueueCall` (`type`, `name`, `queue`, `jobId`, `attempt`, `dataVersion`, `headers`, `data`); `false` fails the try with `ForbiddenError` (tried again as the queue says), and an error it throws fails the try with that error. So the sender can name itself, its route gives every job own headers: `cqrsQueue({ queue, job: { headers: { Caller: 'sales-service' } } })`, which `authorize` reads as `call.headers['Caller']`. The connection writes `content-type`, the correlation id and `data-version` itself; a route that names one of them (in any case) fails at its first send with `leyyo.queue.reserved-header`.\n\n**What does not travel.** Nothing else of the call travels: no token and no headers of the HTTP request that led to the command, since a token would sit in the queue’s store and could expire before the last retry. A header is a claim, not a proof: whoever can add jobs to the queue can write it too, so `authorize` sorts the jobs of the services that keep to the contract (a sender of another service, an old version), and the writers of the queue are still kept to its policy. Delivery is at least once, as on every queue: a handler is safe to run twice (the Job queues page).",
    examples: [
      {
        id: 'cqrs-through-a-queue',
        title: 'Book a bike into the workshop, even while the workshop restarts',
        intro:
          'When a customer at the shop counter reports bad brakes, the sales service books the bike into the workshop. The workshop service restarts now and then, and the booking must not be lost, so it travels as a job: it waits on the queue and runs when the workshop takes it, with the correlation id of the request that sent it. The sales service names itself on every job, and the workshop takes version 2 of the contract from it. One process plays both services on the memory queue (hidden).',
        source: 'cqrs-mono/docs/use-cases.md (cqrs-u6), workspaces/queue/test/queue.test.ts',
        kind: 'run',
        logs: false,
        code: `import { asl, Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor, type CqrsReceived } from '@leyyo/cqrs';
import { cqrsQueue, CqrsQueueHost, cqrsQueueWorker } from '@leyyo/cqrs-queue';
import { QueueHost, queues } from '@leyyo/queue'; // hide
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// packages/workshop-contracts/src/service-bike.ts
const contract = () => {
  @CqrsCommand()
  class ServiceBike extends CommandDto {
    @Field('leyyo.core.PlainText')
    bikeId!: string;

    @Field('leyyo.core.PlainText')
    reason!: string;
  }
  return ServiceBike;
};
const Sent = contract(); // hide
const Handled = contract(); // hide

// workshop-service/src/service-bike.handler.ts
@CqrsCommandHandler(Handled)
class ServiceBikeHandler implements CommandExecutor<InstanceType<typeof Handled>> {
  execute(command: InstanceType<typeof Handled>, received?: CqrsReceived): void {
    // the correlation id of the shop's request, for the logs of both services
    out('servicing', { bikeId: command.bikeId, correlationId: asl.correlationId, dataVersion: received?.dataVersion });
  }
}

// workshop-service/src/main.ts: take version 2 jobs from the sales service only
const worker = cqrsQueueWorker(Handled, 'workshop.service-bike', {
  authorize: (call) => call.headers['Caller'] === 'sales-service' && call.dataVersion >= 2,
});

// sales-service/src/main.ts: every job says who sent it
cqrsCommands.route(Sent, cqrsQueue({ queue: 'workshop.service-bike', job: { dataVersion: 2, retries: 0, headers: { Caller: 'sales-service' } } }));
// hide-start
const app = await testKit.app({
  classes: [QueueHost, CqrsQueueHost, worker, ServiceBikeHandler],
  setup: () => { QueueMemory.configure({}).attach(); },
});
await asl.run('http', async () => {
// hide-end

// sales-service/src/repairs.controller.ts: the counter books b-17 for its brakes
await cqrsCommands.send(Object.assign(new Sent(), { bikeId: 'b-17', reason: 'brakes' })); // answers once the job is added
}, { correlationId: 'c-7f3a91' }); // hide
await (queues.get() as QueueMemory).drain(); // hide
await app.stop(); // hide`,
      },
      {
        id: 'cqrs-through-a-queue-authorize',
        title: 'Turn away jobs from a sender that never upgraded',
        intro:
          'An old pricing script, forgotten on a cron somewhere, still adds workshop jobs by hand: version 1 of the contract, and no name. The workshop’s `authorize` refuses it, and the try fails instead of booking a bike nobody asked about. One process plays the script and the workshop on the memory queue (hidden).',
        kind: 'run',
        logs: false,
        code: `// workshop-service/src/main.ts
import { Field } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, type CommandExecutor } from '@leyyo/cqrs';
import { CqrsQueueHost, cqrsQueueWorker } from '@leyyo/cqrs-queue';
import { QueueHost, queues } from '@leyyo/queue';
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
@CqrsCommand()
class ServiceBike extends CommandDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.PlainText')
  reason!: string;
}
@CqrsCommandHandler(ServiceBike)
class ServiceBikeHandler implements CommandExecutor<ServiceBike> {
  execute(): void {}
}
// hide-end
const worker = cqrsQueueWorker(ServiceBike, 'workshop.service-bike', {
  authorize: (call) => call.headers['Caller'] === 'sales-service' && call.dataVersion >= 2,
});
// hide-start
const app = await testKit.app({
  classes: [QueueHost, CqrsQueueHost, worker, ServiceBikeHandler],
  setup: () => { QueueMemory.configure({}).attach(); },
});
// hide-end
const queue = queues.get();

// scripts/old-pricing.ts: a job added by hand, version 1, no Caller header
const jobId = await queue.add('workshop.service-bike', { data: { bikeId: 'b-30', reason: 'flat tyre' }, dataVersion: 1, retries: 0 });
await (queue as QueueMemory).drain(); // hide

// What the workshop's queue shows for it
const job = await queue.findJob('workshop.service-bike', jobId);
out('job.state', job?.state); // refused by authorize: a failed try, ForbiddenError
await app.stop(); // hide`,
      },
    ],
    nest: 'A `@nestjs/bullmq` producer on one side and a `@Processor` on the other that calls the handler by hand; validation, the transaction and the logging of the bus are skipped, and nothing asks who added the job.',
  },
  {
    id: 'queue-replies',
    level: 'scale',
    principles: ['retry-backoff', 'fail-fast'],
    label: 'The result of a queued command: a reply queue',
    summary:
      "A command through a queue resolves with the id of its job, but the sender sometimes needs what the handler returned (the id of a payment) and must not wait for it in memory: the pod that sent it may stop before the answer comes.\n\n**The reply queue.** A route with `reply` names a queue for the answers: `cqrsQueue({ queue: 'payments.charge-card', reply: 'payments.replies' })` adds the header `Reply-To` to every job, and the worker of the other service, `cqrsQueueWorker` as before, answers there once per job with a `CqrsQueueReply`: `jobId` (the id that `cqrsCommands.send` answered, so the sender matches the reply to what it sent), `command` (the class name) and either `result` (what the handler returned, as JSON; `null` for nothing) or `error` (`name`, the FQN of the error class; `message`; `params`, without the error’s own `$` fields such as its HTTP status `$status`, which stay inside the service).\n\n**Refusals and failures.** Only a refusal is answered as an error: a `DeveloperError` or a 4xx error other than 408 and 429 (`ConflictError`, `ForbiddenError`, `ValidationError` of data that breaks the field rules). A refusal ends the job without another try, since trying again would refuse again (its job is `completed`, its answer the error). A runtime failure (a 5xx error, 408, 429, an error that is not of Leyyo) fails the try as usual and is answered only when a later try succeeds or refuses; a job that fails for good sends no reply, so the sender waits with a timeout.\n\n**Taking the replies.** The sending service takes the replies with `cqrsQueueReplies(queue, handle, { connection?, concurrency? })`, called at import like `cqrsQueueWorker`: it makes a `@Worker` class named after the queue (`PaymentsRepliesReplyWorker`) that hands every reply to `handle` (`CqrsQueueReplyHandler`) on whichever pod takes it; nothing waits in memory, so a reply survives the pod that sent the command, and an error of `handle` fails the try, tried again as the queue says.\n\n**Replies that come early.** Sooner or later a reply comes back before `cqrsCommands.send` has even resolved: the worker was faster than the job id on its way back to the sender, and a `handle` that looks the job id up among the ids recorded after `await send` finds nothing and drops a good answer. A saga step with `awaitReply` keeps such early replies until its run gets there; a `handle` of your own keeps an unmatched reply for a short time (the example below keeps every reply by its job id), or throws for it, so the queue gives it again after its retry delay. The worker answers on its own connection, so both services share the queue system.\n\n**Types, sagas and tested queues.** The types do not tell a queued answer from a handler’s: `ChargeCard extends CommandDto<string>` keeps the handler’s result (the payment id), and `cqrsCommands.send` is typed with it on every route, while through a queue it resolves with the job id, a string as well; the route decides, so write it next to the route. A `@leyyo/flow-saga` step waits for the reply with `awaitReply` (`cqrsQueueReplies('payments.replies', (reply) => sagas.reply(reply))`), and a refusal undoes the steps before it. The same round trip ran on the memory queue, on BullMQ (Redis) and on SQS (ElasticMQ).",
    examples: [
      {
        id: 'cqrs-queue-replies',
        title: 'Know how each charge ended, even after the pod that sent it is gone',
        intro:
          'Rentals are charged through the payments queue, and the rentals service needs the answer: the payment id, or why the card was refused. Pods come and go during a deploy, so nothing waits in memory; the answers come back on a reply queue, and whichever pod takes one matches it to its charge by the job id. Three charges of one evening: one the bank takes, one it declines (a `ConflictError`, a refusal, answered at once), and one that meets a busy bank (a `ServiceUnavailableError`, a runtime failure) and passes on the second try. One process plays both services on the memory queue, as above (hidden).',
        source:
          'cqrs-mono/docs/use-cases.md (cqrs-u11), workspaces/queue/test/queue.test.ts (cqrs-t59, cqrs-t60)',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, Field, ServiceUnavailableError } from '@leyyo/core';
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, type CommandExecutor } from '@leyyo/cqrs';
import { cqrsQueue, CqrsQueueHost, cqrsQueueReplies, cqrsQueueWorker } from '@leyyo/cqrs-queue';
import { QueueHost, queues } from '@leyyo/queue'; // hide
import { QueueMemory } from '@leyyo/queue/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// packages/payments-contracts/src/charge-card.ts: the handler returns the id of the payment
const contract = () => {
  @CqrsCommand()
  class ChargeCard extends CommandDto<string> {
    @Field('leyyo.core.PlainText')
    rentalId!: string;

    @Field('leyyo.core.Integer')
    amountCents!: number;
  }
  return ChargeCard;
};
const Sent = contract(); // hide
const Handled = contract(); // hide

// payments-service/src/charge-card.handler.ts
const isBankBusy = new Set(['r-12']); // the bank is busy once for r-12
@CqrsCommandHandler(Handled)
class ChargeCardHandler implements CommandExecutor<InstanceType<typeof Handled>> {
  execute(command: InstanceType<typeof Handled>): string {
    if (command.amountCents > 10_000) throw new ConflictError('the card was declined', { rentalId: command.rentalId });
    if (isBankBusy.delete(command.rentalId)) throw new ServiceUnavailableError('the bank is busy');
    return \`pay-\${command.rentalId}\`;
  }
}
// payments-service/src/main.ts
const worker = cqrsQueueWorker(Handled, 'payments.charge-card');

// rentals-service/src/main.ts: the route names the reply queue, and a worker of its own takes the replies
cqrsCommands.route(Sent, cqrsQueue({ queue: 'payments.charge-card', reply: 'payments.replies', job: { retries: 2, retryDelayMs: 1 } }));

const answers = new Map<string, unknown>(); // by job id
const replyWorker = cqrsQueueReplies('payments.replies', (reply) => {
  const { jobId, command, ...answer } = reply;
  // every reply is kept by its job id: one may come before send() has resolved
  answers.set(jobId, answer); // a saga goes on here: sagas.reply(reply)
});

// hide-start
const app = await testKit.app({
  classes: [QueueHost, CqrsQueueHost, worker, replyWorker, ChargeCardHandler],
  setup: () => { QueueMemory.configure({}).attach(); },
});
// hide-end

// rentals-service/src/billing/evening-charges.ts
const jobOfRental: Record<string, string> = {};
for (const [rentalId, amountCents] of [['r-10', 4_500], ['r-11', 25_000], ['r-12', 3_000]] as const) {
  jobOfRental[rentalId] = await cqrsCommands.send(Object.assign(new Sent(), { rentalId, amountCents }));
}
for (let i = 0; i < 400 && answers.size < 3; i++) await new Promise((resolve) => setTimeout(resolve, 5)); // hide

// Later, as the replies come in
out('r-10', answers.get(jobOfRental['r-10']!)); // paid
out('r-11', answers.get(jobOfRental['r-11']!)); // declined: no retry, the answer is the error
out('r-12', answers.get(jobOfRental['r-12']!)); // paid on the second try
await app.stop(); // hide`,
      },
      {
        id: 'cqrs-queue-replies-servers',
        title: 'Take the same route to production on BullMQ or SQS',
        intro:
          'Moving from the memory queue to the real one changed only the connection; the route, the worker and the reply worker stayed as above. Both services attach a connection to the same queue system, and the names of the queues are the contract between them.',
        kind: 'code',
        code: `// src/main.ts
import { QUEUE_BULLMQ_CONFIG, QueueBullmq } from '@leyyo/queue-bullmq';
import { QUEUE_AWS_CONFIG, QueueAws } from '@leyyo/queue-aws';

// BullMQ: QUEUE_BULLMQ_URL, a Redis that keeps its data (AOF), not the cache.
QueueBullmq.create().configure(QUEUE_BULLMQ_CONFIG).attach();
// or SQS: QUEUE_AWS_REGION (and QUEUE_AWS_ENDPOINT for ElasticMQ on a developer machine).
QueueAws.create().configure(QUEUE_AWS_CONFIG).attach();

cqrsCommands.route(ChargeCard, cqrsQueue({ queue: 'payments.charge-card', reply: 'payments.replies' }));
cqrsQueueReplies('payments.replies', (reply) => sagas.reply(reply));`,
        result:
          "The tests of cqrs-mono (cqrs-t64, cqrs-t65) run this round trip on BullMQ (`ly-redis`) and SQS (`ly-elasticmq`): one command sent, `{ jobId, command: 'PackOrder', result: 'box-o-b1' }` back on the reply queue, the `jobId` the one `cqrsCommands.send` answered.",
      },
    ],
    nest: '`ClientProxy.send` with a `@MessagePattern` gives request and reply, but the caller waits in memory: a reply that comes after its pod stopped is lost, and a refusal and a runtime failure come back alike.',
  },
  {
    id: 'start-and-stop',
    level: 'scale',
    label: 'While the service starts and stops',
    summary:
      'The lifecycle mounts the handlers after the bootstrap hooks and forgets them after the drain, but a queue’s workers start at bootstrap (unless held back with `QUEUE_LISTENERS=off`) and stop at shutdown, outside that order. Two rules keep jobs from failing with `leyyo.cqrs.unknown-message` then. A message received through `cqrsCommands.receive` while the application starts waits until the handlers are mounted (and fails as usual if the start fails). And a host may hold the handlers past the drain: `cqrsLifecycle.hold()` keeps them mounted until the matching `cqrsLifecycle.release()`; the last release forgets them when the lifecycle has let them go already. `CqrsQueueHost` of `@leyyo/cqrs-queue` does it for the queues (hold before `QueueHost` starts the workers, release after it stopped them); it joins the application when the package is imported, so there is nothing to write unless the application lists its own `classes`, where it belongs next to `QueueHost`.',
    examples: [
      {
        id: 'cqrs-start-and-stop',
        title: 'Let a late job finish while the service shuts down',
        intro:
          'Velo wrote a host for its own message consumer, and its consumers stop after the lifecycle has drained. During a deploy a last “park bike” message arrived in that gap and failed with `leyyo.cqrs.unknown-message`. Now the host holds the handlers until its consumers have stopped. `testTool.lifecycle` of `@leyyo/core/testing` starts and stops the lifecycle as the host sees it (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/stations/park-bike.handler.ts
import { Field } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { CqrsCommand, CommandDto, CqrsCommandHandler, cqrsCommands, cqrsLifecycle, type CommandExecutor } from '@leyyo/cqrs';

@CqrsCommand()
class ParkBike extends CommandDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
@CqrsCommandHandler(ParkBike)
class ParkBikeHandler implements CommandExecutor<ParkBike> {
  execute(command: ParkBike): void {
    out('parked', command.bikeId);
  }
}

const lifecycle = testTool.lifecycle([ParkBikeHandler]); // hide
await lifecycle.start(); // hide

// src/stations/station-consumer.host.ts: before its consumers start
cqrsLifecycle.hold();
await lifecycle.stop(); // hide

// the deploy: the lifecycle has drained, a consumer is still finishing
await cqrsCommands.receive(ParkBike, { bikeId: 'b-17' });

// the consumers have stopped: let the handlers go
cqrsLifecycle.release();`,
      },
    ],
    nest: 'The order of `onModuleInit` and `onModuleDestroy` across modules decides it; teams find out under load.',
  },
  {
    id: 'own-transport',
    level: 'extend',
    principles: ['solid-o'],
    label: 'A transport of your own',
    summary:
      'A transport is any `CqrsTransport`: `tech` (what its log line names), `canCarryQueries` (only one that brings an answer back) and `send(message, call)`, which gets the message already validated and a `CqrsCall` (`name`, the class name, the same in both services; `isQuery`) and resolves with what comes back. Its own errors, and the ones that came back, are thrown as they are. The receiving side never runs a handler itself: it calls `cqrsCommands.receive(Class, data, { dataVersion })` or `cqrsQueries.receive(Class, data)` with the fields as they travelled, so the casting, the field rules, the transaction, the line, the metrics and the span are those of a local call; it finds the class by the name it received, from the classes it serves (never from a name the caller chose freely). Write the data as plain JSON (`serialize` of `@leyyo/core`, as the queue transport does) and name the class by `call.name`. A gRPC transport, a broker with replies or a function call of a cloud provider all fit this shape.',
    examples: [
      {
        id: 'cqrs-own-transport',
        title: 'Carry commands over a channel of your own',
        intro:
          'Velo’s billing team already had a message channel between its services and wanted commands to ride on it. A transport is one class with `send`; the receiving side finds the class by its name among the ones it serves, and hands it to `cqrsCommands.receive`, so the field rules, the line and the metrics stay the same. A function call stands for the network here, and each side has its own copy of the class (hidden).',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, Field, serialize } from '@leyyo/core';
import { CqrsCommandHandler, cqrsCommands, CqrsCommand, CommandDto, type CommandExecutor, type CqrsCall, type CqrsTransport } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test'; // hide

// packages/billing-contracts/src/charge-rider.ts
const contract = () => {
  @CqrsCommand()
  class ChargeRider extends CommandDto<string> {
    @Field('leyyo.core.PlainText')
    riderId!: string;

    @Field('leyyo.core.Integer')
    amountCents!: number;
  }
  return ChargeRider;
};
const Sent = contract(); // hide
const Handled = contract(); // hide

// billing-service/src/channel.receiver.ts: only the classes it serves, by name
const served = new Map<string, Function>([['ChargeRider', Handled]]);
const receive = async (json: string) => {
  const { name, data } = JSON.parse(json) as { name: string; data: unknown };
  const type = served.get(name);
  if (type === undefined) throw new DeveloperError('velo.channel.not-served', \`\${name} is not served\`);
  return cqrsCommands.receive(type as never, data);
};

// rentals-service/src/channel.transport.ts
class ChannelTransport implements CqrsTransport {
  readonly tech = 'channel';
  readonly canCarryQueries = false;

  async send(message: object, call: CqrsCall): Promise<unknown> {
    const json = JSON.stringify({ name: call.name, data: serialize(message) });
    out('on the wire', json);
    return receive(json); // the channel: a function call here
  }
}

// billing-service/src/charge-rider.handler.ts
@CqrsCommandHandler(Handled)
class ChargeRiderHandler implements CommandExecutor<InstanceType<typeof Handled>> {
  execute(command: InstanceType<typeof Handled>): string {
    return \`charged \${command.amountCents} to \${command.riderId}\`;
  }
}

// rentals-service/src/main.ts
cqrsCommands.route(Sent, new ChannelTransport());
const app = await testKit.app({ classes: [ChargeRiderHandler] }); // hide

// rentals-service/src/rentals/end-ride.service.ts
const answer = await cqrsCommands.send(Object.assign(new Sent(), { riderId: 'u-42', amountCents: 800 }));
out('answer', answer);
await app.stop(); // hide`,
      },
    ],
    nest: 'A custom transport strategy and `ClientProxy` of `@nestjs/microservices`, a different API from the in-process `CommandBus`.',
  },
  {
    id: 'testing',
    level: 'extend',
    label: 'Testing handlers and routes',
    summary:
      'A handler is a class: a unit test creates it with its dependencies and calls `execute`. A test of the bus starts the handlers with `testKit.app({ classes })` of `@leyyo/test` (or `testTool.lifecycle(classes)` of `@leyyo/core/testing`) and stops them after; `cqrsCommands.$testReset()` and `cqrsQueries.$testReset()` forget the handlers, the routes, the transaction and the classes loaded so far, so the start check of the next test does not ask for their handlers, and `cqrsLifecycle.$testReset()`, `cqrsHttpReceiver.$testReset()` the holds and the served classes. To test both sides of a transport in one process, make each contract class twice (one routed, one handled): one class cannot be both. Over HTTP, `remote: true` of `testKit.app` (or `MemoryHttpProvider` with `MemoryHttpClientProvider` of `@leyyo/http/testing`) needs no network; through a queue, `QueueMemory` of `@leyyo/queue/testing`, and the class `cqrsQueueWorker` returns goes to `workers.mount({ workers })`.',
    examples: [
      {
        id: 'cqrs-testing',
        title: 'Test the rental handler without a database or a server',
        intro:
          'The rentals team’s test of `StartRental`: each test starts its own application with the classes it needs and stops it, and the reset after each test keeps one test’s handlers out of the next.',
        kind: 'code',
        result:
          'The test passes without a database, a server or a queue; `$testReset` keeps the start check of the next test from asking for handlers of classes this file loaded.',
        code: `// test/start-rental.test.ts
import { afterEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { cqrsCommands, cqrsQueries } from '@leyyo/cqrs';
import { testKit } from '@leyyo/test';
import { RentalStore, StartRental, StartRentalHandler } from '../src/rentals';

afterEach(() => {
  cqrsCommands.$testReset();
  cqrsQueries.$testReset();
});

describe('StartRental', () => {
  test('[rentals-t12] the handler stores the rental and answers its id', async () => {
    const app = await testKit.app({ classes: [RentalStore, StartRentalHandler] });
    try {
      const id = await cqrsCommands.send(Object.assign(new StartRental(), { bikeId: 'b-17', riderId: 'u-42' }));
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

/** The members of `cqrsCommands` and `cqrsQueries`. */
export const CQRS_MEMBERS = [
  {
    member: 'cqrsCommands.send(command)',
    what: 'validates, runs the one handler (or the route) and resolves with its result; `R` of `CommandDto<R>`',
  },
  {
    member: 'cqrsQueries.ask(query)',
    what: 'validates, runs the one handler (or the route) and resolves with its answer; `R` of `QueryDto<R>`',
  },
  {
    member: 'cqrsCommands.configure({ transaction })',
    what: 'how a transaction runs, for handlers with `{ transaction: true }`; call before the start',
  },
  {
    member: 'cqrsCommands.route(Class | Class[], transport), cqrsQueries.route',
    what: 'sends the class, or each class of a list, through a transport instead of a local handler; a list all or none (every class checked first); call before the start',
  },
  {
    member: 'cqrsCommands.receive(Class, data, received?), cqrsQueries.receive',
    what: 'runs a message that came through a transport with the local handler, cast and validated; waits while the application starts',
  },
  { member: 'commands.has(Class), queries.has', what: 'whether the class has a handler now' },
  { member: 'commands.isRouted(Class), queries.isRouted', what: 'whether the class is routed' },
  {
    member: 'cqrsCommands.$testReset(), cqrsQueries.$testReset()',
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
    when: 'a `@CqrsCommand` / `@CqrsQuery` class with neither a handler nor a route, at start',
  },
  { key: 'leyyo.cqrs.duplicate-handler', when: 'two handlers of one class, at start' },
  {
    key: 'leyyo.cqrs.not-a-message',
    when: 'a handler, or a route, of a class without `@CqrsCommand()` / `@CqrsQuery()`',
  },
  { key: 'leyyo.cqrs.no-execute', when: 'a handler class without `execute`, at start' },
  {
    key: 'leyyo.cqrs.no-transaction',
    when: '`{ transaction: true }` without `cqrsCommands.configure({ transaction })`, at start',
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
    when: 'a served class without `@CqrsCommand()` (in `cqrsCommands`) or `@CqrsQuery()` (in `cqrsQueries`)',
  },
  { key: 'leyyo.cqrs.http.duplicate-name', when: 'two served classes of one name' },
  { key: 'leyyo.cqrs.http.no-handler', when: 'a served class without its local handler, at start' },
  {
    key: 'leyyo.cqrs.http.no-request',
    when: 'the endpoint run outside an HTTP request (call `cqrsCommands.receive` instead)',
  },
  {
    key: 'leyyo.cqrs.queue.circular-message',
    when: 'a command sent to a queue that contains itself',
  },
] as const;
