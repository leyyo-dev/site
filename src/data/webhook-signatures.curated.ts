/**
 * The webhook signatures page (`/webhook-signatures/`): `@leyyo/webhook-signature` of
 * leyyo/webhook-mono. Signing a call by the Standard Webhooks spec, checking a call that arrived,
 * replays and repeats, rotating a secret, asymmetric `v2a` signatures with an endpoint id, the
 * keys of the sender (`WEBHOOK_SIGNING_KEYS`, `webhooks.publicKeys()` of `@leyyo/webhook`), the
 * schemes of single providers (`webhookSchemes.verify`) and their HMAC helpers, and the mistakes
 * refused at once.
 * Every example runs offline: the signatures are pure functions of their input, and `nowMs` of
 * `verify` stands for the clock, so the outputs are the same on every run. The examples of the
 * spec (`v1` and `v2a`) are the ones the package's tests check byte for byte.
 * `npm run examples:generate webhook-signatures` (`commands/examples.cjs`) runs them; their
 * outputs go into `webhook-signatures.generated.json`.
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
      'A webhook is a call a service makes to a URL someone else registered, and the receiver must know it came from that service and was not changed on the way. `@leyyo/webhook-signature` signs and checks such calls by the Standard Webhooks spec, the scheme of Svix, Resend, Clerk and others, so a receiver using any library of the spec checks what leyyo sends, and leyyo checks what they send. `webhookSignature.sign({ id, body, secrets, timestampS? })` (`WebhookSignInput`) gives the three headers of the call (`WebhookHeaders`): `webhook-id`, the id of the message, the same on every try so the receiver can drop repeats; `webhook-timestamp`, the Unix seconds of this try (now when `timestampS` is not given); and `webhook-signature`, `v1,` and the base64 HMAC-SHA256 of `{id}.{timestamp}.{body}`. A secret is `whsec_` and base64 bytes: `webhookSignature.createSecret()` makes one of 32 random bytes, shown to the receiver once. Sign exactly the bytes you send: `body` is a string or a `Uint8Array`, and the same text as bytes gives the same signature.',
    examples: [
      {
        id: 'webhook-signatures-sign',
        title: 'The example of the spec, then a call of Velo',
        intro:
          'The secret, id, timestamp and body of the spec’s own example give its signature; a new secret is random, so only its shape is shown.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const specSecret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
out('the example of the spec', webhookSignature.sign({ id: 'msg_p5jXN8AQM9LWM0D4loKWxJek', timestampS: 1614265330, body: '{"test": 2432232314}', secrets: [specSecret] }));

const secret = webhookSignature.createSecret(); // given to the receiver once, when it registers
out('a new secret', { prefix: secret.slice(0, 6), bytes: Buffer.from(secret.slice(6), 'base64').length });

const body = JSON.stringify({ type: 'rentals.rental-ended', timestamp: '2026-11-26T10:00:00Z', data: { rentalId: 'r-1001', minutes: 42 } });
const text = webhookSignature.sign({ id: 'msg_r-1001-ended', timestampS: 1795000000, body, secrets: [specSecret] });
const bytes = webhookSignature.sign({ id: 'msg_r-1001-ended', timestampS: 1795000000, body: new TextEncoder().encode(body), secrets: [specSecret] });
out('a rental that ended', text);
out('the same body as bytes signs the same', bytes['webhook-signature'] === text['webhook-signature']);`,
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
      '`webhookSignature.verify({ body, headers, secrets, toleranceMs?, nowMs? })` (`WebhookVerifyInput`) checks a call that arrived and answers its id and timestamp (`VerifiedWebhook`), or throws; a call that throws is never acted on. The checks run in order, each with an error of its own, all 401 (`UnauthorizedError`): a header missing or empty is `WebhookHeaderAbsentError` (its name in `header`), a timestamp that is no whole number of seconds or lies more than `toleranceMs` before or after now is `WebhookTimestampStaleError` (`timestamp`, `toleranceMs`), and no `v1` entry matching under any of the secrets is `WebhookSignatureInvalidError` (`id`). The signatures are compared in constant time. `headers` is the plain object Node.js gives (`req.headers`, `WebhookHeaderSource`): names in any case, and a header given twice counts by its first value. `body` must be the raw body, the bytes or the text exactly as they arrived: a body parsed and written again with `JSON.stringify` loses its spaces and its key order, and fails. A secret is taken with or without its `whsec_` prefix. `nowMs` stands for the clock, for tests.',
    examples: [
      {
        id: 'webhook-signatures-verify',
        title: 'Velo’s insurer checks the calls it receives',
        intro:
          'The spec’s example as it arrived, then each way a call fails; `nowMs` puts the receiver at the second of the call.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const rawBody = '{"test": 2432232314}'; // the bytes as they arrived
const headers = { 'Webhook-Id': 'msg_p5jXN8AQM9LWM0D4loKWxJek', 'webhook-timestamp': '1614265330', 'WEBHOOK-SIGNATURE': 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=' };
const nowMs = 1614265330_000 + 20_000; // the call arrived 20 seconds after it was signed
const failure = (work: () => unknown): unknown => {
  try {
    return work();
  } catch (e) {
    const error = e as Error & { params: Record<string, unknown> };
    return { error: error.name, message: error.message, params: error.params };
  }
};

out('the call as it arrived', failure(() => webhookSignature.verify({ body: rawBody, headers, secrets: [secret], nowMs })));
out('the body parsed and written again', failure(() => webhookSignature.verify({ body: JSON.stringify(JSON.parse(rawBody)), headers, secrets: [secret], nowMs })));
out('without its id', failure(() => webhookSignature.verify({ body: rawBody, headers: { ...headers, 'Webhook-Id': '' }, secrets: [secret], nowMs })));
out('ten minutes late', failure(() => webhookSignature.verify({ body: rawBody, headers, secrets: [secret], nowMs: nowMs + 600_000 })));
out('another secret', failure(() => webhookSignature.verify({ body: rawBody, headers, secrets: [webhookSignature.createSecret()], nowMs })));`,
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
      'A signature proves who sent a call, not that it is the first time it arrives. Two things keep a receiver from acting twice. The time window: `verify` refuses a timestamp more than `toleranceMs` from now, either way; `WEBHOOK_TOLERANCE_MS` (300000, 5 minutes) is the default, so a call recorded by an attacker cannot be sent again an hour later. The id: a sender tries again until it gets a 2xx, and a call can be sent twice when the sender stops after the call but before it wrote the answer (webhooks are delivered at least once), always with the same `webhook-id` and a new timestamp and signature. The receiver keeps the id it got from `verify` as handled once its work is done, and answers a later call with that id with a 2xx without handling it again. Keep the id longer than the sender retries (hours, not `toleranceMs`: every try has a new timestamp), and where every pod of the receiver sees it. A route of `@leyyo/server` gets all of this from `@VerifyWebhook` of `@leyyo/webhook-receiver` (`/webhook-receivers/#once`): the signature, then the id claimed while the handler runs (a second try meanwhile answers 409), kept 24 hours after it, freed when the handler fails.',
    examples: [
      {
        id: 'webhook-signatures-repeats',
        title: 'A receiver that handles each message once',
        intro:
          'A set stands for the shared cache of the ids; the sender tries the same message again with a new timestamp.',
        kind: 'run',
        logs: false,
        code: `import { WEBHOOK_TOLERANCE_MS, webhookSignature, type WebhookHeaders } from '@leyyo/webhook-signature';

const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const body = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';
const seen = new Set<string>(); // in production: shared by the pods, kept longer than the sender retries
const handled: string[] = [];
const receive = (headers: WebhookHeaders, nowMs: number): string => {
  try {
    const { id } = webhookSignature.verify({ body, headers, secrets: [secret], nowMs });
    if (seen.has(id)) return '200, already handled';
    seen.add(id);
    handled.push(id);
    return '200, handled';
  } catch (e) {
    return '401, ' + (e as Error).name;
  }
};
const at = 1795000000;
const first = webhookSignature.sign({ id: 'msg_r-1001-ended', timestampS: at, body, secrets: [secret] });
const retry = webhookSignature.sign({ id: 'msg_r-1001-ended', timestampS: at + 5, body, secrets: [secret] });

out('the default tolerance', WEBHOOK_TOLERANCE_MS);
out('the first try', receive(first, at * 1000 + 300));
out('the same message tried again', receive(retry, (at + 5) * 1000 + 300));
out('the first call sent again an hour later', receive(first, (at + 3600) * 1000));
out('handled', handled);`,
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
        title: 'Velo rotates the secret of its insurer’s endpoint',
        intro: 'Two secrets made for the example, so the output does not depend on random bytes.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const oldSecret = 'whsec_' + Buffer.alloc(32, 1).toString('base64');
const newSecret = 'whsec_' + Buffer.alloc(32, 2).toString('base64');
const body = '{"type":"rentals.rental-ended","data":{"rentalId":"r-1001"}}';
const at = 1795000000;
const headers = webhookSignature.sign({ id: 'msg_r-1001-ended', timestampS: at, body, secrets: [newSecret, oldSecret] });
const check = (secrets: string[], signature = headers['webhook-signature']): string => {
  try {
    return 'passes: ' + webhookSignature.verify({ body, headers: { ...headers, 'webhook-signature': signature }, secrets, nowMs: at * 1000 }).id;
  } catch (e) {
    return (e as Error).name;
  }
};
out('the header during the rotation', headers['webhook-signature'].split(' '));
out('a receiver with the old secret', check([oldSecret]));
out('a receiver with the new secret', check([newSecret]));
out('a receiver that holds both', check([newSecret, oldSecret]));
out('only entries of other versions', check([oldSecret], 'v1a,AAAA v9,' + headers['webhook-signature'].split(' ')[1]!.slice(3)));`,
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
      'With a shared secret, everyone who can check a call can also sign one. With a key pair the receiver holds only a public key: the sender keeps `whsk_` (the secret key) and gives `whpk_` (the public key) to every receiver. `webhookSignature.createKeyPair()` makes one (`WebhookKeyPair`: the base64 of the 32-byte ed25519 seed and of the 32-byte public key, as in the spec), `publicKeyOf(secretKey)` gives the public key of a secret key. `v2a` is an ed25519 signature of the SHA-256 of `{endpointId}.{id}.{timestamp}.{body}`: the id of the endpoint is signed too but never sent in the call, so one key pair can sign the calls of every endpoint and a call cannot be replayed to another endpoint. A secret key in `secrets` gives a `v2a,` entry next to the `v1,` entries of the secrets, so the same call passes a receiver with the secret and one with the public key. `endpointId` is required with a key on both sides, and may hold no `.`, which would make the signed content ambiguous; the receiver takes it from where it got the public key, never from the call. A secret key may verify too (its public key is derived). `v1a`, the earlier asymmetric version without the endpoint id, is deprecated by the spec and not made; its entries are skipped.',
    examples: [
      {
        id: 'webhook-signatures-asymmetric',
        title: 'The v2a example of the spec',
        intro:
          'ed25519 signatures are deterministic, so the key of the spec gives the spec’s signature; then the same call with a secret too.',
        kind: 'run',
        logs: false,
        code: `import { webhookSignature } from '@leyyo/webhook-signature';

const secretKey = 'whsk_4uKPjji/dhB8w6GW3YYDnIMYvXcdHrvH6lidTr4Z+EY=';
const endpointId = 'ep_2fVZdC8Kx9TR4ZoCqHWt3NnLgRb';
const call = {
  id: 'msg_2KWPBgLlAfxdpx2AI54pPJ85f4W',
  timestampS: 1674087231,
  body: '{"type":"contact.created","timestamp":"2022-11-03T20:26:10.344522Z","data":{"id":"1f81eb52-5198-4599-803e-771906343485"}}',
};
const publicKey = webhookSignature.publicKeyOf(secretKey);
out('the public key of the spec', publicKey);
const headers = webhookSignature.sign({ ...call, secrets: [secretKey], endpointId });
out('the headers', headers);
const check = (secrets: string[], id?: string): string => {
  try {
    return 'passes: ' + webhookSignature.verify({ body: call.body, headers, secrets, ...(id === undefined ? {} : { endpointId: id }), nowMs: call.timestampS * 1000 }).id;
  } catch (e) {
    return (e as Error & { code?: string }).code ?? (e as Error).name;
  }
};
out('the public key and the endpoint id', check([publicKey], endpointId));
out('another endpoint id', check([publicKey], 'ep_other'));
out('no endpoint id', check([publicKey]));
const pair = webhookSignature.createKeyPair();
out('a new key pair', { secretKey: pair.secretKey.slice(0, 5), publicKey: pair.publicKey.slice(0, 5), matches: webhookSignature.publicKeyOf(pair.secretKey) === pair.publicKey });
const both = webhookSignature.sign({ ...call, secrets: ['whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', secretKey], endpointId });
out('a secret and a key on one call', both['webhook-signature'].split(' ').map((e) => e.split(',')[0]));`,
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
        title: 'The public key Velo gives its receivers',
        intro: 'The environment holds the secret key of the spec’s example.',
        kind: 'run',
        logs: false,
        code: `import { webhooks } from '@leyyo/webhook';
import { testKit } from '@leyyo/test';

const app = await testKit.app({
  classes: [],
  config: { WEBHOOK_SIGNING_KEYS: 'whsk_4uKPjji/dhB8w6GW3YYDnIMYvXcdHrvH6lidTr4Z+EY=' }, // the environment of the deploy
});
out('webhooks.publicKeys()', webhooks.publicKeys());
await app.stop();`,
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
      'Stripe, GitHub, Slack and Shopify sign their webhooks with schemes of their own: another header, hex instead of base64, the timestamp somewhere else or nowhere. `webhookSchemes.verify({ scheme, body, headers, secrets, endpointId?, toleranceMs?, nowMs? })` (`WebhookSchemes`, `WebhookSchemeInput`) checks a call of any of them by its `scheme`, a `WebhookScheme` (`WebhookSchemeItems`: `standard`, `stripe`, `github`, `slack`, `shopify`), and answers the id and the signed timestamp the scheme carries (`VerifiedSchemeWebhook`); `standard` is `webhookSignature.verify` itself. Each provider scheme is an HMAC-SHA256 compared in constant time; any of the secrets may match (two during a rotation), and any `v1` of Stripe’s header. The secret of a provider is used as text, exactly as the provider shows it (Stripe’s `whsec_...` included, never decoded as base64). The errors are those of `verify` (all 401): a missing header, a signed timestamp more than `toleranceMs` from now (Stripe and Slack; GitHub and Shopify sign none, so only their id keeps a replay out), no signature that matches. No secret, or only empty ones, is `leyyo.webhook.no-secret`, and a scheme that is not one of these is `leyyo.webhook.unknown-scheme`. A route of `@leyyo/server` takes them with `@VerifyWebhook({ scheme })` of `@leyyo/webhook-receiver` (`/webhook-receivers/#schemes`). For a scheme that is none of these (the payment drivers’: Adyen’s HMAC over fields, Iyzico’s, Paddle’s), `webhookHmac` (`WebhookHmac`) gives the parts. `hmac(algorithm, key, data, encoding)` is the HMAC of `data` (`WebhookHmacAlgorithm`: `sha1`, `sha256`, `sha512`) as `hex` or `base64` text. `isEqual(expected, given)` compares two signatures in constant time, and is `false` for different lengths and for `undefined` (a header that was not sent): never compare a signature with `===`, whose time tells an attacker how many characters were right. `isFresh(timestampS, toleranceMs, nowMs?)` says whether a timestamp, whole seconds as a number or as digits, lies within the tolerance of now, either way; anything else (a fraction, a sign, spaces, hex) is `false`. The drivers of `@leyyo/payment` check their notifications with it.',
    examples: [
      {
        id: 'webhook-signatures-schemes',
        title: 'One call of each scheme, checked',
        intro:
          'The headers are made in the example the way each sender makes them, with secrets of the example; `nowMs` puts the receiver at the second the calls arrive.',
        kind: 'run',
        logs: false,
        code: `import { testTool } from '@leyyo/core/testing';
import { webhookHmac, webhookSchemes, WebhookSchemeItems, webhookSignature, type WebhookScheme } from '@leyyo/webhook-signature';

const nowS = 1795000000; // the second the calls arrive
const body = '{"id":"evt_1","type":"invoice.paid"}'; // the raw body, as it came
const standardSecret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const secret = 'secret_shown_by_the_provider'; // the others: the secret as text
const hmac = (data: string, encoding: 'hex' | 'base64' = 'hex') => webhookHmac.hmac('sha256', secret, data, encoding);

// The headers each sender puts on the call, made here as the sender makes them.
const sent: Record<WebhookScheme, Record<string, string>> = {
  standard: { ...webhookSignature.sign({ id: 'msg_1', timestampS: nowS, body, secrets: [standardSecret] }) },
  stripe: { 'Stripe-Signature': \`t=\${nowS},v1=\${hmac(\`\${nowS}.\${body}\`)}\` },
  github: { 'X-Hub-Signature-256': \`sha256=\${hmac(body)}\`, 'X-GitHub-Delivery': 'd-1' },
  slack: { 'X-Slack-Signature': \`v0=\${hmac(\`v0:\${nowS}:\${body}\`)}\`, 'X-Slack-Request-Timestamp': String(nowS) },
  shopify: { 'X-Shopify-Hmac-Sha256': hmac(body, 'base64'), 'X-Shopify-Webhook-Id': 'w-1' },
};
const check = (scheme: WebhookScheme, rawBody: string, nowMs = nowS * 1000): unknown => {
  try {
    const secrets = [scheme === 'standard' ? standardSecret : secret];
    return webhookSchemes.verify({ scheme, body: rawBody, headers: sent[scheme], secrets, nowMs });
  } catch (e) {
    return (e as Error).name;
  }
};

out('WebhookSchemeItems', WebhookSchemeItems);
out('as sent', Object.fromEntries(WebhookSchemeItems.map((s) => [s, check(s, body)])));
out('a changed body', Object.fromEntries(WebhookSchemeItems.map((s) => [s, check(s, body.replace('evt_1', 'evt_2'))])));
out('ten minutes later', Object.fromEntries(WebhookSchemeItems.map((s) => [s, check(s, body, (nowS + 600) * 1000)])));
out('an unknown scheme', testTool.codeOf(() => webhookSchemes.verify({ scheme: 'paypal' as WebhookScheme, body, headers: {}, secrets: [secret] })));
out('no secret', testTool.codeOf(() => webhookSchemes.verify({ scheme: 'github', body, headers: sent.github, secrets: [''] })));`,
      },
      {
        id: 'webhook-signatures-provider-schemes',
        title: 'A scheme of your own on webhookHmac',
        intro:
          'The check of a driver, in a few lines; the scheme has Stripe’s shape so the parts are familiar.',
        kind: 'run',
        logs: false,
        code: `import { webhookHmac } from '@leyyo/webhook-signature';

const secret = 'whsec_test_velo';
const rawBody = '{"id":"evt_1","type":"payment_intent.succeeded"}';
const t = 1795000000;
const header = 't=' + t + ',v1=' + webhookHmac.hmac('sha256', secret, t + '.' + rawBody, 'hex'); // what the provider sends
const check = (given: string | undefined, nowMs: number): string => {
  const parts = Object.fromEntries((given ?? '').split(',').map((p) => p.split('=') as [string, string]));
  const expected = webhookHmac.hmac('sha256', secret, parts['t'] + '.' + rawBody, 'hex');
  if (!webhookHmac.isEqual(expected, parts['v1'])) return 'invalid'; // also when v1 is missing
  return webhookHmac.isFresh(parts['t'], 300_000, nowMs) ? 'valid' : 'stale';
};
out('the call as it came', check(header, t * 1000 + 2_000));
out('a changed signature', check(header.slice(0, -1) + '0', t * 1000));
out('no header', check(undefined, t * 1000));
out('an hour later', check(header, (t + 3600) * 1000));
out('isFresh of odd timestamps', ['1795000000', ' 1795000000', '1795000000.5', '0x6afc'].map((v) => webhookHmac.isFresh(v, 300_000, t * 1000)));`,
      },
    ],
    nest: 'Each provider’s SDK (`stripe.webhooks.constructEvent`, `@octokit/webhooks`, ...), or an HMAC of `node:crypto` written per provider.',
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
        title: 'Every mistake, by its key',
        intro: 'The secret never appears in an error; only its place in the list does.',
        kind: 'run',
        logs: false,
        code: `import { testTool } from '@leyyo/core/testing';
import { webhookSignature } from '@leyyo/webhook-signature';

const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
const secretKey = 'whsk_4uKPjji/dhB8w6GW3YYDnIMYvXcdHrvH6lidTr4Z+EY=';
const call = { id: 'msg_r-1001-ended', timestampS: 1795000000, body: '{}' };
out('no secret', testTool.codeOf(() => webhookSignature.sign({ ...call, secrets: [] })));
const invalid = testTool.errorOf(() => webhookSignature.sign({ ...call, secrets: [secret, 'not base64!'] })) as { code: string; params: Record<string, unknown> };
out('a secret that is not base64', { code: invalid.code, params: invalid.params });
out('a key of 3 bytes', testTool.codeOf(() => webhookSignature.sign({ ...call, secrets: ['whsk_AAAA'], endpointId: 'ep_1' })));
out('an empty id', testTool.codeOf(() => webhookSignature.sign({ ...call, id: '', secrets: [secret] })));
out('a timestamp with a fraction', testTool.codeOf(() => webhookSignature.sign({ ...call, timestampS: 1795000000.5, secrets: [secret] })));
out('a public key that signs', testTool.codeOf(() => webhookSignature.sign({ ...call, secrets: [webhookSignature.publicKeyOf(secretKey)], endpointId: 'ep_1' })));
out('an endpoint id with a dot', testTool.codeOf(() => webhookSignature.sign({ ...call, secrets: [secretKey], endpointId: 'ep.1' })));`,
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
    does: 'checks a call of `standard`, `stripe`, `github`, `slack` or `shopify` (`WebhookSchemeInput`: `scheme`, `body`, `headers`, `secrets`, `endpointId`, `toleranceMs`, `nowMs`) and answers `VerifiedSchemeWebhook` (`id`, `timestampS`, each when the scheme has it)',
  },
  {
    member: 'WebhookScheme, WebhookSchemeItems',
    does: 'the schemes `webhookSchemes.verify` and `@VerifyWebhook` know: `standard`, `stripe`, `github`, `slack`, `shopify`',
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
