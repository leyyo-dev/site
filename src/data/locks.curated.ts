/**
 * The distributed locks page (`/locks/`), in four parts: what it is (the packages, the members, the
 * errors, the settings); one pod at a time, taking and releasing a lock, work longer than a lease;
 * a lost lock and the fence token, the clock of the store, choosing a store, a holder that died;
 * testing; a store of your own. The examples run on the memory store of `@leyyo/lock`, on
 * `@leyyo/lock-records` over `MemoryRecordStore` of `@leyyo/record/testing` and on
 * `@leyyo/sql-sqlite` in memory (nothing to install). Each example's code is run as it is by
 * `npm run examples:generate locks` (`commands/examples.cjs`), each in a process of its own (the
 * stores of `locks` are one set per process); its outputs go into `locks.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each; lines of the test harness end with `// hide`. Edge cases and misuse errors are told in
 * the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The log lines of the application, under the code (hidden). */
const LOGS = `for (const line of app.logs) if (line.logger.startsWith('velo.')) out(\`log line (\${line.level})\`, { ...line, time: undefined }); // hide`;

export const LOCKS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'why',
    principles: ['12f-8'],
    level: 'build',
    label: 'One pod at a time',
    summary:
      "A service runs on several pods, and some work must run on one of them at a time: the nightly invoice run, the relay of an outbox, a migration, the last bike of a station that two desks rent at once. A lock is a lease on a key that every pod asks the same store for: one holder at a time, a lease that ends by itself when its holder dies, and a **fence**, a number that rises with every holder. The application attaches the store once in `main.ts`, `LockRecords.create().configure({ store: 'main' }).attach()`, under a name (`main` by default; a taken name is `leyyo.lock.name-taken`). Without an attached `main` the first lock makes a memory one: in `development` and `test` with the developer warning `leyyo.lock.memory`, elsewhere refused (`leyyo.lock.memory-refused`) unless a reason is given (`LOCK_MEMORY_REASON`), since every pod would hold its own locks. `LockHost` opens the store when the application is ready and stops the renewals at shutdown. `tryAcquire(key, { leaseMs })` answers the lease, or `undefined` when another holder has the key, so a pod that came second skips the work instead of waiting. Leyyo’s own packages hold such locks too: on the records store the scheduler keeps a job that cannot overlap apart with the lock `scheduler:running:<job>`, taken after the run’s claim and renewed every beat, so a service with such jobs attaches a lock store even when its own code never calls `locks`. A key names the thing the lock guards, 1 to 191 characters (`leyyo.lock.invalid-key`): `billing:nightly-invoices`, `bike:b-17`. Why not a `SELECT ... FOR UPDATE`: it holds a transaction and a connection for as long as the work runs, and gives no fence; why not Redlock: it gives no fence either, and measures the lease with the clock of every pod. The packages are experimental (0.1.0): no stability promise yet.",
    examples: [
      {
        id: 'locks-nightly',
        title: 'The nightly invoices, sent once with three pods',
        intro:
          'Billing scales to three pods at night, and the cron of each one fires at 02:00. The first week every rider got three invoices. Now the run takes a lock first, and the pods that come second leave it to the one that holds it. The memory store of `@leyyo/lock` stands for the records store here.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { LockHost } from '@leyyo/lock'; // hide
import { locks } from '@leyyo/lock';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: LockRecords.create().configure({ store: 'main' }).attach();
const app = await testKit.app({ classes: [LockHost], setup: () => { locks.attachMemory('main', { memory: { reason: 'an example' } }); } }); // hide
const log = logger.named('velo.billing');

// src/billing/nightly-invoices.job.ts: every pod runs it at 02:00
async function sendNightlyInvoices(pod: string): Promise<void> {
  const lease = await locks.tryAcquire('billing:nightly-invoices', { leaseMs: 60_000 });
  if (lease === undefined) {
    log.info('another pod sends the invoices tonight', { pod });
    return;
  }
  try {
    log.info('invoices sent', { pod, fence: lease.fence });
  } finally {
    await locks.release(lease);
  }
}

await Promise.all(['pod-a', 'pod-b', 'pod-c'].map((pod) => sendNightlyInvoices(pod))); // hide
await app.stop(); // hide
${LOGS}`,
      },
    ],
    nest: '`@nestjs/locks` (1.0): leased locks with fencing tokens and loss signals over a pluggable store, and `@OnOneInstance()` for a scheduled job; before it, Redlock or `SELECT ... FOR UPDATE` by hand, or a hand-written lease per job.',
  },
  {
    id: 'acquire',
    principles: ['fail-fast'],
    level: 'build',
    label: 'Taking and releasing a lock',
    summary:
      '`acquire(key, { leaseMs, waitMs })` takes the lock, waiting up to `waitMs` for it to come free (0 by default: one try), trying again every `retryMs` of `LockSettings` (100 ms); when another holder kept it for the whole wait it throws `LockHeldError` (423, params `key` and `waitMs`). The lease holds `leaseMs` (`LockSettings.leaseMs`, 30 s by default), counted by the clock of the store. `check(lease)` asks the store whether the lease still holds the key, right before a step that must not run without it; `renew(lease, leaseMs?)` holds it longer from now; `release(lease)` frees it. `renew`, `check` and `release` of a lease that ended or that another holder took throw `LockLostError` (409, params `key` and `fence`). Release a lock in a `finally`, so a failed step never keeps a key until its lease ends. Times are whole milliseconds (`leyyo.lock.invalid-time`), and a lease is the object `locks` gave: a copy is `leyyo.lock.foreign-lease`, since only the original knows its deadline and its renewal.',
    examples: [
      {
        id: 'locks-last-bike',
        title: 'Two desks, the last bike at Moda',
        intro:
          'On a sunny Saturday the Moda station had one bike left, and two desks rented it in the same second: two riders, one bike. Now a desk takes the lock of the bike before it writes the rental, and waits at most half a second for the other desk.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { LockHost } from '@leyyo/lock'; // hide
import { LockHeldError, locks } from '@leyyo/lock';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts: LockRecords.create().configure({ store: 'main' }).attach();
const app = await testKit.app({ classes: [LockHost], setup: () => { locks.attachMemory('main', { memory: { reason: 'an example' } }); } }); // hide
const log = logger.named('velo.rentals');

// src/rentals/rental.service.ts
const lease = await locks.acquire('bike:b-17', { leaseMs: 10_000, waitMs: 500 }); // desk 1
try {
  // desk 2 asks while desk 1 writes the rental
  await locks.acquire('bike:b-17', { leaseMs: 10_000, waitMs: 500 }).catch((e: unknown) => {
    if (e instanceof LockHeldError) out('desk 2', e.message); // the route answers 423
  });
  await locks.check(lease); // still mine?
  log.info('rental written', { bike: 'b-17', desk: 1, fence: lease.fence });
} finally {
  await locks.release(lease);
}
await app.stop(); // hide
${LOGS}`,
      },
    ],
    nest: 'A leased lock of `@nestjs/locks`; without it, a `SELECT ... FOR UPDATE` inside a transaction, which holds a connection while the desk works, or a Redlock call.',
  },
  {
    id: 'long-work',
    principles: ['timeouts'],
    level: 'build',
    label: 'Work longer than a lease',
    summary:
      'A short lease frees the key soon after a holder died; long work must then keep it alive. `keepAlive(lease, everyMs?)` renews the lease every third of it until it is released or the returned function is called; when a renewal finds the lock lost, or the lease ends before a renewal got through, it aborts `lease.signal` with a `LockLostError` and logs a warning, so the work stops at its next step. A renewal that fails for another reason (the store is slow) is tried again at the next round. `withLock(key, work, options)` does it all: acquire, keepAlive, the work, release; `renewEveryMs` sets the wait between renewals. Its result is the work’s; when the work threw, `withLock` releases and throws the work’s own error (a lost lock is then only logged), and when the work ended but the lock was lost while it ran, it throws `LockLostError`, because that work may have overlapped with the next holder’s.',
    examples: [
      {
        id: 'locks-long-work',
        title: 'The outbox relay, longer than one lease',
        intro:
          'One pod at a time relays the outbox of billing to the ledger, in batches. A relay after a busy evening takes longer than its lease, so the lock is renewed while it runs, and the relay stops at the next batch if the lock was lost. The lease is short here so the example runs in a second.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { LockHost } from '@leyyo/lock'; // hide
import { locks } from '@leyyo/lock';
import { testKit } from '@leyyo/test'; // hide
import { setTimeout as sleep } from 'node:timers/promises';

// src/main.ts: LockRecords.create().configure({ store: 'main' }).attach();
const app = await testKit.app({ classes: [LockHost], setup: () => { locks.attachMemory('main', { memory: { reason: 'an example' } }); } }); // hide
const log = logger.named('velo.billing');
const pending = Array.from({ length: 8 }, (_, i) => \`batch-\${i + 1}\`); // hide

// src/billing/outbox-relay.ts
const relayed = await locks.withLock(
  'relay:outbox',
  async (lease) => {
    let count = 0;
    for (const batch of pending) {
      if (lease.signal.aborted) break; // the lock was lost: stop
      await sleep(100); // ledger.append(batch, { fence: lease.fence })
      count++;
    }
    return count;
  },
  { leaseMs: 300 }, // renewed every 100 ms
);
log.info('outbox relayed', { batches: relayed });
await app.stop(); // hide
${LOGS}`,
      },
    ],
    nest: '`@nestjs/locks` signals a lost lock; around Redlock, a renewal timer written by hand on its `extend`, and nothing that tells the work it lost the lock.',
  },
  {
    id: 'fence',
    principles: ['defense-in-depth'],
    level: 'scale',
    label: 'A lost lock and the fence token',
    summary:
      'A lease can end while its holder still works: a long pause of the garbage collector, a network split, a pod that froze. Another pod then takes the key, and two of them write. A lock alone cannot stop the first one, since a frozen pod does not know it was frozen; only the resource can. Every acquire gives the key a new fence, above every fence it had, also after a release (the record of the key keeps its last fence; Redis counts the time of the server). The work hands `lease.fence` to what it writes, and the resource refuses a fence below the highest it took: a `WHERE fence <= ?` on the row, a conditional write, a version header. The lock decides who works; the fence keeps a stale holder from writing. `withLock` then throws `LockLostError` at the release, so the caller knows its work may have overlapped with the next holder’s.',
    examples: [
      {
        id: 'locks-fence',
        title: 'A pod that froze while it closed an invoice',
        intro:
          'Pod A took the lock of invoice 42 and froze for forty seconds in a long garbage collection, past its lease of thirty. Pod B took the key and closed the invoice. Then pod A woke up and went on as if nothing happened. The row keeps the highest fence that wrote it, so pod A’s late write lands nowhere. The fake clock of `@leyyo/lock-testing` stands for the forty seconds, and pod B runs in the same process (hidden).',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { LockHost } from '@leyyo/lock'; // hide
import { LockLostError, locks } from '@leyyo/lock';
import { fakeLockClock } from '@leyyo/lock-testing'; // hide
import { SqlHost } from '@leyyo/sql'; // hide
import { sqls } from '@leyyo/sql';
import { SqlSqlite } from '@leyyo/sql-sqlite'; // hide
import { testKit } from '@leyyo/test'; // hide

const clock = fakeLockClock(); // hide
// src/main.ts: LockRecords.create().configure({ store: 'main' }).attach();
const app = await testKit.app({ classes: [LockHost, SqlHost], setup: () => { locks.attachMemory('main', { clock, memory: { reason: 'an example' } }); SqlSqlite.create().configure({ file: ':memory:' }).attach(); } }); // hide
const db = sqls.get();
await db.execute('CREATE TABLE invoices (id TEXT PRIMARY KEY, closed_by TEXT, fence INTEGER NOT NULL)'); // hide
await db.execute("INSERT INTO invoices VALUES ('42', NULL, 0)"); // hide
const log = logger.named('velo.billing');

// src/billing/close-invoice.ts
async function closeInvoice(pod: string, id: string): Promise<void> {
  await locks.withLock(\`invoice:\${id}\`, async (lease) => {
    if (pod === 'pod-a') { clock.advance(40_000); await closeInvoice('pod-b', id); } // hide
    const { affected } = await db.execute(
      'UPDATE invoices SET closed_by = ?, fence = ? WHERE id = ? AND fence <= ?',
      [pod, lease.fence, id, lease.fence],
    );
    if (affected === 0) log.warn('a newer holder closed the invoice; nothing written', { pod, fence: lease.fence });
    else log.info('invoice closed', { pod, fence: lease.fence });
  }, { leaseMs: 30_000 });
}

try {
  await closeInvoice('pod-a', '42');
} catch (e) {
  if (e instanceof LockLostError) out('pod A', e.message); // its work may have overlapped with pod B's
}
await app.stop(); // hide
${LOGS}`,
      },
    ],
    nest: '`@nestjs/locks` gives a fencing token; Redlock gives none: a holder that paused past its lease still writes after the next holder started.',
  },
  {
    id: 'clocks',
    principles: ['single-source'],
    level: 'scale',
    label: 'The store’s clock',
    summary:
      'A lease is measured by the clock of the store, never by the clock of the pod that asked: two pods whose clocks differ by a minute still agree on when a lease ended, and a pod with a fast clock never takes a key early. The records store takes the time of the record store (`now()` of `@leyyo/record`): the database’s own on PostgreSQL, MySQL, SQL Server and Oracle, `localTime` of MongoDB, `NOW_MILLIS()` of Couchbase, `GetCurrentTimestamp()` of Cosmos DB, the server time of a write on Firestore, so SQL and document databases follow one rule. It reads that clock at most every `clockRefreshMs` (10 s) and adds the offset to the pod’s clock in between, so a lock costs no extra round trip for the time; `clockRefreshMs: 0` reads it on every call. A step of the pod’s wall clock inside that window shifts its time until the next read, and the fence still refuses the stale holder’s writes. DynamoDB has no server time to read: there the clock is the pod’s, so the pods need synchronized clocks (NTP, as on AWS) and leases longer than their skew. ClickHouse has no clock at all, and a records store on it stops the start (`leyyo.record.store.no-capability`). The Redis store lets Redis end the key (`SET NX PX`). On top, `locks` counts each lease on the process’s monotonic clock from the moment it sent the acquire or the renewal, and refuses `renew` and `check` once that passed, without asking the store: the store’s lease starts later, so the holder always gives up first.',
    examples: [
      {
        id: 'locks-clocks',
        title: 'A test that ends a lease without waiting for it',
        intro:
          'The tests of the nightly run must see a lease end, and nobody wants a test that sleeps thirty seconds. The memory store takes a fake clock as its own, as a real store reads the database’s: moving that clock ends the lease in the store, and the next pod takes the key with a higher fence.',
        kind: 'run',
        logs: false,
        code: `import { locks } from '@leyyo/lock';
import { fakeLockClock } from '@leyyo/lock-testing';
import { testKit } from '@leyyo/test'; // hide

// test/billing/nightly-invoices.test.ts
const clock = fakeLockClock();
const app = await testKit.app({ classes: [] }); // hide
locks.attachMemory('main', { clock }); // the test's own store, on a clock it moves

const first = await locks.tryAcquire('billing:nightly-invoices'); // a lease of 30 s
out('while it holds', await locks.tryAcquire('billing:nightly-invoices')); // → undefined

clock.advance(31_000); // the store's clock: the lease ended
const second = await locks.tryAcquire('billing:nightly-invoices');
out('fences', { first: first?.fence, second: second?.fence });
await app.stop(); // hide`,
      },
    ],
    nest: 'The lease of a hand-written lock usually compares `Date.now()` of each pod with a time another pod wrote.',
  },
  {
    id: 'stores',
    principles: ['solid-d', 'inversion-of-control'],
    level: 'scale',
    label: 'Choosing a store',
    summary:
      "The application attaches each store with the setup of its package, on what it already has, under a name (`main` by default). `LockRecords.create(name?).configure({ store, collection?, clockRefreshMs?, shouldCreateCollections? }).attach()` of `@leyyo/lock-records` keeps one record per key in the collection `lock.leases` of the record store it names, written `leyyo_lock_leases` (the prefix is `RECORD_TABLE_PREFIX` of `@leyyo/record`); `shouldCreateCollections: true` makes it at `open` in every environment, the same option as of `SchedulerRecords`, for a service that makes its own tables (in staging and production it is otherwise checked at `open`, and a missing one stops the start with `leyyo.record.missing-collection`): PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore or DynamoDB, whichever the entities of the service live in, with no driver of its own. A record holds `{ fence, heldUntil }`, and every change is a write at the revision it read, so of many pods one writes and the others read the key again (three times at most) or give up. A release sets `heldUntil` to 0 and keeps the record, so the next fence is above every fence the key had. Why on the record store rather than a table per database: one lease rule and one clock rule on every database the service runs on, and the store’s own clock wherever the database has one (above). `LockCache.create(name?).configure({ cache }).attach()` of `@leyyo/lock-cache` (`cache` is a name in cache, a DI token or the connection itself) takes the key with `SET NX PX` in a script on a Redis connection of `@leyyo/cache-redis` or `@leyyo/cache-ioredis`, a single server or a cluster; memory and Memcached run no scripts (`leyyo.lock.cache.unsupported-driver`). Why Redis is fine here although it is only a cache that may run without disk: a restart that loses the locks only frees a key early, the next holder’s fence counts the time of the server and is above the lost holder’s, so a fenced resource refuses the old holder, which learns it at its next renewal. It is not safe when the server’s clock may go back across a restart, or when a lock must outlive a restart of its store; those locks belong in the records store. `locks.acquire`, `tryAcquire` and `withLock` use `main`; `locks.get('audit')` gives the locks of another store, and `renew`, `release`, `check` and `keepAlive` of `locks` go to the store that gave the lease. Another name never attached is `leyyo.lock.unknown`, a name that is not kebab-case `leyyo.lock.invalid-name`; a setup configured twice or attached without `configure` is `leyyo.lock.{records|cache}.configured` / `.not-configured`. The collection is made by `leyyo run core.schema` in the deploy: by the step `lock`, and by `records.lock.main`, the step the record layer adds for every record collection (the system records of the entity page); whichever runs second finds it made. In development and test the start makes it, and so does a start wherever `LOCK_SCHEMA_ON_START=true` (or `SCHEMA_ON_START=true`, for every package) says so; `false` keeps a start from making it, in development too, both in `LockHost` and in `open` of the records store. A records store whose record store is not attached stops the start (`leyyo.record.store.not-found`), and so does one on a store without a clock, ClickHouse (`leyyo.record.store.no-capability`), and one whose collection is missing, where the record layer can ask the database (`leyyo.record.missing-collection`, the system records of the entity page).",
    examples: [
      {
        id: 'locks-stores-schema',
        title: 'What the schema step makes, before the deploy',
        intro:
          'Billing moves its locks to the PostgreSQL its invoices already live in, and DevOps asks what the deploy will create in the database. The plan of the schema step answers it; here on the memory record store, which takes the same collection.',
        kind: 'run',
        logs: false,
        code: `import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { locks } from '@leyyo/lock';
import { LockRecords } from '@leyyo/lock-records';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
const app = await testKit.app({ classes: [RecordStoreHost], setup: () => { // hide
MemoryRecordStore.create().attach(); // hide
// PostgresRecordStore.create().database('main').attach(); the record store of the invoices
LockRecords.create().configure({ store: 'main' }).attach();
} }); // hide

// leyyo run core.schema --dry-run
out('lock', await locks.planSchema());
await app.stop(); // hide`,
      },
      {
        id: 'locks-stores-setup',
        title: 'The two stores, attached in main.ts',
        intro: 'One of them, on what the service has already.',
        kind: 'code',
        code: `// src/main.ts
import { LockCache } from '@leyyo/lock-cache';
import { LockRecords } from '@leyyo/lock-records';

// on the record store 'main' the repositories already use
LockRecords.create().configure({ store: 'main' }).attach();

// or on a Redis connection of @leyyo/cache
LockCache.create().configure({ cache: 'main' }).attach();`,
      },
    ],
    nest: 'The pluggable store of `@nestjs/locks`; else Redlock on Redis, or a table and its statements written by hand per service.',
  },
  {
    id: 'dead-holder',
    principles: ['timeouts'],
    level: 'scale',
    label: 'A holder that died',
    summary:
      'A pod can die while it holds a lock: killed in a deploy, out of memory, its node gone. Nobody releases its key, and nobody has to notice the death: the key stays held until its lease ends by the store’s clock, and the next pod that asks takes it with a higher fence. That is why a lease is short and renewed (`keepAlive`, every third of it) rather than long: a live holder never lets it end, and a dead one frees its key at most one lease after its last renewal. On the records store this is the same on SQL and document databases, since both read the time of the record store.',
    examples: [
      {
        id: 'locks-dead-holder',
        title: 'A pod that died with the lock of the photo sync',
        intro:
          'The station photos are synced to the bucket by one pod at a time, and the locks live in the MongoDB the fleet service already keeps its bikes in. The pod that held the lock was killed in a deploy. The next pod finds the key held, and takes it once the lease passed by MongoDB’s clock. The memory record store stands for MongoDB, with a clock moved by hand (hidden).',
        kind: 'run',
        logs: false,
        code: `import { RecordStoreHost } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { LockHost } from '@leyyo/lock'; // hide
import { locks } from '@leyyo/lock';
import { LockRecords } from '@leyyo/lock-records'; // hide
import { fakeLockClock } from '@leyyo/lock-testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const mongoClock = fakeLockClock(Date.now()); // hide
// src/main.ts: LockRecords.create().configure({ store: 'main' }).attach();
const app = await testKit.app({ classes: [RecordStoreHost, LockHost], setup: () => { MemoryRecordStore.create().clock(() => mongoClock.now()).attach(); LockRecords.create().configure({ store: 'main', clockRefreshMs: 0 }).attach(); } }); // hide
const sync = { leaseMs: 30_000 };
await locks.tryAcquire('fleet:photo-sync', sync); // the pod that was killed in the deploy

// src/fleet/photo-sync.ts, on the next pod
out('right after', await locks.tryAcquire('fleet:photo-sync', sync)); // → undefined: still held
mongoClock.advance(30_000); // a lease later, by the store's clock
const lease = await locks.tryAcquire('fleet:photo-sync', sync);
out('a lease later', { fence: lease?.fence });
await app.stop(); // hide`,
      },
    ],
    nest: 'A lease that compares the clocks of two pods in a row or a document, or a lock that waits for someone to delete it.',
  },
  {
    id: 'testing',
    principles: ['fail-fast'],
    level: 'build',
    label: 'Testing with @leyyo/lock-testing',
    summary:
      "`@leyyo/lock-testing` is a dev dependency of tests only: a fake clock and the shared tests every lock store passes. The memory store is in `@leyyo/lock` (`locks.attachMemory()`, `memoryLockStore()`): it holds the locks of one process, never for an application of several pods, since each pod would hold its own. `fakeLockClock(start?)` moves only with `advance(ms)`, so a lease ends in a test without waiting for it; the memory store takes it (`locks.attachMemory('main', { clock })`). The main entry needs no Vitest, so a script or the test kit of an application can take the fake clock; `lockStoreSuite` under `@leyyo/lock-testing/suite` is the shared suite every store passes (below). Between tests, `testResets.$testRun()` of `@leyyo/core` forgets the stores of `locks`, so each test attaches its own.",
    examples: [
      {
        id: 'locks-testing',
        title: 'The desk that came second gets a 423',
        intro:
          'The rentals team tests what the second desk sees when another holds the bike, and that the bike is free again once the first desk’s lease ended, without a real database or a real wait.',
        kind: 'run',
        logs: false,
        code: `import { LockHeldError, locks } from '@leyyo/lock';
import { fakeLockClock } from '@leyyo/lock-testing';
import { testKit } from '@leyyo/test'; // hide

// test/rentals/rent-bike.test.ts
const clock = fakeLockClock();
const app = await testKit.app({ classes: [] }); // hide
locks.attachMemory('main', { clock }); // the test's own store, on a clock it moves

await locks.acquire('bike:b-17', { leaseMs: 10_000 }); // desk 1, which never released
const second = await locks.acquire('bike:b-17').catch((e: unknown) => e);
out('desk 2', second instanceof LockHeldError); // → true

clock.advance(10_000);
out('after the lease', (await locks.acquire('bike:b-17')).fence); // → 2
await app.stop(); // hide`,
      },
    ],
    nest: 'A Redis in a container for every test of a lock, or a mock of Redlock.',
  },
  {
    id: 'own-store',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A store of your own',
    summary:
      'A store the platform has none for (etcd, ZooKeeper, a cloud lock service) implements `LockStore` of `@leyyo/lock`, and the application attaches it with `locks.attach(name, store)`: `name` for the logs, `open()` (resolves what it is plugged into, once, before the first use), `acquire(key, leaseMs)` (the new fence, or `undefined` when another holder has the key), `renew(key, fence, leaseMs)` and `release(key, fence)` (`false` when the fence no longer holds the key; a release keeps the fence of the key), `holder(key)` (the fence that holds the key now), and, when it has a table or a collection of its own, `planSchema()` and `applySchema()` for the schema step. Every method is atomic for its key across pods, every fence is above every fence the key had, and a lease is measured by the clock of the store; a store with no clock it can read takes a `LockClock` (`now()` in milliseconds, only differences count) and measures with it, as the memory store does. A store on a database the record stores already reach needs none of this: `@leyyo/lock-records` is such a store, a few calls on the system records of `@leyyo/record`. `locks` gives it the rest: the waits, the renewal loop, the deadline on the monotonic clock, the errors and the lifecycle. `lockStoreSuite(name, create, { leaseMs? })` of `@leyyo/lock-testing/suite` is the suite every store passes: acquire, contention, expiry by the clock of the store, renew, release, stale fences refused, many acquirers with one winner, rising fences. `create` gives `{ store, advance? }`; without `advance` the suite waits real time, with leases of 600 ms.',
    examples: [
      {
        id: 'locks-own-store',
        title: 'The shape of a store',
        intro:
          'Velo’s parent company keeps its coordination in etcd, and the platform team wants the locks there too. What the store writes; the memory store of `@leyyo/lock` is a complete one to read.',
        kind: 'code',
        code: `// src/etcd-lock-store.ts
import { locks, type LockStore } from '@leyyo/lock';

class EtcdLockStore implements LockStore {
  readonly name = 'etcd:main';
  async open(): Promise<void> { /* resolve the client, check it */ }
  async acquire(key: string, leaseMs: number): Promise<number | undefined> {
    // in one transaction: free or ended by etcd's lease? then the next fence, else undefined
  }
  async renew(key: string, fence: number, leaseMs: number): Promise<boolean> { /* only while fence holds it */ }
  async release(key: string, fence: number): Promise<boolean> { /* free it, keep the fence */ }
  async holder(key: string): Promise<number | undefined> { /* the fence that holds it now */ }
}

// src/main.ts
locks.attach('main', new EtcdLockStore());

// test/etcd-lock-store.test.ts: the tests every store passes
lockStoreSuite('etcd', async () => ({ store: await openedEtcdStore() }));`,
      },
    ],
    nest: 'A lock of your own beside Redlock, with nothing in common with it.',
  },
];

/** What `locks` offers. */
export const LOCKS_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'attach(name, store)',
    does: 'adds a store of your own under a name; the setups of the store packages (`LockRecords`, `LockCache`) call it',
  },
  {
    member: 'attachMemory(name?, { clock?, memory? })',
    does: 'adds a memory store; outside `development` and `test` it needs `memory: { reason }` or `LOCK_MEMORY_REASON`',
  },
  {
    member: 'get(name?)',
    does: 'the locks of a store, `main` by default; another name never attached is `leyyo.lock.unknown`',
  },
  {
    member: 'acquire(key, { leaseMs, waitMs })',
    does: 'the lease; waits up to `waitMs` (0 by default), else `LockHeldError`',
  },
  {
    member: 'tryAcquire(key, { leaseMs })',
    does: 'the lease, or `undefined` when the key is held',
  },
  {
    member: 'renew(lease, leaseMs?)',
    does: 'holds it `leaseMs` longer from now; `LockLostError` when it was lost',
  },
  { member: 'release(lease)', does: 'frees it; `LockLostError` when another holder took it since' },
  {
    member: 'check(lease)',
    does: '`LockLostError` unless the store still names this fence as the holder',
  },
  {
    member: 'keepAlive(lease, everyMs?)',
    does: 'renews every third of the lease until released; aborts `lease.signal` when lost',
  },
  {
    member: 'withLock(key, work, { leaseMs, waitMs, renewEveryMs })',
    does: 'acquire, keepAlive, the work, release',
  },
  { member: 'lease.key, fence, leaseMs, signal', does: 'what a held lock carries' },
];

/** The packages of the area. */
export const LOCKS_PACKAGES: readonly { pkg: string; what: string }[] = [
  {
    pkg: '@leyyo/lock',
    what: '`locks`, `LockHost`, the store contract (`LockStore`, `LockClock`), the memory store (`locks.attachMemory()`, `memoryLockStore()`), `LockHeldError`, `LockLostError`, `LockSettings`',
  },
  {
    pkg: '@leyyo/lock-records',
    what: '`LockRecords`: the collection `lock.leases` (`leyyo_lock_leases`) on any record store, through `@leyyo/record`, by revision, measured by the store’s clock',
  },
  {
    pkg: '@leyyo/lock-cache',
    what: '`LockCache`: Redis `SET NX PX` and scripts, on a connection of `@leyyo/cache`',
  },
  {
    pkg: '@leyyo/lock-testing',
    what: 'the fake clock and `lockStoreSuite` (`/suite`, on Vitest); a dev dependency of tests only',
  },
];
