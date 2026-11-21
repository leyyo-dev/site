// @ts-check
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://leyyo.net',
  // Lifecycle stages joined the lifecycle page (2026-11-21); its address still leads there.
  redirects: { '/platform/lifecycle-stages/': '/platform/lifecycle/' },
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
          items: [{ label: 'Getting started', slug: 'guides/getting-started' }],
        },
        { label: 'Compare', items: [{ label: 'Side by side with NestJS', slug: 'vs-nestjs' }] },
        {
          label: 'Stereotypes',
          items: [
            { label: 'Validators', link: '/stereotypes/validator/' },
            { label: 'Pipes', link: '/stereotypes/pipe/' },
          ],
        },
        {
          label: 'Catalogs',
          items: [
            { label: 'Errors', link: '/catalog/errors/' },
            { label: 'Environment keys', link: '/catalog/env/' },
            { label: 'Literals', link: '/catalog/literals/' },
          ],
        },
        {
          label: 'Platform',
          items: [
            { label: 'Call context', link: '/platform/call-context/' },
            { label: 'Carrying values', link: '/platform/carrying-values/' },
            { label: 'Reading headers', link: '/platform/reading-headers/' },
            { label: 'Cookies, sessions and limits', link: '/platform/cookies-sessions-limits/' },
            { label: 'Security', link: '/platform/security/' },
            { label: 'Behind a gateway', link: '/platform/behind-a-gateway/' },
            { label: 'Dependency injection', link: '/platform/dependency-injection/' },
            { label: 'Decorator utilities', link: '/platform/decorator-utilities/' },
            { label: 'Lazy loading', link: '/platform/lazy-loading/' },
            { label: 'Errors', link: '/platform/errors/' },
            { label: 'Developer errors and warnings', link: '/platform/developer-errors/' },
            { label: 'DTOs', link: '/platform/dtos/' },
            { label: 'Types', link: '/platform/types/' },
            { label: 'Literals', link: '/platform/literals/' },
            { label: 'Logging', link: '/platform/logging/' },
            { label: 'Handlers and middleware', link: '/platform/handlers/' },
            { label: 'Lifecycle and shutdown', link: '/platform/lifecycle/' },
            { label: 'Providers and connections', link: '/platform/providers/' },
            { label: 'The hub', link: '/platform/hub/' },
            { label: 'Health, metrics and traces', link: '/platform/observability/' },
            { label: 'Stereotypes and FQNs', link: '/platform/stereotypes/' },
            { label: 'Editor support', link: '/platform/editor/' },
            { label: 'Testing', link: '/platform/testing/' },
            { label: 'Rules', link: '/platform/rules/' },
            { label: 'Overrider', link: '/platform/overrider/' },
            { label: 'Config', link: '/platform/config/' },
            { label: 'Settings', link: '/platform/settings/' },
            { label: 'Personal data', link: '/personal-data/' },
          ],
        },
        {
          label: 'Data sources',
          items: [{ label: 'SQL', link: '/data/sql/' }],
        },
        {
          label: 'HTTP',
          items: [
            { label: 'HTTP server', link: '/http/server/' },
            { label: 'Remote client', link: '/http/remote/' },
            { label: 'Server and remote together', link: '/http/together/' },
          ],
        },
      ],
    }),
  ],
});
