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
    level: 'beginner',
    principles: ['convention-over-configuration', 'single-source'],
    label: 'A resolver: queries, mutations and fields',
    summary:
      'A resolver is a class with `@GraphqlResolver(Type?)`; it is injectable, like a controller. `@GraphqlQuery(name?)` makes a method a root field of `Query`, `@GraphqlMutation(name?)` one of `Mutation`, `@GraphqlSubscription(name?)` one of `Subscription`; the field is named after the method unless a name is given, and a name GraphQL does not take is the `DeveloperError` `leyyo.graphql.invalid-name`. `@GraphqlField(name?)` resolves a field of the resolver’s type (`@GraphqlResolver(BikeDto)`) instead of reading it from the parent object, and reads that parent with `graphqlEngine.parentOf(ctx)`; a `@GraphqlField` in a resolver without a type is `leyyo.graphql.field-without-type`, two methods giving one field `leyyo.graphql.name-repeated`. Arguments and results are the `@Input` and `@Output` of the method, as on an HTTP route: the same input pipeline (cast, rules, refusal with every problem at its path), the same middleware and the same output cast. A method that takes no arguments but needs its context (a field resolver reading its parent) carries `@NoInput()` of `@leyyo/core` and names its first parameter `_input: undefined` (a method without parameters needs neither); without it, a method whose input has no type (`_input: unknown`, no `@Input`, no signature recorded by `leyyo gen`) is refused at `graphqlEngine.create` with the developer error `leyyo.core.handler.untyped-input`, as an unchecked input would be. `graphqlEngine.create({ resolvers?, container?, pipeline? })` builds the schema and compiles every resolver method once (every `@GraphqlResolver` of the process when `resolvers` is left out, from the global container when `container` is); `runtime.execute({ query, variables?, operationName? })` runs one operation and never throws: errors are in `errors`.',
    examples: [
      {
        id: 'graphql-resolvers',
        title: 'The bikes of the Velo fleet',
        intro:
          '`dayRate` is a field resolver: it is computed from its parent, the bike, and runs only when an operation asks for it. The config is loaded by the lifecycle in a service; the example loads it itself.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Input, NoInput, NotFoundError, Output, type HandlerContext } from '@leyyo/core';
import { GraphqlField, GraphqlMutation, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';

const FQN = defineNamespace('velo.fleet');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@Fqn(FQN)
class BikeDto {
  @Field('string') id!: string;
  @Field('string') model!: string;
  @Field('leyyo.core.Integer') weightGrams!: number;
}

@Fqn(FQN)
class BikeIdDto {
  @Field('string') id!: string;
}

@Fqn(FQN)
class RenameBikeDto {
  @Field('string') id!: string;
  @Field('string') model!: string;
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
out('the bikes', (await runtime.execute({ query: '{ bikes { id model dayRate } }' })).data);
out('one bike', (await runtime.execute({ query: '{ bike(id: "b-42") { model } }' })).data);
const renamed = await runtime.execute({
  query: 'mutation Rename($id: String!, $model: String!) { renameBike(id: $id, model: $model) { id model } }',
  variables: { id: 'b-17', model: 'Velo City Plus' },
});
out('a mutation with variables', renamed.data);
const wrong = await runtime.execute({ query: '{ bike { model } }' });
out('an argument missing', wrong.errors?.map((e) => e.message));`,
      },
    ],
    nest: '`@Resolver(() => Bike)` with `@Query`, `@Mutation` and `@ResolveField` of `@nestjs/graphql`, `GraphQLModule.forRoot` with a driver (Apollo or Mercurius), `@Args` per argument, and the class-validator `ValidationPipe` for the input.',
  },
  {
    id: 'schema',
    level: 'beginner',
    principles: ['single-source', 'convention-over-configuration'],
    label: 'The schema from the DTOs',
    summary:
      'The schema is code first: `schemaBuilder.build(resolvers)` makes it from the resolvers’ `@Input` and `@Output` DTOs, and the runtime serves the same one. A type is named after the last segment of its FQN without `Dto` (`velo.rental.RentalDto` → `Rental`), an input adds `Input`, a generic its arguments first (`HttpList<RentalDto>` → `RentalHttpList`), a literal or enum the last segment of its FQN. A name never fails the build: one taken by another type gets a number from a counter of the schema (`Rental001`). The fields of an `@Input` DTO are the arguments of the field; an input that is no DTO is one argument, `input`. Scalars come from the format of a field, not from a table (see the table below): an integer is `Int` only when its limits fit 32 bits (`leyyo.core.Port`), `Float` within 2^53 (`leyyo.core.Integer` without limits), `Long` beyond, sent as a decimal text; a format with a scalar of its own (`leyyo.core.Email`) gets it with `@specifiedBy(url:)`. A type without `undefined` is non-null; a field with a resolver is nullable at its top, so its error nulls only that field. An input field with a default (`limit = 20`) may be left out and shows its default. `Map`, `Record`, `object`, `unknown` and unions of scalars are `JSON`. `@Description` and `@Deprecated` of `@leyyo/doc` become the description and `@deprecated(reason)`, followed by a line of the field’s rules in words; the JSON Schema of each field is under `extensions.jsonSchema`. A schema without any `@GraphqlQuery` is `leyyo.graphql.no-query`: GraphQL needs one.',
    examples: [
      {
        id: 'graphql-schema',
        title: 'The rentals of a rider, as SDL',
        intro:
          'The SDL is printed with `printSchema` of graphql-js; nothing of it is written by hand.',
        kind: 'run',
        logs: false,
        code: `import { defineLiteral, defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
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
  @Field('string') id!: string;
  @Field('velo.rental.RentalStatus') status!: RentalStatus;
  @Field('date') startedAt!: Date;
  @Field('date | undefined') endedAt?: Date;
  @Field('number') priceEur!: number;
  @Field('leyyo.core.Integer') meters!: number;
  @Field('leyyo.core.Port') dockPort!: number;
  @Field('bigint') ledgerNo!: bigint;
  @Field('leyyo.core.Email') riderEmail!: string;
  @Field('boolean') isPaid!: boolean;
  @Deprecated('Use priceEur') @Field('number | undefined') price?: number;
}

@Fqn(FQN)
class RentalFilterDto {
  @Field('velo.rental.RentalStatus | undefined') status?: RentalStatus;
  @Field('leyyo.core.Integer') limit = 20;
}

@Fqn(FQN)
class ReturnRentalDto {
  @Field('string') id!: string;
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
out('the SDL, without the built-in @defer and @stream', sdl.slice(sdl.indexOf('type Query')).split('\\n').filter((l) => l !== ''));`,
      },
    ],
    nest: 'Code first with `@ObjectType`, `@InputType` and `@Field(() => Int)` on every field, besides the DTO’s own class-validator decorators; `Int` is chosen by hand, and a 64-bit integer needs a custom scalar of your own.',
  },
  {
    id: 'http',
    level: 'beginner',
    principles: ['secure-by-default'],
    label: 'Serving it over HTTP',
    summary:
      '`graphqlHttp.mount(runtime, { path? })` of `@leyyo/graphql-http` adds `POST` and `GET` routes at the context path and `/graphql` (`/rentals-api/graphql`) to the attached HTTP server, before it listens, on any provider of `@leyyo/server` (Fastify, Express, the Node.js server, the memory one of tests); without a server it is `leyyo.graphql.no-server`. Or let the lifecycle do it: `GraphqlHttpHost` next to `HttpServerHost` in the container mounts the runtime of every `@GraphqlResolver` at bootstrap (nothing without resolvers). `POST` takes every operation as `application/json` (a charset may follow); a form, `multipart/form-data` or `text/plain` body, which a browser sends to another site without a CORS preflight, is answered 415 and never runs, so a page of another site cannot run a mutation with the user’s cookies. `GET` takes queries only: a mutation is 405 with `Allow: POST`. Answers are `application/graphql-response+json`, 200 with `data`, else the status of the first error; a client that asks only for `application/json` gets 200 always. A request GraphQL cannot run (no query, variables that are not an object, an operation name that is not a text) is answered 400 in the envelope of the operations’ errors, with the error’s name in `extensions`. The correlation id of the request comes back in the answer; middleware reads the request through `HTTP_REQUEST`. The routes go through `httpServer.addRoute`, so `httpServer.dispatch` (the service’s own bulk) answers them like a controller’s route.',
    examples: [
      {
        id: 'graphql-http',
        title: 'The stations of the rentals API, over HTTP',
        intro:
          '`MemoryHttpProvider` of `@leyyo/server` stands for Fastify: `inject` sends a request through the same routes without a port.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Input, Output } from '@leyyo/core';
import { GraphqlMutation, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { graphqlHttp } from '@leyyo/graphql-http';
import { MemoryHttpProvider, type HttpReply } from '@leyyo/server';

const FQN = defineNamespace('velo.stations');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@Fqn(FQN)
class StationDto {
  @Field('string') name!: string;
  @Field('leyyo.core.Integer') freeDocks!: number;
}

@Fqn(FQN)
class CloseStationDto {
  @Field('string') name!: string;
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

const memory = MemoryHttpProvider.create().http({ contextPath: 'rentals-api' }).attach();
graphqlHttp.mount(graphqlEngine.create({ resolvers: [StationResolver] }));
const shown = (reply: HttpReply): unknown => ({
  status: reply.status,
  contentType: reply.contentType,
  body: JSON.parse(String(reply.body)),
});

out('POST', shown(await memory.inject({
  method: 'POST',
  path: '/rentals-api/graphql',
  headers: { 'correlation-id': 'c-7f3a91' },
  body: { query: '{ stations { name freeDocks } }' },
})));
out('GET, a query', shown(await memory.inject({ method: 'GET', path: '/rentals-api/graphql', query: { query: '{ stations { name } }' } })));
const overGet = await memory.inject({ method: 'GET', path: '/rentals-api/graphql', query: { query: 'mutation { closeStation(name: "Moda Park") }' } });
out('GET, a mutation', { ...(shown(overGet) as object), allow: overGet.headers['Allow'] });
out('a form body', shown(await memory.inject({
  method: 'POST',
  path: '/rentals-api/graphql',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: { query: 'mutation { closeStation(name: "Moda Park") }' },
})));
out('no query', shown(await memory.inject({ method: 'POST', path: '/rentals-api/graphql', body: {} })));
out('an older client', shown(await memory.inject({
  method: 'POST',
  path: '/rentals-api/graphql',
  headers: { accept: 'application/json' },
  body: { query: '{ nothing }' },
})));`,
      },
    ],
    nest: '`GraphQLModule.forRoot({ driver: ApolloDriver })` serves Apollo Server’s own endpoint; CSRF prevention, `GET` for queries and the media types are Apollo’s options, and a non-Apollo driver behaves otherwise.',
  },
  {
    id: 'errors',
    level: 'beginner',
    principles: ['graceful-degradation'],
    label: 'Errors and partial results',
    summary:
      'Errors are told apart by their class, never by a code. A resolver that throws nulls only its own field: the rest of the answer stays, and the error is in `errors` with its `path` and `extensions: { name, status, params }` (and `items` of a multiple error, `correlation` when the call has one): `name` is the FQN of the error’s class (`leyyo.core.NotFoundError`), `params` the params of its public JSON with the reserved `$` ones kept on purpose (`{ entity: "rental", id: "r-404", $status: 404 }`), as in an HTTP body, so `reviveError` of a caller reads `$status` of a class it does not know. A 5xx is sent as `Internal error`, `InternalError`, status 500, and logged on the server; its message never leaves. An app middleware that refuses the operation ends it without `data`. The message is in the call’s language: the language a caller middleware set (`callLanguage`) picks the error text (`errorTexts.use(...)`) by the error’s name, for the items of a multiple error too. GraphQL’s own errors (syntax, validation) come from graphql-js in English. `graphqlErrors.of(result)` and `graphqlErrors.from(thrown)` make these GraphQL errors for a transport of your own. The locale of the texts an answer carries goes out by the rule of every Leyyo transport: `Content-Language` with `Vary: Accept-Language` over HTTP, `extensions.language` of a payload over WebSocket, only when the answer carries a public Leyyo error while the process has error texts, or data of a call that set a language of its own; `graphqlLanguage.of(payload, call)` decides.',
    examples: [
      {
        id: 'graphql-errors',
        title: 'One rental is missing, the fleet database is down',
        intro:
          'Three root fields: one answers, one throws a 404, one fails with a bug. Then the same operation in Turkish, as a caller middleware would set it from `Accept-Language`.',
        kind: 'run',
        logs: false,
        code: `import { callLanguage, config, defineEnricher, defineNamespace, envSource, errorTexts, MapErrorTextSource, NotFoundError, Output, PipelineSettings } from '@leyyo/core';
import { GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';

const FQN = defineNamespace('velo.rental');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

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

const shown = (errors: readonly { message: string; path?: readonly unknown[]; extensions: Record<string, unknown> }[] | undefined): unknown =>
  errors?.map((e) => ({
    message: e.message,
    path: e.path,
    name: e.extensions['name'],
    status: e.extensions['status'],
    params: e.extensions['params'],
  }));

const query = '{ rider rental fleetSize }';
const english = await graphqlEngine.create({ resolvers: [RentalResolver] }).execute({ query });
out('data', english.data);
out('errors', shown(english.errors));

errorTexts.use(new MapErrorTextSource({ tr: { NotFoundError: '{{entity}} {{id}} bulunamadı' } }));
const turkishDef = defineEnricher({ fqn: FQN.of('Turkish'), contexts: ['graphql'] });
turkishDef.setCallback(() => {
  callLanguage.set('tr');
});
const turkish = await graphqlEngine
  .create({ resolvers: [RentalResolver], pipeline: new PipelineSettings().use(turkishDef) })
  .execute({ query: '{ rental }' });
out('in Turkish', turkish.errors?.map((e) => e.message));
out('a syntax error', (await graphqlEngine.create({ resolvers: [RentalResolver] }).execute({ query: '{ rider' })).errors?.map((e) => e.message));`,
      },
    ],
    nest: 'Apollo’s `formatError` and an exception filter turn exceptions into GraphQL errors by hand; `extensions.code` is a code string (`NOT_FOUND`) that clients compare, and an internal message leaks unless the filter hides it.',
  },
  {
    id: 'batch',
    level: 'expert',
    principles: ['convention-over-configuration'],
    label: 'Batch fields instead of DataLoader',
    summary:
      "N+1 is solved by the engine, not in the resolvers: `@GraphqlField({ isBatch: true })` is called once for all the parents an operation asks the field of, instead of once per parent. The method reads them with `graphqlEngine.parentsOf(ctx)` and returns one result per parent, in their order; its `@Output` is that list (`@Output('velo.people.RiderDto[]')`), the field’s type its item. Another `@Output` is the `DeveloperError` `leyyo.graphql.batch-output` when the class is read. The calls of one pass wait until the pass is over (a resolved promise, then `process.nextTick`, as DataLoader does) and run as one call: the method’s middleware runs once per batch. Calls with other arguments are batched apart. A batch that fails fails each of its fields with the same error; a list of another length is `leyyo.graphql.batch-length` (logged), and each field gets `InternalError`.",
    examples: [
      {
        id: 'graphql-batch',
        title: 'The riders of ten rentals in one call',
        intro:
          '`rider` is a batch field, `bike` a plain field resolver: the counts show how often each method ran for one operation.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Output, NoInput, type HandlerContext } from '@leyyo/core';
import { GraphqlField, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';

const PEOPLE = defineNamespace('velo.people');
const RENTAL = defineNamespace('velo.rental');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@Fqn(PEOPLE)
class RiderDto {
  @Field('string') id!: string;
  @Field('string') name!: string;
}

@Fqn(RENTAL)
class RentalDto {
  @Field('string') id!: string;
  @Field('string') riderId!: string;
}

const riders = new Map([['p-1', 'Ada'], ['p-2', 'Alan'], ['p-3', 'Grace']]);
const calls = { rider: 0, bike: 0, ridersAsked: [] as string[][] };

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
    calls.rider++;
    const rentals = graphqlEngine.parentsOf(ctx) as RentalDto[];
    const ids = [...new Set(rentals.map((r) => r.riderId))];
    calls.ridersAsked.push(ids); // one query for the distinct ids
    return rentals.map((r) => ({ id: r.riderId, name: riders.get(r.riderId) ?? '?' }));
  }

  @GraphqlField()
  @Output('string')
  @NoInput()
  bike(_input: undefined, ctx: HandlerContext): string {
    calls.bike++;
    return \`bike of \${(graphqlEngine.parentOf(ctx) as RentalDto).id}\`;
  }
}

const result = await graphqlEngine.create({ resolvers: [RentalResolver] }).execute({ query: '{ rentals { id bike rider { name } } }' });
out('the first three', (result.data?.['rentals'] as unknown[]).slice(0, 3));
out('calls', calls);`,
      },
    ],
    nest: 'A DataLoader per request in a request-scoped provider, wired into the context by hand, and `@ResolveField` calls `loader.load(id)`; forgetting it is a silent N+1.',
  },
  {
    id: 'middleware',
    level: 'expert',
    principles: ['secure-by-default', 'least-privilege'],
    label: 'Middleware, context and @Public',
    summary:
      "Each operation runs in its own `graphql` context. The app’s middleware of the `graphql` context runs once per operation, not once per field: its enrichers, then its request checks, then its interceptors around the whole operation; a query of fifty fields authenticates once. Each resolver then runs only its own middleware (of its class and method), in an `asl.fork` of the operation’s context, so what the app’s middleware wrote (claims, language) is there and what a resolver writes stays in its fork. The app’s security middleware (a check tagged `security`) is left out only when every resolver the operation selects is `@Public` of `@leyyo/security`: its root fields and the field resolvers below them, in every fragment of the document; one private resolver and it runs. An app check of the `input` stage is refused at `create` (`leyyo.graphql.app-input-check`): an operation has no single input, so it goes on the resolvers. `graphqlCall` (`leyyo.graphql.GraphqlCall`) holds `operationType` and `operationName` (the OpenTelemetry `graphql.operation.*` attributes) for the operation and `field` (`Query.rentals`) in each resolver’s fork. `execute(request, prepare?, locals?)` takes the transport’s data: `prepare` writes into the handler context before the middleware, `locals` go with `setLocal` into the handler context of the operation and of every resolver (the HTTP request, which stays out of the shared context). The whole operation is measured and classified by the app’s duration limits (`onDuration` with target `graphql.{name or kind}`, else a log line); the app’s `@Timeout` wraps the operation, a resolver’s own `@Timeout` only its field. Every resolver says who may call it: a security middleware (a check tagged `security`, such as `@Authenticate()` of `@leyyo/security` on the method or its class, or an app-wide one of the `graphql` context) or `@Public()` for a field open to everyone. `graphqlEngine.create` warns of each resolver that says neither (`leyyo.graphql.resolver.unsecured`, also written to `.TODO.md` on a developer machine). In production and staging (`DEPLOY_ENV`, else `NODE_ENV`; an environment nobody states is production) such a resolver is closed too: its field answers the developer error `leyyo.graphql.unsecured-resolver`, a hidden 500 for the client, and the log names the field. A stated development or test environment keeps it open with the warning only; `GRAPHQL_SHOULD_CLOSE_UNSECURED_HANDLERS=false` keeps it open everywhere, and `@Suppress('leyyo.graphql.resolver.unsecured', reason)` on the resolver silences the warning and keeps it open. Leyyo’s own resolvers (an FQN starting with `leyyo.`) are not checked. The other examples of this page have no security, so they state `DEPLOY_ENV: 'development'`.",
    examples: [
      {
        id: 'graphql-middleware',
        title: 'A rider’s dashboard, and the public station list',
        intro:
          'The token comes in through `prepare`, as the HTTP transport passes the request. The guard runs for the dashboard, not for a query whose resolvers are all `@Public`.',
        kind: 'run',
        logs: false,
        code: `import { asl, config, defineCheck, defineEnricher, defineNamespace, envSource, ForbiddenError, Output, PipelineSettings, token, type HandlerContext } from '@leyyo/core';
import { graphqlCall, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { Public } from '@leyyo/security';

const FQN = defineNamespace('velo.rental');

config.load({ sources: [envSource({ env: {} })] });

const TOKEN = token<string>(FQN.of('Token'));
const RIDER = token<string>(FQN.of('Rider'));
const seen: string[] = [];

const identifyDef = defineEnricher({ fqn: FQN.of('Identify'), contexts: ['graphql'] });
identifyDef.setCallback((ctx) => {
  seen.push(\`identify \${graphqlCall.operationType} \${graphqlCall.operationName ?? '-'}\`);
  ctx.set(RIDER, ctx.find(TOKEN) === 't-ada' ? 'ada' : 'nobody');
});
const guardDef = defineCheck({ fqn: FQN.of('Guard'), contexts: ['graphql'], tags: ['security'], failure: ForbiddenError });
guardDef.setCallback(() => {
  seen.push('guard');
  return asl.find(RIDER) !== 'nobody';
});

@GraphqlResolver()
class DashboardResolver {
  @GraphqlQuery()
  @Output('string')
  me(): string {
    seen.push(\`resolve \${graphqlCall.field}\`);
    return asl.find(RIDER) ?? '?';
  }

  @GraphqlQuery()
  @Output('leyyo.core.Integer')
  openRentals(): number {
    seen.push(\`resolve \${graphqlCall.field}\`);
    return 1;
  }

  @Public()
  @GraphqlQuery()
  @Output('string[]')
  stations(): string[] {
    seen.push(\`resolve \${graphqlCall.field}\`);
    return ['Kadıköy Pier', 'Moda Park'];
  }
}

const runtime = graphqlEngine.create({
  resolvers: [DashboardResolver],
  pipeline: new PipelineSettings().use(identifyDef).use(guardDef),
});
const withToken = (value: string) => (ctx: HandlerContext) => ctx.set(TOKEN, value);

const dashboard = await runtime.execute({ query: 'query Dashboard { me openRentals stations }' }, withToken('t-ada'));
out('the dashboard of ada', { data: dashboard.data, seen: seen.splice(0) });
const stranger = await runtime.execute({ query: 'query Dashboard { me }' }, withToken('t-unknown'));
out('a stranger', { data: stranger.data ?? null, error: stranger.errors?.[0]?.extensions['name'], seen: seen.splice(0) });
const open = await runtime.execute({ query: '{ stations }' });
out('only @Public resolvers', { data: open.data, seen: seen.splice(0) });`,
      },
    ],
    nest: 'Guards and interceptors run per resolver call (`GqlExecutionContext`), so an app-wide guard runs again for every field resolver; `@Public` is a metadata key your guard reads by hand.',
  },
  {
    id: 'limits',
    level: 'expert',
    principles: ['secure-by-default', 'defense-in-depth', '12f-3'],
    label: 'Limits and introspection',
    summary:
      '`GraphqlConfig` (`GRAPHQL_*`, table above) is read for every operation, so a change at run time counts. After validation and before any middleware or resolver, an operation deeper than `maxDepth` is refused with `QueryTooDeepError` (`depth`, `maxDepth`), one with more fields than `maxFields` (fragments expanded, aliases counted) with `QueryTooLargeError` (`fields`, `maxFields`), and a question for the schema (`__schema`, `__type`) while introspection is off with `IntrospectionOffError`; all three are 400 with no `data`. Introspection is on only with `IS_LOCAL` or in a stated development environment (`DEPLOY_ENV`, else `NODE_ENV`, is `development`; an environment nobody states is production) unless `GRAPHQL_INTROSPECTION` says otherwise; `__typename` is always allowed. The schema’s own fields count against `maxFields` but not against `maxDepth`, so a client’s introspection query fits the depth. Each fragment is measured once and the walk stops at the first limit passed, so a document of many spreads costs no more than its size. `maxTokens` is checked while parsing: graphql-js stops at the token past the limit, and the operation is refused with `QueryTooLongError` (`maxTokens`, 400, no `data`) before it is parsed through; a text with a syntax error within the limit keeps graphql-js’s own `Syntax Error: ...` (no `extensions`). The operation reads the config, so it needs it loaded: the lifecycle does it at its `config` stage; a test or a script loads it (`config.load(...)`).',
    examples: [
      {
        id: 'graphql-limits',
        title: 'A production service with tight limits',
        intro:
          'The limits are set low so short operations pass them. The query is `@Public`: in production a resolver without security is closed.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Output } from '@leyyo/core';
import { GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { Public } from '@leyyo/security';

const GEO = defineNamespace('velo.geo');
const FLEET = defineNamespace('velo.fleet');

@Fqn(GEO)
class CityDto {
  @Field('string') name!: string;
}
@Fqn(GEO)
class StationDto {
  @Field('string') name!: string;
  @Field('velo.geo.CityDto') city!: CityDto;
}
@Fqn(FLEET)
class BikeDto {
  @Field('string') id!: string;
  @Field('velo.geo.StationDto') station!: StationDto;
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
const tryIt = async (label: string, query: string): Promise<void> => {
  const result = await runtime.execute({ query });
  const error = result.errors?.[0];
  out(label, error === undefined
    ? result.data
    : { data: result.data ?? null, message: error.message, name: error.extensions['name'] ?? null, params: error.extensions['params'] ?? null });
};

await tryIt('three levels', '{ bike { station { name } } }');
await tryIt('four levels', '{ bike { station { city { name } } } }');
await tryIt('seven fields', '{ bike { id a: id b: id c: id station { name } } }');
await tryIt('introspection', '{ __schema { queryType { name } } }');
await tryIt('a long text', \`{ bike { id } } \${'fragment F on Bike { id } '.repeat(5)}\`);

config.load({ sources: [envSource({ env: { ...env, GRAPHQL_INTROSPECTION: 'true' } })] });
await tryIt('introspection turned on', '{ __schema { queryType { name } } }');`,
      },
    ],
    nest: 'No limits of its own: depth and complexity are community plugins (graphql-depth-limit, graphql-query-complexity) added as validation rules, and introspection is the driver’s `introspection` option.',
  },
  {
    id: 'enums',
    level: 'expert',
    principles: ['ubiquitous-language'],
    label: 'Kebab-case values as enum names',
    summary:
      "GraphQL enum values must be names (`[_A-Za-z][_0-9A-Za-z]*`), so the kebab-case values of literals and string enums are published with converted names, one to one: `graphqlEnum.from(...values)` gives the names (upper case, `-` → `_`, a leading `_` before a digit: `'2fa'` → `_2FA`), `graphqlEnum.to(items, ...names)` the values back, checked against the literal’s `{Domain}Items`. Values fixed outside the org keep their form (country codes, health states, OpenTelemetry values, the referential actions of the ORMs): an uppercase or snake value is a name already (`'TR'` → `TR`, `'always_on'` → `always_on`), and uppercase words joined by single spaces get `_` for each space (`'SET NULL'` → `SET_NULL`, and back). Any other value is the `DeveloperError` `leyyo.graphql.enum.invalid-value`, two values of one list with one name `leyyo.graphql.enum.name-clash`, and a name of no value an `UnknownEnumNameError` (400). On the server graphql-js maps them itself: resolvers take and return `'in-progress'`. A front end translates at its boundary with the same rule (the org’s Angular library), so application code always sees the kebab-case value.",
    examples: [
      {
        id: 'graphql-enums',
        title: 'The status of a rental, in and out',
        intro: "The client writes `IN_PROGRESS`; the resolver gets and returns `'in-progress'`.",
        kind: 'run',
        logs: false,
        code: `import { config, defineLiteral, defineNamespace, DeveloperError, envSource, Field, Fqn, Input, Output } from '@leyyo/core';
import { graphqlEnum, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';

const FQN = defineNamespace('velo.rental');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

// leyyo-define:literal
const ITEMS = ['booked', 'in-progress', 'returned'] as const;
type RentalStatus = (typeof ITEMS)[number];
const RentalStatusItems: readonly [RentalStatus, ...RentalStatus[]] = ITEMS;
defineLiteral(RentalStatusItems, FQN.of('RentalStatus'));

@Fqn(FQN)
class RentalQueryDto {
  @Field('velo.rental.RentalStatus') status!: RentalStatus;
}

const received: string[] = [];

@GraphqlResolver()
class RentalResolver {
  @GraphqlQuery()
  @Input(RentalQueryDto)
  @Output('velo.rental.RentalStatus[]')
  statuses(input: RentalQueryDto): RentalStatus[] {
    received.push(input.status);
    return ['in-progress', 'returned'];
  }
}

const result = await graphqlEngine.create({ resolvers: [RentalResolver] }).execute({ query: '{ statuses(status: IN_PROGRESS) }' });
out('the client gets', result.data);
out('the resolver got', received);

out('from', graphqlEnum.from('in-progress', '2fa', 'TR', 'SET NULL', 'always_on'));
out('to', graphqlEnum.to(RentalStatusItems, 'IN_PROGRESS', 'RETURNED'));
for (const call of [() => graphqlEnum.from('In Progress'), () => graphqlEnum.from('set-null', 'SET NULL'), () => graphqlEnum.to(RentalStatusItems, 'LOST')]) {
  try {
    call();
  } catch (e) {
    out('refused', e instanceof DeveloperError ? e.code : { name: (e as Error).name, message: (e as Error).message });
  }
}`,
      },
    ],
    nest: '`registerEnumType(RentalStatus, { name })` per enum; its keys are the GraphQL names, so a kebab-case value needs a TypeScript enum with uppercase keys written by hand, and the front end sees the keys.',
  },
  {
    id: 'field-rules',
    level: 'expert',
    principles: ['least-privilege', 'privacy-by-design'],
    label: 'Fields a caller may not see',
    summary:
      'With a security provider attached (`fieldGuard.use(fieldAccess)`, the `security` area of `@leyyo/security`), the field rules of a DTO (`@CanView`, `@DenyView`) work as on HTTP: a field the caller may not see is `null`, with no error, so a caller cannot tell a hidden field from an empty one, and it is nullable in the schema. A `@GraphqlField` named like such a field never runs for that caller (a batch field leaves that caller out of its batch), so a resolver cannot give what the output pipeline hides. Views work the same way: a field sent only in some views (`@Expose`) is nullable, the view comes from `@Output(DTO, { view })` or a middleware’s `VIEW`, and there is one type per DTO, never one per view.',
    examples: [
      {
        id: 'graphql-field-rules',
        title: 'The wage of a mechanic',
        intro:
          'Only a fleet manager sees `hourlyWageEur`, which a field resolver computes; the roles come in through `prepare`, where a security middleware would put them.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, fieldGuard, Fqn, Output, ROLES, NoInput, type HandlerContext } from '@leyyo/core';
import { GraphqlField, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { CanView, fieldAccess } from '@leyyo/security';
import { printSchema } from 'graphql';

const FQN = defineNamespace('velo.workshop');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });
fieldGuard.use(fieldAccess);

@Fqn(FQN)
class MechanicDto {
  @Field('string') name!: string;
  @CanView({ role: ['fleet-manager'] }) @Field('number | undefined') hourlyWageEur?: number;
}

const ran: string[] = [];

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
    ran.push(mechanic.name);
    return mechanic.name === 'Selin' ? 31 : 27;
  }
}

const runtime = graphqlEngine.create({ resolvers: [MechanicResolver] });
const query = '{ mechanics { name hourlyWageEur } }';
const asRoles = (roles: string[]) => (ctx: HandlerContext) => ctx.set(ROLES, roles);
out('a mechanic asks', { data: (await runtime.execute({ query }, asRoles(['mechanic']))).data, resolverRan: ran.splice(0) });
out('a fleet manager asks', { data: (await runtime.execute({ query }, asRoles(['fleet-manager']))).data, resolverRan: ran.splice(0) });
out('the type', printSchema(runtime.schema).split('\\n\\n').find((t) => t.startsWith('type Mechanic '))?.split('\\n'));`,
      },
    ],
    nest: 'A field middleware or a guard per field that you write, usually throwing an error, so the client learns the field exists and is hidden; the schema still says non-null.',
  },
  {
    id: 'subscriptions',
    level: 'expert',
    principles: ['timeouts'],
    label: 'Subscriptions and the operation’s signal',
    summary:
      'A `@GraphqlSubscription` returns an async iterable (an `async *` method): each item, through `@Output` (the type of one item), is an event, until the iterable ends or the client stops; one that answers once is `leyyo.graphql.subscription-not-iterable`. `runtime.subscribe(request)` starts it (the app’s middleware once, when it starts) and gives its payloads; `execute` refuses a subscription, which runs over WebSocket, never over HTTP. Every resolver and every subscription reads the operation’s abort signal with `ctx.get(GRAPHQL_SIGNAL)`: it is aborted when the operation ends (a query or mutation that answered, a subscription that is completed or whose connection closed, also at drain). A source that waits for events stops on it. When the client stops, `return()` ends a pending wait for the next event at once and waits at most one second for the source’s own `return()`, so a source that ignores the signal never keeps the transport waiting. An error the source throws after its first event becomes one last payload, made like any operation’s error (a 5xx only as `Internal error`), then the subscription completes.',
    examples: [
      {
        id: 'graphql-subscriptions',
        title: 'Free docks of a station, as they change',
        intro:
          'In memory through `runtime.subscribe`, as the WebSocket transport calls it. The second client stops after the first event; the source, waiting for the next change, stops on the signal.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Input, Output, type HandlerContext } from '@leyyo/core';
import { GRAPHQL_SIGNAL, GraphqlQuery, GraphqlResolver, GraphqlSubscription, graphqlEngine, type GraphqlPayload } from '@leyyo/graphql';

const FQN = defineNamespace('velo.stations');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@Fqn(FQN)
class StationIdDto {
  @Field('string') stationId!: string;
}
@Fqn(FQN)
class DockChangeDto {
  @Field('string') stationId!: string;
  @Field('leyyo.core.Integer') freeDocks!: number;
}

const sourceLog: string[] = [];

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
      sourceLog.push(\`source of \${input.stationId} ended, signal aborted: \${signal.aborted}\`);
    }
  }
}

const runtime = graphqlEngine.create({ resolvers: [DockResolver] });
const query = 'subscription { dockChanged(stationId: "s-moda") { freeDocks } }';

const events = (await runtime.subscribe({ query })) as AsyncIterable<GraphqlPayload>;
const seen: unknown[] = [];
for await (const event of events) {
  seen.push('data' in event ? event.data : event);
  if (seen.length === 3) break; // the client completes
}
out('three events, then the client completes', seen);

const first = (await runtime.subscribe({ query: query.replace('s-moda', 's-pier') })) as AsyncIterable<GraphqlPayload>;
for await (const event of first) {
  out('the first event only', 'data' in event ? event.data : event);
  break;
}
out('the sources', sourceLog);
out('execute refuses it', (await runtime.execute({ query })).errors?.map((e) => e.message));`,
      },
    ],
    nest: '`@Subscription()` returning `pubSub.asyncIterableIterator(...)` of graphql-subscriptions; ending a source when the client leaves is the iterator’s own business, and nothing passes a signal to it.',
  },
  {
    id: 'websocket',
    level: 'expert',
    principles: ['secure-by-default'],
    label: 'Subscriptions over WebSocket',
    summary:
      '`graphqlWs.mount(runtime, options?)` of `@leyyo/graphql-ws` takes the WebSocket upgrades of `/graphql` (below the context path) on the port of the HTTP server, with the graphql-transport-ws protocol (npm `graphql-ws`, which Apollo, urql and Relay speak), before it listens; it gives a `GraphqlWsEndpoint` (`path`, `close()`). Or add `GraphqlWsHost` next to `GraphqlHttpHost`: it mounts the runtime when the schema has a subscription and closes the connections when the application drains. Every operation runs through `runtime.subscribe`; queries and mutations run over it too, and one with `@defer` or `@stream` sends its parts as `next` messages. The caller’s request of an operation (`CALL_REQUEST`) is the upgrade request; the client’s `connection_init` payload adds only the headers of `credentialHeaders` (`authorization` by default) that the upgrade request lacks, as text, since a browser cannot set headers on a WebSocket; a header a gateway set is never replaced. The correlation id and the trace context come from the same headers, the baggage only from a trusted caller. A browser of another origin gets 403 unless `allowedOrigins` names it. A failing socket or message is logged by the leyyo logger, and a close reason is only `Internal server error`. A payload names its language in `extensions.language`. The options are in the table below.',
    examples: [
      {
        id: 'graphql-websocket',
        title: 'A dashboard follows a station',
        intro:
          'The Node.js server of `@leyyo/server-node` listens on a free port of 127.0.0.1 and the `WebSocket` of Node.js speaks graphql-transport-ws by hand, as a client library would; the token goes in `connection_init`.',
        kind: 'run',
        logs: false,
        code: `import { CALL_REQUEST, config, defineNamespace, envSource, Field, Fqn, Input, Output, type HandlerContext } from '@leyyo/core';
import { GraphqlQuery, GraphqlResolver, GraphqlSubscription, graphqlEngine } from '@leyyo/graphql';
import { graphqlWs } from '@leyyo/graphql-ws';
import { httpServer } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';

const FQN = defineNamespace('velo.stations');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@Fqn(FQN)
class StationIdDto {
  @Field('string') stationId!: string;
}
@Fqn(FQN)
class DockChangeDto {
  @Field('leyyo.core.Integer') freeDocks!: number;
  @Field('string') seenBy!: string;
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

const http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1', contextPath: 'stations-api' }).attach();
httpServer.mount({ controllers: [] });
const endpoint = graphqlWs.mount(graphqlEngine.create({ resolvers: [DockResolver] }));
const { port } = await http.listen();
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
    level: 'expert',
    label: '@defer and @stream',
    summary:
      'The schema has `@defer` and `@stream`: a client asks for a part of the answer to come later (`... @defer { invoices { total } }`) or for a list item by item. `runtime.subscribe` gives the first result, which names the parts to come (`{ data, pending: [{ id: "0", path: [] }], hasNext: true }`), then each later part filling them in (`{ incremental: [{ id: "0", data }], completed: [{ id: "0" }], hasNext }`, a `GraphqlPayload`). `execute`, for a transport that answers once, stops the later parts and answers an error. Over HTTP a client that accepts `multipart/mixed` gets the parts as `multipart/mixed; boundary="-"; deferSpec=20220824`, as Apollo Client and urql read them, written as the client takes them through the stream path of `@leyyo/server`: a client that stops reading is cut after `streamWriteStallMs` (60 s, `SERVER_STREAM_WRITE_STALL_MS`). Another client gets an error for such an operation; over WebSocket the parts are `next` messages. The gateway’s bulk takes only answers that come whole.',
    examples: [
      {
        id: 'graphql-defer',
        title: 'A station now, its repair history later',
        intro:
          'The deferred field takes a while; the station’s name comes first. The HTTP answer is the same in parts.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Output, NoInput, type HandlerContext } from '@leyyo/core';
import { GraphqlField, GraphqlQuery, GraphqlResolver, graphqlEngine, type GraphqlPayload } from '@leyyo/graphql';
import { graphqlHttp } from '@leyyo/graphql-http';
import { MemoryHttpProvider } from '@leyyo/server';

const FQN = defineNamespace('velo.stations');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@Fqn(FQN)
class StationDto {
  @Field('string') name!: string;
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

const memory = MemoryHttpProvider.create().http({ contextPath: 'stations-api' }).attach();
graphqlHttp.mount(runtime);
const reply = await memory.inject({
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
    level: 'guru',
    principles: ['bounded-context'],
    label: 'A subgraph of Apollo Federation 2',
    summary:
      'By default each service serves its own schema at `/{basic-name}/graphql` behind the gateway, which only routes, and a client that needs several services sends their requests through the gateway’s bulk (`POST /bulk`). Federation is opt-in: `@leyyo/graphql-federation` makes the service a subgraph of a supergraph that an existing router runs (Apollo Router, WunderGraph Cosmo, Hive Gateway); Leyyo builds no router. `graphqlFederation.enable()`, before the application starts, adds a schema extension to the engine, so every runtime made afterwards (also the one `GraphqlHttpHost` makes) answers `_service { sdl }` and, with entities, `_entities(representations:)`; it returns the function that turns it off, and a second call adds nothing. An entity is the type of a `@GraphqlResolver(Type)` with a `@GraphqlReference(keys?)` method: one `@key(fields:)` per key, `id` by default; each representation runs it with its key fields as the input, through the input pipeline, the resolver’s middleware and the output pipeline. A plain answer keeps the representation’s other fields (the `@external` ones a `@requires` asked for), so a field resolver reads them from its parent. A failing representation is `null` with its error; the others stay. A reference resolver is not a field of the schema: `_entities` answers the entity of its `@GraphqlResolver(Type)`, and its `@Output` only whitelists what it returns, so an output that is a key class of its own (`BikeKeyDto` below) has no type in the SDL, as intended; the router reads the answer as a `Bike`, its other fields coming from the representation or from the field resolvers. The router is a caller like any other: `_service` and `_entities` never skip the app’s security middleware, and the user’s token it forwards reaches the call context through the same middleware. The decorators are in the table below; a key naming a field the type lacks is `leyyo.graphql.federation.unknown-key-field`, a reference in a resolver without a type `reference-without-type`, a second reference of one type `reference-repeated`, an empty field set `empty-field-set`.',
    examples: [
      {
        id: 'graphql-federation',
        title: 'The rental fleet prices the catalog’s bikes',
        intro:
          'The catalog subgraph owns the bikes and their weight; this subgraph adds `dayRate`, which `@requires` the weight. The router would send the representation; here the example sends it.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Input, Output, NoInput, type HandlerContext } from '@leyyo/core';
import { GraphqlField, GraphqlQuery, GraphqlResolver, graphqlEngine } from '@leyyo/graphql';
import { GraphqlExternal, GraphqlReference, GraphqlRequires, GraphqlTag, graphqlFederation } from '@leyyo/graphql-federation';

const FQN = defineNamespace('velo.rental');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@Fqn(FQN)
class BikeKeyDto {
  @Field('string') id!: string;
}

@Fqn(FQN)
class BikeDto {
  @Field('string') id!: string;
  @GraphqlExternal() @Field('leyyo.core.Integer') weightGrams!: number;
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
const service = await runtime.execute({ query: '{ _service { sdl } }' });
out('_service answers the same SDL', (service.data?.['_service'] as { sdl: string }).sdl === graphqlFederation.sdl([BikeResolver]));
off();
out('without federation', (await graphqlEngine.create({ resolvers: [BikeResolver] }).execute({ query: '{ _service { sdl } }' })).errors?.map((e) => e.message));`,
      },
      {
        id: 'graphql-composition',
        title: 'Checking the composition in a test',
        intro:
          'The private workspace `federation-compose` of leyyo/graphql-mono composes three Velo subgraphs this way. `@apollo/composition` runs on graphql 16 while `@leyyo/graphql` runs on graphql 17, so it lives in a workspace of its own and the subgraphs go over as SDL text; not run here.',
        kind: 'code',
        code: `import { composeServices } from '@apollo/composition';
import { parse } from 'graphql'; // graphql 16, of this workspace only
import { graphqlFederation } from '@leyyo/graphql-federation';

const subgraph = (name: string, resolver: AnyClass) => ({
  name,
  url: \`https://\${name}.velo.test/graphql\`,
  typeDefs: parse(graphqlFederation.sdl([resolver])),
});

test('the catalog, rental and people subgraphs compose', () => {
  const result = composeServices([
    subgraph('catalog', CatalogResolver),
    subgraph('rental', RentalResolver),
    subgraph('people', PeopleResolver),
  ]);
  assert.equal(result.errors, undefined);
  assert.ok(result.supergraphSdl?.includes('dayRate: Float @join__field(graph: RENTAL, requires: "weightGrams")'));
});

test('a field two subgraphs resolve without @shareable is refused', () => {
  const result = composeServices([subgraph('catalog', CatalogResolver), subgraph('copy', CopyResolver)]);
  assert.ok((result.errors ?? []).some((e) => e.extensions['code'] === 'INVALID_FIELD_SHARING'));
});`,
      },
    ],
    nest: '`ApolloFederationDriver` with `@Directive(\'@key(fields: "id")\')` strings and `@ResolveReference()`; the directives are text the compiler never checks.',
  },
  {
    id: 'shapes',
    level: 'guru',
    label: 'Interfaces, unions, value types and given names',
    summary:
      "`@GraphqlInterface()` on a DTO class makes its output type an interface (`PairDto` → `interface Pair`), and every output type whose class extends it implements it (`type BrandPair implements Pair`), so a client selects the shared fields with one fragment; it is not inherited, the subclass implements it. A field typed with the interface finds the type of a value by its class, else by its `__typename`; as an input the class is an ordinary input type. A union of object types told apart by `variants` of `@leyyo/core` is a GraphQL union named after its members (`BikeOrPart`), or as `graphqlUnions.name('SearchResult', [BikeDto, PartDto])` names it (`graphqlUnions.nameOf(members)` reads it back; one set of members has one name, else `leyyo.graphql.union-name-conflict`); members told apart by `variants.define('__typename', undefined, { Bike: BikeDto, Part: PartDto })` are found by the `__typename` of a plain value. `@GraphqlName('BikeFilter')` gives a type its name as it is, as an input too, for a schema that must keep its names (code made from an SDL). `@GraphqlValueType()` marks data without an identity of its own (a pair, a paging block), inherited by subclasses; `isGraphqlValueType(cls)` reads it, and the paging DTOs of `@leyyo/common-http` (`HttpPagination`, `HttpList` and every list bound to an item) are value types by their FQN. The base gives the marker no meaning; the federation package prints `@shareable` on each such object type, so two subgraphs may both answer `BrandPair`. `isGraphqlInterface(cls)` tells whether the class itself carries `@GraphqlInterface`.",
    examples: [
      {
        id: 'graphql-shapes',
        title: 'Pairs, a search result and a filter with its own name',
        intro:
          'The catalog answers brand pairs through the `Pair` interface and a search over bikes and parts as one union.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Input, Output, variants } from '@leyyo/core';
import { GraphqlInterface, GraphqlName, GraphqlQuery, GraphqlResolver, GraphqlValueType, graphqlEngine, graphqlUnions, isGraphqlInterface, isGraphqlValueType } from '@leyyo/graphql';
import { printSchema } from 'graphql';

const FQN = defineNamespace('velo.catalog');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@GraphqlValueType()
@GraphqlInterface()
@Fqn(FQN)
class PairDto {
  @Field('string') id!: string;
  @Field('string') name!: string;
}
@Fqn(FQN)
class BrandPairDto extends PairDto {
  @Field('string | undefined') country?: string;
}

@Fqn(FQN)
class BikeDto {
  @Field('string') model!: string;
}
@Fqn(FQN)
class PartDto {
  @Field('string') sku!: string;
}
variants.define('__typename', undefined, { Bike: BikeDto, Part: PartDto });
graphqlUnions.name('SearchResult', [BikeDto, PartDto]);

@GraphqlName('BikeFilter')
@Fqn(FQN)
class BikeFilterDto {
  @Field('string') text!: string;
}
@Fqn(FQN)
class SearchDto {
  @Field('velo.catalog.BikeFilterDto') filter!: BikeFilterDto;
}

@GraphqlResolver()
class CatalogResolver {
  @GraphqlQuery()
  @Output('velo.catalog.BrandPairDto[]')
  brands(): BrandPairDto[] {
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
out('the types', sdl.filter((t) => /^(interface Pair|type BrandPair|union|input BikeFilter)/.test(t)).map((t) => t.split('\\n')));
const result = await runtime.execute({
  query: '{ brands { ... on Pair { id name } country } search(filter: { text: "velo" }) { __typename ... on Bike { model } ... on Part { sku } } }',
});
out('the answer', result.data);
out('the markers', {
  pairIsInterface: isGraphqlInterface(PairDto),
  brandPairIsInterface: isGraphqlInterface(BrandPairDto),
  brandPairIsValue: isGraphqlValueType(BrandPairDto),
  bikeIsValue: isGraphqlValueType(BikeDto),
  unionName: graphqlUnions.nameOf([PartDto, BikeDto]),
});`,
      },
    ],
    nest: '`@InterfaceType()` with `implements: () => [Pair]` and `createUnionType({ resolveType })` written by hand; `@shareable` is a `@Directive` string.',
  },
  {
    id: 'sdl',
    level: 'guru',
    principles: ['fail-fast'],
    label: 'An SDL, kept by the code made from it',
    summary:
      'The SDL as a file, without starting the service (for a schema registry, `rover subgraph publish --schema`): `leyyo-build schema` of `@leyyo/build`, after `leyyo-build manifest` in the package’s `build`, imports the built entry and writes `dist/schema.graphql` from the resolvers it registers, the subgraph SDL when the package has `@leyyo/graphql-federation` (`graphqlFederation.sdl(resolvers?)`). The other way, code made from an SDL (`leyyo generate graphql --from`) must keep what the SDL promises: `graphqlSdl.breakingChanges(sdl, schema)` answers the changes of `findSchemaChanges` (graphql-js) that break a client of the SDL, leaving out what the builder does on purpose (a resolver field nullable at its top) and the definitions of Apollo Federation; a test asserts it is empty. `graphqlSdl.schemaOf(sdl)` reads an SDL without checking it (an `extend type Query` of a subgraph defines `Query`). `graphqlScalars.typeOf(name)` reads a scalar back into a type expression (`Long` → `bigint`, `Int` → `leyyo.core.Integer`, `Email` → `leyyo.core.Email`); a scalar no loaded format names is `undefined`, written as `unknown` with a `TODO`, never `string`.',
    examples: [
      {
        id: 'graphql-sdl',
        title: 'The stock service against its published SDL',
        intro:
          'The first SDL is what the code keeps; the second promises a field the code dropped.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, Output } from '@leyyo/core';
import { GraphqlQuery, GraphqlResolver, graphqlScalars, graphqlSdl, schemaBuilder } from '@leyyo/graphql';

const FQN = defineNamespace('velo.stock');

@Fqn(FQN)
class StockDto {
  @Field('string') sku!: string;
  @Field('leyyo.core.Port') count!: number;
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

out('scalars back', Object.fromEntries(['String', 'Int', 'Float', 'ID', 'DateTime', 'Long', 'JSON', 'Email', 'Money'].map((s) => [s, graphqlScalars.typeOf(s) ?? null])));`,
      },
    ],
    nest: 'Schema first with `typePaths` and generated typings, or code first with `autoSchemaFile`; nothing compares the code with a published SDL, which is left to a registry check.',
  },
  {
    id: 'extending',
    level: 'guru',
    principles: ['solid-o', 'inversion-of-control'],
    label: 'Extending the engine and a transport of your own',
    summary:
      '`graphqlEngine.extend(extension)` adds a `GraphqlSchemaExtension` (`name`, `extend(schema, tools)`) that changes the schema of every runtime created afterwards, in the order they were added; it returns the function that removes it. This is how the federation package adds `_service` and `_entities`. `tools` (`GraphqlExtensionTools`) gives the resolver classes the schema was built from, `resolverOf(host, member)`, the resolve function of a method with an endpoint of the `graphql` context compiled like a resolver’s (its own middleware, the pipelines, a fork of the operation’s context), and `mark(resolve, isPublic)`, which says whether a resolve function made around others is public for the app’s security middleware. The built schema keeps where each type and field comes from under `extensions.leyyo`: `originOf(element)` gives a `GraphqlOrigin` (`class`, `isGeneric`, `field`, `host`, `member`). `resolversOf(cls)` lists the `GraphqlEndpoint`s of a resolver class in written order (`leyyo.graphql.not-resolver` for a class without `@GraphqlResolver`), `resolverTypeOf(cls)` its type, `resolverClasses()` every resolver of the process; `schemaBuilder.build(resolvers, { resolve? })` makes a schema without resolve functions for documents and tests. A transport of your own runs operations with `runtime.execute` or `runtime.subscribe`, passes its request as `locals`, makes refusals with `graphqlErrors.from(e)` and names the language with `graphqlLanguage.of(payload, graphqlLanguage.read())`, read in the operation’s context.',
    examples: [
      {
        id: 'graphql-extending',
        title: 'A version field every runtime answers',
        intro:
          'An extension adds `_version` to `Query`, resolved by a method of its own class through `tools.resolverOf`, so the method’s middleware and output cast apply.',
        kind: 'run',
        logs: false,
        code: `import { config, defineNamespace, envSource, Field, Fqn, Output } from '@leyyo/core';
import { GraphqlQuery, GraphqlResolver, graphqlEngine, originOf, resolverClasses, resolversOf, resolverTypeOf, type GraphqlSchemaExtension } from '@leyyo/graphql';
import { GraphQLObjectType, GraphQLSchema, GraphQLString } from 'graphql';

const FQN = defineNamespace('velo.fleet');

// development: these resolvers have no security, which closes them in production and staging
config.load({ sources: [envSource({ env: { DEPLOY_ENV: 'development' } })] });

@Fqn(FQN)
class BikeDto {
  @Field('string') id!: string;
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
out('origins', {
  bike: originOf(bikeType)?.class === BikeDto,
  bikeId: originOf(bikeType.getFields()['id'] ?? { extensions: {} })?.field,
  bikes: bikesField === undefined ? null : { host: originOf(bikesField)?.host === BikeResolver, member: originOf(bikesField)?.member },
});
out('the endpoints', resolversOf(BikeResolver).map((e) => ({ kind: e.kind, name: e.name, member: e.member, isBatch: e.isBatch })));
out('the type of the resolver', resolverTypeOf(BikeResolver) === BikeDto);
out('resolvers of the process', resolverClasses().length);`,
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
  { type: 'an integer within 2^53 (`leyyo.core.Integer` without limits)', scalar: '`Float`' },
  { type: 'an integer of unknown or larger limits', scalar: '`Long`' },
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
