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
 * `DecisionTable`, `FlowTableEntity`), expressions
 * (`@leyyo/flow-expression`), code in a sandbox (`@leyyo/flow-code`), simulation (with scenarios
 * and callees), made ids and
 * metrics, retries, step timeouts and the step limit, testing, and what the engine does not do yet.
 * The examples run
 * in memory (the memory stores of `flowRunStores` and `flowBlueprintStores`, the memory record store, a delayer that records
 * what it is asked, the memory store of delayed jobs), each in a process of its own (`node
 * commands/examples.cjs flow-engine`, `isolate`), since the pool and the engine are one per
 * process; their outputs go into `flow-engine.generated.json`, without run ids and times. The page
 * draws them `natural` (`src/components/natural.ts`): each `out('label', expr);` is shown as
 * `console.log(expr);`, so an example reads as an application's code, one scenario each; the
 * services a connector calls are stand-ins, and the misuse errors and edge cases are told in the
 * summaries.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiSink } from './pii.curated.ts';

/** The input and output of the email connector, and the connector itself, shared by the examples. */
const sendEmailOf = (): string => `const FQN = defineNamespace('velo.notify');

@Dto()
@Fqn(FQN)
class SendEmailInput {
  @Field('leyyo.core.Email')
  to!: string;

  @Field('leyyo.core.PlainText')
  subject!: string;
}

@Dto()
@Fqn(FQN)
class SendEmailOutput {
  @Field('leyyo.core.PlainText')
  messageId!: string;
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

/** Short builders of nodes and edges, shared by the examples that run blueprints. */
const buildersOf = (): string => `// hide-start
const node = (id: string, connector: string, inputs: Record<string, unknown> = {}, ports?: NodeJson['ports']): NodeJson => ({
  id,
  connector,
  inputs,
  ...(ports === undefined ? {} : { ports }),
});
const edge = (source: string, sourcePort: string, target: string): EdgeJson => ({ id: source + '-' + sourcePort + '-' + target, source, sourcePort, target });
// hide-end`;

/**
 * The order confirmation of the shop: its connectors (the mail, SMS and incident services are
 * stand-ins that note what they got in `calls`) and its blueprint, version 1 with an error edge.
 */
const orderFlowOf = (): string => `const ORDERS = defineNamespace('velo.orders');
const NOTIFY = defineNamespace('velo.notify');
const OPS = defineNamespace('velo.ops');
const calls: string[] = []; // what the services got

// hide-start
flowConnectors.attach({ fqn: ORDERS.of('OrderPlaced'), version: 1, kind: 'trigger', sideEffects: false, listen: async () => async () => undefined });
flowConnectors.attach({
  fqn: NOTIFY.of('SendEmail'),
  version: 1,
  kind: 'action',
  ports: [{ name: 'bounced', kind: 'negative' }],
  secrets: ['MAIL_API_KEY'],
  sideEffects: true,
  execute: ({ input }) => {
    const { to, subject } = input as { to: string; subject: string };
    calls.push('email to ' + to + ': ' + subject);
    if (to.endsWith('@down.example')) throw new ServiceUnavailableError('The mail service is down');
    if (to.endsWith('@gone.example')) return { port: 'bounced' };
    return { output: { messageId: 'm-' + String(calls.length) } };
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
// hide-end
${buildersOf()}

// what the editor saved: mail first, an SMS when it bounces, an incident when it fails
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

// main.ts: the stores (in memory here) and where the secrets come from
flowRunStores.attachMemory('main', { memory: { reason: 'an example of the site' } });
flowBlueprintStores.attachMemory('main', { memory: { reason: 'an example of the site' } });
flowEngine.use({
  secrets: (key) => ({ MAIL_API_KEY: 'k-mail', SMS_API_KEY: 'k-sms' })[key], // the config of the service
});`;

const ORDER_FLOW_IMPORTS = `import { defineNamespace, ServiceUnavailableError } from '@leyyo/core';
import { flowBlueprintStores, flowConnectors, flowEngine, flowRunStores } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';`;

/** A connector for the steps of the examples that only route: it answers the id of its node. */
const stepsOf = (): string => `// hide-start
flowConnectors.attach({
  fqn: SHOP.of('Step'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: ({ node }) => ({ output: { done: node?.id } }), // the work of the shop, left out here
});
// hide-end`;

/** The expense claim of the task examples: a task for the manager or finance, and its three ways on. */
const expenseOf = (): string => `const expense: BlueprintJson = {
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
};`;

const TASK_IMPORTS = `import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine, flowTasks, type TaskActor } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';`;

const EXPENSE_INTRO =
  'Expense claims used to go round by mail, and once an employee approved her own. Now Aiko’s claim waits in an inbox for her manager Deniz or anyone in finance. Mert and Selin are in finance, and so is Aiko, but she asked for it, so the claim never appears in her inbox and she may not answer it: four eyes. Selin rejects it with a reason, and the run goes on by the `reject` port.';

export const FLOW_ENGINE_SECTIONS: readonly PiiSink[] = [
  {
    id: 'connectors',
    level: 'build',
    principles: ['solid-o', 'inversion-of-control'],
    label: 'A connector the application attaches',
    summary:
      "The engine knows no channel: an email, an SMS, a call to another service are connectors, and the application attaches each one at start-up with `flowConnectors.attach(spec)` (`ConnectorSpec`), so a new channel never changes the engine. A connector says what it is: its `fqn` from the application’s namespace (`FQN.of('SendEmail')` gives `velo.notify.SendEmail`), a `version` (a whole number from 1), its `kind` (`trigger`, `action`, `transform` or `logic`), its `input` and `output` (a DTO class or a JSON Schema), its own `ports`, whether its nodes may give ports of their own (`dynamicPorts`), the `secrets` it needs, whether it has `sideEffects`, its `defaults` (a timeout and a retry policy), its `look` (hints for an editor) and its `literalInputs`, the inputs taken as written and never filled with references (the code of `Code`, the expression of `Expression`; see references). Its work is `execute(ctx)` for every kind but a trigger, which has `listen(ctx)` instead. A blueprint names a connector by `fqn@version` (`velo.notify.SendEmail@1`), so that pair is attached once: a second `attach` of it is the developer error `leyyo.flow.engine.duplicate-connector` (with the `connector`, the `problem`, a `hint` and a `fix` in its params), and a changed connector is attached as a new version beside the old one, so the flows built on version 1 keep running on it. `flowConnectors.find(ref)` gives the spec of a reference (frozen, as it was attached), or `undefined` for a version nobody attached. The pool is not empty when the application starts: the built-in nodes of the engine are attached when the package loads, like any connector: the logic nodes `leyyo.flow.engine.Foreach@1`, `While@1`, `Delay@1`, `Wait@1`, `If@1`, `Switch@1`, `Merge@1`, `FlowCall@1` (flows that call flows) and `Task@1` (human tasks), and the transforms `Lookup@1` and `DecisionTable@1`; importing `@leyyo/flow-expression` adds `leyyo.flow.expression.Expression@1`, and `flowCode.enable()` of `@leyyo/flow-code` adds `leyyo.flow.code.Code@1`. A connector may also give `check(inputs, node)`, which `flowEngine.check` asks about the inputs of each of its nodes (see blueprints). Why the application attaches its connectors instead of the engine shipping them: the engine stays a library that knows no driver and no channel, so a new channel is a file of the application and never a release of leyyo. Why a connector names its secrets instead of reading `{{$config.KEY}}` in its inputs: a secret written into a text ends up in logs and error messages.",
    examples: [
      {
        id: 'engine-attach',
        title: 'A new mail API without redrawing the flows',
        intro:
          'The shop’s clerks have drawn a dozen flows on the email connector. In March the mail provider moved to a new API with a shorter timeout, and nobody wanted to redraw a single flow. So the changed connector goes in as version 2, beside version 1, and every flow keeps running on the version it names. The mail service here is a stand-in that notes what it got.',
        kind: 'run',
        logs: false,
        code: `// src/flows/connectors.ts
import { defineNamespace, DeveloperError, Dto, Field, Fqn } from '@leyyo/core';
import { flowConnectors, type ConnectorSpec } from '@leyyo/flow-engine';

${sendEmailOf()}

// At start-up, once per process: a blueprint names a connector as fqn@version
flowConnectors.attach(sendEmail);
flowConnectors.attach({ ...sendEmail, version: 2, defaults: { timeoutMs: 5000 } }); // the new API

const versions = flowConnectors.describe().filter((d) => d.fqn === 'velo.notify.SendEmail').map((d) => d.version);
out('versions', versions);

// The first attempt last March: the same change, still called version 1
try {
  flowConnectors.attach({ ...sendEmail, defaults: { timeoutMs: 5000 } });
} catch (e) {
  if (e instanceof DeveloperError) out('problem', e.params['problem']);
}`,
      },
    ],
    nest: 'No flow engine; teams embed Node-RED, n8n or Temporal and write their nodes in that tool’s own way (a Node-RED node package, an n8n `INodeType` class, a Temporal activity), each with its own registry.',
  },
  {
    id: 'describe',
    level: 'build',
    principles: ['single-source'],
    label: 'What an editor sees: describe()',
    summary:
      '`flowConnectors.describe()` gives every attached connector as an editor’s palette shows it, a `ConnectorDescriptorJson` of `@leyyo/flow-types`, in the order they were attached (the built-in nodes first): `fqn`, `version`, `kind`, `ports`, `dynamicPorts`, the JSON Schemas of `input` and `output` (left out when the connector has none), the names of its `secrets` (never values), `sideEffects`, `defaults` and `look`. The ports come first as every node has them: `default` (`neutral`) and `error` (`error`), then the connector’s own with their kind (`neutral` when it gave none); a trigger has no `error` port, since nothing runs before it. `dynamicPorts: true` tells the editor that each node of the connector names further ports of its own (the branches of an `If`). A DTO class gives its schema through `schemaOf` of `@leyyo/doc`: a JSON Schema 2020-12 document whose `$ref` points into its own `$defs`, with every rule of its fields (a `leyyo.core.Email` field is `format: email` with its pipe), so the form of a node and the check of its value come from one definition and never drift apart. A JSON Schema written by hand is given as it is. The look holds hints only, all optional: an icon name of the editor’s icon set, a colour (the kind decides by default), a label and a description in several languages (`LocalText`, `{ en, tr }`); leyyo draws nothing.',
    examples: [
      {
        id: 'engine-describe',
        title: 'The palette entry, and the form, from one DTO',
        intro:
          'The front-end team asked for "a list of what a clerk can drop on the canvas, with the form of each". They got it without anyone writing a form: the input DTO of the email connector becomes its JSON Schema, so the field the editor shows and the check the server runs are the same rule and can’t drift apart. This is what `GET /flows/palette` answers for the email connector.',
        kind: 'run',
        logs: false,
        code: `// src/flows/palette.controller.ts
import { defineNamespace, Dto, Field, Fqn } from '@leyyo/core';
import { flowConnectors, type ConnectorSpec } from '@leyyo/flow-engine';

${sendEmailOf()}

flowConnectors.attach(sendEmail); // hide

// The body of GET /flows/palette is flowConnectors.describe(); here, the email connector's entry
const email = flowConnectors.describe().find((d) => d.fqn === 'velo.notify.SendEmail');
out('email', email);`,
      },
    ],
    nest: 'An n8n node or a Node-RED node describes its form in its own description object, apart from the code that checks the value; nothing derives one from the other.',
  },
  {
    id: 'running',
    level: 'build',
    principles: ['separation-of-concerns', 'single-source'],
    label: 'Running a flow: flowEngine.start',
    summary:
      '`flowEngine.start(blueprint, { input, ctx, settings })` (`StartOptions`) checks the blueprint (see blueprints), keeps it in the blueprint store, and runs it in this process (with a queue attached, on the pod that takes its job; see the queue) from the nodes no edge enters until no step is left, every step left waits, or a step fails; it answers the run as it was last written, a `FlowRun`. A trigger at the start answers with the run’s `input`; every other node runs its connector with its inputs filled from the run (see references) and the step leaves by the port the connector answered, queueing the targets of every edge of that port, so two edges from one port run both, one after the other.\n\n**The run record.** A run is one record: `flow` (`fqn@version`, the version it started with), `status`, `input`, `ctx` and `settings`, the last output of every node by its id (`outputs`; a node that answered no output keeps `null`), the `queue` of nodes to run (`QueueEntry`: the node and the node it came `from`), the `waits`, what each node keeps (`states`), how often each node ran (`visits`), the number of `steps`, the `error` that ended it, its `owner` and `leaseUntil` while a process drives it, the `caller` of a run started by a `FlowCall` node (`RunCaller`: the calling `run` and `node`, the `depth` of the call, and `isWaiting`, whether the caller waits for its end; see flows that call flows), its `inbox` of arrivals not taken yet (see waits), `takeOvers` (see leases), its `isolation` (the tenant, missing for none), `startedAt`, `finishedAt` and its `revision`, which moves on with each write. It is written after every step, so a run that stops in the middle goes on from its last step. Its status is one of `RunStatusItems` (`RunStatus`, FQN `leyyo.flow.engine.RunStatus`): `running`, `waiting` (every step left waits), `completed`, `failed`, and `cancelled` (stopped from outside by `flowEngine.cancel`).\n\n**A step that fails.** A step that fails at run time (the connector threw, or its input DTO refused the input) leaves by the node’s `error` edge with the output `{ error: { name, message, node } }` (`RunError`: `name` is the FQN of the error’s class); a node without an `error` edge, or a developer error (a missing secret, an unknown port, a wrong output), fails the run with that `error`, and so does a queue that names a node the blueprint does not have (a run kept for a blueprint that a store of the application changed in place), as `leyyo.core.DeveloperError`. A failed run is over: it drops its queue and its waits, so no signal and no wake brings it back. The step key is `{run}:{node}:{visit}`: the same on a repeated try, new on each visit of a loop.\n\n**Attaching the parts.** The stores are attached by name, one registry per kind: `flowRunStores` (`RunStore`), `flowBlueprintStores` (`BlueprintStore`), `flowTaskStores` (`TaskStore`, see human tasks) and `flowTableStores` (`TableStore`, the named tables of the table nodes, see tables); the engine runs on `main` of each (see leases and recovery). The parts that are not stores are attached with `flowEngine.use({ delayer, queue, secrets, isolation })` (`FlowEngineParts`; `isolation` keeps the tenant of the starting call in the run, see the engine in an application; each left out keeps the one it had; the delayer is a `FlowDelayer` of `@leyyo/flow`, timers of this process when left out, see the delayer): `secrets` reads a `$config` value by key at every step, and a connector gets only the keys it names; no secret is ever written into a run. `flowEngine.find(id)` reads a run again.\n\n**A version never changes.** A version is kept as it was first saved, since a run that is woken, signalled or taken over reads it again and must find what it started with: `start` (and `activate`) of the same `fqn@version` with the same contents goes on (the keys of an object may come in another order), and one with other contents is the developer error `leyyo.flow.engine.changed-version` (`flow` in its params) before anything runs, in the memory store and on entities alike; a change is a new version. The engine knows no status of a version: `start` runs the blueprint it is given, a draft or an archived one too (see the life of a blueprint), so an application that starts runs by hand refuses those itself.\n\n**Surviving deploys and dead pods.** Why one record, written after every step: a run that waits three days must survive deploys and be finished by another pod when its own dies, so its state, the counter of a `Merge` and its lease live in the record with its revision, never in a cache such as Redis, which loses them on a restart.',
    examples: [
      {
        id: 'engine-run',
        title: 'Confirm every order, and text the customer when the mail bounces',
        intro:
          'Riders kept writing to support: "did my order go through?" Now every order is confirmed by mail, and when the mail bounces the customer gets an SMS instead. The flow is the JSON a clerk drew; the mail, SMS and incident connectors are attached in `src/flows/connectors.ts` (left out here), and their services are stand-ins that note what they got.',
        kind: 'run',
        logs: false,
        code: `// src/orders/confirm-order.flow.ts
${ORDER_FLOW_IMPORTS}

${orderFlowOf()}
out('diagram:blueprint', confirmOrder); // hide

// The order service starts one run per placed order
const run = await flowEngine.start(confirmOrder, { input: { orderId: 'R-1042', email: 'aiko@mail.example', phone: '+31 6 1234 5678' } });
out('run.status', run.status);
out('run.outputs', run.outputs);

const bounced = await flowEngine.start(confirmOrder, { input: { orderId: 'R-1043', email: 'old@gone.example', phone: '+31 6 8765 4321' } });
out('bounced.visits', bounced.visits);
out('calls', calls);`,
      },
      {
        id: 'engine-run-error-edge',
        title: 'The mail service is down: an incident, not a lost order',
        intro:
          'On a Sunday the mail service was down for an hour. Version 1 of the flow leads the mail node’s `error` port to an incident, so ops heard about it and the run still completed. Version 2, which a clerk "simplified" by dropping the incident node, fails the run with the same error: a failing node without an `error` edge has nowhere to go.',
        kind: 'run',
        logs: false,
        code: `// src/orders/confirm-order.flow.ts
${ORDER_FLOW_IMPORTS}

${orderFlowOf()}

const run = await flowEngine.start(confirmOrder, { input: { orderId: 'R-1044', email: 'lior@down.example' } });
out('run.status', run.status);
out('mail', run.outputs['node-2']); // what the incident node read as {{node-2.error.name}}
out('calls', calls);

// Version 2: the same flow without the incident node and its edge
const simplified: BlueprintJson = { ...confirmOrder, version: 2, nodes: confirmOrder.nodes.slice(0, 3), edges: confirmOrder.edges.slice(0, 2) };
const failed = await flowEngine.start(simplified, { input: { orderId: 'R-1045', email: 'noa@down.example' } });
out('failed.status', failed.status);
out('failed.error', failed.error);`,
      },
    ],
    nest: 'Temporal runs a workflow on its own server and replays its history; Node-RED and n8n run a flow in their own runtime with its own store. A NestJS service calls them; nothing runs the flow inside the service with the service’s own stores.',
  },
  {
    id: 'references',
    level: 'build',
    principles: ['least-privilege'],
    label: 'References: values of the run in a node’s inputs',
    summary:
      'The `inputs` of a node are JSON, and a string in them may name a value of the run with `{{path}}`. A path is dotted, read from the outputs of the nodes by their id (`{{node-1.email}}`, `{{node-2.error.name}}`), from what the run started with (`{{$input.orderId}}`), from its context (`{{$ctx.tenant}}`) and from its plain settings (`{{$settings.fallbackPhone}}`); spaces inside the braces are allowed. A string that is one reference becomes the value itself, so an object stays an object and a number a number; references inside a longer string become text (a string as it is, a number or a boolean written out, an object as JSON, `null` and a missing value as nothing: `[{{node-9.anything}}]` gives `[]`). A path that leads nowhere is `undefined` as a whole value. References are filled in arrays and nested objects too, before the connector’s DTO checks the input. They are paths only, never expressions, and secrets are never among them: a connector names its secrets and gets their values apart from its input, so a key never ends up in a text, a log line or an error. The inputs a connector names in `literalInputs` are taken as written, never filled: the `code` of `Code` and the `expression` of `Expression` are program text, and a value of the run (a name a customer typed) filled into them would become part of the program; such a node takes the run’s values through another input (`input` of `Code`, `values` of `Expression`), as data. `flowEngine.check` refuses `{{` in a literal input (`has a reference in code, which is never filled`; see blueprints).',
    examples: [
      {
        id: 'engine-references',
        title: 'A thank-you letter with the customer’s name and points',
        intro:
          'Marketing wanted a letter for loyal customers that greets them by name and tells them their points. The letter node takes the customer the lookup before it found, the order from what the run started with, the shop from its context and a fallback phone from its settings, all as `{{...}}` paths in its inputs; no code. The print service is a stand-in that keeps the letters.',
        kind: 'run',
        logs: false,
        code: `// src/loyalty/thank-customer.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const printed: unknown[] = []; // what the print service got

flowConnectors.attach({
  fqn: SHOP.of('FindCustomer'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: () => ({ output: { customer: { name: 'Aiko Tanaka', tier: 'vip' }, points: 1200 } }),
});
flowConnectors.attach({
  fqn: SHOP.of('PrintLetter'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  execute: ({ input }) => {
    printed.push(input);
    return {};
  },
});

${buildersOf()}

await flowEngine.start(
  {
    fqn: SHOP.of('ThankCustomer'),
    version: 1,
    nodes: [
      node('node-1', 'velo.shop.FindCustomer@1'),
      node('node-2', 'velo.shop.PrintLetter@1', {
        customer: '{{node-1.customer}}', // a whole reference keeps the object
        points: '{{ node-1.points }}', // and the number
        greeting: 'Hello {{node-1.customer.name}}, you have {{node-1.points}} points', // inside a text: text
        footer: 'Customer: {{node-1.customer}}', // an object inside a text becomes JSON
        order: '{{$input.orderId}}',
        tenant: '{{$ctx.tenant}}',
        phone: '{{$settings.fallbackPhone}}',
        lines: ['{{$input.orderId}}-1', '{{$input.orderId}}-2'],
      }),
    ],
    edges: [edge('node-1', 'default', 'node-2')],
  },
  { input: { orderId: 'R-1042' }, ctx: { tenant: 'velo-nl' }, settings: { fallbackPhone: '+31 20 000 0000' } },
);
out('letter', printed[0]);`,
      },
    ],
    nest: 'n8n expressions (`{{ $json.email }}`) are JavaScript run in a sandbox and may read credentials; Node-RED reads `msg` properties in each node’s own way.',
  },
  {
    id: 'execute',
    level: 'scale',
    principles: ['fail-fast', 'least-privilege'],
    label: 'One step: execute',
    summary:
      '`flowConnectors.execute(ref, { input, secrets, stepKey, node })` (`ConnectorCall`) runs one step of a connector, as the runner does for each node, and answers a `StepResult`: the `port`, the `output`, `isHeld` and, when the connector gave them, its `state` and `wait`.\n\n**The order of the checks.** In order: an unknown reference is `leyyo.flow.engine.unknown-connector` (`No connector velo.notify.SendSms@1 is attached`); a connector without `execute` (a trigger) is `leyyo.flow.engine.not-executable`; every secret the connector names must be among the `secrets` of the call, else `leyyo.flow.engine.missing-secret` (`velo.notify.SendEmail@1 needs the secret MAIL_API_KEY, which the flow lacks`), and the connector gets only those it names, as values, never inside its input or a text template; the input is cast and checked with `parseInput` of `@leyyo/core` by the rules of its DTO (a missing input is `{}`), and one that breaks them is `ValidationError` (422) before anything runs, with an item per field (`Expected leyyo.core.PlainText at $.subject, got undefined`); then `execute(ctx)` runs with a `ConnectorContext`: `input`, `secrets`, `stepKey` and, inside a run, its `node` (`NodeContext`: the node’s `id`, the names of its own `ports` and, as `ownPorts`, those ports with their kinds and labels, the `state` it kept on earlier visits, the node it came `from`, how many edges enter it, and the `run` it belongs to, `{ id, flow }`).\n\n**What a connector answers.** The connector answers a `ConnectorResult`: the `port` it leaves by (`default` when it names none) and its `output`, and for a logic node a `state` to keep, `isHeld` (no edge this time), a `wait` (see waits), `cancelUpstream`, which stops the branches still on their way to the node (a `Merge` `any`, see logic nodes), or a `call` (`StepCall`: the callee `flow`, its `input`, the `mode` and the `id` of its run), which is how the built-in `FlowCall` starts another flow once its step is written. A port that is neither the connector’s nor the node’s own is `leyyo.flow.engine.unknown-port` (`velo.notify.SendEmail@2 answered the port delivered, which it does not have`).\n\n**Checking the output.** The output is checked by its DTO like the input, after the work, so an output that breaks its DTO is the developer error `leyyo.flow.engine.invalid-output`, its problem counting the issues (`1 issue`, `2 issues`) and its params listing them as `issues: [{ message, path }]` (the JSON path of the field, `$.messageId`; `null` when the issue gives none): a mistake of the connector, found although the mail went out, never the caller’s `ValidationError`.\n\n**Inputs given as JSON Schema.** A JSON Schema given by hand instead of a DTO is checked with Ajv when the application installed `ajv` (an optional peer of `@leyyo/flow-engine`): a value that breaks it is the same `ValidationError` (422), one `InvalidValueError` per problem with its JSON path (`$.phone`, `must match pattern \"^[+]\"`); without `ajv` nothing is checked and a warning is logged once. The built-in nodes give their inputs as JSON Schemas too (a `While` requires only `maxIterations`), but an input of a built-in logic node is written in the blueprint, so one its schema refuses is a mistake of the flow, never of a caller: the developer error `leyyo.flow.engine.invalid-logic`, not a `ValidationError` (see loops).\n\n**References, step keys and errors.** `execute` fills no references: the runner fills those of a node’s inputs before it calls `execute`, all but the connector’s `literalInputs`, which reach it as written. A step may run more than once (a retry, a run taken over), so `stepKey` is the same on every try of a step and is the idempotency key of its work: the connector passes it to the service it calls, which does the work once. An error the connector throws reaches the caller of `execute` as it is (a `ServiceUnavailableError` stays one); the runner is what turns it into the node’s `error` edge. Why so much rests on the step key: every step runs at least once (a queue delivers again, a pod takes a run over), so a connector with side effects does its work once per key, as the step of a saga does.',
    examples: [
      {
        id: 'engine-execute',
        title: 'One confirmation mail, even when the step runs twice',
        intro:
          'A pod died right after the mail service answered, and another pod took the run over and ran the mail step again. The customer still got one mail: the step key is the same on every try of a step, and the connector hands it to the mail service as its idempotency key. This is the call the runner makes for one node; the mail service is a stand-in that remembers the keys it has seen.',
        kind: 'run',
        logs: false,
        code: `// src/flows/connectors.ts
import { defineNamespace, Dto, Field, Fqn } from '@leyyo/core';
import { flowConnectors, type ConnectorSpec } from '@leyyo/flow-engine';

${sendEmailOf()}

flowConnectors.attach(sendEmail);

const call = {
  input: { to: 'aiko@mail.example', subject: 'Your order R-1042' },
  secrets: { MAIL_API_KEY: 'k-mail', SMS_API_KEY: 'k-sms' }, // every $config value of the flow
  stepKey: 'run-7:node-2:1', // {run}:{node}:{visit}
};
const first = await flowConnectors.execute('velo.notify.SendEmail@1', call);
const again = await flowConnectors.execute('velo.notify.SendEmail@1', call); // the same step, on the pod that took over
out('first.output', first.output);
out('again.output', again.output);
out('sent', sent); // one mail, and only the secret the connector named`,
      },
    ],
    nest: 'An n8n node reads its credentials through `this.getCredentials(name)` and its parameters unchecked; a Temporal activity gets whatever the workflow passes and is retried by Temporal, idempotency left to the activity.',
  },
  {
    id: 'ports',
    level: 'scale',
    principles: ['fail-fast', 'ubiquitous-language'],
    label: 'Ports, node ports and their kinds',
    summary:
      'A node is left by a port, and the edges of a blueprint start from a port, so every way out has a name: `default` and `error` on every connector (no `error` on a trigger), and the connector’s own `ports` (`PortSpec`: `name`, `kind`, `label`, `color`), such as `bounced`, `approve`, `each`. Some ports belong to a node, not to its connector: the branches of an `If`, the cases of a `Switch`, later the buttons of a human task. A connector with `dynamicPorts: true` lets each node give them (`ports` of the `NodeJson`, `PortJson` with a required `kind`), its step sees them in `node.ports` and may answer them; the blueprint check refuses node ports on any other connector, and a node port that is not a new kebab-case name of a known kind. Every port has a kind, a literal like a log level, so an editor colours it the same in every flow and a run that ends badly can be counted: `positive` (approve, payment received), `negative` (reject, bounced), `neutral` (`default`, delegate; the kind of a port that gives none), `warning` (a timeout), `error` (`error`). The kinds are `PortKindItems` (`PortKind`, FQN `leyyo.flow.engine.PortKind`) and the kinds of connectors `ConnectorKindItems` (`ConnectorKind`, `leyyo.flow.engine.ConnectorKind`), both with English texts in the package. `color` is a hint for that port only. When a connector is attached, everything is checked and a problem is `leyyo.flow.engine.invalid-connector` with the `connector`, the `problem`, a `hint` and a `fix` in its params: an FQN that is not dotted lowercase segments ending in a PascalCase name (`SendSms is not an FQN`), a version that is not a whole number from 1, an unknown kind (`robot is not a connector kind`), a trigger without `listen` or with `execute` (`a trigger has listen and no execute`), another kind without `execute` or with `listen`, and a port whose name is not kebab-case, is `default` or `error`, is given twice, or has an unknown kind (`the port late is not a new kebab-case name of a known kind`).',
    examples: [
      {
        id: 'engine-invalid-port',
        title: 'A port named the JavaScript way is refused at start-up',
        intro:
          'A developer coming from the front end named the SMS connector’s port `notDelivered`. A port name ends up in stored blueprints, in the edges of every flow and in the editor, so it is kebab-case like every other name the platform keeps. The service refuses it when it starts, not on the day a clerk draws an edge to it.',
        kind: 'run',
        logs: false,
        code: `// src/flows/connectors.ts
import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors } from '@leyyo/flow-engine';

const FQN = defineNamespace('velo.notify');

try {
  flowConnectors.attach({
    fqn: FQN.of('SendSms'),
    version: 1,
    kind: 'action',
    ports: [{ name: 'notDelivered', kind: 'negative' }], // should be not-delivered
    sideEffects: true,
    execute: () => ({}),
  });
} catch (e) {
  if (e instanceof DeveloperError) out('problem', e.params['problem']);
}`,
      },
    ],
    nest: 'Node-RED numbers the outputs of a node (`outputs: 2`) and names them only in its editor; nothing checks them when the node is registered.',
  },
  {
    id: 'triggers',
    level: 'scale',
    principles: ['inversion-of-control'],
    label: 'Triggers: connectors that start runs',
    summary:
      'A `trigger` starts runs instead of running in one: an order placed in the shop, a webhook, a message on a topic. It has no `execute` but `listen(ctx)` (`ListenContext`): `ctx.secrets` holds the values of the secrets it names (read from the attached reader), `ctx.emit(output)` starts a run with its output as the run’s `input`, and `listen` answers a function that stops listening, so a connection it keeps open is closed with the application. Its ports are `default` only. In a blueprint a trigger is a start node: no edge may enter it, and when the run starts there it answers with the run’s `input`, so the next nodes read the event as `{{node-1.orderId}}`. Nobody calls `listen` by hand: `flowEngine.activate(blueprint)` checks the blueprint, keeps it in the blueprint store and marks its triggers to listen, and `FlowTriggerHost`, which joins the lifecycle of `@leyyo/core` when the package is imported (`@OnReady`, `@OnDrain`), calls `listen` of every trigger at the start of every activated flow when the application is ready (nothing listens before), and at the drain the stop each one answered; a flow activated after the ready stage listens at once. Activating the same `fqn@version` again replaces the old activation (its triggers stop, the new ones listen, so one listener stays); `flowEngine.deactivate(ref)` stops the triggers of a flow (`fqn@version`) and forgets it; a stop that throws is logged as a warning, and the others still stop. Versions are activated one by one, so two versions of a flow listen side by side until the old one is deactivated; `flowBlueprints` of `@leyyo/flow-entity` does both when a version is published and archived (see the life of a blueprint). `execute` of a trigger is `leyyo.flow.engine.not-executable`.',
    examples: [
      {
        id: 'engine-trigger',
        title: 'A packing run for every order placed',
        intro:
          'The warehouse wanted to stop polling for new orders. The `OrderPlaced` trigger listens to the shop’s own events and starts a packing run for each one; once the flow is deactivated, an order placed starts nothing. `shopEvents` stands for the shop’s event emitter.',
        kind: 'run',
        logs: false,
        code: `// src/orders/pack-order.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine, FlowTriggerHost } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test'; // hide

const ORDERS = defineNamespace('velo.orders');
// hide-start
const listeners = new Set<(order: { orderId: string }) => void>();
const shopEvents = {
  onPlaced: (listener: (order: { orderId: string }) => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  place: async (orderId: string) => {
    for (const listener of listeners) listener({ orderId });
    await new Promise((resolve) => setTimeout(resolve, 10));
  },
};
// hide-end
const packed: string[] = []; // what the warehouse got

flowConnectors.attach({
  fqn: ORDERS.of('OrderPlaced'),
  version: 1,
  kind: 'trigger',
  output: { type: 'object', properties: { orderId: { type: 'string' } } },
  sideEffects: false,
  listen: async ({ emit }) => {
    const stop = shopEvents.onPlaced((order) => void emit(order)); // each event starts a run
    return async () => stop(); // called at the drain, so the listener goes with the pod
  },
});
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

await flowEngine.activate(packOrder); // or flowBlueprints.publish of @leyyo/flow-entity
const app = await testKit.app({ classes: [FlowTriggerHost] }); // hide

await shopEvents.place('R-1042');
await shopEvents.place('R-1043');
await flowEngine.deactivate('velo.orders.PackPlacedOrder@1');
await shopEvents.place('R-1044'); // nobody listens any more
out('packed', packed);
await app.stop(); // hide`,
      },
    ],
    nest: 'A Node-RED input node opens its connection in its constructor and closes it on `close`; an n8n trigger node returns `closeFunction` from `trigger()`; both run inside their own runtime.',
  },
  {
    id: 'blueprints',
    level: 'scale',
    principles: ['single-source', 'separation-of-concerns', 'fail-fast'],
    label: 'Blueprints as JSON and their check: @leyyo/flow-types',
    summary:
      'An editor in a browser draws flows and the palette of connectors, and must not load the engine or Node.js to know their shapes. `@leyyo/flow-types` holds them as types only, with no dependencies and no code that runs: `BlueprintJson` is a flow as it is kept, exported and drawn, `fqn`, `version`, an optional `label`, `nodes`, `edges` and the optional `counters` of its made ids (see made ids and metrics); a `NodeJson` has an `id` kept for good (`node-3`: edges, samples and runs name it), its `connector` as `fqn@version`, its `inputs` (strings may hold references), its own `ports` (for a connector with `dynamicPorts`), a `label` and a `position` that only the editor reads; an `EdgeJson` leaves a `source` node by its `sourcePort` and enters a `target`. A version of a blueprint never changes: the engine keeps it as it was first saved and refuses other contents under the same `fqn@version` (`leyyo.flow.engine.changed-version`, see running).\n\n**Descriptors and kinds.** `ConnectorDescriptorJson` is what `describe()` gives, with `PortJson`, `ConnectorLookJson`, `ConnectorDefaultsJson`, `JsonSchemaObject` and `LocalText`. The kinds are plain strings there; their lists, `ConnectorKindItems` and `PortKindItems`, live in the engine, so the types package needs nothing at run time and the editor and the engine are checked by the compiler against the same JSON.\n\n**Checking a blueprint.** `flowEngine.check(blueprint)` checks one against the pool, as `start` does before anything runs, and stops at the first problem with the developer error `leyyo.flow.engine.invalid-blueprint` (the `flow`, the `problem`, a `hint` and a `fix` in its params): a node id given twice (`the node id node-2 is given twice`), a node naming a connector that is not attached, a node whose connector’s `check` refuses its inputs, node ports on a connector without `dynamicPorts` (`the node node-2 gives ports, which its connector does not take`) or with a name that is not new kebab-case of a known kind, an edge leaving by a port its node does not have (`the edge edge-2 leaves node-2 by opened, which is not a port of a node`) or entering a node that is not there (`the edge edge-2 enters node-9, which is not a node`), an edge entering a trigger (`the trigger node-1 has an edge entering it`), no node free of entering edges (`no node is free of entering edges, so nothing starts`), and a reference (`{{`) in an input its connector takes as written (`literalInputs`: `the node calc has a reference in expression, which is never filled`).\n\n**The check of a connector.** `check(inputs, node)` of a `ConnectorSpec` gets a node’s inputs as the blueprint gives them, references not filled yet, and the node itself (a `Task` counts its buttons among the node’s ports), and answers the problem as a phrase (`has no device`, which the check writes after the node: `the node node-4 has no device`) or `undefined`: it refuses what is wrong in every run (a missing list, an unknown operator) when the flow is saved, and leaves a value that only a reference gives to the run (`{{node-1.device}}` passes). Every logic node has one; a connector without it is checked by its input DTO when a step runs.',
    examples: [
      {
        id: 'engine-blueprint',
        title: 'A flow saved before its SMS connector ships',
        intro:
          'A clerk finished the order confirmation on Friday and saved it with an SMS node; the SMS connector ships with Monday’s build. The save endpoint checks the blueprint against the connectors this service has, so the clerk hears about it on Friday, not a customer on Saturday.',
        kind: 'run',
        logs: false,
        code: `// src/flows/flows.controller.ts
import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const NOTIFY = defineNamespace('velo.notify');
const ORDERS = defineNamespace('velo.orders');
flowConnectors.attach({ fqn: ORDERS.of('OrderPlaced'), version: 1, kind: 'trigger', sideEffects: false, listen: async () => async () => undefined }); // hide
flowConnectors.attach({ fqn: NOTIFY.of('SendEmail'), version: 1, kind: 'action', ports: [{ name: 'bounced', kind: 'negative' }], sideEffects: true, execute: () => ({}) }); // hide

// The body of POST /flows: what the editor sent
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

try {
  flowEngine.check(confirmOrder);
} catch (e) {
  if (e instanceof DeveloperError) out('problem', e.params['problem']); // shown to the clerk
}`,
      },
      {
        id: 'engine-blueprint-check',
        title: 'A push node with no device',
        intro:
          'The push connector knows what it needs from a node, so it checks each node when a flow is saved. A node with no device at all would fail in every run and is refused; a device that comes from a reference is only known when the step runs, so it passes.',
        kind: 'run',
        logs: false,
        code: `// src/flows/connectors.ts
import { defineNamespace, DeveloperError } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, NodeJson } from '@leyyo/flow-types';

const NOTIFY = defineNamespace('velo.notify');
const ORDERS = defineNamespace('velo.orders');
flowConnectors.attach({ fqn: ORDERS.of('OrderPlaced'), version: 1, kind: 'trigger', sideEffects: false, listen: async () => async () => undefined }); // hide
flowConnectors.attach({
  fqn: NOTIFY.of('SendPush'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  check: (inputs) => (inputs['device'] === undefined ? 'has no device' : undefined), // a reference counts: it is filled when the step runs
  execute: () => ({}),
});

// hide-start
const notifyOf = (push: NodeJson): BlueprintJson => ({
  fqn: ORDERS.of('NotifyCustomer'),
  version: 1,
  nodes: [{ id: 'node-1', connector: 'velo.orders.OrderPlaced@1', inputs: {} }, push],
  edges: [{ id: 'edge-1', source: 'node-1', sourcePort: 'default', target: push.id }],
});
// hide-end

try {
  flowEngine.check(notifyOf({ id: 'node-2', connector: 'velo.notify.SendPush@1', inputs: { text: 'Your order is confirmed' } }));
} catch (e) {
  if (e instanceof DeveloperError) out('problem', e.params['problem']);
}

flowEngine.check(notifyOf({ id: 'node-2', connector: 'velo.notify.SendPush@1', inputs: { device: '{{node-1.device}}', text: 'Your order is confirmed' } })); // passes`,
      },
    ],
    nest: 'Each embedded tool has its own export format (Node-RED flow JSON, n8n workflow JSON, BPMN XML for Camunda); the front end reads it with types of its own.',
  },
  {
    id: 'logic-nodes',
    level: 'scale',
    principles: ['single-source', 'fail-fast'],
    label: 'Logic nodes: If, Switch, Merge',
    summary:
      "The routing of a flow is done by built-in connectors of the namespace `leyyo.flow.engine`, attached when the package loads, described and drawn like any other (`kind: 'logic'`, no side effects, each with a JSON Schema of its input: `Foreach` requires `items`, `While` `maxIterations`), and kept by a test reset.\n\n**If and Switch.** `If@1` (`dynamicPorts`) takes `branches`, each a `port` of the node with conditions in `all` (every one holds) and `any` (one holds, when given); it leaves by the port of the first branch that holds, else by `default` (a basic order from the Netherlands goes to the shop). A condition is `{ value, op, values }`: the value is mostly a reference (`{{$input.tier}}`), and the operators are those of the filter contract of the lists: `eq`, `gt`, `gte`, `lt`, `lte`, `between` (two values), `in`, `starts`, `ends`, `contains`, `null`, `undefined`, `true`, `false`, `empty-array`, `includes` (the array has all values), `intersects` (it has one of them), each with its `not-` form; comparisons work on two numbers or two strings; any other pair does not hold, so its `not-` form does. `Switch@1` (`dynamicPorts`) takes a `value` and `cases` (`{ port, values }`) and leaves by the first case whose values hold it (strict equality), else by `default` (a size `m` that no case names).\n\n**Joining branches with Merge.** `Merge@1` joins branches: `mode: 'all'` (the default) waits until every edge entering it arrived, holding the run’s way on (`isHeld`) and counting in its `state`, then goes on once with `{ arrived: [...] }`; `mode: 'any'` goes on with the first arrival (`{ from }`) and stops the branches still on their way to it: the queued and waiting nodes from which the merge can be reached and which it does not lead back to leave the run, a `Delay` or a `Wait` among them included, so a late branch runs no side effect and keeps the run from no end (a later arrival of the same round would only be held). Inside a loop the branches on their way to the merge can also be reached from it (the loop leads back), so there a `Merge` `any` stops none of them and only holds their late arrivals.\n\n**Checks before a run.** Each logic node has a `check` (see blueprints), so a wrong input that every run would meet, an `If` without a list of branches, a branch without a port, an unknown operator in any branch (`the node route has the unknown operator \"near\"`), a `Switch` without a list of cases, a `Merge` mode other than `all` and `any`, a `While` without a whole `maxIterations` from 1, is refused by `flowEngine.check` and by `start` before anything runs, as `leyyo.flow.engine.invalid-blueprint`.\n\n**Checks when the node runs.** What only a reference gives (the list of a `Foreach`, a `maxIterations` read from the run) is checked when the node runs: a wrong value there, or one missing altogether (a reference that led nowhere), is the developer error `leyyo.flow.engine.invalid-logic`, with or without `ajv` (with it, the node’s input schema refuses a missing required input first, `has an input its schema refuses`; without it the node’s own check does), either way with the same params: the `node` (its id in the blueprint), the `problem`, a `hint` and a `fix`, and a message that names the node (`The node parts has an input its schema refuses: …`); it fails the run whatever its edges: never the `error` edge, since the blueprint is wrong, not the work (see loops). `Foreach@1` and `While@1` are loops, `Delay@1` and `Wait@1` waits: the next sections.\n\n**Why any stops late branches.** Why `any` stops the late branches instead of ignoring them: a branch that is only ignored still runs its side effects (the second courier is booked anyway).",
    examples: [
      {
        id: 'engine-logic',
        title: 'VIP orders to the manager, large ones to the warehouse',
        intro:
          'The shop’s manager wants to call every VIP from the Netherlands or Türkiye herself; a large order needs the warehouse to check stock first; everything else goes to the shop as before. The If node takes the first branch that holds, with the same operators as the filters of the shop’s lists, so nobody learns a second condition language. `velo.shop.Step@1` stands for the shop’s own steps.',
        kind: 'run',
        logs: false,
        code: `// src/orders/route-order.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepsOf()}
${buildersOf()}

const routeOrder: BlueprintJson = {
  fqn: SHOP.of('RouteOrder'),
  version: 1,
  nodes: [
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
    node('to-shop', 'velo.shop.Step@1'), // the default port: no branch held
  ],
  edges: [edge('route', 'manager', 'to-manager'), edge('route', 'large', 'to-warehouse'), edge('route', 'default', 'to-shop')],
};

const fromIstanbul = await flowEngine.start(routeOrder, { input: { tier: 'vip', country: 'TR', total: 50 } });
out('fromIstanbul.visits', fromIstanbul.visits);

const fromBerlin = await flowEngine.start(routeOrder, { input: { tier: 'vip', country: 'DE', total: 1500 } }); // a VIP, but not from NL or TR
out('fromBerlin.visits', fromBerlin.visits);`,
      },
      {
        id: 'engine-logic-merge-any',
        title: 'Book the courier that answers first, and only that one',
        intro:
          "Two couriers are asked for a pickup, and one of them takes an hour to confirm. Merge `any` goes on with the first answer and stops the other branch, so the slow courier is not booked as well and the run doesn’t sit waiting for it. (`mode: 'all'` is the opposite case: pack once both the stock check and the payment check arrived.)",
        kind: 'run',
        logs: false,
        code: `// src/shipping/book-courier.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepsOf()}
${buildersOf()}

const bookCourier: BlueprintJson = {
  fqn: SHOP.of('BookCourier'),
  version: 1,
  nodes: [
    node('start', 'velo.shop.Step@1'),
    node('slow-courier', 'leyyo.flow.engine.Delay@1', { delayMs: 3_600_000 }), // answers in an hour
    node('fast-courier', 'velo.shop.Step@1'),
    node('first', 'leyyo.flow.engine.Merge@1', { mode: 'any' }),
    node('book', 'velo.shop.Step@1'),
  ],
  edges: [
    edge('start', 'default', 'slow-courier'),
    edge('start', 'default', 'fast-courier'),
    edge('slow-courier', 'default', 'first'),
    edge('fast-courier', 'default', 'first'),
    edge('first', 'default', 'book'),
  ],
};

const run = await flowEngine.start(bookCourier, {});
out('run.status', run.status);
out('first', run.outputs['first']);
out('run.waits', run.waits); // the slow courier's hour is gone too`,
      },
    ],
    nest: 'n8n has IF, Switch and Merge nodes with their own condition editor; Camunda has BPMN gateways with FEEL expressions; neither shares the filter operators of the service’s own lists.',
  },
  {
    id: 'loops',
    level: 'scale',
    principles: ['fail-fast', 'timeouts'],
    label: 'Loops: Foreach and While',
    summary:
      'A loop is a cycle in the blueprint: the loop node leaves by a port into its body, and the last node of the body leads back to it, so the body is plain nodes that an editor draws like any other. `Foreach@1` takes `items` (mostly a reference, `{{$input.parts}}`), reads the list when a round starts and keeps it with the next index in its `state`; it leaves by `each` with `{ item, index }` for every item, one after the other (the body reads `{{parts.item}}`), then by `done` (`positive`) with `{ count }`, and forgets the round, so a later visit starts a new one. `While@1` takes conditions in `all` and `any`, the same as a branch of an `If`, read again on every visit, so they mostly name an output of the body (`{{ask.hasPart}}`), and `maxIterations`, a whole number from 1 that is required: it leaves by `loop` with `{ iteration }` while the conditions hold, by `done` with `{ iterations }` once they do not, and by `limit` (`warning`) with `{ iterations }` when they still hold after `maxIterations` turns, so a loop that would never end takes a way the flow chose instead of running to the step limit. Every visit of a node is a step of its own with its own key (`{run}:{node}:{visit}`), so each turn of the body calls its service with a new key, and the run counts it towards `maxSteps`. The check of a blueprint refuses a `Foreach` without `items` and a `While` whose `maxIterations` is not a whole number from 1 (a reference passes, the run checks its value); at run time a `Foreach` whose `items` is not a list, or a `maxIterations` read as no whole number from 1, is `leyyo.flow.engine.invalid-logic`, which fails the run. So is a value that is missing altogether (a reference that led nowhere): with `ajv` installed the node’s input schema refuses it first (`items` and `maxIterations` are required there: `The node parts has an input its schema refuses: Input is not valid`), without it the node’s own check does, and either way it is `invalid-logic`, never a `ValidationError`, and it fails the run even when the node has an `error` edge: the blueprint is wrong, and trying another way would hide it. A `While` without conditions holds every time and so ends by `limit` (three turns for `maxIterations: 3`).',
    examples: [
      {
        id: 'engine-loops',
        title: 'One checklist line per part of a repair',
        intro:
          'A repair order lists its parts, and the mechanic wants one line per part on the checklist before the bike is packed. The Foreach leaves by `each` for every part and by `done` once the list is through; the body of the loop is plain nodes, drawn like any other, that lead back to it. The workshop log is a stand-in.',
        kind: 'run',
        logs: false,
        code: `// src/workshop/check-parts.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const WORKSHOP = defineNamespace('velo.workshop');
const workshopLog: string[] = [];
flowConnectors.attach({
  fqn: WORKSHOP.of('Note'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: ({ input }) => {
    workshopLog.push((input as { text: string }).text);
    return {};
  },
});
${buildersOf()}
const note = (id: string, text: string = id): NodeJson => node(id, 'velo.workshop.Note@1', { text });

const checkParts: BlueprintJson = {
  fqn: WORKSHOP.of('CheckParts'),
  version: 1,
  nodes: [note('start'), node('parts', 'leyyo.flow.engine.Foreach@1', { items: '{{$input.parts}}' }), note('check', 'check {{parts.item}} #{{parts.index}}'), note('pack')],
  edges: [edge('start', 'default', 'parts'), edge('parts', 'each', 'check'), edge('check', 'default', 'parts'), edge('parts', 'done', 'pack')],
};

const run = await flowEngine.start(checkParts, { input: { parts: ['chain', 'brake', 'tyre'] } });
out('parts', run.outputs['parts']);
out('workshopLog', workshopLog);`,
      },
      {
        id: 'engine-loops-while',
        title: 'Ask suppliers until one has the part, but not forever',
        intro:
          'A brake lever for an old model is hard to find, so the flow asks suppliers one by one until one has it. `maxIterations` is required on purpose: a part nobody has ends by the `limit` port after five tries, a way the flow chose, instead of looping until the run’s step limit. Each turn calls the supplier service with a new step key. The supplier service is a stand-in; the third supplier has the part.',
        kind: 'run',
        logs: false,
        code: `// src/workshop/find-part.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const WORKSHOP = defineNamespace('velo.workshop');
const supplierKeys: string[] = []; // the step keys the supplier service got, without the run id
flowConnectors.attach({
  fqn: WORKSHOP.of('AskSupplier'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  execute: ({ stepKey }) => {
    supplierKeys.push(stepKey.split(':').slice(1).join(':'));
    return { output: { hasPart: supplierKeys.length >= 3 } };
  },
});
flowConnectors.attach({ fqn: WORKSHOP.of('Order'), version: 1, kind: 'action', sideEffects: true, execute: () => ({}) }); // hide
flowConnectors.attach({ fqn: WORKSHOP.of('OpenRequest'), version: 1, kind: 'action', sideEffects: false, execute: () => ({}) }); // hide
${buildersOf()}

const findPart: BlueprintJson = {
  fqn: WORKSHOP.of('FindPart'),
  version: 1,
  nodes: [
    node('request', 'velo.workshop.OpenRequest@1'),
    node('until-found', 'leyyo.flow.engine.While@1', { all: [{ value: '{{ask.hasPart}}', op: 'not-true' }], maxIterations: 5 }),
    node('ask', 'velo.workshop.AskSupplier@1'),
    node('order', 'velo.workshop.Order@1'),
    node('give-up', 'velo.workshop.Order@1'), // by the limit port: tell the customer
  ],
  edges: [edge('request', 'default', 'until-found'), edge('until-found', 'loop', 'ask'), edge('ask', 'default', 'until-found'), edge('until-found', 'done', 'order'), edge('until-found', 'limit', 'give-up')],
};

const run = await flowEngine.start(findPart);
out('until-found', run.outputs['until-found']);
out('supplierKeys', supplierKeys);`,
      },
    ],
    nest: 'n8n runs a node once per item of its input and has a Loop Over Items node; Node-RED splits a message and joins it again; Camunda has multi-instance activities and loops on a task, with FEEL conditions.',
  },
  {
    id: 'waits',
    level: 'scale',
    principles: ['separation-of-concerns', 'timeouts'],
    label: 'Waits, signals and wake: Delay and Wait',
    summary:
      'A step may answer a `wait` (`StepWait`): a time (`delayMs`), a signal with a correlation key (`signal: { name, key }`), or both, and the port of each (`onTime`, `onSignal`, `default` when missing). The run keeps it in `waits` (`WaitEntry`: the node, the node it came from, `until` in ISO 8601 UTC, the signal and both ports), asks the attached delayer to wake it at `until` (`schedule(runId, until)` of a `FlowDelayer`; three days later for the payment below), and goes on with its other branches; once only waits are left it is `waiting`, without an owner or a lease.\n\n**The two waiting nodes.** Two logic nodes wait: `Delay@1` takes `delayMs` (0 or more) and then leaves by `default`; `Wait@1` takes a `signal` name and a `key` (a string or a number, mostly a reference such as `{{$input.orderId}}`) and an optional `timeoutMs`, leaves by `default` with the data of the signal, or by `timeout` (`warning`) when the time passed first.\n\n**Signals and wakes.** `flowEngine.signal(name, key, data)` finds the runs waiting for that name and key (the run store’s `findWaiting`), ends their waits with `data` as the node’s output, drives them on, and answers how many runs went on; a signal nobody waits for answers 0 and is not kept, so it must come after the wait began (a payment that comes after the reminder finds nothing). `flowEngine.wake(runId, now)` is what the delayer calls, with the time the wake was scheduled for: it ends the waits whose `until` is at or before `now` (the current time when left out) and drives the run on; a wake before the time leaves the run as it is (woken after one hour, it is still `waiting`), so a delayer may call it early or twice.\n\n**The inbox of a run.** Every arrival (a signal, a wait’s time, a task’s answer, the end of a called run) goes through the run’s inbox (`FlowRun.inbox`, entries of `InboxEntry`, since 0.1.15): a `waiting` run takes the entry at once, in the one write that ends its waits and makes it `running` again; a `running` run, driven here, on another pod, handed to a queue or held by a process that died, gets the entry added to its inbox and nothing else, and its driver takes the inbox before it lets the run wait or end (the recovery of a dead driver does the same). Each entry is taken once, in the same write as its effect; one that matches no wait any more (its wait was ended by an earlier entry, or its branch cancelled) is dropped, and a signal for a running run is kept even before its wait is written (a task answered between its creation and the step’s write).\n\n**Why an inbox.** Why: a run with two live branches is written after every step while an arrival for the other branch may come at the same moment; before 0.1.15 that arrival lost the race with `RunChangedError` and was dropped, so the run waited for ever while its caller saw success (two parallel waits of the same length were enough), and writing it again on top of a driven run would have run a step twice.\n\n**Failed runs and the default delayer.** A run that fails while one of its branches waits is over: it drops its waits and its queue, so a signal or a wake that comes later finds nothing and the run stays `failed`. Without an attached delayer the engine wakes runs with `timerDelayer`, timers of its own process, which are lost when it stops; a service whose waits are longer than a deploy attaches one that survives restarts (next section).',
    examples: [
      {
        id: 'engine-waits',
        title: 'Ship when the bank transfer arrives',
        intro:
          'Some riders pay by bank transfer, which takes a day or two. The flow thanks them at once and then waits for the payment of this order, matched by its id; the bank’s webhook calls `flowEngine.signal`. While it waits, the run is a record and nothing more: no process holds it, no timer runs in memory. A payment for another order wakes nothing here.',
        kind: 'run',
        logs: false,
        code: `// src/orders/await-payment.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepsOf()}
${buildersOf()}
flowEngine.use({ delayer: { schedule: async () => undefined } }); // hide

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

const run = await flowEngine.start(awaitPayment, { input: { orderId: 'R-1042' } });
out('run.status', run.status);

// src/payments/bank-webhook.ts: the bank tells us about each transfer
const forOtherOrder = await flowEngine.signal('order-paid', 'R-9999', { amount: 950 });
out('forOtherOrder', forOtherOrder);
const forThisOrder = await flowEngine.signal('order-paid', 'R-1042', { amount: 950 });
out('forThisOrder', forThisOrder);

const shipped = await flowEngine.find(run.id);
out('shipped?.status', shipped?.status);
out('paid', shipped?.outputs['paid']);`,
      },
      {
        id: 'engine-waits-timeout',
        title: 'No transfer in three days: send a reminder',
        intro:
          'When the money doesn’t come, the rider gets a reminder after three days. The delayer calls `flowEngine.wake` with the time it was asked for. A wake that comes early (here after an hour) leaves the run waiting, so a delayer that wakes early or twice does no harm.',
        kind: 'run',
        logs: false,
        code: `// src/orders/await-payment.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepsOf()}
${buildersOf()}
flowEngine.use({ delayer: { schedule: async () => undefined } }); // hide

const awaitPayment: BlueprintJson = {
  fqn: SHOP.of('AwaitPayment'),
  version: 1,
  nodes: [
    node('placed', 'velo.shop.Step@1'),
    node('paid', 'leyyo.flow.engine.Wait@1', { signal: 'order-paid', key: '{{$input.orderId}}', timeoutMs: 3 * DAY }),
    node('ship', 'velo.shop.Step@1'),
    node('remind', 'velo.shop.Step@1'),
  ],
  edges: [edge('placed', 'default', 'paid'), edge('paid', 'default', 'ship'), edge('paid', 'timeout', 'remind')],
};
const run = await flowEngine.start(awaitPayment, { input: { orderId: 'R-1043' } });

// What the delayer calls, an hour later and four days later
const early = await flowEngine.wake(run.id, new Date(Date.now() + DAY / 24));
out('early?.status', early?.status);

const late = await flowEngine.wake(run.id, new Date(Date.now() + 4 * DAY));
out('late?.status', late?.status);
out('late?.visits', late?.visits);`,
      },
    ],
    nest: 'Temporal waits with `workflow.sleep` and `condition` on its own server; n8n has a Wait node that resumes by a webhook or a time and keeps the execution in its own database; Camunda has message catch events with correlation keys.',
  },
  {
    id: 'delayer',
    level: 'scale',
    principles: ['inversion-of-control', 'solid-d'],
    label: 'The delayer: timerDelayer and delayedDelayer',
    summary:
      "A delayer wakes something at a time; the contract is `FlowDelayer` of `@leyyo/flow`, shared by every kind of flow run, with one method, `schedule(target, at)`, and one promise: the wake of `target` is called with `at` (ISO 8601, UTC) at that time or a little after, also when the process that asked has stopped. The wake judges by `at`, the time the wake was meant for, never by its own clock, so a job that runs late still ends exactly the waits it was made for, and one that runs early ends none. The engine schedules after the run was written with its wait, once per wait with a time, and never cancels: a wait ended by its signal leaves the wake behind, which then finds nothing due. `timerDelayer(wake)` of `@leyyo/flow` keeps the promise inside one process: a timer per wake, not holding the process open, lost on a restart; it is what the engine uses until another is attached, enough for tests and for waits shorter than a deploy. `delayedDelayer(name, wake)` of `@leyyo/flow-entity` keeps it across restarts and pods with delayed jobs of `@leyyo/delayed`: each `schedule` is a job (`leyyo.flow.entity.FlowWakeJob`) due at `at` and keyed by the delayer, the target and the time, so a step tried twice schedules one job, and a job runs once across pods. The job finds the wake by the delayer’s `name` on the pod that picks it, so every process that runs delayed jobs makes the delayer with the same name at start: a job whose delayer this process never made fails with the developer error `leyyo.flow.entity.unknown-delayer` (with `delayer`, `problem`, `hint` and `fix` in its params), and the job is tried again like any failed delayed job (`DelayedSettings.maxAttempts`, 10), then parked: a wake picked by a pod that lacks the delayer is tried again later, by whichever pod picks it then. For the engine: `flowEngine.use({ delayer: delayedDelayer('leyyo.flow.engine', (id, at) => flowEngine.wake(id, new Date(at))) })`. The store of the delayed jobs is attached by the application: the records store of `@leyyo/delayed-records` in production (`DelayedRecords.create().configure({ store: 'main' }).attach()`), below the memory store (`delayedJobs.attachMemory()`), with the time moved by `delayedJobs.runDue(at)`, which answers how many jobs ran.",
    examples: [
      {
        id: 'engine-delayer',
        title: 'Tomorrow’s reminder survives tonight’s deploy',
        intro:
          'The first version used the default timers, and the deploy at two every night swallowed every reminder that was waiting. Now the wait is a delayed job in the service’s database: it survives a restart and runs on one pod. `runDue` with a later time stands for the runner of the delayed jobs, and the memory store for the records store of `@leyyo/delayed-records`.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts and src/orders/remind-tomorrow.flow.ts
import { defineNamespace } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { delayedDelayer } from '@leyyo/flow-entity';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepsOf()}
${buildersOf()}

delayedJobs.attachMemory(); // in production: DelayedRecords.create().configure({ store: 'main' }).attach()
// Every pod makes the delayer with the same name, so whichever pod runs the job finds the wake
flowEngine.use({ delayer: delayedDelayer('leyyo.flow.engine', (id, at) => flowEngine.wake(id, new Date(at))) });

const run = await flowEngine.start({
  fqn: SHOP.of('RemindTomorrow'),
  version: 1,
  nodes: [node('placed', 'velo.shop.Step@1'), node('pause', 'leyyo.flow.engine.Delay@1', { delayMs: DAY }), node('remind', 'velo.shop.Step@1')],
  edges: [edge('placed', 'default', 'pause'), edge('pause', 'default', 'remind')],
});
out('run.status', run.status);

const inAnHour = await delayedJobs.runDue(new Date(Date.now() + DAY / 24));
out('inAnHour.ran', inAnHour.ran);

const tomorrow = await delayedJobs.runDue(new Date(Date.now() + DAY + 1000));
out('tomorrow.ran', tomorrow.ran);
await new Promise((resolve) => setTimeout(resolve, 20)); // hide

const reminded = await flowEngine.find(run.id);
out('reminded?.status', reminded?.status);`,
      },
    ],
    nest: 'Temporal keeps its timers on its own server; with BullMQ a NestJS service adds a delayed job by hand and resumes its own state when it runs.',
  },
  {
    id: 'recovery',
    level: 'scale',
    principles: ['graceful-degradation', 'separation-of-concerns'],
    label: 'Leases, recovery and the stores',
    summary:
      "A process that drives a run holds it: the run names its `owner` and holds a lease until `leaseUntil`, renewed with every step and, while a step runs, every third of `leaseMs` (`LeaseHeartbeat`, since 0.1.15), `leaseMs` long (60000 by default; `flowEngine.configure({ leaseMs })`). Why the heartbeat: renewed only in each step’s write, a step longer than `leaseMs` was taken over while it ran and ran twice. A beat is a write of the run’s revision that keeps the inbox entries added meanwhile; one that meets another write stops, as the run was taken over. A run that waits or ended has neither. When a pod dies in the middle of a run, the run stays `running` with a lease that ends; `flowEngine.recover(now)` finds such runs (the run store’s `findStale`), takes each over by writing it with its own lease, and drives it on from its queue of nodes (with a `FlowQueue` attached it hands the run to that queue instead), answering how many it took (0 when nothing is stale, as an hour before the lease ended, and 0 again once the run is done). A run counts its take-overs (`FlowRun.takeOvers`): a take-over from a driver that died adds one, a step written ends the count, and past `maxTakeOvers` (3; `FLOW_ENGINE_MAX_TAKE_OVERS`) the recovery fails the run with `RunTakeOverLimitError` at the node at the head of its queue instead of taking it over again. Why: a step that kills its process (out of memory, a native crash) was taken over and killed the next pod, without end; `maxSteps` still bounds the whole run, as each step has its own count. In an application `FlowHost` of `@leyyo/flow` calls it at start and then every few seconds (next section); a test or a script calls it itself, as below. Every write goes through the run’s `revision`: `RunStore.update(run)` replaces the stored run only when it still has that revision and gives back the copy with the next one; another write that came first is `RunChangedError` (409, FQN `leyyo.flow.engine.RunChangedError`), and the process that lost stops driving the run, so two pods never drive one. A driver whose write meets a run that differs only by inbox entries added meanwhile writes its step again on top of them; any other change still means another process took the run. A `RunStore` keeps runs (`insert`, `find`, `update`, `findWaiting(signal)`, `findStale(now)`); a `BlueprintStore` keeps blueprints by `fqn@version` (`save`, `find`), so a run that is woken, signalled or taken over finds the version it started with. The stores are kept by name, one registry per kind, `flowRunStores` and `flowBlueprintStores` (with `flowTaskStores` and `flowTableStores` for the tasks and the named tables): `attach(name, store)`, `attachMemory(name?, { memory: { reason } })`, `get(name?)` and `find(name?)`, with `main` by default, the store the engine runs on. `attachMemory` keeps them in the memory of one process (tests, scripts, one pod): what it holds is lost when the pod dies, and every pod keeps its own. Without an attached `main`, the first call that needs it makes a memory one: a developer warning in `development` and `test`, refused elsewhere (the developer error `leyyo.flow.engine.memory-refused`) unless a reason is given, `attachMemory('main', { memory: { reason } })` or `FLOW_RUNS_MEMORY_REASON`, `FLOW_BLUEPRINTS_MEMORY_REASON`, `FLOW_TASKS_MEMORY_REASON` and `FLOW_TABLES_MEMORY_REASON`. A taken name is `leyyo.flow.engine.name-taken`, another name never attached `leyyo.flow.engine.unknown-store`, a name that is not kebab-case `leyyo.flow.engine.invalid-name`. `FlowRunRecords` of `@leyyo/flow-records` and `FlowBlueprintEntity` of `@leyyo/flow-entity` attach stores that keep them in the service’s own database (next section), and an application may attach a store of its own that keeps these promises.",
    examples: [
      {
        id: 'engine-recovery',
        title: 'A shipping run picked up after its pod died',
        intro:
          'Kubernetes moved a pod in the middle of a shipping run. The run’s record still says `running`, owned by the pod that is gone, and its lease has ended. `recover` takes it over with a lease of its own and finishes it from its queue of nodes. The record below is what the pod left behind; in an application `FlowHost` calls `recover` every few seconds, so nobody calls it by hand.',
        kind: 'run',
        logs: false,
        code: `// src/flows/recovery.ts
import { defineNamespace } from '@leyyo/core';
import { flowBlueprintStores, flowConnectors, flowEngine, flowRunStores, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepsOf()}
${buildersOf()}
const runs = flowRunStores.attachMemory('main', { memory: { reason: 'an example of the site' } });
const blueprints = flowBlueprintStores.attachMemory('main', { memory: { reason: 'an example of the site' } });
flowEngine.configure({ leaseMs: 30_000 }); // longer than any step takes

const ship: BlueprintJson = { fqn: SHOP.of('ShipOrder'), version: 1, nodes: [node('pick', 'velo.shop.Step@1'), node('pack', 'velo.shop.Step@1')], edges: [edge('pick', 'default', 'pack')] };
await blueprints.save(ship);
// What the pod left: written after its first step, its lease over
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
  revision: 3,
};
await runs.insert(left);

const takenOver = await flowEngine.recover();
out('takenOver', takenOver);

const run = await runs.find('run-41');
out('run?.status', run?.status);
out('run?.steps', run?.steps);
out('run?.owner', run?.owner); // a finished run has no owner`,
      },
    ],
    nest: 'Temporal replays a workflow from its event history on another worker; BullMQ moves a job whose lock expired back to waiting. Both live outside the service’s own database.',
  },
  {
    id: 'application',
    level: 'scale',
    principles: ['graceful-degradation', 'inversion-of-control'],
    label: 'The engine in an application: FlowHost, runs on system records, blueprints on entities',
    summary:
      'A service that runs flows on several pods attaches three parts at start and lists one host. The runs on system records: `FlowRunRecords.create().configure({ store, shouldCreateCollections }).attach()` of `@leyyo/flow-records` hands the run store to `flowRunStores` and answers it (`RecordsRunStore`; `create(name = \'main\')` names the run store, and the engine runs on `main`; `configure` once, a second call is the developer error `leyyo.flow.records.configured`, and `attach()` without it `leyyo.flow.records.not-configured`). It keeps the runs in two collections of the record layer of `@leyyo/record` (the system records of the entity page), on the record store the service has (`main` when left out): `leyyo_flow_runs`, one record per run under its id, the `FlowRun` in JSON as the engine writes it with its own `revision`, plus `leaseMs`, the end of its lease in milliseconds, for the index `stale` (status, leaseMs); and `leyyo_flow_run_signals`, one record `{ signal, runId }` per signal a run waits for (the signal as `[name, key]` in JSON), with the indexes `signal` and `run`. So `signal` finds the waiting runs by the signal’s records and the recovery the stale ones (`running`, lease ended) on an index, page by page, never by reading every run.\n\n**Signals and revisions.** Why the signals are a collection of their own: the record layer indexes no list field on every database. A signal is written before its run, so a signal never misses a run; one left by a run that moved on costs a read and is skipped, and the signals of a run are removed when it ends. A write goes at the revision of the record read while the run’s own `revision` is unchanged, and any other is `RunChangedError`, so two pods never both write a step; the lease stays in the run’s record, fenced by that revision, and is not a lock of `@leyyo/lock`.\n\n**Making the collections.** `leyyo run core.schema` makes the two collections and their indexes in the deploy: the record layer adds the step `records.flow.main` for them, so the application writes no schema step. The application does not open the store either: `FlowEngineHost` of `@leyyo/flow-engine`, which joins the application when the package is imported, calls the run store’s `open()` when the application gets ready, before the recovery of `FlowHost` and the triggers use it (once per store; a store without an `open`, the memory one, needs nothing). In development and test that `open()` makes the collections itself, then checks them. `store.applySchema()` does it by hand (`planSchema()` lists them), and `shouldCreateCollections: true` at `open` in any environment. In staging and production `open()` only checks them, and a missing table or index stops the start with `leyyo.record.missing-collection`, instead of the first run failing at its first write.\n\n**Moving from entity runs.** Until 2026-12-02 the runs were entities: `entityRunStore` and `FlowRunRecord` of `@leyyo/flow-entity` and the `runs` option of `EntityFlowStorage` are removed. A run is written by the engine alone, once per step, read by its id, by a signal and by the recovery, and never shown or edited as a record, so it needs none of what an entity adds (cache, events, outbox, history, trash). The old collection `flow_runs` is never read, renamed or dropped: runs that ended need nothing, and a service with runs that wait or run copies them once with a script (the README of `@leyyo/flow-records` has it); without the copy the old runs simply never go on.\n\n**The parts still on entities.** What stayed entities: the blueprints (people draft, publish and archive them), the human tasks (an inbox per person, with pages and rights) and the named tables (edited by people) are data of the application, in `leyyo_flow_blueprints`, `leyyo_flow_tasks` and `leyyo_flow_tables`; and the runs of sagas (`@leyyo/flow-saga`), because their last write puts the end event into the outbox in the same transaction, which the record layer on purpose has not: moved, the event and the run would be two writes that can split. `@leyyo/flow-records` is experimental (2.0.0): no stability promise yet.\n\n**The blueprint store.** The blueprints on entities: `FlowBlueprintEntity.create().configure({ store }).attach()` of `@leyyo/flow-entity` hands the blueprint store to `flowBlueprintStores` and answers it, and keeps them as records of `@leyyo/entity` (`EntityFlowStorage`: `store`, `main` when missing; `blueprints`, collection `leyyo_flow_blueprints`). Each setup of the package (`FlowBlueprintEntity`, `FlowTableEntity`, `FlowTaskEntity`) is `create(name = \'main\')`, `configure(storage)` once (`leyyo.flow.entity.configured` the second time) and `attach()`; `attach()` without `configure` is `leyyo.flow.entity.not-configured`. A blueprint is a `FlowBlueprintRecord` by its reference (`fqn@version`) with a filterable `status`, kept as it was saved first: saving a version again changes nothing, so a run on any pod reads the version it started with, and two pods that save the same new version at the same moment both go on (the `UniqueConflictError` of the second insert means the first one saved it). The engine reads the version back after it saves, so a start or an activation with other contents under a kept reference is `leyyo.flow.engine.changed-version` here as in memory. A version the engine saves itself (`start`, `activate`) is `published`; drafts are saved by `flowBlueprints` (see the life of a blueprint). The blueprint record is the platform’s own (`leyyoOwned`), with no soft delete.\n\n**The delayer and the host.** The delayer: `delayedDelayer` (see the delayer), so a wait survives a deploy and wakes on one pod. The host: `FlowHost` of `@leyyo/flow` joins the lifecycle when the package is imported (an `@Injectable` with `@OnReady` and `@OnDrain`): from the ready stage to the drain it runs a recovery round at start and one every `FlowSettings.intervalMs` (10000; a setting, so it changes while the service runs: `{ "leyyo.flow.FlowSettings": { "intervalMs": 5000 } }`), and the drain waits for the running round. A round asks each recovery registered with `flowRecoveries` and sums what they took over; the engine registers its own, `leyyo.flow.engine` (`flowEngine.recover`), when it loads, and `@leyyo/flow-saga` registers `leyyo.flow.saga` (`sagas.recover`), so one loop and one setting take over every kind of run whose pod died. `flowRecoveries.register(name, recovery)` takes a `Recovery`, `(now) => Promise<number>`, once per name (a second is the developer error `leyyo.flow.duplicate-recovery`: `the recovery leyyo.flow.engine is registered already`); `runAll(now?)` runs every one, and one that throws is logged and the others still run. Without a queue, the pod that starts, signals, wakes or recovers a run drives it; with one, any pod does (next section).\n\n**The tenant of a run.** A run goes on outside the call that started it (a wake, a signal, a take-over, a queue’s job), where no call carries the tenant, so a step that wrote a record of an isolated entity failed or wrote in the tenant of whatever process went on with it. `flowEngine.use({ isolation: entityRunIsolation })` (a `FlowIsolation` of the engine, `capture()` and `runIn(values, work)`; `entityRunIsolation` of `@leyyo/flow-entity` reads and gives back the values of `entityContext`, since 0.1.15 of the engine) keeps the isolation values of the starting call in the run (`run.isolation`) and runs every step in them, wherever and whenever the run goes on: a run of tenant A never writes as B, also when B’s call signals it. A called run keeps its caller’s tenant; a run started without isolation values keeps none. Only the isolation is kept, never the caller’s identity or permissions, so a run going on later never acts as that user.\n\n**Reading a run across tenants.** A run is read and moved by its id only in its own tenant (since 2026-12-02): `find`, `cancel`, `wake` and `drive` of a call with isolation values answer a run of another tenant, or of none, as missing and never move it; a call without them (a job, a timer, the system) reaches any run. The check is the engine’s, not the store’s, so every run store has it. A signal is not a read by id: it reaches the waiting runs of every tenant, since a payment provider’s webhook names no tenant, and each runs in its own. The run records carry the tenant as a value of the run and are not isolated, because the recovery and the signal scan run across tenants; blueprints and named tables are definitions every tenant shares.\n\n**Why no workflow server.** Why on the service’s own database and not on a workflow server: the engine runs on the database, the delayed jobs and the queue the service already has, so a flow adds no cluster to operate; the price is that the editor, the inbox of approvals and where the flows are stored are the application’s to build.',
    examples: [
      {
        id: 'engine-application',
        title: 'The payment flow on the service’s own database',
        intro:
          'Ops asked: "do we need a workflow cluster for this?" No. The runs are system records in the record store the service already has, the waits are delayed jobs, and `FlowHost` runs the recovery on every pod. The bank’s signal finds the waiting run by the signal’s own record, never by reading every run. The memory record store stands for the service’s database.',
        kind: 'run',
        logs: false,
        code: `// src/main.ts and src/orders/await-payment.flow.ts
import { defineNamespace } from '@leyyo/core';
import { delayedJobs } from '@leyyo/delayed';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { FlowHost } from '@leyyo/flow';
import { delayedDelayer, entityRunIsolation, FlowBlueprintEntity } from '@leyyo/flow-entity';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import { FlowRunRecords } from '@leyyo/flow-records';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test'; // hide

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepsOf()}
${buildersOf()}

// main.ts: the stores and the parts of the engine, attached once at start-up; FlowEngineHost opens the run store
// when the application gets ready (a missing table stops the start), then FlowHost recovers
const runs = FlowRunRecords.create().configure({ store: 'main' }).attach(); // leyyo_flow_runs and leyyo_flow_run_signals of the store main
function attachFlowParts(): void {
  delayedJobs.attachMemory(); // in production: DelayedRecords.create().configure({ store: 'main' }).attach()
  FlowBlueprintEntity.create().configure({ store: 'main' }).attach(); // blueprints stay entities: people draft and publish them
  flowEngine.use({
    delayer: delayedDelayer('leyyo.flow.engine', (id, at) => flowEngine.wake(id, new Date(at))),
    isolation: entityRunIsolation, // a run keeps the tenant of the call that started it; its steps run in it
  });
}
const app = await testKit.app({ classes: [RecordStoreHost, FlowHost], setup: () => { MemoryRecordStore.create().attach(); attachFlowParts(); } }); // hide

const awaitPayment: BlueprintJson = {
  fqn: SHOP.of('AwaitPayment'),
  version: 1,
  nodes: [node('placed', 'velo.shop.Step@1'), node('paid', 'leyyo.flow.engine.Wait@1', { signal: 'order-paid', key: '{{$input.orderId}}', timeoutMs: 3 * DAY }), node('ship', 'velo.shop.Step@1')],
  edges: [edge('placed', 'default', 'paid'), edge('paid', 'default', 'ship')],
};
const run = await flowEngine.start(awaitPayment, { input: { orderId: 'R-1042' } });

// The run as it sits in leyyo_flow_runs, under its id
const { flow, status } = (await runs.runs.get(run.id))?.value ?? {};
out('record', { flow, status });

const signalled = await flowEngine.signal('order-paid', 'R-1042', { amount: 950 });
out('signalled', signalled);
const shipped = await runs.find(run.id);
out('shipped?.status', shipped?.status);
await app.stop(); // hide`,
      },
    ],
    nest: 'Temporal needs its own cluster and a database for its history; n8n keeps its executions in its own database; a NestJS service with BullMQ writes its own recovery of stalled jobs around Redis.',
  },
  {
    id: 'queue',
    level: 'scale',
    principles: ['graceful-degradation', 'inversion-of-control'],
    label: 'Runs on every pod: a queue and drive',
    summary:
      'By default the process that starts a run drives it, and so do the one that signals it, the one the delayer wakes and the one that recovers it: a pod with many runs drives them all. `flowEngine.use({ queue })` attaches a `FlowQueue` of `@leyyo/flow`, one method, `push(target)`, which the application backs with the queue it has (`@leyyo/queue`): then `start`, `signal`, `wake` and `recover` write the run and hand its id to the queue instead of driving it, and `start` answers the run `running`, without an owner. The application’s worker calls `flowEngine.drive(runId)` on whichever pod takes the job: it reads the run, takes the lease (`owner`, `leaseUntil`) with a revision write and drives it as before, step by step. A run that is not `running` (it waits, it ended) is answered as it is (a job delivered again after the run completed changes nothing), and so is a run another live process holds (another owner, a lease not over), so a job delivered twice never drives one run on two pods; a second job of a run that this process is driving at that moment is answered as it is too (the run’s lease names this process, so only the process itself can tell), so two jobs of one run on one pod never drive it side by side; the write of the lease decides when two pods try at once, and the one that lost answers the run as stored. A handed-off run gets a lease without an owner, `handOffMs` long (900000, 15 minutes, `FLOW_ENGINE_HAND_OFF_MS`; since 0.1.15, before it was `leaseMs`): if its job is lost, the lease ends and the recovery of `FlowHost` hands the run to the queue again (`recover` counts it and pushes its id once more, and a lost job adds no take-over, since no driver died on it). Why so long: the engine cannot tell a late job from a lost one, and with the 60-second lease a backlog longer than a minute handed every waiting run to the queue a second time. A job whose lease write meets an inbox that grew reads the run again, up to five times, then hands the run to the queue again itself. The engine knows no queue system, and a target pushed twice may run twice, so `drive` is what keeps it once. One run is driven by one pod at a time; its parallel branches run one after the other there. In tests the queue is an array and the test drives each id; `flowEngine.$testReset()` drops the queue.',
    examples: [
      {
        id: 'engine-queue',
        title: 'Spread the runs over every pod',
        intro:
          'On Black Friday one pod was driving four thousand runs while five others sat idle: whoever starts a run drives it. With a queue attached, `start` writes the run and hands its id to the queue, and whichever pod takes the job calls `drive`. A job delivered twice is harmless: `drive` takes the run’s lease first and leaves alone a run that another live pod holds. Here `jobs` stands for the queue; the next example is the real wiring.',
        kind: 'run',
        logs: false,
        code: `// src/flows/flow-queue.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepsOf()}
${buildersOf()}
const jobs: string[] = [];
flowEngine.use({ queue: { push: async (id) => void jobs.push(id) } });

const ship: BlueprintJson = { fqn: SHOP.of('ShipOrder'), version: 1, nodes: [node('pick', 'velo.shop.Step@1'), node('pack', 'velo.shop.Step@1')], edges: [edge('pick', 'default', 'pack')] };
const run = await flowEngine.start(ship);
out('run.status', run.status);
out('run.owner', run.owner); // nobody drives it yet
out('jobs.length', jobs.length);

const driven = await flowEngine.drive(jobs[0]!); // what the worker calls, on whichever pod
out('driven?.status', driven?.status);
out('driven?.visits', driven?.visits);`,
      },
      {
        id: 'engine-queue-worker',
        title: 'The queue and its worker in the service',
        intro:
          'The `FlowQueue` adds a job to the queue the service already has; its worker drives the run. Nothing else changes in the flows.',
        kind: 'code',
        code: `// src/flows/flow-run.worker.ts
import { flowEngine } from '@leyyo/flow-engine';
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
    level: 'scale',
    principles: ['fail-fast', 'single-source'],
    label: 'Drafts, published and archived versions: flowBlueprints',
    summary:
      'A clerk edits the order flow for a week before it goes live, and once live the runs started on it must never see it change. `flowBlueprints` of `@leyyo/flow-entity` keeps the versions of flows where the blueprint store `main` of `FlowBlueprintEntity` keeps them, else in `leyyo_flow_blueprints` of the record store `main` (`FlowBlueprintRecord`), each with its `status`, one of `BlueprintStatusItems` (`BlueprintStatus`, FQN `leyyo.flow.entity.BlueprintStatus`): `draft`, `published`, `archived`.\n\n**Drafts, publishing and archiving.** `saveDraft(blueprint)` keeps a version as a draft, and saving it again replaces it while it is a draft; once the version is published or archived it never changes, and a draft saved over it is `BlueprintPublishedError` (409, FQN `leyyo.flow.entity.BlueprintPublishedError`): a change is a new version. `publish(ref)` runs `flowEngine.checkPublishing` on the draft (the check of `flowEngine.check`, the flows it calls as `flowEngine.checkCalls` checks them, each kept and none calling back, and every button of a task leading somewhere, else `leyyo.flow.engine.unconnected-port` with the `port` in its params), moves it to `published` and activates it (`flowEngine.activate`), so its triggers listen. `archive(ref)` moves a published version to `archived` and deactivates it: its triggers stop and its runs go on; `publish` of an archived version brings it back.\n\n**Refused moves and missing versions.** The moves are the state machine `leyyo.flow.entity.BlueprintLife` of `@leyyo/flow-fsm` (`draft` to `published`, `published` to `archived` and back), so a move it lacks (archiving a draft, publishing twice: `cannot go from published to published`) is its `TransitionNotAllowedError` (409), and every write goes with the record’s revision. `find(ref)` answers a `KeptBlueprint`, `{ status, blueprint, samples? }`, or `undefined`; a reference nobody saved is `RecordNotFoundError` (404) for `publish`, `archive` and `saveSamples`.\n\n**Samples of a version.** `saveSamples(ref, samples)` keeps the samples of the version’s simulations on its record (`samples` of `FlowBlueprintRecord`), whatever its status: they are test data, not part of the flow, so a published version takes new ones while its nodes never change, and a later `find` hands them to `flowEngine.simulate` (see trying a flow).\n\n**What the status guards.** The status guards the editing and the triggers, not the engine, which knows no status: archiving stops the triggers, so no run starts by itself, but `flowEngine.start` with an archived or a draft version still runs it (an archived version started by hand completes), and an application that starts runs by hand (an operator’s button, a call from another service) reads `find` and refuses those itself. What it cannot do is run other contents under a kept version: the blueprint store keeps the first save of a reference, and a start with a copy changed under the same version is the developer error `leyyo.flow.engine.changed-version`, so a flow is started from what `find` answers.\n\n**The name and version on a record.** Each record also keeps the `fqn` and `version` of its flow, so the record store finds the latest `published` version for a `FlowCall` that names no version (a draft or an archived version is never called that way), and `export` and `import` move versions between environments, an import landing as drafts (see moving flows between environments).',
    examples: [
      {
        id: 'engine-blueprint-life',
        title: 'Take the order flow live, then replace it with version 2',
        intro:
          'A clerk worked on the order flow for a week as a draft, and nothing listened to orders meanwhile. Publishing checks it and lets its webhook trigger listen. When version 2 is published and version 1 archived, only version 2 hears the next order, while the runs already started on version 1 finish on it. `shopWebhook` stands for the shop’s webhook, the memory record store for the service’s database.',
        kind: 'run',
        logs: false,
        code: `// src/flows/flows.controller.ts
import { defineNamespace } from '@leyyo/core';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { FlowBlueprintEntity, flowBlueprints } from '@leyyo/flow-entity';
import { FlowRunRecords } from '@leyyo/flow-records';
import { flowConnectors, flowEngine, FlowTriggerHost } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test'; // hide

const SHOP = defineNamespace('velo.shop');
// hide-start
const listeners = new Set<(order: { orderId: string }) => void>();
const shopWebhook = {
  onOrder: (listener: (order: { orderId: string }) => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  receive: async (orderId: string) => {
    for (const listener of listeners) listener({ orderId });
    await new Promise((resolve) => setTimeout(resolve, 10));
  },
};
// hide-end
const notes: string[] = []; // what the shop's note service got
flowConnectors.attach({
  fqn: SHOP.of('OrderHook'),
  version: 1,
  kind: 'trigger',
  sideEffects: false,
  listen: async ({ emit }) => {
    const stop = shopWebhook.onOrder((order) => void emit(order));
    return async () => stop();
  },
});
flowConnectors.attach({
  fqn: SHOP.of('Note'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  execute: ({ input }) => {
    notes.push((input as { text: string }).text);
    return {};
  },
});
// the flow a clerk drew: the webhook, then a note with the order id
const onOrder = (version: number, text: string): BlueprintJson => ({
  fqn: SHOP.of('OnOrder'),
  version,
  nodes: [
    { id: 'hook', connector: 'velo.shop.OrderHook@1', inputs: {} },
    { id: 'note', connector: 'velo.shop.Note@1', inputs: { text: text + ' {{hook.orderId}}' } },
  ],
  edges: [{ id: 'edge-1', source: 'hook', sourcePort: 'default', target: 'note' }],
});
// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost, FlowTriggerHost],
  setup: () => {
    MemoryRecordStore.create().attach();
    FlowRunRecords.create().configure({ store: 'main' }).attach();
    FlowBlueprintEntity.create().configure({ store: 'main' }).attach();
  },
});
// hide-end

// The week of drafts: saved again and again, nothing listens
await flowBlueprints.saveDraft(onOrder(1, 'first try'));
await flowBlueprints.saveDraft(onOrder(1, 'confirm'));
const draft = await flowBlueprints.find('velo.shop.OnOrder@1');
out('draft?.status', draft?.status);

// Go live
await flowBlueprints.publish('velo.shop.OnOrder@1');
await shopWebhook.receive('R-1042');

// A month later: version 2 replaces it
await flowBlueprints.saveDraft(onOrder(2, 'confirm and thank'));
await flowBlueprints.publish('velo.shop.OnOrder@2');
await flowBlueprints.archive('velo.shop.OnOrder@1'); // its triggers stop, its runs go on
await shopWebhook.receive('R-1043');

out('notes', notes);
await app.stop(); // hide`,
      },
      {
        id: 'engine-blueprint-life-locked',
        title: 'Editing a live flow means a new version',
        intro:
          'A clerk opened the live refund approval to add a "reject" button and pressed save. A version that ran is the version that stays, so the save over it is refused and the editor offers version 2 as a draft instead. Publishing version 2 then finds that the new button leads nowhere: every button of a task is a decision someone takes, so it has to lead somewhere before the flow goes live. A draft with a loose button still runs by hand, so the clerk can try it first.',
        kind: 'run',
        logs: false,
        code: `// src/flows/flows.controller.ts
import { defineNamespace, DeveloperError } from '@leyyo/core';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { BlueprintPublishedError, FlowBlueprintEntity, flowBlueprints } from '@leyyo/flow-entity';
import { FlowRunRecords } from '@leyyo/flow-records';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test'; // hide

const SHOP = defineNamespace('velo.shop');
flowConnectors.attach({ fqn: SHOP.of('Refund'), version: 1, kind: 'action', sideEffects: true, execute: () => ({}) });
// hide-start
const app = await testKit.app({
  classes: [RecordStoreHost],
  setup: () => {
    MemoryRecordStore.create().attach();
    FlowRunRecords.create().configure({ store: 'main' }).attach();
    FlowBlueprintEntity.create().configure({ store: 'main' }).attach();
  },
});
// hide-end
const kinds = { approve: 'positive', escalate: 'neutral', reject: 'negative' } as const;
const refundOf = (version: number, buttons: (keyof typeof kinds)[]): BlueprintJson => ({
  fqn: SHOP.of('ApproveRefund'),
  version,
  nodes: [
    { id: 'decide', connector: 'leyyo.flow.engine.Task@1', inputs: { assignees: { roles: ['support'] } }, ports: buttons.map((name) => ({ name, kind: kinds[name] })) },
    { id: 'refund', connector: 'velo.shop.Refund@1', inputs: {} },
    { id: 'ask-lead', connector: 'velo.shop.Refund@1', inputs: {} },
  ],
  edges: [
    { id: 'edge-1', source: 'decide', sourcePort: 'approve', target: 'refund' },
    { id: 'edge-2', source: 'decide', sourcePort: 'escalate', target: 'ask-lead' },
  ],
});
await flowBlueprints.saveDraft(refundOf(1, ['approve', 'escalate']));
await flowBlueprints.publish('velo.shop.ApproveRefund@1');

// The clerk's edit, saved over the live version
try {
  await flowBlueprints.saveDraft(refundOf(1, ['approve', 'escalate', 'reject']));
} catch (e) {
  if (e instanceof BlueprintPublishedError) out('e.message', e.message);
}

// Saved as version 2 instead, and published
await flowBlueprints.saveDraft(refundOf(2, ['approve', 'escalate', 'reject']));
try {
  await flowBlueprints.publish('velo.shop.ApproveRefund@2');
} catch (e) {
  if (e instanceof DeveloperError) out('port', e.params['port']); // the button that leads nowhere
}
await app.stop(); // hide`,
      },
    ],
    nest: 'n8n keeps one workflow and a switch that turns it on; Camunda deploys numbered process definitions and starts the latest unless told; neither checks the processes a version calls when it goes live.',
  },
  {
    id: 'flow-calls',
    level: 'scale',
    principles: ['dry', 'fail-fast'],
    label: 'Flows that call flows: FlowCall',
    summary:
      'The order, subscription and repair flows of the shop all charge a card the same way; the payment steps are one flow that the others call with the built-in node `leyyo.flow.engine.FlowCall@1`. Its inputs are the callee `flow`, named with its version (`velo.shop.Payment@1`), without one (`velo.shop.Payment`: the latest published version) or by a reference, the `input` of the callee (references filled from the caller), and the `mode`: `wait` (the default) or `start`.\n\n**The called run.** The callee is a run of its own, with its own record, which names its caller (`caller` of the `FlowRun`: run, node, depth, whether it waits) and gets the caller’s `$ctx` and `$settings`. Its run id is the step key of the call (`{run}:{node}:{visit}`), so a step tried again or a run taken over finds the run it started and never starts a second one; the caller writes its wait before the callee starts, so a callee that ends at once, or on another pod through the queue, always finds it.\n\n**The two modes.** In `wait` mode the caller’s node waits like a `Wait`: when the callee completes, the node goes on by `default` with the callee’s outputs by node id (`{{pay.charge.paymentId}}`); when it fails or is cancelled, by `error` with `{ error }` (the callee’s error with the caller’s node, or `FlowRunCancelledError`, 409, FQN `leyyo.flow.engine.FlowRunCancelledError`), and without an `error` edge the caller fails. In `start` mode the node goes on at once with `{ runId }`, and the callee’s end never comes back. The callee must be kept in the blueprint store (published) before a flow calls it: one that is not is a developer error of the step, which fails the run.\n\n**A name without a version.** The payment flow is published again every month, and the order flow should not be edited each time: a name without a version is read when the callee starts, from `findLatest(fqn)` of the `BlueprintStore`, and pinned for that run, since the callee’s record names the version it runs (`flow` of its `FlowRun`); a version published while it waits never changes it, and the next call reads the latest again. A memory blueprint store (`flowBlueprintStores.attachMemory()`) answers the highest version it keeps (in memory every kept version counts as published); the store of `FlowBlueprintEntity` of `@leyyo/flow-entity` keeps the `fqn` and `version` of each record and answers the highest `published` one, skipping drafts and archived versions (see the life of a version). A record kept before `@leyyo/flow-entity` 0.1.10 has only its id and its blueprint; the first `findLatest` of a process fills in its `fqn` and `version` from the blueprint, and `status` `published` when it has none (a version saved then was published), so a name without a version finds the versions kept before the upgrade too (since 0.1.11). `findLatest` is optional: with a store of the application’s own that lacks it, a call names a version, and one without is a callee that is not kept.\n\n**Checking the calls.** `flowEngine.check` refuses a `FlowCall` without a `flow`, with a `flow` that is neither `fqn` nor `fqn@version` (`velo.shop.Payment@latest`), or with a mode other than `wait` and `start`. `flowEngine.checkCalls(blueprint)` walks the callees named as they are (a reference is skipped, a name without a version is followed to its latest version) and theirs, and refuses a callee that is not kept (`leyyo.flow.engine.unknown-flow`) and a chain that comes back (`leyyo.flow.engine.call-cycle`, with the `chain` in its params); a flow called again in the chain is a cycle by its FQN, whatever the versions, so `Order@5` calling `Audit@1` calling `Order` is refused as well (`The flows call each other: velo.shop.Order@5 -> velo.shop.Audit@1 -> velo.shop.Order`). `flowBlueprints.publish` runs it.\n\n**The depth of a call.** What only a reference names is seen at run time: a call deeper than `maxCallDepth` (20, `flowEngine.configure({ maxCallDepth })`) fails with `FlowCallDepthError` (FQN `leyyo.flow.engine.FlowCallDepthError`, `id` and `maxCallDepth` in its params), and the failure goes back up the chain of waiting callers; a flow that calls itself through `{{$input.flow}}` passes `checkCalls` and fails that way.\n\n**Cancelling a run.** `flowEngine.cancel(runId)` ends a `running` or `waiting` run as `cancelled` (no queue, no waits, its open tasks cancelled), then the runs it waits for, and tells its own caller, which goes on by `error` (a callee cancelled on its own leaves its caller `completed` by its `error` edge, with `FlowRunCancelledError`); a run that ended is answered as it is, and a failed run cancels the runs it waits for too. The cancel goes down the whole chain: each callee it cancels cancels the runs it waits for in turn and closes its open human tasks, so no one is left answering a task of a flow whose caller was stopped; a callee started with `start` is not waited for, so it runs on.',
    examples: [
      {
        id: 'engine-flow-calls',
        title: 'One payment flow that every order calls',
        intro:
          'Orders, subscriptions and repairs each charged cards with their own copy of the payment steps, and a fix for 3-D Secure had to be made three times. Now the payment is one flow, and the order calls it with a `FlowCall` node and waits for its end: a charge that works ships the order with its payment id, a declined card goes on by the `error` edge and tells the customer. The card and shipping services are stand-ins.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order.flow.ts
import { ConflictError, defineNamespace } from '@leyyo/core';
import { flowBlueprintStores, flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const sent: unknown[] = []; // what the shipping and mail services got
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
    sent.push(input);
    return {};
  },
});
const blueprints = flowBlueprintStores.attachMemory('main', { memory: { reason: 'an example of the site' } });

// The payment flow is kept (published) before anything calls it
await blueprints.save({ fqn: SHOP.of('Payment'), version: 1, nodes: [node('charge', 'velo.shop.ChargeCard@1', { amount: '{{$input.amount}}' })], edges: [] });

const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 1,
  nodes: [
    node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Payment@1', input: { amount: '{{$input.amount}}' } }),
    node('ship', 'velo.shop.Send@1', { ship: '{{$input.orderId}}', payment: '{{pay.charge.paymentId}}' }), // the callee's outputs, by node
    node('tell', 'velo.shop.Send@1', { tell: '{{$input.orderId}}', problem: '{{pay.error.message}}' }),
  ],
  edges: [edge('pay', 'default', 'ship'), edge('pay', 'error', 'tell')],
};

const paid = await flowEngine.start(order, { input: { orderId: 'R-1042', amount: 120 } });
const declined = await flowEngine.start(order, { input: { orderId: 'R-1043', amount: 5000 } });
out('declined.status', declined.status); // the order handled the declined card
out('sent', sent);

const payment = await flowEngine.find(\`\${paid.id}:pay:1\`); // the callee's id is the step key of the call
out('payment', { flow: payment?.flow, status: payment?.status, depth: payment?.caller?.depth });`,
      },
      {
        id: 'engine-flow-calls-latest',
        title: 'Call the latest payment flow, and keep it for the run',
        intro:
          'Finance publishes the payment flow again every month, and nobody wants to edit the order flow each time. A call without a version takes the latest published version when the callee starts, and keeps it for that run: June’s order runs version 2, July’s runs version 3. A version published while a payment waits never changes that payment.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowBlueprintStores, flowConnectors, flowEngine, type FlowRun } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
flowConnectors.attach({ fqn: SHOP.of('ChargeCard'), version: 1, kind: 'action', sideEffects: true, execute: () => ({ output: { paymentId: 'pay-40' } }) }); // hide
const blueprints = flowBlueprintStores.attachMemory('main', { memory: { reason: 'an example of the site' } });
const payment = (version: number, label: string): BlueprintJson => ({ fqn: SHOP.of('Payment'), version, label: { en: label }, nodes: [node('charge', 'velo.shop.ChargeCard@1')], edges: [] });

const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 6,
  nodes: [node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Payment', input: { amount: '{{$input.amount}}' } })], // no version
  edges: [],
};
const paymentOf = async (run: FlowRun) => (await flowEngine.find(\`\${run.id}:pay:1\`))?.flow;

await blueprints.save(payment(2, 'Payment with 3-D Secure'));
const june = await flowEngine.start(order, { input: { orderId: 'R-3001', amount: 40 } });
out('june', await paymentOf(june));

await blueprints.save(payment(3, 'Payment with wallets'));
const july = await flowEngine.start(order, { input: { orderId: 'R-3002', amount: 40 } });
out('july', await paymentOf(july));`,
      },
    ],
    nest: 'Temporal has child workflows with their own history; Camunda has call activities; n8n has the Execute Workflow node. Each is a feature of its own server.',
  },
  {
    id: 'export-import',
    level: 'scale',
    principles: ['fail-fast', '12f-5'],
    label: 'Moving flows between environments: export, preflight, import',
    summary:
      "The order flow is built and tried on staging and must reach production with the payment flow it calls, without a connector missing there and without changing a version that production already runs. `flowExports` of `@leyyo/flow-engine` (`FlowExports`) moves flows as a manifest, `FlowManifestJson` of `@leyyo/flow-types`: `{ kind: 'leyyo.flow.manifest', version: 1, flows, connectors, samples? }`, plain JSON for a file or a request.\n\n**What a manifest carries.** `manifest(blueprints, { samples? })` carries the flows it is given, then every flow they call, down the chain: a callee named with its version as it is, a name without a version as its latest published version in the blueprint store (so production gets the version staging tried), a reference skipped as `checkCalls` skips it; each flow once, the given ones first. `connectors` lists every connector (`fqn@version`) the flows name, sorted, the built-in nodes too, and `samples` (the samples of the flows’ simulations by `fqn@version`) rides along only when it is given. A callee that is not kept is the developer error `leyyo.flow.engine.unknown-flow`.\n\n**The preflight.** On the other side `preflight(manifest)` answers what stops the import, one line each, and `[]` when it can go: a file whose head is no manifest of version 1 (`the file is no flow manifest of version 1`, checked before anything else is read of it), a connector not attached in this process (the build of the service is older than the flow), a flow that is not valid here (the problem `flowEngine.check` finds; its callees are still looked for, so one preflight names every problem, since 0.1.11: without the payment flow in the manifest, `velo.shop.Order@4 calls velo.shop.Payment, which is neither in the manifest nor kept here` is named too), a callee neither in the manifest nor kept here (any version of its FQN carries a name without a version), and a version kept here with other contents (`velo.shop.Payment@2 is kept here with other contents; a change is a new version`; compared with the keys of every object sorted, for a valid flow only), since a change is a new version.\n\n**The import.** `import(manifest)` runs the preflight, keeps the flows in the blueprint store and answers their refs; with a problem it is the developer error `leyyo.flow.engine.import-refused` with the `problems` in its params, and nothing is kept. A version kept here with the same contents stays as it is, so an import tried twice changes nothing.\n\n**Importing on entities.** On entities an import should not put a flow live: `flowBlueprints.export(refs, { withSamples })` of `@leyyo/flow-entity` makes the manifest of kept versions, whatever their status (a ref nobody saved is `RecordNotFoundError`, 404), with the samples kept with each flow when `withSamples` is true, and `flowBlueprints.import(manifest)` runs the same preflight, keeps each flow it does not have as a draft for a person to publish (see the life of a version), and keeps the samples the manifest carries for it with its version (as `saveSamples` does). A version kept here is left as it is, its samples too, whatever the status: the samples of the manifest never replace those kept here (since `@leyyo/flow-entity` 0.1.11). A name without a version runs only what is published, so a callee imported as a draft is not called before it is published.",
    examples: [
      {
        id: 'engine-export-import',
        title: 'Take the order flow from staging, with the payment flow it calls',
        intro:
          'Until last month a flow went to production by copying JSON by hand, and twice the payment flow it called was forgotten. The manifest carries the flows it is given and every flow they call (a call without a version as the latest version staging tried), the connectors they need, and the samples. On production `preflight` lists everything that would stop the import, and `import` keeps nothing while anything does.',
        kind: 'run',
        logs: false,
        code: `// src/flows/export.controller.ts (staging)
import { defineNamespace } from '@leyyo/core';
import { flowBlueprintStores, flowConnectors, flowEngine, flowExports } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
// hide-start
for (const name of ['FraudCheck', 'ChargeCard', 'Send']) {
  flowConnectors.attach({ fqn: SHOP.of(name), version: 1, kind: 'action', sideEffects: false, execute: () => ({}) });
}
// hide-end
const staging = flowBlueprintStores.attachMemory('main', { memory: { reason: 'an example of the site' } });

const payment = (version: number): BlueprintJson => ({ fqn: SHOP.of('Payment'), version, nodes: [node('charge', 'velo.shop.ChargeCard@1')], edges: [] });
await staging.save(payment(1));
await staging.save(payment(2));
const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 4,
  nodes: [node('fraud', 'velo.shop.FraudCheck@1'), node('pay', 'leyyo.flow.engine.FlowCall@1', { flow: 'velo.shop.Payment' }), node('ship', 'velo.shop.Send@1')],
  edges: [edge('fraud', 'default', 'pay'), edge('pay', 'default', 'ship')],
};

// The file the release pipeline takes to production
const manifest = await flowExports.manifest([order], { samples: { 'velo.shop.Order@4': { fraud: { clean: { output: { score: 2 } } } } } });
out('flows', manifest.flows.map((b) => \`\${b.fqn}@\${b.version}\`));
out('manifest.connectors', manifest.connectors);`,
      },
      {
        id: 'engine-export-import-entities',
        title: 'An imported version waits as a draft',
        intro:
          'On production an import should never put a flow live behind the team’s back. `flowBlueprints.import` keeps a version it doesn’t have as a draft for a person to publish, so the order flow goes on calling payment version 1 until someone publishes version 2. The memory record store stands for the service’s database.',
        kind: 'run',
        logs: false,
        code: `// src/flows/import.controller.ts (production)
import { defineNamespace } from '@leyyo/core';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { FlowBlueprintEntity, flowBlueprints } from '@leyyo/flow-entity';
import { FlowRunRecords } from '@leyyo/flow-records';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, FlowManifestJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test'; // hide

const SHOP = defineNamespace('velo.shop');
// hide-start
for (const name of ['ChargeCard', 'Send']) {
  flowConnectors.attach({ fqn: SHOP.of(name), version: 1, kind: 'action', sideEffects: false, execute: () => ({}) });
}
const app = await testKit.app({
  classes: [RecordStoreHost],
  setup: () => {
    MemoryRecordStore.create().attach();
    FlowRunRecords.create().configure({ store: 'main' }).attach();
    FlowBlueprintEntity.create().configure({ store: 'main' }).attach();
  },
});
// hide-end
const payment = (version: number): BlueprintJson => ({ fqn: SHOP.of('Payment'), version, nodes: [{ id: 'charge', connector: 'velo.shop.ChargeCard@1', inputs: {} }], edges: [] });
const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 1,
  nodes: [
    { id: 'pay', connector: 'leyyo.flow.engine.FlowCall@1', inputs: { flow: 'velo.shop.Payment' } }, // the latest published
    { id: 'ship', connector: 'velo.shop.Send@1', inputs: {} },
  ],
  edges: [{ id: 'edge-1', source: 'pay', sourcePort: 'default', target: 'ship' }],
};
// What production runs today
await flowBlueprints.saveDraft(payment(1));
await flowBlueprints.publish('velo.shop.Payment@1');
await flowBlueprints.saveDraft(order);
await flowBlueprints.publish('velo.shop.Order@1');
const paymentCalled = async () => {
  const run = await flowEngine.start(order);
  return (await flowEngine.find(\`\${run.id}:pay:1\`))?.flow;
};

const fromStaging: FlowManifestJson = {
  kind: 'leyyo.flow.manifest',
  version: 1,
  flows: [payment(2)],
  connectors: ['velo.shop.ChargeCard@1'],
  samples: { 'velo.shop.Payment@2': { charge: { paid: { output: {} } } } },
};
const imported = await flowBlueprints.import(fromStaging);
out('imported', imported);
const kept = await flowBlueprints.find('velo.shop.Payment@2');
out('kept?.status', kept?.status);
out('before', await paymentCalled());

await flowBlueprints.publish('velo.shop.Payment@2'); // a person decides
out('after', await paymentCalled());
await app.stop(); // hide`,
      },
    ],
    nest: 'n8n exports a workflow as JSON and leaves the credentials and the sub-workflows it calls to be set up by hand; Camunda deploys process files, and a call activity to a process that is not deployed fails when it runs; Temporal workflows are code that moves with the build.',
  },
  {
    id: 'tasks',
    level: 'scale',
    principles: ['least-privilege', 'separation-of-concerns'],
    label: 'Human tasks: the Task node and flowTasks',
    summary:
      "An expense claim waits for the employee’s manager or anyone in finance. The built-in node `leyyo.flow.engine.Task@1` asks people: its buttons are the node’s own ports (`ports` of the node, with a kind and a label each; at least two, since a task with one button is a notification, which is a connector), and every task also has the ports `timeout` (`warning`), `cancelled` (`neutral`) and `error`.\n\n**The inputs of a task.** Its inputs: a `title` (`LocalText`, references allowed), a `form` (a JSON Schema the answers’ data is checked against with Ajv), `buttons` (what each button asks for: `required` fields of its own, a reason to reject, and `isConfirmed`, which leyyo only carries for the inbox to ask “are you sure”), `assignees` (`TaskAssignees`: `users`, `roles`, `groups`, filled by references; one match is enough), `requester` (who asked; never answers it, four eyes), `quorum` (how many people must press the same button, 1 by default), `decisive` (buttons that decide at once, one refusal is enough: one veto of the board is `reject`) and `dueMs` (the deadline). `flowEngine.check` refuses a task with fewer than two buttons, a button named like a fixed port, no assignees, a quorum that is no whole number from 1, or a button named in `buttons` or `decisive` that the node lacks.\n\n**Opening a task.** When the node runs it opens a task (`FlowTask`, its id the step key of the visit, so a step tried again opens it once) and the run waits for it (a wait for the signal `leyyo.flow.task`, with `timeout` as its port of time); the task’s `status` is one of `TaskStatusItems` (`TaskStatus`, FQN `leyyo.flow.engine.TaskStatus`): `open`, `done`, `expired`, `cancelled`.\n\n**The inbox calls.** `flowTasks` works on them for the application’s inbox: `inbox(actor, { limit, offset })` lists the open tasks an actor (`TaskActor`: `user`, `roles`, `groups`) may answer, oldest first, as a `TaskPage` (`{ items, pagination }`; `limit` 1 to 100, 20 by default); `claim(id, actor)` holds a task so the other assignees wait (they see nothing in their inbox meanwhile), `release` lets it go, `delegate(id, actor, to)` hands the actor’s part to another user (the actor leaves the users and is written in `handedOff` of the task, `to` joins the users and leaves `handedOff` if they were there); `complete(id, actor, button, data)` answers it (`TaskAnswer`: `user`, `button`, `data`, `at`); `cancel(id)` cancels it, and the run goes on by `cancelled`; `find(id)` reads one.\n\n**Who may answer.** Who may answer is one rule, `flowTasks.mayAnswer(task, actor)`, which the inbox, the claim and the answers all ask: an assignee by user, role or group, but never the requester, nobody while another one holds the claim, and not one who handed the task off, by a role or group they still have either, so a person who delegated a task cannot take it back through finance. The inbox lists only those tasks: the requester, the one who delegated and the others while one holds the claim see nothing (a `TaskStore` filters its open records by `mayAnswer`).\n\n**Checking an answer.** An answer is checked in order: an actor who is no assignee, who handed the task off, or while another holds the claim, `TaskNotAssignedError` (403, `The task … is not assigned to ola`); the requester, `TaskRequesterError` (403); a second answer of the same person, `TaskAnsweredError` (409); an unknown button (`$.button`, `the task has no button maybe`), data that breaks the form (`$.comment`, `must NOT have more than 200 characters`) or misses the button’s own fields (`$.reason`, `required by the button reject`), `ValidationError` (422). When the button is decisive or reaches the quorum, the task is `done` with that button as its `result`, and the run goes on by the button’s port with `{ user, at, button, data, answers }` (`{{approve.data.reason}}`). A task that is no longer open is `TaskClosedError` (409, `The task … is done`), one that does not exist `TaskNotFoundError` (404). When the deadline passes first, the engine’s wake takes the `timeout` port and the task expires; a run that fails or is cancelled cancels its open tasks.\n\n**The task store.** A task is one record of a `TaskStore` (`insert`, `find`, `update` by revision, `findOpen(actor, page)`): the task store `main` of `flowTaskStores`, in memory when none is attached, `FlowTaskEntity` of `@leyyo/flow-entity` in production (`FlowTaskEntity.create().configure({ store: \'main\' }).attach()`, `FlowTaskRecord` in the collection `leyyo_flow_tasks`, `EntityTaskStorage` `{ store?, tasks? }`, the inbox three queries of the open records by user, role and group, each record kept when `mayAnswer` allows it; a task keeps the isolation of its run, `isolation` and the filterable `isolationKey`, since 0.1.16 of `@leyyo/flow-entity`, so the inbox lists only the tasks of the caller’s tenant and `find` answers no task of another one: a role of tenant A is never a role of tenant B, and `flowTasks.complete` of another tenant is `TaskNotFoundError`, while a call without isolation values, the system or an escalation job, lists and finds them all); a write of another revision is `TaskChangedError` (409), which `flowTasks` meets by reading the task again, five times at most.\n\n**Reminders and escalations.** A claim that waits for a manager on holiday must not stall, so a task can remind and escalate. `remindMs` (a whole number of milliseconds from 1) reminds its people every so often until its deadline, and `escalations` (a list of `{ afterMs, assignees }`) add assignees once `afterMs` has passed since the task opened; the task keeps where they stand (`remindMs`, `nextRemindAt`, `reminded`, `escalations`, `escalatedSteps`, `escalated` of `FlowTask`). They run on a delayer, like the waits of a run: `flowTasks.useDelayer(delayer)` attaches one, the timers of this process by default and `delayedDelayer('leyyo.flow.tasks', (target, at) => flowTasks.wake(target, at))` of `@leyyo/flow-entity` in production, so a reminder survives a deploy; its targets are `task:{id}:remind` and `task:{id}:escalate:{n}`, and its wake calls `flowTasks.wake(target, at)`.\n\n**A reminder and a snooze.** A reminder due at `at` counts itself in `reminded`, plans the next one `remindMs` after `at` unless that falls at or past the deadline (then it was the last), and calls every callback of `flowTasks.onRemind(task => ...)`, where the application mails the assignees; a wake at a time that is no longer the task’s `nextRemindAt`, or of a task that is no longer open, does nothing, so the timer of a moved reminder finds nothing to do. `flowTasks.snooze(id, actor, delayMs)` is “remind me later”: it moves the next reminder to `delayMs` from now and answers the task, for an actor who may answer it (else the refusals of an answer: `TaskNotFoundError`, `TaskClosedError`, `TaskNotAssignedError`, `TaskRequesterError`; the finance lead before the escalation is `TaskNotAssignedError`). `delayMs` is a whole number of milliseconds from 1, else `ValidationError` (422, `$.delayMs`), checked before the task is read. A task without `remindMs` can be snoozed too: it is reminded once at that time, and no reminder follows.\n\n**An escalation.** An escalation joins its assignees to the task’s (users, roles and groups, each once), adds its place to `escalatedSteps` (the places of the escalations that came, in the order they came), so `escalated` is their count, and calls every callback of `flowTasks.onEscalate(task => ...)`; its second wake does nothing. When the task opens it keeps its escalations in the order of `afterMs` (`TaskEscalation` each), whatever order the node lists them in, and the `n` of `task:{id}:escalate:{n}` is the place in that order. A delayer that runs late may wake a later escalation before an earlier one: the earlier one still comes and adds its assignees (`escalatedSteps` `[1, 0]`, since 0.1.11; before, `escalated` held the highest place that came and an earlier escalation woken after it was skipped). A callback that throws is logged as a warning, and the others still run. `flowEngine.check` refuses a `remindMs` that is no whole number from 1 (`the node approve has a remindMs that is not a whole number of milliseconds from 1`) and `escalations` that are not a list of `{ afterMs, assignees }`.\n\n**A button that leads nowhere.** Every button of a task is a decision someone takes, so a button that leads nowhere is a mistake of the flow: the `Task` connector says so with `isEveryPortConnected` of its `ConnectorSpec`, and `flowEngine.checkPublishing(blueprint)` (`check`, `checkCalls`, and an edge from every own port of such a node; what `flowBlueprints.publish` runs) refuses it with the developer error `leyyo.flow.engine.unconnected-port` (`flow`, `node`, `port` and a `fix` in its params: `Lead the port to the node that handles it, or remove the button.`). `check` and `start` alone still let a draft with a free button run, so a clerk can try it before it is complete.\n\n**Working time.** A deadline of two days should not run out over a weekend: `flowTasks.useCalendar(calendar)` makes the tasks opened from then on count `dueMs`, `remindMs`, the `afterMs` of escalations and the `delayMs` of a snooze in working time, wall-clock time without it. A `TaskCalendar` has one method, `add(from, ms)`, the moment `ms` of working time after `from`; `workdayCalendar(options)` makes one of working days and hours, a new one per call (`WorkdayOptions`: `days`, 0 for Sunday to 6 for Saturday, Monday to Friday by default; `startHour` 9 and `endHour` 18 by default; `utcOffsetMinutes`, the offset of local time from UTC, 0 by default and 180 for Istanbul; `holidays` as `YYYY-MM-DD` in local time). Time before the first hour starts at it, time after the last hour, on a weekend or on a holiday moves to the next working morning, and the offset is fixed: it does not follow summer time. The run still waits in wall-clock time: the wait of the deadline is the time from now to the `dueAt` the calendar gave.\n\n**A calendar by name.** Branches work different hours, and hours change in the middle of open approvals. A task names its calendar in its node, `calendar: { name: 'istanbul-office', revision?: '7' }`, and the application answers it with `flowTasks.useCalendars({ find: ({ name, revision }) => ({ revision, calendar }) })`; `useCalendar` stays the default of every task that names none. The task keeps the name, the revision it opened with (the current one when none was asked) and the isolation of its run (`FlowTask.calendar`), so a new revision changes only the tasks opened after it, and a reminder or a snooze days later, in another process, asks for the same revision in the same tenant. The deadline and the moments of the escalations (`at`) are counted once, when the task opens.\n\n**A calendar that is missing.** It is `TaskCalendarUnavailableError` (500), and the time is never counted by another calendar instead: a task that opens fails its step, a snooze is refused, a reminder waits and is tried again. So never change a revision, and keep the old ones while a task is open. `workdayCalendar` has one offset and whole days; half days, several shifts and daylight saving belong to a `TaskCalendar` of the application, which is the one method `add(from, ms)`.\n\n**The log of a task.** An audit asks who claimed, handed off and approved each claim, so every change of a task adds a `TaskLogEntry` (`{ at, kind, user?, detail? }`) to its `log`, oldest first, in the same write as the change: `kind` is one of `TaskLogKindItems` (`TaskLogKind`, FQN `leyyo.flow.engine.TaskLogKind`), `opened`, `claimed`, `released`, `delegated` (the user it went to in `detail`), `answered` (the button), `snoozed`, `reminded`, `escalated` (its place in the order of `afterMs`), `done` (the result), `expired`, `cancelled`. `flowTasks.onLogged((task, entry) => ...)` gets each entry once its change is written, for the application’s history, the `opened` entry first, once the new task is written (since 0.1.11; before, `opened` reached no callback); a callback that throws is logged as a warning while the others still run. leyyo draws nothing: the application shows the inbox, the form and the buttons.",
    examples: [
      {
        id: 'engine-tasks',
        title: 'An expense claim: the inbox, four eyes, and a rejection with its reason',
        intro: EXPENSE_INTRO,
        kind: 'run',
        logs: false,
        code: `// src/expenses/approve-expense.flow.ts
${TASK_IMPORTS.replace('import { flowConnectors, flowEngine, flowTasks, type TaskActor }', 'import { flowConnectors, flowEngine, flowTasks, TaskRequesterError, type TaskActor }')}

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepsOf()}
${buildersOf()}
${expenseOf()}
// who is asking: the application's security layer gives the actor of each call
const mert: TaskActor = { user: 'mert', roles: ['finance'] };
const selin: TaskActor = { user: 'selin', roles: ['finance'] };
const aiko: TaskActor = { user: 'aiko', roles: ['finance'] };

const run = await flowEngine.start(expense, { input: { employee: 'aiko', manager: 'deniz' } });
const taskId = \`\${run.id}:approve:1\`; // the step key of the node's visit

// GET /inbox for Mert and for Aiko: she asked for it, so it isn't hers to answer
const mertsInbox = await flowTasks.inbox(mert);
out('mertsInbox.pagination', mertsInbox.pagination);
const aikosInbox = await flowTasks.inbox(aiko);
out('aikosInbox.pagination', aikosInbox.pagination);

try {
  await flowTasks.complete(taskId, aiko, 'approve'); // she tries anyway, through the API
} catch (e) {
  if (e instanceof TaskRequesterError) out('e.name', e.name); // 403
}

const task = await flowTasks.complete(taskId, selin, 'reject', { reason: 'no receipt' });
out('task.result', task.result);
const after = await flowEngine.find(run.id);
out('after?.visits', after?.visits); // the run went on by the reject port`,
      },
      {
        id: 'engine-task-escalation',
        title: 'A claim that doesn’t stall while the manager is on holiday',
        intro:
          'Aiko’s claim sat with Deniz for two weeks: Deniz was hiking without a phone. Now the claim reminds its people every day, and after two days the finance lead joins its assignees and can approve it. The application mails in `onRemind` and `onEscalate`; the example calls the wakes the delayer would call one and two days after the task opened.',
        kind: 'run',
        logs: false,
        code: `// src/expenses/approve-claim.flow.ts
${TASK_IMPORTS.replace(', type TaskActor', ', type TaskEscalation')}

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepsOf()}
${buildersOf()}
const escalations: TaskEscalation[] = [{ afterMs: 2 * DAY, assignees: { roles: ['finance-lead'] } }];
const claim: BlueprintJson = {
  fqn: SHOP.of('ApproveClaim'),
  version: 1,
  nodes: [
    node('approve', 'leyyo.flow.engine.Task@1', { assignees: { users: ['{{$input.manager}}'] }, requester: '{{$input.employee}}', dueMs: 3 * DAY, remindMs: DAY, escalations }, [
      { name: 'approve', kind: 'positive' },
      { name: 'reject', kind: 'negative' },
    ]),
    node('pay', 'velo.shop.Step@1'),
    node('tell', 'velo.shop.Step@1'),
  ],
  edges: [edge('approve', 'approve', 'pay'), edge('approve', 'reject', 'tell')],
};
// main.ts: flowTasks.useDelayer(delayedDelayer('leyyo.flow.tasks', (target, at) => flowTasks.wake(target, at)))
flowTasks.useDelayer({ schedule: async () => undefined }); // hide
const mails: string[] = []; // what the application mailed
flowTasks.onRemind((task) => void mails.push(\`reminder \${task.reminded} to \${task.assignees.users?.join(', ')}\`));
flowTasks.onEscalate((task) => void mails.push(\`escalated to \${task.assignees.roles?.join(', ')}\`));

const run = await flowEngine.start(claim, { input: { employee: 'aiko', manager: 'deniz' } });
const id = \`\${run.id}:approve:1\`;
const opened = Date.parse((await flowTasks.find(id))!.createdAt);

await flowTasks.wake(\`task:\${id}:remind\`, new Date(opened + DAY).toISOString()); // a day later
await flowTasks.wake(\`task:\${id}:escalate:0\`, new Date(opened + 2 * DAY).toISOString()); // two days later
out('mails', mails);

await flowTasks.complete(id, { user: 'ece', roles: ['finance-lead'] }, 'approve');
const paid = await flowEngine.find(run.id);
out('paid?.status', paid?.status);`,
      },
      {
        id: 'engine-task-log',
        title: 'Who did what with a claim, for the audit',
        intro:
          'The auditors asked who claimed, handed off and approved each claim. Every change of a task is written to its log in the same write as the change, and handed to the application’s history once it is saved: here Deniz claims the claim, lets it go, hands it to Selin, and Selin snoozes it before she approves.',
        kind: 'run',
        logs: false,
        code: `// src/expenses/claim-history.ts
${TASK_IMPORTS.replace(', type TaskActor', '')}

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepsOf()}
${buildersOf()}
const claim: BlueprintJson = {
  fqn: SHOP.of('ApproveClaim'),
  version: 1,
  nodes: [
    node('approve', 'leyyo.flow.engine.Task@1', { assignees: { users: ['deniz'] }, dueMs: 2 * DAY }, [
      { name: 'approve', kind: 'positive' },
      { name: 'reject', kind: 'negative' },
    ]),
    node('pay', 'velo.shop.Step@1'),
    node('tell', 'velo.shop.Step@1'),
  ],
  edges: [edge('approve', 'approve', 'pay'), edge('approve', 'reject', 'tell')],
};
flowTasks.useDelayer({ schedule: async () => undefined }); // hide
const history: string[] = []; // what the application writes to its history
flowTasks.onLogged((_task, entry) => void history.push([entry.kind, entry.user, entry.detail].filter(Boolean).join(' ')));

const run = await flowEngine.start(claim);
const id = \`\${run.id}:approve:1\`;
await flowTasks.claim(id, { user: 'deniz' });
await flowTasks.release(id, { user: 'deniz' });
await flowTasks.delegate(id, { user: 'deniz' }, 'selin');
await flowTasks.snooze(id, { user: 'selin' }, 2 * 3_600_000); // remind me in two hours
await flowTasks.complete(id, { user: 'selin' }, 'approve');
out('history', history);`,
      },
      {
        id: 'engine-task-calendars',
        title: 'The working hours change while approvals are open',
        intro:
          'The Istanbul office moved to shorter summer hours on a Monday, and the deadlines of claims opened the week before moved with them. Now each claim keeps the revision of the calendar it opened with; only new claims count by the new hours.',
        kind: 'run',
        logs: false,
        code: `// src/expenses/office-calendars.ts
${TASK_IMPORTS.replace(', type TaskActor', ', type TaskCalendar, workdayCalendar')}

const SHOP = defineNamespace('velo.shop');
const DAY = 86_400_000;
${stepsOf()}
${buildersOf()}
const claimOf = (version: number, calendar: { name: string; revision?: string }): BlueprintJson => ({
  fqn: SHOP.of('ApproveClaim'),
  version,
  nodes: [
    node('approve', 'leyyo.flow.engine.Task@1', { assignees: { users: ['deniz'] }, dueMs: 2 * DAY, calendar }, [
      { name: 'approve', kind: 'positive' },
      { name: 'reject', kind: 'negative' },
    ]),
    node('pay', 'velo.shop.Step@1'),
    node('tell', 'velo.shop.Step@1'),
  ],
  edges: [edge('approve', 'approve', 'pay'), edge('approve', 'reject', 'tell')],
});

// a table in production; a revision is never changed, a new one is added
const office = new Map<string, TaskCalendar>([['1', workdayCalendar({ startHour: 9, endHour: 18, utcOffsetMinutes: 180 })]]);
let current = '1';
flowTasks.useCalendars({
  find: ({ name, revision = current }) => {
    const calendar = name === 'istanbul-office' ? office.get(revision) : undefined;
    return calendar && { revision, calendar };
  },
});
flowTasks.useDelayer({ schedule: async () => undefined }); // hide

const before = await flowEngine.start(claimOf(1, { name: 'istanbul-office' }));

office.set('2', workdayCalendar({ startHour: 9, endHour: 15, utcOffsetMinutes: 180 })); // the summer hours
current = '2';
const after = await flowEngine.start(claimOf(2, { name: 'istanbul-office' }));

const first = await flowTasks.find(\`\${before.id}:approve:1\`);
out('first?.calendar', first?.calendar);
const second = await flowTasks.find(\`\${after.id}:approve:1\`);
out('second?.calendar', second?.calendar);

// a revision nobody kept: the step fails, no other calendar counts instead
const lost = await flowEngine.start(claimOf(3, { name: 'istanbul-office', revision: '0' }));
out('lost.status', lost.status);
out('lost.error', lost.error);`,
      },
    ],
    nest: 'Camunda has user tasks and a tasklist; n8n waits for a form or a webhook; Temporal leaves approvals to signals the application sends. In a NestJS service the inbox, the four eyes and the votes are written by hand.',
  },
  {
    id: 'tables',
    level: 'scale',
    principles: ['single-source', 'separation-of-concerns'],
    label: 'Tables: Lookup and DecisionTable',
    summary:
      "The pricing flow of the shop needs the tax rate of a country and the discount of a customer, and finance changes them more often than the flow. Two built-in transforms choose a value by a table, so business rules stay data that a person edits and a simulation tries. `leyyo.flow.engine.Lookup@1` takes a `key` (a string or a number, mostly a reference), a `table` and an optional `default`: it answers `{ value }` of the key, else `{ value }` of the default (`JP` with a default of `0.18` answers `0.18`), else leaves by the port `missing` (`warning`) with `{ key }`.\n\n**The DecisionTable node.** `leyyo.flow.engine.DecisionTable@1` takes `columns` (`{ name, value }`, the values its cells test, mostly references) and a `table` of `rows`, each `when` (a cell per column: `{ op, values }` with the operators of `If`, `eq`, `in`, `between`, `gte`, `starts`, ... and their `not-` forms, or `-` for any value) and `then` (the output). Its `hitPolicy` is `first` (the default; the `then` of the first row that holds), `all` (`{ results }`, the `then` of every row that holds) or `unique` (more than one row holding is a mistake of the table: the developer error `leyyo.flow.engine.ambiguous-table`, `A unique decision table matched the rows 0, 1`, which fails the run); no row holding leaves by the port `no-match` (`warning`).\n\n**Why it answered that.** `explainAs: 'decision'` (0.1.37) adds one output field of that name, `{ table?, hitPolicy, rows: [{ index, id? }] }`; the other outputs stay as they are, and nothing is added without it. `rows` are the rows the answer comes from, `index` counted from 0, and empty on `no-match`. A row may carry an `id` of its own, unique in the table, which stays when rows are added or moved. `table` is the name and version of a table kept by name; a table in the node has none, since the version of the flow is its version. No value of a column is told, as it may be personal. A `unique` table that matches twice still fails, and its error names the `ids` of the rows and the `table` too. `flowEngine.check` refuses an `explainAs` that is no field name or that a row answers itself, and two rows with one `id`; for a table kept by name a taken field fails the step when it runs (`leyyo.flow.engine.explain-field-taken`).\n\n**Tables in the node or named.** A table sits in the node, or is named with its version (`velo.tax.Rates@2`) and read when the node runs from the `TableStore` the application attaches as the table store `main` (`flowTableStores.attach('main', { find: (ref) => ... })`; `flowTableStores.attachMemory()` answers a `MemoryTableStore`, which `save(ref, table)` fills), so several flows share one table that changes without touching them; a name the store does not know is the developer error `leyyo.flow.engine.unknown-table` (`No table is kept as velo.tax.Rates@9`), a node without a table `leyyo.flow.engine.missing-table`. `flowEngine.check` refuses a `Lookup` without a table and a `DecisionTable` without columns, with an unknown hit policy (`has the hit policy any; first, unique or all`), a row on a column it does not have (`has a row on the column country, which it does not have`) or an unknown operator; a named table is checked only when it is read.\n\n**Keeping the named tables.** Finance publishes a new tax table every quarter, and a running flow must never see the table it was built on change: `FlowTableEntity.create().configure({ store: 'main' }).attach()` of `@leyyo/flow-entity` answers a `TableStore` (`EntityTableStore`) that keeps the named tables in the service’s database, one record `FlowTableRecord` (FQN `leyyo.flow.entity.FlowTableRecord`, no soft delete) per name with its version, its `id` the name and `table` the table as the node reads it, in the collection `leyyo_flow_tables` of the record store `main` (`EntityTableStorage`: `{ store?, tables? }` to change them).\n\n**Saving a version.** `save(ref, table)` keeps a version: a name without its version is the developer error `leyyo.flow.entity.invalid-table-ref` (`velo.tax.Rates is no name of a table with its version`), a version kept already with the same contents does nothing, and other contents under it are `leyyo.flow.entity.changed-table`, since a change is a new version (`velo.tax.Rates@3`) and the flows that name the old one keep reading it. The contents are compared as canonical JSON (the keys of every object sorted, the items of a list in their order), so the same table with its keys in another order is the same table, as a store that keeps them in its own order (a `jsonb` column) needs, while a list in another order is other contents. Two pods saving the same new version at once end in one record, the second compared with it. `find(ref)` answers the table, or `undefined` for a version nobody saved, which the node then meets as `unknown-table`. `attach()` hands the store to `flowTableStores`, where `Lookup` and `DecisionTable` read the table store `main`; editing them is the application’s, through `save`.",
    examples: [
      {
        id: 'engine-tables',
        title: 'Price a VIP order from tables finance keeps',
        intro:
          'The tax rate per country and the discount rules used to be constants in code, and every change by finance waited for a release. Now they are tables named with a version, which the flow reads when its node runs: a person edits them and a simulation tries them, and no code changes. `tables` stands for the shop’s table store, attached as `main`; the next example keeps them in the database.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/price.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine, flowTableStores } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${stepsOf()}
${buildersOf()}
const tables = new Map<string, unknown>([
  ['velo.tax.Rates@2', { TR: 0.2, NL: 0.21, DE: 0.19 }],
  [
    'velo.shop.Discounts@1',
    {
      hitPolicy: 'first',
      rows: [
        { when: { tier: { op: 'eq', values: ['vip'] }, total: '-' }, then: { percent: 15 } }, // '-' is any value
        { when: { tier: '-', total: { op: 'gte', values: [500] } }, then: { percent: 10 } },
      ],
    },
  ],
]);
flowTableStores.attach('main', { find: async (ref) => tables.get(ref) }); // main.ts: the shop's own table store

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
    node('ask-finance', 'velo.shop.Step@1'), // a country the table lacks
    node('full-price', 'velo.shop.Step@1'), // no discount row holds
  ],
  edges: [edge('tax', 'default', 'discount'), edge('tax', 'missing', 'ask-finance'), edge('discount', 'no-match', 'full-price')],
};

const run = await flowEngine.start(price, { input: { country: 'TR', tier: 'vip', total: 120 } });
out('tax', run.outputs['tax']);
out('discount', run.outputs['discount']);`,
      },
      {
        id: 'engine-table-explain',
        title: 'Why did I get 10 percent?',
        intro:
          'A customer with an order of 640 euros asks why the discount was 10 percent and not 15. Support used to replay the rules in their head, against a table that had changed since. Now the order keeps the rule and the version of the table that decided it, without a value of the customer.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/discount.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowEngine, flowTableStores } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const tables = flowTableStores.attachMemory(); // FlowTableEntity in production
await tables.save('velo.shop.Discounts@3', {
  hitPolicy: 'first',
  rows: [
    { id: 'vip', when: { tier: { op: 'eq', values: ['vip'] }, total: '-' }, then: { percent: 15 } },
    { id: 'big-order', when: { tier: '-', total: { op: 'gte', values: [500] } }, then: { percent: 10 } },
  ],
});

const discount: BlueprintJson = {
  fqn: SHOP.of('Discount'),
  version: 1,
  nodes: [
    {
      id: 'discount',
      connector: 'leyyo.flow.engine.DecisionTable@1',
      inputs: {
        columns: [
          { name: 'tier', value: '{{$input.tier}}' },
          { name: 'total', value: '{{$input.total}}' },
        ],
        table: 'velo.shop.Discounts@3',
        explainAs: 'decision',
      },
    },
  ],
  edges: [],
};

const big = await flowEngine.start(discount, { input: { tier: 'regular', total: 640 } });
out('big order', big.outputs['discount']); // kept with the order
const small = await flowEngine.start(discount, { input: { tier: 'regular', total: 40 } });
out('small order', small.outputs['discount']); // no row held`,
      },
      {
        id: 'engine-entity-tables',
        title: 'A new tax table each quarter, and old flows untouched',
        intro:
          'Finance publishes new rates every quarter, and a flow built on last quarter’s rates must never see them change under it. `FlowTableEntity` keeps the tables in the service’s database, one record per version: the third quarter is version 3 beside version 2, and editing version 2 in place is refused. The memory record store stands for the service’s database.',
        kind: 'run',
        logs: false,
        code: `// src/pricing/tax-tables.service.ts
import { defineNamespace, DeveloperError } from '@leyyo/core';
import { RecordStoreHost } from '@leyyo/record';
import { MemoryRecordStore } from '@leyyo/record/testing'; // hide
import { FlowTableEntity } from '@leyyo/flow-entity';
import { flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';
import { testKit } from '@leyyo/test'; // hide

const SHOP = defineNamespace('velo.shop');
const app = await testKit.app({ classes: [RecordStoreHost], setup: () => void MemoryRecordStore.create().attach() }); // hide
const tables = FlowTableEntity.create().configure({ store: 'main' }).attach(); // main.ts: the collection leyyo_flow_tables of the store main

const taxOn = (version: number, table: string): BlueprintJson => ({
  fqn: SHOP.of('Tax'),
  version,
  nodes: [{ id: 'tax', connector: 'leyyo.flow.engine.Lookup@1', inputs: { key: '{{$input.country}}', table } }],
  edges: [],
});

await tables.save('velo.tax.Rates@2', { TR: 0.2, NL: 0.21 }); // the second quarter
await tables.save('velo.tax.Rates@3', { TR: 0.18, NL: 0.21 }); // the third quarter

const onSecond = await flowEngine.start(taxOn(1, 'velo.tax.Rates@2'), { input: { country: 'TR' } });
out('second quarter', onSecond.outputs['tax']);
const onThird = await flowEngine.start(taxOn(2, 'velo.tax.Rates@3'), { input: { country: 'TR' } });
out('third quarter', onThird.outputs['tax']);

try {
  await tables.save('velo.tax.Rates@2', { TR: 0.18, NL: 0.21 }); // "just fix the old one"
} catch (e) {
  if (e instanceof DeveloperError) out('e.message', e.message);
}
await app.stop(); // hide`,
      },
    ],
    nest: 'Camunda evaluates DMN decision tables with FEEL; n8n has no table node and maps values with code. A NestJS service keeps such rules in code or in a rules engine of its own.',
  },
  {
    id: 'expressions',
    level: 'scale',
    principles: ['secure-by-default', 'separation-of-concerns'],
    label: 'Expressions: @leyyo/flow-expression',
    summary:
      "The total of an order and the line of its invoice cannot come from a mapping or a table. `@leyyo/flow-expression` computes them with JSONata, a safe language that computes values from the values it is given, without `eval`. Importing the package attaches the node `leyyo.flow.expression.Expression@1` (a `transform`, no side effects): its `expression` reads only its `values` (`$` and its fields by name), which references fill (`{ items: '{{$input.items}}' }`), and it answers `{ value }`. `flowExpressions.evaluate(expression, values)` does the same in code (a missing path answers `null`, JSONata’s sequences come back as plain JSON), and `flowExpressions.check(expression)` answers the problem of one (`does not compile at 20: ...`, `is longer than 4000 characters`) or `undefined`. `flowEngine.check` asks the node’s `check`, so a broken or too long expression is refused when the flow is checked, as `leyyo.flow.engine.invalid-blueprint`; `evaluate` of such an expression is the developer error `leyyo.flow.expression.invalid`. An expression that fails on its values (a text where a number is needed) is `ExpressionFailedError` (422, FQN `leyyo.flow.expression.ExpressionFailedError`, with the `position`, the `reason` and JSONata’s own code as `jsonata`), a failure at run time that takes the node’s `error` edge. Compiled expressions are kept, 500 at most, the oldest dropped first. The `expression` is a literal input of the node (`literalInputs`, see references): it is never filled, and `flowEngine.check` refuses `{{` in it (`has a reference in expression, which is never filled`), also inside a quoted text, so a value of the run reaches an expression only through `values`, as data, never as part of the expression (a rate a customer sent cannot turn into `$sum(...)`).",
    examples: [
      {
        id: 'engine-expressions',
        title: 'The total and the invoice line, typed by a clerk',
        intro:
          'The order total and the invoice line come neither from a mapping nor from a table. A clerk types them as JSONata expressions, and the editor checks each before it saves. Importing `@leyyo/flow-expression` attaches the node; the second node reads the first one’s value.',
        kind: 'run',
        logs: false,
        code: `// src/invoices/invoice.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowEngine } from '@leyyo/flow-engine';
import { flowExpressions } from '@leyyo/flow-expression';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const totalExpression = '$sum(items.(price * qty))';
const problem = flowExpressions.check(totalExpression); // the editor shows this to the clerk; undefined: it compiles

const invoice: BlueprintJson = {
  fqn: SHOP.of('Invoice'),
  version: 1,
  nodes: [
    // the run's values reach an expression through values, as data, never inside it
    node('total', 'leyyo.flow.expression.Expression@1', { expression: totalExpression, values: { items: '{{$input.items}}' } }),
    node('line', 'leyyo.flow.expression.Expression@1', { expression: '"Order " & order & ": " & $string(total) & " EUR"', values: { order: '{{$input.orderId}}', total: '{{total.value}}' } }),
  ],
  edges: [edge('total', 'default', 'line')],
};

const items = [
  { price: 12, qty: 2 },
  { price: 15, qty: 2 },
];
const run = await flowEngine.start(invoice, { input: { orderId: 'R-1042', items } });
out('total', run.outputs['total']);
out('line', run.outputs['line']);`,
      },
      {
        id: 'engine-expressions-code',
        title: 'The same total in a service, and a quantity that came as text',
        intro:
          'The order service shows the total before the flow runs, with the same expression. A partner’s feed once sent `"two"` as a quantity: the failure names where the expression broke and JSONata’s own code, and in a flow it takes the node’s `error` edge.',
        kind: 'run',
        logs: false,
        code: `// src/orders/order-total.service.ts
import { ExpressionFailedError, flowExpressions } from '@leyyo/flow-expression';

const items = [
  { price: 12, qty: 2 },
  { price: 15, qty: 2 },
];
const total = await flowExpressions.evaluate('$sum(items.(price * qty))', { items });
out('total', total);

try {
  await flowExpressions.evaluate('qty + 1', { qty: 'two' });
} catch (e) {
  if (e instanceof ExpressionFailedError) {
    out('e.message', e.message);
    out('jsonata', e.params['jsonata']);
  }
}`,
      },
    ],
    nest: 'n8n expressions are JavaScript in a sandbox (`{{ $json.total * 1.2 }}`); Camunda uses FEEL. A NestJS service writes such computations as code.',
  },
  {
    id: 'code',
    level: 'extend',
    principles: ['secure-by-default', 'defense-in-depth'],
    label: 'Code in a sandbox: @leyyo/flow-code',
    summary:
      'Code typed into an editor and kept in a database is remote code execution unless it is isolated: whoever reaches the editor runs code on the server, reaches other tenants and the secrets, and can block a pod with a loop; `node:vm` is no security boundary. The first answer is a transform connector written in the repository (reviewed, tested, listed by the editor like any node). For the rare case where people outside the team must write code (a partner mapping its own order format), `@leyyo/flow-code` runs JavaScript in QuickJS on WebAssembly, and it is off by default: until `flowCode.enable(limits?)` the node `leyyo.flow.code.Code@1` is not attached, so `flowEngine.check` refuses a blueprint that uses it (`names leyyo.flow.code.Code@1, which is not attached`), and `flowCode.run` is the developer error `leyyo.flow.code.disabled`. `enable` takes `CodeLimits`, `timeoutMs` (100) and `memoryBytes` (16 MiB), and called again it changes them; `isEnabled` tells whether it is on. The node’s `code` is the body of a function of `input` (its other input, mostly `{{$input}}`), and what it returns goes out as JSON, `{ value }` (by JSON’s rules: nothing returned, `undefined` or a function is `null`, in a list a function or `undefined` is `null`, in an object such a field is left out; a value with a cycle is `CodeFailedError`); `flowCode.run(code, input)` does the same in code. Every run gets a fresh runtime with no network, no files, no timers and no host objects (`process`, `require`, `fetch`, `setTimeout` and `console` are undefined) and a 512 KiB stack; one that passes its time, memory or stack limit is stopped with `CodeLimitError` (422, `limit`: `time`, `memory` or `stack`; `The code was stopped at its memory limit`), one that throws is `CodeFailedError` (422, with the `name` and `reason` of its error: `The code failed with TypeError: no id in {\"order\":7}`), both failures at run time that take the node’s `error` edge. `flowEngine.check` refuses empty code (`has no code`) and code longer than 20000 characters. `flowCode.permission` names the permission, `leyyo.flow.code.write`, that the application’s access control grants only to those who may write code into a blueprint, checked where blueprints are saved; leyyo names it and checks nothing. The `code` is a literal input (`literalInputs`, see references): references fill `input` only, never the code, and `flowEngine.check` refuses `{{` in the code (`has a reference in code, which is never filled`), so a value of the run reaches the code as data and a customer’s name that holds `" + ... + "` stays text.',
    examples: [
      {
        id: 'engine-code',
        title: 'A partner’s own mapping, run in a sandbox',
        intro:
          'A partner sends orders in its own format and can’t ship a connector into our repository. On the one service where partners write code, the Code node is switched on and runs their mapping in QuickJS, with no network, no files and no secrets. The order reaches the code through `input`, as data.',
        kind: 'run',
        logs: false,
        code: `// src/partners/map-partner-order.flow.ts
import { defineNamespace } from '@leyyo/core';
import { flowCode } from '@leyyo/flow-code';
import { flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
flowCode.enable({ timeoutMs: 100, memoryBytes: 2 * 1024 * 1024 }); // main.ts, only where partners write code

const mapPartner: BlueprintJson = {
  fqn: SHOP.of('MapPartnerOrder'),
  version: 1,
  nodes: [{ id: 'map', connector: 'leyyo.flow.code.Code@1', inputs: { code: 'return { ref: input.id.toUpperCase(), lines: input.items.length };', input: '{{$input}}' } }],
  edges: [],
};

const run = await flowEngine.start(mapPartner, { input: { id: 'p-7', items: ['chain', 'brake'] } });
out('map', run.outputs['map']);`,
      },
      {
        id: 'engine-code-limit',
        title: 'A loop that never ends stops at its time limit',
        intro:
          'A partner’s first draft had a `while (true)`. In `node:vm` it would have blocked the pod; in the sandbox it is stopped at 100 ms and the node fails with `CodeLimitError`, which takes its `error` edge.',
        kind: 'run',
        logs: false,
        code: `// src/partners/try-code.controller.ts
import { CodeLimitError, flowCode } from '@leyyo/flow-code';

flowCode.enable({ timeoutMs: 100 }); // hide

try {
  await flowCode.run('while (true) {}');
} catch (e) {
  if (e instanceof CodeLimitError) {
    out('e.message', e.message);
    out('limit', e.params['limit']);
  }
}`,
      },
    ],
    nest: 'n8n runs its Code node in a JavaScript sandbox of Node.js; Node-RED runs function nodes in `vm`; Temporal runs no code typed by users at all.',
  },
  {
    id: 'simulation',
    level: 'scale',
    principles: ['separation-of-concerns', 'fail-fast'],
    label: 'Trying a flow: flowEngine.simulate',
    summary:
      'The clerk who builds the confirmation flow wants to see what happens when the email bounces, without mailing a customer, waiting a day or reading the signing key. `flowEngine.simulate(blueprint, options)` (`SimulateOptions`: `input`, `ctx`, `settings`, `samples`, `scenario`, `maxSteps`) checks the blueprint and runs it on a store in memory of its own; the engine’s stores, queue and delayer are never touched.\n\n**Samples and scenarios.** `samples` are named answers per node id (`NodeSample`: an `output` and the `port` to leave by, `default` when missing, or an `error` with its `name`, an error’s FQN, and `message`), and `scenario` picks one per node (the node’s first sample when missing); a list of samples answers one visit each, its last one kept for the visits after it. A node with a sample never runs. A node with side effects (`sideEffects: true`, a trigger aside) and no sample answers the first `examples` of its connector’s output schema, else fails with `leyyo.flow.engine.no-sample`; a node without side effects runs for real (transforms and logic), with `<secret:KEY>` in place of every secret it names, so no secret is read. A wait with a time passes at once by its time port; a wait for a signal that no sample answers ends the simulation `waiting` (the problem `the node paid waits for a signal that no sample answers`).\n\n**What a simulation answers.** The answer is a `Simulation`: its `status` (`failed` also when it reached `maxSteps`, 1000 by default), every step (`SimulationStep`: `node`, `visit`, the `input` with its references filled when the node ran, its literal inputs left as written like in a run, the `port` and `output` or the `error`, `isSampled`, and `isWaiting` with no port for a step that waits for a time or a signal), the `outputs` by node id, the `error` that ended it, the nodes it never reached (`unreached`), and the `problems`: a sample that misses its connector’s output schema (`the sample of mail does not fit its output schema`) or leaves by a port the node lacks (`the sample of mail leaves by opened, which the node does not have`), a node with side effects and no sample, a wait nobody answers, the step limit.\n\n**The scenario check and the trace.** The scenario is checked whole before anything runs: a name for a sample the node does not have, or for a node without samples, is the developer error `leyyo.flow.engine.unknown-sample` (`node` and `sample` in its params, `The node mail has no sample opened`), whether the run would reach that node or not. The same samples give the same trace, so a scenario of the editor is a test in CI too. A step that changed what its node keeps for its next visits shows it as `state` (the list and the next index of a `Foreach`, `{ items: ["chain", "brake"], next: 1 }`, the arrivals counted by a `Merge`); a step that left it as it was has none.\n\n**Making the failure scenarios.** Trying every failure by hand misses some, so `flowEngine.scenarios(blueprint, samples)` makes them: one `SimulationScenario` (`{ name, scenario }`, the name `{node}:{sample}`) for every sample that leaves by a port of a `negative` or `error` kind (the port’s kind as `flowConnectors.portKindOf` reads it, a node’s own ports included), or fails with an `error`; a list of samples counts by its first. A `warning` port (a `Lookup`’s `missing`, a task’s `timeout`) is no failure here. Each scenario is a `simulate` of its own, so a CI job runs them all.\n\n**Flows that call flows.** A flow that calls another (`FlowCall`) has side effects, so without a sample it fails with `no-sample`; `callees` (by `fqn@version`, each with the `samples`, `scenario` and `maxSteps` of that flow) simulates the callee with its own samples instead, when the call has no sample of its own: the callee must be kept in the blueprint store (else the problem `the flow …, which … calls, is not kept`, and the call has no sample), it gets the call’s `input` and the caller’s `ctx` and `settings`, its problems join the caller’s (`in velo.shop.Charge@1: …`), and its whole `Simulation` is the call step’s `callee`; a callee that completes leaves by `default` with its outputs by node id, as a real call does, and one that fails leaves by `error` (the card service down in the payment flow sends the apology). A callee that ends `waiting` (it waits for a signal no sample of its own answers) is a gap of the samples, not a failure of the flow: the call step fails with `leyyo.flow.engine.no-sample` (`The flow … did not end: waiting`) as a developer error, which takes no `error` edge and fails the simulation, so a missing sample is never mistaken for a path of the flow (since 0.1.9).\n\n**Keeping the samples.** The samples are test data of a flow, so they travel with it: `flowBlueprints.saveSamples(ref, samples)` of `@leyyo/flow-entity` keeps them with a kept version, whatever its status (they are not part of the flow, which never changes once published), and `flowBlueprints.find(ref)` answers them as `samples`; a version nobody kept is `RecordNotFoundError` (see drafts, published and archived versions).',
    examples: [
      {
        id: 'engine-simulate',
        title: 'What happens when the mail bounces, without mailing anyone',
        intro:
          'The clerk who built the confirmation flow wants to see the bounce path before it goes live, without mailing a customer, waiting a day or reading the signing key. The `bounced` sample answers for the mail node; the day of the delay passes at once; the SMS answers the example of its schema; the text is formatted for real, with a placeholder for its key. Nothing is sent.',
        kind: 'run',
        logs: false,
        code: `// src/flows/simulate.controller.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
const sent: string[] = []; // what really went out
// hide-start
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
// hide-end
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
// The samples the clerk wrote for the mail node, kept with the flow
const samples = {
  mail: {
    delivered: { output: { messageId: 'm-sample' } },
    bounced: { port: 'bounced', output: { messageId: 'none' } },
  },
};

const simulation = await flowEngine.simulate(confirm, { input: { orderId: 'R-1042', email: 'aiko@mail.example' }, samples, scenario: { mail: 'bounced' } });
out('simulation.status', simulation.status);
out('steps', simulation.steps.map((s) => \`\${s.node}: \${s.isSampled ? 'sampled' : 'ran'}, \${s.port ?? 'waited'}\`));
out('text', simulation.outputs['text']);
out('simulation.unreached', simulation.unreached);
out('sent', sent);`,
      },
      {
        id: 'engine-simulate-scenarios',
        title: 'Every failure of the order flow, tried in CI',
        intro:
          'Trying each failure by hand, someone always forgets one. `scenarios` makes one scenario for every sample that leaves by a negative or error port, or fails; the CI job simulates each, and the same samples give the same trace every time.',
        kind: 'run',
        logs: false,
        code: `// commands/simulate-flows.ts, run in CI
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson, EdgeJson, NodeJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
${buildersOf()}
// hide-start
for (const name of ['ChargeCard', 'SendEmail']) {
  flowConnectors.attach({ fqn: SHOP.of(name), version: 1, kind: 'action', sideEffects: true, ports: [{ name: 'bounced', kind: 'negative' }], execute: () => ({}) });
}
// hide-end
const order: BlueprintJson = {
  fqn: SHOP.of('Order'),
  version: 1,
  nodes: [node('pay', 'velo.shop.ChargeCard@1'), node('mail', 'velo.shop.SendEmail@1'), node('sorry', 'velo.shop.SendEmail@1')],
  edges: [edge('pay', 'default', 'mail'), edge('pay', 'error', 'sorry')],
};
const samples = {
  pay: { charged: { output: { paymentId: 'p-1' } }, failed: { error: { name: 'velo.shop.ChargeFailedError', message: 'The charge failed' } } },
  mail: { sent: { output: {} }, bounced: { port: 'bounced', output: {} } },
  sorry: { sent: { output: {} } },
};

const scenarios = flowEngine.scenarios(order, samples);
out('scenarios', scenarios);

const ends: string[] = [];
for (const { name, scenario } of scenarios) {
  const simulation = await flowEngine.simulate(order, { samples, scenario });
  ends.push(\`\${name}: \${simulation.status}, last \${simulation.steps.at(-1)?.node}\`);
}
out('ends', ends);`,
      },
    ],
    nest: 'n8n runs a workflow with pinned data on chosen nodes; Temporal replays histories in tests; Camunda has test coverage tools for BPMN. None of them is a call of the engine that answers a trace.',
  },
  {
    id: 'ids-metrics',
    level: 'scale',
    principles: ['ubiquitous-language'],
    label: 'Made ids and metrics',
    summary:
      'An editor adds nodes without asking for a name, and samples, runs and calls refer to a node by its id for good. `blueprintIds` makes those ids: `addNode(blueprint, node)` and `addEdge(blueprint, edge)` add a node or an edge without an id as `node-{n}` or `edge-{n}` (with an id given, as it is) and answer the new blueprint; `next(blueprint, kind)` answers the next id and the blueprint with its counter moved on. The counter of each kind is kept in the blueprint (`counters` of `BlueprintJson`), skips ids taken by hand and never gives a number again, also after its node was removed. The engine counts its work through `metricFactory` of `@leyyo/core` (`flowMetrics`, made at their first use; nothing is measured until the application plugs a metrics package into the core, `@leyyo/app-infra`): `flow_steps_total` (`flow`, `connector`, `port`, `port_kind`) counts every step that left a node, `port_kind` being the kind of the port it left by (`error` for a failed step), so a dashboard counts the negative and error outcomes of every flow; a hold or a wait is not a step that left. `flow_runs_total` (`flow`, `status`) counts the runs that ended: `completed`, `failed`, `cancelled`. `flowMetrics.step`, `countStep` and `finished` are what the engine calls; an application calls none of them.',
    examples: [
      {
        id: 'engine-ids-metrics',
        title: 'Node ids that never come back',
        intro:
          'A run kept for a year names its nodes by id, and so do the samples. When a clerk deleted `node-3` and added a node, the old editor gave the new one `node-3` again, and last year’s runs suddenly pointed at an incident node instead of an SMS. `blueprintIds` keeps a counter in the blueprint: an id given by hand is skipped, a removed one is never given again.',
        kind: 'run',
        logs: false,
        code: `// the editor's save endpoint, src/flows/flows.controller.ts
import { defineNamespace } from '@leyyo/core';
import { blueprintIds } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');

let blueprint: BlueprintJson = { fqn: SHOP.of('Confirm'), version: 1, nodes: [], edges: [] };
blueprint = blueprintIds.addNode(blueprint, { connector: 'velo.shop.SendEmail@1', inputs: { to: '{{$input.email}}' } });
blueprint = blueprintIds.addNode(blueprint, { id: 'node-2', connector: 'velo.shop.SendSms@1', inputs: {} }); // named by hand
blueprint = blueprintIds.addNode(blueprint, { connector: 'velo.shop.SendSms@1', inputs: {} });
blueprint = { ...blueprint, nodes: blueprint.nodes.filter((n) => n.id !== 'node-3') }; // removed in the editor
blueprint = blueprintIds.addNode(blueprint, { connector: 'velo.shop.OpenIncident@1', inputs: {} });
blueprint = blueprintIds.addEdge(blueprint, { source: 'node-1', sourcePort: 'bounced', target: 'node-2' });

out('nodes', blueprint.nodes.map((n) => n.id));
out('blueprint.counters', blueprint.counters);`,
      },
      {
        id: 'engine-ids-metrics-counted',
        title: 'How many confirmations went badly, on a dashboard',
        intro:
          'Ops wants one graph for every flow: how many steps ended on a negative or an error port. The engine counts each step by the kind of the port it left by, so a bounced mail and a mail service that was down show up without a line of code per flow. Three confirmations here: delivered, bounced, and failed on a mail service that is down. A small metrics package stands in for `@leyyo/app-infra` and keeps the counters as lines.',
        kind: 'run',
        logs: false,
        code: `// src/orders/confirm.flow.ts
import { defineNamespace, metricFactory, ServiceUnavailableError, type MetricLabels } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
// hide-start
const counted = new Map<string, number>();
const noop = { inc: () => undefined, dec: () => undefined, observe: () => undefined };
metricFactory.use({
  createCounter: (spec) => ({
    ...noop,
    inc: (labels: MetricLabels, value = 1) => {
      const line = \`\${spec.name} \${Object.values(labels).join(' ')}\`;
      counted.set(line, (counted.get(line) ?? 0) + value);
    },
  }),
  createHistogram: () => noop,
  createGauge: () => noop,
});
// hide-end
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
const confirm: BlueprintJson = { fqn: SHOP.of('Confirm'), version: 1, nodes: [{ id: 'mail', connector: 'velo.shop.SendEmail@1', inputs: { to: '{{$input.email}}' } }], edges: [] };

for (const email of ['aiko@mail.example', 'old@gone.example', 'lior@down.example']) {
  await flowEngine.start(confirm, { input: { email } });
}
out('counters', Object.fromEntries(counted)); // what Prometheus would scrape`,
      },
    ],
    nest: 'n8n names nodes by their type with a number (`HTTP Request1`) and renumbers nothing; workflow metrics come from its own Prometheus endpoint, not by the kind of an outcome.',
  },
  {
    id: 'retries',
    level: 'scale',
    principles: ['retry-backoff', 'fail-fast'],
    label: 'Retries, step timeouts and the step limit',
    summary:
      'A connector’s `defaults.retry` (`{ times, delayMs, maxDelayMs }` of `ConnectorDefaultsJson`) tries a failed step again in the same process through `retryTool.run` of `@leyyo/util-retry`: `times` tries after the first, the first wait `delayMs` (100 ms when missing) doubled up to `maxDelayMs` (30 s when missing), with full jitter. Only a failure at run time is tried again: a developer error never is, and neither is a refusal of the caller, a 4xx (a `ConflictError`, a `ValidationError`), except 408 and 429; every other error is (a 5xx, an error that is no leyyo error). A step that still fails takes the node’s `error` edge or fails the run. Every try has the same step key, so the service it calls does the work once. The waits are short and held in memory; a wait of minutes belongs to a `Delay` node or a delayed job. `defaults.timeoutMs` bounds each try, and the engine’s `stepTimeoutMs` (60000, `FLOW_ENGINE_STEP_TIMEOUT_MS`; since 0.1.15) bounds a try whose connector gives none, so a step that never answers no longer holds its driver and its queue’s job for good (a longer step names its own `defaults.timeoutMs`): a try that has not answered by then fails with `StepTimeoutError` (FQN `leyyo.flow.engine.StepTimeoutError`, 500, `step` and `timeoutMs` in its params), a failure at run time, so it is tried again by the retry like any other (a check slow once completes on its second try) and then takes the `error` edge or fails the run. The engine stops waiting, not the work: the slow try may still finish in the background, which is one more reason a connector is idempotent by its step key. A run stops after `maxSteps` steps (1000 by default, `flowEngine.configure({ maxSteps })`), so a loop that never ends fails the run with `RunStepLimitError` (FQN `leyyo.flow.engine.RunStepLimitError`) instead of running for ever.',
    examples: [
      {
        id: 'engine-retries',
        title: 'A busy payment service is tried again; a declined card is not',
        intro:
          'Friday evening the payment service answered "busy" now and then, and riders saw their payment fail although a second try would have worked. The connector now retries busy answers with backoff. A declined card is another story: it is the bank’s answer, not a failure, and charging it three more times would only annoy the bank. The payment service is a stand-in that notes the step key of every try, without the run id.',
        kind: 'run',
        logs: false,
        code: `// src/flows/connectors.ts
import { ConflictError, defineNamespace, ServiceUnavailableError } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
const paymentTries: string[] = []; // what the payment service got
let busyAnswers = 2; // hide
flowConnectors.attach({
  fqn: SHOP.of('ChargeCard'),
  version: 1,
  kind: 'action',
  sideEffects: true,
  defaults: { retry: { times: 3, delayMs: 1, maxDelayMs: 4 } }, // short waits for this page
  execute: ({ input, stepKey }) => {
    paymentTries.push(stepKey.split(':').slice(1).join(':')); // the same key on every try
    if ((input as { card: string }).card === 'declined') throw new ConflictError('The card was declined'); // 409: never tried again
    if (busyAnswers-- > 0) throw new ServiceUnavailableError('The payment service is busy'); // 503: tried again
    return { output: { charged: true } };
  },
});
const charge: BlueprintJson = { fqn: SHOP.of('Charge'), version: 1, nodes: [{ id: 'charge', connector: 'velo.shop.ChargeCard@1', inputs: { card: '{{$input.card}}' } }], edges: [] };

const charged = await flowEngine.start(charge, { input: { card: 'visa' } });
out('charged.status', charged.status);
out('paymentTries', [...paymentTries]);

paymentTries.length = 0;
const declined = await flowEngine.start(charge, { input: { card: 'declined' } });
out('declined.error?.message', declined.error?.message);
out('paymentTries', paymentTries);`,
      },
      {
        id: 'engine-retries-timeout',
        title: 'A fraud check that hangs doesn’t hang the order',
        intro:
          'The fraud service sometimes accepts a request and never answers. Each try is cut at 50 ms, the retry tries once more, and then the run fails with `StepTimeoutError` (or takes the node’s `error` edge, when it has one). The engine stops waiting, not the work: the slow call may still finish in the background, one more reason a connector is idempotent by its step key.',
        kind: 'run',
        logs: false,
        code: `// src/flows/connectors.ts
import { defineNamespace } from '@leyyo/core';
import { flowConnectors, flowEngine } from '@leyyo/flow-engine';
import type { BlueprintJson } from '@leyyo/flow-types';

const SHOP = defineNamespace('velo.shop');
flowConnectors.attach({
  fqn: SHOP.of('CheckFraud'),
  version: 1,
  kind: 'action',
  sideEffects: false,
  defaults: { timeoutMs: 50, retry: { times: 1, delayMs: 1 } },
  execute: async () => {
    await new Promise((resolve) => setTimeout(resolve, 300)); // the fraud service hangs
    return { output: { isFraud: false } };
  },
});
const fraud: BlueprintJson = { fqn: SHOP.of('Fraud'), version: 1, nodes: [{ id: 'check', connector: 'velo.shop.CheckFraud@1', inputs: {} }], edges: [] };

const run = await flowEngine.start(fraud);
out('run.status', run.status);
out('run.error?.name', run.error?.name);`,
      },
    ],
    nest: 'Temporal retries an activity by its retry policy on its own server; n8n has a "Retry on fail" setting per node; Node-RED leaves it to each node.',
  },
  {
    id: 'testing',
    level: 'scale',
    label: 'Testing',
    summary:
      'The pool and the engine are one per process, and a test that attaches a connector would refuse the next test’s `attach` of the same `fqn@version` as a duplicate. `flowConnectors.$testReset()` forgets every connector the test attached and keeps the nodes of leyyo’s own packages (every FQN under `leyyo.`: the logic, task and table nodes, `Expression`, and `Code` once enabled); `flowEngine.$testReset()` gives the engine new memory stores, its own timers (`timerDelayer`), no queue, no secrets, no named tables, no activated flows (it calls the stops of the triggers still listening, without waiting for them, so a test that leaves its application running leaks no listener into the next one) and the default `maxSteps`, `leaseMs` and `maxCallDepth`, and puts a new memory store under the tasks; `flowTasks.$testReset()` does that last part alone. `flowRecoveries.$testReset()` forgets the recoveries the test registered and keeps leyyo’s own (every name under `leyyo.`: the engine’s `leyyo.flow.engine`, the sagas’ `leyyo.flow.saga`), which register only once, when their package loads; so a test may call it after each test and `FlowHost` still recovers the engine’s runs in the tests after it. The metrics of the engine are made again at their first use after `testResets.$testRun()` of `@leyyo/core` (`flowMetrics.$testReset()` alone does the same). Only tests call them, after each test. A test of the runs on the records store attaches `MemoryRecordStore` of `@leyyo/record/testing` and the memory store of delayed jobs, and moves the time with `delayedJobs.runDue(at)` (`delayedJobs.$testReset()` after each test); `FlowHost` joins a test application by its class (`testKit.app({ classes: [RecordStoreHost, FlowHost] })`) with a short `FlowSettings.intervalMs`. A connector’s work is tested through `execute`, which checks the input and the output as in production; secrets are given in the call, and the connector’s side effect is a fake of the service it calls. A flow is tested by `flowEngine.start` on the memory stores, with a delayer that records what it is asked: the test then calls `wake(runId, now)` with a time ahead and `signal(...)` itself, so nothing waits.',
    examples: [
      {
        id: 'engine-testing',
        title: 'Three days of waiting, tested in milliseconds',
        intro:
          'The first test of the payment flow was flaky: the second test refused to attach the email connector the first one had attached. Now the pool and the engine are reset after each test, so each test attaches what it runs, and the three-day wait passes by calling `wake` with a later time instead of sleeping.',
        kind: 'code',
        code: `// test/flows.test.ts
import { afterEach, beforeEach, describe, test } from 'vitest';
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
    level: 'extend',
    principles: ['separation-of-concerns'],
    label: 'What the engine does not do yet',
    summary:
      'Built: the blueprint and the descriptor as types (`@leyyo/flow-types`, with the counters of made ids); the pool of connectors with their checks of a node’s inputs and JSON Schemas checked with Ajv; the runner of `@leyyo/flow-engine`: the blueprint check, references, the error edge, the run record with its revision and lease, recovery, retries, step timeouts, the step limit, waits, signals and wakes, node ports, the logic nodes `If`, `Switch`, `Merge`, `Foreach`, `While`, `Delay` and `Wait`, triggers that listen with the lifecycle (`activate`, `FlowTriggerHost`), flows that call flows (`FlowCall`, `checkCalls`, `maxCallDepth`, `cancel`, a call without a version to the latest published one, pinned per run), flows moved between environments (`flowExports`: a manifest with the flows they call, their connectors and samples, a preflight, an import), human tasks (`Task`, `flowTasks`, the task stores, reminders, “remind me later” and escalations on a delayer, every button connected at publishing with `checkPublishing`, deadlines in working time with `workdayCalendar`, the log of who did what handed to `onLogged`), the tables `Lookup` and `DecisionTable`, simulation (with scenarios of failures made from the samples, called flows simulated with their own samples, and the states in the trace), made ids and metrics; expressions on JSONata (`@leyyo/flow-expression`) and code in QuickJS, off by default (`@leyyo/flow-code`); what the flows share in `@leyyo/flow` (the recovery host `FlowHost`, `flowRecoveries`, the delayer contract and `timerDelayer`, the queue contract); in `@leyyo/flow-records` the run store on system records; in `@leyyo/flow-entity` the blueprint, task and table stores on entities (`FlowBlueprintEntity`, `FlowTaskEntity`, `FlowTableEntity`, named tables with their versions), the delayer on delayed jobs and the life of a version (`flowBlueprints`: draft, published, archived, on a machine of `@leyyo/flow-fsm`, with the samples kept by version, exported with them and imported as drafts); runs on any pod through the application’s queue (`FlowQueue`, `drive`); and the sagas’ recovery, waits and deadlines on what the flows share (see the outbox and sagas page). Not built: made names beyond blueprints (`flow-1` in a blueprint store, `event-1` in a machine), which the design plans with those of nodes and edges. Left to the application on purpose: the status of a version in the engine (`flowEngine.start` runs an archived or a draft version it is given; the application refuses it where it starts runs by hand), and a calendar that follows summer time or a calendar service (`workdayCalendar` has a fixed offset; a `TaskCalendar` of the application’s own does more). The sagas keep their own model, and the engine does not take over their compensation. The application, not leyyo, builds what is drawn and stored: the editor, the inbox of tasks, the attaching of the stores to its databases.',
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
    name: 'flowRunStores',
    does: 'the run stores by name (`FlowStoreRegistry<RunStore>`): `attach(name, store)`, `attachMemory(name?, { memory: { reason } })` (tests, scripts, one pod; outside `development` and `test` only with a reason or `FLOW_RUNS_MEMORY_REASON`, else `leyyo.flow.engine.memory-refused`), `get(name?)` (without an attached `main`, makes a memory one), `find(name?)` (makes none), `isConfigured`, `names`, `checkMemory()` (what `FlowEngineHost` calls at the start); `$testReset()` for tests. The engine runs on `main` (`FLOW_STORE_DEFAULT_NAME`)',
  },
  {
    name: 'flowBlueprintStores',
    does: 'the blueprint stores by name (`FlowStoreRegistry<BlueprintStore>`), as `flowRunStores`; the engine keeps its blueprints in `main`; the reason of a memory one also from `FLOW_BLUEPRINTS_MEMORY_REASON`',
  },
  {
    name: 'flowTaskStores',
    does: 'the stores of the human tasks by name (`FlowStoreRegistry<TaskStore>`), as `flowRunStores`; `flowTasks` and the `Task` node run on `main`; the reason of a memory one also from `FLOW_TASKS_MEMORY_REASON`',
  },
  {
    name: 'flowTableStores',
    does: 'the stores of the named tables by name (`FlowStoreRegistry<TableStore, MemoryTableStore>`), as `flowRunStores`; `Lookup` and `DecisionTable` read `main`; its `attachMemory()` answers a `MemoryTableStore`, which `save(ref, table)` fills, a version kept as it was saved first; the reason of a memory one also from `FLOW_TABLES_MEMORY_REASON`',
  },
  {
    name: 'FlowStoreAttachOptions',
    does: '`{ memory?: { reason } }`: lets a memory store run outside `development` and `test`, with the reason',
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
    does: '`{ maxSteps?, leaseMs?, maxCallDepth?, maxTakeOvers?, stepTimeoutMs?, handOffMs? }` of `configure`: 1000 steps, 60000 ms, 20 calls deep, 3 take-overs, 60000 ms a step and 900000 ms a hand-off by default; `FLOW_ENGINE_MAX_TAKE_OVERS`, `FLOW_ENGINE_STEP_TIMEOUT_MS` and `FLOW_ENGINE_HAND_OFF_MS` win over it when set',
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
    does: '500: a try of a step did not answer within its connector’s `defaults.timeoutMs`, else the engine’s `stepTimeoutMs` (`step`, `timeoutMs`); tried again by the retry',
  },
  {
    name: 'RunTakeOverLimitError',
    does: 'the recovery took a run over more than `maxTakeOvers` times without a step written meanwhile (`id`, `maxTakeOvers`): a step that kills its process; the `error` of the failed run',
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
    does: '`find(ref)`: the named tables of `Lookup` and `DecisionTable` (`velo.tax.Rates@2`), attached to `flowTableStores`',
  },
  {
    name: 'flowTasks',
    does: '`find(id)`, `mayAnswer(task, actor)` (an assignee, not the requester, not one who handed it off, nobody else holding it: the rule of the inbox and the answers), `inbox(actor, page?)`, `claim(id, actor)`, `release(id, actor)`, `delegate(id, actor, to)`, `complete(id, actor, button, data?)`, `cancel(id)`, `snooze(id, actor, delayMs)` (moves the next reminder; `delayMs` a whole number from 1, else `ValidationError`; once for a task without `remindMs`), `onRemind(callback)`, `onEscalate(callback)`, `useDelayer(delayer)` and `wake(target, at)` (the timers of reminders and escalations), `useCalendar(calendar)` (working time for the tasks opened from then on), `onLogged(callback)` (each entry of a task’s log once written, `opened` first); `$testReset()` for tests. Its type is `FlowTasks`',
  },
  {
    name: 'TaskStore',
    does: '`insert`, `find`, `update` (by revision, else `TaskChangedError`), `findOpen(actor, page)`: where tasks are kept; its open tasks that `flowTasks.mayAnswer` allows are the inbox',
  },
  {
    name: 'FlowTask',
    does: 'a human task: `id` (the step key), `run`, `node`, `flow`, `status`, `title?`, `form?`, `buttons`, `assignees`, `quorum`, `decisive`, `requester?`, `claimedBy?`, `handedOff?` (who delegated it and answers it no more), `answers`, `result?`, `createdAt`, `dueAt?`, `closedAt?`, `remindMs?`, `nextRemindAt?`, `reminded?`, `escalations?` (`TaskEscalation`: `{ afterMs, assignees }` each, in the order of `afterMs`), `calendar?` (`{ name, revision, isolation? }`, the calendar it counts by), `escalatedSteps?` (the places of the escalations that came, in the order they came; since 0.1.11), `escalated?` (their count), `log?` (`TaskLogEntry` each, oldest first), `revision`',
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
    name: 'TaskCalendars',
    does: '`find({ name, revision? })`: the application’s calendars by name and revision, answering `{ revision, calendar }`, or `undefined` when there is none; for `flowTasks.useCalendars`, asked in the isolation of the task’s run and again for every reminder',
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
  {
    name: 'TaskCalendarUnavailableError',
    does: '500: the calendar a task names is missing, or not in its revision',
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
    name: 'FlowBlueprintEntity',
    does: '`FlowBlueprintEntity.create(name?).configure(storage).attach()`: the setup of a `BlueprintStore` on entity records, handed to `flowBlueprintStores` under its name (`main` by default) and answered; `configure` twice is `leyyo.flow.entity.configured`, `attach()` without it `leyyo.flow.entity.not-configured`; a reference is kept as it was saved first, and `findLatest(fqn)` answers the highest `published` version, drafts and archived versions skipped; its first call in a process fills in `fqn`, `version` and a missing `status` (`published`) of the records kept before 0.1.10',
  },
  {
    name: 'EntityFlowStorage',
    does: '`{ store?, blueprints? }`: the record store (`main`) and the collection of the blueprints (`leyyo_flow_blueprints`)',
  },
  {
    name: 'FlowBlueprintRecord',
    does: 'the entity of a blueprint: `id` (`fqn@version`), the filterable `status` (`draft` still changed, `published` never changed again, `archived` its triggers stopped while a run started by hand still runs it), the filterable `fqn` and `version` (sortable), for the latest published version, the `blueprint` and its `samples`',
  },
  {
    name: 'flowBlueprints',
    does: '`saveDraft(blueprint)`, `publish(ref)`, `archive(ref)`, `saveSamples(ref, samples)`, `find(ref)`, `export(refs, { withSamples? })` (a manifest of kept versions with the flows they call), `import(manifest)` (after the preflight, each new flow as a draft with its samples; a version kept here left as it is, its samples too): the life of the versions of flows, and their samples. Its type is `FlowBlueprints`',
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
    name: 'FlowTableEntity',
    does: '`FlowTableEntity.create(name?).configure(storage).attach()`: the setup of a `TableStore` on entity records, handed to `flowTableStores` and answered (`EntityTableStore`), with `save(ref, table)`: a version is kept once, other contents under it are `leyyo.flow.entity.changed-table`',
  },
  {
    name: 'FlowTableRecord',
    does: 'the entity of a named table: `id` (`fqn@version`) and the `table`',
  },
  {
    name: 'EntityTableStorage',
    does: '`{ store?, tables? }`: the record store (`main`) and the collection (`leyyo_flow_tables`)',
  },
  {
    name: 'FlowTaskEntity',
    does: '`FlowTaskEntity.create(name?).configure(storage).attach()`: the setup of a `TaskStore` on entity records, handed to `flowTaskStores` and answered; the inbox is three queries of the open records, filtered by `flowTasks.mayAnswer`',
  },
  {
    name: 'FlowTaskRecord',
    does: 'the entity of a task: `id`, the filterable `status`, `users`, `roles` and `groups`, `openedAt` and the `task` itself',
  },
  {
    name: 'EntityTaskStorage',
    does: '`{ store?, tasks? }`: the record store (`main`) and the collection (`leyyo_flow_tasks`)',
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
