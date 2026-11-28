import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'gen',
  title: 'leyyo gen',
  category: 'code',
  order: 95,
  summary:
    'Writes src/assets/leyyo/types.json: the records of the @Infer classes, the shapes and the handler signatures, read from the TypeScript types; and src/leyyo.lazy.gen.ts, the records of the @Lazy() classes.',
  usage: ['leyyo gen [--check | --dry-run] [--watch [--run "<command>"]] [-w <workspace>]'],
  details: [
    'A class marked `@Infer` declares nothing per field: its fields, their types and the signatures of its handlers are read from TypeScript by the compiler and written into `src/assets/leyyo/types.json`, named by their FQNs. The file ships with the package (it is an asset), and the platform reads it at start instead of decorators, so the code stays plain TypeScript.',
    '`--check` fails when `types.json` or `src/leyyo.lazy.gen.ts` is out of date, for the commit hook and CI; `--watch` writes both again on every change of `src` while you work, never reacting to its own module. A project without `@Infer` classes gets an empty record.',
    'With it `leyyo gen` writes `src/leyyo.lazy.gen.ts`, the records of the classes marked `@Lazy()` of `@leyyo/core` (the lazy loading page): per class a `lazyRecords.register({ fqn, kind, file, data, hash, load, url })` (`url` the absolute URL of the same file, from the module’s own `import.meta.url`, which a worker imports since the `load` function cannot cross into it; `isolated: true` for a class that also carries `@Isolated()` when its area runs isolated records, which today is only the scheduler: a `@Lazy() @Isolated()` `@Scheduler` class, whose jobs run each in a worker of its own) and a typed export (`reportSchedulerEntry: LazyEntry<ReportScheduler>`), sorted by FQN. `src/main.ts` of `leyyo new` imports it first; never edit it by hand, and commit it. The kind is the area of the class: `scheduler` (the options of `@Scheduler`), `listener`, `worker`, `subscriber` and `mqtt-subscriber` (`{ options, methods: [{ member, args }] }`, one per `@OnEvent`, `@OnJob`, `@OnChannel` or `@OnTopic`), and `controller` (`{ options, routes: [{ member, method, path, version, isEventStream?, uploadStorage? }] }`, the routes of the class and of the contract it extends). `hash` is `lazyRecords.hashOf(kind, data)`, a hash of the declaration, not of the file, so a changed method body keeps the module as it is. Adding or removing `@Isolated()` makes the module stale. The core refuses an isolated record without `url` (`leyyo.core.lazy.isolated-without-url`); a module written before these fields has neither, so its classes run on the main thread until `leyyo gen` writes it again (`--check` reports it out of date). A package without lazy classes gets no module; one that has it keeps it with `export {};` only.',
    '`@Isolated()` where it will not run in a worker is a problem too, also on a class without `@Lazy()`: on a `@Listener`, `@Worker`, `@Subscriber`, `@MqttSubscriber` or `@Controller` class (it loads and runs on the main thread; remove `@Isolated()`, or move the heavy work into an `@Isolated()` class it calls with `isolated.entry(...)`), and on a `@Scheduler` class without `@Lazy()` (the worker imports its file by the URL of its lazy record; add `@Lazy()`). Such a class gets no mark, and at run time the core reports it with `leyyo.core.isolated.loaded.in.main`.',
    'The problems of the lazy classes, each left out of the module and reported with its file and line, fail `leyyo gen` like those of `types.json`: a `@Lazy()` class without an FQN, not exported, without the decorator of a lazy area, with options or method arguments that are not literal (a constant, an imported policy, a call), a listener without an `@OnEvent` method, two lazy classes of one name; for a controller also a base class that is no class of the package (a published contract, `EntityApi(Bike)`), a path, `@Version` or `@UploadStorage` that is not literal, no route at all, and a route conflict: a route another controller of the package serves already (the same method, version and path, or a path that differs only in the names of its parameters), reported on the lazy controller, since the server mounts it after the eager ones and would leave it out. `leyyo doctor` reports these problems, and its fix of an out-of-date `types.json` writes the module too.',
    'Two problems of `types.json` are about names: one FQN per type. The same interface or alias name in two files of a package would be two types under one FQN (`velo.sales.BikeRef`), so `leyyo gen` refuses the second one (`... is declared in src/bike-ref.ts too; rename one of them, or export one from the other file`) and keeps the first; the declarations of one interface in one file still merge. An `@Infer` class whose FQN a shape or another class has taken is refused the same way (`... is the FQN of BikeRef (src/ref.ts) too; give one of them another FQN`). Both fail `leyyo gen`.',
    "An explicit `@Field(...)` wins over the TypeScript type: on an `@Infer` class a field with `@Field('...')` (or `@Field(SomeClass)`, written as its FQN) is recorded with that type expression, as the core reads it at run time. Use it for a field whose TypeScript type has no type expression, such as the `Portion` of a relation (`@Field('object | undefined') brand?: { [K in 'id' | 'country']: string }`). A field of a shape that may hold a function (a function or constructor type, also in a union: `pattern?: string | (() => string)`) and a global of JavaScript or the DOM that is not imported (`signal?: AbortSignal`) are no data: the field is left out of the record with a warning, and `leyyo gen` does not fail.",
    '`--watch --run "<command>"` is the dev server: `npm run dev` of `leyyo new` is `leyyo gen --watch --run "<command>"`. The command runs in a shell in a process group of its own, so a restart after a write stops the whole group (the shell and the server it started) and starts it again. The server never outlives the watch, however npm is stopped: on Ctrl-C, `SIGTERM` or a closed terminal (`SIGHUP`) the watch sends `SIGTERM` to the group, waits 5 s for it to drain, then sends `SIGKILL`; when the watch, or npm’s whole group, is killed with `SIGKILL`, a small guard that leads the command’s group sees the watch’s pipe close and kills it; when npm alone is killed (a tool stopping the script), the watch sees its parent change within a second and stops as on `SIGTERM`. A command that ends with 0 ends the watch; one that fails is started again on the next change.',
    'What a handler signature records: a route defined with `defineEndpoint`, and a method that overrides a contract without decorators of its own, is a handler too (its entry in the manifest says `endpoint: true`); a raw handler is not recorded. A stream return is recorded as the type of its items. An alias of `Pick`, `Omit`, `Partial`, `Required`, `Record` or `Readonly`, and an indexed access (`Order["lines"]`), becomes a record of its own (`{ alias: ... }`), so the server reads its fields like those of an interface. `@Input` and `@Output` are written down only where they convert something. A type of another package without an FQN is listed as a warning and never fails `--check`; an input that is an unexported interface stops with the fix `export it (export interface X)`, since only an exported type can be named.',
  ],
  options: [
    { name: '--check', does: 'fails when `types.json` or `src/leyyo.lazy.gen.ts` is out of date' },
    { name: '--dry-run', does: 'says what it would write' },
    { name: '--watch', does: 'writes both again on every change of `src`' },
    {
      name: '--run "<command>"',
      does: 'with `--watch`: runs the command (the dev server) and starts it again after each write; it never outlives the watch',
    },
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
