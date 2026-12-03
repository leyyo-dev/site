/**
 * The page for readers coming from NestJS (`/from-nestjs/`, site-4): the concepts in the order a
 * Nest developer meets them, the familiar first, each with the Nest way (as the Nest docs write it,
 * NestJS 12) next to the Leyyo way, and the pitfall Leyyo removes. The material is
 * `common-mono/docs/nestjs-comparison.md` and the `d` lines of the use cases. Each Leyyo example
 * runs (`npm run examples:generate from-nestjs`), each in a process of its own.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiExample } from './pii.curated.ts';

/** One concept: the Nest way, the Leyyo way, and what goes away. */
export interface FromNestSection {
  readonly id: string;
  readonly label: string;
  /** What is the same and what differs, for a Nest developer. */
  readonly summary: string;
  /** The Nest code, as the Nest docs write it. */
  readonly nestCode: string;
  /** The pitfall of the Nest way that Leyyo removes, if there is one. */
  readonly pitfall?: string;
  readonly examples: readonly PiiExample[];
  /** Pages that go further. */
  readonly more: readonly { readonly href: string; readonly label: string }[];
}

export const FROM_NESTJS_SECTIONS: readonly FromNestSection[] = [
  {
    id: 'bootstrap',
    label: 'Starting the application',
    summary:
      'Nest builds the application from a root module and listens. Leyyo has no root module: `src/main.ts` attaches a server provider and starts the lifecycle, and every controller it imports is known. The lifecycle runs the same stages for HTTP, messages, jobs and functions, and stops cleanly on SIGTERM without `enableShutdownHooks()`.',
    nestCode: `import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();`,
    examples: [
      {
        id: 'from-nestjs-bootstrap',
        title: 'Where `main.ts` and `AppModule` went',
        intro:
          '`main.ts` was the first file the Velo team ported, and it got shorter: there is no `AppModule` to build. `main.ts` imports the controllers and starts the lifecycle, and the server is attached in a bootstrap hook. This is what `leyyo new` writes; a test starts the same classes without a server.',
        kind: 'code',
        source: 'cli-mono/workspaces/base/src/assets/templates/app/src/main.ts.tpl',
        result:
          'The server listens on the port of `PrjConfig`: `PRJ_PORT`, else `PORT` (3000), checked when the config loads, so a bad value fails the start with `ConfigLoadError`. The controllers imported here are its routes. No module lists them, and no shutdown hook needs turning on.',
        code: `// src/main.ts
import { lifecycle } from '@leyyo/core';
import './app-setup.service.ts';
import './hello.controller.ts'; // an imported controller is a route; no module lists it

await lifecycle.start(); // stops cleanly on SIGTERM, no enableShutdownHooks()

// src/app-setup.service.ts
import { config, Fqn, Injectable, OnBootstrap } from '@leyyo/core';
import { NodeHttpProvider } from '@leyyo/server-node';
import { PrjConfig } from './config/prj.config.ts';
import { FQN } from './namespace.ts';

@Injectable()
@Fqn(FQN)
export class AppSetup {
  @OnBootstrap()
  attach(): void {
    // the port comes from PrjConfig: PRJ_PORT, else PORT (3000), checked at the start
    NodeHttpProvider.create()
      .http({ port: config.get(PrjConfig).port })
      .attach();
  }
}`,
      },
    ],
    more: [
      { href: '/getting-started/', label: 'Getting started' },
      { href: '/lifecycle/', label: 'Lifecycle and shutdown' },
    ],
  },
  {
    id: 'routes',
    label: 'Controllers and routes',
    summary:
      'The same words: `@Controller`, `@Get`, `@Post`. The difference is the input: a Nest handler takes `@Param`, `@Query` and `@Body` as separate arguments; a Leyyo handler takes one input whose fields say where they come from (`@Path`, `@Query`, `@Body`, `@Header`, `@Cookie`), and returns one output. An error is thrown as a class (`NotFoundError` with its params), never as a status and a string.',
    nestCode: `@Controller('bikes')
export class BikesController {
  constructor(private readonly bikes: BikesService) {}

  @Get(':id')
  findOne(@Param('id') id: string) {
    const bike = this.bikes.find(id);
    if (!bike) throw new NotFoundException(\`Bike \${id} not found\`);
    return bike;
  }
}`,
    examples: [
      {
        id: 'from-nestjs-routes',
        title: 'Port `findOne`, its `@Param` and its `NotFoundException`',
        intro:
          "`BikesController.findOne` was the first route the team ported: a bike by its id, and a 404 when there is none. The id that came in as `@Param('id')` is now a field of one input that says it is read from the path, and the `NotFoundException` with its string became a `NotFoundError` with its params. The requests under the code are sent to the service in the process (hidden).",
        kind: 'run',
        logs: false,
        code: `import { Field, Input, NotFoundError, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

// src/bikes/bikes.controller.ts
class BikeId {
  @Path()
  @Field('leyyo.core.PlainText')
  id!: string; // was @Param('id')
}
class Bike {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  model!: string;
}
const bikes = new Map([['b-17', Object.assign(new Bike(), { id: 'b-17', model: 'Trail Blazer' })]]); // BikesService, for now

@Controller({ path: '/bikes' })
@Public()
class BikesController {
  @Get('/:id')
  @Input(BikeId)
  @Output(Bike)
  one(input: BikeId): Bike {
    const bike = bikes.get(input.id);
    if (bike === undefined) throw new NotFoundError({ entity: 'bike', id: input.id }); // a class with params, not a string
    return bike;
  }
}
// hide-start
const app = await testKit.app({ classes: [BikesController, HttpServerHost] });
const found = await app.inject({ method: 'GET', path: '/bikes/b-17' });
out('GET /bikes/b-17', { status: found.status, body: found.body });
const missing = await app.inject({ method: 'GET', path: '/bikes/b-99' });
const { name, message, params } = missing.body as { name: string; message: string; params: unknown };
out('GET /bikes/b-99', { status: missing.status, body: { name, message, params } });
await app.stop();
// hide-end`,
      },
    ],
    more: [
      { href: '/http-server/', label: 'HTTP server' },
      { href: '/reading-headers/', label: 'Reading headers' },
    ],
  },
  {
    id: 'validation',
    label: 'Validation',
    summary:
      "Nest validates with `class-validator` and `class-transformer` behind a `ValidationPipe` you register, and converts types in a second pass. In Leyyo the type, the conversion and the rules are one walk, always on: a field says its type (`@Field('leyyo.core.Integer')`) and its rules (`@Min`, `@Max`), and an input that does not fit is refused with every problem at its path, before the handler runs. With `leyyo gen` a plain exported interface is enough: its TypeScript types are recorded and checked the same way.",
    nestCode: `export class CreateRentalDto {
  @IsString()
  bikeId: string;

  @IsInt() @Min(1) @Max(72)
  hours: number;
}

// main.ts: nothing is checked without it
app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));`,
    pitfall:
      'Forgetting `ValidationPipe` (or `StandardSchemaValidationPipe` for a schema) checks nothing, silently; a nested DTO without both `@ValidateNested()` and `@Type(() => X)` is not checked either.',
    examples: [
      {
        id: 'from-nestjs-validation',
        title: 'Port `CreateRentalDto` and delete the `ValidationPipe` line',
        intro:
          '`CreateRentalDto` came over almost as it was: `@IsInt() @Min(1) @Max(72)` became a type and two rules. What the team got to delete was the `ValidationPipe` line in `main.ts`, because the input is always checked. Then a broken app update sent a rental of 100 hours and no bike: every problem came back at once, each at its path, and the handler never ran. A good request’s `"3"` arrives as the number 3. The requests are sent in the process (hidden).',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { Body, Post } from '@leyyo/common-http';
import { Max, Min } from '@leyyo/rule-validator';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

// src/rentals/rentals.controller.ts
class CreateRental { // was CreateRentalDto

  @Body()
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Body()
  @Field('leyyo.core.Integer')
  @Min(1)
  @Max(72)
  hours!: number; // the type casts "3" to 3
}
class Rental {
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.Integer')
  hours!: number;
}

@Controller({ path: '/rentals' })
@Public()
class RentalsController {
  @Post()
  @Input(CreateRental)
  @Output(Rental)
  create(input: CreateRental): Rental {
    return Object.assign(new Rental(), input); // only a valid input gets here
  }
}
// hide-start
const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
out('POST /rentals { bikeId: "b-17", hours: "3" }', (await app.inject({ method: 'POST', path: '/rentals', body: { bikeId: 'b-17', hours: '3' } })).body);
const bad = await app.inject({ method: 'POST', path: '/rentals', body: { hours: 100 } });
const answer = bad.body as { name: string; items: { name: string; params: { path?: string; field?: string } }[] };
out('POST /rentals { hours: 100 }', { status: bad.status, name: answer.name, problems: answer.items.map((i) => ({ name: i.name, at: i.params.path ?? i.params.field })) });
await app.stop();
// hide-end`,
      },
    ],
    more: [
      { href: '/dtos/', label: 'DTOs' },
      { href: '/validators/', label: 'Validators' },
      { href: '/getting-started/#route', label: 'An interface as input' },
    ],
  },
  {
    id: 'output',
    label: 'What leaves the service',
    summary:
      "A Nest handler sends what it returns: a `password` on the entity is sent unless `ClassSerializerInterceptor` and `@Exclude()` (or a schema serializer) are set up. Leyyo's output type is a whitelist on every handler: what the type does not declare never leaves, and a handler whose output has no type is refused at the start.",
    nestCode: `@Get(':id')
findOne(@Param('id') id: string) {
  return this.users.find(id); // { id, email, passwordHash }: all of it is sent
}

// unless, on the class and in main.ts:
// @Exclude() passwordHash: string;
// app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));`,
    pitfall:
      'A field added to an entity later is sent the day it is added, unless someone remembers `@Exclude()`.',
    examples: [
      {
        id: 'from-nestjs-output',
        title: 'Keep `passwordHash` in without an `@Exclude()` to remember',
        intro:
          'In the Nest app, every field added to the user entity needed someone to remember `@Exclude()`. The ported `UsersController` still returns the whole record as the store hands it back, password hash and an internal score included, and the answer holds only what the output type declares. The request is sent in the process (hidden).',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

// src/users/users.controller.ts
class UserId {
  @Path()
  @Field('leyyo.core.PlainText')
  id!: string;
}
class UserView { // what may leave the service, and nothing else

  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  name!: string;
}
const store: Record<string, object> = {
  'u-1': { id: 'u-1', name: 'Ada', passwordHash: '$argon2id$v=19$m=65536...', internalScore: 0.82 },
};

@Controller({ path: '/users' })
@Public()
class UsersController {
  @Get('/:id')
  @Input(UserId)
  @Output(UserView)
  one(input: UserId): UserView {
    return store[input.id] as UserView; // the whole record, as the store returns it
  }
}
// hide-start
const app = await testKit.app({ classes: [UsersController, HttpServerHost] });
out('GET /users/u-1', (await app.inject({ method: 'GET', path: '/users/u-1' })).body);
await app.stop();
// hide-end`,
      },
    ],
    more: [
      { href: '/dtos/', label: 'DTOs' },
      { href: '/personal-data/', label: 'Personal data' },
    ],
  },
  {
    id: 'di',
    label: 'Dependency injection, without modules',
    summary:
      'Nest injects through constructor parameters and needs every provider listed in a module, exported to be used elsewhere, and `forwardRef` on both sides of a cycle. Leyyo injects into accessors (`@Inject(X) accessor x!: X`), read lazily and checked when the container locks, so a missing key fails the start, not the first request. There are no modules: an imported `@Injectable` is known; JavaScript’s own `import` and `export` already decide what a file shares, so leyyo adds no second access layer over them. Injection is a field accessor because the language’s standard (TC39) decorators have no parameter decorators. A test sets an accessor directly: the quote of a cargo bike for 3 hours is 36 with the real price list (12 an hour), 15 once a test sets `quotes.prices` to a list of 5.',
    nestCode: `@Injectable()
export class QuoteService {
  constructor(private readonly prices: PriceService) {}
}

@Module({
  imports: [PricingModule], // PricingModule must export PriceService
  providers: [QuoteService],
  exports: [QuoteService],
})
export class QuotesModule {}`,
    pitfall:
      '"Nest can\'t resolve dependencies of QuoteService (?)": a dependency imported with `import type`, typed as an interface, or not exported by its module; `REQUEST` scope bubbles up and rebuilds the chain on every request.',
    examples: [
      {
        id: 'from-nestjs-di',
        title: 'Port `QuoteService` and leave `QuotesModule` behind',
        intro:
          '`QuoteService` needs the price list. In Nest that took a constructor parameter, `QuotesModule`, and an export in `PricingModule`. After the port there is no module to list both in and no export to forget: the accessor names the dependency, and it is read when first used. The service is started with both classes (hidden).',
        kind: 'run',
        logs: false,
        code: `import { Inject, Injectable } from '@leyyo/core';
import { testKit } from '@leyyo/test'; // hide

// src/pricing/price.service.ts
@Injectable()
class PriceService {
  hourly(model: string): number {
    return model === 'cargo' ? 12 : 8;
  }
}

// src/quotes/quote.service.ts
@Injectable()
class QuoteService {
  @Inject(PriceService)
  accessor prices!: PriceService; // was a constructor parameter

  quote(model: string, hours: number): number {
    return this.prices.hourly(model) * hours;
  }
}

const app = await testKit.app({ classes: [PriceService, QuoteService] }); // hide
const quotes = app.get(QuoteService); // hide

// src/quotes/quotes.controller.ts: a cargo bike for three hours
const cargoForThree = quotes.quote('cargo', 3);
out('cargoForThree', cargoForThree);
await app.stop(); // hide`,
      },
    ],
    more: [
      { href: '/dependency-injection/', label: 'Dependency injection' },
      { href: '/lazy-loading/', label: 'Lazy loading' },
    ],
  },
  {
    id: 'pipeline',
    label: 'Guards, pipes and interceptors',
    summary:
      'Nest has five concepts around a handler: middleware, guards, pipes, interceptors and exception filters, each with its own interface. Leyyo has one, middleware, in three kinds: an enricher adds to the call, a check answers true or false and fails with its own error class (at the `request` stage, like a guard, or at the `input` stage, after the input is checked, like a pipe), and an interceptor wraps the work. They run the same on HTTP, messages, gRPC and WebSocket. `defineMethodInterceptor` does the same for a method of any class, which a Nest interceptor cannot.',
    nestCode: `@Injectable()
export class ShopOpenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    return request.headers['shop'] !== 'berlin'; // false: a generic 403
  }
}

@UseGuards(ShopOpenGuard)
@Post('rentals')
create(@Body() dto: CreateRentalDto) { ... }`,
    examples: [
      {
        id: 'from-nestjs-pipeline',
        title: 'Port `ShopOpenGuard` as a check that says why',
        intro:
          'The Berlin shop is closed for the winter. The Nest guard answered its rentals with a bare 403, and support could not tell it from a login problem. The ported check refuses them with `ShopClosedError`, and an interceptor logs every call the check lets through. The requests are sent in the process (hidden).',
        kind: 'run',
        logs: false,
        code: `import { defineCheck, defineInterceptor, defineNamespace, ForbiddenError, logger, NoInput, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HTTP_REQUEST, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.shop');

// src/shops/shop-open.check.ts
class ShopClosedError extends ForbiddenError {
  static override readonly defMessage: string = 'The shop is closed';
}
const openDef = defineCheck({ fqn: FQN.of('ShopOpen'), contexts: ['http'], failure: ShopClosedError });
const ShopOpen = openDef.factory(() => openDef.decorate());
openDef.setCallback((ctx) => ctx.get(HTTP_REQUEST).headers['shop'] !== 'berlin');

// src/shops/timed.interceptor.ts
const log = logger.named('velo.shop.Timed');
const timedDef = defineInterceptor({ fqn: FQN.of('Timed'), contexts: ['http'] });
const Timed = timedDef.factory(() => timedDef.decorate());
timedDef.setCallback(async (ctx, _options, call) => {
  const result = await call();
  log.info('handled', { handler: \`\${ctx.host.name}.\${ctx.member}\` });
  return result;
});

// src/rentals/rentals.controller.ts
@Controller({ path: '/rentals' })
@Public()
@ShopOpen() // was @UseGuards(ShopOpenGuard)
class RentalsController {
  @Post()
  @Timed()
  @NoInput()
  @Output('leyyo.core.PlainText')
  create(_input: undefined): string {
    return 'booked';
  }
}
// hide-start
const app = await testKit.app({ classes: [RentalsController, HttpServerHost] });
const izmir = await app.inject({ method: 'POST', path: '/rentals', headers: { shop: 'izmir' } });
out('POST /rentals, shop: izmir', { status: izmir.status, body: izmir.body });
const berlin = await app.inject({ method: 'POST', path: '/rentals', headers: { shop: 'berlin' } });
out('POST /rentals, shop: berlin', { status: berlin.status, name: (berlin.body as { name: string }).name });
out('logged', app.logs.filter((l) => l.logger === 'velo.shop.Timed').map((l) => \`\${l.message} \${JSON.stringify(l.fields)}\`));
await app.stop();
// hide-end`,
      },
    ],
    more: [
      { href: '/handlers/', label: 'Handlers and middleware' },
      { href: '/decorator-utilities/', label: 'Decorator utilities' },
    ],
  },
  {
    id: 'errors',
    label: 'Errors',
    summary:
      "Nest throws `HttpException` subclasses, tied to a status; since 12.0 an exception can carry a free `errorCode` string that nothing checks. In Leyyo every error is a class with an FQN, typed params and a status; the answer names it, its message is in the caller's language, and a Leyyo caller gets the same class back (`instanceof BikeTakenError`) instead of comparing strings. A 5xx answers `leyyo.core.InternalError` without details, so nothing of the inside leaks.",
    nestCode: `throw new ConflictException('Bike is taken', {
  errorCode: 'BIKE_TAKEN', // a free string; the caller compares it by hand
});
// answer: { message, error: 'Conflict', statusCode: 409, errorCode: 'BIKE_TAKEN' }`,
    examples: [
      {
        id: 'from-nestjs-errors',
        title: "Replace `errorCode: 'BIKE_TAKEN'` with an error class",
        intro:
          "The Nest app answered a taken bike with `errorCode: 'BIKE_TAKEN'`, and the mobile app compared that string by hand. After the port, two riders who want bike b-17 at the same moment: the second gets `BikeTakenError`, told apart by its name. And the bug that was still in the price code answers a plain 500, without its stack or its message. The requests are sent in the process (hidden).",
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, Field, Input, Output } from '@leyyo/core';
import { Body, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.shop');

// src/bookings/bike-taken.error.ts
@ErrorDef(FQN, { message: 'Bike {{bikeId}} is taken until {{until}}' })
class BikeTakenError extends ConflictError {}

// src/bookings/bookings.controller.ts
class Booking {
  @Body()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@Controller({ path: '/bookings' })
@Public()
class BookingsController {
  @Post()
  @Input(Booking)
  @Output('leyyo.core.PlainText')
  book(input: Booking): string {
    if (input.bikeId === 'b-17') throw new BikeTakenError({ bikeId: 'b-17', until: '18:00' });
    throw new TypeError('cannot read properties of undefined (reading "price")'); // a bug
  }
}
// hide-start
const app = await testKit.app({ classes: [BookingsController, HttpServerHost] });
for (const bikeId of ['b-17', 'b-21']) {
  const answer = await app.inject({ method: 'POST', path: '/bookings', body: { bikeId } });
  const { name, message, params } = answer.body as { name: string; message: string; params: unknown };
  out(\`POST /bookings { bikeId: "\${bikeId}" }\`, { status: answer.status, body: { name, message, params } });
}
await app.stop();
// hide-end`,
      },
    ],
    more: [
      { href: '/error-classes/', label: 'Errors' },
      { href: '/developer-errors/', label: 'Developer errors and warnings' },
    ],
  },
  {
    id: 'config',
    label: 'Configuration',
    summary:
      "`ConfigService.get<number>('PORT')` of `@nestjs/config` answers a string unless a Joi schema or a `validate` function casts it; the type parameter is not checked. A Leyyo config is a class: its fields have types, rules and defaults, the keys come from the environment by its prefix, every value is cast and checked when the application starts, and a wrong one stops the start with the key's name, never at the first request that reads it.",
    nestCode: `@Injectable()
export class RentalsService {
  constructor(private readonly config: ConfigService) {}

  maxHours() {
    return this.config.get<number>('RENTALS_MAX_HOURS'); // '72', a string
  }
}`,
    examples: [
      {
        id: 'from-nestjs-config',
        title: 'Port `ConfigService.get<number>` to a typed config',
        intro:
          "In the Nest app `maxHours()` gave back `'72'`, a string, whatever `get<number>` said. After the port, ops set the rental limit to 72 hours and the currency to TRY, and the value arrives as a number, checked. Under the code is another deploy with a typo-sized mistake: it stops the start, naming the keys. The environment is given in the process (hidden).",
        kind: 'run',
        logs: false,
        code: `import { Config, config, defineNamespace, Field } from '@leyyo/core';
import { envSource } from '@leyyo/core'; // hide
import { Max } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

// src/rentals/rentals.config.ts
@Config(FQN, { prefix: 'RENTALS' }) // RENTALS_MAX_HOURS, RENTALS_CURRENCY
class RentalsConfig {
  @Field('leyyo.core.Integer')
  @Max(168)
  maxHours = 48;

  @Field("'EUR' | 'TRY'")
  currency: 'EUR' | 'TRY' = 'EUR';
}

// the pod's environment: RENTALS_MAX_HOURS=72, RENTALS_CURRENCY=TRY
config.load({ sources: [envSource({ env: { RENTALS_MAX_HOURS: '72', RENTALS_CURRENCY: 'TRY' } })] }); // hide

// src/rentals/rentals.service.ts
const rentals = config.get(RentalsConfig);
out('maxHours', rentals.maxHours); // a number
out('currency', rentals.currency);
// hide-start
try {
  config.load({ sources: [envSource({ env: { RENTALS_MAX_HOURS: '1000', RENTALS_CURRENCY: 'USD' } })] });
} catch (e) {
  const error = e as { name: string; items?: { message: string }[] };
  out('a deploy with RENTALS_MAX_HOURS=1000 and RENTALS_CURRENCY=USD', { error: error.name, problems: (error.items ?? []).map((i) => i.message) });
}
// hide-end`,
      },
    ],
    more: [
      { href: '/config/', label: 'Config' },
      { href: '/environment-keys/', label: 'Environment keys' },
    ],
  },
  {
    id: 'testing',
    label: 'Tests',
    summary:
      "`Test.createTestingModule` builds the module graph again for a test, `overrideProvider` replaces a dependency, and a call through the HTTP pipeline needs supertest. Leyyo's test kit starts the application's own classes with the config and settings of the test, replaces what it is given, and calls a handler through the whole pipeline (its checks, security and output) without a server, or as an HTTP request with `inject`.",
    nestCode: `const moduleRef = await Test.createTestingModule({
  controllers: [QuotesController],
  providers: [QuoteService, PriceService],
})
  .overrideProvider(PriceService)
  .useValue({ hourly: () => 5 })
  .compile();

const app = moduleRef.createNestApplication();
await app.init();
await request(app.getHttpServer()).get('/quotes/cargo').expect(200);`,
    examples: [
      {
        id: 'from-nestjs-testing',
        title: 'Port the quotes test without `Test.createTestingModule`',
        intro:
          'The quotes test was the last file of the port. It starts the application’s own classes with the price list replaced, as `overrideProvider` did, and calls the controller through its whole pipeline, with no module to rebuild and no server or supertest.',
        kind: 'run',
        logs: false,
        code: `import { Field, Inject, Injectable, Input, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

// src/pricing/price-list.ts
@Injectable()
class PriceList {
  hourly(_model: string): number {
    return 8;
  }
}
// src/quotes/quotes.controller.ts
class QuoteRequest {
  @Path()
  @Field('leyyo.core.PlainText')
  model!: string;
}

@Controller({ path: '/quotes' })
@Public()
class QuotesController {
  @Inject(PriceList)
  accessor prices!: PriceList;

  @Get('/:model')
  @Input(QuoteRequest)
  @Output('leyyo.core.Integer')
  quote(input: QuoteRequest): number {
    return this.prices.hourly(input.model) * 3;
  }
}

// test/quotes.test.ts
const app = await testKit.app({
  classes: [PriceList, QuotesController, HttpServerHost],
  overrides: [{ key: PriceList, provider: { useValue: { hourly: () => 5 } } }], // was overrideProvider
});
const result = await app.call(QuotesController, 'quote', { model: 'cargo' }); // checks, security and output included
if (result.ok) out('quote', result.body); // 5 an hour, three hours
await app.stop(); // hide`,
      },
    ],
    more: [
      { href: '/test-kit/', label: 'Testing' },
      { href: '/common-mistakes/', label: 'Common mistakes' },
    ],
  },
];

/** The pitfalls of everyday Nest that the platform takes away, for the closing list. */
export const NEST_PITFALLS: readonly { readonly nest: string; readonly leyyo: string }[] = [
  {
    nest: 'A route without `@UseGuards(AuthGuard(...))` is open, and nothing tells whether it was meant to be.',
    leyyo:
      'Every route says who may call it (`@Authenticate`, a permission rule or `@Public()`); one that says nothing is closed in production, and a permission rule without authentication fails the start.',
  },
  {
    nest: "`@Get(':id')` declared before `@Get('me')` shadows it on order-sensitive adapters, silently by default.",
    leyyo:
      'The route table is checked as it is built: two routes a request cannot tell apart, a parameter no field reads, a duplicate, each a warning or a developer error at the start.',
  },
  {
    nest: '`emitDecoratorMetadata` needs its own build setup under esbuild, SWC or tsx; without it a dependency is `undefined` at the first request.',
    leyyo:
      'Standard TC39 decorators, no `reflect-metadata`: any TypeScript build runs it, and the types come from `leyyo gen`.',
  },
  {
    nest: '`forwardRef(() => X)` on both sides of a cycle; an ES module build needs a wrapper type on both sides too.',
    leyyo:
      'Accessors resolve lazily, so the container needs nothing for a cycle; two files that import each other need `lazyRef(() => X)`, on both sides to hold in any import order (the measured circular dependencies page).',
  },
  {
    nest: 'Generics in OpenAPI by hand (`@ApiExtraModels`, `getSchemaPath`, `allOf`).',
    leyyo: 'The documents come from the types, generics included (`/api-docs/`).',
  },
];
