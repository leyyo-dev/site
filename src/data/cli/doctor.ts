import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'doctor',
  title: 'leyyo doctor',
  category: 'health',
  order: 160,
  summary:
    'Checks the project against the mechanical rules and the rules read from the sources, and fixes what it can.',
  usage: ['leyyo doctor [--fix]', 'leyyo-all doctor'],
  details: [
    'The rules a person forgets and a machine never does. In package.json: exactly one type keyword (`x-be-component`, `x-ng-app`, ...), the ISC license, `repository`, `bugs`, `homepage`, `author`, the scripts of the `leyyo new` templates and no forbidden ones. In the folder: `.gitignore`, the pre-commit hook, `.nvmrc`, the banners, `src/assets`, no `commands/` scripts, the package guard of every package. Each problem names its rule (`g:npm.5.5`, `g:key.2.2.1`) and its file.',
    'From the manifests: missing texts of errors and literals, duplicate FQNs across the packages, decorators on the wrong target, repeated, or without the class decorator they need, imports in lifecycle hooks nothing waits for, the open items of a NestJS conversion and the empty `@Field()` types of `leyyo fill`. Then it runs the `leyyo/*` rules of `@leyyo/cli-eslint` with the project’s own ESLint (file names per stereotype, topics, the keys of developer errors, the size of classes): a finding at `error` fails it, one at `warn` is a recommendation.',
    '`--fix` fixes what is mechanical (the license, the repository fields, the scripts, a missing banner or `.gitkeep`) and lists the rest for a person. `leyyo-all doctor` runs it in every project of the cluster.',
  ],
  options: [{ name: '--fix', does: 'fixes what it can, then reports what is left' }],
  examples: [
    {
      id: 'cli-doctor',
      title: 'A package.json someone edited by hand',
      intro:
        'A new monorepo is healthy; then the license, the repository and the type keyword of its package are broken, and `--fix` mends what it can.',
      mayFail: true,
      cwd: 'xx-depot-mono',
      prepare: [
        'cd .. && leyyo new depot --mono --scope @velo --github velo-bikes >/dev/null && rm -rf xx-depot-mono && mv depot-mono xx-depot-mono',
      ],
      commands: [
        'leyyo doctor',
        `node -e "const f='workspaces/base/package.json';const p=require('./'+f);p.license='MIT';delete p.repository;p.keywords=p.keywords.filter((k)=>k!=='x-be-component');require('fs').writeFileSync(f,JSON.stringify(p,null,2))"`,
        'leyyo doctor',
        'leyyo doctor --fix',
      ],
      cleanup: ['cd .. && rm -rf xx-depot-mono'],
    },
  ],
  errors: [
    {
      key: 'leyyo.cli.doctor.problems',
      when: 'problems are left; each is logged with its rule and file',
    },
  ],
  related: ['fill', 'convert', 'editor', 'new', 'all'],
};
