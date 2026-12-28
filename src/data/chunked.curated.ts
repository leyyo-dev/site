/**
 * The chunked uploads page (`/chunked-uploads/`): `@leyyo/file-chunked` and
 * `@leyyo/file-chunked-records` of leyyo/file-mono, resumable uploads by the tus protocol 1.0. The
 * route and its setup, the finished file, what the routes answer when something goes wrong, the
 * browser, where Leyyo departs from tus and the sizes of a chunk, native parts (the chunks written
 * to the bucket's multipart upload as they arrive), the stores (memory or records, what to attach,
 * the collections, the store's clock, what the move to the records cost), the events and testing.
 * The route, the requests of a tablet and the check of the chunk size at the start run, through
 * the in-memory server with the records store on the memory record store and a memory bucket
 * (`npm run examples:generate chunked`, `isolate`, outputs in `chunked.generated.json`); the other
 * flows stay code.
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
      "`@ChunkedUpload({ path, chunkSizeBytes, maxSizeBytes, rules: { declared, content }, keyOf, as? })` on a method of a controller adds four routes, by the tus protocol 1.0: `POST <path>` creates an upload (201 with its address in `Location`, `Upload-Expires`, `Tus-Version`, `Tus-Extension`, `Tus-Max-Size`), `HEAD <path>/:uploadId` (and `GET`, which answers alike) tells where it stands (`Upload-Offset`, `Upload-Length`, `Upload-Metadata`, `Cache-Control: no-store`), `PATCH <path>/:uploadId` appends a chunk at `Upload-Offset` (204 with the new offset), and `DELETE <path>/:uploadId` ends it (204, then 404). The method takes no route or `@Input` of its own: it runs once, with the finished file, and what it returns is the answer of the last `PATCH` (200, or 204 when it returns nothing). The type of that answer is the method’s, `@Output(FramePhotoDto)` or its return type recorded by `leyyo extract`, and only the completion is checked against it: the other steps answer with headers and no body and are never checked (`ANSWERS_STEPS_TAG` of `@leyyo/core`, which `@ChunkedUpload` carries since core 2.0.141), so the type needs no `| undefined`. Every route runs the security of the method and its class first, and every answer carries `Tus-Resumable: 1.0.0`; a request without it is 412. The application wires where the chunks live and where the files go once: `ChunkedRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/file-chunked-records` attaches the chunk store `main` and `ChunkedUploader.create().target('frames').attach()` names it by default, and `ChunkedUploadHost` next to the HTTP server starts it. `rules.declared` checks what the client declares at the creation (`filename` and `filetype` of `Upload-Metadata`, the size of `Upload-Length`), so a wrong file is refused before a byte is sent; `rules.content` checks the finished bytes with `fileProber.check` of `@leyyo/file-probe`, since a declaration can lie. Why tus and not a protocol of our own: the front end takes tus-js-client or Uppy, which already resume, retry and show progress. Why the chunks in a database: the next chunk may reach another pod, so nothing of an upload may live in a pod’s memory or temp folder (file-u44).",
    examples: [
      {
        id: 'chunked-route',
        title: 'Repair photos from the workshop’s tablet, on a shaky Wi-Fi',
        source:
          'file-mono/docs/use-cases.md (file-u44, file-e46); the shared suite of @leyyo/file-chunked (file-t5, file-t6)',
        intro:
          'The workshop uploads photos of a bike’s frame after a repair, from a tablet whose Wi-Fi drops in the back room. The upload goes in chunks; after a cut the tablet asks where it stopped and goes on, on whichever pod answers, and the photo service gets the finished file once. Here the memory record store and a memory bucket stand for PostgreSQL and S3, a one-pixel PNG for the photo, 32-byte chunks for 8 MiB ones, and `tablet` for what tus-js-client sends (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/frames/frame-photo.controller.ts
import { Field, Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { IsFileName, MediaTypeIn } from '@leyyo/file-upload';
import { ChunkedUpload, ChunkedUploader, type ChunkedFile } from '@leyyo/file-chunked';
import { ChunkedRecords } from '@leyyo/file-chunked-records';
import { MemoryRecordStore } from '@leyyo/record/testing';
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
  @Field('leyyo.core.PlainText')
  @IsFileName()
  name!: string;

  @Field('leyyo.core.PlainText')
  @MediaTypeIn({ allow: ['image/*'] })
  mediaType!: string;

  @Field('leyyo.core.Integer')
  sizeBytes!: number;
}
// checked on the finished bytes: the declaration may lie
class FrameContent {
  @Field('leyyo.core.PlainText')
  @MediaTypeIn({ allow: ['image/png', 'image/jpeg'] })
  mediaType!: string;

  @Field('leyyo.core.Integer')
  sizeBytes!: number;
}
// the answer of the last PATCH; the other steps answer with headers only
class FramePhotoDto {
  @Field('leyyo.core.PlainText')
  key!: string;

  @Field('leyyo.core.PlainText')
  mediaType!: string;

  @Field('leyyo.core.Integer')
  sizeBytes!: number;
}

@Controller({ path: '/bikes' })
@Public() // open on purpose for this page; the owner of an upload is the caller's sub claim
class FramePhotoController {
  @ChunkedUpload({
    path: '/frame-photos',
    chunkSizeBytes: 32, // 8 MiB in a service; the chunk routes take it as their own body limit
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
const db = MemoryRecordStore.create('main').attach(); // PostgresRecordStore in a service: the record store of the repositories
const frames = BucketMemory.create('frames').configure({}).attach(); // S3 in a service
ChunkedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach(); // the chunk store main
ChunkedUploader.create().target('frames').attach(); // names the chunk store main by default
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
      'A chunk at a wrong offset is 409 (`UploadOffsetMismatchError`) and changes nothing; the client asks with `HEAD` and goes on from what it says, on any pod. Of two calls at one offset one wins, without a transaction: the chunk is written first as a record of its own and the upload’s offset is moved at the revision read, so the loser removes its chunk and goes on after the winner (the stores below).\n\n**A repeat of the last chunk.** The same last chunk again (its answer was lost on the way) is answered again and never written or handed over twice: after the completion it gets the completion’s answer as it was, its status (200 or 204), `Upload-Offset` and the handler’s body (a `FileLookup` with a file hook), for `doneKeepMs` (1 hour); the body is kept as JSON with the finished upload, at most `CHUNKED_ANSWER_MAX_BYTES` (64 KiB), and a larger body, one with no JSON form or a route with `shouldKeepAnswer: false` (for an answer holding a credential that must live in one place only) keeps none, so the repeat answers 204 with `Upload-Offset`; headers the handler set itself are never kept. To tell a repeat from a new chunk the store keeps where the last chunk started and its digest, a CRC-32 since `@leyyo/file-chunked` 0.2.37 (`ChunkDigest`, `createChunkDigest()`; a SHA-256 before, about half of the service’s CPU time while 25 chunks of 8 MiB came in), also after the completion while the finished record is kept (`doneKeepMs`, 1 hour) (file-e45). The digest guards against a mistake of the client, not against an attacker: only the owner of an upload sends its chunks.\n\n**The completion.** Two calls with the last chunk at once: one pod claims the completion for `completionLeaseMs` (10 minutes) and the other gets 423 (`ChunkedUploadBusyError`). Content that breaks the rules removes the file and the upload, 422, and so does content that contradicts the declared type (`FileTypeMismatchError`, since 0.2.5). A repeat of the last chunk, before or after the completion, finds the upload as every call does, by its route, owner and expiry: another caller gets 404. A handler that fails removes the file and gives the upload back, so the client’s retry of the last chunk completes it again.\n\n**The owner of an upload.** The caller who created an upload is its owner (`owner`, the `sub` claim of the caller by default); any other caller gets 404, never 403, so an id is never confirmed to a stranger; without a caller the random address (24 random bytes, never in logs or error params) is the only key, and the limit per caller counts by the address of the connection (`peer` of the core’s `CallRequest`), never by `ip` (file-e73): a framework with a trust-proxy setting takes `ip` from the client’s own `X-Forwarded-For`, so a new header per request would have been a new caller with a fresh limit. Without a peer every anonymous caller shares one key.\n\n**A failing bucket.** A target bucket whose `put` fails answers its error on the last `PATCH`, 503 for a bucket that is unavailable (never connected: `BucketUnavailableError`); in `@leyyo/file-chunked` 0.1.0 such a `PATCH` never answered, over real HTTP and through `inject` alike, because the stream into the bucket waited for a `drain` that never came. The wait now ends on `drain`, on the put failing, or after `completionLeaseMs`, past which another call may take the completion over anyway (file-d74). A put that also ignores the end of its body no longer holds the `PATCH`: the wait for it to settle has the same bound. An expired, terminated or unknown upload, or its address on another route, is 404 too (`ChunkedUploadNotFoundError`).\n\n**Limits and other errors.** The limits: a chunk over `chunkSizeBytes` is 413 (`ChunkTooLargeError`), an upload over `maxSizeBytes` (1 GiB by default) 413 at the creation, more than `maxActivePerCaller` (10) uploads of one caller 429 (`ChunkedUploadLimitError`), `Upload-Metadata` at most 64 keys and 8 KiB. An upload lives `expiresInMs` (24 hours) after its last chunk; expired uploads and their chunks are swept at the start and every `sweepIntervalMs` (1 minute). The other errors: `UploadOffsetInvalidError`, `ChunkPastLengthError`, `ChunkMediaTypeError`, `TusVersionUnsupportedError`, `UploadLengthInvalidError`, `UploadMetadataInvalidError`, each with its text, translated like every error.',
    examples: [
      {
        id: 'chunked-what-happens',
        title: 'The tablet that sent the last chunk twice',
        source:
          'file-mono/docs/use-cases.md (file-e45); the shared suite of @leyyo/file-chunked (file-t7, file-t8)',
        intro:
          'The tablet sent the last chunk, the answer was lost in the dead spot by the lift, and tus-js-client sent it again. Before that, a bug in the app had sent a chunk ahead of its place. Neither stored anything twice: the repeat gets the completion’s answer again (200, the full offset and the file), so the tablet stops sending. The photo route and its setup are the ones above (hidden, with the memory record store and a memory bucket), and `tablet` stands for what tus-js-client sends.',
        kind: 'run',
        logs: false,
        code: `// what the tablet sent to the photo route above: 70 bytes in chunks of 32
import { Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { ChunkedUpload, ChunkedUploader, ChunkedUploadHost, type ChunkedFile } from '@leyyo/file-chunked';
import { ChunkedRecords } from '@leyyo/file-chunked-records';
import { MemoryRecordStore } from '@leyyo/record/testing';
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
    const db = MemoryRecordStore.create('main').attach();
    const frames = BucketMemory.create('frames').configure({}).attach();
    ChunkedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach();
    ChunkedUploader.create().target('frames').attach();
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
      'Leyyo speaks tus 1.0 core with the extensions `creation`, `expiration` and `termination`, and departs from it where the rest of the platform decides: no `Upload-Defer-Length` (400), because the declared rules check the size before a byte is sent; no `creation-with-upload`, `checksum`, `concatenation` or `X-HTTP-Method-Override`; the last `PATCH` answers what the handler returns (200 with a body), not always 204; a repeated last chunk is answered as accepted instead of 409; a chunk larger than `chunkSizeBytes` is refused (413) instead of stored in part. `chunkSizeBytes` is not the part size of the storage: without native parts (the next section) the chunks are kept in the database and streamed in order into the bucket’s `put` at the end, whose driver uploads in parts of its own (S3 and every S3-compatible storage: parts of at least 5 MiB but the last, through `Upload` of the AWS SDK); with native parts they go to the bucket’s multipart upload in parts of a size of their own, which does not depend on `chunkSizeBytes` either. A chunk is the body of a `PATCH`, and since 0.2.25 each chunk route carries `@BodyLimit(chunkSizeBytes)` of `@leyyo/common-http`, which replaces the server’s limits for that route: a chunk size above the server’s `bodyLimitBytes` (1 MiB by default) needs no change of the server, and the other routes keep their small limit. A `@BodyLimit` on the controller class does not reach the chunk routes. `OPTIONS` on the upload’s paths is the tus one: 204 with `Tus-Version`, `Tus-Extension`, `Tus-Max-Size`, `Tus-Resumable` and `Allow`, so a tus client that asks the server what it can do gets its answer; a CORS preflight is still answered by the HTTP server before any route, and behind authentication a plain `OPTIONS` without credentials is 401, as the security of the method runs on it too. A chunk must still fit the largest record of the store’s database (the collections below); the start checks it, so a wrong size stops the start (`leyyo.file.chunked.chunk-over-store`) instead of failing every `PATCH` with 413 in production (file-d47). Since `@leyyo/file-chunked` 0.2.0 the chunks of a large file go to the bucket’s multipart upload while they arrive (native parts, the next section), so the copy in the database is gone for those uploads.',
    examples: [
      {
        id: 'chunked-body-limit',
        title: '8 MiB chunks on a server that reads 1 MiB',
        source: 'file-mono/docs/use-cases.md (file-d47)',
        intro:
          'The video route was set to 8 MiB chunks, and nobody raised the body limit of the server. Before 0.2.25 that stopped the start, and before that every `PATCH` failed with 413 in production. Now there is nothing to raise: the chunk routes carry the chunk size as their own limit, and every other route keeps the server’s 1 MiB.',
        kind: 'run',
        logs: false,
        code: `// src/repairs/repair-video.controller.ts
import { Output } from '@leyyo/core';
import { routesOf } from '@leyyo/common-http';
import { Controller } from '@leyyo/server';
import { NodeHttpProvider } from '@leyyo/server-node';
import { MemoryRecordStore } from '@leyyo/record/testing';
import { ChunkedUpload, ChunkedUploader, type ChunkedFile } from '@leyyo/file-chunked';
import { ChunkedRecords } from '@leyyo/file-chunked-records';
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
const db = MemoryRecordStore.create('main').attach(); // PostgresRecordStore in a service
ChunkedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach(); // the chunk store main
ChunkedUploader.create().attach(); // names the chunk store main by default
NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1' }).attach(); // bodyLimitBytes: 1 MiB by default
// hide-start
config.load({ sources: [envSource({ env: {} })] });
await db.connect();
httpServer.mount({ controllers: [RepairVideoController] });
// hide-end

await chunkedUploaders.start(); // what the start of the application does: it passes
out('started', true);

// each chunk route says its own limit, in the contract
out(
  'limits',
  routesOf(RepairVideoController)
    .filter((r) => r.bodyLimitBytes !== undefined)
    .map((r) => [r.method, r.path, r.bodyLimitBytes]),
);`,
      },
    ],
    nest: 'tus-node-server has its own `maxSize`; the body limit of the server in front of it is another setting, and a mismatch is found out in production.',
  },
  {
    id: 'native-parts',
    level: 'scale',
    label: 'Native parts: the chunks go to the bucket as they arrive',
    summary:
      "Since `@leyyo/file-chunked` 0.2.0, an upload whose route has `as: 'bucket'`, whose target has multipart uploads (`hasMultipart` of `@leyyo/bucket` 2.0.37 or later: S3 and its vendors, Azure, GCS, the file system and SFTP drivers, the memory bucket) and whose file is larger than one part writes its chunks to the bucket’s multipart upload while they arrive.\n\n**From creation to completion.** The creation (`POST`) starts the multipart upload under the key of `keyOf` with the declared `filetype` (a multipart upload takes its type before any byte, so the completion checks the content against it and refuses a contradiction with 422 `FileTypeMismatchError`, since 0.2.5), and keeps its key, upload id and part size with the upload (`multipart` of the record). A chunk that fills a part goes to `putPart` without the store in between (file-chunked 0.2.33): its bytes gather in memory behind those the store holds under a part, and one write of the store (`appendPart`) then moves the offset and keeps the part, so the offset never counts a byte that is neither in the bucket nor in the store. Only what is left under a part goes to the store, whatever the chunk size. The store still takes the chunk first and the parts are cut from it (`keepPart`) when the chunk fills no part, has no `Content-Length`, or a part could not be written before; so does a client that needs more than a second for a part, whose bytes the store writes as they arrive (`appendStream`), so a slow client holds no part of memory. A killed process loses the bytes of the part it was gathering or writing, at most one part, and the client sends them again from the offset `HEAD` answers; a stale pod whose offset moved gets 409, and a part written but not recorded is written again under its number. The completion writes the rest as the last part, marks the upload assembled and calls `completeMultipart`; the head the probe reads comes back from the finished object with one ranged `get`.\n\n**The part size.** The part size is one size for every part but the last (R2 needs it): `max(minPartBytes, 5 MiB, ceil(length / maxParts))`, rounded up to whole MiB, with the `partLimits` of the bucket. A 3 GiB file on S3 (5 MiB to 5 GiB a part, 10000 parts) has parts of 5 MiB: 3072 / 10000 is far below 5 MiB, so 615 parts, the last 2 MiB. On Azure and GCS, which take parts of 1 byte, the 5 MiB floor keeps the same 615 parts instead of millions. A 100 GiB file on S3 needs ceil(102400 MiB / 10000) = 10.24 MiB, so 11 MiB parts, 9310 of them; a 1 TiB file 105 MiB parts, 9987 of them. A file of one part or less, a part size over `maxPartBytes`, a target without multipart uploads, and the forms `buffer` and `path` keep the old path: the chunks are put together at the end, with no setting to change.\n\n**Failures on the way.** What happens when: a part that fails to write is logged and the chunk is accepted, and the next chunk or the completion writes the part again (a part number written again replaces its part); a handler that fails keeps the object (the completion consumed its parts), and the repeat of the last chunk finds the multipart upload gone and takes the object when its size is the upload’s; a termination, the expiry, the sweep and content that breaks the rules abort the multipart upload and delete the object once it was assembled (a failure there is logged, and the storage’s own rule removes the parts of an upload left open: `AbortIncompleteMultipartUpload` on S3, a lifecycle rule on `.leyyo-parts/` on GCS); a multipart upload lost before the completion, or chunks of a part that are gone, end the upload with 404 (`ChunkedUploadNotFoundError`) instead of a broken file.\n\n**A store of your own needs `appendPart`.** `open` of the uploader refuses a store without `settleCompletion`, `renewClaim`, `markAssembled`, `removeInactive` or `appendPart` (`leyyo.file.chunked.store-completion-unsupported`, naming the missing ones). `appendPart(id, write)` keeps, while the upload is `uploading` at the offset `write.startBytes`, `write.part`, moves the offset to its end and remembers the chunk (`lastStartBytes`, `digest`) in one atomic change, then drops the chunks the part covers; `false`, with nothing kept, when another call won. The folder store has both in one `upload.json`; the records store keeps the last part on the upload (`lastPart`) and gives it its record of the parts before the next one takes its place.\n\n**Moving a store to 0.2.0.** For store authors 0.2.0 is breaking: `ChunkStore` has four new calls, `keepPart(id, part)` (keep a `ChunkPart`, `partNumber`, `etag`, `sizeBytes`, `endBytes`, then drop the chunks that end at or before `endBytes`; a part of the same number is replaced), `parts(id)` (the kept parts, by number), `markAssembled(id)` (`isAssembled: true` on the record’s `multipart`) and `chunks(id, fromBytes)` (the chunks from an offset, the first one cut at it), and `finish` and `remove` drop the kept parts too; the record has the optional `multipart` (`ChunkedUploadMultipart`: `key`, `uploadId`, `partBytes`, `isAssembled?`). The shared `chunkStoreSuite` of `@leyyo/file-testing` checks them. Applications that use the store of the packages have nothing to write: the records store keeps the multipart upload with the upload’s record and a record per kept part in `leyyo_file_upload_parts` (the collections below).\n\n**What it saves.** Why: a 3 GB recording kept whole in the database until its last chunk, then written to the storage again, moves its bytes twice and keeps gigabytes per open upload in the database (file-u148).",
    examples: [
      {
        id: 'chunked-native-parts',
        title: 'A 12 MiB repair video, part by part',
        source:
          'file-mono/workspaces/chunked/README.md (native parts); the shared suite of @leyyo/file-testing (file-t139)',
        intro:
          'The workshop records a repair and the tablet sends it in 1 MiB chunks. The bucket takes multipart uploads, so every 5 MiB the service hands a part to the bucket and drops its chunks; the database never holds more than a part. The memory record store and a memory bucket (S3’s limits) stand for PostgreSQL and S3, a 12 MiB file of random bytes behind an MP4 header for the video (since 0.2.5 the bytes must be what `filetype` declares); `tablet` stands for what tus-js-client sends, and a wrapper of `putPart` that notes each call is hidden.',
        kind: 'run',
        logs: false,
        code: `// src/repairs/repair-video.controller.ts
import { Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { ChunkedUpload, ChunkedUploader, chunkedUploaders, type ChunkedFile } from '@leyyo/file-chunked';
import { ChunkedRecords } from '@leyyo/file-chunked-records';
import { MemoryRecordStore } from '@leyyo/record/testing';
import { BucketMemory } from '@leyyo/bucket/testing';
import { buckets } from '@leyyo/bucket';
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
const store = ChunkedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach(); // the chunk store main
// hide-start
const calls: string[] = [];
const app = await testKit.app({
  classes: [RepairVideoController, HttpServerHost, ChunkedUploadHost],
  setup: async () => {
// hide-end
const db = MemoryRecordStore.create('main').attach(); // PostgresRecordStore in a service
const videos = BucketMemory.create('videos').configure({}).attach(); // S3 in a service: hasMultipart, 5 MiB parts at least
ChunkedUploader.create().target('videos').attach(); // names the chunk store main by default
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
// what a count of leyyo_file_upload_chunks gives
const chunkRecords = async () => store.chunkRecords.collection.count([], { isConsistent: true });

const created = await tablet('POST', '/repairs/videos', { 'Upload-Length': String(VIDEO.length), 'Upload-Metadata': meta({ filename: 'r-1001.mp4', filetype: 'video/mp4', repairId: 'r-1001' }) });
const url = String(created.location);
const id = url.split('/').at(-1) ?? '';
const record = await chunkedUploaders.get().store.find(id);
out('part size', record?.multipart?.partBytes); // max(5 MiB, 5 MiB, ceil(12 MiB / 10000)), in whole MiB

await send(url, 0, 4 * 1_048_576);
out('after 4 chunks', { calls: [...calls], chunkRecords: await chunkRecords() });
await send(url, 4 * 1_048_576, 7 * 1_048_576);
out('after 7 chunks', { calls: [...calls], chunkRecords: await chunkRecords() }); // part 1 went at the 5th chunk; its chunks are gone
await send(url, 7 * 1_048_576, 12 * 1_048_576);
out('after 12 chunks', { calls: [...calls], chunkRecords: await chunkRecords() });

const last = await tablet('PATCH', url, { 'Upload-Offset': String(12 * 1_048_576) }, VIDEO.subarray(12 * 1_048_576));
out('last.status', last.status);
out('last.body', last.body);
out('calls', calls); // the completion wrote the rest as the last part
const object = await buckets.get('videos').stat('repairs/r-1001.mp4');
out('the object', { size: object.size, contentType: object.contentType });
out('chunk records after the completion', await chunkRecords());
await app.stop(); // hide`,
      },
    ],
    nest: '`@tus/s3-store` writes tus chunks to S3’s multipart upload but keeps its state as objects in the bucket (an `.info` object, an incomplete part read back around the chunks); each storage needs another store package, and checking the file means reading the object again.',
  },
  {
    id: 'stores',
    level: 'scale',
    principles: ['solid-d'],
    label: 'The stores: memory or records',
    summary:
      "The stores are attached by name in `chunkStores` of `@leyyo/file-chunked` (`attach(name, store)`, `attachMemory(name?)`, `get(name?)`, `find(name?)`, `names`), and an uploader names its store with `.store(name)`, `main` when left out. A memory store (`chunkStores.attachMemory()`; without an attached `main`, `get()` makes one, so an uploader runs in development and tests with no setup) keeps the uploads of one process: a restart loses them and a chunk that reaches another pod is a 404. In `development` and `test` it is a developer warning (`leyyo.file.chunked.memory`); elsewhere the uploader on it refuses to open (`leyyo.file.chunked.memory-refused`) unless a reason is given, `chunkStores.attachMemory(name, { memory: { reason } })` or `FILE_CHUNKED_MEMORY_REASON`. The store of an application is `ChunkedRecords.create().configure({ store: 'main' }).attach()` of `@leyyo/file-chunked-records`: it keeps the uploads, their chunks and the parts kept in the target bucket as system records of `@leyyo/record`, on the record store the repositories already use, so resumable uploads run on every database the record stores run on (PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Couchbase, Cosmos DB, Firestore, DynamoDB) without a driver of their own. It replaced `@leyyo/file-chunked-sql` and `@leyyo/file-chunked-document` on 2026-12-02, which are gone; what that move cost is a section below. Never a cache as the store: the chunks must survive a restart of the cache. Two pods on one upload work as the document store did, with no transaction, so every record store runs it: a chunk is written first as a record of its own, under the upload id, its start and a random nonce, with the nonce of the chunk before it; then the upload moves its offset at the revision read. Of two pods with a chunk at one offset one wins; the other removes its chunk, reads the offset and is answered as any call that finds the offset moved: a repeat of the same bytes at that place is accepted (204), another chunk is 409. The chunks are read by following the nonces back from the upload’s last one, then one record at a time, in order, so a chunk left by a pod that died between the two writes is never read; the completion and the removal of an upload drop every chunk of it, its strays included. The completion is claimed the same way, a write of the upload’s own record at its revision, so of two pods one completes and the other answers 423 until the claim runs out. Why the claim is not a lock of `@leyyo/lock`: the state `completing` and the claim must change together, so an append and a termination see them at once; a lock would be a second record beside the upload, written apart, and a second store to attach.",
    examples: [
      {
        id: 'chunked-records-store',
        title: 'Two tablets with the same chunk, on two pods',
        source:
          'file-mono/workspaces/chunked-records/README.md; file-mono/docs/use-cases.md (file-u138, file-t159)',
        intro:
          'A tablet that lost its answer sent its first chunk again, and the retry reached another pod while the first request was still running there: the same chunk at offset 0, twice at once. One write wins the upload’s revision; the other removes its chunk record and is answered as the repeat it is, so the tablet goes on and one chunk is kept. The memory record store stands for the service’s database; `tablet` stands for what tus-js-client sends (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/frames/frame-photo.controller.ts
import { Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { ChunkedUpload, ChunkedUploader, type ChunkedFile } from '@leyyo/file-chunked';
import { ChunkedRecords } from '@leyyo/file-chunked-records';
import { MemoryRecordStore } from '@leyyo/record/testing';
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

// src/main.ts: MongoRecordStore.create().store('main').attach() in the service
const store = ChunkedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach(); // the chunk store main
// hide-start
const app = await testKit.app({
  classes: [FramePhotoController, HttpServerHost, ChunkedUploadHost],
  setup: async () => {
// hide-end
const db = MemoryRecordStore.create('main').attach();
ChunkedUploader.create().attach(); // names the chunk store main by default
// hide-start
    await db.connect();
  },
});
const tablet = async (method: string, path: string, headers: Record<string, string> = {}, chunk?: Uint8Array) => {
  const reply = await app.inject({ method, path, headers: { 'Tus-Resumable': '1.0.0', ...(chunk === undefined ? {} : { 'Content-Type': 'application/offset+octet-stream' }), ...headers }, ...(chunk === undefined ? {} : { body: chunk }) } as never);
  return { status: reply.status, offset: reply.headers['Upload-Offset'], location: reply.headers['Location'], body: reply.body as { name?: string } };
};
// hide-end
// what a count of leyyo_file_upload_chunks gives
const chunkRecords = async () => store.chunkRecords.collection.count([], { isConsistent: true });

const upload = String((await tablet('POST', '/bikes/frame-photos', { 'Upload-Length': String(PHOTO.length) })).location);
// the same chunk at offset 0, on two pods at once: the request and its retry
const [a, b] = await Promise.all([
  tablet('PATCH', upload, { 'Upload-Offset': '0' }, PHOTO.subarray(0, 32)),
  tablet('PATCH', upload, { 'Upload-Offset': '0' }, PHOTO.subarray(0, 32)),
]);
out('the two answers', [a.status, b.status]);
out('where', (await tablet('HEAD', upload)).offset);
out('chunk records', await chunkRecords());

await tablet('PATCH', upload, { 'Upload-Offset': '32' }, PHOTO.subarray(32, 64));
const last = await tablet('PATCH', upload, { 'Upload-Offset': '64' }, PHOTO.subarray(64));
out('last.body', last.body);
out('chunk records after the completion', await chunkRecords());
await app.stop(); // hide`,
      },
    ],
    nest: 'tus-node-server’s `FileStore` keeps the chunks on one disk (one pod), its `S3Store` in S3 parts; a store in your database is code of your own, often a multi-document transaction that not every database or deployment offers.',
  },
  {
    id: 'store-records',
    level: 'scale',
    principles: ['solid-d', 'fail-fast'],
    label: 'The records store: what to attach',
    summary:
      "`ChunkedRecords.create(name)` starts the setup (`main` when left out), `configure({ store, clockRefreshMs, shouldCreateCollections, maxChunkBytes })` (`ChunkedRecordsOptions`) sets it, once (a second call is `leyyo.file.chunked.records.configured`), and `attach()` adds the store to `chunkStores` of `@leyyo/file-chunked` under the name and gives it back (without `configure` it is `leyyo.file.chunked.records.not-configured`, a name taken is `leyyo.file.chunked.store-name-taken`). `configure` takes the record store by its name, `main` when left out, never a driver: the application attaches the record store as it does for its repositories (`PostgresRecordStore.create().database('main').attach()`, a MongoDB or a Couchbase one alike), and the uploads follow. The service installs `@leyyo/file-chunked-records` next to `@leyyo/file-chunked`, `@leyyo/entity` and `@leyyo/record`, and `main.ts` attaches the store once, which the uploader names with `.store(name)`, `main` by default: `ChunkedRecords.create().configure({ store: 'main' }).attach()`, then `ChunkedUploader.create().target('frames').attach()`. The store’s `name`, in the logs, is `records:{store}`. `open()`, which the uploader calls when the application starts, finds the record store and checks that it has a clock and `expire`, which the finished uploads go by: a record store that is not attached stops the start with `leyyo.record.store.not-found`, one without them (ClickHouse) with `leyyo.record.store.no-capability`. These are the developer errors of `@leyyo/entity`; next to the two of the setup, the store’s own one is `leyyo.file.chunked.records.invalid-chunk-size`, for a `maxChunkBytes` that is not a whole number from 1. `store.uploadRecords`, `store.chunkRecords` and `store.partRecords` are its three collections (`RecordCollection`), for a script that reads them. Why on the record layer rather than SQL and document code of its own, as before: one write order and one clock on every database, the same ones the scheduler, the webhooks, the delayed jobs and the locks use, and one package to keep instead of two with a dialect per SQL database and a CAS loop between them. The package is experimental (2.0.0): no stability promise yet. Its own tests and the shared suites run on the memory record store always, and on PostgreSQL, MySQL, MongoDB and Couchbase when a server is at hand; SQL Server, Oracle, Cosmos DB, Firestore and DynamoDB have not been run yet.",
    examples: [
      {
        id: 'chunked-records-not-found',
        title: 'A store named after the wrong database stops the start',
        source: 'file-mono/workspaces/chunked-records/README.md (file-t158)',
        intro:
          'The photo service attaches its record store as `main`, and a developer configured the store of the uploads for `photos`, the name of the database. The opening stops at once with a key that says what is missing, instead of the first tablet’s upload failing in the workshop.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import type { DeveloperError } from '@leyyo/core';
import { config, envSource } from '@leyyo/core'; // hide
import { ChunkedRecords } from '@leyyo/file-chunked-records';
import { recordStores } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide

if (!config.isLoaded) config.load({ sources: [envSource({ env: {} })] }); // hide
await MemoryRecordStore.create('main').attach().connect(); // hide
try {
  const store = ChunkedRecords.create().configure({ store: 'photos' }).attach();
  await store.open(); // what the uploader does when the application starts
} catch (e) {
  out('error', (e as DeveloperError).code);
}
recordStores.$testReset(); // hide`,
      },
    ],
    nest: 'A store per database the service may run on, each written by hand against `@tus/server`’s `DataStore`.',
  },
  {
    id: 'store-tables',
    level: 'scale',
    principles: ['single-source'],
    label: 'Collections, their schema and the largest chunk',
    summary:
      'Three collections in the namespace `file` of the record layer, named with the prefix `RECORD_TABLE_PREFIX` of `@leyyo/record` (`leyyo_` by default): tables on a SQL database, collections on a document one. `leyyo_file_uploads` keeps an upload under its id: the `ChunkedUploadRecord` with its metadata, its kept answer and its multipart upload as JSON text, so a metadata name the client chose (`$`, `.`) never becomes a field name of the store, plus `lastNonce`, the last chunk of its chain, and `keptUntilMs`, the TTL a `done` upload gets. Its indexes are `caller` (callerKey, state, expiresAtMs) for the limit per caller, `expiry` (state, expiresAtMs) for the sweep and `ttl` (keptUntilMs).\n\n**Chunks and parts.** `leyyo_file_upload_chunks` keeps a chunk under `{upload id}.{start, 16 digits}.{nonce}`: `{ uploadId, startBytes, sizeBytes, nonce, prevNonce, data }`, its bytes as base64, with the index `upload` (uploadId, startBytes). `leyyo_file_upload_parts` keeps a part written to the target bucket (native parts, above) under `{upload id}.{part number, 5 digits}`: `{ uploadId, partNumber, etag, sizeBytes, endBytes }`, with the index `upload` (uploadId, partNumber); a part of the same number is replaced, and the chunks it covers go. The names say what they hold: in the old stores the chunks were `chunked_upload_parts` and the bucket’s parts `chunked_upload_bucket_parts`, and a chunk is not a part of the bucket.\n\n**Making the collections.** The schema: `leyyo run core.schema` makes the three collections and their indexes in the deploy, with a database user allowed to change the schema: the record layer adds the step `records.file.main` for them (the system records of the entity page), and `--dry-run` prints a line per collection. In development and test `open` makes them itself. `store.applySchema()` makes them by hand unless they exist (`ensure()` of the record layer) and `store.planSchema()` lists what it makes, for a script; `ChunkedRecords.create().configure({ store, shouldCreateCollections: true })` runs it whenever the store opens, in any environment, for a small service. `shouldCreateCollections` is `false` by default.\n\n**The start check.** Since `@leyyo/file-chunked-records` 2.0.1 and the record layer’s start check (system records, on the entities page), `open` makes the schema first when it is asked to, then starts the three collections, and in staging and production a collection whose table or indexes are missing stops the start with `leyyo.record.missing-collection` instead of the first upload meeting the database’s own error: checked in the catalog on PostgreSQL, MySQL, SQL Server, Oracle and MongoDB; the memory store, Couchbase, Cosmos DB, DynamoDB and Firestore cannot be asked yet, and fail at the first write as before. Pods that start together may all create them: on PostgreSQL the second `CREATE TABLE IF NOT EXISTS` may fail on the catalog while the first runs, so a failed creation runs again, three times in all, and finds what the other pod made.\n\n**Chunk size per store.** The largest chunk: a chunk is one record as base64 (4 bytes for 3), so `maxChunkBytes` is by default what fits the largest record of the record store’s database, less 4 KiB for the other fields, in whole KiB: 50,328,576 bytes on PostgreSQL, SQL Server and Oracle (64 MiB a record), 12,579,840 on MySQL, MongoDB and the memory store (16 MiB), 14,996,480 on Couchbase (20 MB), 1,569,792 on Cosmos DB (2 MiB), 783,360 on Firestore (1 MiB) and 304,128 on DynamoDB and any other store (400 KiB). The MySQL value assumes a `max_allowed_packet` of 16 MiB or more (64 MiB by default in MySQL 8). `maxChunkBytes` sets another size by hand, and a route with a larger `chunkSizeBytes` stops the start (`leyyo.file.chunked.chunk-over-store`).\n\n**On the record layer only.** The count of a caller’s uploads is the record layer’s `count`, and the links of the chunks are read with its `find` and `select`, without their bytes. Every upload is read a page at a time in the order of the index `upload`, each page after the last link read (`after` of the layer), so a chunk removed meanwhile moves no other out of the pages. Where MySQL sorts the rows instead of reading the index, a page of chunks of a mebibyte does not fit its sort buffer (error 1038); the record layer then reads the page in two steps (`@leyyo/record` 0.1.18, `@leyyo/record-mysql` 0.1.9), at the cost, on a new MySQL table without statistics, of one failed try per page plus a read of the keys of the matching rows.',
    examples: [
      {
        id: 'chunked-records-schema',
        title: 'What the deploy script makes, and the largest chunk',
        source: 'file-mono/workspaces/chunked-records/README.md (file-t158)',
        intro:
          'The DBA asks what the new version will create in the database, and the front end asks how large a chunk may be. The plan is the same on every database; the largest chunk is not. The memory record store here, whose largest record is MongoDB’s and MySQL’s 16 MiB (hidden).',
        kind: 'run',
        logs: false,
        code: `// scripts/chunked-schema.ts: run by the deploy, before the new version starts
import { config, envSource } from '@leyyo/core'; // hide
import { ChunkedRecords } from '@leyyo/file-chunked-records';
import { recordStores } from '@leyyo/record'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide

if (!config.isLoaded) config.load({ sources: [envSource({ env: {} })] }); // hide
await MemoryRecordStore.create('main').attach().connect(); // hide
const store = ChunkedRecords.create().configure({ store: 'main' }).attach();
await store.open();
out('plan', await store.planSchema());

await store.applySchema();
await store.applySchema(); // a second deploy changes nothing

out('largest chunk', store.maxChunkBytes); // 16 MiB as base64, less 4 KiB
recordStores.$testReset(); // hide`,
      },
    ],
    nest: 'Tables designed per project and per database, with a column type for the bytes and a size limit found out in production.',
  },
  {
    id: 'store-clock',
    level: 'scale',
    principles: ['timeouts'],
    label: 'The store’s clock',
    summary:
      'An upload is judged by time in four places, and the pods’ clocks differ: when it expires, when a completion claim ends, how long a finished upload is kept to answer a repeat, and what a sweep removes. So the records store gives one clock, and the uploader takes its time from it: `now()` of the store is `now()` of the record layer, the database’s own time, the same clock the scheduler, the webhooks, the delayed jobs and the locks use, and `uploader.now()` reads it for every one of the four. `ChunkStore.now?()` and `ChunkStore.purge?()` are in the contract since `@leyyo/file-chunked` 0.2.7, both optional; before, each pod used its own clock. A pod whose clock runs ahead no longer answers 404 for an upload that is still alive, nor takes over a completion another pod still holds; one that runs behind no longer keeps answering for an upload the others swept. The store reads that clock at most every `clockRefreshMs` (10 s; `0` reads it every time) and uses the offset between. The two kinds of leftovers go in two ways. A `done` upload, kept only to answer a repeat of its last chunk, has the TTL field `keptUntilMs`: once it passed, the upload reads as missing at once, and `purge()`, which the uploader’s sweep calls, removes the record with the record layer’s `expire` (one `DELETE` where the database has it, else a sweep by revision). An abandoned upload (`uploading` or `completing` past its expiry) is not left to a TTL: its removal owes more than a delete, since its multipart upload in the target bucket must be given up and its `expired` event sent, so the sweep lists it on the index `expiry` and removes it with its chunks and parts. The list (`expired`) comes in pages ordered by the expiry and then the id, a unique order, so no page repeats or skips an upload. A store without `now` (the memory store, a store of your own written before 0.2.7) keeps the process clock, and its pods’ clocks must be kept in sync (NTP).',
    examples: [
      {
        id: 'chunked-clock',
        title: 'A pod whose clock is ten minutes behind',
        source: 'file-mono/docs/use-cases.md (file-e164, file-t163)',
        intro:
          'One node of the photo service came back from maintenance with its clock ten minutes behind. An upload created there used to get an expiry ten minutes short of what the other pods gave. Now the pod asks the database what time it is, so the `Upload-Expires` the tablet reads is the same whichever pod answers. The memory record store stands for PostgreSQL here, with a clock ten minutes ahead of this process (hidden); the uploads of this service live 30 minutes.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { Output } from '@leyyo/core'; // hide
import { Public } from '@leyyo/security'; // hide
import { Controller } from '@leyyo/server'; // hide
import { ChunkedUpload, type ChunkedFile } from '@leyyo/file-chunked'; // hide
import { ChunkedUploader, chunkedUploaders } from '@leyyo/file-chunked';
import { ChunkedRecords } from '@leyyo/file-chunked-records';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { HttpServerHost } from '@leyyo/server'; // hide
import { ChunkedUploadHost } from '@leyyo/file-chunked'; // hide

const MINUTE = 60 * 1000;
// hide-start
@Controller({ path: '/bikes' })
@Public()
class FramePhotoController {
  @ChunkedUpload({ path: '/frame-photos', chunkSizeBytes: 32, as: 'buffer', maxSizeBytes: 1_048_576 })
  @Output('unknown')
  async uploaded(file: ChunkedFile) {
    return { sizeBytes: file.sizeBytes };
  }
}
const app = await testKit.app({
  classes: [FramePhotoController, HttpServerHost, ChunkedUploadHost],
  setup: async () => {
    const db = MemoryRecordStore.create('main').clock(() => Date.now() + 10 * MINUTE).attach();
// hide-end
ChunkedRecords.create().configure({ store: 'main', clockRefreshMs: 0, shouldCreateCollections: true }).attach();
ChunkedUploader.create()
  .options({ expiresInMs: 30 * MINUTE })
  .attach();
// hide-start
    await db.connect();
  },
});
// hide-end

// the database's time, not this pod's
const uploader = chunkedUploaders.get('main');
out('minutesAheadOfThisPod', Math.round(((await uploader.now()) - Date.now()) / MINUTE));

// what the tablet reads at the creation: 30 minutes from the database's time
const created = await app.inject({ method: 'POST', path: '/bikes/frame-photos', headers: { 'Tus-Resumable': '1.0.0', 'Upload-Length': '70' } } as never);
const expires = Date.parse(String(created.headers['Upload-Expires']));
out('expiresInMinutesByThisPod', Math.round((expires - Date.now()) / MINUTE));
await app.stop(); // hide`,
      },
    ],
    nest: 'tus-node-server compares an upload’s expiry with the clock of whichever pod runs its cleanup.',
  },
  {
    id: 'store-moving',
    level: 'scale',
    principles: ['fail-fast'],
    label: 'What the move to the records cost',
    summary:
      'Two things were lost on 2026-12-02, and the page says them plainly. Five databases: chunked uploads no longer run on SQLite, TiDB, CockroachDB, YugabyteDB or MariaDB. The SQL store spoke to them through `@leyyo/sql`; the records store runs where a record store runs, and these five have no entity adapter yet. They come back when leyyo/entity-mono adds one, with nothing to change in the upload code. Until then a service on one of them attaches a record store on another database for its uploads, or writes a store of its own (`ChunkStore`, the last section). The memory store is not a way out: it holds one process. The open uploads: the uploads of the 0.x stores are not carried over. The records store never reads the old tables and collections (`chunked_uploads`, `chunked_upload_parts`, `chunked_upload_bucket_parts`), and nothing drops them. An upload is a short-lived session (24 hours by default), so a service that moves lets the open ones run out. Deploy with `ChunkedRecords`: new uploads go to the `leyyo_file_*` collections, and a client in the middle of an upload gets 404 (`ChunkedUploadNotFoundError`) on its next chunk and starts that file again from its first byte (tus-js-client does it with `removeFingerprintOnSuccess` and a retry of the creation). That is the cost: a tablet halfway through a large video at the deploy sends it again. Multipart uploads of native parts begun by the old store stay open in the target bucket, and the storage’s own rule removes them (`AbortIncompleteMultipartUpload` on S3, a lifecycle rule on `.leyyo-parts/` on GCS). After `expiresInMs` and `doneKeepMs` DevOps drops the old tables or collections by hand. Why no migration: it would copy the bytes of uploads that are abandoned in most cases, into a store whose chain needs a nonce per chunk the old SQL rows never had.',
    examples: [],
    nest: 'Changing the store of tus-node-server ends the open uploads the same way; nothing carries them over.',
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
import { chunkStores } from '@leyyo/file-chunked'; // hide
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
chunkStores.attachMemory('main', { memory: { reason: 'an example' } }); // hide
ChunkedUploader.create().attach(); // src/main.ts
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
      "`ChunkedUploader.create(name?)` (`main` by default) takes each of these once, then `.attach()`: `.store(name)`, the name of the store in `chunkStores` where the sessions and the chunks live, `main` when left out; the store is attached on its own and shared by every pod (`ChunkedRecords` of `@leyyo/file-chunked-records`, the stores above); `.target(bucket)`, the bucket the finished files go to, by name, token or object (optional); `.options({ expiresInMs, doneKeepMs, maxActivePerCaller, sweepIntervalMs, completionLeaseMs, tempDir })`, 24 hours, 1 hour, 10, 1 minute, 10 minutes and `<os.tmpdir()>/leyyo-chunked` by default. `.hook(hook)` (optional, `@leyyo/file` is an optional peer) saves every finished file through a file hook of the company’s file service (the file downloads page): with a target the bytes go to the bucket first and `save` is told where (`location`), without one the temp file or the buffer is streamed into `save`; the upload’s id is the `idempotencyKey`, so a repeat after a failed handler gets the same file. The handler finds the `FileLookup` in `file.lookup`, and a handler that returns nothing answers it; `ruleId` per route passes a rule of the service on. Without a hook nothing changes and there is no `FileLookup`. A route names its uploader (`uploader`) only when there are several. `chunkedUploaders` holds them (`get`, `find`, `list`), and `ChunkedUploadHost` starts them when the application gets ready: a setup never attached, a route naming a missing uploader (`leyyo.file.chunked.uploader-missing`), a chunk over the store’s or the server’s limit, or `as: 'bucket'` without a target stops the start. Per route, `owner(ctx)` replaces the `sub` claim and `probe` gives `fileProber.check` its options (a scanner, ffprobe). The memory store (`chunkStores.attachMemory()`, or the memory `main` made by itself) runs the tests, and `memoryChunkStore()` of `@leyyo/file-chunked/testing` is the store alone, for the suite of the store; the shared suite `chunkedUploadSuite(label, { server, uploader })` of `@leyyo/file-testing` runs the protocol over real HTTP against any store and target (on a target with multipart uploads, such as the memory bucket, the native parts too), and `chunkStoreSuite(label, { store })` checks the calls of a store for native parts on the store alone, so a store of another database proves itself with them. A store of your own implements `ChunkStore` (`open`, `create`, `find`, `countActive`, `append`, `claim`, `release`, `markAssembled`, `finish`, `chunks`, `keepPart`, `parts`, `remove`, `expired`, with `name` and `maxChunkBytes`) and is added with `chunkStores.attach(name, store)`; `now()` and `purge()` are optional, and a store without `now` leaves every pod on its own clock. The records store runs the same two suites, on the memory record store and on real servers. The events of an upload’s life (`created`, `completed`, `expired`) are in the section above.",
    examples: [],
    nest: 'Options of tus-node-server, set on the server object by hand.',
  },
];
