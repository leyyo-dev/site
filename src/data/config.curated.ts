/**
 * The config page (`/configuration/config/`), in four parts: how to define a config section (`@Config`, `@Field`,
 * `@Alias`, `@ConfigKey`, `@Secret`), where its values come from, the mistakes a load finds, a
 * second copy of a section, a section turned off, and secrets. Each example's code is shown as it
 * is written here and run as it is by `npm run examples:generate config` (`commands/examples.cjs`);
 * its outputs go into `config.generated.json`.
 *
 * Every example runs in one process and `config.load` builds every section defined so far, so the
 * sections of the earlier examples have defaults only; the one with a required secret comes last.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const CONFIG_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    principles: ['12f-3', 'fail-fast'],
    level: 'beginner',
    label: 'A config section',
    summary:
      'A section is a class with `@Config(fqn, { prefix })`; its fields are `@Field`s like those of a DTO, read from `<PREFIX>_<FIELD>` keys, cast to their types and checked by their rules. A field without a value keeps its default; `@Alias` names keys that other tools already use. The loaded section is frozen, and `config.report()` tells where every key came from.',
    examples: [
      {
        id: 'config-define',
        title: 'The rental settings of a shop',
        intro:
          '`envSource()` reads `process.env`; the example passes its own variables, as a test would.',
        kind: 'run',
        logs: false,
        code: `import { Alias, Config, config, envSource, Field } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';

@Config('velo.shop.Rentals', { prefix: 'RENTALS' })
class RentalsConfig {
  @Field('leyyo.core.Integer') @Max(168) maxHours = 48;
  @Field("'EUR' | 'TRY'") currency: 'EUR' | 'TRY' = 'EUR';
  @Field('List<leyyo.core.PlainText>') cities: string[] = ['izmir'];
  @Field('leyyo.core.PlainText') @Alias('TZ') timeZone = 'UTC';
}

config.load({
  sources: [
    envSource({
      env: { RENTALS_MAX_HOURS: '72', RENTALS_CITIES: 'izmir; berlin', TZ: 'Europe/Istanbul' },
    }),
  ],
});
const rentals = config.get(RentalsConfig);
out('config.get(RentalsConfig)', { ...rentals, isFrozen: Object.isFrozen(rentals) });
out(
  'config.report()',
  config
    .report()
    .filter((r) => r.section === 'velo.shop.Rentals')
    .map((r) => ({ key: r.key, status: r.status, source: r.source, alias: r.alias })),
);`,
      },
    ],
    nest: '`@nestjs/config`: `ConfigService.get<number>("RENTALS_MAX_HOURS")` gives a string unless a `validationSchema` (Joi) or a `validate` function casts it; the type parameter is not checked against the value. `registerAs` groups keys under a namespace.',
  },
  {
    id: 'sources',
    principles: ['12f-3', '12f-10'],
    level: 'beginner',
    label: 'Where the values come from',
    summary:
      'A source is anything with `keys()` and `get(key)`: the environment, JSON files per environment (`fileSource`), a config server, a vault. Later sources win. A field with `@ConfigKey` is also read under the section’s `path`, the form of a config server and of JSON files (`{ "velo.pricing": { "vat-rate": 20 } }`), named as it is or in a `keyCase`; the other fields come from the environment and the files only.',
    examples: [
      {
        id: 'config-sources',
        title: 'Prices from the config server, one key overridden on the pod',
        intro: 'The `server` source stands for a config server the service reads at the start.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, ConfigKey, type ConfigSource, envSource, Field } from '@leyyo/core';

@Config('velo.shop.Pricing', { prefix: 'PRICING', path: 'velo.pricing', keyCase: 'kebab' })
class PricingConfig {
  @Field('leyyo.core.Integer') @ConfigKey() vatRate = 18;
  @Field('leyyo.core.Integer') @ConfigKey('deposit') depositEur = 50;
  @Field('leyyo.core.Integer') @ConfigKey() lateFeeEur = 5;
}

const values = new Map<string, unknown>([
  ['velo.pricing.vat-rate', 20],
  ['velo.pricing.deposit', 80],
  ['velo.pricing.late-fee-eur', 7],
]);
const server: ConfigSource = { name: 'server', keys: () => values.keys(), get: (key) => values.get(key) };

config.load({ sources: [server, envSource({ env: { PRICING_LATE_FEE_EUR: '10' } })] });
out('config.get(PricingConfig)', config.get(PricingConfig));
out(
  'where each came from',
  config
    .report()
    .filter((r) => r.section === 'velo.shop.Pricing')
    .map((r) => ({ key: r.key, source: r.source })),
);`,
      },
    ],
    nest: '`ConfigModule.forRoot({ load: [() => ({ ... })] })` merges objects of your own; `envFilePath` reads `.env` files. Which source a value came from is not kept.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'A load that fails, all at once',
    summary:
      'A load collects every problem, by key, before it changes anything: a value of the wrong type, a value a rule refuses, a required key that is missing. The service does not start with half a config, and the previous values stay. A key with a section’s prefix that no field reads is a warning: likely a typo.',
    examples: [
      {
        id: 'config-mistakes',
        title: 'Three wrong values and a typo',
        intro: 'The values of the previous load stay as they were.',
        kind: 'run',
        logs: false,
        code: `import { config, ConfigLoadError, envSource } from '@leyyo/core';

try {
  config.load({
    sources: [
      envSource({
        env: { RENTALS_MAX_HOURS: '200', RENTALS_CURRENCY: 'USD', PRICING_VAT_RATE: 'high' },
      }),
    ],
  });
} catch (e) {
  out('refused', (e as ConfigLoadError).items.map((i) => i.message));
}
const Rentals = config.classOf<{ maxHours: number }>('velo.shop.Rentals');
out('still loaded', { maxHours: config.get(Rentals).maxHours });

const warnings = config.load({ sources: [envSource({ env: { RENTALS_MAX_HOUR: '72' } })] });
out('a typo', warnings);`,
      },
    ],
    nest: 'A Joi `validationSchema` with `abortEarly: false` lists every problem at the start; without a schema a missing or wrong key is found when the code reads it.',
  },
  {
    id: 'copies',
    level: 'expert',
    label: 'A second copy, and a section turned off',
    summary:
      '`forkConfig` makes a second section from one class, under its own FQN and prefix: a replica of a database, a second mail account. A `switchable` section is turned off with `<PREFIX>=off`: nothing of it is read, and `config.isEnabled` tells the code.',
    examples: [
      {
        id: 'config-copies',
        title: 'The live store and the archive, and the cache turned off',
        intro: 'The fork keeps the fields with their rules and markers.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, envSource, Field, forkConfig } from '@leyyo/core';

@Config('velo.shop.Store', { prefix: 'STORE' })
class StoreConfig {
  @Field('leyyo.core.PlainText') host = 'localhost';
  @Field('leyyo.core.Integer') poolSize = 10;
}
const ArchiveStoreConfig = forkConfig(StoreConfig, 'velo.shop.ArchiveStore', { prefix: 'ARCHIVE_STORE' });

@Config('velo.shop.Cache', { prefix: 'CACHE', switchable: true })
class CacheConfig {
  @Field('leyyo.core.PlainText') url = 'redis://localhost';
}

config.load({
  sources: [
    envSource({
      env: { STORE_HOST: 'db.velo.internal', ARCHIVE_STORE_HOST: 'archive.velo.internal', CACHE: 'off' },
    }),
  ],
});
out('two stores', {
  live: config.get(StoreConfig).host,
  archive: config.get(ArchiveStoreConfig).host,
});
out('the cache', { isEnabled: config.isEnabled(CacheConfig) });`,
      },
    ],
    nest: 'Two `registerAs` namespaces written out twice, or a factory that builds both from a prefix; turning a feature off is a key the code checks itself.',
  },
  {
    id: 'secrets',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'Secrets',
    summary:
      'A `@Secret` field is masked in logs and error params, never shown in the report, never changed while running (only a rotation changes it), and its key is removed from the environment after a successful load, so a child process or a dump never sees it. A section the code reads only sometimes is `onDemand`: its required keys are asked for when it is first read.',
    examples: [
      {
        id: 'config-secrets',
        title: 'The key of the payment provider',
        intro:
          'Read by the payment service only, so the shop starts without it when payments are off.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, ConfigLoadError, envSource, Field, redact, Secret } from '@leyyo/core';

@Config('velo.shop.Payments', { prefix: 'PAYMENTS', onDemand: true })
class PaymentsConfig {
  @Field('leyyo.core.PlainText') @Secret() apiKey!: string;
  @Field('leyyo.core.PlainText') merchant = 'velo';
}

config.load({ sources: [envSource({ env: {} })] });
try {
  config.get(PaymentsConfig);
} catch (e) {
  out('read without the key', (e as ConfigLoadError).items.map((i) => i.message));
}

const env: Record<string, string | undefined> = { PAYMENTS_API_KEY: 'pk_live_51Hc0ffee' };
config.load({ sources: [envSource({ env })] });
const payments = config.get(PaymentsConfig);
out('the code reads', payments.apiKey.slice(0, 8) + '…');
out('a log line gets', redact(payments));
out('the report says', config.report().find((r) => r.key === 'PAYMENTS_API_KEY'));
out('the environment after the load', { PAYMENTS_API_KEY: env['PAYMENTS_API_KEY'] ?? 'removed' });`,
      },
    ],
    nest: 'No secret marker: a key read from `ConfigService` is a plain string in logs and errors, and it stays in `process.env`.',
  },
  {
    id: 'mounted-secrets',
    level: 'guru',
    label: 'A source of your own: secrets mounted as files',
    summary:
      'Kubernetes, Docker and most secret stores hand secrets to a pod as files (one file per key in a mounted folder), so they never sit in the environment of the process. A source for them is a few lines: `keys()` lists the files, `get(key)` reads one, and `clear(keys)` forgets the values after a successful load, as `envSource` deletes its keys. Placed after the environment, it wins over it; the report names it as the source of each key, and a `@Secret` field read from it is masked like any other.',
    examples: [
      {
        id: 'config-mounted-secrets',
        title: 'The database password, from /var/run/secrets',
        intro:
          'A temporary folder stands for the mounted volume; the host and the pool come from the environment.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Config, config, type ConfigSource, envSource, Field, redact, Secret } from '@leyyo/core';

@Config('velo.shop.OrdersDb', { prefix: 'ORDERS_DB' })
class OrdersDbConfig {
  @Field('leyyo.core.PlainText') host!: string;
  @Field('leyyo.core.PlainText') @Secret() password!: string;
  @Field('leyyo.core.Integer') poolMax = 10;
}

// The volume Kubernetes mounts: one file per key.
const folder = mkdtempSync(join(tmpdir(), 'velo-secrets-'));
writeFileSync(join(folder, 'ORDERS_DB_PASSWORD'), 's3cr3t-from-vault\\n');

function secretFiles(path: string): ConfigSource {
  const cache = new Map<string, string>();
  return {
    name: 'secret-files',
    keys: () => readdirSync(path),
    get: (key) => {
      if (!cache.has(key) && readdirSync(path).includes(key)) cache.set(key, readFileSync(join(path, key), 'utf8').trim());
      return cache.get(key);
    },
    clear: (keys) => keys.forEach((key) => cache.delete(key)),
  };
}

config.load({ sources: [envSource({ env: { ORDERS_DB_HOST: 'db.velo.internal', ORDERS_DB_POOL_MAX: '20' } }), secretFiles(folder)] });
out('a log line gets', redact(config.get(OrdersDbConfig)));
out(
  'where each came from',
  config.report().filter((r) => r.section === 'velo.shop.OrdersDb').map((r) => ({ key: r.key, source: r.source, status: r.status })),
);
rmSync(folder, { recursive: true });`,
      },
    ],
    nest: 'A custom loader reads the files into the object `ConfigModule` merges; nothing marks the value as a secret or removes it afterwards.',
  },
];
