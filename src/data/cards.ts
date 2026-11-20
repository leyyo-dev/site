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
  // 'Output is a whitelist' (card 1) was dropped on 2026-11-20: NestJS 12's
  // StandardSchemaSerializerInterceptor with a zod or Valibot schema strips undeclared fields too.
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
    // Card 44 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-19. Nest has
    // no relation layer: its best form is the ORM's join with select and a batched call by hand.
    id: 'relations',
    title: 'Relations without joins, N+1 or stale names',
    situation:
      '100 order lines with their bike model and branch; the models live in another service.',
    tags: ['standardization', 'short-code'],
    isOnLanding: true,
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
  @Field('leyyo.core.Integer') quantity!: number;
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
    // Cards 3 and 4 of common-mono docs/site-home.md, merged; checked against NestJS 12.5 on
    // 2026-11-20 (nestjs-paginate 16, TypeORM 1.1). Nest has no CRUD layer: its best form is
    // nestjs-paginate for the list and `nest g resource` for the rest.
    id: 'entity-api',
    title: 'A full API from one entity',
    situation:
      'Orders: a list with filters, sort and paging, plus create, read, update and delete.',
    tags: ['short-code', 'standardization', 'portability'],
    isOnLanding: false,
    nestVersion: '12.5',
    nest: {
      label: 'NestJS + nestjs-paginate + TypeORM',
      files: [
        {
          file: 'order.entity.ts',
          lang: 'ts',
          code: `@Entity()
export class Order {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column() status: string;
  @Column('int') total: number;
  @Column() note: string;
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
          code: `@Entity('com.velo.sales.Order')
export class Order {
  @Field('leyyo.core.PlainText') id!: string;
  @Field('leyyo.core.PlainText') @Filterable() status!: string;
  @Field('leyyo.core.Integer') @Filterable() @Sortable() total!: number;
  @Field('leyyo.core.PlainText') note!: string;
}

export class OrderRepo extends Repo<Order> {
  constructor() {
    super(Order, { collection: 'orders' });
  }
}`,
        },
        {
          file: 'order.controller.ts',
          lang: 'ts',
          code: `@HttpApi('/orders')
export class OrderApi extends EntityApi(Order) {}

@Controller()
export class OrderController extends EntityController(OrderApi, Order) {}
// ?limit=500 → 100; filter by note → 422 FilterFieldError`,
        },
      ],
      result:
        'List, filter, report, one, create, replace, patch, remove, clone and pairs, as { items, pagination }, on SQL, MongoDB, Couchbase and more.',
    },
  },
  {
    // Card 7 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'time-limits',
    title: 'Time limits built in',
    situation: 'A report may run for 3 seconds at most.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.5',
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
          code: `@Controller({ path: '/reports' })
export class ReportController {
  @Get()
  @Timeout(3_000)
  report() { ... }
}`,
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
    nestVersion: '12.5',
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
    @Inject(KNEX) private db: Knex,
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
          code: `export const KNEX = token<Knex>('velo.orders.Knex');

container.provide(KNEX, {
  useFactory: () => knex({ client: 'pg', connection: config.get(DbConfig).url }),
});
container.provide(S3Client, { useValue: new S3Client({ region: 'eu-central-1' }) });

@Injectable()
class KnexPool {
  @Inject(KNEX) accessor db!: Knex;
  @OnShutdown() close() {
    return this.db.destroy();
  }
}`,
        },
        {
          file: 'order.repo.ts',
          lang: 'ts',
          code: `@Injectable()
export class OrderRepo {
  @Inject(KNEX) accessor db!: Knex;
  @Inject(S3Client) accessor s3!: S3Client;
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
    nestVersion: '12.5',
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
          code: `@Injectable()
export class OrderService {
  @Inject(PaymentService) accessor payments!: PaymentService;
}`,
        },
        {
          file: 'payment.service.ts',
          lang: 'ts',
          code: `@Injectable()
export class PaymentService {
  @Inject(lazyRef(() => OrderService)) accessor orders!: OrderService;
}`,
        },
      ],
      result: 'No modules; accessors resolve on first read, one lazyRef closes the import cycle.',
    },
  },
  {
    // Card 14 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'error-language',
    title: "Errors in the caller's language",
    situation: 'A Turkish user hits a locked order, through a broker hop.',
    tags: ['standardization', 'short-code'],
    isOnLanding: false,
    nestVersion: '12.5',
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
          code: `@Fqn(FQN)
@ErrorDef({ message: 'Order {{orderId}} is locked' })
export class OrderLockedError extends ConflictError {}`,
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
    nestVersion: '12.5',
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
          code: `await orders.insert(order); // velo.orders.order.record-created, in the record's transaction`,
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `entityLoops.add(new OutboxRelay({ broker: brokers.get('main') }));`,
        },
      ],
      result:
        "The repository writes every lifecycle event in the write's transaction, on any entity store with transactions: SQL or documents.",
    },
  },
  {
    // Card 28 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20 (run:
    // store 80, cache 90 after a read that outlived an update).
    id: 'cache-aside',
    title: "A cache that can't lie",
    situation: 'A bike model is read through Redis while another request updates it.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.5',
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
          code: `@Injectable()
class BikeModelRepo extends Repo<BikeModel> {
  constructor() {
    super(BikeModel, { collection: 'bike_models', cache: 'main' });
  }
}
// models.find(id), models.update(id, changes): the cache is read and cleared inside`,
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
    title: 'Row rules inside the query',
    situation:
      'A branch manager lists only the repair tickets of her branches, and writes only those.',
    tags: ['security'],
    isOnLanding: false,
    nestVersion: '12.5',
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
          code: `@Entity('velo.workshop.RepairTicket')
class RepairTicket {
  @Field('leyyo.core.PlainText') @Boundary('branch') branchId!: string;
}`,
        },
        {
          file: 'main.ts',
          lang: 'ts',
          code: `securityEntity.install();
recordAccess.useSubject(() => iam.subject()); // the caller's branches, from your IAM`,
        },
        {
          file: 'repair-ticket.controller.ts',
          lang: 'ts',
          code: `@Get('/repair-tickets')
@AuthorizeQuery('see')
list() {
  return this.tickets.list();
}`,
        },
      ],
      result:
        'Every read of the call carries the rule on any entity store; a write out of reach is a 403, a missing filter fails at start.',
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
    nestVersion: '12.5',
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
    "entity-store-main": { "status": "UP", "critical": false, "durationMs": 2.41,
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
    nestVersion: '12.5',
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
          code: `export const caller = defineAslRules<CallerFields>('velo.orders.Caller', {
  branchId: { type: 'leyyo.core.PlainText', setOnce: true },
});

// in the authentication, on any transport
caller.set('branchId', 'velo-istanbul');`,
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
    title: 'Context fields with rules',
    situation:
      'The branch of the caller, set once, sent on to the next service; the user name, never.',
    tags: ['security'],
    isOnLanding: false,
    nestVersion: '12.5',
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
          code: `export const caller = defineAslRules<CallerFields>('velo.orders.Caller', {
  branchId: { type: 'leyyo.core.PlainText', setOnce: true, propagate: true },
  userName: { type: 'leyyo.core.PlainText', pii: true },
});

caller.set('branchId', 'velo-istanbul'); // in the authentication
caller.branchId; // anywhere in the call`,
        },
      ],
      result:
        'A second set is refused, branchId rides baggage from trusted callers only, pii never leaves.',
    },
  },
  {
    // Card 22 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'metrics-traces',
    title: 'Metrics and traces without code',
    situation: 'Spans for every handler and request metrics by route, for Prometheus.',
    tags: ['observability', 'short-code', 'standardization'],
    isOnLanding: false,
    nestVersion: '12.5',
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
    // Card 34 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20.
    id: 'bulk',
    title: 'Three calls, one round trip',
    situation: 'A page needs an order, its customer and a new note in one request.',
    tags: ['security'],
    isOnLanding: false,
    nestVersion: '12.5',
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
    nestVersion: '12.5',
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
        'Containers for its drivers, the missing .env values and a local trace dashboard at :18888.',
    },
  },
  {
    // Card 36 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Both
    // cookie values were produced by running the code.
    id: 'encrypted-cookies',
    title: 'Cookies nobody can read, keys that rotate',
    situation: 'A session id in a cookie, with keys that change without logging anyone out.',
    tags: ['security', 'short-code'],
    isOnLanding: false,
    nestVersion: '12.5',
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
          code: `dataProtection.configure({ store: new EntityKeyStore() });`,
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
    title: 'Test data that tests what breaks',
    situation: 'Twenty valid orders for a test, the same on every run.',
    tags: ['short-code'],
    isOnLanding: false,
    nestVersion: '12.5',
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
          code: `export const orders = defineFactory({ type: CreateOrderDto });
const list = orders.count(20).make();

const velo = veloFactories.orders.count(20).make();
// order-1 at velo-montreal in CAD ... JPY 207840, ISK 299850`,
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
    nestVersion: '12.5',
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
          code: `export const Identified = defineRule('com.acme.Identified', (o: { prefix: string }, Base) => {
  class IdentifiedDto extends Base {
    @Field('leyyo.core.PlainText | undefined') @ServerSet() @StartsWith(o.prefix) id?: string;
  }
  return IdentifiedDto;
});

class OrderDto extends rules(Identified({ prefix: 'ord_' }), Timestamped()) { ... }

rulesOf(OrderDto);
// [{ fqn: 'com.acme.Identified', params: { prefix: 'ord_' } },
//  { fqn: 'com.acme.Timestamped', params: undefined }]`,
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
    nestVersion: '12.5',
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
  @Overridable() calculate(order: Order) { ... }
  round(value: number) { ... }
}`,
        },
        {
          file: 'my-price.service.ts',
          lang: 'ts',
          code: `@Overrider(PriceService)
class MyPriceService extends PriceService {
  override calculate(order: Order) {
    return super.calculate(order) * 1.2;
  }
}`,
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
    title: 'Warnings you can silence, one at a time',
    situation: 'A startup warning does not apply to one class; keep it for every other class.',
    tags: ['operations'],
    isOnLanding: false,
    nestVersion: '12.5',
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
          code: `@Config(FQN.of('DbConfig'), { prefix: 'DB' })
@Suppress('leyyo.core.config.unmatched', 'DB_LEGACY_URL is still set for the old release')
class DbConfig { ... }`,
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
    nestVersion: '12.5',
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
          code: `@Config('velo.orders.Db', { prefix: 'DB', path: 'orders.db' })
class DbConfig {
  @Field('leyyo.core.PlainText') @ConfigKey() @Sealed() host = 'db.local';
  @Field('leyyo.core.Integer') @ConfigKey({ validate: (v) => Number(v) <= 100 }) poolSize = 10;
}

@Injectable()
class Pool {
  @OnConfigChange(DbConfig, 'poolSize') resize(next: number, previous: number) { ... }
}`,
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
    nestVersion: '12.5',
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
    // Card 33 of common-mono docs/site-home.md; checked against NestJS 12.5 on 2026-11-20. Later
    // pods start paused only once a central application answers broker.paused-readers. Tag
    // `operations` decided by Claude, 2026-11-20, user may revise.
    id: 'pause-consumers',
    title: 'Stop a consumer on every pod',
    situation: 'The mail service must stop reading order events for a while, on all its pods.',
    tags: ['operations'],
    isOnLanding: false,
    nestVersion: '12.5',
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
    nestVersion: '12.5',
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
          code: `registry.classesBy(auditedDef); // [OrderDto, OrderService]
registry.decoratorsOf(OrderDto, { category: 'validator' });
// [{ def: Email, kind: 'field', member: 'email', origin: 'direct' }]

@ClearProto({ decorators: [registry.get(Email)] })
class LooseOrderDto extends OrderDto {}`,
        },
      ],
      result: 'Every linked class, typed entries; a subclass drops one decorator, or all of them.',
    },
  },
];
