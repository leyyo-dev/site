import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'publish',
  title: 'leyyo publish',
  category: 'release',
  order: 130,
  summary:
    'Commits and pushes, tests, builds, loads every package from its build, and publishes what the registry lacks.',
  usage: ['leyyo publish [-m "<message>"] [--registry <name>] [--minify] [--dry-run]'],
  details: [
    'With `-m` it first commits what is staged, as `leyyo commit` does, and pushes. Then the tree must match a pushed commit (`leyyo clean-check`), the tests run, the packages are built (each build ends with `leyyo-build manifest`, which writes `dist/leyyo.manifest.json`), and every package is imported from its build in plain Node.js: a package whose build does not load stops the publish before anything leaves the machine. Only versions the registry lacks are published, so a publish that stopped half way can run again.',
    'The coverage a package ships (`dist/leyyo.coverage.json`, which the package status of this site reads) is written by `leyyo-build coverage` after the last build, from Vitest’s `json-summary` (the leyyo-build page). `leyyo publish` builds again before it publishes, and so do `x:prepublish` of `publish:npm` and `publish:verdaccio` and `commands/mono-publish.cjs`: the build empties `dist` after the coverage step, so the file does not reach a package published that way. Until the publish tools take the step after their build, a package that ships its coverage is published by a publish that does not build again (`npm run test:coverage`, `npm run build`, `npx leyyo-build coverage`, `npm publish`).',
    'The registry is the default of `cluster.yaml` (Verdaccio in development); `--registry npm` is the developer’s own call. `--minify` runs `leyyo minify` over the builds first. `--dry-run` builds and runs the load check too, then says what it would publish.',
  ],
  options: [
    { name: '-m "<message>"', does: 'commits what is staged with this message first, and pushes' },
    { name: '--registry <name>', does: 'a registry of `cluster.yaml`' },
    { name: '--minify', does: 'minifies the builds before publishing' },
    { name: '--dry-run', does: 'everything but the publish' },
  ],
  examples: [
    {
      id: 'cli-publish',
      title: 'A dry run of the first release',
      intro: 'The build, its manifest, the load check, and what would be published.',
      commands: ['leyyo publish --dry-run'],
    },
  ],
  errors: [
    { key: 'leyyo.cli.clean.changes', when: 'the tree does not match a commit' },
    { key: 'leyyo.cli.clean.not-pushed', when: 'commits not pushed' },
  ],
  related: ['commit', 'clean-check', 'minify', 'version', 'all-publish', 'leyyo-build'],
};
