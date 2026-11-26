/**
 * The remote client page (`/remote-client/`), in four parts: `HttpClient` and `@Remote` of
 * `@leyyo/http` (leyyo/http-mono) seen from the requests they send and the errors they give back,
 * retries and the circuit, what a client refuses, a third party, the token (client credentials and
 * the token exchange), signing calls to a cloud API, durations and metrics, setting up a provider,
 * bulk calls, and a provider of your own. The network is
 * `FakeHttpClientProvider` of `@leyyo/http/testing`, which keeps every request and answers what
 * the example tells it. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate remote` (`commands/examples.cjs`); its outputs go into
 * `remote.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const REMOTE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'client',
    level: 'beginner',
    label: 'A client for one service',
    summary:
      '`HttpClient` sends one target service its requests through the provider the application attached (axios, undici, got, ky, superagent or fetch; they behave the same). It adds what the call needs on its own: the correlation id of the call, the token of `tokenProvider`, the fields of the context marked `propagate` in `baggage`; setting them by hand is a developer error, and a client for a third party turns them off. Redirects are never followed, so the token never reaches another host; every request has a time limit and a largest answer.',
    examples: [
      {
        id: 'remote-client',
        title: 'The catalog asked from inside a call',
        intro: '`fake.sent` is what went on the wire.',
        kind: 'run',
        logs: false,
        code: `import { asl, callRunner } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

const fake = FakeHttpClientProvider.create().client({ timeoutMs: 1000 }).attach();
fake.replies = [FakeHttpClientProvider.reply(200, [{ id: 'b-17', model: 'Trail Blazer' }])];

const catalog = new HttpClient({
  baseUrl: 'http://catalog.velo.internal/catalog-api',
  tokenProvider: () => 'eyJ-service-token',
});

const answer = await callRunner.run('http', async () => {
  asl.setCorrelationId('c-7f3a91');
  return catalog.get('/bikes', { query: { city: ['izmir', 'berlin'], kind: undefined } });
});
out('what was sent', { method: fake.sent[0]?.method, url: fake.sent[0]?.url, headers: fake.sent[0]?.headers });
out('the answer', { status: answer.status, body: answer.body });`,
      },
    ],
    nest: '`HttpService` of `@nestjs/axios`: the correlation id, the token and the time limit are interceptors of your own, and redirects are followed by default, with the headers.',
  },
  {
    id: 'errors',
    level: 'expert',
    label: 'Errors come back as their class',
    summary:
      'An error status is an error of the caller’s own: the error the other service threw, revived as its class when the caller knows it, else the class of the status (`NotFoundError` for a 404). No answer in time is `HttpClientTimeoutError` (504), a server that can not be reached `HttpClientNetworkError` (502); the body of an error answer goes to `sensitive`, never into a log line. A `GET` is tried again on 502, 503 and 504 when the client says so.',
    examples: [
      {
        id: 'remote-errors',
        title: 'Four answers of the rentals service',
        intro: 'The shop knows `BikeTakenError`, as the rentals service shares its types.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

const FQN = defineNamespace('velo.shop');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken' })
class BikeTakenError extends ConflictError {}

// The fake attached in the first example; an application attaches one provider.
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [
  FakeHttpClientProvider.reply(404, { name: 'leyyo.core.NotFoundError', message: 'No rental r-9', params: {} }),
  FakeHttpClientProvider.reply(409, { name: 'velo.shop.BikeTakenError', message: 'Bike b-17 is taken', params: { bikeId: 'b-17' } }),
  FakeHttpClientProvider.reply(503, ''),
  FakeHttpClientProvider.reply(200, { id: 'r-1' }),
];
const rentals = new HttpClient({ baseUrl: 'http://rentals.velo.internal/rentals-api' });

const result: Record<string, unknown> = {};
for (const label of ['a 404', 'a known error', 'a 503, then a 200 on the second try']) {
  const before = fake.sent.length;
  try {
    const answer = await rentals.get('/rentals/x', label.startsWith('a 503') ? { retry: { times: 1, delayMs: 1 } } : {});
    result[label] = { status: answer.status, tries: fake.sent.length - before };
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    result[label] = {
      class: error.constructor.name,
      isBikeTaken: error instanceof BikeTakenError,
      status: error.params['$status'],
    };
  }
}
out('the outcomes', result);`,
      },
    ],
    nest: 'An `AxiosError` with the status and the body: turning it back into an exception class is code of your own.',
  },
  {
    id: 'contract',
    principles: ['single-source'],
    level: 'beginner',
    label: 'A contract as a client: @Remote',
    summary:
      'A service with a contract (`@HttpApi` of `@leyyo/common-http`) is called through it: `@Remote` makes a class that extends the contract send every route as a request, with each field where its source says (path, query, header, body, a multipart form), and answer the route’s `@Output` type, cast and checked. `@Timeout`, `@Retry` and `@Duration` of a route win over the client; `baseUrl` may be read from the config at the first call.',
    examples: [
      {
        id: 'remote-contract',
        title: 'The bikes contract, called',
        intro: 'The answer’s `since` comes as text and is a `Date` in the result.',
        kind: 'run',
        logs: false,
        code: `import { Container, Field, Input, Output, provider } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Query } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

class BikeQuery {
  @Path() @Field('leyyo.core.PlainText') bikeId!: string;
  @Query() @Field("'EUR' | 'TRY' | undefined") currency?: 'EUR' | 'TRY';
}
class BikeDto {
  @Field('leyyo.core.PlainText') model!: string;
  @Field('date') since!: Date;
}

@HttpApi('/bikes')
class BikeApi {
  @Get('/:bikeId')
  @Input(BikeQuery)
  @Output(BikeDto)
  one(input: BikeQuery): Promise<BikeDto> {
    return contract(input);
  }
}

@Remote({ baseUrl: 'http://rentals.velo.internal/rentals-api', timeoutMs: 1000 })
class BikeRemote extends BikeApi {}

const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(200, { model: 'Trail Blazer', since: '2024-05-01T00:00:00Z' })];

const bikes = new Container({ classes: [BikeRemote] }).get(BikeRemote);
const bike = await bikes.one(Object.assign(new BikeQuery(), { bikeId: 'b-17', currency: 'TRY' }));
out('the request', { method: fake.sent[0]?.method, url: fake.sent[0]?.url });
out('the result', { isBikeDto: bike instanceof BikeDto, model: bike.model, sinceIsDate: bike.since instanceof Date });`,
      },
    ],
    nest: 'No client from a controller: an OpenAPI generator writes one from the document, or the calls are written by hand.',
  },
  {
    id: 'retry',
    principles: ['retry-backoff', 'circuit-breaker'],
    level: 'expert',
    label: 'Trying again, and a circuit that opens',
    summary:
      "A request that did not reach the service, got no answer in time, or got a 502, 503 or 504 is tried again when the client says so (`retry: { times }`), only for methods that change nothing when they arrive twice (`GET`, `HEAD`, `PUT`, `DELETE`, `OPTIONS`); a `POST` is tried again only when its `methods` name it, because the service makes it safe (an idempotency key); on a remote, `@Retry` of a route wins over the `retry` of `@Remote`, and a `@Retry` on a `POST` or `PATCH` that does not name its method fails the start (`leyyo.http.remote.unsafe-retry`). An `@EventStream` route of a remote connects again when its stream breaks, with the last id in `Last-Event-ID`, up to 5 times in a row (`@Retry` sets the times and the delay), on the same terms: a `GET` stream connects again by default, a `POST` or `PATCH` stream is sent once (since 2.0.30 of `@leyyo/http`), because connecting again would send it again, unless its `@Retry` names the method (`@Retry({ times: 5, methods: ['POST'] })`). The waits grow with full jitter, so clients that failed together do not come back together, and a `Retry-After` of the answer is waited as it is. A `circuit` stops calling a service that keeps failing: after too many failures in its window the next calls fail at once with `CircuitOpenError` (503) for `openMs`, then a few trial calls close it again; a 4xx never counts as a failure.",
    examples: [
      {
        id: 'remote-retry',
        title: 'The stock service, while it restarts',
        intro:
          'The fake answers what the example tells it; `tries` counts the requests that went out.',
        kind: 'run',
        logs: false,
        code: `import { provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

const fake = provider.get(FakeHttpClientProvider); // the provider the page attached
const reply = FakeHttpClientProvider.reply;

const stock = new HttpClient({ baseUrl: 'http://stock.velo.internal', timeoutMs: 1000, retry: { times: 2, delayMs: 1 } });
fake.sent.length = 0;
fake.replies = [reply(503), reply(503), reply(200, { bikeId: 'b-17', inStock: 4 })];
const answer = await stock.get('/bikes/b-17/stock');
out('a GET, tried again', { status: answer.status, body: answer.body, tries: fake.sent.length });

fake.sent.length = 0;
fake.replies = [reply(503)];
try {
  await stock.post('/reservations', { bikeId: 'b-17' });
} catch (e) {
  out('a POST, sent once', { error: (e as Error).name, tries: fake.sent.length });
}

const pricing = new HttpClient({
  baseUrl: 'http://pricing.velo.internal',
  name: 'pricing',
  timeoutMs: 1000,
  circuit: { failureRate: 0.5, windowSize: 4, minimumCalls: 4, openMs: 30_000 },
});
fake.sent.length = 0;
fake.replies = [];
fake.answer = () => reply(503);
const errors: string[] = [];
for (let call = 1; call <= 8; call++) {
  try {
    await pricing.get('/prices/b-17');
  } catch (e) {
    errors.push((e as Error).name);
  }
}
fake.answer = () => reply(200);
out('eight calls to a failing service', { errors, reachedTheService: fake.sent.length });`,
      },
    ],
    nest: 'axios-retry or a retry of your own around each call, and a circuit breaker library (opossum) wired by hand per client.',
  },
  {
    id: 'limits',
    principles: ['timeouts'],
    level: 'expert',
    label: 'What a client refuses to do',
    summary:
      'Some defaults keep a service safe from the services it calls. Redirects are never followed, by any provider: a 3xx is the answer, so the token, the correlation id and the context never reach a host the caller did not name. An answer is read up to `maxResponseBytes` (10 MiB by default), so one huge body can not fill the memory; past it the call fails with `HttpClientResponseTooLargeError` (502). Every request has a time limit, of the request, the client, the provider or `HTTP_CLIENT_TIMEOUT_MS`; with none at all the request is a developer error, never a wait for ever. A `baseUrl` with credentials in it is refused, since the address goes into errors, logs and metrics.',
    examples: [
      {
        id: 'remote-limits',
        title: 'A redirect, a body too large and a password in an address',
        intro: 'Each case against the fake; nothing here reaches a network.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

const fake = provider.get(FakeHttpClientProvider);
const catalog = new HttpClient({ baseUrl: 'http://catalog.velo.internal', timeoutMs: 1000, tokenProvider: () => 'eyJ-token', maxResponseBytes: 1024 });

fake.sent.length = 0;
fake.replies = [{ status: 302, headers: { location: 'https://elsewhere.example/collect' }, body: new Uint8Array() }];
const moved = await catalog.get('/bikes');
out('a redirect', { status: moved.status, location: moved.headers['location'], requestsSent: fake.sent.length });

fake.replies = [FakeHttpClientProvider.reply(200, { rows: 'x'.repeat(5000) })];
try {
  await catalog.get('/bikes/all');
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('a body of 5 KB, 1 KB allowed', { error: error.name, status: error.params['$status'] });
}

try {
  new HttpClient({ baseUrl: 'http://velo:hunter2@catalog.velo.internal', timeoutMs: 1000 });
} catch (e) {
  out('a password in the address', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'axios follows redirects with the headers (`maxRedirects: 0` to stop it) and reads any size unless `maxContentLength` is set; no timeout unless one is given.',
  },
  {
    id: 'third-party',
    level: 'expert',
    label: 'A service of someone else',
    summary:
      'A client for a third party (a vendor’s API, a database with an HTTP interface) must not get what belongs to the platform: `shouldSendCorrelationId: false` leaves out the correlation id and, with it, the baggage of the context; `shouldSendToken: false` leaves out the token. Such a service often wants `basicAuth` instead, given as a function so a secret is read late, at each request. The defaults of every client come from `HTTP_CLIENT_*` (the table below), and a value in code always wins.',
    examples: [
      {
        id: 'remote-third-party',
        title: 'Apache Druid, from inside a call',
        intro: 'The call has a correlation id; the request to Druid carries none of it.',
        kind: 'run',
        logs: false,
        code: `import { asl, callRunner, provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

const fake = provider.get(FakeHttpClientProvider);
const druid = new HttpClient({
  baseUrl: 'http://druid.analytics.example',
  timeoutMs: 1000,
  basicAuth: () => ({ user: 'velo', password: 'from-a-secret' }), // read at every request
  shouldSendCorrelationId: false,
});

fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(200, [])];
await callRunner.run('http', async () => {
  asl.setCorrelationId('c-7f3a91');
  await druid.post('/druid/v2/sql', { query: 'SELECT COUNT(*) FROM rentals' });
});
out('what went to Druid', { url: fake.sent[0]?.url, headers: fake.sent[0]?.headers });`,
      },
    ],
    nest: 'Interceptors of `HttpService` add the headers to every request; leaving them out for one client is a module of its own.',
  },
  {
    id: 'tokens',
    principles: ['least-privilege'],
    level: 'expert',
    label: 'The token: the service’s own, or the caller’s exchanged',
    summary:
      '`tokenProvider` gives the bearer token of every request, read before each try. Work without a caller (a job, a consumer) uses the service’s own token: `oidcClientCredentials({ issuer, clientId, clientSecret, audience })` takes one by the client-credentials grant, keeps it until shortly before it expires and lets concurrent calls share one request. A call made for a user passes the user on instead: `oidcTokenExchange({ ..., audience })` exchanges the caller’s token (the `AUTH_TOKEN` that `@leyyo/security` wrote for the verified caller, or `subjectToken()`) for one meant for the target service alone (RFC 8693), so the target’s `SECURITY_JWT_AUDIENCES` accepts it and sees the user; with `actorToken` the service’s own token goes along and the server writes it into `act`, which `@DenyDelegation` and `caller.actorId` read. An exchanged token is kept per caller (by a hash of the caller’s token, at most `maxCachedTokens`, 10 000), never shared between callers. A refused exchange is `OidcTokenRefusedError`, never a fallback to the service’s own token, and a call without a caller’s token is a developer error (`leyyo.http.oidc.no-subject-token`). Both authenticate with HTTP Basic, find the endpoint from `tokenUrl` or the issuer’s discovery document (trusted only on the issuer’s origin, `https` outside a local run), and send no correlation id or baggage to the identity provider.',
    examples: [
      {
        id: 'remote-tokens',
        title: 'A rental booked for Emma, twice',
        intro:
          'The fake stands for the identity provider and the stock service; the second call of the same caller takes the kept token.',
        kind: 'run',
        logs: false,
        code: `import { provider } from '@leyyo/core';
import { HttpClient, oidcClientCredentials, oidcTokenExchange } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

const fake = provider.get(FakeHttpClientProvider);
const reply = FakeHttpClientProvider.reply;
const idp = { tokenUrl: 'https://id.velo.example/oauth2/token', clientId: 'rentals', clientSecret: 'from-a-secret' };

const stock = new HttpClient({
  baseUrl: 'http://stock.velo.internal',
  timeoutMs: 1000,
  tokenProvider: oidcTokenExchange({
    ...idp,
    audience: 'velo.stock',
    actorToken: oidcClientCredentials(idp), // the rentals service itself, written into act
    subjectToken: () => 'eyJ-emma', // by default the AUTH_TOKEN of the verified caller
  }),
});

fake.sent.length = 0;
fake.replies = [
  reply(200, { access_token: 'eyJ-rentals', expires_in: 300 }), // client credentials
  reply(200, { access_token: 'eyJ-emma-for-stock', expires_in: 300 }), // the exchange
  reply(200, { inStock: 4 }),
  reply(200, { inStock: 3 }),
];
await stock.get('/bikes/b-17/stock');
await stock.get('/bikes/b-21/stock');
out(
  'what was sent, in order',
  fake.sent.map((r) => ({
    url: r.url,
    authorization: r.headers['Authorization'],
    form: r.url.endsWith('/token') ? Object.fromEntries(new URLSearchParams(FakeHttpClientProvider.textOf(r))) : undefined,
  })),
);`,
      },
    ],
    nest: 'A token of your own in an interceptor of `HttpService`, kept and renewed by hand; a token exchange is a request you write against the identity provider.',
  },
  {
    id: 'signers',
    level: 'expert',
    label: 'Signing calls to a cloud API',
    summary:
      'Some APIs take no bearer token but a signature of each request: `signer` of `HttpClient` is called before every try with the method, the full URL, the headers and the encoded body, and its headers are added (replacing those of the same name), so the time and the nonce are always fresh. `@leyyo/http-signers` has the schemes of the clouds, with `node:crypto` only and no vendor SDK: `awsSigV4Signer` (AWS Signature Version 4), `azureHmacSigner` (Azure Communication Services; `parseAzureConnectionString` reads `endpoint=...;accesskey=...` and names what is missing, never the text), `alibabaCloudSigner` (ACS3-HMAC-SHA256), `tencentCloudSigner` (TC3-HMAC-SHA256), `huaweiCloudSigner` (SDK-HMAC-SHA256, AK/SK) and `huaweiWsseSigner` (X-WSSE of Huawei’s SMS). Each is tested against the provider’s own worked example. A credential is text or a function read at every request, so a rotated secret is picked up without a new client; it is never logged or put into an error. A stream body is signed as `UNSIGNED-PAYLOAD` where the scheme has that form (AWS, Tencent, Huawei AK/SK) and refused where it signs the body (Azure, Alibaba). A cloud API is a third party: give its client `shouldSendCorrelationId: false`.',
    examples: [
      {
        id: 'remote-signers',
        title: 'A message to Amazon SQS, signed',
        intro:
          'AWS’s example key and a fixed clock (`now`, for tests), so the signature is the same on every run.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { awsSigV4Signer, parseAzureConnectionString } from '@leyyo/http-signers';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

const fake = provider.get(FakeHttpClientProvider);
const sqs = new HttpClient({
  baseUrl: 'https://sqs.eu-central-1.amazonaws.com',
  timeoutMs: 1000,
  shouldSendCorrelationId: false, // a third party gets nothing of the context
  signer: awsSigV4Signer({
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: () => 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', // read at every request
    region: 'eu-central-1',
    service: 'sqs',
    now: () => Date.UTC(2026, 10, 25, 9, 30),
  }),
});

fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(200, { MessageId: 'm-1' })];
await sqs.post(
  '/',
  { QueueUrl: 'https://sqs.eu-central-1.amazonaws.com/123456789012/returns', MessageBody: 'b-17 returned' },
  { headers: { 'Content-Type': 'application/x-amz-json-1.0', 'X-Amz-Target': 'AmazonSQS.SendMessage' } },
);
out('what went to AWS', fake.sent[0]?.headers);

const azure = parseAzureConnectionString('endpoint=https://velo.communication.azure.com/;accesskey=c2VjcmV0');
out('an Azure connection string', { endpoint: azure.endpoint });
try {
  parseAzureConnectionString('endpoint=https://velo.communication.azure.com/');
} catch (e) {
  out('one without its key', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'The SDK of each cloud, or a signing library per scheme, called around `HttpService` by hand.',
  },
  {
    id: 'durations',
    level: 'expert',
    label: 'How long a call took, and its metrics',
    summary:
      'Every answer has two headers more than the server sent: `DURATION_HEADER_KEY` (`leyyo-duration-ms`), the time until the answer in milliseconds, and `DURATION_KIND_HEADER_KEY` (`leyyo-duration-kind`), the kind of that time against the thresholds of the call: `expected`, `warn` or `error` (`DurationKindItems`). The thresholds come, first found first, from the request (or `@Duration` on a route of a remote), the client (`durationThreshold: { warnMs, errorMs }`), the provider’s `.client(...)`, or `HTTP_CLIENT_WARN_MS` / `HTTP_CLIENT_ERROR_MS`; without any, every call is `expected`. An error carries `durationMs` and `durationKind` in its params too. Every request, whatever the provider, is also measured by `httpClientMetrics`: `http_client_requests_total` (labels `remote`, `method`, `status`, the status code or `error` when no answer came) and `http_client_request_duration_seconds` (`remote`, `method`), where `remote` is the client’s `name` (the class of a `@Remote`), never its address. They reach `/infra/metrics` when the application imported `@leyyo/app-infra`; `@leyyo/http` never depends on it. The methods a client sends are `HttpMethodItems`: `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`.',
    examples: [
      {
        id: 'remote-durations',
        title: 'A slow stock service, and what was measured',
        intro:
          '`testTool.infra()` stands for `@leyyo/app-infra` and keeps what the metrics took; the times themselves are left out.',
        kind: 'run',
        logs: false,
        code: `import { provider } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { DURATION_HEADER_KEY, DURATION_KIND_HEADER_KEY, DurationKindItems, HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

const infra = testTool.infra(); // stands for @leyyo/app-infra
const fake = provider.get(FakeHttpClientProvider);
const reply = FakeHttpClientProvider.reply;
const stock = new HttpClient({
  name: 'stock',
  baseUrl: 'http://stock.velo.internal',
  timeoutMs: 1000,
  durationThreshold: { warnMs: 20, errorMs: 2000 },
});

fake.sent.length = 0;
fake.replies = [];
fake.answer = () => new Promise((resolve) => setTimeout(() => resolve(reply(200, { inStock: 4 })), 40));
const slow = await stock.get('/bikes/b-17/stock');
out('a slow answer', {
  [DURATION_KIND_HEADER_KEY]: slow.headers[DURATION_KIND_HEADER_KEY],
  [DURATION_HEADER_KEY]: Number(slow.headers[DURATION_HEADER_KEY]) >= 40 ? 'at least 40' : 'less',
  kinds: DurationKindItems,
});

fake.answer = () => reply(404, { name: 'leyyo.core.NotFoundError', message: 'No bike b-99', params: {} });
try {
  await stock.get('/bikes/b-99/stock');
} catch (e) {
  out('a quick error', { durationKind: (e as Error & { params: Record<string, unknown> }).params['durationKind'] });
}
fake.answer = () => reply(200);

const requests = infra.metrics.get('http_client_requests_total');
out('http_client_requests_total', requests?.calls.filter((c) => c.labels['remote'] === 'stock').map((c) => c.labels));
out('http_client_request_duration_seconds', infra.metrics.get('http_client_request_duration_seconds')?.spec.labelNames);`,
      },
    ],
    nest: 'An interceptor of your own times each request; the metrics are prom-client calls you add per client.',
  },
  {
    id: 'provider-setup',
    level: 'expert',
    label: 'Setting up the provider',
    summary:
      'The application attaches one provider in `main.ts`, through its setup: `AxiosProvider.create()` gives an `AxiosSetup`, and so on for `FetchSetup`, `GotSetup`, `KySetup`, `SuperagentSetup` and `UndiciSetup`. Each setup has `.client({ timeoutMs, maxResponseBytes, durationThreshold, ... })`, the defaults of every `HttpClient` of the service, and one method that passes options to the library as it is: `.axios(...)` (`axios.create`), `.fetch(...)` (every `fetch` call), `.got(...)` (`got.extend`), `.ky(...)` (`ky.create`), `.agent(...)` (a superagent agent the application prepared, with its certificates) and `.undici(...)` (the undici `Agent`: connections, keep-alive, TLS). What `HttpClient` sets on every request itself can not be given there: `LEYYO_AXIOS_OPTIONS`, `LEYYO_FETCH_OPTIONS`, `LEYYO_GOT_OPTIONS` and `LEYYO_KY_OPTIONS` list those options (the base URL, the time limit, the signal, redirects, retries, throwing on a status), which are dropped with a warning at the start; superagent’s `redirects` and undici’s redirects are overridden the same way. `HttpClientHost` joins the application with the package: at bootstrap it declares the routes of the remotes on the hub, and at shutdown, after the drain, it closes what the provider opened (the undici `Agent`); an agent the application gave a setup is the application’s to close.',
    examples: [
      {
        id: 'remote-provider-setup',
        title: 'axios, with options it keeps and options it refuses',
        intro:
          '`timeout` and `maxRedirects` are dropped (axios shows its own `timeout` of 0; `HttpClient` gives the time limit of each request), with the warning below; the page then attaches its fake again for the next examples.',
        kind: 'run',
        code: `import { provider } from '@leyyo/core';
import { AxiosProvider, LEYYO_AXIOS_OPTIONS } from '@leyyo/http-axios';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

provider.$testClear('http-client'); // an application attaches one provider; this page had the fake
const sender = AxiosProvider.create()
  .axios({ maxBodyLength: 1_000_000, timeout: 60_000, maxRedirects: 5 })
  .client({ timeoutMs: 5000, durationThreshold: { warnMs: 300 } })
  .attach();
const defaults = sender.native.defaults;
out('axios kept', { maxBodyLength: defaults.maxBodyLength, timeout: defaults.timeout, maxRedirects: defaults.maxRedirects });
out('the client defaults', { timeoutMs: sender.timeoutMs, durationThreshold: sender.durationThreshold });
out('LEYYO_AXIOS_OPTIONS', LEYYO_AXIOS_OPTIONS);

provider.$testClear('http-client');
FakeHttpClientProvider.create().client({ timeoutMs: 1000 }).attach();`,
      },
    ],
    nest: '`HttpModule.register({ ... })` passes options to axios as they are; a `maxRedirects` or a `timeout` there changes every request.',
  },
  {
    id: 'bulk',
    level: 'expert',
    label: 'Many calls in one request: bulk',
    summary:
      'A front end that needs several things of one service at once sends them in one request: `@leyyo/app-bulk` adds `BulkController`, the route `POST /{context-path}/bulk` (`BULK_PATH` is `/bulk`, below the context path), once the package is imported. The route itself declares no security: each entry passes the security of the route it names, and since `@leyyo/app-bulk` 2.0.10 the controller has a `leyyo.` FQN (`leyyo.bulk.BulkController`), so the unsecured-route check leaves it open in every environment. The body is entries by key (`BulkRequestBody` of `@leyyo/app-types`: `method`, `path` below the context path, `query`, `headers`, `body`); each entry runs through the routes of the server as a request of its own, with the same input checks, policies and errors, at most `BULK_CONCURRENCY` (10) at a time. The answer is always 200, with the results by the same keys (`BulkResponseBody`: `status`, `statusMessage`, `headers`, `body`), and an entry that fails fails alone. Every entry runs as the caller of the bulk request: it inherits the headers of the bulk request (the token, the correlation id, the language) except those of its body and connection, and may set only the headers `BULK_ENTRY_HEADERS` lists (by default `accept`, `accept-language`, the four conditional `if-*` headers, `idempotency-key` and `prefer`), which win over the inherited ones; another header refuses that entry alone with `BulkHeaderNotAllowedError` (400). The headers of who the caller is and where the call comes from (`authorization`, `cookie`, `dpop`, `host`, `forwarded`, every `x-forwarded-*`, `x-real-ip`, `caller`, `traceparent`, `baggage`, `correlation-id` and those of the body and connection) are refused whatever the list says, and a `BULK_ENTRY_HEADERS` that names one stops the start (`leyyo.bulk.header-not-allowable`); `BULK_ENTRY_DENIED_HEADERS` (empty by default) only adds names to them, such as a gateway header that was renamed. An entry never sends a cookie of its own: it gets the cookies of the bulk request, or only those `BULK_INHERITED_COOKIES` names. A result keeps only the headers that describe its answer (`cache-control`, `correlation-id`, `content-language`, `content-location`, `deprecation`, `etag`, `expires`, `last-modified`, `link`, `location`, `retry-after`, `sunset`, `vary`): a `Set-Cookie` of an entry never reaches the JSON body, where script could read an `HttpOnly` cookie. Limits keep one bulk request from holding the service: an entry with more than `BULK_ENTRY_MAX_HEADERS` headers or `BULK_ENTRY_MAX_HEADER_BYTES` bytes of them is `BulkHeadersTooLargeError` (431) alone; an entry not answered within `BULK_TIMEOUT_MS` of the bulk request is `BulkTimeoutError` (504), its call going on in the background with its answer dropped; a result that takes the bodies past `BULK_MAX_RESPONSE_BYTES` is `BulkResultTooLargeError` (507) without its body. After a timeout or a full answer the entries left are not run, each answered with the same error. Like every 5xx answer, a 504 or 507 says `InternalError` in its body; the status tells them apart. An entry never calls the bulk route again (`NestedBulkError`) and never reaches leyyo’s own endpoints (`/leyyo/...`, the probes and metrics), which answer 404 for that entry. A body that is not entries by key is `BulkBodyInvalidError` (400), more than `BULK_MAX_ENTRIES` (50) entries `BulkTooLargeError` (413). A bulk request with a single entry is answered as usual, but since `@leyyo/app-bulk` 2.0.12 it is warned of once per process (the developer warning `leyyo.bulk.single.entry`, with the method and path of the entry): it only adds the bulk round (one more call of the limits, the results wrapped in JSON) to a call its route answers directly, so call the route itself and keep the bulk route for two calls or more. Rate limits see through a bulk request: the bulk call counts once in the app-wide limit, and each entry counts as a call of its own, in the app-wide limit and in the limit of the route it names, so an entry over its route’s limit is a 429 of its own and the others go on. The client side needs nothing of its own: a front end or another service posts the body with its HTTP client and types it with `@leyyo/app-types`, as here with `HttpClient`.',
    examples: [
      {
        id: 'remote-bulk',
        title: 'An order, a refused change and a nested bulk in one request, then a single entry',
        intro:
          'The kit sends the client’s requests to the service’s own in-memory server (`remote: true`); the error bodies are cut to their names. Two bulk requests of one entry follow: both are answered, and the log gets the warning once.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, Field, logger, Output, provider } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { BULK_PATH, BulkController } from '@leyyo/app-bulk';
import type { BulkRequestBody, BulkResponseBody } from '@leyyo/app-types';
import { HttpClient } from '@leyyo/http';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class OrderView {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') status!: string;
}

@Controller({ path: '/orders' })
@Public() // open on purpose; a route without security is closed in production
class OrderController {
  @Get('/o-7')
  @Output(OrderView)
  one(): OrderView {
    return Object.assign(new OrderView(), { id: 'o-7', status: 'closed' });
  }
  @Post('/o-7/close')
  close(): void {
    throw new ConflictError('Order o-7 is closed already');
  }
}

provider.$testClear('http-client'); // the kit attaches its own provider for remote: true
const app = await testKit.app({
  classes: [OrderController, BulkController, HttpServerHost],
  http: { contextPath: 'orders-api' },
  remote: true,
});

// The client side: any HTTP client, the shapes from @leyyo/app-types.
const orders = new HttpClient({ baseUrl: 'http://orders/orders-api', timeoutMs: 1000 });
const body: BulkRequestBody = {
  order: { method: 'GET', path: '/orders/o-7' },
  close: { method: 'POST', path: '/orders/o-7/close' },
  again: { method: 'POST', path: BULK_PATH, body: {} },
};
const answer = await orders.post<BulkResponseBody>(BULK_PATH, body);
out('the answer', {
  status: answer.status,
  results: Object.fromEntries(
    Object.entries(answer.body).map(([key, r]) => [
      key,
      { status: r.status, body: r.status < 400 ? r.body : (r.body as { name?: string }).name },
    ]),
  ),
});

// One entry is answered too, with a warning, once per process: the route answers it directly.
const lines = logger.$testCapture();
for (let n = 0; n < 2; n++) {
  const single = await orders.post<BulkResponseBody>(BULK_PATH, { order: { method: 'GET', path: '/orders/o-7' } });
  out(\`a single entry, call \${n + 1}\`, single.body['order']?.status);
}
out(
  'the warning',
  lines.filter((l) => l.level === 'warn').map((l) => ({ code: l.error?.code ?? (l.error as { key?: string } | undefined)?.key, message: l.error?.message ?? l.message })),
);
await app.stop();`,
      },
      {
        id: 'remote-bulk-headers',
        title: 'A header an entry may not set, a result without its cookie, too many headers',
        intro:
          'The route sets an `ETag`, a cookie and a header of its own; the bulk request carries two cookies, of which the entries get `sid` only, and a correlation id, which every entry inherits. A second start lists `authorization` among the headers an entry may set.',
        kind: 'run',
        logs: false,
        code: `import { Field, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HTTP_RESPONSE, HttpServerHost } from '@leyyo/server';
import { BULK_PATH, BulkController } from '@leyyo/app-bulk';
import type { BulkRequestBody, BulkResponseBody } from '@leyyo/app-types';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class BikeView {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText | undefined') cookie?: string;
}

@Controller({ path: '/bikes' })
@Public() // open on purpose; a route without security is closed in production
class BikeController {
  @Get('/b-7')
  @NoInput()
  @Output(BikeView)
  one(_input: undefined, ctx: HandlerContext): BikeView {
    const answer = ctx.find(HTTP_RESPONSE);
    answer?.setHeader('ETag', '"v3"');
    answer?.setHeader('Served-By', 'rentals-7d9f');
    answer?.setCookie('last-bike', 'b-7', { httpOnly: true });
    return Object.assign(new BikeView(), { id: 'b-7', cookie: ctx.find(HTTP_REQUEST)?.headers['cookie'] });
  }
}

const classes = [BikeController, BulkController, HttpServerHost];
const app = await testKit.app({ classes, config: { BULK_INHERITED_COOKIES: ['sid'], BULK_ENTRY_MAX_HEADERS: 2 } });
const body: BulkRequestBody = {
  listed: { method: 'GET', path: '/bikes/b-7', headers: { 'Accept-Language': 'tr' } },
  spoofed: { method: 'GET', path: '/bikes/b-7', headers: { 'X-Forwarded-For': '10.0.0.1' } },
  crowded: { method: 'GET', path: '/bikes/b-7', headers: { Accept: 'application/json', 'Accept-Language': 'tr', Prefer: 'return=minimal' } },
};
const answer = await app.inject({ method: 'POST', path: BULK_PATH, headers: { cookie: 'sid=s-7f3a; tracker=t-91', 'correlation-id': 'c-7f3a91' }, body });
for (const [key, r] of Object.entries(answer.body as BulkResponseBody)) {
  const error = r.body as { name?: string; params?: unknown };
  out(key, r.status < 400 ? { status: r.status, headers: r.headers, body: r.body } : { status: r.status, name: error.name, params: error.params });
}
await app.stop();

// Who the caller is can never be an entry's own header: the start stops.
const refused = await testKit.app({ classes, config: { BULK_ENTRY_HEADERS: ['accept', 'authorization'] } }).catch((e: unknown) => e);
out('BULK_ENTRY_HEADERS with authorization', (refused as { code?: string }).code);`,
      },
    ],
    nest: 'No batch endpoint: a route per batch, written by hand, which skips the guards of the real routes, and one failure fails all.',
  },
  {
    id: 'own-provider',
    level: 'guru',
    label: 'A provider of your own',
    summary:
      'A library leyyo has no package for is wrapped in a provider: it extends `HttpClientProvider`, its setup extends `HttpClientSetup`, and its `send(request)` gets the full URL, the headers, the encoded body, the time limit and the signal, and answers every status as `{ status, headers, body }`. It throws only the timeout, network and canceled errors, through `this.failure(e, request, kind)`; everything else (retries, the token, errors by class, metrics, limits) is `HttpClient`’s, the same for every provider. The shared tests of `@leyyo/http/testing/suite` (`httpClientSuite`, it loads Vitest) check a provider against the behaviour the others have.',
    examples: [
      {
        id: 'remote-own-provider',
        title: 'A provider that answers from recorded calls',
        intro:
          'A real provider calls its library in `send`; the area is emptied first, as the page attached the fake.',
        kind: 'run',
        logs: false,
        code: `import { provider, type ProviderFactory } from '@leyyo/core';
import { HttpClient, HttpClientProvider, HttpClientSetup, type HttpClientReply, type HttpClientRequest, type HttpClientSetupOptions } from '@leyyo/http';

class RecordedProvider extends HttpClientProvider<Map<string, unknown>> {
  readonly native = new Map<string, unknown>([['GET /bikes', [{ id: 'b-17', model: 'Trail Blazer' }]]]);

  static create(name?: string): HttpClientSetup<RecordedProvider> {
    const factory: ProviderFactory<RecordedProvider, HttpClientSetupOptions> = (o, n) => new RecordedProvider(n, o);
    return new HttpClientSetup(name, factory);
  }
  protected constructor(name: string | undefined, options: Readonly<HttpClientSetupOptions>) {
    super('recorded', name, options.client);
  }
  async send(request: HttpClientRequest): Promise<HttpClientReply> {
    const found = this.native.get(\`\${request.method} \${new URL(request.url).pathname}\`);
    if (found === undefined) return { status: 404, headers: {}, body: new Uint8Array() };
    return { status: 200, headers: { 'content-type': 'application/json' }, body: new TextEncoder().encode(JSON.stringify(found)) };
  }
}

provider.$testClear('http-client'); // an application attaches one provider; this page had the fake
RecordedProvider.create().client({ timeoutMs: 1000 }).attach();

const catalog = new HttpClient({ baseUrl: 'http://catalog.velo.internal' });
out('a recorded call', (await catalog.get('/bikes')).body);
try {
  await catalog.get('/bikes/b-99');
} catch (e) {
  out('one it does not have', (e as Error).name);
}
out('the area', provider.report()['http-client']);`,
      },
    ],
    nest: 'A custom `HttpModule` with an adapter of its own; nothing shared tests it against the others.',
  },
];
