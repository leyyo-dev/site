/**
 * The webhook routes page (`/webhook-routes/`): `@leyyo/webhook-http` 0.1.4 (the routes of 0.1.2) and
 * `@leyyo/webhook-types` of leyyo/webhook-mono. The two controllers an application declares with
 * its own `@Controller()` and `@Authenticate()` (`WebhookControllers({ ownerOf })`); the routes of
 * the endpoints (`WebhookEndpointApi`); the owner of a call and the records of another owner;
 * messages, deliveries, attempts, replay and the public keys (`WebhookDeliveryApi`); lists and
 * wrong input; front ends and other services.
 *
 * The examples call the routes in memory, behind the plain security provider of `@leyyo/security`
 * with a scheme that reads an `org-key` header (a real service uses JWTs). The webhooks themselves
 * are kept in the memory store and sent to the memory receiver. The page draws them `natural`
 * (`src/components/natural.ts`): it shows the controllers as the service declares them and the
 * requests of each org (`request(...)`, signed in as Velo or the bikeshop); the security provider, the test application
 * and the request helpers are hidden. Each example runs in a process of its own (`isolate`): the
 * security provider is one per process, as in an application.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const IMPORTS = `// src/webhooks/webhooks.controller.ts
import { AUTH_CLAIMS, asl, defineNamespace, Fqn } from '@leyyo/core';
import { CALL_REQUEST } from '@leyyo/core'; // hide
import { MemoryHttpClientProvider } from '@leyyo/http/testing'; // hide
import { dataProtection, keyRing } from '@leyyo/protect'; // hide
import { MemoryKeyStore } from '@leyyo/protect/testing'; // hide
import { Authenticate } from '@leyyo/security';
import { CredentialsInvalidError, PlainSecurityProvider } from '@leyyo/security'; // hide
import { Controller } from '@leyyo/server';
import { HttpServerHost } from '@leyyo/server'; // hide
import { testKit } from '@leyyo/test'; // hide
import { webhooks } from '@leyyo/webhook'; // hide
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing'; // hide
import { WebhookControllers } from '@leyyo/webhook-http';`;

/**
 * The service of the examples: a scheme that maps an `org-key` header to the claims of an org
 * (hidden), the two controllers (shown), and a test application with the memory store and receiver
 * and `request(...)`, which sends a request as an org (hidden).
 */
const SERVICE = `// hide-start
const KEYS: Record<string, string> = { 'key-velo': 'org-velo', 'key-bikeshop': 'org-bikeshop' };
PlainSecurityProvider.create()
  .security({
    defaultSchemes: ['org-key'],
    schemes: {
      'org-key': {
        extract: (ctx) => ctx.find(CALL_REQUEST)?.headers['org-key'],
        verify: (key, ctx) => {
          const org = KEYS[String(key)];
          if (org === undefined) throw new CredentialsInvalidError();
          ctx.set(AUTH_CLAIMS, { sub: \`app-\${org}\`, org });
        },
      },
    },
  })
  .attach();
// hide-end
// Every route acts for the org of the caller's token, never for one named in the body:
// a caller can't reach another org's endpoints by putting its id in a request
const hooks = WebhookControllers({ ownerOf: () => asl.find(AUTH_CLAIMS)?.['org'] as string | undefined });

const FQN = defineNamespace('velo.billing');

// Declared here, not by the package, so the service picks the path, the security and the FQN
@Fqn(FQN)
@Controller()
@Authenticate()
class HookEndpointsController extends hooks.endpoints {}

@Fqn(FQN)
@Controller()
@Authenticate()
class HookDeliveriesController extends hooks.deliveries {}
// hide-start
const receiver = memoryWebhookReceiver();
const app = await testKit.app({
  classes: [HookEndpointsController, HookDeliveriesController, HttpServerHost],
  config: { PROTECT_MASTER_KEYS: Buffer.alloc(32, 7).toString('base64') },
  settings: { 'leyyo.webhook.WebhookSettings': { jitter: 0 } },
  setup: async () => {
    dataProtection.configure({ store: new MemoryKeyStore() });
    await keyRing.refresh();
    MemoryHttpClientProvider.create().client({ timeoutMs: 1000 }).handle(receiver.handle).attach();
    webhooks.use(memoryWebhookStore());
  },
});
const request = async (line: string, body?: unknown, org = 'org-velo') => {
  const [method, path] = line.split(' ');
  const answer = await app.inject({ method, path, headers: { 'org-key': org === 'org-velo' ? 'key-velo' : 'key-bikeshop' }, ...(body === undefined ? {} : { body }) } as never);
  return { status: answer.status, body: answer.body as Record<string, any> };
};
// hide-end`;

/** The imports and the service, all hidden: the examples after the first show only the requests. */
const HIDDEN_SERVICE = `// hide-start
${IMPORTS}
${SERVICE.replace(/\/\/ hide-(start|end)\n?/g, '')}
// hide-end`;

/** The end of every example: the application stops (hidden). */
const STOP = `await app.stop(); // hide`;

export const WEBHOOK_ROUTES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'controllers',
    level: 'build',
    principles: ['secure-by-default', 'least-privilege'],
    label: 'The two controllers',
    summary:
      "`@leyyo/webhook-http` gives the owners of a service their webhooks as routes: register and manage endpoints, read messages, deliveries and attempts, replay. The application declares the controllers, so the routes are its own and say who may call them: `WebhookControllers({ ownerOf, testType })` (`WebhookControllerOptions`) returns two classes, `endpoints` (serving `WebhookEndpointApi`) and `deliveries` (serving `WebhookDeliveryApi`), and the application extends each with its own `@Controller()`, `@Authenticate()` (and permissions, if it wants) and FQN, like `EntityController`. A class of Leyyo's own FQN scope would be left out of the start's check of unsecured routes, which these must never be. `ownerOf` (`WebhookOwnerOf`) is required: it finds the owner of the call (a tenant, an app, a user) in the call itself, its claims or its caller, given the `HandlerContext`; every route acts for that owner, never for one named in the body, and `undefined` answers 401 (`UnauthorizedError`). A call without credentials is 401 `UnauthorizedError` before that, one with a wrong key the error of the security scheme (`CredentialsInvalidError`, 401). Without `ownerOf`, `WebhookControllers` throws `leyyo.webhook.http.no-owner-of`. `testType` names the event type of `send-test` (`webhooks.test-sent` by default). The secret of a new endpoint is in the answer of `POST /endpoints` only; `GET /endpoints` (`{ items, pagination }`, 20 by default) and every other read leave it out. The routes are split into two contracts, so neither has more than ten routes; all of them live under `/webhooks`, below the service's context path. Until 0.1.1 one `WebhookController(options)` served one `WebhookApi`.",
    examples: [
      {
        id: 'webhook-routes-setup',
        title: 'Let each partner register its own webhook',
        intro:
          'Until now Velo’s support team registered partner URLs by hand from tickets. The billing service declares the two controllers of `@leyyo/webhook-http`, and a partner’s admin page registers its own endpoint. Why the service declares them, and not the package: the service owns its paths, its `@Authenticate()` and the FQN of its routes, and `ownerOf` says who the caller acts for. `request` is a call of Velo’s signed-in admin page (an `org-key` header here, a JWT in a real service).',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${SERVICE}

const created = await request('POST /webhooks/endpoints', { url: 'https://hooks.acme.example/in', types: ['invoices.*'], description: 'Accounting' });
out('created.status', created.status);
const endpoint = created.body['endpoint']; // the secret is in created.body['secret'], this once
out('endpoint.owner', endpoint['owner']);
out('endpoint.status', endpoint['status']);
${STOP}`,
      },
    ],
    nest: 'A controller written per project, with the owner taken from `req.user` by hand; nothing keeps a route from reading another tenant’s rows.',
  },
  {
    id: 'endpoints',
    level: 'build',
    principles: ['least-privilege'],
    label: 'The routes of the endpoints',
    summary:
      "`WebhookEndpointApi`: `GET /endpoints?limit&offset` (the owner's endpoints, the oldest first), `POST /endpoints` (201, `CreatedEndpoint` with the secret shown only here; body `CreateEndpointRequest`: `url`, `types`, `description`), `GET /endpoints/:endpointId` (never the secret), `PATCH /endpoints/:endpointId` (`UpdateEndpointRequest`: `url`, `types`, or `description`, `null` clears it), `DELETE /endpoints/:endpointId` (204; its waiting deliveries die, and a read after it is 404 `WebhookRecordNotFoundError`), `POST .../pause` (`PauseEndpointRequest`: `{ ms }`, or until resumed), `POST .../resume` (active again, failures forgotten; also after a `disable`), `POST .../disable` (by its owner: `disabledReason` `owner`), `POST .../rotate-secret` (`RotatedSecret`, `{ secret }`; the old secret signs for a day) and `POST .../send-test` (202; a message of `testType` to this endpoint alone, whatever its types, through `endpointIds` of `webhooks.emit`; `QueuedDeliveries`: `messageId`, `deliveryIds`). Every route answers the endpoint as it is now. The input classes are `EndpointListQuery`, `CreateEndpointBody`, `EndpointPath`, `UpdateEndpointBody` and `PauseEndpointBody`. A URL the rules refuse (a local or private address, as the address guard sees it), an event type that is not valid or no type at all answers 400 with the error of `@leyyo/webhook` (`WebhookUrlInvalidError`, `WebhookTypeInvalidError`), on `POST` and `PATCH` alike; an input that does not fit its field (a `limit` that is no number, a `?status=` that is no delivery status) is 422 `ValidationError`, as on every route of a contract.",
    examples: [
      {
        id: 'webhook-routes-endpoints',
        title: 'Hold the calls while a partner moves its server',
        intro:
          'Acme moves its receiver to a new host tonight. Its admin page pauses the endpoint for an hour, points it at the new address and resumes it, so no call fails in between and none is lost: deliveries wait out a pause. The service is the one of the first example; `id` is the id of Acme’s endpoint.',
        kind: 'run',
        logs: false,
        code: `${HIDDEN_SERVICE}
const created = await request('POST /webhooks/endpoints', { url: 'https://hooks.acme.example/in', types: ['invoices.*'] }); // hide
const id = created.body['endpoint']['id'] as string; // hide

const paused = await request(\`POST /webhooks/endpoints/\${id}/pause\`, { ms: 3_600_000 });
out('paused.body.status', paused.body['status']);

const moved = await request(\`PATCH /webhooks/endpoints/\${id}\`, { url: 'https://hooks.new.acme.example/in' });
out('moved.body.url', moved.body['url']);

const resumed = await request(\`POST /webhooks/endpoints/\${id}/resume\`, {});
out('resumed.body.status', resumed.body['status']);
${STOP}`,
      },
      {
        id: 'webhook-routes-endpoints-refused',
        title: 'An address inside the network is refused',
        intro:
          'A sign-up form is open to anyone, and someone registers `https://10.0.0.1/in`, hoping the billing service will call into its own network for them. The route answers 400 before anything is saved. The service is the one of the first example.',
        kind: 'run',
        logs: false,
        code: `${HIDDEN_SERVICE}

const answer = await request('POST /webhooks/endpoints', { url: 'https://10.0.0.1/in', types: ['*'] });
out('answer.status', answer.status);
out('answer.body.name', answer.body['name']);
${STOP}`,
      },
    ],
    nest: 'A REST controller per project with `class-validator` DTOs; the secret often comes back in every read.',
  },
  {
    id: 'owners',
    level: 'scale',
    principles: ['least-privilege', 'privacy-by-design'],
    label: 'The owner of a call',
    summary:
      "Every route reads its records through the owner of the call: an endpoint, a message or a delivery of another owner answers 404 (`WebhookRecordNotFoundError`), exactly as one that never was, so a caller learns nothing of another owner's ids. That holds for every route that takes an id (read, change, delete, rotate the secret, its deliveries, a message, its replay, the attempts of a delivery); a replay to an endpoint of another owner is 404 too, and the lists show only the owner's records (another owner's list is empty, `total: 0`). Who may call the routes at all is the application's security on its classes (`@Authenticate()`, a permission such as `webhooks:manage`); which records a call reaches is `ownerOf`. Map the owner to what the service isolates by: the org of a token's claims for a multi-tenant service, the client id for an API of apps, one constant for a service without owners. `GET /public-keys` is the exception: the keys are the service's, not an owner's, so only the class's security decides who reads them.",
    examples: [
      {
        id: 'webhook-routes-owners',
        title: 'Another org guesses an endpoint id',
        intro:
          'The bikeshop got hold of the id of Velo’s endpoint from a screenshot in a forum post and tries to read it. It gets 404, the answer it would get for an id that does not exist, so it can’t even tell that the id is real. Why every route goes through `ownerOf`: one forgotten `where org = …` in a hand-written controller is how one tenant reads another’s data. The third argument of `request` signs the call in as that org. The service is the one of the first example; `id` is the id of Velo’s endpoint.',
        kind: 'run',
        logs: false,
        code: `${HIDDEN_SERVICE}
const created = await request('POST /webhooks/endpoints', { url: 'https://hooks.acme.example/in', types: ['*'] }); // hide
const id = created.body['endpoint']['id'] as string; // hide

const asBikeshop = await request(\`GET /webhooks/endpoints/\${id}\`, undefined, 'org-bikeshop');
out('asBikeshop', \`\${asBikeshop.status} \${asBikeshop.body['name']}\`);

const asVelo = await request(\`GET /webhooks/endpoints/\${id}\`);
out('asVelo.status', asVelo.status);
${STOP}`,
      },
    ],
    nest: 'A `where: { tenantId }` added by hand to each query, or a guard per route; one forgotten route leaks.',
  },
  {
    id: 'deliveries',
    level: 'scale',
    principles: ['single-source'],
    label: 'Messages, deliveries and replay',
    summary:
      '`WebhookDeliveryApi`: `GET /endpoints/:endpointId/deliveries?status&limit&offset` (the latest first; `status` one of `DeliveryStatus`, else 422 `ValidationError` as any input that does not fit its field), `GET /messages/:messageId` (`WebhookMessage`, with its body exactly as it was sent; a test message carries `endpointId` and `sentAt` in its data), `GET /messages/:messageId/deliveries` (one per endpoint the emit reached: their ids derive from the message and the endpoint, since `@leyyo/webhook` 0.1.9, so a keyed emit run twice never lists two), `POST /messages/:messageId/replay` (202, `ReplayRequest`: `{ endpointId }` for one endpoint, else every endpoint that takes it; the same `webhook-id` as the first call, and a new delivery with an id of its own, so a receiver that drops repeats by `webhook-id` within its window drops it too), `GET /deliveries/:deliveryId` (`WebhookDelivery`: `id`, `messageId`, `endpointId`, `owner`, `status`, `attempt`, `lastStatus`, `createdAt`, `doneAt`, ..., without the claim of the pod that sends it), `GET /deliveries/:deliveryId/attempts` (`WebhookAttempt`: its tries still kept, with the status, the duration and the start of the answer) and `GET /public-keys` (`PublicKeys`: the `whpk_` keys of `WEBHOOK_SIGNING_KEYS`, `{ publicKeys: [] }` without them). The input classes are `EndpointDeliveriesQuery`, `MessagePath`, `MessageDeliveriesQuery`, `ReplayBody` and `DeliveryPath`. Lists answer `{ items, pagination }` and take `limit` (1 to 100, 20 by default) and `offset`, corrected rather than refused (`limit=500` lists 100); the attempts answer `{ items, pagination: {} }`, since they are not paged.',
    examples: [
      {
        id: 'webhook-routes-deliveries',
        title: 'The partner says the test call never came',
        intro:
          'Acme’s developer says the test call never reached them. Velo’s admin page sends one and opens what happened to it: the delivery, then each try with the status Acme answered. In a service `WebhookHost` sends the due deliveries every second; here a round runs out of sight, and Acme’s receiver answers 200. The service is the one of the first example; `id` is the id of Acme’s endpoint.',
        kind: 'run',
        logs: false,
        code: `${HIDDEN_SERVICE}
const created = await request('POST /webhooks/endpoints', { url: 'https://hooks.acme.example/in', types: ['invoices.*'] }); // hide
const id = created.body['endpoint']['id'] as string; // hide

const test = await request(\`POST /webhooks/endpoints/\${id}/send-test\`, {});
out('test.status', test.status);
await webhooks.runDue(new Date()); // hide

const [deliveryId] = test.body['deliveryIds'] as string[];
const delivery = await request(\`GET /webhooks/deliveries/\${deliveryId}\`);
out('delivery', { status: delivery.body['status'], attempt: delivery.body['attempt'], lastStatus: delivery.body['lastStatus'] });

const attempts = await request(\`GET /webhooks/deliveries/\${deliveryId}/attempts\`);
out('attempts', attempts.body['items'].map((a: { attempt: number; status: number }) => ({ attempt: a.attempt, status: a.status })));
${STOP}`,
      },
      {
        id: 'webhook-routes-replay',
        title: 'Send a message again after the partner lost it',
        intro:
          'Acme’s receiver answered 200 but lost the invoice in a crash, and Acme asks for the message once more. It comes with the same `webhook-id`, so a receiver that did keep it drops the repeat. The service is the one of the first example; `id` is the id of Acme’s endpoint and `messageId` that of the lost message.',
        kind: 'run',
        logs: false,
        code: `${HIDDEN_SERVICE}
const created = await request('POST /webhooks/endpoints', { url: 'https://hooks.acme.example/in', types: ['invoices.*'] }); // hide
const id = created.body['endpoint']['id'] as string; // hide
const test = await request(\`POST /webhooks/endpoints/\${id}/send-test\`, {}); // hide
const messageId = test.body['messageId'] as string; // hide
await webhooks.runDue(new Date()); // hide

const replay = await request(\`POST /webhooks/messages/\${messageId}/replay\`, { endpointId: id });
out('replay.status', replay.status);
await webhooks.runDue(new Date()); // hide

const sent = await request(\`GET /webhooks/endpoints/\${id}/deliveries?status=succeeded\`);
out('sent.body.pagination.total', sent.body['pagination']['total']);
${STOP}`,
      },
    ],
    nest: 'Delivery logs, if any, are a table and a controller of the project’s own.',
  },
  {
    id: 'clients',
    level: 'scale',
    principles: ['single-source', 'dry'],
    label: 'Front ends and other services',
    summary:
      'The shapes of the routes are in `@leyyo/webhook-types`, a package with no runtime code but the literal lists and no dependencies, neither Node.js nor DOM types, so a front end installs it and never writes them again: `WebhookEndpoint` (an endpoint without its secrets), `CreatedEndpoint`, `RotatedSecret`, `WebhookMessage`, `WebhookDelivery`, `WebhookAttempt`, `QueuedDeliveries`, `PublicKeys`, and the bodies `CreateEndpointRequest`, `UpdateEndpointRequest`, `PauseEndpointRequest`, `ReplayRequest`. Its literal lists are `EndpointStatusItems` (`active`, `paused`, `disabled`), `DisableReasonItems` (`owner`, `gone`, `failing`) and `DeliveryStatusItems` (`pending`, `failed`, `succeeded`, `dead`), with their texts in its `assets/i18n` under `leyyo.webhook.EndpointStatus`, `leyyo.webhook.DisableReason` and `leyyo.webhook.DeliveryStatus`, so a screen shows `Disabled by its owner` from the value. The FQNs of the types (`leyyo.webhook.WebhookEndpoint`, ...) come from `"leyyo": { "fqn": "leyyo.webhook" }` of its package.json, for `leyyo gen`. Another service calls the routes with `@Remote`, extending `WebhookEndpointApi` and `WebhookDeliveryApi`. The screens themselves are not leyyo\'s business.',
    examples: [
      {
        id: 'webhook-routes-angular',
        title: 'The partner settings page in Angular',
        intro:
          'Velo’s partner settings page is an Angular app. It takes the request and answer shapes from `@leyyo/webhook-types`, so it never declares them again, and a status the backend adds shows up in its select with its text.',
        kind: 'code',
        code: `// src/app/webhooks/webhook-endpoints.service.ts
import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreatedEndpoint, CreateEndpointRequest, WebhookDelivery, WebhookEndpoint } from '@leyyo/webhook-types';
import { DeliveryStatusItems } from '@leyyo/webhook-types';

@Injectable({ providedIn: 'root' })
export class WebhookEndpointsService {
  private readonly _http = inject(HttpClient);

  create(body: CreateEndpointRequest) {
    return this._http.post<CreatedEndpoint>('/billing/webhooks/endpoints', body); // show the secret once
  }

  deadOf(endpoint: WebhookEndpoint) {
    return this._http.get<{ items: WebhookDelivery[] }>(\`/billing/webhooks/endpoints/\${endpoint.id}/deliveries\`, {
      params: { status: 'dead' },
    });
  }
}

// a select of the list; its labels: 'leyyo.webhook.DeliveryStatus.' + value
export const STATUS_FILTERS = DeliveryStatusItems;`,
        result:
          'The front end compiles against the same types the service answers with; a status added to the literal shows up in the select with its text.',
      },
      {
        id: 'webhook-routes-remote',
        title: 'Velo’s admin service registers endpoints for a partner',
        intro:
          'Velo’s onboarding service sets up a new partner in one go, its webhook included, so it calls the billing service’s routes with the same contract the routes are made of. Why the token is exchanged and not forwarded or replaced by a service token: the billing service still sees the caller’s org in the claims, so `ownerOf` finds the same owner as for a call from the front end.',
        kind: 'code',
        code: `// src/partners/billing-webhooks.remote.ts
import { config, defineNamespace, Fqn } from '@leyyo/core';
import { oidcTokenExchange, Remote } from '@leyyo/http';
import { WebhookEndpointApi } from '@leyyo/webhook-http';
import { BillingConfig } from './billing.config';

const FQN = defineNamespace('velo.admin');

// The caller's token is exchanged for one of the billing service, so the owner stays the caller's
@Fqn(FQN)
@Remote({ baseUrl: () => config.get(BillingConfig).url, tokenProvider: oidcTokenExchange({ ... }) })
export class BillingWebhooks extends WebhookEndpointApi {}

// src/partners/onboarding.service.ts, with BillingWebhooks injected
const { endpoint, secret } = await this.billingWebhooks.create({ url: 'https://hooks.acme.example/in', types: ['invoices.*'] });`,
        result:
          'The calls go to `/webhooks/...` of the billing service with a token of the caller; `ownerOf` there finds the owner in its claims, as for a call from a front end.',
      },
    ],
    nest: 'Front-end interfaces copied from the backend by hand, or generated from an OpenAPI file per release.',
  },
];

/** The 17 routes, for the table of the page. */
export const WEBHOOK_ROUTES: readonly {
  api: string;
  method: string;
  path: string;
  does: string;
}[] = [
  {
    api: 'WebhookEndpointApi',
    method: 'GET',
    path: '/endpoints?limit&offset',
    does: 'the endpoints of the owner, the oldest first',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'POST',
    path: '/endpoints',
    does: 'registers one; 201 with its secret, shown only here',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'GET',
    path: '/endpoints/:endpointId',
    does: 'one endpoint, never its secret',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'PATCH',
    path: '/endpoints/:endpointId',
    does: 'changes `url`, `types` or `description` (`null` clears it)',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'DELETE',
    path: '/endpoints/:endpointId',
    does: 'removes it; 204; its waiting deliveries die',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'POST',
    path: '/endpoints/:endpointId/pause',
    does: '`{ ms }`, or until resumed',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'POST',
    path: '/endpoints/:endpointId/resume',
    does: 'active again, its failures forgotten',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'POST',
    path: '/endpoints/:endpointId/disable',
    does: 'disabled by its owner',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'POST',
    path: '/endpoints/:endpointId/rotate-secret',
    does: 'a new secret, shown only here; the old one signs for a day',
  },
  {
    api: 'WebhookEndpointApi',
    method: 'POST',
    path: '/endpoints/:endpointId/send-test',
    does: '202; a test message to it alone, whatever its types',
  },
  {
    api: 'WebhookDeliveryApi',
    method: 'GET',
    path: '/public-keys',
    does: 'the `whpk_` keys of the `v2a` signatures; empty without them',
  },
  {
    api: 'WebhookDeliveryApi',
    method: 'GET',
    path: '/endpoints/:endpointId/deliveries',
    does: 'its deliveries, the latest first; `?status=dead`',
  },
  {
    api: 'WebhookDeliveryApi',
    method: 'GET',
    path: '/messages/:messageId',
    does: 'one message, with its body as it was sent',
  },
  {
    api: 'WebhookDeliveryApi',
    method: 'GET',
    path: '/messages/:messageId/deliveries',
    does: 'its deliveries',
  },
  {
    api: 'WebhookDeliveryApi',
    method: 'POST',
    path: '/messages/:messageId/replay',
    does: '202; again with its `webhook-id`, `{ endpointId }` for one',
  },
  {
    api: 'WebhookDeliveryApi',
    method: 'GET',
    path: '/deliveries/:deliveryId',
    does: 'one delivery, without its claim',
  },
  {
    api: 'WebhookDeliveryApi',
    method: 'GET',
    path: '/deliveries/:deliveryId/attempts',
    does: 'its tries still kept: status, duration, the start of the answer',
  },
];

/** The exported names of `@leyyo/webhook-http` and `@leyyo/webhook-types`. */
export const WEBHOOK_ROUTES_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'WebhookControllers',
    does: '`@leyyo/webhook-http`: `WebhookControllers({ ownerOf, testType })` gives `{ endpoints, deliveries }`, the two classes the application extends',
  },
  { name: 'WebhookControllerOptions', does: '`ownerOf` (required) and `testType`' },
  {
    name: 'WebhookOwnerOf',
    does: '`(ctx) => owner | undefined`, sync or async; `undefined` answers 401',
  },
  {
    name: 'WebhookEndpointApi',
    does: 'the contract of the ten routes of the endpoints, at `/webhooks`',
  },
  {
    name: 'WebhookDeliveryApi',
    does: 'the contract of the public keys, messages, deliveries and attempts, at `/webhooks`',
  },
  { name: 'EndpointListQuery', does: '`limit`, `offset`' },
  { name: 'CreateEndpointBody', does: '`url`, `types`, `description`' },
  { name: 'EndpointPath', does: '`endpointId`' },
  { name: 'UpdateEndpointBody', does: '`endpointId`, `url`, `types`, `description`' },
  { name: 'PauseEndpointBody', does: '`endpointId`, `ms`' },
  { name: 'EndpointDeliveriesQuery', does: '`endpointId`, `status`, `limit`, `offset`' },
  { name: 'MessagePath', does: '`messageId`' },
  { name: 'MessageDeliveriesQuery', does: '`messageId`, `limit`, `offset`' },
  { name: 'ReplayBody', does: '`messageId`, `endpointId`' },
  { name: 'DeliveryPath', does: '`deliveryId`' },
  { name: 'WebhookEndpoint', does: '`@leyyo/webhook-types`: an endpoint without its secrets' },
  { name: 'CreatedEndpoint', does: 'a new endpoint and its `secret`, shown once' },
  { name: 'RotatedSecret', does: 'a new `secret`, shown once' },
  { name: 'WebhookMessage', does: 'a message with its body as it was sent' },
  { name: 'WebhookDelivery', does: 'a message on its way to one endpoint' },
  { name: 'WebhookAttempt', does: 'one try of a delivery' },
  { name: 'QueuedDeliveries', does: 'what a replay or a test made: `messageId`, `deliveryIds`' },
  { name: 'PublicKeys', does: '`publicKeys`: the `whpk_` keys' },
  { name: 'CreateEndpointRequest', does: 'the body of `POST /endpoints`' },
  { name: 'UpdateEndpointRequest', does: 'the body of `PATCH /endpoints/:endpointId`' },
  { name: 'PauseEndpointRequest', does: 'the body of `POST .../pause`' },
  { name: 'ReplayRequest', does: 'the body of `POST .../replay`' },
  { name: 'EndpointStatus', does: '`active`, `paused`, `disabled` (`EndpointStatusItems`)' },
  { name: 'DisableReason', does: '`owner`, `gone`, `failing` (`DisableReasonItems`)' },
  {
    name: 'DeliveryStatus',
    does: '`pending`, `failed`, `succeeded`, `dead` (`DeliveryStatusItems`)',
  },
];
