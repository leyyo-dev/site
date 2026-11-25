/**
 * The providers and connections page (`/providers/`), in four parts: attaching a provider
 * and reaching its library; required and optional connections (the Redis driver of
 * leyyo/cache-mono against an address where nothing listens), the waits and network errors every
 * driver shares, and what is refused at once; an area and a connection of your own. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate providers` (`commands/examples.cjs`); its outputs go into
 * `providers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const PROVIDERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'providers',
    principles: ['solid-d'],
    level: 'beginner',
    label: 'Attaching a provider',
    summary:
      "A provider is set up in `main.ts` with a chain that ends in `attach()`: `XProvider.create()`, the setup methods of its technology (each once), then `.attach()`. An area holds one provider unless it says it holds several, told apart by name (`XProvider.named('admin')`); a second one of a one-provider area fails at once, naming the one already there. An area without a provider uses what the core does on its own: log lines go to the console. A setup left without `.attach()` is attached when the application starts, so a forgotten line still runs, and `provider.report()` (printed at the start as the line `providers`) says what is attached.",
    examples: [
      {
        id: 'providers-areas',
        title: 'The log writer: the default, then stdout',
        intro:
          '`provider.report()` is what the start prints; before an attach the console default writes, and the report lists nothing.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError, provider } from '@leyyo/core';
import { StdoutWriterProvider } from '@leyyo/log-stdout';

out('before', provider.report());
StdoutWriterProvider.create().attach();
out('after', provider.report());
try {
  StdoutWriterProvider.create('second').attach();
} catch (e) {
  out('a second writer', (e as DeveloperError).code);
}`,
      },
    ],
    nest: 'A logger is passed to `NestFactory.create(AppModule, { logger })`; an HTTP adapter to its first argument. Nothing else has an area, and nothing tells which ones are in use.',
  },
  {
    id: 'native',
    level: 'beginner',
    label: 'Picking the technology, and reaching it',
    summary:
      'Each area has a package per technology: the HTTP server on Fastify, Express, plain Node.js or a serverless platform; the HTTP client on fetch, undici, axios, got, ky or superagent (the table above lists them all). They behave the same to the application, so changing one is one line of `main.ts`. What a technology can do beyond leyyo is on `native`, the library’s own object, typed: a Fastify plugin, an agent of undici. `provider.get(AreaClass)` gives the provider back, typed by the area, wherever it is needed.',
    examples: [
      {
        id: 'providers-native',
        title: 'The HTTP server on Fastify, and Fastify itself',
        intro: 'Nothing listens here: the server starts with the application.',
        kind: 'run',
        logs: false,
        code: `import { provider } from '@leyyo/core';
import { HttpServerProvider } from '@leyyo/server';
import { FastifyProvider } from '@leyyo/server-fastify';

// main.ts: one line picks the technology
FastifyProvider.create().http({ port: 7100 }).attach();

// anywhere: the provider of the area, typed by the area
const server = provider.get(HttpServerProvider);
out('the provider', { area: server.area, tech: server.tech, name: server.name, label: server.label });
out('Fastify itself, on native', {
  isFastify: typeof server.native === 'object' && typeof (server.native as { register?: unknown }).register === 'function',
});
out('what the start prints', provider.report());`,
      },
    ],
    nest: '`NestFactory.create(AppModule, new FastifyAdapter())`; `app.getHttpAdapter().getInstance()` gives Fastify. The HTTP client, the logger and the rest have no adapter of this kind.',
  },
  {
    id: 'connections',
    principles: ['12f-4'],
    level: 'expert',
    label: 'Required and optional connections',
    summary:
      'Every connection of a data source is required: one that cannot open at the start stops the start, so a service never runs without its database. One the service can live without says so where it is defined, `.optional()`: it is logged as down once, tried again in the background, and its operations fail at once with the driver’s unavailable error (503) instead of each waiting for a network timeout. `/infra/ready` of `@leyyo/app-infra` lists them with `required` and the classes that use them.',
    examples: [
      {
        id: 'providers-connections',
        title: 'A cache that is not there, optional and then required',
        intro: 'Nothing listens on port 1: the driver gets a refused connection at once.',
        kind: 'run',
        logs: false,
        code: `import { connections, Container, Lifecycle, Registry } from '@leyyo/core';
import { cache, CacheHost, CacheUnavailableError } from '@leyyo/cache';
import { CacheRedis } from '@leyyo/cache-redis';

CacheRedis.create('sessions').configure({ url: 'redis://127.0.0.1:1', prefix: 'velo' }).optional().attach();

// CacheHost joins an application by its import; the example names the classes it starts.
const app = new Lifecycle({ container: new Container({ classes: [CacheHost] }), registry: new Registry() });
await app.start();
const sessions = connections.find('cache', 'sessions');
out('started without it', { isRequired: sessions?.isRequired, isUp: sessions?.isUp });
const begin = Date.now();
try {
  await cache.get('sessions').get('session:42');
} catch (e) {
  out('a read while it is down', { error: (e as CacheUnavailableError).name, isQuick: Date.now() - begin < 100 });
}
await app.stop();

CacheRedis.create('prices').configure({ url: 'redis://127.0.0.1:1', prefix: 'velo' }).attach();
const second = new Lifecycle({ container: new Container({ classes: [CacheHost] }), registry: new Registry() });
out(
  'a required one',
  await second.start().then(
    () => 'started',
    (e: unknown) => (e as { name: string }).name,
  ),
);`,
      },
    ],
    nest: 'A connection is opened in a module’s factory provider: if it fails the application does not start; staying up without it, and failing fast meanwhile, is code of your own in each client.',
  },
  {
    id: 'network',
    level: 'expert',
    label: 'Waits and network errors, the same in every driver',
    summary:
      'What a driver tries again in the background waits 1 s, doubling up to 30 s (each try may take `CONNECTIONS_PROBE_TIMEOUT_MS`, 10 s by default; one that takes longer is given up and tried again later, so a driver without a timeout of its own never stops the tries), each wait a random value between half of its step and the step, so the pods that lost a broker at the same moment do not all hit it again together when it comes back. "The server can not be reached" is one table of Node.js codes (`ECONNREFUSED`, `ETIMEDOUT`, the socket codes of undici, ...), followed through `cause` and `errors`: every driver turns such an error into its unavailable error (503), never into a developer error or a 500.',
    examples: [
      {
        id: 'providers-network',
        title: 'A refused connection, wrapped twice by its driver',
        intro:
          'The database client wrapped the socket error in its own, inside an `AggregateError`.',
        kind: 'run',
        logs: false,
        code: `import { networkErrors, ServiceUnavailableError } from '@leyyo/core';

const refused = Object.assign(new Error('connect ECONNREFUSED 10.0.4.7:5432'), { code: 'ECONNREFUSED' });
const fromDriver = new Error('Connection terminated', { cause: new AggregateError([refused], 'all hosts failed') });
out('what the table finds', { code: networkErrors.codeOf(fromDriver), isNetwork: networkErrors.isNetwork(fromDriver) });
const answered = networkErrors.isNetwork(fromDriver) ? ServiceUnavailableError.from(fromDriver, 'The database can not be reached') : fromDriver;
out('what the caller gets', { name: answered.name, status: (answered as ServiceUnavailableError).params['$status'] });`,
      },
    ],
    nest: 'Each client library has its own retry and its own error codes; telling "unreachable" apart from "refused" is code of your own per library.',
  },
  {
    id: 'refused',
    principles: ['fail-fast'],
    level: 'expert',
    label: 'What is refused at once',
    summary:
      'Providers and connections belong to the application: only its startup code attaches them, so it alone decides which ones exist and with which options. An attach from the code of another package, or from a constructor or factory the container runs (it would run again with every instance), is refused, and so are a name that is not kebab-case, a setup method called twice, a change after `.attach()`, a second provider of a one-provider area, and an area without the areas it needs (`ws` needs `http-server`). Each is a developer error with a hint and a fix, at the line that made it, never a surprise later in production. The table below lists them.',
    examples: [
      {
        id: 'providers-refused',
        title: 'Five mistakes, each refused where it is made',
        intro: 'The code of each developer error; the table under the example says what it means.',
        kind: 'run',
        logs: false,
        code: `import { Container, DeveloperError, Injectable, provider } from '@leyyo/core';
import { HttpServerProvider } from '@leyyo/server';
import { FastifyProvider } from '@leyyo/server-fastify';
import { StdoutWriterProvider } from '@leyyo/log-stdout';

@Injectable()
class MailService {
  constructor() {
    StdoutWriterProvider.create('mail-log').attach(); // a provider attached by an injectable
  }
}
const codeOf = (run: () => unknown) => {
  try {
    run();
    return 'accepted';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};
out('refused', {
  'attached in a constructor': codeOf(() => new Container({ classes: [MailService] }).get(MailService)),
  'a name that is not kebab-case': codeOf(() => StdoutWriterProvider.create('Mail_Log').attach()),
  'a setup method called twice': codeOf(() => FastifyProvider.named('admin').http({ port: 7101 }).http({ port: 7102 })),
  'a second server of the http-server area': codeOf(() => FastifyProvider.named('public').http({ port: 7103 }).attach()),
  'a provider asked for by a name nobody attached': codeOf(() => provider.get(HttpServerProvider, 'admin')),
});`,
      },
    ],
    nest: 'A module can create any client anywhere; nothing stops a library from opening its own connection, and two loggers or two adapters are found when they disagree.',
  },
  {
    id: 'own-area',
    principles: ['solid-o'],
    level: 'guru',
    label: 'An area of your own',
    summary:
      'A package that wants several technologies behind one API defines an area: an abstract class that extends `Provider` and says what every provider of it can do, and `provider.defineArea` with its options (`provider` is the one `ProviderPool` of the process; `BUILTIN_PROVIDER_AREAS` names the areas of leyyo: `log-writer`, `log-schema`, `http-server`, `http-client`, `ws`, `api-doc`, `grpc-server`, `grpc-client`, and an area of your own takes another kebab-case name): `multiple` for an area that holds several providers by name, `requires` for the areas it builds on, `onAttach` to put a provider to work. A provider of the area extends that class, passes its technology to `super`, and has a static `create(name?)` that returns a setup; the setup’s own methods store their options with `set` (each callable once, never after `.attach()`). Its constructor stays protected, so a provider is only ever made by its setup and checked by the pool.',
    examples: [
      {
        id: 'providers-own-area',
        title: 'SMS for the shop: an area and a provider, attached twice by name',
        intro:
          'The provider keeps the messages on `native`; a real one would hold the vendor’s client there.',
        kind: 'run',
        logs: false,
        code: `import { provider, Provider, ProviderSetup, type ProviderFactory } from '@leyyo/core';

// The area: what every SMS provider can do.
abstract class SmsProvider<N = unknown> extends Provider<N> {
  readonly area = 'sms';
  abstract send(to: string, text: string): Promise<string>;
}
const attached: string[] = [];
provider.defineArea<SmsProvider>({ area: 'sms', base: SmsProvider, multiple: true, onAttach: (p) => attached.push(p.label) });

// A provider of the area, with a setup method of its own.
interface ConsoleSmsOptions {
  readonly sender?: string;
}
type Options = { readonly sms?: ConsoleSmsOptions };
class ConsoleSmsSetup extends ProviderSetup<ConsoleSms, Options> {
  sms(options: ConsoleSmsOptions): this {
    return this.set('sms', options);
  }
}
class ConsoleSms extends SmsProvider<string[]> {
  readonly native: string[] = [];
  private readonly _sender: string;
  static create(name?: string): ConsoleSmsSetup {
    const factory: ProviderFactory<ConsoleSms, Options> = (o, n) => new ConsoleSms(n, o.sms?.sender ?? 'VELO');
    return new ConsoleSmsSetup(name, factory);
  }
  protected constructor(name: string | undefined, sender: string) {
    super('console-sms', name);
    this._sender = sender;
  }
  async send(to: string, text: string): Promise<string> {
    this.native.push(\`\${this._sender} -> \${to}: \${text}\`);
    return \`m-\${this.native.length}\`;
  }
}

// main.ts of the application
ConsoleSms.create().sms({ sender: 'VELO' }).attach();
ConsoleSms.named('marketing').sms({ sender: 'VELO-NEWS' }).attach();

const receipt = await provider.get(SmsProvider).send('+90 555 010 2030', 'Your bike b-17 is ready');
const news = provider.get(SmsProvider, 'marketing');
await news.send('+90 555 010 2030', 'Spring rentals: 20% off');
out('attached, in order', attached);
out('the report', provider.report()['sms']);
out('sent', { receipt, byDefault: provider.get(ConsoleSms).native, byMarketing: (news as ConsoleSms).native });`,
      },
    ],
    nest: 'A custom provider with a token per technology (`{ provide: SMS, useClass: ... }`) and `useFactory` to pick one; checking that only one is registered, or naming several, is code of your own.',
  },
  {
    id: 'own-connection',
    level: 'guru',
    label: 'A connection of your own',
    summary:
      'A driver of a data source does not handle "required or optional" itself: its host opens each connection through `connections.open({ area, name, open, probe?, unavailable })`. A required one that fails to open stops the start; an optional one (`connections.markOptional`, what `.optional()` of a setup calls) is logged as down once and tried again in the background on the shared waits, through `probe` or else `open`. Before each operation the driver calls `assertUp()`, which fails at once with the driver’s unavailable error while the connection is down; after it, `report(error?)` tells the result, so an unavailable error marks it down and a success marks it up. `use(className)` names its users for the readiness report, and `connections.stop(area)` ends the tries at shutdown.',
    examples: [
      {
        id: 'providers-own-connection',
        title: 'An SMS gateway that comes back',
        intro: 'The first background try comes after half a second to a second.',
        kind: 'run',
        logs: false,
        code: `import { connections, ServiceUnavailableError } from '@leyyo/core';

let isServerUp = false;
let opens = 0;
connections.markOptional('sms-gateway', 'main'); // what .optional() of its setup does
const gateway = await connections.open({
  area: 'sms-gateway',
  name: 'main',
  open: async () => {
    opens++;
    if (!isServerUp) throw Object.assign(new Error('connect ECONNREFUSED 10.0.4.9:443'), { code: 'ECONNREFUSED' });
  },
  unavailable: () => new ServiceUnavailableError('The SMS gateway can not be reached'),
});
gateway.use('SmsService');
out('after the start', { isRequired: gateway.isRequired, isUp: gateway.isUp, opens, users: gateway.users });
try {
  gateway.assertUp(); // what the driver calls before each operation
} catch (e) {
  out('an operation meanwhile', (e as Error).name);
}

isServerUp = true;
const started = Date.now();
while (!gateway.isUp && Date.now() - started < 3000) {
  await new Promise((resolve) => setTimeout(resolve, 50));
}
out('when the server is back', { isUp: gateway.isUp, opens, triedAgainWithin: Date.now() - started <= 1100 ? 'a second' : 'longer' });
connections.stop('sms-gateway'); // at shutdown`,
      },
    ],
    nest: 'A client that may be down is wrapped by hand: a health indicator for Terminus, a retry of your own, and every call checks a flag of your own.',
  },
  {
    id: 'own-pool',
    level: 'guru',
    label: 'A pool of your own: the same rules as the core’s',
    summary:
      "A package with named connections of its own (the brokers, the SQL connections, the caches and document stores do it this way) keeps the rules of the providers with two shared checks, so its errors carry the same keys as everyone’s. In each setup method `setupChecks.once(current, method, { area, name, className })` refuses a second call of the method (`leyyo.core.setup.repeated-option`), and `setupChecks.open(isAttached, setup, method?)` any change after `.attach()` (`leyyo.core.setup.attached`); the fix names the class and, when the method is given, the call to make on another setup (`SmsGateway.named('other-name').sender(...)`). In `attach()`, `attachGuard.check({ kind, name, owner })` refuses an attach made while the container creates an instance (`leyyo.core.pool.attach-in-construction`) or from the code of another package (`leyyo.core.pool.attach-from-package`): it finds the caller in the stack by the folders the packages gave `packageGuard`, skips the core, the pool’s own package (`owner`) and `@leyyo/test`, which attaches for a test application, and with `skipCreator` the driver whose `create` made the setup.",
    examples: [
      {
        id: 'providers-own-pool',
        title: 'The setup of an SMS gateway pool',
        intro:
          'Called from the application’s own code, the attach passes; the same call in a constructor does not.',
        kind: 'run',
        logs: false,
        code: `import { attachGuard, Container, DeveloperError, Injectable, setupChecks } from '@leyyo/core';

class SmsGatewaySetup {
  private _sender: string | undefined;
  private _isAttached = false;
  constructor(readonly name: string) {}
  sender(value: string): this {
    const subject = { area: 'sms-gateway', name: this.name, className: 'SmsGateway' };
    setupChecks.open(this._isAttached, subject, 'sender');
    setupChecks.once(this._sender, 'sender', subject);
    this._sender = value;
    return this;
  }
  attach(): void {
    attachGuard.check({ kind: 'SMS gateway', name: this.name, owner: '@velo/sms-gateway' });
    this._isAttached = true;
  }
}

const codeOf = (run: () => unknown) => {
  try {
    run();
    return 'accepted';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};

@Injectable()
class Notifier {
  constructor() {
    new SmsGatewaySetup('alerts').attach();
  }
}

const main = new SmsGatewaySetup('main');
out('the setup', {
  'sender once, attached by the application': codeOf(() => main.sender('VELO').attach()),
  'sender after the attach': codeOf(() => main.sender('VELO-NEWS')),
  'sender twice': codeOf(() => new SmsGatewaySetup('news').sender('A').sender('B')),
  'attached in a constructor': codeOf(() => new Container({ classes: [Notifier] }).get(Notifier)),
});
try {
  new SmsGatewaySetup('news').sender('A').sender('B');
} catch (e) {
  out('the fix', (e as DeveloperError).params['fix']);
}`,
      },
    ],
    nest: 'Each library checks its own options its own way, or not at all; nothing tells a library apart from the application that registers it.',
  },
];

/** The developer errors of providers and setups, for the table under "What is refused at once". */
export const PROVIDER_ERRORS: readonly { code: string; when: string }[] = [
  {
    code: 'leyyo.core.pool.attach-in-construction',
    when: 'An attach inside a constructor, factory or fork the container runs.',
  },
  {
    code: 'leyyo.core.pool.attach-from-package',
    when: 'An attach from the code of a package instead of the application.',
  },
  {
    code: 'leyyo.core.provider.invalid-name',
    when: 'A technology or a name that is not kebab-case.',
  },
  { code: 'leyyo.core.provider.repeated-option', when: 'A setup method called a second time.' },
  {
    code: 'leyyo.core.provider.attached',
    when: 'A setup changed or attached after its `.attach()`.',
  },
  {
    code: 'leyyo.core.provider.unknown-area',
    when: 'A provider of an area no imported package defines.',
  },
  {
    code: 'leyyo.core.provider.wrong-class',
    when: 'A provider that does not extend the class of its area.',
  },
  {
    code: 'leyyo.core.provider.already-defined',
    when: 'A second provider of an area that holds one.',
  },
  {
    code: 'leyyo.core.provider.duplicate-name',
    when: 'Two providers with one name in an area that holds several.',
  },
  {
    code: 'leyyo.core.provider.required-missing',
    when: 'An area without an area it needs, at the start (`ws` without `http-server`).',
  },
  {
    code: 'leyyo.core.provider.missing',
    when: '`provider.get` of a provider nobody attached; `provider.find` returns `undefined` instead.',
  },
  {
    code: 'leyyo.core.setup.repeated-option',
    when: 'A setup method of a connection (a database, a broker) called twice.',
  },
  { code: 'leyyo.core.setup.attached', when: 'A connection setup changed after its `.attach()`.' },
];

/** Provider, connection and injectable, for the table of "What it is". */
export const PROVIDER_KINDS: readonly {
  kind: string;
  is: string;
  examples: string;
  made: string;
}[] = [
  {
    kind: 'Provider',
    is: 'What runs the application or does a local job for it, one technology per area.',
    examples: 'the HTTP server, the HTTP client, the log writer, the scheduler',
    made: '`XProvider.create().….attach()` in `main.ts`; `provider.get(AreaClass)`',
  },
  {
    kind: 'Connection',
    is: 'A remote system the service talks to, by name, required or optional.',
    examples: 'a database, a cache, a broker, object storage',
    made: "`CacheRedis.create('sessions').configure(…).optional().attach()`; `cache.get('sessions')`",
  },
  {
    kind: 'Injectable',
    is: 'A class of the application or a package, created by the container with what it needs.',
    examples: 'a service, a repository, a controller',
    made: '`@Injectable()`, created on first use; never attaches anything',
  },
];
