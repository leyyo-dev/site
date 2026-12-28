import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'eslint',
  title: '@leyyo/cli-eslint',
  category: 'health',
  order: 167,
  summary:
    'The ESLint plugin of the Leyyo rules: file names per stereotype, the config folder, topics, the keys of developer errors, FQNs from the namespace and the size of classes, the same in the editor, in leyyo doctor and in CI.',
  usage: [
    'npm install --save-dev @leyyo/cli-eslint',
    'npx eslint .',
    'leyyo-build lint [--fix]',
    'leyyo doctor',
  ],
  details: [
    'The rules a code review keeps repeating, checked as the code is written. The plugin recognizes classes by the roles the manifest uses (`@leyyo/cli-manifest/roles`), so a service is a service whatever its file is called, and its naming checks are the same functions `leyyo doctor` reports through: one source, three places (the editor, `npx eslint` in CI, `leyyo doctor`). `leyyo new` writes it into a new project’s `eslint.config.ts`; a limit is changed after `leyyo.configs.recommended`, in that file.',
    'A fix changes only what cannot change the meaning (`--fix`); where a name others compare (a topic, a key) or the behaviour (an awaited import) would change, it offers a suggestion, the editor’s quick fix, never applied by `--fix`. Decorators and classes count only when they are the area’s own: a `DeveloperError` or a `@Listener` of another library is not checked. A disable comment above the decorators of a class silences a finding on it, with its reason after `--`.',
    'Test sources are the test files (`*.test.ts`, `*.spec.ts`), the `test/` folders, the `src/testing/` entries of the packages and `workspaces/testing/src` of a monorepo, the `@leyyo/<name>-testing` package of its shared suites: there `node:assert` and `$test` methods are allowed (`leyyo/no-node-assert` and `leyyo/test-only-call` off) and a native error may be created (`leyyo/no-native-error` with `allowCreate`). The limits of length and nesting are off only in the test files.',
    '`leyyo doctor` runs the `leyyo/*` rules with the project’s own ESLint and config over the `src` of every workspace: a finding at `error` fails it, one at `warn` is a recommendation, and `leyyo doctor --fix` writes the fixes. With the plugin installed but missing from the config it still runs them at the recommended levels and warns; without the plugin it says to install it.',
    'In a monorepo the `lint` script is `leyyo-build lint` (`@leyyo/build`): the same ESLint and config, in one process up to 16 workspaces and in parts above that, since one process that holds the types of every workspace runs out of memory in a large repository.',
  ],
  options: [],
  tables: [
    {
      id: 'rules',
      title: 'Rules',
      head: ['Rule', 'Recommended', 'What it checks'],
      rows: [
        [
          '`leyyo/file-name`',
          '`error`',
          'a file whose one class has a stereotype with a suffix is `<name>.<suffix>.ts` (`*.service.ts`, `*.dto.ts`, `*.controller.ts`, `*.api.ts`, ...), context fields `*.ctx.ts`; a class next to the main class, several classes of one kind and `src/testing/` are left alone',
        ],
        ['`leyyo/config-folder`', '`error`', 'a config section (`@Config`) lives in `src/config/`'],
        [
          '`leyyo/hook-import`',
          '`error`',
          'an `import()` in `@OnBootstrap`, `@OnReady`, `@OnDrain` or `@OnShutdown` is awaited, returned or in `lifecycle.defer(...)`',
        ],
        [
          '`leyyo/topic-name`',
          '`error`',
          'the names of a transport, each by its rule (the logical name, never a driver’s wire form): topics, channels and queues are `<domain>.<name>` in kebab-case; a topic carries no version but a last `v2`, `v3`, ..., is never Leyyo’s (`leyyo.`), and only a listener names a `.dlq`; MQTT filters and topics `<domain>/<segment>/...`; the `purpose` of `@Listener` and the `group` of `@OnTopic` one kebab-case name; a name in a variable is left alone',
        ],
        [
          '`leyyo/developer-error-key`',
          '`error`',
          'the key of `new DeveloperError(key, ...)` and `$code` of `DeveloperError.from(...)` is a string literal of dotted kebab-case segments',
        ],
        [
          '`leyyo/developer-warning-key`',
          '`error`',
          'the key of `developerWarnings.warn`, `new DeveloperWarning` and `@Suppress` is a string literal in dot case',
        ],
        [
          '`leyyo/prefer-fqn-of`',
          '`warn`',
          'an FQN of the package’s own prefix typed by hand where `FQN.of(...)` of `src/leyyo/namespace.ts` fits (`@Fqn`, `@Config`, `@Entity`, `defineLiteral`, `token`, `fqn:` ...)',
        ],
        [
          '`leyyo/fqn-short-form`',
          '`warn`',
          "`FQN.of('OrderService')` on the class `OrderService` in `@Fqn`, `@ErrorDef`, `@Config`, `@Settings` is `FQN`: the decorator adds the class name; fixed by `--fix`",
        ],
        [
          '`leyyo/error-def-fqn`',
          '`warn`',
          'the FQN of `@ErrorDef` goes first: `@ErrorDef({ fqn, message })` becomes `@ErrorDef(FQN, { message })`; fixed by `--fix`',
        ],
        [
          '`leyyo/namespace-private`',
          '`error`',
          'no module exports `FQN` or `src/leyyo/namespace.ts` to other packages; another package reads an FQN with `getFqn(cls)`; no fix',
        ],
        [
          '`leyyo/no-enum`',
          '`warn`',
          'a list of values is a literal, not a TypeScript enum: the type of a literal is erased, so who imports it loads no code, and a front end may use it; the message names the `leyyo generate literal` command; `declare enum` and generated code (`gen/`) are left alone; no fix, since every use changes with it (`@leyyo/cli-eslint` 2.0.68)',
        ],
        [
          '`leyyo/prefer-interface`',
          '`warn`',
          'a class of an installed package that is used as a type only is imported as the interface the package exports with it (`SlugToolImpl` becomes `SlugTool`), read from `exports` of the manifest it ships; a class that is extended, created or used as a value is left alone; no fix (`@leyyo/cli-eslint` 2.0.68)',
        ],
        ['`leyyo/max-methods`', '`warn`, 10', 'the public methods of a service (`@Injectable`)'],
        [
          '`leyyo/max-endpoints`',
          '`warn`, 10',
          'the endpoints of a controller, listener, worker, resolver, ... (a method with several routes is one)',
        ],
        [
          '`leyyo/value-form`',
          '`warn`',
          'the values of a literal (`// leyyo-define:literal`) and of an enum are kebab-case, or say why not: `// leyyo-define:value-form -- <reason>` above them, or a `@see` in their JSDoc for the form of a standard (`@see ISO 4217`); a list without the marker is left alone',
        ],
        ['`max-params`', '`warn`, 4', 'of ESLint'],
        [
          '`max-lines-per-function`',
          '`warn`, 60',
          'of ESLint, without blank lines and comments; off in tests',
        ],
        ['`complexity`', '`warn`, 15', 'of ESLint'],
        ['`max-depth`', '`warn`, 4', 'of ESLint'],
        [
          '`max-lines`',
          '`warn`, 400',
          'of ESLint, per file, without blank lines and comments; off in tests',
        ],
        ['`max-nested-callbacks`', '`warn`, 3', 'of ESLint; off in tests'],
      ],
    },
  ],
  examples: [
    {
      id: 'cli-eslint',
      title: 'A file with three kinds of mistakes',
      intro:
        'A config section outside `src/config`, a developer error whose key is built at run time, and two FQNs typed by hand; the `jsdoc` findings come from the project’s own config, which `leyyo new` writes. A file of two classes of different kinds is not held to one file name.',
      prepare: [
        `cat > workspaces/base/src/rental-tools.ts <<'TS'
import { Config, DeveloperError, Field, Fqn, Injectable } from '@leyyo/core';

@Config('velo.rental.ToolsConfig', { prefix: 'TOOLS' })
export class ToolsConfig {
  @Field('leyyo.core.Integer')
  limit = 3;
}

@Fqn('velo.rental.RentalTools')
@Injectable()
export class RentalTools {
  check(kind: string): void {
    if (kind === '') throw new DeveloperError(\`velo.rental.\${kind}-missing\`, 'A kind is needed');
  }
}
TS`,
      ],
      mayFail: true,
      commands: ['npx eslint workspaces/base/src/rental-tools.ts'],
      cleanup: ['rm workspaces/base/src/rental-tools.ts'],
    },
  ],
  related: ['doctor', 'editor', 'generate', 'leyyo-build'],
  see: [{ href: '/developer-errors/', label: 'Developer errors' }],
  nest: 'No plugin of its own: the Nest CLI writes an ESLint config with typescript-eslint; naming and folder conventions stay in reviews.',
};
