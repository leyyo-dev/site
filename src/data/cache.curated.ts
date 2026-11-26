/**
 * The cache page (`/cache/`), in four parts: a connection and its keys, cache-aside with its
 * entries of "not found", `@Cacheable` on service methods; revisions that keep an old value out,
 * secondary keys, one load per key, the errors and an optional cache, named connections and the
 * topology of Redis; sets, references and links for an index of your own, and a driver of your
 * own. The examples run on `CacheMemory` of `@leyyo/cache/testing` (nothing to install), which
 * behaves like the Redis driver, TTLs included. Each example's code is shown as it is written
 * here and run as it is by `npm run examples:generate cache` (`commands/examples.cjs`); its
 * outputs go into `cache.generated.json`.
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
const main = cache.get();
await main.set('rate:b-17', '9', 600);
await main.setMany([['rate:b-21', '6'], ['rate:b-30', '8']], 600);
out('one', await main.get('rate:b-17'));
out('many, in the order of the keys', await main.getMany(['rate:b-30', 'rate:b-99', 'rate:b-21']));
out('removed', await main.delete(['rate:b-21', 'rate:b-99']));
out('the key the server keeps', main.fullKey('rate:b-17'));
await app.stop();`,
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
      '`CacheAside` of `@leyyo/cache-aside` is the read every service writes again: the cache first, then its entry of "not found", then the loader, and what the loader answered is kept: the value for `ttlSeconds` (10 minutes), "not found" for `missingTtlSeconds` (5 minutes), so an id that does not exist never reaches the database again and again. One `CacheAside` per kind of value, with its name and its loaders; code reads and forgets by id only. `forget(ids)` is the invalidation of every write, an insert too: a value and its "not found" share one key. Values are kept as tagged JSON (`cacheAsideCodec`), so a `Date` and a `bigint` come back as they went in; `serialize` and `deserialize` of the options replace it, and their text never starts with `!`, the mark of "not found" (`leyyo.cache.aside.reserved-value`). A kept text that cannot be read (corrupt, or written by something else) is a miss, with a warning: the loader runs and its answer replaces it.',
    examples: [
      {
        id: 'cache-aside',
        title: 'Bikes read through the cache',
        intro:
          'The loader counts its calls: a second read of a bike, and of a bike that does not exist, never reaches it.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

interface Bike { id: string; model: string; hourlyEur: number; since: Date }
const store = new Map<string, Bike>([['b-17', { id: 'b-17', model: 'Trail Blazer', hourlyEur: 9, since: new Date('2026-03-01T00:00:00Z') }]]);
const loads: string[] = [];

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'bikes' }).attach() });
const bikes = new CacheAside<Bike>({
  name: 'bike',
  load: async (id) => {
    loads.push(id);
    return store.get(id);
  },
});
const first = await bikes.read('b-17');
const second = await bikes.read('b-17');
out('read twice', { model: second?.model, since: second?.since, isDate: second?.since instanceof Date, isSameObject: first === second });
await bikes.read('b-99');
await bikes.read('b-99');
out('the loader was called for', loads);

store.set('b-99', { id: 'b-99', model: 'Volt City', hourlyEur: 11, since: new Date('2026-11-20T00:00:00Z') });
await bikes.forget(['b-99']); // after the insert: its "not found" goes
out('after the insert and forget', (await bikes.read('b-99'))?.model);
out('the loader was called for', loads);
await app.stop();`,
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
out('kept as', text);
const back = cacheAsideCodec.deserialize(text) as { since: Date; odometerM: bigint };
out('read back', { since: back.since instanceof Date, odometerM: typeof back.odometerM, isExact: back.odometerM === 9007199254740993n });`,
      },
    ],
    nest: 'No such layer: `cache-manager` keeps what it is given; the read, a missing record (`undefined` is not kept), the TTLs and the invalidation are written in each service.',
  },
  {
    id: 'cacheable',
    level: 'beginner',
    label: '@Cacheable and @CacheEvict on service methods',
    summary:
      'The same cache-aside on any async method of a class, Spring’s way: `@Cacheable({ name })` keeps the answer under the method’s one string or number argument (or `key` for other methods), `@CacheEvict({ name })` drops it once its own method succeeded. `context` names fields of the call’s context the answer depends on beside its arguments, the tenant, the language, the user: their values become part of the key, so callers of another tenant never get each other’s values, and a field marked as personal data goes in as a hash. Methods that share a name share their values; calls of one key at the same time run the method once. `@CacheEvict` builds its key from the options of the `@Cacheable` of its name (its context fields, its connection), taken when that class is defined, so a pod that never read the name still drops the key another pod put into the shared cache; a local layer (`local` of `CacheAside`) of another pod is not reached, which is what `broadcast` is for. A name that no `@Cacheable` of the process has is a developer error, `leyyo.cache.aside.evict-unknown`: the key could not be built, so nothing would be dropped. It is thrown when the evicting method is called, before the method itself runs, so the call fails without making its change; a test of the method finds it at once.',
    examples: [
      {
        id: 'cache-cacheable',
        title: 'Hourly rates of a shop, per tenant',
        intro:
          'The rate depends on the tenant of the call: two tenants get their own values, and a change drops only its own.',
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
let calls = 0;

class RateService {
  @Cacheable({ name: 'hourly-rate', ttlSeconds: 300, context: [shop.tokens.tenant] })
  async rate(kind: string): Promise<number | undefined> {
    calls++;
    return rates[\`\${shop.tenant}:\${kind}\`];
  }

  @CacheEvict({ name: 'hourly-rate' })
  async setRate(kind: string, eur: number): Promise<void> {
    rates[\`\${shop.tenant}:\${kind}\`] = eur;
  }
}

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'bikes' }).attach() });
const service = new RateService();
const as = (tenant: string, work: () => Promise<unknown>) => asl.run('http', () => (shop.setAll({ tenant }), work()));

out('izmir, twice', [await as('izmir', () => service.rate('city')), await as('izmir', () => service.rate('city'))]);
out('ankara', await as('ankara', () => service.rate('city')));
out('the method ran', calls);
await as('izmir', () => service.setRate('city', 5));
out('after izmir changed its rate', { izmir: await as('izmir', () => service.rate('city')), ankara: await as('ankara', () => service.rate('city')), calls });
await app.stop();`,
      },
      {
        id: 'cache-evict-unknown',
        title: 'An eviction under a misspelled name',
        intro:
          'The rates are cached as `hourly-rate`; the method that changes them drops `hourly-rates`. The call fails before its write, so the rate stays 6.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheEvict, Cacheable } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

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

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'bikes' }).attach() });
const service = new RateService();
out('the rate', await service.rate('city'));
await service.setRate('city', 5).catch((e: unknown) =>
  out('setRate', e instanceof DeveloperError ? { error: e.code, name: e.params['name'], target: e.params['target'] } : e),
);
out('the store still has', rates.city);
out('the rate, still cached', await service.rate('city'));
await app.stop();`,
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
        title: 'A slow read loses to a write',
        intro:
          'The revisions by hand first; then a load that began before the write, which `CacheAside` keeps out.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'bikes' }).attach() });
const main = cache.get();
out('revision 5 written', await main.setIfNewer('bike:b-17', '{"hourlyEur":9}', 5, 600));
out('revision 4 refused', await main.setIfNewer('bike:b-17', '{"hourlyEur":8}', 4, 600));
await main.retire('bike:b-17', 7, 600);
out('after retire 7', { value: (await main.get('bike:b-17')) ?? null, 'revision 6 written': await main.setIfNewer('bike:b-17', '{"hourlyEur":7}', 6, 600) });

let hourlyEur = 9;
let started = () => {};
let open = () => {};
const isStarted = new Promise<void>((resolve) => (started = resolve));
const gate = new Promise<void>((resolve) => (open = resolve));
let isFirst = true;
const bikes = new CacheAside<{ hourlyEur: number }>({
  name: 'bike',
  load: async () => {
    const seen = hourlyEur; // the read takes the record...
    if (isFirst) {
      isFirst = false;
      started();
      await gate; // ...and is slow to write it
    }
    return { hourlyEur: seen };
  },
});
const slow = bikes.read('b-21');
await isStarted;
hourlyEur = 12; // the write
await bikes.forget(['b-21']);
open();
out('the slow read answers what it saw', (await slow)?.hourlyEur);
out('the next read loads again, and keeps it', [(await bikes.read('b-21'))?.hourlyEur, (await bikes.read('b-21'))?.hourlyEur]);
await app.stop();`,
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
        intro: 'The frame number changes; the old one is dropped with the value.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

interface Bike { id: string; frame: string; model: string }
const store = new Map<string, Bike>([['b-17', { id: 'b-17', frame: 'WTU-0042', model: 'Trail Blazer' }]]);
const byFrame = (frame: string) => [...store.values()].find((b) => b.frame === frame);
const loads: string[] = [];

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'bikes' }).attach() });
const bikes = new CacheAside<Bike>({
  name: 'bike',
  load: async (id) => (loads.push(\`id \${id}\`), store.get(id)),
  idOf: (b) => b.id,
  links: { frame: { load: async (frame) => (loads.push(\`frame \${frame}\`), byFrame(frame)), keyOf: (b) => b.frame } },
});
await bikes.readBy('frame', 'WTU-0042');
out('by frame, then by id', { model: (await bikes.readBy('frame', 'WTU-0042'))?.model, byId: (await bikes.read('b-17'))?.model });
out('loads', loads);

store.set('b-17', { id: 'b-17', frame: 'WTU-0099', model: 'Trail Blazer' }); // a new frame number
await bikes.forget(['b-17']);
out('after the change', { old: (await bikes.readBy('frame', 'WTU-0042'))?.model ?? null, new: (await bikes.readBy('frame', 'WTU-0099'))?.model });
out('loads', loads);
await app.stop();`,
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
        title: 'Fifty reads at once, a batch, a failing source',
        intro: 'The loaders count their calls.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'bikes' }).attach() });
let loads = 0;
let batches: string[][] = [];
let isDown = false;
const bikes = new CacheAside<{ model: string }>({
  name: 'bike',
  load: async (id) => {
    loads++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    if (isDown) throw new Error('database is down');
    return { model: \`model of \${id}\` };
  },
  loadMany: async (ids) => {
    batches.push([...ids]);
    return new Map(ids.filter((id) => id !== 'b-99').map((id) => [id, { model: \`model of \${id}\` }]));
  },
});
const answers = await Promise.all(Array.from({ length: 50 }, () => bikes.read('b-17')));
out('fifty reads at once', { loads, answers: new Set(answers.map((a) => a?.model)).size });

const many = await bikes.readMany(['b-17', 'b-21', 'b-30', 'b-99']);
out('a batch: the cache once, the source once for the rest', { batches, found: [...many].map(([id, b]) => [id, b?.model ?? null]) });

isDown = true;
const failed = await Promise.allSettled([bikes.read('b-40'), bikes.read('b-40')]);
isDown = false;
out('a failing source', { results: failed.map((r) => r.status), loads, next: (await bikes.read('b-40'))?.model });
await app.stop();`,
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
      '`local: { maxEntries }` (`CacheAsideLocal`) puts a layer in the process in front of the cache: at most `maxEntries` ids, values and "not found" alike, with the same TTLs (`ttlSeconds`, `missingTtlSeconds`); the least recently read id leaves first, and a read it answers reaches no cache server. Use it for values read on almost every call and changed rarely (a price plan, a permission snapshot), where even a round trip to Redis counts. `cache: false` keeps the values only there, for code without a cache server of its own (an SDK that runs inside other services). A local copy is a copy per pod, so a `forget` on one pod has to reach the others: `broadcast: { topic, publish }` (`CacheAsideBroadcast`) gives the topic of the cache-aside and how to publish on it (the application’s broker); `forget` drops the ids on its own pod at once and publishes `{ name, ids }` (`CacheAsideForgotten`), and every pod hears the topic through the hub of `@leyyo/core` in the broadcast mode, once the application gives the hub its broker (`hub.useTopics(brokerHubTopics(\'main\'))`), and drops those ids from its layer; a message of another cache-aside on the same topic is skipped. The edges: a `forget` while a load runs keeps that load’s answer out of the layer, so the next read loads again; a publish that fails is logged as a warning and the other pods keep their copies until their TTL, so the TTL stays the bound of how old a copy can get. The layers are checked together when the cache-aside is made: `maxEntries` must be a whole number from 1 up (`leyyo.cache.aside.invalid-local`), `cache: false` needs `local` (`leyyo.cache.aside.no-store`), links need a cache, since a link and its reference live there (`leyyo.cache.aside.links-need-cache`), and `broadcast` needs `local`, since a cache server is shared by every pod already (`leyyo.cache.aside.broadcast-without-local`).',
    examples: [
      {
        id: 'cache-local',
        title: 'Price plans kept in the process',
        intro:
          'Without a cache server first, two ids at most; then the layer in front of a cache, whose key is removed by hand; then the checks.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

interface Plan { id: string; hourlyEur: number }
const plans = new Map<string, Plan>([['p-day', { id: 'p-day', hourlyEur: 9 }], ['p-week', { id: 'p-week', hourlyEur: 7 }]]);
const loads: string[] = [];
const load = async (id: string) => (loads.push(id), plans.get(id));

const inProcess = new CacheAside<Plan>({ name: 'plan', load, cache: false, local: { maxEntries: 2 } });
for (const id of ['p-day', 'p-none', 'p-day', 'p-none']) await inProcess.read(id);
out('two ids kept, "not found" too', loads);
await inProcess.read('p-week'); // a third id: p-day was read least recently
await inProcess.read('p-day');
out('the least recently read left', loads);

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'pricing' }).attach() });
loads.length = 0;
const layered = new CacheAside<Plan>({ name: 'plan', load, local: { maxEntries: 1000 } });
await layered.read('p-week');
const removed = await cache.get().delete(['plan:@:{p-week}']); // gone from the cache server
out('the layer answers, the server is not asked', { removed, hourlyEur: (await layered.read('p-week'))?.hourlyEur, loads });
await app.stop();

const keyOf = (options: object) => {
  try {
    new CacheAside<Plan>({ name: 'plan', load, ...options });
    return 'made';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};
const broadcast = { topic: 'pricing.plan-forgotten', publish: async () => {} };
out('the checks', {
  'local: { maxEntries: 0 }': keyOf({ local: { maxEntries: 0 } }),
  'cache: false': keyOf({ cache: false }),
  'cache: false with links': keyOf({ cache: false, local: { maxEntries: 10 }, idOf: (p: Plan) => p.id, links: { code: { load, keyOf: (p: Plan) => p.id } } }),
  'broadcast without local': keyOf({ broadcast }),
});`,
      },
      {
        id: 'cache-broadcast',
        title: 'A forget heard by every pod',
        intro:
          "Two cache-asides of one name stand for the same service on two pods; a topic source in memory stands for `brokerHubTopics('main')` and the broker behind it.",
        kind: 'run',
        logs: false,
        code: `import { hub, type HubTopics } from '@leyyo/core';
import { CacheAside, type CacheAsideForgotten } from '@leyyo/cache-aside';

interface Plan { id: string; hourlyEur: number }
const plans = new Map<string, Plan>([['p-day', { id: 'p-day', hourlyEur: 9 }]]);
const loads: string[] = [];
const published: CacheAsideForgotten[] = [];

// The broker, in memory: what is published reaches every subscriber at once.
type Handler = Parameters<HubTopics['subscribe']>[1];
const handlers: Handler[] = [];
hub.useTopics({ subscribe: async (_topics, handler) => (handlers.push(handler), async () => {}) }); // main.ts: hub.useTopics(brokerHubTopics('main'))
const publish = async (topic: string, data: CacheAsideForgotten) => {
  published.push(data); // brokers.get().publish(topic, { data })
  for (const handler of handlers) await handler(topic, undefined, data);
};

const onPod = (pod: string) =>
  new CacheAside<Plan>({
    name: 'plan',
    load: async (id) => (loads.push(\`\${pod} \${id}\`), plans.get(id)),
    cache: false,
    local: { maxEntries: 1000 },
    broadcast: { topic: 'pricing.plan-forgotten', publish },
  });
const podA = onPod('pod-a');
const podB = onPod('pod-b');
await hub.start();
await hub.whenSynced();

out('both pods read', [(await podA.read('p-day'))?.hourlyEur, (await podB.read('p-day'))?.hourlyEur, (await podB.read('p-day'))?.hourlyEur]);
plans.set('p-day', { id: 'p-day', hourlyEur: 10 }); // the write, on pod A
await podA.forget(['p-day']);
out('published', published);
out('both read the new price', [(await podA.read('p-day'))?.hourlyEur, (await podB.read('p-day'))?.hourlyEur]);
await publish('pricing.plan-forgotten', { name: 'rate', ids: ['p-day'] }); // another cache-aside on the topic
out('a forget of another name is skipped', (await podB.read('p-day'))?.hourlyEur);
out('loads', loads);
await hub.stop();`,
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
      'Every driver maps its library’s failures to the same classes: a lost connection is `CacheUnavailableError` (503), a command without an answer in time `CacheTimeoutError` (504, 2 s by default, `commandTimeoutMs`), a limit of the server (`OOM`, `BUSY`, `LOADING`, a value too large) `CacheQuotaError` (429), a write that keeps losing to other writers `CacheConflictError` (409), any other error reply `CacheServerError`. Only a lost connection marks the cache down. A cache is required like every connection: one that cannot open stops the start. `.optional()` says the service runs without it: it starts, is probed again in the background, and its calls fail at once until it is back. For `CacheAside` a failing cache only costs a load: nothing is logged per call, the read goes to the source. Mistakes in the code (a TTL of 0, an empty key) are developer errors, thrown before anything is sent.',
    examples: [
      {
        id: 'cache-errors',
        title: 'A cache that went away, and mistakes in the code',
        intro:
          'The connection is closed by hand to stand for a lost one; the cache-aside still answers from its source.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { CacheAside } from '@leyyo/cache-aside';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'bikes' }).attach() });
const main = cache.get();
const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, status: error.params['$status'] ?? null, message: error.message });
  }
};
await failure('a TTL of 0', () => main.set('rate:b-17', '9', 0));
await failure('an empty key', () => main.get(''));
await failure('a revision of -1', () => main.setIfNewer('rate:b-17', '9', -1, 600));

let loads = 0;
const bikes = new CacheAside<{ model: string }>({ name: 'bike', load: async () => (loads++, { model: 'Trail Blazer' }) });
await main.close(); // the server went away
await failure('a get on a lost connection', () => main.get('rate:b-17'));
out('the cache-aside reads the source', { model: (await bikes.read('b-17'))?.model, again: (await bikes.read('b-17'))?.model, loads });
await app.stop();`,
      },
      {
        id: 'cache-optional',
        title: 'A cache the service can run without',
        intro: 'Where it is defined, in `main.ts`; the rest of the code is the same.',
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
      "A service may hold several caches: `main` for records, `sessions` on another Redis. `CacheRedis.named('sessions').configure(CACHE_REDIS_CONFIG)` reads its own keys, `CACHE_REDIS_SESSIONS_URL`, ...; `cache.get('sessions')` gives it. The URL is a secret (it may hold a password): it has no alias, and the hooks of the platform send it as a digest. Two drivers speak to Redis, through node-redis (`@leyyo/cache-redis`) and ioredis (`@leyyo/cache-ioredis`); `@leyyo/cache-memcached` speaks to Memcached. Their API is the same; Memcached has no `SCAN`, so `deleteByPrefix` is refused there (`canScan`). Each driver class (`CacheRedis`, `CacheIoredis`, `CacheMemcached`) takes its config by its FQN (`CACHE_REDIS_CONFIG`, `CACHE_IOREDIS_CONFIG`, `CACHE_MEMCACHED_CONFIG`) and its library’s own options in `.native(...)`: `CacheRedisSetup` the options of node-redis’s `createClient` (the URL of the config wins, and the offline queue stays off), `CacheIoredisSetup` those of ioredis (Leyyo keeps `lazyConnect`, `enableOfflineQueue` and `keyPrefix` and ignores them with a warning), `CacheMemcachedSetup` those of memcache-client without its server, which is `CACHE_MEMCACHED_SERVER` (`host:port`). With ioredis, commands fail at once while the connection is down and ioredis reconnects on its own. Memcached takes keys of at most 250 bytes without whitespace, keeps a TTL of more than 30 days as a point in time, and does links and references in steps.",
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
await cache.get('sessions').set('session:s-1', 'u-7', 1800);
out('the connections', cache.list().map((c) => ({ name: c.name, tech: c.tech, prefix: c.prefix, canScan: c.canScan })));
out('a key of sessions', cache.get('sessions').fullKey('session:s-1'));
out('not in main', (await cache.get().get('session:s-1')) ?? null);
out('a name nobody attached', cache.find('reports') ?? null);
await app.stop();`,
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
        title: 'What a hook hears, and a clear by prefix',
        intro: 'A hook on the area, attached before the start.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [CacheHost],
  setup: () => {
    cache.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    CacheMemory.configure({ prefix: 'bikes' }).attach();
  },
});
const main = cache.get();
await main.setMany([['rate:b-17', '9'], ['rate:b-21', '6'], ['model:b-17', 'Trail Blazer']], 600);
out('removed under "rate:"', await main.deleteByPrefix('rate:'));
out('left', await main.getMany(['rate:b-17', 'model:b-17']));
await app.stop();
out('the hook heard', heard);`,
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
        title: 'A shop’s bikes, linked by their slugs',
        intro: 'What `readBy` and `forget` of cache-aside do, step by step.',
        kind: 'run',
        logs: false,
        code: `import { CacheHost, cache } from '@leyyo/cache';
import { CacheMemory } from '@leyyo/cache/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [CacheHost], setup: () => void CacheMemory.configure({ prefix: 'bikes' }).attach() });
const main = cache.get();
await main.addToSet('shop:kadikoy:bikes', ['b-17', 'b-21'], 600);
await main.addToSet('shop:kadikoy:bikes', ['b-21', 'b-30'], 600);
out('members', (await main.members('shop:kadikoy:bikes')).sort());

await main.setLinked({ target: 'bike:b-17', links: ['slug:trail-blazer', 'frame:WTU-0042'], ref: 'ref:b-17', value: '{"model":"Trail Blazer"}' }, 600);
out('a link holds the full key', await main.get('slug:trail-blazer'));
out('follow the slug', await main.follow('slug:trail-blazer'));
await main.purge(['ref:b-17'], ['bike:b-17']);
out('after purge', { slug: (await main.get('slug:trail-blazer')) ?? null, frame: (await main.get('frame:WTU-0042')) ?? null, value: (await main.get('bike:b-17')) ?? null });
await app.stop();`,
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
