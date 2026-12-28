/**
 * The steps of the tutorial "Photos and documents" (`/tutorial-uploads/`), run for real by
 * `npm run cli:generate` (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the
 * live screen tutorial, in the project it left (`my-api`): a rider reports a damaged bike with a
 * photo in a multipart form (`@Upload` of `@leyyo/common-http` with a size limit and media types,
 * then the bytes checked by `@leyyo/file-probe` and `@leyyo/file-upload`); the photo is kept in a
 * bucket of `@leyyo/bucket-fs` behind a small file hook of `@leyyo/file`, and the report, a new
 * entity, keeps it as a file relation whose view is a `FileLookup`; the lookup's link is signed by
 * the bucket and opened by a route of `@leyyo/file-download`; the desk files a contract through a
 * chunked upload (`@leyyo/file-chunked`, tus) with its chunks as system records of the entity
 * store on PostgreSQL (`@leyyo/file-chunked-records`) and resumes it after a cut; a test runs it all on a real port, and
 * `npm run check` passes at the end.
 *
 * The server runs with `npm run dev` on the test containers (`tutorial-servers.ts`), as in the
 * tutorials before. The photo and the contract are made by a hidden script (`.make-files.cjs`). The
 * ids of the files, the upload's id and the expiry and signature of a link change on every run;
 * the page masks them with `…`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';
import { QUEUE_PASSWORD, startDevWith } from './tutorial-servers.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/**
 * The password of the record store's PostgreSQL: from the generator's environment, else from the
 * Env block of the test containers' README (as in the entities tutorial).
 */
const POSTGRES_PASSWORD = `\${SQL_POSTGRES_FLEET_PASSWORD:-$(grep -m1 '^SQL_POSTGRES_PASSWORD=' "$HOME/projects/leyyo/docker-compose/test-containers/README.md" | cut -d= -f2-)}`;

/** The passwords a command of the run gets, even if `.env` was edited. */
const WITH_PASSWORD = `export SQL_POSTGRES_FLEET_PASSWORD="${POSTGRES_PASSWORD}" QUEUE_PGBOSS_PASSWORD="${QUEUE_PASSWORD}"`;

/** Starts `npm run dev` once port 8040 is free and the containers run (`tutorial-servers.ts`). */
const START_DEV = startDevWith('/bikes', [WITH_PASSWORD]);

/** Stops the dev server, as the tutorials before stop it. */
const STOP_DEV = [
  'kill -- -$(cat dev.pid) 2>/dev/null',
  'for i in $(seq 1 40); do kill -0 -$(cat dev.pid) 2>/dev/null || break; sleep 0.5; done',
  'for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:8040/hello || break; sleep 0.5; done',
  'here=$(pwd -P); for p in $(lsof -t -nP -iTCP:8040 -sTCP:LISTEN); do lsof -a -p $p -d cwd -Fn | grep -qx "n$here" && kill $p; done; sleep 1',
  'rm -f dev.pid',
].join('; ');

/**
 * Prints an answer of `curl -i` (on its input): the status line, the headers named as arguments
 * and the body, a JSON body indented. What changes on every run is masked: the ids of the files
 * (UUIDs), the upload's id (`.upload`), the expiry and the signature of a link, the times of a
 * write; the time and the correlation id of an error are left out.
 */
const ANSWER_PRINTER = `const fs = require('node:fs');
const shown = new Set(process.argv.slice(2).map((h) => h.toLowerCase()));
let upload = '';
try {
  upload = fs.readFileSync('.upload', 'utf8').trim();
} catch {}
const mask = (text) => {
  const out = text
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '…')
    .replace(/expires=\\d+/g, 'expires=…')
    .replace(/signature=[\\w-]+/g, 'signature=…');
  return upload === '' ? out : out.split(upload).join('…');
};
const walk = (value) => {
  if (Array.isArray(value)) return value.map(walk);
  if (typeof value === 'string') return mask(value);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'time' && key !== 'correlation')
      .map(([key, v]) => [key, key === 'createdAt' || key === 'updatedAt' ? '…' : walk(v)]),
  );
};
const blocks = fs.readFileSync(0, 'utf8').split(/\\r?\\n\\r?\\n/);
while (blocks.length > 1 && /^HTTP\\/[\\d.]+ 100/.test(blocks[0])) blocks.shift();
const [head = '', ...rest] = blocks;
const [status = '', ...headers] = head.split(/\\r?\\n/);
console.log(status.trim());
for (const line of headers) {
  if (shown.has(line.split(':')[0].toLowerCase())) console.log(mask(line.trim()));
}
const body = rest.join('\\n\\n').trim();
if (body !== '') {
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    console.log(mask(body));
  }
  if (parsed !== undefined) console.log(JSON.stringify(walk(parsed), null, 2));
}
`;

/**
 * Makes the files of the steps: \`scratch.png\`, a real PNG of 1280×960 (the rider's photo);
 * \`frame-full.jpg\`, 3 MB straight from a camera; \`frame.heic\`, a photo of an iPhone;
 * \`invoice.png\`, a web page saved under an image's name; \`contract-b21.pdf\`, 1,200,000 bytes
 * that start and end as a PDF.
 */
const FILES_MAKER = `const fs = require('node:fs');
const zlib = require('node:zlib');
const crc = (buf) => {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
};
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};
const width = 1280;
const height = 960;
const rows = Buffer.alloc((width * 3 + 1) * height);
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const at = y * (width * 3 + 1) + 1 + x * 3;
    const scratch = Math.abs(y - 300 - x * 0.4) < 3 && x > 400 && x < 900;
    rows[at] = scratch ? 230 : 40;
    rows[at + 1] = scratch ? 230 : 90;
    rows[at + 2] = scratch ? 230 : 160;
  }
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(width, 0);
ihdr.writeUInt32BE(height, 4);
ihdr[8] = 8;
ihdr[9] = 2;
fs.writeFileSync(
  'scratch.png',
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);
const jpeg = Buffer.alloc(3_000_000, 0x55);
Buffer.from([0xff, 0xd8, 0xff, 0xe0]).copy(jpeg, 0);
fs.writeFileSync('frame-full.jpg', jpeg);
const heic = Buffer.alloc(40_000, 0);
Buffer.from('\\0\\0\\0\\x18ftypheic', 'latin1').copy(heic, 0);
fs.writeFileSync('frame.heic', heic);
fs.writeFileSync('invoice.png', '<!doctype html><script>fetch("/steal?c=" + document.cookie)</script>');
const pdf = Buffer.alloc(1_200_000, 0x20);
pdf.write('%PDF-1.7\\n%Velo rental contract, bike b-21\\n', 0, 'latin1');
pdf.write('\\n%%EOF\\n', pdf.length - 7, 'latin1');
fs.writeFileSync('contract-b21.pdf', pdf);
`;

/** The people of the tutorial, as `test/tokens.ts` knows them. */
type Person = 'ada' | 'desk';

/** A command as the page shows it, and as it runs. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

/** The token of a person: `$ADA` on the page, a file of the run (a token changes on every run). */
const shownToken = (person: Person): string => `$${person.toUpperCase()}`;
const runToken = (person: Person): string => `$(cat .${person}.token)`;

/** Signs tokens: `ADA=$(...)` on the page, a file of the run. */
const tokens = (...people: readonly Person[]): Call => ({
  shown: people
    .map((p) => `${p.toUpperCase()}=$(node --env-file=.env test/tokens.ts ${p})`)
    .join('\n'),
  run: people.map((p) => `node --env-file=.env test/tokens.ts ${p} > .${p}.token`).join(' && '),
});

interface CurlOptions {
  /** Sends the token of this person. */
  readonly as?: Person;
  /** The headers of the answer the page shows. */
  readonly headers?: readonly string[];
  /** Reads the body from the input (a chunk): the command before the pipe, as shown and as run. */
  readonly input?: { readonly shown: string; readonly run: string };
  /** The address as shown, when it is not the one that runs (`$UPLOAD`, `$LINK`). */
  readonly shownUrl?: string;
}

/**
 * A curl that shows its answer with `-i`: the page shows the status line, the headers that matter
 * and the body; the run masks what changes on every run (`.answer.cjs`).
 */
const curl = (args: string, url: string, options: CurlOptions = {}): Call => {
  const auth = (token: string): string =>
    options.as === undefined ? '' : ` -H "authorization: Bearer ${token}"`;
  const shownAuth = options.as === undefined ? '' : auth(shownToken(options.as));
  const runAuth = options.as === undefined ? '' : auth(runToken(options.as));
  const head = args.startsWith('-I') ? '' : '-i ';
  const flags = `${head}${args}`.trim();
  const shownLine = `curl ${flags} ${options.shownUrl ?? url}${shownAuth}`;
  const runLine = `curl -s ${flags} ${url}${runAuth}`;
  const printer = `node .answer.cjs ${(options.headers ?? []).join(' ')}`.trimEnd();
  return {
    shown: options.input === undefined ? shownLine : `${options.input.shown} |\n  ${shownLine}`,
    run: `set -o pipefail; ${options.input === undefined ? '' : `${options.input.run} | `}${runLine} | ${printer}`,
  };
};

const INSTALL = (packages: string): string =>
  `npm install --no-audit --no-fund --loglevel=error ${packages} > /dev/null`;

/**
 * Changes a file of the tutorials before by its text: each pair replaces its first text with the
 * second. Fails when a text is not there, so a change of those tutorials is seen here.
 */
const swap = (file: string, pairs: readonly (readonly [string, string])[]): string =>
  `node -e '${`const fs = require("node:fs");
let text = fs.readFileSync(${JSON.stringify(file)}, "utf8");
for (const [from, to] of ${JSON.stringify(pairs)}) {
  if (!text.includes(from)) throw new Error(${JSON.stringify(file)} + ": not found: " + from);
  text = text.split(from).join(to);
}
fs.writeFileSync(${JSON.stringify(file)}, text);`.replaceAll("'", "'\\''")}'`;

/** `src/main.ts` imports the damage reports. */
const MAIN_REPORTS = swap('src/main.ts', [
  [
    "import './desk-screen.listener.ts';\n",
    "import './desk-screen.listener.ts';\nimport './damage-report.controller.ts';\n",
  ],
]);

/** `src/main.ts` keeps the files in a bucket, behind the file hook. */
const MAIN_FILES = swap('src/main.ts', [
  [
    "import { brokerHookTransport, brokers } from '@leyyo/broker';\n",
    "import { brokerHookTransport, brokers } from '@leyyo/broker';\nimport { BUCKET_FS_CONFIG, BucketFs } from '@leyyo/bucket-fs';\n",
  ],
  [
    "import { attach } from './leyyo/attach.ts';\n",
    "import { attach } from './leyyo/attach.ts';\nimport { VeloFileHook } from './velo-file.hook.ts';\n",
  ],
  ["import './brand.repo.ts';\n", "import './brand.repo.ts';\nimport './damage-report.repo.ts';\n"],
  [
    'BrokerKafka.create()',
    "// Velo's files: a folder as a bucket (BUCKET_FS_FILES_*), and the hook that keeps them there.\nBucketFs.create('files').configure(BUCKET_FS_CONFIG).attach();\nVeloFileHook.create().attach();\nBrokerKafka.create()",
  ],
]);

/** `src/main.ts` opens the files by their signed links. */
const MAIN_LINKS = swap('src/main.ts', [
  [
    "import './damage-report.controller.ts';\n",
    "import './damage-report.controller.ts';\nimport './files.controller.ts';\n",
  ],
]);

/** `src/main.ts` takes contracts in chunks. */
const MAIN_CHUNKED = swap('src/main.ts', [
  [
    "import { dataProtection } from '@leyyo/protect';\n",
    "import { ChunkedUploader } from '@leyyo/file-chunked';\nimport { ChunkedRecords } from '@leyyo/file-chunked-records';\nimport { dataProtection } from '@leyyo/protect';\n",
  ],
  [
    "import './files.controller.ts';\n",
    "import './files.controller.ts';\nimport './contract.controller.ts';\n",
  ],
  [
    'VeloFileHook.create().attach();\n',
    "VeloFileHook.create().attach();\n// The chunks of an upload wait in the record store (PostgreSQL) until the last one came; the\n// file goes to the hook.\nChunkedRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach();\nChunkedUploader.create().hook('main').attach();\n",
  ],
]);

/** The desk may file contracts. */
const GRANTS_SWAP = swap('src/velo-security.provider.ts', [
  [
    "  's-0001': { permissions: ['bike:manage', 'brand:manage', 'rental:see-all', 'receipt:see'] },",
    "  's-0001': {\n    permissions: ['bike:manage', 'brand:manage', 'contract:file', 'rental:see-all', 'receipt:see'],\n  },",
  ],
]);

/** The keys of the bucket. The secret of the links is a value of the developer machine. */
const ENV_FILES = `BUCKET_FS_FILES_NAME=files
BUCKET_FS_FILES_ROOT=data
BUCKET_FS_FILES_SHOULD_CREATE=true
BUCKET_FS_FILES_LINK_BASE_URL=http://localhost:8040/files
BUCKET_FS_FILES_LINK_SECRET=a-dev-secret-of-velo-files-32-bytes-or-more
`;

// ---------------------------------------------------------------------------------------------
// The files of the steps, as the reader writes them.

const DAMAGE_REPORT_DTO = `import { Field, Fqn } from '@leyyo/core';
import { Path, Upload, type HttpFile } from '@leyyo/common-http';
import type { DisplayLookup } from '@leyyo/entity-types';
import type { FileLookup } from '@leyyo/file-types';
import { MediaTypeIn } from '@leyyo/file-upload';
import type { PlainText } from '@leyyo/rule-types';
import { FQN } from './leyyo/namespace.ts';

/** The photos a damage report takes, by the type the client sends and by what the bytes are. */
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** What the rider's app sends to report a damaged bike: a multipart form. */
@Fqn(FQN)
export class DamageReportForm {
  @Field('leyyo.core.PlainText')
  bikeId!: string;

  @Field('leyyo.core.PlainText | undefined')
  note?: string;
  /** At most 2 MB, of a type the field takes: 413 and 422 before the handler runs. */
  @Upload({ maxSizeBytes: 2_000_000, types: PHOTO_TYPES })
  @Field('leyyo.http.HttpFile')
  photo!: HttpFile;
}

/** What the bytes of a photo must be, whatever the client said they are. */
@Fqn(FQN)
export class DamagePhotoContent {
  @Field('string')
  @MediaTypeIn({ allow: PHOTO_TYPES })
  mediaType!: string;

  @Field('number')
  sizeBytes!: number;

  @Field('number | undefined')
  width?: number;

  @Field('number | undefined')
  height?: number;
}

/** A damage report by its id: \`GET /damage-reports/:id\`. */
@Fqn(FQN)
export class DamageReportRef {
  @Path()
  @Field('leyyo.core.PlainText')
  id!: string;
}

/** A damage report as the rider and the desk read it: the bike and the photo as their lookups. */
export interface DamageReportView {
  id: PlainText;
  bike: DisplayLookup;
  note?: PlainText;
  photo: FileLookup;
  createdAt: PlainText;
}
`;

const DAMAGE_REPORT_CONTROLLER_1 = `import { Fqn } from '@leyyo/core';
import { Post } from '@leyyo/common-http';
import { fileProber } from '@leyyo/file-probe';
import { Authenticate, HasPermission, LoadPermissions, Resource } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { DamagePhotoContent, type DamageReportForm } from './damage-report.dto.ts';
import { FQN } from './leyyo/namespace.ts';

/** Damage reports: a rider who may rent (\`rental:create\`) reports a bike with a photo. */
@Controller({ path: '/damage-reports' })
@Fqn(FQN)
@Resource('rental')
@Authenticate()
@LoadPermissions()
export class DamageReportController {
  /** Takes the photo; answers what its bytes are. */
  @Post()
  @HasPermission('create')
  async report(input: DamageReportForm): Promise<DamagePhotoContent> {
    // In memory: @Upload let at most 2 MB in.
    const bytes = new Uint8Array(await input.photo.arrayBuffer());
    // What the bytes are, never what the client said: 422 for a page named .png.
    return fileProber.check<DamagePhotoContent>(DamagePhotoContent, {
      head: bytes.subarray(0, fileProber.headBytes),
      sizeBytes: bytes.length,
    });
  }
}
`;

const VELO_FILE_HOOK = `import { randomUUID } from 'node:crypto';
import { buckets, type BucketBase, type BucketObjectInfo } from '@leyyo/bucket';
import {
  FileHook,
  FileHookSetup,
  mediaTypes,
  type FileContent,
  type FileSaveInput,
} from '@leyyo/file';
import type { FileLookup } from '@leyyo/file-types';

/** How long the link of a lookup opens its file: ten minutes. */
const LINK_SECONDS = 600;

/**
 * Velo's files, until the company has a file service: each file is an object of the bucket
 * \`files\` under its id, with its name in the metadata. A file service would also expire the
 * files no record claimed; this hook keeps every file until it is deleted.
 */
export class VeloFileHook extends FileHook {
  static create(name?: string): FileHookSetup<VeloFileHook> {
    return new FileHookSetup(name, (n) => new VeloFileHook(n));
  }

  async lookups(ids: readonly string[]): Promise<FileLookup[]> {
    const found = await Promise.all(
      ids.map(async (id) => ((await this._files.exists(id)) ? this._files.stat(id) : undefined)),
    );
    return Promise.all(found.filter((i) => i !== undefined).map((i) => this._lookupOf(i)));
  }

  async save(content: FileContent, input: FileSaveInput): Promise<FileLookup> {
    // A retried upload saves under the same key, so it gets the same file.
    const id = input.idempotencyKey ?? randomUUID();
    await this._files.put(id, content, {
      contentType: input.mimeType,
      metadata: { name: input.name },
    });
    return this._lookupOf(await this._files.stat(id));
  }

  claim(): Promise<void> {
    return Promise.resolve(); // every file is kept: nothing expires here
  }

  release(): Promise<void> {
    return Promise.resolve();
  }

  async delete(ids: readonly string[]): Promise<void> {
    await this._files.deleteMany(ids);
  }

  private get _files(): BucketBase {
    return buckets.get('files');
  }

  /** The lookup of a stored file, with a signed link that opens it for ten minutes. */
  private async _lookupOf(info: BucketObjectInfo): Promise<FileLookup> {
    const disposition = mediaTypes.isInlineSafe(info.contentType) ? 'inline' : 'attachment';
    return {
      id: info.key,
      name: info.metadata['name'] ?? info.key,
      mimeType: info.contentType,
      sizeBytes: info.size,
      url: await this._files.signUrl(info.key, {
        expiresInSeconds: LINK_SECONDS,
        contentDisposition: disposition,
      }),
    };
  }
}
`;

const DAMAGE_REPORT_ENTITY = `import { Field, Infer } from '@leyyo/core';
import { Entity, FileRelation, Relation } from '@leyyo/entity';
import type { BaseRef } from '@leyyo/entity-types';
import type { FileRef } from '@leyyo/file-types';
import type { PlainText } from '@leyyo/rule-types';
import { Bike } from './bike.entity.ts';
import { FQN } from './leyyo/namespace.ts';

/** What a rider reported of a bike: \`velo.rentals.DamageReport\`; \`createdBy\` says who. */
@Entity(FQN, { mode: 'current' })
@Infer()
export class DamageReport {
  /** Counted: 1, 2, 3, ... */
  id!: PlainText;
  /** The bike, stored as its ref and shown as its lookup. */
  @Field('object')
  @Relation(() => Bike)
  bike!: BaseRef;
  /** What the rider says happened. */
  note?: PlainText<{ max: 500 }>;
  /** The photo, kept by the file hook: only its id is stored, a read shows its lookup. */
  @Field('object')
  @FileRelation()
  photo!: FileRef;
}
`;

const DAMAGE_REPORT_REPO = `import { Repo } from '@leyyo/entity';
import { DamageReport } from './damage-report.entity.ts';

/** The damage reports, in the collection \`damage_reports\` of the record store \`main\`. */
export class DamageReportRepo extends Repo<DamageReport> {
  constructor() {
    super(DamageReport, { collection: 'damage_reports', ids: 'counter' });
  }
}

export const damageReportRepo = new DamageReportRepo();
`;

const DAMAGE_REPORT_CONTROLLER_2 = `import { Readable } from 'node:stream';
import { Fqn } from '@leyyo/core';
import { Get, Post } from '@leyyo/common-http';
import type { StoredRecord } from '@leyyo/entity';
import { fileHooks } from '@leyyo/file';
import { fileProber } from '@leyyo/file-probe';
import { Authenticate, HasPermission, LoadPermissions, Resource } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { bikeRepo } from './bike.repo.ts';
import {
  DamagePhotoContent,
  type DamageReportForm,
  type DamageReportRef,
  type DamageReportView,
} from './damage-report.dto.ts';
import type { DamageReport } from './damage-report.entity.ts';
import { damageReportRepo } from './damage-report.repo.ts';
import { FQN } from './leyyo/namespace.ts';

/**
 * Damage reports: a rider who may rent (\`rental:create\`) reports a bike with a photo; the desk,
 * which sees every rental (\`rental:see-all\`), reads them.
 */
@Controller({ path: '/damage-reports' })
@Fqn(FQN)
@Resource('rental')
@Authenticate()
@LoadPermissions()
export class DamageReportController {
  /** Keeps the photo and the report; answers the report as the desk will read it. */
  @Post()
  @HasPermission('create')
  async report(input: DamageReportForm): Promise<DamageReportView> {
    // An unknown bike stops here (404), before a photo is kept for nothing.
    await bikeRepo.get(input.bikeId);
    const bytes = new Uint8Array(await input.photo.arrayBuffer());
    const content = await fileProber.check<DamagePhotoContent>(DamagePhotoContent, {
      head: bytes.subarray(0, fileProber.headBytes),
      sizeBytes: bytes.length,
    });
    const photo = await fileHooks.get().save(Readable.from([bytes]), {
      name: input.photo.name,
      mimeType: content.mediaType,
      sizeBytes: bytes.length,
    });
    const report = await damageReportRepo.insert({
      bike: { id: input.bikeId },
      photo: { id: photo.id },
      ...(input.note === undefined ? {} : { note: input.note }),
    });
    return this._view(report);
  }

  /** A report, with the bike and the photo as their lookups. */
  @Get('/:id')
  @HasPermission('see-all')
  async get(input: DamageReportRef): Promise<DamageReportView> {
    return this._view(await damageReportRepo.get(input.id));
  }

  /** The view of a report: a plain document, whose shape \`DamageReportView\` names. */
  private async _view(report: StoredRecord<DamageReport>): Promise<DamageReportView> {
    return (await damageReportRepo.viewOf(report)) as unknown as DamageReportView;
  }
}
`;

const FILE_LINK_ERROR = `import { ErrorDef, ForbiddenError } from '@leyyo/core';
import { FQN } from '../leyyo/namespace.ts';

/** A link to a file whose signature is wrong, or whose time ran out. */
@ErrorDef(FQN, { message: 'The link to the file is not valid, or it expired' })
export class FileLinkError extends ForbiddenError {}
`;

const FILES_CONTROLLER = `import { Fqn, type HandlerContext } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { InjectBucket } from '@leyyo/bucket';
import { BucketFs } from '@leyyo/bucket-fs';
import { FileDownload } from '@leyyo/file-download';
import { Public } from '@leyyo/security';
import { Controller, HTTP_REQUEST } from '@leyyo/server';
import { FileLinkError } from './errors/file-link.error.ts';
import type { FileKey, FileLink } from './files.dto.ts';
import { FQN } from './leyyo/namespace.ts';

/**
 * The links of the bucket \`files\`: \`/files/:id?method=get&expires=...&signature=...\`. The
 * signature is the permission, so the route is open; the bytes are streamed, with ranges.
 */
@Controller({ path: '/files' })
@Fqn(FQN)
@Public()
export class FilesController {
  @InjectBucket(BucketFs, 'files')
  accessor files!: BucketFs;

  /** The file of a signed link; 403 for a link that was changed or expired. */
  @Get('/:id')
  @FileDownload({ bucket: 'files' })
  async open(_input: FileLink, ctx: HandlerContext): Promise<FileKey> {
    const request = ctx.get(HTTP_REQUEST);
    const query = new URLSearchParams(request.query as Record<string, string>);
    const link = this.files.checkLink(\`\${request.path}?\${query.toString()}\`, 'get');
    if (link === undefined) {
      throw new FileLinkError();
    }
    const info = await this.files.stat(link.key);
    const name = info.metadata['name'];
    return name === undefined ? { key: link.key } : { key: link.key, name };
  }
}
`;

const FILES_DTO = `import type { Integer, PlainText } from '@leyyo/rule-types';

/** What a signed link of the bucket carries; \`checkLink\` checks it as a whole. */
export interface FileLink {
  id: PlainText;
  method: PlainText;
  expires: Integer;
  signature: PlainText;
  disposition?: PlainText;
}

/** What \`@FileDownload\` streams: the key in the bucket, and the name the file is sent under. */
export interface FileKey {
  key: PlainText;
  name?: PlainText;
}
`;

const CONTRACT_CONTROLLER = `import { Field, Fqn } from '@leyyo/core';
import { ChunkedUpload, type ChunkedFile } from '@leyyo/file-chunked';
import type { FileLookup } from '@leyyo/file-types';
import { IsFileName, MediaTypeIn } from '@leyyo/file-upload';
import { Authenticate, HasPermission, LoadPermissions, Resource } from '@leyyo/security';
import { Controller } from '@leyyo/server';
import { FQN } from './leyyo/namespace.ts';

/** What the desk declares when a contract starts: checked before a byte is sent. */
@Fqn(FQN)
export class ContractStart {
  @Field('string')
  @IsFileName()
  name!: string;

  @Field('string')
  @MediaTypeIn({ allow: ['application/pdf'] })
  mediaType!: string;

  @Field('number')
  sizeBytes!: number;
}

/** What the bytes of a contract must be, once they are all there. */
@Fqn(FQN)
export class ContractContent {
  @Field('string')
  @MediaTypeIn({ allow: ['application/pdf'] })
  mediaType!: string;

  @Field('number')
  sizeBytes!: number;
}

/** Rental contracts, filed by the desk (\`contract:file\`) in chunks: \`/contracts\` (tus). */
@Controller({ path: '/contracts' })
@Fqn(FQN)
@Resource('contract')
@Authenticate()
@LoadPermissions()
export class ContractController {
  /** The last chunk came: the contract is saved through the file hook; answers its lookup. */
  @ChunkedUpload({
    chunkSizeBytes: 524_288, // 512 KiB per PATCH, below the body limit of the server (1 MiB)
    maxSizeBytes: 20_000_000,
    rules: { declared: ContractStart, content: ContractContent },
  })
  @HasPermission('file')
  filed(file: ChunkedFile): FileLookup | undefined {
    return file.lookup;
  }
}
`;

const UPLOADS_TEST = `import { strict as assert } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, test } from 'vitest';
import { BucketFs } from '@leyyo/bucket-fs';
import { MemoryRecordStore } from '@leyyo/record/testing';
import { ChunkedUploader, chunkStores } from '@leyyo/file-chunked';
import { NodeHttpProvider } from '@leyyo/server-node';
import { SQL_SQLITE_CONFIG, SqlSqlite } from '@leyyo/sql-sqlite';
import '@leyyo/sql-migrate';
import { vitestKit } from '@leyyo/test/vitest';
import { bikeRepo } from '../src/bike.repo.ts';
import '../src/brand.repo.ts';
import '../src/contract.controller.ts';
import '../src/damage-report.controller.ts';
import '../src/files.controller.ts';
import '../src/literals.ts';
import { VeloFileHook } from '../src/velo-file.hook.ts';
import { attachSecurity, SECURITY_CONFIG, tokenOfTest } from './security.ts';
import type { Person } from './tokens.ts';

/** The first bytes of a PNG of the size: what the probe reads. */
function pngOf(width: number, height: number): Uint8Array {
  const head = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'latin1');
  head.writeUInt32BE(width, 16);
  head.writeUInt32BE(height, 20);
  head[24] = 8;
  head[25] = 2;
  return new Uint8Array(head);
}

describe('photos and documents', () => {
  // A real server on a free port, so fetch sends real multipart forms and tus requests.
  let http: NodeHttpProvider;
  const root = mkdtempSync(join(tmpdir(), 'velo-files-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  vitestKit.useTestApp({
    http: false,
    config: {
      SQL_SQLITE_FILE: ':memory:',
      SQL_MIGRATE_ON_START: 'true',
      RENTALS_HOURLY_EUR: '10',
      ...SECURITY_CONFIG,
    },
    setup: () => {
      http = NodeHttpProvider.create().http({ port: 0, host: '127.0.0.1' }).attach();
      SqlSqlite.create().configure(SQL_SQLITE_CONFIG).attach();
      MemoryRecordStore.create().attach();
      BucketFs.create('files')
        .configure({
          name: 'files',
          root,
          shouldCreate: true,
          link: {
            baseUrl: 'http://127.0.0.1/files',
            secret: 'a-test-secret-of-velo-files-32-bytes-or-more',
          },
        })
        .attach();
      VeloFileHook.create().attach();
      chunkStores.attachMemory();
      ChunkedUploader.create().hook('main').attach();
      attachSecurity();
    },
  });
  const address = (path: string): string =>
    \`http://127.0.0.1:\${(http.native.address() as AddressInfo).port}\${path}\`;
  const auth = async (person: Person): Promise<Record<string, string>> => ({
    authorization: \`Bearer \${await tokenOfTest(person)}\`,
  });

  /** Reports bike b-17 with a photo, as Ada. */
  const report = async (photo: File): Promise<Response> => {
    const form = new FormData();
    form.set('bikeId', 'b-17');
    form.set('photo', photo);
    return fetch(address('/damage-reports'), {
      method: 'POST',
      headers: await auth('ada'),
      body: form,
    });
  };

  test('a report keeps its photo, and the link of its lookup opens it', async () => {
    await bikeRepo.insert({ id: 'b-17', model: 'Trail Blazer 29', kind: 'e-bike' });
    const photo = pngOf(1280, 960);
    const sent = await report(new File([photo], 'scratch.png', { type: 'image/png' }));
    assert.equal(sent.status, 201);

    const read = await fetch(address('/damage-reports/1'), { headers: await auth('desk') });
    const saved = (await read.json()) as {
      bike: { name: string };
      photo: { name: string; mimeType: string; sizeBytes: number; url: string };
    };
    assert.equal(saved.bike.name, 'Trail Blazer 29');
    assert.equal(saved.photo.name, 'scratch.png');
    assert.equal(saved.photo.mimeType, 'image/png');
    assert.equal(saved.photo.sizeBytes, photo.length);

    // The link was signed for another host; the route checks its path and query.
    const link = new URL(saved.photo.url);
    const opened = await fetch(address(link.pathname + link.search));
    assert.equal(opened.status, 200);
    assert.deepEqual(new Uint8Array(await opened.arrayBuffer()), photo);
    link.searchParams.set('expires', String(Number(link.searchParams.get('expires')) + 60));
    const changed = await fetch(address(link.pathname + link.search));
    assert.equal(changed.status, 403);
  });

  test('a web page named .png is refused by its bytes', async () => {
    const page = '<!doctype html><script>steal()</script>';
    const sent = await report(new File([page], 'invoice.png', { type: 'image/png' }));
    assert.equal(sent.status, 422);
    assert.equal(((await sent.json()) as { name: string }).name, 'leyyo.http.UploadContentMismatchError');
  });

  test('a contract goes up in chunks, and goes on after a cut', async () => {
    const pdf = Buffer.alloc(600_000, 0x20);
    pdf.write('%PDF-1.7\\n', 0, 'latin1');
    const tus = { ...(await auth('desk')), 'tus-resumable': '1.0.0' };
    const name = Buffer.from('contract-b17.pdf').toString('base64');
    const created = await fetch(address('/contracts'), {
      method: 'POST',
      headers: {
        ...tus,
        'upload-length': String(pdf.length),
        'upload-metadata': \`filename \${name},filetype \${Buffer.from('application/pdf').toString('base64')}\`,
      },
    });
    assert.equal(created.status, 201);
    const upload = address(created.headers.get('location') ?? '');
    const patch = (offset: number, bytes: Uint8Array): Promise<Response> =>
      fetch(upload, {
        method: 'PATCH',
        headers: {
          ...tus,
          'upload-offset': String(offset),
          'content-type': 'application/offset+octet-stream',
        },
        body: bytes,
      });

    assert.equal((await patch(0, pdf.subarray(0, 524_288))).status, 204);
    // The client lost the answer and sends the first chunk again: answered again, written once.
    const again = await patch(0, pdf.subarray(0, 524_288));
    assert.equal(again.status, 204);
    assert.equal(again.headers.get('upload-offset'), '524288');
    const asked = await fetch(upload, { method: 'HEAD', headers: tus });
    assert.equal(asked.headers.get('upload-offset'), '524288');

    const last = await patch(524_288, pdf.subarray(524_288));
    assert.equal(last.status, 200);
    const contract = (await last.json()) as { name: string; mimeType: string; sizeBytes: number };
    assert.deepEqual(
      { name: contract.name, mimeType: contract.mimeType, sizeBytes: contract.sizeBytes },
      { name: 'contract-b17.pdf', mimeType: 'application/pdf', sizeBytes: 600_000 },
    );
  });
});
`;

/** Vitest's start time and duration change on every run; the page leaves them out. */
const NO_TIMES = 'grep -v -E "Start at|Duration"';

// ---------------------------------------------------------------------------------------------
// The tus requests of the contract.

const TUS = '-H "Tus-Resumable: 1.0.0"';
const CHUNK = 524_288;
const PDF_BYTES = 1_200_000;

/** The PATCH of the chunk that starts at `offset`. */
const chunk = (offset: number, header: readonly string[]): Call => {
  const cut = `dd if=contract-b21.pdf bs=512k skip=${offset / CHUNK} count=1 2>/dev/null`;
  return curl(
    `-X PATCH ${TUS} -H "Upload-Offset: ${offset}" -H "Content-Type: application/offset+octet-stream" --data-binary @-`,
    '"$(cat .location)"',
    { as: 'desk', headers: header, input: { shown: cut, run: cut }, shownUrl: '"$UPLOAD"' },
  );
};

// ---------------------------------------------------------------------------------------------
// The steps.

interface Step {
  readonly example: Omit<CliExample, 'commands'>;
  readonly calls: readonly Call[];
}

const REPORT_FORM = '-F bikeId=b-21 -F note="Scratch on the left of the frame"';

const STEPS: readonly Step[] = [
  {
    example: {
      id: 'tu-photo',
      title: 'A photo with limits',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/file-probe @leyyo/file-upload'),
        write('.answer.cjs', ANSWER_PRINTER),
        write('.make-files.cjs', FILES_MAKER),
        'node .make-files.cjs',
        write('src/damage-report.dto.ts', DAMAGE_REPORT_DTO),
        write('src/damage-report.controller.ts', DAMAGE_REPORT_CONTROLLER_1),
        MAIN_REPORTS,
        ...START_DEV,
      ],
      files: ['src/damage-report.dto.ts', 'src/damage-report.controller.ts'],
      cleanup: [STOP_DEV],
    },
    calls: [
      tokens('ada', 'desk'),
      curl(
        `-F bikeId=b-21 -F "photo=@scratch.png;type=image/png"`,
        'http://localhost:8040/damage-reports',
        { as: 'ada' },
      ),
      curl(
        `-F bikeId=b-21 -F "photo=@frame-full.jpg;type=image/jpeg"`,
        'http://localhost:8040/damage-reports',
        { as: 'ada' },
      ),
      curl(
        `-F bikeId=b-21 -F "photo=@frame.heic;type=image/heic"`,
        'http://localhost:8040/damage-reports',
        { as: 'ada' },
      ),
      curl(
        `-F bikeId=b-21 -F "photo=@invoice.png;type=image/png"`,
        'http://localhost:8040/damage-reports',
        { as: 'ada' },
      ),
    ],
  },
  {
    example: {
      id: 'tu-keep',
      title: 'The photo kept, the report its record',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/bucket @leyyo/bucket-fs @leyyo/file @leyyo/file-types'),
        `cat >> .env <<'EOF'\n${ENV_FILES}EOF`,
        'mkdir -p data',
        "grep -qx '/data/' .gitignore || echo '/data/' >> .gitignore",
        write('src/velo-file.hook.ts', VELO_FILE_HOOK),
        write('src/damage-report.entity.ts', DAMAGE_REPORT_ENTITY),
        write('src/damage-report.repo.ts', DAMAGE_REPORT_REPO),
        write('src/damage-report.controller.ts', DAMAGE_REPORT_CONTROLLER_2),
        MAIN_FILES,
        ...START_DEV,
      ],
      files: [
        'src/velo-file.hook.ts',
        'src/damage-report.entity.ts',
        'src/damage-report.repo.ts',
        'src/damage-report.controller.ts',
      ],
      cleanup: [STOP_DEV],
    },
    calls: [
      curl(
        `${REPORT_FORM} -F "photo=@scratch.png;type=image/png"`,
        'http://localhost:8040/damage-reports',
        { as: 'ada' },
      ),
      {
        shown: 'find data -type f',
        run: "find data -type f | sort | sed -E -e 's/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/…/g' -e 's/[0-9a-f]{40}/…/g' -e 's#/[0-9a-f]{3}/[0-9a-f]{3}/#/…/…/#'",
      },
    ],
  },
  {
    example: {
      id: 'tu-link',
      title: 'A link that opens the photo',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/file-download'),
        'mkdir -p src/errors',
        write('src/errors/file-link.error.ts', FILE_LINK_ERROR),
        write('src/files.dto.ts', FILES_DTO),
        write('src/files.controller.ts', FILES_CONTROLLER),
        MAIN_LINKS,
        ...START_DEV,
      ],
      files: ['src/files.dto.ts', 'src/errors/file-link.error.ts', 'src/files.controller.ts'],
      cleanup: [STOP_DEV, 'rm -f .link copy.png'],
    },
    calls: [
      curl('', 'http://localhost:8040/damage-reports/1', { as: 'desk' }),
      {
        shown: `LINK=$(curl -s http://localhost:8040/damage-reports/1 -H "authorization: Bearer $DESK" | jq -r .photo.url)\ncurl -s -D - -o copy.png "$LINK"`,
        run: `set -o pipefail; curl -s http://localhost:8040/damage-reports/1 -H "authorization: Bearer ${runToken('desk')}" | jq -r .photo.url > .link && curl -s -D - -o copy.png "$(cat .link)" | node .answer.cjs content-type content-length content-disposition x-content-type-options accept-ranges cache-control`,
      },
      {
        shown: 'cmp scratch.png copy.png && echo "the same bytes"',
        run: 'cmp scratch.png copy.png && echo "the same bytes"',
      },
      {
        shown: 'curl -i "${LINK/expires=/expires=9}"',
        run: 'set -o pipefail; curl -s -i "$(sed \'s/expires=/expires=9/\' .link)" | node .answer.cjs',
      },
    ],
  },
  {
    example: {
      id: 'tu-chunked',
      title: 'A contract in chunks',
      intro: '',
      cwd: 'my-api',
      prepare: [
        INSTALL('@leyyo/file-chunked @leyyo/file-chunked-records @leyyo/record'),
        GRANTS_SWAP,
        write('src/contract.controller.ts', CONTRACT_CONTROLLER),
        MAIN_CHUNKED,
        ...START_DEV,
      ],
      files: ['src/contract.controller.ts', 'src/velo-security.provider.ts'],
      cleanup: [STOP_DEV, 'rm -f .location .upload .post.txt'],
    },
    calls: [
      {
        shown: `curl -i -X POST http://localhost:8040/contracts -H "authorization: Bearer $DESK" ${TUS} \\\n  -H "Upload-Length: ${PDF_BYTES}" \\\n  -H "Upload-Metadata: filename $(printf contract-b21.pdf | base64),filetype $(printf application/pdf | base64)"`,
        run: `set -o pipefail; curl -s -i -X POST http://localhost:8040/contracts -H "authorization: Bearer ${runToken('desk')}" ${TUS} -H "Upload-Length: ${PDF_BYTES}" -H "Upload-Metadata: filename $(printf contract-b21.pdf | base64),filetype $(printf application/pdf | base64)" > .post.txt && l=$(grep -i '^location:' .post.txt | cut -d' ' -f2 | tr -d '\\r') && case "$l" in http*) echo "$l";; *) echo "http://localhost:8040$l";; esac > .location && basename "$l" > .upload && node .answer.cjs location tus-resumable tus-version tus-extension tus-max-size < .post.txt`,
      },
      chunk(0, ['upload-offset']),
      chunk(0, ['upload-offset']),
      curl(`-I ${TUS}`, '"$(cat .location)"', {
        as: 'desk',
        headers: ['upload-offset', 'upload-length'],
        shownUrl: '"$UPLOAD"',
      }),
      chunk(CHUNK, ['upload-offset']),
      chunk(2 * CHUNK, []),
    ],
  },
  {
    example: {
      id: 'tu-test',
      title: 'Test it',
      intro: '',
      cwd: 'my-api',
      prepare: [write('test/uploads.test.ts', UPLOADS_TEST)],
      files: ['test/uploads.test.ts'],
      cleanup: [
        'rm -f .ada.token .desk.token .answer.cjs .make-files.cjs',
        'rm -f scratch.png frame-full.jpg frame.heic invoice.png contract-b21.pdf',
      ],
    },
    calls: [
      {
        shown: 'npx vitest run test/uploads.test.ts --reporter=verbose',
        run: `set -o pipefail; npx vitest run test/uploads.test.ts --reporter=verbose 2>&1 | ${NO_TIMES}`,
      },
    ],
  },
  {
    example: {
      id: 'tu-green',
      title: 'Everything passes',
      intro: '',
      cwd: 'my-api',
    },
    calls: [
      {
        shown: 'npm run fix',
        run: "set -o pipefail; npm run fix 2>&1 | grep -v '(unchanged)' | sed -E 's/ [0-9]+ms$//'",
      },
      { shown: 'npm run check', run: `set -o pipefail; npm run check 2>&1 | ${NO_TIMES}` },
    ],
  },
];

export const TUTORIAL_EXAMPLES: readonly CliExample[] = STEPS.map((s) => ({
  ...s.example,
  commands: s.calls.map((c) => c.run),
}));

/** The commands of each step as the page shows them, by step id, in the order they ran. */
export const TUTORIAL_SHOWN: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  STEPS.map((s) => [s.example.id, s.calls.map((c) => c.shown)]),
);

/** The packages each step installs, as the reader types it. */
export const TUTORIAL_INSTALLS: Readonly<Record<string, string>> = {
  'tu-photo': 'npm install @leyyo/file-probe @leyyo/file-upload',
  'tu-keep': 'npm install @leyyo/bucket @leyyo/bucket-fs @leyyo/file @leyyo/file-types',
  'tu-link': 'npm install @leyyo/file-download',
  'tu-chunked': 'npm install @leyyo/file-chunked @leyyo/file-chunked-records @leyyo/record',
};
