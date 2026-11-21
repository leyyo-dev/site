/**
 * The editor support page (`/platform/editor/`): the TypeScript language service plugin of
 * `@leyyo/cli-ts` and the editor features the packages bring (`"leyyo": { "editor" }`), here those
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
    label: 'The plugin, in the editor’s own TypeScript',
    summary:
      '`@leyyo/cli-ts` is a TypeScript language service plugin: it gives completions, warnings and quick fixes in VS Code and IntelliJ, inside the TypeScript the editor already runs, with no extension to install. It holds no rules of its own: each package that wants editor features names a module in its package.json (`"leyyo": { "editor" }`), and the plugin loads the ones of the project’s dependencies. Its warnings have the source `leyyo` and the rule at the end; a fix changes the editor’s buffers, never a file behind its back.',
    examples: [
      {
        id: 'editor-setup',
        title: 'One command, or two lines by hand',
        intro:
          '`leyyo editor` writes the plugin into the tsconfig and points VS Code to the project’s TypeScript.',
        kind: 'code',
        source: 'cli-mono/workspaces/ts/README.md',
        result:
          'the plugin loads with the project’s TypeScript; the tsserver log shows lines starting with [@leyyo/cli-ts]',
        code: `npm install --save-dev @leyyo/cli-ts @leyyo/cli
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
    label: 'FQNs',
    summary:
      "In `FQN.of('…')` the plugin completes the name of what the FQN is given to (the class, the literal, the unit), and in `@Fqn('…')` the prefix of the namespace with the class name. It warns when an FQN does not end with the name of its class (`leyyo.fqn.name`, with the fix that puts it in), when one is defined at two places of the package (`leyyo.fqn.twice`, which would fail at the start) and when `FQN` is used without `src/namespace.ts` (`leyyo.fqn.scope`, with the fix that writes it). A use of an FQN is never checked, only a definition.",
    examples: [
      {
        id: 'editor-fqn',
        title: 'Two FQNs that do not end with their class',
        intro:
          'Checked through a real tsserver started on a project with the plugin in its tsconfig.',
        kind: 'code',
        source: 'cli-mono/workspaces/ts/test/plugin.test.ts',
        result:
          "the FQN 'OutOfStock' does not end with the class name OutOfStockError (leyyo.fqn.name)\nthe FQN 'velo.orders.Line' does not end with the class name LineDto (leyyo.fqn.name)\nquick fix: leyyo-fqn-name",
        code: `import { ConflictError, ErrorDef } from '@leyyo/core';
import { FQN } from '../namespace.ts';

@ErrorDef({ message: 'Out of stock', fqn: FQN.of('OutOfStock') })
export class OutOfStockError extends ConflictError {}

@Fqn('velo.orders.Line')
export class LineDto {}

// A use, not a definition: never checked.
export const fail = (): string => FQN.of('Other');`,
      },
    ],
    nest: 'No FQNs: a provider token is a class or a string, and a typo in a string token is found when the application starts.',
  },
  {
    id: 'env',
    label: 'Environment keys of a config section',
    summary:
      "The core warns, in the TypeScript file of a `@Config` section, about every required field whose key (its aliases and fallback too) is in neither `.env` nor `.env.example` of the package, with the fix that adds `KEY=` to `.env.example`: a missing key is seen while writing the class, not at the start of a deploy. Optional fields, defaults, `onDemand` sections and switchable ones turned `off` are skipped. In `@Config(fqn, { prefix: '…' })` it completes the prefix from the class name and from the env keys no section claims yet.",
    examples: [
      {
        id: 'editor-env',
        title: 'The orders database, with two keys nobody set',
        intro:
          'The `.env` has the host and `PGDATABASE`; `.env.example` has neither the password nor the pool size.',
        kind: 'code',
        source: 'common-mono/workspaces/core/test/editor.test.ts',
        result:
          'leyyo.env.missing: ORDERS_DB_PASSWORD is required, but set in none of .env, .env.example\nleyyo.env.missing: ORDERS_DB_POOL_MAX is required, but set in none of .env, .env.example',
        code: `class PoolDto {
  @Field('leyyo.core.Integer') max!: number;
}

@Config(FQN.of('OrdersDbConfig'), { prefix: 'ORDERS_DB' })
export class OrdersDbConfig {
  @Field('leyyo.core.PlainText') host!: string;
  @Field('leyyo.core.PlainText') @Secret() password!: string;
  @Field('leyyo.core.PlainText') @Alias('PGDATABASE') database!: string;
  @Field('leyyo.core.PlainText') schema?: string;
  @Field(PoolDto) pool!: PoolDto;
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
    label: 'Types of the call context fields',
    summary:
      'In a schema of `defineAslRules`, the core completes the type names: the built-in ones, those the package defines and those of its dependencies, read from their manifests. A type name nobody defines is a warning (`leyyo.ctx.type`) at once, instead of an error the first time the field is written while a call runs. The field names are left to TypeScript, which already checks them against the interface of the context.',
    examples: [
      {
        id: 'editor-context',
        title: 'Three type names with a typo',
        intro:
          '`velo.catalog.BikeKind` and `velo.catalog.FrameSize` come from the manifest of the `@velo/catalog` dependency.',
        kind: 'code',
        source: 'common-mono/workspaces/core/test/editor.test.ts',
        result:
          "leyyo.ctx.type: channel of FQN.of('OrderCtx'): the type 'velo.orders.OrderChanel' is not defined in velo.orders\nleyyo.ctx.type: size of FQN.of('OrderCtx'): the type 'velo.catalog.FrameSise' is not defined in velo.catalog\nleyyo.ctx.type: legacy of FQN.of('OrderCtx'): 'text' is not a built-in type",
        code: `export const OrderChannelItems = ['web', 'shop'] as const;
defineLiteral(OrderChannelItems, FQN.of('OrderChannel'));

export const orderCtx = defineAslRules<OrderFields>(FQN.of('OrderCtx'), {
  shopId: { type: 'leyyo.core.PlainText', setOnce: true },
  channel: 'velo.orders.OrderChanel',
  kind: 'List<velo.catalog.BikeKind>',
  size: { type: 'velo.catalog.FrameSise' },
  legacy: 'text',
  other: 'velo.billing.Invoice | null',
});`,
      },
    ],
    nest: 'nestjs-cls keeps a typed store; its values are not checked against types at all.',
  },
];
