/**
 * The comparison cards of the site, written down in common-mono `docs/site-home.md`. The landing
 * page shows the cards with `isOnLanding`; "Side by side with NestJS" shows them all.
 */

/** A tag of the cards, with the everyday answer the landing page asks with. */
export const TAGS = [
  { tag: 'short-code', answer: 'Less code', hint: 'Ship the same with fewer lines' },
  { tag: 'security', answer: 'Safe by default', hint: 'Nothing leaks by accident' },
  { tag: 'observability', answer: 'See production', hint: 'Logs, traces and ids that join' },
  { tag: 'portability', answer: 'Run anywhere', hint: 'Express, Fastify, Lambda…' },
  { tag: 'cold-start', answer: 'Lean start', hint: "Load only what's used" },
  {
    tag: 'standardization',
    answer: 'One way for every team',
    hint: 'Same shapes in every service',
  },
  { tag: 'modernity', answer: 'Modern TypeScript', hint: 'Standard decorators, no flags' },
] as const;

/** A tag of a card. */
export type CardTag = (typeof TAGS)[number]['tag'];

/** One file of a side: its name above the box, its language for highlighting, its code. */
export interface CardFile {
  readonly file: string;
  readonly lang: string;
  readonly code: string;
}

/** One side of a card: who it is, its files, and one line of result. */
export interface CardSide {
  readonly label: string;
  readonly files: readonly CardFile[];
  readonly result: string;
}

/** A comparison card. */
export interface Card {
  readonly id: string;
  readonly title: string;
  readonly situation: string;
  readonly tags: readonly CardTag[];
  readonly isOnLanding: boolean;
  /**
   * The NestJS release the NestJS side was checked against (`12.5`); every card says it, so a
   * reader knows what was compared.
   */
  readonly nestVersion: string;
  readonly nest: CardSide;
  readonly leyyo: CardSide;
}

export const CARDS: readonly Card[] = [
  // 'A full API from one entity' (cards 3 and 4 of common-mono docs/site-home.md) was taken out on
  // 2026-11-19: card 4 waits for its recheck against NestJS 12.5. Only cards checked against 12.5
  // are shown.
  // 'Output is a whitelist' was taken out on 2026-11-19: NestJS 12's
  // StandardSchemaSerializerInterceptor checks the output against a schema. Rewrite it for that
  // path (common-mono docs/site-home.md, card 1) before it comes back.
  {
    id: 'pii',
    title: 'Personal data, marked once, safe everywhere',
    situation: 'The same user in a log line, an error and a value logged on its own.',
    tags: ['security', 'short-code'],
    isOnLanding: true,
    nestVersion: '12.5',
    nest: {
      label: 'NestJS + nestjs-pino',
      files: [
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `LoggerModule.forRoot({
  pinoHttp: { redact: ['user.email', 'user.phone'] },
});`,
        },
        {
          file: 'log',
          lang: 'text',
          code: `order.user.email=jane@x.com
EmailTaken email=jane@x.com
lookup=jane@x.com`,
        },
      ],
      result: 'A path not on the list, an error param, a bare value: each leaks on its own.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'user.dto.ts',
          lang: 'ts',
          code: `interface UserDto {
  email: Email & leyyo.Pii;
  phone: string & leyyo.Pii<{ mask: 'partial' }>;
}`,
        },
        {
          file: 'log',
          lang: 'text',
          code: `order.user.email=j***@x.com
EmailTakenError email=[Redacted]
lookup=[Redacted]`,
        },
      ],
      result: 'The type says it once: logs and error params are masked by type, wherever they go.',
    },
  },
  {
    id: 'correlation',
    title: 'One correlation id, every hop',
    situation: 'Orders calls billing over HTTP and publishes an event; mail consumes it and fails.',
    tags: ['observability', 'short-code'],
    isOnLanding: true,
    nestVersion: '12.5',
    nest: {
      label: 'NestJS + nestjs-cls',
      files: [
        {
          file: 'at every hop',
          lang: 'ts',
          code: `this.http.post(url, body, {
  headers: { 'x-correlation-id': this.cls.get('correlationId') },
});

this.client.emit('orders.order-created', {
  correlationId: this.cls.get('correlationId'),
  data: order,
});

@EventPattern('orders.order-created')
handle(@Payload() msg: OrderEvent) {
  this.cls.set('correlationId', msg.correlationId);
}`,
        },
        {
          file: 'logs',
          lang: 'text',
          code: `orders   cid=7f3a
billing  cid=7f3a
mail     cid=(none)`,
        },
      ],
      result: 'Every hop copies it by hand; one forgotten hop breaks the chain.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'at every hop',
          lang: 'ts',
          code: `// nothing to write: HTTP, gRPC, brokers,
// cron and the CLI carry it
await billing.charge(input);
await main.publish('orders.order-created', { key: order.id, data: order });`,
        },
        {
          file: 'logs',
          lang: 'text',
          code: `orders   cid=7f3a
billing  cid=7f3a
mail     cid=7f3a`,
        },
      ],
      result:
        'The transports write and read it; every handler runs in that context, with traceparent.',
    },
  },
  {
    id: 'serverless',
    title: 'Serverless without a wrapper',
    situation: 'The same routes as an AWS Lambda function.',
    tags: ['portability', 'cold-start', 'short-code'],
    isOnLanding: true,
    nestVersion: '12.5',
    nest: {
      label: 'NestJS + serverless-express',
      files: [
        {
          file: 'lambda.ts',
          lang: 'ts',
          code: `let server: Handler;

async function bootstrap(): Promise<Handler> {
  const app = await NestFactory.create(AppModule);
  await app.init();
  const expressApp = app.getHttpAdapter().getInstance();
  return serverlessExpress({ app: expressApp });
}

export const handler: Handler = async (event, context, callback) => {
  server = server ?? (await bootstrap());
  return server(event, context, callback);
};`,
        },
      ],
      result: 'Express boots inside the function; each event becomes a fake Node request and back.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'lambda.ts',
          lang: 'ts',
          code: `AwsLambdaProvider.create().http({ contextPath: 'orders-api' }).attach();

export const handler = AwsLambdaProvider.handler();`,
        },
      ],
      result:
        'The event goes straight in. Express, Fastify, bare Node, Azure and GCP: one line each.',
    },
  },
  {
    id: 'types-stay-types',
    title: 'Types stay types',
    situation: 'The same entity after tsc: what Node.js loads with it.',
    tags: ['modernity', 'cold-start'],
    isOnLanding: true,
    nestVersion: '12.5',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'order.entity.js',
          lang: 'js',
          code: `import { Column, Entity } from 'typeorm';
import { IsEnum, IsInt } from 'class-validator';
import { OrderStatus } from './order-status.enum.js';
__decorate([
  Column({ type: 'enum', enum: OrderStatus }),
  IsEnum(OrderStatus),
  __metadata("design:type", String)
], Order.prototype, "status", void 0);`,
        },
      ],
      result: 'emitDecoratorMetadata and enum values load your own files first: import cycles.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.js',
          lang: 'js',
          code: `import { Infer } from '@leyyo/core';
import { Entity, Filterable, Sortable } from '@leyyo/entity';
// OrderStatus, Integer: erased`,
        },
      ],
      result: 'Standard TC39 decorators; the types are found by name at first use.',
    },
  },
  {
    // Card 44 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-19. Nest has
    // no relation layer: its best form is the ORM's join with select and a batched call by hand.
    id: 'relations',
    title: 'Relations without joins, N+1 or stale names',
    situation:
      '100 order lines with their bike model and branch; the models live in another service.',
    tags: ['standardization', 'short-code'],
    isOnLanding: false,
    nestVersion: '12.5',
    nest: {
      label: 'NestJS + TypeORM + @nestjs/axios',
      files: [
        {
          file: 'order-line.service.ts',
          lang: 'ts',
          code: `const lines = await this.lines.find({
  relations: { branch: true },
  select: { id: true, quantity: true, modelId: true, branch: { id: true, name: true } },
  take: 100,
});
const ids = [...new Set(lines.map((l) => l.modelId))];
const { data } = await firstValueFrom(
  this.http.post<ModelPairDto[]>(\`\${CATALOG_URL}/models/pairs\`, { ids }),
);
const byId = new Map(data.map((m) => [m.id, m]));
return lines.map(({ modelId, ...l }) => ({ ...l, model: byId.get(modelId) }));`,
        },
        {
          file: 'catalog: models.controller.ts',
          lang: 'ts',
          code: `@Post('pairs')
pairs(@Body() { ids }: IdsDto): Promise<ModelPairDto[]> {
  return this.models.find({ where: { id: In(ids) }, select: { id: true, name: true } });
}
// IdsDto and ModelPairDto: by hand, in both services`,
        },
      ],
      result:
        'A join for the branch, a route, two DTOs and a merge for the model, per relation. A model that is gone: model: undefined.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order-line.ts',
          lang: 'ts',
          code: `@Entity('com.velo.sales.OrderLine')
class OrderLine {
  @Field('object') @Relation(() => BikeModel) model!: { id: string };
  @Field('object') @Relation(() => Branch) branch!: { id: string };
  @Field('integer') quantity!: number;
}

// main.ts, once: the catalog's own entity, through its @Remote
pairSources.remote(BikeModel, inject(BikeModelRemote));`,
        },
        {
          file: 'order-line.service.ts',
          lang: 'ts',
          code: `const views = await lines.views(docs);
// [{ model: { id: 'corvelli-rondine', name: 'Rondine' },
//    branch: { id: 'velo-istanbul', name: 'Velo Kadıköy' }, quantity: 2 }, ...]
// a model that is gone: { id: 'corvelli-gheppio', name: '?corvelli-gheppio' }`,
        },
      ],
      result:
        'Only ids are stored; one read per target for the whole list. Names are never stale, the pair routes are made.',
    },
  },
];
