/**
 * The object storage page (`/bucket/`), in four parts: a bucket and its objects, lists,
 * signed links; a bucket injected into a service, streams and ranges, writes that never replace,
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
      'A bucket is set up once in `main.ts` with its driver: `BucketAws.configure(BUCKET_AWS_CONFIG).attach()` reads `BUCKET_AWS_*` at the start; `BucketHost` opens it when the application starts and closes it when it stops. Code takes it from the pool, `buckets.get()` (`main`) or `buckets.get(name)`, or injects it. An object is a key, a body (text, bytes or a stream), a media type and metadata: `put` writes it, `read` gives the whole body (64 MiB at most by default), `get` a stream, `stat` what the storage knows of it, `exists`, `copy`, `delete` and `deleteMany`; deleting a missing object is no error. Keys are paths (`tenants/velo/a.txt`), never with `..` or a leading `/`.',
    examples: [
      {
        id: 'bucket-connect',
        title: 'Rental contracts in a bucket',
        intro:
          'The memory bucket of `@leyyo/bucket/testing` stands for S3, GCS, Azure, a folder or SFTP: the same code runs on each. The test kit starts the application.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// main.ts: BucketAws.configure(BUCKET_AWS_CONFIG).attach();
const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'contracts' }).attach(); } }); // hide
const contracts = buckets.get();

const written = await contracts.put('2026/r-1001.txt', 'Rental r-1001: b-17, 3 hours', {
  contentType: 'text/plain; charset=utf-8',
  metadata: { rental_id: 'r-1001', shop: 'kadikoy' },
});
out('written', written);

const info = await contracts.stat('2026/r-1001.txt');
out('size', info.size);
out('metadata', info.metadata);

const body = await contracts.read('2026/r-1001.txt');
out('contract', new TextDecoder().decode(body));
await app.stop(); // hide`,
      },
      {
        id: 'bucket-connect-archive',
        title: 'A returned rental’s contract, archived',
        intro: 'Copied into the archive, then deleted from the year’s folder.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'contracts' }).attach(); } }); // hide
const contracts = buckets.get();
await contracts.put('2026/r-1001.txt', 'Rental r-1001: b-17, 3 hours', { contentType: 'text/plain' });

await contracts.copy('2026/r-1001.txt', 'archive/r-1001.txt');
await contracts.delete('2026/r-1001.txt');
await contracts.delete('2026/r-9999.txt'); // missing: no error

out('archived', await contracts.exists('archive/r-1001.txt'));
out('still in 2026', await contracts.exists('2026/r-1001.txt'));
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
        title: 'A shop’s photos, folder by folder',
        intro: 'Every bike photo, two at a time, until an answer comes without a cursor.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'photos' }).attach(); } }); // hide
const photos = buckets.get();
for (const key of ['bikes/b-17/front.jpg', 'bikes/b-17/side.jpg', 'bikes/b-21/front.jpg', 'shops/kadikoy.jpg']) {
  await photos.put(key, new Uint8Array([0xff, 0xd8]), { contentType: 'image/jpeg' });
}

let cursor: string | undefined;
do {
  const page = await photos.list({ prefix: 'bikes/', limit: 2, cursor });
  out('page', page.items.map((i) => i.key));
  cursor = page.cursor;
} while (cursor !== undefined);
await app.stop(); // hide`,
      },
      {
        id: 'bucket-list-folders',
        title: 'The folders of a file browser',
        intro: 'One level of the bucket: the files on it and the folders under it.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'photos' }).attach(); } }); // hide
const photos = buckets.get();
for (const key of ['bikes/b-17/front.jpg', 'bikes/b-21/front.jpg', 'shops/kadikoy.jpg', 'logo.png']) {
  await photos.put(key, new Uint8Array([0xff, 0xd8]), { contentType: 'image/jpeg' });
}

const top = await photos.list({ delimiter: '/' });
out('files', top.items.map((i) => i.key));
out('folders', top.prefixes);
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
      "A large file should not pass through the service. `signUrl(key, { method, expiresInSeconds })` gives a link that reads (`get`) or writes (`put`) one object directly, for `linkTtlSeconds` (an hour) by default and seven days at most. A link never lets its holder choose what the browser does with the object: a `put` link binds the media type of the upload (`application/octet-stream` when none is given), and a `get` link answers with `Content-Disposition: attachment` unless the code asks for another, so an uploaded HTML or SVG is never rendered on the storage’s domain. A driver without links (GridFS, the file system without `link.baseUrl`) says so in `hasLinks`, and `signUrl` is a developer error there. Since bucket 2.0.21 a `put` link can also bind the size: `signUrl(key, { method: 'put', contentLengthBytes })` is the exact size in bytes, so the holder writes neither more nor less than it declared, the case of a browser that told the service its file’s size before the service signed (`/direct-uploads/`). It is a whole number from 0 and only on a `put` link (`BucketInputError` with `field: 'contentLengthBytes'` otherwise). `canBindSize` says whether the driver binds it. S3 and its vendors sign `Content-Length` into the presigned URL, so another size fails the signature (checked on MinIO, Garage and SeaweedFS in their containers; AWS checks every signed header; Ceph, R2, B2, Wasabi and Spaces are not checked yet). GCS signs `x-goog-content-length-range: <n>,<n>`, which the uploader sends as it is. The file system and SFTP drivers sign the size into the link, and `checkLink(url, 'put', contentLengthBytes)` takes the request’s `Content-Length` and refuses another size or none (a chunked body). Azure cannot: a SAS signs no request header, so `canBindSize` is `false` and `signUrl` refuses the option with the developer error `leyyo.bucket.no-size-binding` rather than hand out a link that does not keep its promise; check the object’s size after the upload there. GridFS has no links, and the memory bucket only writes the length into its link. Why exact and not a maximum: a maximum needs a POST form policy on S3 (`content-length-range`), a link of another shape (a URL with form fields), while every driver with links but Azure binds an exact size on a plain `PUT` URL; a maximum waits until a caller needs it.",
    examples: [
      {
        id: 'bucket-links',
        title: 'An upload link and a download link',
        intro:
          'The memory bucket signs links nobody serves; S3, GCS and Azure sign them with their own keys. The clock stands at 2026-11-22 10:00 UTC, so `expires` (Unix seconds) is 10:10 for the upload and 11:00 for the download.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const realNow = Date.now;
Date.now = () => Date.parse('2026-11-22T10:00:00Z');
// hide-end
const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'avatars' }).attach(); } }); // hide
const avatars = buckets.get();

const uploadUrl = await avatars.signUrl('users/u-7.png', { method: 'put', contentType: 'image/png', expiresInSeconds: 600 });
out('upload url', uploadUrl);

const downloadUrl = await avatars.signUrl('users/u-7.png');
out('download url', downloadUrl);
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
import { BucketHost, buckets } from '@leyyo/bucket';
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
      '`@InjectBucket(name)` gives a service the connection of a name, as `BucketBase`; `@InjectBucket(BucketAws, name)` gives it typed by its class, so `native` is the library’s client for what only that storage has. The health check of the connection lists the classes that inject it (`usedBy`), so an operator sees who is hit when it is down. A test replaces the driver by `BucketMemory` in its setup and the service does not change.',
    examples: [
      {
        id: 'bucket-inject',
        title: 'The photo of a bike',
        intro: 'The service writes the photo and answers a link to it.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { BucketHost, InjectBucket, type BucketBase } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class BikePhotoService {
  @InjectBucket('photos') accessor photos!: BucketBase;

  async save(bikeId: string, image: Uint8Array): Promise<string> {
    await this.photos.put(\`bikes/\${bikeId}.jpg\`, image, { contentType: 'image/jpeg' });
    return this.photos.signUrl(\`bikes/\${bikeId}.jpg\`, { contentDisposition: 'inline' });
  }
}

// hide-start
const realNow = Date.now;
Date.now = () => Date.parse('2026-11-22T10:00:00Z');
// hide-end
// main.ts: BucketS3.create('photos').configure(BUCKET_S3_CONFIG).attach();
// hide-start
const app = await testKit.app({
  classes: [BucketHost, BikePhotoService],
  setup: () => { BucketMemory.create('photos').configure({ name: 'velo-photos' }).attach(); },
});
// hide-end

const photoUrl = await app.get(BikePhotoService).save('b-17', new Uint8Array([0xff, 0xd8, 0xff]));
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
      'A body of any size is written from a stream (`put(key, readable)`, a multipart upload on S3) and read as one (`get(key)` gives `{ info, body }`); a `range` reads only those bytes, for a video player or a resumed download, while `info.size` stays the size of the whole object; a range that starts past the end is `BucketRangeError` (416). `read` keeps a whole body in memory, so it stops at `maxBytes` (64 MiB by default) with `BucketObjectTooLargeError` (413) instead of filling the heap. `requestTimeoutMs` (5 minutes, 5 seconds for the file system and SFTP) bounds a request and a transfer whose storage stalls, never one that keeps moving; `downloadIdleTimeoutMs` (60 s) ends the body of a `get` whose reader takes no bytes, so a download nobody reads gives its connection back.',
    examples: [
      {
        id: 'bucket-streams',
        title: 'A route map: written as a stream, read in parts',
        intro:
          'The upload arrives as a stream and goes into the bucket as one; the download is a stream too.',
        kind: 'run',
        logs: false,
        code: `import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'maps' }).attach(); } }); // hide
const maps = buckets.get();

const upload = Readable.from(['<gpx>', '<trk>coast</trk>', '</gpx>']);
await maps.put('routes/coast.gpx', upload, { contentType: 'application/gpx+xml' });

const route = await maps.get('routes/coast.gpx');
out('size', route.info.size);
out('gpx', await text(route.body));
await app.stop(); // hide`,
      },
      {
        id: 'bucket-streams-range',
        title: 'A part of the route',
        intro: 'Bytes 5 to 9, both included, as a video player or a resumed download asks.',
        kind: 'run',
        logs: false,
        code: `import { text } from 'node:stream/consumers';
import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'maps' }).attach(); } }); // hide
const maps = buckets.get();
await maps.put('routes/coast.gpx', '<gpx><trk>coast</trk></gpx>', { contentType: 'application/gpx+xml' });

const part = await maps.get('routes/coast.gpx', { range: { start: 5, end: 9 } });
out('part', await text(part.body));
out('whole size', part.info.size);
await app.stop(); // hide`,
      },
      {
        id: 'bucket-streams-limit',
        title: 'A read with a limit',
        intro: 'A route read into memory only when it is small; a larger one is read as a stream.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, BucketObjectTooLargeError, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'maps' }).attach(); } }); // hide
const maps = buckets.get();
await maps.put('routes/coast.gpx', '<gpx><trk>coast</trk></gpx>', { contentType: 'application/gpx+xml' });

try {
  await maps.read('routes/coast.gpx', { maxBytes: 16 });
} catch (e) {
  if (e instanceof BucketObjectTooLargeError) out('too large', e.message);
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
      '`canOverwrite: false` makes `put` and `copy` refuse a key that exists, with `BucketConflictError` (409): two pods that write the same invoice number never overwrite each other’s file. Where the storage keeps a condition on a write (AWS S3, MinIO, SeaweedFS, R2, GCS, Azure, the file system) it is one atomic request; elsewhere the driver checks first. A stream body cannot carry the condition through a multipart upload, so it is refused with a developer error (`leyyo.bucket.stream-create-only`).',
    examples: [
      {
        id: 'bucket-create-only',
        title: 'An invoice written once',
        intro: 'The second write of the same number fails; the first file stays.',
        kind: 'run',
        logs: false,
        code: `import { BucketConflictError, BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'invoices' }).attach(); } }); // hide
const invoices = buckets.get();
await invoices.put('2026/INV-0042.pdf', 'from pod a', { contentType: 'application/pdf', canOverwrite: false });

try {
  await invoices.put('2026/INV-0042.pdf', 'from pod b', { contentType: 'application/pdf', canOverwrite: false });
} catch (e) {
  if (e instanceof BucketConflictError) out('conflict', e.message);
}

const invoice = await invoices.read('2026/INV-0042.pdf');
out('invoice', new TextDecoder().decode(invoice));
await app.stop(); // hide`,
      },
    ],
    nest: 'An `IfNoneMatch: "*"` on the S3 command, a `ifGenerationMatch: 0` on GCS, a condition of Azure: each written for its storage.',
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
        title: 'Contracts in a folder, and the links the route checks',
        intro:
          'A temporary folder stands for the mounted volume (`BUCKET_FS_ROOT`); the clock stands at 2026-11-22 10:00 UTC, so the link is the same on every run.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketFs } from '@leyyo/bucket-fs';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const realNow = Date.now;
Date.now = () => Date.parse('2026-11-22T10:00:00Z');
const root = mkdtempSync(join(tmpdir(), 'velo-'));
// hide-end
// hide-start
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
// hide-end
BucketFs.configure({
  name: 'contracts',
  root, // BUCKET_FS_ROOT, a mounted volume
  shouldCreate: true,
  link: { baseUrl: 'https://files.velo.example/contracts', secret: 'a-secret-of-at-least-32-characters!' },
}).attach();
// hide-start
  },
});
// hide-end
const contracts = buckets.get(BucketFs);
await contracts.put('2026/r-1001.txt', 'Rental r-1001', { contentType: 'text/plain' });

const contract = await contracts.read('2026/r-1001.txt');
out('contract', new TextDecoder().decode(contract));

const link = await contracts.signUrl('2026/r-1001.txt');
out('link', link);
await app.stop(); // hide
Date.now = realNow; // hide`,
      },
      {
        id: 'bucket-fs-check',
        title: 'The route that serves the links',
        intro:
          'The route of the service checks each link before it streams the file, and sends the headers it is given.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketFs } from '@leyyo/bucket-fs';
import { testKit } from '@leyyo/test'; // hide

const root = mkdtempSync(join(tmpdir(), 'velo-')); // hide
// hide-start
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
// hide-end
BucketFs.configure({
  name: 'contracts',
  root, // BUCKET_FS_ROOT
  shouldCreate: true,
  link: { baseUrl: 'https://files.velo.example/contracts', secret: 'a-secret-of-at-least-32-characters!' },
}).attach();
// hide-start
  },
});
// hide-end
const contracts = buckets.get(BucketFs);
await contracts.put('2026/r-1001.txt', 'Rental r-1001', { contentType: 'text/plain' });
const link = await contracts.signUrl('2026/r-1001.txt');

const allowed = contracts.checkLink(link, 'get');
out('allowed', allowed);

const changed = contracts.checkLink(link.replace('r-1001', 'r-1002'), 'get');
out('changed', changed);
await app.stop(); // hide`,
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
        intro: 'The class, the status and the params are the same on every driver.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, BucketObjectNotFoundError, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [BucketHost], setup: () => { BucketMemory.configure({ name: 'contracts' }).attach(); } }); // hide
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
        intro: 'Where it is defined, in `main.ts`; the rest of the code is the same.',
        kind: 'code',
        code: `import { BUCKET_S3_CONFIG, BucketS3 } from '@leyyo/bucket-s3';

BucketS3.named('thumbnails').configure(BUCKET_S3_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its calls fail at once with
// BucketUnavailableError until it is back; its health check says required: false`,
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
          'Two connections on one bucket name; the storage holds the avatar as `users/u-7.png`, the export as `reports/2026-11.csv`.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// main.ts: BucketS3.named('avatars').configure(BUCKET_S3_CONFIG).attach(); and the same for exports
// hide-start
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
    BucketMemory.named('avatars').configure({ name: 'velo', prefix: 'users' }).attach();
    BucketMemory.named('exports').configure({ name: 'velo', prefix: 'reports' }).attach();
  },
});
// hide-end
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
        intro: 'In `main.ts`; the services do not change.',
        kind: 'code',
        code: `import { BUCKET_AWS_CONFIG, BucketAws } from '@leyyo/bucket-aws';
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
    id: 'operations',
    principles: ['12f-11'],
    level: 'scale',
    label: 'Health, metrics and hooks',
    summary:
      '`BucketHost` gives every connection a non-critical health check, `bucket-<name>` (the bucket exists), and `bucketMetrics` counts its operations: `bucket_operations_total` (`connection`, `op`, `result`: `ok`, `not-found`, `conflict`, `error`) and `bucket_operation_duration_seconds`. A `get` is measured when its body ends, so a download that breaks halfway counts as an error. The labels never hold a key. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`buckets.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field goes out as an HMAC digest.',
    examples: [
      {
        id: 'bucket-operations',
        title: 'What a hook hears',
        intro:
          'A hook on the area, added in `main.ts` before the start; it hears the connection open at the start and close at the end. The memory bucket stands for the storage.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
// hide-end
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
      'A storage the platform has no driver for gets one by extending `BucketBase`, with a setup of `BucketSetup`; an S3-compatible one extends `BucketS3` and sets only its defaults and keys, as the vendor packages do; a file system other than the local one extends `BucketFs` and gives its file operations from `openFiles()` (`BucketFsFiles`), as SFTP does. The driver opens and closes its client (`open`, `shut`), checks and creates its bucket, writes, reads, states, lists, copies and deletes objects (`writeObject`, `readObject`, ...), signs links when it can (`hasLinks`, `signLink`) and maps its library’s errors to the classes of the area. The base gives it the rest: the pool, injection, the checks of keys and metadata, time limits, the size limit of `read`, metrics, health and hooks; `bucketPager` pages for a driver that holds every key itself. `bucketSuite` of `@leyyo/bucket/testing/suite` is the shared suite every driver passes.',
    examples: [
      {
        id: 'bucket-own-driver',
        title: 'The shape of a driver',
        intro:
          'What a driver writes; `BucketMemory` of `@leyyo/bucket/testing` is a complete one to read.',
        kind: 'code',
        code: `import { BucketBase, BucketSetup, BucketObjectNotFoundError, type BucketErrorClass, type BucketObject, type BucketOptions, type BucketRange, type BucketWrite } from '@leyyo/bucket';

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
  protected async writeObject(client: AcmeClient, key: string, write: BucketWrite): Promise<string> { /* the etag */ }
  protected async readObject(client: AcmeClient, key: string, range?: BucketRange): Promise<BucketObject> { /* ... */ }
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
  { method: '.attach()', takes: 'adds the connection to the pool; it opens at bootstrap' },
];

/** The options every driver has. */
export const BUCKET_OPTIONS: readonly { option: string; does: string }[] = [
  {
    option: 'name',
    does: 'the bucket in the storage: an S3 bucket, an Azure container, a folder of the file system',
  },
  { option: 'prefix', does: 'the part the connection works under; keys come back without it' },
  { option: 'shouldCreate', does: 'creates the bucket at the start when it is missing' },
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
    does: 'text, bytes or a stream, with `contentType`, `contentDisposition`, `cacheControl`, `metadata`, `canOverwrite`',
  },
  { member: 'get(key, { range? })', does: '`{ info, body }`, the body a stream' },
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
    member: 'native, mapError(e, op?)',
    does: 'the library’s client; its errors as the classes of the area',
  },
];
