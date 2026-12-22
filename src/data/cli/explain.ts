import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'explain',
  title: 'leyyo explain',
  category: 'read',
  order: 155,
  summary:
    'Answers "where does this behaviour come from?" for a handler, a class or a field of the built application, on one screen.',
  usage: ['leyyo explain <target> [--json] [--build] [-w <app>]'],
  details: [
    'A call in a service passes through more than the method a developer reads: middlewares of the application, of the class and of the method, the security, the input type with its rules and pipes, interceptors, time limits. `leyyo explain OrdersController.create` lists all of it in the order a call runs it, each with its scope (`app`, `class`, `method`) and the place it was declared (`src/orders.controller.ts:12`), so "why is this route public?" or "which pipe trimmed this field?" has an answer without reading the code of five files.',
    'It reads the application itself, not its sources: the built `start` script runs as the task `cli.explain` (as `leyyo run` runs other tasks), the lifecycle runs the bootstrap stage and locks the registry and the container, and the task reads them. Nothing serves. So the answer is what the running service would do, with the config and the classes it really loaded; the start needs what `leyyo run` needs, the config and the servers of its connections (`leyyo dev` starts them). The application’s log is shown only when the start fails.',
    'A target it cannot find fails with `leyyo.cli.explain.unknown-target` and names the close ones (`OrdersControler.create` → `OrdersController.create`); a method without an endpoint decorator says so and lists the handlers of its class. `--json` writes the answer as data (`Explanation` of `@leyyo/cli`, with `version`, `kind` and `target`), for a script or a coding agent: an agent asks the project instead of guessing from the sources.',
  ],
  options: [
    {
      name: '<target>',
      does: 'a handler (`OrdersController.create` or `<class FQN>.create`), a class (its name or FQN) or a field (`OrderDto.total`)',
    },
    { name: '--json', does: 'the answer as JSON (`version: 1`) instead of text' },
    { name: '--build', does: 'builds the application first' },
    { name: '-w <app>', does: 'the application at a monorepo root' },
  ],
  tables: [
    {
      id: 'targets',
      title: 'What each target shows',
      head: ['Target', 'What it shows'],
      rows: [
        [
          'a handler, `OrdersController.create`',
          'the transport, the host and endpoint decorators, every middleware in the order a call runs it (request enrichers, request checks, input enrichers, input checks, call interceptors, handler interceptors) with its scope and place, the security (`@Public` and what it dropped, the checks, the policies), the input and the output with the fields of their types, the time limits, the method interceptors (retries, circuits, caches), `@Throws`, what the host class takes from the container, and what the core refused while planning it',
        ],
        [
          'a class, `OrderService` or its FQN',
          'its FQN, stereotype, scope in the container, the classes it extends, its decorators, its dependencies (from the container, from `inject()` reads, from `@Inject` fields), its handlers and its fields',
        ],
        [
          'a field, `OrderDto.total`',
          'its type, rules, pipes, views, PII mask, secret and server-set marks, of a class or of a record of `types.json`',
        ],
      ],
    },
  ],
  examples: [],
  errors: [
    {
      key: 'leyyo.cli.explain.unknown-target',
      when: 'no handler, class or field of that name; the close names are listed',
    },
    { key: 'leyyo.cli.explain.no-target', when: 'no target was given' },
    { key: 'leyyo.cli.explain.no-script', when: 'the application has no `start` script' },
    {
      key: 'leyyo.cli.explain.not-built',
      when: 'the application is not built; `--build` builds it',
    },
    {
      key: 'leyyo.cli.explain.no-answer',
      when: 'the application ran but its lifecycle never ran the task',
    },
  ],
  related: ['run', 'list', 'doctor'],
  nest: 'Nothing: the order of guards, pipes, interceptors and filters of a route is read from the modules by hand, or found with a debugger.',
};
