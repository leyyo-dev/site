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
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const BUCKET_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A bucket and its objects',
    summary:
      'A bucket is set up once in `main.ts` with its driver: `BucketAws.configure(BUCKET_AWS_CONFIG).attach()` reads `BUCKET_AWS_*` at the start; `BucketHost` opens it when the application starts and closes it when it stops. Code takes it from the pool, `buckets.get()` (`main`) or `buckets.get(name)`, or injects it. An object is a key, a body (text, bytes or a stream), a media type and metadata: `put` writes it, `read` gives the whole body (64 MiB at most by default), `get` a stream, `stat` what the storage knows of it, `exists`, `copy`, `delete` and `deleteMany`; deleting a missing object is no error. Keys are paths (`tenants/velo/a.txt`), never with `..` or a leading `/`.',
    examples: [
      {
        id: 'bucket-connect',
        title: 'Rental contracts in a bucket',
        intro: 'The memory bucket here; the same code runs on S3, GCS, Azure, a folder or SFTP.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
    BucketMemory.configure({ name: 'contracts' }).attach(); // main.ts: BucketAws.configure(BUCKET_AWS_CONFIG).attach()
  },
});
const contracts = buckets.get();
const written = await contracts.put('2026/r-1001.txt', 'Rental r-1001: b-17, 3 hours', {
  contentType: 'text/plain; charset=utf-8',
  metadata: { rental_id: 'r-1001', shop: 'kadikoy' },
});
out('written', { key: written.key, hasEtag: written.etag.length > 0 });
const info = await contracts.stat('2026/r-1001.txt');
out('stat', { size: info?.size, contentType: info?.contentType, metadata: info?.metadata });
out('read', new TextDecoder().decode(await contracts.read('2026/r-1001.txt')));
await contracts.copy('2026/r-1001.txt', 'archive/r-1001.txt');
await contracts.delete('2026/r-1001.txt');
await contracts.delete('2026/r-9999.txt'); // missing: no error
out('exists', { moved: await contracts.exists('2026/r-1001.txt'), copy: await contracts.exists('archive/r-1001.txt') });
await app.stop();`,
      },
    ],
    nest: 'No storage module of its own: the AWS SDK, `@google-cloud/storage` or `@azure/storage-blob` as a provider, each with its own API, its own errors and its own paging; moving from S3 to GCS rewrites the service.',
  },
  {
    id: 'list',
    level: 'beginner',
    label: 'Lists, folders and pages',
    summary:
      '`list({ prefix, delimiter, limit, cursor })` gives a page of objects in key order. With a `delimiter` (`/`) the keys below the next one come back as `prefixes`, the "folders" of a file browser; `cursor` of the answer asks for the next page, and an answer without one is the last. A list never reads the bodies. Keys come back without the `prefix` of the connection, so several connections share one bucket each in its own part.',
    examples: [
      {
        id: 'bucket-list',
        title: 'A shop’s photos, folder by folder',
        intro: 'Two pages of two, then the folders of one level.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BucketHost], setup: () => void BucketMemory.configure({ name: 'photos' }).attach() });
const photos = buckets.get();
for (const key of ['bikes/b-17/front.jpg', 'bikes/b-17/side.jpg', 'bikes/b-21/front.jpg', 'shops/kadikoy.jpg', 'logo.png']) {
  await photos.put(key, new Uint8Array([0xff, 0xd8]), { contentType: 'image/jpeg' });
}
const first = await photos.list({ prefix: 'bikes/', limit: 2 });
out('first page', { keys: first.items.map((i) => i.key), hasMore: first.cursor !== undefined });
const second = await photos.list({ prefix: 'bikes/', limit: 2, cursor: first.cursor });
out('second page', { keys: second.items.map((i) => i.key), hasMore: second.cursor !== undefined });
const top = await photos.list({ delimiter: '/' });
out('the top level', { objects: top.items.map((i) => i.key), folders: top.prefixes });
await app.stop();`,
      },
    ],
    nest: 'Each SDK pages its own way (`ContinuationToken`, `pageToken`, `continuationToken` of an iterator), written for each storage.',
  },
  {
    id: 'links',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'Signed links: the browser talks to the storage',
    summary:
      'A large file should not pass through the service. `signUrl(key, { method, expiresInSeconds })` gives a link that reads (`get`) or writes (`put`) one object directly, for `linkTtlSeconds` (an hour) by default and seven days at most. A link never lets its holder choose what the browser does with the object: a `put` link binds the media type of the upload (`application/octet-stream` when none is given), and a `get` link answers with `Content-Disposition: attachment` unless the code asks for another, so an uploaded HTML or SVG is never rendered on the storage’s domain. A driver without links (GridFS, the file system without `link.baseUrl`) says so in `hasLinks`, and `signUrl` is a developer error there.',
    examples: [
      {
        id: 'bucket-links',
        title: 'An upload link and a download link',
        intro:
          'The memory bucket signs links nobody serves; S3, GCS and Azure sign them with their own keys.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BucketHost], setup: () => void BucketMemory.configure({ name: 'avatars' }).attach() });
const avatars = buckets.get();
const shape = (link: string) => {
  const url = new URL(link);
  return { path: url.host + url.pathname, method: url.searchParams.get('method'), minutesLeft: Math.round((Number(url.searchParams.get('expires')) * 1000 - Date.now()) / 60000) };
};
out('has links', avatars.hasLinks);
out('upload, 10 minutes', shape(await avatars.signUrl('users/u-7.png', { method: 'put', contentType: 'image/png', expiresInSeconds: 600 })));
out('download, the default hour', shape(await avatars.signUrl('users/u-7.png')));
await app.stop();`,
      },
    ],
    nest: 'Presigned URLs of each SDK (`getSignedUrl` of S3, `getSignedUrl` of GCS, a SAS of Azure), each with its own options; nothing binds the media type or the disposition unless written by hand.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control'],
    level: 'expert',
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
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

@Injectable()
class BikePhotoService {
  @InjectBucket('photos') accessor photos!: BucketBase;

  async save(bikeId: string, image: Uint8Array): Promise<string> {
    await this.photos.put(\`bikes/\${bikeId}.jpg\`, image, { contentType: 'image/jpeg' });
    return this.photos.signUrl(\`bikes/\${bikeId}.jpg\`, { contentDisposition: 'inline' });
  }
}

const app = await testKit.app({
  classes: [BucketHost, BikePhotoService],
  setup: () => void BucketMemory.create('photos').configure({ name: 'velo-photos' }).attach(), // BucketS3.create('photos')...
});
const link = await app.get(BikePhotoService).save('b-17', new Uint8Array([0xff, 0xd8, 0xff]));
out('the link', new URL(link).host + new URL(link).pathname);
await app.stop();`,
      },
    ],
    nest: 'A provider with a token of your own (`@Inject(S3_CLIENT)`) holding the SDK client; nothing tells which classes use it.',
  },
  {
    id: 'streams',
    principles: ['timeouts'],
    level: 'expert',
    label: 'Streams, ranges and size limits',
    summary:
      'A body of any size is written from a stream (`put(key, readable)`, a multipart upload on S3) and read as one (`get(key)` gives `{ info, body }`); a `range` reads only those bytes, for a video player or a resumed download. `read` keeps a whole body in memory, so it stops at `maxBytes` (64 MiB by default) with `BucketObjectTooLargeError` (413) instead of filling the heap. `requestTimeoutMs` (5 minutes, 5 seconds for the file system and SFTP) bounds a request and a transfer whose storage stalls, never one that keeps moving; `downloadIdleTimeoutMs` (60 s) ends the body of a `get` whose reader takes no bytes, so a download nobody reads gives its connection back.',
    examples: [
      {
        id: 'bucket-streams',
        title: 'A route map: written as a stream, read in parts',
        intro: 'A range of bytes, a range past the end, and a read with a limit.',
        kind: 'run',
        logs: false,
        code: `import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BucketHost], setup: () => void BucketMemory.configure({ name: 'maps' }).attach() });
const maps = buckets.get();
await maps.put('routes/coast.gpx', Readable.from(['<gpx>', '<trk>coast</trk>', '</gpx>']), { contentType: 'application/gpx+xml' });
const whole = await maps.get('routes/coast.gpx');
out('get', { size: whole.info.size, contentType: whole.info.contentType, body: await text(whole.body) });
const part = await maps.get('routes/coast.gpx', { range: { start: 5, end: 9 } });
out('bytes 5 to 9', await text(part.body));
const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, status: error.params['$status'], message: error.message });
  }
};
await failure('a range past the end', () => maps.get('routes/coast.gpx', { range: { start: 500 } }));
await failure('read with 16 bytes at most', () => maps.read('routes/coast.gpx', { maxBytes: 16 }));
await app.stop();`,
      },
    ],
    nest: 'Each SDK streams its own way (`Upload` of `@aws-sdk/lib-storage`, `createWriteStream` of GCS, `uploadStream` of Azure); time limits and limits on a read in memory are written by hand.',
  },
  {
    id: 'create-only',
    principles: ['single-source'],
    level: 'expert',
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
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BucketHost], setup: () => void BucketMemory.configure({ name: 'invoices' }).attach() });
const invoices = buckets.get();
await invoices.put('2026/INV-0042.pdf', 'first', { contentType: 'application/pdf', canOverwrite: false });
try {
  await invoices.put('2026/INV-0042.pdf', 'second', { contentType: 'application/pdf', canOverwrite: false });
} catch (e) {
  const error = e as Error & { params: Record<string, unknown> };
  out('the second write', { error: error.name, status: error.params['$status'], key: error.params['key'] });
}
out('kept', new TextDecoder().decode(await invoices.read('2026/INV-0042.pdf')));
await app.stop();`,
      },
    ],
    nest: 'An `IfNoneMatch: "*"` on the S3 command, a `ifGenerationMatch: 0` on GCS, a condition of Azure: each written for its storage.',
  },
  {
    id: 'fs',
    principles: ['12f-4'],
    level: 'expert',
    label: 'A folder as a bucket, and links through the service',
    summary:
      '`@leyyo/bucket-fs` keeps a bucket in a folder on a disk or a network file system (NFS, SMB, a Kubernetes volume), the classic file server; `@leyyo/bucket-sftp` the same layout on an SFTP server. A write goes to a temporary file and is renamed into place, so a reader never sees half a file and a failed write leaves the old one whole. The objects are stored by the hash of their key, so key names never reach the file system and no folder grows past 4096 entries. There is no server to sign for, so links point at a route of the service and carry an HMAC of `link.secret` (32 characters at least, the same on every pod); the route checks them with `checkLink(url, method)`, which answers the key, what the link allows and the headers of the answer, or `undefined` for a wrong signature, path, method or time.',
    examples: [
      {
        id: 'bucket-fs',
        title: 'Contracts in a folder, and the links the route checks',
        intro: 'A temporary folder stands for the mounted volume.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketFs } from '@leyyo/bucket-fs';
import { testKit } from '@leyyo/test';

const root = mkdtempSync(join(tmpdir(), 'velo-')); // BUCKET_FS_ROOT, a mounted volume
const app = await testKit.app({
  classes: [BucketHost],
  setup: () =>
    void BucketFs.configure({
      name: 'contracts',
      root,
      shouldCreate: true,
      link: { baseUrl: 'https://files.velo.example/contracts', secret: 'a-secret-of-at-least-32-characters!' },
    }).attach(),
});
const contracts = buckets.get(BucketFs);
await contracts.put('2026/r-1001.txt', 'Rental r-1001', { contentType: 'text/plain' });
out('read back', new TextDecoder().decode(await contracts.read('2026/r-1001.txt')));

const link = await contracts.signUrl('2026/r-1001.txt');
const checked = contracts.checkLink(link, 'get');
out('the route checks the link', { key: checked?.key, headers: checked?.headers });
out('the same link to upload', contracts.checkLink(link, 'put') ?? null);
out('a link someone changed', contracts.checkLink(link.replace('r-1001', 'r-1002'), 'get') ?? null);
await app.stop();`,
      },
    ],
    nest: '`ServeStaticModule` or `res.sendFile` over a folder, written by hand: no atomic writes, key names on the file system, no signed links.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a storage, by class',
    summary:
      'Every driver maps its library’s errors to the same classes, so a caller catches `BucketObjectNotFoundError` (404), never a `NoSuchKey` of S3, a 404 `ApiError` of GCS or a `BlobNotFound` of Azure. A storage that cannot be reached is `BucketUnavailableError` (503) and marks the connection down; a request that ran out of its time is `BucketTimeoutError` (504), a throttled one `BucketQuotaError` (429), a key or a value the storage refuses `BucketInputError` (400, `field` names it). Refused credentials (`BucketAuthenticationError`) and a missing bucket (`BucketNotFoundError`) are problems of the setup, 500, and stop the start. The params hold the connection, the operation and the key; the library’s error is the cause.',
    examples: [
      {
        id: 'bucket-errors',
        title: 'A missing object, a key that is no key',
        intro: 'The class, the status and the params are the same on every driver.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [BucketHost], setup: () => void BucketMemory.configure({ name: 'contracts' }).attach() });
const contracts = buckets.get();
const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    out(what, { error: error.name, message: error.message, params: error.params });
  }
};
await failure('read a missing object', () => contracts.read('2026/r-9999.txt'));
await failure('a key that leaves the bucket', () => contracts.put('../secrets.txt', 'x'));
await failure('a metadata name in capitals', () => contracts.put('a.txt', 'x', { metadata: { RentalId: 'r-1' } }));
await failure('stat of a missing object', () => contracts.stat('2026/r-9999.txt'));
out('exists of a missing object', await contracts.exists('2026/r-9999.txt'));
await app.stop();`,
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
    level: 'expert',
    label: 'Connections that share a bucket',
    summary:
      'A storage account often has one bucket for many uses. `prefix` gives a connection its own part of it: `avatars` works under `users/`, `exports` under `reports/`; keys go in and come back without the prefix, a list never shows the other part, and a link of one never opens the other. Each connection reads its own keys (`BUCKET_S3_AVATARS_*`), so the prefix and the bucket are set per environment.',
    examples: [
      {
        id: 'bucket-prefix',
        title: 'Avatars and exports in one bucket',
        intro:
          'Two connections on one bucket name; `native` of the memory bucket shows the full keys.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
    BucketMemory.named('avatars').configure({ name: 'velo', prefix: 'users' }).attach(); // BucketS3.named('avatars').configure(BUCKET_S3_CONFIG)
    BucketMemory.named('exports').configure({ name: 'velo', prefix: 'reports' }).attach();
  },
});
await buckets.get('avatars').put('u-7.png', new Uint8Array([1]), { contentType: 'image/png' });
await buckets.get('exports').put('2026-11.csv', 'shop,rentals\\nkadikoy,412', { contentType: 'text/csv' });
out('avatars lists', (await buckets.get('avatars').list()).items.map((i) => i.key));
out('exports lists', (await buckets.get('exports').list()).items.map((i) => i.key));
out('the full key in the storage', [...(buckets.get('avatars').native as Map<string, unknown>).keys()]);
await app.stop();`,
      },
    ],
    nest: 'A prefix joined to every key by hand, and stripped again from every list.',
  },
  {
    id: 'vendors',
    principles: ['12f-3'],
    level: 'expert',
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
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`BucketHost` gives every connection a non-critical health check, `bucket-<name>` (the bucket exists), and `bucketMetrics` counts its operations: `bucket_operations_total` (`connection`, `op`, `result`: `ok`, `not-found`, `conflict`, `error`) and `bucket_operation_duration_seconds`. A `get` is measured when its body ends, so a download that breaks halfway counts as an error. The labels never hold a key. They reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`buckets.hook(...)`) is told when a connection opens and closes, with how it was configured; a secret field goes out as an HMAC digest.',
    examples: [
      {
        id: 'bucket-operations',
        title: 'What a hook hears',
        intro: 'A hook on the area, attached before the start.',
        kind: 'run',
        logs: false,
        code: `import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketMemory } from '@leyyo/bucket/testing';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [BucketHost],
  setup: () => {
    buckets.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, driver: e.driver, given: e.given, fields: e.fields }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    BucketMemory.configure({ name: 'contracts', prefix: 'velo' }).attach();
  },
});
await buckets.get().ping();
await app.stop();
out('the hook heard', heard);`,
      },
    ],
    nest: 'Health checks with `@nestjs/terminus` and an indicator written for each storage; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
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
