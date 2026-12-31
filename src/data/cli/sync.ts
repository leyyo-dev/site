import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'sync',
  title: 'leyyo sync',
  category: 'release',
  order: 132,
  summary:
    'Registers what the built packages define (texts, config fields, secrets, enums, errors, schemas) with a server, once per release; or writes them into files.',
  usage: [
    'leyyo sync <kind>... [--dry-run | --check] [--url <server>] [-w <workspace>]',
    'leyyo sync --all [--dry-run | --check] [--url <server>]',
    'leyyo sync i18n --out <dir> [--languages en,tr]',
    'leyyo sync <kind> --out <file>',
    'leyyo sync manifest [--dry-run] [--url <server>] [-w <workspace>]',
  ],
  details: [
    'A release defines things a server outside the service has to know: the texts a translator works on, the config fields an operator sets, the secrets a deployment must provide, and the enums, errors and schemas a portal or a client generator reads. `leyyo sync` tells that server, after the publish in the pipeline (`leyyo build`, `leyyo publish`, `leyyo sync --all`). Alone, `leyyo sync` lists the kinds.',
    'It reads the build (`dist/leyyo.manifest.json` and `dist/assets/i18n`) and stops when it is missing or says something else than the sources, so what is registered is what was published.',
    'It only adds. What was entered on the server stays: a value set there, a text a translator corrected. Nothing is deleted: a definition the version no longer has is marked unused, and a version below the one the server has only adds what is missing.',
    'No secret leaves. A secret’s value or default is never sent. A config default that looks like a credential is not sent either; a warning names the field, which needs `@Secret()`.',
    '`--dry-run` shows the difference and `--check` fails on one; both only read. A line is `+` for what the server lacks, `~` for what is another there, `-` for what is no longer defined.',
    'The address comes from `--url`, else `LEYYO_SYNC_URL`, else `"leyyo": { "sync": "https://..." }` of the root package.json: `https`, or `http` to this machine only. The token comes from `LEYYO_SYNC_TOKEN` alone, never from a flag that would stay in the shell’s history, and is never printed. A server that does not know a kind answers 404: an error when the kind was named, a warning with `--all`.',
    'The kind `schema` comes with `@leyyo/doc` (`leyyo add @leyyo/doc --dev`), which makes the schemas from the built code: without it the kind is an error when it was named and a warning with `--all`. A class, a literal or an error without an FQN is not registered, since the server finds each by its FQN.',
    "`leyyo sync i18n --out <dir> --languages en,tr` calls no server: it writes one file `{ version, name, type, data }` per catalog (`I18nCatalogFile` of `@leyyo/i18n`), with an empty text where none is known, for a translator to fill. `leyyo sync <kind> --out <file>` does the same for any other kind: the definitions as one JSON object by name, and no server is called (`leyyo sync schema --out schemas.json`: `{ kind: 'dto' | 'entity', schema }` by FQN). `--check` together with `--out` is refused.",
    '`leyyo sync manifest` (2.0.208) publishes the built `dist/leyyo.manifest.json` of every workspace, libraries that never run too: one `PUT /leyyo/manifest/{package}/{version}` each, answered `created`, `same` or `conflict`. A conflict or a refused package fails the command at the end; the others still go. It runs alone, not with `--all` or another kind, takes only `--url`, `--dry-run` (no server is called) and `-w`, and refuses a package with uncommitted changes. Since 2.0.210 it sends the production dependencies as well, a CycloneDX snapshot read from the lockfile with a digest of its own (`dependencies: created | same`; `not-kept` from a server that keeps none, which is no failure), and refuses a lockfile with an open change. A running service names its manifest by `manifest.digest` of `dist/leyyo.summary.json`; see the manifest page.',
    "With `i18n` each definition carries the text the code has, `source: { language: 'en', text }` (2.0.211): a text changed in the code makes the server mark its translations outdated, and what a person wrote stays. The first run after the upgrade shows every key with a text once as `~ (source)`. The contract of the server is `@leyyo/cli-sync`; see the manifest page.",
    'The words are singular, like every word of the CLI: `enum`, `error`, `schema`. A kind may come with a package of the project; `leyyo sync --help` lists them with the package of each.',
  ],
  options: [
    {
      name: '<kind>...',
      does: '`i18n`, `config`, `secret`, `enum`, `error`, `schema`; several at once. `manifest` runs alone',
    },
    {
      name: '--all',
      does: 'every kind',
    },
    {
      name: '--dry-run',
      does: 'shows the difference and sends nothing',
    },
    {
      name: '--check',
      does: 'fails when there is a difference; sends nothing',
    },
    {
      name: '--url <server>',
      does: 'the server; else `LEYYO_SYNC_URL`, else `leyyo.sync` of the root package.json',
    },
    {
      name: '--out <dir | file>',
      does: 'writes instead of calling a server: a folder of catalog files with `i18n`, one JSON file with any other kind',
    },
    {
      name: '--languages en,tr',
      does: 'the languages of the catalog files',
    },
    {
      name: '-w <workspace>',
      does: 'one workspace',
    },
  ],
  tables: [
    {
      id: 'kinds',
      title: 'What the server gets, by kind',
      head: ['Kind', 'What the server gets'],
      rows: [
        [
          '`i18n`',
          'the texts it lacks (`/leyyo/i18n/catalogs/:name` of `@leyyo/i18n`), and which keys the package has now',
        ],
        [
          '`config`',
          'each config field: its section, environment keys, type, whether it is required, its default',
        ],
        ['`secret`', 'the same of each `@Secret()` field, without a default'],
        ['`enum`', 'the exported literals and enums with their values'],
        ['`error`', 'the exported error classes: status, default message, params, base class'],
        [
          '`schema`',
          'the exported DTOs and entities as JSON Schema 2020-12, with the fields of both sides (`readOnly`, `writeOnly`)',
        ],
      ],
    },
  ],
  examples: [
    {
      id: 'cli-sync',
      title: 'English and Turkish catalogs for a translator',
      intro:
        'One file for the literal, one for the errors; Turkish is empty until it is translated.',
      prepare: ['leyyo build >/dev/null'],
      commands: ['leyyo sync', 'leyyo sync i18n --out ../texts --languages en,tr', 'ls ../texts'],
      files: ['../texts/velo.rental.BikeKind.json'],
      cleanup: ['rm -rf ../texts'],
    },
  ],
  related: ['build', 'publish', 'list', 'package-commands'],
  see: [
    {
      href: '/i18n-client/',
      label: 'The text server and its client',
    },
    {
      href: '/manifest/',
      label: 'The manifest, and the manifests on a server',
    },
  ],
};
