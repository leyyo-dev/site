/**
 * The gRPC page (`/grpc/`): `@leyyo/grpc` and the workspaces of leyyo/grpc-mono (`@leyyo/grpc-grpcjs`,
 * `@leyyo/grpc-connect`, `@leyyo/grpc-web`). The examples run as they are shown, one process each
 * (`node commands/examples.cjs grpc`, `isolate`): a server of a provider listens on a free port of
 * 127.0.0.1 and a client of the same process calls it, so the wire is real. Their outputs go into
 * `grpc.generated.json`; they never show a port, a time or a duration. What needs code generated
 * by `buf generate`, a cluster or a browser is shown as code.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const GRPC_SECTIONS: readonly PiiSink[] = [
  {
    id: 'first-service',
    level: 'build',
    principles: ['convention-over-configuration', 'single-source'],
    label: 'A first service',
    summary:
      'A service is a contract and a controller. The contract is a class with `@GrpcApi(fullName, { numbers })` whose methods are `@Rpc()` with an `@Input` and an `@Output` DTO, the same DTOs an HTTP route takes; its bodies are `rpcContract(input)`, which never runs. The controller extends it with `@GrpcController(BikeApi)` and overrides the methods. One provider of each area is attached at the start (`ConnectServerProvider` or `GrpcJsServerProvider`, `ConnectClientProvider` or `GrpcJsClientProvider`); `GrpcServerHost` mounts the controllers when the application gets ready and listens once the checks of the start passed (`@OnServe`), on a port of its own (50052 by default), as gRPC needs HTTP/2 and the HTTP server runs on HTTP/1.1. A `GrpcClient` calls it by name. In a handler, `ctx.get(GRPC_CALL)` is the running call (service, method, path, metadata, peer, deadline, signal) and the rule set `grpcCall` holds its call fields (`service`, `method`, `type`, and `status` once it ended).',
    examples: [
      {
        id: 'grpc-first-service',
        title: 'The billing service asks the fleet for a bike',
        intro:
          'Billing needs a bike’s hourly price from the fleet service, and the fleet team also serves a Go service that reads the same data, so the wire contract is a `.proto` both can use. Here the contract is a class with `@GrpcApi` and its DTOs; the controller extends it, and the billing client calls the same class. Why a `.proto` at all and why from the DTOs: services may be called from other languages, so the wire contract is always a `.proto`, and writing it from the DTOs keeps one source of truth for HTTP, GraphQL and gRPC. The field numbers come from a numbers module (see “Field numbers that never change”). In an app `GrpcServerHost` mounts and listens when it gets ready (hidden here); both ends run in one process.',
        kind: 'run',
        logs: false,
        code: `// src/bikes/bike.api.ts
import { Field, Input, Output } from '@leyyo/core';
import type { HandlerContext } from '@leyyo/core';
import { GRPC_CALL, GrpcApi, GrpcClient, GrpcController, grpcCall, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class BikeIdDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

class BikeDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  model!: string;

  @Field('number')
  perHourEur!: number;
}

// The numbers module the package's test writes (see "Field numbers that never change").
const bikeServiceNumbers: ProtoNumbers = {
  messages: {
    BikeIdDto: { numbers: { bikeId: 1 }, reserved: [] },
    BikeDto: { numbers: { id: 1, model: 2, perHourEur: 3 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.rental.v1.BikeService', { numbers: bikeServiceNumbers })
class BikeApi {
  @Rpc()
  @Input(BikeIdDto)
  @Output(BikeDto)
  getBike(input: BikeIdDto): Promise<BikeDto> {
    return rpcContract(input);
  }
}

@GrpcController(BikeApi)
class BikeGrpc extends BikeApi {
  override async getBike(input: BikeIdDto, ctx?: HandlerContext): Promise<BikeDto> {
    const call = ctx?.get(GRPC_CALL);
    out('path', call?.path);
    out('client-name', call?.metadata['client-name']);
    out('call', \`\${grpcCall.type} \${grpcCall.service}/\${grpcCall.method}\`);
    return Object.assign(new BikeDto(), { id: input.bikeId, model: 'city', perHourEur: 4 });
  }
}

// src/main.ts: one provider of each area
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();

grpcServer.mount({ controllers: [BikeGrpc] }); // hide
const address = await grpcServer.listen(); // hide
out('served', grpcServer.paths);

// src/billing/bikes.client.ts
const bikes = GrpcClient.create('bikes')
  .contract(BikeApi)
  .target(\`127.0.0.1:\${address?.port}\`)
  .options({ metadata: { 'client-name': 'billing' } })
  .attach();
const bike = await bikes.asContract(BikeApi).getBike(Object.assign(new BikeIdDto(), { bikeId: 'b-17' }));
out('bike', bike);

bikes.close(); // hide
await grpcServer.close(); // hide`,
      },
    ],
    nest: 'The gRPC transport of `@nestjs/microservices` runs as a hybrid application on a port of its own and loads a hand-written `.proto` at run time; `@GrpcMethod` handlers get guards and pipes, but in another execution context (`switchToRpc()`), so guards written for HTTP need a second branch and the correlation id is read from `Metadata` by hand.',
  },
  {
    id: 'code-first',
    level: 'build',
    principles: ['single-source'],
    label: 'Code first: the .proto from the DTOs',
    summary:
      "Services may be called from other languages, so the wire contract is always a `.proto`. A code-first contract writes it from its DTOs: `grpcContract.files(BikeApi, numbers)` gives the `.proto` (`protoPath`, under the package's `proto/`) and the numbers module (`numbersPath`, `numbersName`). Types map to what proto3 says without surprises: `text` → `string`, `number` → `double`, `integer` and `bigint` → `int64`, `boolean` → `bool`, `date` → `google.protobuf.Timestamp`, a DTO → a message, a literal or an enum → an enum with `{NAME}_UNSPECIFIED = 0`, `List<T>` → `repeated`, `Map<text, T>` → `map<string, T>`, `T | undefined` → `optional`. Field names become snake_case, method names PascalCase. Anything else (a tuple, a mixed union, a generic DTO) is the developer error `leyyo.grpc.contract.unsupported-type`. `@Description` and `@Summary` of leyyo/doc-mono become the comments buf's `COMMENT_*` lint rules ask for.",
    examples: [
      {
        id: 'grpc-code-first',
        title: 'The .proto of a rental contract',
        intro:
          'The analytics team writes Python and asked for the `.proto` of the rentals service. It is written from the DTOs, never by hand. A first run without numbers writes the numbers module with the next free number of every field and value, which then keeps them for ever.',
        kind: 'run',
        logs: false,
        code: `// packages/rentals-types/src/rental.api.ts
import { defineLiteral, defineNamespace, Field, Fqn, Input, Output } from '@leyyo/core';
import { GrpcApi, grpcContract, Rpc, rpcContract } from '@leyyo/grpc';

const FQN = defineNamespace('velo.rental');

// leyyo-define:literal
const ITEMS = ['city', 'cargo', 'e-bike'] as const;
type BikeKind = (typeof ITEMS)[number];
const BikeKindItems: readonly [BikeKind, ...BikeKind[]] = ITEMS;
defineLiteral([...BikeKindItems], FQN.of('BikeKind'));

@Fqn(FQN)
class StopDto {
  @Field('leyyo.core.PlainText')
  stationId!: string;

  @Field('date')
  at!: Date;
}

class RentalIdDto {
  @Field('leyyo.core.Integer')
  rentalId!: number;
}

class RentalDto {
  @Field('leyyo.core.Integer')
  id!: number;

  @Field('velo.rental.BikeKind')
  kind!: BikeKind;

  @Field('number')
  priceEur!: number;

  @Field('boolean')
  isOpen!: boolean;

  @Field('date')
  startedAt!: Date;

  @Field('List<velo.rental.StopDto>')
  stops!: StopDto[];

  @Field('Map<leyyo.core.PlainText, leyyo.core.PlainText>')
  labels!: Record<string, string>;

  @Field('leyyo.core.PlainText | undefined')
  voucher?: string;
}

@GrpcApi('velo.rental.v1.RentalService')
class RentalApi {
  @Rpc()
  @Input(RentalIdDto)
  @Output(RentalDto)
  getRental(input: RentalIdDto): Promise<RentalDto> {
    return rpcContract(input);
  }

  @Rpc({ stream: 'server' })
  @Input(RentalIdDto)
  @Output(StopDto)
  watchStops(input: RentalIdDto): AsyncIterable<StopDto> {
    return rpcContract(input);
  }
}

const files = grpcContract.files(RentalApi);
out('protoPath', files.protoPath);
out('numbersPath', files.numbersPath);
out('numbersName', files.numbersName);
out('the .proto', files.proto.split('\\n'));
out('the numbers module', files.numbers.split('\\n').slice(0, 12));`,
      },
    ],
    nest: 'Nest is proto first only: the `.proto` is written by hand and loaded at run time, and its TypeScript types come from a community generator (ts-proto) or are written by hand again; there is no way to start from classes.',
  },
  {
    id: 'proto-first',
    level: 'build',
    label: 'Proto first: a generated service',
    summary:
      "When the `.proto` comes first (another team owns it, or it is shared with other languages), the code is generated from it with `buf generate` and `protoc-gen-es` (protobuf-es v2): plain TypeScript types and the descriptors `GenService` and `GenMessage`. `@leyyo/grpc` builds on these descriptors only, on both providers: no `@grpc/proto-loader`, no `grpc-tools`. `@bufbuild/protobuf` is a peer dependency, installed once for the generated code and for the packages. `@GrpcController(BikeService)` takes the generated service and `@GrpcMethod('getBike')` names a method as the service has it (lowerCamelCase for `rpc GetBike`); a handler takes the request message and returns the answer or its init shape (`MessageInitShape<typeof BikeSchema>`). A method of the service without a handler is answered `UNIMPLEMENTED`; a `@GrpcMethod` name the service does not have stops the start (`leyyo.grpc.unknown-method`), as do a name that is not lowerCamelCase (`leyyo.grpc.invalid-method`), a method served twice (`leyyo.grpc.duplicate-method`) and a schema or a string given to `@GrpcController` (`leyyo.grpc.invalid-service`).",
    examples: [
      {
        id: 'grpc-proto-first',
        title: 'A service the other team designed, proto first',
        intro:
          'The payments team owns its `.proto` and generates code for three languages. Velo’s side generates TypeScript from it with `buf generate` and `protoc-gen-es`, and the controller implements the generated service: no `@grpc/proto-loader`, no `grpc-tools`.',
        kind: 'code',
        code: `# buf.gen.yaml
version: v2
plugins:
  - local: protoc-gen-es
    out: src/gen
    opt: [target=ts, import_extension=ts]

// proto/velo/rental/v1/bike_service.proto
syntax = "proto3";
package velo.rental.v1;

service BikeService {
  rpc GetBike(GetBikeRequest) returns (Bike);
  rpc WatchBikes(WatchBikesRequest) returns (stream Bike);
}

// src/bike.grpc.ts
import type { MessageInitShape } from '@bufbuild/protobuf';
import type { HandlerContext } from '@leyyo/core';
import { GRPC_CALL, GrpcController, GrpcMethod } from '@leyyo/grpc';
import { BikeService, type BikeSchema, type GetBikeRequest, type WatchBikesRequest } from './gen/velo/rental/v1/bike_service_pb.ts';

@GrpcController(BikeService)
export class BikeGrpc {
  @GrpcMethod('getBike')
  getBike(input: GetBikeRequest, ctx: HandlerContext): MessageInitShape<typeof BikeSchema> {
    const { metadata } = ctx.get(GRPC_CALL);
    return { id: input.bikeId, model: 'city', perHourEur: 4, station: metadata['station'] ?? '' };
  }

  @GrpcMethod('watchBikes')
  async *watch(input: WatchBikesRequest, ctx: HandlerContext): AsyncIterable<MessageInitShape<typeof BikeSchema>> {
    for await (const bike of this.stock.changes(input.stationId, ctx.get(GRPC_CALL).signal)) yield bike;
  }
}`,
        result:
          "The server serves `/velo.rental.v1.BikeService/GetBike` and `/WatchBikes`; a 64-bit field is a `bigint` in the message, `bytes` a `Uint8Array`. A client of it is `GrpcClient.create('bikes').service(BikeService).target(...)`, its calls typed by the descriptor. A client of a generated service is taken for a third party’s; the payments team is part of Velo, so this one adds `.options({ audience: 'internal' })` to send the call’s context and get the errors by their class.",
      },
    ],
    nest: "`@GrpcMethod('BikeService', 'GetBike')` on a controller, with `protoPath` and `@grpc/proto-loader` loading the `.proto` at run time; the TypeScript interfaces are written by hand or generated by ts-proto, and nothing checks them against the loaded file.",
  },
  {
    id: 'clients',
    level: 'build',
    principles: ['timeouts'],
    label: 'Clients and the pool',
    summary:
      "`GrpcClient.create(name)` sets up a client of one target service: `.service(BikeService)` (the generated service) or `.contract(BikeApi)` (a contract), `.target('bike-service:50052')` (`host:port`, an IPv6 host in brackets, never a scheme or a path), `.options(...)` (deadline, metadata, TLS, thresholds, the `audience`), `.attach()`. A target off loopback needs `tls` in its options, or the client is refused at `.attach()` (the section “TLS and mutual TLS” below). The `audience` says who the client calls: `internal`, a service of the same system, which gets the call’s context and whose errors are revived, or `external`, a third party, which gets neither. A client of a code-first contract is internal on its own; a client of a generated service, or of a contract bound to one (`@GrpcApi(name, { service })`), is external until it says `audience: 'internal'` (the section “A service of someone else” below). Each setup method is called once (`leyyo.grpc.client.repeated-option`); a setup left without `.attach()` is attached at the start. The client joins the pool `grpcClients` by its name (`main` without one), so other code finds it with `grpcClients.get('bikes')` (`leyyo.grpc.client.not-found` when it is missing) or `find`. A method the service does not have is `leyyo.grpc.client.unknown-method`, a target with a scheme (`http://maps:50052`) `leyyo.grpc.client.invalid-target`, a second client of the same name `leyyo.grpc.client.duplicate-name`. The channel opens at the first call and `GrpcClientHost` closes it at shutdown. `call` answers once; `callServerStream`, `callClientStream` and `callBidiStream` take and give `AsyncIterable`s; `asContract(BikeApi)` gives the contract's methods, taking and giving DTO data. Every call carries a deadline: its `timeoutMs`, else the client's, else the provider's; with none at all the call is the developer error `leyyo.grpc.client.missing-timeout`. A metadata value is checked before anything is sent: gRPC carries printable ASCII and spaces only, so a value with a line break, a tab or a letter past ASCII (`café`) is `BadRequestError` (400) on every provider, with the key, the path and the target in its params and never the value. A lost connection looks the same whether the server did the call or not, so such a call is tried again only when doing it twice does no harm: the method says `option idempotency_level = NO_SIDE_EFFECTS;` (or `IDEMPOTENT`) in its `.proto`, which `@Rpc({ idempotency: 'no-side-effects' })` (or `'idempotent'`) of a code-first contract writes (since `@leyyo/grpc` 2.0.64), or the call is given `{ isIdempotent: true }`. An outgoing call ends with the time limit of the handler that makes it (an HTTP handler’s `@Timeout`, a queue job’s limit) and is not cut by a stop of the server.",
    examples: [
      {
        id: 'grpc-clients',
        title: 'The same client, found by name, with the plain calls',
        intro:
          'The station screen and the booking job both call the stations service, and nobody wanted two channels to it. A client is created once, by name, in `main.ts`, and any code finds it with `grpcClients.get(name)`. A client of a contract sends and gets DTO data, also through `call`; a client of a generated service sends init shapes and gets messages.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station.api.ts
import { type DeveloperError, Field, Input, Output } from '@leyyo/core';
import { GrpcApi, GrpcClient, grpcClients, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class StationIdDto {
  @Field('leyyo.core.PlainText')
  stationId!: string;
}

class DockDto {
  @Field('leyyo.core.Integer')
  free!: number;

  @Field('leyyo.core.Integer')
  total!: number;
}

const numbers: ProtoNumbers = {
  messages: {
    StationIdDto: { numbers: { stationId: 1 }, reserved: [] },
    DockDto: { numbers: { free: 1, total: 2 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.station.v1.StationService', { numbers })
class StationApi {
  @Rpc()
  @Input(StationIdDto)
  @Output(DockDto)
  getDocks(input: StationIdDto): Promise<DockDto> {
    return rpcContract(input);
  }
}

@GrpcController(StationApi)
class StationGrpc extends StationApi {
  override async getDocks(input: StationIdDto): Promise<DockDto> {
    return Object.assign(new DockDto(), { free: input.stationId === 'harbour' ? 3 : 0, total: 12 });
  }
}

// src/main.ts
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().attach();
grpcServer.mount({ controllers: [StationGrpc] }); // hide
const address = await grpcServer.listen(); // hide

// src/stations/stations.client.ts
GrpcClient.create('stations')
  .contract(StationApi)
  .target(\`127.0.0.1:\${address?.port}\`)
  .options({ timeoutMs: 3_000 })
  .attach();

// Elsewhere, by name.
const stations = grpcClients.get('stations');
out('service', stations.service.typeName);

const harbour = await stations.call('getDocks', { stationId: 'harbour' });
out('harbour', harbour);

const park = await stations.asContract(StationApi).getDocks(Object.assign(new StationIdDto(), { stationId: 'park' }));
out('park', park);
out('clients', grpcClients.list().map((c) => c.name));

try {
  grpcClients.get('payments');
} catch (e) {
  out('code', (e as DeveloperError).code);
}

stations.close(); // hide
await grpcServer.close(); // hide`,
      },
      {
        id: 'grpc-metadata-value',
        title: 'The one station screen that could not load its docks',
        intro:
          'Every station screen sends its station’s name in the metadata, for the stations team’s logs. One screen never showed its docks: the one at “Café am Hafen”. gRPC metadata takes printable ASCII only, and each library failed the `é` in its own way, one of them as an unreachable server. Now the client refuses the value before anything is sent, with every library alike, and says which key it was; the value itself stays out of the error. The fix is in the screen: it sends the station’s id.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station.api.ts
import { BadRequestError, Field, Input, Output, toErrorResult } from '@leyyo/core';
import { GrpcApi, GrpcClient, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider } from '@leyyo/grpc-connect';

class StationIdDto {
  @Field('leyyo.core.PlainText')
  stationId!: string;
}

class DockDto {
  @Field('leyyo.core.Integer')
  free!: number;
}

const numbers: ProtoNumbers = {
  messages: {
    StationIdDto: { numbers: { stationId: 1 }, reserved: [] },
    DockDto: { numbers: { free: 1 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.station.v1.StationService', { numbers })
class StationApi {
  @Rpc()
  @Input(StationIdDto)
  @Output(DockDto)
  getDocks(input: StationIdDto): Promise<DockDto> {
    return rpcContract(input);
  }
}

// src/main.ts
ConnectClientProvider.create().client({ timeoutMs: 3_000 }).attach();
const stations = GrpcClient.create('stations').contract(StationApi).target('station-service:50052').options({ tls: true }).attach();

// src/screen/docks.ts
const station = { id: 'harbour-cafe', name: 'Café am Hafen' };
try {
  await stations.call('getDocks', { stationId: station.id }, { metadata: { 'station-name': station.name } });
} catch (e) {
  if (e instanceof BadRequestError) {
    out('status', toErrorResult(e).status);
    out('key', e.params['key']);
  }
}`,
      },
    ],
    nest: "`ClientsModule.register([{ transport: Transport.GRPC, options: { package, protoPath, url } }])` and `client.getService<BikeService>('BikeService')`, with `BikeService` an interface written by hand or by ts-proto; methods return Observables, and a deadline is set per call through `Metadata` or a channel option.",
  },
  {
    id: 'streams',
    level: 'build',
    label: 'Streams',
    summary:
      "The four kinds of methods are plain async code. A server-streaming or bidi handler returns its messages as an `AsyncIterable` (an `async function*`); a client-streaming or bidi handler takes the requests as an `AsyncIterable`. Messages are pulled one by one, as the provider can write them (back pressure), and each goes through the output pipeline (`@Output` is the type of one item). The middleware runs once per call, not per message, and the call is logged once, when its stream ends. On the client a stream's messages come as they arrive and its error is thrown after them, while iterating; leaving the loop early cancels the call. In a contract the stream is said with `@Rpc({ stream: 'server' | 'client' | 'bidi' })`, and `@Input` and `@Output` are the type of one message: a code-first client-streaming or bidi handler takes its requests as an `AsyncIterable` of DTOs or plain interfaces, each one checked and converted as the handler reads it, so a request that breaks its type fails the call with the same `ValidationError` (422, `INVALID_ARGUMENT`) a unary request gets (a bidi method has answered the requests before it by then); a DTO request comes as an instance of its class. Without `@Input`, `leyyo extract` records the item `T` of the `AsyncIterable<T>` parameter (`AsyncIterableIterator<T>` and `AsyncGenerator<T>` too) as the input, the type of one request, so `count(parcels: AsyncIterable<Parcel>)` with an interface `Parcel` needs no decorator; an older record of the whole stream is read as its item, and an array parameter stays an array, never a stream. A proto-first stream is checked against the protovalidate rules of its message instead (see Requests checked against protovalidate rules).",
    examples: [
      {
        id: 'grpc-streams',
        title: 'Free docks as they change, until the client has seen enough',
        intro:
          'The station screen showed free docks from the last refresh. A server stream sends each change as it happens; the client reads it with `for await` and stops when it has seen enough, which cancels the call on the server. Why an async iterable: it is the stream’s shape on both ends, and a `break` is the cancel.',
        kind: 'run',
        logs: false,
        code: `// src/stations/dock.api.ts
import { Field, Input, Output } from '@leyyo/core';
import type { HandlerContext } from '@leyyo/core';
import { GRPC_CALL, GrpcApi, GrpcClient, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class StationIdDto {
  @Field('leyyo.core.PlainText')
  stationId!: string;
}

class FreeDto {
  @Field('leyyo.core.Integer')
  free!: number;
}

const numbers: ProtoNumbers = {
  messages: {
    StationIdDto: { numbers: { stationId: 1 }, reserved: [] },
    FreeDto: { numbers: { free: 1 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.station.v1.DockService', { numbers })
class DockApi {
  @Rpc({ stream: 'server' })
  @Input(StationIdDto)
  @Output(FreeDto)
  watchFree(input: StationIdDto): AsyncIterable<FreeDto> {
    return rpcContract(input);
  }
}

@GrpcController(DockApi)
class DockGrpc extends DockApi {
  override async *watchFree(_input: StationIdDto, ctx?: HandlerContext): AsyncIterable<FreeDto> {
    const signal = ctx?.get(GRPC_CALL).signal;
    try {
      for (let free = 5; !signal?.aborted; free--) {
        yield Object.assign(new FreeDto(), { free });
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    } finally {
      out('handler', 'stopped'); // runs when the client leaves its loop
    }
  }
}

// src/main.ts
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
grpcServer.mount({ controllers: [DockGrpc] }); // hide
const address = await grpcServer.listen(); // hide
// src/screens/docks.client.ts
const docks = GrpcClient.create('docks').contract(DockApi).target(\`127.0.0.1:\${address?.port}\`).attach();

let seen = 0;
for await (const change of docks.asContract(DockApi).watchFree(Object.assign(new StationIdDto(), { stationId: 'harbour' }))) {
  out('free', change.free);
  if (++seen === 2) break; // cancels the call
}
await new Promise((resolve) => setTimeout(resolve, 50)); // hide

docks.close(); // hide
await grpcServer.close(); // hide`,
      },
      {
        id: 'grpc-client-bidi-dto',
        title: 'Returned bikes as a client stream and a bidi stream, code first',
        intro:
          'The same two streams as below, in a code-first contract: `@Input` checks each item of the stream as it comes, so a bad item fails the call with the same `ValidationError` as an HTTP body.',
        kind: 'run',
        logs: false,
        code: `// src/returns/return.api.ts
import { Field, Input, Output, ValidationError } from '@leyyo/core';
import { GrpcApi, GrpcClient, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class ReturnDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.Integer')
  minutes!: number;
}

class ReturnedDto {
  @Field('leyyo.core.Integer')
  count!: number;

  @Field('leyyo.core.Integer')
  minutes!: number;
}

class PriceDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('number')
  priceEur!: number;
}

const numbers: ProtoNumbers = {
  messages: {
    ReturnDto: { numbers: { bikeId: 1, minutes: 2 }, reserved: [] },
    ReturnedDto: { numbers: { count: 1, minutes: 2 }, reserved: [] },
    PriceDto: { numbers: { bikeId: 1, priceEur: 2 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.station.v1.ReturnService', { numbers })
class ReturnApi {
  @Rpc({ stream: 'client' })
  @Input(ReturnDto)
  @Output(ReturnedDto)
  returnBikes(inputs: AsyncIterable<ReturnDto>): Promise<ReturnedDto> {
    return rpcContract(inputs);
  }

  @Rpc({ stream: 'bidi' })
  @Input(ReturnDto)
  @Output(PriceDto)
  price(inputs: AsyncIterable<ReturnDto>): AsyncIterable<PriceDto> {
    return rpcContract(inputs);
  }
}

@GrpcController(ReturnApi)
class ReturnGrpc extends ReturnApi {
  override async returnBikes(inputs: AsyncIterable<ReturnDto>): Promise<ReturnedDto> {
    const returned = Object.assign(new ReturnedDto(), { count: 0, minutes: 0 });
    for await (const bike of inputs) {
      returned.count += 1;
      returned.minutes += bike.minutes;
    }
    return returned;
  }

  override async *price(inputs: AsyncIterable<ReturnDto>): AsyncIterable<PriceDto> {
    for await (const bike of inputs) {
      yield Object.assign(new PriceDto(), { bikeId: bike.bikeId, priceEur: 1 + bike.minutes / 10 });
    }
  }
}

async function* returns(...bikes: [string, number][]): AsyncIterable<ReturnDto> {
  for (const [bikeId, minutes] of bikes) yield Object.assign(new ReturnDto(), { bikeId, minutes });
}

// src/main.ts
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
grpcServer.mount({ controllers: [ReturnGrpc] }); // hide
const address = await grpcServer.listen(); // hide
// src/returns/returns.client.ts
const station = GrpcClient.create('returns').contract(ReturnApi).target(\`127.0.0.1:\${address?.port}\`).attach();
const api = station.asContract(ReturnApi);

const returned = await api.returnBikes(returns(['b-1', 20], ['b-2', 35], ['b-3', 5]));
out('returned', returned);

try {
  for await (const price of api.price(returns(['b-4', 20], ['', 15]))) {
    out('price', \`\${price.bikeId}: \${price.priceEur} EUR\`);
  }
} catch (e) {
  if (e instanceof ValidationError) out('status', e.params['$status']);
}

station.close(); // hide
await grpcServer.close(); // hide`,
      },
      {
        id: 'grpc-client-bidi',
        title: 'Returned bikes in, prices out: the proto-first streams',
        intro:
          "The dock terminal at a station reports the bikes riders bring back as one stream, and the kiosk asks prices minute by minute while the rider decides. A client-stream handler takes the requests as they come and answers once; a bidi handler answers as it goes. With `each: true` a bidi handler is called once per request instead. `each: true` calls the handler once per request, each in a fork of the call's context (its own context id; values set for one request never reach the next). What it returns (an answer, an `AsyncIterable` of answers, or nothing) goes to the stream of answers, in order; an error of one request ends the call. In a code-first contract the handler takes one DTO or interface per call, checked by `@Input` or the recorded type as a unary request is.",
        kind: 'code',
        code: `// src/docks/dock.grpc.ts
@GrpcController(DockService)
export class DockGrpc {
  @GrpcMethod('returnBikes') // client streaming: requests in, one answer out
  async returnBikes(bikes: AsyncIterable<BikeId>): Promise<MessageInitShape<typeof ReturnedSchema>> {
    const bikeIds: string[] = [];
    for await (const bike of bikes) bikeIds.push(bike.bikeId);
    return { count: bikeIds.length, bikeIds };
  }

  @GrpcMethod('quote') // bidi: requests in, answers out, at the same time
  async *quote(asks: AsyncIterable<Quote>): AsyncIterable<MessageInitShape<typeof PriceSchema>> {
    for await (const ask of asks) yield { eur: 1 + ask.minutes * 0.1 };
  }
}

// src/returns/returns.client.ts
const returned = await docks.callClientStream('returnBikes', bikeIds()); // an AsyncIterable of requests
for await (const price of docks.callBidiStream('quote', asks())) show(price.eur);

// src/support/chat.grpc.ts: one handler call per request, each in a context of its own
@GrpcController(ChatService)
export class ChatGrpc {
  @GrpcMethod('chat', { each: true })
  answer(note: Note, ctx: HandlerContext): Promise<MessageInitShape<typeof NoteSchema>> {
    return this.support.reply(note.text); // runs in a context of its own per note
  }
}

// code first
@Rpc({ stream: 'bidi', each: true })
@Input(NoteDto)
@Output(NoteDto)
chat(inputs: AsyncIterable<NoteDto>): AsyncIterable<NoteDto> { return rpcContract(inputs); }`,
        result:
          'A client or bidi stream that the server ends or fails first stops sending at once and gives its `inputs` back (`return()`); a failure is the error of the server, revived as for a unary call; `inputs` that throw cancel the call, which fails with their error as it is, on every provider.',
      },
    ],
    nest: 'Streams are RxJS `Observable`s (`@GrpcStreamMethod`, `@GrpcStreamCall`); back pressure is not part of that model, interceptors see the stream as one value, and stopping the producer when the client cancels is wired by hand.',
  },
  {
    id: 'errors',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Errors across the wire',
    summary:
      "An error a handler throws reaches the caller as its class. gRPC's status code is a wire field, derived from the error's HTTP status and never chosen per case (the table below); the error itself travels in `grpc-status-details-bin` as a `google.rpc.Status` whose details are `google.rpc.ErrorInfo`: `reason` is the error's name as `toPublicJSON` gives it (the FQN, `velo.rental.BikeRentedError`, for a class that has one), `domain` is `leyyo`, `metadata` its params (strings as they are, every other value as JSON, their keys listed under `$json`), never the error’s own `$` params such as `$status`, which stay on the server (the code carries the status); a `MultipleError` adds one `ErrorInfo` per item, with the item's message under `$message`. Other languages read the name the standard way. An internal Leyyo client revives the error with the status of the call's code (since 2.0.27, `reviveError(error, status)` of `@leyyo/core`), so a class it does not know, with a client status, becomes the HTTP error class of that status with the received name and params; it keeps the class by its name when the class is known in its process and fits the call's code: an instance of the HTTP error class of the status, or a class whose own status maps to the same gRPC code (400 and 422 both travel as `INVALID_ARGUMENT`, so a `ValidationError` stays a `ValidationError`), with `durationMs` and `durationKind` added to its params (so `BikeRentedError` is caught as itself, and as the `ConflictError` it extends); otherwise it throws the HTTP error class of the status (`NOT_FOUND` → `NotFoundError`, `UNAVAILABLE` → `ServiceUnavailableError`, ...). A developer error or an error nobody expected goes out as `INTERNAL` without its details, as on HTTP. An external client revives nothing: a third party never chooses the class, the message or the params this service’s caller sees, so it throws the HTTP error class of the status with the client’s own message, and what the remote said goes to `sensitive`.",
    examples: [
      {
        id: 'grpc-errors',
        title: 'A rented bike, a missing one, and a mistake in the code',
        intro:
          'The kiosk showed “something went wrong” for every failed rental, because the old gRPC client only saw a status code. Here the error crosses the wire as `google.rpc.ErrorInfo` with the name of its class, and the client throws the same class again: `BikeRentedError` for a rented bike, `NotFoundError` for a missing one, and for a bug only “Internal error”, its details kept in the server’s log. Why by class: errors are told apart by their class everywhere in Leyyo, so the kiosk’s `catch` reads the same on HTTP and on gRPC.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rent.api.ts
import { ConflictError, defineNamespace, DeveloperError, ErrorDef, Field, Input, NotFoundError, Output } from '@leyyo/core';
import { GrpcApi, GrpcClient, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

const FQN = defineNamespace('velo.rental');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is already rented' })
class BikeRentedError extends ConflictError {}

class RentDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

class RentalDto {
  @Field('leyyo.core.Integer')
  rentalId!: number;
}

const numbers: ProtoNumbers = {
  messages: {
    RentDto: { numbers: { bikeId: 1 }, reserved: [] },
    RentalDto: { numbers: { rentalId: 1 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.rental.v1.RentService', { numbers })
class RentApi {
  @Rpc()
  @Input(RentDto)
  @Output(RentalDto)
  rent(input: RentDto): Promise<RentalDto> {
    return rpcContract(input);
  }
}

@GrpcController(RentApi)
class RentGrpc extends RentApi {
  override async rent(input: RentDto): Promise<RentalDto> {
    if (input.bikeId === 'b-17') throw new BikeRentedError({ bikeId: input.bikeId, since: [9, 30] });
    if (input.bikeId === 'b-99') throw new NotFoundError('No such bike', { bikeId: input.bikeId });
    if (input.bikeId === 'b-0') throw new DeveloperError('velo.rental.no-tariff', 'No tariff is set up');
    return Object.assign(new RentalDto(), { rentalId: 1 });
  }
}

// src/main.ts
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
grpcServer.mount({ controllers: [RentGrpc] }); // hide
const address = await grpcServer.listen(); // hide
// src/rentals/rentals.client.ts
const rentals = GrpcClient.create('rentals').contract(RentApi).target(\`127.0.0.1:\${address?.port}\`).attach();

const rent = (bikeId: string) => rentals.asContract(RentApi).rent(Object.assign(new RentDto(), { bikeId }));

try {
  await rent('b-17');
} catch (e) {
  if (e instanceof BikeRentedError) {
    out('message', e.message);
    out('since', e.params['since']);
  }
}

try {
  await rent('b-99');
} catch (e) {
  if (e instanceof NotFoundError) out('missing', e.params['bikeId']);
}

try {
  await rent('b-0');
} catch (e) {
  out('error', (e as Error).name);
  out('message', (e as Error).message);
}

await grpcServer.close(); // hide`,
      },
    ],
    nest: '`throw new RpcException({ code: status.ALREADY_EXISTS, message })` with a status chosen by hand at every throw; the client gets a `ServiceError` with a code and a string, and tells errors apart by parsing them. Rich details (`google.rpc.Status`) are wired by hand.',
  },
  {
    id: 'deadlines',
    level: 'scale',
    principles: ['timeouts', 'fail-fast'],
    label: 'Deadlines, cancels and lost servers',
    summary:
      "No call waits forever: every call carries a deadline, fixed when the call is made (`GrpcCallRequest.deadline`), so a stream whose iteration starts late keeps it, and it covers the whole stream. A call made inside a handler of a gRPC call ends with it: its deadline is never later than the incoming call's, and the incoming call's signal cancels it, so a caller that stopped waiting stops the work below it, across any depth of services. On the server, `GRPC_CALL.signal` aborts when the client cancels or the deadline passes; a streaming handler is stopped with `return()`, so its `finally` runs. When the class of the answer cannot be revived, the client's own errors say what happened: `GrpcClientTimeoutError` (504, `DEADLINE_EXCEEDED`), `GrpcClientCanceledError` (the call's `signal` aborted; not a failure of the service) and `GrpcClientNetworkError` (502, `UNAVAILABLE` without a Leyyo error: the server was not reached). Each carries `path`, `target`, `durationMs` and `durationKind`; the timeout also `timeoutMs`.",
    examples: [
      {
        id: 'grpc-deadlines',
        title: 'A slow pricing call, a caller that gives up, and a server that is gone',
        intro:
          'A slow pricing service held the checkout for half a minute. Every call has a deadline (`timeoutMs`); a caller that gives up cancels it with an `AbortSignal`, which the handler sees; and a server that is gone fails fast with an error of its own, so the checkout can say which happened.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/pricing.api.ts
import { Field, Input, Output } from '@leyyo/core';
import type { BaseError, HandlerContext } from '@leyyo/core';
import { GRPC_CALL, GrpcApi, GrpcClient, GrpcClientCanceledError, GrpcClientNetworkError, GrpcClientTimeoutError, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class AskDto {
  @Field('leyyo.core.Integer')
  minutes!: number;
}

class PriceDto {
  @Field('number')
  eur!: number;
}

const numbers: ProtoNumbers = {
  messages: {
    AskDto: { numbers: { minutes: 1 }, reserved: [] },
    PriceDto: { numbers: { eur: 1 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.pricing.v1.PricingService', { numbers })
class PricingApi {
  @Rpc()
  @Input(AskDto)
  @Output(PriceDto)
  price(input: AskDto): Promise<PriceDto> {
    return rpcContract(input);
  }
}

const aborted: string[] = [];

@GrpcController(PricingApi)
class PricingGrpc extends PricingApi {
  override async price(_input: AskDto, ctx?: HandlerContext): Promise<PriceDto> {
    const call = ctx?.get(GRPC_CALL);
    await new Promise((resolve) => call?.signal.addEventListener('abort', resolve, { once: true }));
    out('handler', call?.signal.aborted === true ? 'its signal aborted' : 'never aborted');
    return Object.assign(new PriceDto(), { eur: 0 });
  }
}

// src/main.ts
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
grpcServer.mount({ controllers: [PricingGrpc] }); // hide
const address = await grpcServer.listen(); // hide
// src/checkout/pricing.client.ts
const pricing = GrpcClient.create('pricing').contract(PricingApi).target(\`127.0.0.1:\${address?.port}\`).attach();
const ask = { minutes: 30 };

try {
  await pricing.call('price', ask, { timeoutMs: 100 });
} catch (e) {
  if (e instanceof GrpcClientTimeoutError) out('timed out', e.params['timeoutMs']);
}
await new Promise((resolve) => setTimeout(resolve, 50)); // hide

const giveUp = new AbortController();
setTimeout(() => giveUp.abort(), 50);
try {
  await pricing.call('price', ask, { signal: giveUp.signal });
} catch (e) {
  if (e instanceof GrpcClientCanceledError) out('canceled', e.params['path']);
}
await new Promise((resolve) => setTimeout(resolve, 50)); // hide

await grpcServer.close(); // hide
const gone = GrpcClient.create('gone').contract(PricingApi).target(\`127.0.0.1:\${address?.port}\`).attach();
try {
  await gone.call('price', ask, { timeoutMs: 2_000 });
} catch (e) {
  if (e instanceof GrpcClientNetworkError) out('unreachable', e.params['$status']);
}`,
      },
      {
        id: 'grpc-deadline-below',
        title: 'The calls below end with the call above',
        intro:
          'Checkout calls stock and pricing while its own caller waits. A call made inside a handler never outlives the call it serves: its deadline is the shorter of its own and the caller’s, and it is cancelled when the caller cancels. Why: work nobody waits for any more is wasted, and a long deadline below a short one only holds connections.',
        kind: 'code',
        code: `// src/checkout/checkout.grpc.ts
@GrpcController(CheckoutApi)
export class CheckoutGrpc extends CheckoutApi {
  override async checkout(input: CheckoutDto): Promise<ReceiptDto> {
    // never later than the caller's deadline, cancelled when the caller cancels
    const stock = await grpcClients.get('stock').call('reserve', { lines: input.lines }, { timeoutMs: 30_000 });
    const price = await grpcClients.get('pricing').call('price', { lines: input.lines });
    return this.receipts.make(stock, price);
  }
}`,
        result:
          'A caller with a 2 s deadline that gives up after 1 s cancels both calls below; the 30 s of `reserve` are cut to what is left of the 2 s.',
      },
    ],
    nest: 'The deadline is in the gRPC call object and nothing passes it on: every outgoing call needs its own deadline computed by hand and its cancellation wired to the incoming call’s `cancelled` event; a call without a deadline waits as long as the connection lives.',
  },
  {
    id: 'cross-library',
    level: 'scale',
    principles: ['solid-d', 'solid-l'],
    label: 'grpc-js and Connect, side by side',
    summary:
      "The controllers, the contexts and the errors belong to `@leyyo/grpc`; a provider only takes calls in and writes answers, so switching the library is a change of two lines at the start. `@leyyo/grpc-grpcjs` runs on the official `@grpc/grpc-js` with its own HTTP/2 server; `.grpcJs(...)` takes its channel options (`grpc.max_receive_message_length` and `grpc.max_send_message_length` are Leyyo's and overridden, with a warning), and it is re-exported as `grpcJs`. `@leyyo/grpc-connect` runs Connect-ES on `node:http2` and speaks gRPC, gRPC-Web and the Connect protocol on the same port unless they are turned off (`.connect({ grpcWeb: false, connect: false })`); `.connect(...)` takes the options of its Node adapter (server) or its gRPC transport (client), `readMaxBytes` and `writeMaxBytes` are Leyyo's, and `idleTimeoutMs` (300 000 by default, `0` turns it off) closes an HTTP/2 connection without activity, a silent server stream too. Connect is re-exported as `connect` and `connectNode`. The shared suite runs on each library and across them, so the wire is proved between the two.",
    examples: [
      {
        id: 'grpc-cross-library',
        title: 'A grpc-js server called by a Connect client',
        intro:
          'The fleet service moved to grpc-js for its HTTP/2 tuning, while its callers stayed on Connect. Only the server provider changed; the controller is the same, and both libraries speak the same wire. An `int64` beyond `Number.MAX_SAFE_INTEGER` arrives as a `bigint`, exact.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/fleet.api.ts
import { Field, Input, NotFoundError, Output } from '@leyyo/core';
import { GrpcApi, GrpcClient, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider } from '@leyyo/grpc-connect';
import { GrpcJsServerProvider } from '@leyyo/grpc-grpcjs';

class BikeIdDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

class BikeDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('bigint')
  odometerMeters!: bigint;
}

const numbers: ProtoNumbers = {
  messages: {
    BikeIdDto: { numbers: { bikeId: 1 }, reserved: [] },
    BikeDto: { numbers: { id: 1, odometerMeters: 2 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.fleet.v1.FleetService', { numbers })
class FleetApi {
  @Rpc()
  @Input(BikeIdDto)
  @Output(BikeDto)
  getBike(input: BikeIdDto): Promise<BikeDto> {
    return rpcContract(input);
  }
}

@GrpcController(FleetApi)
class FleetGrpc extends FleetApi {
  override async getBike(input: BikeIdDto): Promise<BikeDto> {
    if (input.bikeId !== 'b-17') throw new NotFoundError('No such bike', { bikeId: input.bikeId });
    return Object.assign(new BikeDto(), { id: input.bikeId, odometerMeters: 9007199254740993n });
  }
}

// src/main.ts
const server = GrpcJsServerProvider.create()
  .grpcJs({ 'grpc.max_concurrent_streams': 100 })
  .grpc({ port: 0, host: '127.0.0.1' })
  .attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
grpcServer.mount({ controllers: [FleetGrpc] }); // hide
const address = await grpcServer.listen(); // hide
out('the server', { tech: server.tech, area: server.area, health: server.health, reflection: server.reflection });

// src/fleet/fleet.client.ts
const fleet = GrpcClient.create('fleet').contract(FleetApi).target(\`127.0.0.1:\${address?.port}\`).attach().asContract(FleetApi);
const bike = await fleet.getBike(Object.assign(new BikeIdDto(), { bikeId: 'b-17' }));
out('odometerMeters', bike.odometerMeters.toString());

try {
  await fleet.getBike(Object.assign(new BikeIdDto(), { bikeId: 'b-2' }));
} catch (e) {
  if (e instanceof NotFoundError) out('missing', e.params['bikeId']);
}
await grpcServer.close(); // hide`,
      },
    ],
    nest: 'The gRPC transport is built on `@grpc/grpc-js` and `@grpc/proto-loader`; there is no other server. A Connect-ES server is a separate program outside Nest’s model.',
  },
  {
    id: 'server-options',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'The options of the server and the client',
    summary:
      '`.grpc(...)` is the same on every server provider (the table of the options below) and is checked when the provider is attached: a port above 65535, a fraction or a negative number (`drainTimeoutMs: 1.5`, `idleTimeoutMs: -1` of the Connect server) is the developer error `leyyo.grpc.invalid-options` with the `option` that is wrong. A request above `maxReceiveMessageBytes` (4 MiB) is answered `RESOURCE_EXHAUSTED`. `.client(...)` of a client provider gives the defaults of every `GrpcClient`: `timeoutMs` and `durationThreshold`; `.options(...)` of a client and the options of a call override them, the nearest one wins. A timeout or a threshold that is not a positive whole number is `leyyo.grpc.client.invalid-options`, metadata with an upper-case or a binary (`-bin`) key `leyyo.grpc.client.invalid-metadata`.',
    examples: [
      {
        id: 'grpc-server-options',
        title: 'A setup that would never have worked stops at the start',
        intro:
          'A copy-pasted setup had a port of 70000, and a client sent its name in a `Client-Name` metadata key. Each mistake fails when the provider is created, with the option that is wrong, so nothing ever listens with a setup that can’t work.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { type DeveloperError, provider } from '@leyyo/core';
import { GrpcClient } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';
import { GrpcJsServerProvider } from '@leyyo/grpc-grpcjs';
import { Health } from '@leyyo/grpc';

try {
  GrpcJsServerProvider.create().grpc({ port: 70_000 }).attach();
} catch (e) {
  out('message', (e as DeveloperError).message);
}

try {
  GrpcClient.create('stock').service(Health).target('stock:50052').options({ metadata: { 'Client-Name': 'rentals' } });
} catch (e) {
  out('message', (e as DeveloperError).message);
}

const server = GrpcJsServerProvider.create().attach();
out('defaults', {
  port: server.port,
  host: server.host,
  maxReceiveMessageBytes: server.maxReceiveMessageBytes,
  maxSendMessageBytes: server.maxSendMessageBytes,
  drainTimeoutMs: server.drainTimeoutMs,
  health: server.health,
  reflection: server.reflection,
  isBaggageTrusted: server.isBaggageTrusted,
});
provider.$testClear('grpc-server'); // hide`,
      },
    ],
    nest: 'The options of `@grpc/grpc-js` are passed as they are (`channelOptions`, `maxReceiveMessageLength`) and checked by grpc-js when the server binds, if at all; the port is part of the `url` string.',
  },
  {
    id: 'health',
    level: 'scale',
    principles: ['graceful-degradation'],
    label: 'Health for Kubernetes probes',
    summary:
      'Every server answers the standard health protocol, `grpc.health.v1.Health` (`Check` and `Watch`), on its own port, so Kubernetes probes it with `grpc:`. The service `""` is the whole server; a named service is answered for the services the server mounts and `NOT_FOUND` (`Watch`: `SERVICE_UNKNOWN`) for the others. The status is the readiness report of the core, `healthChecks.isReady()`: `UP` and `DEGRADED` are `SERVING`; `DOWN`, a failed report and a server that closes are `NOT_SERVING`; with no health package plugged in the server is `SERVING` while it runs. `@leyyo/app-infra` plugs its report in when the application imports it; `@leyyo/grpc` never depends on it. `Watch` sends the status, then every change (it looks every 5 s), and ends with `NOT_SERVING` when the server closes, so it never holds up the drain. `.grpc({ health: false })` leaves the service out, and a controller of its own for `Health` wins over the built-in one. `grpcHealth` is the service itself (`statusOf`, `route`); `Health`, `HealthCheckRequestSchema`, `HealthCheckResponseSchema` and `HealthCheckResponse_ServingStatus` are its generated descriptors.',
    examples: [
      {
        id: 'grpc-health',
        title: 'The kubelet asks if the service is up',
        intro:
          'Kubernetes restarted the fleet pods during a database blip, because their gRPC port answered while nothing behind it worked. The health service answers from the same readiness as `/infra/health`: `SERVING` while the service is up or degraded, `NOT_SERVING` once it is down. `testTool.infra()` stands for `@leyyo/app-infra`.',
        kind: 'run',
        logs: false,
        code: `// src/ping/ping.api.ts
import { Field, Input, Output } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { GrpcApi, GrpcClient, GrpcController, grpcServer, Health, HealthCheckResponse_ServingStatus, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class PingDto {
  @Field('leyyo.core.PlainText')
  text!: string;
}

const numbers: ProtoNumbers = { messages: { PingDto: { numbers: { text: 1 }, reserved: [] } }, enums: {} };

@GrpcApi('velo.rental.v1.PingService', { numbers })
class PingApi {
  @Rpc()
  @Input(PingDto)
  @Output(PingDto)
  ping(input: PingDto): Promise<PingDto> {
    return rpcContract(input);
  }
}

@GrpcController(PingApi)
class PingGrpc extends PingApi {
  override async ping(input: PingDto): Promise<PingDto> {
    return input;
  }
}

// src/main.ts
const infra = testTool.infra(); // what @leyyo/app-infra plugs in
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
grpcServer.mount({ controllers: [PingGrpc] }); // hide
const address = await grpcServer.listen(); // hide
// src/ops/health.client.ts
const health = GrpcClient.create('health').service(Health).target(\`127.0.0.1:\${address?.port}\`).attach();
const statusOf = async (service: string) =>
  HealthCheckResponse_ServingStatus[(await health.call('check', { service })).status];

out('the whole server', await statusOf(''));
out('a mounted service', await statusOf('velo.rental.v1.PingService'));
try {
  await statusOf('velo.billing.v1.InvoiceService');
} catch (e) {
  out('a service it does not serve', (e as Error).name);
}
infra.status = 'DEGRADED';
out('the report says DEGRADED', await statusOf(''));
infra.status = 'DOWN';
out('the report says DOWN', await statusOf(''));
await grpcServer.close(); // hide`,
      },
      {
        id: 'grpc-health-probes',
        title: 'The probes of the Deployment',
        intro:
          'Kubernetes 1.24 and later probe gRPC on their own, so the image needs no `grpc_health_probe` binary.',
        kind: 'code',
        code: `ports:
  - { name: http, containerPort: 8040 }
  - { name: grpc, containerPort: 50052 }
readinessProbe:
  grpc: { port: 50052 }
livenessProbe:
  grpc: { port: 50052 }`,
        result:
          'The kubelet calls `Check` with the service `""`; the pod leaves the Service while its readiness report is `DOWN` or it drains.',
      },
    ],
    nest: '`@nestjs/terminus` checks other gRPC services but does not serve `grpc.health.v1.Health`; teams add `grpc-health-check` through `onLoadPackageDefinition` and keep its status in step with the application by hand.',
  },
  {
    id: 'reflection',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'Server reflection for grpcurl and Postman',
    summary:
      '`.grpc({ reflection: true })` serves the standard reflection protocol, `grpc.reflection.v1.ServerReflection` and the older `v1alpha` that some tools still ask, so `grpcurl` and Postman list the services and read their schemas without the `.proto` files: `grpcurl -plaintext localhost:50052 list`. It is off by default, as it shows the whole schema to whoever reaches the port; turn it on where only people of the team reach it (a developer machine, a test cluster). It lists the mounted services, the health service and itself; extensions (proto2) are not reflected. `grpcReflection` is the service itself (`routes`), `ServerReflection` with `ServerReflectionRequestSchema` and `ServerReflectionResponseSchema` its generated descriptors.',
    examples: [
      {
        id: 'grpc-reflection',
        title: 'What grpcurl list asks',
        intro:
          'A developer debugging staging wanted `grpcurl list` and Postman to see the services without the `.proto` files. With `reflection: true` the server answers the reflection protocol; it is off by default, since it shows the whole API to anyone who can reach the port.',
        kind: 'run',
        logs: false,
        code: `// src/ping/ping.api.ts
import { Field, Input, Output } from '@leyyo/core';
import { GrpcApi, GrpcClient, GrpcController, grpcServer, Rpc, rpcContract, ServerReflection } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class PingDto {
  @Field('leyyo.core.PlainText')
  text!: string;
}

const numbers: ProtoNumbers = { messages: { PingDto: { numbers: { text: 1 }, reserved: [] } }, enums: {} };

@GrpcApi('velo.rental.v1.PingService', { numbers })
class PingApi {
  @Rpc()
  @Input(PingDto)
  @Output(PingDto)
  ping(input: PingDto): Promise<PingDto> {
    return rpcContract(input);
  }
}

@GrpcController(PingApi)
class PingGrpc extends PingApi {
  override async ping(input: PingDto): Promise<PingDto> {
    return input;
  }
}

// src/main.ts
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1', reflection: true }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
grpcServer.mount({ controllers: [PingGrpc] }); // hide
const address = await grpcServer.listen(); // hide
// src/ops/reflection.client.ts
const reflection = GrpcClient.create('reflection').service(ServerReflection).target(\`127.0.0.1:\${address?.port}\`).attach();

async function* asks() {
  yield { messageRequest: { case: 'listServices' as const, value: '' } };
  yield { messageRequest: { case: 'fileContainingSymbol' as const, value: 'velo.rental.v1.PingService' } };
}
for await (const answer of reflection.callBidiStream('serverReflectionInfo', asks())) {
  const response = answer.messageResponse;
  if (response.case === 'listServicesResponse') out('list', response.value.service.map((s) => s.name));
  if (response.case === 'fileDescriptorResponse') out('the file of PingService', { files: response.value.fileDescriptorProto.length });
}
await grpcServer.close(); // hide`,
      },
    ],
    nest: 'Reflection is added by hand with `@grpc/reflection` in `onLoadPackageDefinition`, for the packages loaded from `protoPath`.',
  },
  {
    id: 'baggage',
    level: 'scale',
    principles: ['secure-by-default', 'least-privilege'],
    label: 'Correlation and context fields across services',
    summary:
      "Every call runs in a context of kind `grpc` with the correlation id of the call's `correlation-id` metadata (the `Correlation-Id` header of HTTP in gRPC's lower case) or a new one, so the logs of an HTTP call and the gRPC calls below it share it. An internal client sends the correlation id of the current context and the context fields marked `propagate` (tenant, flags, locale) in the W3C `baggage` metadata; an external one sends neither, only the metadata given in code. `shouldSendCorrelationId` follows the `audience` and `shouldPropagate` follows `shouldSendCorrelationId` when not given, and a flag given in code wins over the audience. The server reads the baggage into the call only when it trusts its callers: `.grpc({ isBaggageTrusted })`, else `GRPC_SERVER_IS_BAGGAGE_TRUSTED` (`GrpcServerConfig`), else `PROPAGATION_TRUSTED_KINDS` of `@leyyo/core` for the `grpc` kind (none by default). So by default a caller cannot set the tenant, the flags or the locale of a call; an internal server whose callers are other services of the cluster turns it on. The trace context (`traceparent`) is read either way. The text metadata and the client's address (without the port; Connect gives none) are also `CALL_REQUEST` of `@leyyo/core`, so `@Authenticate` of `@leyyo/security` and the caller middleware read `authorization: Bearer ...` as on HTTP.",
    examples: [
      {
        id: 'grpc-baggage',
        title: 'An internal server that trusts its callers',
        intro:
          'The pricing service runs only inside the cluster and wants the tenant its callers pass in `baggage`. A server takes context fields from `baggage` only when told its callers are trusted. The rental service calls it through the pricing team’s generated service, so its client says it is one of Velo’s own (`audience` is `internal`); without that it would send no correlation id and no tenant.',
        kind: 'code',
        code: `// src/main.ts
// the internal pricing service
GrpcJsServerProvider.create().grpc({ port: 50052, isBaggageTrusted: true }).attach();
// or from the environment: GRPC_SERVER_IS_BAGGAGE_TRUSTED=true

// src/pricing/pricing.client.ts, in the rental service: a generated service of Velo's own
GrpcClient.create('pricing')
  .service(PricingService)
  .target('pricing-service:50052')
  .options({ audience: 'internal', tls: true })
  .attach();`,
        result:
          'A call from the rental service carries `correlation-id` and `baggage: tenant=velo-berlin`; the pricing handler reads the tenant from its context. Without the trust, the handler sees no tenant, while the correlation id and the trace still join the logs.',
      },
    ],
    nest: 'Nothing is built in: teams copy fields into `Metadata` on each call, often with nestjs-cls, and read them back on the server with no notion of a trusted caller.',
  },
  {
    id: 'third-party',
    level: 'scale',
    principles: ['secure-by-default', 'least-privilege'],
    label: 'A service of someone else',
    summary:
      "A third party (a vendor’s gRPC API, a partner’s service) must not get what belongs to the platform, and what it answers is not trusted. A client is taken for a third party’s unless its service says otherwise: its `audience` is `external` for a service generated from a `.proto`, with or without `tls`, and for a contract bound to one (`@GrpcApi(name, { service })`), since that `.proto` may be a vendor’s; it is `internal` only for a code-first contract, called with `.contract(...)` or with `.service(...)` and the service made from it, as the `.proto` of such a contract comes from Velo’s own code. `.options({ audience })` says it in code, and an unknown value is `leyyo.grpc.client.invalid-options`. It is the same option, with the same two values, as `HttpClient` of `@leyyo/http` has. An external client sends no correlation id and no `baggage`, only the metadata given in code, so a vendor never learns Velo’s ids or fields; `shouldSendCorrelationId: true` and `shouldPropagate: true` send them where a vendor asks for one. It revives none of the remote’s errors: it throws the HTTP error class of the status (`NotFoundError`, `ConflictError`) with the client’s own message and params, and the remote’s message and the error it named go to `sensitive`. And an `UNAUTHENTICATED` or `PERMISSION_DENIED` becomes `GrpcClientUpstreamError` (502, the remote’s 401 or 403 in `status` of the params): the remote refused this service’s key or certificate, not the caller of this service, and an `UnauthorizedError` passed on would make a front end sign its user out. It is an answer, not a failure, so asking again gives the same one: never list it, or its base `BadGatewayError`, in a `retryOn`. `shouldPassAuthErrors: true` passes the two on as they are; it is the default of an internal client, whose service judges the caller’s own token. So a vendor’s generated service, and a contract bound to it, need nothing in code. Two clients do. One of another team’s `.proto` in the same system, called through its generated service or a contract bound to it, says `audience: 'internal'`; without it the other team’s service gets no correlation id and no tenant, and its errors arrive as the HTTP class of the status. This is a behaviour change of `@leyyo/grpc` 2.0.39: before it a bound contract made its client internal, so a client bound to a vendor’s `.proto` sent the context out and revived the vendor’s classes. And one that calls a third party through a code-first contract, the vendor’s `.proto` written again as DTOs by hand, says `audience: 'external'`, as a code-first contract makes a client internal.",
    examples: [
      {
        id: 'grpc-third-party',
        title: 'The map vendor’s UNAUTHENTICATED that would have signed the rider out',
        intro:
          'Velo plans routes with a map vendor’s gRPC service and calls it through a code-first contract written by hand to the vendor’s `.proto`, so the code works with DTOs. A code-first contract makes a client internal, so this one says who it calls; a contract bound to the vendor’s generated service would be external on its own. Then Velo’s key ran out: the vendor answers `UNAUTHENTICATED`, which is a 401, and a 401 passed on to the app signs the rider out. The vendor refused Velo, not the rider, so the client gives a 502 with the vendor’s status in its params. The call also goes out bare: the vendor gets the key and not the rider’s correlation id. The stand-in for the vendor answers `UNAUTHENTICATED` (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/maps/route.api.ts
import { asl, callRunner, Field, Input, Output, toErrorResult, UnauthorizedError } from '@leyyo/core';
import type { HandlerContext } from '@leyyo/core'; // hide
import { GRPC_CALL, GrpcApi, GrpcClient, GrpcClientUpstreamError, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class RouteQueryDto {
  @Field('leyyo.core.PlainText')
  from!: string;

  @Field('leyyo.core.PlainText')
  to!: string;
}

class RouteDto {
  @Field('leyyo.core.Integer')
  meters!: number;
}

// the numbers of the vendor's .proto
const numbers: ProtoNumbers = {
  messages: {
    RouteQueryDto: { numbers: { from: 1, to: 2 }, reserved: [] },
    RouteDto: { numbers: { meters: 1 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('maps.v2.RouteService', { numbers })
class RouteApi {
  @Rpc()
  @Input(RouteQueryDto)
  @Output(RouteDto)
  plan(input: RouteQueryDto): Promise<RouteDto> {
    return rpcContract(input);
  }
}

// hide-start
const received: Record<string, string> = {};
@GrpcController(RouteApi)
class VendorGrpc extends RouteApi {
  override async plan(_input: RouteQueryDto, ctx?: HandlerContext): Promise<RouteDto> {
    for (const key of ['api-key', 'correlation-id', 'baggage']) {
      const value = ctx?.get(GRPC_CALL).metadata[key];
      if (value !== undefined) received[key] = value;
    }
    throw new UnauthorizedError('invalid api key');
  }
}
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
grpcServer.mount({ controllers: [VendorGrpc] });
const address = await grpcServer.listen();
// hide-end
// src/main.ts
ConnectClientProvider.create().client({ timeoutMs: 3_000 }).attach();

// src/maps/maps.client.ts
const maps = GrpcClient.create('maps')
  .contract(RouteApi)
  .target(\`127.0.0.1:\${address?.port}\`)
  .options({ audience: 'external', metadata: { 'api-key': 'a-key-that-ran-out' } }) // a third party, though called through a code-first contract
  .attach();

await callRunner.run('http', async () => {
  asl.setCorrelationId('c-7f3a91'); // the rider's call
  try {
    await maps.asContract(RouteApi).plan(Object.assign(new RouteQueryDto(), { from: 'b-17', to: 'station-4' }));
  } catch (e) {
    if (e instanceof GrpcClientUpstreamError) {
      out('answer', toErrorResult(e).status); // what the rider's app gets: not a 401, so nobody is signed out
      out('vendor', e.params['status']); // for the log and the developer
    }
  }
});
out('metadata', received); // what the vendor received of ours

await grpcServer.close(); // hide`,
      },
    ],
    nest: 'A gRPC client of `ClientsModule` sends the `Metadata` each call builds by hand and gives every failure as a `ServiceError` with a code; whether a vendor’s `UNAUTHENTICATED` reaches the front end as a 401 is up to each exception filter.',
  },
  {
    id: 'tls',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'TLS and mutual TLS',
    summary:
      "A client whose target is off loopback needs `tls`: without it the client is refused at `.attach()`, in every environment, with the developer error `leyyo.core.transport.refused` by the transport policy (/providers/#transport); a target on loopback (`127.0.0.1`, `localhost`, `[::1]`) needs nothing. A cluster whose mesh does mTLS between the pods says so once for the deployment (`TRANSPORT_TRUSTED_HOSTS` with `TRANSPORT_TRUSTED_REASON`), or per client with `insecure: { reason }` in its options (/providers/#transport-exceptions). `tls: true` checks the server against the system's CAs; options (`GrpcTls`) give own CAs (`ca`), a client certificate for mutual TLS (`cert` and `key`) or the name the server certificate carries (`serverName`). A server that takes calls from outside (no Ingress or mesh ends TLS before it) gives `.grpc({ tls: { cert, key } })`, and `ca` with `isClientCertRequired: true` for mutual TLS. Every value is PEM text from a secret, never a file path in code. `grpcTlsTool.check(tls, side)` runs when the server is attached and when the client's options are given; a wrong combination is the developer error `leyyo.grpc.invalid-tls`, with a message that names it: a server without its certificate and key, a certificate without its key, `serverName` on a server, `isClientCertRequired` on a client, mutual TLS without the `ca` of the client certificates.",
    examples: [
      {
        id: 'grpc-tls',
        title: 'What the TLS check refuses',
        intro:
          'A half-done TLS setup (mutual TLS without the `ca` of the client certificates) once made a partner’s calls fail with an unreadable handshake error. The check looks at which options are given together and fails at the start, naming what is missing. The PEM texts are stand-ins.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import type { DeveloperError } from '@leyyo/core';
import { grpcTlsTool } from '@leyyo/grpc';
import type { GrpcTls } from '@leyyo/grpc';

const pem = '-----BEGIN CERTIFICATE-----\\n...';
const server: GrpcTls = { cert: pem, key: pem, ca: pem, isClientCertRequired: true };
const client: GrpcTls = { ca: pem, cert: pem, key: pem, serverName: 'payments.example.com' };
grpcTlsTool.check(server, 'server'); // mutual TLS, both sides: accepted
grpcTlsTool.check(client, 'client');

try {
  grpcTlsTool.check({ cert: pem, key: pem, isClientCertRequired: true }, 'server');
} catch (e) {
  out('message', (e as DeveloperError).message);
}`,
      },
      {
        id: 'grpc-tls-setup',
        title: 'A partner outside the cluster, with a client certificate',
        intro:
          'The payment partner only takes calls with a client certificate it issued. The client sends it; a server that takes calls from outside asks for one in turn. The partner’s service is generated from its `.proto`, so the client is external on its own and sends the partner nothing of the call’s context.',
        kind: 'code',
        code: `// src/main.ts
GrpcClient.create('payments')
  .service(PaymentService)
  .target('payments.example.com:443')
  .options({ tls: { ca: secret.paymentsCa, cert: secret.clientCrt, key: secret.clientKey } })
  .attach();

// a server that takes calls from outside, mutual TLS
GrpcJsServerProvider.create()
  .grpc({ port: 50052, tls: { cert: secret.tlsCrt, key: secret.tlsKey, ca: secret.clientCa, isClientCertRequired: true } })
  .attach();`,
        result:
          '`grpcTestTls()` of `@leyyo/grpc/testing` makes throwaway certificates for the tests of such a setup (with `openssl`).',
      },
    ],
    nest: '`credentials: ServerCredentials.createSsl(...)` of grpc-js in the options of the microservice, and `ChannelCredentials` on the client, built from buffers by hand; nothing checks the combination before the first call.',
  },
  {
    id: 'validation',
    level: 'scale',
    principles: ['fail-fast', 'single-source'],
    label: 'Requests checked against protovalidate rules',
    summary:
      "The requests of a proto-first service, and of a contract bound to another `.proto`, are checked against the protovalidate rules of their message (`buf.validate` options in the `.proto`, `@bufbuild/protovalidate`) before the handler runs, each request of a stream as it comes. A request that breaks one is answered `INVALID_ARGUMENT` with `MessageInvalidError` (400), whose `violations` (`MessageViolation[]`) name the field paths and the rule ids (`{ field: 'sku', rule: 'string.min_len' }`), never the values. A message without rules always passes. protovalidate (with its CEL and RE2 engines) is loaded with the first request, never at import. A rule that does not compile is the developer error `leyyo.grpc.invalid-rules`. `grpcValidation.check(schema, message)` is the check itself. The requests of a code-first service are DTOs, checked by their `@Input` as on HTTP; a code-first `date` that holds no valid date is `TimestampInvalidError` (400, `INVALID_ARGUMENT`), and an integer field (`int64`) given no whole number (`1.5`, `NaN`, a text that is no integer) is `IntegerInvalidError` (400, `INVALID_ARGUMENT`); both name the field and the message, never the value. A client throws them before anything is sent.",
    examples: [
      {
        id: 'grpc-validation',
        title: 'A rule in the .proto, and how the code is generated',
        intro:
          'The other team writes its rules in the `.proto` with protovalidate, so every language checks them alike. The server checks each request against them before the handler runs and answers `INVALID_ARGUMENT`; the client throws `MessageInvalidError` with the violations.',
        kind: 'code',
        code: `// proto/velo/rental/v1/rent_service.proto
import "buf/validate/validate.proto";

message RentRequest {
  string bike_id = 1 [(buf.validate.field).string.min_len = 3];
  string email = 2 [(buf.validate.field).string.email = true];
}

# buf.yaml
deps: [buf.build/bufbuild/protovalidate]

# buf.gen.yaml, the plugin's options
opt: [target=ts, import_extension=ts, rewrite_imports=./buf/validate/**/*_pb.js:@bufbuild/protovalidate/gen]`,
        result:
          "`rent({ bikeId: 'b', email: 'x' })` is answered `INVALID_ARGUMENT`; the client throws `MessageInvalidError` with `violations: [{ field: 'bike_id', rule: 'string.min_len' }, { field: 'email', rule: 'string.email' }]`.",
      },
      {
        id: 'grpc-timestamp',
        title: 'A date that is no date, caught before it is sent',
        intro:
          'A booking job sent `"tomorrow"` where a date belongs, and the slot service failed on it far from the cause. In a code-first contract the client turns DTO data into messages with `grpcContract.viewOf(...)`, the same view the server uses, so a date that is no date and an integer that is no integer fail on the client, before anything is sent (nothing listens on port 1 here).',
        kind: 'run',
        logs: false,
        code: `// src/booking/slot.api.ts
import { Field, Input, Output } from '@leyyo/core';
import { GrpcApi, GrpcClient, grpcContract, IntegerInvalidError, Rpc, rpcContract, TimestampInvalidError } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider } from '@leyyo/grpc-connect';

class SlotDto {
  @Field('date')
  startsAt!: Date;

  @Field('leyyo.core.Integer')
  seats!: number;
}

const numbers: ProtoNumbers = { messages: { SlotDto: { numbers: { startsAt: 1, seats: 2 }, reserved: [] } }, enums: {} };

@GrpcApi('velo.booking.v1.SlotService', { numbers })
class SlotApi {
  @Rpc()
  @Input(SlotDto)
  @Output(SlotDto)
  book(input: SlotDto): Promise<SlotDto> {
    return rpcContract(input);
  }
}

const view = grpcContract.viewOf(SlotApi);
const schema = view.service.method['book']!.input;
const message = view.fromPlain(schema, { startsAt: '2026-11-25T09:30:00.250Z', seats: 2 });
out('as the wire holds it', (message as unknown as { startsAt: { seconds: bigint; nanos: number } }).startsAt.nanos);
out('back as DTO data', view.toPlain(message));
try {
  view.fromPlain(schema, { startsAt: 'next tuesday' });
} catch (e) {
  if (e instanceof TimestampInvalidError) out('params', e.params);
}

// src/main.ts
ConnectClientProvider.create().client({ timeoutMs: 1_000 }).attach();
// src/booking/slots.client.ts
const slots = GrpcClient.create('slots').contract(SlotApi).target('127.0.0.1:1').attach();
try {
  await slots.asContract(SlotApi).book(Object.assign(new SlotDto(), { startsAt: new Date('2026-11-25T09:30:00Z'), seats: 1.5 }));
} catch (e) {
  if (e instanceof IntegerInvalidError) out('message', e.message);
}`,
      },
    ],
    nest: '`ValidationPipe` checks class-validator classes, not `.proto` messages; teams call `@bufbuild/protovalidate` by hand in each handler or write their own pipe.',
  },
  {
    id: 'numbers',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'Field numbers that never change',
    summary:
      'The numbers of the fields and the enum values are the wire; a number changed by accident breaks every client written in another language. A code-first contract keeps them in a generated module next to its `.proto` (`ProtoNumbers`: `messages` and `enums`, each a `ProtoNumberSet` of `numbers` and `reserved`), passed to `@GrpcApi(name, { numbers })`. A new field takes the next free number; a removed one gives its number up for good (`reserved`). The files are written by a test of the package, so `npm run check` fails when they are out of date and `npm run test:fix` writes them again; both are committed, and `proto/` is published with the package (`files: ["dist", "proto"]`) for other languages, where `buf lint` and `buf breaking` run in its `npm run check`. A contract served or called without numbers is the developer error `leyyo.grpc.contract.no-numbers`; the first time, call `grpcContract.files(BikeApi)` without them and pass the module once it is written.',
    examples: [
      {
        id: 'grpc-numbers',
        title: 'A field removed, a field added',
        intro:
          'The pricing team removed `discountEur` and added `voucher`. A field number on the wire must never be reused, or an old client reads a voucher as a discount. The numbers module keeps the number of every field and marks a removed one reserved; the new field takes the next free number.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/quote.api.ts
import { type DeveloperError, Field, Input, Output } from '@leyyo/core';
import { GrpcApi, grpcContract, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';

class QuoteDto {
  @Field('leyyo.core.Integer')
  minutes!: number;

  @Field('number')
  priceEur!: number;

  @Field('leyyo.core.PlainText | undefined')
  voucher?: string;
}

// The committed module, from before the change.
const quoteServiceNumbers: ProtoNumbers = {
  messages: { QuoteDto: { numbers: { minutes: 1, priceEur: 2, discountEur: 3 }, reserved: [] } },
  enums: {},
};

@GrpcApi('velo.pricing.v1.QuoteService', { numbers: quoteServiceNumbers })
class QuoteApi {
  @Rpc()
  @Input(QuoteDto)
  @Output(QuoteDto)
  quote(input: QuoteDto): Promise<QuoteDto> {
    return rpcContract(input);
  }
}

const files = grpcContract.files(QuoteApi, quoteServiceNumbers);
const lines = files.proto.split('\\n');
out('the message', lines.slice(lines.indexOf('message QuoteDto {'), lines.indexOf('message QuoteDto {') + 6));
out('the new numbers', files.numbers.slice(files.numbers.indexOf('=') + 1).replace(/\\s+/g, ' ').trim());

@GrpcApi('velo.pricing.v1.DraftService')
class DraftApi {
  @Rpc()
  @Input(QuoteDto)
  @Output(QuoteDto)
  quote(input: QuoteDto): Promise<QuoteDto> {
    return rpcContract(input);
  }
}
try {
  grpcContract.viewOf(DraftApi);
} catch (e) {
  out('served without numbers', (e as DeveloperError).code);
}

class RouteDto {
  @Field('[number, number]')
  from!: [number, number];
}
@GrpcApi('velo.maps.v1.RouteService')
class RouteApi {
  @Rpc()
  @Input(RouteDto)
  @Output(RouteDto)
  route(input: RouteDto): Promise<RouteDto> {
    return rpcContract(input);
  }
}
try {
  grpcContract.files(RouteApi);
} catch (e) {
  out('a tuple', (e as DeveloperError).code);
}`,
      },
      {
        id: 'grpc-numbers-test',
        title: 'The check that writes the files',
        intro:
          'The numbers module and the `.proto` are written by a test of the package, so a change of a DTO shows up in the review as a change of both files, and CI fails when someone forgets to commit them.',
        kind: 'code',
        code: `// test/quote-proto.test.ts
import { expect, test } from 'vitest';
import { grpcContract } from '@leyyo/grpc';
import { QuoteApi } from '../src/quote.api.ts';
import { quoteServiceNumbers } from '../src/gen/quote-service.numbers.ts';

test('[pricing-t1] the .proto of QuoteApi is up to date', async () => {
  const files = grpcContract.files(QuoteApi, quoteServiceNumbers);
  await expect(files.proto).toMatchFileSnapshot(\`../proto/\${files.protoPath}\`);
  await expect(files.numbers).toMatchFileSnapshot(\`../src/gen/\${files.numbersPath}\`);
});`,
        result:
          '`npm run test:fix` writes `proto/velo/pricing/v1/quote_service.proto` and `src/gen/quote-service.numbers.ts`; `npm run check` fails while either is behind the DTOs.',
      },
    ],
    nest: 'The `.proto` is written by hand, so its numbers are too; nothing stops a reused number but a review or `buf breaking` set up by the team.',
  },
  {
    id: 'grpc-web',
    level: 'scale',
    label: 'gRPC-Web for browsers on the HTTP port',
    summary:
      "Browsers cannot speak gRPC. Importing `@leyyo/grpc-web` is the whole setup: `GrpcWebHost` adds a route to the HTTP server of `@leyyo/server` at bootstrap, `POST /{basic-name}/grpc-web/:service/:method`, and serves every mounted gRPC service there as gRPC-Web over HTTP/1.1, with the same handlers, middleware, errors and request checks; `GRPC_WEB_PATH` (`GrpcWebConfig`, `grpc-web` by default) moves it. A browser client (Connect-Web's `createGrpcWebTransport`, or grpc-web) takes `https://{gateway}/{basic-name}/grpc-web` as its base URL, through the same gateway and Ingress as the HTTP routes, with no Envoy in front. A gRPC server provider is still attached as usual. The CORS options of the HTTP server allow the headers of gRPC-Web (`content-type`, `x-grpc-web`, `x-user-agent`, `grpc-timeout`) and expose `grpc-status` and `grpc-message`. A server stream is written frame by frame, the trailers frame last; a browser that goes away aborts the handler's signal at once, and one that stops reading is cut after `streamWriteStallMs` of the HTTP server (60 s). Client-streaming and bidi methods have no form in gRPC-Web. A request is read within the smaller of the gRPC server's `maxReceiveMessageBytes` and the HTTP server's `bodyLimitBytes` (1 MiB): above the HTTP limit the HTTP server answers 413 (the browser sees `UNKNOWN`), so raise `.http({ bodyLimitBytes })` for larger requests. The baggage of a browser's call is trusted only as the HTTP server trusts its own routes. Without an HTTP server the mount is the developer error `leyyo.grpc.web.no-server`.",
    examples: [
      {
        id: 'grpc-web-call',
        title: 'A browser’s call, answered by the HTTP server',
        intro:
          'The fleet dashboard runs in a browser, which can’t speak HTTP/2 gRPC. gRPC-Web serves the same controllers on the HTTP port. The in-memory HTTP provider stands for Fastify; the frame is what a gRPC-Web client sends, here with the JSON codec so it reads as text.',
        kind: 'run',
        logs: false,
        code: `// src/bikes/bike.api.ts
import { Field, Input, Output } from '@leyyo/core';
import { GrpcApi, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectServerProvider } from '@leyyo/grpc-connect';
import { grpcWeb } from '@leyyo/grpc-web';
import { MemoryHttpProvider } from '@leyyo/server';

class BikeIdDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

class BikeDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('number')
  perHourEur!: number;
}

const numbers: ProtoNumbers = {
  messages: {
    BikeIdDto: { numbers: { bikeId: 1 }, reserved: [] },
    BikeDto: { numbers: { id: 1, perHourEur: 2 }, reserved: [] },
  },
  enums: {},
};

@GrpcApi('velo.rental.v1.BikeService', { numbers })
class BikeApi {
  @Rpc()
  @Input(BikeIdDto)
  @Output(BikeDto)
  getBike(input: BikeIdDto): Promise<BikeDto> {
    return rpcContract(input);
  }
}

@GrpcController(BikeApi)
class BikeGrpc extends BikeApi {
  override async getBike(input: BikeIdDto): Promise<BikeDto> {
    return Object.assign(new BikeDto(), { id: input.bikeId, perHourEur: 4 });
  }
}

const http = MemoryHttpProvider.create().http({ contextPath: 'rental-api' }).attach();
// src/main.ts
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
grpcWeb.mount(); // GrpcWebHost does it at bootstrap
grpcServer.mount({ controllers: [BikeGrpc] }); // hide
await grpcServer.listen();
out('the route', grpcWeb.path);

const json = new TextEncoder().encode(JSON.stringify({ bikeId: 'b-17' }));
const body = new Uint8Array(5 + json.length);
new DataView(body.buffer).setUint32(1, json.length); // flag 0, then the length
body.set(json, 5);
const reply = await http.inject({
  method: 'POST',
  path: '/rental-api/grpc-web/velo.rental.v1.BikeService/GetBike',
  headers: { 'content-type': 'application/grpc-web+json', 'x-grpc-web': '1' },
  body,
});
const bytes = reply.body as Uint8Array;
const frames: string[] = [];
for (let at = 0; at < bytes.length; ) {
  const length = new DataView(bytes.buffer, bytes.byteOffset + at + 1, 4).getUint32(0);
  frames.push(new TextDecoder().decode(bytes.slice(at + 5, at + 5 + length)).trim());
  at += 5 + length;
}
out('the answer', { status: reply.status, contentType: reply.contentType, frames });
await grpcServer.close(); // hide`,
      },
    ],
    nest: 'Nothing is built in: the usual answer is an Envoy (or grpcwebproxy) next to every service, translating gRPC-Web to gRPC, deployed and configured on its own.',
  },
  {
    id: 'operations',
    level: 'scale',
    principles: ['12f-9', 'graceful-degradation'],
    label: 'Draining, metrics and slow calls',
    summary:
      "`GrpcServerHost` mounts the controllers of the application it runs in (the `@GrpcController` classes its container sees, never every controller of the process: an application with its own `classes` lists them there, and one only imported is no longer served; `grpcServer.mount({ container })` or `{ controllers }` by hand, `grpcServer.mount()` the global container) on `@OnReady` and listens on `@OnServe`; on `@OnDrain` it stops taking calls and waits up to `drainTimeoutMs` (10 000) for the running ones (grpc-js `tryShutdown`, Connect closing its HTTP/2 sessions), then cuts the rest; the health service turns `NOT_SERVING` first. `GrpcClientHost` checks the client setups at bootstrap (`leyyo.grpc.client.no-provider` when there are clients but no client provider) and closes every channel at shutdown. `grpcServer.listen()` starts the provider once: a second call while it starts, or after it listens, gets the same address, a failed start is tried again by the next call, and `close()` waits for a start still under way. `close()` forgets the handlers, so a later `mount` starts anew. `grpcMetrics` creates its metrics through `metricFactory` of `@leyyo/core` once a metrics package is plugged in, with the names of grpc-ecosystem so existing dashboards fit: `grpc_server_handled_total` (`grpc_service`, `grpc_method`, `grpc_code`) and `grpc_server_handling_seconds` (`grpc_service`, `grpc_method`); a call is counted once when it ends, a stream when its last message is sent, and the health service's own calls are not counted. The labels carry the `grpc_` prefix because `@leyyo/app-infra` adds `service` (the application) to every metric. On the client, `durationThreshold: { warnMs, errorMs }` grades every call (on the provider, the client or the call, the nearest wins): a call over a threshold that did not fail is logged by `leyyo.grpc.GrpcClient` as `warn` or `error`, and an error carries `durationMs` and `durationKind`; a stream is measured when it ends.",
    examples: [
      {
        id: 'grpc-metrics',
        title: 'Two calls, as the metrics count them',
        intro:
          'The on-call dashboard of the lock service shows calls by method and status, and the slow ones in the log. The metrics count calls by method and code; a call over `durationThreshold` is logged as slow. The recording infra keeps what was measured; the observed seconds are left out.',
        kind: 'run',
        logs: false,
        code: `// src/locks/lock.api.ts
import { Field, Input, NotFoundError, Output } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { GrpcApi, GrpcClient, GrpcController, grpcServer, Rpc, rpcContract } from '@leyyo/grpc';
import type { ProtoNumbers } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class BikeIdDto {
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

const numbers: ProtoNumbers = { messages: { BikeIdDto: { numbers: { bikeId: 1 }, reserved: [] } }, enums: {} };

@GrpcApi('velo.rental.v1.LockService', { numbers })
class LockApi {
  @Rpc()
  @Input(BikeIdDto)
  @Output(BikeIdDto)
  unlock(input: BikeIdDto): Promise<BikeIdDto> {
    return rpcContract(input);
  }
}

@GrpcController(LockApi)
class LockGrpc extends LockApi {
  override async unlock(input: BikeIdDto): Promise<BikeIdDto> {
    if (input.bikeId === 'b-99') throw new NotFoundError('No such bike', { bikeId: input.bikeId });
    return input;
  }
}

// src/main.ts
const infra = testTool.infra(); // what @leyyo/app-infra plugs in
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000, durationThreshold: { warnMs: 500, errorMs: 2_000 } }).attach();
grpcServer.mount({ controllers: [LockGrpc] }); // hide
const address = await grpcServer.listen(); // hide
// src/locks/locks.client.ts
const locks = GrpcClient.create('locks').contract(LockApi).target(\`127.0.0.1:\${address?.port}\`).attach();
await locks.call('unlock', { bikeId: 'b-17' });
await locks.call('unlock', { bikeId: 'b-99' }).catch(() => undefined);
await grpcServer.close(); // hide

const handled = infra.metrics.get('grpc_server_handled_total');
const seconds = infra.metrics.get('grpc_server_handling_seconds');
out('grpc_server_handled_total', handled?.calls.map((c) => ({ op: c.op, labels: c.labels, value: c.value })));
out('grpc_server_handling_seconds', seconds?.calls.map((c) => ({ op: c.op, labels: c.labels })));`,
      },
      {
        id: 'grpc-lifecycle',
        title: 'In an application',
        intro:
          'Kubernetes sends SIGTERM and gives the pod 30 seconds. On drain the server answers `NOT_SERVING`, takes no new calls and waits up to `drainTimeoutMs` for the running ones; the clients close their channels on shutdown.',
        kind: 'code',
        code: `// src/main.ts
import '@leyyo/app-infra'; // readiness and /metrics, plugged into the core
GrpcJsServerProvider.create().grpc({ port: 50052, drainTimeoutMs: 20_000 }).attach();
GrpcJsClientProvider.create().client({ timeoutMs: 5_000, durationThreshold: { warnMs: 300, errorMs: 2_000 } }).attach();
await app.start(); // GrpcServerHost: mount on @OnReady, listen on @OnServe

// SIGTERM: @OnDrain -> NOT_SERVING, no new calls, up to 20 s for the running ones, then cut;
// @OnShutdown -> GrpcClientHost closes every channel.`,
        result:
          "Give the pod's `terminationGracePeriodSeconds` more than `drainTimeoutMs`, so Kubernetes never kills a drain that is still waiting.",
      },
    ],
    nest: 'Closing the microservice stops the grpc-js server; waiting for running calls with a limit, Prometheus metrics and slow-call logs are left to the team.',
  },
  {
    id: 'hub-endpoints',
    level: 'scale',
    label: 'Who calls whom, on the hub',
    summary:
      "The server and the clients report their methods with `callEndpointTool` of `@leyyo/core` on the hub's area `calls` (`grpc.endpoint-declared`, `grpc.endpoint-observed`), so the central application draws who calls whom. The target is always the method's template, `velo.rental.v1.BikeService/GetBike`, never an address; `tech` is the library of the provider (`grpc-js`, `connect`). A server declares every method a controller serves when it is mounted (`role: 'server'`; the built-in health service is not); a client declares every method of its service when it is attached, or at the start when the provider comes later (`role: 'client'`, `source`: the client's name). `remote` of a client's endpoints is the service it calls: the `remote` option, else the first label of the target's host when it is a name (`bike-service` from `bike-service.rental.svc.cluster.local:50052`); an IP address or `localhost` names none. The first call of a method reports it as observed; every later call is one boolean write. Counts and durations are in the metrics. Without a transport of the hub for the area `calls` (or the default) nothing is kept, sent or read (`@leyyo/core` 2.0.271); a hub attached after the mount and the clients still learns them, as the server gives the methods it serves and the pool the clients declared so far (`callEndpointTool.registerSource`), so no `leyyo.core.hub.endpoints.early` warning names gRPC.",
    examples: [
      {
        id: 'grpc-remote',
        title: 'Who calls whom, on the hub',
        intro:
          'The platform’s map of services shows who calls whom. Each client names the service it calls from its target: the service of a cluster address, the short name, or a name given for a plain address.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { GrpcClient, Health } from '@leyyo/grpc';
import { ConnectClientProvider } from '@leyyo/grpc-connect';

ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
const remoteOf = (name: string, target: string, remote?: string) =>
  GrpcClient.create(name).service(Health).target(target).options({ tls: true, ...(remote === undefined ? {} : { remote }) }).attach().remote ?? null;

out('a service of the cluster', remoteOf('a', 'bike-service.rental.svc.cluster.local:50052'));
out('a short name', remoteOf('b', 'pricing:50052'));
out('an address', remoteOf('c', '10.0.4.7:50052'));
out('an address, named', remoteOf('f', '10.0.4.7:50052', 'stock-service'));`,
      },
    ],
    nest: 'No such report; a service map comes from tracing, after the calls happened.',
  },
  {
    id: 'bound-contract',
    level: 'extend',
    label: 'A contract of another .proto',
    summary:
      "A service written by another team or in another language is called, or served, with DTOs too: a contract bound to its generated service, `@GrpcApi('velo.rental.v1.BikeService', { service: BikeService })`, takes its messages as they are (`grpcContract.viewOf(HealthApi).service` is the generated `Health` itself, `isBound` is `true`), so the wire is the other side's, and its DTOs become those messages and back: 64-bit integers are `integer` numbers, `Timestamp` a `date`, an enum a literal without its prefix (`BIKE_STATE_ON_HOLD` → `on-hold`), each member of a `oneof` an optional field, `bytes` a `Uint8Array`. It needs no numbers and has no `.proto` of its own (`grpcContract.files` of it is `leyyo.grpc.contract.bound`), and its name must be the service's (`leyyo.grpc.contract.other-service`). A client of it is external on its own, like a client of the generated service, since the other `.proto` may be a third party’s: it sends no correlation id and no `baggage` and revives no errors. When the service is another team’s of the same system, the client says `.options({ audience: 'internal' })` (the section “A service of someone else”). The protovalidate rules of the other `.proto` still hold on the server. `leyyo generate grpc-api Bike --from-proto proto/velo/rental/v1/bike_service.proto --service-from gen/velo/rental/v1/bike_service_pb.ts` writes it: a DTO per message, a literal per enum and the contract, read from the `.proto` with `buf build`; generate the service first with `leyyo proto`.",
    examples: [
      {
        id: 'grpc-bound',
        title: 'The health protocol, called with DTOs',
        intro:
          'Velo’s ops tool calls the standard health service of every gRPC server, a `.proto` Leyyo does not own. Bound to DTOs it is called like any contract, and its enum `ServingStatus` becomes a literal.',
        kind: 'run',
        logs: false,
        code: `// src/ops/health.api.ts
import { type DeveloperError, Field, Input, Output } from '@leyyo/core';
import { GrpcApi, GrpcClient, grpcContract, grpcServer, Health, Rpc, rpcContract } from '@leyyo/grpc';
import { ConnectClientProvider, ConnectServerProvider } from '@leyyo/grpc-connect';

class CheckDto {
  @Field('leyyo.core.PlainText')
  service!: string;
}

class StatusDto {
  @Field("'unknown' | 'serving' | 'not-serving' | 'service-unknown'")
  status!: string;
}

@GrpcApi('grpc.health.v1.Health', { service: Health })
class HealthApi {
  @Rpc()
  @Input(CheckDto)
  @Output(StatusDto)
  check(input: CheckDto): Promise<StatusDto> {
    return rpcContract(input);
  }
}

// src/main.ts
ConnectServerProvider.create().grpc({ port: 0, host: '127.0.0.1' }).attach();
ConnectClientProvider.create().client({ timeoutMs: 5_000 }).attach();
grpcServer.mount({ controllers: [] }); // hide
const address = await grpcServer.listen(); // hide

// src/ops/health.client.ts
const health = GrpcClient.create('health').contract(HealthApi).target(\`127.0.0.1:\${address?.port}\`).attach();
out('as DTO data', await health.asContract(HealthApi).check(Object.assign(new CheckDto(), { service: '' })));
out('isBound', grpcContract.viewOf(HealthApi).isBound);
try {
  grpcContract.files(HealthApi);
} catch (e) {
  out('a .proto of it', (e as DeveloperError).code);
}
await grpcServer.close(); // hide`,
      },
    ],
    nest: 'Nest has no notion of a contract class; a client of another team’s service uses its generated interfaces as they are, with `Long` or string 64-bit numbers and enum numbers.',
  },
  {
    id: 'wire',
    level: 'extend',
    label: 'The wire: statuses and messages',
    summary:
      "`grpcStatus` turns errors into gRPC failures and back, for a provider or a transport of your own: `codeOf(httpStatus)` and `statusOf(grpcCode)` map the statuses (the table below; any other 4xx is `FAILED_PRECONDITION`, the rest `INTERNAL`), `nameOf(code)` names a code, `failureOf(publicError, status, locale?)` makes the `GrpcFailure` (`code`, `message`, `details` as `GrpcDetail`s: the packed `type` and `value`), with a `google.rpc.LocalizedMessage` when `locale` is given and the error is not a hidden `leyyo.core.InternalError`, `errorOf(failure)` reads the Leyyo error back (`undefined` when it carries none or its bytes are broken), `localeOf(failure)` the locale of its texts, and `toStatusBin` / `fromStatusBin` write and read `grpc-status-details-bin`; `fromStatusBin` never throws, bytes that are no `google.rpc.Status` give a failure without details. `ERROR_DOMAIN` (`leyyo`) and `JSON_KEYS` (`$json`) are the constants of the `ErrorInfo`; a remote key named `__proto__`, `constructor` or `prototype` is dropped. The items of a `MultipleError` come back with their names, messages and params: the status message is the `MultipleError`'s own, so each item carries its message in its `ErrorInfo` under `$message` (left out of its params); only the first level of items travels. `messageTool.restore(schema, plain)` makes the message of a handler's answer again from the plain data `compileHandler` made of it (bigints were strings, bytes objects of their indexes), leaving out fields the schema does not have.",
    examples: [
      {
        id: 'grpc-wire',
        title: 'An error there and back',
        intro:
          'A team writing its own provider asked what goes on the wire for an error. This is what a provider does with the failure of a call, without a network: the status, the message and `ErrorInfo` with the name of the class, and the class again on the other side.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rent.errors.ts
import { ConflictError, defineNamespace, ErrorDef, MultipleError, NotFoundError } from '@leyyo/core';
import { ERROR_DOMAIN, grpcStatus, JSON_KEYS } from '@leyyo/grpc';

const FQN = defineNamespace('velo.rental');

@ErrorDef(FQN, { message: 'Bike {{bikeId}} is already rented' })
class BikeRentedError extends ConflictError {}

out('codes', [400, 401, 403, 404, 409, 412, 422, 429, 451, 499, 501, 503, 504, 500].map((status) => \`\${status} \${grpcStatus.nameOf(grpcStatus.codeOf(status))}\`));
out('back', [3, 5, 10, 11, 14, 15].map((code) => \`\${grpcStatus.nameOf(code)} \${grpcStatus.statusOf(code)}\`));

const error = new BikeRentedError({ bikeId: 'b-17', since: [9, 30] });
const failure = grpcStatus.failureOf(error.toPublicJSON(), 409, 'de');
out('the failure', { code: failure.code, message: failure.message, details: failure.details.map((d) => d.type) });
const bin = grpcStatus.toStatusBin(failure);
const read = grpcStatus.fromStatusBin(failure.code, failure.message, bin);
out('read back', { error: grpcStatus.errorOf(read), locale: grpcStatus.localeOf(read) });
out('the constants', { ERROR_DOMAIN, JSON_KEYS });

const both = MultipleError.of([new NotFoundError('No such bike', { bikeId: 'b-2' }), new NotFoundError('No such dock', { dockId: 'd-9' })]);
const many = grpcStatus.failureOf(both.toPublicJSON(), 404);
out('a MultipleError', { details: many.details.length, items: grpcStatus.errorOf(many)?.items });
out('broken bytes', grpcStatus.fromStatusBin(13, 'boom', new Uint8Array([255, 1, 2])));`,
      },
    ],
    nest: '`RpcException` carries a code and a message; `google.rpc.Status` details are packed and unpacked by hand with the generated `Any` types.',
  },
  {
    id: 'own-provider',
    level: 'extend',
    principles: ['solid-o', 'solid-d'],
    label: 'A provider of your own',
    summary:
      'A server provider extends `GrpcServerProvider` (area `grpc-server`) and implements three methods: `addService(route)` for every `GrpcServiceRoute` before `listen` (its `service`, the `methods` with a handler, and `handle(method, call)`, which never throws), `listen()` giving the `GrpcAddress`, and `close()` waiting at most `drainTimeoutMs`. A call reaches `handle` as a `GrpcInbound`: the decoded `message` (unary, server stream) or `messages` (client stream, bidi), text `metadata` in lower case, `peer`, `deadline`, a `signal`, and `isBaggageTrusted` when the transport decides it itself. The answer is a `GrpcOutcome`: a `message`, a `stream` (a `GrpcStream`, which never throws while iterating and says `failure` after), or a `failure`; `metadata` are the response headers to send before the first message (`content-language`). Its setup extends `GrpcServerSetup` (`.grpc(...)`), with `GrpcServerSetupOptions`. A client provider extends `GrpcClientProvider` (area `grpc-client`) and opens a `GrpcChannel` per target (`open(target, tls?)`): `unary`, `serverStream`, `clientStream`, `bidiStream` and `close`, each taking a resolved `GrpcCallRequest` (`metadata`, `timeoutMs`, `deadline`, `signal`) and never throwing for a failed call (`GrpcReply`). Its setup extends `GrpcClientSetup` (`.client(...)`, `GrpcClientSetupOptions`). `connectServices` of `@leyyo/grpc-connect` turns routes into Connect service implementations (with its `peerKey` and `baggageTrustKey` context values), as `@leyyo/grpc-web` reuses it on the HTTP server; `grpcServer.routes` gives the mounted routes to such a transport. `grpcSuite` of `@leyyo/grpc-testing` proves a provider on a real port, with `SuiteService` and `CheckedService` as its services.',
    examples: [
      {
        id: 'grpc-own-provider',
        title: 'The skeleton of a server provider',
        intro:
          'Velo’s kiosks talk to a local agent over a Unix socket that no gRPC library here serves. A provider adapts it: it registers the routes the server gives it and hands each call to `route.handle`, and the shared suite proves it behaves like the others.',
        kind: 'code',
        code: `// src/uds/uds-server.provider.ts
import { GrpcServerProvider, GrpcServerSetup } from '@leyyo/grpc';
import type { GrpcAddress, GrpcServerSetupOptions, GrpcServiceRoute } from '@leyyo/grpc';

export class UdsServerProvider extends GrpcServerProvider<MyServer> {
  readonly native: MyServer;

  static create(name?: string): GrpcServerSetup<UdsServerProvider> {
    return new GrpcServerSetup(name, (options: GrpcServerSetupOptions, n) => new UdsServerProvider(n, options));
  }

  protected constructor(name: string | undefined, options: GrpcServerSetupOptions) {
    super('uds', name, options.grpc); // checks port, limits, tls
    this.native = new MyServer({ maxMessageBytes: this.maxReceiveMessageBytes });
  }

  addService(route: GrpcServiceRoute): void {
    for (const method of route.methods) {
      this.native.on(\`/\${route.service.typeName}/\${method.name}\`, (call) =>
        route.handle(method, { message: call.decode(method.input), metadata: call.metadata, signal: call.signal }),
      );
    }
  }

  listen(): Promise<GrpcAddress> {
    return this.native.listen(this.host, this.port);
  }

  close(): Promise<void> {
    return this.native.drain(this.drainTimeoutMs);
  }
}

// test/uds.test.ts: the shared suite every provider passes (@leyyo/grpc-testing, a dev dependency)
import { grpcSuite } from '@leyyo/grpc-testing';

grpcSuite(1, () => UdsServerProvider.create().grpc({ port: 0 }).attach(), () => ConnectClientProvider.create().attach());`,
        result:
          'The suite serves its controller of `SuiteService` and calls it through `GrpcClient`: the four call kinds, errors by name, deadlines, cancels, metadata, limits and health. `grpcTestTls()` gives it throwaway certificates for the TLS tests.',
      },
    ],
    nest: 'A custom transport implements `CustomTransportStrategy` and its own client proxy; Nest’s gRPC features (streams, metadata, errors) are not reusable for it.',
  },
  {
    id: 'editor',
    level: 'extend',
    label: 'Contracts checked against their .proto in the editor',
    summary:
      'With `@leyyo/cli-ts` in the project (`leyyo editor` sets it up), `@leyyo/grpc` brings its editor features through `"leyyo": { "editor": { "entry": "./dist/editor/index.js" } }` (the `./editor` export): every `@GrpcApi` contract and the DTOs of its `@Input` and `@Output` are compared with the `.proto` while they are typed, the `.proto` read from the disk and read again when it changes. For a code-first contract the `.proto` is where its test writes it, and a difference means the `.proto` is behind (`npm run test:fix`). For a bound contract it is the file named in the header of the generated service (`@generated from file …`), the truth: a missing scalar field gets a fix that adds it, an extra one a fix that removes it. The warnings: `leyyo.grpc.proto` (no `.proto`, or no such service in it), `leyyo.grpc.method` (a method on one side only; one of a bound `.proto` the contract does not serve is a suggestion), `leyyo.grpc.stream`, `leyyo.grpc.message` (a DTO that is not the method\'s message), `leyyo.grpc.field` and `leyyo.grpc.field-type` (`leyyo.core.Integer` is any integer type, `number` a `double` or `float`, `date` a `Timestamp`; `unknown` is not compared). A finding on a DTO shows in the DTO\'s file.',
    examples: [
      {
        id: 'grpc-editor',
        title: 'A DTO that drifted from the other team’s .proto',
        intro:
          'The pricing team added `currency` to their `.proto` and changed a type, and Velo’s DTO still had the old shape. The editor plugin compares a bound DTO with the `.proto` as you type and offers a quick fix.',
        kind: 'code',
        code: `// proto/velo/pricing/v1/quote_service.proto (theirs)
message Quote {
  int64 minutes = 1;
  double price_eur = 2;
  string currency = 3; // new
}

// src/quote.dto.ts (ours)
export class QuoteDto {
  @Field('leyyo.core.Integer')
  minutes!: number;

  @Field('leyyo.core.PlainText')
  priceEur!: string;
}`,
        result:
          "`leyyo.grpc.field-type` on `priceEur` (`double` in the `.proto`), `leyyo.grpc.field` on the class (`currency` is missing), with a quick fix that adds `@Field('leyyo.core.PlainText') currency!: string;`.",
      },
    ],
    nest: 'Nothing compares the hand-written interfaces with the `.proto` loaded at run time; a difference shows up on the wire.',
  },
];

/** The options of `.grpc(...)`, the same for every server provider. */
export const GRPC_SERVER_OPTIONS = [
  { name: 'port', value: '50052', what: '0 picks a free port; at most 65535' },
  { name: 'host', value: "'0.0.0.0'", what: 'the address to listen on' },
  {
    name: 'maxReceiveMessageBytes',
    value: '4 194 304',
    what: 'the largest request; a larger one is answered `RESOURCE_EXHAUSTED`',
  },
  { name: 'maxSendMessageBytes', value: '4 194 304', what: 'the largest answer' },
  {
    name: 'drainTimeoutMs',
    value: '10 000',
    what: 'how long closing waits for the running calls before it cuts them',
  },
  { name: 'health', value: 'true', what: 'serves `grpc.health.v1.Health` for `grpc:` probes' },
  {
    name: 'reflection',
    value: 'false',
    what: 'serves `grpc.reflection.v1` and `v1alpha` for grpcurl and Postman',
  },
  {
    name: 'tls',
    value: 'none',
    what: '`cert` and `key`, and `ca` with `isClientCertRequired` for mutual TLS; plaintext without it',
  },
  {
    name: 'isBaggageTrusted',
    value: '`GRPC_SERVER_IS_BAGGAGE_TRUSTED`',
    what: "reads the callers' W3C `baggage` into their calls; else `PROPAGATION_TRUSTED_KINDS` decides",
  },
] as const;

/** The options of a `GrpcClient` (`.options(...)`) and of one call. */
export const GRPC_CLIENT_OPTIONS = [
  {
    name: 'timeoutMs',
    where: 'provider, client, call',
    what: "the deadline; the call's, else the client's, else the provider's; never later than the deadline of the call it is made in",
  },
  {
    name: 'durationThreshold',
    where: 'provider, client, call',
    what: '`{ warnMs, errorMs }`: a slower call is logged `warn` or `error`',
  },
  { name: 'metadata', where: 'client, call', what: 'text metadata; keys in lower case, no `-bin`' },
  { name: 'signal', where: 'call', what: 'cancels the call: `GrpcClientCanceledError`' },
  {
    name: 'audience',
    where: 'client',
    what: 'who it calls: `internal` gets the call’s context and its errors are revived, `external` neither; `internal` for a code-first contract, `external` otherwise (a generated service, or a contract bound to one)',
  },
  {
    name: 'shouldSendCorrelationId',
    where: 'client',
    what: 'sends the correlation id of the current context; follows the `audience` (on for `internal`)',
  },
  {
    name: 'shouldPropagate',
    where: 'client',
    what: 'sends the `propagate` context fields in `baggage`; follows `shouldSendCorrelationId`',
  },
  {
    name: 'shouldPassAuthErrors',
    where: 'client',
    what: 'passes `UNAUTHENTICATED` and `PERMISSION_DENIED` on as 401 and 403 instead of `GrpcClientUpstreamError` (502); follows the `audience` (on for `internal`)',
  },
  {
    name: 'remote',
    where: 'client',
    what: 'the service it calls, for the hub; else the first label of the target host',
  },
  {
    name: 'tls',
    where: 'client',
    what: "`true` (the system's CAs) or `ca`, `cert`, `key`, `serverName`; plaintext without it",
  },
] as const;

/** The gRPC status of an error's HTTP status, and back for a failure without a Leyyo error. */
export const GRPC_STATUS_MAP = [
  { http: '400, 422', grpc: 'INVALID_ARGUMENT', back: '400 (`OUT_OF_RANGE` too)' },
  { http: '401', grpc: 'UNAUTHENTICATED', back: '401' },
  { http: '403', grpc: 'PERMISSION_DENIED', back: '403' },
  { http: '404', grpc: 'NOT_FOUND', back: '404' },
  { http: '409', grpc: 'ALREADY_EXISTS', back: '409 (`ABORTED` too)' },
  { http: '412, any other 4xx', grpc: 'FAILED_PRECONDITION', back: '412' },
  { http: '413, 429', grpc: 'RESOURCE_EXHAUSTED', back: '429' },
  { http: '499', grpc: 'CANCELLED', back: '499' },
  { http: '501', grpc: 'UNIMPLEMENTED', back: '501' },
  { http: '503', grpc: 'UNAVAILABLE', back: '503' },
  { http: '504', grpc: 'DEADLINE_EXCEEDED', back: '504' },
  { http: '500 and every other', grpc: 'INTERNAL', back: '500 (`UNKNOWN`, `DATA_LOSS` too)' },
] as const;

/** The developer errors of the setup, by key below `leyyo.grpc.`. */
export const GRPC_DEV_ERRORS = [
  { key: 'no-server', when: 'gRPC controllers but no server provider attached' },
  {
    key: 'invalid-service',
    when: '`@GrpcController` given something that is no service or contract',
  },
  { key: 'invalid-method', when: '`@GrpcMethod` with a name that is not lowerCamelCase' },
  { key: 'unknown-method', when: '`@GrpcMethod` names a method the service does not have' },
  { key: 'duplicate-method', when: 'two handlers for one method' },
  { key: 'each-not-bidi', when: '`each` on a method that is not bidi' },
  {
    key: 'wrong-answer',
    when: 'a streaming handler returns no stream, or a unary one returns one (the call fails `INTERNAL`)',
  },
  {
    key: 'invalid-options',
    when: 'a port, a byte limit or a time of the server setup out of range',
  },
  { key: 'invalid-tls', when: 'TLS options that do not go together' },
  { key: 'invalid-rules', when: 'protovalidate rules that do not compile' },
  {
    key: 'not-implemented',
    when: 'the body of a contract method ran: the controller does not override it',
  },
  {
    key: 'contract.no-numbers',
    when: 'a code-first contract served or called without its numbers',
  },
  {
    key: 'contract.unsupported-type',
    when: 'a DTO field the `.proto` cannot hold (a tuple, a mixed union, a generic DTO)',
  },
  { key: 'contract.invalid-name', when: '`@GrpcApi` without the package in the full name' },
  { key: 'contract.no-methods', when: 'a contract without `@Rpc` methods' },
  { key: 'contract.duplicate-message', when: 'two DTOs of a contract with one message name' },
  { key: 'contract.not-a-contract', when: 'a `.proto` asked of a class without `@GrpcApi`' },
  { key: 'contract.bound', when: 'a `.proto` asked of a contract bound to another service' },
  { key: 'contract.other-service', when: 'a bound contract whose name is not the service’s' },
  { key: 'client.no-provider', when: 'gRPC clients but no client provider, at bootstrap' },
  {
    key: 'client.missing-options',
    when: 'a client setup without `.service(...)` or `.target(...)`',
  },
  { key: 'client.invalid-target', when: 'a target that is not `host:port`' },
  { key: 'client.repeated-option', when: 'a setup method called twice' },
  { key: 'client.attached', when: 'a setup used after its `attach()`' },
  { key: 'client.duplicate-name', when: 'two clients of one name' },
  { key: 'client.not-found', when: '`grpcClients.get` of a name nobody attached' },
  {
    key: 'client.unknown-method',
    when: 'a call of a method the service does not have, or of another kind',
  },
  {
    key: 'client.missing-timeout',
    when: 'a call with no deadline on the call, the client or the provider',
  },
  {
    key: 'client.invalid-options',
    when: 'a timeout or a threshold that is not a positive whole number, or an `audience` that is neither `internal` nor `external`',
  },
  { key: 'client.invalid-metadata', when: 'a metadata key in upper case or a binary (`-bin`) one' },
  { key: 'client.other-contract', when: '`asContract` of a contract the client does not call' },
  { key: 'web.no-server', when: '`@leyyo/grpc-web` without an HTTP server' },
] as const;
