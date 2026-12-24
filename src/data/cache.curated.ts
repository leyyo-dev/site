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

/** The imports of the memory cache and the test kit, hidden: the page's stand-in for Redis. */
const HARNESS = `import { CacheMemory } from '@leyyo/cache/testing'; // hide
import { testKit } from '@leyyo/test'; // hide`;

/** Starts the memory cache as `main` with the prefix `bikes` (hidden). */
const START = `const app = await testKit.app({ classes: [CacheHost], setup: () => { CacheMemory.configure({ prefix: 'bikes' }).attach(); } }); // hide`;

const STOP = 'await app.stop(); // hide';

export const CACHE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A cache and its keys',
    summary:
      "A cache is set up once in `main.ts` with its driver: `CacheRedis.configure(CACHE_REDIS_CONFIG)` reads `CACHE_REDIS_URL` at the start; `CacheHost` checks its config at the start, opens it on its first command (or at the start with `eager: true`, `CACHE_REDIS_EAGER`, `CACHE_EAGER`, which wins; the memory cache opens at the start unless `eager: false`) and closes it when it stops. Until then no library is loaded and readiness answers `UP` with `connection: 'idle'`, so a wrong secret or a Redis that is down shows on that first command; `.native` before it throws `leyyo.cache.not-open`. The library itself is at the driver’s `/sdk` entry (`import { createClient } from '@leyyo/cache-redis/sdk'`, `@leyyo/cache-ioredis/sdk`, `@leyyo/cache-memcached/sdk`, `@leyyo/cache-upstash/sdk`), no longer at its main entry. Code takes it from the pool, `cache.get()` (`main`) or `cache.get(name)`. Every write carries a TTL in seconds (there is no key that lives for ever, so a key nobody clears still goes away), values are strings (the caller serializes them), and every key starts with the name of the service (`bikes:bike:42`, `fullKey(key)` shows it), so services sharing one Redis never read each other’s keys. `getMany` answers in the order of the keys, `undefined` for a missing one; `setMany` writes in one command; `delete(keys)` answers how many keys were there. These rules come from the packages Leyyo replaced: there, values were written without a TTL and the TTL set later, fire and forget, and keys had no prefix, so a crash between the two left keys for ever and two services could read each other’s.",
    examples: [
      {
        id: 'cache-connect',
        title: 'Hourly rates on the map, without asking pricing every time',
        intro:
          'The map shows a rate on every bike pin, and the pricing service takes 200 ms to answer. Rates change twice a day, so ten minutes in the cache is plenty. This page runs on the memory cache of `@leyyo/cache/testing`, which behaves like the Redis driver; the code is the same on Redis, ioredis and Memcached.',
        kind: 'run',
        logs: false,
        code: `// src/map/rate-cache.ts
import { CacheHost, cache } from '@leyyo/cache';
${HARNESS}

// src/main.ts, once: CacheRedis.configure(CACHE_REDIS_CONFIG).attach();
${START}
const rates = cache.get();

await rates.set('rate:b-17', '9', 600); // ten minutes, then pricing is asked again
await rates.setMany([['rate:b-21', '6'], ['rate:b-30', '8']], 600); // one command for the batch

// The pins on screen, in their order; b-99 has no rate cached yet
const pins = await rates.getMany(['rate:b-30', 'rate:b-99', 'rate:b-21']);
out('pins', pins);

// b-21 was retired; b-99 was never there
const removed = await rates.delete(['rate:b-21', 'rate:b-99']);
out('removed', removed);
out('fullKey', rates.fullKey('rate:b-17')); // what Redis really holds: the service's name first
${STOP}`,
      },
    ],
    nest: '`@nestjs/cache-manager` with a store of Keyv: `cache.set(key, value, ttl)`, a TTL in milliseconds that may be left out (a key that never expires), keys without a prefix unless a namespace is set by hand.',
  },
  {
    id: 'aside',
    principles: ['dry'],
    level: 'build',
    label: 'Cache-aside, with "not found" kept too',
    summary:
      '`CacheAside` of `@leyyo/cache-aside` is the read every service writes again: the cache first, then its entry of "not found", then the loader, and what the loader answered is kept: the value for `ttlSeconds` (10 minutes), "not found" for `missingTtlSeconds` (5 minutes), so an id that does not exist never reaches the database again and again. One `CacheAside` per kind of value, with its name and its loaders; code reads and forgets by id only. `forget(ids)` is the invalidation of every write, an insert too: a value and its "not found" share one key. Values are kept as tagged JSON (`cacheAsideCodec`: a `Date` is kept as `{"$leyyo:date": "..."}`, a `bigint` as `{"$leyyo:bigint": "..."}`), so they come back as they went in (each read answers a new copy, never the object of an earlier read); `serialize` and `deserialize` of the options replace it, and their text never starts with `!`, the mark of "not found" (`leyyo.cache.aside.reserved-value`). A kept text that cannot be read (corrupt, or written by something else) is a miss, with a warning: the loader runs and its answer replaces it. Why it is built in: the old cache packages had no negative cache, no single flight, and could write a stale value over a newer one, and every service wrote the read again around them; cache-aside with "not found" kept is now the one read of the platform.',
    examples: [
      {
        id: 'cache-aside',
        title: 'The bike page, read from the database once',
        intro:
          'Every open of a bike page read the bike from the database. Now the cache answers first, and the loader runs only when it has nothing; the `console.log` in the loader shows when the database is reached. A map stands for the database.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.reader.ts
import { CacheHost } from '@leyyo/cache';
import { CacheAside } from '@leyyo/cache-aside';
${HARNESS}

interface Bike {
  id: string;
  model: string;
  hourlyEur: number;
  since: Date;
}

const db = new Map<string, Bike>([['b-17', { id: 'b-17', model: 'Trail Blazer', hourlyEur: 9, since: new Date('2026-03-01T00:00:00Z') }]]);
${START}

const bikes = new CacheAside<Bike>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`); // only on a miss
    return db.get(id);
  },
});

await bikes.read('b-17'); // the first rider: from the database
const bike = await bikes.read('b-17'); // everyone after: from the cache
out('bike', bike); // since is still a Date, not a string
${STOP}`,
      },
      {
        id: 'cache-aside-missing',
        title: 'A scraper asking for a bike that doesn’t exist',
        intro:
          'A scraper hammered `/bikes/b-99` all night, and every call went to the database. "Not found" is kept now too, for five minutes. When b-99 is finally added, the insert forgets it, so the new bike shows at once.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.reader.ts
import { CacheHost } from '@leyyo/cache';
import { CacheAside } from '@leyyo/cache-aside';
${HARNESS}

interface Bike {
  id: string;
  model: string;
}

const db = new Map<string, Bike>();
${START}
const bikes = new CacheAside<Bike>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    return db.get(id);
  },
});

await bikes.read('b-99'); // the scraper, call 1: the database says no
await bikes.read('b-99'); // calls 2 to 10 000: the cache says no

// src/fleet/bike.service.ts: the bike arrives, and every write forgets, an insert too
db.set('b-99', { id: 'b-99', model: 'Volt City' });
await bikes.forget(['b-99']);

const added = await bikes.read('b-99');
out('added.model', added?.model);
${STOP}`,
      },
    ],
    nest: 'No such layer: `cache-manager` keeps what it is given; the read, a missing record (`undefined` is not kept), the TTLs and the invalidation are written in each service.',
  },
  {
    id: 'cacheable',
    level: 'build',
    label: '@Cacheable and @CacheEvict on service methods',
    summary:
      'The same cache-aside on any async instance method of a class, Spring’s way (on a static method the decorator fails as the class is defined, `leyyo.core.method-interceptor.static`, since it would never run there): `@Cacheable({ name })` keeps the answer under the method’s one string or number argument (or `key` for other methods), `@CacheEvict({ name })` drops it once its own method succeeded. `context` names fields of the call’s context the answer depends on beside its arguments, the tenant, the language, the user: their values become part of the key, so callers of another tenant never get each other’s values, and a field marked as personal data goes in as a hash. Methods that share a name share their values; calls of one key at the same time run the method once. `@CacheEvict` builds its key from the options of the `@Cacheable` of its name (its context fields, its connection), taken when that class is defined, so a pod that never read the name still drops the key another pod put into the shared cache; a local layer (`local` of `CacheAside`) of another pod is not reached, which is what `broadcast` is for. A name that no `@Cacheable` of the process has is a developer error, `leyyo.cache.aside.evict-unknown` (with the `name` and the `target` method in its params): the key could not be built, so nothing would be dropped. It is thrown when the evicting method is called, before the method itself runs, so the call fails without making its change; a test of the method finds it at once.',
    examples: [
      {
        id: 'cache-cacheable',
        title: 'Each city its own rates, and a change that shows at once',
        intro:
          'Velo runs Izmir and Ankara as two tenants with their own prices. The rate method is cached per tenant, so Ankara never sees Izmir’s price, and when Izmir lowers its rate only Izmir’s value is dropped. Hidden lines play the HTTP transport: `asTenant` runs a call in a context with the caller’s tenant.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/rate.service.ts
import { asl, defineAslRules, defineNamespace } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheEvict, Cacheable } from '@leyyo/cache-aside';
${HARNESS}

const FQN = defineNamespace('velo.shop');

// The tenant of the call, set by the transport for every request
const shop = defineAslRules<{ tenant: string }>(FQN.of('TenantContext'), { tenant: 'leyyo.core.PlainText' });
const rates: Record<string, number> = { 'izmir:city': 6, 'ankara:city': 7 }; // the pricing table

class RateService {
  @Cacheable({ name: 'hourly-rate', ttlSeconds: 300, context: [shop.tokens.tenant] }) // the tenant is part of the key
  async rate(kind: string): Promise<number | undefined> {
    out('computing', \`\${shop.tenant}:\${kind}\`);
    return rates[\`\${shop.tenant}:\${kind}\`];
  }

  @CacheEvict({ name: 'hourly-rate' }) // drops the caller's tenant's value, after the write succeeded
  async setRate(kind: string, eur: number): Promise<void> {
    rates[\`\${shop.tenant}:\${kind}\`] = eur;
  }
}
// hide-start
function asTenant<T>(tenant: string, work: () => Promise<T>): Promise<T> {
  return asl.run('http', () => {
    shop.set('tenant', tenant);
    return work();
  });
}
// hide-end
${START}
const service = new RateService();

await asTenant('izmir', () => service.rate('city'));
const izmir = await asTenant('izmir', () => service.rate('city')); // cached
out('izmir', izmir);
const ankara = await asTenant('ankara', () => service.rate('city')); // its own value
out('ankara', ankara);

await asTenant('izmir', () => service.setRate('city', 5)); // the Izmir manager's spring discount
const izmirNow = await asTenant('izmir', () => service.rate('city'));
out('izmirNow', izmirNow);
const ankaraNow = await asTenant('ankara', () => service.rate('city')); // still cached
out('ankaraNow', ankaraNow);
${STOP}`,
      },
      {
        id: 'cache-evict-unknown',
        title: 'A typo that would have kept the old price for five minutes',
        intro:
          'The rates are cached as `hourly-rate`; the method that changes them was written with `hourly-rates`. Silently it would drop nothing, and riders would see the old price until the TTL ends. Instead the call fails before its write, so the first test of `setRate` finds it.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/rate.service.ts
import { DeveloperError } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheEvict, Cacheable } from '@leyyo/cache-aside';
${HARNESS}

const rates: Record<string, number> = { city: 6 };

class RateService {
  @Cacheable({ name: 'hourly-rate', ttlSeconds: 300 })
  async rate(kind: string): Promise<number | undefined> {
    return rates[kind];
  }

  @CacheEvict({ name: 'hourly-rates' }) // the typo
  async setRate(kind: string, eur: number): Promise<void> {
    rates[kind] = eur;
  }
}
${START}
const service = new RateService();

try {
  await service.setRate('city', 5);
} catch (e) {
  if (e instanceof DeveloperError) out('error', e.message);
}
out('rates.city', rates.city); // the write never happened
${STOP}`,
      },
    ],
    nest: '`CacheInterceptor` with `@CacheKey` and `@CacheTTL` caches GET routes of controllers only, keyed by the URL; there is no eviction decorator and nothing keys by the tenant unless the interceptor is rewritten.',
  },
  {
    id: 'revisions',
    principles: ['single-source'],
    level: 'scale',
    label: 'An old value never comes back',
    summary:
      'A read that loaded a record and a write that changed it race: the read may put its old copy into the cache after the write cleared it, and the cache then serves it until its TTL ends. A write guarded by a revision closes the gap: `setIfNewer(key, value, revision, ttl)` is refused when a higher revision is cached or remembered (it answers whether it wrote), and `retire(key, revision, ttl)` removes the value but remembers its revision. `CacheAside` does it for you: every load writes with the time it started, `forget` retires with the time of its call, and a read after `forget` starts its own load instead of joining the one that runs. A value and its revision live in one key, so this is one command on every topology; Memcached checks and writes with its CAS tokens instead, and a write that keeps losing to other writers gives up with `CacheConflictError`. The details: a write of the same revision goes through, only a higher one refuses it; `retire` keeps the higher of the revision it finds and the one it is given, for the TTL it is given (`CacheAside` keeps it as long as its longer TTL, so a late load is refused for as long as it could have been kept); `forget` retires with the time of its call plus one millisecond plus `clockSkewMs` (1000 by default, a whole number from 0 up, else `leyyo.cache.aside.invalid-clock-skew`), so a load that started before it, in the same millisecond or on a pod whose clock is behind by up to that much, is refused too; the cost is that a load starting within that window after a `forget` is not kept; loads by a secondary key (`readBy`) write with their start time the same way, and `forget` leaves every running one behind, since a key may lead to any id. A `forget` the cache cannot take (down, slow, at a limit) is logged as a warning and skipped: its entries end with their TTL. `CacheAside` takes its revisions from the clock of each pod, so only with clocks further apart than `clockSkewMs` can a load win over a `forget` (raise it where the clocks drift more); code that has a version counter of the record (a `version` column) passes it to `setIfNewer` and `retire` itself, and a revision is any whole number from 0 up (`leyyo.cache.invalid-revision`).',
    examples: [
      {
        id: 'cache-revisions-race',
        title: 'The price that came back from the dead',
        intro:
          'Pricing raised b-21 from 9 € to 12 €, and for ten minutes the app kept showing 9. A slow read had taken the old record just before the write, and put it into the cache just after the write cleared it. `CacheAside` keeps such a late answer out. Hidden lines hold the slow read until the write is done.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/bike-price.reader.ts
import { CacheHost } from '@leyyo/cache';
import { CacheAside } from '@leyyo/cache-aside';
${HARNESS}
${START}

let hourlyEur = 9; // the price in the database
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

const slow = bikes.read('b-21'); // a rider opens the page
await isStarted; // hide
hourlyEur = 12; // pricing saves the new price
await bikes.forget(['b-21']); // and forgets the old one
open(); // hide

out('slow', (await slow)?.hourlyEur); // that rider saw the old price once...
out('next', (await bikes.read('b-21'))?.hourlyEur); // ...but it never reached the cache
${STOP}`,
      },
      {
        id: 'cache-revisions',
        title: 'Your own version column, used as the revision',
        intro:
          'The bikes table has a `version` column that grows with every write. Code that caches bikes by hand passes it along: a copy of version 4 can never replace version 5, and a delete of version 7 is remembered, so a late copy of version 6 stays out too.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike-cache.ts
import { CacheHost, cache } from '@leyyo/cache';
${HARNESS}
${START}
const bikes = cache.get();

const wrote5 = await bikes.setIfNewer('bike:b-17', '{"hourlyEur":9}', 5, 600);
out('wrote5', wrote5);
const wrote4 = await bikes.setIfNewer('bike:b-17', '{"hourlyEur":8}', 4, 600); // an older copy, late
out('wrote4', wrote4);

await bikes.retire('bike:b-17', 7, 600); // the bike was deleted at version 7
const cached = await bikes.get('bike:b-17');
out('cached', cached);
const wrote6 = await bikes.setIfNewer('bike:b-17', '{"hourlyEur":7}', 6, 600);
out('wrote6', wrote6);
${STOP}`,
      },
    ],
    nest: 'Not covered: `cache.del` after a write leaves the race open, and the old value stays until its TTL.',
  },
  {
    id: 'links',
    level: 'scale',
    label: 'Reads by a code, an email, a slug',
    summary:
      'A record is often read by another key than its id: a bike by its frame number, a user by an email. `links` of a `CacheAside` say how to load by each and the key of a value (`idOf` gives its id); `readBy(link, key)` keeps a link from that key to the full key of the value, and a reference from the id to its links. `forget` by id reads the reference and drops the links with the value, so a frame number that changed leads nowhere at once. A link keeps "not found" too (`missingTtlSeconds`), and every `forget` moves a mark of the cache-aside that makes older "not found" entries count as misses, so a record added a moment ago, by another pod too, is found by its code at once. On Redis each step is one atomic script.',
    examples: [
      {
        id: 'cache-links',
        title: 'The workshop scans a frame number',
        intro:
          'Mechanics don’t know bike ids; they scan the frame number. The bike is loaded once by it, and a read by its id finds the same cached value. When a damaged frame is replaced, forgetting the bike by its id drops the old frame number with it.',
        kind: 'run',
        logs: false,
        code: `// src/workshop/bike-lookup.ts
import { CacheHost } from '@leyyo/cache';
import { CacheAside } from '@leyyo/cache-aside';
${HARNESS}

interface Bike {
  id: string;
  frame: string;
  model: string;
}

const db = new Map<string, Bike>([['b-17', { id: 'b-17', frame: 'WTU-0042', model: 'Trail Blazer' }]]);
${START}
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

await bikes.readBy('frame', 'WTU-0042'); // the scanner
const byId = await bikes.read('b-17'); // the bike page: no load, the same value
out('byId.model', byId?.model);

// A new frame: the write forgets the bike by its id, and its links go with it
db.set('b-17', { id: 'b-17', frame: 'WTU-0099', model: 'Trail Blazer' });
await bikes.forget(['b-17']);
const old = await bikes.readBy('frame', 'WTU-0042');
out('old', old);
const scanned = await bikes.readBy('frame', 'WTU-0099');
out('scanned', scanned?.model);
${STOP}`,
      },
    ],
    nest: 'Each secondary key is a cache entry of its own, written and cleared by hand; a changed email still leads to the old record until its TTL ends.',
  },
  {
    id: 'single-flight',
    level: 'scale',
    label: 'One load per key, and a failure keeps nothing',
    summary:
      'When a popular key expires, a hundred calls miss it at the same moment; without care each of them asks the database (a cache stampede). Reads of one id at the same time in a process call the loader once and share its answer, and its error; reads by a secondary key (`readBy`) share theirs by link and key, and a method of `@Cacheable` runs once per key the same way. The flights are per process: ten pods that miss one key at the same moment load it ten times, once each, which the database takes where a stampede of every call would not. `readMany` asks the cache once, joins the loads of its ids that run already, and calls `loadMany` once for the rest; every id of that batch is in flight meanwhile, so a single `read` of one of them waits for the batch. Without `loadMany` it calls `load` for each id, each in its own flight. `forget` drops the flights of its ids, so a read after it starts its own load instead of joining one that may have read the old record. A loader that fails keeps nothing, neither a value nor "not found", also one that throws before it returns a promise: the next read tries the source again.',
    examples: [
      {
        id: 'cache-single-flight',
        title: 'Monday, 8:00: fifty riders, one expired bike, a database that blinks',
        intro:
          'The most popular bike’s entry expires just as the morning rush opens its page. Fifty reads arrive at once and the loader runs once. Later the database blinks while b-40 is read: that failure is not kept, so the next read simply tries again.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.reader.ts
import { ServiceUnavailableError } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheAside } from '@leyyo/cache-aside';
${HARNESS}
${START}

let isDown = false;
const bikes = new CacheAside<{ model: string }>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    await new Promise((resolve) => setTimeout(resolve, 5)); // a database takes a while
    if (isDown) throw new ServiceUnavailableError('The database is down');
    return { model: 'Trail Blazer' };
  },
});

const pages = await Promise.all(Array.from({ length: 50 }, () => bikes.read('b-17'))); // the rush
out('pages served', pages.length); // fifty pages, one "loading" above

isDown = true; // the database blinks
try {
  await bikes.read('b-40');
} catch (e) {
  if (e instanceof ServiceUnavailableError) out('error', e.message);
}
isDown = false; // and is back
const bike = await bikes.read('b-40'); // loads again: the failure kept nothing
out('bike', bike);
${STOP}`,
      },
      {
        id: 'cache-single-flight-batch',
        title: 'A station screen of many bikes, one query for the misses',
        intro:
          'The station screen shows every bike at the dock. One of them is cached already; the others are loaded in one query, and an id the database doesn’t know is simply left out of the answer.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station-screen.ts
import { CacheHost } from '@leyyo/cache';
import { CacheAside } from '@leyyo/cache-aside';
${HARNESS}
${START}

const models: Record<string, string> = { 'b-17': 'Trail Blazer', 'b-21': 'City Glide', 'b-30': 'Gravel One' };
const bikes = new CacheAside<{ model: string }>({
  name: 'bike',
  load: async (id) => (models[id] === undefined ? undefined : { model: models[id] }),
  loadMany: async (ids) => {
    out('loading', ids); // one WHERE id IN (...) for the whole batch
    return new Map(ids.filter((id) => models[id] !== undefined).map((id) => [id, { model: models[id]! }]));
  },
});
await bikes.read('b-17'); // a rider looked at b-17 a minute ago

const docked = await bikes.readMany(['b-17', 'b-21', 'b-30', 'b-99']);
out('docked', Object.fromEntries(docked));
${STOP}`,
      },
    ],
    nest: 'Not covered: every concurrent miss calls the source.',
  },
  {
    id: 'local',
    principles: ['12f-6', 'fail-fast'],
    level: 'scale',
    label: 'In the process, and on every pod',
    summary:
      '`local: { maxEntries }` (`CacheAsideLocal`) puts a layer in the process in front of the cache: at most `maxEntries` ids, values and "not found" alike, with the same TTLs (`ttlSeconds`, `missingTtlSeconds`); the least recently read id leaves first, and a read it answers reaches no cache server. With a cache server behind it, a value the layer holds is answered even when the server lost its key. Use it for values read on almost every call and changed rarely (a price plan, a permission snapshot), where even a round trip to Redis counts. `cache: false` keeps the values only there, for code without a cache server of its own (an SDK that runs inside other services). A local copy is a copy per pod, so a `forget` on one pod has to reach the others: `broadcast: { topic, publish }` (`CacheAsideBroadcast`) gives the topic of the cache-aside and how to publish on it (the application’s broker); `forget` drops the ids on its own pod at once and publishes `{ name, ids }` (`CacheAsideForgotten`), and every pod hears the topic through the hub of `@leyyo/core` in the broadcast mode, once the application gives the hub its broker (`hub.useTopics(brokerHubTopics(\'main\'))`), and drops those ids from its layer; a message of another cache-aside on the same topic is skipped. The edges: a `forget` while a load runs keeps that load’s answer out of the layer, so the next read loads again; a publish that fails is logged as a warning and the other pods keep their copies until their TTL, so the TTL stays the bound of how old a copy can get. The layers are checked together when the cache-aside is made: `maxEntries` must be a whole number from 1 up (`leyyo.cache.aside.invalid-local`), `cache: false` needs `local` (`leyyo.cache.aside.no-store`), links need a cache, since a link and its reference live there (`leyyo.cache.aside.links-need-cache`), and `broadcast` needs `local`, since a cache server is shared by every pod already (`leyyo.cache.aside.broadcast-without-local`).',
    examples: [
      {
        id: 'cache-local',
        title: 'Price plans in the SDK that runs inside other services',
        intro:
          'The pricing SDK is imported by six services, and none of them should need a Redis for it. It keeps price plans in the process: at most two ids here, where “not found” counts as one, and the plan read least recently leaves first.',
        kind: 'run',
        logs: false,
        code: `// packages/pricing-sdk/src/plans.ts
import { CacheAside } from '@leyyo/cache-aside';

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
  cache: false, // no cache server: only the process
  local: { maxEntries: 2 },
});

for (const id of ['p-day', 'p-none', 'p-day', 'p-none']) await plans.read(id); // two loads, then the layer
await plans.read('p-week'); // a third id: p-day was read least recently, so it leaves
await plans.read('p-day'); // loaded again`,
      },
      {
        id: 'cache-broadcast',
        title: 'A new price on one pod, heard by every pod',
        intro:
          "With a copy in every pod, a price changed on pod A would stay old on pod B until its TTL. A broadcast makes the `forget` travel. Two cache-asides of one name stand for the same service on two pods; hidden lines give the hub a broker in memory, which stands for `hub.useTopics(brokerHubTopics('main'))`, and a `publish` that stands for the broker’s.",
        kind: 'run',
        logs: false,
        code: `// packages/pricing-sdk/src/plans.ts
import { hub, type HubTopics } from '@leyyo/core';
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
    broadcast: { topic: 'pricing.plan-forgotten', publish }, // every pod hears every forget
  });
}
const podA = onPod('pod-a');
const podB = onPod('pod-b');
await hub.start(); // hide
await hub.whenSynced(); // hide

await podA.read('p-day');
await podB.read('p-day');

db.set('p-day', { id: 'p-day', hourlyEur: 10 }); // the new price, saved on pod A
await podA.forget(['p-day']);

const onB = await podB.read('p-day'); // pod B loads again
out('onB', onB?.hourlyEur);
await hub.stop(); // hide`,
      },
    ],
    nest: '`cache-manager` can stack a memory store in front of Redis (multiple stores), but a delete on one pod never reaches the memory of the others: each keeps its copy until its TTL, unless a pub/sub of your own clears it.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'scale',
    label: 'The errors of a cache, and a cache it can run without',
    summary:
      'Every driver maps its library’s failures to the same classes: a lost connection is `CacheUnavailableError` (503), a command without an answer in time `CacheTimeoutError` (504, 2 s by default, `commandTimeoutMs`), a limit of the server (`OOM`, `BUSY`, `LOADING`, a value too large) `CacheQuotaError` (429), a write that keeps losing to other writers `CacheConflictError` (409), any other error reply `CacheServerError`. Opening and closing answer with the same classes on every driver: `connect()` on a server that cannot be reached fails with `CacheUnavailableError` (a refused secret with `CacheServerError`, the driver’s own timeout with `CacheTimeoutError`), and a `close()` whose shutdown fails does too, never with an error of the driver’s library, which stays in the “Caused by” part of the stack; a caller that opens a connection itself catches the same classes as for a command, whatever the driver. An error of the platform (`ConfigLoadError`, a developer error) stays as it is, and a `connect` aborted through its signal ends with the reason of the abort. Only a lost connection marks the cache down. A cache is required like every connection: an eager one that cannot open stops the start, and one that opens on its first command fails that command (and tries again on the next). `.optional()` says the service runs without it: it starts, is probed again in the background, and its calls fail at once until it is back. For `CacheAside` a failing cache only costs a load: nothing is logged per call (a down cache would otherwise flood the logs), the read goes to the source. Mistakes in the code are developer errors, thrown before anything is sent: a TTL of 0 (`A cache TTL is a positive integer of seconds`), an empty key (`A cache key is not empty`), a revision of -1 (`A cache revision is a non-negative integer`). The messages are the English defaults: when an error goes out in an answer, `errorTexts` of `@leyyo/core` gives it in the caller’s language if the service has a text for that class, its params filling the placeholders.',
    examples: [
      {
        id: 'cache-errors',
        title: 'Redis restarted at lunchtime',
        intro:
          'During a Redis upgrade the cache was gone for a minute. Code that uses the cache directly gets a `CacheUnavailableError`, a 503; reads through `CacheAside` just went to the database, a little slower and without a line in the log per call. Closing the connection by hand stands for the restart.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.reader.ts
import { CacheHost, CacheUnavailableError, cache } from '@leyyo/cache';
import { CacheAside } from '@leyyo/cache-aside';
${HARNESS}
${START}

const bikes = new CacheAside<{ model: string }>({
  name: 'bike',
  load: async (id) => {
    out('loading', \`loading \${id}\`);
    return { model: 'Trail Blazer' };
  },
});
await cache.get().close(); // Redis goes away

try {
  await cache.get().get('rate:b-17'); // the direct call
} catch (e) {
  if (e instanceof CacheUnavailableError) out('error', e.message);
}

await bikes.read('b-17'); // through cache-aside: the source answers, every time
const bike = await bikes.read('b-17');
out('bike', bike);
${STOP}`,
      },
      {
        id: 'cache-optional',
        title: 'A service that starts even when Redis doesn’t',
        intro:
          'For the rates cache a missing Redis is an inconvenience, not a reason to stay down. One word in `main.ts` says so; the rest of the code is the same.',
        kind: 'code',
        code: `// src/main.ts
import { CACHE_REDIS_CONFIG, CacheRedis } from '@leyyo/cache-redis';

CacheRedis.configure(CACHE_REDIS_CONFIG).optional().attach();
// down when it opens (at the start when eager, else on its first command): logged once,
// probed in the background, back once it answers a ping;
// its health check says required: false and lists the classes that use it`,
      },
    ],
    nest: 'The errors of the store library (`ioredis`, Keyv) reach the caller as they are; a Redis that is down at the start either stops it or leaves `cache-manager` to fail every call, decided by hand.',
  },
  {
    id: 'named',
    principles: ['12f-3'],
    level: 'scale',
    label: 'Several caches, the environment and the drivers',
    summary:
      "A service may hold several caches: `main` for records, `sessions` on another Redis. `CacheRedis.named('sessions').configure(CACHE_REDIS_CONFIG)` reads its own keys, `CACHE_REDIS_SESSIONS_URL`, ...; `cache.get('sessions')` gives it, and `cache.find(name)` answers `undefined` for a name nobody attached. Each connection tells its `name`, `tech`, `prefix` and `canScan`. The URL is a secret (it may hold a password): it has no alias, and the hooks of the platform send it as a digest. Two drivers speak to Redis, through node-redis (`@leyyo/cache-redis`) and ioredis (`@leyyo/cache-ioredis`); `@leyyo/cache-memcached` speaks to Memcached; `@leyyo/cache-upstash` (experimental, no stability promise yet) speaks to Upstash Redis over its REST API (HTTPS, through `@upstash/redis`): every command is one HTTP request and no socket stays open, so it runs where a Redis socket does not, serverless functions, edge runtimes, short-lived jobs. `CacheUpstash` takes `CACHE_UPSTASH_CONFIG` (`CACHE_UPSTASH_URL`, `CACHE_UPSTASH_TOKEN`, a secret, `CACHE_UPSTASH_PREFIX`, `CACHE_UPSTASH_COMMAND_TIMEOUT_MS`, `CACHE_UPSTASH_EAGER`, `CACHE_UPSTASH_INSECURE_REASON`) and the options of `new Redis(...)` of `@upstash/redis` in `.native(...)`; `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` of the Upstash SDK are not read, since the token is a secret and the keys have no aliases. Everything of the cache works as on Redis: the revision-guarded writes, `retire`, the links and references run the same Lua scripts (`EVAL` over REST), several writes go as one transaction (`MULTI` of the REST API), `deleteByPrefix` walks the keys with `SCAN`. Leyyo turns off `automaticDeserialization` and, unless `.native(...)` sets them, the library’s retries (a failed request fails the command, and the caller’s own retry decides) and its telemetry. A limit of the plan (a request or daily limit) is `CacheQuotaError`, a refused token `CacheServerError`, a request that fails `CacheUnavailableError`; off loopback the URL must be `https://` (`leyyo.core.transport.refused`, unless the connection has an exception with its reason). Its tests run against the REST emulator `ly-upstash` (serverless-redis-http over `ly-redis`) or a real database. Their API is the same; Memcached has no `SCAN`, so `deleteByPrefix` is refused there (`canScan`). Each driver class (`CacheRedis`, `CacheIoredis`, `CacheMemcached`) takes its config by its FQN (`CACHE_REDIS_CONFIG`, `CACHE_IOREDIS_CONFIG`, `CACHE_MEMCACHED_CONFIG`) and its library’s own options in `.native(...)`: `CacheRedisSetup` the options of node-redis’s `createClient` (the URL of the config wins, and the offline queue stays off), `CacheIoredisSetup` those of ioredis (Leyyo keeps `lazyConnect`, `enableOfflineQueue` and `keyPrefix` and ignores them with a warning; the connection itself opens on its first command, or at the start when eager), `CacheMemcachedSetup` those of memcache-client without its server, which is `CACHE_MEMCACHED_SERVER` (`host:port`). With ioredis, commands fail at once while the connection is down and ioredis reconnects on its own. Memcached takes keys of at most 250 bytes without whitespace, keeps a TTL of more than 30 days as a point in time, and does links and references in steps.",
    examples: [
      {
        id: 'cache-named',
        title: 'Sessions on a Redis of their own',
        intro:
          'When the records cache filled up one evening, Redis evicted sessions too, and riders were logged out mid-ride. Sessions now live on a second Redis with its own name, its own keys and its own prefix. On this page two memory caches stand for the two servers.',
        kind: 'run',
        logs: false,
        code: `// src/auth/session.store.ts
import { CacheHost, cache } from '@leyyo/cache';
${HARNESS}

// src/main.ts
function main(): void {
  CacheMemory.configure({ prefix: 'bikes' }).attach(); // CacheRedis.configure(CACHE_REDIS_CONFIG)
  CacheMemory.named('sessions').configure({ prefix: 'auth' }).attach(); // CacheRedis.named('sessions'): CACHE_REDIS_SESSIONS_*
}
const app = await testKit.app({ classes: [CacheHost], setup: main }); // hide

const sessions = cache.get('sessions');
await sessions.set('session:s-1', 'u-7', 1800);

out('fullKey', sessions.fullKey('session:s-1'));
const inMain = await cache.get().get('session:s-1'); // the records cache never sees it
out('inMain', inMain);
const reports = cache.find('reports'); // nobody attached one
out('reports', reports);
${STOP}`,
      },
    ],
    nest: 'One `CacheModule.register` per store; a second Redis is a second module with its own token, its URL read by hand.',
  },
  {
    id: 'topology',
    level: 'scale',
    label: 'One Redis, a cluster or a proxy',
    summary:
      'Redis runs as one server (or a primary with Sentinel), as a Redis Cluster, or behind a proxy that shares the keys (Twemproxy). **Redis Sentinel is `@leyyo/cache-ioredis` only** (2.0.32): a connection without `.cluster()` or `.proxy()` takes ioredis’s own `sentinels`, `name`, `sentinelPassword` and `sentinelTLS` in `.native(...)` (read the addresses from the application’s config: there are no `CACHE_IOREDIS_*` keys for them); of the `url` only the user, the password, the database and `rediss:` count. An empty `sentinels` or a missing `name` is `leyyo.cache.ioredis.sentinel-options` at attach, and leyyo turns on `failoverDetector` and a `sentinelCommandTimeout` so the connection leaves the old primary when the sentinels tell the switch. `@leyyo/cache-redis` (node-redis) does not follow a failover: the URL of a sentinel is refused when it opens (`leyyo.cache.redis.wrong-topology`), and a connection to the primary itself stayed on the old server after an ordered failover, refused every write (`READONLY`) from 11 s on. Earlier pages named Sentinel as supported by it; it never was. The setup says which, once: nothing for one server, `.cluster()` or `.proxy()`. On one server the scripts of several keys run as one atomic command; on a cluster the commands of several keys go key by key and the scripts take steps; behind a proxy the driver speaks RESP2 without the commands a proxy refuses. A connection set up as one server asks its server what it is before it opens, so a cluster node or a proxy is a developer error when it opens (`leyyo.cache.redis.wrong-topology`: at the start when eager, else on the first command) instead of `MOVED` errors later. A command without an answer in time replaces the client of one server, since a socket to a server lost without a reset would wait for about 15 minutes. `.cluster()` and `.proxy()` belong to `CacheTopologySetup`, the setup of the two Redis drivers (`CacheRedisSetup`, `CacheIoredisSetup`); the topology is set once, so a second call is a developer error (`leyyo.cache.topology-repeated`), and a connection tells its own as `topology`, one of `CacheTopologyItems` (`standalone`, `cluster`, `proxy`), which the hooks report too. Behind a proxy `canScan` is false, so `deleteByPrefix` is refused there as on Memcached. For package authors: a driver of another area that runs on Redis but needs one server (search, vector, time series and pub/sub on Redis, whose commands do not span the shards of a cluster and do not pass a proxy) checks its connection with `redisSingleServer` of `@leyyo/cache-redis`: `assertShareable` refuses a cache connection set up with `.cluster()` or `.proxy()`, and `verify` asks the server itself when the connection opens (`PING`, then `INFO cluster`; a refused `INFO` is a proxy, `cluster_enabled:1` a cluster node, an ACL that denies `INFO` counts as one server), both as `leyyo.cache.redis.not-single-server`; `kindOf` answers what the server is. `CacheRedisSetup.singleServer(user)` asks for the same check on a connection the driver opens itself.',
    examples: [
      {
        id: 'cache-topology',
        title: 'Three Redis setups in one service, and the mistakes they refuse',
        intro:
          'Velo’s records cache is one server, the shared cache of the platform team a cluster, and the edge cache sits behind Twemproxy. Each says so once in `main.ts`; nothing else in the code changes. A setup that says it twice fails while it is written, before anything connects (shown, not run: a setup joins the pool once it is created).',
        kind: 'code',
        code: `// src/main.ts
import { CacheTopologyItems } from '@leyyo/cache';
import { CACHE_REDIS_CONFIG, CacheRedis } from '@leyyo/cache-redis';

CacheRedis.configure(CACHE_REDIS_CONFIG).attach(); // one server, or a primary with Sentinel
CacheRedis.named('shared').configure(CACHE_REDIS_CONFIG).cluster().attach(); // CACHE_REDIS_SHARED_URL: the first node
CacheRedis.named('edge').configure(CACHE_REDIS_CONFIG).proxy().attach(); // behind Twemproxy
// CACHE_REDIS_COMMAND_TIMEOUT_MS=2000 bounds every command (0: no limit)

CacheTopologyItems; // ['standalone', 'cluster', 'proxy']
CacheRedis.create().cluster().proxy();
// DeveloperError leyyo.cache.topology-repeated: The topology is set once { topology: 'cluster', given: 'proxy' }
CacheRedis.create('search').singleServer({ area: 'search', name: 'main' }).cluster();
// DeveloperError leyyo.cache.topology-repeated: The topology is set once { topology: 'single-server', given: 'cluster' }`,
        result:
          'The last two setups throw while they are written; a connection set up as one server that turns out to be a cluster node or a proxy fails when it opens instead (`leyyo.cache.redis.wrong-topology`, or `leyyo.cache.redis.not-single-server` after `.singleServer(...)`).',
      },
    ],
    nest: 'The store of Keyv takes the URL; a cluster is a client built by hand (`new Redis.Cluster(...)`), and nothing checks that the URL points to what the code expects.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      '`connectionScope` of the options (`CacheConnectionScope`, a literal whose values `CacheConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when the connection is eager, else on its first command) and shares it with every command until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `cache.get(name).connectionScope` tells the scope, once the config is loaded for a connection that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (Redis, ioredis, Memcached and the memory cache); `request` on one is the developer error `leyyo.cache.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when a connection opens: a `process` connection is still left for its first command unless it is eager. A connection of the `request` scope never opens at start, also on a driver that opens at start by default: `eager: true` in its options, or `CACHE_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.cache.eager-request`, at `.attach()` for options in code or at start for a config, and `CACHE_EAGER=true` fails the start with it too while such a connection is attached.',
    examples: [
      {
        id: 'cache-connection-scope',
        title: 'The rate cache with one client per request, refused',
        intro:
          'The rate cache is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it.',
        source: 'cache-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { CacheConnectionScopeItems, CacheHost, cache } from '@leyyo/cache';
import { testTool } from '@leyyo/core/testing'; // hide
${HARNESS}

out('scopes', CacheConnectionScopeItems);
${START}
out('connectionScope', cache.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => CacheMemory.create().configure({ connectionScope: 'request' }).attach()));
${STOP}`,
      },
    ],
    nest: 'A store of Keyv lives as long as the module; nothing says how long its client lives.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics, hooks and a clear by hand',
    summary:
      "`CacheHost` gives every connection a health check, `cache-<name>`, non-critical, and `cacheMetrics` counts its requests: `cache_requests_total` (`connection`, `op`, `result`: `hit`, `miss`, `ok`, `error`) and `cache_operation_duration_seconds`; they reach the endpoints once the application imports `@leyyo/app-infra`. A connection not opened yet is `UP` with `connection: 'idle'`, without a ping, so readiness never waits for it. A hook (`cache.hook(...)`) is told when a connection opens and closes, with how it was configured and where each key came from; secret fields go out as an HMAC digest. `deleteByPrefix(prefix)` removes every key under a prefix with `SCAN`, for a clear asked by an operator; never in the path of a request, since a scan walks every key of the server.",
    examples: [
      {
        id: 'cache-operations',
        title: 'A line in the start-up log for every cache',
        intro:
          'Ops wanted to see in the start-up log which caches a pod opened, and in the shutdown log that they were closed. A hook on the area, attached in `main.ts` before the start, is told both. The memory cache stands for Redis here and opens at the start by default; a Redis cache that is not eager is heard at its first command.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { CacheHost, cache } from '@leyyo/cache';
${HARNESS}

function main(): void {
  cache.hook({
    opened: (event) => {
      out('opened', { area: event.area, tech: event.tech, name: event.name });
    },
    closed: (event) => {
      out('closed', event.name);
    },
  });
  CacheMemory.configure({ prefix: 'bikes' }).attach(); // hide
}
const app = await testKit.app({ classes: [CacheHost], setup: main }); // hide
await app.stop(); // hide`,
      },
      {
        id: 'cache-operations-prefix',
        title: 'Clearing every rate after the spring price change',
        intro:
          'Pricing changed every rate at once for spring. Instead of waiting ten minutes, an operator runs a task that clears the keys under `rate:`; the bike models stay cached.',
        kind: 'run',
        logs: false,
        code: `// src/tasks/clear-rates.task.ts, run by an operator
import { CacheHost, cache } from '@leyyo/cache';
${HARNESS}
${START}
const bikes = cache.get();
await bikes.setMany([['rate:b-17', '9'], ['rate:b-21', '6'], ['model:b-17', 'Trail Blazer']], 600); // hide

const removed = await bikes.deleteByPrefix('rate:'); // a SCAN: never in the path of a request
out('removed', removed);
const left = await bikes.getMany(['rate:b-17', 'model:b-17']);
out('left', left);
${STOP}`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and a Redis indicator written by hand; metrics through a library of your choice.',
  },
  {
    id: 'primitives',
    level: 'extend',
    label: 'Sets, references and links: an index of your own',
    summary:
      'The pieces cache-aside is built of are public, for a cache of another shape: `setIfAbsent(key, value, ttl)` writes only a missing key (`SET NX EX` on Redis, `add` on Memcached), so one of concurrent callers wins; `addToSet` and `members` keep sets of strings (the keys that belong to a record); `addRefs(ref, keys, ttl)` keeps a reference set of full keys; `setLinked({ target, links, ref, value })` writes a value, links that hold its full key and the reference of those links together; `follow(link)` reads the value a link points to and drops a link whose target is gone; `purge(refs, keys)` removes reference sets with every key they hold. On one Redis server each of the last three is one atomic script; on a cluster and elsewhere they take steps.',
    examples: [
      {
        id: 'cache-primitives',
        title: 'Which bikes are at Kadıköy right now',
        intro:
          'The docks report their bikes every minute, sometimes the same bike twice. A set keeps each bike once, and its TTL makes a dock that stops reporting empty out on its own.',
        kind: 'run',
        logs: false,
        code: `// src/stations/dock-report.listener.ts
import { CacheHost, cache } from '@leyyo/cache';
${HARNESS}
${START}
const docks = cache.get();

await docks.addToSet('shop:kadikoy:bikes', ['b-17', 'b-21'], 600); // 08:00
await docks.addToSet('shop:kadikoy:bikes', ['b-21', 'b-30'], 600); // 08:01, b-21 again

const atKadikoy = await docks.members('shop:kadikoy:bikes');
out('atKadikoy', atKadikoy.sort());
${STOP}`,
      },
      {
        id: 'cache-primitives-links',
        title: 'A bike found by its slug or its frame, and forgotten in one go',
        intro:
          'What `readBy` and `forget` of cache-aside do, by hand: a link holds the full key of the value, a reference holds the links, and purging the reference takes every link with it.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/bike-index.ts
import { CacheHost, cache } from '@leyyo/cache';
${HARNESS}
${START}
const bikes = cache.get();

await bikes.setLinked({ target: 'bike:b-17', links: ['slug:trail-blazer', 'frame:WTU-0042'], ref: 'ref:b-17', value: '{"model":"Trail Blazer"}' }, 600);

const link = await bikes.get('slug:trail-blazer'); // a link holds the value's full key
out('link', link);
const bySlug = await bikes.follow('slug:trail-blazer');
out('bySlug', bySlug);

// The bike is deleted: the reference, every link it holds, and the value
await bikes.purge(['ref:b-17'], ['bike:b-17']);
const byFrame = await bikes.get('frame:WTU-0042');
out('byFrame', byFrame);
${STOP}`,
      },
    ],
    nest: 'Not covered: the client of the store and its own scripts, written by hand.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A cache the platform has no driver for (Valkey speaks Redis already; a cloud cache with its own protocol does not) gets one by extending `CacheBase`, with a setup of `CacheSetup`: the driver opens and closes its library’s client (`open`, `shut`, never `connect` or `close`, which the base keeps for the lifecycle and the hooks), reads and writes keys (`readOne`, `readMany`, `writeMany`, `writeIfNewer`, `writeRetired`, `remove`, `addMembers`, `readMembers`) and maps its library’s failures in `errorClassOf`. The base maps what `open` and `shut` throw with that same mapping, so `connect()` and `close()` answer with the cache errors without code of the driver. The base gives it the rest: the pool, the prefix, the checks of every key and TTL, the links and references in steps, health checks, metrics and hooks. `cacheSuite` of `@leyyo/cache-testing` is the shared suite every driver passes against a real server, and `cacheDownSuite` the one it passes without a server: against a port nobody listens on, `connect`, `ping` and a command fail with `CacheUnavailableError`, a second `connect` tries again, and `close` after a failed `connect` ends cleanly (`@leyyo/cache/testing` keeps only `CacheMemory` and loads without Vitest). A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor the area’s key decides: `false` on `CacheBase`, `true` on `CacheMemory`, which opens nothing real.',
    examples: [
      {
        id: 'cache-own-driver',
        title: 'A driver for the cloud cache the platform team picked',
        intro:
          'The platform team moved to a managed cache with its own protocol. A driver writes the reads, the writes and how its errors map; `CacheMemory` of `@leyyo/cache/testing` is a complete one to read.',
        kind: 'code',
        code: `// packages/cache-acme/src/cache-acme.ts
import { CacheBase, CacheSetup, CacheUnavailableError, type CacheErrorClass, type CacheOptions, type CacheSettings } from '@leyyo/cache';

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
    return isConnectionLost(e) ? CacheUnavailableError : undefined; // marks the cache down
  }
}

// packages/cache-acme/test/acme.test.ts: what every driver passes
cacheSuite(3, () => CacheAcme.create().configure({ url: process.env.CACHE_ACME_URL! }));

// packages/cache-acme/test/down.test.ts: what every driver does without its server
afterEach(() => {
  cache.$testReset();
});

cacheDownSuite(4, (name) =>
  CacheAcme.create(name).configure({ url: 'acme://127.0.0.1:1', prefix: 't' }).attach(),
);`,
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
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap when `eager` (the memory cache by default), else on its first command',
  },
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
