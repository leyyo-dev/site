/**
 * The tutorials in the order a reader takes them (`TutorialNav.astro`): the first eight go on in
 * one project, each from where the one before it ended; the last one starts from a NestJS service
 * of its own. The order is the sidebar's (`astro.config.mjs`, "Start here").
 */
export interface Tutorial {
  readonly link: string;
  readonly title: string;
  /** What the reader builds, in a few words. */
  readonly about: string;
  /** Whether it goes on in the project of the tutorial before it. */
  readonly isChained: boolean;
}

export const TUTORIALS: readonly Tutorial[] = [
  {
    link: '/tutorial-rentals/',
    title: 'A rental service',
    about: 'a first HTTP API with inputs, errors, config and a test',
    isChained: true,
  },
  {
    link: '/tutorial-events/',
    title: 'Events and jobs',
    about: 'an event on the broker, a queue job with retries, a scheduled job',
    isChained: true,
  },
  {
    link: '/tutorial-security/',
    title: 'Security',
    about: 'tokens, permissions, record and field rules',
    isChained: true,
  },
  {
    link: '/tutorial-entities/',
    title: 'Bikes as entities',
    about: 'entities, relations, lists and their routes on a database',
    isChained: true,
  },
  {
    link: '/tutorial-production/',
    title: 'Ready for production',
    about: 'probes, metrics, a graceful stop, secrets, settings and logs',
    isChained: true,
  },
  {
    link: '/tutorial-testing/',
    title: 'Tests',
    about: 'a service, a controller, a job and a page of entities under test',
    isChained: true,
  },
  {
    link: '/tutorial-live/',
    title: 'A live screen',
    about: 'a GraphQL API and a WebSocket that pushes changes',
    isChained: true,
  },
  {
    link: '/tutorial-uploads/',
    title: 'Photos and documents',
    about: 'an upload with limits, a bucket, a signed link and a resumable upload',
    isChained: true,
  },
  {
    link: '/tutorial-from-nestjs/',
    title: 'From NestJS',
    about: 'a small NestJS service moved with leyyo convert nest',
    isChained: false,
  },
];
