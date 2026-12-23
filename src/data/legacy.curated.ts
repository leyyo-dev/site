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
    level: 'build',
    label: 'A connection, its keys and the pool',
    summary:
      "Each system has a driver: `LegacySftp`, `LegacySsh`, `LegacyFtp`, `LegacyLdap`, `LegacySoap`, `LegacyImap`. A connection is set up once in `main.ts`: `.configure(LEGACY_SFTP_CONFIG)` reads its keys from the environment and the config files (`LEGACY_SFTP_*`; a connection named other than `main` reads `LEGACY_SFTP_<NAME>_*`), `.configure({ ... })` takes the options in code. `.attach()` builds it there and returns it; a setup left without `.attach()` is attached at the start. **When a connection opens.** A legacy driver only sends requests, so its connection opens on its first operation, not at bootstrap, and loads its library there: importing a driver loads nothing. `LegacyHost` still reads and checks the config of every connection at bootstrap, so a missing or wrong key stops the start, opened or not; at shutdown it closes the connections that opened, and no operation opens one after it. Operations that come first together share one open; one whose open fails fails with the mapped error (`op: 'connect'`), and the next operation tries again. `await connection.connect()` opens one by hand. `eager: true` in `.configure(...)`, the connection’s own key (`LEGACY_FTP_EAGER`, `LEGACY_SFTP_PARTNER_EAGER`) or `LEGACY_EAGER` for every legacy connection, which wins over the other two, opens it at bootstrap again, where a required connection that cannot open stops the start. Since 2026-12-02 (before, every connection opened at bootstrap): a partner’s server that is down, or a wrong password, no longer keeps the whole service from starting, and the first operation fails instead; a service that would rather not start says `eager`. The start logs `connection left for its first use` once per connection, and the first open `connection opened on its first use`. A service takes a connection with `@InjectLegacy(LegacySftp, 'partner')` (typed by its class; `@InjectLegacy('partner')` gives `LegacyBase`) or `legacies.get(LegacySftp, 'partner')`; both are read on every access, so the order of setup and bootstrap does not matter. Names are kebab-case and unique in the pool. `legacies.list()` gives every connection with its `name`, `tech` and `isConnected`; after the stop `isConnected` is `false`. Why the base has no operations of its own beyond `connect`, `close` and `ping`: an SFTP server, a SOAP service and a directory have nothing in common to put there, so each driver keeps its own operations and shares only the lifecycle, the pool, the health check, the metrics and the errors. Why one repository for them: they are the old systems an enterprise application still talks to, and they are found by what they are to the platform, not by protocol.",
    examples: [
      {
        id: 'legacy-connect',
        title: 'Pick up a partner’s invoices from their SFTP server',
        intro:
          'A partner still drops its invoices as CSV files on an SFTP server, and once a file was imported twice because a job crashed halfway. Every night the import reads the outbox and moves each file to `done`, so nothing is read twice. In `main.ts` the connection is the real SFTP driver, its keys from the environment; here its memory double stands in, and the service does not change.',
        kind: 'run',
        logs: false,
        code: `import { container, Injectable } from '@leyyo/core';
import { InjectLegacy } from '@leyyo/legacy';
import { LegacyHost } from '@leyyo/legacy'; // hide
import { LegacySftp } from '@leyyo/legacy-sftp';
import { LegacySftpMemory } from '@leyyo/legacy-sftp/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/partners/invoice-import.job.ts
@Injectable()
class InvoiceImport {
  @InjectLegacy(LegacySftp, 'partner')
  accessor sftp!: LegacySftp; // read on every access, so setup order never matters

  async run(): Promise<string[]> {
    const imported: string[] = [];
    for (const entry of await this.sftp.list('outbox')) {
      const csv = new TextDecoder().decode(await this.sftp.read(entry.path));
      imported.push(\`\${entry.name}: \${csv}\`);
      await this.sftp.rename(entry.path, \`done/\${entry.name}\`); // never read twice
    }
    return imported;
  }
}

// src/main.ts: one line per connection; the keys come from the environment
// LegacySftp.named('partner').configure(LEGACY_SFTP_CONFIG).attach(); // LEGACY_SFTP_PARTNER_HOST, _USER, ...
// LegacyFtp.configure(LEGACY_FTP_CONFIG).attach();                    // main: LEGACY_FTP_HOST, ...
// LegacyFtp.named('archive').configure({ host: 'ftp.velo.local', root: '/archive' }).attach(); // options in code
// hide-start
const memory = LegacySftpMemory.create('partner').configure({ host: 'memory', user: 'velo' }).attach();
const app = await testKit.app({ classes: [LegacyHost, InvoiceImport] });
await memory.files.mkdir('outbox');
await memory.files.mkdir('done');
await memory.files.write('outbox/inv-2026-0042.csv', 'r-1001;b-17;240.00');
await memory.files.write('outbox/inv-2026-0043.csv', 'r-1002;b-21;95.50');
// hide-end

// src/partners/invoice-import.schedule.ts: every night at two
out('imported', await container.get(InvoiceImport).run());
out('done', (await memory.files.list('done')).map((e) => e.path)); // hide
await app.stop(); // hide`,
      },
    ],
    nest: 'A provider with a token of your own around `ssh2-sftp-client`, `basic-ftp` or `ldapts`, opened in `onModuleInit` and closed in `onModuleDestroy` by hand, its settings read from `ConfigService` key by key.',
  },
  {
    id: 'files',
    principles: ['solid-l'],
    level: 'build',
    label: 'Files over SFTP and FTP: one interface',
    summary:
      '`LegacySftp` and `LegacyFtp` implement the same `LegacyFiles`: `list`, `stat`, `exists`, `read`, `readStream`, `write`, `rename`, `remove`, `mkdir`, `rmdir`, with `LegacyFileEntry` (`name`, `path`, `type`, `size`, `modifiedAt`) and `LegacyFileType` (`file`, `directory`, `symlink`, `other`), so code that takes `LegacyFiles` moves between them. Paths are POSIX paths relative to the connection’s `root` (absolute, or relative to the login folder), which the driver checks when it opens and never creates; an absolute path, a path with `..`, or the root where a file is needed is a `LegacyRequestError`. `write` takes text, bytes or a stream and writes a temporary file next to the target (`.<name>.<random>.tmp` on SFTP, `.<name>.<random>.part` on FTP), then renames it into place, so a reader never sees half a file; `canOverwrite: false` refuses an existing file with `LegacyConflictError` (409). A missing file is `LegacyNotFoundError` (404), and `rmdir` of a folder that is not empty `LegacyConflictError` (409). `remove`, `rmdir` and `mkdir` do nothing when there is nothing to do; `mkdir` creates the missing parents.',
    examples: [
      {
        id: 'legacy-files',
        title: 'One archive job for the SFTP and the FTP server',
        intro:
          'The rentals of the day are archived on the partner’s SFTP server and on the bank’s FTP server, and the bank will move to SFTP next year. Both drivers are `LegacyFiles`, so the job is written once and survives the move. When it runs twice on the same day, `canOverwrite: false` keeps the first archive. Memory doubles stand in for both servers.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { legacies, type LegacyFiles } from '@leyyo/legacy';
import { LegacyHost } from '@leyyo/legacy'; // hide
import { LegacyFtp } from '@leyyo/legacy-ftp';
import { LegacyFtpMemory } from '@leyyo/legacy-ftp/testing'; // hide
import { LegacySftp } from '@leyyo/legacy-sftp';
import { LegacySftpMemory } from '@leyyo/legacy-sftp/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/archive/archive.job.ts
async function archive(files: LegacyFiles, day: string) {
  // the write goes to a temporary file first and is renamed into place: no reader sees half a file
  await files.mkdir(\`archive/\${day}\`); // creates the missing parents, does nothing when it is there
  await files.write(\`archive/\${day}/rentals.csv\`, 'r-1001;b-17\\nr-1002;b-21\\n', { canOverwrite: false });
  return files.stat(\`archive/\${day}/rentals.csv\`);
}

LegacySftpMemory.create('partner').configure({ host: 'memory', user: 'velo' }).attach(); // hide
LegacyFtpMemory.create('bank').configure({ host: 'memory' }).attach(); // hide
const app = await testKit.app({ classes: [LegacyHost] }); // hide

// the nightly run: main.ts attached LegacySftp 'partner' and LegacyFtp 'bank' from their configs
const onSftp = await archive(legacies.get(LegacySftp, 'partner'), '2026-11-25');
out('sftp', { type: onSftp?.type, size: onSftp?.size });
const onFtp = await archive(legacies.get(LegacyFtp, 'bank'), '2026-11-25');
out('ftp', { type: onFtp?.type, size: onFtp?.size });

try {
  await archive(legacies.get(LegacySftp, 'partner'), '2026-11-25'); // the job ran again
} catch (e) {
  out('again', (e as BaseError).name);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Two libraries with two APIs (`ssh2-sftp-client`, `basic-ftp`), their paths and errors handled in each service; a reader can see half a file unless the upload is renamed by hand.',
  },
  {
    id: 'ssh',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'Commands over SSH',
    summary:
      '`LegacySsh` opens one SSH connection (`ssh2`) on its first operation (at bootstrap with `eager: true` or `LEGACY_SSH_EAGER`), keeps it open to shutdown and runs every command on a channel of its own; a dropped connection is made again by the next operation. `exec(command, { cwd, env, stdin, timeoutMs, maxOutputBytes })` runs a command through the user’s shell and waits for it to end: `{ stdout, stderr, code, signal? }`, the output as UTF-8 text. A non-zero exit code is a result, never an error; a command ended by a signal has `code: null` and its `signal`. `cwd` and `env` are set with a POSIX shell’s `cd` and `export` before the command; an `env` name that is not letters, digits and `_` is a `LegacyRequestError` (400); `stdin` is written to the command’s input. A command longer than its timeout (`timeoutMs` of the call, else of the connection, 5 minutes by default, `0` for none) fails with `LegacyTimeoutError` and the connection stays up. The command is killed at the server: the driver sends it the `KILL` signal (the `signal` request of the SSH protocol) before it closes its channel, since without a terminal a closed channel kills nothing at the server and the command would run on until it writes to its closed output or ends by itself. The server must support the request (OpenSSH does since 7.9); one that does not ignores it, and then the command may run on. The signal goes out through a private call of ssh2 (its public `signal` sends nothing once the command’s stdin ended); with an ssh2 that no longer has it the channel is only closed and the developer is warned once (`leyyo.legacy.ssh.signal.missing`); output past `maxOutputBytes` (16 MiB by default, stdout and stderr together) fails with `LegacyQuotaError` (429). In a test, `LegacySshMemory` runs no shell: `answer(command, result)` says what a command answers (an exact text or a regular expression, a result or a function of the call), and `commands` lists what it was asked, with `cwd` and `env`. The server is checked by its host key: `hostFingerprint` (`SHA256:...`, as `ssh-keygen -l` prints it) is required, and a server with another key is refused with `LegacyAuthenticationError`.',
    examples: [
      {
        id: 'legacy-ssh',
        title: 'Run the nightly export of the old booking system',
        intro:
          'The old booking system has no API, only a shell script on its server that the night operator used to run by hand. Now the job runs it over SSH; a date the script does not like ends with exit code 2, which is an answer to read, not an error, since only the caller knows what a non-zero code means for its script. The memory double here stands for the server and answers the two commands.',
        kind: 'run',
        logs: false,
        code: `import { legacies } from '@leyyo/legacy';
import { LegacyHost } from '@leyyo/legacy'; // hide
import { LegacySsh } from '@leyyo/legacy-ssh';
import { LegacySshMemory } from '@leyyo/legacy-ssh/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
LegacySshMemory.create('booking').configure({ host: 'memory', user: 'velo' }).attach()
  .answer('./export.sh 2026-11-24', { stdout: 'exported 412 rentals\\n' })
  .answer(/export\\.sh 2026-13-01/, { stderr: 'invalid date\\n', code: 2 });
const app = await testKit.app({ classes: [LegacyHost] });
// hide-end
// src/booking/booking-export.job.ts
function exportDay(day: string) {
  // in a class, @InjectLegacy(LegacySsh, 'booking') gives the same
  return legacies.get(LegacySsh, 'booking').exec(\`./export.sh \${day}\`, { cwd: '/opt/booking', env: { LANG: 'C' } });
}

const run = await exportDay('2026-11-24');
out('stdout', run.stdout.trim());
out('code', run.code);

const typo = await exportDay('2026-13-01'); // a month nobody has
if (typo.code !== 0) out('failed', typo.stderr.trim());
await app.stop(); // hide`,
      },
      {
        id: 'legacy-ssh-setup',
        title: 'A real server, checked by its host key',
        intro:
          'Without a host key check, anyone who can answer on the booking server’s address gets the export user’s password and the data. The fingerprint is the one `ssh-keyscan -p 22 host | ssh-keygen -lf -` prints; ops put it next to the other keys.',
        kind: 'code',
        code: `// src/main.ts
import { LEGACY_SSH_CONFIG, LegacySsh } from '@leyyo/legacy-ssh';

// LEGACY_SSH_BOOKING_HOST=booking.velo.local
// LEGACY_SSH_BOOKING_USER=export
// LEGACY_SSH_BOOKING_PRIVATE_KEY=-----BEGIN OPENSSH PRIVATE KEY-----...
// LEGACY_SSH_BOOKING_HOST_FINGERPRINT=SHA256:nThbg6kXUpJWGl7E1IGOCspRomTxdCARLviKw6E5SY8
LegacySsh.named('booking')
  .configure(LEGACY_SSH_CONFIG)
  .native({ algorithms: { compress: ['zlib@openssh.com', 'none'] } }) // ssh2's own options
  .attach();`,
        result:
          'Without a fingerprint the connection does not open (`leyyo.legacy.ssh.missing-host-fingerprint`); `isHostKeyUnchecked: true` takes any key only of a loopback server, of the trusted network (`TRANSPORT_TRUSTED_HOSTS`) or with `insecure: { reason }` (`LEGACY_SSH_INSECURE_REASON`, `LEGACY_SFTP_INSECURE_REASON`), logging once a warning with the fingerprint it saw; elsewhere the open fails with `leyyo.core.transport.refused`, in every environment (2026-12-03; before, `IS_LOCAL=true` or `DEPLOY_ENV=development` allowed it for any host).',
      },
    ],
    nest: '`ssh2` or `node-ssh` used directly: the host key unchecked unless a `hostVerifier` is written, no limit on a command or its output, a non-zero exit handled by each caller.',
  },
  {
    id: 'ldap',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'A directory: search and check a password',
    summary:
      '`LegacyLdap` (on `ldapts`) binds as the service account (`bindDn`, `password`; anonymous without them) when it opens, and binds again, after StartTLS when `startTls` is set, on the first operation after the server dropped it. `search(filter, { base, scope, attributes, sizeLimit, paged })` gives the entries that match (`scope` is `base`, `one` or `sub`, the default; the base is `baseDn` when missing); `findOne` the first or `undefined`; `authenticate(dn, password)` whether the password is the user’s, by a bind on a client of its own, `false` for a wrong one and for an empty password without asking the server (LDAP takes it as an anonymous bind). Adding an entry that exists is `LegacyConflictError` (409). `LegacyLdapMemory` keeps a directory in memory with the driver’s errors; its filters are equality, presence, substring, `>=`, `<=`, `&`, `|` and `!`. `add`, `modify` (ldapts `Change` objects), `delete` and `compare` change and check entries. A filter is a text or an ldapts filter object; a value of a user never goes into a filter text by hand: `ldapts.escapeFilter` escapes it (`ldapts` is imported from `@leyyo/legacy-ldap/sdk`, the entry that re-exports the library), and the filter objects need no escaping. `paged` reads more entries than the server’s own limit (1000 in Active Directory) in pages, as one list.',
    examples: [
      {
        id: 'legacy-ldap',
        title: 'Staff sign in with their directory password',
        intro:
          'Shop staff already have an account in the company directory, and nobody wants a second password to forget. The sign-in finds the user by the name typed into the form, escaped so a name like `emma)(uid=*` matches nobody, then checks the password with a bind: the directory checks it, the service never sees a hash. The shop manager’s screen lists the staff of one shop from the same directory. A memory double stands in for the directory.',
        kind: 'run',
        logs: false,
        code: `import { legacies } from '@leyyo/legacy';
import { LegacyHost } from '@leyyo/legacy'; // hide
import { LegacyLdap } from '@leyyo/legacy-ldap';
import { ldapts } from '@leyyo/legacy-ldap/sdk';
import { LegacyLdapMemory } from '@leyyo/legacy-ldap/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const ldap = LegacyLdapMemory.create('staff').configure({ url: 'ldap://memory', baseDn: 'dc=velo,dc=example' }).attach();
const app = await testKit.app({ classes: [LegacyHost] });
await ldap.add('dc=velo,dc=example', { objectClass: 'domain', dc: 'velo' });
await ldap.add('ou=staff,dc=velo,dc=example', { objectClass: 'organizationalUnit', ou: 'staff' });
for (const [uid, shop] of [['emma', 'kadikoy'], ['zofia', 'besiktas'], ['ali', 'kadikoy']]) {
  await ldap.add(\`uid=\${uid},ou=staff,dc=velo,dc=example\`, {
    objectClass: ['inetOrgPerson'], uid, cn: uid[0]!.toUpperCase() + uid.slice(1), departmentNumber: shop, userPassword: \`\${uid}-secret\`,
  });
}
// hide-end
// src/staff/staff-sign-in.service.ts
async function signIn(name: string, password: string) {
  const directory = legacies.get(LegacyLdap, 'staff');
  const user = await directory.findOne(ldapts.escapeFilter\`(&(objectClass=inetOrgPerson)(uid=\${name}))\`, { attributes: ['cn'] });
  if (user === undefined) return 'unknown user';
  return (await directory.authenticate(user.dn, password)) ? \`welcome, \${user['cn']}\` : 'wrong password';
}

// src/staff/shop-staff.service.ts: the manager's screen
async function staffOf(shop: string) {
  const staff = await legacies.get(LegacyLdap, 'staff').search(ldapts.escapeFilter\`(departmentNumber=\${shop})\`, {
    base: 'ou=staff,dc=velo,dc=example',
    attributes: ['uid'], // only what the screen shows
  });
  return staff.map((entry) => entry['uid']);
}

// POST /staff/sign-in, three times, and the manager's screen of Kadıköy
out('emma', await signIn('emma', 'emma-secret'));
out('a guess', await signIn('emma', 'guess'));
out('an injection', await signIn('emma)(uid=*', 'x'));
out('kadikoy', await staffOf('kadikoy'));
await app.stop(); // hide`,
      },
    ],
    nest: '`ldapts` or `ldapjs` used directly, often behind Passport: filter texts built with string concatenation unless escaped by hand, no timeout by default.',
  },
  {
    id: 'soap',
    level: 'build',
    label: 'SOAP services',
    summary:
      '`LegacySoap` is the client of one WSDL (on the `soap` library): opening loads the WSDL, and the connection opens on its first call, so a wrong WSDL fails that call; with `eager: true` (or `LEGACY_SOAP_EAGER`) it opens at bootstrap, where a wrong WSDL stops the start. `call(operation, args, { headers, soapHeaders, timeoutMs })` runs an operation by its name and gives `{ result, rawResponse }`, the body of the answer and its XML; an operation the WSDL does not have is a `DeveloperError` (`leyyo.legacy.soap.unknown-operation`). `operations()` lists the WSDL’s operations (`service`, `port`, `operation`, `input`, `output`). `security` is `none`, `basic` (HTTP Basic) or `ws-security` (a UsernameToken, `passwordType` `text` or `digest`); `endpoint` replaces the address in the WSDL. A Fault of the client is `LegacyRequestError` (400), one of the server `LegacySystemError`, a WS-Security Fault or HTTP 401/403 `LegacyAuthenticationError`; the params carry `faultCode`, `faultSubcode`, `faultString` and the HTTP `status`, never the body. The metrics label every call `op="call"`, never with the operation’s name. A Fault of the server (`soap:Server`, `Database offline`) is a `LegacySystemError` with no status of its own: a fault of the service, not of its caller. `LegacySoapMemory` reads no WSDL: `answer(operation, handler)` and `fault(operation, { code, text })` say what an operation answers, and `calls` lists the calls it took. Why a Fault’s body never reaches the error: it may echo the request, and the request of a registry or a bank holds personal data that must not reach a log.',
    examples: [
      {
        id: 'legacy-soap',
        title: 'Check a rider’s identity number with the government service',
        intro:
          'A rental contract in Turkey needs a verified identity number, and the population registry (KPS) answers only over SOAP. A number typed with a digit missing comes back as a client Fault, which reaches the service as a `LegacyRequestError` with the fault’s code and text, never its body. The memory double here stands for the registry: it accepts this number and refuses the short one.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { legacies } from '@leyyo/legacy';
import { LegacyHost } from '@leyyo/legacy'; // hide
import { LegacySoap } from '@leyyo/legacy-soap';
import { LegacySoapMemory } from '@leyyo/legacy-soap/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const kps = LegacySoapMemory.create('kps').configure({ wsdlUrl: 'memory' }).attach();
kps.answer('TCKimlikNoDogrula', (args) => ({ TCKimlikNoDogrulaResult: (args as { TCKimlikNo: string }).TCKimlikNo === '10000000146' }));
const app = await testKit.app({ classes: [LegacyHost] });
// hide-end
// src/riders/identity.service.ts
async function isIdentityVerified(rider: { tckn: string; name: string; surname: string; birthYear: number }) {
  // main.ts attached LegacySoap.named('kps').configure(LEGACY_SOAP_CONFIG): the WSDL loads on the first call
  const { result } = await legacies.get(LegacySoap, 'kps').call<{ TCKimlikNoDogrulaResult: boolean }>(
    'TCKimlikNoDogrula', // an operation of the WSDL, by its name
    { TCKimlikNo: rider.tckn, Ad: rider.name, Soyad: rider.surname, DogumYili: rider.birthYear },
    { headers: { 'Request-Id': 'rq-7f3a91' } },
  );
  return result.TCKimlikNoDogrulaResult;
}

out('verified', await isIdentityVerified({ tckn: '10000000146', name: 'EMMA', surname: 'DEMIR', birthYear: 1990 }));
kps.fault('TCKimlikNoDogrula', { code: 'soap:Client', text: 'Invalid TCKN' }); // hide

try {
  await isIdentityVerified({ tckn: '1000000014', name: 'EMMA', surname: 'DEMIR', birthYear: 1990 }); // a digit missing
} catch (e) {
  // a 400 for the form, with the registry's own words
  out('error', (e as BaseError).name);
  out('params', (e as BaseError).params);
}
await app.stop(); // hide`,
      },
      {
        id: 'legacy-soap-setup',
        title: 'A bank service with WS-Security and a client certificate',
        intro:
          'Refunds above a limit go through the bank’s old SOAP payment service, which wants WS-Security and a client certificate. What no environment variable carries goes to the options and to `.native(...)`.',
        kind: 'code',
        code: `// src/main.ts
import { readFileSync } from 'node:fs';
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
    level: 'build',
    label: 'A mailbox over IMAP',
    summary:
      '`LegacyImap` (on `imapflow`) reads a mailbox of Exchange, Microsoft 365, Gmail, Dovecot or any IMAP4rev1 server; messages are named by their UID. `mailboxes()`, `search(mailbox, query)` (imapflow’s search object: `{ seen: false, from, since }`), `fetch(mailbox, uids, query)` (`source`, `envelope`, `flags`, `size`, `internalDate`, `bodyStructure`, `headers`), `download(mailbox, uid, part?)` as a stream, `markSeen` / `markUnseen`, `move` (the new UIDs when the server tells them, a `Map` of old UID to new; a moved message keeps its flags), `delete` (for good: `\\Deleted` and EXPUNGE) and `append`. The login is a `password` or an OAuth2 `accessToken` (XOAUTH2), which wins; `secure` (TLS from the start) is the default, and without it the connection must upgrade with STARTTLS before it logs in. Every operation on a mailbox holds imapflow’s lock of the connection, so they run one after the other; a stream of `download` keeps the lock until it is read to its end or destroyed. A mailbox that does not exist is `LegacyNotFoundError` (404). `LegacyImapMemory` keeps the mailboxes in memory; `deliver(mailbox, source, flags?)` puts a message in as a mail server would.',
    examples: [
      {
        id: 'legacy-imap',
        title: 'Turn damage reports from e-mail into tickets',
        intro:
          'Riders report damage by writing to damage@velo.example, and the mails sat unread for days because nobody owned that inbox. Now a job takes the unread mails, opens a ticket for each and moves them to `Archive`. The memory double stands for the mail server and has one unread report and one already read.',
        kind: 'run',
        logs: false,
        code: `import { legacies } from '@leyyo/legacy';
import { LegacyHost } from '@leyyo/legacy'; // hide
import { LegacyImap } from '@leyyo/legacy-imap';
import { LegacyImapMemory } from '@leyyo/legacy-imap/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// hide-start
const memory = LegacyImapMemory.create('damage').configure({ host: 'memory', user: 'damage@velo.example' }).attach();
const app = await testKit.app({ classes: [LegacyHost] });
const mail = (from: string, subject: string) => \`From: \${from}\\r\\nTo: damage@velo.example\\r\\nSubject: \${subject}\\r\\n\\r\\nSee the photo.\\r\\n\`;
memory.deliver('INBOX', mail('emma@mail.example', 'Flat tyre on b-17'));
memory.deliver('INBOX', mail('zofia@mail.example', 'Broken bell on b-21'), ['\\\\Seen']);
memory.deliver('Archive', mail('ali@mail.example', 'Old report'));
// hide-end
// src/damage/damage-mail.job.ts
async function ticketsFromMail() {
  const mailbox = legacies.get(LegacyImap, 'damage');
  const unread = await mailbox.search('INBOX', { seen: false }); // UIDs, the names of the messages
  const tickets = (await mailbox.fetch('INBOX', unread, { envelope: true })).map((message) => ({
    from: message.envelope?.from?.[0]?.address,
    subject: message.envelope?.subject,
  }));
  await mailbox.markSeen('INBOX', unread);
  const moved = await mailbox.move('INBOX', unread, 'Archive'); // a moved message gets a new UID there
  return { tickets, moved: Object.fromEntries(moved) };
}

out('run', await ticketsFromMail());
await app.stop(); // hide`,
      },
    ],
    nest: '`imapflow` used directly: its lock taken and released by hand around every mailbox operation, a refused STORE or MOVE seen only in its log.',
  },
  {
    id: 'timeouts',
    principles: ['timeouts'],
    level: 'scale',
    label: 'Timeouts that never wait forever',
    summary:
      'Every wait on a legacy system has a default: a generous ceiling that only stops waiting forever on a system that went silent, never one that cuts normal work short (the table above). Each is an option and a config key with its unit in the name (`connectTimeoutMs`, `timeoutMs`, ...), and `0` turns it off. An operation that runs out of its time is `LegacyTimeoutError` (504) and the connection stays up; a connect of SSH, FTP or IMAP that runs out of its time is `LegacyUnavailableError`, the server cannot be reached. A stream a caller gets (`readStream` of SFTP and FTP, `download` of IMAP) holds something on the server: a file handle, the one control connection of FTP, the lock of a mailbox. A stream nobody reads for `downloadIdleTimeoutMs` (60 seconds by default) is destroyed with `LegacyTimeoutError`, which gives that back; it has an `error` listener from the start, so a failure before anyone reads never ends the process. `legacyDownloadGuard.wrap(stream, { connection, op, idleTimeoutMs, release })` is that guard, for a driver of your own; `LEGACY_DOWNLOAD_IDLE_TIMEOUT_MS` is its default (60,000), `release` runs once whether the stream was read to its end or destroyed, and the error carries `connection`, `op` and `idleTimeoutMs` (504). `close()` of SSH and SFTP says goodbye and destroys the socket of a server that has not closed it within 5 seconds.',
    examples: [
      {
        id: 'legacy-timeouts',
        title: 'A download nobody finished reading',
        intro:
          'A bug left a `readStream` of the partner’s server unread, and with it a file handle on the server; after a week the partner’s server refused new sessions. The guard every driver puts around its streams destroys it once it sat idle too long (60 seconds by default, 50 ms here) and gives the handle back. This is the guard as a driver of your own uses it.',
        kind: 'run',
        logs: false,
        code: `import { PassThrough } from 'node:stream';
import type { BaseError } from '@leyyo/core';
import { legacyDownloadGuard } from '@leyyo/legacy';

// src/legacy/acme.driver.ts
function guardedDownload(remote: PassThrough) {
  // the stream of the library, wrapped before the caller gets it
  return legacyDownloadGuard.wrap(remote, {
    connection: 'partner',
    op: 'read-stream',
    idleTimeoutMs: 50,
    release: () => remote.destroy(), // give the file handle back; runs once, however the stream ends
  });
}

// the caller forgot to read it
const remote = new PassThrough();
const download = guardedDownload(remote);
const error = await new Promise<BaseError>((resolve) => download.once('error', resolve));
out('error', error.name);
out('params', error.params);
out('released', remote.destroyed);`,
      },
    ],
    nest: 'The defaults of each library: `ldapts` and the axios of `soap` wait without a limit, a stream left unread keeps its file handle or connection until the process ends.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'The errors of a legacy system, by class',
    summary:
      'Every driver maps its library’s errors to the same eight classes of `@leyyo/legacy` (the table above), the library’s error as the cause and `connection` and `op` in the params: a caller catches `LegacyNotFoundError`, never an SFTP `NO_SUCH_FILE`, an FTP 550, an LDAP 32 or an IMAP `NONEXISTENT`. Only `LegacyUnavailableError` (503: the system cannot be reached, the connection broke) marks a connection down. A refused login or right is `LegacyAuthenticationError`, 500, a problem of the setup; a timeout of one operation or a refusal for now (FTP 450 and 451, an IMAP `UNAVAILABLE` answer) is `LegacyTimeoutError` (504); a limit, a busy or throttled answer (a SOAP 429, LDAP 51, imapflow’s `ETHROTTLE`, FTP 452 and 552) is `LegacyQuotaError` (429); none of them takes the connection down. Their message names the connection and the operation (`Legacy system bank has no such item (read)`), and the params carry `connection` and `op`. An operation on a connection that was closed is `LegacyUnavailableError` (503). `mapError(e, op)` maps an error of the native client the same way, for code that uses `native`. Mistakes of the code or the setup are `DeveloperError`s with a key (`leyyo.legacy.not-found`, `leyyo.legacy.duplicate-name`, ...), listed below. Why a throttled answer is a 429 and not a 503: a busy system is there and will answer later, so it must not mark the connection down, and the caller can wait and retry, as with any rate limit.',
    examples: [
      {
        id: 'legacy-errors',
        title: 'A statement the bank has not uploaded yet',
        intro:
          'The bank uploads the monthly statement “some time in the first week”, and the first version of the import paged ops at three in the morning about an FTP 550. The job now catches the missing file by its class, the same `LegacyNotFoundError` an LDAP entry or an IMAP message would give, and tries again tomorrow. The memory double stands for the bank’s FTP server.',
        kind: 'run',
        logs: false,
        code: `import { LegacyNotFoundError, legacies } from '@leyyo/legacy';
import { LegacyHost } from '@leyyo/legacy'; // hide
import { LegacyFtp } from '@leyyo/legacy-ftp';
import { LegacyFtpMemory } from '@leyyo/legacy-ftp/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

LegacyFtpMemory.create('bank').configure({ host: 'memory' }).attach(); // hide
const app = await testKit.app({ classes: [LegacyHost] }); // hide

// src/billing/statement-import.job.ts
try {
  await legacies.get(LegacyFtp, 'bank').read('statements/2026-11.csv');
} catch (e) {
  if (!(e instanceof LegacyNotFoundError)) throw e;
  // not there yet: try again tomorrow, nobody is paged
  out('message', e.message);
  out('params', e.params);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'The errors of each library reach the caller as they are (`SFTPError`, `FTPError` with a reply code, `ResultCodeError`), each told apart by its own codes; a status for the HTTP answer is written by hand.',
  },
  {
    id: 'optional',
    principles: ['graceful-degradation', '12f-11'],
    level: 'scale',
    label: 'Optional connections, health, metrics and hooks',
    summary:
      'Every connection is required: one that cannot open stops the start when it is eager, and fails its operations when it opens on its first operation. `.optional()` says the application can run without it: an eager one that cannot open no longer stops the start, and one that cannot open, at bootstrap or on its first operation, is logged once as down and tried again in the background, its operations failing at once with `LegacyUnavailableError` until it is back. An operation that fails with `LegacyUnavailableError` marks it down the same way; the other classes fail that call only, and an error that did not come from the system (a stream or a callback of the caller) never changes the state. `LegacyHost` gives every connection a non-critical health check, `legacy-<name>` (`ping()`; a connection that never opened answers `UP` with `connection: idle` and asks nothing, and after the first operation it asks the system by the driver’s cheapest call: `true` on SSH, the attributes of the root on SFTP, a `HEAD` of the service’s address on SOAP), which shows `required: false` for an optional one and `usedBy`, the classes that inject it. `legacyMetrics` counts `legacy_operations_total{connection, op, result}` (`result`: `ok`, `not-found`, `conflict`, `error`) and `legacy_operation_duration_seconds{connection, op}`; `op` is a fixed word (`exec`, `list`, `search`, `call`, ...), never a path, a command or a filter. Both reach the endpoints once the application imports `@leyyo/app-infra`. A hook (`legacies.hook(...)`, or `.hook(...)` of one setup) is told when a connection opens and closes: the area (`legacy`), the driver (`tech`), its name, whether options or a config were given, the resolved options with every `@Secret()` field as an HMAC digest (left out without a `digestKey`), never the values of `.native(...)` (`hasNative` says only whether there were any). A hook runs after the work and never fails it.',
    examples: [
      {
        id: 'legacy-hooks',
        title: 'Log which legacy connections a pod opened',
        intro:
          'After an outage ops asked which pods had connected to the booking server, and with which settings; nobody could say. A hook on the area hears every open and close, and logs the settings without a password ever reaching the log: without a `digestKey` the secret fields are left out. A memory double stands in for the SSH server.',
        kind: 'run',
        logs: false,
        code: `import { logger } from '@leyyo/core';
import { legacies } from '@leyyo/legacy';
import { LegacyHost } from '@leyyo/legacy'; // hide
import { LegacySshMemory } from '@leyyo/legacy-ssh/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
const log = logger.named('velo.ops.LegacyConnections');
legacies.hook({
  opened: (e) => log.info('legacy opened', { tech: e.tech, name: e.name, given: e.given, fields: e.fields, omitted: e.omitted }),
  closed: (e) => log.info('legacy closed', { name: e.name }),
});
// LegacySsh.named('booking').configure({ host: 'booking.velo.local', user: 'velo', password: '...' }).attach();
LegacySshMemory.create('booking').configure({ host: 'memory', user: 'velo', password: 'not-for-hooks' }).attach(); // hide
const app = await testKit.app({ classes: [LegacyHost] }); // hide
await app.stop(); // hide
out('logged', app.logs.filter((l) => l.logger === 'velo.ops.LegacyConnections').map((l) => \`\${l.message} \${JSON.stringify(l.fields)}\`)); // hide`,
      },
      {
        id: 'legacy-optional',
        title: 'A mailbox the service can run without',
        intro:
          'The damage mailbox is useful, not vital: a deploy should not fail because the mail server is in maintenance. It is made optional where it is defined, in `main.ts`; the rest of the code is the same.',
        kind: 'code',
        code: `// src/main.ts
import { LEGACY_IMAP_CONFIG, LegacyImap } from '@leyyo/legacy-imap';

LegacyImap.named('damage').configure(LEGACY_IMAP_CONFIG).optional().attach();
// opens on its first operation; when the mail server is down then: logged once, probed in the
// background, its operations fail at once with LegacyUnavailableError until it is back; its
// health check legacy-damage says required: false`,
        result:
          'The service starts, and stays ready when the mailbox turns out to be down: `/infra/ready` lists `legacy-damage` as down and not required, with the classes that inject it.',
      },
    ],
    nest: 'Health indicators of `@nestjs/terminus` written for each system, metrics through a library of your choice, a system that is down at the start either stops it or fails every call, decided by hand.',
  },
  {
    id: 'secure',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'Credentials, TLS and what leaves the service',
    summary:
      'The secrets of every config (`LEGACY_*_PASSWORD`, `LEGACY_SSH_PRIVATE_KEY`, `LEGACY_SSH_PASSPHRASE`, `LEGACY_IMAP_ACCESS_TOKEN`) are `@Secret()` fields: masked in logs, HMAC digests in hooks. SSH and SFTP check the server’s host key against `hostFingerprint`; skipping the check (`isHostKeyUnchecked`) works only for a loopback server, the trusted network or with a stated exception (`insecure: { reason }`). FTP speaks plain FTP, explicit FTPS (`AUTH TLS`) or implicit FTPS (`security`), its CA and client certificate in `.native({ secureOptions })`; a certificate the client does not trust is `LegacySystemError`. LDAP takes `ldaps://` or `startTls` (never both: `leyyo.legacy.ldap.start-tls-on-ldaps`), its CA in `.native({ tlsOptions })`. SOAP sends its `headers` and the `Authorization` of `basic` only to the origin of the WSDL and of the service, never to a schema imported from another host, and never over plain `http` after an `https` WSDL (a warning is logged); an answer is cut at `maxResponseBytes` (10 MiB by default) with `LegacyQuotaError` as it is read. IMAP logs in with an OAuth2 token where the server takes one.',
    examples: [
      {
        id: 'legacy-secure',
        title: 'The corporate CA, for the bank, the directory and the mailbox',
        intro:
          'The bank’s FTPS server, the Active Directory and the mail server all show certificates of the company’s own CA, which Node does not trust. The keys carry what changes per environment; the TLS objects, which no environment variable can hold, only code gives.',
        kind: 'code',
        code: `// src/main.ts
import { readFileSync } from 'node:fs';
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
    level: 'scale',
    label: 'Tests without a server',
    summary:
      'Every driver ships a memory double under its `/testing` entry: `LegacySftpMemory`, `LegacyFtpMemory`, `LegacySshMemory`, `LegacyLdapMemory`, `LegacySoapMemory`, `LegacyImapMemory`. Each is a subclass of its driver, set up the same way (`.create(name).configure(...).attach()`), so `legacies.get(LegacySftp)` and `@InjectLegacy(LegacySftp, ...)` give it and its operations run through the base (the open check, the metrics, the state of the connection); it opens no socket. The doubles are eager by default, open from the start of the test as before; `eager: false` leaves one for its first operation. Each covers a documented subset and refuses the rest with a `DeveloperError` (`leyyo.legacy.sftp.memory-unsupported`, `leyyo.legacy.ssh.memory-unknown-command`, `leyyo.legacy.ldap.memory-unsupported`, `leyyo.legacy.imap.memory-unsupported`). `LegacyFilesMemory` of `@leyyo/legacy/testing` is the file server the SFTP and FTP doubles keep their files in (`files`), with the drivers’ path rules: a test of code that takes `LegacyFiles` uses it as it is. Its `stat` of a missing path is `undefined` and `exists` `false`, a folder’s `type` is `directory`, and a write into a missing folder is `LegacyNotFoundError` (404). `legacies.$testReset()` forgets every connection, setup and hook without closing them; `testResets.$testRun()` of `@leyyo/core` runs it with the others.',
    examples: [
      {
        id: 'legacy-testing',
        title: 'Test the archive job with no server at all',
        intro:
          'The archive job takes `LegacyFiles`, so its test needs no driver and no server in a container: `LegacyFilesMemory` keeps the files with the drivers’ path rules, atomic writes and error classes.',
        kind: 'run',
        logs: false,
        code: `import { Readable } from 'node:stream';
import { LegacyFilesMemory } from '@leyyo/legacy/testing';

// test/archive.job.test.ts
const files = new LegacyFilesMemory('partner'); // the file server the job would get, in memory
await files.mkdir('inbox/2026/11');
await files.write('inbox/2026/11/a.csv', 'r-1001;b-17');
await files.write('inbox/2026/11/b.csv', Readable.from(['r-1002;', 'b-21'])); // a stream
await files.write('inbox/2026/11/a.csv', 'r-1001;b-17;late'); // replaced: canOverwrite is true by default

const listed = await files.list('inbox/2026/11');
out('listed', listed.map((entry) => ({ path: entry.path, size: entry.size })));
out('b.csv', new TextDecoder().decode(await files.read('inbox/2026/11/b.csv')));`,
      },
    ],
    nest: "A mock of the library written in each test (`jest.mock('ssh2-sftp-client')`), or a server in a container.",
  },
  {
    id: 'native',
    level: 'extend',
    label: 'The library underneath',
    summary:
      "Each driver wraps one library and ships it, so an application never installs it itself and the process holds one copy. The library is re-exported from the driver’s `/sdk` entry only, since 2026-12-02: `ssh2` (`import { ssh2 } from '@leyyo/legacy-ssh/sdk'`), `basicFtp` from `@leyyo/legacy-ftp/sdk`, `ldapts` from `@leyyo/legacy-ldap/sdk`, `soap` from `@leyyo/legacy-soap/sdk` and `imapflow` from `@leyyo/legacy-imap/sdk`. The main entry of a driver no longer has them, so importing a driver loads no library: the driver loads it when the connection opens. `.native(...)` of a setup takes the library’s own options that no environment variable carries (ssh2’s `ConnectConfig` without what the options set, basic-ftp’s TLS and client options, ldapts’ `ClientOptions`, the client options of `soap` with `tls` or a whole `httpsAgent`, imapflow’s options with a `logger`); the driver’s options win over it, with a warning per setting. `native` of an open connection is the library’s client (ssh2’s `Client`, basic-ftp’s `Client`, the `Client` of `soap`, ...) for what the driver does not offer: port forwarding, a shell, another port of a WSDL. Reading it before the connection opens is a `DeveloperError` (`leyyo.legacy.not-open`): a connection opens on its first operation, so code that reaches for `native` first awaits `connection.connect()`, or the connection is `eager`. Its errors come as the library throws them; `mapError(e, op)` turns them into the classes of the package. On FTP, `native` bypasses the queue of the one control connection, so it is not used while operations run; on IMAP it is a new client after a reconnect.",
    examples: [
      {
        id: 'legacy-native',
        title: 'Port forwarding on the SSH connection',
        intro:
          'The booking system’s database listens only inside its network, and the reconciliation job needs to read it once a month. The driver has no tunnel, but its open ssh2 client does; the errors still come back as the package’s classes.',
        kind: 'code',
        code: `// src/booking/booking-tunnel.ts
import { InjectLegacy } from '@leyyo/legacy';
import { LegacySsh } from '@leyyo/legacy-ssh';

class BookingTunnel {
  @InjectLegacy(LegacySsh, 'booking')
  accessor ssh!: LegacySsh;

  async open(): Promise<NodeJS.ReadWriteStream> {
    await this.ssh.connect(); // native exists once the connection opened; a no-op when it is open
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
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A system the platform has no driver for (an AS/400 over a socket, a vendor protocol) gets one by extending `LegacyBase<N, O, C>`: `N` the library’s client, `O` the options (extending `LegacyOptions`: `connectTimeoutMs`, `timeoutMs`), `C` the config class when it differs. It implements `open()` (create the client and connect, reading `this.resolved()`), `shut(native)`, `check(native)` (the cheapest call that proves the system answers, for `ping`) and `errorClassOf(e)` (the class of a library error, `undefined` for `LegacySystemError`); `isNetworkCode(code)` tells Node’s codes of a system that cannot be reached, `warnOwned(native, keys)` warns for the settings of `.native(...)` it sets itself. Each public operation runs through `run(op, (native) => ...)`, which checks the connection is open, maps the errors and measures the operation; `op` is a fixed kebab-case word. A static `create(name)` returns a `LegacySetup` with the driver’s factory and its config class (`@Config(..., { prefix, onDemand: true })`); `configure` and `named` come from the base. The base gives it the rest: the pool, `@InjectLegacy`, the lifecycle, the health check, the metrics, the hooks and optional connections. A memory double extends the driver and overrides `open`, `shut`, `check` and the operations.',
    examples: [
      {
        id: 'legacy-own-driver',
        title: 'The shape of a driver',
        intro:
          'The finance team still has an AS/400-era system that speaks its own protocol over a socket, with a small client library. A driver of its own gets the pool, the health check, the metrics and the hooks from the base. `LegacySsh` of `@leyyo/legacy-ssh` is a complete one to read.',
        kind: 'code',
        code: `// src/legacy/acme.driver.ts
import { Config, Field, Sealed, type HookSet } from '@leyyo/core';
import { LegacyBase, LegacySetup, LegacyUnavailableError, type LegacyErrorClass, type LegacyHook, type LegacyOptions, type LegacySettings } from '@leyyo/legacy';

export const LEGACY_ACME_CONFIG = 'velo.legacy.LegacyAcmeConfig';

export interface LegacyAcmeOptions extends LegacyOptions {
  readonly host: string;
}

@Config(LEGACY_ACME_CONFIG, { prefix: 'LEGACY_ACME', onDemand: true })
export class LegacyAcmeConfig implements LegacyAcmeOptions {
  @Field('leyyo.core.PlainText')
  @Sealed()
  host!: string;

  @Field('leyyo.core.Integer | undefined')
  connectTimeoutMs: number | undefined;

  @Field('leyyo.core.Integer | undefined')
  timeoutMs: number | undefined;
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
          "`LegacyAcme.named('core').configure(LEGACY_ACME_CONFIG).attach()` opens on its first operation (at bootstrap with `eager: true`), has the health check `legacy-core`, the metrics and the hooks, and `@InjectLegacy(LegacyAcme, 'core')` gives it.",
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
    pkg: '@leyyo/legacy',
    keys: 'EAGER (unset: each connection’s own `eager` decides; true opens every legacy connection at bootstrap, false leaves every one for its first operation; wins over a connection’s key and its `.configure(...)`)',
    prefix: 'LEGACY',
  },
  {
    pkg: '@leyyo/legacy-ssh',
    keys: 'HOST (required), PORT (22), USER (required), PASSWORD*, PRIVATE_KEY*, PASSPHRASE*, HOST_FINGERPRINT, IS_HOST_KEY_UNCHECKED, CONNECT_TIMEOUT_MS, TIMEOUT_MS, KEEPALIVE_INTERVAL_MS, KEEPALIVE_COUNT_MAX, EAGER (false: opens on its first operation)',
    prefix: 'LEGACY_SSH',
  },
  {
    pkg: '@leyyo/legacy-sftp',
    keys: 'the keys of SSH (EAGER too), and ROOT, DOWNLOAD_IDLE_TIMEOUT_MS; no fallback to LEGACY_SSH_*',
    prefix: 'LEGACY_SFTP',
  },
  {
    pkg: '@leyyo/legacy-ftp',
    keys: 'HOST (required), PORT (21, 990 with implicit), USER (anonymous), PASSWORD*, SECURITY (none, explicit, implicit; none), ROOT, CONNECT_TIMEOUT_MS, TIMEOUT_MS, DOWNLOAD_IDLE_TIMEOUT_MS, EAGER (false)',
    prefix: 'LEGACY_FTP',
  },
  {
    pkg: '@leyyo/legacy-ldap',
    keys: 'URL (required, ldap:// or ldaps://), BIND_DN, PASSWORD*, BASE_DN, START_TLS, CONNECT_TIMEOUT_MS, TIMEOUT_MS, EAGER (false)',
    prefix: 'LEGACY_LDAP',
  },
  {
    pkg: '@leyyo/legacy-soap',
    keys: 'WSDL_URL (required), ENDPOINT, SECURITY (none, basic, ws-security; none), USER, PASSWORD*, PASSWORD_TYPE (text, digest; text), CONNECT_TIMEOUT_MS, TIMEOUT_MS, MAX_RESPONSE_BYTES, EAGER (false)',
    prefix: 'LEGACY_SOAP',
  },
  {
    pkg: '@leyyo/legacy-imap',
    keys: 'HOST (required), PORT (993 secure, 143), SECURE, USER (required), PASSWORD*, ACCESS_TOKEN*, CONNECT_TIMEOUT_MS, TIMEOUT_MS, LOCK_TIMEOUT_MS, DOWNLOAD_IDLE_TIMEOUT_MS, EAGER (false)',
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
  {
    key: 'leyyo.legacy.not-open',
    when: '`native` read before the connection opened (its first operation, `connect()`, or bootstrap when it is eager)',
  },
  {
    key: 'leyyo.legacy.ssh.missing-host-fingerprint',
    when: 'an SSH or SFTP connection without `hostFingerprint`',
  },
  {
    key: 'leyyo.legacy.sftp.invalid-root',
    when: 'a `root` that does not exist on the server or is no folder, found when the connection opens',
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
      '`LEGACY_SSH_CONFIG`, `LegacySshConfig`, `LegacySshCommonConfig` (the fields a driver over SSH extends under its own prefix), `LegacySshSetup`, `LegacySshOptions`, `LegacySshNative` (ssh2’s `ConnectConfig` without what the options set), `LegacySshExecOptions`, `LegacySshExecResult`, the types of ssh2 as `Ssh2`; `ssh2` itself from `@leyyo/legacy-ssh/sdk`',
  },
  {
    pkg: '@leyyo/legacy-sftp',
    names: '`LEGACY_SFTP_CONFIG`, `LegacySftpConfig`, `LegacySftpSetup`, `LegacySftpOptions`',
  },
  {
    pkg: '@leyyo/legacy-ftp',
    names:
      '`LEGACY_FTP_CONFIG`, `LegacyFtpConfig`, `LegacyFtpSetup`, `LegacyFtpOptions`, `LegacyFtpNative` (basic-ftp’s TLS and client options), `LegacyFtpSecurity` and `LegacyFtpSecurityItems` (`none`, `explicit`, `implicit`); `basicFtp` from `@leyyo/legacy-ftp/sdk`',
  },
  {
    pkg: '@leyyo/legacy-ldap',
    names:
      '`LEGACY_LDAP_CONFIG`, `LegacyLdapConfig`, `LegacyLdapSetup`, `LegacyLdapOptions`, `LegacyLdapNative` (ldapts’ `ClientOptions`), `LegacyLdapFilter` (a text or a filter object), `LegacyLdapSearchOptions`, `LegacyLdapEntry`, `LegacyLdapAttributes`, `LegacyLdapScope` and `LegacyLdapScopeItems` (`base`, `one`, `sub`); `ldapts` from `@leyyo/legacy-ldap/sdk`',
  },
  {
    pkg: '@leyyo/legacy-soap',
    names:
      '`LEGACY_SOAP_CONFIG`, `LegacySoapConfig`, `LegacySoapSetup`, `LegacySoapConf` (the fields of the config), `LegacySoapOptions` (with `headers` and `soapHeaders`), `LegacySoapHeader`, `LegacySoapNative` (the client options of `soap`, `tls`, `httpsAgent`), `LegacySoapTls`, `LegacySoapCallOptions`, `LegacySoapResult`, `LegacySoapOperation`, `LegacySoapSecurity` and `LegacySoapSecurityItems`, `LegacySoapPasswordType` and `LegacySoapPasswordTypeItems`; `soap` from `@leyyo/legacy-soap/sdk`',
  },
  {
    pkg: '@leyyo/legacy-imap',
    names:
      '`LEGACY_IMAP_CONFIG`, `LegacyImapConfig`, `LegacyImapSetup`, `LegacyImapOptions`, `LegacyImapNative` (imapflow’s options), `LegacyImapQuery`, `LegacyImapFetchQuery`, `LegacyImapMessage`, `LegacyImapMailbox`; `imapflow` from `@leyyo/legacy-imap/sdk`',
  },
] as const;
