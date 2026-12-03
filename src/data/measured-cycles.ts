/**
 * The tables and the messages of the circular dependencies measurement (`/measured-cycles/`),
 * copied from `workspaces/cycles/README.md` of leyyo/nest-vs-leyyo-mono (nvl-36, tests nvl-t89 to
 * nvl-t104) as they are: the page adds no number and no verdict of its own.
 */
import type { MeasuredTable } from './measured-lazy';

/** The day of the runs. */
export const MEASURED_CYCLES_DAY = '2026-12-03';

/** The six cases and how each side first writes them. */
export const CYCLE_CASES: MeasuredTable = {
  head: ['Case', 'What is written', 'Leyyo, as first written', 'NestJS, as first written'],
  rows: [
    [
      '1',
      "`OrdersService` and `PaymentsService` in two files; a receipt asks the payments, a payment asks the order's total",
      '`@Inject(Other)` accessors on both',
      'constructor parameters on both',
    ],
    [
      '2',
      'a ring: orders → payments → inventory → orders',
      '`@Inject(Next)` accessors',
      'constructor parameters',
    ],
    [
      '3',
      'only the payments take the orders, but `orders.service.ts` imports a constant (`MIN_CHARGE_CENTS`) of `payments.service.ts`',
      'an `@Inject(OrdersService)` accessor',
      'a constructor parameter',
    ],
    [
      '4',
      '`OrdersModule` imports `PaymentsModule` (its controller asks the payments) and the other way round (the payments ask the orders)',
      'no modules: the same two services and controller (`split`)',
      '`imports: [PaymentsModule]` and `imports: [OrdersModule]`',
    ],
    [
      '5',
      'a cycle nothing stops at the import, so only the container can find it',
      '`inject(Other)` in a field initializer on both',
      '`@Inject(TOKEN)` constructor parameters typed by interfaces',
    ],
    [
      '6',
      'two async factories: the ledger of the orders needs the payment gateway, the gateway the ledger',
      '`container.provide(..., { useFactory, deps })` on both',
      '`{ provide, useFactory, inject }` on both',
    ],
  ],
};

/** What every variant did when it was started, and the fix of each. */
export const CYCLE_RESULTS: MeasuredTable = {
  head: [
    'Case',
    'Side',
    'Starts?',
    'Fails when',
    'Who reports it, and how',
    'Fix',
    'Code lines changed',
    'Test',
  ],
  rows: [
    [
      '1',
      'Leyyo',
      'no, exit 1',
      'import',
      'Node.js: `ReferenceError`; no Leyyo key, no hint',
      '`lazyRef(() => OrdersService)` in the file that loads first',
      '1 file, +2 −2',
      'nvl-t89, nvl-t90',
    ],
    [
      '1',
      'NestJS',
      'no, exit 1',
      'import',
      'Node.js: `ReferenceError`; no line of NestJS',
      '`forwardRef()` on both sides is not enough (still the `ReferenceError`); with `WrapperType<T>` on both it runs',
      '2 files, +12 −4, and the type',
      'nvl-t89, nvl-t90',
    ],
    [
      '1',
      'NestJS, CommonJS',
      'no, exit 1',
      'start',
      "NestJS: a log line (`circular import`), then `can't resolve dependencies ... index [0]` with the `import type` hint",
      '`forwardRef()` on both sides',
      '2 files, +10 −4',
      'nvl-t92',
    ],
    [
      '2',
      'Leyyo',
      'no, exit 1',
      'import',
      'Node.js: `ReferenceError`',
      'one `lazyRef` in the file that loads first (the inventory)',
      '1 file, +2 −2',
      'nvl-t93, nvl-t94',
    ],
    [
      '2',
      'NestJS',
      'no, exit 1',
      'import',
      'Node.js: `ReferenceError`',
      '`forwardRef()` and `WrapperType<T>` on the three sides',
      '3 files, +18 −6, and the type',
      'nvl-t93, nvl-t94',
    ],
    [
      '3',
      'Leyyo',
      'no, exit 1; yes when the payments are imported first',
      'import',
      'Node.js: `ReferenceError`',
      '`lazyRef` in the payments',
      '1 file, +2 −2',
      'nvl-t95, nvl-t96',
    ],
    [
      '3',
      'NestJS',
      'no, exit 1; yes when the payments are imported first',
      'import',
      'Node.js: `ReferenceError`',
      '`forwardRef()` and `WrapperType<T>` in the payments',
      '1 file, +6 −2, and the type',
      'nvl-t95, nvl-t96',
    ],
    [
      '3',
      'NestJS, CommonJS',
      'no, exit 1',
      'start',
      'NestJS: the log line and `index [0]` message of case 1',
      'not run on this build',
      '–',
      'nvl-t97',
    ],
    ['4', 'Leyyo', 'yes', '–', 'nothing to report: there are no modules', '–', '–', 'nvl-t98'],
    [
      '4',
      'NestJS',
      'no, exit 1',
      'import',
      'Node.js: `ReferenceError` in `payments.module.js`',
      '`forwardRef()` on both `imports`',
      '2 files, +4 −4',
      'nvl-t98, nvl-t99',
    ],
    [
      '4',
      'NestJS, CommonJS',
      'no, exit 1',
      'start',
      'NestJS: `UndefinedModuleException`, the module, the index, `forwardRef()` and the scope',
      'not run on this build',
      '–',
      'nvl-t98',
    ],
    [
      '5',
      'Leyyo',
      '**yes**',
      'first request',
      'Leyyo: 500 `Internal error` to the client; the log has `leyyo.core.di.cycle` with the chain and a fix',
      'the `@Inject` accessor the error names, in `OrdersService`',
      '1 file, +3 −2',
      'nvl-t100, nvl-t102',
    ],
    [
      '5',
      'Leyyo, `eager: true`',
      'no, exit 1',
      'start',
      'Leyyo: `application start failed` with the same error',
      'as above',
      '(+1 −1 to get it at the start)',
      'nvl-t101',
    ],
    [
      '5',
      'NestJS, by token',
      'no, exit 1',
      'start',
      'NestJS: `CircularDependencyException`, one of the two classes, `forwardRef()`',
      '`forwardRef(() => TOKEN)` on both sides',
      '2 files, +10 −4',
      'nvl-t100, nvl-t102',
    ],
    [
      '6',
      'Leyyo',
      'no, exit 1',
      'start',
      'Leyyo: `leyyo.core.di.cycle` with the chain and which dep to drop',
      'drop one dep and read it through `container.get` when it is used',
      '2 files, +4 −5',
      'nvl-t103, nvl-t104',
    ],
    [
      '6',
      'NestJS',
      'no, exit 1',
      'start',
      'NestJS: `CircularDependencyException`, one of the two providers, "factories ... are not supported"',
      '`ModuleRef` in one factory, read when it is used',
      '2 files, +7 −5',
      'nvl-t103, nvl-t104',
    ],
  ],
};

/** The fixes after a change of the load order. */
export const CYCLE_MOVED: MeasuredTable = {
  head: ['Variant', 'Orders loaded first', 'Payments loaded first', 'Test'],
  rows: [
    [
      'Leyyo, case 1, one `lazyRef` (in the payments)',
      'answers',
      'exit 1, `ReferenceError` on `PaymentsService` in `orders.service.js`',
      'nvl-t91',
    ],
    ['Leyyo, case 1, `lazyRef` on both sides (2 files, +4 −4)', 'answers', 'answers', 'nvl-t91'],
    [
      'NestJS, case 1, `forwardRef()` and `WrapperType<T>` both sides',
      'answers',
      'answers',
      'nvl-t91',
    ],
    ['Leyyo, case 3, as first written', 'exit 1', 'answers', 'nvl-t95'],
    ['NestJS, case 3, as first written', 'exit 1', 'answers', 'nvl-t95'],
  ],
};

/** Files and lines of code of each variant. */
export const CYCLE_CODE: MeasuredTable = {
  head: ['Case', 'Leyyo, first written', 'Leyyo, fixed', 'NestJS, first written', 'NestJS, fixed'],
  rows: [
    ['1', '4 files, 57', '4 files, 57', '5 files, 51', '6 files, 60 (`forwardRef` only: 5, 57)'],
    ['2', '5 files, 70', '5 files, 70', '6 files, 67', '7 files, 80'],
    ['3', '4 files, 56', '4 files, 56', '5 files, 52', '6 files, 57'],
    ['4', '4 files, 54', '–', '7 files, 69', '7 files, 69'],
    ['5', '4 files, 55', '4 files, 56', '6 files, 68', '6 files, 74'],
    ['6', '5 files, 72', '5 files, 71', '5 files, 70', '5 files, 72'],
  ],
};

/** Leyyo, case 1 as first written: what Node.js prints. */
export const CYCLE_MSG_LEYYO_IMPORT =
  ".../leyyo/dist/two-services/naive/payments.service.js:51\n            __orders_decorators = [Inject(OrdersService)];\n                                          ^\n\nReferenceError: Cannot access 'OrdersService' before initialization\n    at <static_initializer> (.../payments.service.js:51:43)";

/** NestJS, case 1 as first written: what Node.js prints. */
export const CYCLE_MSG_NEST_IMPORT =
  '.../nest/dist/two-services/naive/payments.service.js:26\n    __metadata("design:paramtypes", [OrdersService])\n                                     ^\n\nReferenceError: Cannot access \'OrdersService\' before initialization\n    at .../payments.service.js:26:38';

/** NestJS, cases 1 and 3 on a CommonJS build. */
export const CYCLE_MSG_NEST_CJS =
  "[Nest] 6836  - 12/03/2026, 5:11:37 PM     LOG [NestFactory] Starting Nest application...\n[Nest] 6836  - 12/03/2026, 5:11:37 PM     LOG [InjectorLogger] Nest encountered an undefined dependency. This may be due to a circular import or a missing dependency declaration.\n[Nest] 6836  - 12/03/2026, 5:11:37 PM   ERROR [ExceptionHandler] UndefinedDependencyException [Error]: Nest can't resolve dependencies of the PaymentsService (?). Please make sure that the argument at index [0] is available in the current module.\n\nPotential solutions:\n- The dependency at index [0] appears to be undefined at runtime\n- This commonly occurs when using 'import type' instead of 'import' for injectable classes\n- Check your imports and change:\n  ❌ import type { SomeService } from './some.service';\n  ✅ import { SomeService } from './some.service';\n- Ensure the imported class is decorated with @Injectable() or is a valid provider\n- If using dynamic imports, ensure the class is available at runtime, not just for type checking\n\nFor more common dependency resolution issues, see: https://docs.nestjs.com/faq/common-errors";

/** NestJS, case 4 on ES modules. */
export const CYCLE_MSG_NEST_MODULE_ESM =
  ".../nest/dist/modules/naive/payments.module.js:15\n        imports: [OrdersModule],\n                  ^\n\nReferenceError: Cannot access 'OrdersModule' before initialization";

/** NestJS, case 4 on CommonJS. */
export const CYCLE_MSG_NEST_MODULE_CJS =
  '[Nest] 6831  - 12/03/2026, 5:11:37 PM   ERROR [ExceptionHandler] UndefinedModuleException [Error]: Nest cannot create the PaymentsModule instance.\nThe module at index [0] of the PaymentsModule "imports" array is undefined.\n\nPotential causes:\n- A circular dependency between modules. Use forwardRef() to avoid it. Read more: https://docs.nestjs.com/fundamentals/circular-dependency\n- The module at index [0] is of type "undefined". Check your import statements and the type of the module.\n\nScope [AppModule -> OrdersModule]';

/** NestJS, case 5 at the start. */
export const CYCLE_MSG_NEST_EAGER =
  '[Nest] 6812  - 12/03/2026, 5:11:36 PM   ERROR [ExceptionHandler] CircularDependencyException [Error]: A circular dependency has been detected inside "OrdersService". Please, make sure that each side of a bidirectional relationships are decorated with "forwardRef()". Note that circular relationships between custom providers (e.g., factories) are not supported since functions cannot be called more than once.';

/** Leyyo, case 5: the answer of the first request. */
export const CYCLE_MSG_LEYYO_ANSWER =
  '{ "name": "leyyo.core.InternalError", "message": "Internal error", "params": {}, "status": 500 }';

/** Leyyo, case 5: the error in the log. */
export const CYCLE_MSG_LEYYO_CYCLE =
  '{\n  "name": "leyyo.core.DeveloperError",\n  "code": "leyyo.core.di.cycle",\n  "where": "dist/eager/naive/payments.service.js:53",\n  "address": "https://leyyo.dev/e-leyyo.core.di.cycle/",\n  "group": "developer",\n  "message": "Dependency cycle: OrdersService → PaymentsService → OrdersService; break it with a lazy @Inject accessor",\n  "params": {\n    "chain": ["OrdersService", "PaymentsService", "OrdersService"],\n    "hint": "Each class needs the other to be created first, so neither can be; a lazy accessor reads its dependency on first use, after both exist.",\n    "fix": "In one of the classes (OrdersService), take the other as a lazy accessor instead of a constructor-time value:\\n@Inject(PaymentsService) accessor other!: PaymentsService;\\n(@Inject(lazyRef(() => PaymentsService)) on both sides when their files import each other), or move what both use into a third class."\n  }\n}';

/** Leyyo, case 6 at the start. */
export const CYCLE_MSG_LEYYO_FACTORY =
  '{\n  "name": "leyyo.core.DeveloperError",\n  "code": "leyyo.core.di.cycle",\n  "message": "Dependency cycle: OrderLedger → PaymentGateway → OrderLedger; break it by reading one dependency when it is used",\n  "params": {\n    "chain": ["OrderLedger", "PaymentGateway", "OrderLedger"],\n    "hint": "A factory runs only after every key of its deps is resolved, so factories that list each other in their deps can never run; an @Inject accessor does not help them, as a factory has no fields.",\n    "fix": "Remove PaymentGateway from the deps of the factory of OrderLedger and read it when its value is used, after both exist:\\ncontainer.provide(OrderLedger, { useFactory: () => create(() => container.get(PaymentGateway)) });\\nor move what both use into a third provider listed in the deps of both."\n  }\n}';
