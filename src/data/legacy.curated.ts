/**
 * The legacy systems page (`/legacy-systems/`): the connections of leyyo/legacy-mono to the
 * systems an enterprise service still talks to: SFTP and FTP servers, SSH shells, LDAP
 * directories, SOAP services and IMAP mailboxes. Every driver has a memory double under its
 * `/testing` entry, so the examples run without a server (`npm run examples:generate
 * legacy-systems`, one process each, `isolate`); what only a real server shows is quoted
 * (`kind: 'code'`). Their outputs go into `legacy-systems.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const LEGACY_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connect',
    principles: ['12f-4'],
    level: 'beginner',
    label: 'A connection, its keys and the pool',
    summary:
      "Each system has a driver: `LegacySftp`, `LegacySsh`, `LegacyFtp`, `LegacyLdap`, `LegacySoap`, `LegacyImap`. A connection is set up once in `main.ts`: `.configure(LEGACY_SFTP_CONFIG)` reads its keys from the environment and the config files (`LEGACY_SFTP_*`; a connection named other than `main` reads `LEGACY_SFTP_<NAME>_*`), `.configure({ ... })` takes the options in code. `.attach()` builds it there and returns it; a setup left without `.attach()` is attached at the start. `LegacyHost` opens every connection at bootstrap and closes it at shutdown; a required connection that cannot open stops the start. A service takes a connection with `@InjectLegacy(LegacySftp, 'partner')` (typed by its class; `@InjectLegacy('partner')` gives `LegacyBase`) or `legacies.get(LegacySftp, 'partner')`; both are read on every access, so the order of setup and bootstrap does not matter. Names are kebab-case and unique in the pool.",
    examples: [
      {
        id: 'legacy-connect',
        title: 'The invoices of a partner, picked up over SFTP',
        intro:
          'The service reads the partner’s outbox and moves each file to `done`; the test replaces `LegacySftp` by its memory double in the setup, and the service does not change.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectLegacy, LegacyHost, legacies } from '@leyyo/legacy';
import { LegacySftp } from '@leyyo/legacy-sftp';
import { LegacySftpMemory } from '@leyyo/legacy-sftp/testing';
import { testKit } from '@leyyo/test';

@Injectable()
class InvoiceImport {
  @InjectLegacy(LegacySftp, 'partner') accessor sftp!: LegacySftp;

  async run(): Promise<string[]> {
    const read: string[] = [];
    for (const entry of await this.sftp.list('outbox')) {
      const text = new TextDecoder().decode(await this.sftp.read(entry.path));
      read.push(\`\${entry.name}: \${text}\`);
      await this.sftp.rename(entry.path, \`done/\${entry.name}\`);
    }
    return read;
  }
}

let memory!: LegacySftpMemory;
const app = await testKit.app({
  classes: [LegacyHost, InvoiceImport],
  setup: () => {
    // main.ts: LegacySftp.named('partner').configure(LEGACY_SFTP_CONFIG).attach();
    memory = LegacySftpMemory.create('partner').configure({ host: 'memory', user: 'velo' }).attach();
  },
});
await memory.files.mkdir('outbox');
await memory.files.mkdir('done');
await memory.files.write('outbox/inv-2026-0042.csv', 'r-1001;b-17;240.00');
await memory.files.write('outbox/inv-2026-0043.csv', 'r-1002;b-21;95.50');

out('read', await app.get(InvoiceImport).run());
out('left in the outbox', (await memory.files.list('outbox')).map((e) => e.name));
out('done', (await memory.files.list('done')).map((e) => ({ path: e.path, type: e.type, size: e.size })));
out('the pool', legacies.list().map((c) => ({ name: c.name, tech: c.tech, isConnected: c.isConnected })));
await app.stop();
out('after the stop', { isConnected: memory.isConnected });`,
      },
      {
        id: 'legacy-connect-main',
        title: 'The setup in main.ts',
        intro: 'One line per connection; the keys come from the environment.',
        kind: 'code',
        code: `import { LEGACY_FTP_CONFIG, LegacyFtp } from '@leyyo/legacy-ftp';
import { LEGACY_SFTP_CONFIG, LegacySftp } from '@leyyo/legacy-sftp';

LegacySftp.named('partner').configure(LEGACY_SFTP_CONFIG).attach(); // LEGACY_SFTP_PARTNER_HOST, _USER, ...
LegacyFtp.configure(LEGACY_FTP_CONFIG).attach();                    // main: LEGACY_FTP_HOST, ...
LegacyFtp.named('archive').configure({ host: 'ftp.velo.local', root: '/archive' }).attach(); // options in code: anonymous FTP`,
        result:
          'Each connection opens at bootstrap and closes at shutdown; a required one that cannot open stops the start.',
      },
    ],
    nest: 'A provider with a token of your own around `ssh2-sftp-client`, `basic-ftp` or `ldapts`, opened in `onModuleInit` and closed in `onModuleDestroy` by hand, its settings read from `ConfigService` key by key.',
  },
  {
    id: 'files',
    principles: ['solid-l'],
    level: 'beginner',
    label: 'Files over SFTP and FTP: one interface',
    summary:
      '`LegacySftp` and `LegacyFtp` implement the same `LegacyFiles`: `list`, `stat`, `exists`, `read`, `readStream`, `write`, `rename`, `remove`, `mkdir`, `rmdir`, with `LegacyFileEntry` (`name`, `path`, `type`, `size`, `modifiedAt`) and `LegacyFileType` (`file`, `directory`, `symlink`, `other`), so code that takes `LegacyFiles` moves between them. Paths are POSIX paths relative to the connection’s `root` (absolute, or relative to the login folder), which the driver checks when it opens and never creates; an absolute path, a path with `..`, or the root where a file is needed is a `LegacyRequestError`. `write` takes text, bytes or a stream and writes a temporary file next to the target (`.<name>.<random>.tmp` on SFTP, `.<name>.<random>.part` on FTP), then renames it into place, so a reader never sees half a file; `canOverwrite: false` refuses an existing file with `LegacyConflictError`. `remove`, `rmdir` and `mkdir` do nothing when there is nothing to do; `mkdir` creates the missing parents.',
    examples: [
      {
        id: 'legacy-files',
        title: 'One archive job, on SFTP and on FTP',
        intro:
          '`archive` takes `LegacyFiles`; it runs on the memory doubles of both drivers, which keep the drivers’ path rules and error classes.',
        kind: 'run',
        logs: false,
        code: `import { LegacyHost, type LegacyFiles } from '@leyyo/legacy';
import { LegacyFtpMemory } from '@leyyo/legacy-ftp/testing';
import { LegacySftpMemory } from '@leyyo/legacy-sftp/testing';
import { testKit } from '@leyyo/test';

async function archive(files: LegacyFiles, day: string): Promise<unknown> {
  await files.mkdir(\`archive/\${day}\`);
  await files.write(\`archive/\${day}/rentals.csv\`, 'r-1001;b-17\\nr-1002;b-21\\n', { canOverwrite: false });
  const entry = await files.stat(\`archive/\${day}/rentals.csv\`);
  return { type: entry?.type, size: entry?.size, folders: (await files.list('archive')).map((e) => e.path) };
}

let sftp!: LegacySftpMemory;
let ftp!: LegacyFtpMemory;
const app = await testKit.app({
  classes: [LegacyHost],
  setup: () => {
    sftp = LegacySftpMemory.create('partner').configure({ host: 'memory', user: 'velo' }).attach();
    ftp = LegacyFtpMemory.create('bank').configure({ host: 'memory' }).attach();
  },
});
out('on SFTP', await archive(sftp, '2026-11-25'));
out('on FTP', await archive(ftp, '2026-11-25'));

const refused = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
    out(what, 'done');
  } catch (e) {
    out(what, { error: (e as Error).name, status: (e as { params?: { $status?: number } }).params?.$status });
  }
};
await refused('the same file again, canOverwrite: false', () => archive(sftp, '2026-11-25'));
await refused('a path that leaves the root', () => sftp.read('../etc/passwd'));
await refused('an absolute path', () => ftp.read('/archive/2026-11-25/rentals.csv'));
await refused('a missing file', () => sftp.read('archive/2026-11-24/rentals.csv'));
await refused('remove a missing file', () => sftp.remove('archive/2026-11-24/rentals.csv'));
await refused('rmdir of a folder that is not empty', () => ftp.rmdir('archive/2026-11-25'));
await app.stop();`,
      },
    ],
    nest: 'Two libraries with two APIs (`ssh2-sftp-client`, `basic-ftp`), their paths and errors handled in each service; a reader can see half a file unless the upload is renamed by hand.',
  },
  {
    id: 'ssh',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'Commands over SSH',
    summary:
      '`LegacySsh` keeps one SSH connection (`ssh2`) open from bootstrap to shutdown and runs every command on a channel of its own; a dropped connection is made again by the next operation. `exec(command, { cwd, env, stdin, timeoutMs, maxOutputBytes })` runs a command through the user’s shell and waits for it to end: `{ stdout, stderr, code, signal? }`, the output as UTF-8 text. A non-zero exit code is a result, never an error; a command ended by a signal has `code: null` and its `signal`. `cwd` and `env` are set with a POSIX shell’s `cd` and `export` before the command; an `env` name that is not letters, digits and `_` is a `LegacyRequestError`. A command longer than its timeout (5 minutes by default) fails with `LegacyTimeoutError` and its channel is closed; output past `maxOutputBytes` (16 MiB by default, stdout and stderr together) fails with `LegacyQuotaError`. The server is checked by its host key: `hostFingerprint` (`SHA256:...`, as `ssh-keygen -l` prints it) is required, and a server with another key is refused with `LegacyAuthenticationError`.',
    examples: [
      {
        id: 'legacy-ssh',
        title: 'The nightly export of the old booking system',
        intro:
          '`LegacySshMemory` runs no shell: the test says what each command answers (an exact text or a regular expression) and reads the commands it was asked in `commands`.',
        kind: 'run',
        logs: false,
        code: `import { LegacyHost } from '@leyyo/legacy';
import { LegacySsh } from '@leyyo/legacy-ssh';
import { LegacySshMemory } from '@leyyo/legacy-ssh/testing';
import { testKit } from '@leyyo/test';

let memory!: LegacySshMemory;
const app = await testKit.app({
  classes: [LegacyHost],
  setup: () => {
    memory = LegacySshMemory.create('booking').configure({ host: 'memory', user: 'velo' }).attach();
  },
});
memory
  .answer('./export.sh 2026-11-24', { stdout: 'exported 412 rentals\\n' })
  .answer(/^grep -c /, (c) => ({ stdout: String((c.stdin ?? '').split('\\n').filter((l) => l.includes('b-17')).length) + '\\n' }))
  .answer('./export.sh 2026-13-01', { stderr: 'invalid date\\n', code: 2 });

const ssh: LegacySsh = memory; // in a service: @InjectLegacy(LegacySsh, 'booking')
out('export', await ssh.exec('./export.sh 2026-11-24', { cwd: '/opt/booking', env: { LANG: 'C' } }));
out('a command with input', await ssh.exec('grep -c b-17', { stdin: 'r-1001;b-17\\nr-1002;b-21\\nr-1003;b-17\\n' }));
out('a non-zero exit code is a result', await ssh.exec('./export.sh 2026-13-01'));
try {
  await ssh.exec('./export.sh 2026-11-24', { env: { 'BAD NAME': 'x' } });
} catch (e) {
  out('an env name that is no variable name', { error: (e as Error).name, status: (e as { params?: { $status?: number } }).params?.$status });
}
try {
  await ssh.exec('./export.sh 2026-11-24', { maxOutputBytes: 8 });
} catch (e) {
  out('more output than allowed', { error: (e as Error).name, status: (e as { params?: { $status?: number } }).params?.$status });
}
out('asked', memory.commands.map((c) => ({ command: c.command, cwd: c.cwd, env: c.env })));
await app.stop();`,
      },
      {
        id: 'legacy-ssh-setup',
        title: 'A real server, checked by its host key',
        intro: 'The fingerprint is the one `ssh-keyscan -p 22 host | ssh-keygen -lf -` prints.',
        kind: 'code',
        code: `import { LEGACY_SSH_CONFIG, LegacySsh } from '@leyyo/legacy-ssh';

// LEGACY_SSH_BOOKING_HOST=booking.velo.local
// LEGACY_SSH_BOOKING_USER=export
// LEGACY_SSH_BOOKING_PRIVATE_KEY=-----BEGIN OPENSSH PRIVATE KEY-----...
// LEGACY_SSH_BOOKING_HOST_FINGERPRINT=SHA256:nThbg6kXUpJWGl7E1IGOCspRomTxdCARLviKw6E5SY8
LegacySsh.named('booking')
  .configure(LEGACY_SSH_CONFIG)
  .native({ algorithms: { compress: ['zlib@openssh.com', 'none'] } }) // ssh2's own options
  .attach();`,
        result:
          'Without a fingerprint the connection does not open (`leyyo.legacy.ssh.missing-host-fingerprint`); `isHostKeyUnchecked: true` takes any key only with `IS_LOCAL=true` or `DEPLOY_ENV=development` (`leyyo.legacy.ssh.host-key-unchecked` elsewhere), and logs the fingerprint it saw.',
      },
    ],
    nest: '`ssh2` or `node-ssh` used directly: the host key unchecked unless a `hostVerifier` is written, no limit on a command or its output, a non-zero exit handled by each caller.',
  },
  {
    id: 'ldap',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'A directory: search and check a password',
    summary:
      '`LegacyLdap` (on `ldapts`) binds as the service account (`bindDn`, `password`; anonymous without them) when it opens, and binds again, after StartTLS when `startTls` is set, on the first operation after the server dropped it. `search(filter, { base, scope, attributes, sizeLimit, paged })` gives the entries that match (`scope` is `base`, `one` or `sub`, the default; the base is `baseDn` when missing); `findOne` the first or `undefined`; `authenticate(dn, password)` whether the password is the user’s, by a bind on a client of its own, `false` for a wrong one and for an empty password without asking the server (LDAP takes it as an anonymous bind). `add`, `modify` (ldapts `Change` objects), `delete` and `compare` change and check entries. A filter is a text or an ldapts filter object; a value of a user never goes into a filter text by hand: `ldapts.escapeFilter` escapes it, and the filter objects need no escaping. `paged` reads more entries than the server’s own limit (1000 in Active Directory) in pages, as one list.',
    examples: [
      {
        id: 'legacy-ldap',
        title: 'Staff sign-in at a rental shop, against the directory',
        intro:
          '`LegacyLdapMemory` keeps a directory in memory with the driver’s errors; its filters are equality, presence, substring, `>=`, `<=`, `&`, `|` and `!`.',
        kind: 'run',
        logs: false,
        code: `import { LegacyHost } from '@leyyo/legacy';
import { ldapts } from '@leyyo/legacy-ldap';
import { LegacyLdapMemory } from '@leyyo/legacy-ldap/testing';
import { testKit } from '@leyyo/test';

let ldap!: LegacyLdapMemory;
const app = await testKit.app({
  classes: [LegacyHost],
  setup: () => {
    ldap = LegacyLdapMemory.create('staff').configure({ url: 'ldap://memory', baseDn: 'dc=velo,dc=example' }).attach();
  },
});
await ldap.add('dc=velo,dc=example', { objectClass: 'domain', dc: 'velo' });
await ldap.add('ou=staff,dc=velo,dc=example', { objectClass: 'organizationalUnit', ou: 'staff' });
for (const [uid, shop] of [['emma', 'kadikoy'], ['zofia', 'besiktas'], ['ali', 'kadikoy']]) {
  await ldap.add(\`uid=\${uid},ou=staff,dc=velo,dc=example\`, {
    objectClass: ['inetOrgPerson'],
    uid,
    cn: uid[0]!.toUpperCase() + uid.slice(1),
    departmentNumber: shop,
    userPassword: \`\${uid}-secret\`,
  });
}

const typed = 'emma)(uid=*'; // what someone typed into the sign-in form
const user = await ldap.findOne(ldapts.escapeFilter\`(&(objectClass=inetOrgPerson)(uid=\${typed}))\`);
out('an injected name finds nobody', user ?? null);

const emma = await ldap.findOne(new ldapts.EqualityFilter({ attribute: 'uid', value: 'emma' }), { attributes: ['cn'] });
out('found', emma);
out('the right password', await ldap.authenticate(emma!.dn, 'emma-secret'));
out('a wrong one', await ldap.authenticate(emma!.dn, 'guess'));
out('an empty one', await ldap.authenticate(emma!.dn, ''));
const shop = await ldap.search('(departmentNumber=kadikoy)', { base: 'ou=staff,dc=velo,dc=example', attributes: ['uid'] });
out('the staff of a shop', shop.map((e) => e['uid']));
try {
  await ldap.add('uid=emma,ou=staff,dc=velo,dc=example', { objectClass: 'inetOrgPerson', uid: 'emma' });
} catch (e) {
  out('emma again', { error: (e as Error).name, status: (e as { params?: { $status?: number } }).params?.$status });
}
await app.stop();`,
      },
    ],
    nest: '`ldapts` or `ldapjs` used directly, often behind Passport: filter texts built with string concatenation unless escaped by hand, no timeout by default.',
  },
  {
    id: 'soap',
    level: 'beginner',
    label: 'SOAP services',
    summary:
      '`LegacySoap` is the client of one WSDL (on the `soap` library): opening loads the WSDL, so a wrong one stops the start. `call(operation, args, { headers, soapHeaders, timeoutMs })` runs an operation by its name and gives `{ result, rawResponse }`, the body of the answer and its XML; an operation the WSDL does not have is a `DeveloperError` (`leyyo.legacy.soap.unknown-operation`). `operations()` lists the WSDL’s operations (`service`, `port`, `operation`, `input`, `output`). `security` is `none`, `basic` (HTTP Basic) or `ws-security` (a UsernameToken, `passwordType` `text` or `digest`); `endpoint` replaces the address in the WSDL. A Fault of the client is `LegacyRequestError` (400), one of the server `LegacySystemError`, a WS-Security Fault or HTTP 401/403 `LegacyAuthenticationError`; the params carry `faultCode`, `faultSubcode`, `faultString` and the HTTP `status`, never the body. The metrics label every call `op="call"`, never with the operation’s name.',
    examples: [
      {
        id: 'legacy-soap',
        title: 'Checking an identity number with a government service',
        intro:
          '`LegacySoapMemory` reads no WSDL and sends no request: the test answers each operation, or answers it with a Fault, and reads the calls it took.',
        kind: 'run',
        logs: false,
        code: `import { LegacyHost } from '@leyyo/legacy';
import { LegacySoapMemory } from '@leyyo/legacy-soap/testing';
import { testKit } from '@leyyo/test';

let kps!: LegacySoapMemory;
const app = await testKit.app({
  classes: [LegacyHost],
  setup: () => {
    // main.ts: LegacySoap.named('kps').configure(LEGACY_SOAP_CONFIG).attach();
    kps = LegacySoapMemory.create('kps').configure({ wsdlUrl: 'memory' }).attach();
  },
});
kps.answer('TCKimlikNoDogrula', (args) => ({ TCKimlikNoDogrulaResult: (args as { TCKimlikNo: string }).TCKimlikNo === '10000000146' }));
kps.fault('KisiSorgula', { code: 'soap:Client', text: 'Invalid TCKN' });
kps.fault('AdresSorgula', { code: 'soap:Server', text: 'Database offline' });

const { result } = await kps.call<{ TCKimlikNoDogrulaResult: boolean }>(
  'TCKimlikNoDogrula',
  { TCKimlikNo: '10000000146', Ad: 'EMMA', Soyad: 'DEMIR', DogumYili: 1990 },
  { headers: { 'Request-Id': 'rq-7f3a91' } },
);
out('the answer', result);
for (const operation of ['KisiSorgula', 'AdresSorgula']) {
  try {
    await kps.call(operation, { TCKimlikNo: '1' });
  } catch (e) {
    const error = e as Error & { params?: Record<string, unknown> };
    out(\`a Fault of \${operation}\`, { error: error.name, params: error.params });
  }
}
out('the calls taken', kps.calls.map((c) => c.operation));
await app.stop();`,
      },
      {
        id: 'legacy-soap-setup',
        title: 'A bank service with WS-Security and a client certificate',
        intro: 'What no environment variable carries goes to the options and to `.native(...)`.',
        kind: 'code',
        code: `import { readFileSync } from 'node:fs';
import { LEGACY_SOAP_CONFIG, LegacySoap } from '@leyyo/legacy-soap';

// LEGACY_SOAP_BANK_WSDL_URL=https://ws.bank.example/Payments.svc?wsdl
// LEGACY_SOAP_BANK_SECURITY=ws-security
// LEGACY_SOAP_BANK_USER=velo  LEGACY_SOAP_BANK_PASSWORD=...  LEGACY_SOAP_BANK_PASSWORD_TYPE=digest
// LEGACY_SOAP_BANK_TIMEOUT_MS=20000
LegacySoap.named('bank')
  .configure(LEGACY_SOAP_CONFIG)
  .native({ tls: { pfx: readFileSync('/secrets/velo-client.p12'), passphrase: process.env['BANK_P12_PASSPHRASE'] } })
  .attach();`,
        result:
          'One HTTP client of the driver serves the WSDL, its schemas, every call and the health check, with the agent of `tls` and the timeouts; `headers` and the `Authorization` of `basic` go only to the WSDL’s and the service’s origin.',
      },
    ],
    nest: 'The `soap` library used directly: `createClientAsync` in a provider, the faults told apart by reading `root.Envelope.Body.Fault`, no timeout unless axios is given one.',
  },
  {
    id: 'imap',
    level: 'beginner',
    label: 'A mailbox over IMAP',
    summary:
      '`LegacyImap` (on `imapflow`) reads a mailbox of Exchange, Microsoft 365, Gmail, Dovecot or any IMAP4rev1 server; messages are named by their UID. `mailboxes()`, `search(mailbox, query)` (imapflow’s search object: `{ seen: false, from, since }`), `fetch(mailbox, uids, query)` (`source`, `envelope`, `flags`, `size`, `internalDate`, `bodyStructure`, `headers`), `download(mailbox, uid, part?)` as a stream, `markSeen` / `markUnseen`, `move` (the new UIDs when the server tells them), `delete` (for good: `\\Deleted` and EXPUNGE) and `append`. The login is a `password` or an OAuth2 `accessToken` (XOAUTH2), which wins; `secure` (TLS from the start) is the default, and without it the connection must upgrade with STARTTLS before it logs in. Every operation on a mailbox holds imapflow’s lock of the connection, so they run one after the other; a stream of `download` keeps the lock until it is read to its end or destroyed.',
    examples: [
      {
        id: 'legacy-imap',
        title: 'Damage reports that arrive by e-mail',
        intro:
          '`LegacyImapMemory` keeps the mailboxes in memory; `deliver` puts a message in as a mail server would.',
        kind: 'run',
        logs: false,
        code: `import { LegacyHost } from '@leyyo/legacy';
import { LegacyImapMemory } from '@leyyo/legacy-imap/testing';
import { testKit } from '@leyyo/test';

let mailbox!: LegacyImapMemory;
const app = await testKit.app({
  classes: [LegacyHost],
  setup: () => {
    mailbox = LegacyImapMemory.create('damage').configure({ host: 'memory', user: 'damage@velo.example' }).attach();
  },
});
const message = (from: string, subject: string) =>
  \`From: \${from}\\r\\nTo: damage@velo.example\\r\\nSubject: \${subject}\\r\\n\\r\\nSee the photo.\\r\\n\`;
mailbox.deliver('INBOX', message('emma@mail.example', 'Flat tyre on b-17'));
mailbox.deliver('INBOX', message('zofia@mail.example', 'Broken bell on b-21'), ['\\\\Seen']);
mailbox.deliver('Archive', message('ali@mail.example', 'Old report'));

const unseen = await mailbox.search('INBOX', { seen: false });
out('unseen', unseen);
const messages = await mailbox.fetch('INBOX', unseen, { envelope: true, flags: true });
out('fetched', messages.map((m) => ({ uid: m.uid, from: m.envelope?.from?.[0]?.address, subject: m.envelope?.subject, flags: [...(m.flags ?? [])] })));
await mailbox.markSeen('INBOX', unseen);
const moved = await mailbox.move('INBOX', unseen, 'Archive');
out('moved, old UID to new', Object.fromEntries(moved));
out('the archive', mailbox.messages('Archive').map((m) => ({ uid: m.uid, flags: [...m.flags] })));
try {
  await mailbox.search('Spam', { all: true });
} catch (e) {
  out('a mailbox that does not exist', { error: (e as Error).name, status: (e as { params?: { $status?: number } }).params?.$status });
}
await app.stop();`,
      },
    ],
    nest: '`imapflow` used directly: its lock taken and released by hand around every mailbox operation, a refused STORE or MOVE seen only in its log.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'expert',
    label: 'Timeouts that never wait forever',
    summary:
      'Every wait on a legacy system has a default: a generous ceiling that only stops waiting forever on a system that went silent, never one that cuts normal work short (the table above). Each is an option and a config key with its unit in the name (`connectTimeoutMs`, `timeoutMs`, ...), and `0` turns it off. An operation that runs out of its time is `LegacyTimeoutError` (504) and the connection stays up; a connect of SSH, FTP or IMAP that runs out of its time is `LegacyUnavailableError`, the server cannot be reached. A stream a caller gets (`readStream` of SFTP and FTP, `download` of IMAP) holds something on the server: a file handle, the one control connection of FTP, the lock of a mailbox. A stream nobody reads for `downloadIdleTimeoutMs` (60 seconds by default) is destroyed with `LegacyTimeoutError`, which gives that back; it has an `error` listener from the start, so a failure before anyone reads never ends the process. `legacyDownloadGuard.wrap(stream, { connection, op, idleTimeoutMs, release })` is that guard, for a driver of your own. `close()` of SSH and SFTP says goodbye and destroys the socket of a server that has not closed it within 5 seconds.',
    examples: [
      {
        id: 'legacy-timeouts',
        title: 'A download nobody reads',
        intro:
          'The guard the drivers put around their streams, with a limit of 50 ms instead of 60 seconds; `release` runs once, when the stream is done either way.',
        kind: 'run',
        logs: false,
        code: `import { PassThrough } from 'node:stream';
import { legacyDownloadGuard, LEGACY_DOWNLOAD_IDLE_TIMEOUT_MS } from '@leyyo/legacy';

out('the default limit, ms', LEGACY_DOWNLOAD_IDLE_TIMEOUT_MS);
const releases: string[] = [];
const server = new PassThrough(); // the library's stream of the remote file
server.end('r-1001;b-17\\n');

const read = legacyDownloadGuard.wrap(server, { connection: 'partner', op: 'read-stream', idleTimeoutMs: 50, release: () => releases.push('read') });
let text = '';
for await (const chunk of read) text += String(chunk);
out('read to its end', { text, releases });

const forgotten = legacyDownloadGuard.wrap(new PassThrough(), { connection: 'partner', op: 'read-stream', idleTimeoutMs: 50, release: () => releases.push('forgotten') });
const error = await new Promise<Error & { params?: unknown }>((resolve) => forgotten.once('error', resolve));
out('left unread', { error: error.name, params: error.params, releases });`,
      },
    ],
    nest: 'The defaults of each library: `ldapts` and the axios of `soap` wait without a limit, a stream left unread keeps its file handle or connection until the process ends.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'The errors of a legacy system, by class',
    summary:
      'Every driver maps its library’s errors to the same eight classes of `@leyyo/legacy` (the table above), the library’s error as the cause and `connection` and `op` in the params: a caller catches `LegacyNotFoundError`, never an SFTP `NO_SUCH_FILE`, an FTP 550, an LDAP 32 or an IMAP `NONEXISTENT`. Only `LegacyUnavailableError` (503: the system cannot be reached, the connection broke) marks a connection down. A refused login or right is `LegacyAuthenticationError`, 500, a problem of the setup; a timeout of one operation or a refusal for now (FTP 450 and 451, an IMAP `UNAVAILABLE` answer) is `LegacyTimeoutError` (504); a limit, a busy or throttled answer (a SOAP 429, LDAP 51, imapflow’s `ETHROTTLE`, FTP 452 and 552) is `LegacyQuotaError` (429); none of them takes the connection down. `mapError(e, op)` maps an error of the native client the same way, for code that uses `native`. Mistakes of the code or the setup are `DeveloperError`s with a key (`leyyo.legacy.not-found`, `leyyo.legacy.duplicate-name`, ...), listed below.',
    examples: [
      {
        id: 'legacy-errors',
        title: 'The same class on every system',
        intro: 'A missing item on three drivers, and a connection that was never opened.',
        kind: 'run',
        logs: false,
        code: `import { LegacyHost, LegacyNotFoundError, LegacyUnavailableError } from '@leyyo/legacy';
import { LegacyFtpMemory } from '@leyyo/legacy-ftp/testing';
import { LegacyImapMemory } from '@leyyo/legacy-imap/testing';
import { LegacyLdapMemory } from '@leyyo/legacy-ldap/testing';
import { testKit } from '@leyyo/test';

let ftp!: LegacyFtpMemory;
let ldap!: LegacyLdapMemory;
let imap!: LegacyImapMemory;
const app = await testKit.app({
  classes: [LegacyHost],
  setup: () => {
    ftp = LegacyFtpMemory.create('bank').configure({ host: 'memory' }).attach();
    ldap = LegacyLdapMemory.create('staff').configure({ url: 'ldap://memory', baseDn: 'dc=velo,dc=example' }).attach();
    imap = LegacyImapMemory.create('damage').configure({ host: 'memory', user: 'damage@velo.example' }).attach();
  },
});
const failure = async (what: string, call: () => Promise<unknown>) => {
  try {
    await call();
  } catch (e) {
    const error = e as Error & { params?: Record<string, unknown> };
    out(what, { error: error.name, isNotFound: e instanceof LegacyNotFoundError, message: error.message, params: error.params });
  }
};
await failure('FTP: a missing file', () => ftp.read('statements/2026-11.csv'));
await failure('LDAP: a missing entry', () => ldap.delete('uid=nobody,dc=velo,dc=example'));
await failure('IMAP: a missing message', () => imap.download('INBOX', 99));
await ftp.close(); // as at shutdown
try {
  await ftp.list();
} catch (e) {
  out('a closed connection', { error: (e as Error).name, isUnavailable: e instanceof LegacyUnavailableError, status: (e as { params?: { $status?: number } }).params?.$status });
}
await app.stop();`,
      },
    ],
    nest: 'The errors of each library reach the caller as they are (`SFTPError`, `FTPError` with a reply code, `ResultCodeError`), each told apart by its own codes; a status for the HTTP answer is written by hand.',
  },
  {
    id: 'optional',
    principles: ['graceful-degradation', '12f-11'],
    level: 'expert',
    label: 'Optional connections, health, metrics and hooks',
    summary:
      'Every connection is required: one that cannot open at bootstrap stops the start. `.optional()` lets the application start without it: it is logged once as down and tried again in the background, and its operations fail at once with `LegacyUnavailableError` until it is back. An operation that fails with `LegacyUnavailableError` marks it down the same way; the other classes fail that call only, and an error that did not come from the system (a stream or a callback of the caller) never changes the state. `LegacyHost` gives every connection a non-critical health check, `legacy-<name>` (`ping()`: the driver’s cheapest call: `true` on SSH, the attributes of the root on SFTP, a `HEAD` of the service’s address on SOAP), which shows `required: false` for an optional one and `usedBy`, the classes that inject it. `legacyMetrics` counts `legacy_operations_total{connection, op, result}` (`result`: `ok`, `not-found`, `conflict`, `error`) and `legacy_operation_duration_seconds{connection, op}`; `op` is a fixed word (`exec`, `list`, `search`, `call`, ...), never a path, a command or a filter. Both reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`legacies.hook(...)`, or `.hook(...)` of one setup) is told when a connection opens and closes: the driver, its name, whether options or a config were given, the resolved options with every `@Secret()` field as an HMAC digest (left out without a `digestKey`), never the values of `.native(...)`. A hook runs after the work and never fails it.',
    examples: [
      {
        id: 'legacy-hooks',
        title: 'What a hook hears',
        intro:
          'A hook on the area, attached before the start; the password is left out, since the hook has no `digestKey`.',
        kind: 'run',
        logs: false,
        code: `import { LegacyHost, legacies } from '@leyyo/legacy';
import { LegacySshMemory } from '@leyyo/legacy-ssh/testing';
import { testKit } from '@leyyo/test';

const heard: unknown[] = [];
const app = await testKit.app({
  classes: [LegacyHost],
  setup: () => {
    legacies.hook({
      opened: (e) => void heard.push({ event: 'opened', area: e.area, tech: e.tech, name: e.name, given: e.given, fields: e.fields, omitted: e.omitted, hasNative: e.hasNative }),
      closed: (e) => void heard.push({ event: 'closed', name: e.name }),
    });
    LegacySshMemory.create('booking').configure({ host: 'memory', user: 'velo', password: 'not-for-hooks' }).attach();
  },
});
await legacies.get('booking').ping();
await app.stop();
out('the hook heard', heard);`,
      },
      {
        id: 'legacy-optional',
        title: 'A mailbox the service can run without',
        intro: 'Where it is defined, in `main.ts`; the rest of the code is the same.',
        kind: 'code',
        code: `import { LEGACY_IMAP_CONFIG, LegacyImap } from '@leyyo/legacy-imap';

LegacyImap.named('damage').configure(LEGACY_IMAP_CONFIG).optional().attach();
// down at the start: logged once, probed in the background; its operations fail at once with
// LegacyUnavailableError until it is back; its health check legacy-damage says required: false`,
        result:
          'The service starts; `/infra/ready` lists `legacy-damage` as down and not required, with the classes that inject it.',
      },
    ],
    nest: 'Health indicators of `@nestjs/terminus` written for each system, metrics through a library of your choice, a system that is down at the start either stops it or fails every call, decided by hand.',
  },
  {
    id: 'secure',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'Credentials, TLS and what leaves the service',
    summary:
      'The secrets of every config (`LEGACY_*_PASSWORD`, `LEGACY_SSH_PRIVATE_KEY`, `LEGACY_SSH_PASSPHRASE`, `LEGACY_IMAP_ACCESS_TOKEN`) are `@Secret()` fields: masked in logs, HMAC digests in hooks. SSH and SFTP check the server’s host key against `hostFingerprint`; skipping the check (`isHostKeyUnchecked`) works only on a developer machine or in the development environment. FTP speaks plain FTP, explicit FTPS (`AUTH TLS`) or implicit FTPS (`security`), its CA and client certificate in `.native({ secureOptions })`; a certificate the client does not trust is `LegacySystemError`. LDAP takes `ldaps://` or `startTls` (never both: `leyyo.legacy.ldap.start-tls-on-ldaps`), its CA in `.native({ tlsOptions })`. SOAP sends its `headers` and the `Authorization` of `basic` only to the origin of the WSDL and of the service, never to a schema imported from another host, and never over plain `http` after an `https` WSDL (a warning is logged); an answer is cut at `maxResponseBytes` (10 MiB by default) with `LegacyQuotaError` as it is read. IMAP logs in with an OAuth2 token where the server takes one.',
    examples: [
      {
        id: 'legacy-secure',
        title: 'TLS of each driver, in main.ts',
        intro: 'The keys carry what changes per environment; the TLS objects only code gives.',
        kind: 'code',
        code: `import { readFileSync } from 'node:fs';
import { LEGACY_FTP_CONFIG, LegacyFtp } from '@leyyo/legacy-ftp';
import { LEGACY_IMAP_CONFIG, LegacyImap } from '@leyyo/legacy-imap';
import { LEGACY_LDAP_CONFIG, LegacyLdap } from '@leyyo/legacy-ldap';

const corporateCa = readFileSync('/secrets/corporate-ca.pem');

LegacyFtp.named('bank').configure(LEGACY_FTP_CONFIG) // LEGACY_FTP_BANK_SECURITY=explicit
  .native({ secureOptions: { ca: corporateCa } })
  .attach();
LegacyLdap.named('ad').configure(LEGACY_LDAP_CONFIG) // LEGACY_LDAP_AD_URL=ldaps://ad.velo.local:636
  .native({ tlsOptions: { ca: [corporateCa] } })
  .attach();
LegacyImap.named('damage').configure(LEGACY_IMAP_CONFIG) // LEGACY_IMAP_DAMAGE_ACCESS_TOKEN=...
  .native({ tls: { ca: [corporateCa] } })
  .attach();`,
        result:
          'The options win over what `.native(...)` gives for the same setting, with a warning; `.native(...)` never reaches a hook or a log.',
      },
    ],
    nest: 'The TLS settings and credentials of each library set in each provider; the host key of SSH unchecked by default, headers of a SOAP client sent wherever the client goes.',
  },
  {
    id: 'testing',
    level: 'expert',
    label: 'Tests without a server',
    summary:
      'Every driver ships a memory double under its `/testing` entry: `LegacySftpMemory`, `LegacyFtpMemory`, `LegacySshMemory`, `LegacyLdapMemory`, `LegacySoapMemory`, `LegacyImapMemory`. Each is a subclass of its driver, set up the same way (`.create(name).configure(...).attach()`), so `legacies.get(LegacySftp)` and `@InjectLegacy(LegacySftp, ...)` give it and its operations run through the base (the open check, the metrics, the state of the connection); it opens no socket. Each covers a documented subset and refuses the rest with a `DeveloperError` (`leyyo.legacy.sftp.memory-unsupported`, `leyyo.legacy.ssh.memory-unknown-command`, `leyyo.legacy.ldap.memory-unsupported`, `leyyo.legacy.imap.memory-unsupported`). `LegacyFilesMemory` of `@leyyo/legacy/testing` is the file server the SFTP and FTP doubles keep their files in (`files`), with the drivers’ path rules: a test of code that takes `LegacyFiles` uses it as it is. `legacies.$testReset()` forgets every connection, setup and hook without closing them; `testResets.$testRun()` of `@leyyo/core` runs it with the others.',
    examples: [
      {
        id: 'legacy-testing',
        title: 'Code that takes LegacyFiles, with no driver at all',
        intro:
          '`LegacyFilesMemory` is used as it is; its writes are atomic and its errors are the drivers’.',
        kind: 'run',
        logs: false,
        code: `import { Readable } from 'node:stream';
import { LegacyFilesMemory } from '@leyyo/legacy/testing';

const files = new LegacyFilesMemory('partner');
await files.mkdir('inbox/2026/11');
await files.write('inbox/2026/11/a.csv', 'r-1001;b-17');
await files.write('inbox/2026/11/b.csv', Readable.from(['r-1002;', 'b-21']));
await files.write('inbox/2026/11/a.csv', 'r-1001;b-17;late'); // replaced: canOverwrite is true by default
out('listed', (await files.list('inbox/2026/11')).map((e) => ({ name: e.name, path: e.path, type: e.type, size: e.size })));
out('b.csv', new TextDecoder().decode(await files.read('inbox/2026/11/b.csv')));
out('a folder', (await files.stat('inbox/2026'))?.type);
out('missing', { stat: (await files.stat('inbox/2025')) ?? null, exists: await files.exists('inbox/2025') });
try {
  await files.write('outbox/x.csv', 'x');
} catch (e) {
  out('a write into a missing folder', { error: (e as Error).name, params: (e as { params?: unknown }).params });
}`,
      },
    ],
    nest: "A mock of the library written in each test (`jest.mock('ssh2-sftp-client')`), or a server in a container.",
  },
  {
    id: 'native',
    level: 'guru',
    label: 'The library underneath',
    summary:
      "Each driver wraps one library and ships it, so an application never installs it itself and the process holds one copy: `ssh2` (`import { ssh2 } from '@leyyo/legacy-ssh'`), `basicFtp`, `ldapts`, `soap` and `imapflow` from their driver packages. `.native(...)` of a setup takes the library’s own options that no environment variable carries (ssh2’s `ConnectConfig` without what the options set, basic-ftp’s TLS and client options, ldapts’ `ClientOptions`, the client options of `soap` with `tls` or a whole `httpsAgent`, imapflow’s options with a `logger`); the driver’s options win over it, with a warning per setting. `native` of an open connection is the library’s client (ssh2’s `Client`, basic-ftp’s `Client`, the `Client` of `soap`, ...) for what the driver does not offer: port forwarding, a shell, another port of a WSDL. Reading it before the connection opens is a `DeveloperError` (`leyyo.legacy.not-open`). Its errors come as the library throws them; `mapError(e, op)` turns them into the classes of the package. On FTP, `native` bypasses the queue of the one control connection, so it is not used while operations run; on IMAP it is a new client after a reconnect.",
    examples: [
      {
        id: 'legacy-native',
        title: 'Port forwarding on the SSH connection',
        intro: 'What the driver does not offer, on its open client, with its errors mapped.',
        kind: 'code',
        code: `import { InjectLegacy } from '@leyyo/legacy';
import { LegacySsh } from '@leyyo/legacy-ssh';

class BookingTunnel {
  @InjectLegacy(LegacySsh, 'booking') accessor ssh!: LegacySsh;

  open(): Promise<NodeJS.ReadWriteStream> {
    return new Promise((resolve, reject) => {
      this.ssh.native.forwardOut('127.0.0.1', 0, 'db.booking.local', 5432, (e, channel) =>
        e ? reject(this.ssh.mapError(e, 'forward')) : resolve(channel),
      );
    });
  }
}`,
        result:
          'A failure comes back as a class of `@leyyo/legacy` (`LegacyUnavailableError`, `LegacySystemError`, ...), the ssh2 error as its cause.',
      },
    ],
    nest: 'The library is the API: every service uses its client and its errors directly.',
  },
  {
    id: 'own-driver',
    principles: ['solid-o'],
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A system the platform has no driver for (an AS/400 over a socket, a vendor protocol) gets one by extending `LegacyBase<N, O, C>`: `N` the library’s client, `O` the options (extending `LegacyOptions`: `connectTimeoutMs`, `timeoutMs`), `C` the config class when it differs. It implements `open()` (create the client and connect, reading `this.resolved()`), `shut(native)`, `check(native)` (the cheapest call that proves the system answers, for `ping`) and `errorClassOf(e)` (the class of a library error, `undefined` for `LegacySystemError`); `isNetworkCode(code)` tells Node’s codes of a system that cannot be reached, `warnOwned(native, keys)` warns for the settings of `.native(...)` it sets itself. Each public operation runs through `run(op, (native) => ...)`, which checks the connection is open, maps the errors and measures the operation; `op` is a fixed kebab-case word. A static `create(name)` returns a `LegacySetup` with the driver’s factory and its config class (`@Config(..., { prefix, onDemand: true })`); `configure` and `named` come from the base. The base gives it the rest: the pool, `@InjectLegacy`, the lifecycle, the health check, the metrics, the hooks and optional connections. A memory double extends the driver and overrides `open`, `shut`, `check` and the operations.',
    examples: [
      {
        id: 'legacy-own-driver',
        title: 'The shape of a driver',
        intro: '`LegacySsh` of `@leyyo/legacy-ssh` is a complete one to read.',
        kind: 'code',
        code: `import { Config, Field, Sealed, type HookSet } from '@leyyo/core';
import { LegacyBase, LegacySetup, LegacyUnavailableError, type LegacyErrorClass, type LegacyHook, type LegacyOptions, type LegacySettings } from '@leyyo/legacy';

export const LEGACY_ACME_CONFIG = 'velo.legacy.LegacyAcmeConfig';

export interface LegacyAcmeOptions extends LegacyOptions {
  readonly host: string;
}

@Config(LEGACY_ACME_CONFIG, { prefix: 'LEGACY_ACME', onDemand: true })
export class LegacyAcmeConfig implements LegacyAcmeOptions {
  @Field('leyyo.core.PlainText') @Sealed() host!: string;
  @Field('leyyo.core.Integer | undefined') connectTimeoutMs: number | undefined;
  @Field('leyyo.core.Integer | undefined') timeoutMs: number | undefined;
}

export class LegacyAcme extends LegacyBase<AcmeClient, LegacyAcmeOptions> {
  static create(name?: string): LegacySetup<LegacyAcme, LegacyAcmeOptions> {
    return new LegacySetup(name, (settings, n, _native, hooks) => new LegacyAcme(n, settings, hooks), LegacyAcmeConfig);
  }

  protected constructor(name: string, settings: LegacySettings<LegacyAcmeOptions, LegacyAcmeOptions>, hooks?: HookSet<LegacyHook>) {
    super('acme', name, settings, undefined, hooks);
  }

  /** An operation of the driver: measured, mapped, on the open client. */
  balance(account: string): Promise<number> {
    return this.run('balance', (client) => client.query('BAL', account));
  }

  protected async open(): Promise<AcmeClient> {
    const { host, connectTimeoutMs = 10_000 } = this.resolved();
    return AcmeClient.connect(host, { timeoutMs: connectTimeoutMs });
  }
  protected shut(client: AcmeClient): Promise<void> {
    return client.end();
  }
  protected check(client: AcmeClient): Promise<void> {
    return client.noop();
  }
  protected errorClassOf(e: unknown): LegacyErrorClass | undefined {
    return this.isNetworkCode((e as { code?: unknown }).code) ? LegacyUnavailableError : undefined;
  }
}`,
        result:
          "`LegacyAcme.named('core').configure(LEGACY_ACME_CONFIG).attach()` opens at bootstrap, has the health check `legacy-core`, the metrics and the hooks, and `@InjectLegacy(LegacyAcme, 'core')` gives it.",
      },
    ],
    nest: 'A provider written from scratch, with its own lifecycle, health indicator and error mapping.',
  },
];

/** The packages of legacy-mono, by what they add. */
export const LEGACY_PACKAGES = [
  {
    pkg: '@leyyo/legacy',
    library: 'none',
    what: 'the base: `LegacyBase`, `LegacySetup`, the pool `legacies`, `@InjectLegacy`, `LegacyHost`, the errors, `LegacyFiles`, `legacyDownloadGuard`, `legacyMetrics`',
  },
  {
    pkg: '@leyyo/legacy/testing',
    library: 'none',
    what: '`LegacyFilesMemory`, the files of a file transfer server in memory',
  },
  { pkg: '@leyyo/legacy-ssh', library: '`ssh2`', what: '`LegacySsh`: commands on a remote shell' },
  {
    pkg: '@leyyo/legacy-sftp',
    library: '`ssh2`',
    what: '`LegacySftp`: files over SFTP, on the SSH driver (`exec` works too)',
  },
  {
    pkg: '@leyyo/legacy-ftp',
    library: '`basic-ftp`',
    what: '`LegacyFtp`: files over FTP and FTPS',
  },
  {
    pkg: '@leyyo/legacy-ldap',
    library: '`ldapts`',
    what: '`LegacyLdap`: search, authenticate and change entries',
  },
  {
    pkg: '@leyyo/legacy-soap',
    library: '`soap`',
    what: '`LegacySoap`: calls of a WSDL’s operations',
  },
  {
    pkg: '@leyyo/legacy-imap',
    library: '`imapflow`',
    what: '`LegacyImap`: read and move the messages of a mailbox',
  },
] as const;

/** The timeouts each driver applies when its options give none; `0` turns one off. */
export const LEGACY_TIMEOUTS = [
  {
    driver: 'SSH, SFTP',
    defaults:
      '`connectTimeoutMs` 20 s (connecting, the handshake and the login), `timeoutMs` 5 min (a command, a file operation or a whole transfer, the health check), `keepaliveIntervalMs` 15 s with `keepaliveCountMax` 3, `downloadIdleTimeoutMs` 60 s (SFTP); `close()` destroys a socket the server has not closed within 5 s',
  },
  {
    driver: 'FTP',
    defaults:
      '`timeoutMs` 30 s of silence (basic-ftp’s), which also bounds connecting while `connectTimeoutMs` is missing; `downloadIdleTimeoutMs` 60 s',
  },
  {
    driver: 'LDAP',
    defaults: '`connectTimeoutMs` 10 s, `timeoutMs` 30 s per request, the bind included',
  },
  {
    driver: 'SOAP',
    defaults:
      '`timeoutMs` 60 s per call; `connectTimeoutMs` (the WSDL, the health check) is `timeoutMs` when missing; a call’s own `timeoutMs` wins over both; `maxResponseBytes` 10 MiB',
  },
  {
    driver: 'IMAP',
    defaults:
      '`connectTimeoutMs` 90 s and `timeoutMs` 5 min of silence (imapflow’s), `lockTimeoutMs` 30 s waiting for the mailbox lock, `downloadIdleTimeoutMs` 60 s',
  },
] as const;

/** The environment keys of each driver: read only when a connection uses the driver’s config. */
export const LEGACY_KEYS = [
  {
    pkg: '@leyyo/legacy-ssh',
    keys: 'HOST (required), PORT (22), USER (required), PASSWORD*, PRIVATE_KEY*, PASSPHRASE*, HOST_FINGERPRINT, IS_HOST_KEY_UNCHECKED, CONNECT_TIMEOUT_MS, TIMEOUT_MS, KEEPALIVE_INTERVAL_MS, KEEPALIVE_COUNT_MAX',
    prefix: 'LEGACY_SSH',
  },
  {
    pkg: '@leyyo/legacy-sftp',
    keys: 'the keys of SSH, and ROOT, DOWNLOAD_IDLE_TIMEOUT_MS; no fallback to LEGACY_SSH_*',
    prefix: 'LEGACY_SFTP',
  },
  {
    pkg: '@leyyo/legacy-ftp',
    keys: 'HOST (required), PORT (21, 990 with implicit), USER (anonymous), PASSWORD*, SECURITY (none, explicit, implicit; none), ROOT, CONNECT_TIMEOUT_MS, TIMEOUT_MS, DOWNLOAD_IDLE_TIMEOUT_MS',
    prefix: 'LEGACY_FTP',
  },
  {
    pkg: '@leyyo/legacy-ldap',
    keys: 'URL (required, ldap:// or ldaps://), BIND_DN, PASSWORD*, BASE_DN, START_TLS, CONNECT_TIMEOUT_MS, TIMEOUT_MS',
    prefix: 'LEGACY_LDAP',
  },
  {
    pkg: '@leyyo/legacy-soap',
    keys: 'WSDL_URL (required), ENDPOINT, SECURITY (none, basic, ws-security; none), USER, PASSWORD*, PASSWORD_TYPE (text, digest; text), CONNECT_TIMEOUT_MS, TIMEOUT_MS, MAX_RESPONSE_BYTES',
    prefix: 'LEGACY_SOAP',
  },
  {
    pkg: '@leyyo/legacy-imap',
    keys: 'HOST (required), PORT (993 secure, 143), SECURE, USER (required), PASSWORD*, ACCESS_TOKEN*, CONNECT_TIMEOUT_MS, TIMEOUT_MS, LOCK_TIMEOUT_MS, DOWNLOAD_IDLE_TIMEOUT_MS',
    prefix: 'LEGACY_IMAP',
  },
] as const;

/** The error classes of `@leyyo/legacy`, with what each means. */
export const LEGACY_ERRORS = [
  {
    name: 'LegacyUnavailableError',
    status: '503',
    means:
      'the system cannot be reached, the connection broke; the only class that marks a connection down',
  },
  {
    name: 'LegacyTimeoutError',
    status: '504',
    means:
      'one operation ran out of time, or the system refused it for now; the connection stays up',
  },
  {
    name: 'LegacyAuthenticationError',
    status: '500',
    means: 'refused credentials or rights, a host key that does not match: a problem of the setup',
  },
  {
    name: 'LegacyNotFoundError',
    status: '404',
    means: 'a file, folder, entry, mailbox or message that does not exist',
  },
  {
    name: 'LegacyConflictError',
    status: '409',
    means: 'what the operation creates exists, or the item is in use',
  },
  {
    name: 'LegacyQuotaError',
    status: '429',
    means:
      'a limit of connections, size or rate, a busy or throttled answer; the connection stays up',
  },
  {
    name: 'LegacyRequestError',
    status: '400',
    means:
      'the system refused the request itself: a wrong command, filter or argument, a client SOAP Fault, a path outside the root',
  },
  {
    name: 'LegacySystemError',
    status: '500',
    means: 'any other failure of the system or its library',
  },
] as const;

/** The developer error keys of the area: mistakes of the code or the setup. */
export const LEGACY_DEV_ERRORS = [
  { key: 'leyyo.legacy.invalid-name', when: 'a connection name that is not kebab-case' },
  { key: 'leyyo.legacy.missing-options', when: '`.attach()` without `.configure(...)`' },
  { key: 'leyyo.legacy.duplicate-name', when: 'two connections attached under one name' },
  {
    key: 'leyyo.legacy.not-found',
    when: '`legacies.get` or `@InjectLegacy` of a name nobody attached',
  },
  { key: 'leyyo.legacy.wrong-class', when: 'the connection of the name is of another class' },
  { key: 'leyyo.legacy.not-open', when: '`native` read before the connection opened' },
  {
    key: 'leyyo.legacy.ssh.missing-host-fingerprint',
    when: 'an SSH or SFTP connection without `hostFingerprint`',
  },
  {
    key: 'leyyo.legacy.ssh.host-key-unchecked',
    when: '`isHostKeyUnchecked` outside a developer machine and the development environment',
  },
  {
    key: 'leyyo.legacy.sftp.invalid-root',
    when: 'a `root` that does not exist on the server or is no folder',
  },
  { key: 'leyyo.legacy.ldap.invalid-url', when: 'a URL that is not `ldap://` or `ldaps://`' },
  { key: 'leyyo.legacy.ldap.start-tls-on-ldaps', when: '`startTls` with an `ldaps://` URL' },
  { key: 'leyyo.legacy.ldap.missing-base', when: 'a search without `base` and without `baseDn`' },
  { key: 'leyyo.legacy.soap.missing-user', when: '`basic` or `ws-security` without a user' },
  {
    key: 'leyyo.legacy.soap.unknown-operation',
    when: '`call` of an operation the WSDL does not have',
  },
  { key: 'leyyo.legacy.imap.missing-credentials', when: 'neither a password nor an access token' },
] as const;

/** The exported names of each package, beyond the driver class, by what they are for. */
export const LEGACY_NAMES = [
  {
    pkg: '@leyyo/legacy',
    names:
      '`LEGACY_DEFAULT_NAME` (`main`), `LegacyOptions`, `LegacySettings`, `LegacyFactory`, `LegacyBaseClass`, `LegacyPool` (of `legacies`), `LegacyErrorClass`, `LegacyFileEntry`, `LegacyFileBody` (text, bytes or a stream), `LegacyWriteOptions` (`canOverwrite`), `LegacyFileType` and `LegacyFileTypeItems`, `LegacyHook`, `LegacyMetrics`, `LegacyOperation`, `OperationResult`, `LegacyDownloadGuard`, `LegacyDownloadGuardOptions`, `LEGACY_DOWNLOAD_IDLE_TIMEOUT_MS`',
  },
  {
    pkg: '@leyyo/legacy-ssh',
    names:
      '`LEGACY_SSH_CONFIG`, `LegacySshConfig`, `LegacySshCommonConfig` (the fields a driver over SSH extends under its own prefix), `LegacySshSetup`, `LegacySshOptions`, `LegacySshNative` (ssh2’s `ConnectConfig` without what the options set), `LegacySshExecOptions`, `LegacySshExecResult`, `ssh2` and its types `Ssh2`',
  },
  {
    pkg: '@leyyo/legacy-sftp',
    names: '`LEGACY_SFTP_CONFIG`, `LegacySftpConfig`, `LegacySftpSetup`, `LegacySftpOptions`',
  },
  {
    pkg: '@leyyo/legacy-ftp',
    names:
      '`LEGACY_FTP_CONFIG`, `LegacyFtpConfig`, `LegacyFtpSetup`, `LegacyFtpOptions`, `LegacyFtpNative` (basic-ftp’s TLS and client options), `LegacyFtpSecurity` and `LegacyFtpSecurityItems` (`none`, `explicit`, `implicit`), `basicFtp`',
  },
  {
    pkg: '@leyyo/legacy-ldap',
    names:
      '`LEGACY_LDAP_CONFIG`, `LegacyLdapConfig`, `LegacyLdapSetup`, `LegacyLdapOptions`, `LegacyLdapNative` (ldapts’ `ClientOptions`), `LegacyLdapFilter` (a text or a filter object), `LegacyLdapSearchOptions`, `LegacyLdapEntry`, `LegacyLdapAttributes`, `LegacyLdapScope` and `LegacyLdapScopeItems` (`base`, `one`, `sub`), `ldapts`',
  },
  {
    pkg: '@leyyo/legacy-soap',
    names:
      '`LEGACY_SOAP_CONFIG`, `LegacySoapConfig`, `LegacySoapSetup`, `LegacySoapConf` (the fields of the config), `LegacySoapOptions` (with `headers` and `soapHeaders`), `LegacySoapHeader`, `LegacySoapNative` (the client options of `soap`, `tls`, `httpsAgent`), `LegacySoapTls`, `LegacySoapCallOptions`, `LegacySoapResult`, `LegacySoapOperation`, `LegacySoapSecurity` and `LegacySoapSecurityItems`, `LegacySoapPasswordType` and `LegacySoapPasswordTypeItems`, `soap`',
  },
  {
    pkg: '@leyyo/legacy-imap',
    names:
      '`LEGACY_IMAP_CONFIG`, `LegacyImapConfig`, `LegacyImapSetup`, `LegacyImapOptions`, `LegacyImapNative` (imapflow’s options), `LegacyImapQuery`, `LegacyImapFetchQuery`, `LegacyImapMessage`, `LegacyImapMailbox`, `imapflow`',
  },
] as const;
