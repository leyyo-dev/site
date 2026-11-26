/**
 * The flow engine page (`/flow-engine/`): `@leyyo/flow-engine`, `@leyyo/flow-types`, `@leyyo/flow`
 * and the engine's part of `@leyyo/flow-entity`, of leyyo/flow-mono. The pool of connectors the
 * application attaches (`flowConnectors.attach`, `find`), what an editor sees of them (`describe`,
 * the JSON Schemas from DTOs), running a blueprint (`flowEngine.start`, the run record, the error
 * edge), references, one step run by `execute` with its checks, ports and node ports, triggers,
 * blueprints and their check (with the connectors' own `check`), the logic nodes, loops (Foreach,
 * While), waits and signals, the delayer (`timerDelayer`, `delayedDelayer`), leases and recovery,
 * the engine in an application (`FlowHost`, `flowRecoveries`, the stores on entities), the life of
 * a blueprint (`flowBlueprints`), flows that call flows (`FlowCall`, `checkCalls`, `cancel`, the
 * latest published version), moving flows (`flowExports`, `flowBlueprints.export` and `import`), human
 * tasks (`Task`, `flowTasks`, reminders, escalations, `checkPublishing`, working time, the log), tables (`Lookup`,
 * `DecisionTable`, `entityTableStore`), expressions
 * (`@leyyo/flow-expression`), code in a sandbox (`@leyyo/flow-code`), simulation (with scenarios
 * and callees), made ids and
 * metrics, retries, step timeouts and the step limit, testing, and what the engine does not do yet.
 * The examples run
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
      "The engine knows no channel: an email, an SMS, a call to another service are connectors, and the application attaches each one at start-up with `flowConnectors.attach(spec)` (`ConnectorSpec`), so a new channel never changes the engine. A connector says what it is: its `fqn` from the application’s namespace (`FQN.of('SendEmail')` gives `velo.notify.SendEmail`), a `version` (a whole number from 1), its `kind` (`trigger`, `action`, `transform` or `logic`), its `input` and `output` (a DTO class or a JSON Schema), its own `ports`, whether its nodes may give ports of their own (`dynamicPorts`), the `secrets` it needs, whether it has `sideEffects`, its `defaults` (a timeout and a retry policy), its `look` (hints for an editor) and its `literalInputs`, the inputs taken as written and never filled with references (the code of `Code`, the expression of `Expression`; see references). Its work is `execute(ctx)` for every kind but a trigger, which has `listen(ctx)` instead. A blueprint names a connector by `fqn@version` (`velo.notify.SendEmail@1`), so that pair is attached once: a second `attach` of it is the developer error `leyyo.flow.engine.duplicate-connector` (with the `connector`, the `problem`, a `hint` and a `fix` in its params), and a changed connector is attached as a new version beside the old one, so the flows built on version 1 keep running on it. `flowConnectors.find(ref)` gives the spec of a reference (frozen, as it was attached), or `undefined`. The pool is not empty when the application starts: the built-in nodes of the engine are attached when the package loads, like any connector: the logic nodes `leyyo.flow.engine.Foreach@1`, `While@1`, `Delay@1`, `Wait@1`, `If@1`, `Switch@1`, `Merge@1`, `FlowCall@1` (flows that call flows) and `Task@1` (human tasks), and the transforms `Lookup@1` and `DecisionTable@1`; importing `@leyyo/flow-expression` adds `leyyo.flow.expression.Expression@1`, and `flowCode.enable()` of `@leyyo/flow-code` adds `leyyo.flow.code.Code@1`. A connector may also give `check(inputs, node)`, which `flowEngine.check` asks about the inputs of each of its nodes (see blueprints).",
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
      '`flowConnectors.describe()` gives every attached connector as an editor’s palette shows it, a `ConnectorDescriptorJson` of `@leyyo/flow-types`, in the order they were attached (the built-in nodes first): `fqn`, `version`, `kind`, `ports`, `dynamicPorts`, the JSON Schemas of `input` and `output` (left out when the connector has none), the names of its `secrets` (never values), `sideEffects`, `defaults` and `look`. The ports come first as every node has them: `default` (`neutral`) and `error` (`error`), then the connector’s own with their kind (`neutral` when it gave none); a trigger has no `error` port, since nothing runs before it. `dynamicPorts: true` tells the editor that each node of the connector names further ports of its own (the branches of an `If`). A DTO class gives its schema through `schemaOf` of `@leyyo/doc`: a JSON Schema 2020-12 document whose `$ref` points into its own `$defs`, with every rule of its fields (a `leyyo.core.Email` field is `format: email` with its pipe), so the form of a node and the check of its value come from one definition and never drift apart. A JSON Schema written by hand is given as it is. The look holds hints only, all optional: an icon name of the editor’s icon set, a colour (the kind decides by default), a label and a description in several languages (`LocalText`, `{ en, tr }`); leyyo draws nothing.',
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

const [email, placed] = flowConnectors.describe().filter((d) => !d.fqn.startsWith('leyyo.')); // the built-in nodes come first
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
      '`flowEngine.start(blueprint, { input, ctx, settings })` (`StartOptions`) checks the blueprint (see blueprints), keeps it in the blueprint store, and runs it in this process (with a queue attached, on the pod that takes its job; see the queue) from the nodes no edge enters until no step is left, every step left waits, or a step fails; it answers the run as it was last written, a `FlowRun`. A trigger at the start answers with the run’s `input`; every other node runs its connector with its inputs filled from the run (see references) and the step leaves by the port the connector answered, queueing the targets of every edge of that port, so two edges from one port run both, one after the other. A run is one record: `flow` (`fqn@version`, the version it started with), `status`, `input`, `ctx` and `settings`, the last output of every node by its id (`outputs`), the `queue` of nodes to run (`QueueEntry`: the node and the node it came `from`), the `waits`, what each node keeps (`states`), how often each node ran (`visits`), the number of `steps`, the `error` that ended it, its `owner` and `leaseUntil` while a process drives it, the `caller` of a run started by a `FlowCall` node (`RunCaller`: the calling `run` and `node`, the `depth` of the call, and `isWaiting`, whether the caller waits for its end; see flows that call flows), `startedAt`, `finishedAt` and its `revision`, which moves on with each write. It is written after every step, so a run that stops in the middle goes on from its last step. Its status is one of `RunStatusItems` (`RunStatus`, FQN `leyyo.flow.engine.RunStatus`): `running`, `waiting` (every step left waits), `completed`, `failed`, and `cancelled` (stopped from outside by `flowEngine.cancel`). A step that fails at run time (the connector threw, or its input DTO refused the input) leaves by the node’s `error` edge with the output `{ error: { name, message, node } }` (`RunError`: `name` is the FQN of the error’s class); a node without an `error` edge, or a developer error (a missing secret, an unknown port, a wrong output), fails the run with that `error`, and so does a queue that names a node the blueprint does not have (a run kept for a blueprint that a store of the application changed in place), as `leyyo.core.DeveloperError`. A failed run is over: it drops its queue and its waits, so no signal and no wake brings it back. The step key is `{run}:{node}:{visit}`: the same on a repeated try, new on each visit of a loop. The parts are attached once with `flowEngine.use({ runs, blueprints, delayer, queue, tables, secrets })` (`FlowEngineParts`; each left out keeps the one it had, in memory at first; the delayer is a `FlowDelayer` of `@leyyo/flow`, see the delayer; `tables` the named tables of the table nodes, see tables): `secrets` reads a `$config` value by key at every step, and a connector gets only the keys it names; no secret is ever written into a run. `flowEngine.find(id)` reads a run again. A version is kept as it was first saved, since a run that is woken, signalled or taken over reads it again and must find what it started with: `start` (and `activate`) of the same `fqn@version` with the same contents goes on (the keys of an object may come in another order), and one with other contents is the developer error `leyyo.flow.engine.changed-version` (`flow` in its params) before anything runs, in the memory store and on entities alike; a change is a new version. The engine knows no status of a version: `start` runs the blueprint it is given, a draft or an archived one too (see the life of a blueprint), so an application that starts runs by hand refuses those itself.',
    examples: [
      {
        id: 'engine-run',
        title: 'The order confirmation of the shop, run three times',
        intro:
          'An email to the customer, an SMS when it bounces, an incident when the mail service fails; version 2 of the flow has no error edge, so the same failure fails the run; version 1 changed in place is refused.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, ServiceUnavailableError } from '@leyyo/core';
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
const changedInPlace: BlueprintJson = { ...confirmOrder, edges: confirmOrder.edges.slice(0, 2) }; // version 1 still
out(
  'version 1 with other contents',
  await flowEngine.start(changedInPlace, { input: { orderId: 'R-1046' } }).catch((e: unknown) => (e instanceof DeveloperError ? { code: e.code, message: e.message } : String(e))),
);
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
      'The `inputs` of a node are JSON, and a string in them may name a value of the run with `{{path}}`. A path is dotted, read from the outputs of the nodes by their id (`{{node-1.email}}`, `{{node-2.error.name}}`), from what the run started with (`{{$input.orderId}}`), from its context (`{{$ctx.tenant}}`) and from its plain settings (`{{$settings.fallbackPhone}}`); spaces inside the braces are allowed. A string that is one reference becomes the value itself, so an object stays an object and a number a number; references inside a longer string become text (a string as it is, a number or a boolean written out, an object as JSON, `null` and a missing value as nothing). A path that leads nowhere is `undefined` as a whole value. References are filled in arrays and nested objects too, before the connector’s DTO checks the input. They are paths only, never expressions, and secrets are never among them: a connector names its secrets and gets their values apart from its input, so a key never ends up in a text, a log line or an error. The inputs a connector names in `literalInputs` are taken as written, never filled: the `code` of `Code` and the `expression` of `Expression` are program text, and a value of the run (a name a customer typed) filled into them would become part of the program; such a node takes the run’s values through another input (`input` of `Code`, `values` of `Expression`), as data. `flowEngine.check` refuses `{{` in a literal input (`has a reference in code, which is never filled`; see blueprints).',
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
      '`flowConnectors.execute(ref, { input, secrets, stepKey, node })` (`ConnectorCall`) runs one step of a connector, as the runner does for each node, and answers a `StepResult`: the `port`, the `output`, `isHeld` and, when the connector gave them, its `state` and `wait`. In order: an unknown reference is `leyyo.flow.engine.unknown-connector`; a connector without `execute` (a trigger) is `leyyo.flow.engine.not-executable`; every secret the connector names must be among the `secrets` of the call, else `leyyo.flow.engine.missing-secret`, and the connector gets only those it names, as values, never inside its input or a text template; the input is cast and checked with `parseInput` of `@leyyo/core` by the rules of its DTO (a missing input is `{}`), and one that breaks them is `ValidationError` (422) before anything runs; then `execute(ctx)` runs with a `ConnectorContext`: `input`, `secrets`, `stepKey` and, inside a run, its `node` (`NodeContext`: the node’s `id`, the names of its own `ports` and, as `ownPorts`, those ports with their kinds and labels, the `state` it kept on earlier visits, the node it came `from`, how many edges enter it, and the `run` it belongs to, `{ id, flow }`). The connector answers a `ConnectorResult`: the `port` it leaves by (`default` when it names none) and its `output`, and for a logic node a `state` to keep, `isHeld` (no edge this time), a `wait` (see waits), `cancelUpstream`, which stops the branches still on their way to the node (a `Merge` `any`, see logic nodes), or a `call` (`StepCall`: the callee `flow`, its `input`, the `mode` and the `id` of its run), which is how the built-in `FlowCall` starts another flow once its step is written. A port that is neither the connector’s nor the node’s own is `leyyo.flow.engine.unknown-port`. The output is checked by its DTO like the input, after the work, so an output that breaks its DTO is the developer error `leyyo.flow.engine.invalid-output`, its problem counting the issues (`1 issue`, `2 issues`) and its params listing them as `issues: [{ message, path }]` (the JSON path of the field, `$.messageId`; `null` when the issue gives none): a mistake of the connector, found although the mail went out, never the caller’s `ValidationError`. A JSON Schema given by hand instead of a DTO is checked with Ajv when the application installed `ajv` (an optional peer of `@leyyo/flow-engine`): a value that breaks it is the same `ValidationError` (422), one `InvalidValueError` per problem with its JSON path (`$.amount`); without `ajv` nothing is checked and a warning is logged once. The built-in nodes give their inputs as JSON Schemas too (a `While` requires only `maxIterations`), but an input of a built-in logic node is written in the blueprint, so one its schema refuses is a mistake of the flow, never of a caller: the developer error `leyyo.flow.engine.invalid-logic`, not a `ValidationError` (see loops). `execute` fills no references: the runner fills those of a node’s inputs before it calls `execute`, all but the connector’s `literalInputs`, which reach it as written. A step may run more than once (a retry, a run taken over), so `stepKey` is the same on every try of a step and is the idempotency key of its work: the connector passes it to the service it calls, which does the work once. An error the connector throws reaches the caller of `execute` as it is; the runner is what turns it into the node’s `error` edge.',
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
);
flowConnectors.attach({
  fqn: FQN.of('SendSms'),
  version: 1,
  kind: 'action',
  input: { type: 'object', properties: { phone: { type: 'string', pattern: '^[+]' } }, required: ['phone'] }, // checked with ajv
  sideEffects: true,
  execute: () => ({}),
});
out('a JSON Schema given by hand', await answerOf(flowConnectors.execute('velo.notify.SendSms@1', { input: { phone: '06 1234 5678' }, stepKey: 'run-13:node-3:1' })));`,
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
      'A `trigger` starts runs instead of running in one: an order placed in the shop, a webhook, a message on a topic. It has no `execute` but `listen(ctx)` (`ListenContext`): `ctx.secrets` holds the values of the secrets it names (read from the attached reader), `ctx.emit(output)` starts a run with its output as the run’s `input`, and `listen` answers a function that stops listening, so a connection it keeps open is closed with the application. Its ports are `default` only. In a blueprint a trigger is a start node: no edge may enter it, and when the run starts there it answers with the run’s `input`, so the next nodes read the event as `{{node-1.orderId}}`. Nobody calls `listen` by hand: `flowEngine.activate(blueprint)` checks the blueprint, keeps it in the blueprint store and marks its triggers to listen, and `FlowTriggerHost`, which joins the lifecycle of `@leyyo/core` when the package is imported (`@OnReady`, `@OnDrain`), calls `listen` of every trigger at the start of every activated flow when the application is ready, and at the drain the stop each one answered; a flow activated after the ready stage listens at once. Activating the same `fqn@version` again replaces the old activation (its triggers stop, the new ones listen); `flowEngine.deactivate(ref)` stops the triggers of a flow (`fqn@version`) and forgets it; a stop that throws is logged as a warning, and the others still stop. Versions are activated one by one, so two versions of a flow listen side by side until the old one is deactivated; `flowBlueprints` of `@leyyo/flow-entity` does both when a version is published and archived (see the life of a blueprint). `execute` of a trigger is `leyyo.flow.engine.not-executable`.',
    examples: [
      {
        id: 'engine-trigger',
        title: 'Orders placed in the shop start runs',
        intro:
          'The order flow is activated before the start; the host lets its trigger listen when the application is ready, stops it when the flow is deactivated, and drains the rest.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine, FlowTriggerHost, type ConnectorSpec } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test';

const ORDERS = defineNamespace('velo.orders');
const placedHandlers = new Set<(order: { orderId: string }) => void>(); // the shop's own events
const packed: string[] = [];
const place = async (orderId: string) => {
  for (const handler of placedHandlers) handler({ orderId });
  await new Promise((resolve) => setTimeout(resolve, 10)); // emit runs without being awaited by the shop
};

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

await flowEngine.activate(packOrder); // main.ts, or flowBlueprints.publish of @leyyo/flow-entity
out('before the ready stage', { listening: placedHandlers.size });
const app = await testKit.app({ classes: [FlowTriggerHost] });
out('when the application is ready', { listening: placedHandlers.size });
await place('R-1042');
await flowEngine.activate(packOrder); // again: the old activation is replaced
out('activated again', { listening: placedHandlers.size });
await place('R-1043');
await flowEngine.deactivate('velo.orders.PackPlacedOrder@1');
await place('R-1044');
out('orders packed', packed);
await flowEngine.activate(packOrder);
await app.stop();
out('after the drain', { listening: placedHandlers.size });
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
      'An editor in a browser draws flows and the palette of connectors, and must not load the engine or Node.js to know their shapes. `@leyyo/flow-types` holds them as types only, with no dependencies and no code that runs: `BlueprintJson` is a flow as it is kept, exported and drawn, `fqn`, `version`, an optional `label`, `nodes`, `edges` and the optional `counters` of its made ids (see made ids and metrics); a `NodeJson` has an `id` kept for good (`node-3`: edges, samples and runs name it), its `connector` as `fqn@version`, its `inputs` (strings may hold references), its own `ports` (for a connector with `dynamicPorts`), a `label` and a `position` that only the editor reads; an `EdgeJson` leaves a `source` node by its `sourcePort` and enters a `target`. A version of a blueprint never changes: the engine keeps it as it was first saved and refuses other contents under the same `fqn@version` (`leyyo.flow.engine.changed-version`, see running). `ConnectorDescriptorJson` is what `describe()` gives, with `PortJson`, `ConnectorLookJson`, `ConnectorDefaultsJson`, `JsonSchemaObject` and `LocalText`. The kinds are plain strings there; their lists, `ConnectorKindItems` and `PortKindItems`, live in the engine, so the types package needs nothing at run time and the editor and the engine are checked by the compiler against the same JSON. `flowEngine.check(blueprint)` checks one against the pool, as `start` does before anything runs, and stops at the first problem with the developer error `leyyo.flow.engine.invalid-blueprint` (the `flow`, the `problem`, a `hint` and a `fix` in its params): a node id given twice, a node naming a connector that is not attached, a node whose connector’s `check` refuses its inputs, node ports on a connector without `dynamicPorts` or with a name that is not new kebab-case of a known kind, an edge leaving by a port its node does not have or entering a node that is not there, an edge entering a trigger, no node free of entering edges, so nothing starts, and a reference (`{{`) in an input its connector takes as written (`literalInputs`: `the node calc has a reference in expression, which is never filled`). `check(inputs, node)` of a `ConnectorSpec` gets a node’s inputs as the blueprint gives them, references not filled yet, and the node itself (a `Task` counts its buttons among the node’s ports), and answers the problem as a phrase (`has no device`, which the check writes after the node: `the node node-4 has no device`) or `undefined`: it refuses what is wrong in every run (a missing list, an unknown operator) when the flow is saved, and leaves a value that only a reference gives to the run. Every logic node has one; a connector without it is checked by its input DTO when a step runs.',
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
      "The routing of a flow is done by built-in connectors of the namespace `leyyo.flow.engine`, attached when the package loads, described and drawn like any other (`kind: 'logic'`, no side effects), and kept by a test reset. `If@1` (`dynamicPorts`) takes `branches`, each a `port` of the node with conditions in `all` (every one holds) and `any` (one holds, when given); it leaves by the port of the first branch that holds, else by `default`. A condition is `{ value, op, values }`: the value is mostly a reference (`{{$input.tier}}`), and the operators are those of the filter contract of the lists: `eq`, `gt`, `gte`, `lt`, `lte`, `between` (two values), `in`, `starts`, `ends`, `contains`, `null`, `undefined`, `true`, `false`, `empty-array`, `includes` (the array has all values), `intersects` (it has one of them), each with its `not-` form; comparisons work on two numbers or two strings; any other pair does not hold, so its `not-` form does. `Switch@1` (`dynamicPorts`) takes a `value` and `cases` (`{ port, values }`) and leaves by the first case whose values hold it (strict equality), else by `default`. `Merge@1` joins branches: `mode: 'all'` (the default) waits until every edge entering it arrived, holding the run’s way on (`isHeld`) and counting in its `state`, then goes on once with `{ arrived: [...] }`; `mode: 'any'` goes on with the first arrival (`{ from }`) and stops the branches still on their way to it: the queued and waiting nodes from which the merge can be reached and which it does not lead back to leave the run, a `Delay` or a `Wait` among them included, so a late branch runs no side effect and keeps the run from no end (a later arrival of the same round would only be held). Inside a loop the branches on their way to the merge can also be reached from it (the loop leads back), so there a `Merge` `any` stops none of them and only holds their late arrivals. Each logic node has a `check` (see blueprints), so a wrong input that every run would meet, an `If` without a list of branches, a branch without a port, an unknown operator in any branch, a `Switch` without a list of cases, a `Merge` mode other than `all` and `any`, a `While` without a whole `maxIterations` from 1, is refused by `flowEngine.check` and by `start` before anything runs, as `leyyo.flow.engine.invalid-blueprint`. What only a reference gives (the list of a `Foreach`, a `maxIterations` read from the run) is checked when the node runs: a wrong value there, or one missing altogether (a reference that led nowhere), is the developer error `leyyo.flow.engine.invalid-logic`, with or without `ajv` (with it, the node’s input schema refuses a missing required input first, `has an input its schema refuses`; without it the node’s own check does), either way with the same params: the `node` (its id in the blueprint), the `problem`, a `hint` and a `fix`, and a message that names the node (`The node parts has an input its schema refuses: …`); it fails the run whatever its edges: never the `error` edge, since the blueprint is wrong, not the work (see loops). `Foreach@1` and `While@1` are loops, `Delay@1` and `Wait@1` waits: the next sections.",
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
      'A loop is a cycle in the blueprint: the loop node leaves by a port into its body, and the last node of the body leads back to it, so the body is plain nodes that an editor draws like any other. `Foreach@1` takes `items` (mostly a reference, `{{$input.parts}}`), reads the list when a round starts and keeps it with the next index in its `state`; it leaves by `each` with `{ item, index }` for every item, one after the other (the body reads `{{parts.item}}`), then by `done` (`positive`) with `{ count }`, and forgets the round, so a later visit starts a new one. `While@1` takes conditions in `all` and `any`, the same as a branch of an `If`, read again on every visit, so they mostly name an output of the body (`{{ask.hasPart}}`), and `maxIterations`, a whole number from 1 that is required: it leaves by `loop` with `{ iteration }` while the conditions hold, by `done` with `{ iterations }` once they do not, and by `limit` (`warning`) with `{ iterations }` when they still hold after `maxIterations` turns, so a loop that would never end takes a way the flow chose instead of running to the step limit. Every visit of a node is a step of its own with its own key (`{run}:{node}:{visit}`), so each turn of the body calls its service with a new key, and the run counts it towards `maxSteps`. The check of a blueprint refuses a `Foreach` without `items` and a `While` whose `maxIterations` is not a whole number from 1 (a reference passes, the run checks its value); at run time a `Foreach` whose `items` is not a list, or a `maxIterations` read as no whole number from 1, is `leyyo.flow.engine.invalid-logic`, which fails the run. So is a value that is missing altogether (a reference that led nowhere): with `ajv` installed the node’s input schema refuses it first (`items` and `maxIterations` are required there), without it the node’s own check does, and either way it is `invalid-logic`, never a `ValidationError`, and it fails the run even when the node has an `error` edge: the blueprint is wrong, and trying another way would hide it. A `While` without conditions holds every time and so ends by `limit`.',
    examples: [
      {
        id: 'engine-loops',
        title: 'The workshop checks the parts of an order and asks suppliers',
        intro:
          'A Foreach checks each part, a While asks suppliers until one has the part, giving up after a limit; a list that is not there, or is no list, fails the run, even past an error edge.',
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

const findPart = (maxIterations: number) => ({
  ...flowOf(
    'FindPart',
    [
      note('start'),
      node('until-found', 'leyyo.flow.engine.While@1', { all: [{ value: '{{ask.hasPart}}', op: 'not-true' }], maxIterations }),
      node('ask', 'velo.workshop.AskSupplier@1'),
      note('order'),
      note('give-up'),
    ],
    [edge('start', 'default', 'until-found'), edge('until-found', 'loop', 'ask'), edge('ask', 'default', 'until-found'), edge('until-found', 'done', 'order'), edge('until-found', 'limit', 'give-up')],
  ),
  version: maxIterations, // other contents are another version
});
visited.length = 0;
const found = await flowEngine.start(findPart(5));
out('While: found on the third try', { visited: [...visited], loop: found.outputs['until-found'], keys: [...keys] });
visited.length = 0;
tries = 0;
const gaveUp = await flowEngine.start(findPart(2));
out('While: the limit after two turns', { visited: [...visited], loop: gaveUp.outputs['until-found'] });
visited.length = 0;
const turns = flowOf(
  'TurnThreeTimes',
  [note('start'), node('turns', 'leyyo.flow.engine.While@1', { maxIterations: 3 }), note('tick'), note('stop')],
  [edge('start', 'default', 'turns'), edge('turns', 'loop', 'tick'), edge('tick', 'default', 'turns'), edge('turns', 'limit', 'stop')],
);
const turned = await flowEngine.start(turns);
out('While without conditions', { status: turned.status, visited: [...visited], loop: turned.outputs['turns'] });

visited.length = 0;
const noList = await flowEngine.start(checkParts, { input: { order: 'R-1042' } });
out('Foreach without a list', { status: noList.status, visited: [...visited], error: noList.error });
visited.length = 0;
const notAList = await flowEngine.start(checkParts, { input: { parts: 'chain' } });
out('Foreach with a text instead of a list', { status: notAList.status, visited: [...visited], error: notAList.error });
visited.length = 0;
const withFallback = flowOf(
  'CheckPartsOrAsk',
  [...checkParts.nodes, note('ask-clerk')],
  [...checkParts.edges, edge('parts', 'error', 'ask-clerk')],
);
const notTaken = await flowEngine.start(withFallback, { input: { order: 'R-1043' } });
out('an error edge is not taken', { status: notTaken.status, visited: [...visited], error: notTaken.error?.name });`,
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
      'A service that runs flows on several pods attaches three parts at start and lists one host. The stores on entities: `entityRunStore(storage?)` and `entityBlueprintStore(storage?)` of `@leyyo/flow-entity` keep the runs and the blueprints as records of `@leyyo/entity`, in the entity store the service has (`EntityFlowStorage`: `store`, `main` when missing; `runs`, collection `flow_runs`; `blueprints`, collection `flow_blueprints`). A run is one `FlowRunRecord`: its id, `flow`, the run as the engine writes it (`run`) and three filterable fields that its queries read, `status`, `leaseUntil` and `signals` (each wait’s signal as `[name, key]` in JSON), so `signal` finds the waiting runs (`running` or `waiting`) and the recovery the stale ones (`running`, lease ended) by a query, page by page, never by reading every run. A write goes with the record’s revision, and one of an old revision is `RunChangedError`, so two pods never both write a step. A blueprint is a `FlowBlueprintRecord` by its reference (`fqn@version`) with a filterable `status`, kept as it was saved first: saving a version again changes nothing, so a run on any pod reads the version it started with, and two pods that save the same new version at the same moment both go on (the `UniqueConflictError` of the second insert means the first one saved it). The engine reads the version back after it saves, so a start or an activation with other contents under a kept reference is `leyyo.flow.engine.changed-version` here as in memory. A version the engine saves itself (`start`, `activate`) is `published`; drafts are saved by `flowBlueprints` (see the life of a blueprint). Both records are the platform’s own (`leyyoOwned`), with no soft delete. The delayer: `delayedDelayer` (see the delayer), so a wait survives a deploy and wakes on one pod. The host: `FlowHost` of `@leyyo/flow` joins the lifecycle when the package is imported (an `@Injectable` with `@OnReady` and `@OnDrain`): from the ready stage to the drain it runs a recovery round at start and one every `FlowSettings.intervalMs` (10000; a setting, so it changes while the service runs: `{ "leyyo.flow.FlowSettings": { "intervalMs": 5000 } }`), and the drain waits for the running round. A round asks each recovery registered with `flowRecoveries` and sums what they took over; the engine registers its own, `leyyo.flow.engine` (`flowEngine.recover`), when it loads, and `@leyyo/flow-saga` registers `leyyo.flow.saga` (`sagas.recover`), so one loop and one setting take over every kind of run whose pod died. `flowRecoveries.register(name, recovery)` takes a `Recovery`, `(now) => Promise<number>`, once per name (a second is the developer error `leyyo.flow.duplicate-recovery`); `runAll(now?)` runs every one, and one that throws is logged and the others still run. Without a queue, the pod that starts, signals, wakes or recovers a run drives it; with one, any pod does (next section).',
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
      'By default the process that starts a run drives it, and so do the one that signals it, the one the delayer wakes and the one that recovers it: a pod with many runs drives them all. `flowEngine.use({ queue })` attaches a `FlowQueue` of `@leyyo/flow`, one method, `push(target)`, which the application backs with the queue it has (`@leyyo/queue`): then `start`, `signal`, `wake` and `recover` write the run and hand its id to the queue instead of driving it, and `start` answers the run `running`, without an owner. The application’s worker calls `flowEngine.drive(runId)` on whichever pod takes the job: it reads the run, takes the lease (`owner`, `leaseUntil`) with a revision write and drives it as before, step by step. A run that is not `running` (it waits, it ended) is answered as it is, and so is a run another live process holds (another owner, a lease not over), so a job delivered twice never drives one run on two pods; a second job of a run that this process is driving at that moment is answered as it is too (the run’s lease names this process, so only the process itself can tell), so two jobs of one run on one pod never drive it side by side; the write of the lease decides when two pods try at once, and the one that lost answers the run as stored. A handed-off run gets a lease without an owner: if its job is lost, the lease ends and the recovery of `FlowHost` hands the run to the queue again. The engine knows no queue system, and a target pushed twice may run twice, so `drive` is what keeps it once. One run is driven by one pod at a time; its parallel branches run one after the other there. In tests the queue is an array and the test drives each id; `flowEngine.$testReset()` drops the queue.',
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
    id: 'blueprint-life',
    level: 'expert',
    principles: ['fail-fast', 'single-source'],
    label: 'Drafts, published and archived versions: flowBlueprints',
    summary:
      'A clerk edits the order flow for a week before it goes live, and once live the runs started on it must never see it change. `flowBlueprints` of `@leyyo/flow-entity` keeps the versions of flows on the same records as `entityBlueprintStore` (`FlowBlueprintRecord`, collection `flow_blueprints`; `flowBlueprints.configure(storage)` takes the same `EntityFlowStorage` when the defaults do not fit), each with its `status`, one of `BlueprintStatusItems` (`BlueprintStatus`, FQN `leyyo.flow.entity.BlueprintStatus`): `draft`, `published`, `archived`. `saveDraft(blueprint)` keeps a version as a draft, and saving it again replaces it while it is a draft; once the version is published or archived it never changes, and a draft saved over it is `BlueprintPublishedError` (409, FQN `leyyo.flow.entity.BlueprintPublishedError`): a change is a new version. `publish(ref)` runs `flowEngine.checkPublishing` on the draft (the check of `flowEngine.check`, the flows it calls as `flowEngine.checkCalls` checks them, each kept and none calling back, and every button of a task leading somewhere, else `leyyo.flow.engine.unconnected-port`), moves it to `published` and activates it (`flowEngine.activate`), so its triggers listen. `archive(ref)` moves a published version to `archived` and deactivates it: its triggers stop and its runs go on; `publish` of an archived version brings it back. The moves are the state machine `leyyo.flow.entity.BlueprintLife` of `@leyyo/flow-fsm` (`draft` to `published`, `published` to `archived` and back), so a move it lacks (archiving a draft, publishing twice) is its `TransitionNotAllowedError` (409), and every write goes with the record’s revision. `find(ref)` answers a `KeptBlueprint`, `{ status, blueprint, samples? }`, or `undefined`; a reference nobody saved is `RecordNotFoundError` (404) for `publish`, `archive` and `saveSamples`. `saveSamples(ref, samples)` keeps the samples of the version’s simulations on its record (`samples` of `FlowBlueprintRecord`), whatever its status: they are test data, not part of the flow, so a published version takes new ones while its nodes never change, and a later `find` hands them to `flowEngine.simulate` (see trying a flow). The status guards the editing and the triggers, not the engine, which knows no status: archiving stops the triggers, so no run starts by itself, but `flowEngine.start` with an archived or a draft version still runs it, and an application that starts runs by hand (an operator’s button, a call from another service) reads `find` and refuses those itself. What it cannot do is run other contents under a kept version: the blueprint store keeps the first save of a reference, and a start with a copy changed under the same version is the developer error `leyyo.flow.engine.changed-version`, so a flow is started from what `find` answers. Each record also keeps the `fqn` and `version` of its flow, so `entityBlueprintStore` finds the latest `published` version for a `FlowCall` that names no version (a draft or an archived version is never called that way), and `export` and `import` move versions between environments, an import landing as drafts (see moving flows between environments).',
    examples: [
      {
        id: 'engine-blueprint-life',
        title: 'The order flow of the shop, edited, published and replaced',
        intro:
          'Two drafts of version 1, then it goes live and its webhook listens; version 2 replaces it, the archived version still runs when started by hand, other contents under it never, and the moves the machine lacks are refused. The samples of version 2 are kept with it, and a refund task whose reject button leads nowhere is not published.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, toErrorResult } from '@leyyo/core';
import { EntityStoreHost, entityStores } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { BlueprintStatusItems, entityBlueprintStore, entityRunStore, flowBlueprints } from '@leyyo/flow-entity';
import { flowConnectors, flowEngine, FlowTriggerHost } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test';

const SHOP = defineNamespace('velo.shop');
const hooks = new Set<(order: { orderId: string }) => void>(); // the shop's webhook
const noted: string[] = [];
flowConnectors.attach({
  fqn: SHOP.of('OrderHook'),
  version: 1,
  kind: 'trigger',
  sideEffects: false,
  listen: async ({ emit }) => {
    const handler = (order: { orderId: string }) => void emit(order);
    hooks.add(handler);
    return async () => void hooks.delete(handler);
  },
});
flowConnectors.attach({
  fqn: SHOP.of('Note'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: ({ input }) => {
    noted.push((input as { text: string }).text);
    return {};
  },
});
const onOrder = (version: number, text: string): BlueprintJson => ({
  fqn: SHOP.of('OnOrder'),
  version,
  nodes: [
    { id: 'hook', connector: 'velo.shop.OrderHook@1', inputs: {} },
    { id: 'note', connector: 'velo.shop.Note@1', inputs: { text: text + ' {{hook.orderId}}' } },
  ],
  edges: [{ id: 'edge-1', source: 'hook', sourcePort: 'default', target: 'note' }],
});
const place = async (orderId: string) => {
  for (const handler of hooks) handler({ orderId });
  await new Promise((resolve) => setTimeout(resolve, 10)); // the run starts after the webhook answered
};
const errorOf = async (work: Promise<unknown>) => {
  try {
    await work;
    return 'done';
  } catch (e) {
    const result = toErrorResult(e);
    return result.ok ? result : { status: result.status, name: result.body.name, message: result.body.message };
  }
};

const app = await testKit.app({
  classes: [EntityStoreHost, FlowTriggerHost],
  setup: () => {
    MemoryEntityStore.create().attach(); // main.ts: an entity store on the service's database
    flowEngine.use({ runs: entityRunStore(), blueprints: entityBlueprintStore() });
  },
});
await flowBlueprints.saveDraft(onOrder(1, 'first try'));
await flowBlueprints.saveDraft(onOrder(1, 'confirm'));
out('a draft', { status: (await flowBlueprints.find('velo.shop.OnOrder@1'))?.status, listening: hooks.size });
await flowBlueprints.publish('velo.shop.OnOrder@1');
await place('R-1042');
out('published', { status: (await flowBlueprints.find('velo.shop.OnOrder@1'))?.status, listening: hooks.size, noted: [...noted] });
out('a change of the published version', await errorOf(flowBlueprints.saveDraft(onOrder(1, 'changed'))));

await flowBlueprints.saveDraft(onOrder(2, 'confirm and thank'));
await flowBlueprints.publish('velo.shop.OnOrder@2');
await flowBlueprints.archive('velo.shop.OnOrder@1');
await place('R-1043');
out('version 2 live, version 1 archived', { listening: hooks.size, noted: [...noted] });
const archived = await flowBlueprints.find('velo.shop.OnOrder@1');
const byHand = await flowEngine.start(archived!.blueprint, { input: { orderId: 'R-1044' } }); // the engine knows no status
out('version 1 started by hand', { status: archived?.status, run: byHand.status, noted: noted.at(-1) });
out(
  'version 1 with other contents',
  await flowEngine.start(onOrder(1, 'changed'), { input: { orderId: 'R-1045' } }).catch((e: unknown) => (e instanceof DeveloperError ? e.code : String(e))),
);

await flowBlueprints.saveDraft(onOrder(3, 'not yet'));
out('archiving a draft', await errorOf(flowBlueprints.archive('velo.shop.OnOrder@3')));
out('publishing twice', await errorOf(flowBlueprints.publish('velo.shop.OnOrder@2')));
out('a version nobody saved', await errorOf(flowBlueprints.publish('velo.shop.OnOrder@9')));
const records = await entityStores.get().collection('flow_blueprints').find({ isConsistent: true });
out('the records', records.map((r) => r.value['id'] + ': ' + String(r.value['status'])));
out('the statuses', BlueprintStatusItems);

await flowBlueprints.saveSamples('velo.shop.OnOrder@2', { note: { noted: { output: { sampled: true } } } }); // a published version takes samples
const kept = (await flowBlueprints.find('velo.shop.OnOrder@2'))!;
const tried = await flowEngine.simulate(kept.blueprint, { input: { orderId: 'R-1' }, samples: kept.samples });
out('the samples of version 2', { samples: kept.samples, simulated: tried.steps.map((s) => s.node + ' ' + (s.isSampled ? 'sampled' : 'ran')) });
out('samples of a version nobody saved', await errorOf(flowBlueprints.saveSamples('velo.shop.OnOrder@9', {})));
const refund: BlueprintJson = {
  fqn: SHOP.of('Refund'),
  version: 1,
  nodes: [
    {
      id: 'approve',
      connector: 'leyyo.flow.engine.Task@1',
      inputs: { assignees: { roles: ['support'] } },
      ports: [
        { name: 'approve', kind: 'positive' },
        { name: 'reject', kind: 'negative' },
      ],
    },
    { id: 'note', connector: 'velo.shop.Note@1', inputs: { text: 'refunded' } },
  ],
  edges: [{ id: 'edge-1', source: 'approve', sourcePort: 'approve', target: 'note' }], // reject leads nowhere
};
await flowBlueprints.saveDraft(refund);
out(
  'publishing a task whose reject leads nowhere',
  await flowBlueprints.publish('velo.shop.Refund@1').catch((e: unknown) => (e instanceof DeveloperError ? { code: e.code, port: e.params['port'] } : String(e))),
);
await app.stop();
out('after the drain', { listening: hooks.size });`,
      },
    ],
    nest: 'n8n keeps one workflow and a switch that turns it on; Camunda deploys numbered process definitions and starts the latest unless told; neither checks the processes a version calls when it goes live.',
  },
  {
    id: 'flow-calls',
    level: 'expert',
    principles: ['dry', 'fail-fast'],
    label: 'Flows that call flows: FlowCall',
    summary:
      'The order, subscription and repair flows of the shop all charge a card the same way; the payment steps are one flow that the others call with the built-in node `leyyo.flow.engine.FlowCall@1`. Its inputs are the callee `flow`, named with its version (`velo.shop.Payment@1`), without one (`velo.shop.Payment`: the latest published version) or by a reference, the `input` of the callee (references filled from the caller), and the `mode`: `wait` (the default) or `start`. The callee is a run of its own, with its own record, which names its caller (`caller` of the `FlowRun`: run, node, depth, whether it waits) and gets the caller’s `$ctx` and `$settings`. Its run id is the step key of the call (`{run}:{node}:{visit}`), so a step tried again or a run taken over finds the run it started and never starts a second one; the caller writes its wait before the callee starts, so a callee that ends at once, or on another pod through the queue, always finds it. In `wait` mode the caller’s node waits like a `Wait`: when the callee completes, the node goes on by `default` with the callee’s outputs by node id (`{{pay.charge.paymentId}}`); when it fails or is cancelled, by `error` with `{ error }` (the callee’s error with the caller’s node, or `RunCancelledError`, 409, FQN `leyyo.flow.engine.RunCancelledError`), and without an `error` edge the caller fails. In `start` mode the node goes on at once with `{ runId }`, and the callee’s end never comes back. The callee must be kept in the blueprint store (published) before a flow calls it: one that is not is a developer error of the step, which fails the run. The payment flow is published again every month, and the order flow should not be edited each time: a name without a version is read when the callee starts, from `findLatest(fqn)` of the `BlueprintStore`, and pinned for that run, since the callee’s record names the version it runs (`flow` of its `FlowRun`); a version published while it waits never changes it, and the next call reads the latest again. `memoryBlueprintStore` answers the highest version it keeps (in memory every kept version counts as published); `entityBlueprintStore` of `@leyyo/flow-entity` keeps the `fqn` and `version` of each record and answers the highest `published` one, skipping drafts and archived versions (see the life of a version). A record kept before `@leyyo/flow-entity` 0.1.10 has only its id and its blueprint; the first `findLatest` of a process fills in its `fqn` and `version` from the blueprint, and `status` `published` when it has none (a version saved then was published), so a name without a version finds the versions kept before the upgrade too (since 0.1.11). `findLatest` is optional: with a store of the application’s own that lacks it, a call names a version, and one without is a callee that is not kept. `flowEngine.check` refuses a `FlowCall` without a `flow`, with a `flow` that is neither `fqn` nor `fqn@version` (`velo.shop.Payment@latest`), or with a mode other than `wait` and `start`. `flowEngine.checkCalls(blueprint)` walks the callees named as they are (a reference is skipped, a name without a version is followed to its latest version) and theirs, and refuses a callee that is not kept (`leyyo.flow.engine.unknown-flow`) and a chain that comes back (`leyyo.flow.engine.call-cycle`, with the `chain` in its params); a flow called again in the chain is a cycle by its FQN, whatever the versions, so `Order@5` calling `Audit@1` calling `Order` is refused as well. `flowBlueprints.publish` runs it. What only a reference names is seen at run time: a call deeper than `maxCallDepth` (20, `flowEngine.configure({ maxCallDepth })`) fails with `FlowCallDepthError` (FQN `leyyo.flow.engine.FlowCallDepthError`, `id` and `maxCallDepth` in its params), and the failure goes back up the chain of waiting callers. `flowEngine.cancel(runId)` ends a `running` or `waiting` run as `cancelled` (no queue, no waits, its open tasks cancelled), then the runs it waits for, and tells its own caller, which goes on by `error`; a run that ended is answered as it is, and a failed run cancels the runs it waits for too.',
    examples: [
      {
        id: 'engine-flow-calls',
        title: 'One payment flow that the order flows call',
        intro:
          'The order waits for the payment and ships with its id, or tells the customer; a second version only starts it; the checks refuse what would never work; cancelling stops the callee too. A version that names the payment flow without its version runs the latest one, and keeps it for its run.',
        kind: 'run',
        logs: false,
        code: `import { ConflictError, defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine, memoryBlueprintStore, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const sent: string[] = [];
flowConnectors.attach({
  fqn: SHOP.of('ChargeCard'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  execute: ({ input }) => {
    const { amount } = input as { amount: number };
    if (amount > 1000) throw new ConflictError('The card limit is lower than the amount');
    return { output: { paymentId: 'pay-' + String(amount) } };
  },
});
flowConnectors.attach({
  fqn: SHOP.of('Send'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  execute: ({ input }) => {
    sent.push(JSON.stringify(input));
    return {};
  },
});
const blueprints = memoryBlueprintStore();
flowEngine.use({ blueprints });
const payment: BlueprintJson = { fqn: SHOP.of('Payment'), version: 1, nodes: [node('charge', 'velo.shop.ChargeCard@1', { amount: '{{$input.amount}}' })], edges: [] };
await blueprints.save(payment); // published: kept before a flow calls it

const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 1,
  nodes: [
    node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Payment@1', input: { amount: '{{$input.amount}}' } }),
    node('ship', 'velo.shop.Send@1', { ship: '{{$input.orderId}}', payment: '{{pay.charge.paymentId}}' }),
    node('tell', 'velo.shop.Send@1', { tell: '{{$input.orderId}}', problem: '{{pay.error.message}}' }),
  ],
  edges: [edge('pay', 'default', 'ship'), edge('pay', 'error', 'tell')],
};
const shown = async (run: FlowRun) => {
  const callee = await flowEngine.find(run.id + ':pay:1'); // the step key of the call
  return { status: run.status, pay: run.outputs['pay'], callee: callee && { flow: callee.flow, status: callee.status, caller: { ...callee.caller, run: '{order run}' } } };
};
out('paid', await shown(await flowEngine.start(order, { input: { orderId: 'R-1042', amount: 120 } })));
out('declined', await shown(await flowEngine.start(order, { input: { orderId: 'R-1043', amount: 5000 } })));
out('what was sent', [...sent]);

const startOnly: BlueprintJson = { ...order, version: 2, nodes: [node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Payment@1', mode: 'start', input: { amount: 30 } }), order.nodes[1]!], edges: [edge('pay', 'default', 'ship')] };
const started = await flowEngine.start(startOnly, { input: { orderId: 'R-1044' } });
out('start mode', { status: started.status, pay: Object.keys(started.outputs['pay'] as object), callee: (await flowEngine.find(started.id + ':pay:1'))?.status });

const problemOf = async (work: () => unknown) => {
  try {
    await work();
    return 'valid';
  } catch (e) {
    return e instanceof DeveloperError ? { code: e.code, problem: e.message } : String(e);
  }
};
const calling = (version: number, flow: string): BlueprintJson => ({ ...order, version, nodes: [node('pay', 'leyyo.flow.engine.FlowCall@1', { flow })], edges: [] });
out('a callee that is no fqn or fqn@version', await problemOf(() => flowEngine.check(calling(3, 'velo.shop.Payment@latest'))));
out('a callee not kept', await problemOf(() => flowEngine.checkCalls(calling(4, 'velo.shop.Refund@1'))));
await blueprints.save({ fqn: SHOP.of('Audit'), version: 1, nodes: [node('back', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Order' })], edges: [] });
out('flows that call each other, found by FQN', await problemOf(() => flowEngine.checkCalls(calling(5, 'velo.shop.Audit@1'))));
out('the order flow', await problemOf(() => flowEngine.checkCalls(order)));

const confirm: BlueprintJson = { fqn: SHOP.of('ConfirmCard'), version: 1, nodes: [node('code', 'leyyo.flow.engine.Wait@1', { signal: 'card-confirmed', key: '{{$input.orderId}}' })], edges: [] };
await blueprints.save(confirm);
const secure: BlueprintJson = {
  fqn: SHOP.of('SecureOrder'),
  version: 1,
  nodes: [node('confirm', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.ConfirmCard@1', input: { orderId: '{{$input.orderId}}' } }), node('tell', 'velo.shop.Send@1', { problem: '{{confirm.error.name}}' })],
  edges: [edge('confirm', 'error', 'tell')],
};
const first = await flowEngine.start(secure, { input: { orderId: 'R-2001' } });
out('both wait', { caller: first.status, callee: (await flowEngine.find(first.id + ':confirm:1'))?.status });
out('the caller cancelled', { caller: (await flowEngine.cancel(first.id))?.status, callee: (await flowEngine.find(first.id + ':confirm:1'))?.status });
const second = await flowEngine.start(secure, { input: { orderId: 'R-2002' } });
await flowEngine.cancel(second.id + ':confirm:1');
const told = await flowEngine.find(second.id);
out('the callee cancelled', { caller: told?.status, error: (told?.outputs['confirm'] as { error: { name: string } }).error.name });

flowEngine.configure({ maxCallDepth: 3 });
const deep: BlueprintJson = { fqn: SHOP.of('Deep'), version: 1, nodes: [node('again', 'leyyo.flow.engine.FlowCall@1', { flow: '{{$input.flow}}', input: { flow: '{{$input.flow}}' } })], edges: [] };
await blueprints.save(deep);
out('a reference the check cannot see', await problemOf(() => flowEngine.checkCalls(deep)));
const looped = await flowEngine.start(deep, { input: { flow: 'velo.shop.Deep@1' } });
out('a flow that calls itself by a reference', { status: looped.status, error: looped.error?.name });

// Without a version: the latest published payment flow, read when the callee starts, kept for its run.
const latest: BlueprintJson = { ...order, version: 6, nodes: [node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Payment', input: { amount: '{{$input.amount}}' } }), ...order.nodes.slice(1)] };
out('the order flow naming no version', await problemOf(() => flowEngine.checkCalls(latest)));
await blueprints.save({ ...payment, version: 2, label: { en: 'Payment with 3-D Secure' } });
const june = await flowEngine.start(latest, { input: { orderId: 'R-3001', amount: 40 } });
await blueprints.save({ ...payment, version: 3, label: { en: 'Payment with wallets' } });
const july = await flowEngine.start(latest, { input: { orderId: 'R-3002', amount: 40 } });
const calleeFlow = async (run: FlowRun) => (await flowEngine.find(run.id + ':pay:1'))?.flow;
out('the latest version', { before: await calleeFlow(june), after: await calleeFlow(july), status: [june.status, july.status] });`,
      },
    ],
    nest: 'Temporal has child workflows with their own history; Camunda has call activities; n8n has the Execute Workflow node. Each is a feature of its own server.',
  },
  {
    id: 'export-import',
    level: 'expert',
    principles: ['fail-fast', '12f-5'],
    label: 'Moving flows between environments: export, preflight, import',
    summary:
      "The order flow is built and tried on staging and must reach production with the payment flow it calls, without a connector missing there and without changing a version that production already runs. `flowExports` of `@leyyo/flow-engine` (`FlowExports`) moves flows as a manifest, `FlowManifestJson` of `@leyyo/flow-types`: `{ kind: 'leyyo.flow.manifest', version: 1, flows, connectors, samples? }`, plain JSON for a file or a request. `manifest(blueprints, { samples? })` carries the flows it is given, then every flow they call, down the chain: a callee named with its version as it is, a name without a version as its latest published version in the blueprint store (so production gets the version staging tried), a reference skipped as `checkCalls` skips it; each flow once, the given ones first. `connectors` lists every connector (`fqn@version`) the flows name, sorted, the built-in nodes too, and `samples` (the samples of the flows’ simulations by `fqn@version`) rides along only when it is given. A callee that is not kept is the developer error `leyyo.flow.engine.unknown-flow`. On the other side `preflight(manifest)` answers what stops the import, one line each, and `[]` when it can go: a file whose head is no manifest of version 1 (checked before anything else is read of it), a connector not attached in this process (the build of the service is older than the flow), a flow that is not valid here (the problem `flowEngine.check` finds; its callees are still looked for, so one preflight names every problem, since 0.1.11), a callee neither in the manifest nor kept here (any version of its FQN carries a name without a version), and a version kept here with other contents (compared with the keys of every object sorted, for a valid flow only), since a change is a new version. `import(manifest)` runs the preflight, keeps the flows in the blueprint store and answers their refs; with a problem it is the developer error `leyyo.flow.engine.import-refused` with the `problems` in its params, and nothing is kept. A version kept here with the same contents stays as it is, so an import tried twice changes nothing. On entities an import should not put a flow live: `flowBlueprints.export(refs, { withSamples })` of `@leyyo/flow-entity` makes the manifest of kept versions, whatever their status (a ref nobody saved is `RecordNotFoundError`, 404), with the samples kept with each flow when `withSamples` is true, and `flowBlueprints.import(manifest)` runs the same preflight, keeps each flow it does not have as a draft for a person to publish (see the life of a version), and keeps the samples the manifest carries for it with its version (as `saveSamples` does). A version kept here is left as it is, its samples too, whatever the status: the samples of the manifest never replace those kept here (since `@leyyo/flow-entity` 0.1.11). A name without a version runs only what is published, so a callee imported as a draft is not called before it is published.",
    examples: [
      {
        id: 'engine-export-import',
        title: 'The order flow from staging to production, on the memory stores',
        intro:
          'Staging exports the order flow with the latest payment flow it calls and its samples; production runs an older build without the fraud check, so the preflight names it, and the payment flow left out of the manifest too, though the order flow fails its check there; then it imports once the new build has it, and refuses a version changed in place. Each side is a blueprint store of its own; the manifest goes between them as JSON.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine, flowExports, memoryBlueprintStore } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, FlowManifestJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const action = (name: string) =>
  flowConnectors.attach({ fqn: SHOP.of(name), version: 1, kind: 'action', sideEffects: false, execute: ({ node }) => ({ output: { done: node?.id } }) });
action('ChargeCard');
action('Send');
const codeOf = (e: unknown) => (e instanceof DeveloperError ? { code: e.code, flow: e.params['flow'], problems: e.params['problems'] } : String(e));

// Staging: two versions of the payment flow, and the order flow that calls the latest one.
const staging = memoryBlueprintStore();
flowEngine.use({ blueprints: staging });
const payment = (version: number): BlueprintJson => ({ fqn: SHOP.of('Payment'), version, nodes: [node('charge', 'velo.shop.ChargeCard@1')], edges: [] });
await staging.save(payment(1));
await staging.save(payment(2));
const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 4,
  nodes: [node('fraud', 'velo.shop.FraudCheck@1'), node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Payment' }), node('ship', 'velo.shop.Send@1')],
  edges: [edge('fraud', 'default', 'pay'), edge('pay', 'default', 'ship')],
};
const manifest = await flowExports.manifest([order], { samples: { 'velo.shop.Order@4': { fraud: { clean: { output: { score: 2 } } } } } });
out('the manifest', { kind: manifest.kind, version: manifest.version, flows: manifest.flows.map((b) => b.fqn + '@' + String(b.version)), connectors: manifest.connectors, samples: Object.keys(manifest.samples ?? {}) });
const refund = { ...order, version: 5, nodes: [node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Refund@1' })], edges: [] };
out('a callee that is not kept', await flowExports.manifest([refund]).catch(codeOf));
const file = JSON.stringify(manifest); // what moves between the environments

// Production: a store of its own, and a build of the service without the fraud check yet.
const production = memoryBlueprintStore();
flowEngine.use({ blueprints: production });
const received = JSON.parse(file) as FlowManifestJson;
out('the preflight on the older build', await flowExports.preflight(received));
out('a file that is no manifest', await flowExports.preflight({ ...received, version: 2 } as unknown as FlowManifestJson));
out('its import', await flowExports.import(received).catch(codeOf));
// The order flow fails its check here, and its callee is still looked for.
out('without the payment flow, on the older build', await flowExports.preflight({ ...received, flows: [received.flows[0]!] }));

action('FraudCheck'); // the new build of the service
out('the preflight on the new build', await flowExports.preflight(received));
out('imported', await flowExports.import(received));
out('imported again', await flowExports.import(received));
const kept = (await production.find('velo.shop.Order@4'))!;
const run = await flowEngine.start(kept);
out('a run in production', { status: run.status, callee: (await flowEngine.find(run.id + ':pay:1'))?.flow });

// Version 2 of the payment flow changed in place on staging: production refuses it.
const changed: FlowManifestJson = { ...received, flows: [received.flows[0]!, { ...payment(2), label: { en: 'Payment with wallets' } }] };
out('a kept version with other contents', await flowExports.preflight(changed));`,
      },
      {
        id: 'engine-export-import-entities',
        title: 'Imported as drafts on entities, published by a person',
        intro:
          'The order flow calls the payment flow without a version. A new payment version comes from staging with its samples and lands as a draft, so the order flow keeps calling the published one until a person publishes it. An import again leaves the kept version and its samples as they are. The export of the order flow carries the payment flow it calls and the samples kept with them.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { EntityStoreHost } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { entityBlueprintStore, entityRunStore, flowBlueprints } from '@leyyo/flow-entity';
import { flowConnectors, flowEngine, FlowTriggerHost } from '@leyyo/flow-engine';
import type { BlueprintJson, FlowManifestJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test';

const SHOP = defineNamespace('velo.shop');
for (const name of ['ChargeCard', 'Send']) {
  flowConnectors.attach({ fqn: SHOP.of(name), version: 1, kind: 'action', sideEffects: false, execute: () => ({}) });
}
const app = await testKit.app({
  classes: [EntityStoreHost, FlowTriggerHost],
  setup: () => {
    MemoryEntityStore.create().attach(); // main.ts: an entity store on the service's database
    flowEngine.use({ runs: entityRunStore(), blueprints: entityBlueprintStore() });
  },
});
const payment = (version: number): BlueprintJson => ({
  fqn: SHOP.of('Payment'),
  version,
  nodes: [{ id: 'charge', connector: 'velo.shop.ChargeCard@1', inputs: {} }],
  edges: [],
});
const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 1,
  nodes: [
    { id: 'pay', connector: 'leyyo.flow.engine.FlowCall@1', inputs: { flow: 'velo.shop.Payment' } },
    { id: 'ship', connector: 'velo.shop.Send@1', inputs: {} },
  ],
  edges: [{ id: 'edge-1', source: 'pay', sourcePort: 'default', target: 'ship' }],
};
await flowBlueprints.saveDraft(payment(1));
await flowBlueprints.publish('velo.shop.Payment@1');
await flowBlueprints.saveDraft(order);
await flowBlueprints.saveSamples('velo.shop.Order@1', { ship: { sent: { output: {} } } });
await flowBlueprints.publish('velo.shop.Order@1');
const calleeOf = async () => {
  const run = await flowEngine.start(order);
  return (await flowEngine.find(run.id + ':pay:1'))?.flow;
};

const exported = await flowBlueprints.export(['velo.shop.Order@1'], { withSamples: true });
out('the export', { flows: exported.flows.map((b) => b.fqn + '@' + String(b.version)), samples: exported.samples });

const fromStaging: FlowManifestJson = {
  kind: 'leyyo.flow.manifest',
  version: 1,
  flows: [payment(2)],
  connectors: ['velo.shop.ChargeCard@1'],
  samples: { 'velo.shop.Payment@2': { charge: { paid: { output: {} } } } },
};
out('imported', await flowBlueprints.import(fromStaging));
const imported = await flowBlueprints.find('velo.shop.Payment@2');
out('payment 2', { status: imported?.status, samples: imported?.samples });
out('the order calls', await calleeOf());
await flowBlueprints.publish('velo.shop.Payment@2');
out('published by a person, the order calls', await calleeOf());
// Imported again with other samples: the version kept here stays as it is, its samples too.
const otherSamples: FlowManifestJson = { ...fromStaging, samples: { 'velo.shop.Payment@2': { charge: { declined: { output: {} } } } } };
const refs = await flowBlueprints.import(otherSamples);
const again = await flowBlueprints.find('velo.shop.Payment@2');
out('imported again, with other samples', { refs, status: again?.status, samples: again?.samples });
const changed: FlowManifestJson = { ...fromStaging, flows: [{ ...payment(2), label: { en: 'Changed' } }] };
out('payment 2 with other contents', await flowBlueprints.import(changed).catch((e: unknown) => (e instanceof DeveloperError ? { code: e.code, problems: e.params['problems'] } : String(e))));
out('a version nobody saved', await flowBlueprints.export(['velo.shop.Order@9']).catch((e: unknown) => (e as Error).name));
await app.stop();`,
      },
    ],
    nest: 'n8n exports a workflow as JSON and leaves the credentials and the sub-workflows it calls to be set up by hand; Camunda deploys process files, and a call activity to a process that is not deployed fails when it runs; Temporal workflows are code that moves with the build.',
  },
  {
    id: 'tasks',
    level: 'expert',
    principles: ['least-privilege', 'separation-of-concerns'],
    label: 'Human tasks: the Task node and flowTasks',
    summary:
      "An expense claim waits for the employee’s manager or anyone in finance. The built-in node `leyyo.flow.engine.Task@1` asks people: its buttons are the node’s own ports (`ports` of the node, with a kind and a label each; at least two, since a task with one button is a notification, which is a connector), and every task also has the ports `timeout` (`warning`), `cancelled` (`neutral`) and `error`. Its inputs: a `title` (`LocalText`, references allowed), a `form` (a JSON Schema the answers’ data is checked against with Ajv), `buttons` (what each button asks for: `required` fields of its own, a reason to reject, and `isConfirmed`, which leyyo only carries for the inbox to ask “are you sure”), `assignees` (`TaskAssignees`: `users`, `roles`, `groups`, filled by references; one match is enough), `requester` (who asked; never answers it, four eyes), `quorum` (how many people must press the same button, 1 by default), `decisive` (buttons that decide at once, one refusal is enough) and `dueMs` (the deadline). `flowEngine.check` refuses a task with fewer than two buttons, a button named like a fixed port, no assignees, a quorum that is no whole number from 1, or a button named in `buttons` or `decisive` that the node lacks. When the node runs it opens a task (`FlowTask`, its id the step key of the visit, so a step tried again opens it once) and the run waits for it; the task’s `status` is one of `TaskStatusItems` (`TaskStatus`, FQN `leyyo.flow.engine.TaskStatus`): `open`, `done`, `expired`, `cancelled`. `flowTasks` works on them for the application’s inbox: `inbox(actor, { limit, offset })` lists the open tasks an actor (`TaskActor`: `user`, `roles`, `groups`) may answer, oldest first, as a `TaskPage` (`{ items, pagination }`; `limit` 1 to 100, 20 by default); `claim(id, actor)` holds a task so the other assignees wait, `release` lets it go, `delegate(id, actor, to)` hands the actor’s part to another user (the actor leaves the users and is written in `handedOff` of the task, `to` joins the users and leaves `handedOff` if they were there); `complete(id, actor, button, data)` answers it (`TaskAnswer`: `user`, `button`, `data`, `at`); `cancel(id)` cancels it, and the run goes on by `cancelled`; `find(id)` reads one. Who may answer is one rule, `flowTasks.mayAnswer(task, actor)`, which the inbox, the claim and the answers all ask: an assignee by user, role or group, but never the requester, nobody while another one holds the claim, and not one who handed the task off, by a role or group they still have either, so a person who delegated a task cannot take it back through finance. The inbox lists only those tasks: the requester, the one who delegated and the others while one holds the claim see nothing (a `TaskStore` filters its open records by `mayAnswer`). An answer is checked in order: an actor who is no assignee, who handed the task off, or while another holds the claim, `TaskNotAssignedError` (403); the requester, `TaskRequesterError` (403); a second answer of the same person, `TaskAnsweredError` (409); an unknown button, data that breaks the form or misses the button’s own fields, `ValidationError` (422). When the button is decisive or reaches the quorum, the task is `done` with that button as its `result`, and the run goes on by the button’s port with `{ user, at, button, data, answers }` (`{{approve.data.reason}}`). A task that is no longer open is `TaskClosedError` (409), one that does not exist `TaskNotFoundError` (404). When the deadline passes first, the engine’s wake takes the `timeout` port and the task expires; a run that fails or is cancelled cancels its open tasks. A task is one record of a `TaskStore` (`insert`, `find`, `update` by revision, `findOpen(actor, page)`): `memoryTaskStore()` by default, `entityTaskStore(storage?)` of `@leyyo/flow-entity` in production (`flowTasks.use(entityTaskStore())`, `FlowTaskRecord` in the collection `flow_tasks`, `EntityTaskStorage` `{ store?, tasks? }`, the inbox three queries of the open records by user, role and group, each record kept when `mayAnswer` allows it); a write of another revision is `TaskChangedError` (409), which `flowTasks` meets by reading the task again, five times at most. A claim that waits for a manager on holiday must not stall, so a task can remind and escalate. `remindMs` (a whole number of milliseconds from 1) reminds its people every so often until its deadline, and `escalations` (a list of `{ afterMs, assignees }`) add assignees once `afterMs` has passed since the task opened; the task keeps where they stand (`remindMs`, `nextRemindAt`, `reminded`, `escalations`, `escalatedSteps`, `escalated` of `FlowTask`). They run on a delayer, like the waits of a run: `flowTasks.useDelayer(delayer)` attaches one, the timers of this process by default and `delayedDelayer('leyyo.flow.tasks', (target, at) => flowTasks.wake(target, at))` of `@leyyo/flow-entity` in production, so a reminder survives a deploy; its targets are `task:{id}:remind` and `task:{id}:escalate:{n}`, and its wake calls `flowTasks.wake(target, at)`. A reminder due at `at` counts itself in `reminded`, plans the next one `remindMs` after `at` unless that falls at or past the deadline (then it was the last), and calls every callback of `flowTasks.onRemind(task => ...)`, where the application mails the assignees; a wake at a time that is no longer the task’s `nextRemindAt`, or of a task that is no longer open, does nothing, so the timer of a moved reminder finds nothing to do. `flowTasks.snooze(id, actor, delayMs)` is “remind me later”: it moves the next reminder to `delayMs` from now and answers the task, for an actor who may answer it (else the refusals of an answer: `TaskNotFoundError`, `TaskClosedError`, `TaskNotAssignedError`, `TaskRequesterError`). `delayMs` is a whole number of milliseconds from 1, else `ValidationError` (422, `$.delayMs`), checked before the task is read. A task without `remindMs` can be snoozed too: it is reminded once at that time, and no reminder follows. An escalation joins its assignees to the task’s (users, roles and groups, each once), adds its place to `escalatedSteps` (the places of the escalations that came, in the order they came), so `escalated` is their count, and calls every callback of `flowTasks.onEscalate(task => ...)`; its second wake does nothing. When the task opens it keeps its escalations in the order of `afterMs` (`TaskEscalation` each), whatever order the node lists them in, and the `n` of `task:{id}:escalate:{n}` is the place in that order. A delayer that runs late may wake a later escalation before an earlier one: the earlier one still comes and adds its assignees (since 0.1.11; before, `escalated` held the highest place that came and an earlier escalation woken after it was skipped). A callback that throws is logged as a warning, and the others still run. `flowEngine.check` refuses a `remindMs` that is no whole number from 1 and `escalations` that are not a list of `{ afterMs, assignees }`. Every button of a task is a decision someone takes, so a button that leads nowhere is a mistake of the flow: the `Task` connector says so with `isEveryPortConnected` of its `ConnectorSpec`, and `flowEngine.checkPublishing(blueprint)` (`check`, `checkCalls`, and an edge from every own port of such a node; what `flowBlueprints.publish` runs) refuses it with the developer error `leyyo.flow.engine.unconnected-port` (`flow`, `node`, `port` and a `fix` in its params). `check` and `start` alone still let a draft with a free button run, so a clerk can try it before it is complete. A deadline of two days should not run out over a weekend: `flowTasks.useCalendar(calendar)` makes the tasks opened from then on count `dueMs`, `remindMs`, the `afterMs` of escalations and the `delayMs` of a snooze in working time, wall-clock time without it. A `TaskCalendar` has one method, `add(from, ms)`, the moment `ms` of working time after `from`; `workdayCalendar(options)` makes one of working days and hours, a new one per call (`WorkdayOptions`: `days`, 0 for Sunday to 6 for Saturday, Monday to Friday by default; `startHour` 9 and `endHour` 18 by default; `utcOffsetMinutes`, the offset of local time from UTC, 0 by default and 180 for Istanbul; `holidays` as `YYYY-MM-DD` in local time). Time before the first hour starts at it, time after the last hour, on a weekend or on a holiday moves to the next working morning, and the offset is fixed: it does not follow summer time. The run still waits in wall-clock time: the wait of the deadline is the time from now to the `dueAt` the calendar gave. An audit asks who claimed, handed off and approved each claim, so every change of a task adds a `TaskLogEntry` (`{ at, kind, user?, detail? }`) to its `log`, oldest first, in the same write as the change: `kind` is one of `TaskLogKindItems` (`TaskLogKind`, FQN `leyyo.flow.engine.TaskLogKind`), `opened`, `claimed`, `released`, `delegated` (the user it went to in `detail`), `answered` (the button), `snoozed`, `reminded`, `escalated` (its place in the order of `afterMs`), `done` (the result), `expired`, `cancelled`. `flowTasks.onLogged((task, entry) => ...)` gets each entry once its change is written, for the application’s history, the `opened` entry first, once the new task is written (since 0.1.11; before, `opened` reached no callback); a callback that throws is logged as a warning while the others still run. leyyo draws nothing: the application shows the inbox, the form and the buttons.",
    examples: [
      {
        id: 'engine-tasks',
        title: 'An expense claim approved, rejected, voted on and left unanswered',
        intro:
          'The employee may not approve her own claim and never sees it in her inbox, a rejection needs a reason, a claim held by one person waits for them, one who hands it off answers it no more; a board vote needs two approvals but one veto; nobody answers in three days.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, toErrorResult } from '@leyyo/core';
import { flowConnectors, flowEngine, flowTasks, TaskStatusItems, type FlowTask, type TaskActor } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepOf()}
${buildersOf()}
const expense: BlueprintJson = {
  fqn: SHOP.of('ApproveExpense'),
  version: 1,
  nodes: [
    node(
      'approve',
      'leyyo.flow.engine.Task@1',
      {
        title: { en: 'Expense of {{$input.employee}}' },
        form: { type: 'object', properties: { comment: { type: 'string', maxLength: 200 } } },
        buttons: { reject: { required: ['reason'], isConfirmed: true } },
        assignees: { users: ['{{$input.manager}}'], roles: ['finance'] },
        requester: '{{$input.employee}}',
        dueMs: 3 * DAY,
      },
      [
        { name: 'approve', kind: 'positive', label: { en: 'Approve' } },
        { name: 'reject', kind: 'negative', label: { en: 'Reject' } },
      ],
    ),
    node('pay', 'velo.shop.Step@1'),
    node('tell', 'velo.shop.Step@1'),
    node('escalate', 'velo.shop.Step@1'),
  ],
  edges: [edge('approve', 'approve', 'pay'), edge('approve', 'reject', 'tell'), edge('approve', 'timeout', 'escalate')],
};
const mert: TaskActor = { user: 'mert', roles: ['finance'] };
const selin: TaskActor = { user: 'selin', roles: ['finance'] };
const aiko: TaskActor = { user: 'aiko', roles: ['finance'] }; // the employee, in finance too
const shownTask = (task: FlowTask | undefined) =>
  task && { status: task.status, title: task.title, buttons: task.buttons, assignees: task.assignees, requester: task.requester, quorum: task.quorum, result: task.result ?? null, answers: task.answers.map(({ at: _at, ...answer }) => answer) };
const refusalOf = async (work: Promise<unknown>) => {
  try {
    await work;
    return 'done';
  } catch (e) {
    const result = toErrorResult(e);
    if (result.ok) return result;
    const items = result.body['items'] as { params: unknown }[] | undefined;
    return { status: result.status, name: result.body.name, message: String(result.body.message).replace(/\\S+:approve:1/, '{task}'), ...(items === undefined ? {} : { items: items.map((i) => i.params) }) };
  }
};

const run = await flowEngine.start(expense, { input: { employee: 'aiko', manager: 'deniz' } });
const taskId = run.id + ':approve:1'; // the step key of the node's visit
out('the run waits', { status: run.status, waits: run.waits.map((w) => ({ node: w.node, signal: w.signal?.name, onTime: w.onTime })) });
out('the task', shownTask(await flowTasks.find(taskId)));
const inboxes = async () => ({
  mert: (await flowTasks.inbox(mert)).pagination.total,
  selin: (await flowTasks.inbox(selin)).pagination.total,
  aiko: (await flowTasks.inbox(aiko)).pagination.total, // the requester sees nothing
});
out("mert's inbox", (await flowTasks.inbox(mert, { limit: 20 })).pagination);
out('the inboxes', await inboxes());
out('aiko answers her own claim', await refusalOf(flowTasks.complete(taskId, aiko, 'approve')));
out('someone in sales', await refusalOf(flowTasks.claim(taskId, { user: 'ola', roles: ['sales'] })));
await flowTasks.claim(taskId, mert);
out('the inboxes while mert holds it', await inboxes());
out('selin while mert holds it', await refusalOf(flowTasks.complete(taskId, selin, 'approve')));
await flowTasks.release(taskId, mert);
out('a rejection without a reason', await refusalOf(flowTasks.complete(taskId, mert, 'reject', { comment: 'no receipt' })));
out('a button it lacks', await refusalOf(flowTasks.complete(taskId, mert, 'maybe')));
out('a comment too long for the form', await refusalOf(flowTasks.complete(taskId, mert, 'approve', { comment: 'x'.repeat(201) })));
await flowTasks.delegate(taskId, mert, 'selin');
const delegated = (await flowTasks.find(taskId))!;
out('handed to selin', { users: delegated.assignees.users, handedOff: delegated.handedOff, mertMayAnswer: flowTasks.mayAnswer(delegated, mert), selinMayAnswer: flowTasks.mayAnswer(delegated, selin) });
out('the inboxes after the delegation', await inboxes());
out('mert, in finance still, answers', await refusalOf(flowTasks.complete(taskId, mert, 'approve')));
out('selin rejects', shownTask(await flowTasks.complete(taskId, selin, 'reject', { reason: 'no receipt' })));
const after = await flowEngine.find(run.id);
const { at: _at, answers: _answers, ...pressed } = after?.outputs['approve'] as Record<string, unknown>;
out('the run went on by reject', { status: after?.status, visited: [...visited], approve: pressed });
out('answered again', await refusalOf(flowTasks.complete(taskId, selin, 'approve')));

visited.length = 0;
const board: BlueprintJson = { ...expense, fqn: SHOP.of('BoardVote'), nodes: [{ ...expense.nodes[0]!, inputs: { assignees: { groups: ['board'] }, quorum: 2, decisive: ['reject'] } }, ...expense.nodes.slice(1)] };
const member = (user: string): TaskActor => ({ user, groups: ['board'] });
const vote = await flowEngine.start(board);
out('one approval of two', (await flowTasks.complete(vote.id + ':approve:1', member('can'), 'approve')).status);
out('the second approval', (await flowTasks.complete(vote.id + ':approve:1', member('elif'), 'approve')).result);
const veto = await flowEngine.start(board);
out('one veto', (await flowTasks.complete(veto.id + ':approve:1', member('can'), 'reject', { reason: 'over budget' })).result);
out('visited', [...visited]);

visited.length = 0;
const late = await flowEngine.start(expense, { input: { employee: 'aiko', manager: 'deniz' } });
await flowEngine.wake(late.id, new Date(Date.now() + 4 * DAY)); // what the delayer does after three days
out('nobody answered in three days', { task: (await flowTasks.find(late.id + ':approve:1'))?.status, run: (await flowEngine.find(late.id))?.status, visited: [...visited] });
const withdrawn = await flowEngine.start(expense, { input: { employee: 'aiko', manager: 'deniz' } });
out('a task cancelled', (await flowTasks.cancel(withdrawn.id + ':approve:1')).result);
const stopped = await flowEngine.start(expense, { input: { employee: 'aiko', manager: 'deniz' } });
await flowEngine.cancel(stopped.id);
out('its run cancelled', (await flowTasks.find(stopped.id + ':approve:1'))?.status);
out('the statuses', TaskStatusItems);`,
      },
      {
        id: 'engine-task-reminders',
        title: 'A claim nobody answers: reminders, remind me later, an escalation',
        intro:
          'The manager is reminded daily until the three-day deadline and pushes one reminder back; after two days the finance lead may answer too. The delayer here only records what it is asked, and the example calls the wakes the delayer would call; times are shown in days from the opening of the task. Publishing refuses the flow once a button leads nowhere.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError, toErrorResult } from '@leyyo/core';
import { flowConnectors, flowEngine, flowTasks, type FlowTask, type TaskEscalation } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepOf()}
${buildersOf()}
const claim = (version: number, timers: Record<string, unknown>, edges = ['approve', 'reject']): BlueprintJson => ({
  fqn: SHOP.of('ApproveClaim'),
  version,
  nodes: [
    node(
      'approve',
      'leyyo.flow.engine.Task@1',
      { title: { en: 'Claim of {{$input.employee}}' }, assignees: { users: ['{{$input.manager}}'] }, requester: '{{$input.employee}}', dueMs: 3 * DAY, ...timers },
      [
        { name: 'approve', kind: 'positive' },
        { name: 'reject', kind: 'negative' },
      ],
    ),
    node('pay', 'velo.shop.Step@1'),
    node('tell', 'velo.shop.Step@1'),
  ],
  edges: [edge('approve', 'approve', 'pay'), edge('approve', 'reject', 'tell')].filter((e) => edges.includes(e.sourcePort)),
});
const asked: { target: string; at: string }[] = []; // main.ts: flowTasks.useDelayer(delayedDelayer('leyyo.flow.tasks', (target, at) => flowTasks.wake(target, at)))
flowTasks.useDelayer({ schedule: async (target, at) => void asked.push({ target, at }) });
const told: string[] = []; // what the application sent
flowTasks.onRemind((task) => void told.push('remind ' + (task.assignees.users ?? []).join(', ') + ' (' + String(task.reminded) + ')'));
flowTasks.onEscalate((task) => void told.push('escalated to ' + JSON.stringify(task.assignees)));

// Listed in any order: the task keeps them in the order of afterMs.
const escalations: TaskEscalation[] = [
  { afterMs: 2.5 * DAY, assignees: { users: ['cfo'] } },
  { afterMs: 2 * DAY, assignees: { roles: ['finance-lead'] } },
];
const run = await flowEngine.start(claim(1, { remindMs: DAY, escalations }), { input: { employee: 'aiko', manager: 'deniz' } });
const id = run.id + ':approve:1';
const opened = Date.parse((await flowTasks.find(id))!.createdAt);
const days = (at: string | undefined) => (at === undefined ? null : Math.round(((Date.parse(at) - opened) / DAY) * 10) / 10);
const at = (inDays: number) => new Date(opened + inDays * DAY).toISOString();
const timersOf = (task: FlowTask | undefined) => task && { nextRemindAt: days(task.nextRemindAt), reminded: task.reminded, escalated: task.escalated, escalatedSteps: task.escalatedSteps, assignees: task.assignees };
const plannedOf = () => asked.splice(0).map((a) => a.target.replace(id, '{task}') + ' at ' + String(days(a.at)));
const refusalOf = async (work: Promise<unknown>) => {
  try {
    await work;
    return 'done';
  } catch (e) {
    const result = toErrorResult(e);
    return result.ok ? result : { status: result.status, name: result.body.name };
  }
};

out('the task opened', timersOf(await flowTasks.find(id)));
out('its escalations, in days', (await flowTasks.find(id))?.escalations?.map((e) => e.afterMs / DAY));
out('the delayer was asked', plannedOf());
await flowTasks.wake('task:' + id + ':remind', at(1)); // what the delayer calls a day later
out('a day later', { task: timersOf(await flowTasks.find(id)), told: told.splice(0), planned: plannedOf() });
out('aiko snoozes her own claim', await refusalOf(flowTasks.snooze(id, { user: 'aiko' }, DAY)));
const ece = { user: 'ece', roles: ['finance-lead'] };
out('the finance lead before two days', await refusalOf(flowTasks.complete(id, ece, 'approve')));
out('a snooze of 0 ms', await refusalOf(flowTasks.snooze(id, { user: 'deniz' }, 0)));
const snoozed = await flowTasks.snooze(id, { user: 'deniz' }, 2.5 * DAY); // from now
out('deniz: remind me later', { task: timersOf(snoozed), planned: plannedOf() });
await flowTasks.wake('task:' + id + ':remind', at(2)); // the timer of the moved reminder
out('the old time of the reminder', told.splice(0));
await flowTasks.wake('task:' + id + ':escalate:0', at(2));
await flowTasks.wake('task:' + id + ':escalate:0', at(2)); // a second wake of the same escalation
out('after two days', { task: timersOf(await flowTasks.find(id)), told: told.splice(0) });
await flowTasks.wake('task:' + id + ':remind', snoozed.nextRemindAt!);
out('the snoozed reminder, the last before the deadline', { task: timersOf(await flowTasks.find(id)), told: told.splice(0), planned: plannedOf() });
await flowTasks.complete(id, ece, 'approve');
out('the finance lead approves', { run: (await flowEngine.find(run.id))?.status, visited: [...visited] });

// A task without remindMs reminds once, at the snoozed time.
const quiet = await flowEngine.start(claim(5, {}), { input: { employee: 'aiko', manager: 'deniz' } });
const quietId = quiet.id + ':approve:1';
plannedOf();
const later = await flowTasks.snooze(quietId, { user: 'deniz' }, DAY);
await flowTasks.wake('task:' + quietId + ':remind', later.nextRemindAt!);
await flowTasks.wake('task:' + quietId + ':remind', later.nextRemindAt!); // nothing more is planned
const quietTask = await flowTasks.find(quietId);
out('a task without remindMs, snoozed', { reminded: quietTask?.reminded, nextRemindAt: quietTask?.nextRemindAt ?? null, told: told.splice(0), planned: asked.splice(0).length });

// A delayer that runs late may wake the later escalation first: the earlier one still comes.
const slow = await flowEngine.start(claim(6, { escalations }), { input: { employee: 'aiko', manager: 'deniz' } });
const slowId = slow.id + ':approve:1';
await flowTasks.wake('task:' + slowId + ':escalate:1', at(2.5));
await flowTasks.wake('task:' + slowId + ':escalate:0', at(2)); // late
const slowTask = await flowTasks.find(slowId);
out('escalations woken out of order', { escalated: slowTask?.escalated, escalatedSteps: slowTask?.escalatedSteps, assignees: slowTask?.assignees, told: told.splice(0) });
asked.splice(0);

const checked = (work: () => unknown) => {
  try {
    work();
    return 'valid';
  } catch (e) {
    return e instanceof DeveloperError ? e.message : String(e);
  }
};
out('a remindMs of 0', checked(() => flowEngine.check(claim(2, { remindMs: 0 }))));
const free = claim(3, {}, ['approve']); // the reject button leads nowhere
out('check of a free button', checked(() => flowEngine.check(free)));
out(
  'publishing it',
  await flowEngine.checkPublishing(free).then(
    () => 'valid',
    (e: unknown) => (e instanceof DeveloperError ? { code: e.code, flow: e.params['flow'], node: e.params['node'], port: e.params['port'], fix: e.params['fix'] } : String(e)),
  ),
);
out('publishing the whole claim', await flowEngine.checkPublishing(claim(4, {})).then(() => 'valid'));`,
      },
      {
        id: 'engine-task-calendar',
        title: 'A claim due in two working days, and who did what',
        intro:
          'The shop works 9 to 18 in Istanbul, Monday to Friday, and Republic Day is off. First the calendar alone on fixed dates; then a claim whose deadline, reminder and escalation it counts, checked against the calendar since the task opens now. Its log keeps every change, and the history the application writes gets each entry once it is saved.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine, flowTasks, TaskLogKindItems, workdayCalendar } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const HOUR = 3_600_000;
const OFFSET = 180 * 60_000; // Istanbul, UTC+3
${stepOf()}
${buildersOf()}
const calendar = workdayCalendar({ startHour: 9, endHour: 18, utcOffsetMinutes: 180, holidays: ['2026-10-29'] });
const local = (at: Date | string) => {
  const shifted = new Date(new Date(at).getTime() + OFFSET);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][shifted.getUTCDay()] + ' ' + shifted.toISOString().slice(0, 16).replace('T', ' ');
};
const after = (from: string, hours: number) => local(calendar.add(new Date(from), hours * HOUR));
out('working time, in local time', {
  'Fri 2026-10-23 17:00 + 2 h': after('2026-10-23T14:00:00.000Z', 2),
  'Wed 2026-10-28 08:00 + 9 h': after('2026-10-28T05:00:00.000Z', 9),
  'Wed 2026-10-28 08:00 + 10 h (Thursday is off)': after('2026-10-28T05:00:00.000Z', 10),
  'Sat 2026-10-24 13:00 + 1 h': after('2026-10-24T10:00:00.000Z', 1),
});

flowTasks.useCalendar(calendar); // main.ts: the tasks opened from now on count working time
const asked: { target: string; at: string }[] = [];
flowTasks.useDelayer({ schedule: async (target, at) => void asked.push({ target, at }) });
const history: string[] = []; // what the application writes to its history
flowTasks.onLogged((_task, entry) => void history.push([entry.kind, entry.user, entry.detail].filter(Boolean).join(' ')));
const claim: BlueprintJson = {
  fqn: SHOP.of('ApproveClaim'),
  version: 1,
  nodes: [
    node(
      'approve',
      'leyyo.flow.engine.Task@1',
      {
        assignees: { users: ['deniz'] },
        dueMs: 18 * HOUR, // two working days
        remindMs: 9 * HOUR, // every working day
        escalations: [{ afterMs: 13 * HOUR, assignees: { roles: ['finance-lead'] } }],
      },
      [
        { name: 'approve', kind: 'positive' },
        { name: 'reject', kind: 'negative' },
      ],
    ),
    node('pay', 'velo.shop.Step@1'),
    node('tell', 'velo.shop.Step@1'),
  ],
  edges: [edge('approve', 'approve', 'pay'), edge('approve', 'reject', 'tell')],
};
const isWorkingTime = (at: string | undefined) => {
  const shifted = new Date(Date.parse(at ?? '') + OFFSET);
  const minutes = (shifted.getTime() % 86_400_000) / 60_000;
  return [1, 2, 3, 4, 5].includes(shifted.getUTCDay()) && minutes >= 9 * 60 && minutes <= 18 * 60;
};
const run = await flowEngine.start(claim);
const id = run.id + ':approve:1';
const opened = (await flowTasks.find(id))!;
const from = new Date(opened.createdAt);
const escalateAt = asked.find((a) => a.target.endsWith(':escalate:0'))?.at;
out('counted in working time', {
  dueAt: opened.dueAt === calendar.add(from, 18 * HOUR).toISOString(),
  nextRemindAt: opened.nextRemindAt === calendar.add(from, 9 * HOUR).toISOString(),
  escalation: escalateAt === calendar.add(from, 13 * HOUR).toISOString(),
  allInWorkingHours: [opened.dueAt, opened.nextRemindAt, escalateAt].every(isWorkingTime),
  runWaitsUntilTheDeadline: Math.abs(Date.parse(run.waits[0]?.until ?? '') - Date.parse(opened.dueAt ?? '')) < 1000,
});

await flowTasks.claim(id, { user: 'deniz' });
await flowTasks.release(id, { user: 'deniz' });
await flowTasks.delegate(id, { user: 'deniz' }, 'selin');
const snoozed = await flowTasks.snooze(id, { user: 'selin' }, 2 * HOUR);
out('snoozed for two working hours', isWorkingTime(snoozed.nextRemindAt));
await flowTasks.wake('task:' + id + ':remind', snoozed.nextRemindAt!); // what the delayer calls
await flowTasks.wake('task:' + id + ':escalate:0', escalateAt!);
await flowTasks.complete(id, { user: 'selin' }, 'approve');
const done = await flowTasks.find(id);
out('the log of the task', done?.log?.map((e) => [e.kind, e.user ?? '', e.detail ?? '']));
out('handed to onLogged', history);
out('every entry has a time', done?.log?.every((e) => !Number.isNaN(Date.parse(e.at))));

const other = await flowEngine.start(claim);
await flowTasks.cancel(other.id + ':approve:1');
out('a cancelled task', (await flowTasks.find(other.id + ':approve:1'))?.log?.map((e) => e.kind));
out('the kinds', TaskLogKindItems);`,
      },
    ],
    nest: 'Camunda has user tasks and a tasklist; n8n waits for a form or a webhook; Temporal leaves approvals to signals the application sends. In a NestJS service the inbox, the four eyes and the votes are written by hand.',
  },
  {
    id: 'tables',
    level: 'expert',
    principles: ['single-source', 'separation-of-concerns'],
    label: 'Tables: Lookup and DecisionTable',
    summary:
      'The pricing flow of the shop needs the tax rate of a country and the discount of a customer, and finance changes them more often than the flow. Two built-in transforms choose a value by a table, so business rules stay data that a person edits and a simulation tries. `leyyo.flow.engine.Lookup@1` takes a `key` (a string or a number, mostly a reference), a `table` and an optional `default`: it answers `{ value }` of the key, else `{ value }` of the default, else leaves by the port `missing` (`warning`) with `{ key }`. `leyyo.flow.engine.DecisionTable@1` takes `columns` (`{ name, value }`, the values its cells test, mostly references) and a `table` of `rows`, each `when` (a cell per column: `{ op, values }` with the operators of `If`, `eq`, `in`, `between`, `gte`, `starts`, ... and their `not-` forms, or `-` for any value) and `then` (the output). Its `hitPolicy` is `first` (the default; the `then` of the first row that holds), `all` (`{ results }`, the `then` of every row that holds) or `unique` (more than one row holding is a mistake of the table: the developer error `leyyo.flow.engine.ambiguous-table`, which fails the run); no row holding leaves by the port `no-match` (`warning`). A table sits in the node, or is named with its version (`velo.tax.Rates@2`) and read when the node runs from the `TableStore` the application attaches (`flowEngine.use({ tables: { find: (ref) => ... } })`), so several flows share one table that changes without touching them; a name the store does not know is the developer error `leyyo.flow.engine.unknown-table`, a node without a table `leyyo.flow.engine.missing-table`. `flowEngine.check` refuses a `Lookup` without a table and a `DecisionTable` without columns, with an unknown hit policy, a row on a column it does not have or an unknown operator; a named table is checked only when it is read. Finance publishes a new tax table every quarter, and a running flow must never see the table it was built on change: `entityTableStore(storage?)` of `@leyyo/flow-entity` is a `TableStore` (`EntityTableStore`) that keeps the named tables in the service’s database, one record `FlowTableRecord` (FQN `leyyo.flow.entity.FlowTableRecord`, no soft delete) per name with its version, its `id` the name and `table` the table as the node reads it, in the collection `flow_tables` of the entity store `main` (`EntityTableStorage`: `{ store?, tables? }` to change them). `save(ref, table)` keeps a version: a name without its version is the developer error `leyyo.flow.entity.invalid-table-ref`, a version kept already with the same contents does nothing, and other contents under it are `leyyo.flow.entity.changed-table`, since a change is a new version (`velo.tax.Rates@3`) and the flows that name the old one keep reading it. The contents are compared as canonical JSON (the keys of every object sorted, the items of a list in their order), so the same table with its keys in another order is the same table, as a store that keeps them in its own order (a `jsonb` column) needs, while a list in another order is other contents. Two pods saving the same new version at once end in one record, the second compared with it. `find(ref)` answers the table, or `undefined` for a version nobody saved, which the node then meets as `unknown-table`. The tables are attached like any store, `flowEngine.use({ tables: entityTableStore() })`; editing them is the application’s, through `save`.',
    examples: [
      {
        id: 'engine-tables',
        title: 'Tax and discount of an order',
        intro:
          'The tax rate by country and the discount rules are tables the shop keeps by name; a country the table lacks and an order no rule fits take ports of their own.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepOf()}
${buildersOf()}
const discounts = {
  hitPolicy: 'first',
  rows: [
    { when: { tier: { op: 'eq', values: ['vip'] }, total: '-' }, then: { percent: 15 } },
    { when: { tier: '-', total: { op: 'gte', values: [500] } }, then: { percent: 10 } },
  ],
};
const tables = new Map<string, unknown>([
  ['velo.tax.Rates@2', { TR: 0.2, NL: 0.21, DE: 0.19 }],
  ['velo.shop.Discounts@1', discounts],
]);
flowEngine.use({ tables: { find: async (ref) => tables.get(ref) } }); // main.ts: the shop's own table store

const price: BlueprintJson = {
  fqn: SHOP.of('Price'),
  version: 1,
  nodes: [
    node('tax', 'leyyo.flow.engine.Lookup@1', { key: '{{$input.country}}', table: 'velo.tax.Rates@2' }),
    node('discount', 'leyyo.flow.engine.DecisionTable@1', {
      columns: [
        { name: 'tier', value: '{{$input.tier}}' },
        { name: 'total', value: '{{$input.total}}' },
      ],
      table: 'velo.shop.Discounts@1',
    }),
    node('ask-finance', 'velo.shop.Step@1'),
    node('full-price', 'velo.shop.Step@1'),
  ],
  edges: [edge('tax', 'default', 'discount'), edge('tax', 'missing', 'ask-finance'), edge('discount', 'no-match', 'full-price')],
};
const priced = async (input: unknown) => {
  visited.length = 0;
  const run = await flowEngine.start(price, { input });
  return { tax: run.outputs['tax'], discount: run.outputs['discount'] ?? null, visited: [...visited] };
};
out('a VIP in Türkiye', await priced({ country: 'TR', tier: 'vip', total: 120 }));
out('a large order in Germany', await priced({ country: 'DE', tier: 'basic', total: 900 }));
out('a small order', await priced({ country: 'NL', tier: 'basic', total: 40 }));
out('a country the table lacks', await priced({ country: 'JP', tier: 'basic', total: 40 }));

const inNode = (version: number, inputs: Record<string, unknown>, connector = 'leyyo.flow.engine.DecisionTable@1'): BlueprintJson => ({ fqn: SHOP.of('Rules'), version, nodes: [node('rule', connector, inputs)], edges: [] });
const vipLarge = [
  { name: 'tier', value: 'vip' },
  { name: 'total', value: 900 },
];
out('hit policy all', (await flowEngine.start(inNode(1, { columns: vipLarge, table: { ...discounts, hitPolicy: 'all' } }))).outputs['rule']);
const unique = await flowEngine.start(inNode(2, { columns: vipLarge, table: { ...discounts, hitPolicy: 'unique' } }));
out('hit policy unique, two rows hold', { status: unique.status, error: unique.error });
out('a default in the node', (await flowEngine.start(inNode(3, { key: 'JP', table: { TR: 0.2 }, default: 0.18 }, 'leyyo.flow.engine.Lookup@1'))).outputs['rule']);
out('a name the store lacks', (await flowEngine.start(inNode(4, { key: 'TR', table: 'velo.tax.Rates@9' }, 'leyyo.flow.engine.Lookup@1'))).error);

const checkOf = (blueprint: BlueprintJson) => {
  try {
    flowEngine.check(blueprint);
    return 'valid';
  } catch (e) {
    return e instanceof DeveloperError ? e.message : String(e);
  }
};
out('an unknown hit policy', checkOf(inNode(5, { columns: vipLarge, table: { hitPolicy: 'any', rows: [] } })));
out('a row on a column it lacks', checkOf(inNode(6, { columns: vipLarge, table: { rows: [{ when: { country: '-' }, then: {} }] } })));`,
      },
      {
        id: 'engine-entity-tables',
        title: 'Tax tables that finance changes: entityTableStore',
        intro:
          'Finance saves the rates of the second quarter, then of the third as a new version; the flow built on the old version keeps it. On the memory entity store, as a service would on its database.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { EntityStoreHost, entityStores } from '@leyyo/entity';
import { MemoryEntityStore } from '@leyyo/entity/testing';
import { entityTableStore } from '@leyyo/flow-entity';
import { flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test';

const SHOP = defineNamespace('velo.shop');
const app = await testKit.app({ classes: [EntityStoreHost], setup: () => void MemoryEntityStore.create().attach() });
const tables = entityTableStore(); // the collection flow_tables of the store main
flowEngine.use({ tables }); // main.ts

const codeOf = (work: Promise<unknown>) =>
  work.then(
    () => 'saved',
    (e: unknown) => (e instanceof DeveloperError ? { code: e.code, message: e.message } : String(e)),
  );
const tax = (version: number, table: string): BlueprintJson => ({
  fqn: SHOP.of('Tax'),
  version,
  nodes: [{ id: 'tax', connector: 'leyyo.flow.engine.Lookup@1', inputs: { key: '{{$input.country}}', table } }],
  edges: [],
});
const rateOf = async (blueprint: BlueprintJson, country: string) => {
  const run = await flowEngine.start(blueprint, { input: { country } });
  return run.status === 'completed' ? run.outputs['tax'] : run.error;
};

await tables.save('velo.tax.Rates@2', { TR: 0.2, NL: 0.21 });
out('the same rates saved again', await codeOf(tables.save('velo.tax.Rates@2', { TR: 0.2, NL: 0.21 })));
out('version 2 changed', await codeOf(tables.save('velo.tax.Rates@2', { TR: 0.18, NL: 0.21 })));
out('the same rates, keys in another order', await codeOf(tables.save('velo.tax.Rates@2', { NL: 0.21, TR: 0.2 })));
out('a name without its version', await codeOf(tables.save('velo.tax.Rates', { TR: 0.18 })));
await tables.save('velo.tax.Rates@3', { TR: 0.18, NL: 0.21 }); // the third quarter
out('the flow on version 2', await rateOf(tax(1, 'velo.tax.Rates@2'), 'TR'));
out('the flow on version 3', await rateOf(tax(2, 'velo.tax.Rates@3'), 'TR'));
out('a version nobody saved', { found: (await tables.find('velo.tax.Rates@9')) ?? null, run: await rateOf(tax(3, 'velo.tax.Rates@9'), 'TR') });
const records = await entityStores.get().collection('flow_tables').find({ isConsistent: true });
out('the records', records.map((r) => ({ id: r.value['id'], table: r.value['table'] })));
await app.stop();`,
      },
    ],
    nest: 'Camunda evaluates DMN decision tables with FEEL; n8n has no table node and maps values with code. A NestJS service keeps such rules in code or in a rules engine of its own.',
  },
  {
    id: 'expressions',
    level: 'expert',
    principles: ['secure-by-default', 'separation-of-concerns'],
    label: 'Expressions: @leyyo/flow-expression',
    summary:
      "The total of an order and the line of its invoice cannot come from a mapping or a table. `@leyyo/flow-expression` computes them with JSONata, a safe language that computes values from the values it is given, without `eval`. Importing the package attaches the node `leyyo.flow.expression.Expression@1` (a `transform`, no side effects): its `expression` reads only its `values` (`$` and its fields by name), which references fill (`{ items: '{{$input.items}}' }`), and it answers `{ value }`. `flowExpressions.evaluate(expression, values)` does the same in code (a missing path answers `null`, JSONata’s sequences come back as plain JSON), and `flowExpressions.check(expression)` answers the problem of one (`does not compile at 20: ...`, `is longer than 4000 characters`) or `undefined`. `flowEngine.check` asks the node’s `check`, so a broken or too long expression is refused when the flow is checked, as `leyyo.flow.engine.invalid-blueprint`; `evaluate` of such an expression is the developer error `leyyo.flow.expression.invalid`. An expression that fails on its values (a text where a number is needed) is `ExpressionFailedError` (422, FQN `leyyo.flow.expression.ExpressionFailedError`, with the `position`, the `reason` and JSONata’s own code as `jsonata`), a failure at run time that takes the node’s `error` edge. Compiled expressions are kept, 500 at most, the oldest dropped first. The `expression` is a literal input of the node (`literalInputs`, see references): it is never filled, and `flowEngine.check` refuses `{{` in it (`has a reference in expression, which is never filled`), also inside a quoted text, so a value of the run reaches an expression only through `values`, as data, never as part of the expression (a rate a customer sent cannot turn into `$sum(...)`).",
    examples: [
      {
        id: 'engine-expressions',
        title: 'The total and the invoice line of an order',
        intro:
          'Two Expression nodes, the second reading the first; the same in code; a broken expression and one holding a reference are refused by the check, a failing one is an error of its own.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowEngine } from '@leyyo/flow-engine';
import { ExpressionFailedError, flowExpressions } from '@leyyo/flow-expression';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const items = [
  { price: 12, qty: 2 },
  { price: 15, qty: 2 },
];
const invoice: BlueprintJson = {
  fqn: SHOP.of('Invoice'),
  version: 1,
  nodes: [
    node('total', 'leyyo.flow.expression.Expression@1', { expression: '$sum(items.(price * qty))', values: { items: '{{$input.items}}' } }),
    node('line', 'leyyo.flow.expression.Expression@1', { expression: '"Order " & order & ": " & $string(total) & " EUR"', values: { order: '{{$input.orderId}}', total: '{{total.value}}' } }),
  ],
  edges: [edge('total', 'default', 'line')],
};
const run = await flowEngine.start(invoice, { input: { orderId: 'R-1042', items } });
out('the nodes', { total: run.outputs['total'], line: run.outputs['line'] });
out('in code', await flowExpressions.evaluate('$sum(items.(price * qty))', { items }));
out('a missing path', await flowExpressions.evaluate('customer.name', {}));
out('the check of a broken one', flowExpressions.check('$sum(items.(price * '));

const checkOf = (blueprint: BlueprintJson) => {
  try {
    flowEngine.check(blueprint);
    return 'valid';
  } catch (e) {
    return e instanceof DeveloperError ? e.message : String(e);
  }
};
out('the flow check', checkOf({ ...invoice, version: 2, nodes: [node('total', 'leyyo.flow.expression.Expression@1', { expression: '$sum(items.(price * ' })], edges: [] }));
out(
  'a reference inside the expression',
  checkOf({ ...invoice, version: 3, nodes: [node('rate', 'leyyo.flow.expression.Expression@1', { expression: 'total * "{{$input.rate}}"', values: { total: 10 } })], edges: [] }),
);
out(
  'failing on its values',
  await flowExpressions.evaluate('items + 1', { items: 'two' }).catch((e: unknown) => (e instanceof ExpressionFailedError ? { message: e.message, jsonata: e.params['jsonata'] } : String(e))),
);`,
      },
    ],
    nest: 'n8n expressions are JavaScript in a sandbox (`{{ $json.total * 1.2 }}`); Camunda uses FEEL. A NestJS service writes such computations as code.',
  },
  {
    id: 'code',
    level: 'guru',
    principles: ['secure-by-default', 'defense-in-depth'],
    label: 'Code in a sandbox: @leyyo/flow-code',
    summary:
      'Code typed into an editor and kept in a database is remote code execution unless it is isolated: whoever reaches the editor runs code on the server, reaches other tenants and the secrets, and can block a pod with a loop; `node:vm` is no security boundary. The first answer is a transform connector written in the repository (reviewed, tested, listed by the editor like any node). For the rare case where people outside the team must write code (a partner mapping its own order format), `@leyyo/flow-code` runs JavaScript in QuickJS on WebAssembly, and it is off by default: until `flowCode.enable(limits?)` the node `leyyo.flow.code.Code@1` is not attached, so `flowEngine.check` refuses a blueprint that uses it, and `flowCode.run` is the developer error `leyyo.flow.code.disabled`. `enable` takes `CodeLimits`, `timeoutMs` (100) and `memoryBytes` (16 MiB), and called again it changes them; `isEnabled` tells whether it is on. The node’s `code` is the body of a function of `input` (its other input, mostly `{{$input}}`), and what it returns goes out as JSON, `{ value }` (by JSON’s rules: nothing returned, `undefined` or a function is `null`, in a list a function or `undefined` is `null`, in an object such a field is left out; a value with a cycle is `CodeFailedError`); `flowCode.run(code, input)` does the same in code. Every run gets a fresh runtime with no network, no files, no timers and no host objects (`process`, `require`, `fetch`, `setTimeout` and `console` are undefined) and a 512 KiB stack; one that passes its time, memory or stack limit is stopped with `CodeLimitError` (422, `limit`: `time`, `memory` or `stack`), one that throws is `CodeFailedError` (422, with the `name` and `reason` of its error), both failures at run time that take the node’s `error` edge. `flowEngine.check` refuses empty code and code longer than 20000 characters. `flowCode.permission` names the permission, `leyyo.flow.code.write`, that the application’s access control grants only to those who may write code into a blueprint, checked where blueprints are saved; leyyo names it and checks nothing. The `code` is a literal input (`literalInputs`, see references): references fill `input` only, never the code, and `flowEngine.check` refuses `{{` in the code (`has a reference in code, which is never filled`), so a value of the run reaches the code as data and a customer’s name that holds `" + ... + "` stays text.',
    examples: [
      {
        id: 'engine-code',
        title: 'A partner’s mapping, run in a sandbox',
        intro:
          'Off until the application switches it on; then the node maps the order, and a loop, a memory hog or a throw stops with an error of its own; a value of the run is data, and a reference in the code is refused.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { CodeFailedError, CodeLimitError, flowCode } from '@leyyo/flow-code';
import { flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const mapPartner: BlueprintJson = {
  fqn: SHOP.of('MapPartnerOrder'),
  version: 1,
  nodes: [node('map', 'leyyo.flow.code.Code@1', { code: 'return { ref: input.id.toUpperCase(), lines: input.items.length };', input: '{{$input}}' })],
  edges: [],
};
const checkOf = (blueprint: BlueprintJson) => {
  try {
    flowEngine.check(blueprint);
    return 'valid';
  } catch (e) {
    return e instanceof DeveloperError ? e.message : String(e);
  }
};
const failureOf = (work: Promise<unknown>) =>
  work.then(
    (value) => ({ value }),
    (e: unknown) => (e instanceof CodeLimitError || e instanceof CodeFailedError ? { error: e.constructor.name, message: e.message } : e instanceof DeveloperError ? { code: e.code } : String(e)),
  );

out('before enable', { isEnabled: flowCode.isEnabled, check: checkOf(mapPartner), run: await failureOf(flowCode.run('return 1;')) });
flowCode.enable({ timeoutMs: 100, memoryBytes: 2 * 1024 * 1024 }); // main.ts, only where partners write code
out('switched on', { isEnabled: flowCode.isEnabled, permission: flowCode.permission });
const run = await flowEngine.start(mapPartner, { input: { id: 'p-7', items: ['chain', 'brake'] } });
out('the node', { status: run.status, map: run.outputs['map'] });
out('nothing of the host', await flowCode.run('return [typeof process, typeof require, typeof fetch, typeof setTimeout, typeof console];'));
out('a loop that never ends', await failureOf(flowCode.run('while (true) {}')));
out('a memory hog', await failureOf(flowCode.run('const parts = []; while (true) parts.push(new Array(100000).fill(7));')));
out('a throw', await failureOf(flowCode.run('throw new TypeError("no id in " + JSON.stringify(input));', { order: 7 })));
out('empty code', checkOf({ ...mapPartner, version: 2, nodes: [node('map', 'leyyo.flow.code.Code@1', { code: '  ' })] }));
out('nothing returned', await flowCode.run('const lines = input.items.length;', { items: [] }));
out('what JSON cannot keep', [
  await flowCode.run('return function () {};'),
  await flowCode.run('return undefined;'),
  await flowCode.run('return { f: function () {}, list: [function () {}, undefined] };'),
]);

const greet = (version: number, code: string): BlueprintJson => ({
  fqn: SHOP.of('GreetPartner'),
  version,
  nodes: [node('greet', 'leyyo.flow.code.Code@1', { code, input: { name: '{{$input.name}}' } })],
  edges: [],
});
const greeted = await flowEngine.start(greet(1, 'return "Hi " + input.name;'), { input: { name: '" + (1+1) + "' } });
out('a name that looks like code', greeted.outputs['greet']);
out('a reference inside the code', checkOf(greet(2, 'return "Hi {{$input.name}}";')));`,
      },
    ],
    nest: 'n8n runs its Code node in a JavaScript sandbox of Node.js; Node-RED runs function nodes in `vm`; Temporal runs no code typed by users at all.',
  },
  {
    id: 'simulation',
    level: 'expert',
    principles: ['separation-of-concerns', 'fail-fast'],
    label: 'Trying a flow: flowEngine.simulate',
    summary:
      'The clerk who builds the confirmation flow wants to see what happens when the email bounces, without mailing a customer, waiting a day or reading the signing key. `flowEngine.simulate(blueprint, options)` (`SimulateOptions`: `input`, `ctx`, `settings`, `samples`, `scenario`, `maxSteps`) checks the blueprint and runs it on a store in memory of its own; the engine’s stores, queue and delayer are never touched. `samples` are named answers per node id (`NodeSample`: an `output` and the `port` to leave by, `default` when missing, or an `error` with its `name`, an error’s FQN, and `message`), and `scenario` picks one per node (the node’s first sample when missing); a list of samples answers one visit each, its last one kept for the visits after it. A node with a sample never runs. A node with side effects (`sideEffects: true`, a trigger aside) and no sample answers the first `examples` of its connector’s output schema, else fails with `leyyo.flow.engine.no-sample`; a node without side effects runs for real (transforms and logic), with `<secret:KEY>` in place of every secret it names, so no secret is read. A wait with a time passes at once by its time port; a wait for a signal that no sample answers ends the simulation `waiting`. The answer is a `Simulation`: its `status` (`failed` also when it reached `maxSteps`, 1000 by default), every step (`SimulationStep`: `node`, `visit`, the `input` with its references filled when the node ran, its literal inputs left as written like in a run, the `port` and `output` or the `error`, `isSampled`, and `isWaiting` with no port for a step that waits for a time or a signal), the `outputs` by node id, the `error` that ended it, the nodes it never reached (`unreached`), and the `problems`: a sample that misses its connector’s output schema or leaves by a port the node lacks, a node with side effects and no sample, a wait nobody answers, the step limit. The scenario is checked whole before anything runs: a name for a sample the node does not have, or for a node without samples, is the developer error `leyyo.flow.engine.unknown-sample` (`node` and `sample` in its params), whether the run would reach that node or not. The same samples give the same trace, so a scenario of the editor is a test in CI too. A step that changed what its node keeps for its next visits shows it as `state` (the list and the next index of a `Foreach`, the arrivals counted by a `Merge`); a step that left it as it was has none. Trying every failure by hand misses some, so `flowEngine.scenarios(blueprint, samples)` makes them: one `SimulationScenario` (`{ name, scenario }`, the name `{node}:{sample}`) for every sample that leaves by a port of a `negative` or `error` kind (the port’s kind as `flowConnectors.portKindOf` reads it, a node’s own ports included), or fails with an `error`; a list of samples counts by its first. A `warning` port (a `Lookup`’s `missing`, a task’s `timeout`) is no failure here. Each scenario is a `simulate` of its own, so a CI job runs them all. A flow that calls another (`FlowCall`) has side effects, so without a sample it fails with `no-sample`; `callees` (by `fqn@version`, each with the `samples`, `scenario` and `maxSteps` of that flow) simulates the callee with its own samples instead, when the call has no sample of its own: the callee must be kept in the blueprint store (else the problem `the flow …, which … calls, is not kept`, and the call has no sample), it gets the call’s `input` and the caller’s `ctx` and `settings`, its problems join the caller’s (`in velo.shop.Charge@1: …`), and its whole `Simulation` is the call step’s `callee`; a callee that completes leaves by `default` with its outputs by node id, as a real call does, and one that fails leaves by `error`. A callee that ends `waiting` (it waits for a signal no sample of its own answers) is a gap of the samples, not a failure of the flow: the call step fails with `leyyo.flow.engine.no-sample` (`The flow … did not end: waiting`) as a developer error, which takes no `error` edge and fails the simulation, so a missing sample is never mistaken for a path of the flow (since 0.1.9). The samples are test data of a flow, so they travel with it: `flowBlueprints.saveSamples(ref, samples)` of `@leyyo/flow-entity` keeps them with a kept version, whatever its status (they are not part of the flow, which never changes once published), and `flowBlueprints.find(ref)` answers them as `samples`; a version nobody kept is `RecordNotFoundError` (see drafts, published and archived versions).',
    examples: [
      {
        id: 'engine-simulate',
        title: 'The confirmation of an order, tried four ways',
        intro:
          'The email delivered, bounced, failing and answering a port it does not have; the payment wait answered by a sample; nothing is sent.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine, type Simulation } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const sent: string[] = []; // what really went out
flowConnectors.attach({
  fqn: SHOP.of('Format'),
  version: 1,
  kind: 'transform',
  sideEffects: false,
  secrets: ['SIGNING_KEY'],
  execute: ({ input, secrets }) => ({ output: { text: (input as { text: string }).text, signedWith: secrets['SIGNING_KEY'] } }),
});
flowConnectors.attach({
  fqn: SHOP.of('SendEmail'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  ports: [{ name: 'bounced', kind: 'negative' }],
  output: { type: 'object', properties: { messageId: { type: 'string' } }, required: ['messageId'] },
  execute: () => {
    sent.push('an email');
    return { output: { messageId: 'm-1' } };
  },
});
flowConnectors.attach({
  fqn: SHOP.of('SendSms'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  output: { type: 'object', properties: { delivered: { type: 'boolean' } }, examples: [{ delivered: true }] }, // the answer of a simulation without a sample
  execute: () => {
    sent.push('an SMS');
    return { output: { delivered: true } };
  },
});
const confirm: BlueprintJson = {
  fqn: SHOP.of('Confirm'),
  version: 1,
  nodes: [
    node('text', 'velo.shop.Format@1', { text: 'Your order {{$input.orderId}}' }),
    node('mail', 'velo.shop.SendEmail@1', { to: '{{$input.email}}', text: '{{text.text}}' }),
    node('later', 'leyyo.flow.engine.Delay@1', { delayMs: 86_400_000 }),
    node('sms', 'velo.shop.SendSms@1', { text: '{{text.text}}' }),
    node('paid', 'leyyo.flow.engine.Wait@1', { signal: 'order-paid', key: '{{$input.orderId}}' }),
  ],
  edges: [edge('text', 'default', 'mail'), edge('mail', 'bounced', 'later'), edge('later', 'default', 'sms'), edge('mail', 'default', 'paid')],
};
const samples = {
  mail: {
    delivered: { output: { messageId: 'm-sample' } },
    bounced: { port: 'bounced', output: { messageId: 'none' } },
    down: { error: { name: 'leyyo.core.ServiceUnavailableError', message: 'The mail service is down' } },
    odd: { port: 'opened', output: { id: 7 } },
  },
};
const traceOf = (simulation: Simulation) => ({
  status: simulation.status,
  steps: simulation.steps.map((s) => s.node + ' ' + (s.isSampled ? 'sampled' : 'ran') + ' ' + (s.error?.name ?? (s.isWaiting === true ? 'waiting' : s.port))),
  unreached: simulation.unreached,
  problems: simulation.problems,
});
const input = { orderId: 'R-1042', email: 'aiko@mail.example' };
out('delivered', traceOf(await flowEngine.simulate(confirm, { input, samples })));
const bounced = await flowEngine.simulate(confirm, { input, samples, scenario: { mail: 'bounced' } });
out('bounced', traceOf(bounced));
out('the step of the text', bounced.steps[0]);
out('the step of the delay', bounced.steps.find((s) => s.node === 'later'));
out('the mail service down', traceOf(await flowEngine.simulate(confirm, { input, samples, scenario: { mail: 'down' } })));
out('a sample that does not fit', traceOf(await flowEngine.simulate(confirm, { input, samples, scenario: { mail: 'odd' } })));
out('no sample for the mail', traceOf(await flowEngine.simulate(confirm, { input })));
out('the payment answered too', traceOf(await flowEngine.simulate(confirm, { input, samples: { ...samples, paid: { paid: { output: { amount: 950 } } } } })));
out(
  'a scenario naming a sample nobody gave',
  await flowEngine.simulate(confirm, { input, samples, scenario: { mail: 'opened' } }).catch((e: unknown) => (e instanceof DeveloperError ? { code: e.code, message: e.message } : String(e))),
);
out(
  'a scenario for a node without samples',
  await flowEngine.simulate(confirm, { input, samples, scenario: { sms: 'delivered' } }).catch((e: unknown) => (e instanceof DeveloperError ? { code: e.code, message: e.message } : String(e))),
);
out('what really went out', sent);`,
      },
      {
        id: 'engine-simulate-scenarios',
        title: 'Every failure of an order flow, its payment flow included',
        intro:
          'The order flow calls the payment flow, packs each line and mails the customer. The payment flow is simulated with its own samples, a second version of it that ends waiting fails the simulation instead of taking the `error` edge, the loop shows its state, and the scenarios of failures come from the samples.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine, type Simulation } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const sent: string[] = []; // what really went out
for (const [name, port] of [
  ['ChargeCard', 'declined'],
  ['SendEmail', 'bounced'],
]) {
  flowConnectors.attach({
    fqn: SHOP.of(name!),
    version: 1,
    kind: 'action',
    sideEffects: true,
    ports: [{ name: port!, kind: 'negative' }],
    execute: () => {
      sent.push(name!);
      return { output: {} };
    },
  });
}
flowConnectors.attach({ fqn: SHOP.of('Pack'), version: 1, kind: 'action', sideEffects: false, execute: ({ input }) => ({ output: { packed: (input as { item: string }).item } }) });
const charge: BlueprintJson = { fqn: SHOP.of('Charge'), version: 1, nodes: [node('card', 'velo.shop.ChargeCard@1', { amount: '{{$input.amount}}' })], edges: [] };
await flowEngine.activate(charge); // published: kept in the blueprint store
const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 1,
  nodes: [
    node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Charge@1', input: { amount: '{{$input.total}}' } }),
    node('lines', 'leyyo.flow.engine.Foreach@1', { items: '{{$input.lines}}' }),
    node('pack', 'velo.shop.Pack@1', { item: '{{lines.item}}' }),
    node('mail', 'velo.shop.SendEmail@1', { to: '{{$input.email}}' }),
    node('sorry', 'velo.shop.SendEmail@1', { to: '{{$input.email}}' }),
  ],
  edges: [edge('pay', 'default', 'lines'), edge('pay', 'error', 'sorry'), edge('lines', 'each', 'pack'), edge('pack', 'default', 'lines'), edge('lines', 'done', 'mail')],
};
const samples = {
  mail: { sent: { output: { messageId: 'm-sample' } }, bounced: { port: 'bounced', output: { messageId: 'none' } } },
  sorry: { sent: { output: { messageId: 'm-sorry' } } },
};
const card = { paid: { output: { paymentId: 'p-sample' } }, down: { error: { name: 'leyyo.core.ServiceUnavailableError', message: 'The card service is down' } } };
const traceOf = (simulation: Simulation) => ({
  status: simulation.status,
  steps: simulation.steps.map((s) => s.node + ' ' + (s.isSampled ? 'sampled' : 'ran') + ' ' + (s.error?.name ?? s.port)),
  problems: simulation.problems,
});
const input = { total: 950, email: 'aiko@mail.example', lines: ['chain', 'brake'] };

const paid = await flowEngine.simulate(order, { input, samples, callees: { 'velo.shop.Charge@1': { samples: { card } } } });
const pay = paid.steps.find((s) => s.node === 'pay')!;
out('the payment flow with its own samples', { ...traceOf(paid), pay: { port: pay.port, output: pay.output, callee: traceOf(pay.callee!) } });
out(
  'the states of the loop',
  paid.steps.filter((s) => s.node === 'lines').map((s) => ({ port: s.port, state: s.state ?? null })),
);
const down = await flowEngine.simulate(order, { input, samples, callees: { 'velo.shop.Charge@1': { samples: { card }, scenario: { card: 'down' } } } });
out('the card service down in the payment flow', traceOf(down));
out('no samples for the payment flow', traceOf(await flowEngine.simulate(order, { input, samples })));
// Version 2 of the payment waits for the bank's confirmation, which no sample answers.
await flowEngine.activate({ ...charge, version: 2, nodes: [...charge.nodes, node('confirmed', 'leyyo.flow.engine.Wait@1', { signal: 'card-confirmed', key: '{{$input.amount}}' })], edges: [edge('card', 'default', 'confirmed')] });
const toV2 = { ...order, version: 2, nodes: order.nodes.map((n) => (n.id === 'pay' ? { ...n, inputs: { ...n.inputs, flow: 'velo.shop.Charge@2' } } : n)) };
out('a payment flow that ends waiting', traceOf(await flowEngine.simulate(toV2, { input, samples, callees: { 'velo.shop.Charge@2': { samples: { card } } } })));

const withPay = { ...samples, pay: { charged: { output: { card: { paymentId: 'p-1' } } }, failed: { error: { name: 'velo.shop.ChargeFailedError', message: 'The charge failed' } } } };
const scenarios = flowEngine.scenarios(order, withPay);
out('the scenarios of failures', scenarios);
for (const { name, scenario } of scenarios) out(name, traceOf(await flowEngine.simulate(order, { input, samples: withPay, scenario })));
out('what really went out', sent);`,
      },
    ],
    nest: 'n8n runs a workflow with pinned data on chosen nodes; Temporal replays histories in tests; Camunda has test coverage tools for BPMN. None of them is a call of the engine that answers a trace.',
  },
  {
    id: 'ids-metrics',
    level: 'expert',
    principles: ['ubiquitous-language'],
    label: 'Made ids and metrics',
    summary:
      'An editor adds nodes without asking for a name, and samples, runs and calls refer to a node by its id for good. `blueprintIds` makes those ids: `addNode(blueprint, node)` and `addEdge(blueprint, edge)` add a node or an edge without an id as `node-{n}` or `edge-{n}` (with an id given, as it is) and answer the new blueprint; `next(blueprint, kind)` answers the next id and the blueprint with its counter moved on. The counter of each kind is kept in the blueprint (`counters` of `BlueprintJson`), skips ids taken by hand and never gives a number again, also after its node was removed. The engine counts its work through `metricFactory` of `@leyyo/core` (`flowMetrics`, made at their first use; nothing is measured until the application plugs a metrics package into the core, `@leyyo/app-infra`): `flow_steps_total` (`flow`, `connector`, `port`, `port_kind`) counts every step that left a node, `port_kind` being the kind of the port it left by (`error` for a failed step), so a dashboard counts the negative and error outcomes of every flow; a hold or a wait is not a step that left. `flow_runs_total` (`flow`, `status`) counts the runs that ended: `completed`, `failed`, `cancelled`. `flowMetrics.step`, `countStep` and `finished` are what the engine calls; an application calls none of them.',
    examples: [
      {
        id: 'engine-ids-metrics',
        title: 'Ids an editor makes, and the outcomes a dashboard counts',
        intro:
          'A node given an id by hand is skipped, a removed one is never given again; two runs of the confirmation count their steps by the kind of their port.',
        kind: 'run',
        logs: false,
        code: `import { defineNamespace, metricFactory, ServiceUnavailableError, type MetricLabels } from '@leyyo/core';
import { blueprintIds, flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
let blueprint: BlueprintJson = { fqn: SHOP.of('Confirm'), version: 1, nodes: [], edges: [] };
blueprint = blueprintIds.addNode(blueprint, { connector: 'velo.shop.SendEmail@1', inputs: { to: '{{$input.email}}' } });
blueprint = blueprintIds.addNode(blueprint, { id: 'node-2', connector: 'velo.shop.SendSms@1', inputs: {} }); // named by hand
blueprint = blueprintIds.addNode(blueprint, { connector: 'velo.shop.SendSms@1', inputs: {} });
blueprint = { ...blueprint, nodes: blueprint.nodes.filter((n) => n.id !== 'node-3') }; // removed in the editor
blueprint = blueprintIds.addNode(blueprint, { connector: 'velo.shop.OpenIncident@1', inputs: {} });
blueprint = blueprintIds.addEdge(blueprint, { source: 'node-1', sourcePort: 'bounced', target: 'node-2' });
blueprint = blueprintIds.addEdge(blueprint, { source: 'node-1', sourcePort: 'error', target: 'node-4' });
out('the ids', { nodes: blueprint.nodes.map((n) => n.id), edges: blueprint.edges.map((e) => e.id), counters: blueprint.counters, next: blueprintIds.next(blueprint, 'node').id });

const counted = new Map<string, number>(); // main.ts: import '@leyyo/app-infra'
metricFactory.use({
  createCounter: (spec) => ({
    inc: (labels: MetricLabels, value = 1) => void counted.set(spec.name + ' ' + JSON.stringify(labels), (counted.get(spec.name + ' ' + JSON.stringify(labels)) ?? 0) + value),
    dec: () => undefined,
    observe: () => undefined,
  }),
  createHistogram: () => ({ inc: () => undefined, dec: () => undefined, observe: () => undefined }),
  createGauge: () => ({ inc: () => undefined, dec: () => undefined, observe: () => undefined }),
});
flowConnectors.attach({
  fqn: SHOP.of('SendEmail'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  ports: [{ name: 'bounced', kind: 'negative' }],
  execute: ({ input }) => {
    const { to } = input as { to: string };
    if (to.endsWith('@down.example')) throw new ServiceUnavailableError('The mail service is down');
    return to.endsWith('@gone.example') ? { port: 'bounced' } : {};
  },
});
for (const name of ['SendSms', 'OpenIncident']) flowConnectors.attach({ fqn: SHOP.of(name), version: 1, kind: 'action', sideEffects: true, execute: () => ({}) });
for (const email of ['aiko@mail.example', 'old@gone.example', 'lior@down.example']) await flowEngine.start(blueprint, { input: { email } });
out('the metrics', [...counted].map(([key, value]) => key + ' ' + String(value)));`,
      },
    ],
    nest: 'n8n names nodes by their type with a number (`HTTP Request1`) and renumbers nothing; workflow metrics come from its own Prometheus endpoint, not by the kind of an outcome.',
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
const charge = (version: number, card: string): BlueprintJson => ({ fqn: SHOP.of('Charge'), version, nodes: [node('charge', 'velo.shop.ChargeCard@1', { card })], edges: [] });

out('busy twice', { ...shown(await flowEngine.start(charge(1, 'ok'))), tries: [...tries] });
tries.length = 0;
out('declined', { ...shown(await flowEngine.start(charge(2, 'declined'))), tries: [...tries] });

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
const fraud = (version: number, mode: string): BlueprintJson => ({ fqn: SHOP.of('Fraud'), version, nodes: [node('check', 'velo.shop.CheckFraud@1', { mode })], edges: [] });
out('slow once', { ...shown(await flowEngine.start(fraud(1, 'slow-once'))), tries: slowTries });
slowTries = 0;
out('never in time', { ...shown(await flowEngine.start(fraud(2, 'hangs'))), tries: slowTries });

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
      'The pool and the engine are one per process, and a test that attaches a connector would refuse the next test’s `attach` of the same `fqn@version` as a duplicate. `flowConnectors.$testReset()` forgets every connector the test attached and keeps the nodes of leyyo’s own packages (every FQN under `leyyo.`: the logic, task and table nodes, `Expression`, and `Code` once enabled); `flowEngine.$testReset()` gives the engine new memory stores, its own timers (`timerDelayer`), no queue, no secrets, no named tables, no activated flows (it calls the stops of the triggers still listening, without waiting for them, so a test that leaves its application running leaks no listener into the next one) and the default `maxSteps`, `leaseMs` and `maxCallDepth`, and puts a new memory store under the tasks; `flowTasks.$testReset()` does that last part alone. `flowRecoveries.$testReset()` forgets the recoveries the test registered and keeps leyyo’s own (every name under `leyyo.`: the engine’s `leyyo.flow.engine`, the sagas’ `leyyo.flow.saga`), which register only once, when their package loads; so a test may call it after each test and `FlowHost` still recovers the engine’s runs in the tests after it. The metrics of the engine are made again at their first use after `testResets.$testRun()` of `@leyyo/core` (`flowMetrics.$testReset()` alone does the same). Only tests call them, after each test. A test of the runs on entities attaches `MemoryEntityStore` of `@leyyo/entity/testing` and the memory store of delayed jobs, and moves the time with `delayedJobs.runDue(at)` (`delayedJobs.$testReset()` after each test); `FlowHost` joins a test application by its class (`testKit.app({ classes: [EntityStoreHost, FlowHost] })`) with a short `FlowSettings.intervalMs`. A connector’s work is tested through `execute`, which checks the input and the output as in production; secrets are given in the call, and the connector’s side effect is a fake of the service it calls. A flow is tested by `flowEngine.start` on the memory stores, with a delayer that records what it is asked: the test then calls `wake(runId, now)` with a time ahead and `signal(...)` itself, so nothing waits.',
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
      'Built: the blueprint and the descriptor as types (`@leyyo/flow-types`, with the counters of made ids); the pool of connectors with their checks of a node’s inputs and JSON Schemas checked with Ajv; the runner of `@leyyo/flow-engine`: the blueprint check, references, the error edge, the run record with its revision and lease, recovery, retries, step timeouts, the step limit, waits, signals and wakes, node ports, the logic nodes `If`, `Switch`, `Merge`, `Foreach`, `While`, `Delay` and `Wait`, triggers that listen with the lifecycle (`activate`, `FlowTriggerHost`), flows that call flows (`FlowCall`, `checkCalls`, `maxCallDepth`, `cancel`, a call without a version to the latest published one, pinned per run), flows moved between environments (`flowExports`: a manifest with the flows they call, their connectors and samples, a preflight, an import), human tasks (`Task`, `flowTasks`, the task stores, reminders, “remind me later” and escalations on a delayer, every button connected at publishing with `checkPublishing`, deadlines in working time with `workdayCalendar`, the log of who did what handed to `onLogged`), the tables `Lookup` and `DecisionTable`, simulation (with scenarios of failures made from the samples, called flows simulated with their own samples, and the states in the trace), made ids and metrics; expressions on JSONata (`@leyyo/flow-expression`) and code in QuickJS, off by default (`@leyyo/flow-code`); what the flows share in `@leyyo/flow` (the recovery host `FlowHost`, `flowRecoveries`, the delayer contract and `timerDelayer`, the queue contract); in `@leyyo/flow-entity` the run, blueprint, task and table stores on entities (`entityTableStore`, named tables with their versions), the delayer on delayed jobs and the life of a version (`flowBlueprints`: draft, published, archived, on a machine of `@leyyo/flow-fsm`, with the samples kept by version, exported with them and imported as drafts); runs on any pod through the application’s queue (`FlowQueue`, `drive`); and the sagas’ recovery, waits and deadlines on what the flows share (see the outbox and sagas page). Not built: made names beyond blueprints (`flow-1` in a blueprint store, `event-1` in a machine), which the design plans with those of nodes and edges. Left to the application on purpose: the status of a version in the engine (`flowEngine.start` runs an archived or a draft version it is given; the application refuses it where it starts runs by hand), and a calendar that follows summer time or a calendar service (`workdayCalendar` has a fixed offset; a `TaskCalendar` of the application’s own does more). The sagas keep their own model, and the engine does not take over their compensation. The application, not leyyo, builds what is drawn and stored: the editor, the inbox of tasks, the attaching of the stores to its databases.',
    examples: [],
    nest: 'Temporal, Camunda and n8n are servers of their own that a NestJS service calls or embeds; leyyo builds the engine as a library on the areas a service already has (entities, delayed jobs, queues, config).',
  },
];

/** The exported names of `@leyyo/flow-engine`, for the first table of the page. */
export const FLOW_ENGINE_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'flowConnectors',
    does: '`attach(spec)`, `find(ref)`, `describe()`, `execute(ref, call)`, `portKindOf(ref, port, nodePorts?)` (the kind of a port of a connector or of a node, `neutral` for an unknown one; what the metrics read); `$testReset()` for tests (keeps the nodes under `leyyo.`). Its type is `FlowConnectors`',
  },
  {
    name: 'flowEngine',
    does: '`use(parts)`, `configure(options)`, `check(blueprint)`, `checkCalls(blueprint)`, `start(blueprint, options?)`, `find(id)`, `signal(name, key, data?)`, `wake(runId, now?)`, `recover(now?)`, `drive(runId)` (what a queue’s worker calls), `activate(blueprint)`, `deactivate(ref)`, `cancel(runId)`, `simulate(blueprint, options?)`, `scenarios(blueprint, samples)` (one scenario per sample that leaves by a negative or error port), `checkPublishing(blueprint)` (`check`, `checkCalls` and every button of a task connected); `$testReset()` for tests. Its type is `FlowEngine`',
  },
  {
    name: 'flowExports',
    does: '`manifest(blueprints, { samples? })` (the flows, every flow they call, their connectors, the samples), `preflight(manifest)` (what stops an import here, one line each), `import(manifest)` (keeps the flows, else `import-refused`). Its type is `FlowExports`',
  },
  {
    name: 'memoryRunStore',
    does: '`memoryRunStore()`: a new `RunStore` in the memory of one process, the default',
  },
  {
    name: 'memoryBlueprintStore',
    does: '`memoryBlueprintStore()`: a new `BlueprintStore` in memory, the default; keeps a version as it was first saved, and its `findLatest` answers the highest version kept',
  },
  {
    name: 'ConnectorSpec',
    does: '`fqn`, `version`, `kind`, `input?`, `output?`, `ports?`, `dynamicPorts?`, `isEveryPortConnected?` (every own port of its nodes must lead somewhere when a flow is published: the buttons of a task), `secrets?`, `sideEffects`, `defaults?`, `look?`, `literalInputs?` (inputs taken as written, never filled with references; `flowEngine.check` refuses `{{` in them), `check?(inputs, node)` (the problem of a node’s inputs, for `flowEngine.check`), `execute?`, `listen?`',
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
    does: '`{ id, ports, ownPorts?, state, from?, incoming, run? }`: the node a step runs for, its own ports (names, and with their kinds and labels), what it kept, and its run (`{ id, flow }`)',
  },
  {
    name: 'ConnectorResult',
    does: '`{ port?, output?, state?, isHeld?, wait?, cancelUpstream?, call? }`: the port it leaves by (`default` when missing), its output, and for logic nodes what to keep, a hold, a wait, the late branches to stop, or a flow to call',
  },
  {
    name: 'StepResult',
    does: '`{ port, output, state?, isHeld, wait?, cancelUpstream?, call? }`: what `execute` answers, checked',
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
    does: 'a run as the store keeps it: `id`, `flow`, `status`, `input`, `ctx`, `settings`, `outputs`, `queue`, `waits`, `states`, `visits`, `steps`, `error?`, `owner?`, `leaseUntil?`, `caller?`, `startedAt`, `finishedAt?`, `revision`',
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
    does: '`{ runs?, blueprints?, delayer?, queue?, tables?, secrets? }` of `use`; each left out keeps the one it had (memory stores, `timerDelayer`, no queue, no named tables, no secrets at first); `delayer` and `queue` are a `FlowDelayer` and a `FlowQueue` of `@leyyo/flow`',
  },
  {
    name: 'FlowEngineOptions',
    does: '`{ maxSteps?, leaseMs?, maxCallDepth? }` of `configure`: 1000 steps, 60000 ms, 20 calls deep by default',
  },
  {
    name: 'RunStore',
    does: '`insert`, `find`, `update` (by revision, else `RunChangedError`), `findWaiting(signal)`, `findStale(now)`',
  },
  {
    name: 'BlueprintStore',
    does: '`save(blueprint)`, `find(ref)`: blueprints by `fqn@version`, a version kept as it was first saved (the engine reads it back and refuses other contents with `changed-version`); `findLatest?(fqn)`, the latest published version for a `FlowCall` without a version (without it a call names a version)',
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
    does: '`running`, `waiting`, `completed`, `failed`, `cancelled` (`RunStatus`, FQN `leyyo.flow.engine.RunStatus`)',
  },
  {
    name: 'RunCaller',
    does: '`{ run, node, depth, isWaiting }`: the run and node that called a run (`FlowCall`), how deep, and whether they wait for its end',
  },
  {
    name: 'StepCall',
    does: '`{ flow, input, mode, id }`: the flow a step starts as its node names it (`fqn@version`, or `fqn` for the latest published version, resolved when the callee starts), its input, `wait` or `start`, and the id of its run (the step key)',
  },
  {
    name: 'FlowCallDepthError',
    does: 'a run called flows deeper than `maxCallDepth` (`id`, `maxCallDepth`); fails the calling step',
  },
  {
    name: 'RunCancelledError',
    does: '409: the run was cancelled (`id`); the error a caller waiting for it goes on with',
  },
  {
    name: 'FlowTriggerHost',
    does: 'calls `listen` of the triggers of every activated flow when the application is ready, and their stops at the drain; joins when the package is imported',
  },
  {
    name: 'TableStore',
    does: '`find(ref)`: the named tables of `Lookup` and `DecisionTable` (`velo.tax.Rates@2`), attached with `use({ tables })`',
  },
  {
    name: 'flowTasks',
    does: '`use(store)`, `find(id)`, `mayAnswer(task, actor)` (an assignee, not the requester, not one who handed it off, nobody else holding it: the rule of the inbox and the answers), `inbox(actor, page?)`, `claim(id, actor)`, `release(id, actor)`, `delegate(id, actor, to)`, `complete(id, actor, button, data?)`, `cancel(id)`, `snooze(id, actor, delayMs)` (moves the next reminder; `delayMs` a whole number from 1, else `ValidationError`; once for a task without `remindMs`), `onRemind(callback)`, `onEscalate(callback)`, `useDelayer(delayer)` and `wake(target, at)` (the timers of reminders and escalations), `useCalendar(calendar)` (working time for the tasks opened from then on), `onLogged(callback)` (each entry of a task’s log once written, `opened` first); `$testReset()` for tests. Its type is `FlowTasks`',
  },
  {
    name: 'memoryTaskStore',
    does: '`memoryTaskStore()`: a new `TaskStore` in memory, the default',
  },
  {
    name: 'TaskStore',
    does: '`insert`, `find`, `update` (by revision, else `TaskChangedError`), `findOpen(actor, page)`: where tasks are kept; its open tasks that `flowTasks.mayAnswer` allows are the inbox',
  },
  {
    name: 'FlowTask',
    does: 'a human task: `id` (the step key), `run`, `node`, `flow`, `status`, `title?`, `form?`, `buttons`, `assignees`, `quorum`, `decisive`, `requester?`, `claimedBy?`, `handedOff?` (who delegated it and answers it no more), `answers`, `result?`, `createdAt`, `dueAt?`, `closedAt?`, `remindMs?`, `nextRemindAt?`, `reminded?`, `escalations?` (`TaskEscalation`: `{ afterMs, assignees }` each, in the order of `afterMs`), `escalatedSteps?` (the places of the escalations that came, in the order they came; since 0.1.11), `escalated?` (their count), `log?` (`TaskLogEntry` each, oldest first), `revision`',
  },
  {
    name: 'TaskButton',
    does: '`{ name, kind, label?, required?, isConfirmed? }`: a port of the task’s node and what pressing it asks for',
  },
  {
    name: 'TaskAssignees',
    does: '`{ users?, roles?, groups? }`: who may answer; one match is enough',
  },
  {
    name: 'TaskEscalation',
    does: '`{ afterMs, assignees }`: assignees that join a task once `afterMs` passed since it opened; a task keeps its escalations in the order of `afterMs` (exported since 0.1.9)',
  },
  {
    name: 'TaskLogEntry',
    does: '`{ at, kind, user?, detail? }`: an entry of a task’s log; `detail` is the user it was delegated to, the button answered, the result, or the place of an escalation',
  },
  {
    name: 'TaskLogKindItems',
    does: '`opened`, `claimed`, `released`, `delegated`, `answered`, `snoozed`, `reminded`, `escalated`, `done`, `expired`, `cancelled` (`TaskLogKind`, FQN `leyyo.flow.engine.TaskLogKind`)',
  },
  {
    name: 'workdayCalendar',
    does: '`workdayCalendar(options?)`: a new `TaskCalendar` of working days and hours at a fixed offset from UTC, with holidays; for `flowTasks.useCalendar`',
  },
  {
    name: 'TaskCalendar',
    does: '`add(from, ms)`: the moment `ms` of working time after `from`; tasks count wall-clock time without one',
  },
  {
    name: 'WorkdayOptions',
    does: '`{ days?, startHour?, endHour?, utcOffsetMinutes?, holidays? }`: Monday to Friday (`1` to `5`), 9 to 18, UTC by default; `holidays` as `YYYY-MM-DD` in local time',
  },
  {
    name: 'TaskActor',
    does: '`{ user, roles?, groups? }`: the person acting on a task, as the application knows them',
  },
  { name: 'TaskAnswer', does: '`{ user, button, data, at }`: one person’s answer' },
  {
    name: 'TaskPage',
    does: '`{ items, pagination: { limit, offset, total } }`: a page of the inbox',
  },
  {
    name: 'TaskStatusItems',
    does: '`open`, `done`, `expired`, `cancelled` (`TaskStatus`, FQN `leyyo.flow.engine.TaskStatus`)',
  },
  { name: 'TaskNotFoundError', does: '404: no task has the id' },
  { name: 'TaskClosedError', does: '409: the task is answered, expired or cancelled (`status`)' },
  {
    name: 'TaskNotAssignedError',
    does: '403: the actor is no assignee, handed the task off, or another one claimed it',
  },
  { name: 'TaskRequesterError', does: '403: the requester answers their own task (four eyes)' },
  { name: 'TaskAnsweredError', does: '409: the actor answered the task already' },
  {
    name: 'TaskChangedError',
    does: '409: another write of the task came first (`id`, `revision`); `flowTasks` reads it again, five times at most',
  },
  {
    name: 'SimulateOptions',
    does: '`{ input?, ctx?, settings?, samples?, scenario?, maxSteps?, callees? }` of `simulate`; `callees` gives the called flows by `fqn@version` with their own samples',
  },
  {
    name: 'NodeSample',
    does: '`{ output?, port?, error?: { name, message? } }`: what a node answers in a simulation instead of running',
  },
  {
    name: 'Simulation',
    does: '`{ status, steps, outputs, error?, unreached, problems }`: what `simulate` answers',
  },
  {
    name: 'SimulationScenario',
    does: '`{ name, scenario }`: a scenario of a failure that `flowEngine.scenarios` made, named `{node}:{sample}`',
  },
  {
    name: 'SimulationStep',
    does: '`{ node, visit, input?, port?, output?, error?, isSampled, isWaiting?, state?, callee? }`: one step of a simulation; a step that waits has `isWaiting` and no port, `state` is what its node keeps when the step changed it, `callee` the simulation of a called flow',
  },
  {
    name: 'blueprintIds',
    does: '`addNode(blueprint, node)`, `addEdge(blueprint, edge)`, `next(blueprint, kind)`: made ids `node-{n}` and `edge-{n}`, the counters in the blueprint. Its type is `BlueprintIds`',
  },
  {
    name: 'flowMetrics',
    does: '`flow_steps_total{flow, connector, port, port_kind}` and `flow_runs_total{flow, status}` through `metricFactory`; `step`, `countStep`, `finished` are the engine’s calls; `$testReset()` for tests. Its type is `FlowMetrics`',
  },
];

/** The exported types of `@leyyo/flow-types`, for the second table of the page. */
export const FLOW_TYPES_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'BlueprintJson',
    does: '`{ fqn, version, label?, nodes, edges, counters? }`: a flow as it is kept, exported and drawn; `counters` the last made id per kind',
  },
  {
    name: 'NodeJson',
    does: '`{ id, connector, label?, ports?, inputs, position? }`: a connector (`fqn@version`) with its input and, for a connector with `dynamicPorts`, ports of its own',
  },
  { name: 'EdgeJson', does: '`{ id, source, sourcePort, target }`' },
  {
    name: 'FlowManifestJson',
    does: "`{ kind: 'leyyo.flow.manifest', version: 1, flows, connectors, samples? }`: flows moved between services or environments, the asked ones first, then the ones they call; the connectors they name; the samples by `fqn@version` when asked",
  },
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
    does: '`register(name, recovery)`, `runAll(now?)`; `$testReset()` for tests (forgets the recoveries the application registered, keeps those under `leyyo.`). Its type is `FlowRecoveries`',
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
    does: '`entityBlueprintStore(storage?)`: a `BlueprintStore` on entity records; a reference is kept as it was saved first, and `findLatest(fqn)` answers the highest `published` version, drafts and archived versions skipped; its first call in a process fills in `fqn`, `version` and a missing `status` (`published`) of the records kept before 0.1.10',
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
    does: 'the entity of a blueprint: `id` (`fqn@version`), the filterable `status` (`draft` still changed, `published` never changed again, `archived` its triggers stopped while a run started by hand still runs it), the filterable `fqn` and `version` (sortable), for the latest published version, the `blueprint` and its `samples`',
  },
  {
    name: 'flowBlueprints',
    does: '`configure(storage)`, `saveDraft(blueprint)`, `publish(ref)`, `archive(ref)`, `saveSamples(ref, samples)`, `find(ref)`, `export(refs, { withSamples? })` (a manifest of kept versions with the flows they call), `import(manifest)` (after the preflight, each new flow as a draft with its samples; a version kept here left as it is, its samples too): the life of the versions of flows, and their samples. Its type is `FlowBlueprints`',
  },
  {
    name: 'KeptBlueprint',
    does: '`{ status, blueprint, samples? }`: what `flowBlueprints.find` answers',
  },
  {
    name: 'BlueprintStatusItems',
    does: '`draft`, `published`, `archived` (`BlueprintStatus`, FQN `leyyo.flow.entity.BlueprintStatus`)',
  },
  {
    name: 'BlueprintPublishedError',
    does: '409: a draft saved over a published or archived version (`flow`, `status`); a change is a new version',
  },
  {
    name: 'entityTableStore',
    does: '`entityTableStore(storage?)`: a `TableStore` on entity records (`EntityTableStore`), with `save(ref, table)`: a version is kept once, other contents under it are `leyyo.flow.entity.changed-table`',
  },
  {
    name: 'FlowTableRecord',
    does: 'the entity of a named table: `id` (`fqn@version`) and the `table`',
  },
  {
    name: 'EntityTableStorage',
    does: '`{ store?, tables? }`: the entity store (`main`) and the collection (`flow_tables`)',
  },
  {
    name: 'entityTaskStore',
    does: '`entityTaskStore(storage?)`: a `TaskStore` on entity records (`flowTasks.use(entityTaskStore())`); the inbox is three queries of the open records, filtered by `flowTasks.mayAnswer`',
  },
  {
    name: 'FlowTaskRecord',
    does: 'the entity of a task: `id`, the filterable `status`, `users`, `roles` and `groups`, `openedAt` and the `task` itself',
  },
  {
    name: 'EntityTaskStorage',
    does: '`{ store?, tasks? }`: the entity store (`main`) and the collection (`flow_tasks`)',
  },
  {
    name: 'delayedDelayer',
    does: '`delayedDelayer(name, wake)`: a `FlowDelayer` on delayed jobs of `@leyyo/delayed` (`leyyo.flow.entity.FlowWakeJob`); every process that runs delayed jobs makes it with the same name',
  },
];

/** The exported names of `@leyyo/flow-expression` and `@leyyo/flow-code`, for the last table of the page. */
export const FLOW_TRANSFORM_MEMBERS: readonly { name: string; does: string }[] = [
  {
    name: 'flowExpressions',
    does: '`evaluate(expression, values?)`, `check(expression)`: JSONata, compiled once (500 kept); importing the package attaches `leyyo.flow.expression.Expression@1`, whose `expression` is a literal input. Its type is `FlowExpressions`',
  },
  {
    name: 'ExpressionFailedError',
    does: '422: an expression failed on its values (`position`, `reason`, `jsonata`)',
  },
  {
    name: 'flowCode',
    does: '`enable(limits?)`, `run(code, input?)`, `isEnabled`, `permission` (`leyyo.flow.code.write`): code of blueprints in QuickJS, off by default, its answer as JSON (`undefined` is `null`); `enable` attaches `leyyo.flow.code.Code@1`, whose `code` is a literal input. Its type is `FlowCode`',
  },
  {
    name: 'CodeLimits',
    does: '`{ timeoutMs?, memoryBytes? }` of `enable`: 100 ms and 16 MiB by default',
  },
  {
    name: 'CodeLimitError',
    does: '422: the code was stopped at its `time`, `memory` or `stack` limit (`limit`)',
  },
  {
    name: 'CodeFailedError',
    does: '422: the code threw (`name`, `reason`), also when what it returned cannot be JSON (a cycle)',
  },
];
