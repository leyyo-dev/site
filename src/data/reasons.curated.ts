/**
 * The page of setups that run with a reason (`/setup-reasons/`): the rule `prd.12` of leyyo, "Not
 * preferred is not forbidden: a reason". A setup leyyo does not prefer (a memory store outside
 * development and test, a connection without TLS, a transport trusted without a check) runs when
 * the developer states why, by an option or a variable, and is refused at the start without one.
 * Each example's code is run as it is by `npm run examples:generate reasons`
 * (`commands/examples.cjs`), each in a process of its own (`isolate`); its outputs go into
 * `reasons.generated.json`. The examples use the memory check of `@leyyo/lock`; every other check
 * of the kind takes the same option and variable and answers the same way.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const SOURCE =
  'the leyyo rule prd.12; lock-mono workspaces/base/README.md and src/locks.ts; outbox-mono workspaces/base/README.md "The memory outbox"';

/** Starts the locks in an environment and answers what happened: refused, or the warnings. */
const START_OF = `const startOf = async (environment: string, env: Record<string, string>, setup: () => void) => {
  try {
    const app = await testKit.app({ classes: [LockHost], config: { DEPLOY_ENV: environment, ...env }, setup });
    const warnings = app.logs
      .filter((line) => JSON.stringify(line).includes('leyyo.lock.memory'))
      .map((line) => {
        const e = line.error as { code?: string; params?: { reason?: string } } | undefined;
        return { level: line.level, code: e?.code, reason: e?.params?.reason };
      });
    await app.stop();
    return { started: true, warnings };
  } catch (e) {
    const error = e as { code?: string; params?: { fix?: string } };
    return { started: false, code: error.code, fix: error.params?.fix?.split('\\n').slice(0, 2) };
  }
};`;

export const REASONS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'rule',
    level: 'build',
    principles: ['secure-by-default', 'fail-fast'],
    label: 'Not preferred is not forbidden',
    summary:
      "Some setups work but are not what leyyo recommends: a memory store outside development and test (every pod holds its own copy), a connection without TLS, a transport trusted without a check, a memory outbox on an edge host. leyyo neither refuses them outright nor lets them run silently. Without a reason such a setup is a developer error at the start that names the setup and what it risks; with a reason it runs, and the start logs it once with the reason, so whoever reads the logs sees the choice and why. `development` and `test` need no reason. The reason is a text that is not empty; leyyo reads it and never judges it. A small application of one pod is never pushed into the full setup: the `fix` of the error leads with the one line that states a reason (`LOCK_MEMORY_REASON='one pod'`) and names the preferred setup second. What has no honest use, corrupts data or breaks another rule stays refused without a reason.",
    examples: [],
    nest: 'Nothing of the kind: an in-memory store or a plain connection runs wherever it is configured, and nothing at the start says so.',
  },
  {
    id: 'two-forms',
    level: 'build',
    principles: ['secure-by-default'],
    label: 'Two forms of one reason',
    summary:
      "Every such check takes the reason in two forms, always both: an option of the setup (`memory: { reason: 'one pod' }` to `attachMemory`, `insecure: { reason }` to a connection) and an environment variable `<AREA>_<SETUP>_REASON` (`LOCK_MEMORY_REASON`, `SQL_POSTGRES_INSECURE_REASON`). The first that is not blank wins: the option, then the variable. A blank option (an empty string, spaces) never hides the variable, so a deploy can state a reason the code left empty. A store that no start checked (one made by the first call, in a process that never starts its host) is checked at its first use, and each store is checked and logged once. The refusal and the warning carry a `hint` that says what the setup risks.",
    examples: [
      {
        id: 'reasons-lock',
        title: 'The station kiosk runs one pod, and says so',
        intro:
          'The kiosk service of a station runs on one pod, so its locks may live in memory. In production the start refuses that until the team states why. The reason can come from the code or from the deploy; a blank one in the code does not hide the deploy’s.',
        source: SOURCE,
        kind: 'run',
        code: `// src/main.ts
import { LockHost, locks } from '@leyyo/lock';
import { testKit } from '@leyyo/test'; // hide

${START_OF} // hide
out('production, no reason', await startOf('production', {}, () => {
  locks.attachMemory();
}));

out('the reason in the code', await startOf('production', {}, () => {
  locks.attachMemory('main', { memory: { reason: 'one pod per station' } });
}));

// A blank reason in the code; the deploy sets LOCK_MEMORY_REASON.
out('the reason in the deploy', await startOf('production', { LOCK_MEMORY_REASON: 'one pod per station' }, () => {
  locks.attachMemory('main', { memory: { reason: ' ' } });
}));

out('development', await startOf('development', {}, () => {
  locks.attachMemory();
}));`,
      },
    ],
    nest: 'No counterpart: a NestJS module takes its options as they are, and a missing Redis or database is found when the first pod disagrees with the second.',
  },
  {
    id: 'families',
    level: 'scale',
    label: 'The three families',
    summary:
      'Checks of one kind are named and worded alike in every package, so one search finds them all. A memory store: the error key ends in `memory-refused`, the variable in `_MEMORY_REASON`, the warning of a stated reason in `memory.exception`. A connection without TLS: the variable ends in `_INSECURE_REASON`; the drivers that open a Redis connection of their own (the Redis drivers of pubsub, search, timeseries and vector, and the BullMQ driver of the queues) take it too, falling back to the cache connection’s (`PUBSUB_REDIS_INSECURE_REASON`, else `CACHE_REDIS_INSECURE_REASON`; for BullMQ `QUEUE_BULLMQ_INSECURE_REASON`, else `CACHE_IOREDIS_INSECURE_REASON`). A transport trusted without a check: `TRANSPORT_TRUSTED_REASON`; a blank `insecure.reason` on a trusted host of the core transport takes it. A new check of a kind that exists follows its siblings.',
    examples: [],
    nest: 'No counterpart.',
  },
  {
    id: 'edge',
    level: 'scale',
    label: 'A memory outbox on an edge host',
    summary:
      'Under `isolateBackgroundWorkHost` (an edge or function host) the relays of `@leyyo/outbox` are tick-only (`outboxes.isTickOnly`): they run no loop and hold no listener, and their messages go at the ticks of the `scheduled` handler. A memory outbox there runs by the same one reason, `OUTBOX_MEMORY_REASON` or `memory: { reason }`. It has a second risk: its messages wait for a tick of the same isolate, and an isolate the platform ends before that tick loses them. The refusal and the warning name that risk and carry `isTickOnly: true` in their params. A second tick of an outbox beside a running one sends nothing.',
    examples: [],
    nest: 'No counterpart.',
  },
  {
    id: 'extend',
    level: 'extend',
    label: 'A check of your own',
    summary:
      'A package of your own that offers a setup of the kind follows the same rule: in `development` and `test` a developer warning; elsewhere the first non-blank of its option and its variable `<AREA>_<SETUP>_REASON`; without one a `DeveloperError` with a key that ends like its siblings’, a `hint` of the risk and a `fix` that leads with the one line of the variable; with one a warning that carries the reason, once per store, at the start or at its first use, whichever comes first. The memory check of `locks` (`@leyyo/lock`) is a short example to read.',
    examples: [],
    nest: 'No counterpart.',
  },
];
