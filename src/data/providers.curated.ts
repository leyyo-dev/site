/**
 * The providers and connections page (`/platform/providers/`): providers by area and how they are
 * attached, required and optional connections of the data sources (with the Redis driver of
 * leyyo/cache-mono against an address where nothing listens), and the waits and network errors
 * every driver shares. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate providers` (`commands/examples.cjs`); its outputs go into
 * `providers.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const PROVIDERS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'providers',
    label: 'Providers, one per area',
    summary:
      'What runs the application or does a local job for it is a provider of an area: the HTTP server, the log writer, the log schema. A provider is set up with a chain that ends in `attach()`: `StdoutWriterProvider.create().attach()`. An area holds one provider (some hold several by name), some have a default, and the start prints what is attached. A second provider of an area fails at once, and a setup that is never attached stops the start, so a forgotten line never runs on a default by surprise.',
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
    id: 'connections',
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
    label: 'Waits and network errors, the same in every driver',
    summary:
      'What a driver tries again in the background waits 1 s, doubling up to 30 s, each wait a random value between half of its step and the step, so the pods that lost a broker at the same moment do not all hit it again together when it comes back. "The server can not be reached" is one table of Node.js codes (`ECONNREFUSED`, `ETIMEDOUT`, the socket codes of undici, ...), followed through `cause` and `errors`: every driver turns such an error into its unavailable error (503), never into a developer error or a 500.',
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
];
