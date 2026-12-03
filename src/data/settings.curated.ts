/**
 * The settings page (`/settings/`), in four parts: a section and reading it where it is
 * used; changes while running, the schema and the record, what a load refuses; a settings server
 * of your own. Tuning values that do not depend on the environment (`@Settings`), their layers, the mistakes a load finds, and changes while the service runs
 * (`settingsChanges` of `@leyyo/app-config`): who may change, a change refused, a change rolled
 * back. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate settings` (`commands/examples.cjs`); its outputs go into
 * `settings.generated.json`.
 *
 * Every example runs in one process and `settings.load` builds every section defined so far, so
 * the section that can not load comes last.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const SETTINGS_SECTIONS: readonly PiiSink[] = [
  {
    id: 'define',
    level: 'build',
    label: 'A settings section',
    summary:
      'Settings are the values a service is tuned with, the same in every environment: grace periods, fees, batch sizes. A section is a class with `@Settings(FQN)`, the namespace of the package, to which the decorator adds the class name (`velo.shop.ReturnSettings`); files and changes find the section by that string. Every field has its default in code, and is never read from the environment, so settings hold no secrets. Layers, later wins: the default in code, the `assets/settings/default.json` of each package, the application’s, then a settings server. Objects merge key by key; lists replace. `settings` is the one `SettingsEngine` of the process: a load builds every section, checks it, freezes it and swaps it as a whole.',
    examples: [
      {
        id: 'settings-define',
        title: 'Decide how late a bike may come back',
        intro:
          'Riders bring bikes back late, and Velo had argued for weeks about how late is too late. The answer went into a settings section: 15 minutes of grace, then a fee. The shop package ships its defaults in code; Velo’s own file raises the late fee, sends one reminder instead of two and makes the day rate cheaper. The values given to `settings.load` stand for that file, `assets/settings/default.json`: the list is replaced, the record is merged key by key, and the loaded section is frozen.',
        kind: 'run',
        logs: false,
        code: `// src/returns/return.settings.ts
import { defineNamespace, Field, Settings, settings } from '@leyyo/core';
import { Min } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

@Settings(FQN) // found by its full name: velo.shop.ReturnSettings
class ReturnSettings {
  @Field('leyyo.core.Integer')
  @Min(0)
  graceMinutes = 15;

  @Field('leyyo.core.Integer')
  lateFeeEur = 5;

  @Field('List<leyyo.core.Integer>')
  remindBeforeMinutes = [60, 15];

  @Field('Record<leyyo.core.PlainText, leyyo.core.Integer>')
  fees: Record<string, number> = {
    hour: 5,
    day: 30,
  };
}

// Velo's assets/settings/default.json, as the start loads it
settings.load({
  values: {
    'velo.shop.ReturnSettings': { lateFeeEur: 7, remindBeforeMinutes: [30], fees: { day: 25 } },
  },
});

// src/returns/late-return.service.ts
const returns = settings.get(ReturnSettings);
out('returns', returns); // the code's defaults, with Velo's file on top`,
      },
    ],
    nest: 'No such kind: tuning values are config keys like any other (`ConfigService.get`), read from the environment unless a custom loader reads a file.',
  },
  {
    id: 'in-a-service',
    level: 'build',
    label: 'Reading a setting where it is used',
    summary:
      "A service reads a setting with `settings.get(Section)` where it uses it, not once in its constructor: the sections are frozen objects swapped as a whole, so a read sees the newest values and never half of a change. A value copied into a field at the start stays as it was when a change comes. A field changes while the service runs only when someone opened it (`settings.onChange(Section, 'field')`, with or without a listener); the others keep their loaded values.",
    examples: [
      {
        id: 'settings-in-a-service',
        title: 'Raise the cart limit for spring without a restart',
        intro:
          'Families rent several bikes at once when the weather turns, and a cart held three. Ops raised it to five for the spring season. The checkout read the limit where it used it, so the next cart saw five; an older piece of code had copied the limit into a field at the start and kept saying three.',
        kind: 'run',
        logs: false,
        code: `// src/cart/cart.settings.ts
import { defineNamespace, Field, Settings, settings } from '@leyyo/core';
import { settingsChanges } from '@leyyo/app-config';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class CartSettings {
  @Field('leyyo.core.Integer')
  maxBikes = 3;
}

settings.onChange(CartSettings, 'maxBikes'); // ops may change it while we run; nothing else to do

// src/cart/legacy-cart.ts: copied once at the start
const maxAtStart = settings.get(CartSettings).maxBikes;

// what ops sent from the settings screen
await settingsChanges.apply({ 'velo.shop.CartSettings': { maxBikes: 5 } }, { actor: 'ops', reason: 'spring season' });

// src/cart/cart.service.ts: read where it is used
out('settings.get(CartSettings).maxBikes', settings.get(CartSettings).maxBikes);
out('maxAtStart', maxAtStart); // still the value of the start`,
      },
    ],
    nest: 'A value injected through `ConfigService` is read once; a new value needs a restart or a provider written to read again.',
  },
  {
    id: 'changes',
    level: 'scale',
    label: 'Changes while the service runs',
    summary:
      'With `@leyyo/app-config`, settings change while the service runs: from a settings server, the hub, or the settings file the service watches. A field changes only when someone listens to it (`settings.onChange`, `@OnConfigChange`), and never when it is `@Sealed`; the rest of a change is dropped. A change is checked as a whole with the types and rules of the section; one value that does not fit refuses all of it and the old values stay. A listener that fails puts the section back. Every change ends in one of `ChangeOutcomeItems`: `applied`, `unchanged`, `refused` or `rolled-back`.',
    examples: [
      {
        id: 'settings-changes',
        title: 'Give riders more time in a rainy week',
        intro:
          'A week of rain, and riders were stuck under bridges waiting it out. Ops doubled the grace period and raised the late fee a little in one change; the form also carried the currency, which nobody may change while the service runs, so that part was dropped and the rest applied. The deposit rules say what may move: the grace period has a listener of its own, the late fee goes through the listener of the section, which refuses fees above 50, and the currency is `@Sealed`. Sending the same values again would end `unchanged`.',
        kind: 'run',
        logs: false,
        code: `// src/deposits/deposit.settings.ts
import { defineNamespace, Field, ForbiddenError, Sealed, Settings, settings } from '@leyyo/core';
import { Min } from '@leyyo/rule-validator';
import { settingsChanges } from '@leyyo/app-config';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class DepositSettings {
  @Field('leyyo.core.Integer')
  @Min(0)
  graceMinutes = 15;

  @Field('leyyo.core.Integer')
  lateFeeEur = 5;

  @Field('leyyo.core.PlainText')
  @Sealed()
  currency = 'EUR';
}

// src/deposits/deposit-rules.ts
settings.onChange(DepositSettings, 'graceMinutes', (next, previous) => {
  out('graceMinutes', { previous, next }); // tell the reminder job its new window
});
settings.onChange(DepositSettings, (changes) => {
  // A fee this high is the board's decision, not ops'
  if (Number(changes['lateFeeEur']?.next ?? 0) > 50) {
    throw new ForbiddenError('A late fee above 50 needs the board');
  }
});

// what ops sent
const [result] = await settingsChanges.apply(
  { 'velo.shop.DepositSettings': { graceMinutes: 30, lateFeeEur: 9, currency: 'TRY' } },
  { actor: 'ops' },
);
out('result.outcome', result?.outcome);
out('deposit', settings.get(DepositSettings)); // the currency stayed EUR`,
      },
      {
        id: 'settings-changes-refused',
        title: 'A typo on the settings screen',
        intro:
          'Someone meant to type 5 and typed -5. The field’s own rule (`@Min(0)`) refuses the change before any listener hears it, and the grace period stays at 30.',
        kind: 'run',
        logs: false,
        code: `// src/deposits/deposit-rules.ts
import { settingsChanges } from '@leyyo/app-config';

const [result] = await settingsChanges.apply({ 'velo.shop.DepositSettings': { graceMinutes: -5 } }, { actor: 'ops' });
out('result.outcome', result?.outcome);
out('result.error.name', result?.error?.name);`,
      },
      {
        id: 'settings-changes-rolled-back',
        title: 'Keep a fee the board must approve out of ops’ hands',
        intro:
          'After a run of bikes came back days late, someone in ops tried a late fee of 80. The listener of the section throws, so the change is taken back and the fee stays at 9 until the board says otherwise.',
        kind: 'run',
        logs: false,
        code: `// src/deposits/deposit-rules.ts
import { settingsChanges } from '@leyyo/app-config';

const [result] = await settingsChanges.apply({ 'velo.shop.DepositSettings': { lateFeeEur: 80 } }, { actor: 'ops' });
out('result.outcome', result?.outcome);
out('result.error.name', result?.error?.name);`,
      },
    ],
    nest: '`ConfigService` values are read once at the start; changing them while the service runs is code of your own (a watcher, a reload, the order of the listeners and what to do when one fails).',
  },
  {
    id: 'audit',
    level: 'scale',
    label: 'What the central application sees, and the record of changes',
    summary:
      'The settings server and the hub never offer what can not change: `settingsChanges.schema()` lists every section with its fields, each marked sealed, secret or open (open: someone listens to it), and the config area of the hub declares it when the service starts. Every change that applied or was rolled back is kept in `audit`, the newest `CHANGE_AUDIT_LIMIT` (1000), with who made it, why, the correlation id of the call and the values before and after (secrets masked), and each is written to the log, so a value that changed is never a mystery.',
    examples: [
      {
        id: 'settings-audit',
        title: 'Grey out what nobody may change',
        intro:
          'The currency field on the settings screen looked editable, and people kept trying. The screen now asks the service what can change: the schema of the deposit section, as the screen reads it, marks the currency sealed.',
        kind: 'run',
        logs: false,
        code: `// src/admin/settings-screen.ts
import { settingsChanges } from '@leyyo/app-config';

const deposit = settingsChanges.schema().find((section) => section.fqn === 'velo.shop.DepositSettings');
out('deposit.fields', deposit?.fields); // isOpen: someone listens, so a change takes effect`,
      },
      {
        id: 'settings-audit-record',
        title: 'Answer “who changed the late fee?”',
        intro:
          'Support asked whether the late fee had really been set to 80. The record answers: the changes that reached the values this week, the cart limit, the grace period and the fee taken back. The refused one never reached them, so it is not there.',
        kind: 'run',
        logs: false,
        code: `// src/admin/settings-history.ts
import { settingsChanges } from '@leyyo/app-config';

out('sections', settingsChanges.audit.map((entry) => entry.section));

const last = settingsChanges.audit.at(-1);
out('last.outcome', last?.outcome);
out('last.changes', last?.changes);`,
      },
    ],
    nest: 'Nothing kept: who changed what is the log of whatever tool changed it.',
  },
  {
    id: 'remote',
    level: 'extend',
    label: 'A settings server of your own',
    summary:
      'Values that a settings server keeps come in through a source: an object with a `name` and `load()` that returns the values by section FQN, given to `settingsChanges.useRemote(source)`. Its values are loaded at the bootstrap stage, as start values over the files, so every field takes them, open or not; after the start, changes come through `apply`, the hub or the watched files. A source that fails at the start fails the start, so a service never runs on values it was not meant to have.',
    examples: [
      {
        id: 'settings-remote',
        title: 'Stay open until nine in summer',
        intro:
          'In summer Velo’s stations stay open until 21, and the hours are kept on Velo’s own settings server with everything else seasonal. The code still says 19, the right default for the rest of the year; the source brings the server’s values in at the bootstrap stage (its call is hidden here), over the 19 of the code.',
        kind: 'run',
        logs: false,
        code: `// src/stations/opening.settings.ts
import { defineNamespace, Field, Settings, settings } from '@leyyo/core';
import { settingsChanges } from '@leyyo/app-config';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class OpeningSettings {
  @Field('leyyo.core.Integer')
  openingHour = 9;

  @Field('leyyo.core.Integer')
  closingHour = 19;
}

// src/main.ts
settingsChanges.useRemote({
  name: 'velo-settings-server',
  async load() {
    // a real source calls its server here: GET /settings?service=rentals
    return { 'velo.shop.OpeningSettings': { closingHour: 21 } };
  },
});
await settingsChanges.loadRemote(); // hide

// src/stations/station.service.ts
out('closingHour', settings.get(OpeningSettings).closingHour);`,
      },
    ],
    nest: 'A custom configuration loader (`ConfigModule.forRoot({ load: [async () => ...] })`), read once at the start.',
  },
  {
    id: 'mistakes',
    level: 'scale',
    label: 'What a load refuses',
    summary:
      'A load checks every section with its types and rules and changes nothing on a problem; a section the files name that no class has is a warning, likely a typo (`settings.warnings`). A field without a default fails the load as a developer error: settings never come from the environment, so nothing else could fill it.',
    examples: [
      {
        id: 'settings-mistakes',
        title: 'A settings file edited in a hurry',
        intro:
          'A late-night edit of the returns file put `-1` in the grace period and the word `high` in the late fee. The load is refused as a whole and names both; the values loaded before stay as they were.',
        kind: 'run',
        logs: false,
        code: `// assets/settings/default.json, as the load reads it
import { ConfigLoadError, settings } from '@leyyo/core';

try {
  settings.load({ values: { 'velo.shop.ReturnSettings': { graceMinutes: -1, lateFeeEur: 'high' } } });
} catch (e) {
  const error = e as ConfigLoadError;
  out('error.items', error.items.map((item) => item.message));
}`,
      },
      {
        id: 'settings-mistakes-typo',
        title: 'Catch a section name with a letter missing',
        intro:
          'Someone raised the late fee to 9 in the file and nothing changed: the section was spelled `ReturnSetings`. No class has that name, so the load goes on and answers a warning that points at the typo.',
        kind: 'run',
        logs: false,
        code: `// assets/settings/default.json, as the load reads it
import { settings } from '@leyyo/core';

const warnings = settings.load({ values: { 'velo.shop.ReturnSetings': { lateFeeEur: 9 } } });
out('warnings', warnings);`,
      },
      {
        id: 'settings-mistakes-default',
        title: 'A new setting without a default',
        intro:
          'A developer added the pick-up opening hour and meant to fill it in later. Settings never come from the environment, so nothing else could fill it: the start stops with a developer error that says what to write.',
        kind: 'run',
        logs: false,
        code: `// src/pick-up/pick-up.settings.ts
import { defineNamespace, DeveloperError, Field, Settings, settings } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class PickUpSettings {
  @Field('leyyo.core.Integer')
  openingHour!: number; // to be decided
}

// src/main.ts
try {
  settings.load();
} catch (e) {
  const error = e as DeveloperError;
  out('error.code', error.code);
  out('error.params.fix', error.params['fix']);
}`,
      },
    ],
    nest: 'A Joi schema of the config module lists the problems at the start; a key the schema does not know is allowed unless `allowUnknown: false`.',
  },
];
