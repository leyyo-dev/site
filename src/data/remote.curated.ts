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
    level: 'build',
    label: 'A client for one service',
    summary:
      "`HttpClient` sends one target service its requests through the provider the application attached (axios, undici, got, ky, superagent or fetch; they behave the same). One client per target service: its circuit and its metrics are named after it, so a service that fails opens only its own circuit, and each target stays apart in the metrics. It adds what the call needs on its own: the token of `tokenProvider`, and, for a service of the same system, the context of the call: its correlation id, the fields marked `propagate` in `baggage`, the time the call has left in `Request-Timeout` and the services it passed in `Via`; setting the correlation id or the token by hand is a developer error. Who gets the context is the client’s `audience`: `internal` with a `tokenProvider` or a `service` (and for every `@Remote`), `external` otherwise. An external client sends none of the context, so a vendor never learns Velo’s ids, fields or services; a client that calls one of Velo’s own services without a token says `audience: 'internal'`. Redirects are never followed, so the token never reaches another host; every request has a time limit and a largest answer. Why the token and the password are functions: they are read at every request, so a secret that rotates is used at once, without a restart. Why the address may hold no user or password: the address goes into errors, logs and metrics.",
    examples: [
      {
        id: 'remote-client',
        title: 'The shop asks the catalog for bikes, inside a rider’s call',
        intro:
          'The shop page lists bikes from the catalog service. Nobody on the team wanted to pass the correlation id and the token by hand in every call, and nobody did: the client adds them. On this page the network is a stand-in that answers what each example says and keeps what reached it in `outgoing` (hidden); `main.ts` attaches a real provider (undici, axios, ...). `callRunner.run` stands for the call the shop is serving.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/catalog.client.ts
import { asl, callRunner } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

const fake = FakeHttpClientProvider.create().client({ timeoutMs: 1000 }).attach(); // hide
fake.replies = [FakeHttpClientProvider.reply(200, [{ id: 'b-17', model: 'Trail Blazer' }])]; // hide
const outgoing = fake.sent; // hide
// One client per service it calls, made once and kept
const catalog = new HttpClient({
  baseUrl: 'https://catalog.velo.internal/catalog-api',
  tokenProvider: () => 'eyJ-service-token', // asked at every request, so a renewed token is used at once
});

const bikes = await callRunner.run('http', async () => {
  asl.setCorrelationId('c-7f3a91'); // the rider's call, as the server opened it
  return catalog.get('/bikes', { query: { city: ['izmir', 'berlin'], kind: undefined } });
});
out('bikes.body', bikes.body);

// What the catalog service received
out('url', outgoing[0]?.url); // a list repeats its key; undefined is left out
out('headers', outgoing[0]?.headers);`,
      },
    ],
    nest: '`HttpService` of `@nestjs/axios`: the correlation id, the token and the time limit are interceptors of your own, and redirects are followed by default, with the headers.',
  },
  {
    id: 'errors',
    level: 'scale',
    label: 'Errors come back as their class',
    summary:
      'An error status is an error of the caller’s own. From a service of the same system (an `internal` client, or a `@Remote`) it is the error that service threw, revived as its class when the caller knows it, else the class of the status (`NotFoundError` for a 404). A driver that has to read the target’s own error answers (a database that puts its error code in the body of a 400) sets `shouldReturnErrorStatus`, on the client or on one request (`@leyyo/http` 2.0.64): an answer of an error status then comes back as an `HttpResponse`, its body decoded as for a success, instead of throwing. It is the one place where the caller reads the status itself. A 502, 503 or 504 is still tried again as `retry` says and counted by the circuit, with the answer of the last try given back; a failure without an answer (a timeout, the network, a cancel, a body over `maxResponseBytes`, an open circuit) still throws. From a third party (an `external` client, the default without a `tokenProvider` or a `service`) it is always the class of the status, because someone else’s answer must not choose the class and the message Velo’s caller sees; its 401 and 403 become a 502 (a service of someone else, below). No answer in time is `HttpClientTimeoutError` (504), a server that can not be reached `HttpClientNetworkError` (502); the body of an error answer goes to `sensitive`, never into a log line, and the status stays in the params (`$status`). A `GET` is tried again on 502, 503 and 504 when the client says so (below).',
    examples: [
      {
        id: 'remote-errors',
        title: 'The bike someone else took a second earlier',
        intro:
          'Two riders tap the same bike. The rentals service answers the second one 409 with `BikeTakenError`, and the shop catches it as that class, not as “a 409 with some JSON”, because both services share the error from the rentals types package. The stand-in network answers 409, then 404 (hidden).',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/bike-taken.error.ts
import { ConflictError, defineNamespace, ErrorDef, NotFoundError, provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

const FQN = defineNamespace('velo.shop');

// The message is the default (English) text; errorI18n translates it into the caller's
// locale, the params filling {{bikeId}} in every language (see /error-classes/)
@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken' })
class BikeTakenError extends ConflictError {}

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [
  FakeHttpClientProvider.reply(409, { name: 'velo.shop.BikeTakenError', message: 'Bike b-17 is taken', params: { bikeId: 'b-17' } }),
  FakeHttpClientProvider.reply(404, { name: 'leyyo.core.NotFoundError', message: 'No rental r-9', params: {} }),
];
// hide-end
// src/shop/rental-button.service.ts
// Velo's own service: internal, so its errors come back as their class (a tokenProvider says it too)
const rentals = new HttpClient({ baseUrl: 'https://rentals.velo.internal/rentals-api', audience: 'internal' });

try {
  await rentals.post('/rentals', { bikeId: 'b-17' });
} catch (e) {
  if (e instanceof BikeTakenError) out('taken', e.params['bikeId']); // "someone was faster", and three similar bikes
}

try {
  await rentals.get('/rentals/r-9');
} catch (e) {
  if (e instanceof NotFoundError) out('e.message', e.message); // a class leyyo knows, even unshared
}`,
      },
    ],
    nest: 'An `AxiosError` with the status and the body: turning it back into an exception class is code of your own.',
  },
  {
    id: 'contract',
    principles: ['single-source'],
    level: 'build',
    label: 'A contract as a client: @Remote',
    summary:
      'A service with a contract (`@HttpApi` of `@leyyo/common-http`) is called through it: `@Remote` makes a class that extends the contract send every route as a request, with each field where its source says (path, query, header, body, a multipart form), and answer the route’s `@Output` type, cast and checked. A `@Head` or `@Options` method of the contract sends its input in the path, the query and the headers, never a body: a body field there is the developer error `leyyo.http.remote.body-not-allowed`. A `HEAD` answers `undefined` (for the headers, call `HttpClient.head`), and its `Content-Length` is never measured against `maxResponseBytes`, since no body follows; an `OPTIONS` decodes a body only when the answer has a content type. `@Timeout`, `@Retry` and `@Duration` of a route win over the client; `baseUrl` may be read from the config at the first call. A wrong remote stops the start instead of failing at each call: once a provider is attached, the start builds the client of every `@Remote` class defined by then, so a wrong address or option is told there, and routes without a time limit at any level (`@Timeout`, `@Remote`, the provider, `HTTP_CLIENT_TIMEOUT_MS`) fail it as `leyyo.http.remote.missing-timeout`, which names them all; a remote of a lazy unit loaded later is checked at its call. Why a contract is a class both sides share: the server serves it and the `@Remote` calls it, both reading the same metadata at run time, with no generation step and no second schema language. Without it a client is written by hand (the URLs, the error mapping, an answer cast but never checked). The contract is optional: a service nobody calls writes one class. **Plain values for branded inputs.** A contract may name a branded type in an input (`rider: Email` of `@leyyo/rule-types`); a caller rarely holds one, and the service checks what arrives whatever the caller’s types say. `class RentalRemote extends remoteContract.of(RentalApi) {}` (http 2.0.66) takes every argument as `Unbranded<...>`: a primitive with the brand of a format (`Format` or `Constrained` of `@leyyo/rule-types`: `Email`, `Uuid`, a format of the project) is its plain primitive, through objects, arrays, tuples and unions, optional and `readonly` kept. A brand of the project (`BikeId`) stays: it keeps two ids apart, which no receiver can check, so a plain `string` or a `RiderId` is refused where a `BikeId` is expected; literal types, `Date`, binary values, streams and functions stay as they are, so a wrong value is still a compile error, and a value that has its brand still fits. What a call answers keeps its brands, since the remote checks the answer against `@Output`: the split of zod’s `z.input` and `z.output`, by direction. It is a type only (`remoteContract.of(RentalApi)` is `RentalApi` itself) and opt-in per remote: `extends RentalApi` keeps the brands asked for. `leyyo g remote` (cli 2.0.153) writes this form. A route written again to decorate it (`@Timeout`) cannot stand in a class that extends `remoteContract.of(...)`, where its methods are typed as properties (TS2425): write those routes in a class that extends the contract, with the input unbranded by hand (`override current(input: Unbranded<BikeRef>)`), and let the remote extend `remoteContract.of(RentalCalls)`. `Unbranded<T>` of a type parameter that is not known yet takes no value of `T`, and an object type with a brand of its own keeps it.',
    examples: [
      {
        id: 'remote-contract',
        title: 'Call the rentals API through the class that defines it',
        intro:
          'The rentals team publishes its API as a contract class. The shop does not write URLs: it extends the contract with `@Remote` and calls methods, so a renamed path or a new field is a type error in the shop, not a 404 in production. The answer’s `since` travels as text and arrives as a `Date`.',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/bike.api.ts
import { Container, Field, Input, Output, provider } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Query } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

class BikeQuery {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Query()
  @Field("'EUR' | 'TRY' | undefined")
  currency?: 'EUR' | 'TRY';
}
class BikeDto {
  @Field('leyyo.core.PlainText')
  model!: string;

  @Field('date')
  since!: Date;
}

@HttpApi('/bikes')
class BikeApi {
  @Get('/:bikeId')
  @Input(BikeQuery)
  @Output(BikeDto)
  one(input: BikeQuery): Promise<BikeDto> {
    return contract(input); // the body of a contract: the server or the remote fills it in
  }
}

// src/shop/bike.remote.ts, in the shop
@Remote({ baseUrl: 'https://rentals.velo.internal/rentals-api', timeoutMs: 1000 })
class BikeRemote extends BikeApi {}

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(200, { model: 'Trail Blazer', since: '2024-05-01T00:00:00Z' })];
// hide-end
// src/shop/bike.page.ts: where the shop shows a bike
const bikes = new Container({ classes: [BikeRemote] }).get(BikeRemote); // injected like any class
const bike = await bikes.one({ bikeId: 'b-17', currency: 'TRY' });
out('bike', bike);`,
      },
      {
        id: 'remote-contract-unbranded',
        title: 'A rider’s email without `as Email` at every call',
        intro:
          'The rentals contract types the rider as `Email`, a value that passed the validator. The shop has a plain string from its own database, and the rentals service checks what arrives anyway, so the remote extends `remoteContract.of(RentalApi)` (http 2.0.66): its calls take the inputs without the brands of their formats, and the answer keeps them. Nothing changes at run time; the value goes out as written, and a value the service refuses comes back as its `ValidationError`. The network answers the rental (hidden).',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/rental.api.ts
import { Container, Field, Input, Output, provider } from '@leyyo/core';
import { Body, contract, HttpApi, Post } from '@leyyo/common-http';
import { Remote, remoteContract } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide
import type { Email } from '@leyyo/rule-types';

class NewRental {
  @Body()
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Body()
  @Field('leyyo.core.Email')
  rider!: Email;
}
class Rental {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Email')
  rider!: Email;
}

@HttpApi('/rentals')
class RentalApi {
  @Post('/')
  @Input(NewRental)
  @Output(Rental)
  rent(input: NewRental): Promise<Rental> {
    return contract(input);
  }
}

// src/shop/rental.remote.ts, in the shop
@Remote({ baseUrl: 'https://rentals.velo.internal/rentals-api' })
class RentalRemote extends remoteContract.of(RentalApi) {}

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(201, { id: 'r-1', rider: 'ada@velo.example' })];
// hide-end
const rentals = new Container({ classes: [RentalRemote] }).get(RentalRemote);
// rent(input: Unbranded<NewRental>): a plain string where the contract names an Email
const rental = await rentals.rent({ bikeId: 'b-17', rider: 'ada@velo.example' });
const rider: Email = rental.rider; // the answer keeps its brands
out('rider', rider);
out('body', new TextDecoder().decode(fake.sent[0]?.body)); // as written`,
      },
    ],
    nest: 'No client from a controller: an OpenAPI generator writes one from the document, or the calls are written by hand.',
  },
  {
    id: 'retry',
    principles: ['retry-backoff', 'circuit-breaker'],
    level: 'scale',
    label: 'Trying again, and a circuit that opens',
    summary:
      "A request that did not reach the service, got no answer in time, or got a 502, 503 or 504 is tried again when the client says so (`retry: { times }`), only for methods that change nothing when they arrive twice (`GET`, `HEAD`, `PUT`, `DELETE`, `OPTIONS`); a `POST` is tried again only when its `methods` name it, because the service makes it safe (an idempotency key); on a remote, `@Retry` of a route wins over the `retry` of `@Remote`, and a `@Retry` on a `POST` or `PATCH` that does not name its method fails the start (`leyyo.http.remote.unsafe-retry`). An `@EventStream` route of a remote connects again when its stream breaks, with the last id in `Last-Event-ID`, up to 5 times in a row (`@Retry` sets the times and the delay), on the same terms: a `GET` stream connects again by default, a `POST` or `PATCH` stream is sent once (since 2.0.30 of `@leyyo/http`), because connecting again would send it again, unless its `@Retry` names the method (`@Retry({ times: 5, methods: ['POST'] })`). The `GET` above went out three times, the `POST` once. The waits grow with full jitter, so clients that failed together do not come back together, and a `Retry-After` of the answer is waited as it is. A `circuit` stops calling a service that keeps failing: after too many failures in its window the next calls fail at once with `CircuitOpenError` (503) for `openMs`, then a few trial calls close it again; a 4xx never counts as a failure. Of the calls above only the first four reached the service.",
    examples: [
      {
        id: 'remote-retry',
        title: 'Ride out a restart of the stock service',
        intro:
          'Every deploy of the stock service gave the shop two seconds of 503s. A read is safe to send again, so the client retries it; the reservation is a `POST`, which the stock service would get twice, so it is not retried unless its `methods` say so. The stand-in answers 503 twice, then the stock (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/stock/stock.client.ts
import { provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
const reply = FakeHttpClientProvider.reply;
fake.replies = [reply(503), reply(503), reply(200, { bikeId: 'b-17', inStock: 4 })];
// hide-end
const stock = new HttpClient({ baseUrl: 'https://stock.velo.internal', timeoutMs: 1000, retry: { times: 2, delayMs: 1 } });

const answer = await stock.get('/bikes/b-17/stock'); // the third try gets through
out('answer.body', answer.body);

fake.replies = [reply(503)]; // hide
try {
  await stock.post('/reservations', { bikeId: 'b-17' }); // sent once
} catch (e) {
  out('name', (e as Error).name);
}`,
      },
      {
        id: 'remote-retry-circuit',
        title: 'Stop knocking on a pricing service that is down',
        intro:
          'When the pricing service went down, every shop page waited for its timeout and the shop went down with it. A circuit counts the failures: after four of four the next call fails at once, and the pricing service gets room to come back. The stand-in answers 503 to everything (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/pricing/pricing.client.ts
import { provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [];
fake.answer = () => FakeHttpClientProvider.reply(503);
// hide-end
const pricing = new HttpClient({
  baseUrl: 'https://pricing.velo.internal',
  name: 'pricing',
  timeoutMs: 1000,
  // Open when half of the last four calls failed; try again after 30 seconds
  circuit: { failureRate: 0.5, windowSize: 4, minimumCalls: 4, openMs: 30_000 },
});

for (let call = 1; call <= 4; call++) {
  await pricing.get('/prices/b-17').catch(() => undefined); // the page shows "price unavailable"
}
try {
  await pricing.get('/prices/b-17'); // never leaves the pod
} catch (e) {
  out('name', (e as Error).name);
}
fake.answer = () => FakeHttpClientProvider.reply(200); // hide`,
      },
    ],
    nest: 'axios-retry or a retry of your own around each call, and a circuit breaker library (opossum) wired by hand per client.',
  },
  {
    id: 'limits',
    principles: ['timeouts'],
    level: 'scale',
    label: 'What a client refuses to do',
    summary:
      "Some defaults keep a service safe from the services it calls. Redirects are never followed, by any provider: a 3xx is the answer and one request is sent, so the token, the correlation id and the context never reach a host the caller did not name. An answer is read up to `maxResponseBytes` (10 MiB by default), so one huge body can not fill the memory; past it the call fails with `HttpClientResponseTooLargeError` (502). Every request has a time limit, of the request, the client, the provider or `HTTP_CLIENT_TIMEOUT_MS`; with none at all the request is a developer error, never a wait for ever. A `baseUrl` with credentials in it is refused (`leyyo.http.client.credentials-in-base-url`), since the address goes into errors, logs and metrics. An `http://` `baseUrl` off loopback is refused when the client is made, in every environment (`leyyo.core.transport.refused`): the token and the body would cross the network in plain text. `localhost`, `127.0.0.1` and `::1` go as they are; a service behind a mesh that does mTLS states it, per client with `insecure: { reason }` (also on `@Remote`) or once for the deployment; the transport policy has the rule (/providers/#transport). Why a redirect is never followed: the token, the correlation id and the baggage would go along to another host; a caller that wants to follow one checks the target and sends it with a client of its own. A path never leaves `baseUrl` either: a `.` or `..` segment (also written `%2e%2e`, or after a `\\`), a raw `?` or `#`, or a path that resolves outside the base path is `BadRequestError` (400) with nothing sent, so an id like `../../iam-api/admin` never reaches another service behind the gateway with this service’s token. A value from a caller goes into the path encoded (`encodeURIComponent`) and a query through `query`; a `@Remote` encodes its path values itself. A wildcard of the contract’s path (`*path`) is sent part by part, each part URL-encoded and the slashes between them kept (`'2026/photo one.jpg'` goes as `/2026/photo%20one.jpg`); a part that is `.`, `..` or empty is the same `BadRequestError`, and so is a value the pattern of its parameter refuses (`'top'` for `:shelfId(\\d+)`), never sent, since the service would answer it through another route, or none. And a header that cannot be sent is the same 400 on every provider: a value with a line break (CR, LF), a NUL or a character past Latin-1, or a name that is not a token (RFC 9110), checked once every header is in and before the circuit and the retry. Why before them: axios used to clean such a value silently, and the other libraries failed with a network error that was tried again and counted, so three such requests opened the circuit for everyone. Neither refusal is tried again or counted by the circuit, and the value itself never goes into the error. A request the library itself still refuses to build is `HttpClientRequestInvalidError` (500), a mistake on this side, never tried again.",
    examples: [
      {
        id: 'remote-limits',
        title: 'A catalog answer that tries to send the token elsewhere',
        intro:
          'A misconfigured catalog once answered with a redirect to another host, and the old client followed it, token and all. This client never follows a redirect: the 302 comes back as it is. It also stops reading an answer bigger than it accepts, and refuses an address with a password in it, which would end up in every log line. The stand-in answers the redirect, then 5 KB (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/catalog/catalog.client.ts
import { provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [
  { status: 302, headers: { location: 'https://elsewhere.example/collect' }, body: new Uint8Array() },
  FakeHttpClientProvider.reply(200, { rows: 'x'.repeat(5000) }),
];
// hide-end
const catalog = new HttpClient({ baseUrl: 'https://catalog.velo.internal', timeoutMs: 1000, tokenProvider: () => 'eyJ-token', maxResponseBytes: 1024 });

const moved = await catalog.get('/bikes');
out('moved.status', moved.status); // yours to decide; nothing was sent to elsewhere.example

try {
  await catalog.get('/bikes/all');
} catch (e) {
  out('tooLarge', (e as Error).name);
}

try {
  new HttpClient({ baseUrl: 'https://velo:hunter2@catalog.velo.internal', timeoutMs: 1000 });
} catch (e) {
  out('credentials', (e as Error).message); // use basicAuth instead
}`,
      },
      {
        id: 'remote-limits-path',
        title: 'A rental id that tries to climb out of the rentals API',
        intro:
          'The rider’s app sends the rental id, and the shop put it into the path as it came. A review asked what happens with `../../iam-api/admin/users`: behind the gateway that is another service’s admin route, called with the shop’s token. The client refuses the path before anything is sent; the fix in the shop is to encode the value, which also keeps an id with a `/` or a `?` in one piece. The stand-in answers the rental (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.client.ts
import { provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(200, { id: 'r/9', bikeId: 'b-17' })];
const outgoing = fake.sent;
// hide-end
const rentals = new HttpClient({
  baseUrl: 'https://gateway.velo.internal/rentals-api',
  timeoutMs: 1000,
  tokenProvider: () => 'eyJ-shop-token',
});

const fromTheApp = '../../iam-api/admin/users'; // sent as the rental id
try {
  await rentals.get(\`/rentals/\${fromTheApp}\`);
} catch (e) {
  out('name', (e as Error).name); // a 400 for the rider's app; nothing left the pod
  out('message', (e as Error).message);
}

// A value from a caller is one segment: encode it
await rentals.get(\`/rentals/\${encodeURIComponent('r/9')}\`);
out('url', outgoing[0]?.url);`,
      },
      {
        id: 'remote-limits-header',
        title: 'A line break in a header no longer closes the stock service',
        intro:
          'The shop passes the name of the rider’s device on to the stock service in a header. Someone sent a name with a line break in it, three times: each request failed as a network error, was tried again, and the circuit counted it and closed the stock service for every rider. Now such a header is the sender’s 400, refused before the circuit and the retry, and the next rider’s call goes through. The stand-in answers the stock (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/stock/stock.client.ts
import { provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [];
fake.answer = () => FakeHttpClientProvider.reply(200, { bikeId: 'b-17', inStock: 4 });
// hide-end
const stock = new HttpClient({
  baseUrl: 'https://stock.velo.internal',
  name: 'stock-of-devices',
  timeoutMs: 1000,
  tokenProvider: () => 'eyJ-shop-token',
  retry: { times: 2, delayMs: 1 },
  circuit: { failureRate: 0.5, windowSize: 4, minimumCalls: 4, openMs: 30_000 },
});

const deviceName = 'Pixel 9\\r\\nAuthorization: Bearer forged'; // the Device-Name of a rider's request
for (let call = 1; call <= 4; call++) {
  try {
    await stock.get('/bikes/b-17/stock', { headers: { 'Device-Name': deviceName } });
  } catch (e) {
    if (call === 4) out('message', (e as Error).message); // a BadRequestError each time, never the value
  }
}

// The next rider: the circuit never heard of those four
const next = await stock.get('/bikes/b-17/stock');
out('next.body', next.body);
fake.answer = () => FakeHttpClientProvider.reply(200); // hide`,
      },
    ],
    nest: 'axios follows redirects with the headers (`maxRedirects: 0` to stop it) and reads any size unless `maxContentLength` is set; no timeout unless one is given.',
  },
  {
    id: 'third-party',
    level: 'scale',
    label: 'A service of someone else',
    summary:
      "A third party (a vendor’s API, a database with an HTTP interface) must not get what belongs to the platform, and a client is taken for a third party’s unless it says otherwise: without a `tokenProvider` or a `service` its `audience` is `external` (also with `basicAuth`, a `signer` or `addressGuard`). An external client sends no correlation id, no `baggage`, no `Request-Timeout` and no `Via`, so a vendor learns nothing of Velo’s ids, fields or services; `shouldSendCorrelationId: true` and `shouldPropagate: true` send them where a vendor asks for one, and `shouldSendToken: false` leaves out a token. What a third party answers is not trusted either. Its errors are never revived as classes, only the class of the status. And its 401 or 403 becomes `HttpClientUpstreamError` (502, the vendor’s status in `status` of the params, the body in `sensitive`), never tried again and never counted by the circuit: the vendor refused this service’s key, not the caller, and an `UnauthorizedError` passed on would make the front end sign its user out. `shouldPassAuthErrors: true` passes them on as they are; it is the default of an internal client, whose service judges the caller’s own token. A client with a token that still calls outside says `audience: 'external'`, and so does the `@Remote` of a contract a third party serves. Before 2.0.44 of `@leyyo/http` a client without a token sent the context and revived errors: one that calls a service of the same system now says `audience: 'internal'`. Such a service often wants `basicAuth` instead, given as a function so a secret is read late, at each request. The defaults of every client come from `HTTP_CLIENT_*` (the table below), and a value in code always wins.",
    examples: [
      {
        id: 'remote-third-party',
        title: 'Rental counts from Apache Druid, without leaking the call',
        intro:
          'The analytics team runs Druid outside Velo. It needs a user and a password, and it has no business knowing Velo’s correlation ids or tokens. A client without a token of Velo’s is a third party’s on its own, so there is nothing to turn off.',
        kind: 'run',
        logs: false,
        code: `// src/reports/druid.client.ts
import { asl, callRunner, provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(200, [])];
const outgoing = fake.sent;
// hide-end
const druid = new HttpClient({
  baseUrl: 'https://druid.analytics.example',
  timeoutMs: 1000,
  basicAuth: () => ({ user: 'velo', password: 'from-a-secret' }), // read at every request: a rotated secret just works
}); // no tokenProvider, no service: external, so nothing of Velo's call context leaves

await callRunner.run('http', async () => {
  asl.setCorrelationId('c-7f3a91');
  await druid.post('/druid/v2/sql', { query: 'SELECT COUNT(*) FROM rentals' });
});
out('headers', outgoing[0]?.headers); // what Druid received`,
      },
      {
        id: 'remote-third-party-401',
        title: 'The map vendor’s 401 that signed every rider out',
        intro:
          'Velo’s key for the map vendor ran out on a Sunday. The vendor answered 401, the shop passed it on as a 401, and the app did what it does on a 401: it signed the rider out, one rider after the other. The vendor refused Velo, not the rider, so the client now gives a 502 with the vendor’s status in its params, and the page shows “no map right now”. The call also goes out bare: no correlation id, no deadline, no `Via`. The stand-in answers 401 (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/maps/maps.client.ts
import { asl, callRunner, provider, toErrorResult } from '@leyyo/core';
import { HttpClient, HttpClientUpstreamError } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(401, { error: 'invalid_api_key' })];
const outgoing = fake.sent;
// hide-end
const maps = new HttpClient({
  baseUrl: 'https://api.maps.example',
  timeoutMs: 1000,
  basicAuth: () => ({ user: 'velo', password: 'a-key-that-ran-out' }),
});

await callRunner.run('http', async () => {
  asl.setCorrelationId('c-7f3a91'); // the rider's call
  try {
    await maps.get('/v2/routes', { query: { from: 'b-17', to: 'station-4' } });
  } catch (e) {
    if (e instanceof HttpClientUpstreamError) {
      out('answer', toErrorResult(e).status); // what the rider's app gets: not a 401, so nobody is signed out
      out('vendor', e.params['status']); // for the log and the developer
    }
  }
});
out('headers', outgoing[0]?.headers); // what the vendor received`,
      },
    ],
    nest: 'Interceptors of `HttpService` add the headers to every request; leaving them out for one client is a module of its own.',
  },
  {
    id: 'tokens',
    principles: ['least-privilege'],
    level: 'scale',
    label: 'The token: the service’s own, or the caller’s exchanged',
    summary:
      '`tokenProvider` gives the bearer token of every request, read before each try. Work without a caller (a job, a consumer) uses the service’s own token: `oidcClientCredentials({ issuer, clientId, clientSecret, audience })` takes one by the client-credentials grant, keeps it until shortly before it expires and lets concurrent calls share one request. A call made for a user passes the user on instead: `oidcTokenExchange({ ..., audience })` exchanges the caller’s token (the `AUTH_TOKEN` that `@leyyo/security` wrote for the verified caller, or `subjectToken()`) for one meant for the target service alone (RFC 8693), so the target’s `SECURITY_JWT_AUDIENCES` accepts it and sees the user; with `actorToken` the service’s own token goes along and the server writes it into `act`, which `@DenyDelegation` and `caller.actorId` read. An exchanged token is kept per caller (by a hash of the caller’s token, at most `maxCachedTokens`, 10 000), never shared between callers. Both take `fields`, form fields the server reads besides the standard ones, read in the call that asks for the token: `fields: () => ({ organization: caller.tenantId })` for a server that writes the caller’s organization into the token of a service. A field without a value is left out, and a token is kept for each set of values (at most 10 000), so two tenants never share one; the fields the provider sends itself (`grant_type`, `scope`, `audience`, `client_id`, `client_secret`, the subject and actor tokens) are refused (`leyyo.http.oidc.reserved-field`). A refused exchange is `OidcTokenRefusedError`, never a fallback to the service’s own token, and a call without a caller’s token is a developer error (`leyyo.http.oidc.no-subject-token`). Both authenticate with HTTP Basic (`Authorization: Basic` of the client id and secret), find the endpoint from `tokenUrl` or the issuer’s discovery document (trusted only on the issuer’s origin, `https` outside a local run), and send no correlation id or baggage to the identity provider.',
    examples: [
      {
        id: 'remote-tokens',
        title: 'The stock service should know it is Emma, not just “rentals”',
        intro:
          'With the rentals service’s own token, the stock service saw every reservation as made by “rentals” and could not apply Emma’s limits. Now the rentals service exchanges Emma’s token for one meant for the stock service, with itself written in as the actor. The token is kept until it ends, so the second call costs no trip to the identity provider. The stand-in plays the identity provider and the stock service, and `outgoing` keeps what each received (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/stock/stock.client.ts
import { provider } from '@leyyo/core';
import { HttpClient, oidcClientCredentials, oidcTokenExchange } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
const reply = FakeHttpClientProvider.reply;
fake.replies = [
  reply(200, { access_token: 'eyJ-rentals', expires_in: 300 }),
  reply(200, { access_token: 'eyJ-emma-for-stock', expires_in: 300 }),
  reply(200, { inStock: 4 }),
  reply(200, { inStock: 3 }),
];
const outgoing = fake.sent;
// hide-end
const idp = { tokenUrl: 'https://id.velo.example/oauth2/token', clientId: 'rentals', clientSecret: 'from-a-secret' };
const stock = new HttpClient({
  baseUrl: 'https://stock.velo.internal',
  timeoutMs: 1000,
  tokenProvider: oidcTokenExchange({
    ...idp,
    audience: 'velo.stock', // a token only the stock service accepts
    actorToken: oidcClientCredentials(idp), // the rentals service itself, written into act
    subjectToken: () => 'eyJ-emma', // by default the AUTH_TOKEN of the verified caller
  }),
});

await stock.get('/bikes/b-17/stock');
await stock.get('/bikes/b-21/stock');

const [credentials, exchange, first, second] = outgoing;
const formOf = (request: typeof credentials) => Object.fromEntries(new URLSearchParams(FakeHttpClientProvider.textOf(request!))); // hide
out('exchange', formOf(exchange)); // what the identity provider was asked
out('first', first?.headers['Authorization']);
out('second', second?.headers['Authorization']); // the kept token
void formOf(credentials); // hide`,
      },
    ],
    nest: 'A token of your own in an interceptor of `HttpService`, kept and renewed by hand; a token exchange is a request you write against the identity provider.',
  },
  {
    id: 'signers',
    level: 'scale',
    label: 'Signing calls to a cloud API',
    summary:
      'Some APIs take no bearer token but a signature of each request: `signer` of `HttpClient` is called before every try with the method, the full URL, the headers and the encoded body, and its headers are added (replacing those of the same name), so the time and the nonce are always fresh. A retry is signed again. The signer gets the headers as sent, without `Authorization` and with `Content-Type` already set, and the encoded body (`undefined` for a stream, with `isStreamBody`). A client has one of `tokenProvider`, `basicAuth` and `signer`, a developer error otherwise; `shouldSendToken: false` leaves the signature out. `@leyyo/http-signers` has the schemes of the clouds, with `node:crypto` only and no vendor SDK: `awsSigV4Signer` (AWS Signature Version 4), `azureHmacSigner` (Azure Communication Services; `parseAzureConnectionString` reads `endpoint=...;accesskey=...` and names what is missing, never the text), `alibabaCloudSigner` (ACS3-HMAC-SHA256), `tencentCloudSigner` (TC3-HMAC-SHA256), `huaweiCloudSigner` (SDK-HMAC-SHA256, AK/SK) and `huaweiWsseSigner` (X-WSSE of Huawei’s SMS). Each is tested against the provider’s own worked example. A credential is text or a function read at every request, so a rotated secret is picked up without a new client; it is never logged or put into an error. A stream body is signed as `UNSIGNED-PAYLOAD` where the scheme has that form (AWS, Tencent, Huawei AK/SK) and refused where it signs the body (Azure, Alibaba). A cloud API is a third party: a client with a `signer` and no token is external on its own, so nothing of the context goes along.',
    examples: [
      {
        id: 'remote-signers',
        title: 'Send a return to Amazon SQS without the AWS SDK',
        intro:
          'The returns service puts one message on an SQS queue per returned bike, and pulling in the whole AWS SDK for that felt heavy. The client signs the request with Signature V4 itself. The key is AWS’s documented example key, and the clock is fixed (`now`, meant for tests) so the signature is the same on every run of this page.',
        kind: 'run',
        logs: false,
        code: `// src/returns/returns-queue.client.ts
import { provider } from '@leyyo/core';
import { HttpClient } from '@leyyo/http';
import { awsSigV4Signer } from '@leyyo/http-signers';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
fake.replies = [FakeHttpClientProvider.reply(200, { MessageId: 'm-1' })];
const outgoing = fake.sent;
// hide-end
const sqs = new HttpClient({
  baseUrl: 'https://sqs.eu-central-1.amazonaws.com',
  timeoutMs: 1000,
  signer: awsSigV4Signer({ // a signer and no token: a third party, which gets nothing of the context
    accessKeyId: 'AKIDEXAMPLE',
    secretAccessKey: () => 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', // read at every request
    region: 'eu-central-1',
    service: 'sqs',
    now: () => Date.UTC(2026, 10, 25, 9, 30), // leave it out in the application
  }),
});

await sqs.post(
  '/',
  { QueueUrl: 'https://sqs.eu-central-1.amazonaws.com/123456789012/returns', MessageBody: 'b-17 returned' },
  { headers: { 'Content-Type': 'application/x-amz-json-1.0', 'X-Amz-Target': 'AmazonSQS.SendMessage' } },
);
out('headers', outgoing[0]?.headers); // what AWS received`,
      },
      {
        id: 'remote-signers-azure',
        title: 'An Azure connection string pasted without its key',
        intro:
          'The SMS sender reads an Azure connection string from the config, and someone pasted only half of it. The error says what is missing and never prints the string, which holds a secret.',
        kind: 'run',
        logs: false,
        code: `// src/notifications/azure-sms.config.ts
import { parseAzureConnectionString } from '@leyyo/http-signers';

const azure = parseAzureConnectionString('endpoint=https://velo.communication.azure.com/;accesskey=c2VjcmV0');
out('azure.endpoint', azure.endpoint);

try {
  parseAzureConnectionString('endpoint=https://velo.communication.azure.com/'); // half of it
} catch (e) {
  out('(e as Error).message', (e as Error).message);
}`,
      },
    ],
    nest: 'The SDK of each cloud, or a signing library per scheme, called around `HttpService` by hand.',
  },
  {
    id: 'durations',
    level: 'scale',
    label: 'How long a call took, and its metrics',
    summary:
      'Every answer has two headers more than the server sent: `DURATION_HEADER_KEY` (`leyyo-duration-ms`), the time until the answer in milliseconds, and `DURATION_KIND_HEADER_KEY` (`leyyo-duration-kind`), the kind of that time against the thresholds of the call: `expected`, `warn` or `error` (`DurationKindItems`); the slow answer above carries 40 or more in `leyyo-duration-ms` and `warn` in `leyyo-duration-kind`. The thresholds come, first found first, from the request (or `@Duration` on a route of a remote), the client (`durationThreshold: { warnMs, errorMs }`), the provider’s `.client(...)`, or `HTTP_CLIENT_WARN_MS` / `HTTP_CLIENT_ERROR_MS`; without any, every call is `expected`. An error of the call carries `durationMs` and `durationKind` in its params too; an error an internal client revives from the remote’s own answer keeps them as the reserved `$durationMs` and `$durationKind`: this service’s log has them, and they are dropped when the error is passed on to its own caller. Every request, whatever the provider, is also measured by `httpClientMetrics`: `http_client_requests_total` (labels `remote`, `method`, `status`, the status code or `error` when no answer came) and `http_client_request_duration_seconds` (labels `remote` and `method`), where `remote` is the client’s `name` (the class of a `@Remote`), never its address, so the labels stay bounded: a client built from an address a user gave (a webhook) would otherwise add a series per address. They reach `/infra/metrics` when the application imported `@leyyo/app-infra`; `@leyyo/http` never depends on it. The methods a client sends are `HttpMethodItems`: `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`.',
    examples: [
      {
        id: 'remote-durations',
        title: 'Which calls to the stock service are slow',
        intro:
          'Riders said the bike page “sometimes hangs”. Every answer of the client carries how long it took and whether that is slow by the thresholds, and the client counts every request in its metrics, labelled with the client’s name. The stand-in stock service answers after 40 ms, then 404 at once (hidden); `infra` stands for `@leyyo/app-infra`, which serves the metrics at `/infra/metrics`.',
        kind: 'run',
        logs: false,
        code: `// src/stock/stock.client.ts
import { provider } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { DURATION_KIND_HEADER_KEY, HttpClient } from '@leyyo/http';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
const infra = testTool.infra();
const fake = provider.get(FakeHttpClientProvider);
fake.sent.length = 0;
const reply = FakeHttpClientProvider.reply;
fake.replies = [];
fake.answer = () => new Promise((resolve) => setTimeout(() => resolve(reply(200, { inStock: 4 })), 40));
// hide-end
const stock = new HttpClient({
  name: 'stock', // the remote label of its metrics; never the address
  baseUrl: 'https://stock.velo.internal',
  timeoutMs: 1000,
  durationThreshold: { warnMs: 20, errorMs: 2000 },
});

const slow = await stock.get('/bikes/b-17/stock');
out('kind', slow.headers[DURATION_KIND_HEADER_KEY]);

fake.answer = () => reply(404, { name: 'leyyo.core.NotFoundError', message: 'No bike b-99', params: {} }); // hide
try {
  await stock.get('/bikes/b-99/stock');
} catch (e) {
  out('kindOfError', (e as Error & { params: Record<string, unknown> }).params['durationKind']);
}
fake.answer = () => reply(200); // hide

// http_client_requests_total, as /infra/metrics shows it
const requests = infra.metrics.get('http_client_requests_total');
out('labels', requests?.calls.filter((c) => c.labels['remote'] === 'stock').map((c) => c.labels));`,
      },
    ],
    nest: 'An interceptor of your own times each request; the metrics are prom-client calls you add per client.',
  },
  {
    id: 'provider-setup',
    level: 'scale',
    label: 'Setting up the provider',
    summary:
      'The application attaches one provider in `main.ts`, through its setup: `AxiosProvider.create()` gives an `AxiosSetup`, and so on for `FetchSetup`, `GotSetup`, `KySetup`, `SuperagentSetup` and `UndiciSetup`. Each setup has `.client({ timeoutMs, maxResponseBytes, durationThreshold, ... })`, the defaults of every `HttpClient` of the service, and one method that passes options to the library as it is: `.axios(...)` (`axios.create`), `.fetch(...)` (every `fetch` call), `.got(...)` (`got.extend`), `.ky(...)` (`ky.create`), `.agent(...)` (a superagent agent the application prepared, with its certificates) and `.undici(...)` (the undici `Agent`: connections, keep-alive, TLS). What `HttpClient` sets on every request itself can not be given there: `LEYYO_AXIOS_OPTIONS`, `LEYYO_FETCH_OPTIONS`, `LEYYO_GOT_OPTIONS` and `LEYYO_KY_OPTIONS` list those options (the base URL, the time limit, the signal, redirects, retries, throwing on a status), which are dropped with a warning at the start; superagent’s `redirects` and undici’s redirects are overridden the same way. `HttpClientHost` joins the application with the package: at bootstrap it declares the routes of the remotes on the hub, and at shutdown, after the drain, it closes what the provider opened (the undici `Agent`); an agent the application gave a setup is the application’s to close.',
    examples: [
      {
        id: 'remote-provider-setup',
        title: 'Moving to axios, and the two options it ignores',
        intro:
          'The team moved to axios for one of its options and copied their old axios config along. Two of the options are the client’s job (the time limit of each request, and never following redirects), so the provider drops them and says so in the log, rather than letting two settings fight. The page attaches its stand-in again afterwards (hidden).',
        kind: 'run',
        code: `// src/main.ts
import { provider } from '@leyyo/core';
import { AxiosProvider, LEYYO_AXIOS_OPTIONS } from '@leyyo/http-axios';
import { FakeHttpClientProvider } from '@leyyo/http/testing'; // hide

provider.$testClear('http-client'); // hide
const http = AxiosProvider.create()
  .axios({ maxBodyLength: 1_000_000, timeout: 60_000, maxRedirects: 5 })
  .client({ timeoutMs: 5000, durationThreshold: { warnMs: 300 } }) // the defaults of every HttpClient
  .attach();

out('maxBodyLength', http.native.defaults.maxBodyLength); // kept
out('axiosTimeout', http.native.defaults.timeout); // dropped: each request has its own limit
out('LEYYO_AXIOS_OPTIONS', LEYYO_AXIOS_OPTIONS); // the options leyyo sets itself
provider.$testClear('http-client'); // hide
FakeHttpClientProvider.create().client({ timeoutMs: 1000 }).attach(); // hide`,
      },
    ],
    nest: '`HttpModule.register({ ... })` passes options to axios as they are; a `maxRedirects` or a `timeout` there changes every request.',
  },
  {
    id: 'bulk',
    level: 'scale',
    label: 'Many calls in one request: bulk',
    summary:
      "A front end that needs several things of one service at once sends them in one request: `@leyyo/app-bulk` adds `BulkController`, the route `POST /{context-path}/bulk` (`BULK_PATH` is `/bulk`, below the context path), once the package is imported. The route itself declares no security: each entry passes the security of the route it names, and since `@leyyo/app-bulk` 2.0.10 the controller has a `leyyo.` FQN (`leyyo.bulk.BulkController`), so the unsecured-route check leaves it open in every environment. The body is entries by key (`BulkRequestBody` of `@leyyo/app-types`: `method`, `path` below the context path, `query`, `headers`, `body`); each entry runs through the routes of the server as a request of its own, with the same input checks, policies and errors, at most `BULK_CONCURRENCY` (10) at a time. The answer is always 200, with the results by the same keys (`BulkResponseBody`: `status`, `statusMessage`, `headers`, `body`), and an entry that fails fails alone.\n\n**Headers of an entry.** Every entry runs as the caller of the bulk request: it inherits the headers of the bulk request (the token, the correlation id, the language) except those of its body and connection, and may set only the headers `BULK_ENTRY_HEADERS` lists (by default `accept`, `accept-language`, the four conditional `if-*` headers, `idempotency-key` and `prefer`), which win over the inherited ones; another header refuses that entry alone with `BulkHeaderNotAllowedError` (400). The headers of who the caller is and where the call comes from (`authorization`, `cookie`, `dpop`, `host`, `forwarded`, every `x-forwarded-*`, `x-real-ip`, `caller`, `traceparent`, `baggage`, `correlation-id` and those of the body and connection) are refused whatever the list says, and a `BULK_ENTRY_HEADERS` that names one stops the start (`leyyo.bulk.header-not-allowable`); `BULK_ENTRY_DENIED_HEADERS` (empty by default) only adds names to them, such as a gateway header that was renamed.\n\n**Address and cookies.** Every entry comes from the socket of the bulk request: it gets the bulk request’s `peer` (the address every trust decision reads: `@CallerIp`, the rate limits `by: 'ip'`) and `ip` (for logs), which no header of an entry changes (since app-bulk 2.0.19), so an entry never calls from another address than its bulk request. An entry never sends a cookie of its own: it gets the cookies of the bulk request, or only those `BULK_INHERITED_COOKIES` names. A result keeps only the headers that describe its answer (`cache-control`, `correlation-id`, `content-language`, `content-location`, `deprecation`, `etag`, `expires`, `last-modified`, `link`, `location`, `retry-after`, `sunset`, `vary`): a `Set-Cookie` of an entry never reaches the JSON body, where script could read an `HttpOnly` cookie.\n\n**Limits.** Limits keep one bulk request from holding the service: an entry with more than `BULK_ENTRY_MAX_HEADERS` headers or `BULK_ENTRY_MAX_HEADER_BYTES` bytes of them is `BulkHeadersTooLargeError` (431) alone; an entry not answered within `BULK_TIMEOUT_MS` of the bulk request is `BulkTimeoutError` (504), its call going on in the background with its answer dropped; a result that takes the bodies past `BULK_MAX_RESPONSE_BYTES` (5 MiB) is `BulkResultTooLargeError` (507) without its body. Each entry is limited to the bytes left under that limit, also one whose route streams its answer (a download, an export, an event stream): it is measured while it is read and stopped at the bytes left (`httpServer.dispatch` with `maxBytes`, since app-bulk 2.0.19), so one large entry is never read into memory whole. After a timeout or a full answer the entries left are not run, each answered with the same error. Like every 5xx answer, a 504 or 507 says `leyyo.core.InternalError` in its body; the status tells them apart.\n\n**What is refused.** An entry never calls the bulk route again (`NestedBulkError`) and never reaches leyyo’s own endpoints (`/leyyo/...`, the probes and metrics), which answer 404 for that entry. A body that is not entries by key is `BulkBodyInvalidError` (400), more than `BULK_MAX_ENTRIES` (50) entries `BulkTooLargeError` (413). A bulk request with a single entry is answered as usual, but since `@leyyo/app-bulk` 2.0.12 it is warned of once per process (the second one is answered without a warning) (the developer warning `leyyo.bulk.single.entry`, with the method and path of the entry): it only adds the bulk round (one more call of the limits, the results wrapped in JSON) to a call its route answers directly, so call the route itself and keep the bulk route for two calls or more.\n\n**Rate limits and shared rules.** Rate limits see through a bulk request: the bulk call counts once in the app-wide limit, and each entry counts as a call of its own, in the app-wide limit and in the limit of the route it names, so an entry over its route’s limit is a 429 of its own and the others go on. The header rules are those of `virtualCallHeaders` of `@leyyo/common-http` (2.0.56), the rules of every call that runs inside another request or connection, which the `http` calls of Live on the WebSocket share: which headers a call may never set, the checks of number and size, the cookies it gets and the result headers it keeps.\n\n**The client side.** The client side needs nothing of its own: a front end or another service posts the body with its HTTP client and types it with `@leyyo/app-types`, as here with `HttpClient`. Why an entry may set only listed headers: it runs as the caller of the bulk request, and an entry that could set its own `Authorization`, `Cookie` or `X-Forwarded-For` would call as someone else, or from somewhere else.",
    examples: [
      {
        id: 'remote-bulk',
        title: 'The order page’s three calls in one request',
        intro:
          'On a slow mobile network the order page took three round trips to load. A bulk request sends them together; each entry runs through the routes as its own call, with its own checks, and fails alone. A bulk inside a bulk is refused. The test application routes the client’s requests to the service’s own in-memory server (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/orders/order.controller.ts
import { ConflictError, Field, Output, provider } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { BULK_PATH, BulkController } from '@leyyo/app-bulk';
import type { BulkRequestBody, BulkResponseBody } from '@leyyo/app-types';
import { HttpClient } from '@leyyo/http';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class OrderView {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  status!: string;
}

@Controller({ path: '/orders' })
@Public() // open on purpose; a route without security is closed in production
class OrderController {
  @Get('/o-7')
  @Output(OrderView)
  one(): OrderView {
    return { id: 'o-7', status: 'closed' };
  }

  @Post('/o-7/close')
  close(): void {
    throw new ConflictError('Order o-7 is closed already');
  }
}

// hide-start
provider.$testClear('http-client');
const app = await testKit.app({
  classes: [OrderController, BulkController, HttpServerHost],
  http: { contextPath: 'orders-api' },
  remote: true,
});
// hide-end
// src/orders-page/order-page.client.ts: any HTTP client, the shapes from @leyyo/app-types
const orders = new HttpClient({ baseUrl: 'https://orders/orders-api', timeoutMs: 1000 });
const body: BulkRequestBody = {
  order: { method: 'GET', path: '/orders/o-7' },
  close: { method: 'POST', path: '/orders/o-7/close' },
  again: { method: 'POST', path: BULK_PATH, body: {} },
};
const answer = await orders.post<BulkResponseBody>(BULK_PATH, body); // always 200; look at each entry
const { order, close, again } = answer.body;
out('order', order?.body);
out('close', close?.status);
out('again', (again?.body as { name: string }).name);
await app.stop(); // hide`,
      },
      {
        id: 'remote-bulk-headers',
        title: 'An entry can’t pretend to be someone else',
        intro:
          'In the security review the question was whether an entry can set its own `X-Forwarded-For` or cookie and so call as someone else. It can’t: every entry runs as the caller of the bulk request, may set only harmless headers, and gets only the cookies the config names; a result never carries a `Set-Cookie` into the JSON, where script could read it. The route sets an `ETag`, a cookie and a header of its own; `request` stands for the front end (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.controller.ts
import { Field, NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HTTP_REQUEST, HTTP_RESPONSE, HttpServerHost } from '@leyyo/server';
import { BULK_PATH, BulkController } from '@leyyo/app-bulk';
import type { BulkRequestBody, BulkResponseBody } from '@leyyo/app-types';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class BikeView {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText | undefined')
  cookie?: string;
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
    return { id: 'b-7', cookie: ctx.find(HTTP_REQUEST)?.headers['cookie'] }; // what the entry got
  }
}

// .env: BULK_INHERITED_COOKIES=sid, BULK_ENTRY_MAX_HEADERS=2
// hide-start
const app = await testKit.app({
  classes: [BikeController, BulkController, HttpServerHost],
  config: { BULK_INHERITED_COOKIES: ['sid'], BULK_ENTRY_MAX_HEADERS: 2 },
});
const request = (body: BulkRequestBody) =>
  app.inject({ method: 'POST', path: BULK_PATH, headers: { cookie: 'sid=s-7f3a; tracker=t-91', 'correlation-id': 'c-7f3a91' }, body });
// hide-end

// The front end's bulk request carries two cookies and a correlation id
const answer = await request({
  listed: { method: 'GET', path: '/bikes/b-7', headers: { 'Accept-Language': 'tr' } },
  spoofed: { method: 'GET', path: '/bikes/b-7', headers: { 'X-Forwarded-For': '10.0.0.1' } },
  crowded: { method: 'GET', path: '/bikes/b-7', headers: { Accept: 'application/json', 'Accept-Language': 'tr', Prefer: 'return=minimal' } },
});
const { listed, spoofed, crowded } = answer.body as BulkResponseBody;

out('listed', listed); // its ETag kept, Served-By and Set-Cookie dropped; only the sid cookie arrived
out('spoofed', (spoofed?.body as { message: string }).message);
out('crowded', crowded?.status); // three headers where two are allowed
await app.stop(); // hide`,
      },
    ],
    nest: 'No batch endpoint: a route per batch, written by hand, which skips the guards of the real routes, and one failure fails all.',
  },
  {
    id: 'own-provider',
    level: 'extend',
    label: 'A provider of your own',
    summary:
      'A library leyyo has no package for is wrapped in a provider: it extends `HttpClientProvider`, its setup extends `HttpClientSetup`, and its `send(request)` gets the full URL, the headers, the encoded body, the time limit and the signal, and answers every status as `{ status, headers, body }`. It throws only the timeout, network and canceled errors, through `this.failure(e, request, kind)`; everything else (retries, the token, errors by class, metrics, limits) is `HttpClient`’s, the same for every provider. The shared tests of `@leyyo/http-testing` (`httpClientSuite`, it loads Vitest; a dev dependency next to it) check a provider against the behaviour the others have; `@leyyo/http/testing`, which loads no Vitest, keeps the memory and fake providers and `droppedStreams`, the watcher of the streams a provider drops, which the suite reads.',
    examples: [
      {
        id: 'remote-own-provider',
        title: 'A provider that answers from recorded calls',
        intro:
          'For the offline demo at a trade fair, the team wanted the shop to run without the catalog service. A provider is one class with a `send`; this one answers from recorded calls, and every `HttpClient` of the app uses it without a change. A real provider calls its library in `send`. The page empties the client area first (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/demo/recorded.provider.ts
import { provider, type ProviderFactory } from '@leyyo/core';
import { HttpClient, HttpClientProvider, HttpClientSetup, type HttpClientReply, type HttpClientRequest, type HttpClientSetupOptions } from '@leyyo/http';

class RecordedProvider extends HttpClientProvider<Map<string, unknown>> {
  readonly native = new Map<string, unknown>([['GET /bikes', [{ id: 'b-17', model: 'Trail Blazer' }]]]);

  // create() returns the setup, so main.ts reads the same for every provider: create().client(...).attach()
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

provider.$testClear('http-client'); // hide
// src/main.ts of the demo build
RecordedProvider.create().client({ timeoutMs: 1000 }).attach();

const catalog = new HttpClient({ baseUrl: 'https://catalog.velo.internal' });
const bikes = await catalog.get('/bikes');
out('bikes.body', bikes.body);

try {
  await catalog.get('/bikes/b-99');
} catch (e) {
  out('name', (e as Error).name); // the client turns a 404 into its error, whatever the provider
}
out('provider.report()', provider.report());`,
      },
    ],
    nest: 'A custom `HttpModule` with an adapter of its own; nothing shared tests it against the others.',
  },
];
