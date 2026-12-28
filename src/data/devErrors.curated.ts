/**
 * The developer errors and warnings page (`/developer-errors/`), in four parts: reading
 * one, and what a caller sees of it; warnings and how they are silenced, `.TODO.md` of a developer
 * machine, a mistake found after the start; developer errors and warnings of your own package.
 * Each example starts from a moment of a Velo developer told in its intro, with the file it lives
 * in. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate dev-errors` (`commands/examples.cjs`); its outputs go into
 * `dev-errors.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const DEV_ERRORS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'reading',
    principles: ['fail-fast'],
    level: 'build',
    label: 'Reading a developer error',
    summary:
      'A mistake in the code or its setup is a `DeveloperError`, and it tells the developer what to do, not only what went wrong, in four parts: the message (with the application’s own names), `where` (the line of the application’s code, found in the stack outside leyyo and `node_modules`), `why` (the rule in one sentence) and `fix` (the line to write, or the choices). It is the only error with a code: a stable kebab-case key (`leyyo.core.provider.invalid-name`) to search for. Its parts never hold values that may be personal data or secrets, only keys, paths and type names. Most are thrown at the start, before the service serves a call. A log line names it by its FQN, `leyyo.core.DeveloperError` (`leyyo.core.LateSetupError` for one after the start), as the JSON field `error.name` and at the head of the text block; `error.name` in the code and the heading of `.TODO.md` keep the class name, `DeveloperError`. Every key of leyyo has its own page on this site, `https://leyyo.dev/e-<key>/`, with what happened, why, the fix and the tests that show it (`error.address`, or `DeveloperError.addressOf(key)`; a `DeveloperWarning` has it too). The text log prints it as a `docs:` line after `fix:`, the JSON log as the `address` field and `.TODO.md` as `See <address>`; it is never in the message or the params, so neither changes. A key of the application’s own (`velo.shop.unknown-unit`) has no page, and its `address` is `undefined`. The text log shows the causes of an error too, nearest first, each under it as `caused by: <name> [key, group]: <message>`; a developer error among them keeps its `where`, `why`, `fix` and `docs` lines, so one that another error wraps still tells what to do (a `ConfigLoadError` inside a failed lifecycle hook names every key to set). A cause that is not a developer error gets its head line only, one already logged is left out, and at most 10 are written (`caused by: …: [+3 more]`). A `MultipleError` joins the stacks of its first five items into its own as “Suppressed” sections (`... N more suppressed`), masked like the items: a message filled from a `@Pii` or `@Secret` param shows the masked param there too, as it does when an error is put into a field of a line.',
    examples: [
      {
        id: 'dev-errors-reading',
        title: 'A log writer named the way the old service named things',
        intro:
          'A developer moved Velo’s shop service over from an older code base and kept its name for the log writer, `Shop_Log`. The service does not start, and the text log of the laptop says why and what to write instead, with a link to the page of the key. Why stop the whole start for a name? Because the name ends up in labels and lookups, and a mistake found at the start costs a minute, while the same one found in production costs a night. The time is left out below, and so is `where`, which here would point into the runner of these examples instead of an application.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts
import { type DeveloperError, logger, renderText } from '@leyyo/core';
import { StdoutWriterProvider } from '@leyyo/log-stdout';

const lines = logger.$testCapture(); // hide
try {
  StdoutWriterProvider.create('Shop_Log').attach();
} catch (e) {
  const error = e as DeveloperError;
  out('error.code', error.code); // the key to search for
  out('error.address', error.address); // its page on this site
  logger.named('velo.shop.Main').error('the start failed', error);
}
// hide-start
const [record] = lines;
out('the text log', record === undefined ? [] : renderText(record).slice(13).split('\\n').filter((l) => !l.trimStart().startsWith('where:')).slice(0, 5));
// hide-end`,
      },
    ],
    nest: 'An `Error` with a message, thrown wherever the framework found the mistake; what to change is looked up in the docs or an issue tracker.',
  },
  {
    id: 'answered',
    level: 'build',
    label: 'What a caller sees of it',
    summary:
      'A developer error is meant for the developer, never for a caller. When a call meets one (a handler that returns what its `@Output` does not allow, a route closed by a check of the start), the answer is a plain 500 `leyyo.core.InternalError` with nothing of the inside, and the details go to the log with the correlation id of the call, so the developer finds the line from the answer’s id. On a developer machine it is also written to `.TODO.md`.',
    examples: [
      {
        id: 'dev-errors-answered',
        title: 'A price that came back as words',
        intro:
          'A quick fix in the price route returned `"twenty seven"` where the output says a number. The rider’s app must not learn anything about Velo’s code from it, so it gets a plain 500; the developer gets the key, the message and the exact field to fix in the log (below), found by the correlation id of the call. `app` stands for the running service.',
        kind: 'run',
        logs: false,
        code: `// src/prices/price.controller.ts
import { type ErrorResponse, Field, Output } from '@leyyo/core';
import { Get } from '@leyyo/common-http';
import { Public } from '@leyyo/security';
import { Controller, HttpServerHost } from '@leyyo/server';
import { testKit } from '@leyyo/test'; // hide

class PriceView {
  @Field('leyyo.core.Integer')
  totalEur!: number;
}
@Controller({ path: '/prices' })
@Public()
class PriceController {
  @Get('/b-17')
  @Output(PriceView)
  price(): PriceView {
    return Object.assign(new PriceView(), { totalEur: 'twenty seven' as unknown as number }); // the quick fix
  }
}

const app = await testKit.app({ classes: [PriceController, HttpServerHost] }); // hide
const answer = await app.inject({ method: 'GET', path: '/prices/b-17' });
out('answer.status', answer.status);
out('(answer.body as ErrorResponse).message', (answer.body as ErrorResponse).message); // all the rider learns
// hide-start
const logged = app.logs.find((l) => l.error?.name === 'leyyo.core.DeveloperError');
out('in the log', { code: logged?.error?.code, message: logged?.error?.message, fix: String(logged?.error?.params?.['fix'] ?? '').split('\\n') });
// hide-end
await app.stop(); // hide`,
      },
    ],
    nest: 'An unexpected exception answers 500 with `Internal server error`; what it was is in the log, without a hint of the fix.',
  },
  {
    id: 'warnings',
    level: 'scale',
    label: 'Warnings, and silencing one on purpose',
    summary:
      'A setup that works but is likely a mistake (an overrider that changes nothing, a config key that matches no field, a route without security) is a `DeveloperWarning`: the same four parts, never thrown, logged at `warn` once per key, place and message, so a check that runs again (every test, a loop) never repeats a line. Its key is dot case (`leyyo.core.override.empty`), never kebab like an error’s, so the two are never mixed up; a key in another form is refused with `leyyo.core.warning.invalid-key`. When the case is meant, `@Suppress(key, reason)` on the class or the method silences it there (logged at `debug` with the reason); a warning that names no class is silenced in the settings (`suppress` of `WarningSettings`). A reason is required, so the next developer knows why. `developerWarnings.warn` reads the suppressions itself; a package that decides by other means whether to say something (a check that collects its findings into one report) asks `suppressions.reasonOf(key, { cls, member })`, the reason or `undefined`: a `@Suppress` on the class covers its members, one on a method only that method, and a subclass inherits them. In types: `suppressions` is a `Suppressions`, the target a `WarningTarget`, the options of one `@Suppress` a `SuppressOptions`, and `developerWarnings` a `DeveloperWarnings`.',
    examples: [
      {
        id: 'dev-errors-warnings',
        title: 'Seasonal overriders: one forgotten, one on purpose',
        intro:
          'Velo changes its fees and deposits by season with overriders. The spring one was committed empty by mistake; the winter one is empty on purpose until the next release, and says so with `@Suppress` and a reason, so the next developer does not “fix” it. The core’s check for an overrider that writes nothing is called by hand here: it warns once even when it runs twice, and the silenced one is written at `debug` with its reason, a level that is off here.',
        kind: 'run',
        logs: false,
        code: `import { developerWarnings, Injectable, logger, Overridable, Overrider, Suppress } from '@leyyo/core';

const lines = logger.$testCapture(); // hide
// src/fees/fee.service.ts
@Injectable()
class FeeService {
  @Overridable()
  lateFee(minutes: number): number {
    return minutes > 15 ? 5 : 0;
  }
}
@Injectable()
class DepositService {
  @Overridable()
  deposit(): number {
    return 50;
  }
}
// src/seasons/spring-fees.ts: committed empty by mistake
@Overrider(FeeService)
class SpringFees extends FeeService {}
// src/seasons/winter-deposits.ts: empty on purpose, for now
@Overrider(DepositService)
@Suppress('leyyo.core.override.empty', 'the winter deposit comes with the next release')
class WinterDeposits extends DepositService {}

// what the core's check of the overriders does at the start
const warnEmpty = (cls: abstract new () => unknown, target: string) =>
  developerWarnings.warn(
    'leyyo.core.override.empty',
    \`\${cls.name} writes no member of \${target}\`,
    { hint: 'An overrider replaces its target everywhere.', fix: 'Write the members it should change.' },
    { cls },
  );
warnEmpty(SpringFees, 'FeeService');
warnEmpty(SpringFees, 'FeeService'); // the same key, place and message: logged once
warnEmpty(WinterDeposits, 'DepositService'); // silenced
// hide-start
out('the log', lines.map(({ level, logger: name, message, error }) => ({ level, logger: name, message, error: { ...error, where: undefined } })));
// hide-end`,
      },
      {
        id: 'dev-errors-suppressions',
        title: 'A report check that respects a silenced column',
        intro:
          'The reports team wrote a check that lists unused columns in one report at the start, instead of one warning each. The deposit column is unused on purpose until the next release; the check asks for the reason and leaves it out. The `@Suppress` on the class covers its methods.',
        kind: 'run',
        logs: false,
        code: `// src/reports/report-check.ts
import { Suppress, suppressions } from '@leyyo/core';

@Suppress('velo.reports.column.unused', 'the deposit column is filled from the next release on')
class DepositReport {
  deposit(): number {
    return 0;
  }
}
class FeeReport {}

const silenced = suppressions.reasonOf('velo.reports.column.unused', { cls: DepositReport, member: 'deposit' });
out('silenced', silenced); // left out of the report

const reported = suppressions.reasonOf('velo.reports.column.unused', { cls: FeeReport });
out('reported', reported); // no reason: it goes into the report`,
      },
    ],
    nest: 'A deprecation or a misconfiguration is a `Logger.warn` line, every time; silencing it means raising the level of its logger for everything else too.',
  },
  {
    id: 'todo',
    level: 'scale',
    label: 'The to-do file of a developer machine',
    summary:
      'Some problems are found only while the service runs and only a developer can fix them: a type record that is missing, a permission nobody defined, a setup a lazy module breaks. On a developer machine (`IS_LOCAL=true`) such a problem is logged and written to `.TODO.md` in the folder the application runs from, in full: the message, the params with their sensitive values, the stack and its causes, so the developer acts on it without the logs; the work goes on. The file is never committed and is emptied at every start, so it holds the problems of the current run. A problem with a key of leyyo adds `See https://leyyo.dev/e-<key>/` under its heading; the key of the example below is the application’s own, so it has none. On a server nothing is written: the problem is thrown to its caller and logged once where it is handled. A package reports such a problem through `developerTodos` (a `DeveloperTodos`): `report(error)` logs and writes it on a developer machine and gives `true`, so the caller goes on, or gives `false` elsewhere (with `IS_LOCAL=false` on a server it writes nothing), so the caller throws and the problem reaches the log of the call; `write(error)` only writes, for a problem the caller throws anyway; `isOn` and `path` say whether and where.',
    examples: [
      {
        id: 'dev-errors-todo',
        title: 'A refund route that asks for a permission nobody defined',
        intro:
          'A developer added a refund route that asks for `rental:refund`, but no role grants it yet. On the laptop (`IS_LOCAL=true`) that should not stop the rest of the work, and it should not drown in a scrolling log either: it lands in `.TODO.md`, in full, and the work goes on. On a server the same `report` answers `false`, so the code throws. The head of the file is below (the time left out); the temporary project folder is harness.',
        kind: 'run',
        logs: false,
        code: `import { mkdtempSync, readFileSync, rmSync } from 'node:fs'; // hide
import { tmpdir } from 'node:os'; // hide
import { join } from 'node:path'; // hide
import { config, envSource } from '@leyyo/core'; // hide
import { DeveloperError, developerTodos } from '@leyyo/core';

// hide-start
const project = mkdtempSync(join(tmpdir(), 'velo-shop-'));
const home = process.cwd();
process.chdir(project);
config.load({ sources: [envSource({ env: { IS_LOCAL: 'true' } })] });
// hide-end
const problem = new DeveloperError('velo.shop.permission-missing', 'No permission rental:refund is defined', {
  permission: 'rental:refund',
  hint: 'A route asks for a permission that no role grants.',
  fix: 'Add rental:refund to a role of the IAM, or ask for another permission.',
});

// src/security/permission-check.ts
if (!developerTodos.report(problem)) {
  throw problem; // a server: the call fails, the log gets it once
}
// hide-start
out('.TODO.md', readFileSync(join(project, '.TODO.md'), 'utf8').split('\\n').filter((l) => l.trim() !== '' && !l.includes(' at ')).slice(0, 6).map((l) => l.replace(/\\d{4}-\\d\\d-\\d\\dT[\\d:.]+Z/, '<time>')));
process.chdir(home);
rmSync(project, { recursive: true });
// hide-end`,
      },
    ],
    nest: 'Nothing like it: a problem for the developer is a log line among the others.',
  },
  {
    id: 'own',
    level: 'extend',
    label: 'Developer errors and warnings of your own package',
    summary:
      'A package guides the developers who use it the same way. A mistake in their code or setup is `new DeveloperError(key, message, { ...params, hint, fix })`, with a kebab-case key under the package’s namespace (`velo.catalog.unknown-unit`), the application’s own names in the message and a `fix` they can copy; never personal data or values in it. A check of the setup creates it with `setupError(...)`, which gives a `LateSetupError` after the start. A recommendation is `developerWarnings.warn(key, message, { hint, fix }, { cls, member })`, with a dot-case key and the class it is about, so `@Suppress` on that class silences it. A runtime failure (a server down, a refused input) is never a developer error: it is an error class of its own.',
    examples: [
      {
        id: 'dev-errors-own',
        title: 'The catalog package helps the developers who use it',
        intro:
          'Velo’s catalog package is used by three teams, and its most common support question was a misspelt unit name. Its error now names the unit that was asked for and lists the right ones, and a shelf that asks for no unit gets a warning (the log line below) the team can silence with `@Suppress` if it is meant.',
        kind: 'run',
        logs: false,
        code: `import { type DeveloperError, developerWarnings, logger, setupError } from '@leyyo/core';

const lines = logger.$testCapture(); // hide
// packages/catalog/src/units.ts
const UNITS = ['bikes', 'parts', 'accessories'];
const unitOf = (name: string) => {
  if (!UNITS.includes(name)) {
    throw setupError('velo.catalog.unknown-unit', \`The catalog has no unit "\${name}"\`, {
      unit: name,
      hint: 'A unit is one of the parts the catalog loads on demand; its name is one of a fixed list.',
      fix: \`Use one of \${UNITS.join(', ')}.\`,
    });
  }
  return name;
};

try {
  unitOf('accesories');
} catch (e) {
  const error = e as DeveloperError;
  out('error.message', error.message);
  out("error.params['fix']", error.params['fix']); // what they copy
}

// what the catalog says at the start about a shelf of the application
class AccessoryShelf {}
developerWarnings.warn(
  'velo.catalog.unit.unused',
  'AccessoryShelf asks for no unit of the catalog',
  { hint: 'A shelf without a unit shows nothing.', fix: 'Give it a unit, or remove it.' },
  { cls: AccessoryShelf },
);
// hide-start
out('the log', lines.map(({ level, logger: name, message, error }) => ({ level, logger: name, message, error: { ...error, where: undefined } })));
// hide-end`,
      },
    ],
    nest: 'An `Error` or a `ConfigurationError` of your own, with whatever message and fields you choose.',
  },
  {
    id: 'late',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'A mistake found after the start',
    summary:
      'The setup checks run at the start and stop it on a mistake. Code loaded while the service runs (a lazy import, a unit of the catalog) can still break one of their rules; then the same mistake, with the same code, is a `LateSetupError`, a developer error that fails only the work that loaded the code, never the running service. Its code is the one the mistake has during the setup, so a search of the logs finds both.',
    examples: [
      {
        id: 'dev-errors-late',
        title: 'A nightly report loaded on demand, with a decorator in the wrong place',
        intro:
          'The monthly report module is loaded only when finance opens it, and someone put `@Nightly` on a class that is not a `@Job`. Before the start it would stop the service; once the service runs, only the load of that report fails, as a `LateSetupError` with the same key, so a search of the logs finds both. `registry.check()` is what the start runs, and what a load on demand runs later.',
        kind: 'run',
        logs: false,
        code: `import { Container, defineNamespace, type DeveloperError, Lifecycle, registry, Registry } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

const jobDef = registry.define({ fqn: FQN.of('Job'), targets: ['class'] });
const nightlyDef = registry.define({ fqn: FQN.of('Nightly'), targets: ['method'], requiresClass: [jobDef] });
const Nightly = nightlyDef.factory(() => nightlyDef.decorate());

const loadReport = () => {
  class Report {
    @Nightly()
    run() {}
  }
  registry.link(Report);
  registry.check();
};

try {
  loadReport();
} catch (e) {
  out('before the start', \`\${(e as DeveloperError).name}: \${(e as DeveloperError).code}\`);
}

const lifecycle = new Lifecycle({ container: new Container({ classes: [] }), registry: new Registry() }); // hide
await lifecycle.start(); // hide
try {
  loadReport(); // finance opened the report while the service ran
} catch (e) {
  out('after the start', \`\${(e as DeveloperError).name}: \${(e as DeveloperError).code}\`);
}
await lifecycle.stop(); // hide`,
      },
    ],
    nest: 'A mistake in a lazily loaded module is an exception like any other, whenever it is found.',
  },
  {
    id: 'lint',
    principles: ['fail-fast'],
    level: 'scale',
    label: 'Keys checked while they are written',
    summary:
      "The key of a developer error is what a developer searches for, so it is checked before the code runs. `leyyo/developer-error-key` of `@leyyo/cli-eslint` (on at `error` in its recommended config, which `leyyo new` writes) wants the key of `new DeveloperError(key, ...)` and the `$code` of `DeveloperError.from(...)` as a plain string literal of dotted kebab-case segments (`velo.catalog.unknown-unit`), each branch of `a ? 'x.y' : 'x.z'` counted as one; a key built at run time cannot be searched for, so it is refused. `leyyo/developer-warning-key` does the same for the dot-case keys of `developerWarnings.warn`, `new DeveloperWarning` and `@Suppress`. Both run in the editor, in `leyyo doctor` and in CI, and they check only the classes of the platform: a `DeveloperError` of another library is left alone. The rules against native errors (no `new Error(...)`, no `extends Error`, no throwing or rejecting a plain value) are part of each repository’s own ESLint config, not of the plugin.",
    examples: [],
    nest: 'No counterpart; an exception’s message is free text.',
  },
];

/** The kinds of errors, side by side. */
export const DEV_KINDS: readonly {
  kind: string;
  when: string;
  key: string;
  caller: string;
  log: string;
}[] = [
  {
    kind: '`DeveloperError`',
    when: 'a mistake in the code or its setup, usually at the start',
    key: 'kebab: `leyyo.core.provider.invalid-name`',
    caller: 'a plain 500 `leyyo.core.InternalError`',
    log: '`error`, with where, why and fix',
  },
  {
    kind: '`LateSetupError`',
    when: 'the same mistake, in code loaded after the start',
    key: 'the same as during the setup',
    caller: 'a plain 500; only that work fails',
    log: '`error`',
  },
  {
    kind: '`DeveloperWarning`',
    when: 'works, but is likely a mistake',
    key: 'dot case: `leyyo.core.override.empty`',
    caller: 'nothing: never thrown',
    log: '`warn` once; `debug` when suppressed',
  },
  {
    kind: 'An error of its own class',
    when: 'a failure while running: input, a record, a dependency',
    key: 'none: told apart by its class',
    caller: 'its status, name, message and params',
    log: 'by its status',
  },
];

/** The warnings the core gives at the start. */
export const CORE_WARNINGS: readonly { key: string; when: string }[] = [
  {
    key: 'leyyo.core.settings.unmatched',
    when: 'a settings file names an FQN that no `@Settings` class has',
  },
  {
    key: 'leyyo.core.config.unmatched',
    when: 'a key with the prefix of a config section matches no field',
  },
  {
    key: 'leyyo.core.config.alias.differs',
    when: 'a config key and its alias both have a value, and they differ',
  },
  {
    key: 'leyyo.core.security.none',
    when: 'nothing fills `permissionCheck` and `fieldGuard`, once the first handler that is not `@Public` is compiled (also one compiled while running); an application whose handlers are all `@Public`, or that has none, gets no warning. A scheduler job or a queue worker counts as not open. Its fix offers a security provider, `@Public()` on the handler, or the key in `suppress` of `WarningSettings` with a reason',
  },
  { key: 'leyyo.core.override.empty', when: 'an `@Overrider` writes no member of its target' },
  {
    key: 'leyyo.core.hub.signature.none',
    when: 'the hub takes downstream messages without a signature, outside production; in production the start stops instead with the developer error `leyyo.core.hub.signature.required` (production is `deployment.environment`: `DEPLOY_ENV`, else `NODE_ENV`, and `production` while neither is set; a local run with `IS_LOCAL=true` neither stops nor warns)',
  },
  {
    key: 'leyyo.core.hub.signature.shared',
    when: 'the hub checks downstream messages with a shared key',
  },
  {
    key: 'leyyo.core.messaging.policy.outside',
    when: 'a messaging target is used outside its policy',
  },
  {
    key: 'leyyo.core.types.major.differs',
    when: 'an installed types package has another major version than its referrer expects',
  },
  {
    key: 'leyyo.core.lazy.loaded.at.start',
    when: 'a class marked `@Lazy()` is already loaded at start: it has no record (`leyyo extract` was not run, or it has no FQN), or another module imported its file; it then works as an eager class. With a record it warns only while `LEYYO_LAZY` is on',
  },
  {
    key: 'leyyo.core.lazy.stale.record',
    when: 'a lazy class loads and its declaration differs from its record in `src/leyyo/gen/lazy.ts`: `leyyo extract` was not run after it changed. The area keeps the recorded declaration until the next start',
  },
  {
    key: 'leyyo.scheduler.isolated.stale.record',
    when: 'the worker of an isolated job (`@Lazy() @Isolated()`) finds that the class declares other `@Scheduler` options than its record: `leyyo extract` was not run after they changed. The run goes on, and the job keeps the recorded options until the next start (scheduler)',
  },
  {
    key: 'leyyo.core.isolated.loaded.in.main',
    when: 'a class marked `@Isolated()` is defined on the main thread, so its imports stay in memory; not logged while `LEYYO_LAZY` is off',
  },
  {
    key: 'leyyo.core.isolated.dto.unknown',
    when: 'a DTO crossed into or out of an isolated worker where its class is not loaded; it arrives as plain data',
  },
  {
    key: 'leyyo.core.namespace.changed',
    when: 'the namespace of a package is now derived as another one than its manifest keeps (the package was renamed); FQNs are lasting ids, so the kept one stays',
  },
  {
    key: 'leyyo.server.platform.node',
    when: 'the platform runs the application on a Node.js older than the major leyyo needs (HTTP server)',
  },
  {
    key: 'leyyo.http.event.stream.buffered',
    when: 'a function platform cannot send the events of an `@EventStream` route as they come: the route is read to its end, and an endless one is stopped after `requestTimeoutMs` with a 504 (HTTP server)',
  },
  {
    key: 'leyyo.server.route.*',
    when: 'a route the table refuses: duplicate, ambiguous, unsecured, ... (HTTP server)',
  },
];
