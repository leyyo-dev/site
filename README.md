<!-- prettier-ignore-start -->
<!-- banner:start -->
```text
          ░██   ░██
                ░██
 ░███████ ░██░████████░███████
░██       ░██   ░██  ░██    ░██
 ░███████ ░██   ░██  ░█████████
       ░██░██   ░██  ░██
 ░███████ ░██    ░████░███████
```
<!-- banner:end -->
<!-- prettier-ignore-end -->

🟩 leyyo
🟩 site

🟦 typescript

🟥 x-site

# @leyyo/site

The website of Leyyo: `leyyo.net` and `docs.leyyo.net`. A static site built with
[Astro](https://astro.build/) and [Starlight](https://starlight.astro.build/): every page is HTML
made at build time, with no server code at runtime. It is published on Cloudflare Workers as the static assets of the
Worker `leyyo-site` (`wrangler.jsonc`).

The plan of the home page and every comparison card is in leyyo/common-mono `docs/site-home.md`;
the logo and the colors are in its `docs/brand/`.

## Commands

| Command           | What it does                                      |
| ----------------- | ------------------------------------------------- |
| `npm run dev`     | the site at `http://localhost:4321`, reloading    |
| `npm run build`   | the static site in `dist/`, with its search index |
| `npm run preview` | serves `dist/` as it will be published            |
| `npm run check`   | type check (`astro check`), format check, build   |
| `npm run fix`     | formats the files                                 |

## Where things are

| Path                           | What                                                               |
| ------------------------------ | ------------------------------------------------------------------ |
| `src/content/docs/`            | the pages, in Markdown and MDX                                     |
| `src/data/cards.ts`            | the comparison cards and their tags, the one source of both pages  |
| `src/components/Compare.astro` | the cards, the question "What matters most to you?" and its filter |
| `src/styles/brand.css`         | the brand on Starlight's tokens                                    |
| `src/assets/`, `public/`       | the logos and the favicons, copied from `docs/brand/`              |

A chosen answer goes into the address (`leyyo.net/#security`), so a link opens the page on that
tag.

## Publishing

Workers Builds of Cloudflare builds every push of `main` with `npm run build` and publishes `dist/`
with `npx wrangler deploy` to the Worker `leyyo-site`
(`https://leyyo-site.mustafayelmer.workers.dev` until `leyyo.net` is connected); other branches
get a preview version. The build runs on Node.js 24 (the build variable `NODE_VERSION`). The
Worker's name in `wrangler.jsonc` must stay the name of the Worker in the dashboard.
