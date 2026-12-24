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

export const PAYMENTS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'checkout',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'A hosted checkout, never a card number',
    summary:
      'An application takes payments through a named connection of `@leyyo/payment`, whatever the provider: Stripe, Adyen, PayPal, iyzico and the other drivers have the same operations, setup, lifecycle, health check, metrics and errors. The platform never takes a card number or a CVC: the customer pays on the provider’s page (`checkout`, which answers the `url` to send them to), or the provider’s browser component makes a token that `create` takes (`paymentMethod`: a Stripe `pm_...`, a Square `cnon:...`; `paymentMethodType` beside it gives the kind of the method where a provider wants it, Mercado Pago’s `visa`, since 0.1.13). So 3-D Secure, wallets and the card data stay with the provider, and the application stays in the scope of PCI DSS SAQ A. A connection is set up once in `main.ts` (`PaymentStripe.configure(PAYMENT_STRIPE_CONFIG)` reads `PAYMENT_STRIPE_*`) and taken with `@InjectPayment()`. `PaymentMemory` of `@leyyo/payment/testing` has every feature and the life of a real payment, for tests. Why one API: Velo takes Turkish cards through iyzico and the rest through Stripe, side by side as two named connections, and the order service is the same code for both. What a driver cannot hide is what its provider does not have: PayPal, Razorpay, Paddle and PayTR take payments only on their own pages (no `create`), Adyen’s Checkout API cannot read a payment back (no `get`); `features` says so, and an operation outside it fails before the call. A wrong key is found where it can be: Stripe’s driver refuses a key that is no secret or restricted key (`pk_...` belongs to the browser) as the connection opens, and makes no call, since a restricted key may read nothing but what it changes.',
    examples: [
      {
        id: 'payments-checkout',
        title: 'Take the payment of an order on the provider’s page',
        intro:
          'Velo’s lawyer asked one question before launch: “do we ever see a card number?” With a hosted checkout the answer is no. The order service asks for a checkout and sends the rider to its `url`; once they paid there, the payment says so. `main.ts` attaches Stripe in production; a memory connection stands in for it here.',
        kind: 'run',
        logs: false,
        code: `import { container, Injectable } from '@leyyo/core';
import { InjectPayment, payments, type PaymentBase } from '@leyyo/payment';
import { PaymentHost } from '@leyyo/payment'; // hide
import { PaymentMemory } from '@leyyo/payment/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

const memory = PaymentMemory.create().configure({}).attach(); // hide

// src/orders/order-payments.service.ts
@Injectable()
class OrderPayments {
  @InjectPayment()
  accessor payment!: PaymentBase; // main.ts: PaymentStripe.configure(PAYMENT_STRIPE_CONFIG).attach()

  pay(order: { number: string; totalMinor: number }) {
    return this.payment.checkout({
      amount: { value: order.totalMinor, currency: 'EUR' }, // 10.50 EUR is 1050
      reference: order.number,
      returnUrl: 'https://shop.example/orders/return',
      idempotencyKey: \`order-\${order.number}\`, // a second click gets the same page
    });
  }
}

const app = await testKit.app({ classes: [PaymentHost, OrderPayments] }); // hide
// the rider taps “Pay” on order R-1001
const checkout = await container.get(OrderPayments).pay({ number: 'R-1001', totalMinor: 1050 });
out('checkout', checkout); // redirect the rider to checkout.url
memory.complete(checkout.paymentId!); // hide

// later, on the return page: ask the provider, never trust the query of the return address
const payment = await payments.get().get(checkout.paymentId!);
out('status', payment.status);
await app.stop(); // hide`,
      },
    ],
    nest: 'No payment module: each provider’s SDK in a service of its own, with its own amounts, statuses and errors.',
  },
  {
    id: 'checks',
    principles: ['fail-fast'],
    level: 'build',
    label: 'Checked before anything is sent',
    summary:
      'Every request is checked before a driver gets it, so no invalid request reaches a provider, and fails with `PaymentInvalidError` (400) naming the `field`: an `amount` that is a safe integer above zero in the minor unit (never a fraction), an active ISO 4217 `currency` in upper case, a `reference` of 1 to 64 characters, `items` whose quantities times unit amounts add up to the amount, absolute `https` return and cancel URLs (`http` only for `localhost`) without credentials, at most 50 `metadata` keys, a BCP 47 `locale`, an `idempotency-key` and a `payment-id` of safe characters (an id goes into a path), an `expires-at` in the future, and a `customer` with a real e-mail, an E.164 phone, an IP and an ISO 3166-1 country. A driver refuses what its provider cannot take the same way, before the call. Why so strict before the call: a payment request that reaches a provider costs a call, may count against a rate limit and, worse, may be half-understood (a rounded amount, a dropped item); a 400 from the service, with the field, is found in development.',
    examples: [
      {
        id: 'payments-checks',
        title: 'A discount that left half a cent',
        intro:
          'Marketing launched a 5% spring discount, and the first rider’s 10.50 EUR came out as 997.5 cents. Amounts are whole minor units, so the request is refused before any provider sees it, instead of being rounded somewhere nobody looks.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { payments } from '@leyyo/payment';
import { PaymentHost } from '@leyyo/payment'; // hide
import { PaymentMemory } from '@leyyo/payment/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

PaymentMemory.create().configure({}).attach(); // hide
const app = await testKit.app({ classes: [PaymentHost] }); // hide

// src/orders/discount.service.ts
function discounted(totalMinor: number, percent: number): number {
  return totalMinor * (1 - percent / 100); // the bug: it should round to a whole cent
}

try {
  const total = discounted(1050, 5); // 997.5
  await payments.get().checkout({ amount: { value: total, currency: 'EUR' }, reference: 'R-1', returnUrl: 'https://shop.example/r' });
} catch (e) {
  out('error', (e as BaseError).name);
  out('field', (e as BaseError).params['field']);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'The provider refuses after the call, in its own words and its own error classes.',
  },
  {
    id: 'money',
    level: 'build',
    label: 'Money in minor units',
    summary:
      "Amounts are integers of the minor unit with an ISO 4217 currency (`{ value: 1050, currency: 'EUR' }` is 10.50 EUR), and nothing is computed in floating point. `paymentCurrencyTool` knows the exponent of every active code (0 for JPY, 2 for EUR, 3 for KWD) and converts between minor units and decimal text (`toDecimal`, `toMinor`); `findExponent` answers `undefined` for a code that is no active currency (`XYZ`), and `rescale(value, from, to)` moves an amount between exponents (ISK 5 as Stripe takes it is 500). A driver gets the amount with its exponent and its decimal text, and rescales where its provider’s digits differ from ISO 4217 (Stripe keeps ISK with two digits that are always `00`, Adyen’s CLP, PayPal’s HUF); an amount that does not fit the provider is refused. Why minor units: `0.1 + 0.2` is not `0.3` in JavaScript, and a refund computed in floating point can give back a cent more than was taken; an integer of cents, yen or fils is exact, and the exponent comes from the currency, never from the caller’s guess. A provider that wants a JSON number (Mercado Pago, Craftgate) gets `Number(decimal text)`, parsed from exact text, never computed.",
    examples: [
      {
        id: 'payments-money',
        title: 'Prices in euros, yen and Kuwaiti dinars',
        intro:
          'Velo opens in Tokyo and Kuwait City, and the price list shows the same rental fee in three currencies. The same 1050 minor units are 10.50 EUR, 1050 JPY and 1.050 KWD; the tool knows how many digits each currency has, so no price is computed in floating point. The back office takes prices as people type them and stores them as minor units.',
        kind: 'run',
        logs: false,
        code: `import { paymentCurrencyTool } from '@leyyo/payment';

// src/prices/price-label.ts
function priceLabel(minor: number, currency: string): string {
  return \`\${paymentCurrencyTool.toDecimal(minor, currency)} \${currency}\`; // digits from ISO 4217, not from us
}

out('eur', priceLabel(1050, 'EUR'));
out('jpy', priceLabel(1050, 'JPY'));
out('kwd', priceLabel(1050, 'KWD'));

// src/back-office/price-form.ts: a price typed in the back office, in KWD
out('stored', paymentCurrencyTool.toMinor('1.25', 'KWD'));`,
      },
    ],
    nest: 'Amounts as numbers, often floats; the minor unit of each currency is known by the code that calls.',
  },
  {
    id: 'life',
    level: 'scale',
    label: 'The life of a payment',
    summary:
      "A payment made with a token (`create` with `paymentMethod`) succeeds at once, or stays `authorized` with `capture: 'manual'` until `capture` takes the money, all or a part; `cancel` voids an authorized payment; `refund` gives money back, all that is left or a part, several times; a refund of more than is left is `PaymentRejectedError`. Mollie takes no refund without an amount, so its driver reads the payment and refunds what is left: its `amountRemaining`, but never more than it took (`amountCaptured`, else `amount`) less `amountRefunded`, since Mollie’s docs do not bound `amountRemaining` by the payment; with nothing left it is `PaymentRejectedError` before anything is sent (since `@leyyo/payment-mollie` 0.1.11). `PaymentStatus` is one of `requires-action` (with an `action`: `redirect` to a `url`, or `client` with a `token` for the provider’s component), `pending`, `authorized`, `succeeded`, `canceled`, `expired`, `failed`, `refunded`, `partially-refunded`; a refund is `pending`, `succeeded`, `failed` or `canceled`. Every driver maps its provider’s statuses and keeps the original in `providerStatus`. `payment.features` lists what a driver can do (`checkout`, `create`, `get`, `capture`, `partial-capture`, `cancel`, `refund`, `partial-refund`, `verify`); an operation outside them fails with `PaymentUnsupportedError` (501) before any call.",
    examples: [
      {
        id: 'payments-life',
        title: 'A deposit held, then charged for a scratched frame',
        intro:
          'An e-bike rental holds a 30 EUR deposit on the rider’s card. The bike came back with a scratched frame, so 25 EUR are taken; support later gives 10 back as a goodwill gesture, and the rest once the insurance paid. A memory connection stands in for the provider.',
        kind: 'run',
        logs: false,
        code: `import { payments } from '@leyyo/payment';
import { PaymentHost } from '@leyyo/payment'; // hide
import { PaymentMemory } from '@leyyo/payment/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

PaymentMemory.create().configure({}).attach(); // hide
const app = await testKit.app({ classes: [PaymentHost] }); // hide

// src/rentals/deposit.service.ts
const eur = (value: number) => ({ value, currency: 'EUR' });

function holdDeposit(rentalId: string, cardToken: string) {
  // capture 'manual': the money is held on the card, not taken
  return payments.get().create({ amount: eur(3000), reference: rentalId, paymentMethod: cardToken, capture: 'manual' });
}

function chargeDamage(paymentId: string, minor: number) {
  return payments.get().capture({ paymentId, amount: eur(minor) }); // a part of the hold; the rest is released
}

// the rental starts; pm_card_visa is the token Stripe's card form made in the browser
const deposit = await holdDeposit('R-2001', 'pm_card_visa');
out('held', deposit.status);

// the bike comes back with a scratched frame
const charged = await chargeDamage(deposit.id, 2500);
out('charged', charged.capturedAmount);

// support's goodwill gesture, and later the rest once the insurance paid
await payments.get().refund({ paymentId: deposit.id, amount: eur(1000), reason: 'goodwill' });
out('after goodwill', (await payments.get().get(deposit.id)).status);
await payments.get().refund({ paymentId: deposit.id }); // whatever is left
out('after insurance', (await payments.get().get(deposit.id)).status);
await app.stop(); // hide`,
      },
    ],
    nest: 'Each provider’s states and calls, one integration at a time.',
  },
  {
    id: 'idempotency',
    principles: ['retry-backoff'],
    level: 'scale',
    label: 'Idempotency keys',
    summary:
      'Every operation that changes something (`create`, `checkout`, `capture`, `cancel`, `refund`) carries an idempotency key: the given `idempotencyKey`, else a new UUID. The driver sends it the way its provider takes it (`Idempotency-Key`, `PayPal-Request-Id`, `X-Idempotency-Key`, a body field), and the provider answers the first result again for the same request, or refuses the same key with another request (`PaymentConflictError`). A failed call’s error carries its key in `params.idempotencyKey`: after a `PaymentTimeoutError` or a `PaymentOutcomeUnknownError` (a broken connection, or a 500, 502 or 503 to the change) the provider may have charged the card, so the payment is read with `get` first and the call is repeated with that key, never with a new one. PayPal’s capture is safe to repeat even so (since `@leyyo/payment-paypal` 0.1.12): an order captured already answers its capture instead of a refusal, in full for any done capture (`COMPLETED`, `PENDING`, refunded), and with `amount` only when its captures add up to it; another amount is `PaymentRejectedError`. No driver retries on its own: a payment that timed out may have been made, and only a retry with the same key is safe, so the caller decides, with the key in hand.',
    examples: [
      {
        id: 'payments-idempotency',
        title: 'The customer clicked “Pay” twice',
        intro:
          'On a slow train connection a rider tapped “Pay” twice and wrote to support about two charges. With the order’s number in the key, the second call answers the first payment instead of charging again. A bug that reuses the key for another amount is refused, not quietly answered with the old payment.',
        kind: 'run',
        logs: false,
        code: `import type { BaseError } from '@leyyo/core';
import { payments } from '@leyyo/payment';
import { PaymentHost } from '@leyyo/payment'; // hide
import { PaymentMemory } from '@leyyo/payment/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

PaymentMemory.create().configure({}).attach(); // hide
const app = await testKit.app({ classes: [PaymentHost] }); // hide

// src/orders/order-payments.service.ts
function payOrder(order: { number: string; totalMinor: number }, cardToken: string) {
  return payments.get().create({
    amount: { value: order.totalMinor, currency: 'EUR' },
    reference: order.number,
    paymentMethod: cardToken,
    idempotencyKey: \`order-\${order.number}\`, // the order's key: a second tap is the same request
  });
}

const first = await payOrder({ number: 'R-3001', totalMinor: 1200 }, 'pm_card_visa');
const again = await payOrder({ number: 'R-3001', totalMinor: 1200 }, 'pm_card_visa'); // the second tap
out('first', first.id);
out('again', again.id);

try {
  await payOrder({ number: 'R-3001', totalMinor: 1500 }, 'pm_card_visa'); // a bug: same order, another amount
} catch (e) {
  out('error', (e as BaseError).name);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Idempotency keys are each SDK’s option, sent when the caller remembers to.',
  },
  {
    id: 'notifications',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'Notifications, verified',
    summary:
      "`verify({ headers, body })` takes a notification exactly as it came, the raw body before any JSON parsing, and answers its `PaymentEvent`s, or fails with `PaymentSignatureError` (401). The driver checks the provider’s signature (an HMAC compared in constant time with `webhookHmac.isEqual` of `@leyyo/webhook-signature`, its timestamp within `webhookToleranceMs`: 5 minutes unless the driver sets a default of its own, as Paddle does with the 5 seconds of its SDKs since `@leyyo/payment` 0.1.13 and `@leyyo/payment-paddle` 0.1.9) or asks the provider where it signs nothing (Mollie’s classic webhooks, PayPal’s verification API). With `shouldVerifyOffline` (`PAYMENT_PAYPAL_SHOULD_VERIFY_OFFLINE`, `@leyyo/payment-paypal` 0.1.7) the PayPal driver checks the signature itself, as PayPal documents (`SHA256withRSA` over the transmission id, its time, the webhook id and the CRC32 of the raw body), and adds what PayPal leaves to the receiver: the certificate of `PAYPAL-CERT-URL` is fetched only from an https address of PayPal’s API under `/v1/notifications/certs/`, must be valid now, name `*.paypal.com` and chain to a root Node.js trusts, and is kept until it expires (16 at most); the transmission time must be within the tolerance (5 minutes); nothing of a notification is trusted before that. An event has the provider’s `type`, the ids it carries (`paymentId`, `refundId`, `checkoutId`) and the `status`, `amount` and `reference` when it tells them; events may come twice, so one whose `id` was seen is dropped. A route of `@leyyo/server` takes them with `@PaymentWebhook(connection?)` of `@leyyo/payment-http` (the connection by its name in `payments`, `main` without one): it hands the raw body of the call (`HttpRequest.rawBody`, the bytes as they came) and its headers to the driver’s `verify` before the other checks and the input pipeline, so a forged or changed notification never reaches a validator or the handler (`PaymentSignatureError`, 401; a call without raw bytes, not over HTTP or a multipart form, is refused the same way). The handler reads the events with `ctx.get(PAYMENT_EVENTS)` and acts on each `id` once. A provider that takes one answer only, the `notificationAnswer` of its driver (a `PaymentNotificationAnswer`: `contentType` and `body`; PayTR’s plain text `OK`, without which the order stays in progress), gets it after the handler ran, whatever the handler returned; such a route declares `@Output('string')`, the others answer as they say (`@Status(204)`). The decorator is the route’s security (tags `security` and `secures-itself`, FQN `leyyo.payment.http.PaymentWebhook`): since `@leyyo/payment-http` 0.1.1 an application without a security provider gets no `leyyo.core.security.none` warning for its route; on an application that secures every route, put `@Public()` of `@leyyo/security` next to it. Signed webhooks of senders that are not payment providers are taken by `@VerifyWebhook` (`/webhook-receivers/#verify`).",
    examples: [
      {
        id: 'payments-notifications',
        title: 'Believe Stripe, not whoever posts to the webhook',
        intro:
          'Anyone who finds the webhook address can post “payment succeeded”, so the order is marked paid only by a notification Stripe signed. `headers` and `body` are a call as Stripe sends it, signed with the endpoint’s secret; then the same call with one byte of the amount changed. Why the raw body: a signature covers the bytes, and JSON parsed and written again is other bytes.',
        kind: 'run',
        logs: false,
        code: `import { createHmac } from 'node:crypto'; // hide
import type { BaseError } from '@leyyo/core';
import { payments } from '@leyyo/payment';
import { PaymentHost } from '@leyyo/payment'; // hide
import { PaymentStripe } from '@leyyo/payment-stripe';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// src/main.ts
FetchProvider.create().attach();
PaymentStripe.configure({ secretKey: 'sk_test_velo', webhookSecret: 'whsec_test_velo' }).attach(); // PAYMENT_STRIPE_WEBHOOK_SECRET
const app = await testKit.app({ classes: [PaymentHost] }); // hide
// hide-start
const body = JSON.stringify({
  id: 'evt_1Q', type: 'payment_intent.succeeded', created: Math.floor(Date.now() / 1000),
  data: { object: { id: 'pi_3Q', object: 'payment_intent', status: 'succeeded', amount: 1050, currency: 'eur', metadata: { reference: 'R-1001' } } },
});
const t = Math.floor(Date.now() / 1000);
const headers = { 'stripe-signature': \`t=\${t},v1=\${createHmac('sha256', 'whsec_test_velo').update(\`\${t}.\${body}\`).digest('hex')}\` };
// hide-end

// src/orders/stripe-events.consumer.ts: notifications as they came, read from the queue the gateway fills
function eventsOf(call: { headers: Record<string, string>; body: string }) {
  return payments.get().verify(call); // the raw body, before any JSON parsing
}

const [event] = await eventsOf({ headers, body });
out('type', event?.type);
out('reference', event?.reference);
out('amount', event?.amount);

try {
  await eventsOf({ headers, body: body.replace('1050', '1') }); // someone changed the amount on the way
} catch (e) {
  out('tampered', (e as BaseError).name);
}
await app.stop(); // hide`,
      },
      {
        id: 'payments-webhook-route',
        title: 'The routes that take the notifications',
        intro:
          'Velo takes Turkish cards through PayTR, which wants a plain `OK` back or keeps the order “in progress” and calls again, and the rest through the main provider. One route each; only verified notifications reach the handlers, and a call with one byte changed, or hashed with another key, is refused. The calls are sent to the application in the process here, with the bytes of the body as they came; a memory connection stands in for the main provider.',
        kind: 'run',
        logs: false,
        code: `import { createHmac } from 'node:crypto'; // hide
import { defineNamespace, Fqn, Input, logger, Output, type HandlerContext } from '@leyyo/core';
import { HttpApi, Post, Status } from '@leyyo/common-http';
import { type PaymentEvent } from '@leyyo/payment';
import { PaymentHost } from '@leyyo/payment'; // hide
import { PaymentMemory } from '@leyyo/payment/testing'; // hide
import { PAYMENT_EVENTS, PaymentWebhook } from '@leyyo/payment-http';
import { PaymentPaytr } from '@leyyo/payment-paytr';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

// src/payments/payment-notification.api.ts
const log = logger.named('shop.payments.Notifications');
const markPaid = (events: readonly PaymentEvent[]) => {
  // a provider may send an event twice: act on each event.id once
  for (const event of events) log.info('paid', { type: event.type, paymentId: event.paymentId, status: event.status });
};

// the contract of the routes; the controller below serves it
@HttpApi('/payments')
class PaymentNotificationApi {
  @Post('/notifications')
  @PaymentWebhook() // the main connection
  @Input('unknown')
  @Output('undefined')
  @Status(204)
  main(_input: unknown, ctx?: HandlerContext): Promise<void> {
    markPaid(ctx?.get(PAYMENT_EVENTS) ?? []);
    return Promise.resolve();
  }

  @Post('/paytr/notifications')
  @PaymentWebhook('paytr')
  @Input('unknown')
  @Output('string')
  @Status(200)
  paytr(_input: unknown, ctx?: HandlerContext): Promise<string> {
    markPaid(ctx?.get(PAYMENT_EVENTS) ?? []);
    return Promise.resolve(''); // PayTR gets its OK whatever this is
  }
}

// src/payments/payment-notification.controller.ts
const FQN = defineNamespace('shop.payments');

@Fqn(FQN) // a name that lasts: logs and errors name the class by it, through a rename or a minifier
@Controller()
class PaymentNotificationController extends PaymentNotificationApi {}

// src/main.ts
// PaymentStripe.configure(PAYMENT_STRIPE_CONFIG).attach();
const memory = PaymentMemory.create().configure({}).attach(); // hide
PaymentPaytr.create('paytr').configure({ merchantId: '100001', merchantKey: 'velo-key', merchantSalt: 'velo-salt' }).attach();
// hide-start
const app = await testKit.app({ classes: [PaymentHost, PaymentNotificationController, HttpServerHost] });
const answerOf = (a: { status: number; body: unknown }) =>
  a.status < 300 ? \`\${a.status} \${a.body === undefined ? '' : String(a.body)}\`.trim() : \`\${a.status} \${(a.body as { name: string }).name}\`;
const paid = await memory.create({ amount: { value: 1050, currency: 'EUR' }, paymentMethod: 'memory-card', reference: 'R-1001' });
const { headers, body } = memory.notificationOf(paid.id) as { headers: Record<string, string>; body: string };
out('POST /payments/notifications', answerOf(await app.inject({ method: 'POST', path: '/payments/notifications', headers, rawBody: body })));
out('the same, a byte changed', answerOf(await app.inject({ method: 'POST', path: '/payments/notifications', headers, rawBody: body.replace('1050', '1') })));
const callback = (oid: string, key = 'velo-key') => new URLSearchParams({
  merchant_oid: oid, status: 'success', total_amount: '1050', payment_type: 'card', currency: 'TL', payment_amount: '1050', test_mode: '1',
  hash: createHmac('sha256', key).update(\`\${oid}velo-saltsuccess1050\`).digest('base64'),
}).toString();
const form = { 'content-type': 'application/x-www-form-urlencoded' };
const ok = await app.inject({ method: 'POST', path: '/payments/paytr/notifications', headers: form, rawBody: callback('R1002') });
out('POST /payments/paytr/notifications', { answer: answerOf(ok), contentType: ok.contentType });
out('PayTR, hashed with another key', answerOf(await app.inject({ method: 'POST', path: '/payments/paytr/notifications', headers: form, rawBody: callback('R1003', 'other-key') })));
out('logged', app.logs.filter((l) => l.logger === 'shop.payments.Notifications').map((l) => \`\${l.message} \${JSON.stringify(l.fields)}\`));
await app.stop();
// hide-end`,
      },
      {
        id: 'payments-constants',
        title: 'PayPal notifications without a call to PayPal',
        intro:
          'Black Friday doubled the PayPal notifications, and each one cost a call to PayPal’s verification API, which started answering slowly. With `shouldVerifyOffline` the driver checks PayPal’s signature itself, with PayPal’s certificate, kept until it expires.',
        kind: 'code',
        source: 'payment-mono/workspaces/paypal/README.md',
        result:
          '`verify` checks `PAYPAL-TRANSMISSION-SIG` with the certificate of `PAYPAL-CERT-URL` (fetched once, kept until it expires); a certificate from another host, a chain to no trusted root or a transmission time older than 5 minutes is `PaymentSignatureError`',
        code: `// src/main.ts: PAYMENT_PAYPAL_SHOULD_VERIFY_OFFLINE=true in the environment does the same
PaymentPaypal.configure({
  clientId: config.paypalClientId,
  clientSecret: config.paypalClientSecret,
  webhookId: '1JE4291016473214C', // the id of the app's webhook
  shouldVerifyOffline: true,
}).attach();`,
      },
    ],
    nest: '`stripe.webhooks.constructEvent` per provider, with the raw body kept by a middleware written for it.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'A driver, and what its provider gets',
    summary:
      'Fifteen drivers share the base and differ in how they speak to their provider; most go through `HttpClient` of `@leyyo/http` without the provider’s SDK (the application attaches an http-client provider), Amazon Pay and WeChat Pay sign their requests (RSASSA-PSS, SHA256withRSA). PayTR’s docs do not say which content type its answers carry, and its own samples parse the body as text, so its driver reads the JSON whatever the type (`application/json`, `text/html`, `text/plain` or none; since `@leyyo/payment-paytr` 0.1.12); a refund whose answer is no JSON object may have been made, so it is `PaymentOutcomeUnknownError` with `reason: unreadable-answer`, and the status query comes before a second refund. Each turns the same request into its provider’s call: Stripe a form-encoded Checkout Session with one line per item, the reference as `client_reference_id`, the amount in its digits and the idempotency key as a header. `baseUrl` points a driver at a proxy or a fake, as here.',
    examples: [
      {
        id: 'payments-drivers',
        title: 'Two bikes and a helmet, and a card without funds',
        intro:
          'A family rents two city bikes and a helmet, and Stripe’s page should list them as the shop does, line by line. Then a card without funds: it comes back as a decline the app can explain to the rider, not as a 500. A fake Stripe in the process stands at `baseUrl`, and the box shows the request it got.',
        kind: 'run',
        logs: false,
        code: `import { createServer } from 'node:http'; // hide
import type { AddressInfo } from 'node:net'; // hide
import { toErrorResult } from '@leyyo/core';
import { PaymentDeclinedError, payments } from '@leyyo/payment';
import { PaymentHost } from '@leyyo/payment'; // hide
import { PaymentStripe } from '@leyyo/payment-stripe';
import { FetchProvider } from '@leyyo/http-fetch';
import { testKit } from '@leyyo/test'; // hide

// hide-start
const requests: { path: string; key?: string; form: Record<string, string> }[] = [];
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    requests.push({ path: \`\${req.method} \${req.url}\`, key: req.headers['idempotency-key'] as string | undefined, form: Object.fromEntries(new URLSearchParams(raw)) });
    res.setHeader('content-type', 'application/json');
    if (req.url === '/v1/checkout/sessions') return void res.end(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1', payment_intent: null, status: 'open', expires_at: 1767225600 }));
    res.statusCode = 402;
    res.end(JSON.stringify({ error: { type: 'card_error', code: 'card_declined', decline_code: 'insufficient_funds', message: 'Your card has insufficient funds.' } }));
  });
});
await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
const baseUrl = \`http://127.0.0.1:\${(fake.address() as AddressInfo).port}\`;
// hide-end
// src/main.ts
FetchProvider.create().attach();
PaymentStripe.configure({ secretKey: 'sk_test_velo', baseUrl }).attach();
const app = await testKit.app({ classes: [PaymentHost] }); // hide

// src/orders/group-rental.checkout.ts: the items must add up to the amount, or the request is refused
const checkout = await payments.get().checkout({
  amount: { value: 3500, currency: 'EUR' },
  reference: 'R-4001',
  returnUrl: 'https://shop.example/r',
  idempotencyKey: 'order-R-4001',
  items: [
    { name: 'City bike, 1 day', quantity: 2, unitAmount: 1000 },
    { name: 'Helmet', quantity: 1, unitAmount: 1500 },
  ],
});
out('checkout', checkout);
out('what Stripe got', requests[0]); // hide

try {
  await payments.get().create({ amount: { value: 1050, currency: 'EUR' }, reference: 'R-4002', paymentMethod: 'pm_card_chargeDeclined' });
} catch (e) {
  if (e instanceof PaymentDeclinedError) out('reason', e.params['reason']); // tell the rider to try another card
  const reply = toErrorResult(e); // what the caller of the service gets
  if (!reply.ok) out('reply', { status: reply.status, name: reply.body.name });
}
await app.stop(); // hide
fake.close(); // hide`,
      },
      {
        id: 'payments-mercadopago',
        title: 'A Visa card in Mercado Pago',
        intro:
          'Velo’s first city in Brazil takes cards through Mercado Pago, which wants the kind of the card beside its token. `paymentMethodType` carries it; the token comes from Mercado Pago’s card form in the browser, so the card number never reaches the service.',
        kind: 'code',
        source: 'payment-mono/workspaces/mercadopago/README.md',
        result:
          'Mercado Pago gets `payment_method_id: "visa"` and `token: "ff8080814c11e237014c1ff593b57b4d"`; without `paymentMethodType`, `paymentMethod` is written `visa:ff8080814c11e237014c1ff593b57b4d`',
        code: `// src/rentals/rental-payments.service.ts
const payment = await payments.get('mercadopago').create({
  amount: { value: 15000, currency: 'BRL' },
  reference: 'R-5001',
  paymentMethodType: 'visa', // the payment_method_id
  paymentMethod: 'ff8080814c11e237014c1ff593b57b4d', // the card token of the browser
  customer: { email: 'joao@mail.example' },
});`,
      },
    ],
    nest: 'One SDK per provider; a decline is `Stripe.errors.StripeCardError` here and another class elsewhere.',
  },
  {
    id: 'errors',
    principles: ['graceful-degradation'],
    level: 'scale',
    label: 'Errors, optional connections, health and metrics',
    summary:
      "Why errors by class: the order service catches `PaymentDeclinedError` the same way for Stripe, iyzico and PayTR, while a 402 of one provider and a `failed` status of another mean the same thing only after the driver mapped them. One class per kind, none carrying a code: `PaymentInvalidError` (400, before anything is sent), `PaymentSignatureError` (401, a notification that cannot be verified), `PaymentDeclinedError` (402, by the issuer or the provider), `PaymentNotFoundError` (404), `PaymentConflictError` (409, a key reused with another request, a call in flight), `PaymentRejectedError` (422, the payment’s state or the provider’s rules), `PaymentCurrencyMismatchError` (422, a capture or a refund in another currency than its payment, found before it is sent: a provider that takes the amount without its currency would give 1000 yen back for 10.00 EUR; `currency` the one asked, `paymentCurrency` the payment’s), `PaymentQuotaError` (429), `PaymentAuthenticationError` (refused credentials: a problem of the setup), `PaymentUnsupportedError` (501), `PaymentProviderError` (502), `PaymentUnavailableError` (503, the only one that marks a connection down) and `PaymentTimeoutError` (504, the work may have been done), and `PaymentOutcomeUnknownError` (502) for a request that changes something (`create`, `checkout`, `capture`, `cancel`, `refund`) whose outcome is not known: the connection broke after it was sent and before its answer came, or the provider answered it 500, 502 or 503 (since 0.1.26 of the base, whatever class the driver gave such an answer; Braintree and iyzico, whose failures come in the body, ask the base too). Why a 5xx is not simply “unavailable”: the provider, or a gateway in front of it, failed after the request arrived, so the card may have been charged, and a blind retry with a new key charges it twice. Reconcile first: read the payment with `get`, and repeat the operation only with the key of its `idempotencyKey` param where the driver takes keys for it, never with a new one. A read keeps its class: a 502 or 503 of `get` or `ping` is `PaymentUnavailableError` and still marks an optional connection down, a 500 of a read stays `PaymentProviderError`, and the connection stays up. Connections are named (`PaymentStripe.named('eu')` reads `PAYMENT_STRIPE_EU_*`), checked by `PaymentHost` at the start, opened on its first operation (a `verify` of the webhook route too; at the start with `eager: true`, `PAYMENT_<DRIVER>_EAGER`, `PAYMENT_EAGER`) and closed by it, `.optional()` lets the application start without one; each has a health check `payment-<name>`, and `payment_operations_total{connection, op, outcome}` and `payment_operation_duration_seconds` count every operation, never by an amount, a currency, an id or a customer. `payments.hook(...)` hears connections open and close.",
    examples: [],
    nest: 'Each SDK throws its own errors; health checks and metrics are written per project.',
  },
  {
    id: 'payouts',
    principles: ['retry-backoff'],
    level: 'scale',
    label: 'Payouts to vendors, once',
    summary:
      'Experimental since 2026-12-23 (0.1.0, no stability promise yet). `@leyyo/payment-payout` sends money from the business’s balance at a provider to a recipient (a vendor, a driver, a seller, a customer’s cashback), as named connections of their own area, `payout`: `PayoutBase`, the pool `payouts` (`payouts.get()`, `@InjectPayout()`), `PayoutHost`, a health check `payout-<name>` and the options `callTimeoutMs`, `eager` (`PAYOUT_EAGER`) and `insecure`. Settling the business’s own balance to its own bank account is not a payout and is not here. Three operations: `create(request)` sends one payout to one recipient and answers it, usually still `pending`; `get(payoutId)` reads where it stands; `verify(notification)` verifies the provider’s webhook (raw body and headers) and maps its events. There is no cancel. The request has `amount` (minor units of ISO 4217), `recipient` (`email`, `phone`, `account-id`, `bank-account` with `name`, `accountNumber` and `bankCode`, or `saved`), `reference`, `note` and `idempotencyKey` (a UUID when missing); a kind of recipient the driver does not pay is refused before the call. One status list for every driver, `PayoutStatus`: `pending`, `succeeded`, `failed`, `canceled` and `returned` (the money came back after it was sent, told apart from a payout that never left); `providerStatus` keeps the provider’s word, `failure` its reason. Why paying once matters: a payout moves money out, so the driver never retries a call, and every error of `create` carries the `idempotencyKey` it used. `PayoutOutcomeUnknownError` (502: the provider failed on its side, or the connection broke after the request was sent) and `PayoutTimeoutError` (504) mean the payout may have been made: repeat with the same key, or wait for the webhook, never with a new key; `PayoutUnavailableError` on a `create` means nothing was sent. The other classes are `PayoutInvalidError` (400), `PayoutSignatureError` (401), `PayoutNotFoundError` (404), `PayoutConflictError` (409), `PayoutRejectedError` (422), `PayoutQuotaError` (429), `PayoutAuthenticationError` and `PayoutProviderError` (502); each carries `connection`, `driver` and `op`, never the recipient. `payout_operations_total` and `payout_operation_duration_seconds` count `create`, `get` and `verify`, never by an amount, a reference or a recipient. The drivers: `@leyyo/payment-payout-paypal` (`PayoutPaypal`, `PAYOUT_PAYPAL_*`: PayPal Payouts API v1, a batch of one item, recipients `email`, `phone`, `account-id`, the key as `sender_batch_id` and `PayPal-Request-Id`, webhooks confirmed by PayPal) and `@leyyo/payment-payout-razorpay` (`PayoutRazorpay`, `PAYOUT_RAZORPAY_*`: RazorpayX payouts in INR from `accountNumber`, recipients `saved` and `bank-account`, the key as `X-Payout-Idempotency`, `X-Razorpay-Signature` checked in constant time; Razorpay signs no timestamp, so read the payout with `get` before acting on an event). Both are tested against a fake HTTP server only, not against PayPal’s sandbox or RazorpayX’s test mode. `PayoutMemory` of `@leyyo/payment-payout/testing` pays a key once and lets a test move a payout on (`settle`, `notificationOf`, `failNext`).',
    examples: [],
    nest: 'PayPal’s batch API and RazorpayX’s payout API called by hand, each with its own idempotency header, statuses and webhook check; a timeout retried with a new key pays the vendor twice.',
  },
  {
    id: 'splits',
    level: 'scale',
    label: 'A payment shared among sellers',
    summary:
      '`splits` of a `create` or a `checkout` (since 2026-12-24) shares the money of a payment among sellers and the platform: each split names the provider’s id of the `seller`, the `amount` the seller gets, the `fee` the platform keeps of that sale and an optional `reference`, and the base checks that the amounts and fees of all splits add up to the payment. A driver without the feature fails with `PaymentUnsupportedError`; one whose provider cannot do the splits asked refuses them (`splits`) and never sends less than was asked. `splits` of a capture or a refund need its `amount` and divide it: of a refund, `amount` comes back from the seller and `fee` from the platform. `releaseSplit({ paymentId, seller })` pays out the share of one seller that the provider holds, after the delivery; a share released before is left as it is. `holdSplit({ paymentId, seller })` (feature `hold-split`, on iyzico, Craftgate and Stripe) takes a released share back before its payout (a complaint, a return); once the payout began the provider refuses it.\n\n**Several sellers in one Stripe payment** (payment-stripe 0.1.29, Stripe Connect): with one seller Stripe pays the seller as soon as the payment is taken (a destination charge), so `releaseSplit` does nothing and `holdSplit` is refused (`destination-charge`). With several, **no seller gets anything until `releaseSplit`**, one call per seller, which makes a transfer out of the charge less what refunds took from that seller; `holdSplit` reverses the seller’s transfers, and Stripe refuses it when the seller’s balance no longer has the money. Both are safe to repeat and to call twice at once. Call `releaseSplit` for every payment with splits: it is right for one seller and for several. An order holds at most 50 metadata keys (its own, one per seller and the reference), and own keys that start with `split_` are refused. A captured part needs `splits`, which replace the shares of the whole. Written against Stripe’s documentation and tested against a fake only, like all split work: no test account with Connect. The sellers themselves are registered at the provider, with its own API or panel.\n\n**Who pays a refund without `splits` differs per provider**, so name the splits on every refund of a part: Stripe (one seller, a destination charge) leaves the whole refund to the platform, the seller keeping the money and the platform its fee; with `splits` it reverses the transfer and gives the fee back only in proportion to the refund, so another `fee` is refused. With several sellers (payment-stripe 0.1.29) Stripe makes separate charges and transfers: the platform gets the whole payment and the shares wait in the metadata of the PaymentIntent, so a refund without `splits` is paid by the platform and the sellers keep their whole share, while one with `splits` takes back what a seller got above the rest of the share. Adyen (several sellers) books a captured part to the liable account and a refund by its own rule. PayPal (one seller) takes a refund from the seller, the platform naming no part of its own. Craftgate (several) refunds one member’s transaction with `splits` and divides it by its own rule, without a `fee`. iyzico (several) refunds the items of the sellers named, one call each, without a `fee`; a refund of a part without `splits` comes out of the first seller’s item.',
    examples: [],
    nest: 'Each provider’s connected-account API by hand: a refund that forgets the seller’s part is paid by the platform at one provider and by the seller at another.',
  },
  {
    id: 'disputes-saved',
    level: 'scale',
    label: 'Disputes and saved cards',
    summary:
      "A dispute (a chargeback, a claim, an inquiry) comes with a notification: its `PaymentEvent` has `disputeId` and `disputeStatus` (`inquiry`, `needs-response`, `under-review`, `won`, `lost`) and never `status`, since a dispute does not change where the payment stands. `getDispute(disputeId)` reads it (the status, the provider’s own in `providerStatus`, the amount, the reason code, `respondBy` while it waits for an answer); `answerDispute` takes `action: 'accept'` or `'contest'` with `evidence`, a text of 1 to 5000 characters, and cannot be taken back. `saveCustomer` keeps a customer at the provider, `saveMethod` saves the method of a token the provider’s browser component made and answers its `id`, its `kind` and, of a card, the brand, the last four digits and the expiry only; `listMethods` and `deleteMethod` list and forget them, and `create` pays again with the saved method’s `id`. Since 2026-12-23 the providers that keep cards their own way have the same calls. Checkout.com keeps customers and instruments: `saveCustomer` needs the e-mail address and keeps the application’s own id as `reference`, `saveMethod` takes the `tok_...` of Frames or Flow, the same card saved twice is one instrument, and paying again is `create` with the `src_...` id and `customerId`. Adyen keeps no customers: a method lives under the merchant’s own id of the customer (`shopperReference`, 3 to 256 characters, no personal data), so the driver has saved methods without saved customers, `customerId` of `saveMethod`, `listMethods` and `deleteMethod` is that own id, and a payment with a stored method names it as `customer.id`; the option `storedMethodModel` (`PAYMENT_ADYEN_STORED_METHOD_MODEL`) sets `recurringProcessingModel`: `CardOnFile` (the default, the customer pays with a saved card), `UnscheduledCardOnFile` or `Subscription` (the merchant charges it). Mercado Pago keeps customers and cards but no security code, so a saved card is not paid with its id: its card form makes a new token from the saved card with the code the customer types again, and `create` takes that token with `customerId`; the id alone is refused (`payment-method`). Its option `identificationType` (`PAYMENT_MERCADOPAGO_IDENTIFICATION_TYPE`: `CPF`, `DNI`, `RUT`, ...) says what `customer.nationalId` is, which then goes to the payer and the saved customer; without it no national id is sent. Disputes since the same day: Amazon Pay reads a dispute (`getDispute`) and accepts or contests it, the answer followed by a read so it is the dispute as it stands; its chargeback notification comes with its type only, since its docs do not say that its id is the one the Dispute API takes. Mercado Pago’s chargeback notification is an event with `disputeId` and `paymentId` and no status, because Mercado Pago tells none; the 18 digits of its id are taken from the raw text, more than a number of JavaScript holds. Files of evidence, and what a provider answers only with files, go through `native`. These were verified against fakes of the providers only (a local HTTP server per provider); the runs on sandbox accounts are still to do.",
    examples: [
      {
        id: 'payments-saved-adyen',
        title: 'A rider’s card kept at Adyen, and at Mercado Pago',
        intro:
          'Velo’s European riders pay through Adyen, its Brazilian ones through Mercado Pago, and both want to pay the next rental with the card they used before. Adyen keeps the card under the rider’s own id; Mercado Pago’s card form makes a new token from the saved card and the code the rider types again.',
        kind: 'code',
        source: 'payment-mono/docs/use-cases.md (payment-u487)',
        code: `// src/rentals/saved-card.ts
// Adyen: the rider's own id is the owner; the stored method's id pays.
const card = await adyen.saveMethod({ customerId: rider.id, paymentMethod: dropInData });
await adyen.create({
  amount,
  reference,
  returnUrl,
  customer: { id: rider.id },
  paymentMethod: card.id,
});

// Mercado Pago: the card form makes a token from the saved card and the code typed again.
await mercadopago.create({ amount, reference, customerId, paymentMethod: \`master:\${newToken}\` });`,
      },
      {
        id: 'payments-dispute-amazonpay',
        title: 'A buyer disputes an Amazon Pay charge',
        intro:
          'Support answers Amazon Pay disputes from the same code as the Stripe ones: read the dispute, and contest it with a text while it waits for an answer.',
        kind: 'code',
        source: 'payment-mono/docs/use-cases.md (payment-u488)',
        code: `// src/support/disputes.ts
const dispute = await amazonpay.getDispute(disputeId);
if (dispute.status === 'needs-response') {
  await amazonpay.answerDispute({ disputeId, action: 'contest', evidence });
}`,
      },
    ],
    nest: 'Checkout.com’s customers and instruments, Adyen’s shopper reference and Mercado Pago’s customers each need a service of their own; Amazon Pay’s dispute states and reason codes are mapped by hand, and Mercado Pago’s chargeback id, a number too long for `JSON.parse`, arrives wrong by a few digits.',
  },
  {
    id: 'providers',
    level: 'extend',
    label: 'The providers, and what is not verified',
    summary:
      'Global (Stripe, Adyen, PayPal, Checkout.com, Mollie, Square, Braintree, Paddle, Amazon Pay), regional (Razorpay in India, Mercado Pago in Latin America, WeChat Pay in China) and Turkish (iyzico, PayTR, Craftgate). The scope is one-off payments and hosted checkout, and payouts in their own area (above): disputes and saved cards are in the base (above, for the drivers whose provider has them); subscriptions are the area of their own on the billing page, and a payment shared among sellers is `splits` (above); the banks’ virtual POS of Turkey stay out as long as they post card data from the merchant. Every driver has passed `paymentSuite` against a fake of its provider; the runs on sandbox accounts, and what the fakes could only guess (the content type of PayTR’s real answers, whether Mollie’s `amountRemaining` can exceed a payment with a surcharge or a gift card, Adyen’s session answer and conflict code, Square’s decline status, PayPal’s issue names, Braintree’s decline codes, iyzico’s signature of an answer with a missing field, Amazon Pay’s sandbox, WeChat Pay’s error codes), are still to do. The packages export their values: the base `PAYMENT_DEFAULT_NAME` (`main`), `PAYMENT_CALL_TIMEOUT_MS` (1 minute), `PAYMENT_WEBHOOK_TOLERANCE_MS` (5 minutes), and the value lists `PaymentStatusItems`, `PaymentRefundStatusItems`, `PaymentActionKindItems` (`redirect`, `client`), `PaymentCaptureModeItems` (`automatic`, `manual`) and `PaymentFeatureItems`; each driver its addresses, `PAYMENT_STRIPE_BASE_URL` (`https://api.stripe.com`), `PAYMENT_ADYEN_TEST_URL` (`https://checkout-test.adyen.com`), `PAYMENT_PAYPAL_BASE_URL` and `PAYMENT_PAYPAL_SANDBOX_URL` (`https://api-m.sandbox.paypal.com`), `PAYMENT_MOLLIE_BASE_URL`, `PAYMENT_SQUARE_BASE_URL` and `PAYMENT_SQUARE_SANDBOX_URL` (`https://connect.squareupsandbox.com`), `PAYMENT_BRAINTREE_BASE_URL` and `PAYMENT_BRAINTREE_SANDBOX_URL`, `PAYMENT_RAZORPAY_BASE_URL`, `PAYMENT_MERCADOPAGO_BASE_URL` (`https://api.mercadopago.com`), `PAYMENT_PAYTR_BASE_URL` (`https://www.paytr.com`), `PAYMENT_CRAFTGATE_BASE_URL` and `PAYMENT_CRAFTGATE_SANDBOX_BASE_URL`, `PAYMENT_PADDLE_BASE_URL` and `PAYMENT_PADDLE_SANDBOX_URL` (`https://sandbox-api.paddle.com`), `PAYMENT_IYZICO_BASE_URL` and `PAYMENT_IYZICO_SANDBOX_BASE_URL` (`https://sandbox-api.iyzipay.com`), `PAYMENT_AMAZONPAY_HOSTS` (`na`, `eu`, `jp`) and `PAYMENT_WECHATPAY_BASE_URL` (`https://api.mch.weixin.qq.com`); and the versions and signatures they pin, `PAYMENT_ADYEN_API_VERSION` (`v72`), `PAYMENT_SQUARE_API_VERSION` (`2026-11-18`), `PAYMENT_BRAINTREE_VERSION` (`2019-01-01`), `PAYMENT_AMAZONPAY_ALGORITHM` (`AMZN-PAY-RSASSA-PSS-V2`) and `PAYMENT_WECHATPAY_SCHEME` (`WECHATPAY2-SHA256-RSA2048`).',
    examples: [],
    nest: 'Each provider’s SDK, its own sandbox and its own notification format.',
  },
  {
    id: 'own-driver',
    level: 'extend',
    label: 'A driver of your own',
    summary:
      'A driver extends `PaymentBase` and implements the operations its provider has, listing them in `features`, with `errorClassOf(e)` mapping its provider’s codes first and `classOfStatus(status)` after. It gets every request checked and in its wire form (the amount with its exponent and decimal text, the items always there, the idempotency key), refuses what its provider cannot take before the call, and checks signatures with `webhookHmac` of `@leyyo/webhook-signature` (`hmac`, `isEqual` in constant time, `isFresh` for a timestamp), as every driver does since 0.1.9 (`/webhook-signatures/#provider-schemes`). `paymentWebhookTool` and its types `PaymentWebhookTool` and `PaymentHmacAlgorithm` are removed in 0.1.12; 0.1.9 still exports them as deprecated aliases of `webhookHmac`, `WebhookHmac` and `WebhookHmacAlgorithm`. `paymentSuite` of `@leyyo/payment-testing` is the behaviour every driver passes against a fake of its provider: the checks, the statuses, refunds and captures, idempotency, a notification and a tampered one.',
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
    speaks:
      'Checkout API v72 sessions, payments, captures, refunds, HMAC notifications; stored payment methods under the merchant’s own id of the customer (`shopperReference`), `storedMethodModel` (`CardOnFile`, `UnscheduledCardOnFile`, `Subscription`)',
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
      'Payments, the Hosted Payments Page, `Cko-Signature`, disputes, customers and instruments (`tok_...` saved, `src_...` paid); the current or the previous platform (`PaymentCheckoutcomPlatform`)',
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
    speaks:
      'the GraphQL API for charges, captures, voids, refunds; one merchant account per currency since 0.1.22 (`merchantAccounts`, `PAYMENT_BRAINTREE_MERCHANT_ACCOUNTS=USD:velo_usd,GBP:velo_gbp`), each checked at connect, a currency without an account refused before the call',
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
    speaks:
      'Checkout Pro preferences, payments, refunds, `x-signature`, the chargeback notification; customers and cards (a saved card paid with a new token of its card form), `identificationType` for the national id (`CPF`, `DNI`, `RUT`)',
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
      'API v2 Checkout Sessions, charges, captures, refunds, disputes (`getDispute`, accept, contest); requests signed by `paymentAmazonpaySigner` (`PaymentAmazonpaySigner`, RSASSA-PSS over a `PaymentAmazonpayCanonical` request, `PaymentAmazonpayCredentials`), a region (`PaymentAmazonpayRegion`)',
  },
  {
    pkg: '@leyyo/payment-wechatpay',
    cls: 'PaymentWechatpay',
    config: 'PAYMENT_WECHATPAY_CONFIG',
    speaks:
      'API v3 Native and H5 orders (`PaymentWechatpayMode`), closes, refunds; requests signed and notifications verified by `paymentWechatpaySigner` (`PaymentWechatpaySigner`, `PaymentWechatpayCredentials`, `PaymentWechatpaySigned`), encrypted resources decrypted (`PaymentWechatpayResource`)',
  },
];

/** Disputes and what is kept at the provider, per driver (payment-mono README): `✓` has it, `·` not. */
export const PAYMENTS_DISPUTES: readonly {
  driver: string;
  events: string;
  get: string;
  answer: string;
  customers: string;
  methods: string;
}[] = [
  { driver: 'Stripe', events: '✓', get: '✓', answer: '✓', customers: '✓', methods: '✓' },
  { driver: 'Adyen', events: '✓', get: '·', answer: '·', customers: '·', methods: '✓' },
  { driver: 'PayPal', events: '✓', get: '✓', answer: 'accept', customers: '·', methods: '✓' },
  { driver: 'Checkout.com', events: '✓', get: '✓', answer: '✓', customers: '✓', methods: '✓' },
  { driver: 'Mollie', events: '·', get: '·', answer: '·', customers: '✓', methods: '·' },
  { driver: 'Square', events: '✓', get: '✓', answer: '✓', customers: '✓', methods: '✓' },
  { driver: 'Braintree', events: '✓', get: '✓', answer: '✓', customers: '✓', methods: '✓' },
  { driver: 'Razorpay', events: '✓', get: '✓', answer: 'accept', customers: '·', methods: '·' },
  { driver: 'Mercado Pago', events: '✓', get: '·', answer: '·', customers: '✓', methods: '✓' },
  { driver: 'Paddle', events: '✓', get: '·', answer: '·', customers: '·', methods: '·' },
  { driver: 'Amazon Pay', events: '·', get: '✓', answer: '✓', customers: '·', methods: '·' },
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
    is: 'the options every driver shares: `callTimeoutMs`, `connectTimeoutMs`, `webhookToleranceMs`, `eager`; `PaymentSettings` their defaults',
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
    does: 'the decorator of a route of `@leyyo/server`: the raw body and the headers through `verify` of the connection (`main` without a name) before the other checks, then the handler, then the driver’s `notificationAnswer` when it has one; tags `security` and `secures-itself`, FQN `leyyo.payment.http.PaymentWebhook`',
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
