/**
 * The edge runtimes page (`/edge-runtimes/`): what lets one Leyyo application run on Node.js and,
 * later, on an edge runtime (Cloudflare Workers with `nodejs_compat`, Deno, Bun, Vercel Edge), as
 * `@leyyo/core` 2.0.106 builds it (common-mono `docs/edge.md`, use case common-u1444): the
 * shipped files through an `AssetSource`, the process through a `ProcessHost`, the config given
 * with the first request, the system values read on first use, and what stays Node.js-only. The
 * examples run on Node.js, as everything on this site does: they set the edge ports by hand, the
 * way a Worker's entry sets them, and show what the core then does. Each example's code is shown
 * as it is written here and run as it is by `npm run examples:generate edge`
 * (`commands/examples.cjs`, one process each: a port set in one example never reaches the next);
 * its outputs go into `edge.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const EDGE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'worker',
    principles: ['12f-3'],
    level: 'build',
    label: 'A service on a Worker: the four lines that differ',
    summary:
      'On Node.js nothing changes: every port below has a Node.js side that is the default and does exactly what the core did before, so a Node.js application sees nothing new. On an edge runtime the entry of the Worker sets the ports before the application starts: the bundled files (`packageAssets.useSource(new BundledAssetSource(files))`), the process (`processHost.use(isolateProcessHost)`), the name and version a bundle cannot read (`runtimeInfo.use({ name, version })`), the work after the answer (`backgroundWork.use(isolateBackgroundWorkHost)`: no timers, the loops and retries wait for `backgroundWork.runDue()`), and, in `fetch`, the config from the variables the Worker gets with its first request (`config.load({ env })`), then `lifecycle.start()` once; each call is opened with the platform’s `waitUntil` (`asl.run(kind, fn, { waitUntil })`), so what it defers (`asl.defer`) outlives the answer, and the Worker’s cron triggers call a `scheduled` handler that hands its tick to `scheduledRounds.run(...)`, which runs the rounds the packages added: `leyyo.scheduler` (the jobs due in the minute), `leyyo.delayed` and `leyyo.webhook` (with `isTimed: false` in their settings) and `leyyo.entity.loops` (the outbox relay and the trash purge) (the work after the answer page, /work-after-the-answer/, and the scheduled entry point page, /scheduled-entry-point/). `files` is the module `leyyo-build assets src/gen/assets.ts --module` of `@leyyo/build` writes. Why ports and not a second framework: the user decided on 2026-11-22 that nothing in the public API may block edge runtimes later and that no feature is cut for them, so every Node.js-bound need sits behind an abstraction whose Node.js implementation is what ran before. Made before 1.0 each port is an addition; made after, each would have changed a public type. The cost is honest: there is no fetch provider of the HTTP server yet (`@leyyo/server-fetch` comes after 1.0), so the Worker below answers with a handler of its own, and many drivers stay Node.js-only (the last section).',
    examples: [
      {
        id: 'edge-worker',
        title: 'The rentals API on a Cloudflare Worker',
        source: 'common-mono/docs/use-cases.md (common-u1444)',
        intro:
          'The product owner wants the price list served from the edge, next to the riders, without a second code base. The service keeps its config section and its texts; only the entry differs. `files` stands for the module `leyyo-build assets src/gen/assets.ts --module` generates with the bundled files, and `worker.fetch` and `worker.scheduled` are called here the way the Workers runtime calls them, with a `ctx` whose `waitUntil` keeps what it is given.',
        kind: 'run',
        logs: false,
        code: `// src/worker.ts
import { asl, backgroundWork, BundledAssetSource, Config, config, defineNamespace, Field, isolateBackgroundWorkHost, isolateProcessHost, lifecycle, logger, packageAssets, processHost, runtimeInfo, scheduledRounds, systemInfo } from '@leyyo/core';

const FQN = defineNamespace('velo.pricing');

@Config(FQN, { prefix: 'PRICING' })
class PricingConfig {
  @Field('leyyo.core.Integer')
  hourlyEur = 4;

  @Field('leyyo.core.PlainText')
  city = 'izmir';
}

// the bundled files: in a real build the module of leyyo-build assets src/gen/assets.ts --module
const files = { 'config/default.json': JSON.stringify({ PRICING_CITY: 'berlin' }) };

// before anything starts: no disk, no process, no package.json in a bundle
packageAssets.useSource(new BundledAssetSource(files));
processHost.use(isolateProcessHost);
runtimeInfo.use({ name: '@velo/pricing', version: '1.4.0' });
backgroundWork.use(isolateBackgroundWorkHost); // no timers: loops and retries wait for runDue

interface Ctx { waitUntil(work: Promise<unknown>): void }
const log = logger.named('velo.pricing');

const worker = {
  async fetch(request: Request, env: Record<string, string>, ctx: Ctx): Promise<Response> {
    if (!config.isLoaded) {
      config.load({ env }); // the variables come with the first request, not in process.env
      await lifecycle.start();
    }
    ctx.waitUntil(backgroundWork.runDue()); // the loops and retries due by now
    return asl.run('http', () => {
      const pricing = config.get(PricingConfig);
      asl.defer(Promise.resolve().then(() => log.info('price list served', { city: pricing.city }))); // after the answer
      return Response.json({ service: systemInfo.serviceName, version: systemInfo.version, city: pricing.city, hourlyEur: pricing.hourlyEur });
    }, { waitUntil: ctx.waitUntil.bind(ctx) });
  },
  // the cron triggers of wrangler.toml call it
  async scheduled(controller: { scheduledTime: number; cron: string }, env: Record<string, string>, ctx: Ctx): Promise<void> {
    if (!config.isLoaded) {
      config.load({ env });
      await lifecycle.start();
    }
    const report = await scheduledRounds.run({ at: new Date(controller.scheduledTime), cron: controller.cron, waitUntil: ctx.waitUntil.bind(ctx) });
    out('scheduled', report.rounds.map((r) => [r.name, r.isOk]));
  },
};

// GET https://pricing.velo.workers.dev/prices, with the variables of the deploy
const kept: Promise<unknown>[] = [];
const ctx: Ctx = { waitUntil: (work) => { kept.push(work); } };
const answer = await worker.fetch(new Request('https://pricing.velo.workers.dev/prices'), { DEPLOY_ENV: 'production', PRICING_HOURLY_EUR: '5' }, ctx);
const prices = await answer.json();
out('prices', prices);
out('kept by the platform', kept.length); // runDue and the deferred log line
await Promise.all(kept);

// the cron trigger */5 * * * * fires
await worker.scheduled({ scheduledTime: Date.now(), cron: '*/5 * * * *' }, {}, ctx);
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'Nest runs on Node.js (Express or Fastify); a Worker is a separate code base written for the platform.',
  },
  {
    id: 'assets',
    level: 'scale',
    label: 'Shipped files without a disk: `AssetSource`',
    summary:
      'Texts, settings, the type records (`types.json`), the files of `config/`, templates and the files of the API viewers are read through one source, `packageAssets.source`, an `AssetSource`: `list`, `readText`, `readBytes`, `watch` and `installed(name, from)` over locations built with `locate`, `appLocation`, `workLocation`, `resolve` and `join`. `nodeAssetSource` is the disk, as before, with `fs.watch` for changes. `BundledAssetSource` takes a map from a key to the content of a file (text, or `Uint8Array` for a binary file) and watches nothing, since a bundle never changes while it runs. The keys are paths joined with `/`: `<package>/<path>` for a file of a package’s `assets` folder (`@leyyo/core/i18n/en.json`), `app/<path>` for the application’s, `config/<file>` for a config file, `node_modules/<package>/package.json` for the package.json of an installed package (so `installed(name)` answers its version), `node_modules/<package>/dist/assets/leyyo/types.json` for the records of a package that has them, and `node_modules/<package>/<path>` for the files a package or the application names in `leyyo.bundleFiles` of its package.json (`{ "leyyo": { "bundleFiles": { "swagger-ui-dist": ["swagger-ui.css", "swagger-ui-bundle.js"] } } }`: files of an installed package that are no assets of a Leyyo package, such as a viewer a route serves). `AssetFolder.dir` and `AssetFile.path` keep their names but are locations of the source: absolute paths on Node.js, keys on an edge runtime; read them with `packageAssets.source.readText(location)`, never with `fs`. A package’s folder is located when it is first read, so a source set after the package registered finds it too. The map is generated: `leyyo-build assets src/gen/assets.ts --module` of `@leyyo/build` (the leyyo-build page, /cli-leyyo-build/) writes it as one module, keyed as above, from the `dist/assets` of every package the application runs on (its `dependencies` and `peerDependencies`, and theirs), the application’s own `dist/assets` and the `*.json` files of its `config` folder; text stays a string, any other file is base64 in the source and a `Uint8Array` once the module loads, the keys are sorted and the module holds no date, so the same files give the same module. It counts toward the script size limit of the runtime, and a file read with `fs` from another place, or a package reached only by a `devDependency`, is missing at run time. Left for later, and honest about it: the static files of the HTTP server still join paths with `node:path`. The template provider reads through the asset source since template-12 (`app/templates/...` and `<package>/templates/...` in a bundle; the templates page), and the files of `@leyyo/app-web` (`src/assets/web/`, the host-root files page, /host-root-files/) too.',
    examples: [
      {
        id: 'edge-assets',
        title: 'The texts of a package and of the app, from the bundle',
        intro:
          'The greetings package ships English texts, and the pricing service words one of them its own way. On a Worker both come from the bundle, in the same layers as on the disk: the packages first, the application last, so the application wins.',
        kind: 'run',
        logs: false,
        code: `// src/worker.ts
import { BundledAssetSource, packageAssets, packageGuard } from '@leyyo/core';

const files = {
  '@velo/greetings/texts/en.json': JSON.stringify({ hello: 'Hello', bye: 'Goodbye' }),
  'app/texts/en.json': JSON.stringify({ hello: 'Welcome to Velo' }),
};
packageAssets.useSource(new BundledAssetSource(files));

// index.ts of the greetings package: in a bundle its module is the bundle itself
packageGuard.register('@velo/greetings', 'file:///worker.js');

const texts = packageAssets
  .read('texts')
  .map((file) => ({ origin: file.origin, path: file.path, value: file.value }));
out('texts', texts); // the path is a key of the bundle, not a file`,
      },
    ],
    nest: 'Assets are files next to `dist`, read with `fs`; a Worker build copies or inlines them by hand.',
  },
  {
    id: 'process',
    level: 'scale',
    label: 'No signals and no exit: `ProcessHost`',
    summary:
      'An isolate gets no `SIGTERM` and cannot end itself; its platform ends it. The core and `@leyyo/app-infra` therefore never touch `process`: the shutdown signals, the exit of the lifecycle’s tasks, the errors nothing caught (`handleUncaught`) and the uptime go through `processHost`, a `ProcessHost` with `onSignal(signal, listener)` (returns the function that stops listening), `hasSignalListener(signal)`, `exit(code)`, `onFatal(listener)` and `uptimeSeconds()`. `nodeProcessHost` is the default (`process` of Node.js, which Bun and Deno give too). `isolateProcessHost` has no signals (`hasSignals` is `false`), an exit that does nothing, the global `error` and `unhandledrejection` events for the fatal errors, and the age of the isolate (`performance.now()`) as its uptime. Set it with `processHost.use(isolateProcessHost)` before the application starts; listeners taken before stay on the host they were given to. `InfraHost` of app-infra, its force exit and the uptime of `/infra/info` run on it too, so on an isolate app-infra takes no signal.',
    examples: [
      {
        id: 'edge-process',
        title: 'A fatal error on an isolate is logged, and the isolate keeps answering',
        intro:
          'On Node.js an exit with 1 ends the pod and Kubernetes starts a new one. On a Worker there is nothing to exit: the platform recycles isolates itself. The isolate host makes the same code safe there.',
        kind: 'run',
        logs: false,
        code: `// src/worker.ts
import { isolateProcessHost, processHost } from '@leyyo/core';

processHost.use(isolateProcessHost);

const host = { name: processHost.name, hasSignals: processHost.hasSignals };
out('host', host);

processHost.onSignal('SIGTERM', () => out('stopping', true)); // never called: an isolate gets no signals
processHost.exit(1); // what the core does after a fatal error: nothing, on an isolate
out('stillAnswering', true);`,
      },
    ],
    nest: '`app.enableShutdownHooks()` and `process.exit` are Node.js; on an edge runtime they are left out by hand.',
  },
  {
    id: 'runtime-info',
    level: 'scale',
    label: 'Who is running: `runtimeInfo` and `instance`',
    summary:
      '`systemInfo` is read on its first use, not when the core loads (`runtimeInfo.read()`; `systemInfo` is a view of it): while a module loads an isolate runs no I/O and its clock stands at zero, so a value read then would be wrong. `nodeVersion`, `pid` and `hostname` are `undefined` without a process, and `platform` and `arch` are `unknown` where the runtime does not say. `instance` always names the running instance: the host name (the pod in Kubernetes), else an id made once per isolate, `isolate-<8 hex>`; hub messages, events, leases and the `hostname` of `/infra/info` name the pod with it. A bundle has no package.json, so the application gives its name and version with `runtimeInfo.use({ name, version })` before it starts; given values win over what is read, and `serviceName` follows `name`. `startedAt` is the load time, or the first read where the clock was zero while loading (Workers).',
    examples: [
      {
        id: 'edge-runtime-info',
        title: 'The service names itself in its logs and on the hub',
        intro:
          'The first Worker build logged `service: undefined`: there is no package.json in a bundle to read the name from. One line in the entry gives it.',
        kind: 'run',
        logs: false,
        code: `// src/worker.ts
import { runtimeInfo, systemInfo } from '@leyyo/core';

runtimeInfo.use({ name: '@velo/pricing', version: '1.4.0' }); // before the application starts

const service = { name: systemInfo.name, serviceName: systemInfo.serviceName, version: systemInfo.version };
out('service', service);`,
      },
    ],
    nest: 'Nothing like it: the name and version are read from `package.json` by code of your own.',
  },
  {
    id: 'signing',
    level: 'extend',
    label: 'Crypto that every runtime has',
    summary:
      'The hub signs its messages on WebCrypto (`crypto.subtle`: HMAC-SHA256, Ed25519, SHA-256 for key ids), which every target runtime has, Vercel Edge included; the signatures and key ids are byte for byte those of `node:crypto`, so a Node.js pod and an isolate read each other’s messages. WebCrypto is async only, so `hubSigning.sign`, `open`, `signReport`, `openReport` and `keyIdOf` return promises since core 2.0.106 (a breaking change: add `await`). A port over the sync API was weighed and dropped, since a sync port cannot be backed by WebCrypto. `keysOf` stays sync and checks a PEM by its form; its bytes are read at the first use, and the hub reads every key at start, so a bad key still stops the start. `hubSigning.sendReport(transport, channel, data)` sends a report at once when no `HUB_REPORT_KEY` is set, so unsigned reports keep their order. The hub page shows the signatures at work (/hub/).',
    examples: [],
    nest: 'No hub; signing with `node:crypto` ties the code to Node.js.',
  },
  {
    id: 'streams-upgrades',
    level: 'scale',
    label: 'Web streams for buckets, and a WebSocket provider without `node:http`',
    summary:
      'Two more public types no longer name Node.js. The body of a bucket object is a web stream, `ReadableStream<Uint8Array>`, on every driver and runtime, with `nodeStream()` for Node.js code that pipes; `put` takes text, bytes, a web stream, an async iterable or a Node.js `Readable`, and the drivers read and write web streams (the buckets page). A WebSocket provider starts on a `WsUpgradeSource` (anything with `addUpgrade`; the HTTP server provider fits it as it is) and builds its handshake with `handshakeOf` from a neutral `WsUpgradeRequest` (`url`, `headers`, `remoteAddress`), which a Node.js request and a fetch `Request` both give; the base of `@leyyo/websocket` no longer imports `node:http` (the WebSocket page). Left of these: the stream helpers of the HTTP server, its Node.js mid-class and the request of graphql-ws, in the open list below.',
    examples: [],
    nest: 'Express and Fastify bodies are Node.js streams; a WebSocket adapter takes the `node:http` server.',
  },
  {
    id: 'migration-steps',
    level: 'scale',
    label: 'Migration steps without a disk: `StepSource`',
    summary:
      'The migration and seed files of `@leyyo/migrate` are read through a `StepSource` (`list(folder)`, `read(folder, name)`, a folder given as its parts below the assets, never as a path). The default, `assetStepSource`, reads them through the asset source above: the files on the disk on Node.js, as before, and on an edge runtime the bundled files of `packageAssets.useSource(new BundledAssetSource(files))` under `app/migrations/{tech}/{connection}/V001__name.{ext}` and `app/seeds/{tech}/{connection}/{environment}/S001__name.{ext}`, with nothing else to set. A bundle of its own kind (a manifest generated at build time, a key-value store) is a source of the application’s own, `stepFiles.useSource(source)`, set before the tasks run (the migrations page, /migrate/). The text a source gives is the step as it is, a byte order mark included, so a step keeps its checksum on the disk and in the bundle. The lease that keeps one pod migrating is held by `<instance>:<uuid>` (`systemInfo.instance` and a new UUID for each hold), so it needs no process id.',
    examples: [
      {
        id: 'edge-migration-steps',
        title: 'The pricing Worker reads its migrations from the bundle',
        intro:
          'The pricing Worker runs its D1 migrations at deploy, and the files come with the bundle under `app/migrations/...`. The default step source reads them there, with the versions and checksums the same files give on the disk.',
        kind: 'run',
        logs: false,
        code: `// src/worker.ts
import { BundledAssetSource, packageAssets } from '@leyyo/core';
import { stepFiles } from '@leyyo/migrate';

packageAssets.useSource(
  new BundledAssetSource({
    'app/migrations/postgres/main/V001__create_prices.sql': 'CREATE TABLE prices (id TEXT PRIMARY KEY);',
    'app/migrations/postgres/main/V002__add_currency.sql': 'ALTER TABLE prices ADD COLUMN currency TEXT;',
  }),
);

// what the SQL area reads through the default source, assetStepSource
out('stepFiles.source.name', stepFiles.source.name);
const steps = stepFiles.read('migration', 'main', ['postgres', 'main'], 'sql');
out('steps', steps.map((step) => ({ version: step.version, name: step.name, origin: step.origin })));`,
      },
    ],
    nest: 'Migration tools read a folder with `fs`; on a Worker the files are inlined by hand or the migrations run from a machine with a disk.',
  },
  {
    id: 'node-only',
    level: 'scale',
    label: 'What stays Node.js-only, and what comes after 1.0',
    summary:
      "What cannot run on an edge runtime by its nature stays, and is marked Node.js-only in its package (a keyword and its README), never cut: server-express, server-fastify, server-node and the Node.js parts of the cloud adapters; the axios, got, superagent and undici clients; pooled TCP and native drivers (ioredis, redis, memcached, mongodb, couchbase, mssql, oracle, `node:sqlite`, duckdb, cassandra, bigtable, spanner, the gRPC-based drivers, Kafka on librdkafka, bullmq, pg-boss); email-smtp; all of the legacy systems; the MQTT broker (aedes); grpc-js and connect-node; llm-ollama; pino; the `--import` loader of app-otel; the graceful drain and shutdown; the CLIs, the editor support and the test tooling.\n\n**Planned edge sides.** After 1.0, without a change of the API: a multipart parser and a reply compressor with edge sides, a fetch provider of the HTTP server (`@leyyo/server-fetch`), a rate-limit store and a geo lookup for the caller, timers and crypto behind small tools, lazy connects and edge defaults for the data sources, a console log writer, an OpenTelemetry exporter over fetch, a MIME writer for e-mail, WebSocket hosts on Durable Objects, and edge-native drivers (Upstash Redis REST, Cloudflare KV, Deno KV, Neon serverless, PlanetScale, D1, libsql/Turso, TiDB serverless, Firestore REST, OpenSearch over fetch, Typesense, the web client of ClickHouse, Snowflake SQL REST, an R2 binding, Drizzle and Prisma edge adapters).\n\n**Already in the core.** Built in the core since: work after the answer (`asl.defer`, `backgroundWork`, the isolate host and `RunOptions.waitUntil`; /work-after-the-answer/) and the scheduled entry point (`scheduledRounds`, with the built-in round of the background work; /scheduled-entry-point/); the round of the entity loops is built too (`leyyo.entity.loops`: the outbox relay and the trash purge at a tick; the entity page), and left are the rounds of the scheduler and the delayed jobs.\n\n**The connection scope.** The connection scope exists as an option of the data sources and the messaging areas (`connectionScope`, `process` or `request`: the document stores, the caches, the SQL connections, the buckets, the search engines, the vector stores, the graph databases, the brokers, the queues, pub/sub and MQTT), and every driver takes `process` only today. Their refusals: `request` on a driver that does not run it is `leyyo.<area>.unsupported-scope`; a connection of the `request` scope that would open at start (`eager`, the driver’s or the area’s `_EAGER` key) is `leyyo.<area>.eager-request`; and a reader that pulls from such a connection (a listener, a worker or a subscriber not pushed; every MQTT subscriber, since MQTT has no push) is `leyyo.<area>.request-inbound`, also for the direct calls (a pulling `broker.subscribe`, `queue.process`, `pubsub.subscribe` and `pubsub.iterate`, and every `mqtt.subscribe`; push is allowed).\n\n**Start, buckets and record stores.** A driver that opens at start by default (the memory drivers) never opens at start under `request` either. A bucket with `shouldCreate: true` under `request` is `leyyo.bucket.create-request`, at attach or at start: create the bucket in a deploy or migration step instead. The record stores refuse `request` too: a store whose connection asks for it stops the start with `leyyo.record.store.unsupported-scope`, since every adapter runs `process` only.\n\n**Push, open work and targets.** Push delivery is built for brokers (`listeners.useMode('push')`, `listeners.deliver`; the brokers page) queues (`workers.deliver`; the queues page) and pub/sub (`pubsub.deliver`, a subscription or `subscribers.mount` with `mode: \'pull\' | \'push\'`; the pub/sub page), with `WireMessage`, `WireReceived`, `ConsumeResult` and `JobOutcome` as stable public contracts and a retry mode where the platform retries (`single-try`). Before 1.0, still open: `Uint8Array` in public types and the stream helpers of the HTTP server (`pipeStream`, `guardStall`) moved to a Node.js sub-export, the Node.js mid-class of the HTTP server (`NodeHttpServerProvider`) and graphql-ws’s `extra.request`, and drivers that run per request. The targets are Cloudflare Workers (with `nodejs_compat`), Deno and Bun, which share most of `node:*`, `AsyncLocalStorage` among them; Vercel Edge comes last, as it has neither `Buffer` nor `node:crypto`.",
    examples: [],
    nest: 'Nest has no edge story of its own; its adapters are Express and Fastify.',
  },
];
