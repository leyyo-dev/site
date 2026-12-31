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
        title: 'Rentals that last up to three days in Istanbul',
        intro:
          'Velo opened in Istanbul and Berlin, and the rental service had `48` and `izmir` written into its code. They moved into a config section with those values as defaults, so each deployment says only what differs: three days instead of two, two cities, the local time zone. The time zone was already in `TZ` on every pod, so the field reads that name too. `envSource()` reads `process.env`; here it gets the deployment’s variables directly (hidden in a real service). The report tells where each value came from: the currency kept its default, the time zone came from `TZ`.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rentals.config.ts
import { Alias, Config, config, defineNamespace, envSource, Field } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'RENTALS' })
class RentalsConfig {
  @Field('leyyo.core.Integer')
  @Max(168)
  maxHours = 48;

  @Field("'EUR' | 'TRY'")
  currency: 'EUR' | 'TRY' = 'EUR';

  @Field('List<leyyo.core.PlainText>')
  cities: string[] = ['izmir'];

  @Field('leyyo.core.PlainText')
  @Alias('TZ')
  timeZone = 'UTC'; // the pods already set TZ
}

// src/main.ts: the Istanbul deployment's variables
config.load({
  sources: [
    envSource({
      env: { RENTALS_MAX_HOURS: '72', RENTALS_CITIES: 'izmir; berlin', TZ: 'Europe/Istanbul' },
    }),
  ],
});

// src/rentals/rental.service.ts
const rentals = config.get(RentalsConfig);
out('rentals', rentals);

// "where did 72 come from?" asked on a call: the report answers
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
        title: 'Raise the late fee on one pod while the server keeps the prices',
        intro:
          'Velo’s prices live on a config server, shared by every service that shows a price. During a trial in one city, the team wanted a higher late fee on that pod alone, without touching the server. The environment comes after the server, so one variable wins over it. The `server` source stands for the config server the service reads at the start.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/pricing.config.ts
import { Config, config, ConfigKey, defineNamespace, envSource, Field, type ConfigSource } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'PRICING', path: 'velo.pricing', keyCase: 'kebab' })
class PricingConfig {
  @Field('leyyo.core.Integer')
  @ConfigKey()
  vatRate = 18;

  @Field('leyyo.core.Integer')
  @ConfigKey('deposit')
  depositEur = 50;

  @Field('leyyo.core.Integer')
  @ConfigKey()
  lateFeeEur = 5;
}

// src/main.ts
// what the config server holds under velo.pricing
const values = new Map<string, unknown>([
  ['velo.pricing.vat-rate', 20],
  ['velo.pricing.deposit', 80],
  ['velo.pricing.late-fee-eur', 7],
]);
const server: ConfigSource = { name: 'server', keys: () => values.keys(), get: (key) => values.get(key) };

// later wins: the trial pod's variable comes after the server
config.load({ sources: [server, envSource({ env: { PRICING_LATE_FEE_EUR: '10' } })] });
out('pricing', config.get(PricingConfig));

const report = config.report().filter((line) => line.section === 'velo.shop.PricingConfig');
out('report', report);`,
      },
      {
        id: 'config-sources-env',
        title: 'The variables arrive with the request, not in process.env',
        intro:
          'Velo moved its fleet lookup to a Cloudflare Worker. There the deploy’s variables come as the `env` of the first `fetch`, so `process.env` is empty when the service loads, and the first deploy ran on every default. `config.load({ env })` builds the usual sources (the files of `config/`, then the variables) from them. The second load is the mistake a colleague made the next day: the variables and a source of his own together. Neither would quietly win; the load refuses.',
        kind: 'run',
        logs: false,
        code: `// src/worker.ts
import { Config, config, defineNamespace, envSource, Field, type DeveloperError } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'FLEET' })
class FleetConfig {
  @Field('leyyo.core.Integer')
  maxBikesPerRider = 1;

  @Field('leyyo.core.PlainText')
  city = 'izmir';
}

config.$testReset(); // hide
// what the Worker's fetch(request, env) got
const env = { DEPLOY_ENV: 'staging', FLEET_MAX_BIKES_PER_RIDER: '3', FLEET_CITY: 'berlin' };
config.load({ env });
out('fleet', config.get(FleetConfig));

// the next day: variables and an own source together
try {
  config.load({ env, sources: [envSource({ env })] });
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code); // pass env to your own source instead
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
        title: 'Hear about every wrong value at once',
        intro:
          'A deploy to the new US region came with a week of rentals in hours (200), a currency Velo does not take (`USD`) and a VAT rate typed as a word. In the old service the first one stopped the start, then the next deploy found the second. The load now names all three, refuses as a whole, and the values of the previous load stay.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts: the US region's variables
import { config, type ConfigLoadError, envSource } from '@leyyo/core';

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
  out('error.items', error.items.map((item) => item.message));
}

const Rentals = config.classOf<{ maxHours: number }>('velo.shop.RentalsConfig'); // hide
out('maxHours', config.get(Rentals).maxHours); // the previous load's value, untouched`,
      },
      {
        id: 'config-mistakes-typo',
        title: 'Find out why 72 hours never arrived',
        intro:
          'Ops set the rental limit to 72 and riders still could not book a third day. The variable was `RENTALS_MAX_HOUR`, one letter short. It has the prefix of a section but no field reads it, so the load goes on and answers a warning that points at it.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { config, envSource } from '@leyyo/core';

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
        title: 'Point the archive at its own database',
        intro:
          'Finished rentals older than a year go to an archive database, which needs exactly the settings of the live one: a host and a pool. Instead of a second class with the same two fields, the archive is a fork of the store’s section, with the fields, their rules and markers, under its own prefix.',
        kind: 'run',
        logs: false,
        code: `// src/store/store.config.ts
import { Config, config, defineNamespace, envSource, Field, forkConfig } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'STORE' })
class StoreConfig {
  @Field('leyyo.core.PlainText')
  host = 'localhost';

  @Field('leyyo.core.Integer')
  poolSize = 10;
}

// src/store/archive-store.config.ts
const ArchiveStoreConfig = forkConfig(StoreConfig, 'velo.shop.ArchiveStore', { prefix: 'ARCHIVE_STORE' });

// src/main.ts
config.load({
  sources: [envSource({ env: { STORE_HOST: 'db.velo.internal', ARCHIVE_STORE_HOST: 'archive.velo.internal' } })],
});
out('config.get(StoreConfig).host', config.get(StoreConfig).host);
out('config.get(ArchiveStoreConfig).host', config.get(ArchiveStoreConfig).host);`,
      },
      {
        id: 'config-copies-off',
        title: 'Run a small city without Redis',
        intro:
          'A pilot town has a few dozen bikes, and a Redis there would cost more than it saves. The cache section is `switchable`, so that deployment sets `CACHE=off`: nothing of the section is read, and the code asks before it connects.',
        kind: 'run',
        logs: false,
        code: `// src/cache/cache.config.ts
import { Config, config, defineNamespace, envSource, Field } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'CACHE', switchable: true })
class CacheConfig {
  @Field('leyyo.core.PlainText')
  url = 'redis://localhost';
}

// src/main.ts: the pilot town's variables
config.load({ sources: [envSource({ env: { CACHE: 'off' } })] });

// src/cache/cache.module.ts: connect only when the cache is on
out('config.isEnabled(CacheConfig)', config.isEnabled(CacheConfig));`,
      },
    ],
    nest: 'Two `registerAs` namespaces written out twice, or a factory that builds both from a prefix; turning a feature off is a key the code checks itself.',
  },
  {
    id: 'secrets',
    principles: ['secure-by-default', 'timeouts'],
    level: 'scale',
    label: 'Secrets',
    summary:
      "A `@Secret` field is masked in logs and error params, never shown in the report, never changed while running (only a rotation changes it), and its key is removed from the environment after a successful load, so a child process or a dump never sees it. `@ClearEnv()` removes the key of a field that is no secret the same way (a webhook address a child process must not inherit), or only when `check(value)` says so: `@ClearEnv((v) => String(v).startsWith(\"https://\"))`. A section the code reads only sometimes is `onDemand`: its required keys are asked for when it is first read.\n\n**Secret stores.** `secretSources.use({ store, secrets })` of `@leyyo/app-config` adds a secret store as a source of the `@Secret()` fields: AWS Secrets Manager (`AwsSecretStore` of `@leyyo/app-config-aws`), GCP Secret Manager (`GoogleSecretStore`, `-gcp`), Azure Key Vault (`AzureSecretStore`, `-azure`), HashiCorp Vault and OpenBao (`VaultSecretStore` of `@leyyo/app-config-vault`: the KV version 2 engine through an HTTP client of `@leyyo/http`, no SDK), and `SecretStoreMemory` for tests. The values load at the start, all or nothing; every `CONFIG_SECRETS_REFRESH_MS` (5 minutes by default) a secret whose version changed is applied as a rotation.\n\n**By environment key.** A secret is bound by the environment key of the field it fills: `secrets: { SQL_POSTGRES_USER: 'prod/shop-db#user', SQL_POSTGRES_PASSWORD: 'prod/shop-db#password', SQL_POSTGRES_REPORTS_PASSWORD: 'prod/reports-db#password', HUB_REPORT_KEY: 'prod/hub-report-key' }`. It reaches any field of any `@Config` section: those of leyyo’s own drivers and of the hub, `@Sealed` ones, on-demand sections and named connections (`SQL_POSTGRES_REPORTS_PASSWORD` is the connection named `reports`). Nothing has to be set in the environment for it. A section that lacks only keys a store fills waits for the store, while any other missing key still fails the first load. The stores are read before any other bootstrap work, so the values are there before the first driver opens; a key still missing after the read fails the start with `ConfigLoadError`. A field that is no secret (the user) is filled only beside a secret field of its section, from the same secret, so a user and its password always come together; anything else is `leyyo.config.secrets.not-secret`. A key that belongs to no field is `leyyo.config.secrets.unknown-key`; an `@Alias` (`PGUSER`) is no key to bind. The older form, section path and `@ConfigKey` (`{ 'shop.db': { password: 'prod/shop-db#password' } }`), still fills the secret fields of an own section with a path, and both forms may stand in one call.\n\n**Rotation of a sealed field.** The user and the password of leyyo’s connections are `@Sealed`: a rotation does not change them while the service runs. Both keep the values of the start, and the rotation is logged once (`a rotated secret is taken at the next start`, with the keys). So rotate between two database users, and keep the old one valid until every pod has restarted. A key that is not sealed (`HUB_REPORT_KEY`) changes while the service runs.\n\n**What the server answers.** A store throws what its client gives, and `secretSources` wraps it in a `SecretReadError` (503) with it as the cause: the start fails with it, while at a refresh the field keeps its value and the failure is logged. No error carries a token, a credential or a value. `SecretReadError`, `SecretFormatError` and `SecretTimeoutError` carry the store in `store` and the name of the secret in `secretName` (it was `secret` before `@leyyo/app-config` 2.0.33). On Vault, a secret, a version or a mount that is not there, deleted or destroyed is 404 (`NotFoundError`); an unknown, revoked, expired or missing token, and a path outside the token’s policy, 403 (`HttpClientUpstreamError`); a `?version=` that is no number 400 (`BadRequestError`); a server that cannot be reached `HttpClientNetworkError`. A deleted secret keeps its last value in the running service until it is written again (a rotation) or the service restarts, when the start fails.\n\n**How the stores were checked.** The Vault store ran against HashiCorp Vault 2.2.3 in dev mode (2026-12-23); OpenBao, a sealed or standby server, a namespace of Vault Enterprise and TLS were not tried, and it stays experimental until an application ran on it. The AWS, GCP and Azure stores have not met a real account yet: their tests run the real SDK clients on a service in memory below them (behind the `requestHandler` of AWS, the `httpClient` of Azure, a gRPC server made from the SDK’s protos for GCP), so the SDK makes the errors itself, and their answers are what the API references say.\n\n**Fields of a secret.** `name#field` takes a field of a secret that is a JSON object. A field that is a number or a boolean is taken as its text, in every store: `\"port\": 5432` of an AWS RDS secret gives `5432`, `true` gives `true`, and the field of the config converts it as it does a value of the environment. The text is what JavaScript writes for the number it read, so `1.50` gives `1.5` and a whole number beyond 2^53 has lost its last digits; an id that long is stored as a text in the secret. A field that is `null`, an object or an array, a missing field, a secret that is no JSON object and a number beyond the doubles (`1e400`) are a `SecretFormatError`.\n\n**A read that never ends.** An endpoint that takes the connection and never answers would hold the start: google-gax retries `UNAVAILABLE` until the time limit of the call, 60 s by default, and the AWS SDK and the Azure pipeline set no request timeout of their own. So the Google, AWS and Azure stores end a read as a whole, the tries of the SDK included, at their `timeoutMs` (10 000 ms by default; `0` sets no limit) with `SecretTimeoutError` (504) as the cause of the `SecretReadError`, and cancel the call. A limit of the client that is shorter still ends the read sooner, with the SDK’s own error; the store replaces none of the client’s settings. A `timeoutMs` that is no whole number from 0 is the developer error `leyyo.config.secrets.invalid-timeout`. `SecretReadLimit` does the same for a store of your own: `new SecretReadLimit(name, timeoutMs).run(secret, (signal) => ...)`. The Vault store is bound by the `timeoutMs` of its HTTP client. Verified below the real SDK clients and on TCP servers that never answer; not yet on an account.",
    examples: [
      {
        id: 'config-secrets',
        title: 'Start the shop before the payment key is there',
        intro:
          'The payment provider’s key arrives days after a new city’s shop goes up, and the shop should still start: it shows the fleet, it just does not take money yet. Only the payment service reads the section, so it is `onDemand`: the start goes on without the key, and the first read of the section is what fails.',
        kind: 'run',
        logs: false,
        code: `// src/payments/payments.config.ts
import { ClearEnv, Config, config, type ConfigLoadError, defineNamespace, envSource, Field, Secret } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'PAYMENTS', onDemand: true })
class PaymentsConfig {
  @Field('leyyo.core.PlainText')
  @Secret()
  apiKey!: string;

  @Field('leyyo.core.PlainText')
  merchant = 'velo';

  @Field('leyyo.core.PlainText | undefined')
  @ClearEnv()
  webhookUrl?: string; // no child process inherits it
}

// src/main.ts: a new city, no key yet
config.load({ sources: [envSource({ env: {} })] });

// src/payments/payment.service.ts: the first rider who pays
try {
  config.get(PaymentsConfig);
} catch (e) {
  const error = e as ConfigLoadError;
  out('error.items', error.items.map((item) => item.message));
}`,
      },
      {
        id: 'config-secrets-loaded',
        title: 'Keep the payment key out of the logs and the environment',
        intro:
          'The key arrived. The payment service reads `apiKey` as it is; a log line of the section gets it masked, the report never shows it, and its variable and the webhook’s are gone from the environment after the load, so a child process or a crash dump never sees them.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { config, envSource, redact } from '@leyyo/core';

const env: Record<string, string | undefined> = {
  PAYMENTS_API_KEY: 'pk_live_51Hc0ffee',
  PAYMENTS_WEBHOOK_URL: 'https://velo.example/hooks/payments',
  PAYMENTS_MERCHANT: 'velo-izmir',
};
config.load({ sources: [envSource({ env })] });

const Payments = config.classOf('velo.shop.PaymentsConfig'); // hide
out('in a log line', redact(config.get(Payments)));
out('report', config.report().find((line) => line.key === 'PAYMENTS_API_KEY'));
out('env', env); // only the merchant is left`,
      },
    ],
    nest: 'No secret marker: a key read from `ConfigService` is a plain string in logs and errors, and it stays in `process.env`.',
  },
  {
    id: 'changes',
    level: 'scale',
    label: 'Config that changes while the service runs',
    summary:
      'With `@leyyo/app-config`, `configChanges.apply(values, { actor, reason })` changes config sections by their `path` and `@ConfigKey` names, the form a config server and the hub send. Only a field someone listens to changes (`config.onChange(Section, field)`, `@OnConfigChange`); a `@Sealed` field never does, nor a secret unless the change is a rotation (`isRotation: true`), and the rest of a change is dropped. A change is checked as a whole with the section’s types and rules: one wrong value refuses all of it. Each section ends in one of `ConfigChangeOutcomeItems` (`applied`, `unchanged`, `refused`, `rolled-back` when a listener failed), which `apply` answers in its results and never throws for the data. Each end is logged with who changed what and why (secrets masked): `changed while running` at `info`, `change rolled back` at `warn`. Nothing is kept: a history of the changes is those log lines, or the results the hub reports. Settings change the same way through `settingsChanges`.',
    examples: [
      {
        id: 'config-changes',
        title: 'Follow a new VAT rate without a restart',
        intro:
          'A new tax law moved VAT to 21 on the first of the month, and nobody wanted to restart every pricing pod at midnight. The quote service listens to the VAT rate, so it takes the new value at once. The deposit, sent in the same change, has no listener and is dropped: nothing in the service would notice it, so it waits for the next start. Applying the same values again would end `unchanged`. The pricing section is the one of the earlier example.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/quote.service.ts
import { config } from '@leyyo/core';
import { configChanges } from '@leyyo/app-config';

const Pricing = config.classOf<{ vatRate: number; depositEur: number }>('velo.shop.PricingConfig'); // hide
config.onChange(Pricing, 'vatRate', (next, previous) => {
  out('vatRate', { previous, next }); // reprice the open quotes
});

const [result] = await configChanges.apply(
  { 'velo.pricing': { 'vat-rate': 21, deposit: 100 } },
  { actor: 'ops', reason: 'new tax law' },
);
out('result.outcome', result?.outcome);
out('depositEur', config.get(Pricing).depositEur); // still the value of the start`,
      },
      {
        id: 'config-changes-refused',
        title: 'A word where a number belongs',
        intro:
          'Someone typed `high` into the VAT field of the console. The value does not fit the field’s type, so the whole change is refused and the VAT rate stays 21.',
        kind: 'run',
        logs: false,
        code: `// what the console sent
import { configChanges } from '@leyyo/app-config';

const [result] = await configChanges.apply(
  { 'velo.pricing': { 'vat-rate': 'high' } },
  { actor: 'ops', reason: 'typo in the console' },
);
out('result.outcome', result?.outcome);
out('result.error.name', result?.error?.name);`,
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
      "A company keeps the config and settings of its services in one place, per service and environment, with a history and a way back. `@leyyo/app-config-client` is the service’s side of it: `configServer.use({ client, environment })` (a `ConfigServer`; its `ConfigServerOptions` are the name of the HTTP client, the environment and, optionally, the service) takes the values of the service at the start in one call, `GET /services/{service}/values?environment=...`, through an HTTP client the application attached (so with its authorization), the service being the `name` of its package.json unless `service` is given. The answer is `ConfigServerValues` of `@leyyo/app-types`, `{ version, config, settings }`; its values are a layer above the environment, the files and the mounted settings file, read by every field at the start, and `configServer.version` tells which version the service runs on. A server that can not be reached does not stop the start: the service runs on the layers below, logs `config server down` once, and the connection (optional, its error `ConfigServerUnavailableError`, a 503) is tried again in the background; once the server answers, its values are applied like a change while running, by the actor `config-server`, so only the fields someone listens to take them. An answer that is not values is a developer error (`leyyo.config.server.invalid-answer`). Changes while running come on the hub, `config.values-changed` of the config area of `@leyyo/app-hub`, and every pod reports what each section did on `config.results`. The server itself is not part of leyyo; the client and the contract are, so any server that answers them fits. In tests, `ConfigServerMemory` of `@leyyo/app-config-client/testing` answers through the memory HTTP provider: `.set(service, environment, values)`, `isDown`, `asked`.\n\n**A wrong value no longer stops the start** (`@leyyo/app-config-client` 2.0.28, behaviour change of 2026-12-31). Before, one value of the server that did not fit stopped every pod that started (`ConfigLoadError`). Now its section keeps the layers below, the other sections take theirs, the refusal is logged at `warn`, and the config area tells the server on `config.results` once the hub is up. A remote source of your own does the same with `isPerSection: true` on its `RemoteValuesSource` (`@leyyo/app-config` 2.0.32); its `version` goes with the values, and `configChanges.reportSource` / `onSourceReport` hand the outcome of the start to whoever reports it. Secret stores stay all or nothing: a secret that fails still stops the start.\n\n**What the server may offer.** `config.declared` (`ConfigDeclaration` of `@leyyo/app-types` 2.0.9) gives every field of every section (`ConfigSchemaSection`, `ConfigSchemaField`) its `type` (`leyyo.core.Integer`), its `limits` as JSON Schema keywords (`{ type: 'integer', minimum: 1, maximum: 9 }`, `{ enum: ['fast', 'safe'] }`) and its `default` in code, so the server checks a value before it sends it. The default of a secret is never in it, nor an object or a URL with a user and a password. A `validate` function cannot be described: the pod has the last word.\n\n**Several environments on one hub** (`@leyyo/app-hub` 2.0.37). A message of the areas `config`, `logger`, `errors` and `error-reports` may name an `environment`: a pod takes it only when that is its own `HUB_SERVICE_ENVIRONMENT`, and while it has none it skips every message that names one, with a warning. A message without one is for every environment. What the pod sends (`config.values`, `config.declared`, `config.results`, ...) carries its environment. The commands of the messaging areas do not know it yet.",
    examples: [
      {
        id: 'config-server',
        title: 'Take the values from the config server, and start even when it is down',
        intro:
          'Velo keeps the values of every service on one config server, with a history and a way back. The rental service wires it once in `main.ts`, before the application starts; the values come in the bootstrap stage. One night the server was down during a deploy, and the rental service still started on its own files and variables, then took the server’s values when it came back.',
        kind: 'code',
        source: 'app-mono: workspaces/config-client (README, test/config-server.test.ts)',
        code: `// src/orders/orders.config.ts
import { config, Config, ConfigKey, defineNamespace, Field } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { configServer } from '@leyyo/app-config-client';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'ORDERS', path: 'velo.orders' })
class OrdersConfig {
  @Field('leyyo.core.Integer')
  @ConfigKey()
  pageSize = 20;
}
config.onChange(OrdersConfig, 'pageSize'); // may change while running

// src/main.ts
// AppConfig: a section of the application with the address of the server
// Velo's own server: internal (a tokenProvider says it too); without either it counts as a third party
new HttpClient({ name: 'config-server', baseUrl: config.get(AppConfig).configServerUrl, audience: 'internal' }).attach();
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
        title: 'Read the database password from the mounted secret',
        intro:
          'Velo’s security review asked that no password sit in the environment of a pod, where any child process inherits it. The platform team mounts secrets as files instead, one per key, under `/var/run/secrets`. A source of a few lines reads them; it comes after the environment, so it wins, and the report names it. A temporary folder stands for the mounted volume (hidden); the host and the pool come from the environment.',
        kind: 'run',
        logs: false,
        code: `// src/orders/orders-db.config.ts
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path';
import { Config, config, defineNamespace, envSource, Field, redact, Secret, type ConfigSource } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Config(FQN, { prefix: 'ORDERS_DB' })
class OrdersDbConfig {
  @Field('leyyo.core.PlainText')
  host!: string;

  @Field('leyyo.core.PlainText')
  @Secret()
  password!: string;

  @Field('leyyo.core.Integer')
  poolMax = 10;
}

// src/config/secret-files.source.ts
function secretFiles(path: string): ConfigSource {
  const cache = new Map<string, string>();
  return {
    name: 'secret-files',
    keys: () => readdirSync(path),
    get: (key) => {
      if (!cache.has(key) && readdirSync(path).includes(key)) cache.set(key, readFileSync(join(path, key), 'utf8').trim());
      return cache.get(key);
    },
    clear: (keys) => keys.forEach((key) => cache.delete(key)), // forget them after a good load
  };
}

// hide-start
const folder = mkdtempSync(join(tmpdir(), 'velo-secrets-'));
writeFileSync(join(folder, 'ORDERS_DB_PASSWORD'), 's3cr3t-from-vault\\n');
// hide-end
// src/main.ts: folder is /var/run/secrets/orders-db on the pod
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
        title: 'Let the pricing team keep their values in one JSON file',
        intro:
          'The pricing team keeps its values in a JSON file grouped by section, the way they think of them. A source has to give keys, so `flattenConfig` turns the groups into the keys `@ConfigKey` fields are read under.',
        kind: 'run',
        logs: false,
        code: `// src/config/pricing-file.source.ts
import { type ConfigSource, flattenConfig } from '@leyyo/core';

const file = { 'velo.pricing': { 'vat-rate': 20, deposit: 80 }, LOG_LEVEL: 'info' };
const keys = flattenConfig(file);
const pricingFile: ConfigSource = { name: 'pricing.json', keys: () => keys.keys(), get: (key) => keys.get(key) };

out('keys', [...pricingFile.keys()]);`,
      },
      {
        id: 'config-for-authors-instance',
        title: 'Give a driver a second, named instance',
        intro:
          'A driver author wants a service to run a second connection for its reports, configured apart from the main one. The store section of an earlier example stands for the driver’s config; the instance `reports` reads a fork of it under its own prefix.',
        kind: 'run',
        logs: false,
        code: `// src/store-driver.ts
import { config, configOptionsOf, sourceSettings } from '@leyyo/core';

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
