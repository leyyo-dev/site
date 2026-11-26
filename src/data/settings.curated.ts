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
    level: 'beginner',
    label: 'A settings section',
    summary:
      'Settings are the values a service is tuned with, the same in every environment: grace periods, fees, batch sizes. A section is a class with `@Settings(FQN)`, the namespace of the package, to which the decorator adds the class name (`velo.shop.ReturnSettings`); files and changes find the section by that string. Every field has its default in code, and is never read from the environment, so settings hold no secrets. Layers, later wins: the default in code, the `assets/settings/default.json` of each package, the application’s, then a settings server. Objects merge key by key; lists replace. `settings` is the one `SettingsEngine` of the process: a load builds every section, checks it, freezes it and swaps it as a whole.',
    examples: [
      {
        id: 'settings-define',
        title: 'How late a bike may come back',
        intro:
          'The values given to `settings.load` stand for the application’s `assets/settings/default.json`. A list is replaced, a record is merged key by key, and the loaded section is frozen.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Settings, settings } from '@leyyo/core';
import { Min } from '@leyyo/rule-validator';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class ReturnSettings {
  @Field('leyyo.core.Integer') @Min(0) graceMinutes = 15;
  @Field('leyyo.core.Integer') lateFeeEur = 5;
  @Field('List<leyyo.core.Integer>') remindBeforeMinutes = [60, 15];
  @Field('Record<leyyo.core.PlainText, leyyo.core.Integer>') fees: Record<string, number> = {
    hour: 5,
    day: 30,
  };
}

settings.load({
  values: {
    'velo.shop.ReturnSettings': { lateFeeEur: 7, remindBeforeMinutes: [30], fees: { day: 25 } },
  },
});
const returns = settings.get(ReturnSettings);
out('returns', returns);`,
      },
    ],
    nest: 'No such kind: tuning values are config keys like any other (`ConfigService.get`), read from the environment unless a custom loader reads a file.',
  },
  {
    id: 'in-a-service',
    level: 'beginner',
    label: 'Reading a setting where it is used',
    summary:
      "A service reads a setting with `settings.get(Section)` where it uses it, not once in its constructor: the sections are frozen objects swapped as a whole, so a read sees the newest values and never half of a change. A value copied into a field at the start stays as it was when a change comes. A field changes while the service runs only when someone opened it (`settings.onChange(Section, 'field')`, with or without a listener); the others keep their loaded values.",
    examples: [
      {
        id: 'settings-in-a-service',
        title: 'How many bikes one cart may hold',
        intro: 'One read where it is used, one copy kept from the start; then the limit is raised.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Settings, settings } from '@leyyo/core';
import { settingsChanges } from '@leyyo/app-config';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class CartSettings {
  @Field('leyyo.core.Integer') maxBikes = 3;
}

settings.onChange(CartSettings, 'maxBikes'); // opens the field; nothing else to do
const maxAtStart = settings.get(CartSettings).maxBikes; // a copy: never changes

await settingsChanges.apply({ 'velo.shop.CartSettings': { maxBikes: 5 } }, { actor: 'ops', reason: 'spring season' });
out('read where used', settings.get(CartSettings).maxBikes);
out('the copy', maxAtStart);`,
      },
    ],
    nest: 'A value injected through `ConfigService` is read once; a new value needs a restart or a provider written to read again.',
  },
  {
    id: 'changes',
    level: 'expert',
    label: 'Changes while the service runs',
    summary:
      'With `@leyyo/app-config`, settings change while the service runs: from a settings server, the hub, or the settings file the service watches. A field changes only when someone listens to it (`settings.onChange`, `@OnConfigChange`), and never when it is `@Sealed`; the rest of a change is dropped. A change is checked as a whole with the types and rules of the section; one value that does not fit refuses all of it and the old values stay. A listener that fails puts the section back. Every change ends in one of `ChangeOutcomeItems`: `applied`, `unchanged`, `refused` or `rolled-back`.',
    examples: [
      {
        id: 'settings-changes',
        title: 'A longer grace period and a higher fee',
        intro:
          'The grace period is open with a listener of its own; the late fee only through the listener of the section, which refuses fees above 50. The sealed currency of the same change is dropped. Applying the same values again ends `unchanged`.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, ForbiddenError, Sealed, Settings, settings } from '@leyyo/core';
import { Min } from '@leyyo/rule-validator';
import { settingsChanges } from '@leyyo/app-config';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class DepositSettings {
  @Field('leyyo.core.Integer') @Min(0) graceMinutes = 15;
  @Field('leyyo.core.Integer') lateFeeEur = 5;
  @Field('leyyo.core.PlainText') @Sealed() currency = 'EUR';
}

settings.onChange(DepositSettings, 'graceMinutes', (next, previous) => {
  out('graceMinutes changed', { previous, next });
});
settings.onChange(DepositSettings, (changes) => {
  if (Number(changes['lateFeeEur']?.next ?? 0) > 50) {
    throw new ForbiddenError('A late fee above 50 needs the board');
  }
});

const [result] = await settingsChanges.apply(
  { 'velo.shop.DepositSettings': { graceMinutes: 30, lateFeeEur: 9, currency: 'TRY' } },
  { actor: 'ops' },
);
out('outcome', result?.outcome);
out('deposit', settings.get(DepositSettings));`,
      },
      {
        id: 'settings-changes-refused',
        title: 'A grace period below zero',
        intro: 'The rule of the field refuses the change before any listener hears it.',
        kind: 'run',
        logs: false,
        code: `import { settingsChanges } from '@leyyo/app-config';

const [result] = await settingsChanges.apply({ 'velo.shop.DepositSettings': { graceMinutes: -5 } }, { actor: 'ops' });
out('outcome', result?.outcome);
out('error', result?.error?.name);`,
      },
      {
        id: 'settings-changes-rolled-back',
        title: 'A fee the board must approve',
        intro: 'The listener of the section throws, so the change is taken back.',
        kind: 'run',
        logs: false,
        code: `import { settingsChanges } from '@leyyo/app-config';

const [result] = await settingsChanges.apply({ 'velo.shop.DepositSettings': { lateFeeEur: 80 } }, { actor: 'ops' });
out('outcome', result?.outcome);
out('error', result?.error?.name);`,
      },
    ],
    nest: '`ConfigService` values are read once at the start; changing them while the service runs is code of your own (a watcher, a reload, the order of the listeners and what to do when one fails).',
  },
  {
    id: 'audit',
    level: 'expert',
    label: 'What the central application sees, and the record of changes',
    summary:
      'The settings server and the hub never offer what can not change: `settingsChanges.schema()` lists every section with its fields, each marked sealed, secret or open (open: someone listens to it), and the config area of the hub declares it when the service starts. Every change that applied or was rolled back is kept in `audit`, the newest `CHANGE_AUDIT_LIMIT` (1000), with who made it, why, the correlation id of the call and the values before and after (secrets masked), and each is written to the log, so a value that changed is never a mystery.',
    examples: [
      {
        id: 'settings-audit',
        title: 'What can change in the deposit rules',
        intro: 'The schema of one section, as a settings screen reads it.',
        kind: 'run',
        logs: false,
        code: `import { settingsChanges } from '@leyyo/app-config';

const deposit = settingsChanges.schema().find((section) => section.fqn === 'velo.shop.DepositSettings');
out('fields', deposit?.fields);`,
      },
      {
        id: 'settings-audit-record',
        title: 'The record of the changes above',
        intro:
          'The changes that reached the values: the cart limit, the grace period and the fee taken back. The refused one is not there.',
        kind: 'run',
        logs: false,
        code: `import { settingsChanges } from '@leyyo/app-config';

out('sections', settingsChanges.audit.map((entry) => entry.section));

const last = settingsChanges.audit.at(-1);
out('outcome', last?.outcome);
out('changes', last?.changes);`,
      },
    ],
    nest: 'Nothing kept: who changed what is the log of whatever tool changed it.',
  },
  {
    id: 'remote',
    level: 'guru',
    label: 'A settings server of your own',
    summary:
      'Values that a settings server keeps come in through a source: an object with a `name` and `load()` that returns the values by section FQN, given to `settingsChanges.useRemote(source)`. Its values are loaded at the bootstrap stage, as start values over the files, so every field takes them, open or not; after the start, changes come through `apply`, the hub or the watched files. A source that fails at the start fails the start, so a service never runs on values it was not meant to have.',
    examples: [
      {
        id: 'settings-remote',
        title: 'Opening hours from the settings server',
        intro: 'The default closes at 19; the server says 21.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Field, Settings, settings } from '@leyyo/core';
import { settingsChanges } from '@leyyo/app-config';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class OpeningSettings {
  @Field('leyyo.core.Integer') openingHour = 9;
  @Field('leyyo.core.Integer') closingHour = 19;
}

settingsChanges.useRemote({
  name: 'velo-settings-server',
  async load() {
    // a real source calls its server here: GET /settings?service=rentals
    return { 'velo.shop.OpeningSettings': { closingHour: 21 } };
  },
});
out('before', settings.get(OpeningSettings).closingHour);
await settingsChanges.loadRemote(); // the bootstrap stage calls it
out('after', settings.get(OpeningSettings).closingHour);`,
      },
    ],
    nest: 'A custom configuration loader (`ConfigModule.forRoot({ load: [async () => ...] })`), read once at the start.',
  },
  {
    id: 'mistakes',
    level: 'expert',
    label: 'What a load refuses',
    summary:
      'A load checks every section with its types and rules and changes nothing on a problem; a section the files name that no class has is a warning, likely a typo (`settings.warnings`). A field without a default fails the load as a developer error: settings never come from the environment, so nothing else could fill it.',
    examples: [
      {
        id: 'settings-mistakes',
        title: 'Two wrong values',
        intro:
          'The load is refused as a whole; the values of the earlier examples stay as they were.',
        kind: 'run',
        logs: false,
        code: `import { ConfigLoadError, settings } from '@leyyo/core';

try {
  settings.load({ values: { 'velo.shop.ReturnSettings': { graceMinutes: -1, lateFeeEur: 'high' } } });
} catch (e) {
  const error = e as ConfigLoadError;
  out('refused', error.items.map((item) => item.message));
}`,
      },
      {
        id: 'settings-mistakes-typo',
        title: 'A typo in a section name',
        intro: 'The load goes on and answers the warning.',
        kind: 'run',
        logs: false,
        code: `import { settings } from '@leyyo/core';

const warnings = settings.load({ values: { 'velo.shop.ReturnSetings': { lateFeeEur: 9 } } });
out('warnings', warnings);`,
      },
      {
        id: 'settings-mistakes-default',
        title: 'A field with no default',
        intro: 'A mistake in the code, so the start stops with a developer error.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Field, Settings, settings } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class PickUpSettings {
  @Field('leyyo.core.Integer') openingHour!: number;
}

try {
  settings.load();
} catch (e) {
  const error = e as DeveloperError;
  out('code', error.code);
  out('fix', error.params['fix']);
}`,
      },
    ],
    nest: 'A Joi schema of the config module lists the problems at the start; a key the schema does not know is allowed unless `allowUnknown: false`.',
  },
];
