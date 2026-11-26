/**
 * The flow engine page (`/flow-engine/`): `@leyyo/flow-engine`, `@leyyo/flow-types`, `@leyyo/flow`
 * and the engine's part of `@leyyo/flow-entity`, of leyyo/flow-mono. The pool of connectors the
 * application attaches (`flowConnectors.attach`, `find`), what an editor sees of them (`describe`,
 * the JSON Schemas from DTOs), running a blueprint (`flowEngine.start`, the run record, the error
 * edge), references, one step run by `execute` with its checks, ports and node ports, triggers,
 * blueprints and their check (with the connectors' own `check`), the logic nodes, loops (Foreach,
 * While), waits and signals, the delayer (`timerDelayer`, `delayedDelayer`), leases and recovery,
 * the engine in an application (`FlowHost`, `flowRecoveries`, the stores on entities), retries,
 * step timeouts and the step limit, testing, and what the engine does not do yet. The examples run
 * in memory (the memory run and blueprint stores, the memory entity store, a delayer that records
 * what it is asked, the memory store of delayed jobs), each in a process of its own (`node
 * commands/examples.cjs flow-engine`, `isolate`), since the pool and the engine are one per
 * process; their outputs go into `flow-engine.generated.json`, without run ids and times.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The input and output of the email connector, and the connector itself, shared by the examples. */
const sendEmailOf = (): string => `const FQN = defineNamespace('velo.notify');

@Dto()
@Fqn(FQN)
class SendEmailInput {
  @Field('leyyo.core.Email') to!: string;
  @Field('leyyo.core.PlainText') subject!: string;
}

@Dto()
@Fqn(FQN)
class SendEmailOutput {
  @Field('leyyo.core.PlainText') messageId!: string;
}

const sent: { to: string; secrets: string[] }[] = []; // what the mail service got
const mailbox = new Map<string, string>(); // the mail service's own idempotency: step key -> message

const sendEmail: ConnectorSpec<SendEmailInput, SendEmailOutput> = {
  fqn: FQN.of('SendEmail'),
  version: 1,
  kind: 'action',
  input: SendEmailInput,
  output: SendEmailOutput,
  ports: [{ name: 'bounced', kind: 'negative', label: { en: 'Bounced' } }],
  secrets: ['MAIL_API_KEY'],
  sideEffects: true,
  defaults: { timeoutMs: 10000, retry: { times: 3, delayMs: 1000, maxDelayMs: 8000 } },
  look: { icon: 'mail', label: { en: 'Send an email', tr: 'E-posta gönder' } },
  execute: ({ input, secrets, stepKey }) => {
    if (input.to.endsWith('@gone.example')) return { port: 'bounced', output: { messageId: 'none' } };
    const known = mailbox.get(stepKey);
    if (known !== undefined) return { output: { messageId: known } }; // a second try of the same step
    sent.push({ to: input.to, secrets: Object.keys(secrets) });
    const messageId = 'm-' + String(mailbox.size + 1);
    mailbox.set(stepKey, messageId);
    return { output: { messageId } };
  },
};`;

/** The code of a developer error and its problem, for the examples that show them. */
const problemOf = (): string => `const problemOf = (work: () => unknown) => {
  try {
    work();
    return 'attached';
  } catch (e) {
    return e instanceof DeveloperError ? { code: e.code, problem: (e.params as { problem?: string }).problem } : String(e);
  }
};`;

/** Short builders of nodes and edges, shared by the examples that run blueprints. */
const buildersOf =
  (): string => `const node = (id: string, connector: string, inputs: Record<string, unknown> = {}, ports?: NodeJson['ports']): NodeJson => ({
  id,
  connector,
  inputs,
  ...(ports === undefined ? {} : { ports }),
});
const edge = (source: string, sourcePort: string, target: string): EdgeJson => ({ id: source + '-' + sourcePort + '-' + target, source, sourcePort, target });`;

/** A connector that notes the node it ran for: the steps of the examples that only route. */
const stepOf = (): string => `const visited: string[] = [];
flowConnectors.attach({
  fqn: SHOP.of('Step'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: ({ node }) => {
    visited.push(node?.id ?? '(no node)'); // the runner gives the step its node
    return { output: { done: node?.id } };
  },
});`;

/** What the examples show of a run: everything but its id, owner and times. */
const shownOf = (): string => `const shown = (run: FlowRun) => ({
  status: run.status,
  steps: run.steps,
  visits: run.visits,
  outputs: run.outputs,
  ...(run.error === undefined ? {} : { error: { ...run.error, message: run.error.message.replace(run.id, '{run}') } }),
  revision: run.revision,
});`;

export const FLOW_ENGINE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connectors',
    level: 'beginner',
    principles: ['solid-o', 'inversion-of-control'],
    label: 'A connector the application attaches',
    summary:
      "The engine knows no channel: an email, an SMS, a call to another service are connectors, and the application attaches each one at start-up with `flowConnectors.attach(spec)` (`ConnectorSpec`), so a new channel never changes the engine. A connector says what it is: its `fqn` from the application’s namespace (`FQN.of('SendEmail')` gives `velo.notify.SendEmail`), a `version` (a whole number from 1), its `kind` (`trigger`, `action`, `transform` or `logic`), its `input` and `output` (a DTO class or a JSON Schema), its own `ports`, whether its nodes may give ports of their own (`dynamicPorts`), the `secrets` it needs, whether it has `sideEffects`, its `defaults` (a timeout and a retry policy) and its `look` (hints for an editor). Its work is `execute(ctx)` for every kind but a trigger, which has `listen(ctx)` instead. A blueprint names a connector by `fqn@version` (`velo.notify.SendEmail@1`), so that pair is attached once: a second `attach` of it is the developer error `leyyo.flow.engine.duplicate-connector` (with the `connector`, the `problem`, a `hint` and a `fix` in its params), and a changed connector is attached as a new version beside the old one, so the flows built on version 1 keep running on it. `flowConnectors.find(ref)` gives the spec of a reference (frozen, as it was attached), or `undefined`. The pool is not empty when the application starts: the logic nodes of the engine (`leyyo.flow.engine.Foreach@1`, `While@1`, `Delay@1`, `Wait@1`, `If@1`, `Switch@1`, `Merge@1`) are attached when the package loads, like any connector. A connector may also give `check(inputs)`, which `flowEngine.check` asks about the inputs of each of its nodes (see blueprints).",
    examples: [
      {
        id: 'engine-attach',
        title: 'The email connector of the shop, attached once and in a second version',
        intro:
          'The shop attaches its email connector; the same version again is refused, version 2 is another connector, and the logic nodes were there before.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Dto, Field, Fqn } from '@leyyo/core';
import { flowConnectors, type ConnectorSpec } from '@leyyo/flow-engine';

${sendEmailOf()}

${problemOf()}

flowConnectors.attach(sendEmail);
const found = flowConnectors.find('velo.notify.SendEmail@1');
out('found by fqn@version', { fqn: found?.fqn, version: found?.version, kind: found?.kind, isFrozen: Object.isFrozen(found) });
out('the same version again', problemOf(() => flowConnectors.attach(sendEmail)));
out('version 2', problemOf(() => flowConnectors.attach({ ...sendEmail, version: 2 })));
out('what is attached', flowConnectors.describe().map((d) => d.fqn + '@' + String(d.version)));
out('a version nobody attached', flowConnectors.find('velo.notify.SendEmail@3'));`,
      },
    ],
    nest: 'No flow engine; teams embed Node-RED, n8n or Temporal and write their nodes in that tool’s own way (a Node-RED node package, an n8n `INodeType` class, a Temporal activity), each with its own registry.',
  },
  {
    id: 'describe',
    level: 'beginner',
    principles: ['single-source'],
    label: 'What an editor sees: describe()',
    summary:
      '`flowConnectors.describe()` gives every attached connector as an editor’s palette shows it, a `ConnectorDescriptorJson` of `@leyyo/flow-types`, in the order they were attached (the logic nodes first): `fqn`, `version`, `kind`, `ports`, `dynamicPorts`, the JSON Schemas of `input` and `output` (left out when the connector has none), the names of its `secrets` (never values), `sideEffects`, `defaults` and `look`. The ports come first as every node has them: `default` (`neutral`) and `error` (`error`), then the connector’s own with their kind (`neutral` when it gave none); a trigger has no `error` port, since nothing runs before it. `dynamicPorts: true` tells the editor that each node of the connector names further ports of its own (the branches of an `If`). A DTO class gives its schema through `schemaOf` of `@leyyo/doc`: a JSON Schema 2020-12 document whose `$ref` points into its own `$defs`, with every rule of its fields (a `leyyo.core.Email` field is `format: email` with its pipe), so the form of a node and the check of its value come from one definition and never drift apart. A JSON Schema written by hand is given as it is. The look holds hints only, all optional: an icon name of the editor’s icon set, a colour (the kind decides by default), a label and a description in several languages (`LocalText`, `{ en, tr }`); leyyo draws nothing.',
    examples: [
      {
        id: 'engine-describe',
        title: 'The palette of the shop’s editor',
        intro:
          'An action with DTOs and its own port, and a trigger whose output schema is written by hand.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, Dto, Field, Fqn } from '@leyyo/core';
import { flowConnectors, type ConnectorSpec } from '@leyyo/flow-engine';

${sendEmailOf()}

flowConnectors.attach(sendEmail);
flowConnectors.attach({
  fqn: defineNamespace('velo.orders').of('OrderPlaced'),
  version: 1,
  kind: 'trigger',
  output: { type: 'object', properties: { orderId: { type: 'string' }, email: { type: 'string', format: 'email' } }, required: ['orderId'] },
  sideEffects: false,
  look: { icon: 'shopping-cart', label: { en: 'Order placed' } },
  listen: () => Promise.resolve(() => Promise.resolve()),
});

const [email, placed] = flowConnectors.describe().filter((d) => d.kind !== 'logic');
out('the email connector', email);
out('the trigger', { kind: placed?.kind, ports: placed?.ports, dynamicPorts: placed?.dynamicPorts, output: placed?.output, secrets: placed?.secrets, defaults: placed?.defaults });`,
      },
    ],
    nest: 'An n8n node or a Node-RED node describes its form in its own description object, apart from the code that checks the value; nothing derives one from the other.',
  },
  {
    id: 'running',
    level: 'beginner',
    principles: ['separation-of-concerns', 'single-source'],
    label: 'Running a flow: flowEngine.start',
    summary:
      '`flowEngine.start(blueprint, { input, ctx, settings })` (`StartOptions`) checks the blueprint (see blueprints), keeps it in the blueprint store, and runs it in this process (with a queue attached, on the pod that takes its job; see the queue) from the nodes no edge enters until no step is left, every step left waits, or a step fails; it answers the run as it was last written, a `FlowRun`. A trigger at the start answers with the run’s `input`; every other node runs its connector with its inputs filled from the run (see references) and the step leaves by the port the connector answered, queueing the targets of every edge of that port, so two edges from one port run both, one after the other. A run is one record: `flow` (`fqn@version`, the version it started with), `status`, `input`, `ctx` and `settings`, the last output of every node by its id (`outputs`), the `queue` of nodes to run (`QueueEntry`: the node and the node it came `from`), the `waits`, what each node keeps (`states`), how often each node ran (`visits`), the number of `steps`, the `error` that ended it, its `owner` and `leaseUntil` while a process drives it, `startedAt`, `finishedAt` and its `revision`, which moves on with each write. It is written after every step, so a run that stops in the middle goes on from its last step. Its status is one of `RunStatusItems` (`RunStatus`, FQN `leyyo.flow.engine.RunStatus`): `running`, `waiting` (every step left waits), `completed`, `failed`. A step that fails at run time (the connector threw, or its input DTO refused the input) leaves by the node’s `error` edge with the output `{ error: { name, message, node } }` (`RunError`: `name` is the FQN of the error’s class); a node without an `error` edge, or a developer error (a missing secret, an unknown port, a wrong output), fails the run with that `error`, and so does a queue that names a node the blueprint does not have (a run kept for a blueprint that was changed in place), as `leyyo.core.DeveloperError`. A failed run is over: it drops its queue and its waits, so no signal and no wake brings it back. The step key is `{run}:{node}:{visit}`: the same on a repeated try, new on each visit of a loop. The parts are attached once with `flowEngine.use({ runs, blueprints, delayer, secrets })` (`FlowEngineParts`; each left out keeps the one it had, in memory at first; the delayer is a `FlowDelayer` of `@leyyo/flow`, see the delayer): `secrets` reads a `$config` value by key at every step, and a connector gets only the keys it names; no secret is ever written into a run. `flowEngine.find(id)` reads a run again.',
    examples: [
      {
        id: 'engine-run',
        title: 'The order confirmation of the shop, run three times',
        intro:
          'An email to the customer, an SMS when it bounces, an incident when the mail service fails; version 2 of the flow has no error edge, so the same failure fails the run.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, ServiceUnavailableError } from '@leyyo/core';
import { flowConnectors, flowEngine, memoryBlueprintStore, memoryRunStore, RunStatusItems, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const ORDERS = defineNamespace('velo.orders');
const NOTIFY = defineNamespace('velo.notify');
const OPS = defineNamespace('velo.ops');
const calls: string[] = []; // what the services got
let mails = 0;

flowConnectors.attach({ fqn: ORDERS.of('OrderPlaced'), version: 1, kind: 'trigger', sideEffects: false, listen: async () => async () => undefined });
flowConnectors.attach({
  fqn: NOTIFY.of('SendEmail'),
  version: 1,
  kind: 'action',
  ports: [{ name: 'bounced', kind: 'negative' }],
  secrets: ['MAIL_API_KEY'],
  sideEffects: true,
  execute: ({ input, secrets }) => {
    const { to, subject } = input as { to: string; subject: string };
    calls.push('email to ' + to + ': ' + subject + ' (secrets: ' + Object.keys(secrets).join(', ') + ')');
    if (to.endsWith('@down.example')) throw new ServiceUnavailableError('The mail service is down');
    if (to.endsWith('@gone.example')) return { port: 'bounced' };
    mails++;
    return { output: { messageId: 'm-' + String(mails) } };
  },
});
flowConnectors.attach({
  fqn: NOTIFY.of('SendSms'),
  version: 1,
  kind: 'action',
  secrets: ['SMS_API_KEY'],
  sideEffects: true,
  execute: ({ input }) => {
    calls.push('sms ' + JSON.stringify(input));
    return { output: { delivered: true } };
  },
});
flowConnectors.attach({
  fqn: OPS.of('OpenIncident'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  execute: ({ input }) => {
    calls.push('incident ' + JSON.stringify(input));
    return { output: { incident: 'inc-1' } };
  },
});

${buildersOf()}
${shownOf()}

const confirmOrder: BlueprintJson = {
  fqn: ORDERS.of('ConfirmOrder'),
  version: 1,
  nodes: [
    node('node-1', 'velo.orders.OrderPlaced@1'),
    node('node-2', 'velo.notify.SendEmail@1', { to: '{{node-1.email}}', subject: 'Your order {{$input.orderId}}' }),
    node('node-3', 'velo.notify.SendSms@1', { phone: '{{node-1.phone}}', text: 'We could not mail {{node-1.email}}' }),
    node('node-4', 'velo.ops.OpenIncident@1', { error: '{{node-2.error.name}}', order: '{{$input.orderId}}' }),
  ],
  edges: [edge('node-1', 'default', 'node-2'), edge('node-2', 'bounced', 'node-3'), edge('node-2', 'error', 'node-4')],
};

flowEngine.use({
  runs: memoryRunStore(),
  blueprints: memoryBlueprintStore(),
  secrets: (key) => ({ MAIL_API_KEY: 'k-mail', SMS_API_KEY: 'k-sms', DB_PASSWORD: 'k-db' })[key], // main.ts: the config of the service
});
const delivered = await flowEngine.start(confirmOrder, { input: { orderId: 'R-1042', email: 'aiko@mail.example', phone: '+31 6 1234 5678' } });
out('delivered', shown(delivered));
const bounced = await flowEngine.start(confirmOrder, { input: { orderId: 'R-1043', email: 'old@gone.example', phone: '+31 6 8765 4321' } });
out('bounced: the SMS', shown(bounced));
const down = await flowEngine.start(confirmOrder, { input: { orderId: 'R-1044', email: 'lior@down.example' } });
out('the mail service down: the error edge', shown(down));

const noErrorEdge: BlueprintJson = { ...confirmOrder, version: 2, nodes: confirmOrder.nodes.slice(0, 3), edges: confirmOrder.edges.slice(0, 2) };
const failed = await flowEngine.start(noErrorEdge, { input: { orderId: 'R-1045', email: 'noa@down.example' } });
out('version 2, no error edge', { flow: failed.flow, ...shown(failed) });
out('read again', (await flowEngine.find(failed.id))?.status);
out('the statuses', RunStatusItems);
out('what the services got', calls);`,
      },
    ],
    nest: 'Temporal runs a workflow on its own server and replays its history; Node-RED and n8n run a flow in their own runtime with its own store. A NestJS service calls them; nothing runs the flow inside the service with the service’s own stores.',
  },
  {
    id: 'references',
    level: 'beginner',
    principles: ['least-privilege'],
    label: 'References: values of the run in a node’s inputs',
    summary:
      'The `inputs` of a node are JSON, and a string in them may name a value of the run with `{{path}}`. A path is dotted, read from the outputs of the nodes by their id (`{{node-1.email}}`, `{{node-2.error.name}}`), from what the run started with (`{{$input.orderId}}`), from its context (`{{$ctx.tenant}}`) and from its plain settings (`{{$settings.fallbackPhone}}`); spaces inside the braces are allowed. A string that is one reference becomes the value itself, so an object stays an object and a number a number; references inside a longer string become text (a string as it is, a number or a boolean written out, an object as JSON, `null` and a missing value as nothing). A path that leads nowhere is `undefined` as a whole value. References are filled in arrays and nested objects too, before the connector’s DTO checks the input. They are paths only, never expressions, and secrets are never among them: a connector names its secrets and gets their values apart from its input, so a key never ends up in a text, a log line or an error.',
    examples: [
      {
        id: 'engine-references',
        title: 'What a node of the shop gets',
        intro: 'A connector that keeps its input as the runner filled it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
let received: Record<string, unknown> = {};
flowConnectors.attach({ fqn: SHOP.of('Lookup'), version: 1, kind: 'action', sideEffects: false, execute: () => ({ output: { customer: { name: 'Aiko Tanaka', tier: 'vip' }, points: 1200 } }) });
flowConnectors.attach({
  fqn: SHOP.of('Keep'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: ({ input }) => {
    received = input as Record<string, unknown>;
    return {};
  },
});

${buildersOf()}

await flowEngine.start(
  {
    fqn: SHOP.of('Greet'),
    version: 1,
    nodes: [
      node('node-1', 'velo.shop.Lookup@1'),
      node('node-2', 'velo.shop.Keep@1', {
        customer: '{{node-1.customer}}',
        points: '{{ node-1.points }}',
        greeting: 'Hello {{node-1.customer.name}}, you have {{node-1.points}} points',
        asText: 'Customer: {{node-1.customer}}',
        order: '{{$input.orderId}}',
        tenant: '{{$ctx.tenant}}',
        phone: '{{$settings.fallbackPhone}}',
        lines: ['{{$input.orderId}}-1', '{{$input.orderId}}-2'],
        missing: '{{node-9.anything}}',
        missingInText: '[{{node-9.anything}}]',
      }),
    ],
    edges: [edge('node-1', 'default', 'node-2')],
  },
  { input: { orderId: 'R-1042' }, ctx: { tenant: 'velo-nl' }, settings: { fallbackPhone: '+31 20 000 0000' } },
);
out('the input of node-2', Object.fromEntries(Object.entries(received).map(([key, value]) => [key, value === undefined ? '(undefined)' : value])));`,
      },
    ],
    nest: 'n8n expressions (`{{ $json.email }}`) are JavaScript run in a sandbox and may read credentials; Node-RED reads `msg` properties in each node’s own way.',
  },
  {
    id: 'execute',
    level: 'expert',
    principles: ['fail-fast', 'least-privilege'],
    label: 'One step: execute',
    summary:
      '`flowConnectors.execute(ref, { input, secrets, stepKey, node })` (`ConnectorCall`) runs one step of a connector, as the runner does for each node, and answers a `StepResult`: the `port`, the `output`, `isHeld` and, when the connector gave them, its `state` and `wait`. In order: an unknown reference is `leyyo.flow.engine.unknown-connector`; a connector without `execute` (a trigger) is `leyyo.flow.engine.not-executable`; every secret the connector names must be among the `secrets` of the call, else `leyyo.flow.engine.missing-secret`, and the connector gets only those it names, as values, never inside its input or a text template; the input is cast and checked with `parseInput` of `@leyyo/core` by the rules of its DTO (a missing input is `{}`), and one that breaks them is `ValidationError` (422) before anything runs; then `execute(ctx)` runs with a `ConnectorContext`: `input`, `secrets`, `stepKey` and, inside a run, its `node` (`NodeContext`: the node’s `id`, its own `ports`, the `state` it kept on earlier visits, the node it came `from` and how many edges enter it). The connector answers a `ConnectorResult`: the `port` it leaves by (`default` when it names none) and its `output`, and for a logic node a `state` to keep, `isHeld` (no edge this time), a `wait` (see waits) or `cancelUpstream`, which stops the branches still on their way to the node (a `Merge` `any`, see logic nodes). A port that is neither the connector’s nor the node’s own is `leyyo.flow.engine.unknown-port`. The output is checked by its DTO like the input, after the work, so an output that breaks its DTO is the developer error `leyyo.flow.engine.invalid-output`, its problem counting the issues and its params listing them as `issues: [{ message, path }]` (the JSON path of the field, `$.messageId`; `null` when the issue gives none): a mistake of the connector, found although the mail went out, never the caller’s `ValidationError`. A JSON Schema given by hand checks nothing yet, the value passes as it is. A step may run more than once (a retry, a run taken over), so `stepKey` is the same on every try of a step and is the idempotency key of its work: the connector passes it to the service it calls, which does the work once. An error the connector throws reaches the caller of `execute` as it is; the runner is what turns it into the node’s `error` edge.',
    examples: [
      {
        id: 'engine-execute',
        title: 'An order confirmation sent, tried again, bounced and refused',
        intro:
          'The same step key twice sends one mail; the connector sees only its own secret; a wrong input runs nothing, a wrong output is found after the mail, and a thrown error reaches the caller.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, Dto, Field, Fqn, ServiceUnavailableError, toErrorResult } from '@leyyo/core';
import { flowConnectors, type ConnectorSpec } from '@leyyo/flow-engine';

${sendEmailOf()}

const secrets = { MAIL_API_KEY: 'k-mail', SMS_API_KEY: 'k-sms' }; // every $config value of the flow
const answerOf = async (work: Promise<unknown>) => {
  try {
    const { port, output } = (await work) as { port: string; output: object };
    return { port, output: { ...output } };
  } catch (e) {
    if (e instanceof DeveloperError) {
      const { problem, issues } = e.params as { problem?: string; issues?: unknown };
      return { code: e.code, problem, ...(issues === undefined ? {} : { issues }) };
    }
    const result = toErrorResult(e);
    if (result.ok) return result;
    const { time: _time, ...body } = result.body;
    return { status: result.status, body };
  }
};

flowConnectors.attach(sendEmail);
const ref = 'velo.notify.SendEmail@1';
const input = { to: 'aiko@mail.example', subject: 'Your order R-1042' };
out('sent', await answerOf(flowConnectors.execute(ref, { input, secrets, stepKey: 'run-7:node-2:1' })));
out('the same step tried again', await answerOf(flowConnectors.execute(ref, { input, secrets, stepKey: 'run-7:node-2:1' })));
out('bounced', await answerOf(flowConnectors.execute(ref, { input: { to: 'old@gone.example', subject: 'Your order R-1043' }, secrets, stepKey: 'run-8:node-2:1' })));
out('what the mail service got', sent);

out('no subject', await answerOf(flowConnectors.execute(ref, { input: { to: 'aiko@mail.example' }, secrets, stepKey: 'run-9:node-2:1' })));
out('no secret', await answerOf(flowConnectors.execute(ref, { input, secrets: { SMS_API_KEY: 'k-sms' }, stepKey: 'run-9:node-2:1' })));
out('an SMS connector nobody attached', await answerOf(flowConnectors.execute('velo.notify.SendSms@1', { input, secrets, stepKey: 'run-9:node-3:1' })));

flowConnectors.attach({ ...sendEmail, version: 2, execute: () => ({ port: 'delivered' }) });
out('a port it does not have', await answerOf(flowConnectors.execute('velo.notify.SendEmail@2', { input, secrets, stepKey: 'run-10:node-2:1' })));
flowConnectors.attach({
  ...sendEmail,
  version: 3,
  execute: async (ctx) => {
    await sendEmail.execute?.(ctx); // the mail goes out
    return { output: {} as SendEmailOutput }; // and the answer lacks its messageId
  },
});
out('an output its DTO refuses', await answerOf(flowConnectors.execute('velo.notify.SendEmail@3', { input: { to: 'lior@mail.example', subject: 'Your order R-1044' }, secrets, stepKey: 'run-11:node-2:1' })));
out('sent anyway', sent.length);
flowConnectors.attach({
  ...sendEmail,
  version: 4,
  execute: () => {
    throw new ServiceUnavailableError('The mail service is down');
  },
});
out(
  'a connector that throws',
  await flowConnectors
    .execute('velo.notify.SendEmail@4', { input, secrets, stepKey: 'run-12:node-2:1' })
    .then(() => 'no error', (e: unknown) => ({ isServiceUnavailable: e instanceof ServiceUnavailableError, message: (e as Error).message })),
);`,
      },
    ],
    nest: 'An n8n node reads its credentials through `this.getCredentials(name)` and its parameters unchecked; a Temporal activity gets whatever the workflow passes and is retried by Temporal, idempotency left to the activity.',
  },
  {
    id: 'ports',
    level: 'expert',
    principles: ['fail-fast', 'ubiquitous-language'],
    label: 'Ports, node ports and their kinds',
    summary:
      'A node is left by a port, and the edges of a blueprint start from a port, so every way out has a name: `default` and `error` on every connector (no `error` on a trigger), and the connector’s own `ports` (`PortSpec`: `name`, `kind`, `label`, `color`), such as `bounced`, `approve`, `each`. Some ports belong to a node, not to its connector: the branches of an `If`, the cases of a `Switch`, later the buttons of a human task. A connector with `dynamicPorts: true` lets each node give them (`ports` of the `NodeJson`, `PortJson` with a required `kind`), its step sees them in `node.ports` and may answer them; the blueprint check refuses node ports on any other connector, and a node port that is not a new kebab-case name of a known kind. Every port has a kind, a literal like a log level, so an editor colours it the same in every flow and a run that ends badly can be counted: `positive` (approve, payment received), `negative` (reject, bounced), `neutral` (`default`, delegate; the kind of a port that gives none), `warning` (a timeout), `error` (`error`). The kinds are `PortKindItems` (`PortKind`, FQN `leyyo.flow.engine.PortKind`) and the kinds of connectors `ConnectorKindItems` (`ConnectorKind`, `leyyo.flow.engine.ConnectorKind`), both with English texts in the package. `color` is a hint for that port only. When a connector is attached, everything is checked and a problem is `leyyo.flow.engine.invalid-connector` with the `connector`, the `problem`, a `hint` and a `fix` in its params: an FQN that is not dotted lowercase segments ending in a PascalCase name, a version that is not a whole number from 1, an unknown kind, a trigger without `listen` or with `execute`, another kind without `execute` or with `listen`, and a port whose name is not kebab-case, is `default` or `error`, is given twice, or has an unknown kind.',
    examples: [
      {
        id: 'engine-invalid',
        title: 'Specs the pool refuses',
        intro: 'Each spec breaks one rule; the problem says which.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { ConnectorKindItems, flowConnectors, PortKindItems, type ConnectorSpec } from '@leyyo/flow-engine';

const FQN = defineNamespace('velo.notify');
${problemOf()}

const sendSms: ConnectorSpec = {
  fqn: FQN.of('SendSms'),
  version: 1,
  kind: 'action',
  ports: [{ name: 'undelivered', kind: 'negative' }],
  sideEffects: true,
  execute: () => ({}),
};
const attempt = (change: Partial<ConnectorSpec>) => problemOf(() => flowConnectors.attach({ ...sendSms, ...change } as ConnectorSpec));
const listen = async () => async () => undefined;

out('the kinds', { connectors: ConnectorKindItems, ports: PortKindItems });
out('not an FQN', attempt({ fqn: 'SendSms' }));
out('version 0', attempt({ version: 0 }));
out('an unknown kind', attempt({ kind: 'robot' as never }));
out('a trigger without listen', attempt({ kind: 'trigger' }));
out('a trigger with listen and execute', attempt({ kind: 'trigger', listen }));
out('an action that listens too', attempt({ listen }));
out('a port named error', attempt({ ports: [{ name: 'error' }] }));
out('a port twice', attempt({ ports: [{ name: 'late' }, { name: 'late' }] }));
out('a port in camelCase', attempt({ ports: [{ name: 'notDelivered' }] }));
out('a port of an unknown kind', attempt({ ports: [{ name: 'late', kind: 'purple' as never }] }));
out('the spec as it is', attempt({}));`,
      },
    ],
    nest: 'Node-RED numbers the outputs of a node (`outputs: 2`) and names them only in its editor; nothing checks them when the node is registered.',
  },
  {
    id: 'triggers',
    level: 'expert',
    principles: ['inversion-of-control'],
    label: 'Triggers: connectors that start runs',
    summary:
      'A `trigger` starts runs instead of running in one: an order placed in the shop, a webhook, a message on a topic. It has no `execute` but `listen(ctx)` (`ListenContext`): `ctx.secrets` holds the values of the secrets it names, `ctx.emit(output)` starts a run with its output, and `listen` answers a function that stops listening, so a connection it keeps open is closed with the application. Its ports are `default` only. In a blueprint a trigger is a start node: no edge may enter it, and when the run starts there it answers with the run’s `input`, so the next nodes read the event as `{{node-1.orderId}}`. The engine keeps the trigger and describes it; it does not call `listen` yet: starting and stopping the triggers with the lifecycle of `@leyyo/core` is still to come, so today the application calls it at start and gives an `emit` that calls `flowEngine.start(blueprint, { input: output })`, as below. `execute` of a trigger is `leyyo.flow.engine.not-executable`.',
    examples: [
      {
        id: 'engine-trigger',
        title: 'Orders placed in the shop start runs',
        intro:
          'The trigger listens to the shop’s own events; what it emits starts a run of the order flow.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine, type ConnectorSpec } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const ORDERS = defineNamespace('velo.orders');
const placedHandlers = new Set<(order: { orderId: string }) => void>(); // the shop's own events
const packed: string[] = [];

const orderPlaced: ConnectorSpec<unknown, { orderId: string }> = {
  fqn: ORDERS.of('OrderPlaced'),
  version: 1,
  kind: 'trigger',
  output: { type: 'object', properties: { orderId: { type: 'string' } } },
  sideEffects: false,
  listen: async ({ emit }) => {
    const handler = (order: { orderId: string }) => void emit(order);
    placedHandlers.add(handler);
    return async () => void placedHandlers.delete(handler);
  },
};
flowConnectors.attach(orderPlaced);
flowConnectors.attach({
  fqn: ORDERS.of('PackOrder'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  execute: ({ input }) => {
    packed.push((input as { orderId: string }).orderId);
    return {};
  },
});
const packOrder: BlueprintJson = {
  fqn: ORDERS.of('PackPlacedOrder'),
  version: 1,
  nodes: [
    { id: 'node-1', connector: 'velo.orders.OrderPlaced@1', inputs: {} },
    { id: 'node-2', connector: 'velo.orders.PackOrder@1', inputs: { orderId: '{{node-1.orderId}}' } },
  ],
  edges: [{ id: 'edge-1', source: 'node-1', sourcePort: 'default', target: 'node-2' }],
};

const statuses: string[] = [];
const stop = await flowConnectors.find('velo.orders.OrderPlaced@1')?.listen?.({
  secrets: {},
  emit: async (output) => void statuses.push((await flowEngine.start(packOrder, { input: output })).status),
});
for (const handler of placedHandlers) handler({ orderId: 'R-1042' });
await stop?.();
for (const handler of placedHandlers) handler({ orderId: 'R-1043' });
await new Promise((resolve) => setTimeout(resolve, 10)); // emit runs without being awaited by the shop
out('runs started', statuses);
out('orders packed', packed);
out('its ports', flowConnectors.describe().find((d) => d.kind === 'trigger')?.ports);
out(
  'executed',
  await flowConnectors.execute('velo.orders.OrderPlaced@1', { stepKey: 'run-1:node-1:1' }).catch((e: DeveloperError) => e.code),
);`,
      },
    ],
    nest: 'A Node-RED input node opens its connection in its constructor and closes it on `close`; an n8n trigger node returns `closeFunction` from `trigger()`; both run inside their own runtime.',
  },
  {
    id: 'blueprints',
    level: 'expert',
    principles: ['single-source', 'separation-of-concerns', 'fail-fast'],
    label: 'Blueprints as JSON and their check: @leyyo/flow-types',
    summary:
      'An editor in a browser draws flows and the palette of connectors, and must not load the engine or Node.js to know their shapes. `@leyyo/flow-types` holds them as types only, with no dependencies and no code that runs: `BlueprintJson` is a flow as it is kept, exported and drawn, `fqn`, `version`, an optional `label`, `nodes` and `edges`; a `NodeJson` has an `id` kept for good (`node-3`: edges, samples and runs name it), its `connector` as `fqn@version`, its `inputs` (strings may hold references), its own `ports` (for a connector with `dynamicPorts`), a `label` and a `position` that only the editor reads; an `EdgeJson` leaves a `source` node by its `sourcePort` and enters a `target`. A published version of a blueprint never changes. `ConnectorDescriptorJson` is what `describe()` gives, with `PortJson`, `ConnectorLookJson`, `ConnectorDefaultsJson`, `JsonSchemaObject` and `LocalText`. The kinds are plain strings there; their lists, `ConnectorKindItems` and `PortKindItems`, live in the engine, so the types package needs nothing at run time and the editor and the engine are checked by the compiler against the same JSON. `flowEngine.check(blueprint)` checks one against the pool, as `start` does before anything runs, and stops at the first problem with the developer error `leyyo.flow.engine.invalid-blueprint` (the `flow`, the `problem`, a `hint` and a `fix` in its params): a node id given twice, a node naming a connector that is not attached, a node whose connector’s `check` refuses its inputs, node ports on a connector without `dynamicPorts` or with a name that is not new kebab-case of a known kind, an edge leaving by a port its node does not have or entering a node that is not there, an edge entering a trigger, and no node free of entering edges, so nothing starts. `check(inputs)` of a `ConnectorSpec` gets a node’s inputs as the blueprint gives them, references not filled yet, and answers the problem as a phrase (`has no device`, which the check writes after the node: `the node node-4 has no device`) or `undefined`: it refuses what is wrong in every run (a missing list, an unknown operator) when the flow is saved, and leaves a value that only a reference gives to the run. Every logic node has one; a connector without it is checked by its input DTO when a step runs.',
    examples: [
      {
        id: 'engine-blueprint',
        title: 'The order confirmation of the shop, checked against the pool',
        intro:
          'An email to the customer, an SMS when it bounces; each change of the blueprint breaks one rule, and the check names it.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const NOTIFY = defineNamespace('velo.notify');
const ORDERS = defineNamespace('velo.orders');
flowConnectors.attach({ fqn: ORDERS.of('OrderPlaced'), version: 1, kind: 'trigger', sideEffects: false, listen: async () => async () => undefined });
flowConnectors.attach({ fqn: NOTIFY.of('SendEmail'), version: 1, kind: 'action', ports: [{ name: 'bounced', kind: 'negative' }], sideEffects: true, execute: () => ({}) });

const confirmOrder: BlueprintJson = {
  fqn: ORDERS.of('ConfirmOrder'),
  version: 1,
  label: { en: 'Confirm an order' },
  nodes: [
    { id: 'node-1', connector: 'velo.orders.OrderPlaced@1', inputs: {} },
    { id: 'node-2', connector: 'velo.notify.SendEmail@1', inputs: { to: '{{node-1.email}}', subject: 'Your order' }, position: { x: 240, y: 0 } },
    { id: 'node-3', connector: 'velo.notify.SendSms@1', inputs: { text: 'Your order is confirmed' } },
  ],
  edges: [
    { id: 'edge-1', source: 'node-1', sourcePort: 'default', target: 'node-2' },
    { id: 'edge-2', source: 'node-2', sourcePort: 'bounced', target: 'node-3' },
  ],
};
const checkOf = (blueprint: BlueprintJson) => {
  try {
    flowEngine.check(blueprint);
    return 'valid';
  } catch (e) {
    return e instanceof DeveloperError ? { code: e.code, problem: (e.params as { problem?: string }).problem } : String(e);
  }
};
const [n1, n2, n3] = confirmOrder.nodes;
const [e1, e2] = confirmOrder.edges;

out('before the SMS connector is attached', checkOf(confirmOrder));
flowConnectors.attach({ fqn: NOTIFY.of('SendSms'), version: 1, kind: 'action', sideEffects: true, execute: () => ({}) });
out('after', checkOf(confirmOrder));
out('a port the email connector lacks', checkOf({ ...confirmOrder, edges: [e1!, { ...e2!, sourcePort: 'opened' }] }));
out('an edge to no node', checkOf({ ...confirmOrder, edges: [e1!, { ...e2!, target: 'node-9' }] }));
out('a node id twice', checkOf({ ...confirmOrder, nodes: [n1!, n2!, { ...n3!, id: 'node-2' }] }));
out('an edge into the trigger', checkOf({ ...confirmOrder, edges: [e1!, e2!, { id: 'edge-3', source: 'node-3', sourcePort: 'default', target: 'node-1' }] }));
out('ports on a node whose connector takes none', checkOf({ ...confirmOrder, nodes: [n1!, { ...n2!, ports: [{ name: 'opened', kind: 'positive' }] }, n3!] }));
out(
  'no start',
  checkOf({ ...confirmOrder, nodes: [n2!, n3!], edges: [e2!, { id: 'edge-3', source: 'node-3', sourcePort: 'default', target: 'node-2' }] }),
);

flowConnectors.attach({
  fqn: NOTIFY.of('SendPush'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  check: (inputs) => (inputs['device'] === undefined ? 'has no device' : undefined), // a reference counts: it is filled when the step runs
  execute: () => ({}),
});
const push = (inputs: Record<string, unknown>): BlueprintJson => ({
  ...confirmOrder,
  nodes: [...confirmOrder.nodes, { id: 'node-4', connector: 'velo.notify.SendPush@1', inputs }],
  edges: [...confirmOrder.edges, { id: 'edge-3', source: 'node-2', sourcePort: 'default', target: 'node-4' }],
});
out('a push node without its device', checkOf(push({ text: 'Your order is confirmed' })));
out('a push node with a reference to it', checkOf(push({ device: '{{node-1.device}}', text: 'Your order is confirmed' })));`,
      },
    ],
    nest: 'Each embedded tool has its own export format (Node-RED flow JSON, n8n workflow JSON, BPMN XML for Camunda); the front end reads it with types of its own.',
  },
  {
    id: 'logic-nodes',
    level: 'expert',
    principles: ['single-source', 'fail-fast'],
    label: 'Logic nodes: If, Switch, Merge',
    summary:
      "The routing of a flow is done by built-in connectors of the namespace `leyyo.flow.engine`, attached when the package loads, described and drawn like any other (`kind: 'logic'`, no side effects), and kept by a test reset. `If@1` (`dynamicPorts`) takes `branches`, each a `port` of the node with conditions in `all` (every one holds) and `any` (one holds, when given); it leaves by the port of the first branch that holds, else by `default`. A condition is `{ value, op, values }`: the value is mostly a reference (`{{$input.tier}}`), and the operators are those of the filter contract of the lists: `eq`, `gt`, `gte`, `lt`, `lte`, `between` (two values), `in`, `starts`, `ends`, `contains`, `null`, `undefined`, `true`, `false`, `empty-array`, `includes` (the array has all values), `intersects` (it has one of them), each with its `not-` form; comparisons work on two numbers or two strings; any other pair does not hold, so its `not-` form does. `Switch@1` (`dynamicPorts`) takes a `value` and `cases` (`{ port, values }`) and leaves by the first case whose values hold it (strict equality), else by `default`. `Merge@1` joins branches: `mode: 'all'` (the default) waits until every edge entering it arrived, holding the run’s way on (`isHeld`) and counting in its `state`, then goes on once with `{ arrived: [...] }`; `mode: 'any'` goes on with the first arrival (`{ from }`) and stops the branches still on their way to it: the queued and waiting nodes from which the merge can be reached and which it does not lead back to leave the run, a `Delay` or a `Wait` among them included, so a late branch runs no side effect and keeps the run from no end (a later arrival of the same round would only be held). Each logic node has a `check` (see blueprints), so a wrong input that every run would meet, an `If` without a list of branches, a branch without a port, an unknown operator in any branch, a `Switch` without a list of cases, a `Merge` mode other than `all` and `any`, a `While` without a whole `maxIterations` from 1, is refused by `flowEngine.check` and by `start` before anything runs, as `leyyo.flow.engine.invalid-blueprint`. What only a reference gives (the list of a `Foreach`, a `maxIterations` read from the run) is checked when the node runs: a wrong value there is the developer error `leyyo.flow.engine.invalid-logic` with the `node` and the `problem`, which fails the run whatever its edges. `Foreach@1` and `While@1` are loops, `Delay@1` and `Wait@1` waits: the next sections.",
    examples: [
      {
        id: 'engine-logic',
        title: 'Routing the orders of the shop',
        intro:
          'An If sends large and VIP orders elsewhere, a Switch picks a box by size, a Merge packs once both checks are done, another books the first courier that answers; an unknown operator is refused before anything runs.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepOf()}
${buildersOf()}
const flowOf = (name: string, nodes: NodeJson[], edges: EdgeJson[]): BlueprintJson => ({ fqn: SHOP.of(name), version: 1, nodes, edges });
const routeOf = async (blueprint: BlueprintJson, input: unknown) => {
  visited.length = 0;
  const run: FlowRun = await flowEngine.start(blueprint, { input });
  return { status: run.status, visited: [...visited], ...(run.error === undefined ? {} : { error: run.error }) };
};

const route = flowOf(
  'RouteOrder',
  [
    node('route', 'leyyo.flow.engine.If@1', {
      branches: [
        {
          port: 'manager',
          all: [{ value: '{{$input.tier}}', op: 'eq', values: ['vip'] }],
          any: [{ value: '{{$input.country}}', op: 'in', values: ['NL', 'TR'] }],
        },
        { port: 'large', all: [{ value: '{{$input.total}}', op: 'gte', values: [1000] }] },
      ],
    }, [{ name: 'manager', kind: 'positive' }, { name: 'large', kind: 'warning' }]),
    node('to-manager', 'velo.shop.Step@1'),
    node('to-warehouse', 'velo.shop.Step@1'),
    node('to-shop', 'velo.shop.Step@1'),
  ],
  [edge('route', 'manager', 'to-manager'), edge('route', 'large', 'to-warehouse'), edge('route', 'default', 'to-shop')],
);
out('If: a VIP from Türkiye', await routeOf(route, { tier: 'vip', country: 'TR', total: 50 }));
out('If: a VIP from Germany, a large order', await routeOf(route, { tier: 'vip', country: 'DE', total: 1500 }));
out('If: neither', await routeOf(route, { tier: 'basic', country: 'NL', total: 20 }));

const box = flowOf(
  'PickBox',
  [
    node('size', 'leyyo.flow.engine.Switch@1', { value: '{{$input.size}}', cases: [{ port: 'small', values: ['xs', 's'] }, { port: 'big', values: ['l', 'xl'] }] }, [
      { name: 'small', kind: 'neutral' },
      { name: 'big', kind: 'neutral' },
    ]),
    node('small-box', 'velo.shop.Step@1'),
    node('big-box', 'velo.shop.Step@1'),
    node('ask', 'velo.shop.Step@1'),
  ],
  [edge('size', 'small', 'small-box'), edge('size', 'big', 'big-box'), edge('size', 'default', 'ask')],
);
out('Switch: xl', await routeOf(box, { size: 'xl' }));
out('Switch: m', await routeOf(box, { size: 'm' }));

const pack = flowOf(
  'PackWhenReady',
  [node('start', 'velo.shop.Step@1'), node('check-stock', 'velo.shop.Step@1'), node('check-payment', 'velo.shop.Step@1'), node('join', 'leyyo.flow.engine.Merge@1', { mode: 'all' }), node('pack', 'velo.shop.Step@1')],
  [edge('start', 'default', 'check-stock'), edge('start', 'default', 'check-payment'), edge('check-stock', 'default', 'join'), edge('check-payment', 'default', 'join'), edge('join', 'default', 'pack')],
);
visited.length = 0;
const packed = await flowEngine.start(pack, {});
out('Merge all', { visited, join: packed.outputs['join'], visits: packed.visits });

visited.length = 0;
const couriers = flowOf(
  'BookCourier',
  [node('start', 'velo.shop.Step@1'), node('slow-courier', 'leyyo.flow.engine.Delay@1', { delayMs: 3_600_000 }), node('fast-courier', 'velo.shop.Step@1'), node('first', 'leyyo.flow.engine.Merge@1', { mode: 'any' }), node('book', 'velo.shop.Step@1')],
  [edge('start', 'default', 'slow-courier'), edge('start', 'default', 'fast-courier'), edge('slow-courier', 'default', 'first'), edge('fast-courier', 'default', 'first'), edge('first', 'default', 'book')],
);
const booked = await flowEngine.start(couriers, {});
out('Merge any: the slow courier stopped, its wait too', { status: booked.status, visited, first: booked.outputs['first'], waits: booked.waits });

const near = flowOf(
  'Near',
  [
    node('route', 'leyyo.flow.engine.If@1', { branches: [{ port: 'here', all: [{ value: 1, op: 'eq', values: [1] }] }, { port: 'close', all: [{ value: 1, op: 'near', values: [2] }] }] }, [
      { name: 'here', kind: 'neutral' },
      { name: 'close', kind: 'neutral' },
    ]),
  ],
  [],
);
const checkOf = (blueprint: BlueprintJson) => {
  try {
    flowEngine.check(blueprint);
    return 'valid';
  } catch (e) {
    return e instanceof DeveloperError ? { code: e.code, problem: (e.params as { problem?: string }).problem } : String(e);
  }
};
out('an unknown operator in the second branch', checkOf(near));
out(
  'the logic nodes',
  flowConnectors.describe().filter((d) => d.kind === 'logic').map((d) => ({ connector: d.fqn + '@' + String(d.version), dynamicPorts: d.dynamicPorts, ports: d.ports.map((p) => p.name), input: d.input })),
);`,
      },
    ],
    nest: 'n8n has IF, Switch and Merge nodes with their own condition editor; Camunda has BPMN gateways with FEEL expressions; neither shares the filter operators of the service’s own lists.',
  },
  {
    id: 'loops',
    level: 'expert',
    principles: ['fail-fast', 'timeouts'],
    label: 'Loops: Foreach and While',
    summary:
      'A loop is a cycle in the blueprint: the loop node leaves by a port into its body, and the last node of the body leads back to it, so the body is plain nodes that an editor draws like any other. `Foreach@1` takes `items` (mostly a reference, `{{$input.parts}}`), reads the list when a round starts and keeps it with the next index in its `state`; it leaves by `each` with `{ item, index }` for every item, one after the other (the body reads `{{parts.item}}`), then by `done` (`positive`) with `{ count }`, and forgets the round, so a later visit starts a new one. `While@1` takes conditions in `all` and `any`, the same as a branch of an `If`, read again on every visit, so they mostly name an output of the body (`{{ask.hasPart}}`), and `maxIterations`, a whole number from 1 that is required: it leaves by `loop` with `{ iteration }` while the conditions hold, by `done` with `{ iterations }` once they do not, and by `limit` (`warning`) with `{ iterations }` when they still hold after `maxIterations` turns, so a loop that would never end takes a way the flow chose instead of running to the step limit. Every visit of a node is a step of its own with its own key (`{run}:{node}:{visit}`), so each turn of the body calls its service with a new key, and the run counts it towards `maxSteps`. The check of a blueprint refuses a `Foreach` without `items` and a `While` whose `maxIterations` is not a whole number from 1 (a reference passes, the run checks its value); at run time a `Foreach` whose `items` is not a list, or a `maxIterations` read as no whole number from 1, is `leyyo.flow.engine.invalid-logic`, which fails the run. A `While` without conditions holds every time and so ends by `limit`.',
    examples: [
      {
        id: 'engine-loops',
        title: 'The workshop checks the parts of an order and asks suppliers',
        intro:
          'A Foreach checks each part, a While asks suppliers until one has the part, giving up after a limit; a list that is not there fails the run.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const WORKSHOP = defineNamespace('velo.workshop');
const visited: string[] = [];
const keys: string[] = []; // the step keys the supplier got, without the run id
let tries = 0;
flowConnectors.attach({
  fqn: WORKSHOP.of('Note'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: ({ input }) => {
    visited.push((input as { text: string }).text);
    return {};
  },
});
flowConnectors.attach({
  fqn: WORKSHOP.of('AskSupplier'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  execute: ({ stepKey }) => {
    tries++;
    keys.push(stepKey.split(':').slice(1).join(':'));
    visited.push('ask supplier ' + String(tries));
    return { output: { hasPart: tries >= 3 } };
  },
});

${buildersOf()}
const note = (id: string, text: string = id): NodeJson => node(id, 'velo.workshop.Note@1', { text });
const flowOf = (name: string, nodes: NodeJson[], edges: EdgeJson[]): BlueprintJson => ({ fqn: WORKSHOP.of(name), version: 1, nodes, edges });

const checkParts = flowOf(
  'CheckParts',
  [note('start'), node('parts', 'leyyo.flow.engine.Foreach@1', { items: '{{$input.parts}}' }), note('check', 'check {{parts.item}} #{{parts.index}}'), note('pack')],
  [edge('start', 'default', 'parts'), edge('parts', 'each', 'check'), edge('check', 'default', 'parts'), edge('parts', 'done', 'pack')],
);
const checked = await flowEngine.start(checkParts, { input: { parts: ['chain', 'brake', 'tyre'] } });
out('Foreach', { status: checked.status, visited: [...visited], parts: checked.outputs['parts'], visits: checked.visits });

const findPart = (maxIterations: number) =>
  flowOf(
    'FindPart',
    [
      note('start'),
      node('until-found', 'leyyo.flow.engine.While@1', { all: [{ value: '{{ask.hasPart}}', op: 'not-true' }], maxIterations }),
      node('ask', 'velo.workshop.AskSupplier@1'),
      note('order'),
      note('give-up'),
    ],
    [edge('start', 'default', 'until-found'), edge('until-found', 'loop', 'ask'), edge('ask', 'default', 'until-found'), edge('until-found', 'done', 'order'), edge('until-found', 'limit', 'give-up')],
  );
visited.length = 0;
const found = await flowEngine.start(findPart(5));
out('While: found on the third try', { visited: [...visited], loop: found.outputs['until-found'], keys: [...keys] });
visited.length = 0;
tries = 0;
const gaveUp = await flowEngine.start(findPart(2));
out('While: the limit after two turns', { visited: [...visited], loop: gaveUp.outputs['until-found'] });

visited.length = 0;
const noList = await flowEngine.start(checkParts, { input: { order: 'R-1042' } });
out('Foreach without a list', { status: noList.status, visited: [...visited], error: noList.error });`,
      },
    ],
    nest: 'n8n runs a node once per item of its input and has a Loop Over Items node; Node-RED splits a message and joins it again; Camunda has multi-instance activities and loops on a task, with FEEL conditions.',
  },
  {
    id: 'waits',
    level: 'expert',
    principles: ['separation-of-concerns', 'timeouts'],
    label: 'Waits, signals and wake: Delay and Wait',
    summary:
      'A step may answer a `wait` (`StepWait`): a time (`delayMs`), a signal with a correlation key (`signal: { name, key }`), or both, and the port of each (`onTime`, `onSignal`, `default` when missing). The run keeps it in `waits` (`WaitEntry`: the node, the node it came from, `until` in ISO 8601 UTC, the signal and both ports), asks the attached delayer to wake it at `until` (`schedule(runId, until)` of a `FlowDelayer`), and goes on with its other branches; once only waits are left it is `waiting`, without an owner or a lease. Two logic nodes wait: `Delay@1` takes `delayMs` (0 or more) and then leaves by `default`; `Wait@1` takes a `signal` name and a `key` (a string or a number, mostly a reference such as `{{$input.orderId}}`) and an optional `timeoutMs`, leaves by `default` with the data of the signal, or by `timeout` (`warning`) when the time passed first. `flowEngine.signal(name, key, data)` finds the runs waiting for that name and key (the run store’s `findWaiting`), ends their waits with `data` as the node’s output, drives them on, and answers how many runs went on; a signal nobody waits for answers 0 and is not kept, so it must come after the wait began. `flowEngine.wake(runId, now)` is what the delayer calls, with the time the wake was scheduled for: it ends the waits whose `until` is at or before `now` (the current time when left out) and drives the run on; a wake before the time leaves the run as it is, so a delayer may call it early or twice. A run that fails while one of its branches waits is over: it drops its waits, so a signal or a wake that comes later finds nothing and the run stays `failed`. Without an attached delayer the engine wakes runs with `timerDelayer`, timers of its own process, which are lost when it stops; a service whose waits are longer than a deploy attaches one that survives restarts (next section).',
    examples: [
      {
        id: 'engine-waits',
        title: 'The shop waits for a bank transfer',
        intro:
          'The order is shipped when the payment signal comes, the customer is reminded when three days pass first, and the thank-you mail goes out meanwhile; an order whose card check fails while it waits is over. The delayer here only records what it is asked.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepOf()}
${buildersOf()}
const asked: { inDays: number }[] = []; // what the delayer was asked
flowEngine.use({
  delayer: {
    schedule: async (_runId, at) => void asked.push({ inDays: Math.round((Date.parse(at) - Date.now()) / DAY) }),
  },
});

const awaitPayment: BlueprintJson = {
  fqn: SHOP.of('AwaitPayment'),
  version: 1,
  nodes: [
    node('placed', 'velo.shop.Step@1'),
    node('paid', 'leyyo.flow.engine.Wait@1', { signal: 'order-paid', key: '{{$input.orderId}}', timeoutMs: 3 * DAY }),
    node('thank', 'velo.shop.Step@1'),
    node('ship', 'velo.shop.Step@1'),
    node('remind', 'velo.shop.Step@1'),
  ],
  edges: [edge('placed', 'default', 'paid'), edge('placed', 'default', 'thank'), edge('paid', 'default', 'ship'), edge('paid', 'timeout', 'remind')],
};
const waitsOf = (run: FlowRun | undefined) => run?.waits.map(({ until, ...wait }) => ({ ...wait, hasUntil: until !== undefined }));

const paid = await flowEngine.start(awaitPayment, { input: { orderId: 'R-1042' } });
out('started', { status: paid.status, visited: [...visited], waits: waitsOf(paid), owner: paid.owner ?? null, asked });
out('a signal for another order', await flowEngine.signal('order-paid', 'R-9999', { amount: 950 }));
out('the signal of this order', await flowEngine.signal('order-paid', 'R-1042', { amount: 950 }));
const shipped = await flowEngine.find(paid.id);
out('after the signal', { status: shipped?.status, visited: [...visited], paidOutput: shipped?.outputs['paid'], waits: waitsOf(shipped) });

visited.length = 0;
const unpaid = await flowEngine.start(awaitPayment, { input: { orderId: 'R-1043' } });
out('woken after one hour', (await flowEngine.wake(unpaid.id, new Date(Date.now() + DAY / 24)))?.status);
const reminded = await flowEngine.wake(unpaid.id, new Date(Date.now() + 4 * DAY));
out('woken after four days', { status: reminded?.status, visited: [...visited] });
out('the payment comes too late', await flowEngine.signal('order-paid', 'R-1043'));

flowConnectors.attach({
  fqn: SHOP.of('CheckCard'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: () => {
    throw new ConflictError('The card is blocked');
  },
});
const checked: BlueprintJson = {
  ...awaitPayment,
  fqn: SHOP.of('AwaitCheckedPayment'),
  nodes: [...awaitPayment.nodes, node('check-card', 'velo.shop.CheckCard@1')],
  edges: [...awaitPayment.edges, edge('placed', 'default', 'check-card')],
};
const blocked = await flowEngine.start(checked, { input: { orderId: 'R-1044' } });
out('the card check fails while the payment is awaited', { status: blocked.status, error: blocked.error?.name, waits: blocked.waits, queue: blocked.queue });
out('its payment signal', await flowEngine.signal('order-paid', 'R-1044'));
out('read again', (await flowEngine.find(blocked.id))?.status);`,
      },
    ],
    nest: 'Temporal waits with `workflow.sleep` and `condition` on its own server; n8n has a Wait node that resumes by a webhook or a time and keeps the execution in its own database; Camunda has message catch events with correlation keys.',
  },
  {
    id: 'delayer',
    level: 'expert',
    principles: ['inversion-of-control', 'solid-d'],
    label: 'The delayer: timerDelayer and delayedDelayer',
    summary:
      "A delayer wakes something at a time; the contract is `FlowDelayer` of `@leyyo/flow`, shared by every kind of flow run, with one method, `schedule(target, at)`, and one promise: the wake of `target` is called with `at` (ISO 8601, UTC) at that time or a little after, also when the process that asked has stopped. The wake judges by `at`, the time the wake was meant for, never by its own clock, so a job that runs late still ends exactly the waits it was made for, and one that runs early ends none. The engine schedules after the run was written with its wait, once per wait with a time, and never cancels: a wait ended by its signal leaves the wake behind, which then finds nothing due. `timerDelayer(wake)` of `@leyyo/flow` keeps the promise inside one process: a timer per wake, not holding the process open, lost on a restart; it is what the engine uses until another is attached, enough for tests and for waits shorter than a deploy. `delayedDelayer(name, wake)` of `@leyyo/flow-entity` keeps it across restarts and pods with delayed jobs of `@leyyo/delayed`: each `schedule` is a job (`leyyo.flow.entity.FlowWakeJob`) due at `at` and keyed by the delayer, the target and the time, so a step tried twice schedules one job, and a job runs once across pods. The job finds the wake by the delayer’s `name` on the pod that picks it, so every process that runs delayed jobs makes the delayer with the same name at start: a job whose delayer this process never made fails with the developer error `leyyo.flow.entity.unknown-delayer` (with `delayer`, `problem`, `hint` and `fix` in its params), and the job is tried again like any failed delayed job (`DelayedSettings.maxAttempts`, 10), then parked: a wake picked by a pod that lacks the delayer is tried again later, by whichever pod picks it then. For the engine: `flowEngine.use({ delayer: delayedDelayer('leyyo.flow.engine', (id, at) => flowEngine.wake(id, new Date(at))) })`. The store of the delayed jobs is attached by the application (`delayedJobs.use(...)`): a SQL or document store in production, below the memory store of `@leyyo/delayed/testing`, with the time moved by `delayedJobs.runDue(at)`.",
    examples: [
      {
        id: 'engine-delayer',
        title: 'A reminder one day later, woken by a delayed job',
        intro: 'The delay of the flow is a delayed job; a round before the time runs nothing.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { delayedDelayer } from '@leyyo/flow-entity';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepOf()}
${buildersOf()}

delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
flowEngine.use({ delayer: delayedDelayer('leyyo.flow.engine', (id, at) => flowEngine.wake(id, new Date(at))) });

const run = await flowEngine.start({
  fqn: SHOP.of('RemindTomorrow'),
  version: 1,
  nodes: [node('placed', 'velo.shop.Step@1'), node('pause', 'leyyo.flow.engine.Delay@1', { delayMs: DAY }), node('remind', 'velo.shop.Step@1')],
  edges: [edge('placed', 'default', 'pause'), edge('pause', 'default', 'remind')],
});
out('started', { status: run.status, visited: [...visited] });
out('a round in one hour', await delayedJobs.runDue(new Date(Date.now() + DAY / 24)));
out('a round in one day', await delayedJobs.runDue(new Date(Date.now() + DAY + 1000)));
await new Promise((resolve) => setTimeout(resolve, 20)); // the job wakes the run
out('the run', { status: (await flowEngine.find(run.id))?.status, visited });`,
      },
    ],
    nest: 'Temporal keeps its timers on its own server; with BullMQ a NestJS service adds a delayed job by hand and resumes its own state when it runs.',
  },
  {
    id: 'recovery',
    level: 'expert',
    principles: ['graceful-degradation', 'separation-of-concerns'],
    label: 'Leases, recovery and the stores',
    summary:
      'A process that drives a run holds it: the run names its `owner` and holds a lease until `leaseUntil`, renewed with every step, `leaseMs` long (60000 by default, longer than any step; `flowEngine.configure({ leaseMs })`). A run that waits or ended has neither. When a pod dies in the middle of a run, the run stays `running` with a lease that ends; `flowEngine.recover(now)` finds such runs (the run store’s `findStale`), takes each over by writing it with its own lease, and drives it on from its queue of nodes (with a `FlowQueue` attached it hands the run to that queue instead), answering how many it took. In an application `FlowHost` of `@leyyo/flow` calls it at start and then every few seconds (next section); a test or a script calls it itself, as below. Every write goes through the run’s `revision`: `RunStore.update(run)` replaces the stored run only when it still has that revision and gives back the copy with the next one; another write that came first is `RunChangedError` (409, FQN `leyyo.flow.engine.RunChangedError`), and the process that lost stops driving the run, so two pods never drive one. A `RunStore` keeps runs (`insert`, `find`, `update`, `findWaiting(signal)`, `findStale(now)`); a `BlueprintStore` keeps blueprints by `fqn@version` (`save`, `find`), so a run that is woken, signalled or taken over finds the version it started with. `memoryRunStore()` and `memoryBlueprintStore()` keep them in the memory of one process, each call a new store: for tests and flows that need not survive a restart; `entityRunStore()` and `entityBlueprintStore()` of `@leyyo/flow-entity` keep them in the service’s own database (next section), and an application may attach a store of its own that keeps these promises.',
    examples: [
      {
        id: 'engine-recovery',
        title: 'A run left by a pod that died',
        intro:
          'The run was written after its first step, then its pod stopped; recover finishes it once. A write of an old revision is refused.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, toErrorResult } from '@leyyo/core';
import { flowConnectors, flowEngine, memoryBlueprintStore, memoryRunStore, RunChangedError, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepOf()}
${buildersOf()}
const runs = memoryRunStore();
const blueprints = memoryBlueprintStore();
flowEngine.use({ runs, blueprints });
flowEngine.configure({ leaseMs: 30_000 });

const ship: BlueprintJson = { fqn: SHOP.of('ShipOrder'), version: 1, nodes: [node('pick', 'velo.shop.Step@1'), node('pack', 'velo.shop.Step@1')], edges: [edge('pick', 'default', 'pack')] };
await blueprints.save(ship);
const stuck: FlowRun = {
  id: 'run-41',
  flow: 'velo.shop.ShipOrder@1',
  status: 'running',
  input: null,
  ctx: {},
  settings: {},
  outputs: { pick: { done: 'pick' } },
  queue: [{ node: 'pack', from: 'pick' }],
  waits: [],
  states: {},
  visits: { pick: 1 },
  steps: 1,
  owner: 'pod-7f9c', // the pod that died
  leaseUntil: new Date(Date.now() - 1000).toISOString(),
  startedAt: new Date(Date.now() - 120_000).toISOString(),
  revision: 3,
};
await runs.insert(stuck);
out('nothing is stale an hour ago', await flowEngine.recover(new Date(Date.now() - 3_600_000)));
out('taken over', await flowEngine.recover());
const done = await runs.find('run-41');
out('the run', { status: done?.status, visited, steps: done?.steps, owner: done?.owner ?? null, revision: done?.revision });
out('again', await flowEngine.recover());

const copy = (await runs.find('run-41'))!;
await runs.update({ ...copy, settings: { note: 'first' } });
try {
  await runs.update({ ...copy, settings: { note: 'second' } });
} catch (e) {
  const result = toErrorResult(e);
  out('a second write of the same revision', { isRunChanged: e instanceof RunChangedError, ...(result.ok ? {} : { status: result.status, name: result.body.name, message: result.body.message }) });
}`,
      },
    ],
    nest: 'Temporal replays a workflow from its event history on another worker; BullMQ moves a job whose lock expired back to waiting. Both live outside the service’s own database.',
  },
  {
    id: 'application',
    level: 'expert',
    principles: ['graceful-degradation', 'inversion-of-control'],
    label: 'The engine in an application: FlowHost and the stores on entities',
    summary:
      'A service that runs flows on several pods attaches three parts at start and lists one host. The stores on entities: `entityRunStore(storage?)` and `entityBlueprintStore(storage?)` of `@leyyo/flow-entity` keep the runs and the blueprints as records of `@leyyo/entity`, in the entity store the service has (`EntityFlowStorage`: `store`, `main` when missing; `runs`, collection `flow_runs`; `blueprints`, collection `flow_blueprints`). A run is one `FlowRunRecord`: its id, `flow`, the run as the engine writes it (`run`) and three filterable fields that its queries read, `status`, `leaseUntil` and `signals` (each wait’s signal as `[name, key]` in JSON), so `signal` finds the waiting runs (`running` or `waiting`) and the recovery the stale ones (`running`, lease ended) by a query, page by page, never by reading every run. A write goes with the record’s revision, and one of an old revision is `RunChangedError`, so two pods never both write a step. A blueprint is a `FlowBlueprintRecord` by its reference (`fqn@version`), kept as it was saved first: saving a published version again changes nothing, so a run on any pod reads the version it started with. Both records are the platform’s own (`leyyoOwned`), with no soft delete. The delayer: `delayedDelayer` (see the delayer), so a wait survives a deploy and wakes on one pod. The host: `FlowHost` of `@leyyo/flow` joins the lifecycle when the package is imported (an `@Injectable` with `@OnReady` and `@OnDrain`): from the ready stage to the drain it runs a recovery round at start and one every `FlowSettings.intervalMs` (10000; a setting, so it changes while the service runs: `{ "leyyo.flow.FlowSettings": { "intervalMs": 5000 } }`), and the drain waits for the running round. A round asks each recovery registered with `flowRecoveries` and sums what they took over; the engine registers its own, `leyyo.flow.engine` (`flowEngine.recover`), when it loads, and `@leyyo/flow-saga` registers `leyyo.flow.saga` (`sagas.recover`), so one loop and one setting take over every kind of run whose pod died. `flowRecoveries.register(name, recovery)` takes a `Recovery`, `(now) => Promise<number>`, once per name (a second is the developer error `leyyo.flow.duplicate-recovery`); `runAll(now?)` runs every one, and one that throws is logged and the others still run. Without a queue, the pod that starts, signals, wakes or recovers a run drives it; with one, any pod does (next section).',
    examples: [
      {
        id: 'engine-application',
        title: 'The shop’s payment flow on entities, taken over by the host',
        intro:
          'The run waits in an entity record and its signal finds it by a query; a run left by a pod that died is finished by the host’s next round; a second recovery under the engine’s name is refused.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { memoryDelayedStore } from '@leyyo/delayed/testing';
import { EntityStoreHost, entityStores } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { FlowHost, flowRecoveries } from '@leyyo/flow';
import { delayedDelayer, entityBlueprintStore, entityRunStore } from '@leyyo/flow-entity';
import { flowConnectors, flowEngine, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test';

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepOf()}
${buildersOf()}

const runs = entityRunStore(); // collection flow_runs of the store main
const blueprints = entityBlueprintStore(); // collection flow_blueprints
const app = await testKit.app({
  classes: [EntityStoreHost, FlowHost],
  settings: { 'leyyo.flow.FlowSettings': { intervalMs: 50 } },
  setup: () => {
    MemoryEntityStore.create().attach(); // main.ts: an entity store on the service's database
    delayedJobs.use(memoryDelayedStore()); // main.ts: delayedJobs.use(sqlDelayedStore('main'))
    flowEngine.use({ runs, blueprints, delayer: delayedDelayer('leyyo.flow.engine', (id, at) => flowEngine.wake(id, new Date(at))) });
  },
});

const awaitPayment: BlueprintJson = {
  fqn: SHOP.of('AwaitPayment'),
  version: 1,
  nodes: [node('placed', 'velo.shop.Step@1'), node('paid', 'leyyo.flow.engine.Wait@1', { signal: 'order-paid', key: '{{$input.orderId}}', timeoutMs: 3 * DAY }), node('ship', 'velo.shop.Step@1')],
  edges: [edge('placed', 'default', 'paid'), edge('paid', 'default', 'ship')],
};
const run = await flowEngine.start(awaitPayment, { input: { orderId: 'R-1042' } });
const records = await entityStores.get().collection('flow_runs').find({ isConsistent: true });
const record = records.map((r) => r.value).find((v) => v['id'] === run.id);
out('the record of the run', { flow: record?.['flow'], status: record?.['status'], signals: record?.['signals'], hasLease: record?.['leaseUntil'] !== undefined });
out('the signal finds it by a query', await flowEngine.signal('order-paid', 'R-1042', { amount: 950 }));
out('after the signal', { status: (await runs.find(run.id))?.status, visited: [...visited] });
out('the blueprint kept', (await blueprints.find('velo.shop.AwaitPayment@1'))?.nodes.length);

visited.length = 0;
const ship: BlueprintJson = { fqn: SHOP.of('ShipOrder'), version: 1, nodes: [node('pick', 'velo.shop.Step@1'), node('pack', 'velo.shop.Step@1')], edges: [edge('pick', 'default', 'pack')] };
await blueprints.save(ship);
const left: FlowRun = {
  id: 'run-41',
  flow: 'velo.shop.ShipOrder@1',
  status: 'running',
  input: null,
  ctx: {},
  settings: {},
  outputs: { pick: { done: 'pick' } },
  queue: [{ node: 'pack', from: 'pick' }],
  waits: [],
  states: {},
  visits: { pick: 1 },
  steps: 1,
  owner: 'pod-7f9c', // the pod that died
  leaseUntil: new Date(Date.now() - 1000).toISOString(),
  startedAt: new Date(Date.now() - 120_000).toISOString(),
  revision: 1,
};
await runs.insert(left);
await new Promise((resolve) => setTimeout(resolve, 200)); // a round of the host or two
const taken = await runs.find('run-41');
out('the run of the pod that died', { status: taken?.status, visited, owner: taken?.owner ?? null });

try {
  flowRecoveries.register('leyyo.flow.engine', (now) => flowEngine.recover(now));
} catch (e) {
  out('a second recovery of the engine', e instanceof DeveloperError ? { code: e.code, problem: (e.params as { problem?: string }).problem } : String(e));
}
await app.stop();`,
      },
    ],
    nest: 'Temporal needs its own cluster and a database for its history; n8n keeps its executions in its own database; a NestJS service with BullMQ writes its own recovery of stalled jobs around Redis.',
  },
  {
    id: 'queue',
    level: 'expert',
    principles: ['graceful-degradation', 'inversion-of-control'],
    label: 'Runs on every pod: a queue and drive',
    summary:
      'By default the process that starts a run drives it, and so do the one that signals it, the one the delayer wakes and the one that recovers it: a pod with many runs drives them all. `flowEngine.use({ queue })` attaches a `FlowQueue` of `@leyyo/flow`, one method, `push(target)`, which the application backs with the queue it has (`@leyyo/queue`): then `start`, `signal`, `wake` and `recover` write the run and hand its id to the queue instead of driving it, and `start` answers the run `running`, without an owner. The application’s worker calls `flowEngine.drive(runId)` on whichever pod takes the job: it reads the run, takes the lease (`owner`, `leaseUntil`) with a revision write and drives it as before, step by step. A run that is not `running` (it waits, it ended) is answered as it is, and so is a run another live process holds (another owner, a lease not over), so a job delivered twice never drives one run on two pods; the write of the lease decides when two pods try at once, and the one that lost answers the run as stored. A handed-off run gets a lease without an owner: if its job is lost, the lease ends and the recovery of `FlowHost` hands the run to the queue again. The engine knows no queue system, and a target pushed twice may run twice, so `drive` is what keeps it once. One run is driven by one pod at a time; its parallel branches run one after the other there. In tests the queue is an array and the test drives each id; `flowEngine.$testReset()` drops the queue.',
    examples: [
      {
        id: 'engine-queue',
        title: 'The shop’s runs handed to a queue',
        intro:
          'A queue that keeps the ids stands for the application’s queue; the worker’s call is drive. A run held by another pod is left to it, and a lost job is handed out again by the recovery.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine, memoryRunStore } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepOf()}
${buildersOf()}
const pushed: string[] = []; // main.ts: a job of the service's queue, see below
const runs = memoryRunStore();
flowEngine.use({ runs, queue: { push: async (id) => void pushed.push(id) } });
const shortId = (id: string) => (id === pushed[0] ? '{first run}' : id === pushed[1] ? '{second run}' : id);

const ship: BlueprintJson = { fqn: SHOP.of('ShipOrder'), version: 1, nodes: [node('pick', 'velo.shop.Step@1'), node('pack', 'velo.shop.Step@1')], edges: [edge('pick', 'default', 'pack')] };
const run = await flowEngine.start(ship);
out('started', { status: run.status, owner: run.owner ?? null, hasLease: run.leaseUntil !== undefined, pushed: pushed.map(shortId), visited: [...visited] });
const driven = await flowEngine.drive(run.id); // what the worker calls, on any pod
out('driven by the worker', { status: driven?.status, owner: driven?.owner ?? null, visited: [...visited] });
out('the job delivered again', { status: (await flowEngine.drive(run.id))?.status, visited: [...visited] });

const held = await flowEngine.start(ship);
await runs.update({ ...held, owner: 'pod-2b1e', leaseUntil: new Date(Date.now() + 86_400_000).toISOString() }); // another pod took it, still alive
out('a run another pod holds', { owner: (await flowEngine.drive(held.id))?.owner, visited: [...visited] });

pushed.length = 0;
const lost = await flowEngine.start(ship);
pushed.length = 0; // its job was lost
out('a round of the recovery after the lease', { taken: await flowEngine.recover(new Date(Date.now() + 120_000)), pushedAgain: pushed.length === 1 && pushed[0] === lost.id });`,
      },
      {
        id: 'engine-queue-worker',
        title: 'The queue and its worker in the service',
        intro: 'The FlowQueue adds a job of the service’s queue; its worker drives the run.',
        kind: 'code',
        code: `import { flowEngine } from '@leyyo/flow-engine';
import { OnJob, queues, Worker } from '@leyyo/queue';

flowEngine.use({
  queue: {
    push: async (id) => {
      await queues.get().add('flows.drive-run', { data: { id } });
    },
  },
});

@Worker()
export class FlowRunWorker {
  @OnJob('flows.drive-run')
  async drive(data: { id: string }): Promise<void> {
    await flowEngine.drive(data.id); // takes the lease; a run held by a live pod is left to it
  }
}`,
        result:
          'Each run is driven on the pod that takes its job; the queue spreads the runs, and the lease of the run keeps a job delivered twice from driving it twice.',
      },
    ],
    nest: 'Temporal spreads workflow tasks over its workers through its own task queues; with BullMQ a NestJS service adds a job per step and keeps the state of the process itself.',
  },
  {
    id: 'retries',
    level: 'expert',
    principles: ['retry-backoff', 'fail-fast'],
    label: 'Retries, step timeouts and the step limit',
    summary:
      'A connector’s `defaults.retry` (`{ times, delayMs, maxDelayMs }` of `ConnectorDefaultsJson`) tries a failed step again in the same process through `retryTool.run` of `@leyyo/util-retry`: `times` tries after the first, the first wait `delayMs` (100 ms when missing) doubled up to `maxDelayMs` (30 s when missing), with full jitter. Only a failure at run time is tried again: a developer error never is, and neither is a refusal of the caller, a 4xx (a `ConflictError`, a `ValidationError`), except 408 and 429; every other error is (a 5xx, an error that is no leyyo error). A step that still fails takes the node’s `error` edge or fails the run. Every try has the same step key, so the service it calls does the work once. The waits are short and held in memory; a wait of minutes belongs to a `Delay` node or a delayed job. `defaults.timeoutMs` bounds each try: a try that has not answered by then fails with `StepTimeoutError` (FQN `leyyo.flow.engine.StepTimeoutError`, 500, `step` and `timeoutMs` in its params), a failure at run time, so it is tried again by the retry like any other and then takes the `error` edge or fails the run. The engine stops waiting, not the work: the slow try may still finish in the background, which is one more reason a connector is idempotent by its step key. A run stops after `maxSteps` steps (1000 by default, `flowEngine.configure({ maxSteps })`), so a loop that never ends fails the run with `RunStepLimitError` (FQN `leyyo.flow.engine.RunStepLimitError`) instead of running for ever.',
    examples: [
      {
        id: 'engine-retries',
        title: 'A card charged on the third try, a declined card, and a loop',
        intro:
          'The payment service is busy twice; a declined card is not tried again; the fraud check is slow once and then answers, another time never in time; a loop of two nodes stops at the limit.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, ServiceUnavailableError } from '@leyyo/core';
import { flowConnectors, flowEngine, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepOf()}
${buildersOf()}
${shownOf()}
let busy = 2;
const tries: string[] = [];
flowConnectors.attach({
  fqn: SHOP.of('ChargeCard'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  defaults: { retry: { times: 3, delayMs: 1, maxDelayMs: 4 } },
  execute: ({ input, stepKey }) => {
    tries.push(stepKey.split(':').slice(1).join(':')); // the node and the visit; the run id left out
    if ((input as { card: string }).card === 'declined') throw new ConflictError('The card was declined');
    if (busy > 0) {
      busy--;
      throw new ServiceUnavailableError('The payment service is busy');
    }
    return { output: { charged: true } };
  },
});
const charge = (card: string): BlueprintJson => ({ fqn: SHOP.of('Charge'), version: 1, nodes: [node('charge', 'velo.shop.ChargeCard@1', { card })], edges: [] });

out('busy twice', { ...shown(await flowEngine.start(charge('ok'))), tries: [...tries] });
tries.length = 0;
out('declined', { ...shown(await flowEngine.start(charge('declined'))), tries: [...tries] });

let slowTries = 0;
flowConnectors.attach({
  fqn: SHOP.of('CheckFraud'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  defaults: { timeoutMs: 50, retry: { times: 1, delayMs: 1 } },
  execute: async ({ input }) => {
    slowTries++;
    const isSlow = (input as { mode: string }).mode === 'hangs' || slowTries === 1;
    if (isSlow) await new Promise((resolve) => setTimeout(resolve, 300));
    return { output: { isFraud: false } };
  },
});
const fraud = (mode: string): BlueprintJson => ({ fqn: SHOP.of('Fraud'), version: 1, nodes: [node('check', 'velo.shop.CheckFraud@1', { mode })], edges: [] });
out('slow once', { ...shown(await flowEngine.start(fraud('slow-once'))), tries: slowTries });
slowTries = 0;
out('never in time', { ...shown(await flowEngine.start(fraud('hangs'))), tries: slowTries });

flowEngine.configure({ maxSteps: 5 });
const loop: BlueprintJson = {
  fqn: SHOP.of('PollForever'),
  version: 1,
  nodes: [node('start', 'velo.shop.Step@1'), node('poll', 'velo.shop.Step@1'), node('again', 'velo.shop.Step@1')],
  edges: [edge('start', 'default', 'poll'), edge('poll', 'default', 'again'), edge('again', 'default', 'poll')],
};
const run: FlowRun = await flowEngine.start(loop);
out('a loop', { ...shown(run), outputs: undefined, visited });`,
      },
    ],
    nest: 'Temporal retries an activity by its retry policy on its own server; n8n has a "Retry on fail" setting per node; Node-RED leaves it to each node.',
  },
  {
    id: 'testing',
    level: 'expert',
    label: 'Testing',
    summary:
      'The pool and the engine are one per process, and a test that attaches a connector would refuse the next test’s `attach` of the same `fqn@version` as a duplicate. `flowConnectors.$testReset()` forgets every connector the test attached and keeps the built-in logic nodes; `flowEngine.$testReset()` gives the engine new memory stores, its own timers (`timerDelayer`), no secrets and the default `maxSteps` and `leaseMs`. Only tests call them, after each test. `flowRecoveries.$testReset()` forgets every recovery, the engine’s own too, which registers only when the package loads: a test of its own recoveries calls it, a test of the engine’s runs does not, or `FlowHost` recovers nothing in the tests after it. A test of the runs on entities attaches `MemoryEntityStore` of `@leyyo/entity/testing` and the memory store of delayed jobs, and moves the time with `delayedJobs.runDue(at)` (`delayedJobs.$testReset()` after each test); `FlowHost` joins a test application by its class (`testKit.app({ classes: [EntityStoreHost, FlowHost] })`) with a short `FlowSettings.intervalMs`. A connector’s work is tested through `execute`, which checks the input and the output as in production; secrets are given in the call, and the connector’s side effect is a fake of the service it calls. A flow is tested by `flowEngine.start` on the memory stores, with a delayer that records what it is asked: the test then calls `wake(runId, now)` with a time ahead and `signal(...)` itself, so nothing waits.',
    examples: [
      {
        id: 'engine-testing',
        title: 'A test of the email connector and of the payment flow',
        intro:
          'The pool and the engine are reset after each test, so each test attaches what it runs.',
        kind: 'code',
        code: `import { afterEach, beforeEach, describe, test } from 'vitest';
import { strict as assert } from 'node:assert';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import { sendEmail } from '../src/connectors/send-email.ts';
import { awaitPayment, attachShopConnectors } from '../src/flows/await-payment.ts';

const DAY = 86_400_000;
const asked: string[] = [];

beforeEach(() => {
  flowEngine.use({ delayer: { schedule: async (runId) => void asked.push(runId) } });
});

afterEach(() => {
  flowConnectors.$testReset();
  flowEngine.$testReset();
  asked.length = 0;
});

describe('send email', () => {
  test('[shop-t12] a bounced address leaves by bounced', async () => {
    flowConnectors.attach(sendEmail);
    const { port } = await flowConnectors.execute('velo.notify.SendEmail@1', {
      input: { to: 'old@gone.example', subject: 'Your order' },
      secrets: { MAIL_API_KEY: 'k-test' },
      stepKey: 'run-1:node-2:1',
    });
    assert.equal(port, 'bounced');
  });
});

describe('await payment', () => {
  test('[shop-t13] an order not paid in three days is reminded', async () => {
    attachShopConnectors();
    const run = await flowEngine.start(awaitPayment, { input: { orderId: 'R-1043' } });
    assert.deepEqual([run.status, asked], ['waiting', [run.id]]);
    const woken = await flowEngine.wake(run.id, new Date(Date.now() + 4 * DAY));
    assert.equal(woken?.status, 'completed');
    assert.ok(woken?.outputs['remind'] !== undefined);
  });
});`,
        result:
          'Each test starts with an empty pool but the logic nodes, and an engine on new memory stores; the payment flow is tested in milliseconds, its three days passed by `wake`.',
      },
    ],
    nest: 'A Node-RED node is tested with `node-red-node-test-helper`, which starts a runtime; an n8n node with mocks of its execute functions; a Temporal workflow with its test environment and time skipping.',
  },
  {
    id: 'not-yet',
    level: 'guru',
    principles: ['separation-of-concerns'],
    label: 'What the engine does not do yet',
    summary:
      'Built: the blueprint and the descriptor as types (`@leyyo/flow-types`); the pool of connectors with their checks of a node’s inputs; the runner of `@leyyo/flow-engine`: the blueprint check, references, the error edge, the run record with its revision and lease, recovery, retries, step timeouts, the step limit, waits, signals and wakes, node ports, and the logic nodes `If`, `Switch`, `Merge` (`any` stops the late branches), `Foreach`, `While`, `Delay` and `Wait`; what the flows share in `@leyyo/flow` (the recovery host `FlowHost`, `flowRecoveries`, the delayer contract and `timerDelayer`, the queue contract); and in `@leyyo/flow-entity` the run and blueprint stores on entities and the delayer on delayed jobs. Built as well: runs handed to the application’s queue (`FlowQueue`, `flowEngine.drive`) and driven on any pod, one pod per run at a time, and the sagas’ recovery in `FlowHost`. Not built: starting and stopping the triggers with the lifecycle of `@leyyo/core` (the application still calls `listen`); a JSON Schema written by hand that checks values; the blueprint store’s `draft`, `published` and `archived`, moved by a machine of `@leyyo/flow-fsm`; flows that call flows (a `flow-call` node, a run of its own, a pinned version, a depth limit); human tasks (a form from a DTO, at least two buttons, each a port); a simulation without side effects (connectors with `sideEffects` answer from samples, time passes at once); transforms (lookups, decision tables with the filter operators of the lists, a safe expression language; code typed into a blueprint is refused, a transform is a connector of the repository); export and import with a preflight check; and the sagas’ waits and deadlines on the delayer of `@leyyo/flow`; the sagas keep their own model, and the engine does not take over their compensation. The application, not leyyo, builds what is drawn and stored: the editor, the inbox of tasks, the attaching of the stores to its databases.',
    examples: [],
    nest: 'Temporal, Camunda and n8n are servers of their own that a NestJS service calls or embeds; leyyo builds the engine as a library on the areas a service already has (entities, delayed jobs, queues, config).',
  },
];

/** The exported names of `@leyyo/flow-engine`, for the first table of the page. */
export const FLOW_ENGINE_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'flowConnectors',
    does: '`attach(spec)`, `find(ref)`, `describe()`, `execute(ref, call)`; `$testReset()` for tests (keeps the logic nodes). Its type is `FlowConnectors`',
  },
  {
    name: 'flowEngine',
    does: '`use(parts)`, `configure(options)`, `check(blueprint)`, `start(blueprint, options?)`, `find(id)`, `signal(name, key, data?)`, `wake(runId, now?)`, `recover(now?)`, `drive(runId)` (what a queue’s worker calls); `$testReset()` for tests. Its type is `FlowEngine`',
  },
  {
    name: 'memoryRunStore',
    does: '`memoryRunStore()`: a new `RunStore` in the memory of one process, the default',
  },
  {
    name: 'memoryBlueprintStore',
    does: '`memoryBlueprintStore()`: a new `BlueprintStore` in memory, the default',
  },
  {
    name: 'ConnectorSpec',
    does: '`fqn`, `version`, `kind`, `input?`, `output?`, `ports?`, `dynamicPorts?`, `secrets?`, `sideEffects`, `defaults?`, `look?`, `check?(inputs)` (the problem of a node’s inputs, for `flowEngine.check`), `execute?`, `listen?`',
  },
  {
    name: 'PortSpec',
    does: '`{ name, kind?, label?, color? }`: a port besides `default` and `error`; kebab-case',
  },
  {
    name: 'ConnectorContext',
    does: 'what `execute` gets: `input` (checked), `secrets` (only its own), `stepKey` and, in a run, `node`',
  },
  {
    name: 'NodeContext',
    does: '`{ id, ports, state, from?, incoming }`: the node a step runs for, its own ports and what it kept',
  },
  {
    name: 'ConnectorResult',
    does: '`{ port?, output?, state?, isHeld?, wait?, cancelUpstream? }`: the port it leaves by (`default` when missing), its output, and for logic nodes what to keep, a hold, a wait, or the late branches to stop',
  },
  {
    name: 'StepResult',
    does: '`{ port, output, state?, isHeld, wait?, cancelUpstream? }`: what `execute` answers, checked',
  },
  {
    name: 'StepWait',
    does: '`{ delayMs?, signal?: { name, key }, onTime?, onSignal? }`: what a waiting step waits for, and its ports',
  },
  {
    name: 'ListenContext',
    does: 'what a trigger’s `listen` gets: `secrets` and `emit(output)`, which starts a run',
  },
  {
    name: 'ConnectorCall',
    does: '`{ input?, secrets?, stepKey, node? }` of `execute`: the secrets are every `$config` value the flow has',
  },
  {
    name: 'FlowRun',
    does: 'a run as the store keeps it: `id`, `flow`, `status`, `input`, `ctx`, `settings`, `outputs`, `queue`, `waits`, `states`, `visits`, `steps`, `error?`, `owner?`, `leaseUntil?`, `startedAt`, `finishedAt?`, `revision`',
  },
  {
    name: 'QueueEntry',
    does: '`{ node, from? }`: a node waiting to run, and the node whose edge led there',
  },
  {
    name: 'WaitEntry',
    does: '`{ node, from?, until?, signal?, onTime, onSignal }`: a node waiting for a time, a signal or both',
  },
  {
    name: 'RunError',
    does: '`{ name, message, node }`: the error that ended a run or that an `error` edge carries; `name` is the FQN of its class',
  },
  {
    name: 'StartOptions',
    does: '`{ input?, ctx?, settings? }`: `$input`, `$ctx` and `$settings` of the references',
  },
  {
    name: 'FlowEngineParts',
    does: '`{ runs?, blueprints?, delayer?, queue?, secrets? }` of `use`; each left out keeps the one it had (memory stores, `timerDelayer`, no queue, no secrets at first); `delayer` and `queue` are a `FlowDelayer` and a `FlowQueue` of `@leyyo/flow`',
  },
  {
    name: 'FlowEngineOptions',
    does: '`{ maxSteps?, leaseMs? }` of `configure`: 1000 steps, 60000 ms by default',
  },
  {
    name: 'RunStore',
    does: '`insert`, `find`, `update` (by revision, else `RunChangedError`), `findWaiting(signal)`, `findStale(now)`',
  },
  {
    name: 'BlueprintStore',
    does: '`save(blueprint)`, `find(ref)`: blueprints by `fqn@version`',
  },
  {
    name: 'RunChangedError',
    does: '409: another write of the run came first (`id`, `revision` in its params)',
  },
  {
    name: 'StepTimeoutError',
    does: '500: a try of a step did not answer within its connector’s `defaults.timeoutMs` (`step`, `timeoutMs`); tried again by the retry',
  },
  {
    name: 'RunStepLimitError',
    does: 'a run took more than `maxSteps` steps (`id`, `maxSteps`); the `error` of the failed run',
  },
  {
    name: 'ConnectorKindItems',
    does: '`trigger`, `action`, `transform`, `logic` (`ConnectorKind`, FQN `leyyo.flow.engine.ConnectorKind`)',
  },
  {
    name: 'PortKindItems',
    does: '`positive`, `negative`, `neutral`, `warning`, `error` (`PortKind`, FQN `leyyo.flow.engine.PortKind`)',
  },
  {
    name: 'RunStatusItems',
    does: '`running`, `waiting`, `completed`, `failed` (`RunStatus`, FQN `leyyo.flow.engine.RunStatus`)',
  },
];

/** The exported types of `@leyyo/flow-types`, for the second table of the page. */
export const FLOW_TYPES_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'BlueprintJson',
    does: '`{ fqn, version, label?, nodes, edges }`: a flow as it is kept, exported and drawn',
  },
  {
    name: 'NodeJson',
    does: '`{ id, connector, label?, ports?, inputs, position? }`: a connector (`fqn@version`) with its input and, for a connector with `dynamicPorts`, ports of its own',
  },
  { name: 'EdgeJson', does: '`{ id, source, sourcePort, target }`' },
  {
    name: 'ConnectorDescriptorJson',
    does: '`{ fqn, version, kind, ports, dynamicPorts, input?, output?, secrets, sideEffects, defaults, look }`: what `describe()` gives',
  },
  {
    name: 'PortJson',
    does: '`{ name, kind, label?, color? }`: a port of a connector or a node, `kind` a plain string',
  },
  {
    name: 'ConnectorLookJson',
    does: '`{ icon?, color?, label?, description? }`: hints for an editor',
  },
  {
    name: 'ConnectorDefaultsJson',
    does: '`{ timeoutMs?, retry?: { times, delayMs?, maxDelayMs? } }`: the bound of each try of a step, and the retries, the first wait doubled up to `maxDelayMs`',
  },
  { name: 'JsonSchemaObject', does: 'a JSON Schema (2020-12) object, as an editor reads it' },
  { name: 'LocalText', does: 'a text by language code: `{ en, tr }`' },
];

/** The exported names of `@leyyo/flow`, for the third table of the page. */
export const FLOW_BASE_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'FlowHost',
    does: 'the recovery loop in the lifecycle: a round at the ready stage and every `FlowSettings.intervalMs`, stopped at the drain after its running round; joins when the package is imported',
  },
  {
    name: 'FlowSettings',
    does: '`intervalMs` (10000): the wait between two rounds of the recovery; FQN `leyyo.flow.FlowSettings`, changeable while the service runs',
  },
  {
    name: 'flowRecoveries',
    does: '`register(name, recovery)`, `runAll(now?)`; `$testReset()` for tests (forgets the engine’s too). Its type is `FlowRecoveries`',
  },
  {
    name: 'Recovery',
    does: '`(now) => Promise<number>`: takes over the runs of one kind whose owner died, answering how many',
  },
  {
    name: 'FlowDelayer',
    does: '`schedule(target, at)`: calls the wake of `target` with `at` at that time (ISO 8601) or a little after',
  },
  {
    name: 'FlowQueue',
    does: '`push(target)`: hands work to the pods through the application’s queue; the engine pushes run ids, the worker calls `flowEngine.drive`',
  },
  {
    name: 'timerDelayer',
    does: '`timerDelayer(wake)`: a `FlowDelayer` on timers of this process, lost on a restart; the engine’s default',
  },
];

/** The names of `@leyyo/flow-entity` that the engine uses, for the fourth table of the page. */
export const FLOW_ENTITY_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'entityRunStore',
    does: '`entityRunStore(storage?)`: a `RunStore` on entity records, written with their revision; `signal` and the recovery find runs by queries',
  },
  {
    name: 'entityBlueprintStore',
    does: '`entityBlueprintStore(storage?)`: a `BlueprintStore` on entity records; a reference is kept as it was saved first',
  },
  {
    name: 'EntityFlowStorage',
    does: '`{ store?, runs?, blueprints? }`: the entity store (`main`) and the collections (`flow_runs`, `flow_blueprints`)',
  },
  {
    name: 'FlowRunRecord',
    does: 'the entity of a run: `id`, `flow`, the filterable `status`, `leaseUntil` and `signals`, and the `run` itself',
  },
  {
    name: 'FlowBlueprintRecord',
    does: 'the entity of a blueprint: `id` (`fqn@version`) and the `blueprint`',
  },
  {
    name: 'delayedDelayer',
    does: '`delayedDelayer(name, wake)`: a `FlowDelayer` on delayed jobs of `@leyyo/delayed` (`leyyo.flow.entity.FlowWakeJob`); every process that runs delayed jobs makes it with the same name',
  },
];
