/**
 * The payments page (`/payments/`), in four parts: a hosted checkout, the checks of a
 * request, money in minor units; the life of a payment, idempotency, notifications, a driver and
 * what its provider gets, errors; the providers and what is not verified, a driver of your own.
 * The examples run `PaymentMemory` of `@leyyo/payment/testing`, and `PaymentStripe` pointed at a
 * fake Stripe in the process (`baseUrl`). Each example's code is shown as it is written here and
 * run as it is by `npm run examples:generate payments` (`commands/examples.cjs`); its outputs go
 * into `payments.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const MEMORY_IMPORTS = `import { PaymentHost, payments } from '@leyyo/payment';
import { PaymentMemory } from '@leyyo/payment/testing';
import { testKit } from '@leyyo/test';`;

export const PAYMENTS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'checkout',
    principles: ['secure-by-default'],
    level: 'beginner',
    label: 'A hosted checkout, never a card number',
    summary:
      'An application takes payments through a named connection of `@leyyo/payment`, whatever the provider: Stripe, Adyen, PayPal, iyzico and the other drivers have the same operations, setup, lifecycle, health check, metrics and errors. The platform never takes a card number or a CVC: the customer pays on the provider’s page (`checkout`, which answers the `url` to send them to), or the provider’s browser component makes a token that `create` takes (`paymentMethod`: a Stripe `pm_...`, a Square `cnon:...`). So 3-D Secure, wallets and the card data stay with the provider, and the application stays in the scope of PCI DSS SAQ A. A connection is set up once in `main.ts` (`PaymentStripe.configure(PAYMENT_STRIPE_CONFIG)` reads `PAYMENT_STRIPE_*`) and taken with `@InjectPayment()`. `PaymentMemory` of `@leyyo/payment/testing` has every feature and the life of a real payment, for tests.',
    examples: [
      {
        id: 'payments-checkout',
        title: 'An order paid on the provider’s page',
        intro:
          'The checkout answers where to send the customer; the customer pays; the notification and the payment say so.',
        kind: 'run',
        logs: false,
        code: `import { Injectable } from '@leyyo/core';
import { InjectPayment, PaymentHost, type PaymentBase } from '@leyyo/payment';
import { PaymentMemory } from '@leyyo/payment/testing';
import { testKit } from '@leyyo/test';

@Injectable()
class OrderPayments {
  @InjectPayment() accessor payment!: PaymentBase;

  pay(order: { number: string; totalMinor: number }) {
    return this.payment.checkout({
      amount: { value: order.totalMinor, currency: 'EUR' }, // 10.50 EUR is 1050
      reference: order.number,
      returnUrl: 'https://shop.example/orders/return',
      idempotencyKey: \`order-\${order.number}\`,
    });
  }
}

let memory!: PaymentMemory;
const app = await testKit.app({
  classes: [PaymentHost, OrderPayments],
  setup: () => void (memory = PaymentMemory.create().configure({}).attach()), // main.ts: PaymentStripe.configure(PAYMENT_STRIPE_CONFIG)
});
const checkout = await app.get(OrderPayments).pay({ number: 'R-1001', totalMinor: 1050 });
out('checkout', checkout);
memory.complete(checkout.paymentId!); // the customer paid on the page
const events = await memory.verify(memory.notificationOf(checkout.paymentId!));
out('the notification', events.map(({ occurredAt, ...e }) => e));
const payment = await memory.get(checkout.paymentId!);
out('the payment', { status: payment.status, amount: payment.amount, reference: payment.reference });
await app.stop();`,
      },
    ],
    nest: 'No payment module: each provider’s SDK in a service of its own, with its own amounts, statuses and errors.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'beginner',
    label: 'Checked before anything is sent',
    summary:
      'Every request is checked before a driver gets it, so no invalid request reaches a provider, and fails with `PaymentInvalidError` (400) naming the `field`: an `amount` that is a safe integer above zero in the minor unit (never a fraction), an active ISO 4217 `currency` in upper case, a `reference` of 1 to 64 characters, `items` whose quantities times unit amounts add up to the amount, absolute `https` return and cancel URLs (`http` only for `localhost`) without credentials, at most 50 `metadata` keys, a BCP 47 `locale`, an `idempotency-key` and a `payment-id` of safe characters (an id goes into a path), an `expires-at` in the future, and a `customer` with a real e-mail, an E.164 phone, an IP and an ISO 3166-1 country. A driver refuses what its provider cannot take the same way, before the call.',
    examples: [
      {
        id: 'payments-checks',
        title: 'Six requests that never leave',
        intro: 'Each refused with the field it is about.',
        kind: 'run',
        logs: false,
        code: `${MEMORY_IMPORTS}

const app = await testKit.app({ classes: [PaymentHost], setup: () => void PaymentMemory.create().configure({}).attach() });
const base = { amount: { value: 1050, currency: 'EUR' }, reference: 'R-1', returnUrl: 'https://shop.example/r' };
const tries: Record<string, object> = {
  'a fraction of a cent': { ...base, amount: { value: 10.5, currency: 'EUR' } },
  'a currency in lower case': { ...base, amount: { value: 1050, currency: 'eur' } },
  'a return over http': { ...base, returnUrl: 'http://shop.example/r' },
  'items that do not add up': { ...base, items: [{ name: 'City bike, 1 day', quantity: 2, unitAmount: 500 }] },
  'a key with a space': { ...base, idempotencyKey: 'order R-1' },
  'a customer with no e-mail': { ...base, customer: { email: 'zofia at mail' } },
};
const refused: Record<string, unknown> = {};
for (const [what, request] of Object.entries(tries)) {
  refused[what] = await payments.get().checkout(request as never).then(() => 'sent', (e: Error & { params: Record<string, unknown> }) => ({ error: e.name, field: e.params['field'] }));
}
out('refused', refused);
await app.stop();`,
      },
    ],
    nest: 'The provider refuses after the call, in its own words and its own error classes.',
  },
  {
    id: 'money',
    level: 'beginner',
    label: 'Money in minor units',
    summary:
      "Amounts are integers of the minor unit with an ISO 4217 currency (`{ value: 1050, currency: 'EUR' }` is 10.50 EUR), and nothing is computed in floating point. `paymentCurrencyTool` knows the exponent of every active code (0 for JPY, 2 for EUR, 3 for KWD) and converts between minor units and decimal text. A driver gets the amount with its exponent and its decimal text, and rescales where its provider’s digits differ from ISO 4217 (Stripe keeps ISK with two digits that are always `00`, Adyen’s CLP, PayPal’s HUF); an amount that does not fit the provider is refused.",
    examples: [
      {
        id: 'payments-money',
        title: 'Three exponents, and a rescale',
        intro:
          'The decimal text of minor units, and back, for EUR, JPY and KWD; ISK as Stripe takes it.',
        kind: 'run',
        logs: false,
        code: `import { paymentCurrencyTool } from '@leyyo/payment';

out('exponents', Object.fromEntries(['EUR', 'JPY', 'KWD', 'TRY', 'XYZ'].map((c) => [c, paymentCurrencyTool.findExponent(c) ?? 'not a currency'])));
out('to decimal', { eur: paymentCurrencyTool.toDecimal(1050, 'EUR'), jpy: paymentCurrencyTool.toDecimal(1050, 'JPY'), kwd: paymentCurrencyTool.toDecimal(1050, 'KWD') });
out('to minor', { eur: paymentCurrencyTool.toMinor('10.5', 'EUR'), kwd: paymentCurrencyTool.toMinor('1.25', 'KWD') });
out('ISK 5 as Stripe takes it', paymentCurrencyTool.rescale(5, 0, 2));`,
      },
    ],
    nest: 'Amounts as numbers, often floats; the minor unit of each currency is known by the code that calls.',
  },
  {
    id: 'life',
    level: 'expert',
    label: 'The life of a payment',
    summary:
      "A payment made with a token (`create` with `paymentMethod`) succeeds at once, or stays `authorized` with `capture: 'manual'` until `capture` takes the money, all or a part; `cancel` voids an authorized payment; `refund` gives money back, all that is left or a part, several times. `PaymentStatus` is one of `requires-action` (with an `action`: `redirect` to a `url`, or `client` with a `token` for the provider’s component), `pending`, `authorized`, `succeeded`, `canceled`, `expired`, `failed`, `refunded`, `partially-refunded`; a refund is `pending`, `succeeded`, `failed` or `canceled`. Every driver maps its provider’s statuses and keeps the original in `providerStatus`. `payment.features` lists what a driver can do (`checkout`, `create`, `get`, `capture`, `partial-capture`, `cancel`, `refund`, `partial-refund`, `verify`); an operation outside them fails with `PaymentUnsupportedError` (501) before any call.",
    examples: [
      {
        id: 'payments-life',
        title: 'Authorized, captured in part, refunded in two steps',
        intro: 'A manual capture of 30 EUR: 25 taken, then 10 and 15 given back.',
        kind: 'run',
        logs: false,
        code: `${MEMORY_IMPORTS}

const app = await testKit.app({ classes: [PaymentHost], setup: () => void PaymentMemory.create().configure({}).attach() });
const payment = payments.get();
out('features', payment.features);
const made = await payment.create({ amount: { value: 3000, currency: 'EUR' }, reference: 'R-2001', paymentMethod: 'pm_card_visa', capture: 'manual' });
out('created', { status: made.status, amount: made.amount });
const captured = await payment.capture({ paymentId: made.id, amount: { value: 2500, currency: 'EUR' } });
out('captured 25.00', { status: captured.status, captured: captured.capturedAmount });
const first = await payment.refund({ paymentId: made.id, amount: { value: 1000, currency: 'EUR' }, reason: 'late return' });
out('refunded 10.00', { refund: first.status, payment: (await payment.get(made.id)).status });
await payment.refund({ paymentId: made.id });
out('refunded the rest', (await payment.get(made.id)).status);
out('refund more than is left', await payment.refund({ paymentId: made.id, amount: { value: 100, currency: 'EUR' } }).then(() => 'refunded', (e: Error) => e.name));
await app.stop();`,
      },
    ],
    nest: 'Each provider’s states and calls, one integration at a time.',
  },
  {
    id: 'idempotency',
    principles: ['retry-backoff'],
    level: 'expert',
    label: 'Idempotency keys',
    summary:
      'Every operation that changes something (`create`, `checkout`, `capture`, `cancel`, `refund`) carries an idempotency key: the given `idempotencyKey`, else a new UUID. The driver sends it the way its provider takes it (`Idempotency-Key`, `PayPal-Request-Id`, `X-Idempotency-Key`, a body field), and the provider answers the first result again for the same request, or refuses the same key with another request (`PaymentConflictError`). A failed call’s error carries its key in `params.idempotencyKey`: after a `PaymentTimeoutError` the provider may have charged the card, so the call is repeated with that key, never with a new one. No driver retries on its own.',
    examples: [
      {
        id: 'payments-idempotency',
        title: 'A double click, and a key reused for another amount',
        intro:
          'The same key and request answer the first payment; the same key with another amount is a conflict.',
        kind: 'run',
        logs: false,
        code: `${MEMORY_IMPORTS}

const app = await testKit.app({ classes: [PaymentHost], setup: () => void PaymentMemory.create().configure({}).attach() });
const payment = payments.get();
const request = { amount: { value: 1200, currency: 'EUR' }, reference: 'R-3001', paymentMethod: 'pm_card_visa', idempotencyKey: 'order-R-3001' };
const first = await payment.create(request);
const again = await payment.create(request); // the customer clicked twice
out('the same payment', { first: first.id, again: again.id, same: first.id === again.id });
const other = await payment.create({ ...request, amount: { value: 1500, currency: 'EUR' } }).then(() => 'created', (e: Error & { params: Record<string, unknown> }) => ({ error: e.name, idempotencyKey: e.params['idempotencyKey'] }));
out('the key with another amount', other);
await app.stop();`,
      },
    ],
    nest: 'Idempotency keys are each SDK’s option, sent when the caller remembers to.',
  },
  {
    id: 'notifications',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'Notifications, verified',
    summary:
      "`verify({ headers, body })` takes a notification exactly as it came, the raw body before any JSON parsing, and answers its `PaymentEvent`s, or fails with `PaymentSignatureError` (401). The driver checks the provider’s signature (an HMAC compared in constant time with `webhookHmac.isEqual` of `@leyyo/webhook-signature`, its timestamp within `webhookToleranceMs`, 5 minutes) or asks the provider where it signs nothing (Mollie’s classic webhooks, PayPal’s verification API); nothing of a notification is trusted before that. An event has the provider’s `type`, the ids it carries (`paymentId`, `refundId`, `checkoutId`) and the `status`, `amount` and `reference` when it tells them; events may come twice, so one whose `id` was seen is dropped. A route of `@leyyo/server` takes them with `@PaymentWebhook(connection?)` of `@leyyo/payment-http` (the connection by its name in `payments`, `main` without one): it hands the raw body of the call (`HttpRequest.rawBody`, the bytes as they came) and its headers to the driver’s `verify` before the other checks and the input pipeline, so a forged or changed notification never reaches a validator or the handler (`PaymentSignatureError`, 401; a call without raw bytes, not over HTTP or a multipart form, is refused the same way). The handler reads the events with `ctx.get(PAYMENT_EVENTS)` and acts on each `id` once. A provider that takes one answer only, the `notificationAnswer` of its driver (PayTR’s plain text `OK`, without which the order stays in progress), gets it after the handler ran, whatever the handler returned; such a route declares `@Output('string')`, the others answer as they say (`@Status(204)`). The decorator is the route’s security (tag `security`, FQN `leyyo.payment.http.PaymentWebhook`); on an application that secures every route, put `@Public()` of `@leyyo/security` next to it. Signed webhooks of senders that are not payment providers are taken by `@VerifyWebhook` (`/webhook-receivers/#verify`).",
    examples: [
      {
        id: 'payments-notifications',
        title: 'A Stripe notification, signed and tampered with',
        intro:
          'A real `Stripe-Signature` made with the endpoint’s secret: verified, then refused once a byte of the body changes.',
        kind: 'run',
        logs: false,
        code: `import { createHmac } from 'node:crypto';
import { PaymentHost, payments } from '@leyyo/payment';
import { PaymentStripe } from '@leyyo/payment-stripe';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

const webhookSecret = 'whsec_test_velo';
const app = await testKit.app({
  classes: [PaymentHost],
  setup: () => {
    FetchProvider.create().attach();
    PaymentStripe.configure({ secretKey: 'sk_test_velo', webhookSecret }).attach();
  },
});
const body = JSON.stringify({
  id: 'evt_1Q', type: 'payment_intent.succeeded', created: Math.floor(Date.now() / 1000),
  data: { object: { id: 'pi_3Q', object: 'payment_intent', status: 'succeeded', amount: 1050, currency: 'eur', metadata: { reference: 'R-1001' } } },
});
const t = Math.floor(Date.now() / 1000);
const signature = \`t=\${t},v1=\${createHmac('sha256', webhookSecret).update(\`\${t}.\${body}\`).digest('hex')}\`;
out('verified', (await payments.get().verify({ headers: { 'stripe-signature': signature }, body })).map(({ occurredAt, ...e }) => e));
const tampered = body.replace('1050', '1');
out('tampered', await payments.get().verify({ headers: { 'stripe-signature': signature }, body: tampered }).then(() => 'verified', (e: Error) => e.name));
await app.stop();`,
      },
      {
        id: 'payments-webhook-route',
        title: 'The routes that take the notifications',
        intro:
          'The memory connection signs its notifications as a provider does; PayTR’s callback form is hashed with the store’s key and salt. Each call is sent with `app.inject` with the bytes of the body as they came (`rawBody`).',
        kind: 'run',
        logs: false,
        code: `import { createHmac } from 'node:crypto';
import { defineNamespace, Fqn, Input, Output, type HandlerContext } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { PaymentHost, type PaymentEvent } from '@leyyo/payment';
import { PaymentMemory } from '@leyyo/payment/testing';
import { PAYMENT_EVENTS, PaymentWebhook } from '@leyyo/payment-http';
import { PaymentPaytr } from '@leyyo/payment-paytr';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('shop.payments');
const PAYTR = { merchantId: '100001', merchantKey: 'velo-key', merchantSalt: 'velo-salt' }; // from config in production
const seen: string[] = [];
const describe = (events: readonly PaymentEvent[]) => events.map((e) => \`\${e.type} \${e.paymentId} \${e.status}\`);

@HttpApi('/payments')
class PaymentNotificationApi {
  @Post('/notifications')
  @PaymentWebhook() // the main connection
  @Input('unknown') @Output('undefined') @Status(204)
  main(_input: unknown, ctx?: HandlerContext): Promise<void> {
    seen.push(...describe(ctx?.get(PAYMENT_EVENTS) ?? [])); // act on each event.id once
    return Promise.resolve();
  }

  @Post('/paytr/notifications')
  @PaymentWebhook('paytr')
  @Input('unknown') @Output('string') @Status(200)
  paytr(_input: unknown, ctx?: HandlerContext): Promise<string> {
    seen.push(...describe(ctx?.get(PAYMENT_EVENTS) ?? []));
    return Promise.resolve('ignored'); // PayTR gets its OK whatever this is
  }
}

@Fqn(FQN)
@Controller()
class PaymentNotificationController extends PaymentNotificationApi {}

let memory!: PaymentMemory;
const app = await testKit.app({
  classes: [PaymentHost, PaymentNotificationController, HttpServerHost],
  setup: () => {
    memory = PaymentMemory.create().configure({}).attach();
    PaymentPaytr.create('paytr').configure(PAYTR).attach();
  },
});
const answerOf = (a: { status: number; body: unknown }) =>
  a.status < 300 ? \`\${a.status} \${a.body === undefined ? '' : String(a.body)}\`.trim() : \`\${a.status} \${(a.body as { name: string }).name}\`;

const paid = await memory.create({ amount: { value: 1050, currency: 'EUR' }, paymentMethod: 'memory-card', reference: 'R-1001' });
const { headers, body } = memory.notificationOf(paid.id) as { headers: Record<string, string>; body: string };
out('a signed notification', answerOf(await app.inject({ method: 'POST', path: '/payments/notifications', headers, rawBody: body })));
out('a byte of it changed', answerOf(await app.inject({ method: 'POST', path: '/payments/notifications', headers, rawBody: body.replace('1050', '1') })));

// PayTR's callback: a form, its hash the base64 HMAC of merchant_oid, salt, status and total.
const callback = (oid: string, key = PAYTR.merchantKey) => new URLSearchParams({
  merchant_oid: oid, status: 'success', total_amount: '1050', payment_type: 'card', currency: 'TL', payment_amount: '1050', test_mode: '1',
  hash: createHmac('sha256', key).update(\`\${oid}\${PAYTR.merchantSalt}success1050\`).digest('base64'),
}).toString();
const form = { 'content-type': 'application/x-www-form-urlencoded' };
const ok = await app.inject({ method: 'POST', path: '/payments/paytr/notifications', headers: form, rawBody: callback('R1002') });
out('PayTR', { answer: answerOf(ok), contentType: ok.contentType });
out('PayTR, hashed with another key', answerOf(await app.inject({ method: 'POST', path: '/payments/paytr/notifications', headers: form, rawBody: callback('R1003', 'other-key') })));
out('the handlers saw', seen);
await app.stop();`,
      },
    ],
    nest: '`stripe.webhooks.constructEvent` per provider, with the raw body kept by a middleware written for it.',
  },
  {
    id: 'drivers',
    level: 'expert',
    label: 'A driver, and what its provider gets',
    summary:
      'Fifteen drivers share the base and differ in how they speak to their provider; most go through `HttpClient` of `@leyyo/http` without the provider’s SDK (the application attaches an http-client provider), Amazon Pay and WeChat Pay sign their requests (RSASSA-PSS, SHA256withRSA). Each turns the same request into its provider’s call: Stripe a form-encoded Checkout Session with one line per item, the reference as `client_reference_id`, the amount in its digits and the idempotency key as a header. `baseUrl` points a driver at a proxy or a fake, as here.',
    examples: [
      {
        id: 'payments-drivers',
        title: 'A checkout and a declined card, through a fake Stripe',
        intro:
          'The request Stripe got for a checkout of two items, and its decline of a card as a caller of the service gets it (the fake’s address and the duration left out).',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { toErrorResult } from '@leyyo/core';
import { PaymentHost, payments } from '@leyyo/payment';
import { PaymentStripe } from '@leyyo/payment-stripe';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test';

const got: { path: string; key?: string; form: Record<string, string> }[] = [];
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    got.push({ path: \`\${req.method} \${req.url}\`, key: req.headers['idempotency-key'] as string | undefined, form: Object.fromEntries(new URLSearchParams(raw)) });
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/checkout/sessions') return void res.end(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1', payment_intent: null, status: 'open', expires_at: 1767225600 }));
    res.statusCode = 402;
    res.end(JSON.stringify({ error: { type: 'card_error', code: 'card_declined', decline_code: 'insufficient_funds', message: 'Your card has insufficient funds.' } }));
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;

const app = await testKit.app({
  classes: [PaymentHost],
  setup: () => {
    FetchProvider.create().attach();
    PaymentStripe.configure({ secretKey: 'sk_test_velo', baseUrl }).attach();
  },
});
const checkout = await payments.get().checkout({
  amount: { value: 3500, currency: 'EUR' }, reference: 'R-4001', returnUrl: 'https://shop.example/r', idempotencyKey: 'order-R-4001',
  items: [{ name: 'City bike, 1 day', quantity: 2, unitAmount: 1000 }, { name: 'Helmet', quantity: 1, unitAmount: 1500 }],
});
out('checkout', checkout);
out('what Stripe got', got[0]);
const declined = await payments.get().create({ amount: { value: 1050, currency: 'EUR' }, reference: 'R-4002', paymentMethod: 'pm_card_chargeDeclined', idempotencyKey: 'order-R-4002' }).then(() => undefined, (e: unknown) => e);
const answer = toErrorResult(declined);
if (!answer.ok) {
  const { time, ...body } = answer.body;
  out('a declined card, as a caller of the service gets it', { status: answer.status, body: { ...body, params: { ...body.params, url: String(body.params['url']).replace(baseUrl, '<stripe>'), durationMs: '<ms>' } } });
}
await app.stop();
fake.close();`,
      },
    ],
    nest: 'One SDK per provider; a decline is `Stripe.errors.StripeCardError` here and another class elsewhere.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'expert',
    label: 'Errors, optional connections, health and metrics',
    summary:
      "One class per kind, none carrying a code: `PaymentInvalidError` (400, before anything is sent), `PaymentSignatureError` (401, a notification that cannot be verified), `PaymentDeclinedError` (402, by the issuer or the provider), `PaymentNotFoundError` (404), `PaymentConflictError` (409, a key reused with another request, a call in flight), `PaymentRejectedError` (422, the payment’s state or the provider’s rules), `PaymentQuotaError` (429), `PaymentAuthenticationError` (refused credentials: a problem of the setup), `PaymentUnsupportedError` (501), `PaymentProviderError` (502), `PaymentUnavailableError` (503, the only one that marks a connection down) and `PaymentTimeoutError` (504, the work may have been done). Connections are named (`PaymentStripe.named('eu')` reads `PAYMENT_STRIPE_EU_*`), opened and closed by `PaymentHost`, `.optional()` lets the application start without one; each has a health check `payment-<name>`, and `payment_operations_total{connection, op, outcome}` and `payment_operation_duration_seconds` count every operation, never by an amount, a currency, an id or a customer. `payments.hook(...)` hears connections open and close.",
    examples: [],
    nest: 'Each SDK throws its own errors; health checks and metrics are written per project.',
  },
  {
    id: 'providers',
    level: 'guru',
    label: 'The providers, and what is not verified',
    summary:
      'Global (Stripe, Adyen, PayPal, Checkout.com, Mollie, Square, Braintree, Paddle, Amazon Pay), regional (Razorpay in India, Mercado Pago in Latin America, WeChat Pay in China) and Turkish (iyzico, PayTR, Craftgate). The scope is one-off payments and hosted checkout: subscriptions and billing, payouts, marketplaces and split payments, disputes and saved cards are later phases, each an area of its own; the banks’ virtual POS of Turkey stay out as long as they post card data from the merchant. Every driver has passed `paymentSuite` against a fake of its provider; the runs on sandbox accounts, and what the fakes could only guess (Adyen’s session answer and conflict code, Square’s decline status, PayPal’s issue names, Braintree’s decline codes, iyzico’s signature of an answer with a missing field, Amazon Pay’s sandbox, WeChat Pay’s error codes), are still to do.',
    examples: [
      {
        id: 'payments-constants',
        title: 'The literals, defaults, addresses and versions the packages export',
        intro:
          'The base’s value lists and defaults, then each driver’s production and sandbox addresses and the API versions it pins.',
        kind: 'run',
        logs: false,
        code: `import { PAYMENT_CALL_TIMEOUT_MS, PAYMENT_DEFAULT_NAME, PAYMENT_WEBHOOK_TOLERANCE_MS, PaymentActionKindItems, PaymentCaptureModeItems, PaymentFeatureItems, PaymentRefundStatusItems, PaymentStatusItems } from '@leyyo/payment';
import { PAYMENT_STRIPE_BASE_URL } from '@leyyo/payment-stripe';
import { PAYMENT_ADYEN_API_VERSION, PAYMENT_ADYEN_TEST_URL } from '@leyyo/payment-adyen';
import { PAYMENT_PAYPAL_BASE_URL, PAYMENT_PAYPAL_SANDBOX_URL } from '@leyyo/payment-paypal';
import { PAYMENT_MOLLIE_BASE_URL } from '@leyyo/payment-mollie';
import { PAYMENT_SQUARE_API_VERSION, PAYMENT_SQUARE_BASE_URL, PAYMENT_SQUARE_SANDBOX_URL } from '@leyyo/payment-square';
import { PAYMENT_BRAINTREE_BASE_URL, PAYMENT_BRAINTREE_SANDBOX_URL, PAYMENT_BRAINTREE_VERSION } from '@leyyo/payment-braintree';
import { PAYMENT_RAZORPAY_BASE_URL } from '@leyyo/payment-razorpay';
import { PAYMENT_MERCADOPAGO_BASE_URL } from '@leyyo/payment-mercadopago';
import { PAYMENT_PAYTR_BASE_URL } from '@leyyo/payment-paytr';
import { PAYMENT_CRAFTGATE_BASE_URL, PAYMENT_CRAFTGATE_SANDBOX_BASE_URL } from '@leyyo/payment-craftgate';
import { PAYMENT_PADDLE_BASE_URL, PAYMENT_PADDLE_SANDBOX_URL } from '@leyyo/payment-paddle';
import { PAYMENT_IYZICO_BASE_URL, PAYMENT_IYZICO_SANDBOX_BASE_URL } from '@leyyo/payment-iyzico';
import { PAYMENT_AMAZONPAY_ALGORITHM, PAYMENT_AMAZONPAY_HOSTS } from '@leyyo/payment-amazonpay';
import { PAYMENT_WECHATPAY_BASE_URL, PAYMENT_WECHATPAY_SCHEME } from '@leyyo/payment-wechatpay';

out('the base', {
  defaultConnection: PAYMENT_DEFAULT_NAME, callTimeoutMs: PAYMENT_CALL_TIMEOUT_MS, webhookToleranceMs: PAYMENT_WEBHOOK_TOLERANCE_MS,
  statuses: PaymentStatusItems, refundStatuses: PaymentRefundStatusItems, actions: PaymentActionKindItems, captureModes: PaymentCaptureModeItems, features: PaymentFeatureItems,
});
out('addresses: production and sandbox', {
  stripe: PAYMENT_STRIPE_BASE_URL, adyenTest: PAYMENT_ADYEN_TEST_URL, paypal: [PAYMENT_PAYPAL_BASE_URL, PAYMENT_PAYPAL_SANDBOX_URL], mollie: PAYMENT_MOLLIE_BASE_URL,
  square: [PAYMENT_SQUARE_BASE_URL, PAYMENT_SQUARE_SANDBOX_URL], braintree: [PAYMENT_BRAINTREE_BASE_URL, PAYMENT_BRAINTREE_SANDBOX_URL], razorpay: PAYMENT_RAZORPAY_BASE_URL,
  mercadopago: PAYMENT_MERCADOPAGO_BASE_URL, paytr: PAYMENT_PAYTR_BASE_URL, craftgate: [PAYMENT_CRAFTGATE_BASE_URL, PAYMENT_CRAFTGATE_SANDBOX_BASE_URL],
  paddle: [PAYMENT_PADDLE_BASE_URL, PAYMENT_PADDLE_SANDBOX_URL], iyzico: [PAYMENT_IYZICO_BASE_URL, PAYMENT_IYZICO_SANDBOX_BASE_URL], amazonpay: PAYMENT_AMAZONPAY_HOSTS, wechatpay: PAYMENT_WECHATPAY_BASE_URL,
});
out('versions and signatures', { adyen: PAYMENT_ADYEN_API_VERSION, square: PAYMENT_SQUARE_API_VERSION, braintree: PAYMENT_BRAINTREE_VERSION, amazonpay: PAYMENT_AMAZONPAY_ALGORITHM, wechatpay: PAYMENT_WECHATPAY_SCHEME });`,
      },
    ],
    nest: 'Each provider’s SDK, its own sandbox and its own notification format.',
  },
  {
    id: 'own-driver',
    level: 'guru',
    label: 'A driver of your own',
    summary:
      'A driver extends `PaymentBase` and implements the operations its provider has, listing them in `features`, with `errorClassOf(e)` mapping its provider’s codes first and `classOfStatus(status)` after. It gets every request checked and in its wire form (the amount with its exponent and decimal text, the items always there, the idempotency key), refuses what its provider cannot take before the call, and checks signatures with `webhookHmac` of `@leyyo/webhook-signature` (`hmac`, `isEqual` in constant time, `isFresh` for a timestamp), as every driver does since 0.1.9 (`/webhook-signatures/#provider-schemes`). `paymentWebhookTool` and its types `PaymentWebhookTool` and `PaymentHmacAlgorithm` are removed in 0.1.12; 0.1.9 still exports them as deprecated aliases of `webhookHmac`, `WebhookHmac` and `WebhookHmacAlgorithm`. `paymentSuite` of `@leyyo/payment/testing/suite` is the behaviour every driver passes against a fake of its provider: the checks, the statuses, refunds and captures, idempotency, a notification and a tampered one.',
    examples: [],
    nest: 'A service around the provider’s SDK.',
  },
];

/** The drivers of the payment area. */
export const PAYMENTS_DRIVERS: readonly {
  pkg: string;
  cls: string;
  config: string;
  speaks: string;
}[] = [
  {
    pkg: '@leyyo/payment-stripe',
    cls: 'PaymentStripe',
    config: 'PAYMENT_STRIPE_CONFIG',
    speaks: 'PaymentIntents, Checkout Sessions, Refunds, `Stripe-Signature`',
  },
  {
    pkg: '@leyyo/payment-adyen',
    cls: 'PaymentAdyen',
    config: 'PAYMENT_ADYEN_CONFIG',
    speaks: 'Checkout API v72 sessions, payments, captures, refunds, HMAC notifications',
  },
  {
    pkg: '@leyyo/payment-paypal',
    cls: 'PaymentPaypal',
    config: 'PAYMENT_PAYPAL_CONFIG',
    speaks: 'Orders v2 with an OAuth token, captures, voids, refunds, verified webhooks',
  },
  {
    pkg: '@leyyo/payment-checkoutcom',
    cls: 'PaymentCheckoutcom',
    config: 'PAYMENT_CHECKOUTCOM_CONFIG',
    speaks:
      'Payments, the Hosted Payments Page, `Cko-Signature`; the current or the previous platform (`PaymentCheckoutcomPlatform`)',
  },
  {
    pkg: '@leyyo/payment-mollie',
    cls: 'PaymentMollie',
    config: 'PAYMENT_MOLLIE_CONFIG',
    speaks: 'Payments API v2, its hosted checkout, captures, refunds, webhooks',
  },
  {
    pkg: '@leyyo/payment-square',
    cls: 'PaymentSquare',
    config: 'PAYMENT_SQUARE_CONFIG',
    speaks: 'Payments, payment links, refunds, HMAC webhooks',
  },
  {
    pkg: '@leyyo/payment-braintree',
    cls: 'PaymentBraintree',
    config: 'PAYMENT_BRAINTREE_CONFIG',
    speaks: 'the GraphQL API for charges, captures, voids, refunds',
  },
  {
    pkg: '@leyyo/payment-razorpay',
    cls: 'PaymentRazorpay',
    config: 'PAYMENT_RAZORPAY_CONFIG',
    speaks: 'Payment Links, payments, captures, refunds, signed webhooks',
  },
  {
    pkg: '@leyyo/payment-mercadopago',
    cls: 'PaymentMercadopago',
    config: 'PAYMENT_MERCADOPAGO_CONFIG',
    speaks: 'Checkout Pro preferences, payments, refunds, `x-signature`',
  },
  {
    pkg: '@leyyo/payment-paytr',
    cls: 'PaymentPaytr',
    config: 'PAYMENT_PAYTR_CONFIG',
    speaks: 'the iFrame API, status queries, refunds, hashed callbacks',
  },
  {
    pkg: '@leyyo/payment-craftgate',
    cls: 'PaymentCraftgate',
    config: 'PAYMENT_CRAFTGATE_CONFIG',
    speaks: 'the checkout form, stored-card payments, post-auth, refunds, signed webhooks',
  },
  {
    pkg: '@leyyo/payment-paddle',
    cls: 'PaymentPaddle',
    config: 'PAYMENT_PADDLE_CONFIG',
    speaks: 'one-off Billing transactions with Paddle Checkout, adjustments, `Paddle-Signature`',
  },
  {
    pkg: '@leyyo/payment-iyzico',
    cls: 'PaymentIyzico',
    config: 'PAYMENT_IYZICO_CONFIG',
    speaks:
      'the Checkout Form, payment details, cancels, refunds v2, `X-IYZ-SIGNATURE-V3`; requests and answers signed by `paymentIyzicoSigner` (`PaymentIyzicoSigner`, `PaymentIyzicoCredentials`), basket item types (`PaymentIyzicoItemType`)',
  },
  {
    pkg: '@leyyo/payment-amazonpay',
    cls: 'PaymentAmazonpay',
    config: 'PAYMENT_AMAZONPAY_CONFIG',
    speaks:
      'API v2 Checkout Sessions, charges, captures, refunds; requests signed by `paymentAmazonpaySigner` (`PaymentAmazonpaySigner`, RSASSA-PSS over a `PaymentAmazonpayCanonical` request, `PaymentAmazonpayCredentials`), a region (`PaymentAmazonpayRegion`)',
  },
  {
    pkg: '@leyyo/payment-wechatpay',
    cls: 'PaymentWechatpay',
    config: 'PAYMENT_WECHATPAY_CONFIG',
    speaks:
      'API v3 Native and H5 orders (`PaymentWechatpayMode`), closes, refunds; requests signed and notifications verified by `paymentWechatpaySigner` (`PaymentWechatpaySigner`, `PaymentWechatpayCredentials`, `PaymentWechatpaySigned`), encrypted resources decrypted (`PaymentWechatpayResource`)',
  },
];

/** The types of the payment area. */
export const PAYMENTS_TYPES: readonly { name: string; is: string }[] = [
  {
    name: 'PaymentCheckoutRequest',
    is: 'what `checkout` takes: `amount` (`PaymentAmount`), `reference`, `returnUrl`, `cancelUrl`, `items` (`PaymentItem`), `customer` (`PaymentCustomer`, its `PaymentAddress`), `metadata`, `locale`, `expiresAt`, `capture` (`PaymentCaptureMode`), `idempotencyKey` (`PaymentIdempotent`); answers `PaymentCheckout` (`id`, `url`, `paymentId`, `expiresAt`)',
  },
  {
    name: 'PaymentCreateRequest',
    is: 'what `create` takes: the same with `paymentMethod`, the provider’s token; answers a `PaymentOrder`',
  },
  {
    name: 'PaymentOrder',
    is: 'a payment: `id`, `status` (`PaymentStatus`), `amount`, `capturedAmount`, `refundedAmount`, `reference`, `action` (`PaymentAction`, its `PaymentActionKind`), `providerStatus`',
  },
  {
    name: 'PaymentCaptureRequest',
    is: '`{ paymentId, amount? }` of `capture`; `PaymentCancelRequest` `{ paymentId }` of `cancel`',
  },
  {
    name: 'PaymentRefundRequest',
    is: '`{ paymentId, amount?, reason?, reference? }` of `refund`; answers a `PaymentRefund` (`id`, `status`: `PaymentRefundStatus`, `amount`)',
  },
  {
    name: 'PaymentNotification',
    is: '`{ headers, body }` of `verify`, the body raw; answers `PaymentEvent`s',
  },
  {
    name: 'WireCreate',
    is: 'what a driver gets: `WireCreate`, `WireCheckout`, `WireCapture`, `WireCancel`, `WireRefund`, `WireNotification`, the amount as a `WireAmount` (`value`, `currency`, `exponent`, `decimal`), the items as `WireItem`s, an order as `WireOrder`',
  },
  {
    name: 'PaymentFeature',
    is: 'what a driver can do, in `features`; `PaymentOperation` the operation of a metric and an error',
  },
  {
    name: 'PaymentOptions',
    is: 'the options every driver shares: `callTimeoutMs`, `connectTimeoutMs`, `webhookToleranceMs`; `PaymentSettings` their defaults',
  },
  {
    name: 'PaymentCurrencyTool',
    is: 'the type of `paymentCurrencyTool`: `findExponent`, `toDecimal`, `toMinor`, `rescale`',
  },
  {
    name: 'PaymentSetup',
    is: 'what `PaymentX.configure(...)` answers: `.named(name)`, `.optional()`, `.hook(...)`, `.attach()`; one per driver',
  },
  { name: 'PaymentPool', is: '`payments`: `get(name?)`, `get(Class, name?)`, `hook(...)`' },
  { name: 'PaymentHook', is: '`opened`, `closed` of a connection' },
  {
    name: 'PaymentMetrics',
    is: 'the type of `paymentMetrics`; `PaymentOutcome` its `outcome` label',
  },
  { name: 'PaymentErrorClass', is: 'the classes `errorClassOf` of a driver answers' },
];

/** The members of `@leyyo/payment-http`, the route of notifications. */
export const PAYMENTS_HTTP_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: '@PaymentWebhook(connection?)',
    does: 'the decorator of a route of `@leyyo/server`: the raw body and the headers through `verify` of the connection (`main` without a name) before the other checks, then the handler, then the driver’s `notificationAnswer` when it has one; tag `security`, FQN `leyyo.payment.http.PaymentWebhook`',
  },
  {
    member: 'PAYMENT_EVENTS',
    does: 'the token of the verified `PaymentEvent`s of the call: `ctx.get(PAYMENT_EVENTS)` in the handler',
  },
  {
    member: 'notificationAnswer',
    does: 'of a driver (`PaymentBase`): the `{ contentType, body }` its provider requires as the answer, sent whatever the handler returned; PayTR’s `text/plain` `OK`, `undefined` for the others',
  },
];
