/**
 * The steps of the tutorial "From NestJS", run for real by `npm run cli:generate`
 * (`commands/cli-examples.cjs`; `--guide` runs only the guides) after the other tutorials, in a
 * folder of its own (`nest-shop`), not in the rental project: a small NestJS service (a module, a
 * controller with `@Get(':id')` and `@Post`, a class-validator DTO, a service with constructor
 * injection, a `NotFoundException`, a `ConfigService` read, an API key guard registered as
 * `APP_GUARD` with a `@Public()` decorator, which moves onto the route that writes) is built and called with curl; `leyyo convert nest
 * --dry-run` prints the report, `leyyo convert nest` rewrites it with the toolchain of
 * `leyyo new`; the packages are added; the open items are resolved by hand; the
 * converted service answers the same calls; `leyyo doctor` and `npm run check` pass at the end.
 *
 * The helpers of the run (the printer of the answers, the editor of the files, the logs and pids
 * of the servers) live in the work folder next to `nest-shop` (`../.shop-*`), so the checks of the
 * project never see them. Every helper is removed by the last step.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { CliExample } from './cli/types.ts';

/** A file written as the step writes it. */
const write = (file: string, content: string): string => `cat > ${file} <<'EOF'\n${content}EOF`;

/**
 * Prints an answer of `curl -i` (on its input): the status line, the headers named as arguments
 * (their values masked: a correlation id changes on every run) and the body, a JSON body
 * indented without its time and correlation id.
 */
const ANSWER_PRINTER = `const fs = require('node:fs');
const shown = new Set(process.argv.slice(2).map((h) => h.toLowerCase()));
const [head = '', ...rest] = fs.readFileSync(0, 'utf8').split(/\\r?\\n\\r?\\n/);
const [status = '', ...headers] = head.split(/\\r?\\n/);
console.log(status.trim());
for (const line of headers) {
  const name = line.split(':')[0];
  if (shown.has(name.toLowerCase())) console.log(\`\${name}: …\`);
}
const walk = (value) => {
  if (Array.isArray(value)) return value.map(walk);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'time' && key !== 'correlation')
      .map(([key, v]) => [key, walk(v)]),
  );
};
const body = rest.join('\\n\\n').trim();
if (body !== '') {
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    console.log(body);
  }
  if (parsed !== undefined) console.log(JSON.stringify(walk(parsed), null, 2));
}
`;

/**
 * Edits a file by patterns read from the input: a JSON list of `[pattern, replacement]`, each a
 * regular expression (multiline) replaced once. Fails when a pattern is not there, so a change of
 * what the converter writes is seen here.
 */
const FILE_EDITOR = `const fs = require('node:fs');
const file = process.argv[2];
let text = fs.readFileSync(file, 'utf8');
for (const [pattern, replacement] of JSON.parse(fs.readFileSync(0, 'utf8'))) {
  const re = new RegExp(pattern, 'm');
  if (!re.test(text)) throw new Error(file + ': not found: ' + pattern);
  text = text.replace(re, replacement);
}
fs.writeFileSync(file, text);
`;

/** Edits `file` with the editor of the run. */
const edit = (file: string, pairs: readonly (readonly [string, string])[]): string =>
  `node ../.shop-edit.cjs ${file} <<'EOF'\n${JSON.stringify(pairs)}\nEOF`;

// ---------------------------------------------------------------------------------------------
// The NestJS service, as the team has it today.

const NEST_PACKAGE = `{
  "name": "nest-shop",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "start": "node dist/main.js"
  },
  "dependencies": {
    "@nestjs/common": "^11.0.0",
    "@nestjs/config": "^4.0.0",
    "@nestjs/core": "^11.0.0",
    "@nestjs/platform-express": "^11.0.0",
    "class-transformer": "^0.5.1",
    "class-validator": "^0.14.0",
    "reflect-metadata": "^0.2.0",
    "rxjs": "^7.8.0"
  },
  "devDependencies": {
    "@types/node": "^24.0.0",
    "typescript": "~5.9.0"
  }
}
`;

const NEST_TSCONFIG = `{
  "compilerOptions": {
    "target": "es2022",
    "module": "commonjs",
    "outDir": "dist",
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "strict": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
`;

const NEST_GITIGNORE = `node_modules/
dist/
.env
`;

/** The values of a developer machine; every environment sets its own. */
const NEST_ENV = `SHOP_API_KEY=dev-key-of-the-shop
SHOP_CURRENCY=EUR
`;

const APP_MODULE = `import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ApiKeyGuard } from './api-key.guard';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true })],
  controllers: [ProductsController],
  providers: [ProductsService, { provide: APP_GUARD, useClass: ApiKeyGuard }],
})
export class AppModule {}
`;

const CREATE_PRODUCT_DTO = `import { IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class CreateProductDto {
  @IsString() @MinLength(2) @MaxLength(80) name!: string;
  @IsInt() @Min(1) priceCents!: number;
  @IsOptional() @IsString() description?: string;
}
`;

const PRODUCT = `export interface Product {
  id: string;
  name: string;
  priceCents: number;
  currency: string;
  description?: string;
}
`;

const PRODUCTS_SERVICE = `import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CreateProductDto } from './create-product.dto';
import { Product } from './product';

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);
  private readonly products = new Map<string, Product>();

  constructor(private readonly config: ConfigService) {}

  create(dto: CreateProductDto): Product {
    const id = String(this.products.size + 1);
    const currency = this.config.get<string>('SHOP_CURRENCY', 'EUR');
    const product: Product = { id, currency, ...dto };
    this.products.set(id, product);
    this.logger.log(\`product \${id} created\`);
    return product;
  }

  get(id: string): Product {
    const product = this.products.get(id);
    if (!product) throw new NotFoundException(\`product \${id} not found\`);
    return product;
  }
}
`;

const NEST_GUARD = `import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { IS_PUBLIC } from './public.decorator';

/** Every route needs the shop's key in x-api-key, unless it is @Public(). */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const request = context.switchToHttp().getRequest();
    return request.headers['x-api-key'] === this.config.get<string>('SHOP_API_KEY');
  }
}
`;

const NEST_PUBLIC = `import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** Marks a route that needs no API key. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
`;

const PRODUCTS_CONTROLLER = `import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CreateProductDto } from './create-product.dto';
import { Product } from './product';
import { ProductsService } from './products.service';
import { Public } from './public.decorator';

@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Post()
  create(@Body() dto: CreateProductDto): Product {
    return this.products.create(dto);
  }

  @Public()
  @Get(':id')
  get(@Param('id') id: string): Product {
    return this.products.get(id);
  }
}
`;

const NEST_MAIN = `import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
`;

// ---------------------------------------------------------------------------------------------
// The open items, resolved by hand.

/** The guard as a check of Leyyo, put on the routes that need the key, the key from the config. */
const LEYYO_GUARD = `import {
  CALL_REQUEST,
  config,
  defineCheck,
  ForbiddenError,
  type HandlerContext,
} from '@leyyo/core';
import { ShopConfig } from './config/shop.config.ts';
import { FQN } from './leyyo/namespace.ts';

/** A route marked @ApiKeyGuard() needs the shop's key in Api-Key (or X-Api-Key). */
const apiKeyGuardDef = defineCheck({
  fqn: FQN.of('ApiKeyGuard'),
  contexts: ['http'],
  // \`security\`: security middleware. \`secures-itself\`: it checks the caller by itself, so its route
  // needs no security layer; @Public() never drops such a check.
  tags: ['security', 'secures-itself'],
  failure: ForbiddenError,
  // X-Api-Key arrives as api-key: Leyyo reads the X- form of its own headers by the plain name.
  callback: (ctx: HandlerContext) =>
    ctx.find(CALL_REQUEST)?.headers['api-key'] === config.get(ShopConfig).apiKey,
});

export const ApiKeyGuard = apiKeyGuardDef.factory(() => apiKeyGuardDef.decorate());
`;

const LEYYO_PUBLIC = `import { registry } from '@leyyo/core';
import { FQN } from './leyyo/namespace.ts';

const publicDef = registry.define({
  fqn: FQN.of('Public'),
  targets: ['class', 'method'],
  // \`opens-security\`: the routes it marks are open to everyone and ask for no caller.
  tags: ['opens-security'],
});

/** Marks a route that is open to everyone. */
export const Public = publicDef.factory(() => publicDef.decorate());
`;

const LEYYO_CONFIG = `import { Config, Field, Secret } from '@leyyo/core';
import { FQN } from '../leyyo/namespace.ts';

/** The keys of the shop (\`SHOP_*\`), checked when the config loads at the start. */
@Config(FQN, { prefix: 'SHOP' })
export class ShopConfig {
  /** \`SHOP_API_KEY\`: the key a write sends. Required: without it the service does not start. */
  @Field('leyyo.core.PlainText')
  @Secret()
  apiKey!: string;
  /** \`SHOP_CURRENCY\`. */
  @Field('leyyo.core.PlainText')
  currency = 'EUR';
}
`;

/** The type import the lint asks for, and the review of the log line: a fixed sentence, the id in the fields. */
const SERVICE_EDIT = edit('src/products.service.ts', [
  // Only a type here: `import type` costs nothing when the service starts.
  [
    "^import \\{ CreateProductDto \\} from './create-product.dto.ts';$",
    "import type { CreateProductDto } from './create-product.dto.ts';",
  ],
  [
    '^ *// leyyo-convert#\\d+:start review log-message\\n(?: *// >.*\\n)+ *this\\.logger\\.info\\(`product \\$\\{id\\} created`\\);\\n *// leyyo-convert#\\d+:end\\n',
    "    this.logger.info('product created', { id });\n",
  ],
]);

/** The guard on the route that writes. */
const CONTROLLER_EDIT = edit('src/products.controller.ts', [
  [
    "^import \\{ Public \\} from './public.decorator.ts';$",
    "import { ApiKeyGuard } from './api-key.guard.ts';\nimport { Public } from './public.decorator.ts';",
  ],
  ['^  @Post\\(\\)$', '  @ApiKeyGuard()\n  @Post()'],
]);

/** The note of the error body is done: the clients were told. */
const MAIN_EDIT = edit('src/main.ts', [['^// leyyo-convert#\\d+:contract error-body .*\\n', '']]);

/** Every environment sets SHOP_API_KEY: the item of the keys is done. */
const ENV_EDIT = edit('.env', [['^# leyyo-convert#\\d+:config env-keys .*\\n', '']]);

const PRODUCTS_TEST = `import { strict as assert } from 'node:assert';
import { describe, test } from 'vitest';
import { ForbiddenError, NotFoundError, ValidationError } from '@leyyo/core';
import { testKit } from '@leyyo/test';
import { vitestKit } from '@leyyo/test/vitest';
import { ProductsController } from '../src/products.controller.ts';
import '../src/products.service.ts';

describe('products', () => {
  // The application without a server, with a key of its own.
  const app = vitestKit.useTestApp({ config: { SHOP_API_KEY: 'a-test-key' } });
  const withKey = { headers: { 'api-key': 'a-test-key' } };
  const lamp = { name: 'Trail lamp', priceCents: 2490 };

  test('a product is created with the key, and read back without it', async () => {
    testKit.assertSuccess(await app().call(ProductsController, 'create', lamp, withKey));
    const read = await app().call(ProductsController, 'get', { id: '1' });
    testKit.assertSuccess(read);
    assert.deepEqual(read.ok && read.body, { id: '1', currency: 'EUR', ...lamp });
  });

  test('a write without the key is refused', async () => {
    const result = await app().call(ProductsController, 'create', lamp);
    testKit.assertFailure(result, ForbiddenError);
  });

  test('a product that is not there is a NotFoundError', async () => {
    const result = await app().call(ProductsController, 'get', { id: '99' });
    testKit.assertFailure(result, NotFoundError);
  });

  test('a name of one letter and a price of 0 are refused before the handler', async () => {
    const bad = { name: 'x', priceCents: 0 };
    const result = await app().call(ProductsController, 'create', bad, withKey);
    testKit.assertFailure(result, ValidationError);
  });
});
`;

// ---------------------------------------------------------------------------------------------
// Starting and stopping the servers.

/** Fails when another server answers on port 3000 (a tutorial before left one running). */
const PORT_FREE =
  'if curl -s -o /dev/null http://localhost:3000/; then echo "port 3000 answers already"; exit 1; fi';

/** Waits until the server answers on port 3000; a 404 counts. */
const WAIT_UP =
  'for i in $(seq 1 360); do s=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/products/1); [ "$s" != "000" ] && break; sleep 0.5; done';

/** Stops the server whose process group is in `pidFile`, and waits until the port is free. */
const stop = (pidFile: string): string =>
  [
    `kill -- -$(cat ${pidFile}) 2>/dev/null`,
    `for i in $(seq 1 40); do kill -0 -$(cat ${pidFile}) 2>/dev/null || break; sleep 0.5; done`,
    'for i in $(seq 1 20); do curl -s -o /dev/null http://localhost:3000/ || break; sleep 0.5; done',
    `rm -f ${pidFile}`,
  ].join('; ');

// ---------------------------------------------------------------------------------------------
// The calls, the same before and after.

/** A command as the page shows it, and as it runs. */
interface Call {
  readonly shown: string;
  readonly run: string;
}

/** A call the page shows as it runs. */
const same = (command: string): Call => ({ shown: command, run: command });

const JSON_TYPE = '-H "content-type: application/json"';
const KEY = '-H "x-api-key: dev-key-of-the-shop"';

/** A curl that shows its answer with `-i`: the status line, the correlation id and the body. */
const curl = (args: string): Call => ({
  shown: `curl -i ${args}`,
  run: `set -o pipefail; curl -s -i ${args} | node ../.shop-answer.cjs correlation-id`,
});

/** The five calls a client of the shop makes, run against NestJS first and Leyyo after. */
const CALLS: readonly Call[] = [
  curl(
    `-X POST http://localhost:3000/products ${JSON_TYPE} ${KEY} \\\n  -d '{"name":"Trail lamp","priceCents":2490,"color":"red"}'`,
  ),
  curl('http://localhost:3000/products/1'),
  curl('http://localhost:3000/products/9'),
  curl(
    `-X POST http://localhost:3000/products ${JSON_TYPE} ${KEY} \\\n  -d '{"name":"x","priceCents":0}'`,
  ),
  curl(`-X POST http://localhost:3000/products ${JSON_TYPE} -d '{"name":"Bell","priceCents":900}'`),
];

/** Vitest's start time and duration change on every run; the page leaves them out. */
const NO_TIMES = 'grep -v -E "Start at|Duration"';

// ---------------------------------------------------------------------------------------------
// The steps.

interface Step {
  readonly example: Omit<CliExample, 'commands'>;
  readonly calls: readonly Call[];
}

const STEPS: readonly Step[] = [
  {
    example: {
      id: 'tn-nest',
      title: 'The NestJS service',
      intro: '',
      cwd: 'nest-shop',
      prepare: [
        write('../.shop-answer.cjs', ANSWER_PRINTER),
        write('../.shop-edit.cjs', FILE_EDITOR),
        'mkdir -p src',
        write('package.json', NEST_PACKAGE),
        write('tsconfig.json', NEST_TSCONFIG),
        write('.gitignore', NEST_GITIGNORE),
        write('.env', NEST_ENV),
        write('src/app.module.ts', APP_MODULE),
        write('src/create-product.dto.ts', CREATE_PRODUCT_DTO),
        write('src/product.ts', PRODUCT),
        write('src/products.service.ts', PRODUCTS_SERVICE),
        write('src/api-key.guard.ts', NEST_GUARD),
        write('src/public.decorator.ts', NEST_PUBLIC),
        write('src/products.controller.ts', PRODUCTS_CONTROLLER),
        write('src/main.ts', NEST_MAIN),
        'npm install --no-audit --no-fund --loglevel=error > /dev/null',
        PORT_FREE,
      ],
      files: [
        'src/app.module.ts',
        'src/products.controller.ts',
        'src/create-product.dto.ts',
        'src/products.service.ts',
        'src/api-key.guard.ts',
        'src/public.decorator.ts',
        'src/main.ts',
      ],
      cleanup: [stop('../.shop-nest.pid'), 'rm -f ../.shop-nest.log'],
    },
    calls: [
      same('npm run build'),
      {
        shown: 'npm start &',
        run: `set -m; nohup npm start > ../.shop-nest.log 2>&1 < /dev/null & echo $! > ../.shop-nest.pid; ${WAIT_UP}`,
      },
      ...CALLS,
    ],
  },
  {
    example: {
      id: 'tn-dry',
      title: 'The report first',
      intro: '',
      cwd: 'nest-shop',
    },
    calls: [
      same('git init -q && git add -A && git commit -q -m "nest-shop on NestJS"'),
      same('leyyo convert nest --dry-run --fqn shop'),
    ],
  },
  {
    example: {
      id: 'tn-convert',
      title: 'The rewrite',
      intro: '',
      cwd: 'nest-shop',
      files: [
        'src/products.controller.ts',
        'src/create-product.dto.ts',
        'src/products.service.ts',
        'src/config/shop.config.ts',
        'src/api-key.guard.ts',
        'src/public.decorator.ts',
        'src/app.module.ts',
        'src/main.ts',
        '.env',
        'package.json',
      ],
      cleanup: ['rm -f ../.shop-convert.txt'],
    },
    calls: [
      {
        shown: 'leyyo convert nest --fqn shop',
        run: 'leyyo convert nest --fqn shop > ../.shop-convert.txt && head -3 ../.shop-convert.txt',
      },
      same('git status --short'),
      same("jq -c '.items[] | {id, kind, reason, file, line}' leyyo-convert.json"),
    ],
  },
  {
    example: {
      id: 'tn-tooling',
      title: 'The packages',
      intro: '',
      cwd: 'nest-shop',
      files: ['package.json'],
    },
    calls: [
      same(
        'leyyo add @leyyo/common-http @leyyo/core @leyyo/rule-validator @leyyo/server @leyyo/server-node --no-install',
      ),
      {
        shown: 'npm install',
        run: 'npm install --no-audit --no-fund --loglevel=error > /dev/null',
      },
      // Open items are problems of the doctor: it fails here, and says why.
      { shown: 'npx leyyo doctor', run: 'npx leyyo doctor || echo "(exit code $?)"' },
    ],
  },
  {
    example: {
      id: 'tn-resolve',
      title: 'The open items, by hand',
      intro: '',
      cwd: 'nest-shop',
      prepare: [
        write('src/api-key.guard.ts', LEYYO_GUARD),
        write('src/public.decorator.ts', LEYYO_PUBLIC),
        write('src/config/shop.config.ts', LEYYO_CONFIG),
        SERVICE_EDIT,
        CONTROLLER_EDIT,
        MAIN_EDIT,
        ENV_EDIT,
      ],
      files: [
        'src/api-key.guard.ts',
        'src/public.decorator.ts',
        'src/products.controller.ts',
        'src/config/shop.config.ts',
        '.env',
        'src/products.service.ts',
      ],
    },
    calls: [same('rm src/app.module.ts'), same('npx leyyo doctor')],
  },
  {
    example: {
      id: 'tn-run',
      title: 'The same calls',
      intro: '',
      cwd: 'nest-shop',
      prepare: [
        PORT_FREE,
        `set -m; nohup npm run dev > ../.shop-dev.log 2>&1 < /dev/null & echo $! > ../.shop-dev.pid; ${WAIT_UP}`,
      ],
      cleanup: [stop('../.shop-dev.pid'), 'rm -f ../.shop-dev.log'],
    },
    calls: [
      ...CALLS,
      // The warning of the first call, from the terminal of npm run dev.
      same(`grep '"level":"warn"' ../.shop-dev.log`),
    ],
  },
  {
    example: {
      id: 'tn-green',
      title: 'Doctor and check',
      intro: '',
      cwd: 'nest-shop',
      prepare: ['mkdir -p test', write('test/products.test.ts', PRODUCTS_TEST)],
      files: ['test/products.test.ts'],
      cleanup: ['rm -f ../.shop-answer.cjs ../.shop-edit.cjs'],
    },
    calls: [
      {
        shown: 'npm run fix',
        run: "set -o pipefail; npm run fix 2>&1 | grep -v '(unchanged)' | sed -E 's/ [0-9]+ms$//'",
      },
      { shown: 'npm run check', run: `set -o pipefail; npm run check 2>&1 | ${NO_TIMES}` },
      same('npx leyyo convert clear'),
      same('npx leyyo doctor'),
    ],
  },
];

export const TUTORIAL_EXAMPLES: readonly CliExample[] = STEPS.map((s) => ({
  ...s.example,
  commands: s.calls.map((c) => c.run),
}));

/** The commands of each step as the page shows them, by step id, in the order they ran. */
export const TUTORIAL_SHOWN: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  STEPS.map((s) => [s.example.id, s.calls.map((c) => c.shown)]),
);

/** The packages each step installs, as the reader types it. */
export const TUTORIAL_INSTALLS: Readonly<Record<string, string>> = {
  'tn-nest': 'npm install',
};
