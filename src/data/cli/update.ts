import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'update',
  title: 'leyyo update',
  category: 'dependencies',
  order: 75,
  summary:
    'Raises every @leyyo range the registry’s version is outside of to ^<version>, then installs.',
  usage: [
    'leyyo update [--dry-run] [--no-install] [--no-codemods] [--scope @x] [--registry <name>]',
  ],
  details: [
    'It changes only ranges that no longer cover the registry’s latest version, each to `^<latest>`, in every package.json of the project; a range that still covers it stays, so a project is not churned by every build-number release. Links (`*`) and the project’s own packages stay as they are. Then it runs `npm install`, so the lock file follows.',
    'After the install it refreshes the list of package docs in the project’s `AGENTS.md`: between `<!-- leyyo:llms:start -->` and `<!-- leyyo:llms:end -->` it writes the `dist/llms.md` of every `@leyyo/*` package the project names and has installed, with its version, so a coding agent reads the docs of the versions installed and of nothing else. The markers are appended when they are missing (the application of `leyyo new` has them); a project without an `AGENTS.md` gets none.',
    'A raise that crosses a breaking release runs the codemods of that release, oldest first, over every package of the project, so the code follows the versions in the same step (`leyyo codemod` runs one by hand). `--dry-run` shows what they would rewrite, `--no-codemods` skips them. A package whose new version needs peers the project would not get is held back with a warning that names them, nothing of it written, and no codemod runs for it.',
    'Use it after a release of the framework, or when `leyyo info` warns. `--dry-run` lists the changes and writes nothing; `--no-install` writes the ranges and leaves the install to you.',
  ],
  options: [
    { name: '--dry-run', does: 'lists the ranges it would raise' },
    { name: '--no-install', does: 'writes the ranges without `npm install`' },
    { name: '--no-codemods', does: 'raises and installs without running the codemods' },
    { name: '--scope @x', does: 'another scope' },
    { name: '--registry <name>', does: 'a registry of `cluster.yaml`' },
  ],
  examples: [
    {
      id: 'cli-update',
      title: 'Nothing to raise',
      intro: 'A project made today names the latest versions already.',
      commands: ['leyyo update --dry-run'],
    },
  ],
  related: ['info', 'add', 'codemod'],
  nest: 'No counterpart; `nest update` was removed, and `npm update` stays inside the ranges.',
};
