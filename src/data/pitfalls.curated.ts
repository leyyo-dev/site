/**
 * The developer pitfalls page (`/pitfalls/`): the mistakes an application or a driver can make on
 * Leyyo that the framework does not stop by itself, from `docs/pitfalls.md` of leyyo/common-mono
 * (each one checked against the sources there). One section per mistake, with the wrong way and
 * the right way in one small example. Each example with `kind: 'run'` is run as it is shown by
 * `npm run examples:generate pitfalls` (`commands/examples.cjs`, a process per example); its
 * outputs go into `pitfalls.generated.json`. The examples of a driver's inside are quoted from the
 * drivers (`kind: 'code'`).
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const PITFALLS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'rollback',
    level: 'build',
    principles: ['fail-fast'],
    label: 'Cleanup on the rollback of a failed start',
    summary:
      'When a hook of a later stage throws, the start rolls back: what had started is closed again through its `@OnShutdown` hooks. `@OnDrain` hooks are skipped there, since draining means "let the work in hand end" and a service that never served has none. So a class whose `@OnServe` hook opens a listener, starts a timer or a worker and stops it only in `@OnDrain` leaves it running after a failed start: the process does not exit, or a consumer keeps taking messages in a pod that Kubernetes counts as failed.\n\n**The rule.** What a start hook takes, an `@OnShutdown` hook gives back, written so that a second call does nothing. `@OnDrain` is only for finishing work in flight on a normal stop.\n\n**A hook that waits.** A start hook that runs asynchronous work passes on the `signal` of its call (`hook(call)`): it is aborted when the hook passes its time limit, so the hook stops taking resources instead of running on behind a start that already failed.',
    examples: [
      {
        id: 'pitfalls-rollback',
        title: 'A returns worker that kept polling after the port was taken',
        intro:
          'A second copy of the service was started by mistake on one machine. Its port was taken, the start failed, and the process still did not exit: the returns worker had started its timer in `@OnServe` and cleared it only in `@OnDrain`. The first journal is that version; the second clears the timer in `@OnShutdown`.',
        kind: 'run',
        logs: false,
        code: `// src/returns/return.worker.ts
import { type BaseError, Container, Injectable, Lifecycle, OnDrain, OnServe, OnShutdown, Registry } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class DrainOnlyWorker { // the mistake
  private _timer?: ReturnType<typeof setInterval>;

  @OnServe()
  begin() {
    this._timer = setInterval(() => undefined, 1_000);
    journal.push('worker: polling');
  }

  @OnDrain()
  finish() {
    clearInterval(this._timer); // never reached when the start fails
    journal.push('worker: timer cleared');
  }
}

@Injectable()
class ReturnWorker { // the fix
  private _timer?: ReturnType<typeof setInterval>;

  @OnServe()
  begin() {
    this._timer = setInterval(() => undefined, 1_000);
    journal.push('worker: polling');
  }

  @OnDrain()
  finish() {
    journal.push('worker: the returns in hand ended'); // a normal stop only
  }

  @OnShutdown()
  end() {
    clearInterval(this._timer); // a second call clears nothing
    this._timer = undefined;
    journal.push('worker: timer cleared');
  }
}

// src/http/http-port.ts
@Injectable()
class HttpPort {
  @OnServe({ after: [DrainOnlyWorker, ReturnWorker] })
  listen() {
    throw new Error('listen EADDRINUSE: address already in use :::8080');
  }
}

// hide-start
const startOf = async (worker: typeof DrainOnlyWorker | typeof ReturnWorker): Promise<string> => {
  journal.length = 0;
  const container = new Container({ classes: [worker, HttpPort] });
  const lifecycle = new Lifecycle({ container, registry: new Registry() });
  try {
    await lifecycle.start();
    return 'started';
  } catch (e) {
    return (e as BaseError).name;
  } finally {
    clearInterval((container.get(worker) as unknown as { _timer?: ReturnType<typeof setInterval> })._timer); // so the example itself ends
  }
};
// hide-end
out('await startOf(DrainOnlyWorker)', await startOf(DrainOnlyWorker));
out('journal', [...journal]); // the timer still runs

out('await startOf(ReturnWorker)', await startOf(ReturnWorker));
out('journal', [...journal]);`,
      },
    ],
    nest: '`onModuleDestroy` and `onApplicationShutdown` run only once `app.close()` is called; a provider whose `onApplicationBootstrap` threw leaves what the earlier ones opened unless the caller of `NestFactory.create` closes the app itself.',
  },
  {
    id: 'activation',
    level: 'scale',
    label: 'Never await the activation inside a serve hook',
    summary:
      'A serve hook is called with the outcome of the start it is part of: `call.activationOutcome`, a promise of `true` once the application runs and `false` when the start failed. It settles only after every serve hook returned. A hook that awaits it waits for a start that waits for the hook: the hook runs into its time limit and fails the start with a `LifecycleTimeoutError`.\n\n**The rule.** Hand the promise on and return: `.then(...)` without `await`, or pass it to the driver (the pull drivers of the brokers put off their first receive on it, so no message is taken by a service whose start then fails). Where a question now and then is enough, `call.isStartupComplete()` answers whether the whole start succeeded. Ready and verify hooks get no outcome, only that question.',
    examples: [
      {
        id: 'pitfalls-activation',
        title: 'A station feed that waited for its own start',
        intro:
          'The station feed must not take a reading before the service runs, so its serve hook awaited the activation, and every pod failed its start after ten seconds (50 ms here). The second class hands the promise on and returns.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station-feed.ts
import { type BaseError, Container, Injectable, Lifecycle, OnServe, Registry, type HookCall } from '@leyyo/core';

const journal: string[] = [];

@Injectable()
class WaitingFeed { // the mistake
  @OnServe({ timeoutMs: 50 })
  async open(call: HookCall) {
    const isRunning = await call.activationOutcome; // settles only after this hook returned
    journal.push(isRunning ? 'feed: receiving' : 'feed: woke up in a service whose start failed');
  }
}

@Injectable()
class StationFeed { // the fix
  @OnServe()
  open(call: HookCall) {
    void call.activationOutcome?.then((isRunning) => {
      journal.push(isRunning ? 'feed: receiving' : 'feed: the start failed, nothing received');
    });
    journal.push(\`feed: opened, isStartupComplete() is \${String(call.isStartupComplete?.())}\`);
  }
}

// hide-start
const startOf = async (feed: typeof WaitingFeed | typeof StationFeed): Promise<string> => {
  journal.length = 0;
  const alive = setInterval(() => undefined, 1_000); // the timer of a hook does not keep a process alive
  const lifecycle = new Lifecycle({ container: new Container({ classes: [feed] }), registry: new Registry() });
  try {
    await lifecycle.start();
    await new Promise((resolve) => setTimeout(resolve, 5));
    return 'started';
  } catch (e) {
    return (e as BaseError).name;
  } finally {
    clearInterval(alive);
  }
};
// hide-end
out('await startOf(WaitingFeed)', await startOf(WaitingFeed));
out('journal', [...journal]);

out('await startOf(StationFeed)', await startOf(StationFeed));
out('journal', [...journal]);`,
      },
    ],
    nest: 'No such promise: a provider learns that the application listens from the code that called `app.listen()`, by an event or a flag of its own.',
  },
  {
    id: 'permission',
    level: 'build',
    principles: ['secure-by-default'],
    label: 'permissionCheck.has allows when no security provider is attached',
    summary:
      '`permissionCheck.has(action, resource?)` of `@leyyo/core` asks the security provider whether the caller may do something. With no provider attached there is nobody to ask, and the answer is the fallback, `true` by default: the core has no security of its own, and a service without the security package is not locked shut by it. The start says so once, with the warning `leyyo.core.security.none`, when the first handler that is not `@Public` is compiled. A service that reads that warning as noise serves every protected action to everybody.\n\n**The rule.** Attach the security provider at the start, and keep one test in which a caller without the permission is refused; a test that only proves the allowed path passes with and without a provider. Code that calls `permissionCheck.has()` itself and must refuse when nothing is configured passes `{ fallback: false }`.',
    examples: [
      {
        id: 'pitfalls-permission',
        title: 'Retiring a bike, asked before and after the security package is in',
        intro:
          'The fleet service asked `permissionCheck` before it retired a bike and passed its review. In the staging image the security package was not attached yet, and anyone could retire a bike. `permissionCheck.use` stands for the security provider, which here knows that the caller may only read.',
        kind: 'run',
        code: `// src/fleet/fleet.service.ts
import { permissionCheck } from '@leyyo/core';

// no security provider attached: nobody answers
out("permissionCheck.has('fleet.retire')", permissionCheck.has('fleet.retire'));
out("permissionCheck.has('fleet.retire', undefined, { fallback: false })", permissionCheck.has('fleet.retire', undefined, { fallback: false }));

permissionCheck.use((action) => action === 'fleet.read'); // hide
// the security provider attached: the caller has fleet.read only
out("permissionCheck.has('fleet.retire')", permissionCheck.has('fleet.retire'));
out("permissionCheck.has('fleet.read')", permissionCheck.has('fleet.read'));`,
      },
    ],
    nest: 'A route without a guard is open, and nothing warns: `@UseGuards` is opt-in per route or controller, or one `APP_GUARD` for the whole app.',
  },
  {
    id: 'flow-caller',
    level: 'scale',
    principles: ['least-privilege'],
    label: 'A resumed flow step has no caller',
    summary:
      'A flow run keeps the isolation of the call that started it (its tenant), and every later step runs in it, whoever wakes the run. It never keeps the caller: a run can wait for days, and a signed-in user kept that long would act with rights that were taken away meanwhile, or as somebody who left. So a step that runs after a wait (a timer, a signal from a webhook, a take-over after a pod died) runs as nobody. A connector that reads "the current user" there finds none, and one that asks `permissionCheck` gets the answer for nobody.\n\n**The rule.** A step that needs an actor gets the actor’s id as data: the flow’s input carries it, and the connector loads that user in the tenant the run kept and authorizes it again, right before the protected action. The id is a fact about who asked; the rights are read when they are used.',
    examples: [
      {
        id: 'pitfalls-flow-caller',
        title: 'A refund that waits for the bank, then runs as nobody',
        intro:
          'Mina of shop A asks for a refund; the flow waits for the bank’s answer, which comes in a job hours later. The refund step notes who it ran as. `tenantOf` and `userOf` stand for the context of a call; `staff` is the shop’s user list as it is when the step runs: Mina lost the refund right meanwhile.',
        kind: 'run',
        logs: false,
        code: `// src/flows/refund.ts
import { AsyncLocalStorage } from 'node:async_hooks';
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine, type FlowIsolation } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
// hide-start
const tenantOf = new AsyncLocalStorage<Readonly<Record<string, string>>>();
const userOf = new AsyncLocalStorage<string>();
const isolation: FlowIsolation = { capture: () => tenantOf.getStore(), runIn: (values, work) => tenantOf.run(values, work) };
const staff = new Map([['shop-a/mina', { canRefund: false }]]); // her right was taken away while the run waited
// hide-end
const seen: unknown[] = [];

flowConnectors.attach({
  fqn: SHOP.of('Refund'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  ports: [{ name: 'refused', kind: 'negative' }],
  execute: ({ input }) => {
    const tenant = tenantOf.getStore()?.['tenant'];
    const { requestedBy } = input as { requestedBy: string };
    // the actor, loaded in the tenant the run kept and authorized again
    const isAllowed = staff.get(\`\${String(tenant)}/\${requestedBy}\`)?.canRefund === true;
    seen.push({ tenant, caller: userOf.getStore() ?? 'nobody', requestedBy, isAllowed });
    return isAllowed ? {} : { port: 'refused' };
  },
});

const refund: BlueprintJson = {
  fqn: SHOP.of('RefundOrder'),
  version: 1,
  nodes: [
    { id: 'bank', connector: 'leyyo.flow.engine.Wait@1', inputs: { signal: 'bank-answered', key: '{{$input.orderId}}' } },
    { id: 'refund', connector: 'velo.shop.Refund@1', inputs: { requestedBy: '{{$input.requestedBy}}' } },
  ],
  edges: [{ id: 'e1', source: 'bank', sourcePort: 'default', target: 'refund' }],
};

flowEngine.use({ isolation });
// Mina's request, in her call
const run = await userOf.run('mina', () =>
  tenantOf.run({ tenant: 'shop-a' }, () => flowEngine.start(refund, { input: { orderId: 'o-7', requestedBy: 'mina' } })),
);
out('run.status', run.status);
out('run.isolation', run.isolation);
out("Object.keys(run).filter((k) => /caller|user|actor/.test(k))", Object.keys(run).filter((k) => /caller|user|actor/.test(k))); // the run keeps nobody

// hours later the bank answers, in a job: no caller at all
await flowEngine.signal('bank-answered', 'o-7');
out('seen', seen);`,
      },
    ],
    nest: 'A BullMQ job or a Temporal activity has no request either: what the job needs of the user is put into its data by hand, and nothing keeps the tenant for it.',
  },
  {
    id: 'di-tokens',
    level: 'build',
    label: 'A green manifest check does not prove every token',
    summary:
      'The build reads which classes a class takes: `leyyo extract` records the `inject()` calls made while a class is built, for classes with an FQN, and the checks on those records find a cycle or a class nobody provides before the application runs. The start then checks every `@Inject` accessor the created instances reach. Neither sees three things: a typed key (`token<T>()`), since its value is provided by `main.ts` at run time; an `inject()` call made later, in a method or an arrow; and a class without an FQN. A class no hook and no other class touches is not even built at the start: it is built by the handler that first asks for it, and a key it lacks fails there, on the first call in production.\n\n**The rule.** A green `leyyo extract` and a green start say that the recorded graph is whole, never that every key has a value. Exercise the path: one test that starts the application as `main.ts` does and calls the handler that uses the late dependency.',
    examples: [
      {
        id: 'pitfalls-di-tokens',
        title: 'An invoice client whose address nobody provided',
        intro:
          'The invoice client reads the accounting system’s address from a typed key. The new environment’s `main.ts` forgot the key. The build was green and the service started; the first rental that ended on Monday morning failed. `ends` stands for the handler of a rental’s end.',
        kind: 'run',
        logs: false,
        code: `// src/billing/invoice.client.ts
import { type BaseError, Container, defineNamespace, inject, Injectable, Lifecycle, OnBootstrap, Registry, token } from '@leyyo/core';

const FQN = defineNamespace('velo.billing');
const ACCOUNTING_URL = token<string>(FQN.of('AccountingUrl'));

@Injectable()
class InvoiceClient {
  private readonly _url = inject(ACCOUNTING_URL); // a key: no record of the build names it

  send(rentalId: string) {
    return \`POST \${this._url}/invoices for \${rentalId}\`;
  }
}

@Injectable()
class RentalStore {
  @OnBootstrap()
  open() {
    // connects to the database
  }
}

// src/main.ts: ACCOUNTING_URL is never provided
const container = new Container({ classes: [InvoiceClient, RentalStore] }); // hide
const lifecycle = new Lifecycle({ container, registry: new Registry() }); // hide
await lifecycle.start();
out('lifecycle.state', lifecycle.state);

const ends = (rentalId: string) => container.get(InvoiceClient).send(rentalId); // hide
try {
  ends('r-204'); // the first call that needs the client builds it
} catch (e) {
  out('(e as BaseError).name', (e as BaseError).name);
  out('(e as BaseError).message', (e as BaseError).message);
}
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'The other way round: every provider is resolved when the module graph is built, so a missing token stops the start; only `moduleRef.get` and `resolve` fail late.',
  },
  {
    id: 'driver-open',
    level: 'extend',
    principles: ['graceful-degradation'],
    label: 'A driver of its own bounds its open',
    summary:
      'A connection opens on its first use, and that open is shared: every call that needs the connection meanwhile waits for the same try. The core bounds the wait, never the work: after `CONNECTIONS_OPEN_TIMEOUT_MS`, or when the area stops at shutdown, the callers get the unavailable error and the `signal` handed to `open(signal)` is aborted. The socket is still the driver’s. A driver that ignores the signal leaves a connect attempt running behind a shutdown, and a client that finishes opening after its host stopped is a connection nobody will ever close.\n\n**The rule, in three parts.** Pass the signal to the client library where it takes one. Set a connect deadline of the driver’s own for a library that takes none. And give `closeLate` in the connection’s spec when a client that opens late cannot be reached by the host’s normal shutdown: the core calls it for an open that settled after its area stopped. The cache host and the Redis driver of leyyo/cache-mono do all three.',
    examples: [
      {
        id: 'pitfalls-driver-open',
        title: 'A GPS tracker gateway that answered after the pod was told to stop',
        intro:
          'The tracker gateway takes 200 ms to accept a connection here, and the pod is told to stop after 20. The first driver ignores the signal and leaves one socket open with no owner. The second ends the attempt on the signal; the third can not cancel its library’s connect, so it closes the late client in `closeLate`. `sockets` counts what is open on the gateway’s side.',
        kind: 'run',
        logs: false,
        code: `// a tracker gateway driver: src/tracker.host.ts
import { connections, ServiceUnavailableError } from '@leyyo/core';

// hide-start
const sockets = { open: 0 };
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** The client library: connects in 200 ms; with a signal it gives up when the signal is aborted. */
const connect = (signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      sockets.open++;
      resolve();
    }, 200);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(signal.reason as Error);
    }, { once: true });
  });
const unavailable = () => new ServiceUnavailableError('The tracker gateway can not be reached');
const stoppedWhileOpening = async (area: string, spec: { open: (signal?: AbortSignal) => Promise<void>; closeLate?: () => Promise<void> }) => {
  sockets.open = 0;
  const opening = connections.open({ area, name: 'main', unavailable, ...spec }).catch(() => undefined);
  await pause(20);
  connections.stop(area); // SIGTERM while the open still runs
  await opening;
  await pause(250);
  return sockets.open;
};
// hide-end
// the mistake: the signal is ignored, and nobody closes what opens late
out('sockets left open', await stoppedWhileOpening('tracker-a', { open: () => connect() }));

// the fix: the library takes the signal
out('sockets left open', await stoppedWhileOpening('tracker-b', { open: (signal) => connect(signal) }));

// a library whose connect can not be cancelled: the late client is closed by closeLate
out('sockets left open', await stoppedWhileOpening('tracker-c', {
  open: () => connect(),
  closeLate: async () => {
    sockets.open--; // client.close()
  },
}));`,
      },
    ],
    nest: 'A custom provider’s `useFactory` is awaited with no deadline: a connect that hangs holds `NestFactory.create`, and its cancellation is the factory’s own business.',
  },
  {
    id: 'driver-handles',
    level: 'extend',
    label: 'Keep every native subscription handle',
    summary:
      'A listener of a driver often becomes several subscriptions of its client library: one per channel, per pattern or per subject. Each call that subscribes gives a handle to stop it. A driver that keeps the handles only once all of them succeeded loses the first ones when a later one throws: the caller got an error and no listener to stop, yet two subjects still call the handler, and after a reconnect they are subscribed again.\n\n**The rule.** Keep each handle as it is made, and when a later subscription or the flush that tells the server fails, release every handle of that attempt before the error is thrown. A connected socket may also miss listeners while it reconnects, so "connected" is not "listening": Core NATS checks that its subscriptions were restored through the health probe of its adapter, and a driver with a `restore` in its connection spec is `DOWN` until everything waiting is mounted again.',
    examples: [
      {
        id: 'pitfalls-driver-handles',
        title: 'How the NATS pub/sub driver subscribes to several subjects',
        intro:
          'Quoted from the driver: the handles are pushed one by one, a failure partway unsubscribes those already made, and a flush that fails or is aborted takes the whole listener back.',
        kind: 'code',
        source: 'pubsub-mono workspaces/nats/src/nats.ts',
        code: `private _subscribe(connection: NatsConnection, options: WireListenOptions): NatsSubscription[] {
  const subscriptions: NatsSubscription[] = [];
  try {
    for (const subject of [...options.channels, ...options.patterns]) {
      subscriptions.push(connection.subscribe(subject, { callback: /* hands the message to options.onMessage */ }));
    }
  } catch (error) {
    // The caller has no stop handle if registration fails partway through.
    subscriptions.forEach((subscription) => {
      subscription.unsubscribe();
    });
    throw error;
  }
  return subscriptions;
}

protected async listen(options: WireListenOptions): Promise<WireListener> {
  const listening: Listening = { options, subscriptions: this._subscribe(connection, options) };
  this._listening.add(listening);
  try {
    await Promise.race([connection.flush(), cancelled.promise]); // the server knows them once flushed
  } catch (e) {
    // The caller gets no listener to stop: its subscriptions must not keep running the handler,
    // nor be subscribed again after a reconnect.
    this._listening.delete(listening);
    this._unsubscribe(listening);
    throw e;
  }
  return { stop: () => { /* the same two lines */ } };
}`,
        result:
          'A listen that fails leaves no subscription behind; one that succeeds answers the one handle that stops them all.',
      },
    ],
    nest: 'A custom transport strategy keeps its subscriptions itself; the framework has no shared suite that checks a failed listen.',
  },
  {
    id: 'driver-stop',
    level: 'extend',
    label: 'Bound unsubscribe and disconnect',
    summary:
      'A stop has a time limit: the host waits for an unsubscribe at most its stop time, then goes on to disconnect. So a disconnect can run while an unsubscribe of the same connection has not finished, and that unsubscribe can complete (or fail and be retried by the library) after the connection was closed. A driver that reacts to the late completion by "putting the subscription back in order" brings the delivery back to a host that is closed: a handler runs in a service that already said it stopped.\n\n**The rule.** Give both calls a deadline of the driver’s own, where the library takes one. Mark the listener stopped before the first await, and let every completion check that mark: a completion that comes after the close does nothing but release what it holds.',
    examples: [
      {
        id: 'pitfalls-driver-stop',
        title: 'A stop whose late completion can not bring the delivery back',
        intro:
          'The shape of a driver’s stop for the Acme server of a partner: the mark is set first, both calls are bounded, and the callback of a message asks the mark before it hands anything on.',
        kind: 'code',
        code: `// src/pubsub-acme.ts
protected async listen(client: AcmeClient, options: WireListenOptions): Promise<WireListener> {
  let isStopped = false;
  const subscription = await client.subscribe(options.channels, (message) => {
    if (isStopped) {
      return; // delivered behind a stop: dropped, never handed on
    }
    options.onMessage(message.channel, { value: message.text, headers: message.headers });
  });
  return {
    stop: async () => {
      isStopped = true; // before the first await
      await subscription.unsubscribe({ signal: AbortSignal.timeout(5_000) });
    },
  };
}

protected async shut(client: AcmeClient): Promise<void> {
  // may run while an unsubscribe is still on its way: close is bounded too, and final
  await client.close({ signal: AbortSignal.timeout(5_000) });
}`,
        result:
          'A late unsubscribe finds the mark set and the client closed; no message reaches the handler after the stop.',
      },
    ],
    nest: 'The `close()` of a custom transport strategy is awaited as it is; a hang there holds the shutdown.',
  },
  {
    id: 'serve-subscribe',
    level: 'scale',
    label: 'Decorated handlers subscribe at serve',
    summary:
      'The `@OnEvent` methods of a `@Listener`, the `@OnChannel` methods of a `@Subscriber` and the other decorated handlers start receiving in the serve stage, the last one of a start, after every check passed. Their dependencies are ready before it. Nothing in `@OnVerify` or earlier can wait for a decorated handler: it is not subscribed yet. So an at-most-once publish made in a verify hook (a "warm up" told to every pod, this pod included) comes before the pod’s own subscriber exists and is lost for it.\n\n**The rule.** Publish what the service’s own handlers must hear after the start, from a serve hook that hands the work to `call.activationOutcome`, or from the first call. A manual `connect()` or `subscribe()` is on the caller’s schedule instead: it delivers from the moment it succeeded, also before another serve hook fails, so its handler must be safe in a service whose start then rolls back.',
    examples: [
      {
        id: 'pitfalls-serve-subscribe',
        title: 'A warm-up message published one stage too early',
        intro:
          'Every pod tells the others, and itself, to load the station list. Published in a verify hook, the pod’s own subscriber never heard it; published once the service runs, it does. `loaded` is what the subscriber noted.',
        kind: 'run',
        logs: false,
        code: `// src/stations/station-warm-up.ts
import { Field, Injectable, Input, OnServe, OnVerify, Output, type HookCall } from '@leyyo/core';
import { OnChannel, PubsubHost, Subscriber, pubsubs } from '@leyyo/pubsub';
import { PubsubMemory } from '@leyyo/pubsub/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

class WarmUpDto {
  @Field('string')
  from!: string;
}

const loaded: string[] = [];

@Subscriber()
class StationSubscriber {
  @OnChannel('stations.warm-up')
  @Input(WarmUpDto)
  @Output('undefined')
  async warmUp(message: WarmUpDto): Promise<void> {
    loaded.push(\`stations loaded, asked \${message.from}\`);
  }
}

@Injectable()
class StationWarmUp {
  @OnVerify()
  async tooEarly() { // the mistake: the subscriber above subscribes at serve
    await pubsubs.get().publish('stations.warm-up', { data: { from: 'in verify' } });
  }

  @OnServe()
  announce(call: HookCall) { // the fix: once the service runs
    void call.activationOutcome?.then(async (isRunning) => {
      if (isRunning) await pubsubs.get().publish('stations.warm-up', { data: { from: 'once running' } });
    });
  }
}

// hide-start
const app = await testKit.app({
  classes: [PubsubHost, StationSubscriber, StationWarmUp],
  setup: () => { PubsubMemory.configure({}).attach(); },
});
await new Promise((resolve) => setTimeout(resolve, 10));
await pubsubs.get().drain();
// hide-end
out('loaded', loaded);
await app.stop(); // hide`,
      },
    ],
    nest: 'Microservice handlers are bound at `app.startAllMicroservices()` or `listen()`, after `onApplicationBootstrap`: a message emitted from a bootstrap hook to the app’s own handler is early in the same way.',
  },
  {
    id: 'start-gap',
    level: 'scale',
    principles: ['graceful-degradation'],
    label: 'The start is an at-most-once gap for pub/sub',
    summary:
      'A pub/sub subscriber may be registered with its server before the activation, so that it misses as little as possible. Until the start succeeded its callback takes the message and drops it: a handler must never run in a service that has not started, and pub/sub has nowhere to give a message back to. Such a message counts as `dropped` (`pubsub_messages_received_total`, `result="dropped"`), and a pushed delivery is answered as dropped. A broker does the other thing: its push route answers that the service is unavailable without acknowledging, so the platform sends the message again.\n\n**The rule.** What may be lost during a deploy goes over pub/sub: a cache clear, a "something changed" that a time to live or the next message makes right. What must be handled by a pod that was starting goes over a durable transport: a broker with a consumer group, whose offset or acknowledgement keeps the message until a running pod took it.',
    examples: [
      {
        id: 'pitfalls-start-gap',
        title: 'One event, two transports: what may be missed and what may not',
        intro:
          'A bike’s price changes. Every pod drops its cached copy (missing it costs at most the cache’s ten minutes), and billing must re-rate the open rentals (missing it costs money). The first goes over pub/sub, the second over a broker with a group.',
        kind: 'code',
        code: `// src/fleet/bike-cache.subscriber.ts: at most once, fine to miss while a pod starts
@Subscriber()
class BikeCacheSubscriber {
  @OnChannel('caches.entry-changed')
  @Input(EntryChangedDto)
  @Output('undefined')
  async changed(entry: EntryChangedDto): Promise<void> {
    localCache.delete(entry.key); // a missed one is made right by the time to live
  }
}

// src/billing/pricing.listener.ts: kept by the broker until a running pod handled it
@Listener({ purpose: 'pricing' }) // group: <service>.pricing
class PricingListener {
  @OnEvent('fleet.price-changed')
  @Input(PriceChangedDto)
  @Output('undefined')
  async changed(event: PriceChangedDto): Promise<void> {
    await this.rentals.reRate(event.bikeId, event.price);
  }
}`,
        result:
          'During a rolling deploy the cache clear is dropped by the pods still starting; the price change waits in the group and is handled once.',
      },
    ],
    nest: 'The same split by transport (Redis pub/sub against Kafka or RabbitMQ), with no count of what a starting app dropped.',
  },
  {
    id: 'consumer-check',
    level: 'scale',
    label: 'Check a consumer after the activation',
    summary:
      'A pull consumer begins to receive once the activation succeeded, so "the start passed" does not say "the consumer reads": the transport can fail in the moment it starts its receive loop (a group coordinator that moved, a subscription removed meanwhile). The drivers recover what they can: Kafka closes a consumer whose start failed with a retryable error and prepares a new one in the same group, so the committed offsets stay the point it resumes from; an error that is not retryable is logged and the consumer stays down.\n\n**The rule.** Read the state after the start, not the start. `brokers.get().consumers()` lists each consumer of the pod with its `status` (`running`, `starting`, `paused`, `down`) and its lag where the driver reads it; the health check `broker-<name>` of `BrokerHost` is `DOWN` while one is down or still waiting. An alert on that check, or on a lag that only grows, finds a consumer that never began; the log line of a failed start alone is easy to miss.',
    examples: [
      {
        id: 'pitfalls-consumer-check',
        title: 'The consumers of a pod, asked once it runs',
        intro:
          'After a deploy the invoices stopped and nothing was red: the pods were up, the consumer of one group was not. Now a readiness test asks the broker for its consumers after the start. The memory broker stands for Kafka.',
        kind: 'run',
        logs: false,
        code: `// src/billing/billing.listener.ts
import { Field, Input, Output } from '@leyyo/core';
import { BrokerHost, Listener, OnEvent, brokers } from '@leyyo/broker';
import { BrokerMemory } from '@leyyo/broker/testing'; // hide
import { testKit } from '@leyyo/test'; // hide

class RentalCreatedDto {
  @Field('string')
  bikeId!: string;
}

@Listener({ purpose: 'billing' })
class BillingListener {
  @OnEvent('rentals.rental-created')
  @Input(RentalCreatedDto)
  @Output('undefined')
  async created(): Promise<void> {
    // drafts the invoice
  }
}

const app = await testKit.app({ classes: [BrokerHost, BillingListener], setup: () => { BrokerMemory.configure({}).attach(); } }); // hide
// test/readiness.test.ts, after the start
const consumers = await brokers.get().consumers();
out('consumers.map((c) => ({ topics: c.topics, group: c.group, status: c.status }))', consumers.map((c) => ({ topics: c.topics, group: c.group, status: c.status })));
await app.stop(); // hide`,
      },
    ],
    nest: 'The Kafka transport logs a consumer crash; whether it restarts depends on `retry` options of kafkajs, and no health indicator lists consumers.',
  },
  {
    id: 'connector-timeout',
    level: 'scale',
    label: 'A flow connector may still run after its step timed out',
    summary:
      'A step has a time limit (`defaults.timeoutMs` of its connector). When it passes, the engine stops waiting and the step fails with `StepTimeoutError`; with a `retry` the connector is called again. The first call is not stopped by that: a connector gets no signal to abort on, and a remote API can accept a write in the very moment the wait ended. The retry then sends the write a second time. The run store’s revision check does not help here: it protects the run’s own record from two writers, never a remote system from two requests.\n\n**The rule.** Every try of a step gets the same `stepKey` (`ctx.stepKey`: the run, the node and its visit). Pass it to the remote side as its idempotency key where it has one, so a second request is answered with the first one’s result. And give the remote call a deadline of its own, shorter than the step’s, so the connector’s work ends before the engine gives up on it.',
    examples: [
      {
        id: 'pitfalls-connector-timeout',
        title: 'A card charged twice by a retry, then once',
        intro:
          'The payment provider answered in 60 ms on a bad afternoon, the step’s limit was 30, and each retry charged the card again while the run still failed. `provider` stands for the payment API: it charges after 60 ms, and with a key it answers a repeated request with the charge it already made.',
        kind: 'run',
        logs: false,
        code: `// src/flows/charge.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
// hide-start
const charges: string[] = [];
const byKey = new Map<string, Promise<string>>();
const provider = {
  charge: (amount: number, idempotencyKey?: string): Promise<string> => {
    const once = (): Promise<string> =>
      new Promise((resolve) => {
        setTimeout(() => {
          charges.push(\`\${String(amount)} EUR\`);
          resolve(\`ch_\${String(charges.length)}\`);
        }, 60);
      });
    if (idempotencyKey === undefined) return once();
    const known = byKey.get(idempotencyKey) ?? once();
    byKey.set(idempotencyKey, known);
    return known;
  },
};
// hide-end

flowConnectors.attach({ // the mistake: every try is a new charge
  fqn: SHOP.of('ChargeCard'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  defaults: { timeoutMs: 30, retry: { times: 2, delayMs: 50 } },
  execute: async ({ input }) => ({ output: { id: await provider.charge((input as { amount: number }).amount) } }),
});

flowConnectors.attach({ // the fix: the step's key travels with every try
  fqn: SHOP.of('ChargeCard'),
  version: 2,
  kind: 'action',
  sideEffects: true,
  defaults: { timeoutMs: 30, retry: { times: 2, delayMs: 50 } },
  execute: async ({ input, stepKey }) => ({ output: { id: await provider.charge((input as { amount: number }).amount, stepKey) } }),
});

// hide-start
const flowOf = (version: number): BlueprintJson => ({
  fqn: SHOP.of(\`Checkout\${String(version)}\`),
  version: 1,
  nodes: [{ id: 'charge', connector: \`velo.shop.ChargeCard@\${String(version)}\`, inputs: { amount: 42 } }],
  edges: [],
});
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// hide-end
const first = await flowEngine.start(flowOf(1));
await pause(200); // hide
out('first.status', first.status);
out('charges', [...charges]);

charges.length = 0; // hide
const second = await flowEngine.start(flowOf(2));
await pause(200); // hide
out('second.status', second.status);
out('charges', [...charges]);`,
      },
    ],
    nest: 'A BullMQ job that passed its lock is run again by another worker while the first still runs; the idempotency key is the job’s own to invent.',
  },
];
