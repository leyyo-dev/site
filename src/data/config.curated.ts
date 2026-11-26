/**
 * The config page (`/config/`), in four parts: how to define a config section (`@Config`, `@Field`,
 * `@Alias`, `@ConfigKey`, `@Secret`), where its values come from, the mistakes a load finds, a
 * second copy of a section, a section turned off, secrets, changes while running
 * (`configChanges` of `@leyyo/app-config`), the config server (`@leyyo/app-config-client`, quoted,
 * since it needs a server) and what package authors use. Each example's code is shown as it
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
    level: 'build',
    label: 'A config section',
    summary:
      "A section is a class with `@Config(FQN, { prefix })`: the namespace of the package, to which the decorator adds the class name (`velo.shop.RentalsConfig`), or `FQN.of('Other')` for another name; the string of the FQN is written only where a section is found by it (`config.classOf('velo.shop.RentalsConfig')`, the `section` of a report line); its fields are `@Field`s like those of a DTO, read from `<PREFIX>_<FIELD>` keys, cast to their types and checked by their rules. A field without a value keeps its default; `@Alias` names keys that other tools already use. The loaded section is frozen, and `config.report()` tells where every key came from.",
    examples: [
      {
        id: 'config-define',
        title: 'The rental settings of a shop',
        intro:
          '`envSource()` reads `process.env`; the example passes its own variables, as a test would. The report has a line per key: the currency kept its default, the time zone came from `TZ`.',
        kind: 'run',
        logs: false,
        code: `import { Alias, Config, config, defineNamespace, envSource, Field } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'RENTALS' })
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
out('rentals', rentals);

const report = config.report().filter((line) => line.section === 'velo.shop.RentalsConfig');
out('report', report);`,
      },
    ],
    nest: '`@nestjs/config`: `ConfigService.get<number>("RENTALS_MAX_HOURS")` gives a string unless a `validationSchema` (Joi) or a `validate` function casts it; the type parameter is not checked against the value. `registerAs` groups keys under a namespace.',
  },
  {
    id: 'sources',
    principles: ['12f-3', '12f-10'],
    level: 'build',
    label: 'Where the values come from',
    summary:
      'A source is anything with `keys()` and `get(key)`: the environment, JSON files per environment (`fileSource`), a config server, a vault. Later sources win. A field with `@ConfigKey` is also read under the section’s `path`, the form of a config server and of JSON files (`{ "velo.pricing": { "vat-rate": 20 } }`), named as it is or in a `keyCase` (one of `ConfigKeyCaseItems`: `as-is`, `kebab`, `snake`, `upper-snake`); the other fields come from the environment and the files only. Without sources of your own the core uses its default ones, set when it loads with `config.useDefaultSources(build)`: the JSON files of `config/` (the file of `DEPLOY_ENV`, else `NODE_ENV`, with `${VAR}` filled from the variables), then the environment, which wins. They are built from `process.env`; `config.load({ env })` builds them again from variables you give, for a runtime that hands them over with the first request instead of in `process.env` (the `env` bindings of a Cloudflare Worker, see /edge-runtimes/). `env` feeds only the default sources: with `sources` beside it, or after `useSources(...)`, it is the developer error `leyyo.core.config.env-with-sources`, since your own sources would never read those variables and the values would silently be the wrong ones; pass them to your own sources instead (`fileSource({ env })`, `envSource({ env })`). `fileSource` reads its files through the asset source of `packageAssets` (its `source` option takes another `AssetSource`), so on a runtime without a disk the files of `config/` come from the bundle (the keys `config/<file>`).',
    examples: [
      {
        id: 'config-sources',
        title: 'Prices from the config server, one key overridden on the pod',
        intro: 'The `server` source stands for a config server the service reads at the start.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, ConfigKey, defineNamespace, envSource, Field, type ConfigSource } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'PRICING', path: 'velo.pricing', keyCase: 'kebab' })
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
const pricing = config.get(PricingConfig);
out('pricing', pricing);

const report = config.report().filter((line) => line.section === 'velo.shop.PricingConfig');
out('report', report);`,
      },
      {
        id: 'config-sources-env',
        title: 'The variables arrive with the request, not in process.env',
        intro:
          'On a Cloudflare Worker the deploy’s variables come as the `env` of the first `fetch`, so `process.env` is empty when the service loads. `config.load({ env })` builds the usual sources (the files of `config/`, then the variables) from them. The second load is the mistake a colleague made the next day: variables and a source of his own together.',
        kind: 'run',
        logs: false,
        code: `// src/worker.ts
import { Config, config, defineNamespace, envSource, Field, type DeveloperError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'FLEET' })
class FleetConfig {
  @Field('leyyo.core.Integer') maxBikesPerRider = 1;
  @Field('leyyo.core.PlainText') city = 'izmir';
}

config.$testReset(); // hide
// what the Worker's fetch(request, env) got
const env = { DEPLOY_ENV: 'staging', FLEET_MAX_BIKES_PER_RIDER: '3', FLEET_CITY: 'berlin' };
config.load({ env });
const fleet = config.get(FleetConfig);
out('fleet', fleet);

try {
  config.load({ env, sources: [envSource({ env })] }); // which would win? neither: refused
} catch (e) {
  out('error', (e as DeveloperError).code);
}`,
      },
    ],
    nest: '`ConfigModule.forRoot({ load: [() => ({ ... })] })` merges objects of your own; `envFilePath` reads `.env` files. Which source a value came from is not kept.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'A load that fails, all at once',
    summary:
      'A load collects every problem, by key, before it changes anything: a value of the wrong type, a value a rule refuses, a required key that is missing. The service does not start with half a config, and the previous values stay. A key with a section’s prefix that no field reads is a warning: likely a typo.',
    examples: [
      {
        id: 'config-mistakes',
        title: 'Three wrong values',
        intro:
          'The load is refused as a whole, and the values of the previous load stay as they were.',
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
  const error = e as ConfigLoadError;
  out('refused', error.items.map((item) => item.message));
}

const Rentals = config.classOf<{ maxHours: number }>('velo.shop.RentalsConfig');
out('maxHours', config.get(Rentals).maxHours);`,
      },
      {
        id: 'config-mistakes-typo',
        title: 'A typo in a key',
        intro:
          '`RENTALS_MAX_HOUR` has the prefix of a section but no field reads it; the load goes on and answers the warning.',
        kind: 'run',
        logs: false,
        code: `import { config, envSource } from '@leyyo/core';

const warnings = config.load({ sources: [envSource({ env: { RENTALS_MAX_HOUR: '72' } })] });
out('warnings', warnings);`,
      },
    ],
    nest: 'A Joi `validationSchema` with `abortEarly: false` lists every problem at the start; without a schema a missing or wrong key is found when the code reads it.',
  },
  {
    id: 'copies',
    level: 'scale',
    label: 'A second copy, and a section turned off',
    summary:
      '`forkConfig` makes a second section from one class, under its own FQN and prefix: a replica of a database, a second mail account. A `switchable` section is turned off with `<PREFIX>=off`: nothing of it is read, and `config.isEnabled` tells the code. A data source with named instances does the same on its own: `.configure(SqlConfig)` of the instance `reports` reads a fork of the driver’s section (`SQL_POSTGRES_REPORTS_*`), made once by `sourceSettings.of(...)`, so the keys of every instance are known before the load.',
    examples: [
      {
        id: 'config-copies',
        title: 'The live store and the archive',
        intro: 'The fork keeps the fields with their rules and markers, under its own prefix.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, defineNamespace, envSource, Field, forkConfig } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'STORE' })
class StoreConfig {
  @Field('leyyo.core.PlainText') host = 'localhost';
  @Field('leyyo.core.Integer') poolSize = 10;
}
const ArchiveStoreConfig = forkConfig(StoreConfig, 'velo.shop.ArchiveStore', { prefix: 'ARCHIVE_STORE' });

config.load({
  sources: [envSource({ env: { STORE_HOST: 'db.velo.internal', ARCHIVE_STORE_HOST: 'archive.velo.internal' } })],
});
out('live', config.get(StoreConfig).host);
out('archive', config.get(ArchiveStoreConfig).host);`,
      },
      {
        id: 'config-copies-off',
        title: 'The cache turned off',
        intro: 'Nothing of the section is read; the code asks before it connects.',
        kind: 'run',
        logs: false,
        code: `import { Config, config, defineNamespace, envSource, Field } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'CACHE', switchable: true })
class CacheConfig {
  @Field('leyyo.core.PlainText') url = 'redis://localhost';
}

config.load({ sources: [envSource({ env: { CACHE: 'off' } })] });
out('cache', config.isEnabled(CacheConfig));`,
      },
    ],
    nest: 'Two `registerAs` namespaces written out twice, or a factory that builds both from a prefix; turning a feature off is a key the code checks itself.',
  },
  {
    id: 'secrets',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'Secrets',
    summary:
      'A `@Secret` field is masked in logs and error params, never shown in the report, never changed while running (only a rotation changes it), and its key is removed from the environment after a successful load, so a child process or a dump never sees it. `@ClearEnv()` removes the key of a field that is no secret the same way (a webhook address a child process must not inherit), or only when `check(value)` says so: `@ClearEnv((v) => String(v).startsWith("https://"))`. A section the code reads only sometimes is `onDemand`: its required keys are asked for when it is first read.',
    examples: [
      {
        id: 'config-secrets',
        title: 'The key of the payment provider, not given',
        intro:
          'The section is read by the payment service only, so the shop starts without the key when payments are off; reading it is what fails.',
        kind: 'run',
        logs: false,
        code: `import { ClearEnv, Config, config, ConfigLoadError, defineNamespace, envSource, Field, Secret } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'PAYMENTS', onDemand: true })
class PaymentsConfig {
  @Field('leyyo.core.PlainText') @Secret() apiKey!: string;
  @Field('leyyo.core.PlainText') merchant = 'velo';
  @Field('leyyo.core.PlainText | undefined') @ClearEnv() webhookUrl?: string;
}

config.load({ sources: [envSource({ env: {} })] });
try {
  config.get(PaymentsConfig);
} catch (e) {
  const error = e as ConfigLoadError;
  out('refused', error.items.map((item) => item.message));
}`,
      },
      {
        id: 'config-secrets-loaded',
        title: 'The key given',
        intro:
          'The code reads `apiKey` as it is; a log line gets it masked, the report never shows it, and its key and that of the webhook are gone from the environment after the load.',
        kind: 'run',
        logs: false,
        code: `import { config, envSource, redact } from '@leyyo/core';

const env: Record<string, string | undefined> = {
  PAYMENTS_API_KEY: 'pk_live_51Hc0ffee',
  PAYMENTS_WEBHOOK_URL: 'https://velo.example/hooks/payments',
  PAYMENTS_MERCHANT: 'velo-izmir',
};
config.load({ sources: [envSource({ env })] });

const Payments = config.classOf('velo.shop.PaymentsConfig');
out('in a log line', redact(config.get(Payments)));
out('report', config.report().find((line) => line.key === 'PAYMENTS_API_KEY'));
out('environment', env);`,
      },
    ],
    nest: 'No secret marker: a key read from `ConfigService` is a plain string in logs and errors, and it stays in `process.env`.',
  },
  {
    id: 'changes',
    level: 'scale',
    label: 'Config that changes while the service runs',
    summary:
      'With `@leyyo/app-config`, `configChanges.apply(values, { actor, reason })` changes config sections by their `path` and `@ConfigKey` names, the form a config server and the hub send. Only a field someone listens to changes (`config.onChange(Section, field)`, `@OnConfigChange`); a `@Sealed` field never does, nor a secret unless the change is a rotation (`isRotation: true`), and the rest of a change is dropped. A change is checked as a whole with the section’s types and rules: one wrong value refuses all of it. Each section ends in one of `ChangeOutcomeItems` (`applied`, `unchanged`, `refused`, `rolled-back` when a listener failed), and the changes that reached the values stay in `configChanges.audit` with who, why and the values before and after (secrets masked), the newest `CHANGE_AUDIT_LIMIT` (1000) of them, so a long-running service never grows. Settings change the same way through `settingsChanges`.',
    examples: [
      {
        id: 'config-changes',
        title: 'The VAT rate changes, the deposit does not',
        intro:
          'The pricing section of the earlier example; only its VAT rate has a listener, so the deposit of the same change is dropped. Applying the same values again ends `unchanged`.',
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { configChanges } from '@leyyo/app-config';

const Pricing = config.classOf<{ vatRate: number; depositEur: number }>('velo.shop.PricingConfig');
config.onChange(Pricing, 'vatRate', (next, previous) => {
  out('vatRate changed', { previous, next });
});

const [result] = await configChanges.apply(
  { 'velo.pricing': { 'vat-rate': 21, deposit: 100 } },
  { actor: 'ops', reason: 'new tax law' },
);
out('outcome', result?.outcome);
out('vatRate', config.get(Pricing).vatRate);
out('depositEur', config.get(Pricing).depositEur);`,
      },
      {
        id: 'config-changes-refused',
        title: 'A change with a wrong value',
        intro: 'The whole change is refused; the VAT rate stays 21.',
        kind: 'run',
        logs: false,
        code: `import { configChanges } from '@leyyo/app-config';

const [result] = await configChanges.apply(
  { 'velo.pricing': { 'vat-rate': 'high' } },
  { actor: 'ops', reason: 'typo in the console' },
);
out('outcome', result?.outcome);
out('error', result?.error?.name);`,
      },
      {
        id: 'config-changes-audit',
        title: 'Who changed what',
        intro: 'Only the change that reached the values is in the record.',
        kind: 'run',
        logs: false,
        code: `import { configChanges } from '@leyyo/app-config';

const [change] = configChanges.audit;
out('actor', change?.actor);
out('reason', change?.reason);
out('changes', change?.changes);`,
      },
    ],
    nest: '`ConfigService` values are read once at the start; a new value is a restart, or a watcher and a reload of your own.',
  },
  {
    id: 'config-server',
    principles: ['12f-3'],
    level: 'scale',
    label: 'The config server',
    summary:
      'A company keeps the config and settings of its services in one place, per service and environment, with a history and a way back. `@leyyo/app-config-client` is the service’s side of it: `configServer.use({ client, environment })` (a `ConfigServer`; its `ConfigServerOptions` are the name of the HTTP client, the environment and, optionally, the service) takes the values of the service at the start in one call, `GET /services/{service}/values?environment=...`, through an HTTP client the application attached (so with its authorization), the service being the `name` of its package.json unless `service` is given. The answer is `ConfigServerValues` of `@leyyo/app-types`, `{ version, config, settings }`; its values are a layer above the environment, the files and the mounted settings file, read by every field at the start, and `configServer.version` tells which version the service runs on. A server that can not be reached does not stop the start: the service runs on the layers below, logs `config server down` once, and the connection (optional, its error `ConfigServerUnavailableError`, a 503) is tried again in the background; once the server answers, its values are applied like a change while running, by the actor `config-server`, so only the fields someone listens to take them. An answer that is not values is a developer error (`leyyo.config.server.invalid-answer`). Changes while running come on the hub, `config.values-changed` of the config area of `@leyyo/app-hub`, and every pod reports what each section did on `config.results`. The server itself is not part of leyyo; the client and the contract are, so any server that answers them fits. In tests, `ConfigServerMemory` of `@leyyo/app-config-client/testing` answers through the memory HTTP provider: `.set(service, environment, values)`, `isDown`, `asked`.',
    examples: [
      {
        id: 'config-server',
        title: 'The rental service, with the server and without it',
        intro:
          'Wired once at the start, before the application starts; the values come in the bootstrap stage.',
        kind: 'code',
        source: 'app-mono: workspaces/config-client (README, test/config-server.test.ts)',
        code: `import { config, Config, ConfigKey, defineNamespace, Field } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { configServer } from '@leyyo/app-config-client';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'ORDERS', path: 'velo.orders' })
class OrdersConfig {
  @Field('leyyo.core.Integer') @ConfigKey() pageSize = 20;
}
config.onChange(OrdersConfig, 'pageSize'); // may change while running

// AppConfig: a section of the application with the address of the server
new HttpClient({ name: 'config-server', baseUrl: config.get(AppConfig).configServerUrl }).attach();
configServer.use({ client: 'config-server', environment: 'prod' });

// The server answers GET /services/rentals/values?environment=prod with
// { "version": 4, "config": { "velo.orders": { "pageSize": 50 } } }`,
        result:
          'server up: config.get(OrdersConfig).pageSize is 50 from the start, configServer.version is 4\nserver down: the service starts with ORDERS_PAGE_SIZE (or 20), logs "config server down" once, connections.find("config-server", "main") is { isUp: false, isRequired: false }\nserver back: pageSize becomes 50 as a change, audited with actor "config-server" and reason "the config server is back"',
      },
    ],
    nest: '`@nestjs/config` reads no server of its own; a custom `load` function calls one at the start, and a server that is down fails the start unless the code catches it, with no retry.',
  },
  {
    id: 'mounted-secrets',
    level: 'extend',
    label: 'A source of your own: secrets mounted as files',
    summary:
      'Kubernetes, Docker and most secret stores hand secrets to a pod as files (one file per key in a mounted folder), so they never sit in the environment of the process. A source for them is a few lines: `keys()` lists the files, `get(key)` reads one, and `clear(keys)` forgets the values after a successful load, as `envSource` deletes its keys. Placed after the environment, it wins over it; the report names it as the source of each key, and a `@Secret` field read from it is masked like any other.',
    examples: [
      {
        id: 'config-mounted-secrets',
        title: 'The database password, from /var/run/secrets',
        intro:
          'A temporary folder (`folder`) stands for the mounted volume; the host and the pool come from the environment.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Config, config, defineNamespace, envSource, Field, redact, Secret, type ConfigSource } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'ORDERS_DB' })
class OrdersDbConfig {
  @Field('leyyo.core.PlainText') host!: string;
  @Field('leyyo.core.PlainText') @Secret() password!: string;
  @Field('leyyo.core.Integer') poolMax = 10;
}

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

// hide-start
const folder = mkdtempSync(join(tmpdir(), 'velo-secrets-'));
writeFileSync(join(folder, 'ORDERS_DB_PASSWORD'), 's3cr3t-from-vault\\n');
// hide-end
config.load({
  sources: [envSource({ env: { ORDERS_DB_HOST: 'db.velo.internal', ORDERS_DB_POOL_MAX: '20' } }), secretFiles(folder)],
});
out('in a log line', redact(config.get(OrdersDbConfig)));

const report = config.report().filter((line) => line.section === 'velo.shop.OrdersDbConfig');
out('report', report);
rmSync(folder, { recursive: true }); // hide`,
      },
    ],
    nest: 'A custom loader reads the files into the object `ConfigModule` merges; nothing marks the value as a secret or removes it afterwards.',
  },
  {
    id: 'for-authors',
    level: 'extend',
    label: 'For package authors',
    summary:
      '`config` is the one `ConfigEngine` of the process, shared across copies of the core; a package never makes another. A source that gets values by section (a JSON file, a server, a vault) turns them into keys with `flattenConfig`: `{ "velo.pricing": { "vat-rate": 20 } }` gives `velo.pricing.vat-rate`, the form `@ConfigKey` fields are read in. `configOptionsOf(Section)` gives the options of `@Config` (prefix, path, keyCase, switchable, onDemand), inherited ones included, or `undefined` for a class that is no section. A data source driver takes what `.configure(...)` was given through `sourceSettings`: `of(value, OwnConfig, { area, name }, defaultName)` keeps options as they are, or turns a reference to the driver’s config into the section to read (a fork for a named instance), and `read(...)` gives the values once the config is loaded. `EnvironmentItems` are the values `NODE_ENV` and `DEPLOY_ENV` take: `production`, `development`, `staging`, `test`.',
    examples: [
      {
        id: 'config-for-authors',
        title: 'A source that reads a JSON file',
        intro: 'The file holds values by section; the source gives them as keys.',
        kind: 'run',
        logs: false,
        code: `import { type ConfigSource, flattenConfig } from '@leyyo/core';

const file = { 'velo.pricing': { 'vat-rate': 20, deposit: 80 }, LOG_LEVEL: 'info' };
const keys = flattenConfig(file);
const pricingFile: ConfigSource = { name: 'pricing.json', keys: () => keys.keys(), get: (key) => keys.get(key) };

out('keys', [...pricingFile.keys()]);`,
      },
      {
        id: 'config-for-authors-instance',
        title: 'The second instance of a driver',
        intro:
          'The store section of an earlier example stands for the config of a driver; the instance `reports` reads a fork of it under its own prefix.',
        kind: 'run',
        logs: false,
        code: `import { config, configOptionsOf, sourceSettings } from '@leyyo/core';

const StoreConfig = config.classOf('velo.shop.StoreConfig');
const reports = sourceSettings.of('velo.shop.StoreConfig', StoreConfig, { area: 'store', name: 'reports' }, 'default');
if ('section' in reports) {
  out('prefix', configOptionsOf(reports.section)?.prefix);
}`,
      },
    ],
    nest: '`ConfigModule.forFeature(registerAs(...))` per module; a second instance of a driver is a second namespace written by hand.',
  },
];
