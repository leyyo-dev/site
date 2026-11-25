/**
 * The state machines page (`/state-machines/`): `@leyyo/flow-fsm` of leyyo/flow-mono. A stateless
 * machine over the status of a document; its states and moves, guards and the payload, the two
 * errors of a move that cannot happen; the copy it works on and the record the caller saves with
 * its revision, the hooks and the events after a move, the check at creation, testing; a machine
 * that extends another, a machine kept as JSON, and how it relates to the sagas and the planned
 * flow engine. The examples run in memory (the record example on the memory entity store of
 * `@leyyo/entity`); each example's code is run as it is shown by
 * `node commands/examples.cjs state-machines`, and its outputs go into
 * `state-machines.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The states of a rental e-bike and the document a machine moves, shared by the examples. */
const bikeOf = (ns = 'velo.fleet'): string => `const FQN = defineNamespace('${ns}');

// leyyo-define:literal
const ITEMS = ['available', 'rented', 'in-repair', 'retired'] as const;
type BikeState = (typeof ITEMS)[number];
const BikeStateItems: readonly [BikeState, ...BikeState[]] = ITEMS;

interface RentalBike {
  id: string;
  batteryPercent: number;
  rentals: string[];
}`;

/** The machine most examples use: a guard, two actions and the moves of a rental bike. */
const machineOf = (): string => `const bikeMachine = stateMachines.define<BikeState, RentalBike>()({
  name: FQN.of('BikeState'),
  states: BikeStateItems,
  initial: 'available',
  guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 },
  actions: {
    addRental: ({ doc, payload }) => void doc.rentals.push((payload as { customer: string }).customer),
    charge: ({ doc }) => void (doc.batteryPercent = 100),
  },
  transitions: {
    available: { rented: { guard: 'isCharged', action: 'addRental' }, 'in-repair': true, retired: true },
    rented: { available: true },
    'in-repair': { available: { action: 'charge' } },
  },
});`;

export const STATE_MACHINES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'machine',
    level: 'beginner',
    principles: ['single-source'],
    label: 'A machine over a status',
    summary:
      'A document with a status (a bike that is available, rented, in repair or retired) may only move between some of its states, and only under some conditions. Written as `if`s in every service that changes it, one forgotten check rents out a retired bike. `stateMachines.define<State, Doc>()({ ... })` of `@leyyo/flow-fsm` puts the rules of one status in one place: the states (the `{Domain}Items` of a literal), the state of a new document (`initial`), and the moves. A machine is stateless: it keeps no document and no current state. `machine.transition({ from, to, doc, payload })` checks the move, runs its functions on a copy of the document and answers `{ from, to, doc }`; the caller saves `to` and `doc`, and the document it passed in is left as it was. So one machine, defined once at module level, serves every request and every pod.',
    examples: [
      {
        id: 'fsm-first',
        title: 'Renting a bike',
        intro:
          'The move `available -> rented` adds the rental to a copy; the bike that was read stays as it was, so nothing is half changed until the caller saves the answer.',
        kind: 'run',
        code: `import { defineNamespace } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

${machineOf()}

const bike: RentalBike = { id: 'b-17', batteryPercent: 80, rentals: [] };
const result = await bikeMachine.transition({ from: 'available', to: 'rented', doc: bike, payload: { customer: 'Aiko Tanaka' } });
out('the answer', result);
out('the bike that was read', bike);
out('the machine', { name: bikeMachine.name, initial: bikeMachine.initial, states: bikeMachine.states });`,
      },
    ],
    nest: 'Nothing built in: a status enum and `if`s in each service, or XState (a front-end-first library with events, actors and an interpreter that holds the state) or a small npm package.',
  },
  {
    id: 'moves',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'States and moves',
    summary:
      'The moves are a matrix: `transitions[from][to]` is `true` for a plain move or a rule naming the functions of the move (`{ guard, before, action, after }`). There are no events (names for moves): a move is its two states, the way a status field is written. A state without an entry is final (`retired` here: nothing leaves it), and a state never moves to itself. `listTargets(from)` answers the states a document may go to from `from` without asking the guards, `[]` for a final state and for a state the machine does not know, so a front end can show only the buttons that make sense. The types allow only the machine’s states in the matrix and in `initial` (`NoInfer`), so a typo is a compile error before it is a runtime one.',
    examples: [
      {
        id: 'fsm-targets',
        title: 'Where each state may go',
        intro: 'A plain move, a move with a rule, and a final state.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

${machineOf()}

out(
  'listTargets',
  Object.fromEntries(bikeMachine.states.map((s) => [s, bikeMachine.listTargets(s)])),
);
out('a state the machine does not know', bikeMachine.listTargets('stolen' as BikeState));`,
      },
    ],
    nest: 'An enum and a map of allowed targets written by hand (`const allowed: Record<Status, Status[]>`), checked in each service that remembers to.',
  },
  {
    id: 'guards',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'Guards and the payload',
    summary:
      "A guard decides whether a move may happen for this document: `guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 }`, named by a move as `{ guard: 'isCharged' }`. It gets the move’s context, `TransitionContext`: the machine’s name, `from`, `to`, the document (read-only in its types, `DeepReadonly`) and the `payload` of the call, which is `unknown` and narrowed by the function (who asks, a reason, an amount). A guard may be async and must answer exactly `true`; anything else refuses the move. `listAllowed(from, doc, payload)` answers the targets whose guards allow them, `isAllowed({ from, to, doc, payload })` answers one move without making it; both run the guards, never the actions or hooks.",
    examples: [
      {
        id: 'fsm-guards',
        title: 'A bike with 5 % charge',
        intro:
          'The guard takes `rented` out of what is allowed; the moves without a guard stay. The payload carries who asks.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

const bikeMachine = stateMachines.define<BikeState, RentalBike>()({
  name: FQN.of('BikeState'),
  states: BikeStateItems,
  initial: 'available',
  guards: {
    isCharged: ({ doc }) => doc.batteryPercent >= 20,
    isMechanic: ({ payload }) => (payload as { role?: string } | undefined)?.role === 'mechanic',
  },
  transitions: {
    available: { rented: { guard: 'isCharged' }, 'in-repair': true, retired: { guard: 'isMechanic' } },
    rented: { available: true },
    'in-repair': { available: true },
  },
});

const low: RentalBike = { id: 'b-17', batteryPercent: 5, rentals: [] };
out('targets, guards not asked', bikeMachine.listTargets('available'));
out('allowed for a customer', await bikeMachine.listAllowed('available', low, { role: 'customer' }));
out('allowed for a mechanic', await bikeMachine.listAllowed('available', low, { role: 'mechanic' }));
out('may it be rented?', await bikeMachine.isAllowed({ from: 'available', to: 'rented', doc: low }));`,
      },
    ],
    nest: 'An `if` before the update, or a NestJS guard on the route, which sees the request but not the rules of the status; XState has guards, run by its interpreter on its own state.',
  },
  {
    id: 'refused',
    level: 'beginner',
    principles: ['fail-fast'],
    label: 'A move that cannot happen',
    summary:
      'Two errors tell the two reasons apart, both `ConflictError`s, so a caller gets `409` on every transport. `TransitionNotAllowedError` (`leyyo.flow.fsm.TransitionNotAllowedError`): the machine has no such move, the target is not one of its states, or the document is in a state the machine does not know (a value read from a store that an older version wrote); its params are `machine`, `from` and `to`. `TransitionRefusedError` (`leyyo.flow.fsm.TransitionRefusedError`): the move exists but its guard said no for this document and payload; its params add the `guard`. Neither runs a hook or an action, so nothing changed. Ask `isAllowed` first when a refusal is an expected answer, not an error.',
    examples: [
      {
        id: 'fsm-refused',
        title: 'A retired bike, and a flat battery',
        intro:
          'What `toErrorResult` of `@leyyo/core` makes of each, the answer every transport sends.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, toErrorResult } from '@leyyo/core';
import { stateMachines, TransitionNotAllowedError, TransitionRefusedError } from '@leyyo/flow-fsm';

${bikeOf()}

${machineOf()}

const answerOf = (e: unknown) => {
  const result = toErrorResult(e);
  if (result.ok) return result;
  const { time: _time, ...body } = result.body;
  return { status: result.status, body };
};

const retired = await bikeMachine
  .transition({ from: 'retired', to: 'available', doc: { id: 'b-3', batteryPercent: 90, rentals: [] } })
  .catch((e: unknown) => e);
out('no such move', { isNotAllowed: retired instanceof TransitionNotAllowedError, ...answerOf(retired) });

const flat = await bikeMachine
  .transition({ from: 'available', to: 'rented', doc: { id: 'b-17', batteryPercent: 5, rentals: [] }, payload: { customer: 'Aiko Tanaka' } })
  .catch((e: unknown) => e);
out('the guard said no', { isRefused: flat instanceof TransitionRefusedError, ...answerOf(flat) });`,
      },
    ],
    nest: 'A `ConflictException` or `BadRequestException` thrown by hand, with a message per service; nothing tells a missing move from a refused one.',
  },
  {
    id: 'record',
    level: 'expert',
    principles: ['single-source'],
    label: 'The record it works on',
    summary:
      'Guards and `before` hooks read the document of the call; the action and the `after` hooks work on a copy, made once per move with `structuredClone` (or the spec’s `clone`). When any of them throws, the error reaches the caller and the document it read is untouched: there is never a half-changed record to save. `structuredClone` keeps plain data only: a class instance comes back as a plain object and a function in the document throws, so a machine over class instances gives `clone`. The machine holds no lock: with several pods, two requests can both read a bike as `available` and both be allowed to rent it. The store decides who wins: save the answer with the revision that was read (`repo.update(id, changes, { revision })` of `@leyyo/entity`), and the second write fails with `RevisionConflictError`, so the caller reads the record again and asks the machine again.',
    examples: [
      {
        id: 'fsm-copy',
        title: 'An action that fails halfway',
        intro: 'The action changed the copy before it threw; the bike that was read is as it was.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

const repairs = stateMachines.define<BikeState, RentalBike>()({
  name: FQN.of('BikeRepair'),
  states: BikeStateItems,
  initial: 'available',
  actions: {
    drain: ({ doc }) => {
      doc.batteryPercent = 0;
      throw new TypeError('the charger is offline');
    },
  },
  transitions: { available: { 'in-repair': { action: 'drain' } } },
});

const bike: RentalBike = { id: 'b-17', batteryPercent: 80, rentals: [] };
const error = await repairs.transition({ from: 'available', to: 'in-repair', doc: bike }).catch((e: Error) => e.message);
out('the error', error);
out('the bike that was read', bike);`,
      },
      {
        id: 'fsm-revision',
        title: 'Two pods rent the same bike',
        intro:
          'Both read revision 1 and both are allowed; the store takes the first write and refuses the second.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo, type EntityDocument } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.fleet');

// leyyo-define:literal
const ITEMS = ['available', 'rented', 'in-repair', 'retired'] as const;
type BikeState = (typeof ITEMS)[number];
const BikeStateItems: readonly [BikeState, ...BikeState[]] = ITEMS;
defineLiteral([...BikeStateItems], FQN.of('BikeState'));

@Entity(FQN)
class Bike {
  @Field('string') id!: string;
  @Field(FQN.of('BikeState')) state!: BikeState;
  @Field('leyyo.core.Integer') batteryPercent!: number;
}
class BikeRepo extends Repo<Bike & EntityDocument> {
  constructor() {
    super(Bike, { collection: 'bikes' });
  }
}

const bikeMachine = stateMachines.define<BikeState, Bike>()({
  name: FQN.of('BikeState'),
  states: BikeStateItems,
  initial: 'available',
  guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 },
  transitions: { available: { rented: { guard: 'isCharged' }, retired: true }, rented: { available: true } },
});

const app = await testKit.app({ setup: () => void MemoryEntityStore.create().attach() });
const bikes = new BikeRepo();
const { id } = await bikes.insert({ state: bikeMachine.initial, batteryPercent: 80 });

/** One request: read the bike, ask the machine, save the answer on the revision that was read. */
const rent = async (read: Bike & { _revision?: number }) => {
  const { to } = await bikeMachine.transition({ from: read.state, to: 'rented', doc: read });
  await bikes.update(id, { state: to }, { revision: read._revision });
  return 'rented';
};
const podA = await bikes.get(id);
const podB = await bikes.get(id);
out('pod A', await rent(podA).catch((e: Error) => e.name));
out('pod B', await rent(podB).catch((e: Error) => e.name));
const saved = (await bikes.get(id)) as Bike & { _revision?: number };
out('the bike', { state: saved.state, revision: saved._revision });
await app.stop();`,
      },
    ],
    nest: 'A TypeORM `@VersionColumn()` with a hand-written check, or a pessimistic lock; the status rules and the concurrency are written together in each service.',
  },
  {
    id: 'hooks',
    level: 'expert',
    principles: ['solid-o'],
    label: 'Hooks, actions and events after a move',
    summary:
      'A move runs, in this order: its guard, the machine’s default `before` hook, the move’s `before` hook, its action on the copy, the move’s `after` hook, the default `after` hook (`defaults: { before, after }` run on every move, e.g. an audit line). The functions live in three pools, `guards`, `actions` and `hooks`, and a move names them, so one function serves many moves. Actions change the copy (`TransitionAction`); hooks read it (`TransitionHook`, read-only in its types) and stop the move by throwing. Every hook runs before the caller saves, so a hook is the wrong place for a side effect that must follow the save: a mail sent from an `after` hook goes out even when the save then fails on its revision. Such an effect is an event of the write: `events` on `repo.update` of `@leyyo/entity` puts it into the outbox in the transaction of the record, and the relay sends it after the commit (see the outbox page).',
    examples: [
      {
        id: 'fsm-order',
        title: 'The order of a move',
        intro:
          'An audit hook on every move, a note around one move, and the action between them; the `after` hooks see the copy the action changed.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

const steps: string[] = [];
const bikeMachine = stateMachines.define<BikeState, RentalBike>()({
  name: FQN.of('BikeState'),
  states: BikeStateItems,
  initial: 'available',
  guards: { isCharged: ({ doc }) => (steps.push('guard isCharged'), doc.batteryPercent >= 20) },
  actions: { addRental: ({ doc }) => void (steps.push('action addRental'), doc.rentals.push('Aiko Tanaka')) },
  hooks: {
    audit: ({ from, to, doc }) => void steps.push(\`audit \${from} -> \${to}, \${doc.rentals.length} rental(s)\`),
    note: ({ to }) => void steps.push(\`note \${to}\`),
  },
  defaults: { before: 'audit', after: 'audit' },
  transitions: {
    available: { rented: { guard: 'isCharged', before: 'note', action: 'addRental', after: 'note' } },
    rented: { available: true },
  },
});

await bikeMachine.transition({ from: 'available', to: 'rented', doc: { id: 'b-17', batteryPercent: 80, rentals: [] } });
out('the order', steps);`,
      },
      {
        id: 'fsm-event',
        title: 'The event of a move, in the write',
        intro:
          'The move’s event goes into the outbox with the record, in one transaction; a write refused on its revision leaves neither.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo, entityStores, type EntityDocument } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.repair');

// leyyo-define:literal
const ITEMS = ['open', 'in-progress', 'done'] as const;
type TicketState = (typeof ITEMS)[number];
const TicketStateItems: readonly [TicketState, ...TicketState[]] = ITEMS;

@Entity(FQN)
class Ticket {
  @Field('string') id!: string;
  @Field('string') state!: TicketState;
  @Field('string') bike!: string;
}
class TicketRepo extends Repo<Ticket & EntityDocument> {
  constructor() {
    super(Ticket, { collection: 'tickets' });
  }
}

const ticketMachine = stateMachines.define<TicketState, Ticket>()({
  name: FQN.of('TicketState'),
  states: TicketStateItems,
  initial: 'open',
  transitions: { open: { 'in-progress': true }, 'in-progress': { done: true, open: true } },
});

const app = await testKit.app({ setup: () => void MemoryEntityStore.create().attach() });
const tickets = new TicketRepo();
const { id } = await tickets.insert({ state: ticketMachine.initial, bike: 'b-17' });

const move = async (to: TicketState, revision: number) => {
  const read = await tickets.get(id);
  const result = await ticketMachine.transition({ from: read.state, to, doc: read });
  await tickets.update(id, { state: result.to }, {
    revision,
    events: [{ topic: FQN.of(\`ticket-\${result.to}\`), data: { bike: read.bike, from: result.from } }],
  });
  return result.to;
};
out('moved to', await move('in-progress', 1));
out('a write on a stale revision', await move('done', 1).catch((e: Error) => e.name));
const outbox = await entityStores.get().collection('outbox').find({ isConsistent: true });
out('waiting in the outbox', outbox.map((r) => r.value['topic']).sort());
await app.stop();`,
      },
    ],
    nest: 'Code before and after the `save()` in each service, or entity subscribers of TypeORM, which run inside the transaction but cannot see the move; an event sent with `client.emit(...)` after the save is lost when the pod dies between them.',
  },
  {
    id: 'checked',
    level: 'expert',
    principles: ['fail-fast'],
    label: 'Checked when it is made',
    summary:
      'Every machine is checked when it is made, by `define`, by `extend` and by `fromJson` alike: a name, states that are non-empty strings given once, an `initial` among them, moves between known states and never from a state to itself, rules with only `guard`, `before`, `action` and `after`, and every name a rule or `defaults` gives found in its pool. A problem is the developer error `leyyo.flow.fsm.invalid-machine`, thrown at import where the machine is defined, with the machine’s name and the `problem` in its params. The types catch most of it first: a move can only name a function the spec gives (`NoInfer`), which is why `define` takes two calls, `define<State, Doc>()({ ... })`: the state and the document are given, the names of the functions are inferred from the spec.',
    examples: [
      {
        id: 'fsm-invalid',
        title: 'A move that names a missing guard',
        intro:
          'The cast stands in for a machine whose functions changed; the compiler would refuse it as it is written.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { stateMachines, type MachineSpec } from '@leyyo/flow-fsm';

${bikeOf()}

const problemOf = (make: () => unknown) => {
  try {
    make();
    return 'made';
  } catch (e) {
    return e instanceof DeveloperError ? { code: e.code, message: e.message, problem: e.params['problem'] } : String(e);
  }
};
out(
  'a missing guard',
  problemOf(() =>
    stateMachines.define<BikeState, RentalBike>()({
      name: FQN.of('BikeState'),
      states: BikeStateItems,
      initial: 'available',
      transitions: { available: { rented: { guard: 'isCharged' } } },
    } as unknown as MachineSpec<BikeState, RentalBike, never, never, never>),
  ),
);
out(
  'a state given twice',
  problemOf(() =>
    stateMachines.define<BikeState, RentalBike>()({
      name: FQN.of('BikeState'),
      states: ['available', 'rented', 'available'],
      initial: 'available',
      transitions: {},
    }),
  ),
);`,
      },
    ],
    nest: 'Nothing checks a hand-written map of targets; XState checks its config in TypeScript when its typegen or `setup()` is used, and at run time only when a transition is taken.',
  },
  {
    id: 'testing',
    level: 'expert',
    label: 'Testing a machine',
    summary:
      'A machine is a pure function of its input, so it is tested without an application, a store or a mock: build the document, call `transition`, check the answer and that the input is unchanged. A refusal is checked by its class (`TransitionNotAllowedError`, `TransitionRefusedError`) and its params, never by its message; `testTool.rejectionOf` of `@leyyo/core/testing` gives the error of a promise that must fail. `listAllowed` checks a whole state at once. A test that wants to see the order of the functions gives hooks that push into an array. The record and its revision are tested where the caller saves, with the memory entity store, as above.',
    examples: [
      {
        id: 'fsm-test',
        title: 'The tests of the bike machine',
        intro:
          'What a `bike-state.test.ts` checks, with `node:assert`; each `out` stands for a passing test.',
        kind: 'run',
        logs: false,
        code: `import { strict as assert } from 'node:assert';
import { defineNamespace } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { stateMachines, TransitionRefusedError } from '@leyyo/flow-fsm';

${bikeOf()}

${machineOf()}

const bike = (batteryPercent = 80): RentalBike => ({ id: 'b-17', batteryPercent, rentals: [] });

// a rental is written onto a copy
const input = bike();
const { doc } = await bikeMachine.transition({ from: 'available', to: 'rented', doc: input, payload: { customer: 'Aiko Tanaka' } });
assert.deepEqual(doc.rentals, ['Aiko Tanaka']);
assert.deepEqual(input, bike());
out('rents onto a copy', 'passed');

// a flat bike is refused by its guard
const error = await testTool.rejectionOf(bikeMachine.transition({ from: 'available', to: 'rented', doc: bike(5) }));
assert.ok(error instanceof TransitionRefusedError);
assert.equal(error.params['guard'], 'isCharged');
out('refuses a flat bike', 'passed');

// what a flat bike may still do
assert.deepEqual(await bikeMachine.listAllowed('available', bike(5)), ['in-repair', 'retired']);
out('lists the moves of a flat bike', 'passed');`,
      },
    ],
    nest: 'Unit tests of the service methods that hold the `if`s, with the repository mocked; XState machines are tested through its interpreter or `getNextSnapshot`.',
  },
  {
    id: 'extend',
    level: 'guru',
    principles: ['solid-o'],
    label: 'A machine that extends another',
    summary:
      'The shop sells retired rental bikes: its machine is the fleet’s with a `for-sale` state, a price guard, and without the move `available -> retired`. `bikeMachine.extend<ShopBike>()({ ... })` makes a new machine and leaves the fleet’s as it is. The extension gives a new `name`, the states it adds, functions it adds (one of the same name replaces the base’s), and the moves it adds or changes; the moves of a state are merged with the base’s target by target, and `false` removes one. `initial`, `defaults` and `clone` change only when given. The document type may grow (`ShopBike extends RentalBike`), so the base’s functions still fit. Like `define`, it takes two calls, and the new machine is checked like any other: a guard of the base that a removed move named does not matter, a missing one does.',
    examples: [
      {
        id: 'fsm-extend',
        title: 'The shop’s machine',
        intro:
          'One definition of the shared moves; a change to the fleet’s rules reaches the shop’s machine where they agree.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

${machineOf()}

const SHOP = defineNamespace('velo.shop');
interface ShopBike extends RentalBike {
  priceEur: number;
}
const shopMachine = bikeMachine.extend<ShopBike>()({
  name: SHOP.of('BikeState'),
  states: ['for-sale'],
  guards: { hasPrice: ({ doc }) => doc.priceEur > 0 },
  transitions: {
    available: { retired: false },
    'in-repair': { retired: true },
    retired: { 'for-sale': { guard: 'hasPrice' } },
    'for-sale': { available: true },
  },
});

out('the shop', Object.fromEntries(shopMachine.states.map((s) => [s, shopMachine.listTargets(s)])));
out('the fleet, unchanged', bikeMachine.listTargets('available'));
const repaired = await shopMachine.transition({ from: 'in-repair', to: 'available', doc: { id: 'b-3', batteryPercent: 10, rentals: [], priceEur: 0 } });
out('the fleet’s action still runs', repaired.doc.batteryPercent);
const unpriced = await shopMachine.isAllowed({ from: 'retired', to: 'for-sale', doc: { id: 'b-3', batteryPercent: 10, rentals: [], priceEur: 0 } });
out('for sale without a price?', unpriced);`,
      },
    ],
    nest: 'A copy of the enum and the `if`s in the second service; XState has `machine.provide(...)` to swap implementations, not to add or remove states.',
  },
  {
    id: 'json',
    level: 'guru',
    principles: ['separation-of-concerns'],
    label: 'A machine kept as JSON',
    summary:
      'When an administrator sets the moves of a document type and they are kept in a database, the code holds only the functions. `machine.toJSON()` gives `StateMachineJson`: the name, the states, `initial`, the default hooks by name and the moves, `true` for a plain one and the names of the functions for a rule (so `JSON.stringify(machine)` works too). `stateMachines.fromJson(json, { guards, actions, hooks, clone })` makes the machine again from the JSON and the functions it names, checked as strictly as a spec: JSON that names a function the caller did not give, a state it does not list or a rule that is neither `true` nor an object is `leyyo.flow.fsm.invalid-machine` when the machine is made, at start, not on the first move. The JSON gives names only, so the types of `fromJson<State, Doc>` know the states and the document but not which functions exist; the check at creation does that.',
    examples: [
      {
        id: 'fsm-json',
        title: 'Saved, read back, and a JSON that names too much',
        intro: 'The functions live in the code; the JSON names them.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { stateMachines, type MachineJsonFunctions, type StateMachineJson } from '@leyyo/flow-fsm';

${bikeOf()}

${machineOf()}

const stored = JSON.stringify(bikeMachine);
const json = JSON.parse(stored) as StateMachineJson;
out('the JSON', json);

const functions: MachineJsonFunctions<BikeState, RentalBike> = {
  guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 },
  actions: {
    addRental: ({ doc, payload }) => void doc.rentals.push((payload as { customer: string }).customer),
    charge: ({ doc }) => void (doc.batteryPercent = 100),
  },
};
const restored = stateMachines.fromJson<BikeState, RentalBike>(json, functions);
const { doc } = await restored.transition({ from: 'in-repair', to: 'available', doc: { id: 'b-3', batteryPercent: 10, rentals: [] } });
out('read back and moved', doc.batteryPercent);

const edited: StateMachineJson = { ...json, transitions: { ...json.transitions, retired: { 'in-repair': { guard: 'isInspected' } } } };
try {
  stateMachines.fromJson<BikeState, RentalBike>(edited, functions);
} catch (e) {
  if (e instanceof DeveloperError) out('a JSON that names a missing guard', { code: e.code, problem: e.params['problem'] });
}`,
      },
    ],
    nest: 'XState machines are JSON-like configs with `implementations` given apart, the same split; a hand-written switch cannot be kept in a database.',
  },
  {
    id: 'flows',
    level: 'guru',
    principles: ['separation-of-concerns'],
    label: 'Machines, sagas and the planned flow engine',
    summary:
      "A machine moves one record from status to status inside one service. A saga of `@leyyo/flow-saga`, in the same repository (leyyo/flow-mono), carries a process over several services: its steps are commands, it keeps its own run record with a lease, and it undoes completed steps when a later one fails (see the outbox and sagas page). They meet where a saga step’s command handler moves a record with a machine and saves it with its event. The rest is planned, not built: `@leyyo/flow-entity`, a machine tied to the status field of an entity that saves the move with the record’s revision itself; timed moves (a state that declares a timeout as data, `after: 'P3D'`, which a delayed job tied to the record runs and skips when the record moved on), proposed and not decided; and a flow engine, a process of steps with branches, waits and signals whose blueprint records move between `draft`, `published` and `archived` with a machine of `@leyyo/flow-fsm`, sharing the run record, lease and recovery of the sagas. Until then a machine is the pure part, and the caller does the saving.",
    examples: [],
    nest: 'NestJS has `@nestjs/cqrs` sagas (RxJS streams mapping events to commands, with no state) and no flow engine; teams add Temporal, Camunda or BullMQ flows beside it.',
  },
];

/** The exported types of `@leyyo/flow-fsm`, for the table of the page. */
export const STATE_MACHINES_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'stateMachines',
    does: '`define<State, Doc>()(spec)` and `fromJson(json, functions)`; its type is `StateMachines`',
  },
  {
    name: 'StateMachine',
    does: '`name`, `states`, `initial`, `listTargets`, `listAllowed`, `isAllowed`, `transition`, `extend`, `toJSON`',
  },
  {
    name: 'MachineSpec',
    does: 'what `define` takes: `name`, `states`, `initial`, `defaults`, `transitions`, `clone` and the pools',
  },
  {
    name: 'MachineFunctions',
    does: 'the pools `guards`, `actions` and `hooks`, by name',
  },
  { name: 'MachineDefaults', does: 'the hooks run on every move: `before` and `after`' },
  {
    name: 'MachineExtension',
    does: 'what `extend` takes: a new `name`, added `states` and functions, changed moves (`false` removes one)',
  },
  {
    name: 'TransitionMatrix',
    does: '`from -> to -> true | TransitionRule`; a state without an entry is final',
  },
  {
    name: 'TransitionRule',
    does: 'the functions a move names: `guard`, `before`, `action`, `after`',
  },
  {
    name: 'TransitionContext',
    does: 'what every function gets: `machine`, `from`, `to`, `doc`, `payload`',
  },
  {
    name: 'TransitionGuard',
    does: 'answers whether a move may happen; only `true` allows it',
  },
  { name: 'TransitionAction', does: 'changes the copy of the document during a move' },
  {
    name: 'TransitionHook',
    does: 'reads the document before or after the action; throwing stops the move',
  },
  { name: 'TransitionInput', does: '`{ from, to, doc, payload? }` of one move' },
  { name: 'TransitionResult', does: '`{ from, to, doc }`: what the caller saves' },
  {
    name: 'StateMachineJson',
    does: 'a machine without its functions, from `toJSON()`, for `fromJson`',
  },
  {
    name: 'MachineJsonFunctions',
    does: 'the pools and the `clone` given to `fromJson`',
  },
  {
    name: 'DeepReadonly',
    does: 'the read-only view of the document that guards and hooks get (types only; nothing is frozen)',
  },
  {
    name: 'TransitionNotAllowedError',
    does: '`409`: the machine has no such move, or the state is unknown',
  },
  { name: 'TransitionRefusedError', does: '`409`: the guard of the move said no' },
];
