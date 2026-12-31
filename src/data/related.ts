/**
 * Which pages of the site are related, and why. A relation is written once and shown on both of
 * its pages (`RelatedPages`), so a link from A to B always has its way back from B to A. A page
 * that links another one in its text needs the relation here too: the build stops otherwise
 * (`relatedTool.check`).
 *
 * Plain TypeScript, so the build and the commands read it as it is.
 */

/** The pages that take part, by their address, with the title the links show. */
export const RELATED_PAGES: Readonly<Record<string, string>> = {
  '/call-context/': 'Call context',
  '/carrying-values/': 'Carrying values',
  '/reading-headers/': 'Reading headers',
  '/cookies-sessions-limits/': 'Cookies, sessions and limits',
  '/iam/': 'Security',
  '/behind-a-gateway/': 'Behind a gateway',
  '/dependency-injection/': 'Dependency injection',
  '/decorator-utilities/': 'Decorator utilities',
  '/lazy-loading/': 'Lazy loading',
  '/isolated-workers/': 'Isolated workers',
  '/host-root-files/': 'Host-root files',
  '/work-after-the-answer/': 'Work after the answer',
  '/setup-reasons/': 'Setups with a reason',
  '/scheduled-entry-point/': 'Scheduled entry point',
  '/deprecating-an-api/': 'Deprecating an API',
  '/deprecations/': 'Deprecated objects',
  '/support-policy/': 'Support policy',
  '/changelog/': 'Changelog',
  '/error-classes/': 'Errors',
  '/error-reports/': 'Error reports',
  '/developer-errors/': 'Developer errors and warnings',
  '/pitfalls/': 'Developer pitfalls',
  '/dtos/': 'DTOs',
  '/types/': 'Types',
  '/literals/': 'Literals',
  '/logging/': 'Logging',
  '/log-manager/': 'Log manager',
  '/handlers/': 'Handlers and middleware',
  '/lifecycle/': 'Lifecycle and shutdown',
  '/providers/': 'Providers and connections',
  '/hub/': 'The hub',
  '/health-metrics-traces/': 'Health, metrics and traces',
  '/stereotypes/': 'Stereotypes and FQNs',
  '/editor/': 'Editor support',
  '/manifest/': 'The manifest of a package',
  '/standards/': 'Standards the code follows',
  '/api-docs/': 'OpenAPI and AsyncAPI documents',
  '/i18n-by-fqn/': 'i18n by FQN',
  '/email/': 'E-mail',
  '/mail-classes/': 'Mail classes',
  '/sms/': 'SMS',
  '/chat/': 'Chat',
  '/payments/': 'Payments',
  '/billing/': 'Billing',
  '/cloud/': 'Cloud credentials',
  '/test-kit/': 'Testing',
  '/test-containers/': 'Test containers',
  '/tutorial-testing/': 'Tutorial: tests',
  '/tutorial-live/': 'Tutorial: a live screen',
  '/tutorial-uploads/': 'Tutorial: photos and documents',
  '/tutorial-from-nestjs/': 'Tutorial: from NestJS',
  '/common-mistakes/': 'Common mistakes',
  '/measured-vs-nestjs/': 'Measured against NestJS',
  '/measured-lazy-loading/': 'Lazy loading, measured against NestJS',
  '/footprint/': 'Install footprint',
  '/cold-start/': 'Cold start',
  '/feature-map/': 'Feature map',
  '/trade-offs/': 'Deliberate trade-offs',
  '/edge-runtimes/': 'Edge runtimes',
  '/serverless-functions/': 'Serverless functions',
  '/hosting-platforms/': 'Hosting platforms',
  '/chunked-uploads/': 'Chunked uploads',
  '/file-downloads/': 'File downloads',
  '/direct-uploads/': 'Direct uploads',
  '/developer-error-keys/': 'Developer error keys',
  '/package-status/': 'Package status',
  '/state-machines/': 'State machines',
  '/delayed-jobs/': 'Delayed jobs',
  '/flow-engine/': 'Flow engine',
  '/webhook-signatures/': 'Signing and verifying webhooks',
  '/webhook-receivers/': 'Receiving webhooks',
  '/address-guard/': 'URLs a user gave: the address guard',
  '/webhooks/': 'Sending webhooks',
  '/webhook-stores/': 'Webhook stores',
  '/webhook-routes/': 'Webhook management routes',
  '/data-sources/': 'How data sources work',
  '/business-rules/': 'Rules',
  '/overrider/': 'Overrider',
  '/config/': 'Config',
  '/settings/': 'Settings',
  '/personal-data/': 'Personal data',
  '/http-server/': 'HTTP server',
  '/remote-client/': 'Remote client',
  '/server-and-remote/': 'Server and remote together',
  '/error-catalog/': 'Error catalog',
  '/environment-keys/': 'Environment keys',
  '/literal-catalog/': 'Literal catalog',
  '/driver-catalog/': 'Driver catalog',
  '/validators/': 'Validators',
  '/pipes/': 'Pipes',
  '/asserts/': 'Asserts',
  '/entity/': 'Entities',
  '/resilience/': 'Retries and circuit breakers',
  '/utilities/': 'Utilities',
  '/llm/': 'LLMs',
  '/scheduler/': 'Scheduled jobs',
  '/legacy-systems/': 'Legacy systems',
  '/templates/': 'Templates',
  '/text-tools/': 'Text tools',
  '/refs-and-lookups/': 'Refs and lookups',
  '/sql/': 'SQL',
  '/document/': 'Document stores',
  '/cache/': 'Caches',
  '/bucket/': 'Object storage',
  '/uploads/': 'File uploads',
  '/scanners/': 'Virus scanners',
  '/search/': 'Search engines',
  '/vector/': 'Vector stores',
  '/columnar/': 'Columnar databases',
  '/widecolumn/': 'Wide-column databases',
  '/timeseries/': 'Time series databases',
  '/graphdb/': 'Graph databases',
  '/newsql/': 'NewSQL databases',
  '/orm/': 'ORM adapters',
  '/migrate/': 'Migrations and seeds',
  '/brokers/': 'Message brokers',
  '/pubsub/': 'Pub/sub',
  '/queues/': 'Job queues',
  '/locks/': 'Distributed locks',
  '/mqtt/': 'MQTT',
  '/local-events/': 'Local events',
  '/outbox/': 'Outbox',
  '/records/': 'Records',
  '/outbox-sagas/': 'Outbox and sagas',
  '/class-rules/': 'Class rules and presets',
  '/grpc/': 'gRPC',
  '/graphql/': 'GraphQL',
  '/websocket/': 'WebSocket',
  '/cqrs/': 'Commands and queries',
  '/locales/': 'Languages and locales',
  '/i18n-client/': 'The i18n client',
  '/data-protection/': 'Data protection',
  '/history/': 'Record history',
};

/** Two related pages and what joins them, in words that read from either side. */
export interface Relation {
  readonly a: string;
  readonly b: string;
  readonly about: string;
}

export const RELATIONS: readonly Relation[] = [
  {
    a: '/hosting-platforms/#catalog',
    b: '/serverless-functions/#what',
    about: 'the function platforms of the list, each with its entry point and its limits',
  },
  {
    a: '/hosting-platforms/#presets',
    b: '/reading-headers/#proxies',
    about: 'a preset names the header; which proxies are believed is CALLER_IP_TRUSTED_PROXIES',
  },
  {
    a: '/hosting-platforms/#unsupported',
    b: '/edge-runtimes/#worker',
    about: 'what an edge runtime must give for a Leyyo service to run on it',
  },
  {
    a: '/mail-classes/#mail',
    b: '/email/#send',
    about:
      'a mail class is sent through a connection of the e-mail area, with its checks and drivers',
  },
  {
    a: '/mail-classes/#mail',
    b: '/templates/#engine',
    about: 'the bodies of a mail are templates: one engine that escapes HTML, one for plain text',
  },
  {
    a: '/mail-classes/#subject',
    b: '/templates/#helpers',
    about: 'the subject and the t helper of the body follow the same language of the call',
  },
  {
    a: '/mail-classes/#queue',
    b: '/queues/#retries',
    about: 'a queued mail is a job: its tries, delays and priorities are the queue’s',
  },
  {
    a: '/error-reports/#what',
    b: '/error-classes/#define',
    about: 'the error classes are the core’s; the reports only send what they describe',
  },
  {
    a: '/error-reports/#report',
    b: '/personal-data/#errors',
    about: 'a report is masked as a log line is: @Pii, @Secret and the PII keys',
  },
  {
    a: '/error-reports/#hub',
    b: '/hub/#watched',
    about: 'the area error-reports: the rules of running services changed from one place',
  },
  {
    a: '/error-reports/#what',
    b: '/health-metrics-traces/#traces',
    about:
      'trackers that take OTLP need no target; a report carries the trace and span of its call',
  },
  {
    a: '/error-reports/#which',
    b: '/developer-errors/#answered',
    about: 'a developer error is always reported, whatever its status and the rules',
  },
  {
    a: '/email/#send',
    b: '/templates/#engine',
    about: 'the body of a mail rendered from a template',
  },
  {
    a: '/host-root-files/#edge-cases',
    b: '/http-server/#route-checks',
    about:
      'a controller route at a host-root path loses to the file, with `leyyo.server.route.duplicate`',
  },
  {
    a: '/host-root-files/#production',
    b: '/behind-a-gateway/#header',
    about: 'behind the path of a gateway the root files count only on the gateway’s own host',
  },
  {
    a: '/host-root-files/#documents',
    b: '/api-docs/#serving',
    about: '`llms.txt` and the API catalog name only the documents served (`API_DOC_IS_SERVED`)',
  },
  {
    a: '/host-root-files/#why',
    b: '/health-metrics-traces/#kubernetes',
    about:
      'the app packages of a service: probes and metrics, and the files at the root of its host',
  },
  {
    a: '/host-root-files/#own-files',
    b: '/edge-runtimes/#assets',
    about: 'the files of `src/assets/web/` read through the asset source, bundled on the edge',
  },
  {
    a: '/templates/#engine',
    b: '/edge-runtimes/#assets',
    about: 'templates from a bundle: `app/templates/...` and `<package>/templates/...`',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/brokers/#listeners',
    about: 'producers in an isolated worker publish through the main thread’s broker',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/queues/#workers',
    about: 'dispatchers in an isolated worker add their jobs through the main thread',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/pubsub/#subscribers',
    about: 'publishers in an isolated worker send through the main thread’s connection',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/mqtt/#subscribers',
    about: 'MQTT publishers in an isolated worker send through the main thread',
  },
  {
    a: '/brokers/#errors',
    b: '/providers/#own-connection',
    about: 'the listeners of an optional broker come back through the restore of its connection',
  },
  {
    a: '/queues/#errors',
    b: '/providers/#own-connection',
    about: 'the workers of an optional queue come back through the restore of its connection',
  },
  {
    a: '/pubsub/#errors',
    b: '/providers/#own-connection',
    about: 'the subscribers of an optional connection come back through its restore',
  },
  {
    a: '/mqtt/#errors',
    b: '/providers/#own-connection',
    about: 'MQTT subscribers of an optional connection come back through its restore',
  },
  {
    a: '/entity/#relations',
    b: '/manifest/#what',
    about: 'the kind, role and inverse sides of a relation in the manifest',
  },
  {
    a: '/test-containers/',
    b: '/test-kit/#shared-suites',
    about: 'the servers a shared suite runs against, and the Env block its tests take',
  },
  {
    a: '/isolated-workers/#why',
    b: '/lazy-loading/#unit',
    about:
      'a lazy unit stays loaded once imported; an isolated call keeps what it imports off the main thread',
  },
  {
    a: '/isolated-workers/#when',
    b: '/scheduler/#lazy-jobs',
    about: 'a rare heavy call in a worker, a scheduled heavy job as a CronJob or a lazy job',
  },
  {
    a: '/scheduler/#lazy-jobs',
    b: '/lazy-loading/#unit',
    about: 'a lazy job: timed without its file, loaded by the pod that claims a run',
  },
  {
    a: '/http-server/#streams',
    b: '/file-downloads/#redirect',
    about: 'a large file from a function platform, through a signed link',
  },
  {
    a: '/bucket/#links',
    b: '/direct-uploads/#link',
    about: 'a put link bound to the exact size',
  },
  {
    a: '/refs-and-lookups/#lookup',
    b: '/entity/#files',
    about: '`FileWrap`, a `LookupWrap` of a file',
  },
  {
    a: '/entity/#files',
    b: '/file-downloads/#hook',
    about: 'the file hook that claims and releases files',
  },
  {
    a: '/file-downloads/#download',
    b: '/http-server/#streams',
    about: 'downloads answer as byte streams',
  },
  {
    a: '/file-downloads/#names',
    b: '/direct-uploads/#steps',
    about: 'the shared table of names and media types',
  },
  {
    a: '/direct-uploads/#steps',
    b: '/chunked-uploads/#route',
    about: 'another way to a large file, through the service',
  },
  {
    a: '/direct-uploads/#steps',
    b: '/uploads/#declared',
    about: 'the same rules on the declared file',
  },
  {
    a: '/chunked-uploads/#setup',
    b: '/file-downloads/#hook',
    about: '`.hook()`: the finished file handed to the file hook',
  },
  {
    a: '/uploads/#flow',
    b: '/direct-uploads/#steps',
    about: 'straight to the bucket, past the service',
  },
  {
    a: '/uploads/#form-storage',
    b: '/chunked-uploads/#finished-file',
    about: 'temp files and `moveTo`',
  },
  {
    a: '/footprint/',
    b: '/test-kit/#shared-suites',
    about: 'the suites in `-testing` dev dependencies, so production installs no Vitest',
  },
  {
    a: '/cold-start/',
    b: '/footprint/',
    about: 'the first answer next to the same application on NestJS, and the size of the install',
  },
  {
    a: '/cold-start/',
    b: '/lazy-loading/#unit',
    about: 'a part few calls need, kept out of the start',
  },
  {
    a: '/cold-start/',
    b: '/serverless-functions/#cold-start',
    about: 'the cold start of a function instance: once, shared by the calls that wait',
  },
  {
    a: '/cold-start/',
    b: '/providers/#connections',
    about: 'connections that open on their first use, so the start does not wait for them',
  },
  {
    a: '/cold-start/',
    b: '/isolated-workers/#why',
    about: 'the worker’s entry, one of the files of the bundled core',
  },
  {
    a: '/literals/#display',
    b: '/refs-and-lookups/#display',
    about: 'the display fields of a value, filled into a view next to its name',
  },
  {
    a: '/cold-start/',
    b: '/developer-errors/#reading',
    about: '`leyyo.core.package.duplicate`, a second copy of a package in one process',
  },
  {
    a: '/footprint/',
    b: '/measured-vs-nestjs/',
    about: 'the same comparison with NestJS, for the install and the first answer',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/lazy-loading/#unit',
    about:
      'lazy loading measured against `LazyModuleLoader` and eager modules: equal times, fewer modules from the framework',
  },
  {
    a: '/measured-lazy-loading/',
    b: '/measured-vs-nestjs/',
    about: 'the other topics of the same repository, request by request',
  },
  {
    a: '/measured-lazy-loading/',
    b: '/lazy-loading/#records',
    about: '`@Lazy()` on a controller or a job, the form the lazy rows were measured with',
  },
  {
    a: '/measured-lazy-loading/',
    b: '/lazy-loading/#unit',
    about:
      'units and `lazyEntry` next to `LazyModuleLoader`: every row, with the spread of the runs',
  },
  {
    a: '/measured-lazy-loading/',
    b: '/isolated-workers/#cost',
    about:
      'a worker per heavy call next to `worker_threads` and Piscina: the main thread comes back at once, the RSS once the process is idle',
  },
  {
    a: '/measured-lazy-loading/',
    b: '/scheduler/#lazy-jobs',
    about: 'lazy jobs over a simulated week, next to `@Cron` with `LazyModuleLoader`',
  },
  {
    a: '/measured-lazy-loading/',
    b: '/footprint/',
    about: 'the size of the framework under the areas: the packages a new application installs',
  },
  {
    a: '/measured-lazy-loading/',
    b: '/cold-start/',
    about: 'where the time to the first answer of a leyyo process goes',
  },
  {
    a: '/lifecycle/#shutdown',
    b: '/edge-runtimes/#process',
    about: 'the ProcessHost a Worker or an isolate runs on instead of Node’s process',
  },
  {
    a: '/edge-runtimes/#signing',
    b: '/hub/#signatures',
    about: 'hub signatures are async, on WebCrypto, so they run on an isolate too',
  },
  {
    a: '/config/#sources',
    b: '/edge-runtimes/#worker',
    about: '`config.load({ env })` in a Worker’s `fetch`',
  },
  {
    a: '/test-kit/#package-state',
    b: '/edge-runtimes/#assets',
    about: 'assets read from the bundle with `BundledAssetSource`',
  },
  {
    a: '/api-docs/#serving',
    b: '/edge-runtimes/#assets',
    about: 'the viewers’ files served from installed packages or the bundle',
  },
  {
    a: '/chunked-uploads/#route',
    b: '/uploads/#flow',
    about: 'a large file in chunks, the same rules as a whole upload',
  },
  {
    a: '/chunked-uploads/#route',
    b: '/bucket/#links',
    about: 'the finished file is a key in the target bucket',
  },
  {
    a: '/trade-offs/',
    b: '/types/#expressions',
    about: 'types at run time need a build step: `leyyo extract` and `leyyo fill`',
  },
  {
    a: '/trade-offs/',
    b: '/websocket/#authentication',
    about: 'a refused WebSocket closes with 1008, and no credential in a URL',
  },
  {
    a: '/trade-offs/',
    b: '/cqrs/#queue-replies',
    about: 'the reply of a command instead of request-reply over a broker',
  },
  {
    a: '/trade-offs/',
    b: '/test-kit/#vitest',
    about: 'one application per process; Vitest keeps the test files apart',
  },
  {
    a: '/trade-offs/',
    b: '/scheduler/#stores',
    about: 'repeating jobs in the scheduler, one run per tick across pods',
  },
  {
    a: '/trade-offs/',
    b: '/orm/#connect',
    about: 'relational models through the ORM adapters, not the entity layer',
  },
  {
    a: '/trade-offs/',
    b: '/brokers/#connect',
    about: 'no request-reply over a broker: answers go over HTTP `@Remote`',
  },
  {
    a: '/trade-offs/',
    b: '/dependency-injection/#basics',
    about: 'no constructor injection and no modules, and why',
  },
  {
    a: '/trade-offs/',
    b: '/graphql/#federation',
    about: 'a subgraph, but no GraphQL router of its own',
  },
  {
    a: '/trade-offs/',
    b: '/business-rules/#taken-values',
    about: 'no asynchronous field rules: the write is the check',
  },
  {
    a: '/trade-offs/',
    b: '/measured-vs-nestjs/',
    about: 'what leyyo leaves out, next to what was measured',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/dtos/#basics',
    about:
      'a line DTO inside an order checked at its path, and `null` for an optional field, measured against class-validator',
  },
  {
    a: '/feature-map/',
    b: '/measured-vs-nestjs/',
    about: 'the features of each topic on both sides, next to what was measured in it',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/health-metrics-traces/#traces',
    about: 'traces to a backend the team picks, next to the hosted service of NestJS',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/handlers/#route',
    about:
      '`@Output` as a whitelist: no password hash and no back reference, measured against NestJS',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/dependency-injection/#mistakes',
    about: 'the start error of a missing provider next to NestJS 12’s',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/websocket/#authentication',
    about: 'a socket without a token gets no broadcast, measured against a guarded NestJS gateway',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/brokers/#retries',
    about: 'a failing handler and a payload its DTO refuses, measured against NestJS on Kafka',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/scheduler/#stores',
    about: 'one run per tick on two replicas, measured against `@nestjs/schedule`',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/lifecycle/#shutdown',
    about: 'SIGTERM during a request, measured against NestJS’s shutdown hooks',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/handlers/#middleware',
    about:
      'an interceptor with `wraps: "call"` sees the 401s and 403s a NestJS interceptor never sees',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/local-events/#failures',
    about: 'a listener that throws, measured against `@nestjs/cqrs`',
  },
  {
    a: '/measured-vs-nestjs/',
    b: '/graphql/#batch',
    about: 'N+1 and guards per field, being measured against NestJS',
  },
  {
    a: '/remote-client/#bulk',
    b: '/cookies-sessions-limits/#limit-bulk',
    about:
      'each bulk entry counts in its route’s limit and in the app-wide limit; the bulk call counts once',
  },
  {
    a: '/flow-engine/#export-import',
    b: '/flow-engine/#flow-calls',
    about: 'a manifest carries the latest published version a call names',
  },
  {
    a: '/brokers/#errors',
    b: '/outbox-sagas/#outbox',
    about: 'a publish that must not be lost while the broker is down',
  },
  {
    a: '/outbox-sagas/#saga-replies',
    b: '/cqrs/#queue-replies',
    about: 'a saga step waits for the reply of a queued command',
  },
  {
    a: '/outbox-sagas/#saga-replies',
    b: '/outbox-sagas/#saga-waits',
    about: 'a reply wait is a waitFor of leyyo.cqrs.reply keyed by the job id',
  },
  {
    a: '/flow-engine/#tasks',
    b: '/flow-engine/#delayer',
    about: 'reminders and escalations run on a delayer',
  },
  {
    a: '/flow-engine/#simulation',
    b: '/flow-engine/#blueprint-life',
    about: 'samples are kept with a version (saveSamples)',
  },
  {
    a: '/flow-engine/#tables',
    b: '/entity/#stores',
    about: 'named tables kept as entity records (entityTableStore)',
  },
  {
    a: '/cqrs/#queue-replies',
    b: '/outbox-sagas/#saga-waits',
    about: 'a saga step waits for the reply of a queued command (awaitReply, sagas.reply)',
  },
  {
    a: '/cqrs/#queue-replies',
    b: '/queues/#retries',
    about: 'a refusal ends the job; a runtime failure is tried again before the reply',
  },
  {
    a: '/cqrs/#queue-replies',
    b: '/queues/#drivers',
    about: 'the reply round trip on BullMQ and SQS',
  },
  {
    a: '/queues/#qstash',
    b: '/webhook-signatures/#provider-schemes',
    about: 'every QStash delivery is checked with the qstash scheme before its job runs',
  },
  {
    a: '/webhook-receivers/#schemes',
    b: '/queues/#qstash',
    about:
      'a route of your own takes a QStash call with @VerifyWebhook; a job queue on QStash takes its pushes itself',
  },
  {
    a: '/entity/#isolation',
    b: '/state-machines/#record-timeouts',
    about: 'a timeout writes a record of its tenant with entityContext.runIn',
  },
  {
    a: '/entity/#isolation',
    b: '/scheduler/#jobs',
    about: 'a job writing records of a tenant with entityContext.runIn',
  },
  {
    a: '/webhooks/#start',
    b: '/webhook-stores/#choose',
    about: 'the store a service attaches for its webhooks',
  },
  {
    a: '/webhooks/#endpoints',
    b: '/webhook-routes/#endpoints',
    about: 'the same endpoint calls, as routes for the owner of the call',
  },
  {
    a: '/webhooks/#replay',
    b: '/webhook-routes/#deliveries',
    about: 'replay and the lists of deliveries over HTTP',
  },
  {
    a: '/webhooks/#signing',
    b: '/webhook-signatures/#rotation',
    about: 'how a receiver checks the signatures, both secrets during a rotation',
  },
  {
    a: '/webhooks/#signing',
    b: '/webhook-signatures/#asymmetric',
    about: 'v2a signatures of WEBHOOK_SIGNING_KEYS, checked with the endpoint id',
  },
  {
    a: '/webhooks/#guard',
    b: '/address-guard/#webhooks',
    about: 'every delivery reaches only public addresses',
  },
  {
    a: '/webhooks/#start',
    b: '/brokers/#connect',
    about: 'events inside the system through a broker, to outside receivers as webhooks',
  },
  {
    a: '/webhooks/#start',
    b: '/delayed-jobs/#which',
    about: 'work kept in a store, claimed by one pod and tried again',
  },
  {
    a: '/webhooks/#settings',
    b: '/delayed-jobs/#tick',
    about: 'tick where no process keeps running',
  },
  {
    a: '/webhooks/#outbox',
    b: '/outbox-sagas/#relay',
    about: 'a webhook emitted by a handler of the relay, keyed so a repeat emits nothing',
  },
  {
    a: '/webhooks/#start',
    b: '/data-protection/#purposes',
    about: 'endpoint secrets protected under the purpose leyyo.webhook.endpoint-secret',
  },
  {
    a: '/webhooks/#sender',
    b: '/resilience/#server-wait',
    about: 'Retry-After of a 429 or 503, within twice the schedule',
  },
  {
    a: '/webhooks/#testing',
    b: '/test-kit/#app',
    about: 'the memory store and receiver in a test application',
  },
  {
    a: '/webhooks/#observing',
    b: '/health-metrics-traces/#metrics',
    about: 'webhook_deliveries_total and webhook_delivery_duration_seconds',
  },
  {
    a: '/webhook-stores/#schema',
    b: '/delayed-jobs/#schema',
    about: 'the same schema-at-start rule: the webhook and delayed steps of core.schema',
  },
  {
    a: '/webhook-stores/#records',
    b: '/records/#collections',
    about: 'endpoints, messages, deliveries and attempts as system records on the record store',
  },
  {
    a: '/webhook-stores/#schema',
    b: '/records/#schema',
    about: 'a webhook collection whose table or indexes are missing stops the open of the store',
  },
  {
    a: '/delayed-jobs/#schema',
    b: '/records/#schema',
    about: 'a version started before its schema step stops at the start, not at its first schedule',
  },
  {
    a: '/delayed-jobs/#store-tables',
    b: '/records/#schema',
    about: 'a jobs or references table that is missing, or one of its indexes, stops the start',
  },
  {
    a: '/scheduler/#store-tables',
    b: '/records/#schema',
    about: 'the runs and controls tables are checked when the scheduler opens its store',
  },
  {
    a: '/webhook-stores/#records',
    b: '/locks/#stores',
    about: 'the same record layer under the webhooks and the locks, by name of the record store',
  },
  {
    a: '/webhook-stores/#clock',
    b: '/locks/#clocks',
    about: 'the clock of the record store, for due times and leases alike',
  },
  {
    a: '/webhook-stores/#claims',
    b: '/records/#claims',
    about: 'claimDue of the record layer: SKIP LOCKED where native, else by revision',
  },
  {
    a: '/webhooks/#emit',
    b: '/webhook-stores/#order',
    about: 'the message written first, hidden until its deliveries exist, on every database',
  },
  {
    a: '/webhook-stores/#testing',
    b: '/webhooks/#testing',
    about: 'the memory store and receiver, or the records store on the memory record store',
  },
  {
    a: '/webhook-routes/#controllers',
    b: '/iam/#provider',
    about: 'the webhook routes secured by the application’s own provider',
  },
  {
    a: '/webhook-routes/#controllers',
    b: '/http-server/#route-checks',
    about: 'controllers declared by the application, so the unsecured-route check covers them',
  },
  {
    a: '/webhook-routes/#deliveries',
    b: '/http-server/#lists',
    about: 'limit and offset corrected, not refused',
  },
  {
    a: '/webhook-routes/#clients',
    b: '/remote-client/#contract',
    about: 'another service extends WebhookEndpointApi with @Remote',
  },
  {
    a: '/webhook-routes/#clients',
    b: '/literals/#texts',
    about: 'texts of EndpointStatus, DisableReason and DeliveryStatus',
  },
  {
    a: '/webhook-signatures/#sender-keys',
    b: '/address-guard/#webhooks',
    about: 'a webhook sender signs every call and sends it only to public addresses',
  },
  {
    a: '/webhook-signatures/#provider-schemes',
    b: '/payments/#notifications',
    about: 'the HMAC checks of providers that sign webhooks their own way',
  },
  {
    a: '/address-guard/#plain-http',
    b: '/providers/#transport',
    about:
      'a plain http:// address: a developer error by the transport policy, a 403 when a user gave it',
  },
  {
    a: '/address-guard/#providers',
    b: '/remote-client/#provider-setup',
    about: 'which HTTP client providers can guard the addresses they connect to',
  },
  {
    a: '/webhook-signatures/#verify',
    b: '/http-server/#add-route',
    about: 'a webhook receiver a package adds, and the check of what it receives',
  },
  {
    a: '/webhook-receivers/#verify',
    b: '/webhook-signatures/#verify',
    about: 'the check @VerifyWebhook runs on a route, and the same check by hand',
  },
  {
    a: '/webhook-receivers/#verify',
    b: '/http-server/#bodies',
    about: 'HttpRequest.rawBody, the bytes of the body a signature covers',
  },
  {
    a: '/webhook-receivers/#verify',
    b: '/webhooks/#signing',
    about: 'a route that receives the calls a sender of @leyyo/webhook signs',
  },
  {
    a: '/webhook-receivers/#secrets',
    b: '/webhook-signatures/#asymmetric',
    about: 'a public key and the endpoint id in place of a shared secret',
  },
  {
    a: '/webhook-receivers/#once',
    b: '/webhook-signatures/#repeats',
    about: 'each message once by its id, kept longer than the sender retries',
  },
  {
    a: '/webhook-receivers/#schemes',
    b: '/webhook-signatures/#provider-schemes',
    about: 'the headers and signed content of Stripe, GitHub, Slack and Shopify',
  },
  {
    a: '/webhook-receivers/#schemes',
    b: '/payments/#notifications',
    about: 'payment notifications are checked by their drivers, not by @VerifyWebhook',
  },
  {
    a: '/payments/#notifications',
    b: '/webhook-receivers/#verify',
    about:
      '@PaymentWebhook and @VerifyWebhook: a route verified over its raw body before anything reads it',
  },
  {
    a: '/webhook-signatures/#provider-schemes',
    b: '/payments/#own-driver',
    about: 'a driver checks the signatures of its provider with webhookHmac',
  },
  {
    a: '/scanners/#events',
    b: '/uploads/#flow',
    about: 'a verdict that comes after the request, from the service’s event',
  },
  {
    a: '/outbox-sagas/#temporal-differences',
    b: '/flow-engine/#recovery',
    about:
      'Temporal resumes saga runs itself; FlowHost recovers only the runs kept in the record store',
  },
  {
    a: '/outbox-sagas/#temporal',
    b: '/brokers/#connect',
    about: 'onEnd publishes the end of a run on Temporal through the broker',
  },
  {
    a: '/outbox-sagas/#temporal',
    b: '/cqrs/#over-http',
    about:
      'the steps of a saga on Temporal send commands that must answer, in the process or over HTTP',
  },
  {
    a: '/flow-engine/#ids-metrics',
    b: '/health-metrics-traces/#metrics',
    about: 'flow_steps_total and flow_runs_total made through metricFactory',
  },
  {
    a: '/outbox-sagas/#saga-failed',
    b: '/health-metrics-traces/#metrics',
    about: 'saga_runs_total and saga_run_duration_seconds of every run that ends',
  },
  {
    a: '/flow-engine/#triggers',
    b: '/lifecycle/#hooks',
    about: 'FlowTriggerHost listens from the ready stage to the drain',
  },
  {
    a: '/flow-engine/#blueprint-life',
    b: '/state-machines/#refused',
    about: 'the moves of a version are a machine; a move it lacks is TransitionNotAllowedError',
  },
  {
    a: '/flow-engine/#code',
    b: '/iam/#permissions',
    about: 'flowCode.permission granted where blueprints are saved',
  },
  {
    a: '/outbox-sagas/#saga-waits',
    b: '/flow-engine/#delayer',
    about: 'one FlowDelayer wakes saga waits and deadlines and flow waits',
  },
  {
    a: '/outbox-sagas/#saga-waits',
    b: '/flow-engine/#waits',
    about: 'a saga waiting for an event, a flow node waiting for a signal',
  },
  {
    a: '/flow-engine/#tasks',
    b: '/entity/#stores',
    about: 'human tasks kept as entity records (entityTaskStore)',
  },
  {
    a: '/scanners/#objects',
    b: '/uploads/#flow',
    about: 'the verdict of a stored object at the end of an upload',
  },
  {
    a: '/scanners/#content-and-objects',
    b: '/uploads/#check',
    about:
      'fileProber.check scans the content, or reads the verdict of the stored object (source.object)',
  },
  {
    a: '/scanners/#aws',
    b: '/cloud/#aws',
    about: 'the credential fields of @leyyo/cloud-aws',
  },
  {
    a: '/scanners/#azure',
    b: '/cloud/#azure',
    about: 'the Entra ID fields of @leyyo/cloud-azure',
  },
  {
    a: '/scanners/#objects',
    b: '/delayed-jobs/#job',
    about: 'a long wait for a verdict belongs in a job',
  },
  {
    a: '/data-sources/#names',
    b: '/scanners/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/uploads/#flow',
    b: '/bucket/#links',
    about: 'a signed put link, bound to the declared media type, takes the bytes of an upload',
  },
  {
    a: '/uploads/#check',
    b: '/scanners/#validator',
    about:
      'fileProber.check scans the content or reads the object’s verdict and fills the field of @IsVirusFree',
  },
  {
    a: '/validators/',
    b: '/uploads/#declared',
    about: 'the validators of an uploaded file',
  },
  {
    a: '/validators/',
    b: '/scanners/#validator',
    about: 'IsVirusFree checks the result of a scan',
  },
  {
    a: '/uploads/#flow',
    b: '/scanners/#streams',
    about: 'a large file streamed to one scanner in a job after the upload',
  },
  {
    a: '/flow-engine/#queue',
    b: '/queues/#workers',
    about: 'a worker of the service’s queue drives a flow run on any pod',
  },
  {
    a: '/outbox-sagas/#recovery',
    b: '/settings/#changes',
    about: 'FlowSettings.intervalMs serves the sagas and the flow runs',
  },
  {
    a: '/flow-engine/#application',
    b: '/entity/#stores',
    about: 'the blueprints of the engine kept as entity records in the service’s store',
  },
  {
    a: '/flow-engine/#application',
    b: '/records/#collections',
    about: 'the runs of the engine and their signals as system records on the record store',
  },
  {
    a: '/flow-engine/#application',
    b: '/outbox-sagas/#recovery',
    about: 'one recovery host for every kind of flow run',
  },
  {
    a: '/flow-engine/#application',
    b: '/lifecycle/#hooks',
    about: 'FlowHost recovers from the ready stage to the drain',
  },
  {
    a: '/flow-engine/#application',
    b: '/settings/#changes',
    about: 'FlowSettings.intervalMs changed while the service runs',
  },
  {
    a: '/state-machines/#flows',
    b: '/flow-engine/#application',
    about: 'flow-entity keeps the engine’s runs beside the records the machines move',
  },
  {
    a: '/flow-engine/#delayer',
    b: '/delayed-jobs/#retries',
    about: 'a wake job of delayedDelayer is tried again, then parked',
  },
  {
    a: '/flow-engine/#retries',
    b: '/resilience/#abort',
    about: 'a try bounded by a time (StepTimeoutError)',
  },
  {
    a: '/delayed-jobs/#schema',
    b: '/entity/#stores',
    about: 'the same schema-at-start rule: the delayed and entity steps of core.schema',
  },
  {
    a: '/delayed-jobs/#removed',
    b: '/entity/#events',
    about: 'the record-removed event cancels the jobs of a removed record',
  },
  {
    a: '/delayed-jobs/#removed',
    b: '/entity/#trash',
    about: 'a trashed record keeps its delayed jobs until the purge',
  },
  {
    a: '/delayed-jobs/#tick',
    b: '/scheduler/#kubernetes',
    about: 'platforms without a long-running process',
  },
  {
    a: '/delayed-jobs/#retries',
    b: '/state-machines/#record-timeouts',
    about: 'a timeout move that lost a race is tried again',
  },
  {
    a: '/sms/#at-a-time',
    b: '/delayed-jobs/#messages',
    about: 'an SMS at a time as a delayed job, whatever the driver',
  },
  {
    a: '/email/#at-a-time',
    b: '/delayed-jobs/#messages',
    about: 'a mail at a time as a delayed job, attachments kept in base64',
  },
  {
    a: '/delayed-jobs/#records',
    b: '/refs-and-lookups/#remote',
    about: 'a job tied to a record of another service, read through its remote',
  },
  {
    a: '/delayed-jobs/#which',
    b: '/queues/#workers',
    about: 'a delayed job handing its work to a queue’s dispatcher, keyed by the job id',
  },
  {
    a: '/state-machines/#flows',
    b: '/flow-engine/#running',
    about: 'machines, sagas and the flow engine: what each runs',
  },
  {
    a: '/flow-engine/#recovery',
    b: '/outbox-sagas/#recovery',
    about: 'a run held by a lease and taken over when its process stops, as a saga’s',
  },
  {
    a: '/flow-engine/#delayer',
    b: '/delayed-jobs/#job',
    about: 'a delayed job wakes a waiting flow run at its time',
  },
  {
    a: '/flow-engine/#retries',
    b: '/resilience/#retry',
    about: 'a failed step tried again by retryTool.run',
  },
  {
    a: '/flow-engine/#waits',
    b: '/state-machines/#record-timeouts',
    about: 'the waits of a run and the timeouts of a record, woken at their time',
  },
  {
    a: '/flow-engine/#connectors',
    b: '/state-machines/#machine',
    about: 'a status on fixed paths is a machine; a process of nodes and ports is a flow',
  },
  {
    a: '/serverless-functions/#what',
    b: '/http-server/#providers',
    about: 'a function platform is one more provider of the HTTP server; only main.ts differs',
  },
  {
    a: '/serverless-functions/#limits',
    b: '/http-server/#streams',
    about: 'a function sends its answer whole: a stream is read to its end, an endless one is 504',
  },
  {
    a: '/serverless-functions/#aws-sqs',
    b: '/brokers/#push',
    about: 'a Lambda triggered by an SQS queue hands its records to the pushed listeners',
  },
  {
    a: '/serverless-functions/#azure-service-bus',
    b: '/brokers/#push',
    about: 'a Service Bus trigger of Azure Functions hands its messages to the pushed listeners',
  },
  {
    a: '/serverless-functions/#gcp-pubsub',
    b: '/brokers/#push',
    about: 'a Pub/Sub push to a Cloud Run function goes to the pushed listeners',
  },
  {
    a: '/serverless-functions/#cold-start',
    b: '/http-server/#lazy-controllers',
    about: 'a @Lazy controller is imported by its first call, not by the cold start',
  },
  {
    a: '/serverless-functions/#cold-start',
    b: '/lazy-loading/#unit',
    about: 'a rarely used part of the service stays out of the cold start',
  },
  {
    a: '/serverless-functions/#cold-start',
    b: '/sql/#connect',
    about: 'a connection opens on its first statement, so a call without the database opens none',
  },
  {
    a: '/serverless-functions/#limits',
    b: '/work-after-the-answer/#defer',
    about:
      'a function hands the platform no waitUntil: deferred work is not kept alive after the answer',
  },
  {
    a: '/serverless-functions/#limits',
    b: '/scheduled-entry-point/#platforms',
    about:
      'timers do not run on a frozen instance; a platform cron hands its tick to scheduledRounds',
  },
  {
    a: '/serverless-functions/#limits',
    b: '/edge-runtimes/#node-only',
    about: 'the function providers run on Node.js; an edge runtime has no HTTP server provider yet',
  },
  {
    a: '/state-machines/#documents',
    b: '/api-docs/#validators',
    about:
      'a state field names its machine (x-leyyo.stateMachine) and the document carries the machine once, with the output of a run',
  },
  {
    a: '/flow-engine/#describe',
    b: '/api-docs/#validators',
    about: 'one DTO gives the editor’s form and the check of the value',
  },
  {
    a: '/cache/#local',
    b: '/local-events/#which',
    about: 'how far news must go: one pod, or the caches of every pod',
  },
  {
    a: '/cache/#local',
    b: '/hub/#start',
    about: 'domain topics heard through the hub, in the broadcast mode',
  },
  {
    a: '/cache/#local',
    b: '/brokers/#connect',
    about: 'the broker that carries a forget to every pod',
  },
  {
    a: '/lifecycle/#process',
    b: '/entity/#stores',
    about: 'an environment a pod must state, and the schema made at start',
  },
  {
    a: '/lifecycle/#process',
    b: '/config/#define',
    about: '`DEPLOY_ENV` and `NODE_ENV` of the common config',
  },
  {
    a: '/delayed-jobs/#which',
    b: '/scheduler/#jobs',
    about: 'jobs on a pattern versus once at a time',
  },
  {
    a: '/delayed-jobs/#which',
    b: '/queues/#scheduling',
    about: 'a short delay on a queue versus a long one in the application’s store',
  },
  {
    a: '/delayed-jobs/#timed-moves',
    b: '/state-machines/#record-timeouts',
    about: 'timeouts of a bound machine as delayed jobs',
  },
  {
    a: '/state-machines/#timeouts',
    b: '/delayed-jobs/#timed-moves',
    about: 'a state’s timeout declared in the machine, run as a delayed job',
  },
  {
    a: '/state-machines/#record-timeouts',
    b: '/delayed-jobs/#records',
    about: 'timeout jobs tied to the state field, skipped with record-moved-on',
  },
  {
    a: '/state-machines/#entity',
    b: '/entity/#events',
    about: 'the moved event written to the outbox in the record’s write',
  },
  {
    a: '/state-machines/#entity',
    b: '/outbox-sagas/#outbox',
    about: 'every move’s event leaves through the outbox',
  },
  {
    a: '/delayed-jobs/#records',
    b: '/entity/#trash',
    about: 'a job skipped when its record is in the trash',
  },
  {
    a: '/state-machines/#record',
    b: '/entity/#define',
    about: 'the revision a machine’s answer is saved with',
  },
  {
    a: '/state-machines/#hooks',
    b: '/outbox-sagas/#outbox',
    about: 'an effect after the save goes into the outbox with the write',
  },
  {
    a: '/state-machines/#flows',
    b: '/outbox-sagas/#saga',
    about: 'a machine moves one record; a saga carries a process over services',
  },
  {
    a: '/state-machines/#hooks',
    b: '/entity/#events',
    about: 'the record event a write leaves for its readers',
  },
  {
    a: '/outbox-sagas/#packages',
    b: '/state-machines/#flows',
    about: 'flow-saga, flow-fsm and flow-engine share flow-mono',
  },
  {
    a: '/entity/#select',
    b: '/http-server/#lists',
    about: 'the paging and filters every list takes, and the fields an entity list sends',
  },
  {
    a: '/entity/#actions',
    b: '/iam/#record-rules',
    about: 'the record rules that decide the actions of each record',
  },
  {
    a: '/entity/#actions',
    b: '/iam/#permissions',
    about:
      'type permissions: an action needs it on the entity type; create and clone come from them',
  },
  {
    a: '/entity/#system-fields',
    b: '/call-context/#call-fields',
    about: 'the kind and source of a writer, read from the call context',
  },
  {
    a: '/refs-and-lookups/#writers',
    b: '/entity/#system-fields',
    about: 'who wrote a record, stored as ids and named when read',
  },
  {
    a: '/refs-and-lookups/#lookup',
    b: '/entity/#select',
    about: 'a cut answer still fills its lookups',
  },
  {
    a: '/data-sources/#names',
    b: '/sql/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/newsql/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/document/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/cache/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/bucket/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/search/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/vector/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/timeseries/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/graphdb/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/widecolumn/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/columnar/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/brokers/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/queues/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/pubsub/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/legacy-systems/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/llm/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/mqtt/#connect',
    about: 'the contract every driver of the area follows',
  },
  {
    a: '/data-sources/#names',
    b: '/providers/#connections',
    about: 'required and optional connections, tried again in the background',
  },
  {
    a: '/data-sources/#names',
    b: '/config/#define',
    about: 'config classes, keys, aliases and fallbacks',
  },
  {
    a: '/package-status/',
    b: '/error-catalog/',
    about: 'the error classes of each package',
  },
  {
    a: '/package-status/',
    b: '/literal-catalog/',
    about: 'the literals of each package',
  },
  {
    a: '/package-status/',
    b: '/environment-keys/',
    about: 'the config sections and keys of each package',
  },
  {
    a: '/package-status/',
    b: '/developer-error-keys/',
    about: 'the developer error keys each package raises',
  },
  {
    a: '/resilience/#retry',
    b: '/remote-client/#retry',
    about: 'the retries of a remote call, and the retry tool they are built on',
  },
  {
    a: '/resilience/#retry',
    b: '/utilities/#remote',
    about: 'a remote service defined once, its calls tried again',
  },
  {
    a: '/resilience/#errors',
    b: '/error-classes/#developer',
    about: 'which error classes are tried again, and the developer errors that never are',
  },
  {
    a: '/llm/#connect',
    b: '/vector/#connect',
    about: 'the embeddings of a model, kept and searched in a vector store',
  },
  {
    a: '/scheduler/#jobs',
    b: '/lifecycle/#hooks',
    about: 'jobs started when the application is ready and drained at shutdown',
  },
  {
    a: '/scheduler/#jobs',
    b: '/overrider/#replace',
    about: 'an overridden job is one job, run once as the overrider under its target’s name',
  },
  {
    a: '/scheduler/#records',
    b: '/records/#collections',
    about: 'runs and controls of the scheduler as system records on the record store',
  },
  {
    a: '/scheduler/#records',
    b: '/locks/#stores',
    about: 'the same record layer under the scheduler and the locks, by name of the record store',
  },
  {
    a: '/scheduler/#stores',
    b: '/locks/#why',
    about:
      'a job that cannot overlap holds a lock while it runs, in the lock store the service attaches',
  },
  {
    a: '/scheduler/#store-clock',
    b: '/webhook-stores/#clock',
    about: 'the clock of the record store, for heartbeats, due times and leases alike',
  },
  {
    a: '/scheduler/#jobs',
    b: '/brokers/#connect',
    about: 'the commands of the remote control, taken from a broker',
  },
  {
    a: '/legacy-systems/#connect',
    b: '/providers/#providers',
    about: 'a legacy connection set up like every connection: named, optional, opened at bootstrap',
  },
  {
    a: '/legacy-systems/#connect',
    b: '/email/#send',
    about: 'mail sent with an e-mail provider, a mailbox read over IMAP',
  },
  {
    a: '/legacy-systems/#connect',
    b: '/health-metrics-traces/#health',
    about: 'the health check and metrics of a legacy connection',
  },
  {
    a: '/legacy-systems/#connect',
    b: '/test-kit/#app',
    about: 'legacy connections in tests, on their memory doubles',
  },
  {
    a: '/templates/#engine',
    b: '/providers/#providers',
    about: 'a template engine attached as a provider',
  },
  {
    a: '/templates/#engine',
    b: '/i18n-by-fqn/#files',
    about: "the texts a template shows, by FQN, in the caller's language",
  },
  {
    a: '/templates/#engine',
    b: '/call-context/#fields',
    about: 'the language of the call a template renders in',
  },
  {
    a: '/text-tools/#slugs',
    b: '/pipes/',
    about: 'the slug and case pipes of DTO fields',
  },
  {
    a: '/text-tools/#slugs',
    b: '/validators/',
    about: 'the slug and case validators of DTO fields',
  },
  {
    a: '/text-tools/#slugs',
    b: '/literal-catalog/',
    about: 'the cases a text can take, as a literal',
  },
  {
    a: '/refs-and-lookups/#ref',
    b: '/entity/#relations',
    about: 'how a relation is stored and shown, in detail',
  },
  {
    a: '/entity/#define',
    b: '/sql/#connect',
    about: 'records a service owns as entities, relational data and reports in SQL of your own',
  },
  {
    a: '/entity/#define',
    b: '/orm/#moving',
    about: 'a project on an ORM moving to the entities, one entity at a time',
  },
  {
    a: '/entity/#events',
    b: '/outbox-sagas/#outbox',
    about:
      'the lifecycle events in the outbox, written for their readers, and the relay to a broker',
  },
  {
    a: '/records/#databases',
    b: '/document/#connect',
    about:
      'the document stores the record stores of MongoDB, Couchbase, Firestore, DynamoDB and Cosmos DB build on',
  },
  {
    a: '/developer-error-keys/',
    b: '/developer-errors/#reading',
    about: 'the page of every key a developer error or warning prints, and how to read one',
  },
  {
    a: '/developer-error-keys/',
    b: '/common-mistakes/',
    about: 'the keys the common mistakes raise, each mistake linking its keys',
  },
  {
    a: '/common-mistakes/',
    b: '/developer-errors/#reading',
    about: 'the refusals and warnings the common mistakes meet, and how to read one',
  },
  {
    a: '/common-mistakes/',
    b: '/test-kit/#vitest',
    about:
      'each mistake proven by a test named by its id, written as the platform writes its tests',
  },
  {
    a: '/call-context/#across',
    b: '/carrying-values/#out',
    about: 'context fields carried to other calls and services',
  },
  {
    a: '/call-context/#fields',
    b: '/reading-headers/#caller',
    about: 'headers that fill context fields',
  },
  {
    a: '/call-context/#follows',
    b: '/logging/#lines',
    about: 'every log line carries its call',
  },
  {
    a: '/call-context/#follows',
    b: '/health-metrics-traces/#traces',
    about: 'the trace of a call',
  },
  {
    a: '/call-context/#fields',
    b: '/handlers/#middleware',
    about: 'enrichers that write into the context',
  },
  {
    a: '/call-context/#rules',
    b: '/personal-data/#context',
    about: 'context fields marked as personal data',
  },
  {
    a: '/carrying-values/#out',
    b: '/remote-client/#client',
    about: 'propagated fields in `baggage` of outgoing requests',
  },
  {
    a: '/carrying-values/#back',
    b: '/logging/#lines',
    about: 'the correlation id on every line',
  },
  {
    a: '/carrying-values/#messages',
    b: '/personal-data/#events',
    about: 'what a message carries',
  },
  {
    a: '/reading-headers/#caller',
    b: '/carrying-values/#caller',
    about: 'values read from headers and passed on',
  },
  {
    a: '/reading-headers/#caller',
    b: '/cookies-sessions-limits/#cookie',
    about: 'the caller middleware',
  },
  {
    a: '/reading-headers/#ip',
    b: '/behind-a-gateway/#trust',
    about: 'addresses and headers forwarded by a gateway',
  },
  {
    a: '/reading-headers/#own',
    b: '/handlers/#middleware',
    about: 'middleware in the pipeline of a call',
  },
  {
    a: '/reading-headers/#query',
    b: '/environment-keys/',
    about: 'the keys of the header middleware',
  },
  {
    a: '/cookies-sessions-limits/#csrf',
    b: '/iam/#schemes',
    about: 'CSRF and origins beside authentication',
  },
  {
    a: '/cookies-sessions-limits/#limit',
    b: '/environment-keys/',
    about: 'the keys of the caller middleware',
  },
  {
    a: '/cookies-sessions-limits/#idempotency-running',
    b: '/locks/#long-work',
    about: 'the lease that holds an idempotent call while it runs',
  },
  {
    a: '/cookies-sessions-limits/#idempotency',
    b: '/payments/#idempotency',
    about:
      'two different keys: one keeps your route from running twice, the other keeps the payment provider from charging twice',
  },
  {
    a: '/cookies-sessions-limits/#idempotency-messages',
    b: '/queues/#retries',
    about: 'a job delivered twice runs once, by the key in its headers or its data',
  },
  {
    a: '/cookies-sessions-limits/#idempotency-messages',
    b: '/brokers/#lease',
    about: 'a message that comes again after its handler ended is not handled twice',
  },
  {
    a: '/graphql/#field-rules',
    b: '/personal-data/#response',
    about: 'a secret field is in no GraphQL type; personal data is sent as on HTTP',
  },
  {
    a: '/cookies-sessions-limits/#idempotency-store',
    b: '/records/#collections',
    about: 'the kept answers of idempotent routes as system records on the record store',
  },
  {
    a: '/cookies-sessions-limits/#store-records',
    b: '/records/#collections',
    about: 'sessions as system records on the record store, the table `leyyo_caller_sessions`',
  },
  {
    a: '/cookies-sessions-limits/#store-own',
    b: '/test-kit/#shared-suites',
    about: '`sessionStoreSuite`, the shared tests of a session store',
  },
  {
    a: '/cookies-sessions-limits/#limit-callers',
    b: '/reading-headers/#ip',
    about: 'the address a rate limit counts by, and how IPv6 and IPv4 inside IPv6 are counted',
  },
  {
    a: '/iam/#jwt',
    b: '/queues/#workers',
    about: 'a worker under @Authenticate is checked with the token in the job’s headers',
  },
  {
    a: '/iam/#jwt',
    b: '/handlers/#middleware',
    about: 'checks are middleware',
  },
  {
    a: '/iam/#fields',
    b: '/personal-data/#response',
    about: 'fields only some may see',
  },
  {
    a: '/iam/#fields',
    b: '/dtos/#views',
    about: 'a view of a DTO per caller',
  },
  {
    a: '/behind-a-gateway/#header',
    b: '/http-server/#lists',
    about: 'the server behind a gateway',
  },
  {
    a: '/dependency-injection/#keys',
    b: '/overrider/#replace',
    about: 'replacing an injectable',
  },
  {
    a: '/dependency-injection/#scopes',
    b: '/lazy-loading/#unit',
    about: 'injectables loaded on demand',
  },
  {
    a: '/dependency-injection/#keys',
    b: '/providers/#providers',
    about: 'providers are attached, injectables injected',
  },
  {
    a: '/dependency-injection/#keys',
    b: '/test-kit/#app',
    about: 'providers replaced in a test',
  },
  {
    a: '/dependency-injection/#mistakes',
    b: '/lifecycle/#hooks',
    about: 'what is checked at the start',
  },
  {
    a: '/decorator-utilities/#define',
    b: '/stereotypes/#roles',
    about: 'decorators that give a class its role',
  },
  {
    a: '/decorator-utilities/#define',
    b: '/business-rules/#validator',
    about: 'decorators of fields',
  },
  {
    a: '/stereotypes/#fqn',
    b: '/editor/#fqn',
    about: 'FQNs checked in the editor',
  },
  {
    a: '/stereotypes/#roles',
    b: '/validators/',
    about: 'the validator stereotype',
  },
  { a: '/stereotypes/#roles', b: '/pipes/', about: 'the pipe stereotype' },
  { a: '/dtos/#views', b: '/types/#generics', about: 'the types of DTO fields' },
  { a: '/dtos/#extra', b: '/business-rules/#class', about: 'rules of a whole object' },
  {
    a: '/dtos/#views',
    b: '/http-server/#lists',
    about: 'the input and output of a route',
  },
  { a: '/business-rules/#validator', b: '/validators/', about: 'every validator' },
  { a: '/business-rules/#pipe', b: '/pipes/', about: 'every pipe' },
  { a: '/asserts/#chain', b: '/validators/', about: 'every validator, each a step of a chain' },
  { a: '/asserts/#types', b: '/dtos/#basics', about: 'the DTO an assert checks a value against' },
  { a: '/asserts/#chain', b: '/business-rules/#outside', about: 'a rule used outside a DTO' },
  {
    a: '/business-rules/#taken-values',
    b: '/sql/#errors',
    about: 'a taken key names its fields',
  },
  {
    a: '/business-rules/#taken-values',
    b: '/document/#indexes',
    about: 'a broken unique index names its fields',
  },
  {
    a: '/business-rules/#taken-values',
    b: '/orm/#errors',
    about: 'a taken key through any ORM',
  },
  {
    a: '/business-rules/#taken-values',
    b: '/entity/#unique',
    about: 'unique fields of an entity',
  },
  {
    a: '/business-rules/#taken-values',
    b: '/error-classes/#define',
    about: 'the error of a field, one class for the kind',
  },
  {
    a: '/business-rules/#format',
    b: '/types/#expressions',
    about: 'a format is a type of its own',
  },
  { a: '/types/#unions', b: '/literals/#use', about: 'literals used as types' },
  {
    a: '/literals/#define',
    b: '/literal-catalog/',
    about: 'every literal of the platform',
  },
  {
    a: '/literals/#define',
    b: '/editor/#context',
    about: 'literals named in context schemas',
  },
  {
    a: '/error-classes/#define',
    b: '/error-catalog/',
    about: 'every error class of the platform',
  },
  {
    a: '/error-classes/#developer',
    b: '/logging/#warnings',
    about: 'developer errors and warnings',
  },
  {
    a: '/error-classes/#services',
    b: '/remote-client/#client',
    about: 'errors that come back as their class',
  },
  {
    a: '/error-classes/#services',
    b: '/server-and-remote/#one-contract',
    about: 'one error class at both ends',
  },
  {
    a: '/error-classes/#define',
    b: '/test-kit/#app',
    about: 'failures checked by their class',
  },
  {
    a: '/error-classes/#wrap',
    b: '/providers/#network',
    about: 'network errors of a driver',
  },
  {
    a: '/error-classes/#texts',
    b: '/personal-data/#errors',
    about: 'what an error answer leaves out',
  },
  {
    a: '/error-catalog/',
    b: '/personal-data/#errors',
    about: 'what an error sends masked',
  },
  {
    a: '/logging/#masked',
    b: '/personal-data/#log',
    about: 'what a log line masks',
  },
  {
    a: '/logging/#writers',
    b: '/providers/#providers',
    about: 'log writers and schemas are providers',
  },
  {
    a: '/logging/#ecs',
    b: '/health-metrics-traces/#traces',
    about: 'trace ids on log lines',
  },
  {
    a: '/logging/#levels',
    b: '/hub/#change',
    about: 'levels set over the air',
  },
  {
    a: '/logging/#writers',
    b: '/environment-keys/',
    about: 'the `LOG_*` variables',
  },
  {
    a: '/lifecycle/#tasks',
    b: '/providers/#connections',
    about: 'connections opened at start or on first use, closed at stop',
  },
  {
    a: '/lifecycle/#failures',
    b: '/health-metrics-traces/#health',
    about: 'readiness while starting and stopping',
  },
  {
    a: '/providers/#connections',
    b: '/health-metrics-traces/#health',
    about: 'connections in the readiness report',
  },
  {
    a: '/providers/#transport-exceptions',
    b: '/health-metrics-traces/#kubernetes',
    about: 'a remote Collector over `https://`, and the exceptions the health output lists',
  },
  {
    a: '/providers/#transport-exceptions',
    b: '/iam/#jwt',
    about: 'the key set of the JWT verification takes no exception: `https://` or loopback',
  },
  {
    a: '/providers/#transport',
    b: '/remote-client/#limits',
    about: 'an `http://` address off loopback is refused when the client is made',
  },
  {
    a: '/providers/#transport',
    b: '/grpc/#tls',
    about: 'a gRPC client off loopback needs TLS',
  },
  {
    a: '/providers/#transport-exceptions',
    b: '/grpc/#tls',
    about: 'plaintext gRPC behind a mesh, stated once for the deployment',
  },
  {
    a: '/providers/#transport',
    b: '/data-sources/#choosing',
    about: 'off loopback every driver connects with verified TLS',
  },
  {
    a: '/providers/#transport',
    b: '/sql/#named',
    about: 'the PostgreSQL driver checks the host pg really reaches',
  },
  {
    a: '/providers/#transport-exceptions',
    b: '/queues/#drivers',
    about: 'an exception stated on a pg-boss queue goes to its PostgreSQL connection',
  },
  {
    a: '/providers/#transport-exceptions',
    b: '/pubsub/#drivers',
    about: 'an exception stated on a PostgreSQL pub/sub connection goes to its pool',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/queues/#retries',
    about: 'the failed jobs of a queue, read and tried again from an isolated worker',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/queues/#lazy-workers',
    about: 'a `@Lazy() @Isolated()` worker runs each job in a worker thread of its own',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/mqtt/#lazy-subscribers',
    about: 'a `@Lazy() @Isolated()` subscriber handles each message in a worker thread of its own',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/brokers/#lazy-listeners',
    about: 'a `@Lazy() @Isolated()` listener runs each message in a worker thread of its own',
  },
  {
    a: '/isolated-workers/#relay',
    b: '/pubsub/#lazy-subscribers',
    about:
      'a `@Lazy() @Isolated()` pub/sub subscriber handles each message in a worker thread of its own',
  },
  {
    a: '/isolated-workers/#logs',
    b: '/mqtt/#lazy-subscribers',
    about: 'the topic of a message stays masked in the lines of a worker',
  },
  {
    a: '/providers/#providers',
    b: '/remote-client/#client',
    about: 'the HTTP client provider',
  },
  {
    a: '/providers/#providers',
    b: '/http-server/#lists',
    about: 'the HTTP server provider',
  },
  {
    a: '/hub/#change',
    b: '/settings/#changes',
    about: 'settings changed from the hub',
  },
  {
    a: '/hub/#signatures',
    b: '/iam/#schemes',
    about: 'signed hub messages',
  },
  {
    a: '/config/#define',
    b: '/settings/#define',
    about: 'values from the environment, and tuning values while running',
  },
  {
    a: '/config/#sources',
    b: '/environment-keys/',
    about: 'every environment key',
  },
  {
    a: '/config/#sources',
    b: '/test-kit/#app',
    about: 'the config of a test',
  },
  {
    a: '/config/#mistakes',
    b: '/editor/#env',
    about: 'missing keys shown in the editor',
  },
  {
    a: '/config/#secrets',
    b: '/personal-data/#log',
    about: 'secrets never logged',
  },
  {
    a: '/settings/#define',
    b: '/environment-keys/',
    about: 'every settings class',
  },
  { a: '/handlers/#route', b: '/http-server/#lists', about: 'routes are handlers' },
  {
    a: '/handlers/#time',
    b: '/remote-client/#contract',
    about: 'time limits of a route',
  },
  {
    a: '/http-server/#lists',
    b: '/server-and-remote/#one-contract',
    about: 'the controller of a contract',
  },
  {
    a: '/remote-client/#contract',
    b: '/server-and-remote/#one-contract',
    about: 'the client of a contract',
  },
  {
    a: '/http-server/#files',
    b: '/remote-client/#contract',
    about: 'a file sent by the typed client',
  },
  {
    a: '/test-kit/#app',
    b: '/server-and-remote/#one-contract',
    about: 'a remote sent to the application’s own server',
  },
  {
    a: '/personal-data/#openapi',
    b: '/http-server/#versions',
    about: 'the OpenAPI document of the routes',
  },
  {
    a: '/providers/#native',
    b: '/remote-client/#client',
    about: 'the HTTP client on the technology picked',
  },
  {
    a: '/providers/#refused',
    b: '/dependency-injection/#mistakes',
    about: 'mistakes stopped at the line that made them',
  },
  {
    a: '/providers/#own-area',
    b: '/logging/#own-writer',
    about: 'a log writer is a provider of an area',
  },
  {
    a: '/providers/#own-connection',
    b: '/health-metrics-traces/#health',
    about: 'the users of a connection in the readiness report',
  },
  {
    a: '/hub/#watched',
    b: '/error-classes/#services',
    about: 'errors as they leave the service',
  },
  {
    a: '/hub/#transports',
    b: '/remote-client/#client',
    about: 'the HTTP transport of the hub',
  },
  {
    a: '/hub/#own-area',
    b: '/providers/#own-area',
    about: 'an area of the hub and an area of providers',
  },
  {
    a: '/lifecycle/#failed-start',
    b: '/providers/#connections',
    about: 'a required connection that does not open fails the start',
  },
  {
    a: '/lifecycle/#extensions',
    b: '/decorator-utilities/#define',
    about: 'a decorator of your own, found at start',
  },
  {
    a: '/lifecycle/#order',
    b: '/http-server/#lists',
    about: 'routes added before the server listens',
  },
  {
    a: '/literals/#checks',
    b: '/error-classes/#define',
    about: 'an error told apart by its class',
  },
  {
    a: '/literals/#texts',
    b: '/error-classes/#texts',
    about: 'texts in the language files',
  },
  {
    a: '/literals/#enum',
    b: '/types/#expressions',
    about: 'a type named by its FQN',
  },
  {
    a: '/server-and-remote/#versions',
    b: '/http-server/#versions',
    about: 'versions by media type',
  },
  {
    a: '/server-and-remote/#limits',
    b: '/handlers/#time',
    about: 'the time limit of a handler',
  },
  {
    a: '/server-and-remote/#limits',
    b: '/remote-client/#client',
    about: 'a call that times out',
  },
  {
    a: '/server-and-remote/#types-package',
    b: '/error-classes/#services',
    about: 'errors known at both ends',
  },
  {
    a: '/remote-client/#retry',
    b: '/providers/#network',
    about: 'what counts as a server that can not be reached',
  },
  {
    a: '/remote-client/#limits',
    b: '/iam/#jwt',
    about: 'the token never reaches another host',
  },
  {
    a: '/remote-client/#own-provider',
    b: '/providers/#own-area',
    about: 'a provider of an area',
  },
  {
    a: '/http-server/#route-checks',
    b: '/iam/#permissions',
    about: '`@Public` and routes without security',
  },
  {
    a: '/http-server/#error-answers',
    b: '/error-classes/#texts',
    about: 'the message in the caller’s language',
  },
  {
    a: '/http-server/#add-route',
    b: '/lifecycle/#order',
    about: 'a route added before the server listens',
  },
  {
    a: '/settings/#audit',
    b: '/hub/#change',
    about: 'the config area of the hub declares the schema',
  },
  {
    a: '/settings/#remote',
    b: '/lifecycle/#hooks',
    about: 'loaded at the bootstrap stage',
  },
  {
    a: '/settings/#in-a-service',
    b: '/dependency-injection/#scopes',
    about: 'a service lives long; a setting is read where it is used',
  },
  {
    a: '/dtos/#basics',
    b: '/http-server/#lists',
    about: 'a DTO as the input and output of a route',
  },
  {
    a: '/dtos/#basics',
    b: '/literals/#use',
    about: 'a literal as the type of a field',
  },
  {
    a: '/dtos/#reflection',
    b: '/types/#generics',
    about: 'the types of the fields',
  },
  {
    a: '/test-kit/#calls',
    b: '/logging/#masked',
    about: 'what a log line masks',
  },
  {
    a: '/test-kit/#fake-server',
    b: '/remote-client/#third-party',
    about: 'a client of a third party',
  },
  {
    a: '/test-kit/#shared-suites',
    b: '/remote-client/#own-provider',
    about: 'the shared tests of a provider',
  },
  {
    a: '/decorator-utilities/#rules-of-use',
    b: '/lifecycle/#hooks',
    about: 'checked at the lock stage',
  },
  {
    a: '/decorator-utilities/#own-work',
    b: '/handlers/#middleware',
    about: 'middleware are decorators that do work in a call',
  },
  {
    a: '/types/#own-type',
    b: '/personal-data/#log',
    about: 'a type that masks its values',
  },
  {
    a: '/types/#checks',
    b: '/editor/#context',
    about: 'unknown type names warned in the editor',
  },
  {
    a: '/health-metrics-traces/#kubernetes',
    b: '/lifecycle/#shutdown',
    about: 'probes and the shutdown in Kubernetes',
  },
  {
    a: '/health-metrics-traces/#access',
    b: '/config/#secrets',
    about: 'the metrics token is a secret',
  },
  {
    a: '/editor/#contracts',
    b: '/server-and-remote/#one-contract',
    about: 'a controller and its contract',
  },
  {
    a: '/editor/#areas',
    b: '/error-classes/#texts',
    about: 'the texts of errors',
  },
  {
    a: '/stereotypes/#own-stereotype',
    b: '/decorator-utilities/#own-work',
    about: 'a decorator that gives a role',
  },
  {
    a: '/stereotypes/#manifest',
    b: '/error-catalog/',
    about: 'a catalog built from the manifests',
  },
  {
    a: '/error-classes/#groups',
    b: '/logging/#ecs',
    about: 'the group in a log line',
  },
  {
    a: '/error-classes/#multiple',
    b: '/dtos/#basics',
    about: 'every problem of an input, collected',
  },
  {
    a: '/handlers/#transport',
    b: '/decorator-utilities/#rules-of-use',
    about: 'contexts a decorator takes part in',
  },
  {
    a: '/handlers/#transport',
    b: '/http-server/#add-route',
    about: 'a route without a contract',
  },
  {
    a: '/config/#mounted-secrets',
    b: '/health-metrics-traces/#kubernetes',
    about: 'what a pod is given in Kubernetes',
  },
  {
    a: '/cloud/#drivers',
    b: '/email/#clouds',
    about: 'the e-mail drivers of the clouds',
  },
  {
    a: '/cloud/#drivers',
    b: '/sms/#providers',
    about: 'the SMS drivers of the clouds',
  },
  {
    a: '/cloud/#fields',
    b: '/environment-keys/',
    about: 'every key the drivers read',
  },
  {
    a: '/payments/#errors',
    b: '/error-classes/#everywhere',
    about: 'the errors of a driver, as every caller gets them',
  },
  {
    a: '/payments/#money',
    b: '/standards/',
    about: 'ISO 4217 and PCI DSS among the standards the code follows',
  },
  {
    a: '/sms/#send',
    b: '/email/#send',
    about: 'the same shape of area, another channel',
  },
  {
    a: '/chat/#send',
    b: '/sms/#send',
    about: 'the same shape of area, messages on messaging applications instead of SMS',
  },
  {
    a: '/chat/#send',
    b: '/email/#send',
    about: 'the same shape of area, messages on messaging applications instead of e-mail',
  },
  {
    a: '/chat/#codes',
    b: '/sms/#verify',
    about:
      'one-time codes: as a content of their own on chat, through the verification APIs by SMS',
  },
  {
    a: '/chat/#reports',
    b: '/sms/#reports',
    about: 'delivery reports signed by the provider and checked before the handler',
  },
  {
    a: '/chat/#testing',
    b: '/sms/#notifications',
    about: 'a channel of the notifications of `@leyyo/entity`',
  },
  {
    a: '/sms/#errors',
    b: '/error-classes/#everywhere',
    about: 'the errors of a driver, as every caller gets them',
  },
  {
    a: '/email/#errors',
    b: '/error-classes/#everywhere',
    about: 'the errors of a driver, as every caller gets them',
  },
  {
    a: '/email/#operations',
    b: '/providers/#connections',
    about: 'a connection the application can run without',
  },
  {
    a: '/email/#send',
    b: '/queues/#connect',
    about: 'a send that should be tried again goes through a queue',
  },
  {
    a: '/error-classes/#everywhere',
    b: '/api-docs/#errors',
    about: 'the errors of a route in the OpenAPI document',
  },
  {
    a: '/error-classes/#changing-answer',
    b: '/http-server/#error-answers',
    about: 'the filters of the HTTP answer, running',
  },
  {
    a: '/error-classes/#logged',
    b: '/logging/#lines',
    about: 'one line per event, the error in it',
  },
  {
    a: '/error-classes/#logged',
    b: '/logging/#ecs',
    about: 'the error fields of ECS',
  },
  {
    a: '/error-classes/#watching',
    b: '/hub/#watched',
    about: 'the central application turns a watch on',
  },
  {
    a: '/error-classes/#hidden',
    b: '/developer-errors/#answered',
    about: 'a developer error answers `leyyo.core.InternalError` too',
  },
  {
    a: '/i18n-by-fqn/#errors',
    b: '/error-classes/#texts',
    about: 'the text of an error in the caller’s language',
  },
  {
    a: '/i18n-by-fqn/#stereotypes',
    b: '/literals/#texts',
    about: 'a text per value of a literal',
  },
  {
    a: '/i18n-by-fqn/#checks',
    b: '/manifest/#checks',
    about: 'a missing text found from the manifest',
  },
  {
    a: '/i18n-by-fqn/#layers',
    b: '/settings/#changes',
    about: 'changed while running, without a deploy',
  },
  {
    a: '/api-docs/#openapi',
    b: '/http-server/#answers',
    about: 'the statuses the server answers are the ones the document writes',
  },
  {
    a: '/api-docs/#errors',
    b: '/http-server/#error-answers',
    about: 'the error body of every answer',
  },
  {
    a: '/api-docs/#generics',
    b: '/http-server/#lists',
    about: 'the list answer of the platform',
  },
  {
    a: '/api-docs/#asyncapi',
    b: '/brokers/#connect',
    about: 'the producers and listeners it documents',
  },
  {
    a: '/api-docs/#validators',
    b: '/validators/',
    about: 'a rule written once, read by the server and the document',
  },
  {
    a: '/standards/',
    b: '/cookies-sessions-limits/#limit',
    about: 'the RateLimit headers of the IETF draft, and the Fetch Metadata guard of CSRF',
  },
  {
    a: '/standards/',
    b: '/reading-headers/#agent',
    about: 'the browser and device from User-Agent Client Hints',
  },
  {
    a: '/standards/',
    b: '/editor/#areas',
    about: 'the editor shows the @see of a declaration on hover',
  },
  {
    a: '/manifest/#readers',
    b: '/error-catalog/',
    about: 'the catalogs are built from the manifests',
  },
  {
    a: '/manifest/#checks',
    b: '/error-classes/#texts',
    about: 'a text for every error, checked across the files',
  },
  {
    a: '/manifest/#static',
    b: '/editor/#areas',
    about: 'read from the sources, never run',
  },
  {
    a: '/outbox-sagas/#relay',
    b: '/brokers/#connect',
    about: 'where the relay publishes',
  },
  {
    a: '/outbox-sagas/#outbox-failures',
    b: '/brokers/#retries',
    about: 'tried again with backoff, then set aside',
  },
  {
    a: '/outbox-sagas/#retries',
    b: '/queues/#retries',
    about: 'tries counted with the work',
  },
  {
    a: '/outbox-sagas/#recovery',
    b: '/lifecycle/#hooks',
    about: 'from the ready stage to the drain',
  },
  {
    a: '/outbox-sagas/#relay',
    b: '/settings/#changes',
    about: 'settings read at every round',
  },
  {
    a: '/outbox-sagas/#outbox',
    b: '/local-events/#which',
    about: 'what must not be lost, and what may be',
  },
  {
    a: '/local-events/#which',
    b: '/brokers/#connect',
    about: 'work that must not be lost goes through a broker',
  },
  {
    a: '/local-events/#which',
    b: '/pubsub/#when',
    about: 'how far the news must go',
  },
  {
    a: '/local-events/#which',
    b: '/hub/#transports',
    about: 'the hub hands its news down as local events',
  },
  {
    a: '/local-events/#listeners',
    b: '/lifecycle/#hooks',
    about: 'what the lifecycle attaches and removes',
  },
  {
    a: '/local-events/#context',
    b: '/call-context/#follows',
    about: 'the context follows the call',
  },
  {
    a: '/local-events/#failures',
    b: '/pubsub/#at-most-once',
    about: 'a failure logged, the rest goes on',
  },
  {
    a: '/mqtt/#connect',
    b: '/pubsub/#connect',
    about: 'topics and patterns, every listener reached',
  },
  {
    a: '/mqtt/#subscribers',
    b: '/brokers/#listeners',
    about: 'declared handlers and senders, checked like routes',
  },
  {
    a: '/mqtt/#retained',
    b: '/brokers/#groups',
    about: 'shared subscriptions and groups',
  },
  {
    a: '/mqtt/#timeouts',
    b: '/pubsub/#slow',
    about: 'bounds that keep a flood from filling the memory',
  },
  {
    a: '/mqtt/#checks',
    b: '/pubsub/#checks',
    about: 'names and data versions of messages',
  },
  {
    a: '/mqtt/#errors',
    b: '/queues/#errors',
    about: 'the errors of a connection, by class',
  },
  {
    a: '/mqtt/#own-driver',
    b: '/queues/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/queues/#connect',
    b: '/brokers/#groups',
    about: 'one worker of every pod takes the work',
  },
  {
    a: '/queues/#workers',
    b: '/brokers/#listeners',
    about: 'declared handlers and senders, checked like routes',
  },
  {
    a: '/queues/#retries',
    b: '/brokers/#retries',
    about: 'tries again, and what is left at the end',
  },
  {
    a: '/queues/#timeouts',
    b: '/pubsub/#timeouts',
    about: 'a handler that takes too long',
  },
  {
    a: '/queues/#drivers',
    b: '/cache/#named',
    about: 'a Redis that keeps its data, and the cache Redis',
  },
  {
    a: '/queues/#errors',
    b: '/pubsub/#errors',
    about: 'the errors of a connection, by class',
  },
  {
    a: '/queues/#own-driver',
    b: '/pubsub/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/pubsub/#when',
    b: '/brokers/#connect',
    about: 'news for every listener, or work that must not be lost',
  },
  {
    a: '/pubsub/#subscribers',
    b: '/brokers/#listeners',
    about: 'declared handlers and senders, checked like routes',
  },
  {
    a: '/pubsub/#subscribers',
    b: '/cache/#connect',
    about: 'a cache, and the news that drops its entries',
  },
  {
    a: '/pubsub/#timeouts',
    b: '/brokers/#timeouts',
    about: 'a handler that takes too long',
  },
  {
    a: '/pubsub/#checks',
    b: '/brokers/#versions',
    about: 'names and data versions of messages',
  },
  {
    a: '/pubsub/#errors',
    b: '/brokers/#errors',
    about: 'the errors of a connection, by class',
  },
  {
    a: '/pubsub/#own-driver',
    b: '/brokers/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/brokers/#connect',
    b: '/call-context/#across',
    about: 'one correlation id across services',
  },
  {
    a: '/brokers/#listeners',
    b: '/handlers/#transport',
    about: 'a handler pipeline for every transport',
  },
  {
    a: '/brokers/#retries',
    b: '/remote-client/#retry',
    about: 'tries again with a growing wait',
  },
  {
    a: '/brokers/#timeouts',
    b: '/handlers/#time',
    about: 'how long a handler may take',
  },
  {
    a: '/brokers/#hooks',
    b: '/hub/#transports',
    about: 'the hub over a broker',
  },
  {
    a: '/brokers/#errors',
    b: '/timeseries/#errors',
    about: 'the errors of a connection, by class',
  },
  {
    a: '/brokers/#drivers',
    b: '/bucket/#vendors',
    about: 'cloud credentials of cloud-mono',
  },
  {
    a: '/brokers/#own-driver',
    b: '/timeseries/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/edge-runtimes/#migration-steps',
    b: '/migrate/#files',
    about: 'migration steps read from a bundle or a source of your own, with the same checksums',
  },
  {
    a: '/migrate/#connect',
    b: '/sql/#connect',
    about: 'the tables a SQL connection works on',
  },
  {
    a: '/migrate/#areas',
    b: '/document/#indexes',
    about: 'collections and indexes made by migrations',
  },
  {
    a: '/migrate/#one-pod',
    b: '/search/#records',
    about: 'leases kept in the data source itself',
  },
  {
    a: '/migrate/#one-pod',
    b: '/graphdb/#records',
    about: 'the lease of the migrations',
  },
  {
    a: '/migrate/#running',
    b: '/lifecycle/#tasks',
    about: 'what runs at the start, and in which order',
  },
  {
    a: '/migrate/#files',
    b: '/columnar/#drivers',
    about: 'SQL files in the database’s own dialect',
  },
  {
    a: '/orm/#connect',
    b: '/sql/#connect',
    about: 'the settings and limits of a SQL driver',
  },
  {
    a: '/orm/#fields',
    b: '/dtos/#basics',
    about: 'one class: the DTO, the validators and the entity',
  },
  {
    a: '/orm/#drizzle',
    b: '/sql/#named',
    about: 'a connection shared by name and parameters',
  },
  {
    a: '/orm/#lookups-search',
    b: '/search/#connect',
    about: 'the search engine an adapter writes into',
  },
  {
    a: '/orm/#errors',
    b: '/sql/#errors',
    about: 'the errors of a database, by class',
  },
  {
    a: '/orm/#others',
    b: '/document/#connect',
    about: 'Mongoose on a store of the document area',
  },
  {
    a: '/newsql/#connect',
    b: '/sql/#connect',
    about: 'a NewSQL connection is a SQL connection',
  },
  {
    a: '/newsql/#retries',
    b: '/sql/#transactions',
    about: 'transactions, and the conflicts that run them again',
  },
  {
    a: '/newsql/#errors',
    b: '/sql/#errors',
    about: 'the errors of a database, by class',
  },
  {
    a: '/newsql/#timeouts',
    b: '/columnar/#timeouts',
    about: 'statements stopped on the server',
  },
  {
    a: '/newsql/#own-driver',
    b: '/sql/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/graphdb/#connect',
    b: '/document/#connect',
    about: 'records, and the links between them',
  },
  {
    a: '/graphdb/#queries',
    b: '/columnar/#drivers',
    about: 'each database keeps its own language',
  },
  {
    a: '/graphdb/#transactions',
    b: '/document/#transactions',
    about: 'all writes or none',
  },
  {
    a: '/graphdb/#constraints',
    b: '/document/#indexes',
    about: 'unique constraints made by migrations',
  },
  {
    a: '/graphdb/#records',
    b: '/timeseries/#records',
    about: 'leases kept in the data source itself',
  },
  {
    a: '/graphdb/#errors',
    b: '/timeseries/#errors',
    about: 'the errors of a data source, by class',
  },
  {
    a: '/graphdb/#timeouts',
    b: '/remote-client/#client',
    about: 'requests sent through the http-client area',
  },
  {
    a: '/graphdb/#own-driver',
    b: '/timeseries/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/timeseries/#connect',
    b: '/widecolumn/#connect',
    about: 'many writes a second, read by key or by time',
  },
  {
    a: '/timeseries/#buckets',
    b: '/columnar/#connect',
    about: 'aggregates over many rows',
  },
  {
    a: '/timeseries/#large',
    b: '/widecolumn/#checks',
    about: 'reads bounded by a limit',
  },
  {
    a: '/timeseries/#records',
    b: '/widecolumn/#conditional',
    about: 'locks and leases in the data source itself',
  },
  {
    a: '/timeseries/#errors',
    b: '/widecolumn/#errors',
    about: 'the errors of a data source, by class',
  },
  {
    a: '/timeseries/#inject',
    b: '/widecolumn/#inject',
    about: 'a connection injected by name',
  },
  {
    a: '/timeseries/#drivers',
    b: '/widecolumn/#drivers',
    about: 'the drivers, and migrations under a lease',
  },
  {
    a: '/timeseries/#own-driver',
    b: '/widecolumn/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/widecolumn/#connect',
    b: '/document/#connect',
    about: 'records by key, in two shapes',
  },
  {
    a: '/widecolumn/#row-keys',
    b: '/columnar/#connect',
    about: 'rows read by key, and rows read by column',
  },
  {
    a: '/widecolumn/#conditional',
    b: '/columnar/#records',
    about: 'locks and leases in the data source itself',
  },
  {
    a: '/widecolumn/#errors',
    b: '/columnar/#errors',
    about: 'the errors of a data source, by class',
  },
  {
    a: '/widecolumn/#inject',
    b: '/columnar/#inject',
    about: 'a connection injected by name',
  },
  {
    a: '/widecolumn/#drivers',
    b: '/columnar/#drivers',
    about: 'the drivers, and migrations under a lease',
  },
  {
    a: '/widecolumn/#own-driver',
    b: '/columnar/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/columnar/#connect',
    b: '/sql/#connect',
    about: 'the database of the records and the database of the reports',
  },
  {
    a: '/columnar/#params',
    b: '/sql/#connect',
    about: 'values as parameters, never pasted into a statement',
  },
  {
    a: '/columnar/#records',
    b: '/vector/#markers',
    about: 'leases kept in the data source itself',
  },
  {
    a: '/columnar/#timeouts',
    b: '/cache/#errors',
    about: 'calls bounded in time',
  },
  {
    a: '/columnar/#errors',
    b: '/vector/#errors',
    about: 'the errors of a data source, by class',
  },
  {
    a: '/columnar/#inject',
    b: '/vector/#inject',
    about: 'a connection injected by name',
  },
  {
    a: '/columnar/#drivers',
    b: '/vector/#drivers',
    about: 'the drivers, and migrations under a lease',
  },
  {
    a: '/columnar/#own-driver',
    b: '/vector/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/vector/#connect',
    b: '/search/#connect',
    about: 'a data source set up in main.ts, the same on every driver',
  },
  {
    a: '/vector/#filters',
    b: '/search/#filters',
    about: 'filters on the fields a collection or an index declares',
  },
  {
    a: '/vector/#markers',
    b: '/search/#records',
    about: 'leases kept in the data source itself',
  },
  {
    a: '/vector/#sqlite',
    b: '/sql/#connect',
    about: 'SQLite in the process',
  },
  {
    a: '/vector/#errors',
    b: '/search/#errors',
    about: 'the errors of a data source, by class',
  },
  {
    a: '/vector/#inject',
    b: '/search/#inject',
    about: 'a connection injected by name',
  },
  {
    a: '/vector/#drivers',
    b: '/search/#drivers',
    about: 'drivers on a database the service has, and migrations under a lease',
  },
  {
    a: '/vector/#own-driver',
    b: '/search/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/search/#connect',
    b: '/bucket/#connect',
    about: 'a data source set up in main.ts, the same on every driver',
  },
  {
    a: '/search/#filters',
    b: '/http-server/#lists',
    about: 'the filters, sorts and pages of a list endpoint',
  },
  {
    a: '/search/#filters',
    b: '/document/#queries',
    about: 'one set of operators on every data source',
  },
  {
    a: '/document/#queries',
    b: '/entity/#lists',
    about: 'a regular expression from a caller stays in the same linear subset',
  },
  {
    a: '/search/#records',
    b: '/cache/#revisions',
    about: 'writes that only one writer wins',
  },
  {
    a: '/search/#errors',
    b: '/bucket/#errors',
    about: 'the errors of a data source, by class',
  },
  {
    a: '/search/#inject',
    b: '/bucket/#inject',
    about: 'a connection injected by name',
  },
  {
    a: '/search/#operations',
    b: '/health-metrics-traces/#metrics',
    about: 'the operations of an engine, measured',
  },
  {
    a: '/search/#own-driver',
    b: '/bucket/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/bucket/#connect',
    b: '/cache/#connect',
    about: 'a data source set up in main.ts, the same on every driver',
  },
  {
    a: '/bucket/#links',
    b: '/personal-data/#response',
    about: 'what leaves the service, and what never does',
  },
  {
    a: '/bucket/#inject',
    b: '/dependency-injection/#keys',
    about: 'a connection injected by name',
  },
  {
    a: '/bucket/#errors',
    b: '/document/#errors',
    about: 'the errors of a data source, by class',
  },
  {
    a: '/bucket/#errors',
    b: '/providers/#connections',
    about: 'required and optional connections',
  },
  {
    a: '/bucket/#operations',
    b: '/health-metrics-traces/#metrics',
    about: 'the operations of a storage, measured',
  },
  {
    a: '/bucket/#own-driver',
    b: '/cache/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/cache/#connect',
    b: '/document/#connect',
    about: 'a data source set up in main.ts, the same on every driver',
  },
  {
    a: '/cache/#cacheable',
    b: '/call-context/#rules',
    about: 'context fields a cached answer depends on',
  },
  {
    a: '/cache/#errors',
    b: '/document/#errors',
    about: 'the errors of a data source, by class',
  },
  {
    a: '/cache/#errors',
    b: '/providers/#connections',
    about: 'required and optional connections',
  },
  {
    a: '/cache/#operations',
    b: '/health-metrics-traces/#metrics',
    about: 'the requests of a cache, measured',
  },
  {
    a: '/cache/#own-driver',
    b: '/test-kit/#shared-suites',
    about: 'the shared suite every driver passes',
  },
  {
    a: '/cache/#own-driver',
    b: '/document/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/document/#connect',
    b: '/sql/#connect',
    about: 'a data source set up in main.ts, the same on every driver',
  },
  {
    a: '/document/#transactions',
    b: '/sql/#transactions',
    about: 'all writes or none',
  },
  {
    a: '/document/#errors',
    b: '/sql/#errors',
    about: 'the errors of a database, by class',
  },
  {
    a: '/document/#errors',
    b: '/providers/#connections',
    about: 'required and optional connections',
  },
  {
    a: '/document/#own-driver',
    b: '/test-kit/#shared-suites',
    about: 'the shared suite every driver passes',
  },
  {
    a: '/document/#own-driver',
    b: '/sql/#own-driver',
    about: 'a driver of your own',
  },
  {
    a: '/sql/#connect',
    b: '/dependency-injection/#keys',
    about: 'a connection injected by name',
  },
  {
    a: '/sql/#named',
    b: '/config/#copies',
    about: 'a copy of the driver’s config per name',
  },
  {
    a: '/sql/#transactions',
    b: '/error-classes/#define',
    about: 'an error of the work rolls it back',
  },
  {
    a: '/sql/#errors',
    b: '/error-classes/#wrap',
    about: 'an error of a library, wrapped',
  },
  {
    a: '/sql/#operations',
    b: '/providers/#connections',
    about: 'required and optional connections',
  },
  {
    a: '/sql/#operations',
    b: '/health-metrics-traces/#package-parts',
    about: 'checks and metrics of a package',
  },
  {
    a: '/sql/#own-driver',
    b: '/test-kit/#shared-suites',
    about: 'the shared suite of a data source',
  },
  {
    a: '/developer-errors/#reading',
    b: '/error-classes/#developer',
    about: 'developer errors among the errors',
  },
  {
    a: '/developer-errors/#warnings',
    b: '/logging/#warnings',
    about: 'warnings in the log',
  },
  {
    a: '/developer-errors/#warnings',
    b: '/overrider/#replace',
    about: 'an overrider that changes nothing',
  },
  {
    a: '/developer-errors/#answered',
    b: '/http-server/#error-answers',
    about: 'the answer of a 5xx',
  },
  {
    a: '/developer-errors/#late',
    b: '/lazy-loading/#unit',
    about: 'code loaded after the start',
  },
  {
    a: '/developer-errors/#late',
    b: '/decorator-utilities/#rules-of-use',
    about: 'checks of the start',
  },
  {
    a: '/developer-errors/#todo',
    b: '/config/#define',
    about: '`IS_LOCAL` of the common keys',
  },
  {
    a: '/developer-errors/#own',
    b: '/editor/#own-entry',
    about: 'guiding developers in the editor too',
  },
  {
    a: '/log-manager/',
    b: '/logging/#levels',
    about: 'levels set from a central application',
  },
  {
    a: '/log-manager/',
    b: '/hub/#watched',
    about: 'errors watched from one place',
  },
  {
    a: '/log-manager/',
    b: '/hub/#change',
    about: 'the logger area of the hub',
  },
  {
    a: '/logging/#correlation',
    b: '/carrying-values/#out',
    about: 'what an outgoing call carries',
  },
  {
    a: '/logging/#correlation',
    b: '/server-and-remote/#one-contract',
    about: 'one contract at both ends',
  },
  {
    a: '/class-rules/#presets',
    b: '/business-rules/#validator',
    about: 'the validators and pipes a preset bundles',
  },
  { a: '/class-rules/#crud', b: '/http-server/#lists', about: 'the routes a rule adds' },
  {
    a: '/class-rules/#child-controller',
    b: '/server-and-remote/#one-contract',
    about: 'routes under a contract',
  },
  {
    a: '/class-rules/#stacking',
    b: '/decorator-utilities/#clear',
    about: 'what a class inherits',
  },
  {
    a: '/class-rules/#package',
    b: '/developer-errors/#own',
    about: 'a wrong use, refused with its fix',
  },
  {
    a: '/grpc/#first-service',
    b: '/http-server/#add-route',
    about: 'the same handlers, middleware and output views on gRPC and on HTTP',
  },
  {
    a: '/grpc/#baggage',
    b: '/call-context/#across',
    about: 'the correlation id and the propagated context fields of a gRPC call',
  },
  {
    a: '/grpc/#cross-library',
    b: '/providers/#providers',
    about: 'the grpc-server and grpc-client areas and their providers',
  },
  {
    a: '/grpc/#bound-contract',
    b: '/developer-errors/#reading',
    about: 'the developer errors of a gRPC setup, read at start',
  },
  {
    a: '/grpc/#clients',
    b: '/remote-client/#client',
    about: 'a client of another service, over gRPC or HTTP',
  },
  {
    a: '/grpc/#errors',
    b: '/remote-client/#errors',
    about: 'errors revived by their class on the calling side',
  },
  {
    a: '/grpc/#third-party',
    b: '/remote-client/#third-party',
    about: 'the audience of a client: what a third party gets and what its answers may do',
  },
  {
    a: '/grpc/#code-first',
    b: '/api-docs/#openapi',
    about: 'a contract written from DTOs: the .proto, or the OpenAPI document',
  },
  {
    a: '/grpc/#operations',
    b: '/lifecycle/#shutdown',
    about: 'mounting on ready and draining the running calls',
  },
  {
    a: '/grpc/#health',
    b: '/health-metrics-traces/#health',
    about: 'gRPC health probes and metrics from the readiness report',
  },
  {
    a: '/graphql/#resolvers',
    b: '/handlers/#route',
    about: 'resolvers run the same handler pipeline as routes',
  },
  {
    a: '/graphql/#http',
    b: '/http-server/#add-route',
    about: 'the /graphql endpoint on the HTTP server providers',
  },
  {
    a: '/graphql/#errors',
    b: '/error-classes/#classes',
    about: 'errors by class in the GraphQL extensions',
  },
  {
    a: '/graphql/#middleware',
    b: '/iam/#gates',
    about: '@Public and the security middleware once per operation',
  },
  {
    a: '/graphql/#field-rules',
    b: '/dtos/#views',
    about: 'hidden fields and views answer null',
  },
  {
    a: '/graphql/#enums',
    b: '/literals/#enum',
    about: 'kebab-case literal values as GraphQL enum names',
  },
  {
    a: '/graphql/#federation',
    b: '/entity/#relations',
    about: 'entity lookup types as shareable value types of a subgraph',
  },
  {
    a: '/graphql/#limits',
    b: '/config/#define',
    about: 'the GRAPHQL_* limits read for every operation',
  },
  {
    a: '/websocket/#first-socket',
    b: '/http-server/#add-route',
    about:
      'the WebSocket server shares the port and context path of the HTTP server, through the upgrade',
  },
  {
    a: '/websocket/#socket-io',
    b: '/providers/#providers',
    about: 'ws and Socket.IO as providers of the ws area',
  },
  {
    a: '/websocket/#relay',
    b: '/pubsub/#connect',
    about: 'the relay that carries broadcasts and room messages to every pod over pub/sub',
  },
  {
    a: '/websocket/#shutdown',
    b: '/lifecycle/#shutdown',
    about: 'mounted on ready, the sockets drained on shutdown',
  },
  {
    a: '/websocket/#authentication',
    b: '/iam/#jwt',
    about: 'signing in with the first message, verified by the security middleware',
  },
  {
    a: '/websocket/#operations',
    b: '/health-metrics-traces/#metrics',
    about: 'the health check, the websocket_* metrics and the call endpoints',
  },
  {
    a: '/websocket/#live-calls',
    b: '/remote-client/#bulk',
    about:
      'Live calls and bulk entries share the header rules of virtual calls (virtualCallHeaders)',
  },
  {
    a: '/websocket/#live-events',
    b: '/entity/#events',
    about: 'the lifecycle topics of the outbox, sent to the screens as thin events',
  },
  {
    a: '/websocket/#live-events',
    b: '/api-docs/#websocket',
    about: 'the topics and messages of Live in the AsyncAPI document',
  },
  {
    a: '/api-docs/#websocket',
    b: '/websocket/#authentication',
    about: 'the auth message written as a receive with its reply',
  },
  {
    a: '/websocket/#contexts',
    b: '/call-context/#fields',
    about: 'a context per connection, a fork per message',
  },
  {
    a: '/cqrs/#over-http',
    b: '/remote-client/#contract',
    about: 'commands and queries sent through an HttpClient, errors coming back as their classes',
  },
  {
    a: '/cqrs/#through-a-queue',
    b: '/queues/#workers',
    about: 'commands carried as jobs of a queue',
  },
  {
    a: '/cqrs/#start-and-stop',
    b: '/lifecycle/#hooks',
    about: 'handlers mounted after bootstrap, held past the drain for the queue workers',
  },
  {
    a: '/cqrs/#transactions',
    b: '/outbox-sagas/#outbox',
    about:
      'a command handler writes its events to the outbox in its transaction; a saga sends one command per step',
  },
  {
    a: '/cqrs/#commands',
    b: '/brokers/#connect',
    about: 'a command handler publishes what happened through a broker producer',
  },
  {
    a: '/cqrs/#commands',
    b: '/local-events/#emit',
    about: 'events of a command handler for the parts of the same process',
  },
  {
    a: '/cqrs/#observability',
    b: '/health-metrics-traces/#metrics',
    about: 'the cqrs_* metrics and a span per call',
  },
  {
    a: '/cqrs/#queries',
    b: '/dtos/#basics',
    about: 'commands and queries are DTOs with field rules, validated before the handler',
  },
  {
    a: '/locales/#attach',
    b: '/reading-headers/#language',
    about: 'the language policy @CallerLanguage asks',
  },
  {
    a: '/locales/#chain',
    b: '/i18n-by-fqn/#fallback',
    about: 'the fallback chain locales.attach() sets',
  },
  {
    a: '/locales/#call',
    b: '/i18n-by-fqn/#errors',
    about: 'texts and error texts read in the locale of the call',
  },
  {
    a: '/locales/#content-language',
    b: '/error-classes/#texts',
    about: 'the Content-Language of an error written in the language of the caller',
  },
  {
    a: '/locales/#format',
    b: '/templates/#helpers',
    about: 'dates, numbers and money in the locale of the call',
  },
  {
    a: '/locales/#tags',
    b: '/i18n-client/#languages',
    about: 'locales over the ISO 639-1 languages of a text server',
  },
  {
    a: '/locales/#startup',
    b: '/test-kit/#resets',
    about: 'testResets brings the locales back',
  },
  {
    a: '/i18n-client/#source',
    b: '/i18n-by-fqn/#layers',
    about: 'the text server as a remote layer of texts',
  },
  {
    a: '/i18n-client/#model',
    b: '/error-classes/#texts',
    about: 'error texts from the text server',
  },
  {
    a: '/i18n-client/#cache',
    b: '/cache/#aside',
    about: 'cache-aside with negative caching',
  },
  {
    a: '/i18n-client/#cache',
    b: '/cache/#single-flight',
    about: 'one read per key at a time',
  },
  {
    a: '/i18n-client/#shared-cache',
    b: '/cache/#connect',
    about: 'the shared text cache over a cache connection',
  },
  {
    a: '/i18n-client/#broker',
    b: '/hub/#transports',
    about: 'text changes heard by every pod through the hub',
  },
  {
    a: '/i18n-client/#http',
    b: '/remote-client/#client',
    about: 'the HttpClient the text reader runs on',
  },
  {
    a: '/i18n-client/#webhook',
    b: '/webhooks/#emit',
    about: 'text changes sent as messages of the webhook sender',
  },
  {
    a: '/i18n-client/#webhook',
    b: '/webhook-receivers/#verify',
    about: 'the text webhook checked by its signature before its body is read',
  },
  {
    a: '/i18n-client/#testing',
    b: '/test-kit/#resets',
    about: 'testResets forgets the text client and the webhook',
  },
  {
    a: '/data-protection/#users',
    b: '/cookies-sessions-limits/#cookie',
    about: 'signed cookies encrypted by a protector of their own purpose',
  },
  {
    a: '/data-protection/#sign',
    b: '/cookies-sessions-limits/#csrf',
    about: 'CSRF tokens bound to the session through data protection',
  },
  {
    a: '/data-protection/#users',
    b: '/entity/#security',
    about: 'encrypted fields stored as payloads, bound to their field and tenant',
  },
  {
    a: '/data-protection/#entity-store',
    b: '/entity/#stores',
    about: 'the key ring kept as records in the record store of the service',
  },
  {
    a: '/data-protection/#users',
    b: '/history/#protected-values',
    about: 'personal and encrypted values in the lifecycle events as payloads, never in clear',
  },
  {
    a: '/data-protection/#protect',
    b: '/personal-data/#stores',
    about: 'personal data masked where it is shown, encrypted where it rests',
  },
  {
    a: '/data-protection/#production',
    b: '/iam/#permissions',
    about: 'protecting values, and deciding who may read them',
  },
  {
    a: '/history/#what-leyyo-gives',
    b: '/entity/#events',
    about: 'the lifecycle events, declared with their values for a history of your own',
  },
  {
    a: '/history/#consumer',
    b: '/outbox-sagas/#relay',
    about: 'the relay that publishes the record events your history consumer keeps',
  },
  {
    a: '/history/#delivery',
    b: '/outbox-sagas/#outbox',
    about: 'at least once delivery, and a second copy of an event dropped',
  },
  {
    a: '/http-server/#pages',
    b: '/templates/#engine',
    about: 'pages rendered by @Render through the template area',
  },
  {
    a: '/http-server/#streams',
    b: '/server-and-remote/#stream',
    about: 'streamed answers and event streams at both ends',
  },
  {
    a: '/http-server/#observing',
    b: '/health-metrics-traces/#metrics',
    about: 'the metrics of every route and the access line',
  },
  {
    a: '/http-server/#maintenance',
    b: '/hub/#transports',
    about: 'maintenance mode switched on and off through the hub',
  },
  {
    a: '/behind-a-gateway/#trust',
    b: '/reading-headers/#proxies',
    about: 'two trusted lists: the gateways and the proxy hops',
  },
  {
    a: '/behind-a-gateway/#header',
    b: '/carrying-values/#caller',
    about: 'the fields of the caller carried on in the baggage',
  },
  {
    a: '/reading-headers/#authors',
    b: '/cookies-sessions-limits/#csrf-session',
    about: 'session changes seen by the CSRF token',
  },
  {
    a: '/queues/#lease',
    b: '/scheduler/#limits',
    about: 'a lost lease, fenced so the late work does not land',
  },
  {
    a: '/brokers/#lease',
    b: '/queues/#lease',
    about: 'fencing a message or a job whose lease was lost',
  },
  {
    a: '/locks/#fence',
    b: '/queues/#lease',
    about: 'a lost lease, fenced so the late write does not land',
  },
  {
    a: '/locks/#fence',
    b: '/scheduler/#limits',
    about: 'a holder whose lease ended, kept from writing',
  },
  {
    a: '/locks/#stores',
    b: '/delayed-jobs/#stores',
    about:
      'why locks have a Redis store and delayed jobs have none, and why a job’s claim is not a lock',
  },
  {
    a: '/delayed-jobs/#store-records',
    b: '/records/#collections',
    about: 'delayed jobs and their record references as system records on the record store',
  },
  {
    a: '/chunked-uploads/#store-records',
    b: '/records/#collections',
    about: 'the uploads, their chunks and their kept parts as system records on the record store',
  },
  {
    a: '/chunked-uploads/#store-clock',
    b: '/locks/#clocks',
    about: 'the clock of the record store, for expiries and completion claims as for leases',
  },
  {
    a: '/chunked-uploads/#store-tables',
    b: '/records/#schema',
    about: 'a record collection whose table or indexes are missing stops the start',
  },
  {
    a: '/chunked-uploads/#store-tables',
    b: '/delayed-jobs/#schema',
    about: 'delayed jobs have a schema step of core.schema; the uploads are made by applySchema',
  },
  {
    a: '/delayed-jobs/#store-clock',
    b: '/locks/#clocks',
    about: 'the clock of the record store, for due times, claims and leases alike',
  },
  {
    a: '/locks/#stores',
    b: '/cache/#topology',
    about: 'a Redis without disk: a lost lock only frees its key early',
  },
  {
    a: '/locks/#stores',
    b: '/records/#collections',
    about: 'the leases of a lock as system records on the record store',
  },
  {
    a: '/pubsub/#drivers',
    b: '/cache/#topology',
    about: 'Redis on one server, for pub/sub and for the cache',
  },
  {
    a: '/health-metrics-traces/#tracer',
    b: '/remote-client/#durations',
    about: 'the trace and the duration of a call to another service',
  },
  {
    a: '/remote-client/#bulk',
    b: '/http-server/#lists',
    about: 'many calls in one request',
  },
  {
    a: '/http-server/#streams',
    b: '/remote-client/#bulk',
    about: 'a call dispatched in process with maxBytes: a streamed answer stopped at 507',
  },
  {
    a: '/remote-client/#tokens',
    b: '/iam/#jwt',
    about: 'a token exchanged for a call to another service',
  },
  {
    a: '/work-after-the-answer/#worker-entry',
    b: '/edge-runtimes/#worker',
    about:
      'the entry of a Worker: the isolate host, `runDue` at each call and the `waitUntil` of the call',
  },
  {
    a: '/work-after-the-answer/#worker-entry',
    b: '/scheduled-entry-point/#built-in',
    about: 'the due loops and retries run at a call, and at a platform cron by the built-in round',
  },
  {
    a: '/work-after-the-answer/#pending',
    b: '/lifecycle/#shutdown',
    about: 'the stop waits for the deferred work still pending before the shutdown hooks',
  },
  {
    a: '/work-after-the-answer/#lifecycle-defer',
    b: '/lifecycle/#order',
    about: '`lifecycle.defer` belongs to the start, and the `@OnVerify` hooks run after it',
  },
  {
    a: '/work-after-the-answer/#why',
    b: '/deprecating-an-api/#warning',
    about: 'the warning of a deprecated use is written lazily, as deferred work',
  },
  {
    a: '/scheduled-entry-point/#platforms',
    b: '/edge-runtimes/#worker',
    about: 'the `scheduled` handler of a Worker hands its tick to `scheduledRounds.run`',
  },
  {
    a: '/deprecating-an-api/#headers',
    b: '/standards/',
    about: 'the `Deprecation`, `Sunset` and `Link` headers of RFC 9745, RFC 8594 and RFC 5829',
  },
  {
    a: '/deprecating-an-api/#warning',
    b: '/developer-errors/#warnings',
    about:
      '`leyyo.core.deprecated.used` is a developer warning, silenced by `@Suppress` or `WarningSettings`',
  },
  {
    a: '/deprecating-an-api/#routes',
    b: '/http-server/#deprecated-routes',
    about: 'a deprecated route sends `Deprecation`, `Sunset` and `Link` with every answer',
  },
  {
    a: '/deprecating-an-api/#build',
    b: '/deprecations/',
    about:
      'the deprecated objects of every package, read from the `deprecations` lists of their manifests',
  },
  {
    a: '/error-catalog/',
    b: '/deprecations/',
    about: 'a deprecated error class is marked in the catalog and listed with its versions',
  },
  {
    a: '/environment-keys/',
    b: '/deprecations/',
    about:
      'a deprecated section, key or old key of a field, and a deprecated settings class, is marked in the list',
  },
  {
    a: '/literal-catalog/',
    b: '/deprecations/',
    about: 'a deprecated literal, or one with deprecated values, is marked in the catalog',
  },
  {
    a: '/deprecating-an-api/#deprecations',
    b: '/deprecations/',
    about: 'the same names `deprecations.list()` gives, for every published package',
  },
  {
    a: '/deprecating-an-api/#build',
    b: '/manifest/#format',
    about: 'the `deprecations` list of the manifest and the warning of `leyyo-build manifest`',
  },
  {
    a: '/deprecating-an-api/#documents',
    b: '/api-docs/#decorators',
    about:
      'DTO schemas, fields, AsyncAPI handlers and literal values marked deprecated in the documents',
  },
  {
    a: '/deprecating-an-api/#config',
    b: '/config/#define',
    about: 'a deprecated config field and an old key kept by `@Alias` warn at the load',
  },
  {
    a: '/deprecating-an-api/#values',
    b: '/literals/#define',
    about: 'a value of a literal or an enum going away still works and warns',
  },
  {
    a: '/deprecating-an-api/#routes',
    b: '/api-docs/#decorators',
    about:
      'a deprecated route is `deprecated: true` in the OpenAPI document, with its headers described',
  },
  {
    a: '/work-after-the-answer/#pending',
    b: '/health-metrics-traces/#access',
    about: '`backgroundWorkPending` of `/infra/info` and the gauge `background_work_pending`',
  },
  {
    a: '/support-policy/',
    b: '/changelog/',
    about:
      'the fixes of each supported version, and where the changes of each version are recorded',
  },
  {
    a: '/support-policy/',
    b: '/package-status/',
    about: 'the stability keyword of every package: `stable` or `experimental`',
  },
  {
    a: '/support-policy/',
    b: '/deprecating-an-api/#decorator',
    about: 'how long a deprecation lasts before a removal, and how one is written and announced',
  },
  {
    a: '/support-policy/',
    b: '/deprecations/',
    about: 'the deprecation period, and what every package has deprecated and removed',
  },
  {
    a: '/support-policy/',
    b: '/edge-runtimes/#node-only',
    about: 'the runtime floor, Node.js 24 and later, and what runs on an edge runtime already',
  },
  {
    a: '/support-policy/',
    b: '/manifest/#server',
    about: 'the SBOM of a package (`packageSbom.of(dir)`), and the manifests a server keeps',
  },
  {
    a: '/tutorial-testing/',
    b: '/test-kit/#app',
    about:
      'the tests of the rental service: a service, a controller with a stand-in, an HTTP reply',
  },
  {
    a: '/tutorial-testing/',
    b: '/test-kit/#vitest',
    about: 'useTestApp and mockOf in the test files of a service',
  },
  {
    a: '/tutorial-testing/',
    b: '/test-kit/#factories',
    about: 'twelve bikes made by a factory for a test of a page of the fleet',
  },
  {
    a: '/tutorial-testing/',
    b: '/test-kit/#calls',
    about: 'the settings of a test, and the log line a call left',
  },
  {
    a: '/tutorial-testing/',
    b: '/settings/#mistakes',
    about: 'a discount the settings refuse stops the start of a test, as it would a deploy',
  },
  {
    a: '/tutorial-testing/',
    b: '/personal-data/#log',
    about: 'a test reads the log line of a rental with the rider and the phone masked',
  },
  {
    a: '/tutorial-testing/',
    b: '/queues/#retries',
    about: 'a mail job retried on the memory queue, and one that fails for good',
  },
  {
    a: '/tutorial-testing/',
    b: '/entity/#stores',
    about: 'the memory record store in the tests of the bikes',
  },
  {
    a: '/tutorial-live/',
    b: '/tutorial-testing/',
    about: 'the tutorial before: the rental service tested and green, where the live screen starts',
  },
  {
    a: '/tutorial-live/',
    b: '/graphql/#http',
    about: 'the desk screen asks /graphql for the rentals and the bikes in one request',
  },
  {
    a: '/tutorial-live/',
    b: '/graphql/#errors',
    about: 'a refused field is null, with the name of its error in extensions',
  },
  {
    a: '/tutorial-live/',
    b: '/graphql/#enums',
    about: 'the kinds of the bikes as GraphQL enum values, E_BIKE for e-bike',
  },
  {
    a: '/tutorial-live/',
    b: '/entity/#relations',
    about: 'the brand of a bike over GraphQL, as its lookup',
  },
  {
    a: '/tutorial-live/',
    b: '/literals/#define',
    about: 'the countries of the brands are a literal with an FQN, so GraphQL can name them',
  },
  {
    a: '/tutorial-live/',
    b: '/websocket/#contract',
    about: 'the message contract of the desk screen, shared with its front end as types',
  },
  {
    a: '/tutorial-live/',
    b: '/websocket/#authentication',
    about: 'the desk screen signs in with its first message, auth',
  },
  {
    a: '/tutorial-live/',
    b: '/websocket/#relay',
    about: 'a broadcast listener tells the screens of each pod; a relay is the other way',
  },
  {
    a: '/tutorial-live/',
    b: '/websocket/#testing',
    about: 'a test of the desk screen on a real port, with a client of its own',
  },
  {
    a: '/tutorial-live/',
    b: '/brokers/#groups',
    about: 'a broadcast listener, so every pod hears every event for its own screens',
  },
  {
    a: '/tutorial-live/',
    b: '/test-kit/#app',
    about: 'a test application on a real server, http: false, for a socket',
  },
  {
    a: '/tutorial-uploads/',
    b: '/tutorial-live/',
    about: 'the tutorial before: the desk screen live, where the photos and contracts start',
  },
  {
    a: '/tutorial-uploads/',
    b: '/uploads/#form-storage',
    about: 'a damage photo in a multipart form, with @Upload limits on size and media types',
  },
  {
    a: '/tutorial-uploads/',
    b: '/uploads/#probe',
    about: 'a web page named invoice.png refused by what its bytes are',
  },
  {
    a: '/tutorial-uploads/',
    b: '/uploads/#same-rules',
    about: 'the media types of a photo as a rule of its content, checked by fileProber.check',
  },
  {
    a: '/tutorial-uploads/',
    b: '/bucket/#fs',
    about: 'a folder of the project as the bucket of the photos and contracts',
  },
  {
    a: '/tutorial-uploads/',
    b: '/bucket/#links',
    about: 'a signed link of the file system bucket, checked by a route of the application',
  },
  {
    a: '/tutorial-uploads/',
    b: '/file-downloads/#hook',
    about: 'a small file hook over the bucket, until the company has a file service',
  },
  {
    a: '/tutorial-uploads/',
    b: '/file-downloads/#download',
    about: 'the route of the signed links streams the file with @FileDownload',
  },
  {
    a: '/tutorial-uploads/',
    b: '/entity/#files',
    about: 'a damage report keeps its photo as a file relation, shown as a FileLookup',
  },
  {
    a: '/tutorial-uploads/',
    b: '/chunked-uploads/#route',
    about: 'the rental contracts filed in chunks with tus by the desk',
  },
  {
    a: '/tutorial-uploads/',
    b: '/chunked-uploads/#what-happens',
    about: 'a chunk sent again after a cut is refused with 409; HEAD says where to go on',
  },
  {
    a: '/tutorial-uploads/',
    b: '/chunked-uploads/#stores',
    about: 'the chunks of the contracts wait as records in PostgreSQL until the last one came',
  },
  {
    a: '/tutorial-uploads/',
    b: '/direct-uploads/#steps',
    about: 'when the browser should send the bytes to the storage itself instead of the API',
  },
  {
    a: '/tutorial-from-nestjs/',
    b: '/trade-offs/',
    about: 'what a NestJS service gives up when it moves: modules, string tokens, CommonJS',
  },
  {
    a: '/tutorial-from-nestjs/',
    b: '/measured-vs-nestjs/',
    about: 'the two compared on the same tasks, after a service moved with leyyo convert nest',
  },
  {
    a: '/tutorial-from-nestjs/',
    b: '/handlers/#middleware',
    about: 'a NestJS APP_GUARD with @Public() as an app-wide check and an opens-security decorator',
  },
  {
    a: '/tutorial-from-nestjs/',
    b: '/config/#secrets',
    about: 'the API key of a converted service made required and @Secret',
  },
  {
    a: '/tutorial-from-nestjs/',
    b: '/dtos/#extra',
    about:
      'a field the DTO does not declare, dropped with a warning where whitelist dropped it silently',
  },
  {
    a: '/tutorial-from-nestjs/',
    b: '/logging/#lines',
    about:
      'a NestJS log line with the id in its text, as a fixed sentence with the id in its fields',
  },
  {
    a: '/tutorial-from-nestjs/',
    b: '/error-classes/#classes',
    about:
      'NotFoundException as NotFoundError, and the error bodies the clients see after the move',
  },
  {
    a: '/tutorial-from-nestjs/',
    b: '/test-kit/#app',
    about: 'a test of the converted service without a server, the guard on every route',
  },
  {
    a: '/driver-catalog/',
    b: '/providers/#connections',
    about: 'every driver of a data source, with its direction',
  },
  {
    a: '/driver-catalog/',
    b: '/data-sources/#choosing',
    about: 'every driver, by area',
  },
  {
    a: '/driver-catalog/',
    b: '/manifest/#what',
    about: 'the `driver` entries of the manifests, as a catalog',
  },
  {
    a: '/driver-catalog/',
    b: '/brokers/#drivers',
    about: 'the broker drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/bucket/#vendors',
    about: 'the bucket drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/cache/#named',
    about: 'the cache drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/columnar/#drivers',
    about: 'the columnar drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/document/#connect',
    about: 'the document drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/email/#drivers',
    about: 'the e-mail drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/graphdb/#drivers',
    about: 'the graph database drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/legacy-systems/#connect',
    about: 'the legacy drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/llm/#providers',
    about: 'the LLM drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/mqtt/#drivers',
    about: 'the MQTT drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/payments/#providers',
    about: 'the payment drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/pubsub/#drivers',
    about: 'the pub/sub drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/queues/#drivers',
    about: 'the queue drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/scanners/#connect',
    about: 'the scanner drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/search/#drivers',
    about: 'the search drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/sms/#providers',
    about: 'the SMS drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/sql/#connect',
    about: 'the SQL drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/newsql/#drivers',
    about: 'the NewSQL drivers, in the `sql` area',
  },
  {
    a: '/driver-catalog/',
    b: '/timeseries/#drivers',
    about: 'the time series drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/vector/#drivers',
    about: 'the vector drivers',
  },
  {
    a: '/driver-catalog/',
    b: '/widecolumn/#drivers',
    about: 'the wide-column drivers',
  },
  {
    a: '/pitfalls/#rollback',
    b: '/lifecycle/#failed-start',
    about: 'what a start that fails closes again, and the hooks it skips',
  },
  {
    a: '/pitfalls/#rollback',
    b: '/lifecycle/#failures',
    about: 'the time limit of a hook and the signal it is called with',
  },
  {
    a: '/pitfalls/#activation',
    b: '/lifecycle/#hooks',
    about: 'the stages and the serve hooks, which run last',
  },
  {
    a: '/pitfalls/#permission',
    b: '/iam/#unsecured',
    about: 'a route that says nothing, and a service with no security provider',
  },
  {
    a: '/pitfalls/#permission',
    b: '/iam/#permissions',
    about: 'the provider that answers `permissionCheck`',
  },
  {
    a: '/pitfalls/#flow-caller',
    b: '/flow-engine/#application',
    about: 'the tenant a run keeps, and why it keeps no caller',
  },
  {
    a: '/pitfalls/#di-tokens',
    b: '/dependency-injection/#keys',
    about: 'typed keys and how `main.ts` provides them',
  },
  {
    a: '/pitfalls/#di-tokens',
    b: '/manifest/#checks',
    about: 'what the checks over the records of a build do find',
  },
  {
    a: '/pitfalls/#driver-open',
    b: '/providers/#own-connection',
    about: 'a driver’s connection opened through `connections`',
  },
  {
    a: '/pitfalls/#driver-handles',
    b: '/pubsub/#own-driver',
    about: 'the shape of a pub/sub driver and the suite it passes',
  },
  {
    a: '/pitfalls/#driver-stop',
    b: '/brokers/#own-driver',
    about: 'the shape of a broker driver and the suite it passes',
  },
  {
    a: '/pitfalls/#serve-subscribe',
    b: '/brokers/#listeners',
    about: 'listeners and when they start to receive',
  },
  {
    a: '/pitfalls/#serve-subscribe',
    b: '/pubsub/#subscribers',
    about: 'subscribers and when they start to receive',
  },
  {
    a: '/pitfalls/#start-gap',
    b: '/pubsub/#at-most-once',
    about: 'the promise of pub/sub: a message that fails or comes too early is dropped',
  },
  {
    a: '/pitfalls/#consumer-check',
    b: '/brokers/#operations',
    about: 'the health check and the metrics of a broker',
  },
  {
    a: '/pitfalls/#connector-timeout',
    b: '/flow-engine/#retries',
    about: 'the retries and the time limit of a step, and its step key',
  },
  {
    a: '/pitfalls/#di-tokens',
    b: '/common-mistakes/',
    about: 'the mistakes the framework does stop, with the message of each',
  },
  {
    a: '/pitfalls/#permission',
    b: '/developer-errors/#reading',
    about: 'how to read a warning of the start, such as the one of a service with no security',
  },
  {
    a: '/outbox/#write',
    b: '/sql/#transactions',
    about: 'the transaction a message is written in, and `afterCommit`',
  },
  {
    a: '/outbox/#write',
    b: '/outbox-sagas/#outbox',
    about: 'the outbox of an entity: a record and its event in one write',
  },
  {
    a: '/outbox/#targets',
    b: '/brokers/#connect',
    about: 'the broker connection a published message goes to',
  },
  {
    a: '/outbox/#targets',
    b: '/queues/#connect',
    about: 'the queue connection a job goes to',
  },
  {
    a: '/outbox/#targets',
    b: '/webhooks/#outbox',
    about: 'a webhook emitted in the transaction of a write',
  },
  {
    a: '/outbox/#targets',
    b: '/remote-client/#provider-setup',
    about: 'the HTTP client a `call` of the outbox goes through',
  },
  {
    a: '/outbox/#write',
    b: '/brokers/#errors',
    about: 'a publish that must follow a database write',
  },
  {
    a: '/outbox/#write',
    b: '/queues/#errors',
    about: 'a job added with `tx` is written into this outbox',
  },
  {
    a: '/outbox/#memory',
    b: '/queues/#errors',
    about: 'where a job added with `tx` waits when no outbox is attached',
  },
  {
    a: '/outbox/#relay',
    b: '/outbox-sagas/#order',
    about: 'order and claims in the outbox of an entity',
  },
  {
    a: '/outbox/#failures',
    b: '/outbox-sagas/#outbox-failures',
    about: 'a send that fails in the outbox of an entity',
  },
  {
    a: '/outbox/#duplicates',
    b: '/cookies-sessions-limits/#idempotency',
    about: '`@Idempotent`: a call or a message handled once by its key',
  },
  {
    a: '/outbox/#lifecycle',
    b: '/pitfalls/#activation',
    about: 'work handed to the activation of a start, never awaited in a serve hook',
  },
  {
    a: '/outbox/#lifecycle',
    b: '/scheduled-entry-point/#why',
    about: 'the one place a platform cron drives rounds',
  },
  {
    a: '/outbox/#memory',
    b: '/pitfalls/#start-gap',
    about: 'what may be lost at a start or with a pod, and what may not',
  },
  {
    a: '/outbox/#own-store',
    b: '/locks/#stores',
    about: 'another store plugged into an area on a connection the service has',
  },
  {
    a: '/records/#stores',
    b: '/entity/#stores',
    about: 'the repositories of an entity keep their records on a record store, attached by name',
  },
  {
    a: '/records/#databases',
    b: '/sql/#connect',
    about:
      'the SQL connections the record stores of PostgreSQL, MySQL, SQL Server and Oracle sit on',
  },
  {
    a: '/records/#health',
    b: '/entity/#stores',
    about: 'EntityRepoHost checks the repositories before RecordStoreHost opens the stores',
  },
  {
    a: '/records/#not-yet',
    b: '/outbox/#write',
    about:
      'a message that must commit with business data goes through the outbox, not a record collection',
  },
  {
    a: '/records/#feature-store',
    b: '/locks/#stores',
    about: 'a feature store on a record collection: the leases of the locks',
  },
];

/** One end of a relation, split: `/logging/#ecs` -> page and section. */
export interface RelationEnd {
  readonly page: string;
  /** The section the line goes at the end of; none for a page without sections. */
  readonly section: string | undefined;
}

/** A line of "See also": where it goes and why. */
export interface RelatedLink {
  /** The other end, with its section: `/health-metrics-traces/#traces`. */
  readonly href: string;
  readonly page: string;
  readonly section: string | undefined;
  readonly about: string;
}

/** Reads the relations, both ways, and checks them against the pages and the links in them. */
class RelatedTool {
  /** Splits an end of a relation. */
  endOf(end: string): RelationEnd {
    const [page = end, section] = end.split('#');
    return { page, section: section === '' ? undefined : section };
  }

  /**
   * The lines of "See also" at the end of one section of a page, or at the end of a page without
   * sections (`section` left out), in the order of the relations.
   */
  of(page: string, section?: string): readonly RelatedLink[] {
    return RELATIONS.flatMap((r) => {
      const [here, there] = this._isAt(r.a, page, section)
        ? [r.a, r.b]
        : this._isAt(r.b, page, section)
          ? [r.b, r.a]
          : [undefined, undefined];
      if (here === undefined || there === undefined) return [];
      return [{ href: there, ...this.endOf(there), about: r.about }];
    });
  }

  /** Whether two pages are related, in any of their sections, either way. */
  has(a: string, b: string): boolean {
    return RELATIONS.some((r) => {
      const [x, y] = [this.endOf(r.a).page, this.endOf(r.b).page];
      return (x === a && y === b) || (x === b && y === a);
    });
  }

  /**
   * Checks the relations against the pages: every end names a known page; a page with sections is
   * named with one of them (`#id`), and the section exists; no relation is written twice; and every
   * link of a page to another page in its text has a relation.
   * @param sources The source of each page by its address, the data files it imports included.
   * @param sectioned The section ids of each page that has sections.
   * @throws {TypeError} naming every problem.
   */
  check(
    sources: Readonly<Record<string, string>>,
    sectioned: Readonly<Record<string, readonly string[]>>,
  ): void {
    const problems: string[] = [];
    const seen = new Set<string>();
    for (const r of RELATIONS) {
      const key = [r.a, r.b].sort().join(' ');
      if (r.a === r.b || seen.has(key)) problems.push(`${r.a} and ${r.b} twice`);
      seen.add(key);
      for (const end of [r.a, r.b]) {
        const { page, section } = this.endOf(end);
        const ids = sectioned[page];
        if (RELATED_PAGES[page] === undefined) problems.push(`unknown page ${page}`);
        else if (ids !== undefined && section === undefined)
          problems.push(`${end}: name its section (#id)`);
        else if (ids !== undefined && section !== undefined && !ids.includes(section))
          problems.push(`${end}: no such section`);
        else if (ids === undefined && section !== undefined)
          problems.push(`${end}: the page has no sections`);
      }
    }
    // A whole address only (`'/sql/'`, `(/sql/#a)`): never the start of a request path of an example
    // (`'/payments/paid'`), now that every page has a one-segment address.
    for (const [page, text] of Object.entries(sources)) {
      for (const match of text.matchAll(
        /["'(`](\/[a-z][a-z0-9-]*\/(?:[a-z0-9-]+\/)*)(?=[#"'`)])/g,
      )) {
        const target = match[1] ?? '';
        if (target === page || RELATED_PAGES[target] === undefined) continue;
        if (!this.has(page, target))
          problems.push(`a link ${page} -> ${target} without a relation`);
      }
    }
    if (problems.length > 0) {
      throw new TypeError(`src/data/related.ts: ${[...new Set(problems)].join('; ')}`);
    }
  }

  private _isAt(end: string, page: string, section: string | undefined): boolean {
    const at = this.endOf(end);
    return at.page === page && at.section === section;
  }
}

/** The relations of the pages: `relatedTool.of(page, section)`. */
export const relatedTool = new RelatedTool();
