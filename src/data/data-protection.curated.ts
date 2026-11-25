/**
 * The data protection page (`/data-protection/`): leyyo/protect-mono, `@leyyo/protect` and
 * `@leyyo/protect-entity`. Protectors by purpose (AES-256-GCM with a key per message from
 * HKDF-SHA256), signatures, the key ring kept in a store and wrapped by master keys, its rotation,
 * revocation and master key rotation, the entity key store, the packages that use it, and a store
 * of your own. The examples run in memory: `MemoryKeyStore` of `@leyyo/protect/testing` and
 * `MemoryEntityStore` of `@leyyo/entity/testing`, a master key made at each run. Each runs in a
 * process of its own (`node commands/examples.cjs data-protection`, `isolate`); their outputs go
 * into `data-protection.generated.json` without payloads, keys or times: lengths, ids and
 * round trips only.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The setup of every example: a master key, the memory store, the ring loaded. */
const SETUP = `// main.ts reads PROTECT_MASTER_KEYS from the secrets; here a key made for the run
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
dataProtection.configure({ store: new MemoryKeyStore() }); // main.ts: new EntityKeyStore()
await keyRing.refresh(); // what ProtectionHost does at bootstrap`;

/** The imports of the setup. */
const SETUP_IMPORTS = `import { randomBytes } from 'node:crypto';
import { config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { MemoryKeyStore } from '@leyyo/protect/testing';`;

export const DATA_PROTECTION_SECTIONS: readonly PiiSink[] = [
  {
    id: 'protect',
    level: 'beginner',
    principles: ['secure-by-default'],
    label: 'Protect and unprotect by purpose',
    summary:
      "`dataProtection.forPurpose(purpose)` gives a `Protector`; `protect(text)` encrypts and authenticates the text and answers a base64url payload (no padding), safe in a cookie, a URL or a header; `unprotect(payload)` gives the text back. The application never handles a key: the payload carries the id of the key of the ring that made it, and the key of the message is derived from that key, a random 128-bit key modifier and the purposes (HKDF-SHA256), then the text is sealed with AES-256-GCM. Only a protector of the same purposes reads a payload. A payload that was changed, cut, made by another application or for another purpose fails the same way, with `ProtectedPayloadInvalidError`: the GCM tag fails alike for all of them, and telling them apart would help an attacker. The errors have no HTTP status: a payload comes from a client (a cookie, a link) or from the service's own database, so the caller decides what a failure means (a cookie that fails is absent, a field that fails is a 500). A payload is 50 bytes longer than its text (a header of 33, a flags byte and a tag of 16), 58 with an end (8 more); in base64url a payload of an empty text is 67 characters, 78 with an end. Its length follows the length of the text, so protecting does not hide how long a value is.",
    examples: [
      {
        id: 'protect-roundtrip',
        title: 'A password reset link of Velo',
        intro:
          'The token goes into the link; a protector of another purpose, or a changed token, reads nothing.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection, keyRing, ProtectedPayloadInvalidError } from '@leyyo/protect';

${SETUP}

const links = dataProtection.forPurpose('velo.account.reset-link');
const token = links.protect('u-emma', { ttlMs: 900_000 });
out('the token', { length: token.length, isUrlSafe: /^[A-Za-z0-9_-]+$/.test(token), showsTheValue: token.includes('u-emma') });
out('read back', links.unprotect(token));

const changed = token.slice(0, 40) + (token[40] === 'A' ? 'B' : 'A') + token.slice(41);
const tries = { 'another purpose': () => dataProtection.forPurpose('velo.account.invite').unprotect(token), 'a changed token': () => links.unprotect(changed), 'not a token': () => links.unprotect('hello world') };
for (const [label, read] of Object.entries(tries)) {
  try {
    read();
  } catch (e) {
    out(label, { name: (e as Error).name, isInvalid: e instanceof ProtectedPayloadInvalidError, message: (e as Error).message });
  }
}`,
      },
    ],
    nest: 'No data protection API: `crypto.createCipheriv` with one key from an environment variable, its IV, tag and encoding written by hand per use, and no purpose, rotation or revocation; `cookie-parser` only signs, so the value stays readable.',
  },
  {
    id: 'purposes',
    level: 'beginner',
    principles: ['least-privilege'],
    label: 'Purposes, nested purposes and bytes',
    summary:
      "A purpose names what a payload is for, a non-empty text of at most 256 characters (`leyyo.protect.invalid-purpose` otherwise); name it after its use, with the application's namespace (`velo.account.reset-link`). `protector.forPurpose(narrower)` makes a chain: its payloads are read only by the same chain, never by the outer purpose or the inner one alone, which is how one tenant's values stay apart from another's (`forPurpose('velo.export').forPurpose('tenant=velo-istanbul')`). The purposes go into the key derivation with their lengths, so `'ab' > 'c'` and `'a' > 'bc'` are different purposes. A protector is cheap and keeps no state besides its purposes (`purposes`): make one per use or keep it in a field. `protectBytes` and `unprotectBytes` do the same for bytes and answer a `Buffer`, 50 bytes longer than the input (58 with an end).",
    examples: [
      {
        id: 'protect-purposes',
        title: 'An export file per branch',
        intro: 'The export of the Istanbul branch is read only through its own chain.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { DeveloperError } from '@leyyo/core';
import { dataProtection, keyRing } from '@leyyo/protect';

${SETUP}

const exports = dataProtection.forPurpose('velo.export');
const istanbul = exports.forPurpose('tenant=velo-istanbul');
const csv = Buffer.from('frameNo;batteryPercent\\nVX-1042;80\\n');
const file = istanbul.protectBytes(csv);
out('the export', { purposes: istanbul.purposes, bytes: file.length, overhead: file.length - csv.length, overheadWithEnd: istanbul.protectBytes(csv, { ttlMs: 86_400_000 }).length - csv.length });
out('read through the same chain', istanbul.unprotectBytes(file).toString());

const others = { 'velo.export alone': exports, 'another branch': exports.forPurpose('tenant=velo-kobenhavn'), 'the branch alone': dataProtection.forPurpose('tenant=velo-istanbul') };
for (const [label, protector] of Object.entries(others)) {
  try {
    protector.unprotectBytes(file);
  } catch (e) {
    out(label, (e as Error).name);
  }
}
const ab = dataProtection.forPurpose('ab').forPurpose('c').protect('x');
try {
  dataProtection.forPurpose('a').forPurpose('bc').unprotect(ab);
} catch (e) {
  out("'ab' > 'c' read as 'a' > 'bc'", (e as Error).name);
}
try {
  dataProtection.forPurpose(' ');
} catch (e) {
  out('an empty purpose', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'One key for everything; a value of one tenant decrypts as well in another tenant’s record, unless each team adds the tenant to the key or the data by hand.',
  },
  {
    id: 'expiry',
    level: 'beginner',
    label: 'Payloads with an end',
    summary:
      '`protect(value, { ttlMs })` or `protect(value, { expiresAt })` writes an end into the payload, inside the ciphertext: hidden and authenticated, so a client cannot move it. A payload read after its end fails with `ProtectedPayloadExpiredError` (`purpose`, `expiredAt`); its content was authentic, only its time is over, so a page can say that the link is too old instead of that it is wrong. Give one of the two: both, a `ttlMs` that is not a positive integer or an `expiresAt` that is not a date is the developer error `leyyo.protect.invalid-expiry`. An end does not make a payload single-use: a reset link stays valid until its end, so a one-time token needs a record of its own use.',
    examples: [
      {
        id: 'protect-expiry',
        title: 'An invitation that ended',
        intro: 'Its end is a fixed day in the past, so the output is the same at every run.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { DeveloperError } from '@leyyo/core';
import { dataProtection, keyRing, ProtectedPayloadExpiredError } from '@leyyo/protect';

${SETUP}

const invites = dataProtection.forPurpose('velo.staff.invite');
const old = invites.protect('defne-yildirim', { expiresAt: '2026-01-31T23:59:59Z' });
try {
  invites.unprotect(old);
} catch (e) {
  out('read after its end', { name: (e as Error).name, isExpired: e instanceof ProtectedPayloadExpiredError, params: (e as ProtectedPayloadExpiredError).params });
}
const fresh = invites.protect('defne-yildirim', { ttlMs: 7 * 86_400_000 });
out('a week to go', { value: invites.unprotect(fresh), extraLength: fresh.length - invites.protect('defne-yildirim').length });
try {
  invites.protect('defne-yildirim', { ttlMs: 60_000, expiresAt: '2026-12-01T00:00:00Z' });
} catch (e) {
  out('both ends', { code: (e as DeveloperError).code, field: (e as DeveloperError).params['field'] });
}`,
      },
    ],
    nest: 'A JWT or a database row with an expiry column for each kind of link, the check written per use.',
  },
  {
    id: 'sign',
    level: 'beginner',
    principles: ['secure-by-default'],
    label: 'Signatures for values that stay readable',
    summary:
      'Some values must stay readable, such as the path and query of a link: `protector.sign(data, { ttlMs | expiresAt })` answers a signature instead of a payload, an HMAC-SHA256 of the text under a key derived from the default key of the ring and the purposes, with the key id and the end inside it (51 characters, 62 with an end). The caller sends both, and `verify(data, signature)` returns nothing when it holds and throws the errors of `unprotect` otherwise, in the same order: invalid (another text, another purpose, changed, not a signature), unknown key, revoked key, expired. A signature is the same for the same key, text and end, and the MAC is compared in constant time. A signature is never read as a payload, nor the other way round. `@leyyo/server` signs the links of its routes with it (`signedRoutes`, the purpose `leyyo.http.signed-url`).',
    examples: [
      {
        id: 'protect-sign',
        title: 'An unsubscribe link of the newsletter',
        intro: 'The address stays in the link; the signature makes it unchangeable.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection, keyRing } from '@leyyo/protect';

${SETUP}

const unsubscribe = dataProtection.forPurpose('velo.newsletter.unsubscribe-link');
const path = '/newsletters/unsubscribe?email=emma%40velo.example';
const signature = unsubscribe.sign(path);
out('the signature', { length: signature.length, withAnEnd: unsubscribe.sign(path, { ttlMs: 86_400_000 }).length, isTheSameAgain: unsubscribe.sign(path) === signature });
unsubscribe.verify(path, signature);
out('verified', path);

const tries = {
  'another address': () => unsubscribe.verify(path.replace('emma', 'mert'), signature),
  'another purpose': () => dataProtection.forPurpose('velo.account.reset-link').verify(path, signature),
  'read as a payload': () => unsubscribe.unprotect(signature),
};
for (const [label, run] of Object.entries(tries)) {
  try {
    run();
  } catch (e) {
    out(label, (e as Error).name);
  }
}`,
      },
    ],
    nest: '`crypto.createHmac` with a secret from the environment, the expiry added to the query by hand and checked per route; rotating the secret breaks every link out there.',
  },
  {
    id: 'setup',
    level: 'beginner',
    principles: ['12f-3', 'fail-fast'],
    label: 'Setting it up',
    summary:
      'Three things: the package, a key store and the master keys. `PROTECT_MASTER_KEYS` (`ProtectConfig`, a secret, read on first use) lists master keys, 32 random bytes each in base64 (`openssl rand -base64 32`), newest first, separated by `;`. `dataProtection.configure({ store })` sets where the keys of the ring are kept, shared by every pod: `new EntityKeyStore()` of `@leyyo/protect-entity` in an application, `MemoryKeyStore` of `@leyyo/protect/testing` in tests. `ProtectionHost` joins the lifecycle when the package is imported: it loads the ring at bootstrap (the first key is made at once, active at once), refreshes it every `refreshMs` from the ready stage and stops at the drain. Before the load nothing can be protected (`leyyo.protect.not-ready`); protect in handlers and later stages, or `await keyRing.refresh()` in a script. `dataProtection.isConfigured` tells whether a store is set (the packages that use protection check it at start), `isReady` whether the ring is loaded. A setup mistake fails the bootstrap with a developer error that names the key and the fix, never with the value of a master key.',
    examples: [
      {
        id: 'protect-setup',
        title: 'The bootstrap of a service, and what fails before it',
        intro:
          'The lifecycle of the core’s test tool runs `ProtectionHost` as an application starts it.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto';
import { config, DeveloperError } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { dataProtection, keyRing, ProtectionHost } from '@leyyo/protect';
import { MemoryKeyStore } from '@leyyo/protect/testing';

const codeOf = async (run: () => unknown): Promise<string> => {
  try {
    await run();
    return 'no error';
  } catch (e) {
    return (e as DeveloperError).code ?? (e as Error).name;
  }
};
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
out('no store', await codeOf(() => keyRing.refresh()));

dataProtection.configure({ store: new MemoryKeyStore() });
out('before the bootstrap', { isConfigured: dataProtection.isConfigured, isReady: dataProtection.isReady, protect: await codeOf(() => dataProtection.forPurpose('caller.cookie').protect('x')) });

const lifecycle = testTool.lifecycle([ProtectionHost]);
await lifecycle.start();
out('after the bootstrap', { isReady: dataProtection.isReady, keys: keyRing.keys.length, defaultKey: keyRing.defaultKey?.id });
await lifecycle.stop();

config.$testReset();
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(16).toString('base64') })] });
out('a master key of 16 bytes', await codeOf(() => keyRing.load()));`,
      },
      {
        id: 'protect-main',
        title: 'main.ts and the secret',
        intro: 'The key store goes where the application sets up its stores.',
        kind: 'code',
        code: `// .env (from the secret store of the deployment, never committed)
// PROTECT_MASTER_KEYS=<openssl rand -base64 32>

import { dataProtection } from '@leyyo/protect';
import { EntityKeyStore } from '@leyyo/protect-entity';

dataProtection.configure({ store: new EntityKeyStore() }); // store 'main', collection protection_keys`,
        result:
          'At bootstrap the entity stores open, then the ring is loaded from them (its first key made when the collection is empty); cookies, CSRF tokens, `@Encrypted` fields and signed links of the service are protected from then on.',
      },
    ],
    nest: 'A key in an environment variable read by each module that encrypts, no check that it is there or long enough until the first request fails.',
  },
  {
    id: 'rotation',
    level: 'expert',
    principles: ['secure-by-default'],
    label: 'The key ring and its rotation',
    summary:
      'The ring holds the data keys of the application, 256 random bits each, with an id (1, 2, ...), `createdAt`, `activatesAt`, `expiresAt`, `masterId` and, once revoked, `revokedAt` and `revokeReason` (`keyRing.keys`, oldest first, never the key itself). The default key protects new payloads: of the keys that are not revoked and are active (activated, not expired), the one activated last, then the highest id, so every pod with the same keys picks the same one. Every other key still unprotects its payloads, after any number of rotations, since the payload carries its key id. The rotation is that of ASP.NET Core: a key protects for 90 days (`keyLifetimeMs`); 2 days before the default key expires (`renewBeforeMs`) a refresh makes the next key, which waits 2 days (`activationDelayMs`) before it becomes the default, so every pod has loaded it (`refreshMs`, one hour) before a payload made with it reaches them. Two pods that make a key at once try the same next id; the store lets one in and the other loads it. Without an active key (a refresh came late) the key activated last protects after its expiry, with a warning once; a ring with no usable key gets a key active at once. `keyRing.create({ activatesAt })` makes a key now, whatever the rotation says: `new Date()` makes it the default at once, and a pod that has not loaded it yet fails its payloads with `ProtectionKeyNotFoundError` until its next reload, which that error starts in the background (at most once per `unknownKeyRefreshMs`). Keys are never deleted by the package.',
    examples: [
      {
        id: 'protect-rotation',
        title: 'A session cookie across three keys',
        intro: 'The cookie made with key 1 still reads when key 3 protects.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection, keyRing } from '@leyyo/protect';

${SETUP}

const DAY = 86_400_000;
const cookie = dataProtection.forPurpose('caller.cookie').forPurpose('sid');
const old = cookie.protect('session-7');
out('the first key', { keys: keyRing.keys.length, defaultKey: keyRing.defaultKey?.id });

const next = await keyRing.create(); // what the rotation makes 2 days before the default expires
out('the next key', {
  id: next.id,
  activatesAfterDays: Math.round((Date.parse(next.activatesAt) - Date.parse(next.createdAt)) / DAY),
  protectsForDays: Math.round((Date.parse(next.expiresAt) - Date.parse(next.activatesAt)) / DAY),
  defaultKey: keyRing.defaultKey?.id,
});
const now = await keyRing.create({ activatesAt: new Date() });
out('a key active at once', { id: now.id, defaultKey: keyRing.defaultKey?.id });
out('the old cookie', cookie.unprotect(old));
out('the ring', keyRing.keys.map((k) => ({ id: k.id, isDefault: k.id === keyRing.defaultKey?.id, isRevoked: k.revokedAt !== undefined })));`,
      },
    ],
    nest: 'A key that never changes, or a new key that logs every user out and makes old records unreadable; ASP.NET Core’s Data Protection API has this ring, Node.js and NestJS have none.',
  },
  {
    id: 'revoke',
    level: 'expert',
    principles: ['defense-in-depth'],
    label: 'Revoking a leaked key',
    summary:
      'A key that leaked (in a log, a dump, a screen share) is revoked: `keyRing.revoke(id, reason)` writes `revokedAt` and the reason to the store, and its payloads fail with `ProtectionKeyRevokedError` (`keyId`, `purpose`) at once on this pod and on every other pod after its next reload. When it was the default, a key active at once is made, so protecting goes on. An id the ring does not have is `leyyo.protect.unknown-key`. `keyRing.onChange(listener)` is called after a load that changed the keys (a new key, a revocation, another default) with every key; it returns a function that stops it. Use it to tell the other pods through a broker, so they `keyRing.refresh()` before their hour is up, or to count keys and alert on a revocation; a listener that throws is logged and the others still hear. Revoking cannot be undone through the package; a revoked key whose payloads are known to be gone (cookies expired, fields rewritten) may be deleted from the store by hand, and its payloads then fail as an unknown key.',
    examples: [
      {
        id: 'protect-revoke',
        title: 'Key 1 was printed in a log',
        intro: 'The cookies of key 1 stop reading; new ones are made with key 2.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { DeveloperError } from '@leyyo/core';
import { dataProtection, keyRing, ProtectionKeyRevokedError } from '@leyyo/protect';

${SETUP}

const heard: string[][] = [];
const stop = keyRing.onChange((keys) => heard.push(keys.map((k) => \`\${k.id}\${k.revokedAt === undefined ? '' : ' revoked'}\`)));
const cookie = dataProtection.forPurpose('caller.cookie').forPurpose('sid');
const old = cookie.protect('session-7');

await keyRing.revoke(1, 'printed in a log');
try {
  cookie.unprotect(old);
} catch (e) {
  out('the old cookie', { name: (e as Error).name, isRevoked: e instanceof ProtectionKeyRevokedError, params: (e as ProtectionKeyRevokedError).params });
}
out('the ring', { defaultKey: keyRing.defaultKey?.id, keys: keyRing.keys.map((k) => ({ id: k.id, revokeReason: k.revokeReason })) });
out('a new cookie', cookie.unprotect(cookie.protect('session-8')));
out('the listener heard', heard);
stop();
try {
  await keyRing.revoke(9);
} catch (e) {
  out('an unknown key', (e as DeveloperError).code);
}`,
      },
      {
        id: 'protect-tell-pods',
        title: 'Telling the other pods at once',
        intro: 'The package needs no broker; the application tells its pods with its own.',
        kind: 'code',
        code: `import { brokers } from '@leyyo/broker';
import { keyRing } from '@leyyo/protect';

// every pod: a change on one pod makes the others reload before their hour is up
keyRing.onChange(() => void brokers.get().publish('velo.rentals.protection-keys-changed', { data: {} }));
await brokers.get().subscribe({
  topics: ['velo.rentals.protection-keys-changed'],
  purpose: 'protection-keys',
  handler: () => keyRing.refresh(),
});`,
        result:
          'A revocation reaches every pod within seconds instead of within `refreshMs`; the pod that revoked reloads at once, the others when the message comes. Use a group per pod (a broadcast), so every pod gets it.',
      },
    ],
    nest: 'A leaked secret is replaced by hand in every environment, and every value it protected is lost or stays readable with the old one.',
  },
  {
    id: 'master-keys',
    level: 'expert',
    principles: ['12f-3', 'defense-in-depth'],
    label: 'Master keys: wrapping, rotation, losing one',
    summary:
      "The store never holds a key in clear: every data key is wrapped (AES-256-GCM) by a master key of `PROTECT_MASTER_KEYS` and bound to its id and its times as additional data, so a wrapped key cannot be moved to another record of the store or given other dates. A copy of the store, a backup or a cache reads nothing without the master key, which lives only in the secrets of the deployment. The first master key wraps the keys made from now on, every listed one unwraps; each key keeps the id of its master key (`masterId`, 8 bytes of HKDF-SHA256 of the master key, never the key). To rotate a master key: put the new one in front (`<new>;<old>`), deploy, call `keyRing.rewrap()` once (it wraps every key again with the first master key and answers how many it changed), then remove the old one and deploy again. A key wrapped by a master key that is not listed any more is left out of the ring with an error log (with the fix: put the old master key back at the end and rewrap), and its payloads fail with `ProtectionKeyNotFoundError`. A lost master key is lost data: every cookie, token and `@Encrypted` field made with the keys it wrapped is unreadable, so keep the master keys in the secret store with its backups, never only in a pod's environment.",
    examples: [
      {
        id: 'protect-master-keys',
        title: 'A new master key, and an old one removed too early',
        intro:
          'The IBAN field is made under master key A; after the rewrap master key B alone reads it.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto';
import { config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { dataProtection, keyRing } from '@leyyo/protect';
import { MemoryKeyStore } from '@leyyo/protect/testing';

const useMasters = (...keys: string[]): void => {
  config.$testReset();
  config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: keys.join(';') })] });
};
const [a, b, c] = [1, 2, 3].map(() => randomBytes(32).toString('base64')) as [string, string, string];
const store = new MemoryKeyStore();
useMasters(a);
dataProtection.configure({ store });
await keyRing.refresh();
const field = dataProtection.forPurpose('entity.velo.billing.Customer.iban').forPurpose('tenant=velo-istanbul');
const iban = field.protect('TR33 0006 1005 1978 6457 8413 26');
const wrappedByA = store.records[0]?.masterId;
out('the stored key', { fields: Object.keys(store.records[0] ?? {}).sort(), showsTheKey: JSON.stringify(store.records).includes(a) });

useMasters(b, a); // the new one in front, deployed
out('keys wrapped again', await keyRing.rewrap());
useMasters(b); // the old one removed
await keyRing.load();
out('after the rotation', { isWrappedByA: store.records[0]?.masterId === wrappedByA, iban: field.unprotect(iban) });

useMasters(c); // b removed before a rewrap: its keys cannot be unwrapped
await keyRing.load();
try {
  field.unprotect(iban);
} catch (e) {
  out('without its master key', { keys: keyRing.keys.length, name: (e as Error).name });
}`,
      },
    ],
    nest: 'One secret encrypts the data; replacing it means decrypting and encrypting every value again in a migration of your own.',
  },
  {
    id: 'entity-store',
    level: 'expert',
    label: 'The keys in the entity store',
    summary:
      "`@leyyo/protect-entity` keeps the ring in the application's own database, next to its data: every key is a record of the entity `leyyo.protect.ProtectionKey` (`ProtectionKey`, its shape `ProtectionKeyRecord`: `id`, `madeAt`, `activatesAt`, `expiresAt`, `revokedAt`, `revokeReason`, `masterId`, `wrapped`), in any entity store of `@leyyo/entity` (MongoDB, Couchbase, PostgreSQL, ...). `new EntityKeyStore({ store, collection })` takes the entity store by name (`main`) and the collection (`protection_keys`); `leyyo run entity.schema` plans the collection like any entity's. The record id is the key id, given by the ring (`ids: 'given'`), so two pods that make the same key insert the same id and the unique id lets one in: `insert` answers `false` instead of throwing, and that pod loads the other key. The key's own creation time is `madeAt`, since `createdAt` is the repository's. The ring is read page by page with consistent reads, so a key written a moment ago by another pod is seen. `EntityKeyStoreHost` joins the lifecycle when the package is imported and orders the bootstrap: the entity stores open (`EntityStoreHost`) before the ring is loaded (`ProtectionHost`). The records have no soft delete: a key is never trashed.",
    examples: [
      {
        id: 'protect-entity-store',
        title: 'The ring as records, and two pods making key 2',
        intro: 'The memory entity store stands for the database of the service.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto';
import { config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { dataProtection, keyRing } from '@leyyo/protect';
import { EntityKeyStore } from '@leyyo/protect-entity';

const memory = MemoryEntityStore.create().attach();
await memory.connect();
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
const store = new EntityKeyStore(); // { store: 'main', collection: 'protection_keys' }
dataProtection.configure({ store });
await keyRing.refresh();

const records = [...memory.docs('protection_keys').values()].map((d) => d.value).filter((r) => typeof r['wrapped'] === 'string');
out('a key as a record', Object.keys(records[0] ?? {}).filter((k) => !k.startsWith('_')).sort());

const [first] = await store.list();
const second = { ...(first ?? { id: 0, createdAt: '', activatesAt: '', expiresAt: '', masterId: '', wrapped: '' }), id: 2 };
out('pod A inserts key 2', await store.insert(second));
out('pod B inserts key 2', await store.insert({ ...second, wrapped: 'another key' }));
out('the stored ids', (await store.list()).map((k) => k.id));`,
      },
    ],
    nest: 'ASP.NET Core persists its ring to files, Redis or Entity Framework; a Node.js service has to write such a table and its race handling itself.',
  },
  {
    id: 'users',
    level: 'expert',
    principles: ['privacy-by-design'],
    label: 'Who uses it: cookies, CSRF, fields, links, history',
    summary:
      "Other packages use data protection as an optional peer: they never import `@leyyo/protect` and find `dataProtection` on `globalThis` under `Symbol.for(DATA_PROTECTION_KEY)` (`'@leyyo/protect/protection'`), so an application without it loads nothing. `@leyyo/caller-cookie` encrypts its signed cookies (`cookieJar.setSigned`, the purpose `caller.cookie` > the cookie name) and treats a cookie that fails as absent; `@leyyo/caller-csrf` binds its tokens to the session (`caller.csrf`); `@leyyo/server` signs the links of its routes (`leyyo.http.signed-url`). `@leyyo/entity` stores an `@Encrypted()` field as the payload of its JSON text, with the purpose `entity.<FQN>.<field>` and one nested purpose per isolation value (`tenant=velo-istanbul`), so a value of one tenant never reads in another's record; the store, the cache and the outbox only see the payload. An `@InHistory` field that is `@Pii` or `@Encrypted` goes into the lifecycle events protected (`entity.history.<FQN>.<field>`) and the history service keeps it as it came (`isProtected`). An entity with such fields fails at start when data protection is not set up. Moving a protected field between two records of the same entity and tenant is not detected: the record id is not part of the purpose.",
    examples: [
      {
        id: 'protect-encrypted-field',
        title: 'A customer whose IBAN is encrypted',
        intro: 'The repository reads it in clear; the stored record holds only the payload.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto';
import { config, defineNamespace, Field } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { Encrypted, Entity, entityContext, Repo } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { dataProtection, keyRing } from '@leyyo/protect';
import { EntityKeyStore } from '@leyyo/protect-entity';

const FQN = defineNamespace('velo.billing');

@Entity(FQN, { isolation: ['tenant'] })
class Customer {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') name!: string;
  @Field('leyyo.core.PlainText') @Encrypted() iban!: string;
}

const memory = MemoryEntityStore.create().attach();
await memory.connect();
entityContext.use({ user: () => 'u-emma', language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
dataProtection.configure({ store: new EntityKeyStore() });
await keyRing.refresh();

const customers = new (class extends Repo<Customer> { constructor() { super(Customer, { collection: 'customers' }); } })();
const emma = await customers.insert({ name: 'Emma Lind', iban: 'TR33 0006 1005 1978 6457 8413 26' });
const stored = [...memory.docs('customers').values()].map((d) => d.value).find((r) => r['name'] === 'Emma Lind') ?? {};
out('stored', { name: stored['name'], iban: { type: typeof stored['iban'], showsTheIban: String(stored['iban']).includes('TR33') } });
out('read', (await customers.get(emma.id)).iban);`,
      },
      {
        id: 'protect-cookies',
        title: 'Cookies and CSRF tokens',
        intro:
          'Nothing to change in the handlers; the jar finds data protection when it is set up.',
        kind: 'code',
        code: `dataProtection.configure({ store: new EntityKeyStore() });

cookieJar.setSigned(ctx, 'sid', sessionId); // encrypted: caller.cookie > sid
cookieJar.getSigned(ctx, 'sid');            // undefined when changed, foreign, expired or revoked`,
        result:
          'The browser holds a base64url payload; a cookie of another application, of a revoked key or changed by hand is treated as absent. See Cookies, sessions and limits.',
      },
    ],
    nest: 'A TypeORM transformer with one key per column type, `cookie-parser` signatures that leave the value readable, and a CSRF secret of its own.',
  },
  {
    id: 'production',
    level: 'expert',
    principles: ['12f-3', 'secure-by-default'],
    label: 'Settings and operations',
    summary:
      '`ProtectSettings` (`leyyo.protect.ProtectSettings` in the settings files) holds the times of the rotation: `keyLifetimeMs` (90 days), `renewBeforeMs` (2 days), `activationDelayMs` (2 days), `refreshMs` (1 hour), `unknownKeyRefreshMs` (10 s) and `maxKeys` (1000, the newest keys the ring holds; older ones are left out with a warning). They must hold `refreshMs < activationDelayMs <= renewBeforeMs < keyLifetimeMs`, checked together when the ring loads (`leyyo.protect.invalid-settings`, naming each problem), so every pod knows a key before it becomes the default. A refresh that fails (the store is down) is logged and the ring keeps its keys; the next round tries again, so a short outage of the store never stops protecting. Back up the key store with the database: a store restored without a key loses the payloads of that key. Covered: a copy of the store, a backup or a log of payloads; a client reading or changing a cookie or a token; a payload used for another purpose or tenant; a leaked data key (revoke it); a master key to replace (rewrap). Not covered: a process that is broken into (it holds the keys in memory), someone who may write the store (a revocation is not authenticated, the wrapped keys and their dates are), replay before the end of a payload, and traffic analysis (the length of a payload follows its value). A KMS for the master keys is planned; the master key id is its seam, so payloads and stores will not change.',
    examples: [
      {
        id: 'protect-settings',
        title: 'Shorter keys for a regulated tenant',
        intro: 'A settings file of the service; the defaults are those of ASP.NET Core.',
        kind: 'code',
        code: `// assets/settings/default.json
{
  "leyyo.protect.ProtectSettings": {
    "keyLifetimeMs": 2592000000,
    "renewBeforeMs": 172800000,
    "activationDelayMs": 86400000,
    "refreshMs": 900000
  }
}`,
        result:
          'Keys protect for 30 days, the next one is made 2 days before and used a day after, and every pod reloads every 15 minutes; a refreshMs of 2 days would fail the load with `leyyo.protect.invalid-settings`.',
      },
    ],
    nest: 'No settings to keep apart: the key, its age and its reload are each team’s own code.',
  },
  {
    id: 'own-store',
    level: 'guru',
    principles: ['solid-d'],
    label: 'A key store of your own',
    summary:
      'Any place that several pods share can keep the ring: a class implementing `ProtectionKeyStore` with `list()` (every `StoredProtectionKey`: a `ProtectionKeyInfo` and its `wrapped` key), `insert(key)` (adds it when no key has its id yet: `true`, else `false`, atomically, since two pods may insert the same id at once) and `update(id, changes)` (a `ProtectionKeyChanges`: `revokedAt`, `revokeReason`, or `wrapped` and `masterId` after a rewrap). The store is never asked to delete a key and never sees a key in clear. A store on another pool that must open first orders itself before `ProtectionHost` with a host of its own, as `EntityKeyStoreHost` does. `MemoryKeyStore` of `@leyyo/protect/testing` keeps them in memory, shared by every ring of the process, with `records` showing what a real store would hold.',
    examples: [
      {
        id: 'protect-own-store',
        title: 'A store that tells what the ring asks of it',
        intro: 'It wraps a map; a real one is a table with a unique id.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto';
import { config } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { dataProtection, keyRing, type ProtectionKeyChanges, type ProtectionKeyStore, type StoredProtectionKey } from '@leyyo/protect';

class VaultKeyStore implements ProtectionKeyStore {
  readonly calls: string[] = [];
  private readonly _keys = new Map<number, StoredProtectionKey>();

  list(): Promise<readonly StoredProtectionKey[]> {
    this.calls.push('list');
    return Promise.resolve([...this._keys.values()]);
  }
  insert(key: StoredProtectionKey): Promise<boolean> {
    const isNew = !this._keys.has(key.id);
    if (isNew) this._keys.set(key.id, key);
    this.calls.push(\`insert \${key.id}: \${isNew}\`);
    return Promise.resolve(isNew);
  }
  update(id: number, changes: ProtectionKeyChanges): Promise<void> {
    const found = this._keys.get(id);
    if (found !== undefined) this._keys.set(id, { ...found, ...changes });
    this.calls.push(\`update \${id}: \${Object.keys(changes).join(', ')}\`);
    return Promise.resolve();
  }
}

config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
const vault = new VaultKeyStore();
dataProtection.configure({ store: vault });
await keyRing.refresh();
out('the first load', vault.calls.splice(0));
await keyRing.revoke(1, 'rotated by the security team');
out('a revocation', vault.calls.splice(0));
out('the ring', keyRing.keys.map((k) => ({ id: k.id, isRevoked: k.revokedAt !== undefined })));`,
      },
    ],
    nest: 'ASP.NET Core takes an `IXmlRepository`; in NestJS there is nothing to implement.',
  },
  {
    id: 'format',
    level: 'guru',
    principles: ['secure-by-default'],
    label: 'What a payload holds',
    summary:
      'A payload (version 1) is `version (1) | key id (4, big-endian) | key modifier (16) | nonce (12) | ciphertext | tag (16)`, and its plaintext `flags (1) | [end, 8 bytes, ms since the epoch] | data`. The 33 bytes of the header are the additional data of AES-256-GCM, so the version and the key id cannot change without failing the tag; the end is inside the ciphertext. The message key is HKDF-SHA256 with the data key as input, the key modifier as salt and the purposes as info (`leyyo.protect.v1`, then every purpose as a 4-byte length and its UTF-8 bytes), so every message has a key of its own: NIST allows at most 2^32 messages with random 96-bit nonces under one key, which a busy service would pass inside the 90 days of a key. A signature is `version (1, 0x81) | key id (4) | flags (1) | [end (8)] | mac (32)`, an HMAC-SHA256 under an HKDF key of the data key and the purposes with another info (`leyyo.protect.v1.mac`) and no salt; its version byte has the high bit set, so a signature is never a payload. A wrapped key is AES-256-GCM under the master key with `leyyo.protect.key.v1|<id>|<createdAt>|<activatesAt>|<expiresAt>` as additional data.',
    examples: [
      {
        id: 'protect-format',
        title: 'The layouts',
        intro: 'The design of the repository keeps them; the version byte leaves room for another.',
        kind: 'code',
        code: `payload   = 0x01 | key id (4) | key modifier (16) | nonce (12) | AES-256-GCM(message key, plaintext) | tag (16)
plaintext = flags (1) | [end (8), when flags = 1] | data
message key = HKDF-SHA256(ikm = data key, salt = key modifier, info = "leyyo.protect.v1" + (len + purpose)*)

signature = 0x81 | key id (4) | flags (1) | [end (8)] | HMAC-SHA256(mac key, header | data)
mac key   = HKDF-SHA256(ikm = data key, no salt, info = "leyyo.protect.v1.mac" + (len + purpose)*)

wrapped   = nonce (12) | AES-256-GCM(master key, data key, aad = "leyyo.protect.key.v1|id|createdAt|activatesAt|expiresAt") | tag (16)
master id = base64url(HKDF-SHA256(master key, info = "leyyo.protect.v1.master-id")[0..8])`,
        source: 'protect-mono/docs/design.md',
        result:
          'base64url without padding (RFC 4648 section 5); 50 bytes of overhead, 58 with an end (67 and 78 characters for an empty text); a signature is 51 characters, 62 with an end.',
      },
    ],
    nest: 'Each team picks its cipher, mode, IV size and encoding, and writes them down, or does not.',
  },
];

/** What `dataProtection`, a `Protector` and `keyRing` do. */
export const DATA_PROTECTION_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'dataProtection.configure({ store })',
    does: 'sets the `ProtectionKeyStore` of the ring (`DataProtectionOptions`), before the application starts',
  },
  {
    member: 'dataProtection.forPurpose(purpose)',
    does: 'a `Protector` of a purpose; `leyyo.protect.invalid-purpose` for an empty one or one over 256 characters',
  },
  {
    member: 'dataProtection.isConfigured, isReady, keyRing',
    does: 'whether a store is set, whether the ring is loaded; the ring itself',
  },
  {
    member: 'protector.protect(text, { ttlMs | expiresAt }), unprotect(payload)',
    does: 'a base64url payload of a text, and the text back',
  },
  {
    member: 'protector.protectBytes(bytes, options), unprotectBytes(payload)',
    does: 'the same for bytes, answered as a `Buffer`',
  },
  {
    member: 'protector.sign(text, options), verify(text, signature)',
    does: 'a signature of a text that stays readable, and its check (throws when it fails)',
  },
  {
    member: 'protector.forPurpose(narrower), purposes',
    does: 'a protector of a narrower purpose; the chain of purposes, outermost first',
  },
  {
    member: 'keyRing.keys, defaultKey, isLoaded',
    does: 'every key as a `ProtectionKeyInfo`, oldest first; the key that protects now; whether it was loaded',
  },
  {
    member: 'keyRing.load(), refresh()',
    does: 'reads the keys from the store; `refresh` also makes a key when the rotation needs one',
  },
  {
    member: 'keyRing.create({ activatesAt })',
    does: 'makes a key now (`CreateKeyOptions`); active after `activationDelayMs` unless `activatesAt` says otherwise',
  },
  {
    member: 'keyRing.revoke(id, reason?), rewrap()',
    does: 'revokes a key (a new default at once when it was the default); wraps every key with the first master key',
  },
  {
    member: 'keyRing.onChange(listener)',
    does: 'a `KeyRingListener` called with every key after a load that changed them; returns its stop',
  },
];

/** The developer errors of `@leyyo/protect`, by key. */
export const DATA_PROTECTION_DEV_ERRORS: readonly { key: string; when: string }[] = [
  { key: 'not-ready', when: 'protecting, unprotecting or signing before the ring was loaded' },
  { key: 'no-store', when: 'loading the ring without `dataProtection.configure({ store })`' },
  { key: 'no-master-key', when: '`PROTECT_MASTER_KEYS` is empty' },
  {
    key: 'invalid-master-key',
    when: 'a master key that is not 32 bytes in base64 (its index, never its value)',
  },
  {
    key: 'invalid-settings',
    when: '`ProtectSettings` that are not positive integers or do not fit together',
  },
  { key: 'invalid-purpose', when: 'an empty purpose or one longer than 256 characters' },
  {
    key: 'invalid-expiry',
    when: 'both `ttlMs` and `expiresAt`, a `ttlMs` that is not a positive integer, an `expiresAt` that is not a date',
  },
  { key: 'unknown-key', when: '`keyRing.revoke` with an id the ring does not have' },
  {
    key: 'key-taken',
    when: '`keyRing.create` refused three times because other pods took the ids',
  },
];
