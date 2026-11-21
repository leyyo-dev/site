/**
 * The remote client page (`/http/remote/`): `HttpClient` and `@Remote` of `@leyyo/http`
 * (leyyo/http-mono) seen from the requests they send and the errors they give back. The network is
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
    label: 'What a request carries',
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
  FakeHttpClientProvider.reply(404, { name: 'NotFoundError', message: 'No rental r-9', params: {} }),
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
];
