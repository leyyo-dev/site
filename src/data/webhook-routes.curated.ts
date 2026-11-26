/**
 * The webhook routes page (`/webhook-routes/`): `@leyyo/webhook-http` 0.1.4 (the routes of 0.1.2) and
 * `@leyyo/webhook-types` of leyyo/webhook-mono. The two controllers an application declares with
 * its own `@Controller()` and `@Authenticate()` (`WebhookControllers({ ownerOf })`); the routes of
 * the endpoints (`WebhookEndpointApi`); the owner of a call and the records of another owner;
 * messages, deliveries, attempts, replay and the public keys (`WebhookDeliveryApi`); lists and
 * wrong input; front ends and other services.
 *
 * The examples call the routes in memory with `app.inject` of `@leyyo/test`, behind the plain
 * security provider of `@leyyo/security` with a scheme that reads an `org-key` header (a real
 * service uses JWTs). The webhooks themselves are kept in the memory store and sent to the memory
 * receiver. Each example runs in a process of its own (`isolate`): the security provider is one per
 * process, as in an application.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

const IMPORTS = `import { AUTH_CLAIMS, CALL_REQUEST, asl, defineNamespace, Fqn } from '@leyyo/core';
import { MemoryHttpClientProvider } from '@leyyo/http/testing';
import { dataProtection, keyRing } from '@leyyo/protect';
import { MemoryKeyStore } from '@leyyo/protect/testing';
import { Authenticate, CredentialsInvalidError, PlainSecurityProvider } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';
import { webhooks } from '@leyyo/webhook';
import { memoryWebhookReceiver, memoryWebhookStore } from '@leyyo/webhook/testing';
import { WebhookControllers } from '@leyyo/webhook-http';`;

/**
 * The service of the examples: a scheme that maps an `org-key` header to the claims of an org, the
 * two controllers, and a test application with the memory store and receiver; `call` sends a
 * request as an org.
 */
const SERVICE = `const FQN = defineNamespace('velo.billing');
const KEYS: Record<string, string> = { 'key-velo': 'org-velo', 'key-bikeshop': 'org-bikeshop' }; // a real service: JWTs

// Once at startup: the security provider, here a scheme that reads an org key.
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

// The routes, declared by the service with its own security and FQNs.
const hooks = WebhookControllers({ ownerOf: () => asl.find(AUTH_CLAIMS)?.['org'] as string | undefined });

@Fqn(FQN)
@Controller()
@Authenticate()
class HookEndpointsController extends hooks.endpoints {}

@Fqn(FQN)
@Controller()
@Authenticate()
class HookDeliveriesController extends hooks.deliveries {}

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
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
const call = async (method: Method, path: string, key: string | null = 'key-velo', body?: unknown) => {
  const answer = await app.inject({ method, path: \`/webhooks\${path}\`, headers: key === null ? {} : { 'org-key': key }, ...(body === undefined ? {} : { body }) });
  return { status: answer.status, body: answer.body as Record<string, any> };
};
const nameOf = (answer: { status: number; body: Record<string, any> }) => \`\${answer.status} \${answer.body?.['name'] ?? ''}\`.trim();`;

export const WEBHOOK_ROUTES_SECTIONS: readonly PiiSink[] = [
  {
    id: 'controllers',
    level: 'beginner',
    principles: ['secure-by-default', 'least-privilege'],
    label: 'The two controllers',
    summary:
      "`@leyyo/webhook-http` gives the owners of a service their webhooks as routes: register and manage endpoints, read messages, deliveries and attempts, replay. The application declares the controllers, so the routes are its own and say who may call them: `WebhookControllers({ ownerOf, testType })` (`WebhookControllerOptions`) returns two classes, `endpoints` (serving `WebhookEndpointApi`) and `deliveries` (serving `WebhookDeliveryApi`), and the application extends each with its own `@Controller()`, `@Authenticate()` (and permissions, if it wants) and FQN, like `EntityController`. A class of Leyyo's own FQN scope would be left out of the start's check of unsecured routes, which these must never be. `ownerOf` (`WebhookOwnerOf`) is required: it finds the owner of the call (a tenant, an app, a user) in the call itself, its claims or its caller, given the `HandlerContext`; every route acts for that owner, never for one named in the body, and `undefined` answers 401 (`UnauthorizedError`). Without it `WebhookControllers` throws `leyyo.webhook.http.no-owner-of`. `testType` names the event type of `send-test` (`webhooks.test-sent` by default). The routes are split into two contracts, so neither has more than ten routes; all of them live under `/webhooks`, below the service's context path. Until 0.1.1 one `WebhookController(options)` served one `WebhookApi`.",
    examples: [
      {
        id: 'webhook-routes-setup',
        title: 'Register an endpoint over HTTP',
        intro:
          'The owner comes from the claims the scheme set; the body names none. The secret is in the answer of `POST /endpoints` only.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}
import { DeveloperError } from '@leyyo/core';

${SERVICE}
const created = await call('POST', '/endpoints', 'key-velo', { url: 'https://hooks.acme.example/in', types: ['invoices.*'], description: 'Accounting' });
out('POST /endpoints', {
  status: created.status,
  owner: created.body['endpoint']['owner'],
  endpointStatus: created.body['endpoint']['status'],
  secret: \`\${String(created.body['secret']).slice(0, 6)}…\`,
});
const list = await call('GET', '/endpoints');
out('GET /endpoints', { status: list.status, count: list.body['items'].length, pagination: list.body['pagination'], hasSecret: JSON.stringify(list.body).includes('secret') });
out('no key', nameOf(await call('GET', '/endpoints', null)));
out('a wrong key', nameOf(await call('GET', '/endpoints', 'key-guess')));
try {
  WebhookControllers({} as Parameters<typeof WebhookControllers>[0]);
} catch (e) {
  out('WebhookControllers without ownerOf', e instanceof DeveloperError ? e.code : String(e));
}
await app.stop();`,
      },
    ],
    nest: 'A controller written per project, with the owner taken from `req.user` by hand; nothing keeps a route from reading another tenant’s rows.',
  },
  {
    id: 'endpoints',
    level: 'beginner',
    principles: ['least-privilege'],
    label: 'The routes of the endpoints',
    summary:
      "`WebhookEndpointApi`: `GET /endpoints?limit&offset` (the owner's endpoints, the oldest first), `POST /endpoints` (201, `CreatedEndpoint` with the secret shown only here; body `CreateEndpointRequest`: `url`, `types`, `description`), `GET /endpoints/:endpointId` (never the secret), `PATCH /endpoints/:endpointId` (`UpdateEndpointRequest`: `url`, `types`, or `description`, `null` clears it), `DELETE /endpoints/:endpointId` (204; its waiting deliveries die), `POST .../pause` (`PauseEndpointRequest`: `{ ms }`, or until resumed), `POST .../resume` (active again, failures forgotten), `POST .../disable` (by its owner), `POST .../rotate-secret` (`RotatedSecret`; the old secret signs for a day) and `POST .../send-test` (202; a message of `testType` to this endpoint alone, whatever its types, through `endpointIds` of `webhooks.emit`; `QueuedDeliveries`: `messageId`, `deliveryIds`). The input classes are `EndpointListQuery`, `CreateEndpointBody`, `EndpointPath`, `UpdateEndpointBody` and `PauseEndpointBody`. A URL the rules refuse, an event type that is not valid or no type at all answers 400 with the error of `@leyyo/webhook` (`WebhookUrlInvalidError`, `WebhookTypeInvalidError`); an input that does not fit its field (a `limit` that is no number, a `?status=` that is no delivery status) is 422 `ValidationError`, as on every route of a contract.",
    examples: [
      {
        id: 'webhook-routes-endpoints',
        title: 'Managing an endpoint',
        intro:
          'Each route answers the endpoint as it is now; a URL or a type the rules refuse is 400 with the error’s name.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${SERVICE}
const { body } = await call('POST', '/endpoints', 'key-velo', { url: 'https://hooks.acme.example/in', types: ['invoices.*'], description: 'Accounting' });
const id = body['endpoint']['id'] as string;
const show = async (method: Method, path: string, sent?: unknown) => {
  const answer = await call(method, \`/endpoints/\${id}\${path}\`, 'key-velo', sent);
  if (answer.status >= 400 || answer.body === undefined) return nameOf(answer);
  const e = answer.body;
  return { status: answer.status, ...(e['status'] === undefined ? { keys: Object.keys(e) } : { endpoint: e['status'], types: e['types'], description: e['description'] ?? null, disabledReason: e['disabledReason'] ?? null }) };
};
out('PATCH', await show('PATCH', '', { types: ['invoices.*', 'rentals.*'], description: null }));
out('POST /pause', await show('POST', '/pause', { ms: 3_600_000 }));
out('POST /resume', await show('POST', '/resume', {}));
out('POST /disable', await show('POST', '/disable', {}));
out('POST /resume again', await show('POST', '/resume', {}));
out('POST /rotate-secret', await show('POST', '/rotate-secret', {}));
out('POST /send-test', await show('POST', '/send-test', {}));
out('PATCH a local URL', await show('PATCH', '', { url: 'http://localhost/in' }));
out('PATCH no types', await show('PATCH', '', { types: [] }));
out('POST a private IP', nameOf(await call('POST', '/endpoints', 'key-velo', { url: 'https://10.0.0.1/in', types: ['*'] })));
out('DELETE', await show('DELETE', ''));
out('GET after it', await show('GET', ''));
await app.stop();`,
      },
    ],
    nest: 'A REST controller per project with `class-validator` DTOs; the secret often comes back in every read.',
  },
  {
    id: 'owners',
    level: 'expert',
    principles: ['least-privilege', 'privacy-by-design'],
    label: 'The owner of a call',
    summary:
      "Every route reads its records through the owner of the call: an endpoint, a message or a delivery of another owner answers 404 (`WebhookRecordNotFoundError`), exactly as one that never was, so a caller learns nothing of another owner's ids. A replay to an endpoint of another owner is 404 too, and the lists show only the owner's records. Who may call the routes at all is the application's security on its classes (`@Authenticate()`, a permission such as `webhooks:manage`); which records a call reaches is `ownerOf`. Map the owner to what the service isolates by: the org of a token's claims for a multi-tenant service, the client id for an API of apps, one constant for a service without owners. `GET /public-keys` is the exception: the keys are the service's, not an owner's, so only the class's security decides who reads them.",
    examples: [
      {
        id: 'webhook-routes-owners',
        title: 'Another owner’s endpoint',
        intro:
          'The bikeshop knows the id of Velo’s endpoint; every route answers as if there were none.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${SERVICE}
const { body } = await call('POST', '/endpoints', 'key-velo', { url: 'https://hooks.acme.example/in', types: ['*'] });
const id = body['endpoint']['id'] as string;
await call('POST', \`/endpoints/\${id}/send-test\`, 'key-velo', {});
const [delivery] = (await call('GET', \`/endpoints/\${id}/deliveries\`)).body['items'];
const result: Record<string, string> = {};
for (const [method, path] of [
  ['GET', \`/endpoints/\${id}\`],
  ['PATCH', \`/endpoints/\${id}\`],
  ['DELETE', \`/endpoints/\${id}\`],
  ['POST', \`/endpoints/\${id}/rotate-secret\`],
  ['GET', \`/endpoints/\${id}/deliveries\`],
  ['GET', \`/messages/\${delivery['messageId']}\`],
  ['POST', \`/messages/\${delivery['messageId']}/replay\`],
  ['GET', \`/deliveries/\${delivery['id']}/attempts\`],
] as const) {
  result[\`\${method} \${path.replace(/(ep|msg|dlv)_[0-9a-f-]+/g, '$1_…')}\`] = nameOf(await call(method, path, 'key-bikeshop', method === 'GET' || method === 'DELETE' ? undefined : {}));
}
out('as the bikeshop', result);
out('the bikeshop’s list', (await call('GET', '/endpoints', 'key-bikeshop')).body['pagination']);
out('still there for Velo', (await call('GET', \`/endpoints/\${id}\`)).status);
await app.stop();`,
      },
    ],
    nest: 'A `where: { tenantId }` added by hand to each query, or a guard per route; one forgotten route leaks.',
  },
  {
    id: 'deliveries',
    level: 'expert',
    principles: ['single-source'],
    label: 'Messages, deliveries and replay',
    summary:
      '`WebhookDeliveryApi`: `GET /endpoints/:endpointId/deliveries?status&limit&offset` (the latest first; `status` one of `DeliveryStatus`, else 422 `ValidationError` as any input that does not fit its field), `GET /messages/:messageId` (`WebhookMessage`, with its body exactly as it was sent), `GET /messages/:messageId/deliveries`, `POST /messages/:messageId/replay` (202, `ReplayRequest`: `{ endpointId }` for one endpoint, else every endpoint that takes it; the same `webhook-id`), `GET /deliveries/:deliveryId` (`WebhookDelivery`, without the claim of the pod that sends it), `GET /deliveries/:deliveryId/attempts` (`WebhookAttempt`: its tries still kept, with the status, the duration and the start of the answer) and `GET /public-keys` (`PublicKeys`: the `whpk_` keys of `WEBHOOK_SIGNING_KEYS`, empty without them). The input classes are `EndpointDeliveriesQuery`, `MessagePath`, `MessageDeliveriesQuery`, `ReplayBody` and `DeliveryPath`. Lists answer `{ items, pagination }` and take `limit` (1 to 100, 20 by default) and `offset`, corrected rather than refused; the attempts answer `{ items, pagination: {} }`, since they are not paged.',
    examples: [
      {
        id: 'webhook-routes-deliveries',
        title: 'A test call, its delivery, its replay',
        intro:
          'The sender runs a round by hand between the calls; in a service `WebhookHost` does it every second.',
        kind: 'run',
        logs: false,
        code: `${IMPORTS}

${SERVICE}
const { body } = await call('POST', '/endpoints', 'key-velo', { url: 'https://hooks.acme.example/in', types: ['invoices.*'] });
const id = body['endpoint']['id'] as string;
const test = await call('POST', \`/endpoints/\${id}/send-test\`, 'key-velo', {});
out('POST /send-test', { status: test.status, deliveries: test.body['deliveryIds'].length });
await webhooks.runDue(new Date());

const messageId = test.body['messageId'] as string;
const message = await call('GET', \`/messages/\${messageId}\`);
out('GET /messages/:messageId', { status: message.status, type: message.body['type'], data: { ...JSON.parse(message.body['body'])['data'], endpointId: '…', sentAt: '…' } });
const deliveryId = test.body['deliveryIds'][0] as string;
const delivery = await call('GET', \`/deliveries/\${deliveryId}\`);
out('GET /deliveries/:deliveryId', { status: delivery.status, delivery: delivery.body['status'], attempt: delivery.body['attempt'], lastStatus: delivery.body['lastStatus'], fields: Object.keys(delivery.body).sort() });
const attempts = await call('GET', \`/deliveries/\${deliveryId}/attempts\`);
out('GET .../attempts', { items: attempts.body['items'].map((a: Record<string, unknown>) => ({ attempt: a['attempt'], status: a['status'] })), pagination: attempts.body['pagination'] });

const replay = await call('POST', \`/messages/\${messageId}/replay\`, 'key-velo', { endpointId: id });
out('POST /replay', { status: replay.status, deliveries: replay.body['deliveryIds'].length });
await webhooks.runDue(new Date());
out('the same webhook-id twice', receiver.calls.map((c) => c.headers['webhook-id'] === messageId));

const list = await call('GET', \`/endpoints/\${id}/deliveries?status=succeeded&limit=500\`);
out('GET .../deliveries?status=succeeded&limit=500', { status: list.status, pagination: list.body['pagination'] });
out('GET .../deliveries?status=lost', nameOf(await call('GET', \`/endpoints/\${id}/deliveries?status=lost\`)));
out('GET /messages/:messageId/deliveries', (await call('GET', \`/messages/\${messageId}/deliveries\`)).body['pagination']);
out('GET /public-keys', (await call('GET', '/public-keys')).body);
await app.stop();`,
      },
    ],
    nest: 'Delivery logs, if any, are a table and a controller of the project’s own.',
  },
  {
    id: 'clients',
    level: 'expert',
    principles: ['single-source', 'dry'],
    label: 'Front ends and other services',
    summary:
      'The shapes of the routes are in `@leyyo/webhook-types`, a package with no runtime code but the literal lists and no dependencies, neither Node.js nor DOM types, so a front end installs it and never writes them again: `WebhookEndpoint` (an endpoint without its secrets), `CreatedEndpoint`, `RotatedSecret`, `WebhookMessage`, `WebhookDelivery`, `WebhookAttempt`, `QueuedDeliveries`, `PublicKeys`, and the bodies `CreateEndpointRequest`, `UpdateEndpointRequest`, `PauseEndpointRequest`, `ReplayRequest`. Its literal lists are `EndpointStatusItems` (`active`, `paused`, `disabled`), `DisableReasonItems` (`owner`, `gone`, `failing`) and `DeliveryStatusItems` (`pending`, `failed`, `succeeded`, `dead`), with their texts in its `assets/i18n` under `leyyo.webhook.EndpointStatus`, `leyyo.webhook.DisableReason` and `leyyo.webhook.DeliveryStatus`, so a screen shows `Disabled by its owner` from the value. The FQNs of the types (`leyyo.webhook.WebhookEndpoint`, ...) come from `"leyyo": { "fqn": "leyyo.webhook" }` of its package.json, for `leyyo gen`. Another service calls the routes with `@Remote`, extending `WebhookEndpointApi` and `WebhookDeliveryApi`. The screens themselves are not leyyo\'s business.',
    examples: [
      {
        id: 'webhook-routes-angular',
        title: 'An Angular service on the routes',
        intro: 'The shapes come from the types package; the text of a status from its literal.',
        kind: 'code',
        code: `import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreatedEndpoint, CreateEndpointRequest, WebhookDelivery, WebhookEndpoint } from '@leyyo/webhook-types';
import { DeliveryStatusItems } from '@leyyo/webhook-types';

@Injectable({ providedIn: 'root' })
export class WebhookEndpointsService {
  private readonly _http = inject(HttpClient);

  create(body: CreateEndpointRequest) {
    return this._http.post<CreatedEndpoint>('/billing/webhooks/endpoints', body); // show secret once
  }

  deadOf(endpoint: WebhookEndpoint) {
    return this._http.get<{ items: WebhookDelivery[] }>(\`/billing/webhooks/endpoints/\${endpoint.id}/deliveries\`, {
      params: { status: 'dead' },
    });
  }
}

export const STATUS_FILTERS = DeliveryStatusItems; // a select of the list; its labels: 'leyyo.webhook.DeliveryStatus.' + value`,
        result:
          'The front end compiles against the same types the service answers with; a status added to the literal shows up in the select with its text.',
      },
      {
        id: 'webhook-routes-remote',
        title: 'Another service manages endpoints',
        intro: 'An admin service of the same system calls the routes of the billing service.',
        kind: 'code',
        code: `import { config, defineNamespace, Fqn } from '@leyyo/core';
import { oidcTokenExchange, Remote } from '@leyyo/http';
import { WebhookEndpointApi } from '@leyyo/webhook-http';
import { BillingConfig } from './billing.config';

const FQN = defineNamespace('velo.admin');

// The caller's token is exchanged for one of the billing service, so the owner stays the caller's.
@Fqn(FQN)
@Remote({ baseUrl: () => config.get(BillingConfig).url, tokenProvider: oidcTokenExchange({ ... }) })
export class BillingWebhooks extends WebhookEndpointApi {}

// in a handler of the admin service, with BillingWebhooks injected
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
