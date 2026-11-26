/**
 * The rule-driven page (`/class-rules/`), in four parts: presets (many decorators as one)
 * and a rule (a parametric base class); a child controller mounted under many controllers, rules
 * stacked and one method changed, what a class is made of; a package of rules for an enterprise.
 * Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate rules-driven` (`commands/examples.cjs`); its outputs go into
 * `rules-driven.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const RULES_DRIVEN_SECTIONS: readonly PiiSink[] = [
  {
    id: 'presets',
    principles: ['dry'],
    level: 'beginner',
    label: 'Presets: the same decorators, written once',
    summary:
      'A field that means the same thing everywhere (a title, an amount of money, a person’s name) carries the same four or five decorators in every DTO that has it, and they drift apart: one has `@MaxLength(200)`, another `@MaxLength(255)`, a third forgot `@Trim`. `Preset(...)` makes them one decorator, `@Title`, written once in the project; a parametric one is a function (`Name(60)`). A change of the rule is one line, and every DTO follows. `leyyo generate preset Title --parts "..."` writes it.',
    examples: [
      {
        id: 'rules-presets',
        title: 'A title, an amount and a name, across the shop',
        intro: 'Three DTOs, one set of rules for each kind of field.',
        kind: 'run',
        logs: false,
        code: `import { Field, parseInput, Pii, Preset, ValidationError } from '@leyyo/core';
import { Max, MaxLength, Min, MinLength } from '@leyyo/rule-validator';
import { Trim } from '@leyyo/rule-pipe';

// src/presets.ts of the shop: written once
const Title = Preset(Field('leyyo.core.PlainText'), Trim(), MinLength(3), MaxLength(120));
const AmountEur = Preset(Field('leyyo.core.Integer'), Min(0), Max(100_000));
const PersonName = (max: number) => Preset(Field('leyyo.core.PlainText'), Trim(), MinLength(2), MaxLength(max), Pii());

class BikeDto {
  @Title model!: string;
  @AmountEur hourlyEur!: number;
}
class ShopDto {
  @Title name!: string;
  @PersonName(60) manager!: string;
}
class ReviewDto {
  @Title headline!: string;
  @PersonName(40) author!: string;
}

const bike = parseInput<BikeDto>({ model: '  Trail Blazer  ', hourlyEur: '9' }, BikeDto);
out('bike', bike);

try {
  parseInput({ name: 'Iz', manager: 'A' }, ShopDto);
} catch (e) {
  out('shop', (e as ValidationError).items.map((item) => \`\${String(item.params['path'])}: \${item.message}\`));
}

try {
  parseInput({ headline: 'Great', author: 'x'.repeat(41) }, ReviewDto);
} catch (e) {
  out('review', (e as ValidationError).items.map((item) => \`\${String(item.params['path'])}: \${item.message}\`));
}`,
      },
    ],
    nest: 'A custom decorator made with `applyDecorators(...)` of `@nestjs/common`; for class-validator fields the same, with the transforms of class-transformer beside it.',
  },
  {
    id: 'crud',
    principles: ['dry', 'convention-over-configuration'],
    level: 'beginner',
    label: 'A rule: a base class with parameters',
    summary:
      "A rule is a base class made from parameters, `defineRule(fqn, (params, Base) => class extends Base { ... })`: its routes, fields, injections and hooks go to every class that extends it. The routes of a list, an item, a create and a delete are written once as `Crud({ entity, dto })`, and a controller is one line: `class BikeController extends Crud({ entity: 'bike', dto: BikeDto }) {}`, with its own path and security. A fix in the rule is a fix in every controller built on it. `leyyo generate rule Crud` writes the file.",
    examples: [
      {
        id: 'rules-crud',
        title: 'Bikes and shops, one line each',
        intro: 'The rule keeps the records in memory here; a real one takes a repository.',
        kind: 'run',
        logs: false,
        code: `import { arrayType, defineNamespace, defineRule, Field, Input, NotFoundError, Output, toNode } from '@leyyo/core';
import { Get, Path, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.shop');

class IdDto {
  @Path() @Field('leyyo.core.PlainText') id!: string;
}
// src/rules/crud.ts: written once
const Crud = defineRule(FQN.of('Crud'), (o: { entity: string; dto: new () => object }, Base) => {
  // One store per call of the rule, so bikes and shops never mix. A real rule injects a
  // repository of the entity instead (\`inject(...)\` in the class) and keeps nothing here.
  const store = new Map<string, object>();
  class CrudApi extends Base {
    @Get() @Output(arrayType(toNode(o.dto))) list(): object[] {
      return [...store.values()];
    }
    @Get('/:id') @Input(IdDto) @Output(o.dto) one(input: IdDto): object {
      const found = store.get(input.id);
      if (found === undefined) throw new NotFoundError({ entity: o.entity, id: input.id });
      return found;
    }
    @Post() @Input(o.dto) @Output(o.dto) create(input: { id: string }): object {
      store.set(input.id, input);
      return input;
    }
  }
  return CrudApi;
});

class BikeDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') model!: string;
}
class ShopDto {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') city!: string;
}

// The controllers: one line each
@Controller({ path: '/bikes' })
@Public()
class BikeController extends Crud({ entity: 'bike', dto: BikeDto }) {}
@Controller({ path: '/shops' })
@Public()
class ShopController extends Crud({ entity: 'shop', dto: ShopDto }) {}

const app = await testKit.app({ classes: [BikeController, ShopController, HttpServerHost] });
await app.inject({ method: 'POST', path: '/bikes', body: { id: 'b-17', model: 'Trail Blazer', secret: 'dropped' } });
await app.inject({ method: 'POST', path: '/shops', body: { id: 's-1', city: 'izmir' } });
const bikes = await app.inject({ method: 'GET', path: '/bikes' });
out('bikes', bikes.body);

const shop = await app.inject({ method: 'GET', path: '/shops/s-1' });
out('shop', shop.body);

const noModel = await app.inject({ method: 'POST', path: '/bikes', body: { id: 'b-18' } });
out('without a model', noModel.status);
await app.stop();`,
      },
    ],
    nest: 'A generic base controller made by a function (a mixin returning a class); its routes work, but the DTO of a route can not take a parameter, so validation and the API document need a class per entity written by hand.',
  },
  {
    id: 'child-controller',
    principles: ['dry', 'solid-o'],
    level: 'expert',
    label: 'A child controller under many controllers',
    summary:
      'In an enterprise system the same thing hangs under many records: comments under rentals, bikes and shops; attachments under invoices and contracts; the history of every record. Written by hand it is the same routes, the same checks and the same storage in every controller, and they drift. As a rule it is written once, `Comments({ entity })`, and a controller takes it in one word: its routes appear under the controller’s own path (`/rentals/:id/comments`, `/bikes/:id/comments`), with its own input checks, and every parent keeps its comments apart. A new rule of the comments (a length, a moderation step) reaches every parent at once.',
    examples: [
      {
        id: 'rules-child-controller',
        title: 'Comments under rentals, bikes and shops',
        intro: 'One rule, three parents; each keeps its own comments.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, defineRule, Field, Input, Output } from '@leyyo/core';
import { Body, Get, Path, Post } from '@leyyo/common-http';
import { MinLength } from '@leyyo/rule-validator';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.shop');

class ParentDto {
  @Path() @Field('leyyo.core.PlainText') id!: string;
}
class NewCommentDto {
  @Path() @Field('leyyo.core.PlainText') id!: string;
  @Body() @Field('leyyo.core.PlainText') @MinLength(3) text!: string;
}
class CommentsView {
  @Field('leyyo.core.PlainText') on!: string;
  @Field('string[]') comments!: string[];
}
class CommentCountView {
  @Field('leyyo.core.Integer') count!: number;
}

// src/rules/comments.ts: written once for the whole company
const comments = new Map<string, string[]>();
const Comments = defineRule(FQN.of('Comments'), (o: { entity: string }, Base) => {
  class CommentsApi extends Base {
    @Get('/:id/comments') @Input(ParentDto) @Output(CommentsView)
    listComments(input: ParentDto): CommentsView {
      return { on: \`\${o.entity} \${input.id}\`, comments: comments.get(\`\${o.entity}:\${input.id}\`) ?? [] };
    }
    @Post('/:id/comments') @Input(NewCommentDto) @Output(CommentCountView)
    addComment(input: NewCommentDto): CommentCountView {
      const key = \`\${o.entity}:\${input.id}\`;
      comments.set(key, [...(comments.get(key) ?? []), input.text]);
      return { count: comments.get(key)?.length ?? 0 };
    }
  }
  return CommentsApi;
});

// Three parents, one word each
@Controller({ path: '/rentals' })
@Public()
class RentalController extends Comments({ entity: 'rental' }) {}
@Controller({ path: '/bikes' })
@Public()
class BikeController extends Comments({ entity: 'bike' }) {}
@Controller({ path: '/shops' })
@Public()
class ShopController extends Comments({ entity: 'shop' }) {}

const app = await testKit.app({ classes: [RentalController, BikeController, ShopController, HttpServerHost] });
const post = (path: string, text: string) => app.inject({ method: 'POST', path, body: { text } });
await post('/rentals/r-1042/comments', 'Returned with a flat tyre');
await post('/bikes/b-17/comments', 'Brakes checked');
await post('/bikes/b-17/comments', 'New chain');
const rental = await app.inject({ method: 'GET', path: '/rentals/r-1042/comments' });
out('rental', rental.body);

const bike = await app.inject({ method: 'GET', path: '/bikes/b-17/comments' });
out('bike', bike.body);

const shop = await app.inject({ method: 'GET', path: '/shops/s-1/comments' });
out('shop', shop.body);

const tooShort = await post('/shops/s-1/comments', 'ok');
out('too short', tooShort.status);
await app.stop();`,
      },
    ],
    nest: 'A `CommentsController` per parent, or one with the parent type in its path (`/:parent/:id/comments`) and a switch on it; a module of nested routes (`RouterModule`) only moves the prefix.',
  },
  {
    id: 'stacking',
    principles: ['solid-o'],
    level: 'expert',
    label: 'Rules stacked, and one method changed',
    summary:
      '`rules(...)` stacks rules into one base, each built on the ones before it: `class BikeController extends rules(Crud({ ... }), Comments({ ... })) {}` has the routes of both. A controller that needs one method otherwise writes it again (`override`) and keeps the rest; the route and its checks come from the rule. `rulesOf(cls)` tells what a class is built on, with the parameters, for tools and for the start report: which controllers have comments, which entities are exposed.',
    examples: [
      {
        id: 'rules-stacking',
        title: 'A fleet with a list of its own, and notes',
        intro: 'The list hides the bikes that are out of service; everything else is the rules’.',
        kind: 'run',
        logs: false,
        code: `import { arrayType, defineNamespace, defineRule, Field, Input, Output, rules, rulesOf, toNode } from '@leyyo/core';
import { Body, Get, Path, Post } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test';

const FQN = defineNamespace('velo.shop');

const List = defineRule(FQN.of('List'), (o: { items: () => object[]; item: new () => object }, Base) => {
  class ListApi extends Base {
    @Get() @Output(arrayType(toNode(o.item))) list(): unknown[] {
      return o.items();
    }
  }
  return ListApi;
});
class FleetBikeView {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('boolean') inService!: boolean;
}
class ParentDto {
  @Path() @Field('leyyo.core.PlainText') id!: string;
}
const notes = new Map<string, string[]>();
const Notes = defineRule(FQN.of('Notes'), (o: { entity: string }, Base) => {
  class NotesApi extends Base {
    @Get('/:id/notes') @Input(ParentDto) @Output('string[]') notes(input: ParentDto): string[] {
      return notes.get(\`\${o.entity}:\${input.id}\`) ?? [];
    }
  }
  return NotesApi;
});

const bikes = [
  { id: 'b-17', inService: true },
  { id: 'b-21', inService: false },
];
notes.set('bike:b-17', ['Brakes checked']);

@Controller({ path: '/fleet' })
@Public()
class FleetController extends rules(List({ items: () => bikes, item: FleetBikeView }), Notes({ entity: 'bike' })) {
  override list(): unknown[] {
    return super.list().filter((b) => (b as { inService: boolean }).inService); // only this changes
  }
}

const app = await testKit.app({ classes: [FleetController, HttpServerHost] });
const fleet = await app.inject({ method: 'GET', path: '/fleet' });
out('fleet', fleet.body);

const notesOfB17 = await app.inject({ method: 'GET', path: '/fleet/b-17/notes' });
out('notes', notesOfB17.body);

out('rules', rulesOf(FleetController).map((rule) => rule.fqn));
await app.stop();`,
      },
    ],
    nest: 'Mixins applied by hand, one inside the other; nothing records which a class was made of.',
  },
  {
    id: 'package',
    level: 'guru',
    label: 'A package of rules for a company',
    summary:
      'A company keeps its rules in a package of its own (`@velo/rules`): comments, attachments, the history of a record, the CRUD of its house style, each with checked parameters. A rule refuses parameters that make no sense when it is used, as a developer error with the fix, so a wrong use stops at the class, not at a call. A build that does not extend the `Base` it is given is refused too (`leyyo.core.rule.invalid-build`), so rules always stack. The teams of the company then write their controllers in a line, and a decision of the company (every comment is moderated, every list is paged) is made once.',
    examples: [
      {
        id: 'rules-package',
        title: 'Attachments, with limits checked when the rule is used',
        intro:
          'A rule of the company package; two uses, one of them wrong. A rule whose class does not extend its `Base` fails the same way, with `leyyo.core.rule.invalid-build`.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, defineRule, DeveloperError } from '@leyyo/core';
import { Get } from '@leyyo/common-http';

const FQN = defineNamespace('velo.rules');

interface AttachmentOptions {
  readonly entity: string;
  readonly maxSizeMb: number;
  readonly types: readonly string[];
}
// @velo/rules: src/attachments.ts
const Attachments = defineRule(FQN.of('Attachments'), (o: AttachmentOptions, Base) => {
  if (o.maxSizeMb <= 0 || o.maxSizeMb > 50) {
    throw new DeveloperError('velo.rules.attachments.invalid-size', \`Attachments of \${o.entity}: maxSizeMb must be 1 to 50\`, {
      entity: o.entity,
      hint: 'The company stores attachments of at most 50 MB; larger files go to the archive service.',
      fix: 'Give maxSizeMb between 1 and 50, e.g. Attachments({ entity, maxSizeMb: 10, types }).',
    });
  }
  class AttachmentsApi extends Base {
    @Get('/:id/attachments') attachments() {
      return { entity: o.entity, maxSizeMb: o.maxSizeMb, types: o.types };
    }
  }
  return AttachmentsApi;
});

// An application of the company
Attachments({ entity: 'invoice', maxSizeMb: 10, types: ['application/pdf'] }); // accepted
try {
  Attachments({ entity: 'contract', maxSizeMb: 500, types: ['application/pdf'] });
} catch (e) {
  const error = e as DeveloperError;
  out('code', error.code);
  out('fix', error.params['fix']);
}`,
      },
    ],
    nest: 'A shared library of base controllers and decorators, checked by code review; a wrong option is found by a call.',
  },
];

/** The tools of the page, side by side. */
export const RULE_TOOLS: readonly { tool: string; makes: string; use: string }[] = [
  {
    tool: 'Preset(...decorators)',
    makes: 'one decorator from many',
    use: '`@Title`, `@AmountEur`, `@PersonName(60)` on fields',
  },
  {
    tool: 'defineRule(fqn, (params, Base) => class extends Base { ... })',
    makes: 'a base class with parameters: routes, fields, injections, hooks',
    use: '`class BikeController extends Crud({ entity, dto }) {}`',
  },
  {
    tool: 'rules(...parts)',
    makes: 'one base from several rules, stacked',
    use: '`extends rules(Crud({ ... }), Comments({ ... }))`',
  },
  {
    tool: 'rulesOf(cls)',
    makes: 'what a class is built on, with the parameters',
    use: 'tools, reports, checks of the start',
  },
  {
    tool: 'leyyo generate rule / preset',
    makes: 'the file of a rule or a preset',
    use: '`src/rules/`, `src/presets/`',
  },
];
