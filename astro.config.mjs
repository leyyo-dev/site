// @ts-check
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import hosts from './src/data/hosts.json' with { type: 'json' };
import { GROUPS, MOVED } from './src/data/groups.ts';
import { CLI_CATEGORIES, CLI_COMMANDS } from './src/data/cli/index.ts';
import { errorKeyTool } from './src/data/error-keys.ts';
import { GURU_TOPICS } from './src/data/guru.ts';

/** The sidebar entry of a group of src/data/groups.ts: its overview page, then its pages. */
/** @param {string} slug */
const group = (slug) => {
  const g = GROUPS.find((x) => x.slug === slug);
  if (g === undefined) throw new TypeError(`no group ${slug} in src/data/groups.ts`);
  return {
    label: g.label,
    collapsed: true,
    items: [{ label: 'Overview', link: `/${g.slug}/` }, ...g.pages],
  };
};

export default defineConfig({
  site: 'https://leyyo.dev',
  // Keep the line breaks of the source as spaces: with compression, a line that ends with an
  // inline element (`</code>`, `</strong>`) and goes on with text lost the space between them.
  compressHTML: false,
  // Pages that moved keep their old addresses as redirects (src/data/groups.ts): every page has a
  // one-segment address, so the sidebar can regroup pages without changing them.
  redirects: { '/platform/lifecycle-stages/': '/lifecycle/', ...MOVED },
  integrations: [
    // Our own sitemap, so Starlight adds none: the mechanical pages (noindex) stay out (site-29).
    sitemap({
      filter: (page) => {
        const path = new URL(page).pathname;
        // The reference pages are lists (site-31): `o-` objects, `n-` namespaces, `c-` keys.
        return !/^\/[onc]-/.test(path) && !errorKeyTool.unindexedHrefs.has(path);
      },
    }),
    starlight({
      title: 'Leyyo',
      description: 'Thin core, growing edges. A TypeScript framework for Node.js services.',
      logo: {
        light: './src/assets/leyyo-logo-light.svg',
        dark: './src/assets/leyyo-logo-dark.svg',
        replacesTitle: true,
      },
      favicon: '/favicon.svg',
      // The search also reads the index of every other host of the site (commands/split.cjs), well
      // below the guides: a page about a topic comes before the objects it uses.
      pagefind: {
        mergeIndex: hosts.split.map((h) => ({
          bundlePath: `${h.origin}/pagefind/`,
          baseUrl: `${h.origin}/`,
          indexWeight: 0.05,
        })),
      },
      expressiveCode: { defaultProps: { wrap: true } },
      head: [
        { tag: 'link', attrs: { rel: 'icon', href: '/favicon.ico', sizes: '32x32' } },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' } },
        // The chip before a link to an object, a key, a namespace, an env key or a package
        // (src/styles/brand.css) says what it is on hover: "FQN object: leyyo.core.X".
        { tag: 'script', attrs: { src: '/kind-hints.js', defer: true } },
        // The first mention of a glossary word on a page links to /glossary/ and shows its meaning
        // on hover or focus (public/glossary-hints.js, its words from commands/glossary.cjs).
        { tag: 'script', attrs: { src: '/glossary-hints.js', defer: true } },
        // Google Tag Manager (the user, 2026-11-28), on every page: the container's standard
        // snippet, which starts `dataLayer` with the `gtm.js` event and loads the container.
        {
          tag: 'script',
          content:
            "(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});" +
            "var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;" +
            "j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);" +
            "})(window,document,'script','dataLayer','GTM-K765DGCG');",
        },
      ],
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/leyyo-dev' },
        { icon: 'email', label: 'Contact', href: '/contact/' },
      ],
      editLink: { baseUrl: 'https://github.com/leyyo-dev/site/edit/main/' },
      // The launch notice on every page (src/components/LaunchNotice.astro, its switch inside);
      // remove this line after the launch to get Starlight's own Banner back.
      // The brand first in every title, "Leyyo | Caches" (src/components/Head.astro).
      components: {
        // Leaves out a host whose search index does not answer.
        Search: './src/components/Search.astro',
        Banner: './src/components/LaunchNotice.astro',
        Head: './src/components/Head.astro',
        Hero: './src/components/Hero.astro',
        LastUpdated: './src/components/PageDates.astro',
      },
      customCss: [
        '@fontsource/jost/400.css',
        '@fontsource/jost/500.css',
        '@fontsource/jost/500-italic.css',
        '@fontsource/jetbrains-mono/400.css',
        './src/styles/brand.css',
        './src/styles/compare.css',
      ],
      // The sidebar is a path through the platform (the user, 2026-11-27: "çorbaya dönmüş"): start,
      // compare, the platform itself, modelling, exposing it, events, flows, storing, securing,
      // running it, integrations, tools, and the reference at the end. Each page is in one group
      // only; addresses have one segment, so moving a page here changes no link.
      sidebar: [
        {
          label: 'Start here',
          items: [
            { label: 'Getting started', link: '/getting-started/' },
            { label: 'Tutorial: a rental service', link: '/tutorial-rentals/' },
            { label: 'Tutorial: events and jobs', link: '/tutorial-events/' },
            { label: 'Tutorial: security', link: '/tutorial-security/' },
            { label: 'Tutorial: bikes as entities', link: '/tutorial-entities/' },
            { label: 'Tutorial: ready for production', link: '/tutorial-production/' },
            { label: 'Tutorial: tests', link: '/tutorial-testing/' },
            { label: 'Tutorial: a live screen', link: '/tutorial-live/' },
            { label: 'Tutorial: photos and documents', link: '/tutorial-uploads/' },
            { label: 'Tutorial: from NestJS', link: '/tutorial-from-nestjs/' },
            { label: 'Which one to use', link: '/which-one/' },
          ],
        },
        {
          label: 'Compare with NestJS',
          items: [
            { label: 'Side by side with NestJS', slug: 'vs-nestjs' },
            { label: 'Coming from NestJS', link: '/from-nestjs/' },
            { label: 'Feature map', link: '/feature-map/' },
            {
              label: 'Measured',
              collapsed: true,
              items: [
                { label: 'Overview', link: '/measured-vs-nestjs/' },
                { label: 'Lazy loading', link: '/measured-lazy-loading/' },
                { label: 'Circular dependencies', link: '/measured-cycles/' },
                { label: 'Mistakes', link: '/measured-mistakes/' },
                { label: 'API and client', link: '/measured-contract/' },
                { label: 'Own decorators', link: '/measured-decorators/' },
                { label: 'Generic and interface DTOs', link: '/measured-types/' },
                { label: 'CRUD bases', link: '/measured-rules/' },
                { label: 'Hostile input', link: '/measured-input/' },
                { label: 'Personal data and secrets', link: '/measured-secrets/' },
                { label: 'Multi-tenancy', link: '/measured-tenancy/' },
                { label: 'API documents', link: '/measured-api-docs/' },
                { label: 'Changes while running', link: '/measured-live/' },
                { label: 'A unique conflict', link: '/measured-conflict/' },
                { label: 'Rate limit', link: '/measured-rate-limit/' },
                { label: 'A CRUD endpoint and its changes', link: '/measured-crud/' },
                { label: 'The SDK of another service', link: '/measured-sdk/' },
                { label: 'A list endpoint', link: '/measured-list/' },
                { label: 'Roles and the current user', link: '/measured-roles/' },
                { label: "Texts in the caller's language", link: '/measured-texts/' },
                { label: 'Config', link: '/measured-config/' },
                { label: 'Tests a team writes', link: '/measured-testing/' },
                { label: 'A 500 in production', link: '/measured-trace/' },
                { label: 'Zero to the first endpoint', link: '/measured-first-endpoint/' },
                { label: 'The IDE experience', link: '/measured-ide/' },
                { label: 'The client leaves mid-request', link: '/measured-abort/' },
                { label: 'Idempotency', link: '/measured-idempotency/' },
                { label: 'A nightly job across pods', link: '/measured-nightly-job/' },
                { label: 'An e-mail after sign-up', link: '/measured-signup-email/' },
                { label: 'Soft delete and restore', link: '/measured-soft-delete/' },
                { label: 'The history of a record', link: '/measured-history/' },
                { label: 'A migration after a schema change', link: '/measured-migration/' },
                { label: 'The database down', link: '/measured-db-down/' },
                { label: 'A lost update', link: '/measured-lost-update/' },
                { label: 'The context of a call across two services', link: '/measured-context/' },
                { label: 'Prometheus metrics out of the box', link: '/measured-metrics/' },
                { label: 'Log fields in Elasticsearch and Kibana', link: '/measured-logs/' },
                { label: 'A file upload', link: '/measured-upload/' },
                {
                  label: 'The first minute of a serverless function',
                  link: '/measured-first-minute/',
                },
                { label: 'Large uploads', link: '/measured-large-upload/' },
                { label: 'Save to running: the watch loop', link: '/measured-watch-loop/' },
                { label: 'A downstream service that hangs', link: '/measured-hung-downstream/' },
                { label: 'A slow client', link: '/measured-slow-client/' },
                { label: 'Server-sent events with a slow reader', link: '/measured-sse/' },
                { label: 'A soak test: an hour of steady load', link: '/measured-soak/' },
                { label: 'The cost of building', link: '/measured-build-cost/' },
              ],
            },
            { label: 'Install footprint', link: '/footprint/' },
            { label: 'Deliberate trade-offs', link: '/trade-offs/' },
            { label: 'Advantages and disadvantages', link: '/pros-and-cons/' },
          ],
        },
        {
          label: 'Platform',
          collapsed: true,
          items: [
            { label: 'Stereotypes and FQNs', link: '/stereotypes/' },
            { label: 'Dependency injection', link: '/dependency-injection/' },
            { label: 'Decorator utilities', link: '/decorator-utilities/' },
            { label: 'Call context', link: '/call-context/' },
            { label: 'Carrying values', link: '/carrying-values/' },
            { label: 'Handlers and middleware', link: '/handlers/' },
            { label: 'Lifecycle and shutdown', link: '/lifecycle/' },
            { label: 'Cold start', link: '/cold-start/' },
            { label: 'Edge runtimes', link: '/edge-runtimes/' },
            { label: 'Serverless functions', link: '/serverless-functions/' },
            { label: 'Hosting platforms', link: '/hosting-platforms/' },
            { label: 'Work after the answer', link: '/work-after-the-answer/' },
            { label: 'Scheduled entry point', link: '/scheduled-entry-point/' },
            { label: 'Providers and connections', link: '/providers/' },
            { label: 'Lazy loading', link: '/lazy-loading/' },
            { label: 'Several services in one project', link: '/several-services/' },
            { label: 'Isolated workers', link: '/isolated-workers/' },
            { label: 'Overrider', link: '/overrider/' },
            { label: 'The hub', link: '/hub/' },
            { label: 'Utilities', link: '/utilities/' },
          ],
        },
        group('domain'),
        group('rules'),
        group('api'),
        group('events'),
        group('flow'),
        {
          label: 'Data sources',
          collapsed: true,
          items: [
            { label: 'How data sources work', link: '/data-sources/' },
            { label: 'SQL', link: '/sql/' },
            { label: 'NewSQL databases', link: '/newsql/' },
            { label: 'ORM adapters', link: '/orm/' },
            { label: 'Document stores', link: '/document/' },
            { label: 'Caches', link: '/cache/' },
            { label: 'Search engines', link: '/search/' },
            { label: 'Vector stores', link: '/vector/' },
            { label: 'Columnar databases', link: '/columnar/' },
            { label: 'Wide-column databases', link: '/widecolumn/' },
            { label: 'Time series databases', link: '/timeseries/' },
            { label: 'Graph databases', link: '/graphdb/' },
            { label: 'Object storage', link: '/bucket/' },
            { label: 'File uploads', link: '/uploads/' },
            { label: 'Chunked uploads', link: '/chunked-uploads/' },
            { label: 'Direct uploads', link: '/direct-uploads/' },
            { label: 'File downloads', link: '/file-downloads/' },
            { label: 'Virus scanners', link: '/scanners/' },
            { label: 'Migrations and seeds', link: '/migrate/' },
          ],
        },
        group('security'),
        {
          label: 'Webhooks',
          collapsed: true,
          items: [
            { label: 'Sending webhooks', link: '/webhooks/' },
            { label: 'Webhook stores', link: '/webhook-stores/' },
            { label: 'Webhook routes', link: '/webhook-routes/' },
            { label: 'Webhook signatures', link: '/webhook-signatures/' },
            { label: 'Receiving webhooks', link: '/webhook-receivers/' },
          ],
        },
        group('errors'),
        group('observability'),
        group('configuration'),
        group('i18n'),
        group('testing'),
        group('documentation'),
        {
          label: 'Integrations',
          collapsed: true,
          items: [
            { label: 'E-mail', link: '/email/' },
            { label: 'Mail classes', link: '/mail-classes/' },
            { label: 'SMS', link: '/sms/' },
            { label: 'Chat', link: '/chat/' },
            { label: 'Payments', link: '/payments/' },
            { label: 'Billing', link: '/billing/' },
            { label: 'LLMs', link: '/llm/' },
            { label: 'Cloud credentials', link: '/cloud/' },
            { label: 'Templates', link: '/templates/' },
            { label: 'Legacy systems', link: '/legacy-systems/' },
          ],
        },
        // The CLI section: one page per command (src/data/cli/), by category.
        {
          label: 'CLI',
          collapsed: true,
          items: [
            { label: 'Overview', link: '/cli/' },
            { label: 'Reference: every command', link: '/cli-reference/' },
            ...CLI_CATEGORIES.map((c) => ({
              label: c.label,
              collapsed: true,
              items: CLI_COMMANDS.filter((x) => x.category === c.id).map((x) => ({
                label: x.title.replace(/^leyyo(-all)? /, (m) =>
                  m === 'leyyo ' ? '' : 'leyyo-all ',
                ),
                link: `/cli-${x.name}/`,
              })),
            })).filter((c) => c.items.length > 0),
          ],
        },
        // For those who write code for leyyo itself (src/data/guru.ts, also /extend/).
        {
          label: 'Extend leyyo',
          collapsed: true,
          items: [
            { label: 'Overview', link: '/extend/' },
            ...GURU_TOPICS.map((t) => ({
              label: t.label,
              collapsed: true,
              items: t.links.map((l) => ({ label: l.label, link: l.href })),
            })),
          ],
        },
        // The appendix: words, principles, symbols, standards, packages and the catalogs.
        {
          label: 'Reference',
          collapsed: true,
          items: [
            { label: 'Glossary', link: '/glossary/' },
            { label: 'Principles', link: '/principles/' },
            { label: 'Symbols', link: '/symbols/' },
            { label: 'Standards the code follows', link: '/standards/' },
            { label: 'Packages', link: '/packages/' },
            { label: 'Package status', link: '/package-status/' },
            { label: 'Support policy', link: '/support-policy/' },
            { label: 'Contact', link: '/contact/' },
            { label: 'Newsletter', link: '/newsletter/' },
            { label: 'Changelog', link: '/changelog/' },
            { label: 'Deprecated objects', link: '/deprecations/' },
            { label: 'Stereotype catalog', link: '/stereotype-catalog/' },
            { label: 'Literal catalog', link: '/literal-catalog/' },
            { label: 'Error catalog', link: '/error-catalog/' },
            { label: 'The ...Of functions', link: '/of-functions/' },
            { label: 'Driver catalog', link: '/driver-catalog/' },
            { label: 'Developer error keys', link: '/developer-error-keys/' },
            { label: 'Environment keys', link: '/environment-keys/' },
          ],
        },
      ],
    }),
  ],
});
