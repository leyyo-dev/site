/**
 * The resilience page (`/resilience/`): trying a work again (`@leyyo/util-retry`: `retryTool`,
 * `@Retryable`) and circuit breakers (`@leyyo/util-circuit`: `circuits`, `@CircuitBreaker`,
 * `CircuitOpenError`), how they combine with the time limit of a call, and which errors each of
 * them counts. The examples run as they are shown, one process each (`npm run examples:generate
 * resilience`, `isolate`); their outputs go into `resilience.generated.json`. The page draws them
 * `natural` (`src/components/natural.ts`): each `out('label', expr);` is shown as
 * `console.log(expr);`. Each example starts from a moment of a Velo developer told in its intro
 * and shows the code where it lives in the app, with its file name. The services they call are
 * stand-ins, hidden (`// hide`); the tries show in the log lines, the misuse errors and the edge
 * cases are told in the summaries. Never a measured time.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const RESILIENCE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'retry',
    level: 'build',
    principles: ['retry-backoff'],
    label: 'Trying a work again',
    summary:
      "`retryTool.run(work, options)` runs `work(attempt)` (1 for the first try) and runs it again while it fails with an error `isRetryable` accepts, at most `times` more times; then the last error is thrown as it is, never wrapped. `times: 0` runs the work once. Without `isRetryable` every error is tried again, so an area always says which errors may pass (a 503, a lost connection) and which never will (a 400, a mistake in the code): a request the server refused is refused again, and trying it only makes the rider wait longer. Between the tries it waits `delayMs` (100 ms by default), doubled after every failed try up to `maxDelayMs` (30 000 ms), spread at random (`jitter`, `'full'` by default). Why spread: when a service restarts, every caller fails at the same moment, and with the same doubled waits they would all come back at the same moment too and knock it over again; a random share of the wait sends them back one by one. `onRetry` hears every failed try that is tried again, with the try, the error and the wait, before the wait starts. Why one retry for the whole platform: HTTP calls, broker publishes, queue jobs and SQL connections all retry, and written four times they doubled delays differently, forgot jitter or ignored the server’s `Retry-After`; each area now keeps only what is its own (see an area’s retry, below). What to retry is also a question of the call: a retry sends the request again, so only a call that does no harm when it arrives twice is tried again. The HTTP clients of `@leyyo/http` retry `GET`, `HEAD`, `PUT`, `DELETE` and `OPTIONS` by default; a retry asked for a `POST` or `PATCH` is the developer error `leyyo.http.client.unsafe-retry` (`leyyo.http.remote.unsafe-retry` for `@Retry`) unless `methods` names it, which is for a service that makes it safe with an idempotency key, since a charge sent twice is a rider charged twice.",
    examples: [
      {
        id: 'resilience-retry',
        title:
          'Showing a price while pricing restarts, and not asking twice about a bike that does not exist',
        intro:
          "Every deploy of the pricing service gave riders a few seconds of “price unavailable” in the app. A pod restarts in moments, so the rentals service now asks again, twice at most. A bike id pasted wrong is a 400, though, and asking again would only make the rider wait for the same answer. The pricing client is a stand-in that answers 503 twice, then the price; `jitter: 'none'` keeps the waits as computed, 5 ms then 10 ms.",
        kind: 'run',
        code: `// src/rentals/price-lookup.ts
import { BadRequestError, logger, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

// hide-start
let restarting = 2;
const pricingApi = {
  async hourlyPrice(bikeId: string) {
    if (bikeId === 'b-99') throw new BadRequestError(\`unknown bike \${bikeId}\`);
    if (restarting-- > 0) throw new ServiceUnavailableError('pricing is restarting');
    return { bikeId, perHourEur: 4 };
  },
};
// hide-end
const log = logger.named('velo.rentals.PriceLookup');

function hourlyPrice(bikeId: string) {
  return retryTool.run(() => pricingApi.hourlyPrice(bikeId), {
    times: 3,
    delayMs: 5,
    jitter: 'none',
    // a restart passes; a wrong bike id never will
    isRetryable: (e) => e instanceof ServiceUnavailableError,
    onRetry: ({ attempt, delayMs }) => log.warn('pricing retried', { attempt, delayMs }),
  });
}

const price = await hourlyPrice('b-17');
out('price', price);

try {
  await hourlyPrice('b-99');
} catch (e) {
  // thrown at the first try, as it is: no 'pricing retried' line
  out('error', (e as Error).message);
}`,
      },
    ],
    nest: 'The official `@nestjs/resilience` (1.0): `@Retry`, `@Timeout`, `@CircuitBreaker`, `@Bulkhead` and `@Fallback` on routes, resolvers and message handlers, and policy objects inside a service; before it, rxjs `retry` in an interceptor, or p-retry or axios-retry around each call.',
  },
  {
    id: 'retryable',
    level: 'build',
    principles: ['retry-backoff'],
    label: '@Retryable on a service method',
    summary:
      '`@Retryable(options)` tries an async method of a class again with the options of `retryTool.run`, on `defineMethodInterceptor` of `@leyyo/core`, so it works on a service of `@Injectable` and on any other class, on an instance method: on a static method it fails as the class is defined (`leyyo.core.method-interceptor.static`) instead of never trying again. `retryOn` lists the error classes worth another try (a subclass counts too) and `isRetryable` decides beside it; both must say yes, and without them every error is tried again except a `DeveloperError`, which is never tried again: a mistake in the code fails at once, since it would fail the same way every time. Every failed try that is tried again is a `warn` line of the class’s logger (`tried again`, with the method, the try, the wait and the error’s name). When the tries run out (three 503s with `times: 2`), the last error is thrown as it is. Wrong options fail when the class is defined; a method that returns no promise fails at its first call.',
    examples: [
      {
        id: 'resilience-retryable',
        title: 'Holding a bike while the stock service restarts, but not one someone else holds',
        intro:
          'The reservation service talks to stock in one method, and wrapping every call site in a retry loop had already gone wrong once. The decorator says it on the method: a 503 is tried again, a 409 (the bike is already held by another rider) is the answer and goes straight back. The stock client is a stand-in; the `warn` line is the decorator’s.',
        kind: 'run',
        code: `// src/rentals/reservation.service.ts
import { ConflictError, ServiceUnavailableError } from '@leyyo/core';
import { Retryable } from '@leyyo/util-retry';

// hide-start
const stockAnswers: Error[] = [new ServiceUnavailableError('stock is restarting')];
const stockApi = {
  async hold(bikeId: string): Promise<void> {
    if (bikeId === 'b-18') throw new ConflictError(\`\${bikeId} is already reserved\`);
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
out('answer', answer);

try {
  await reservations.reserve('b-18');
} catch (e) {
  out('error', (e as Error).message);
}`,
      },
    ],
    nest: 'The decorators of `@nestjs/resilience` go on routes, resolvers and message handlers; a service method takes one of its policy objects, called in the method, where leyyo puts the decorator on the method itself.',
  },
  {
    id: 'circuit',
    level: 'build',
    principles: ['circuit-breaker', 'fail-fast'],
    label: 'A circuit that opens',
    summary:
      'A circuit stops calling a service that keeps failing. Without one, every rental waits for the pricing service’s timeout while it is down; with one, callers fail at once and can fall back. `circuits.of(name, options).run(work)` runs the work while the circuit is `closed` and counts how it ended; when the share of failures among the last `windowSize` calls (20) reaches `failureRate` (0.5), once at least `minimumCalls` (10) were counted, the circuit opens, and for `openMs` (30 000 ms) every call fails at once with `CircuitOpenError`, without running the work. `CircuitOpenError` is a `ServiceUnavailableError` (503, so a caller that only knows 503s handles it too) with the circuit’s `name` and `retryAfterMs`, the time left until a trial call may go through. `@CircuitBreaker(options)` guards an async method the same way, with a circuit named `Class.method` (or `name`). The counting follows the count-based window of Resilience4j. One circuit per called service, named after it: the circuit says whether that service is down, so every caller of it in the process shares the one circuit. That is why `@RemoteService` of `@leyyo/util-remote` names the circuit after the FQN of the service, and the HTTP clients of one `name` share theirs: whichever client calls stock, it is the same circuit.',
    examples: [
      {
        id: 'resilience-circuit',
        title: 'The list price, while pricing is down',
        intro:
          'Pricing went down for ten minutes on a Saturday, and every rental hung for its timeout before failing. Product decided riders should see the list price instead. After four failed lookups the circuit opens (the `warn` line), and the next rider gets the list price at once; the pricing service is not called. The pricing client is a stand-in that always answers 503.',
        kind: 'run',
        code: `// src/rentals/price-lookup.ts
import { ServiceUnavailableError } from '@leyyo/core';
import { CircuitOpenError, circuits } from '@leyyo/util-circuit';

// hide-start
const pricingApi = {
  async hourlyPrice(bikeId: string): Promise<number> {
    throw new ServiceUnavailableError(\`no price for \${bikeId}: pricing is down\`);
  },
};
// hide-end
const LIST_PRICE_EUR = 5;
// one circuit for the pricing service, shared by every lookup in this process
const pricing = circuits.of('velo.pricing.PricingService', { windowSize: 4, minimumCalls: 4, openMs: 60_000 });

async function hourlyPrice(bikeId: string): Promise<number> {
  try {
    return await pricing.run(() => pricingApi.hourlyPrice(bikeId));
  } catch (e) {
    if (e instanceof CircuitOpenError) return LIST_PRICE_EUR; // don't wait on a service that is down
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
    nest: '`@CircuitBreaker` of the official `@nestjs/resilience` (1.0); before it, opossum or cockatiel, wired by hand around each client.',
  },
  {
    id: 'delays',
    level: 'scale',
    principles: ['retry-backoff'],
    label: 'Delays, backoff and jitter',
    summary:
      "The wait after try `n` failed is `delay = min(delayMs × 2^(n−1), maxDelayMs)`, without the doubling when `isBackoff` is `false` (then every wait is `delayMs`), then spread by `jitter` with `r = random()` from 0 to 1: `'full'` (the default) waits `round(r × delay)`, anywhere from 0 to `delay`, the \"Full Jitter\" of the AWS Architecture Blog, which spreads callers that failed together best and finishes the work in the fewest calls; `'none'` waits `delay` exactly; a share `p` from 0 to 1 waits `round(delay × (1 + p × (2r − 1)))`, `delay` ± `p` × `delay`, as the gRPC connection backoff does with 0.2, so the wait may pass `maxDelayMs` by that share. `retryTool.delayOf(options, n, random?)` computes it; `random` of the run options (`Math.random` by default) is the source, so a test gives a fixed one. The defaults are `retryTool.defaultDelayMs` (100) and `retryTool.defaultMaxDelayMs` (30 000). `delayMs: 0` stays 0 at any try, and every wait is capped at 2 147 483 647 ms, the longest Node.js timer (a longer one fires after 1 ms). `times`, `delayMs` and `maxDelayMs` must be whole numbers of 0 or more and `jitter` one of the three forms; anything else (`times: 1.5`, `maxDelayMs: -1`, `jitter: 2`) is the `DeveloperError` `leyyo.util.retry.invalid-options` with the `option` that is wrong, before the first try; `retryTool.check(options)` runs the same check on its own.",
    examples: [
      {
        id: 'resilience-delays',
        title: 'Choosing the waits of the stock client',
        intro:
          "Before settling on the options of the stock client, the team looked at what six tries would wait: doubled from 200 ms and capped at 5 s, then the same spread. `random` is fixed here, as in a test: `'full'` with 0.5 waits half of each delay, `0.2` with 0.9 waits 16 % more, past the cap at the last try.",
        kind: 'run',
        logs: false,
        code: `// scratch/retry-waits.ts
import { retryTool } from '@leyyo/util-retry';

const stock = { times: 6, delayMs: 200, maxDelayMs: 5_000 };
const attempts = [1, 2, 3, 4, 5, 6];

const exact = attempts.map((attempt) => retryTool.delayOf({ ...stock, jitter: 'none' }, attempt));
out('exact', exact);

const full = attempts.map((attempt) => retryTool.delayOf({ ...stock, jitter: 'full' }, attempt, () => 0.5));
out('full', full);

const grpcLike = attempts.map((attempt) => retryTool.delayOf({ ...stock, jitter: 0.2 }, attempt, () => 0.9));
out('grpcLike', grpcLike);`,
      },
    ],
    nest: 'Whatever the retry library of each call does; axios-retry and rxjs `retry` take a delay function written by hand.',
  },
  {
    id: 'server-wait',
    level: 'scale',
    label: 'A wait the server asks for',
    summary:
      '`waitOf(e)` gives the wait the server asked for with an error, in milliseconds, usually from a `Retry-After` read with `retryTool.afterOf(value)`: seconds (`120` is 120 000, a fraction such as `1.5` is 1 500) or an HTTP date (0 when it has passed); `undefined` for nothing or something unreadable (a negative number such as `-1`, a text such as `soon`, numbers that are no date). That wait replaces the computed delay as it is, never jittered: the server knows when it is ready better than a formula. One longer than `maxDelayMs` ends the tries at once and the error is thrown, so a caller never sleeps for minutes because a server said so; a value that is no number of 0 or more is ignored and the options’ delay applies. `retryTool.wait(ms, signal?)` is the wait itself: a promise that resolves after `ms`, or earlier when the signal aborts, without an error.',
    examples: [
      {
        id: 'resilience-server-wait',
        title: 'A partner that says when to come back',
        intro:
          'Velo books bikes of a partner company in another city, and the partner’s API answers 503 with a `Retry-After` when it is busy. The first time it asks for 3 ms, which the client waits as it is; the second time it asks for a minute, which is longer than the rider will wait, so the booking fails at once instead. The partner client is a stand-in; its error keeps the header in its params.',
        kind: 'run',
        code: `// src/partners/partner-booking.ts
import { type BaseError, logger, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

class PartnerBusyError extends ServiceUnavailableError {}

// hide-start
let isBusy = true;
const partnerApi = {
  async book(bikeId: string): Promise<string> {
    if (bikeId === 'b-31') throw new PartnerBusyError(\`the partner is busy, \${bikeId} not booked\`, { retryAfter: '60' });
    if (!isBusy) return \`booked \${bikeId}\`;
    isBusy = false;
    throw new PartnerBusyError('the partner is busy', { retryAfter: '0.003' });
  },
};
// hide-end
const log = logger.named('velo.partners.PartnerBooking');

function book(bikeId: string): Promise<string> {
  return retryTool.run(() => partnerApi.book(bikeId), {
    times: 2,
    maxDelayMs: 5_000, // longer than this, and the rider is better off with another bike
    waitOf: (e) => retryTool.afterOf((e as BaseError).params['retryAfter'] as string | undefined),
    onRetry: ({ attempt, delayMs }) => log.warn('partner retried', { attempt, delayMs }),
  });
}

const booking = await book('b-17');
out('booking', booking);

try {
  await book('b-31');
} catch (e) {
  out('error', (e as Error).message);
}`,
      },
    ],
    nest: 'Read by hand: axios-retry honours `Retry-After` only for some answers, rxjs `retry` not at all.',
  },
  {
    id: 'abort',
    level: 'scale',
    principles: ['timeouts'],
    label: 'Ending the tries with a signal',
    summary:
      '`signal` ends the tries: an abort during a wait ends the wait at once, and `run` throws `aborted(lastError)` (the last error of the work when `aborted` is not given), so a shutdown or a caller that gave up never waits for the next try. A signal that aborted during a try ends the tries before `onRetry`, so no retry is reported that never happens. A signal already aborted before the first try throws its `reason` (an `AbortError` for `AbortSignal.abort()`) without running the work. The callbacks never replace the work’s error: an `isRetryable` that throws counts as `false` (the work’s error is thrown after its first try), a `waitOf` that throws as `undefined`, an `onRetry` that throws is skipped; each is a `warn` line of `leyyo.util.RetryTool` (`a retry callback failed`).',
    examples: [
      {
        id: 'resilience-abort',
        title: 'A rider who gave up waiting',
        intro:
          'The booking service was down, the next try was a minute away, and the rider had already closed the app. The request kept a worker busy for nothing. Now the request’s signal ends the wait: the rider cancels 10 ms into it, and the service answers with its own error, keeping the name of the last failure for the logs. The booking client is a stand-in that is down.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/booking.service.ts
import { BaseError, ServiceUnavailableError } from '@leyyo/core';
import { retryTool } from '@leyyo/util-retry';

class BookingCanceledError extends BaseError {}

// hide-start
const bookingApi = {
  async book(bikeId: string): Promise<string> {
    throw new ServiceUnavailableError(\`booking of \${bikeId} is down\`);
  },
};
// hide-end
const request = new AbortController(); // aborted when the rider closes the app
setTimeout(() => request.abort(), 10); // hide

try {
  await retryTool.run(() => bookingApi.book('b-17'), {
    times: 5,
    delayMs: 60_000,
    signal: request.signal,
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
    level: 'scale',
    principles: ['circuit-breaker'],
    label: 'Half-open, trial calls and what counts',
    summary:
      'A circuit is `closed`, `open` or `half-open` (the names of Resilience4j). After `openMs` an open circuit lets `halfOpenCalls` (3) trial calls through and fails any further call at once with `CircuitOpenError` (`retryAfterMs` 0); when the trials have ended, their share of failures opens it again (`failureRate` or more) or closes it with an empty window. Why trial calls: an open circuit sends nothing, so it cannot see the service come back; a service that has just come back gets a few calls, not all the waiting load at once, and one that is still down costs only those few calls before the circuit opens again. `state` already answers `half-open` when the time is up, before the next call. Only the errors of `failOn` (all by default, subclasses too) for which `isFailure` says yes count as failures; any other error is passed on and not counted at all, and a trial call that ends with such an error gives its trial back. A 404 for a bike that does not exist says nothing about whether pricing is up; that is why the HTTP clients of `@leyyo/http` never count a 4xx. A circuit is made with the options of its first `circuits.of(name)`; later calls by the same name return the same circuit and their options are ignored. Opening is a `warn` line of the logger `leyyo.util.Circuit` (`circuit opened`), closing an `info` line. The options are checked as the circuit is made (as the class is defined for `@CircuitBreaker`), as `circuits.check(options)` does: `failureRate` above 0 and at most 1, `windowSize`, `minimumCalls` and `halfOpenCalls` whole numbers of 1 or more with `minimumCalls` at most `windowSize`, `openMs` a whole number of 0 or more; else the `DeveloperError` `leyyo.util.circuit.invalid-options` names every option out of range (`options`: `failureRate` and `minimumCalls` for `failureRate: 2, windowSize: 5, minimumCalls: 6`).',
    examples: [
      {
        id: 'resilience-circuit-states',
        title: 'Pricing comes back, and the circuit notices',
        intro:
          'Once pricing is deployed again, nobody should have to restart the rentals service to use it. After `openMs` the circuit lets two trial lookups through; both pass and it closes on its own. `openMs` is 20 ms here so the example can wait it out; the pricing client is a stand-in that is down, then up again.',
        kind: 'run',
        code: `// src/rentals/price-lookup.ts
import { ServiceUnavailableError } from '@leyyo/core';
import { circuits } from '@leyyo/util-circuit';
import { retryTool } from '@leyyo/util-retry'; // hide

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

await retryTool.wait(30); // hide
// a moment later: time for a trial
out('state', pricing.state);

isDown = false; // hide
await pricing.run(() => pricingApi.hourlyPrice('b-13'));
await pricing.run(() => pricingApi.hourlyPrice('b-14'));
out('state', pricing.state);`,
      },
      {
        id: 'resilience-circuit-fail-on',
        title: 'Bad bike ids are no outage',
        intro:
          'An old app version sent ids of bikes long sold, pricing answered 404 for each, and the circuit opened on a service that was perfectly fine. Now only a 503 counts (`failOn`): the 404s go back to the caller and the circuit stays closed.',
        kind: 'run',
        logs: false,
        code: `// src/rentals/price-lookup.ts
import { NotFoundError, ServiceUnavailableError } from '@leyyo/core';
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
  failOn: [ServiceUnavailableError], // only "the service is down" opens it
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
    level: 'scale',
    principles: ['retry-backoff', 'circuit-breaker', 'timeouts'],
    label: 'Retries, circuits and time limits together',
    summary:
      'Interceptors of one method run in their written order, the first outermost, so `@Retryable` written above `@CircuitBreaker` sends every try through the circuit, as Resilience4j orders them: each try counts, and once the circuit opens the next try fails at once instead of reaching the service. Keep `CircuitOpenError` out of the tries (`isRetryable: (e) => !(e instanceof CircuitOpenError)`): it is a `ServiceUnavailableError`, so `retryOn: [ServiceUnavailableError]` alone would wait on an open circuit. The two packages have no time limit of their own: a time limit belongs to one try, in the transport that makes the call, and a try that ran out of time fails with the transport’s error, which the retry may try again and the circuit counts. `HttpClient` and `@Remote` of `@leyyo/http` work this way: `timeoutMs` limits every try (`HttpClientTimeoutError`), the retry tries again when the server could not be reached, did not answer in time or answered 502, 503 or 504, only for `GET`, `HEAD`, `PUT`, `DELETE` and `OPTIONS` unless `methods` says otherwise, and the circuit counts the same failures; a 4xx never counts and an open circuit is never tried again. `@RemoteService` of `@leyyo/util-remote` writes the time limit, the retry and the circuit of a called service once, for every client of it.',
    examples: [
      {
        id: 'resilience-together',
        title: 'A stock service that stays down',
        intro:
          'During a stock outage the reservation service kept retrying into a dead service, every rider waiting for three tries. With the retry written first, every try goes through the circuit: the first two fail and are tried again (the second opens the circuit), the third gets `CircuitOpenError`, which is not tried again. The next reservation fails at once, without a line. The stock client is a stand-in that is down.',
        kind: 'run',
        code: `// src/rentals/stock.service.ts
import { ServiceUnavailableError } from '@leyyo/core';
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
  // outermost first: the retry wraps the circuit, so every try is counted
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
    nest: '`@nestjs/resilience` fixes the order as leyyo does, the retry outside the breaker; stacked by hand from rxjs, a retry library and opossum, the order and which errors pass between them are written per client.',
  },
  {
    id: 'errors',
    level: 'scale',
    label: 'Which errors are retried and counted',
    summary:
      'Errors are told apart by their class, never by a code or a message, so “worth another try” is a list of classes a reviewer can read. `retryTool.run` tries every error again unless `isRetryable` says no; `@Retryable` takes the classes of `retryOn` (subclasses too) and `isRetryable`, and never a `DeveloperError`: a mistake in the code runs once. A circuit counts the classes of `failOn` and `isFailure`, every error by default. The table under this section lists what each area of the platform does. The mistakes of the code are `DeveloperError`s with a key: `leyyo.util.retry.invalid-options` and `leyyo.util.circuit.invalid-options` for options out of range (as the class is defined, for the decorators: `@Retryable({ times: -1 })`, `@CircuitBreaker({ openMs: 1.5 })`), `leyyo.util.retry.not-async` and `leyyo.util.circuit.not-async` at the first call of a decorated method that returns no promise: a wait between tries and the count of a circuit both need an async method.',
    examples: [
      {
        id: 'resilience-errors',
        title: 'A retry on a method that answers at once',
        intro:
          'Someone added `@Retryable` to every method of the fleet service “to be safe”, including one that returns a plain value from memory. There is nothing to wait between tries of a value, so its first call fails with a developer error, in the logs on the first request rather than hidden.',
        kind: 'run',
        logs: false,
        code: `// src/fleet/fleet.service.ts
import type { DeveloperError } from '@leyyo/core';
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
    level: 'extend',
    principles: ['retry-backoff', 'single-source'],
    label: 'An area’s retry on retryTool',
    summary:
      '`@leyyo/util-retry` is the one retry of the platform: an area keeps only what is its own (which errors are worth another try, where the server’s wait comes from, its own limits such as at most 10 tries, what a canceled wait throws) and runs its tries with `retryTool.run`. The HTTP clients of `@leyyo/http` do it this way, and SQL transactions run again after a `SqlDeadlockError` with it; the reconnect loops of brokers and queues take their waits from `retryTool.delayOf` (1 s doubled up to 30 s, ±20 %: with a `random` of 0.5, 1 000, 2 000, 4 000, 8 000, 16 000, then 30 000 ms) and wait with `retryTool.wait`. A library that adds a retry of its own writes a small policy object like the one below, checks its own limits (`times: 9` fails here with `velo.payment.invalid-retry`), then calls `retryTool.check` for the rest; a declined card (a 400) is thrown at its first try. A circuit of its own uses `circuits.of` with an `isFailure` that counts the same failures as its retry.',
    examples: [
      {
        id: 'resilience-own-area',
        title: 'The retry policy of the payment gateway client',
        intro:
          'The payment team wrapped the gateway client in a retry, and finance asked the obvious question: can a rider be charged twice? Only a timeout and a 503 of the gateway are tried again, and only because the gateway takes an idempotency key with each charge: without one, a charge that timed out may have gone through, and a second try charges again. The gateway’s `Retry-After` is kept with its error, at most 5 tries, and a canceled wait throws the client’s own error. The gateway is a stand-in: busy, then slow, then it charges.',
        kind: 'run',
        logs: false,
        code: `// src/payments/payment-retry.ts
import { BaseError, DeveloperError, GatewayTimeoutError, ServiceUnavailableError } from '@leyyo/core';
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
    return e instanceof GatewayTimeoutError || e instanceof ServiceUnavailableError; // never a declined card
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

// src/payments/payment.service.ts
const receipt = await policy.run({ times: 3, delayMs: 1 }, () => gateway.charge('r-1042', 12));
out('receipt', receipt);`,
      },
    ],
    nest: 'Each library ships its own retry (the driver’s options, axios-retry, a loop in the code), so their delays, jitter and stop conditions differ.',
  },
  {
    id: 'testing',
    level: 'extend',
    label: 'Retries and circuits in tests',
    summary:
      "A test makes the waits known or zero: `delayMs: 0` (it stays 0 at any try: `times: 4` runs five tries without a wait), `jitter: 'none'`, or a fixed `random` in the run options; `retryTool.delayOf(options, n, random)` checks a wait without waiting it, and fake timers (`vi.useFakeTimers()`) move a real wait on. Circuits live by name for the whole process (that is what lets every caller of a service share one), so a test that opens one forgets them all afterwards with `circuits.$testReset()`; a circuit of the same name is then a new one, made again with the options of its next first use. The `$test` prefix marks a method meant only for tests.",
    examples: [
      {
        id: 'resilience-testing',
        title: 'A fresh circuit for the next test',
        intro:
          'The stock tests passed one by one and failed together: the first test opened the stock circuit, and the second found it still open. Resetting the circuits between tests gives each one a closed circuit. This is the test setup, the one place on the page where test code belongs.',
        kind: 'run',
        logs: false,
        code: `// test/stock.service.test.ts
import { ServiceUnavailableError } from '@leyyo/core';
import { circuits } from '@leyyo/util-circuit';

const options = { windowSize: 1, minimumCalls: 1 };

// the first test leaves the stock circuit open
const stock = circuits.of('velo.stock.StockService', options);
await stock.run(async () => { throw new ServiceUnavailableError('stock is down'); }).catch(() => undefined);
out('state', stock.state);

circuits.$testReset(); // in afterEach

const nextTest = circuits.of('velo.stock.StockService', options);
out('state', nextTest.state);`,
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
      'not reached (`HttpClientNetworkError`), no answer in time (`HttpClientTimeoutError`), 502, 503, 504; never `CircuitOpenError`, a body that cannot be read or is too large, a refused token, a path or a header refused before it is sent (400), a 401 or 403 not passed on (`HttpClientUpstreamError`); only `GET`, `HEAD`, `PUT`, `DELETE`, `OPTIONS` unless `methods` names more; 1 to 10 times',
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
