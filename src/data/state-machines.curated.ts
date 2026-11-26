/**
 * The state machines page (`/state-machines/`): `@leyyo/flow-fsm` of leyyo/flow-mono. A stateless
 * machine over the status of a document; its states and moves, guards and the payload, the two
 * errors of a move that cannot happen; the copy it works on and the record the caller saves with
 * its revision, the hooks and the events after a move, timeouts, the machine bound to the state
 * field of an entity by `@leyyo/flow-entity` and its timeouts as delayed jobs (isolated records in
 * their isolation), the check at
 * creation, testing; a machine that extends another, a machine kept as JSON, and how it relates to
 * the sagas and the flow engine. The examples run in memory (the record examples on the
 * memory entity store of `@leyyo/entity`, the delayed jobs on SQLite in memory or the memory store
 * of delayed jobs); each example's code is run as it is shown by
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

/**
 * The bike that can be reserved, for the timeouts and `@leyyo/flow-entity`: its states, and the
 * literal's FQN when an entity field names it.
 */
const reservableOf = (
  ns: string,
  isEntity: boolean,
): string => `const FQN = defineNamespace('${ns}');

// leyyo-define:literal
const ITEMS = ['available', 'reserved', 'rented', 'in-repair'] as const;
type BikeState = (typeof ITEMS)[number];
const BikeStateItems: readonly [BikeState, ...BikeState[]] = ITEMS;${
  isEntity ? `\ndefineLiteral([...BikeStateItems], FQN.of('BikeState'));` : ''
}`;

/** The rental bike as an entity, with the repository that lets only the machine move its state. */
const rentalBikeOf = (): string => `@Entity(FQN)
class RentalBike {
  @Field('string') id!: string;
  @Field(FQN.of('BikeState')) state!: BikeState;
  @Field('leyyo.core.Integer') batteryPercent!: number;
  @Field('string | undefined') customer?: string;
  @Field('boolean | undefined') isLapsed?: boolean;
}

class RentalBikeRepo extends Repo<RentalBike> {
  constructor() {
    super(RentalBike, { collection: 'rental_bikes', ids: 'given' });
  }

  protected override beforeUpdate(next: RentalBike, current: RentalBike): Promise<void> {
    bikes.checkUpdate(next, current); // the state changes only through the machine
    return Promise.resolve();
  }
}`;

/** The machine of a bike that can be reserved; `timeouts` is added by the examples that use it. */
const reservableMachineOf = (
  doc: string,
  timeouts = '',
): string => `const bikeMachine = stateMachines.define<BikeState, ${doc}>()({
  name: FQN.of('BikeState'),
  states: BikeStateItems,
  initial: 'available',
  guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 },
  actions: {
    reserve: ({ doc, payload }) => void (doc.customer = (payload as { customer: string }).customer),
    release: ({ doc }) => {
      delete doc.customer;
      doc.isLapsed = true;
    },
  },
  transitions: {
    available: { reserved: { guard: 'isCharged', action: 'reserve' }, 'in-repair': true },
    reserved: { rented: true, available: { action: 'release' } },
    rented: { available: true, 'in-repair': true },
    'in-repair': { available: true },
  },
  events: { 'pick-up': { reserved: 'rented' } },${timeouts}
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
      'The moves are a matrix: `transitions[from][to]` is `true` for a plain move or a rule naming the functions of the move (`{ guard, before, action, after }`). A move is its two states, the way a status field is written; names for moves (events) are optional, see below. A state without an entry is final (`retired` here: nothing leaves it), and a state never moves to itself. `listTargets(from)` answers the states a document may go to from `from` without asking the guards, `[]` for a final state and for a state the machine does not know, so a front end can show only the buttons that make sense. The types allow only the machine’s states in the matrix and in `initial` (`NoInfer`), so a typo is a compile error before it is a runtime one.',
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
    id: 'events',
    level: 'beginner',
    principles: ['single-source'],
    label: 'Moves by their names: events',
    summary:
      "A screen speaks of what happens, not of where the document lands: a \"Report damage\" button on a rented bike and on an available one should not know that both lead to `in-repair`, and a state added between them later (`inspection`) should not change every screen. `events` gives moves a name, by the state they start from: `events: { 'report-damage': { available: 'in-repair', rented: 'in-repair' } }`. `machine.send({ event, from, doc, payload })` finds the target of the event from `from` and makes that move exactly as `transition` does, so its guard, hooks and action still run and a guard can still refuse it with `TransitionRefusedError`. `listEvents(from)` answers the names that have a move from a state, guards not asked (the buttons of a state; `[]` for a final one). An event with no move from the document's state is `EventNotAllowedError` (`leyyo.flow.fsm.EventNotAllowedError`, a `ConflictError`, so `409`), with the params `machine`, `event` and `from`; nothing ran. Every event must name a move of the matrix: an event that names `a -> c` when the matrix has no such move is `leyyo.flow.fsm.invalid-machine` when the machine is made. Events are optional: a machine without them works by target states, and one with them still answers `transition` too.",
    examples: [
      {
        id: 'fsm-events',
        title: 'Report damage, by name',
        intro:
          'One name for two moves; a name the state has no move for; and a name whose move is refused by its guard.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, toErrorResult } from '@leyyo/core';
import { EventNotAllowedError, stateMachines, TransitionRefusedError } from '@leyyo/flow-fsm';

${bikeOf()}

const bikeMachine = stateMachines.define<BikeState, RentalBike>()({
  name: FQN.of('BikeState'),
  states: BikeStateItems,
  initial: 'available',
  guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 },
  actions: { charge: ({ doc }) => void (doc.batteryPercent = 100) },
  transitions: {
    available: { rented: { guard: 'isCharged' }, 'in-repair': true, retired: true },
    rented: { available: true, 'in-repair': true },
    'in-repair': { available: { action: 'charge' } },
  },
  events: {
    rent: { available: 'rented' },
    'report-damage': { available: 'in-repair', rented: 'in-repair' },
    fix: { 'in-repair': 'available' },
  },
});

const answerOf = (e: unknown) => {
  const result = toErrorResult(e);
  if (result.ok) return result;
  const { time: _time, ...body } = result.body;
  return { status: result.status, body };
};

out('the buttons of each state', Object.fromEntries(bikeMachine.states.map((s) => [s, bikeMachine.listEvents(s)])));

const damaged = await bikeMachine.send({ event: 'report-damage', from: 'rented', doc: { id: 'b-17', batteryPercent: 60, rentals: [] } });
out('report-damage from rented', { from: damaged.from, to: damaged.to });

const fixed = await bikeMachine.send({ event: 'fix', from: damaged.to, doc: damaged.doc });
out('fix runs the action of its move', { to: fixed.to, batteryPercent: fixed.doc.batteryPercent });

const wrong = await bikeMachine.send({ event: 'fix', from: 'rented', doc: { id: 'b-17', batteryPercent: 60, rentals: [] } }).catch((e: unknown) => e);
out('fix from rented', { isEventNotAllowed: wrong instanceof EventNotAllowedError, ...answerOf(wrong) });

const flat = await bikeMachine.send({ event: 'rent', from: 'available', doc: { id: 'b-17', batteryPercent: 5, rentals: [] } }).catch((e: unknown) => e);
out('rent a flat bike', { isRefused: flat instanceof TransitionRefusedError, guard: flat instanceof TransitionRefusedError ? flat.params['guard'] : undefined });`,
      },
    ],
    nest: 'NestJS has no state machine and so no events: an endpoint per action sets the status by hand. XState is built on events (`send({ type })`), with the state held by its interpreter rather than read from the record.',
  },
  {
    id: 'record',
    level: 'expert',
    principles: ['single-source'],
    label: 'The record it works on',
    summary:
      'Guards and `before` hooks read the document of the call; the action and the `after` hooks work on a copy, made once per move with `structuredClone` (or the spec’s `clone`). When any of them throws, the error reaches the caller and the document it read is untouched: there is never a half-changed record to save. `structuredClone` keeps plain data only: a class instance comes back as a plain object and a function in the document throws, so a machine over class instances gives `clone`. The machine holds no lock: with several pods, two requests can both read a bike as `available` and both be allowed to rent it. The store decides who wins: save the answer with the revision that was read (`repo.update(id, changes, { revision })` of `@leyyo/entity`), and the second write fails with `RevisionConflictError`, so the caller reads the record again and asks the machine again. That read, move and save is what `@leyyo/flow-entity` does for a record of an entity (see the section on the state field of an entity below); the example shows what it does underneath.',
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
import { Entity, EntityStoreHost, Repo } from '@leyyo/entity';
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
class BikeRepo extends Repo<Bike> {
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

const app = await testKit.app({ classes: [EntityStoreHost], setup: () => void MemoryEntityStore.create().attach() });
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
      'A move runs, in this order: its guard, the machine’s default `before` hook, the move’s `before` hook, its action on the copy, the move’s `after` hook, the default `after` hook (`defaults: { before, after }` run on every move, e.g. an audit line). The functions live in three pools, `guards`, `actions` and `hooks`, and a move names them, so one function serves many moves. Actions change the copy (`TransitionAction`); hooks read it (`TransitionHook`, read-only in its types) and stop the move by throwing. Every hook runs before the caller saves, so a hook is the wrong place for a side effect that must follow the save: a mail sent from an `after` hook goes out even when the save then fails on its revision. Such an effect is an event of the write: `events` on `repo.update` of `@leyyo/entity` puts it into the outbox in the transaction of the record, and the relay sends it after the commit (see the outbox page). A machine bound to an entity by `@leyyo/flow-entity` writes its moved event that way on every move, and a timeout’s `trigger` with it.',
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
import { Entity, EntityStoreHost, Repo, entityStores } from '@leyyo/entity';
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
class TicketRepo extends Repo<Ticket> {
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

const app = await testKit.app({ classes: [EntityStoreHost], setup: () => void MemoryEntityStore.create().attach() });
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
    id: 'timeouts',
    level: 'expert',
    principles: ['single-source'],
    label: 'Timeouts: a state that lasts too long',
    summary:
      "Some moves belong to a time: a bike reserved and not picked up within two hours is free again. The machine says it as data, next to its moves: `timeouts: { reserved: { after: 'PT2H', to: 'available', trigger: 'velo.rental.reservation-lapsed' } }` (`MachineTimeouts`, one `StateTimeout` per state). `after` is an ISO 8601 duration of weeks, days, hours, minutes and seconds (`P3D`, `PT4H30M`, `PT1.5S`; years and months are refused, since their length depends on the calendar, and so is zero), or a function of the document that gives such a duration or a number of milliseconds (one day for a bike with a full battery, three for a flat one). A timeout does at least one of three things: `to` makes that move of the matrix, with its guard, hooks and action like any move; `action` runs an action of the pool on a copy without a move (no guard, no hooks); `trigger` names an event topic (dotted lowercase kebab-case, never under `leyyo.`) to send once the change is saved. The machine schedules nothing and keeps no clock. `findTimeout(state, doc)` answers the `DueTimeout` of a state for this document, `{ delayMs, to?, action?, trigger? }`, or `undefined` when the state has none; `fireTimeout({ state, doc, payload? })` does what the timeout says and answers a `TimeoutResult`, the `{ from, to, doc }` of a move plus its `trigger` (for a timeout without `to`, `from` and `to` are the same state). A state without a timeout is the developer error `leyyo.flow.fsm.no-timeout`; a guard that refuses the timeout’s move is `TransitionRefusedError`, as in `transition`. `fireTimeout` does not check that the document is still in `state` or that the time has come: the caller does, and `@leyyo/flow-entity` below does both with one delayed job per record and state, tied to the record. A timeout is checked when the machine is made (a known state, a duration or a function in `after`, a move that starts from its state, an action of the pool, a topic, one of the three at least), else `leyyo.flow.fsm.invalid-machine`; a function in `after` is asked only by `findTimeout`, and one that gives no positive duration is `leyyo.flow.fsm.invalid-timeout` then. Timeouts with a duration go into `toJSON()` and come back with `fromJson`; a function has no JSON form, so `toJSON()` of a machine with one is `leyyo.flow.fsm.not-serializable`. `extend` adds or changes timeouts by state, and `false` removes one.",
    examples: [
      {
        id: 'fsm-timeouts',
        title: 'A reservation that lapses, and a repair that takes too long',
        intro:
          'The reservation moves back to `available` with the action of that move; the repair only sends an event, after one day or three depending on the battery.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${reservableOf('velo.rental', false)}

interface RentalBike {
  id: string;
  batteryPercent: number;
  customer?: string;
  isLapsed?: boolean;
}

${reservableMachineOf(
  'RentalBike',
  `
  timeouts: {
    reserved: { after: 'PT2H', to: 'available', trigger: 'velo.rental.reservation-lapsed' },
    'in-repair': { after: ({ batteryPercent }) => (batteryPercent < 20 ? 'P3D' : 'P1D'), trigger: 'velo.rental.repair-overdue' },
  },`,
)}

const codeOf = (make: () => unknown) => {
  try {
    return make();
  } catch (e) {
    return e instanceof DeveloperError ? e.code : String(e);
  }
};

const reserved: RentalBike = { id: 'b-17', batteryPercent: 80, customer: 'Aiko Tanaka' };
out('the timeout of reserved', bikeMachine.findTimeout('reserved', reserved));
out('in-repair, full and flat', [
  bikeMachine.findTimeout('in-repair', { id: 'b-3', batteryPercent: 90 })?.delayMs,
  bikeMachine.findTimeout('in-repair', { id: 'b-4', batteryPercent: 5 })?.delayMs,
]);
out('a state without one', bikeMachine.findTimeout('rented', reserved));

out('reserved, two hours later', await bikeMachine.fireTimeout({ state: 'reserved', doc: reserved }));
out('the bike that was read', reserved);
const late = await bikeMachine.fireTimeout({ state: 'in-repair', doc: { id: 'b-3', batteryPercent: 90 } });
out('in-repair, a day later', { from: late.from, to: late.to, trigger: late.trigger });
out('rented has no timeout', await bikeMachine.fireTimeout({ state: 'rented', doc: reserved }).catch((e: DeveloperError) => e.code));

out('as JSON, with a function in after', codeOf(() => bikeMachine.toJSON()));
const plain = bikeMachine.extend()({ name: FQN.of('PlainBikeState'), timeouts: { 'in-repair': false } });
out('as JSON, without it', plain.toJSON().timeouts);
const zero = bikeMachine.extend()({ name: FQN.of('ZeroBikeState'), timeouts: { 'in-repair': { after: () => 0, trigger: 'velo.rental.repair-overdue' } } });
out('a function that gives zero', codeOf(() => zero.findTimeout('in-repair', reserved)));
out(
  'a month',
  codeOf(() => bikeMachine.extend()({ name: FQN.of('MonthBikeState'), timeouts: { rented: { after: 'P1M', to: 'available' } } })),
);`,
      },
    ],
    nest: 'A cron job that scans for records stuck in a state (`WHERE status = ... AND updated_at < now() - interval`), or a BullMQ delayed job added by hand next to the status change; XState’s `after` delays live in a running interpreter and are lost with the process.',
  },
  {
    id: 'entity',
    level: 'expert',
    principles: ['single-source', 'fail-fast'],
    label: 'A machine on the state field of an entity',
    summary:
      'The read, the move and the save of the sections above are the same in every service, so `@leyyo/flow-entity` does them for a record of `@leyyo/entity`. `entityMachines.bind(machine, { entity, field, topic? })` (`BindOptions`) gives an `EntityMachine`, with its `machine`, `entity`, `field` and `topic`. `create(input, options?)` inserts a record in the machine’s `initial` state, or in the state `input` gives, which must be one of the machine’s (`TransitionNotAllowedError` from `(new)` otherwise). `move(id, { to, payload?, revision? })` (`MoveInput`) and `send(id, { event, payload?, revision? })` (`SendInput`) read the record, ask the machine, and write in one write, on the revision that was read or on the `revision` the caller gives (the one its screen showed): the fields the action changed or deleted (the store’s `_` fields aside), the new state, and the moved event `{ id, from, to, event?, cause? }` (`MovedEventData`) in the outbox under the machine’s topic. The topic comes from the machine’s name, `velo.rental.BikeState` gives `velo.rental.bike-state.moved`; `topic` gives another, and a topic that is not dotted lowercase kebab-case or starts with `leyyo.` is `leyyo.flow.entity.invalid-topic` when the machine is bound. A write in between fails with `RevisionConflictError` of `@leyyo/entity`; a refusal of the machine (`TransitionNotAllowedError`, `TransitionRefusedError`, `EventNotAllowedError`) writes nothing. So that no endpoint can go around the machine, the repository calls `checkUpdate(next, current)` from its `beforeUpdate`: an `update` or `replace` that changes the field outside the machine is `StateChangeDeniedError` (`leyyo.flow.entity.StateChangeDeniedError`, a `ConflictError`, so `409`, with the params `entity`, `id`, `field`, `from` and `to`), while its other fields still change; the machine’s own writes pass. The repository is the application’s, so this is one line of its own. A machine name is bound once per process (`leyyo.flow.entity.duplicate`), since its timeout jobs find it by name. A record of an isolated entity (`isolation` in the options of its `@Entity`, a tenant for one) is bound the same way: the calls of a tenant read and write it in their isolation, and its timeouts run in it too (see timeouts on a record).',
    examples: [
      {
        id: 'fsm-entity',
        title: 'Reserved, picked up, and a PATCH that tries to skip the rules',
        intro:
          'Each move is one write with its event; a plain update of the state is refused, one of the battery is not, and a move on a revision that is gone fails.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, defineNamespace, DeveloperError, Field, toErrorResult } from '@leyyo/core';
import { Entity, EntityStoreHost, entityStores, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { entityMachines, StateChangeDeniedError } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test';

${reservableOf('velo.rental', true)}

${rentalBikeOf()}

${reservableMachineOf('RentalBike')}

const bikes = entityMachines.bind(bikeMachine, { entity: RentalBike, field: 'state' });

const answerOf = (e: unknown) => {
  const result = toErrorResult(e);
  if (result.ok) return result;
  const { time: _time, ...body } = result.body;
  return { status: result.status, body };
};

const app = await testKit.app({ classes: [EntityStoreHost], setup: () => void MemoryEntityStore.create().attach() });
const repo = new RentalBikeRepo();

const created = await bikes.create({ id: 'b-17', batteryPercent: 80 });
out('created', { state: created.state, topic: bikes.topic });
const reserved = await bikes.move('b-17', { to: 'reserved', payload: { customer: 'Aiko Tanaka' } });
out('reserved', { state: reserved.state, customer: reserved.customer });
const rented = await bikes.send('b-17', { event: 'pick-up' });
out('picked up', rented.state);

const outbox = await entityStores.get().collection('outbox').find({ isConsistent: true });
out(
  'the moves in the outbox',
  outbox
    .map((r) => r.value)
    .filter((e) => e['topic'] === bikes.topic)
    .map((e) => e['data'] as Record<string, unknown>)
    .sort((a, b) => String(a['from']).localeCompare(String(b['from']))),
);

const patched = await repo.update('b-17', { state: 'available' }).catch((e: unknown) => e);
out('a plain update of the state', { isDenied: patched instanceof StateChangeDeniedError, ...answerOf(patched) });
out('a plain update of the battery', (await repo.update('b-17', { batteryPercent: 60 })).batteryPercent);
out('a move on the revision of the pick-up', await bikes.move('b-17', { to: 'available', revision: 3 }).catch((e: Error) => e.name));

const codeOf = (make: () => unknown) => {
  try {
    make();
    return 'bound';
  } catch (e) {
    return e instanceof DeveloperError ? e.code : String(e);
  }
};
out('bound twice', codeOf(() => entityMachines.bind(bikeMachine, { entity: RentalBike, field: 'state' })));
const other = bikeMachine.extend()({ name: FQN.of('ShopBikeState') });
out('a topic of leyyo', codeOf(() => entityMachines.bind(other, { entity: RentalBike, field: 'state', topic: 'leyyo.flow.moved' })));
await app.stop();`,
      },
    ],
    nest: 'A service method per move with a status check, a `@VersionColumn()` and an event publisher; nothing stops another endpoint, or a generic `PATCH`, from setting the status directly.',
  },
  {
    id: 'record-timeouts',
    level: 'expert',
    principles: ['separation-of-concerns'],
    label: 'Timeouts on a record',
    summary:
      "On a bound machine the timeouts run by themselves, as delayed jobs of `@leyyo/delayed-entity` (see the delayed jobs page), with no timer and no scanning job of the application’s: they wait in its database, survive restarts and run once across pods. When a record enters a state with a timeout (by `create`, `move`, `send` or another timeout), the bound machine schedules one job for that record and state, with the key `flow-timeout:{machine}:{id}:{state}` (on an isolated entity followed by the record’s isolation values, sorted by name and URI-encoded since 0.1.12, `flow-timeout:{machine}:{id}:{state}@tenant=velo`), tied to the record with `recordTies.of(Entity, id, { field, values: [state] })`; entering the same state again replaces its waiting job with a new time. Right before it runs, the record is read past the cache: one that left the state is skipped for good with `record-moved-on` (or `record-trashed`, `record-removed`) and nothing changes, so a pick-up that wins the race is never undone. The job of a state the record left is never cancelled, whether the new state has a timeout or not: it waits until it is due and is skipped then. The job of the new state is scheduled before the move is written, so a move whose write fails (a `RevisionConflictError` because another write came in between, a refusal of the repository’s `beforeUpdate`) leaves the record with the job of the state it is still in, and the job of the state it never reached is skipped as moved on when due. Otherwise the job fires the timeout on the record it read: the move or the action is saved like any move, on that revision, with `cause: 'timeout'` in the moved event and the `trigger` as a second outbox event `{ id, state }` of the same write, so a timeout that is not saved sends nothing. A guard that refuses the timeout’s move changes nothing and is logged. A timeout fires once each time the record enters its state; entering it again schedules it again. The application attaches a store of `@leyyo/delayed` (`delayedJobs.use(...)`), and every process that runs delayed jobs binds the machines: a job of a machine this process did not bind fails its try with `leyyo.flow.entity.unknown-machine`. `delayedJobs.hook({ finished })` hears each run and each skip with its reason. A record of an isolated entity has no call of its tenant when its job runs, so the job carries the record’s isolation values (from `ref` of its repository) in its data and in its tie: the check before the run reads the record in them, and the move is made inside `entityContext.runIn(isolation, ...)` of `@leyyo/entity` (2.0.41 or later, which `@leyyo/flow-entity` 0.1.10 asks for), so the timeout moves the record of its own tenant and no other. Its isolation is part of the job’s key too, so two tenants that hold a record with the same id in the same state have a job each and both lapse (since `@leyyo/flow-entity` 0.1.11; before, the second job replaced the first, and only one of them lapsed).",
    examples: [
      {
        id: 'fsm-record-timeout',
        title: 'Three reservations: one lapses, one is picked up, one pick-up fails',
        intro:
          'Three hours later the bike nobody picked up is available again, and its customer is gone; the one picked up in time is skipped. The third pick-up is sent on the revision its screen showed, after another write: it fails, and the reservation keeps its timeout. A day later the rental that is still out is overdue, and the job of the rental that never started is skipped.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, defineNamespace, Field } from '@leyyo/core';
import { delayedJobs, type DelayedJobFinished } from '@leyyo/delayed';
import { sqlDelayedStore } from '@leyyo/delayed-sql';
import { Entity, EntityStoreHost, entityStores, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { entityMachines } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
import { SqlHost } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { testKit } from '@leyyo/test';

${reservableOf('velo.booking', true)}
const HOUR = 60 * 60 * 1000;
const later = (ms: number): Date => new Date(Date.now() + ms); // the time a round runs at
const settle = (): Promise<unknown> => new Promise((resolve) => setTimeout(resolve, 20));

${rentalBikeOf()}

${reservableMachineOf(
  'RentalBike',
  `
  timeouts: {
    reserved: { after: 'PT2H', to: 'available', trigger: 'velo.booking.reservation-lapsed' },
    rented: { after: 'P1D', trigger: 'velo.booking.rental-overdue' },
  },`,
)}

const bikes = entityMachines.bind(bikeMachine, { entity: RentalBike, field: 'state' });

const heard: DelayedJobFinished[] = [];
const app = await testKit.app({
  classes: [EntityStoreHost, SqlHost],
  setup: () => {
    MemoryEntityStore.create().attach();
    SqlSqlite.create().configure({ file: ':memory:' }).attach(); // main.ts: SqlPostgres.create().configure(SQL_POSTGRES_CONFIG).attach()
    delayedJobs.use(sqlDelayedStore('main', { shouldCreateTables: true }));
    delayedJobs.hook({ finished: (e) => void heard.push(e) });
  },
});
const repo = new RentalBikeRepo();

for (const [id, customer] of [['b-17', 'Aiko Tanaka'], ['b-21', 'Lior Ben-David']]) {
  await bikes.create({ id, batteryPercent: 80 });
  await bikes.move(id, { to: 'reserved', payload: { customer } });
}
await bikes.send('b-21', { event: 'pick-up' }); // picked up in time

await bikes.create({ id: 'b-30', batteryPercent: 80 });
const shown = (await bikes.move('b-30', { to: 'reserved', payload: { customer: 'Mateo Rossi' } })) as RentalBike & { _revision: number };
await repo.update('b-30', { batteryPercent: 75 }); // another write in between
out(
  'b-30 picked up on the revision its screen showed',
  await bikes.send('b-30', { event: 'pick-up', revision: shown._revision }).catch((e: Error) => e.name),
);

const roundOf = async (hours: number) => {
  heard.length = 0;
  const counts = await delayedJobs.runDue(later(hours * HOUR));
  await settle();
  const jobs = heard.map((e) => ({ key: e.key, outcome: e.outcome, reason: e.reason })).sort((a, b) => String(a.key).localeCompare(String(b.key)));
  return { counts, jobs };
};
out('three hours later', await roundOf(3));
const bikeOf = async (id: string) => {
  const { state, customer, isLapsed } = await repo.get(id);
  return { state, customer, isLapsed };
};
out('the bikes', { 'b-17': await bikeOf('b-17'), 'b-21': await bikeOf('b-21'), 'b-30': await bikeOf('b-30') });
out('a day later', await roundOf(25));
const outbox = await entityStores.get().collection('outbox').find({ isConsistent: true });
out(
  'the events of the timeouts',
  outbox
    .map((r) => r.value)
    .filter((e) => ['velo.booking.reservation-lapsed', 'velo.booking.rental-overdue'].includes(String(e['topic'])) || (e['data'] as { cause?: string }).cause === 'timeout')
    .map((e) => ({ topic: e['topic'], data: e['data'] }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
);
await app.stop();`,
      },
      {
        id: 'fsm-isolated-timeout',
        title: 'Two companies, one bike id, two reservations that lapse',
        intro:
          'Every rental company of the platform keeps its own bikes, so the same bike id is a record in each. Both companies reserve their b-17; two hours later each reservation lapses in a delayed job of its own, keyed with its company, that no call of a company runs, and each job moves the record of its own company.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field } from '@leyyo/core';
import { delayedJobs, type DelayedJobFinished } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { Entity, entityContext, EntityStoreHost, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { entityMachines } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.tenants');
type HoldState = 'free' | 'held';

@Entity(FQN, { isolation: ['tenant'] })
class Hold {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') state!: HoldState;
}

class HoldRepo extends Repo<Hold> {
  constructor() {
    super(Hold, { collection: 'holds', ids: 'given' });
  }
}

const holdMachine = stateMachines.define<HoldState, Hold>()({
  name: FQN.of('HoldState'),
  states: ['free', 'held'],
  initial: 'free',
  transitions: { free: { held: true }, held: { free: true } },
  timeouts: { held: { after: 'PT2H', to: 'free' } },
});
const holds = entityMachines.bind(holdMachine, { entity: Hold, field: 'state' });

let tenant: string | undefined; // the company of the call; none in a delayed job
const heard: DelayedJobFinished[] = [];
const app = await testKit.app({
  classes: [EntityStoreHost],
  setup: () => {
    MemoryEntityStore.create().attach();
    entityContext.use({ client: () => 'rental', user: () => 'mina', isolation: { tenant: () => tenant } });
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
    delayedJobs.hook({ finished: (e) => void heard.push(e) });
  },
});
const repo = new HoldRepo();

tenant = 'velo';
await holds.create({ id: 'b-17' });
await holds.move('b-17', { to: 'held' });
tenant = 'bike-co';
await holds.create({ id: 'b-17' }); // the same id at another company
await holds.move('b-17', { to: 'held' }); // held there too: a job of its own

tenant = undefined; // the jobs run outside any call of a company
await delayedJobs.runDue(new Date(Date.now() + 3 * 3_600_000));
for (let wait = 0; wait < 50 && heard.length < 2; wait++) await new Promise((resolve) => setTimeout(resolve, 5));
out('the jobs', heard.map((e) => ({ key: e.key, outcome: e.outcome })).sort((a, b) => String(a.key).localeCompare(String(b.key))));
const stateIn = (value: string) => entityContext.runIn({ tenant: value }, async () => (await repo.find('b-17'))?.state);
out('b-17 of each company', { velo: await stateIn('velo'), 'bike-co': await stateIn('bike-co') });
await app.stop();`,
      },
    ],
    nest: 'A BullMQ delayed job added next to the status change, with a check of the status in its processor written by hand, or a cron job that scans for stale records; nothing ties the job to the record.',
  },
  {
    id: 'checked',
    level: 'expert',
    principles: ['fail-fast'],
    label: 'Checked when it is made',
    summary:
      'Every machine is checked when it is made, by `define`, by `extend` and by `fromJson` alike: a name, states that are non-empty strings given once, an `initial` among them, moves between known states and never from a state to itself, rules with only `guard`, `before`, `action` and `after`, every name a rule or `defaults` gives found in its pool, every event naming a move of the matrix from a known state, and every timeout naming a known state, a duration or a function, and a move, an action or a topic (see timeouts). A problem is the developer error `leyyo.flow.fsm.invalid-machine`, thrown at import where the machine is defined, with the machine’s name and the `problem` in its params. The types catch most of it first: a move can only name a function the spec gives (`NoInfer`), which is why `define` takes two calls, `define<State, Doc>()({ ... })`: the state and the document are given, the names of the functions are inferred from the spec.',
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
);
out(
  'an event that names no move',
  problemOf(() =>
    stateMachines.define<BikeState, RentalBike>()({
      name: FQN.of('BikeState'),
      states: BikeStateItems,
      initial: 'available',
      transitions: { available: { rented: true }, rented: { available: true } },
      events: { retire: { rented: 'retired' } },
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
      "The shop sells retired rental bikes: its machine is the fleet’s with a `for-sale` state, a price guard, and without the move `available -> retired`. `bikeMachine.extend<ShopBike>()({ ... })` makes a new machine and leaves the fleet’s as it is. The extension gives a new `name`, the states it adds, functions it adds (one of the same name replaces the base’s), and the moves it adds or changes; the moves of a state are merged with the base’s target by target, and `false` removes one. `initial`, `defaults` and `clone` change only when given. `events` merge the same way, by the state a move starts from: an extension adds events or moves to an event, and `{ 'report-damage': { rented: false } }` takes one event’s move away. `timeouts` are replaced by state, and `{ reserved: false }` removes one. The document type may grow (`ShopBike extends RentalBike`), so the base’s functions still fit. Like `define`, it takes two calls, and the new machine is checked like any other: a guard of the base that a removed move named does not matter, a missing one does.",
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
  events: { 'put-on-sale': { retired: 'for-sale' } },
});

out('the shop', Object.fromEntries(shopMachine.states.map((s) => [s, shopMachine.listTargets(s)])));
out('the fleet, unchanged', bikeMachine.listTargets('available'));
const repaired = await shopMachine.transition({ from: 'in-repair', to: 'available', doc: { id: 'b-3', batteryPercent: 10, rentals: [], priceEur: 0 } });
out('the fleet’s action still runs', repaired.doc.batteryPercent);
const unpriced = await shopMachine.isAllowed({ from: 'retired', to: 'for-sale', doc: { id: 'b-3', batteryPercent: 10, rentals: [], priceEur: 0 } });
out('for sale without a price?', unpriced);
out('the shop’s events from retired', shopMachine.listEvents('retired'));`,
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
      'When an administrator sets the moves of a document type and they are kept in a database, the code holds only the functions. `machine.toJSON()` gives `StateMachineJson`: the name, the states, `initial`, the default hooks by name, the moves (`true` for a plain one and the names of the functions for a rule), and the `events` and `timeouts` when there are any (so `JSON.stringify(machine)` works too). A timeout whose `after` is a function has no JSON form: `toJSON()` of such a machine is `leyyo.flow.fsm.not-serializable`, so a machine kept as JSON gives its durations as text. `stateMachines.fromJson(json, { guards, actions, hooks, clone })` makes the machine again from the JSON and the functions it names, checked as strictly as a spec: JSON that names a function the caller did not give, a state it does not list or a rule that is neither `true` nor an object is `leyyo.flow.fsm.invalid-machine` when the machine is made, at start, not on the first move. The JSON gives names only, so the types of `fromJson<State, Doc>` know the states and the document but not which functions exist; the check at creation does that.',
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
}

const named = bikeMachine.extend()({ name: FQN.of('NamedBikeState'), events: { fix: { 'in-repair': 'available' } } });
const back = stateMachines.fromJson<BikeState, RentalBike>(JSON.parse(JSON.stringify(named)) as StateMachineJson, functions);
out('events in the JSON', named.toJSON().events);
out('sent by name after fromJson', (await back.send({ event: 'fix', from: 'in-repair', doc: { id: 'b-3', batteryPercent: 10, rentals: [] } })).to);`,
      },
    ],
    nest: 'XState machines are JSON-like configs with `implementations` given apart, the same split; a hand-written switch cannot be kept in a database.',
  },
  {
    id: 'flows',
    level: 'guru',
    principles: ['separation-of-concerns'],
    label: 'Machines, sagas and the flow engine',
    summary:
      'A machine moves one record from status to status inside one service, and `@leyyo/flow-entity` saves its moves and runs its timeouts on the record. A saga of `@leyyo/flow-saga`, in the same repository (leyyo/flow-mono), carries a process over several services: its steps are commands, it keeps its own run record with a lease, and it undoes completed steps when a later one fails (see the outbox and sagas page). They meet where a saga step’s command handler moves a record with a bound machine, whose moved event other services hear. The flow engine (`@leyyo/flow-engine`, see the flow engine page) runs a flow as a process of steps with branches, loops, waits and signals, in one record per run with its revision and lease, taken over by another process when its own stops. `@leyyo/flow-entity` serves it too: `entityRunStore()` and `entityBlueprintStore()` keep its runs and blueprints as entity records (`FlowRunRecord`, `FlowBlueprintRecord`) beside the records the machines move, and `delayedDelayer` wakes its waits with delayed jobs, as the timeouts of a machine are. What they share lives in `@leyyo/flow`: `FlowHost`, one recovery loop for the runs of the engine and of the sagas, and the contracts of the delayer, which wakes the waits and deadlines of both, and of the queue that spreads the engine’s runs over pods. The engine dogfoods the machines: `flowBlueprints` of `@leyyo/flow-entity` moves the versions of flows between `draft`, `published` and `archived` with the machine `leyyo.flow.entity.BlueprintLife` (`draft` to `published`, `published` to `archived` and back), so archiving a draft or publishing twice is its `TransitionNotAllowedError`, and a published version never changes (`BlueprintPublishedError`); the flow engine page shows it, with the human tasks that `entityTaskStore()` keeps beside the runs.',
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
    does: '`name`, `states`, `initial`, `listTargets`, `listAllowed`, `isAllowed`, `transition`, `listEvents`, `send`, `findTimeout`, `fireTimeout`, `extend`, `toJSON`',
  },
  {
    name: 'MachineSpec',
    does: 'what `define` takes: `name`, `states`, `initial`, `defaults`, `transitions`, the optional `events`, `timeouts`, `clone` and the pools',
  },
  {
    name: 'MachineFunctions',
    does: 'the pools `guards`, `actions` and `hooks`, by name',
  },
  { name: 'MachineDefaults', does: 'the hooks run on every move: `before` and `after`' },
  {
    name: 'MachineExtension',
    does: 'what `extend` takes: a new `name`, added `states` and functions, changed moves, events and timeouts (`false` removes one)',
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
  {
    name: 'EventMoves',
    does: "the moves of one event, by the state they start from: `{ available: 'in-repair' }`",
  },
  { name: 'EventInput', does: '`{ event, from, doc, payload? }` of one move asked by its name' },
  { name: 'TransitionResult', does: '`{ from, to, doc }`: what the caller saves' },
  {
    name: 'MachineTimeouts',
    does: 'the `timeouts` of a spec: a `StateTimeout` for each state that has one',
  },
  {
    name: 'StateTimeout',
    does: '`{ after, to?, action?, trigger? }`: `after` an ISO 8601 duration or a function of the document',
  },
  {
    name: 'DueTimeout',
    does: '`{ delayMs, to?, action?, trigger? }` from `findTimeout`: the timeout made concrete for one document',
  },
  {
    name: 'TimeoutResult',
    does: 'what `fireTimeout` answers: a `TransitionResult` and the `trigger` to send after the save',
  },
  {
    name: 'StateMachineJson',
    does: 'a machine without its functions, from `toJSON()`, for `fromJson`; timeouts only with a duration',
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
  {
    name: 'EventNotAllowedError',
    does: '`409`: the event has no move from the state; params `machine`, `event`, `from`',
  },
];

/** The exported names of `@leyyo/flow-entity`, for the second table of the page. */
export const STATE_MACHINES_ENTITY_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'entityMachines',
    does: '`bind(machine, options)` gives an `EntityMachine`; a name is bound once per process. `$testReset()` forgets the bindings, for tests that bind in each test. Its type is `EntityMachines`',
  },
  {
    name: 'EntityMachine',
    does: '`machine`, `entity`, `field`, `topic`, `create`, `move`, `send`, `checkUpdate`',
  },
  {
    name: 'BindOptions',
    does: '`{ entity, field, topic? }`: the entity class, its state field and the topic of the moves',
  },
  { name: 'MoveInput', does: '`{ to, payload?, revision? }` of `move`' },
  { name: 'SendInput', does: '`{ event, payload?, revision? }` of `send`' },
  {
    name: 'MovedEventData',
    does: "`{ id, from, to, event?, cause? }`: the outbox event of every move; `cause: 'timeout'` for a timeout",
  },
  {
    name: 'StateChangeDeniedError',
    does: '`409`: the state field changed outside its machine; params `entity`, `id`, `field`, `from`, `to`',
  },
];
