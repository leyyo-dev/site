/**
 * The settings page (`/platform/settings/`): tuning values that do not depend on the environment
 * (`@Settings`), their layers, the mistakes a load finds, and changes while the service runs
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
    label: 'A settings section',
    summary:
      'Settings are the values a service is tuned with, the same in every environment: grace periods, fees, batch sizes. A section is a class with `@Settings(fqn)`; every field has its default in code, and is never read from the environment, so settings hold no secrets. Layers, later wins: the default in code, the `assets/settings/default.json` of each package, the application’s, then a settings server. Objects merge key by key; lists replace.',
    examples: [
      {
        id: 'settings-define',
        title: 'How late a bike may come back',
        intro:
          'The values given to `settings.load` stand for the application’s `assets/settings/default.json`.',
        kind: 'run',
        logs: false,
        code: `import { Field, Settings, settings } from '@leyyo/core';
import { Min } from '@leyyo/rule-validator';

@Settings('velo.shop.ReturnSettings')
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
    id: 'changes',
    label: 'Changes while the service runs',
    summary:
      'With `@leyyo/app-config`, settings change while the service runs: from a settings server, the hub, or the settings file the service watches. A field changes only when someone listens to it (`settings.onChange`, `@OnConfigChange`), and never when it is `@Sealed`; the rest of a change is dropped. A change is checked as a whole with the types and rules of the section; one value that does not fit refuses all of it and the old values stay. A listener that fails puts the section back. Every change ends in an outcome: `applied`, `unchanged`, `refused` or `rolled-back`.',
    examples: [
      {
        id: 'settings-changes',
        title: 'Four changes of the return rules',
        intro:
          'The grace period is open with a listener of its own; the late fee only through the listener of the section, which refuses fees above 50.',
        kind: 'run',
        logs: false,
        code: `import { Field, ForbiddenError, Sealed, Settings, settings } from '@leyyo/core';
import { Min } from '@leyyo/rule-validator';
import { settingsChanges } from '@leyyo/app-config';

@Settings('velo.shop.DepositSettings')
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
    id: 'mistakes',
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
        code: `import { ConfigLoadError, DeveloperError, Field, Settings, settings } from '@leyyo/core';

try {
  settings.load({ values: { 'velo.shop.ReturnSettings': { graceMinutes: -1, lateFeeEur: 'high' } } });
} catch (e) {
  out('refused', (e as ConfigLoadError).items.map((i) => i.message));
}
out('a typo', settings.load({ values: { 'velo.shop.ReturnSetings': { lateFeeEur: 9 } } }));

@Settings('velo.shop.PickUpSettings')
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
