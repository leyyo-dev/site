'use strict';

/**
 * Writes `src/data/of-functions.generated.json`, the data of `/of-functions/`: every function and
 * method a leyyo package exports whose name is `of`, ends in `Of` or has `Of` before another word
 * (`fieldsOf`, `MultipleError.of`, `classOfNode`). The names look alike and are easy to confuse,
 * so the page lists them side by side.
 *
 * Read from the sources with the TypeScript checker, never from a list kept by hand: for each
 * entry point of a package (the `@leyyo/source` file of every `exports` subpath) its exported
 * names are walked:
 *
 * - a function, or a constant that is one: listed by its name;
 * - a constant that is an instance (`fieldAccess`): its methods, as `fieldAccess.rulesOf`;
 * - a class: its static methods (`MultipleError.of`) and its public methods (`HttpRouter#x`);
 * - an interface: its methods, unless an exported instance listed them already.
 *
 * Only what the package declares itself is listed (a name re-exported from another package
 * belongs to that package). The signature is the checker's; the text is the first sentence of
 * the JSDoc, as it is written. Nothing is added by hand.
 *
 *   node commands/of-functions.cjs            writes the file
 *   node commands/of-functions.cjs --check    exits 1 when the file is out of date
 */

const fs = require('node:fs');
const path = require('node:path');
const { SITE, publicWorkspaces, writeOrCheck } = require('./catalog.cjs');

const ts = require(path.join(SITE, 'node_modules', 'typescript'));
const OUT = path.join(SITE, 'src', 'data', 'of-functions.generated.json');
const NAME = /^of$|Of$|Of[A-Z]/;
const LEYYO = path.join(SITE, '..');

/** The source entry points of a package: `[subpath, file]`. */
function entriesOf(folder) {
  const pkg = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
  const out = [];
  const exportsMap = pkg.exports;
  if (exportsMap !== null && typeof exportsMap === 'object') {
    for (const [subpath, target] of Object.entries(exportsMap)) {
      const source = target !== null && typeof target === 'object' ? target['@leyyo/source'] : undefined;
      if (typeof source !== 'string') continue;
      const file = path.join(folder, source);
      if (fs.existsSync(file)) out.push([subpath, file]);
    }
  }
  if (out.length === 0) {
    const file = path.join(folder, 'src', 'index.ts');
    if (fs.existsSync(file)) out.push(['.', file]);
  }
  return out;
}

/** The first sentence of a symbol's JSDoc, on one line. */
function docOf(symbol, checker) {
  const text = ts
    .displayPartsToString(symbol.getDocumentationComment(checker))
    .replace(/\s+/g, ' ')
    .trim();
  if (text === '') return undefined;
  const end = text.search(/[.:;](\s|$)/);
  return end === -1 ? text : text.slice(0, end + 1).replace(/[:;]$/, '.');
}

function main(isCheck) {
  const byRepo = new Map();
  for (const [pkg, folder] of publicWorkspaces()) {
    const repo = path.relative(LEYYO, folder).split(path.sep)[0];
    byRepo.set(repo, [...(byRepo.get(repo) ?? []), [pkg, folder]]);
  }
  const rows = [];
  for (const [repo, packages] of [...byRepo].sort((a, b) => a[0].localeCompare(b[0]))) {
    const entries = packages.flatMap(([pkg, folder]) =>
      entriesOf(folder).map(([subpath, file]) => ({ pkg, folder, subpath, file })),
    );
    if (entries.length === 0) continue;
    const program = ts.createProgram(
      entries.map((e) => e.file),
      {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.NodeNext,
        moduleResolution: ts.ModuleResolutionKind.NodeNext,
        allowImportingTsExtensions: true,
        noEmit: true,
        skipLibCheck: true,
        strict: true,
        experimentalDecorators: false,
      },
    );
    const checker = program.getTypeChecker();
    const FLAGS = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.WriteArrowStyleSignature;
    for (const entry of entries) {
      const source = program.getSourceFile(entry.file);
      const module = source === undefined ? undefined : checker.getSymbolAtLocation(source);
      if (module === undefined) continue;
      const seen = new Set();
      const covered = new Set();
      const own = (declaration) =>
        declaration.getSourceFile().fileName.startsWith(path.join(entry.folder, 'src') + path.sep);
      const push = (call, symbol, type, declaration) => {
        const signatures = type.getCallSignatures();
        if (signatures.length === 0 || seen.has(call)) return;
        seen.add(call);
        const file = declaration.getSourceFile();
        rows.push({
          name: call.replace(/^.*[.#]/, ''),
          call,
          package: entry.pkg + (entry.subpath === '.' ? '' : entry.subpath.slice(1)),
          repo,
          signature: signatures
            .map((s) => checker.signatureToString(s, declaration, FLAGS))
            .join(' | '),
          doc: docOf(symbol, checker),
          file: path.relative(path.join(LEYYO, repo), file.fileName),
          line: file.getLineAndCharacterOfPosition(declaration.getStart()).line + 1,
        });
      };
      /** The matching members of a type, as `owner<sep>member`. */
      const members = (owner, sep, type, at) => {
        for (const member of type.getProperties()) {
          const declaration = member.declarations?.[0];
          if (declaration === undefined || !NAME.test(member.name) || member.name.startsWith('_')) continue;
          const modifiers = ts.getCombinedModifierFlags(declaration);
          if (modifiers & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected)) continue;
          if (!own(declaration)) continue;
          covered.add(declaration);
          push(`${owner}${sep}${member.name}`, member, checker.getTypeOfSymbolAtLocation(member, at), declaration);
        }
      };
      const exported = checker.getExportsOfModule(module).map((s) => ({
        name: s.name,
        symbol: s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s,
      }));
      // Instances and functions first, so an interface an instance covers is not listed again.
      for (const { name, symbol } of exported) {
        const declaration = symbol.declarations?.[0];
        if (declaration === undefined || !own(declaration)) continue;
        if (symbol.flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Variable)) {
          const type = checker.getTypeOfSymbolAtLocation(symbol, declaration);
          if (type.getCallSignatures().length > 0) {
            if (NAME.test(name)) push(name, symbol, type, declaration);
          } else if (symbol.flags & ts.SymbolFlags.Variable) {
            members(name, '.', type, declaration);
          }
        }
      }
      for (const { name, symbol } of exported) {
        const declaration = symbol.declarations?.[0];
        if (declaration === undefined || !own(declaration)) continue;
        if (symbol.flags & ts.SymbolFlags.Class) {
          members(name, '.', checker.getTypeOfSymbolAtLocation(symbol, declaration), declaration);
          members(name, '#', checker.getDeclaredTypeOfSymbol(symbol), declaration);
        } else if (symbol.flags & ts.SymbolFlags.Interface) {
          const type = checker.getDeclaredTypeOfSymbol(symbol);
          const fresh = type
            .getProperties()
            .some((m) => NAME.test(m.name) && m.declarations?.[0] !== undefined && !covered.has(m.declarations[0]));
          if (fresh) {
            const before = new Set(covered);
            for (const member of type.getProperties()) {
              const d = member.declarations?.[0];
              if (d === undefined || before.has(d) || !NAME.test(member.name) || !own(d)) continue;
              push(`${name}#${member.name}`, member, checker.getTypeOfSymbolAtLocation(member, declaration), d);
            }
          }
        }
      }
    }
  }
  rows.sort(
    (a, b) =>
      a.name.localeCompare(b.name) || a.package.localeCompare(b.package) || a.call.localeCompare(b.call),
  );
  const packages = new Set(rows.map((r) => r.package));
  const text = `${JSON.stringify({ functions: rows }, null, 2)}\n`;
  if (writeOrCheck(OUT, text, isCheck, 'of-functions:generate') && !isCheck) {
    console.log(
      `wrote ${path.relative(SITE, OUT)}: ${rows.length} functions, ${new Set(rows.map((r) => r.name)).size} names, ${packages.size} packages`,
    );
  }
}

main(process.argv.includes('--check'));
