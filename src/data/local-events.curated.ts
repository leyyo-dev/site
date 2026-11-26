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
      'A local event tells the other parts of the same process that something happened, without a broker: the price table was reloaded, the texts of a catalog changed, a setting moved. `defineLocalEvent<D>(name)` defines it, with the type of its data; `localEvents.on(event, listener)` adds a listener and answers what removes it; `localEvents.emit(event, data)` calls every listener at once, in the context of the caller, and resolves when all of them are done, so the caller knows the caches are clear before it answers. Without listeners it does nothing. They live only in memory, in one pod: what other pods must hear goes through pub/sub, what must not be lost through a broker.',
    examples: [
      {
        id: 'local-events-emit',
        title: 'The price table reloaded',
        intro:
          'The quote cache of the pod forgets the shops whose prices changed; the emit resolves once the listener is done.',
        kind: 'run',
        logs: false,
        code: `import { defineLocalEvent, localEvents } from '@leyyo/app-events';

const PRICES_RELOADED = defineLocalEvent<{ shops: string[] }>('velo.pricing.prices-reloaded');

const quotes = new Map([['kadikoy:city', 6], ['moda:city', 7], ['besiktas:city', 8]]);

const stopListening = localEvents.on(PRICES_RELOADED, async ({ shops }) => {
  await new Promise((resolve) => setTimeout(resolve, 20));
  for (const key of [...quotes.keys()]) {
    if (shops.some((shop) => key.startsWith(\`\${shop}:\`))) quotes.delete(key);
  }
});

await localEvents.emit(PRICES_RELOADED, { shops: ['kadikoy', 'moda'] });
out('quotes', [...quotes.keys()]);

stopListening();
out('listeners', localEvents.count(PRICES_RELOADED));`,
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
      '`@OnLocalEvent(event)` on a public method of an injectable listens with it: the lifecycle creates the instance at the start, attaches the listener before the ready hooks, so nothing is emitted to a part that is not yet there, and removes it after the drain, so a pod that is stopping clears nothing it no longer holds. The data type of the event flows into the method. The listener is on the instance the container made, with its injected fields, as any other method of the service.',
    examples: [
      {
        id: 'local-events-listeners',
        title: 'A quote cache that clears itself',
        intro:
          'Attached by the start, removed by the stop; the application here is started by the test kit.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { OnLocalEvent, defineLocalEvent, localEvents } from '@leyyo/app-events';
import { testKit } from '@leyyo/test';

const PRICES_RELOADED = defineLocalEvent<{ shops: string[] }>('velo.pricing.prices-reloaded');

@Injectable()
class QuoteCache {
  readonly entries = new Map([['kadikoy:city', 6], ['moda:city', 7], ['besiktas:city', 8]]);

  @OnLocalEvent(PRICES_RELOADED)
  clear({ shops }: { shops: string[] }): void {
    for (const key of [...this.entries.keys()]) {
      if (shops.some((shop) => key.startsWith(\`\${shop}:\`))) this.entries.delete(key);
    }
  }
}

const app = await testKit.app({ classes: [QuoteCache] });

await localEvents.emit(PRICES_RELOADED, { shops: ['kadikoy', 'moda'] });
out('quotes', [...app.get(QuoteCache).entries.keys()]);

await app.stop();
out('listeners', localEvents.count(PRICES_RELOADED));`,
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
      'A listener that fails is logged as an error, with the event’s name and the error, and the others go on: one broken cache never keeps the others stale. `emit` itself never rejects, so the code that emits (a reload, a save) does not fail because a listener did; the failure is in the log, where an alert reads it. A listener is an action of its own part, written so that a failure leaves that part safe (a cache that could not clear expires by its own time).',
    examples: [
      {
        id: 'local-events-failures',
        title: 'A setting saved while the fee table is rebuilt',
        intro:
          'The fee listener throws; the opening hours still reload and the save answers. The log line is shown as the writers get it.',
        kind: 'run',
        code: `import { defineLocalEvent, localEvents } from '@leyyo/app-events';

const SETTINGS_CHANGED = defineLocalEvent<{ name: string }>('velo.shop.settings-changed');

localEvents.on(SETTINGS_CHANGED, () => {
  throw new Error('the fee table is being rebuilt');
});
localEvents.on(SETTINGS_CHANGED, ({ name }) => {
  out('opening hours', \`reloaded after \${name}\`);
});

async function saveSetting(name: string): Promise<{ saved: string }> {
  await localEvents.emit(SETTINGS_CHANGED, { name });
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
      'The listeners run in the context of the call that emits: its correlation id, its tenant, its user, every field of the call context. So a log line of a listener carries the id of the request that caused it, and a listener that writes knows for whom. That is the difference with an event of a broker or pub/sub, which starts a context of its own from the headers it carries: a local event is part of the call that emits it.',
    examples: [
      {
        id: 'local-events-context',
        title: 'An audit trail per tenant',
        intro:
          'Two requests of two tenants save a bike; the listener reads the tenant from the context, not from the event.',
        kind: 'run',
        logs: false,
        code: `import { asl, defineAslRules, defineNamespace } from '@leyyo/core';
import { defineLocalEvent, localEvents } from '@leyyo/app-events';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('TenantCtx'), { tenant: 'leyyo.core.PlainText' });
const BIKE_SAVED = defineLocalEvent<{ bikeId: string }>('velo.fleet.bike-saved');

const audit: { tenant: string; bikeId: string }[] = [];
localEvents.on(BIKE_SAVED, ({ bikeId }) => {
  audit.push({ tenant: shop.tenant, bikeId });
});

await asl.run('http', async () => {
  shop.set('tenant', 'izmir');
  await localEvents.emit(BIKE_SAVED, { bikeId: 'b-17' });
});
await asl.run('http', async () => {
  shop.set('tenant', 'ankara');
  await localEvents.emit(BIKE_SAVED, { bikeId: 'b-90' });
});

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
      'Listeners find an event by its name, so the name has one form in every package: dotted, every part kebab-case, starting with the FQN of the package that owns it (`leyyo.i18n.catalog-changed`, `velo.pricing.prices-reloaded`), so two packages never collide. `@OnLocalEvent` goes on a public instance method of an injectable, the instance the container creates. Both mistakes are developer errors at once: a name of another form when it is defined (camel case, or a name without its package such as `prices reloaded`), a static or private listener when the class is declared (`@OnLocalEvent must be on a public instance method: refresh`).',
    examples: [
      {
        id: 'local-events-names',
        title: 'An event named in camel case',
        intro: 'The module that defines it fails as it loads.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { defineLocalEvent } from '@leyyo/app-events';

try {
  defineLocalEvent('velo.pricing.pricesReloaded');
} catch (e) {
  out('error', (e as DeveloperError).message);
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
      'Three ways to tell, by how far the news must go. A local event stays in the pod, in the call that emits it, and is lost with the pod: for the parts of one process (a cache of this pod, a view model). Pub/sub reaches every pod that listens now, keeps nothing: for the caches of every pod. A broker keeps the message until a group handled it, tries it again, leaves dead letters: for work that must not be lost. The hub of the platform joins them: it hears a change from a broker or pub/sub and hands it down in each pod as a local event (`hub.useTopics(...)`), so the parts that keep a state listen to one local event, whatever carried it.',
    examples: [
      {
        id: 'local-events-which',
        title: 'One change, three distances',
        intro: 'In the service that saves the price table.',
        kind: 'code',
        code: `await prices.save(table);

// this pod: the quote cache of this process
await localEvents.emit(PRICES_RELOADED, { shops: table.shops });

// every pod that listens now: their quote caches too
await pubsubs.get().publish('pricing.prices-reloaded', { data: { shops: table.shops } });

// work that must not be lost: the partner sites are told, once, tried again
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
      'A package tells the application what it did through events of its own, defined with its FQN and exported with their data types: the text client of `@leyyo/i18n` emits `leyyo.i18n.catalog-changed` when a catalog was reloaded, and an application that keeps its own copies listens with `@OnLocalEvent` without knowing the package’s internals. The package emits and never listens for the application, and an application that loads no `@leyyo/app-events` pays nothing for it: the package was moved out of the core (2026-11-11) for that. In a test the listeners are removed when the test app stops (`testResets`), so one test never hears another’s.',
    examples: [
      {
        id: 'local-events-packages',
        title: 'An event a package exports, and an application that listens',
        intro: 'The package defines and emits; the application only imports the event.',
        kind: 'code',
        code: `// in the package (@acme/fx-rates)
export const RATES_REFRESHED = defineLocalEvent<{ currencies: string[] }>('acme.fx-rates.rates-refreshed');

class RatesClientImpl {
  async refresh(): Promise<void> {
    const currencies = await this._load();
    await localEvents.emit(RATES_REFRESHED, { currencies }); // the package never listens for the application
  }
}

// in the application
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
