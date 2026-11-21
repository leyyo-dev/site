/**
 * The server and remote together page (`/http/together/`): one contract of `@leyyo/common-http`,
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
        code: `import { ConflictError, ErrorDef, Field, Input, NotFoundError, Output, ValidationError } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Post, Throws } from '@leyyo/common-http';
import { Remote } from '@leyyo/http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { MinLength } from '@leyyo/rule-validator';
import { testKit } from '@leyyo/test';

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
@ErrorDef({ fqn: 'velo.rentals.BikeTakenError', message: 'Bike {{bikeId}} is taken' })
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
];
