/**
 * The HTTP server page (`/http-server/`), in four parts: lists with paging, filters and sorting
 * (`limit` and `offset`, `POST .../filter`) and file uploads; versions of a route by media type,
 * the checks of the route table, the error answer and its filters, redirects and downloads; a
 * route a package adds, from
 * `@leyyo/common-http` served by `@leyyo/server`. Each example's code is shown as it is written
 * here and run as it is by `npm run examples:generate http-api` (`commands/examples.cjs`); its
 * outputs go into `http-api.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const HTTP_API_SECTIONS: readonly PiiSink[] = [
  {
    id: 'lists',
    level: 'beginner',
    label: 'Lists: paging, search, filters and sorting',
    summary:
      'A list is `GET /bikes?limit=&offset=` and answers `{ items, pagination }`; with a search, conditions or a sort it is `POST /bikes/filter?limit=&offset=` with them in the body, the paging still in the query. Why two forms: a plain page is a `GET` a browser, a cache and a log can read from its address alone; conditions and a sort are a structure (a field, an operator, several values, nested names), which a query string carries badly and a proxy may cut, so they go in the body of a `POST`, and the same route always means the same search. `limit` and `offset` out of range are corrected, never refused, and `pagination` tells what was used: `limit` is 20 when it is missing and at most 100, `offset` at most 2³¹ − 1 (`PAGE_LIMITS` of `@leyyo/common-http`, the same for every service, and shown in the schema of `PageQuery`). A condition names a field the list allows and an operator its type takes (`eq`, `gte`, `between`, `in`, `starts`, ...); anything else is a 400, so no field or operator reaches a query unchecked.',
    examples: [
      {
        id: 'http-api-lists',
        title: 'The bikes of a shop',
        intro:
          '`httpListFilter` applies a filter to records in memory; a store package does it in its query.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { Get, HttpFilterRequest, HttpList, httpListFilter, PageQuery, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

class BikeView {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') model!: string;
  @Field('leyyo.core.Integer') hourlyEur!: number;
}
const bikes = [
  ['b-1', 'Trail Blazer', 9],
  ['b-2', 'City Glide', 6],
  ['b-3', 'Cargo Mule', 12],
  ['b-4', 'Trail Runner', 8],
].map(([id, model, hourlyEur]) => Object.assign(new BikeView(), { id, model, hourlyEur }));
const fields = {
  model: { type: 'text', of: (b: BikeView) => b.model },
  hourlyEur: { type: 'number', of: (b: BikeView) => b.hourlyEur },
} as const;

@Controller({ path: '/bikes' })
@Public() // open on purpose; a route without security is closed in production
class BikesController {
  @Get()
  @Input(PageQuery)
  @Output(HttpList.type(BikeView))
  list(input: PageQuery): HttpList<BikeView> {
    return httpListFilter.page(bikes, input);
  }
  @Post('/filter')
  @Input(HttpFilterRequest)
  @Output(HttpList.type(BikeView))
  filter(input: HttpFilterRequest): HttpList<BikeView> {
    return httpListFilter.page(httpListFilter.apply(bikes, input, fields), input);
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] });
const short = (body: unknown) => {
  const list = body as HttpList<BikeView>;
  return { items: list.items.map((b) => b.id), pagination: list.pagination };
};
out('GET ?limit=2&offset=1', short((await app.inject({ method: 'GET', path: '/bikes?limit=2&offset=1' })).body));
out('GET ?limit=500', short((await app.inject({ method: 'GET', path: '/bikes?limit=500' })).body));
const filtered = await app.inject({
  method: 'POST',
  path: '/bikes/filter?limit=10',
  body: {
    query: 'trail',
    where: [{ name: 'hourlyEur', op: 'gte', values: [8] }],
    orderBy: [{ name: 'hourlyEur', direction: 'asc' }],
  },
});
out('POST /filter: trail, at least 8, cheapest first', short(filtered.body));
const refused = await app.inject({
  method: 'POST',
  path: '/bikes/filter',
  body: { where: [{ name: 'frameNo', op: 'eq', values: ['x'] }] },
});
out('a field the list does not allow', { status: refused.status, params: (refused.body as { params: unknown }).params });
await app.stop();`,
      },
    ],
    nest: 'Paging, filters and their checks are code of your own per controller; `@Query() limit` arrives as a string unless a pipe casts it.',
  },
  {
    id: 'versions',
    level: 'expert',
    label: 'Versions, by media type',
    summary:
      'A route that changes in a way old clients can not take gets a new version beside the old one: the same method and path, another method with `@Version(2)`. The version travels in the media types, never in the path: `Accept: application/json; version=2` for the answer, `Content-Type` for the body. No version is version 1, so clients written before stay as they are; a version the route does not have is a 406. The answer names its version in its `Content-Type`, except version 1, so old answers stay byte for byte, and says `Vary: Accept`, so a cache keeps one answer per version.',
    examples: [
      {
        id: 'http-api-versions',
        title: 'A bike, before and after its price became an object',
        intro: 'Three clients ask for the same path.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get, Version } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

class BikeV1 {
  @Field('leyyo.core.PlainText') model!: string;
  @Field('leyyo.core.Integer') hourlyEur!: number;
}
class Price {
  @Field('leyyo.core.Integer') amount!: number;
  @Field("'EUR' | 'TRY'") currency!: 'EUR' | 'TRY';
}
class BikeV2 {
  @Field('leyyo.core.PlainText') model!: string;
  @Field(Price) hourly!: Price;
}

@Controller({ path: '/bikes' })
@Public() // open on purpose; a route without security is closed in production
class BikesController {
  @Get('/b-1')
  @Output(BikeV1)
  one(): BikeV1 {
    return Object.assign(new BikeV1(), { model: 'Trail Blazer', hourlyEur: 9 });
  }
  @Get('/b-1')
  @Version(2)
  @Output(BikeV2)
  oneV2(): BikeV2 {
    return Object.assign(new BikeV2(), {
      model: 'Trail Blazer',
      hourly: Object.assign(new Price(), { amount: 9, currency: 'EUR' }),
    });
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] });
const result: Record<string, unknown> = {};
for (const accept of [undefined, 'application/json; version=2', 'application/json; version=3']) {
  const answer = await app.inject({ method: 'GET', path: '/bikes/b-1', headers: accept === undefined ? {} : { accept } });
  result[accept ?? 'no Accept'] = {
    status: answer.status,
    vary: answer.headers['Vary'],
    body: answer.status < 400 ? answer.body : (answer.body as { name: string }).name,
  };
}
out('three clients', result);
await app.stop();`,
      },
    ],
    nest: "`app.enableVersioning({ type: VersioningType.MEDIA_TYPE, key: 'v=' })` with `@Version('2')`; a request without a version reaches no versioned route unless a default version is set.",
  },
  {
    id: 'files',
    level: 'beginner',
    label: 'Uploaded files',
    summary:
      'A field marked `@Upload` takes a file of a multipart request, checked before the handler runs: too large is 413, a media type it does not take is 422. The handler gets it in the shape of the web’s `File` (name, type, size, the bytes or a stream), the same shape the typed client sends.',
    examples: [
      {
        id: 'http-api-files',
        title: 'A photo of a returned bike',
        intro: 'At most 1 KB, PNG or JPEG.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { Body, type HttpFile, Post, Upload } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

const seen: unknown[] = [];

class ReturnPhotoDto {
  @Body() @Field('leyyo.core.PlainText') note!: string;
  @Upload({ maxSizeBytes: 1024, types: ['image/png', 'image/jpeg'] })
  @Field('leyyo.http.HttpFile')
  photo!: HttpFile;
}

@Controller({ path: '/returns' })
@Public() // open on purpose; a route without security is closed in production
class ReturnsController {
  @Post('/r-1042/photo')
  @Input(ReturnPhotoDto)
  @Output('undefined')
  attach(input: ReturnPhotoDto): void {
    seen.push({ note: input.note, name: input.photo.name, type: input.photo.type, size: input.photo.size });
  }
}

const app = await testKit.app({ classes: [ReturnsController, HttpServerHost] });
const send = (file: File) =>
  app.inject({ method: 'POST', path: '/returns/r-1042/photo', body: { note: 'scratch on the frame' }, files: { photo: [file] } });
const result: Record<string, unknown> = {};
for (const [label, file] of Object.entries({
  'a small PNG': new File([new Uint8Array(200)], 'frame.png', { type: 'image/png' }),
  'a large PNG': new File([new Uint8Array(5000)], 'frame.png', { type: 'image/png' }),
  'a PDF': new File([new Uint8Array(200)], 'frame.pdf', { type: 'application/pdf' }),
})) {
  const answer = await send(file);
  result[label] = answer.status < 400 ? { status: answer.status, handlerGot: seen.at(-1) } : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('three uploads', result);
await app.stop();`,
      },
    ],
    nest: "`@UseInterceptors(FileInterceptor('photo'))` with `@UploadedFile(new ParseFilePipe({ validators: [...] }))`, on Express with multer.",
  },
  {
    id: 'input-shapes',
    level: 'expert',
    label: 'Where the fields of an input come from',
    summary:
      'A route takes one input, and the server works out once per route where each of its fields is read from. A DTO class says it with its decorators (`@Path`, `@Query`, `@Body`, `@Header`). An interface or a type alias has no decorators, so its fields come from its record in `src/assets/leyyo/types.json` (written by `leyyo gen`) and the records of the types it extends: a field named like a `:param` of the path is read from the path, every other one from the query for `GET` and `DELETE` and from the body for the other methods. A type without recorded fields (`unknown`, a string, a union) is taken as it is from the query or the body, with the path parameters added by name when it is an object; a route without an input type (`@RawInput`, or a handler that takes none) gets the request itself. The remote client of the same contract writes a call the same way, so both sides agree without a line of mapping. A package that builds requests or reads them itself (another transport, a gateway) asks for the same answer with `inputShapes.of(route)` of `@leyyo/common-http`: an `InputShape` of kind `fields`, `value` or `request`, with the source of every field.',
    examples: [
      {
        id: 'http-api-input-shapes',
        title: 'An interface as the input of two routes',
        kind: 'code',
        result:
          "GET fields [ 'bikeId: path', 'station: query' ]\nPATCH fields [ 'bikeId: path', 'station: body', 'note: body' ]",
        intro:
          'Code only: the records of the interfaces come from `leyyo gen`, which the examples of this page do not run. The comments say where each field is read from.',
        code: `import { Fqn } from '@leyyo/core';
import { Get, Patch } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';

export interface BikeQuery {
  bikeId: string; // GET /bikes/:bikeId -> the path
  station?: string; // GET -> the query: ?station=kadikoy
}

export interface BikeChange extends BikeQuery {
  note: string; // PATCH -> the body; bikeId still the path, station the body
}

@Fqn('velo.fleet.BikeController')
@Controller('bikes')
export class BikeController {
  @Get(':bikeId') get(input: BikeQuery) { return input; }
  @Patch(':bikeId') change(input: BikeChange) { return input; }
}

// In a package: the same answer the server and the remote client use.
import { inputShapes, routesOf } from '@leyyo/common-http';
for (const route of routesOf(BikeController)) {
  const shape = inputShapes.of(route);
  console.log(route.method, shape.kind, shape.sources.map((s) => \`\${s.field}: \${s.source}\`));
}`,
      },
    ],
    nest: 'Each parameter is decorated by hand (`@Param`, `@Query`, `@Body`), and the client side repeats the mapping.',
  },
  {
    id: 'route-checks',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'Routes checked once, when the table is built',
    summary:
      "The route table is checked as it is built, never per call: the same route twice, two routes one request can not tell apart (`/categories/:id` and `/categories/:slug`), a `:param` no field reads, body fields on a `GET` (proxies drop them), a 204 that declares an answer type (`@Output('undefined')` says it answers nothing, and that route stays open), and a route with neither security nor `@Public`. Each is a developer warning naming the handler, and the route it is about is closed: it answers 500 (a hidden `InternalError` to the client), while the other routes run, so one mistake never takes the service down. A route without security is closed only in production and staging; elsewhere it is the warning only. Routes are matched by specificity, the same on every provider: a fixed part wins over a `:param` at the same place, whatever order they were written in.",
    examples: [
      {
        id: 'http-api-route-checks',
        title: 'Four mistakes, and a fixed part that wins',
        intro: 'The warnings the start wrote, then what each route answers.',
        kind: 'run',
        logs: false,
        code: `import { Field, Input, Output } from '@leyyo/core';
import { Delete, Get, Path, Post, Status } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

class CategoryDto {
  @Path() @Field('leyyo.core.PlainText') category!: string;
}
class SlugDto {
  @Path() @Field('leyyo.core.PlainText') slug!: string;
}
class BrandDto {
  @Path() @Field('leyyo.core.PlainText') id!: string; // the path says :brandId
}
class CategoryView {
  @Field('leyyo.core.PlainText') category!: string;
}
class SlugView {
  @Field('leyyo.core.PlainText') slug!: string;
}
class BrandView {
  @Field('leyyo.core.PlainText') brand!: string;
}
class StockView {
  @Field('leyyo.core.Integer') inStock!: number;
}
class BikeIdDto {
  @Path() @Field('leyyo.core.PlainText') bikeId!: string;
}

@Controller({ path: '/catalog' })
@Public()
class CatalogController {
  @Get('/categories/:category') @Input(CategoryDto) @Output(CategoryView) one(input: CategoryDto): CategoryView {
    return { category: input.category };
  }
  @Get('/categories/all') @Output(CategoryView) all(): CategoryView {
    return { category: 'every one' };
  }
  @Get('/categories/:slug') @Input(SlugDto) @Output(SlugView) bySlug(input: SlugDto): SlugView {
    return { slug: input.slug };
  }
  @Get('/brands/:brandId') @Input(BrandDto) @Output(BrandView) brand(input: BrandDto): BrandView {
    return { brand: input.id };
  }
}
@Controller({ path: '/stock' })
class StockController {
  @Get('/:bikeId') @Output(StockView) count(): StockView {
    return { inStock: 4 };
  }
}

@Controller({ path: '/returns' })
@Public()
class ReturnsController {
  // 204 says the answer has no body: \`@Output('undefined')\` agrees with it.
  @Post('/:bikeId') @Input(BikeIdDto) @Output('undefined') @Status(204) take(_input: BikeIdDto): void {}
  // A 204 never sends what this handler returns.
  @Delete('/:bikeId') @Input(BikeIdDto) @Output(StockView) @Status(204) cancel(_input: BikeIdDto): StockView {
    return { inStock: 4 };
  }
}

const app = await testKit.app({ classes: [CatalogController, StockController, ReturnsController, HttpServerHost] });
out(
  'the warnings of the start',
  app.logs
    .filter((l) => l.error?.code?.startsWith('leyyo.server.route') === true)
    .map((l) => ({ code: l.error?.code, route: l.error?.params?.['route'] }))
    .filter((w) => w.route === undefined || /^(GET|POST|DELETE) \\/(catalog|stock|returns)/.test(String(w.route))),
);
const answers: Record<string, unknown> = {};
for (const call of ['GET /catalog/categories/all', 'GET /catalog/categories/gravel', 'GET /catalog/brands/velo', 'GET /stock/b-17', 'POST /returns/b-17', 'DELETE /returns/b-17']) {
  const [method, path] = call.split(' ') as ['GET' | 'POST' | 'DELETE', string];
  const answer = await app.inject({ method, path });
  answers[call] = answer.status < 400 ? (answer.status === 204 ? 204 : answer.body) : \`\${answer.status} \${(answer.body as { name: string }).name}\`;
}
out('what each route answers', answers);
await app.stop();`,
      },
    ],
    nest: 'Express routes in the order they were added: `/categories/:category` written first swallows `/categories/all`. A duplicate, an unread parameter or a forgotten guard is found by a call, not at the start.',
  },
  {
    id: 'error-answers',
    level: 'expert',
    label: 'The error answer, and changing it',
    summary:
      'Every error answers one body (`ErrorResponse`): `name` (the FQN of the error’s class), `message` in the caller’s language, `params`, `items` of a `MultipleError`, `time`, `correlation`, and `services` (who threw it first, who answered last). A 5xx answers `InternalError` with no details, so nothing of the inside leaks. The name is also the status text (`HTTP/1.1 409 velo.shop.BikeTakenError`), so a log of a proxy tells the error without the body. The answer also carries the headers its error asked for (`errorHeaders`): a 401 of `@Authenticate` its `WWW-Authenticate`. An application changes the answer with error filters: on a route, its controller or the whole application (`httpErrorFilters.add`), asked in that order, the standard answer last (a filter that changes only the status leaves the body as it is, its params keeping the error’s own `$status`); `problemJsonFilter` answers RFC 9457 `application/problem+json` for clients that want it.',
    examples: [
      {
        id: 'http-api-error-answers',
        title: 'A locked rental: as it is, as 423, and as a problem document',
        intro: 'The same error from three routes; the time and the correlation id are left out.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, ErrorDef } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, ErrorFilter, HttpServerHost, problemJsonFilter, type HttpErrorFilter } from '@leyyo/server';
import { testKit } from '@leyyo/test';

@ErrorDef({ fqn: 'velo.shop.RentalLockedError', message: 'Rental {{rentalId}} is locked' })
class RentalLockedError extends ConflictError {}

const lockedAs423: HttpErrorFilter = ({ error, standard }) =>
  error instanceof RentalLockedError ? { ...standard, status: 423 } : undefined;

@Controller({ path: '/rentals' })
@Public()
class RentalController {
  @Post('/r-1042/close') close() {
    throw new RentalLockedError({ rentalId: 'r-1042' });
  }
}
@Controller({ path: '/returns' })
@Public()
@ErrorFilter(lockedAs423)
class ReturnController {
  @Post('/r-1042') take() {
    throw new RentalLockedError({ rentalId: 'r-1042' });
  }
  @Post('/r-1042/v2')
  @ErrorFilter(problemJsonFilter) // this route answers RFC 9457
  takeV2() {
    throw new RentalLockedError({ rentalId: 'r-1042' });
  }
}

const app = await testKit.app({ classes: [RentalController, ReturnController, HttpServerHost] });
const shown = async (path: string) => {
  const answer = await app.inject({ method: 'POST', path });
  const raw = typeof answer.body === 'string' ? (JSON.parse(answer.body) as Record<string, unknown>) : (answer.body as Record<string, unknown>);
  const { time, correlation, instance, ...body } = raw;
  return { status: answer.status, statusText: answer.statusText, contentType: answer.contentType, body };
};
out('the standard answer', await shown('/rentals/r-1042/close'));
out('with the filter of the controller: the status only', await shown('/returns/r-1042'));
out('with problemJsonFilter on the route', await shown('/returns/r-1042/v2'));
await app.stop();`,
      },
    ],
    nest: 'An exception filter (`@Catch`) per type or a global one; the body is `{ statusCode, message, error }` unless you write another.',
  },
  {
    id: 'answers',
    level: 'expert',
    label: 'Redirects and downloads',
    summary:
      'What a route answers besides JSON is said on the route. `@Redirect` sends the call elsewhere after the handler (303 after a `POST`, 302 after a `GET`), only to a path of this site unless it says `isExternal`, so an address taken from the input never leads a user away. `@Download` names the file and its media type, from the result or fixed; the name goes into `Content-Disposition`, non-ASCII names too. Static files, compression, `ETag`, CORS and the security headers are options of the server (`.http({ ... })`), the same on every provider.',
    examples: [
      {
        id: 'http-api-answers',
        title: 'A return that leads to its page, and its receipt',
        intro: 'Both routes return what they made; the decorator turns it into the answer.',
        kind: 'run',
        logs: false,
        code: `import { Field, Output } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, Download, HttpServerHost, Redirect } from '@leyyo/server';
import { testKit } from '@leyyo/test';

class ReturnDto {
  @Field('leyyo.core.PlainText') id!: string;
}
interface Receipt {
  no: string;
  pdf: Uint8Array;
}

@Controller({ path: '/returns' })
@Public()
class ReturnController {
  @Post()
  @Output(ReturnDto)
  @Redirect((r: ReturnDto) => \`/returns/\${r.id}\`)
  create(): ReturnDto {
    return Object.assign(new ReturnDto(), { id: 'rt-88' });
  }
  @Get('/rt-88/receipt')
  @Download({ fileName: (r: Receipt) => \`iade-fişi-\${r.no}.pdf\`, content: (r: Receipt) => r.pdf, contentType: 'application/pdf' })
  receipt(): Receipt {
    return { no: 'rt-88', pdf: new TextEncoder().encode('%PDF-1.7 ...') };
  }
}

const app = await testKit.app({ classes: [ReturnController, HttpServerHost] });
const created = await app.inject({ method: 'POST', path: '/returns' });
out('after the POST', { status: created.status, location: created.headers['Location'], body: created.body ?? null });
const receipt = await app.inject({ method: 'GET', path: '/returns/rt-88/receipt' });
out('the receipt', { status: receipt.status, contentType: receipt.contentType, disposition: receipt.headers['Content-Disposition'] });
await app.stop();`,
      },
    ],
    nest: '`@Redirect()` takes any address; `StreamableFile` with `@Header` for the file name, the encoding of a non-ASCII name by hand.',
  },
  {
    id: 'add-route',
    level: 'guru',
    label: 'A route a package adds',
    summary:
      'A package that serves an endpoint without a contract (a GraphQL endpoint, a webhook receiver, a hook of the platform) adds its route to the server at bootstrap: `httpServer.addRoute({ method, path, owner, handle })`, where `handle` gets the request (method, path, params, query, headers, the parsed body, files, the address) and answers `{ status, headers, body }`. The route is matched with the others by specificity, goes through CORS, the security headers and the error answers like every route, and is checked for duplicates. Only a class whose FQN starts with `leyyo.` may serve a path under `/leyyo/`, which is reserved for the platform.',
    examples: [
      {
        id: 'http-api-add-route',
        title: 'A webhook receiver of a package',
        intro: 'The host of the package adds the route when the application boots.',
        kind: 'run',
        logs: false,
        code: `import { Injectable, OnBootstrap } from '@leyyo/core';
import { HttpServerHost, httpServer } from '@leyyo/server';
import { testKit } from '@leyyo/test';

const received: unknown[] = [];

@Injectable()
class PaymentWebhookHost {
  @OnBootstrap({ before: [HttpServerHost] }) mount() {
    httpServer.addRoute({
      method: 'POST',
      path: '/webhooks/payments',
      owner: PaymentWebhookHost,
      acceptsUploads: false,
      handle: async (request) => {
        received.push({ body: request.body, signature: request.headers['webhook-signature'] });
        return { status: 202, headers: {}, body: { accepted: true } };
      },
    });
  }
}

const app = await testKit.app({ classes: [PaymentWebhookHost, HttpServerHost] });
const answer = await app.inject({
  method: 'POST',
  path: '/webhooks/payments',
  headers: { 'webhook-signature': 'v1,abc' },
  body: { type: 'payment.paid', rentalId: 'r-1042' },
});
out('the answer', { status: answer.status, body: answer.body });
out('what the package got', received);
await app.stop();`,
      },
    ],
    nest: '`app.getHttpAdapter().post(...)` on the framework, outside the pipeline: no filters, no CORS of the application, nothing that checks it.',
  },
];
