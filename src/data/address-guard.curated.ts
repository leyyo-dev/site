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
    level: 'beginner',
    label: 'A client for URLs a user gave',
    summary:
      'A service that calls URLs its users registered (a webhook, an import from a link, an avatar fetched from an address) calls whatever host its pod can reach: the metadata service of the cloud at `169.254.169.254`, which hands out the pod’s credentials, the services of the cluster, `localhost`. That is server-side request forgery (SSRF). `addressGuard` of an `HttpClient` connects only to public addresses: `addressGuard: true` guards every host, `{ allowHosts }` (`AddressGuardOptions`) lets chosen names through; it is off by default. An IP written in the URL is checked before the request is handed to the library, so nothing is sent. A refused request fails with `HttpClientAddressRefusedError`: 403 (`ForbiddenError`), the `host` and the `address` in its params, and never tried again, also with a `retry` on the client, since another try reaches the same address. The guard covers the connection, not the URL: an `HttpClient` takes no query in its `baseUrl`, and redirects are never followed by any provider, so a 3xx of the receiver cannot lead the request elsewhere.',
    examples: [
      {
        id: 'address-guard-guard',
        title: 'Three URLs a rider pasted into Velo’s import',
        intro:
          'The memory provider stands for the receivers; it counts what reached it. The client tries three times, but a refused address is tried once.',
        kind: 'run',
        logs: false,
        code: `import { ForbiddenError } from '@leyyo/core';
import { HttpClient, HttpClientAddressRefusedError } from '@leyyo/http';
import { MemoryHttpClientProvider } from '@leyyo/http/testing';

let reached = 0;
MemoryHttpClientProvider.create()
  .client({ timeoutMs: 1000 })
  .handle(() => {
    reached++;
    return { status: 200, headers: {}, body: new Uint8Array() };
  })
  .attach();
const fetchOf = async (url: string): Promise<unknown> => {
  const client = new HttpClient({ baseUrl: url, addressGuard: true, retry: { times: 3 } });
  try {
    return (await client.get('')).status;
  } catch (e) {
    const error = e as HttpClientAddressRefusedError;
    return { error: error.name, isForbidden: error instanceof ForbiddenError, message: error.message, host: error.params['host'], address: error.params['address'] };
  }
};
out('the metadata service of the cloud', await fetchOf('http://169.254.169.254/latest/meta-data'));
out('a service of the cluster', await fetchOf('http://10.0.4.17:8080/admin'));
out('the pod itself, over IPv6', await fetchOf('http://[::1]:9090/metrics'));
out('a public address', await fetchOf('https://8.8.8.8/rides.csv'));
out('requests that reached a receiver', reached);`,
      },
    ],
    nest: 'Nothing built in: an `HttpService` calls any address; a check of the URL written by hand, which a host name resolving to `127.0.0.1` passes.',
  },
  {
    id: 'refused',
    principles: ['defense-in-depth'],
    level: 'beginner',
    label: 'What is refused',
    summary:
      '`addressGuard.isPublic(address)` answers whether an IPv4 or IPv6 address may be called; text that is no IP is `false`. Refused are the special-purpose ranges of RFC 6890 and the IANA registries: this network (`0.0.0.0/8`), private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`), shared address space of carrier-grade NAT (`100.64.0.0/10`), loopback (`127.0.0.0/8`, `::1`), link-local (`169.254.0.0/16` with the metadata services of the clouds, `fe80::/10`), the IETF protocol assignments (`192.0.0.0/24`, `2001::/23`), documentation (`192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`, `2001:db8::/32`), benchmarking (`198.18.0.0/15`), the 6to4 relay (`192.88.99.0/24`), multicast (`224.0.0.0/4`, `ff00::/8`), reserved and broadcast (`240.0.0.0/4`), site-local (`fec0::/10`, deprecated), discard (`100::/64`). Every form that carries an IPv4 in IPv6 is refused as a whole: all of `::/8` (unspecified `::`, loopback `::1`, IPv4-compatible `::/96`, IPv4 mapped `::ffff:0:0/96`, IPv4-translated `::ffff:0:0:0/96`, and the rest of it, which the IETF reserved), NAT64 (`64:ff9b::/96`, `64:ff9b:1::/48`) and 6to4 (`2002::/16`): they can carry a private IPv4, and a public receiver never needs them (2.0.32; before, only `::`, `::1` and the mapped range were refused, so `::127.0.0.1` passed). So `::ffff:8.8.8.8` is refused while `8.8.8.8` passes. Each family is checked against a list of its own, so refusing `::/8` takes no public IPv4 with it.',
    examples: [
      {
        id: 'address-guard-refused',
        title: 'Addresses, public or not',
        intro:
          'Every range once, and the spellings that hide an IPv4 address in an IPv6 one: compatible (`::127.0.0.1`, `::a00:1` is `10.0.0.1`), mapped, translated (`::ffff:0:a00:1`), and an address of `::/8` that carries nothing (`::2`).',
        kind: 'run',
        logs: false,
        code: `import { addressGuard } from '@leyyo/http';

const addresses = [
  '8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '2a00:1450:4001::1',
  '0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254', '172.20.0.5', '192.0.0.8', '192.0.2.1', '192.88.99.1',
  '192.168.1.1', '198.18.0.1', '198.51.100.7', '203.0.113.9', '224.0.0.1', '255.255.255.255',
  '::', '::1', '::127.0.0.1', '::a00:1', '::2', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '::ffff:0:a00:1',
  '64:ff9b::808:808', '100::1', '2001:db8::1', '2002:808:808::1', 'fd12:3456::1', 'fe80::1', 'fec0::1', 'ff02::1',
  'metadata.google.internal', '',
];
out('public', addresses.filter((a) => addressGuard.isPublic(a)));
out('refused', addresses.filter((a) => !addressGuard.isPublic(a)));`,
      },
    ],
    nest: 'A list of private ranges kept by hand, usually without the IPv6 ones and without IPv4 mapped in IPv6.',
  },
  {
    id: 'dns',
    principles: ['defense-in-depth'],
    level: 'expert',
    label: 'Host names: checked when they are resolved',
    summary:
      'A host name says nothing until it is resolved: `hooks.example.com` may point to `127.0.0.1`, and a name with a short time to live may answer a public address to a check and a private one a moment later, when the request connects (DNS rebinding). So the guard does not check names ahead: the providers connect through `addressGuard.lookupOf(options)`, a `lookup` for `net.connect` that resolves like `dns.lookup`, refuses the host when any of its addresses is not public (`HttpClientAddressRefusedError` with that address), and hands the socket the address it checked; nothing resolves the name a second time. A host whose addresses are partly private is refused as a whole. A name that cannot be resolved fails as the library fails it, an `HttpClientNetworkError` (502), not a refusal. One lookup is made per set of `allowHosts` and kept, so the providers reuse their guarded agents. `addressGuard.checkUrl(url, options)` is the check of an IP in a URL; it leaves names to the lookup.',
    examples: [
      {
        id: 'address-guard-dns',
        title: 'A receiver at localhost, through undici',
        intro:
          'A server of the example listens on the loopback address; the guarded client is refused when `localhost` resolves, before it connects, and passes once the name is allowed. Then the lookup itself.',
        kind: 'run',
        logs: false,
        code: `import { lookup } from 'node:dns/promises';
import { createServer } from 'node:http';
import { addressGuard, HttpClient, HttpClientAddressRefusedError } from '@leyyo/http';
import { UndiciProvider } from '@leyyo/http-undici';

let hits = 0;
const server = createServer((_req, res) => {
  hits++;
  res.end('ok');
});
const loopback = (await lookup('localhost')).address; // where localhost resolves first: 127.0.0.1 or ::1
await new Promise<void>((done) => server.listen(0, loopback, done));
const port = (server.address() as { port: number }).port;
const undici = UndiciProvider.create().client({ timeoutMs: 2000 }).attach();

const guarded = new HttpClient({ baseUrl: 'http://localhost:' + port, addressGuard: true });
const error = (await guarded.get('/hook').catch((e: unknown) => e)) as HttpClientAddressRefusedError;
out('the guarded request', { error: error.name, host: error.params['host'], isAddressPublic: addressGuard.isPublic(String(error.params['address'])) });
out('requests the server got', hits);
const trusted = new HttpClient({ baseUrl: 'http://localhost:' + port, addressGuard: { allowHosts: ['LOCALHOST'] } });
out('with localhost in allowHosts', { status: (await trusted.get('/hook')).status, requestsTheServerGot: hits });

const viaLookup = await new Promise<unknown>((done) => {
  addressGuard.lookupOf({})('localhost', {}, (e) => done(e === null ? 'resolved' : (e as Error).name));
});
out('the lookup alone', viaLookup);
out('one lookup per set of allowHosts', addressGuard.lookupOf({ allowHosts: ['a', 'B'] }) === addressGuard.lookupOf({ allowHosts: ['b', 'A'] }));
await undici.close();
server.close();`,
      },
    ],
    nest: 'A check of the URL’s host before the call, then a second lookup by the HTTP library when it connects: the window that DNS rebinding uses.',
  },
  {
    id: 'allow-hosts',
    principles: ['least-privilege'],
    level: 'expert',
    label: 'Hosts you trust',
    summary:
      'Some receivers are inside on purpose: a service of the same company behind the cluster’s DNS, a mock receiver in a staging environment. `addressGuard: { allowHosts: [...] }` lets exactly those host names through without a check, compared without case; every other host is still guarded. An IP is allowed by writing it (`10.0.4.17`): it is that one address, not its network. An IPv6 address may be written with or without the brackets a URL puts around it, so `::1` and `[::1]` are the same entry (2.0.31; before, only `[::1]` matched). Keep the list in the config of the environment, short, and of names you own: a name of the list resolving to anything is trusted. The webhooks sender takes it from `allowHosts` of its settings.',
    examples: [
      {
        id: 'address-guard-allow-hosts',
        title: 'Velo’s staging receiver',
        intro: 'The memory provider again; only the IP check runs, as nothing connects.',
        kind: 'run',
        logs: false,
        code: `import { HttpClient } from '@leyyo/http';
import { MemoryHttpClientProvider } from '@leyyo/http/testing';

MemoryHttpClientProvider.create()
  .client({ timeoutMs: 1000 })
  .handle(() => ({ status: 204, headers: {}, body: new Uint8Array() }))
  .attach();
const call = async (url: string, allowHosts: string[]): Promise<unknown> => {
  try {
    return (await new HttpClient({ baseUrl: url, addressGuard: { allowHosts } }).post('', { type: 'rentals.rental-ended' })).status;
  } catch (e) {
    return (e as Error).name;
  }
};
out('an allowed IP', await call('http://10.0.4.17:8080/hooks', ['10.0.4.17']));
out('another IP of the same network', await call('http://10.0.4.18:8080/hooks', ['10.0.4.17']));
out('IPv6 written without brackets', await call('http://[::1]:8080/hooks', ['::1']));
out('IPv6 written as the URL holds it', await call('http://[::1]:8080/hooks', ['[::1]']));
out('another private IPv6 address', await call('http://[fd12::1]:8080/hooks', ['::1']));`,
      },
    ],
    nest: 'An exception list next to the hand-written check, often matched with `includes` on the whole URL.',
  },
  {
    id: 'providers',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'Which providers guard',
    summary:
      'The guard needs a library that lets leyyo pick the address a socket connects to. undici (a guarded `Agent` with the lookup in its `connect` options), axios (its `lookup` option, with no proxy), got (`dnsLookup`) and superagent (Node.js agents with the lookup) do: `supportsAddressGuard` is `true` on their providers, and each keeps one guarded agent per lookup. A guarded request never goes through a proxy: through one, the guard would check the proxy’s address, not the target’s. axios alone follows `HTTP_PROXY` and `HTTPS_PROXY` of the environment and its own `proxy` option, so its provider turns both off for a guarded request (2.0.19 of `@leyyo/http-axios`); its unguarded requests still use them. undici, got and superagent read no proxy from the environment. fetch and ky give no lookup: a guarded request through them is the developer error `leyyo.http.client.address-guard-unsupported`, thrown before anything is sent; it is never sent unguarded. undici with a connector function in `.undici({ connect })` opens sockets leyyo cannot see, so a guarded request there is `leyyo.http.undici.address-guard-connector`; give `connect` as options instead. A client without the guard works the same on every provider. The memory and fake providers of `@leyyo/http/testing` open no socket and check only an IP in the URL.',
    examples: [
      {
        id: 'address-guard-providers',
        title: 'Each provider, and what it does with a guarded request',
        intro:
          'Attached one at a time; the guarded request goes to a public IP, so only the provider’s support decides.',
        kind: 'run',
        logs: false,
        code: `import { connect } from 'node:net';
import { provider } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { HttpClient } from '@leyyo/http';
import { AxiosProvider } from '@leyyo/http-axios';
import { FetchProvider } from '@leyyo/http-fetch';
import { GotProvider } from '@leyyo/http-got';
import { KyProvider } from '@leyyo/http-ky';
import { SuperagentProvider } from '@leyyo/http-superagent';
import { UndiciProvider } from '@leyyo/http-undici';

const supports: Record<string, boolean> = {};
for (const setup of [UndiciProvider.create(), AxiosProvider.create(), GotProvider.create(), SuperagentProvider.create(), FetchProvider.create(), KyProvider.create()]) {
  const attached = setup.client({ timeoutMs: 1000 }).attach();
  supports[attached.tech] = attached.supportsAddressGuard;
  await attached.close();
  provider.$testClear('http-client');
}
out('supportsAddressGuard', supports);

const guarded = () => new HttpClient({ baseUrl: 'https://8.8.8.8/hooks', addressGuard: true }).get('/a');
FetchProvider.create().client({ timeoutMs: 1000 }).attach();
out('a guarded request through fetch', await testTool.rejectionCodeOf(guarded()));
provider.$testClear('http-client');
UndiciProvider.create().undici({ connect: (options, done) => done(null, connect(Number(options.port))) }).client({ timeoutMs: 1000 }).attach();
out('undici with a connector function', await testTool.rejectionCodeOf(guarded()));`,
      },
    ],
    nest: 'Whatever the chosen HTTP library allows; with `fetch` there is no hook for the address at all.',
  },
  {
    id: 'webhooks',
    principles: ['secure-by-default'],
    level: 'expert',
    label: 'The sender of webhooks',
    summary:
      'The sender of `@leyyo/webhook` calls URLs that the owners of endpoints registered, so it sends every delivery with the guard (`addressGuard: { allowHosts }` from its settings) through the provider of the `http-client` area. Its start refuses no provider (`leyyo.webhook.no-http-client`) and a provider that cannot guard (`leyyo.webhook.unguarded-http-client`), so a service never sends webhooks unguarded. A delivery the guard refuses is not retried: it is `dead` at once, and the endpoint stays for its owner to fix. The rules of the URL itself (`https` only, no user or password, the ports, no `localhost`) are checked by `@leyyo/webhook` when an endpoint is saved; the guard is the check at the moment of the call, after DNS.',
    examples: [
      {
        id: 'address-guard-webhooks',
        title: 'The provider of a service that sends webhooks',
        intro: 'In `main.ts`; the sender checks it when it starts.',
        kind: 'code',
        source: 'webhook-mono/workspaces/base/src/webhook-sender.ts, docs/design.md section 7',
        code: `import { UndiciProvider } from '@leyyo/http-undici';

UndiciProvider.create().client({ timeoutMs: 15_000 }).attach(); // undici, axios, got or superagent
// FetchProvider.create().attach(); // the sender would stop the start: leyyo.webhook.unguarded-http-client

// settings of WebhookSettings: { "allowHosts": ["hooks.velo.internal"] } lets one internal receiver through`,
        result:
          'Every delivery is a `POST` with `addressGuard: { allowHosts }`; an endpoint whose host resolves to `10.0.4.17` gets its delivery marked `dead` with `HttpClientAddressRefusedError`, and no call leaves the pod.',
      },
    ],
    nest: 'A webhook library of your choice, and its SSRF protection if it has one.',
  },
  {
    id: 'own-provider',
    level: 'guru',
    label: 'A provider of your own',
    summary:
      'A provider for another library supports the guard when the library takes a `lookup` (or lets the provider build the socket). It sets `supportsAddressGuard = true` and calls the protected `guardOf(request)` before it sends, outside the `try` whose errors become the request’s failure: for a request without `addressGuard` it answers `undefined`; for a guarded one it checks the IP of the URL (`HttpClientAddressRefusedError`) and answers the lookup to connect through, the same function for the same `allowHosts`, so an agent per lookup can be kept. A provider that leaves `supportsAddressGuard` false still calls `guardOf`, which then throws `leyyo.http.client.address-guard-unsupported`. The libraries wrap the lookup’s error in their own; the shared `failure(e, request, kind)` (`kind` a `FailureKind`: whether the library timed out or canceled) finds the refusal in the cause chain and gives it back as it is, so it is never turned into a network error. Close the guarded agents in `close()`.',
    examples: [
      {
        id: 'address-guard-own-provider',
        title: 'The guard in a provider over a library that takes a lookup',
        intro: 'The shape of the undici and superagent providers.',
        kind: 'code',
        source:
          'http-mono/workspaces/undici/src/undici.ts, workspaces/superagent/src/superagent.ts',
        code: `import type { LookupFunction } from 'node:net';
import { HttpClientProvider, type HttpClientReply, type HttpClientRequest } from '@leyyo/http';

export class AcmeHttpProvider extends HttpClientProvider<AcmeClient> {
  override readonly supportsAddressGuard = true;
  private readonly _guarded = new Map<LookupFunction, AcmeAgent>();

  async send(request: HttpClientRequest): Promise<HttpClientReply> {
    const lookup = this.guardOf(request); // throws HttpClientAddressRefusedError for an IP in the URL
    const agent = lookup === undefined ? undefined : this._agentOf(lookup);
    try {
      return await this.native.request({ url: request.url, agent /* ... */ });
    } catch (e) {
      throw this.failure(e, request, { isTimeout: false }); // a refusal of the lookup comes back as it is
    }
  }

  private _agentOf(lookup: LookupFunction): AcmeAgent {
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
