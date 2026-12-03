/**
 * The serverless functions page (`/serverless-functions/`): the HTTP servers of leyyo/server-mono
 * for function platforms, `@leyyo/server-aws` (AWS Lambda), `@leyyo/server-azure` (Azure Functions)
 * and `@leyyo/server-gcp` (Cloud Run functions). What a function is to Leyyo, the entry module of
 * each platform, the shapes of the AWS events and their answers, the cold start, what a function
 * cannot do, and the Node.js runtime of each platform. The Lambda and Azure examples call the
 * handler the way the platform does, with an event built in the example (the platforms' own
 * shapes), and print its answer; each example's code is run as it is shown by
 * `node commands/examples.cjs serverless`, each in a process of its own (`isolate`), and its
 * outputs go into `serverless.generated.json`. The Cloud Run entry is shown as code
 * (`kind: 'code'`): its handler is called by the Functions Framework's own server.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The stations controller the examples serve, with its DTOs. */
const stationsOf = (): string => `const FQN = defineNamespace('velo.partners');

@Fqn(FQN.of('StationId'))
class StationIdDto {
  @Path()
  @Field('leyyo.core.Integer')
  stationId!: number;
}
@Fqn(FQN.of('Station'))
class StationDto {
  @Field('leyyo.core.Integer')
  id!: number;

  @Field('leyyo.core.Integer')
  freeBikes!: number;
}

@Controller({ path: '/stations' })
@Public() // open on purpose here; a route without security is closed in production
class StationController {
  @Get('/:stationId')
  @Input(StationIdDto)
  @Output(StationDto)
  one(input: StationIdDto): StationDto {
    return Object.assign(new StationDto(), { id: input.stationId, freeBikes: 7 });
  }
}`;

/** The same controller, hidden in the examples that only serve it. */
const hiddenStationsOf = (): string => `// hide-start
${stationsOf()}
// hide-end`;

export const SERVERLESS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'what',
    level: 'build',
    principles: ['solid-d', 'solid-l'],
    label: 'A function is one more HTTP server',
    summary:
      'A function platform has no port: it calls a handler with one request and takes one answer. To Leyyo that is one more provider of the HTTP server area, next to `node:http`, Fastify and Express: `AwsLambdaProvider` of `@leyyo/server-aws` (API Gateway REST APIs, HTTP APIs, function URLs and Application Load Balancers), `AzureFunctionsProvider` of `@leyyo/server-azure` (the v4 programming model) and `GoogleFunctionsProvider` of `@leyyo/server-gcp` (Cloud Run functions, through the Functions Framework). All three extend `HttpFunctionProvider` of `@leyyo/server`, which holds the router and answers a `FunctionRequest` with `dispatch`: the same routes, input pipeline, errors and answers as a listening server, read by the server’s own body and query readers, so a request reads the same on a pod and on a function. The controllers, DTOs, services and data sources of the application do not change; only the entry module does. The three packages are marked experimental (no stability promise yet) and serve HTTP calls only: a queue, a topic or a timer of the platform that calls a function is not taken by them (see what a function cannot do).',
    examples: [],
    nest: 'The NestJS application is built on Express or Fastify and wrapped by a package of its own (`@codegenie/serverless-express`, `@fastify/aws-lambda`) that turns an event into a fake socket request; one wrapper per platform, each with its own gaps.',
  },
  {
    id: 'aws',
    level: 'build',
    principles: ['12f-10'],
    label: 'AWS Lambda: attach, export the handler',
    summary:
      '`npm install @leyyo/server-aws @leyyo/server @leyyo/core`. The entry module imports the controllers, attaches the provider (`AwsLambdaProvider.create()` gives an `AwsLambdaSetup`: `.lambda({ correlateRequestId })` (`AwsLambdaOptions`, collected as `AwsLambdaSetupOptions`), `.http(...)` with the options every server has, `.attach()`) and exports `AwsLambdaProvider.handler()`, the function Lambda calls with an `AwsLambdaEvent` and an `AwsLambdaContext`. The handler starts the application on its first call and answers every event through the attached provider (`invoke(event, context)`), with an `AwsLambdaResult` in the shape of the event. A request without a correlation header takes the Lambda request id (`awsRequestId` of the context, else `requestContext.requestId` of the event), so the logs of the function and of API Gateway meet on one id; `correlateRequestId: false` turns that off. Base64 bodies and multipart forms are read like on a server, within `bodyLimitBytes` and `uploadLimitBytes`. The peer of the call (`HttpRequest.peer`, what the caller-address rules read) is API Gateway’s `sourceIp`, written by the platform and never by a header. An input that fails its rules, a route that does not exist and an error a handler throws are the same answers as on a pod.',
    examples: [
      {
        id: 'serverless-lambda',
        title: 'The partner API moves to a Lambda, and the controller does not notice',
        intro:
          'Partners ask for the free bikes of a station a few times an hour; a pod that waits all day for them costs more than the calls. The team moves the partner API to a Lambda behind an HTTP API. The controller is the one the pod served; the entry module is three lines. Below it the handler is called the way API Gateway calls it, with an event of payload 2.0 built by hand.',
        kind: 'run',
        logs: false,
        code: `// src/partners/station.controller.ts
import { defineNamespace, Field, Fqn, Input, lifecycle, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { AwsLambdaProvider, type AwsHttpEvent } from '@leyyo/server-aws';

${stationsOf()}

// src/lambda.ts: the entry module of the function
AwsLambdaProvider.create().http({ contextPath: 'partners-api' }).attach();
const handler = AwsLambdaProvider.handler(); // in the module: export const handler = ...

// what API Gateway (an HTTP API, payload 2.0) hands the function
const event = (rawPath: string): AwsHttpEvent => ({
  version: '2.0',
  rawPath,
  headers: { accept: 'application/json' },
  requestContext: { requestId: 'gw-1', http: { method: 'GET', sourceIp: '203.0.113.9' } },
});

const found = await handler(event('/partners-api/stations/12'), { awsRequestId: 'req-1' });
out('station 12', { statusCode: found.statusCode, body: JSON.parse(found.body), isBase64Encoded: found.isBase64Encoded });
out('its headers', found.headers);

// the same answers as on a pod: an input that fails its rule, a route that does not exist
const wrong = await handler(event('/partners-api/stations/twelve'), { awsRequestId: 'req-2' });
out('not a number', { statusCode: wrong.statusCode, name: JSON.parse(wrong.body).name });
const missing = await handler(event('/partners-api/bikes'), { awsRequestId: 'req-3' });
out('no such route', { statusCode: missing.statusCode, name: JSON.parse(missing.body).name });
await lifecycle.stop(); // hide`,
      },
    ],
    nest: '`serverlessExpress({ app: expressApp })` around a NestJS application created in a `bootstrap()` of your own and cached in a module variable by hand; the request id of Lambda reaches the logs only if you copy it.',
  },
  {
    id: 'aws-events',
    level: 'scale',
    label: 'The AWS events and the shape of their answers',
    summary:
      "Lambda is called by four front ends with two event shapes, and the provider tells them apart by the event itself. An HTTP API and a function URL send payload 2.0 (`AwsHttpEvent`: `version`, `rawPath`, `rawQueryString`, `cookies`, `requestContext.http`); a REST API and an Application Load Balancer send payload 1.0 (`AwsRestEvent`: `httpMethod`, `path`, `queryStringParameters`, with `requestContext.elb` on an ALB). The answer follows the event. Payload 2.0 gets `statusCode`, `headers`, `body`, `isBase64Encoded` and the cookies a handler set in `cookies`, one each. A REST API gets `headers`, or `multiValueHeaders` when a header goes out more than once (`Set-Cookie`). An ALB also gets its status text (`statusDescription: '200 OK'`) and, when multi-value headers are on in the target group (the event then has `multiValueHeaders`), every header as a list; without them a header goes out once, so only the last cookie is sent: turn them on for an ALB that serves cookies. An ALB sends its query still URL-encoded, which the provider decodes (a part that is not valid percent-encoding is 400 `leyyo.http.InvalidPathError`); API Gateway decodes it itself. An ALB event has no `sourceIp`, so there the peer is the right-most `X-Forwarded-For` entry, which the load balancer appends in its default `append` mode. Bytes (a file, an image) go out as base64 with `isBase64Encoded: true`, which the front end turns back into the file.",
    examples: [
      {
        id: 'serverless-aws-shapes',
        title: 'The same function behind a REST API and a load balancer',
        intro:
          'The internal tools reach the partner function through an Application Load Balancer, and an older client still uses a REST API stage. Nobody writes a second handler: the event says who is asking, and the answer takes its shape.',
        kind: 'run',
        logs: false,
        code: `// src/lambda.ts
import { defineNamespace, Field, Fqn, Input, lifecycle, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { AwsLambdaProvider, type AwsRestEvent } from '@leyyo/server-aws';

${hiddenStationsOf()}
AwsLambdaProvider.create().http({ contextPath: 'partners-api' }).attach();
const handler = AwsLambdaProvider.handler();

// a REST API (payload 1.0): the answer has plain headers
const rest: AwsRestEvent = {
  httpMethod: 'GET',
  path: '/partners-api/stations/12',
  headers: { 'Correlation-Id': 'tools-41' },
  requestContext: { requestId: 'gw-7', identity: { sourceIp: '203.0.113.9' } },
};
const fromRest = await handler(rest);
out('REST API', Object.keys(fromRest));
out('the correlation id it came with', fromRest.headers?.['Correlation-Id']);

// an Application Load Balancer with multi-value headers on: a status text, every header a list
const alb: AwsRestEvent = {
  httpMethod: 'GET',
  path: '/partners-api/stations/12',
  multiValueHeaders: { 'x-forwarded-for': ['198.51.100.7'] },
  requestContext: { elb: { targetGroupArn: 'arn:aws:elasticloadbalancing:eu-central-1:1:targetgroup/partners/1' } },
};
const fromAlb = await handler(alb, { awsRequestId: 'req-9' });
out('ALB', Object.keys(fromAlb));
out('statusDescription', fromAlb.statusDescription);
out('Content-Type', fromAlb.multiValueHeaders?.['Content-Type']);

const lost = await handler({ ...alb, path: '/partners-api/bikes' });
out('a route that does not exist, on the ALB', lost.statusDescription);
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'The wrapper package guesses the event source; a new front end (a function URL, an ALB with multi-value headers) waits for the wrapper to learn it.',
  },
  {
    id: 'aws-sqs',
    level: 'scale',
    label: 'Events that are not HTTP: a queue that triggers the function',
    summary:
      "The handler answers HTTP events itself and hands any other event to the first of its `triggers` whose `matches(event)` takes it; the trigger’s answer goes back to Lambda as it is, and an event no trigger takes fails the invocation with `leyyo.http.aws.unknown-event`. The messaging drivers give the triggers of their platform, so `@leyyo/server-aws` depends on none of them; a trigger is any object with `matches(event: unknown)` and `handle(event: unknown)` (`AwsLambdaTrigger`). `lambdaSqs` of `@leyyo/broker-aws` is the trigger of a function called by the SQS queue of a group: its messages go through the pushed listeners of `@leyyo/broker` (`listeners.useMode('push')`, before the start), so no consumer of the driver starts, and `lambdaSqs` reads the SNS envelope of each record and hands it to `listeners.deliver`. A function that takes only SQS events needs no server: `export const handler = lambdaSqs.handler();`, which starts the application on the first call.\n\n**The answer** is `{ batchItemFailures }`: turn on `ReportBatchItemFailures` on the event source mapping, so SQS deletes the messages handled (or moved to `<topic>.dlq`) and delivers the others again.\n\n**The order.** On a standard queue a run of records of one topic goes in one `deliver`; on a FIFO queue the records go one by one, and every record after one given back is given back untried, so a message group keeps its order.\n\n**Tries.** `single-try` by default: SQS’s `ApproximateReceiveCount` counts the tries, and once `retries + 1` are spent the message goes to `<topic>.dlq`. The wait before the next try is the queue’s visibility timeout; `retryDelayMs` of the outcome is not passed on, as a Lambda answer cannot set it per message. `retryMode: 'in-process'` tries in the invocation instead.\n\n**A body that is no SNS envelope** (raw message delivery, a message sent to the queue by hand) cannot name its topic: it is logged as a warning and given back, so the queue’s redrive policy ends it; give the queue one.\n\n**Options** (`SqsTriggerOptions`): `broker` (`main` when left out), `group` (when several pushed listeners read a topic), `retryMode`, and `settleMs`, how long the call waits for the work the listeners deferred before Lambda freezes the environment (2 seconds; `0` waits for nothing). The triggers of Azure Service Bus and of a Pub/Sub push subscription are not built yet.",
    examples: [
      {
        id: 'serverless-aws-sqs',
        title: 'One function for the HTTP calls and for the queue',
        intro:
          'The orders function answers its HTTP API and is also triggered by the SQS queue of its listeners. One handler takes both: the HTTP events itself, the SQS batches through the trigger of the broker driver.',
        kind: 'code',
        source:
          'server-mono workspaces/aws/README.md "Events that are not HTTP" (test server-t473); broker-mono workspaces/aws/README.md "On AWS Lambda: the SQS trigger" (tests broker-t413, broker-t414)',
        result:
          'an HTTP event is answered as before; an SQS batch runs each record in the `@OnEvent` method of its topic and answers `{ batchItemFailures }` with the records to deliver again.',
        code: `// src/index.ts: the entry module of the function
import { listeners } from '@leyyo/broker';
import { lambdaSqs } from '@leyyo/broker-aws';
import { AwsLambdaProvider } from '@leyyo/server-aws';

listeners.useMode('push'); // before the start
AwsLambdaProvider.create().http({ contextPath: 'orders-api' }).attach();
export const handler = AwsLambdaProvider.handler({ triggers: [lambdaSqs.trigger()] });`,
      },
    ],
    nest: 'A second handler written by hand for the queue: it parses the SQS records and the SNS envelope itself, calls a service taken out of the application context, and builds `batchItemFailures` by hand.',
  },
  {
    id: 'azure',
    level: 'build',
    label: 'Azure Functions: one function for every route',
    summary:
      "`npm install @leyyo/server-azure @leyyo/server @leyyo/common-http @leyyo/core`. The entry module attaches the provider (`AzureFunctionsProvider.create()` gives an `AzureFunctionsSetup`: `.functions({ correlateInvocationId })` (`AzureFunctionsOptions`, collected as `AzureFunctionsSetupOptions`), `.http(...)`, `.attach()`) and calls `AzureFunctionsProvider.register()`, which registers one HTTP function with the v4 programming model: `leyyo-http`, every method, every path (`route: '{*path}'`), anonymous; `register('name', { authLevel: 'function' })` (`AzureRegisterOptions`) names it and asks for a function key. The path of a request comes from that catch-all parameter, so `routePrefix` of `host.json` (`api` by default) only moves the address, `https://<app>.azurewebsites.net/api/partners-api/stations/12`; `\"routePrefix\": \"\"` removes it. A request without a correlation header takes the invocation id. The body is read as a stream, so a body over the limit is refused as it comes, never after it was read whole. Cookies go out through Azure’s own `cookies`, one each; Azure has no `Priority` and `Partitioned` there, so those two attributes are left out. Azure hands over no socket: the peer is the right-most `X-Forwarded-For` entry without its port, which the front end of App Service appends. `azureFunctions` is the `@azure/functions` library the package installs; an application takes it from there and never installs it itself.",
    examples: [
      {
        id: 'serverless-azure',
        title: 'The same stations on a function app',
        intro:
          'The city of Rotterdam runs on Azure and wants the partner API in its own subscription. The entry module differs in two lines. `register()` needs the Functions host, so the example takes the same handler from `handler()` and calls it the way the host does, with an `HttpRequest` and an `InvocationContext` of `@azure/functions`.',
        kind: 'run',
        logs: false,
        code: `// src/functions/http.ts: the entry module of the function app
import { defineNamespace, Field, Fqn, Input, lifecycle, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { AzureFunctionsProvider, azureFunctions } from '@leyyo/server-azure';

${hiddenStationsOf()}
AzureFunctionsProvider.create().http({ contextPath: 'partners-api' }).attach();
// in the function app: AzureFunctionsProvider.register(); // 'leyyo-http', every method and path
const handler = AzureFunctionsProvider.handler();

const request = new azureFunctions.HttpRequest({
  method: 'GET',
  url: 'https://velo-partners.azurewebsites.net/api/partners-api/stations/12',
  params: { path: 'partners-api/stations/12' }, // the catch-all parameter: the path below routePrefix
});
const answer = await handler(request, new azureFunctions.InvocationContext({ invocationId: 'inv-1' }));
out('answer', { status: answer.status, body: JSON.parse(answer.body as string) });
out('Correlation-Id', (answer.headers as Record<string, string>)['Correlation-Id']);
await lifecycle.stop(); // hide`,
      },
    ],
    nest: '`@nestjs/azure-func-http` wraps the Express application in one function; it follows the older programming model and its own release pace.',
  },
  {
    id: 'gcp',
    level: 'build',
    label: 'Cloud Run functions: register with the Functions Framework',
    summary:
      '`npm install @leyyo/server-gcp @leyyo/server @leyyo/common-http @leyyo/core`. The entry module attaches the provider (`GoogleFunctionsProvider.create()` gives a `GoogleFunctionsSetup`: `.functions({ correlateTraceId })` (`GoogleFunctionsOptions`, collected as `GoogleFunctionsSetupOptions`), `.http(...)`, `.attach()`) and calls `GoogleFunctionsProvider.register()`, which registers `leyyo-http` with the Functions Framework; the deployment names it as its entry point. A request without a correlation header takes the Cloud Trace id of `traceparent` or `X-Cloud-Trace-Context`, else the execution id. The Functions Framework parses the body before the function sees it; Leyyo reads it again from its raw bytes within its own limits, so every body gets the same answers as on the other providers and never the framework’s HTML error page: broken JSON is 400 `InvalidBodyError`, a top-level JSON value is accepted, a body in a charset or content encoding the framework does not know is read by Leyyo from the request. The framework turns on Express’s `trust proxy`, so its `req.ip` is the left-most `X-Forwarded-For` entry, which the client chooses: it stays in `HttpRequest.ip` for the logs, and the peer is the right-most entry, which Google’s front end appends. `functionsFramework` is the `@google-cloud/functions-framework` library the package installs. A Cloud Run service (a container) is not a function and needs none of this: `@leyyo/server-node`, Express or Fastify run there as they are, with the container port set to 8040.',
    examples: [
      {
        id: 'serverless-gcp',
        title: 'The reports function on Cloud Run functions',
        intro:
          'The nightly partner report is asked for once a day; it runs as a Cloud Run function. The entry module and the command that deploys it.',
        kind: 'code',
        source: 'server-mono workspaces/gcp/README.md; test server-t271',
        result:
          'the Functions Framework listens and hands every request to `leyyo-http`; the first one starts the application, and `GET /partners-api/stations/12` answers as on a pod, with the trace id of the request as its correlation id.',
        code: `// src/index.ts: the entry module of the function
import { GoogleFunctionsProvider } from '@leyyo/server-gcp';
import './partners/station.controller.ts';

GoogleFunctionsProvider.create().http({ contextPath: 'partners-api' }).attach();
GoogleFunctionsProvider.register(); // 'leyyo-http'

// gcloud functions deploy partners-api --gen2 --runtime nodejs24 --trigger-http \\
//   --entry-point leyyo-http --region europe-west4`,
      },
    ],
    nest: 'The Express instance of the NestJS application exported as the function, created in a promise of your own; the framework’s body parsers run before Nest, with their own error pages.',
  },
  {
    id: 'cold-start',
    level: 'scale',
    principles: ['12f-9'],
    label: 'The cold start: once, shared, and as small as the first call needs',
    summary:
      'Attaching the provider starts nothing. The first call of a fresh instance starts the application (`startFunction()` of `@leyyo/server`: config, bootstrap, the routes); calls that arrive while it starts wait for the same start, and later calls find it running and go straight to their route. A start that fails is not kept: the call fails and the next one tries again, so one bad moment of a dependency does not leave a broken instance behind. Every call of a function writes two values into its context, named after the OpenTelemetry conventions: `faasCall.invocationId` (`faas.invocation_id`) and `faasCall.isColdStart` (`faas.coldstart`), true for the first call an instance answers, so a slow call in the logs or the traces says whether it paid for the start. What keeps the start short is what the platform does everywhere: a data source opens on its first statement, not at the start, unless it is marked eager, so a call that reads no database opens none (the SQL page has `eager`); a controller marked `@Lazy()` is not imported until a call asks for one of its routes (the lazy loading page); an optional connection never stops the start. The start itself is the same code as on a pod, so the config it checks and the developer errors it throws are the same too; a function that cannot start says why in its first log lines. An entry written by hand (the `fetch` or `scheduled` of an edge Worker) calls `lifecycle.startOnce()` of `@leyyo/core` on every invocation: it starts the application unless it started or is starting, the calls that come during the cold start wait for the same start, and a failed start answers its error to every later call. A platform that runs an older Node.js than Leyyo needs is warned of once, at the first call (`leyyo.server.platform.node`, `nodeRuntime` of `@leyyo/server`), naming the platform and its version; nothing is stopped.',
    examples: [
      {
        id: 'serverless-cold-start',
        title: 'Three riders hit a fresh instance at once',
        intro:
          'After a quiet night the first three calls arrive together on a new instance. The team feared three starts, or two calls answered by a half-started application. All three wait for the one start, and the handler says what its call saw.',
        kind: 'run',
        logs: false,
        code: `// src/partners/station.controller.ts
import { defineNamespace, Field, Fqn, lifecycle, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, faasCall } from '@leyyo/server';
import { AwsLambdaProvider, type AwsHttpEvent } from '@leyyo/server-aws';

const FQN = defineNamespace('velo.partners');

@Fqn(FQN.of('Call'))
class CallDto {
  @Field('leyyo.core.PlainText')
  invocation!: string;

  @Field('boolean')
  isColdStart!: boolean;
}

@Controller({ path: '/calls' })
@Public() // open on purpose here
class CallController {
  @Get()
  @Output(CallDto)
  one(): CallDto {
    return Object.assign(new CallDto(), { invocation: faasCall.invocationId, isColdStart: faasCall.isColdStart });
  }
}

// src/lambda.ts
AwsLambdaProvider.create().http({ contextPath: 'partners-api' }).attach();
const handler = AwsLambdaProvider.handler();
out('after attach', lifecycle.state); // nothing started yet

const event: AwsHttpEvent = { version: '2.0', rawPath: '/partners-api/calls', requestContext: { http: { method: 'GET' } } };
const call = async (awsRequestId: string): Promise<unknown> => JSON.parse((await handler(event, { awsRequestId })).body);

// three calls at once on a fresh instance: they wait for one start, and one of them is the cold one
const first = await Promise.all([call('req-1'), call('req-2'), call('req-3')]);
out('state', lifecycle.state);
out('the three calls', first);

// a later call on the warm instance goes straight to its route
out('a later call', await call('req-4'));
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'A module-level `let cachedServer` and an `if (!cachedServer)` in the handler, written by hand; two calls that arrive during the first bootstrap each start one unless the promise is cached too, and every module of the application is built at the start whether the call needs it or not.',
  },
  {
    id: 'limits',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'What a function cannot do',
    summary:
      'A function lives for a call, and some parts of a service need a process that stays. An answer is sent whole: a stream (`@EventStream`, a handler that returns an async iterable, a download) is read to its end within `requestTimeoutMs` and sent as one body, held in memory and bounded by the platform’s answer size (6 MB on AWS Lambda, 32 MiB on Cloud Run functions); an `@EventStream` route is warned of when it is mounted (`leyyo.http.event.stream.buffered`), and an endless one is stopped with 504 `StreamBufferTimeoutError`. Serve event streams and large files from a listening server, or hand out a signed link to the storage. There is no socket to upgrade, so WebSocket and gRPC servers stay on pods. Nothing listens between calls: a broker consumer, a queue worker or an MQTT subscription needs a long-running process; a function can still send (produce a message, add a job) from a call. Timers do not run while an instance is frozen, so the loops and retries of `backgroundWork`, the scheduler’s jobs and delayed jobs must not be planned on a function’s own timers: run them on a pod, or from a platform cron through the scheduled entry point (/scheduled-entry-point/). The platforms have no `waitUntil`, and Lambda freezes the instance as soon as the handler has answered, so the providers wait for the work a call deferred (`asl.defer`, `backgroundWork.defer`) before they hand the answer over: 2 seconds by default (`SERVER_AWS_SETTLE_MS`, `SERVER_AZURE_SETTLE_MS`, `SERVER_GCP_SETTLE_MS`, or `settleMs` of the setup; `0` waits for nothing), on Lambda never past the time the invocation has left. Work slower than that is left running and no longer holds the answer: it may finish at the next call, or never. What must happen is awaited before the answer or handed to a queue or the outbox; the work after the answer page (/work-after-the-answer/) has the hosts. The platform ends an instance without a signal, so shutdown hooks are not guaranteed to run: nothing a function must keep may wait for shutdown. The three providers take HTTP calls only; an SQS, EventBridge, Service Bus or Pub/Sub trigger that calls a function directly has no handler of Leyyo’s yet. And the runtimes are Node.js: an edge runtime without Node.js (Cloudflare Workers) has no HTTP server provider yet (the edge runtimes page, /edge-runtimes/, says what runs there today).',
    examples: [],
    nest: 'The same limits, found one by one in production: `@nestjs/schedule` timers that never fire on a frozen instance, a WebSocket gateway that never connects, an SSE route that hangs until the gateway times out; nothing warns of them at start.',
  },
  {
    id: 'runtimes',
    level: 'scale',
    label: 'Node.js 24 on each platform',
    summary:
      'Leyyo needs Node.js 24 or later (`engines` of every package). AWS Lambda runs it as the managed runtime `nodejs24.x`. Azure Functions 4.x runs Node.js 24 on Linux (Flex Consumption, Premium, Dedicated) and on Windows, there as a 64-bit process; the Linux Consumption plan stops at Node.js 22 and cannot run Leyyo. Cloud Run functions run it as the runtime `nodejs24` (`--runtime nodejs24`). The READMEs of the three packages carry the dates of each runtime and the day they were checked. On an older runtime the first call warns `leyyo.server.platform.node`, with the platform, its version and what it offers; the call is still answered. `@leyyo/server-aws` runs its tests on Lambda’s own Node.js 24 image through the runtime interface emulator (a route under the context path, a missing route as 404, an invalid input as 422; 2026-12-03); a real Lambda account has not run them yet. Two things that run showed. Lambda sets `TZ` in its POSIX form (`:UTC`), which `@leyyo/core` reads from 2.0.152 on; before, a function failed at its start with a time zone error, so the provider needs that version. And a function states its environment like any service: with no `DEPLOY_ENV` or `NODE_ENV` it counts as production, where a route that states no security is closed and answers 500; state the environment, or the security of the routes (`@Public` for one open on purpose). An upload kept in temp files (`@UploadStorage`) goes to the platform’s temp folder, `/tmp`, which Cloud Run functions keep in memory: there it counts against the memory of the function.',
    examples: [],
    nest: 'The runtime is picked for NestJS and for the wrapper package apiece; nothing warns when the platform runs an older one than the code was built for.',
  },
];

/** The platforms, for the table of the page. */
export const SERVERLESS_PLATFORMS: readonly {
  platform: string;
  provider: string;
  calledBy: string;
  entry: string;
}[] = [
  {
    platform: 'AWS Lambda',
    provider: '`@leyyo/server-aws`, `AwsLambdaProvider`',
    calledBy:
      'API Gateway REST APIs (payload 1.0), HTTP APIs and function URLs (payload 2.0), Application Load Balancers',
    entry: 'exports `AwsLambdaProvider.handler()`',
  },
  {
    platform: 'Azure Functions',
    provider: '`@leyyo/server-azure`, `AzureFunctionsProvider`',
    calledBy: 'the HTTP trigger of the v4 programming model, one function for every path',
    entry: 'calls `AzureFunctionsProvider.register()`',
  },
  {
    platform: 'Cloud Run functions',
    provider: '`@leyyo/server-gcp`, `GoogleFunctionsProvider`',
    calledBy: 'the Functions Framework (Cloud Functions 2nd gen), an HTTP function',
    entry: 'calls `GoogleFunctionsProvider.register()`',
  },
];
