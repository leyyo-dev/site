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
    'In an application of your own (a single package outside `@leyyo`, such as the one `leyyo new` makes) it checks what that project needs: `.gitignore` covering `node_modules/`, `dist/` and `.env`, the lock file not ignored, `.nvmrc`, the sources, and `src/assets/leyyo/types.json` up to date (`--fix` writes it with `leyyo gen`). The scripts of package.json are yours there and are never touched.',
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
    {
      id: 'cli-doctor-app',
      title: 'The application of `leyyo new`',
      intro:
        'A new application before its first `npm run dev` or `npm test` has no `types.json` yet, which `leyyo doctor` recommends writing; then its `.gitignore` loses `.env`, which is a problem, and `--fix` mends both.',
      mayFail: true,
      cwd: 'xx-doctor-app',
      prepare: [
        'cd .. && leyyo new doctor-app >/dev/null && rm -rf xx-doctor-app && mv doctor-app xx-doctor-app && cd xx-doctor-app && npm install --silent >/dev/null 2>&1',
      ],
      commands: [
        'leyyo doctor',
        `node -e "const fs=require('fs');fs.writeFileSync('.gitignore',fs.readFileSync('.gitignore','utf8').split('\\n').filter((l)=>l.trim()!=='.env').join('\\n'))"`,
        'leyyo doctor',
        'leyyo doctor --fix',
      ],
      cleanup: ['cd .. && rm -rf xx-doctor-app'],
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
