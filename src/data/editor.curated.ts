/**
 * The editor support page (`/editor/`), in four parts: the TypeScript language service
 * plugin of `@leyyo/cli-ts` and the editor features the packages bring (`"leyyo": { "editor" }`), here those
 * of `@leyyo/core`: FQNs, environment keys of config sections, the types of call context fields.
 * The plugin runs inside the editor's tsserver, so the examples quote the code of the tests that
 * check it (a real tsserver in `cli-mono/workspaces/ts/test/plugin.test.ts`, the core's entry in
 * `common-mono/workspaces/core/test/editor.test.ts`), and their results are the messages those
 * tests expect, word for word.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const EDITOR_SECTIONS: readonly PiiSink[] = [
  {
    id: 'setup',
    level: 'build',
    label: 'The plugin, in the editor’s own TypeScript',
    summary:
      '`@leyyo/cli-ts` is a TypeScript language service plugin: it gives completions, warnings and quick fixes in VS Code and IntelliJ, inside the TypeScript the editor already runs, with no extension to install. It holds no rules of its own: each package that wants editor features names a module in its package.json (`"leyyo": { "editor" }`), and the plugin loads the ones of the project’s dependencies. Its warnings have the source `leyyo` and the rule at the end; a fix changes the editor’s buffers, never a file behind its back.',
    examples: [
      {
        id: 'editor-setup',
        title: 'Get leyyo’s hints in the editor you already use',
        intro:
          'Half of Velo’s developers use VS Code, the other half IntelliJ, and nobody wanted one more extension to keep up to date. The plugin runs inside the TypeScript both editors already run. `leyyo editor` writes it into the tsconfig and points VS Code to the project’s TypeScript; the two lines by hand do the same.',
        kind: 'code',
        source: 'cli-mono/workspaces/ts/README.md',
        result:
          'the plugin loads with the project’s TypeScript; the tsserver log shows lines starting with [@leyyo/cli-ts]',
        code: `# once per project
npm install --save-dev @leyyo/cli-ts @leyyo/cli
leyyo editor

// tsconfig.base.json (or tsconfig.json), what leyyo editor writes
{
  "compilerOptions": {
    "plugins": [{ "name": "@leyyo/cli-ts" }]
  }
}

// .vscode/settings.json: VS Code loads plugins only with the project's TypeScript
{ "typescript.tsdk": "node_modules/typescript/lib" }`,
      },
    ],
    nest: 'The Nest CLI has a TypeScript compiler plugin for Swagger; in the editor there is nothing of the framework’s own.',
  },
  {
    id: 'fqn',
    level: 'build',
    label: 'FQNs',
    summary:
      "In `FQN.of('…')` the plugin completes the name of what the FQN is given to (the class, the literal, the unit), and in `@Fqn('…')` the prefix of the namespace with the class name. It warns when an FQN does not end with the name of its class (`leyyo.fqn.name`, with the fix that puts it in), when one is defined at two places of the package (`leyyo.fqn.twice`, which would fail at the start) and when `FQN` is used without `src/leyyo/namespace.ts` (`leyyo.fqn.scope`, with the fix that writes it). A use of an FQN is never checked, only a definition, but it is followed (since `@leyyo/cli-ts` 2.0.49): the references of a class with an FQN take the strings that name it as a whole (`@Field(\'velo.orders.Extra[]\')`, `\'List<velo.orders.Extra>\'`), go to definition goes from such a string to the class, and renaming the class renames its name in those strings when the FQN ends with it (`\'velo.orders.Extra[]\'` becomes `\'velo.orders.Addon[]\'`). In CI the same names are kept by `@leyyo/cli-eslint`: `leyyo/prefer-fqn-of` (`warn`, a suggestion) for an FQN of the package typed by hand; `leyyo/fqn-short-form` (`warn`, fixed by `--fix`) for `FQN.of('OrderService')` on the class `OrderService`, which is `FQN`; `leyyo/error-def-fqn` (`warn`, fixed by `--fix`) for `@ErrorDef({ fqn, message })`, which becomes `@ErrorDef(FQN, { message })`; and `leyyo/namespace-private` (`error`, no fix) for a module that re-exports `FQN` or `src/leyyo/namespace.ts`.",
    examples: [
      {
        id: 'editor-fqn',
        title: 'Catch a renamed class whose FQN stayed behind',
        intro:
          'Someone renamed `OutOfStock` to `OutOfStockError` and left the FQN as it was; another typed a DTO’s FQN by hand and shortened it. Both would have shown up as odd names in the error catalog and the API document. The editor underlines them while the file is open and offers the fix. The messages are the ones a real tsserver gives in the plugin’s tests.',
        kind: 'code',
        source: 'cli-mono/workspaces/ts/test/plugin.test.ts',
        result:
          "the FQN 'OutOfStock' does not end with the class name OutOfStockError (leyyo.fqn.name)\nthe FQN 'velo.orders.Line' does not end with the class name LineDto (leyyo.fqn.name)\nquick fix: leyyo-fqn-name",
        code: `// src/errors/out-of-stock.error.ts
import { ConflictError, ErrorDef } from '@leyyo/core';
import { FQN } from '../leyyo/namespace.ts';

// renamed from OutOfStock; the FQN was not
@ErrorDef(FQN.of('OutOfStock'), { message: 'Out of stock' })
export class OutOfStockError extends ConflictError {}

// typed by hand, and shortened
@Fqn('velo.orders.Line')
export class LineDto {}

// a use, not a definition: never checked
export const fail = (): string => FQN.of('Other');`,
      },
    ],
    nest: 'No FQNs: a provider token is a class or a string, and a typo in a string token is found when the application starts.',
  },
  {
    id: 'env',
    level: 'scale',
    label: 'Environment keys of a config section',
    summary:
      "The core warns, in the TypeScript file of a `@Config` section, about every required field whose key (its aliases and fallback too) is in neither `.env` nor `.env.example` of the package, with the fix that adds `KEY=` to `.env.example`: a missing key is seen while writing the class, not at the start of a deploy. Optional fields, defaults, `onDemand` sections and switchable ones turned `off` are skipped. In `@Config(fqn, { prefix: '…' })` it completes the prefix from the class name and from the env keys no section claims yet.",
    examples: [
      {
        id: 'editor-env',
        title: 'See the missing database keys while writing the config class',
        intro:
          'A developer added a password and a pool size to the orders database config. On the old setup the first deploy to staging would have failed on them, one key at a time. Here the editor says so in the class itself, and its fix adds `KEY=` lines to `.env.example`. The `.env` has the host and `PGDATABASE`; `.env.example` has neither the password nor the pool size.',
        kind: 'code',
        source: 'common-mono/workspaces/core/test/editor.test.ts',
        result:
          'leyyo.env.missing: ORDERS_DB_PASSWORD is required, but set in none of .env, .env.example\nleyyo.env.missing: ORDERS_DB_POOL_MAX is required, but set in none of .env, .env.example',
        code: `// src/config/orders-db.config.ts
class PoolDto {
  @Field('leyyo.core.Integer')
  max!: number;
}

@Config(FQN, { prefix: 'ORDERS_DB' })
export class OrdersDbConfig {
  @Field('leyyo.core.PlainText')
  host!: string;

  @Field('leyyo.core.PlainText')
  @Secret()
  password!: string;

  @Field('leyyo.core.PlainText')
  @Alias('PGDATABASE')
  database!: string;

  @Field('leyyo.core.PlainText')
  schema?: string;

  @Field(PoolDto)
  pool!: PoolDto; // its max is ORDERS_DB_POOL_MAX
}

// .env
ORDERS_DB_HOST=db.velo.example
PGDATABASE=orders`,
      },
    ],
    nest: "`ConfigService.get('ORDERS_DB_PASSWORD')` is a string the editor knows nothing of; a missing key is found by the Joi schema when the application starts.",
  },
  {
    id: 'context',
    level: 'scale',
    label: 'Types of the call context fields',
    summary:
      "In a schema of `defineAslRules`, the core completes the type names: the built-in ones, those the package defines and those of its dependencies, read from their manifests. A type name nobody defines is a warning (`leyyo.ctx.type`) at once, instead of an error the first time the field is written while a call runs. The field names are left to TypeScript, which already checks them against the interface of the context.\n\n**Types and decorators of the classes.** The same check reads the type of `@Field('…')`, `@Input('…')`, `@Output('…')` and `@InputFor(mediaType, '…')`: a type nobody defines is `leyyo.type.name`, which the type registry would refuse only when the class is first used. And a decorator imported from a package on a target its manifest does not name (`@Post()` on a field, `@Body()` on a class) is `leyyo.decorator.target`: the decorators of Leyyo are typed for every target, so TypeScript takes them, and the registry refuses them only when the class is defined. A relative import and a decorator without targets in its manifest are left alone.",
    examples: [
      {
        id: 'editor-context',
        title: 'Spot a typo in a context type before a call writes the field',
        intro:
          'The order context of the shop names a type for each field, and a typo there used to wait for the first call that wrote the field. Now the editor knows every type the package and its dependencies define, from their manifests: `velo.catalog.BikeKind` and `velo.catalog.FrameSize` come from `@velo/catalog`. Three names below are wrong; the others pass.',
        kind: 'code',
        source: 'common-mono/workspaces/core/test/editor.test.ts',
        result:
          "leyyo.ctx.type: channel of FQN.of('OrderCtx'): the type 'velo.orders.OrderChanel' is not defined in velo.orders\nleyyo.ctx.type: size of FQN.of('OrderCtx'): the type 'velo.catalog.FrameSise' is not defined in velo.catalog\nleyyo.ctx.type: legacy of FQN.of('OrderCtx'): 'text' is not a built-in type",
        code: `// src/orders/order.context.ts
export const OrderChannelItems = ['web', 'shop'] as const;
defineLiteral(OrderChannelItems, FQN.of('OrderChannel'));

export const orderCtx = defineAslRules<OrderFields>(FQN.of('OrderCtx'), {
  shopId: { type: 'leyyo.core.PlainText', setOnce: true },
  channel: 'velo.orders.OrderChanel', // one n short
  kind: 'List<velo.catalog.BikeKind>',
  size: { type: 'velo.catalog.FrameSise' }, // an s for a z
  legacy: 'text', // from another framework
  other: 'velo.billing.Invoice | null',
});`,
      },
    ],
    nest: 'nestjs-cls keeps a typed store; its values are not checked against types at all.',
  },
  {
    id: 'contracts',
    level: 'scale',
    label: 'A controller against its contract',
    summary:
      'The editor entry of `@leyyo/server` checks every `@Controller` against the contract it extends. A route of the contract the controller does not override (`leyyo.http.contract-method`) would answer every call with a developer error; the quick fix writes the missing methods with the contract’s signature and a `TODO`. An override with route decorators of its own (`leyyo.http.contract-route`) would serve another route than the one the clients and the API document call; the fix removes them. A contract read from a published types package has no decorators there, so all its public methods count.',
    examples: [
      {
        id: 'editor-contracts',
        title: 'Keep the bike controller on the contract the app calls',
        intro:
          'The mobile app calls the bike service through its contract, `BikeApi`. A developer wrote the controller, gave `one` a path that looked nicer, and had not got to `book` yet. Both would have reached the app as failures; the editor flags both, with the fixes. The contract has `one` and `book`; the controller writes only `one`, on a path of its own.',
        kind: 'code',
        source: 'server-mono/workspaces/base/README.md',
        result:
          'leyyo.http.contract-method: BikeApi.book is not overridden, so a call answers leyyo.http.not-implemented (quick fix: add the method)\nleyyo.http.contract-route: BikeController.one has route decorators of its own; the clients call the contract’s route (quick fix: remove them)',
        code: `// bikes-types/src/bike.api.ts
@HttpApi('/bikes')
export class BikeApi {
  @Get('/:bikeId')
  @Input(BikeIdDto)
  @Output(BikeDto)
  one(input: BikeIdDto): Promise<BikeDto> {
    return contract(input);
  }

  @Post('/:bikeId/rentals')
  @Input(BookDto)
  @Output(RentalDto)
  book(input: BookDto): Promise<RentalDto> {
    return contract(input);
  }
}

// bikes-service/src/bike.controller.ts
@Controller()
export class BikeController extends BikeApi {
  @Get('/bike/:bikeId') // a path that looked nicer
  override async one(input: BikeIdDto): Promise<BikeDto> { ... }
  // book is missing
}`,
      },
    ],
    nest: 'Nothing ties a controller to a client; a route the client calls and the controller does not serve is a 404 found by a call.',
  },
  {
    id: 'areas',
    level: 'scale',
    label: 'The features of the areas',
    summary:
      'Each area brings its own: `@leyyo/entity` completes the fields of an entity where a query names them (`select`, `where` only with `@Filterable`, `orderBy` only with `@Sortable`, `findBy` only with `@Unique`) and warns of a name that is none, or of a validator that refuses every value of its field’s type; `@leyyo/common-i18n` completes text keys and warns of an error class with no English text, with the fix that writes it; `@leyyo/grpc` compares a contract with its `.proto` (methods, streams, messages, field types); `@leyyo/server` marks a route whose `:param` no `@Path()` field reads as an error (`leyyo.http.path-param`, since 2.0.166), so a renamed field shows before the route answers 500; `@leyyo/core` warns of a class named in a decorator that only `import type` reaches (`leyyo.type.unloaded`, since 2.0.312), which the start would refuse. They read the source and the files of the project, never run it.',
    examples: [
      {
        id: 'editor-areas',
        title: 'Fix the bike list query before it reaches the database',
        intro:
          'The station page lists the bikes in stock. Its first query had a misspelt field and filtered on one the entity does not let you filter, and the new error had no English text yet. The editor caught all three while the file was open. `Bike` has `model` and `hourlyEur` (filterable), but `stock` is not filterable.',
        kind: 'code',
        source: 'entity-mono/workspaces/base/README.md, common-mono/workspaces/i18n/README.md',
        result:
          'leyyo.entity.field: modle is no field of velo.catalog.Bike\nleyyo.entity.filterable: stock is not @Filterable\nleyyo.i18n.error-text: velo.catalog.OutOfStockError has no text in src/assets/i18n/en.json under velo.catalog.error (quick fix: insert "Out of stock")',
        code: `// src/stations/station-bikes.service.ts
const bikes = await bikeRepo.list({
  select: ['modle', 'hourlyEur'],
  where: [{ name: 'stock', op: 'gt', values: [0] }],
});

@ErrorDef(FQN)
export class OutOfStockError extends ConflictError {}`,
      },
    ],
    nest: 'A misspelt column in a query builder or a filter is found by the database at run time.',
  },
  {
    id: 'own-entry',
    level: 'extend',
    label: 'Editor features of your own package',
    summary:
      'A package brings completions, warnings and quick fixes for its own area by naming a module in its package.json, `"leyyo": { "editor": { "entry": "./dist/editor.js" } }`, which exports an `EditorEntry`. The plugin finds it in the dependencies of the project without running the package, and loads it on the project’s versions. Every method is optional and synchronous, reads the file and its program only and answers plain objects: `completions`, `diagnostics` (a rule, a message, where) and `fixes` (text edits the editor applies). It uses the `ts` it is given, never an imported `typescript`, and never writes a file; an entry that throws is logged and left out, and the editor goes on.',
    examples: [
      {
        id: 'editor-own-entry',
        title: 'Give your own package’s keys the same hints',
        intro:
          "Velo’s catalog package looks things up by key (`catalog.find('frame.color')`), and a British spelling once cost an afternoon. Its team added an editor entry to the package, so every project that installs it gets the warning, and the plugin loads it with nothing to configure. A key given to `catalog.find('…')` must be one of the keys of the catalog file.",
        kind: 'code',
        source: 'cli-mono/workspaces/ts/README.md',
        result:
          'velo.catalog.key: frame.colour is no key of the catalog; did you mean frame.color? (quick fix: velo-catalog-key)',
        code: `// package.json of @velo/catalog
{ "leyyo": { "editor": { "entry": "./dist/editor.js" } } }

// src/editor.ts
import type { EditorEntry } from '@leyyo/cli-ts';
import { keys } from './catalog-keys.ts';

export const editor: EditorEntry = {
  name: '@velo/catalog',
  completions: (context, position) => keys.map((name) => ({ name, kind: 'string' })),
  diagnostics: ({ ts, sourceFile }) => {
    const found = [];
    const visit = (node) => {
      if (ts.isStringLiteral(node) && isCatalogFindArgument(ts, node) && !keys.includes(node.text)) {
        found.push({ rule: 'velo.catalog.key', message: \`\${node.text} is no key of the catalog\`, severity: 'warning', start: node.getStart(), length: node.getWidth() });
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    return found;
  },
};`,
      },
    ],
    nest: 'An extension of each editor, or a TypeScript plugin of your own; nothing loads the plugins of the libraries a project uses.',
  },
];
