import type { GlossaryTerm } from '../glossary.terms';

/** Workflows, state machines, sagas, the outbox, delayed and scheduled work, resilience. */
export const FLOW_TERMS: readonly GlossaryTerm[] = [
  {
    term: 'state machine',
    meaning:
      'The states a record can be in and the moves allowed between them, declared once: a forbidden move is refused.',
    href: '/state-machines/#machine',
    aliases: ['FSM', 'finite state machine'],
  },
  {
    term: 'state',
    meaning: 'Where a record is in its life: `available`, `rented`, `in-repair`.',
    href: '/state-machines/#machine',
  },
  {
    term: 'transition',
    meaning: 'A move from one state to another, with its guard and its action.',
    href: '/state-machines/#moves',
    aliases: ['move'],
  },
  {
    term: 'guard (state machine)',
    meaning: 'A condition a move needs: a bike below 20 % is not rented.',
    href: '/state-machines/#guards',
  },
  {
    term: 'action (state machine)',
    meaning: 'What a move does to the record: add the rental, charge the battery.',
    href: '/state-machines/#moves',
  },
  {
    term: 'initial state',
    meaning: 'The state a new record starts in.',
    href: '/state-machines/#machine',
  },
  {
    term: 'final state',
    meaning: 'A state nothing leaves: `retired`.',
    href: '/state-machines/#machine',
    aliases: ['terminal state'],
  },
  {
    term: 'state timeout',
    meaning: 'A move that happens on its own when a record stays too long in a state.',
    href: '/state-machines/#timeouts',
  },
  {
    term: 'workflow',
    meaning: 'Steps of a business process run in order, with waits, branches and people in them.',
    href: '/flow-engine/',
    aliases: ['flow'],
  },
  {
    term: 'flow engine',
    meaning:
      'leyyo’s runner of flows declared as data (JSON blueprints), drawn in an editor, run step by step.',
    href: '/flow-engine/',
  },
  {
    term: 'blueprint (flow)',
    meaning: 'The JSON a flow is declared in: its nodes, ports and connections, versioned.',
    href: '/flow-engine/#blueprints',
  },
  {
    term: 'node',
    meaning: 'One step of a flow: a task, a decision, a wait, a call.',
    href: '/flow-engine/#tasks',
  },
  {
    term: 'port',
    meaning: 'Where a node’s connection leaves or arrives.',
    href: '/flow-engine/#ports',
  },
  {
    term: 'run',
    meaning: 'One execution of a flow or a job, with its state and history.',
    href: '/flow-engine/#running',
  },
  {
    term: 'human task',
    meaning: 'A step of a flow that waits for a person to do something: approve, fill in, decide.',
    href: '/flow-engine/#tasks',
    aliases: ['user task'],
  },
  {
    term: 'escalation',
    meaning: 'A task that waits too long goes to someone else or reminds its owner.',
    href: '/flow-engine/#tasks',
  },
  {
    term: 'signal',
    meaning: 'An outside event that a waiting run continues on (`order-paid`).',
    href: '/flow-engine/#waits',
  },
  {
    term: 'saga',
    meaning:
      'A flow over several services, each step with its own transaction and an undo step, since no transaction spans services.',
    href: '/outbox-sagas/#saga',
  },
  {
    term: 'compensation',
    meaning: 'The step that undoes a finished step when a later one fails, run in reverse order.',
    href: '/outbox-sagas/#compensation',
  },
  {
    term: 'orchestrator',
    meaning: 'The coordinator of a saga that runs each step and its compensation.',
    href: '/outbox-sagas/#saga',
  },
  {
    term: 'outbox',
    meaning:
      'Events written in the record’s transaction and sent afterwards, so the record and its event never part.',
    href: '/outbox-sagas/#outbox',
    aliases: ['transactional outbox'],
  },
  {
    term: 'relay',
    meaning:
      'The worker that sends the outbox’s events and deletes each one, claiming them so pods do not send one twice.',
    href: '/outbox-sagas/#relay',
  },
  {
    term: 'catch-up subscription',
    meaning:
      'A second way to a topic: a consumer that cannot listen reads the records by date from the producer’s change feed, from a little before the last date it kept (two records can share a date, a transaction may commit late), and stops once it listens again.',
    href: '/outbox-sagas/',
  },
  {
    term: 'change feed',
    meaning:
      'An endpoint that answers what changed by date, oldest first, with removed records marked as removed.',
    href: '/outbox-sagas/',
  },
  {
    term: 'dual write',
    meaning:
      'Writing to two systems one after the other; sooner or later one happens without the other.',
    href: '/outbox-sagas/#outbox',
  },
  {
    term: 'claim',
    meaning:
      'Marking a run, an event or a job as taken by one pod, so another does not take it too.',
    href: '/delayed-jobs/#running',
  },
  {
    term: 'Temporal',
    meaning:
      'A workflow server that keeps a run’s state and replays its code; leyyo’s sagas can run on it.',
    href: '/outbox-sagas/#temporal',
  },
  {
    term: 'delayed job',
    meaning:
      'Work to run later (a reminder in three days), stored so a restart loses nothing, claimed so one pod runs it.',
    href: '/delayed-jobs/#job',
  },
  {
    term: 'park',
    meaning: 'Setting a delayed job aside after its last try, to be looked at.',
    href: '/delayed-jobs/#retries',
  },
  {
    term: 'cron',
    meaning: 'A time pattern (`*/15 * * * *`) that runs a job again and again.',
    href: '/scheduler/',
    aliases: ['cron expression', 'scheduled job'],
  },
  {
    term: 'scheduler',
    meaning:
      'Runs jobs on their patterns, once per tick across all pods, with a record of each run.',
    href: '/scheduler/',
  },
  {
    term: 'missed run',
    meaning: 'A tick that passed while no pod was up; caught up or skipped as the job says.',
    href: '/scheduler/',
  },
  {
    term: 'overlap',
    meaning:
      'A run that starts while the previous run of the same job still runs; leyyo forbids it unless the job allows it.',
    href: '/scheduler/',
  },
  {
    term: 'retry',
    meaning:
      'Trying a failed call again after a growing wait; only for errors that may pass and calls safe to send twice.',
    href: '/resilience/#retry',
  },
  {
    term: 'backoff',
    meaning: 'The growing wait between retries.',
    href: '/resilience/#delays',
    aliases: ['exponential backoff'],
  },
  {
    term: 'jitter',
    meaning:
      'A random part of a retry wait, so clients that failed together do not come back together.',
    href: '/resilience/#delays',
    aliases: ['full jitter'],
  },
  {
    term: 'circuit breaker',
    meaning:
      'Stops calling a service that keeps failing: calls fail at once for a while, then trial calls decide whether to close it.',
    href: '/resilience/#circuit',
  },
  {
    term: 'closed / open / half-open',
    meaning:
      'The states of a circuit: calls go through; calls fail at once; a few trial calls test the service.',
    href: '/resilience/#circuit-states',
  },
  {
    term: 'bulkhead',
    meaning:
      'Separate limits for separate parts, so one that floods does not take the others down.',
    href: '/resilience/',
  },
  {
    term: 'fallback',
    meaning: 'What a call answers when the real answer can not be had: a cached value, a default.',
    href: '/principles/#graceful-degradation',
  },
  {
    term: 'timeout',
    meaning:
      'The longest a call may take; after it the caller stops waiting and the work is told to stop.',
    href: '/handlers/#time',
  },
  {
    term: 'abort signal',
    meaning:
      'The JavaScript `AbortSignal` that tells running work to stop: a timeout, a cancel, the shutdown.',
    href: '/resilience/#abort',
    aliases: ['AbortSignal', 'cancellation'],
  },
  {
    term: 'Retry-After',
    meaning: 'The header a service answers with to say when to try again.',
    href: '/resilience/#retry',
  },
];
