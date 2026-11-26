/**
 * The virus scanners page (`/scanners/`): `@leyyo/scanner`, `@leyyo/scanner-clamav`,
 * `@leyyo/scanner-aws` and `@leyyo/scanner-azure` of leyyo/scanner-mono. A scanner and a scan, the
 * validator, ClamAV, stored objects and their `pending` verdict, GuardDuty and Defender; injection,
 * streams, two engines, content and object drivers together, what the cloud drivers share,
 * verdicts as events (`verdictOf`, `scanners.receive`), failing closed, the limits of clamd, health,
 * metrics and hooks; a driver of your own.
 * The examples run on `ScannerMemory` of `@leyyo/scanner/testing`, which knows the EICAR test
 * string and stands for a scanning service too; the cloud drivers appear only where nothing is
 * sent; what only clamd, S3 or Azure show is quoted (`kind: 'code'`). `npm run examples:generate scanners`
 * (`commands/examples.cjs`) runs them; their outputs go into `scanners.generated.json`.
 *
 * The page draws the examples `natural` (`src/components/natural.ts`): each `out('label', expr);`
 * is shown as `console.log(expr);`, so an example reads as an application's code, one scenario
 * each. The test kit and the stand-in drivers are hidden lines (`// hide`); edge cases and
 * misuse errors are told in the summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SCANNERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A scanner and a scan',
    summary:
      'A virus scanner is a data source like a database or a bucket: a named connection, set up once in `main.ts` with its driver (`ScannerClamav.configure(SCANNER_CLAMAV_CONFIG)` reads `SCANNER_CLAMAV_*`), opened by `ScannerHost` when the application starts and closed when it stops; a required one that cannot open stops the start. `scanners.scan(source)` scans the content with every attached connection; `scanners.get(name?)` gives one connection (`main` without a name), whose `scan(source)` asks only it. The content is the bytes (`Uint8Array`, a `Buffer`) or a stream of byte chunks (`ScanSource`). The answer is a `ScanResult`: `verdict` (`clean` or `infected`, the literal `ScanVerdict`, `ScanVerdictItems` to iterate; its third value, `pending`, comes only from a stored object, see below), `threats` (the names the scanner gave, once each) and `engines` (the connections that scanned). In tests, `ScannerMemory` of `@leyyo/scanner/testing` stands for the scanner: it knows one virus, the EICAR anti-virus test string (`EICAR`, harmless), reported as `Eicar-Test-Signature` (`EICAR_THREAT`) as clamd names it, and finds everything else clean.',
    examples: [
      {
        id: 'scanners-connect',
        title: 'A rider’s driving licence',
        intro:
          'The memory scanner of `@leyyo/scanner/testing` stands for clamd; the same code runs on it. The test kit starts the application.',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// main.ts: ScannerClamav.configure(SCANNER_CLAMAV_CONFIG).attach();
const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide

const licence = new TextEncoder().encode('%PDF-1.7\\nDriving licence of rider u-7\\n');
const result = await scanners.scan(licence);
out('result', result);
await app.stop(); // hide`,
      },
      {
        id: 'scanners-connect-eicar',
        title: 'An attachment with the EICAR test string',
        intro:
          'The harmless test file every anti-virus reports; the memory scanner names it as clamd does.',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { EICAR } from '@leyyo/scanner/testing';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide

const attachment = Buffer.from('attachment: ' + EICAR, 'latin1');
const result = await scanners.scan(attachment);
out('verdict', result.verdict);
out('threats', result.threats);
await app.stop(); // hide`,
      },
    ],
    nest: 'No scanning module: a community client of clamd (`clamscan`, `clamdjs`) in a provider of your own, its errors mapped by hand; a timeout or a refused connection is often read as "no virus found".',
  },
  {
    id: 'validator',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'A DTO that says its file is clean',
    summary:
      '`@IsVirusFree()` (`leyyo.scanner.IsVirusFree`) goes on a field that holds the `ScanResult` of the content: `clean` passes, `infected` fails with "Contains a virus" (`IsVirusFree#infected`), `pending` (a stored object whose scan has not ended) fails with "Is still being scanned for viruses" (`IsVirusFree#pending`; a `pending` result that names threats fails as infected), and a missing value or anything that is not a scan result (an unknown verdict, threats that are not texts, no engine) fails with "Must be scanned for viruses" (`IsVirusFree#not-scanned`). It runs on an empty field too (`runOnEmpty`), so a field nobody filled never passes. The validator stays synchronous: it checks a result, it never scans. The scan is put into the field by the code that ran it, or by `fileProber.check` of `@leyyo/bucket-probe`, which scans when a field of the class has this rule: the content, or, for a bucket a scanning service watches, the verdict of the stored object (`scanObject`).',
    examples: [
      {
        id: 'scanners-validator',
        title: 'The end of an upload, with its scan result',
        intro:
          'The code that scanned the licence puts the result into the DTO; a clean result passes.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, parseInput } from '@leyyo/core';
import { IsVirusFree, type ScanResult } from '@leyyo/scanner';

const FQN = defineNamespace('velo.riders');

@Fqn(FQN)
class LicenceUploaded {
  @Field('string') key!: string;
  @Field('unknown') @IsVirusFree() scan!: ScanResult;
}

const scan: ScanResult = { verdict: 'clean', threats: [], engines: ['main'] };
const uploaded = parseInput({ key: 'licences/u-7.pdf', scan }, LicenceUploaded);
out('uploaded', uploaded);`,
      },
      {
        id: 'scanners-validator-pending',
        title: 'A licence GuardDuty is still scanning',
        intro: 'A `pending` verdict is never clean.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, parseInput, ValidationError } from '@leyyo/core';
import { IsVirusFree, type ScanResult } from '@leyyo/scanner';

const FQN = defineNamespace('velo.licences');

@Fqn(FQN)
class LicenceUploaded {
  @Field('string') key!: string;
  @Field('unknown') @IsVirusFree() scan!: ScanResult;
}

const scan: ScanResult = { verdict: 'pending', threats: [], engines: ['guardduty'] };
try {
  parseInput({ key: 'licences/u-7.pdf', scan }, LicenceUploaded);
} catch (e) {
  if (e instanceof ValidationError) out('problems', e.items.map((i) => i.message));
}`,
      },
    ],
    nest: 'A boolean the service sets by hand (`isClean: true`), which nothing checks for having been set by a scan.',
  },
  {
    id: 'clamav',
    principles: ['12f-3'],
    level: 'beginner',
    label: 'ClamAV',
    summary:
      '`@leyyo/scanner-clamav` scans with ClamAV’s daemon, clamd, over its TCP protocol, with `node:net` only: no library to install or keep up to date. `ScannerClamav.configure(SCANNER_CLAMAV_CONFIG)` reads `SCANNER_CLAMAV_HOST` (required) and `SCANNER_CLAMAV_PORT` (3310, `SCANNER_CLAMAV_DEFAULT_PORT`), both sealed, and the tuning fields `SCANNER_CLAMAV_TIMEOUT_MS` (120000, clamd’s own `ReadTimeout`; `0` for none) and `SCANNER_CLAMAV_CHUNK_BYTES` (65536); a connection named `uploads` reads `SCANNER_CLAMAV_UPLOADS_*`. `.configure({ host, port, timeoutMs, chunkBytes })` takes the options in code (`ScannerClamavOptions`), `.native({ ... })` Node’s socket options (`family`, `localAddress`, `keepAlive`, ...; `ScannerClamavNative`). A timeout or a chunk size that is not a whole number (or below 0 and 1) stops the open with `leyyo.scanner.clamav.invalid-option`. Opening and the health check send `zPING` and want `PONG`; clamd answers it only once its signatures are loaded, about a minute after it starts. clamd has no authentication: its port stays inside the cluster, never published. On a developer machine the container is `my-clamav` (ClamAV 1.5, port 3310) of the Docker catalog.',
    examples: [
      {
        id: 'scanners-clamav',
        title: 'The setup line, and the keys',
        intro: 'In `main.ts`; the services do not change.',
        kind: 'code',
        code: `import { SCANNER_CLAMAV_CONFIG, ScannerClamav } from '@leyyo/scanner-clamav';

ScannerClamav.configure(SCANNER_CLAMAV_CONFIG); // main: SCANNER_CLAMAV_HOST, _PORT, _TIMEOUT_MS, _CHUNK_BYTES
ScannerClamav.named('spare')
  .configure(SCANNER_CLAMAV_CONFIG) // SCANNER_CLAMAV_SPARE_*
  .native({ family: 4, keepAlive: true }) // Node's socket options
  .optional(); // the service starts without it

// .env of a developer machine (my-clamav of the Docker catalog)
// SCANNER_CLAMAV_HOST=localhost
// SCANNER_CLAMAV_PORT=3310`,
        result:
          'At the start both connections send `zPING`; a clamd that cannot be reached stops the start for `main`, and is tried again in the background for `spare`.',
      },
    ],
    nest: 'The host and the port of clamd read by hand from `ConfigService` and passed to a community client.',
  },
  {
    id: 'objects',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'Stored objects: a verdict that comes later',
    summary:
      'The scanning services of the clouds take no content: they scan an object in their own storage when it is written, and keep the verdict on the object. `scanObject({ bucket, key, version? }, { waitMs, pollMs })` (`ScanObject`, `ScanObjectOptions`) reads the verdict a scanner has for a stored object; nothing is sent. Such a verdict can be missing yet, so `ScanVerdict` has a third value, `pending`: the service is still scanning, or has not seen the object. Only `scanObject` gives it (a driver that answers `pending` to `scan` is a `ScannerSystemError`: a scan of content always ends with a verdict), and it is never clean: `@IsVirusFree()` fails it. `waitMs` (0 by default: one look) looks again every `pollMs` (1000 by default) while the answer is `pending`, and when the time is up answers what it has, `pending` too. A request that uploaded a photo can wait a few seconds; a longer wait belongs in a job of the application, never in a request. `bucket` and `key` are the storage’s own names, not a bucket connection of leyyo (a prefix of `@leyyo/bucket` is part of the key); a `version` is an object of its own. An object without a bucket or a key (or with a version that is no text) is the developer error `leyyo.scanner.invalid-object`, a `waitMs` or `pollMs` below 0 or not finite `leyyo.scanner.invalid-wait`. `scanners.scanObject` asks every connection that gives verdicts of objects and merges them; a scan that waited counts once in the metrics, with its last verdict. In tests `ScannerMemory` stands for the storage and the service: `putObject(object, content, { isPending })` stores an object, scanned at once or `pending` until `finishObject(object)`, and an object it was never given is `pending`, as a service has no verdict for an object it has not seen; so is another `version` of an object it has, and an object stored with the EICAR string answers `infected` with `Eicar-Test-Signature`.',
    examples: [
      {
        id: 'scanners-objects',
        title: 'A rider’s licence in the bucket of uploads',
        intro:
          'The memory scanner plays the bucket and the scanning service: hidden lines put the licence into it, still being scanned, and end the scan 30 ms later. In production `ScannerAws` or `ScannerAzure` reads the tag the service wrote.',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// main.ts: ScannerAws.configure(SCANNER_AWS_CONFIG).attach();
const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide
const licence = { bucket: 'velo-uploads', key: 'licences/u-7.pdf' };
// hide-start
const service = scanners.get() as ScannerMemory;
service.putObject(licence, new TextEncoder().encode('%PDF-1.7\\nDriving licence of rider u-7\\n'), { isPending: true });
setTimeout(() => service.finishObject(licence), 30);
// hide-end

const result = await scanners.scanObject(licence, { waitMs: 5000, pollMs: 10 });
out('result', result);
await app.stop(); // hide`,
      },
      {
        id: 'scanners-objects-pending',
        title: 'A wait that runs out',
        intro:
          'The service is still scanning when `waitMs` is over (hidden lines put the licence, pending).',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide
const licence = { bucket: 'velo-uploads', key: 'licences/u-7.pdf' };
// hide-start
const service = scanners.get() as ScannerMemory;
service.putObject(licence, new TextEncoder().encode('%PDF-1.7\\nDriving licence of rider u-7\\n'), { isPending: true });
// hide-end

const result = await scanners.scanObject(licence, { waitMs: 30, pollMs: 10 });
out('verdict', result.verdict);
await app.stop(); // hide`,
      },
    ],
    nest: 'A call to the cloud SDK in a service of your own that reads the tag; a missing tag easily reads as "no threat", and the waiting is written by hand.',
  },
  {
    id: 'aws',
    principles: ['least-privilege', '12f-3'],
    level: 'beginner',
    label: 'GuardDuty Malware Protection for S3',
    summary:
      '`@leyyo/scanner-aws` reads the verdicts of Amazon GuardDuty Malware Protection for S3. It scans no content (`canScan` is false): GuardDuty scans an object when it is written to a protected bucket and, with "Tag objects" on in the protection plan, writes the S3 tag `GuardDutyMalwareScanStatus` (`SCANNER_AWS_STATUS_TAG`); `scanObject` reads it with `GetObjectTagging`, with the `VersionId` when the object names a version. `NO_THREATS_FOUND` is `clean`; `THREATS_FOUND` is `infected` with no threat names (the tag carries none); no tag yet is `pending`; `UNSUPPORTED`, `ACCESS_DENIED`, `FAILED` and any value a later release adds are a `ScannerSystemError` with the value as `reason`: a skipped scan is never clean. Without tagging every object stays `pending`. `ScannerAws.configure(SCANNER_AWS_CONFIG)` reads `SCANNER_AWS_*` (`ScannerAwsConfig`, the table below): the `BUCKET` the connection watches (opening and the health check ask S3 for it with `HeadBucket`; each call names its own bucket in the object), the region and the endpoint with the variables of the AWS SDK as aliases, the credential fields of `@leyyo/cloud-aws` (keys, a profile, a role, a web identity; the SDK’s default chain without them, so on EKS the pod’s role) and `TIMEOUT_MS`, 30 seconds per call. `.configure({ bucket, region, ... })` takes them in code (`ScannerAwsOptions`), `.native({ ... })` the other options of the SDK’s client (`ScannerAwsNative`: `maxAttempts`, `requestHandler`, ...); the SDK is re-exported as `s3` for an application that needs its commands. The role of the connection needs `s3:GetObjectTagging` (and `s3:GetObjectVersionTagging` for versions) on the protected buckets and `s3:ListBucket` on the watched one, nothing else. A `timeoutMs` that is not a whole number of at least 0 stops the open with `leyyo.scanner.aws.invalid-option`, credential fields that do not fit together with a key of `leyyo.cloud.aws`.',
    examples: [
      {
        id: 'scanners-aws',
        title: 'The setup line, and the verdict after an upload',
        intro: 'In `main.ts` and in the service; GuardDuty runs in the account, not in the pod.',
        kind: 'code',
        source: 'scanner-mono/workspaces/aws/README.md, workspaces/aws/src/aws.ts',
        code: `import { scanners } from '@leyyo/scanner';
import { SCANNER_AWS_CONFIG, ScannerAws } from '@leyyo/scanner-aws';

ScannerAws.configure(SCANNER_AWS_CONFIG); // main: SCANNER_AWS_BUCKET, _REGION; the pod's role
// in code instead: ScannerAws.configure({ bucket: 'velo-uploads', region: 'eu-central-1' }).native({ maxAttempts: 5 });

// after the rider's licence was uploaded to velo-uploads
const result = await scanners.scanObject({ bucket: 'velo-uploads', key: 'licences/u-7.pdf' }, { waitMs: 10_000 });
if (result.verdict !== 'clean') {
  // infected, or GuardDuty has not finished: never shown to anyone
}

// .env of a developer machine: my-minio of the Docker catalog, no GuardDuty, the tag written by a test
// SCANNER_AWS_ENDPOINT=http://localhost:9000
// SCANNER_AWS_FORCE_PATH_STYLE=true
// SCANNER_AWS_REGION=us-east-1
// SCANNER_AWS_BUCKET=leyyo-scanner-test`,
        result:
          "`{ verdict: 'clean', threats: [], engines: ['main'] }` once GuardDuty tagged the object `NO_THREATS_FOUND`; `{ verdict: 'infected', threats: [] }` for `THREATS_FOUND`; `pending` when ten seconds passed without a tag; a `ScannerSystemError` with `reason: 'FAILED'` for a scan that failed.",
      },
    ],
    nest: 'An S3 client of your own reading the tag, its values compared by hand; `UNSUPPORTED` or a missing tag let through as "no threat found".',
  },
  {
    id: 'azure',
    principles: ['least-privilege', '12f-3'],
    level: 'beginner',
    label: 'Microsoft Defender for Storage',
    summary:
      '`@leyyo/scanner-azure` reads the verdicts of the malware scanning of Microsoft Defender for Storage. It scans no content (`canScan` is false): Defender scans a blob when it is written and writes the result as the blob index tag `Malware Scanning scan result` (`SCANNER_AZURE_RESULT_TAG`), unless index tags are turned off in its settings; `scanObject` reads it with `getTags`, of the version when the object names one (a blob version id). The object’s `bucket` is the container. `No threats found` is `clean`, `Malicious` is `infected` with no threat names, no tag yet is `pending`; `Error`, `Not scanned` and any other value are a `ScannerSystemError` with the value as `reason`. The values are compared without case, as Microsoft’s documents write them both ways. Index tags are not tamper-proof: whoever may write tags on the account may write a clean verdict; an application that needs more takes Defender’s alert or its Event Grid event, which also names the threats (see verdicts as events). `ScannerAzure.configure(SCANNER_AZURE_CONFIG)` reads `SCANNER_AZURE_*` (`ScannerAzureConfig`, the table below): the `CONTAINER` the connection watches (opening and the health check ask whether it exists), then exactly one way to the account: `CONNECTION_STRING`, or `URL` (the blob endpoint, `https://<account>.blob.core.windows.net`) with a SAS in it, or the `URL` with the Entra ID fields of `@leyyo/cloud-azure` (`DefaultAzureCredential` without any, so a workload identity in AKS). `.configure({ container, url, credential })` takes them in code (`ScannerAzureOptions`; `ScannerAzureConf` is the part a config can carry, without the `credential` object: an account key, a token credential or anonymous), `.native({ ... })` the pipeline options of the client (`ScannerAzureNative`: retries, a proxy, the user agent). `@azure/storage-blob` is re-exported as `azure` and `@azure/identity` as `azureIdentity`. The identity needs the right to read blob tags (`.../blobs/tags/read`, in `Storage Blob Data Owner` or a role of your own).',
    examples: [
      {
        id: 'scanners-azure',
        title: 'The setup line, and the verdict after an upload',
        intro: 'The container is the object’s `bucket`.',
        kind: 'code',
        source: 'scanner-mono/workspaces/azure/README.md, workspaces/azure/src/azure.ts',
        code: `import { scanners } from '@leyyo/scanner';
import { SCANNER_AZURE_CONFIG, ScannerAzure } from '@leyyo/scanner-azure';

ScannerAzure.configure(SCANNER_AZURE_CONFIG); // main: SCANNER_AZURE_CONTAINER, SCANNER_AZURE_URL; a workload identity
// in code instead: ScannerAzure.configure({ container: 'uploads', url: 'https://velo.blob.core.windows.net' });

const result = await scanners.scanObject({ bucket: 'uploads', key: 'licences/u-7.pdf' }, { waitMs: 10_000 });

// .env of a developer machine: my-azurite of the Docker catalog, no Defender, the tag written by a test
// SCANNER_AZURE_CONNECTION_STRING=UseDevelopmentStorage=true
// SCANNER_AZURE_CONTAINER=leyyo-scanner-test`,
        result:
          '`clean` once Defender tagged the blob `No threats found`; `infected` with no threat names for `Malicious`; `pending` when ten seconds passed without a tag; a `ScannerSystemError` with the value of the tag as `reason` for a blob Defender skipped (`Not scanned`) or could not scan (`Error`).',
      },
    ],
    nest: 'A Blob client of your own reading the tags, the text of the verdict compared by hand, a credential chosen by hand.',
  },
  {
    id: 'inject',
    principles: ['inversion-of-control'],
    level: 'expert',
    label: 'A scanner injected into a service',
    summary:
      '`@InjectScanner(name?)` gives a service the connection of a name as `ScannerBase`; `@InjectScanner(ScannerClamav, name?)` gives it typed by its class, so `native` is the `ClamdClient` (`ping()`, `scan(source)`, `address`). The accessor is read on every access, so the order of setup and bootstrap does not matter; a missing connection is `leyyo.scanner.not-found`, one of another class `leyyo.scanner.wrong-class`. The class that injects a connection is listed in its `usedBy` on `/infra/ready`, so an operator sees who is hit when clamd is down. `scanners.find(name?)` answers `undefined` instead of throwing, `scanners.list()` every connection in the order they were attached.',
    examples: [
      {
        id: 'scanners-inject',
        title: 'The licence check of a rider',
        intro: 'The service scans and refuses an infected file with an answer of its own.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectScanner, ScannerHost, type ScannerBase } from '@leyyo/scanner';
import { EICAR } from '@leyyo/scanner/testing';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

@Injectable()
class LicenceService {
  @InjectScanner('licences') accessor scanner!: ScannerBase;

  async accept(file: Uint8Array): Promise<string> {
    const result = await this.scanner.scan(file);
    return result.verdict === 'clean' ? 'stored' : 'refused: ' + result.threats.join(', ');
  }
}

// main.ts: ScannerClamav.named('licences').configure(SCANNER_CLAMAV_CONFIG).attach();
// hide-start
const app = await testKit.app({
  classes: [ScannerHost, LicenceService],
  setup: () => { ScannerMemory.create('licences').configure({}).attach(); },
});
// hide-end
const licences = app.get(LicenceService);

out('a clean file', await licences.accept(new TextEncoder().encode('%PDF-1.7')));
out('the EICAR file', await licences.accept(Buffer.from(EICAR, 'latin1')));
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider with a token of your own holding the client; nothing tells which classes use it.',
  },
  {
    id: 'streams',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Streams: scanned while they are read',
    summary:
      "A large file is never read into memory to be scanned: a Node.js `Readable` of bytes is an `AsyncIterable<Uint8Array>` and goes to `scan` as it is (a file stream, the body of a `get` of a bucket). The driver sends each chunk as it comes (clamd’s `INSTREAM`), so the stream is read once, to its end. That is also why a stream goes to one connection only: `scanners.scan(stream)` with more than one attached is the developer error `leyyo.scanner.stream-to-many`; read it into a `Buffer` first, or scan it with one connection (`scanners.get('main').scan(stream)`). A stream in text mode (an encoding set) gives strings, not bytes: `leyyo.scanner.invalid-chunk`; a source that is neither bytes nor a stream is `leyyo.scanner.invalid-source`. An error of the caller’s own stream (a disk that failed) comes back as it is: it is not the scanner’s, so it never marks the connection down.",
    examples: [
      {
        id: 'scanners-streams',
        title: 'A ride export streamed from a bucket',
        intro:
          'The stream stands for the body of a `get`; the EICAR string is split over its two chunks and still found.',
        kind: 'run',
        logs: false,
        code: `import { Readable } from 'node:stream';
import { ScannerHost, scanners } from '@leyyo/scanner';
import { EICAR } from '@leyyo/scanner/testing';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide

const csv = Buffer.from('ride,minutes\\nr-1001,42\\n' + EICAR, 'latin1');
const exportStream = Readable.from([csv.subarray(0, 30), csv.subarray(30)]);
const result = await scanners.scan(exportStream);
out('result', result);
await app.stop(); // hide`,
      },
      {
        id: 'scanners-streams-one',
        title: 'A stream when two scanners are attached',
        intro: 'A stream is read once, so it goes to one connection by name.',
        kind: 'run',
        logs: false,
        code: `import { Readable } from 'node:stream';
import { ScannerHost, scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [ScannerHost],
  setup: () => {
    ScannerMemory.create().configure({}).attach();
    ScannerMemory.create('second-opinion').configure({}).attach();
  },
});
// hide-end

const exportStream = Readable.from([Buffer.from('ride,minutes\\n'), Buffer.from('r-1001,42\\n')]);
const result = await scanners.get('main').scan(exportStream);
out('result', result);
await app.stop(); // hide`,
      },
    ],
    nest: 'A client that takes a stream when it has a method for it; whether a stream is read twice, or a text stream sent as it is, is found in production.',
  },
  {
    id: 'engines',
    principles: ['defense-in-depth'],
    level: 'expert',
    label: 'Two engines, one answer',
    summary:
      'A regulated customer may want every file checked by two scanners (two clamd pools, or clamd and another engine of its own driver), infected when either finds something. `scanners.scan(bytes)` asks every attached connection that scans content (`canScan`) at once and merges their results: `infected` when any of them found a threat, the threats of all of them once each, every connection in `engines` in the order they were attached. When one of them fails the whole scan fails with its error: a second opinion that could not be asked is no clean answer.',
    examples: [
      {
        id: 'scanners-engines',
        title: 'Two pools of clamd',
        intro:
          'Two memory scanners stand for them; an infected answer of either makes the result infected.',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { EICAR } from '@leyyo/scanner/testing';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// main.ts: ScannerClamav.configure(SCANNER_CLAMAV_CONFIG).attach();
//          ScannerClamav.named('second-opinion').configure(SCANNER_CLAMAV_CONFIG).attach();
// hide-start
const app = await testKit.app({
  classes: [ScannerHost],
  setup: () => {
    ScannerMemory.create().configure({}).attach();
    ScannerMemory.create('second-opinion').configure({}).attach();
  },
});
// hide-end

const contract = await scanners.scan(new TextEncoder().encode('Rental r-1001'));
out('contract', contract);

const attachment = await scanners.scan(Buffer.from(EICAR, 'latin1'));
out('attachment', attachment);
await app.stop(); // hide`,
      },
    ],
    nest: 'Two clients called one after the other and their answers merged by hand.',
  },
  {
    id: 'content-and-objects',
    principles: ['fail-fast', 'secure-by-default'],
    level: 'expert',
    label: 'Content drivers and object drivers together',
    summary:
      "A driver scans content (`scan`), gives the verdicts of stored objects (`scanObject`), or both: `canScan` and `canScanObject` tell which. ClamAV scans content only, the AWS and Azure drivers objects only, `ScannerMemory` both. A call a driver does not support is the developer error `leyyo.scanner.unsupported`, thrown before anything is sent. So clamd and a cloud service can be attached in one service: `scanners.scan` asks the connections that scan content, `scanners.scanObject` those that scan objects, and the pool picks them. `scanners.scanObject` merges `infected` over `pending` over `clean`: one service that found a threat makes it `infected`, one that has not finished makes it `pending`, so it is `clean` only when every service said so; threats and engines are those of all of them. With connections attached but none that fits, `scanners.scan` is `leyyo.scanner.none-for-content` and `scanners.scanObject` `leyyo.scanner.none-for-objects` (`leyyo.scanner.none-attached` with none at all): nothing is answered without a scanner. Every connection that scans objects is asked for every object; when two of them watch different storages, ask the one that holds it: `scanners.get('archive').scanObject(object)`. A cloud driver checks its options when it opens, before its first call: the Azure driver takes exactly one way to its account, so none is `leyyo.scanner.azure.missing-account` and two (a connection string and a URL, with a SAS or without; a connection string and Entra ID fields; a SAS and a credential) `leyyo.scanner.azure.repeated-credential`; a `timeoutMs` that is not a whole number of at least 0 is `leyyo.scanner.aws.invalid-option` or `leyyo.scanner.azure.invalid-option`.",
    examples: [
      {
        id: 'scanners-content-and-objects',
        title: 'clamd and GuardDuty in one service',
        intro:
          'Both attached and never opened, so nothing reaches clamd or S3; each says what it does.',
        kind: 'run',
        logs: false,
        code: `import { ScannerAws } from '@leyyo/scanner-aws';
import { ScannerClamav } from '@leyyo/scanner-clamav';
import { testKit } from '@leyyo/test'; // hide

const clamd = ScannerClamav.create().configure({ host: 'clamd' }).attach();
const guardDuty = ScannerAws.create('guardduty').configure({ bucket: 'velo-uploads', region: 'eu-central-1' }).attach();

out('clamd', { canScan: clamd.canScan, canScanObject: clamd.canScanObject });
out('guardDuty', { canScan: guardDuty.canScan, canScanObject: guardDuty.canScanObject });
await testKit.reset(); // hide`,
      },
      {
        id: 'scanners-content-and-objects-merge',
        title: 'Two services, one of them still scanning',
        intro:
          'Two memory scanners stand for two scanning services; hidden lines give both the licence, the second one still scanning it.',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [ScannerHost],
  setup: () => {
    ScannerMemory.create().configure({}).attach();
    ScannerMemory.create('second-opinion').configure({}).attach();
  },
});
// hide-end
const licence = { bucket: 'velo-uploads', key: 'licences/u-7.pdf' };
// hide-start
const pdf = new TextEncoder().encode('%PDF-1.7');
(scanners.get() as ScannerMemory).putObject(licence, pdf);
(scanners.get('second-opinion') as ScannerMemory).putObject(licence, pdf, { isPending: true });
// hide-end

const result = await scanners.scanObject(licence);
out('result', result);
await app.stop(); // hide`,
      },
    ],
    nest: 'One client per service called by hand in each place that needs it; a merge of their answers, and a "not yet" among them, written again in each.',
  },
  {
    id: 'cloud',
    principles: ['graceful-degradation', 'timeouts'],
    level: 'expert',
    label: 'What the cloud drivers share',
    summary:
      "The AWS and Azure drivers read a tag, so a scan is one call to the storage, bounded by `timeoutMs` (30 seconds by default, `0` for none). A missing object, version or container is a `ScannerSystemError` with `reason: 'object-not-found'`, never `pending`: waiting for the scan of an object that is not there would only end in a timeout. A watched bucket or container that does not exist stops the open and fails the health check (`bucket-not-found`, `container-not-found`). Throttling of the storage (`SlowDown`, `Throttling`, `TooManyRequestsException`, `ServerBusy`, 429, 503) is a `ScannerQuotaError`, the connection busy and never down; a call past `timeoutMs`, `RequestTimeout`, `OperationTimedOut` or a 504 is a `ScannerTimeoutError`; a storage that cannot be reached is a `ScannerUnavailableError`, the only class that marks the connection down; everything else, a refusal of IAM or a failed authentication too, is a `ScannerSystemError`. The tags carry no threat names, so an infected object from a cloud driver has empty `threats`; the names are in the services’ events (EventBridge `GuardDuty Malware Protection Object Scan Result`, Event Grid `Microsoft.Security.MalwareScanningResult`), which `verdictOf` and `scanners.receive` read (see verdicts as events). MinIO and Azurite have no scanning service, so the tests of the drivers write the object and then the tag themselves, on `my-minio` and `my-azurite` of the Docker catalog: the shared suite with `content: false` and `objects`, and the tests of `pending`, a skipped scan and a missing object, run when `SCANNER_AWS_BUCKET` or `SCANNER_AZURE_CONNECTION_STRING` is set and are skipped otherwise.",
    examples: [
      {
        id: 'scanners-cloud',
        title: 'What the storage answers, and what the driver gives',
        intro: 'One table for both drivers.',
        kind: 'code',
        source: 'scanner-mono/workspaces/aws/test/aws.test.ts, workspaces/azure/test/azure.test.ts',
        code: `GuardDutyMalwareScanStatus / Malware Scanning scan result
  NO_THREATS_FOUND / No threats found     → { verdict: 'clean', threats: [] }
  THREATS_FOUND / Malicious               → { verdict: 'infected', threats: [] }
  no tag yet                              → { verdict: 'pending', threats: [] }, looked at again while waitMs lasts
  UNSUPPORTED, ACCESS_DENIED, FAILED      → ScannerSystemError, reason: the value
  Error, Not scanned, any other value     → ScannerSystemError, reason: the value
NoSuchKey, NoSuchVersion, BlobNotFound, ContainerNotFound, 404
                                          → ScannerSystemError, reason: 'object-not-found'
SlowDown, Throttling*, ServerBusy, 429, 503 → ScannerQuotaError (429)
RequestTimeout, OperationTimedOut, 504, past timeoutMs → ScannerTimeoutError (504)
refused, reset, unknown host            → ScannerUnavailableError (503), the connection down
anything else, AccessDenied too         → ScannerSystemError (500)`,
        result: 'None of them answers `clean`.',
      },
    ],
    nest: 'The errors of each SDK as they come; a throttled call or a missing tag handled differently in every service.',
  },
  {
    id: 'events',
    principles: ['secure-by-default', 'separation-of-concerns'],
    level: 'expert',
    label: 'Verdicts as events',
    summary:
      "The tags only say clean or infected; both services also push every verdict as an event, with the threat names: GuardDuty to EventBridge (`source` `aws.guardduty`, `detail-type` `GuardDuty Malware Protection Object Scan Result`), Defender to Event Grid (`Microsoft.Security.MalwareScanningResult`, in the Event Grid schema or the CloudEvents schema). An application that reacts to a verdict (release the upload, quarantine it, tell the rider) takes the event instead of polling `scanObject`. Leyyo reads and dispatches the events; it has no transport and keeps no verdict: the SQS consumer, the Lambda handler or the HTTP route is the application's, and so is the table where its uploads are marked. `connection.verdictOf(event)` reads one event, as an object or as its JSON (the body of an SQS message or of an HTTP request, parsed once), with no call to the cloud and no open connection, and tells no listener (only `scanners.receive` does), and answers an `ObjectVerdict`: `object` (`bucket`, `key`, `version`, as the event names them), `engine` (the connection that read it), and either `result` (a `ScanResult`, `clean`, or `infected` with the threat names) or `error`. It answers `undefined` for anything that is not its service's verdict event (other GuardDuty events, `Microsoft.Storage.BlobCreated`, events of other sources), so one queue may carry other events too. A scan that ended without a verdict (GuardDuty's `UNSUPPORTED`, `ACCESS_DENIED`, `FAILED`; Defender's `Not Scanned`, `Error`; any value a later release adds) is not thrown: it is a verdict with `error`, a `ScannerSystemError` with `op: 'event'`, the service's value as `reason` and its explanation (`statusReasons`, `notScannedReason`) as `detail`. Thrown, a queue would deliver the event again and again; it is never clean either way. An event is never `pending`: it comes when a scan ended. `verdictOf` never throws for what an event says; it throws only for a wiring mistake: an event of the service's type without its object or result is `leyyo.scanner.invalid-event` (an envelope left around it, a transform of the EventBridge rule), an array is `leyyo.scanner.event-array` (an Event Grid delivery holds several events: loop over it), and a driver that reads no events (ClamAV) is `leyyo.scanner.unsupported`; `canReadEvents` tells which drivers do. `scanners.receive(event)` asks the connections that read events in the order they were attached; the first that knows the event gives the verdict, then every listener of `scanners.onVerdict(listener)` (a `ScannerVerdictListener`) is awaited, one after the other in the order they were added, and the verdict is answered (`undefined`, and no listener called, for an event no connection knows). `onVerdict` gives back the function that removes the listener. A listener that fails makes `receive` reject with its error, so the transport delivers the event again; the listeners before it ran and run again then, so listeners must be idempotent. With no connection that reads events, `receive` is `leyyo.scanner.none-for-events` (`leyyo.scanner.none-attached` with none at all). Events are read, not scanned: they count nothing in `scanner_scans_total`. In tests `ScannerMemory` reads events of its own shape, `{ type: SCANNER_MEMORY_EVENT, bucket, key, version?, verdict, threats }` or `failure` instead of `verdict` (`ScannerMemoryEvent`); an event of that type without a bucket, a key or a known verdict is `leyyo.scanner.invalid-event`. The fields are read as the AWS and Microsoft documents give them and are tested on their samples; two points are not yet confirmed on a real account: whether GuardDuty URL-encodes `objectKey` (the driver takes it as it comes, while Defender’s `blobUri` is decoded), and the exact CloudEvents form of Defender’s event.",
    examples: [
      {
        id: 'scanners-events',
        title: 'Licences released or quarantined as their verdicts come',
        intro:
          'Three verdicts arrive: a clean licence, an infected one as the JSON body of an SQS message, and one the service could not scan. The memory scanner stands for GuardDuty and reads events of its own shape (built in hidden lines); in production the same listener gets the verdicts of GuardDuty or Defender, from a queue, a Lambda or a webhook.',
        kind: 'run',
        logs: false,
        code: `import { scanners } from '@leyyo/scanner';
import { EICAR_THREAT, SCANNER_MEMORY_EVENT } from '@leyyo/scanner/testing'; // hide
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

ScannerMemory.create().configure({}).attach(); // hide

// hide-start
const cleanEvent = { type: SCANNER_MEMORY_EVENT, bucket: 'velo-uploads', key: 'licences/u-7.pdf', verdict: 'clean' };
const infectedSqsBody = JSON.stringify({ type: SCANNER_MEMORY_EVENT, bucket: 'velo-uploads', key: 'licences/u-8.pdf', verdict: 'infected', threats: [EICAR_THREAT] });
const skippedEvent = { type: SCANNER_MEMORY_EVENT, bucket: 'velo-uploads', key: 'licences/u-9.pdf', failure: 'UNSUPPORTED' };
// hide-end
scanners.onVerdict(async (verdict) => {
  if (verdict.result?.verdict === 'clean') out('release', verdict.object.key);
  else out('quarantine', { key: verdict.object.key, threats: verdict.result?.threats, reason: verdict.error?.params['reason'] });
});

await scanners.receive(cleanEvent);
await scanners.receive(infectedSqsBody); // the JSON body of an SQS message
await scanners.receive(skippedEvent);
await testKit.reset(); // hide`,
      },
      {
        id: 'scanners-events-redelivery',
        title: 'A listener that fails, and the event delivered again',
        intro:
          'The table of uploads is down at the first delivery; the queue brings the message (`sqsBody`, a clean verdict, built in a hidden line) again.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { scanners } from '@leyyo/scanner';
import { SCANNER_MEMORY_EVENT } from '@leyyo/scanner/testing'; // hide
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

ScannerMemory.create().configure({}).attach(); // hide
let isTableDown = true;

scanners.onVerdict(async (verdict) => {
  if (isTableDown) throw new ServiceUnavailableError('The uploads table is down');
  out('released', verdict.object.key);
});

const sqsBody = JSON.stringify({ type: SCANNER_MEMORY_EVENT, bucket: 'velo-uploads', key: 'licences/u-11.pdf', verdict: 'clean' }); // hide
try {
  await scanners.receive(sqsBody);
} catch (e) {
  out('left on the queue', (e as Error).message);
}

isTableDown = false; // the table is back; the queue delivers the message again
await scanners.receive(sqsBody);
await testKit.reset(); // hide`,
      },
      {
        id: 'scanners-events-cloud',
        title: 'A GuardDuty verdict from EventBridge',
        intro:
          'The sample of the AWS documents, its placeholders filled, is the body of the SQS message (hidden here). The driver is attached and never opened: reading an event calls nothing.',
        kind: 'run',
        logs: false,
        code: `import { scanners } from '@leyyo/scanner';
import { ScannerAws } from '@leyyo/scanner-aws';
import { testKit } from '@leyyo/test'; // hide

ScannerAws.create('guardduty').configure({ bucket: 'velo-uploads', region: 'eu-central-1' }).attach();
// hide-start
const sqsBody = JSON.stringify({
  version: '0',
  id: '72c7d362-737a-6dce-fc78-9e27a0171419',
  'detail-type': 'GuardDuty Malware Protection Object Scan Result',
  source: 'aws.guardduty',
  account: '111122223333',
  region: 'eu-central-1',
  detail: {
    schemaVersion: '1.0',
    scanStatus: 'COMPLETED',
    resourceType: 'S3_OBJECT',
    s3ObjectDetails: { bucketName: 'velo-uploads', objectKey: 'licences/u-8.pdf', versionId: 'd41d8cd98f00b204e9800998eEXAMPLE' },
    scanResultDetails: { scanResultStatus: 'THREATS_FOUND', threats: [{ name: 'EICAR-Test-File (not a virus)', source: 'AMAZON' }], statusReasons: null },
  },
});
// hide-end

const verdict = await scanners.receive(sqsBody);
out('verdict', verdict);
await testKit.reset(); // hide`,
      },
      {
        id: 'scanners-events-cloud-skipped',
        title: 'A file GuardDuty did not scan',
        intro:
          'A password-protected archive: the event says `UNSUPPORTED`, with the reason. The verdict carries an error instead of a result; nothing is thrown, so the queue does not deliver it again.',
        kind: 'run',
        logs: false,
        code: `import { scanners } from '@leyyo/scanner';
import { ScannerAws } from '@leyyo/scanner-aws';
import { testKit } from '@leyyo/test'; // hide

ScannerAws.create('guardduty').configure({ bucket: 'velo-uploads', region: 'eu-central-1' }).attach();
// hide-start
const sqsBody = JSON.stringify({
  version: '0',
  id: '72c7d362-737a-6dce-fc78-9e27a0171419',
  'detail-type': 'GuardDuty Malware Protection Object Scan Result',
  source: 'aws.guardduty',
  account: '111122223333',
  region: 'eu-central-1',
  detail: {
    schemaVersion: '1.0',
    scanStatus: 'SKIPPED',
    resourceType: 'S3_OBJECT',
    s3ObjectDetails: { bucketName: 'velo-uploads', objectKey: 'exports/rides-2026.zip', versionId: 'd41d8cd98f00b204e9800998eEXAMPLE' },
    scanResultDetails: { scanResultStatus: 'UNSUPPORTED', threats: null, statusReasons: ['PASSWORD_PROTECTED'] },
  },
});
// hide-end

const verdict = await scanners.receive(sqsBody);
out('error', verdict?.error?.name);
out('params', verdict?.error?.params);
await testKit.reset(); // hide`,
      },
      {
        id: 'scanners-events-defender',
        title: 'A Defender verdict from Event Grid',
        intro:
          'The sample of the Microsoft documents in the CloudEvents schema (hidden); the blob’s name is decoded from its address, the version taken from it.',
        kind: 'run',
        logs: false,
        code: `import { scanners } from '@leyyo/scanner';
import { ScannerAzure } from '@leyyo/scanner-azure';
import { testKit } from '@leyyo/test'; // hide

ScannerAzure.create('defender').configure({ container: 'uploads', url: 'https://velo.blob.core.windows.net' }).attach();
// hide-start
const event = {
  specversion: '1.0',
  type: 'Microsoft.Security.MalwareScanningResult',
  source: '/subscriptions/0000',
  id: 'aaaa0000-bb11-2222-33cc-444444dddddd',
  data: {
    blobUri: 'https://velo.blob.core.windows.net/uploads/licences/u-7%20front.pdf?versionid=2026-11-26T10:00:00.0000000Z',
    scanResultType: 'Malicious',
    scanResultDetails: { malwareNamesFound: ['DOS/EICAR_Test_File'] },
  },
};
// hide-end

const verdict = await scanners.receive(event);
out('verdict', verdict);
await testKit.reset(); // hide`,
      },
      {
        id: 'scanners-events-handshake',
        title: 'The subscription handshake of Event Grid',
        intro:
          'The first request a new Event Grid subscription sends to the webhook (an array, as a JSON text or parsed); the route answers it before any verdict comes. Any other body, a scan result too, gives `undefined`.',
        kind: 'run',
        logs: false,
        code: `import { ScannerAzure } from '@leyyo/scanner-azure';

const body = JSON.stringify([
  { id: '2d1781af', eventType: 'Microsoft.EventGrid.SubscriptionValidationEvent', data: { validationCode: '512d38b6-c7b8-40c8-89fe-f46f9e9622b6' } },
]);
const validation = ScannerAzure.validationOf(body);
out('answer', validation);`,
      },
      {
        id: 'scanners-events-transports',
        title: 'An SQS consumer, a Lambda handler and an Event Grid route',
        intro: 'The transports are the application’s; each hands one event to `scanners.receive`.',
        kind: 'code',
        source:
          'scanner-mono/workspaces/aws/README.md, workspaces/azure/README.md, docs/use-cases.md (scanner-u105)',
        code: `import { DeleteMessageCommand, ReceiveMessageCommand, SQSClient } from '@aws-sdk/client-sqs';
import { scanners } from '@leyyo/scanner';
import { ScannerAzure } from '@leyyo/scanner-azure';

// main.ts, once: what the application does with a verdict (idempotent: an event may come twice)
scanners.onVerdict(async (v) => {
  if (v.result?.verdict === 'clean') await uploads.release(v.object.key);
  else await uploads.quarantine(v.object.key, v.result?.threats ?? [], v.error);
});

// GuardDuty -> EventBridge rule -> SQS. The rule's pattern, with no input transformer:
// { "source": ["aws.guardduty"], "detail-type": ["GuardDuty Malware Protection Object Scan Result"] }
const sqs = new SQSClient({}); // QueueUrl from the config
const { Messages = [] } = await sqs.send(new ReceiveMessageCommand({ QueueUrl, WaitTimeSeconds: 20 }));
for (const m of Messages) {
  await scanners.receive(m.Body); // rejects when a listener fails: the message comes back
  await sqs.send(new DeleteMessageCommand({ QueueUrl, ReceiptHandle: m.ReceiptHandle }));
}

// GuardDuty -> EventBridge rule -> Lambda: the event itself
export const handler = (event: unknown) => scanners.receive(event);

// Defender -> Event Grid topic -> a webhook of the application (protected with Entra ID)
app.post('/events/malware', async (req, res) => {
  const validation = ScannerAzure.validationOf(req.body); // the subscription handshake, Event Grid schema
  if (validation !== undefined) return res.status(200).json(validation);
  for (const event of [req.body].flat()) await scanners.receive(event); // a failure: 500, delivered again
  res.sendStatus(200);
});`,
        result:
          'Every verdict reaches the listener once it is final: clean, infected with the threat names, or the error of a skipped scan. A listener that fails leaves the SQS message on the queue, or answers the Event Grid delivery with 500, and the event comes again. The CloudEvents schema validates its webhook with an HTTP `OPTIONS` request, answered by the route with `WebHook-Allowed-Origin`; `validationOf` answers only the Event Grid schema.',
      },
    ],
    nest: 'A parser of the event written by each team, guessing which statuses are failures; a skipped scan answered with an exception, so the queue delivers it forever.',
  },
  {
    id: 'fail-closed',
    principles: ['secure-by-default', 'graceful-degradation'],
    level: 'expert',
    label: 'Failing closed: the errors',
    summary:
      'No path answers `clean` without a scanner’s verdict: every failure throws. `ScannerUnavailableError` (503) is a scanner that cannot be reached (refused, unknown host, no connect in time, a connection that is not open) and the only class that marks an optional connection down; `ScannerTimeoutError` (504) a scanner that stayed silent longer than `timeoutMs`; `ScannerQuotaError` (429) a scanner that refused the scan for now (a limit of a scanning service); `ScanTooLargeError` (413) content larger than the scanner takes, which was not scanned; `ScannerSystemError` (500) anything else: an answer it could not read, an error it reported, a connection dropped while the content was sent. A driver’s verdict that is neither `clean` nor `infected` is a `ScannerSystemError` too, and threats under `clean` make it `infected`. Every error carries the connection and the operation (`connect`, `ping`, `scan`), never the content, and the library’s error is its cause. With no connection attached, `scanners.scan` is the developer error `leyyo.scanner.none-attached`: nothing scanned is never clean. A connection the service can start without says `.optional()`: down at the start, it is logged once and tried again in the background, and its scans fail at once with `ScannerUnavailableError` until it is back.',
    examples: [
      {
        id: 'scanners-fail-closed',
        title: 'A scanner that is down',
        intro:
          'An optional connection that is not open (here attached and never opened) fails at once; the upload waits, it is never let through.',
        kind: 'run',
        logs: false,
        code: `import { ScannerUnavailableError, scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

ScannerMemory.create('uploads').configure({}).attach(); // hide
const uploads = scanners.get('uploads');

try {
  await uploads.scan(new TextEncoder().encode('Rental r-1001'));
} catch (e) {
  if (e instanceof ScannerUnavailableError) {
    out('message', e.message);
    out('params', e.params);
  }
}
await testKit.reset(); // hide`,
      },
    ],
    nest: 'The errors of each client as they come; a `catch` that logs and goes on lets the file through.',
  },
  {
    id: 'limits',
    principles: ['timeouts'],
    level: 'expert',
    label: 'How ClamAV scans, and its limits',
    summary:
      'Every scan opens a TCP connection of its own and sends `zINSTREAM`, then the content in chunks of a 4-byte big-endian length and at most `chunkBytes` bytes, then a chunk of length 0; clamd answers `stream: OK` (clean) or `stream: <name> FOUND` (infected). Many scans run at once and clamd queues them (`MaxThreads`, `MaxQueue`). `timeoutMs` is how long clamd may stay silent while connecting, while it reads the content and before it answers; a slow stream of the caller counts as silence too. clamd refuses content past its `StreamMaxLength` (25 MB by default, up to 4 GB) with `ScanTooLargeError`; raise it in `clamd.conf` (in the official image `CLAMD_CONF_StreamMaxLength=1G`) for large uploads, with `MaxFileSize` and `MaxScanSize`, and keep `chunkBytes` below it. A connection dropped while the content is sent is a `ScannerSystemError`, not unavailable: clamd closes the connection when the content passes its limit, so such a drop never marks the connection down. A scan waits inside the call; a large file is scanned after the upload, in a job of the application, never in a validator (validators are synchronous) or a hook (a hook is told, it cannot stop). A file in a bucket that GuardDuty or Defender watches needs no clamd at all: the service scans it in the storage, with its own limits, and `scanObject` reads its verdict.',
    examples: [
      {
        id: 'scanners-limits',
        title: 'What clamd says, and what the driver throws',
        intro: 'The exchange of one scan, and the answers that are no verdict.',
        kind: 'code',
        source: 'scanner-mono/workspaces/clamav/test/clamav.test.ts (fake clamd)',
        code: `→ zINSTREAM\\0
→ [00 01 00 00] 65536 bytes   // chunkBytes
→ [00 00 3a 98] 15000 bytes
→ [00 00 00 00]               // the end
← stream: OK\\0                → { verdict: 'clean', threats: [] }
← stream: Eicar-Test-Signature FOUND\\0 → { verdict: 'infected', threats: ['Eicar-Test-Signature'] }
← INSTREAM size limit exceeded. ERROR\\0 → ScanTooLargeError (413)
  refused, unknown host               → ScannerUnavailableError (503)
  silent past timeoutMs               → ScannerTimeoutError (504)
← anything else, or a drop            → ScannerSystemError (500), its answer in params.answer`,
        result: 'None of them answers `clean`; the content never goes into an error or a log.',
      },
    ],
    nest: 'The limits of clamd found in production, as a reset connection a community client reports as an unknown error.',
  },
  {
    id: 'operations',
    principles: ['12f-11'],
    level: 'expert',
    label: 'Health, metrics and hooks',
    summary:
      '`ScannerHost` gives every connection a non-critical health check, `scanner-<name>` (`ping()`, clamd’s `PING`): a scanner that is down makes the service `DEGRADED`, it never restarts every pod. `scannerMetrics` counts every scan in `scanner_scans_total{connection, result}` (`clean`, `infected`, `pending` for a stored object without a verdict, or `error`: the `ScanOutcome`) and times it in `scanner_scan_duration_seconds{connection}`, created at their first use through the core, so they reach the endpoints once the application imports `@leyyo/app-infra`; a scan that ended without a verdict counts as `error`, also when the caller’s own stream failed (its error still comes back as it is). A developer error (a source that is no bytes) is thrown before the scan and counts nothing. A label never holds a threat name, a file name or the content. A hook (`scanners.hook(...)`, a `ScannerHook`, or `.hook(...)` of one setup) is told when a connection opens and closes, with how it was configured; a failing hook never fails `connect` or `close`.',
    examples: [
      {
        id: 'scanners-operations',
        title: 'An export whose own stream failed',
        intro:
          'The file is missing on the disk: the error of the stream comes back as it is, not as a scanner’s, and the connection stays up.',
        kind: 'run',
        logs: false,
        code: `import { createReadStream } from 'node:fs';
import { ScannerHost, scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const app = await testKit.app({ classes: [ScannerHost], setup: () => { ScannerMemory.create().configure({}).attach(); } }); // hide

try {
  await scanners.scan(createReadStream('/velo/exports/missing.csv'));
} catch (e) {
  out('export', (e as NodeJS.ErrnoException).code);
}
await app.stop(); // hide`,
      },
      {
        id: 'scanners-operations-hooks',
        title: 'What a hook hears',
        intro:
          'A hook on the area, added in `main.ts` before the start; it hears the connection open at the start and close at the end.',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const app = await testKit.app({
  classes: [ScannerHost],
  setup: () => {
// hide-end
scanners.hook({
  opened: (e) => {
    out('opened', { area: e.area, tech: e.tech, name: e.name, given: e.given });
  },
  closed: (e) => {
    out('closed', e.name);
  },
});
// hide-start
    ScannerMemory.create().configure({}).attach();
  },
});
await app.stop();
// hide-end`,
      },
    ],
    nest: 'A health indicator of `@nestjs/terminus` written for clamd; metrics through a library of your choice.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o', 'solid-l'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A scanner the platform has no driver for gets one by extending `ScannerBase<N, O, C>` (`N` its client, `O` its options, extending `ScannerOptions` with `timeoutMs`, `C` its config, `O` by default) with a setup of `ScannerSetup` and a static `create(name?)`. It writes `open` (make the client and check that the scanner answers; read the options with `resolved()` there, never in the constructor), `shut`, `check` (the cheapest call, for the health check), one or both of the optional `inspect(native, source)` (scan the content and give a `ScanFinding`, `{ verdict, threats }`, `clean` or `infected`; throw when there is no verdict) and `inspectObject(native, object)` (the verdict of a stored object: `clean`, `infected`, or `pending` while the service has none; throw when it cannot tell, and for a missing object), which set `canScan` and `canScanObject`, the optional `readEvent(event)` for a service that sends its verdicts as events (an `EventFinding`: the object with its finding, the object with the `failure` and its `detail` for a scan without a verdict, `{ invalid: field }` for a verdict event that lacks a field, `undefined` for any other event; it never throws; it sets `canReadEvents`, and the base gives `verdictOf` and `receive` around it), and `errorClassOf(e)` (its library’s errors as one of the classes, a `ScannerErrorClass`; `isNetworkCode(code)` tells Node’s codes of a server that cannot be reached). The base gives the rest: names (`SCANNER_DEFAULT_NAME`, `main`), the setup (`ScannerSettings`, `ScannerFactory`), the pool, injection, the checks of the source and of the verdict, metrics, health, hooks and `mapError`. Its config follows the `dsr` rule: `Scanner{Driver}Config`, `SCANNER_{DRIVER}_*`, the host and the credentials sealed. `scannerSuite({ attach, timeoutMs, content, objects })` of `@leyyo/scanner/testing/suite` (`ScannerSuiteTarget`, Vitest an optional peer) is the shared suite every driver passes: a ping; with `content` (true by default) clean bytes, empty content, the EICAR string as bytes and split over a stream, a clean stream of several chunks; with `objects: { bucket, put, waitMs }` (`put` stores the content where the service watches it, `waitMs` how long to wait for its verdict) a clean stored object and a stored EICAR file, whose threats may be empty. A driver of a scanning service passes `content: false`.',
    examples: [
      {
        id: 'scanners-own-driver',
        title: 'The shape of a driver',
        intro:
          'What a driver writes; `ScannerMemory` of `@leyyo/scanner/testing` is a complete one to read.',
        kind: 'code',
        source: 'scanner-mono/workspaces/base/README.md, workspaces/clamav/src/clamav.ts',
        code: `import type { HookSet } from '@leyyo/core';
import { ScannerBase, ScannerSetup, ScannerQuotaError, ScannerUnavailableError, type ScanFinding, type ScanObject, type ScannerErrorClass, type ScannerHook, type ScannerOptions, type ScannerSettings, type ScanSource } from '@leyyo/scanner';

export interface ScannerAcmeOptions extends ScannerOptions {
  readonly endpoint: string;
}

export class ScannerAcmeSetup extends ScannerSetup<ScannerAcme, ScannerAcmeOptions> {}

export class ScannerAcme extends ScannerBase<AcmeClient, ScannerAcmeOptions> {
  static create(name?: string): ScannerAcmeSetup {
    return new ScannerAcmeSetup(name, (settings, n, library, hooks) => new ScannerAcme(n, settings, library, hooks), ScannerAcmeConfig);
  }
  protected constructor(name: string, settings: ScannerSettings<ScannerAcmeOptions, ScannerAcmeOptions>, library: unknown, hooks: HookSet<ScannerHook> | undefined) {
    super('acme', name, settings, library, hooks);
  }
  protected async open(): Promise<AcmeClient> { /* a client from this.resolved(); check that it answers */ }
  protected async shut(native: AcmeClient): Promise<void> { /* close it */ }
  protected async check(native: AcmeClient): Promise<void> { /* the cheapest call */ }
  protected override async inspect(native: AcmeClient, source: ScanSource): Promise<ScanFinding> {
    const answer = await native.scan(source);
    if (answer.status === 'found') return { verdict: 'infected', threats: answer.names };
    if (answer.status === 'ok') return { verdict: 'clean', threats: [] };
    throw new AcmeNoVerdict(answer); // never clean without a verdict
  }
  // a driver of a scanning service writes this one instead (or both, as ScannerMemory)
  protected override async inspectObject(native: AcmeClient, object: ScanObject): Promise<ScanFinding> {
    const status = await native.statusOf(object.bucket, object.key, object.version); // a missing object throws, never pending
    if (status === undefined) return { verdict: 'pending', threats: [] }; // not scanned yet
    if (status === 'ok') return { verdict: 'clean', threats: [] };
    if (status === 'found') return { verdict: 'infected', threats: [] };
    throw new AcmeNoVerdict(status); // skipped, failed: never clean
  }
  protected errorClassOf(e: unknown): ScannerErrorClass | undefined {
    if (isAcmeThrottled(e)) return ScannerQuotaError;
    return this.isNetworkCode((e as { code?: unknown }).code) ? ScannerUnavailableError : undefined;
  }
}

// test/acme.test.ts: runs only with SCANNER_ACME_ENDPOINT set
scannerSuite({ attach: (name) => ScannerAcme.create(name).configure({ endpoint: process.env.SCANNER_ACME_ENDPOINT! }).attach() });
// a driver of objects only: scannerSuite({ attach, content: false, objects: { bucket: 'suite', put: (object, bytes) => upload(object, bytes), waitMs: 60_000 } });`,
      },
    ],
    nest: 'A service of your own around a client; nothing it shares with the scanners of other teams.',
  },
];

/** The names of the two packages that a page section does not tell on its own. */
export const SCANNERS_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'scan(source)',
    does: 'scans with this connection: a `ScanResult` of its verdict, `engines` its name',
  },
  {
    member: 'scanObject(object, options?)',
    does: 'the verdict of a stored object (`ScanObject`: `bucket`, `key`, `version`), waiting while `pending` by `ScanObjectOptions` (`waitMs`, 0; `pollMs`, 1000)',
  },
  {
    member: 'canScan, canScanObject, canReadEvents',
    does: 'whether the driver scans content, gives verdicts of objects, reads the verdict events of its service; a call it does not support is `leyyo.scanner.unsupported`',
  },
  {
    member: 'verdictOf(event)',
    does: 'the `ObjectVerdict` of one event of its service (`object`, `engine`, `result` or `error`), the event as an object or its JSON; `undefined` for other events; nothing sent, nothing measured',
  },
  {
    member: 'connect(), close(), isConnected',
    does: 'the lifecycle calls them (`ScannerHost`); `connect` does nothing when open',
  },
  { member: 'ping()', does: 'the health check: the driver’s cheapest call' },
  {
    member: 'native, mapError(e, op?)',
    does: 'the driver’s client (`leyyo.scanner.not-open` before `connect`); a library error as one of the classes',
  },
  {
    member: 'name, tech',
    does: 'the connection’s name (`main` without one) and its driver (`clamav`, `aws`, `azure`, `memory`)',
  },
  {
    member: 'scanners.get(name?), scanners.get(Class, name?)',
    does: 'the connection of a name, typed by its class (`ScannerBaseClass`)',
  },
  {
    member: 'scanners.find(name?), scanners.list()',
    does: 'the connection or `undefined`; every connection in the order they were attached (`scanners` is a `ScannerPool`, `$testReset()` for tests)',
  },
  {
    member: 'scanners.scan(source)',
    does: 'every connection that scans content at once, merged; a stream with one connection only',
  },
  {
    member: 'scanners.scanObject(object, options?)',
    does: 'every connection that scans objects at once, merged: `infected` over `pending` over `clean`',
  },
  {
    member: 'scanners.receive(event)',
    does: 'the first connection that reads the event gives its verdict, then every `onVerdict` listener is awaited in order; rejects when one fails',
  },
  {
    member: 'scanners.onVerdict(listener)',
    does: 'adds a `ScannerVerdictListener`, `(verdict: ObjectVerdict) => void | Promise<void>`; gives the function that removes it',
  },
  {
    member: 'scanners.hook(hook, options?)',
    does: 'a `ScannerHook` or a transport of `scanner.opened` and `scanner.closed`',
  },
  {
    member: '@InjectScanner(name?), @InjectScanner(Class, name?)',
    does: 'a connection in an accessor, read on every access',
  },
  {
    member: 'scannerMetrics.measured(connection, result, seconds)',
    does: 'what the base calls for every scan (`ScannerMetrics`); `$testReset()` for tests',
  },
  {
    member: 'ClamdClient',
    does: 'the `native` of `ScannerClamav`: `ping()`, `scan(source)`, `address` (`host:port`), `close()`; made from `ClamdClientOptions`',
  },
  {
    member: 'ScannerClamavSetup, ScannerClamavConfig',
    does: 'the setup of `ScannerClamav.create(name?)`; the config class of `SCANNER_CLAMAV_*`',
  },
  {
    member: 'EICAR, EICAR_THREAT, ScannerMemory, ScannerMemorySetup',
    does: 'of `@leyyo/scanner/testing`: the test string, its threat name, the memory scanner (its `native` is `ScannerMemoryStats`, `{ scans }`, counting scans and looks at objects)',
  },
  {
    member: 'SCANNER_MEMORY_EVENT, ScannerMemoryEvent',
    does: 'of `@leyyo/scanner/testing`: the `type` of the verdict events `ScannerMemory` reads, `leyyo.scanner.memory.verdict`, and their shape (`bucket`, `key`, `version`, `verdict` and `threats`, or `failure`)',
  },
  {
    member: 'putObject(object, content, { isPending? }), finishObject(object)',
    does: 'of `ScannerMemory`: stores an object as a watched storage holds it, scanned at once or `pending`; ends the scan of a `pending` one',
  },
  {
    member: 'ScannerAwsSetup, ScannerAwsConfig, ScannerAwsOptions, ScannerAwsNative',
    does: 'the setup of `ScannerAws.create(name?)`; the config class of `SCANNER_AWS_*`; the options; the SDK’s client options of `.native(...)`',
  },
  {
    member: 'SCANNER_AWS_STATUS_TAG, s3',
    does: 'the tag GuardDuty writes, `GuardDutyMalwareScanStatus`; `@aws-sdk/client-s3`, re-exported',
  },
  {
    member:
      'ScannerAzureSetup, ScannerAzureConfig, ScannerAzureConf, ScannerAzureOptions, ScannerAzureNative',
    does: 'the setup of `ScannerAzure.create(name?)`; the config class of `SCANNER_AZURE_*`; the options a config carries, and with them `credential`; the pipeline options of `.native(...)`',
  },
  {
    member: 'SCANNER_AZURE_RESULT_TAG, azure, azureIdentity',
    does: 'the index tag Defender writes, `Malware Scanning scan result`; `@azure/storage-blob` and `@azure/identity`, re-exported',
  },
  {
    member: 'ScannerAzure.validationOf(body)',
    does: '`{ validationResponse }` for Event Grid’s `Microsoft.EventGrid.SubscriptionValidationEvent` (an array, its JSON or one event), `undefined` for any other body',
  },
];

/** A key of a driver, with the field, the default and whether it changes while running. */
export interface ScannerKey {
  key: string;
  field: string;
  value: string;
  changes: string;
}

/** The keys of ClamAV. */
export const SCANNERS_CLAMAV_KEYS: readonly ScannerKey[] = [
  { key: 'SCANNER_CLAMAV_HOST', field: 'host', value: 'none', changes: 'never (sealed)' },
  { key: 'SCANNER_CLAMAV_PORT', field: 'port', value: '3310', changes: 'never (sealed)' },
  {
    key: 'SCANNER_CLAMAV_TIMEOUT_MS',
    field: 'timeoutMs',
    value: '120000, `0` for none',
    changes: 'a tuning field; applies on restart',
  },
  {
    key: 'SCANNER_CLAMAV_CHUNK_BYTES',
    field: 'chunkBytes',
    value: '65536',
    changes: 'a tuning field; applies on restart',
  },
];

/** The keys of the AWS driver. */
export const SCANNERS_AWS_KEYS: readonly ScannerKey[] = [
  { key: 'SCANNER_AWS_BUCKET', field: 'bucket', value: 'none', changes: 'never (sealed)' },
  {
    key: 'SCANNER_AWS_REGION, else AWS_REGION',
    field: 'region',
    value: 'the SDK’s lookup',
    changes: 'never (sealed)',
  },
  {
    key: 'SCANNER_AWS_ENDPOINT, else AWS_ENDPOINT_URL_S3 or AWS_ENDPOINT_URL',
    field: 'endpoint',
    value: 'AWS’s own',
    changes: 'never (sealed)',
  },
  {
    key: 'SCANNER_AWS_FORCE_PATH_STYLE',
    field: 'forcePathStyle',
    value: 'virtual-host style; `true` for MinIO',
    changes: 'never (sealed)',
  },
  {
    key: 'SCANNER_AWS_ACCESS_KEY_ID, _SECRET_ACCESS_KEY, _SESSION_TOKEN',
    field: 'accessKeyId, secretAccessKey, sessionToken',
    value: 'the SDK’s default chain',
    changes: 'never (sealed, secret)',
  },
  {
    key: 'SCANNER_AWS_PROFILE, _ROLE_ARN, _ROLE_SESSION_NAME, _EXTERNAL_ID, _WEB_IDENTITY_TOKEN_FILE',
    field: 'profile, roleArn, roleSessionName, externalId, webIdentityTokenFile',
    value: 'none',
    changes: 'never (sealed)',
  },
  {
    key: 'SCANNER_AWS_TIMEOUT_MS',
    field: 'timeoutMs',
    value: '30000 per call, `0` for none',
    changes: 'a tuning field; applies on restart',
  },
];

/** The keys of the Azure driver. */
export const SCANNERS_AZURE_KEYS: readonly ScannerKey[] = [
  { key: 'SCANNER_AZURE_CONTAINER', field: 'container', value: 'none', changes: 'never (sealed)' },
  {
    key: 'SCANNER_AZURE_CONNECTION_STRING',
    field: 'connectionString',
    value: 'none; alone: with a URL or the Entra ID fields, `repeated-credential`',
    changes: 'never (sealed, secret)',
  },
  {
    key: 'SCANNER_AZURE_URL',
    field: 'url',
    value: 'none; may hold a SAS',
    changes: 'never (sealed, secret)',
  },
  {
    key: 'SCANNER_AZURE_TENANT_ID, _CLIENT_ID, _CLIENT_SECRET, _CLIENT_CERTIFICATE_PATH, _CLIENT_CERTIFICATE_PASSWORD, _FEDERATED_TOKEN_FILE, _MANAGED_IDENTITY_CLIENT_ID, _AUTHORITY_HOST',
    field: 'the Entra ID fields of `@leyyo/cloud-azure`',
    value: '`DefaultAzureCredential` with a `url` and no other way',
    changes: 'never (sealed; the secrets secret)',
  },
  {
    key: 'SCANNER_AZURE_TIMEOUT_MS',
    field: 'timeoutMs',
    value: '30000 per call, `0` for none',
    changes: 'a tuning field; applies on restart',
  },
];

/** The developer errors of the packages. */
export const SCANNERS_DEV_ERRORS: readonly { pkg: string; keys: readonly string[] }[] = [
  {
    pkg: '@leyyo/scanner',
    keys: [
      'leyyo.scanner.none-attached',
      'leyyo.scanner.none-for-content',
      'leyyo.scanner.none-for-objects',
      'leyyo.scanner.none-for-events',
      'leyyo.scanner.stream-to-many',
      'leyyo.scanner.invalid-source',
      'leyyo.scanner.invalid-chunk',
      'leyyo.scanner.not-found',
      'leyyo.scanner.wrong-class',
      'leyyo.scanner.not-open',
      'leyyo.scanner.invalid-name',
      'leyyo.scanner.missing-options',
      'leyyo.scanner.duplicate-name',
      'leyyo.scanner.unsupported',
      'leyyo.scanner.invalid-object',
      'leyyo.scanner.invalid-wait',
      'leyyo.scanner.invalid-event',
      'leyyo.scanner.event-array',
    ],
  },
  { pkg: '@leyyo/scanner-clamav', keys: ['leyyo.scanner.clamav.invalid-option'] },
  { pkg: '@leyyo/scanner-aws', keys: ['leyyo.scanner.aws.invalid-option'] },
  {
    pkg: '@leyyo/scanner-azure',
    keys: [
      'leyyo.scanner.azure.missing-account',
      'leyyo.scanner.azure.repeated-credential',
      'leyyo.scanner.azure.invalid-option',
    ],
  },
];
