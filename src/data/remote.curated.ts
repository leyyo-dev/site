/**
 * The remote client page (`/remote-client/`), in four parts: `HttpClient` and `@Remote` of
 * `@leyyo/http` (leyyo/http-mono) seen from the requests they send and the errors they give back,
 * retries and the circuit, what a client refuses, a third party, and a provider of your own. The network is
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
        code: `import { ConflictError, ErrorDef, provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing';

@ErrorDef({ fqn: 'velo.shop.BikeTakenError', message: 'Bike {{bikeId}} is taken' })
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
      'A request that did not reach the service, got no answer in time, or got a 502, 503 or 504 is tried again when the client says so (`retry: { times }`), only for methods that change nothing when they arrive twice (`GET`, `HEAD`, `PUT`, `DELETE`, `OPTIONS`); a `POST` is tried again only when its `methods` name it, because the service makes it safe (an idempotency key). The waits grow with full jitter, so clients that failed together do not come back together, and a `Retry-After` of the answer is waited as it is. A `circuit` stops calling a service that keeps failing: after too many failures in its window the next calls fail at once with `CircuitOpenError` (503) for `openMs`, then a few trial calls close it again; a 4xx never counts as a failure.',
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
    id: 'own-provider',
    level: 'guru',
    label: 'A provider of your own',
    summary:
      'A library leyyo has no package for is wrapped in a provider: it extends `HttpClientProvider`, its setup extends `HttpClientSetup`, and its `send(request)` gets the full URL, the headers, the encoded body, the time limit and the signal, and answers every status as `{ status, headers, body }`. It throws only the timeout, network and canceled errors, through `this.failure(e, request, kind)`; everything else (retries, the token, errors by class, metrics, limits) is `HttpClient`’s, the same for every provider. The shared tests of `@leyyo/http/testing` (`httpClientSuite`) check a provider against the behaviour the others have.',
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
