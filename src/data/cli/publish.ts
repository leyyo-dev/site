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
    'After the build (and `--minify`), when the root package.json has a `test:dist` script, it runs `npm run test:dist`: the tests against the built packages, as an application gets them (cli-runner 2.0.102). A failure stops the publish before anything is published. `leyyo check` does not run it. After the build it also compares each package’s `dist/leyyo.summary.json` with the manifest built beside it and stops on a missing or differing one before anything goes out (`leyyo.cli.publish.summary-stale`); the fix is the build, which writes both files.',
    'The coverage of a package (`coverage/leyyo.coverage.json`, which the package status of this site reads) is written by `leyyo-build coverage` from Vitest’s `json-summary` (the leyyo-build page), and `leyyo publish` writes it for every workspace of the project, not only the ones it publishes. The file lives in the package’s own `coverage/` folder, which git ignores: a build or `clean` never removes it, it is never committed and it never ships in the npm package.',
    'Before anything is committed, the floors of the dependencies are checked: every name a package imports from an `@leyyo/*` dependency or peer (or one of its own scope) must exist in the lowest version its range accepts, read from the declaration files of that version in the registry (cached in `~/.cache/leyyo/exports`). A range whose floor lacks the name stops the publish with `leyyo.cli.publish.floor`, naming the package, the import and the range to raise. Why: a range of `^2.0.0` promises every 2.x, and an application that has 2.0.0 installed would fail at its first import of a name added in 2.0.30.',
    'The registry is the default of `cluster.yaml` (Verdaccio in development); `--registry npm` is the developer’s own call. `--minify` runs `leyyo minify` over the builds first. `--dry-run` (also `--dry-run=true`) checks the floors, builds and runs the load check too, then says what it would publish and that it would run `test:dist` (it does not run it); it runs through a shell that refuses `npm publish`, `git commit`, `git push` and `git tag` (`leyyo.cli.publish.dry-run-write`), so a dry run never writes.',
  ],
  options: [
    { name: '-m "<message>"', does: 'commits what is staged with this message first, and pushes' },
    { name: '--registry <name>', does: 'a registry of `cluster.yaml`' },
    { name: '--minify', does: 'minifies the builds before publishing' },
    { name: '--dry-run', does: 'everything but the commit, the push and the publish' },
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
