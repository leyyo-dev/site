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
      { id: 'relay', label: 'OutboxRelay (any pod)' },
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
];
