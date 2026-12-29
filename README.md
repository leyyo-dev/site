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

_Leyyo’s website and documentation, built with Astro and Starlight._

🟩 leyyo
🟩 site

🟦 typescript

🟥 x-site

# @leyyo/site

The website of Leyyo: `leyyo.dev`, guides and reference on one host (`www.` redirects to it). A static site built with
[Astro](https://astro.build/) and [Starlight](https://starlight.astro.build/): every page is HTML
made at build time, with no server code at runtime. It is published on Cloudflare Workers as the static assets of the
Worker `leyyo-site` (`wrangler.jsonc`).

The plan of the home page and every comparison card is in leyyo/common-mono `docs/site-home.md`;
the logo and the colors are in its `docs/brand/`.

## Commands

| Command           | What it does                                                              |
| ----------------- | ------------------------------------------------------------------------- |
| `npm run dev`     | the site at `http://localhost:4321`, reloading                            |
| `npm run build`   | the static site in `dist/` and `dist-object/`, each with its search index |
| `npm run preview` | serves `dist/` as it will be published                                    |
| `npm run check`   | type check (`astro check`), format check, build                           |
| `npm run fix`     | formats the files                                                         |

## Where things are

| Path                           | What                                                                   |
| ------------------------------ | ---------------------------------------------------------------------- |
| `src/content/docs/`            | the pages, in Markdown and MDX                                         |
| `src/data/cards.ts`            | the comparison cards and their tags, the one source of both pages      |
| `src/data/versions.ts`         | the lines of the platform (`leyyo 2`, ...) and their status            |
| `src/data/validators.*`        | the validator page: curated `.curated.ts`, generated `.generated.json` |
| `src/components/Since.astro`   | `<Since v="3">` / `<Until v="2">`: a part of a page for some lines     |
| `src/components/Compare.astro` | the cards, the question "What matters most to you?" and its filter     |
| `src/styles/brand.css`         | the brand on Starlight's tokens                                        |
| `src/assets/`, `public/`       | the logos and the favicons, copied from `docs/brand/`                  |

A chosen answer goes into the address (`leyyo.dev/#security`), so a link opens the page on that
tag.

## Versions

The docs have one source for every line of the platform (the major of `@leyyo/core`); there are no
copies per version. A page names its lines in its frontmatter (`minVer`, `maxVer`, both inclusive,
both optional), a card in its `minVer` / `maxVer`, and a small difference inside a page is a
`<Since>` or `<Until>` block. Only lines listed in `src/data/versions.ts` may be named; the build
stops on any other. The routes of each line (`/v2/...`) and the switch in the header come with the
second line; until then every page is in the current one. The design is in common-mono
`docs/site-home.md`, "Versions of the docs".

## Samples

A leyyo code box that comes from a repository is a sample (leyyo rule prd.9): its card file has
`sample: { id: 'cli#1', covers: [...] }` and takes its code with `sampleTool.code('cli#1')` from
`src/data/samples.generated.json`, which is never edited by hand. The id is a marker in the
repository, above a test or around a block (`// leyyo-sample-start: cli#1` ... `// leyyo-sample-end`).
The commands read the sibling repositories under `~/projects/leyyo`, so they run on a developer
machine and not in the Cloudflare build:

| Command                    | What it does                                                         |
| -------------------------- | -------------------------------------------------------------------- |
| `npm run samples:extract`  | writes the code of every sample from its marker                      |
| `npm run samples:check`    | missing, doubled, orphan, unknown or out-of-date samples; exits 1    |
| `npm run samples:coverage` | per manifest kind, the public FQNs no sample covers (`-- validator`) |

The cards of `/stereotypes/validator/` are generated the same way, on a developer machine:
`npm run validators:generate` (`commands/validators.cjs`) reads the public validators from the
built manifests, their tags and format types from `@leyyo/rule-types`, and runs each card's example
against the built packages of the sibling repositories: the JSON Schema of `@leyyo/doc` and the
GraphQL SDL of `@leyyo/graphql`. It writes `src/data/validators.generated.json`, never edited by
hand; `npm run validators:check` exits 1 when it is out of date. What the code can't say (the
family, the example, the NestJS line) is written by hand in `src/data/validators.curated.ts`.

## Publishing

Workers Builds of Cloudflare builds every push of `main` with `npm run build` and publishes `dist/`
with `npx wrangler deploy` to the Worker `leyyo-site`
(`https://leyyo-site.mustafayelmer.workers.dev` until `leyyo.dev` is connected); other branches
get a preview version. The build runs on Node.js 24 (the build variable `NODE_VERSION`). The
Worker's name in `wrangler.jsonc` must stay the name of the Worker in the dashboard.

A Worker takes at most 20,000 files (Cloudflare's free plan), so the build is split over two hosts
(`commands/split.cjs`, its hosts and prefixes in `src/data/hosts.json`): the pages of the objects
(`/o-…`) and the developer error keys (`/e-…`) go to `dist-object/`, the Worker `leyyo-object`
(`wrangler.object.jsonc`) at `object.leyyo.dev`. `leyyo.dev` redirects their old addresses there
(301), and the search of each host reads the index of both. The build prints the files of each
output and fails over the limit; adding a prefix (`"c-"`) to the list moves one more kind of page.

Each Worker has a Workers Builds project of its own on this repository, both with the build command
`npm run build`: `leyyo-site` deploys with `npx wrangler deploy`, `leyyo-object` with
`npx wrangler deploy -c wrangler.object.jsonc`. Never put both deploys into one project: Workers
Builds overrides the Worker's name with the project's (`WRANGLER_CI_OVERRIDE_NAME`), so the second
deploy would replace the site. `leyyo-object` has to be live before the first deploy of `leyyo-site`
that redirects to it. When it does not answer, the search of the site leaves its pages out.
