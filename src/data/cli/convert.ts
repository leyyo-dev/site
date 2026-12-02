import type { CliCommand } from './types.ts';

export const COMMAND: CliCommand = {
  name: 'convert',
  title: 'leyyo convert',
  category: 'code',
  order: 100,
  summary:
    'Turns a NestJS project into a Leyyo one, and records every place it changed or could not, in the code and in a report.',
  usage: [
    'leyyo convert nest [<dir>] [--dry-run] [--fqn <prefix>] [--json] [--check]',
    'leyyo convert clear [<dir>] [--dry-run]',
  ],
  details: [
    '`convert nest` reads the project with ts-morph and rewrites it: module files go (their controllers and providers are imported by the entry point), constructor injection becomes `@Inject(X) accessor` fields (`forwardRef` → `lazyRef`), the lifecycle hooks become `@OnBootstrap`, `@OnReady`, `@OnDrain`, `@OnShutdown`, a controller gets `@Controller({ path })` and an FQN, its routes the decorators of `@leyyo/common-http` with one input DTO each (`@Param` → `@Path`, `@Query`, `@Headers(\'x\')` → `@Header(\'x\')`, `ParseIntPipe` → `leyyo.core.Integer`), class-validator DTOs `@Field` with the rules of `@leyyo/rule-validator`, the exceptions the errors of `@leyyo/core`, and the entry point `lifecycle.start()` with the Node HTTP provider. package.json loses the packages of NestJS and gets `"type": "module"` (the Leyyo packages come with the `leyyo add` line of its `config packages` item), and the project’s own Prettier formats what it wrote. Exception filters and Jest tests stay by hand.',
    'Every place is an item of `leyyo-convert.json` (the source of truth; `leyyo-convert.md` is written from it for people) with a marker in the code, one prefix for one search: `// leyyo-convert#N`. Notes (`replaced`, `new`, `moved`, `redundant`) only tell; the open kinds need a person: `manual`, `unsupported` and `unknown` keep the original code live in their region (so it fails `tsc` once `@nestjs/*` is gone), `review`, `contract` (a change your clients see) and `config` (a change of the deploy). A second run leaves the regions as they are. `--check` and `leyyo doctor` check the markers and close items whose marker is gone; `convert clear` removes the notes, and the record once nothing is open.',
    'What it can’t say safely it keeps as an item, never a silent drop: a middleware that refuses with `next(error)` becomes an enricher that throws the error in a `manual` region (and `leyyo doctor` fails until someone looks at it), a `try { …; next(); } catch (err) { next(err); }` the same, never an empty catch; `return next(err)` or a `next` handed to another function leaves the middleware as it is, in a `manual` region; another global pipe or interceptor next to `ValidationPipe` or `ClassSerializerInterceptor` stays in a `manual` region; a route parameter pipe with options is a `review` (`pipe-options`), one without options a `redundant` note.',
  ],
  tables: [
    {
      id: 'conversions',
      title: 'What it converts',
      intro:
        'Besides modules, providers, controllers, DTOs, exceptions and the entry point. What it does not know stays live in a region of its own.',
      head: ['NestJS', 'Leyyo'],
      rows: [
        [
          "`@Inject('X')`, `{ provide: 'X', useValue | useClass | useFactory }`",
          'a typed token in `src/tokens.ts` (`token<T>(fqn)`), `@Inject(X) accessor`, `container.provide(X, { ... })` in the entry point',
        ],
        [
          "`ConfigService.get('DATABASE_URL')`, `registerAs('mail', ...)`",
          '`@Config` sections in `src/config/`, grouped by the prefix of the keys, `@InjectConfig(X) accessor`; the keys keep their names',
        ],
        [
          'guards, interceptors, pipes, middleware',
          '`defineCheck`, `defineInterceptor`, `definePipe`, `defineEnricher` under the same name: `@UseGuards(OpenGuard)` → `@OpenGuard()`',
        ],
        [
          "`@EventPattern('orders.order-created')`, `@Payload()`",
          'a `@Listener` with `@OnEvent` and `@Input` of `@leyyo/broker`; a `@MessagePattern` that answers stays',
        ],
        [
          'the `Logger` of NestJS',
          '`logger.named(fqn)`, `log` → `info`, `verbose` → `debug`; a message that is no fixed sentence is a `review`',
        ],
        [
          "`@Get(['a', 'b'])`, `X[]` answers, `@Req()`, `@Ip()`, `@Headers()`",
          "one decorator per path, `@Output('fqn.X[]')`, the request from the handler context",
        ],
        [
          '`class X extends HttpException` with `HttpStatus.CONFLICT`',
          '`extends ConflictError` with `@ErrorDef`',
        ],
        [
          '`@MinLength(3, { each: true })`',
          '`@MinLength.items(3)`; a custom `message` stays a `review`',
        ],
        [
          '`ValidationPipe({ whitelist, transform })`',
          'redundant; `forbidNonWhitelisted` → `INPUT_EXTRA=reject`; options that are no literal (`new ValidationPipe(options)`) a `review`',
        ],
        [
          '`@nestjs/graphql`',
          '`@ObjectType` / `@InputType` → DTOs with `@GraphqlName`, `@Resolver` → `@GraphqlResolver`, `@Query` / `@Mutation` / `@ResolveField` → the decorators of `@leyyo/graphql`',
        ],
        [
          'TypeORM, Mongoose, Prisma',
          'not touched: `manual data-layer` items, moved one area at a time to `@leyyo/sql` or `@leyyo/document` (the columns keep their names, so the tables stay)',
        ],
      ],
    },
  ],
  options: [
    { name: '<dir>', does: 'the project; the current folder when missing' },
    { name: '--fqn <prefix>', does: 'the FQN prefix of the new controllers and DTOs' },
    { name: '--dry-run', does: 'prints the report, writes nothing' },
    { name: '--json', does: 'the report as JSON' },
    { name: '--check', does: 'checks the markers and the record; fails on open errors' },
  ],
  examples: [
    {
      id: 'cli-convert',
      title: 'A small NestJS service',
      intro:
        'A controller, a service, a class-validator DTO and a module; the report, then the controller as it is after.',
      cwd: 'xx-nest-rentals',
      prepare: ['cp -R "$FIXTURES/nest-rentals/." .'],
      commands: ['cat src/rentals.controller.ts', 'leyyo convert nest --fqn velo.rentals'],
      files: [
        'src/rentals.controller.ts',
        'src/create-rental.dto.ts',
        'src/main.ts',
        'package.json',
      ],
      maxLines: 80,
    },
  ],
  related: ['doctor', 'codemod'],
  nest: 'The reverse direction has no tool; a NestJS project moves by hand, module by module.',
};
