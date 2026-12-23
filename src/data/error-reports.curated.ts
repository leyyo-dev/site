/**
 * The error reports page (`/error-reports/`): `@leyyo/error` and its targets (`-sentry`, `-elastic`,
 * `-airbrake`, `-exceptionless`) of
 * leyyo/error-mono, which send the errors of a service to an outside error tracker (not the error
 * classes, which are `@leyyo/core`'s and have the page `/error-classes/`). Each example's code is
 * shown as it is written here and run as it is by `npm run examples:generate error-reports`
 * (`commands/examples.cjs`), each in a process of its own (`isolate`), adapted from the tests
 * error-t12 to error-t19 of leyyo/error-mono (`workspaces/base/test/error-reports.test.ts`); its
 * outputs go into `error-reports.generated.json`. What needs a tracker or the hub is shown as
 * code (`kind: 'code'`).
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const BASE = 'error-mono workspaces/base/README.md';
const SENTRY = 'error-mono workspaces/sentry/README.md';

/** The lines every runnable example starts with: the config and a target that keeps the reports. */
const KEEP = `const reports: ErrorReport[] = [];
const tracker: ErrorReportTarget = {
  name: 'error-server',
  send: (report) => {
    reports.push(report); // hand it over; the sending happens in the background
  },
  flush: () => Promise.resolve(true),
  close: () => Promise.resolve(true),
};`;

export const ERROR_REPORTS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'what',
    level: 'build',
    label: 'What it is: the errors of a service, at a tracker',
    summary:
      '`@leyyo/error` sends the errors of a service to an outside error tracker; `@leyyo/error-sentry` is its first target. It is not where the error classes live: `BaseError`, `DeveloperError` and the HTTP errors are `@leyyo/core`’s (the Errors page). The core hands over every error that ends a call, wherever it was thrown (an enricher, a check, the input pipeline, an interceptor of the whole application, the handler), and the fatal ones (an uncaught exception, an unhandled rejection, a failed start); `@leyyo/error` decides which of them go, masks them as a log line is masked, and gives them to the target. Nothing is added to the pipeline, and a service without the package pays nothing. Datadog, New Relic, Axiom and Honeycomb need no target: they take OTLP, which `@leyyo/app-otel` sends; GlitchTip and a self-hosted Sentry take the Sentry target, an Errbit the Airbrake target. Elastic APM, Airbrake and Exceptionless have targets of their own.',
    examples: [],
    nest: 'An exception filter of your own that calls the tracker’s SDK, or the SDK’s own Nest module (`@sentry/nestjs`), which instruments the process globally and reports what its filter sees.',
  },
  {
    id: 'which',
    level: 'build',
    label: 'Which errors go',
    summary:
      'Every error a call is answered with 5xx goes (an error with no status is a 500), and so does every developer error, or an error that wraps one, whatever its status and whatever the rules say. The other errors (4xx: a refusal made on purpose such as an open circuit, a failure after the caller went away, a conflict, a missing record) go only when the rules choose their name. One error goes once: an error reported already, or one made from it (`from`, `cast`), is not reported again. An error that is not a leyyo error (a `TypeError` of a library) goes as a 500 under its class name.',
    examples: [
      {
        id: 'error-reports-which',
        title: 'A database that is gone, a locked invoice, a wiring mistake',
        intro:
          'The rentals service of Velo reports to an error server of its own, with `ERROR_EXCLUDE=*`: no name is chosen. The 503 goes all the same and the 409 does not; the developer error goes with its 409. `errorReports.report` is what the listener of the core calls for every error that ends a call; here it is called by hand, and it says whether the error went.',
        source: `${BASE} "Which errors go"; tests error-t14, error-t16`,
        kind: 'run',
        logs: false,
        code: `import { BaseError, config, defineNamespace, DeveloperError, ErrorDef } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { ErrorReportHost, errorReports, type ErrorReport, type ErrorReportTarget } from '@leyyo/error';

const FQN = defineNamespace('velo.invoice');

@ErrorDef(FQN)
class InvoiceLockedError extends BaseError {}

${KEEP}

// ERROR_EXCLUDE=*
config.load({ sources: [testTool.source({ ERROR_EXCLUDE: '*' })] }); // hide
const host = new ErrorReportHost();
host.use(tracker);

const gone = new BaseError('Database is gone', { $status: 503 });
out('a 503', errorReports.report(gone, 503));
out('the same error again', errorReports.report(gone, 503));
out('an error made from it', errorReports.report(BaseError.from(gone), 500));
out('a 409 no rule chooses', errorReports.report(new InvoiceLockedError('Invoice is locked', { $status: 409 }), 409));
const wiring = new DeveloperError('velo.invoice.bad-wiring', 'The store is not wired', {
  hint: 'InvoiceStore has no host',
  fix: 'add InvoiceStoreHost to the classes of the container',
});
out('a developer error answered with 409', errorReports.report(wiring, 409));
out(
  'what went',
  reports.map((r) => ({ name: r.name, status: r.status, isServerError: r.isServerError, isDeveloperError: r.isDeveloperError })),
);
await host.stop();`,
      },
    ],
    nest: 'Whatever the filter is written to send: the SDK’s filter reports what is not an `HttpException`; a 4xx worth watching is reported by hand where it is thrown.',
  },
  {
    id: 'rules',
    level: 'build',
    label: 'The rules: names, prefixes and `*`',
    summary:
      'The rules are two lists of names, `ERROR_INCLUDE` and `ERROR_EXCLUDE`, separated by `;`. A name is an error’s FQN (its class name without one), a prefix ending with `.*` over whole parts (`velo.invoice.*` covers `velo.invoice` and `velo.invoice.InvoiceLockedError`, not `velo.invoices.X`), or `*`. The most specific name an error matches decides: the name itself, then the longest prefix, then `*`; an exclusion wins over an inclusion of the same name, and an error no name matches is not sent. It is one rule with the logger levels (`LOG_LEVELS_RULES`) and the watched errors of the hub: `nameMatcher` of `@leyyo/core`, so a name pattern learned once reads the same in all three.',
    examples: [
      {
        id: 'error-reports-rules',
        title: 'The invoice errors, without the missing ones',
        intro:
          'Every error of `velo.invoice` is reported except `InvoiceMissingError`, a 404 nobody needs to see. `errorReports.isChosen(name)` answers for a name without an error at hand.',
        source: `${BASE} "Which errors go"; tests error-t12, error-t13`,
        kind: 'run',
        logs: false,
        code: `import { config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { errorReports } from '@leyyo/error';

// ERROR_INCLUDE=velo.invoice.*;velo.auth.LoginRefusedError
// ERROR_EXCLUDE=velo.invoice.InvoiceMissingError
config.load({ sources: [testTool.source({ ERROR_INCLUDE: 'velo.invoice.*;velo.auth.LoginRefusedError', ERROR_EXCLUDE: 'velo.invoice.InvoiceMissingError' })] }); // hide

out('the rules', errorReports.rules);
out('velo.invoice.InvoiceLockedError', errorReports.isChosen('velo.invoice.InvoiceLockedError'));
out('velo.invoice.InvoiceMissingError', errorReports.isChosen('velo.invoice.InvoiceMissingError'));
out('velo.invoice (the prefix itself)', errorReports.isChosen('velo.invoice'));
out('velo.invoices.X (another part)', errorReports.isChosen('velo.invoices.X'));
out('velo.auth.LoginRefusedError', errorReports.isChosen('velo.auth.LoginRefusedError'));
out('velo.order.OrderLockedError (no match)', errorReports.isChosen('velo.order.OrderLockedError'));`,
      },
    ],
    nest: '`ignoreErrors` and `beforeSend` of the SDK, written per tracker; nothing shares its patterns with the log levels.',
  },
  {
    id: 'report',
    level: 'build',
    label: 'What a report holds, and what never leaves',
    summary:
      'A report is the same for every target: the error’s FQN, its params masked as a log line masks them (`@Pii`, `@Secret`, the PII keys of the logger), its message filled with the masked params, the frames of its stack only (the first lines of a stack repeat the message before it was masked, so they never leave), the status of the answer, the correlation id, the trace and span when a tracer is plugged in, the kind of the call’s context, the call fields under their OpenTelemetry names (the route, the caller where the platform names it; a field marked as personal data is never an attribute), and the service, its version, the pod and the environment.',
    examples: [
      {
        id: 'error-reports-report',
        title: 'A mail that failed, with an address and a token in its params',
        intro:
          'The error carries the customer’s address and a token. The report the target gets has neither: the token is redacted by its key, the address by the logger’s PII keys, and the message is filled from the masked params.',
        source: `${BASE} "A report"; test error-t18`,
        kind: 'run',
        logs: false,
        code: `import { BaseError, config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { ErrorReportHost, errorReports, type ErrorReport, type ErrorReportTarget } from '@leyyo/error';

${KEEP}

config.load({ sources: [testTool.source()] }); // hide
const host = new ErrorReportHost();
host.use(tracker);

errorReports.report(
  new BaseError('Mail to {{email}} failed with {{token}}', {
    email: 'ada.corvelli@example.com',
    token: 'tok-99812',
    invoiceId: 7,
    $status: 503,
  }),
  503,
);

const [report] = reports;
out('the report', {
  name: report?.name,
  message: report?.message,
  params: report?.params,
  status: report?.status,
  isServerError: report?.isServerError,
  service: report?.service,
});
const written = JSON.stringify(reports);
out('the address or the token anywhere in it', written.includes('ada.corvelli@example.com') || written.includes('tok-99812'));
out('the stack starts with a frame', (report?.stack ?? '').trimStart().startsWith('at '));
await host.stop();`,
      },
    ],
    nest: 'The SDK sends the exception as it is, with the request, its headers and the user it finds; what is removed is written in `beforeSend`.',
  },
  {
    id: 'mapped',
    level: 'scale',
    label: 'An error a mapper changed',
    summary:
      'An error that an error mapper (`pipeline.mapError`) turned into another one is reported once, as it was thrown: its class and its stack say what went wrong. The report carries the status of the answer and the FQN of the answered error in `answeredAs`; the answered error is never reported on its own. A 5xx that a mapper answers as a 4xx is no fault of the service any more, so it goes only when the rules choose it.',
    examples: [],
    nest: 'A filter sees the exception after the interceptors mapped it; the original is there only when the mapper kept it as `cause`.',
  },
  {
    id: 'limit',
    level: 'scale',
    label: 'A limit per second',
    summary:
      'Over every error, a pod sends at most `ERROR_MAX_PER_SECOND` reports a second (10 by default; `0` sets no limit). The others are dropped and counted in one warning of the next second (`error reports were dropped: past the limit per second`, with `dropped` and `maxPerSecond`), so a dependency that is down fills neither the tracker’s quota nor the log.',
    examples: [],
    nest: 'The tracker’s own rate limits and `sampleRate`, per SDK.',
  },
  {
    id: 'sentry',
    level: 'build',
    label: 'Sentry: `SentryHost`',
    summary:
      '`SentryHost` of `@leyyo/error-sentry` extends `ErrorReportHost`: add it to the classes of the container and set `ERROR_SENTRY_DSN`. With a DSN it loads `@sentry/node` at the bootstrap stage (`await import`; without one the SDK is not loaded and nothing goes), makes a client of its own and gives it to `errorReports` as the target. The client is made without integrations and without a global `Sentry.init`: it instruments no library, leaves the traces to `@leyyo/app-otel` and the process’s handlers to the core, and adds no request, header, cookie or user of its own; what goes is the masked report. GlitchTip and a self-hosted Sentry take the same host. A plain `http://` DSN off loopback is refused at start (`leyyo.core.transport.refused`), since the DSN carries the project’s key; `ERROR_SENTRY_INSECURE_REASON` states the exception for a self-hosted server inside the cluster.',
    examples: [
      {
        id: 'error-reports-sentry',
        title: 'The rentals service reports to Sentry',
        intro: 'One class in the container and one key; the rest is the rules above.',
        source: `${SENTRY} "Setup"; tests error-t21, error-t25`,
        kind: 'code',
        code: `// src/main.ts
import { Container } from '@leyyo/core';
import { SentryHost } from '@leyyo/error-sentry';

const container = new Container({ classes: [SentryHost /* , HttpServerHost, ... */] });

// .env
// ERROR_SENTRY_DSN=https://<key>@o0.ingest.sentry.io/0
// ERROR_INCLUDE=velo.invoice.*`,
        result:
          'A 5xx and a developer error are events of level error; a chosen 4xx is a warning. Without ERROR_SENTRY_DSN the SDK is never loaded.',
      },
    ],
    nest: '`@sentry/nestjs`: `Sentry.init` in a file imported first, `SentryModule.forRoot()` and `SentryGlobalFilter`; the SDK instruments HTTP, the database clients and the process on its own.',
  },
  {
    id: 'events',
    level: 'scale',
    label: 'The Sentry event',
    summary:
      'The exception’s `type` is the error’s FQN and its `value` the message filled with the masked params, with the frames of the stack. The `level` is `error` for a 5xx or a developer error and `warning` for a chosen other one. The tags are `error.status`, `correlation_id`, `ctx.kind`, `leyyo.service`, `leyyo.pod`, `leyyo.developer_error` on a developer error and `leyyo.answered_as` when a mapper changed the error; `extra` has the masked `params` and the `items` of a `MultipleError`; the contexts are `trace` (the call’s trace and span, so the event opens its trace) and `call` (the call fields). `release` is `ERROR_SENTRY_RELEASE` (`{serviceName}@{version}` by default) and `environment` is `ERROR_SENTRY_ENVIRONMENT` (`DEPLOY_ENV` by default).',
    examples: [],
    nest: 'The SDK’s own event: the exception’s class name, the request and the breadcrumbs it collected.',
  },
  {
    id: 'elastic',
    level: 'scale',
    label: 'Elastic APM: `ElasticHost`',
    summary:
      '`ElasticHost` of `@leyyo/error-elastic` is the second target: add it to the classes of the container and set `ERROR_ELASTIC_SERVER_URL`. Every report goes to the intake API of the APM Server (`POST /intake/v2/events`) through `HttpClient` of `@leyyo/http`, so any http-client provider serves it; without the address nothing goes. Which errors go, the rules, the masking, the hub and the flush at the stop are those of `@leyyo/error`, the same as for Sentry.\n\n**Not the Elastic agent.** `elastic-apm-node` starts itself globally and instruments the process, the libraries and the calls. Here the traces are `@leyyo/app-otel`’s, and the target only sends the masked reports: one request each, in the background, with a signal of its own since the call it reports has ended. A report the server refuses is logged as a warning, never thrown.\n\n**The error in Elastic.** `exception.type` is the error’s FQN and `exception.message` the message filled with the masked params; the stack’s frames come with Node.js’s and the dependencies’ marked `library_frame`, and `culprit` is the first frame of the service’s own code. `trace_id` and `parent_id` are the call’s, so the error opens next to its spans. The tags carry `error_status`, `level` (`error` for a 5xx or a developer error, `warning` otherwise), `correlation_id` and `ctx_kind`; `context.custom` the masked params, the items of a `MultipleError` and the call fields.\n\n**Settings.** `ERROR_ELASTIC_SERVER_URL` (alias `ELASTIC_APM_SERVER_URL`); `ERROR_ELASTIC_SECRET_TOKEN` or `ERROR_ELASTIC_API_KEY`, both secrets and never together; `ERROR_ELASTIC_ENVIRONMENT` (alias `ELASTIC_APM_ENVIRONMENT`, `DEPLOY_ENV` by default). A plain `http://` address off loopback is refused at start (`leyyo.core.transport.refused`) unless `ERROR_ELASTIC_INSECURE_REASON` says why.',
    examples: [
      {
        id: 'error-reports-elastic',
        title: 'The rentals service reports to Elastic APM',
        intro:
          'The team already reads its logs in Kibana and wants the errors there too, next to the traces. One host and one address; nothing else of the service changes.',
        kind: 'code',
        code: `// src/main.ts
import { Container } from '@leyyo/core';
import { ElasticHost } from '@leyyo/error-elastic';
import { FetchProvider } from '@leyyo/http-fetch';

FetchProvider.create().attach(); // any http-client provider of @leyyo/http
const container = new Container({ classes: [ElasticHost /* , HttpServerHost, ... */] });

// .env
// ERROR_ELASTIC_SERVER_URL=https://apm.velo.example:8200
// ERROR_ELASTIC_SECRET_TOKEN=...`,
      },
    ],
    nest: '`elastic-apm-node` started before anything else is imported, with a filter that calls `apm.captureError`; the agent instruments the process on its own.',
  },
  {
    id: 'airbrake',
    level: 'scale',
    label: 'Airbrake and Errbit: `AirbrakeHost`',
    summary:
      '`AirbrakeHost` of `@leyyo/error-airbrake` (2.0.1, experimental) sends the reports to Airbrake, or to a self-hosted Errbit, which takes the same API. Add it to the classes of the container and set `ERROR_AIRBRAKE_PROJECT_KEY`: every report goes as one JSON notice to the notice API (`POST /api/v3/projects/{id}/notices`) through `HttpClient` of `@leyyo/http`, so any http-client provider serves it; without the key nothing goes. Which errors go, the rules, the hub and the flush at the stop are those of `@leyyo/error`.\n\n**Not the notifier.** Each `Notifier` of `@airbrake/node` adds handlers of the process (`uncaughtException` and `unhandledRejection`, which end the process, and `beforeExit`) and asks Airbrake for a remote config. Here the uncaught errors are the core’s to hand over, and the target only sends the masked reports: one request each, in the background, with a signal of its own. A notice the server refuses is logged as a warning, never thrown. The project key goes in the `Authorization` header, never in the address.\n\n**The notice.** `errors[0].type` is the error’s FQN and `errors[0].message` the message filled with the masked params, with the frames of the stack as the `backtrace`. `context.severity` is `error` for a 5xx or a developer error and `warning` otherwise; `context` also carries the environment, the service’s name and version and the pod. `environment` carries `error_status`, `correlation_id`, `trace_id`, `span_id`, `ctx_kind`, the call fields and the items of a `MultipleError`; `params` the masked params; `session` stays empty.\n\n**Settings.** `ERROR_AIRBRAKE_PROJECT_KEY` (a secret; the API key of the app in Errbit), `ERROR_AIRBRAKE_PROJECT_ID` (part of the notice address, required with a key; any id for an Errbit), `ERROR_AIRBRAKE_HOST` (`https://api.airbrake.io` by default; the address of an Errbit), `ERROR_AIRBRAKE_ENVIRONMENT` (`DEPLOY_ENV` by default). A plain `http://` host off loopback is refused at start (`leyyo.core.transport.refused`) unless `ERROR_AIRBRAKE_INSECURE_REASON` says why.\n\n**Tried on a real Errbit.** The tests run against a fake notice API on a local HTTP server, and two more against a real Errbit when its keys are set (the `ly-errbit` container gives them): a reported error shows, masked, as a problem of the app, and a key Errbit does not know is refused with `422`, logged and never thrown. Both passed on 2026-12-23 (Errbit on Rails 8.1): Errbit takes the key from the `Authorization: Bearer ...` header, as the target sends it, and keeps the notice as sent (the type, the message, the backtrace, the component, the host name, the params).',
    examples: [
      {
        id: 'error-reports-airbrake',
        title: 'The rentals service reports to an Errbit of its own',
        intro: 'One host, an http-client provider and three keys.',
        source: 'error-mono workspaces/airbrake/README.md "Setup", "Settings"',
        kind: 'code',
        code: `// src/main.ts
import { Container } from '@leyyo/core';
import { AirbrakeHost } from '@leyyo/error-airbrake';
import { FetchProvider } from '@leyyo/http-fetch';

FetchProvider.create().attach(); // any http-client provider of @leyyo/http
const container = new Container({ classes: [AirbrakeHost /* , HttpServerHost, ... */] });

// .env
// ERROR_AIRBRAKE_HOST=https://errbit.velo.example
// ERROR_AIRBRAKE_PROJECT_ID=1
// ERROR_AIRBRAKE_PROJECT_KEY=...`,
      },
    ],
    nest: '`@airbrake/node`: a `Notifier` made at start, with a filter that hands it the exception; the notifier adds handlers of the process on its own and asks for a remote config.',
  },
  {
    id: 'exceptionless',
    level: 'scale',
    label: 'Exceptionless: `ExceptionlessHost`',
    summary:
      '`ExceptionlessHost` of `@leyyo/error-exceptionless` (2.0.1, experimental) sends the reports to Exceptionless, or to a self-hosted Exceptionless server, as error events. Add it to the classes of the container and set `ERROR_EXCEPTIONLESS_API_KEY`: it loads `@exceptionless/node` (`await import`) and gives `errorReports` a target; without the key nothing goes and the SDK is never loaded. Which errors go, the rules, the hub and the flush at the stop are those of `@leyyo/error`.\n\n**A plain client.** The client is the SDK’s plain `ExceptionlessClient`, one of its own, not the `Exceptionless` instance with the plugins of Node.js: it adds no handlers of the process, reads nothing of the machine, the modules or the requests, and writes no `.exceptionless` folder. The SDK sends the events in batches of 50, every 10 seconds; a flush and the stop send those left at once. A batch the server refuses is logged as a warning, never thrown; the SDK keeps its events and the next flush sends them. Its duplicate check is off, since the reports are already bounded by `ERROR_MAX_PER_SECOND` and a flush has to send all of them; each request has a time limit of 10 seconds.\n\n**The event.** `type` is `error`; `data.@error.type` is the error’s FQN and the message is filled with the masked params, with the frames of the stack. `data.@level` is `error` for a 5xx or a developer error and `warn` otherwise; the tags are the environment and `developer-error` on a developer error. `data` also carries the service, `error_status`, `correlation_id`, `trace_id`, `span_id`, `ctx_kind`, `leyyo_answered_as`, the masked params, the items of a `MultipleError` and the call fields.\n\n**Settings.** `ERROR_EXCEPTIONLESS_API_KEY` (a secret; one shorter than 10 characters is refused at start, `leyyo.error.exceptionless.short-api-key`, since the SDK would drop every event without a word), `ERROR_EXCEPTIONLESS_SERVER_URL` (`https://collector.exceptionless.io` by default; the address of a self-hosted server), `ERROR_EXCEPTIONLESS_ENVIRONMENT` (`DEPLOY_ENV` by default). A plain `http://` address off loopback is refused at start (`leyyo.core.transport.refused`) unless `ERROR_EXCEPTIONLESS_INSECURE_REASON` says why.\n\n**Tried on a real server.** The tests run against a fake Exceptionless server on a local HTTP server, and two more against a real one when its address and the sign-in of a user are set (the `ly-exceptionless` container gives them); the server makes its API keys itself, so these tests sign in and read the key of the user’s first project instead of using `ERROR_EXCEPTIONLESS_API_KEY`: a reported error shows, masked, as an error event with its type, level, status and params, and a key the server does not know is refused with `401`, logged and never thrown. Both passed on 2026-12-23 (Exceptionless 8.10.3).',
    examples: [
      {
        id: 'error-reports-exceptionless',
        title: 'The rentals service reports to Exceptionless',
        intro: 'One host and one key; the SDK is loaded only with the key.',
        source: 'error-mono workspaces/exceptionless/README.md "Setup", "Settings"',
        kind: 'code',
        code: `// src/main.ts
import { Container } from '@leyyo/core';
import { ExceptionlessHost } from '@leyyo/error-exceptionless';

const container = new Container({ classes: [ExceptionlessHost /* , HttpServerHost, ... */] });

// .env
// ERROR_EXCEPTIONLESS_API_KEY=...`,
      },
    ],
    nest: 'The `Exceptionless` instance of `@exceptionless/node`, with its plugins of Node.js, and a filter that hands it the exception; the plugins read the machine, the modules and the requests on their own.',
  },
  {
    id: 'hub',
    level: 'scale',
    label: 'The rules from the hub, while the service runs',
    summary:
      'With the area `error-reports` of `@leyyo/app-hub` the central application changes the rules of running services: during an incident a 4xx is watched for an hour, without a deploy. The area is off by default; `HUB_ERROR_REPORTS_CAN_SET_RULES=true` turns it on. The change (`error-reports.rules-changed` with `version`, `include`, `exclude`, `reason`) is signed and audited before it applies, like every area of the hub; its lists replace the configured ones until the next change, a change without lists goes back to them, and a pod asks for the current rules at start. The mandatory errors (5xx, developer errors) stay reported whatever the hub says.',
    examples: [
      {
        id: 'error-reports-hub',
        title: 'The area, next to the others',
        intro: 'One line where the application sets up its hub areas.',
        source: `${BASE} "The rules from the hub"; tests error-t19, app-t216`,
        kind: 'code',
        code: `// src/hub.ts
import { hubAreas } from '@leyyo/app-hub';
import { errorReports } from '@leyyo/error';

hubAreas.errorReports(errorReports);

// .env
// HUB_ERROR_REPORTS_CAN_SET_RULES=true`,
        result:
          'errorReports.isFromHub is true while rules of the hub apply; errorReports.rules shows the lists in force.',
      },
    ],
    nest: 'No counterpart: the SDK’s options are fixed at `Sentry.init`.',
  },
  {
    id: 'stop',
    level: 'scale',
    label: 'The stop, and a process that dies',
    summary:
      'The `@OnShutdown` hook of `ErrorReportHost` sends the reports left once, within `ERROR_FLUSH_TIMEOUT_MS` (2000) and nine tenths of the hook’s own time, whichever is shorter; a second host has nothing left to flush. A target that does not answer costs the reports left, never the stop (a warning says so). On an uncaught exception or an unhandled rejection the core waits for the target’s `flush` before the process ends, and a failed start is reported before its shutdown hooks let the target go, so the error that killed the process is the one that arrives.',
    examples: [],
    nest: '`Sentry.close()` or `flush()` called by hand in `onApplicationShutdown`; an uncaught exception is the SDK’s global handler’s.',
  },
  {
    id: 'settings',
    level: 'build',
    label: 'Settings',
    summary:
      'Of `@leyyo/error`: `ERROR_INCLUDE` and `ERROR_EXCLUDE` (names separated by `;`, empty by default; an exclusion never drops a mandatory error), `ERROR_MAX_PER_SECOND` (`10`; `0` sets no limit) and `ERROR_FLUSH_TIMEOUT_MS` (`2000`, for every target). Of `@leyyo/error-sentry`: `ERROR_SENTRY_DSN` (a secret; without it nothing goes), `ERROR_SENTRY_ENVIRONMENT` (`DEPLOY_ENV` by default), `ERROR_SENTRY_RELEASE` (`{serviceName}@{version}` by default) and `ERROR_SENTRY_INSECURE_REASON`. A driver’s keys carry its prefix under the area (`ERROR_SENTRY_*`, like `BROKER_KAFKA_*`). The environment and the release also take the names the Sentry SDKs read (`SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`) as aliases; the DSN has none, since the core refuses an alias for a secret: set `ERROR_SENTRY_DSN`. The keys of `ERROR_ELASTIC_*`, `ERROR_AIRBRAKE_*` and `ERROR_EXCEPTIONLESS_*` are in the sections of their targets above.',
    examples: [],
    nest: 'The options object of `Sentry.init`, read from `process.env` by hand.',
  },
  {
    id: 'target',
    level: 'extend',
    label: 'A target of your own',
    summary:
      'Any tracker, or an error server of your own, plugs in by implementing `ErrorReportTarget`: `name` (in log lines), `send(report)` (hands one report over; it never throws and never waits, the sending happens in the background), `flush(timeoutMs)` (waits until what was handed over is sent; `false` when the time ran out) and `close(timeoutMs)` (sends what is left and lets the target go). `new ErrorReportHost().use(target)` sets it, or a host class of the container that extends `ErrorReportHost` and calls `use` at bootstrap, as `SentryHost` does. A target takes the masked `ErrorReport` as it is and never reads the call, the error or its params again; an SDK is its own dependency, loaded with `await import(...)` only when its key is set, and never initialized globally. The first example of this page is such a target.',
    examples: [],
    nest: 'Another exception filter, or another SDK initialized next to the first.',
  },
  {
    id: 'api',
    level: 'extend',
    label: 'The names of the two packages',
    summary:
      'Of `@leyyo/error`: `errorReports` (the instance, typed `ErrorReports`) with `use(target)`, `target`, `rules`, `isFromHub`, `isChosen(name)`, `report(thrown, status?, answered?)`, `setRules(rules, change)` and `close(timeoutMs)`; `ErrorReportRules` is `{ include, exclude }` and `ErrorReportRulesChange` is `{ actor, reason? }`, who changed them, for the log line of the change (`error report rules changed`); `setRules(undefined, change)` goes back to the configured lists. `ErrorReportHost` is the host, `ErrorReport` and `ErrorReportTarget` the report and the target, `ErrorReportsConfig` the config class of the `ERROR_*` keys. Of `@leyyo/error-sentry`: `SentryHost`, `SentryConfig` (the `ERROR_SENTRY_*` keys) and `SentryTarget`, the target itself, for a host of your own: `await SentryTarget.create(options)` loads the SDK and makes the client (nothing connects there; the first event does), with `SentryTargetOptions` `{ dsn, environment, release?, serverName?, transport? }`.',
    examples: [],
    nest: 'The SDK’s API, per tracker.',
  },
  {
    id: 'core-hook',
    level: 'extend',
    label: 'Under it: `errorReportHook` of the core',
    summary:
      '`@leyyo/error` is a listener of `errorReportHook` of `@leyyo/core`, which any package may listen to; several listeners live side by side. The hook sees the errors of enrichers, of every app-wide interceptor in whatever order they were added (the 504 of an app-wide `@Timeout` too), of the handler, uncaught exceptions, unhandled rejections and failed starts; an event carries the error before and after the mappers. A listener never breaks a call: what it throws is logged and dropped, and the listeners are flushed on a fatal error. `nameMatcher` of the core is the name-pattern rule the reports share with the logger levels and the watched errors.',
    examples: [],
    nest: 'A global exception filter, which sees what reaches the filter layer: not an uncaught exception, and not a failed bootstrap.',
  },
  {
    id: 'tests',
    level: 'extend',
    label: 'In tests',
    summary:
      '`new ErrorReportHost().use(target)` with a target of the test that keeps the reports, as the examples above do; `await host.stop()` and `testResets.$testRun()` of `@leyyo/core` end a test. The Sentry target is tested through its SDK with a transport of the test (`createTransport` of `@sentry/node`, keeping the envelopes): `await new SentryHost().open({ ...host.optionsOf(dsn), transport })`; no test reaches the network.',
    examples: [],
    nest: 'The SDK mocked with the test runner, module by module.',
  },
];
