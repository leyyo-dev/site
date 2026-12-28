/**
 * The comparison cards of the site, written down in common-mono `docs/site-home.md`. The landing
 * page shows the cards with `isOnLanding`; "Side by side with NestJS" shows them all.
 */

import { sampleTool, type SampleRef } from './samples';
import type { LineRange } from './versions';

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
  // Decided by Claude, 2026-11-20, user may revise.
  {
    tag: 'operations',
    answer: 'Calm in production',
    hint: 'Warnings, shutdown, config, consumers',
  },
] as const;

/** A tag of a card. */
export type CardTag = (typeof TAGS)[number]['tag'];

/** One file of a side: its name above the box, its language for highlighting, its code. */
export interface CardFile {
  readonly file: string;
  readonly lang: string;
  readonly code: string;
  /** The sample of leyyo's own code this file shows; its code is then extracted (prd.9). */
  readonly sample?: SampleRef;
  /**
   * The file the landing page shows of a side whose files are tabs (more than three); the first
   * file when none is marked.
   */
  readonly isPrimary?: boolean;
}

/** One side of a card: who it is, its files, and one line of result. */
export interface CardSide {
  readonly label: string;
  readonly files: readonly CardFile[];
  readonly result: string;
}

/** A comparison card; `minVer` / `maxVer` give the lines of the platform it holds for. */
export interface Card extends LineRange {
  readonly id: string;
  readonly title: string;
  readonly situation: string;
  readonly tags: readonly CardTag[];
  readonly isOnLanding: boolean;
  /** A candy card: NestJS and its official packages have nothing for it; teams write it by hand. */
  readonly isCandy?: boolean;
  /**
   * Why the card is off the site for now, when a measurement no longer backs its claim; a
   * withdrawn card is shown nowhere until the reason is gone and this field is removed.
   */
  readonly withdrawn?: string;
  /**
   * The NestJS release the NestJS side was checked against (`12.6`); every card says it, so a
   * reader knows what was compared.
   */
  readonly nestVersion: string;
  readonly nest: CardSide;
  readonly leyyo: CardSide;
  /** A page that explains what the card only shows, linked under it. */
  readonly more?: { readonly href: string; readonly label: string };
}

// Every card was rechecked against NestJS 12.6.0 on 2026-11-21: its release notes change no NestJS
// side shown here (graceful shutdown of WebSocket and gRPC, DiscoveryService and @Res fixes, the
// app type of NestFactory.create); 'reflection' and 'pii' were run again on 12.6.0, and 'pii' now
// shows Nest's own ConsoleLogger redact instead of nestjs-pino. The comments of the cards keep the
// release each was first checked against.
export const CARDS: readonly Card[] = [
  // 'Output is a whitelist' (card 1) was dropped on 2026-11-20: NestJS 12's
  // StandardSchemaSerializerInterceptor with a zod or Valibot schema strips undeclared fields too.
  {
    id: 'pii',
    title: 'Personal data, marked once, safe everywhere',
    situation: 'The same user in a log line, an error and a value logged on its own.',
    tags: ['security', 'short-code'],
    isOnLanding: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: `const app = await NestFactory.create(AppModule, {
  logger: new ConsoleLogger({ json: true, redact: ['user.email', 'user.phone'] }),
});`,
        },
        {
          file: 'log',
          lang: 'text',
          code: `order.user.email=[REDACTED]
EmailTaken email=jane@x.com
lookup=jane@x.com`,
        },
      ],
      result:
        'The paths on the list are masked; an error param and a bare value leak on their own.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'user.dto.ts',
          lang: 'ts',
          code: sampleTool.code('cli#4'),
          sample: { id: 'cli#4', covers: ['leyyo.core.Pii', 'leyyo.core.Email'] },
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
    // Card 22 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'metrics-traces',
    title: 'Metrics and traces without code',
    situation: 'Spans for every handler and request metrics by route, for Prometheus.',
    tags: ['observability', 'short-code', 'standardization'],
    isOnLanding: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + OpenTelemetry SDK',
      files: [
        {
          file: 'tracing.ts',
          lang: 'ts',
          code: `const sdk = new NodeSDK({
  serviceName: 'orders-api',
  metricReaders: [new PrometheusExporter({ port: 9464 })],
  instrumentations: [getNodeAutoInstrumentations()],
});
sdk.start();`,
        },
        {
          file: ':9464/metrics',
          lang: 'text',
          code: `http_server_request_duration_count{http_request_method="GET",
  http_response_status_code="200",...} 2`,
        },
      ],
      result:
        'Spans with no interceptor; the request metric has no route and sits on an open port.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: `import '@leyyo/app-otel';
import '@leyyo/app-infra';
// node --import @leyyo/app-otel/register dist/main.js`,
        },
        {
          file: '/orders-api/infra/metrics',
          lang: 'text',
          code: `http_server_requests_total{method="GET",
  route="/orders-api/orders/:orderId",status="200"} 2`,
        },
      ],
      result: 'A span per handler on every transport; metrics by route template, behind a token.',
    },
  },
  {
    // Card 19 of common-mono docs/site-home.md; rechecked against NestJS 12.5.1 on 2026-11-20 (run
    // with nestjs-cls 7.0.2, nestjs-pino 5.3.2, @nestjs/axios 12.0.2: HTTP in, axios out, TCP).
    id: 'correlation',
    isCandy: true,
    title: 'One correlation id, every hop',
    situation: 'Orders calls billing over HTTP and publishes an event; mail consumes it and fails.',
    tags: ['observability', 'short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + nestjs-cls + nestjs-pino',
      files: [
        {
          file: 'app.module.ts (every service)',
          lang: 'ts',
          code: `ClsModule.forRoot({
  global: true,
  middleware: {
    mount: true,
    generateId: true,
    idGenerator: (req) => req.headers['correlation-id'] ?? randomUUID(),
  },
}),
LoggerModule.forRoot({
  pinoHttp: { mixin: () => ({ cid: ClsServiceManager.getClsService().getId() }) },
}),`,
        },
        {
          file: 'orders.module.ts',
          lang: 'ts',
          code: `this.http.axiosRef.interceptors.request.use((c) => {
  c.headers.set('correlation-id', this.cls.getId());
  return c;
});
this.main.setOnDispatchHook((packet) => {
  packet.metadata = { 'correlation-id': this.cls.getId() };
});`,
        },
        {
          file: 'mail: main.ts',
          lang: 'ts',
          code: `server.setOnProcessingStartHook((_t, ctx, done) =>
  cls.run(() => {
    cls.set(CLS_ID, ctx.getMetadata()?.['correlation-id']);
    void done();
  }),
);`,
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
        'One hook per entry, client and server, in every service; one left out starts with no id.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: `// nothing to set up: HTTP, gRPC, brokers,
// cron and the logs carry it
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
        'The transports read, check and write it; every handler and log line runs in that context.',
    },
  },
  {
    // Card 44 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-19. Nest has
    // no relation layer: its best form is the ORM's join with select and a batched call by hand.
    id: 'relations',
    isCandy: true,
    title: 'Related records: stored as ids, shown with their names',
    situation:
      'A list of 100 order lines shows the bike model and the branch of each by name; the models live in another service.',
    tags: ['standardization', 'short-code'],
    isOnLanding: true,
    nestVersion: '12.6',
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
  this.http.post<ModelLookupDto[]>(\`\${CATALOG_URL}/models/lookups\`, { ids }),
);
const byId = new Map(data.map((m) => [m.id, m]));
return lines.map(({ modelId, ...l }) => ({ ...l, model: byId.get(modelId) }));`,
        },
        {
          file: 'catalog: models.controller.ts',
          lang: 'ts',
          code: `@Post('lookups')
lookups(@Body() { ids }: IdsDto): Promise<ModelLookupDto[]> {
  return this.models.find({ where: { id: In(ids) }, select: { id: true, name: true } });
}
// IdsDto and ModelLookupDto: by hand, in both services`,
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
          code: sampleTool.code('entity#1'),
          sample: { id: 'entity#1', covers: ['leyyo.entity.Entity', 'leyyo.core.Field'] },
        },
        {
          file: 'order-line.service.ts',
          lang: 'ts',
          code: sampleTool.code('entity#2'),
          sample: { id: 'entity#2', covers: [] },
        },
      ],
      result:
        'A line stores only the ids of its model and branch. The list fills in their names with one read per kind of record (one call to the catalog for all 100 models), so no join, no call per line, and a renamed model shows its new name at once.',
    },
    more: { href: '/refs-and-lookups/', label: 'How refs and lookups work' },
  },
  {
    id: 'serverless',
    title: 'Serverless without a wrapper',
    situation: 'The same routes as an AWS Lambda function.',
    tags: ['portability', 'cold-start', 'short-code'],
    isOnLanding: true,
    nestVersion: '12.6',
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
          code: sampleTool.code('server#1'),
          sample: { id: 'server#1', covers: [] },
        },
      ],
      result:
        'The event goes straight in. Express, Fastify, bare Node, Azure and GCP: one line each.',
    },
  },
  {
    // Compiled for real on 2026-11-26: the NestJS side with the tsconfig of `nest new` 12 (ESM,
    // experimentalDecorators, emitDecoratorMetadata, TypeScript 6.0.3), the leyyo side with the
    // tsconfig of `leyyo new` (standard decorators, ES2025, TypeScript 6.0.3); the .js files are
    // tsc's output, cut where `// …` stands. openapi.yaml: @nestjs/swagger 12.1.3 from a
    // controller taking `@Body() order: Order`, and @leyyo/doc-openapi from `EntityApi(Order)`.
    // schema.graphql: @nestjs/graphql 14.2.2 (GraphQLSchemaFactory) with a resolver of
    // `order(id)`, and @leyyo/entity-graphql's `EntityResolver(Order)`; leyyo's types.json was
    // written by `leyyo extract` of @leyyo/cli-manifest.
    id: 'types-stay-types',
    title: 'Types stay types',
    situation:
      'An order entity with a status of three values, after tsc: what Node.js loads, and the OpenAPI and GraphQL each side gets.',
    tags: ['modernity', 'cold-start'],
    isOnLanding: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + TypeORM + @nestjs/swagger + @nestjs/graphql',
      files: [
        {
          file: 'order-status.enum.ts',
          lang: 'ts',
          code: `export enum OrderStatus {
  Pending = 'pending',
  Paid = 'paid',
  Shipped = 'shipped',
}`,
        },
        {
          file: 'order.entity.ts',
          lang: 'ts',
          code: `import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsInt } from 'class-validator';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { OrderStatus } from './order-status.enum.js';

@Entity()
export class Order {
  @PrimaryGeneratedColumn('uuid')
  @ApiProperty()
  id: string;

  @Column({ type: 'enum', enum: OrderStatus })
  @IsEnum(OrderStatus)
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' })
  status: OrderStatus;

  @Column('int')
  @IsInt()
  @ApiProperty({ type: 'integer' })
  total: number;
}`,
        },
        {
          file: 'order-status.enum.js',
          lang: 'js',
          code: `export var OrderStatus;
(function (OrderStatus) {
    OrderStatus["Pending"] = "pending";
    OrderStatus["Paid"] = "paid";
    OrderStatus["Shipped"] = "shipped";
})(OrderStatus || (OrderStatus = {}));`,
        },
        {
          file: 'order.entity.js',
          lang: 'js',
          isPrimary: true,
          code: `import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsInt } from 'class-validator';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { OrderStatus } from './order-status.enum.js';
// …
__decorate([
    Column({ type: 'enum', enum: OrderStatus }),
    IsEnum(OrderStatus),
    ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }),
    __metadata("design:type", String)
], Order.prototype, "status", void 0);
__decorate([
    Column('int'),
    IsInt(),
    ApiProperty({ type: 'integer' }),
    __metadata("design:type", Number)
], Order.prototype, "total", void 0);
// …`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `# POST /orders with @Body() order: Order
paths:
  /orders:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/Order'
components:
  schemas:
    OrderStatus:
      type: string
      enum: [pending, paid, shipped]
    Order:
      type: object
      properties:
        id:
          type: string
        status:
          allOf:
            - $ref: '#/components/schemas/OrderStatus'
        total:
          type: integer
      required: [id, status, total]`,
        },
        {
          file: 'order.model.ts',
          lang: 'ts',
          code: `import { Field, ID, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { OrderStatus } from './order-status.enum.js';

registerEnumType(OrderStatus, { name: 'OrderStatus' });

@ObjectType()
export class Order {
  @Field(() => ID)
  id: string;

  @Field(() => OrderStatus)
  status: OrderStatus;

  @Field(() => Int)
  total: number;
}
// and a resolver with each query and mutation, written by hand`,
        },
        {
          file: 'schema.graphql',
          lang: 'graphql',
          code: `type Order {
  id: ID!
  status: OrderStatus!
  total: Int!
}

enum OrderStatus {
  Pending
  Paid
  Shipped
}`,
        },
      ],
      result:
        'The enum is an object Node.js loads, and emitDecoratorMetadata loads your own files first: import cycles. Swagger and GraphQL each need their own decorators, GraphQL a second class.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order-status.ts',
          lang: 'ts',
          code: `// leyyo-define:literal
const ITEMS = ['pending', 'paid', 'shipped'] as const;
export type OrderStatus = (typeof ITEMS)[number];
export const OrderStatusItems: readonly [OrderStatus, ...OrderStatus[]] = ITEMS;

// literals.ts
import { defineLiteral } from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';
import { OrderStatusItems } from './order-status.ts';

defineLiteral(OrderStatusItems, FQN.of('OrderStatus'));`,
        },
        {
          file: 'order.ts',
          lang: 'ts',
          code: `import { Infer } from '@leyyo/core';
import { Entity, Filterable, Sortable } from '@leyyo/entity';
import type { Integer } from '@leyyo/rule-types';
import { FQN } from './leyyo/namespace.ts';
import type { OrderStatus } from './order-status.ts';

@Entity(FQN.of('Order'))
@Infer()
export class Order {
  id!: string;

  @Filterable()
  status!: OrderStatus;

  @Filterable()
  @Sortable()
  total!: Integer;
}`,
        },
        {
          file: 'order-status.js',
          lang: 'js',
          code: `// leyyo-define:literal
const ITEMS = ['pending', 'paid', 'shipped'];
export const OrderStatusItems = ITEMS;`,
        },
        {
          file: 'order.js',
          lang: 'js',
          isPrimary: true,
          code: `import { Infer } from '@leyyo/core';
import { Entity, Filterable, Sortable } from '@leyyo/entity';
import { FQN } from "./namespace.js";
let Order = (() => {
    let _classDecorators = [Entity(FQN.of('Order')), Infer()];
    // …
            _status_decorators = [Filterable()];
            _total_decorators = [Filterable(), Sortable()];
    // …
})();
export { Order };`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `# POST /orders of EntityController(OrderApi, Order)
paths:
  /orders:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                status:
                  enum: [pending, paid, shipped]
                total:
                  type: integer
                # …
              required: [status, total]
      responses:
        '201':
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/velo.orders.OrderView'`,
        },
        {
          file: 'order.resolver.ts',
          lang: 'ts',
          code: `import { GraphqlResolver } from '@leyyo/graphql';
import { EntityResolver } from '@leyyo/entity-graphql';
import { Order } from './order.ts';

@GraphqlResolver(Order)
export class OrderResolver extends EntityResolver(Order) {}`,
        },
        {
          file: 'schema.graphql',
          lang: 'graphql',
          code: `type Order {
  id: String!
  status: OrderStatus!
  # Integer is any safe integer: Float; Integer<{ min: 0; max: 1000 }> is Int
  total: Float!
  createdAt: String
  # …
}

enum OrderStatus {
  PENDING
  PAID
  SHIPPED
}

type Query {
  order(id: String!): Order
  # orders, ordersFilter, orderLookups, orderLookupsOf, orderLookup
}

type Mutation {
  createOrder(status: OrderStatus!, total: Float!, id: ID): Order
  # replaceOrder, patchOrder, removeOrder, cloneOrder
}`,
        },
      ],
      result:
        'Standard TC39 decorators; the types are erased and found by name at first use, the literal is one array. OpenAPI and GraphQL come from the same class.',
    },
  },
  {
    // Cards 3 and 4 of common-mono docs/site-home.md, merged; checked against NestJS 12.5 on
    // 2026-11-20 (nestjs-paginate 16, TypeORM 1.1). Nest has no CRUD layer: its best form is
    // nestjs-paginate for the list and `nest g resource` for the rest.
    id: 'entity-api',
    title: 'A full API from one entity',
    situation:
      'Orders: a list with filters, sort and paging, plus create, read, update and delete.',
    tags: ['short-code', 'standardization', 'portability'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + nestjs-paginate + TypeORM',
      files: [
        {
          file: 'order.entity.ts',
          lang: 'ts',
          code: `@Entity()
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  status: string;

  @Column('int')
  total: number;

  @Column()
  note: string;
}`,
        },
        {
          file: 'orders.controller.ts',
          lang: 'ts',
          code: `const LIST: PaginateConfig<Order> = {
  sortableColumns: ['id', 'total'],
  filterableColumns: {
    status: [FilterOperator.EQ, FilterOperator.IN],
    total: [FilterOperator.GT, FilterOperator.LT],
  },
  maxLimit: 100,
  throwOnInvalidFilter: true,
};

@Controller('orders')
export class OrdersController {
  constructor(@InjectRepository(Order) private readonly orders: Repository<Order>) {}

  @Get()
  @PaginatedSwaggerDocs(Order, LIST)
  list(@Paginate() query: PaginateQuery): Promise<Paginated<Order>> {
    return paginate(query, this.orders, LIST);
  }
  // create, findOne, update, remove, two DTOs and a service: by hand
}`,
        },
      ],
      result:
        'A config per list: ?limit=500 → 100, an unlisted filter → 400. The other routes are yours; SQL through TypeORM only.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.ts',
          lang: 'ts',
          code: sampleTool.code('entity#3'),
          sample: { id: 'entity#3', covers: ['leyyo.entity.Entity', 'leyyo.core.Field'] },
        },
        {
          file: 'order.controller.ts',
          lang: 'ts',
          code: sampleTool.code('entity#4'),
          sample: {
            id: 'entity#4',
            covers: [
              'leyyo.http.HttpApi',
              'leyyo.http.Controller',
              'leyyo.entity.FilterFieldError',
            ],
          },
        },
      ],
      result:
        'List, filter, report, one, create, replace, patch, remove, clone and lookups, as { items, pagination }, on SQL, MongoDB, Couchbase and more.',
    },
  },
  {
    // Card 7 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'time-limits',
    title: 'Time limits built in',
    situation: 'A report may run for 3 seconds at most.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'timeout.interceptor.ts',
          lang: 'ts',
          code: `export const Timeout = Reflector.createDecorator<number>();

@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  constructor(private reflector: Reflector) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const ms = this.reflector.get(Timeout, context.getHandler()) ?? 5000;
    return next.handle().pipe(
      timeout(ms),
      catchError((e) =>
        throwError(() => (e instanceof TimeoutError ? new RequestTimeoutException() : e)),
      ),
    );
  }
}`,
        },
        {
          file: 'report.controller.ts',
          lang: 'ts',
          code: `@Controller('reports')
@UseInterceptors(TimeoutInterceptor)
export class ReportController {
  @Get()
  @Timeout(3000)
  report() { ... }
}`,
        },
      ],
      result: 'An interceptor and a decorator of your own; the docs’ version answers 408.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'report.controller.ts',
          lang: 'ts',
          code: sampleTool.code('server#3'),
          sample: {
            id: 'server#3',
            covers: ['leyyo.http.Controller', 'leyyo.http.Get', 'leyyo.core.Timeout'],
          },
        },
      ],
      result: 'Built in, on every transport; a call over its limit answers 504.',
    },
  },
  {
    // Card 8 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'own-instance',
    title: 'Bring your own instance',
    situation: 'A knex pool and an AWS S3Client, injected as they are, closed at shutdown.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'database.module.ts',
          lang: 'ts',
          code: `export const KNEX = 'KNEX_CONNECTION';

@Global()
@Module({
  providers: [
    {
      provide: KNEX,
      useFactory: (c: ConfigService) => knex({ client: 'pg', connection: c.get('DB_URL') }),
      inject: [ConfigService],
    },
    { provide: S3Client, useFactory: () => new S3Client({ region: 'eu-central-1' }) },
  ],
  exports: [KNEX, S3Client],
})
export class DatabaseModule implements OnModuleDestroy {
  constructor(@Inject(KNEX) private db: Knex) {}
  onModuleDestroy() {
    return this.db.destroy();
  }
}`,
        },
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `@Module({ imports: [DatabaseModule, OrdersModule] })
export class AppModule {}`,
        },
        {
          file: 'order.repo.ts',
          lang: 'ts',
          code: `@Injectable()
export class OrderRepo {
  constructor(
    @Inject(KNEX)
    private db: Knex,
    private s3: S3Client,
  ) {}
}`,
        },
      ],
      result:
        'A module to wire; the token has no type, so @Inject(KNEX) private db: Redis compiles.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'db.ts',
          lang: 'ts',
          code: sampleTool.code('common#1'),
          sample: {
            id: 'common#1',
            covers: ['leyyo.core.Injectable', 'leyyo.core.Inject', 'leyyo.core.OnShutdown'],
          },
        },
        {
          file: 'order.repo.ts',
          lang: 'ts',
          code: `@Injectable()
export class OrderRepo {
  @Inject(KNEX)
  accessor db!: Knex;

  @Inject(S3Client)
  accessor s3!: S3Client;
}`,
        },
      ],
      result: 'No module; the token is typed, so a wrong type does not compile.',
    },
  },
  {
    // Card 9 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'no-modules',
    title: 'No modules to wire',
    situation: 'Orders and payments need each other.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'orders.module.ts',
          lang: 'ts',
          code: `@Module({
  imports: [forwardRef(() => PaymentsModule)],
  providers: [OrderService],
  exports: [OrderService],
})
export class OrdersModule {}`,
        },
        {
          file: 'payments.module.ts',
          lang: 'ts',
          code: `@Module({
  imports: [forwardRef(() => OrdersModule)],
  providers: [PaymentService],
  exports: [PaymentService],
})
export class PaymentsModule {}`,
        },
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: `@Injectable()
export class OrderService {
  constructor(@Inject(forwardRef(() => PaymentService)) private payments: PaymentService) {}
}`,
        },
        {
          file: 'payment.service.ts',
          lang: 'ts',
          code: `@Injectable()
export class PaymentService {
  constructor(@Inject(forwardRef(() => OrderService)) private orders: OrderService) {}
}`,
        },
      ],
      result:
        'Two modules and four forwardRefs; ESM projects add a wrapper type on both constructors.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: sampleTool.code('common#2'),
          sample: { id: 'common#2', covers: ['leyyo.core.Injectable', 'leyyo.core.Inject'] },
        },
        {
          file: 'payment.service.ts',
          lang: 'ts',
          code: `@Injectable()
export class PaymentService {
  @Inject(lazyRef(() => OrderService))
  accessor orders!: OrderService;
}`,
        },
      ],
      result:
        'No modules; accessors resolve on first read, one lazyRef closes the import cycle for this import order (one on both sides holds after a move).',
    },
  },
  {
    // Card 14 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'error-language',
    title: "Errors in the caller's language",
    situation: 'A Turkish user hits a locked order, through a broker hop.',
    tags: ['standardization', 'short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + nestjs-i18n',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: `throw new ConflictException(
  I18nContext.current()!.t('errors.ORDER_LOCKED', { args: { orderId } }),
);`,
        },
        {
          file: 'i18n/tr/errors.json',
          lang: 'json',
          code: `{ "ORDER_LOCKED": "{orderId} numaralı sipariş kilitli" }`,
        },
      ],
      result: 'A key per throw, fixed where thrown; the language to the next hop is your own code.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order-locked.error.ts',
          lang: 'ts',
          code: sampleTool.code('common#3'),
          sample: {
            id: 'common#3',
            covers: ['leyyo.core.Fqn', 'leyyo.core.ErrorDef', 'leyyo.core.ConflictError'],
          },
        },
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: `throw new OrderLockedError({ orderId });`,
        },
        {
          file: 'assets/i18n/tr.json',
          lang: 'json',
          code: `{ "velo.orders.error": { "OrderLockedError": "{{orderId}} numaralı sipariş kilitli" } }`,
        },
      ],
      result:
        'The class is the key; the language rides every hop, the text is picked where it’s answered.',
    },
  },
  {
    // Card 27 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Nest's
    // best form is the official @nestjs/outbox (0.1.4).
    id: 'outbox',
    title: 'No write without its event',
    situation: 'An order is saved and its event must reach Kafka, never one without the other.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/outbox + TypeORM',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: `await this.dataSource.transaction(async (m) => {
  await m.save(order);
  await this.outbox.add(m, { topic: 'orders.order-created', key: order.id, payload: order });
});`,
        },
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `OutboxModule.forRoot({ transports: { kafka: ClientProxyTransport('KAFKA') } }),
{
  provide: PostgresOutboxStore,
  inject: [DataSource, OutboxStorage],
  useFactory: (ds: DataSource, storage: OutboxStorage) =>
    new PostgresOutboxStore({ executor: fromTypeOrm(ds) }, storage),
},`,
        },
      ],
      result:
        'An official outbox with leases, order per key and retries; every write adds its event in a transaction of its own, on PostgreSQL or MySQL.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: sampleTool.code('entity#5'),
          sample: { id: 'entity#5', covers: ['leyyo.entity.EntityEvent'] },
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: sampleTool.code('entity#6'),
          sample: { id: 'entity#6', covers: [] },
        },
      ],
      result:
        "The repository writes the lifecycle event in the write's transaction once something reads it (Kafka's consumers declared with `entities.hook({ lifecycle })`), on any record store with transactions: SQL or documents.",
    },
  },
  {
    // Card 28 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20 (run:
    // store 80, cache 90 after a read that outlived an update).
    id: 'cache-aside',
    isCandy: true,
    title: "A cache that can't lie",
    situation: 'A bike model is read through Redis while another request updates it.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/cache-manager',
      files: [
        {
          file: 'bike-model.service.ts',
          lang: 'ts',
          code: `find(id: string) {
  return this.cache
    .wrap(
      \`bike-model:\${id}\`,
      async () => (await this.repo.findOneBy({ id })) ?? NOT_FOUND,
      (v) => (v === NOT_FOUND ? 300_000 : 600_000),
    )
    .then((m) => (m === NOT_FOUND ? undefined : m));
}

async update(id: string, d: BikeModelPatch) {
  await this.repo.update(id, d);
  await this.cache.del(\`bike-model:\${id}\`);
}`,
        },
      ],
      result:
        'Joined loads and cached misses, by hand per service; a read that outlives an update puts the old model back for 10 minutes.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'bike-model.repo.ts',
          lang: 'ts',
          code: sampleTool.code('entity#7'),
          sample: { id: 'entity#7', covers: ['leyyo.core.Injectable'] },
        },
      ],
      result:
        'Misses cached, one store read per key, writes guarded by revision; lost clears replayed, a failing cache is a miss.',
    },
  },
  {
    // Card 30 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20 with
    // @casl/ability 7.1.3 and @casl/mongoose 9.1.1 (accessibleBy run).
    id: 'record-rules',
    isCandy: true,
    title: 'Row rules inside the query',
    situation:
      'A branch manager lists only the repair tickets of her branches, and writes only those.',
    tags: ['security'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + CASL',
      files: [
        {
          file: 'repair-ticket.controller.ts',
          lang: 'ts',
          code: `@Get('repair-tickets')
list(@Req() req: AuthRequest) {
  const ability = this.abilities.createForUser(req.user);
  return this.tickets.find(accessibleBy(ability).ofType(RepairTicket));
}`,
        },
        {
          file: 'casl-ability.factory.ts',
          lang: 'ts',
          code: `can('read', RepairTicket, { branchId: { $in: user.branchIds } });
// Mongoose and Prisma; other stores and the write side by hand`,
        },
      ],
      result:
        'The rule goes into each query you pass it to, on Mongoose or Prisma; writes check it after a read, by hand.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'repair-ticket.ts',
          lang: 'ts',
          code: sampleTool.code('entity#8'),
          sample: {
            id: 'entity#8',
            covers: ['leyyo.entity.Entity', 'leyyo.core.Field', 'leyyo.security.Boundary'],
          },
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: sampleTool.code('entity#9'),
          sample: { id: 'entity#9', covers: [] },
        },
        {
          file: 'repair-ticket.controller.ts',
          lang: 'ts',
          code: sampleTool.code('entity#10'),
          sample: { id: 'entity#10', covers: ['leyyo.http.Get'] },
        },
      ],
      result:
        'Every read of the call carries the rule on any record store; a write out of reach is a 403, a missing filter fails at start.',
    },
  },
  {
    // Card 32 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20 (run:
    // terminus 12.2 degradedOnFailure answers 200 degraded with the driver's message).
    id: 'health-checks',
    title: 'Redis is down. Should every pod leave?',
    situation: 'The cache of an order service stops answering; the database is fine.',
    tags: ['observability'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + terminus',
      files: [
        {
          file: 'health.controller.ts',
          lang: 'ts',
          code: `@Get('ready')
@HealthCheck()
ready() {
  return this.health.check([
    () => this.db.pingCheck('database'),
    () =>
      this.indicator.check('redis').attempt(() => this.redis.ping())
        .withTimeout(500).degradedOnFailure(),
  ]);
}`,
        },
        {
          file: 'GET /ready: 200',
          lang: 'json',
          code: `{ "status": "degraded",
  "info": { "database": { "responseTime": 0, "status": "up" },
    "redis": { "message": "connect ECONNREFUSED 127.0.0.1:6379",
      "responseTime": 0, "status": "degraded" } } }`,
        },
      ],
      result:
        "Each check by hand; the pod stays, and the driver's error with host and port is in the answer.",
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'health checks',
          lang: 'ts',
          code: `// nothing to write: every connection registers its own check, not critical
// (INFRA_CRITICAL_REQUIRED=true makes the required ones critical)`,
        },
        {
          file: 'GET /infra/ready: 200',
          lang: 'json',
          code: `{ "status": "DEGRADED",
  "components": {
    "record-store-main": { "status": "UP", "critical": false, "durationMs": 2.41,
      "required": true, "usedBy": ["OrderRepo"] },
    "cache-main": { "status": "DOWN", "critical": false, "durationMs": 1.37,
      "required": true, "usedBy": ["OrderRepo"] } } }`,
        },
      ],
      result:
        'Checks come with the connections; the report says what needs each one, errors stay in the log.',
    },
  },
  {
    // Card 20 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'context-every-call',
    title: 'A context in every call',
    situation:
      'The branch of the caller, read deep in a repository, for calls, events and jobs alike.',
    tags: ['short-code', 'standardization'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + nestjs-cls',
      files: [
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `ClsModule.forRoot({
  global: true,
  interceptor: {
    mount: true, // HTTP, microservices, gateways
    setup: (cls, ctx) => cls.set('branchId', branchIdOf(ctx)),
  },
});
// cron, queue jobs, lifecycle hooks: @UseCls({ setup }) on each method`,
        },
        {
          file: 'order.repo.ts',
          lang: 'ts',
          code: `constructor(private readonly cls: ClsService<AppStore>) {}

find() {
  const branchId = this.cls.get('branchId');
}`,
        },
      ],
      result:
        'One setup per kind of entry point; a guard that runs before the interceptor sees no context.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'caller.ts',
          lang: 'ts',
          code: sampleTool.code('common#4'),
          sample: { id: 'common#4', covers: ['leyyo.core.PlainText'] },
        },
        {
          file: 'order.repo.ts',
          lang: 'ts',
          code: `find() {
  const branchId = caller.branchId;
}`,
        },
      ],
      result:
        'Every handler call, job, command and lifecycle stage runs in its own context, from the core.',
    },
  },
  {
    // Card 21 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'context-field-rules',
    isCandy: true,
    title: 'Context fields with rules',
    situation:
      'The branch of the caller, set once, sent on to the next service; the user name, never.',
    tags: ['security'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + nestjs-cls',
      files: [
        {
          file: 'cls.store.ts',
          lang: 'ts',
          code: `export interface AppStore extends ClsStore {
  branchId: string;
  userName: string;
}
// set once? setIfUndefined keeps the first silently
// not logged? a redact path
// sent on? a header and a reader, by hand`,
        },
      ],
      result: 'The store is typed; once, propagation and masking are code of your own per field.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'caller.ts',
          lang: 'ts',
          code: sampleTool.code('common#5'),
          sample: { id: 'common#5', covers: ['leyyo.core.PlainText'] },
        },
      ],
      result:
        'A second set is refused, branchId rides baggage from trusted callers only, pii never leaves.',
    },
  },
  {
    // Card 34 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'bulk',
    isCandy: true,
    title: 'Three calls, one round trip',
    situation: 'A page needs an order, its customer and a new note in one request.',
    tags: ['security'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'batch.controller.ts',
          lang: 'ts',
          code: `@Post('batch')
async batch(@Body() b: BatchDto) {
  return {
    order: await this.orders.find(b.orderId),
    customer: await this.customers.find(b.customerId),
    note: await this.orders.addNote(b.orderId, b.text),
  };
}`,
        },
      ],
      result:
        'A route per batch, written by hand; the guards of the real routes are skipped and one failure fails all.',
    },
    leyyo: {
      label: 'leyyo + @leyyo/app-bulk',
      files: [
        {
          file: 'POST /orders-api/bulk',
          lang: 'json',
          code: `{
  "order": { "method": "GET", "path": "/orders/order-7" },
  "customer": { "method": "GET", "path": "/customers/layla-benali" },
  "note": { "method": "POST", "path": "/orders/order-7/notes", "body": { "text": "call" } }
}`,
        },
      ],
      result:
        'Each entry runs through its real route, guards included, with its own status; one failure fails alone.',
    },
  },
  {
    // Card 35 of common-mono docs/site-home.md; checked against NestJS 12.5 and @nestjs/cli 12.0.13
    // on 2026-11-20.
    id: 'dev',
    title: 'After npm install, one command to traces',
    situation: 'A new developer runs the service with its database and sees its traces.',
    tags: ['short-code', 'observability'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/observe',
      files: [
        {
          file: 'docker-compose.yml',
          lang: 'yaml',
          code: `services:
  postgres:
    image: postgres:17
    ports: ['5432:5432']
    environment:
      POSTGRES_PASSWORD: secret`,
        },
        {
          file: 'terminal',
          lang: 'bash',
          code: `docker compose up -d       # DATABASE_URL copied into .env by hand
npx @nestjs/observe link   # an account at NestJS Observe, keys into .env
nest start --watch`,
        },
      ],
      result:
        'A compose file per repository, values copied by hand; traces go to a hosted service.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'terminal',
          lang: 'bash',
          code: `leyyo dev`,
        },
      ],
      result:
        'Containers for its drivers, the missing .env values and a local trace dashboard at :48888.',
    },
  },
  {
    // Card 36 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Both
    // cookie values were produced by running the code.
    id: 'encrypted-cookies',
    isCandy: true,
    title: 'Cookies nobody can read, keys that rotate',
    situation: 'A session id in a cookie, with keys that change without logging anyone out.',
    tags: ['security', 'short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: `NestFactory.create(AppModule, {
  cookies: { secret: [process.env.COOKIE_SECRET_NEW, process.env.COOKIE_SECRET_OLD] },
});`,
        },
        {
          file: 'session.controller.ts',
          lang: 'ts',
          code: `this.host.httpAdapter.setCookie(res, 'sid', sessionId, { signed: true });`,
        },
        {
          file: 'Set-Cookie',
          lang: 'text',
          code: `sid=s%3Au-7f3a9c.e2zorEne2XQoASWEoCdYVt4eF%2FjdjPQ696DI3fAnilc`,
        },
      ],
      result: 'Signed, secrets rotate by hand in the environment; the browser reads u-7f3a9c.',
    },
    leyyo: {
      label: 'leyyo + @leyyo/protect',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: sampleTool.code('protect#1'),
          sample: { id: 'protect#1', covers: [] },
        },
        {
          file: 'session.controller.ts',
          lang: 'ts',
          code: `cookieJar.setSigned(ctx, 'sid', sessionId);`,
        },
        {
          file: 'Set-Cookie',
          lang: 'text',
          code: `sid=p:AQAAAAE-Vc0uo2-1fCkisTMHFwOqvW8KtJT34-WlpyWXeUMR-rst9RlVUn6S4-RF-o4OS0Xj54YpWA`,
        },
      ],
      result:
        'AES-256-GCM on a key ring every pod shares; keys rotate on their own, old cookies still read.',
    },
  },
  {
    // Card 38 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'test-data',
    isCandy: true,
    title: 'Test data that tests what breaks',
    situation: 'Twenty valid orders for a test, the same on every run.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + fishery + faker',
      files: [
        {
          file: 'orders.factory.ts',
          lang: 'ts',
          code: `faker.seed(1);
export const orders = Factory.define<CreateOrderDto>(() => ({
  name: faker.commerce.productName().slice(0, 200),
  iban: faker.finance.iban({ countryCode: 'TR' }),
  lines: [{ modelId: faker.string.uuid(), quantity: faker.number.int({ min: 1, max: 99 }) }],
}));
const list = orders.buildList(20);`,
        },
      ],
      result: 'The rules of the DTO written again; city, currency and time zone not tied together.',
    },
    leyyo: {
      label: 'leyyo + @leyyo/test-velo',
      files: [
        {
          file: 'orders.factory.ts',
          lang: 'ts',
          code: sampleTool.code('test#1'),
          sample: { id: 'test#1', covers: [] },
        },
      ],
      result:
        'Sampled from the DTO itself; Velo brings currencies without cents, +5:45 and many scripts.',
    },
  },
  {
    // Card 40 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'rules',
    title: 'One rule, every class that needs it',
    situation:
      'User, Car and Order carry a server-set id with their own prefix; Order also a timestamp.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + class-validator + @nestjs/swagger',
      files: [
        {
          file: 'identified.ts',
          lang: 'ts',
          code: `function Identified<B extends Ctor>(prefix: string, Base: B = class {} as B) {
  class IdentifiedDto extends Base {
    @ApiProperty({ readOnly: true })
    @IsString()
    @Matches(new RegExp(\`^\${prefix}\`))
    id: string;
  }
  return IdentifiedDto;
}

class OrderDto extends Timestamped(Identified('ord_')) { ... }`,
        },
      ],
      result:
        'A mixin works; readOnly is a Swagger hint, a sent id passes, and nothing names the mixins.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'identified.ts',
          lang: 'ts',
          code: sampleTool.code('common#6'),
          sample: {
            id: 'common#6',
            covers: [
              'leyyo.core.Field',
              'leyyo.core.ServerSet',
              'leyyo.core.PlainText',
              'leyyo.core.Integer',
            ],
          },
        },
      ],
      result:
        'Named rules in reading order; a sent id is dropped; rulesOf says what a class is built on.',
    },
  },
  {
    // Card 42 of common-mono docs/site-home.md; the two-module example was run on NestJS 12.5.1 on
    // 2026-11-20: Checkout of PricingModule still gets PriceService.
    id: 'override',
    title: 'Change one method of a library',
    situation:
      "A pricing package is right except calculate; the package's own checkout must use the new one too.",
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `@Injectable()
class MyPriceService extends PriceService {
  calculate(order: Order) {
    return super.calculate(order) * 1.2;
  }
}

@Module({
  imports: [PricingModule],
  providers: [{ provide: PriceService, useClass: MyPriceService }],
})
export class AppModule {}`,
        },
      ],
      result:
        "AppModule's services get the new class; PricingModule's own Checkout still gets the old one.",
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'pricing (the package)',
          lang: 'ts',
          code: `@Injectable()
export class PriceService {
  @Overridable()
  calculate(order: Order) { ... }
  round(value: number) { ... }
}`,
        },
        {
          file: 'my-price.service.ts',
          lang: 'ts',
          code: sampleTool.code('common#7'),
          sample: { id: 'common#7', covers: ['leyyo.core.Overrider'] },
        },
      ],
      result:
        "Every injection of PriceService gets it, the package's own included; only @Overridable members change.",
    },
  },
  {
    // Card 13 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Tag
    // `operations` decided by Claude, 2026-11-20, user may revise.
    id: 'warnings',
    isCandy: true,
    title: 'Warnings you can silence, one at a time',
    situation: 'A startup warning does not apply to one class; keep it for every other class.',
    tags: ['operations'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'app-logger.ts',
          lang: 'ts',
          code: `class AppLogger extends ConsoleLogger {
  override warn(message: unknown, ...rest: unknown[]) {
    if (typeof message === 'string' && message.includes('DB_LEGACY_URL')) return;
    super.warn(message, ...rest);
  }
}
NestFactory.create(AppModule, { logger: new AppLogger() });`,
        },
      ],
      result: 'Matched by its text: no reason is kept, and a new wording brings it back.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'db.config.ts',
          lang: 'ts',
          code: sampleTool.code('common#8'),
          sample: {
            id: 'common#8',
            covers: [
              'leyyo.core.Config',
              'leyyo.core.Suppress',
              'leyyo.core.Field',
              'leyyo.core.PlainText',
            ],
          },
        },
      ],
      result:
        'Matched by its key on this one class and logged at debug with the reason; every other warning stays.',
    },
  },
  {
    // Card 26 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Tag
    // `operations` decided by Claude, 2026-11-20, user may revise.
    id: 'config-while-running',
    title: 'Change config while running, safely',
    situation:
      'The database pool size changes while the service runs; a bad value or a sealed key comes in.',
    tags: ['operations'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/config',
      files: [
        {
          file: 'admin.controller.ts',
          lang: 'ts',
          code: `// validationSchema: z.object({ DB_POOL_SIZE: z.coerce.number().max(100), ... })
this.config.set('DB_POOL_SIZE', 500);
this.config.set('DB_HOST', 'evil.local');

this.config.changes$.subscribe((e) => e.path === 'DB_POOL_SIZE' && this.resize(e.newValue));`,
        },
        {
          file: 'changes$',
          lang: 'text',
          code: `{"path":"DB_POOL_SIZE","oldValue":10,"newValue":500}
{"path":"DB_HOST","oldValue":"db.local","newValue":"evil.local"}`,
        },
      ],
      result:
        'Values change while running, but the schema is not checked again; nothing is sealed or rolled back.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'db.config.ts',
          lang: 'ts',
          code: sampleTool.code('app#1'),
          sample: {
            id: 'app#1',
            covers: [
              'leyyo.core.Config',
              'leyyo.core.Field',
              'leyyo.core.ConfigKey',
              'leyyo.core.Sealed',
              'leyyo.core.Injectable',
              'leyyo.core.OnConfigChange',
              'leyyo.core.PlainText',
              'leyyo.core.Integer',
            ],
          },
        },
        {
          file: 'admin route',
          lang: 'ts',
          code: `await configChanges.apply({ 'orders.db': { poolSize: 500, host: 'evil.local' } }, { actor: 'ops' });
// refused: ConfigChangeRefusedError (422); the old values stay`,
        },
      ],
      result:
        'Sealed keys never change, a bad value refuses the whole change, a failing listener rolls it back.',
    },
  },
  {
    // Card 31 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20 (run:
    // terminus 12.2 answers shutting_down; a hung onApplicationShutdown lived until SIGKILL). Tag
    // `operations` decided by Claude, 2026-11-20, user may revise.
    id: 'rolling-deploys',
    title: 'Rolling deploys without 502s',
    situation: 'Kubernetes replaces a pod while requests run; one shutdown hook hangs.',
    tags: ['operations'],
    isOnLanding: false,
    // Withdrawn 2026-11-26 while leyyo exited 1 on the keep-alive drain (server-370); back with
    // @leyyo/server 2.0.39, where samples-t19 drains both and leyyo exits 0.
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + terminus',
      files: [
        {
          file: 'app.module.ts, main.ts',
          lang: 'ts',
          code: `TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 5000 });
app.enableShutdownHooks();`,
        },
        {
          file: 'health.controller.ts',
          lang: 'ts',
          code: `@Get('ready')
@HealthCheck()
ready() {
  return this.health.check([]); // 503 "shutting_down" from SIGTERM on
}`,
        },
      ],
      result:
        'Readiness fails and running requests finish; a hook that hangs keeps the pod until SIGKILL.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: `import '@leyyo/app-infra';`,
        },
        {
          file: '.env',
          lang: 'dotenv',
          code: `INFRA_DRAIN_DELAY_MS=5000
INFRA_FORCE_EXIT_AFTER_MS=10000`,
        },
      ],
      result:
        'Readiness fails, hooks drain in order with timeouts; the stop ends within 15 s, with exit 1 when a hook failed.',
    },
  },
  {
    // The user, 2026-11-26: "alın size bir havuç ... değerinizi bilin, bu hiç biryerde yok".
    // NestJS side: the ValidationPipe of the documentation validates only a class; a parameter
    // typed with an interface has `Object` as its metatype at run time and goes through unchecked
    // (`toValidate` of the pipes chapter). leyyo side: dtos-basics-interface on /dtos/, run with
    // @leyyo/core 2.0.105 and leyyo extract of @leyyo/cli-manifest 2.0.46.
    id: 'interface-dtos',
    title: 'A DTO that is only an interface',
    situation:
      'A booking with a bike and 1 to 72 hours, written as a TypeScript interface, no class and no decorator.',
    tags: ['short-code', 'modernity'],
    isOnLanding: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + class-validator',
      files: [
        {
          file: 'booking.ts',
          lang: 'ts',
          code: `export interface Booking {
  bikeId: string;
  hours: number; // 1 to 72: nowhere to say it
}

@Post()
book(@Body() booking: Booking) {} // an interface is Object at run time: the pipe checks nothing`,
        },
        {
          file: 'booking.dto.ts',
          lang: 'ts',
          code: `export class BookingDto {
  @IsString()
  @MinLength(2)
  bikeId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(72)
  hours: number;
}`,
        },
      ],
      result: 'An interface is not checked; the rules need a class and a decorator per rule.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'booking.ts',
          lang: 'ts',
          code: `import type { Integer, PlainText } from '@leyyo/rule-types';

export interface Booking {
  bikeId: PlainText<{ min: 2 }>;
  hours: Integer<{ min: 1; max: 72 }>; // the rule is the type
}

@Post()
book(booking: Booking) {} // leyyo extract records the type: "3" arrives as 3, 73 is a 422`,
        },
      ],
      result:
        'The interface is the DTO: leyyo extract keeps its types, and every transport checks and casts it.',
    },
    more: { href: '/dtos/#basics', label: 'The same booking as an interface' },
  },
  {
    // Card 33 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Later
    // pods start paused only once a central application answers broker.paused-readers. Tag
    // `operations` decided by Claude, 2026-11-20, user may revise.
    id: 'pause-consumers',
    isCandy: true,
    title: 'Stop a consumer on every pod',
    situation: 'The mail service must stop reading order events for a while, on all its pods.',
    tags: ['operations'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + kafkajs',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: `const [, consumer] = app.getMicroservices()[0].unwrap<[Kafka, Consumer, Producer]>();
consumer.pause([{ topic: 'orders.order-created' }]);
// every pod, and pods started later: by hand`,
        },
      ],
      result:
        'One pod at a time; reaching every pod and keeping the pause for new ones is your code.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: `// HUB_MESSAGING_COMMANDS=broker;queue
hub.use(brokerHookTransport(brokers.get('main')));
hubAreas.messaging();`,
        },
        {
          file: 'leyyo.broker.pause-reader',
          lang: 'json',
          code: `{ "service": "mail", "group": "mail.order-created", "reason": "smtp outage", "by": "ops" }`,
        },
      ],
      result:
        'One message pauses the readers it names on every running pod, until a resume lifts it.',
    },
  },
  {
    // Card 41 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Tag
    // `standardization` decided by Claude, 2026-11-20, user may revise.
    id: 'reflection',
    title: 'Ask your code what it is',
    situation:
      'Which classes are @Audited, what is on OrderDto, and a subclass without its checks.',
    tags: ['standardization'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + class-validator',
      files: [
        {
          file: 'audit.ts',
          lang: 'ts',
          code: `export const Audited = DiscoveryService.createDecorator();
this.discovery.getProviders({ metadataKey: Audited.KEY });
// ['OrderService']: providers and controllers only

Reflect.getMetadataKeys(OrderDto); // ['1041d722c33ab67ba5117']

class LooseOrderDto extends OrderDto {} // the base's validators stay`,
        },
      ],
      result:
        'Providers only, untyped keys; class-validator keeps its own store; OmitType drops the field.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'audit.ts',
          lang: 'ts',
          code: sampleTool.code('common#9'),
          sample: { id: 'common#9', covers: ['leyyo.core.ClearProto', 'leyyo.core.Email'] },
        },
      ],
      result: 'Every linked class, typed entries; a subclass drops one decorator, or all of them.',
    },
  },
  {
    // Card 45 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Run:
    // @nestjs/axios rejects with AxiosError, a ClientProxy with the plain RpcException object.
    id: 'errors-across-services',
    title: 'Errors across services',
    situation: 'The orders service answers that an order is locked; its caller must react to it.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/axios',
      files: [
        {
          file: 'orders.controller.ts',
          lang: 'ts',
          code: `throw new ConflictException(\`Order \${orderId} is locked\`, {
  errorCode: 'ORDER_LOCKED',
});`,
        },
        {
          file: 'checkout.service.ts',
          lang: 'ts',
          code: `try {
  await firstValueFrom(this.http.post(\`\${ORDERS_URL}/orders/\${orderId}/cancel\`));
} catch (e) {
  if (isAxiosError(e) && e.response?.data?.errorCode === 'ORDER_LOCKED') {
    // ...
  }
  throw e;
}`,
        },
      ],
      result: 'The caller gets an AxiosError and compares a string of its body by hand.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order-locked.error.ts',
          lang: 'ts',
          code: sampleTool.code('http#1'),
          sample: {
            id: 'http#1',
            covers: ['leyyo.core.Fqn', 'leyyo.core.ErrorDef', 'leyyo.core.ConflictError'],
          },
        },
        {
          file: 'orders.controller.ts',
          lang: 'ts',
          code: `throw new OrderLockedError({ orderId });`,
        },
        {
          file: 'checkout.service.ts',
          lang: 'ts',
          code: `try {
  await orders.cancel({ orderId });
} catch (e) {
  if (e instanceof OrderLockedError) {
    // ...
  }
  throw e;
}`,
        },
      ],
      result: 'The remote answers the class the service threw; the caller catches it by class.',
    },
  },
  {
    // Card 46 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Run:
    // HttpService.get<OrderDto> lets { total: 'twelve' } through as a number (a cast).
    id: 'typed-client',
    title: 'A typed client',
    situation: 'The shop service reads an order from the orders service; the route may change.',
    tags: ['standardization'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/axios',
      files: [
        {
          file: 'orders.client.ts',
          lang: 'ts',
          code: `@Injectable()
export class OrdersClient {
  constructor(private readonly http: HttpService) {}

  async one(orderId: string): Promise<OrderDto> {
    const { data } = await firstValueFrom(
      this.http.get<OrderDto>(\`\${ORDERS_URL}/orders/\${orderId}\`),
    );
    return data; // a cast: { total: 'twelve' } passes
  }
}`,
        },
      ],
      result:
        'The URL and the type are written again and the answer is cast; a typed client is a generated SDK (nestia).',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'orders.api.ts',
          lang: 'ts',
          code: sampleTool.code('http#2'),
          sample: {
            id: 'http#2',
            covers: [
              'leyyo.http.HttpApi',
              'leyyo.http.Get',
              'leyyo.core.Input',
              'leyyo.core.Output',
              'leyyo.http.Throws',
            ],
          },
        },
        {
          file: 'orders.controller.ts',
          lang: 'ts',
          code: `@Controller()
export class OrdersController extends OrdersApi {
  override one({ orderId }: OrderIdDto): Promise<OrderDto> { ... }
}`,
        },
        {
          file: 'orders.remote.ts',
          lang: 'ts',
          code: sampleTool.code('http#3'),
          sample: { id: 'http#3', covers: ['leyyo.http.Remote'] },
        },
      ],
      result: 'One class for both sides, no generation; the answer is checked against @Output.',
    },
  },
  {
    // Card 49 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Run:
    // tenant A's payload copied into tenant B's row read in clear; the cache held the clear IBAN.
    id: 'encrypted-fields',
    isCandy: true,
    title: 'Encrypted fields, per tenant, with keys that rotate',
    situation: "Suppliers' IBANs: no backup, cache or other tenant may read them.",
    tags: ['security', 'short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + TypeORM',
      files: [
        {
          file: 'encrypted.transformer.ts',
          lang: 'ts',
          code: `const key = Buffer.from(process.env.FIELD_KEY!, 'base64');
export const encrypted: ValueTransformer = {
  to: (v: string) => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([c.update(v, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64');
  },
  from: (v: string) => { /* the same, with createDecipheriv */ },
};`,
        },
        {
          file: 'supplier.entity.ts',
          lang: 'ts',
          code: `@Entity()
export class Supplier {
  @PrimaryColumn()
  id: string;

  @Column()
  tenantId: string;

  @Column({ type: 'text', transformer: encrypted })
  iban: string;
}`,
        },
        {
          file: 'cache',
          lang: 'text',
          code: `supplier:zincirli-parca { iban: 'TR469999900000000000001001' }`,
        },
      ],
      result:
        "One key for every tenant, rotated by hand; another tenant's copy reads, the cache is clear.",
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'supplier.ts',
          lang: 'ts',
          code: sampleTool.code('entity#11'),
          sample: { id: 'entity#11', covers: ['leyyo.entity.Entity', 'leyyo.core.Field'] },
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `// once; PROTECT_MASTER_KEYS comes from the secrets
ProtectEntity.create().configure({ store: 'main' }).attach();`,
        },
      ],
      result:
        'Keys rotate every 90 days; a payload is bound to its field and tenant, the cache keeps it.',
    },
  },
  {
    // Card 51 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Run:
    // import type fails at start with emitDecoratorMetadata; under tsx the dependency is undefined.
    // The .js files: tsc 6.0.3 on 2026-11-26 with the tsconfig of `nest new` 12 and of `leyyo new`.
    id: 'standard-decorators',
    title: 'Standard decorators, no metadata flag',
    situation: 'The service needs another one; its import became import type.',
    tags: ['modernity'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: `import { Injectable } from '@nestjs/common';
import type { BranchService } from './branch.service.js';

@Injectable()
export class OrderService {
  constructor(private readonly branches: BranchService) {}
}`,
        },
        {
          file: 'order.service.js',
          lang: 'js',
          code: `import { Injectable } from '@nestjs/common';
let OrderService = class OrderService {
    branches;
    constructor(branches) {
        this.branches = branches;
    }
};
OrderService = __decorate([
    Injectable(),
    __metadata("design:paramtypes", [Function])
], OrderService);`,
        },
        {
          file: 'start',
          lang: 'text',
          code: `Nest can't resolve dependencies of the OrderService (?).
Please make sure that the argument Function at index [0]
is available in the AppModule module.`,
        },
      ],
      result:
        'emitDecoratorMetadata: fails at start; under tsx or esbuild the dependency is undefined.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: sampleTool.code('common#10'),
          sample: { id: 'common#10', covers: ['leyyo.core.Injectable'] },
        },
        {
          file: 'order.service.js',
          lang: 'js',
          code: `import { inject, Injectable } from '@leyyo/core';
import { BranchService } from "./branch.service.js";
let OrderService = (() => {
    let _classDecorators = [Injectable()];
    // …
        branches = inject(BranchService);
    };
    return OrderService = _classThis;
})();`,
        },
        {
          file: 'tsc',
          lang: 'text',
          code: `with import type: TS1361 'BranchService' cannot be used
as a value because it was imported using 'import type'.`,
        },
      ],
      result: 'TC39 decorators: the mistake fails to compile; tsc and tsx run it with no flag.',
    },
  },
  {
    // Card 52 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Run:
    // Scope.REQUEST built 3 of each class for 3 requests; nestjs-cls proxies kept singletons.
    id: 'call-scope',
    title: 'One instance per call, ended with the call',
    situation: "A tenant's connection: commit on success, roll back on failure, release after.",
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + nestjs-cls',
      files: [
        {
          file: 'tenant-connection.ts',
          lang: 'ts',
          code: `@InjectableProxy() // Scope.REQUEST would rebuild the whole chain per request
export class TenantConnection {
  constructor(@Inject(CLS_REQ) req: Request) { /* ... */ }
}`,
        },
        {
          file: 'tenant-connection.interceptor.ts',
          lang: 'ts',
          code: `@Injectable()
export class TenantConnectionInterceptor implements NestInterceptor {
  constructor(private readonly db: TenantConnection) {}
  intercept(_ctx: ExecutionContext, next: CallHandler) {
    return next.handle().pipe(
      concatMap(async (v) => { await this.db.commit(); return v; }),
      catchError((e) => from(this.db.rollback()).pipe(concatMap(() => throwError(() => e)))),
      finalize(() => void this.db.release()),
    );
  }
}`,
        },
      ],
      result: 'Singletons stay with a community package; commit, rollback and release are yours.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'tenant-connection.ts',
          lang: 'ts',
          code: sampleTool.code('common#11'),
          sample: { id: 'common#11', covers: ['leyyo.core.Injectable'] },
        },
        {
          file: 'order.repository.ts',
          lang: 'ts',
          code: `@Injectable() // a singleton
export class OrderRepository {
  @Inject(TenantConnection)
  accessor db!: TenantConnection;
}`,
        },
      ],
      result: 'Ends run with the outcome of every call: HTTP, gRPC, WebSocket, broker, scheduler.',
    },
  },
  {
    // Card 53 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20 (run,
    // @openfeature/nestjs-sdk 0.2.7).
    id: 'maintenance-switch',
    isCandy: true,
    title: 'Turn a route off, without a deploy',
    situation: 'A partner system is down for an hour; the rental routes should say so.',
    tags: ['operations'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + OpenFeature',
      files: [
        {
          file: 'rental.controller.ts',
          lang: 'ts',
          code: `@Controller('rentals')
@RequireFlagsEnabled({
  flags: [{ flagKey: 'rentals-on', defaultValue: true }],
  exception: new ServiceUnavailableException('Rentals are under maintenance'),
})
export class RentalController {}`,
        },
      ],
      result: 'Only routes flagged in advance; a fixed 503, no end time, no Retry-After.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: '.env',
          lang: 'dotenv',
          code: `SERVER_MAINTENANCE_CAN_SWITCH_FROM_HUB=true`,
        },
        {
          file: 'http.maintenance-on (from the hub)',
          lang: 'json',
          code: `{
  "service": "velo-rental",
  "controller": "velo.rental.RentalController",
  "reason": "dock firmware update",
  "until": "2026-11-21T14:00:00Z"
}`,
        },
      ],
      result: 'Any route, service or pod; 503 with the reason and Retry-After, on again at until.',
    },
  },
  {
    // Card 54 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20 (run,
    // @nestjs/schedule 12.0.4).
    id: 'drain-time',
    title: 'A long job and the shutdown that kills it',
    situation: 'A stock sync runs up to 60 s; Kubernetes replaces the pod in the middle of it.',
    tags: ['operations'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/schedule',
      files: [
        {
          file: 'stock-sync.job.ts',
          lang: 'ts',
          code: `@Cron('*/15 * * * *', { waitForCompletion: true })
async sync() {
  // up to 60 s
}`,
        },
        {
          file: 'values.yaml',
          lang: 'yaml',
          code: `terminationGracePeriodSeconds: 30`,
        },
      ],
      result:
        'The shutdown waits with no limit of its own; SIGKILL at 30 s cuts the run, unwarned.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'stock-sync.scheduler.ts',
          lang: 'ts',
          code: sampleTool.code('scheduler#1'),
          sample: { id: 'scheduler#1', covers: ['leyyo.scheduler.Scheduler'] },
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `import '@leyyo/app-infra';`,
        },
      ],
      result:
        'The scheduler tells its drain need; a force exit too short for it is warned at start, with the values to set.',
    },
  },
  {
    // Card 55 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20 (run,
    // zod 4). openapi.yaml and schema.graphql generated on 2026-11-26: @nestjs/swagger 12.1.3
    // (zod 4.6.7 read through Standard Schema), @nestjs/graphql 14.2.2 (GraphQLSchemaFactory),
    // @leyyo/doc-openapi and @leyyo/graphql (schemaBuilder); cut where `# …` stands.
    id: 'schema-checks-nothing',
    title: 'A schema that checks nothing',
    situation: 'An e-bike rental needs a rider of 18; a 17-year-old sends the form.',
    tags: ['security'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + zod',
      files: [
        {
          file: 'rental.controller.ts',
          lang: 'ts',
          code: `const RentalSchema = z.object({ modelId: z.string(), riderAge: z.int().min(18) });

@Post()
create(@Body({ schema: RentalSchema }) rental: z.infer<typeof RentalSchema>) {
  return this.rentals.start(rental);
}`,
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `// forgotten:
// app.useGlobalPipes(new StandardSchemaValidationPipe());`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `# read from the zod schema; the server never checks it
paths:
  /rentals:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                modelId:
                  type: string
                riderAge:
                  type: integer
                  minimum: 18
                  maximum: 9007199254740991
              required: [modelId, riderAge]
      responses:
        '201':
          description: ''`,
        },
        {
          file: 'rental.input.ts',
          lang: 'ts',
          code: `import { Field, InputType, Int } from '@nestjs/graphql';
import { Min } from 'class-validator';

// The zod schema can't be an argument: a class of its own, rules again
@InputType()
export class RentalInput {
  @Field()
  modelId: string;

  @Field(() => Int)
  @Min(18)
  riderAge: number;
}`,
        },
        {
          file: 'rental.resolver.ts',
          lang: 'ts',
          code: `@Resolver()
export class RentalResolver {
  constructor(private readonly rentals: RentalService) {}

  @Mutation(() => Boolean)
  startRental(@Args('rental') rental: RentalInput) {
    return this.rentals.start(rental);
  }
}`,
        },
        {
          file: 'schema.graphql',
          lang: 'graphql',
          code: `type Mutation {
  startRental(rental: RentalInput!): Boolean!
}

input RentalInput {
  modelId: String!
  riderAge: Int!
}`,
        },
      ],
      result:
        '{ riderAge: 17 } answers 201, extra fields included, while the document says minimum: 18; nothing warns at start. GraphQL needs a second class with its own rules.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'rental.dto.ts',
          lang: 'ts',
          code: sampleTool.code('server#2'),
          sample: {
            id: 'server#2',
            covers: [
              'leyyo.http.Body',
              'leyyo.core.Field',
              'leyyo.core.Integer',
              'leyyo.core.PlainText',
            ],
          },
        },
        {
          file: 'rental.controller.ts',
          lang: 'ts',
          code: `@Post()
@Input(RentalDto)
create(rental: RentalDto) {
  return this.rentals.start(rental);
}`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `paths:
  /rentals:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                modelId:
                  type: string
                  minLength: 1
                riderAge:
                  type: integer
                  minimum: 18
              required: [modelId, riderAge]
            # …
      responses:
        '204':
          description: Done
        '422':
          description: invalid input
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/leyyo.http.Error'`,
        },
        {
          file: 'rental.resolver.ts',
          lang: 'ts',
          code: `@GraphqlResolver()
export class RentalResolver {
  private readonly rentals = inject(RentalService);

  @GraphqlMutation()
  @Input(RentalDto)
  @Output('boolean')
  startRental(rental: RentalDto) {
    return this.rentals.start(rental);
  }
}`,
        },
        {
          file: 'schema.graphql',
          lang: 'graphql',
          code: `type Mutation {
  startRental(
    modelId: String!

    """Value at least 18"""
    riderAge: Float!
  ): Boolean
}`,
        },
      ],
      result:
        '422 ValidationError at $.riderAge, over HTTP and GraphQL alike; nothing to register, extra fields dropped, the same DTO in both documents.',
    },
  },
  {
    // Card 56 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20 (run,
    // nestjs-cls 7.0.2).
    id: 'memo-per-call',
    isCandy: true,
    title: 'Once per call, only when it is used',
    situation: "The caller's permissions, read by several services in one call, and by few routes.",
    tags: ['observability', 'short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + nestjs-cls',
      files: [
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `ClsModule.forRoot({ global: true, middleware: { mount: true, generateId: true } }),
ClsModule.forFeatureAsync({
  provide: PERMISSIONS,
  imports: [StoreModule],
  inject: [ClsService, PermissionStore],
  useFactory: (cls: ClsService, store: PermissionStore) => store.load(cls.get('userId')),
}),`,
        },
      ],
      result: 'Loaded at the start of every request, read or not; the store starts empty.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'permissions.ts',
          lang: 'ts',
          code: sampleTool.code('common#12'),
          sample: { id: 'common#12', covers: [] },
        },
      ],
      result:
        "Loaded the first time a call asks, shared within it; every log line carries the call's default fields.",
    },
  },
  {
    // Card 57 of common-mono docs/site-home.md; run on NestJS 12.5.1 on 2026-11-20.
    id: 'formats',
    title: 'Formats that arrive checked and in one form',
    situation:
      'A refund request with an email, a quantity, a reason and a Turkish IBAN typed with spaces.',
    tags: ['short-code', 'standardization'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + zod',
      files: [
        {
          file: 'refund-request.ts',
          lang: 'ts',
          code: `const iban = z
  .string()
  .transform((s) => s.replace(/\\s+/g, '').toUpperCase())
  .pipe(z.iban())
  .refine((s) => s.startsWith('TR'), 'Must be a Turkish IBAN');

export const RefundRequest = z.object({
  email: z.email(),
  quantity: z.int().min(1).max(9),
  reason: z.string().trim().max(80),
  iban,
});
export type RefundRequestDto = z.infer<typeof RefundRequest>; // iban: string`,
        },
        {
          file: 'refund.controller.ts',
          lang: 'ts',
          code: `@Post()
create(@Body({ schema: RefundRequest }) input: RefundRequestDto) { ... }
// input.email: 'Defne.Yildirim@MAIL.example', as sent`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `# read from the zod schema; the IBAN is a plain string
paths:
  /refunds:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                email:
                  type: string
                  format: email
                  pattern: ^(?:[A-Za-z0-9_'+\\-]+\\.)*… # zod's own
                quantity:
                  type: integer
                  minimum: 1
                  maximum: 9
                reason:
                  type: string
                  maxLength: 80
                iban:
                  type: string
              required: [email, quantity, reason, iban]
      responses:
        '201':
          description: ''`,
        },
      ],
      result:
        'One schema; normalizing and the country are your code, the email stays as sent, the type is a plain string.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'refund-request.ts',
          lang: 'ts',
          code: sampleTool.code('cli#3'),
          sample: {
            id: 'cli#3',
            covers: [
              'leyyo.core.Email',
              'leyyo.core.Integer',
              'leyyo.core.PlainText',
              'leyyo.rule.IsIban',
            ],
          },
        },
        {
          file: 'refund.controller.ts',
          lang: 'ts',
          code: `@Post()
create(input: RefundRequest): Promise<Refund> { ... }
// input.iban: 'TR330006100519786457841326', input.email: 'Defne.Yildirim@mail.example'`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `paths:
  /refunds:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                email:
                  type: string
                  format: email
                  x-leyyo:
                    pipes:
                      - { pipe: leyyo.core.ToEmail, mode: beforeValidate }
                quantity:
                  type: integer
                  minimum: 1
                  maximum: 9
                reason:
                  type: string
                  minLength: 1
                  maxLength: 80
                iban:
                  type: string
                  pattern: ^[A-Z]{2}\\d{2}[A-Z0-9]{11,30}$
                  x-leyyo:
                    pipes:
                      - { pipe: leyyo.rule.ToIban, mode: beforeValidate }
              required: [email, quantity, reason, iban]
      responses:
        '201':
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/velo.shop.Refund'
        '422':
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/leyyo.http.Error'`,
        },
      ],
      result:
        "Formats as types; Email, Iban, Phone, IsoDate and Uuid arrive in one form, and a plain string doesn't compile into an Iban.",
    },
  },
  {
    // Card 59 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20 (run,
    // zod 4.6.7, class-validator 0.15.1).
    id: 'string-rules',
    title: 'String rules as types',
    situation:
      'A Velo review: a one-line title of at most 8 words, a body of 5 to 50 words on at most 5 lines, no empty lines, no tabs.',
    tags: ['short-code', 'standardization'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + zod',
      files: [
        {
          file: 'create-review.ts',
          lang: 'ts',
          code: `const words = (s: string) => s.split(/\\s+/).filter((w) => w !== '').length;
const lines = (s: string) => s.split(/\\r\\n|\\r|\\n/);

export const CreateReview = z.object({
  title: z
    .string()
    .refine((s) => s.trim() === s, 'Must have no white space at the start or end')
    .regex(/^[^\\r\\n]*$/, 'Must be a single line')
    .refine((s) => words(s) <= 8, 'Must have at most 8 words'),
  body: z
    .string()
    .refine((s) => words(s) >= 5, 'Must have at least 5 words')
    .refine((s) => words(s) <= 50, 'Must have at most 50 words')
    .refine((s) => lines(s).length <= 5, 'Must have at most 5 lines')
    .refine((s) => lines(s).every((l) => l.trim() !== ''), 'Must not contain empty lines')
    .regex(/^[^\\t]*$/, 'Must not contain tabs'),
});
export type CreateReviewDto = z.infer<typeof CreateReview>;`,
        },
        {
          file: 'review.controller.ts',
          lang: 'ts',
          code: `@Post()
create(@Body({ schema: CreateReview }) input: CreateReviewDto) { ... }`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `# read from the zod schema: only the two regexes, no refine
paths:
  /reviews:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                title:
                  type: string
                  pattern: ^[^\\r\\n]*$
                body:
                  type: string
                  pattern: ^[^\\t]*$
              required: [title, body]
      responses:
        '201':
          description: ''`,
        },
      ],
      result:
        'One schema; every line, word and white-space rule is a regex or a refine you write and name yourself.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'create-review.ts',
          lang: 'ts',
          code: sampleTool.code('cli#1'),
          sample: {
            id: 'cli#1',
            covers: [
              'leyyo.rule.IsTrimmed',
              'leyyo.rule.SingleLine',
              'leyyo.rule.MaxWords',
              'leyyo.rule.MinWords',
              'leyyo.rule.MaxLines',
              'leyyo.rule.NoEmptyLines',
              'leyyo.rule.NoTabs',
            ],
          },
        },
        {
          file: 'review.controller.ts',
          lang: 'ts',
          code: `@Post()
create(input: CreateReview): Promise<Review> { ... }`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `paths:
  /reviews:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                title:
                  type: string
                  pattern: ^(?!\\s)(?![\\s\\S]*\\s$)
                  allOf:
                    - pattern: ^[^\\n\\r]*$
                  x-leyyo:
                    rules:
                      - { rule: leyyo.rule.MaxWords, options: 8 }
                body:
                  type: string
                  pattern: ^[^\\t]*$
                  x-leyyo:
                    rules:
                      - { rule: leyyo.rule.MinWords, options: 5 }
                      - { rule: leyyo.rule.MaxWords, options: 50 }
                      - { rule: leyyo.rule.MaxLines, options: 5 }
                      - { rule: leyyo.rule.NoEmptyLines }
              required: [title, body]
      responses:
        '201':
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/velo.shop.Review'
        '422':
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/leyyo.http.Error'`,
        },
      ],
      result:
        'Ten line, word and white-space checks as types, named and worded the same in every service.',
    },
  },
  {
    // Card 60 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20 (run,
    // zod 4.6.7, class-validator 0.15.1).
    id: 'cross-field-keys',
    title: 'One of two, never both',
    situation:
      'A Velo rental deposit goes back to a saved card or to an IBAN: exactly one of the two.',
    tags: ['short-code', 'standardization'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + zod',
      files: [
        {
          file: 'refund-target.ts',
          lang: 'ts',
          code: `export const RefundTarget = z
  .object({ cardId: z.string().optional(), iban: z.string().optional() })
  .refine((o) => o.cardId !== undefined || o.iban !== undefined, 'Give a cardId or an iban')
  .refine((o) => o.cardId === undefined || o.iban === undefined, 'Give a cardId or an iban, not both');
export type RefundTargetDto = z.infer<typeof RefundTarget>;`,
        },
        {
          file: 'refund.controller.ts',
          lang: 'ts',
          code: `@Post()
create(@Body({ schema: RefundTarget }) input: RefundTargetDto) { ... }`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `# read from the zod schema; the refines are gone
paths:
  /refund-targets:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                cardId:
                  type: string
                iban:
                  type: string
      responses:
        '201':
          description: ''`,
        },
      ],
      result:
        "A refine per rule, written and worded by hand; class-validator has no class-level rule, and with @ValidateIf 'not both' passes.",
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'refund-target.ts',
          lang: 'ts',
          code: sampleTool.code('cli#2'),
          sample: { id: 'cli#2', covers: ['leyyo.rule.RequiresAny', 'leyyo.rule.BanKeysEvery'] },
        },
        {
          file: 'refund.controller.ts',
          lang: 'ts',
          code: `@Post()
create(input: RefundTarget): Promise<Refund> { ... }
// {} → 422 at $: Must have one of the keys cardId, iban`,
        },
        {
          file: 'openapi.yaml',
          lang: 'yaml',
          code: `# the key rules are checked by the server; the document shows the fields
paths:
  /refund-targets:
    post:
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                cardId:
                  type: string
                iban:
                  type: string
      responses:
        '201':
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/velo.shop.Refund'
        '422':
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/leyyo.http.Error'`,
        },
      ],
      result:
        'Four named key rules for the whole DTO (RequiresAny, RequiresEvery, BanKeysAny, BanKeysEvery), on an interface or a class.',
    },
  },
  {
    // Card 23 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20 (run,
    // @sentry/nestjs 11.15.0: HttpExceptions are never reported). The leyyo side's server is the
    // sample hook server of leyyo/playbook-mono (in memory, no grouping or delivery).
    id: 'error-watch',
    isCandy: true,
    title: 'Act on an error, without a deploy',
    situation:
      'Payments are declined more than usual; ops wants to see each one, on every pod, now.',
    tags: ['operations', 'observability'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @sentry/nestjs',
      files: [
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `@Module({
  imports: [SentryModule.forRoot()],
  providers: [{ provide: APP_FILTER, useClass: SentryGlobalFilter }],
})
export class AppModule {}`,
        },
        {
          file: 'payment-declined.error.ts',
          lang: 'ts',
          code: `export class PaymentDeclinedError extends UnprocessableEntityException {}
// a 422 is never sent; to watch it, capture it in code and deploy`,
        },
      ],
      result: 'Crashes grouped and alerted; a handled 4xx reaches Sentry only after a code change.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: `hub.use(brokerHookTransport(broker));
hubAreas.errors(); // HUB_ERRORS_CAN_WATCH=true`,
        },
        {
          file: 'PUT /registry/errors/rules (operator)',
          lang: 'json',
          code: `{
  "name": "velo.orders.PaymentDeclinedError",
  "service": "velo-orders",
  "alertCount": 3,
  "alertWithinMs": 60000
}`,
        },
      ],
      result:
        'Any error class watched on every pod at once, counted, alerted; sample server, no grouping.',
    },
  },
  {
    // Card 24 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20 (run:
    // Logger.overrideLogger changed every class of the process). The leyyo side's server is the
    // sample hook server of leyyo/playbook-mono (in memory).
    id: 'logger-levels',
    isCandy: true,
    title: 'Debug one class in production, now',
    situation:
      'One order fails on some pods; ops wants debug logs of OrderService only, for an hour.',
    tags: ['operations', 'observability'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'admin.controller.ts',
          lang: 'ts',
          code: `@Controller('admin')
export class AdminController {
  @Put('log-level')
  setLevel(@Body() b: { level: LogLevel }) {
    Logger.overrideLogger(LEVELS.slice(0, LEVELS.indexOf(b.level) + 1));
  }
}`,
        },
      ],
      result: 'Every class at debug, on the one pod that answered, until it restarts.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'main.ts',
          lang: 'ts',
          code: `hub.use(brokerHookTransport(broker));
logLevels.install();
hubAreas.logger(logLevels); // HUB_LOGGER_CAN_SET_LEVELS=true`,
        },
        {
          file: 'PUT /registry/logger/levels (operator)',
          lang: 'json',
          code: `{
  "key": "velo.orders.OrderService",
  "level": "debug",
  "service": "velo-orders",
  "until": "2026-11-21T10:00:00Z"
}`,
        },
      ],
      result: 'One class, every pod at once, kept across restarts, removed at until; audited.',
    },
  },
  {
    // Card 12 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20.
    // Needs common-mono published (todo [132], the accessor check at the lock).
    id: 'errors-with-fix',
    title: 'Errors that tell you the fix',
    situation: 'A service nobody provided: what the start prints.',
    tags: ['standardization'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: `@Injectable()
export class OrderService {
  constructor(private payments: PaymentService, private stock: StockService) {}
}`,
        },
        {
          file: 'orders.module.ts',
          lang: 'ts',
          code: `// StockService is not in providers
@Module({ providers: [PaymentService, OrderService] })
export class OrdersModule {}`,
        },
        {
          file: 'npm start',
          lang: 'text',
          code: `ERROR [ExceptionHandler] UnknownDependenciesException [Error]: Nest can't resolve dependencies of the OrderService (PaymentService, ?). Please make sure that the argument StockService at index [1] is available in the OrdersModule module.

Potential solutions:
- Is OrdersModule a valid NestJS module?
- If StockService is a provider, is it part of the current OrdersModule?
- If StockService is exported from a separate @Module, is that module imported within OrdersModule?
  @Module({
    imports: [ /* the Module containing StockService */ ]
  })

For more common dependency resolution issues, see: https://docs.nestjs.com/faq/common-errors
    at Injector.lookupComponentInParentModules (.../@nestjs/core/injector/injector.js:471:19)`,
        },
      ],
      result:
        'The start fails; it names the argument by its index and the module, with likely causes and a link.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.service.ts',
          lang: 'ts',
          code: `// StockService is not @Injectable
@Injectable()
export class OrderService {
  @Inject(PaymentService)
  accessor payments!: PaymentService;

  @Inject(StockService)
  accessor stock!: StockService;
}`,
        },
        {
          file: 'npm start',
          lang: 'text',
          code: `ERROR  leyyo.core.Lifecycle  application start failed  durationMs=41
  leyyo.core.DeveloperError [leyyo.core.di.no-provider, developer]: No provider for StockService, required by the @Inject accessor OrderService.stock
    where: src/main.ts:5
    why:   An @Inject accessor reads its key on first use; the start checks that every accessor reached from the created instances, the controllers and the policies has a provider, so a missing one fails the start instead of a call.
    fix:   Mark the class @Injectable(), or provide the key before start:
           container.provide(StockService, { useValue: ... })  // or useClass / useFactory
           Check that the module defining it is imported, or remove the accessor stock from OrderService.
    at Container._checkAccessors (.../@leyyo/core/src/di/container.ts:722:17)`,
        },
      ],
      result: 'The start fails; it names the accessor, a stable key and the call that fixes it.',
    },
  },
  {
    // Card 2 of common-mono docs/site-home.md; checked against NestJS 12.5.1 on 2026-11-20.
    // Needs common-mono published (todo [127], routesOf reads types.json) and taken by doc-mono,
    // http-mono and server-mono.
    id: 'generics-runtime',
    title: 'Generics that survive runtime',
    situation: 'Every list answers a page of orders. Check the items, document them.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + zod + @nestjs/swagger',
      files: [
        {
          file: 'order.controller.ts',
          lang: 'ts',
          code: `const orderSchema = z.object({ id: z.string(), model: z.string(), quantity: z.int() });
const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), total: z.int() });
const OrderPage = pageOf(orderSchema);

@Controller('orders')
@UseInterceptors(StandardSchemaSerializerInterceptor)
export class OrderController {
  @Get()
  @SerializeOptions({ schema: OrderPage }) // checks and strips the items
  @ApiOkResponse({ standardSchema: OrderPage }) // documents them
  list(): Promise<z.infer<typeof OrderPage>> { ... }
}`,
        },
      ],
      result:
        'A schema per shape, as a value, and two decorators per route: one checks, one documents.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.controller.ts',
          lang: 'ts',
          code: `export interface OrderDto {
  id: string;
  model: string;
  quantity: Integer;
}

export interface Page<T> {
  items: T[];
  total: Integer;
}

@Controller()
@Fqn(FQN)
export class OrderController {
  @Get('/orders')
  list(): Promise<Page<OrderDto>> { ... }
}`,
        },
        {
          file: 'assets/leyyo/types.json (leyyo extract)',
          lang: 'json',
          code: `"handlers": {
  "velo.orders.OrderController.list": {
    "output": "velo.orders.Page<velo.orders.OrderDto>"
  }
}`,
        },
      ],
      result:
        'The return type is the contract: checked, stripped, documented in OpenAPI and cast by the remote.',
    },
  },
  {
    // Card 39 of common-mono docs/site-home.md; drawn 2026-11-21 from the dry run of the Velo
    // rentals fixture of leyyo/cli-mono (convert.test.ts, cli-t98). NestJS has no counterpart: its
    // side is the service the tool reads.
    id: 'convert-nest',
    title: 'Leave NestJS with a tool',
    situation: 'A NestJS service of Velo, read by a codemod before anything is changed.',
    tags: ['portability'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'rentals.controller.ts',
          lang: 'ts',
          code: `@ApiTags('rentals')
@Controller('rentals')
export class RentalsController {
  constructor(private readonly rentals: RentalsService) {}

  @Post()
  @HttpCode(201)
  @UseGuards(BranchGuard)
  book(@Body() dto: CreateRentalDto, @Headers('branch-code') branch: string): void {
    this.rentals.book(dto);
  }

  @Patch(':id')
  change(@Param('id') id: string, @Body() dto: UpdateRentalDto, @Req() req: unknown): string {
    return \`\${id} \${String(dto.days)} \${String(req)}\`;
  }
}`,
        },
      ],
      result: 'Leaving NestJS is work by hand: modules, guards, DTOs and tests move one by one.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'terminal',
          lang: 'bash',
          code: 'leyyo convert nest --dry-run',
        },
        {
          file: 'report',
          lang: 'text',
          code: sampleTool.code('cli#5'),
          sample: { id: 'cli#5', covers: [] },
        },
        {
          file: 'leyyo-convert.md',
          lang: 'markdown',
          code: sampleTool.code('cli#6'),
          sample: { id: 'cli#6', covers: [] },
        },
      ],
      result:
        'A report before any change; what it cannot convert stays in a marked region with its fix, never skipped.',
    },
  },
  {
    // Card 61 of common-mono docs/site-home.md; checked against NestJS 12.6.0 with nestjs-cls
    // 7.0.2 and @nestjs/axios 12.0.2 on 2026-11-21 (both services run, the value arrived).
    id: 'propagate',
    isCandy: true,
    title: 'A value that travels with the call',
    situation: 'The tenant of a call reaches the pricing service the rentals service calls.',
    tags: ['short-code', 'security'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + nestjs-cls',
      files: [
        {
          file: 'tenant.module.ts',
          lang: 'ts',
          code: `// In every service: from the incoming header into the store,
// from the store into every outgoing request.
@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        setup: (cls, req) => cls.set('tenant', req.headers['tenant']),
      },
    }),
    HttpModule,
  ],
  exports: [HttpModule],
})
export class TenantModule implements OnModuleInit {
  constructor(
    private readonly http: HttpService,
    private readonly cls: ClsService,
  ) {}

  onModuleInit(): void {
    this.http.axiosRef.interceptors.request.use((config) => {
      config.headers.set('tenant', this.cls.get('tenant'));
      return config;
    });
  }
}`,
        },
        {
          file: 'prices.controller.ts',
          lang: 'ts',
          code: `@Controller('prices')
export class PricesController {
  constructor(private readonly cls: ClsService) {}

  @Get()
  prices(): string {
    return \`prices of \${String(this.cls.get('tenant'))}\`;
  }
}`,
        },
      ],
      result:
        'A module in every service; messages, a check of who may set it and personal data are code of your own.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'shop.context.ts',
          lang: 'ts',
          code: sampleTool.code('common#13'),
          sample: { id: 'common#13', covers: [] },
        },
      ],
      result:
        'One word on the field: HTTP, gRPC and messages carry it, personal data never, and only a trusted caller sets it.',
    },
  },
  {
    // Candy card, 2026-11-27. Measured: scenario cron-replicas of /measured-vs-nestjs/ (samples-t18,
    // 2026-11-26): NestJS 12.6.3 with @nestjs/schedule 12.0.4 ran every tick on both replicas;
    // @leyyo/scheduler 2.0.24 with @leyyo/scheduler-sql 2.0.7 on PostgreSQL 16 ran each tick once.
    // The takeover of a dead pod's run is scheduler-t129 of scheduler-mono (`delivery:
    // 'at-least-once'`), not part of that measurement. The measurement also found a leyyo defect:
    // two replicas creating the store's tables at the same moment raced; @leyyo/scheduler-sql 2.0.8 fixed it.
    // On 2026-12-02 @leyyo/scheduler-records replaced @leyyo/scheduler-sql (the same claim: the first
    // insert of the run id wins); main.ts shows it, and the sample is not measured on it yet.
    id: 'cron-once',
    title: 'A cron job once, not once per pod',
    situation:
      'Velo scales the shop to two pods for Black Friday, and the stock count starts running twice.',
    tags: ['operations'],
    isOnLanding: true,
    isCandy: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/schedule',
      files: [
        {
          file: 'stock-count.service.ts',
          lang: 'ts',
          code: `@Cron('*/2 * * * * *')
async count(): Promise<void> {
  // the stock count of the branches
}`,
        },
        {
          file: 'two replicas, samples-t18',
          lang: 'text',
          code: `every tick: runs 2, pids 2`,
        },
      ],
      result:
        'Every pod runs every tick; once per tick is a lock of your own, or a single scheduler pod.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'stock-count.scheduler.ts',
          lang: 'ts',
          code: `@Scheduler({ pattern: '*/2 * * * * *', description: 'the stock count of the branches' })
export class StockCountScheduler extends BaseScheduler {
  override async run(ctx: SchedulerContext): Promise<void> {
    // the stock count of ctx.scheduledAt
  }
}`,
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `SchedulerRecords.create().configure({ store: 'main', shouldCreateCollections: true }).attach();
CronerProvider.create().attach();
LockRecords.create().configure({ store: 'main' }).attach(); // a job that cannot overlap holds its lock here`,
        },
        {
          file: 'two replicas, samples-t18',
          lang: 'text',
          code: `every tick: runs 1 (whichever replica claimed it)`,
        },
      ],
      result:
        "Each time runs once, on the pod whose claim came first; with delivery: 'at-least-once' another pod takes over the run of a pod that died.",
    },
    more: { href: '/measured-vs-nestjs/#cron-replicas', label: 'Measured on two replicas' },
  },
  {
    // Candy card, 2026-11-27. leyyo side: webhooks-emit and webhooks-main of /webhooks/
    // (webhooks.curated.ts, outputs in webhooks.generated.json); the sender, pause, disable and
    // replay from the same page. NestJS side: nothing built in (the `nest` lines of that page); the
    // queue is @nestjs/bullmq with BullMQ's `attempts` and `backoff`, the call @nestjs/axios.
    id: 'outgoing-webhooks',
    title: 'Webhooks to your partners, in one emit',
    situation:
      'Acme’s accounting wants to hear when a Velo invoice is paid, and its server is down during every deploy.',
    tags: ['short-code', 'security'],
    isOnLanding: true,
    isCandy: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/bullmq + @nestjs/axios',
      files: [
        {
          file: 'invoice.service.ts',
          lang: 'ts',
          code: `for (const sub of await this.subs.findBy({ owner: 'org-velo' })) {
  await this.queue.add('send', { subId: sub.id, body }, {
    attempts: 8,
    backoff: { type: 'exponential', delay: 5_000 },
  });
}`,
        },
        {
          file: 'webhook.processor.ts',
          lang: 'ts',
          code: `@Processor('webhooks')
export class WebhookProcessor extends WorkerHost {
  async process(job: Job<{ subId: string; body: string }>) {
    const sub = await this.subs.findOneByOrFail({ id: job.data.subId });
    const signature = createHmac('sha256', sub.secret).update(job.data.body).digest('base64');
    await firstValueFrom(this.http.post(sub.url, job.data.body, { headers: { signature } }));
  }
}`,
        },
      ],
      result:
        'One backoff for every receiver; Retry-After, 410, pausing a failing endpoint, replay, one message per event and private addresses are code of your own.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'invoice.service.ts',
          lang: 'ts',
          code: `await webhooks.emit({
  owner: 'org-velo',
  type: 'invoices.invoice-paid',
  data: { invoiceId: 'inv-1042', amountEur: 49.9 },
  key: 'invoice-paid:inv-1042', // one message per paid invoice
});`,
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `UndiciProvider.create().client({ timeoutMs: 15_000 }).attach(); // guards addresses
ProtectEntity.create().configure({ store: 'main' }).attach(); // the secrets, encrypted
WebhookRecords.create().configure({ store: 'main' }).attach();`,
        },
        {
          file: 'emitted twice',
          lang: 'text',
          code: `first: outcome "added", deliveries 2
again: outcome "kept", deliveries 0`,
        },
      ],
      result:
        'Standard Webhooks signatures, Svix’s schedule with Retry-After, pause and disable of a failing endpoint, replay, and public addresses only.',
    },
    more: { href: '/webhooks/', label: 'Webhooks: endpoints, the sender, replay' },
  },
  {
    // Candy card, 2026-11-27. leyyo side: address-guard-guard and address-guard-dns of
    // /address-guard/ (address-guard.curated.ts, outputs in address-guard.generated.json). NestJS
    // side: HttpService of @nestjs/axios has no address check (the `nest` lines of that page).
    id: 'ssrf-guard',
    title: 'A URL from a user, never into your cluster',
    situation: 'Riders paste the link to their CSV export from another app, and Velo fetches it.',
    tags: ['security'],
    isOnLanding: false,
    isCandy: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/axios',
      files: [
        {
          file: 'ride-import.service.ts',
          lang: 'ts',
          code: `async fetchExport(url: string): Promise<number> {
  // http://169.254.169.254/latest/meta-data answers with the pod's credentials
  const reply = await firstValueFrom(this.http.get(url));
  return reply.status;
}`,
        },
      ],
      result:
        'HttpService calls any address; a check of the URL by hand is passed by a name that resolves to 127.0.0.1.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'ride-import.service.ts',
          lang: 'ts',
          code: `async function fetchExport(url: string): Promise<number> {
  const client = new HttpClient({ baseUrl: url, addressGuard: true, retry: { times: 3 } });
  const reply = await client.get('');
  return reply.status;
}`,
        },
        {
          file: 'answers',
          lang: 'text',
          code: `https://169.254.169.254/latest/meta-data
  403 HttpClientAddressRefusedError: 169.254.169.254 is not a public address (169.254.169.254)
https://8.8.8.8/rides.csv
  200`,
        },
      ],
      result:
        'The socket connects only to the address it checked: names and IPv4 in IPv6 too, never retried; a provider that cannot guard refuses to send.',
    },
    more: { href: '/address-guard/', label: 'What the guard refuses, and why on the socket' },
  },
  {
    // Candy card, 2026-11-27. leyyo side: saga-start, saga-compensate and saga-recovery of
    // /outbox-sagas/ (outbox.curated.ts, outputs in outbox.generated.json). NestJS side: @nestjs/cqrs
    // 12.1.3, read in its typings: a saga is `(events$: Observable<IEvent>) => Observable<ICommand>`,
    // with no state, compensation or recovery.
    id: 'sagas',
    title: 'A saga that undoes itself and survives a crash',
    situation:
      'A rider taps Start ride: the fleet reserves the bike, payments charges the card, and the lock says the bike is out of order.',
    tags: ['short-code', 'operations'],
    isOnLanding: false,
    isCandy: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/cqrs',
      files: [
        {
          file: 'rental.sagas.ts',
          lang: 'ts',
          code: `@Saga()
bikeReserved = (events$: Observable<IEvent>): Observable<ICommand> =>
  events$.pipe(
    ofType(BikeReserved),
    map((e) => new ChargeCard(e.rentalId, e.amount)),
  );`,
        },
      ],
      result:
        'A stream from an event to the next command: no state, no compensation, nothing to take over after a crash.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'start-rental.saga.ts',
          lang: 'ts',
          code: `const startRental = sagas.define<{ bike: string; amount: number }>({
  fqn: FQN.of('StartRental'),
  steps: [
    {
      name: 'reserve-bike',
      run: (d, ctx) => Object.assign(new ReserveBike(), { bike: d.bike, key: ctx.key }),
      compensate: (d, r) => Object.assign(new ReleaseBike(), { reservation: r['reserve-bike'] as string }),
    },
    {
      name: 'charge-card',
      run: (d, ctx) => Object.assign(new ChargeCard(), { amount: d.amount, key: ctx.key }),
      compensate: (d, r) => Object.assign(new RefundCard(), { payment: (r['charge-card'] as string | undefined) ?? '' }),
    },
    { name: 'unlock-bike', run: (d) => Object.assign(new UnlockBike(), { bike: d.bike }) },
  ],
});`,
        },
        {
          file: 'sent',
          lang: 'text',
          code: `the lock refuses (409): reserve b-17, charge 12, unlock b-17, refund pay-12, release res-b-17
  status "compensated"
the pod died after the charge: another pod sends unlock b-17
  status "completed"`,
        },
      ],
      result:
        'Every step is kept with a lease; a failed step undoes the others last first, and a run of a dead pod goes on from where it stopped.',
    },
    more: { href: '/outbox-sagas/#saga', label: 'Sagas: compensation and recovery' },
  },
  {
    // Card of 2026-11-27, not a candy: Prisma Migrate takes an advisory lock and keeps checksums,
    // knex keeps a lock table. NestJS documents TypeORM first; TypeORM 1.1.2's MigrationExecutor
    // (read in orm-mono's node_modules) takes no lock and keeps no checksum. leyyo side:
    // migrate-checksums and migrate-one-pod-timeout of /migrate/ (migrate.curated.ts, outputs in
    // migrate.generated.json); the default wait is 5 minutes, the example waits 100 ms.
    id: 'migrations-one-pod',
    title: 'Ten pods start, the migrations run once',
    situation:
      'A deploy starts ten pods of the shop at once, and someone edited V001 instead of writing V002.',
    tags: ['operations'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + TypeORM',
      files: [
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `TypeOrmModule.forRoot({
  // ...
  migrations: ['dist/migrations/*.js'],
  migrationsRun: true, // every pod runs them at start
}),`,
        },
      ],
      result:
        'TypeORM takes no lock and keeps no checksum, so pods starting together race; Prisma Migrate locks and keeps checksums, knex locks.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'migrations/sqlite/main/V001__shops.sql',
          lang: 'sql',
          code: `CREATE TABLE shops (id TEXT PRIMARY KEY, city TEXT); -- city added after it ran`,
        },
        {
          file: 'leyyo run sql.migrate',
          lang: 'text',
          code: `DeveloperError: The migration 1 (shops) of sqlite/main changed after it was applied
MigrateLockTimeoutError: The migrations of main were locked by another process for longer than 100 ms`,
        },
      ],
      result:
        "One engine for SQL and every data source: the database's lock or a lease, a SHA-256 per file, a step in code beside the files.",
    },
    more: { href: '/migrate/', label: 'Migrations: checksums, locks and leases' },
  },
  {
    // Candy card, 2026-11-27. Measured: scenario n-plus-one of /measured-vs-nestjs/ (nvl-t1, nvl-t2,
    // 2026-11-26): @nestjs/graphql 14.2.2 with Apollo 5 read 50 customers for 50 orders as
    // documented, 1 + 1 with the DataLoader recipe; @leyyo/graphql 2.0.30 read 1 + 1 with one call
    // of a batch field. A candy because neither NestJS nor its packages batch: the loader is the
    // third-party dataloader, wired per request by hand.
    id: 'graphql-batch',
    title: '50 customers in one read, without DataLoader',
    situation:
      'The order list page is slow, and the database log shows one customer query per order.',
    tags: ['short-code'],
    isOnLanding: false,
    isCandy: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/graphql + dataloader',
      files: [
        {
          file: 'customer.loader.ts',
          lang: 'ts',
          code: `export function createLoaders(store: OrderStore): Loaders {
  return { customer: new DataLoader((ids) => Promise.resolve(store.readCustomers(ids))) };
}`,
        },
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `context: ({ req }) => ({ req, loaders: createLoaders(store) }), // one per request`,
        },
        {
          file: 'customer.resolver.ts',
          lang: 'ts',
          code: `@ResolveField(() => Customer)
customer(@Parent() order: BookOrder, @Context('loaders') loaders: Loaders) {
  return loaders.customer.load(order.customerId);
}`,
        },
      ],
      result:
        'As documented, 50 resolver calls read 50 customers; the DataLoader recipe gets 1 + 1 reads with a loader per request.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order.resolver.ts',
          lang: 'ts',
          code: `@GraphqlField({ isBatch: true })
@NoInput()
@Output('velo.shop.Customer[]')
customer(_input: undefined, ctx: HandlerContext): (CustomerRecord | undefined)[] {
  const orders = graphqlEngine.parentsOf(ctx) as BookOrder[];
  return this._store.readCustomers(orders.map((o) => o.customerId));
}`,
        },
      ],
      result: 'One method gets every parent of the answer: 1 call, 1 + 1 reads, nothing to wire.',
    },
    more: { href: '/measured-vs-nestjs/#n-plus-one', label: 'Measured on 50 orders' },
  },
  {
    // Candy card, 2026-11-27. leyyo side: cache-broadcast of /cache/ (#local, cache.curated.ts,
    // outputs in cache.generated.json). NestJS side: @nestjs/cache-manager with a memory store in
    // front of Redis, as its documentation shows; a `del` clears this pod's stores only (the
    // `nest` line of /cache/#local).
    id: 'forget-every-pod',
    title: 'A new price, forgotten on every pod',
    situation:
      'Price plans are kept in each pod’s memory, and a new price saved on pod A must reach pod B now.',
    tags: ['short-code', 'operations'],
    isOnLanding: false,
    isCandy: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/cache-manager',
      files: [
        {
          file: 'app.module.ts',
          lang: 'ts',
          code: `CacheModule.registerAsync({
  useFactory: () => ({
    stores: [new Keyv({ store: new CacheableMemory({ lruSize: 1000 }) }), createKeyv(REDIS_URL)],
  }),
}),`,
        },
        {
          file: 'plan.service.ts',
          lang: 'ts',
          code: `await this.repo.update(id, plan);
await this.cache.del(\`plan:\${id}\`); // this pod's memory and Redis`,
        },
      ],
      result:
        'Every other pod keeps its copy until the TTL, unless a pub/sub of your own clears it.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'plans.ts',
          lang: 'ts',
          code: `const plans = new CacheAside<Plan>({
  name: 'plan',
  load: (id) => planRepo.find(id),
  local: { maxEntries: 1000 },
  broadcast: { topic: 'pricing.plan-forgotten', publish }, // every pod hears every forget
});

await plans.forget(['p-day']);`,
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `hub.useTopics(brokerHubTopics('main'));`,
        },
        {
          file: 'loads',
          lang: 'text',
          code: `pod-a p-day, pod-b p-day
forget on pod A, then pod-b p-day again: 10`,
        },
      ],
      result:
        'The forget drops the ids on its pod at once and every pod hears it; a lost publish is a warning, and the TTL stays the bound.',
    },
    more: { href: '/cache/#local', label: 'In the process, and on every pod' },
  },
  {
    // Candy card, 2026-11-27. leyyo side: headers-app of /reading-headers/ (#app,
    // headers.curated.ts, outputs in headers.generated.json). NestJS side: nothing built in; a
    // guard of your own (the `nest` line of that section).
    id: 'outdated-apps',
    title: 'Turn away an app too old to serve',
    situation:
      'Version 2.9 of the Velo app still shows last year’s prices, and riders are charged the new ones.',
    tags: ['short-code', 'standardization'],
    isOnLanding: false,
    isCandy: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS',
      files: [
        {
          file: 'min-app-version.guard.ts',
          lang: 'ts',
          code: `@Injectable()
export class MinAppVersionGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const app = String(ctx.switchToHttp().getRequest().headers['app'] ?? '');
    const [name, version] = app.split('/');
    if (name === 'velo-app' && semver.lt(version ?? '0.0.0', '3.0.0')) throw new ForbiddenException();
    return true;
  }
}`,
        },
      ],
      result:
        'A guard per service: parse the header, compare the versions, decide what the app is told.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'price.controller.ts',
          lang: 'ts',
          code: `@Controller({ path: '/prices' })
@CallerApp()
@CallerAppCheck() // refuses an outdated app when the config says so
class PriceController {}`,
        },
        {
          file: '.env',
          lang: 'dotenv',
          code: `CALLER_APP_MINIMUM="velo-app=3.0.0"
CALLER_APP_SHOULD_REFUSE=true`,
        },
        {
          file: 'answers',
          lang: 'text',
          code: `App: velo-app/2.9.0  403 leyyo.caller.OutdatedAppError, App-Expected-Version: 3.0.0
App: velo-app/3.2.0  200 { "name": "Spring" }`,
        },
      ],
      result:
        'The minimum per app is config; an old app gets 403 and the version it needs, a browser passes.',
    },
    more: { href: '/reading-headers/#app', label: 'An app too old to serve' },
  },
  {
    // Candy card, 2026-11-27. leyyo side: payments-checkout of /payments/ (payments.curated.ts,
    // outputs in payments.generated.json). Providers counted in payment-mono/workspaces: 15
    // drivers, each with test/suite.test.ts running paymentSuite against a fake of its provider;
    // the sandbox runs are still to do (#providers of that page). NestJS side: no payment module.
    id: 'one-payment-api',
    title: 'One payment API, fifteen providers',
    situation:
      'Velo takes payments with Stripe in Europe and iyzico in Turkey, and wants Razorpay for India next.',
    tags: ['portability', 'standardization'],
    isOnLanding: false,
    isCandy: true,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + the providers’ SDKs',
      files: [
        {
          file: 'order-payments.service.ts',
          lang: 'ts',
          code: `const session = await this.stripe.checkout.sessions.create(
  {
    mode: 'payment',
    line_items: [{ price_data: { currency: 'eur', unit_amount: 1050, product_data: { name: 'R-1001' } }, quantity: 1 }],
    success_url: 'https://shop.example/orders/return',
  },
  { idempotencyKey: 'order-R-1001' },
);
// iyzico, Razorpay: another SDK each`,
        },
      ],
      result:
        'No payment module: one SDK per provider, each with its own amounts, states, errors and notifications.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'order-payments.service.ts',
          lang: 'ts',
          code: `return this.payment.checkout({
  amount: { value: order.totalMinor, currency: 'EUR' }, // 10.50 EUR is 1050
  reference: order.number,
  returnUrl: 'https://shop.example/orders/return',
  idempotencyKey: \`order-\${order.number}\`, // a second click gets the same page
});`,
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `PaymentStripe.configure(PAYMENT_STRIPE_CONFIG).attach();`,
        },
      ],
      result:
        'One API, one life of a payment and one set of errors over 15 drivers; each passes the shared suite against a fake of its provider, sandbox runs are still to do.',
    },
    more: { href: '/payments/', label: 'Payments: checkout, notifications, drivers' },
  },
  {
    // Card of 2026-11-27, not a candy: @nestjs/bullmq has delayed jobs (`delay`, `jobId`,
    // `job.remove()`). The card shows only what BullMQ leaves to the processor: the check of the
    // job's records right after the claim, and its recorded reason. leyyo side: delayed-records of
    // /delayed-jobs/ (#records, delayed-jobs.curated.ts, outputs in delayed-jobs.generated.json).
    id: 'jobs-tied-to-records',
    title: 'A reminder that knows the invoice moved on',
    situation:
      'Payment reminders go out three days after an invoice; by then one was paid, one trashed, one removed and one corrected.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.6',
    nest: {
      label: 'NestJS + @nestjs/bullmq',
      files: [
        {
          file: 'reminder.processor.ts',
          lang: 'ts',
          code: `@Processor('reminders')
export class ReminderProcessor extends WorkerHost {
  async process(job: Job<{ invoiceId: string }>) {
    const invoice = await this.invoices.findOneBy({ id: job.data.invoiceId });
    if (invoice?.status !== 'sent') return; // a check per processor, by hand
    await this.mail.remind(invoice);
  }
}`,
        },
      ],
      result:
        'The delay is kept in Redis; whether the invoice moved on is a check per processor, and a skip is recorded nowhere unless it logs.',
    },
    leyyo: {
      label: 'leyyo',
      files: [
        {
          file: 'payment-reminder.job.ts',
          lang: 'ts',
          code: `@DelayedJob()
class PaymentReminderJob extends EntityDelayedJob<TiedJobData> {
  override async run(ctx: DelayedJobContext<TiedJobData>): Promise<void> {
    // send the reminder
  }
}

const records = [recordTies.of(Invoice, id, { field: 'status', values: ['sent'] })]; // or { revision: 1 }
await delayedJobs.schedule(PaymentReminderJob, { delayMs: 3 * DAY, data: { records }, key: id });`,
        },
        {
          file: 'outcomes',
          lang: 'text',
          code: `inv-1 ran, inv-2 record-moved-on, inv-3 record-trashed,
inv-4 record-removed, inv-5 record-changed`,
        },
      ],
      result:
        'Read past the cache right after the claim, each skip kept with its reason; the jobs live in the database the app’s entities already use.',
    },
    more: { href: '/delayed-jobs/#records', label: 'Jobs tied to records' },
  },
];
