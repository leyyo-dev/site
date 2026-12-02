/**
 * The chunked uploads page (`/chunked-uploads/`): `@leyyo/file-chunked`,
 * `@leyyo/file-chunked-sql` and `@leyyo/file-chunked-document` of leyyo/file-mono, resumable
 * uploads by the tus protocol 1.0. The route and its setup, the finished file, what the routes
 * answer when something goes wrong, the browser, where Leyyo departs from tus and the sizes of a
 * chunk, native parts (the chunks written to the bucket's multipart upload as they arrive), the
 * store on SQL, the store on a document database (a section of this page, like the SQL store, not a
 * page of its own), and testing.
 * The route, the requests of a tablet and the check of the chunk size at the start run, through
 * the in-memory server with SQLite in memory (the memory document store for the document store)
 * and a memory bucket (`npm run examples:generate
 * chunked`, `isolate`, outputs in `chunked.generated.json`); the other flows stay code.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const CHUNKED_SECTIONS: readonly PiiSink[] = [
  {
    id: 'route',
    principles: ['single-source'],
    level: 'build',
    label: 'A large file that survives a cut',
    summary:
      "`@ChunkedUpload({ path, chunkSizeBytes, maxSizeBytes, rules: { declared, content }, keyOf, as? })` on a method of a controller adds four routes, by the tus protocol 1.0: `POST <path>` creates an upload (201 with its address in `Location`, `Upload-Expires`, `Tus-Version`, `Tus-Extension`, `Tus-Max-Size`), `HEAD <path>/:uploadId` (and `GET`, which answers alike) tells where it stands (`Upload-Offset`, `Upload-Length`, `Upload-Metadata`, `Cache-Control: no-store`), `PATCH <path>/:uploadId` appends a chunk at `Upload-Offset` (204 with the new offset), and `DELETE <path>/:uploadId` ends it (204, then 404). The method takes no route or `@Input` of its own: it runs once, with the finished file, and what it returns is the answer of the last `PATCH` (200, or 204 when it returns nothing). The type of that answer is the method’s, `@Output(FramePhotoDto)` or its return type recorded by `leyyo gen`, and only the completion is checked against it: the other steps answer with headers and no body and are never checked (`ANSWERS_STEPS_TAG` of `@leyyo/core`, which `@ChunkedUpload` carries since core 2.0.141), so the type needs no `| undefined`. Every route runs the security of the method and its class first, and every answer carries `Tus-Resumable: 1.0.0`; a request without it is 412. The application wires where the chunks live and where the files go once: `ChunkedUploader.create().store(sqlChunkStore('main')).target('frames').attach()`, and `ChunkedUploadHost` next to the HTTP server starts it. `rules.declared` checks what the client declares at the creation (`filename` and `filetype` of `Upload-Metadata`, the size of `Upload-Length`), so a wrong file is refused before a byte is sent; `rules.content` checks the finished bytes with `fileProber.check` of `@leyyo/file-probe`, since a declaration can lie. Why tus and not a protocol of our own: the front end takes tus-js-client or Uppy, which already resume, retry and show progress. Why the chunks in a database: the next chunk may reach another pod, so nothing of an upload may live in a pod’s memory or temp folder (file-u44).",
    examples: [
      {
        id: 'chunked-route',
        title: 'Repair photos from the workshop’s tablet, on a shaky Wi-Fi',
        source:
          'file-mono/docs/use-cases.md (file-u44, file-e46); the shared suite of @leyyo/file-chunked (file-t5, file-t6)',
        intro:
          'The workshop uploads photos of a bike’s frame after a repair, from a tablet whose Wi-Fi drops in the back room. The upload goes in chunks; after a cut the tablet asks where it stopped and goes on, on whichever pod answers, and the photo service gets the finished file once. Here SQLite in memory and a memory bucket stand for PostgreSQL and S3, a one-pixel PNG for the photo, 32-byte chunks for 8 MiB ones, and `tablet` for what tus-js-client sends (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/frames/frame-photo.controller.ts
import { Field, Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { IsFileName, MediaTypeIn } from '@leyyo/file-upload';
import { ChunkedUpload, ChunkedUploader, type ChunkedFile } from '@leyyo/file-chunked';
import { sqlChunkStore } from '@leyyo/file-chunked-sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test'; // hide
import { HttpServerHost } from '@leyyo/server'; // hide
import { ChunkedUploadHost } from '@leyyo/file-chunked'; // hide
// hide-start
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const meta = (fields: Record<string, string>) => Object.entries(fields).map(([k, v]) => \`\${k} \${Buffer.from(v).toString('base64')}\`).join(',');
// hide-end

// checked at the creation, before a byte is sent
class FrameStart {
  @Field('leyyo.core.PlainText') @IsFileName() name!: string;
  @Field('leyyo.core.PlainText') @MediaTypeIn({ allow: ['image/*'] }) mediaType!: string;
  @Field('leyyo.core.Integer') sizeBytes!: number;
}
// checked on the finished bytes: the declaration may lie
class FrameContent {
  @Field('leyyo.core.PlainText') @MediaTypeIn({ allow: ['image/png', 'image/jpeg'] }) mediaType!: string;
  @Field('leyyo.core.Integer') sizeBytes!: number;
}
// the answer of the last PATCH; the other steps answer with headers only
class FramePhotoDto {
  @Field('leyyo.core.PlainText') key!: string;
  @Field('leyyo.core.PlainText') mediaType!: string;
  @Field('leyyo.core.Integer') sizeBytes!: number;
}

@Controller({ path: '/bikes' })
@Public() // open on purpose for this page; the owner of an upload is the caller's sub claim
class FramePhotoController {
  @ChunkedUpload({
    path: '/frame-photos',
    chunkSizeBytes: 32, // 8 MiB in a service: raise bodyLimitBytes of the server to match
    maxSizeBytes: 104_857_600,
    rules: { declared: FrameStart, content: FrameContent },
    keyOf: (upload) => \`frames/\${upload.metadata['bikeId']}.png\`, // the key in the bucket
  })
  @Output(FramePhotoDto)
  async uploaded(file: ChunkedFile): Promise<FramePhotoDto> {
    return { key: file.key, mediaType: file.mediaType, sizeBytes: file.sizeBytes }; // the file is in the bucket already
  }
}

// src/main.ts: where the chunks live (every pod shares them) and where the files go
// hide-start
const app = await testKit.app({
  classes: [FramePhotoController, HttpServerHost, ChunkedUploadHost],
  setup: async () => {
// hide-end
const db = SqlSqlite.create().configure({ file: ':memory:' }).attach(); // PostgreSQL in a service
const frames = BucketMemory.create('frames').configure({}).attach(); // S3 in a service
ChunkedUploader.create().store(sqlChunkStore('main', { shouldCreateTables: true })).target('frames').attach();
// hide-start
    await db.connect();
    await frames.connect();
  },
});
const tablet = async (method: string, path: string, headers: Record<string, string> = {}, chunk?: Uint8Array) => {
  const reply = await app.inject({ method, path, headers: { 'Tus-Resumable': '1.0.0', ...(chunk === undefined ? {} : { 'Content-Type': 'application/offset+octet-stream' }), ...headers }, ...(chunk === undefined ? {} : { body: chunk }) } as never);
  return { status: reply.status, offset: reply.headers['Upload-Offset'], location: reply.headers['Location'], body: reply.body };
};
// hide-end
// what the tablet sends (tus-js-client does it for you)
const created = await tablet('POST', '/bikes/frame-photos', { 'Upload-Length': String(PHOTO.length), 'Upload-Metadata': meta({ filename: 'frame.png', filetype: 'image/png', bikeId: 'vx-1042' }) });
const upload = String(created.location);
out('created.status', created.status);

await tablet('PATCH', upload, { 'Upload-Offset': '0' }, PHOTO.subarray(0, 32)); // then the Wi-Fi drops

// where did it stop? any pod can answer
const where = await tablet('HEAD', upload);
out('where.offset', where.offset);

await tablet('PATCH', upload, { 'Upload-Offset': '32' }, PHOTO.subarray(32, 64));
const last = await tablet('PATCH', upload, { 'Upload-Offset': '64' }, PHOTO.subarray(64));
// the last chunk answers what the handler returned
out('last.body', last.body);
await app.stop(); // hide`,
      },
    ],
    nest: 'Nothing built in: `@tus/server` wired by hand into the Express or Fastify instance under Nest, outside its guards, pipes and filters, or multer, which holds a whole file per request and cannot resume.',
  },
  {
    id: 'finished-file',
    level: 'build',
    label: 'The finished file: a key, the bytes or a temp file',
    summary:
      "The handler gets a `ChunkedFile`: `uploadId`, `form`, `name` (as declared), `mediaType` (from the magic bytes, never the declaration), `sizeBytes`, `probe`, `checked` (the instance of the content rules), `metadata`, `owner`, and by its `form`: `key` and `bucket` when the uploader has a target bucket (the default then, `as: 'bucket'`: the chunks are streamed in order into the bucket’s `put` and the key comes from `keyOf`, the upload’s id by default); `bytes` with `as: 'buffer'`, which needs a `maxSizeBytes` of at most 256 MiB (`CHUNKED_BUFFER_MAX_BYTES`), since the whole file is in memory; `path` with `as: 'path'` (the default without a target), a temp file of mode 0600 with a random name, removed when the handler’s call ends unless `moveTo(destination)` moved it. The chunks are deleted from the database after every completion. The object is stored with the type its content shows, never the client’s word alone (`fileProber.storedType` of `@leyyo/file-probe`, since 0.2.5): with `as: 'bucket'` the first 512 KiB are read before the put starts, so a PNG declared as `application/octet-stream` is stored as `image/png`, and the file hook saves that type. A declared type (`filetype`, else `type`) the content contradicts is refused in every form, 422 `FileTypeMismatchError`, and the upload and its object are removed: an HTML page declared as `image/png`, a “PNG” without PNG bytes, `text/html` nothing confirms. Why refuse rather than store it under the detected type: one rule for every form and for `@DirectUpload`, which cannot change a type; before 0.2.5 the object kept the client’s `filetype`, whatever its bytes were. A route with `as: 'bucket'` on an uploader without a target stops the start (`leyyo.file.chunked.no-target`). Why a temp file is removed by default: a service that forgets it would fill the pod’s disk, upload by upload.",
    examples: [
      {
        id: 'chunked-finished-file',
        title: 'Three services, three ways to take the file',
        intro:
          'The photo service keeps frames in S3; the import service reads a small CSV of bikes in memory; the video service hands a repair video to ffmpeg, which wants a file on disk.',
        kind: 'code',
        source: 'Written for this page, from file-mono/workspaces/chunked/README.md',
        result:
          'the frame is a key in the bucket; the CSV arrives as bytes, refused at the creation above 5 MiB; the video is a temp file that stays only because it was moved',
        code: `// src/frames/frame-photo.controller.ts: the uploader has a target, so the file is a key in it
@ChunkedUpload({ path: '/frame-photos', chunkSizeBytes: 8_388_608, keyOf: (u) => \`frames/\${u.id}.png\` })
async uploaded(file: ChunkedFile) {
  return this.photos.add(file.key!, file.mediaType);
}

// src/imports/bike-import.controller.ts: a small file, read in memory
@ChunkedUpload({ path: '/bike-imports', chunkSizeBytes: 1_048_576, maxSizeBytes: 5_242_880, as: 'buffer' })
async imported(file: ChunkedFile) {
  return this.importer.run(new TextDecoder().decode(file.bytes));
}

// src/repairs/repair-video.controller.ts: ffmpeg wants a path; move it, or it is gone after the call
@ChunkedUpload({ path: '/repair-videos', chunkSizeBytes: 16_777_216, as: 'path' })
async recorded(file: ChunkedFile) {
  const kept = \`/var/velo/videos/\${file.uploadId}.mp4\`;
  await file.moveTo!(kept);
  return this.transcoder.enqueue(kept);
}`,
      },
    ],
    nest: 'With multer: a buffer in memory or a file on disk per request, and the cleanup of the disk by hand.',
  },
  {
    id: 'what-happens',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Cuts, repeats, strangers and limits',
    summary:
      'A chunk at a wrong offset is 409 (`UploadOffsetMismatchError`) and changes nothing; the client asks with `HEAD` and goes on from what it says, on any pod. Of two calls at one offset one wins: on SQL the chunk is appended in one transaction with the conditional move of the offset; on a document store, which has no transaction, the chunk is written first and the offset moved with the upload’s CAS (the document store below). The same last chunk again (its answer was lost on the way) is answered again and never written or handed over twice: after the completion it gets the completion’s answer as it was, its status (200 or 204), `Upload-Offset` and the handler’s body (a `FileLookup` with a file hook), for `doneKeepMs` (1 hour); the body is kept as JSON with the finished upload, at most `CHUNKED_ANSWER_MAX_BYTES` (64 KiB), and a larger body, one with no JSON form or a route with `shouldKeepAnswer: false` (for an answer holding a credential that must live in one place only) keeps none, so the repeat answers 204 with `Upload-Offset`; headers the handler set itself are never kept. To tell a repeat from a new chunk the store keeps where the last chunk started and its SHA-256, also after the completion while the finished record is kept (`doneKeepMs`, 1 hour) (file-e45). Two calls with the last chunk at once: one pod claims the completion for `completionLeaseMs` (10 minutes) and the other gets 423 (`ChunkedUploadBusyError`). Content that breaks the rules removes the file and the upload, 422, and so does content that contradicts the declared type (`FileTypeMismatchError`, since 0.2.5). A repeat of the last chunk, before or after the completion, finds the upload as every call does, by its route, owner and expiry: another caller gets 404. A handler that fails removes the file and gives the upload back, so the client’s retry of the last chunk completes it again. The caller who created an upload is its owner (`owner`, the `sub` claim of the caller by default); any other caller gets 404, never 403, so an id is never confirmed to a stranger; without a caller the random address (24 random bytes, never in logs or error params) is the only key, and the limit per caller counts by the address of the connection (`peer` of the core’s `CallRequest`), never by `ip` (file-e73): a framework with a trust-proxy setting takes `ip` from the client’s own `X-Forwarded-For`, so a new header per request would have been a new caller with a fresh limit. Without a peer every anonymous caller shares one key. A target bucket whose `put` fails answers its error on the last `PATCH`, 503 for a bucket that is unavailable (never connected: `BucketUnavailableError`); in `@leyyo/file-chunked` 0.1.0 such a `PATCH` never answered, over real HTTP and through `inject` alike, because the stream into the bucket waited for a `drain` that never came. The wait now ends on `drain`, on the put failing, or after `completionLeaseMs`, past which another call may take the completion over anyway (file-d74). An expired, terminated or unknown upload, or its address on another route, is 404 too (`ChunkedUploadNotFoundError`). The limits: a chunk over `chunkSizeBytes` is 413 (`ChunkTooLargeError`), an upload over `maxSizeBytes` (1 GiB by default) 413 at the creation, more than `maxActivePerCaller` (10) uploads of one caller 429 (`ChunkedUploadLimitError`), `Upload-Metadata` at most 64 keys and 8 KiB. An upload lives `expiresInMs` (24 hours) after its last chunk; expired uploads and their chunks are swept at the start and every `sweepIntervalMs` (1 minute). The other errors: `UploadOffsetInvalidError`, `ChunkPastLengthError`, `ChunkMediaTypeError`, `TusVersionUnsupportedError`, `UploadLengthInvalidError`, `UploadMetadataInvalidError`, each with its text, translated like every error.',
    examples: [
      {
        id: 'chunked-what-happens',
        title: 'The tablet that sent the last chunk twice',
        source:
          'file-mono/docs/use-cases.md (file-e45); the shared suite of @leyyo/file-chunked (file-t7, file-t8)',
        intro:
          'The tablet sent the last chunk, the answer was lost in the dead spot by the lift, and tus-js-client sent it again. Before that, a bug in the app had sent a chunk ahead of its place. Neither stored anything twice: the repeat gets the completion’s answer again (200, the full offset and the file), so the tablet stops sending. The photo route and its setup are the ones above (hidden, with SQLite in memory and a memory bucket), and `tablet` stands for what tus-js-client sends.',
        kind: 'run',
        logs: false,
        code: `// what the tablet sent to the photo route above: 70 bytes in chunks of 32
import { Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { ChunkedUpload, ChunkedUploader, ChunkedUploadHost, type ChunkedFile } from '@leyyo/file-chunked';
import { sqlChunkStore } from '@leyyo/file-chunked-sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';
// hide-start
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
@Controller({ path: '/bikes' })
@Public()
class FramePhotoController {
  @ChunkedUpload({ path: '/frame-photos', chunkSizeBytes: 32, keyOf: () => 'frames/vx-1042.png' })
  @Output('unknown')
  async uploaded(file: ChunkedFile) {
    return { key: file.key, sizeBytes: file.sizeBytes };
  }
}
const app = await testKit.app({
  classes: [FramePhotoController, HttpServerHost, ChunkedUploadHost],
  setup: async () => {
    const db = SqlSqlite.create().configure({ file: ':memory:' }).attach();
    const frames = BucketMemory.create('frames').configure({}).attach();
    ChunkedUploader.create().store(sqlChunkStore('main', { shouldCreateTables: true })).target('frames').attach();
    await db.connect();
    await frames.connect();
  },
});
const tablet = async (method: string, path: string, headers: Record<string, string> = {}, chunk?: Uint8Array) => {
  const reply = await app.inject({ method, path, headers: { 'Tus-Resumable': '1.0.0', ...(chunk === undefined ? {} : { 'Content-Type': 'application/offset+octet-stream' }), ...headers }, ...(chunk === undefined ? {} : { body: chunk }) } as never);
  return { status: reply.status, offset: reply.headers['Upload-Offset'], location: reply.headers['Location'], body: reply.body as { name?: string } };
};
const upload = String((await tablet('POST', '/bikes/frame-photos', { 'Upload-Length': String(PHOTO.length) })).location);
// hide-end
// a bug in the app: a chunk ahead of its place
const ahead = await tablet('PATCH', upload, { 'Upload-Offset': '32' }, PHOTO.subarray(32, 64));
out('ahead', { status: ahead.status, error: ahead.body.name });

await tablet('PATCH', upload, { 'Upload-Offset': '0' }, PHOTO.subarray(0, 32));
await tablet('PATCH', upload, { 'Upload-Offset': '32' }, PHOTO.subarray(32, 64));
const last = await tablet('PATCH', upload, { 'Upload-Offset': '64' }, PHOTO.subarray(64));
out('last.body', last.body);

// the answer was lost by the lift: the same chunk again is answered again, not stored twice
const again = await tablet('PATCH', upload, { 'Upload-Offset': '64' }, PHOTO.subarray(64));
out('again', again);
await app.stop(); // hide`,
      },
    ],
    nest: 'tus-node-server keeps the offsets; the owner of an upload, the limits per caller and the answer of a repeated last chunk are code of your own.',
  },
  {
    id: 'browser',
    level: 'build',
    label: 'From the browser: tus-js-client or Uppy',
    summary:
      'The front end takes tus-js-client or Uppy (its Tus plugin) as they are: `endpoint` is the path of the route, `chunkSize` at most its `chunkSizeBytes`, and `metadata` carries `filename` and `filetype` for the declared rules. Without `chunkSize` tus-js-client sends the whole file in one `PATCH`, which the route refuses (413). tus-js-client takes any 2xx as success and gives the last answer as `lastResponse`, so the handler’s answer reaches the page. A front end on another origin needs the CORS of the server to expose `Location`, `Upload-Offset`, `Upload-Length`, `Upload-Expires` and `Tus-Resumable`, and to allow the request headers `Tus-Resumable`, `Upload-Length`, `Upload-Offset` and `Upload-Metadata`; without them the browser hides the address of the upload and every resume fails.',
    examples: [
      {
        id: 'chunked-browser',
        title: 'The upload button of the workshop app',
        intro: 'The page of the workshop app, and the CORS of the photo service it calls.',
        kind: 'code',
        source: 'file-mono/workspaces/chunked/README.md',
        result:
          'a cut resumes on its own; the page shows the stored photo from the answer of the last chunk',
        code: `// workshop-app/src/frame-upload.js
import * as tus from 'tus-js-client';

new tus.Upload(file, {
  endpoint: 'https://photos.velo.example/bikes/frame-photos',
  chunkSize: 8 * 1024 * 1024, // at most chunkSizeBytes of the route, or every PATCH is 413
  retryDelays: [0, 1000, 3000, 5000], // tus-js-client resumes after a cut by itself
  metadata: { filename: file.name, filetype: file.type, bikeId: 'vx-1042' },
  onSuccess: ({ lastResponse }) => showPhoto(JSON.parse(lastResponse.getBody())),
}).start();

// the CORS of the photo service: what the browser may send and read
const cors = {
  allowedHeaders: ['Tus-Resumable', 'Upload-Length', 'Upload-Offset', 'Upload-Metadata', 'Content-Type'],
  exposedHeaders: ['Location', 'Upload-Offset', 'Upload-Length', 'Upload-Expires', 'Tus-Resumable'],
};`,
      },
    ],
    nest: 'The same clients against a tus server mounted by hand, with CORS of its own.',
  },
  {
    id: 'tus',
    level: 'scale',
    label: 'Where Leyyo departs from tus, and the size of a chunk',
    summary:
      'Leyyo speaks tus 1.0 core with the extensions `creation`, `expiration` and `termination`, and departs from it where the rest of the platform decides: no `OPTIONS` of its own, since the HTTP server answers `OPTIONS` (CORS, `Allow`), so the creation’s answer carries `Tus-Version`, `Tus-Extension` and `Tus-Max-Size` instead; no `Upload-Defer-Length` (400), because the declared rules check the size before a byte is sent; no `creation-with-upload`, `checksum`, `concatenation` or `X-HTTP-Method-Override`; the last `PATCH` answers what the handler returns (200 with a body), not always 204; a repeated last chunk is answered as accepted instead of 409; a chunk larger than `chunkSizeBytes` is refused (413) instead of stored in part. `chunkSizeBytes` is not the part size of the storage: without native parts (the next section) the chunks are kept in the database and streamed in order into the bucket’s `put` at the end, whose driver uploads in parts of its own (S3 and every S3-compatible storage: parts of at least 5 MiB but the last, through `Upload` of the AWS SDK); with native parts they go to the bucket’s multipart upload in parts of a size of their own, which does not depend on `chunkSizeBytes` either. A chunk is the body of a `PATCH`, so it must fit the body limit of the HTTP server (`bodyLimitBytes`, 1 MiB by default) and the row limit of the store; the start checks both, so a wrong size stops the start (`leyyo.file.chunked.chunk-over-body-limit`, `chunk-over-store`) instead of failing every `PATCH` with 413 in production (file-d47). Since `@leyyo/file-chunked` 0.2.0 the chunks of a large file go to the bucket’s multipart upload while they arrive (native parts, the next section), so the copy in the database is gone for those uploads.',
    examples: [
      {
        id: 'chunked-body-limit',
        title: '8 MiB chunks on a server that reads 1 MiB',
        source: 'file-mono/docs/use-cases.md (file-d47)',
        intro:
          'The video route was set to 8 MiB chunks, and nobody raised the body limit of the server. Before, every `PATCH` would have failed with 413 in production; now the service does not start, and the error says which number to change.',
        kind: 'run',
        logs: false,
        code: `// src/repairs/repair-video.controller.ts
import { type DeveloperError, Output } from '@leyyo/core';
import { Controller } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { ChunkedUpload, ChunkedUploader, type ChunkedFile } from '@leyyo/file-chunked';
import { sqlChunkStore } from '@leyyo/file-chunked-sql';
// hide-start
import { config, envSource } from '@leyyo/core';
import { httpServer } from '@leyyo/server';
import { chunkedUploaders } from '@leyyo/file-chunked';
// hide-end

@Controller({ path: '/repairs' })
class RepairVideoController {
  @ChunkedUpload({ path: '/videos', chunkSizeBytes: 8_388_608, as: 'path' }) // 8 MiB per PATCH
  @Output('unknown')
  async recorded(file: ChunkedFile) {
    return { sizeBytes: file.sizeBytes };
  }
}

// src/main.ts
const db = SqlSqlite.create().configure({ file: ':memory:' }).attach();
ChunkedUploader.create().store(sqlChunkStore('main', { shouldCreateTables: true })).attach();
NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1' }).attach(); // bodyLimitBytes: 1 MiB by default
// hide-start
config.load({ sources: [envSource({ env: {} })] });
await db.connect();
httpServer.mount({ controllers: [RepairVideoController] });
// hide-end

try {
  await chunkedUploaders.start(); // what the start of the application does
} catch (e) {
  const error = e as DeveloperError;
  out('error', { code: error.code, fix: error.params['fix'] });
}`,
      },
    ],
    nest: 'tus-node-server has its own `maxSize`; the body limit of the server in front of it is found out in production.',
  },
  {
    id: 'native-parts',
    level: 'scale',
    label: 'Native parts: the chunks go to the bucket as they arrive',
    summary:
      "Since `@leyyo/file-chunked` 0.2.0, an upload whose route has `as: 'bucket'`, whose target has multipart uploads (`hasMultipart` of `@leyyo/bucket` 2.0.37 or later: S3 and its vendors, Azure, GCS, the file system and SFTP drivers, the memory bucket) and whose file is larger than one part writes its chunks to the bucket’s multipart upload while they arrive. The creation (`POST`) starts the multipart upload under the key of `keyOf` with the declared `filetype` (a multipart upload takes its type before any byte, so the completion checks the content against it and refuses a contradiction with 422 `FileTypeMismatchError`, since 0.2.5), and keeps its key, upload id and part size with the upload (`multipart` of the record). The chunks gather in the store until a part is full; every full part goes to `putPart`, is kept in the store (`keepPart`) and the chunks it covers are dropped, so the store holds about one part of an upload instead of the whole file. The completion writes the rest as the last part, marks the upload assembled and calls `completeMultipart`; the head the probe reads comes back from the finished object with one ranged `get`. The part size is one size for every part but the last (R2 needs it): `max(minPartBytes, 5 MiB, ceil(length / maxParts))`, rounded up to whole MiB, with the `partLimits` of the bucket. A 3 GiB file on S3 (5 MiB to 5 GiB a part, 10000 parts) has parts of 5 MiB: 3072 / 10000 is far below 5 MiB, so 615 parts, the last 2 MiB. On Azure and GCS, which take parts of 1 byte, the 5 MiB floor keeps the same 615 parts instead of millions. A 100 GiB file on S3 needs ceil(102400 MiB / 10000) = 10.24 MiB, so 11 MiB parts, 9310 of them; a 1 TiB file 105 MiB parts, 9987 of them. A file of one part or less, a part size over `maxPartBytes`, a target without multipart uploads, and the forms `buffer` and `path` keep the old path: the chunks are put together at the end, with no setting to change. What happens when: a part that fails to write is logged and the chunk is accepted, and the next chunk or the completion writes the part again (a part number written again replaces its part); a handler that fails keeps the object (the completion consumed its parts), and the repeat of the last chunk finds the multipart upload gone and takes the object when its size is the upload’s; a termination, the expiry, the sweep and content that breaks the rules abort the multipart upload and delete the object once it was assembled (a failure there is logged, and the storage’s own rule removes the parts of an upload left open: `AbortIncompleteMultipartUpload` on S3, a lifecycle rule on `.leyyo-parts/` on GCS); a multipart upload lost before the completion, or chunks of a part that are gone, end the upload with 404 (`ChunkedUploadNotFoundError`) instead of a broken file. For store authors 0.2.0 is breaking: `ChunkStore` has four new calls, `keepPart(id, part)` (keep a `ChunkPart`, `partNumber`, `etag`, `sizeBytes`, `endBytes`, then drop the chunks that end at or before `endBytes`; a part of the same number is replaced), `parts(id)` (the kept parts, by number), `markAssembled(id)` (`isAssembled: true` on the record’s `multipart`) and `chunks(id, fromBytes)` (the chunks from an offset, the first one cut at it), and `finish` and `remove` drop the kept parts too; the record has the optional `multipart` (`ChunkedUploadMultipart`: `key`, `uploadId`, `partBytes`, `isAssembled?`). The shared `chunkStoreSuite` of `@leyyo/file-testing` checks them. Applications that use the stores of the packages only update them: the SQL store adds the column `multipart` and the table `chunked_upload_bucket_parts`, the document store the field `multipart` and the collection `chunked_upload_bucket_parts` (the two sections below). Why: a 3 GB recording kept whole in the database until its last chunk, then written to the storage again, moves its bytes twice and keeps gigabytes per open upload in the database (file-u148).",
    examples: [
      {
        id: 'chunked-native-parts',
        title: 'A 12 MiB repair video, part by part',
        source:
          'file-mono/workspaces/chunked/README.md (native parts); the shared suite of @leyyo/file-testing (file-t139)',
        intro:
          'The workshop records a repair and the tablet sends it in 1 MiB chunks. The bucket takes multipart uploads, so every 5 MiB the service hands a part to the bucket and drops its chunks; the database never holds more than a part. SQLite in memory and a memory bucket (S3’s limits) stand for PostgreSQL and S3, a 12 MiB file of random bytes behind an MP4 header for the video (since 0.2.5 the bytes must be what `filetype` declares); `tablet` stands for what tus-js-client sends, and a wrapper of `putPart` that notes each call is hidden.',
        kind: 'run',
        logs: false,
        code: `// src/repairs/repair-video.controller.ts
import { Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { ChunkedUpload, ChunkedUploader, chunkedUploaders, type ChunkedFile } from '@leyyo/file-chunked';
import { sqlChunkStore } from '@leyyo/file-chunked-sql';
import { SqlSqlite } from '@leyyo/sql-sqlite';
import { BucketMemory } from '@leyyo/bucket/testing';
import { buckets } from '@leyyo/bucket';
import { sqls } from '@leyyo/sql';
import { randomBytes } from 'node:crypto'; // hide
import { testKit } from '@leyyo/test'; // hide
import { HttpServerHost } from '@leyyo/server'; // hide
import { ChunkedUploadHost } from '@leyyo/file-chunked'; // hide
// hide-start
const MIB = 1_048_576;
const MP4_HEAD = Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'); // an ftyp box: the bytes say video/mp4
const VIDEO = Buffer.concat([MP4_HEAD, randomBytes(12 * MIB + 100 - MP4_HEAD.length)]);
const meta = (fields: Record<string, string>) => Object.entries(fields).map(([k, v]) => \`\${k} \${Buffer.from(v).toString('base64')}\`).join(',');
// hide-end

@Controller({ path: '/repairs' })
@Public() // open on purpose for this page
class RepairVideoController {
  @ChunkedUpload({ path: '/videos', chunkSizeBytes: 1_048_576, maxSizeBytes: 1_073_741_824, keyOf: (u) => \`repairs/\${u.metadata['repairId']}.mp4\` })
  @Output('unknown')
  async recorded(file: ChunkedFile) {
    return { key: file.key, sizeBytes: file.sizeBytes };
  }
}

// src/main.ts
// hide-start
const calls: string[] = [];
const app = await testKit.app({
  classes: [RepairVideoController, HttpServerHost, ChunkedUploadHost],
  setup: async () => {
// hide-end
const db = SqlSqlite.create().configure({ file: ':memory:' }).attach(); // PostgreSQL in a service
const videos = BucketMemory.create('videos').configure({}).attach(); // S3 in a service: hasMultipart, 5 MiB parts at least
ChunkedUploader.create().store(sqlChunkStore('main', { shouldCreateTables: true })).target('videos').attach();
// hide-start
    await db.connect();
    await videos.connect();
    const putPart = videos.putPart.bind(videos);
    videos.putPart = (async (upload: never, n: number, bytes: Uint8Array) => {
      calls.push(\`part \${n}: \${(bytes.length / MIB).toFixed(2)} MiB\`);
      return putPart(upload, n, bytes);
    }) as never;
  },
});
const tablet = async (method: string, path: string, headers: Record<string, string> = {}, chunk?: Uint8Array) => {
  const reply = await app.inject({ method, path, headers: { 'Tus-Resumable': '1.0.0', ...(chunk === undefined ? {} : { 'Content-Type': 'application/offset+octet-stream' }), ...headers }, ...(chunk === undefined ? {} : { body: chunk }) } as never);
  return { status: reply.status, offset: reply.headers['Upload-Offset'], location: reply.headers['Location'], body: reply.body };
};
const send = async (url: string, from: number, to: number) => {
  for (let offset = from; offset < to; offset += MIB) {
    await tablet('PATCH', url, { 'Upload-Offset': String(offset) }, VIDEO.subarray(offset, Math.min(offset + MIB, to)));
  }
};
// hide-end
const chunkRows = async () => Number((await sqls.get().execute('SELECT COUNT(*) AS n FROM chunked_upload_parts')).rows[0]?.['n']);

const created = await tablet('POST', '/repairs/videos', { 'Upload-Length': String(VIDEO.length), 'Upload-Metadata': meta({ filename: 'r-1001.mp4', filetype: 'video/mp4', repairId: 'r-1001' }) });
const url = String(created.location);
const id = url.split('/').at(-1) ?? '';
const record = await chunkedUploaders.get().store.find(id);
out('part size', record?.multipart?.partBytes); // max(5 MiB, 5 MiB, ceil(12 MiB / 10000)), in whole MiB

await send(url, 0, 4 * 1_048_576);
out('after 4 chunks', { calls: [...calls], chunkRows: await chunkRows() });
await send(url, 4 * 1_048_576, 7 * 1_048_576);
out('after 7 chunks', { calls: [...calls], chunkRows: await chunkRows() }); // part 1 went at the 5th chunk; its chunks are gone
await send(url, 7 * 1_048_576, 12 * 1_048_576);
out('after 12 chunks', { calls: [...calls], chunkRows: await chunkRows() });

const last = await tablet('PATCH', url, { 'Upload-Offset': String(12 * 1_048_576) }, VIDEO.subarray(12 * 1_048_576));
out('last.status', last.status);
out('last.body', last.body);
out('calls', calls); // the completion wrote the rest as the last part
const object = await buckets.get('videos').stat('repairs/r-1001.mp4');
out('the object', { size: object.size, contentType: object.contentType });
out('chunk rows after the completion', await chunkRows());
await app.stop(); // hide`,
      },
    ],
    nest: '`@tus/s3-store` writes tus chunks to S3’s multipart upload but keeps its state as objects in the bucket (an `.info` object, an incomplete part read back around the chunks); each storage needs another store package, and checking the file means reading the object again.',
  },
  {
    id: 'sql-store',
    level: 'scale',
    label: 'The chunks on SQL: `@leyyo/file-chunked-sql`',
    summary:
      '`sqlChunkStore(connection, { shouldCreateTables? })` keeps the sessions in `chunked_uploads` and the chunks in `chunked_upload_parts`, one row each, on a connection of `@leyyo/sql` (its name in `sqls`, its token or the object `.attach()` returned): PostgreSQL, CockroachDB, YugabyteDB, SQLite, MySQL and MariaDB (`@leyyo/sql-mysql`), TiDB, SQL Server and Oracle (12c or later); any other database stops the start. `shouldCreateTables` makes the tables and indexes when the store opens; without it a missing table stops the start (`leyyo.file.chunked.sql.missing-table`), for a service whose tables come from migrations. A chunk is `BYTEA` in PostgreSQL, CockroachDB and YugabyteDB, `BLOB` in SQLite and Oracle, `LONGBLOB` in MySQL, MariaDB and TiDB and `VARBINARY(MAX)` in SQL Server. The store takes chunks of at most `maxChunkBytes`, which depends on the database: 16 MiB − 64 KiB on MySQL and MariaDB (a statement fits in `max_allowed_packet`, 64 MiB by default in MySQL 8 and 16 MiB in MariaDB), 6 MiB − 64 KiB on TiDB (a row fits in `txn-entry-size-limit`, 6 MiB by default), and 64 MiB elsewhere, a practical ceiling of one row (PostgreSQL takes 1 GiB per value, SQLite 1 GB, SQL Server 2 GB; CockroachDB advises rows below 64 MiB); a route with a larger `chunkSizeBytes` stops the start. TiDB’s 6 MiB − 64 KiB chunk is checked on ly-tidb of the leyyo catalog, through `@leyyo/newsql-tidb` (`NEWSQL_TIDB_*`), so the store takes TiDB’s own dialect: one chunk of `maxChunkBytes` written in one row and read back whole (file-t137). MariaDB’s 16 MiB − 64 KiB has not run, since the catalog has no MariaDB container yet. 4 to 16 MiB is a good size: few rows, little memory per call; below 16 MiB on MySQL and MariaDB, below 6 MiB on TiDB. Texts are `LONGTEXT` on MySQL, MariaDB and TiDB, `NVARCHAR(MAX)` on SQL Server and `CLOB` on Oracle, and `shouldCreateTables` makes the tables in each one’s way (`CREATE TABLE IF NOT EXISTS`, statements behind `IF NOT EXISTS` on SQL Server, a block that ignores ORA-00955 on Oracle). The chunks are read back one row at a time, in order, never all at once. Native parts (the section above) add the column `multipart` to `chunked_uploads` (JSON text: the key, the upload id, the part size and `isAssembled`) and the table `chunked_upload_bucket_parts` (`upload_id`, `part_number`, `etag`, `size_bytes`, `end_bytes`, keyed by the upload and the number): a row per part written to the bucket, deleted with its upload. With `shouldCreateTables` the store adds the column to a table made before (like `answer`: `ADD COLUMN IF NOT EXISTS` on PostgreSQL, a duplicate column read as done on SQLite and MySQL, `COL_LENGTH` on SQL Server, ORA-01430 ignored on Oracle) and makes the table, on all six dialects; without it a service adds both in a migration before 0.2.0 starts, or the start stops with `leyyo.file.chunked.sql.missing-table`. Never a cache as the store: the chunks must survive a restart of the cache. Another database implements `ChunkStore` and runs the shared suite.',
    examples: [
      {
        id: 'chunked-sql-store',
        title: 'The tables, for the migrations of the photo service',
        intro:
          'The photo service runs its own migrations, so it leaves `shouldCreateTables` off and adds the tables itself. A service made before `@leyyo/file-chunked` 0.2.0 adds the second migration before it updates.',
        kind: 'code',
        source: 'file-mono/workspaces/chunked-sql/README.md',
        result:
          'the store opens on the migrated tables; a missing one stops the start with leyyo.file.chunked.sql.missing-table',
        code: `-- migrations/V012__chunked_uploads.sql
CREATE TABLE chunked_uploads (id TEXT PRIMARY KEY, uploader TEXT NOT NULL, route TEXT NOT NULL,
  owner TEXT, caller_key TEXT NOT NULL, length_bytes BIGINT NOT NULL, offset_bytes BIGINT NOT NULL,
  metadata TEXT NOT NULL, raw_metadata TEXT, state TEXT NOT NULL, created_at_ms BIGINT NOT NULL,
  expires_at_ms BIGINT NOT NULL, claimed_until_ms BIGINT, last_start_bytes BIGINT, last_digest TEXT,
  answer TEXT, multipart TEXT);
CREATE INDEX ix_chunked_uploads_expires ON chunked_uploads (expires_at_ms);
CREATE INDEX ix_chunked_uploads_caller ON chunked_uploads (caller_key, state);
CREATE TABLE chunked_upload_parts (upload_id TEXT NOT NULL, start_bytes BIGINT NOT NULL,
  data BYTEA NOT NULL, PRIMARY KEY (upload_id, start_bytes));
CREATE TABLE chunked_upload_bucket_parts (upload_id TEXT NOT NULL, part_number BIGINT NOT NULL,
  etag TEXT NOT NULL, size_bytes BIGINT NOT NULL, end_bytes BIGINT NOT NULL,
  PRIMARY KEY (upload_id, part_number));

-- migrations/V020__chunked_native_parts.sql: a service whose tables came before 0.2.0
ALTER TABLE chunked_uploads ADD COLUMN IF NOT EXISTS multipart TEXT;
CREATE TABLE IF NOT EXISTS chunked_upload_bucket_parts (upload_id TEXT NOT NULL,
  part_number BIGINT NOT NULL, etag TEXT NOT NULL, size_bytes BIGINT NOT NULL,
  end_bytes BIGINT NOT NULL, PRIMARY KEY (upload_id, part_number));

// src/main.ts
SqlPostgres.create().configure(SQL_POSTGRES_CONFIG).attach();
ChunkedUploader.create().store(sqlChunkStore('main')).target('frames').attach(); // tables from the migration`,
      },
    ],
    nest: 'tus-node-server’s `FileStore` keeps the chunks on one disk (one pod), its `S3Store` in S3 parts; a store in your database is code of your own.',
  },
  {
    id: 'document-store',
    level: 'scale',
    label: 'The chunks on a document database: `@leyyo/file-chunked-document`',
    summary:
      '`documentChunkStore(store, { shouldCreateCollections?, maxChunkBytes? })` keeps an upload as a document of `chunked_uploads` and each chunk as a document of `chunked_upload_parts`, its bytes as base64, on a document store of `@leyyo/document` (its name in `documents`, its token or the object `.attach()` returned): Couchbase, MongoDB, Firestore, Cosmos DB, DynamoDB and the memory store. A missing name is `leyyo.file.chunked.document.not-found`, another kind of object `leyyo.file.chunked.document.wrong-kind`. `shouldCreateCollections` makes the collections and their indexes when the store opens (`ix_chunked_uploads_caller` on `callerKey` and `state`, `ix_chunked_uploads_expires` on `expiresAtMs`, `ix_chunked_upload_parts_upload` on `uploadId` and `startBytes`); without it they must exist, or the store makes them on the first write (MongoDB, the memory store). How a chunk is appended without a transaction: a document store has no conditional update over two documents, so the upload is read (it must be `uploading` at the chunk’s start), the chunk is inserted under a key of its own (the upload id, its start padded to 16 digits and a random nonce, with the nonce of the chunk before it as `prevNonce`), and then the upload is patched with the CAS of the read: the new offset, the expiry, the last start, its digest and the chunk’s nonce (`lastNonce`). Of two calls at one offset one wins the patch; the other removes its chunk document, and the route answers it as any call that finds the offset moved: a repeat of the same bytes at that place is accepted (204), another chunk is 409. A chunk left by a call that died between the insert and the patch is never read: the chunks are read by following the nonces back from `lastNonce`, then one document at a time, in order; a missing link or starts that do not follow each other end the read with `DocumentMissingError`. The completion and the removal of an upload drop every chunk document of it, its strays included. A chunk is one document, so the largest chunk is what fits the store’s largest document as base64 (4 bytes for 3), less 4 KiB for the other fields, in whole KiB: about 14.3 MiB on Couchbase (20 MB), about 12 MiB on MongoDB and the memory store (16 MiB), about 1.5 MiB on Cosmos DB (2 MiB), 765 KiB on Firestore (1 MiB) and 297 KiB on DynamoDB and any other store (400 KB); `maxChunkBytes` sets another (a whole number from 1, `leyyo.file.chunked.document.invalid-chunk-size` otherwise), and a route with a larger `chunkSizeBytes` stops the start. The upload’s metadata, its kept answer and its multipart upload are JSON text, so a metadata name the client chose (`$`, `.`) never becomes a field name of the store. Native parts (the section above) add the field `multipart` to the upload document and the collection `chunked_upload_bucket_parts`, a document per part written to the bucket (keyed by the upload id and the part number padded to 5 digits, `<id>.00001`, with `uploadId`, `partNumber`, `etag`, `sizeBytes`, `endBytes`), with the index `ix_chunked_upload_bucket_parts_upload` on `uploadId` and `partNumber`; `shouldCreateCollections` makes both, and without it they must exist before 0.1.1 starts (MongoDB and the memory store make them on the first write). Upload documents need no change: one without `multipart` is an upload without native parts. `keepPart` writes the part, then removes the chunk documents it covers, and `chunks(id, fromBytes)` follows the chain back only to the chunk the offset falls in. The package is 0.1.1, marked stable.',
    examples: [
      {
        id: 'chunked-document-store',
        title: 'Two tablets with the same chunk, on MongoDB',
        source:
          'file-mono/workspaces/chunked-document/README.md; file-mono/docs/use-cases.md (file-t134, file-t136)',
        intro:
          'Velo’s photo service keeps its data in MongoDB and runs no SQL database. A tablet that lost its answer sent its first chunk again, and the retry reached another pod while the first request was still running there: the same chunk at offset 0, twice at once. One write wins the upload’s CAS; the other removes its chunk document and is answered as the repeat it is, so the tablet goes on and one chunk is kept. The memory document store of `@leyyo/document/testing` stands for MongoDB, and its largest document is MongoDB’s; `tablet` stands for what tus-js-client sends (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/frames/frame-photo.controller.ts
import { Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { ChunkedUpload, ChunkedUploader, type ChunkedFile } from '@leyyo/file-chunked';
import { documentChunkStore } from '@leyyo/file-chunked-document';
import { documents } from '@leyyo/document';
import { DocumentMemory } from '@leyyo/document/testing';
import { testKit } from '@leyyo/test'; // hide
import { HttpServerHost } from '@leyyo/server'; // hide
import { ChunkedUploadHost } from '@leyyo/file-chunked'; // hide
// hide-start
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
// hide-end

@Controller({ path: '/bikes' })
@Public() // open on purpose for this page
class FramePhotoController {
  @ChunkedUpload({ path: '/frame-photos', chunkSizeBytes: 32, as: 'buffer', maxSizeBytes: 1_048_576 })
  @Output('unknown')
  async uploaded(file: ChunkedFile) {
    return { sizeBytes: file.sizeBytes };
  }
}

// src/main.ts: DocumentMongodb.create().configure(DOCUMENT_MONGODB_CONFIG) in the service
// hide-start
const app = await testKit.app({
  classes: [FramePhotoController, HttpServerHost, ChunkedUploadHost],
  setup: async () => {
// hide-end
const db = DocumentMemory.create().configure({}).attach();
ChunkedUploader.create().store(documentChunkStore('main', { shouldCreateCollections: true })).attach();
// hide-start
    await db.connect();
  },
});
const tablet = async (method: string, path: string, headers: Record<string, string> = {}, chunk?: Uint8Array) => {
  const reply = await app.inject({ method, path, headers: { 'Tus-Resumable': '1.0.0', ...(chunk === undefined ? {} : { 'Content-Type': 'application/offset+octet-stream' }), ...headers }, ...(chunk === undefined ? {} : { body: chunk }) } as never);
  return { status: reply.status, offset: reply.headers['Upload-Offset'], location: reply.headers['Location'], body: reply.body as { name?: string } };
};
// hide-end
out('largest chunk', documentChunkStore('main').maxChunkBytes); // MongoDB's 16 MiB as base64, less 4 KiB

const upload = String((await tablet('POST', '/bikes/frame-photos', { 'Upload-Length': String(PHOTO.length) })).location);
// the same chunk at offset 0, on two pods at once: the request and its retry
const [a, b] = await Promise.all([
  tablet('PATCH', upload, { 'Upload-Offset': '0' }, PHOTO.subarray(0, 32)),
  tablet('PATCH', upload, { 'Upload-Offset': '0' }, PHOTO.subarray(0, 32)),
]);
out('the two answers', [a.status, b.status]);
out('where', (await tablet('HEAD', upload)).offset);
out('chunk documents', await documents.get().collection('chunked_upload_parts').count());

await tablet('PATCH', upload, { 'Upload-Offset': '32' }, PHOTO.subarray(32, 64));
const last = await tablet('PATCH', upload, { 'Upload-Offset': '64' }, PHOTO.subarray(64));
out('last.body', last.body);
out('chunk documents after the completion', await documents.get().collection('chunked_upload_parts').count());
await app.stop(); // hide`,
      },
    ],
    nest: 'tus-node-server has no store on a document database; one is code of your own, often a multi-document transaction that not every database or deployment offers.',
  },
  {
    id: 'events',
    level: 'scale',
    label: 'Events of an upload: created, completed, expired',
    summary:
      '`uploader.on(event, listener)` listens to the uploads of an uploader in this process and returns the function that removes the listener. Every pod sends the events of the calls and the sweeps it ran itself; nothing goes over the hub. `created` comes when the creation (`POST`) was stored, with `ChunkedUploadCreated`: `uploader`, `id`, `route`, `owner?`, `lengthBytes`, `metadata`. `completed` comes when the parts were put together, handed over and stored `done`, with `ChunkedUploadCompleted`: the same and `form`, `name?`, `mediaType`, `sizeBytes`, `key?`, `bucket?`, `lookup?`, never the bytes. `expired` comes when a sweep removed uploads, or a call found its upload expired, with `ChunkedUploadsExpired`: `uploader` and `ids` (all a sweep removed, none sent when it removed none; one for a call). Listeners run after the state was stored and are awaited, all at once; one that throws is logged and fails neither the upload, the sweep nor the other listeners. A `completed` listener runs before the last `PATCH` answers, so keep slow work out of it (hand a transcode or a mail to a queue), or the client waits. Three counters, labelled `uploader`, through `metricFactory` of `@leyyo/core` (measured once a metrics package such as `@leyyo/app-infra` is plugged in): `file_chunked_uploads_started_total`, `file_chunked_uploads_completed_total` and `file_chunked_uploads_expired_total` (by the ids removed). They count with or without listeners.',
    examples: [
      {
        id: 'chunked-events',
        title: 'An audit line for every frame photo, and a listener that fails',
        source: 'file-mono workspaces/chunked/README.md "Events of an upload"; use case file-u132',
        intro:
          'The workshop wants an audit line for every photo that arrives, and the start of every upload counted. The listeners are added to the uploader once the service runs; one of them fails, and the upload goes on. The recording metrics of the test kit stand for the metrics package.',
        kind: 'run',
        logs: false,
        code: `import { Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { ChunkedUpload, ChunkedUploader, chunkedUploaders, type ChunkedFile } from '@leyyo/file-chunked';
import { memoryChunkStore } from '@leyyo/file-chunked/testing';
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide
import { HttpServerHost } from '@leyyo/server'; // hide
import { ChunkedUploadHost } from '@leyyo/file-chunked'; // hide
// hide-start
const PHOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const meta = (fields: Record<string, string>) => Object.entries(fields).map(([k, v]) => \`\${k} \${Buffer.from(v).toString('base64')}\`).join(',');
const infra = testTool.infra();
// hide-end

@Controller({ path: '/bikes' })
@Public() // open on purpose for this page
class FramePhotoController {
  @ChunkedUpload({ path: '/frame-photos', chunkSizeBytes: 64, maxSizeBytes: 1_048_576, as: 'buffer' })
  @Output('unknown')
  async uploaded(file: ChunkedFile) {
    return { sizeBytes: file.sizeBytes };
  }
}

// hide-start
const app = await testKit.app({
  classes: [FramePhotoController, HttpServerHost, ChunkedUploadHost],
  setup: () => {
// hide-end
ChunkedUploader.create().store(memoryChunkStore()).attach(); // src/main.ts
// hide-start
  },
});
const tablet = async (method: string, path: string, headers: Record<string, string> = {}, chunk?: Uint8Array) => {
  const reply = await app.inject({ method, path, headers: { 'Tus-Resumable': '1.0.0', ...(chunk === undefined ? {} : { 'Content-Type': 'application/offset+octet-stream' }), ...headers }, ...(chunk === undefined ? {} : { body: chunk }) } as never);
  return { status: reply.status, location: reply.headers['Location'] };
};
// hide-end
// src/audit/upload-audit.ts: once the service runs
const uploader = chunkedUploaders.get('main');
const events: unknown[] = [];
uploader.on('created', (e) => {
  events.push({ event: 'created', route: e.route, lengthBytes: e.lengthBytes, bikeId: e.metadata['bikeId'] });
});
const stop = uploader.on('completed', (e) => {
  events.push({ event: 'completed', mediaType: e.mediaType, sizeBytes: e.sizeBytes, form: e.form });
});
uploader.on('completed', () => {
  throw new Error('audit store down'); // logged; the upload goes on
});

const created = await tablet('POST', '/bikes/frame-photos', { 'Upload-Length': String(PHOTO.length), 'Upload-Metadata': meta({ filename: 'frame.png', filetype: 'image/png', bikeId: 'vx-1042' }) });
const upload = String(created.location);
await tablet('PATCH', upload, { 'Upload-Offset': '0' }, PHOTO.subarray(0, 64));
const last = await tablet('PATCH', upload, { 'Upload-Offset': '64' }, PHOTO.subarray(64));
out('the last chunk', last.status);
out('events', events);
stop(); // the listener removed
const counter = (name: string) => infra.metrics.get(name)?.calls.map((c) => \`\${c.op} \${String(c.value)}\`); // hide
out('file_chunked_uploads_started_total', counter('file_chunked_uploads_started_total'));
out('file_chunked_uploads_completed_total', counter('file_chunked_uploads_completed_total'));
await app.stop(); // hide`,
      },
    ],
    nest: 'tus-node-server has `onUploadCreate` and `onUploadFinish` hooks on the server object, outside the application’s error handling and metrics.',
  },
  {
    id: 'setup',
    level: 'extend',
    label: 'The uploader, its options, and testing',
    summary:
      "`ChunkedUploader.create(name?)` (`main` by default) takes each of these once, then `.attach()`: `.store(store)`, where the sessions and the chunks live, shared by every pod (`sqlChunkStore(...)` of `@leyyo/file-chunked-sql`, `documentChunkStore(...)` of `@leyyo/file-chunked-document`); `.target(bucket)`, the bucket the finished files go to, by name, token or object (optional); `.options({ expiresInMs, doneKeepMs, maxActivePerCaller, sweepIntervalMs, completionLeaseMs, tempDir })`, 24 hours, 1 hour, 10, 1 minute, 10 minutes and `<os.tmpdir()>/leyyo-chunked` by default. `.hook(hook)` (optional, `@leyyo/file` is an optional peer) saves every finished file through a file hook of the company’s file service (the file downloads page): with a target the bytes go to the bucket first and `save` is told where (`location`), without one the temp file or the buffer is streamed into `save`; the upload’s id is the `idempotencyKey`, so a repeat after a failed handler gets the same file. The handler finds the `FileLookup` in `file.lookup`, and a handler that returns nothing answers it; `ruleId` per route passes a rule of the service on. Without a hook nothing changes and there is no `FileLookup`. A route names its uploader (`uploader`) only when there are several. `chunkedUploaders` holds them (`get`, `find`, `list`), and `ChunkedUploadHost` starts them when the application gets ready: a setup never attached, a route naming a missing uploader (`leyyo.file.chunked.uploader-missing`), a chunk over the store’s or the server’s limit, or `as: 'bucket'` without a target stops the start. Per route, `owner(ctx)` replaces the `sub` claim and `probe` gives `fileProber.check` its options (a scanner, ffprobe). In tests, `memoryChunkStore()` of `@leyyo/file-chunked/testing` keeps the uploads of one process (at most 10,000); the shared suite `chunkedUploadSuite(label, { server, uploader })` of `@leyyo/file-testing` runs the protocol over real HTTP against any store and target (on a target with multipart uploads, such as the memory bucket, the native parts too), and `chunkStoreSuite(label, { store })` checks the calls of a store for native parts on the store alone, so a store of another database proves itself with them. The events of an upload’s life (`created`, `completed`, `expired`) are in the section above.",
    examples: [],
    nest: 'Options of tus-node-server, set on the server object by hand.',
  },
];
