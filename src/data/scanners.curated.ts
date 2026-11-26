/**
 * The virus scanners page (`/scanners/`): `@leyyo/scanner` and `@leyyo/scanner-clamav` of
 * leyyo/scanner-mono. A scanner and a scan, the validator, ClamAV; injection, streams, two
 * engines, failing closed, the limits of clamd, health, metrics and hooks; a driver of your own.
 * The examples run on `ScannerMemory` of `@leyyo/scanner/testing`, which knows the EICAR test
 * string; what only clamd shows is quoted (`kind: 'code'`). `npm run examples:generate scanners`
 * (`commands/examples.cjs`) runs them; their outputs go into `scanners.generated.json`.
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
      'A virus scanner is a data source like a database or a bucket: a named connection, set up once in `main.ts` with its driver (`ScannerClamav.configure(SCANNER_CLAMAV_CONFIG)` reads `SCANNER_CLAMAV_*`), opened by `ScannerHost` when the application starts and closed when it stops; a required one that cannot open stops the start. `scanners.scan(source)` scans the content with every attached connection; `scanners.get(name?)` gives one connection (`main` without a name), whose `scan(source)` asks only it. The content is the bytes (`Uint8Array`, a `Buffer`) or a stream of byte chunks (`ScanSource`). The answer is a `ScanResult`: `verdict` (`clean` or `infected`, the literal `ScanVerdict`, `ScanVerdictItems` to iterate), `threats` (the names the scanner gave, once each) and `engines` (the connections that scanned). In tests, `ScannerMemory` of `@leyyo/scanner/testing` stands for the scanner: it knows one virus, the EICAR anti-virus test string (`EICAR`, harmless), reported as `Eicar-Test-Signature` (`EICAR_THREAT`) as clamd names it, and finds everything else clean.',
    examples: [
      {
        id: 'scanners-connect',
        title: 'A rider’s document, then the EICAR test file',
        intro: 'The memory scanner here; the same code runs on clamd.',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { EICAR, EICAR_THREAT, ScannerMemory } from '@leyyo/scanner/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [ScannerHost],
  setup: () => void ScannerMemory.create().configure({}).attach(), // main.ts: ScannerClamav.configure(SCANNER_CLAMAV_CONFIG)
});
const licence = new TextEncoder().encode('%PDF-1.7\\nDriving licence of rider u-7\\n');
out('a clean document', await scanners.scan(licence));
const result = await scanners.scan(Buffer.from('attachment: ' + EICAR, 'latin1'));
out('the EICAR test file', result);
out('the threat of the memory scanner', result.threats[0] === EICAR_THREAT);
out('one connection', { name: scanners.get().name, tech: scanners.get().tech, isConnected: scanners.get().isConnected });
await app.stop();`,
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
      '`@IsVirusFree()` (`leyyo.scanner.IsVirusFree`) goes on a field that holds the `ScanResult` of the content: `clean` passes, `infected` fails with "Contains a virus" (`IsVirusFree#infected`), and a missing value or anything that is not a scan result (an unknown verdict, threats that are not texts, no engine) fails with "Must be scanned for viruses" (`IsVirusFree#not-scanned`). It runs on an empty field too (`runOnEmpty`), so a field nobody filled never passes. The validator stays synchronous: it checks a result, it never scans. The scan is put into the field by the code that ran it, or by `fileProber.check` of `@leyyo/bucket-probe`, which scans when a field of the class has this rule.',
    examples: [
      {
        id: 'scanners-validator',
        title: 'The end of an upload, with its scan result',
        intro: 'Four values of the field; only a clean result passes.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Fqn, parseInput, type ValidationError } from '@leyyo/core';
import { IsVirusFree, type ScanResult } from '@leyyo/scanner';

const FQN = defineNamespace('velo.riders');

@Fqn(FQN)
class LicenceUploaded {
  @Field('string') key!: string;
  @Field('unknown') @IsVirusFree() scan!: ScanResult;
}

const check = (scan: unknown): unknown => {
  try {
    parseInput({ key: 'licences/u-7.pdf', scan }, LicenceUploaded);
    return 'passes';
  } catch (e) {
    return (e as ValidationError).items.map((i) => String(i.params['path']) + ': ' + i.message);
  }
};
out('clean', check({ verdict: 'clean', threats: [], engines: ['main'] }));
out('infected', check({ verdict: 'infected', threats: ['Eicar-Test-Signature'], engines: ['main'] }));
out('never scanned', check(undefined));
out('a result no engine gave', check({ verdict: 'clean', threats: [], engines: [] }));`,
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
        intro: 'The service scans and refuses an infected file with a 422 of its own.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { InjectScanner, ScannerHost, scanners, type ScannerBase } from '@leyyo/scanner';
import { EICAR, ScannerMemory } from '@leyyo/scanner/testing';
import { testKit } from '@leyyo/test';

@Injectable()
class LicenceService {
  @InjectScanner('licences') accessor scanner!: ScannerBase;

  async accept(file: Uint8Array): Promise<string> {
    const result = await this.scanner.scan(file);
    return result.verdict === 'clean' ? 'stored' : 'refused: ' + result.threats.join(', ');
  }
}

const app = await testKit.app({
  classes: [ScannerHost, LicenceService],
  setup: () => void ScannerMemory.create('licences').configure({}).attach(), // ScannerClamav.named('licences')...
});
const service = app.get(LicenceService);
out('a clean file', await service.accept(new Uint8Array([0x25, 0x50, 0x44, 0x46])));
out('the EICAR file', await service.accept(Buffer.from(EICAR, 'latin1')));
out('find and list', { found: scanners.find('licences')?.name, missing: scanners.find('other') ?? null, all: scanners.list().map((s) => s.name) });
out('get of a name nobody attached', testTool.codeOf(() => scanners.get('other')));
await app.stop();`,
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
          'The EICAR string split over two chunks is still found; then the mistakes a stream meets.',
        kind: 'run',
        logs: false,
        code: `import { Readable } from 'node:stream';
import { testTool } from '@leyyo/core/testing';
import { ScannerHost, scanners } from '@leyyo/scanner';
import { EICAR, ScannerMemory } from '@leyyo/scanner/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({ classes: [ScannerHost], setup: () => void ScannerMemory.create().configure({}).attach() });
const evil = Buffer.from('ride,minutes\\nr-1001,42\\n' + EICAR, 'latin1');
const split = () => Readable.from([evil.subarray(0, 30), evil.subarray(30)]); // two chunks, the string across them
out('a stream, one scanner', await scanners.scan(split()));
out('a stream in text mode', await testTool.rejectionCodeOf(scanners.scan(Readable.from(['ride,minutes\\n']))));
out('a text instead of bytes', await testTool.rejectionCodeOf(() => scanners.get().scan('ride,minutes' as unknown as Uint8Array)));
await app.stop();

const two = await testKit.app({
  classes: [ScannerHost],
  setup: () => {
    ScannerMemory.create().configure({}).attach();
    ScannerMemory.create('second').configure({}).attach();
  },
});
out('a stream, two scanners', await testTool.rejectionCodeOf(scanners.scan(split())));
out('the same stream to one of them', (await scanners.get('second').scan(split())).verdict);
await two.stop();`,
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
      'A regulated customer may want every file checked by two scanners (two clamd pools, or clamd and a scanning service later), infected when either finds something. `scanners.scan(bytes)` asks every attached connection at once and merges their results: `infected` when any of them found a threat, the threats of all of them once each, every connection in `engines` in the order they were attached. When one of them fails the whole scan fails with its error: a second opinion that could not be asked is no clean answer.',
    examples: [
      {
        id: 'scanners-engines',
        title: 'Two pools of clamd',
        intro: 'Two memory scanners stand for them.',
        kind: 'run',
        logs: false,
        code: `import { ScannerHost, scanners } from '@leyyo/scanner';
import { EICAR, ScannerMemory } from '@leyyo/scanner/testing';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [ScannerHost],
  setup: () => {
    ScannerMemory.create().configure({}).attach(); // ScannerClamav.configure(SCANNER_CLAMAV_CONFIG)
    ScannerMemory.create('second-opinion').configure({}).attach(); // ScannerClamav.named('second-opinion')...
  },
});
out('clean', await scanners.scan(new TextEncoder().encode('Rental r-1001')));
out('infected', await scanners.scan(Buffer.from(EICAR, 'latin1')));
await app.stop();`,
      },
    ],
    nest: 'Two clients called one after the other and their answers merged by hand.',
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
        title: 'No scanner, a scanner that is not open',
        intro: 'Neither gives an answer; both throw.',
        kind: 'run',
        logs: false,
        code: `import { testTool } from '@leyyo/core/testing';
import { scanners } from '@leyyo/scanner';
import { ScannerMemory } from '@leyyo/scanner/testing';
import { testKit } from '@leyyo/test';

const file = new TextEncoder().encode('Rental r-1001');
out('no scanner attached', await testTool.rejectionCodeOf(scanners.scan(file)));

const scanner = ScannerMemory.create('uploads').configure({}).attach(); // attached, never opened
const error = (await testTool.rejectionOf(scanner.scan(file))) as Error & { params: Record<string, unknown> };
out('a connection that is not open', { error: error.name, status: error.params['$status'], message: error.message, connection: error.params['connection'], op: error.params['op'] });
await testKit.reset();`,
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
      'Every scan opens a TCP connection of its own and sends `zINSTREAM`, then the content in chunks of a 4-byte big-endian length and at most `chunkBytes` bytes, then a chunk of length 0; clamd answers `stream: OK` (clean) or `stream: <name> FOUND` (infected). Many scans run at once and clamd queues them (`MaxThreads`, `MaxQueue`). `timeoutMs` is how long clamd may stay silent while connecting, while it reads the content and before it answers; a slow stream of the caller counts as silence too. clamd refuses content past its `StreamMaxLength` (25 MB by default, up to 4 GB) with `ScanTooLargeError`; raise it in `clamd.conf` (in the official image `CLAMD_CONF_StreamMaxLength=1G`) for large uploads, with `MaxFileSize` and `MaxScanSize`, and keep `chunkBytes` below it. A connection dropped while the content is sent is a `ScannerSystemError`, not unavailable: clamd closes the connection when the content passes its limit, so such a drop never marks the connection down. A scan waits inside the call; a large file is scanned after the upload, in a job of the application, never in a validator (validators are synchronous) or a hook (a hook is told, it cannot stop). Scanners whose verdict comes later (GuardDuty Malware Protection for S3, Microsoft Defender for Storage, as a tag of the object or an event) need another operation, `scanObject`, and are planned.',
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
      '`ScannerHost` gives every connection a non-critical health check, `scanner-<name>` (`ping()`, clamd’s `PING`): a scanner that is down makes the service `DEGRADED`, it never restarts every pod. `scannerMetrics` counts every scan in `scanner_scans_total{connection, result}` (`clean`, `infected` or `error`, the `ScanOutcome`) and times it in `scanner_scan_duration_seconds{connection}`, created at their first use through the core, so they reach the endpoints once the application imports `@leyyo/app-infra`; a scan that ended without a verdict counts as `error`, also when the caller’s own stream failed (its error still comes back as it is). A developer error (a source that is no bytes) is thrown before the scan and counts nothing. A label never holds a threat name, a file name or the content. A hook (`scanners.hook(...)`, a `ScannerHook`, or `.hook(...)` of one setup) is told when a connection opens and closes, with how it was configured; a failing hook never fails `connect` or `close`.',
    examples: [
      {
        id: 'scanners-operations',
        title: 'What the platform sees of the scanner',
        intro:
          'The recorder of the test kit stands for `@leyyo/app-infra`; a hook keeps the events.',
        kind: 'run',
        logs: false,
        code: `import { createReadStream } from 'node:fs';
import { testTool } from '@leyyo/core/testing';
import { ScannerHost, scanners } from '@leyyo/scanner';
import { EICAR, ScannerMemory } from '@leyyo/scanner/testing';
import { testKit } from '@leyyo/test';

const infra = testTool.infra().plug(); // stands for @leyyo/app-infra
const heard: unknown[] = [];
const app = await testKit.app({
  classes: [ScannerHost],
  setup: () => {
    scanners.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, given: e.given }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    ScannerMemory.create().configure({}).attach();
  },
});
await scanners.scan(new TextEncoder().encode('Rental r-1001'));
await scanners.scan(Buffer.from(EICAR, 'latin1'));
const failed = await scanners.scan(createReadStream('/velo/exports/missing.csv')).catch((e: { code?: string }) => e.code); // the caller's stream fails
out('a stream that failed, its own error', failed);
const check = infra.checks.get('scanner-main');
out('the health check', { name: check?.name, critical: check?.critical ?? true, result: await check?.check(new AbortController().signal).then(() => 'UP', () => 'DOWN') });
out('the metrics', infra.metrics.get('scanner_scans_total')?.calls.map((c) => ({ labels: c.labels, value: c.value })));
await app.stop();
out('the hook heard', heard);`,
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
      'A scanner the platform has no driver for gets one by extending `ScannerBase<N, O, C>` (`N` its client, `O` its options, extending `ScannerOptions` with `timeoutMs`, `C` its config, `O` by default) with a setup of `ScannerSetup` and a static `create(name?)`. It writes `open` (make the client and check that the scanner answers; read the options with `resolved()` there, never in the constructor), `shut`, `check` (the cheapest call, for the health check), `inspect(native, source)` (scan and give a `ScanFinding`, `{ verdict, threats }`; throw when there is no verdict) and `errorClassOf(e)` (its library’s errors as one of the classes, a `ScannerErrorClass`; `isNetworkCode(code)` tells Node’s codes of a server that cannot be reached). The base gives the rest: names (`SCANNER_DEFAULT_NAME`, `main`), the setup (`ScannerSettings`, `ScannerFactory`), the pool, injection, the checks of the source and of the verdict, metrics, health, hooks and `mapError`. Its config follows the `dsr` rule: `Scanner{Driver}Config`, `SCANNER_{DRIVER}_*`, the host and the credentials sealed. `scannerSuite({ attach, timeoutMs })` of `@leyyo/scanner/testing` (`ScannerSuiteTarget`, Vitest an optional peer) is the shared suite every driver passes: a ping, clean bytes, empty content, the EICAR string as bytes and split over a stream, a clean stream of several chunks.',
    examples: [
      {
        id: 'scanners-own-driver',
        title: 'The shape of a driver',
        intro:
          'What a driver writes; `ScannerMemory` of `@leyyo/scanner/testing` is a complete one to read.',
        kind: 'code',
        source: 'scanner-mono/workspaces/base/README.md, workspaces/clamav/src/clamav.ts',
        code: `import type { HookSet } from '@leyyo/core';
import { ScannerBase, ScannerSetup, ScannerQuotaError, ScannerUnavailableError, type ScanFinding, type ScannerErrorClass, type ScannerHook, type ScannerOptions, type ScannerSettings, type ScanSource } from '@leyyo/scanner';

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
  protected async inspect(native: AcmeClient, source: ScanSource): Promise<ScanFinding> {
    const answer = await native.scan(source);
    if (answer.status === 'found') return { verdict: 'infected', threats: answer.names };
    if (answer.status === 'ok') return { verdict: 'clean', threats: [] };
    throw new AcmeNoVerdict(answer); // never clean without a verdict
  }
  protected errorClassOf(e: unknown): ScannerErrorClass | undefined {
    if (isAcmeThrottled(e)) return ScannerQuotaError;
    return this.isNetworkCode((e as { code?: unknown }).code) ? ScannerUnavailableError : undefined;
  }
}

// test/acme.test.ts: runs only with SCANNER_ACME_ENDPOINT set
scannerSuite({ attach: (name) => ScannerAcme.create(name).configure({ endpoint: process.env.SCANNER_ACME_ENDPOINT! }).attach() });`,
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
    does: 'the connection’s name (`main` without one) and its driver (`clamav`, `memory`)',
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
    does: 'every connection at once, merged; a stream with one connection only',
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
    does: 'of `@leyyo/scanner/testing`: the test string, its threat name, the memory scanner (its `native` is `ScannerMemoryStats`, `{ scans }`)',
  },
];

/** The keys of ClamAV, with the field, the default and whether it changes while running. */
export const SCANNERS_CLAMAV_KEYS: readonly {
  key: string;
  field: string;
  value: string;
  changes: string;
}[] = [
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

/** The developer errors of the two packages. */
export const SCANNERS_DEV_ERRORS: readonly { pkg: string; keys: readonly string[] }[] = [
  {
    pkg: '@leyyo/scanner',
    keys: [
      'leyyo.scanner.none-attached',
      'leyyo.scanner.stream-to-many',
      'leyyo.scanner.invalid-source',
      'leyyo.scanner.invalid-chunk',
      'leyyo.scanner.not-found',
      'leyyo.scanner.wrong-class',
      'leyyo.scanner.not-open',
      'leyyo.scanner.invalid-name',
      'leyyo.scanner.missing-options',
      'leyyo.scanner.duplicate-name',
    ],
  },
  { pkg: '@leyyo/scanner-clamav', keys: ['leyyo.scanner.clamav.invalid-option'] },
];
