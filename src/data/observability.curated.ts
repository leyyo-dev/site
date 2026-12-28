/**
 * The health, metrics and traces page (`/health-metrics-traces/`), in four parts: the probes and the readiness
 * report of `@leyyo/app-infra`, a metric of your own on its Prometheus endpoint, the statuses and
 * the dependencies on `/infra/info`, and the spans of `@leyyo/app-otel` with its tracer and sampler
 * (in memory here, instead of the OTLP exporter). Each example's code is shown
 * as it is written here and run as it is by `npm run examples:generate observability`
 * (`commands/examples.cjs`); its outputs go into `observability.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const OBSERVABILITY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'health',
    level: 'build',
    label: 'Probes and the readiness report',
    summary:
      "`@leyyo/app-infra` gives every service the probes Kubernetes asks: `live` never checks a dependency (a database that is down must not restart every pod), `startup` is up once the application is ready, `ready` runs the checks. A package registers a check for each of its connections; a failing critical check makes the service `DOWN` (503, it gets no traffic), a non-critical one `DEGRADED`, still serving. Every check has a time limit, and the report names each check, its status and what uses it; a connection that opens on its first use is `UP` with `connection: 'idle'` until then, and one that came back but has not mounted its listeners again yet (a consumer, a worker) is `DOWN` with `connection: 'restoring'` until it has, since a pod that takes no messages must not look healthy. The report is for the holder of the metrics credentials (`INFRA_METRICS_TOKEN`); an anonymous call gets `{ status }` only, so a probe tells no one what the service runs on (`INFRA_PUBLIC_READY_DETAILS=true` opens it). A developer machine (`DEPLOY_ENV=development`, as in the examples here; `npm run dev` of `leyyo new` sets it) shows it to every call; a process that states no environment counts as production and keeps it closed.",
    examples: [
      {
        id: 'observability-health',
        title: 'Keep renting bikes while the mail provider is down',
        intro:
          'One morning the mail provider stopped answering, and Kubernetes took every rentals pod out of traffic, because the old readiness check treated mail like the database. Riders could not rent a bike for a receipt they would read later. Now mail is a check that is not critical: the service is `DEGRADED` and still ready. The example runs as a developer machine, which sees the whole report (production answers `{ status }` only); the probe calls come from a test kit (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rentals.checks.ts
import { healthChecks, ServiceUnavailableError } from '@leyyo/core';
import { HttpServerHost } from '@leyyo/server'; // hide
import { InfraController, InfraHost } from '@leyyo/app-infra'; // hide
import { testKit } from '@leyyo/test'; // hide

// without the database there is no rental: critical, as every check is by default
healthChecks.register({ name: 'sql-rentals', check: async () => ({ details: { pool: '4/10' } }) });

// receipts can wait: a mail outage must not stop the rentals
healthChecks.register({
  name: 'mail',
  critical: false,
  check: async () => {
    throw new ServiceUnavailableError('The mail service did not answer'); // what it did that morning
  },
});

// hide-start
const app = await testKit.app({
  classes: [InfraController, InfraHost, HttpServerHost],
  config: { DEPLOY_ENV: 'development' },
});
// hide-end
// what Kubernetes asks
const live = await app.inject({ method: 'GET', path: '/infra/live' });
out('live.body', live.body); // never checks a dependency

const ready = await app.inject({ method: 'GET', path: '/infra/ready' });
const report = ready.body as { status: string; components: Record<string, { status: string; critical: boolean }> };
out('ready.status', ready.status); // still gets traffic
out('report.status', report.status);
out('mail', report.components['mail']?.status);
await app.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/terminus` with a `HealthCheckService` and indicators you list in a controller of your own; liveness and readiness are endpoints you define.',
  },
  {
    id: 'metrics',
    level: 'build',
    label: 'Metrics',
    summary:
      'The Prometheus endpoint (`/infra/metrics`) has the requests the HTTP server answered, the operations of the drivers (`cache_requests_total`, ...) and the metrics of your own, made through `metricFactory` of the core, so a package measures without depending on a metrics library. Names follow `<area>_<name>_<unit>` and the service is a label, so one query covers every service. The endpoint needs a token (`INFRA_METRICS_TOKEN`) unless the process runs on a developer machine (`IS_LOCAL=true`, as in the example) or states `DEPLOY_ENV=development`; a process with neither `DEPLOY_ENV` nor `NODE_ENV` counts as production, and its start logs a warning. With `@leyyo/app-otel`, `OTEL_METRICS_EXPORTER=otlp` sends the same metrics to the Collector too: every `OTEL_METRIC_EXPORT_INTERVAL` the registry is read and exported as sums, gauges and histograms, so no metric is defined twice and both sides show the same values; the stop sends them one last time.',
    examples: [
      {
        id: 'observability-metrics',
        title: 'Count cargo bike rentals for the fleet planner',
        intro:
          'The fleet planner wanted to know whether the new cargo bikes earn their place before ordering more. A counter in the rentals controller, labelled by kind of bike, answers it on the dashboard everyone already looks at; the requests are measured without a line of code. Two rentals here (from a test kit, hidden), then the lines of the counter and of the requests on the endpoint, which has many more.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rentals.controller.ts
import { metricFactory } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { InfraController, InfraHost, InfraMetricsController } from '@leyyo/app-infra'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

// <area>_<name>_<unit>; the service is a label Prometheus adds, never part of the name
const booked = metricFactory.createCounter({
  name: 'rentals_booked_total',
  help: 'Rentals booked, by kind of bike',
  labelNames: ['kind'],
});

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  book(): void {
    booked.inc({ kind: 'cargo' });
  }
}

// hide-start
const app = await testKit.app({
  classes: [RentalsController, InfraController, InfraMetricsController, InfraHost, HttpServerHost],
  config: { IS_LOCAL: 'true' },
});
// hide-end
await app.inject({ method: 'POST', path: '/rentals' });
await app.inject({ method: 'POST', path: '/rentals' });

// what Prometheus scrapes (no token needed on a developer machine)
const metrics = await app.inject({ method: 'GET', path: '/infra/metrics' });
const lines = String(metrics.body).split('\\n');
out('booked', lines.filter((line) => line.startsWith('rentals_booked_total')));
out('requests', lines.filter((line) => line.startsWith('http_server_requests_total') && line.includes('/rentals"')));
await app.stop(); // hide`,
      },
    ],
    nest: '`@willsoto/nestjs-prometheus` or prom-client in a module of your own; the HTTP requests are measured by an interceptor you add.',
  },
  {
    id: 'traces',
    level: 'scale',
    label: 'Traces',
    summary:
      'With `@leyyo/app-otel`, every handler call is a span named after its route (`POST /rentals`), with the call attributes the logs carry too (`http.route`, `error.type`, ...) and never personal data. A call goes on the trace of its caller (`traceparent`), and passes it to the services it calls, the messages it produces and the libraries below it (databases, caches, brokers). The http and undici instrumentations of `@leyyo/app-otel` leave a request that already carries a `traceparent` to the Leyyo client that wrote it, so a `@Remote` call continues the trace. A message a consumer receives continues the trace its publisher wrote (`traceparent`) in a messaging span of its own, with the handler’s span as its child: `process <topic>` for each try of a broker listener and `settle <topic>` for the step that moves it to the dead letters, `process <queue>` for each try of a queue job, `process <channel>` for a pub/sub message, `process <filter>` for an MQTT message (the filter of the subscription, so the span names stay few). Each ends with the messaging attributes of the call (`messaging.system`, `messaging.destination.name`, ...), and the lines written after the handler carry the trace ids. Only a failure (5xx) marks a span as an error; a refused call (4xx) does not. The exception and the status of a span carry the message as a log line writes it (`logger.mask`): a message filled from a `@Pii` or `@Secret` param goes with the masked param, and credentials in it are replaced, so the tracing backend never sees more than the logs. Spans leave through OTLP to a Collector; here they stay in memory.',
    examples: [
      {
        id: 'observability-traces',
        title: 'See a slow booking from the rider’s tap to the service',
        intro:
          'Riders said booking felt slow in the app, and the front end team already traced their side. With the OpenTelemetry host in the rentals service, its spans join the front end’s trace, so one view shows the whole wait. The `traceparent` header stands for the front end that called, an in-memory exporter for the Collector (hidden). A close of a rental that does not exist fails with a 404: it is recorded on its span as `error.type`, and the span stays `UNSET` (code 0), not failed, since only a 5xx is the service’s failure and the on-call alert should not fire for a rider’s typo.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rentals.controller.ts
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace'; // hide
import { NotFoundError } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { OtelHost } from '@leyyo/app-otel'; // hide
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

// nothing about tracing here: every handler call is a span named after its route
@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  book(): void {}

  @Post('/close')
  close(): void {
    throw new NotFoundError('No rental r-9');
  }
}

// hide-start
const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
const exporter = new InMemorySpanExporter();
const otel = new OtelHost();
otel.open(exporter, { isImmediate: true });
// hide-end
// the app's booking, on the front end's trace
await app.inject({
  method: 'POST',
  path: '/rentals',
  headers: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
});
await app.inject({ method: 'POST', path: '/rentals/close' }); // a rental that is not there

const [booking, closing] = exporter.getFinishedSpans(); // what the Collector received
out('booking.name', booking?.name);
out('traceId', booking?.spanContext().traceId); // the front end's trace
out('error.type', closing?.attributes['error.type']);
out('status.code', closing?.status.code); // UNSET: a 4xx is not the service's failure
// hide-start
await otel.stop();
await app.stop();
// hide-end`,
      },
    ],
    nest: 'The OpenTelemetry SDK set up by hand before `NestFactory.create`; the spans of the handlers come from the HTTP instrumentation, without the route of the handler unless you add it.',
  },
  {
    id: 'access',
    principles: ['least-privilege'],
    level: 'scale',
    label: 'Who may read the metrics, and who the service is',
    summary:
      'The metrics say a lot about a service (its routes, its load, its errors), so the endpoint fails closed: without `INFRA_METRICS_TOKEN` it is open only on a developer machine or in development; everywhere else every call is refused (401) until a token is set or `metricsAccess.use(check)` puts another check in its place. `/infra/info` tells people and tools who the service is: its name and version, the version of the core, the environment, the pod (`hostname`, which is `systemInfo.instance` of the core: the pod’s name, or `isolate-<8 hex>` on an edge isolate) and its node (from the Downward API), the uptime, the stage (`starting`, `ready`, `draining`) and `backgroundWorkPending`, how many works deferred after their answer (`asl.defer`, `backgroundWork.defer`; the work after the answer page, /work-after-the-answer/) have not settled yet at the time of the request, the work a stop would wait for (the gauge `background_work_pending` follows the same count over time), and its dependencies only when `INFRA_INFO_DEPENDENCIES` asks for them. It never says the Node.js version or the pid, and the readiness report never carries the error of a check, which may name hosts or users: that goes to the log.',
    examples: [
      {
        id: 'observability-access',
        title: 'Keep the routes and the load of production to Prometheus',
        intro:
          'A security review found that anyone inside the cluster could read the rentals metrics: every route, its load and its errors. In production the endpoint now answers only the cluster’s Prometheus, which holds the token from a Secret. The deploy says production and sets the token; the calls come from a test kit (hidden).',
        kind: 'run',
        logs: false,
        code: `// the scrape of a pod in production
import { type ErrorResponse } from '@leyyo/core';
import { HttpServerHost } from '@leyyo/server'; // hide
import { InfraController, InfraHost, InfraMetricsController } from '@leyyo/app-infra'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [InfraController, InfraMetricsController, InfraHost, HttpServerHost],
  config: { DEPLOY_ENV: 'production', DI_RECORDS_MISSING_REASON: 'an example without a build', INFRA_METRICS_TOKEN: 'scrape-secret-of-the-cluster' },
});
// hide-end
// a curious neighbour in the cluster
const refused = await app.inject({ method: 'GET', path: '/infra/metrics' });
out('refused.status', refused.status);
out('name', (refused.body as ErrorResponse).name);
out('WWW-Authenticate', refused.headers['WWW-Authenticate']);

// Prometheus, with the token of its scrape config
const scraped = await app.inject({
  method: 'GET',
  path: '/infra/metrics',
  headers: { authorization: 'Bearer scrape-secret-of-the-cluster' },
});
out('scraped.status', scraped.status);
await app.stop(); // hide`,
      },
      {
        id: 'observability-access-info',
        title: 'Know which pod answered, and on which node',
        intro:
          'During an incident ops kept asking which pod a bad answer came from and whether the node was the old one. Every rentals pod now says who it is on `/infra/info`; the node and the namespace come from the Deployment (`NODE_NAME`, `POD_NAMESPACE`). The times, versions and ids of the pod are left out, and the call comes from a test kit (hidden).',
        kind: 'run',
        logs: false,
        code: `// what the ops script reads from a pod
import { HttpServerHost } from '@leyyo/server'; // hide
import { InfraController, InfraHost } from '@leyyo/app-infra'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [InfraController, InfraHost, HttpServerHost],
  config: { DEPLOY_ENV: 'production', DI_RECORDS_MISSING_REASON: 'an example without a build', POD_NAMESPACE: 'velo-rentals', NODE_NAME: 'node-eu-1' },
});
// hide-end
const info = (await app.inject({ method: 'GET', path: '/infra/info' })).body as Record<string, unknown>;
out('name', info['name']);
out('stage', info['stage']);
out('backgroundWorkPending', info['backgroundWorkPending']); // deferred work a stop would wait for
out('environment', info['environment']);
out('node', info['node']);
out('namespace', info['namespace']);
await app.stop(); // hide`,
      },
    ],
    nest: 'An endpoint of `@willsoto/nestjs-prometheus` is open unless a guard of your own closes it; an info endpoint is a controller of your own.',
  },
  {
    id: 'statuses',
    level: 'scale',
    label: 'Statuses, stages and the dependencies on /infra/info',
    summary:
      'The words of the reports are closed lists, so a dashboard, an alert or a deploy script can check what it reads: the service is `UP`, `DOWN` or `DEGRADED` (`HealthStatusItems`: a failing critical check makes it `DOWN`, a failing optional one `DEGRADED`), each check in the report is `UP` or `DOWN` (`ComponentStatusItems`), and the stage on `/infra/info` is `starting`, `ready` or `draining` (`ServiceStageItems`). The dependencies on `/infra/info` follow `INFRA_INFO_DEPENDENCIES` (`InfoDependenciesItems`): `none` by default, so the endpoint tells no one what the service runs on; `declared`, the ranges of the application’s package.json; `resolved`, the versions the lock file (or `node_modules`, in an image without one) resolved. `serviceDependencies` reads them once, from the package.json found upwards from the main script (skipping `node_modules`), as `systemInfo` of the core finds the application; they never change while the process runs. Its `$testReset(main)` points it at another application, for tests.',
    examples: [
      {
        id: 'observability-statuses',
        title: 'Find every pod still on the vulnerable pg',
        intro:
          'A security advisory came out for the `pg` driver, and the question was which running services had which version, not which ranges their package.json allowed. On the internal cluster Velo turns on the resolved versions, so a script asks each pod. The application here is a made-up one in a temporary folder (hidden), with its package.json (`@leyyo/core` `^2.0.0`, `pg` `^8.13.0`) and the lock file npm wrote; with `declared` the answer would be those ranges, with `none` it has no `dependencies`.',
        kind: 'run',
        logs: false,
        code: `// the internal cluster's config: INFRA_INFO_DEPENDENCIES=resolved
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { HttpServerHost } from '@leyyo/server'; // hide
import { InfraController, InfraHost, serviceDependencies } from '@leyyo/app-infra'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const root = mkdtempSync(join(tmpdir(), 'rentals-'));
mkdirSync(join(root, 'dist'));
writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'rentals', dependencies: { '@leyyo/core': '^2.0.0', pg: '^8.13.0' } }));
writeFileSync(
  join(root, 'package-lock.json'),
  JSON.stringify({ packages: { 'node_modules/@leyyo/core': { version: '2.0.41' }, 'node_modules/pg': { version: '8.16.3' } } }),
);
serviceDependencies.$testReset(join(root, 'dist', 'main.js')); // as if node dist/main.js ran there
const app = await testKit.app({
  classes: [InfraController, InfraHost, HttpServerHost],
  config: { INFRA_INFO_DEPENDENCIES: 'resolved' },
});
// hide-end
const info = (await app.inject({ method: 'GET', path: '/infra/info' })).body as Record<string, unknown>;
out('dependencies', info['dependencies']); // what the lock file resolved, not the ranges
out('stage', info['stage']); // one of ServiceStageItems: starting, ready, draining
// hide-start
await app.stop();
rmSync(root, { recursive: true });
// hide-end`,
      },
    ],
    nest: 'Terminus answers `ok`, `error` or `shutting_down` and lists its indicators; an info endpoint with versions is a controller of your own.',
  },
  {
    id: 'kubernetes',
    principles: ['12f-9'],
    level: 'scale',
    label: 'In Kubernetes',
    summary:
      'The three probes map one to one: `livenessProbe` on `/infra/live` (never a dependency, so a database that is down does not restart every pod), `startupProbe` on `/infra/startup`, `readinessProbe` on `/infra/ready`, with a timeout above `INFRA_CHECK_TIMEOUT_MS`. Prometheus, or the `prometheus` receiver of an OpenTelemetry Collector, scrapes `/infra/metrics` with the token; traces go to the Collector over OTLP, with the process started through the register entry of `@leyyo/app-otel` so the libraries are instrumented before they load. A Collector on another host is addressed with `https://`: a plain `http://` endpoint off loopback is refused at the start (`leyyo.core.transport.refused`), since the spans and the headers (a vendor’s API key) would cross the network in plain text. The default, `http://localhost:4318` (a Collector or an agent on the same machine), needs nothing, and a Collector behind a mesh that does mTLS is stated with `OTEL_INSECURE_REASON` or the trusted network of the deployment (/providers/#transport-exceptions). None of these paths is exposed through the public gateway.',
    examples: [
      {
        id: 'observability-kubernetes',
        title: 'Wire the rentals service into the cluster',
        intro:
          'When the rentals service moved to Kubernetes, the platform team asked for three things: probes that do not restart pods for a database outage, a scrape that needs a token, and traces to their Collector. These are the parts of the Deployment and the scrape config that do it.',
        kind: 'code',
        source: 'Written for this page, from the READMEs of @leyyo/app-infra and @leyyo/app-otel',
        result:
          'Kubernetes restarts a pod only when its process hangs, sends it calls only while its required checks pass, and gives it time to start; Prometheus and the Collector read it without the gateway',
        code: `# deploy/rentals.deployment.yaml
containers:
  - name: rentals
    command: ['node', '--import', '@leyyo/app-otel/register', 'dist/main.js']
    env:
      - { name: DEPLOY_ENV, value: production }   # a pod without it fails its start
      - { name: OTEL_EXPORTER_OTLP_ENDPOINT, value: 'https://otel-collector.observability.svc:4318' }
      - { name: INFRA_METRICS_TOKEN, valueFrom: { secretKeyRef: { name: rentals-metrics, key: token } } }
      - { name: POD_NAMESPACE, valueFrom: { fieldRef: { fieldPath: metadata.namespace } } }
      - { name: NODE_NAME, valueFrom: { fieldRef: { fieldPath: spec.nodeName } } }
    livenessProbe:  { httpGet: { path: /rentals-api/infra/live, port: 7100 } }
    startupProbe:   { httpGet: { path: /rentals-api/infra/startup, port: 7100 }, failureThreshold: 30, periodSeconds: 2 }
    readinessProbe: { httpGet: { path: /rentals-api/infra/ready, port: 7100 }, timeoutSeconds: 3 }   # above INFRA_CHECK_TIMEOUT_MS

# deploy/prometheus.yaml: the scrape config
- job_name: rentals
  metrics_path: /rentals-api/infra/metrics
  authorization: { credentials_file: /etc/prometheus/rentals-token }`,
      },
    ],
    nest: 'The probes, the metrics endpoint and the OpenTelemetry SDK are set up per application; the paths are whatever it chose.',
  },
  {
    id: 'tracer',
    principles: ['12f-9'],
    level: 'extend',
    label: 'How the traces plug in, and the sampler',
    summary:
      "The core makes the span of every call through `tracing`, and does nothing until a tracer is plugged in; `OtelHost` plugs `otelCallTracer` in when the application starts (one tracer per process: a second one is `leyyo.core.tracing.taken`). That tracer starts each call’s span on the global tracer provider of OpenTelemetry (`SERVER` for HTTP, GraphQL, gRPC and WebSocket calls; for a received message, the `process` span of the broker, queue, pub/sub or MQTT package is `CONSUMER` and the handler’s span below it `INTERNAL`; `INTERNAL` below any other span, an instrumentation’s own too), reads the caller’s `traceparent` and writes the active one into every outgoing call that carries the context (`propagation` of the core; an `HttpClient` for a third party, `audience: 'external'`, sends none of the context, so no `traceparent` either), and gives the log lines their `traceId` and `spanId`. `otelInstrumentations.register()` adds the instrumentations of `@opentelemetry/auto-instrumentations-node` but `fs`, `dns` and `net`, once; a library is instrumented only when it loads after it, which is why the process starts with `--import @leyyo/app-otel/register`. Which calls are recorded is `OTEL_TRACES_SAMPLER` (`OtelSamplerItems`, the samplers of the specification); the default, `parentbased_always_on`, follows the caller’s decision and records every call that has none. With `parentbased_always_off` only calls whose caller sampled them are recorded, and the trace context still goes on to the next service, marked as not sampled.\n\n**The ids before a call has a context.** `tracing.idsOf(headers)` names the trace id and the span id that incoming headers carry, as the tracer reads them with its own propagators (`otelCallTracer` implements it): a transport that correlates a call by its trace id asks before the call has a context, as the Cloud Run functions provider does for its logs. It answers `undefined` without a tracer, for headers without a trace, and for a tracer that throws on them, which is logged once.",
    examples: [
      {
        id: 'observability-tracer',
        title: 'Trace only what the front end chose to trace',
        intro:
          'Recording every booking on a Saturday filled the trace store in hours. The front end already samples a share of its sessions, so the rentals service now follows that choice with `parentbased_always_off`, and the stock service it calls follows too. Two calls here: one from a front end that sampled its trace, one with no trace. A fake stands for the stock service, an in-memory exporter for the Collector (hidden). Only the sampled call is recorded; the `traceparent` sent on keeps the caller’s trace with the span of the call as its parent (its id is random, so it is shown as `<span>`), sampled (`01`); the other call starts a new trace and sends `00`.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rentals.controller.ts
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace'; // hide
import { tracing } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide
import { OtelHost, otelInstrumentations } from '@leyyo/app-otel';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

const fake = FakeHttpClientProvider.create().client({ timeoutMs: 1000 }).attach(); // hide
const stock = new HttpClient({ baseUrl: 'https://stock.velo.internal', audience: 'internal' }); // Velo's own: it gets the trace

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  async book(): Promise<void> {
    await stock.get('/bikes/b-17/stock'); // carries the trace on, sampled or not
  }
}

// config: OTEL_TRACES_SAMPLER=parentbased_always_off
// hide-start
const app = await testKit.app({ classes: [RentalsController, HttpServerHost], config: { OTEL_TRACES_SAMPLER: 'parentbased_always_off' } });
const exporter = new InMemorySpanExporter();
const otel = new OtelHost();
otel.open(exporter, { isImmediate: true });
// hide-end
out('tracing.isOn', tracing.isOn); // OtelHost plugged its tracer in at the start
out('otelInstrumentations.isRegistered', otelInstrumentations.isRegistered);

// a booking from a sampled session, then one from a session that was not
await app.inject({
  method: 'POST',
  path: '/rentals',
  headers: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' },
});
await app.inject({ method: 'POST', path: '/rentals' });
out('recorded', exporter.getFinishedSpans().map((span) => span.name)); // the sampled one only
// hide-start
const [first, second] = fake.sent.map((r) => (r.headers['traceparent'] ?? '').replace(/-[0-9a-f]{16}-/, '-<span>-'));
out('traceparent of the sampled call', first);
out('traceparent of the other call', second?.replace(/^00-[0-9a-f]{32}-/, '00-<new trace>-'));
await otel.stop();
await app.stop();
// hide-end`,
      },
    ],
    nest: 'The NodeSDK of OpenTelemetry with its sampler, started before the application; the spans of the handlers come from the HTTP instrumentation.',
  },
  {
    id: 'package-parts',
    level: 'extend',
    label: 'What a package adds',
    summary:
      'A package never depends on `@leyyo/app-infra`: it registers its checks with `healthChecks` and creates its metrics with `metricFactory` of the core, and they reach the probes and the endpoint only when the application imported the infra package. A check of a connection names it, so the report shows `required` and what uses it. A package adds a part of its own to `/infra/info` (its jobs, its connections) with `serviceInfoReader.addPart`, metadata only, never counts; a part that throws is logged and left out. Metrics are created at their first use, not at import, so a test can forget them with the package’s own reset.',
    examples: [
      {
        id: 'observability-package-parts',
        title: 'Let Velo’s scheduler package report its own store',
        intro:
          'Velo’s platform team wrote a small scheduler package that several services use for the nightly report and the stock sync. They did not want every service to write a check for its job store. So the package registers the check itself, with `healthChecks` of the core, and adds its jobs to the info. Here its store is down and optional, so the service is `DEGRADED`; the example runs as a developer machine, which sees the whole report, and the app comes from a test kit (hidden).',
        kind: 'run',
        logs: false,
        code: `// packages/scheduler/src/scheduler.host.ts: what the package does when its host boots
import { connections, healthChecks, ServiceUnavailableError } from '@leyyo/core';
import { HttpServerHost } from '@leyyo/server'; // hide
import { InfraController, InfraHost, serviceInfoReader } from '@leyyo/app-infra';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [InfraController, InfraHost, HttpServerHost],
  config: { DEPLOY_ENV: 'development' },
});
// hide-end
connections.markOptional('scheduler', 'jobs');
const store = await connections.open({
  area: 'scheduler',
  name: 'jobs',
  open: async () => {
    // the job store is down this morning
    throw Object.assign(new Error('connect ECONNREFUSED 10.0.4.12:5432'), { code: 'ECONNREFUSED' });
  },
  unavailable: () => new ServiceUnavailableError('The job store can not be reached'),
});
store.use('NightlyReport');
healthChecks.register({ name: 'scheduler-jobs', critical: false, connection: store, check: async () => store.assertUp() });
serviceInfoReader.addPart('scheduler', () => ({ jobs: ['NightlyReport', 'StockSync'] })); // metadata, never counts

// what the readiness report and the info then say
const ready = (await app.inject({ method: 'GET', path: '/infra/ready' })).body as { status: string; components: Record<string, Record<string, unknown>> };
const check = ready.components['scheduler-jobs'];
out('service', ready.status);
out('status', check?.['status']);
out('required', check?.['required']);
out('usedBy', check?.['usedBy']);

const info = (await app.inject({ method: 'GET', path: '/infra/info' })).body as { parts?: Record<string, unknown> };
out('scheduler', info.parts?.['scheduler']);
connections.stop('scheduler'); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'A Terminus indicator per library, written by the application; a library can not add one on its own.',
  },
];
