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
      'A function platform has no port: it calls a handler with one request and takes one answer. To Leyyo that is one more provider of the HTTP server area, next to `node:http`, Fastify and Express: `AwsLambdaProvider` of `@leyyo/server-aws` (API Gateway REST APIs, HTTP APIs, function URLs and Application Load Balancers), `AzureFunctionsProvider` of `@leyyo/server-azure` (the v4 programming model) and `GoogleFunctionsProvider` of `@leyyo/server-gcp` (Cloud Run functions, through the Functions Framework). All three extend `HttpFunctionProvider` of `@leyyo/server`, which holds the router and answers a `FunctionRequest` with `dispatch`: the same routes, input pipeline, errors and answers as a listening server, read by the server’s own body and query readers, so a request reads the same on a pod and on a function. The controllers, DTOs, services and data sources of the application do not change; only the entry module does. The three packages are marked experimental (no stability promise yet) and serve HTTP calls themselves: a queue or a topic of the platform that calls a function goes through the trigger of its broker driver (the three trigger sections below), and a fourth provider, `FetchProvider` of `@leyyo/server-fetch`, answers a standard `Request` (its section below).',
    examples: [],
    nest: 'The NestJS application stays an Express or Fastify application and is wrapped by a separate package (`@codegenie/serverless-express`, `@fastify/aws-lambda`) that turns the event into a mock request for it; the docs show AWS Lambda only.',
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
    nest: '`serverlessExpress({ app: expressApp })` around a NestJS application created in a `bootstrap()` of your own and cached in a module variable by hand; the Lambda context is read with the wrapper’s `getCurrentInvoke()`, and putting its request id on the log lines is your code.',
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
    nest: 'The wrapper maps the event sources it knows (API Gateway v1 and v2, ALB, Lambda@Edge, VPC Lattice); any other needs a `getRequest`/`getResponse` mapping of your own.',
  },
  {
    id: 'aws-sqs',
    level: 'scale',
    label: 'Events that are not HTTP: a queue that triggers the function',
    summary:
      "The handler answers HTTP events itself and hands any other event to the first of its `triggers` whose `matches(event)` takes it; the trigger’s answer goes back to Lambda as it is, and an event no trigger takes fails the invocation with `leyyo.http.aws.unknown-event`. The messaging drivers give the triggers of their platform, so `@leyyo/server-aws` depends on none of them; a trigger is any object with `matches(event: unknown)` and `handle(event: unknown)` (`AwsLambdaTrigger`). `lambdaSqs` of `@leyyo/broker-aws` is the trigger of a function called by the SQS queue of a group: its messages go through the pushed listeners of `@leyyo/broker` (`listeners.useMode('push')`, before the start), so no consumer of the driver starts, and `lambdaSqs` reads the SNS envelope of each record and hands it to `listeners.deliver`. A function that takes only SQS events needs no server: `export const handler = lambdaSqs.handler();`, which starts the application on the first call.\n\n**The answer** is `{ batchItemFailures }`: turn on `ReportBatchItemFailures` on the event source mapping, so SQS deletes the messages handled (or moved to `<topic>.dlq`) and delivers the others again.\n\n**The order.** On a standard queue a run of records of one topic goes in one `deliver`; on a FIFO queue the records go one by one, and every record after one given back is given back untried, so a message group keeps its order.\n\n**Tries.** `single-try` by default: SQS’s `ApproximateReceiveCount` counts the tries, and once `retries + 1` are spent the message goes to `<topic>.dlq`. The wait before the next try is the queue’s visibility timeout; `retryDelayMs` of the outcome is not passed on, as a Lambda answer cannot set it per message. `retryMode: 'in-process'` tries in the invocation instead.\n\n**A body that is no SNS envelope** (raw message delivery, a message sent to the queue by hand) cannot name its topic: it is logged as a warning and given back, so the queue’s redrive policy ends it; give the queue one.\n\n**Options** (`SqsTriggerOptions`): `broker` (`main` when left out), `group` (when several pushed listeners read a topic), `retryMode`, and `settleMs`, how long the call waits for the work the listeners deferred before Lambda freezes the environment (2 seconds; `0` waits for nothing). Azure Functions and Cloud Run functions need no `triggers` option: there each trigger is a function of its own beside the HTTP function (the next two sections).",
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
    nest: 'Either a second handler written by hand on a standalone application context (no guards, pipes or interceptors there), parsing the SQS records and the SNS envelope and building `batchItemFailures` itself, or the wrapper’s `eventSourceRoutes`, which POSTs the whole event to a route of the application.',
  },
  {
    id: 'azure-service-bus',
    level: 'scale',
    label: 'Azure Functions: a Service Bus subscription that triggers a function',
    summary:
      "A function triggered by the subscription of a group takes its messages through the pushed listeners of `@leyyo/broker` (`listeners.useMode('push')`, before the start): no consumer of the driver starts, and `functionsServiceBus` of `@leyyo/broker-azure` hands each message to `listeners.deliver`. Azure Functions registers every trigger as a function of its own, so this one sits beside the HTTP function of `@leyyo/server-azure`.\n\n**The topic** is given in the options: the metadata of the trigger does not name it.\n\n**The answer.** The host completes a message when the handler returns and abandons it when it throws, so a message given back throws the error of its try (or `BrokerUnavailableError`, 503) and Service Bus delivers it again.\n\n**A batch** (`cardinality: 'many'`) goes one message at a time, in its order, and stops at the first one given back; the host abandons the whole batch then, so the messages before it come again too (at least once, as every broker delivery). Keep the default cardinality, one message per call, unless the handlers are cheap to repeat.\n\n**The body.** `dataType: 'binary'` hands it over as it was sent. Without it the host parses JSON bodies; the handler writes them back as JSON, which loses nothing but the difference between a JSON string that holds JSON (`\"123\"`) and that JSON.\n\n**Tries.** `single-try` by default; the host’s `deliveryCount` counts them, and once `retries + 1` are spent the message goes to `<topic>.dlq`. Service Bus’s own `MaxDeliveryCount` must be above `retries + 1`, or Service Bus dead-letters it first.\n\n**Options** (`ServiceBusHandlerOptions`): `topic`, `broker` (`main` when left out), `group` (when several pushed listeners read the topic), `retryMode`, and `settleMs`, how long the call waits for the work the listeners deferred (2 seconds; `0` waits for nothing). `handle(message, context, options)` delivers without starting the application.",
    examples: [
      {
        id: 'serverless-azure-service-bus',
        title: 'The invoices function, triggered by its subscription',
        intro:
          'The billing service runs on a function app; its invoice listener reads `orders.order-created`. The trigger is registered beside the HTTP function, with the subscription name the driver gives the group.',
        kind: 'code',
        source:
          'broker-mono workspaces/azure/README.md "On Azure Functions: the Service Bus trigger"; tests broker-t415, broker-t416',
        result:
          'each message of the subscription runs in the `@OnEvent` method of the topic; a handled one is completed, a failed try throws, so the host abandons the message and Service Bus delivers it again.',
        code: `// src/functions/orders-created.ts
import { app } from '@azure/functions';
import { listeners } from '@leyyo/broker';
import { BrokerAzure, functionsServiceBus } from '@leyyo/broker-azure';

listeners.useMode('push'); // before the start
app.serviceBusTopic('orders-created', {
  topicName: 'orders.order-created',
  subscriptionName: BrokerAzure.subscriptionOf('billing-service.invoices'),
  connection: 'SERVICE_BUS',
  dataType: 'binary', // the body as it was sent
  handler: functionsServiceBus.handler({ topic: 'orders.order-created' }),
});`,
      },
    ],
    nest: 'A trigger function written by hand: it creates a standalone application context, takes a service out of it, and decides itself when to throw so Service Bus delivers the message again.',
  },
  {
    id: 'gcp-pubsub',
    level: 'scale',
    label: 'Cloud Run functions: a function that Pub/Sub pushes to',
    summary:
      "A function that Pub/Sub pushes to takes its messages through the pushed listeners of `@leyyo/broker` (`listeners.useMode('push')`, before the start): no consumer of the driver starts, and `functionsPubsub` of `@leyyo/broker-gcp` hands the message to `listeners.deliver`. A CloudEvent function sits beside the HTTP function of `@leyyo/server-gcp`.\n\n**The topic** comes from the CloudEvent’s `source` (`//pubsub.googleapis.com/projects/<project>/topics/<topic>`). A route that takes the body of a push subscription itself calls `functionsPubsub.handle(body, { topic })`. An event that is no Pub/Sub push is the developer error `leyyo.broker.gcp.not-pubsub-push`.\n\n**The answer.** Pub/Sub acknowledges a push that is answered and pushes again one that fails, so a message given back throws the error of its try (or `BrokerUnavailableError`, 503).\n\n**Tries.** `single-try` by default. Pub/Sub counts the deliveries (`deliveryAttempt`) only for a subscription with a dead-letter policy; with one, once `retries + 1` are spent the message goes to `<topic>.dlq`, so keep its `maxDeliveryAttempts` above `retries + 1`. Without one every push is a first try and only Pub/Sub’s retention ends it. The wait between pushes is the subscription’s retry policy.\n\n**Options** (`PubsubHandlerOptions`): `topic`, `broker` (`main` when left out), `group` (when several pushed listeners read the topic), `retryMode`, and `settleMs`, how long the call waits for the work the listener deferred (2 seconds; `0` waits for nothing).",
    examples: [
      {
        id: 'serverless-gcp-pubsub',
        title: 'The invoices function, pushed to by Pub/Sub',
        intro:
          'The same listener on Cloud Run functions: a CloudEvent function beside the HTTP one, two lines long.',
        kind: 'code',
        source:
          'broker-mono workspaces/gcp/README.md "On Cloud Run functions: Pub/Sub push"; test broker-t417',
        result:
          'the pushed message runs in the `@OnEvent` method of the topic named by the event’s `source`; a failed try throws, so Pub/Sub pushes the message again.',
        code: `// src/index.ts
import { cloudEvent } from '@google-cloud/functions-framework';
import { listeners } from '@leyyo/broker';
import { functionsPubsub } from '@leyyo/broker-gcp';

listeners.useMode('push'); // before the start
cloudEvent('orders-created', functionsPubsub.handler());`,
      },
    ],
    nest: 'A CloudEvent function written by hand: it decodes the base64 `message.data` itself, takes a service out of a standalone application context, and throws by its own rule so Pub/Sub pushes again.',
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
    nest: '`@nestjs/azure-func-http` wraps the Express application in one function of the `function.json` model; its request for the v4 programming model has been open since July 2022.',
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
    nest: 'The NestJS docs show no Google Cloud code; the usual way is the Express instance of the application exported as the function, created once in a promise of your own.',
  },
  {
    id: 'fetch',
    level: 'build',
    label: 'A Request in, a Response out: Bun, Deno and fetch platforms',
    summary:
      '`npm install @leyyo/server-fetch @leyyo/server @leyyo/core`. `FetchProvider` of `@leyyo/server-fetch` answers a standard `Request` with the routes of `@leyyo/server` as a `Response`, with the same input pipeline, errors and answers as a listening server. It serves wherever a platform hands a `Request` to a function: Bun (`Bun.serve`), Deno (`Deno.serve`), Cloudflare Workers, Vercel and Netlify functions, and frameworks built on `fetch`. The entry module attaches the provider and hands its handler to the platform. The first call starts the application (`lifecycle.startOnce()` of `@leyyo/core`: the calls that come during the start wait for it); later calls reuse it. It passes `serverSuite` of `@leyyo/server-testing`, as every provider does. The package is marked experimental (no stability promise yet).\n\n**The peer** (`HttpRequest.peer`, what `@leyyo/caller-ip` and the trusted gateways read). A `Request` carries no address, so `.fetch({ peerOf })` tells it from the platform: Bun’s `server.requestIP(request)?.address`, Deno’s `info.remoteAddr.hostname`, the `CF-Connecting-IP` header that Cloudflare writes. Without it a request has no peer.\n\n**Deferred work** (`asl.defer`, `backgroundWork.defer`). With the platform’s `waitUntil` (the third argument of the handler, `{ waitUntil }`) it goes to the platform and the answer does not wait. Without one the answer waits for it at most `settleMs`: `0` by default, as a server that keeps running finishes it on its own; give a limit on a platform that freezes the process after the answer.\n\n**Streamed answers go out as they come** (`@EventStream`, a file a route streams), unlike on the other function platforms: the body of the `Response` is a `ReadableStream` that reads the next chunk when the platform asks for it, so a slow client holds the handler’s items back. A client that leaves cancels the body: the handler’s items stop, and the call’s signal (`ctx.signal`) aborts with `ClientGoneError`, as it does when the platform aborts `request.signal` before the answer. A failing NDJSON stream breaks the answer; an SSE stream ends with its `error` event. Other answers are whole. A header of several values (`Set-Cookie`) goes once per value.\n\n**Where it runs.** Tested on Node.js 24 (`serverSuite`), on workerd (the runtime of Cloudflare Workers, through Miniflare), on Bun 1.4 and on Deno 2.9 (2026-12-03: a query, a JSON body, a multipart upload, ETags and an endless event stream). `npm test` of the package runs workerd; `SERVER_FETCH_RUNTIMES=bun,deno npm test` adds Bun and Deno in their Docker images. The body reader and the answer of `@leyyo/server` use `node:` modules (busboy for multipart forms, zlib for compression, `node:crypto` for ETags), and so do parts of `@leyyo/core`. Bun and Deno have them; on Cloudflare Workers turn on `nodejs_compat` (`compatibility_flags = ["nodejs_compat"]` in `wrangler.toml`). A runtime without them (Vercel’s edge runtime) cannot run it. The Node.js version check of the function platforms (`leyyo.server.platform.node`) runs only on Node.js: Bun, Deno and workerd give the version of their compatibility layer.\n\n**Bundling.** wrangler bundles the application with `nodejs_compat` as it is. A bundle of your own (esbuild) leaves `node:*` external and gives the CommonJS dependencies a `require` (busboy requires `stream`), with a `createRequire` banner.\n\n**Compression and static files.** Cloudflare, Deno Deploy, Vercel and Netlify compress answers themselves, and Workers see an `Accept-Encoding` the platform rewrote; leave `compression` off there (it is off by default). Turn it on (`.http({ compression: true })`) on Bun or Deno serving clients directly. Static files (`httpStatic`) read the file system (`node:fs`); on Workers serve them from the platform’s static assets instead.\n\n**Deno** warns once that `Deno.serve` aborts `request.signal` after an answer was delivered (its legacy behavior). The provider stops listening to the signal once the answer is whole, so nothing is aborted by it; `--unstable-no-legacy-abort` turns the warning off.',
    examples: [
      {
        id: 'serverless-fetch',
        title: 'The orders API on Bun, with the address of the client',
        intro:
          'The orders API runs on Bun. The entry module attaches the fetch provider, tells it where Bun keeps the client’s address, and hands the handler to `Bun.serve`.',
        kind: 'code',
        source:
          'server-mono workspaces/fetch/README.md; tests server-t474, server-t475, server-t477, server-t478',
        result:
          'every `Request` of `Bun.serve` is answered by the routes under `/orders-api`, the first one starting the application; `request.peer` is the address Bun gives.',
        code: `// src/index.ts: the entry module
import { FetchProvider } from '@leyyo/server-fetch';
import './orders.controller.ts';

FetchProvider.create()
  .fetch({ peerOf: (request) => server.requestIP(request)?.address })
  .http({ contextPath: 'orders-api' })
  .attach();
const handler = FetchProvider.handler();
const server = Bun.serve({ port: 7200, fetch: (request) => handler(request) });

// a platform that takes a module with a fetch member instead:
// export default { fetch: FetchProvider.handler() };`,
      },
    ],
    nest: 'NestJS has two HTTP adapters, Express and Fastify, both on Node’s request and response objects; for a platform that hands over a `Request` it has no adapter of its own, so the bridge between the two is yours.',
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
    nest: 'A module-level `let server` and `server ?? (await bootstrap())` in the handler, written by hand; on a platform that sends concurrent calls to one instance, two first calls each bootstrap unless the promise is cached instead. Modules load eagerly by default; `LazyModuleLoader` loads one on demand by hand, and not its controllers.',
  },
  {
    id: 'first-minute',
    level: 'scale',
    principles: ['12f-9'],
    label: 'The first minute on one vCPU, measured against NestJS',
    summary:
      'On a function platform the first minute is the one that counts: a fresh instance wakes for a request, and the next calls come while it is still warming. The same application (a `/ping` and three areas behind luxon, stripe and exceljs) was measured on both sides in a Linux container of one vCPU with 512 MB and with 1024 MB, the shape of a small function: 20 fresh processes per cell for the waking request (from the spawn to the first answer), then a request every 100 ms for a minute (nest-vs-leyyo-mono, `workspaces/first-minute`; 2026-12-24, `@leyyo/core` 2.0.277, NestJS 12.6.3 on Express, Node.js 24.22).\n\n**As plain `node dist`, lazy wins the waking request.** With `@Lazy()` controllers Leyyo answered first in 249 to 329 ms against 555 to 618 ms of `LazyModuleLoader` on `/ping` and the two lighter areas (512 MB), and in 625 against 910 ms on the exceljs area. Eager against eager it was 1.1 s against 1.4 s, about a fifth sooner. Over the minute the lazy rows keep the lead (the time spent answering at 60 s: 520 against 794 ms on a rerun with 2.0.279).\n\n**Bundled into one file, the two sides are equal.** One file of esbuild takes the module loading away from both: 381 to 413 ms against 407 to 451 ms eager, 261 to 320 ms against 261 to 307 ms lazy; on the rerun with 2.0.279 every time of the minute is equal too. A bundle is what keeps a cold start short on either framework.\n\n**Where NestJS is ahead.** Leyyo holds 3 % to 6 % more memory (RSS) at the end of the minute on every plain row (the rerun with 2.0.279: 137 MB against 133 MB eager), outside the JavaScript heap, which is the same (45.1 MB on both). Not measured: the platform\'s own init (an AWS Lambda init phase, a SnapStart snapshot), as there was no real function account; the container ran on a developer machine that was not idle, so read the ratios, not the milliseconds. Every table, both memory limits and the runs on other versions are on the topic page "The first minute of a serverless function".',
    examples: [],
    nest: 'The same measures, on NestJS 12.6.3 on Express: eager modules, and `LazyModuleLoader` for the areas.',
  },
  {
    id: 'limits',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'What a function cannot do',
    summary:
      'A function lives for a call, and some parts of a service need a process that stays. An answer is sent whole (except by the fetch provider, which streams; its section above): a stream (`@EventStream`, a handler that returns an async iterable, a download) is read to its end within `requestTimeoutMs` and sent as one body, held in memory and bounded by the platform’s answer size (6 MB on AWS Lambda, 32 MiB on Cloud Run functions); an `@EventStream` route is warned of when it is mounted (`leyyo.http.event.stream.buffered`), and an endless one is stopped with 504 `StreamBufferTimeoutError`. Serve event streams and large files from a listening server, or hand out a signed link to the storage. There is no socket to upgrade, so WebSocket and gRPC servers stay on pods. There is no second port either: with an internal port set (`.http({ internalPort })`), a platform with one entry point (the function, edge and fetch platforms; Bun, Deno, Hono and Elysia on fetch too) answers 404 for the internal routes, the probes and metrics of `@leyyo/app-infra`, and tells the developer once (`leyyo.http.internal.port.unserved`); before `@leyyo/server` 2.0.158 the option did nothing there, and they were served to everyone. Where the platform calls the probes itself (Cloud Run), leave the internal port unset. Nothing listens between calls: a broker consumer, a queue worker or an MQTT subscription needs a long-running process; a function can still send (produce a message, add a job) from a call. A queue or a topic of the platform that calls the function is another matter: the triggers of the broker drivers take it (the trigger sections above). Timers do not run while an instance is frozen, so the loops and retries of `backgroundWork`, the scheduler’s jobs and delayed jobs must not be planned on a function’s own timers: run them on a pod, or from a platform cron through the scheduled entry point (/scheduled-entry-point/). The platforms have no `waitUntil`, and Lambda freezes the instance as soon as the handler has answered, so the providers wait for the work a call deferred (`asl.defer`, `backgroundWork.defer`) before they hand the answer over: 2 seconds by default (`SERVER_AWS_SETTLE_MS`, `SERVER_AZURE_SETTLE_MS`, `SERVER_GCP_SETTLE_MS`, or `settleMs` of the setup; `0` waits for nothing), on Lambda never past the time the invocation has left. Work slower than that is left running and no longer holds the answer: it may finish at the next call, or never. What must happen is awaited before the answer or handed to a queue or the outbox; the work after the answer page (/work-after-the-answer/) has the hosts. The platform ends an instance without a signal, so shutdown hooks are not guaranteed to run: nothing a function must keep may wait for shutdown. The three providers take HTTP calls only; an SQS, EventBridge, Service Bus or Pub/Sub trigger that calls a function directly has no handler of Leyyo’s yet. And the runtimes are Node.js: an edge runtime without Node.js (Cloudflare Workers) has no HTTP server provider yet (the edge runtimes page, /edge-runtimes/, says what runs there today).',
    examples: [],
    nest: 'The same limits hold, and the NestJS serverless page names none of them: `@nestjs/schedule` timers on an instance that is frozen between calls, a WebSocket gateway, an SSE route behind a wrapper that answers once the response has ended; no check at the start reports them.',
  },
  {
    id: 'runtimes',
    level: 'scale',
    label: 'Node.js 24 on each platform',
    summary:
      'Leyyo needs Node.js 24 or later (`engines` of every package). AWS Lambda runs it as the managed runtime `nodejs24.x`. Azure Functions 4.x runs Node.js 24 on Linux (Flex Consumption, Premium, Dedicated) and on Windows, there as a 64-bit process; the Linux Consumption plan stops at Node.js 22 and cannot run Leyyo. Cloud Run functions run it as the runtime `nodejs24` (`--runtime nodejs24`). The READMEs of the three packages carry the dates of each runtime and the day they were checked. On an older runtime the first call warns `leyyo.server.platform.node`, with the platform, its version and what it offers; the call is still answered. `@leyyo/server-aws` runs its tests on Lambda’s own Node.js 24 image through the runtime interface emulator (a route under the context path, a missing route as 404, an invalid input as 422; 2026-12-03); a real Lambda account has not run them yet. Two things that run showed. Lambda sets `TZ` in its POSIX form (`:UTC`), which `@leyyo/core` reads from 2.0.152 on; before, a function failed at its start with a time zone error, so the provider needs that version. And a function states its environment like any service: with no `DEPLOY_ENV` or `NODE_ENV` it counts as production, where a route that states no security is closed and answers 500; state the environment, or the security of the routes (`@Public` for one open on purpose). An upload kept in temp files (`@UploadStorage`) goes to the platform’s temp folder, `/tmp`, which Cloud Run functions keep in memory: there it counts against the memory of the function.',
    examples: [],
    nest: 'NestJS and the wrapper package each state their own Node.js range.',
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
