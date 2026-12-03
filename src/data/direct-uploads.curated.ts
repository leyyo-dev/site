/**
 * The direct uploads page (`/direct-uploads/`): `@DirectUpload` of `@leyyo/file-direct` in
 * leyyo/file-mono. The client sends the bytes to a signed `put` link of the bucket, so a large
 * file never passes through a pod; the service checks the declaration before the link and the
 * object at the completion, and saves it through the file hook. The three steps, what the link
 * binds and the headers it lists, the checks at both ends, Azure, the waiting objects and the
 * options. The runnable example uses the in-memory server, a folder as the bucket
 * (`@leyyo/bucket-fs`, whose links the service checks itself) and the memory file hook, all
 * hidden (`npm run examples:generate direct-uploads`, `isolate`, outputs in
 * `direct-uploads.generated.json`); it prints no upload id, link or file id, which are random.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DIRECT_UPLOADS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'steps',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'Three steps: ask, send, complete',
    summary:
      "`@DirectUpload(options)` on a method of a controller adds two routes, like `@ChunkedUpload`, and the method runs once, with the finished file. 1. `POST <path>` with `{ name, mediaType, sizeBytes }` (`DirectUploadRequest` of `@leyyo/file-types`) is checked: 400 `DirectUploadInvalidError` for a malformed body, 413 `DirectUploadTooLargeError` over `maxSizeBytes` (1 GiB by default), 422 by `rules.declared`. Then it answers 201 with `{ uploadId, url, method: 'PUT', headers, expiresAt }` (`DirectUploadLink`), a link of `signUrl` that works for `linkTtlSeconds` (900). 2. The client sends the bytes to the link with its headers as they are: `fetch(link.url, { method: 'PUT', headers: link.headers, body })`. 3. `POST <path>/:uploadId/complete` first copies the sent object to a key of this call that no link can write (`{incoming}.{random}.hold`), and every check reads that copy: its size and the declared rules again (on the media type the link bound), the type its content shows against the bound type (`fileProber.storedType` of `@leyyo/file-probe`: HTML sent under a link bound to `image/png` is 422 `FileTypeMismatchError`), then the content rules through `fileProber.check` on the first bytes (a range read) and, for a virus scan, a stream of the object. A failure deletes the object (422), so a file that breaks the rules is never left in the bucket (file-d118). Then the checked copy is moved under its key (`keyOf`, `files/{id}` by default, never overwriting a file there: a key that already holds another file is 409 `DirectUploadKeyTakenError`, and that file stays as it is, claimed by nothing; before, the answer was 200 and the file already there was handed to the handler as the upload) and the sent object deleted, saved through the file hook with the stored type (`save` with `location`, the bucket and the key, and the upload id as `idempotencyKey`; the content given to `save` is opened only when the service reads it, so a service that takes the location never streams) and handed to the handler as a `DirectFile`, with the `FileLookup` in `file.lookup`; a handler that returns nothing answers the lookup. `complete` is a segment of its own so `POST <path>/:uploadId` of one route never takes `POST <path>/other` of another route on the same controller. Why the bytes skip the service: a 2 GB video through a pod costs its memory, its network and its time limit, and the storage takes it better. Why the checks read a copy (since 0.1.7): the signed link stays valid while the completion runs, so bytes the link writes meanwhile would be moved unchecked; a copy is one version of its source on every driver, and the cost is one more server-side copy. Why a mismatch is refused rather than stored under the detected type: a bucket copy cannot change the type, and rewriting the object through the pod would undo the point of a direct upload. Why a decorator with no setup: there is no state to keep, so there is no store to wire, unlike chunked uploads.",
    examples: [
      {
        id: 'direct-steps',
        title: 'A repair video that goes from the tablet to the bucket',
        intro:
          'The workshop records a repair in one take, and the file is too large to pass through a pod. The tablet asks the service for a link, sends the bytes straight to the bucket, and tells the service it is done; the service checks the object and records it in the file service. Here the bucket is a folder (`@leyyo/bucket-fs`), whose links a route of the service checks; on S3 or GCS the storage does it. A one-pixel PNG stands for the video, the memory hook for the file service, and `request` and `putToLink` for the tablet (all hidden).',
        kind: 'run',
        logs: false,
        source:
          'file-mono/workspaces/direct/README.md; file-mono/docs/use-cases.md (file-u112, file-e115)',
        code: `// src/repairs/repair-video.controller.ts
import { Field, Output } from '@leyyo/core';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { IsFileName, MediaTypeIn } from '@leyyo/file-upload';
import { DirectUpload, type DirectFile, type DirectUploadLink } from '@leyyo/file-direct';
// hide-start
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BucketHost, buckets } from '@leyyo/bucket';
import { BucketFs } from '@leyyo/bucket-fs';
import { FileHookMemory } from '@leyyo/file/testing';
import { HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
const VIDEO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
// hide-end

// checked before the link is signed, and again on the object
class VideoStart {
  @Field('leyyo.core.PlainText')
  @IsFileName()
  name!: string;

  @Field('leyyo.core.PlainText')
  @MediaTypeIn({ allow: ['video/*', 'image/png'] })
  mediaType!: string;

  @Field('leyyo.core.Integer')
  sizeBytes!: number;
}
// checked on the first bytes of the object: the declaration may lie
class VideoContent {
  @Field('leyyo.core.PlainText')
  @MediaTypeIn({ allow: ['video/mp4', 'image/png'] })
  mediaType!: string;
}

@Controller({ path: '/repairs/rv-77/videos' })
@Public() // open on purpose for this page; the owner of an upload is the caller's sub claim
class RepairVideoController {
  @DirectUpload({
    bucket: 'media',
    hook: 'main',
    maxSizeBytes: 2_147_483_648,
    rules: { declared: VideoStart, content: VideoContent },
  })
  @Output('unknown')
  uploaded(file: DirectFile): Promise<void> {
    // file.lookup is the new file of the file service; returning nothing answers it
    return Promise.resolve();
  }
}

// hide-start
const root = mkdtempSync(join(tmpdir(), 'velo-'));
const app = await testKit.app({
  classes: [RepairVideoController, BucketHost, HttpServerHost],
  setup: () => {
    BucketFs.create('media').configure({ name: 'media', root, shouldCreate: true, link: { baseUrl: 'https://files.velo.example/media', secret: 'a-secret-of-the-links-at-least-32-characters' } }).attach();
    FileHookMemory.create().attach();
  },
});
const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never);
const putToLink = async (link: DirectUploadLink, bytes: Uint8Array) => {
  const media = buckets.get(BucketFs, 'media');
  const checked = media.checkLink(link.url, 'put', bytes.length);
  if (checked === undefined) return 403;
  await media.put(checked.key, bytes, { contentType: checked.contentType ?? '' });
  return 200;
};
// hide-end
// 1. the tablet asks for a link
const asked = await request('POST /repairs/rv-77/videos', { body: { name: 'repair-rv-77.png', mediaType: 'image/png', sizeBytes: VIDEO.length } });
const link = asked.body as DirectUploadLink;
out('asked.status', asked.status);
out('link.headers', link.headers);

// 2. it sends the bytes to the bucket: a body of another size is refused by the link
out('wrong size', await putToLink(link, Buffer.concat([VIDEO, VIDEO])));
out('right size', await putToLink(link, VIDEO));

// 3. it tells the service; a repeat after a lost answer gets the same file
const done = await request(\`POST /repairs/rv-77/videos/\${link.uploadId}/complete\`);
const { name, mimeType, sizeBytes } = done.body as { name: string; mimeType: string; sizeBytes: number };
out('done', { status: done.status, name, mimeType, sizeBytes });
await app.stop(); // hide`,
      },
      {
        id: 'direct-browser',
        title: 'The upload in the tablet app',
        intro:
          'The app never knows which storage is behind the link: it sends the headers it was given.',
        kind: 'code',
        source: 'file-mono/workspaces/direct/README.md',
        result: 'the same code uploads to S3, GCS, Azure or a folder behind the service',
        code: `// workshop-app/src/upload-video.ts
import type { DirectUploadLink } from '@leyyo/file-types';

const asked = await api.post<DirectUploadLink>('/repairs/rv-77/videos', { name: file.name, mediaType: file.type, sizeBytes: file.size });
await fetch(asked.url, { method: 'PUT', headers: asked.headers, body: file }); // the bytes go to the bucket
const lookup = await api.post(\`/repairs/rv-77/videos/\${asked.uploadId}/complete\`, {}); // checked and recorded`,
      },
    ],
    nest: 'The AWS SDK’s `getSignedUrl` in a controller, a completion endpoint of your own, nothing checked of the declaration before signing, the object trusted at the end, and any caller who learns the key can complete it.',
  },
  {
    id: 'link',
    principles: ['defense-in-depth'],
    level: 'scale',
    label: 'What the link binds, per storage',
    summary:
      'The link binds the media type of the declaration and, where the driver can (`canBindSize` of the bucket), the declared size exactly (`contentLengthBytes` of `signUrl`, bucket 2.0.21): the storage refuses a body of another size or type before it keeps a byte. `DirectUploadLink.headers` holds every header the upload must send, as it is: `Content-Type` always, `x-goog-content-length-range: n,n` on GCS, `x-ms-blob-type: BlockBlob` on Azure, read from `bucket.tech`, so a client never needs to know which storage it talks to. S3 and its vendors (MinIO, Garage and SeaweedFS checked), GCS and the file-system and SFTP buckets bind the size. Azure cannot: a SAS signs no request header (`canBindSize` is `false`), so there the link binds neither the size nor the media type, and the completion is the only check; it refuses and deletes an object over `maxSizeBytes` or against the declared rules, as it does on every driver. Why the size is checked again at the completion everywhere: a link is a promise of the storage, and the completion is the service’s own look at what arrived. `DirectUploadHost` checks at the start that every route’s bucket signs links (`hasLinks`, else `leyyo.file.direct.no-links`) and that its hook is attached; a test calls `directUploads.check()`.',
    examples: [],
    nest: 'Each SDK signs its own way; the headers a browser must send are found out per storage.',
  },
  {
    id: 'stateless',
    level: 'scale',
    label: 'Nothing kept between the calls, and the `incoming/` folder',
    summary:
      'Nothing is written between the two calls: no store, no sweep. The upload id is 24 random bytes (192 bits, base64url) and the declared name; the object waits under `{incomingPrefix}{SHA-256 of the owner, 22 characters}/{id}` (`incoming/` by default, `DIRECT_INCOMING_PREFIX`). So another caller’s completion finds nothing (404 `DirectUploadNotFoundError`, never 403, so an id is never confirmed to a stranger), and a forged id finds nothing either. The owner is the caller’s `sub` claim by default (`owner(ctx)` replaces it). The move leaves a marker beside the sent object (`{incomingPrefix}{hash of the owner}/{id}.done`), written before the copy to the key. A completion repeated after a lost answer needs that marker in the caller’s own folder, then finds the file already under its key and gets the same lookup, since the id is the idempotency key of `save` (file-e115); another caller who knows the id gets 404, whatever `keyOf` gives (since 0.1.7; before, the repeat read the key alone, and the default `files/{id}` holds no owner, so a stranger with the id took the file). The repeat works while the marker lives, as long as the lifecycle rule below keeps it. Uploads never completed, the markers of the moves and a checked copy left by a crash stay under `incoming/`: give the bucket a lifecycle rule that removes objects under that prefix after a day. Why stateless: a store of pending uploads would need a database, a sweep and a cleanup on every pod for what the key itself can carry. The trade-off is that cleanup lives in the storage’s lifecycle rule, which the service cannot set for you.',
    examples: [
      {
        id: 'direct-lifecycle',
        title: 'The lifecycle rule of the media bucket',
        intro:
          'Set once, by whoever owns the bucket: uploads nobody completed are gone after a day.',
        kind: 'code',
        source: 'file-mono/workspaces/direct/README.md',
        result:
          'objects under incoming/ older than a day are removed by S3; finished files under files/ are not touched',
        code: `// infra/media-bucket.lifecycle.json (aws s3api put-bucket-lifecycle-configuration)
{
  "Rules": [
    {
      "ID": "abandoned-direct-uploads",
      "Filter": { "Prefix": "incoming/" },
      "Status": "Enabled",
      "Expiration": { "Days": 1 }
    }
  ]
}`,
      },
    ],
    nest: 'A table of pending uploads and a cron job that removes the old ones, written by hand.',
  },
  {
    id: 'options',
    level: 'extend',
    label: 'The options of `@DirectUpload`',
    summary:
      "`path` (`''`): `POST <path>` and `POST <path>/:uploadId/complete`. `bucket` (`main`): the bucket, which must sign links. `hook` (none): the file hook the files are saved through; without one the handler gets the key in the bucket. `maxSizeBytes` (1 GiB, `DIRECT_MAX_SIZE_BYTES`): the largest file, declared and sent. `rules`: the `declared` and `content` classes, as `@ChunkedUpload` takes them (the validators of the file uploads page). `linkTtlSeconds` (900, `DIRECT_LINK_TTL_SECONDS`): how long a link works. `incomingPrefix` (`incoming/`): where sent objects wait. `keyOf` (`files/{id}`): the key of the finished file, from `DirectUploadInfo` (`uploadId`, `name`, `owner`), the same for the same upload. `owner` (the `sub` claim): who the caller is; only they complete what they signed. `ruleId`: passed to `save` of the hook. `probe` (`{}`): options of `fileProber.check` (a scanner, ffprobe). Wrong options are the developer error `leyyo.file.direct.invalid-option`. The errors of the routes have their texts in `assets/i18n/en.json` and are translated like every error.",
    examples: [],
    nest: 'Options of your own code.',
  },
];
