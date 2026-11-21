/**
 * The call context page (`/platform/call-context/`): how a context starts, its typed fields and
 * their rules, how it follows the call through `await` and timers, and how it crosses to another
 * service. Each example's code is shown as it is written here and run as it is by
 * `npm run examples:generate asl` (`commands/examples.cjs`); its outputs (the `out(...)` calls and
 * the log lines it writes) go into `asl.generated.json`.
 *
 * Plain TypeScript with type imports only, so Node.js reads it as it is (type stripping).
 */

import type { PiiExample, PiiSink } from './pii.curated.ts';

/** A section of the page: what it shows, its examples, the NestJS 12.6 way. */
export type AslSection = PiiSink;
export type AslExample = PiiExample;

export const ASL_SECTIONS: readonly AslSection[] = [
  {
    id: 'fields',
    label: 'Typed fields, cast where they are set',
    summary:
      'A context holds the values of one call: who calls, for which tenant, in which language. A rule set names its fields once, with their types; a value set from a header (`"5"`) is cast to its type, and a field nobody set reads its default.',
    examples: [
      {
        id: 'asl-fields',
        title: 'A rule set and a call',
        intro:
          'Every call runs in a context of its kind (`http`, `event`, `cli`, ...); a transport starts it, a test starts it with `asl.run`.',
        kind: 'run',
        code: `import { asl, defineAslRules } from '@leyyo/core';

const shop = defineAslRules<{ tenant: string; branch: number; locale: string }>(
  'velo.shop.ShopContext',
  {
    tenant: 'leyyo.core.PlainText',
    branch: 'leyyo.core.Integer',
    locale: { type: 'leyyo.core.PlainText', default: 'en' },
  },
);

asl.run('http', () => {
  shop.setAll({ tenant: 'izmir', branch: '5' as unknown as number });
  out('read in the call', { tenant: shop.tenant, branch: shop.branch, locale: shop.locale });
});
out('read outside a call', { tenant: shop.tenant ?? null, isActive: asl.isActive });`,
      },
    ],
    nest: 'nestjs-cls keeps a store per request (`ClsService.set` / `get`, typed through a `ClsStore` interface); a value is stored as it is given, with no type cast and no default per key.',
  },
  {
    id: 'follows',
    label: 'It follows the call',
    summary:
      'The context lives as long as the call and everything it starts: after an `await`, in a timer, in parallel work. Two calls at the same time never see each other’s values.',
    examples: [
      {
        id: 'asl-follows',
        title: 'Through await and timers, apart from other calls',
        intro: 'Node.js carries the context (`AsyncLocalStorage`); no value is passed by hand.',
        kind: 'run',
        code: `import { asl, defineAslRules } from '@leyyo/core';

const shop = defineAslRules<{ tenant: string }>('velo.shop.TenantContext', {
  tenant: 'leyyo.core.PlainText',
});
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function priceList(): Promise<string> {
  await pause(5);
  return \`prices of \${shop.tenant ?? 'nobody'}\`;
}

const [izmir, berlin] = await Promise.all([
  asl.run('http', async () => {
    shop.set('tenant', 'izmir');
    return priceList();
  }),
  asl.run('http', async () => {
    shop.set('tenant', 'berlin');
    return priceList();
  }),
]);
out('two calls at once', { izmir, berlin });`,
      },
    ],
    nest: 'nestjs-cls carries its store through `AsyncLocalStorage` as well; work started outside a request (a timer of a cron job, a message handler) needs a store of its own (`cls.run`), set up by hand.',
  },
  {
    id: 'rules',
    label: 'Rules on a field',
    summary:
      'A field says how it may be set: once per call (`setOnce`, an identity or a tenant), only in some kinds of call (`kinds`, a topic only in an event), only with a value of its type. A wrong set fails at once, with the field and the call kind.',
    examples: [
      {
        id: 'asl-rules',
        title: 'Set once, the right kind, the right type',
        intro: 'Each broken rule is a developer error with a key of its own.',
        kind: 'run',
        code: `import { asl, defineAslRules, DeveloperError } from '@leyyo/core';

const caller = defineAslRules<{ userId: string; topic: string; quota: number }>(
  'velo.shop.CallerContext',
  {
    userId: { type: 'leyyo.core.PlainText', setOnce: true },
    topic: { type: 'leyyo.core.PlainText', kinds: ['event'] },
    quota: 'leyyo.core.Integer',
  },
);

const keyOf = (set: () => void): string => {
  try {
    set();
    return 'set';
  } catch (e) {
    return (e as DeveloperError).code;
  }
};

asl.run('http', () => {
  caller.set('userId', 'u-1042');
  out('setOnce, a second time', keyOf(() => caller.set('userId', 'u-2001')));
  out('kinds: [event], in an http call', keyOf(() => caller.set('topic', 'orders.order-placed')));
  out('an Integer given a text', keyOf(() => caller.set('quota', 'many' as unknown as number)));
});`,
      },
    ],
    nest: 'nestjs-cls stores any value under any key; rules like these are code of your own around `set`.',
  },
  {
    id: 'memo',
    label: 'Once per call',
    summary:
      'A value that costs something (the permissions of the caller, a tenant’s settings) is computed once per call and shared by everything in it, also by parallel work that asks before the first answer came.',
    examples: [
      {
        id: 'asl-memo',
        title: 'Computed once, asked three times',
        intro: '`asl.memo` keeps the value, or the pending promise, in the context of the call.',
        kind: 'run',
        code: `import { asl, token } from '@leyyo/core';

const PERMISSIONS = token<Promise<string[]>>('velo.shop.Permissions');
let loads = 0;
const permissions = () =>
  asl.memo(PERMISSIONS, async () => {
    loads++;
    return ['rentals.book', 'rentals.cancel'];
  });

await asl.run('http', async () => {
  const [a, b, c] = await Promise.all([permissions(), permissions(), permissions()]);
  out('in one call', { loads, isSame: a === b && b === c });
});
await asl.run('http', () => permissions());
out('after a second call', { loads });`,
      },
    ],
    nest: 'A request-scoped provider does the same (`Scope.REQUEST`), at the price of building its whole chain of providers again for every request.',
  },
  {
    id: 'across',
    label: 'Across services',
    summary:
      'A field marked `propagate` (the language, a tenant) travels to the services the call reaches, in the `baggage` header that clients of leyyo write on their own. Personal data never travels. On the other side the values are a suggestion: read only from a trusted kind of call, and a local set replaces them, even of a `setOnce` field.',
    examples: [
      {
        id: 'asl-across',
        title: 'The headers of an outgoing call, read on the other side',
        intro:
          'Clients of leyyo (`HttpClient`, brokers, gRPC) call `propagation.toHeaders`; a server calls `fromInbound` as a call starts.',
        kind: 'run',
        code: `import { asl, defineAslRules, propagation } from '@leyyo/core';

const shop = defineAslRules<{ locale: string; tenant: string; userId: string }>(
  'velo.shop.TravelContext',
  {
    locale: { type: 'leyyo.core.PlainText', propagate: true },
    tenant: { type: 'leyyo.core.PlainText', propagate: true, setOnce: true },
    userId: { type: 'leyyo.core.PlainText', pii: true },
  },
);

const headers: Record<string, string> = {};
asl.run('http', () => {
  shop.setAll({ locale: 'tr', tenant: 'izmir', userId: 'u-emma-clark' });
  propagation.toHeaders(headers);
});
out('the outgoing headers', headers);

asl.run('http', () => {
  propagation.fromInbound(headers, { trusted: false });
  out('from an untrusted caller', { locale: shop.locale ?? null, tenant: shop.tenant ?? null });
});
asl.run('http', () => {
  propagation.fromInbound(headers, { trusted: true });
  shop.set('tenant', 'berlin');
  out('from a trusted caller, then set here', { locale: shop.locale, tenant: shop.tenant });
});`,
      },
    ],
    nest: 'nestjs-cls stays in the process; carrying a value to another service means writing it into the request by hand (or through OpenTelemetry baggage), and reading it back on the other side.',
  },
];
