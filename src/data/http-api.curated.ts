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
    level: 'build',
    label: 'Lists: paging, search, filters and sorting',
    summary:
      'A list is `GET /bikes?limit=&offset=` and answers `{ items, pagination }`; with a search, conditions or a sort it is `POST /bikes/filter?limit=&offset=` with them in the body, the paging still in the query. Why two forms: a plain page is a `GET` a browser, a cache and a log can read from its address alone; conditions and a sort are a structure (a field, an operator, several values, nested names), which a query string carries badly and a proxy may cut, so they go in the body of a `POST`, and the same route always means the same search. A long list is read forward with a page token instead of an offset (Google AIP-158): an answer that has more records carries `pagination.nextPageToken`, and `?pageToken=` reads the page after it; `?count=false` leaves the count out. `pageToken` and `count` are system parameters of `@leyyo/common-http` (`SystemParamItems`), and `HttpPagination` has `nextPageToken`; the entities page shows them at work. `limit` and `offset` out of range are corrected, never refused, and `pagination` tells what was used: `limit` is 20 when it is missing and at most 100, `offset` at most 2³¹ − 1 (`PAGE_LIMITS` of `@leyyo/common-http`, the same for every service, and shown in the schema of `PageQuery`). The body is `HttpFilterRequest`: `query` (free text, looked for in every text field), `where` (a list of `HttpFilterCondition`: `name`, dotted for a nested field, `op` and its `values`, joined with AND) and `orderBy` (a list of `HttpFilterOrder`: `name` and `direction`, `asc` or `desc`, the first field first). A condition names a field the list allows and an operator its type takes (`eq`, `gte`, `between`, `in`, `starts`, ...); anything else is refused, so no field or operator reaches a query unchecked: one 422 of the input (`ValidationError`, `@leyyo/common-http` 2.0.88 or later) with an item for every refusal at its path of the body (`$.where[0].name`), and a refused name, operator or direction names the allowed ones (the first ten). `limit` and `offset` tell the API document their defaults, so it marks them optional (2.0.89). Why a limit out of range is corrected and never refused: a client that asks for 500 still gets a page, and `pagination.limit` tells it the limit that was used.',
    examples: [
      {
        id: 'http-api-lists',
        title: 'The bike list that a shop’s app pages, searches and sorts',
        intro:
          'The shop app needed paging, a search box and “cheapest first”, and the first version took `page` and `size` and let the app filter on any column, the frame number included. Lists take `limit` and `offset` in the query and a filter in the body of `POST .../filter`; only the fields the request names can be filtered (`httpListFilter.requestOf`, the names written once, `@leyyo/common-http` 2.0.100), and a limit out of range is corrected, never refused. `httpListFilter` applies a filter to records in memory; a store package does it in its query. `request` stands for the app calling (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Get, type HttpFilterRequest, HttpList, httpListFilter, PageQuery, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class BikeView {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  model!: string;

  @Field('leyyo.core.Integer')
  hourlyEur!: number;
}
const bikes = [
  ['b-1', 'Trail Blazer', 9],
  ['b-2', 'City Glide', 6],
  ['b-3', 'Cargo Mule', 12],
  ['b-4', 'Trail Runner', 8],
].map(([id, model, hourlyEur]) => Object.assign(new BikeView(), { id, model, hourlyEur }));
// The names of the filter, written once: the route takes them, and so does the API document.
const BikeFilter = httpListFilter.requestOf('velo.fleet.BikeFilter', {
  model: { type: 'text' },
  hourlyEur: { type: 'number' },
});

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
  @Input(BikeFilter)
  @Output(HttpList.type(BikeView))
  filter(input: HttpFilterRequest): HttpList<BikeView> {
    return httpListFilter.page(httpListFilter.apply(bikes, input), input);
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide

const page = await request('GET /bikes?limit=2&offset=1');
out('page.body', page.body);

const capped = await request('GET /bikes?limit=500'); // more than the maximum: corrected
out('pagination', (capped.body as HttpList<BikeView>).pagination);

const filtered = await request('POST /bikes/filter?limit=10', {
  body: {
    query: 'trail',
    where: [{ name: 'hourlyEur', op: 'gte', values: [8] }],
    orderBy: [{ name: 'hourlyEur', direction: 'asc' }],
  },
});
out('filtered.body', filtered.body); // trail bikes from 8 EUR, cheapest first

const refused = await request('POST /bikes/filter', {
  body: { where: [{ name: 'frameNo', op: 'eq', values: ['x'] }] },
});
out('refused.status', refused.status); // frameNo is not a field this list filters
out('message', (refused.body as { items: { message: string }[] }).items[0].message);
await app.stop(); // hide`,
      },
    ],
    nest: 'Paging, filters and their checks are code of your own per controller; `@Query() limit` arrives as a string unless a pipe casts it.',
  },
  {
    id: 'versions',
    level: 'scale',
    label: 'Versions, by media type',
    summary:
      'A route that changes in a way old clients can not take gets a new version beside the old one: the same method and path, another method with `@Version(2)`. The version travels in the media types, never in the path: `Accept: application/json; version=2` for the answer, `Content-Type` for the body. No version is version 1, so clients written before stay as they are. The versions of one method and path share one route of the provider, and `mediaVersion.pick` of `@leyyo/common-http` chooses the method: the body’s version wins when `Content-Type` names one (the route must have it, else 415 `UnsupportedVersionError`, and an `Accept` that names versions must take it, else 406); without one it is the best version of `Accept` the route has (by `q`, then as written; `q=0` refuses a version), else 406 `UnacceptableVersionError`: a client that asks for version 3 of a route with 1 and 2, or sends a body of version 2 while its `Accept` takes version 1 only. Both answer like any error of the route, through its filters and in the caller’s language. Only the media types the server writes carry a version of ours (`application/json`, `+json`, NDJSON, `text/event-stream`): the `version` of Prometheus’ `text/plain; version=0.0.4` is that format’s own. The answer names its version in its `Content-Type` (`mediaVersion.of(type, 2)`), except version 1 (`mediaVersion.of(type, 1)` gives the type as it is), so old answers stay byte for byte, and says `Vary: Accept`, so a cache keeps one answer per version. Versions may name their path parameters otherwise (`/:id`, `/:bikeId`): they are matched by position.',
    examples: [
      {
        id: 'http-api-versions',
        title: 'A price that became an object, without breaking the old app',
        intro:
          'Prices grew a currency, and `hourlyEur: 9` had to become `hourly: { amount, currency }`. The app in the stores could not change overnight, so the route answers both: the old shape by default, the new one to a client that asks for version 2 in `Accept`. The path stays the same, so caches and links stay the same, and `Vary` tells caches the answer depends on `Accept`. `request` stands for each client (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get, Version } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class BikeV1 {
  @Field('leyyo.core.PlainText')
  model!: string;

  @Field('leyyo.core.Integer')
  hourlyEur!: number;
}
class Price {
  @Field('leyyo.core.Integer')
  amount!: number;

  @Field("'EUR' | 'TRY'")
  currency!: 'EUR' | 'TRY';
}
class BikeV2 {
  @Field('leyyo.core.PlainText')
  model!: string;

  @Field(Price)
  hourly!: Price;
}

@Controller({ path: '/bikes' })
@Public() // open on purpose; a route without security is closed in production
class BikesController {
  @Get('/b-1')
  @Output(BikeV1)
  one(): BikeV1 {
    return { model: 'Trail Blazer', hourlyEur: 9 };
  }

  @Get('/b-1')
  @Version(2)
  @Output(BikeV2)
  oneV2(): BikeV2 {
    return { model: 'Trail Blazer', hourly: { amount: 9, currency: 'EUR' } };
  }
}

const app = await testKit.app({ classes: [BikesController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide

const old = await request('GET /bikes/b-1');
out('old.body', old.body); // the app still in the stores
out('Vary', old.headers['Vary']);

const current = await request('GET /bikes/b-1', { headers: { accept: 'application/json; version=2' } });
out('current.body', current.body);

const future = await request('GET /bikes/b-1', { headers: { accept: 'application/json; version=3' } });
out('future.status', future.status); // a version nobody wrote
out('error', (future.body as { name: string }).name);
await app.stop(); // hide`,
      },

      {
        id: 'http-api-versions-pick',
        title: 'Which version a request gets',
        intro:
          'A gateway team asked how the server decides when `Accept` names several versions, or the body is of another one. `mediaVersion` is that decision, callable on its own, here for a route with versions 1 and 2.',
        kind: 'run',
        logs: false,
        code: `// scripts/which-version.ts
import { mediaVersion } from '@leyyo/common-http';

const route = { method: 'PUT', path: '/bikes/:bikeId', versions: [1, 2] } as const;

out('weighted Accept', mediaVersion.pick({ ...route, accept: 'application/json; version=2;q=0.5, application/json' }));
out('body of version 2', mediaVersion.pick({ ...route, contentType: 'application/json; version=2' }));
out('Prometheus text', mediaVersion.pick({ ...route, accept: 'text/plain; version=0.0.4' }));

try {
  mediaVersion.pick({ ...route, contentType: 'application/json; version=3' });
} catch (e) {
  out('body of version 3', (e as Error).name);
}

out('Content-Type of version 2', mediaVersion.of('application/json; charset=utf-8', 2));`,
      },
    ],
    nest: "`app.enableVersioning({ type: VersioningType.MEDIA_TYPE, key: 'v=' })` with `@Version('2')`; a request without a version reaches no versioned route unless a default version is set.",
  },
  {
    id: 'files',
    level: 'build',
    label: 'Uploaded files',
    summary:
      'A field marked `@Upload` takes a file of a multipart request, checked before the handler runs: too large is 413 (`UploadTooLargeError`; a file past `@Upload({ maxSizeBytes })` stops the read as soon as it passes the limit, so it is never received whole first, in memory or in a temp file), a file in a field the route does not declare is 400 (`UnexpectedUploadError`, the field in its params) before any of it is kept, so a client that sends a file to the wrong field learns it at once instead of getting a 201 for a file that was dropped, a media type it does not take is 422 (`UploadTypeError`, a PDF here). More files than a field takes is 413 (`UploadCountError`, the field and its count in the params), the read stopped at the file past the count: since `@leyyo/server` 2.0.163 a field of one file (`HttpFile`) takes one by default, so a second file is refused as it comes, before a byte of it is kept, and a field of `HttpFile[]` takes up to the form’s 100 unless `@Upload({ maxCount })` says fewer. Text fields have no count of their own: an undeclared one is dropped, bounded by the body limit and the form’s 1000 parts. The handler gets it in the shape of the web’s `File` (name, type, size, the bytes or a stream), the same shape the typed client sends. A browser’s `File` and Node’s global `File` already have that shape; `isHttpFile(value)` of `@leyyo/common-http` tells whether a value has it (a name, a type, a size, `arrayBuffer()` and `stream()`), which is what the type `leyyo.http.HttpFile` checks. The name a file arrives with is what the client sent, cut to its last path segment; a name that is empty after its path, or only dots (`..`, `a/..`), takes the name of its field (`photo`, with no extension). It is never unique (two clients may both send `photo.jpg`, every nameless file of the field is `photo`) and never safe as a path: store an upload under a name of your own (an id) and keep the client’s name only as data. A file never goes into a log, only what describes it.',
    examples: [
      {
        id: 'http-api-files',
        title: 'A photo of the scratch on a returned bike',
        intro:
          'The returns desk photographs damage before a bike goes back on the street, and a phone once uploaded a 40 MB RAW file. The DTO says the size and the types a photo may have; a larger one is refused while it is read, before the handler runs. `upload(photo)` stands for the desk app (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/returns/return-photo.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Body, type HttpFile, Post, Upload } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class ReturnPhotoDto {
  @Body()
  @Field('leyyo.core.PlainText')
  note!: string;
  @Upload({ maxSizeBytes: 1024, types: ['image/png', 'image/jpeg'] })
  @Field('leyyo.http.HttpFile')
  photo!: HttpFile;
}
class PhotoView {
  @Field('leyyo.core.PlainText')
  note!: string;

  @Field('leyyo.core.PlainText')
  name!: string;

  @Field('leyyo.core.PlainText')
  type!: string;

  @Field('leyyo.core.Integer')
  size!: number;
}

@Controller({ path: '/returns' })
@Public() // open on purpose; a route without security is closed in production
class ReturnsController {
  @Post('/r-1042/photo')
  @Input(ReturnPhotoDto)
  @Output(PhotoView)
  attach(input: ReturnPhotoDto): PhotoView {
    const { name, type, size } = input.photo;
    return { note: input.note, name, type, size };
  }
}

const app = await testKit.app({ classes: [ReturnsController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide
const upload = (photo: File) => // hide
  request('POST /returns/r-1042/photo', { body: { note: 'scratch on the frame' }, files: { photo: [photo] } }); // hide

const small = await upload(new File([new Uint8Array(200)], 'frame.png', { type: 'image/png' }));
out('small.body', small.body);

const large = await upload(new File([new Uint8Array(5000)], 'frame.png', { type: 'image/png' }));
out('large.status', large.status);
out('error', (large.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: "`@UseInterceptors(FileInterceptor('photo'))` with `@UploadedFile(new ParseFilePipe({ validators: [...] }))`, on Express with multer.",
  },
  {
    id: 'answer-control',
    level: 'build',
    label: 'Status, headers, cookies and text from a handler',
    summary:
      "A handler returns its output, and most routes need nothing more. When it must say more about the answer, it asks the handler context for `HTTP_RESPONSE` (`ctx.find(HTTP_RESPONSE)`, `undefined` on a call that did not come over HTTP): `setStatus` for a successful answer (errors keep their own), `setHeader`, `setCookie(name, value, { httpOnly, secure, sameSite, maxAge })` (one `Set-Cookie` header per cookie; the same name again replaces it, `maxAge: 0` deletes it in the browser) and `setContentType`, which answers text instead of JSON: the handler returns a string (`@Output('string')`) and it is sent as it is, while errors stay JSON. `httpRedirect.to(ctx, location, { status })` and `httpDownload.attach(ctx, { fileName, contentType, isInline })` do inside a handler what `@Redirect` and `@Download` do on a route, for a handler that decides it per call. The request is `ctx.get(HTTP_REQUEST)`, for middleware that reads a header. Both tokens, with `HttpRequest` and `FaasRequest`, live in the contract, `@leyyo/common-http` (the request ones since 2.0.62), and `@leyyo/server` re-exports them, so an import from either gives the one object, and a package that only reads the request or sets a header of the answer needs no server: `@leyyo/caller-idempotency` has no `@leyyo/server` peer. Neither the request nor the answer is in the call context (`asl`).",
    examples: [
      {
        id: 'http-api-answer-control',
        title: 'Metrics in Prometheus text, and a sign-in that sets a cookie',
        intro:
          'Most handlers return a value and let the server write it as JSON. Two in the shop can’t: the metrics endpoint must answer the text format Prometheus reads, and the sign-in answers 201 with a cookie and `no-store`, so no proxy keeps it. The handler sets those on the answer through `HTTP_RESPONSE`. `request` stands for Prometheus and the browser (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/shop/shop.controller.ts
import { NoInput, Output, type HandlerContext } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HTTP_RESPONSE, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

@Controller({ path: '/shop' })
@Public() // open on purpose; a route without security is closed in production
class ShopController {
  @Get('/metrics')
  @NoInput()
  @Output('string')
  metrics(_input: undefined, ctx: HandlerContext): string {
    ctx.find(HTTP_RESPONSE)?.setContentType('text/plain; version=0.0.4; charset=utf-8');
    return 'rentals_open 4\\n';
  }

  @Post('/sessions')
  @NoInput()
  @Output('undefined')
  login(_input: undefined, ctx: HandlerContext): void {
    const answer = ctx.find(HTTP_RESPONSE);
    answer?.setStatus(201);
    answer?.setHeader('Cache-Control', 'no-store');
    answer?.setCookie('session', 's-7f3a', { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 3600 });
  }
}

const app = await testKit.app({ classes: [ShopController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide

const metrics = await request('GET /shop/metrics');
out('metrics.contentType', metrics.contentType);
out('metrics.body', metrics.body);

const session = await request('POST /shop/sessions');
out('session.status', session.status);
out('Cache-Control', session.headers['Cache-Control']);
out('Set-Cookie', session.headers['Set-Cookie']);
await app.stop(); // hide`,
      },

      {
        id: 'http-api-answer-control-manual',
        title: 'A manual that is the maker’s link or Velo’s own file',
        intro:
          'Some bikes come with the maker’s PDF online, others only have Velo’s short text. One route answers both: a redirect to the maker’s file, or a download with a file name the browser keeps.',
        kind: 'run',
        logs: false,
        code: `// src/shop/manual.controller.ts
import { Field, Input, Output, type HandlerContext } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, httpDownload, httpRedirect, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class BikeIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@Controller({ path: '/shop' })
@Public() // open on purpose; a route without security is closed in production
class ManualController {
  @Get('/bikes/:bikeId/manual')
  @Input(BikeIdDto)
  @Output('string')
  manual(input: BikeIdDto, ctx: HandlerContext): string {
    if (input.bikeId === 'b-1') {
      httpRedirect.to(ctx, '/docs/manuals/trail-blazer.pdf'); // a manual of the maker
      return '';
    }
    httpDownload.attach(ctx, { fileName: \`manual-\${input.bikeId}.txt\`, contentType: 'text/plain; charset=utf-8' });
    return 'Check the brakes before every ride.';
  }
}

const app = await testKit.app({ classes: [ManualController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide

const link = await request('GET /shop/bikes/b-1/manual');
out('link.status', link.status);
out('Location', link.headers['Location']);

const file = await request('GET /shop/bikes/b-2/manual');
out('Content-Disposition', file.headers['Content-Disposition']);
out('file.body', file.body);
await app.stop(); // hide`,
      },
    ],
    nest: '`@Res({ passthrough: true })` gives the framework’s own response (`res.status()`, `res.cookie()`, `res.redirect()`), so the handler is tied to Express or Fastify; `@HttpCode` and `@Header` for fixed values.',
  },
  {
    id: 'deprecated-routes',
    level: 'scale',
    label: 'Deprecated routes',
    summary:
      'A route whose handler method or controller class carries `@Deprecated` of `@leyyo/core` says so in every answer, its errors and a refused input included: the server sends `Deprecation` (RFC 9745) from `deprecatedAt`, `Sunset` (RFC 8594) from `sunset`, and `Link: </v2/orders>; rel="successor-version"` (RFC 8288 and RFC 5829) when `use` is a path, joined with a `Link` the handler set itself. Only the days given become headers; a deprecation by versions only sends none. The method’s decorator wins over the class’s, and a controller does not take its contract’s class-wide deprecation. The OpenAPI document marks the operation `deprecated: true` and describes the headers. The deprecating an API page (/deprecating-an-api/) runs it.',
    examples: [],
    nest: 'Headers set by hand in each handler or an interceptor, and `@ApiOperation({ deprecated: true })` for the document.',
  },
  {
    id: 'static-files',
    level: 'build',
    label: 'Static files',
    summary:
      "The styles, images and scripts of pages are served by the server itself, the same on every provider and on the function platforms, never by a framework middleware (`express.static`, `@fastify/static`). `httpStatic.serve('/static')`, once at startup, serves the folder `public` of the assets below that path (below the context path): `GET /static/app.css` answers `dist/assets/public/app.css`. The folders come in layers, like templates: the application’s over the packages’. A route of a controller wins over a file of the same path, and a missing file is 404 `RouteNotFoundError`; only `GET` and `HEAD` find a file. The media type comes from the extension, text types with `; charset=utf-8` (`text/css; charset=utf-8`; `application/octet-stream` for an unknown one), with `nosniff`. Every file has a strong `ETag` and `Last-Modified`, and `If-None-Match` answers 304; `Cache-Control` is `public, max-age=300` (`cacheControl` for another), and a name with a hash of its content (`app.3f2a9c.js`; `hashedNames` for another pattern, `false` for none) is cached for a year as `immutable`. `Range` answers 206, or 416 `FileRangeError` outside the file. Nothing leaves the folder: no listing, no index file, and `..`, an encoded `/`, a hidden file (`.env`) or a link that leads out answer 404. A file is streamed from the disk, never read whole, except on a function platform.",
    examples: [
      {
        id: 'http-api-static-files',
        title: 'The shop’s styles, cached for a year when the name says so',
        kind: 'code',
        intro:
          'The shop pages were slow because every visit loaded the CSS again. The server serves the assets folder itself: a file whose name carries its hash is cached for a year, since a new build gets a new name; the others are checked with their tag. Dotfiles are never served, and a path that climbs out of the folder is refused before any route. Code only: the files come from the assets folder of a built application, which this page does not have.',
        result:
          'GET /shop-web/static/app.css           200 text/css; charset=utf-8, ETag, Cache-Control: public, max-age=300\nGET /shop-web/static/app.3f2a9c.js      200 text/javascript; charset=utf-8, Cache-Control: public, max-age=31536000, immutable\nGET /shop-web/static/app.css (same tag) 304\nGET /shop-web/static/.env              404 RouteNotFoundError\nGET /shop-web/static/../main.js         400 InvalidPathError (before any route)\nGET /shop-web/docs-static/guide.html    200 text/html; charset=utf-8, Cache-Control: no-cache',
        code: `// src/main.ts, before the server takes calls
import { httpStatic } from '@leyyo/server';

httpStatic.serve('/static'); // src/assets/public (dist/assets/public when built)
httpStatic.serve('/docs-static', { folder: 'docs', cacheControl: 'no-cache', hashedNames: false });

// src/assets/public/app.css, app.3f2a9c.js
// src/assets/docs/guide.html`,
      },
    ],
    nest: '`ServeStaticModule.forRoot({ rootPath })` of `@nestjs/serve-static`, which is `express.static` or `@fastify/static` underneath: each with its own caching, ranges and dot-file rules.',
  },
  {
    id: 'providers',
    level: 'build',
    label: 'Picking a provider: a server or a function',
    summary:
      'The controllers never change; `main.ts` picks the provider, with `create()`, then the provider’s own method, then `.http(...)` (the options of the server, the same everywhere) and `.attach()`. `create()` gives the provider’s setup (`NodeHttpSetup`, `FastifySetup`, `ExpressSetup`, `AwsLambdaSetup`, `AzureFunctionsSetup`, `GoogleFunctionsSetup`, `MemoryHttpSetup`), each an `HttpServerSetup` with `.http(...)` and, except the memory one, a method of its own. A server that listens: `NodeHttpProvider` (`node:http` without a framework, the smallest and fastest to start, for containers; `.node({ keepAliveTimeoutMs, requestTimeoutMs })`), `FastifyProvider` (`.fastify(options)`) and `ExpressProvider` (`.express({ settings })`). Bodies and queries are read by the server on all of them, never by the framework’s parsers, so a request reads the same everywhere. A function platform has no port: `AwsLambdaProvider` (API Gateway, function URLs, ALB; `.lambda({ correlateRequestId })`), `AzureFunctionsProvider` and `GoogleFunctionsProvider` (`.functions(...)`), each exporting or registering one handler that answers every route. Its first call starts the application (the cold start: config, bootstrap, routes; a failed start is tried again by the next call), and later calls reuse it; it cannot send an answer in parts, so a stream is read to its end (an endless `@EventStream` stops after `requestTimeoutMs` with 504 `StreamBufferTimeoutError`, and is warned of at mount). A platform still on an older Node.js than 26 is warned of at its first call (`leyyo.server.platform.node`), with what it offers instead. Tests use `MemoryHttpProvider`, which `testKit.app` attaches on its own. `HttpServerHost` mounts the routes of the application it runs in when it gets ready: the `@Controller` classes its container sees, never every controller defined in the process. An application that lists its own `classes` (`testKit.app({ classes })`, a test lifecycle) lists its controllers there; a controller that is only imported is not served. An application on the global container (`bootstrap` or `lifecycle.start()` without `classes`) sees every controller it imported, as before. By hand, `httpServer.mount({ controllers })` mounts the given classes, `httpServer.mount({ container })` the controllers of that container, and `httpServer.mount()` those of the global container.',
    examples: [
      {
        id: 'http-api-providers',
        title: 'One controller, six ways to run it',
        kind: 'code',
        intro:
          'Velo runs the rentals API in containers, but the partner integration runs as a Lambda and the reports as a Cloud Run function. The controllers never change; only `main.ts` picks the provider. `node:http` without a framework is the smallest and starts fastest; Fastify or Express are there when a team needs their plugins; a function platform has no port, and its first call is the cold start. Each block is the `main.ts` of one deployment.',
        result:
          'the same routes, inputs, answers and errors on every provider; only how a request arrives differs',
        code: `// A container (Cloud Run, Container Apps, Fargate): node:http, no framework
import { NodeHttpProvider } from '@leyyo/server-node';
NodeHttpProvider.create().node({ keepAliveTimeoutMs: 65_000 }).http({ port: 8040, contextPath: 'rentals-api' }).attach();

// Fastify or Express, when the team knows them or needs their plugins
import { FastifyProvider } from '@leyyo/server-fastify';
FastifyProvider.create().fastify({ logger: false }).http({ port: 8040, contextPath: 'rentals-api' }).attach();
import { ExpressProvider } from '@leyyo/server-express';
ExpressProvider.create().express({ settings: { 'trust proxy': true } }).http({ port: 8040 }).attach();

// AWS Lambda: the module exports the handler
import { AwsLambdaProvider } from '@leyyo/server-aws';
AwsLambdaProvider.create().lambda({ correlateRequestId: true }).http({ contextPath: 'rentals-api' }).attach();
export const handler = AwsLambdaProvider.handler();

// Azure Functions (v4) and Cloud Run functions: the module registers one function
import { AzureFunctionsProvider } from '@leyyo/server-azure';
AzureFunctionsProvider.create().http({ contextPath: 'rentals-api' }).attach();
AzureFunctionsProvider.register(); // 'leyyo-http', every method and path
import { GoogleFunctionsProvider } from '@leyyo/server-gcp';
GoogleFunctionsProvider.create().functions({ correlateTraceId: true }).http({ contextPath: 'rentals-api' }).attach();
GoogleFunctionsProvider.register(); // --entry-point leyyo-http`,
      },
    ],
    nest: '`NestFactory.create(AppModule, new FastifyAdapter())` for a server; on a function platform a wrapper of your own (`@codegenie/serverless-express`) that caches the application between calls.',
  },
  {
    id: 'input-shapes',
    level: 'scale',
    label: 'Where the fields of an input come from',
    summary:
      "A route takes one input, and the server works out once per route where each of its fields is read from. A DTO class says it with its decorators (`@Path`, `@Query`, `@Body`, `@Header`). An interface or a type alias has no decorators, so its fields come from its record in `src/assets/leyyo/types.json` (written by `leyyo extract`) and the records of the types it extends: a field named like a `:param` of the path is read from the path, every other one from the query for `GET` and `DELETE` and from the body for the other methods. A type without recorded fields (`unknown`, a string, a union) is taken as it is from the query or the body, with the path parameters added by name when it is an object; a route without an input type (`@RawInput`, or a handler that takes none) gets the request itself. A field that comes from a header or a cookie says so in its type, the one thing its name cannot tell: `InHeader<T, 'Tenant-Id'>` and `InCookie<T, 'cart'>` of `@leyyo/rule-types`, like `@Header('Tenant-Id')` and `@Cookie('cart')` on a class, and without a name the field’s own name; `leyyo extract` records it as the field’s `source` (`{ from, name? }`) in `types.json`, and a bad name, or two sources on one field, is a problem `leyyo extract` reports, not a surprise of the first request. The remote client of the same contract writes a call the same way, so both sides agree without a line of mapping. A package that builds requests or reads them itself (another transport, a gateway) asks for the same answer with `inputShapes.of(route)` of `@leyyo/common-http`: an `InputShape` of kind `fields`, `value` or `request`, with the source of every field. The interface form is the suggested one: no class and no decorator to keep in step with the type, the TypeScript type is the contract that `leyyo extract` records, and an interface in the service's types package is the very type a front end imports, so both sides check one shape. Under the example the TypeScript and the JavaScript it becomes stand side by side: the interface leaves no trace at run time, and `types.json` keeps its shape.",
    examples: [
      {
        id: 'http-api-input-class',
        title: 'Where each field of a request comes from, with DTO classes',
        intro:
          'The bike route takes the id from the path, the station from the query, and on a change the note from the body. With a DTO class each field says it with a decorator, and its rules with others. `request` stands for a client calling the running service (hidden).',
        kind: 'run',
        logs: false,
        compiled: 'bike',
        code: `// src/fleet/bike.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Body, Get, Patch, Path, Query } from '@leyyo/common-http';
import { MaxLength } from '@leyyo/rule-validator';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

export class BikeQueryDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Query()
  @Field('leyyo.core.PlainText | undefined')
  station?: string;
}
export class BikeChangeDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Body()
  @Field('leyyo.core.PlainText | undefined')
  station?: string;

  @Body()
  @Field('leyyo.core.PlainText')
  @MaxLength(200)
  note!: string;
}

@Controller({ path: '/bikes' })
@Public()
export class BikeController {
  @Get('/:bikeId')
  @Input(BikeQueryDto)
  @Output(BikeQueryDto)
  get(input: BikeQueryDto): BikeQueryDto {
    return input;
  }

  @Patch('/:bikeId')
  @Input(BikeChangeDto)
  @Output(BikeChangeDto)
  change(input: BikeChangeDto): BikeChangeDto {
    return input;
  }
}
// compiled-end
// hide-start
const app = await testKit.app({ classes: [BikeController, HttpServerHost] });
const request = async (method: 'GET' | 'PATCH', path: string, body?: unknown) => {
  const answer = await app.inject({ method, path, body });
  return { status: answer.status, body: answer.body };
};
// hide-end
const bike = await request('GET', '/bikes/b-17?station=kadikoy');
out('bike', bike);

const changed = await request('PATCH', '/bikes/b-17', { station: 'moda', note: 'chain oiled' });
out('changed', changed);

const tooLong = await request('PATCH', '/bikes/b-17', { note: 'x'.repeat(201) });
out('tooLong', tooLong.status);
await app.stop(); // hide`,
      },
      {
        id: 'http-api-input-interface',
        title: 'The same routes with interfaces (suggested)',
        intro:
          'The front-end team imports the same `BikeChange` the server checks, from the service’s types package. With an interface there is no decorator to keep in step: a field named like a `:param` comes from the path, the others from the query of a `GET` and the body of a `PATCH`, and the rules are in the types (`PlainText<{ max: 200 }>`). The price: a field can never come from a header or a cookie; a DTO class with `@Header` does that. The answers are the same as with the classes, and the OpenAPI document reads the same sources.',
        kind: 'run',
        logs: false,
        compiled: 'bike',
        code: `// packages/fleet-types/src/bike.ts and src/fleet/bike.controller.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { Get, Patch } from '@leyyo/common-http';
import type { PlainText } from '@leyyo/rule-types';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.fleet');

export interface BikeQuery {
  bikeId: PlainText; // the path: /bikes/:bikeId
  station?: PlainText; // GET: the query
}
export interface BikeChange extends BikeQuery {
  note: PlainText<{ max: 200 }>; // PATCH: the body, with station
}

@Fqn(FQN)
@Controller({ path: '/bikes' })
@Public()
export class BikeController {
  @Get('/:bikeId')
  get(input: BikeQuery): BikeQuery {
    return input;
  }
  @Patch('/:bikeId')
  change(input: BikeChange): BikeChange {
    return input;
  }
}
// compiled-end
// hide-start
const app = await testKit.app({ classes: [BikeController, HttpServerHost] });
const request = async (method: 'GET' | 'PATCH', path: string, body?: unknown) => {
  const answer = await app.inject({ method, path, body });
  return { status: answer.status, body: answer.body };
};
// hide-end
const bike = await request('GET', '/bikes/b-17?station=kadikoy');
out('bike', bike);

const changed = await request('PATCH', '/bikes/b-17', { station: 'moda', note: 'chain oiled' });
out('changed', changed);

const tooLong = await request('PATCH', '/bikes/b-17', { note: 'x'.repeat(201) });
out('tooLong', tooLong.status);
await app.stop(); // hide`,
      },
      {
        id: 'http-api-input-interface-headers',
        title: 'A header and a cookie in an interface input',
        intro:
          'The stock route of a branch needs the tenant, which the gateway sends in a header, and the rider’s cart, which the shop keeps in a cookie. Both used to force the whole input back into a DTO class, for two decorators. They are two marks in the types now, and the remote client of the same contract writes the header and the cookie from the same fields.',
        kind: 'run',
        logs: false,
        compiled: 'stock',
        code: `// packages/fleet-types/src/stock.ts and src/fleet/stock.controller.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import type { InCookie, InHeader, PlainText } from '@leyyo/rule-types';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.fleet');

export interface StockQuery {
  branch: PlainText; // the path: /branches/:branch/stock
  kind?: PlainText; // the query
  tenant: InHeader<PlainText, 'Tenant-Id'>; // the header Tenant-Id
  cart?: InCookie<PlainText>; // the cookie named like the field: cart
}

@Fqn(FQN)
@Controller({ path: '/branches' })
@Public()
export class StockController {
  @Get('/:branch/stock')
  stock(input: StockQuery): StockQuery {
    return input;
  }
}
// compiled-end
// hide-start
const app = await testKit.app({ classes: [StockController, HttpServerHost] });
const request = async (path: string, headers: Record<string, string>) => {
  const answer = await app.inject({ method: 'GET', path, headers });
  return { status: answer.status, body: answer.body };
};
// hide-end
const stock = await request('/branches/kadikoy/stock?kind=cargo', { 'tenant-id': 'velo-tr', cookie: 'cart=c-204' });
out('stock', stock);

const withoutTenant = await request('/branches/kadikoy/stock', {});
out('without the header', withoutTenant.status);
await app.stop(); // hide`,
      },
      {
        id: 'http-api-input-shapes',
        title: 'What a package reads to build a request itself',
        kind: 'code',
        result:
          "GET fields [ 'bikeId: path', 'station: query' ]\nPATCH fields [ 'bikeId: path', 'station: body', 'note: body' ]",
        intro:
          'A team writing a GraphQL bridge over the HTTP routes needed to know, per route, which field goes in the path, the query or the body: the same answer the server and the remote client use. Code only, over the interfaces of the example above; the comments say where each field is read from.',
        code: `// tools/route-shapes.ts
import { defineNamespace, Fqn } from '@leyyo/core';
import { Get, Patch } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';

const FQN = defineNamespace('velo.fleet');

export interface BikeQuery {
  bikeId: string; // GET /bikes/:bikeId -> the path
  station?: string; // GET -> the query: ?station=kadikoy
}

export interface BikeChange extends BikeQuery {
  note: string; // PATCH -> the body; bikeId still the path, station the body
}

@Fqn(FQN)
@Controller('bikes')
export class BikeController {
  @Get(':bikeId')
  get(input: BikeQuery) { return input; }

  @Patch(':bikeId')
  change(input: BikeChange) { return input; }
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
    id: 'input-for',
    principles: ['single-source'],
    level: 'scale',
    label: 'A second input type by Content-Type: @InputFor',
    summary:
      "Some routes take two shapes of body under one address: a `PATCH` that takes a merge patch (an object) and a JSON Patch (a list of operations), an import that takes JSON and CSV. One input type can not describe both, and a union type would let either shape arrive under either media type.\n\n`@InputFor(mediaType, type, options?)` of `@leyyo/core` gives a handler another input type for the calls whose body comes in that media type; every other call takes the main type (`@Input`). The server reads the `Content-Type` of the body, without its parameters and in lower case, and the call goes through the whole input pipeline with the type of that media type: the cast, the validators, the groups (its own `options.groups`), the write rules, the input checks and enrichers and the interceptors. Nothing is skipped for the second type. A list is a type too (`'velo.PatchOperation[]'`); a DTO takes the whole body in one field with `@Body({ whole: true })`, next to its `@Path`, `@Query` and `@Header` fields.\n\n**In the handler** the input is the union of the types; `ctx.inputMediaType` (or the class of the input) says which arrived.\n\n**In the contract** `route.inputFor` lists the types by media type and `inputShapes.of(route, source, mediaType)` gives the shape of each, so a remote client and the API document read the same list.\n\n**Refused at start, never at the first call.** A media type that is not `type/subtype` in lower case is `leyyo.core.handler.invalid-input-for`; the same one given twice `leyyo.core.handler.repeated-input-for`; `@InputFor` next to `@RawInput()` or `@NoInput()` is a decorator conflict, and next to a `void` input or a streamed one `leyyo.core.handler.input-for-conflict`.",
    examples: [
      {
        id: 'http-api-input-for',
        title: 'One PATCH, a merge patch or a list of operations',
        intro:
          'The partner’s client sends JSON Patch, Velo’s own app sends a merge patch, and both mean "change this record". The route declares each body with its own type; the handler reads which one arrived.',
        kind: 'code',
        code: `// src/fleet/bike.controller.ts
import { Field, type HandlerContext, Input, InputFor } from '@leyyo/core';
import { Body, Header, Patch, Path, Query } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';

class BikeJsonPatchDto {
  @Path()
  @Field('leyyo.core.PlainText')
  id!: string;

  @Query()
  @Field('leyyo.core.Integer | undefined')
  revision?: number;

  @Header('If-Match')
  @Field('leyyo.core.PlainText | undefined')
  ifMatch?: string;

  @Body({ whole: true }) // the list is the whole body
  @Field('velo.fleet.PatchOperation[]')
  operations!: PatchOperation[];
}

@Controller({ path: '/bikes' })
class BikeController {
  @Patch('/:id')
  @Input(BikeMergeDto) // application/merge-patch+json, application/json
  @InputFor('application/json-patch+json', BikeJsonPatchDto)
  patch(input: BikeMergeDto | BikeJsonPatchDto, ctx: HandlerContext): Promise<BikeDto> {
    return input instanceof BikeJsonPatchDto
      ? this.bikes.patch(input.id, input.operations)
      : this.bikes.merge(input.id, input);
  }
}`,
      },
    ],
    nest: 'One `@Body()` type per handler: a second shape is a second route, or `@Body() body: any` and the checks written by hand.',
  },
  {
    id: 'route-checks',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'Routes checked once, when the table is built',
    summary:
      "The route table is checked as it is built, never per call: the same route twice, two routes one request can not tell apart (`/categories/:id` and `/categories/:slug`), a `:param` no field reads, body fields on a `GET` (proxies drop them), a 204 that declares an answer type (`@Output('undefined')` says it answers nothing, and that route stays open), and a route with neither security nor `@Public`. Each is a developer warning naming the handler, and the route it is about is closed: it answers 500 (a hidden `leyyo.core.InternalError` to the client), while the other routes run, so one mistake never takes the service down. A route without security is closed in production and staging, and in a process that states no environment (neither `DEPLOY_ENV` nor `NODE_ENV`; its start logs a warning); in development and test it is the warning only. Routes are matched by specificity, the same on every provider: a fixed part wins over a `:param` at the same place, whatever order they were written in and whatever routes of other lengths were added between them. A part of a path is fixed text, a parameter (`:name`), a parameter with a pattern (`:shelfId(\\d+)`: one part, whose decoded value the pattern must match as a whole) or, as the last part only, a wildcard (`*path`: the rest of the path, one part or more; its `@Path` value is the decoded parts joined with `/`). At one place they are tried in that order, fixed text, the parameter with a pattern, the parameter, the wildcard, never in the order the code wrote them, and alike on the own router, Express and Fastify. So `/shelves/:shelfId(\\d+)` and `/shelves/:name` live side by side: a value the pattern refuses goes on to the next route. A trailing `/` is no part, and a wildcard never takes an empty rest (`/files/` is no `/files/*path`). A pattern runs on what a client sends, so it is checked when the route is declared (`leyyo.http.invalid-path`, with the problem in its `problem` param): no slash, space, group or backreference, at most 100 characters, and it must compile; a wildcard in the middle of a path and an optional part are refused the same way. The `route` label of the metrics and the access log leaves the pattern out (`/shelves/:shelfId`), so the label stays the same when the pattern changes. `routePath` of `@leyyo/common-http` (`parse`, `problemOf`, `plain`, `patternOf`) is the one place that knows this syntax, for servers, clients and API documents, and `HttpRoute.params` names the wildcards too. In the example the start warns of the two category routes, of `:brandId` that `BrandDto` does not read, of `GET /stock/:bikeId` without security (it still answers in development) and of `DELETE /returns/:bikeId`, a 204 that declares an answer (the `POST` with `@Output('undefined')` answers its 204); `leyyo.core.security.none` adds that with no security layer attached the stock route is open to every caller all the same. Why a route without security is closed where the environment is production, staging or not stated: so a forgotten `@Authenticate` never ships an open route. The check is of HTTP routes only (`leyyo.server.route.unsecured` is a key of the server): a broker listener is not a route and is not closed for having no security decorator; `@Authenticate` on a listener method verifies a token the publisher sent with the message. Why a warning and not a failed start: a problem of one route never stops the service; that route is closed and the others serve.\n\n**The warm-up.** A controller and what it injects are made at the first call of its route; the warm-up makes them once the server listens, one route per turn of the event loop, so the first calls find them made, as NestJS makes its providers at bootstrap. It is on outside `development` and `test` when `SERVER_SHOULD_WARM_UP` is not set (since `@leyyo/server` 2.0.150): a developer machine keeps the faster start; `true` or `false` decides everywhere. A route that fails to warm up is left for its first call, and the startup probe of `@leyyo/app-infra` answers 503 until the warm-up is done (`httpServer.isWarm`).",
    examples: [
      {
        id: 'http-api-route-checks',
        title: 'Four route mistakes, caught when the service starts',
        intro:
          'A review found four quiet bugs in the catalog: `/categories/all` shadowed by `/:category`, two routes on one pattern, a DTO field that never matched its path parameter, and a 204 route that returned a body nobody got. The server checks the route table once at the start, warns about each, and serves the fixed part (`all`) before a parameter. The log lines below are the warnings; `request` stands for a client (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/catalog/catalog.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Delete, Get, Path, Post, Status } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class CategoryDto {
  @Path()
  @Field('leyyo.core.PlainText')
  category!: string;
}
class SlugDto {
  @Path()
  @Field('leyyo.core.PlainText')
  slug!: string;
}
class BrandDto {
  @Path()
  @Field('leyyo.core.PlainText')
  id!: string; // the path says :brandId
}
class CategoryView {
  @Field('leyyo.core.PlainText')
  category!: string;
}
class SlugView {
  @Field('leyyo.core.PlainText')
  slug!: string;
}
class BrandView {
  @Field('leyyo.core.PlainText')
  brand!: string;
}
class StockView {
  @Field('leyyo.core.Integer')
  inStock!: number;
}
class BikeIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@Controller({ path: '/catalog' })
@Public()
class CatalogController {
  @Get('/categories/:category')
  @Input(CategoryDto)
  @Output(CategoryView)
  one(input: CategoryDto): CategoryView {
    return { category: input.category };
  }

  @Get('/categories/all')
  @Output(CategoryView)
  all(): CategoryView {
    return { category: 'every one' };
  }

  @Get('/categories/:slug')
  @Input(SlugDto)
  @Output(SlugView)
  bySlug(input: SlugDto): SlugView {
    return { slug: input.slug };
  }

  @Get('/brands/:brandId')
  @Input(BrandDto)
  @Output(BrandView)
  brand(input: BrandDto): BrandView {
    return { brand: input.id };
  }
}
@Controller({ path: '/stock' })
class StockController {
  @Get('/:bikeId')
  @Output(StockView)
  count(): StockView {
    return { inStock: 4 };
  }
}

@Controller({ path: '/returns' })
@Public()
class ReturnsController {
  // 204 says the answer has no body: \`@Output('undefined')\` agrees with it.
  @Post('/:bikeId')
  @Input(BikeIdDto)
  @Output('undefined')
  @Status(204)
  take(_input: BikeIdDto): void {}
  // A 204 never sends what this handler returns.
  @Delete('/:bikeId')
  @Input(BikeIdDto)
  @Output(StockView)
  @Status(204)
  cancel(_input: BikeIdDto): StockView {
    return { inStock: 4 };
  }
}

// hide-start
const app = await testKit.app({
  classes: [CatalogController, StockController, ReturnsController, HttpServerHost],
  // A developer machine: the route without security only warns (production closes it).
  config: { DEPLOY_ENV: 'development' },
});
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never);
// hide-end
const warnings = app.logs.filter((l) => l.level === 'warn').map((l) => l.error?.code); // hide
out('warnings', warnings); // the start's warnings, as the log shows them

const all = await request('GET /catalog/categories/all');
out('all.body', all.body); // the fixed part wins

const gravel = await request('GET /catalog/categories/gravel');
out('gravel.body', gravel.body); // the first of the two patterns

const brand = await request('GET /catalog/brands/velo');
out('brand.status', brand.status); // :brandId never reached the field id

const cancel = await request('DELETE /returns/b-17');
out('cancel.status', cancel.status); // and no body
await app.stop(); // hide`,
      },
      {
        id: 'http-api-route-patterns',
        title: 'Shelves by number, by name, and the files on them',
        intro:
          'The warehouse labels its shelves with numbers, but the old ones still carry names, and the scanned papers of a shelf sit in folders below it. One route takes a shelf by number, a second one by name, and a wildcard takes the path of a file. `\\d+` lets only digits into the first route; `top` goes on to the name route, whichever was written first. `request` stands for a client (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/warehouse/shelf.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class ShelfNameDto {
  @Path()
  @Field('leyyo.core.PlainText')
  name!: string;
}
class ShelfDto {
  @Path()
  @Field('leyyo.core.PlainText')
  shelfId!: string;
}
class ShelfFileDto {
  @Path()
  @Field('leyyo.core.PlainText')
  shelfId!: string;

  @Path()
  @Field('leyyo.core.PlainText')
  path!: string; // the parts of the wildcard, joined with /
}

@Controller({ path: '/shelves' })
@Public()
class ShelfController {
  @Get('/:name')
  @Input(ShelfNameDto)
  @Output('string')
  named(input: ShelfNameDto): string {
    return \`shelf named \${input.name}\`;
  }

  @Get('/:shelfId(\\\\d+)')
  @Input(ShelfDto)
  @Output('string')
  one(input: ShelfDto): string {
    return \`shelf \${input.shelfId}\`;
  }

  @Get('/:shelfId(\\\\d+)/files/*path')
  @Input(ShelfFileDto)
  @Output('string')
  file(input: ShelfFileDto): string {
    return \`file \${input.path} of shelf \${input.shelfId}\`;
  }
}

// hide-start
const app = await testKit.app({ classes: [ShelfController, HttpServerHost] });
const request = (line: string) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1] } as never);
// hide-end
const twelve = await request('GET /shelves/12'); // the pattern takes digits
out('GET /shelves/12', twelve.body); // hide
const top = await request('GET /shelves/top'); // refused by the pattern, so the name route
out('GET /shelves/top', top.body); // hide
const photo = await request('GET /shelves/12/files/2026/photo%20one.jpg'); // the rest, decoded
out('GET /shelves/12/files/2026/photo%20one.jpg', photo.body); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'Express routes in the order they were added: `/categories/:category` written first swallows `/categories/all`. A duplicate, an unread parameter or a forgotten guard is found by a call, not at the start.',
  },
  {
    id: 'lazy-controllers',
    principles: ['single-source'],
    level: 'scale',
    label: 'A controller loaded on its first call: `@Lazy()`',
    summary:
      "A rarely called part of a service (an admin API, the reports) need not weigh on every cold start. A controller marked `@Lazy()` of `@leyyo/core` keeps its declaration on the class, and its file is not imported at start: `leyyo extract` writes its record (kind `controller`) into `src/leyyo/gen/lazy.ts`, which `main.ts` imports first. The record holds `{ options, routes }`: the argument of `@Controller` and, per route, `member`, `method`, `path` (below the context path, from the base path of `@HttpApi` or `@Controller({ path })` and the route’s), `version` (`@Version`, 1 without it) and, when set, `isEventStream`, `uploadStorage` and `bodyLimitBytes` (the route’s `@BodyLimit`, so a large body is refused before the class is imported; an isolated controller always uses the record’s). `leyyo extract` computes the limit from the source, so it takes numbers, `+ - * / **`, local or imported `const`s and members of an `as const` object; anything else (`process.env`, a call, a `let`, a number that is not whole) is a problem of `leyyo extract` and leaves that controller without a record. A class whose limit differs from its record gets the stale-record warning, so run `leyyo extract` again after changing one. `leyyo extract` reads the routes of the class and of the contract it extends, so the contract must be in the same package (not a published types package, not a call such as `EntityApi(Bike)`), and paths, versions and upload storage must be literal; such a class is reported and left out.\n\n**Mounting at start.** At start the server mounts every route of every record after the controllers loaded at start, importing nothing; the hub reports them, and the checks the record can answer run there: a route another controller serves already (`leyyo.server.route.duplicate`, `.ambiguous`; the lazy one is not mounted), a path under `/leyyo/` (`leyyo.http.reserved-path`, which stops the start), an FQN that is no dotted name (`leyyo.http.invalid-lazy-controller`) or that no unit lists (`leyyo.http.lazy-without-unit`). Until the class loads, `httpServer.controllerRoutes` lists its routes with `owner: undefined` and its `fqn`, and a signed link names such a route by its FQN (`signedRoutes.url('velo.orders.ReportController.monthly', ...)`).\n\n**The first call.** The first call of any of its routes loads the class through its unit, once (concurrent calls share the load; `lazy controller loaded` at `info`, with `routes` and `loadMs`); then everything that needs the class runs as for a controller loaded at start: the record is compared with the class, the handlers are compiled, and the route checks that read the class run (`leyyo.server.route.param.*`, `.body.unsent`, `.output.dropped`, `.unsecured`, the signed links, the upload storage), with the checks of `@leyyo/security` (the security page). A route a check closes answers its developer error (500) from that call on; in production a route without security is closed before its handler runs.\n\n**Failed loads and stale records.** A failed load answers that call with the hidden 500 and logs `a lazy controller could not be loaded` (`leyyo.http.lazy-load-failed` with its cause, `leyyo.http.lazy-not-a-controller`, or the key of a check that refused the class); nothing of the class is created, and the next call loads again. A stale record is `leyyo.core.lazy.stale.record` at the load: the routes stay as recorded until the next start, a recorded route the class no longer serves answers 500 (`leyyo.http.lazy-route-missing`), and a route it added is not served. Until the load, the first request of a `POST`, `PUT` or `PATCH` route is read within `uploadLimitBytes`, as a route with an `@Upload` field, since only the class tells whether it takes files.\n\n**Loading early.** With `LEYYO_LAZY=off` (tests), or a class imported early, the controller is mounted from its class like any other. `httpServer.loadLazy()` loads every lazy controller not loaded yet, side by side, through the same load and checks; it never throws and answers `{ loaded, failed }` (FQNs, in mount order), for what is built from every controller when asked: the served OpenAPI document calls it before it builds.",
    examples: [
      {
        id: 'http-api-lazy-controller',
        title: 'The reports API, loaded on the first report',
        intro:
          'The reports controller pulls in a charting library, and only the back office calls it, a few times a day. Marked `@Lazy()`, its routes are there from the start and its file loads on the first call.',
        source:
          'server-mono workspaces/base/README.md "Lazy controllers"; cli-mono workspaces/runner/README.md "Lazy classes"; use case server-u416',
        kind: 'code',
        result:
          "at start `GET /reports/monthly` is mounted from the record and `httpServer.controllerRoutes` lists it with `owner: undefined`; the first call imports report.controller.ts, logs `lazy controller loaded`, runs the route checks and answers; later calls find it loaded. `httpServer.loadLazy()` answers `{ loaded: ['velo.orders.ReportController'], failed: [] }`.",
        code: `// src/reports/report.controller.ts: never imported at start (other code uses import type only)
import { Fqn, Lazy } from '@leyyo/core';
import { Controller } from '@leyyo/server';

@Fqn('velo.orders.ReportController')
@Lazy()
@Controller()
export class ReportController extends ReportApi {
  override async monthly(input: PeriodDto): Promise<ReportDto> { /* builds the charts */ }
}

// src/leyyo/gen/lazy.ts, written by leyyo extract and imported first by main.ts
export const reportControllerEntry: LazyEntry<ReportController> = lazyRecords.register({
  fqn: 'velo.orders.ReportController',
  kind: 'controller',
  file: 'src/reports/report.controller.ts',
  data: {
    options: {},
    routes: [{ member: 'monthly', method: 'GET', path: '/reports/monthly', version: 1 }],
  },
  hash: '…',
  load: () => import('./reports/report.controller.ts'),
});

// somewhere that needs every controller loaded (it never throws)
const { loaded, failed } = await httpServer.loadLazy();`,
      },
    ],
    nest: 'A controller lives in a module imported at start; a module loaded later by `LazyModuleLoader` can not register a controller.',
  },
  {
    id: 'error-answers',
    level: 'scale',
    label: 'The error answer, and changing it',
    summary:
      'Every error answers one body (`ErrorResponse`): `name` (the FQN of the error’s class), `message` in the caller’s language, `params` (without the error’s own `$` params, which stay on the server), `items` of a `MultipleError`, `status` (the HTTP status again, for a client that reads only the body), `time`, `correlation`, and `services` (who threw it first, who answered last). Only a caller inside the platform gets `services`; an outside caller has the correlation id and finds the chain in the logs with it. Nothing is trusted by default, so a hop between services over HTTP loses `services` too, like its baggage, until the platform marks its hops (`SERVER_IS_BAGGAGE_TRUSTED` on the services behind the gateway, or `PROPAGATION_TRUSTED_KINDS`). A 5xx answers `leyyo.core.InternalError` with no details, so nothing of the inside leaks; a hidden 503 answers `leyyo.core.ServiceUnavailableError` and a hidden 504 `leyyo.core.GatewayTimeoutError`, each without params, so a caller can tell “try again” from “broken” by name alone. The name is also the status text (`HTTP/1.1 409 velo.shop.BikeTakenError`), so a log of a proxy tells the error without the body. The answer also carries the headers its error asked for (`errorHeaders`): a 401 of `@Authenticate` its `WWW-Authenticate`. An application changes the answer with error filters: on a route, its controller or the whole application (`httpErrorFilters.add`), asked in that order, the standard answer last (a filter answers what it returns: one that changes the status sets `status` of the body with it, `{ ...standard, status: 423, body: { ...body, status: 423 } }`, else the body keeps the error’s 409); `problemJsonFilter` answers RFC 9457 `application/problem+json` for clients that want it.',
    examples: [
      {
        id: 'http-api-error-answers',
        title: 'A locked rental: as it is, as 423, and as a problem document',
        intro:
          'Every leyyo service answers an error the same way: its name, its message in the caller’s language and its params, so a client tells errors apart by name. Two routes needed more: an old kiosk expects 423 for a locked rental, and a partner reads RFC 9457 problem documents. An error filter changes the answer of one controller or one route, and nothing else. `request` stands for the clients (hidden); the time and the correlation id of the answer are left out.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental-locked.error.ts
import { ConflictError, defineNamespace, ErrorDef } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, ErrorFilter, HttpServerHost, problemJsonFilter, type HttpErrorFilter } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.shop');

// The message is the default text; errorI18n answers it in the caller's locale,
// {{rentalId}} filled in every language (see /error-classes/)
@ErrorDef(FQN, { message: 'Rental {{rentalId}} is locked' })
class RentalLockedError extends ConflictError {}

// src/returns/locked-as-423.filter.ts
const lockedAs423: HttpErrorFilter = ({ error, standard, body }) =>
  error instanceof RentalLockedError ? { ...standard, status: 423, body: { ...body, status: 423 } } : undefined;

// src/rentals/rental.controller.ts
@Controller({ path: '/rentals' })
@Public()
class RentalController {
  @Post('/r-1042/close')
  close() {
    throw new RentalLockedError({ rentalId: 'r-1042' });
  }
}
@Controller({ path: '/returns' })
@Public()
@ErrorFilter(lockedAs423)
class ReturnController {
  @Post('/r-1042')
  take() {
    throw new RentalLockedError({ rentalId: 'r-1042' });
  }
  @Post('/r-1042/v2')
  @ErrorFilter(problemJsonFilter) // this route answers RFC 9457
  takeV2() {
    throw new RentalLockedError({ rentalId: 'r-1042' });
  }
}

const app = await testKit.app({ classes: [RentalController, ReturnController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide

const standard = await request('POST /rentals/r-1042/close');
const error = standard.body as { name: string; message: string; params: object };
out('standard.status', standard.status);
out('standard.statusText', standard.statusText);
out('name', error.name);
out('params', error.params);

const locked = await request('POST /returns/r-1042');
out('locked.status', locked.status); // the kiosk's 423

const problem = await request('POST /returns/r-1042/v2');
const document = JSON.parse(String(problem.body)) as { type: string; status: number; detail: string };
out('Content-Type', problem.contentType);
out('type', document.type);
out('detail', document.detail);
await app.stop(); // hide`,
      },
      {
        id: 'http-api-validation-400',
        title: '422 or 400 for an input that does not pass',
        intro:
          'An input that does not pass its DTO answers 422 `leyyo.core.ValidationError`. A team whose clients expect 400 for it does not change the routes: one error filter maps the class to 400, here on a controller, and for the whole application with `httpErrorFilters.add(validationAs400)`. `request` stands for a client (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/errors/validation-as-400.filter.ts
import { Field, Input, Output, ValidationError } from '@leyyo/core';
import { Body, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, ErrorFilter, HttpServerHost, type HttpErrorFilter } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

const validationAs400: HttpErrorFilter = ({ error, standard, body }) =>
  error instanceof ValidationError ? { ...standard, status: 400, body: { ...body, status: 400 } } : undefined;

// src/rentals/new-rental.dto.ts
class NewRentalDto {
  @Body()
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Body()
  @Field('leyyo.core.Integer')
  hours!: number;
}

// src/rentals/rental.controller.ts
@Controller({ path: '/rentals' })
@Public()
class RentalController {
  @Post()
  @Input(NewRentalDto)
  @Output('string')
  open(input: NewRentalDto): string {
    return input.bikeId;
  }
}

// src/kiosk/kiosk-rental.controller.ts: the old kiosk expects 400
@Controller({ path: '/kiosk/rentals' })
@Public()
@ErrorFilter(validationAs400)
class KioskRentalController {
  @Post()
  @Input(NewRentalDto)
  @Output('string')
  open(input: NewRentalDto): string {
    return input.bikeId;
  }
}
// hide-start
const app = await testKit.app({ classes: [RentalController, KioskRentalController, HttpServerHost] });
const request = async (path: string, body: unknown) => {
  const answer = await app.inject({ method: 'POST', path, body });
  const error = answer.body as { name?: string; status?: number };
  return { status: answer.status, name: error.name, 'body.status': error.status };
};
// hide-end
out('standard', await request('/rentals', { bikeId: 'b-17', hours: 'two' }));
out('kiosk', await request('/kiosk/rentals', { bikeId: 'b-17', hours: 'two' }));
out('a good input', (await app.inject({ method: 'POST', path: '/kiosk/rentals', body: { bikeId: 'b-17', hours: 2 } })).status);
await app.stop(); // hide`,
      },
    ],
    nest: 'An exception filter (`@Catch`) per type or a global one; the body is `{ statusCode, message, error }` unless you write another.',
  },
  {
    id: 'answers',
    level: 'scale',
    label: 'The status of an answer, redirects and downloads',
    summary:
      'A successful call answers 200, a `POST` 201, and a handler that returns nothing 204 (a `DELETE` that returns nothing, too), unless `@Status` says otherwise. What a route answers besides JSON is said on the route. `@Redirect` sends the call elsewhere after the handler (303 after a `POST`, 302 after a `GET`; the answer has no body), only to a path of this site unless it says `isExternal`, so an address taken from the input never leads a user away. `@Download` names the file and its media type, from the result or fixed; the name goes into `Content-Disposition`, non-ASCII names too. Static files, compression, `ETag`, CORS and the security headers are options of the server (`.http({ ... })`), the same on every provider.',
    examples: [
      {
        id: 'http-api-answers',
        title: 'A return that leads to its page, and its receipt as a PDF',
        intro:
          'After a return the desk app should land on the return’s page, and the rider gets a receipt file with a Turkish name. Both handlers return what they made; the decorators turn it into the answer, so the handler stays testable as a plain method. `request` stands for the desk app (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/returns/return.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, Download, HttpServerHost, Redirect } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class ReturnDto {
  @Field('leyyo.core.PlainText')
  id!: string;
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

const app = await testKit.app({ classes: [ReturnController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide
const created = await request('POST /returns');
out('created.status', created.status);
out('Location', created.headers['Location']);

const receipt = await request('GET /returns/rt-88/receipt');
out('receipt.contentType', receipt.contentType);
out('Content-Disposition', receipt.headers['Content-Disposition']);
await app.stop(); // hide`,
      },
    ],
    nest: '`@Redirect()` takes any address; `StreamableFile` with `@Header` for the file name, the encoding of a non-ASCII name by hand.',
  },
  {
    id: 'streams',
    level: 'scale',
    label: 'Answers that stream',
    summary:
      'A handler that returns an async iterable streams its items, each through the output pipeline (`@Output` is the type of one item): newline-delimited JSON (`application/x-ndjson`) by default, server-sent events (`text/event-stream`, `data: <json>` per item) when the client asks for them (`Accept: text/event-stream`, as `EventSource` does) or the handler sets that media type before its first item. A route marked `@EventStream` always answers events, with an id from a field of the item, an event name, `retry:` once, and a `: keep-alive` comment after 15 seconds without an event (`EVENT_STREAM_DEFAULTS.keepAliveMs`, for every SSE answer). A failure ends an SSE stream with an `event: error` holding the public error (or what an error filter answers for it) and breaks an NDJSON answer.\n\n**Backpressure and stopping.** The items are asked for only when the socket has room, so nothing is buffered without end: a client that goes away stops the handler’s iterator at once, and one that stops reading is cut after `SERVER_STREAM_WRITE_STALL_MS` (60 s; the time the stream waits for its own next item never counts). At shutdown, open streams are stopped after `drainTimeoutMs`. A function platform, `httpServer.dispatch` and the memory server of tests cannot send parts: they read the stream to its end, within `requestTimeoutMs`.\n\n**Dispatch without a network.** `httpServer.dispatch(request, { maxBytes })` answers a request through the mounted routes without a network (the full path, context path included): the route’s input pipeline, middleware and security run as for a request, which is how a package runs a call inside another one, as the entries of a bulk request (`/remote-client/#bulk`) and the calls of Live do. A package that dispatches a call it did not write gives `maxBytes` (since server 2.0.57): the stream is measured while it is read and stopped at the chunk that passes it, and the answer is 507 `StreamBufferTooLargeError` (`leyyo.http.StreamBufferTooLargeError`, params `{ maxBytes }`) without reading the rest; an answer without a stream is left as it is. Why: the time limit alone does not bound memory, and an export or a download read whole for one dispatched call can take the memory of the process, since nothing on the other side slows the stream down.\n\n**Raw bytes as a stream.** Since server 2.0.42 (core 2.0.108) a route can also answer raw bytes as a stream: a route with its own media type (`@Download`, `httpDownload.attach`, or `setContentType` with a type other than `text/event-stream` and `application/x-ndjson`) that returns an async iterable answers its chunks as the bytes of the body, as they are read. A chunk is a `Uint8Array` (a `Buffer`) or a string (written as UTF-8); a Node.js `Readable` and a web `ReadableStream` are async iterables of them, so a stream from a storage SDK is returned as it is.\n\n**Status and headers.** The answer has the handler’s own status and headers: `setStatus(206)` with `Content-Range` for a range, `setStatus(304)` and `undefined` for no body, and a range outside the file is a thrown `FileRangeError` (416, `Content-Range: bytes */size`), which answers the error’s JSON. Set them in a plain method and return the chunks of a private `async *` method: the body of an `async *` method runs only when its first chunk is read, and by then the head of the answer is already written, so a header set there is lost.\n\n**Chunks and a client that leaves.** The chunks of a `@Download` route (tagged `answers-result`) pass the output pipeline untouched; an item that is neither bytes nor text ends the stream with the developer error `leyyo.http.byte-stream-item`. A `HEAD` request, answered by the `GET` route, sends the head and never reads a chunk; a client that goes away stops the iterator (`return()`, a `Readable` is destroyed) and aborts `ctx.signal`, so a source waiting on its own I/O should take the signal. A handler that fails with a 5xx after its caller went away (an outgoing call canceled with the signal, say) is recorded as that leaving: its outcome and its trace span carry the 4xx of the reason, so the metrics never count a client that left as a fault of the service; its log line, at debug, keeps the failure itself (which outgoing call was canceled) with that status and `recordedAs`, the full name of the reason (the FQN, as `error.type` names it: `leyyo.http.ClientGoneError`). The answer is not changed, since nobody reads it; a timeout (504) is still an error.\n\n**Memory and its limit.** Why streams and not a `Buffer`: a few hundred downloads of a few hundred megabytes each would take the pod down, and a stream holds one chunk at a time (server-u405). The limit: a function platform reads the chunks to the end and sends one body, so a download there is held in memory and bounded by the platform’s answer size, 6 MB on AWS Lambda and 32 MiB on Cloud Run functions; serve large files from a listening server, or hand out a signed link to the storage (`/file-downloads/`).',
    examples: [
      {
        id: 'http-api-streams',
        title: 'The docks of a station, as they are read',
        intro:
          'The station screen used to wait for the whole list of docks. The handler now yields each dock as it is read, and the client gets lines of JSON, or server-sent events when it asks for them. Each item goes through the output type, so a field the type does not have (`secretNote`) never leaves. On this page the in-memory server reads the stream to its end, so the whole text is shown. `request` stands for the screen (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/stations/station.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class DockView {
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.Integer')
  dock!: number;
}

@Controller({ path: '/stations' })
@Public() // open on purpose; a route without security is closed in production
class StationController {
  @Get('/kadikoy/docks')
  @Output(DockView)
  async *docks(): AsyncIterable<DockView> {
    yield Object.assign(new DockView(), { bikeId: 'b-17', dock: 1, secretNote: 'never sent' });
    yield Object.assign(new DockView(), { bikeId: 'b-21', dock: 4 });
  }
}

const app = await testKit.app({ classes: [StationController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide
const lines = await request('GET /stations/kadikoy/docks');
out('lines.contentType', lines.contentType);
out('lines.body', lines.body);

const events = await request('GET /stations/kadikoy/docks', { headers: { accept: 'text/event-stream' } });
out('events.contentType', events.contentType);
out('events.body', events.body);
await app.stop(); // hide`,
      },
      {
        id: 'http-api-byte-stream',
        title: 'A repair video the player can seek in',
        intro:
          'The workshop plays the video of a repair in the browser, and the player jumps to minute twelve. The browser asks for a byte range, and for the whole file only when its copy is stale. The route sets the status and the headers in a plain method, then hands back a private generator that reads the bytes, so nothing is set after the head has gone out. `VIDEO` stands for the file in the storage and `request` for the browser (both hidden); on this page the in-memory server reads the stream to its end.',
        kind: 'run',
        logs: false,
        source:
          'server-mono/workspaces/base/README.md ("Answering bytes as a stream"); server-mono/docs/use-cases.md (server-u405)',
        code: `// src/repairs/repair-video.controller.ts
import { Field, Input, type HandlerContext } from '@leyyo/core';
import { Get, Header } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, Download, FileRangeError, HTTP_RESPONSE, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
const VIDEO = new TextEncoder().encode('0123456789'); // hide
const VIDEO_TAG = '"rv-77-v1"'; // hide

class VideoQuery {
  @Header('Range')
  @Field('leyyo.core.PlainText | undefined')
  range?: string;

  @Header('If-None-Match')
  @Field('leyyo.core.PlainText | undefined')
  ifNoneMatch?: string;
}

@Controller({ path: '/repairs' })
@Public() // open on purpose for this page; a route without security is closed in production
class RepairVideoController {
  @Get('/rv-77/video')
  @Input(VideoQuery)
  @Download({ fileName: 'repair-rv-77.mp4', contentType: 'video/mp4' })
  video(input: VideoQuery, ctx: HandlerContext): AsyncIterable<Uint8Array> | undefined {
    // a plain method: everything here runs before the head of the answer is written
    const res = ctx.find(HTTP_RESPONSE);
    res?.setHeader('ETag', VIDEO_TAG);
    res?.setHeader('Accept-Ranges', 'bytes');
    if (input.ifNoneMatch === VIDEO_TAG) {
      res?.setStatus(304); // the browser has this version: no body
      return undefined;
    }
    const range = /^bytes=(\\d+)-(\\d+)$/.exec(input.range ?? '');
    if (range === null) {
      res?.setHeader('Content-Length', String(VIDEO.length));
      return this._read(0, VIDEO.length - 1);
    }
    const [start, end] = [Number(range[1]), Number(range[2])];
    if (end >= VIDEO.length || start > end) {
      throw new FileRangeError({ range: input.range ?? '', sizeBytes: VIDEO.length }); // 416
    }
    res?.setStatus(206);
    res?.setHeader('Content-Range', \`bytes \${start}-\${end}/\${VIDEO.length}\`);
    res?.setHeader('Content-Length', String(end - start + 1));
    return this._read(start, end);
  }

  // the body of an async * method runs only when the first chunk is read, after the head is out:
  // a header set in here would be too late, so it only reads
  private async *_read(start: number, end: number): AsyncGenerator<Uint8Array> {
    yield VIDEO.subarray(start, end + 1); // a storage would yield chunk after chunk
  }
}

const app = await testKit.app({ classes: [RepairVideoController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide
const seek = await request('GET /repairs/rv-77/video', { headers: { range: 'bytes=2-5' } });
out('seek.status', seek.status);
out('Content-Range', seek.headers['Content-Range']);

const again = await request('GET /repairs/rv-77/video', { headers: { 'if-none-match': '"rv-77-v1"' } });
out('again.status', again.status);

const past = await request('GET /repairs/rv-77/video', { headers: { range: 'bytes=4-40' } });
out('past.status', past.status);
out('error', (past.body as { name: string }).name);
await app.stop(); // hide`,
      },
      {
        id: 'http-api-dispatch-max-bytes',
        title: 'The morning digest asks for the rides export',
        intro:
          'Velo’s digest package builds the mail a branch manager reads at eight by calling the service’s own routes in process, so each number passes the same checks and output types a browser gets. Which routes go into the mail is a setting, and someone listed the export of every ride, a CSV that streams for as long as there are rides. With `maxBytes` the package takes 4 KiB of any answer and no more: the count arrives as it is, and the export is stopped at the chunk that passes the limit, a 507 the digest skips, instead of a year of rides held in memory for one mail.',
        kind: 'run',
        logs: false,
        source:
          'server-mono/workspaces/base/README.md (`httpServer.dispatch`); server-t450, server-t451',
        code: `// src/rides/ride.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, Download, HttpServerHost, httpServer } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class RideCount {
  @Field('leyyo.core.Integer')
  rides!: number;
}

@Controller({ path: '/rides' })
@Public() // open on purpose for this page; a route without security is closed in production
class RideController {
  @Get('/today/count')
  @Output(RideCount)
  count(): RideCount {
    return { rides: 412 };
  }

  @Get('/export')
  @Download({ fileName: 'rides.csv', contentType: 'text/csv' })
  async *export(): AsyncIterable<string> {
    for (let ride = 1; ; ride++) yield \`r-\${ride},b-17,kadikoy,besiktas,2026-12-02T07:\${String(ride % 60).padStart(2, '0')}:00Z\\n\`; // every ride there is
  }
}

const app = await testKit.app({ classes: [RideController, HttpServerHost] }); // hide
// packages/digest/src/digest.ts: one route of the mail, answered in process
const answerOf = (path: string) =>
  httpServer.dispatch({ method: 'GET', path, query: {}, headers: {}, body: undefined, files: {} }, { maxBytes: 4096 });

const count = await answerOf('/rides/today/count');
out('count.body', count.body);

const rides = await answerOf('/rides/export');
out('rides.status', rides.status);
out('error', (rides.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: '`@Sse()` returns an `Observable` of `MessageEvent`s; NDJSON, backpressure and a client that stops reading are left to your own code.',
  },
  {
    id: 'bodies',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'Bodies, forms and odd requests',
    summary:
      'Every provider reads a request the same way, because the server reads it, never the framework’s parsers. Before any route, the target is checked (`requestTarget`): a path with an empty segment (`/bikes//b-17`), a backslash or a dot segment (`.`, `..`, also as `%2e`) is 400 `InvalidPathError`, since `node:http` would resolve it and Express would not, and a rule of a gateway in front could be passed around.\n\n**Parsed bodies.** Bodies are read within `bodyLimitBytes` (413 `BodyTooLargeError` past it): JSON and `+json` parsed (400 `InvalidBodyError` when broken; since 2.0.37 a body that parses but is not an object, `null`, an array, a text, a number or a boolean, sent to a route whose input has fields (a DTO or an interface) is one 422 `ValidationError` at `$`, the body itself, never read as `{}` that an all-optional DTO would accept and never one error per required field, while no body at all is an empty object), text and XML as text, any other type (a file, gRPC) as bytes, and a url-encoded form like a query, a repeated field becoming a list (`parseForm`). A JSON body whose root object has more keys than every version of the route takes (`INPUT_MAX_KEYS` and the most fields a version takes from another source) is refused before it is parsed (`@leyyo/server` 2.0.148): a scan stops at the first key past the limit, and the answer is the same 422 at `$` as for the whole body. A body of 100,000 keys under the 1 MiB limit took 24 ms of the event loop before and about 2 ms after.\n\n**Forms, limits and keys.** A multipart form is read within `uploadLimitBytes`, files and fields together, the fields alone within `bodyLimitBytes` and at most 1000 parts and 100 files (`MULTIPART_PARTS_LIMIT`, 413 `TooManyPartsError`; `MULTIPART_FILES_LIMIT`, 413 `TooManyFilesError`); a route without an `@Upload` field takes a form within `bodyLimitBytes` only, so a large form is never buffered before its checks. Once a limit is passed nothing more is kept, but the rest of the body is read and dropped, at most 8 MiB more (`BODY_DRAIN_LIMIT_BYTES`): a body left unread makes Node reset the socket, and the client would see `ECONNRESET` instead of the 413; past that the socket is closed, so a client can not keep the server reading. Every key of a query, a form or a JSON body is an own property (`__proto__`, `toString`), never the prototype (`parseQuery`; the form’s prototype stays `Object.prototype`), and the input pipeline drops the keys the type does not declare.\n\n**The raw body.** Next to the parsed `body`, the request (`HttpRequest`, `ctx.find(HTTP_REQUEST)`) keeps `rawBody` since 2.0.34: the bytes of a JSON, url-encoded, text or binary body exactly as the client sent them, as a `Uint8Array` (a view of the bytes already read, never a copy), on every provider of a Node.js server and of a function platform. It is what a signature over the body covers, which parsing and writing the body again would break: `@VerifyWebhook` of `@leyyo/webhook-receiver` checks webhooks over it (`/webhook-receivers/#verify`). Never parse it again for the input; `body` is that. A multipart form has none, its parts are streamed. The in-memory server of tests (`MemoryHttpProvider`, `app.inject` of `@leyyo/test`) has it since 2.0.36: `inject({ rawBody })` takes the bytes as a string (UTF-8) or a `Uint8Array`, and without a `body` it is the body too, read by its `content-type` as over the network: JSON, the fields of an url-encoded form, text, any other type as bytes (`@leyyo/server` 2.0.176); without `rawBody` the bytes are made from `body` as a client would send them (a string as it is, any other value as JSON). So a test of a signed route signs the bytes it injects.',
    examples: [
      {
        id: 'http-api-bodies',
        title: 'A path that climbs to the metrics, and keys that stay keys',
        intro:
          'A penetration test found that `/bikes/%2e%2e/leyyo/metrics` reached the metrics on one provider and not on another, so a rule of the gateway could be walked around. The server now refuses such a path before any route, on every provider. And a form or a query with `__proto__` or `toString` keeps them as plain keys, never touching the prototype. `request` stands for a client (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/fleet/bike.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost, parseForm, parseQuery } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class BikeIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}

@Controller({ path: '/bikes' })
@Public() // open on purpose; a route without security is closed in production
class BikeController {
  @Get('/:bikeId')
  @Input(BikeIdDto)
  @Output(BikeIdDto)
  one(input: BikeIdDto): BikeIdDto {
    return input;
  }
}

const app = await testKit.app({ classes: [BikeController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide

const bike = await request('GET /bikes/b-17');
out('bike.body', bike.body);

const escape = await request('GET /bikes/%2e%2e/leyyo/metrics');
out('escape.status', escape.status);
out('error', (escape.body as { name: string }).name);

// What every provider reads forms and queries with
const form = parseForm('size=M&size=L&__proto__=x&note=helmet%20%26%20lock');
out('form', form);

const query = parseQuery('station=kadikoy&tag=a&tag=b&toString=1');
out('query', query);
await app.stop(); // hide`,
      },
    ],
    nest: 'The parsers of Express (`body-parser`, multer) or of Fastify, each with its own limits, its own reading of `__proto__` and its own resolution of `..` in a path.',
  },
  {
    id: 'route-options',
    principles: ['single-source', 'fail-fast'],
    level: 'scale',
    label: 'HEAD, OPTIONS and a body limit per route',
    summary:
      'Three things a route can say for itself, in the contract, so the server, a remote client and the API document read the same line.\n\n**`@Head(path)` and `@Options(path)`.** Routes of those methods; their fields go to the query by default, as for `@Get` and `@Delete`. Without one the server answers by itself: a `HEAD` falls back to the `GET` route of the path, and an `OPTIONS` is a 204 with `Allow`. A route written with `@Head` wins over that fall-back and is answered without a body (RFC 9110 9.3.2), which is what a download needs when the `GET` is too costly to run only for its headers. An `OPTIONS` call is answered in this order: the CORS preflight first, by the server; then the `@Options` route; then the automatic 204 with `Allow`. So a route of your own never breaks CORS.\n\n**`@BodyLimit(bytes)`.** On a method or on a class, where the method’s wins. It is the largest body that route reads, and it replaces the server’s `bodyLimitBytes` and `uploadLimitBytes` for that route, up or down, for every kind of body: JSON, text, bytes, a streamed body, and the fields and files of a form together. A body over it is 413 `BodyTooLargeError`. One import route can take 50 MiB while every other route keeps the server’s small limit, and a sign-in route can take less than the default. The number is a whole number from 1; anything else is refused when the class is decorated (`leyyo.http.invalid-body-limit`), never at the first large request. It is `route.bodyLimitBytes` in the contract. A lazy controller’s limit holds before its class loads: `leyyo extract` writes it into the record (below).\n\n**`@StreamBody` on every provider.** A large body that is no form, no JSON and no text (a file sent as the body, a tus chunk) can come to its route as a stream: `@StreamBody()` on a controller or a route hands it on as `HttpRequest.bodyStream` as it arrives, within `bodyLimitBytes` (past it `BodyTooLargeError`, 413), and leaves `body` and `rawBody` unset; JSON, forms and text on the same route are still read whole. A streamed request body works on all thirteen providers, the function platforms included, and on the memory server of tests: `inject` hands such a body to a `@StreamBody` route as `bodyStream` too (`@leyyo/server` 2.0.176).',
    examples: [
      {
        id: 'http-api-route-options',
        title: 'A report whose HEAD costs nothing, and an import with its own limit',
        intro:
          'The fleet report takes seconds to build, and the dashboard only asked whether it changed, with `HEAD`, which ran the whole `GET`. And the import of bike lists needed bodies larger than any other route may take. Both are one decorator on the route. `request` stands for a client (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/fleet/report.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { BodyLimit, Get, Head, Post, routesOf } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class ReportDto {
  @Field('leyyo.core.PlainText')
  built!: string;
}

class ImportDto {
  @Field('List<leyyo.core.PlainText>')
  frameNos!: string[];
}

@Controller({ path: '/fleet' })
@Public() // open on purpose; a route without security is closed in production
class ReportController {
  @Get('/report')
  @Output(ReportDto)
  report(): ReportDto {
    out('GET ran', 'the costly build');
    return { built: 'now' };
  }

  @Head('/report')
  check(): void {
    out('HEAD ran', 'only the cheap check');
  }

  @Post('/import')
  @BodyLimit(50 * 1024 * 1024) // this route only; the others keep the server's limit
  @Input(ImportDto)
  @Output(ImportDto)
  import(input: ImportDto): ImportDto {
    return input;
  }
}

const app = await testKit.app({ classes: [ReportController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide

const head = await request('HEAD /fleet/report');
out('head.status', head.status);
out('head.body', head.body ?? 'none');

const options = await request('OPTIONS /fleet/import');
out('options', { status: options.status, allow: options.headers.Allow });

// What the contract says, for the server, a remote client and the API document alike
out('limits', routesOf(ReportController).map((r) => [r.method, r.path, r.bodyLimitBytes ?? 'the server default']));
await app.stop(); // hide`,
      },
    ],
    nest: '`@Head()` and `@Options()` exist; a body limit per route is a parser middleware mounted for that path by hand (`json({ limit })` on Express, `bodyLimit` in the route options on Fastify), outside the controller and unknown to the API document.',
  },
  {
    id: 'maintenance',
    level: 'scale',
    label: 'Routes off for maintenance',
    summary:
      'The central application may turn routes off from the hub, without a deploy, when the service allows it (`SERVER_MAINTENANCE_CAN_SWITCH_FROM_HUB=true`, `MaintenanceConfig`; off by default). A command names routes by `controller` (its FQN), `method` and `path` (the template, context path included); a field left out matches every route, and `service` and `pod` narrow it to one service or one pod. A route that is off answers 503 `RouteMaintenanceError` with `reason` and `until` in its params (shown, unlike other 5xx) and `Retry-After` when the end is known; the other routes answer as before; it is on again at `until`, or when the hub sends `http.maintenance-off`. The commands travel on three channels: `http.maintenance-on` turns routes off at once, `http.maintenance-off` lifts every command its route fields cover, and a pod that starts asks for the ones that still hold for its service and pod and takes them on `http.maintenances`, so a restart never opens a route that is under maintenance. The central side is the product’s own operations server, which writes these commands to their channels (the sample receiver of the playbook shows how a command is sent, for the scheduler). A `@Render` route answers the page the command brings or its maintenance template. Leyyo’s own routes (the probes, the metrics) are never turned off. Commands come from outside, so they are bounded: those whose end passed are dropped when the next comes, at most 1,000 are kept (the oldest go, with a warning), and a page over 64 KiB refuses its command. `httpMaintenance.find(route)` tells whether a route is off now and `httpMaintenance.commands` lists what holds.',
    examples: [
      {
        id: 'http-api-maintenance',
        title: 'No new rentals while the payment provider moves',
        intro:
          'The payment provider moved data centres one night, and new rentals had to stop while riders could still see theirs. Maintenance turns off one route, not the service: the command comes from the central application through the hub, and every pod applies it. Here the hub’s commands are applied by hand (hidden), and `request` stands for the app.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/rental.controller.ts
import { Output } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost, httpMaintenance } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

@Controller({ path: '/rentals' })
@Public() // open on purpose; a route without security is closed in production
class RentalController {
  @Post()
  @Output('string')
  open(): string {
    return 'r-1043';
  }

  @Get()
  @Output('string')
  list(): string {
    return 'r-1042, r-1043';
  }
}

const app = await testKit.app({ classes: [RentalController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide
// 22:00: the central application turns POST /rentals off, through the hub
httpMaintenance.$testApply('on',  { method: 'POST', path: '/rentals', reason: 'payment provider migration', until: '2099-01-01T06:00:00Z' }); // hide

const refused = await request('POST /rentals');
const error = refused.body as { name: string; params: Record<string, unknown> };
out('refused.status', refused.status);
out('error', error.name);
out('params', error.params);

const list = await request('GET /rentals');
out('list.body', list.body); // reading still works
out('reason', httpMaintenance.find( // what a status page shows
  { method: 'POST', path: '/rentals' })?.reason);

// 06:00: and on again
httpMaintenance.$testApply('off',  { method: 'POST', path: '/rentals' }); // hide
const opened = await request('POST /rentals');
out('opened.status', opened.status);
httpMaintenance.$testReset(); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'A maintenance mode is code of your own: a guard or a middleware that reads a flag from a store, per service.',
  },
  {
    id: 'observing',
    principles: ['12f-11'],
    level: 'scale',
    label: 'What the server measures and writes',
    summary:
      'The server measures every route itself, whatever stands in front of it: `http_server_requests_total{method, route, status}` and `http_server_request_duration_seconds{method, route}`, the route being its template, never the concrete path, and the method `_OTHER` for a request that matched no route with a method outside the HTTP methods and `PATCH` (`httpServerMetrics`, created through `metricFactory` of the core when the application plugs in a metrics package; nothing is measured without one). Every call writes a few small values into the call context, named after the OpenTelemetry conventions: `httpCall.method`, `httpCall.route` (the template, context path included) and `httpCall.path` (the raw path, without the query); on a function platform also `faasCall.invocationId` and `faasCall.isColdStart`. With `SERVER_SHOULD_LOG_ACCESS=true` (when the key is not set it is on in `development` only, since `@leyyo/server` 2.0.151, where a developer reads the status of every call, and off elsewhere, as an Ingress or a gateway often writes one already; `test` stays off, so the logs of the tests do not change) `accessLog` writes one `info` line of `leyyo.http.Access` per request (`http request`): method, route, path, status, duration, client address and correlation id; never the query, the headers or the bodies. The `baggage` of another service is read only from trusted callers (`SERVER_IS_BAGGAGE_TRUSTED`, or `.http({ isBaggageTrusted })`, which wins); `traceparent` is read either way. These keys share one config section, `ServerConfig`; `AccessLogConfig` and `BaggageConfig` are older names of it, kept for code written before. On a developer machine (`deployEnv` of `CommonConfig` is `development`) the server writes one `route` line per route after `http server listening` (since server 2.0.134): its method, its full path and its version when it is not 1; a deployed service writes none, since there they are noise in the logs and `leyyo list route` reads the routes from the manifest.',
    examples: [
      {
        id: 'http-api-observing',
        title: 'What a handler knows of its call, and the access line',
        intro:
          'Ops wanted one log line per request with the route pattern, not the raw path, so the dashboards group `/bikes/b-17` and `/bikes/b-21` together. The handler can read the same through `httpCall`. The access line is on with `SERVER_SHOULD_LOG_ACCESS`; its duration is left out here. `request` stands for a client (hidden).',
        kind: 'run',
        code: `// src/fleet/bike.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, httpCall, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class BikeIdDto {
  @Path()
  @Field('leyyo.core.PlainText')
  bikeId!: string;
}
class CallView {
  @Field('leyyo.core.PlainText')
  method!: string;

  @Field('leyyo.core.PlainText')
  route!: string;

  @Field('leyyo.core.PlainText')
  path!: string;
}

@Controller({ path: '/bikes' })
@Public() // open on purpose; a route without security is closed in production
class BikeController {
  @Get('/:bikeId')
  @Input(BikeIdDto)
  @Output(CallView)
  one(): CallView {
    return Object.assign(new CallView(), { method: httpCall.method, route: httpCall.route, path: httpCall.path });
  }
}

// hide-start
const app = await testKit.app({
  classes: [BikeController, HttpServerHost],
  http: { contextPath: 'rentals-api' },
  config: { SERVER_SHOULD_LOG_ACCESS: true },
});
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never);
// hide-end
const answer = await request('GET /rentals-api/bikes/b-17?station=kadikoy', { headers: { 'correlation-id': 'c-1' } });
out('answer.body', answer.body);

const access = app.logs.find((l) => l.logger === 'leyyo.http.Access'); // hide
const accessLine = { message: access?.message, route: access?.fields?.['route'], status: access?.fields?.['status'] }; // hide
out('accessLine', accessLine); // the line in the log, without its duration
await app.stop(); // hide`,
        logs: false,
      },
    ],
    nest: 'An interceptor or a middleware of your own for the access log and for `prom-client` metrics, usually labelled with the concrete path unless you map it to the route.',
  },
  {
    id: 'pages',
    level: 'scale',
    label: 'HTML pages from a route',
    summary:
      "`@Render` of `@leyyo/server-render` answers a route as a page of a template of `@leyyo/template` (`text/html`). The template gets `{ data }`, the answer the API would send as JSON after `@Output`, which the route needs; it may be picked per answer (`@Render((r) => (r.isDraft ? 'order-draft' : 'order-detail'))`). Texts, dates, amounts and the context fields marked `render` come through the helpers of the templates. The engine is the one attached, or the one named by `engine`; it is found when the route is mounted, so a missing or ambiguous one stops the start. An error of the route answers an error page with the status of the error, getting `{ error }`, the `ErrorResponse` in the caller’s language: by the error’s name or a class it extends, then by status (`errors: { RecordNotFoundError: 'not-found', 500: 'oops' }`), then `error`, else a plain page of Leyyo with every value escaped; `error: false` answers the JSON body. `httpRender.configure({ engine, error, errors, maintenance })` sets these for every `@Render` route, and a route’s own key wins. A `@Redirect` renders nothing, and an address function that gives `undefined` lets the page answer, so a form shows itself again with its errors. A handler of a page answers a DTO, a list or nothing; bytes, text, a stream or `@Download` are developer errors. The server itself knows only JSON: the package adds its writer to `httpBodyWriters` when it is imported.",
    examples: [
      {
        id: 'http-api-pages',
        title: 'The rental page, and its error pages, from the same route',
        kind: 'code',
        intro:
          'The returns desk wanted plain HTML pages without a front-end project. A route that already answers JSON can render a template instead; errors render their own pages, and a form that made a record redirects to it (post, redirect, get), so a refresh never posts twice. Code only: the templates are files of the assets of a built application.',
        result:
          'GET /rentals/r-1042          200 text/html: rental-detail with { data: RentalDto }\nGET /rentals/r-9999          404 text/html: not-found with { error: ErrorResponse }\nGET /rentals/x (bad input)   422 text/html: error with { error: ErrorResponse }\nPOST /rentals, no id given   200 text/html: rental-form again, with what the handler answered\nPOST /rentals, r-1043 made   303 Location: /rentals/r-1043, no page',
        code: `// src/rentals/rental.pages.ts
import { Render, httpRender } from '@leyyo/server-render';
import { TemplateMustache } from '@leyyo/template-mustache';

TemplateMustache.create().attach();
httpRender.configure({ error: 'error', errors: { 404: 'not-found' }, maintenance: 'maintenance' });

@Controller({ path: '/rentals' })
@Public()
class RentalPages {
  @Get('/:rentalId')
  @Input(RentalIdDto)
  @Output(RentalDto)
  @Render('rental-detail') // src/assets/templates/rental-detail.mustache
  detail(input: RentalIdDto): Promise<RentalDto> { ... }

  @Post()
  @Input(NewRentalDto)
  @Output(RentalDto)
  @Render('rental-form')
  @Redirect((r: RentalDto) => (r.id === undefined ? undefined : \`/rentals/\${r.id}\`))
  create(input: NewRentalDto): Promise<RentalDto> { ... }
}`,
      },
    ],
    nest: "`@Render('index')` with a view engine set on the Express or Fastify adapter (`app.setViewEngine`); error pages through an exception filter of your own.",
  },
  {
    id: 'prefer',
    level: 'build',
    label: 'What the client prefers: the Prefer header',
    summary:
      '`httpPrefer` of `@leyyo/common-http` reads the client’s `Prefer` header of RFC 7240 and writes `Preference-Applied`. The server reads the header of every call (at most 16 preferences, the first of a name wins, parameters after `;` dropped); a handler or a package then asks for its own preference with `httpPrefer.valueOf(name)` and says `httpPrefer.apply(name)` when it applied it. A preference is a hint: a call that does not know it, or cannot apply it, ignores it and answers as usual, and only the preferences a call applied go into `Preference-Applied`. A package whose answer depends on a preference also sets `Vary: Prefer`, so a cache keeps the answers apart. It lives in the contract package (`@leyyo/server` re-exports it), so a package that gives a preference its meaning depends on the contract, not on the server. The first preference with a meaning is `view` of `@leyyo/entity-http`: `Prefer: view=card` on the list and filter routes of an entity.',
    examples: [
      {
        id: 'http-api-prefer',
        title: 'A shorter report for the client that asks for one',
        intro:
          'The dashboard needs only the totals of the daily report, the back office the whole of it. Instead of a second route the dashboard sends `Prefer: detail=totals`; the handler applies it and the answer says so. A value the handler does not know changes nothing. `request` stands for the two clients (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/reports/report.controller.ts
import { Field, Output } from '@leyyo/core';
import { Get, httpPrefer } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class DailyReportDto {
  @Field('leyyo.core.Integer')
  rentals!: number;

  @Field('leyyo.core.Integer')
  revenueEur!: number;

  @Field('leyyo.core.Integer | undefined')
  lateReturns?: number;
}

@Controller({ path: '/reports' })
@Public()
class ReportController {
  @Get('/daily')
  @Output(DailyReportDto)
  daily(): DailyReportDto {
    const totals = { rentals: 42, revenueEur: 310 };
    if (httpPrefer.valueOf('detail') === 'totals') {
      httpPrefer.apply('detail'); // the answer carries Preference-Applied: detail=totals
      return totals;
    }
    return { ...totals, lateReturns: 3 };
  }
}

const app = await testKit.app({ classes: [ReportController, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide
const dashboard = await request('GET /reports/daily', { headers: { Prefer: 'detail=totals' } });
out('dashboard', dashboard.body);
out('dashboard.applied', dashboard.headers['Preference-Applied']);

const office = await request('GET /reports/daily', { headers: { Prefer: 'detail=charts' } });
out('office', office.body);
out('office.applied', office.headers['Preference-Applied'] ?? 'not applied');
await app.stop(); // hide`,
      },
    ],
    nest: "Nothing for `Prefer`: `@Headers('prefer')` and a parser of your own in each handler, `Preference-Applied` set by hand on the response.",
  },
  {
    id: 'idempotency',
    level: 'scale',
    label: 'A call sent twice runs once: the Idempotency-Key header',
    summary:
      "`@Idempotent()` of `@leyyo/caller-idempotency` (experimental) makes a route idempotent by the `Idempotency-Key` header (IETF draft): the first call with a key runs and its answer is kept; a repeat with the same request gets that answer again, with `Idempotent-Replayed: true`, the key header as it came and `Cache-Status: leyyo-idempotency; hit`; the key with another body or other route parameters is refused with 422 `IdempotencyKeyReusedError`; a repeat while the first still runs with 409 `IdempotencyKeyRunningError` and `Retry-After`. Without a key the call runs as usual, or is refused with 400 `IdempotencyKeyMissingError` on a route with `required: true`.\n\n**What is kept.** Only what the handler answers: a success or a 4xx is kept, a 5xx frees the key, so a retry after a failure that came after a side effect runs it again (keep such work behind an outbox or make it idempotent itself). Where neither is possible, `@Idempotent({ keepServerErrors: true })` keeps the 5xx too (since `@leyyo/caller-idempotency` 0.1.21): a repeat gets the same error with `Idempotent-Replayed: true` and the handler is not run again, so the caller looks the outcome up instead of charging twice; the key of a call whose pod died is then 409 `IdempotencyOutcomeUnknownError`, not run. An input that fails its checks is refused before `@Idempotent` runs, so it is not kept: a corrected body under the same key runs. The kept answer is the status, the media type, the headers of `CALLER_IDEMPOTENCY_KEPT_HEADERS` (not `Set-Cookie` by default) and the body, for `CALLER_IDEMPOTENCY_TTL_MS` (24 hours by default); streams are not kept. Fields marked `@Pii` or `@Secret` are encrypted with `@leyyo/protect` before they reach the store.\n\n**Whose key.** A key belongs to the tenant (when `idempotency.useTenant` is set), the caller (`caller.userId`, else `caller.clientId`; never the IP) and the route. The request is told apart by a SHA-256 of its body and route parameters with the object keys sorted, so the order of the fields never counts. The key is read from the header only, never from the query.\n\n**The setup.** `IdempotencyRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/caller-idempotency-records` attaches the store of the answers, `main`, the one `@Idempotent` uses, and `LockRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/lock-records` the leases of the running calls (`@leyyo/lock`). Answers must survive, so the store is durable, never a cache only; in tests `idempotency.attachMemory()` and `locks.attachMemory()` keep them in the process. Without an attached `main` a memory store is made when it is first needed: it is lost on a restart and not shared by the pods, so in `development` and `test` it runs with a developer warning (`leyyo.caller.idempotency.memory`), elsewhere only with a reason, `attachMemory('main', { memory: { reason } })` or `CALLER_IDEMPOTENCY_MEMORY_REASON`. The start checks it: where `@Idempotent` is used, a memory store without a reason stops the start with `leyyo.caller.idempotency.memory-refused` instead of the first call with a key.\n\n**Jobs and messages.** `@Idempotent()` also works on an `@OnJob` method of `@leyyo/queue` and an `@OnEvent` method of `@leyyo/broker`: a redelivered job or message with the key runs its handler once. The key is the `Idempotency-Key` header of the job or the message, else a field of the input of the format `leyyo.caller.IdempotencyKey`.",
    examples: [
      {
        id: 'http-api-idempotency',
        title: 'A payment the app sent twice',
        intro:
          'The rider taps Pay in a tunnel; the app gets no answer and sends the payment again with the same `Idempotency-Key`. The card is charged once: the repeat gets the first answer back. The same key with another amount is a mistake of the client and is refused. `request` stands for the app; hidden lines attach the memory stores of the tests, where production attaches its durable ones.',
        kind: 'run',
        logs: false,
        code: `// src/payments/payment.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { Idempotent } from '@leyyo/caller-idempotency';
import { idempotency } from '@leyyo/caller-idempotency'; // hide
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide
import { locks } from '@leyyo/lock'; // hide

class PaymentInput {
  @Field('leyyo.core.PlainText')
  rentalId!: string;

  @Field('leyyo.core.Integer')
  amountEur!: number;
}

class PaymentDto {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.Integer')
  amountEur!: number;
}

let charges = 0;

@Controller({ path: '/payments' })
@Public()
class PaymentController {
  @Post()
  @Idempotent({ required: true })
  @Input(PaymentInput)
  @Output(PaymentDto)
  pay(input: PaymentInput): PaymentDto {
    charges += 1; // the card is charged here
    return Object.assign(new PaymentDto(), { id: \`pay-\${charges}\`, amountEur: input.amountEur });
  }
}

// hide-start
idempotency.attachMemory('main', { memory: { reason: 'an example' } });
locks.attachMemory('main', { memory: { reason: 'an example' } });
const app = await testKit.app({ classes: [PaymentController, HttpServerHost] });
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never);
// hide-end
const key = { 'Idempotency-Key': 'tap-7f3a' };
const first = await request('POST /payments', { headers: key, body: { rentalId: 'r-1042', amountEur: 12 } });
out('first', { status: first.status, body: first.body });

// no answer arrived, so the app sends it again
const again = await request('POST /payments', { headers: key, body: { rentalId: 'r-1042', amountEur: 12 } });
out('again', { status: again.status, body: again.body, replayed: again.headers['Idempotent-Replayed'] });
out('charges', charges);

// the same key with another amount
const other = await request('POST /payments', { headers: key, body: { rentalId: 'r-1042', amountEur: 15 } });
out('other', { status: other.status, name: (other.body as { name: string }).name });

// a route that requires the key, called without one
const bare = await request('POST /payments', { body: { rentalId: 'r-1042', amountEur: 12 } });
out('bare', { status: bare.status, name: (bare.body as { name: string }).name });
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: an interceptor and a store of your own (or a community package), with the running call, the reused key and the 5xx to decide by hand.',
  },
  {
    id: 'add-route',
    level: 'extend',
    label: 'A route a package adds',
    summary:
      "A package that serves an endpoint without a contract (a GraphQL endpoint, a webhook receiver, a hook of the platform) adds its route to the server at bootstrap: `httpServer.addRoute({ method, path, owner, handle })`, where `handle` gets the request (method, path, params, query, headers, the parsed body and its bytes as they came, `rawBody`, files, the address) and answers `{ status, headers, body }`. The route is matched with the others by specificity, goes through CORS, the security headers and the error answers like every route, and is checked for duplicates. A path under `/leyyo/` is reserved for the platform: it is served by a class whose FQN starts with `leyyo.`, or by a controller of any namespace that extends the contract of Leyyo declaring the route (`@Fqn('velo.texts.ReadController') @Controller() class ReadController extends I18nReadApi` of `@leyyo/i18n`, since server 2.0.160). A route such a controller adds itself there, and a `@Lazy()` controller there, are still refused with `leyyo.http.reserved-path`; a route added with `addRoute` is checked by its `owner`, and one without an owner is never Leyyo’s.\n\n**A raw path.** A library that answers plain HTTP itself (Socket.IO’s long polling below `/socket.io/`) needs the requests as `node:http` made them, on the same port as the API. Since server 2.0.135, `addRawPath({ path, handle })` of the HTTP server provider (`provider.get(HttpServerProvider)`) hands the requests of one path prefix to `handle(request, response)` before any routing: the prefix is taken from the routes, the static files and the 404 of the server, on every server on `node:http` (node, Express, Fastify, Koa, Hono and Elysia on Node.js), and it returns a disposer that gives the prefix back. The prefix is checked when it is added: a path below the server, never the whole server (`leyyo.http.invalid-raw-path`), not under `/leyyo/` unless its owner is Leyyo’s (`leyyo.http.reserved-path`), not taken twice (`leyyo.http.duplicate-raw-path`); the longest prefix wins. A function platform or a fetch runtime refuses it at start (`leyyo.http.raw-path-unsupported`), not at the first client. A handler that throws answers the standard 500 and is logged; the timeouts and the connection limits of the server hold, and a target the server refuses (`..`, `//`) never reaches the library. It brings nothing the server does for a route: the body, CORS, the security headers, the metrics and the access log are the handler’s own business. It is a door for a library, not a second way to write endpoints (`@leyyo/websocket-socketio` uses it for long polling).",
    examples: [
      {
        id: 'http-api-add-route',
        title: 'A package that brings its own webhook route',
        intro:
          'The payments package receives the provider’s webhooks, and an application that installs it should not write a controller for that. The package’s host adds the route while the application boots, before the server mounts its table; the route then goes through the same server as the others. `request` stands for the payment provider calling (hidden).',
        kind: 'run',
        logs: false,
        code: `// packages/payments/src/payment-webhook.host.ts
import { Injectable, OnBootstrap } from '@leyyo/core';
import { HttpServerHost, httpServer } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class PaymentWebhookHost {
  @OnBootstrap({ before: [HttpServerHost] })
  mount() {
    httpServer.addRoute({
      method: 'POST',
      path: '/webhooks/payments',
      owner: PaymentWebhookHost,
      acceptsUploads: false,
      handle: async (request) => {
        out('signature', request.headers['webhook-signature']);
        out('event', request.body);
        return { status: 202, headers: {}, body: { accepted: true } };
      },
    });
  }
}

const app = await testKit.app({ classes: [PaymentWebhookHost, HttpServerHost] }); // hide
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide
const answer = await request('POST /webhooks/payments', {
  headers: { 'webhook-signature': 'v1,abc' },
  body: { type: 'payment.paid', rentalId: 'r-1042' },
});
out('answer.status', answer.status);
out('answer.body', answer.body);
await app.stop(); // hide`,
      },
      {
        id: 'http-api-add-raw-path',
        title: 'A library that answers its own requests below a prefix',
        intro:
          'A package brings a library that speaks plain HTTP itself (an Engine.IO server, as Socket.IO’s long polling uses). Its requests go to the library as `node:http` made them, before any route; a route below the prefix is never reached, and the disposer gives the prefix back. `engine` is the library’s own server.',
        kind: 'code',
        code: `import { provider } from '@leyyo/core';
import { HttpServerProvider } from '@leyyo/server';

const remove = provider.get(HttpServerProvider).addRawPath({
  path: '/orders-api/socket.io',
  handle: (request, response) => engine.handleRequest(request, response),
});`,
        result:
          'GET /orders-api/socket.io/?EIO=4&transport=polling is answered by the library; on a function platform the start fails with leyyo.http.raw-path-unsupported.',
      },
    ],
    nest: '`app.getHttpAdapter().post(...)` on the framework, outside the pipeline: no filters, no CORS of the application, nothing that checks it.',
  },
  {
    id: 'provider-authors',
    level: 'extend',
    label: 'Writing a provider',
    summary:
      'A provider brings a framework or a platform and nothing else: the routes, the input pipeline, the answers and the errors stay the server’s, which is why every provider answers alike (and runs the shared `serverSuite` and `inputSuite` of `@leyyo/server-testing`). A framework that listens extends `HttpServerProvider` with its own `HttpServerSetup`; a function platform extends `HttpFunctionProvider` (no port; `dispatch` answers one request, with its body as `bodySource` (`UnreadFunctionRequest`) so it is read within the limits of its route once the route is found, and a request no route takes is answered (404, 405) without reading its body; `faas: { invocationId }` fills `faasCall`) and its handler calls `startFunction()` first, which starts the application once, on the first call. On the way in: `requestTarget.check(url)` before routing, `readBody(source, headers, this.bodyLimitsOf(route))` for the body (its `raw` bytes go on to the request as `rawBody`; a multipart form has none) (`parseForm` and `MultipartForm` for a framework that parses forms itself, so the limits are the same), `parseQuery` for the query, and `HttpRouter` (sorted by `compareRoutePaths`) for a provider without a router. On the way out: every answer through `this.finish(reply, origin)`, which adds only CORS and the security headers (the ETag, the compression, `Server-Timing`, the access log and the metrics are done by the server before the answer reaches the provider, so a provider adds none of them), `replyPayload(reply)` for the bytes and media type, `replyHeaders(reply)` with lists as arrays (one `Set-Cookie` each); a stream through `pipeStream(stream, res)`, `guardStall(stream, res)` for a framework that pipes itself, or `bufferReply(reply, { timeoutMs, maxBytes })` on a platform that sends one body (`maxBytes` stops a stream at the bytes the platform can answer, 507 `StreamBufferTooLargeError`, instead of reading it whole first). An error before a handler runs is answered by `errorReply(error, { request })`, through the application’s error filters; `localizeErrorReply` adds `Content-Language` to an error reply built another way. A package that answers routes in a form other than JSON adds a resolver to `httpBodyWriters`, as `@leyyo/server-render` does. The `handler()` of a function provider first calls `functionEntry.useAssets()`: the `assets` folder next to the entry module becomes the application’s asset folder, since a function platform runs its own main script and `process.argv[1]` is not the application’s; `entryRun` of `@leyyo/server-testing` checks it by bundling a function and calling it from another folder, as a platform does.',
    examples: [
      {
        id: 'http-api-provider-authors',
        title: 'The shape of a function platform',
        kind: 'code',
        intro:
          'A team deploys to an edge platform leyyo has no provider for. Its provider follows `AwsLambdaProvider`: the platform hands over a request with the whole body, the provider reads it with the server’s own `readBody` and `parseQuery` (so a request reads the same as everywhere) and dispatches it to the routes.',
        result:
          'the platform’s requests answered by the routes of the application, with the same answers as on a listening server',
        code: `// packages/server-edge/src/edge.provider.ts
import { BaseError, provider, type ProviderFactory } from '@leyyo/core';
import {
  errorReply, HttpFunctionProvider, HttpServerSetup, parseQuery, readBody, replyHeaders, replyPayload,
  startFunction, type HttpReply, type HttpServerSetupOptions,
} from '@leyyo/server';
import type { EdgeAnswer, EdgeEvent } from 'edge-platform'; // the platform's own types

export class EdgeSetup extends HttpServerSetup<EdgeProvider> {}

export class EdgeProvider extends HttpFunctionProvider {
  readonly native = undefined;

  static create(name?: string): EdgeSetup {
    const factory: ProviderFactory<EdgeProvider, HttpServerSetupOptions> = (o, n) => new EdgeProvider(n, o);
    return new EdgeSetup(name, factory);
  }

  /** The platform calls this for every request. */
  static handler(): (event: EdgeEvent) => Promise<EdgeAnswer> {
    return async (event) => {
      await startFunction(); // the cold start, once
      return provider.get(EdgeProvider).invoke(event);
    };
  }

  protected constructor(name: string | undefined, options: Readonly<HttpServerSetupOptions>) {
    super('edge-functions', name, options.http);
  }

  async invoke(event: EdgeEvent): Promise<EdgeAnswer> {
    const headers = event.headers; // names in lower case
    let reply: HttpReply;
    try {
      const read = await readBody(event.body, headers, this); // the limits of .http(...)
      reply = await this.dispatch({
        method: event.method, path: event.path, query: parseQuery(event.search),
        headers, body: read.body, files: read.files, faas: { invocationId: event.id },
      });
    } catch (e) {
      reply = this.finish(errorReply(BaseError.cast(e)), headers['origin']);
    }
    const payload = replyPayload(reply);
    return { status: reply.status, headers: replyHeaders(reply), body: payload?.content, type: payload?.contentType };
  }
}`,
      },
    ],
    nest: 'A custom `HttpAdapter` (`AbstractHttpAdapter`) per framework, with its own body parsing, routing and error answers.',
  },
];

/** What a package author uses, beyond the section above: one line each. */
export const HTTP_AUTHOR_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'requestTarget.check(target)',
    does: 'throws 400 `InvalidPathError` for `//`, a backslash or a dot segment (`%2e` too) in the path of `req.url`; the query is not looked at',
  },
  {
    member: 'readBody(source, headers, limits)',
    does: 'the body of a stream or a buffer, as `{ body, files }`: JSON, url-encoded and multipart forms, text, else bytes, within `BodyLimits`',
  },
  {
    member: 'parseForm(text), MultipartForm',
    does: 'a url-encoded form as fields (repeated ones as lists), and a multipart form collected within the same limits, for a framework with its own parser',
  },
  {
    member: 'BODY_DRAIN_LIMIT_BYTES, MULTIPART_PARTS_LIMIT',
    does: '8 MiB read and dropped after a refused body before the socket is closed; 1000 parts at most in a form',
  },
  {
    member: 'parseQuery(search)',
    does: 'a query as own keys, repeated keys as lists; cached, and every caller gets its own copy',
  },
  {
    member: 'HttpRouter, compareRoutePaths(a, b)',
    does: '`add(route)`, `match(method, path)` and `methodsOf(path)` (for `Allow`) for a provider without a router; the order by specificity it keeps, and the order Express is given its routes in',
  },
  {
    member: 'routeShapeOf(path), routeParamNamesOf(path), routeParamNameOf(part)',
    does: 'the shape of a route path with its names left out (`/files/*` for `/files/*path`, `/orders/:(\\d+)` for `/orders/:id(\\d+)`; two routes of one method with one shape take the same requests), the names of its parameters in order with a last wildcard among them, and the name of one part (`:id(\\d+)` is `id`, `*path` is `path`), for a provider that hands its framework the routes',
  },
  {
    member: 'replyPayload(reply), replyHeaders(reply)',
    does: 'the bytes or text of a reply with its media type (the version of the route from 2), and its headers with lists as arrays',
  },
  {
    member: 'replyFinisher',
    does: '`finish` applies compression, `ETag` and `Server-Timing` to the answer of a route (the server calls it); `tagOf(content)` is the tag of a body, `isFresh(ifNoneMatch, etag)` the weak comparison of RFC 9110 behind a 304',
  },
  {
    member: 'streamFormatOf(accept, contentType), encodeStream(items, format, options)',
    does: '`sse` or `ndjson` for a stream (the handler’s own type, else `Accept`, else NDJSON), and the items encoded in it, with ids, event names and keep-alives',
  },
  {
    member:
      'pipeStream(stream, res), guardStall(stream, res), bufferReply(reply, { timeoutMs, maxBytes })',
    does: 'a stream written to a Node.js writable as the client takes it; its chunks cut after the write stall limit for a framework that pipes them; or read whole, 504 `StreamBufferTimeoutError` past the time and, with `maxBytes`, stopped with 507 `StreamBufferTooLargeError` at the chunk that passes them',
  },
  {
    member: 'errorReply(error, options), localizeErrorReply(reply, error)',
    does: 'the answer of an error through the error filters (`request`, the route’s `filters`, `isStreamEvent`); and `Content-Language` added to an error reply built another way',
  },
  {
    member: 'httpBodyWriters',
    does: '`add(resolver)`: a resolver gives a route an `HttpBodyWriter` (`write(body)` to text or bytes and a media type, plus error filters), the first that answers wins',
  },
  {
    member: 'originCheck.isAllowed(origin, host, allowed)',
    does: 'whether a browser may open an upgrade (a WebSocket): its `Origin` is in the list, or without one the upgrade’s own host; a client without `Origin` may',
  },
  {
    member: 'nodeRuntime.check(platform, version?)',
    does: 'warns once (`leyyo.server.platform.node`) when a function platform runs a Node.js below 26, with what that platform offers instead; stops nothing',
  },
  {
    member: 'accessLog, httpServerMetrics',
    does: 'the access line of an answered request and the two route metrics, which the server writes for every route, on every provider',
  },
  {
    member: 'joinPath(...parts)',
    does: "`@leyyo/common-http`: path parts joined with one `/` each, empty parts left out (`('/orders', '/:id')` is `/orders/:id`)",
  },
  {
    member: 'routePath',
    does: '`@leyyo/common-http`: the one reader of the path syntax (fixed text, `:name`, `:name(pattern)`, a last `*name`): `parse(path)` into `RoutePathPart`s, `problemOf(path)` for why a path is no route path, `plain(path)` without its patterns (the form of labels and logs), `patternOf(part)` the pattern of a part, anchored at both ends',
  },
  {
    member: 'declaredSourcesOf(cls), sourcesOf(route, cls)',
    does: '`@leyyo/common-http`: the sources the fields of a DTO class declare, and the source of every field of a route’s input (declared, else a path parameter, else the query for `GET` and `DELETE`, the body otherwise); `inputShapes.of(route)` also covers interfaces',
  },
  {
    member: 'HTTP_CONTEXTS',
    does: '`@leyyo/common-http`: the contexts the contract serves, `http` (the server) and `http-client` (the remote client)',
  },
];
