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
    level: 'build',
    label: 'The OpenAPI document of the routes',
    summary:
      "The routes a service serves are already declared in code: the contract’s method, path, input DTO and output DTO, the errors it throws. `OpenApiProvider` of `@leyyo/doc-openapi` writes the OpenAPI 3.1 document from them, so it never drifts from what runs. Fields of the input become parameters (`path`, `query`, `header`) or the body, as the server reads them; the status follows the server (201 for `POST`, 204 without `@Output`, 200 otherwise, or `@Status`); the DTOs go into `components.schemas` as JSON Schema 2020-12, each named through `contractNames` of `@leyyo/core`, so the same code always gives the same names and a generated client changes only when the code does: a class by its FQN (`velo.fleet.Bike`), a class the framework makes by a name derived from its source (the view of an entity `velo.orders.OrderView`, the inputs of `EntityApi` `velo.orders.OrderCreate`, `OrderReplace`, `OrderPatch` and `OrderClone`, a mapped type `velo.orders.PartialOrderDto`), a class without an FQN by its class name with the warning `leyyo.core.fqn.missing`; two types of one name are the developer error `leyyo.core.contract.name-clash`, naming both, never a `_2`. A union of classes told apart by a field (`variants` of `@leyyo/core`) is `oneOf` its members; when every value of the field is a string (`type: 'car' | 'truck'`), the OpenAPI `discriminator` with its `mapping` comes next to it. The `discriminator` takes string values only, so a union told apart by a boolean (`{ ok: true; body } | { ok: false }`) or a number (`version: 1 | 2`) is `oneOf` alone, each member saying its value with the `const` of that field (since `@leyyo/doc` 2.0.23, `@leyyo/doc-openapi` 2.0.26), and a union told apart by its keys is `oneOf` with each member’s `required`. An input typed by an interface (`create(input: NewRefund)`) is documented from its record in `types.json`, with its body or query and its 422 answer, as the server reads and checks it. `info` comes from `.doc({ title, version, description })`, or the application’s package name and version; `.openapi(...)` adds what Leyyo does not know (servers, security schemes, tags). Its `security` is written to each operation, never to the whole document, because not every route needs it: a route `@Public` opens gets `security: []`, and a route that is open but still reads an optional caller (`@ReadCaller` of `@leyyo/security`, which the security package adds at start) gets `[{}, ...security]`, the OpenAPI way of saying the credentials are optional. Open is decided as the server decides it, from the tags of the decorators, so the document needs no `@leyyo/security` installed. Why from the code: a document is useful only while it matches the code, and every decorator written only for the document is a second copy that drifts. Why an interface as the input is suggested: it lives in the service’s types package, so one interface is what the front end sends and what the server checks, with no class and interface pair to keep in step.",
    examples: [
      {
        id: 'api-docs-openapi',
        title: 'The mobile team asks for the rentals API, and it is already written',
        intro:
          'The mobile team wanted a Swagger file to generate their client. Nobody had to write one: the contract and its controller already say every path, input, answer and error, and the provider reads them. The script prints the parts the mobile lead asked about.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.api.ts
import { defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path, Post } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('Rental'))
class RentalDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  bike!: string;

  @Field('leyyo.core.Integer')
  minutes!: number;
}
@Fqn(FQN.of('RentalId'))
class RentalIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  rentalId!: string;
}
@Fqn(FQN.of('NewRental'))
class NewRentalDto {
  @Field('leyyo.core.PlainText')
  bike!: string;
}

@HttpApi('/rentals')
class RentalApi {
  @Get('/:rentalId')
  @Input(RentalIdDto)
  @Output(RentalDto)
  one(input: RentalIdDto): Promise<RentalDto> {
    return contract(input);
  }

  @Post()
  @Input(NewRentalDto)
  @Output(RentalDto)
  start(input: NewRentalDto): Promise<RentalDto> {
    return contract(input);
  }
}
// src/rentals/rental.controller.ts
@Controller()
class RentalController extends RentalApi {}

// scripts/print-openapi.ts

const openapi = OpenApiProvider.create('rentals').doc({ title: 'Rentals', version: '1.4.0' }).attach();
const doc = openapi.document([RentalController]) as Record<string, any>;

out('info', doc.info);
const startRental = doc.paths['/rentals'].post;
out('startRental.responses', Object.keys(startRental.responses)); // 201 for a POST, 422 since it has an input
out('doc.components.schemas', Object.keys(doc.components.schemas)); // named by FQN, the same on every build`,
      },
    ],
    nest: '`@nestjs/swagger` builds the document when the application runs, from `@ApiProperty` on every field (or a CLI plugin that rewrites the build) and `@ApiResponse` on every route.',
  },
  {
    id: 'asyncapi',
    principles: ['single-source'],
    level: 'build',
    label: 'The AsyncAPI document of the events',
    summary:
      "The events a service sends and reads are declared too: a `@Producer` with `@Publish(topic)`, a `@Listener` with `@OnEvent(topic)`, and the same in the queue, pub/sub, MQTT and WebSocket areas. `AsyncApiProvider` of `@leyyo/doc-asyncapi` writes the AsyncAPI 3.0 document: a channel per topic, a `send` operation per sending method and a `receive` operation per reading one (with its consumer group in `x-leyyo.group`), a message per topic and `dataVersion` with its `@Input` DTO as the payload and the headers the areas write. A union told apart by a field is `oneOf` its members, each saying its value with the `const` of the field, never with OpenAPI’s `discriminator` object: the `discriminator` of the AsyncAPI Schema Object is a property name whose values are schema names, which a value such as `'car'` or `true` is not. Dead letter topics and the platform’s own are left out.",
    examples: [
      {
        id: 'api-docs-asyncapi',
        title: 'Billing wants to know what the rentals service sends',
        intro:
          'The billing team builds its invoices on `rentals.rental-started` and asked for a description of the event instead of a Slack thread. The producer and the listener are already declared, so the AsyncAPI document comes from them, with the consumer group billing reads in.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-events.producer.ts
import { defineNamespace, Field, Fqn, Input } from '@leyyo/core';
import { Listener, OnEvent, Producer, Publish, published, type ProduceOptions } from '@leyyo/broker';
import { AsyncApiProvider } from '@leyyo/doc-asyncapi';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('RentalStarted'))
class RentalStartedDto {
  @Field('leyyo.core.PlainText')
  rentalId!: string;

  @Field('leyyo.core.PlainText')
  bike!: string;
}

@Producer()
class RentalEventsProducer {
  @Publish('rentals.rental-started', { dataVersion: 1 })
  @Input(RentalStartedDto)
  started(data: RentalStartedDto, options?: ProduceOptions): Promise<void> {
    return published(data, options);
  }
}
// src/billing/invoice.listener.ts
@Listener({ purpose: 'billing' })
class InvoiceListener {
  @OnEvent('rentals.rental-started')
  @Input(RentalStartedDto)
  async started(data: RentalStartedDto): Promise<void> {}
}

// scripts/print-asyncapi.ts
const asyncapi = AsyncApiProvider.create('rental-events')
  .doc({ title: 'Rentals events', version: '1.4.0' })
  .asyncapi({ service: 'rentals-service', protocols: { broker: 'kafka' } })
  .attach();
const doc = asyncapi.document([RentalEventsProducer, InvoiceListener]) as Record<string, any>;

out('doc.operations', Object.keys(doc.operations)); // one send, one receive
out('billing', doc.operations['InvoiceListener.started']);

const message = doc.components.messages['rentals.rental-started'];
out('message.headers', Object.keys(message.headers.properties)); // what the broker area writes on every message`,
      },
    ],
    nest: '`@nestjs/microservices` has no AsyncAPI document; community packages read their own decorators at run time.',
  },
  {
    id: 'websocket',
    level: 'scale',
    label: 'The messages of the WebSocket server',
    summary:
      'The `ws` area has one channel, `ws`, at the path of the `ws` provider: an `@OnMessage` type is a `receive` operation. Since 2.0.9 of `@leyyo/doc-asyncapi` the channel also carries the `auth` message, a `receive` with its `reply` (`true`), when a controller has an `@OnAuthenticate` handler (named in `x-leyyo.handlers`); without one the server takes no `auth` message and the document writes none. The plugs of the `ws` provider that give a `catalog` are written on the same channel; Live of `@leyyo/websocket-live` is one: a `receive` per type it takes (`live.http`, `live.subscribe`, `live.unsubscribe`, each with a `reply`), a `send` per topic and notice it sends (`live.rental.record-updated`, `live.resync`). `x-leyyo.plug` names the plug, `x-leyyo.topic` marks a topic clients subscribe to, and the topic’s `permission` and `isolation` are `x-leyyo.permission` and `x-leyyo.isolation`; the payloads are the JSON Schemas of the catalog, with samples like every message. The catalog is read from `plugs` of the provider in the registry (`provider.list()` of `@leyyo/core`), so neither package imports the other. The plugs are given in the application’s setup, so `leyyo asyncapi`, which attaches no provider, writes `auth` and the `@OnMessage` types but not them.',
    examples: [
      {
        id: 'api-docs-websocket',
        title: 'The front-end team asks what the socket sends',
        intro:
          'The front-end team builds the live rental screen and asked which messages the socket takes and which ones it pushes. The rentals socket has Live on: calls go up, `rental.record-updated` comes down to riders of the same tenant, and the document lists them with who may subscribe.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.socket.ts
import { OnAuthenticate, WsController } from '@leyyo/websocket';
import { WsLibProvider } from '@leyyo/websocket-ws';
import { wsLive } from '@leyyo/websocket-live';
import { AsyncApiProvider } from '@leyyo/doc-asyncapi';

@WsController()
class RentalSocket {
  @OnAuthenticate()
  authenticated(): void {}
}

// src/main.ts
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

// scripts/print-asyncapi.ts
const doc = AsyncApiProvider.create('rentals-live').attach().document([RentalSocket]) as Record<string, any>;
out('doc.operations', Object.keys(doc.operations));
out('rentalUpdated', doc.operations['live.rental.record-updated']); // who may subscribe, and per tenant`,
      },
    ],
    nest: 'Nothing reads a gateway’s events; nestjs-asyncapi needs a decorator per message, written a second time.',
  },
  {
    id: 'serving',
    level: 'build',
    label: 'Serving and reading the documents',
    summary:
      '`OpenApiHost` and `AsyncApiHost`, added next to the HTTP server, serve the documents at `/infra/openapi.json` and `/infra/asyncapi.json` below the context path, next to the probes and metrics, so the rule in front of a service that closes `/infra` closes them too. They are served only when `API_DOC_IS_SERVED` is on (by default on a developer machine and in `development`), and every request runs the application’s `http` middleware (authentication, caller checks) like a route. When it is off, a document is still built (`document()`, the hub, the CLI) but no route is added; `API_DOC_IS_SERVED=true` serves them anywhere else, production included, behind the same middleware.\n\n**Which classes.** A document is built at its first request, of the classes of the application the host runs in: `OpenApiHost` documents the `@Controller` classes its container sees, `AsyncApiHost` the senders, readers and WebSocket controllers, never every such class of the process. An application started with its own `classes` (a test’s `testKit.app({ classes })` too) lists them there; a class that is only imported is no longer in the served document, and one on the global container sees every class it imported. By hand, `document()` of either provider takes a list of classes or a container, the global one by default: `document([OrderProducer])`, `document(container)`.\n\n**Lazy controllers.** The served OpenAPI document describes the lazy controllers too (`@Lazy() @Controller`, mounted from their records; the HTTP server page): their classes exist only once loaded, so before it builds, `OpenApiHost` loads every lazy controller not loaded yet (`httpServer.loadLazy()`), and the first request of the document pays for their loads. A controller that fails to load is left out and logged by the server (`a lazy controller could not be loaded`); that request is still answered, without it, but the build is not kept, so the next request loads and builds again until every controller loads. `document()`, `leyyo openapi` and the hub’s declaration (`apiDocHub`) load nothing and describe the lazy classes loaded by then (all of them with `LEYYO_LAZY=off`); the AsyncAPI document does not load lazy listeners, workers or subscribers yet and describes only those loaded when it is built.\n\n**Naming, pages and files.** The documents served are named by `/llms.txt` and `/.well-known/api-catalog` at the root of the host when the service has `@leyyo/app-web` (/host-root-files/); one only built is never named. `@leyyo/doc-swagger-ui` and `@leyyo/doc-asyncapi-ui` show them as pages (`/infra/openapi`, `/infra/asyncapi`). `leyyo openapi` and `leyyo asyncapi` write the same documents to a file without starting the service, for a CI step or a client generator. Why off by default outside development: before, the documents were served in every environment and ran no middleware (a breaking change of the security defaults of `@leyyo/doc`).\n\n**The viewer files.** The viewer pages serve the files of the package that draws them (swagger-ui-dist, the AsyncAPI web component), found with `apiDocServing.installedFile(name, from, file)`: it asks the asset source of `packageAssets` where the package is installed, so the same viewer reads `node_modules` on Node.js and the bundle on an edge runtime (see /edge-runtimes/). For the bundle, each viewer package names its files in `leyyo.bundleFiles` of its package.json, so `leyyo-build assets <file> --module` of the application includes them. A viewer package without its drawing package fails at start with the developer error `leyyo.doc.viewer.not-installed` (install it next to the viewer); a file missing from an installed version, or from a bundle, is `leyyo.doc.viewer.missing-file` at its first request.',
    examples: [
      {
        id: 'api-docs-serving',
        title: 'Open the document on a developer machine, and nowhere else by accident',
        intro:
          'A new developer asked where the Swagger page is. On a laptop it is at `/infra/openapi.json`, behind the same middleware as every route; in production it stays off unless the config turns it on. `request` stands for a browser or curl calling the running service, and the config is given by the hidden test application.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { defineNamespace, Field, Fqn, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Controller, HttpServerHost } from '@leyyo/server';
import { OpenApiHost, OpenApiProvider } from '@leyyo/doc-openapi';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('Health'))
class HealthDto {
  @Field('leyyo.core.PlainText')
  status!: string;
}
// src/status/status.controller.ts
@Controller({ path: '/status' })
class StatusController {
  @Get()
  @Output(HealthDto)
  status(): HealthDto {
    return Object.assign(new HealthDto(), { status: 'up' });
  }
}

// OpenApiHost sits next to the HTTP server; .env.development: API_DOC_IS_SERVED=true
// main.ts calls this at startup
const attachDocs = () => void OpenApiProvider.create().doc({ title: 'Rentals', version: '1.4.0' }).attach();
// hide-start
const app = await testKit.app({
  classes: [HttpServerHost, OpenApiHost, StatusController],
  config: { API_DOC_IS_SERVED: 'true' },
  setup: attachDocs,
});
const request = async (path: string) => {
  const answer = await app.inject({ method: 'GET', path });
  const body = answer.body as Record<string, any>;
  return { status: answer.status, info: body.info, paths: Object.keys(body.paths) };
};
// hide-end

const answer = await request('/infra/openapi.json');
out('answer', answer);
await app.stop(); // hide`,
      },
    ],
    nest: '`SwaggerModule.setup(path, app, document)` serves the document and its UI on a path of its own, outside the application’s guards unless they are added.',
  },
  {
    id: 'decorators',
    level: 'scale',
    label: 'The doc decorators',
    summary:
      'What a type, a validator or `@Pii` already says reaches the document by itself; the doc decorators of `@leyyo/doc` add only what code cannot say: `@Description` and `@Example` on a DTO or a field, `@Summary` and `@Tag` on a route or a contract. They describe and never change what runs, so removing one changes the document and nothing else.\n\n**Routes made by code.** Code that makes routes and must not depend on `@leyyo/doc` (the routes of `@leyyo/entity-http`) describes them with `@RouteDoc({ summary, description, params, leyyo })` of `@leyyo/common-http`: `summary` and `description` become the operation’s (`@Summary` and `@Description` of `@leyyo/doc` win over them), `params` gives the `description` of each parameter by the name of its input field, and `leyyo` is merged into the operation’s `x-leyyo`; `GET .../lookup-nodes` of an entity carries `x-leyyo.lookupTree` with the entity’s FQN this way. `routesOf` gives it as `route.doc`. It describes only: nothing that runs reads it.\n\n**Deprecated routes.** A route deprecated with `@Deprecated` of `@leyyo/core` (the deprecating an API page, /deprecating-an-api/) is `deprecated: true` in the document too, the method’s deprecation winning over the class’s and a controller not taking its contract’s class-wide one; with `deprecatedAt` or `sunset`, every response of the operation, its errors included, describes the headers the server sends with it (`Deprecation` of RFC 9745, `Sunset` of RFC 8594, `Link` with `rel="successor-version"` of RFC 8288), each a `string` with its value as `example`, and only those it sends: a deprecation by versions only is `deprecated: true` with no header.\n\n**Moving to the decorator of core.** `@Deprecated(reason?)` of `@leyyo/doc` is deprecated itself: since 2.0.17, removed in 3.0, in favour of core’s. Until 3.0 it still marks what it decorates; its first use in a process is the developer warning `leyyo.core.deprecated.used` (`leyyo.doc.Deprecated is deprecated since 2.0.17 and removed in 3.0; use @Deprecated of @leyyo/core`), `deprecations.list()` lists it as `leyyo.doc.Deprecated`, and TypeScript and `@typescript-eslint/no-deprecated` mark every use. On a route, a plain `import { Deprecated } from \'@leyyo/core\'` replaces it, with `since` and `removeIn` (`use`, `deprecatedAt` and `sunset` for the headers); only a file that keeps both for a while imports one under another name.\n\n**Schemas, messages and values.** Core’s marks DTO schemas too: a DTO class or a field (declared on it or a parent) marked `@Deprecated` of `@leyyo/core` is `deprecated: true` in its schema, and core’s also warns when an input carries the field, so it replaces doc’s there as well. In the AsyncAPI document a sending or reading method or an `@OnMessage` handler marked `@Deprecated` (its own mark, not its class’s) makes its operations `deprecated: true`. A deprecated value of a literal or an enum (`defineLiteral(Items, fqn, { deprecated: { value: { since, removeIn, use? } } })`, `defineEnum` the same) keeps every value in its `enum` and lists the deprecated ones next to it in `x-deprecated-values` (in the order of the values), with a line in the description that viewers show (`Deprecated values: "legacy-hold" (since 2.4, removed in 3.0; use on-hold)`), since JSON Schema has `deprecated` only for a whole schema; samples never pick such a value unless only such values are left.\n\n**Versions.** The versions of one method and path (`@Version(n)`) are one operation, `deprecated: true` only when every version is: when only some are, `x-leyyo.versions` marks them and a line of the description names them, and a deprecation header that only some versions send says so in its description (`sent by version 1 only`) and gives each version’s value as an example of its own.',
    examples: [
      {
        id: 'api-docs-decorators',
        title: 'Words for the client developers, without changing what runs',
        intro:
          'The partner developers kept asking what `station` means and whether `dock` still matters. The types already say the shape; the doc decorators add the words, and only the document changes. `dock` is deprecated with core’s `@Deprecated`, which warns when an input carries it and marks its schema `deprecated: true`.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.dto.ts
import { defineNamespace, Deprecated, Field, Fqn, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, Path } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { Description, Example, Summary, Tag } from '@leyyo/doc';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.fleet');

@Fqn(FQN.of('Bike'))
@Description('A bike of the fleet')
class BikeDto {
  @Example('b-17')
  @Field('leyyo.core.PlainText')
  id!: string;

  @Description('Where it was last locked')
  @Example('Kadıköy pier')
  @Field('leyyo.core.PlainText')
  station!: string;

  @Deprecated({ since: '2.4', removeIn: '3.0', use: 'station' })
  @Field('leyyo.core.PlainText | undefined')
  dock?: string; // deprecated: true; warns on an input that carries it
}
@Fqn(FQN.of('BikeId'))
class BikeIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
// src/fleet/bike.api.ts
@HttpApi('/bikes')
@Tag('fleet')
class BikeApi {
  @Get('/:bikeId')
  @Summary('One bike')
  @Input(BikeIdDto)
  @Output(BikeDto)
  one(input: BikeIdDto): Promise<BikeDto> {
    return contract(input);
  }
}
@Controller()
class BikeController extends BikeApi {}

// scripts/print-openapi.ts
const doc = OpenApiProvider.create('fleet').attach().document([BikeController]) as Record<string, any>;
const getBike = doc.paths['/bikes/{bikeId}'].get;
out('getBike.summary', getBike.summary);
out('getBike.tags', getBike.tags);
out('getBike.operationId', getBike.operationId); // the controller and its method, for generated clients
out('bike', doc.components.schemas['velo.fleet.Bike']);`,
      },
      {
        id: 'api-docs-deprecated-route',
        title: 'A route on its way out, in the document',
        intro:
          'The first bikes route goes away on 1 June 2027, and `/v2/bikes` replaces it. The route is deprecated with `@Deprecated` of `@leyyo/core`, a plain import; the document marks the operation and describes the headers of every answer.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Deprecated, Field, Fqn, Input, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.fleet');

@Fqn(FQN.of('BikeV1Id'))
class BikeV1IdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@Controller({ path: '/v1/bikes' })
class BikesV1Controller {
  @Get('/:bikeId')
  @Deprecated({ since: '2.4', removeIn: '3.0', use: '/v2/bikes', deprecatedAt: '2026-12-01', sunset: '2027-06-01' })
  @Input(BikeV1IdDto)
  @Output('string')
  one(input: BikeV1IdDto): string {
    return input.bikeId;
  }
}

const doc = OpenApiProvider.create('fleet-v1').attach().document([BikesV1Controller]) as Record<string, any>;
const getBike = doc.paths['/v1/bikes/{bikeId}'].get;
out('deprecated', getBike.deprecated);
out('responses with the headers', Object.keys(getBike.responses).filter((status) => getBike.responses[status].headers?.Deprecation !== undefined));
out('the headers of 200', getBike.responses['200'].headers);`,
      },
    ],
    nest: '`@ApiProperty({ description, example, deprecated })` on every field, `@ApiOperation({ summary })` and `@ApiTags` on routes.',
  },
  {
    id: 'own-widget',
    level: 'extend',
    principles: ['solid-o'],
    label: 'A widget of your own in the UI descriptor',
    summary:
      "`@Widget` names the box a front end draws for a field (`x-leyyo.widget` in the schema, `UiProperty.widget` in the UI descriptor). Since `@leyyo/doc` 2.0.66 an application adds its own: register it once with the keys of the options it reads, and name it like any other:\n\n```ts\n// src/shop/widgets.ts, imported by the files of the DTOs: @Widget checks the name at once\nwidgetTypes.define('acme.rating', ['max', 'icon']);\n\n// src/shop/review.dto.ts\nimport './widgets.ts';\n\nclass ReviewDto {\n  @Widget({ type: 'acme.rating', options: { max: 5 } })\n  @Field('number')\n  score!: number;\n}\n```\n\n- The name has your namespace, a dot and a kebab-case name (`CustomWidgetType` of `@leyyo/doc-types` 2.0.17), so it never meets a widget leyyo adds later. `WidgetName` is either kind.\n- `leyyo.doc.invalid-widget` stops the start on a name without a namespace, one of the namespace `leyyo`, a name nobody defined, another option key, and a second definition with other options. A rule that names an unknown widget in `x-leyyo.widgets` is refused too; it was ignored before.\n- `typeWidgets.define`, the `x-leyyo.widgets` of a rule and an overlay take it too.\n- Leyyo carries the name and the options; the front end draws the box. The descriptor gives `fallbackWidget`, always a widget of leyyo and without the options, for a front end that does not know the new one.",
    examples: [],
    nest: 'No UI descriptor: a front end that draws forms from the OpenAPI document reads an `x-` extension of your own and agrees on its names by hand.',
  },
  {
    id: 'validators',
    principles: ['single-source'],
    level: 'scale',
    label: 'What the validators say, in the schema',
    summary:
      "A rule is written once, on the field, and both the server and the document read it. Types, validators and pipes describe themselves through their `json-schema` property: `@MinLength(2)` adds `minLength`, `@Min(1) @Max(12)` add `minimum` and `maximum`, a format adds its `format` and `pattern`. A keyword a rule gives wins over the field’s own; the same keyword from two rules goes into `allOf`. Scoped rules go where their part is: `@MinLength.items(2)` into `items`, `.keys(...)` into `propertyNames`, `.values(...)` into `additionalProperties`; the keys of a `Record` are `propertyNames` too (allowed, never required). A rule with no keyword of its own (`@MaxWords(30)`) is listed in `x-leyyo.rules` with its options, a pipe in `x-leyyo.pipes`, so one definition says everything the server does to the value. `@Pii` adds `x-pii`; `@Secret` makes a field `writeOnly` with `format: password`. `schemaOf(type)` of `@leyyo/doc` gives the schema of any type or class, with the classes it uses in `$defs`. A field that holds the state of a machine (an order `draft`, `placed`, `shipped`) shows the moves too: a validator that gives the property `state-machine` (`{ name, definition }`; `IsState` of `@leyyo/flow-fsm` does) keeps the field’s `enum` and adds only the machine’s name, `x-leyyo.stateMachine: 'velo.orders.OrderState'`; the machine is written once, keyed by its name, under `components` as `x-leyyo.stateMachines` in the OpenAPI and the AsyncAPI documents, and at the root of a plain schema of `schemaOf`. A machine met only in an answer is written too; a document without machines has no such block, and the AsyncAPI document stays valid for the AsyncAPI parser. Two different machines under one name are the developer error `leyyo.core.contract.name-clash`, as two types are. It is information, not validation: the document shows the possible moves, while guards decide at run time which are allowed now. The state machines page builds such a document and shows both parts of it (its example on the partner app).\n\n**One side or both.** `schemaOf(type)` gives the input side; `schemaOf(type, { direction: 'output' })` the side of the answers, and `{ keepOtherSide: true }` keeps the fields of both in one schema, marked `readOnly` and `writeOnly`, for a reader that wants one schema per class. `leyyo sync schema --out <file>` writes that form for every exported DTO and entity of the project as one JSON object by FQN (`{ kind, schema }` each), and without `--out` registers them with a server.",
    examples: [
      {
        id: 'api-docs-validators',
        title: 'The sign-up rules the app team used to copy by hand',
        intro:
          'The app team kept the sign-up form’s rules in their own code, and when the minimum age changed on the server the form kept the old one for a week. Now they read the rules from the schema: every keyword below comes from a rule on a field, none was written for the document.',
        kind: 'run',
        logs: false,
        code: `// src/accounts/sign-up.dto.ts
import { defineNamespace, Field, Fqn, Pii, Secret } from '@leyyo/core';
import { Max, MaxWords, Min, MinLength } from '@leyyo/rule-validator';
import { schemaOf } from '@leyyo/doc';

const FQN = defineNamespace('velo.accounts');

@Fqn(FQN.of('SignUp'))
class SignUpDto {
  @Pii()
  @Field('leyyo.core.Email')
  email!: string;

  @MinLength(2)
  @Field('leyyo.core.PlainText')
  name!: string;

  @Min(16)
  @Max(99)
  @Field('leyyo.core.Integer')
  age!: number;

  @MinLength.items(2)
  @Field('leyyo.core.PlainText[]')
  cities!: string[];

  @MaxWords(30)
  @Field('leyyo.core.PlainText | undefined')
  about?: string;

  @Secret()
  @MinLength(12)
  @Field('leyyo.core.PlainText')
  password!: string;
}

// scripts/print-sign-up-schema.ts
const schema = schemaOf(SignUpDto); // the classes it uses go into $defs
out('schema', schema);`,
      },
    ],
    nest: 'class-validator rules do not reach the Swagger schema: they are written again in `@ApiProperty({ minLength, minimum })`, or read by `class-validator-jsonschema`, which knows only its own decorators.',
  },
  {
    id: 'generics',
    level: 'scale',
    label: 'Generic DTOs',
    summary:
      "A generic DTO declares its type parameters (`@Dto({ params: ['T'] }) class SliceDto<T>`), and a use gives the arguments: `HttpList.type(RentalDto)` for the list answer of the platform, or a type expression by FQN (`velo.rentals.Slice<velo.rentals.Rental>`). The document writes one definition per set of arguments, named after them (`leyyo.http.HttpList_velo.rentals.Rental`), with `T` replaced everywhere it appears, so a client generator gets a real type for each list and never an `any`. Two routes that answer the same `HttpList<RentalDto>` share one definition. For a package author: `contractNames` (a `ContractNames`) is the one place every contract builder of Leyyo (OpenAPI, AsyncAPI, the GraphQL schema) asks for a name; a builder of a contract of its own takes its names in `contractNames.scope('My contract')`, a `ContractNameScope` whose `claim(name, owner)` takes a name for a `ContractOwner` (its `key`, `label` and `from`, the same key twice being one type) and throws the clash, and a class the package makes for an application declares its name with `contractNames.derive(cls, { name, key?, origin })`, a `DerivedName` whose functions read other classes through a `DerivationContext` (`nameOf`, `keyOf`), read again at every naming, never cached.",
    examples: [
      {
        id: 'api-docs-generics',
        title: 'A real type for every list, not an any',
        intro:
          'The client generator turned every paged answer into `any`, and the app crashed on a renamed field nobody noticed. With the arguments of a generic written at the route, each list gets a definition of its own.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-list.api.ts
import { defineNamespace, Dto, Field, Fqn, Input, Output } from '@leyyo/core';
import { contract, Get, HttpApi, HttpList, PageQuery } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('RentalRow'))
class RentalRowDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Integer')
  minutes!: number;
}
@Fqn(FQN.of('Slice'))
@Dto({ params: ['T'] })
class SliceDto<T> {
  @Field('T[]')
  items!: T[];

  @Field('leyyo.core.PlainText | undefined')
  next?: string;
}
@Fqn(FQN.of('RentalPage'))
class RentalPageQuery extends PageQuery {}

@HttpApi('/rentals')
class RentalListApi {
  @Get()
  @Input(RentalPageQuery)
  @Output(HttpList.type(RentalRowDto))
  list(input: RentalPageQuery): Promise<HttpList<RentalRowDto>> {
    return contract(input);
  }

  @Get('/open')
  @Input(RentalPageQuery)
  @Output(HttpList.type(RentalRowDto))
  open(input: RentalPageQuery): Promise<HttpList<RentalRowDto>> {
    return contract(input);
  }

  @Get('/feed')
  @Output('velo.rentals.Slice<velo.rentals.RentalRow>')
  feed(): Promise<SliceDto<RentalRowDto>> {
    return contract();
  }
}
@Controller()
class RentalListController extends RentalListApi {}

// scripts/print-openapi.ts
const doc = OpenApiProvider.create('lists').openapi({ samples: false }).attach().document([RentalListController]) as Record<string, any>;
const schemas = doc.components.schemas;

out('schemas', Object.keys(schemas)); // /rentals and /rentals/open share one HttpList of RentalRow
out('rentalList', schemas['leyyo.http.HttpList_velo.rentals.RentalRow']);
out('rentalSlice', schemas['velo.rentals.Slice_velo.rentals.RentalRow']);`,
      },
    ],
    nest: 'Generics are lost at run time: a paginated answer needs a hand-written class per type, or `ApiExtraModels` and `getSchemaPath` with `allOf` written for each route.',
  },
  {
    id: 'samples',
    level: 'scale',
    label: 'Samples that never change',
    summary:
      "Every parameter, request body and JSON answer of the OpenAPI document, and every message of the AsyncAPI document, has an `example`, made by `SampleBuilder` of `@leyyo/doc` from the schema: the developer’s `@Example` first, then the samples of the validators and types, then the standard formats (`email`, `uuid`, `date-time`; reserved names such as `example.com` only), then the type within its limits. The value looks random but is seeded with its place, so a document built twice is the same and a diff shows only real changes. `sampleOf(Dto)` gives one in a call, for tests and mock servers, the same on every call; `sampleOf(Dto, { seed: 'random' })` gives new ones, still within the limits and with the `@Example` values.",
    examples: [
      {
        id: 'api-docs-samples',
        title: 'A mock server that answers the same booking every time',
        intro:
          'The app team runs a mock server in their screenshot tests, and random samples made every screenshot differ. `sampleOf` builds a booking within the rules of each field, the same on every call.',
        kind: 'run',
        logs: false,
        code: `// mocks/booking.mock.ts
import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { Max, Min } from '@leyyo/rule-validator';
import { Example, sampleOf } from '@leyyo/doc';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN.of('Booking'))
class BookingDto {
  @Field('leyyo.core.Email')
  email!: string;

  @Min(1)
  @Max(12)
  @Field('leyyo.core.Integer')
  hours!: number;

  @Example('b-17')
  @Field('leyyo.core.PlainText')
  bike!: string;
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
    level: 'scale',
    label: 'Errors in the document',
    summary:
      'A route lists the errors it throws with `@Throws(...)`; the document groups them by their status. Every error class is a schema of its own, named by its FQN as the wire names it (`velo.rentals.BikeTakenError`): the body every Leyyo service answers (`leyyo.http.Error`: the error’s name, message and params) with its `name` fixed to that FQN. When several errors share a status, the status answers `oneOf` their schemas with a `discriminator` on `name`, the field every error body carries, so a generated client gets one type per error and a switch on `name` instead of one shapeless body. A route with an input also answers 422 (`leyyo.core.ValidationError`), a versioned route 406 (`leyyo.http.UnacceptableVersionError`) and, with a body, 415 (`leyyo.http.UnsupportedVersionError`). The schema names come from `contractNames` like every DTO’s and are claimed in the same name scope, so an error never clashes silently with a DTO; a class without an FQN is named by its class name with the warning `leyyo.core.fqn.missing`. Why one schema per error: leyyo tells errors apart by class, never by a code, so the document says the same. This changed on 2026-11-27 (doc-openapi 2.0.15): before, every status pointed to the shared `leyyo.http.Error`; a code generator that ran on the old document now writes new types, one per error, so regenerate the clients once.',
    examples: [
      {
        id: 'api-docs-errors',
        title: 'Tell the app which conflicts to expect',
        intro:
          'The app showed “Something went wrong” for every 409, because nobody knew a taken bike and a closed rental were both conflicts. `@Throws` puts each error the route throws into the document, by status and by name.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-time.api.ts
import { ConflictError, defineNamespace, ErrorDef, Field, Fqn, Input, NotFoundError, Output } from '@leyyo/core';
import { contract, HttpApi, Path, Post, Throws } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { OpenApiProvider } from '@leyyo/doc-openapi';

const FQN = defineNamespace('velo.rentals');

// Each message is the default text; errorI18n answers it in the caller's locale (see /error-classes/)
@ErrorDef(FQN, { message: 'Bike {{bike}} is taken' })
class BikeTakenError extends ConflictError {}
@ErrorDef(FQN, { message: 'Rental {{rentalId}} is closed' })
class RentalClosedError extends ConflictError {}
@ErrorDef(FQN, { message: 'No rental {{rentalId}}' })
class RentalMissingError extends NotFoundError {}

@Fqn(FQN.of('ExtendRental'))
class ExtendRentalDto {
  @Path()
  @Field('leyyo.core.PlainText')
  rentalId!: string;

  @Field('leyyo.core.Integer')
  hours!: number;
}
@Fqn(FQN.of('RentalTime'))
class RentalTimeDto {
  @Field('leyyo.core.Integer')
  hours!: number;
}
@HttpApi('/rentals')
class RentalTimeApi {
  @Post('/:rentalId/extend')
  @Input(ExtendRentalDto)
  @Output(RentalTimeDto)
  @Throws(BikeTakenError, RentalClosedError, RentalMissingError)
  extend(input: ExtendRentalDto): Promise<RentalTimeDto> {
    return contract(input);
  }
}
@Controller()
class RentalTimeController extends RentalTimeApi {}

// scripts/print-openapi.ts
const doc = OpenApiProvider.create('times').attach().document([RentalTimeController]) as Record<string, any>;
const answers = doc.paths['/rentals/{rentalId}/extend'].post.responses;
out('answers', Object.keys(answers)); // 422 too: the route has an input
out('conflicts', answers['409'].description);

// two errors share 409: the app switches on \`name\`, and the document says which names to expect
const conflict = answers['409'].content['application/json'].schema;
out('conflict', conflict);
out('bikeTaken', doc.components.schemas['velo.rentals.BikeTakenError']);`,
      },
    ],
    nest: '`@ApiResponse({ status: 409 })` per route by hand; the body is `{ statusCode, message, error }` and tells two conflicts apart only by the message.',
  },
  {
    id: 'cli-hub',
    level: 'extend',
    label: 'Without starting the service, and upstream',
    summary:
      '`leyyo openapi [--out <file>] [--context-path <path>]` and `leyyo asyncapi` write the documents without starting the service: the packages declare the commands in their package.json, and the CLI runs their entry in the project’s folder, which loads the built controllers and builds the document with the code of the server (`--title`, `--version`, `--description` replace the project’s). A CI step writes them for a client generator or a portal; a project without the package is told to add it. In a running cluster, `apiDocHub` of `@leyyo/doc` sends the documents of each service upstream, so a central portal shows every service’s API without each one exposing `/infra`.',
    examples: [],
    nest: 'A script that starts the application to call `SwaggerModule.createDocument` and write the file.',
  },
];
