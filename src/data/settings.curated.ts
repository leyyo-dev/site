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
          'The values given to `settings.load` stand for the application’s `assets/settings/default.json`.',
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

out('the defaults in code', settings.get(ReturnSettings));
settings.load({
  values: {
    'velo.shop.ReturnSettings': { lateFeeEur: 7, remindBeforeMinutes: [30], fees: { day: 25 } },
  },
});
const loaded = settings.get(ReturnSettings);
out('with the application’s file', { ...loaded, isFrozen: Object.isFrozen(loaded) });`,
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
        code: `import { defineNamespace, Field, Injectable, Settings, settings } from '@leyyo/core';
import { settingsChanges } from '@leyyo/app-config';

const FQN = defineNamespace('velo.shop');

@Settings(FQN)
class CartSettings {
  @Field('leyyo.core.Integer') maxBikes = 3;
}

@Injectable()
class CartService {
  private readonly _keptAtStart = settings.get(CartSettings).maxBikes; // a copy: never changes
  limits() {
    return { readWhereUsed: settings.get(CartSettings).maxBikes, keptAtStart: this._keptAtStart };
  }
}

settings.onChange(CartSettings, 'maxBikes'); // opens the field; nothing else to do
const cart = new CartService();
out('at the start', cart.limits());
await settingsChanges.apply({ 'velo.shop.CartSettings': { maxBikes: 5 } }, { actor: 'ops', reason: 'spring season' });
out('after the change', cart.limits());`,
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
        title: 'Four changes of the return rules',
        intro:
          'The grace period is open with a listener of its own; the late fee only through the listener of the section, which refuses fees above 50.',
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

const heard: string[] = [];
settings.onChange(DepositSettings, 'graceMinutes', (next, previous) => {
  heard.push(\`graceMinutes \${previous} → \${next}\`);
});
settings.onChange(DepositSettings, (changes) => {
  if (Number(changes['lateFeeEur']?.next ?? 0) > 50) {
    throw new ForbiddenError('A late fee above 50 needs the board');
  }
});

const results: Record<string, unknown> = {};
for (const [label, values] of Object.entries({
  'grace 30, fee 9, currency TRY': { graceMinutes: 30, lateFeeEur: 9, currency: 'TRY' },
  'the same again': { graceMinutes: 30, lateFeeEur: 9 },
  'grace -5': { graceMinutes: -5 },
  'fee 80': { lateFeeEur: 80 },
})) {
  const [result] = await settingsChanges.apply({ 'velo.shop.DepositSettings': values }, { actor: 'ops' });
  results[label] = { outcome: result?.outcome, error: result?.error?.name };
}
out('the outcomes', results);
out('the listener heard', heard);
out('now', settings.get(DepositSettings));`,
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
        title: 'The deposit rules, after the changes above',
        intro: 'The schema of one section, and the record of the changes of the earlier examples.',
        kind: 'run',
        logs: false,
        code: `import { settingsChanges } from '@leyyo/app-config';

const deposit = settingsChanges.schema().find((s) => s.fqn === 'velo.shop.DepositSettings');
out('what can change', deposit?.fields.map((f) => ({ field: f.field, isSealed: f.isSealed, isOpen: f.isOpen })));
out(
  'the record',
  settingsChanges.audit.map((a) => ({ actor: a.actor, reason: a.reason, section: a.section, outcome: a.outcome, changes: a.changes })),
);`,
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

const asked: string[] = [];
settingsChanges.useRemote({
  name: 'velo-settings-server',
  async load() {
    asked.push('GET /settings?service=rentals'); // a real source calls its server here
    return { 'velo.shop.OpeningSettings': { closingHour: 21 } };
  },
});
out('before', settings.get(OpeningSettings));
await settingsChanges.loadRemote(); // the bootstrap stage calls it
out('asked', asked);
out('after', settings.get(OpeningSettings));`,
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
        title: 'A wrong value, a typo and a field with no default',
        intro: 'The values of the earlier examples stay as they were.',
        kind: 'run',
        logs: false,
        code: `import { ConfigLoadError, defineNamespace, DeveloperError, Field, Settings, settings } from '@leyyo/core';

const FQN = defineNamespace('velo.shop');

try {
  settings.load({ values: { 'velo.shop.ReturnSettings': { graceMinutes: -1, lateFeeEur: 'high' } } });
} catch (e) {
  out('refused', (e as ConfigLoadError).items.map((i) => i.message));
}
out('a typo', settings.load({ values: { 'velo.shop.ReturnSetings': { lateFeeEur: 9 } } }));

@Settings(FQN)
class PickUpSettings {
  @Field('leyyo.core.Integer') openingHour!: number;
}
try {
  settings.load();
} catch (e) {
  out('no default', { code: (e as DeveloperError).code, fix: (e as DeveloperError).params['fix'] });
}
void PickUpSettings;`,
      },
    ],
    nest: 'A Joi schema of the config module lists the problems at the start; a key the schema does not know is allowed unless `allowUnknown: false`.',
  },
];
