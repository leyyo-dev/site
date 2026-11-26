/**
 * The webhook signatures page (`/webhook-signatures/`): `@leyyo/webhook-signature` of
 * leyyo/webhook-mono. Signing a call by the Standard Webhooks spec, checking a call that arrived,
 * replays and repeats, rotating a secret, asymmetric `v2a` signatures with an endpoint id, the
 * keys of the sender (`WEBHOOK_SIGNING_KEYS`, `webhooks.publicKeys()` of `@leyyo/webhook`), the
 * schemes of single providers (`webhookSchemes.verify`, QStash's JWT since 0.1.5) and their HMAC
 * helpers, and the mistakes refused at once.
 * Every example runs offline: the signatures are pure functions of their input, and `nowMs` of
 * `verify` stands for the clock, so the outputs are the same on every run. The page draws them
 * `natural` (`src/components/natural.ts`): each is an application's code, one scenario each; the
 * edge cases are told in the summaries and checked by the package's tests (the examples of the
 * spec, `v1` and `v2a`, byte for byte).
 * `node commands/examples.cjs webhook-signatures` runs them; their outputs go into
 * `webhook-signatures.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const WEBHOOK_SIGNATURES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'sign',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'Signing a call',
    summary:
      'A webhook is a call a service makes to a URL someone else registered, and the receiver must know it came from that service and was not changed on the way. `@leyyo/webhook-signature` signs and checks such calls by the Standard Webhooks spec, the scheme of Svix, Resend, Clerk and others, so a receiver using any library of the spec checks what leyyo sends, and leyyo checks what they send. `webhookSignature.sign({ id, body, secrets, timestampS? })` (`WebhookSignInput`) gives the three headers of the call (`WebhookHeaders`): `webhook-id`, the id of the message, the same on every try so the receiver can drop repeats; `webhook-timestamp`, the Unix seconds of this try (now when `timestampS` is not given); and `webhook-signature`, `v1,` and the base64 HMAC-SHA256 of `{id}.{timestamp}.{body}`. The spec’s own example (secret `whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw`, id `msg_p5jXN8AQM9LWM0D4loKWxJek`, timestamp 1614265330, body `{"test": 2432232314}`) gives its signature `v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=`. A secret is `whsec_` and base64 bytes: `webhookSignature.createSecret()` makes one of 32 random bytes, kept with the endpoint and shown to the receiver once. Sign exactly the bytes you send: `body` is a string or a `Uint8Array`, and the same text as bytes gives the same signature.',
    examples: [
      {
        id: 'webhook-signatures-sign',
        title: 'Tell the insurer a rental ended, signed',
        intro:
          'The secret is the one the insurer’s endpoint got when it registered; the timestamp is fixed here, a service leaves it out and gets the current second.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const endpointSecret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const body = JSON.stringify({
  type: 'rentals.rental-ended',
  timestamp: '2026-11-26T10:00:00Z',
  data: { rentalId: 'r-1001', minutes: 42 },
});

const headers = webhookSignature.sign({
  id: 'msg_r-1001-ended',
  body,
  secrets: [endpointSecret],
  timestampS: 1795000000,
});
out('headers', headers);`,
      },
    ],
    nest: 'No signing module: an HMAC of `node:crypto` over a format of your own, or the SDK of a webhook vendor (`svix`) in a provider of your own.',
  },
  {
    id: 'verify',
    principles: ['secure-by-default', 'fail-fast'],
    level: 'beginner',
    label: 'Checking a call you received',
    summary:
      '`webhookSignature.verify({ body, headers, secrets, toleranceMs?, nowMs? })` (`WebhookVerifyInput`) checks a call that arrived and answers its id and timestamp (`VerifiedWebhook`), or throws; a call that throws is never acted on. The checks run in order, each with an error of its own, all 401 (`UnauthorizedError`): a header missing or empty is `WebhookHeaderAbsentError` (its name in `header`, as in “Webhook header webhook-id is absent”), a timestamp that is no whole number of seconds or lies more than `toleranceMs` before or after now is `WebhookTimestampStaleError` (`timestamp`, `toleranceMs`), and no `v1` entry matching under any of the secrets is `WebhookSignatureInvalidError` (`id`), also when the call was signed with another secret. The signatures are compared in constant time. `headers` is the plain object Node.js gives (`req.headers`, `WebhookHeaderSource`): names in any case, and a header given twice counts by its first value. `body` must be the raw body, the bytes or the text exactly as they arrived: a body parsed and written again with `JSON.stringify` loses its spaces and its key order, and fails. A secret is taken with or without its `whsec_` prefix. `nowMs` stands for the clock, for tests.',
    examples: [
      {
        id: 'webhook-signatures-verify',
        title: 'Check a call before you trust it',
        intro:
          'The call of the spec’s example, with the header names as a proxy may have written them; the receiver’s clock is 20 seconds after the call was signed.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const rawBody = '{"test": 2432232314}'; // the bytes as they arrived
const headers = {
  'Webhook-Id': 'msg_p5jXN8AQM9LWM0D4loKWxJek',
  'webhook-timestamp': '1614265330',
  'WEBHOOK-SIGNATURE': 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
};

const message = webhookSignature.verify({ body: rawBody, headers, secrets: [secret], nowMs: 1614265350_000 });
out('message', message);`,
      },
      {
        id: 'webhook-signatures-verify-parsed',
        title: 'Why the signature fails after a body parser',
        intro:
          'The most common mistake: the framework parsed the JSON, and the handler signs what `JSON.stringify` writes back.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { webhookSignature } from '@leyyo/webhook-signature';

const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const parsedBody = { test: 2432232314 }; // what a JSON body parser left of '{"test": 2432232314}'
const headers = {
  'webhook-id': 'msg_p5jXN8AQM9LWM0D4loKWxJek',
  'webhook-timestamp': '1614265330',
  'webhook-signature': 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
};

try {
  webhookSignature.verify({ body: JSON.stringify(parsedBody), headers, secrets: [secret], nowMs: 1614265350_000 });
} catch (e) {
  out('error', (e as BaseError).message);
}`,
      },
    ],
    nest: 'A guard of your own that reads the raw body (`rawBody: true` of `NestFactory.create`), computes the HMAC and compares it, too often with `===`.',
  },
  {
    id: 'repeats',
    principles: ['defense-in-depth'],
    level: 'beginner',
    label: 'Replays and repeats',
    summary:
      'A signature proves who sent a call, not that it is the first time it arrives. Two things keep a receiver from acting twice. The time window: `verify` refuses a timestamp more than `toleranceMs` from now, either way (`WebhookTimestampStaleError`); `WEBHOOK_TOLERANCE_MS` (300000, 5 minutes) is the default, so a call recorded by an attacker cannot be sent again an hour later. The id: a sender tries again until it gets a 2xx, and a call can be sent twice when the sender stops after the call but before it wrote the answer (webhooks are delivered at least once), always with the same `webhook-id` and a new timestamp and signature. The receiver keeps the id it got from `verify` as handled once its work is done, and answers a later call with that id with a 2xx without handling it again. Keep the id longer than the sender retries (hours, not `toleranceMs`: every try has a new timestamp), and where every pod of the receiver sees it. A route of `@leyyo/server` gets all of this from `@VerifyWebhook` of `@leyyo/webhook-receiver` (`/webhook-receivers/#once`): the signature, then the id claimed while the handler runs (a second try meanwhile answers 409), kept 24 hours after it, freed when the handler fails.',
    examples: [
      {
        id: 'webhook-signatures-repeats',
        title: 'Handle each message once, refuse a replay',
        intro:
          'A set stands for the shared cache of the ids. Velo’s first try gets no answer, so it sends the same message again five seconds later; an hour later someone replays the first call.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { webhookSignature, type WebhookHeaders } from '@leyyo/webhook-signature';

const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const body = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';
const handledIds = new Set<string>(); // in production: shared by the pods, kept longer than the sender retries

function receive(headers: WebhookHeaders, nowMs: number): string {
  try {
    const { id } = webhookSignature.verify({ body, headers, secrets: [secret], nowMs });
    if (handledIds.has(id)) return '200, already handled';
    handledIds.add(id); // after the work is done
    return '200, handled';
  } catch (e) {
    return '401, ' + (e as BaseError).name;
  }
}

const sentAt = 1795000000;
const firstTry = webhookSignature.sign({ id: 'msg_r-1001-ended', timestampS: sentAt, body, secrets: [secret] });
const secondTry = webhookSignature.sign({ id: 'msg_r-1001-ended', timestampS: sentAt + 5, body, secrets: [secret] });

out('first try', receive(firstTry, sentAt * 1000 + 300));
out('second try', receive(secondTry, (sentAt + 5) * 1000 + 300));
out('replayed an hour later', receive(firstTry, (sentAt + 3600) * 1000));`,
      },
    ],
    nest: 'Written by hand in every receiver: the window of the timestamp, and a table of the ids seen.',
  },
  {
    id: 'rotation',
    principles: ['12f-3'],
    level: 'expert',
    label: 'Rotating a secret',
    summary:
      'A secret is changed without a moment in which calls fail. During a rotation the sender signs with both secrets: `secrets: [newSecret, oldSecret]` gives one `v1,` entry per secret in `webhook-signature`, separated by a space, and a receiver that still has the old secret passes the call as one that already has the new one. The receiver may hold both too: `verify` accepts a call when any entry matches any of its secrets. When every receiver has the new secret, the sender drops the old one (`@leyyo/webhook` does it after `rotationMs`, 24 hours). An entry of another version (`v1a`, a future one, a malformed one) is skipped; a header with nothing but such entries fails as `WebhookSignatureInvalidError`.',
    examples: [
      {
        id: 'webhook-signatures-rotation',
        title: 'Change a secret while calls keep flowing',
        intro: 'Two secrets of fixed bytes, so the signatures are the same on every run.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const oldSecret = 'whsec_' + Buffer.alloc(32, 1).toString('base64');
const newSecret = 'whsec_' + Buffer.alloc(32, 2).toString('base64');
const body = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';

const headers = webhookSignature.sign({ id: 'msg_r-1001-ended', timestampS: 1795000000, body, secrets: [newSecret, oldSecret] });
out('signature', headers['webhook-signature']);`,
      },
      {
        id: 'webhook-signatures-rotation-receiver',
        title: 'A receiver that still has the old secret',
        intro: 'The same call, checked by a receiver that still holds only the old secret.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const oldSecret = 'whsec_' + Buffer.alloc(32, 1).toString('base64');
const body = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';
const headers = {
  'webhook-id': 'msg_r-1001-ended',
  'webhook-timestamp': '1795000000',
  'webhook-signature':
    'v1,h8nbTB9nizZrGdv17FbPX9fMcd0oTYAOhOEZh7VD1gU= v1,Q6rY4VePMTSJm5lyyLe5zxQYxo8xp7priqpgRq5J3RI=',
};

const message = webhookSignature.verify({ body, headers, secrets: [oldSecret], nowMs: 1795000000_000 });
out('message', message);`,
      },
    ],
    nest: 'One secret per endpoint; changing it breaks the calls until the receiver changes its copy.',
  },
  {
    id: 'asymmetric',
    principles: ['least-privilege'],
    level: 'expert',
    label: 'Asymmetric signatures (v2a)',
    summary:
      'With a shared secret, everyone who can check a call can also sign one. With a key pair the receiver holds only a public key: the sender keeps `whsk_` (the secret key) and gives `whpk_` (the public key) to every receiver. `webhookSignature.createKeyPair()` makes one (`WebhookKeyPair`: the base64 of the 32-byte ed25519 seed and of the 32-byte public key, as in the spec), `publicKeyOf(secretKey)` gives the public key of a secret key. `v2a` is an ed25519 signature of the SHA-256 of `{endpointId}.{id}.{timestamp}.{body}`: the id of the endpoint is signed too but never sent in the call, so one key pair can sign the calls of every endpoint and a call cannot be replayed to another endpoint (checked with another endpoint id, it fails as `WebhookSignatureInvalidError`). ed25519 signatures are deterministic, so the spec’s key gives the spec’s signature. A secret key in `secrets` gives a `v2a,` entry next to the `v1,` entries of the secrets, so the same call passes a receiver with the secret and one with the public key. `endpointId` is required with a key on both sides, and may hold no `.`, which would make the signed content ambiguous; the receiver takes it from where it got the public key, never from the call. A secret key may verify too (its public key is derived). `v1a`, the earlier asymmetric version without the endpoint id, is deprecated by the spec and not made; its entries are skipped.',
    examples: [
      {
        id: 'webhook-signatures-asymmetric',
        title: 'Sign with a key the receivers cannot sign with',
        intro:
          'The secret key and the endpoint of the spec’s example; the receiver gets the public key.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const secretKey = 'whsk_4uKPjji/dhB8w6GW3YYDnIMYvXcdHrvH6lidTr4Z+EY=';
const endpointId = 'ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb';
const body = '{"type":"contact.created","timestamp":"2022-11-03T20:26:10.344522Z","data":{"id":"1f81eb52-5198-4599-803e-771906343485"}}';

const publicKey = webhookSignature.publicKeyOf(secretKey); // given to the receiver
out('publicKey', publicKey);

const headers = webhookSignature.sign({ id: 'msg_2KWPBgLlAfxdpx2AI54pPJ85f4W', timestampS: 1674087231, body, secrets: [secretKey], endpointId });
out('headers', headers);`,
      },
      {
        id: 'webhook-signatures-asymmetric-verify',
        title: 'Check a call with the public key',
        intro: 'It knows the endpoint id from where it registered, not from the call.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const publicKey = 'whpk_uWKK13PfwqyOgrqT0OrWKcS2uVD7e89+oUKnkoPjx7w='; // from Velo's GET /public-keys
const endpointId = 'ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb';
const body = '{"type":"contact.created","timestamp":"2022-11-03T20:26:10.344522Z","data":{"id":"1f81eb52-5198-4599-803e-771906343485"}}';
const headers = {
  'webhook-id': 'msg_2KWPBgLlAfxdpx2AI54pPJ85f4W',
  'webhook-timestamp': '1674087231',
  'webhook-signature': 'v2a,kG9XaxZjAEpKB8KeQQb5G1Xp73YH5Rf5gxoWe7cg1kYMiyspdtZXe9w+dAwKeOurAwxfqmlOG/QR4m9s37DzAg==',
};

const message = webhookSignature.verify({ body, headers, secrets: [publicKey], endpointId, nowMs: 1674087231_000 });
out('message', message);`,
      },
    ],
    nest: 'No asymmetric scheme: a shared secret per receiver, or a signature of your own with `node:crypto`.',
  },
  {
    id: 'sender-keys',
    principles: ['12f-3'],
    level: 'expert',
    label: 'The keys of the sender',
    summary:
      'The sender of `@leyyo/webhook` signs every call with the endpoint’s own secret (`v1`) and, when `WEBHOOK_SIGNING_KEYS` is set, with each of its secret keys (`v2a`, with the endpoint’s id). The key is `whsk_` secret keys separated by `;`, kept secret (`@Secret()`) and read on its first use; one pair per environment is enough, as the spec says. A key that cannot be read stops the start of the sender, not every call later. `webhooks.publicKeys()` gives their public keys (none without the key), for the receivers that check `v2a`; the management routes of `@leyyo/webhook-http` serve them as `GET /public-keys`. A key is rotated like a secret: add the new key, give the receivers its public key, remove the old key later.',
    examples: [
      {
        id: 'webhook-signatures-sender-keys',
        title: 'Give the receivers Velo’s public key',
        intro:
          'A partner asks how to check Velo’s calls without holding a secret Velo could leak. The environment of the deploy holds the secret key of the spec’s example; the application runs in a test kit, out of sight.',
        kind: 'run',
        logs: false,
        code: `import { webhooks } from '@leyyo/webhook';
import { testKit } from '@leyyo/test'; // hide

// .env of the deploy: WEBHOOK_SIGNING_KEYS=whsk_4uKPjji/dhB8w6GW3YYDnIMYvXcdHrvH6lidTr4Z+EY=
const app = await testKit.app({ classes: [], config: { WEBHOOK_SIGNING_KEYS: 'whsk_4uKPjji/dhB8w6GW3YYDnIMYvXcdHrvH6lidTr4Z+EY=' } }); // hide

const publicKeys = webhooks.publicKeys(); // what GET /public-keys serves
out('publicKeys', publicKeys);
await app.stop(); // hide`,
      },
    ],
    nest: 'Not built in; a vendor (Svix) keeps the keys for you.',
  },
  {
    id: 'provider-schemes',
    principles: ['dry'],
    level: 'expert',
    label: 'The schemes of single providers',
    summary:
      'Stripe, GitHub, Slack, Shopify and Upstash QStash sign their webhooks with schemes of their own: another header, hex instead of base64, the timestamp somewhere else or nowhere, a JWT. `webhookSchemes.verify({ scheme, body, headers, secrets, endpointId?, url?, toleranceMs?, nowMs? })` (`WebhookSchemes`, `WebhookSchemeInput`) checks a call of any of them by its `scheme`, a `WebhookScheme` (`WebhookSchemeItems`: `standard`, `stripe`, `github`, `slack`, `shopify`, `qstash`), and answers the id and the signed timestamp the scheme carries (`VerifiedSchemeWebhook`); `standard` is `webhookSignature.verify` itself. Each provider scheme is an HMAC-SHA256 compared in constant time; any of the secrets may match (two during a rotation), and any `v1` of Stripe’s header. The secret of a provider is used as text, exactly as the provider shows it (Stripe’s `whsec_...` included, never decoded as base64). The errors are those of `verify` (all 401): a missing header, a signed timestamp more than `toleranceMs` from now (Stripe, Slack and QStash; GitHub and Shopify sign none, so only their id keeps a replay out), no signature that matches, including a changed body. QStash (since 0.1.5) sends `Upstash-Signature`, a JWT (HS256) signed with its current signing key: its `iss` must be `Upstash`, its `exp` and `nbf` lie within the tolerance, its `body` claim is the base64url SHA-256 of the body, and its `sub`, the address QStash called, must equal `url` when the input gives one, so a message meant for another address of the service is refused; the secrets are the current and the next signing key (`sig_...`), so a rotation of the keys in the Upstash console never fails a call. Its id is `Upstash-Message-Id`, and the `iat` claim of the token, when it has one, is the answer’s `timestampS` (since 0.1.6): the field that carries the signed time of the other schemes, so a receiver reads it the same way for all of them. `@leyyo/queue-qstash` checks every push it gets this way, with the address of the queue’s route as `url` (`/queues/#qstash`). No secret, or only empty ones, is `leyyo.webhook.no-secret`, and a scheme that is not one of these is `leyyo.webhook.unknown-scheme`. A route of `@leyyo/server` takes them with `@VerifyWebhook({ scheme })` of `@leyyo/webhook-receiver` (`/webhook-receivers/#schemes`), whose `url` option passes the route’s public address on for QStash. For a scheme that is none of these (the payment drivers’: Adyen’s HMAC over fields, Iyzico’s, Paddle’s), `webhookHmac` (`WebhookHmac`) gives the parts. `hmac(algorithm, key, data, encoding)` is the HMAC of `data` (`WebhookHmacAlgorithm`: `sha1`, `sha256`, `sha512`) as `hex` or `base64` text. `isEqual(expected, given)` compares two signatures in constant time, and is `false` for different lengths and for `undefined` (a header that was not sent): never compare a signature with `===`, whose time tells an attacker how many characters were right. `isFresh(timestampS, toleranceMs, nowMs?)` says whether a timestamp, whole seconds as a number or as digits, lies within the tolerance of now, either way; anything else (a fraction, a sign, spaces, hex) is `false`. The drivers of `@leyyo/payment` check their notifications with it.',
    examples: [
      {
        id: 'webhook-signatures-schemes',
        title: 'Check a Stripe event without the Stripe SDK',
        intro:
          'The header Stripe sent, signed with a secret of the example; `nowMs` puts the receiver two seconds after Stripe signed.',
        kind: 'run',
        logs: false,
        code: `import { webhookSchemes } from '@leyyo/webhook-signature';

const stripeSecret = 'whsec_test_velo'; // STRIPE_WEBHOOK_SECRET, as the dashboard shows it
const rawBody = '{"id":"evt_1","type":"invoice.paid"}';
const headers = {
  'Stripe-Signature': 't=1795000000,v1=03cd83e0dc82431a50aff65ea6dafa42be7556434635255c37d26b8c8106e013',
};

const event = webhookSchemes.verify({ scheme: 'stripe', body: rawBody, headers, secrets: [stripeSecret], nowMs: 1795000002_000 });
out('event', event);`,
      },
      {
        id: 'webhook-signatures-schemes-qstash',
        title: 'Check a push of Upstash QStash',
        intro:
          'QStash calls Velo’s reminder route. A hidden helper signs the call the way QStash does: a JWT with `iss`, `sub` (the address), `iat`, `nbf`, `exp` five minutes later and the SHA-256 of the body, under the current signing key.',
        kind: 'run',
        logs: false,
        code: `import { createHash, createHmac } from 'node:crypto'; // hide
import { webhookSchemes } from '@leyyo/webhook-signature';

const currentSigningKey = 'sig_7kYjw48mhY7kAjqNGcy6cr29RJ6r'; // QSTASH_CURRENT_SIGNING_KEY
const nextSigningKey = 'sig_5ZB6DVzB1wjE8S6rZ7eenA8Pdnhs'; // QSTASH_NEXT_SIGNING_KEY
const url = 'https://api.velo.example/hooks/reminders'; // the address QStash calls
const rawBody = '{"rentalId":"r-1001","remind":"return-bike"}';
// hide-start
const signedAt = 1795000000;
const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
const head = part({ alg: 'HS256', typ: 'JWT' });
const claims = part({ iss: 'Upstash', sub: url, iat: signedAt, nbf: signedAt, exp: signedAt + 300, jti: 'jwt_1', body: createHash('sha256').update(rawBody).digest('base64url') });
const token = head + '.' + claims + '.' + createHmac('sha256', currentSigningKey).update(head + '.' + claims).digest('base64url');
// hide-end
const headers = {
  'Upstash-Signature': token, // the JWT QStash sent
  'Upstash-Message-Id': 'msg_26hZCxZCuWyyTWPmSVBrNB882AMR',
};

const push = webhookSchemes.verify({
  scheme: 'qstash',
  body: rawBody,
  headers,
  secrets: [currentSigningKey, nextSigningKey],
  url,
  nowMs: 1795000001_000,
});
out('push', push);`,
      },
      {
        id: 'webhook-signatures-provider-schemes',
        title: 'A provider with a scheme of its own',
        intro:
          'The check of a driver, in a few lines; the scheme has Stripe’s shape so the parts are familiar.',
        kind: 'run',
        logs: false,
        code: `import { webhookHmac } from '@leyyo/webhook-signature';

const secret = 'whsec_test_velo';
const rawBody = '{"id":"evt_1","type":"payment_intent.succeeded"}';

function checkNotification(header: string | undefined, nowMs: number): 'valid' | 'invalid' | 'stale' {
  const parts = Object.fromEntries((header ?? '').split(',').map((p) => p.split('=') as [string, string]));
  const expected = webhookHmac.hmac('sha256', secret, parts['t'] + '.' + rawBody, 'hex');
  if (!webhookHmac.isEqual(expected, parts['v1'])) return 'invalid'; // also when v1 is missing
  return webhookHmac.isFresh(parts['t'], 300_000, nowMs) ? 'valid' : 'stale';
}

const header = 't=1795000000,v1=3ca6db9c4ebd4f1736c15bb6413c575a6d92536fef7023d47d136df6ba7f6cdd'; // what the provider sent

out('as it came', checkNotification(header, 1795000002_000));
out('an hour later', checkNotification(header, 1795003600_000));
out('tampered', checkNotification(header.slice(0, -1) + '0', 1795000002_000));`,
      },
    ],
    nest: 'Each provider’s SDK (`stripe.webhooks.constructEvent`, `@octokit/webhooks`, `@upstash/qstash`’s `Receiver`, ...), or an HMAC of `node:crypto` written per provider.',
  },
  {
    id: 'mistakes',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Mistakes refused at once',
    summary:
      'What a caller of the package gets wrong is a developer error, thrown before anything is signed or checked, never an answer to the other side. No secret is `leyyo.webhook.no-secret`. A secret that is no base64, or a `whsk_` or `whpk_` key that is not 32 bytes, is `leyyo.webhook.invalid-secret`, with its place in the list (`index`) and never its value. To `sign`, an empty id is `leyyo.webhook.sign.empty-id`, a timestamp that is no whole, non-negative number of seconds `leyyo.webhook.sign.invalid-timestamp`, and a public key, which can only verify, `leyyo.webhook.sign.public-key`. A key without an endpoint id, or with one that holds a `.`, is `leyyo.webhook.invalid-endpoint-id`, on both sides. A scheme that `webhookSchemes.verify` does not know is `leyyo.webhook.unknown-scheme`. The keys are `leyyo.webhook.*`; the error classes and their texts are under `leyyo.webhook.signature` (since 0.1.1).',
    examples: [
      {
        id: 'webhook-signatures-mistakes',
        title: 'A placeholder left in the config',
        intro: 'The second secret of a rotation is still the value of the `.env` template.',
        kind: 'run',
        logs: false,
        code: `import type { DeveloperError } from '@leyyo/core';
import { webhookSignature } from '@leyyo/webhook-signature';

const secrets = ['whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', 'change-me!'];

try {
  webhookSignature.sign({ id: 'msg_r-1001-ended', body: '{}', secrets });
} catch (e) {
  const error = e as DeveloperError;
  out('code', error.code);
  // the place of the secret in the list, never its value
  out('index', error.params['index']);
}`,
      },
    ],
    nest: 'Whatever the HMAC of `node:crypto` makes of an empty key: a signature nobody can check.',
  },
];

/** The members of the package that a page section does not tell on its own. */
export const WEBHOOK_SIGNATURES_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'webhookSignature',
    does: 'the one instance of `WebhookSignature`, which signs and verifies; `webhookHmac` (`WebhookHmac`) holds the helpers',
  },
  {
    member: 'webhookSignature.sign(input)',
    does: 'the three headers of a call (`WebhookHeaders`): a `v1` entry per secret, a `v2a` entry per secret key (`WebhookSignInput`: `id`, `body`, `secrets`, `timestampS`, `endpointId`)',
  },
  {
    member: 'webhookSignature.verify(input)',
    does: 'checks a call that arrived (`WebhookVerifyInput`: `body`, `headers`, `secrets`, `endpointId`, `toleranceMs`, `nowMs`) and answers `VerifiedWebhook` (`id`, `timestampS`), or throws one of the three errors',
  },
  {
    member: 'webhookSignature.createSecret()',
    does: '`whsec_` and 32 random bytes in base64',
  },
  {
    member: 'webhookSignature.createKeyPair(), publicKeyOf(secretKey)',
    does: 'a new ed25519 pair (`WebhookKeyPair`: `secretKey` `whsk_`, `publicKey` `whpk_`), and the public key of a secret key',
  },
  {
    member: 'WEBHOOK_TOLERANCE_MS',
    does: '300000: how far the timestamp of a call may be from now, either way, by default',
  },
  {
    member: 'WebhookHeaderSource',
    does: 'the headers `verify` takes: `WebhookHeaders`, or the plain object of Node.js (`req.headers`), names in any case, a header given twice by its first value',
  },
  {
    member: 'webhookSchemes.verify(input)',
    does: 'checks a call of `standard`, `stripe`, `github`, `slack`, `shopify` or `qstash` (`WebhookSchemeInput`: `scheme`, `body`, `headers`, `secrets`, `endpointId`, `url` (the address called, for `qstash`), `toleranceMs`, `nowMs`) and answers `VerifiedSchemeWebhook` (`id`, `timestampS`, each when the scheme has it)',
  },
  {
    member: 'WebhookScheme, WebhookSchemeItems',
    does: 'the schemes `webhookSchemes.verify` and `@VerifyWebhook` know: `standard`, `stripe`, `github`, `slack`, `shopify`, `qstash` (0.1.5)',
  },
  {
    member: 'webhookHmac.hmac(algorithm, key, data, encoding)',
    does: 'the HMAC of `data` (`WebhookHmacAlgorithm`: `sha1`, `sha256`, `sha512`) as `hex` or `base64`',
  },
  {
    member: 'webhookHmac.isEqual(expected, given)',
    does: 'two signatures compared in constant time; `false` for different lengths and for `undefined`',
  },
  {
    member: 'webhookHmac.isFresh(timestampS, toleranceMs, nowMs?)',
    does: 'whether whole seconds (a number or digits) lie within the tolerance of now, either way',
  },
];

/** The developer errors of the package. */
export const WEBHOOK_SIGNATURES_DEV_ERRORS: readonly { pkg: string; keys: readonly string[] }[] = [
  {
    pkg: '@leyyo/webhook-signature',
    keys: [
      'leyyo.webhook.no-secret',
      'leyyo.webhook.invalid-secret',
      'leyyo.webhook.invalid-endpoint-id',
      'leyyo.webhook.sign.empty-id',
      'leyyo.webhook.sign.invalid-timestamp',
      'leyyo.webhook.sign.public-key',
      'leyyo.webhook.unknown-scheme',
    ],
  },
];
