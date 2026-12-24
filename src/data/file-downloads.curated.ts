/**
 * The file downloads page (`/file-downloads/`): the file hook of `@leyyo/file`, the shared types of
 * `@leyyo/file-types`, and `@leyyo/file-download` with `@leyyo/file-xlsx` of leyyo/file-mono. The
 * hook and its wiring, the types a front end shares, the names files are sent under, one file with
 * ranges and entity tags, a redirect to a signed link or a stream, `checkContent`, many files as
 * one zip, exports to CSV and XLSX. The runnable examples use the in-memory server, the memory
 * file hook (`FileHookMemory`) and the memory bucket, all hidden (`npm run examples:generate
 * file-downloads`, `isolate`, outputs in `file-downloads.generated.json`); no example prints a
 * file id or an entity tag, which the memory hook makes at random.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The hidden imports of the in-memory server and the memory file hook. */
const HARNESS = `// hide-start
import { Readable } from 'node:stream';
import { HttpServerHost } from '@leyyo/server';
import { fileHooks } from '@leyyo/file';
import { FileHookMemory } from '@leyyo/file/testing';
import { testKit } from '@leyyo/test';
// hide-end`;

/** A hidden helper: a request of a browser to the in-memory server of `app`. */
const REQUEST = `const request = (line: string, sent: Record<string, unknown> = {}) => app.inject({ method: line.split(' ')[0], path: line.split(' ')[1], ...sent } as never); // hide`;

export const FILE_DOWNLOADS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'hook',
    principles: ['separation-of-concerns'],
    level: 'build',
    label: 'The file hook: files live in your file service',
    summary:
      'Leyyo keeps no file records of its own. Where a file’s bytes live, who may read it, its links (public, signed, revoked), listing and filtering files, and when a `newly` file nobody claimed expires: all of that is the company’s file service. `@leyyo/file` defines the port to it, `FileHook`, which the service’s SDK extends and the application attaches; Leyyo calls it. Required: `lookups(ids)` (many ids in one call; `lookup(id)` over it), `save(content, input)` (a new `newly` file from a stream, with `name`, `mimeType`, `sizeBytes`, `ruleId`, `idempotencyKey` and `location`), `claim({ owner, files })`, `release({ owner, files? })` (without `files`: every file of the owner) and `delete(ids)`. An owner is `{ urn, id }`: the entity’s FQN with its isolation values (`velo.fleet.Bike:velo-istanbul`) and the record’s id. Optional, each behind a flag a caller checks first: `info(id)` and `exists(id)` (`hasInfo`), `content(id, range?)` for downloads through the service (`hasContent`), `replace(id, content, { version })` (`hasReplace`). A flag is true only when the hook overrides the method, so it can never lie; calling one the hook lacks is the developer error `leyyo.file.hook.unsupported`. Every call may come again: `claim`, `release` and `delete` are idempotent, and `save` with the same `idempotencyKey` answers the same file. The errors an SDK throws are `FileNotFoundError` (404) and `FileVersionConflictError` (409). `AcmeFileHook.create(name?)` returns a `FileHookSetup`; `.attach()` adds the hook to `fileHooks`, a pool by name with `main` as the default (`get`, `find`, `list`); a setup left without `.attach()` is attached at bootstrap by `FileHookHost`, which opens every hook and closes them at shutdown. A hook attached later (inside a ready hook, or while the application runs) is opened as it is attached: inside the start a hook that cannot open stops the start at verify; once the application runs its failure is logged as an error, never thrown into the `.attach()` that added it, and `await fileHooks.opened()` waits for one attached a moment ago. Only the application attaches a hook. Why a port and not a file table of our own: every company that has a file service already decided where files live and who reads them; a second copy of that in each service would drift. The names (claim, release, `ruleId`, `idempotencyKey`) follow the SDK of such a service, so the SDK implements the hook as it is. `FileHookMemory` of `@leyyo/file/testing` is for tests only: it keeps the files and every call (`calls`), has every optional method, deletes a file once its last owner released it, and `expireNewly()` plays the service’s expiry.',
    examples: [
      {
        id: 'file-hook',
        title: 'The SDK of Velo’s file service, as a file hook',
        intro:
          'Velo already runs a file service with its own SDK. The platform team adds one class to that SDK, and every service that installs it gets uploads, downloads and records that keep files without a line of file code. The application only attaches it.',
        kind: 'code',
        source: 'file-mono/workspaces/base/README.md; file-mono/docs/design.md ("The file hook")',
        result:
          'every chunked or direct upload saves through it, every entity with a @FileRelation field claims and releases through it, and @FileDownload reads lookups (and bytes, with hasContent) through it',
        code: `// packages/velo-files-sdk/src/velo-file-hook.ts
import { FileHook, FileHookSetup, type FileClaim, type FileContent, type FileLookup, type FileRange, type FileRelease, type FileSaveInput } from '@leyyo/file';

export class VeloFileHook extends FileHook {
  static create(name?: string): FileHookSetup<VeloFileHook> {
    return new FileHookSetup(name, (n) => new VeloFileHook(n));
  }
  lookups(ids: readonly string[]): Promise<FileLookup[]> {
    return this.api.post('/files/lookups', { ids }); // one call for a whole page of records
  }
  save(content: FileContent, input: FileSaveInput): Promise<FileLookup> {
    return this.api.upload(content, input); // a newly file; the same idempotencyKey gives the same file
  }
  claim(input: FileClaim): Promise<void> {
    return this.api.post('/files/claim', input); // a record keeps the files
  }
  release(input: FileRelease): Promise<void> {
    return this.api.post('/files/release', input); // without files: everything the owner kept
  }
  delete(ids: readonly string[]): Promise<void> {
    return this.api.post('/files/delete', { ids });
  }
  // optional: overriding it turns hasContent on, so downloads can stream through the service
  override content(id: string, range?: FileRange): Promise<FileContent> {
    return this.api.stream(\`/files/\${id}/content\`, range);
  }
}

// src/main.ts of a service
VeloFileHook.create().attach(); // main`,
      },
    ],
    nest: 'Nothing built in: the upload controller, the service that saves a record and every read call the file service’s SDK by hand, each in its own way.',
  },
  {
    id: 'types',
    level: 'build',
    label: 'The shapes a front end shares: `@leyyo/file-types`',
    summary:
      "`@leyyo/file-types` holds types only, no runtime code, for Node.js and front ends alike (`x-js-component`), under the FQNs `leyyo.file.*`. `FileRef` is a file as an entity keeps it: `{ id }` (a `BaseRef` of `@leyyo/entity-types`). `FileLookup` is a file as a read or an upload gives it: `id`, `name`, `mimeType`, `sizeBytes`, `url` and `thumbUrl?` (a `DisplayLookup`). `FileWrap<E>` is a file with the values of its use in one record, `{ lookup: FileLookup, custom?: E }` (a `LookupWrap`), and `FileRefWrap<E>` its stored form, `{ lookup: FileRef, custom?: E }`. A field of the file itself extends the lookup (`interface ImageLookup extends FileLookup { width: number }`); a field of its use in one record goes into `custom`. The `url` of a lookup is the link the service made (public, signed or behind its own checks); Leyyo never makes or keeps one. `DirectUploadRequest` (`{ name, mediaType, sizeBytes }`) and `DirectUploadLink` (`{ uploadId, url, method: 'PUT', headers, expiresAt }`) are the two bodies of a direct upload (the direct uploads page). Why a package of its own: the front end shows the same `FileLookup` the service sends, with no copy of the shape on either side.",
    examples: [
      {
        id: 'file-types',
        title: 'The bike form of the fleet app',
        intro:
          'The Angular fleet app reads a bike, shows its photo and its manual with a caption, and sends back what it got.',
        kind: 'code',
        source: 'file-mono/workspaces/types/README.md',
        result:
          'the app shows lookup.name and lookup.url, and sends back the lookup (or only { id }) when it saves the bike',
        code: `// fleet-app/src/app/bikes/bike-view.ts
import type { FileLookup, FileRef, FileWrap } from '@leyyo/file-types';

// a field of the file itself extends the lookup
interface PhotoLookup extends FileLookup {
  width: number;
}

export interface BikeView {
  cover?: PhotoLookup; // a read gives the lookup; a write may send it back as it is
  manual?: FileWrap<{ caption: string }>; // the caption belongs to this bike, not to the file
}

const keep: FileRef = { id: 'f-7d21' }; // what the bike stores`,
      },
    ],
    nest: 'A DTO of the file per service and per front end, copied by hand.',
  },
  {
    id: 'names',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'The name a file arrives under',
    summary:
      'A download is named by the first name that is given and survives cleaning: the decorator’s `fileName`, the name the handler returned, the `FileLookup`’s `name`, else `{service}-{yyyyMMdd-HHmmss}.{ext}` in UTC, where the service is the application’s package name without its scope (`download` without one). Never the framework’s `download` or `unknown.xlsx`. Cleaning drops path parts, C0 and C1 control characters, the bidirectional marks (`U+202E` makes `fdp.exe` look like `exe.pdf`) and leading dots, and cuts at 200 characters (`FILE_NAME_MAX_LENGTH`) with the extension kept. The extension comes from the media type: it is added when the name has none or an unknown one, and put in place of one of another type, since a name that says PDF over PNG bytes misleads both the user and the OS; `application/octet-stream` keeps the name as it is. `fileNames` (`of`, `clean`, `made`, `withExtension`, `unique`) and `mediaTypes` (`extensionOf`, `extensionsOf`, `typeOf`, `baseOf`, `isInlineSafe`, `hasSignature`) are one table in `@leyyo/file`, so downloads, zips and direct uploads name files with the same code. `isInlineSafe` is true only for raster images and PDF: SVG, HTML and text are sent as attachments, so a user’s file is never a page of the service.',
    examples: [
      {
        id: 'file-names',
        title: 'Invoices, renamed reports and a name that hides an .exe',
        intro:
          'Support asked why the invoice of order 42 arrived as `download`, why a report saved as PNG kept its `.pdf` name, and whether a file name with a right-to-left mark can trick a rider. The same table answers all three. The service here is `@velo/rentals`.',
        kind: 'run',
        logs: false,
        source: 'file-mono/workspaces/base/README.md ("Media types and file names")',
        code: `// src/billing/invoice-name.ts
import { fileNames, mediaTypes } from '@leyyo/file';

// the handler gave a name: the extension comes from the media type
const invoice = fileNames.of({ handler: 'invoice-42', mediaType: 'application/pdf' });
out('invoice', invoice);

// a name that says PDF over PNG bytes is corrected, not kept
const report = fileNames.of({ handler: 'damage-report.pdf', mediaType: 'image/png' });
out('report', report);

// nobody gave a name: the service and the time, in UTC
const made = fileNames.of({ mediaType: 'text/csv', now: new Date('2026-11-27T14:30:05Z') });
out('made', made);

// a path and a right-to-left mark are cleaned away
const sneaky = fileNames.clean('../../\\u202Efdp.exe');
out('sneaky', sneaky);

// SVG is never shown inline: it can carry a script
const svgInline = mediaTypes.isInlineSafe('image/svg+xml');
out('svgInline', svgInline);`,
      },
    ],
    nest: '`StreamableFile` takes a `Content-Disposition` you write; the name, its cleaning and `inline` or `attachment` are each team’s own code.',
  },
  {
    id: 'download',
    principles: ['single-source'],
    level: 'build',
    label: 'One file: ranges, 304 and `If-Range`',
    summary:
      '`@FileDownload(options)` of `@leyyo/file-download` on a route method answers the file the handler names: a string or `{ key, name? }` is a key of a bucket (`bucket`, `main` by default; `@leyyo/bucket` is an optional peer), `{ id, name? }` a file of the file hook (`hook`, `main` by default), so a `FileRef` or a `FileLookup` is returned as it is. The route’s own decorators give the path and the security, which runs first. The file is found and every header set before a byte is sent (`lookups` in one call per hook, `stat` per key), so a missing file is 404 (`DownloadNotFoundError`) before the first byte; the bytes are opened only then (`content(id, range)` of the hook, `get` of the bucket) and streamed with back pressure, never held whole in memory. The answer carries `Content-Type`, `Content-Disposition` (non-ASCII names as `filename*`, RFC 6266), `X-Content-Type-Options: nosniff`, `Cache-Control` (`private, no-cache`, `DOWNLOAD_CACHE_CONTROL`), `ETag`, `Content-Length` and `Accept-Ranges: bytes`. `Range: bytes=a-b`, `a-` and `-n` answer 206 with `Content-Range`; a range past the end is 416 (`FileRangeError` of `@leyyo/server`, `Content-Range: bytes */size`); several ranges, another unit or a header that does not parse answer the whole file, which RFC 9110 allows, instead of `multipart/byteranges`, which download managers and players rarely ask for. `If-None-Match` is compared weakly and answers 304; `If-Range` is compared strongly, so a range with the tag of an older version answers the whole new file and a resumed download never mixes two versions (file-e113). The `ETag` of a bucket key is the storage’s; of a file of the hook a hash of its id, its version (when the hook has `info`) or else its size, and its media type, so a tag never outlives the content. `HEAD` sends the head only, and a client that goes away stops the read. Options: `fileName` (fixed, or from the result and the input), `mediaType`, `disposition` (`auto`, `inline`, `attachment`), `mode`, `hook`, `bucket`, `cacheControl`, `checkContent`. It needs a server of `@leyyo/server` 2.0.42 or later, which answers bytes as a stream (the HTTP server page). Why one decorator for a key and a file of the hook: the handler says which file, the decorator does what every download needs, and a test of the handler is a test of a plain method.',
    examples: [
      {
        id: 'file-download',
        title: 'The repair video that resumes and seeks',
        intro:
          'The workshop app plays the 300 MB video of a repair, and a customer downloads it over a train’s Wi-Fi. The player asks for ranges, the browser asks whether its copy is still good, and a download cut halfway goes on from where it stopped. The handler only says which file. The memory file hook stands for the file service; `request` stands for the browser (both hidden).',
        kind: 'run',
        logs: false,
        source:
          'file-mono/docs/use-cases.md (file-u109, file-e113); file-mono/workspaces/download/README.md',
        code: `// src/repairs/repair-video.controller.ts
import { Field, Input } from '@leyyo/core';
import { Get, Path } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { FileDownload } from '@leyyo/file-download';
import type { FileRef } from '@leyyo/file-types';
${HARNESS}

class RepairRef {
  @Path()
  @Field('leyyo.core.PlainText')
  repairId!: string;
}

@Controller({ path: '/repairs' })
@Public() // open on purpose for this page; a real route has its security
class RepairVideoController {
  @Get('/:repairId/video')
  @Input(RepairRef)
  @FileDownload({ mode: 'stream', fileName: (_r: FileRef, i: RepairRef) => \`repair-\${i.repairId}\` })
  async video(input: RepairRef): Promise<FileRef> {
    return (await this.repairs.get(input.repairId)).video; // { id } of the file service
  }
  // hide-start
  repairs = { get: async (_id: string) => ({ video: { id: video.id } }) };
  // hide-end
}

// hide-start
const files = FileHookMemory.create().attach();
const video = await files.save(Readable.from([Buffer.from('0123456789')]), { name: 'IMG_2041.MOV', mimeType: 'video/mp4' });
const app = await testKit.app({ classes: [RepairVideoController, HttpServerHost] });
// hide-end
${REQUEST}
const whole = await request('GET /repairs/rv-77/video');
out('whole.status', whole.status);
out('Content-Disposition', whole.headers['Content-Disposition']);

// the player seeks
const seek = await request('GET /repairs/rv-77/video', { headers: { range: 'bytes=2-5' } });
out('seek.status', seek.status);
out('Content-Range', seek.headers['Content-Range']);

// the browser still has this version
const again = await request('GET /repairs/rv-77/video', { headers: { 'if-none-match': whole.headers['ETag'] } });
out('again.status', again.status);

// a resume with the tag of an older version gets the whole new file, never a mix
const resumed = await request('GET /repairs/rv-77/video', { headers: { range: 'bytes=6-', 'if-range': '"an-older-version"' } });
out('resumed.status', resumed.status);
await app.stop(); // hide`,
      },
    ],
    nest: '`StreamableFile` around a `Readable`; ranges, `If-None-Match` and 304, `If-Range`, `Content-Range` and 416 are written by hand, or left to `express.static`, which serves a folder, not a storage or a file service.',
  },
  {
    id: 'redirect',
    principles: ['defense-in-depth'],
    level: 'scale',
    label: 'A redirect to the storage, or the bytes through the service; `checkContent`',
    summary:
      "By default (`mode: 'redirect'`) a file whose lookup carries a signed HTTP(S) `url` answers 302 to it, so the bytes go from the storage to the client and never through a pod. `mode: 'stream'` sends them through the service: for a link that must not leave the network, or a storage the client cannot reach; it needs a hook with `content` (`hasContent`, else the developer error `leyyo.file.download.no-content`). A `url` of another scheme is streamed. `checkContent: true` reads up to 512 KiB of the start (a second read, also for a range) with `@leyyo/file-probe` and compares what the bytes are with the stored type: a type the prober recognizes must be the stored one, and a stored type that has magic bytes must have them. A mismatch is 409 `DownloadContentMismatchError`, since the stored file is wrong, not the request (file-d116). It is off by default: the probe at the upload is the first line (since `@leyyo/file-chunked` 0.2.5 and `@leyyo/file-direct` 0.1.7 a file is stored with the type its content shows, and a declared type the content contradicts is refused with 422 `FileTypeMismatchError`, so what the hook keeps is what the bytes are), and this second read costs a request to the storage per download. Turn it on for files that came in another way: an import, a bucket filled by hand, an upload older than those versions. `@leyyo/file-probe` must be installed for it (`leyyo.file.download.probe-missing`).",
    examples: [
      {
        id: 'file-download-redirect',
        title: 'Invoices from the CDN, and a “PNG” that was a web page',
        intro:
          'Invoices are PDFs in the file service, whose lookups carry signed CDN links: the browser should fetch them from the CDN, not through the billing pods. Damage photos are streamed and checked, because last month a “photo” turned out to be an HTML page with a script. `CdnFileHook` stands for a file service whose lookups carry signed links, `request` for the browser (both hidden).',
        kind: 'run',
        logs: false,
        source: 'file-mono/docs/design.md (downloads); file-mono/docs/use-cases.md (file-d116)',
        code: `// src/billing/invoice.controller.ts
import { Get } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { FileDownload } from '@leyyo/file-download';
import type { FileRef } from '@leyyo/file-types';
${HARNESS}
// hide-start
import { FileHookSetup, type FileLookup } from '@leyyo/file';
class CdnFileHook extends FileHookMemory {
  static createCdn(): FileHookSetup<CdnFileHook> {
    return new FileHookSetup('cdn', (n) => new CdnFileHook(n));
  }
  override async lookups(ids: readonly string[]): Promise<FileLookup[]> {
    return (await super.lookups(ids)).map((p) => ({ ...p, url: 'https://cdn.velo.example/f/42?sig=…' }));
  }
}
const files = FileHookMemory.create().attach();
const cdn = CdnFileHook.createCdn().attach();
const invoiceFile = await cdn.save(Readable.from([Buffer.from('%PDF-1.7')]), { name: 'invoice-42.pdf', mimeType: 'application/pdf' });
const photoFile = await files.save(Readable.from([Buffer.from('<html><script>steal()</script></html>')]), { name: 'scratch.png', mimeType: 'image/png' });
// hide-end

@Controller({ path: '/orders' })
@Public() // open on purpose for this page
class InvoiceController {
  @Get('/42/invoice')
  @FileDownload({ hook: 'cdn' }) // redirect by default: the CDN sends the bytes
  invoice(): FileRef {
    return { id: invoiceFile.id }; // hide
  }

  @Get('/42/damage-photo')
  @FileDownload({ mode: 'stream', checkContent: true }) // through the service, the first bytes checked
  photo(): FileRef {
    return { id: photoFile.id }; // hide
  }
}

const app = await testKit.app({ classes: [InvoiceController, HttpServerHost] }); // hide
${REQUEST}
const invoice = await request('GET /orders/42/invoice');
out('invoice.status', invoice.status);
out('Location', invoice.headers['Location']);

const photo = await request('GET /orders/42/damage-photo');
out('photo.status', photo.status);
out('error', (photo.body as { name: string }).name);
await app.stop(); // hide`,
      },
    ],
    nest: 'A redirect or a stream decided per controller; nothing compares the stored type with the bytes.',
  },
  {
    id: 'zip',
    level: 'scale',
    label: 'Many files as one zip, streamed',
    summary:
      "A handler of `@FileDownload` that returns a list answers one zip (`application/zip`, an attachment, `Cache-Control: private, no-store`). Every file is found first, so a missing one is 404 before the first byte; then the entries stream one after the other, and the content of an entry is opened only when the archive reaches it. Names follow the rule above per file and are made unique without case (`IMG_0001.jpg`, `IMG_0001 (2).jpg`), so the archive unpacks the same on macOS and Windows (file-e114). The archive is written by `zipWriter`, about 300 lines of this package with no dependency: entries are stored, not compressed, since images, video, PDF and office files are compressed already and deflate would spend CPU for a few percent; UTF-8 names; CRC-32 of `node:zlib` (Node.js 22.2 or later); data descriptors, so an entry is written as it is read; ZIP64 only where needed (an entry of unknown size or over 4 GiB, an archive past 4 GiB or 65,535 entries), so an archive of plain entries stays readable by old tools; `zip64: 'never'` refuses what would need it. An entry whose content is not of the size the service told fails the archive (`ZipEntrySizeError`): the head is gone, so the stream ends and the client sees a broken download rather than a wrong file. `zipWriter.write(entries)` answers an `AsyncIterable<Uint8Array>` for code of your own; `zipReader` of `@leyyo/file-download/testing` reads an archive back in tests. Why our own writer: `archiver` brings several packages, `yazl` is unmaintained since 2018 and `jszip` builds the archive in memory; a download archive needs only stored entries.",
    examples: [
      {
        id: 'file-download-zip',
        title: 'Every photo of a repair at once',
        intro:
          'The workshop wants the forty photos of a repair in one click, and two phones named their photos `IMG_0001.jpg`. The handler returns the list it keeps; the archive streams with the memory of one chunk. Two photos stand for the forty here; `entriesOf` reads the archive back as an unzip tool would (hidden, with the file service and the browser).',
        kind: 'run',
        logs: false,
        source: 'file-mono/docs/use-cases.md (file-u110, file-e114)',
        code: `// src/repairs/repair-photos.controller.ts
import { Get } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { FileDownload } from '@leyyo/file-download';
import type { FileRef } from '@leyyo/file-types';
${HARNESS}
// hide-start
import { zipReader } from '@leyyo/file-download/testing';
const files = FileHookMemory.create().attach();
const photos = await Promise.all([
  files.save(Readable.from([Buffer.from('jpeg 1')]), { name: 'IMG_0001.jpg', mimeType: 'image/jpeg' }),
  files.save(Readable.from([Buffer.from('jpeg 2')]), { name: 'img_0001.JPG', mimeType: 'image/jpeg' }),
]);
const entriesOf = async (body: unknown) => (await zipReader.read(Buffer.from(body as Uint8Array))).map((e) => e.name);
// hide-end

@Controller({ path: '/repairs' })
@Public() // open on purpose for this page
class RepairPhotosController {
  @Get('/rv-77/photos')
  @FileDownload({ mode: 'stream', fileName: 'repair-rv-77-photos' })
  photos(): FileRef[] {
    return photos.map((p) => ({ id: p.id })); // what the repair record keeps
  }
}

const app = await testKit.app({ classes: [RepairPhotosController, HttpServerHost] }); // hide
${REQUEST}
const zip = await request('GET /repairs/rv-77/photos');
out('Content-Disposition', zip.headers['Content-Disposition']);
out('entries', await entriesOf(zip.body));
await app.stop(); // hide`,
      },
    ],
    nest: '`archiver` or `jszip`, wired to a `StreamableFile` by hand, with name clashes and a file failing halfway handled by your own code.',
  },
  {
    id: 'export',
    principles: ['secure-by-default'],
    level: 'build',
    label: '“Export the orders to Excel”: CSV and XLSX, row by row',
    summary:
      "`@FileExport({ columns, format, fileName })` answers a list of rows as a file, written as they are read. The handler returns the rows: an async iterable (a cursor of the database), or a list. Each column has a `key`, a `header` (fixed, or `(locale) => string`, read once per call in the caller’s language, `callLanguage.locale`, which a caller middleware sets before the rows are read) and an optional `value` (`(row) => cell`). Return the rows from a plain method: an `async *` handler’s body runs only when the first row is read, after the head of the answer was written. `CsvFormat.create({ delimiter, hasBom, isFormulaSafe, rowsPerChunk })` is the default: RFC 4180 with CRLF, a UTF-8 BOM by default (Excel reads UTF-8 only with it), dates as ISO 8601 in UTC, and a `'` before a text that starts with `=`, `+`, `-`, `@`, a tab or a carriage return, so a spreadsheet never runs a cell as a formula (`=HYPERLINK(...)`, OWASP CSV injection, file-d117); numbers are not touched. `XlsxFormat.create({ sheetName, rowsPerChunk })` of `@leyyo/file-xlsx` writes a SpreadsheetML workbook (ECMA-376) into the streamed zip, with no dependency: one sheet, the header row bold and frozen, texts as inline strings (a shared string table would grow with the rows and must be written after the sheet), cut at 32,767 characters and without the characters XML 1.0 does not allow, numbers and booleans as values, dates as date cells (`yyyy-mm-dd hh:mm:ss`, UTC), and `null`, `undefined` or a number that is not finite as empty cells. A sheet holds 1,048,576 rows with the header: past it the stream ends with `XlsxRowLimitError`, and such a list is exported as CSV; more than 16,384 columns is the developer error `leyyo.file.xlsx.too-many-columns`; a sheet name is 1 to 31 characters without `\\ / ? * [ ] :`. The name follows the rule of file names. A format of your own implements `ExportFormat`: `{ mediaType, write(headers, rows) }`. Why no spreadsheet library: the streaming writer of `exceljs` brings `archiver`, `unzipper`, `jszip` and more, and `xlsx` (SheetJS) holds the whole workbook in memory; an export needs one sheet of values. Styling, formulas and several sheets are not its aim.",
    examples: [
      {
        id: 'file-export',
        title:
          'The accountant’s export, with Turkish headers and a cell that tried to be a formula',
        intro:
          'The accountant exports the paid orders as CSV with the column headers in Turkish. One customer typed `=HYPERLINK(...)` as the note of an order; opened in a spreadsheet it would have been a link. The rows come from a plain method that returns a generator, so the head is written after the language is known. The caller middleware that sets the language and `request` (the accountant’s browser) are hidden.',
        kind: 'run',
        logs: false,
        source:
          'file-mono/docs/use-cases.md (file-u111, file-d117); file-mono/workspaces/download/README.md (exports)',
        code: `// src/orders/order-export.controller.ts
import { callLanguage } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { CsvFormat, FileExport } from '@leyyo/file-download';
${HARNESS}

interface Order {
  no: string;
  total: number;
  note: string;
}

@Controller({ path: '/orders' })
@Public() // open on purpose for this page
class OrderExportController {
  @Get('/export')
  @FileExport<Order>({
    columns: [
      { key: 'no', header: (locale) => (locale === 'tr' ? 'Sipariş No' : 'Order No') },
      { key: 'total', header: (locale) => (locale === 'tr' ? 'Tutar' : 'Total') },
      { key: 'note', header: 'Not' },
    ],
    format: CsvFormat.create({ hasBom: false }), // the BOM is on by default, for Excel
    fileName: 'orders-2026',
  })
  export(): AsyncIterable<Order> {
    callLanguage.set('tr'); // hide
    return this._paid(); // a plain method: the rows are read only as the file is written
  }

  private async *_paid(): AsyncGenerator<Order> {
    yield { no: 'A-1', total: 120.5, note: 'helmet' }; // a cursor of the database in a service
    yield { no: 'A-2', total: 80, note: '=HYPERLINK("http://evil.example")' };
  }
}

const app = await testKit.app({ classes: [OrderExportController, HttpServerHost] }); // hide
${REQUEST}
const file = await request('GET /orders/export');
out('Content-Disposition', file.headers['Content-Disposition']);
const csv = new TextDecoder().decode(file.body as Uint8Array); // what a spreadsheet opens
out('csv', csv);
await app.stop(); // hide`,
      },
      {
        id: 'file-export-xlsx',
        title: 'The same export as an Excel workbook',
        intro: 'For people who open the file in Excel: the same columns, another format.',
        kind: 'code',
        source: 'file-mono/workspaces/xlsx/README.md',
        result:
          'orders-2026.xlsx, one sheet named Orders with a bold, frozen header row; 400,000 rows are written with the memory of a few rows',
        code: `// src/orders/order-export.controller.ts
import { XlsxFormat } from '@leyyo/file-xlsx';

@Get('/export.xlsx')
@FileExport<Order>({
  columns: ORDER_COLUMNS,
  format: XlsxFormat.create({ sheetName: 'Orders' }), // past 1,048,576 rows: XlsxRowLimitError, use CSV
  fileName: 'orders-2026',
})
exportXlsx(): AsyncIterable<Order> {
  return this.orders.stream({ status: 'paid' }); // a cursor, read as the file is written
}`,
      },
    ],
    nest: '`exceljs` (its streaming `WorkbookWriter` is a separate API) or SheetJS (the whole workbook in memory) for Excel, `csv-stringify` or a hand-written CSV for the rest; the header language, the file name, CSV injection and the BOM are each team’s own code.',
  },
];
