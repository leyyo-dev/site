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
  { tag: 'cold-start', answer: 'Fast cold starts', hint: "Load only what's used" },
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
  readonly nest: CardSide;
  readonly leyyo: CardSide;
}

export const CARDS: readonly Card[] = [
  {
    id: 'entity-api',
    title: 'A full API from one entity',
    situation: 'List, filter, sort and page orders, safe for input from the browser.',
    tags: ['standardization', 'short-code', 'security'],
    isOnLanding: true,
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'order-filter.dto.ts',
          lang: 'ts',
          code: `class PageQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limit = 20;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  offset = 0;
}

class FilterCondition {
  @IsIn(['status', 'total']) name: string;
  @IsIn(['eq', 'in', 'gt', 'lt']) op: string;
  @IsOptional() @IsArray() values?: unknown[];
}

class OrderFilterDto {
  @IsOptional() @ValidateNested({ each: true })
  @Type(() => FilterCondition)
  where?: FilterCondition[];
}
// + Page<T>, an ApiPage() decorator for Swagger,
//   a query branch per operator, the controller`,
        },
      ],
      result: '?limit=500 → 400. Forget one @Type and where is not checked at all.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.ts',
          lang: 'ts',
          code: `@Entity('com.acme.orders.Order')
@Infer()
class Order {
  @Filterable()
  status!: OrderStatus;

  @Filterable() @Sortable()
  total!: Integer;
}

@HttpApi('/orders')
export class OrderApi extends EntityApi(Order) {}

@Controller()
export class OrderController extends EntityController(OrderApi, Order) {}`,
        },
      ],
      result:
        'Zero handler code. limit is corrected to 100; a field or operator not allowed is a 422.',
    },
  },
  {
    id: 'output-whitelist',
    title: 'Output is a whitelist',
    situation:
      'Next month someone adds resetToken to the users table. What does GET /users/42 send?',
    tags: ['security'],
    isOnLanding: true,
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'user.entity.ts',
          lang: 'ts',
          code: `class UserEntity {
  id: string;
  email: string;
  @Exclude() passwordHash: string;
  resetToken: string; // new
}`,
        },
        { file: 'answer', lang: 'json', code: `{ "id": "42", "email": "…", "resetToken": "…" }` },
      ],
      result:
        'A list of what to hide: a new field leaks; a plain object (Prisma) leaks every column.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'user.dto.ts',
          lang: 'ts',
          code: `interface UserDto {
  id: string;
  email: Email;
}`,
        },
        { file: 'answer', lang: 'json', code: `{ "id": "42", "email": "…" }` },
      ],
      result: 'A list of what to send: nothing new leaves.',
    },
  },
  {
    id: 'pii',
    title: 'Personal data, marked once, safe everywhere',
    situation: 'The same user in a log line, an error and a value logged on its own.',
    tags: ['security', 'short-code'],
    isOnLanding: true,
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
];
