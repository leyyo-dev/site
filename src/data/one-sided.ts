/**
 * What only one side has (prd.10.8), next to the measured rows of `/measured-vs-nestjs/`: no figure
 * can stand for it, so it would be missing from the scoreboard without a word. The Leyyo side comes
 * from the items of `/pros-and-cons/` that NestJS has nothing for, the NestJS side from
 * `/trade-offs/` and from the comparison of leyyo/common-mono (`docs/nestjs-comparison.md`). What
 * the other side has through a package is not "only" here: it stands in a list of its own, with the
 * package named.
 *
 * Plain TypeScript, so the page reads it as it is.
 */

import { PROS_GROUPS, type ProsItem } from './pros-and-cons';

/** Something one side has. */
export interface OneSided {
  readonly id: string;
  readonly title: string;
  /** What it is, on the side that has it. */
  readonly text: string;
  /** What the other side has instead, a package named with what it leaves open. */
  readonly other: string;
  /** Why the other side has none: a decision, a limit of the platform, or simply open. */
  readonly state?: 'decided' | 'platform' | 'open';
  readonly href: string;
}

/**
 * The items of `/pros-and-cons/` without a NestJS side whose ground a package covers in part, by
 * their id: the package and what it leaves open.
 */
const COVERED: Readonly<Record<string, string>> = {
  grpc: '`@nestjs/microservices` serves gRPC from a `.proto` contract. Not in it: Connect and gRPC-Web for browsers, a deadline that follows the call, and error details that come back as classes.',
  migrations:
    'The migrations of TypeORM or MikroORM when that ORM is used, or Flyway or Liquibase beside the service. Each covers its own database; none covers the document stores as well.',
  credentials:
    '`@nestjs/mail` for e-mail. SMS, chat messages, payments and one set of cloud credentials for every driver are the application’s own work.',
};

/** Not a feature NestJS lacks but the other face of its modules, which stand on the NestJS side. */
const LEFT_OUT: readonly string[] = ['no-modules'];

const items: readonly ProsItem[] = PROS_GROUPS.flatMap((g) => g.items);
const from = (i: ProsItem, other: string): OneSided => ({
  id: i.id,
  title: i.title,
  text: i.text,
  other,
  href: i.href,
});

const none = items.filter((i) => i.nest.kind === 'none' && !LEFT_OUT.includes(i.id));

/** NestJS and its official packages have nothing for these. */
export const ONLY_LEYYO: readonly OneSided[] = none
  .filter((i) => COVERED[i.id] === undefined)
  .map((i) => from(i, 'Nothing in NestJS or its official packages.'));

/** NestJS has these through a package, in part or in another form. */
export const LEYYO_BUILT_IN: readonly OneSided[] = [
  ...none.flatMap((i) => {
    const other = COVERED[i.id];
    return other === undefined ? [] : [from(i, other)];
  }),
  ...items.flatMap((i) =>
    i.nest.kind === 'community' ? [from(i, `A community package: ${i.nest.name}.`)] : [],
  ),
];

/** Leyyo has nothing of the same kind for these. */
export const ONLY_NEST: readonly OneSided[] = [
  {
    id: 'nest-constructor-injection',
    title: 'Injection through the constructor',
    text: 'Dependencies are constructor parameters, resolved from their types; shorter to write and to read than a field each.',
    other: 'A field per dependency: `@Inject(PriceList) accessor prices!: PriceList`.',
    state: 'platform',
    href: '/trade-offs/#constructor-injection',
  },
  {
    id: 'nest-modules',
    title: 'Modules that hide their providers',
    text: 'A provider is visible only where its module is imported, so a large application has inner borders the container keeps.',
    other:
      'None inside a service: `import` and `export` are the border of a file, the service is the border of an area.',
    state: 'decided',
    href: '/trade-offs/#modules',
  },
  {
    id: 'nest-message-pattern',
    title: 'Request and reply over a broker',
    text: '`@MessagePattern` sends a message and waits for its answer over the broker.',
    other: 'HTTP with a typed `@Remote` client, or a command over a queue with a reply queue.',
    state: 'decided',
    href: '/trade-offs/#request-reply',
  },
  {
    id: 'nest-several-applications',
    title: 'Several applications in one process',
    text: 'Two services can run side by side in one process, and tests of one file can run at the same time.',
    other: 'One application per process, as one pod runs one.',
    state: 'decided',
    href: '/trade-offs/#one-app',
  },
  {
    id: 'nest-commonjs',
    title: 'CommonJS and older Node.js versions',
    text: 'NestJS runs as CommonJS or as ES modules, also on older versions of Node.js.',
    other: 'ES modules only, on Node.js 24 or later.',
    state: 'decided',
    href: '/trade-offs/#esm-node',
  },
  {
    id: 'nest-versioning',
    title: 'Route versions in the path or a header',
    text: 'A route is versioned by its URI, a header, the media type or a function of your own.',
    other: 'The media type only (`Accept: application/json; version=2`).',
    state: 'decided',
    href: '/pros-and-cons/#versioning',
  },
  {
    id: 'nest-async-rules',
    title: 'Field rules that ask the database',
    text: 'A class-validator constraint can be asynchronous, for example to check that an e-mail is not taken.',
    other:
      'Field rules are synchronous; the unique constraint of the database answers, as an error of that field.',
    state: 'decided',
    href: '/trade-offs/#async-rules',
  },
  {
    id: 'nest-string-tokens',
    title: 'Injection by a string',
    text: "A provider can be registered and injected under a string (`@Inject('CONFIG')`).",
    other: 'A class or a typed `token<T>(fqn)`.',
    state: 'decided',
    href: '/trade-offs/#string-tokens',
  },
  {
    id: 'nest-graphql-gateway',
    title: 'A GraphQL federation gateway',
    text: '`@nestjs/graphql` runs Apollo Federation as a subgraph and as the gateway in front of them.',
    other:
      'The subgraph (`@leyyo/graphql-federation`); in front of it Apollo Router, WunderGraph Cosmo or Hive Gateway.',
    state: 'decided',
    href: '/trade-offs/#graphql-router',
  },
  {
    id: 'nest-repeating-jobs',
    title: 'Repeating jobs in the queue',
    text: 'BullMQ’s repeatable jobs through `@nestjs/bullmq`.',
    other: 'The scheduler runs the pattern and adds a job to the queue.',
    state: 'decided',
    href: '/trade-offs/#repeating-jobs',
  },
  {
    id: 'nest-event-wildcards',
    title: 'Wildcards in local events',
    text: 'A listener of `@nestjs/event-emitter` can take `order.*`.',
    other: 'A listener names its event exactly.',
    state: 'open',
    href: '/pros-and-cons/#event-wildcards',
  },
  {
    id: 'nest-observe',
    title: 'A hosted observability service',
    text: 'NestJS Observe is a flag of `nest new`.',
    other: 'OpenTelemetry, to a backend the team picks.',
    href: '/health-metrics-traces/#traces',
    state: 'open',
  },
];

export const ONE_SIDED_STATES: Readonly<Record<NonNullable<OneSided['state']>, string>> = {
  decided: 'left out by decision',
  platform: 'a limit of standard decorators',
  open: 'not in Leyyo',
};
