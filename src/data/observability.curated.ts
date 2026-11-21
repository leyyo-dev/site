/**
 * The health, metrics and traces page (`/platform/observability/`): the probes and the readiness
 * report of `@leyyo/app-infra`, a metric of your own on its Prometheus endpoint, and the spans of
 * `@leyyo/app-otel` (in memory here, instead of the OTLP exporter). Each example's code is shown
 * as it is written here and run as it is by `npm run examples:generate observability`
 * (`commands/examples.cjs`); its outputs go into `observability.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const OBSERVABILITY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'health',
    label: 'Probes and the readiness report',
    summary:
      '`@leyyo/app-infra` gives every service the probes Kubernetes asks: `live` never checks a dependency (a database that is down must not restart every pod), `startup` is up once the application is ready, `ready` runs the checks. A package registers a check for each of its connections; a failing critical check makes the service `DOWN` (503, it gets no traffic), a non-critical one `DEGRADED`, still serving. Every check has a time limit, and the report names each check, its status and what uses it.',
    examples: [
      {
        id: 'observability-health',
        title: 'A database that answers and a mail service that does not',
        intro: 'The mail check is not critical: the shop rents bikes without it.',
        kind: 'run',
        logs: false,
        code: `import { healthChecks, ServiceUnavailableError } from '@leyyo/core';
import { HttpServerHost } from '@leyyo/server';
import { InfraController, InfraHost } from '@leyyo/app-infra';
import { testKit } from '@leyyo/test';

healthChecks.register({ name: 'sql-rentals', check: async () => ({ details: { pool: '4/10' } }) });
healthChecks.register({
  name: 'mail',
  critical: false,
  check: async () => {
    throw new ServiceUnavailableError('The mail service did not answer');
  },
});

const app = await testKit.app({ classes: [InfraController, InfraHost, HttpServerHost] });
const live = await app.inject({ method: 'GET', path: '/infra/live' });
out('/infra/live', { status: live.status, body: live.body });
const ready = await app.inject({ method: 'GET', path: '/infra/ready' });
const report = ready.body as { status: string; components: Record<string, { status: string; critical: boolean }> };
out('/infra/ready', {
  status: ready.status,
  service: report.status,
  // The time of the report and of each check are left out.
  components: Object.fromEntries(
    Object.entries(report.components).map(([name, c]) => [name, { status: c.status, critical: c.critical }]),
  ),
});
await app.stop();`,
      },
    ],
    nest: '`@nestjs/terminus` with a `HealthCheckService` and indicators you list in a controller of your own; liveness and readiness are endpoints you define.',
  },
  {
    id: 'metrics',
    label: 'Metrics',
    summary:
      'The Prometheus endpoint (`/infra/metrics`) has the requests the HTTP server answered, the operations of the drivers (`cache_requests_total`, ...) and the metrics of your own, made through `metricFactory` of the core, so a package measures without depending on a metrics library. Names follow `<area>_<name>_<unit>` and the service is a label, so one query covers every service. The endpoint needs a token outside a developer machine (`INFRA_METRICS_TOKEN`).',
    examples: [
      {
        id: 'observability-metrics',
        title: 'Rentals booked, by kind of bike',
        intro: 'Only the lines of the two metrics are shown; the endpoint has many more.',
        kind: 'run',
        logs: false,
        code: `import { metricFactory } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { InfraController, InfraHost, InfraMetricsController } from '@leyyo/app-infra';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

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

const app = await testKit.app({
  classes: [RentalsController, InfraController, InfraMetricsController, InfraHost, HttpServerHost],
  config: { IS_LOCAL: 'true' },
});
await app.inject({ method: 'POST', path: '/rentals' });
await app.inject({ method: 'POST', path: '/rentals' });
const metrics = await app.inject({ method: 'GET', path: '/infra/metrics' });
out(
  '/infra/metrics',
  String(metrics.body)
    .split('\\n')
    .filter((l) => l.startsWith('rentals_booked_total') || (l.startsWith('http_server_requests_total') && l.includes('/rentals"'))),
);
await app.stop();`,
      },
    ],
    nest: '`@willsoto/nestjs-prometheus` or prom-client in a module of your own; the HTTP requests are measured by an interceptor you add.',
  },
  {
    id: 'traces',
    label: 'Traces',
    summary:
      'With `@leyyo/app-otel`, every handler call is a span named after its route (`POST /rentals`), with the call attributes the logs carry too (`http.route`, `error.type`, ...) and never personal data. A call goes on the trace of its caller (`traceparent`), and passes it to the services it calls, the messages it produces and the libraries below it (databases, caches, brokers). Only a failure (5xx) marks a span as an error; a refused call (4xx) does not. Spans leave through OTLP to a Collector; here they stay in memory.',
    examples: [
      {
        id: 'observability-traces',
        title: 'A call on the trace of the shop’s front end',
        intro: 'The `traceparent` header stands for the front end that called.',
        kind: 'run',
        logs: false,
        code: `import { InMemorySpanExporter } from '@opentelemetry/sdk-trace';
import { NotFoundError } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { OtelHost } from '@leyyo/app-otel';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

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

const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
const exporter = new InMemorySpanExporter();
const otel = new OtelHost();
otel.open(exporter, { isImmediate: true });

const traceId = '4bf92f3577b34da6a3ce929d0e0e4736';
await app.inject({ method: 'POST', path: '/rentals', headers: { traceparent: \`00-\${traceId}-00f067aa0ba902b7-01\` } });
await app.inject({ method: 'POST', path: '/rentals/close' });
out(
  'the spans',
  exporter.getFinishedSpans().map((s) => ({
    name: s.name,
    isOnTheCallersTrace: s.spanContext().traceId === traceId,
    status: s.status.code === 2 ? 'error' : 'ok',
    route: s.attributes['http.route'],
    errorType: s.attributes['error.type'],
  })),
);
await otel.stop();
await app.stop();`,
      },
    ],
    nest: 'The OpenTelemetry SDK set up by hand before `NestFactory.create`; the spans of the handlers come from the HTTP instrumentation, without the route of the handler unless you add it.',
  },
];
