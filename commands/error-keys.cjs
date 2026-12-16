'use strict';

/**
 * The keys of every `DeveloperError` and `DeveloperWarning` of leyyo, for the pages at
 * `/e-<key>/` (site-10) and the address the errors print (common-229): read statically from the
 * sources of every repository with the TypeScript parser, without running or building anything.
 *
 *   node commands/error-keys.cjs           writes src/data/error-keys.generated.json
 *   node commands/error-keys.cjs --check   exits 1 when the file is out of date
 *   node commands/error-keys.cjs --skipped lists the calls whose key is not a literal
 *
 * A key is the first argument of `new DeveloperError(...)`, `new DeveloperWarning(...)`,
 * `new LateSetupError(...)`, `setupError(...)` or `developerWarnings.warn(...)`, or of any call
 * whose first argument is a dotted key and whose params name a `hint` or a `fix`. The message,
 * hint and fix are kept as written, `${...}` shown as `{...}`. The tests that show a key are the
 * tests of the catalog (`src/data/tests.generated.json`, run `tests:generate` first) whose body
 * names the key; the mistakes are the `d` lines that name one of those tests. A problem object kept
 * for later (`{ key, code, message, params: { hint, fix } }`) counts too: `key` a warning, `code` an
 * error.
 */

const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const removed = require('./removed.cjs');

const SITE = path.resolve(__dirname, '..');
const LEYYO = path.resolve(SITE, '..');
const OUT = path.join(SITE, 'src', 'data', 'error-keys.generated.json');
const TESTS = path.join(SITE, 'src', 'data', 'tests.generated.json');
const MISTAKES = path.join(SITE, 'src', 'data', 'mistakes.generated.json');
const SKIP = new Set(['node_modules', 'dist', 'coverage', '.git', '_backup', 'site', 'legacy-mono-old', 'test', 'commands']);
const KEY = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
const ERROR_NEW = new Set(['DeveloperError', 'LateSetupError']);
const EXAMPLE_LINES = 30;

/** The `.ts` sources of a repository, never its tests. */
function sourcesOf(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) sourcesOf(full, out);
    else if (e.name.endsWith('.ts') && !e.name.endsWith('.d.ts') && !/\.(test|spec)\.ts$/.test(e.name)) out.push(full);
  }
  return out;
}

const privateCache = new Map();
/**
 * Whether a file belongs to a private package (`"private": true` in its nearest package.json: an
 * application, an example), which is never published, so its keys are not listed (the user,
 * 2026-12-16). A monorepo root is private too, but its sources live in its workspaces.
 */
function isPrivateFile(file) {
  let dir = path.dirname(file);
  while (dir.startsWith(LEYYO) && dir !== LEYYO) {
    if (privateCache.has(dir)) return privateCache.get(dir);
    const json = path.join(dir, 'package.json');
    if (fs.existsSync(json)) {
      const found = JSON.parse(fs.readFileSync(json, 'utf8')).private === true;
      privateCache.set(dir, found);
      return found;
    }
    dir = path.dirname(dir);
  }
  return false;
}

const packageCache = new Map();
/** The `@leyyo/*` package a file belongs to: its nearest package.json. */
function packageOf(file) {
  let dir = path.dirname(file);
  while (dir.startsWith(LEYYO) && dir !== LEYYO) {
    if (packageCache.has(dir)) return packageCache.get(dir);
    const json = path.join(dir, 'package.json');
    if (fs.existsSync(json)) {
      const name = JSON.parse(fs.readFileSync(json, 'utf8')).name;
      const found = typeof name === 'string' && name.startsWith('@leyyo/') ? name : null;
      packageCache.set(dir, found);
      return found;
    }
    dir = path.dirname(dir);
  }
  return null;
}

/** A placeholder for an expression of a template: its plain words. */
function placeholderOf(node, source) {
  if (ts.isConditionalExpression(node)) {
    const a = textOf(node.whenTrue, source);
    const b = textOf(node.whenFalse, source);
    if (a !== null && b !== null) return a === '' || b === '' ? `{${a || b}}` : `{${a}|${b}}`;
  }
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'String' && node.arguments[0] !== undefined) {
    return placeholderOf(node.arguments[0], source);
  }
  const text = node.getText(source).replace(/^this\./, '').replace(/\s+/g, ' ');
  return `{${text.length > 40 ? '…' : text}}`;
}

/** The text of a string, a template or a `+` of them; null for anything else. */
function textOf(node, source) {
  if (node === undefined) return null;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    let out = node.head.text;
    for (const span of node.templateSpans) out += placeholderOf(span.expression, source) + span.literal.text;
    return out;
  }
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const a = textOf(node.left, source);
    const b = textOf(node.right, source);
    return a === null || b === null ? null : a + b;
  }
  if (ts.isParenthesizedExpression(node)) return textOf(node.expression, source);
  if (ts.isConditionalExpression(node)) {
    const a = textOf(node.whenTrue, source);
    const b = textOf(node.whenFalse, source);
    return a === null || b === null ? null : `${a} | ${b}`;
  }
  return null;
}

/** The `hint` and `fix` of an object literal of params. */
function paramsOf(node, source) {
  const out = { hint: null, fix: null };
  if (node === undefined || !ts.isObjectLiteralExpression(node)) return out;
  for (const p of node.properties) {
    if (!ts.isPropertyAssignment(p) || p.name === undefined) continue;
    const name = p.name.getText(source);
    if (name === 'hint' || name === 'fix') out[name] = textOf(p.initializer, source);
  }
  return out;
}

const hasHintOrFix = (node, source) =>
  node !== undefined &&
  ts.isObjectLiteralExpression(node) &&
  node.properties.some((p) => ts.isPropertyAssignment(p) && ['hint', 'fix'].includes(p.name.getText(source)));

/**
 * The string a key names: the node itself, or the literal of a `const` of the function around the
 * call that holds it (`const key = 'leyyo.graphql.resolver.unsecured'`).
 */
function literalOf(node, call) {
  if (node === undefined || !ts.isIdentifier(node)) return node;
  for (let n = call.parent; n !== undefined; n = n.parent) {
    if (!ts.isBlock(n) && !ts.isSourceFile(n)) continue;
    for (const statement of n.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const d of statement.declarationList.declarations) {
        if (ts.isIdentifier(d.name) && d.name.text === node.text && d.initializer !== undefined && ts.isStringLiteral(d.initializer)) {
          return d.initializer;
        }
      }
    }
  }
  return node;
}

/** The `$code` of an object literal of params (`DeveloperError.from`), or undefined. */
function codeOf(node, source) {
  if (node === undefined || !ts.isObjectLiteralExpression(node)) return undefined;
  const p = node.properties.find((x) => ts.isPropertyAssignment(x) && x.name.getText(source) === '$code');
  return p?.initializer;
}

/**
 * Whether a key is a parameter of the function around the call, or a field of one
 * (`key`, `problem.key`): a helper that passes on the key its caller gave.
 */
function isParameterKey(keyNode, call) {
  if (keyNode === undefined) return false;
  let root = keyNode;
  while (ts.isPropertyAccessExpression(root)) root = root.expression;
  if (!ts.isIdentifier(root)) return false;
  for (let n = call.parent; n !== undefined; n = n.parent) {
    if (ts.isFunctionLike(n)) {
      if (n.parameters.some((p) => ts.isIdentifier(p.name) && p.name.text === root.text)) return true;
    }
  }
  return false;
}

/** The kind of a call that makes a developer error or warning, or null. */
function kindOf(node, source) {
  const args = node.arguments ?? [];
  if (ts.isNewExpression(node) && ts.isIdentifier(node.expression)) {
    if (ERROR_NEW.has(node.expression.text)) return 'error';
    if (node.expression.text === 'DeveloperWarning') return 'warning';
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression.getText(source);
    if (callee === 'setupError') return 'error';
    // DeveloperError.from(cause, message, { $code, hint, fix }): the key is the $code of its params
    if (callee === 'DeveloperError.from') return 'error';
    if (callee === 'developerWarnings.warn') return 'warning';
    if (args[0] !== undefined && ts.isStringLiteral(args[0]) && KEY.test(args[0].text) && args.slice(1).some((a) => hasHintOrFix(a, source))) {
      return /warn/i.test(callee) ? 'warning' : 'error';
    }
  }
  return null;
}

function scan() {
  const sites = [];
  const skipped = [];
  for (const repo of fs.readdirSync(LEYYO).sort()) {
    const root = path.join(LEYYO, repo);
    if (SKIP.has(repo) || repo.startsWith('.') || !fs.statSync(root).isDirectory() || !fs.existsSync(path.join(root, 'package.json'))) continue;
    for (const file of sourcesOf(root).sort()) {
      if (isPrivateFile(file)) continue;
      const text = fs.readFileSync(file, 'utf8');
      if (!/Developer(Error|Warning)|setupError|developerWarnings|hint|fix/.test(text)) continue;
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
      const visit = (node) => {
        if (ts.isNewExpression(node) || ts.isCallExpression(node)) {
          const kind = kindOf(node, source);
          if (kind !== null) {
            const args = node.arguments ?? [];
            const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
            const rel = path.relative(root, file).split(path.sep).join('/');
            const isFrom = ts.isCallExpression(node) && node.expression.getText(source) === 'DeveloperError.from';
            const keyNode = literalOf(isFrom ? codeOf(args[2], source) : args[0], node);
            const key = keyNode !== undefined && ts.isStringLiteral(keyNode) ? keyNode.text : null;
            if (key === null || !KEY.test(key)) {
              // a key a helper takes from its caller is the caller's: its literal is read there
              if (!isParameterKey(keyNode, node)) skipped.push(`${repo}/${rel}:${line}: ${keyNode?.getText(source) ?? '(no key)'}`);
            } else if (isFrom) {
              sites.push({ key, kind, message: args[1] === undefined ? null : textOf(args[1], source), ...paramsOf(args[2], source), package: packageOf(file), repo, file: rel, line });
            } else {
              const second = args[1];
              const message = second === undefined ? null : textOf(second, source);
              const params = paramsOf(message === null ? second : args[2], source);
              sites.push({ key, kind, message, ...params, package: packageOf(file), repo, file: rel, line });
            }
          }
        }
        if (ts.isObjectLiteralExpression(node)) {
          // A problem kept for later (`{ key, code, message, params: { hint, fix } }`): its `key` is
          // the warning's, its `code` the error's of the same mistake.
          const prop = (name) =>
            node.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(source) === name);
          const nested = prop('params');
          const params = paramsOf(nested === undefined ? node : nested.initializer, source);
          const message = prop('message');
          if ((params.hint !== null || params.fix !== null) && message !== undefined) {
            const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
            const rel = path.relative(root, file).split(path.sep).join('/');
            for (const [name, kind] of [['key', 'warning'], ['code', 'error']]) {
              const p = prop(name);
              if (p === undefined || !ts.isStringLiteral(p.initializer) || !KEY.test(p.initializer.text)) continue;
              sites.push({ key: p.initializer.text, kind, message: textOf(message.initializer, source), ...params, package: packageOf(file), repo, file: rel, line });
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
  }
  return { sites, skipped };
}

/** The tests whose body names a key, with the first lines of the body as an example. */
function testsByKey(keys) {
  if (!fs.existsSync(TESTS)) return new Map();
  const catalog = JSON.parse(fs.readFileSync(TESTS, 'utf8'));
  const byFile = new Map();
  for (const p of catalog.packages) {
    for (const t of p.tests) {
      const file = path.join(LEYYO, p.repo, t.file);
      if (!byFile.has(file)) byFile.set(file, []);
      byFile.get(file).push({ ...t, package: p.name, repo: p.repo });
    }
  }
  const found = new Map(keys.map((k) => [k, []]));
  const pattern = new RegExp(`['"\`](${keys.map((k) => k.replace(/[.]/g, '\\.')).join('|')})['"\`]`, 'g');
  for (const [file, tests] of byFile) {
    if (!fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    const sorted = [...tests].sort((a, b) => a.line - b.line);
    sorted.forEach((t, i) => {
      const end = i + 1 < sorted.length ? sorted[i + 1].line - 1 : Math.min(lines.length, t.line + 80);
      const body = lines.slice(t.line - 1, end);
      const named = new Set([...body.join('\n').matchAll(pattern)].map((m) => m[1]));
      for (const key of named) {
        const trimmed = body.slice(0, EXAMPLE_LINES);
        while (trimmed.length > 0 && trimmed[trimmed.length - 1].trim() === '') trimmed.pop();
        const indent = Math.min(...trimmed.filter((l) => l.trim() !== '').map((l) => /^\s*/.exec(l)[0].length));
        found.get(key).push({
          id: t.id,
          name: t.name,
          package: t.package,
          repo: t.repo,
          file: t.file,
          line: t.line,
          example: trimmed.map((l) => l.slice(indent)).join('\n') + (body.length > EXAMPLE_LINES ? '\n// …' : ''),
        });
      }
    });
  }
  return found;
}

function main() {
  const isCheck = process.argv.includes('--check');
  const { sites, skipped } = scan();
  if (process.argv.includes('--skipped')) {
    for (const s of skipped) console.log(s);
    return;
  }
  const keys = [...new Set(sites.map((s) => s.key))].sort();
  const tests = testsByKey(keys);
  const mistakes = fs.existsSync(MISTAKES) ? JSON.parse(fs.readFileSync(MISTAKES, 'utf8')).mistakes : [];
  const entries = keys.map((key) => {
    const own = sites.filter((s) => s.key === key);
    const first = own.find((s) => s.message !== null && (s.hint !== null || s.fix !== null)) ?? own.find((s) => s.message !== null) ?? own[0];
    const keyTests = tests.get(key) ?? [];
    const ids = new Set(keyTests.map((t) => t.id));
    const lines = mistakes
      .filter((m) => m.tests.some((t) => ids.has(t.id)))
      .map((m) => ({ repo: m.repo, title: m.title, id: m.id, text: m.text }));
    return {
      key,
      kind: own.some((s) => s.kind === 'error') ? 'error' : 'warning',
      message: first.message,
      hint: first.hint,
      fix: first.fix,
      packages: [...new Set(own.map((s) => s.package).filter((p) => p !== null))],
      sites: own.map(({ repo, file, line, message }) => ({ repo, file, line, message })),
      tests: keyTests.map(({ example, ...t }) => t),
      example: keyTests[0]?.example ?? null,
      mistakes: lines,
    };
  });
  const text = `${JSON.stringify({ keys: entries })}\n`;
  // A key gone since the last run keeps its page (site-28): services on older versions print it.
  const problems = [];
  const ledger = removed.load();
  ledger.errorKeys = removed.track({
    list: ledger.errorKeys,
    before: fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')).keys : [],
    now: entries,
    keyOf: (k) => k.key,
    packageOf: (k) => k.packages[0],
    // Moved: one key of now ends with the same words after the first (leyyo.saga.x -> leyyo.flow.saga.x).
    movedTo: (g, now) => {
      const tail = g.key.split('.').slice(1).join('.');
      const same = now.filter((k) => k.key !== g.key && k.key.endsWith(`.${tail}`));
      return same.length === 1 ? same[0].key : undefined;
    },
    versions: removed.packageVersions(),
    gone: removed.gonePackages(process.argv),
    problems,
  });
  if (problems.length === 0) removed.save(ledger, isCheck, problems);
  if (problems.length > 0) {
    for (const p of problems) console.error(p);
    process.exitCode = 1;
    return;
  }
  if (isCheck) {
    const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (old !== text) {
      console.error('src/data/error-keys.generated.json is out of date (npm run error-keys:generate)');
      process.exitCode = 1;
    } else console.log(`${entries.length} keys: up to date`);
    return;
  }
  fs.writeFileSync(OUT, text);
  const withTests = entries.filter((e) => e.tests.length > 0).length;
  const withFix = entries.filter((e) => e.fix !== null).length;
  console.log(
    `${entries.length} keys (${entries.filter((e) => e.kind === 'error').length} errors, ${entries.filter((e) => e.kind === 'warning').length} warnings) from ${sites.length} places; ${withFix} with a fix, ${withTests} shown by a test; ${skipped.length} calls without a literal key (--skipped)`,
  );
}

main();
