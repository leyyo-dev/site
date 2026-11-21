/**
 * The hub page (`/platform/hub/`): a running service changed from the central application on every
 * pod (the logger area of `@leyyo/app-hub` feeding `@leyyo/log-levels`), and the signatures that
 * keep anyone else from doing it. The transport is the in-memory one of the test kit
 * (`testTool.transport()`), standing for the broker or the connection the hub runs on. Each
 * example's code is shown as it is written here and run as it is by
 * `npm run examples:generate hub` (`commands/examples.cjs`); its outputs go into
 * `hub.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

export const HUB_SECTIONS: readonly PiiSink[] = [
  {
    id: 'change',
    label: 'Changing a running service, only from the central application',
    summary:
      'The hub ties every pod of every service to a central application over a transport (a broker, a WebSocket). Each area of `@leyyo/app-hub` says what a service declares at start (its loggers, its config schema, the errors it can watch) and what the central application may change while it runs: log levels, config and settings values, the errors to watch, pausing the readers of a queue. An area that changes what a service does is off until the service turns it on (`HUB_LOGGER_CAN_SET_LEVELS=true`), and every change is written before it applies, under `leyyo.audit.hub`. A message of the central application is signed with `HUB_SIGNING_KEY` (HMAC, or an Ed25519 pair whose public key is all a service holds); a service drops one that is unsigned, changed, signed for another channel or with another key, older than five minutes or seen before. What a service sends up is signed with its own `HUB_REPORT_KEY`, never with the key of the commands.',
    examples: [
      {
        id: 'hub-change',
        title: 'Debug for the price service, and five messages that never apply',
        intro:
          '`central` stands for the transport; `deliver` is a message the central application sends.',
        kind: 'run',
        logs: false,
        code: `import { config, envSource, hub, hubSigning, logger } from '@leyyo/core';
import { testTool } from '@leyyo/core/testing';
import { hubAreas } from '@leyyo/app-hub';
import { logLevels } from '@leyyo/log-levels';

config.load({
  sources: [
    envSource({
      env: {
        HUB_LOGGER_CAN_SET_LEVELS: 'true',
        HUB_LOGGER_SHOULD_FETCH_ON_START: 'false',
        HUB_SIGNING_KEY: 'velo-hub-signing-key-of-32-bytes-at-least',
      },
    }),
  ],
});
logLevels.install();
hubAreas.logger(logLevels);
logger.named('velo.shop.PriceService');

const central = testTool.transport();
hub.use(central);
const lines = logger.$testCapture();
await hub.start();
out('what the service declared', central.sent.map((m) => m.channel));

const change = { version: 1, levels: { 'velo.shop.PriceService': 'debug' }, reason: 'ticket 4711' };
const signed = hubSigning.sign('logger.levels-changed', change);
const tries: Record<string, unknown> = {
  'unsigned': change,
  'changed after signing': { ...signed, levels: { '*': 'silent' } },
  'signed for another channel': hubSigning.sign('config.values-changed', change),
  'signed with another key': hubSigning.sign('logger.levels-changed', change, { current: 'x'.repeat(40) }),
  'signed': signed,
  'the same again': signed,
};
const result: Record<string, unknown> = {};
for (const [label, message] of Object.entries(tries)) {
  const before = { lines: lines.length, level: logLevels.match('velo.shop.PriceService').level };
  await central.deliver('logger.levels-changed', message);
  const after = logLevels.match('velo.shop.PriceService').level;
  const dropped = lines.slice(before.lines).find((l) => l.message.includes('without a valid signature'));
  result[label] =
    after !== before.level
      ? \`applied: PriceService is \${after}\`
      : dropped === undefined
        ? 'dropped (its reason was logged a moment ago: one line a minute per reason)'
        : \`dropped: \${String(dropped.fields?.['reason'])}\`;
}
out('six messages', result);
out(
  'written before it applied',
  lines
    .filter((l) => l.logger?.startsWith('leyyo.audit') === true)
    .map((l) => ({ logger: l.logger, level: l.level, message: l.message, reason: l.fields?.['reason'] })),
);
await hub.stop();`,
      },
    ],
    nest: 'Nothing like it: a change of a running service is a new deploy, or a config server and a reload of your own on each pod.',
  },
];
