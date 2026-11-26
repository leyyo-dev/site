/**
 * The file uploads page (`/uploads/`): `@leyyo/file-upload` (the validators of an uploaded file)
 * and `@leyyo/file-probe` (what the bytes say) of leyyo/file-mono, with the virus scan of
 * `@leyyo/scanner` where a class asks for one. The rules of the declaration and of the content,
 * the probe, `fileProber.check`, image sizes, media type lists, video durations, the flow of an
 * upload and large files. The examples run in memory: the images are headers built in the example,
 * the scanner is `ScannerMemory` of `@leyyo/scanner/testing`; no network, no clamd, no ffprobe.
 * `npm run examples:generate uploads` (`commands/examples.cjs`) runs them; their outputs go into
 * `uploads.generated.json`. A bucket that a scanning service of a cloud watches is scanned by
 * `fileProber.check` with `source.object` (`scanObject`); `ScannerMemory` stands for the service
 * there too.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each. The test kit and the stand-in drivers are hidden lines (`// hide`); edge cases and
 * misuse errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const UPLOADS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'declared',
    principles: ['fail-fast', 'secure-by-default'],
    level: 'build',
    label: 'Rules on what the client declares',
    summary:
      'An upload starts with a declaration: the file name, the media type and the size the client says it will send. `@leyyo/file-upload` gives the rules of those values, so the DTO of the start refuses a wrong upload before a byte is sent. `@IsFileName()` takes 1 to 255 characters (code points, so an emoji is one; `maxLength` changes the limit) with no `/`, `\\` or control character, and never `.` or `..`: a name that passes never leaves its folder. `@MediaTypeIn({ allow, ban })` takes lists with wildcards (`image/*`, `*/*`); a banned type fails also when it is allowed, the parameters (`; charset=utf-8`) and the case are ignored, and a value that is no media type fails on its own. Sizes and durations need no rule of their own: `@Min` and `@Max` of `@leyyo/rule-validator` on `sizeBytes` and `durationSeconds`. `IsFileName` also writes its JSON Schema (`minLength`, `maxLength` and `FILE_NAME_PATTERN`), so the OpenAPI document says the same.',
    examples: [
      {
        id: 'uploads-declared',
        title: 'A damage photo of a bike, before it is sent',
        intro:
          'The rider’s app declares the photo; the start of the upload checks the declaration.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, parseInput } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';
import { IsFileName, MediaTypeIn } from '@leyyo/file-upload';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN)
class StartDamagePhoto {
  @Field('string') @IsFileName() name!: string;
  @Field('string') @MediaTypeIn({ allow: ['image/*'], ban: ['image/svg+xml'] }) mediaType!: string;
  @Field('number') @Max(10_000_000) sizeBytes!: number;
}

const start = parseInput({ name: 'scratch-left.jpg', mediaType: 'image/jpeg', sizeBytes: 2_400_000 }, StartDamagePhoto);
out('start', start);`,
      },
      {
        id: 'uploads-declared-refused',
        title: 'A repair photo declared wrong',
        intro: 'A path for a name, an SVG in capitals with a charset, and a size over the limit.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, parseInput, ValidationError } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';
import { IsFileName, MediaTypeIn } from '@leyyo/file-upload';

const FQN = defineNamespace('velo.repairs');

@Fqn(FQN)
class StartRepairPhoto {
  @Field('string') @IsFileName() name!: string;
  @Field('string') @MediaTypeIn({ allow: ['image/*'], ban: ['image/svg+xml'] }) mediaType!: string;
  @Field('number') @Max(10_000_000) sizeBytes!: number;
}

try {
  parseInput({ name: '../../etc/passwd', mediaType: 'Image/SVG+XML; charset=utf-8', sizeBytes: 40_000_000 }, StartRepairPhoto);
} catch (e) {
  if (e instanceof ValidationError) out('problems', e.items.map((i) => i.message));
}`,
      },
    ],
    nest: '`ParseFilePipe` with `FileTypeValidator` and `MaxFileSizeValidator` checks a file Multer already received; nothing checks a declaration before the bytes come, ban lists and file names are written by hand.',
  },
  {
    id: 'probe',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'What the bytes say: the probe',
    summary:
      'What a client declares can be a lie: a `.png` that is an HTML page, a PDF named `photo.jpg`. `@leyyo/file-probe` reads what a file is from its content and never from its name or its declaration. `fileProber.mediaType(head)` takes the type from the magic bytes (`file-type`) and gives `application/octet-stream` for what it does not know, so a `.png` that is an HTML page is refused by any allow list of images; an SVG has no magic bytes (it is XML text), so it is found from its start, also after an XML declaration, comments and a doctype, and stays `image/svg+xml`. `fileProber.imageSize(head)` reads the width and height from the header (`image-size`, no native library), `{}` for what is no image it reads. `fileProber.probe(head, sizeBytes)` gives both as a `FileProbe`, the shape the rules check. `head` is the first `fileProber.headBytes` (512 KiB: a JPEG may put its size after its EXIF data), read with a range from the bucket, never the whole file.',
    examples: [
      {
        id: 'uploads-probe',
        title: 'What a damage photo really is',
        intro:
          'The end of an upload reads the first bytes of the object; here `pngHead` builds the 33 bytes of a PNG header that the bucket would give.',
        kind: 'run',
        logs: false,
        code: `import { fileProber } from '@leyyo/file-probe';

// hide-start
const pngHead = (width: number, height: number): Uint8Array => {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'latin1');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  head[24] = 8;
  head[25] = 6;
  return head;
};
// hide-end
const head = pngHead(1280, 960);
const photo = await fileProber.probe(head, 480_000);
out('photo', photo);`,
      },
      {
        id: 'uploads-probe-html',
        title: 'An invoice.png that is a web page',
        intro: 'The name says PNG; the bytes are HTML.',
        kind: 'run',
        logs: false,
        code: `import { fileProber } from '@leyyo/file-probe';

const head = new TextEncoder().encode('<!doctype html><script>steal()</script>');
const invoice = await fileProber.probe(head, head.length);
out('invoice', invoice);`,
      },
    ],
    nest: '`FileTypeValidator` reads the magic bytes of a file Multer holds (in newer versions, through `file-type`); the size of an image is read with `sharp` or `image-size` by hand.',
  },
  {
    id: 'same-rules',
    principles: ['dry', 'defense-in-depth'],
    level: 'build',
    label: 'One rule, two stages',
    summary:
      'The rules check plain values, so the same validators run twice: on what the client declares when the upload starts, and on what the probe read when it ends. A client that declared `image/png` and sent a GIF passes the first stage and fails the second, with the same message. `fileProber.check(Class, { head, sizeBytes })` reads what the rules of the class need from the content and runs them (`parseInput`): it gives the checked object or throws `ValidationError`, and nothing in it comes from what the client declared. The validators of leyyo are synchronous and see a value; reading bytes is asynchronous, so the probe is the step before the pipeline, never a validator.',
    examples: [
      {
        id: 'uploads-same-rules',
        title: 'The photo that was declared, and the bytes that came',
        intro:
          'One class of rules for the content; `pngHead` stands for the head read from the bucket, as above.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';
import { ImageDimensions, MediaTypeIn } from '@leyyo/file-upload';
import { fileProber } from '@leyyo/file-probe';

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN)
@ImageDimensions({ minWidth: 640, maxWidth: 4096, maxPixels: 12_000_000 })
class DamagePhotoContent {
  @Field('string') @MediaTypeIn({ allow: ['image/png', 'image/jpeg', 'image/webp'] }) mediaType!: string;
  @Field('number') @Max(10_000_000) sizeBytes!: number;
  @Field('number | undefined') width: number | undefined;
  @Field('number | undefined') height: number | undefined;
}

// hide-start
const pngHead = (width: number, height: number): Uint8Array => {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'latin1');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return head;
};
// hide-end
const photo = await fileProber.check<DamagePhotoContent>(DamagePhotoContent, { head: pngHead(1280, 960), sizeBytes: 480_000 });
out('photo', photo);`,
      },
      {
        id: 'uploads-same-rules-gif',
        title: 'Declared a PNG, sent a GIF',
        intro: 'The declaration passed when the upload started; the bytes do not.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, ValidationError } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';
import { ImageDimensions, MediaTypeIn } from '@leyyo/file-upload';
import { fileProber } from '@leyyo/file-probe';

const FQN = defineNamespace('velo.returns');

@Fqn(FQN)
@ImageDimensions({ minWidth: 640, maxWidth: 4096, maxPixels: 12_000_000 })
class ReturnPhotoContent {
  @Field('string') @MediaTypeIn({ allow: ['image/png', 'image/jpeg', 'image/webp'] }) mediaType!: string;
  @Field('number') @Max(10_000_000) sizeBytes!: number;
  @Field('number | undefined') width: number | undefined;
  @Field('number | undefined') height: number | undefined;
}

const head = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([0x80, 0x02, 0xe0, 0x01, 0, 0, 0])]); // 640 x 480
try {
  await fileProber.check<ReturnPhotoContent>(ReturnPhotoContent, { head, sizeBytes: 52_000 });
} catch (e) {
  if (e instanceof ValidationError) out('problems', e.items.map((i) => i.message));
}`,
      },
      {
        id: 'uploads-same-rules-small',
        title: 'A PNG of 64 x 64',
        intro:
          'The right type, too small for a parking photo: the rule of the class names its limit.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, ValidationError } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';
import { ImageDimensions, MediaTypeIn } from '@leyyo/file-upload';
import { fileProber } from '@leyyo/file-probe';

const FQN = defineNamespace('velo.parking');

@Fqn(FQN)
@ImageDimensions({ minWidth: 640, maxWidth: 4096, maxPixels: 12_000_000 })
class ParkingPhotoContent {
  @Field('string') @MediaTypeIn({ allow: ['image/png', 'image/jpeg', 'image/webp'] }) mediaType!: string;
  @Field('number') @Max(10_000_000) sizeBytes!: number;
  @Field('number | undefined') width: number | undefined;
  @Field('number | undefined') height: number | undefined;
}

// hide-start
const pngHead = (width: number, height: number): Uint8Array => {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'latin1');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  return head;
};
// hide-end
try {
  await fileProber.check<ParkingPhotoContent>(ParkingPhotoContent, { head: pngHead(64, 64), sizeBytes: 3_000 });
} catch (e) {
  if (e instanceof ValidationError) {
    const [problem] = e.items;
    out('message', problem?.message);
    out('limit', problem?.params['limit']);
    out('actual', problem?.params['actual']);
  }
}`,
      },
    ],
    nest: 'Two sets of checks: class-validator rules on the DTO of the start, then the validators of `ParseFilePipe` on the file; a rule changed in one is forgotten in the other.',
  },
  {
    id: 'images',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Image sizes and ratios',
    summary:
      '`@ImageDimensions({ ... })` checks `{ width, height }` in pixels: on a field of that shape, or on a class with those fields (the class of the content). `width` and `height` are exact, `minWidth`, `maxWidth`, `minHeight`, `maxHeight` bound them, `maxPixels` bounds width times height (a 20000 x 20000 image is small on disk and huge in memory), and `ratio` (width divided by height, `1` for square) is checked with `ratioTolerance`, relative, 1% by default (`RATIO_TOLERANCE`). The first limit that fails is reported with its `limit` and the `actual` value, with a message of its own (`ImageDimensions#max-width`, `#ratio`, ...), on a field and on a class alike (on a class since `@leyyo/core` 2.0.97; before it, the general `Must be an image size`). For the avatar rule `{ ratio: 1, minWidth: 128, maxPixels: 4_000_000 }`: 96 x 96 fails with `Width must be at least 128 pixels` (`limit` 128, `actual` 96), 3000 x 3000 with `Must have at most 4000000 pixels` (`actual` 9000000). A limit whose size is missing fails: content whose size could not be read (`{}`) never passes a rule that asks for one, and its violation has no `actual`. Wrong options fail where the decorator is written, as the developer error `leyyo.rule.invalid-option` with the rule, the option and what it expects: a size that is not a whole number above 0, a `ratioTolerance` without a `ratio` or outside 0 to 1, a minimum above its maximum, no limit at all.',
    examples: [
      {
        id: 'uploads-images',
        title: 'A square avatar for a rider',
        intro: 'A size field with its own rule; 512 x 510 is square within the 1% tolerance.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, parseInput } from '@leyyo/core';
import { ImageDimensions } from '@leyyo/file-upload';

const FQN = defineNamespace('velo.riders');

@Fqn(FQN)
class AvatarSize {
  @Field('unknown') @ImageDimensions({ ratio: 1, minWidth: 128, maxPixels: 4_000_000 }) size: unknown;
}

const avatar = parseInput({ size: { width: 512, height: 510 } }, AvatarSize);
out('avatar', avatar);`,
      },
      {
        id: 'uploads-images-ratio',
        title: 'An avatar that is not square',
        intro: 'The violation carries the limit and the value it found.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, parseInput, ValidationError } from '@leyyo/core';
import { ImageDimensions } from '@leyyo/file-upload';

const FQN = defineNamespace('velo.profiles');

@Fqn(FQN)
class ProfilePhotoSize {
  @Field('unknown') @ImageDimensions({ ratio: 1, minWidth: 128, maxPixels: 4_000_000 }) size: unknown;
}

try {
  parseInput({ size: { width: 512, height: 480 } }, ProfilePhotoSize);
} catch (e) {
  if (e instanceof ValidationError) {
    const [problem] = e.items;
    out('message', problem?.message);
    out('limit', problem?.params['limit']);
    out('actual', problem?.params['actual']);
  }
}`,
      },
    ],
    nest: 'No such rule: the size is read with `sharp` and compared by hand in the service.',
  },
  {
    id: 'media-types',
    level: 'scale',
    label: 'Media type lists and the matcher',
    summary:
      "`@MediaTypeIn` needs at least one list that is not empty; a pattern is a media type, `type/*` or `*/*`, and anything else fails where the decorator is written (`leyyo.rule.invalid-option`). Without `allow` every type that is not banned passes: `{ ban: ['text/html', 'image/svg+xml'] }` keeps the two types that run scripts in a browser out of a bucket of attachments. An empty `allow` next to a `ban` (a list read from the config that is empty in one environment) reads the same as no `allow`, in the rule and in the matcher alike: `mediaTypeMatcher.isAllowed(type, [], ban)` passes every type that is not banned (since 2.0.1 of `@leyyo/bucket-upload`, the package’s former name; before, the matcher refused every type there while the rule let them pass). Its three messages are its variants: `MediaTypeIn` (not in `allow`, the list in `{{allowed}}`), `MediaTypeIn#banned` (with the type) and `MediaTypeIn#invalid` (no media type). `mediaTypeMatcher` is the matcher the rule uses, for code that checks lists itself: `normalize` (the type without parameters, trimmed, lower case), `isMediaType` (`image/png` is one, `image/*` is not), `isPattern` (`image/*` and `*/*` are patterns, `*/png` is none), `matches(pattern, type)` and `isAllowed(type, allow, ban)`, each normalizing the type first.",
    examples: [
      {
        id: 'uploads-media-types',
        title: 'Attachments of a support ticket',
        intro:
          'The ban list comes from the config; in one environment the allow list there is empty.',
        kind: 'run',
        logs: false,
        code: `import { mediaTypeMatcher } from '@leyyo/file-upload';

const allow: string[] = []; // ATTACHMENT_ALLOW, empty here
const ban = ['text/html', 'image/svg+xml'];

out('receipt.pdf', mediaTypeMatcher.isAllowed('application/pdf', allow, ban));
out('page.html', mediaTypeMatcher.isAllowed('text/html; charset=utf-8', allow, ban));
out('logo.svg', mediaTypeMatcher.isAllowed('image/svg+xml', allow, ban));`,
      },
      {
        id: 'uploads-media-types-normalize',
        title: 'A media type as a client writes it',
        intro: 'Parameters, blanks and capitals, as a `Content-Type` header may carry them.',
        kind: 'run',
        logs: false,
        code: `import { mediaTypeMatcher } from '@leyyo/file-upload';

const declared = ' Image/PNG; charset=utf-8 ';
out('normalized', mediaTypeMatcher.normalize(declared));
out('is an image', mediaTypeMatcher.matches('image/*', declared));`,
      },
    ],
    nest: 'A regular expression on the MIME type (`FileTypeValidator({ fileType: /image\\/(png|jpeg)/ })`); a ban list is written by hand.',
  },
  {
    id: 'check',
    principles: ['defense-in-depth', 'secure-by-default'],
    level: 'scale',
    label: 'fileProber.check: only what the rules ask for',
    summary:
      '`fileProber.check(Class, source, options?)` looks at the fields and rules of the class and reads only what they need. The media type and an image’s size are always read from `source.head` (cheap). A video’s or an audio file’s duration is read with ffprobe only when the class has a `durationSeconds` field, from `source.location`. A virus scan runs only when a field has `@IsVirusFree()` of `@leyyo/scanner`: the whole `source.content` goes to `options.scanner`: the bytes, a function giving them (`() => bucket.read(key)`; a function may return a promise since 2.0.2 of `@leyyo/bucket-probe`, the package’s former name), or a function opening a new stream of them (`() => createReadStream(path)`, read once, by one scanner). `options.scanner` is `scanners` of `@leyyo/scanner` by default (every attached scanner that scans content, merged), and the `ScanResult` is put into that field, where the validator checks it. `@leyyo/scanner` is an optional peer, loaded only when a class asks for a scan. When the source has no `content` but names the stored object, `source.object` (`ProbeObject`: `bucket`, `key`, `version?`, the storage’s own names), the scan is the verdict a scanning service has for that object (`scanObject` of the scanner, for a bucket GuardDuty or Defender watches; since 2.0.3 of `@leyyo/bucket-probe`, the package’s former name): `options.scanWait` (`{ waitMs, pollMs }`) is how long it waits for a verdict and how often it looks, one look by default, and a verdict still `pending` fails `@IsVirusFree` with "Is still being scanned for viruses" (see the flow). `content` wins when both are given. A class that asks for something the source cannot give is a developer error, never a file that passes unchecked: `leyyo.bucket.probe-content-missing` (a scan with neither `content` nor `object`), `leyyo.bucket.probe-location-missing` (a duration without `location`), `leyyo.bucket.scanner-objects-unsupported` (an `object` with an `options.scanner` that has no `scanObject`), `leyyo.bucket.scanner-missing` (a scan with no scanner given and `@leyyo/scanner` not installed). With the package installed and no scanner attached, the pool stops it with `leyyo.scanner.none-attached`; content with only scanners of stored objects attached (GuardDuty, Defender) with `leyyo.scanner.none-for-content`, and an object with only scanners of content (ClamAV) with `leyyo.scanner.none-for-objects`. Skipping `check` never lets a file pass `@IsVirusFree` either: the validator runs on an empty field and fails it (`Must be scanned for viruses`). `source.name` goes in too, for a class with a `name` field.',
    examples: [
      {
        id: 'uploads-check',
        title: 'A rental contract, scanned when it ends',
        intro:
          'The memory scanner of `@leyyo/scanner/testing` stands for clamd; it knows the EICAR test string.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { Max } from '@leyyo/rule-validator';
import { MediaTypeIn } from '@leyyo/file-upload';
import { fileProber } from '@leyyo/file-probe';
import { IsVirusFree, ScannerHost, type ScanResult } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.rentals');

@Fqn(FQN)
class ContractContent {
  @Field('string') @MediaTypeIn({ allow: ['application/pdf'] }) mediaType!: string;
  @Field('number') @Max(20_000_000) sizeBytes!: number;
  @Field('unknown') @IsVirusFree() scan!: ScanResult; // asks for a scan
}

// main.ts: ScannerClamav.configure(SCANNER_CLAMAV_CONFIG).attach();
const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide

const pdf = new TextEncoder().encode('%PDF-1.7\\nRental r-1001: b-17, 3 hours\\n');
const contract = await fileProber.check<ContractContent>(ContractContent, { head: pdf, sizeBytes: pdf.length, content: pdf });
out('contract', contract);
await app.stop(); // hide`,
      },
      {
        id: 'uploads-check-virus',
        title: 'A shop lease with a virus in it',
        intro: 'The same end of the upload; the scanner finds the EICAR test string.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, ValidationError } from '@leyyo/core';
import { MediaTypeIn } from '@leyyo/file-upload';
import { fileProber } from '@leyyo/file-probe';
import { IsVirusFree, ScannerHost, type ScanResult } from '@leyyo/scanner';
import { EICAR } from '@leyyo/scanner/testing';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const FQN = defineNamespace('velo.shops');

@Fqn(FQN)
class LeaseContent {
  @Field('string') @MediaTypeIn({ allow: ['application/pdf'] }) mediaType!: string;
  @Field('number') sizeBytes!: number;
  @Field('unknown') @IsVirusFree() scan!: ScanResult;
}

const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide

const pdf = Buffer.concat([Buffer.from('%PDF-1.7\\n'), Buffer.from(EICAR, 'latin1')]);
try {
  await fileProber.check<LeaseContent>(LeaseContent, { head: pdf, sizeBytes: pdf.length, content: pdf });
} catch (e) {
  if (e instanceof ValidationError) out('problems', e.items.map((i) => i.message));
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Each check is called by hand in the service, in its own order; nothing ties the scan to the DTO, so a path that forgets it lets the file through.',
  },
  {
    id: 'video',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Video and audio durations',
    summary:
      '`fileProber.video(source, { ffprobePath, timeoutMs })` runs ffprobe on a path or an address (a short-lived link of the bucket, so ffprobe reads only what it needs) and gives `{ durationSeconds, width, height }`, `{}` when ffprobe cannot read the file. ffprobe is not installed by the package: the image of the application brings it (`ffprobe` from `PATH` by default, 30 seconds at most). A missing command is the developer error `leyyo.bucket.ffprobe-missing`, never an empty answer; the source, which may be a signed address, never goes into an error or a log. In `fileProber.check`, the duration is read only for a class with `durationSeconds` and a file whose type is `video/*` or `audio/*`, and `@Min` / `@Max` on that field bound it.',
    examples: [
      {
        id: 'uploads-video',
        title: 'Is it a video?',
        intro:
          'The type read from the head decides whether `check` runs ffprobe at all: only for `video/*` and `audio/*`.',
        kind: 'run',
        logs: false,
        code: `import { fileProber } from '@leyyo/file-probe';

const head = Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'); // the ftyp box of an MP4
const ride = await fileProber.probe(head, 9_000_000);
out('ride', ride);`,
      },
      {
        id: 'uploads-video-server',
        title: 'With ffprobe in the image',
        intro: 'A short-lived link of the bucket as the location.',
        kind: 'code',
        code: `const location = await videos.signUrl(key, { expiresInSeconds: 120 });
const info = await fileProber.video(location); // ffprobe from PATH, 30 s at most
// { durationSeconds: 42.4, width: 1920, height: 1080 }

const video = await fileProber.check<RideVideoContent>(RideVideoContent, { head, sizeBytes, location });`,
        result:
          'A video of 42.4 seconds passes `@Max(60)`; one of 75 seconds fails with `durationSeconds: Must be at most 60`.',
      },
    ],
    nest: '`fluent-ffmpeg` or a child process written by hand; its errors, and the signed address in them, reach the log.',
  },
  {
    id: 'form-storage',
    level: 'scale',
    label: 'Where the files of a form wait: memory, a temp file, or both',
    summary:
      "A file sent in a multipart form (`@Upload() @Field('leyyo.http.HttpFile')`) is kept in memory by default. Since `@leyyo/server` 2.0.41 (server-375) the server can keep it elsewhere: `.http({ uploadStorage })` for every controller, or `@UploadStorage(...)` of `@leyyo/server` on a controller or a route. `'memory'` is the default; `'temp'` writes each file to a temp file as it is read; `{ spillBytes: 1_048_576 }` keeps a file in memory up to that size and moves it to a temp file past it, as Python’s `SpooledTemporaryFile` and formidable do. The limits (`uploadLimitBytes`, `bodyLimitBytes`) run on the stream either way. The temp files go to `SERVER_UPLOAD_TEMP_DIR` (`.http({ uploadTempDir })` wins), else `os.tmpdir()`: on Kubernetes mount an `emptyDir` volume there, which counts against the pod’s `ephemeral-storage` limit; on Lambda it is `/tmp`, and Cloud Run functions keep `/tmp` in memory. A temp file has a random name of its own (`leyyo-upload-<pid>-<random>`, never the client’s name) and mode 0600, and it is removed when the call ends: once its answer is sent, a streamed answer when it ends or is stopped, and also after an error; a form refused midway leaves none. A handler gets the same shape either way, `UploadedFile`: the `HttpFile` of `@leyyo/common-http` (`stream()`, `arrayBuffer()`) with `path` when the file is on disk, and `moveTo(destination)` to keep it after the call (a rename, or a copy across devices; a file still in memory is written, mode 0600). What a crash leaves behind is removed at the next start, once the routes are mounted: the files of a process that no longer runs, and those of this process id from before it started (a restarted container). A server without a disk (an edge runtime, `canWriteTempFiles: false`) refuses temp storage at mount for every route that takes files (`leyyo.http.upload-storage-unsupported`). A route a package adds keeps its files in memory unless it sets `uploadStorage` itself, and then releases them itself (`uploadFiles.release`). Why the cleanup is the server’s: a handler that forgets a temp file fills the pod’s disk one upload at a time. This choice is only about where the bytes wait; it checks nothing in them. The type from the magic bytes is the probe above (`fileProber`), a separate step the application runs; a check of the bytes by the server itself is not built.",
    examples: [
      {
        id: 'uploads-form-storage',
        title: 'Damage reports with photos, without holding every photo in memory',
        intro:
          'The damage form of the rider app sends a short note and up to five photos. Most photos are small, a few are straight from a 50-megapixel camera. Small ones stay in memory; large ones go to a temp file; the one the service keeps is moved out before the call ends.',
        kind: 'code',
        source: 'server-mono/workspaces/base/README.md (uploads)',
        result:
          'a 300 KB photo arrives in memory (no path), a 12 MB one in a temp file under SERVER_UPLOAD_TEMP_DIR; the moved file stays, and every other temp file is gone when the answer is sent',
        code: `// src/damage/damage-report.controller.ts
import { Field, Input, Output } from '@leyyo/core';
import { Post, Upload } from '@leyyo/common-http';
import { Controller, UploadStorage, type UploadedFile } from '@leyyo/server';

class DamageReportForm {
  @Field('leyyo.core.PlainText') note!: string;
  @Upload() @Field('leyyo.http.HttpFile') photo!: UploadedFile;
}

@Controller({ path: '/damage-reports' })
class DamageReportController {
  @Post()
  @UploadStorage({ spillBytes: 1_048_576 }) // up to 1 MiB in memory, a temp file past it
  @Input(DamageReportForm)
  @Output(DamageReportDto)
  async report(input: DamageReportForm): Promise<DamageReportDto> {
    const report = await this.reports.add(input.note);
    // keep the photo: without moveTo the temp file is removed when the call ends
    await input.photo.moveTo(\`/data/damage/\${report.id}.jpg\`);
    return report;
  }
}

// src/main.ts: the temp files go to the pod's emptyDir volume
// SERVER_UPLOAD_TEMP_DIR=/var/velo/uploads
NodeHttpProvider.create().http({ uploadLimitBytes: 52_428_800 }).attach();`,
      },
    ],
    nest: 'Multer: `memoryStorage()` or `diskStorage()` per interceptor, nothing in between; the files on disk are removed by code of your own.',
  },
  {
    id: 'flow',
    principles: ['separation-of-concerns'],
    level: 'scale',
    label: 'The flow of an upload, large files and cloud scans',
    summary:
      'The packages of this page hold rules and the probe, not an upload flow. Two flows are built on them: chunked, resumable uploads (`@ChunkedUpload`, on the chunked uploads page) and uploads straight to the bucket (`@DirectUpload`, on the direct uploads page); a flow of your own looks like this one. A common flow: the start checks the declaration and answers a signed `put` link of the bucket bound to the declared media type, so the browser sends the bytes to the storage directly; the end reads the first `fileProber.headBytes` with a range, runs `fileProber.check` and moves the object to its place or deletes it. A scan in `check` waits for the scanner inside the call: fine for a document or a photo. A large file (a video, an archive of hundreds of megabytes) is scanned after the upload, in a job of the application (a queue or a delayed job) that streams the object to `scanners.get(\'main\').scan(stream)` and marks the record; until then the file is not shown to anyone. A virus scan is never a validator (validators are synchronous) and never a leyyo hook (a hook is told what happened, it cannot stop it). When the bucket is one that GuardDuty Malware Protection for S3 or Microsoft Defender for Storage watches, no content goes to a scanner: the service scans the object in the storage once it lands, and the end of the upload gives `fileProber.check` the object instead of the content, `{ head, sizeBytes, object: { bucket, key } }` with `{ scanWait: { waitMs: 5000 } }`, with a connection of `@leyyo/scanner-aws` or `@leyyo/scanner-azure` attached. `check` asks for the service’s verdict (`scanners.scanObject`) and puts it into the `@IsVirusFree` field, which checks it: `pending` fails with "Is still being scanned for viruses", never passes as clean, and a threat with "Contains a virus". Giving such a pool the content instead stops with `leyyo.scanner.none-for-content`. A verdict that takes longer than a request can wait is no reason to delete the file: the record stays pending and the file is shown to nobody; a job of the application asks again later (`scanners.scanObject`), or the services’ events bring the verdict when it is final (`scanners.receive`, on the virus scanners page), and the file is shown once its verdict is `clean`.',
    examples: [
      {
        id: 'uploads-flow',
        title: 'Start, end, and the scan of a large file',
        intro: 'The routes of a service; the bucket and the scanner are attached in `main.ts`.',
        kind: 'code',
        code: `@Post('damage-photos/start')
async start(@Body() declared: StartDamagePhoto): Promise<{ key: string; uploadUrl: string }> {
  const key = 'damage/' + randomUUID() + '/' + declared.name; // the declaration passed its rules
  const uploadUrl = await this.photos.signUrl(key, { method: 'put', contentType: declared.mediaType, expiresInSeconds: 600 });
  return { key, uploadUrl };
}

@Post('damage-photos/end')
async end(@Body() body: EndUpload): Promise<DamagePhotoContent> {
  const { info, body: stream } = await this.photos.get(body.key, { range: { start: 0, end: fileProber.headBytes - 1 } });
  const head = await buffer(stream); // node:stream/consumers
  try {
    return await fileProber.check<DamagePhotoContent>(DamagePhotoContent, { head, sizeBytes: info.size });
  } catch (e) {
    await this.photos.delete(body.key); // a lying upload is not kept
    throw e;
  }
}

// a job of the application, for a video of 400 MB
async run(key: string): Promise<void> {
  const { body } = await this.videos.get(key);
  const result = await scanners.get('main').scan(body); // a stream goes to one scanner
  await this.rides.markScanned(key, result); // shown only when result.verdict === 'clean'
}`,
        result:
          'A wrong declaration is refused with 400 before any byte is sent; a lying upload is refused with 400 when it ends and deleted; a large file is shown once its job found it clean.',
      },
      {
        id: 'uploads-object-scan',
        title: 'The end of an upload into a bucket GuardDuty watches',
        intro:
          'The memory scanner stands for GuardDuty (`ScannerAws` in `main.ts`); a hidden line puts the licence into it as the browser uploaded it with a signed link, still being scanned. `check` gets the object, not the content; `scanWait` is milliseconds here, seconds in a service.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, ValidationError } from '@leyyo/core';
import { MediaTypeIn } from '@leyyo/file-upload';
import { fileProber } from '@leyyo/file-probe';
import { IsVirusFree, ScannerHost, type ScanResult } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { scanners } from '@leyyo/scanner'; // hide

const FQN = defineNamespace('velo.riders');

@Fqn(FQN)
class LicenceContent {
  @Field('string') @MediaTypeIn({ allow: ['application/pdf'] }) mediaType!: string;
  @Field('number') sizeBytes!: number;
  @Field('unknown') @IsVirusFree() scan!: ScanResult; // the verdict of GuardDuty
}

// main.ts: ScannerAws.configure(SCANNER_AWS_CONFIG).attach();
const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide
const pdf = new TextEncoder().encode('%PDF-1.7\\nDriving licence of rider u-7\\n');
const object = { bucket: 'velo-uploads', key: 'licences/u-7.pdf' };
(scanners.get() as ScannerMemory).putObject(object, pdf, { isPending: true }); // hide

try {
  await fileProber.check<LicenceContent>(LicenceContent, { head: pdf, sizeBytes: pdf.length, object }, { scanWait: { waitMs: 20, pollMs: 10 } });
} catch (e) {
  if (e instanceof ValidationError) out('problems', e.items.map((i) => i.message));
}
await app.stop(); // hide`,
      },
      {
        id: 'uploads-object-scan-clean',
        title: 'The licence, once GuardDuty found it clean',
        intro:
          'The job of the application asks again later; by then GuardDuty (the memory scanner, given the licence by a hidden line) has its verdict.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn } from '@leyyo/core';
import { MediaTypeIn } from '@leyyo/file-upload';
import { fileProber } from '@leyyo/file-probe';
import { IsVirusFree, ScannerHost, type ScanResult } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide
import { scanners } from '@leyyo/scanner'; // hide

const FQN = defineNamespace('velo.licences');

@Fqn(FQN)
class LicenceContent {
  @Field('string') @MediaTypeIn({ allow: ['application/pdf'] }) mediaType!: string;
  @Field('number') sizeBytes!: number;
  @Field('unknown') @IsVirusFree() scan!: ScanResult;
}

const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide
const pdf = new TextEncoder().encode('%PDF-1.7\\nDriving licence of rider u-7\\n');
const object = { bucket: 'velo-uploads', key: 'licences/u-7.pdf' };
(scanners.get() as ScannerMemory).putObject(object, pdf); // hide

const licence = await fileProber.check<LicenceContent>(LicenceContent, { head: pdf, sizeBytes: pdf.length, object }, { scanWait: { waitMs: 5000 } });
out('verdict', licence.scan.verdict);
await app.stop(); // hide`,
      },
    ],
    nest: 'Multer takes the whole file through the service, in memory or on a disk of the pod, before any check runs.',
  },
];

/** The names of the two packages. */
export const UPLOADS_MEMBERS: readonly { pkg: string; name: string; does: string }[] = [
  {
    pkg: '@leyyo/file-upload',
    name: '@IsFileName({ maxLength? })',
    does: 'a file name of 1 to `maxLength` code points (255, `FILE_NAME_MAX_LENGTH`), no `/`, `\\` or control character, never `.` or `..`; its JSON Schema uses `FILE_NAME_PATTERN`',
  },
  {
    pkg: '@leyyo/file-upload',
    name: '@MediaTypeIn({ allow?, ban? })',
    does: 'a media type that a `ban` pattern does not match and an `allow` pattern does (every type without `allow` or with an empty one); variants `#banned`, `#invalid`',
  },
  {
    pkg: '@leyyo/file-upload',
    name: '@ImageDimensions({ ... })',
    does: '`{ width, height }` on a field or a class: `width`, `height`, their minimums and maximums, `maxPixels`, `ratio` with `ratioTolerance` (`RATIO_TOLERANCE`, 0.01)',
  },
  {
    pkg: '@leyyo/file-upload',
    name: 'mediaTypeMatcher',
    does: '`normalize`, `isMediaType`, `isPattern`, `matches`, `isAllowed`: the matcher of `@MediaTypeIn` (`MediaTypeMatcher`)',
  },
  {
    pkg: '@leyyo/file-upload',
    name: 'FileProbe',
    does: 'what is known of a file: `name`, `mediaType`, `sizeBytes`, `width`, `height`, `durationSeconds`; declared at the start, read by the probe at the end',
  },
  {
    pkg: '@leyyo/file-upload',
    name: 'IsFileNameOptions, MediaTypeInOptions, ImageDimensionsOptions',
    does: 'the options of the three rules',
  },
  {
    pkg: '@leyyo/file-probe',
    name: 'fileProber.mediaType(head), imageSize(head), probe(head, sizeBytes)',
    does: 'the type from the magic bytes (an SVG from its start), the size from an image header (`ImageSize`), both as a `FileProbe`',
  },
  {
    pkg: '@leyyo/file-probe',
    name: 'fileProber.headBytes',
    does: 'how many first bytes the type and the size need: 524288 (512 KiB); `fileProber` is typed with the interface `FileProber`',
  },
  {
    pkg: '@leyyo/file-probe',
    name: 'fileProber.video(source, options?)',
    does: '`VideoInfo` (`durationSeconds`, `width`, `height`) from ffprobe; `VideoProbeOptions`: `ffprobePath`, `timeoutMs` (30000)',
  },
  {
    pkg: '@leyyo/file-probe',
    name: 'fileProber.check(Class, source, options?)',
    does: 'reads what the rules of the class need and runs them; `ProbeSource` (`head`, `sizeBytes`, `name`, `content` as bytes or a function giving bytes, a promise of them or a stream, `object` when there is no content, `location`), `ProbeCheckOptions` (`scanner`, `scanWait` for an `object`, and those of `video`)',
  },
  {
    pkg: '@leyyo/file-probe',
    name: 'ContentScanner, ScanContent',
    does: 'what `options.scanner` is: anything with `scan(content)`, the content as bytes or an async iterable of them, and `scanObject(object, { waitMs, pollMs })` for a source with `object`; `scanners` of `@leyyo/scanner` by default',
  },
  {
    pkg: '@leyyo/file-probe',
    name: 'ProbeObject',
    does: 'a stored object a scanning service watches: `bucket` (the storage’s own bucket or container), `key`, `version`; the `ScanObject` of `@leyyo/scanner`, declared here so the package needs the scanner only when it scans',
  },
];

/** The developer errors of the two packages. */
export const UPLOADS_DEV_ERRORS: readonly { pkg: string; keys: readonly string[] }[] = [
  { pkg: '@leyyo/file-upload', keys: ['leyyo.rule.invalid-option'] },
  {
    pkg: '@leyyo/file-probe',
    keys: [
      'leyyo.bucket.ffprobe-missing',
      'leyyo.bucket.probe-content-missing',
      'leyyo.bucket.probe-location-missing',
      'leyyo.bucket.scanner-objects-unsupported',
      'leyyo.bucket.scanner-missing',
    ],
  },
];
