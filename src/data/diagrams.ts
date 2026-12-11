/**
 * Flow diagrams of the guides (the user, 2026-11-26: "bazı yerlere akış diyagramı göstermeliyiz"),
 * drawn at build time as static SVG by `src/components/FlowDiagram.astro`: no client script, the
 * colours of the theme. A diagram belongs to a section of an example page (`page` is the page id
 * of `commands/examples.cjs`) and shows under its summary.
 *
 * A diagram is a sequence: the actors are columns, each step one row, top to bottom. A step from
 * an actor to itself is what that actor does. Every label is checked against the section's text
 * and the code it describes; a part that is planned, not built, is marked `planned` and drawn
 * dashed.
 *
 * Plain TypeScript, so the page reads it as it is.
 */

/** One actor of a diagram: a column. */
export interface DiagramActor {
  readonly id: string;
  readonly label: string;
}

/** One row: a call or a message from an actor to another, or a step of one actor. */
export interface DiagramStep {
  readonly from: string;
  readonly to: string;
  /** One or two lines, split at `\n`; kept short so it fits its row. */
  readonly label: string;
  /** An answer or a reply: drawn dashed, pointing back. */
  readonly isReply?: boolean;
  /** Not built yet: drawn dashed and marked. */
  readonly isPlanned?: boolean;
}

export interface Diagram {
  readonly page: string;
  readonly section: string;
  /** What the diagram shows, read by screen readers and shown as its caption. */
  readonly title: string;
  readonly actors: readonly DiagramActor[];
  readonly steps: readonly DiagramStep[];
}

export const DIAGRAMS: readonly Diagram[] = [
  {
    page: 'carry',
    section: 'out',
    title: 'One correlation id and the propagated fields, from the rider’s app to a listener',
    actors: [
      { id: 'app', label: 'Rider app' },
      { id: 'shop', label: 'Shop service' },
      { id: 'rentals', label: 'Rentals service' },
      { id: 'billing', label: 'Billing listener' },
    ],
    steps: [
      { from: 'app', to: 'shop', label: 'POST /rentals\nCorrelation-Id: c-7f3a91' },
      {
        from: 'shop',
        to: 'shop',
        label: 'the call’s context: the id,\nthe fields marked propagate',
      },
      {
        from: 'shop',
        to: 'rentals',
        label: 'HttpClient writes Correlation-Id\nand baggage: tenant=izmir',
      },
      {
        from: 'rentals',
        to: 'rentals',
        label: 'the same id; tenant from\nbaggage, as a suggestion',
      },
      {
        from: 'rentals',
        to: 'billing',
        label: 'the broker writes correlation-id\nand baggage on the message',
      },
      {
        from: 'billing',
        to: 'billing',
        label: 'logs carry c-7f3a91;\npersonal data never travels',
      },
    ],
  },
  {
    page: 'errors',
    section: 'services',
    title: 'An error thrown in one service is the same class in the service that called it',
    actors: [
      { id: 'shop', label: 'Shop service' },
      { id: 'rentals', label: 'Rentals service' },
    ],
    steps: [
      { from: 'shop', to: 'rentals', label: 'POST /rentals (bike b-17)' },
      { from: 'rentals', to: 'rentals', label: 'throw new BikeTakenError({ bikeId })' },
      {
        from: 'rentals',
        to: 'shop',
        label: '409 { name: velo.rentals.BikeTakenError,\nparams, services }',
        isReply: true,
      },
      { from: 'shop', to: 'shop', label: 'reviveError: a BikeTakenError again,\ninstanceof works' },
      {
        from: 'shop',
        to: 'shop',
        label: 'an unknown 4xx: the class of its status;\nan unknown 5xx stays hidden',
      },
    ],
  },
  {
    page: 'outbox',
    section: 'relay',
    title: 'The outbox: the record and its event in one transaction, sent after the write',
    actors: [
      { id: 'service', label: 'Rentals service' },
      { id: 'db', label: 'Database' },
      { id: 'relay', label: 'the relay of @leyyo/outbox (any pod)' },
      { id: 'broker', label: 'Broker' },
      { id: 'billing', label: 'Billing' },
    ],
    steps: [
      { from: 'service', to: 'db', label: 'one transaction: the rental\nand its outbox event' },
      { from: 'relay', to: 'db', label: 'read the oldest events,\nclaim each one' },
      { from: 'relay', to: 'broker', label: 'send; the key is the\nrecord’s URN' },
      { from: 'relay', to: 'db', label: 'delete the event once sent' },
      { from: 'broker', to: 'billing', label: 'deliver, at least once' },
      { from: 'billing', to: 'billing', label: 'take the same event\ntwice without harm' },
    ],
  },
  {
    page: 'lifecycle',
    section: 'shutdown',
    title: 'A pod stopped by Kubernetes, with @leyyo/app-infra',
    actors: [
      { id: 'k8s', label: 'Kubernetes' },
      { id: 'infra', label: 'InfraHost' },
      { id: 'lifecycle', label: 'Lifecycle hooks' },
    ],
    steps: [
      { from: 'k8s', to: 'infra', label: 'SIGTERM' },
      { from: 'infra', to: 'infra', label: 'the readiness probe fails at once' },
      {
        from: 'infra',
        to: 'infra',
        label: 'wait INFRA_DRAIN_DELAY_MS (5 s):\nno new calls are routed here',
      },
      { from: 'infra', to: 'lifecycle', label: 'stop' },
      {
        from: 'lifecycle',
        to: 'lifecycle',
        label: '@OnDrain: take no new work,\nlet the running work end',
      },
      {
        from: 'lifecycle',
        to: 'lifecycle',
        label: '@OnShutdown: close what is open,\nin reverse dependency order',
      },
      { from: 'lifecycle', to: 'infra', label: 'stopped', isReply: true },
      {
        from: 'infra',
        to: 'infra',
        label: 'exit 0; 1 when a hook failed or the\nstop passed INFRA_FORCE_EXIT_AFTER_MS',
      },
    ],
  },
  {
    page: 'refs',
    section: 'lookup',
    title:
      'Lookups filled at the read: one read per target entity, whatever the length of the list',
    actors: [
      { id: 'app', label: 'Shop page' },
      { id: 'service', label: 'Catalog service' },
      { id: 'db', label: 'Database' },
    ],
    steps: [
      { from: 'app', to: 'service', label: 'GET /bikes' },
      {
        from: 'service',
        to: 'db',
        label: 'read the bikes: each stores\nits brand as a ref (the id)',
      },
      { from: 'service', to: 'db', label: 'one read of the brands\nof all the bikes' },
      {
        from: 'service',
        to: 'service',
        label: 'fill each ref with its lookup:\n{ id, name } in the caller’s language',
      },
      { from: 'service', to: 'app', label: 'bikes with brand { id, name }', isReply: true },
      {
        from: 'app',
        to: 'app',
        label: 'a renamed brand shows its new name\nat once; nothing was rewritten',
      },
    ],
  },
  {
    page: 'cache',
    section: 'aside',
    title: 'Cache-aside with negative caching: a missing id never reaches the database twice',
    actors: [
      { id: 'service', label: 'Service' },
      { id: 'aside', label: 'CacheAside' },
      { id: 'cache', label: 'Cache (Redis)' },
      { id: 'db', label: 'Database' },
    ],
    steps: [
      { from: 'service', to: 'aside', label: 'get(id)' },
      { from: 'aside', to: 'cache', label: 'read the key' },
      {
        from: 'aside',
        to: 'aside',
        label: 'a value: answer it; "not found":\nanswer undefined, no database',
      },
      { from: 'aside', to: 'db', label: 'a miss: the loader reads it' },
      { from: 'aside', to: 'cache', label: 'keep the value 10 min,\nor "not found" 5 min' },
      { from: 'service', to: 'db', label: 'a write: update, insert, delete' },
      {
        from: 'service',
        to: 'aside',
        label: 'forget(id): the value and its\n"not found" share one key',
      },
    ],
  },
  {
    page: 'delayed-jobs',
    section: 'running',
    title: 'A delayed job claimed by one pod, and what a change while it runs gets',
    actors: [
      { id: 'a', label: 'Pod A' },
      { id: 'b', label: 'Pod B' },
      { id: 'store', label: 'Job store' },
      { id: 'app', label: 'Other code' },
    ],
    steps: [
      { from: 'a', to: 'store', label: 'claim the due job' },
      { from: 'b', to: 'store', label: 'claim the same job: already\nclaimed, Pod B skips it' },
      { from: 'a', to: 'a', label: 'run what the claim read' },
      { from: 'app', to: 'store', label: 'cancel(job)' },
      { from: 'store', to: 'app', label: 'running: a cancel never stops a run', isReply: true },
      { from: 'a', to: 'store', label: 'the run ends: done, or a later try' },
    ],
  },
  {
    page: 'webhooks',
    section: 'sender',
    title: 'One delivery: claimed by one pod, signed, sent, and tried again on a schedule',
    actors: [
      { id: 'sender', label: 'Sender (any pod)' },
      { id: 'store', label: 'Webhook store' },
      { id: 'partner', label: 'Partner endpoint' },
    ],
    steps: [
      { from: 'sender', to: 'store', label: 'read due deliveries,\nclaim them for 60 s' },
      {
        from: 'sender',
        to: 'partner',
        label: 'POST, signed: webhook-id,\nwebhook-timestamp, webhook-signature',
      },
      { from: 'partner', to: 'sender', label: '2xx', isReply: true },
      { from: 'sender', to: 'store', label: 'succeeded' },
      {
        from: 'sender',
        to: 'sender',
        label: 'no 2xx or no answer: failed; next try\n5 s, 5 min, 30 min, … (8 tries, a day)',
      },
      {
        from: 'sender',
        to: 'store',
        label: 'after the last try: dead,\nsent again only by a replay',
      },
    ],
  },
  {
    page: 'asl',
    section: 'fields',
    title: 'The call context: started by the transport, read anywhere in the call',
    actors: [
      { id: 'transport', label: 'Transport (HTTP, event, …)' },
      { id: 'ctx', label: 'Call context' },
      { id: 'handler', label: 'Handler' },
      { id: 'deep', label: 'Code it calls' },
    ],
    steps: [
      { from: 'transport', to: 'ctx', label: 'start a context for this call' },
      {
        from: 'transport',
        to: 'ctx',
        label: 'set fields from the request:\n"5" cast to 5 by its type',
      },
      { from: 'transport', to: 'handler', label: 'run the handler in it' },
      { from: 'handler', to: 'ctx', label: 'read the tenant, the language' },
      { from: 'deep', to: 'ctx', label: 'the same values, nothing passed\ndown as a parameter' },
      {
        from: 'ctx',
        to: 'ctx',
        label: 'the call ends, its context with it;\noutside a call every field is undefined',
      },
    ],
  },
  {
    page: 'texts',
    section: 'layers',
    title: 'A text read in layers: the later layer wins',
    actors: [
      { id: 'code', label: 'Code' },
      { id: 'texts', label: 'texts' },
      { id: 'pkg', label: 'Package files' },
      { id: 'app', label: 'App assets/i18n' },
      { id: 'server', label: 'Text server' },
    ],
    steps: [
      { from: 'texts', to: 'pkg', label: 'the packages’ texts,\nin the order they registered' },
      { from: 'texts', to: 'app', label: 'the application’s own words\nover them' },
      { from: 'texts', to: 'server', label: 'useRemote: the translators’\ntexts over both' },
      { from: 'texts', to: 'texts', label: 'ota.apply: a change while running,\nthe top layer' },
      { from: 'code', to: 'texts', label: 'a text by FQN, in the\ncaller’s language' },
      {
        from: 'texts',
        to: 'code',
        label: 'the text of the last layer\nthat has it',
        isReply: true,
      },
    ],
  },
  {
    page: 'errors',
    section: 'watching',
    title: 'An error watch: turned on by name from the central application, heard on every pod',
    actors: [
      { id: 'central', label: 'Central application' },
      { id: 'hub', label: 'Hub transport' },
      { id: 'pod', label: 'Every pod' },
    ],
    steps: [
      { from: 'central', to: 'hub', label: 'errors.watch-changed:\nvelo.rentals.BikeTakenError' },
      { from: 'hub', to: 'pod', label: 'the watch, to every pod' },
      {
        from: 'pod',
        to: 'pod',
        label: 'new BikeTakenError(...): heard in its\nconstructor, also when caught',
      },
      { from: 'pod', to: 'hub', label: 'errors.raised: service, pod,\ncorrelation id, time' },
      { from: 'hub', to: 'central', label: 'several of one kind folded\ninto one, with a count' },
    ],
  },
  {
    page: 'hub',
    section: 'change',
    title: 'Log levels changed while running, on every pod, without a restart',
    actors: [
      { id: 'central', label: 'Central application' },
      { id: 'hub', label: 'Hub transport' },
      { id: 'pod', label: 'Every pod' },
      { id: 'late', label: 'A pod started later' },
    ],
    steps: [
      {
        from: 'central',
        to: 'hub',
        label: 'logger.levels-changed:\nthe levels and a reason, signed',
      },
      { from: 'hub', to: 'pod', label: 'broadcast to every pod' },
      {
        from: 'pod',
        to: 'pod',
        label: 'audit line at warn, then the\nnew levels apply, no restart',
      },
      { from: 'late', to: 'central', label: 'on start: the current levels?' },
      { from: 'central', to: 'late', label: 'the levels set before it', isReply: true },
    ],
  },
  {
    page: 'remote',
    section: 'bulk',
    title: 'One bulk request: each entry runs through the routes as a request of its own',
    actors: [
      { id: 'app', label: 'Front end' },
      { id: 'bulk', label: 'BulkController' },
      { id: 'routes', label: 'The routes' },
    ],
    steps: [
      { from: 'app', to: 'bulk', label: 'POST /bulk: entries by key\n(method, path, query, body)' },
      {
        from: 'bulk',
        to: 'routes',
        label: 'each entry, at most 10 at a time:\nits checks, policies and errors',
      },
      { from: 'routes', to: 'bulk', label: 'an answer per entry', isReply: true },
      { from: 'bulk', to: 'app', label: '200, the results by the same keys', isReply: true },
    ],
  },
  {
    page: 'entity',
    section: 'isolation',
    title: 'A tenant’s record: the isolation from the call into every query, event and listener',
    actors: [
      { id: 'call', label: 'Call (tenant izmir)' },
      { id: 'repo', label: 'Repository' },
      { id: 'db', label: 'Store' },
      { id: 'listener', label: 'Event listener' },
    ],
    steps: [
      { from: 'call', to: 'repo', label: 'insert(rental): no tenant\nparameter anywhere' },
      {
        from: 'repo',
        to: 'repo',
        label: 'the tenant from the call’s context;\nmissing: IsolationMissingError',
      },
      {
        from: 'repo',
        to: 'db',
        label: 'the record and its outbox event,\nboth keyed by tenant izmir',
      },
      { from: 'db', to: 'listener', label: 'the event, with its isolation' },
      {
        from: 'listener',
        to: 'listener',
        label: 'runIn(izmir): its reads see\nonly izmir’s records',
      },
    ],
  },
  {
    page: 'webhooks',
    section: 'signing',
    title: 'A signed webhook end to end: emitted, sent, checked, run once',
    actors: [
      { id: 'service', label: 'Your service' },
      { id: 'sender', label: 'Sender (any pod)' },
      { id: 'receiver', label: 'Receiver' },
      { id: 'handler', label: 'Its handler' },
    ],
    steps: [
      {
        from: 'service',
        to: 'service',
        label: 'webhooks.emit: the message, then one\ndelivery per endpoint',
      },
      {
        from: 'sender',
        to: 'sender',
        label: 'claim the delivery; the address\nguard refuses an internal host',
      },
      {
        from: 'sender',
        to: 'receiver',
        label: 'POST, webhook-id, webhook-timestamp,\nwebhook-signature: v1 HMAC',
      },
      {
        from: 'receiver',
        to: 'receiver',
        label: '@VerifyWebhook on the raw bytes:\nmissing, stale or forged → 401',
      },
      { from: 'receiver', to: 'handler', label: 'a new webhook-id: run it once' },
      {
        from: 'receiver',
        to: 'sender',
        label: '2xx; a repeat of the same id\nis answered without running again',
        isReply: true,
      },
    ],
  },
];

/**
 * A state machine drawn from its own JSON, as an example printed it (`src/components/StateDiagram.astro`):
 * the generated file of a page, the example and the label of its output.
 */
export interface MachineDiagram {
  readonly page: string;
  readonly section: string;
  readonly from: { readonly file: string; readonly example: string; readonly label: string };
}

export const MACHINE_DIAGRAMS: readonly MachineDiagram[] = [
  {
    page: 'state-machines',
    section: 'machine',
    from: { file: 'state-machines', example: 'fsm-json', label: 'stored' },
  },
];

/**
 * A flow of the flow engine drawn from its `BlueprintJson` (`src/components/BlueprintDiagram.astro`),
 * printed by an example under a `diagram:` label, which the page never shows as a box.
 */
export const BLUEPRINT_DIAGRAMS: readonly MachineDiagram[] = [
  {
    page: 'flow-engine',
    section: 'running',
    from: { file: 'flow-engine', example: 'engine-run', label: 'diagram:blueprint' },
  },
];
