/**
 * The resilience page (`/resilience/`): trying a work again (`@leyyo/util-retry`: `retryTool`,
 * `@Retryable`) and circuit breakers (`@leyyo/util-circuit`: `circuits`, `@CircuitBreaker`,
 * `CircuitOpenError`), how they combine with the time limit of a call, and which errors each of
 * them counts. The examples run as they are shown, one process each (`npm run examples:generate
 * resilience`, `isolate`); their outputs go into `resilience.generated.json`. The page draws them
 * `natural` (`src/components/natural.ts`): each `out('label', expr);` is shown as
 * `console.log(expr);`, so an example reads as an application's code, one scenario each. The
 * services they call are stand-ins, hidden (`// hide`); the tries show in the log lines, the
 * misuse errors and the edge cases are told in the summaries. Never a measured time.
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
          "The pricing client is a stand-in that answers 503 twice, then the price. `jitter: 'none'` keeps the waits as computed: 5 ms, then 10 ms.",
        kind: 'run',
        code: `import { logger, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

// hide-start
let restarting = 2;
const pricingApi = {
  async hourlyPrice(bikeId: string) {
    if (restarting-- > 0) throw new ServiceUnavailableError('pricing is restarting');
    return { bikeId, perHourEur: 4 };
  },
};
// hide-end
const log = logger.named('velo.rentals.PriceLookup');

const price = await retryTool.run(() => pricingApi.hourlyPrice('b-17'), {
  times: 3,
  delayMs: 5,
  jitter: 'none',
  isRetryable: (e) => e instanceof ServiceUnavailableError,
  onRetry: ({ attempt, delayMs }) => log.warn('pricing retried', { attempt, delayMs }),
});
out('price', price);`,
      },
      {
        id: 'resilience-retry-bad-request',
        title: 'A 400 is not worth another try',
        intro:
          '`isRetryable` says no, so the error is thrown at the first try, as it is: no `pricing retried` line.',
        kind: 'run',
        code: `import { BadRequestError, logger, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

// hide-start
const pricingApi = {
  async hourlyPrice(bikeId: string): Promise<{ bikeId: string; perHourEur: number }> {
    throw new BadRequestError(\`unknown bike \${bikeId}\`);
  },
};
// hide-end
const log = logger.named('velo.rentals.PriceLookup');

try {
  await retryTool.run(() => pricingApi.hourlyPrice('b-99'), {
    times: 3,
    delayMs: 5,
    isRetryable: (e) => e instanceof ServiceUnavailableError,
    onRetry: ({ attempt, delayMs }) => log.warn('pricing retried', { attempt, delayMs }),
  });
} catch (e) {
  out('error', (e as Error).message);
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
      '`@Retryable(options)` tries an async method of a class again with the options of `retryTool.run`, on `defineMethodInterceptor` of `@leyyo/core`, so it works on a service of `@Injectable` and on any other class. `retryOn` lists the error classes worth another try (a subclass counts too) and `isRetryable` decides beside it; both must say yes, and without them every error is tried again except a `DeveloperError`, which is never tried again: a mistake in the code fails at once. Every failed try that is tried again is a `warn` line of the class’s logger (`tried again`, with the method, the try, the wait and the error’s name). When the tries run out (three 503s with `times: 2`), the last error is thrown as it is. Wrong options fail when the class is defined; a method that returns no promise fails at its first call.',
    examples: [
      {
        id: 'resilience-retryable',
        title: 'Reserving a bike while stock restarts',
        intro:
          'The stock client is a stand-in that answers one 503. The `warn` line is the decorator’s.',
        kind: 'run',
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { Retryable } from '@leyyo/util-retry';

// hide-start
const stockAnswers: Error[] = [new ServiceUnavailableError('stock is restarting')];
const stockApi = {
  async hold(bikeId: string): Promise<void> {
    const failure = stockAnswers.shift();
    if (failure !== undefined) throw failure;
  },
};
// hide-end
class ReservationService {
  @Retryable({ times: 2, delayMs: 1, jitter: 'none', retryOn: [ServiceUnavailableError] })
  async reserve(bikeId: string): Promise<string> {
    await stockApi.hold(bikeId);
    return \`reserved \${bikeId}\`;
  }
}

const reservations = new ReservationService();
const answer = await reservations.reserve('b-17');
out('answer', answer);`,
      },
      {
        id: 'resilience-retryable-conflict',
        title: 'A bike someone else reserved',
        intro: 'A 409 is not in `retryOn`: thrown at the first call, with no `tried again` line.',
        kind: 'run',
        code: `import { ConflictError, ServiceUnavailableError } from '@leyyo/core';
import { Retryable } from '@leyyo/util-retry';

// hide-start
const stockApi = {
  async hold(bikeId: string): Promise<void> {
    throw new ConflictError(\`\${bikeId} is already reserved\`);
  },
};
// hide-end
class ReservationService {
  @Retryable({ times: 2, delayMs: 1, jitter: 'none', retryOn: [ServiceUnavailableError] })
  async reserve(bikeId: string): Promise<string> {
    await stockApi.hold(bikeId);
    return \`reserved \${bikeId}\`;
  }
}

try {
  await new ReservationService().reserve('b-17');
} catch (e) {
  out('error', (e as Error).message);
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
      'A circuit stops calling a service that keeps failing. `circuits.of(name, options).run(work)` runs the work while the circuit is `closed` and counts how it ended; when the share of failures among the last `windowSize` calls (20) reaches `failureRate` (0.5), once at least `minimumCalls` (10) were counted, the circuit opens, and for `openMs` (30 000 ms) every call fails at once with `CircuitOpenError`, without running the work. `CircuitOpenError` is a `ServiceUnavailableError` (503, so a caller that only knows 503s handles it too) with the circuit’s `name` and `retryAfterMs`, the time left until a trial call may go through. `@CircuitBreaker(options)` guards an async method the same way, with a circuit named `Class.method` (or `name`). The counting follows the count-based window of Resilience4j.',
    examples: [
      {
        id: 'resilience-circuit',
        title: 'A list price while pricing is down',
        intro:
          'The pricing client is a stand-in that always answers 503. After four failed rentals the circuit opens (the `warn` line); the next price is the list price, and the service is not called.',
        kind: 'run',
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { CircuitOpenError, circuits } from '@leyyo/util-circuit';

// hide-start
const pricingApi = {
  async hourlyPrice(bikeId: string): Promise<number> {
    throw new ServiceUnavailableError(\`no price for \${bikeId}: pricing is down\`);
  },
};
// hide-end
const LIST_PRICE_EUR = 5;
const pricing = circuits.of('velo.pricing.PricingService', { windowSize: 4, minimumCalls: 4, openMs: 60_000 });

async function hourlyPrice(bikeId: string): Promise<number> {
  try {
    return await pricing.run(() => pricingApi.hourlyPrice(bikeId));
  } catch (e) {
    if (e instanceof CircuitOpenError) return LIST_PRICE_EUR;
    throw e;
  }
}

for (const bikeId of ['b-11', 'b-12', 'b-13', 'b-14']) {
  await hourlyPrice(bikeId).catch(() => undefined);
}
out('state', pricing.state);

const price = await hourlyPrice('b-17');
out('price', price);`,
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
      "The wait after try `n` failed is `delay = min(delayMs × 2^(n−1), maxDelayMs)`, without the doubling when `isBackoff` is `false` (then every wait is `delayMs`), then spread by `jitter` with `r = random()` from 0 to 1: `'full'` (the default) waits `round(r × delay)`, anywhere from 0 to `delay`, the \"Full Jitter\" of the AWS Architecture Blog, which spreads callers that failed together best; `'none'` waits `delay` exactly; a share `p` from 0 to 1 waits `round(delay × (1 + p × (2r − 1)))`, `delay` ± `p` × `delay`, as the gRPC connection backoff does with 0.2, so the wait may pass `maxDelayMs` by that share. `retryTool.delayOf(options, n, random?)` computes it; `random` of the run options (`Math.random` by default) is the source, so a test gives a fixed one. The defaults are `retryTool.defaultDelayMs` (100) and `retryTool.defaultMaxDelayMs` (30 000). `delayMs: 0` stays 0 at any try, and every wait is capped at 2 147 483 647 ms, the longest Node.js timer (a longer one fires after 1 ms). `times`, `delayMs` and `maxDelayMs` must be whole numbers of 0 or more and `jitter` one of the three forms; anything else (`times: 1.5`, `maxDelayMs: -1`, `jitter: 2`) is the `DeveloperError` `leyyo.util.retry.invalid-options` with the `option` that is wrong, before the first try; `retryTool.check(options)` runs the same check on its own.",
    examples: [
      {
        id: 'resilience-delays',
        title: 'The waits of six tries',
        intro: 'Doubled from 200 ms, capped at 5 s, not spread.',
        kind: 'run',
        logs: false,
        code: `import { retryTool } from '@leyyo/util-retry';

const options = { times: 6, delayMs: 200, maxDelayMs: 5_000, jitter: 'none' } as const;

const waits = [1, 2, 3, 4, 5, 6].map((attempt) => retryTool.delayOf(options, attempt));
out('waits', waits);`,
      },
      {
        id: 'resilience-delays-jitter',
        title: 'The same waits, spread',
        intro:
          "`random` is fixed, as in a test: `'full'` with 0.5 waits half of each delay, `0.2` with 0.9 waits 16 % more, past the cap at the last try.",
        kind: 'run',
        logs: false,
        code: `import { retryTool } from '@leyyo/util-retry';

const options = { times: 6, delayMs: 200, maxDelayMs: 5_000 };
const attempts = [1, 2, 3, 4, 5, 6];

const full = attempts.map((attempt) => retryTool.delayOf({ ...options, jitter: 'full' }, attempt, () => 0.5));
out('full', full);

const grpcLike = attempts.map((attempt) => retryTool.delayOf({ ...options, jitter: 0.2 }, attempt, () => 0.9));
out('0.2', grpcLike);`,
      },
    ],
    nest: 'Whatever the retry library of each call does; axios-retry and rxjs `retry` take a delay function written by hand.',
  },
  {
    id: 'server-wait',
    level: 'expert',
    label: 'A wait the server asks for',
    summary:
      '`waitOf(e)` gives the wait the server asked for with an error, in milliseconds, usually from a `Retry-After` read with `retryTool.afterOf(value)`: seconds (`120`, a fraction such as `1.5` too) or an HTTP date (0 when it has passed); `undefined` for nothing or something unreadable (a negative number such as `-1`, a text such as `soon`, numbers that are no date). That wait replaces the computed delay as it is, never jittered. One longer than `maxDelayMs` ends the tries at once and the error is thrown, so a caller never sleeps for minutes because a server said so; a value that is no number of 0 or more is ignored and the options’ delay applies. `retryTool.wait(ms, signal?)` is the wait itself: a promise that resolves after `ms`, or earlier when the signal aborts, without an error.',
    examples: [
      {
        id: 'resilience-server-wait-after',
        title: 'Reading Retry-After',
        intro: 'Seconds, a fraction and a date that has passed.',
        kind: 'run',
        logs: false,
        code: `import { retryTool } from '@leyyo/util-retry';

out('120', retryTool.afterOf('120'));
out('1.5', retryTool.afterOf('1.5'));
out('a past date', retryTool.afterOf('Wed, 21 Oct 2015 07:28:00 GMT'));`,
      },
      {
        id: 'resilience-server-wait',
        title: 'A partner API that is busy for a moment',
        intro:
          'The partner client is a stand-in: its first answer is a 503 with `Retry-After: 0.003`, the error keeps the header in its params. The wait is the server’s 3 ms, not the computed one.',
        kind: 'run',
        code: `import { BaseError, logger, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

class PartnerBusyError extends ServiceUnavailableError {}

// hide-start
let isBusy = true;
const partnerApi = {
  async book(bikeId: string): Promise<string> {
    if (!isBusy) return \`booked \${bikeId}\`;
    isBusy = false;
    throw new PartnerBusyError('the partner is busy', { retryAfter: '0.003' });
  },
};
// hide-end
const log = logger.named('velo.partners.PartnerBooking');

const booking = await retryTool.run(() => partnerApi.book('b-17'), {
  times: 2,
  maxDelayMs: 5_000,
  waitOf: (e) => retryTool.afterOf((e as BaseError).params['retryAfter'] as string | undefined),
  onRetry: ({ attempt, delayMs }) => log.warn('partner retried', { attempt, delayMs }),
});
out('booking', booking);`,
      },
      {
        id: 'resilience-server-wait-long',
        title: 'A partner API that asks for a minute',
        intro:
          '`Retry-After: 60` is longer than `maxDelayMs`, so the tries end after the first one and its error is thrown.',
        kind: 'run',
        code: `import { BaseError, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

class PartnerBusyError extends ServiceUnavailableError {}

// hide-start
const partnerApi = {
  async book(bikeId: string): Promise<string> {
    throw new PartnerBusyError(\`the partner is busy, \${bikeId} not booked\`, { retryAfter: '60' });
  },
};
// hide-end

try {
  await retryTool.run(() => partnerApi.book('b-17'), {
    times: 2,
    maxDelayMs: 5_000,
    waitOf: (e) => retryTool.afterOf((e as BaseError).params['retryAfter'] as string | undefined),
  });
} catch (e) {
  out('error', (e as Error).message);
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
      '`signal` ends the tries: an abort during a wait ends the wait at once, and `run` throws `aborted(lastError)` (the last error of the work when `aborted` is not given), so a shutdown or a caller that gave up never waits for the next try. A signal that aborted during a try ends the tries before `onRetry`, so no retry is reported that never happens. A signal already aborted before the first try throws its `reason` (an `AbortError` for `AbortSignal.abort()`) without running the work. The callbacks never replace the work’s error: an `isRetryable` that throws counts as `false` (the work’s error is thrown after its first try), a `waitOf` that throws as `undefined`, an `onRetry` that throws is skipped; each is a `warn` line of `leyyo.util.RetryTool` (`a retry callback failed`).',
    examples: [
      {
        id: 'resilience-abort',
        title: 'A booking the rider canceled',
        intro:
          'The booking client is a stand-in that is down. The first try fails, the wait would be a minute; the rider cancels 10 ms into it.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

class BookingCanceledError extends BaseError {}

// hide-start
const bookingApi = {
  async book(bikeId: string): Promise<string> {
    throw new ServiceUnavailableError(\`booking of \${bikeId} is down\`);
  },
};
// hide-end
const controller = new AbortController();
setTimeout(() => controller.abort(), 10);

try {
  await retryTool.run(() => bookingApi.book('b-17'), {
    times: 5,
    delayMs: 60_000,
    signal: controller.signal,
    aborted: (last) => new BookingCanceledError('the rider canceled', { last: (last as Error).name }),
  });
} catch (e) {
  out('error', (e as Error).message);
  out('last', (e as BaseError).params['last']);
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
      'A circuit is `closed`, `open` or `half-open` (the names of Resilience4j). After `openMs` an open circuit lets `halfOpenCalls` (3) trial calls through and fails any further call at once with `CircuitOpenError` (`retryAfterMs` 0); when the trials have ended, their share of failures opens it again (`failureRate` or more) or closes it with an empty window. `state` already answers `half-open` when the time is up, before the next call. Only the errors of `failOn` (all by default, subclasses too) for which `isFailure` says yes count as failures; any other error is passed on and not counted at all, and a trial call that ends with such an error gives its trial back. A circuit is made with the options of its first `circuits.of(name)`; later calls by the same name return the same circuit and their options are ignored. Opening is a `warn` line of the logger `leyyo.util.Circuit` (`circuit opened`), closing an `info` line. The options are checked as the circuit is made (as the class is defined for `@CircuitBreaker`), as `circuits.check(options)` does: `failureRate` above 0 and at most 1, `windowSize`, `minimumCalls` and `halfOpenCalls` whole numbers of 1 or more with `minimumCalls` at most `windowSize`, `openMs` a whole number of 0 or more; else the `DeveloperError` `leyyo.util.circuit.invalid-options` names every option out of range (`options`: `failureRate` and `minimumCalls` for `failureRate: 2, windowSize: 5, minimumCalls: 6`).',
    examples: [
      {
        id: 'resilience-circuit-states',
        title: 'The pricing service comes back',
        intro:
          'The pricing client is a stand-in that is down, then up again. `openMs` is 20 ms here so the example waits it out; two trials pass and the circuit closes.',
        kind: 'run',
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { circuits } from '@leyyo/util-circuit';
import { retryTool } from '@leyyo/util-retry';

// hide-start
let isDown = true;
const pricingApi = {
  async hourlyPrice(bikeId: string): Promise<number> {
    if (isDown) throw new ServiceUnavailableError(\`no price for \${bikeId}\`);
    return 4;
  },
};
// hide-end
const pricing = circuits.of('velo.pricing.PricingService', {
  windowSize: 2,
  minimumCalls: 2,
  openMs: 20,
  halfOpenCalls: 2,
});

await pricing.run(() => pricingApi.hourlyPrice('b-11')).catch(() => undefined);
await pricing.run(() => pricingApi.hourlyPrice('b-12')).catch(() => undefined);
out('state', pricing.state);

await retryTool.wait(30);
out('state 2', pricing.state);

isDown = false; // hide
await pricing.run(() => pricingApi.hourlyPrice('b-13'));
await pricing.run(() => pricingApi.hourlyPrice('b-14'));
out('state 3', pricing.state);`,
      },
      {
        id: 'resilience-circuit-fail-on',
        title: 'A bike that does not exist is no failure',
        intro:
          'Only 503s count (`failOn`). Three 404s pass through to the caller and the circuit stays closed.',
        kind: 'run',
        logs: false,
        code: `import { NotFoundError, ServiceUnavailableError } from '@leyyo/core';
import { circuits } from '@leyyo/util-circuit';

// hide-start
const pricingApi = {
  async hourlyPrice(bikeId: string): Promise<number> {
    throw new NotFoundError(\`no such bike: \${bikeId}\`);
  },
};
// hide-end
const pricing = circuits.of('velo.pricing.PricingService', {
  windowSize: 2,
  minimumCalls: 2,
  failOn: [ServiceUnavailableError],
});

for (const bikeId of ['b-97', 'b-98', 'b-99']) {
  await pricing.run(() => pricingApi.hourlyPrice(bikeId)).catch(() => undefined);
}
out('state', pricing.state);`,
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
          'The stock client is a stand-in that is down. The retry is written first, so it is outside: the first two tries fail and are tried again (the second one opens the circuit), the third gets `CircuitOpenError`, which is not tried again. The next reservation fails at once, without a line.',
        kind: 'run',
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { CircuitBreaker, CircuitOpenError } from '@leyyo/util-circuit';
import { Retryable } from '@leyyo/util-retry';

// hide-start
const stockApi = {
  async hold(bikeId: string): Promise<void> {
    throw new ServiceUnavailableError(\`stock of \${bikeId} is down\`);
  },
};
// hide-end
class StockService {
  @Retryable({ times: 3, delayMs: 1, jitter: 'none', isRetryable: (e) => !(e instanceof CircuitOpenError) })
  @CircuitBreaker({ windowSize: 2, minimumCalls: 2, openMs: 60_000 })
  async reserve(bikeId: string): Promise<void> {
    await stockApi.hold(bikeId);
  }
}

const stock = new StockService();
try {
  await stock.reserve('b-17');
} catch (e) {
  out('first', (e as Error).name);
}
try {
  await stock.reserve('b-18');
} catch (e) {
  out('next', (e as Error).name);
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
      'Errors are told apart by their class. `retryTool.run` tries every error again unless `isRetryable` says no; `@Retryable` takes the classes of `retryOn` (subclasses too) and `isRetryable`, and never a `DeveloperError`: a mistake in the code runs once. A circuit counts the classes of `failOn` and `isFailure`, every error by default. The table under this section lists what each area of the platform does. The mistakes of the code are `DeveloperError`s with a key: `leyyo.util.retry.invalid-options` and `leyyo.util.circuit.invalid-options` for options out of range (as the class is defined, for the decorators: `@Retryable({ times: -1 })`, `@CircuitBreaker({ openMs: 1.5 })`), `leyyo.util.retry.not-async` and `leyyo.util.circuit.not-async` at the first call of a decorated method that returns no promise: a wait between tries and the count of a circuit both need an async method.',
    examples: [
      {
        id: 'resilience-errors',
        title: 'A retry on a method that answers at once',
        intro: 'The method returns a plain value, so there is nothing to wait between tries.',
        kind: 'run',
        logs: false,
        code: `import { DeveloperError } from '@leyyo/core';
import { Retryable } from '@leyyo/util-retry';

class FleetService {
  @Retryable({ times: 2 })
  region(): string {
    return 'izmir';
  }
}

try {
  await new FleetService().region();
} catch (e) {
  out('code', (e as DeveloperError).code);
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
      '`@leyyo/util-retry` is the one retry of the platform: an area keeps only what is its own (which errors are worth another try, where the server’s wait comes from, its own limits such as at most 10 tries, what a canceled wait throws) and runs its tries with `retryTool.run`. The HTTP clients of `@leyyo/http` do it this way, and SQL transactions run again after a `SqlDeadlockError` with it; the reconnect loops of brokers and queues take their waits from `retryTool.delayOf` (1 s doubled up to 30 s, ±20 %) and wait with `retryTool.wait`. A library that adds a retry of its own writes a small policy object like the one below, checks its own limits (`times: 9` fails here with `velo.payment.invalid-retry`), then calls `retryTool.check` for the rest; a declined card (a 400) is thrown at its first try. A circuit of its own uses `circuits.of` with an `isFailure` that counts the same failures as its retry.',
    examples: [
      {
        id: 'resilience-own-area',
        title: 'The retry policy of a payment gateway client',
        intro:
          'Only timeouts and a 503 of the gateway are tried again, the gateway’s `Retry-After` is kept with its error, and a canceled wait throws the client’s own error. The gateway is a stand-in: busy, then slow, then it charges.',
        kind: 'run',
        logs: false,
        code: `import { BaseError, DeveloperError, GatewayTimeoutError, ServiceUnavailableError } from '@leyyo/core';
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
// hide-start
const gatewayAnswers = [
  () => policy.mark(new ServiceUnavailableError('busy'), { 'retry-after': '0.002' }),
  () => new GatewayTimeoutError('slow'),
];
const gateway = {
  async charge(rentalId: string, amountEur: number): Promise<string> {
    const next = gatewayAnswers.shift();
    if (next !== undefined) throw next();
    return \`charged \${amountEur} EUR for \${rentalId}\`;
  },
};
// hide-end

const receipt = await policy.run({ times: 3, delayMs: 1 }, () => gateway.charge('r-1042', 12));
out('receipt', receipt);`,
      },
      {
        id: 'resilience-own-area-reconnect',
        title: 'The waits of a reconnect loop',
        intro:
          'The waits brokers and queues use between reconnects, with a fixed random of 0.5 so the spread is zero.',
        kind: 'run',
        logs: false,
        code: `import { retryTool } from '@leyyo/util-retry';

const reconnect = { times: 0, delayMs: 1000, maxDelayMs: 30_000, jitter: 0.2 } as const;

const waits = [1, 2, 3, 4, 5, 6, 7].map((attempt) => retryTool.delayOf(reconnect, attempt, () => 0.5));
out('waits', waits);`,
      },
    ],
    nest: 'Each library ships its own retry (the driver’s options, axios-retry, a loop in the code), so their delays, jitter and stop conditions differ.',
  },
  {
    id: 'testing',
    level: 'guru',
    label: 'Retries and circuits in tests',
    summary:
      "A test makes the waits known or zero: `delayMs: 0` (it stays 0 at any try: `times: 4` runs five tries without a wait), `jitter: 'none'`, or a fixed `random` in the run options; `retryTool.delayOf(options, n, random)` checks a wait without waiting it, and fake timers (`vi.useFakeTimers()`) move a real wait on. Circuits live by name for the whole process, so a test that opens one forgets them all afterwards with `circuits.$testReset()`; a circuit of the same name is then a new one, made again with the options of its next first use.",
    examples: [
      {
        id: 'resilience-testing',
        title: 'A fresh circuit for the next test',
        intro:
          'One test leaves the stock circuit open; after the reset the next test gets a closed one.',
        kind: 'run',
        logs: false,
        code: `import { ServiceUnavailableError } from '@leyyo/core';
import { circuits } from '@leyyo/util-circuit';

const options = { windowSize: 1, minimumCalls: 1 };

const stock = circuits.of('velo.stock.StockService', options);
await stock.run(async () => { throw new ServiceUnavailableError('stock is down'); }).catch(() => undefined);
out('state', stock.state);

circuits.$testReset();

const nextTest = circuits.of('velo.stock.StockService', options);
out('state 2', nextTest.state);`,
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
