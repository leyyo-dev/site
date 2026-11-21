/**
 * The principles, methodologies and patterns the platform follows, by family. A section of a
 * page names the ones it shows in `principles` (by id); the page shows them as badges under its
 * heading, and the principles page lists, for each one, the sections that follow it. An id a
 * section names that is not here stops the build.
 *
 * Plain TypeScript, so the build reads it as it is.
 */

/** A family of principles, with the short name its badges carry. */
export interface PrincipleFamily {
  readonly id: string;
  readonly label: string;
  /** The short form on a badge: `12F`, `SOLID`. */
  readonly short: string;
  readonly about: string;
  /** Where the family is written down. */
  readonly source?: string;
}

/** One principle. */
export interface Principle {
  readonly id: string;
  readonly family: string;
  /** The short form on a badge: `XI Logs`, `D`, `DRY`. */
  readonly badge: string;
  readonly label: string;
  /** What it says, in one sentence. */
  readonly says: string;
}

export const PRINCIPLE_FAMILIES: readonly PrincipleFamily[] = [
  {
    id: 'twelve-factor',
    label: 'The Twelve-Factor App',
    short: '12F',
    about:
      'A methodology for services built to run in the cloud: twelve factors of how a service is built, configured, run and scaled.',
    source: 'https://12factor.net',
  },
  {
    id: 'solid',
    label: 'SOLID',
    short: 'SOLID',
    about:
      'Five principles of object-oriented design that keep classes small, open to extension and loosely bound.',
  },
  {
    id: 'design',
    label: 'Design principles',
    short: 'Design',
    about: 'Principles of software design shared by most schools.',
  },
  {
    id: 'security',
    label: 'Security principles',
    short: 'Security',
    about: 'Principles of building systems that stay safe when something goes wrong.',
  },
  {
    id: 'resilience',
    label: 'Resilience patterns',
    short: 'Resilience',
    about: 'Patterns that keep a service working while what it depends on fails.',
  },
  {
    id: 'ddd',
    label: 'Domain-driven design',
    short: 'DDD',
    about: 'Patterns of modelling software on the language and the boundaries of the business.',
  },
];

export const PRINCIPLES: readonly Principle[] = [
  {
    id: '12f-1',
    family: 'twelve-factor',
    badge: 'I Codebase',
    label: 'I. Codebase',
    says: 'One codebase tracked in revision control, many deploys.',
  },
  {
    id: '12f-2',
    family: 'twelve-factor',
    badge: 'II Dependencies',
    label: 'II. Dependencies',
    says: 'Explicitly declare and isolate dependencies.',
  },
  {
    id: '12f-3',
    family: 'twelve-factor',
    badge: 'III Config',
    label: 'III. Config',
    says: 'Store config in the environment, apart from the code.',
  },
  {
    id: '12f-4',
    family: 'twelve-factor',
    badge: 'IV Backing services',
    label: 'IV. Backing services',
    says: 'Treat backing services as attached resources, swapped without a change of code.',
  },
  {
    id: '12f-5',
    family: 'twelve-factor',
    badge: 'V Build, release, run',
    label: 'V. Build, release, run',
    says: 'Strictly separate the build, release and run stages.',
  },
  {
    id: '12f-6',
    family: 'twelve-factor',
    badge: 'VI Processes',
    label: 'VI. Processes',
    says: 'Run the app as stateless processes; state lives in backing services.',
  },
  {
    id: '12f-7',
    family: 'twelve-factor',
    badge: 'VII Port binding',
    label: 'VII. Port binding',
    says: 'Export services by binding to a port.',
  },
  {
    id: '12f-8',
    family: 'twelve-factor',
    badge: 'VIII Concurrency',
    label: 'VIII. Concurrency',
    says: 'Scale out with the process model.',
  },
  {
    id: '12f-9',
    family: 'twelve-factor',
    badge: 'IX Disposability',
    label: 'IX. Disposability',
    says: 'Fast start-up and graceful shutdown.',
  },
  {
    id: '12f-10',
    family: 'twelve-factor',
    badge: 'X Dev/prod parity',
    label: 'X. Dev/prod parity',
    says: 'Keep development, staging and production as similar as possible.',
  },
  {
    id: '12f-11',
    family: 'twelve-factor',
    badge: 'XI Logs',
    label: 'XI. Logs',
    says: 'Treat logs as event streams written to stdout, routed by the platform.',
  },
  {
    id: '12f-12',
    family: 'twelve-factor',
    badge: 'XII Admin processes',
    label: 'XII. Admin processes',
    says: 'Run admin and management tasks as one-off processes of the same code and config.',
  },
  {
    id: 'solid-s',
    family: 'solid',
    badge: 'S',
    label: 'Single responsibility',
    says: 'A class has one reason to change.',
  },
  {
    id: 'solid-o',
    family: 'solid',
    badge: 'O',
    label: 'Open/closed',
    says: 'Open for extension, closed for modification.',
  },
  {
    id: 'solid-l',
    family: 'solid',
    badge: 'L',
    label: 'Liskov substitution',
    says: 'A subtype can stand wherever its base type is expected.',
  },
  {
    id: 'solid-i',
    family: 'solid',
    badge: 'I',
    label: 'Interface segregation',
    says: 'Many small interfaces rather than one that serves everyone.',
  },
  {
    id: 'solid-d',
    family: 'solid',
    badge: 'D',
    label: 'Dependency inversion',
    says: 'Depend on abstractions, not on concretions.',
  },
  {
    id: 'dry',
    family: 'design',
    badge: 'DRY',
    label: 'Don’t repeat yourself',
    says: 'Every piece of knowledge has one, unambiguous place.',
  },
  {
    id: 'fail-fast',
    family: 'design',
    badge: 'Fail fast',
    label: 'Fail fast',
    says: 'A mistake stops at once, where it is made, instead of going on wrong.',
  },
  {
    id: 'single-source',
    family: 'design',
    badge: 'Single source of truth',
    label: 'Single source of truth',
    says: 'A fact is kept in one place; everything else is made from it.',
  },
  {
    id: 'separation-of-concerns',
    family: 'design',
    badge: 'Separation of concerns',
    label: 'Separation of concerns',
    says: 'Each part of the code does one kind of work and knows nothing of the others’.',
  },
  {
    id: 'inversion-of-control',
    family: 'design',
    badge: 'Inversion of control',
    label: 'Inversion of control',
    says: 'The framework calls the code and gives it what it needs.',
  },
  {
    id: 'convention-over-configuration',
    family: 'design',
    badge: 'Convention over configuration',
    label: 'Convention over configuration',
    says: 'Sensible defaults by convention; configuration only where a case differs.',
  },
  {
    id: 'secure-by-default',
    family: 'security',
    badge: 'Secure by default',
    label: 'Secure by default',
    says: 'The default is the safe choice; being open takes a decision.',
  },
  {
    id: 'least-privilege',
    family: 'security',
    badge: 'Least privilege',
    label: 'Least privilege',
    says: 'Every part gets only the access it needs.',
  },
  {
    id: 'privacy-by-design',
    family: 'security',
    badge: 'Privacy by design',
    label: 'Privacy by design',
    says: 'Personal data is protected by the design, wherever it goes, not by each use.',
  },
  {
    id: 'defense-in-depth',
    family: 'security',
    badge: 'Defense in depth',
    label: 'Defense in depth',
    says: 'Several independent layers of protection, so one failure is not enough.',
  },
  {
    id: 'retry-backoff',
    family: 'resilience',
    badge: 'Retry with backoff',
    label: 'Retry with backoff and jitter',
    says: 'A failure that may pass is tried again after growing, randomised waits.',
  },
  {
    id: 'circuit-breaker',
    family: 'resilience',
    badge: 'Circuit breaker',
    label: 'Circuit breaker',
    says: 'Calls to a dependency that keeps failing stop for a while, and fail at once.',
  },
  {
    id: 'timeouts',
    family: 'resilience',
    badge: 'Timeouts',
    label: 'Timeouts everywhere',
    says: 'Every wait has a limit, so nothing waits for ever.',
  },
  {
    id: 'graceful-degradation',
    family: 'resilience',
    badge: 'Graceful degradation',
    label: 'Graceful degradation',
    says: 'A part that is down takes away its feature, not the whole service.',
  },
  {
    id: 'ubiquitous-language',
    family: 'ddd',
    badge: 'Ubiquitous language',
    label: 'Ubiquitous language',
    says: 'The code uses the words of the business, the same everywhere.',
  },
  {
    id: 'bounded-context',
    family: 'ddd',
    badge: 'Bounded context',
    label: 'Bounded context',
    says: 'A model is valid within a boundary, with its own names and contracts.',
  },
];
