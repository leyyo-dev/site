/**
 * The billing page (`/billing/`): subscriptions through one contract, `@leyyo/billing`, and three
 * drivers (Stripe Billing, Paddle Billing, Mollie). Each example's code is run as it is by
 * `npm run examples:generate billing` (`commands/examples.cjs`), with the memory connection of
 * `@leyyo/billing/testing` standing in for a provider; its outputs go into
 * `billing.generated.json`. Only fakes were run: no real account of a provider.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const SOURCE =
  'payment-mono workspaces/billing/README.md, workspaces/http/README.md, workspaces/billing-stripe/README.md, workspaces/billing-paddle/README.md, workspaces/billing-mollie/README.md; docs/use-cases.md payment-u533, payment-u534';

export const BILLING_SECTIONS: readonly PiiSink[] = [
  {
    id: 'subscribe',
    level: 'build',
    label: 'Selling a subscription',
    summary:
      'A customer subscribes to the prices of a provider, on the server or on the provider’s page, and the application reads, changes, pauses and cancels the subscription through one contract: `billings.get()`, or `@InjectBilling() private readonly billing: BillingBase` in a class of the DI layer. `@leyyo/billing` (0.1.0) is the area and `BillingBase` what every driver extends: the setup, the pool, the host, the request checks, the errors, the metrics and a health check `billing-<name>` per connection. **The provider owns the state.** Prices, renewals, retries of a failed payment, invoices and taxes are its business, and the prices are named by the provider’s ids; leyyo keeps no subscription, renews nothing, syncs no catalog and stores nothing of a notification. One-off payments are the payments page. Three drivers: `@leyyo/billing-stripe` (Stripe Billing), `@leyyo/billing-paddle` (Paddle Billing, a merchant of record: it sells in its own name and pays the sales taxes, and the customer subscribes on its checkout only) and `@leyyo/billing-mollie` (one plan given with the request, charged on a mandate). They speak to the provider through `HttpClient` of `@leyyo/http`, without the provider’s SDK. Only fakes of the providers were run, never a real account.',
    examples: [
      {
        id: 'billing-checkout',
        title: 'A rental shop starts its trial',
        intro:
          'Velo sells its software to rental shops: a monthly plan per seat and a trial of two weeks. The shop goes to the provider’s page, and the application keeps only the shop’s own id as the `reference`, which comes back in every answer and notification. Here a memory connection stands in for Stripe.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `// src/shops/plan.service.ts
import { billings } from '@leyyo/billing';
import { BillingMemory } from '@leyyo/billing/testing'; // hide
const memory = BillingMemory.configure({}).attach(); // hide
await memory.connect(); // hide

const billing = billings.get();
const { id, url } = await billing.checkout({
  items: [{ priceId: 'price_pro_seat', quantity: 3 }],
  reference: 'shop-17',
  ...(billing.supports('trial') ? { trialDays: 14 } : {}),
  returnUrl: 'https://velo.example/welcome',
}); // send the shop to \`url\`
out('checkout', { id, url }); // hide

// ...the shop subscribes on the provider's page
const made = memory.complete(id); // hide
const subscription = await billing.get(made.id);
out('subscription', { status: subscription.status, reference: subscription.reference, items: subscription.items }); // hide`,
      },
    ],
    nest: 'The application uses each provider’s SDK by hand: a change of seats is a difference of items at Stripe and the whole list at Paddle, a cancel at the end of the period is a flag at one and an action at the other, and what a provider cannot do shows up in production.',
  },
  {
    id: 'operations',
    level: 'build',
    label: 'Operations, and what a provider lacks',
    summary:
      "`subscribe(request)` subscribes a customer whose payment method the provider has; `checkout(request)` opens the provider’s page and answers its `id` and `url`; `get(subscriptionId)`; `list(customerId)` (ended ones too where the provider lists them, at most 1000); `change(request)` replaces what is billed, `items` being every item after the change (a price that stays keeps its quantity when none is given, an item left out is removed); `cancel` and `pause` take `at: 'now'` or `at: 'period-end'` (`now` cannot be taken back); `resume` starts a paused one again or takes back a scheduled cancel; `invoices` gives the newest (`limit` 1 to 100, 20 when missing); `portal` a link to the provider’s page where the customer manages cards, invoices and subscriptions; `recordUsage` tells the provider what a customer used, for a price billed by it; `verify` checks a webhook. A request has 1 to 20 items of `{ priceId, quantity }`, no price twice, or `{ plan }` (`{ name, amount, interval }`) for a provider without a catalog; `reference` up to 64 characters; `trialDays` 1 to 730; `coupon`; `returnUrl` and `cancelUrl` on `https://` (or `http://` on localhost); `idempotencyKey`. `proration` says how the rest of the period is billed: `now`, `next-invoice` (the default where the provider prorates) or `none`.\n\n**What the providers lack** is in `features`: ask with `billing.supports('pause')`. An operation or a part of a request without its feature is `BillingUnsupportedError` (501, with `feature`) before any call, never dropped. Stripe has everything but `pause-at-period-end` and `inline-plans`, and is the only one with `metered-prices` and `record-usage`; Paddle has no `subscribe` (it has no call that makes a subscription), no `trial` (it belongs to the price there), no `inline-plans` and no usage-billed prices; Mollie has `subscribe`, `get`, `list`, `change`, `cancel` at once, `invoices`, `verify`, `trial` and `inline-plans`, and no checkout, portal, pause, resume, several items, quantities, coupon or proration.",
    examples: [],
    nest: 'The difference between the providers lives in the application’s own code, provider by provider.',
  },
  {
    id: 'usage',
    level: 'build',
    label: 'Prices billed by usage',
    summary:
      'A price billed by what the customer used (API calls, say) is an item with `isMetered: true` and no `quantity`. `recordUsage({ customerId, meter, value, idempotencyKey })` then tells the provider what was used: `meter` is the provider’s name of what is counted, `value` above 0 with at most 6 decimals, and the same key twice counts once. Add the uses up in the application (per hour, per day) and send the sum: one request per use meets the provider’s rate limit, and a lost one is money. Give a key of your own, such as `usage:${accountId}:${hour}`, as a generated one changes with every call. A provider may check the usage only after it answered, so watch its notification for refused usage. Only Stripe has the features `metered-prices` and `record-usage` (`@leyyo/billing` 0.1.1 or later); on Paddle and Mollie both are `BillingUnsupportedError` before any call.',
    examples: [],
    nest: 'Usage reports are calls of each provider’s own SDK, with their own keys and limits.',
  },
  {
    id: 'statuses',
    level: 'build',
    label: 'Statuses and access',
    summary:
      '`BillingStatus` is one literal over the three providers, with the provider’s own word in `providerStatus`: `incomplete` (made, its first payment not done; also a status the driver does not know), `trialing`, `active` (paid; with `endsAt` it ends then), `past-due` (a renewal failed, the provider tries again), `unpaid` (the provider gave up on a payment, the subscription still exists), `paused`, `canceled` and `ended` (ran out, or its first payment never came). Access is given for `trialing` and `active`; `past-due` is the application’s choice; the others give none. `paymentUrl` is the provider’s page where the customer pays what is open, where it has one.',
    examples: [],
    nest: 'Which statuses still give access is decided again for each provider’s own words.',
  },
  {
    id: 'notifications',
    level: 'scale',
    label: 'Notifications, and access that follows them',
    summary:
      "The provider renews at night, tries a failed card again for days and cancels in the end; the application hears of it through webhooks, twice at times and out of order. `verify({ headers, body })` checks the notification on its raw body, before any parser touched it, and answers `BillingEvent`s whose `kind` is one literal over all providers: `created`, `changed`, `trial-ending`, `payment-failed`, `invoice-paid`, `canceled`; it is missing for an event there is nothing to do about (the `type` stays the provider’s). Read the subscription with `get` rather than trust the order, and drop an event `id` you have seen; answer an error of `verify` other than `BillingSignatureError` with a 5xx, so the provider sends the event again. In a leyyo server, `@BillingWebhook('stripe')` of `@leyyo/payment-http/billing` does this on the route: it verifies the notification of the named connection (`main` without a name), gives its events through `ctx.get(BILLING_EVENTS)`, and answers what does not verify with `BillingSignatureError`, 401. Mollie’s webhook is not signed: its `verify` reads the payment and the subscription back from Mollie with the key, so it is as safe as a signed one.",
    examples: [
      {
        id: 'billing-notification',
        title: 'A renewal fails at night',
        intro:
          'A shop’s card is declined at the renewal. The webhook tells the application, which reads the subscription itself, takes the shop’s access by its status and mails it the provider’s page to pay. The memory connection stands in for the provider and its notification.',
        source: SOURCE,
        kind: 'run',
        logs: false,
        code: `// src/shops/billing.webhook.ts
import { billings } from '@leyyo/billing';
import { BillingMemory } from '@leyyo/billing/testing'; // hide
const memory = BillingMemory.configure({}).attach(); // hide
await memory.connect(); // hide
const { id } = await memory.checkout({ items: [{ priceId: 'price_pro_seat', quantity: 3 }], reference: 'shop-17', returnUrl: 'https://velo.example/welcome' }); // hide
const made = memory.complete(id); // hide
memory.move(made.id, 'past-due'); // hide
const { headers, body: rawBody } = memory.notificationOf(made.id, 'payment-failed'); // hide

const billing = billings.get();
for (const event of await billing.verify({ headers, body: rawBody })) {
  if (event.kind !== undefined && event.subscriptionId !== undefined) {
    const now = await billing.get(event.subscriptionId);
    const hasAccess = now.status === 'active' || now.status === 'trialing';
    out('event', { kind: event.kind, status: now.status, reference: now.reference, hasAccess }); // hide
  }
}`,
      },
    ],
    nest: 'A controller per provider checks a signature by hand and switches over its event names.',
  },
  {
    id: 'once',
    level: 'scale',
    label: 'Billing once',
    summary:
      'A call that changes something is never retried by the driver. `idempotentOperations` of a connection lists the operations whose provider takes a key: `subscribe`, `checkout`, `change`, `resume` and `record-usage` for Stripe, `subscribe` for Mollie (which keeps a key for an hour), none for Paddle. A key is 1 to 64 of `A-Z a-z 0-9 . _ : -`, a UUID when missing, and the error of such a call carries the key it used, also a generated one: repeat the call with it. `BillingOutcomeUnknownError` (502) says the provider failed on its side or the connection broke after the request was sent, so it may have been done: repeat with the key, or read the subscription first where there is no key (Paddle). `BillingTimeoutError` (504) is the same, by `callTimeoutMs`. A change says what the shop has afterwards, so the same call twice gives the same subscription; Stripe’s `change` reads the subscription and sends only what differs, nothing when nothing does.',
    examples: [],
    nest: 'A retry of a timed-out SDK call is the application’s own decision, and so is the key that keeps it from billing twice.',
  },
  {
    id: 'errors',
    level: 'scale',
    label: 'Errors by what they mean',
    summary:
      '`BillingInvalidError` (400, with `field`) is a request refused before any call; `BillingSignatureError` (401, with `reason`) a notification that does not verify; `BillingDeclinedError` (402) a declined payment method; `BillingNotFoundError` (404) no such subscription, customer or price; `BillingConflictError` (409) a key used for another request, or another call changing the same thing; `BillingRejectedError` (422, with `reason`) a request the provider refused; `BillingQuotaError` (429) its rate limit; `BillingAuthenticationError` (500) refused credentials, a setup problem and never the user’s; `BillingUnsupportedError` (501); `BillingProviderError` (502) a provider that failed or answered what cannot be read; `BillingOutcomeUnknownError` (502); `BillingUnavailableError` (503); `BillingTimeoutError` (504). Every error carries `connection`, `driver` and `op`, and the provider’s own code as `reason` where it has one. Metrics: `billing_operations_total` and `billing_operation_duration_seconds` with `connection`, `op` and `outcome`, never an amount, a reference or a customer.',
    examples: [],
    nest: 'Each SDK throws its own errors; mapping them to statuses is the application’s code.',
  },
  {
    id: 'drivers',
    level: 'scale',
    label: 'The three drivers',
    summary:
      'Every driver takes `callTimeoutMs` (1 minute; `0` for none), `eager` (off: the connection opens on its first operation; `BILLING_EAGER` wins for all) and `insecure: { reason }` (the exception from the transport policy for an `http://` address off loopback); the keys, versions and addresses are sealed and the secrets `@Secret()`; opening makes no call, and the client sends no correlation id and no baggage. The application attaches an http-client provider (`@leyyo/http-fetch`, `@leyyo/http-axios`).\n\n**Stripe** (`@leyyo/billing-stripe` 0.1.1, `BILLING_STRIPE_*`): `secretKey` (`sk_...` or a restricted `rk_...`), `webhookSecret`, `apiVersion` (`2026-12-16.endive`; make the webhook endpoint with the same version), `webhookToleranceMs` (5 minutes). A checkout needs a `returnUrl`, and without a `customerId` Stripe makes a customer. A subscribe whose card is declined or needs a confirmation is `incomplete` with the `paymentUrl` of its invoice, and ends after 23 hours without a payment. `promo_...` is a promotion code, anything else a coupon. A pause needs Stripe’s flexible billing mode and is refused during a trial or with a schedule.\n\n**Paddle** (`@leyyo/billing-paddle` 0.1.1, `BILLING_PADDLE_*`): `apiKey` (a `pdl_sdbx_` key goes to the sandbox), `webhookSecret`, `checkoutUrl` (a page of an approved domain that loads Paddle.js; the account’s default payment link when missing), `webhookToleranceMs` (5 seconds, Paddle’s own). The checkout takes no `returnUrl`: the page is yours; its `id` is the transaction’s, and the subscription comes with the `created` notification, told apart by the `reference`. A change sends the whole list and is not made when its payment fails; a `past_due` subscription takes no change but a scheduled one until it is paid (`BillingRejectedError`).\n\n**Mollie** (`@leyyo/billing-mollie` 0.1.0, `BILLING_MOLLIE_*`): `apiKey` (`live_`, `test_` or an `access_` token) and `webhookUrl`, without which nothing is told. Mollie charges a mandate that a first payment sets up: take it with `@leyyo/payment-mollie` and a `customerId`, and subscribe once it is paid. The id of a subscription is `cst_...:sub_...` (its paths need the customer); the plan’s `name` must be unique among the customer’s active subscriptions and the longest interval is a year; a trial only moves the start date, so the status is `active`; a cancel is at once.',
    examples: [],
    nest: 'Three SDKs with three ideas of a subscription.',
  },
  {
    id: 'testing',
    level: 'extend',
    label: 'Tests, and a driver of your own',
    summary:
      '`BillingMemory` of `@leyyo/billing/testing` is a connection without a provider, with every feature. `complete(id)` is what the customer does on the page, `move(id, status)` what the provider would do, `notificationOf(id, kind)` a notification for `verify`, `bill(id, amount, isPaid)` adds an invoice, `failNext(error)` fails the next operation, and `records` lists what is there. No time passes in it: nothing is renewed. A driver of your own extends `BillingBase`, declares its `features` and `idempotentOperations`, and runs `billingSuite` of `@leyyo/payment-testing/billing` in its own tests, the contract the three drivers keep.',
    examples: [],
    nest: 'A mock of each SDK, written by the team.',
  },
];
