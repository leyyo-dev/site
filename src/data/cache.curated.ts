/**
 * The cache page (`/cache/`), in four parts: a connection and its keys, cache-aside with its
 * entries of "not found", `@Cacheable` on service methods; revisions that keep an old value out,
 * secondary keys, one load per key, the errors and an optional cache, named connections and the
 * topology of Redis; sets, references and links for an index of your own, and a driver of your
 * own. The examples run on `CacheMemory` of `@leyyo/cache/testing` (nothing to install), which
 * behaves like the Redis driver, TTLs included. Each example's code is run as it is by
 * `npm run examples:generate cache` (`commands/examples.cjs`); its outputs go into
 * `cache.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, one scenario each; a loader prints the id
 * it loads, so the output shows which reads reached the source. The stop of the test kit is a
 * hidden line.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const CACHE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A cache and its keys',
    summary:
      'A cache is set up once in `main.ts` with its driver: `CacheRedis.configure(CACHE_REDIS_CONFIG)` reads `CACHE_REDIS_URL` at the start; `CacheHost` opens it when the application starts and closes it when it stops. Code takes it from the pool, `cache.get()` (`main`) or `cache.get(name)`. Every write carries a TTL in seconds (there is no key that lives for ever), values are strings (the caller serializes them), and every key starts with the name of the service (`bikes:bike:42`), so services sharing one Redis never read each other’s keys. `getMany` answers in the order of the keys, `undefined` for a missing one; `setMany` writes in one command.',
    examples: [
      {
        id: 'cache-connect',
        title: 'Rates of bikes in a cache',
        intro: 'The memory cache here; the same code runs on Redis, ioredis and Memcached.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach(); // main.ts: CacheRedis.configure(CACHE_REDIS_CONFIG).attach()
  },
});
const rates = cache.get();

await rates.set('rate:b-17', '9', 600);
await rates.setMany([['rate:b-21', '6'], ['rate:b-30', '8']], 600);

out('b-17', await rates.get('rate:b-17'));
out('three', await rates.getMany(['rate:b-30', 'rate:b-99', 'rate:b-21']));
await app.stop(); // hide`,
      },
      {
        id: 'cache-connect-delete',
        title: 'Removed, and the key the server keeps',
        intro:
          '`delete` answers how many keys were there; every key starts with the prefix of the service.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const rates = cache.get();
await rates.setMany([['rate:b-17', '9'], ['rate:b-21', '6']], 600);

const removed = await rates.delete(['rate:b-21', 'rate:b-99']);
out('removed', removed);
out('full key', rates.fullKey('rate:b-17'));
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/cache-manager` with a store of Keyv: `cache.set(key, value, ttl)`, a TTL in milliseconds that may be left out (a key that never expires), keys without a prefix unless a namespace is set by hand.',
  },
  {
    id: 'aside',
    principles: ['dry'],
    level: 'beginner',
    label: 'Cache-aside, with "not found" kept too',
    summary:
      '`CacheAside` of `@leyyo/cache-aside` is the read every service writes again: the cache first, then its entry of "not found", then the loader, and what the loader answered is kept: the value for `ttlSeconds` (10 minutes), "not found" for `missingTtlSeconds` (5 minutes), so an id that does not exist never reaches the database again and again. One `CacheAside` per kind of value, with its name and its loaders; code reads and forgets by id only. `forget(ids)` is the invalidation of every write, an insert too: a value and its "not found" share one key. Values are kept as tagged JSON (`cacheAsideCodec`), so a `Date` and a `bigint` come back as they went in (each read answers a new copy, never the object of an earlier read); `serialize` and `deserialize` of the options replace it, and their text never starts with `!`, the mark of "not found" (`leyyo.cache.aside.reserved-value`). A kept text that cannot be read (corrupt, or written by something else) is a miss, with a warning: the loader runs and its answer replaces it.',
    examples: [
      {
        id: 'cache-aside',
        title: 'A bike read through the cache',
        intro:
          'A map stands for the database; the second read never reaches it, and the `Date` comes back as a `Date`.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

interface Bike {
  id: string;
  model: string;
  hourlyEur: number;
  since: Date;
}

const db = new Map<string, Bike>([['b-17', { id: 'b-17', model: 'Trail Blazer', hourlyEur: 9, since: new Date('2026-03-01T00:00:00Z') }]]);

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = new CacheAside<Bike>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    return db.get(id);
  },
});

await bikes.read('b-17');
const bike = await bikes.read('b-17');
out('bike', bike);
await app.stop(); // hide`,
      },
      {
        id: 'cache-aside-missing',
        title: 'A bike that does not exist, until it does',
        intro: '"Not found" is kept too; the insert forgets it.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

interface Bike {
  id: string;
  model: string;
  hourlyEur: number;
  since: Date;
}

const db = new Map<string, Bike>([['b-17', { id: 'b-17', model: 'Trail Blazer', hourlyEur: 9, since: new Date('2026-03-01T00:00:00Z') }]]);

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = new CacheAside<Bike>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    return db.get(id);
  },
});

await bikes.read('b-99');
await bikes.read('b-99'); // "not found", from the cache

db.set('b-99', { id: 'b-99', model: 'Volt City', hourlyEur: 11, since: new Date('2026-11-20T00:00:00Z') });
await bikes.forget(['b-99']); // after the insert

const added = await bikes.read('b-99');
out('added.model', added?.model);
await app.stop(); // hide`,
      },
      {
        id: 'cache-codec',
        title: 'What the cache keeps of a value',
        intro:
          'The default codec on its own: a `Date` and a `bigint` become tagged objects, and come back as they were.',
        kind: 'run',
        logs: false,
        code: `import { cacheAsideCodec } from '@leyyo/cache-aside';

const text = cacheAsideCodec.serialize({ id: 'b-17', since: new Date('2026-03-01T00:00:00Z'), odometerM: 9007199254740993n });
out('text', text);

const back = cacheAsideCodec.deserialize(text) as { since: Date; odometerM: bigint };
out('back.since', back.since);`,
      },
    ],
    nest: 'No such layer: `cache-manager` keeps what it is given; the read, a missing record (`undefined` is not kept), the TTLs and the invalidation are written in each service.',
  },
  {
    id: 'cacheable',
    level: 'beginner',
    label: '@Cacheable and @CacheEvict on service methods',
    summary:
      'The same cache-aside on any async method of a class, Spring’s way: `@Cacheable({ name })` keeps the answer under the method’s one string or number argument (or `key` for other methods), `@CacheEvict({ name })` drops it once its own method succeeded. `context` names fields of the call’s context the answer depends on beside its arguments, the tenant, the language, the user: their values become part of the key, so callers of another tenant never get each other’s values, and a field marked as personal data goes in as a hash. Methods that share a name share their values; calls of one key at the same time run the method once. `@CacheEvict` builds its key from the options of the `@Cacheable` of its name (its context fields, its connection), taken when that class is defined, so a pod that never read the name still drops the key another pod put into the shared cache; a local layer (`local` of `CacheAside`) of another pod is not reached, which is what `broadcast` is for. A name that no `@Cacheable` of the process has is a developer error, `leyyo.cache.aside.evict-unknown` (with the `name` and the `target` method in its params): the key could not be built, so nothing would be dropped. It is thrown when the evicting method is called, before the method itself runs, so the call fails without making its change; a test of the method finds it at once.',
    examples: [
      {
        id: 'cache-cacheable',
        title: 'Hourly rates of a shop, per tenant',
        intro:
          'The rate depends on the tenant of the call: each tenant gets its own value, computed once.',
        kind: 'run',
        logs: false,
        code: `import { asl, defineAslRules, defineNamespace } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheEvict, Cacheable } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('TenantContext'), { tenant: 'leyyo.core.PlainText' });
const rates: Record<string, number> = { 'izmir:city': 6, 'ankara:city': 7 };

class RateService {
  @Cacheable({ name: 'hourly-rate', ttlSeconds: 300, context: [shop.tokens.tenant] })
  async rate(kind: string): Promise<number | undefined> {
    out('computing', \`\${shop.tenant}:\${kind}\`);
    return rates[\`\${shop.tenant}:\${kind}\`];
  }

  @CacheEvict({ name: 'hourly-rate' })
  async setRate(kind: string, eur: number): Promise<void> {
    rates[\`\${shop.tenant}:\${kind}\`] = eur;
  }
}

/** What the HTTP transport does for each request: a context with the caller's tenant. */
function asTenant<T>(tenant: string, work: () => Promise<T>): Promise<T> {
  return asl.run('http', () => {
    shop.set('tenant', tenant);
    return work();
  });
}

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const service = new RateService();

await asTenant('izmir', () => service.rate('city'));
const izmir = await asTenant('izmir', () => service.rate('city'));
out('izmir', izmir);

const ankara = await asTenant('ankara', () => service.rate('city'));
out('ankara', ankara);
await app.stop(); // hide`,
      },
      {
        id: 'cache-cacheable-evict',
        title: 'Izmir changes its rate',
        intro: '`@CacheEvict` drops Izmir’s value only; Ankara’s stays cached.',
        kind: 'run',
        logs: false,
        code: `import { asl, defineAslRules, defineNamespace } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheEvict, Cacheable } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('ShopContext'), { tenant: 'leyyo.core.PlainText' });
const rates: Record<string, number> = { 'izmir:city': 6, 'ankara:city': 7 };

class RateService {
  @Cacheable({ name: 'hourly-rate', ttlSeconds: 300, context: [shop.tokens.tenant] })
  async rate(kind: string): Promise<number | undefined> {
    out('computing', \`\${shop.tenant}:\${kind}\`);
    return rates[\`\${shop.tenant}:\${kind}\`];
  }

  @CacheEvict({ name: 'hourly-rate' })
  async setRate(kind: string, eur: number): Promise<void> {
    rates[\`\${shop.tenant}:\${kind}\`] = eur;
  }
}

/** What the HTTP transport does for each request: a context with the caller's tenant. */
function asTenant<T>(tenant: string, work: () => Promise<T>): Promise<T> {
  return asl.run('http', () => {
    shop.set('tenant', tenant);
    return work();
  });
}

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const service = new RateService();
await asTenant('izmir', () => service.rate('city'));
await asTenant('ankara', () => service.rate('city'));

await asTenant('izmir', () => service.setRate('city', 5));

const izmir = await asTenant('izmir', () => service.rate('city'));
out('izmir', izmir);

const ankara = await asTenant('ankara', () => service.rate('city'));
out('ankara', ankara);
await app.stop(); // hide`,
      },
      {
        id: 'cache-evict-unknown',
        title: 'An eviction under a misspelled name',
        intro:
          'The rates are cached as `hourly-rate`; the method that changes them drops `hourly-rates`. The call fails before its write.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';
import { CacheEvict, Cacheable } from '@leyyo/cache-aside';

const rates: Record<string, number> = { city: 6 };

class RateService {
  @Cacheable({ name: 'hourly-rate', ttlSeconds: 300 })
  async rate(kind: string): Promise<number | undefined> {
    return rates[kind];
  }

  @CacheEvict({ name: 'hourly-rates' })
  async setRate(kind: string, eur: number): Promise<void> {
    rates[kind] = eur;
  }
}

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const service = new RateService();

try {
  await service.setRate('city', 5);
} catch (e) {
  if (e instanceof DeveloperError) {
    out('error', e.message);
  }
}
out('rates.city', rates.city);
await app.stop(); // hide`,
      },
    ],
    nest: '`CacheInterceptor` with `@CacheKey` and `@CacheTTL` caches GET routes of controllers only, keyed by the URL; there is no eviction decorator and nothing keys by the tenant unless the interceptor is rewritten.',
  },
  {
    id: 'revisions',
    principles: ['single-source'],
    level: 'expert',
    label: 'An old value never comes back',
    summary:
      'A read that loaded a record and a write that changed it race: the read may put its old copy into the cache after the write cleared it, and the cache then serves it until its TTL ends. A write guarded by a revision closes the gap: `setIfNewer(key, value, revision, ttl)` is refused when a higher revision is cached or remembered, and `retire(key, revision, ttl)` removes the value but remembers its revision. `CacheAside` does it for you: every load writes with the time it started, `forget` retires with the time of its call, and a read after `forget` starts its own load instead of joining the one that runs. A value and its revision live in one key, so this is one command on every topology; Memcached checks and writes with its CAS tokens instead, and a write that keeps losing to other writers gives up with `CacheConflictError`. The details: a write of the same revision goes through, only a higher one refuses it; `retire` keeps the higher of the revision it finds and the one it is given, for the TTL it is given (`CacheAside` keeps it as long as its longer TTL, so a late load is refused for as long as it could have been kept); `forget` retires with the time of its call plus one millisecond plus `clockSkewMs` (1000 by default, a whole number from 0 up, else `leyyo.cache.aside.invalid-clock-skew`), so a load that started before it, in the same millisecond or on a pod whose clock is behind by up to that much, is refused too; the cost is that a load starting within that window after a `forget` is not kept; loads by a secondary key (`readBy`) write with their start time the same way, and `forget` leaves every running one behind, since a key may lead to any id. A `forget` the cache cannot take (down, slow, at a limit) is logged as a warning and skipped: its entries end with their TTL. `CacheAside` takes its revisions from the clock of each pod, so only with clocks further apart than `clockSkewMs` can a load win over a `forget` (raise it where the clocks drift more); code that has a version counter of the record (a `version` column) passes it to `setIfNewer` and `retire` itself, and a revision is any whole number from 0 up (`leyyo.cache.invalid-revision`).',
    examples: [
      {
        id: 'cache-revisions',
        title: 'Writes guarded by a revision',
        intro: 'The version of the record, written with the value.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = cache.get();

out('revision 5', await bikes.setIfNewer('bike:b-17', '{"hourlyEur":9}', 5, 600));
out('revision 4', await bikes.setIfNewer('bike:b-17', '{"hourlyEur":8}', 4, 600));
await app.stop(); // hide`,
      },
      {
        id: 'cache-revisions-retire',
        title: 'A delete that remembers its revision',
        intro: 'Revision 7 is deleted; a late copy of revision 6 is refused.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = cache.get();
await bikes.setIfNewer('bike:b-17', '{"hourlyEur":9}', 5, 600);

await bikes.retire('bike:b-17', 7, 600);
out('value', await bikes.get('bike:b-17'));
out('revision 6', await bikes.setIfNewer('bike:b-17', '{"hourlyEur":7}', 6, 600));
await app.stop(); // hide`,
      },
      {
        id: 'cache-revisions-race',
        title: 'A slow read loses to a write',
        intro:
          'The read takes the record, then waits; meanwhile the rate changes and the bike is forgotten. `CacheAside` keeps the slow answer out.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});

let hourlyEur = 9;
// hide-start
let isFirst = true;
let started = () => {};
let open = () => {};
const isStarted = new Promise<void>((resolve) => (started = resolve));
const gate = new Promise<void>((resolve) => (open = resolve));
// hide-end
const bikes = new CacheAside<{ hourlyEur: number }>({
  name: 'bike',
  load: async () => {
    const seen = hourlyEur; // the read takes the record...
    // hide-start
    if (isFirst) {
      isFirst = false;
      started();
      await gate;
    }
    // hide-end
    return { hourlyEur: seen }; // ...and is slow to answer
  },
});

const slow = bikes.read('b-21');
await isStarted; // hide
hourlyEur = 12; // the write
await bikes.forget(['b-21']);
open(); // hide

out('slow', (await slow)?.hourlyEur);
out('next', (await bikes.read('b-21'))?.hourlyEur);
await app.stop(); // hide`,
      },
    ],
    nest: 'Not covered: `cache.del` after a write leaves the race open, and the old value stays until its TTL.',
  },
  {
    id: 'links',
    level: 'expert',
    label: 'Reads by a code, an email, a slug',
    summary:
      'A record is often read by another key than its id: a bike by its frame number, a user by an email. `links` of a `CacheAside` say how to load by each and the key of a value; `readBy(link, key)` keeps a link from that key to the full key of the value, and a reference from the id to its links. `forget` by id reads the reference and drops the links with the value, so a frame number that changed leads nowhere at once. A link keeps "not found" too (`missingTtlSeconds`), and every `forget` moves a mark of the cache-aside that makes older "not found" entries count as misses, so a record added a moment ago, by another pod too, is found by its code at once. On Redis each step is one atomic script.',
    examples: [
      {
        id: 'cache-links',
        title: 'A bike by its frame number',
        intro: 'Loaded once by the frame number; the read by its id finds it in the cache too.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

interface Bike {
  id: string;
  frame: string;
  model: string;
}

const db = new Map<string, Bike>([['b-17', { id: 'b-17', frame: 'WTU-0042', model: 'Trail Blazer' }]]);

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = new CacheAside<Bike>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    return db.get(id);
  },
  idOf: (bike) => bike.id,
  links: {
    frame: {
      load: async (frame) => {
        out('loading', \`loading \${frame}\`);
        return [...db.values()].find((bike) => bike.frame === frame);
      },
      keyOf: (bike) => bike.frame,
    },
  },
});

await bikes.readBy('frame', 'WTU-0042');
const byFrame = await bikes.readBy('frame', 'WTU-0042');
out('byFrame.model', byFrame?.model);

const byId = await bikes.read('b-17');
out('byId.model', byId?.model);
await app.stop(); // hide`,
      },
      {
        id: 'cache-links-change',
        title: 'A new frame number',
        intro: 'The old one is dropped with the value.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

interface Bike {
  id: string;
  frame: string;
  model: string;
}

const db = new Map<string, Bike>([['b-17', { id: 'b-17', frame: 'WTU-0042', model: 'Trail Blazer' }]]);

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = new CacheAside<Bike>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    return db.get(id);
  },
  idOf: (bike) => bike.id,
  links: {
    frame: {
      load: async (frame) => {
        out('loading', \`loading \${frame}\`);
        return [...db.values()].find((bike) => bike.frame === frame);
      },
      keyOf: (bike) => bike.frame,
    },
  },
});
await bikes.readBy('frame', 'WTU-0042');

db.set('b-17', { id: 'b-17', frame: 'WTU-0099', model: 'Trail Blazer' });
await bikes.forget(['b-17']);

out('old', await bikes.readBy('frame', 'WTU-0042'));
out('new', (await bikes.readBy('frame', 'WTU-0099'))?.model);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each secondary key is a cache entry of its own, written and cleared by hand; a changed email still leads to the old record until its TTL ends.',
  },
  {
    id: 'single-flight',
    level: 'expert',
    label: 'One load per key, and a failure keeps nothing',
    summary:
      'When a popular key expires, a hundred calls miss it at the same moment; without care each of them asks the database (a cache stampede). Reads of one id at the same time in a process call the loader once and share its answer, and its error; reads by a secondary key (`readBy`) share theirs by link and key, and a method of `@Cacheable` runs once per key the same way. The flights are per process: ten pods that miss one key at the same moment load it ten times, once each, which the database takes where a stampede of every call would not. `readMany` asks the cache once, joins the loads of its ids that run already, and calls `loadMany` once for the rest; every id of that batch is in flight meanwhile, so a single `read` of one of them waits for the batch. Without `loadMany` it calls `load` for each id, each in its own flight. `forget` drops the flights of its ids, so a read after it starts its own load instead of joining one that may have read the old record. A loader that fails keeps nothing, neither a value nor "not found", also one that throws before it returns a promise: the next read tries the source again.',
    examples: [
      {
        id: 'cache-single-flight',
        title: 'Fifty reads at once',
        intro: 'A popular bike whose entry just expired.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = new CacheAside<{ model: string }>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { model: 'Trail Blazer' };
  },
});

const answers = await Promise.all(Array.from({ length: 50 }, () => bikes.read('b-17')));
out('answers.length', answers.length);
await app.stop(); // hide`,
      },
      {
        id: 'cache-single-flight-batch',
        title: 'A batch',
        intro: 'The cache once, then `loadMany` once for the ids it did not have.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const models: Record<string, string> = { 'b-17': 'Trail Blazer', 'b-21': 'City Glide', 'b-30': 'Gravel One' };
const bikes = new CacheAside<{ model: string }>({
  name: 'bike',
  load: async (id) => (models[id] === undefined ? undefined : { model: models[id] }),
  loadMany: async (ids) => {
    out('loading', ids);
    return new Map(ids.filter((id) => models[id] !== undefined).map((id) => [id, { model: models[id]! }]));
  },
});
await bikes.read('b-17');

const found = await bikes.readMany(['b-17', 'b-21', 'b-30', 'b-99']);
out('found', Object.fromEntries(found));
await app.stop(); // hide`,
      },
      {
        id: 'cache-single-flight-failure',
        title: 'A source that fails',
        intro: 'The failure keeps nothing: the next read tries the source again.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
let isDown = true;
const bikes = new CacheAside<{ model: string }>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    if (isDown) throw new ServiceUnavailableError('The database is down');
    return { model: 'Trail Blazer' };
  },
});

try {
  await bikes.read('b-40');
} catch (e) {
  if (e instanceof ServiceUnavailableError) {
    out('error', e.message);
  }
}

isDown = false;
const bike = await bikes.read('b-40');
out('bike', bike);
await app.stop(); // hide`,
      },
    ],
    nest: 'Not covered: every concurrent miss calls the source.',
  },
  {
    id: 'local',
    principles: ['12f-6', 'fail-fast'],
    level: 'expert',
    label: 'In the process, and on every pod',
    summary:
      '`local: { maxEntries }` (`CacheAsideLocal`) puts a layer in the process in front of the cache: at most `maxEntries` ids, values and "not found" alike, with the same TTLs (`ttlSeconds`, `missingTtlSeconds`); the least recently read id leaves first, and a read it answers reaches no cache server. With a cache server behind it, a value the layer holds is answered even when the server lost its key. Use it for values read on almost every call and changed rarely (a price plan, a permission snapshot), where even a round trip to Redis counts. `cache: false` keeps the values only there, for code without a cache server of its own (an SDK that runs inside other services). A local copy is a copy per pod, so a `forget` on one pod has to reach the others: `broadcast: { topic, publish }` (`CacheAsideBroadcast`) gives the topic of the cache-aside and how to publish on it (the application’s broker); `forget` drops the ids on its own pod at once and publishes `{ name, ids }` (`CacheAsideForgotten`), and every pod hears the topic through the hub of `@leyyo/core` in the broadcast mode, once the application gives the hub its broker (`hub.useTopics(brokerHubTopics(\'main\'))`), and drops those ids from its layer; a message of another cache-aside on the same topic is skipped. The edges: a `forget` while a load runs keeps that load’s answer out of the layer, so the next read loads again; a publish that fails is logged as a warning and the other pods keep their copies until their TTL, so the TTL stays the bound of how old a copy can get. The layers are checked together when the cache-aside is made: `maxEntries` must be a whole number from 1 up (`leyyo.cache.aside.invalid-local`), `cache: false` needs `local` (`leyyo.cache.aside.no-store`), links need a cache, since a link and its reference live there (`leyyo.cache.aside.links-need-cache`), and `broadcast` needs `local`, since a cache server is shared by every pod already (`leyyo.cache.aside.broadcast-without-local`).',
    examples: [
      {
        id: 'cache-local',
        title: 'Price plans kept in the process',
        intro:
          'No cache server, two ids at most: "not found" counts as one, and the least recently read leaves first.',
        kind: 'run',
        logs: false,
        code: `import { CacheAside } from '@leyyo/cache-aside';

interface Plan {
  id: string;
  hourlyEur: number;
}

const db = new Map<string, Plan>([['p-day', { id: 'p-day', hourlyEur: 9 }], ['p-week', { id: 'p-week', hourlyEur: 7 }]]);

const plans = new CacheAside<Plan>({
  name: 'plan',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    return db.get(id);
  },
  cache: false,
  local: { maxEntries: 2 },
});

for (const id of ['p-day', 'p-none', 'p-day', 'p-none']) await plans.read(id);
await plans.read('p-week'); // a third id: p-day was read least recently
await plans.read('p-day');`,
      },
      {
        id: 'cache-broadcast',
        title: 'A forget heard by every pod',
        intro:
          "Two cache-asides of one name stand for the same service on two pods; hidden lines give the hub a broker in memory, which stands for `hub.useTopics(brokerHubTopics('main'))`, and a `publish` that stands for the broker's.",
        kind: 'run',
        logs: false,
        code: `import { hub, type HubTopics } from '@leyyo/core';
import { CacheAside, type CacheAsideForgotten } from '@leyyo/cache-aside';

interface Plan {
  id: string;
  hourlyEur: number;
}

const db = new Map<string, Plan>([['p-day', { id: 'p-day', hourlyEur: 9 }], ['p-week', { id: 'p-week', hourlyEur: 7 }]]);
// hide-start
type Handler = Parameters<HubTopics['subscribe']>[1];
const handlers: Handler[] = [];
hub.useTopics({ subscribe: async (_topics, handler) => (handlers.push(handler), async () => {}) });
const publish = async (topic: string, data: CacheAsideForgotten) => {
  for (const handler of handlers) await handler(topic, undefined, data);
};
// hide-end

function onPod(pod: string): CacheAside<Plan> {
  return new CacheAside<Plan>({
    name: 'plan',
    load: async (id) => {
      out('loading', \`\${pod} \${id}\`);
      return db.get(id);
    },
    cache: false,
    local: { maxEntries: 1000 },
    broadcast: { topic: 'pricing.plan-forgotten', publish },
  });
}
const podA = onPod('pod-a');
const podB = onPod('pod-b');
await hub.start(); // hide
await hub.whenSynced(); // hide

await podA.read('p-day');
await podB.read('p-day');

db.set('p-day', { id: 'p-day', hourlyEur: 10 }); // the write, on pod A
await podA.forget(['p-day']);

out('pod-b', (await podB.read('p-day'))?.hourlyEur);
await hub.stop(); // hide`,
      },
    ],
    nest: '`cache-manager` can stack a memory store in front of Redis (multiple stores), but a delete on one pod never reaches the memory of the others: each keeps its copy until its TTL, unless a pub/sub of your own clears it.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'expert',
    label: 'The errors of a cache, and a cache it can run without',
    summary:
      'Every driver maps its library’s failures to the same classes: a lost connection is `CacheUnavailableError` (503), a command without an answer in time `CacheTimeoutError` (504, 2 s by default, `commandTimeoutMs`), a limit of the server (`OOM`, `BUSY`, `LOADING`, a value too large) `CacheQuotaError` (429), a write that keeps losing to other writers `CacheConflictError` (409), any other error reply `CacheServerError`. Only a lost connection marks the cache down. A cache is required like every connection: one that cannot open stops the start. `.optional()` says the service runs without it: it starts, is probed again in the background, and its calls fail at once until it is back. For `CacheAside` a failing cache only costs a load: nothing is logged per call, the read goes to the source. Mistakes in the code are developer errors, thrown before anything is sent: a TTL of 0 (`A cache TTL is a positive integer of seconds`), an empty key (`A cache key is not empty`), a revision of -1 (`A cache revision is a non-negative integer`).',
    examples: [
      {
        id: 'cache-errors',
        title: 'A cache that went away',
        intro: 'The connection is closed by hand to stand for a lost one.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, CacheUnavailableError, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const rates = cache.get();
await rates.close(); // the server went away

try {
  await rates.get('rate:b-17');
} catch (e) {
  if (e instanceof CacheUnavailableError) {
    out('error', e.message);
  }
}
await app.stop(); // hide`,
      },
      {
        id: 'cache-errors-aside',
        title: 'Cache-aside without its cache',
        intro: 'Every read goes to the source; nothing is logged per call.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = new CacheAside<{ model: string }>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    return { model: 'Trail Blazer' };
  },
});
await cache.get().close(); // the server went away

await bikes.read('b-17');
const bike = await bikes.read('b-17');
out('bike', bike);
await app.stop(); // hide`,
      },
      {
        id: 'cache-optional',
        title: 'A cache the service can run without',
        intro: 'Where it is defined, in \`main.ts\`; the rest of the code is the same.',
        kind: 'code',
        code: `import { CACHE_REDIS_CONFIG, CacheRedis } from '@leyyo/cache-redis';

CacheRedis.configure(CACHE_REDIS_CONFIG).optional().attach();
// down at the start: logged once, probed in the background, back once it answers a ping;
// its health check says required: false and lists the classes that use it`,
      },
    ],
    nest: 'The errors of the store library (`ioredis`, Keyv) reach the caller as they are; a Redis that is down at the start either stops it or leaves `cache-manager` to fail every call, decided by hand.',
  },
  {
    id: 'named',
    principles: ['12f-3'],
    level: 'expert',
    label: 'Several caches, the environment and the drivers',
    summary:
      "A service may hold several caches: `main` for records, `sessions` on another Redis. `CacheRedis.named('sessions').configure(CACHE_REDIS_CONFIG)` reads its own keys, `CACHE_REDIS_SESSIONS_URL`, ...; `cache.get('sessions')` gives it, and `cache.find(name)` answers `undefined` for a name nobody attached. Each connection tells its `name`, `tech`, `prefix` and `canScan`. The URL is a secret (it may hold a password): it has no alias, and the hooks of the platform send it as a digest. Two drivers speak to Redis, through node-redis (`@leyyo/cache-redis`) and ioredis (`@leyyo/cache-ioredis`); `@leyyo/cache-memcached` speaks to Memcached. Their API is the same; Memcached has no `SCAN`, so `deleteByPrefix` is refused there (`canScan`). Each driver class (`CacheRedis`, `CacheIoredis`, `CacheMemcached`) takes its config by its FQN (`CACHE_REDIS_CONFIG`, `CACHE_IOREDIS_CONFIG`, `CACHE_MEMCACHED_CONFIG`) and its library’s own options in `.native(...)`: `CacheRedisSetup` the options of node-redis’s `createClient` (the URL of the config wins, and the offline queue stays off), `CacheIoredisSetup` those of ioredis (Leyyo keeps `lazyConnect`, `enableOfflineQueue` and `keyPrefix` and ignores them with a warning), `CacheMemcachedSetup` those of memcache-client without its server, which is `CACHE_MEMCACHED_SERVER` (`host:port`). With ioredis, commands fail at once while the connection is down and ioredis reconnects on its own. Memcached takes keys of at most 250 bytes without whitespace, keeps a TTL of more than 30 days as a point in time, and does links and references in steps.",
    examples: [
      {
        id: 'cache-named',
        title: 'Records and sessions apart',
        intro: 'Two memory caches with their own prefixes; on Redis each reads its own keys.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach(); // CacheRedis.configure(CACHE_REDIS_CONFIG)
    CacheMemory.named('sessions').configure({ prefix: 'auth' }).attach(); // CacheRedis.named('sessions').configure(CACHE_REDIS_CONFIG)
  },
});
const sessions = cache.get('sessions');
await sessions.set('session:s-1', 'u-7', 1800);

out('full key', sessions.fullKey('session:s-1'));
out('in main', await cache.get().get('session:s-1'));
out('reports', cache.find('reports'));
await app.stop(); // hide`,
      },
    ],
    nest: 'One `CacheModule.register` per store; a second Redis is a second module with its own token, its URL read by hand.',
  },
  {
    id: 'topology',
    level: 'expert',
    label: 'One Redis, a cluster or a proxy',
    summary:
      'Redis runs as one server (or a primary with Sentinel), as a Redis Cluster, or behind a proxy that shares the keys (Twemproxy). The setup says which, once: nothing for one server, `.cluster()` or `.proxy()`. On one server the scripts of several keys run as one atomic command; on a cluster the commands of several keys go key by key and the scripts take steps; behind a proxy the driver speaks RESP2 without the commands a proxy refuses. A connection set up as one server asks its server what it is before it opens, so a cluster node or a proxy is a developer error at the start (`leyyo.cache.redis.wrong-topology`) instead of `MOVED` errors later. A command without an answer in time replaces the client of one server, since a socket to a server lost without a reset would wait for about 15 minutes. `.cluster()` and `.proxy()` belong to `CacheTopologySetup`, the setup of the two Redis drivers (`CacheRedisSetup`, `CacheIoredisSetup`); the topology is set once, so a second call is a developer error (`leyyo.cache.topology-repeated`), and a connection tells its own as `topology`, one of `CacheTopologyItems` (`standalone`, `cluster`, `proxy`), which the hooks report too. Behind a proxy `canScan` is false, so `deleteByPrefix` is refused there as on Memcached. For package authors: a driver of another area that runs on Redis but needs one server (search, vector, time series and pub/sub on Redis, whose commands do not span the shards of a cluster and do not pass a proxy) checks its connection with `redisSingleServer` of `@leyyo/cache-redis`: `assertShareable` refuses a cache connection set up with `.cluster()` or `.proxy()`, and `verify` asks the server itself when the connection opens (`PING`, then `INFO cluster`; a refused `INFO` is a proxy, `cluster_enabled:1` a cluster node, an ACL that denies `INFO` counts as one server), both as `leyyo.cache.redis.not-single-server`; `kindOf` answers what the server is. `CacheRedisSetup.singleServer(user)` asks for the same check on a connection the driver opens itself.',
    examples: [
      {
        id: 'cache-topology',
        title: 'The three setups',
        intro: 'In `main.ts`; nothing else in the code changes.',
        kind: 'code',
        code: `import { CACHE_REDIS_CONFIG, CacheRedis } from '@leyyo/cache-redis';

CacheRedis.configure(CACHE_REDIS_CONFIG).attach(); // one server, or a primary with Sentinel
CacheRedis.named('shared').configure(CACHE_REDIS_CONFIG).cluster().attach(); // CACHE_REDIS_SHARED_URL: the first node
CacheRedis.named('edge').configure(CACHE_REDIS_CONFIG).proxy().attach(); // behind Twemproxy

// CACHE_REDIS_COMMAND_TIMEOUT_MS=2000 bounds every command (0: no limit)`,
      },
      {
        id: 'cache-topology-checks',
        title: 'Mistakes the setup refuses',
        intro:
          'In `main.ts`; the setup checks itself as it is written, before anything connects. (Shown, not run: a setup joins the pool once it is created.)',
        kind: 'code',
        code: `import { CacheTopologyItems } from '@leyyo/cache';
import { CacheRedis } from '@leyyo/cache-redis';

CacheTopologyItems; // ['standalone', 'cluster', 'proxy']
CacheRedis.create().cluster().proxy();
// DeveloperError leyyo.cache.topology-repeated: The topology is set once { topology: 'cluster', given: 'proxy' }
CacheRedis.create('search').singleServer({ area: 'search', name: 'main' }).cluster();
// DeveloperError leyyo.cache.topology-repeated: The topology is set once { topology: 'single-server', given: 'cluster' }`,
        result:
          'Both lines throw while the setup is written; a connection set up as one server that turns out to be a cluster node or a proxy fails when it opens instead (`leyyo.cache.redis.wrong-topology`, or `leyyo.cache.redis.not-single-server` after `.singleServer(...)`).',
      },
    ],
    nest: 'The store of Keyv takes the URL; a cluster is a client built by hand (`new Redis.Cluster(...)`), and nothing checks that the URL points to what the code expects.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics, hooks and a clear by hand',
    summary:
      '`CacheHost` gives every connection a health check, `cache-<name>`, non-critical, and `cacheMetrics` counts its requests: `cache_requests_total` (`connection`, `op`, `result`: `hit`, `miss`, `ok`, `error`) and `cache_operation_duration_seconds`; they reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`cache.hook(...)`) is told when a connection opens and closes, with how it was configured and where each key came from; secret fields go out as an HMAC digest. `deleteByPrefix(prefix)` removes every key under a prefix with `SCAN`, for a clear asked by an operator; never in the path of a request.',
    examples: [
      {
        id: 'cache-operations',
        title: 'A hook on the area',
        intro: 'Attached before the start; told when each connection opens and closes.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    cache.hook({
      opened: (event) => {
        out('opened', { area: event.area, tech: event.tech, name: event.name });
      },
      closed: (event) => {
        out('closed', event.name);
      },
    });
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});

await app.stop();`,
      },
      {
        id: 'cache-operations-prefix',
        title: 'A clear by prefix',
        intro: 'What an operator asks for when the rates changed in bulk.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = cache.get();
await bikes.setMany([['rate:b-17', '9'], ['rate:b-21', '6'], ['model:b-17', 'Trail Blazer']], 600);

out('removed', await bikes.deleteByPrefix('rate:'));
out('left', await bikes.getMany(['rate:b-17', 'model:b-17']));
await app.stop(); // hide`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and a Redis indicator written by hand; metrics through a library of your choice.',
  },
  {
    id: 'primitives',
    level: 'guru',
    label: 'Sets, references and links: an index of your own',
    summary:
      'The pieces cache-aside is built of are public, for a cache of another shape: `addToSet` and `members` keep sets of strings (the keys that belong to a record); `addRefs(ref, keys, ttl)` keeps a reference set of full keys; `setLinked({ target, links, ref, value })` writes a value, links that hold its full key and the reference of those links together; `follow(link)` reads the value a link points to and drops a link whose target is gone; `purge(refs, keys)` removes reference sets with every key they hold. On one Redis server each of the last three is one atomic script; on a cluster and elsewhere they take steps.',
    examples: [
      {
        id: 'cache-primitives',
        title: 'The bikes of a shop',
        intro: 'A set of strings, added to twice.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const shops = cache.get();

await shops.addToSet('shop:kadikoy:bikes', ['b-17', 'b-21'], 600);
await shops.addToSet('shop:kadikoy:bikes', ['b-21', 'b-30'], 600);

const members = await shops.members('shop:kadikoy:bikes');
out('members', members.sort());
await app.stop(); // hide`,
      },
      {
        id: 'cache-primitives-links',
        title: 'A bike linked by its slug and its frame',
        intro:
          'What `readBy` of cache-aside does, step by step: a link holds the full key of the value.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = cache.get();

await bikes.setLinked({ target: 'bike:b-17', links: ['slug:trail-blazer', 'frame:WTU-0042'], ref: 'ref:b-17', value: '{"model":"Trail Blazer"}' }, 600);

out('link', await bikes.get('slug:trail-blazer'));
out('value', await bikes.follow('slug:trail-blazer'));
await app.stop(); // hide`,
      },
      {
        id: 'cache-primitives-purge',
        title: 'The bike forgotten',
        intro: 'What `forget` does: the reference set, every link it holds, and the value.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const bikes = cache.get();
await bikes.setLinked({ target: 'bike:b-17', links: ['slug:trail-blazer', 'frame:WTU-0042'], ref: 'ref:b-17', value: '{"model":"Trail Blazer"}' }, 600);

await bikes.purge(['ref:b-17'], ['bike:b-17']);
out('slug', await bikes.get('slug:trail-blazer'));
out('frame', await bikes.get('frame:WTU-0042'));
await app.stop(); // hide`,
      },
    ],
    nest: 'Not covered: the client of the store and its own scripts, written by hand.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A cache the platform has no driver for (Valkey speaks Redis already; a cloud cache with its own protocol does not) gets one by extending `CacheBase`, with a setup of `CacheSetup`: the driver opens and closes its library’s client (`open`, `shut`, never `connect` or `close`, which the base keeps for the lifecycle and the hooks), reads and writes keys (`readOne`, `readMany`, `writeMany`, `writeIfNewer`, `writeRetired`, `remove`, `addMembers`, `readMembers`) and maps its library’s failures in `errorClassOf`. The base gives it the rest: the pool, the prefix, the checks of every key and TTL, the links and references in steps, health checks, metrics and hooks. `cacheSuite` of `@leyyo/cache/testing/suite` is the shared suite every driver passes (`@leyyo/cache/testing` keeps only `CacheMemory` and loads without Vitest).',
    examples: [
      {
        id: 'cache-own-driver',
        title: 'The shape of a driver',
        intro:
          'What a driver writes; `CacheMemory` of `@leyyo/cache/testing` is a complete one to read.',
        kind: 'code',
        code: `import { CacheBase, CacheSetup, CacheUnavailableError, type CacheErrorClass, type CacheOptions, type CacheSettings } from '@leyyo/cache';

export interface CacheAcmeOptions extends CacheOptions {
  readonly url: string;
}

export class CacheAcme extends CacheBase<AcmeClient, CacheAcmeOptions> {
  static create(name?: string): CacheSetup<CacheAcme, CacheAcmeOptions> {
    return new CacheSetup(name, (settings, n) => new CacheAcme(n, settings), CACHE_ACME_CONFIG);
  }
  protected constructor(name: string, settings: CacheSettings<CacheAcmeOptions, CacheAcmeOptions>) {
    super('acme', name, settings);
  }
  get native(): AcmeClient { /* the library's client */ }
  get isConnected(): boolean { /* ... */ }
  protected async open(): Promise<void> { /* connect, from this.options() */ }
  protected async shut(): Promise<void> { /* close */ }
  protected async sendPing(): Promise<void> { /* ... */ }
  protected async readOne(key: string): Promise<string | undefined> { /* ... */ }
  // readMany, writeMany, writeIfNewer, writeRetired, remove, addMembers, readMembers
  protected errorClassOf(e: unknown): CacheErrorClass | undefined {
    return isConnectionLost(e) ? CacheUnavailableError : undefined;
  }
}

// test/acme.test.ts (cacheSuite of @leyyo/cache/testing/suite)
cacheSuite(3, () => CacheAcme.create().configure({ url: process.env.CACHE_ACME_URL! }));`,
      },
    ],
    nest: 'A store of Keyv: `get`, `set`, `delete`, `clear`; nothing it shares with the pool, health or metrics of the platform.',
  },
];

/** The setup of a cache connection, the same for every driver. */
export const CACHE_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  {
    method: '.native(options)',
    takes: 'once: the library’s own options, which no environment variable carries',
  },
  {
    method: '.cluster() / .proxy()',
    takes: 'Redis only, once: the topology, when it is not one server',
  },
  {
    method: '.optional()',
    takes: 'once: the service starts without the cache; a probe opens it later',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
];

/** What a cache connection does. */
export const CACHE_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'cache.get(name?)',
    does: 'the connection of the name (`CACHE_DEFAULT_NAME`, `main`, without one); `find` answers `undefined`, `list` all',
  },
  { member: 'get, getMany', does: 'values, `undefined` when missing; `getMany` keeps the order' },
  { member: 'set, setMany', does: 'values with a TTL in seconds; `setMany` in one command' },
  {
    member: 'setIfNewer(key, value, revision, ttl)',
    does: 'writes unless a higher revision is cached or remembered; answers whether it wrote',
  },
  {
    member: 'retire(key, revision, ttl)',
    does: 'removes the value and remembers its revision',
  },
  { member: 'delete(keys)', does: 'removes values and their revisions; answers how many existed' },
  { member: 'addToSet, members', does: 'sets of strings' },
  { member: 'addRefs(ref, keys, ttl)', does: 'a reference set of full keys' },
  {
    member: 'setLinked, follow, purge',
    does: 'links to a value with their reference; one atomic script on one Redis server',
  },
  { member: 'fullKey(key)', does: 'the key with the prefix: what a link holds' },
  {
    member: 'deleteByPrefix(prefix)',
    does: 'removes every key under a prefix with `SCAN`, only where `canScan`',
  },
  { member: 'ping()', does: 'answers when the server does; the health check uses it' },
];

/** What a `CacheAside` takes. */
export const CACHE_ASIDE_OPTIONS: readonly { option: string; does: string }[] = [
  { option: 'name', does: 'kebab-case; a value is kept under `<prefix>:<name>:@:{<id>}`' },
  { option: 'load(id)', does: 'loads one value; `undefined` when there is none' },
  { option: 'loadMany(ids)', does: 'optional: a map of those found, for `readMany`' },
  {
    option: 'links, idOf',
    does: 'optional: secondary keys, how to load by each, the key of a value',
  },
  { option: 'ttlSeconds', does: 'how long a value stays; 600' },
  { option: 'missingTtlSeconds', does: 'how long "not found" stays; 300' },
  {
    option: 'cache',
    does: 'the connection; `main`. `false` keeps the values only in the process, with `local`',
  },
  {
    option: 'local',
    does: 'optional: `{ maxEntries }`, a layer in the process, the least recently read leaving first',
  },
  {
    option: 'broadcast',
    does: 'optional, with `local`: `{ topic, publish }`, so a `forget` reaches every pod through the hub',
  },
  {
    option: 'serialize, deserialize',
    does: 'replace the tagged JSON; the text never starts with `!`',
  },
];
