/**
 * The address guard page (`/address-guard/`): `addressGuard` of `@leyyo/http` (2.0.29; 2.0.31 for
 * IPv6 in `allowHosts`, 2.0.32 for all of `::/8` and `fec0::/10`, and `@leyyo/http-axios` 2.0.19 with no proxy), the guard of the clients
 * that call URLs a user gave (SSRF). A client with the guard, the ranges that are refused (RFC
 * 6890), host names checked when they are resolved, `allowHosts`, the providers that support it
 * and those that refuse, the sender of `@leyyo/webhook`, and a provider of your own.
 * Nothing reaches the outside network: an IP in a URL is refused before any request, the memory
 * provider of `@leyyo/http/testing` stands for a receiver, and the one example that connects
 * resolves `localhost` and talks to a server of its own on the loopback address.
 * `npm run examples:generate address-guard` (`commands/examples.cjs`) runs them, each in a process
 * of its own (one HTTP client provider per process); their outputs go into
 * `address-guard.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const ADDRESS_GUARD_SECTIONS: readonly PiiSink[] = [
  {
    id: 'guard',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'A client for URLs a user gave',
    summary:
      'A service that calls URLs its users registered (a webhook, an import from a link, an avatar fetched from an address) calls whatever host its pod can reach: the metadata service of the cloud at `169.254.169.254`, which hands out the pod’s credentials, the services of the cluster, `localhost`. That is server-side request forgery (SSRF). `addressGuard` of an `HttpClient` connects only to public addresses: `addressGuard: true` guards every host, `{ allowHosts }` (`AddressGuardOptions`) lets chosen names through; it is off by default. An IP written in the URL is checked before the request is handed to the library, so nothing is sent. A refused request fails with `HttpClientAddressRefusedError`: 403 (`ForbiddenError`), the `host` of the URL and the `address` refused in its params (for `http://[::1]:9090` the host is `[::1]`, the address `::1`). It never reaches the receiver and is never tried again, also with a `retry` on the client, since another try reaches the same address. The guard covers the connection, not the URL: an `HttpClient` takes no query in its `baseUrl`, and redirects are never followed by any provider, so a 3xx of the receiver cannot lead the request elsewhere.',
    examples: [
      {
        id: 'address-guard-guard',
        title: 'Import rides from a link without handing out the pod’s keys',
        intro:
          'Riders moving from another app paste the link to their CSV export, and Velo fetches it. In the security review someone asked the obvious question: what if the link is `https://169.254.169.254/latest/meta-data`? On a cloud pod that address answers with the pod’s credentials. The import client now carries the guard. A stand-in receiver answers every allowed call here (hidden), so nothing leaves the machine.',
        kind: 'run',
        logs: false,
        code: `// src/imports/ride-import.service.ts
import { HttpClient, HttpClientAddressRefusedError } from '@leyyo/http';
import { MemoryHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
MemoryHttpClientProvider.create()
  .client({ timeoutMs: 1000 })
  .handle(() => ({ status: 200, headers: {}, body: new Uint8Array() }))
  .attach();
// hide-end
async function fetchExport(url: string): Promise<number> {
  // The rider chose this URL, so the client may only connect to public addresses.
  // The retry stays for flaky exports; a refused address is never tried again.
  const client = new HttpClient({ baseUrl: url, addressGuard: true, retry: { times: 3 } });
  const reply = await client.get('');
  return reply.status;
}

try {
  await fetchExport('https://169.254.169.254/latest/meta-data');
} catch (e) {
  if (!(e instanceof HttpClientAddressRefusedError)) throw e;
  out('e.message', e.message); // a 403 for the rider; nothing was sent
}

const status = await fetchExport('https://8.8.8.8/rides.csv');
out('status', status);`,
      },
    ],
    nest: 'Nothing built in: an `HttpService` calls any address; a check of the URL written by hand, which a host name resolving to `127.0.0.1` passes.',
  },
  {
    id: 'plain-http',
    principles: ['secure-by-default'],
    level: 'build',
    label: 'A plain http:// address a user gave',
    summary:
      'A user can also give an address that would leave the machine without TLS: `http://` off loopback. An `HttpClient` refuses that for every client (the transport policy); without the guard it is a mistake of the code and fails with the developer error `leyyo.core.transport.refused`, a 500 on a route. With `addressGuard` the address came from a user, so it is refused like any address the guard refuses: `HttpClientInsecureAddressError`, 403 (`ForbiddenError`), the `host` in its params, the text `{{host}} is not reached over https`. It is thrown when the client is made, so nothing was sent and trying again does not help. `insecure: { reason }` on the client still lets plain `http://` through, for a receiver that has no TLS; an `https://` address goes on to the checks of the guard.',
    examples: [
      {
        id: 'address-guard-plain-http',
        title: 'A feed link without the s',
        intro:
          'A rider pastes the link of their export as `http://exports.example.com/rides.csv`. Before, the import route answered 500 and the on-call developer was paged for what was a typo of the rider. Now the rider reads which host is the problem. A stand-in provider is attached here (hidden); nothing leaves the machine.',
        kind: 'run',
        logs: false,
        code: `// src/imports/ride-import.service.ts
import { HttpClient, HttpClientInsecureAddressError } from '@leyyo/http';
import { MemoryHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
MemoryHttpClientProvider.create()
  .client({ timeoutMs: 1000 })
  .handle(() => ({ status: 200, headers: {}, body: new Uint8Array() }))
  .attach();
// hide-end
function importClient(url: string): HttpClient {
  // The rider chose this URL: public addresses only, and only over TLS.
  return new HttpClient({ baseUrl: url, addressGuard: true });
}

try {
  importClient('http://exports.example.com/rides.csv');
} catch (e) {
  if (!(e instanceof HttpClientInsecureAddressError)) throw e;
  out('e.message', e.message); // a 403 for the rider, when the client is made
  out('e.params.host', e.params['host']);
}`,
      },
    ],
    nest: 'Nothing built in: an `HttpService` calls `http://` addresses like any other; the check is written by hand in each service that takes a URL.',
  },
  {
    id: 'refused',
    principles: ['defense-in-depth'],
    level: 'build',
    label: 'What is refused',
    summary:
      '`addressGuard.isPublic(address)` answers whether an IPv4 or IPv6 address may be called; text that is no IP is `false`. Refused are the special-purpose ranges of RFC 6890 and the IANA registries: this network (`0.0.0.0/8`), private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`), shared address space of carrier-grade NAT (`100.64.0.0/10`), loopback (`127.0.0.0/8`, `::1`), link-local (`169.254.0.0/16` with the metadata services of the clouds, `fe80::/10`), the IETF protocol assignments (`192.0.0.0/24`, `2001::/23`), documentation (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`), benchmarking (`198.18.0.0/15`), the 6to4 relay (`192.88.99.0/24`), multicast (`224.0.0.0/4`, `ff00::/8`), reserved and broadcast (`240.0.0.0/4`), site-local (`fec0::/10`, deprecated), discard (`100::/64`). Every form that carries an IPv4 in IPv6 is refused as a whole: all of `::/8` (unspecified `::`, loopback `::1`, IPv4-compatible `::/96`, IPv4 mapped `::ffff:0:0/96`, IPv4-translated `::ffff:0:0:0/96`, and the rest of it, which the IETF reserved), NAT64 (`64:ff9b::/96`, `64:ff9b:1::/48`) and 6to4 (`2002::/16`): they can carry a private IPv4, and a public receiver never needs them (2.0.32; before, only `::`, `::1` and the mapped range were refused, so `::127.0.0.1` passed). So `::ffff:8.8.8.8` is refused while `8.8.8.8` passes. Each family is checked against a list of its own, so refusing `::/8` takes no public IPv4 with it.',
    examples: [
      {
        id: 'address-guard-refused',
        title: 'Say no in the form, not in the night',
        intro:
          'Partners type the IP of their callback server into Velo’s admin form. When one typed a `10.x` address by habit, the first delivery failed at two in the morning and nobody saw why. The form now asks the guard the same question the client will ask later.',
        kind: 'run',
        logs: false,
        code: `// src/partners/callback-address.validator.ts
import { addressGuard } from '@leyyo/http';

function callbackProblem(ip: string): string | undefined {
  if (!addressGuard.isPublic(ip)) return 'Velo can only call a public IP address';
  return undefined;
}

out('public', callbackProblem('8.8.8.8'));
out('private', callbackProblem('10.0.4.17')); // a private network
out('mapped', callbackProblem('::ffff:8.8.8.8')); // an IPv4 dressed as IPv6
out('name', callbackProblem('hooks.partner.example')); // a name is no IP`,
      },
    ],
    nest: 'A list of private ranges kept by hand, usually without the IPv6 ones and without IPv4 mapped in IPv6.',
  },
  {
    id: 'dns',
    principles: ['defense-in-depth'],
    level: 'scale',
    label: 'Host names: checked when they are resolved',
    summary:
      'A host name says nothing until it is resolved: `hooks.example.com` may point to `127.0.0.1`, and a name with a short time to live may answer a public address to a check and a private one a moment later, when the request connects (DNS rebinding). So the guard does not check names ahead: the providers connect through `addressGuard.lookupOf(options)`, a `lookup` for `net.connect` that resolves like `dns.lookup`, refuses the host when any of its addresses is not public (`HttpClientAddressRefusedError` with that address), and hands the socket the address it checked; nothing resolves the name a second time. A host whose addresses are partly private is refused as a whole. A name that cannot be resolved fails as the library fails it, an `HttpClientNetworkError` (502), not a refusal. One lookup is made per set of `allowHosts` and kept, so the providers reuse their guarded agents. `addressGuard.checkUrl(url, options)` is the check of an IP in a URL; it leaves names to the lookup. Why on the socket and not on the URL: the socket connects to the very address that was checked, so a second answer of the DNS cannot swap it.',
    examples: [
      {
        id: 'address-guard-dns',
        title: 'A name that points inside',
        intro:
          'A partner’s callback is a host name, and the name resolves to `127.0.0.1`: a mistake, or someone testing what Velo will call. Checking the text of the URL would pass it; the guard checks the address the socket really connects to. A small server on the loopback address stands for what that name reaches (hidden).',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner-callback.client.ts
import { lookup } from 'node:dns/promises'; // hide
import { createServer } from 'node:http'; // hide
import { HttpClient, HttpClientAddressRefusedError } from '@leyyo/http';
import { UndiciProvider } from '@leyyo/http-undici';

// hide-start
const server = createServer((_req, res) => res.end('ok'));
const loopback = (await lookup('localhost')).address;
await new Promise<void>((done) => server.listen(0, loopback, done));
const port = (server.address() as { port: number }).port;
// hide-end
const http = UndiciProvider.create().client({ timeoutMs: 2000 }).attach();
const callbackUrl = 'http://localhost:' + port; // what the partner registered

const callback = new HttpClient({ baseUrl: callbackUrl, addressGuard: true });
try {
  await callback.post('/hook', { type: 'rentals.rental-ended' });
} catch (e) {
  if (!(e instanceof HttpClientAddressRefusedError)) throw e;
  out('e.params.host', e.params['host']); // refused when the name resolved; the server saw nothing
}

// On a developer machine the receiver really is local: say so by name
const local = new HttpClient({ baseUrl: callbackUrl, addressGuard: { allowHosts: ['localhost'] } });
const reply = await local.post('/hook', { type: 'rentals.rental-ended' });
out('reply.status', reply.status);

await http.close(); // hide
server.close(); // hide`,
      },
    ],
    nest: 'A check of the URL’s host before the call, then a second lookup by the HTTP library when it connects: the window that DNS rebinding uses.',
  },
  {
    id: 'allow-hosts',
    principles: ['least-privilege'],
    level: 'scale',
    label: 'Hosts you trust',
    summary:
      'Some receivers are inside on purpose: a service of the same company behind the cluster’s DNS, a mock receiver in a staging environment. `addressGuard: { allowHosts: [...] }` lets exactly those host names through without a check, compared without case; every other host is still guarded. An IP is allowed by writing it (`10.0.4.17`): it is that one address, not its network. An IPv6 address may be written with or without the brackets a URL puts around it, so `::1` and `[::1]` are the same entry (2.0.31; before, only `[::1]` matched); another address of the same network, or another private IPv6 address, is still refused. Keep the list in the config of the environment, short, and of names you own: a name of the list resolving to anything is trusted. The webhooks sender takes it from `allowHosts` of its settings.',
    examples: [
      {
        id: 'address-guard-allow-hosts',
        title: 'Let staging’s own receiver through, and nothing next to it',
        intro:
          'On staging the partner callbacks go to Velo’s own mock receiver at `10.0.4.17`, which the guard rightly refuses. The ops team put exactly that address in the staging config, not the network around it. The stand-in receiver is hidden again.',
        kind: 'run',
        logs: false,
        code: `// src/partners/partner-notifier.ts
import { HttpClient } from '@leyyo/http';
import { MemoryHttpClientProvider } from '@leyyo/http/testing'; // hide

// hide-start
MemoryHttpClientProvider.create()
  .client({ timeoutMs: 1000 })
  .handle(() => ({ status: 204, headers: {}, body: new Uint8Array() }))
  .attach();
// hide-end
const allowHosts = ['10.0.4.17']; // from config/staging.json

async function notify(url: string): Promise<number> {
  const client = new HttpClient({ baseUrl: url, addressGuard: { allowHosts } });
  const reply = await client.post('', { type: 'rentals.rental-ended' });
  return reply.status;
}

const mock = await notify('https://10.0.4.17:8080/hooks');
out('mock', mock);

try {
  await notify('https://10.0.4.18:8080/hooks'); // the database next door
} catch (e) {
  out('(e as Error).message', (e as Error).message);
}`,
      },
    ],
    nest: 'An exception list next to the hand-written check, often matched with `includes` on the whole URL.',
  },
  {
    id: 'providers',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Which providers guard',
    summary:
      'The guard needs a library that lets leyyo pick the address a socket connects to. undici (a guarded `Agent` with the lookup in its `connect` options), axios (its `lookup` option, with no proxy), got (`dnsLookup`) and superagent (Node.js agents with the lookup) do: `supportsAddressGuard` is `true` on their providers, and each keeps one guarded agent per lookup. A guarded request never goes through a proxy: through one, the guard would check the proxy’s address, not the target’s. axios alone follows `HTTP_PROXY` and `HTTPS_PROXY` of the environment and its own `proxy` option, so its provider turns both off for a guarded request (2.0.19 of `@leyyo/http-axios`); its unguarded requests still use them. undici, got and superagent read no proxy from the environment. fetch and ky give no lookup: a guarded request through them is the developer error `leyyo.http.client.address-guard-unsupported`, thrown before anything is sent; it is never sent unguarded. undici with a connector function in `.undici({ connect })` opens sockets leyyo cannot see, so a guarded request there is `leyyo.http.undici.address-guard-connector`; give `connect` as options instead. A client without the guard works the same on every provider. The memory and fake providers of `@leyyo/http/testing` open no socket and check only an IP in the URL. Why fetch and ky refuse instead of sending: they give no lookup, so leyyo cannot see the address their socket connects to, and a guarded request is never sent unguarded.',
    examples: [
      {
        id: 'address-guard-providers',
        title: 'Why the guard will not run on fetch',
        intro:
          'To drop a dependency, someone switched the partner service to the fetch provider. The first guarded call failed at once, before anything went out, and that is the point: fetch gives no way to check the address its socket uses, and leyyo would rather stop than call unguarded.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { HttpClient } from '@leyyo/http';
import { FetchProvider } from '@leyyo/http-fetch';

const http = FetchProvider.create().client({ timeoutMs: 1000 }).attach();
out('http.supportsAddressGuard', http.supportsAddressGuard);

const callback = new HttpClient({ baseUrl: 'https://8.8.8.8/hooks', addressGuard: true });
try {
  await callback.get('/rides');
} catch (e) {
  out('(e as Error).message', (e as Error).message);
}`,
      },
    ],
    nest: 'Whatever the chosen HTTP library allows; with `fetch` there is no hook for the address at all.',
  },
  {
    id: 'webhooks',
    principles: ['secure-by-default'],
    level: 'scale',
    label: 'The sender of webhooks',
    summary:
      'The sender of `@leyyo/webhook` calls URLs that the owners of endpoints registered, so it sends every delivery with the guard (`addressGuard: { allowHosts }` from its settings) through the provider of the `http-client` area. Its start refuses no provider (`leyyo.webhook.no-http-client`) and a provider that cannot guard (`leyyo.webhook.unguarded-http-client`), so a service never sends webhooks unguarded. A delivery the guard refuses is not retried: it is `dead` at once, and the endpoint stays for its owner to fix. The rules of the URL itself (`https` only, no user or password, the ports, no `localhost`) are checked by `@leyyo/webhook` when an endpoint is saved; the guard is the check at the moment of the call, after DNS.',
    examples: [
      {
        id: 'address-guard-webhooks',
        title: 'Webhooks that can only go out guarded',
        intro:
          'Velo sends webhooks to URLs its partners register, which is exactly the case the guard is for, so the sender does not leave it to you: it checks the provider when the service starts.',
        kind: 'code',
        source: 'webhook-mono/workspaces/base/src/webhook-sender.ts, docs/design.md section 7',
        code: `// src/main.ts
import { UndiciProvider } from '@leyyo/http-undici';

// undici, axios, got or superagent: each can check the address a socket connects to
UndiciProvider.create().client({ timeoutMs: 15_000 }).attach();

// FetchProvider.create().attach(); // the start would stop: leyyo.webhook.unguarded-http-client

// config/production.json, WebhookSettings: { "allowHosts": ["hooks.velo.internal"] }
// lets Velo's own internal receiver through; every other host is guarded`,
        result:
          'Every delivery is a `POST` with `addressGuard: { allowHosts }`. A partner whose host resolves to `10.0.4.17` gets that delivery marked `dead` with `HttpClientAddressRefusedError`, and no call leaves the pod.',
      },
    ],
    nest: 'A webhook library of your choice, and its SSRF protection if it has one.',
  },
  {
    id: 'own-provider',
    level: 'extend',
    label: 'A provider of your own',
    summary:
      'A provider for another library supports the guard when the library takes a `lookup` (or lets the provider build the socket). It sets `supportsAddressGuard = true` and calls the protected `guardOf(request)` before it sends, outside the `try` whose errors become the request’s failure: for a request without `addressGuard` it answers `undefined`; for a guarded one it checks the IP of the URL (`HttpClientAddressRefusedError`) and answers the lookup to connect through, the same function for the same `allowHosts`, so an agent per lookup can be kept. A provider that leaves `supportsAddressGuard` false still calls `guardOf`, which then throws `leyyo.http.client.address-guard-unsupported`. The libraries wrap the lookup’s error in their own; the shared `failure(e, request, kind)` (`kind` a `FailureKind`: whether the library timed out or canceled) finds the refusal in the cause chain and gives it back as it is, so it is never turned into a network error. Close the guarded agents in `close()`.',
    examples: [
      {
        id: 'address-guard-own-provider',
        title: 'The guard in a provider over a library that takes a lookup',
        intro:
          'A team wraps an in-house HTTP library as a provider. The library accepts an agent with a `lookup`, so the provider can guard: this is the shape of the undici and superagent providers.',
        kind: 'code',
        source:
          'http-mono/workspaces/undici/src/undici.ts, workspaces/superagent/src/superagent.ts',
        code: `// src/http/acme-http.provider.ts
import type { LookupFunction } from 'node:net';
import { HttpClientProvider, type HttpClientReply, type HttpClientRequest } from '@leyyo/http';

export class AcmeHttpProvider extends HttpClientProvider<AcmeClient> {
  override readonly supportsAddressGuard = true;
  private readonly _guarded = new Map<LookupFunction, AcmeAgent>();

  async send(request: HttpClientRequest): Promise<HttpClientReply> {
    // Outside the try: a refused IP in the URL must not turn into a network error
    const lookup = this.guardOf(request);
    const agent = lookup === undefined ? undefined : this._agentOf(lookup);
    try {
      return await this.native.request({ url: request.url, agent /* ... */ });
    } catch (e) {
      // The library wraps the lookup's refusal; failure() digs it out and gives it back as it is
      throw this.failure(e, request, { isTimeout: false });
    }
  }

  private _agentOf(lookup: LookupFunction): AcmeAgent {
    // The same allowHosts give the same lookup, so one agent per lookup is enough
    let agent = this._guarded.get(lookup);
    if (agent === undefined) {
      agent = new AcmeAgent({ lookup }); // the socket connects to the address the lookup checked
      this._guarded.set(lookup, agent);
    }
    return agent;
  }

  override async close(): Promise<void> {
    for (const agent of this._guarded.values()) agent.destroy();
    this._guarded.clear();
  }
}`,
        result:
          'The provider’s guarded requests connect only to public addresses; its unguarded ones use the library’s own agent.',
      },
    ],
    nest: 'Not applicable: there is no provider layer below `HttpService`.',
  },
];

/** The members of the guard that a page section does not tell on its own. */
export const ADDRESS_GUARD_MEMBERS: readonly { member: string; does: string }[] = [
  {
    member: 'addressGuard',
    does: 'the one instance of `AddressGuard`, exported from `@leyyo/http` for provider authors and for checks of your own',
  },
  {
    member: 'addressGuard (HttpClientConfig)',
    does: '`true`, or `{ allowHosts }` (`AddressGuardOptions`): the client connects only to public addresses; off by default',
  },
  {
    member: 'addressGuard (HttpClientRequest)',
    does: 'the same for one request a provider gets; the client fills it from its own',
  },
  {
    member: 'addressGuard.isPublic(address)',
    does: 'whether an IPv4 or IPv6 address may be called; `false` for text that is no IP',
  },
  {
    member: 'addressGuard.checkUrl(url, options)',
    does: 'refuses an IP in the URL that is not public and not allowed (`HttpClientAddressRefusedError`); leaves host names to the lookup',
  },
  {
    member: 'addressGuard.lookupOf(options)',
    does: 'a `lookup` for `net.connect` that refuses a host with any address that is not public and connects to the address it checked; one per set of `allowHosts`, kept',
  },
  {
    member: 'supportsAddressGuard (HttpClientProvider)',
    does: 'whether the provider enforces the guard: `true` for undici, axios, got, superagent and the test providers; `false` for fetch and ky',
  },
  {
    member: 'guardOf(request) (HttpClientProvider, protected)',
    does: 'for provider authors: the lookup of a guarded request after the check of its IP, `undefined` without the guard, the developer error without support',
  },
];

/** The developer errors of the guard. */
export const ADDRESS_GUARD_DEV_ERRORS: readonly { pkg: string; keys: readonly string[] }[] = [
  { pkg: '@leyyo/http', keys: ['leyyo.http.client.address-guard-unsupported'] },
  { pkg: '@leyyo/http-undici', keys: ['leyyo.http.undici.address-guard-connector'] },
  {
    pkg: '@leyyo/webhook',
    keys: ['leyyo.webhook.no-http-client', 'leyyo.webhook.unguarded-http-client'],
  },
];
