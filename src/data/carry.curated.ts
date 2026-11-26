/**
 * The page on carrying values across calls (`/carrying-values/`): the correlation id of a
 * flow and the values of the caller, from the call that starts it through outgoing HTTP calls and
 * messages, and back in log lines and error answers. Each example's code is shown as it is written
 * here and run as it is by `npm run examples:generate carry` (`commands/examples.cjs`); its outputs
 * go into `carry.generated.json`. The page draws them `natural` (`src/components/natural.ts`):
 * each `out('label', expr);` is shown as `console.log(expr);`, one scenario per example.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const CARRY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'id',
    label: 'One id for the whole flow',
    summary:
      'A call starts with the correlation id its caller sent (`Correlation-Id`, read with `correlation.fromHeaders`), or with a new UUID when the caller sent none. A value that is not an id (spaces, a script, 200 characters) is never taken: the call gets a new id, so a caller can not write into the logs through it.',
    examples: [
      {
        id: 'carry-id',
        title: 'The id the caller sent',
        intro:
          'A server reads the header as the call starts; every transport of leyyo does it the same way, so this is only written by a transport of your own.',
        kind: 'run',
        code: `import { asl, correlation } from '@leyyo/core';

const headers = { 'correlation-id': 'c-7f3a91' };

asl.run('http', () => {
  const given = correlation.fromHeaders(headers);
  if (given !== undefined) {
    asl.setCorrelationId(given);
  }
  out('correlationId', asl.correlationId);
});`,
      },
      {
        id: 'carry-id-refused',
        title: 'A header that is not an id',
        intro: 'Nothing is taken; the call keeps the new UUID it started with.',
        kind: 'run',
        code: `import { correlation } from '@leyyo/core';

const given = correlation.fromHeaders({ 'Correlation-Id': '<script>x</script>' });
out('given', given);`,
      },
    ],
    nest: 'No correlation id of its own: an interceptor or a middleware of your own reads a header, keeps it (nestjs-cls), checks it and writes it on.',
  },
  {
    id: 'back',
    label: 'In every log line and every error answer',
    summary:
      'Every line written in the call carries the id, and so does the answer of an error: a user who quotes it from an error message leads straight to the lines of the flow, in every service it went through.',
    examples: [
      {
        id: 'carry-back',
        title: 'A log line and an error answer of one call',
        intro:
          '`toErrorResult` is what a transport sends for a thrown error; its `time` is left out here, so the page does not change on every run.',
        kind: 'run',
        code: `import { asl, logger, NotFoundError, toErrorResult } from '@leyyo/core';

asl.run(
  'http',
  () => {
    logger.info('Rental looked up', { rentalId: 'r-1042' });

    const answer = toErrorResult(new NotFoundError('No rental r-1042'), asl.correlationId);
    Reflect.deleteProperty(answer.body as object, 'time'); // hide
    out('answer', answer.body);
  },
  { correlationId: 'c-7f3a91' },
);`,
      },
    ],
    nest: 'The default exception filter answers `statusCode` and `message`; an id in it, and in every log line, is a filter and a logger setup of your own.',
  },
  {
    id: 'out',
    label: 'Into outgoing calls',
    summary:
      'An outgoing HTTP call of the same flow carries the id in `Correlation-Id`, and the fields marked `propagate` in the W3C `baggage` header. The clients of leyyo (`HttpClient`, gRPC, GraphQL) write both on their own; a service never names a header.',
    examples: [
      {
        id: 'carry-out',
        title: 'The headers an HttpClient adds',
        intro: 'What every client of leyyo writes into its request, through these two calls.',
        kind: 'run',
        code: `import { asl, correlation, defineAslRules, defineNamespace, propagation } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const shop = defineAslRules<{ tenant: string }>(FQN.of('CarryContext'), {
  tenant: { type: 'leyyo.core.PlainText', propagate: true },
});

const headers: Record<string, string> = { accept: 'application/json' };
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
      'A message carries the id in its `correlation-id` header, and the consumer’s handler runs in a context of its own with that id, as if the call had gone on. The same holds for brokers, pub/sub, job queues and MQTT.',
    examples: [
      {
        id: 'carry-messages',
        title: 'Published in a call, consumed with its id',
        intro:
          'A broker in memory, as tests use it; Kafka, RabbitMQ and the others behave the same. The consumer’s log line carries the id of the call that published.',
        kind: 'run',
        code: `import { asl, logger } from '@leyyo/core';
import { BrokerMemory } from '@leyyo/broker/testing';

const broker = BrokerMemory.create('shop').configure({}).attach();
await broker.connect();

await broker.subscribe({
  topics: 'rentals.bike-returned',
  purpose: 'billing',
  handler: async () => {
    logger.info('Bike returned, billing the ride');
  },
});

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
      'The caller middleware (`@leyyo/caller`) reads who calls from the headers: language, browser, device, country, app, origin. Those fields are marked `propagate`, so they reach the services this call calls without a header read twice. Personal data (`ip`, `userId`, `actorId`) and the values of the token (`clientId`, `sessionId`) stay in the service that read them.',
    examples: [
      {
        id: 'carry-caller',
        title: 'What leaves with an outgoing call',
        intro:
          'The fields of the caller as a middleware set them, and the `baggage` header written from them.',
        kind: 'run',
        code: `import { asl, propagation } from '@leyyo/core';
import { caller } from '@leyyo/caller';

const headers: Record<string, string> = {};
asl.run('http', () => {
  caller.setAll({
    language: 'tr',
    browser: 'Firefox',
    country: 'TR',
    appName: 'velo-app',
    ip: '203.0.113.7',
    userId: 'u-emma-clark',
    sessionId: 's-91c2',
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
    level: 'expert',
    label: 'The caller’s token, passed on but never shown',
    summary:
      "A security scheme that verifies a caller writes the credential it sent (the raw JWT) into the context under `AUTH_TOKEN`, next to the scheme (`AUTH_SCHEME`) and the claims (`AUTH_CLAIMS`). The token is a key with `snapshot: 'mask'`: a snapshot of the context (`asl.snapshot()`, for a test or a log) shows `***`, and it is not a field of a rule set, so it never travels in the `baggage` header. Code that must call another service as the caller reads it with `callScope()?.find(AUTH_TOKEN)`: the token exchange of `@leyyo/http` (`oidcTokenExchange`) does it to trade the caller’s token for one with the audience of the target service, and keeps the exchanged ones by a hash of the token, never by the token.",
    examples: [
      {
        id: 'carry-credential',
        title: 'Passed on, masked, never in the headers',
        intro:
          'The first two lines are what `@Authenticate` of `@leyyo/security` does for a verified caller.',
        kind: 'run',
        logs: false,
        code: `import { asl, AUTH_SCHEME, AUTH_TOKEN, callScope, propagation } from '@leyyo/core';

const headers: Record<string, string> = {};

asl.run('http', () => {
  asl.set(AUTH_SCHEME, 'jwt');
  asl.set(AUTH_TOKEN, 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1LWVtbWEifQ.c2ln');

  const token = callScope()?.find(AUTH_TOKEN);
  out('authorization', \`Bearer \${token}\`);

  out('snapshot', asl.snapshot().values);

  propagation.toHeaders(headers);
});

out('headers', headers);`,
      },
    ],
    nest: 'The token stays in `request.headers.authorization`; passing it on means reading the request in every service that calls another, and keeping it out of the logs is up to you.',
  },
];
