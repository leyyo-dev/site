import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'build',
  title: 'leyyo build',
  category: 'build',
  order: 135,
  summary:
    'Builds a package into dist, the one way every package is built: extract, clear, compile, copy the assets, write the manifest.',
  usage: ['leyyo build (b) [--minify] [--check] [-w <workspace>]'],
  details: [
    'The build script of a package is one line, `"build": "leyyo build"`, and it does the whole chain in a fixed order: it extracts what is derived from the sources (`leyyo extract`, in a package that keeps generated files), clears `dist`, compiles `src` with the TypeScript of the project (`tsconfig.build.json`, and `tsconfig.esm.json` when there is one, with source maps), copies `src/assets` to `dist/assets` and writes the manifest (`dist/leyyo.manifest.json`). Why one command and not a chain of scripts: a chain written per package drifts, and a step left out of one (the manifest, the assets) shows only after the publish.',
    'What refuses the build is said before `dist` is cleared, so the last good build stays: a problem of the extraction, an empty `@Field()`, a namespace that left its lock. At the root of a monorepo it builds every workspace in the order of its package.json.',
    '`--minify` runs terser over `dist` last, with class and function names kept (an FQN and a stereotype read them) and the source maps too; the build script of a package says it, and `leyyo publish` has no flag for it. `--check`, on by itself when the environment variable `CI` is set, changes no committed file and fails on an old one: a pipeline never commits, so a generated file that is out of date fails the build there instead of being rewritten quietly.',
    'The package needs `@leyyo/cli-runner` as a dev dependency, since its scripts call `leyyo build` and `leyyo extract`; `leyyo new` writes it. npm runs that copy, so a CI needs nothing installed globally.',
  ],
  options: [
    {
      name: '--minify',
      does: 'minifies `dist` after the build, names and source maps kept',
    },
    {
      name: '--check',
      does: 'changes no committed file and fails on an old one; on by itself under `CI`',
    },
    {
      name: '-w <workspace>',
      does: 'one workspace at a monorepo root',
    },
  ],
  examples: [
    {
      id: 'cli-build',
      title: 'The base workspace, built',
      intro: 'One command from the sources to a `dist` with its assets and its manifest.',
      commands: ['leyyo build -w base', 'ls workspaces/base/dist'],
    },
  ],
  related: ['extract', 'clean', 'publish', 'leyyo-build'],
  nest: '`nest build` compiles; copying assets is a setting of `nest-cli.json`, and anything else (a manifest, a check of generated files) is a script of your own.',
};
