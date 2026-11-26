// @ts-check
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { GROUPS, MOVED } from './src/data/groups.ts';
import { CLI_CATEGORIES, CLI_COMMANDS } from './src/data/cli/index.ts';
import { errorKeyTool } from './src/data/error-keys.ts';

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
      title: 'leyyo',
      description:
        'Thin core, growing edges… until your perfect fit. A TypeScript platform for Node.js services.',
      logo: {
        light: './src/assets/leyyo-logo-light.svg',
        dark: './src/assets/leyyo-logo-dark.svg',
        replacesTitle: true,
      },
      favicon: '/favicon.svg',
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
      ],
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/leyyo-dev' }],
      editLink: { baseUrl: 'https://github.com/leyyo-dev/site/edit/main/' },
      customCss: [
        '@fontsource/jost/400.css',
        '@fontsource/jost/500.css',
        '@fontsource/jost/500-italic.css',
        '@fontsource/jetbrains-mono/400.css',
        './src/styles/brand.css',
        './src/styles/compare.css',
      ],
      sidebar: [
        {
          label: 'Start here',
          items: [
            { label: 'Getting started', link: '/getting-started/' },
            { label: 'Tutorial: a rental service', link: '/tutorial-rentals/' },
            { label: 'Tutorial: events and jobs', link: '/tutorial-events/' },
            { label: 'Tutorial: security', link: '/tutorial-security/' },
            { label: 'Which one to use', link: '/which-one/' },
            { label: 'Packages', link: '/packages/' },
            { label: 'Package status', link: '/package-status/' },
            { label: 'Symbols', link: '/symbols/' },
          ],
        },
        {
          label: 'Compare',
          items: [
            { label: 'Side by side with NestJS', slug: 'vs-nestjs' },
            { label: 'Coming from NestJS', link: '/from-nestjs/' },
            { label: 'Measured against NestJS', link: '/measured-vs-nestjs/' },
            { label: 'Deliberate trade-offs', link: '/trade-offs/' },
            { label: 'Principles', link: '/principles/' },
            { label: 'Glossary', link: '/glossary/' },
          ],
        },
        // The ways of building a service, each with its overview page (src/data/groups.ts).
        ...GROUPS.map((g) => ({
          label: g.label,
          collapsed: true,
          items: [{ label: 'Overview', link: `/${g.slug}/` }, ...g.pages],
        })),
        {
          label: 'Platform',
          collapsed: true,
          items: [
            { label: 'Call context', link: '/call-context/' },
            { label: 'Carrying values', link: '/carrying-values/' },
            { label: 'Dependency injection', link: '/dependency-injection/' },
            { label: 'Decorator utilities', link: '/decorator-utilities/' },
            { label: 'Lazy loading', link: '/lazy-loading/' },
            { label: 'Handlers and middleware', link: '/handlers/' },
            { label: 'Lifecycle and shutdown', link: '/lifecycle/' },
            { label: 'Providers and connections', link: '/providers/' },
            { label: 'Utilities', link: '/utilities/' },
          ],
        },
        // The CLI section: one page per command (src/data/cli/), by category.
        {
          label: 'CLI',
          collapsed: true,
          items: [
            { label: 'Overview', link: '/cli/' },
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
        {
          label: 'Integrations',
          collapsed: true,
          items: [
            { label: 'E-mail', link: '/email/' },
            { label: 'SMS', link: '/sms/' },
            { label: 'Payments', link: '/payments/' },
            { label: 'Cloud credentials', link: '/cloud/' },
            { label: 'Templates', link: '/templates/' },
            { label: 'Legacy systems', link: '/legacy-systems/' },
          ],
        },
        {
          label: 'Webhooks',
          collapsed: true,
          items: [
            { label: 'Sending webhooks', link: '/webhooks/' },
            { label: 'Webhook stores', link: '/webhook-stores/' },
            { label: 'Webhook routes', link: '/webhook-routes/' },
            { label: 'Webhook signatures', link: '/webhook-signatures/' },
            { label: 'Receiving webhooks', link: '/webhook-receivers/' },
            { label: 'The address guard', link: '/address-guard/' },
          ],
        },
        {
          label: 'Data sources',
          collapsed: true,
          items: [
            { label: 'How data sources work', link: '/data-sources/' },
            { label: 'Entities', link: '/entity/' },
            { label: 'Record history', link: '/history/' },
            { label: 'Portions and pairs', link: '/portions-and-pairs/' },
            { label: 'SQL', link: '/sql/' },
            { label: 'NewSQL databases', link: '/newsql/' },
            { label: 'ORM adapters', link: '/orm/' },
            { label: 'Document stores', link: '/document/' },
            { label: 'Caches', link: '/cache/' },
            { label: 'Object storage', link: '/bucket/' },
            { label: 'File uploads', link: '/uploads/' },
            { label: 'Virus scanners', link: '/scanners/' },
            { label: 'Search engines', link: '/search/' },
            { label: 'Vector stores', link: '/vector/' },
            { label: 'LLMs', link: '/llm/' },
            { label: 'Columnar databases', link: '/columnar/' },
            { label: 'Wide-column databases', link: '/widecolumn/' },
            { label: 'Time series databases', link: '/timeseries/' },
            { label: 'Graph databases', link: '/graphdb/' },
            { label: 'Migrations and seeds', link: '/migrate/' },
          ],
        },
      ],
    }),
  ],
});
