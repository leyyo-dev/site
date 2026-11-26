/**
 * The API documents page (`/api-docs/`), in four parts: the OpenAPI document of the
 * routes, the AsyncAPI document of the events, serving them; the doc decorators, the JSON Schema of
 * the DTOs, samples, errors in the document; the CLI command, the hub. The examples build the
 * documents of `@leyyo/doc-openapi` and `@leyyo/doc-asyncapi` from classes written in them, in the
 * process (nothing to install). Each example's code is shown as it is written here and run as it
 * is by `npm run examples:generate api-docs` (`commands/examples.cjs`); its outputs go into
 * `api-docs.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const API_DOCS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'openapi',
    principles: ['single-source'],
    level: 'beginner',
    label: 'The OpenAPI document of the routes',
    summary:
      'The routes a service serves are already declared in code: the contract’s method, path, input DTO and output DTO, the errors it throws. `OpenApiProvider` of `@leyyo/doc-openapi` writes the OpenAPI 3.1 document from them, so it never drifts from what runs. Fields of the input become parameters (`path`, `query`, `header`) or the body, as the server reads them; the status follows the server (201 for `POST`, 204 without `@Output`, 200 otherwise, or `@Status`); the DTOs go into `components.schemas` as JSON Schema 2020-12, each named through `contractNames` of `@leyyo/core`, so the same code always gives the same names and a generated client changes only when the code does: a class by its FQN (`velo.fleet.Bike`), a class the framework makes by a name derived from its source (the view of an entity `velo.orders.OrderView`, the inputs of `EntityApi` `velo.orders.OrderCreate`, `OrderReplace`, `OrderPatch` and `OrderClone`, a mapped type `velo.orders.PartialOrderDto`), a class without an FQN by its class name with the warning `leyyo.core.fqn.missing`; two types of one name are the developer error `leyyo.core.contract.name-clash`, naming both, never a `_2`. An input typed by an interface (`create(input: NewRefund)`) is documented from its record in `types.json`, with its body or query and its 422 answer, as the server reads and checks it. `info` comes from `.doc({ title, version, description })`, or the application’s package name and version; `.openapi(...)` adds what Leyyo does not know (servers, security schemes, tags).',
    examples: [
      {
        id: 'api-docs-openapi',
        title: 'Two routes of a rentals contract',
        intro:
          'The contract and its controller as the service has them; the document is built from them in the process.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Post } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('Rental'))
class RentalDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') bike!: string;
  @Field('leyyo.core.Integer') minutes!: number;
}
@Fqn(FQN.of('RentalId'))
class RentalIdDto {
  @Path() @Field('leyyo.core.PlainText') rentalId!: string;
}
@Fqn(FQN.of('NewRental'))
class NewRentalDto {
  @Field('leyyo.core.PlainText') bike!: string;
}

@HttpApi('/rentals')
class RentalApi {
  @Get('/:rentalId') @Input(RentalIdDto) @Output(RentalDto)
  one(input: RentalIdDto): Promise<RentalDto> {
    return contract(input);
  }
  @Post() @Input(NewRentalDto) @Output(RentalDto)
  start(input: NewRentalDto): Promise<RentalDto> {
    return contract(input);
  }
}
@Controller()
class RentalController extends RentalApi {}

const openapi = OpenApiProvider.create('rentals').doc({ title: 'Rentals', version: '1.4.0' }).attach();
const doc = openapi.document([RentalController]) as Record<string, any>;

out('version', doc.openapi);
out('info', doc.info);
out('parameters of GET /rentals/{rentalId}', doc.paths['/rentals/{rentalId}'].get.parameters);
out('answers of POST /rentals', Object.keys(doc.paths['/rentals'].post.responses));
out('schemas', Object.keys(doc.components.schemas));`,
      },
    ],
    nest: '`@nestjs/swagger` builds the document when the application runs, from `@ApiProperty` on every field (or a CLI plugin that rewrites the build) and `@ApiResponse` on every route.',
  },
  {
    id: 'asyncapi',
    principles: ['single-source'],
    level: 'beginner',
    label: 'The AsyncAPI document of the events',
    summary:
      'The events a service sends and reads are declared too: a `@Producer` with `@Publish(topic)`, a `@Listener` with `@OnEvent(topic)`, and the same in the queue, pub/sub, MQTT and WebSocket areas. `AsyncApiProvider` of `@leyyo/doc-asyncapi` writes the AsyncAPI 3.0 document: a channel per topic, a `send` operation per sending method and a `receive` operation per reading one (with its consumer group in `x-leyyo-group`), a message per topic and `dataVersion` with its `@Input` DTO as the payload and the headers the areas write. Dead letter topics and the platform’s own are left out.',
    examples: [
      {
        id: 'api-docs-asyncapi',
        title: 'A producer and a listener of one topic',
        intro: 'The rentals service sends `rentals.rental-started`; its billing listener reads it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, Input } from '@leyyo/core';
import { Listener, OnEvent, Producer, Publish, published, type ProduceOptions } from '@leyyo/broker';
import { AsyncApiProvider } from '@leyyo/doc-asyncapi';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('RentalStarted'))
class RentalStartedDto {
  @Field('leyyo.core.PlainText') rentalId!: string;
  @Field('leyyo.core.PlainText') bike!: string;
}

@Producer()
class RentalEventsProducer {
  @Publish('rentals.rental-started', { dataVersion: 1 }) @Input(RentalStartedDto)
  started(data: RentalStartedDto, options?: ProduceOptions): Promise<void> {
    return published(data, options);
  }
}
@Listener({ purpose: 'billing' })
class InvoiceListener {
  @OnEvent('rentals.rental-started') @Input(RentalStartedDto)
  async started(data: RentalStartedDto): Promise<void> {}
}

const asyncapi = AsyncApiProvider.create('rental-events')
  .doc({ title: 'Rentals events', version: '1.4.0' })
  .asyncapi({ service: 'rentals-service', protocols: { broker: 'kafka' } })
  .attach();
const doc = asyncapi.document([RentalEventsProducer, InvoiceListener]) as Record<string, any>;

out('version', doc.asyncapi);
out('operations', Object.keys(doc.operations));
out('the listener', doc.operations['InvoiceListener.started']);
out('headers of the message', Object.keys(doc.components.messages['rentals.rental-started'].headers.properties));`,
      },
    ],
    nest: '`@nestjs/microservices` has no AsyncAPI document; community packages read their own decorators at run time.',
  },
  {
    id: 'websocket',
    level: 'expert',
    label: 'The messages of the WebSocket server',
    summary:
      'The `ws` area has one channel, `ws`, at the path of the `ws` provider: an `@OnMessage` type is a `receive` operation. Since 2.0.9 of `@leyyo/doc-asyncapi` the channel also carries the `auth` message, a `receive` with its `reply` (`true`), when a controller has an `@OnAuthenticate` handler (named in `x-leyyo-handlers`); without one the server takes no `auth` message and the document writes none. The plugs of the `ws` provider that give a `catalog` are written on the same channel; Live of `@leyyo/websocket-live` is one: a `receive` per type it takes (`live.http`, `live.subscribe`, `live.unsubscribe`, each with a `reply`), a `send` per topic and notice it sends (`live.rental.record-updated`, `live.resync`). `x-leyyo-plug` names the plug, `x-leyyo-topic` marks a topic clients subscribe to, and the topic’s `permission` and `isolation` are `x-leyyo-permission` and `x-leyyo-isolation`; the payloads are the JSON Schemas of the catalog, with samples like every message. The catalog is read from `plugs` of the provider in the registry (`provider.list()` of `@leyyo/core`), so neither package imports the other. The plugs are given in the application’s setup, so `leyyo asyncapi`, which attaches no provider, writes `auth` and the `@OnMessage` types but not them.',
    examples: [
      {
        id: 'api-docs-websocket',
        title: 'Live events of rentals, for the front-end team',
        intro:
          'The socket of the rentals service with Live on: calls up, `rental.record-updated` down to the riders of the same tenant.',
        kind: 'run',
        logs: false,
        code: `import { OnAuthenticate, WsController } from '@leyyo/websocket';
import { WsLibProvider } from '@leyyo/websocket-ws';
import { wsLive } from '@leyyo/websocket-live';
import { AsyncApiProvider } from '@leyyo/doc-asyncapi';

@WsController()
class RentalSocket {
  @OnAuthenticate()
  authenticated(): void {}
}

const live = wsLive({
  calls: true,
  events: {
    topics: {
      'rental.record-updated': { permission: { action: 'list', resource: 'velo.rentals.Rental' }, isolation: ['tenant'] },
    },
    isolationOf: () => ({ tenant: 'istanbul' }),
  },
});
WsLibProvider.create().ws({ path: '/ws', plugs: [live] }).attach();

const doc = AsyncApiProvider.create('rentals-live').attach().document([RentalSocket]) as Record<string, any>;
out('operations', Object.keys(doc.operations));
out('the topic', doc.operations['live.rental.record-updated']);`,
      },
    ],
    nest: 'Nothing reads a gateway’s events; nestjs-asyncapi needs a decorator per message, written a second time.',
  },
  {
    id: 'serving',
    level: 'beginner',
    label: 'Serving and reading the documents',
    summary:
      '`OpenApiHost` and `AsyncApiHost`, added next to the HTTP server, serve the documents at `/infra/openapi.json` and `/infra/asyncapi.json` below the context path, next to the probes and metrics, so the rule in front of a service that closes `/infra` closes them too. They are served only when `API_DOC_IS_SERVED` is on (by default on a developer machine and in `development`), and every request runs the application’s `http` middleware (authentication, caller checks) like a route. A document is built at its first request. `@leyyo/doc-swagger-ui` and `@leyyo/doc-asyncapi-ui` show them as pages (`/infra/openapi`, `/infra/asyncapi`). `leyyo openapi` and `leyyo asyncapi` write the same documents to a file without starting the service, for a CI step or a client generator.',
    examples: [
      {
        id: 'api-docs-serving',
        title: 'The document, asked over HTTP',
        intro: 'A test application with the in-memory HTTP server and `API_DOC_IS_SERVED` on.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { OpenApiHost, OpenApiProvider } from '@leyyo/doc-openapi';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('Health'))
class HealthDto {
  @Field('leyyo.core.PlainText') status!: string;
}
@Controller({ path: '/status' })
class StatusController {
  @Get() @Output(HealthDto)
  status(): HealthDto {
    return Object.assign(new HealthDto(), { status: 'up' });
  }
}

const app = await testKit.app({
  classes: [HttpServerHost, OpenApiHost, StatusController],
  config: { API_DOC_IS_SERVED: 'true' },
  setup: () => void OpenApiProvider.create().doc({ title: 'Rentals', version: '1.4.0' }).attach(),
});
const answer = await app.inject({ method: 'GET', path: '/infra/openapi.json' });
out('status', answer.status);
out('paths', Object.keys((answer.body as Record<string, any>).paths));
await app.stop(); // hide`,
      },
    ],
    nest: '`SwaggerModule.setup(path, app, document)` serves the document and its UI on a path of its own, outside the application’s guards unless they are added.',
  },
  {
    id: 'decorators',
    level: 'expert',
    label: 'The doc decorators',
    summary:
      'What a type, a validator or `@Pii` already says reaches the document by itself; the doc decorators of `@leyyo/doc` add only what code cannot say: `@Description` and `@Example` on a DTO or a field, `@Summary` and `@Tag` on a route or a contract, `@Deprecated` with what to use instead. They describe and never change what runs, so removing one changes the document and nothing else.',
    examples: [
      {
        id: 'api-docs-decorators',
        title: 'A described route and DTO',
        intro: 'Summary, tag, description, example and deprecation in the document.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { Deprecated, Description, Example, Summary, Tag } from '@leyyo/doc';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.fleet');

@Fqn(FQN.of('Bike'))
@Description('A bike of the fleet')
class BikeDto {
  @Example('b-17') @Field('leyyo.core.PlainText') id!: string;
  @Description('Where it was last locked') @Example('Kadıköy pier') @Field('leyyo.core.PlainText') station!: string;
  @Deprecated('use station') @Field('leyyo.core.PlainText | undefined') dock?: string;
}
@Fqn(FQN.of('BikeId'))
class BikeIdDto {
  @Path() @Field('leyyo.core.PlainText') bikeId!: string;
}
@HttpApi('/bikes')
@Tag('fleet')
class BikeApi {
  @Get('/:bikeId') @Summary('One bike') @Input(BikeIdDto) @Output(BikeDto)
  one(input: BikeIdDto): Promise<BikeDto> {
    return contract(input);
  }
}
@Controller()
class BikeController extends BikeApi {}

const doc = OpenApiProvider.create('fleet').attach().document([BikeController]) as Record<string, any>;
const operation = doc.paths['/bikes/{bikeId}'].get;
out('summary', operation.summary);
out('tags', operation.tags);
out('operationId', operation.operationId);
out('BikeDto', doc.components.schemas['velo.fleet.Bike']);`,
      },
    ],
    nest: '`@ApiProperty({ description, example, deprecated })` on every field, `@ApiOperation({ summary })` and `@ApiTags` on routes.',
  },
  {
    id: 'validators',
    principles: ['single-source'],
    level: 'expert',
    label: 'What the validators say, in the schema',
    summary:
      'A rule is written once, on the field, and both the server and the document read it. Types, validators and pipes describe themselves through their `json-schema` property: `@MinLength(2)` adds `minLength`, `@Min(1) @Max(12)` add `minimum` and `maximum`, a format adds its `format` and `pattern`. A keyword a rule gives wins over the field’s own; the same keyword from two rules goes into `allOf`. Scoped rules go where their part is: `@MinLength.items(2)` into `items`, `.keys(...)` into `propertyNames`, `.values(...)` into `additionalProperties`; the keys of a `Record` are `propertyNames` too (allowed, never required). A rule with no keyword of its own (`@MaxWords(30)`) is listed in `x-leyyo-rules` with its options, a pipe in `x-leyyo-pipes`, so one definition says everything the server does to the value. `@Pii` adds `x-pii`; `@Secret` makes a field `writeOnly` with `format: password`. `schemaOf(type)` of `@leyyo/doc` gives the schema of any type or class, with the classes it uses in `$defs`.',
    examples: [
      {
        id: 'api-docs-validators',
        title: 'Rules, scoped rules, personal data and a secret',
        intro:
          'A sign-up DTO; every keyword below comes from a rule on a field, none is written for the document.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, Pii, Secret } from '@leyyo/core';
import { Max, MaxWords, Min, MinLength } from '@leyyo/rule-validator';
import { schemaOf } from '@leyyo/doc';

const FQN = defineNamespace('velo.accounts');

@Fqn(FQN.of('SignUp'))
class SignUpDto {
  @Pii() @Field('leyyo.core.Email') email!: string;
  @MinLength(2) @Field('leyyo.core.PlainText') name!: string;
  @Min(16) @Max(99) @Field('leyyo.core.Integer') age!: number;
  @MinLength.items(2) @Field('leyyo.core.PlainText[]') cities!: string[];
  @MaxWords(30) @Field('leyyo.core.PlainText | undefined') about?: string;
  @Secret() @MinLength(12) @Field('leyyo.core.PlainText') password!: string;
}

const schema = schemaOf(SignUpDto);
out('schema', schema);`,
      },
    ],
    nest: 'class-validator rules do not reach the Swagger schema: they are written again in `@ApiProperty({ minLength, minimum })`, or read by `class-validator-jsonschema`, which knows only its own decorators.',
  },
  {
    id: 'generics',
    level: 'expert',
    label: 'Generic DTOs',
    summary:
      "A generic DTO declares its type parameters (`@Dto({ params: ['T'] }) class SliceDto<T>`), and a use gives the arguments: `HttpList.type(RentalDto)` for the list answer of the platform, or a type expression by FQN (`velo.rentals.Slice<velo.rentals.Rental>`). The document writes one definition per set of arguments, named after them (`leyyo.http.HttpList_velo.rentals.Rental`), with `T` replaced everywhere it appears, so a client generator gets a real type for each list and never an `any`. Two routes that answer the same `HttpList<RentalDto>` share one definition. For a package author: `contractNames` (a `ContractNames`) is the one place every contract builder of Leyyo (OpenAPI, AsyncAPI, the GraphQL schema) asks for a name; a builder of a contract of its own takes its names in `contractNames.scope('My contract')`, a `ContractNameScope` whose `claim(name, owner)` takes a name for a `ContractOwner` (its `key`, `label` and `from`, the same key twice being one type) and throws the clash, and a class the package makes for an application declares its name with `contractNames.derive(cls, { name, key?, origin })`, a `DerivedName` whose functions read other classes through a `DerivationContext` (`nameOf`, `keyOf`), read again at every naming, never cached.",
    examples: [
      {
        id: 'api-docs-generics',
        title: 'The list of the platform and a generic of your own',
        intro: 'Two routes answer `HttpList<RentalDto>`, a third one `SliceDto<RentalDto>`.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Dto, Field, Fqn, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, HttpList, PageQuery } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('RentalRow'))
class RentalRowDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.Integer') minutes!: number;
}
@Fqn(FQN.of('Slice'))
@Dto({ params: ['T'] })
class SliceDto<T> {
  @Field('T[]') items!: T[];
  @Field('leyyo.core.PlainText | undefined') next?: string;
}
@Fqn(FQN.of('RentalPage'))
class RentalPageQuery extends PageQuery {}

@HttpApi('/rentals')
class RentalListApi {
  @Get() @Input(RentalPageQuery) @Output(HttpList.type(RentalRowDto))
  list(input: RentalPageQuery): Promise<HttpList<RentalRowDto>> {
    return contract(input);
  }
  @Get('/open') @Input(RentalPageQuery) @Output(HttpList.type(RentalRowDto))
  open(input: RentalPageQuery): Promise<HttpList<RentalRowDto>> {
    return contract(input);
  }
  @Get('/feed') @Output('velo.rentals.Slice<velo.rentals.RentalRow>')
  feed(): Promise<SliceDto<RentalRowDto>> {
    return contract();
  }
}
@Controller()
class RentalListController extends RentalListApi {}

const doc = OpenApiProvider.create('lists').openapi({ samples: false }).attach().document([RentalListController]) as Record<string, any>;
const schemas = doc.components.schemas;

out('answer of GET /rentals', doc.paths['/rentals'].get.responses['200'].content['application/json'].schema);
out('definitions', Object.keys(schemas));
out('HttpList of RentalRow', schemas['leyyo.http.HttpList_velo.rentals.RentalRow']);
out('Slice of RentalRow', schemas['velo.rentals.Slice_velo.rentals.RentalRow']);`,
      },
    ],
    nest: 'Generics are lost at run time: a paginated answer needs a hand-written class per type, or `ApiExtraModels` and `getSchemaPath` with `allOf` written for each route.',
  },
  {
    id: 'samples',
    level: 'expert',
    label: 'Samples that never change',
    summary:
      "Every parameter, request body and JSON answer of the OpenAPI document, and every message of the AsyncAPI document, has an `example`, made by `SampleBuilder` of `@leyyo/doc` from the schema: the developer’s `@Example` first, then the samples of the validators and types, then the standard formats (`email`, `uuid`, `date-time`; reserved names such as `example.com` only), then the type within its limits. The value looks random but is seeded with its place, so a document built twice is the same and a diff shows only real changes. `sampleOf(Dto)` gives one in a call, for tests and mock servers, the same on every call; `sampleOf(Dto, { seed: 'random' })` gives new ones, still within the limits and with the `@Example` values.",
    examples: [
      {
        id: 'api-docs-samples',
        title: 'A sample booking for a mock server',
        intro: 'An e-mail, a bounded number and an example; the same values on every call.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { Max, Min } from '@leyyo/rule-validator';
import { Example, sampleOf } from '@leyyo/doc';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('Booking'))
class BookingDto {
  @Field('leyyo.core.Email') email!: string;
  @Min(1) @Max(12) @Field('leyyo.core.Integer') hours!: number;
  @Example('b-17') @Field('leyyo.core.PlainText') bike!: string;
}

const booking = sampleOf(BookingDto);
out('booking', booking);`,
      },
    ],
    nest: 'Examples are written by hand in `@ApiProperty({ example })`; nothing makes them from the rules.',
  },
  {
    id: 'errors',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Errors in the document',
    summary:
      'A route lists the errors it throws with `@Throws(...)`; the document groups them by their status, each with the error body every Leyyo service answers (`leyyo.http.Error`: the error’s name and its params) and the classes that answer with that status. A route with an input also answers 422, the refusal of the validation. So a client knows from the document which errors to tell apart, by name, without reading the service.',
    examples: [
      {
        id: 'api-docs-errors',
        title: 'Two conflicts and a missing record',
        intro: 'The answers of one route.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ErrorDef, Field, Fqn, Input, NotFoundError, Output } from '@leyyo/core';
import { contract, HttpApi, Path, Post, Throws } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.rentals');

@ErrorDef(FQN, { message: 'Bike {{bike}} is taken' })
class BikeTakenError extends ConflictError {}
@ErrorDef(FQN, { message: 'Rental {{rentalId}} is closed' })
class RentalClosedError extends ConflictError {}
@ErrorDef(FQN, { message: 'No rental {{rentalId}}' })
class RentalMissingError extends NotFoundError {}

@Fqn(FQN.of('ExtendRental'))
class ExtendRentalDto {
  @Path() @Field('leyyo.core.PlainText') rentalId!: string;
  @Field('leyyo.core.Integer') hours!: number;
}
@Fqn(FQN.of('RentalTime'))
class RentalTimeDto {
  @Field('leyyo.core.Integer') hours!: number;
}
@HttpApi('/rentals')
class RentalTimeApi {
  @Post('/:rentalId/extend') @Input(ExtendRentalDto) @Output(RentalTimeDto) @Throws(BikeTakenError, RentalClosedError, RentalMissingError)
  extend(input: ExtendRentalDto): Promise<RentalTimeDto> {
    return contract(input);
  }
}
@Controller()
class RentalTimeController extends RentalTimeApi {}

const doc = OpenApiProvider.create('times').attach().document([RentalTimeController]) as Record<string, any>;
const answers = doc.paths['/rentals/{rentalId}/extend'].post.responses;
out('statuses', Object.keys(answers));
out('409', answers['409'].description);
out('error body', doc.components.schemas['leyyo.http.Error']);`,
      },
    ],
    nest: '`@ApiResponse({ status: 409 })` per route by hand; the body is `{ statusCode, message, error }` and tells two conflicts apart only by the message.',
  },
  {
    id: 'cli-hub',
    level: 'guru',
    label: 'Without starting the service, and upstream',
    summary:
      '`leyyo openapi [--out <file>] [--context-path <path>]` and `leyyo asyncapi` write the documents without starting the service: the packages declare the commands in their package.json, and the CLI runs their entry in the project’s folder, which loads the built controllers and builds the document with the code of the server (`--title`, `--version`, `--description` replace the project’s). A CI step writes them for a client generator or a portal; a project without the package is told to add it. In a running cluster, `apiDocHub` of `@leyyo/doc` sends the documents of each service upstream, so a central portal shows every service’s API without each one exposing `/infra`.',
    examples: [],
    nest: 'A script that starts the application to call `SwaggerModule.createDocument` and write the file.',
  },
];
