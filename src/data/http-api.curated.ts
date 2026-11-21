/**
 * The HTTP API page (`/http/api/`): lists with paging, filters and sorting (`limit` and `offset`,
 * `POST .../filter`), versions of a route by media type, and file uploads, from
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
    label: 'Lists: paging, search, filters and sorting',
    summary:
      'A list is `GET /bikes?limit=&offset=` and answers `{ items, pagination }`; with a search, conditions or a sort it is `POST /bikes/filter?limit=&offset=` with them in the body, the paging still in the query. `limit` and `offset` out of range are corrected, never refused, and `pagination` tells what was used. A condition names a field the list allows and an operator its type takes (`eq`, `gte`, `between`, `in`, `starts`, ...); anything else is a 400, so no field or operator reaches a query unchecked.',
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
        code: `import { Field, Input } from '@leyyo/core';
import { Body, type HttpFile, Post, Upload } from '@leyyo/common-http';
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
class ReturnsController {
  @Post('/r-1042/photo')
  @Input(ReturnPhotoDto)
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
];
