'use strict';

/**
 * The samples of the site and the code they come from (leyyo rule prd.9). Run by hand on a
 * developer machine, from the site's folder; the Cloudflare build can't see the other
 * repositories, so it only reads the generated `src/data/samples.generated.json`.
 *
 *   node commands/samples.cjs extract            writes the code of every site sample
 *   node commands/samples.cjs check              reports what does not match; exits 1 on any
 *   node commands/samples.cjs coverage [kind]    the FQNs of the manifests no sample covers
 *
 * A site sample is a `sample: { id: 'cli#1', covers: [...] }` of a declaration file: the files of
 * the cards in `src/data/cards.ts`, and the worked examples of the validator page in
 * `src/data/validators.curated.ts`. Its marker is a comment in a leyyo repository: a line marker
 * above a statement (a test), or a start / end block around a fragment. A block that holds one
 * template literal and nothing else (the output a test expects, `\`...\``) gives the text of the
 * literal, so a box shows the output itself.
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE = path.resolve(__dirname, '..');
const LEYYO = path.resolve(SITE, '..');
/** The files that declare site samples. */
const DECLARATIONS = [
  path.join(SITE, 'src', 'data', 'cards.ts'),
  path.join(SITE, 'src', 'data', 'validators.curated.ts'),
];
const GENERATED = path.join(SITE, 'src', 'data', 'samples.generated.json');

const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  '.git',
  'coverage',
  '_backup',
  '.astro',
  '.claude',
  '.wrangler',
]);
const EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.mjs',
  '.cjs',
  '.astro',
  '.yaml',
  '.yml',
  '.sh',
  '.md',
  '.mdx',
  '.html',
]);
const COMMENT = String.raw`(?:\/\/|#|<!--)`;
const MARKER = new RegExp(
  String.raw`^\s*${COMMENT}\s*leyyo-sample(-start)?:\s*([^\s#]+)#(\d+)\s*(?:-->)?\s*$`,
);
const END = new RegExp(String.raw`^\s*${COMMENT}\s*leyyo-sample-end\b`);

/** The repositories under `~/projects/leyyo`, by their project id (prd.9.2). */
function projects() {
  const map = new Map();
  for (const entry of fs.readdirSync(LEYYO, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
    if (!fs.existsSync(path.join(LEYYO, entry.name, 'package.json'))) continue;
    map.set(entry.name.replace(/-mono$/, ''), entry.name);
  }
  return map;
}

/** Every file of a repository that may hold a marker. */
function* files(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full);
    else if (EXTENSIONS.has(path.extname(entry.name))) yield full;
  }
}

/** Removes the indentation the lines share and the empty lines at both ends. */
function dedent(lines) {
  while (lines.length > 0 && lines[0].trim() === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop();
  const indents = lines.filter((l) => l.trim() !== '').map((l) => l.match(/^\s*/)[0].length);
  const cut = indents.length > 0 ? Math.min(...indents) : 0;
  return lines.map((l) => l.slice(cut).trimEnd()).join('\n');
}

/**
 * The text of a block that is one template literal and nothing else (`\`...\`` or `\`...\`;`),
 * as it is: the output a test expects. Any other block is returned unchanged.
 */
function unwrap(code) {
  const m = /^\s*`([\s\S]*)`;?$/.exec(code);
  if (!m || m[1].includes('`') || m[1].includes('${')) return code;
  return m[1];
}

/** The statement below a line marker: up to the line where its brackets close again. */
function statement(lines, from) {
  let depth = 0;
  let isOpened = false;
  for (let index = from; index < lines.length; index++) {
    for (const ch of lines[index]) {
      if ('({['.includes(ch)) {
        depth++;
        isOpened = true;
      } else if (')}]'.includes(ch)) depth--;
    }
    if (!isOpened || depth <= 0) return { code: dedent(lines.slice(from, index + 1)), end: index };
  }
  return undefined;
}

/** Every marker of every repository, with the code it marks. */
function markers(known) {
  const found = [];
  const problems = [];
  for (const [project, folder] of known) {
    for (const file of files(path.join(LEYYO, folder))) {
      const text = fs.readFileSync(file, 'utf8');
      if (!text.includes('leyyo-sample')) continue;
      const lines = text.split(/\r?\n/);
      const where = (index) => `${path.relative(LEYYO, file)}:${index + 1}`;
      for (let index = 0; index < lines.length; index++) {
        const m = MARKER.exec(lines[index]);
        if (!m) continue;
        const id = `${m[2]}#${m[3]}`;
        if (m[2] !== project) {
          problems.push(`${where(index)}: marker ${id} names "${m[2]}"; this repository is "${project}"`);
        }
        let code;
        if (m[1]) {
          const end = lines.findIndex((l, i) => i > index && END.test(l));
          if (end < 0) {
            problems.push(`${where(index)}: ${id} has no leyyo-sample-end`);
            continue;
          }
          code = unwrap(dedent(lines.slice(index + 1, end)));
        } else {
          code = statement(lines, index + 1)?.code;
          if (code === undefined) {
            problems.push(`${where(index)}: ${id} marks no statement`);
            continue;
          }
        }
        found.push({ id, source: path.relative(LEYYO, file), line: index + 1, code });
      }
    }
  }
  return { found, problems };
}

/** The samples of the site: `sample: { id: '...', covers: [...] }` of the declaration files. */
function siteSamples() {
  const list = [];
  const re = /sample:\s*\{\s*id:\s*'([^']+)',\s*covers:\s*\[([^\]]*)\]/g;
  for (const file of DECLARATIONS) {
    const text = fs.readFileSync(file, 'utf8');
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const covers = [...m[2].matchAll(/'([^']+)'/g)].map((c) => c[1]);
      list.push({ id: m[1], covers });
    }
  }
  return list;
}

function readGenerated() {
  return fs.existsSync(GENERATED) ? JSON.parse(fs.readFileSync(GENERATED, 'utf8')) : {};
}

function extract() {
  const known = projects();
  const { found, problems } = markers(known);
  const out = {};
  for (const sample of siteSamples()) {
    const hits = found.filter((f) => f.id === sample.id);
    if (hits.length !== 1) {
      problems.push(`${sample.id}: ${hits.length} markers (one is needed)`);
      continue;
    }
    out[sample.id] = { source: hits[0].source, code: hits[0].code };
  }
  if (problems.length > 0) return fail(problems);
  const sorted = Object.fromEntries(Object.keys(out).sort().map((k) => [k, out[k]]));
  fs.writeFileSync(GENERATED, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`extracted ${Object.keys(sorted).length} samples into ${path.relative(SITE, GENERATED)}`);
}

function check() {
  const known = projects();
  const { found, problems } = markers(known);
  const site = siteSamples();
  const generated = readGenerated();
  const ids = new Set();
  for (const sample of site) {
    if (ids.has(sample.id)) problems.push(`${sample.id}: used by more than one site sample`);
    ids.add(sample.id);
    const project = sample.id.split('#')[0];
    if (!known.has(project)) problems.push(`${sample.id}: no repository is "${project}"`);
    const hits = found.filter((f) => f.id === sample.id);
    if (hits.length === 0) problems.push(`${sample.id}: no marker in the repositories`);
    if (hits.length > 1) {
      problems.push(`${sample.id}: ${hits.length} markers (${hits.map((h) => `${h.source}:${h.line}`).join(', ')})`);
    }
    const code = generated[sample.id]?.code;
    if (code === undefined) problems.push(`${sample.id}: not extracted (npm run samples:extract)`);
    else if (hits.length === 1 && hits[0].code !== code) {
      problems.push(`${sample.id}: the site's code differs from ${hits[0].source}:${hits[0].line} (npm run samples:extract)`);
    }
  }
  for (const marker of found) {
    if (!ids.has(marker.id)) {
      problems.push(`${marker.id}: marker at ${marker.source}:${marker.line} has no site sample`);
    }
  }
  for (const id of Object.keys(generated)) {
    if (!ids.has(id)) problems.push(`${id}: extracted, but no site sample uses it (npm run samples:extract)`);
  }
  if (problems.length > 0) return fail(problems);
  console.log(`${site.length} samples, ${found.length} markers: all match`);
}

function coverage(kind) {
  const covered = new Set(siteSamples().flatMap((s) => s.covers));
  const byKind = new Map();
  const all = new Set();
  for (const folder of projects().values()) {
    const root = path.join(LEYYO, folder);
    const manifests = [path.join(root, 'dist', 'leyyo.manifest.json')];
    const workspaces = path.join(root, 'workspaces');
    if (fs.existsSync(workspaces)) {
      for (const w of fs.readdirSync(workspaces)) {
        manifests.push(path.join(workspaces, w, 'dist', 'leyyo.manifest.json'));
      }
    }
    for (const file of manifests.filter((f) => fs.existsSync(f))) {
      for (const e of JSON.parse(fs.readFileSync(file, 'utf8')).entries ?? []) {
        if (!e.isExported || !e.fqn) continue;
        all.add(e.fqn);
        if (!byKind.has(e.kind)) byKind.set(e.kind, new Set());
        byKind.get(e.kind).add(e.fqn);
      }
    }
  }
  const kinds = kind ? [kind] : [...byKind.keys()].sort();
  for (const k of kinds) {
    const fqns = [...(byKind.get(k) ?? [])].sort();
    const missing = fqns.filter((f) => !covered.has(f));
    console.log(`${k}: ${fqns.length} public, ${fqns.length - missing.length} covered, ${missing.length} without a sample`);
    if (kind) for (const f of missing) console.log(`  ${f}`);
  }
  const bare = siteSamples().filter((s) => s.covers.length === 0).map((s) => s.id);
  if (bare.length > 0) console.log(`samples whose code has no FQN of a manifest: ${bare.join(', ')}`);
  const unknown = [...covered].filter((f) => !all.has(f)).sort();
  if (unknown.length > 0) {
    console.log(`covers naming no FQN of a built manifest: ${unknown.join(', ')}`);
  }
}

function fail(problems) {
  for (const p of problems) console.error(p);
  console.error(`${problems.length} problem(s)`);
  process.exitCode = 1;
}

const [mode, arg] = process.argv.slice(2);
if (mode === 'extract') extract();
else if (mode === 'check') check();
else if (mode === 'coverage') coverage(arg);
else {
  console.error('usage: node commands/samples.cjs extract | check | coverage [kind]');
  process.exitCode = 1;
}
