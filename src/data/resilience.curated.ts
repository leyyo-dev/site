/**
 * The resilience page (`/resilience/`): trying a work again (`@leyyo/util-retry`: `retryTool`,
 * `@Retryable`) and circuit breakers (`@leyyo/util-circuit`: `circuits`, `@CircuitBreaker`,
 * `CircuitOpenError`), how they combine with the time limit of a call, and which errors each of
 * them counts. The examples run as they are shown, one process each (`npm run examples:generate
 * resilience`, `isolate`); their outputs go into `resilience.generated.json`. They print the
 * tries, the errors and the computed waits, never a measured time.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const RESILIENCE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'retry',
    level: 'beginner',
    principles: ['retry-backoff'],
    label: 'Trying a work again',
    summary:
      "`retryTool.run(work, options)` runs `work(attempt)` (1 for the first try) and runs it again while it fails with an error `isRetryable` accepts, at most `times` more times; then the last error is thrown as it is, never wrapped. `times: 0` runs the work once. Without `isRetryable` every error is tried again, so an area always says which errors may pass (a 503, a lost connection) and which never will (a 400, a mistake in the code). Between the tries it waits `delayMs` (100 ms by default), doubled after every failed try up to `maxDelayMs` (30 000 ms), spread at random (`jitter`, `'full'` by default). `onRetry` hears every failed try that is tried again, with the try, the error and the wait, before the wait starts.",
    examples: [
      {
        id: 'resilience-retry',
        title: 'The price of a bike, while the pricing service restarts',
        intro:
          "The first two tries fail with a 503, the third answers. A 400 is not worth another try, so it is thrown at the first one. `jitter: 'none'` keeps the waits as computed, so the output is the same on every run.",
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

const options = {
  times: 3,
  delayMs: 5,
  jitter: 'none',
  isRetryable: (e: unknown) => e instanceof ServiceUnavailableError,
} as const;

const heard: unknown[] = [];
let tries = 0;
const price = await retryTool.run(
  async (attempt) => {
    tries++;
    if (attempt < 3) throw new ServiceUnavailableError('pricing is restarting');
    return { bikeId: 'b-17', perHourEur: 4 };
  },
  {
    ...options,
    onRetry: ({ attempt, error, delayMs }) => {
      heard.push({ attempt, error: (error as Error).name, delayMs });
    },
  },
);
out('the answer', { price, tries });
out('tried again', heard);

tries = 0;
try {
  await retryTool.run(async () => {
    tries++;
    throw new BadRequestError('unknown bike');
  }, options);
} catch (e) {
  out('a 400', { error: (e as Error).name, tries });
}`,
      },
    ],
    nest: 'No retry in the framework: rxjs `retry` / `retryWhen` in an interceptor, or p-retry or axios-retry around each call, each with its own options and its own idea of which errors retry.',
  },
  {
    id: 'retryable',
    level: 'beginner',
    principles: ['retry-backoff'],
    label: '@Retryable on a service method',
    summary:
      '`@Retryable(options)` tries an async method of a class again with the options of `retryTool.run`, on `defineMethodInterceptor` of `@leyyo/core`, so it works on a service of `@Injectable` and on any other class. `retryOn` lists the error classes worth another try (a subclass counts too) and `isRetryable` decides beside it; both must say yes, and without them every error is tried again except a `DeveloperError`, which is never tried again: a mistake in the code fails at once. Every failed try that is tried again is a `warn` line of the class’s logger (`tried again`, with the method, the try, the wait and the error’s name). Wrong options fail when the class is defined; a method that returns no promise fails at its first call.',
    examples: [
      {
        id: 'resilience-retryable',
        title: 'Reserving a bike: a 503 is tried again, a 409 is not',
        intro: '`calls` counts how often the body of the method ran.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, ServiceUnavailableError } from '@leyyo/core';
import { Retryable } from '@leyyo/util-retry';

class ReservationService {
  calls = 0;
  failures: Error[] = [];

  @Retryable({ times: 2, delayMs: 1, jitter: 'none', retryOn: [ServiceUnavailableError] })
  async reserve(bikeId: string): Promise<string> {
    this.calls++;
    const failure = this.failures.shift();
    if (failure !== undefined) throw failure;
    return \`reserved \${bikeId}\`;
  }
}

const service = new ReservationService();
service.failures = [new ServiceUnavailableError('stock is restarting')];
out('after a 503', { answer: await service.reserve('b-17'), calls: service.calls });

service.calls = 0;
service.failures = [new ConflictError('already reserved')];
try {
  await service.reserve('b-17');
} catch (e) {
  out('after a 409', { error: (e as Error).name, calls: service.calls });
}

service.calls = 0;
service.failures = [1, 2, 3].map(() => new ServiceUnavailableError('stock is down'));
try {
  await service.reserve('b-17');
} catch (e) {
  out('three 503s', { error: (e as Error).name, calls: service.calls });
}`,
      },
    ],
    nest: 'Interceptors wrap only route handlers, so a service method gets a wrapper written by hand in every caller, or a community decorator with its own options.',
  },
  {
    id: 'circuit',
    level: 'beginner',
    principles: ['circuit-breaker', 'fail-fast'],
    label: 'A circuit that opens',
    summary:
      'A circuit stops calling a service that keeps failing. `circuits.of(name, options).run(work)` runs the work while the circuit is `closed` and counts how it ended; when the share of failures among the last `windowSize` calls (20) reaches `failureRate` (0.5), once at least `minimumCalls` (10) were counted, the circuit opens, and for `openMs` (30 000 ms) every call fails at once with `CircuitOpenError`, without running the work. `CircuitOpenError` is a `ServiceUnavailableError` (503) with the circuit’s `name` and `retryAfterMs`, the time left until a trial call may go through. `@CircuitBreaker(options)` guards an async method the same way, with a circuit named `Class.method` (or `name`). The counting follows the count-based window of Resilience4j.',
    examples: [
      {
        id: 'resilience-circuit',
        title: 'Six calls to a pricing service that is down',
        intro:
          'The circuit counts four calls; after four failures it opens, and the last two calls never reach the service.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { CircuitOpenError, circuits } from '@leyyo/util-circuit';

const pricing = circuits.of('velo.pricing.PricingService', { windowSize: 4, minimumCalls: 4, openMs: 60_000 });
let reached = 0;
const errors: string[] = [];
let open: CircuitOpenError | undefined;
for (let call = 1; call <= 6; call++) {
  try {
    await pricing.run(async () => {
      reached++;
      throw new ServiceUnavailableError('pricing is down');
    });
  } catch (e) {
    errors.push((e as Error).name);
    if (e instanceof CircuitOpenError) open = e;
  }
}
out('six calls', { errors, reachedTheService: reached, state: pricing.state });
out('the open circuit says', {
  name: open?.params['name'],
  status: open?.params['$status'],
  isServiceUnavailable: open instanceof ServiceUnavailableError,
  hasRetryAfterMs: typeof open?.params['retryAfterMs'] === 'number',
});`,
      },
    ],
    nest: 'No circuit breaker in the framework: opossum or cockatiel, wired by hand around each client.',
  },
  {
    id: 'delays',
    level: 'expert',
    principles: ['retry-backoff'],
    label: 'Delays, backoff and jitter',
    summary:
      "The wait after try `n` failed is `delay = min(delayMs × 2^(n−1), maxDelayMs)`, without the doubling when `isBackoff` is `false`, then spread by `jitter` with `r = random()` from 0 to 1: `'full'` (the default) waits `round(r × delay)`, anywhere from 0 to `delay`, the \"Full Jitter\" of the AWS Architecture Blog, which spreads callers that failed together best; `'none'` waits `delay` exactly; a share `p` from 0 to 1 waits `round(delay × (1 + p × (2r − 1)))`, `delay` ± `p` × `delay`, as the gRPC connection backoff does with 0.2, so the wait may pass `maxDelayMs` by that share. `retryTool.delayOf(options, n, random?)` computes it; `random` of the run options (`Math.random` by default) is the source, so a test gives a fixed one. `delayMs: 0` stays 0 at any try, and every wait is capped at 2 147 483 647 ms, the longest Node.js timer (a longer one fires after 1 ms). `times`, `delayMs` and `maxDelayMs` must be whole numbers of 0 or more and `jitter` one of the three forms; anything else is the `DeveloperError` `leyyo.util.retry.invalid-options` with the `option` that is wrong, before the first try.",
    examples: [
      {
        id: 'resilience-delays',
        title: 'The waits of six tries, by jitter',
        intro: '`random` is fixed at 0.5 and 0.9, so every wait is a known number.',
        kind: 'run',
        logs: false,
        code: `import { retryTool } from '@leyyo/util-retry';

const base = { times: 6, delayMs: 200, maxDelayMs: 5_000 };
const tries = [1, 2, 3, 4, 5, 6];
const half = (): number => 0.5;
const high = (): number => 0.9;
out("jitter 'none'", tries.map((n) => retryTool.delayOf({ ...base, jitter: 'none' }, n)));
out("jitter 'full', random 0.5", tries.map((n) => retryTool.delayOf(base, n, half)));
out('jitter 0.2, random 0.9', tries.map((n) => retryTool.delayOf({ ...base, jitter: 0.2 }, n, high)));
out('isBackoff false', tries.map((n) => retryTool.delayOf({ ...base, isBackoff: false, jitter: 'none' }, n)));
out('the defaults', { delayMs: retryTool.defaultDelayMs, maxDelayMs: retryTool.defaultMaxDelayMs });

for (const options of [{ times: 2, jitter: 2 }, { times: 1.5 }, { times: 2, maxDelayMs: -1 }]) {
  try {
    retryTool.check(options as never);
  } catch (e) {
    const error = e as Error & { code: string; params: Record<string, unknown> };
    out('refused', { error: error.name, code: error.code, option: error.params['option'] });
  }
}`,
      },
    ],
    nest: 'Whatever the retry library of each call does; axios-retry and rxjs `retry` take a delay function written by hand.',
  },
  {
    id: 'server-wait',
    level: 'expert',
    label: 'A wait the server asks for',
    summary:
      '`waitOf(e)` gives the wait the server asked for with an error, in milliseconds, usually from a `Retry-After` read with `retryTool.afterOf(value)`: seconds (`120`, a fraction such as `1.5` too) or an HTTP date (0 when it has passed); `undefined` for nothing or something unreadable (a negative number, numbers that are no date). That wait replaces the computed delay as it is, never jittered. One longer than `maxDelayMs` ends the tries at once and the error is thrown, so a caller never sleeps for minutes because a server said so; a value that is no number of 0 or more is ignored and the options’ delay applies. `retryTool.wait(ms, signal?)` is the wait itself: a promise that resolves after `ms`, or earlier when the signal aborts, without an error.',
    examples: [
      {
        id: 'resilience-server-wait',
        title: 'Retry-After of a partner API',
        intro:
          'The error carries what the server sent. A wait of 3 ms is waited; one of a minute is longer than `maxDelayMs`, so the tries end after the first one.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

out('afterOf', {
  seconds: retryTool.afterOf('120'),
  fraction: retryTool.afterOf('1.5'),
  pastDate: retryTool.afterOf('Wed, 21 Oct 2015 07:28:00 GMT'),
  negative: String(retryTool.afterOf('-1')),
  text: String(retryTool.afterOf('soon')),
  none: String(retryTool.afterOf(undefined)),
});

class PartnerBusyError extends ServiceUnavailableError {}
const retryAfter = new WeakMap<object, string>();
const busy = (header: string): PartnerBusyError => {
  const error = new PartnerBusyError('the partner is busy');
  retryAfter.set(error, header);
  return error;
};

for (const header of ['0.003', '60']) {
  let tries = 0;
  const waits: number[] = [];
  try {
    await retryTool.run(
      async () => {
        tries++;
        if (tries === 1) throw busy(header);
        return 'booked';
      },
      {
        times: 2,
        maxDelayMs: 5_000,
        waitOf: (e) => retryTool.afterOf(retryAfter.get(e as object)),
        onRetry: ({ delayMs }) => waits.push(delayMs),
      },
    );
    out(\`Retry-After: \${header}\`, { answer: 'booked', tries, waits });
  } catch (e) {
    out(\`Retry-After: \${header}\`, { error: (e as Error).name, tries, waits });
  }
}`,
      },
    ],
    nest: 'Read by hand: axios-retry honours `Retry-After` only for some answers, rxjs `retry` not at all.',
  },
  {
    id: 'abort',
    level: 'expert',
    principles: ['timeouts'],
    label: 'Ending the tries with a signal',
    summary:
      '`signal` ends the tries: an abort during a wait ends the wait at once, and `run` throws `aborted(lastError)` (the last error of the work when `aborted` is not given), so a shutdown or a caller that gave up never waits for the next try. A signal that aborted during a try ends the tries before `onRetry`, so no retry is reported that never happens. A signal already aborted before the first try throws its `reason` without running the work. The callbacks never replace the work’s error: an `isRetryable` that throws counts as `false`, a `waitOf` that throws as `undefined`, an `onRetry` that throws is skipped; each is a `warn` line of `leyyo.util.RetryTool` (`a retry callback failed`).',
    examples: [
      {
        id: 'resilience-abort',
        title: 'A booking the rider canceled',
        intro:
          'The first run is canceled in its first wait (the abort comes from `onRetry`, before the wait starts); the second signal was aborted before the first try.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

class BookingCanceledError extends BaseError {}

const controller = new AbortController();
let tries = 0;
try {
  await retryTool.run(
    async () => {
      tries++;
      throw new ServiceUnavailableError('booking is down');
    },
    {
      times: 5,
      delayMs: 60_000,
      signal: controller.signal,
      onRetry: () => controller.abort(),
      aborted: (last) => new BookingCanceledError('the rider canceled', { last: (last as Error).name }),
    },
  );
} catch (e) {
  out('canceled in a wait', { error: (e as Error).name, last: (e as BaseError).params['last'], tries });
}

tries = 0;
try {
  await retryTool.run(async () => { tries++; return 'booked'; }, { times: 2, signal: AbortSignal.abort() });
} catch (e) {
  out('aborted before the first try', { error: (e as Error).name, tries });
}

tries = 0;
try {
  await retryTool.run(
    async () => {
      tries++;
      throw new ServiceUnavailableError('booking is down');
    },
    { times: 2, delayMs: 0, isRetryable: () => { throw new TypeError('a bug in the callback'); } },
  );
} catch (e) {
  out('an isRetryable that throws', { error: (e as Error).name, tries });
}`,
      },
    ],
    nest: 'An `AbortSignal` handed to p-retry, or a `takeUntil` of rxjs; each library ends its waits its own way.',
  },
  {
    id: 'circuit-states',
    level: 'expert',
    principles: ['circuit-breaker'],
    label: 'Half-open, trial calls and what counts',
    summary:
      'A circuit is `closed`, `open` or `half-open` (the names of Resilience4j). After `openMs` an open circuit lets `halfOpenCalls` (3) trial calls through and fails any further call at once with `CircuitOpenError` (`retryAfterMs` 0); when the trials have ended, their share of failures opens it again (`failureRate` or more) or closes it with an empty window. `state` already answers `half-open` when the time is up, before the next call. Only the errors of `failOn` (all by default, subclasses too) for which `isFailure` says yes count as failures; any other error is passed on and not counted at all, and a trial call that ends with such an error gives its trial back. A circuit is made with the options of its first `circuits.of(name)`; later calls by the same name share it and their options are ignored. Opening is a `warn` line of the logger `leyyo.util.Circuit` (`circuit opened`), closing an `info` line. The options are checked as the circuit is made (as the class is defined for `@CircuitBreaker`): `failureRate` above 0 and at most 1, `windowSize`, `minimumCalls` and `halfOpenCalls` whole numbers of 1 or more with `minimumCalls` at most `windowSize`, `openMs` a whole number of 0 or more; else the `DeveloperError` `leyyo.util.circuit.invalid-options` names the options out of range.',
    examples: [
      {
        id: 'resilience-circuit-states',
        title: 'The pricing service comes back',
        intro:
          '`openMs` is 20 ms here so the example waits it out; a 404 is not in `failOn`, so it never counts.',
        kind: 'run',
        logs: false,
        code: `import { NotFoundError, ServiceUnavailableError } from '@leyyo/core';
import { circuits } from '@leyyo/util-circuit';
import { retryTool } from '@leyyo/util-retry';

const options = { windowSize: 2, minimumCalls: 2, openMs: 20, halfOpenCalls: 2, failOn: [ServiceUnavailableError] };
const pricing = circuits.of('velo.pricing.PricingService', options);
const down = async (): Promise<never> => { throw new ServiceUnavailableError('down'); };
const up = async (): Promise<string> => 'ok';
const states: string[] = [pricing.state];

for (let call = 0; call < 3; call++) {
  await pricing.run(async () => { throw new NotFoundError('no such bike'); }).catch(() => undefined);
}
states.push(pricing.state);
await pricing.run(down).catch(() => undefined);
await pricing.run(down).catch(() => undefined);
states.push(pricing.state);
await retryTool.wait(30);
states.push(pricing.state);
await pricing.run(up);
await pricing.run(up);
states.push(pricing.state);
out('closed, three 404s, two 503s, the wait, two trials', states);

out('the same name, the same circuit', circuits.of('velo.pricing.PricingService', { failureRate: 1 }) === pricing);
try {
  circuits.of('velo.stock.StockService', { failureRate: 2, windowSize: 5, minimumCalls: 6 });
} catch (e) {
  const error = e as Error & { code: string; params: Record<string, unknown> };
  out('refused', { error: error.name, code: error.code, options: error.params['options'] });
}`,
      },
    ],
    nest: 'opossum counts in a time window (`rollingCountTimeout`) with its own option names; it is wired by hand per client.',
  },
  {
    id: 'together',
    level: 'expert',
    principles: ['retry-backoff', 'circuit-breaker', 'timeouts'],
    label: 'Retries, circuits and time limits together',
    summary:
      'Interceptors of one method run in their written order, the first outermost, so `@Retryable` written above `@CircuitBreaker` sends every try through the circuit, as Resilience4j orders them. Keep `CircuitOpenError` out of the tries (`isRetryable: (e) => !(e instanceof CircuitOpenError)`): it is a `ServiceUnavailableError`, so `retryOn: [ServiceUnavailableError]` alone would wait on an open circuit. The two packages have no time limit of their own: a time limit belongs to one try, in the transport that makes the call, and a try that ran out of time fails with the transport’s error, which the retry may try again and the circuit counts. `HttpClient` and `@Remote` of `@leyyo/http` work this way: `timeoutMs` limits every try (`HttpClientTimeoutError`), the retry tries again when the server could not be reached, did not answer in time or answered 502, 503 or 504, only for `GET`, `HEAD`, `PUT`, `DELETE` and `OPTIONS` unless `methods` says otherwise, and the circuit counts the same failures; a 4xx never counts and an open circuit is never tried again. `@RemoteService` of `@leyyo/util-remote` writes the time limit, the retry and the circuit of a called service once, for every client of it.',
    examples: [
      {
        id: 'resilience-together',
        title: 'A stock service that stays down',
        intro:
          'The retry is written first, so it is outside. The circuit opens after the second try; the third try gets `CircuitOpenError`, which is not tried again. The second call fails at once.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { CircuitBreaker, CircuitOpenError } from '@leyyo/util-circuit';
import { Retryable } from '@leyyo/util-retry';

class StockService {
  reached = 0;

  @Retryable({ times: 3, delayMs: 1, jitter: 'none', isRetryable: (e) => !(e instanceof CircuitOpenError) })
  @CircuitBreaker({ windowSize: 2, minimumCalls: 2, openMs: 60_000 })
  async reserve(bikeId: string): Promise<string> {
    this.reached++;
    throw new ServiceUnavailableError(\`stock of \${bikeId} is down\`);
  }
}

const stock = new StockService();
for (const call of ['first call', 'second call']) {
  try {
    await stock.reserve('b-17');
  } catch (e) {
    out(call, { error: (e as Error).name, reachedTheService: stock.reached });
  }
}`,
      },
    ],
    nest: 'A timeout operator of rxjs, a retry library and opossum stacked by hand; their order and which errors pass between them are written per client.',
  },
  {
    id: 'errors',
    level: 'expert',
    label: 'Which errors are retried and counted',
    summary:
      'Errors are told apart by their class. `retryTool.run` tries every error again unless `isRetryable` says no; `@Retryable` takes the classes of `retryOn` (subclasses too) and `isRetryable`, and never a `DeveloperError`. A circuit counts the classes of `failOn` and `isFailure`, every error by default. The table under this section lists what each area of the platform does. The mistakes of the code are `DeveloperError`s with a key: `leyyo.util.retry.invalid-options` and `leyyo.util.circuit.invalid-options` for options out of range (as the class is defined, for the decorators), `leyyo.util.retry.not-async` and `leyyo.util.circuit.not-async` at the first call of a decorated method that returns no promise: a wait between tries and the count of a circuit both need an async method.',
    examples: [
      {
        id: 'resilience-errors',
        title: 'The mistakes, by their key',
        intro:
          'A class with wrong options fails as it is defined; a method that answers at once fails at its first call. A `DeveloperError` of the work is never tried again.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { CircuitBreaker } from '@leyyo/util-circuit';
import { Retryable } from '@leyyo/util-retry';

const keyOf = (e: unknown): unknown => (e as DeveloperError).code;

try {
  class Wrong {
    @Retryable({ times: -1 }) async load(): Promise<void> {}
  }
  out('defined', Wrong.name);
} catch (e) {
  out('times: -1', keyOf(e));
}
try {
  class Wrong {
    @CircuitBreaker({ openMs: 1.5 }) async load(): Promise<void> {}
  }
  out('defined', Wrong.name);
} catch (e) {
  out('openMs: 1.5', keyOf(e));
}

class FleetService {
  calls = 0;
  @Retryable({ times: 2 }) now(): string {
    return 'now';
  }
  @CircuitBreaker() today(): string {
    return 'today';
  }
  @Retryable({ times: 3, delayMs: 1 }) async load(): Promise<void> {
    this.calls++;
    throw new DeveloperError('velo.fleet.no-region', { hint: 'no region is set', fix: 'set the region' });
  }
}
const fleet = new FleetService();
for (const call of [() => fleet.now(), () => fleet.today()]) {
  try {
    await call();
  } catch (e) {
    out('a method that is not async', keyOf(e));
  }
}
try {
  await fleet.load();
} catch (e) {
  out('a DeveloperError of the work', { code: keyOf(e), calls: fleet.calls });
}`,
      },
    ],
    nest: 'Each library decides by its own options: an error filter of p-retry, `errorFilter` of opossum, a status list of axios-retry.',
  },
  {
    id: 'own-area',
    level: 'guru',
    principles: ['retry-backoff', 'single-source'],
    label: 'An area’s retry on retryTool',
    summary:
      '`@leyyo/util-retry` is the one retry of the platform: an area keeps only what is its own (which errors are worth another try, where the server’s wait comes from, its own limits such as at most 10 tries, what a canceled wait throws) and runs its tries with `retryTool.run`. The HTTP clients of `@leyyo/http` do it this way, and SQL transactions run again after a `SqlDeadlockError` with it; the reconnect loops of brokers and queues take their waits from `retryTool.delayOf` (1 s doubled up to 30 s, ±20 %) and wait with `retryTool.wait`. A library that adds a retry of its own writes a small policy object like the one below, checks its own limits, then calls `retryTool.check` for the rest; a circuit of its own uses `circuits.of` with an `isFailure` that counts the same failures as its retry.',
    examples: [
      {
        id: 'resilience-own-area',
        title: 'The retry policy of a payment gateway client',
        intro:
          'Only timeouts and a 503 of the gateway are tried again, the gateway’s `Retry-After` is kept with its error, and a canceled wait throws the client’s own error. The reconnect waits are the ones brokers and queues use, with a fixed random.',
        kind: 'run',
        logs: false,
        code: `import { BadRequestError, BaseError, DeveloperError, GatewayTimeoutError, ServiceUnavailableError } from '@leyyo/core';
import { retryTool, type RetryOptions } from '@leyyo/util-retry';

class PaymentCanceledError extends BaseError {}

class PaymentRetry {
  private readonly _retryAfter = new WeakMap<object, number>();

  check(options: RetryOptions): void {
    if (options.times > 5) {
      throw new DeveloperError('velo.payment.invalid-retry', { times: options.times, hint: 'at most 5 tries', fix: 'times: 1 to 5' });
    }
    retryTool.check(options);
  }

  isRetryable(e: unknown): boolean {
    return e instanceof GatewayTimeoutError || e instanceof ServiceUnavailableError;
  }

  mark<E extends object>(error: E, headers: Readonly<Record<string, string>>): E {
    const ms = retryTool.afterOf(headers['retry-after']);
    if (ms !== undefined) this._retryAfter.set(error, ms);
    return error;
  }

  run<R>(options: RetryOptions, work: () => Promise<R>, signal?: AbortSignal): Promise<R> {
    this.check(options);
    return retryTool.run(work, {
      ...options,
      isRetryable: (e) => this.isRetryable(e),
      waitOf: (e) => (typeof e === 'object' && e !== null ? this._retryAfter.get(e) : undefined),
      signal,
      aborted: () => new PaymentCanceledError('the payment was canceled'),
    });
  }
}

const policy = new PaymentRetry();
const answers = [
  () => policy.mark(new ServiceUnavailableError('busy'), { 'retry-after': '0.002' }),
  () => new GatewayTimeoutError('slow'),
];
let tries = 0;
const charged = await policy.run({ times: 3, delayMs: 1 }, async () => {
  const next = answers[tries++];
  if (next !== undefined) throw next();
  return 'charged';
});
out('a busy gateway, then a slow one', { charged, tries });

tries = 0;
try {
  await policy.run({ times: 3, delayMs: 1 }, async () => {
    tries++;
    throw new BadRequestError('card declined');
  });
} catch (e) {
  out('a declined card', { error: (e as Error).name, tries });
}
try {
  await policy.run({ times: 9 }, async () => 'never');
} catch (e) {
  out('its own limit', (e as DeveloperError).code);
}

const reconnect = { times: 0, delayMs: 1000, maxDelayMs: 30_000, jitter: 0.2 } as const;
out('reconnect waits, random 0.5', [1, 2, 3, 4, 5, 6, 7].map((n) => retryTool.delayOf(reconnect, n, () => 0.5)));`,
      },
    ],
    nest: 'Each library ships its own retry (the driver’s options, axios-retry, a loop in the code), so their delays, jitter and stop conditions differ.',
  },
  {
    id: 'testing',
    level: 'guru',
    label: 'Retries and circuits in tests',
    summary:
      "A test makes the waits known or zero: `delayMs: 0` (it stays 0 at any try), `jitter: 'none'`, or a fixed `random` in the run options; `retryTool.delayOf(options, n, random)` checks a wait without waiting it, and fake timers (`vi.useFakeTimers()`) move a real wait on. Circuits live by name for the whole process, so a test that opens one forgets them all afterwards with `circuits.$testReset()`; a circuit of the same name is then made again with the options of its next first use.",
    examples: [
      {
        id: 'resilience-testing',
        title: 'A fresh circuit for every test',
        intro: 'After the reset the same name gives a new, closed circuit.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { circuits } from '@leyyo/util-circuit';
import { retryTool } from '@leyyo/util-retry';

const first = circuits.of('velo.stock.StockService', { windowSize: 1, minimumCalls: 1 });
await first.run(async () => { throw new ServiceUnavailableError('down'); }).catch(() => undefined);
out('before the reset', first.state);
circuits.$testReset();
const second = circuits.of('velo.stock.StockService', { windowSize: 1, minimumCalls: 1 });
out('after the reset', { isSame: second === first, state: second.state });

let tries = 0;
await retryTool
  .run(async () => { tries++; throw new ServiceUnavailableError('down'); }, { times: 4, delayMs: 0 })
  .catch(() => undefined);
out('delayMs 0: five tries, no wait', { tries, wait: retryTool.delayOf({ times: 4, delayMs: 0 }, 4) });`,
      },
    ],
    nest: 'Jest’s fake timers around a retry library; a circuit breaker of opossum is made per test by hand.',
  },
];

/** The options of `retryTool.run`, with their defaults. */
export const RETRY_OPTIONS = [
  {
    name: 'times',
    value: 'required',
    what: 'tries after the first one, a whole number of 0 or more; 0 runs the work once',
  },
  {
    name: 'delayMs',
    value: '100',
    what: 'the wait before the first try again, whole milliseconds',
  },
  {
    name: 'maxDelayMs',
    value: '30 000',
    what: 'the longest wait; a doubled delay stops there, a longer wait the server asks for ends the tries',
  },
  { name: 'isBackoff', value: 'true', what: 'doubles the wait before each further try' },
  { name: 'jitter', value: "'full'", what: "`'full'`, `'none'` or a share from 0 to 1" },
  {
    name: 'isRetryable',
    value: 'every error',
    what: 'whether an error is worth another try; one that throws counts as `false`',
  },
  {
    name: 'waitOf',
    value: 'none',
    what: 'the wait the server asked for, in ms (`retryTool.afterOf` of a `Retry-After`)',
  },
  {
    name: 'signal',
    value: 'none',
    what: 'ends a wait and the tries; aborted before the first try, throws its `reason`',
  },
  {
    name: 'aborted',
    value: 'the last error',
    what: 'what an abort during a wait throws, from the last error',
  },
  { name: 'onRetry', value: 'none', what: 'hears `{ attempt, error, delayMs }` before every wait' },
  {
    name: 'random',
    value: '`Math.random`',
    what: 'the source of the jitter, 0 to 1; tests give a fixed one',
  },
] as const;

/** The options of a circuit, with their defaults. */
export const CIRCUIT_OPTIONS = [
  {
    name: 'failureRate',
    value: '0.5',
    what: 'the share of failures among the last calls that opens the circuit; above 0, at most 1',
  },
  { name: 'windowSize', value: '20', what: 'the last calls the share is counted over' },
  {
    name: 'minimumCalls',
    value: '10',
    what: 'the calls needed before the share counts, at most `windowSize`',
  },
  {
    name: 'openMs',
    value: '30 000',
    what: 'how long an open circuit fails calls before trial calls go through',
  },
  {
    name: 'halfOpenCalls',
    value: '3',
    what: 'the trial calls; their share closes the circuit or opens it again',
  },
  {
    name: 'failOn',
    value: 'every error',
    what: 'error classes that count as failures (subclasses too)',
  },
  {
    name: 'isFailure',
    value: 'every error',
    what: 'whether an error counts, beside `failOn`; one that does not is not counted',
  },
  {
    name: 'name',
    value: '`Class.method`',
    what: 'only `@CircuitBreaker`: the circuit’s name, to share one between methods',
  },
] as const;

/** What each area of the platform tries again and counts. */
export const RETRY_AREAS = [
  {
    area: '`retryTool.run`',
    retried: 'every error, or what `isRetryable` accepts',
    counted: '-',
  },
  {
    area: '`@Retryable`',
    retried: 'the classes of `retryOn` and what `isRetryable` accepts; never a `DeveloperError`',
    counted: '-',
  },
  {
    area: '`circuits.of`, `@CircuitBreaker`',
    retried: '-',
    counted: 'the classes of `failOn` and what `isFailure` accepts; every error by default',
  },
  {
    area: '`HttpClient`, `@Remote` (`@leyyo/http`)',
    retried:
      'not reached (`HttpClientNetworkError`), no answer in time (`HttpClientTimeoutError`), 502, 503, 504; never `CircuitOpenError`, a body that cannot be read or is too large, a refused token; only `GET`, `HEAD`, `PUT`, `DELETE`, `OPTIONS` unless `methods` names more; 1 to 10 times',
    counted: 'the same failures as the retry; a 4xx never',
  },
  {
    area: 'SQL transactions (`@leyyo/sql`)',
    retried: '`SqlDeadlockError`, 50 ms doubled up to 1 s, ±20 %',
    counted: '-',
  },
  {
    area: 'Broker and queue reconnects',
    retried:
      'a lost connection (reconnect, receive, restart): waits of 1 s doubled up to 30 s, ±20 %',
    counted: '-',
  },
] as const;
