/**
 * The GraphQL page (`/graphql/`): `@leyyo/graphql` and the workspaces of leyyo/graphql-mono
 * (`@leyyo/graphql-http`, `@leyyo/graphql-ws`, `@leyyo/graphql-federation`, and the private
 * composition check `federation-compose`). Resolvers on the DI of `@leyyo/core`, the schema made
 * from their DTOs, the HTTP endpoint and subscriptions over WebSocket, errors, batch fields, the
 * middleware of an operation, limits, enum names, field rules, `@defer`, Apollo Federation 2, an
 * SDL kept by code made from it, and extensions of the engine. The examples run in memory
 * (`MemoryHttpProvider` of `@leyyo/server` for HTTP); the WebSocket example starts the Node.js
 * HTTP server on a free port of 127.0.0.1 and talks to it with the `WebSocket` of Node.js. Each
 * runs in a process of its own (`node commands/examples.cjs graphql`, `isolate`); their outputs go
 * into `graphql.generated.json`, without ports, correlation ids and times.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const GRAPHQL_SECTIONS: readonly PiiSink[] = [
  {
    id: 'resolvers',
    level: 'build',
    principles: ['convention-over-configuration', 'single-source'],
    label: 'A resolver: queries, mutations and fields',
    summary:
      'A resolver is a class with `@GraphqlResolver(Type?)`; it is injectable, like a controller. `@GraphqlQuery(name?)` makes a method a root field of `Query`, `@GraphqlMutation(name?)` one of `Mutation`, `@GraphqlSubscription(name?)` one of `Subscription`; the field is named after the method unless a name is given, and a name GraphQL does not take is the `DeveloperError` `leyyo.graphql.invalid-name`. `@GraphqlField(name?)` resolves a field of the resolver’s type (`@GraphqlResolver(BikeDto)`) instead of reading it from the parent object, and reads that parent with `graphqlEngine.parentOf(ctx)`; a `@GraphqlField` in a resolver without a type is `leyyo.graphql.field-without-type`, two methods giving one field `leyyo.graphql.name-repeated`. Arguments and results are the `@Input` and `@Output` of the method, as on an HTTP route: the same input pipeline (cast, rules, refusal with every problem at its path), the same middleware and the same output cast. A method that takes no arguments but needs its context (a field resolver reading its parent) carries `@NoInput()` of `@leyyo/core` and names its first parameter `_input: undefined` (a method without parameters needs neither); without it, a method whose input has no type (`_input: unknown`, no `@Input`, no signature recorded by `leyyo gen`) is refused at `graphqlEngine.create` with the developer error `leyyo.core.handler.untyped-input`, as an unchecked input would be. `graphqlEngine.create({ resolvers?, container?, pipeline? })` builds the schema and compiles every resolver method once (every `@GraphqlResolver` of the process when `resolvers` is left out, from the global container when `container` is); `runtime.execute({ query, variables?, operationName? })` runs one operation and never throws: errors are in `errors`.',
    examples: [
      {
        id: 'graphql-resolvers',
        title: 'The bikes of the fleet, for the new fleet app',
        intro:
          'The fleet app’s screens each wanted a slightly different shape of a bike, and the REST API grew a route per screen. GraphQL lets each screen ask for its own fields. A resolver is a class like a controller: a query or a mutation is a method with `@Input` and `@Output`, and `dayRate` is a field resolver, computed from its parent bike and run only when an operation asks for it. Why the same decorators as HTTP: the schema is built from the DTOs and the input pipeline checks the arguments, so a route and a field share one contract and one set of rules. The service runs with `DEPLOY_ENV=development` here (hidden): a resolver without security is closed in production and staging.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.resolver.ts
import { defineNamespace, Field, Fqn, Input, NoInput, NotFoundError, Output, type HandlerContext } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlField, GraphqlMutation, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';

const FQN = defineNamespace('velo.fleet');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(FQN)
class BikeDto {
  @Field('string')
  id!: string;

  @Field('string')
  model!: string;

  @Field('leyyo.core.Integer')
  weightGrams!: number;
}

@Fqn(FQN)
class BikeIdDto {
  @Field('string')
  id!: string;
}

@Fqn(FQN)
class RenameBikeDto {
  @Field('string')
  id!: string;

  @Field('string')
  model!: string;
}

const fleet = new Map<string, BikeDto>([
  ['b-17', { id: 'b-17', model: 'Velo City', weightGrams: 17_500 }],
  ['b-42', { id: 'b-42', model: 'Velo Trail', weightGrams: 14_200 }],
]);

@GraphqlResolver(BikeDto)
class BikeResolver {
  @GraphqlQuery()
  @Output('velo.fleet.BikeDto[]')
  bikes(): BikeDto[] {
    return [...fleet.values()];
  }

  @GraphqlQuery('bike')
  @Input(BikeIdDto)
  @Output('velo.fleet.BikeDto | undefined')
  findBike(input: BikeIdDto): BikeDto | undefined {
    return fleet.get(input.id);
  }

  @GraphqlMutation()
  @Input(RenameBikeDto)
  @Output(BikeDto)
  renameBike(input: RenameBikeDto): BikeDto {
    const bike = fleet.get(input.id);
    if (bike === undefined) throw new NotFoundError({ entity: 'bike', id: input.id });
    bike.model = input.model;
    return bike;
  }

  @GraphqlField()
  @Output('number')
  @NoInput()
  dayRate(_input: undefined, ctx: HandlerContext): number {
    const bike = graphqlEngine.parentOf(ctx) as BikeDto;
    return 10 + bike.weightGrams / 1000;
  }
}

const runtime = graphqlEngine.create({ resolvers: [BikeResolver] });
const bikes = await runtime.execute({ query: '{ bikes { id model dayRate } }' });
out('bikes', bikes.data);

const trail = await runtime.execute({ query: '{ bike(id: "b-42") { model } }' });
out('trail', trail.data);

const renamed = await runtime.execute({
  query: 'mutation Rename($id: String!, $model: String!) { renameBike(id: $id, model: $model) { id model } }',
  variables: { id: 'b-17', model: 'Velo City Plus' },
});
out('renamed', renamed.data);

const missing = await runtime.execute({ query: '{ bike { model } }' });
out('errors', missing.errors?.map((e) => e.message));`,
      },
    ],
    nest: '`@Resolver(() => Bike)` with `@Query`, `@Mutation` and `@ResolveField` of `@nestjs/graphql`, `GraphQLModule.forRoot` with a driver (Apollo or Mercurius), `@Args` per argument, and the class-validator `ValidationPipe` for the input.',
  },
  {
    id: 'schema',
    level: 'build',
    principles: ['single-source', 'convention-over-configuration'],
    label: 'The schema from the DTOs',
    summary:
      'The schema is code first: `schemaBuilder.build(resolvers)` makes it from the resolvers’ `@Input` and `@Output` DTOs, and the runtime serves the same one. A type is named after the last segment of its FQN without `Dto` (`velo.rental.RentalDto` → `Rental`), an input adds `Input`, a generic its arguments first (`HttpList<RentalDto>` → `RentalHttpList`), a literal or enum the last segment of its FQN. Every class is named through `contractNames` of `@leyyo/core`, so the schema is the same on every run and a generated client changes only when the code does: a name already taken by another type (two `RentalDto` of two packages, or a built-in name such as `Query`, `Int` or `Long`) stops the build with the developer error `leyyo.core.contract.name-clash`, naming both, never a number (`@GraphqlName` renames one), and a class without an FQN is named by its class name with the warning `leyyo.core.fqn.missing`. The fields of an `@Input` DTO are the arguments of the field; an input that is no DTO is one argument, `input`. Scalars come from the format of a field, not from a table (see the table below): an integer is `Int` when both its limits fit 32 bits (`leyyo.core.Port`, `@Integer({ min: 18, max: 120 })`), `Float` when it is a safe integer (its type is `leyyo.core.Integer` or its rule `@Integer`, also with only one limit) or its limits are within 2^53, and `Long`, sent as a decimal text, only when its limits are larger or unknown on an integer no rule keeps safe; one rule, whichever way the integer was written; a format with a scalar of its own (`leyyo.core.Email`) gets it with `@specifiedBy(url:)`. A type without `undefined` is non-null; a field with a resolver is nullable at its top, so its error nulls only that field. An input field with a default (`limit = 20`) may be left out and shows its default. `Map`, `Record`, `object`, `unknown` and unions of scalars are `JSON`. `@Description` and `@Deprecated` of `@leyyo/doc` become the description and `@deprecated(reason)`, followed by a line of the field’s rules in words; the JSON Schema of each field is under `extensions.jsonSchema`. A schema without any `@GraphqlQuery` is `leyyo.graphql.no-query`: GraphQL needs one. A `@deprecated` of the SDL comes from `@Deprecated(reason?)` of `@leyyo/doc`, which the schema builder reads; `@Deprecated` of `@leyyo/core` does not reach the SDL yet, so this page keeps doc’s on the field, though doc’s is deprecated itself since 2.0.17 (it warns `leyyo.core.deprecated.used` on its first use; the deprecating an API page).',
    examples: [
      {
        id: 'graphql-schema',
        title: 'The rentals of a rider, as SDL',
        intro:
          'The front-end team asked for the schema file to generate their types. Nobody writes it: the SDL comes from the DTOs and resolvers, so it can’t drift from the code. A literal becomes an enum, a `@Description` a description, a `@Deprecated` field `@deprecated`. The SDL is printed with `printSchema` of graphql-js.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.resolver.ts
import { defineLiteral, defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
import { Deprecated, Description } from '@leyyo/doc';
import { GraphqlMutation, GraphqlQuery, GraphqlResolver, schemaBuilder } from '@leyyo/graphql';
import { printSchema } from 'graphql';

const FQN = defineNamespace('velo.rental');

// leyyo-define:literal
const ITEMS = ['booked', 'in-progress', 'returned'] as const;
type RentalStatus = (typeof ITEMS)[number];
const RentalStatusItems: readonly [RentalStatus, ...RentalStatus[]] = ITEMS;
defineLiteral(RentalStatusItems, FQN.of('RentalStatus'));

@Fqn(FQN)
@Description('A rental of one bike by one rider')
class RentalDto {
  @Field('string')
  id!: string;

  @Field('velo.rental.RentalStatus')
  status!: RentalStatus;

  @Field('date')
  startedAt!: Date;

  @Field('date | undefined')
  endedAt?: Date;

  @Field('number')
  priceEur!: number;

  @Field('leyyo.core.Integer')
  meters!: number;

  @Field('leyyo.core.Port')
  dockPort!: number;

  @Field('bigint')
  ledgerNo!: bigint;

  @Field('leyyo.core.Email')
  riderEmail!: string;

  @Field('boolean')
  isPaid!: boolean;

  @Deprecated('Use priceEur')
  @Field('number | undefined')
  price?: number;
}

@Fqn(FQN)
class RentalFilterDto {
  @Field('velo.rental.RentalStatus | undefined')
  status?: RentalStatus;

  @Field('leyyo.core.Integer')
  limit = 20;
}

@Fqn(FQN)
class ReturnRentalDto {
  @Field('string')
  id!: string;
}

@GraphqlResolver()
class RentalResolver {
  @GraphqlQuery()
  @Input(RentalFilterDto)
  @Output('velo.rental.RentalDto[]')
  rentals(): RentalDto[] {
    return [];
  }

  @GraphqlMutation()
  @Input(ReturnRentalDto)
  @Output(RentalDto)
  returnRental(): RentalDto | undefined {
    return undefined;
  }
}

const sdl = printSchema(schemaBuilder.build([RentalResolver]));
out('sdl', sdl.slice(sdl.indexOf('type Query')).split('\\n').filter((l) => l !== ''));`,
      },
    ],
    nest: 'Code first with `@ObjectType`, `@InputType` and `@Field(() => Int)` on every field, besides the DTO’s own class-validator decorators; `Int` is chosen by hand, and a 64-bit integer needs a custom scalar of your own.',
  },
  {
    id: 'http',
    level: 'build',
    principles: ['secure-by-default'],
    label: 'Serving it over HTTP',
    summary:
      '`graphqlHttp.mount(runtime, { path? })` of `@leyyo/graphql-http` adds `POST` and `GET` routes at the context path and `/graphql` (`/rentals-api/graphql`) to the attached HTTP server, before it listens, on any provider of `@leyyo/server` (Fastify, Express, the Node.js server, the memory one of tests); without a server it is `leyyo.graphql.no-server`. Or let the lifecycle do it: `GraphqlHttpHost` next to `HttpServerHost` in the container mounts the runtime of the `@GraphqlResolver` classes of its application at bootstrap: those its container sees (`resolverClasses(container)`), never every resolver of the process, so an application with its own `classes` (a test’s `testKit.app({ classes })` too) lists its resolvers there, and one that is only imported is no longer served; without any resolver nothing is mounted and `/graphql` answers 404. An application on the global container sees every resolver it imported. By hand, `graphqlEngine.create({ resolvers })` takes the given classes, `graphqlEngine.create({ container })` those of that container, `graphqlEngine.create()` those of the global one. `POST` takes every operation as `application/json` (a charset may follow); a form, `multipart/form-data` or `text/plain` body, which a browser sends to another site without a CORS preflight, is answered 415 and never runs, so a page of another site cannot run a mutation with the user’s cookies. `GET` takes queries only: a mutation is 405 with `Allow: POST`. Answers are `application/graphql-response+json`, 200 with `data`, else the status of the first error; a client that asks only for `application/json` gets 200 always. A request GraphQL cannot run (no query, variables that are not an object, an operation name that is not a text) is answered 400 in the envelope of the operations’ errors, with the error’s name in `extensions`. The correlation id of the request comes back in the answer; middleware reads the request through `HTTP_REQUEST`. The routes go through `httpServer.addRoute`, so `httpServer.dispatch` (the service’s own bulk) answers them like a controller’s route.',
    examples: [
      {
        id: 'graphql-http',
        title: 'The stations of the rentals API, over HTTP',
        intro:
          'The station screen of the app sends its queries to `/graphql` of the rentals API, beside its REST routes. `graphqlHttp.mount` serves the runtime there: `POST` for everything, `GET` for queries only (a mutation over `GET` is 405, so a link or a prefetch can never change data), and the media type the client accepts. `MemoryHttpProvider` stands for Fastify: `app.inject` sends a request through the same routes without a port.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station.resolver.ts
import { defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlMutation, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { graphqlHttp } from '@leyyo/graphql-http';
import { MemoryHttpProvider, type HttpReply } from '@leyyo/server';

const FQN = defineNamespace('velo.stations');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(FQN)
class StationDto {
  @Field('string')
  name!: string;

  @Field('leyyo.core.Integer')
  freeDocks!: number;
}

@Fqn(FQN)
class CloseStationDto {
  @Field('string')
  name!: string;
}

@GraphqlResolver()
class StationResolver {
  @GraphqlQuery()
  @Output('velo.stations.StationDto[]')
  stations(): StationDto[] {
    return [{ name: 'Kadıköy Pier', freeDocks: 4 }, { name: 'Moda Park', freeDocks: 0 }];
  }

  @GraphqlMutation()
  @Input(CloseStationDto)
  @Output('boolean')
  closeStation(): boolean {
    return true;
  }
}

// src/main.ts
const app = MemoryHttpProvider.create().http({ contextPath: 'rentals-api' }).attach();
graphqlHttp.mount(graphqlEngine.create({ resolvers: [StationResolver] }));
const posted = await app.inject({
  method: 'POST',
  path: '/rentals-api/graphql',
  headers: { 'correlation-id': 'c-7f3a91' },
  body: { query: '{ stations { name freeDocks } }' },
});
out('Content-Type', posted.contentType);
out('answer', JSON.parse(String(posted.body)));

const asked = await app.inject({ method: 'GET', path: '/rentals-api/graphql', query: { query: '{ stations { name } }' } });
out('answer', JSON.parse(String(asked.body)));

const overGet = await app.inject({ method: 'GET', path: '/rentals-api/graphql', query: { query: 'mutation { closeStation(name: "Moda Park") }' } });
out('status', overGet.status);
out('Allow', overGet.headers['Allow']);
out('errors', (JSON.parse(String(overGet.body)) as { errors: unknown[] }).errors);

const older = await app.inject({ method: 'POST', path: '/rentals-api/graphql', headers: { accept: 'application/json' }, body: { query: '{ nothing }' } });
out('Content-Type', older.contentType);`,
      },
    ],
    nest: '`GraphQLModule.forRoot({ driver: ApolloDriver })` serves Apollo Server’s own endpoint; CSRF prevention, `GET` for queries and the media types are Apollo’s options, and a non-Apollo driver behaves otherwise.',
  },
  {
    id: 'errors',
    level: 'build',
    principles: ['graceful-degradation'],
    label: 'Errors and partial results',
    summary:
      'Errors are told apart by their class, never by a code. A resolver that throws nulls only its own field: the rest of the answer stays, and the error is in `errors` with its `path` and `extensions: { name, status, params }` (and `items` of a multiple error, `correlation` when the call has one): `name` is the FQN of the error’s class (`leyyo.core.NotFoundError`), `params` the params of its public JSON without the error’s own `$` params (`{ entity: "rental", id: "r-404" }`), as in an HTTP body: they tell the server what to answer and never travel, and `status` beside them is what a caller’s `reviveError` keeps for a class it does not know. A 5xx is sent as `Internal error`, `leyyo.core.InternalError`, status 500, and logged on the server; its message never leaves. An app middleware that refuses the operation ends it without `data`. The message is in the call’s language: the language a caller middleware set (`callLanguage`) picks the error text (`errorTexts.use(...)`) by the error’s name, for the items of a multiple error too. GraphQL’s own errors (syntax, validation) come from graphql-js in English. `graphqlErrors.of(result)` and `graphqlErrors.from(thrown)` make these GraphQL errors for a transport of your own. The locale of the texts an answer carries goes out by the rule of every Leyyo transport: `Content-Language` with `Vary: Accept-Language` over HTTP, `extensions.language` of a payload over WebSocket, only when the answer carries a public Leyyo error while the process has error texts, or data of a call that set a language of its own; `graphqlLanguage.of(payload, call)` decides.',
    examples: [
      {
        id: 'graphql-errors',
        title: 'One rental is missing, the fleet database is down',
        intro:
          'A rider’s screen asked for three things at once and one of them failed; the old API failed the whole page. Here each root field answers on its own: one answers, one throws a 404, one fails with a bug that is never shown to the caller. Each error carries the `name` of its class in its extensions, so the app tells them apart without parsing a message, and the message comes in the caller’s language: the same operation is run again in Turkish, as a caller middleware would set it from `Accept-Language`.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.resolver.ts
import { callLanguage, defineEnricher, defineNamespace, errorTexts, MapErrorTextSource, NotFoundError, Output, PipelineSettings } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';

const FQN = defineNamespace('velo.rental');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@GraphqlResolver()
class RentalResolver {
  @GraphqlQuery()
  @Output('string')
  rider(): string {
    return 'Ada';
  }

  @GraphqlQuery()
  @Output('string')
  rental(): string {
    throw new NotFoundError({ entity: 'rental', id: 'r-404' });
  }

  @GraphqlQuery()
  @Output('number')
  fleetSize(): number {
    throw new TypeError('cannot read the pool');
  }
}

const query = '{ rider rental fleetSize }';
const english = await graphqlEngine.create({ resolvers: [RentalResolver] }).execute({ query });
out('data', english.data);
out('errors', english.errors?.map((e) => ({ message: e.message, path: e.path, name: e.extensions['name'], params: e.extensions['params'] })));

errorTexts.use(new MapErrorTextSource({ tr: { NotFoundError: '{{entity}} {{id}} bulunamadı' } }));
const turkishDef = defineEnricher({ fqn: FQN.of('Turkish'), contexts: ['graphql'] });
turkishDef.setCallback(() => {
  callLanguage.set('tr');
});
const turkish = await graphqlEngine
  .create({ resolvers: [RentalResolver], pipeline: new PipelineSettings().use(turkishDef) })
  .execute({ query: '{ rental }' });
out('in Turkish', turkish.errors?.map((e) => e.message));

const broken = await graphqlEngine.create({ resolvers: [RentalResolver] }).execute({ query: '{ rider' });
out('a syntax error', broken.errors?.map((e) => e.message));`,
      },
    ],
    nest: 'Apollo’s `formatError` and an exception filter turn exceptions into GraphQL errors by hand; `extensions.code` is a code string (`NOT_FOUND`) that clients compare, and an internal message leaks unless the filter hides it.',
  },
  {
    id: 'batch',
    level: 'scale',
    principles: ['convention-over-configuration'],
    label: 'Batch fields instead of DataLoader',
    summary:
      "N+1 is solved by the engine, not in the resolvers: `@GraphqlField({ isBatch: true })` is called once for all the parents an operation asks the field of, instead of once per parent. The method reads them with `graphqlEngine.parentsOf(ctx)` and returns one result per parent, in their order; its `@Output` is that list (`@Output('velo.people.RiderDto[]')`), the field’s type its item. Another `@Output` is the `DeveloperError` `leyyo.graphql.batch-output` when the class is read. The calls of one pass wait until the pass is over (a resolved promise, then `process.nextTick`, as DataLoader does) and run as one call: the method’s middleware runs once per batch (below, `rider` runs once for ten rentals, with the three distinct ids, while the plain `bike` field runs ten times). Calls with other arguments are batched apart. A batch that fails fails each of its fields with the same error; a list of another length is `leyyo.graphql.batch-length` (logged), and each field gets `leyyo.core.InternalError`.",
    examples: [
      {
        id: 'graphql-batch',
        title: 'The riders of ten rentals in one call',
        intro:
          'The rentals list asked for each rental’s rider, and the logs showed one query to the people service per rental: the N+1 problem. `rider` is a batch field: it is called once with every parent the operation asks it for and returns one result per parent, in their order. Why a batch field and not DataLoader: N+1 is solved where the operation is executed, so nobody writes and wires a loader per field; the calls of one pass wait for the pass to end, as DataLoader does, and run as one call, its middleware once per batch. `bike`, a plain field resolver, runs once per rental; the counts show how often each method ran.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.resolver.ts
import { defineNamespace, Field, Fqn, Output, NoInput, type HandlerContext } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlField, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';

const PEOPLE = defineNamespace('velo.people');
const RENTAL = defineNamespace('velo.rental');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(PEOPLE)
class RiderDto {
  @Field('string')
  id!: string;

  @Field('string')
  name!: string;
}

@Fqn(RENTAL)
class RentalDto {
  @Field('string')
  id!: string;

  @Field('string')
  riderId!: string;
}

const riders = new Map([['p-1', 'Ada'], ['p-2', 'Alan'], ['p-3', 'Grace']]);

@GraphqlResolver(RentalDto)
class RentalResolver {
  @GraphqlQuery()
  @Output('velo.rental.RentalDto[]')
  rentals(): RentalDto[] {
    return Array.from({ length: 10 }, (_, i) => ({ id: \`r-\${i + 1}\`, riderId: \`p-\${(i % 3) + 1}\` }));
  }

  @GraphqlField({ isBatch: true })
  @Output('velo.people.RiderDto[]')
  @NoInput()
  rider(_input: undefined, ctx: HandlerContext): RiderDto[] {
    const rentals = graphqlEngine.parentsOf(ctx) as RentalDto[];
    const ids = [...new Set(rentals.map((r) => r.riderId))];
    out('riders asked', ids); // one query for the distinct ids
    return rentals.map((r) => ({ id: r.riderId, name: riders.get(r.riderId) ?? '?' }));
  }

  @GraphqlField()
  @Output('string')
  @NoInput()
  bike(_input: undefined, ctx: HandlerContext): string {
    return \`bike of \${(graphqlEngine.parentOf(ctx) as RentalDto).id}\`;
  }
}

const result = await graphqlEngine.create({ resolvers: [RentalResolver] }).execute({ query: '{ rentals { id bike rider { name } } }' });
out('the first three', (result.data?.['rentals'] as unknown[]).slice(0, 3));`,
      },
    ],
    nest: 'A DataLoader per request in a request-scoped provider, wired into the context by hand, and `@ResolveField` calls `loader.load(id)`; forgetting it is a silent N+1.',
  },
  {
    id: 'middleware',
    level: 'scale',
    principles: ['secure-by-default', 'least-privilege'],
    label: 'Middleware, context and @Public',
    summary:
      "Each operation runs in its own `graphql` context. The app’s middleware of the `graphql` context runs once per operation, not once per field: its enrichers, then its request checks, then its interceptors around the whole operation; a query of fifty fields authenticates once. Each resolver then runs only its own middleware (of its class and method), in an `asl.fork` of the operation’s context, so what the app’s middleware wrote (claims, language) is there and what a resolver writes stays in its fork. The app’s security middleware (a check tagged `security`) is left out only when every resolver the operation selects is `@Public` of `@leyyo/security`: its root fields and the field resolvers below them, in every fragment of the document; one private resolver and it runs. An app check of the `input` stage is refused at `create` (`leyyo.graphql.app-input-check`): an operation has no single input, so it goes on the resolvers. `graphqlCall` (`leyyo.graphql.GraphqlCall`) holds `operationType` and `operationName` (the OpenTelemetry `graphql.operation.*` attributes) for the operation and `field` (`Query.rentals`) in each resolver’s fork. `execute(request, prepare?, locals?)` takes the transport’s data: `prepare` writes into the handler context before the middleware, `locals` go with `setLocal` into the handler context of the operation and of every resolver (the HTTP request, which stays out of the shared context). The whole operation is measured and classified by the app’s duration limits (`onDuration` with target `graphql.{name or kind}`, else a log line); the app’s `@Timeout` wraps the operation, a resolver’s own `@Timeout` only its field. Every resolver says who may call it: a security middleware (a check tagged `security`, such as `@Authenticate()` of `@leyyo/security` on the method or its class, or an app-wide one of the `graphql` context) or `@Public()` for a field open to everyone. `graphqlEngine.create` warns of each resolver that says neither (`leyyo.graphql.resolver.unsecured`, also written to `.TODO.md` on a developer machine). In production and staging (`DEPLOY_ENV`, else `NODE_ENV`; an environment nobody states is production) such a resolver is closed too: its field answers the developer error `leyyo.graphql.unsecured-resolver`, a hidden 500 for the client, and the log names the field. A stated development or test environment keeps it open with the warning only; `GRAPHQL_SHOULD_CLOSE_UNSECURED_HANDLERS=false` keeps it open everywhere, and `@Suppress('leyyo.graphql.resolver.unsecured', reason)` on the resolver silences the warning and keeps it open. Every resolver is checked, whatever its name or its file: since `@leyyo/graphql` 2.0.57 a class whose FQN starts with `leyyo.` is no exception, as on the gRPC (2.0.63) and WebSocket (2.0.59) controllers. The other examples of this page have no security, so they state `DEPLOY_ENV: 'development'`.",
    examples: [
      {
        id: 'graphql-middleware',
        title: 'A rider’s dashboard, and the public station list',
        intro:
          'The dashboard query shows a rider’s own rentals, while the station list on the website is public. The same enrichers and checks as on HTTP run on each operation, once per operation and not per field: the guard runs for the dashboard, not for a query whose resolvers are all `@Public`. The token comes in through `prepare`, as the HTTP transport passes the request.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/dashboard.resolver.ts
import { asl, defineCheck, defineEnricher, defineNamespace, ForbiddenError, Output, PipelineSettings, token, type HandlerContext } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { graphqlCall, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.rental');

config.load({ sources: [envSource({ env: {} })] }); // hide

const TOKEN = token<string>(FQN.of('Token'));
const RIDER = token<string>(FQN.of('Rider'));
const identifyDef = defineEnricher({ fqn: FQN.of('Identify'), contexts: ['graphql'] });
identifyDef.setCallback((ctx) => {
  out('identify', \`\${graphqlCall.operationType} \${graphqlCall.operationName ?? '-'}\`);
  ctx.set(RIDER, ctx.find(TOKEN) === 't-ada' ? 'ada' : 'nobody');
});
const guardDef = defineCheck({ fqn: FQN.of('Guard'), contexts: ['graphql'], tags: ['security'], failure: ForbiddenError });
guardDef.setCallback(() => {
  out('guard', asl.find(RIDER));
  return asl.find(RIDER) !== 'nobody';
});

@GraphqlResolver()
class DashboardResolver {
  @GraphqlQuery()
  @Output('string')
  me(): string {
    out('resolve', graphqlCall.field);
    return asl.find(RIDER) ?? '?';
  }

  @GraphqlQuery()
  @Output('leyyo.core.Integer')
  openRentals(): number {
    out('resolve', graphqlCall.field);
    return 1;
  }

  @Public()
  @GraphqlQuery()
  @Output('string[]')
  stations(): string[] {
    out('resolve', graphqlCall.field);
    return ['Kadıköy Pier', 'Moda Park'];
  }
}

const runtime = graphqlEngine.create({
  resolvers: [DashboardResolver],
  pipeline: new PipelineSettings().use(identifyDef).use(guardDef),
});
const withToken = (value: string) => (ctx: HandlerContext) => ctx.set(TOKEN, value);

const dashboard = await runtime.execute({ query: 'query Dashboard { me openRentals stations }' }, withToken('t-ada'));
out('dashboard', dashboard.data);

const stranger = await runtime.execute({ query: 'query Dashboard { me }' }, withToken('t-unknown'));
out('error', stranger.errors?.[0]?.extensions['name']);

const open = await runtime.execute({ query: '{ stations }' });
out('stations', open.data);`,
      },
    ],
    nest: 'Guards and interceptors run per resolver call (`GqlExecutionContext`), so an app-wide guard runs again for every field resolver; `@Public` is a metadata key your guard reads by hand.',
  },
  {
    id: 'limits',
    level: 'scale',
    principles: ['secure-by-default', 'defense-in-depth', '12f-3'],
    label: 'Limits and introspection',
    summary:
      '`GraphqlConfig` (`GRAPHQL_*`, table above) is read for every operation, so a change at run time counts. After validation and before any middleware or resolver, an operation deeper than `maxDepth` is refused with `QueryTooDeepError` (`depth`, `maxDepth`), one with more fields than `maxFields` (fragments expanded, aliases counted) with `QueryTooLargeError` (`fields`, `maxFields`), and a question for the schema (`__schema`, `__type`) while introspection is off with `IntrospectionOffError`; all three are 400 with no `data`. Introspection is on only with `IS_LOCAL` or in a stated development environment (`DEPLOY_ENV`, else `NODE_ENV`, is `development`; an environment nobody states is production) unless `GRAPHQL_INTROSPECTION` says otherwise; `__typename` is always allowed. The schema’s own fields count against `maxFields` but not against `maxDepth`, so a client’s introspection query fits the depth. Each fragment is measured once and the walk stops at the first limit passed, so a document of many spreads costs no more than its size. `maxTokens` is checked while parsing: graphql-js stops at the token past the limit, and the operation is refused with `QueryTooLongError` (`maxTokens`, 400, no `data`) before it is parsed through; a text with a syntax error within the limit keeps graphql-js’s own `Syntax Error: ...` (no `extensions`). The operation reads the config, so it needs it loaded: the lifecycle does it at its `config` stage; a test or a script loads it (`config.load(...)`).',
    examples: [
      {
        id: 'graphql-limits',
        title: 'A production service with tight limits',
        intro:
          'Someone sent the public API a query nested twelve levels deep, and one pod spent a minute on it. In production every operation is measured before it runs: its depth, its fields and its tokens, and introspection is off unless turned on. The limits are set low here so short operations pass them, and the service runs in production (`DEPLOY_ENV`), where a resolver without security is closed; the query is `@Public`.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.resolver.ts
import { config, envSource, defineNamespace, Field, Fqn, Output } from '@leyyo/core';
import { GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { Public } from '@leyyo/security';

const GEO = defineNamespace('velo.geo');
const FLEET = defineNamespace('velo.fleet');

@Fqn(GEO)
class CityDto {
  @Field('string')
  name!: string;
}
@Fqn(GEO)
class StationDto {
  @Field('string')
  name!: string;

  @Field('velo.geo.CityDto')
  city!: CityDto;
}
@Fqn(FLEET)
class BikeDto {
  @Field('string')
  id!: string;

  @Field('velo.geo.StationDto')
  station!: StationDto;
}

@GraphqlResolver()
class BikeResolver {
  @GraphqlQuery()
  @Public() // open on purpose: in production a resolver without security is closed
  @Output('velo.fleet.BikeDto')
  bike(): BikeDto {
    return { id: 'b-17', station: { name: 'Moda Park', city: { name: 'Istanbul' } } };
  }
}

const env = { GRAPHQL_MAX_DEPTH: '3', GRAPHQL_MAX_FIELDS: '6', GRAPHQL_MAX_TOKENS: '40', DEPLOY_ENV: 'production' };
config.load({ sources: [envSource({ env })] });
const runtime = graphqlEngine.create({ resolvers: [BikeResolver] });
const three = await runtime.execute({ query: '{ bike { station { name } } }' });
out('three levels', three.data);

const four = await runtime.execute({ query: '{ bike { station { city { name } } } }' });
out('four levels', four.errors?.[0]?.message);

const seven = await runtime.execute({ query: '{ bike { id a: id b: id c: id station { name } } }' });
out('seven fields', seven.errors?.[0]?.message);

const schema = await runtime.execute({ query: '{ __schema { queryType { name } } }' });
out('introspection', schema.errors?.[0]?.message);

const long = await runtime.execute({ query: \`{ bike { id } } \${'fragment F on Bike { id } '.repeat(5)}\` });
out('a long text', long.errors?.[0]?.message);

config.load({ sources: [envSource({ env: { ...env, GRAPHQL_INTROSPECTION: 'true' } })] });
const opened = await runtime.execute({ query: '{ __schema { queryType { name } } }' });
out('introspection on', opened.data);`,
      },
    ],
    nest: 'No limits of its own: depth and complexity are community plugins (graphql-depth-limit, graphql-query-complexity) added as validation rules, and introspection is the driver’s `introspection` option.',
  },
  {
    id: 'enums',
    level: 'scale',
    principles: ['ubiquitous-language'],
    label: 'Kebab-case values as enum names',
    summary:
      "GraphQL enum values must be names (`[_A-Za-z][_0-9A-Za-z]*`), so the kebab-case values of literals and string enums are published with converted names, one to one: `graphqlEnum.from(...values)` gives the names (upper case, `-` → `_`, a leading `_` before a digit: `'2fa'` → `_2FA`), `graphqlEnum.to(items, ...names)` the values back, checked against the literal’s `{Domain}Items`. Values fixed outside the org keep their form (country codes, health states, OpenTelemetry values, the referential actions of the ORMs): an uppercase or snake value is a name already (`'TR'` → `TR`, `'always_on'` → `always_on`), and uppercase words joined by single spaces get `_` for each space (`'SET NULL'` → `SET_NULL`, and back). Any other value is the `DeveloperError` `leyyo.graphql.enum.invalid-value`, two values of one list with one name `leyyo.graphql.enum.name-clash`, and a name of no value an `UnknownEnumNameError` (400). On the server graphql-js maps them itself: resolvers take and return `'in-progress'`. A front end translates at its boundary with the same rule (the org’s Angular library), so application code always sees the kebab-case value.",
    examples: [
      {
        id: 'graphql-enums',
        title: 'The status of a rental, in and out',
        intro:
          'GraphQL enum values are `IN_PROGRESS`, while the code and the database say `in-progress`. A literal of the core becomes a GraphQL enum, and each value is translated at the edge, both ways, so the resolver only ever sees `in-progress`. Why literals over TypeScript enums: they are plain strings at run time, so the same list validates, iterates and travels as it is.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.resolver.ts
import { defineLiteral, defineNamespace, DeveloperError, Field, Fqn, Input, Output } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { graphqlEnum, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';

const FQN = defineNamespace('velo.rental');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

// leyyo-define:literal
const ITEMS = ['booked', 'in-progress', 'returned'] as const;
type RentalStatus = (typeof ITEMS)[number];
const RentalStatusItems: readonly [RentalStatus, ...RentalStatus[]] = ITEMS;
defineLiteral(RentalStatusItems, FQN.of('RentalStatus'));

@Fqn(FQN)
class RentalQueryDto {
  @Field('velo.rental.RentalStatus')
  status!: RentalStatus;
}


@GraphqlResolver()
class RentalResolver {
  @GraphqlQuery()
  @Input(RentalQueryDto)
  @Output('velo.rental.RentalStatus[]')
  statuses(input: RentalQueryDto): RentalStatus[] {
    out('the resolver gets', input.status);
    return ['in-progress', 'returned'];
  }
}

const result = await graphqlEngine.create({ resolvers: [RentalResolver] }).execute({ query: '{ statuses(status: IN_PROGRESS) }' });
out('the client gets', result.data);

out('from', graphqlEnum.from('in-progress', '2fa', 'TR', 'SET NULL', 'always_on'));
out('to', graphqlEnum.to(RentalStatusItems, 'IN_PROGRESS', 'RETURNED'));

try {
  graphqlEnum.to(RentalStatusItems, 'LOST');
} catch (e) {
  out('error', (e as Error).message);
}`,
      },
    ],
    nest: '`registerEnumType(RentalStatus, { name })` per enum; its keys are the GraphQL names, so a kebab-case value needs a TypeScript enum with uppercase keys written by hand, and the front end sees the keys.',
  },
  {
    id: 'field-rules',
    level: 'scale',
    principles: ['least-privilege', 'privacy-by-design'],
    label: 'Fields a caller may not see',
    summary:
      'With a security provider attached (`fieldGuard.use(fieldAccess)`, the `security` area of `@leyyo/security`), the field rules of a DTO (`@CanView`, `@DenyView`) work as on HTTP: a field the caller may not see is `null`, with no error, so a caller cannot tell a hidden field from an empty one, and it is nullable in the schema. A `@GraphqlField` named like such a field never runs for that caller (a batch field leaves that caller out of its batch), so a resolver cannot give what the output pipeline hides. Views work the same way: a field sent only in some views (`@Expose`) is nullable, the view comes from `@Output(DTO, { view })` or a middleware’s `VIEW`, and there is one type per DTO, never one per view. The events of a subscription follow the same rules as the answer of a query, for the caller who subscribed: each event goes through the output pipeline before a field resolver reads it, so a property the `@Output` DTO does not declare is dropped there too. The rest of the output pipeline holds as on HTTP: a field that never leaves for any caller, `@Secret` (read from input only) or `@Exclude`, is in no output type, so an operation that selects it is refused when it is validated (`Cannot query field ...`), before any resolver runs, and a client learns it at its first try instead of reading `null` for ever; a `@Pii` field is sent as it is, the caller’s own record, and masked only in logs. Why not `null` as for a hidden field: a hidden field has a value for some callers, a secret has one for none, and a non-null one in the type failed the whole operation. Breaking in `@leyyo/graphql` 2.0.38 for a client that selected an `@Secret` field (it only ever read `null`): take the field out of the operation.',
    examples: [
      {
        id: 'graphql-field-rules',
        title: 'The wage of a mechanic',
        intro:
          'The workshop screen lists mechanics, and their hourly wage must only reach fleet managers. The same field rule as on an HTTP answer decides it: a field a caller may not see is `null` and its field resolver never runs, so a resolver can’t give away what the output pipeline hides. Such a field is nullable in the schema for that reason. The roles come in through `prepare`, where a security middleware would put them.',
        kind: 'run',
        logs: false,
        code: `// src/workshop/mechanic.resolver.ts
import { defineNamespace, Field, fieldGuard, Fqn, Output, ROLES, NoInput, type HandlerContext } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlField, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { CanView, fieldAccess } from '@leyyo/security';
import { printSchema } from 'graphql';

const FQN = defineNamespace('velo.workshop');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide
fieldGuard.use(fieldAccess);

@Fqn(FQN)
class MechanicDto {
  @Field('string')
  name!: string;

  @CanView({ role: ['fleet-manager'] })
  @Field('number | undefined')
  hourlyWageEur?: number;
}


@GraphqlResolver(MechanicDto)
class MechanicResolver {
  @GraphqlQuery()
  @Output('velo.workshop.MechanicDto[]')
  mechanics(): MechanicDto[] {
    return [{ name: 'Selin' }, { name: 'Murat' }];
  }

  @GraphqlField()
  @Output('number')
  @NoInput()
  hourlyWageEur(_input: undefined, ctx: HandlerContext): number {
    const mechanic = graphqlEngine.parentOf(ctx) as MechanicDto;
    out('resolved for', mechanic.name);
    return mechanic.name === 'Selin' ? 31 : 27;
  }
}

const runtime = graphqlEngine.create({ resolvers: [MechanicResolver] });
const query = '{ mechanics { name hourlyWageEur } }';
const asRoles = (roles: string[]) => (ctx: HandlerContext) => ctx.set(ROLES, roles);
const forMechanic = await runtime.execute({ query }, asRoles(['mechanic']));
out('a mechanic', forMechanic.data);

const forManager = await runtime.execute({ query }, asRoles(['fleet-manager']));
out('a fleet manager', forManager.data);
out('the type', printSchema(runtime.schema).split('\\n\\n').find((t) => t.startsWith('type Mechanic '))?.split('\\n'));`,
      },
      {
        id: 'graphql-field-never-leaves',
        title: 'A supplier’s API key that a screen asked for',
        intro:
          'The supplier portal’s account screen was built from the account DTO, and a front-end developer selected `apiKey` along with the rest. The key is `@Secret`: suppliers send it, Velo never sends it back, so the `SupplierAccount` type has no such field and the operation is refused before the resolver runs. The contact e-mail is `@Pii`: it is the supplier’s own record and arrives as it is.',
        kind: 'run',
        logs: false,
        code: `// src/suppliers/supplier-account.resolver.ts
import { defineNamespace, Field, Fqn, Output, Pii, Secret } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import type { GraphQLObjectType } from 'graphql';

const FQN = defineNamespace('velo.suppliers');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(FQN)
class SupplierAccountDto {
  @Field('leyyo.core.PlainText')
  name!: string;

  @Field('leyyo.core.Email')
  @Pii()
  email!: string;

  @Field('leyyo.core.PlainText')
  @Secret()
  apiKey!: string;
}

@GraphqlResolver()
class SupplierAccountResolver {
  @GraphqlQuery()
  @Output(SupplierAccountDto)
  account(): SupplierAccountDto {
    // the whole record, as the store gives it
    return { name: 'Kestrel Parts', email: 'orders@kestrel-parts.example', apiKey: 'kp_test_7f3a91c2e4' };
  }
}

const runtime = graphqlEngine.create({ resolvers: [SupplierAccountResolver] });

const withKey = await runtime.execute({ query: '{ account { name email apiKey } }' });
out('with the key', withKey.errors?.map((e) => e.message));

const withoutKey = await runtime.execute({ query: '{ account { name email } }' });
out('without it', withoutKey.data);
out('the fields of the type', Object.keys((runtime.schema.getType('SupplierAccount') as GraphQLObjectType).getFields()));`,
      },
    ],
    nest: 'A field middleware or a guard per field that you write, usually throwing an error, so the client learns the field exists and is hidden; the schema still says non-null.',
  },
  {
    id: 'subscriptions',
    level: 'scale',
    principles: ['timeouts'],
    label: 'Subscriptions and the operation’s signal',
    summary:
      'A `@GraphqlSubscription` returns an async iterable (an `async *` method): each item, through `@Output` (the type of one item), is an event, until the iterable ends or the client stops; one that answers once is `leyyo.graphql.subscription-not-iterable`. `runtime.subscribe(request)` starts it (the app’s middleware once, when it starts) and gives its payloads; `execute` refuses a subscription, which runs over WebSocket, never over HTTP. Every resolver and every subscription reads the operation’s abort signal with `ctx.get(GRAPHQL_SIGNAL)`: it is aborted when the operation ends (a query or mutation that answered, a subscription that is completed or whose connection closed, also at drain). A source that waits for events stops on it. When the client stops, `return()` ends a pending wait for the next event at once and waits at most one second for the source’s own `return()`, so a source that ignores the signal never keeps the transport waiting. An error the source throws after its first event becomes one last payload, made like any operation’s error (a 5xx only as `Internal error`), then the subscription completes.',
    examples: [
      {
        id: 'graphql-subscriptions',
        title: 'Free docks of a station, as they change',
        intro:
          'The station screen showed free docks from the last page load, and riders walked to stations that had filled up. A subscription is a method that returns an async iterable: each value is one event, through the same output pipeline as a query. Here it runs in memory through `runtime.subscribe`, as the WebSocket transport calls it. The second client stops after the first event; the source, waiting for the next change, stops on the signal.',
        kind: 'run',
        logs: false,
        code: `// src/stations/dock.resolver.ts
import { defineNamespace, Field, Fqn, Input, Output, type HandlerContext } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GRAPHQL_SIGNAL, GraphqlQuery, GraphqlResolver, GraphqlSubscription, graphqlEngine, type GraphqlPayload } from '@leyyo/graphql';

const FQN = defineNamespace('velo.stations');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(FQN)
class StationIdDto {
  @Field('string')
  stationId!: string;
}
@Fqn(FQN)
class DockChangeDto {
  @Field('string')
  stationId!: string;

  @Field('leyyo.core.Integer')
  freeDocks!: number;
}


@GraphqlResolver()
class DockResolver {
  @GraphqlQuery()
  @Output('string')
  ping(): string {
    return 'pong';
  }

  @GraphqlSubscription()
  @Input(StationIdDto)
  @Output(DockChangeDto)
  async *dockChanged(input: StationIdDto, ctx: HandlerContext): AsyncIterable<DockChangeDto> {
    const signal = ctx.get(GRAPHQL_SIGNAL);
    try {
      for (const freeDocks of [3, 2, 1]) {
        yield { stationId: input.stationId, freeDocks };
      }
      // waits for a change that never comes, until the operation ends
      await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    } finally {
      out('source ended', \`\${input.stationId}, signal aborted: \${signal.aborted}\`);
    }
  }
}

const runtime = graphqlEngine.create({ resolvers: [DockResolver] });
const query = 'subscription { dockChanged(stationId: "s-moda") { freeDocks } }';

const events = (await runtime.subscribe({ query })) as AsyncIterable<GraphqlPayload>;
let count = 0;
for await (const event of events) {
  out('event', 'data' in event ? event.data : event);
  if (++count === 3) break; // the client completes
}

const once = (await runtime.subscribe({ query: query.replace('s-moda', 's-pier') })) as AsyncIterable<GraphqlPayload>;
for await (const event of once) {
  out('first event', 'data' in event ? event.data : event);
  break;
}

const executed = await runtime.execute({ query });
out('execute', executed.errors?.map((e) => e.message));`,
      },
    ],
    nest: '`@Subscription()` returning `pubSub.asyncIterableIterator(...)` of graphql-subscriptions; ending a source when the client leaves is the iterator’s own business, and nothing passes a signal to it.',
  },
  {
    id: 'websocket',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'Subscriptions over WebSocket',
    summary:
      '`graphqlWs.mount(runtime, options?)` of `@leyyo/graphql-ws` takes the WebSocket upgrades of `/graphql` (below the context path) on the port of the HTTP server, with the graphql-transport-ws protocol (npm `graphql-ws`, which Apollo, urql and Relay speak), before it listens; it gives a `GraphqlWsEndpoint` (`path`, `close()`). Or add `GraphqlWsHost` next to `GraphqlHttpHost`: it builds the runtime from the resolvers of its application’s container, as `GraphqlHttpHost` does, mounts it when the schema has a subscription and closes the connections when the application drains. Every operation runs through `runtime.subscribe`; queries and mutations run over it too, and one with `@defer` or `@stream` sends its parts as `next` messages. The caller’s request of an operation (`CALL_REQUEST`) is the upgrade request; the client’s `connection_init` payload adds only the headers of `credentialHeaders` (`authorization` by default) that the upgrade request lacks, as text, since a browser cannot set headers on a WebSocket; a header a gateway set is never replaced. The correlation id and the trace context come from the same headers, the baggage only from a trusted caller. A browser of another origin gets 403 unless `allowedOrigins` names it. A failing socket or message is logged by the leyyo logger, and a close reason is only `Internal server error`. A payload names its language in `extensions.language`. The options are in the table below.',
    examples: [
      {
        id: 'graphql-websocket',
        title: 'A dashboard follows a station',
        intro:
          'The operations dashboard follows a station over WebSocket with graphql-transport-ws, the protocol Apollo Client and urql speak. It shares the port of the HTTP server; the token goes in `connection_init`. Here the Node.js server listens on a free port of 127.0.0.1 and the `WebSocket` of Node.js speaks the protocol by hand, as a client library would.',
        kind: 'run',
        logs: false,
        code: `// src/stations/dock.resolver.ts
import { CALL_REQUEST, defineNamespace, Field, Fqn, Input, Output, type HandlerContext } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlQuery, GraphqlResolver, GraphqlSubscription, graphqlEngine } from '@leyyo/graphql';
import { graphqlWs } from '@leyyo/graphql-ws';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';

const FQN = defineNamespace('velo.stations');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(FQN)
class StationIdDto {
  @Field('string')
  stationId!: string;
}
@Fqn(FQN)
class DockChangeDto {
  @Field('leyyo.core.Integer')
  freeDocks!: number;

  @Field('string')
  seenBy!: string;
}

@GraphqlResolver()
class DockResolver {
  @GraphqlQuery()
  @Output('string')
  ping(): string {
    return 'pong';
  }

  @GraphqlSubscription()
  @Input(StationIdDto)
  @Output(DockChangeDto)
  async *dockChanged(_input: StationIdDto, ctx: HandlerContext): AsyncIterable<DockChangeDto> {
    const seenBy = ctx.find(CALL_REQUEST)?.headers['authorization'] ?? 'nobody';
    for (const freeDocks of [3, 2]) yield { freeDocks, seenBy: String(seenBy) };
  }
}

// src/main.ts
const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'stations-api' }).attach();
httpServer.mount({ controllers: [] }); // hide
const endpoint = graphqlWs.mount(graphqlEngine.create({ resolvers: [DockResolver] }));
const { port } = await http.listen(); // hide
out('the endpoint', endpoint.path);

const messages: unknown[] = [];
await new Promise<void>((resolve, reject) => {
  const socket = new WebSocket(\`ws://127.0.0.1:\${port}\${endpoint.path}\`, 'graphql-transport-ws');
  socket.onerror = () => reject(new TypeError('the socket failed'));
  socket.onopen = () => socket.send(JSON.stringify({ type: 'connection_init', payload: { authorization: 'Bearer t-ada' } }));
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as { type: string };
    messages.push(message);
    if (message.type === 'connection_ack') {
      socket.send(JSON.stringify({ id: '1', type: 'subscribe', payload: { query: 'subscription { dockChanged(stationId: "s-moda") { freeDocks seenBy } }' } }));
    }
    if (message.type === 'complete') {
      socket.close(1000);
      resolve();
    }
  };
});
out('the messages', messages);

await endpoint.close();
await httpServer.close();`,
      },
    ],
    nest: "`subscriptions: { 'graphql-ws': true }` of the Apollo driver; the token is read in `onConnect` by hand and put into the context yourself, and origins, limits and buffers are left to the `ws` server’s defaults.",
  },
  {
    id: 'defer',
    level: 'scale',
    label: '@defer and @stream',
    summary:
      'The schema has `@defer` and `@stream`: a client asks for a part of the answer to come later (`... @defer { invoices { total } }`) or for a list item by item. `runtime.subscribe` gives the first result, which names the parts to come (`{ data, pending: [{ id: "0", path: [] }], hasNext: true }`), then each later part filling them in (`{ incremental: [{ id: "0", data }], completed: [{ id: "0" }], hasNext }`, a `GraphqlPayload`). `execute`, for a transport that answers once, stops the later parts and answers an error. Over HTTP a client that accepts `multipart/mixed` gets the parts as `multipart/mixed; boundary="-"; deferSpec=20220824`, as Apollo Client and urql read them, written as the client takes them through the stream path of `@leyyo/server`: a client that stops reading is cut after `streamWriteStallMs` (60 s, `SERVER_STREAM_WRITE_STALL_MS`). Another client gets an error for such an operation; over WebSocket the parts are `next` messages. The gateway’s bulk takes only answers that come whole.',
    examples: [
      {
        id: 'graphql-defer',
        title: 'A station now, its repair history later',
        intro:
          'The station page waited for the repair history, the slowest part, before it showed anything. With `@defer` the station’s name comes first and the history follows as a second part, on the same request. The deferred field takes a while; the HTTP answer is the same in parts (`multipart/mixed`).',
        kind: 'run',
        logs: false,
        code: `// src/stations/station.resolver.ts
import { defineNamespace, Field, Fqn, Output, NoInput, type HandlerContext } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlField, GraphqlQuery, GraphqlResolver, graphqlEngine, type GraphqlPayload } from '@leyyo/graphql';
import { graphqlHttp } from '@leyyo/graphql-http';
import { MemoryHttpProvider } from '@leyyo/server';

const FQN = defineNamespace('velo.stations');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(FQN)
class StationDto {
  @Field('string')
  name!: string;
}

@GraphqlResolver(StationDto)
class StationResolver {
  @GraphqlQuery()
  @Output('velo.stations.StationDto')
  station(): StationDto {
    return { name: 'Moda Park' };
  }

  @GraphqlField()
  @Output('string[]')
  @NoInput()
  async repairs(_input: undefined, _ctx: HandlerContext): Promise<string[]> {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return ['dock 4: lock replaced', 'dock 7: sensor cleaned'];
  }
}

const runtime = graphqlEngine.create({ resolvers: [StationResolver] });
const query = '{ station { name ... @defer { repairs } } }';
const parts = (await runtime.subscribe({ query })) as AsyncIterable<GraphqlPayload>;
const payloads: unknown[] = [];
for await (const part of parts) payloads.push(part);
out('subscribe gives the parts', payloads);
out('execute answers once', (await runtime.execute({ query })).errors?.map((e) => e.message));

// src/main.ts
const app = MemoryHttpProvider.create().http({ contextPath: 'stations-api' }).attach();
graphqlHttp.mount(runtime);
const reply = await app.inject({
  method: 'POST',
  path: '/stations-api/graphql',
  headers: { accept: 'multipart/mixed; deferSpec=20220824, application/json' },
  body: { query },
});
out('over HTTP', { contentType: reply.contentType, body: String(reply.body).split('\\r\\n').filter((l) => l !== '') });`,
      },
    ],
    nest: 'Apollo Server 4 supports `@defer` only behind an experimental graphql-js build; through `@nestjs/graphql` it is not supported.',
  },
  {
    id: 'federation',
    level: 'extend',
    principles: ['bounded-context'],
    label: 'A subgraph of Apollo Federation 2',
    summary:
      'By default each service serves its own schema at `/{basic-name}/graphql` behind the gateway, which only routes, and a client that needs several services sends their requests through the gateway’s bulk (`POST /bulk`). Federation is opt-in: `@leyyo/graphql-federation` makes the service a subgraph of a supergraph that an existing router runs (Apollo Router, WunderGraph Cosmo, Hive Gateway); Leyyo builds no router. `graphqlFederation.enable()`, before the application starts, adds a schema extension to the engine, so every runtime made afterwards (also the one `GraphqlHttpHost` makes) answers `_service { sdl }` (the same SDL as `graphqlFederation.sdl(resolvers)`) and, with entities, `_entities(representations:)`; it returns the function that turns it off, and a second call adds nothing. An entity is the type of a `@GraphqlResolver(Type)` with a `@GraphqlReference(keys?)` method: one `@key(fields:)` per key, `id` by default; each representation runs it with its key fields as the input, through the input pipeline, the resolver’s middleware and the output pipeline. A plain answer keeps the representation’s other fields (the `@external` ones a `@requires` asked for), so a field resolver reads them from its parent. A failing representation is `null` with its error; the others stay. A reference resolver is not a field of the schema: `_entities` answers the entity of its `@GraphqlResolver(Type)`, and its `@Output` only whitelists what it returns, so an output that is a key class of its own (`BikeKeyDto` below) has no type in the SDL, as intended; the router reads the answer as a `Bike`, its other fields coming from the representation or from the field resolvers. The router is a caller like any other: `_service` and `_entities` never skip the app’s security middleware, and the user’s token it forwards reaches the call context through the same middleware. The decorators are in the table below; a key naming a field the type lacks is `leyyo.graphql.federation.unknown-key-field`, a reference in a resolver without a type `reference-without-type`, a second reference of one type `reference-repeated`, an empty field set `empty-field-set`.',
    examples: [
      {
        id: 'graphql-federation',
        title: 'The rental fleet prices the catalog’s bikes',
        intro:
          'The catalog team owns bikes and their weight; the rentals team prices them by weight. With federation each team serves its own subgraph and the router joins them into one graph for the app: this subgraph adds `dayRate`, which `@requires` the weight from the catalog. The router would send the representation; here the example sends it.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/bike.resolver.ts
import { defineNamespace, Field, Fqn, Input, Output, NoInput, type HandlerContext } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlField, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { GraphqlExternal, GraphqlReference, GraphqlRequires, GraphqlTag, graphqlFederation } from '@leyyo/graphql-federation';

const FQN = defineNamespace('velo.rental');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(FQN)
class BikeKeyDto {
  @Field('string')
  id!: string;
}

@Fqn(FQN)
class BikeDto {
  @Field('string')
  id!: string;

  @GraphqlExternal()
  @Field('leyyo.core.Integer')
  weightGrams!: number;
}

@GraphqlResolver(BikeDto)
class BikeResolver {
  @GraphqlReference()
  @Input(BikeKeyDto)
  @Output('velo.rental.BikeKeyDto')
  bike(input: BikeKeyDto): BikeKeyDto {
    return input;
  }

  @GraphqlField()
  @GraphqlRequires('weightGrams')
  @Output('number')
  @NoInput()
  dayRate(_input: undefined, ctx: HandlerContext): number {
    return 10 + (graphqlEngine.parentOf(ctx) as BikeDto).weightGrams / 1000;
  }

  @GraphqlQuery()
  @GraphqlTag('partner')
  @Output('leyyo.core.Integer')
  fleetSize(): number {
    return 240;
  }
}

out('the subgraph SDL', graphqlFederation.sdl([BikeResolver]).split('\\n').filter((l) => l !== ''));

const off = graphqlFederation.enable();
const runtime = graphqlEngine.create({ resolvers: [BikeResolver] });
const entities = await runtime.execute({
  query: 'query ($r: [_Any!]!) { _entities(representations: $r) { ... on Bike { id dayRate } } }',
  variables: { r: [{ __typename: 'Bike', id: 'b-17', weightGrams: 17_500 }, { __typename: 'Bike', id: 'b-42', weightGrams: 14_200 }] },
});
out('_entities', entities.data);
off();

const plain = await graphqlEngine.create({ resolvers: [BikeResolver] }).execute({ query: '{ _service { sdl } }' });
out('without federation', plain.errors?.map((e) => e.message));`,
      },
      {
        id: 'graphql-composition',
        title: 'Checking the composition before a deploy',
        result:
          'The supergraph has `dayRate: Float @join__field(graph: RENTAL, requires: "weightGrams")`; a copy of a catalog field in another subgraph without `@shareable` fails the build with `INVALID_FIELD_SHARING`.',
        intro:
          'A deploy of the rentals subgraph once broke the router, because a field clashed with the catalog’s. Now CI composes the subgraphs before a deploy and fails the build on an error. The private workspace `federation-compose` of leyyo/graphql-mono composes three Velo subgraphs this way. `@apollo/composition` runs on graphql 16 while `@leyyo/graphql` runs on graphql 17, so it lives in a workspace of its own and the subgraphs go over as SDL text; not run here.',
        kind: 'code',
        code: `// scripts/check-composition.ts: run by CI before a subgraph is deployed
import { composeServices } from '@apollo/composition';
import { parse } from 'graphql'; // graphql 16, of this workspace only
import { graphqlFederation } from '@leyyo/graphql-federation';

const subgraph = (name: string, resolver: AnyClass) => ({
  name,
  url: \`https://\${name}.velo.test/graphql\`,
  typeDefs: parse(graphqlFederation.sdl([resolver])),
});

const result = composeServices([
  subgraph('catalog', CatalogResolver),
  subgraph('rental', RentalResolver),
  subgraph('people', PeopleResolver),
]);
if (result.errors !== undefined) {
  // e.g. INVALID_FIELD_SHARING: a field two subgraphs resolve without @shareable
  console.error(result.errors.map((e) => \`\${e.extensions['code']}: \${e.message}\`).join('\\n'));
  process.exitCode = 1;
}`,
      },
    ],
    nest: '`ApolloFederationDriver` with `@Directive(\'@key(fields: "id")\')` strings and `@ResolveReference()`; the directives are text the compiler never checks.',
  },
  {
    id: 'shapes',
    level: 'extend',
    label: 'Interfaces, unions, value types and given names',
    summary:
      "`@GraphqlInterface()` on a DTO class makes its output type an interface (`LookupDto` → `interface Lookup`), and every output type whose class extends it implements it (`type BrandLookup implements Lookup`), so a client selects the shared fields with one fragment; it is not inherited, the subclass implements it. A field typed with the interface finds the type of a value by its class, else by its `__typename`; as an input the class is an ordinary input type. A union of object types told apart by `variants` of `@leyyo/core` is a GraphQL union named after its members (`BikeOrPart`), or as `graphqlUnions.name('SearchResult', [BikeDto, PartDto])` names it (`graphqlUnions.nameOf(members)` reads it back; one set of members has one name, else `leyyo.graphql.union-name-conflict`); members told apart by `variants.define('__typename', undefined, { Bike: BikeDto, Part: PartDto })` are found by the `__typename` of a plain value. `@GraphqlName('BikeFilter')` gives a type its name as it is, as an input too, for a schema that must keep its names (code made from an SDL). `@GraphqlValueType()` marks data without an identity of its own (a lookup, a paging block), inherited by subclasses; `isGraphqlValueType(cls)` reads it, and the paging DTOs of `@leyyo/common-http` (`HttpPagination`, `HttpList` and every list bound to an item) are value types by their FQN. The base gives the marker no meaning; the federation package prints `@shareable` on each such object type, so two subgraphs may both answer `BrandLookup`. `isGraphqlInterface(cls)` tells whether the class itself carries `@GraphqlInterface` (`BrandLookupDto`, which implements it, does not; `BikeDto` is no value type).",
    examples: [
      {
        id: 'graphql-shapes',
        title: 'Lookups, a search result and a filter with its own name',
        intro:
          'The catalog’s search box finds bikes and parts at once, and its pickers show brands as id-and-name lookups. A lookup is the `Lookup` interface; the search answers one union of bikes and parts, told apart by `__typename`, which `variants` reads. A filter gets a name of its own with `@GraphqlName`.',
        kind: 'run',
        logs: false,
        code: `// src/catalog/catalog.resolver.ts
import { defineNamespace, Field, Fqn, Input, Output, variants } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlInterface, GraphqlName, GraphqlQuery, GraphqlResolver, GraphqlValueType, graphqlEngine, graphqlUnions, isGraphqlInterface, isGraphqlValueType } from '@leyyo/graphql';
import { printSchema } from 'graphql';

const FQN = defineNamespace('velo.catalog');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@GraphqlValueType()
@GraphqlInterface()
@Fqn(FQN)
class LookupDto {
  @Field('string')
  id!: string;

  @Field('string')
  name!: string;
}
@Fqn(FQN)
class BrandLookupDto extends LookupDto {
  @Field('string | undefined')
  country?: string;
}

@Fqn(FQN)
class BikeDto {
  @Field('string')
  model!: string;
}
@Fqn(FQN)
class PartDto {
  @Field('string')
  sku!: string;
}
variants.define('__typename', undefined, { Bike: BikeDto, Part: PartDto });
graphqlUnions.name('SearchResult', [BikeDto, PartDto]);

@GraphqlName('BikeFilter')
@Fqn(FQN)
class BikeFilterDto {
  @Field('string')
  text!: string;
}
@Fqn(FQN)
class SearchDto {
  @Field('velo.catalog.BikeFilterDto')
  filter!: BikeFilterDto;
}

@GraphqlResolver()
class CatalogResolver {
  @GraphqlQuery()
  @Output('velo.catalog.BrandLookupDto[]')
  brands(): BrandLookupDto[] {
    return [{ id: 'br-1', name: 'Velo', country: 'TR' }];
  }

  @GraphqlQuery()
  @Input(SearchDto)
  @Output('List<velo.catalog.BikeDto | velo.catalog.PartDto>')
  search(): unknown[] {
    return [{ __typename: 'Bike', model: 'Velo City' }, { __typename: 'Part', sku: 'chain-11' }];
  }
}

const runtime = graphqlEngine.create({ resolvers: [CatalogResolver] });
const sdl = printSchema(runtime.schema).split('\\n\\n');
out('the types', sdl.filter((t) => /^(interface Lookup|type BrandLookup|union|input BikeFilter)/.test(t)).map((t) => t.split('\\n')));
const result = await runtime.execute({
  query: '{ brands { ... on Lookup { id name } country } search(filter: { text: "velo" }) { __typename ... on Bike { model } ... on Part { sku } } }',
});
out('the answer', result.data);
out('LookupDto is an interface', isGraphqlInterface(LookupDto));
out('BrandLookupDto is a value type', isGraphqlValueType(BrandLookupDto));
out('the union of Part and Bike', graphqlUnions.nameOf([PartDto, BikeDto]));`,
      },
    ],
    nest: '`@InterfaceType()` with `implements: () => [Lookup]` and `createUnionType({ resolveType })` written by hand; `@shareable` is a `@Directive` string.',
  },
  {
    id: 'sdl',
    level: 'extend',
    principles: ['fail-fast'],
    label: 'An SDL, kept by the code made from it',
    summary:
      'The SDL as a file, without starting the service (for a schema registry, `rover subgraph publish --schema`): `leyyo-build schema` of `@leyyo/build`, after `leyyo-build manifest` in the package’s `build`, imports the built entry and writes `dist/schema.graphql` from the resolvers it registers, the subgraph SDL when the package has `@leyyo/graphql-federation` (`graphqlFederation.sdl(resolvers?)`). The other way, code made from an SDL (`leyyo generate graphql --from`) must keep what the SDL promises: `graphqlSdl.breakingChanges(sdl, schema)` answers the changes of `findSchemaChanges` (graphql-js) that break a client of the SDL, leaving out what the builder does on purpose (a resolver field nullable at its top) and the definitions of Apollo Federation; a test asserts it is empty. `graphqlSdl.schemaOf(sdl)` reads an SDL without checking it (an `extend type Query` of a subgraph defines `Query`). `graphqlScalars.typeOf(name)` reads a scalar back into a type expression (`Long` → `bigint`, `Int` → `leyyo.core.Integer`, `Email` → `leyyo.core.Email`); a scalar no loaded format names is `undefined`, written as `unknown` with a `TODO`, never `string`.',
    examples: [
      {
        id: 'graphql-sdl',
        title: 'The stock service against its published SDL',
        intro:
          'The stock team dropped a field that the shop’s app still asked for, and found out from the app’s crash reports. Now CI compares the schema of the code with the SDL the team published: the first SDL is what the code keeps; the second promises a field the code dropped, and it is listed as a breaking change.',
        kind: 'run',
        logs: false,
        code: `// src/stock/stock.resolver.ts
import { defineNamespace, Field, Fqn, Output } from '@leyyo/core';
import { GraphqlQuery, GraphqlResolver, graphqlScalars, graphqlSdl, schemaBuilder } from '@leyyo/graphql';

const FQN = defineNamespace('velo.stock');

@Fqn(FQN)
class StockDto {
  @Field('string')
  sku!: string;

  @Field('leyyo.core.Port')
  count!: number;
}

@GraphqlResolver()
class StockResolver {
  @GraphqlQuery()
  @Output(StockDto)
  stock(): undefined {
    return undefined;
  }
}

const schema = schemaBuilder.build([StockResolver]);
const kept = [
  'extend schema @link(url: "https://specs.apollo.dev/federation/v2.5", import: ["@key"])',
  'scalar _FieldSet',
  'directive @key(fields: _FieldSet!) repeatable on OBJECT',
  'type Stock @key(fields: "sku") { sku: String! count: Int! }',
  'extend type Query { stock: Stock! }',
].join('\\n');
out('kept', graphqlSdl.breakingChanges(kept, schema).map((c) => c.description));
out('read without checks', Object.keys(graphqlSdl.schemaOf(kept).getQueryType()?.getFields() ?? {}));

const dropped = 'type Stock { sku: String! count: Int! branch: String }\\ntype Query { stock: Stock }';
out('dropped', graphqlSdl.breakingChanges(dropped, schema).map((c) => ({ type: c.type, description: c.description })));

out('ID', graphqlScalars.typeOf('ID'));
out('DateTime', graphqlScalars.typeOf('DateTime'));
out('Email', graphqlScalars.typeOf('Email'));
out('Money', graphqlScalars.typeOf('Money'));`,
      },
    ],
    nest: 'Schema first with `typePaths` and generated typings, or code first with `autoSchemaFile`; nothing compares the code with a published SDL, which is left to a registry check.',
  },
  {
    id: 'extending',
    level: 'extend',
    principles: ['solid-o', 'inversion-of-control'],
    label: 'Extending the engine and a transport of your own',
    summary:
      '`graphqlEngine.extend(extension)` adds a `GraphqlSchemaExtension` (`name`, `extend(schema, tools)`) that changes the schema of every runtime created afterwards, in the order they were added; it returns the function that removes it. This is how the federation package adds `_service` and `_entities`. `tools` (`GraphqlExtensionTools`) gives the resolver classes the schema was built from, `resolverOf(host, member)`, the resolve function of a method with an endpoint of the `graphql` context compiled like a resolver’s (its own middleware, the pipelines, a fork of the operation’s context), and `mark(resolve, isPublic)`, which says whether a resolve function made around others is public for the app’s security middleware. The built schema keeps where each type and field comes from under `extensions.leyyo`: `originOf(element)` gives a `GraphqlOrigin` (`class`, `isGeneric`, `field`, `host`, `member`). `resolversOf(cls)` lists the `GraphqlEndpoint`s of a resolver class in written order (`leyyo.graphql.not-resolver` for a class without `@GraphqlResolver`), `resolverTypeOf(cls)` its type, `resolverClasses()` every resolver of the process; `schemaBuilder.build(resolvers, { resolve? })` makes a schema without resolve functions for documents and tests. A transport of your own runs operations with `runtime.execute` or `runtime.subscribe`, passes its request as `locals`, makes refusals with `graphqlErrors.from(e)` and names the language with `graphqlLanguage.of(payload, graphqlLanguage.read())`, read in the operation’s context.',
    examples: [
      {
        id: 'graphql-extending',
        title: 'A version field every runtime answers',
        intro:
          'The platform team wanted every service’s graph to answer `_version`, without touching each service’s resolvers. An extension changes the schema of every runtime built after it; `_version` is resolved by a method of its own class through `tools.resolverOf`, so the method’s middleware and output cast apply. The origin of each type and field leads back to the class and member it came from, for tools.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.resolver.ts
import { defineNamespace, Field, Fqn, Output } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { GraphqlQuery, GraphqlResolver, graphqlEngine, originOf, resolverClasses, resolversOf, resolverTypeOf, type GraphqlSchemaExtension } from '@leyyo/graphql';
import { GraphQLObjectType, GraphQLSchema, GraphQLString } from 'graphql';

const FQN = defineNamespace('velo.fleet');

config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] }); // hide

@Fqn(FQN)
class BikeDto {
  @Field('string')
  id!: string;
}

@GraphqlResolver(BikeDto)
class BikeResolver {
  @GraphqlQuery()
  @Output('velo.fleet.BikeDto[]')
  bikes(): BikeDto[] {
    return [{ id: 'b-17' }];
  }
}

@GraphqlResolver()
class VersionResolver {
  @GraphqlQuery()
  @Output('string')
  version(): string {
    return '4.2.0';
  }
}

// src/platform/version.extension.ts
const versionExtension: GraphqlSchemaExtension = {
  name: 'velo.version',
  extend(schema, tools) {
    const config = schema.toConfig();
    const query = schema.getQueryType() as GraphQLObjectType;
    const resolve = tools.resolverOf(VersionResolver, 'version');
    tools.mark(resolve, true);
    const extended = new GraphQLObjectType({
      ...query.toConfig(),
      fields: { ...query.toConfig().fields, _version: { type: GraphQLString, resolve } },
    });
    return new GraphQLSchema({ ...config, query: extended, types: config.types.map((t) => (t === query ? extended : t)) });
  },
};

const remove = graphqlEngine.extend(versionExtension);
const runtime = graphqlEngine.create({ resolvers: [BikeResolver] });
out('with the extension', (await runtime.execute({ query: '{ _version bikes { id } }' })).data);
remove();

const bikeType = runtime.schema.getType('Bike') as GraphQLObjectType;
const bikesField = runtime.schema.getQueryType()?.getFields()['bikes'];
out('Bike comes from', originOf(bikeType)?.class.name);
out('Bike.id comes from', originOf(bikeType.getFields()['id'] ?? { extensions: {} })?.field);
out('Query.bikes comes from', bikesField === undefined ? undefined : originOf(bikesField)?.member);
out('endpoints', resolversOf(BikeResolver).map((e) => ({ kind: e.kind, name: e.name, member: e.member, isBatch: e.isBatch })));
out('type of the resolver', resolverTypeOf(BikeResolver)?.name);
out('resolvers of the process', resolverClasses().map((r) => r.name));`,
      },
    ],
    nest: '`transformSchema` of the GraphQL module and plugins of the driver (Apollo plugins, Mercurius hooks), each with its own context and lifecycle.',
  },
];

/** The options of `graphqlWs.mount`, with their defaults. */
export const GRAPHQL_WS_OPTIONS: readonly { name: string; value: string; what: string }[] = [
  { name: 'path', value: "'/graphql'", what: 'below the context path, next to the HTTP endpoint' },
  {
    name: 'allowedOrigins',
    value: 'the own origin',
    what: 'the `Origin` values a browser may connect from; another gets 403; a client without `Origin` connects',
  },
  {
    name: 'credentialHeaders',
    value: "['authorization']",
    what: 'the headers `connection_init` may add, as text, never over a header of the upgrade request',
  },
  {
    name: 'maxOperations',
    value: '100',
    what: 'operations of one connection at once; one more is answered with an error',
  },
  {
    name: 'connectionInitWaitTimeoutMs',
    value: '3 000',
    what: 'how long a client has to send `connection_init`',
  },
  { name: 'maxPayloadBytes', value: '1 MB', what: 'the largest message' },
  {
    name: 'closeTimeoutMs',
    value: '5 000',
    what: 'how long `close()` at drain waits for a client to answer the close; `0` waits as ws does (30 s)',
  },
  {
    name: 'maxBufferedBytes',
    value: '4 MB',
    what: 'bytes waiting to go out per connection; beyond it the connection closes with 1013, `0` for no limit',
  },
];

/** The decorators of `@leyyo/graphql-federation`. */
export const GRAPHQL_FEDERATION_DECORATORS: readonly {
  name: string;
  on: string;
  directive: string;
}[] = [
  {
    name: '@GraphqlReference(keys?)',
    on: 'a method of `@GraphqlResolver(T)`',
    directive: '`@key(fields:)` on `T`, one per key, `id` by default',
  },
  {
    name: '@GraphqlKey(fields, { resolvable? })',
    on: 'a DTO class',
    directive: '`@key`; `resolvable: false` for a stub of another subgraph’s entity',
  },
  {
    name: '@GraphqlShareable()',
    on: 'a DTO class, field or resolver',
    directive: '`@shareable`',
  },
  { name: '@GraphqlExternal()', on: 'a DTO field', directive: '`@external`' },
  {
    name: '@GraphqlRequires(fields)',
    on: 'a field resolver or a DTO field',
    directive: '`@requires(fields:)`; the fields arrive in the parent',
  },
  {
    name: '@GraphqlProvides(fields)',
    on: 'a resolver or a DTO field',
    directive: '`@provides(fields:)`',
  },
  {
    name: '@GraphqlInaccessible()',
    on: 'a DTO class, field or resolver',
    directive: '`@inaccessible`',
  },
  {
    name: '@GraphqlTag(name)',
    on: 'a DTO class, field or resolver',
    directive: '`@tag(name:)`, repeatable',
  },
];

/** The scalars of the schema, by the format of a field. */
export const GRAPHQL_SCALARS: readonly { type: string; scalar: string }[] = [
  { type: '`string`, a format of primitive `string`', scalar: '`String`' },
  { type: '`boolean`', scalar: '`Boolean`' },
  { type: '`date`', scalar: '`DateTime`, ISO 8601 in UTC' },
  { type: '`bigint`', scalar: '`Long`, sent and read as a decimal text' },
  { type: '`number`', scalar: '`Float`' },
  { type: 'an integer whose limits fit 32 bits (`leyyo.core.Port`)', scalar: '`Int`' },
  {
    type: 'a safe integer (`leyyo.core.Integer`, `@Integer`) or limits within 2^53',
    scalar: '`Float`',
  },
  { type: 'an integer of larger limits, or of unknown ones no rule keeps safe', scalar: '`Long`' },
  { type: 'an id of text or integer (`PlainText | Integer`)', scalar: '`ID`' },
  {
    type: 'a format with a scalar of its own (`leyyo.core.Email`)',
    scalar: 'that scalar, with `@specifiedBy(url:)`',
  },
  { type: '`Map`, `Record`, `object`, `unknown`, a union of scalars', scalar: '`JSON`' },
];

/** The members of `graphqlEngine` and of a runtime. */
export const GRAPHQL_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'graphqlEngine.create(options?)',
    does: 'builds the schema and compiles every resolver once: `resolvers` (every one by default), `container`, `pipeline`',
  },
  {
    member: 'graphqlEngine.extend(extension)',
    does: 'changes the schema of every later runtime; returns the remover',
  },
  {
    member: 'graphqlEngine.parentOf(ctx)',
    does: 'the parent of a `@GraphqlField` call; `undefined` outside one',
  },
  {
    member: 'graphqlEngine.parentsOf(ctx)',
    does: 'the parents of a batch field call, in the order of the results',
  },
  { member: 'runtime.schema', does: 'the `GraphQLSchema` it serves' },
  {
    member: 'runtime.execute(request, prepare?, locals?)',
    does: 'runs one operation; never throws; refuses a subscription and answers in parts',
  },
  {
    member: 'runtime.subscribe(request, prepare?, locals?)',
    does: 'the payloads of a subscription or of `@defer` / `@stream`, else the single result',
  },
  {
    member: 'schemaBuilder.build(resolvers, { resolve? })',
    does: 'the schema of the resolvers, with no resolve functions unless given',
  },
  {
    member: 'graphqlHttp.mount(runtime, { path? })',
    does: 'the `POST` and `GET` routes; gives them',
  },
  {
    member: 'graphqlWs.mount(runtime, options?)',
    does: 'takes the upgrades; gives `{ path, close() }`',
  },
  {
    member: 'graphqlFederation.enable()',
    does: '`_service` and `_entities` on every later runtime; returns the switch-off',
  },
  {
    member: 'graphqlFederation.sdl(resolvers?)',
    does: 'the subgraph SDL with the federation directives, without a running application',
  },
];
