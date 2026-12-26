/**
 * The object storage page (`/bucket/`), in four parts: a bucket and its objects, lists,
 * signed links; a bucket injected into a service, streams and ranges, writes that never replace,
 * multipart uploads,
 * the file system driver and its links, the errors, connections that share a bucket, the vendors,
 * health and hooks; a driver of your own. The examples run on `BucketMemory` of
 * `@leyyo/bucket/testing` (nothing to install) and on `BucketFs` in a temporary folder; every
 * driver behaves the same. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate bucket` (`commands/examples.cjs`); its outputs go into
 * `bucket.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each. The test kit and the stand-in drivers are hidden lines (`// hide`); edge cases and
 * misuse errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const BUCKET_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'build',
    label: 'A bucket and its objects',
    summary:
      "A bucket is set up once in `main.ts` with its driver: `BucketAws.configure(BUCKET_AWS_CONFIG).attach()` reads `BUCKET_AWS_*` at the start; `BucketHost` checks its config and options at the start, opens it on its first call (or at the start with `shouldCreate`, or `eager: true`, `BUCKET_AWS_EAGER`, `BUCKET_EAGER`, which wins; the memory bucket opens at the start unless `eager: false`) and closes it when it stops. Until then no SDK is loaded and readiness answers `UP` with `connection: 'idle'`, so a wrong secret, a missing bucket or a storage that is down shows on that first call; `.native` before it throws `leyyo.bucket.not-open`. The SDK itself is at the driver’s `/sdk` entry (`import { s3 } from '@leyyo/bucket-s3/sdk'`, `@leyyo/bucket-gcs/sdk`, `@leyyo/bucket-azure/sdk`), no longer at its main entry. Code takes it from the pool, `buckets.get()` (`main`) or `buckets.get(name)`, or injects it. An object is a key, a body, a media type and metadata: `put` writes it from text, bytes, a web stream, an async iterable or a Node.js `Readable`, `read` gives the whole body (64 MiB at most by default), `get` a web stream (`ReadableStream<Uint8Array>`, with `nodeStream()` for Node.js code that pipes), `stat` what the storage knows of it, `exists`, `copy`, `delete` and `deleteMany`; deleting a missing object is no error. Keys are paths (`tenants/velo/a.txt`), never with `..` or a leading `/`.",
    examples: [
      {
        id: 'bucket-connect',
        title: 'Rental contracts in a bucket, and archived when the bike is back',
        intro:
          'Legal wants every signed rental contract kept, and the year’s folder kept small: a contract moves to the archive when the bike comes back. The memory bucket of `@leyyo/bucket/testing` stands in for S3 here; the same code runs on GCS, Azure, a folder or SFTP.',
        kind: 'run',
        logs: false,
        code: `import { buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'contracts' }).attach(); } }); // hide

// src/rentals/contract-store.ts
function saveContract(rentalId: string, text: string) {
  // main.ts attached BucketAws.configure(BUCKET_AWS_CONFIG), the main bucket
  return buckets.get().put(\`2026/\${rentalId}.txt\`, text, {
    contentType: 'text/plain; charset=utf-8',
    metadata: { rental_id: rentalId, shop: 'kadikoy' }, // lowercase snake_case names: every storage takes them
  });
}

async function archiveContract(rentalId: string) {
  const contracts = buckets.get();
  await contracts.copy(\`2026/\${rentalId}.txt\`, \`archive/\${rentalId}.txt\`);
  await contracts.delete(\`2026/\${rentalId}.txt\`); // deleting a missing object is no error, so a retry is safe
}

// the rider signs, then brings the bike back
out('written', await saveContract('r-1001', 'Rental r-1001: b-17, 3 hours'));
const info = await buckets.get().stat('2026/r-1001.txt');
out('stat', { size: info.size, metadata: info.metadata });
out('contract', new TextDecoder().decode(await buckets.get().read('2026/r-1001.txt')));

await archiveContract('r-1001');
out('archived', await buckets.get().exists('archive/r-1001.txt'));
out('still in 2026', await buckets.get().exists('2026/r-1001.txt'));
await app.stop(); // hide`,
      },
    ],
    nest: 'No storage module of its own: the AWS SDK, `@google-cloud/storage` or `@azure/storage-blob` as a provider, each with its own API, its own errors and its own paging; moving from S3 to GCS rewrites the service.',
  },
  {
    id: 'list',
    level: 'build',
    label: 'Lists, folders and pages',
    summary:
      '`list({ prefix, delimiter, limit, cursor })` gives a page of objects in key order. With a `delimiter` (`/`) the keys below the next one come back as `prefixes`, the "folders" of a file browser; `cursor` of the answer asks for the next page, and an answer without one is the last. A list never reads the bodies. Keys come back without the `prefix` of the connection, so several connections share one bucket each in its own part.',
    examples: [
      {
        id: 'bucket-list',
        title: 'A file browser for the shop’s photos',
        intro:
          'The back office has a small file browser over the photo bucket: one level at a time, files and folders, and a “more” button when a folder is long. The memory bucket stands in for the storage; the pages are two items long so the cursor shows.',
        kind: 'run',
        logs: false,
        code: `import { buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'photos' }).attach(); } }); // hide
for (const key of ['bikes/b-17/front.jpg', 'bikes/b-17/side.jpg', 'bikes/b-21/front.jpg', 'shops/kadikoy.jpg', 'logo.png']) { // hide
  await buckets.get().put(key, new Uint8Array([0xff, 0xd8]), { contentType: 'image/jpeg' }); // hide
} // hide

// src/back-office/file-browser.service.ts
function folder(prefix: string) {
  // delimiter '/': what lies deeper comes back as one folder name, not as every file in it
  return buckets.get().list({ prefix, delimiter: '/' });
}

const top = await folder('');
out('top', { files: top.items.map((i) => i.key), folders: top.prefixes });

// every bike photo, “more” pressed until an answer comes without a cursor
let cursor: string | undefined;
do {
  const page = await buckets.get().list({ prefix: 'bikes/', limit: 2, cursor });
  out('page', page.items.map((i) => i.key));
  cursor = page.cursor;
} while (cursor !== undefined);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each SDK pages its own way (`ContinuationToken`, `pageToken`, `continuationToken` of an iterator), written for each storage.',
  },
  {
    id: 'links',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'Signed links: the browser talks to the storage',
    summary:
      "A large file should not pass through the service. `signUrl(key, { method, expiresInSeconds })` gives a link that reads (`get`) or writes (`put`) one object directly, for `linkTtlSeconds` (an hour) by default and seven days at most. A link never lets its holder choose what the browser does with the object: a `put` link binds the media type of the upload (`application/octet-stream` when none is given), and a `get` link answers with `Content-Disposition: attachment` unless the code asks for another, so an uploaded HTML or SVG is never rendered on the storage’s domain. A driver without links (GridFS, the file system without `link.baseUrl`) says so in `hasLinks`, and `signUrl` is a developer error there. Since bucket 2.0.21 a `put` link can also bind the size: `signUrl(key, { method: 'put', contentLengthBytes })` is the exact size in bytes, so the holder writes neither more nor less than it declared, the case of a browser that told the service its file’s size before the service signed (`/direct-uploads/`). It is a whole number from 0 and only on a `put` link (`BucketInputError` with `field: 'contentLengthBytes'` otherwise). `canBindSize` says whether the driver binds it. S3 and its vendors sign `Content-Length` into the presigned URL, so another size fails the signature (checked on MinIO, Garage and SeaweedFS in their containers; AWS checks every signed header; Ceph, R2, B2, Wasabi and Spaces are not checked yet). GCS signs `x-goog-content-length-range: <n>,<n>`, which the uploader sends as it is. The file system and SFTP drivers sign the size into the link, and `checkLink(url, 'put', contentLengthBytes)` takes the request’s `Content-Length` and refuses another size or none (a chunked body). Azure cannot: a SAS signs no request header, so `canBindSize` is `false` and `signUrl` refuses the option with the developer error `leyyo.bucket.no-size-binding` rather than hand out a link that does not keep its promise; check the object’s size after the upload there. GridFS has no links, and the memory bucket only writes the length into its link. Why bind the size at all: so a direct upload cannot write more than its holder declared; a link without it lets whoever holds it write a file of any size the storage takes, though the service only agreed to the size the app declared. Why exact and not a maximum: a maximum needs a POST form policy on S3 (`content-length-range`), a link of another shape (a URL with form fields), while every driver with links but Azure binds an exact size on a plain `PUT` URL; a maximum waits until a caller needs it.",
    examples: [
      {
        id: 'bucket-links',
        title: 'An upload link and a download link',
        intro:
          'Avatars used to go through the service, and a busy evening of new sign-ups made every API call slow. Now the app gets a link and talks to the storage itself. The memory bucket signs links nobody serves; S3, GCS and Azure sign them with their own keys. The clock stands at 2026-11-22 10:00 UTC (hidden), so `expires` (Unix seconds) is 10:10 for the upload and 11:00 for the download.',
        kind: 'run',
        logs: false,
        code: `import { buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const realNow = Date.now;
Date.now = () => Date.parse('2026-11-22T10:00:00Z');
// hide-end
const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'avatars' }).attach(); } }); // hide

// src/users/avatar-links.service.ts
function uploadLink(userId: string) {
  // ten minutes, and only a PNG: the link binds the media type the browser must send
  return buckets.get().signUrl(\`users/\${userId}.png\`, { method: 'put', contentType: 'image/png', expiresInSeconds: 600 });
}

function downloadLink(userId: string) {
  return buckets.get().signUrl(\`users/\${userId}.png\`); // an hour; answered as an attachment, never rendered
}

out('upload url', await uploadLink('u-7'));
out('download url', await downloadLink('u-7'));
await app.stop(); // hide
Date.now = realNow; // hide`,
      },
      {
        id: 'bucket-links-size',
        title: 'A 2 MB photo that tried to be 200 MB',
        intro:
          'The rider app says it will upload a 2 MB helmet photo, and the service signs a link for exactly that. A bug in an old app version then tried to send a 200 MB file on the same link. Here the bucket is a folder (`@leyyo/bucket-fs`), so the route of the service checks the link itself; on S3 or GCS the storage refuses the other size before a byte is kept. A temporary folder stands for the volume and the clock stands at 2026-11-22 10:00 UTC (both hidden).',
        kind: 'run',
        logs: false,
        source:
          'bucket-mono/workspaces/base/README.md (signed links); bucket-mono/docs/design.md (size, 2026-11-27)',
        code: `// src/photos/helmet-photo.service.ts
import { mkdtempSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketFs } from '@leyyo/bucket-fs';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const realNow = Date.now;
Date.now = () => Date.parse('2026-11-22T10:00:00Z');
const root = mkdtempSync(join(tmpdir(), 'velo-'));
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
// hide-end
BucketFs.configure({
  name: 'photos',
  root, // BUCKET_FS_ROOT
  shouldCreate: true,
  link: { baseUrl: 'https://files.velo.example/photos', secret: 'a-secret-of-at-least-32-characters!' },
}).attach();
// hide-start
  },
});
// hide-end
const photos = buckets.get(BucketFs);
// false on Azure: there the option is refused
out('photos.canBindSize', photos.canBindSize);

// the app declared 2 MB; the link allows exactly that many bytes
const link = await photos.signUrl('helmets/u-7.jpg', { method: 'put', contentType: 'image/jpeg', contentLengthBytes: 2_097_152 });

// src/photos/photo-upload.route.ts: the route that takes the PUT checks the link with the request's Content-Length
const declared = photos.checkLink(link, 'put', 2_097_152);
out('declared', declared);

// another size: no link, so the route answers 403 and keeps nothing
const tooBig = photos.checkLink(link, 'put', 209_715_200);
out('tooBig', tooBig);
await app.stop(); // hide
Date.now = realNow; // hide`,
      },
    ],
    nest: 'Presigned URLs of each SDK (`getSignedUrl` of S3, `getSignedUrl` of GCS, a SAS of Azure), each with its own options; nothing binds the media type or the disposition unless written by hand.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control'],
    level: 'scale',
    label: 'A bucket injected into a service',
    summary:
      '`@InjectBucket(name)` gives a service the connection of a name, as `BucketBase`; `@InjectBucket(BucketAws, name)` gives it typed by its class, so `native` is the library’s client for what only that storage has, once the connection is open (await `bucket.connect()` first, or read it after a call). The health check of the connection lists the classes that inject it (`usedBy`), so an operator sees who is hit when it is down. A test replaces the driver by `BucketMemory` in its setup and the service does not change.',
    examples: [
      {
        id: 'bucket-inject',
        title: 'The photo of a bike',
        intro:
          'When a mechanic finishes a repair, the workshop app uploads a photo of the bike, and the fleet page shows it. The service writes the photo and answers a link to it, shown in the page (`inline`). `main.ts` attaches S3 in production; the memory bucket stands in here, and the clock stands at 2026-11-22 10:00 UTC (hidden).',
        kind: 'run',
        logs: false,
        code: `import { container, Injectable } from '@leyyo/core';
import { InjectBucket, type BucketBase } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/fleet/bike-photo.service.ts
@Injectable()
class BikePhotoService {
  @InjectBucket('photos')
  accessor photos!: BucketBase; // main.ts: BucketS3.create('photos').configure(BUCKET_S3_CONFIG)

  async save(bikeId: string, image: Uint8Array): Promise<string> {
    await this.photos.put(\`bikes/\${bikeId}.jpg\`, image, { contentType: 'image/jpeg' });
    return this.photos.signUrl(\`bikes/\${bikeId}.jpg\`, { contentDisposition: 'inline' });
  }
}

// hide-start
const realNow = Date.now;
Date.now = () => Date.parse('2026-11-22T10:00:00Z');
// hide-end
// hide-start
const app = await testKit.app({
  classes: [BucketHost, BikePhotoService],
  setup: () => { BucketMemory.create('photos').configure({ name: 'velo-photos' }).attach(); },
});
// hide-end

// the workshop app uploads the photo of b-17
const photoUrl = await container.get(BikePhotoService).save('b-17', new Uint8Array([0xff, 0xd8, 0xff]));
out('photo url', photoUrl);
await app.stop(); // hide
Date.now = realNow; // hide`,
      },
    ],
    nest: 'A provider with a token of your own (`@Inject(S3_CLIENT)`) holding the SDK client; nothing tells which classes use it.',
  },
  {
    id: 'streams',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Streams, ranges and size limits',
    summary:
      "A body of any size is written from a stream (`put(key, stream)`, a multipart upload on S3) and read as one: `get(key)` gives `{ info, body }`, the body a web stream, `ReadableStream<Uint8Array>`, on every driver and runtime, which a fetch handler answers with as it is (`new Response(object.body)`), a `for await` reads chunk by chunk (`Uint8Array`s) and `text`, `buffer` or `json` of `node:stream/consumers` read whole. `nodeStream()` gives the same content as a Node.js `Readable` for code that pipes (`object.nodeStream().pipe(res)`, `pipeline(object.nodeStream(), file)`); it takes over `body`, so read only one of them, and every call gives the same stream. Read the body to the end, or stop it with `body.cancel()` (`destroy()` of the Node.js stream). `put` takes text (UTF-8), bytes (`Uint8Array`, a `Buffer` too), a web stream, an async iterable of bytes or a Node.js `Readable`; a chunk that is neither bytes nor text fails with `BucketInputError` (`field: 'body'`), and a stream that was not written whole is closed. Before `@leyyo/bucket` 2.0.27 the body was a Node.js `Readable`; the table “Moving from a Node.js body” above lists the lines a project changes (a breaking change). The unread timer of `downloadIdleTimeoutMs` starts when `get` returns and runs again after every chunk the reader took; a `range` reads only those bytes, for a video player or a resumed download, while `info.size` stays the size of the whole object; a range that starts past the end is `BucketRangeError` (416). `read` keeps a whole body in memory, so it stops at `maxBytes` (64 MiB by default) with `BucketObjectTooLargeError` (413) instead of filling the heap. `requestTimeoutMs` (5 minutes, 5 seconds for the file system and SFTP) bounds a request and a transfer whose storage stalls, never one that keeps moving; `downloadIdleTimeoutMs` (60 s) ends the body of a `get` whose reader takes no bytes, so a download nobody reads gives its connection back.",
    examples: [
      {
        id: 'bucket-streams',
        title: 'A route map: in as a stream, out as a stream',
        intro:
          'Riders upload the GPX tracks of their tours, some of them hundreds of megabytes. The upload goes into the bucket as a stream, never whole in memory, and the download is a stream too. The memory bucket stands in for the storage.',
        kind: 'run',
        logs: false,
        code: `import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'maps' }).attach(); } }); // hide

// src/tours/track-upload.route.ts
await buckets.get().put('routes/coast.gpx', Readable.from(['<gpx>', '<trk>coast</trk>', '</gpx>']), { contentType: 'application/gpx+xml' }); // the request body goes on as it arrives, a multipart upload on S3

// src/tours/track-download.route.ts
const route = await buckets.get().get('routes/coast.gpx');
out('size', route.info.size);
out('gpx', await text(route.body)); // in the route: object.nodeStream().pipe(res), or new Response(route.body)
await app.stop(); // hide`,
      },
      {
        id: 'bucket-streams-range',
        title: 'A part of the route, and a read that knows its limit',
        intro:
          'The map viewer asks for bytes 5 to 9, as a video player or a resumed download does. And the preview reads a track into memory only when it is small: a larger one is refused with a class, not a heap that fills up. The memory bucket stands in for the storage.',
        kind: 'run',
        logs: false,
        code: `import { text } from 'node:stream/consumers';
import { BucketObjectTooLargeError, buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'maps' }).attach(); } }); // hide
await buckets.get().put('routes/coast.gpx', '<gpx><trk>coast</trk></gpx>', { contentType: 'application/gpx+xml' }); // hide

// src/tours/track-viewer.route.ts
const part = await buckets.get().get('routes/coast.gpx', { range: { start: 5, end: 9 } }); // Range: bytes=5-9, both included
out('part', await text(part.body));
out('whole size', part.info.size); // still the size of the whole object

// src/tours/track-preview.service.ts: a preview only of small tracks
try {
  await buckets.get().read('routes/coast.gpx', { maxBytes: 16 });
} catch (e) {
  if (e instanceof BucketObjectTooLargeError) out('too large', e.message); // read it as a stream instead
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each SDK streams its own way (`Upload` of `@aws-sdk/lib-storage`, `createWriteStream` of GCS, `uploadStream` of Azure); time limits and limits on a read in memory are written by hand.',
  },
  {
    id: 'create-only',
    principles: ['single-source'],
    level: 'scale',
    label: 'Writes that never replace an object',
    summary:
      '`canOverwrite: false` makes `put` and `copy` refuse a key that exists, with `BucketConflictError` (409): two pods that write the same invoice number never overwrite each other’s file. On Azure a create-only `put` whose answer was lost on the network is sent again by the SDK and meets its own blob: a random token of the call in the blob’s metadata (`_leyyo_write`) tells it apart, so the put succeeds and only another writer’s blob is a conflict (`@leyyo/bucket-azure` 2.0.35). A check with `exists` first would not do it: both pods would see nothing there, and both would write. Where the storage keeps a condition on a write (AWS S3, MinIO, SeaweedFS, R2, GCS, Azure, the file system) it is one atomic request; elsewhere the driver checks first. A stream body cannot carry the condition through a multipart upload, so it is refused with a developer error (`leyyo.bucket.stream-create-only`).',
    examples: [
      {
        id: 'bucket-create-only',
        title: 'An invoice written once, even by two pods',
        intro:
          'A retried job made two pods render invoice INV-0042 at the same moment, and the second PDF replaced the one the rider already had. Now the second write fails and the first file stays. The memory bucket stands in for the storage; the two writes stand for the two pods.',
        kind: 'run',
        logs: false,
        code: `import { BucketConflictError, buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'invoices' }).attach(); } }); // hide

// src/billing/invoice-pdf.service.ts
function storeInvoice(number: string, pdf: string) {
  // one atomic request where the storage has a condition: never a check and a write
  return buckets.get().put(\`2026/\${number}.pdf\`, pdf, { contentType: 'application/pdf', canOverwrite: false });
}

await storeInvoice('INV-0042', 'from pod a');
try {
  await storeInvoice('INV-0042', 'from pod b');
} catch (e) {
  if (e instanceof BucketConflictError) out('conflict', e.message); // the other pod was first: nothing to do
}

const invoice = await buckets.get().read('2026/INV-0042.pdf');
out('invoice', new TextDecoder().decode(invoice));
await app.stop(); // hide`,
      },
    ],
    nest: 'An `IfNoneMatch: "*"` on the S3 command, a `ifGenerationMatch: 0` on GCS, a condition of Azure: each written for its storage.',
  },
  {
    id: 'multipart',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'An object written in parts, from any pod',
    summary:
      "A `put` of a stream writes one object in one call, from one process. A multipart upload writes it part by part, and each part may come from another process: the chunks of a resumable upload reach whichever pod the load balancer picks, and the object appears only when the parts are put together. `startMultipart(key, options?)` gives `{ key, uploadId }`, plain text the caller keeps (a row of its store) to go on from any pod; the options are those of `put` but `canOverwrite`, since a completion always writes the key. `putPart(upload, partNumber, bytes)` gives `{ partNumber, etag, sizeBytes }`, kept with it; writing a number again replaces that part. `completeMultipart(upload, parts)` puts the parts together in the order of their numbers, and `abortMultipart(upload)` removes them; aborting an upload that is gone is no error. `hasMultipart` says whether the driver has them (`false` on a driver that does not override it), and on a driver without, every call is the developer error `leyyo.bucket.no-multipart`, so a caller checks `hasMultipart` and falls back to `put` with a stream. `partLimits` gives `{ minPartBytes, maxPartBytes, maxParts }`: the smallest part but the last, the largest part and the most parts, S3's 5 MiB, 5 GiB and 10000 by default (GCS: 1 byte, 5 TiB, 10000). The base checks the inputs before the storage sees them, with `BucketInputError` naming the field: a part number from 1 to `maxParts` (`partNumber`, `out-of-range`), bytes from 1 to `maxPartBytes` (`bytes`), a non-empty upload id (`uploadId`, `empty`), and on completion at least one part, numbers in rising order (`not-in-order`) and every part but the last at least `minPartBytes` (`too-small`), all `field: 'parts'`. A part the storage does not have (never written, or the entity tag of another write) is `BucketInputError` with `field: 'parts'` and `reason: 'unknown-part'`; an upload that is gone (completed or aborted) is `BucketObjectNotFoundError`, which S3's `NoSuchUpload` becomes. Every call is measured as the `multipart` operation of `bucket_operations_total`. The table “Multipart uploads by driver” above says how each driver does it. Why the upload id is plain text: the next part may reach another pod, so nothing of the upload may live in a pod’s memory; the caller keeps the id and the parts in its own store.",
    examples: [
      {
        id: 'bucket-multipart',
        title: 'A repair video in two parts, and a part nobody wrote',
        source:
          'bucket-mono/workspaces/base/README.md (multipart uploads); bucket-mono/docs/design.md "Multipart uploads" (bucket-t299, bucket-t301)',
        intro:
          'The workshop’s repair videos arrive in chunks, each on whichever pod answers, and each chunk goes to the storage as a part as soon as it arrives. The video appears only when the last part is in. A bug in an old app version then sent a part list with an entity tag nobody wrote. The memory bucket stands in for S3 and has S3’s limits, so the first part is 5 MiB (every part but the last must be); the second part is the tail.',
        kind: 'run',
        logs: false,
        code: `import { BucketInputError, buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'videos' }).attach(); } }); // hide

// src/repairs/repair-video.store.ts
const videos = buckets.get();
out('hasMultipart', videos.hasMultipart);
out('partLimits', videos.partLimits);

// the first chunk: start the upload and keep { key, uploadId } in the upload's row
const upload = await videos.startMultipart('repairs/r-1001.mp4', { contentType: 'video/mp4', metadata: { repair_id: 'r-1001' } });
const first = await videos.putPart(upload, 1, new Uint8Array(5_242_880).fill(1)); // 5 MiB: every part but the last
// the last chunk, on another pod: the id and the first part come from the row
const second = await videos.putPart(upload, 2, new TextEncoder().encode('the end'));
out('second', second);
out('there before the completion', await videos.exists('repairs/r-1001.mp4'));
await videos.completeMultipart(upload, [first, second]);

const info = await videos.stat('repairs/r-1001.mp4');
out('stat', { size: info.size, contentType: info.contentType, metadata: info.metadata });
const video = await videos.read('repairs/r-1001.mp4');
out('tail', new TextDecoder().decode(video.subarray(5_242_880)));

// an old app version: a part list with an entity tag nobody wrote
const other = await videos.startMultipart('repairs/r-1002.mp4');
const part = await videos.putPart(other, 1, new TextEncoder().encode('frame'));
try {
  await videos.completeMultipart(other, [{ ...part, etag: '0'.repeat(32) }]);
} catch (e) {
  if (e instanceof BucketInputError) out('refused', { field: e.params['field'], reason: e.params['reason'] });
}
await videos.abortMultipart(other); // the parts go; aborting again is no error
await app.stop(); // hide`,
      },
    ],
    nest: 'The AWS SDK’s `CreateMultipartUpload`, `UploadPart` and `CompleteMultipartUpload` called by hand, or `Upload` of `@aws-sdk/lib-storage`, which splits one stream in one process and cannot go on from another pod; Azure’s `stageBlock` and `commitBlockList` are another API, a folder has none.',
  },
  {
    id: 'fs',
    principles: ['12f-4'],
    level: 'scale',
    label: 'A folder as a bucket, and links through the service',
    summary:
      "`@leyyo/bucket-fs` keeps a bucket in a folder on a disk or a network file system (NFS, SMB, a Kubernetes volume), the classic file server; `@leyyo/bucket-sftp` the same layout on an SFTP server. A write goes to a temporary file and is renamed into place, so a reader never sees half a file and a failed write leaves the old one whole. The objects are stored by the hash of their key, so key names never reach the file system and no folder grows past 4096 entries. There is no server to sign for, so links point at a route of the service and carry an HMAC of `link.secret` (32 characters at least, the same on every pod); the route checks them with `checkLink(url, method)`, which answers the key, what the link allows and the headers of the answer, or `undefined` for a wrong signature, path, method or time: a download link checked as an upload (`checkLink(link, 'put')`) is `undefined` too.",
    examples: [
      {
        id: 'bucket-fs',
        title: 'Contracts on a mounted volume, and the route that serves their links',
        intro:
          'A small franchise runs Velo on one server with an NFS share and no cloud storage. The contracts live in a folder, and since no storage server signs links, the service signs them and its own route checks each one before it streams the file. A temporary folder stands for the volume and the clock stands at 2026-11-22 10:00 UTC (both hidden), so the link is the same on every run.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketFs } from '@leyyo/bucket-fs';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const realNow = Date.now;
Date.now = () => Date.parse('2026-11-22T10:00:00Z');
const root = mkdtempSync(join(tmpdir(), 'velo-'));
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
// hide-end
// src/main.ts
BucketFs.configure({
  name: 'contracts',
  root, // BUCKET_FS_ROOT, the mounted volume
  shouldCreate: true,
  // the same secret on every pod: any pod's route can check any pod's link
  link: { baseUrl: 'https://files.velo.example/contracts', secret: 'a-secret-of-at-least-32-characters!' },
}).attach();
// hide-start
  },
});
// hide-end

// src/rentals/contract-link.service.ts: written once, then a link for the rider
const contracts = buckets.get(BucketFs);
await contracts.put('2026/r-1001.txt', 'Rental r-1001', { contentType: 'text/plain' });
const link = await contracts.signUrl('2026/r-1001.txt');
out('link', link);

// src/rentals/contract-file.route.ts: GET of the link; undefined means 403
out('allowed', contracts.checkLink(link, 'get'));
out('someone changed the key', contracts.checkLink(link.replace('r-1001', 'r-1002'), 'get'));
await app.stop(); // hide
Date.now = realNow; // hide`,
      },
    ],
    nest: '`ServeStaticModule` or `res.sendFile` over a folder, written by hand: no atomic writes, key names on the file system, no signed links.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a storage, by class',
    summary:
      "Every driver maps its library’s errors to the same classes, so a caller catches `BucketObjectNotFoundError` (404), never a `NoSuchKey` of S3, a 404 `ApiError` of GCS or a `BlobNotFound` of Azure. A storage that cannot be reached is `BucketUnavailableError` (503) and marks the connection down; a request that ran out of its time is `BucketTimeoutError` (504), a throttled one `BucketQuotaError` (429), a key or a value the storage refuses `BucketInputError` (400, `field` names it, `reason` says why: a key with `..` is `field: 'key'`, `reason: 'dot-segment'`; a metadata name that is not lowercase snake_case (`RentalId`) or a value that is not printable text is `field: 'metadata'`, `reason: 'wrong-entry'` with the name in `entry`). `stat` of a missing object is `BucketObjectNotFoundError` as well; `exists` answers `false` instead. Refused credentials (`BucketAuthenticationError`) and a missing bucket (`BucketNotFoundError`) are problems of the setup, 500, and stop the start. The params hold the connection, the operation and the key; the library’s error is the cause.",
    examples: [
      {
        id: 'bucket-errors',
        title: 'A contract that is not there',
        intro:
          'Support opened a contract link for a rental that never got one, and the old code answered a 500 with an S3 `NoSuchKey` in the log. The class, the status and the params are the same on every driver, so the route answers 404, and `exists` asks without an error. The memory bucket stands in for the storage.',
        kind: 'run',
        logs: false,
        code: `import { BucketObjectNotFoundError, buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'contracts' }).attach(); } }); // hide

// src/rentals/contract-file.route.ts
const contracts = buckets.get();
try {
  await contracts.read('2026/r-9999.txt');
} catch (e) {
  if (e instanceof BucketObjectNotFoundError) {
    out('message', e.message);
    out('params', e.params);
  }
}

out('exists', await contracts.exists('2026/r-9999.txt'));
await app.stop(); // hide`,
      },
      {
        id: 'bucket-optional',
        title: 'A bucket the service can run without',
        intro:
          'Thumbnails are nice to have: when their bucket is unreachable, rentals must still work. It is made optional where it is defined, in `main.ts`; the rest of the code is the same.',
        kind: 'code',
        code: `// src/main.ts
import { BUCKET_S3_CONFIG, BucketS3 } from '@leyyo/bucket-s3';

BucketS3.named('thumbnails').configure(BUCKET_S3_CONFIG).optional().attach();
// down when it opens (at the start when eager or with shouldCreate, else on its first call):
// logged once, probed in the background; its calls fail at once with BucketUnavailableError
// until it is back; its health check says required: false`,
      },
    ],
    nest: 'Each SDK throws its own errors (`NoSuchKey`, `ApiError` with a code, `RestError` with a status), mapped by hand in each service.',
  },
  {
    id: 'prefix',
    level: 'scale',
    label: 'Connections that share a bucket',
    summary:
      'A storage account often has one bucket for many uses. `prefix` gives a connection its own part of it: `avatars` works under `users/`, `exports` under `reports/`; keys go in and come back without the prefix, a list never shows the other part, and a link of one never opens the other. Each connection reads its own keys (`BUCKET_S3_AVATARS_*`), so the prefix and the bucket are set per environment.',
    examples: [
      {
        id: 'bucket-prefix',
        title: 'Avatars and exports in one bucket',
        intro:
          "Velo’s storage account allows one bucket per environment, and the avatars and the monthly exports must not see each other. Two connections on one bucket name: `main.ts` attaches `BucketS3.named('avatars')` and `BucketS3.named('exports')`, with `BUCKET_S3_AVATARS_PREFIX=users` and `BUCKET_S3_EXPORTS_PREFIX=reports`. The storage holds the avatar as `users/u-7.png`, the export as `reports/2026-11.csv`. The memory bucket stands in for S3.",
        kind: 'run',
        logs: false,
        code: `import { buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
    BucketMemory.named('avatars').configure({ name: 'velo', prefix: 'users' }).attach();
    BucketMemory.named('exports').configure({ name: 'velo', prefix: 'reports' }).attach();
  },
});
// hide-end
// the avatar service and the export job, each with its own connection
const avatars = buckets.get('avatars');
const csvExports = buckets.get('exports');
await avatars.put('u-7.png', new Uint8Array([1]), { contentType: 'image/png' });
await csvExports.put('2026-11.csv', 'shop,rentals\\nkadikoy,412', { contentType: 'text/csv' });

const avatarList = await avatars.list();
out('avatars', avatarList.items.map((i) => i.key));
const exportList = await csvExports.list();
out('exports', exportList.items.map((i) => i.key));
await app.stop(); // hide`,
      },
    ],
    nest: 'A prefix joined to every key by hand, and stripped again from every list.',
  },
  {
    id: 'vendors',
    principles: ['12f-3'],
    level: 'scale',
    label: 'The storages and their keys',
    summary:
      '`@leyyo/bucket-s3` is the generic S3 driver on the AWS SDK; every S3-compatible vendor has a package built on it with its own defaults and keys (`BUCKET_MINIO_*`, `BUCKET_R2_*`, ...), so a service names the storage it runs on and its environment carries only what differs. GCS and Azure have drivers on their own SDKs, GridFS stores objects in MongoDB (no links), SFTP keeps the file system layout on a server. The credentials of the clouds come from `@leyyo/cloud-aws`, `@leyyo/cloud-azure` and `@leyyo/cloud-gcp`: each driver adds the cloud’s credential fields to its config under its own prefix (`BUCKET_AWS_ACCESS_KEY_ID`, a profile, an assumed role, a web identity; Entra ID with a secret, a certificate, a workload or a managed identity; a key JSON or an impersonated service account), and without them the platform’s own identity is used (the SDK’s default chain, `DefaultAzureCredential`, Application Default Credentials). Half a key pair, or two sources of credentials at once, fails at connect instead of picking one silently. A secret key is a `@Secret()` field and never reaches a log or a hook as it is.',
    examples: [
      {
        id: 'bucket-vendors',
        title: 'The setup line, per storage',
        intro:
          'Velo runs on AWS in Europe, keeps public bike photos on R2 for its free egress, exports to GCS for the data team, archives on Azure for a partner, and developers run MinIO on their laptops. One line each in `main.ts`; the services do not change.',
        kind: 'code',
        code: `// src/main.ts
import { BUCKET_AWS_CONFIG, BucketAws } from '@leyyo/bucket-aws';
import { BUCKET_MINIO_CONFIG, BucketMinio } from '@leyyo/bucket-minio';
import { BUCKET_R2_CONFIG, BucketR2 } from '@leyyo/bucket-r2';
import { BUCKET_GCS_CONFIG, BucketGcs } from '@leyyo/bucket-gcs';
import { BUCKET_AZURE_CONFIG, BucketAzure } from '@leyyo/bucket-azure';
import { BUCKET_FS_CONFIG, BucketFs } from '@leyyo/bucket-fs';

BucketAws.configure(BUCKET_AWS_CONFIG).attach(); // BUCKET_AWS_NAME, _REGION; no keys: the pod's IAM role (@leyyo/cloud-aws)
BucketMinio.named('local').configure(BUCKET_MINIO_CONFIG).attach(); // BUCKET_MINIO_LOCAL_ENDPOINT, ...
BucketR2.named('public').configure(BUCKET_R2_CONFIG).attach(); // BUCKET_R2_PUBLIC_ENDPOINT, _ACCESS_KEY_ID, ...
BucketGcs.named('exports').configure(BUCKET_GCS_CONFIG).attach(); // _CREDENTIALS_JSON, or ADC (@leyyo/cloud-gcp)
BucketAzure.named('archive').configure(BUCKET_AZURE_CONFIG).attach(); // _URL without a key: Entra ID, a managed identity (@leyyo/cloud-azure)
BucketFs.named('uploads').configure(BUCKET_FS_CONFIG).attach(); // BUCKET_FS_UPLOADS_ROOT, a mounted volume`,
      },
    ],
    nest: 'One client per storage, its endpoint, region and credentials read by hand.',
  },
  {
    id: 'connection-scope',
    level: 'scale',
    label: 'Connection scope: one client for the process',
    summary:
      "`connectionScope` of the options (`BucketConnectionScope`, a literal whose values `BucketConnectionScopeItems` lists: `process` and `request`) says how long the client lives. `process`, the default, opens it once (at bootstrap when a connection is eager, else on its first call) and shares it with every call until shutdown, so `native` is one object for the process. `request` is for runtimes that forbid reusing a socket across requests (Cloudflare Workers): one client per request, so `native` belongs to the request that reads it and is never kept in a field or across requests. `bucket.connectionScope` tells the scope, once the config is loaded for a connection that reads its config. It is given in code only (`.configure({ connectionScope })`): no driver config reads it, since it follows the runtime, not the deployment. Every driver runs `process` only today (`BucketMemory` included); `request` on one is the developer error `leyyo.bucket.unsupported-scope`, never ignored: at `.attach()` for options in code, or at start when a driver turns the values of its config into options that ask for it. A driver that runs per request adds `request` to its `connectionScopes`. The scope does not change when it opens: a `process` connection is still left for its first call unless it is eager. A connection of the `request` scope never opens at start, also on a driver that opens at start by default: `eager: true` in its options, or `BUCKET_{DRIVER}_EAGER` in its driver’s config, is the developer error `leyyo.bucket.eager-request`, at `.attach()` for options in code or at start for a config, and `BUCKET_EAGER=true` fails the start with it too while such a connection is attached. `shouldCreate: true` with the `request` scope is the developer error `leyyo.bucket.create-request`, at `.attach()` for options in code or at start for a config: creating the bucket opens the connection at start, and a request is no place to create one. Create the bucket in a deploy or migration step and leave `shouldCreate` out, or use `connectionScope: 'process'`.",
    examples: [
      {
        id: 'bucket-connection-scope',
        title: 'The contracts bucket with one client per request, refused',
        intro:
          'The bucket of rental contracts is tried with one client per request, as a Worker would need. No driver runs that way yet, so the attach refuses it.',
        source: 'bucket-mono workspaces/base/README.md "Connection scope"',
        kind: 'run',
        logs: false,
        code: `import { BucketConnectionScopeItems, BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { testTool } from '@leyyo/core/testing'; // hide

out('scopes', BucketConnectionScopeItems);
const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'contracts' }).attach(); } }); // hide
out('connectionScope', buckets.get().connectionScope); // process: one client for the process

// one client per request: no driver runs it today
out('request', testTool.codeOf(() => BucketMemory.create('edge').configure({ connectionScope: 'request' }).attach()));
await app.stop(); // hide`,
      },
    ],
    nest: 'An S3 client made in a provider lives as long as the module; a per-request client is written by hand.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      "`BucketHost` gives every connection a non-critical health check, `bucket-<name>` (the bucket exists; `UP` with `connection: 'idle'` and no call before it opens), and `bucketMetrics` counts its operations: `bucket_operations_total` (`connection`, `op`, `result`: `ok`, `not-found`, `conflict`, `error`) and `bucket_operation_duration_seconds`. A `get` is measured when its body ends, so a download that breaks halfway counts as an error. The labels never hold a key. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`buckets.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field goes out as an HMAC digest.",
    examples: [
      {
        id: 'bucket-operations',
        title: 'What a hook hears',
        intro:
          'Ops wanted to see, per pod, which bucket it opened and with which settings, without a secret ever reaching the log. A hook on the area, added in `main.ts` before the start, hears the connection open, and close at the end. The memory bucket stands in for the storage and opens at the start by default; a bucket of a storage is heard at its first call, or at the start when eager.',
        kind: 'run',
        logs: false,
        code: `import { buckets } from '@leyyo/bucket';
import { BucketHost } from '@leyyo/bucket'; // hide
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
// hide-end
// src/main.ts
buckets.hook({
  opened: (e) => {
    out('opened', { area: e.area, tech: e.tech, name: e.name, driver: e.driver, given: e.given, fields: e.fields });
  },
  closed: (e) => {
    out('closed', e.name);
  },
});
// hide-start
    BucketMemory.configure({ name: 'contracts', prefix: 'velo' }).attach();
  },
});
await app.stop();
// hide-end`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each storage; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A storage the platform has no driver for gets one by extending `BucketBase`, with a setup of `BucketSetup`; an S3-compatible one extends `BucketS3` and sets only its defaults and keys, as the vendor packages do; a file system other than the local one extends `BucketFs` and gives its file operations from `openFiles()` (`BucketFsFiles`), as SFTP does. The driver opens and closes its client (`open`, `shut`), checks and creates its bucket, writes, reads, states, lists, copies and deletes objects (`writeObject`, `readObject`, ...), signs links when it can (`hasLinks`, `signLink`) and maps its library’s errors to the classes of the area. The contract is on web streams: `readObject` returns a `BucketRead` (`{ info, body }`, the body a web stream; a library’s Node.js stream goes in as `Readable.toWeb(stream)`), and `BucketWrite.body` of `writeObject` is a `Uint8Array` or a web stream (`Readable.fromWeb(body)` for a library that needs a Node.js one); the base adds `nodeStream()`, the unread timer and the metrics, and `idleRead` / `idleWrite` guard web streams. The base gives it the rest: the pool, injection, the checks of keys and metadata, time limits, the size limit of `read`, metrics, health and hooks; `bucketPager` pages for a driver that holds every key itself. `bucketSuite` of `@leyyo/bucket-testing` is the shared suite every driver passes. A driver says in `static defaultEager` whether its connections open at the start when neither their `eager` nor the area’s key decides: `false` on `BucketBase`, `true` on `BucketMemory`, which opens nothing real.',
    examples: [
      {
        id: 'bucket-own-driver',
        title: 'The shape of a driver',
        intro:
          'A partner’s storage speaks neither S3 nor any other API the platform knows. A driver writes only what talks to it; the pool, the checks, the limits, the metrics and the health check come from the base. `BucketMemory` of `@leyyo/bucket/testing` is a complete one to read.',
        kind: 'code',
        code: `// src/storage/bucket-acme.ts
import { BucketBase, BucketSetup, BucketObjectNotFoundError, type BucketErrorClass, type BucketOptions, type BucketRange, type BucketRead, type BucketWrite } from '@leyyo/bucket';

export interface BucketAcmeOptions extends BucketOptions {
  readonly endpoint: string;
}

export class BucketAcmeSetup extends BucketSetup<BucketAcme, BucketAcmeOptions> {}

export class BucketAcme extends BucketBase<AcmeClient, BucketAcmeOptions> {
  static create(name?: string): BucketAcmeSetup { /* the setup of the bucket */ }
  get hasLinks(): boolean { return true; }
  protected async open(): Promise<AcmeClient> { /* the client, from this.options() */ }
  protected async shut(client: AcmeClient): Promise<void> { /* close it */ }
  protected async checkBucket(client: AcmeClient): Promise<void> { /* BucketNotFoundError when missing */ }
  protected async createBucket(client: AcmeClient): Promise<void> { /* for shouldCreate */ }
  protected async writeObject(client: AcmeClient, key: string, write: BucketWrite): Promise<string> { /* write.body: a Uint8Array or a web stream; the etag */ }
  protected async readObject(client: AcmeClient, key: string, range?: BucketRange): Promise<BucketRead> { /* { info, body }: a web stream; a Node.js one as Readable.toWeb(stream) */ }
  // statObject, listObjects (or bucketPager.page), copyObject, deleteObjects, signLink
  protected errorClassOf(e: unknown): BucketErrorClass | undefined {
    return isAcmeNotFound(e) ? BucketObjectNotFoundError : undefined;
  }
}

// test/acme.test.ts
bucketSuite(3, () => BucketAcme.create().configure({ name: 'suite', endpoint: process.env.BUCKET_ACME_ENDPOINT! }));`,
      },
    ],
    nest: 'A service of your own around the SDK; nothing it shares with the services of other storages.',
  },
];

/** The setup of a bucket connection, the same for every driver. */
export const BUCKET_SETUP: readonly { method: string; takes: string }[] = [
  {
    method: '.configure(value)',
    takes: 'required, once: the options, or the config (FQN, class or arrow), read at the start',
  },
  {
    method: '.native(options)',
    takes: 'once: the library’s own options, which no environment variable carries',
  },
  {
    method: '.optional()',
    takes: 'once: the service starts without the bucket; a probe opens it later',
  },
  {
    method: '.hook(hook)',
    takes: 'any number: a hook of this connection only, told when it opens and closes',
  },
  {
    method: '.attach()',
    takes:
      'adds the connection to the pool; it opens at bootstrap with `shouldCreate` or `eager` (the memory bucket by default; neither with `request`), else on its first call',
  },
];

/** The options every driver has. */
export const BUCKET_OPTIONS: readonly { option: string; does: string }[] = [
  {
    option: 'name',
    does: 'the bucket in the storage: an S3 bucket, an Azure container, a folder of the file system',
  },
  { option: 'prefix', does: 'the part the connection works under; keys come back without it' },
  {
    option: 'shouldCreate',
    does: 'opens the connection at the start and creates the bucket when it is missing; not with `request` (`leyyo.bucket.create-request`)',
  },
  {
    option: 'eager',
    does: 'opens the connection at the start instead of on its first call; off (on for the memory bucket), `BUCKET_EAGER` wins',
  },
  { option: 'linkTtlSeconds', does: 'how long a link lives by default; 3600' },
  {
    option: 'requestTimeoutMs',
    does: 'a request, or a transfer that stalls; 300000 (5 s for the file system and SFTP), `0` for none',
  },
  {
    option: 'downloadIdleTimeoutMs',
    does: 'ends the body of a `get` nobody reads; 60000, `0` for none',
  },
];

/** What a bucket connection does. */
export const BUCKET_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'buckets.get(name?), buckets.get(Class, name?)',
    does: 'the connection of the name (`main` without one), typed by its class',
  },
  {
    member: 'put(key, body, options?)',
    does: 'text, bytes (`Uint8Array`), a web stream, an async iterable of bytes or a Node.js `Readable`, with `contentType`, `contentDisposition`, `cacheControl`, `metadata`, `canOverwrite`',
  },
  {
    member: 'get(key, { range? })',
    does: '`{ info, body, nodeStream() }`: the body a web stream (`ReadableStream<Uint8Array>`), `nodeStream()` the same as a Node.js `Readable`',
  },
  { member: 'read(key, { maxBytes? })', does: 'the whole body; 64 MiB at most by default' },
  {
    member: 'stat(key), exists(key)',
    does: 'what the storage knows of an object (`BucketObjectNotFoundError` when missing); whether it exists',
  },
  {
    member: 'list({ prefix, delimiter, limit, cursor })',
    does: 'a page in key order, the groups under a delimiter, `cursor` for the next',
  },
  {
    member: 'copy(from, to, options?)',
    does: 'inside the bucket, with the media type and metadata',
  },
  { member: 'delete(key), deleteMany(keys)', does: 'a missing object is no error' },
  {
    member: 'signUrl(key, { method, expiresInSeconds, contentType, contentDisposition })',
    does: 'a link that reads or writes one object, up to 7 days; only where `hasLinks`',
  },
  { member: 'ping()', does: 'the bucket exists; the health check uses it' },
  {
    member: 'startMultipart(key, options?), putPart(upload, n, bytes)',
    does: '`{ key, uploadId }` of a new multipart upload, plain text to keep; a part, `{ partNumber, etag, sizeBytes }`; only where `hasMultipart`',
  },
  {
    member: 'completeMultipart(upload, parts), abortMultipart(upload)',
    does: 'the parts put together into the object, in the order of their numbers; the parts removed (an upload that is gone is no error)',
  },
  {
    member: 'hasMultipart, partLimits',
    does: 'whether the driver has multipart uploads; `{ minPartBytes, maxPartBytes, maxParts }`, S3’s 5 MiB, 5 GiB and 10000 by default',
  },
  {
    member: 'native, mapError(e, op?)',
    does: 'the library’s client once open (before, `leyyo.bucket.not-open`); its errors as the classes of the area',
  },
];

/** What a project changes now that the body of `get` is a web stream (`@leyyo/bucket` 2.0.27). */
export const BUCKET_BODY_MOVES: readonly { before: string; now: string }[] = [
  { before: '`object.body.pipe(res)`', now: '`object.nodeStream().pipe(res)`' },
  { before: '`pipeline(object.body, out)`', now: '`pipeline(object.nodeStream(), out)`' },
  {
    before: "`object.body.on('data', ...)`, `.once('end', ...)`",
    now: '`object.nodeStream().on(...)`, or `for await` on `body`',
  },
  { before: '`object.body.destroy()`', now: '`await object.body.cancel()`' },
  {
    before: 'a function typed `(body: Readable)` given `body`',
    now: 'give it `object.nodeStream()`',
  },
];

/** How each driver writes a multipart upload (`hasMultipart`, `partLimits`). */
export const BUCKET_MULTIPART_DRIVERS: readonly { drivers: string; how: string; limits: string }[] =
  [
    {
      drivers:
        'S3 and every S3 vendor (AWS, MinIO, Ceph, Garage, SeaweedFS, R2, B2, Wasabi, Spaces)',
      how: 'native: `CreateMultipartUpload`, `UploadPart`, `CompleteMultipartUpload`, `AbortMultipartUpload`; `NoSuchUpload` is `BucketObjectNotFoundError`; a completion that fails with `InternalError` asks `ListParts` once, since the Ceph Object Gateway answers so for an aborted upload, and a 404 there is the same `BucketObjectNotFoundError`; checked on MinIO',
      limits: '5 MiB to 5 GiB a part but the last, 10000 parts',
    },
    {
      drivers: 'Azure Blob Storage',
      how: 'native: the blocks of a block blob (`Put Block`, then `Put Block List`); see the note below',
      limits: '1 byte to 4000 MiB a part, 50000 parts',
    },
    {
      drivers: 'The file system, SFTP',
      how: 'emulated: the parts in `.leyyo-tmp`, written as one object at the completion, then deleted; on the file system an upload left alone is swept after `sweep.maxAgeMs`. The etag of a part of the file system is the first 32 hex characters of the SHA-256 of its bytes, hashed on the thread pool while they are written, and the object’s etag has the form S3 gives a multipart object, the MD5 of the parts’ tags with their count (`<md5>-2`), so the parts are hashed once (bucket-fs 2.0.34)',
      limits: 'S3’s',
    },
    {
      drivers: 'The memory bucket',
      how: 'the parts in memory',
      limits: 'S3’s',
    },
    {
      drivers: 'GCS',
      how: 'composed: each part an object of `.leyyo-parts/<uuid>/`, put together by `compose`, 32 per request and chained; see the note below; checked on fake-gcs-server',
      limits: '1 byte to 5 TiB a part, 10000 parts',
    },
    {
      drivers: 'GridFS',
      how: 'not yet: `hasMultipart` is `false`, every call is `leyyo.bucket.no-multipart`',
      limits: '',
    },
  ];
