/**
 * The server and remote together page (`/server-and-remote/`), in four parts (one contract at both
 * ends; versions, time limits and where the contract lives; a stream of events): one contract of `@leyyo/common-http`,
 * served by a controller that extends it (`@leyyo/server`) and called by a remote that extends it
 * (`@leyyo/http`), so `self.controller` and `remote.client` are the same class seen from both ends.
 * The test kit (`remote: true`) points the remote at the application's own in-memory server.
 * Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate together` (`commands/examples.cjs`); its outputs go into
 * `together.generated.json`. The page draws them `natural` (`src/components/natural.ts`): each
 * `out('label', expr);` is shown as `console.log(expr);`, one scenario per example.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const TOGETHER_SECTIONS: readonly PiiSink[] = [
  {
    id: 'one-contract',
    principles: ['single-source', 'dry'],
    level: 'build',
    label: 'One contract, two ends',
    summary:
      'The contract names the routes, their inputs, outputs and errors once. The rentals service serves it with a controller that extends it and writes the bodies; the shop calls it with a remote that extends it and writes nothing. What the controller returns arrives at the shop as the same DTO class; what it throws, as the same error class; what the server’s input pipeline refuses comes back as the same `ValidationError`, with the paths of its items. So `current` of an unknown bike throws a `NotFoundError` at the shop with the params the service gave (entity `bike`, id `b-99`, 404), and a bike id too short for `@MinLength(3)` a `ValidationError` whose item is at `$.bikeId` (422). A change of the contract is a type error at both ends, and the contract lives in the types package of the service, which both depend on.',
    examples: [
      {
        id: 'together-one-contract',
        title: 'The shop books a bike without writing a URL',
        intro:
          'The shop team used to keep a hand-written client of the rentals API, and every rename on the rentals side became a 404 in the shop a week later. Now both ends extend one class from the rentals service’s types package: the controller fills in the bodies, the remote fills in nothing, and a taken bike comes back to the shop as the same `BikeTakenError` the service threw. Why one class for both ends: the route decorators live in `@leyyo/common-http`, which belongs to neither side, so the server and the remote read the same metadata at run time, with no code generation and no second schema language. Here the test kit runs both services in one process; `app` is that process, and in production the remote goes over the network.',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/bike.api.ts
import { ConflictError, defineNamespace, ErrorDef, Field, Input, NotFoundError, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Post, Throws } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { MinLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

// The contract, in the rentals service's types package: both sides depend on it
const FQN = defineNamespace('velo.rentals');

class BikeIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  @MinLength(3)
  bikeId!: string;
}
class BookDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.Integer')
  hours!: number;
}
class RentalDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Integer')
  totalEur!: number;
}
// The message is the default text; errorI18n of the core translates it (see /error-classes/)
@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken' })
class BikeTakenError extends ConflictError {}

@HttpApi('/bikes')
class BikeApi {
  @Get('/:bikeId')
  @Input(BikeIdDto)
  @Output(RentalDto)
  @Throws(NotFoundError)
  current(input: BikeIdDto): Promise<RentalDto> {
    return contract(input); // no body here: the controller or the remote fills it in
  }
  @Post('/:bikeId/rentals')
  @Input(BookDto)
  @Output(RentalDto)
  @Throws(BikeTakenError)
  book(input: BookDto): Promise<RentalDto> {
    return contract(input);
  }
}

// src/bikes/bike.controller.ts: the rentals service serves the contract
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

// src/shop/bike.remote.ts: the shop calls the same contract, and writes no body at all
@Remote({ baseUrl: 'https://rentals/rentals-api', timeoutMs: 1000 })
class BikeRemote extends BikeApi {}

// hide-start
const app = await testKit.app({
  classes: [BikeController, BikeRemote, HttpServerHost],
  http: { contextPath: 'rentals-api' },
  remote: true,
});
// hide-end
// src/shop/checkout.ts: the shop's checkout button
async function bookBike(bikes: BikeRemote, bikeId: string, hours: number): Promise<string> {
  try {
    const rental = await bikes.book(Object.assign(new BookDto(), { bikeId, hours }));
    return \`Booked \${rental.id}: \${rental.totalEur} EUR\`;
  } catch (e) {
    // the class the service threw, not a 409 and a body to read
    if (e instanceof BikeTakenError) return e.message;
    throw e;
  }
}

const bikes = app.get(BikeRemote); // the shop's container hands out the remote like any class
out('booked', await bookBike(bikes, 'b-21', 3));
out('taken', await bookBike(bikes, 'b-17', 2));
await app.stop(); // hide`,
      },
    ],
    nest: 'A controller and a client have nothing in common: the client is written from the controller by hand or generated from the OpenAPI document, and an error reaches the caller as a status and a body.',
  },
  {
    id: 'versions',
    level: 'scale',
    label: 'A new version of a route, at both ends',
    summary:
      'A route that changes in a way old callers can not take gets a second method in the contract with `@Version(2)`, beside the first. The controller serves both; a caller that moved to the new contract calls the new method and its remote names the version in `Accept` (and in `Content-Type` for a body) on its own, while a caller still on the old types package calls the old method and names none. So the service and its callers move one at a time, and the old method is removed only when the last caller has moved. Both ends read versions alike, through `mediaVersion` of `@leyyo/common-http`: the remote writes `mediaVersion.of(type, version)` (nothing for version 1, so an old caller’s requests stay byte for byte) and the server picks the method with `mediaVersion.pick`, answering 406 `UnacceptableVersionError` for a version it does not have; the remote reads that answer back as the same class.',
    examples: [
      {
        id: 'together-versions',
        title: 'The price becomes an object, and the old shop keeps working',
        intro:
          'Finance wants prices in lira too, so `totalEur: 27` becomes `total: { amount, currency }`. The kiosk app is released once a month and will be on the old types package for weeks. The new shape goes in as version 2 of the same route; the kiosk keeps asking for version 1 without knowing there is a 2. One process plays the service (`app`), the shop on the new types package and the kiosk on the old one.',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/rental.api.ts
import { Field, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Version } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class RentalIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  rentalId!: string;
}
class RentalV1 {
  @Field('leyyo.core.Integer')
  totalEur!: number;
}
class Price {
  @Field('leyyo.core.Integer')
  amount!: number;

  @Field("'EUR' | 'TRY'")
  currency!: 'EUR' | 'TRY';
}
class RentalV2 {
  @Field(Price)
  total!: Price;
}

// Version 2 of the types package: both versions side by side, until the last caller has moved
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
// kiosk/src/old-rental.api.ts: the contract as the kiosk's old types package still has it
@HttpApi('/rentals')
class OldRentalApi {
  @Get('/:rentalId')
  @Input(RentalIdDto)
  @Output(RentalV1)
  one(input: RentalIdDto): Promise<RentalV1> {
    return contract(input);
  }
}

// src/rentals/rental.controller.ts: the service answers both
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
// shop/src/rental.remote.ts: the shop, on the new types package
@Remote({ baseUrl: 'https://rentals/rentals-api', timeoutMs: 1000 })
class NewShop extends RentalApi {}

// kiosk/src/rental.remote.ts: the kiosk, still on the old one
@Remote({ baseUrl: 'https://rentals/rentals-api', timeoutMs: 1000 })
class OldShop extends OldRentalApi {}

const app = await testKit.app({ classes: [RentalController, NewShop, OldShop, HttpServerHost], http: { contextPath: 'rentals-api' }, remote: true }); // hide
// both screens show rental r-1042
const id = Object.assign(new RentalIdDto(), { rentalId: 'r-1042' });

const shopRental = await app.get(NewShop).oneV2(id); // sends Accept with version 2
out('shopRental', shopRental);

const kioskRental = await app.get(OldShop).one(id); // names no version, byte for byte as before
out('kioskRental', kioskRental);
await app.stop(); // hide`,
      },
    ],
    nest: 'A version in the path or a header with `@Version` on the controller; the client is written again by hand or generated again from the OpenAPI document.',
  },
  {
    id: 'limits',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Time limits, one at each end',
    summary:
      'Each end keeps its own limit, because each pays for a different wait. The caller limits how long it waits for the answer: `timeoutMs` of `@Remote`, or `@Timeout` of `@leyyo/http` on one route (the method written again with `return contract(input)`); past it the call fails with `HttpClientTimeoutError` (504) and the caller goes on, well before the service would have answered. The service limits how long its handler may run (`@Timeout` of the core on the controller), so a call nobody waits for any more does not hold a connection for ever. A caller’s limit is shorter than the service’s, never longer.',
    examples: [
      {
        id: 'together-limits',
        title: 'The shop page stops waiting for a slow report',
        intro:
          'The daily report of a shop takes the rentals service 300 ms on a busy morning, and the shop’s dashboard froze with it. The dashboard would rather show “report not ready” than hang, so it waits 50 ms for this one route and 1 s for the rest. Why a limit at each end: the caller pays for the wait of its own user, the service for a connection held by a call nobody waits for any more; the caller’s limit is the shorter one.',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/report.api.ts
import { type BaseError, Field, Input, Output, Timeout } from '@leyyo/core';
import { contract, Get, HttpApi, Path } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class ShopIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  shopId!: string;
}
class ReportDto {
  @Field('leyyo.core.Integer')
  rentals!: number;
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
// src/reports/report.controller.ts: a busy morning in the rentals service
@Controller()
@Public()
class ReportController extends ReportApi {
  override async daily(): Promise<ReportDto> {
    await new Promise((resolve) => setTimeout(resolve, 300)); // stands for a slow query
    return Object.assign(new ReportDto(), { rentals: 42 });
  }
}
// src/shop/report.remote.ts: 1 s for every route, 50 ms for the report
@Remote({ baseUrl: 'https://rentals/rentals-api', timeoutMs: 1000 })
class ReportRemote extends ReportApi {
  @Timeout(50) // the method is written again only to carry its own limit
  override daily(input: ShopIdDto): Promise<ReportDto> {
    return contract(input);
  }
}

const app = await testKit.app({ classes: [ReportController, ReportRemote, HttpServerHost], http: { contextPath: 'rentals-api' }, remote: true }); // hide
// the dashboard shows “report not ready” instead of hanging
try {
  await app.get(ReportRemote).daily(Object.assign(new ShopIdDto(), { shopId: 'izmir' }));
} catch (e) {
  const error = e as BaseError;
  out('error.name', error.name);
  out('status', error.params['$status']);
}
// hide-start
await new Promise((resolve) => setTimeout(resolve, 350));
await app.stop();
// hide-end`,
      },
    ],
    nest: 'The timeout of the HTTP client (axios `timeout`) and an interceptor of your own on the server; nothing ties them to the route.',
  },
  {
    id: 'types-package',
    principles: ['single-source'],
    level: 'scale',
    label: 'Where the contract lives',
    summary:
      'The contract, its DTOs, its errors and its literals live in the types package of the service (`@velo/rentals-types`), which has no code that runs: the service depends on it and implements it, every caller depends on it and extends it, and the front end takes its shapes from it. Importing the package registers its error classes, which is why a caller gets `BikeTakenError` back and not a bare 409; `@Throws` names them for the OpenAPI document. A change of the contract is a new version of the types package: a caller that updates sees every break as a type error, and a caller that does not keeps working on the routes it knows.',
    examples: [
      {
        id: 'together-types-package',
        title: 'Where each team’s code lives',
        intro:
          'The shop team asked whether they could just import the rentals controller. They can’t, and that is the point: the shop depends on the rentals service’s types package only, so it builds without the service’s code and the rentals team can deploy without asking. The remote of the shop is the one-liner of the first example, pointed at a URL from config.',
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
    api/          @velo/shop-api        remotes extend the contract (depends on @velo/rentals-types)`,
      },
    ],
    nest: 'Controllers and their DTOs live in the service; a shared library of DTOs is a convention of your own, and the client is written or generated apart from it.',
  },
  {
    id: 'stream',
    level: 'extend',
    label: 'A stream of events, at both ends',
    summary:
      "A route marked `@EventStream` answers server-sent events, one per item of `@Output`: the controller returns an async iterable, and the remote of the same contract gives back an async iterable too, each event cast to the output class as it comes. The event id comes from a field of the item (`id: 'seq'`), so a caller that connects again sends the last one in `Last-Event-ID` and the service goes on from there. A long-lived stream is the transport for what one service tells another as it happens, without a broker between them. Between events the service sends a `: keep-alive` comment every 15 seconds (`keepAliveMs` of `@EventStream`, `EVENT_STREAM_DEFAULTS` otherwise), so a proxy in between does not close a quiet stream. Serve such a route from a listening server: a function platform reads a stream to its end and stops an endless one with 504.",
    examples: [
      {
        id: 'together-stream',
        title: 'The shop hears about returned bikes as they come back',
        intro:
          'The shop polled the rentals service every ten seconds to learn which bikes came back, and staff still walked to the rack for nothing. Now the service streams each return as it happens, and the shop reads them as `ReturnEvent` objects in a `for await`. When the shop’s pod restarts after event 2, it connects again with the last id it saw and gets only what it missed. Why an event id from a field of the item: the browser and the remote both send it back in `Last-Event-ID`, so the service resumes without keeping any state per caller.',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/return.api.ts
import { Field, Input, Output } from '@leyyo/core';
import { contract, EventStream, Get, Header, HttpApi } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { Public } from '@leyyo/security';

class FeedQuery {
  @Header('Last-Event-ID')
  @Field('leyyo.core.PlainText | undefined')
  lastEventId?: string;
}
class ReturnEvent {
  @Field('leyyo.core.Integer')
  seq!: number;

  @Field('leyyo.core.PlainText')
  bikeId!: string;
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
// src/returns/return.controller.ts
@Controller()
@Public()
class ReturnController extends ReturnApi {
  override async *feed(input: FeedQuery): AsyncIterable<ReturnEvent> {
    const from = Number(input.lastEventId ?? 0); // a caller that comes back skips what it saw
    for (const [seq, bikeId] of [[1, 'b-17'], [2, 'b-21'], [3, 'b-04']] as const) {
      if (seq > from) yield Object.assign(new ReturnEvent(), { seq, bikeId });
    }
  }
}
// src/shop/return.remote.ts
@Remote({ baseUrl: 'https://rentals/rentals-api', timeoutMs: 1000 })
class ReturnRemote extends ReturnApi {}

const app = await testKit.app({ classes: [ReturnController, ReturnRemote, HttpServerHost], http: { contextPath: 'rentals-api' }, remote: true }); // hide
// the board at the rack
const returns = app.get(ReturnRemote);

const events: ReturnEvent[] = [];
for await (const event of returns.feed(new FeedQuery())) {
  events.push(event);
}
out('events', events);

// after a restart, from the last id the board saw
const missed: ReturnEvent[] = [];
for await (const event of returns.feed(Object.assign(new FeedQuery(), { lastEventId: '2' }))) {
  missed.push(event);
}
out('missed', missed);
await app.stop(); // hide`,
      },
    ],
    nest: '`@Sse()` returns an `Observable` of `MessageEvent`s on the server; the client is an `EventSource` or a library of your own, untyped.',
  },
];
