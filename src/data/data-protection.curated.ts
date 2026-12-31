/**
 * The data protection page (`/data-protection/`): leyyo/protect-mono, `@leyyo/protect` and
 * `@leyyo/protect-entity`. Protectors by purpose (AES-256-GCM with a key per message from
 * HKDF-SHA256), signatures, the key ring kept in a store and wrapped by master keys, its rotation,
 * revocation and master key rotation, the entity key store, the packages that use it, and a store
 * of your own. The examples run in memory: `dataProtection.attachMemory()` and
 * `MemoryRecordStore` of `@leyyo/record/testing`, a master key made at each run. Each runs in a
 * process of its own (`node commands/examples.cjs data-protection`, `isolate`); their outputs go
 * into `data-protection.generated.json` without payloads, keys or times: lengths, ids and
 * round trips only.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/**
 * The setup of every example: a master key made for the run, the memory store, the ring loaded.
 * Hidden in the natural display; the comment line says what an application does instead.
 */
const SETUP = `// src/main.ts: ProtectEntity.create().configure({ store: 'main' }).attach(), PROTECT_MASTER_KEYS from the secrets
// hide-start
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
dataProtection.attachMemory('main', { memory: { reason: 'an example' } });
await keyRing.refresh(); // what ProtectionHost does at bootstrap
// hide-end`;

/** The imports of the setup, hidden too. */
const SETUP_IMPORTS = `import { randomBytes } from 'node:crypto'; // hide
import { config } from '@leyyo/core'; // hide
import { testTool } from '@leyyo/core/testing'; // hide
import { keyRing } from '@leyyo/protect'; // hide`;

export const DATA_PROTECTION_SECTIONS: readonly PiiSink[] = [
  {
    id: 'protect',
    level: 'build',
    principles: ['secure-by-default'],
    label: 'Protect and unprotect by purpose',
    summary:
      "`dataProtection.forPurpose(purpose)` gives a `Protector`; `protect(text)` encrypts and authenticates the text and answers a base64url payload (no padding), safe in a cookie, a URL or a header; `unprotect(payload)` gives the text back. The application never handles a key: the payload carries the id of the key of the ring that made it, and the key of the message is derived from that key, a random 128-bit key modifier and the purposes (HKDF-SHA256), then the text is sealed with AES-256-GCM. Only a protector of the same purposes reads a payload. A payload that was changed, cut, made by another application or for another purpose fails the same way, with `ProtectedPayloadInvalidError` (`A protected payload of the purpose velo.account.reset-link cannot be read`): the GCM tag fails alike for all of them, and telling them apart would help an attacker. The errors have no HTTP status: a payload comes from a client (a cookie, a link) or from the service's own database, so the caller decides what a failure means (a cookie that fails is absent, a field that fails is a 500). A payload is 50 bytes longer than its text (a header of 33, a flags byte and a tag of 16), 58 with an end (8 more); in base64url a payload of an empty text is 67 characters, 78 with an end (a reset token of `u-emma` with an end is 86 characters, and never shows the value). Its length follows the length of the text, so protecting does not hide how long a value is. As text, a payload (and a signature) has one spelling since protect 2.0.13 (protect-48): base64url without padding whose bytes encode back to the very same text. Node’s decoder ignores the unused low bits of the last character and a lone character at the end, so before, one payload opened under up to 16 texts; now `unprotect` and `verify` refuse every other spelling of the same bytes as `ProtectedPayloadInvalidError`. Why it matters: a service that records the one-time tokens it accepted by their text would see a respelled token as new and accept it a second time (protect-e55). Key such a record on a hash of the token’s bytes (`Buffer.from(token, \'base64url\')`) all the same, so it stays right whatever the encoding.",
    examples: [
      {
        id: 'protect-roundtrip',
        title: 'A password reset link nobody can forge',
        intro:
          'Emma forgot her password. The link in the mail carries her user id, encrypted for this one purpose; someone who edits the link, or replays a token made for something else, gets “this link is not valid” and nothing more. The service records the links already used, by their text; an old trick changes the last letter of a used link to another that decodes to the very same bytes, and that spelling is refused too. `respell` stands for that trick (hidden).',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection, ProtectedPayloadInvalidError } from '@leyyo/protect';

${SETUP}

// src/accounts/password-reset.service.ts
// hide-start
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const respell = (text: string) => text.slice(0, -1) + ALPHABET[ALPHABET.indexOf(text.at(-1) ?? 'A') ^ 1];
// hide-end
const resetLinks = dataProtection.forPurpose('velo.account.reset-link');
const token = resetLinks.protect('u-emma', { ttlMs: 15 * 60_000 }); // goes into ?token=... of the mail

// Emma opens the link
out('userId', resetLinks.unprotect(token));

const edited = token.slice(0, 40) + (token[40] === 'A' ? 'B' : 'A') + token.slice(41); // someone changed a character
try {
  resetLinks.unprotect(edited);
} catch (e) {
  if (e instanceof ProtectedPayloadInvalidError) out('error', e.message); // show “this link is not valid”
}

// the used link comes back with its last letter changed: the same bytes, another spelling
const respelled = respell(token); // hide
try {
  resetLinks.unprotect(respelled);
} catch (e) {
  if (e instanceof ProtectedPayloadInvalidError) out('respelled', e.message);
}`,
      },
    ],
    nest: 'No data protection API: `crypto.createCipheriv` with one key from an environment variable, its IV, tag and encoding written by hand per use, and no purpose, rotation or revocation; `cookie-parser` only signs, so the value stays readable.',
  },
  {
    id: 'purposes',
    level: 'build',
    principles: ['least-privilege'],
    label: 'Purposes, nested purposes and bytes',
    summary:
      "A purpose names what a payload is for, a non-empty text of at most 256 characters (`leyyo.protect.invalid-purpose` otherwise); name it after its use, with the application's namespace (`velo.account.reset-link`). `protector.forPurpose(narrower)` makes a chain: its payloads are read only by the same chain, never by the outer purpose or the inner one alone, which is how one tenant's values stay apart from another's (`forPurpose('velo.export').forPurpose('tenant=velo-istanbul')`). The purposes go into the key derivation with their lengths, so `'ab' > 'c'` and `'a' > 'bc'` are different purposes. A protector is cheap and keeps no state besides its purposes (`purposes`): make one per use or keep it in a field. `protectBytes` and `unprotectBytes` do the same for bytes and answer a `Buffer`, 50 bytes longer than the input (58 with an end).",
    examples: [
      {
        id: 'protect-purposes',
        title: 'Keep one branch’s export away from another',
        intro:
          'Each branch downloads its fleet export as an encrypted file. A nested purpose per branch means the Istanbul file cannot be opened through Copenhagen’s protector, even by the same service.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection } from '@leyyo/protect';

${SETUP}

// src/fleet/fleet-export.service.ts
const exports = dataProtection.forPurpose('velo.export');
const istanbul = exports.forPurpose('tenant=velo-istanbul');

const file = istanbul.protectBytes(Buffer.from('VX-1042;80;kadikoy')); // what Istanbul downloads
out('csv', istanbul.unprotectBytes(file).toString());

// Copenhagen's manager got hold of the file
try {
  exports.forPurpose('tenant=velo-kobenhavn').unprotectBytes(file);
} catch (e) {
  out('copenhagen', (e as Error).name);
}`,
      },
    ],
    nest: 'One key for everything; a value of one tenant decrypts as well in another tenant’s record, unless each team adds the tenant to the key or the data by hand.',
  },
  {
    id: 'expiry',
    level: 'build',
    label: 'Payloads with an end',
    summary:
      '`protect(value, { ttlMs })` or `protect(value, { expiresAt })` writes an end into the payload, inside the ciphertext: hidden and authenticated, so a client cannot move it. A payload read after its end fails with `ProtectedPayloadExpiredError` (`purpose`, `expiredAt`); its content was authentic, only its time is over, so a page can say that the link is too old instead of that it is wrong. Give one of the two: both, a `ttlMs` that is not a positive integer or an `expiresAt` that is not a date is the developer error `leyyo.protect.invalid-expiry` (its `field` is `both` when both are given). An end makes the base64url payload 10 characters longer. An end does not make a payload single-use: a reset link stays valid until its end, so a one-time token needs a record of its own use.',
    examples: [
      {
        id: 'protect-expiry',
        title: 'An invitation that came too late',
        intro:
          'A new mechanic opens the staff invitation two months after it was sent. The link is authentic, only its time is over, so the page can say “ask for a new invitation” instead of “this link is wrong”. Its end is a fixed day in the past, so the output is the same at every run.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection, ProtectedPayloadExpiredError } from '@leyyo/protect';

${SETUP}

// src/staff/staff-invite.service.ts
const invites = dataProtection.forPurpose('velo.staff.invite');
const invite = invites.protect('defne-yildirim', { expiresAt: '2026-01-31T23:59:59Z' }); // sent in January

// opened in March
try {
  invites.unprotect(invite);
} catch (e) {
  if (e instanceof ProtectedPayloadExpiredError) out('expired', e.params); // ask for a new invitation
}`,
      },
    ],
    nest: 'A JWT or a database row with an expiry column for each kind of link, the check written per use.',
  },
  {
    id: 'sign',
    level: 'build',
    principles: ['secure-by-default'],
    label: 'Signatures for values that stay readable',
    summary:
      'Some values must stay readable, such as the path and query of a link: `protector.sign(data, { ttlMs | expiresAt })` answers a signature instead of a payload, an HMAC-SHA256 of the text under a key derived from the default key of the ring and the purposes, with the key id and the end inside it (51 characters, 62 with an end). The caller sends both, and `verify(data, signature)` returns nothing when it holds and throws the errors of `unprotect` otherwise, in the same order: invalid (another text, another purpose, changed, not a signature), unknown key, revoked key, expired. A signature is the same for the same key, text and end, and the MAC is compared in constant time. A signature is never read as a payload, nor the other way round. `@leyyo/server` signs the links of its routes with it (`signedRoutes`, the purpose `leyyo.http.signed-url`).',
    examples: [
      {
        id: 'protect-sign',
        title: 'An unsubscribe link that only works for its own address',
        intro:
          'The newsletter’s unsubscribe link must show the address, but nobody should unsubscribe someone else by editing it. The link carries a signature of its path; a changed address fails the check.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection, ProtectedPayloadInvalidError } from '@leyyo/protect';

${SETUP}

// src/newsletters/newsletter.service.ts
const unsubscribe = dataProtection.forPurpose('velo.newsletter.unsubscribe-link');
const path = '/newsletters/unsubscribe?email=emma%40velo.example';
const signature = unsubscribe.sign(path); // &sig=... next to the path

// Emma clicks her own link
unsubscribe.verify(path, signature); // throws when it does not hold
out('unsubscribed', path);

// someone swaps in another address and keeps the signature
try {
  unsubscribe.verify(path.replace('emma', 'mert'), signature);
} catch (e) {
  if (e instanceof ProtectedPayloadInvalidError) out('error', e.name);
}`,
      },
    ],
    nest: '`crypto.createHmac` with a secret from the environment, the expiry added to the query by hand and checked per route; rotating the secret breaks every link out there.',
  },
  {
    id: 'setup',
    level: 'build',
    principles: ['12f-3', 'fail-fast'],
    label: 'Setting it up',
    summary:
      "Three things: the package, a key store and the master keys. `PROTECT_MASTER_KEYS` (`ProtectConfig`, a secret, read on first use) lists master keys, 32 random bytes each in base64 (`openssl rand -base64 32`), newest first, separated by `;`; `PROTECT_REVOKED_KEYS` (optional, `3;7`) lists the ids of revoked keys, kept where the master keys are, so a revocation holds whatever the store says (see “Revoking a leaked key”). The key ring reads the key store `main` (`dataProtection.get()`), where the keys of the ring are kept, shared by every pod: `ProtectEntity.create().configure({ store: 'main' }).attach()` of `@leyyo/protect-entity` attaches it in an application, `dataProtection.attach('main', store)` a store of the application's own, `dataProtection.attachMemory()` (or `attach('main', new MemoryKeyStore())` of `@leyyo/protect/testing`) a memory one in tests. `ProtectionHost` joins the lifecycle when the package is imported: it loads the ring at bootstrap (the first key is made at once, active at once), refreshes it every `refreshMs` from the ready stage and stops at the drain. Without an attached store the ring keeps its keys in memory: in `development` and `test` with a developer warning, elsewhere refused at bootstrap (`leyyo.protect.memory-refused`) unless a reason is given, `dataProtection.attachMemory('main', { memory: { reason } })` or `PROTECT_MEMORY_REASON`, since memory keys are gone when the pod ends, and with them every cookie, field and link protected with them, and every pod has keys of its own. A master key that is not 32 bytes fails the load with `leyyo.protect.invalid-master-key`. Before the load nothing can be protected (`leyyo.protect.not-ready`); protect in handlers and later stages, or `await keyRing.refresh()` in a script. `dataProtection.isConfigured` tells whether a `main` store is attached (the packages that use protection check it at start), `isReady` whether the ring is loaded. A setup mistake fails the bootstrap with a developer error that names the key and the fix, never with the value of a master key.",
    examples: [
      {
        id: 'protect-setup',
        title: 'A one-off script that protects too early',
        intro:
          'A migration script encrypts old IBANs before anything loaded the key ring, and fails at the first call. A service never sees this, since `ProtectionHost` loads the ring at bootstrap; a script awaits the load itself. The memory record store stands for the database.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto'; // hide
import { config, type DeveloperError } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { dataProtection, keyRing } from '@leyyo/protect';
import { ProtectEntity } from '@leyyo/protect-entity';

// hide-start
const memory = MemoryRecordStore.create().attach();
await memory.connect();
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
// hide-end
// scripts/encrypt-ibans.ts
ProtectEntity.create().configure({ store: 'main' }).attach();
const ibans = dataProtection.forPurpose('velo.billing.iban');

try {
  ibans.protect('TR33 0006 1005 1978 6457 8413 26'); // the first IBAN, too early
} catch (e) {
  out('error', (e as DeveloperError).code);
}

await keyRing.refresh(); // load the ring (its first key is made when the store is empty)
out('isReady', dataProtection.isReady);
out('defaultKey', keyRing.defaultKey?.id);`,
      },
      {
        id: 'protect-main',
        title: 'Set it up once in main.ts, the master key from the secrets',
        intro:
          'In a service there is no script to await: the key store goes where the application sets up its stores, and the master key comes from the secret store of the deployment.',
        kind: 'code',
        code: `// src/main.ts
import { ProtectEntity } from '@leyyo/protect-entity';

// PROTECT_MASTER_KEYS=<openssl rand -base64 32>, from the secret store of the deployment
// (a local .env on a developer machine, never committed)
ProtectEntity.create().configure({ store: 'main' }).attach(); // store 'main', collection leyyo_entity_protection_keys`,
        result:
          'At bootstrap the record stores open, then the ring is loaded from them (its first key made when the collection is empty); cookies, CSRF tokens, `@Encrypted` fields and signed links of the service are protected from then on.',
      },
    ],
    nest: 'A key in an environment variable read by each module that encrypts, no check that it is there or long enough until the first request fails.',
  },
  {
    id: 'rotation',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'The key ring and its rotation',
    summary:
      'The ring holds the data keys of the application, 256 random bits each, with an id (1, 2, ...), `createdAt`, `activatesAt`, `expiresAt`, `masterId` and, once revoked, `revokedAt` and `revokeReason` (`keyRing.keys`, oldest first, never the key itself). The default key protects new payloads: of the keys that are not revoked and are active (activated, not expired), the one activated last, then the highest id, so every pod with the same keys picks the same one. Every other key still unprotects its payloads, after any number of rotations, since the payload carries its key id. The rotation is that of ASP.NET Core: a key protects for 90 days (`keyLifetimeMs`); 2 days before the default key expires (`renewBeforeMs`) a refresh makes the next key, which waits 2 days (`activationDelayMs`) before it becomes the default, so every pod has loaded it (`refreshMs`, one hour) before a payload made with it reaches them. Two pods that make a key at once try the same next id; the store lets one in and the other loads it. Without an active key (a refresh came late) the key activated last protects after its expiry, with a warning once; a ring with no usable key gets a key active at once. `keyRing.create({ activatesAt })` makes a key now, whatever the rotation says: `new Date()` makes it the default at once, and a pod that has not loaded it yet fails its payloads with `ProtectionKeyNotFoundError` until its next reload, which that error starts in the background (at most once per `unknownKeyRefreshMs`). Keys are never deleted by the package.',
    examples: [
      {
        id: 'protect-rotation',
        title: 'Rotate keys without logging anyone out',
        intro:
          'Keys rotate every 90 days, and a rider who logged in before must stay logged in. The next key waits two days before it protects; one made with `activatesAt: new Date()` protects at once. Either way the cookie made with key 1 still reads.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection, keyRing } from '@leyyo/protect';

${SETUP}

// src/sessions/session-keys.ts
const sessions = dataProtection.forPurpose('caller.cookie').forPurpose('sid');
const cookie = sessions.protect('session-7'); // a rider logged in last month: key 1

const next = await keyRing.create(); // what the rotation makes 2 days before the default expires
out('next', next.id);
out('protects with', keyRing.defaultKey?.id);

await keyRing.create({ activatesAt: new Date() }); // a key active at once
out('now protects with', keyRing.defaultKey?.id);
out('old cookie', sessions.unprotect(cookie)); // the rider is still logged in`,
      },
    ],
    nest: 'A key that never changes, or a new key that logs every user out and makes old records unreadable; ASP.NET Core’s Data Protection API has this ring, Node.js and NestJS have none.',
  },
  {
    id: 'revoke',
    level: 'scale',
    principles: ['defense-in-depth'],
    label: 'Revoking a leaked key',
    summary:
      'A key that leaked (in a log, a dump, a screen share) is revoked: `keyRing.revoke(id, reason)` writes `revokedAt` and the reason to the store, and its payloads fail with `ProtectionKeyRevokedError` (`keyId`, `purpose`) at once on this pod and on every other pod after its next reload. When it was the default, a key active at once is made, so protecting goes on. An id the ring does not have is `leyyo.protect.unknown-key`. `keyRing.onChange(listener)` is called after a load that changed the keys (a new key, a revocation, another default) with every key; it returns a function that stops it. Use it to tell the other pods through a broker, so they `keyRing.refresh()` before their hour is up, or to count keys and alert on a revocation; a listener that throws is logged and the others still hear. A revocation of the default key calls it twice: once with key 1 revoked, once more with the new key 2. Revoking cannot be undone through the package; a revoked key whose payloads are known to be gone (cookies expired, fields rewritten) may be deleted from the store by hand, and its payloads then fail as an unknown key. A revocation cannot be lifted, also not by someone who may write the key store, a person or a process that can change the records of the store but has neither the master keys nor the configuration of the pods: `keyRing.revoke(id)` wraps the data key again in the same write, with a wrapping that says “revoked” and that only the master key makes, so the wrapping, not the `revokedAt` field, decides. A `revokedAt` removed or changed in the store is caught on every pod, always: the key stays revoked. The whole record put back as it was before is a genuine record of the master key, though, and nothing inside the store tells it from the present; that needs a fact kept out of the writer’s reach, and there are two. `PROTECT_REVOKED_KEYS` (`3;7`): after `keyRing.revoke(3)`, add `3` to it where the master keys are kept and deploy, and never remove an id; a listed key is revoked whatever the store says. This is the step the operator owes. Or change the master key after the revocation (the new one first, `keyRing.rewrap()`, the old one removed): the old record is wrapped by a master key that is gone and no longer unwraps. A key whose revocation was lifted is logged as an error at every load, listed in `keyRing.tampered` (`[]` is healthy), and its payloads and signatures fail with `ProtectionKeyTamperedError`, a `ProtectionKeyRevokedError`, so code that handles a revoked key needs no change; `await keyRing.revoke(id)` writes the revocation again. The one case not covered: the record put back, then a pod that starts without the id in `PROTECT_REVOKED_KEYS` reads the key as live (the pods that saw the revocation while they run still catch it), so until the list is deployed only the running pods hold the revocation. Someone who adds `revokedAt` to a live key or damages a record can refuse service, never read or lift. A key revoked before 2.0.30 (only `revokedAt`) stays revoked; `keyRing.rewrap()` gives it the wrapping. The date and the reason of a revocation are notes for people and are not authenticated.',
    examples: [
      {
        id: 'protect-revoke',
        title: 'Key 1 was printed in a log',
        intro:
          'A debug log printed key 1 and the log went to a vendor. Revoking it makes every cookie of key 1 fail at once (riders sign in again) and the next cookies are made with a new key.',
        kind: 'run',
        logs: false,
        code: `${SETUP_IMPORTS}
import { dataProtection, keyRing, ProtectionKeyRevokedError } from '@leyyo/protect';

${SETUP}

// src/security/leaked-key.ts
const sessions = dataProtection.forPurpose('caller.cookie').forPurpose('sid');
const cookie = sessions.protect('session-7'); // a rider's cookie, made with key 1

// the security team, from an admin endpoint
await keyRing.revoke(1, 'printed in a log');

try {
  sessions.unprotect(cookie);
} catch (e) {
  if (e instanceof ProtectionKeyRevokedError) out('revoked', e.params); // treat the cookie as absent
}
out('protects with', keyRing.defaultKey?.id);`,
      },
      {
        id: 'protect-tell-pods',
        title: 'Tell the other pods at once, not within the hour',
        intro:
          'An hour is long when a key has leaked. The package needs no broker; Velo tells its pods with its own.',
        kind: 'code',
        code: `// src/security/key-ring.events.ts
import { brokers } from '@leyyo/broker';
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
    level: 'scale',
    principles: ['12f-3', 'defense-in-depth'],
    label: 'Master keys: wrapping, rotation, losing one',
    summary:
      "The store never holds a key in clear: every data key is wrapped (AES-256-GCM) by a master key of `PROTECT_MASTER_KEYS` and bound to its id and its times as additional data, so a wrapped key cannot be moved to another record of the store or given other dates. A stored key is `id`, `createdAt`, `activatesAt`, `expiresAt`, `masterId` and `wrapped`, never the key in clear. A copy of the store, a backup or a cache reads nothing without the master key, which lives only in the secrets of the deployment. The first master key wraps the keys made from now on, every listed one unwraps; each key keeps the id of its master key (`masterId`, 8 bytes of HKDF-SHA256 of the master key, never the key). To rotate a master key: put the new one in front (`<new>;<old>`), deploy, call `keyRing.rewrap()` once (it wraps every key again with the first master key and answers how many it changed), then remove the old one and deploy again. A key wrapped by a master key that is not listed any more is left out of the ring with an error log (with the fix: put the old master key back at the end and rewrap), and its payloads fail with `ProtectionKeyNotFoundError`. When the store holds keys and none of them unwraps (the master key of staging deployed to production, or the old one removed before `rewrap`), the load fails with the developer error `leyyo.protect.master-key-mismatch` since protect 2.0.13 (protect-49): the application does not start, and a ring that is already running keeps the keys it held. Only an empty store gets its first key on its own. Why refuse instead of going on: a ring with no key it can read would make a new one at once under the wrong master key, a fork whose payloads the other pods (and this pod, once the configuration is fixed) cannot read, while every stored cookie and field fails quietly (protect-d56). A lost master key is lost data: every cookie, token and `@Encrypted` field made with the keys it wrapped is unreadable, so keep the master keys in the secret store with its backups, never only in a pod's environment.",
    examples: [
      {
        id: 'protect-master-keys',
        title: 'Replace the master key, and what happens when it is removed too early',
        intro:
          'The master key in the secrets is due for replacement. The new one goes in front, a rewrap moves every data key to it, and the old one can go; the encrypted IBANs never notice. Then a second replacement in which the old key was removed before the rewrap: the new pod refuses to start rather than make a key of its own that nobody else could read. Each `deploy` stands for a deploy with that `PROTECT_MASTER_KEYS` (hidden).',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto'; // hide
import { config } from '@leyyo/core'; // hide
import { testTool } from '@leyyo/core/testing'; // hide
import type { DeveloperError } from '@leyyo/core';
import { dataProtection, keyRing } from '@leyyo/protect';

// hide-start
const deploy = async (...keys: string[]): Promise<void> => {
  config.$testReset();
  config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: keys.join(';') })] });
  await keyRing.load();
};
const [a, b, c] = [1, 2, 3].map(() => randomBytes(32).toString('base64')) as [string, string, string];
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: a })] });
dataProtection.attachMemory('main', { memory: { reason: 'an example' } });
await keyRing.refresh();
// hide-end
// src/billing/customer-iban.ts
const ibans = dataProtection.forPurpose('entity.velo.billing.Customer.iban').forPurpose('tenant=velo-istanbul');
const iban = ibans.protect('TR33 0006 1005 1978 6457 8413 26'); // under master key a

await deploy(b, a); // PROTECT_MASTER_KEYS=<b>;<a>
out('rewrapped', await keyRing.rewrap()); // once, from one pod

await deploy(b); // PROTECT_MASTER_KEYS=<b>
out('iban', ibans.unprotect(iban));

// a new pod, deployed with b removed before a rewrap: no stored key opens, so it does not start
try {
  await deploy(c);
} catch (e) {
  out('error', (e as DeveloperError).code);
}

// the pod that was already running keeps the keys it held
out('iban', ibans.unprotect(iban));`,
      },
    ],
    nest: 'One secret encrypts the data; replacing it means decrypting and encrypting every value again in a migration of your own.',
  },
  {
    id: 'kms',
    level: 'scale',
    principles: ['secure-by-default'],
    label: 'Master keys in a key management service',
    summary:
      "Instead of `PROTECT_MASTER_KEYS`, a key management service wraps and unwraps the data keys: the master key stays outside the process, and the service logs every use of it. One provider per application, set once at startup before `lifecycle.start()`: `masterKeys.use(new XMasterKeyProvider({ key, oldKeys }))` of `@leyyo/protect-aws` (AWS KMS; the binding of a key is the encryption context), `@leyyo/protect-gcp` (Google Cloud KMS; the additional authenticated data), `@leyyo/protect-azure` (an RSA key of Azure Key Vault; signed by the key, since `wrapKey` binds none) or `@leyyo/protect-vault` (Vault Transit or OpenBao; the `associated_data`); `-aws` and `-vault` 2.0.1, `-gcp` and `-azure` 2.0.0, with `@leyyo/protect` 2.0.31. The stored keys keep their format: `masterId` names the provider and the key of the service (with its version where it has versions), `wrapped` is what the service answered, and the revocation sealed in the wrapping holds as before, the provider getting the same binding with `|revoked` for a revoked key. Moving in: set the provider and keep `PROTECT_MASTER_KEYS`, deploy, call `keyRing.rewrap()` once, then remove the variable; between two services, `masterKeys.use(old, { isUnwrapOnly: true })`. Another key of the service: the new one in `key`, the old one in `oldKeys`, deploy, `keyRing.rewrap()`, then remove it. A rotation inside the service: a stored key still unwraps with the version that wrapped it and `keyRing.rewrap()` moves the rest; on AWS KMS a rotation behind the ARN needs nothing. An unwrapped data key lives in the memory of the pod only: the ring asks the service again once half of `ProtectSettings.unwrapCacheMs` (a day) has passed, or when the stored record changed, and a key the service has not unwrapped again within the whole time is not used any more (`ProtectionKeyNotFoundError`, an error log), so an access withdrawn in the service holds on every pod within a day. When the service cannot be used (unreachable, throttled, access denied, key disabled), the load fails with `MasterKeyUnavailableError` (503), which names the provider, the key, the operation and what the service said (`reason`, `serviceStatus`), never key material: a starting application does not start, a running ring keeps its keys for that time, and it never falls back to `PROTECT_MASTER_KEYS` or another key and makes no key meanwhile. A key revoked during the outage is revoked by its `revokedAt` alone and logged as not sealed; `keyRing.rewrap()` seals it later. A provider of your own implements `MasterKeyProvider` (`name`, `isRemote`, `owns`, `wrap`, `unwrap`). On Vault a transit key that is gone is a `MasterKeyUnavailableError` too (`reason: 'key-not-found'`), as is one of a kind that cannot open the wrapping (`key-unusable`): read as \"does not open\", a deleted key would show every stored key as tampered with. **Verified on**: `@leyyo/protect-vault` on a real Vault (HashiCorp Vault 2.2.3 in dev mode, the `ly-vault` container, 2026-12-23): wrap and unwrap with the binding as `associated_data`, a rotated key with `key_version` and `min_decryption_version`, a deleted key, a missing mount and a refused token, and the key ring on it with a sealed revocation and `rewrap`; not on OpenBao. `@leyyo/protect-aws`, `-gcp` and `-azure` were tested on fakes of their clients only, which encrypt for real and fail with the services' error names, not on KMS, Cloud KMS or Key Vault themselves. All four stay experimental: the three until they ran against an account, `-vault` until an application ran on it.",
    examples: [
      {
        id: 'protect-kms',
        title: 'The auditor asks where the key lives',
        intro:
          'Velo’s payments service protects the session cookies and the encrypted card-holder fields, and the auditor asks who used the master key last month. Velo already has AWS KMS with CloudTrail, so the key moves there: the provider is set, the old variable stays for one deploy, a rewrap moves every data key, then the variable goes.',
        kind: 'code',
        code: `// src/main.ts
import { KMSClient } from '@aws-sdk/client-kms';
import { masterKeys } from '@leyyo/protect';
import { AwsMasterKeyProvider } from '@leyyo/protect-aws';

masterKeys.use(
  new AwsMasterKeyProvider({
    client: new KMSClient(), // the region and the credentials of the application
    key: 'arn:aws:kms:eu-west-1:111122223333:key/1234abcd-12ab-34cd-56ef-1234567890ab', // an ARN, never an alias
  }),
);
// PROTECT_MASTER_KEYS stays for this deploy; then, once: await keyRing.rewrap(), and the variable goes
// KMS down or the access withdrawn: MasterKeyUnavailableError (503); running pods keep their keys up to unwrapCacheMs`,
        result:
          'The master key never enters a pod and CloudTrail answers the auditor; cookies, tokens, encrypted fields and the key table keep their format. Tested on a fake of the KMS client, not on KMS.',
      },
    ],
    nest: 'Nothing built in: the KMS SDK called by hand around your own `crypto` code, with the binding, the cache of the unwrapped key and the rotation decided per project.',
  },
  {
    id: 'entity-store',
    level: 'scale',
    label: 'The keys in the record store',
    summary:
      "`@leyyo/protect-entity` keeps the ring in the application's own database, next to its data: every key is a record of the entity `leyyo.protect.ProtectionKey` (`ProtectionKey`, its shape `ProtectionKeyRecord`: `id`, `madeAt`, `activatesAt`, `expiresAt`, `revokedAt`, `revokeReason`, `masterId`, `wrapped`), in any record store of `@leyyo/entity` (MongoDB, Couchbase, PostgreSQL, ...). `ProtectEntity.create().configure({ store, collection }).attach()` takes the record store by name (`main`) and the collection (`leyyo_entity_protection_keys`), and attaches the key store as `main`, the one the key ring reads (`ProtectEntity.create(name)` names it otherwise); `configure` is called once (`leyyo.protect.entity.configured`), before `attach` (`leyyo.protect.entity.not-configured`), and a name attached twice is `leyyo.protect.name-taken`. `attach` makes the repository of the keys, so `leyyo run entity.schema` plans the collection like any entity's. The record id is the key id, given by the ring (`ids: 'given'`), so two pods that make the same key insert the same id and the unique id lets one in: `insert` answers `false` instead of throwing, and that pod loads the other key. The key's own creation time is `madeAt`, since `createdAt` is the repository's: the record also carries the repository's `createdAt`, `createdBy`, `updatedAt` and `updatedBy`. The ring is read page by page with consistent reads, so a key written a moment ago by another pod is seen. `EntityKeyStoreHost` joins the lifecycle when the package is imported and orders the bootstrap: the record stores (`RecordStoreHost`) and the entity schema (`EntitySchemaHost`) come before the ring is loaded (`ProtectionHost`). The records have no soft delete: a key is never trashed.",
    examples: [
      {
        id: 'protect-entity-store',
        title: 'Two pods make the next key at the same moment',
        intro:
          'Both pods see that the next key is due and both try to store key 2. The record id is the key id, so the database lets one in and the other loads that key. The memory record store stands for the database of the service.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto'; // hide
import { config } from '@leyyo/core'; // hide
import { testTool } from '@leyyo/core/testing'; // hide
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { keyRing } from '@leyyo/protect'; // hide
import { ProtectEntity } from '@leyyo/protect-entity';

// hide-start
const memory = MemoryRecordStore.create().attach();
await memory.connect();
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
// hide-end
// src/main.ts
const store = ProtectEntity.create().configure({ store: 'main' }).attach(); // collection leyyo_entity_protection_keys
await keyRing.refresh(); // hide

// Key 2 is due, and two pods try to store it at the same moment
const [first] = await store.list();
const key2 = { ...first!, id: 2 };
out('pod A', await store.insert(key2));
out('pod B', await store.insert({ ...key2, wrapped: 'another key' }));`,
      },
    ],
    nest: 'ASP.NET Core persists its ring to files, Redis or Entity Framework; a Node.js service has to write such a table and its race handling itself.',
  },
  {
    id: 'sql-store',
    level: 'scale',
    label: 'The key store on a SQL connection',
    summary:
      "A service that already has a SQL database and no entities needs no second store for its keys. `@leyyo/protect-sql` keeps the ring on a connection of `@leyyo/sql`: every key is a row of one table (`leyyo_protection_keys` by default), its data key wrapped by a master key, in the application’s own database, next to its data and in its backups. It runs on PostgreSQL, MySQL, SQLite, SQL Server and Oracle.\n\n`ProtectSql.create(name = 'main')` names the key store in `dataProtection` (the key ring reads `main`); `configure({ sql, table? })` is called once, before `attach`. The connection is found in `sqls` when the ring first loads, so the order of the setups in `main.ts` does not matter.\n\n**Two pods making a key at once** insert the same id; the primary key lets one in, the other loads the winner’s key, so a ring never ends up with two keys of one id.\n\n**The table:** `id`, `made_at`, `activates_at`, `expires_at`, `revoked_at`, `revoke_reason`, `master_id` (the master key that wraps it) and `wrapped` (the wrapped data key, with room for a KMS-wrapped one). The times are ISO 8601 texts, so the table reads the same on every database.\n\n**Refused:** `configure` twice (`leyyo.protect.sql.configured`) or not at all (`leyyo.protect.sql.not-configured`), a table name that is not lowercase snake_case of at most 48 characters (`leyyo.protect.sql.invalid-table`), a name attached twice (`leyyo.protect.name-taken`), and a database other than those five at the first use (`leyyo.protect.sql.unsupported`).",
    examples: [
      {
        id: 'data-protection-sql-store',
        title: 'The keys next to the rentals, in PostgreSQL',
        intro:
          'The rentals service keeps everything in one PostgreSQL database and signs its download links. Its keys become one more table of that database.',
        kind: 'code',
        code: `// src/main.ts
import { ProtectSql } from '@leyyo/protect-sql';
import { SqlPostgres } from '@leyyo/sql-postgres';

SqlPostgres.configure(SQL_POSTGRES_CONFIG).attach();
ProtectSql.create().configure({ sql: 'main' }).attach(); // table leyyo_protection_keys

// or the connection 'secure' and a table of your own
// ProtectSql.create().configure({ sql: 'secure', table: 'keys' }).attach();`,
      },
    ],
    nest: 'ASP.NET Core has `PersistKeysToDbContext`; in Node.js the table, its statements per database and the race of two pods are written by hand.',
  },
  {
    id: 'users',
    level: 'scale',
    principles: ['privacy-by-design'],
    label: 'Who uses it: cookies, CSRF, fields, links, history',
    summary:
      "Other packages use data protection as an optional peer: they never import `@leyyo/protect` and find `dataProtection` on `globalThis` under `Symbol.for(DATA_PROTECTION_KEY)` (`'@leyyo/protect/protection'`), so an application without it loads nothing. `@leyyo/caller-cookie` encrypts its signed cookies (`cookieJar.setSigned`, the purpose `caller.cookie` > the cookie name) and treats a cookie that fails as absent; `@leyyo/caller-csrf` binds its tokens to the session (`caller.csrf`); `@leyyo/caller-idempotency` encrypts the `@Pii` and `@Secret` fields of the answers it keeps for idempotent routes (`leyyo.caller.idempotency`) and keeps no such answer without a key ring; `@leyyo/server` signs the links of its routes (`leyyo.http.signed-url`). `@leyyo/entity` stores an `@Encrypted()` field as the payload of its JSON text, with the nested purposes `entity`, `record`, the entity’s FQN and the field, and one more per isolation value (`tenant=velo-istanbul`; a value too long for a purpose goes in as its SHA-256, `tenant#sha256=<hex>`), so a value of one tenant never reads in another's record, and no FQN with dots makes the purpose of another entity, field or kind of payload. Before 2.0.63 of `@leyyo/entity` the purpose was the one text `entity.<FQN>.<field>`: such a payload is still read, and written with the chain at the record’s next write, so nothing is migrated by hand; the store, the cache and the outbox only see the payload. A field that is `@Pii` or `@Encrypted` goes into the lifecycle events protected, for a reader that keeps a history (the chain of purposes `entity`, `history`, the FQN, the field and the isolation values), and the history consumer of your own gets it as it came (`isProtected`). A `@Secret` field goes in only when it says so: masked with `@MaskHistory()`, or protected like these with `@KeepHistory({ reason })` (since `@leyyo/entity` 2.0.155). With such a reader and no data protection set up, the first write is the developer error `leyyo.entity.history-without-protection`. A field that becomes `@Encrypted` on records already stored needs one more step: the old values are clear text, not payloads, and a read refuses them (`ProtectedPayloadInvalidError`) instead of taking them as clear. `await repo.encryptStored()` protects them in place with the purposes a write uses, each record in a transaction of its own under its revision, with the cache cleared and a `record-updated` event left (`isSystem: true`, no `fields`, since no clear value changed; `updatedAt` stays and no hook runs); `null`, missing values and payloads stay, and a payload that opens with no purpose of its record (copied from another tenant) stays too and is logged by its field, never its value. Run it once after the deploy, or start the worker with `new EntityWorker({ encryptsStored: true })` for that deploy: in the background in every pod that starts, or at the worker’s ticks on an edge host or under a platform cron. A job ended by its `signal` continues where it stopped: give `encryptStored({ signal, progress })` the same `BulkProgress` object (`{ count: 0 }` at first) again, and it reads on after the last record it handled, with `progress.count` the records changed over every run; `reindex` takes it too. Moving a protected field between two records of the same entity and tenant is not detected: the record id is not part of the purpose.",
    examples: [
      {
        id: 'protect-encrypted-field',
        title: 'Keep the IBANs of customers unreadable in the database',
        intro:
          'An auditor asks who can read the customers’ IBANs. With `@Encrypted()`, the repository reads them in clear and the database, its backups and the cache hold only the payload. The memory record store stands for the database; the tenant comes from the call, as the middleware sets it.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto'; // hide
import { config, defineNamespace, Field } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing'; // hide
import { Encrypted, Entity, entityContext, Repo } from '@leyyo/entity';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { keyRing } from '@leyyo/protect'; // hide
import { ProtectEntity } from '@leyyo/protect-entity';

// src/leyyo/namespace.ts
const FQN = defineNamespace('velo.billing');

// src/billing/customer.entity.ts
@Entity(FQN, { isolation: ['tenant'] })
class Customer {
  @Field('leyyo.core.PlainText')
  id!: string;

  @Field('leyyo.core.PlainText')
  name!: string;

  @Field('leyyo.core.PlainText')
  @Encrypted()
  iban!: string; // the database only ever sees a payload
}

// hide-start
const memory = MemoryRecordStore.create().attach();
await memory.connect();
entityContext.use({ user: () => 'u-emma', language: () => 'en', isolation: { tenant: () => 'velo-istanbul' } });
config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] });
ProtectEntity.create().configure({ store: 'main' }).attach();
await keyRing.refresh();
// hide-end
// src/billing/customer.repo.ts
class CustomerRepo extends Repo<Customer> {
  constructor() {
    super(Customer, { collection: 'customers' });
  }
}

// src/billing/customers.service.ts
const customers = new CustomerRepo();
const emma = await customers.insert({ name: 'Emma Lind', iban: 'TR33 0006 1005 1978 6457 8413 26' });
out('iban', (await customers.get(emma.id)).iban); // in clear for the code that reads it
const stored = [...memory.docs('customers').values()].map((d) => d.value).find((r) => r['name'] === 'Emma Lind') ?? {}; // hide
out('in the database, a payload of', \`\${String(stored['iban']).length} characters, without TR33: \${!String(stored['iban']).includes('TR33')}\`); // hide`,
      },
      {
        id: 'protect-cookies',
        title: 'Encrypted session cookies without touching a handler',
        intro:
          'Velo’s session cookie used to be signed but readable. Once data protection is set up, the cookie jar finds it and encrypts; the handlers stay as they were.',
        kind: 'code',
        code: `// src/main.ts
ProtectEntity.create().configure({ store: 'main' }).attach();

// src/sessions/session.middleware.ts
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
    level: 'scale',
    principles: ['12f-3', 'secure-by-default'],
    label: 'Settings and operations',
    summary:
      '`ProtectSettings` (`leyyo.protect.ProtectSettings` in the settings files) holds the times of the rotation: `keyLifetimeMs` (90 days), `renewBeforeMs` (2 days), `activationDelayMs` (2 days), `refreshMs` (1 hour), `unknownKeyRefreshMs` (10 s), `maxKeys` (1000, the newest keys the ring holds; older ones are left out with a warning) and `unwrapCacheMs` (1 day, only with a key management service: how long an unwrapped data key is used without the service confirming it). They must hold `refreshMs < activationDelayMs <= renewBeforeMs < keyLifetimeMs` and `2 * refreshMs <= unwrapCacheMs`, checked together when the ring loads (`leyyo.protect.invalid-settings`, naming each problem), so every pod knows a key before it becomes the default. A refresh that fails (the store is down) is logged and the ring keeps its keys; the next round tries again, so a short outage of the store never stops protecting. Back up the key store with the database: a store restored without a key loses the payloads of that key. Covered: a copy of the store, a backup or a log of payloads; a client reading or changing a cookie or a token; a payload used for another purpose or tenant; a leaked data key (revoke it); a master key to replace (rewrap). Not covered: a process that is broken into (it holds the keys in memory), someone who may write the store and puts a revoked key’s record back as it was, for a pod that then starts without the id in `PROTECT_REVOKED_KEYS` (every other change of a revocation is caught; see “Revoking a leaked key”), replay before the end of a payload, and traffic analysis (the length of a payload follows its value). The master keys may also stay in a key management service (see “Master keys in a key management service”).',
    examples: [
      {
        id: 'protect-settings',
        title: 'Shorter keys for a regulated tenant',
        intro:
          'The billing service of a city tenant has to rotate its keys monthly. Its settings file shortens the times; the defaults are those of ASP.NET Core.',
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
    level: 'extend',
    principles: ['solid-d'],
    label: 'A key store of your own',
    summary:
      "Any place that several pods share can keep the ring: a class implementing `ProtectionKeyStore` with `list()` (every `StoredProtectionKey`: a `ProtectionKeyInfo` and its `wrapped` key), `insert(key)` (adds it when no key has its id yet: `true`, else `false`, atomically, since two pods may insert the same id at once) and `update(id, changes)` (a `ProtectionKeyChanges`: `revokedAt`, `revokeReason`, or `wrapped` and `masterId` after a rewrap). The store is never asked to delete a key and never sees a key in clear. A store on another pool that must open first orders itself before `ProtectionHost` with a host of its own, as `EntityKeyStoreHost` does. The application attaches it with `dataProtection.attach('main', store)`. `MemoryKeyStore` of `@leyyo/protect/testing` keeps them in memory, shared by every ring of the process, with `records` showing what a real store would hold.",
    examples: [
      {
        id: 'protect-own-store',
        title: 'Keep the key ring in the company’s vault',
        intro:
          'The security team wants the ring in their vault, not in the service’s database. A store is three methods; this one wraps a map and notes what the ring asks of it, where a real one calls the vault.',
        kind: 'run',
        logs: false,
        code: `import { randomBytes } from 'node:crypto'; // hide
import { config } from '@leyyo/core'; // hide
import { testTool } from '@leyyo/core/testing'; // hide
import { dataProtection, keyRing, type ProtectionKeyChanges, type ProtectionKeyStore, type StoredProtectionKey } from '@leyyo/protect';

// src/security/vault-key.store.ts
class VaultKeyStore implements ProtectionKeyStore {
  readonly calls: string[] = []; // what the ring asked, for this page
  private readonly _keys = new Map<number, StoredProtectionKey>();

  list(): Promise<readonly StoredProtectionKey[]> {
    this.calls.push('list');
    return Promise.resolve([...this._keys.values()]);
  }
  insert(key: StoredProtectionKey): Promise<boolean> {
    const isNew = !this._keys.has(key.id); // atomic in a real store: two pods may insert the same id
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

config.load({ sources: [testTool.source({ PROTECT_MASTER_KEYS: randomBytes(32).toString('base64') })] }); // hide
// src/main.ts
const vault = new VaultKeyStore();
dataProtection.attach('main', vault);
await keyRing.refresh(); // what ProtectionHost does at bootstrap
out('first load', vault.calls.splice(0));

await keyRing.revoke(1, 'rotated by the security team');
out('revocation', vault.calls.splice(0));`,
      },
    ],
    nest: 'ASP.NET Core takes an `IXmlRepository`; in NestJS there is nothing to implement.',
  },
  {
    id: 'format',
    level: 'extend',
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
    member: "dataProtection.attach('main', store), attachMemory(), get()",
    does: 'attaches a `ProtectionKeyStore` of your own as `main`, the store the key ring reads, or a memory one; `get()` answers it',
  },
  {
    member: 'dataProtection.forPurpose(purpose)',
    does: 'a `Protector` of a purpose; `leyyo.protect.invalid-purpose` for an empty one or one over 256 characters',
  },
  {
    member: 'dataProtection.isConfigured, isReady, keyRing',
    does: 'whether a `main` store is attached, whether the ring is loaded; the ring itself',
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
    member: 'keyRing.tampered',
    does: 'the ids of the keys whose revocation was lifted in the store; `[]` is healthy. Their payloads and signatures fail with `ProtectionKeyTamperedError`, a `ProtectionKeyRevokedError`',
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
  {
    key: 'memory-refused',
    when: 'a memory key store outside `development` and `test` without a reason (`PROTECT_MEMORY_REASON`)',
  },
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
