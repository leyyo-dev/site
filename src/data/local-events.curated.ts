/**
 * The local events page (`/local-events/`), in four parts: an event, its listeners and an
 * emit, listeners on injectables; a listener that fails, the context of the caller, names and
 * mistakes, local events, pub/sub or a broker; a package that emits its own events. The examples
 * run `@leyyo/app-events` in the process (nothing to install). Each example's code is run as it is
 * by `npm run examples:generate local-events` (`commands/examples.cjs`); its outputs go into
 * `local-events.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, so an example reads as an application's
 * code, one scenario each. Edge cases and misuse errors are told in the summary.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LOCAL_EVENTS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'emit',
    principles: ['separation-of-concerns'],
    level: 'beginner',
    label: 'An event, its listeners and an emit',
    summary:
      'A local event tells the other parts of the same process that something happened, without a broker: the price table was reloaded, the texts of a catalog changed, a setting moved. `defineLocalEvent<D>(name)` defines it with the type of its data, so the code that emits and the code that listens agree on one shape; the type lives only in TypeScript, the name is what listeners are found by. `localEvents.on(event, listener)` adds a listener and answers the function that removes it; `localEvents.count(event)` says how many there are. `localEvents.emit(event, data)` calls every listener at once, in the context of the caller, and resolves when all of them are done, so the caller knows the caches are clear before it answers. Without listeners it does nothing. Why it is not just a broker: a broker crosses the network, keeps messages and tries them again, which is a lot for “this pod should forget a cached price”. A local event costs a function call. The trade-off is plain: it lives only in memory, in one pod. What other pods must hear goes through pub/sub, what must not be lost through a broker.',
    examples: [
      {
        id: 'local-events-emit',
        title: 'Reload the prices, and stop quoting the old ones',
        intro:
          'The pricing team reloads the price table every morning. For a few minutes after the reload, a rider in Kadıköy was quoted 6 € and charged 7, because the quote cache of the pod still held yesterday’s price. Now the reload tells the cache, and waits for it.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/pricing.events.ts
import { defineLocalEvent, localEvents } from '@leyyo/app-events';

const PRICES_RELOADED = defineLocalEvent<{ shops: string[] }>('velo.pricing.prices-reloaded');

// src/pricing/quote-cache.ts
const quotes = new Map([['kadikoy:city', 6], ['moda:city', 7], ['besiktas:city', 8]]);

localEvents.on(PRICES_RELOADED, ({ shops }) => {
  // forget only the shops whose prices changed; Beşiktaş keeps its quotes
  for (const key of [...quotes.keys()]) {
    if (shops.some((shop) => key.startsWith(\`\${shop}:\`))) quotes.delete(key);
  }
});

// src/pricing/price-table.service.ts
async function reloadPrices(shops: string[]): Promise<void> {
  // ... the new table is read and stored here
  await localEvents.emit(PRICES_RELOADED, { shops }); // resolves once every listener is done
}

await reloadPrices(['kadikoy', 'moda']);
out('quotes.keys()', [...quotes.keys()]);`,
      },
    ],
    nest: '`@nestjs/event-emitter` (EventEmitter2) with `emit` or `emitAsync`; the data has no type unless one is written by hand at both ends.',
  },
  {
    id: 'listeners',
    principles: ['inversion-of-control'],
    level: 'beginner',
    label: 'Listeners on injectables',
    summary:
      '`@OnLocalEvent(event)` on a public method of an injectable listens with it, so the cache that must react says so on itself, next to the data it keeps, and nobody has to remember to call `on` in `main.ts`. The lifecycle creates the instance at the start and attaches the listener before the ready hooks, so nothing is emitted to a part that is not there yet; it removes the listener after the drain, so a pod that is stopping clears nothing it no longer holds. The data type of the event flows into the method. The listener runs on the instance the container made, with its injected fields, like any other method of the service.',
    examples: [
      {
        id: 'local-events-listeners',
        title: 'A quote cache that clears itself',
        intro:
          'The same reload, now with the cache as a service of the application: the container makes it, the lifecycle wires its listener, and the price table service only emits. `priceTable` and `quoteCache` are the instances the running application holds.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { OnLocalEvent, defineLocalEvent, localEvents } from '@leyyo/app-events';
import { testKit } from '@leyyo/test'; // hide

const PRICES_RELOADED = defineLocalEvent<{ shops: string[] }>('velo.pricing.prices-reloaded');

// src/pricing/quote-cache.ts
@Injectable()
class QuoteCache {
  private readonly entries = new Map([['kadikoy:city', 6], ['moda:city', 7], ['besiktas:city', 8]]);

  keys(): string[] {
    return [...this.entries.keys()];
  }

  @OnLocalEvent(PRICES_RELOADED) // attached at the start, removed at the stop
  forget({ shops }: { shops: string[] }): void {
    for (const key of this.keys()) {
      if (shops.some((shop) => key.startsWith(\`\${shop}:\`))) this.entries.delete(key);
    }
  }
}

// src/pricing/price-table.service.ts
@Injectable()
class PriceTableService {
  async reload(shops: string[]): Promise<void> {
    await localEvents.emit(PRICES_RELOADED, { shops }); // knows no cache by name
  }
}

const app = await testKit.app({ classes: [QuoteCache, PriceTableService] }); // hide
const priceTable = app.get(PriceTableService); // hide
const quoteCache = app.get(QuoteCache); // hide
await priceTable.reload(['kadikoy', 'moda']);
out('quoteCache.keys()', quoteCache.keys());
await app.stop(); // hide`,
      },
    ],
    nest: "`@OnEvent('prices.reloaded')` on a provider method, registered when the module initializes; the event is a string.",
  },
  {
    id: 'failures',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'A listener that fails',
    summary:
      'A listener that fails is logged as an error, with the event’s name and the error, and the others go on: one broken cache never keeps the others stale. `emit` itself never rejects, so the code that emits (a reload, a save) does not fail because a listener did; the failure is in the log, where an alert reads it. Why it is built this way: the part that emits has done its own work already (the setting is saved), and the listeners belong to other parts; failing the save for them would report a failure that did not happen. So a listener is written so that its own failure leaves its part safe, for example a cache that could not clear still expires by its own time.',
    examples: [
      {
        id: 'local-events-failures',
        title: 'Save the late fee, even while the fee table rebuilds',
        intro:
          'An admin saved a new late fee while the fee table was being rebuilt. With the old event bus the listener’s error went straight into the save, and the admin saw an error for a save that had worked. Here the opening hours still reload, the save answers, and the failure is a log line. `feeTable.reload` stands for the call that failed.',
        kind: 'run',
        code: `import { logger } from '@leyyo/core';
import { defineLocalEvent, localEvents } from '@leyyo/app-events';

const feeTable = { reload: (): void => { throw new Error('the fee table is being rebuilt'); } }; // hide
const SETTINGS_CHANGED = defineLocalEvent<{ name: string }>('velo.shop.settings-changed');

// src/fees/fee-table.ts
localEvents.on(SETTINGS_CHANGED, () => feeTable.reload());

// src/shop/opening-hours.ts
const log = logger.named('velo.shop');
localEvents.on(SETTINGS_CHANGED, ({ name }) => {
  log.info('opening hours reloaded', { after: name });
});

// src/shop/settings.controller.ts
async function saveSetting(name: string): Promise<{ saved: string }> {
  // ... the setting is stored here
  await localEvents.emit(SETTINGS_CHANGED, { name }); // never rejects
  return { saved: name };
}

const answer = await saveSetting('late-fee');
out('answer', answer);`,
      },
    ],
    nest: 'An error in a listener of `emit` is thrown to the emitter or lost, depending on the options of EventEmitter2.',
  },
  {
    id: 'context',
    level: 'expert',
    label: 'In the context of the caller',
    summary:
      'The listeners run in the context of the call that emits: its correlation id, its tenant, its user, every field of the call context. So a log line of a listener carries the id of the request that caused it, and a listener that writes knows for whom, without the event carrying it. That is the difference with an event of a broker or pub/sub, which starts a context of its own from the headers it carries: a local event is part of the call that emits it.',
    examples: [
      {
        id: 'local-events-context',
        title: 'An audit trail that knows the city',
        intro:
          'Velo runs shops in several cities on one service, and the audit log of bike changes must say which city made the change. The event only says which bike; the tenant comes from the call. The two calls below stand for two requests, one from İzmir and one from Ankara, whose tenant the middleware has set.',
        kind: 'run',
        logs: false,
        code: `import { asl, defineAslRules, defineNamespace } from '@leyyo/core';
import { defineLocalEvent, localEvents } from '@leyyo/app-events';

const FQN = defineNamespace('velo.shop');

// src/tenancy/tenant-context.ts: filled by the tenant middleware of every request
const tenantCtx = defineAslRules<{ tenant: string }>(FQN.of('TenantCtx'), { tenant: 'leyyo.core.PlainText' });

const BIKE_SAVED = defineLocalEvent<{ bikeId: string }>('velo.fleet.bike-saved');

// src/audit/bike-audit.ts
const audit: { tenant: string; bikeId: string }[] = [];
localEvents.on(BIKE_SAVED, ({ bikeId }) => {
  audit.push({ tenant: tenantCtx.tenant, bikeId }); // the caller's tenant, not the event's
});

// src/fleet/bike.service.ts
async function saveBike(bikeId: string): Promise<void> {
  // ... the bike is stored here
  await localEvents.emit(BIKE_SAVED, { bikeId });
}

// hide-start
await asl.run('http', async () => {
  tenantCtx.set('tenant', 'izmir');
  await saveBike('b-17');
});
await asl.run('http', async () => {
  tenantCtx.set('tenant', 'ankara');
  await saveBike('b-90');
});
// hide-end
out('audit', audit);`,
      },
    ],
    nest: 'A listener runs where the emitter runs; nestjs-cls carries the request’s values if it is set up.',
  },
  {
    id: 'names',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Names, and the mistakes',
    summary:
      'Listeners find an event by its name, so the name has one form in every package: dotted, every part kebab-case, starting with the FQN of the package that owns it (`leyyo.i18n.catalog-changed`, `velo.pricing.prices-reloaded`). Why the package first: two packages may both have a `settings-changed`, and a listener of one must never hear the other. `@OnLocalEvent` goes on a public instance method of an injectable, the instance the container creates. Both mistakes are developer errors at once, so they show on the first start on a laptop and never in production: a name of another form when it is defined (camel case, or a name without its package such as `prices reloaded`), a static or private listener when the class is declared (`@OnLocalEvent must be on a public instance method: refresh`).',
    examples: [
      {
        id: 'local-events-names',
        title: 'An event named the old way',
        intro:
          'The event was copied from the old code, where events were named in camel case. The module fails as it loads, so the service does not even start with it.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/pricing.events.ts
import { DeveloperError } from '@leyyo/core';
import { defineLocalEvent } from '@leyyo/app-events';

try {
  defineLocalEvent('velo.pricing.pricesReloaded');
} catch (e) {
  out('message', (e as DeveloperError).message);
}`,
      },
    ],
    nest: 'Event names are free strings; a listener on a static method is never called.',
  },
  {
    id: 'which',
    level: 'expert',
    label: 'Local events, pub/sub or a broker',
    summary:
      'Three ways to tell, by how far the news must go. A local event stays in the pod, in the call that emits it, and is lost with the pod: for the parts of one process (a cache of this pod, a view model). Pub/sub reaches every pod that listens now and keeps nothing: for the caches of every pod. A broker keeps the message until a group has handled it, tries it again and leaves dead letters: for work that must not be lost. Why local events do not cross pods on their own: a hidden network hop would make a function call fail or wait for reasons the caller never sees. Crossing pods is a choice you write, with the guarantees of the tool you chose. The hub of the platform joins them: it hears a change from a broker or pub/sub and hands it down in each pod as a local event (`hub.useTopics(...)`), so the parts that keep a state listen to one local event, whatever carried it.',
    examples: [
      {
        id: 'local-events-which',
        title: 'One price change, three distances',
        intro:
          'The price table changed. This pod’s quote cache must forget, the other nine pods’ caches too, and the partner sites must be told exactly once, even if one of them is down for an hour.',
        kind: 'code',
        code: `// src/pricing/price-table.service.ts
await prices.save(table);

// this pod: its own quote cache, before this call answers
await localEvents.emit(PRICES_RELOADED, { shops: table.shops });

// every pod listening now: their quote caches too; a pod that is restarting misses it, and its cache starts empty anyway
await pubsubs.get().publish('pricing.prices-reloaded', { data: { shops: table.shops } });

// work that must not be lost: kept, tried again, dead letters at last
await brokers.get().publish('pricing.price-table-changed', { key: table.id, data: table });`,
      },
    ],
    nest: 'EventEmitter2 in the process, a transport of `@nestjs/microservices` beyond it; nothing joins them.',
  },
  {
    id: 'packages',
    principles: ['solid-o'],
    level: 'guru',
    label: 'A package that emits its own events',
    summary:
      'A package tells the application what it did through events of its own, defined with its FQN and exported with their data types: the text client of `@leyyo/i18n` emits `leyyo.i18n.catalog-changed` when a catalog was reloaded, and an application that keeps its own copies listens with `@OnLocalEvent` without knowing the package’s internals. The package emits and never listens for the application. Local events used to live in the core; they were moved out into `@leyyo/app-events` (2026-11-11) so that an application that needs none loads none. In a test the listeners are removed when the test app stops (`testResets`), so one test never hears another’s.',
    examples: [
      {
        id: 'local-events-packages',
        title: 'An exchange-rate package that says when rates changed',
        intro:
          'Velo shows prices in euros and pounds for tourists. The exchange-rate client is a package of its own; the price view of the app wants to rebuild when rates move, without reaching into the package.',
        kind: 'code',
        code: `// in the package @acme/fx-rates: src/rates.events.ts
export const RATES_REFRESHED = defineLocalEvent<{ currencies: string[] }>('acme.fx-rates.rates-refreshed');

// src/rates-client.ts
class RatesClientImpl {
  async refresh(): Promise<void> {
    const currencies = await this._load();
    await localEvents.emit(RATES_REFRESHED, { currencies }); // the package never listens for the application
  }
}

// in the Velo app: src/pricing/price-view.ts
@Injectable()
class PriceView {
  @OnLocalEvent(RATES_REFRESHED)
  rebuild(data: { currencies: string[] }): void { /* the prices shown in other currencies */ }
}`,
      },
    ],
    nest: 'A package injects the application’s EventEmitter2, or offers a callback of its own.',
  },
];

/** What the package offers. */
export const LOCAL_EVENTS_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'defineLocalEvent<D>(name)',
    does: 'an event and the type of its data; the name dotted kebab-case, its package first',
  },
  { member: 'localEvents.on(event, listener)', does: 'adds a listener; answers what removes it' },
  {
    member: 'localEvents.emit(event, data)',
    does: 'calls every listener at once, in the caller’s context; resolves when all are done, never rejects',
  },
  { member: 'localEvents.count(event)', does: 'how many listeners the event has' },
  {
    member: '@OnLocalEvent(event)',
    does: 'a public method of an injectable as a listener, attached before the ready hooks, removed after the drain',
  },
];
