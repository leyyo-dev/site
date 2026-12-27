import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'generate',
  title: 'leyyo generate',
  category: 'code',
  order: 60,
  summary:
    'Writes a new file of a kind (an error, a DTO, a literal, a controller, a listener and 40 more) with its export, its text and its test.',
  usage: [
    'leyyo generate <kind> <Name> [flags] [--dry-run] [-w <workspace>] [--dir <folder>] [--doc "<text>"]',
    'leyyo g <kind> <Name>',
    'leyyo generate help',
  ],
  details: [
    'The file goes into the package of the current folder; at a monorepo root `-w <workspace>` names one. The name may be written `bike-locked`, `BikeLocked` or `BikeLockedError`; the file is named by the rules (`src/errors/bike-locked.error.ts`, `src/rental.dto.ts`, `src/bike-kind.ts`). Besides the file it adds what goes with it: the export in `src/index.ts` (published components only, in the order of the paths), the English text in `src/assets/i18n/en.json` (the message of an error or a validator, one text per value of a literal; written only when the project depends on `@leyyo/common-i18n` or an `@leyyo/i18n*` package, or is a component, so an application without translations gets no language file), and a test in `test/`, which checks the class has its stereotype and FQN: its `describe` is titled without an id and each case `[<id>-t<n>] <name>`, the form the ESLint config of `leyyo new` asks for. `<id>` is the project of the repository’s test ids (the one its tests use, else the root package name without scope, `-mono` and dashes: `bikerental`); `<n>` is one above the highest `[<id>-tN]` of every `*.test.ts` of the repository, or comes from the org’s `docs/ids.json` when there is one (never on `--dry-run`).',
    "It never overwrites: the files of a run are drafted first, and when one of them exists nothing is written at all. `--dry-run` lists the files without writing. What it writes is formatted with the project’s Prettier, and a package the new code imports but the workspace does not depend on is reported with its `npm i` line. FQNs come from `src/leyyo/namespace.ts` (`FQN.of('X')`), so every kind but `fqn` needs it first.",
    'The names of a transport are checked before a file is written, each by the rule of its transport and never by a driver: a broker topic, a channel and a queue are `<domain>.<name>` in kebab-case (a topic without a version but a last `v2`, `v3`, ..., never `leyyo.`), an MQTT topic `<domain>/<level>/...`, and the `purpose` of a listener and the `group` of an MQTT subscription one kebab-case name. `g producer Order --events orders.order-created.v1` is refused with its rule and the fix (the version goes into `dataVersion` on `orders.order-created`); the ESLint rule `leyyo/topic-name` and `leyyo doctor` give the same answer (cli 2.0.152).',
    'A remote (`g remote`, and the remote of `g resource`) is written as `export class OrderRemote extends remoteContract.of(OrderApi) {}` (cli 2.0.153): its calls take the inputs without their brands (`rider: Email` takes a plain string, the service checks it anyway), and the answers keep them. A package without `@leyyo/http` gets the note `npm i @leyyo/http@^2.0.66`, and one whose range accepts an older version a note to raise it. The generated body is empty; a route written again to decorate it (`@Timeout`) goes into a class between the two (`class OrderCalls extends OrderApi { ... }`, the remote `extends remoteContract.of(OrderCalls)`), since TypeScript refuses a method over a mapped member (TS2425). A remote written as `extends OrderApi` keeps working, with the brands asked for.',
    'Fields are written `name:type`, `name:type?` (optional) or `name:type=default`; the type is an `@Field` expression (`text`, `integer`, `number`, `boolean`, `T[]`, an FQN). `text` and `integer` are written as the formats `leyyo.core.PlainText` and `leyyo.core.Integer`.',
  ],
  options: [
    { name: '<kind>', does: 'one of the kinds below; `leyyo generate help` lists them' },
    { name: '<Name>', does: 'the name, in any case, with or without its suffix' },
    { name: '-w <workspace>', does: 'the workspace at a monorepo root: `base`' },
    { name: '--dry-run', does: 'lists the files and writes nothing' },
    { name: '--dir <folder>', does: 'a folder in `src` instead of the kind’s own' },
    { name: '--doc "<text>"', does: 'the JSDoc of the new class or value' },
  ],
  tables: [
    {
      id: 'kinds',
      title: 'Kinds',
      intro:
        'Each kind is a stereotype of the platform, so `leyyo list`, `leyyo doctor` and the editor know the file it writes.',
      head: ['Kind', 'Example', 'Writes'],
      rows: [
        ['`fqn`', '`g fqn velo.rental`', '`src/leyyo/namespace.ts` with the FQN prefix'],
        [
          '`error`',
          '`g error BikeLocked --parent conflict --params bikeId,lockedBy`',
          'an error class in `src/errors`, its message in `en.json`',
        ],
        [
          '`dto`',
          '`g dto Rental --fields id:text,minutes:integer,note:text?`',
          'a DTO; `--from Rental --partial` (or `--pick a,b`, `--omit a`) one made of another, `--generic T`',
        ],
        [
          '`config`',
          '`g config Payments --fields url:text,timeoutMs:integer=3000 --secret apiKey`',
          'a config section in `src/config` with its environment names',
        ],
        [
          '`settings`',
          '`g settings Worker --fields batchSize:integer=500`',
          'tuning values with defaults in code (`@Settings`)',
        ],
        [
          '`validator`',
          '`g validator IsEven [--option integer] [-m "<message>"]`',
          'a validator in `src/validators`, its message in `en.json`',
        ],
        [
          '`literal`',
          '`g literal BikeKind --values city,cargo,e-bike [--no-type]`',
          'a literal in its own file (or only its list in `src/constants.ts`), registered in `src/literals.ts`, a text per value',
        ],
        [
          '`enum`',
          '`g enum PaymentMethod --values credit-card,bank-transfer`',
          'an enum with string values and its FQN (a literal is preferred)',
        ],
        ['`type`', '`g type Iban`', 'a type usable in `@Field` by its FQN (`defineType`)'],
        [
          '`asl`',
          '`g asl Sales --fields tenantId,locale:text=tr --set-once tenantId --pii a --propagate locale`',
          'call context fields in `src/<name>.ctx.ts`',
        ],
        [
          '`view` / `group`',
          '`g view User --keys public,admin [--default]`',
          'a view or group of DTO fields',
        ],
        [
          '`decorator`',
          '`g decorator Tag [--targets method,field] [--option text] [--repeat multiple]`',
          'a decorator in `src/decorators`',
        ],
        [
          '`pipe`',
          '`g pipe Trim [--mode beforeValidate] [--option integer]`',
          'a pipe of DTO fields in `src/pipes`',
        ],
        ['`rule`', '`g rule Timestamped`', 'a class rule (`defineRule`) in `src/rules`'],
        [
          '`preset`',
          '`g preset Title --parts "Field(\'leyyo.core.PlainText\'),Pii()"`',
          'a preset of decorators in `src/presets`',
        ],
        [
          '`middleware`',
          '`g middleware Identify --kind enricher|check|interceptor`',
          'middleware in `src/middleware`',
        ],
        [
          '`service`',
          '`g service Rental [--hooks bootstrap,ready,drain,shutdown]`',
          'an injectable with the lifecycle hooks asked for',
        ],
        [
          '`command`',
          '`g command import-users --fields file:text,batchSize:integer=100`',
          'a command of the application’s command line (`@Command`) in `src/commands`, its options DTO and its test',
        ],
        [
          '`overrider`',
          '`g overrider MyPrices --target PriceService [--package x]`',
          'a class that replaces another one',
        ],
        ['`unit`', '`g unit Reports`', 'a unit loaded on demand, in `src/units`'],
        [
          '`area` / `provider`',
          '`g area Storage`, `g provider S3 --area storage`',
          'an area of providers and a provider of it',
        ],
        [
          '`contract`',
          '`g contract Rental [--routes list,one,create,update,remove] [--fields name:text]`',
          'an HTTP contract (`*.api.ts`)',
        ],
        [
          '`controller`',
          '`g controller Rental`, `g controller Health --path /health`',
          'a controller of `@leyyo/server`',
        ],
        [
          '`remote`',
          '`g remote Rental [--timeout 5000]`',
          'a client of a contract: `extends remoteContract.of(RentalApi)` of `@leyyo/http` 2.0.66, so its calls take plain values for branded inputs',
        ],
        [
          '`resource`',
          '`g resource Invoice [--no-controller] [--no-remote]`',
          'a contract, its controller and its remote',
        ],
        [
          '`listener` / `producer`',
          '`g listener Rental --events rentals.rental-started --dto RentalStarted [--purpose billing]`',
          'a broker listener or producer',
        ],
        [
          '`subscriber` / `publisher`',
          '`g subscriber LocalCache --channels caches.entry-changed --dto X`',
          'a pub/sub subscriber or publisher',
        ],
        [
          '`mqtt-subscriber` / `mqtt-publisher`',
          '`g mqtt-subscriber Telemetry --topics bikes/+/telemetry [--qos 1]`',
          'an MQTT subscriber or publisher',
        ],
        [
          '`worker` / `dispatcher`',
          '`g worker WelcomeMail --queues emails.send-welcome [--concurrency 5]`',
          'a queue worker or dispatcher',
        ],
        [
          '`scheduler`',
          '`g scheduler Invoice --pattern "0 3 * * *" [--on-start]`',
          'a cron scheduler',
        ],
        [
          '`socket`',
          '`g socket Rental --messages rentals.start,rentals.end [--connect]`',
          'a WebSocket controller',
        ],
        [
          '`grpc-api` / `grpc`',
          '`g grpc-api Rental --package rentals.v1 --methods getRental,watch:server`',
          'a gRPC contract (or one from a `.proto`) and its controller',
        ],
        [
          '`resolver` / `graphql`',
          '`g resolver Rental [--type RentalDto]`, `g graphql Catalog --from schema.graphql`',
          'a GraphQL resolver, or the code of a schema',
        ],
        [
          '`test`',
          '`g test rental-flow [--cases "lists the rentals,adds one"]`',
          'a test file, the cases as `test.todo` with the next free test ids',
        ],
        [
          '`workspace`',
          '`g workspace contracts [--type x-js-component] [--like base]`',
          'a workspace at a monorepo root, set up like a sibling',
        ],
      ],
    },
  ],
  examples: [
    {
      id: 'cli-generate-literal',
      title: 'A literal',
      intro:
        'The literal gets its own file with the marker, its registration, a text per value and a test. Its FQN takes the prefix that `leyyo new` wrote in `src/leyyo/namespace.ts` of the base package.',
      prepare: ['rm -rf ../fleet-mono'],
      commands: ['leyyo g literal BikeKind --values city,cargo,e-bike -w base'],
      files: [
        'workspaces/base/src/bike-kind.ts',
        'workspaces/base/src/literals.ts',
        'workspaces/base/src/assets/i18n/en.json',
      ],
    },
    {
      id: 'cli-generate-error',
      title: 'An error with two params',
      intro:
        'A class of its own, a conflict (409), with getters for its params and its message as a text.',
      commands: ['leyyo g error BikeLocked --parent conflict --params bikeId,lockedBy -w base'],
      files: [
        'workspaces/base/src/errors/bike-locked.error.ts',
        'workspaces/base/test/bike-locked.error.test.ts',
      ],
    },
    {
      id: 'cli-generate-dto',
      title: 'A DTO, and a partial one made of it',
      intro:
        'Fields with a type and an optional one; the second DTO is made of the first, every field optional.',
      commands: [
        'leyyo g dto Rental --fields id:text,bike:text,note:text?,minutes:integer -w base',
        'leyyo g dto UpdateRental --from Rental --partial -w base',
      ],
      files: ['workspaces/base/src/rental.dto.ts', 'workspaces/base/src/update-rental.dto.ts'],
    },
    {
      id: 'cli-generate-twice',
      title: 'Never over an existing file',
      intro: 'A second run of the same error writes nothing; `--dry-run` only lists.',
      mayFail: true,
      commands: [
        'leyyo g error BikeLocked -w base',
        'leyyo g validator IsEven --option integer -w base --dry-run',
      ],
    },
    {
      id: 'cli-generate-check',
      title: 'What it wrote passes the checks',
      intro:
        'Types, lint, format, unused code and the tests the kinds wrote, with nothing edited by hand.',
      maxLines: 40,
      commands: ['npm run check'],
    },
  ],
  related: ['new', 'list', 'doctor', 'fill'],
  nest: '`nest generate <schematic> <name>` (module, controller, service, guard, pipe, ...) writes a file and adds it to a module; no texts, no FQNs, no stereotype tests, and it overwrites with `--force` only.',
};
