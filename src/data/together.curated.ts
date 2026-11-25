/**
 * The server and remote together page (`/server-and-remote/`), in four parts (one contract at both
 * ends; versions, time limits and where the contract lives; a stream of events): one contract of `@leyyo/common-http`,
 * served by a controller that extends it (`@leyyo/server`) and called by a remote that extends it
 * (`@leyyo/http`), so `self.controller` and `remote.client` are the same class seen from both ends.
 * The test kit (`remote: true`) points the remote at the application's own in-memory server.
 * Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate together` (`commands/examples.cjs`); its outputs go into
 * `together.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const TOGETHER_SECTIONS: readonly PiiSink[] = [
  {
    id: 'one-contract',
    principles: ['single-source', 'dry'],
    level: 'beginner',
    label: 'One contract, two ends',
    summary:
      'The contract names the routes, their inputs, outputs and errors once. The rentals service serves it with a controller that extends it and writes the bodies; the shop calls it with a remote that extends it and writes nothing. What the controller returns arrives at the shop as the same DTO class; what it throws, as the same error class; what the server’s input pipeline refuses comes back as the same `ValidationError`, with the paths of its items. A change of the contract is a type error at both ends, and the contract lives in the types package of the service, which both depend on.',
    examples: [
      {
        id: 'together-one-contract',
        title: 'The shop rents a bike from the rentals service',
        intro:
          'In production the remote reaches the other service over the network; here the test kit sends it to the in-memory server of the same application.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, Field, Input, NotFoundError, Output, ValidationError } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Post, Throws } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { MinLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.rentals');

// The contract: in the types package of the rentals service.
class BikeIdDto {
  @Path() @Field('leyyo.core.PlainText') @MinLength(3) bikeId!: string;
}
class BookDto {
  @Path() @Field('leyyo.core.PlainText') bikeId!: string;
  @Field('leyyo.core.Integer') hours!: number;
}
class RentalDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.Integer') totalEur!: number;
}
@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken' })
class BikeTakenError extends ConflictError {}

@HttpApi('/bikes')
class BikeApi {
  @Get('/:bikeId')
  @Input(BikeIdDto)
  @Output(RentalDto)
  @Throws(NotFoundError)
  current(input: BikeIdDto): Promise<RentalDto> {
    return contract(input);
  }
  @Post('/:bikeId/rentals')
  @Input(BookDto)
  @Output(RentalDto)
  @Throws(BikeTakenError)
  book(input: BookDto): Promise<RentalDto> {
    return contract(input);
  }
}

// self.controller: the rentals service serves the contract.
@Controller()
@Public()
class BikeController extends BikeApi {
  override async current(input: BikeIdDto): Promise<RentalDto> {
    if (input.bikeId !== 'b-17') {
      throw new NotFoundError({ entity: 'bike', id: input.bikeId });
    }
    return Object.assign(new RentalDto(), { id: 'r-1042', totalEur: 27 });
  }
  override async book(input: BookDto): Promise<RentalDto> {
    if (input.bikeId === 'b-17') {
      throw new BikeTakenError({ bikeId: input.bikeId });
    }
    return Object.assign(new RentalDto(), { id: 'r-1043', totalEur: input.hours * 9 });
  }
}

// remote.client: the shop calls the same contract.
@Remote({ baseUrl: 'http://rentals/rentals-api', timeoutMs: 1000 })
class BikeRemote extends BikeApi {}

const app = await testKit.app({
  classes: [BikeController, BikeRemote, HttpServerHost],
  http: { contextPath: 'rentals-api' },
  remote: true,
});
const bikes = app.get(BikeRemote);
const outcome = async (call: () => Promise<RentalDto>) => {
  try {
    const rental = await call();
    return { isRentalDto: rental instanceof RentalDto, rental };
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown>; items?: { params: Record<string, unknown> }[] };
    return {
      error: error.constructor.name,
      isSameClass: e instanceof BikeTakenError || e instanceof NotFoundError || e instanceof ValidationError,
      // The time of the call is left out.
      params: Object.fromEntries(Object.entries(error.params).filter(([k]) => !k.startsWith('duration'))),
      ...(error.items === undefined ? {} : { paths: error.items.map((i) => i.params['path']) }),
    };
  }
};
out('the shop calls', {
  'current(b-17)': await outcome(() => bikes.current(Object.assign(new BikeIdDto(), { bikeId: 'b-17' }))),
  'current(b-99)': await outcome(() => bikes.current(Object.assign(new BikeIdDto(), { bikeId: 'b-99' }))),
  'book(b-21, 3 hours)': await outcome(() => bikes.book(Object.assign(new BookDto(), { bikeId: 'b-21', hours: 3 }))),
  'book(b-17)': await outcome(() => bikes.book(Object.assign(new BookDto(), { bikeId: 'b-17', hours: 2 }))),
  'current(b)': await outcome(() => bikes.current(Object.assign(new BikeIdDto(), { bikeId: 'b' }))),
});
await app.stop();`,
      },
    ],
    nest: 'A controller and a client have nothing in common: the client is written from the controller by hand or generated from the OpenAPI document, and an error reaches the caller as a status and a body.',
  },
  {
    id: 'versions',
    level: 'expert',
    label: 'A new version of a route, at both ends',
    summary:
      'A route that changes in a way old callers can not take gets a second method in the contract with `@Version(2)`, beside the first. The controller serves both; a caller that moved to the new contract calls the new method and its remote names the version in `Accept` (and in `Content-Type` for a body) on its own, while a caller still on the old types package calls the old method and names none. So the service and its callers move one at a time, and the old method is removed only when the last caller has moved. Both ends read versions alike, through `mediaVersion` of `@leyyo/common-http`: the remote writes `mediaVersion.of(type, version)` (nothing for version 1, so an old caller’s requests stay byte for byte) and the server picks the method with `mediaVersion.pick`, answering 406 `UnacceptableVersionError` for a version it does not have; the remote reads that answer back as the same class.',
    examples: [
      {
        id: 'together-versions',
        title: 'The price of a rental becomes an object',
        intro:
          'One process plays the service, a shop on the new contract and a shop on the old one.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Version } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class RentalIdDto {
  @Path() @Field('leyyo.core.PlainText') rentalId!: string;
}
class RentalV1 {
  @Field('leyyo.core.Integer') totalEur!: number;
}
class Price {
  @Field('leyyo.core.Integer') amount!: number;
  @Field("'EUR' | 'TRY'") currency!: 'EUR' | 'TRY';
}
class RentalV2 {
  @Field(Price) total!: Price;
}

// The contract of the new types package: both versions.
@HttpApi('/rentals')
class RentalApi {
  @Get('/:rentalId')
  @Input(RentalIdDto)
  @Output(RentalV1)
  one(input: RentalIdDto): Promise<RentalV1> {
    return contract(input);
  }
  @Get('/:rentalId')
  @Version(2)
  @Input(RentalIdDto)
  @Output(RentalV2)
  oneV2(input: RentalIdDto): Promise<RentalV2> {
    return contract(input);
  }
}
// The contract as the old types package had it.
@HttpApi('/rentals')
class OldRentalApi {
  @Get('/:rentalId')
  @Input(RentalIdDto)
  @Output(RentalV1)
  one(input: RentalIdDto): Promise<RentalV1> {
    return contract(input);
  }
}

@Controller()
@Public()
class RentalController extends RentalApi {
  override async one(): Promise<RentalV1> {
    return Object.assign(new RentalV1(), { totalEur: 27 });
  }
  override async oneV2(): Promise<RentalV2> {
    return Object.assign(new RentalV2(), { total: Object.assign(new Price(), { amount: 27, currency: 'EUR' }) });
  }
}
@Remote({ baseUrl: 'http://rentals/rentals-api', timeoutMs: 1000 })
class NewShop extends RentalApi {}
@Remote({ baseUrl: 'http://rentals/rentals-api', timeoutMs: 1000 })
class OldShop extends OldRentalApi {}

const app = await testKit.app({ classes: [RentalController, NewShop, OldShop, HttpServerHost], http: { contextPath: 'rentals-api' }, remote: true });
const id = Object.assign(new RentalIdDto(), { rentalId: 'r-1042' });
out('the shop on the new contract', { v1: await app.get(NewShop).one(id), v2: await app.get(NewShop).oneV2(id) });
out('the shop on the old contract', await app.get(OldShop).one(id));
await app.stop();`,
      },
    ],
    nest: 'A version in the path or a header with `@Version` on the controller; the client is written again by hand or generated again from the OpenAPI document.',
  },
  {
    id: 'limits',
    principles: ['timeouts'],
    level: 'expert',
    label: 'Time limits, one at each end',
    summary:
      'Each end keeps its own limit, because each pays for a different wait. The caller limits how long it waits for the answer: `timeoutMs` of `@Remote`, or `@Timeout` of `@leyyo/http` on one route (the method written again with `return contract(input)`); past it the call fails with `HttpClientTimeoutError` (504) and the caller goes on. The service limits how long its handler may run (`@Timeout` of the core on the controller), so a call nobody waits for any more does not hold a connection for ever. A caller’s limit is shorter than the service’s, never longer.',
    examples: [
      {
        id: 'together-limits',
        title: 'A report the shop will not wait for',
        intro: 'The service takes 300 ms; the shop waits 50 ms for this route, 1 s for the others.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path } from '@leyyo/common-http';
import { Remote, Timeout } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class ShopIdDto {
  @Path() @Field('leyyo.core.PlainText') shopId!: string;
}
class ReportDto {
  @Field('leyyo.core.Integer') rentals!: number;
}

@HttpApi('/reports')
class ReportApi {
  @Get('/:shopId')
  @Input(ShopIdDto)
  @Output(ReportDto)
  daily(input: ShopIdDto): Promise<ReportDto> {
    return contract(input);
  }
}
@Controller()
@Public()
class ReportController extends ReportApi {
  override async daily(): Promise<ReportDto> {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return Object.assign(new ReportDto(), { rentals: 42 });
  }
}
@Remote({ baseUrl: 'http://rentals/rentals-api', timeoutMs: 1000 })
class ReportRemote extends ReportApi {
  @Timeout(50) // this route only
  override daily(input: ShopIdDto): Promise<ReportDto> {
    return contract(input);
  }
}

const app = await testKit.app({ classes: [ReportController, ReportRemote, HttpServerHost], http: { contextPath: 'rentals-api' }, remote: true });
const started = Date.now();
try {
  await app.get(ReportRemote).daily(Object.assign(new ShopIdDto(), { shopId: 'izmir' }));
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('the shop', { error: error.name, status: error.params['$status'], gaveUpWithin: Date.now() - started < 250 ? 'well before the service answered' : 'too late' });
}
await new Promise((resolve) => setTimeout(resolve, 350));
await app.stop();`,
      },
    ],
    nest: 'The timeout of the HTTP client (axios `timeout`) and an interceptor of your own on the server; nothing ties them to the route.',
  },
  {
    id: 'types-package',
    principles: ['single-source'],
    level: 'expert',
    label: 'Where the contract lives',
    summary:
      'The contract, its DTOs, its errors and its literals live in the types package of the service (`@velo/rentals-types`), which has no code that runs: the service depends on it and implements it, every caller depends on it and extends it, and the front end takes its shapes from it. Importing the package registers its error classes, which is why a caller gets `BikeTakenError` back and not a bare 409; `@Throws` names them for the OpenAPI document. A change of the contract is a new version of the types package: a caller that updates sees every break as a type error, and a caller that does not keeps working on the routes it knows.',
    examples: [
      {
        id: 'together-types-package',
        title: 'The packages of the rentals service and one caller',
        intro: 'A monorepo of the service; the shop lives in a repository of its own.',
        kind: 'code',
        source: 'Written for this page, after the layout of the leyyo monorepos (`{name}-types`)',
        result:
          'the shop never imports the service, only its contract; the service never knows the shop; both fail to build on a change that breaks them',
        code: `rentals-mono/
  workspaces/
    types/        @velo/rentals-types   the contract, DTOs, errors, literals; no code that runs
    api/          @velo/rentals-api     controllers extend the contract (depends on types)

shop-mono/
  workspaces/
    api/          @velo/shop-api        remotes extend the contract (depends on @velo/rentals-types)

// @velo/shop-api
import { RentalApi } from '@velo/rentals-types';
@Remote({ baseUrl: () => config.get(RentalsConfig).baseUrl, timeoutMs: 3000 })
export class RentalsRemote extends RentalApi {}`,
      },
    ],
    nest: 'Controllers and their DTOs live in the service; a shared library of DTOs is a convention of your own, and the client is written or generated apart from it.',
  },
  {
    id: 'stream',
    level: 'guru',
    label: 'A stream of events, at both ends',
    summary:
      "A route marked `@EventStream` answers server-sent events, one per item of `@Output`: the controller returns an async iterable, and the remote of the same contract gives back an async iterable too, each event cast to the output class as it comes. The event id comes from a field of the item (`id: 'seq'`), so a caller that connects again sends the last one in `Last-Event-ID` and the service goes on from there. A long-lived stream is the transport for what one service tells another as it happens, without a broker between them. Between events the service sends a `: keep-alive` comment every 15 seconds (`keepAliveMs` of `@EventStream`, `EVENT_STREAM_DEFAULTS` otherwise), so a proxy in between does not close a quiet stream. Serve such a route from a listening server: a function platform reads a stream to its end and stops an endless one with 504.",
    examples: [
      {
        id: 'together-stream',
        title: 'The returns of a shop, as they happen',
        intro: 'Three events; the shop reads them as `ReturnEvent` instances.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { contract, EventStream, Get, Header, HttpApi } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { Public } from '@leyyo/security';

class FeedQuery {
  @Header('Last-Event-ID') @Field('leyyo.core.PlainText | undefined') lastEventId?: string;
}
class ReturnEvent {
  @Field('leyyo.core.Integer') seq!: number;
  @Field('leyyo.core.PlainText') bikeId!: string;
}

@HttpApi('/returns')
class ReturnApi {
  @Get('/feed')
  @EventStream({ id: 'seq', event: 'bike-returned' })
  @Input(FeedQuery)
  @Output(ReturnEvent)
  feed(input: FeedQuery): AsyncIterable<ReturnEvent> {
    return contract(input);
  }
}
@Controller()
@Public()
class ReturnController extends ReturnApi {
  override async *feed(input: FeedQuery): AsyncIterable<ReturnEvent> {
    const from = Number(input.lastEventId ?? 0);
    for (const [seq, bikeId] of [[1, 'b-17'], [2, 'b-21'], [3, 'b-04']] as const) {
      if (seq > from) yield Object.assign(new ReturnEvent(), { seq, bikeId });
    }
  }
}
@Remote({ baseUrl: 'http://rentals/rentals-api', timeoutMs: 1000 })
class ReturnRemote extends ReturnApi {}

const app = await testKit.app({ classes: [ReturnController, ReturnRemote, HttpServerHost], http: { contextPath: 'rentals-api' }, remote: true });
const read = async (lastEventId?: string) => {
  const events: unknown[] = [];
  for await (const event of app.get(ReturnRemote).feed(Object.assign(new FeedQuery(), { lastEventId }))) {
    events.push({ isReturnEvent: event instanceof ReturnEvent, seq: event.seq, bikeId: event.bikeId });
  }
  return events;
};
out('from the start', await read());
out('again, after event 2', await read('2'));
await app.stop();`,
      },
    ],
    nest: '`@Sse()` returns an `Observable` of `MessageEvent`s on the server; the client is an `EventSource` or a library of your own, untyped.',
  },
];
