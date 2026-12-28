/**
 * The providers and connections page (`/providers/`), in four parts: attaching a provider
 * and reaching its library, and the transport policy (no connection leaves the machine without
 * verified TLS; its exceptions; a driver's own report); required and optional connections (the Redis driver of
 * leyyo/cache-mono against an address where nothing listens), the waits and network errors every
 * driver shares, and what is refused at once; an area and a connection of your own. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate providers` (`commands/examples.cjs`); its outputs go into
 * `providers.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`. Each example starts from a moment of a
 * Velo developer told in its intro and shows the code where it lives in the app, with its file
 * name; the harness that stands for the application's start is hidden (`// hide`).
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const PROVIDERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'providers',
    principles: ['solid-d'],
    level: 'build',
    label: 'Attaching a provider',
    summary:
      "A provider is set up in `main.ts` with a chain that ends in `attach()`: `XProvider.create()`, the setup methods of its technology (each once), then `.attach()`. An area holds one provider unless it says it holds several, told apart by name (`XProvider.named('admin')`); a second one of a one-provider area fails at once, naming the one already there (`leyyo.core.provider.already-defined`). An area without a provider uses what the core does on its own: log lines go to the console. A setup left without `.attach()` is attached when the application starts, so a forgotten line still runs, and `provider.report()` (printed at the start as the line `providers`) says what is attached. Why `main.ts` and nowhere else: the application alone decides which technologies run and with which options, so a package can never bring a second log writer or open a connection of its own, and a reader finds every choice of the service in one file.",
    examples: [
      {
        id: 'providers-areas',
        title: 'Log lines as JSON on stdout, for the log collector',
        intro:
          'In the pods the log collector reads stdout and wants one JSON line per entry; on a laptop the console default was fine. One line of `main.ts` picks the writer, and the report the start prints says which one runs (before it, nothing is attached and the console default writes).',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { provider } from '@leyyo/core';
import { StdoutWriterProvider } from '@leyyo/log-stdout';

out('provider.report()', provider.report()); // nothing attached yet: the console default writes

StdoutWriterProvider.create().attach();

out('provider.report()', provider.report()); // what the start prints as the line "providers"`,
      },
    ],
    nest: 'A logger is passed to `NestFactory.create(AppModule, { logger })`; an HTTP adapter to its first argument. Nothing else has an area, and nothing tells which ones are in use.',
  },
  {
    id: 'native',
    level: 'build',
    label: 'Picking the technology, and reaching it',
    summary:
      'Each area has a package per technology: the HTTP server on Fastify, Express, plain Node.js or a serverless platform; the HTTP client on fetch, undici, axios, got, ky or superagent (the table above lists them all). They behave the same to the application, so changing one is one line of `main.ts`. They behave the same because every transport runs its handlers through the same pipeline (`compileHandler`): the middleware, the call scope, the tracing and the error model do not depend on the library, and the routes are matched the same way on every server provider. What a technology can do beyond leyyo is on `native`, the library’s own object, typed: the Fastify instance (to register a Fastify plugin), an agent of undici. `provider.get(AreaClass)` gives the provider back, typed by the area, wherever it is needed.',
    examples: [
      {
        id: 'providers-native',
        title: 'Moving the HTTP server to Fastify for one plugin',
        intro:
          'The team wanted a Fastify plugin for request compression. Moving from Express was one line of `main.ts`; the controllers did not change, and the plugin is registered on Fastify itself, reached through `native`. Nothing listens here: the server starts with the application.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { provider } from '@leyyo/core';
import { HttpServerProvider } from '@leyyo/server';
import { FastifyProvider } from '@leyyo/server-fastify';

// main.ts: one line picks the technology
FastifyProvider.create().http({ port: 7100 }).attach();

// src/http/compression.ts: the provider of the area, typed by the area
const server = provider.get(HttpServerProvider);
out('server.tech', server.tech);
// server.native is the Fastify instance: server.native.register(compressionPlugin)

out('provider.report()', provider.report());`,
      },
    ],
    nest: '`NestFactory.create(AppModule, new FastifyAdapter())`; `app.getHttpAdapter().getInstance()` gives Fastify. The HTTP client, the logger and the rest have no adapter of this kind.',
  },
  {
    id: 'transport',
    principles: ['secure-by-default', 'fail-fast'],
    level: 'build',
    label: 'No connection leaves the machine without verified TLS',
    summary:
      "A connection that leaves the machine goes over TLS with the server's certificate verified, in every environment: development, test, staging and production alike. One that would go in plain text (`http://`, `redis://`, a database without `ssl`), with TLS only when the server offers it (SMTP without required STARTTLS), or with TLS that takes any certificate (`rejectUnauthorized: false`) is refused before it opens, with the developer error `leyyo.core.transport.refused`: at the line that makes an HTTP or gRPC client, at `.attach()` of a connection given its options in code, at the start for one that reads its config. Loopback is exempt by itself: `localhost`, `127.0.0.0/8`, `::1` and a Unix socket never leave the machine, so a laptop and the containers it publishes on its own ports need no setting; a name that only looks local (`localhost.example`) is not loopback. The error names the kind and the name of the connection and its host and port (never a user, a password, a path or a query), says in its `hint` what could be read on the way and in its `fix` where to turn TLS on. The fix is almost always the address: `https://`, `rediss://`, `couchbases://`, `ssl: true`, and a private CA given to the driver's `ca` option. Why in every environment and not only in production: a default that differs per environment is found on the day of the first production deploy, and the staging that ran in plain text proved nothing about it. Why refused and not warned: a password, a token or a rider's data sent once in plain text can not be taken back. The HTTP clients (`HttpClient`, `@Remote` and everything that rides them: the e-mail, SMS, payment and LLM providers), the gRPC clients, the OTLP exporter of the traces, and the drivers of the SQL, document, cache, search, vector, graph, wide-column, time series and columnar stores and of object storage follow it; the next section has the ways out for a path that something else protects.\n\n**Which connections report today.** The HTTP client and everything that rides it (the email, SMS, payment, LLM and bucket providers over HTTP), the JWKS, gRPC, the OTLP exporter, and the Azure and GCP credentials; the caches (Redis, ioredis, Memcached); SQL (PostgreSQL, MySQL, SQL Server, Oracle) and Spanner; the document stores (MongoDB, Couchbase, Cosmos DB, DynamoDB, Firestore); the columnar stores (BigQuery, ClickHouse, Redshift); the graph stores (Neo4j, Dgraph, Gremlin); search (Elasticsearch, OpenSearch, Meilisearch, Typesense, Manticore, Azure); the vector stores (Chroma, LanceDB, Milvus, Qdrant, Weaviate); time series (InfluxDB, QuestDB); the wide-column stores (Azure Tables, Bigtable, Cassandra); and SMTP. A queue or a pub/sub on PostgreSQL or Redis (pg-boss, BullMQ, `@leyyo/pubsub-postgres`, `@leyyo/pubsub-redis`) reports through the driver it rides. Since 2026-12-03 also the brokers (Kafka, NATS, RabbitMQ, AWS, Azure Service Bus, Google Pub/Sub), MQTT (MQTT.js, AWS IoT), the NATS pub/sub, the delivery address of QStash, the legacy drivers (SSH, SFTP, FTP, LDAP, IMAP, SOAP) and the scanners (ClamAV, Azure, AWS), each with an `insecure` option and its own key (`BROKER_KAFKA_INSECURE_REASON`, `LEGACY_SFTP_INSECURE_REASON`, `SCANNER_CLAMAV_INSECURE_REASON`).\n\n**What changed for them.** Off loopback, Kafka turns TLS on by default (before, plain text unless `ssl` was set, with the SASL credentials in it); NATS, RabbitMQ and MQTT need TLS with the server’s certificate verified (`amqp://`, `mqtt://` and `ws://` addresses went as they were); an `endpoint` of an AWS driver and the `deliveryUrl` of QStash must be `https://`. FTP needs FTPS (its `security` was `none` by default), LDAP `ldaps://` or StartTLS, a SOAP connection `https://` for its WSDL and its service. An unchecked SSH or SFTP host key (`isHostKeyUnchecked`) opens only to a loopback server, to the trusted network or with `insecure: { reason }`; `IS_LOCAL` and `DEPLOY_ENV=development` no longer allow it for a remote server, and the error `leyyo.legacy.ssh.host-key-unchecked` is gone. clamd speaks plain TCP, so a clamd off loopback always needs an exception or the trusted network; as a sidecar in the same pod it needs nothing. An emulator on a host that is not loopback (a compose service name) needs the same. Azure Service Bus and a Google client without an emulator already went over TLS; nothing changes for them.",
    examples: [
      {
        id: 'providers-transport-refused',
        title: 'The stock service address that worked on a laptop',
        intro:
          'On a laptop the stock service was `http://localhost:8040` and nothing complained. The first deploy gave the client the address of the cluster, still `http://`, and the pod stopped at the line that makes the client: the token of every call would have crossed the network in plain text. The stock service has a certificate, so the fix was one letter.',
        kind: 'run',
        logs: false,
        code: `// src/stock/stock.client.ts
import type { DeveloperError } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';

const tokenProvider = () => 'eyJ-token'; // hide
try {
  new HttpClient({ baseUrl: 'http://stock.velo.internal:8040', tokenProvider });
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
  out('(e as DeveloperError).message', (e as DeveloperError).message);
  out("(e as DeveloperError).params['fix']", (e as DeveloperError).params['fix']);
}

const stock = new HttpClient({ baseUrl: 'https://stock.velo.internal', tokenProvider }); // goes anywhere
const local = new HttpClient({ baseUrl: 'http://localhost:8040', tokenProvider }); // never leaves the machine`,
      },
    ],
    nest: 'Nothing built in: an `HttpService`, a TypeORM connection or a Redis client goes in plain text wherever its URL says so; TLS is an option of each library, set or forgotten per client.',
  },
  {
    id: 'connections',
    principles: ['12f-4'],
    level: 'scale',
    label: 'Required and optional connections',
    summary:
      "Every connection of a data source is required: one that cannot open at the start stops the start, so a service never runs without its database. One the service can live without says so where it is defined, `.optional()`: the start goes on, it is logged as down once, tried again in the background, and its operations fail at once with the driver’s unavailable error (503, `CacheUnavailableError` for a cache) instead of each waiting for a network timeout. `connections.find(area, name)` gives its state (`isRequired`, `isUp`). A required one that cannot open fails the start with the `LifecycleHookError` of the host that opens it. A required one that opens on its first use rethrows the error of its open; once it is marked down (its health check fails) while it never opened, it is tried again in the background, so a readiness that keeps the pod out of the Service recovers without a call. `/infra/ready` of `@leyyo/app-infra` lists them with `required` and the classes that use them. Required is the default, caches too, so a service never runs half-connected by accident; optional is a decision written where the connection is defined. A connection that only sends (a broker that publishes but listens to nothing) may open on its first use instead of at the start: until then readiness answers `UP` with `connection: 'idle'`, its config is still checked at the start, and a required one that cannot open fails that first call. A connection that listens (a consumer, a worker, a subscriber) and comes back after it was down mounts its listeners again in the background; until that worked its health check answers `DOWN` with `connection: 'restoring'` (`isRestoring` of `connections.find`), so a pod whose consumers are not back never looks healthy.",
    examples: [
      {
        id: 'providers-connections',
        title: 'The session cache is down, and riders can still rent',
        intro:
          'When the Redis of the sessions went down, every request waited for a network timeout and the app crawled. The sessions can be rebuilt, so the cache is optional: the service starts without it, and a read fails at once with a 503. Nothing listens on port 1 here, so the driver is refused at once.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { connections, Container, Lifecycle, Registry } from '@leyyo/core';
import { cache, CacheHost, type CacheUnavailableError } from '@leyyo/cache';
import { CacheRedis } from '@leyyo/cache-redis';

CacheRedis.create('sessions').configure({ url: 'redis://127.0.0.1:1', prefix: 'velo' }).optional().attach();

const app = new Lifecycle({ container: new Container({ classes: [CacheHost] }), registry: new Registry() }); // hide
await app.start(); // starts, without the cache

const sessions = connections.find('cache', 'sessions');
out('sessions', { isRequired: sessions?.isRequired, isUp: sessions?.isUp });

// src/sessions/session.service.ts
try {
  await cache.get('sessions').get('session:42');
} catch (e) {
  out('(e as CacheUnavailableError).name', (e as CacheUnavailableError).name); // at once, no timeout
}
await app.stop(); // hide`,
      },
      {
        id: 'providers-connections-required',
        title: 'The price cache is required, so the pod does not start',
        intro:
          'Prices without their cache would hit the database on every quote. The price cache has no `.optional()` and opens at the start (`eager: true`; a cache opens on its first command otherwise), so a pod without it does not start.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { type BaseError, Container, Lifecycle, Registry } from '@leyyo/core';
import { CacheHost } from '@leyyo/cache';
import { CacheRedis } from '@leyyo/cache-redis';

CacheRedis.create('prices').configure({ url: 'redis://127.0.0.1:1', prefix: 'velo', eager: true }).attach(); // required, the default

const app = new Lifecycle({ container: new Container({ classes: [CacheHost] }), registry: new Registry() }); // hide
try {
  await app.start();
} catch (e) {
  out('(e as BaseError).name', (e as BaseError).name);
}`,
      },
    ],
    nest: 'A connection is opened in a module’s factory provider: if it fails the application does not start; staying up without it, and failing fast meanwhile, is code of your own in each client.',
  },
  {
    id: 'network',
    level: 'scale',
    label: 'Waits and network errors, the same in every driver',
    summary:
      'What a driver tries again in the background waits 1 s, doubling up to 30 s (each try may take `CONNECTIONS_PROBE_TIMEOUT_MS`, 10 s by default; one that takes longer is given up and tried again later, so a driver without a timeout of its own never stops the tries), each wait a random value between half of its step and the step, so the pods that lost a broker at the same moment do not all hit it again together when it comes back. "The server can not be reached" is one table of Node.js codes (`ECONNREFUSED`, `ETIMEDOUT`, the socket codes of undici, ...), followed through `cause` and `errors`: every driver turns such an error into its unavailable error (503), never into a developer error or a 500. `networkErrors.codeOf(error)` names the code it found, `networkErrors.isNetwork(error)` answers whether there is one.',
    examples: [
      {
        id: 'providers-network',
        title: 'The database is unreachable, not broken',
        intro:
          'During a failover of the database, riders saw a 500 and the on-call developer was paged for a bug. The driver had wrapped the socket error in its own, inside an `AggregateError`; the core finds the code underneath and the answer is a 503 instead.',
        kind: 'run',
        logs: false,
        code: `// src/db/database.errors.ts
import { networkErrors, ServiceUnavailableError } from '@leyyo/core';

// what the database driver threw
const refused = Object.assign(new Error('connect ECONNREFUSED 10.0.4.7:5432'), { code: 'ECONNREFUSED' });
const fromDriver = new Error('Connection terminated', { cause: new AggregateError([refused], 'all hosts failed') });

out('networkErrors.codeOf(fromDriver)', networkErrors.codeOf(fromDriver)); // found two levels down

if (networkErrors.isNetwork(fromDriver)) {
  const error = ServiceUnavailableError.from(fromDriver, 'The database can not be reached');
  out("error.params['$status']", error.params['$status']);
}`,
      },
    ],
    nest: 'Each client library has its own retry and its own error codes; telling "unreachable" apart from "refused" is code of your own per library.',
  },
  {
    id: 'transport-exceptions',
    principles: ['secure-by-default', 'defense-in-depth'],
    level: 'scale',
    label: 'When something else protects the path',
    summary:
      'Two cases need no TLS of their own: a network where something else encrypts (a service mesh doing mTLS between the pods) and a legacy server on a closed network that speaks none. Each is stated, with its reason, never switched off as a whole. **One connection** takes `insecure: { reason }` in its options (`HttpClient`, `@Remote`, a `GrpcClient`, `.configure({ ..., insecure })` of a driver) or `<PREFIX>_INSECURE_REASON` in its config (`CACHE_REDIS_INSECURE_REASON`, `OTEL_INSECURE_REASON`); an unset reason is no exception. **A whole network** is trusted once for the deployment: `TRANSPORT_TRUSTED_HOSTS`, patterns separated by `;`, with `TRANSPORT_TRUSTED_REASON`. A pattern is an exact host or a leading `*.` matched on whole labels: `*.svc` matches `stock.rental.svc`, never `evilsvc.com` or `svc` itself; no other wildcard, no regular expression and no IP range, so a pattern never matches more than its domain, and one of another form refuses the config at the load. It is empty by default, and a connection\'s own `insecure` wins over it; a connection whose `insecure.reason` is blank on a trusted host takes `TRANSPORT_TRUSTED_REASON` instead (the setups with a reason page, /setup-reasons/). **The reason** is required in `staging` and `production`; a blank one passes only in `development` and `test`, and is refused elsewhere with `leyyo.core.transport.no-reason`. The environment is `DEPLOY_ENV`, else `NODE_ENV`, and a pod that states neither is `production`, so forgetting the variable never loosens anything. **Nothing passes unseen**: every exception is warned about once in every environment (`leyyo.core.transport.exception`; `leyyo.core.transport.trusted` once per pattern), kept in `transportPolicy.exceptions()` and listed by the health check `transport-exceptions`, which is not critical and answers `UP` with the kind, the name, the host and port, the protection, whether it carries credentials, the reason and the environment of each. **Two kinds of address take less**: the key set of the JWT verification (`SECURITY_JWT_JWKS_URL`) takes no exception at all, since a key set swapped on the way lets anyone sign tokens (`leyyo.security.jwt.insecure-jwks-url`; only an identity provider on loopback may be `http://`), and the token addresses of a cloud credentials file (`@leyyo/cloud-gcp`) take no `insecure` of their own, only the trusted network. Why a reason and not a flag: the list is read months later by someone who did not write it, and "mTLS by the mesh" can be checked while `insecure: true` can not.',
    examples: [
      {
        id: 'providers-transport-reason',
        title: 'The tariff server in the depot speaks no TLS',
        intro:
          'The tariff server is a ten-year-old box in the depot, reached over a closed line, and it will never get a certificate. Its client says so, with the reason, and from then on the health output lists it for whoever audits the service.',
        kind: 'run',
        logs: false,
        code: `// src/tariffs/tariff.client.ts
import { transportPolicy } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';

transportPolicy.$testReset(); // hide
const tariffs = new HttpClient({
  baseUrl: 'http://tariffs.depot.velo.internal:8080',
  insecure: { reason: 'closed line to the depot; the server speaks no TLS' },
});

// what the health check transport-exceptions lists
out('transportPolicy.exceptions()', transportPolicy.exceptions());`,
      },
      {
        id: 'providers-transport-no-reason',
        title: 'A blank reason, and a pod that never said where it runs',
        intro:
          'A colleague silenced the error on his laptop with an empty reason, where `NODE_ENV=development` let it pass. The pod of the new region had neither `DEPLOY_ENV` nor `NODE_ENV`, so it counted as production, and production wants to know why.',
        kind: 'run',
        logs: false,
        code: `// src/tariffs/tariff.client.ts
import type { DeveloperError } from '@leyyo/core';
import { config } from '@leyyo/core'; // hide
import { HttpClient } from '@leyyo/http';

delete process.env['DEPLOY_ENV']; // hide
await config.load({ sources: [] }); // hide
try {
  new HttpClient({ baseUrl: 'http://tariffs.depot.velo.internal:8080', insecure: { reason: '' } });
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
  out('(e as DeveloperError).message', (e as DeveloperError).message);
}`,
      },
      {
        id: 'providers-transport-trusted',
        title: 'Forty clients behind a mesh, trusted once',
        intro:
          'Inside the cluster Istio does mTLS between the pods, so the services call each other with `http://` and the sidecar encrypts. Forty clients with forty `insecure` lines would be noise; the deployment says it once. A host outside the pattern is still refused, also one that only ends in the same letters.',
        kind: 'run',
        logs: false,
        code: `// deploy/rentals.deployment.yaml
//   env:
//     - { name: TRANSPORT_TRUSTED_HOSTS, value: '*.svc.cluster.local;*.svc' }
//     - { name: TRANSPORT_TRUSTED_REASON, value: 'service mesh mTLS (Istio)' }

// src/main.ts
import { config, type DeveloperError, transportPolicy } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';

// hide-start
transportPolicy.$testReset();
config.load({ env: { TRANSPORT_TRUSTED_HOSTS: '*.svc.cluster.local;*.svc', TRANSPORT_TRUSTED_REASON: 'service mesh mTLS (Istio)' } });
// hide-end
const stock = new HttpClient({ baseUrl: 'http://stock.rental.svc.cluster.local:8040', audience: 'internal' });
const pricing = new HttpClient({ baseUrl: 'http://pricing.rental.svc:8040', audience: 'internal' });

out('transportPolicy.exceptions()', transportPolicy.exceptions().map((e) => \`\${e.address} by \${e.trustedHost}: \${e.reason}\`));

try {
  new HttpClient({ baseUrl: 'http://stock.evilsvc:8040' }); // not a label of the pattern
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'Nothing to state: plain text inside the cluster is simply what the URLs say, and nobody has a list of the connections that rely on the mesh.',
  },
  {
    id: 'refused',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'What is refused at once',
    summary:
      'Providers and connections belong to the application: only its startup code attaches them, so it alone decides which ones exist and with which options. An attach from the code of another package, or from a constructor or factory the container runs (it would run again with every instance), is refused, and so are a name that is not kebab-case, a setup method called twice, a change after `.attach()`, a second provider of a one-provider area, and an area without the areas it needs (`ws` needs `http-server`). Each is a developer error with a hint and a fix, at the line that made it, never a surprise later in production; `provider.get` of a name nobody attached fails too. The table below lists them.',
    examples: [
      {
        id: 'providers-refused',
        title: 'The mail service that attached its own log writer',
        intro:
          'Someone wanted the mail logs apart and attached a writer in the constructor of the mail service. The container would run that line again with every instance, so it is refused, and the error says where the line belongs.',
        kind: 'run',
        logs: false,
        code: `// src/mail/mail.service.ts
import { Container, type DeveloperError, Injectable } from '@leyyo/core';
import { StdoutWriterProvider } from '@leyyo/log-stdout';

@Injectable()
class MailService {
  constructor() {
    StdoutWriterProvider.create('mail-log').attach();
  }
}

try {
  new Container({ classes: [MailService] }).get(MailService); // the first use of the mail service
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
  out("(e as DeveloperError).params['fix']", (e as DeveloperError).params['fix']);
}`,
      },
    ],
    nest: 'A module can create any client anywhere; nothing stops a library from opening its own connection, and two loggers or two adapters are found when they disagree.',
  },
  {
    id: 'own-area',
    principles: ['solid-o'],
    level: 'extend',
    label: 'An area of your own',
    summary:
      'A package that wants several technologies behind one API defines an area: an abstract class that extends `Provider` and says what every provider of it can do, and `provider.defineArea` with its options (`provider` is the one `ProviderPool` of the process; `BUILTIN_PROVIDER_AREAS` names the areas of leyyo: `log-writer`, `log-schema`, `http-server`, `http-client`, `ws`, `api-doc`, `grpc-server`, `grpc-client`, and an area of your own takes another kebab-case name): `multiple` for an area that holds several providers by name, `requires` for the areas it builds on, `onAttach` to put a provider to work. A provider of the area extends that class, passes its technology to `super`, and has a static `create(name?)` that returns a setup; the setup’s own methods store their options with `set` (each callable once, never after `.attach()`). Its constructor stays protected, so a provider is only ever made by its setup and checked by the pool. The area is an abstract class rather than an interface because it must exist when the code runs: `provider.get(SmsProvider)` looks the area up by it. An area whose host must take in a provider attached after the start keeps a watch of `createAttachWatch` and tells it from `onAttach` (`watch.added(provider)`); the host listens to it from its bootstrap to its shutdown (on the data sources page).',
    examples: [
      {
        id: 'providers-own-area',
        title: 'Text messages behind one API, whatever the vendor',
        intro:
          'Velo changed SMS vendors twice in a year, and each time every service changed its calls. An SMS area says once what every vendor can do; a provider per vendor, attached in `main.ts`, and two of them by name (receipts and marketing). This provider keeps the messages on `native`, where a real one would hold the vendor’s client.',
        kind: 'run',
        logs: false,
        code: `// an SMS package: src/sms.area.ts
import { provider, Provider, ProviderSetup, type ProviderFactory } from '@leyyo/core';

// The area: what every SMS provider can do.
abstract class SmsProvider<N = unknown> extends Provider<N> {
  readonly area = 'sms';
  abstract send(to: string, text: string): Promise<string>;
}
const attached: string[] = [];
provider.defineArea<SmsProvider>({ area: 'sms', base: SmsProvider, multiple: true, onAttach: (p) => attached.push(p.label) });

// A provider of the area, with a setup method of its own.
interface ConsoleSmsOptions {
  readonly sender?: string;
}
type Options = { readonly sms?: ConsoleSmsOptions };
class ConsoleSmsSetup extends ProviderSetup<ConsoleSms, Options> {
  sms(options: ConsoleSmsOptions): this {
    return this.set('sms', options);
  }
}
class ConsoleSms extends SmsProvider<string[]> {
  readonly native: string[] = [];
  private readonly _sender: string;
  static create(name?: string): ConsoleSmsSetup {
    const factory: ProviderFactory<ConsoleSms, Options> = (o, n) => new ConsoleSms(n, o.sms?.sender ?? 'VELO');
    return new ConsoleSmsSetup(name, factory);
  }
  protected constructor(name: string | undefined, sender: string) {
    super('console-sms', name);
    this._sender = sender;
  }
  async send(to: string, text: string): Promise<string> {
    this.native.push(\`\${this._sender} -> \${to}: \${text}\`);
    return \`m-\${this.native.length}\`;
  }
}

// src/main.ts of the application
ConsoleSms.create().sms({ sender: 'VELO' }).attach();
ConsoleSms.named('marketing').sms({ sender: 'VELO-NEWS' }).attach();

out('attached', attached);
out("provider.report()['sms']", provider.report()['sms']);

// src/rentals/rental.notifier.ts
const receipt = await provider.get(SmsProvider).send('+90 555 010 2030', 'Your bike b-17 is ready');
out('receipt', receipt);

// src/marketing/spring.campaign.ts
const news = provider.get(SmsProvider, 'marketing');
await news.send('+90 555 010 2030', 'Spring rentals: 20% off');
out('(news as ConsoleSms).native', (news as ConsoleSms).native);`,
      },
    ],
    nest: 'A custom provider with a token per technology (`{ provide: SMS, useClass: ... }`) and `useFactory` to pick one; checking that only one is registered, or naming several, is code of your own.',
  },
  {
    id: 'own-connection',
    level: 'extend',
    label: 'A connection of your own',
    summary:
      'A driver of a data source does not handle "required or optional" itself: its host opens each connection through `connections.open({ area, name, open, probe?, unavailable })`, or registers it with `connections.register(...)` and lets `connections.start(...)` decide: it opens at the start only when it is eager, inbound (it listens) or used inbound, else on its first use through `ensureOpen()` (one shared open). `assertInbound()` refuses to listen on a connection that only sends (`leyyo.core.connections.inbound-on-outbound`), and `idleDetails()` of the health check says what readiness shows while it is idle. A required one that fails to open stops the start; an optional one (`connections.markOptional`, what `.optional()` of a setup calls) is logged as down once and tried again in the background on the shared waits, through `probe` or else `open`. Before each operation the driver calls `assertUp()`, which fails at once with the driver’s unavailable error while the connection is down; after it, `report(error?)` tells the result, so an unavailable error marks it down and a success marks it up. `use(className)` names its users for the readiness report (`users`), and `connections.stop(area)` ends the tries at shutdown. The first try again comes after half a second to a second. A host that mounts something on the connection (listeners, workers, subscribers) gives `restore` in the spec: the core runs it in the background each time the connection comes back, after it is marked up, and a failure is logged once (`connection restore failed`) and run again on the same backoff until it succeeds (`connection restored`), the area stops, or the connection goes down again (an unavailable error from it marks it down). Meanwhile `isRestoring` is `true` and the connection’s health check answers `DOWN` with `connection: \'restoring\'`: back is not the same as working, and a pod that takes no messages must not look healthy. A host’s restore resolves only when everything waiting is mounted and keeps what failed for the next run; a developer error is logged and dropped, not tried again. A layer built on the connection that could not do its work while it was down (the item of a SQL layer, the migrations of a search engine) adds its own listener with `connection.onRestore(listener)`: it runs like `restore`, `isRestoring` stays `true` until every listener succeeded, and the call returns the function that removes it (`connections.stop(area)` removes them all). A listener added while the connection is up waits for its next return, so a layer whose open just failed reads `isUp` after adding it.',
    examples: [
      {
        id: 'providers-own-connection',
        title: 'An SMS gateway that is down at start and back a second later',
        intro:
          'The SMS gateway restarts every night at the same minute as our deploys. The driver opens it through `connections`, so the service starts anyway, sends fail at once while it is down, and the background tries find it back. The delivery receipts come over the same gateway, and one night the pod looked healthy while nobody listened to them; now the driver gives `restore`, and the receipts listen again as soon as the gateway is back.',
        kind: 'run',
        logs: false,
        code: `// an SMS gateway driver: src/gateway.host.ts
import { type BaseError, connections, ServiceUnavailableError } from '@leyyo/core';

let isServerUp = false; // hide
const receipts = { isListening: false, listen: async () => { receipts.isListening = true; } }; // hide
connections.markOptional('sms-gateway', 'main'); // what .optional() of its setup does

const gateway = await connections.open({
  area: 'sms-gateway',
  name: 'main',
  open: async () => {
    if (!isServerUp) throw Object.assign(new Error('connect ECONNREFUSED 10.0.4.9:443'), { code: 'ECONNREFUSED' });
  },
  restore: () => receipts.listen(), // the delivery receipts, listened to again on every return
  unavailable: () => new ServiceUnavailableError('The SMS gateway can not be reached'),
});
gateway.use('SmsService');
out('gateway', { isRequired: gateway.isRequired, isUp: gateway.isUp, users: gateway.users });

try {
  gateway.assertUp(); // what the driver calls before each send
} catch (e) {
  out('(e as BaseError).name', (e as BaseError).name);
}

isServerUp = true; // hide
await new Promise((resolve) => setTimeout(resolve, 1_100)); // the gateway is back
out('gateway', { isUp: gateway.isUp, isRestoring: gateway.isRestoring });
out('receipts.isListening', receipts.isListening);

connections.stop('sms-gateway'); // at shutdown`,
      },
    ],
    nest: 'A client that may be down is wrapped by hand: a health indicator for Terminus, a retry of your own, and every call checks a flag of your own.',
  },
  {
    id: 'own-transport',
    principles: ['secure-by-default'],
    level: 'extend',
    label: 'A driver of your own reports its connection',
    summary:
      "The policy is one decision of the core, `transportPolicy`: a driver reports what it is about to open and the core decides, so no driver reads the environment for TLS and none has a default that differs per environment. `transportPolicy.check({ kind, name, address, tls, hasCredentials, insecure, setting })` is called before the connection opens, when its options are known (at `.attach()` for options given in code, when the config is read at the start otherwise) and after the driver's defaults and `.native(...)`, so what is reported is what will be opened. `tls` is one of `TransportTlsItems`: `verified` goes anywhere; `none`, `opportunistic` (an upgrade the server only offers, which anyone on the way can strip) and `unverified` (TLS that takes any certificate, an impostor's too) count as plain text. It answers `secure`, `loopback` or `exception`, or throws the developer error, which the driver lets out. `address` is a URL, `host[:port]`, `[v6]:port` or a socket path; `isLoopback(address)` and `hostOf(address)` read them the same way. `hasCredentials` adds the credentials to the hint, `setting` names where the developer fixes it (`SMS_GATEWAY_* or .configure({ ... })`), and `insecure` is the exception of the connection: in a config class it is a field of `TransportInsecureConfig`, which reads `<PREFIX>_INSECURE_REASON`. A report that is not one (an unknown `tls`, a `kind` that is not kebab-case, a blank address) is `leyyo.core.transport.invalid`, so a driver's mistake never passes as verified.",
    examples: [
      {
        id: 'providers-own-transport',
        title: 'The SMS gateway driver asks before it connects',
        intro:
          'Our SMS gateway driver sends an API key with every message. Before it opens the socket it reports the connection, so a gateway address without TLS is refused like any other, and the gateway of the test container on the laptop still works.',
        kind: 'run',
        logs: false,
        code: `// an SMS gateway driver: src/gateway.host.ts
import { type DeveloperError, transportPolicy, type TransportInsecure, type TransportVerdict } from '@leyyo/core';

interface GatewayOptions {
  host: string;
  port: number;
  apiKey: string;
  tls?: boolean;
  insecure?: TransportInsecure;
}

function open(name: string, options: GatewayOptions): TransportVerdict {
  const verdict = transportPolicy.check({
    kind: 'sms-gateway',
    name,
    address: \`\${options.host}:\${options.port}\`,
    tls: options.tls === true ? 'verified' : 'none',
    hasCredentials: true, // the API key
    insecure: options.insecure,
    setting: 'SMS_GATEWAY_* or .configure({ ... })',
  });
  // ... open the socket
  return verdict;
}

out('on the laptop', open('main', { host: '127.0.0.1', port: 2775, apiKey: 'k-1' }));
out('with TLS', open('main', { host: 'gateway.sms.example', port: 3550, apiKey: 'k-1', tls: true }));

try {
  open('main', { host: 'gateway.sms.example', port: 2775, apiKey: 'k-1' });
} catch (e) {
  out('(e as DeveloperError).message', (e as DeveloperError).message);
  out("(e as DeveloperError).params['hint']", (e as DeveloperError).params['hint']);
}`,
      },
    ],
    nest: 'A library opens what its options say; a rule for every client of the application is a review checklist, not code.',
  },
  {
    id: 'own-pool',
    level: 'extend',
    label: 'A pool of your own: the same rules as the core’s',
    summary:
      "A package with named connections of its own (the brokers, the SQL connections, the caches and document stores do it this way) keeps the rules of the providers with two shared checks, so its errors carry the same keys as everyone’s. In each setup method `setupChecks.once(current, method, { area, name, className })` refuses a second call of the method (`leyyo.core.setup.repeated-option`), and `setupChecks.open(isAttached, setup, method?)` any change after `.attach()` (`leyyo.core.setup.attached`); the fix names the class and, when the method is given, the call to make on another setup (`SmsGateway.named('other-name').sender(...)`). In `attach()`, `attachGuard.check({ kind, name, owner })` refuses an attach made while the container creates an instance (`leyyo.core.pool.attach-in-construction`) or from the code of another package (`leyyo.core.pool.attach-from-package`): it finds the caller in the stack by the folders the packages gave `packageGuard`, skips the core, the pool’s own package (`owner`) and `@leyyo/test`, which attaches for a test application, and with `skipCreator` the driver whose `create` made the setup.",
    examples: [
      {
        id: 'providers-own-pool',
        title: 'An SMS gateway pool with the rules every pool has',
        intro:
          'A pool of named gateways should refuse what the core’s pools refuse, with the same keys, so a developer who knows one knows them all. Called from the application’s own code the attach passes; a change after it, and a second `sender`, do not.',
        kind: 'run',
        logs: false,
        code: `// an SMS gateway package: src/sms-gateway.setup.ts
import { attachGuard, type DeveloperError, setupChecks } from '@leyyo/core';

class SmsGatewaySetup {
  private _sender: string | undefined;
  private _isAttached = false;
  constructor(readonly name: string) {}
  sender(value: string): this {
    const subject = { area: 'sms-gateway', name: this.name, className: 'SmsGateway' };
    setupChecks.open(this._isAttached, subject, 'sender');
    setupChecks.once(this._sender, 'sender', subject);
    this._sender = value;
    return this;
  }
  attach(): void {
    attachGuard.check({ kind: 'SMS gateway', name: this.name, owner: '@velo/sms-gateway' });
    this._isAttached = true;
  }
}

// src/main.ts of the application
const main = new SmsGatewaySetup('main');
main.sender('VELO').attach();

try {
  main.sender('VELO-NEWS'); // after the attach
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
}

try {
  new SmsGatewaySetup('news').sender('VELO').sender('VELO-NEWS'); // twice
} catch (e) {
  out('(e as DeveloperError).code', (e as DeveloperError).code);
  out("(e as DeveloperError).params['fix']", (e as DeveloperError).params['fix']);
}`,
      },
    ],
    nest: 'Each library checks its own options its own way, or not at all; nothing tells a library apart from the application that registers it.',
  },
];

/** The developer errors of providers and setups, for the table under "What is refused at once". */
export const PROVIDER_ERRORS: readonly { code: string; when: string }[] = [
  {
    code: 'leyyo.core.pool.attach-in-construction',
    when: 'An attach inside a constructor, factory or fork the container runs.',
  },
  {
    code: 'leyyo.core.pool.attach-from-package',
    when: 'An attach from the code of a package instead of the application.',
  },
  {
    code: 'leyyo.core.provider.invalid-name',
    when: 'A technology or a name that is not kebab-case.',
  },
  { code: 'leyyo.core.provider.repeated-option', when: 'A setup method called a second time.' },
  {
    code: 'leyyo.core.provider.attached',
    when: 'A setup changed or attached after its `.attach()`.',
  },
  {
    code: 'leyyo.core.provider.unknown-area',
    when: 'A provider of an area no imported package defines.',
  },
  {
    code: 'leyyo.core.provider.wrong-class',
    when: 'A provider that does not extend the class of its area.',
  },
  {
    code: 'leyyo.core.provider.already-defined',
    when: 'A second provider of an area that holds one.',
  },
  {
    code: 'leyyo.core.provider.duplicate-name',
    when: 'Two providers with one name in an area that holds several.',
  },
  {
    code: 'leyyo.core.provider.required-missing',
    when: 'An area without an area it needs, at the start (`ws` without `http-server`).',
  },
  {
    code: 'leyyo.core.provider.missing',
    when: '`provider.get` of a provider nobody attached; `provider.find` returns `undefined` instead.',
  },
  {
    code: 'leyyo.core.setup.repeated-option',
    when: 'A setup method of a connection (a database, a broker) called twice.',
  },
  { code: 'leyyo.core.setup.attached', when: 'A connection setup changed after its `.attach()`.' },
];

/** Provider, connection and injectable, for the table of "What it is". */
export const PROVIDER_KINDS: readonly {
  kind: string;
  is: string;
  examples: string;
  made: string;
}[] = [
  {
    kind: 'Provider',
    is: 'What runs the application or does a local job for it, one technology per area.',
    examples: 'the HTTP server, the HTTP client, the log writer, the scheduler',
    made: '`XProvider.create().….attach()` in `main.ts`; `provider.get(AreaClass)`',
  },
  {
    kind: 'Connection',
    is: 'A remote system the service talks to, by name, required or optional.',
    examples: 'a database, a cache, a broker, object storage',
    made: "`CacheRedis.create('sessions').configure(…).optional().attach()`; `cache.get('sessions')`",
  },
  {
    kind: 'Injectable',
    is: 'A class of the application or a package, created by the container with what it needs.',
    examples: 'a service, a repository, a controller',
    made: '`@Injectable()`, created on first use; never attaches anything',
  },
];
