/**
 * The state machines page (`/state-machines/`): `@leyyo/flow-fsm` of leyyo/flow-mono. A stateless
 * machine over the status of a document; its states and moves, guards and the payload, the two
 * errors of a move that cannot happen; the copy it works on and the record the caller saves with
 * its revision, the hooks and the events after a move, timeouts, the machine bound to the state
 * field of an entity by `@leyyo/flow-entity` and its timeouts as delayed jobs (isolated records in
 * their isolation), the check at creation, the state field in the API documents (`IsState`),
 * testing; a machine that extends another, a machine kept
 * as JSON, and how it relates to the sagas and the flow engine. Each example starts from a moment
 * of a Velo developer told in its intro and shows the code where it lives in the app, with its
 * file name; the test application and the memory stores are hidden (`// hide`). The examples run
 * in memory (the record examples on the memory record store of `@leyyo/entity`, the delayed jobs
 * on the records store of that record store or the memory store of delayed jobs); each example's code is run as it is
 * shown by `node commands/examples.cjs state-machines`, and its outputs go into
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
  // below 20 % a bike dies halfway up the hill
  guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 },
  actions: {
    // the payload is whatever the caller sends, so the action says what it expects
    addRental: ({ doc, payload }) => void doc.rentals.push((payload as { customer: string }).customer),
    charge: ({ doc }) => void (doc.batteryPercent = 100), // a bike leaves the workshop full
  },
  transitions: {
    available: { rented: { guard: 'isCharged', action: 'addRental' }, 'in-repair': true, retired: true },
    rented: { available: true },
    'in-repair': { available: { action: 'charge' } },
    // no entry for retired: nothing leaves it
  },
});`;

/** The bike machine of the first section, hidden in the examples that only use it. */
const hiddenMachineOf = (ns = 'velo.fleet'): string => `// hide-start
${bikeOf(ns)}

${machineOf()}
// hide-end`;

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
  @Field('string')
  id!: string;

  @Field(FQN.of('BikeState'))
  state!: BikeState;

  @Field('leyyo.core.Integer')
  batteryPercent!: number;

  @Field('string | undefined')
  customer?: string;

  @Field('boolean | undefined')
  isLapsed?: boolean;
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
      delete doc.customer; // the bike is nobody's again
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
    level: 'build',
    principles: ['single-source'],
    label: 'A machine over a status',
    summary:
      'A bike that is available, rented, in repair or retired may only move between some of those states, and only under some conditions. Written as `if`s in every service that changes the status, one forgotten check rents out a retired bike. `stateMachines.define<State, Doc>()({ ... })` of `@leyyo/flow-fsm` puts the rules of one status in one place: the states (the `{Domain}Items` of a literal), the state of a new document (`initial`), and the moves; `machine.name`, `machine.initial` and `machine.states` read them back. Why a list of moves and not `if`s: a move that is not in the list cannot happen, whichever service asks, and a reviewer reads the whole status on one screen. A machine is stateless: it keeps no document and no current state. `machine.transition({ from, to, doc, payload })` checks the move, runs its functions on a copy of the document and answers `{ from, to, doc }`; the caller saves `to` and `doc`, and the document it passed in is left as it was, so nothing is half changed until the caller saves the answer. Why stateless: the bike lives in a database and many pods read it, so a machine that held the bike and a lock would protect one process only; the machine stays a pure function of what was read, and the database decides who wins (see the record it works on, below). So one machine, defined once at module level, serves every request and every pod. Its name is an FQN (`velo.fleet.BikeState`) because it is used beyond the code: the topic of its moved events comes from it, and the delayed jobs of its timeouts find the machine by it.',
    examples: [
      {
        id: 'fsm-first',
        title: 'A retired bike that could still be rented',
        intro:
          'Last month a rider unlocked a bike the fleet team had retired the week before: the rentals service checked the battery, and nobody had told it about `retired`. Now the rules of the status live in one file, and every service asks it.',
        kind: 'run',
        code: `// src/fleet/bike-state.ts
import { defineNamespace } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

${machineOf()}

// src/rentals/rental.service.ts
async function rentBike(bike: RentalBike, state: BikeState, customer: string) {
  // the machine answers a changed copy; saving it is this service's job
  return bikeMachine.transition({ from: state, to: 'rented', doc: bike, payload: { customer } });
}

const bike: RentalBike = { id: 'b-17', batteryPercent: 80, rentals: [] };
const rented = await rentBike(bike, 'available', 'Aiko Tanaka');
out('rented', rented);

// the bike that was read stays as it was until the answer is saved
out('bike', bike);`,
      },
    ],
    nest: 'Nothing built in: a status enum and `if`s in each service, or XState (a front-end-first library with events, actors and an interpreter that holds the state) or a small npm package.',
  },
  {
    id: 'moves',
    level: 'build',
    principles: ['fail-fast'],
    label: 'States and moves',
    summary:
      'The moves are a matrix: `transitions[from][to]` is `true` for a plain move, or a rule naming the functions of the move (`{ guard, before, action, after }`). A move is its two states, the way a status field is written; names for moves (events) are optional, see below. A state without an entry is final (`retired` here: nothing leaves it), and a state never moves to itself. `listTargets(from)` answers the states a document may go to from `from` without asking the guards, `[]` for a final state and for a state the machine does not know, so a screen shows only the buttons that make sense. The types allow only the machine’s states in the matrix and in `initial` (`NoInfer`), so a typo is a compile error before it is a runtime one.',
    examples: [
      {
        id: 'fsm-targets',
        title: 'Only the buttons that make sense',
        intro:
          'The fleet app showed “Rent” on retired bikes, and support got the tickets. The screen now asks the machine of the first section where a bike can go and draws those buttons; a retired bike gets none.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-screen.ts
import { defineNamespace } from '@leyyo/core'; // hide
import { stateMachines } from '@leyyo/flow-fsm'; // hide

${hiddenMachineOf()}
// The guards are not asked here: a flat battery is answered when the button is pressed
const buttonsOf = (state: BikeState) => bikeMachine.listTargets(state);

out('available', buttonsOf('available'));
out('rented', buttonsOf('rented'));
out('retired', buttonsOf('retired'));`,
      },
    ],
    nest: 'An enum and a map of allowed targets written by hand (`const allowed: Record<Status, Status[]>`), checked in each service that remembers to.',
  },
  {
    id: 'guards',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Guards and the payload',
    summary:
      "A guard decides whether a move may happen for this document: `guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 }`, named by a move as `{ guard: 'isCharged' }`. It gets the move’s context, `TransitionContext`: the machine’s name, `from`, `to`, the document (read-only in its types, `DeepReadonly`) and the `payload` of the call. The payload is `unknown` because the machine cannot know what each caller sends (who asks, a reason, an amount), so the function narrows it. A guard may be async and must answer exactly `true`; anything else refuses the move, so a guard that forgets to return refuses instead of letting everything through. `listAllowed(from, doc, payload)` answers the targets whose guards allow them, `isAllowed({ from, to, doc, payload })` answers one move without making it; both run the guards, never the actions or hooks. `listTargets` does not ask the guards: for the bike below it still answers all three targets.",
    examples: [
      {
        id: 'fsm-guards',
        title: 'A bike with 5 % charge, seen by a rider and by a mechanic',
        intro:
          'Riders kept renting bikes that died halfway home. Now a bike under 20 % cannot be rented by anyone, and only a mechanic, named in the payload, may retire one; the rider’s app and the workshop’s app ask the same machine.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-state.ts
import { defineNamespace } from '@leyyo/core';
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

// src/fleet/bike-screen.ts
const bike: RentalBike = { id: 'b-17', batteryPercent: 5, rentals: [] };

const riderButtons = await bikeMachine.listAllowed('available', bike, { role: 'customer' });
out('riderButtons', riderButtons);

const mechanicButtons = await bikeMachine.listAllowed('available', bike, { role: 'mechanic' });
out('mechanicButtons', mechanicButtons);

const canRent = await bikeMachine.isAllowed({ from: 'available', to: 'rented', doc: bike });
out('canRent', canRent);`,
      },
    ],
    nest: 'An `if` before the update, or a NestJS guard on the route, which sees the request but not the rules of the status; XState has guards, run by its interpreter on its own state.',
  },
  {
    id: 'refused',
    level: 'build',
    principles: ['fail-fast'],
    label: 'A move that cannot happen',
    summary:
      'Two errors tell the two reasons apart, both `ConflictError`s, so a caller gets `409` on every transport: the request was fine, the bike is in the wrong state for it. `toErrorResult` of `@leyyo/core` answers them with the name `leyyo.flow.fsm.TransitionNotAllowedError` or `leyyo.flow.fsm.TransitionRefusedError` and their params. `TransitionNotAllowedError`: the machine has no such move, the target is not one of its states, or the document is in a state the machine does not know (a value read from a store that an older version wrote); its params are `machine`, `from` and `to`. `TransitionRefusedError`: the move exists but its guard said no for this document and payload; its params add the `guard`, so a screen can say “charge it first” rather than “not allowed”. Neither runs a hook or an action, so nothing changed. Why two classes and not one with a reason: leyyo tells errors apart by their class, so a handler, a front end and a translation each find the case by its name. Ask `isAllowed` first when a refusal is an expected answer, not an error. The messages are the default English texts; core’s `errorI18n` answers them in the caller’s language (see error classes).',
    examples: [
      {
        id: 'fsm-refused',
        title: 'Telling the rider why the bike will not unlock',
        intro:
          'Two tickets in one morning: a rider tried to rent a retired bike through an old QR sticker, another a bike at 5 %. The rentals endpoint answers both with `409`, and the app picks its words by the class of the error.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.controller.ts
import { defineNamespace } from '@leyyo/core'; // hide
import { stateMachines, TransitionNotAllowedError, TransitionRefusedError } from '@leyyo/flow-fsm';

${hiddenMachineOf()}
async function rent(bike: RentalBike, state: BikeState): Promise<string> {
  try {
    await bikeMachine.transition({ from: state, to: 'rented', doc: bike, payload: { customer: 'Aiko Tanaka' } });
    return 'unlocked';
  } catch (e) {
    // no such move: the bike is out of service, whatever its battery says
    if (e instanceof TransitionNotAllowedError) return e.message;
    // the move exists, but its guard said no; e.params['guard'] names which one
    if (e instanceof TransitionRefusedError) return e.message;
    throw e;
  }
}

const oldSticker = await rent({ id: 'b-3', batteryPercent: 90, rentals: [] }, 'retired');
out('oldSticker', oldSticker);

const flatBattery = await rent({ id: 'b-17', batteryPercent: 5, rentals: [] }, 'available');
out('flatBattery', flatBattery);`,
      },
    ],
    nest: 'A `ConflictException` or `BadRequestException` thrown by hand, with a message per service; nothing tells a missing move from a refused one.',
  },
  {
    id: 'events',
    level: 'build',
    principles: ['single-source'],
    label: 'Moves by their names: events',
    summary:
      "A screen speaks of what happens, not of where the document lands: a “Report damage” button on a rented bike and on an available one should not know that both lead to `in-repair`, and a state added between them later (`inspection`) should not change every screen. `events` gives moves a name, by the state they start from: `events: { 'report-damage': { available: 'in-repair', rented: 'in-repair' } }`. `machine.send({ event, from, doc, payload })` finds the target of the event from `from` and makes that move exactly as `transition` does, so its guard, hooks and action still run and a guard can still refuse it with `TransitionRefusedError` (`rent` on a flat bike names the guard `isCharged`). `listEvents(from)` answers the names that have a move from a state, guards not asked (the buttons of a state; `[]` for a final one). An event with no move from the document's state is `EventNotAllowedError` (`leyyo.flow.fsm.EventNotAllowedError`, a `ConflictError`, so `409`), with the params `machine`, `event` and `from`; nothing ran. Every event must name a move of the matrix: an event that names `a -> c` when the matrix has no such move is `leyyo.flow.fsm.invalid-machine` when the machine is made. Events are optional: a machine without them works by target states, and one with them still answers `transition` too.",
    examples: [
      {
        id: 'fsm-events',
        title: 'A damaged bike, a repair, and a screen that was not refreshed',
        intro:
          'A rider reports a loose brake mid-rental; the workshop fixes it and the bike leaves charged. Meanwhile a second tablet in the workshop still shows the old screen and sends “fix” again, for a bike that is back on the street.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-state.ts
import { defineNamespace } from '@leyyo/core';
import { EventNotAllowedError, stateMachines } from '@leyyo/flow-fsm';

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
  // what the buttons say; where each one leads stays in the matrix
  events: {
    rent: { available: 'rented' },
    'report-damage': { available: 'in-repair', rented: 'in-repair' },
    fix: { 'in-repair': 'available' },
  },
});

// src/fleet/workshop.service.ts
const bike: RentalBike = { id: 'b-17', batteryPercent: 60, rentals: [] };
out('buttons', bikeMachine.listEvents('rented'));

const damaged = await bikeMachine.send({ event: 'report-damage', from: 'rented', doc: bike });
const fixed = await bikeMachine.send({ event: 'fix', from: damaged.to, doc: damaged.doc });
out('fixed', { state: fixed.to, battery: fixed.doc.batteryPercent });

try {
  await bikeMachine.send({ event: 'fix', from: fixed.to, doc: fixed.doc }); // the stale tablet
} catch (e) {
  if (e instanceof EventNotAllowedError) out('message', e.message);
}`,
      },
    ],
    nest: 'NestJS has no state machine and so no events: an endpoint per action sets the status by hand. XState is built on events (`send({ type })`), with the state held by its interpreter rather than read from the record.',
  },
  {
    id: 'record',
    level: 'scale',
    principles: ['single-source'],
    label: 'The record it works on',
    summary:
      'Guards and `before` hooks read the document of the call; the action and the `after` hooks work on a copy, made once per move with `structuredClone` (or the spec’s `clone`). When any of them throws, the error reaches the caller and the document it read is untouched: there is never a half-changed record to save. Why a copy and not a frozen document: a copy is made once per move and nothing has to be frozen, while the types (`DeepReadonly`) keep guards and hooks from writing. `structuredClone` keeps plain data only: a class instance comes back as a plain object and a function in the document throws, so a machine over class instances gives `clone`. The machine holds no lock: with several pods, two requests can both read a bike as `available` and both be allowed to rent it. The store decides who wins: save the answer with the revision that was read (`repo.update(id, changes, { revision })` of `@leyyo/entity`), and the second write fails with `RevisionConflictError` (the bike stays rented, at revision 2), so the caller reads the record again and asks the machine again. That read, move and save is what `@leyyo/flow-entity` does for a record of an entity (see the state field of an entity below); the examples show what it does underneath.',
    examples: [
      {
        id: 'fsm-copy',
        title: 'The charger went offline halfway through a repair',
        intro:
          'The workshop’s charger dropped off the network while a bike was being booked in, after the action had already set the battery to 0. Nothing of that reached the bike: the action worked on a copy, and the copy went with the error.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/repair.service.ts
import { defineNamespace, ServiceUnavailableError } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

const repairs = stateMachines.define<BikeState, RentalBike>()({
  name: FQN.of('BikeRepair'),
  states: BikeStateItems,
  initial: 'available',
  actions: {
    drain: ({ doc }) => {
      doc.batteryPercent = 0; // the workshop drains a battery before testing it
      throw new ServiceUnavailableError('the charger is offline');
    },
  },
  transitions: { available: { 'in-repair': { action: 'drain' } } },
});

const bike: RentalBike = { id: 'b-17', batteryPercent: 80, rentals: [] };

try {
  await repairs.transition({ from: 'available', to: 'in-repair', doc: bike });
} catch (e) {
  out('error', (e as Error).message);
}
out('bike', bike);`,
      },
      {
        id: 'fsm-revision',
        title: 'Two riders, one bike, the same second',
        intro:
          'Two riders scanned b-17 at the same moment, and two pods each read it as available at revision 1. Both asked the machine, both were allowed. The database took the first write and refused the second, so only one rider got the bike.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.service.ts
import { defineLiteral, defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
import { RecordStoreHost } from '@leyyo/record';
import type { Stored } from '@leyyo/entity-types';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.fleet');

// leyyo-define:literal
const ITEMS = ['available', 'rented', 'in-repair', 'retired'] as const;
type BikeState = (typeof ITEMS)[number];
const BikeStateItems: readonly [BikeState, ...BikeState[]] = ITEMS;
defineLiteral([...BikeStateItems], FQN.of('BikeState'));

@Entity(FQN)
class Bike {
  @Field('string')
  id!: string;

  @Field(FQN.of('BikeState'))
  state!: BikeState;

  @Field('leyyo.core.Integer')
  batteryPercent!: number;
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

const app = await testKit.app({ classes: [RecordStoreHost], setup: () => void MemoryRecordStore.create().attach() }); // hide
const bikes = new BikeRepo();
const { id } = await bikes.insert({ state: bikeMachine.initial, batteryPercent: 80 });

/** One request: read the bike, ask the machine, save the answer on the revision that was read. */
async function rent(bike: Stored<Bike>): Promise<void> {
  const { to } = await bikeMachine.transition({ from: bike.state, to: 'rented', doc: bike });
  await bikes.update(id, { state: to }, { revision: bike._revision });
}

const readByPodA = await bikes.get(id);
const readByPodB = await bikes.get(id);

await rent(readByPodA);
try {
  await rent(readByPodB);
} catch (e) {
  // the answer for the second rider: read the bike again, it is rented now
  out('podB', (e as Error).name);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'A TypeORM `@VersionColumn()` with a hand-written check, or a pessimistic lock; the status rules and the concurrency are written together in each service.',
  },
  {
    id: 'hooks',
    level: 'scale',
    principles: ['solid-o'],
    label: 'Hooks, actions and events after a move',
    summary:
      'A move runs, in this order: its guard, the machine’s default `before` hook, the move’s `before` hook, its action on the copy, the move’s `after` hook, the default `after` hook (`defaults: { before, after }` run on every move, an audit line for one). The functions live in three pools, `guards`, `actions` and `hooks`, and a move names them, so one function serves many moves. Actions change the copy (`TransitionAction`); hooks read it (`TransitionHook`, read-only in its types) and stop the move by throwing. Every hook runs before the caller saves, so a hook is the wrong place for a side effect that must follow the save: a mail sent from an `after` hook goes out even when the save then fails on its revision. Such an effect is an event of the write: `events` on `repo.update` of `@leyyo/entity` puts it into the outbox in the transaction of the record, and the relay sends it after the commit (see the outbox page); a write refused on its revision leaves neither the record nor its event. A machine bound to an entity by `@leyyo/flow-entity` writes its moved event that way on every move, and a timeout’s `trigger` with it.',
    examples: [
      {
        id: 'fsm-order',
        title: 'An audit line around every move',
        intro:
          'The insurer asked who moved which bike when. One hook, named as the default of every move, writes the line before and after the action, so the `after` line already sees the rental the action added.',
        kind: 'run',
        code: `// src/fleet/bike-state.ts
import { defineNamespace, logger } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

const log = logger.named('velo.fleet.BikeAudit');

const bikeMachine = stateMachines.define<BikeState, RentalBike>()({
  name: FQN.of('BikeState'),
  states: BikeStateItems,
  initial: 'available',
  guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 },
  actions: {
    addRental: ({ doc, payload }) => void doc.rentals.push((payload as { customer: string }).customer),
  },
  hooks: {
    audit: ({ from, to, doc }) => log.info('bike move', { from, to, rentals: doc.rentals.length }),
  },
  defaults: { before: 'audit', after: 'audit' }, // every move, without naming it in each
  transitions: {
    available: { rented: { guard: 'isCharged', action: 'addRental' } },
    rented: { available: true },
  },
});

// src/rentals/rental.service.ts
const bike: RentalBike = { id: 'b-17', batteryPercent: 80, rentals: [] };
await bikeMachine.transition({ from: 'available', to: 'rented', doc: bike, payload: { customer: 'Aiko Tanaka' } });`,
      },
      {
        id: 'fsm-event',
        title: 'Telling the workshop a repair started, only if it really did',
        intro:
          'The parts team wants to hear when a repair ticket goes to `in-progress`. A hook would tell them even when the save then fails, so the event goes into the outbox with the record, in one transaction, beside the record event the store writes itself.',
        kind: 'run',
        logs: false,
        code: `// src/repair/ticket.service.ts
import { defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
import { ENTITY_OUTBOX_COLLECTION } from '@leyyo/entity/outbox';
import { RecordStoreHost, recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.repair');

// leyyo-define:literal
const ITEMS = ['open', 'in-progress', 'done'] as const;
type TicketState = (typeof ITEMS)[number];
const TicketStateItems: readonly [TicketState, ...TicketState[]] = ITEMS;

@Entity(FQN)
class Ticket {
  @Field('string')
  id!: string;

  @Field('string')
  state!: TicketState;

  @Field('string')
  bike!: string;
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

const app = await testKit.app({ classes: [RecordStoreHost], setup: () => void MemoryRecordStore.create().attach() }); // hide
const tickets = new TicketRepo();
const { id } = await tickets.insert({ state: ticketMachine.initial, bike: 'b-17' });

const ticket = await tickets.get(id);
const started = await ticketMachine.transition({ from: ticket.state, to: 'in-progress', doc: ticket });
// the record and its event are written together, or neither is
await tickets.update(id, { state: started.to }, {
  revision: 1,
  events: [{ topic: FQN.of('ticket-started'), data: { bike: ticket.bike, from: started.from } }],
});

// what the relay will send once the transaction is committed
const outbox = await recordStores.get().collection(ENTITY_OUTBOX_COLLECTION).find({ isConsistent: true });
const topics = outbox.map((r) => r.value['topic']);
out('topics', topics);
await app.stop(); // hide`,
      },
    ],
    nest: 'Code before and after the `save()` in each service, or entity subscribers of TypeORM, which run inside the transaction but cannot see the move; an event sent with `client.emit(...)` after the save is lost when the pod dies between them.',
  },
  {
    id: 'timeouts',
    level: 'scale',
    principles: ['single-source'],
    label: 'Timeouts: a state that lasts too long',
    summary:
      "Some moves belong to a time: a bike reserved and not picked up within two hours is free again. The machine says it as data, next to its moves: `timeouts: { reserved: { after: 'PT2H', to: 'available', trigger: 'velo.rental.reservation-lapsed' } }` (`MachineTimeouts`, one `StateTimeout` per state). `after` is an ISO 8601 duration of weeks, days, hours, minutes and seconds (`P3D`, `PT4H30M`, `PT1.5S`); years and months are refused, since their length depends on the calendar, and so is zero. It may also be a function of the document that gives such a duration or a number of milliseconds (one day for a bike with a full battery, three for a flat one). A timeout does at least one of three things: `to` makes that move of the matrix, with its guard, hooks and action like any move; `action` runs an action of the pool on a copy without a move (no guard, no hooks); `trigger` names an event topic (dotted lowercase kebab-case, never under `leyyo.`) to send once the change is saved. The machine schedules nothing and keeps no clock; on a record of an entity the wait is a delayed job, which survives restarts (see timeouts on a record). `findTimeout(state, doc)` answers the `DueTimeout` of a state for this document, `{ delayMs, to?, action?, trigger? }`, or `undefined` when the state has none; `fireTimeout({ state, doc, payload? })` does what the timeout says, on a copy (the bike that was read keeps its customer), and answers a `TimeoutResult`, the `{ from, to, doc }` of a move plus its `trigger` (for a timeout without `to`, `from` and `to` are the same state). A state without a timeout is the developer error `leyyo.flow.fsm.no-timeout`; a guard that refuses the timeout’s move is `TransitionRefusedError`, as in `transition`. `fireTimeout` does not check that the document is still in `state` or that the time has come: the caller does, and `@leyyo/flow-entity` below does both with one delayed job per record and state, tied to the record. A timeout is checked when the machine is made (a known state, a duration or a function in `after`, a move that starts from its state, an action of the pool, a topic, one of the three at least; `P1M` is refused), else `leyyo.flow.fsm.invalid-machine`; a function in `after` is asked only by `findTimeout`, and one that gives no positive duration is `leyyo.flow.fsm.invalid-timeout` then. Timeouts with a duration go into `toJSON()` and come back with `fromJson`; a function has no JSON form, so `toJSON()` of a machine with one is `leyyo.flow.fsm.not-serializable`. `extend` adds or changes timeouts by state, and `false` removes one (a machine whose only function timeout is removed goes to JSON again).",
    examples: [
      {
        id: 'fsm-timeouts',
        title: 'A reservation nobody picks up',
        intro:
          'Riders reserve a bike on the way to the station and some never arrive, so good bikes sat reserved all evening. Two hours after the reservation the bike is free again, the customer is let go, and the app hears about it.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/bike-state.ts
import { defineNamespace } from '@leyyo/core';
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
  },`,
)}

// src/rentals/reservation.service.ts
const bike: RentalBike = { id: 'b-17', batteryPercent: 80, customer: 'Aiko Tanaka' };

// when to come back: the caller schedules it, the machine keeps no clock
const due = bikeMachine.findTimeout('reserved', bike);
out('due', due);

// two hours later: the move to available, with its action
const lapsed = await bikeMachine.fireTimeout({ state: 'reserved', doc: bike });
out('lapsed', lapsed);`,
      },
      {
        id: 'fsm-timeouts-repair',
        title: 'A repair that takes too long',
        intro:
          'A bike that sits in the workshop for days is money standing still. A flat one gets three days, a charged one a day; then the fleet manager is told, and the bike stays where it is.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/bike-state.ts
import { defineNamespace } from '@leyyo/core';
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
    // a flat battery needs a new cell, which takes longer; no move, only the event
    'in-repair': { after: ({ batteryPercent }) => (batteryPercent < 20 ? 'P3D' : 'P1D'), trigger: 'velo.rental.repair-overdue' },
  },`,
)}

// src/fleet/workshop.service.ts
const flat: RentalBike = { id: 'b-4', batteryPercent: 5 };
out('delayMs', bikeMachine.findTimeout('in-repair', flat)?.delayMs);

const overdue = await bikeMachine.fireTimeout({ state: 'in-repair', doc: flat });
out('overdue', { state: overdue.to, trigger: overdue.trigger });`,
      },
    ],
    nest: 'A cron job that scans for records stuck in a state (`WHERE status = ... AND updated_at < now() - interval`), or a BullMQ delayed job added by hand next to the status change; XState’s `after` delays live in a running interpreter and are lost with the process.',
  },
  {
    id: 'entity',
    level: 'scale',
    principles: ['single-source', 'fail-fast'],
    label: 'A machine on the state field of an entity',
    summary:
      'The read, the move and the save of the sections above are the same in every service, so `@leyyo/flow-entity` does them for a record of `@leyyo/entity`. `entityMachines.bind(machine, { entity, field, topic? })` (`BindOptions`) gives an `EntityMachine`, with its `machine`, `entity`, `field` and `topic`. `create(input, options?)` inserts a record in the machine’s `initial` state, or in the state `input` gives, which must be one of the machine’s (`TransitionNotAllowedError` from `(new)` otherwise). `move(id, { to, payload?, revision? })` (`MoveInput`) and `send(id, { event, payload?, revision? })` (`SendInput`) read the record, ask the machine, and write in one write, on the revision that was read or on the `revision` the caller gives (the one its screen showed): the fields the action changed or deleted (the store’s `_` fields aside), the new state, and the moved event `{ id, from, to, event?, cause? }` (`MovedEventData`) in the outbox under the machine’s topic. The topic comes from the machine’s name, `velo.rental.BikeState` gives `velo.rental.bike-state.moved`; `topic` gives another, and a topic that is not dotted lowercase kebab-case or starts with `leyyo.` is `leyyo.flow.entity.invalid-topic` when the machine is bound. A write in between fails with `RevisionConflictError` of `@leyyo/entity` (a move sent on the revision of an older screen); a refusal of the machine (`TransitionNotAllowedError`, `TransitionRefusedError`, `EventNotAllowedError`) writes nothing. So that no endpoint can go around the machine, the repository calls `checkUpdate(next, current)` from its `beforeUpdate`: an `update` or `replace` that changes the field outside the machine is `StateChangeDeniedError` (`leyyo.flow.entity.StateChangeDeniedError`, a `ConflictError`, so `409`, with the params `entity`, `id`, `field`, `from` and `to`), while an update of its other fields goes through; the machine’s own writes pass. The repository is the application’s, so this is one line of its own. A machine name is bound once per process (`leyyo.flow.entity.duplicate`), since its timeout jobs find it by name. A record of an isolated entity (`isolation` in the options of its `@Entity`, a tenant for one) is bound the same way: the calls of a tenant read and write it in their isolation, and its timeouts run in it too (see timeouts on a record).',
    examples: [
      {
        id: 'fsm-entity',
        title: 'Reserved, then picked up, each saved with its event',
        intro:
          'The reservations service wrote the state, then the customer, then published an event, in three steps, and a crash between them once left a bike reserved for nobody. Now each move is one write with its moved event.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-bike.ts
import { defineLiteral, defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
import { ENTITY_OUTBOX_COLLECTION } from '@leyyo/entity/outbox';
import { RecordStoreHost, recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { entityMachines } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test'; // hide

${reservableOf('velo.rental', true)}

${rentalBikeOf()}

${reservableMachineOf('RentalBike')}

const bikes = entityMachines.bind(bikeMachine, { entity: RentalBike, field: 'state' });

const app = await testKit.app({ classes: [RecordStoreHost], setup: () => void MemoryRecordStore.create().attach() }); // hide
const repo = new RentalBikeRepo();

// src/rentals/reservation.service.ts
await bikes.create({ id: 'b-17', batteryPercent: 80 });
const reserved = await bikes.move('b-17', { to: 'reserved', payload: { customer: 'Aiko Tanaka' } });
out('customer', reserved.customer);

await bikes.send('b-17', { event: 'pick-up' });
const bike = await repo.get('b-17');
out('state', bike.state);

// what the other services will hear, in order
out('topic', bikes.topic);
const outbox = await recordStores.get().collection(ENTITY_OUTBOX_COLLECTION).find({ isConsistent: true });
const moves = outbox.map((r) => r.value).filter((e) => e['topic'] === bikes.topic).map((e) => e['data']);
out('moves', moves);
await app.stop(); // hide`,
      },
      {
        id: 'fsm-entity-patch',
        title: 'A PATCH that tried to skip the rules',
        intro:
          'The back-office has a generic “edit bike” form that sends whatever fields were changed. Someone set a rented bike to available with it, and the rider’s rental never ended. Now the repository refuses the state and still saves the battery.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.controller.ts
import { defineLiteral, defineNamespace, Field } from '@leyyo/core';
import { Entity, Repo } from '@leyyo/entity';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { entityMachines, StateChangeDeniedError } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test'; // hide

${reservableOf('velo.counter', true)}

${rentalBikeOf()}

${reservableMachineOf('RentalBike')}

const bikes = entityMachines.bind(bikeMachine, { entity: RentalBike, field: 'state' });

const app = await testKit.app({ classes: [RecordStoreHost], setup: () => void MemoryRecordStore.create().attach() }); // hide
const repo = new RentalBikeRepo();
await bikes.create({ id: 'b-17', batteryPercent: 80, state: 'rented' });

try {
  await repo.update('b-17', { state: 'available' }); // the form sent the state too
} catch (e) {
  if (e instanceof StateChangeDeniedError) out('message', e.message);
}

const bike = await repo.update('b-17', { batteryPercent: 60 });
out('battery', bike.batteryPercent);
await app.stop(); // hide`,
      },
    ],
    nest: 'A service method per move with a status check, a `@VersionColumn()` and an event publisher; nothing stops another endpoint, or a generic `PATCH`, from setting the status directly.',
  },
  {
    id: 'record-timeouts',
    level: 'scale',
    principles: ['separation-of-concerns'],
    label: 'Timeouts on a record',
    summary:
      "On a bound machine the timeouts run by themselves, as delayed jobs of `@leyyo/delayed-entity` (see the delayed jobs page), with no timer and no scanning job of the application’s: they wait in its database, survive restarts and deploys, and one pod claims each when it is due.\n\n**Scheduling a timeout.** When a record enters a state with a timeout (by `create`, `move`, `send` or another timeout), the bound machine schedules one job for that record and state, with the key `flow-timeout:{machine}:{id}:{state}` (on an isolated entity followed by the record’s isolation values, sorted by name and URI-encoded since 0.1.12, `flow-timeout:{machine}:{id}:{state}@tenant=velo`), tied to the record with `recordTies.of(Entity, id, { field, values: [state] })`; entering the same state again replaces its waiting job with a new time.\n\n**The check before the run.** Right before it runs, the record is read past the cache: one that left the state is skipped for good with `record-moved-on` (or `record-trashed`, `record-removed`) and nothing changes, so a pick-up that wins the race is never undone. The job of a state the record left is never cancelled, whether the new state has a timeout or not: it waits until it is due and is skipped then; checking at the last moment is what makes the race safe, a cancel could itself come too late.\n\n**A failed move and a fired timeout.** The job of the new state is scheduled before the move is written, so a move whose write fails (a `RevisionConflictError` because another write came in between, a refusal of the repository’s `beforeUpdate`) leaves the record with the job of the state it is still in, and the job of the state it never reached is skipped as moved on when due: a pick-up sent on the revision of an old screen fails, the reservation still lapses on time, and a day later the job of the rental that never started is skipped. Otherwise the job fires the timeout on the record it read: the move or the action is saved like any move, on that revision, with `cause: 'timeout'` in the moved event and the `trigger` as a second outbox event `{ id, state }` of the same write, so a timeout that is not saved sends nothing.\n\n**Guards, repeats and retries.** A guard that refuses the timeout’s move changes nothing and is logged. A timeout fires once each time the record enters its state; entering it again schedules it again. Like every delayed job it runs at least once: a pod that dies holding it gives it to another, and the check before the run makes the second try a skip once the first saved its move.\n\n**The store and the bound machines.** The application attaches a store of `@leyyo/delayed` (`DelayedRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/delayed-records`), and every process that runs delayed jobs binds the machines: a job of a machine this process did not bind fails its try with `leyyo.flow.entity.unknown-machine`. `delayedJobs.hook({ finished })` hears each run and each skip with its reason.\n\n**Isolated entities.** A record of an isolated entity has no call of its tenant when its job runs, so the job carries the record’s isolation values (from `ref` of its repository) in its data and in its tie: the check before the run reads the record in them, and the move is made inside `entityContext.runIn(isolation, ...)` of `@leyyo/entity` (2.0.41 or later, which `@leyyo/flow-entity` 0.1.10 asks for), so the timeout moves the record of its own tenant and no other. Its isolation is part of the job’s key too, so two tenants that hold a record with the same id in the same state have a job each and both lapse (since `@leyyo/flow-entity` 0.1.11; before, the second job replaced the first, and only one of them lapsed).",
    examples: [
      {
        id: 'fsm-record-timeout',
        title: 'Two reservations at the same station: one lapses, one is picked up',
        intro:
          'Friday evening, two riders reserve bikes at the central station. One arrives and rides off; the other never shows up. Nobody has to remember either of them: three hours later the forgotten bike is available again with its customer gone, the picked-up one is left alone, and a day later the rental still out is reported overdue. `runDue` with a later time stands for the runner of the delayed jobs, which a pod runs every second.',
        kind: 'run',
        code: `// src/rentals/bike-state.ts
import { defineLiteral, defineNamespace, Field } from '@leyyo/core';
import { delayedJobs, type DelayedJobFinished } from '@leyyo/delayed';
import { DelayedRecords } from '@leyyo/delayed-records';
import { Entity, Repo } from '@leyyo/entity';
import { ENTITY_OUTBOX_COLLECTION } from '@leyyo/entity/outbox';
import { RecordStoreHost, recordStores } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { entityMachines } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test'; // hide

${reservableOf('velo.booking', true)}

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

// src/main.ts: the jobs wait in the service's own database
const finished: Partial<DelayedJobFinished>[] = []; // what the jobs dashboard shows
function attachStores(): void {
  MemoryRecordStore.create().attach(); // hide
  // in production: PostgresRecordStore.create().database('main').attach(), and core.schema makes the collections
  DelayedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach(); // next to the bikes, on the same record store
  delayedJobs.hook({ finished: ({ key, outcome, reason }) => void finished.push({ key, outcome, reason }) });
}
const app = await testKit.app({ classes: [RecordStoreHost], setup: attachStores }); // hide
const repo = new RentalBikeRepo();
// hide-start
const hoursLater = (hours: number): Date => new Date(Date.now() + hours * 3_600_000);
const settle = async (jobs: number): Promise<void> => {
  for (let wait = 0; wait < 400 && finished.length < jobs; wait++) await new Promise((resolve) => setTimeout(resolve, 5));
};
// hide-end

// src/rentals/reservation.service.ts
await bikes.create({ id: 'b-17', batteryPercent: 80 });
await bikes.move('b-17', { to: 'reserved', payload: { customer: 'Aiko Tanaka' } });
await bikes.create({ id: 'b-21', batteryPercent: 80 });
await bikes.move('b-21', { to: 'reserved', payload: { customer: 'Lior Ben-David' } });
await bikes.send('b-21', { event: 'pick-up' });

await delayedJobs.runDue(hoursLater(3));
await settle(2); // hide
const lapsed = await repo.get('b-17');
out('b-17', { state: lapsed.state, customer: lapsed.customer });

await delayedJobs.runDue(hoursLater(25));
await settle(3); // hide
const outbox = await recordStores.get().collection(ENTITY_OUTBOX_COLLECTION).find({ isConsistent: true });
const timeoutEvents = outbox.map((r) => r.value).filter((e) => String(e['topic']).endsWith('-lapsed') || String(e['topic']).endsWith('-overdue'));
out('events', timeoutEvents.map((e) => ({ topic: e['topic'], data: e['data'] })));
out('skipped', finished.filter((job) => job.outcome === 'skipped'));
await app.stop(); // hide`,
      },
      {
        id: 'fsm-isolated-timeout',
        title: 'Two companies, one bike id, two reservations that lapse',
        intro:
          'Velo rents its platform to other bike companies, and each keeps its own bikes, so the same bike id is a record in each. Both companies hold their b-17; two hours later each hold lapses in a delayed job of its own, keyed with its company, though no call of either company is running then. `tenant` stands for the company of the call, which the security layer sets.',
        kind: 'run',
        code: `// src/holds/hold.ts
import { defineNamespace, Field } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { Entity, entityContext, Repo } from '@leyyo/entity';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { entityMachines } from '@leyyo/flow-entity';
import { stateMachines } from '@leyyo/flow-fsm';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.tenants');
type HoldState = 'free' | 'held';

@Entity(FQN, { isolation: ['tenant'] }) // every company sees only its own holds
class Hold {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  state!: HoldState;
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
let finishedJobs = 0; // hide

// src/main.ts
let tenant: string | undefined;
function attachStores(): void {
  MemoryRecordStore.create().attach(); // hide
  entityContext.use({ client: () => 'rental', user: () => 'mina', isolation: { tenant: () => tenant } });
  delayedJobs.attachMemory(); // in production: DelayedRecords.create().configure({ store: 'main' }).attach()
  delayedJobs.hook({ finished: () => void finishedJobs++ }); // hide
}
const app = await testKit.app({ classes: [RecordStoreHost], setup: attachStores }); // hide
const repo = new HoldRepo();

// src/holds/hold.service.ts: one call from each company
tenant = 'velo';
await holds.create({ id: 'b-17' });
await holds.move('b-17', { to: 'held' });
tenant = 'bike-co';
await holds.create({ id: 'b-17' });
await holds.move('b-17', { to: 'held' });

// later, on a pod with no call of either company
tenant = undefined;
await delayedJobs.runDue(new Date(Date.now() + 3 * 3_600_000));
for (let wait = 0; wait < 400 && finishedJobs < 2; wait++) await new Promise((resolve) => setTimeout(resolve, 5)); // hide

const stateAt = (company: string) => entityContext.runIn({ tenant: company }, async () => (await repo.find('b-17'))?.state);
out('velo', await stateAt('velo'));
out('bike-co', await stateAt('bike-co'));
await app.stop(); // hide`,
      },
    ],
    nest: 'A BullMQ delayed job added next to the status change, with a check of the status in its processor written by hand, or a cron job that scans for stale records; nothing ties the job to the record.',
  },
  {
    id: 'checked',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Checked when it is made',
    summary:
      'Every machine is checked when it is made, by `define`, by `extend` and by `fromJson` alike: a name, states that are non-empty strings given once, an `initial` among them, moves between known states and never from a state to itself, rules with only `guard`, `before`, `action` and `after`, every name a rule or `defaults` gives found in its pool (`the guard isCharged of the move available -> rented is missing`), every event naming a move of the matrix from a known state (`the event retire moves rented -> retired, which is not a move`), and every timeout naming a known state, a duration or a function, and a move, an action or a topic (see timeouts). A problem is the developer error `leyyo.flow.fsm.invalid-machine`, thrown at import where the machine is defined, with the machine’s name and the `problem` in its params: the service does not start, rather than failing on the first rider who presses the button. The types catch most of it first: a move can only name a function the spec gives (`NoInfer`). That is why `define` takes two calls, `define<State, Doc>()({ ... })`: once one type argument is given, TypeScript infers none of the others, so the first call takes the state and the document and the second lets the names of the functions be inferred from the spec. A list of states with a value twice still compiles, so it is the one a developer meets at run time.',
    examples: [
      {
        id: 'fsm-invalid',
        title: 'A state pasted twice',
        intro:
          'A merge left `available` twice in the list of states. The compiler was happy; the service stopped at start with a line that says what is wrong, before any rider saw it.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-state.ts
import { defineNamespace, DeveloperError } from '@leyyo/core';
import { stateMachines } from '@leyyo/flow-fsm';

${bikeOf()}

try {
  stateMachines.define<BikeState, RentalBike>()({
    name: FQN.of('BikeState'),
    states: ['available', 'rented', 'available'],
    initial: 'available',
    transitions: { available: { rented: true }, rented: { available: true } },
  });
} catch (e) {
  // in the app nobody catches this: the import fails and the pod does not start
  if (e instanceof DeveloperError) out('message', e.message);
}`,
      },
    ],
    nest: 'Nothing checks a hand-written map of targets; XState checks its config in TypeScript when its typegen or `setup()` is used, and at run time only when a transition is taken.',
  },
  {
    id: 'documents',
    level: 'scale',
    principles: ['single-source'],
    label: 'A state field in the API documents',
    summary:
      "A client that shows the buttons of a record needs the moves too, not only the list of states. `@IsState(() => bikeMachine)` of `@leyyo/flow-fsm` on a DTO field says the field holds the state of that machine; a function gives a machine defined after the class (`IsStateOptions`, a machine or a function that gives it; the machine as `MachineOfField`). As a validator it checks only that the value is one of the machine’s states (`Must be a state of velo.partners.BikeState`); whether a move is allowed stays the machine’s. For the documents of `@leyyo/doc` it gives two named properties: `json-schema` keeps the field’s `enum` and adds the machine’s name, `x-leyyo: { stateMachine: 'velo.partners.BikeState' }`, and `state-machine` gives the machine as `toJSON()` writes it without its name, guards, actions and hooks by name only. The OpenAPI document writes that machine once, keyed by its name, under `components` as `x-leyyo.stateMachines`, whichever side (the request or the answer) and however many fields use it; the AsyncAPI document does the same under its `components`, and a plain schema of `schemaOf` at its root. A document without such a field has no block. Two different machines under one name are the developer error `leyyo.core.contract.name-clash`. `stateMachines.findByField(cls, field)` gives the machine a field names, `undefined` for a field without the rule. It is information, not validation: the document shows every move the machine has, and the guards decide at run time which of them a record may take now (`listAllowed`).",
    examples: [
      {
        id: 'fsm-openapi',
        title: 'The partner app asks which buttons a bike can have',
        intro:
          'A partner builds its own fleet screen on the bikes API and asked which states follow which, since the `enum` of the field only lists them. Nobody writes that table for them: the field names its machine, and the OpenAPI document carries the machine once. The machine is the one of the first section, named `velo.partners.BikeState` here.',
        kind: 'run',
        logs: false,
        code: `// src/partners/bike.api.ts
import { defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { IsState, stateMachines } from '@leyyo/flow-fsm';
import { OpenApiProvider } from '@leyyo/doc-openapi';

${hiddenMachineOf('velo.partners')}
@Fqn('velo.partners.Bike')
class BikeDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @IsState(() => bikeMachine)
  @Field('leyyo.core.PlainText')
  state!: BikeState;
}
@Fqn('velo.partners.BikeId')
class BikeIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@HttpApi('/bikes')
class BikeApi {
  @Get('/:bikeId')
  @Input(BikeIdDto)
  @Output(BikeDto)
  one(input: BikeIdDto): Promise<BikeDto> {
    return contract(input);
  }
}
// src/partners/bike.controller.ts
@Controller()
class BikeController extends BikeApi {}

// scripts/print-openapi.ts
const openapi = OpenApiProvider.create('partners').doc({ title: 'Partners', version: '1.0.0' }).attach();
const doc = openapi.document([BikeController]) as Record<string, any>;

// the field: its states, and the name of its machine
out('the state field', doc.components.schemas['velo.partners.Bike'].properties.state);
// the machine, once for the whole document
out('components.x-leyyo.stateMachines', doc.components['x-leyyo'].stateMachines);

// the same machine, from the class
out('findByField', stateMachines.findByField(BikeDto, 'state') === bikeMachine);`,
      },
    ],
    nest: '`@ApiProperty({ enum: BikeState })` lists the values; the moves are a table in a wiki, or an `x-` extension written by hand next to the service code and kept in step by hand.',
  },
  {
    id: 'testing',
    level: 'scale',
    label: 'Testing a machine',
    summary:
      'A machine is a pure function of its input, so it is tested without an application, a store or a mock: build the document, call `transition`, check the answer and that the input is unchanged. A refusal is checked by its class (`TransitionNotAllowedError`, `TransitionRefusedError`) and its params, never by its message, since the message is a text that may be translated or reworded. `testTool.rejectionOf` of `@leyyo/core/testing` gives the error of a promise that must fail. `listAllowed` checks a whole state at once. A test that wants to see the order of the functions gives hooks that push into an array. The record and its revision are tested where the caller saves, with the memory record store, as above.',
    examples: [
      {
        id: 'fsm-test',
        title: 'The tests of the bike machine',
        intro:
          'This is the one place on the page with test code, since it is what the section is about: `test/bike-state.test.ts`, with `node:assert`. The machine is the one of the first section; the output lists the tests that passed.',
        kind: 'run',
        logs: false,
        code: `// test/bike-state.test.ts
import { strict as assert } from 'node:assert';
import { defineNamespace } from '@leyyo/core'; // hide
import { testTool } from '@leyyo/core/testing';
import { stateMachines, TransitionRefusedError } from '@leyyo/flow-fsm';

// hide-start
const passed: string[] = [];
const test = async (name: string, body: () => Promise<void>): Promise<void> => {
  await body();
  passed.push(name);
};
// hide-end
${hiddenMachineOf()}
const bike = (batteryPercent = 80): RentalBike => ({ id: 'b-17', batteryPercent, rentals: [] });

await test('rents onto a copy', async () => {
  const input = bike();
  const { doc } = await bikeMachine.transition({ from: 'available', to: 'rented', doc: input, payload: { customer: 'Aiko Tanaka' } });
  assert.deepEqual(doc.rentals, ['Aiko Tanaka']);
  assert.deepEqual(input, bike());
});

await test('refuses a flat bike', async () => {
  const error = await testTool.rejectionOf(bikeMachine.transition({ from: 'available', to: 'rented', doc: bike(5) }));
  assert.ok(error instanceof TransitionRefusedError);
  assert.equal(error.params['guard'], 'isCharged');
});

await test('lists the moves of a flat bike', async () => {
  assert.deepEqual(await bikeMachine.listAllowed('available', bike(5)), ['in-repair', 'retired']);
});
out('passed', passed); // hide`,
      },
    ],
    nest: 'Unit tests of the service methods that hold the `if`s, with the repository mocked; XState machines are tested through its interpreter or `getNextSnapshot`.',
  },
  {
    id: 'extend',
    level: 'extend',
    principles: ['solid-o'],
    label: 'A machine that extends another',
    summary:
      "The shop sells retired rental bikes: its machine is the fleet’s with a `for-sale` state, a price guard, and without the move `available -> retired`. `bikeMachine.extend<ShopBike>()({ ... })` makes a new machine and leaves the fleet’s as it is. The extension gives a new `name`, the states it adds, functions it adds (one of the same name replaces the base’s), and the moves it adds or changes; the moves of a state are merged with the base’s target by target, and `false` removes one. `initial`, `defaults` and `clone` change only when given, and the base’s functions still run on the new machine (its `in-repair -> available` still charges the bike to 100). `events` merge the same way, by the state a move starts from: an extension adds events or moves to an event, and `{ 'report-damage': { rented: false } }` takes one event’s move away. `timeouts` are replaced by state, and `{ reserved: false }` removes one. The document type may grow (`ShopBike extends RentalBike`), so the base’s functions still fit. Like `define`, it takes two calls, for the same reason, and the new machine is checked like any other: a guard of the base that a removed move named does not matter, a missing one does. Why extend rather than copy: the shared moves are written once, so a change to the fleet’s rules reaches the shop’s machine where they agree.",
    examples: [
      {
        id: 'fsm-extend',
        title: 'The shop sells the bikes the fleet retires',
        intro:
          'The shop wanted the fleet’s rules plus a sale, and the first draft was a copy of the fleet’s machine with three lines changed. A month later the fleet raised its charge limit and the copy did not. Now the shop’s machine extends the fleet’s; a retired bike without a price cannot go on sale.',
        kind: 'run',
        logs: false,
        code: `// src/shop/shop-bike-state.ts
import { defineNamespace } from '@leyyo/core'; // hide
import { stateMachines } from '@leyyo/flow-fsm'; // hide

${hiddenMachineOf()}
const SHOP = defineNamespace('velo.shop');

interface ShopBike extends RentalBike {
  priceEur: number;
}

const shopMachine = bikeMachine.extend<ShopBike>()({
  name: SHOP.of('BikeState'),
  states: ['for-sale'],
  guards: { hasPrice: ({ doc }) => doc.priceEur > 0 },
  transitions: {
    available: { retired: false }, // the shop retires a bike only after a repair
    'in-repair': { retired: true },
    retired: { 'for-sale': { guard: 'hasPrice' } },
    'for-sale': { available: true },
  },
  events: { 'put-on-sale': { retired: 'for-sale' } },
});

// the fleet's machine is as it was
out('fleet', bikeMachine.listTargets('available'));
out('shop', shopMachine.listTargets('available'));

const bike: ShopBike = { id: 'b-3', batteryPercent: 10, rentals: [], priceEur: 0 };
out('buttons', shopMachine.listEvents('retired'));

const canSell = await shopMachine.isAllowed({ from: 'retired', to: 'for-sale', doc: bike });
out('canSell', canSell);`,
      },
    ],
    nest: 'A copy of the enum and the `if`s in the second service; XState has `machine.provide(...)` to swap implementations, not to add or remove states.',
  },
  {
    id: 'json',
    level: 'extend',
    principles: ['separation-of-concerns'],
    label: 'A machine kept as JSON',
    summary:
      'When an administrator sets the moves of a document type and they are kept in a database, the code holds only the functions. `machine.toJSON()` gives `StateMachineJson`: the name, the states, `initial`, the default hooks by name, the moves (`true` for a plain one and the names of the functions for a rule), and the `events` and `timeouts` when there are any (so `JSON.stringify(machine)` works too, and a machine read back answers `send` by its events). Why the functions stay in the code: a function has no JSON form, and the flow engine draws the same line for its blueprints, since code kept in a database would run on the server without review. A timeout whose `after` is a function has no JSON form: `toJSON()` of such a machine is `leyyo.flow.fsm.not-serializable`, so a machine kept as JSON gives its durations as text. `stateMachines.fromJson(json, { guards, actions, hooks, clone })` (`MachineJsonFunctions`) makes the machine again from the JSON and the functions it names, checked as strictly as a spec: JSON that names a function the caller did not give, a state it does not list or a rule that is neither `true` nor an object is `leyyo.flow.fsm.invalid-machine` when the machine is made, at start, not on the first move. The JSON gives names only, so the types of `fromJson<State, Doc>` know the states and the document but not which functions exist; the check at creation does that.',
    examples: [
      {
        id: 'fsm-json',
        title: 'Moves an administrator can change without a deploy',
        intro:
          'Each city runs its fleet a little differently, and the operations team wanted to change the moves without waiting for a release. The moves go into the database as JSON; the guards and actions stay in the code, and the JSON names them.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-state.store.ts
import { defineNamespace } from '@leyyo/core'; // hide
import { stateMachines, type MachineJsonFunctions, type StateMachineJson } from '@leyyo/flow-fsm';

${hiddenMachineOf()}
// what the admin screen saves
const stored = JSON.stringify(bikeMachine);
out('stored', JSON.parse(stored));

// at start: the JSON from the database, the functions from the code
const functions: MachineJsonFunctions<BikeState, RentalBike> = {
  guards: { isCharged: ({ doc }) => doc.batteryPercent >= 20 },
  actions: {
    addRental: ({ doc, payload }) => void doc.rentals.push((payload as { customer: string }).customer),
    charge: ({ doc }) => void (doc.batteryPercent = 100),
  },
};
const restored = stateMachines.fromJson<BikeState, RentalBike>(JSON.parse(stored) as StateMachineJson, functions);

const bike: RentalBike = { id: 'b-3', batteryPercent: 10, rentals: [] };
const repaired = await restored.transition({ from: 'in-repair', to: 'available', doc: bike });
out('battery', repaired.doc.batteryPercent);`,
      },
      {
        id: 'fsm-json-invalid',
        title: 'An edit that names a guard the code lacks',
        intro:
          'An administrator in Rotterdam added an inspection before a retired bike may go back to the workshop, naming a guard `isInspected` that nobody had written yet. The service refuses the JSON at start, with the reason, instead of failing on the first bike that takes that move.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-state.store.ts
import { defineNamespace, DeveloperError } from '@leyyo/core';
import { stateMachines, type MachineJsonFunctions, type StateMachineJson } from '@leyyo/flow-fsm';

${bikeOf()}

const stored: StateMachineJson = {
  name: FQN.of('BikeState'),
  states: ['available', 'rented', 'in-repair', 'retired'],
  initial: 'available',
  transitions: {
    available: { rented: true, 'in-repair': true },
    rented: { available: true },
    'in-repair': { available: true },
    retired: { 'in-repair': { guard: 'isInspected' } },
  },
};
const functions: MachineJsonFunctions<BikeState, RentalBike> = {};

try {
  stateMachines.fromJson<BikeState, RentalBike>(stored, functions);
} catch (e) {
  if (e instanceof DeveloperError) out('problem', e.params['problem']);
}`,
      },
    ],
    nest: 'XState machines are JSON-like configs with `implementations` given apart, the same split; a hand-written switch cannot be kept in a database.',
  },
  {
    id: 'flows',
    level: 'extend',
    principles: ['separation-of-concerns'],
    label: 'Machines, sagas and the flow engine',
    summary:
      'Which one to pick: a machine when one record moves from status to status inside one service (a bike, a repair ticket); a saga when a process spans several services and a failed step must undo the ones before it (a rental that reserves, charges and unlocks); the flow engine when a process has branches, loops, waits for days or signals, and people who are not developers draw and change it. A machine moves one record, and `@leyyo/flow-entity` saves its moves and runs its timeouts on the record. A saga of `@leyyo/flow-saga`, in the same repository (leyyo/flow-mono), carries a process over several services: its steps are commands, it keeps its own run record with a lease, and it undoes completed steps when a later one fails (see the outbox and sagas page). They meet where a saga step’s command handler moves a record with a bound machine, whose moved event other services hear. The flow engine (`@leyyo/flow-engine`, see the flow engine page) runs a flow as a process of steps with branches, loops, waits and signals, in one record per run with its revision and lease, taken over by another process when its own stops. Its runs are system records of `@leyyo/flow-records` (`recordsRunStore()`, since 2026-12-02; `entityRunStore` and `FlowRunRecord` of `@leyyo/flow-entity` are removed), on the same record store. `@leyyo/flow-entity` serves it too: `entityBlueprintStore()` keeps its blueprints as entity records (`FlowBlueprintRecord`) beside the records the machines move, and `delayedDelayer` wakes its waits with delayed jobs, as the timeouts of a machine are. What they share lives in `@leyyo/flow`: `FlowHost`, one recovery loop for the runs of the engine and of the sagas, and the contracts of the delayer, which wakes the waits and deadlines of both, and of the queue that spreads the engine’s runs over pods. The engine dogfoods the machines: `flowBlueprints` of `@leyyo/flow-entity` moves the versions of flows between `draft`, `published` and `archived` with the machine `leyyo.flow.entity.BlueprintLife` (`draft` to `published`, `published` to `archived` and back), so archiving a draft or publishing twice is its `TransitionNotAllowedError`, and a published version never changes (`BlueprintPublishedError`); the flow engine page shows it, with the human tasks that `entityTaskStore()` keeps beside the runs.',
    examples: [],
    nest: 'NestJS has `@nestjs/cqrs` sagas (RxJS streams mapping events to commands, with no state) and no flow engine; teams add Temporal, Camunda or BullMQ flows beside it.',
  },
];

/** The exported types of `@leyyo/flow-fsm`, for the table of the page. */
export const STATE_MACHINES_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'stateMachines',
    does: '`define<State, Doc>()(spec)`, `fromJson(json, functions)` and `findByField(cls, field)`; its type is `StateMachines`',
  },
  {
    name: 'IsState',
    does: 'the validator of a DTO field that holds the state of a machine, `@IsState(() => machine)` (`IsStateOptions`: a `MachineOfField`, the `name`, `states` and `toJSON` of a machine, or a function that gives it); names the machine in the API documents',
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
