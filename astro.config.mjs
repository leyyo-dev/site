// @ts-check
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { GROUPS, MOVED } from './src/data/groups.ts';
import { CLI_CATEGORIES, CLI_COMMANDS } from './src/data/cli/index.ts';

export default defineConfig({
  site: 'https://leyyo.net',
  // Pages that moved keep their old addresses as redirects: the lifecycle stages joined the
  // lifecycle page, and the pages of the groups moved under them (src/data/groups.ts).
  redirects: { '/platform/lifecycle-stages/': '/platform/lifecycle/', ...MOVED },
  integrations: [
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
      ],
      social: [{ icon: 'github', label: 'GitHub', href: 'https://github.com/leyyonet' }],
      editLink: { baseUrl: 'https://github.com/leyyonet/site/edit/main/' },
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
            { label: 'Getting started', slug: 'guides/getting-started' },
            { label: 'Packages', link: '/packages/' },
          ],
        },
        {
          label: 'Compare',
          items: [
            { label: 'Side by side with NestJS', slug: 'vs-nestjs' },
            { label: 'Principles', link: '/principles/' },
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
            { label: 'Call context', link: '/platform/call-context/' },
            { label: 'Carrying values', link: '/platform/carrying-values/' },
            { label: 'Dependency injection', link: '/platform/dependency-injection/' },
            { label: 'Decorator utilities', link: '/platform/decorator-utilities/' },
            { label: 'Lazy loading', link: '/platform/lazy-loading/' },
            { label: 'Handlers and middleware', link: '/platform/handlers/' },
            { label: 'Lifecycle and shutdown', link: '/platform/lifecycle/' },
            { label: 'Providers and connections', link: '/platform/providers/' },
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
                link: `/cli/${x.name}/`,
              })),
            })).filter((c) => c.items.length > 0),
          ],
        },
        {
          label: 'Data sources',
          collapsed: true,
          items: [
            { label: 'SQL', link: '/data/sql/' },
            { label: 'NewSQL databases', link: '/data/newsql/' },
            { label: 'ORM adapters', link: '/data/orm/' },
            { label: 'Document stores', link: '/data/document/' },
            { label: 'Caches', link: '/data/cache/' },
            { label: 'Object storage', link: '/data/bucket/' },
            { label: 'Search engines', link: '/data/search/' },
            { label: 'Vector stores', link: '/data/vector/' },
            { label: 'Columnar databases', link: '/data/columnar/' },
            { label: 'Wide-column databases', link: '/data/widecolumn/' },
            { label: 'Time series databases', link: '/data/timeseries/' },
            { label: 'Graph databases', link: '/data/graphdb/' },
            { label: 'Migrations and seeds', link: '/data/migrate/' },
          ],
        },
      ],
    }),
  ],
});
