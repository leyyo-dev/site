/**
 * The page on carrying values across calls (`/carrying-values/`): the correlation id of a
 * flow and the values of the caller, from the call that starts it through outgoing HTTP calls and
 * messages, and back in log lines and error answers. Each example's code is shown as it is written
 * here and run as it is by `npm run examples:generate carry` (`commands/examples.cjs`); its outputs
 * go into `carry.generated.json`. The page draws them `natural` (`src/components/natural.ts`):
 * each `out('label', expr);` is shown as `console.log(expr);`. Each example starts from a moment of a
 * Velo developer told in its intro and shows the code where it lives in the app, with its file
 * name; the reasons behind the design are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const CARRY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'id',
    label: 'One id for the whole flow',
    summary:
      'A call starts with the correlation id its caller sent (`Correlation-Id`, read with `correlation.fromHeaders`), or with a new UUID when the caller sent none. Every transport of leyyo reads it as the call starts, so a service never writes this code; only a transport of your own does. A value that is not an id (spaces, a script, 200 characters) is never taken: the call keeps the new id it started with, because the id goes into every log line, and a caller must not be able to write into the logs through it. The header is `Correlation-Id` unless `CORRELATION_HEADER` names another (a gateway that already sends `Request-Id`); `CORRELATION=off` turns the header off, and every context still has an id for its own logs. Work that runs after its call in parts (an event of a GraphQL subscription) keeps the flow with `callRunner.run(kind, fn, { isForked: true })`: each part runs in a fork of the call’s context, with its correlation id and the caller’s values, and instances of its own.',
    examples: [
      {
        id: 'carry-id',
        title: 'The id the gateway sent, and one nobody should trust',
        intro:
          'A rider reported a failed payment, and support could only say “some time after lunch”. Since the gateway sends an id with every request and every service keeps it, the rider’s error screen shows one id that finds every line. A header that is no id is ignored.',
        kind: 'run',
        logs: false,
        code: `// what a transport does as a request comes in
import { asl, correlation } from '@leyyo/core';

function startCall(headers: Record<string, string>): void {
  asl.run('http', () => {
    const given = correlation.fromHeaders(headers);
    if (given !== undefined) asl.setCorrelationId(given); // otherwise the new UUID stays
    out('asl.correlationId', asl.correlationId);
  });
}

startCall({ 'correlation-id': 'c-7f3a91' }); // from the gateway

const forged = correlation.fromHeaders({ 'Correlation-Id': '<script>x</script>' });
out('forged', forged); // not an id: never taken`,
      },
    ],
    nest: 'No correlation id of its own: an interceptor or a middleware of your own reads a header, keeps it (nestjs-cls), checks it and writes it on.',
  },
  {
    id: 'back',
    label: 'In every log line and every error answer',
    summary:
      'Every line written in the call carries the id, and so does the answer of an error: a user who quotes it from an error message leads straight to the lines of the flow, in every service it went through. The log line needs no code for it, because the logger reads the id from the call context.',
    examples: [
      {
        id: 'carry-back',
        title: 'A rental that is not there, and the id that finds it',
        intro:
          'The app shows “Something went wrong (c-7f3a91)”. The id in the answer is the id in the log line written a moment before, so support pastes it into the log search and sees the whole request. `toErrorResult` is what a transport sends for a thrown error; its `time` is left out here, so the page stays the same on every run.',
        kind: 'run',
        code: `// src/rentals/rentals.service.ts
import { asl, logger, NotFoundError, toErrorResult } from '@leyyo/core';

function findRental(rentalId: string): never {
  logger.info('Rental looked up', { rentalId }); // carries the id with no code for it
  throw new NotFoundError(\`No rental \${rentalId}\`);
}

asl.run(
  'http',
  () => {
    try {
      findRental('r-1042');
    } catch (e) {
      const answer = toErrorResult(e as NotFoundError, asl.correlationId); // what the server sends
      Reflect.deleteProperty(answer.body as object, 'time'); // hide
      out('answer.body', answer.body);
    }
  },
  { correlationId: 'c-7f3a91' }, // the id the gateway sent
);`,
      },
    ],
    nest: 'The default exception filter answers `statusCode` and `message`; an id in it, and in every log line, is a filter and a logger setup of your own.',
  },
  {
    id: 'out',
    label: 'Into outgoing calls',
    summary:
      "An outgoing HTTP call of the same flow to a service of the same system carries the id in `Correlation-Id`, and the fields marked `propagate` in the W3C `baggage` header. The clients of leyyo (`HttpClient`, gRPC, GraphQL) write both on their own; a service never names a header. An `HttpClient` for a third party writes neither: a client without a `tokenProvider` or a `service` is `audience: 'external'` and sends nothing of the context (the id, the baggage, the deadline in `Request-Timeout`, `Via`), so a vendor never learns Velo’s ids or fields; one for a service of Velo’s own without a token says `audience: 'internal'` (the Remote client page). A `GrpcClient` has the same `audience`: `internal` for a code-first contract, `external` for a service generated from a `.proto`. That is the point: a header written by hand in each service is forgotten in one of them, and the trail ends there.",
    examples: [
      {
        id: 'carry-out',
        title: 'The shop asks billing for an invoice',
        intro:
          'Billing’s logs had their own ids, and following a request from the shop into billing meant matching times by hand. These two calls are what every client of leyyo makes before it sends a request; the shop’s code only calls the client.',
        kind: 'run',
        logs: false,
        code: `// what HttpClient does before each request of the shop
import { asl, correlation, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('CarryContext'), {
  tenant: { type: 'leyyo.core.PlainText', propagate: true, maxLength: 36 },
});

const headers: Record<string, string> = { accept: 'application/json' }; // the shop's own header
asl.run(
  'http',
  () => {
    shop.set('tenant', 'izmir');
    correlation.toHeaders(headers);
    propagation.toHeaders(headers);
  },
  { correlationId: 'c-7f3a91' },
);
out('headers', headers);`,
      },
    ],
    nest: '`HttpModule` (axios) sends what you give it: the id and other values go into every request through an interceptor of your own.',
  },
  {
    id: 'messages',
    label: 'Through messages',
    summary:
      'A message carries the id in its `correlation-id` header, and the consumer’s handler runs in a context of its own with that id, as if the call had gone on. The same holds for brokers, pub/sub, job queues and MQTT. A message is often read minutes later by another service; the id is what still ties it to the request that sent it.',
    examples: [
      {
        id: 'carry-messages',
        title: 'A returned bike, billed with the id of the return',
        intro:
          'The return happens in the shop service, the billing in another one, a message apart. The consumer’s log line carries the id of the request that published. A broker in memory stands in for Kafka here; RabbitMQ and the others behave the same.',
        kind: 'run',
        code: `// src/billing/bike-returned.listener.ts
import { asl, logger } from '@leyyo/core';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide

const broker = BrokerMemory.create('shop').configure({}).attach(); // hide
await broker.connect(); // hide

await broker.subscribe({
  topics: 'rentals.bike-returned',
  purpose: 'billing',
  handler: async () => {
    logger.info('Bike returned, billing the ride'); // the id of the return, with no code for it
  },
});

// src/rentals/returns.service.ts, in the request of the return
await asl.run('http', () => broker.publish('rentals.bike-returned', { data: { bikeId: 'b-17' } }), {
  correlationId: 'c-7f3a91',
});
await broker.drain(); // hide
await broker.close(); // hide`,
      },
    ],
    nest: 'The microservice transports of Nest carry the data of a message; an id travels only if you put it into every message and read it back in every handler.',
  },
  {
    id: 'caller',
    label: 'The caller travels too',
    summary:
      'The caller middleware (`@leyyo/caller`) reads who calls from the headers: language, browser, device, country, app, origin. Those fields are marked `propagate`, so they reach the services this call calls without a header read twice. Personal data (`ip`, `userId`, `actorId`) and the values of the token (`clientId`, `sessionId`) stay in the service that read them: personal data is never marked `propagate` (the core refuses a field marked both `pii` and `propagate`).',
    examples: [
      {
        id: 'carry-caller',
        title: 'Billing knows the rider’s language, not the rider’s address',
        intro:
          'The invoice service wanted the rider’s language and country and kept parsing the user agent again. The shop’s caller middleware already read them; marked `propagate`, they arrive with the call. The IP, the user id and the session never leave.',
        kind: 'run',
        logs: false,
        code: `// the shop: what the caller middleware set, and what HttpClient writes from it
import { asl, propagation } from '@leyyo/core';
import { caller } from '@leyyo/caller';

const headers: Record<string, string> = {};
asl.run('http', () => {
  caller.setAll({
    language: 'tr',
    browser: 'Firefox',
    country: 'TR',
    appName: 'velo-app',
    ip: '203.0.113.7', // personal data: stays here
    userId: 'u-emma-clark', // personal data: stays here
    sessionId: 's-91c2', // a value of the token: stays here
  });
  propagation.toHeaders(headers);
});

out('headers', headers);`,
      },
    ],
    nest: 'Who calls is read again in every service: each one parses the user agent and the headers on its own, or the values go along in headers of your own.',
  },
  {
    id: 'credential',
    level: 'scale',
    label: 'The caller’s token, passed on but never shown',
    summary:
      "A security scheme that verifies a caller writes the credential it sent (the raw JWT) into the context under `AUTH_TOKEN`, next to the scheme (`AUTH_SCHEME`) and the claims (`AUTH_CLAIMS`). The token is a key with `snapshot: 'mask'`: a snapshot of the context (`asl.snapshot()`, for a test or a log) shows `***`, and it is not a field of a rule set, so it never travels in the `baggage` header. Code that must call another service as the caller reads it with `callScope()?.find(AUTH_TOKEN)`: the token exchange of `@leyyo/http` (`oidcTokenExchange`) does it to trade the caller’s token for one with the audience of the target service, and keeps the exchanged ones by a hash of the token, never by the token.",
    examples: [
      {
        id: 'carry-credential',
        title: 'Calling the wallet as the rider, without the token in a log',
        intro:
          'Paying a rental calls the wallet service as the rider, so it needs the rider’s token; a debug log of the context once printed one in full. The token is read where it is needed and masked everywhere else. The first two lines are what `@Authenticate` of `@leyyo/security` does for a verified caller.',
        kind: 'run',
        logs: false,
        code: `// src/payments/wallet.client.ts
import { asl, AUTH_SCHEME, AUTH_TOKEN, callScope, propagation } from '@leyyo/core';

const headers: Record<string, string> = {};

asl.run('http', () => {
  asl.set(AUTH_SCHEME, 'jwt'); // @Authenticate, for a verified caller
  asl.set(AUTH_TOKEN, 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1LWVtbWEifQ.c2ln');

  const token = callScope()?.find(AUTH_TOKEN); // only where the call needs it
  out('authorization', \`Bearer \${token}\`);

  out('asl.snapshot().values', asl.snapshot().values); // what a debug log would show

  propagation.toHeaders(headers); // the baggage of any other call
});

out('headers', headers);`,
      },
    ],
    nest: 'The token stays in `request.headers.authorization`; passing it on means reading the request in every service that calls another, and keeping it out of the logs is up to you.',
  },
];
