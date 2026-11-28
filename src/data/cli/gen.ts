import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'gen',
  title: 'leyyo gen',
  category: 'code',
  order: 95,
  summary:
    'Writes src/assets/leyyo/types.json: the records of the @Infer classes, the shapes and the handler signatures, read from the TypeScript types; and src/leyyo.lazy.gen.ts, the records of the @Lazy() classes.',
  usage: ['leyyo gen [--check | --dry-run] [--watch] [-w <workspace>]'],
  details: [
    'A class marked `@Infer` declares nothing per field: its fields, their types and the signatures of its handlers are read from TypeScript by the compiler and written into `src/assets/leyyo/types.json`, named by their FQNs. The file ships with the package (it is an asset), and the platform reads it at start instead of decorators, so the code stays plain TypeScript.',
    '`--check` fails when `types.json` or `src/leyyo.lazy.gen.ts` is out of date, for the commit hook and CI; `--watch` writes both again on every change of `src` while you work, never reacting to its own module. A project without `@Infer` classes gets an empty record.',
    'With it `leyyo gen` writes `src/leyyo.lazy.gen.ts`, the records of the classes marked `@Lazy()` of `@leyyo/core` (the lazy loading page): per class a `lazyRecords.register({ fqn, kind, file, data, hash, load, url })` (`url` the absolute URL of the same file, from the module’s own `import.meta.url`, which a worker imports since the `load` function cannot cross into it; `isolated: true` for a class that also carries `@Isolated()`, whose area runs each use in a worker of its own) and a typed export (`reportSchedulerEntry: LazyEntry<ReportScheduler>`), sorted by FQN. `src/main.ts` of `leyyo new` imports it first; never edit it by hand, and commit it. The kind is the area of the class: `scheduler` (the options of `@Scheduler`), `listener`, `worker`, `subscriber` and `mqtt-subscriber` (`{ options, methods: [{ member, args }] }`, one per `@OnEvent`, `@OnJob`, `@OnChannel` or `@OnTopic`), and `controller` (`{ options, routes: [{ member, method, path, version, isEventStream?, uploadStorage? }] }`, the routes of the class and of the contract it extends). `hash` is `lazyRecords.hashOf(kind, data)`, a hash of the declaration, not of the file, so a changed method body keeps the module as it is. Adding or removing `@Isolated()` makes the module stale. The core refuses an isolated record without `url` (`leyyo.core.lazy.isolated-without-url`); a module written before these fields has neither, so its classes run on the main thread until `leyyo gen` writes it again (`--check` reports it out of date). A package without lazy classes gets no module; one that has it keeps it with `export {};` only.',
    'The problems of the lazy classes, each left out of the module and reported with its file and line, fail `leyyo gen` like those of `types.json`: a `@Lazy()` class without an FQN, not exported, without the decorator of a lazy area, with options or method arguments that are not literal (a constant, an imported policy, a call), a listener without an `@OnEvent` method, two lazy classes of one name; for a controller also a base class that is no class of the package (a published contract, `EntityApi(Bike)`), a path, `@Version` or `@UploadStorage` that is not literal, no route at all, and a route conflict: a route another controller of the package serves already (the same method, version and path, or a path that differs only in the names of its parameters), reported on the lazy controller, since the server mounts it after the eager ones and would leave it out. `leyyo doctor` reports these problems, and its fix of an out-of-date `types.json` writes the module too.',
    'What a handler signature records: a route defined with `defineEndpoint`, and a method that overrides a contract without decorators of its own, is a handler too (its entry in the manifest says `endpoint: true`); a raw handler is not recorded. A stream return is recorded as the type of its items. An alias of `Pick`, `Omit`, `Partial`, `Required`, `Record` or `Readonly`, and an indexed access (`Order["lines"]`), becomes a record of its own (`{ alias: ... }`), so the server reads its fields like those of an interface. `@Input` and `@Output` are written down only where they convert something. A type of another package without an FQN is listed as a warning and never fails `--check`; an input that is an unexported interface stops with the fix `export it (export interface X)`, since only an exported type can be named.',
  ],
  options: [
    { name: '--check', does: 'fails when `types.json` or `src/leyyo.lazy.gen.ts` is out of date' },
    { name: '--dry-run', does: 'says what it would write' },
    { name: '--watch', does: 'writes both again on every change of `src`' },
    { name: '-w <workspace>', does: 'one workspace' },
  ],
  examples: [
    {
      id: 'cli-gen',
      title: 'The record of a package',
      intro: 'No `@Infer` class yet, so the record is empty; `--check` then passes.',
      commands: ['leyyo gen -w base', 'leyyo gen --check -w base'],
      files: ['workspaces/base/src/assets/leyyo/types.json'],
    },
  ],
  related: ['fill', 'generate'],
  see: [{ href: '/types/', label: 'Types' }],
};
