'use strict';

/**
 * Splits the built site over its hosts, after `astro build` and `commands/llms.cjs`: Cloudflare takes
 * at most 20,000 files per Worker. The entries of `dist` whose name starts with a prefix of
 * `src/data/hosts.json` (the page folders and their Markdown twins) move to the output of their host
 * (`dist-object/`, https://object.leyyo.dev); the rest stays. To move another kind of page (`c-`),
 * add its prefix to the list there: everything below follows from it.
 *
 *   - links from one host to another become absolute, links inside one stay as they are
 *   - canonical addresses, `og:url`, the twins' `Page:` lines and the sitemap name the new host
 *   - `_redirects` of the site gets one splat rule per prefix (301), so old addresses keep working
 *   - every host has its own search index and merges the others', so each search finds every page
 *
 * An address that a page only shows as text (an error as the terminal prints it) is not changed; it
 * keeps working through the redirect.
 *
 *   node commands/split.cjs   (run by `npm run build`)
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE = path.resolve(__dirname, '..');
const { main: MAIN, split: SPLIT } = require('../src/data/hosts.json');

/** Cloudflare's limit of files per Worker on the free plan, and where the build starts to warn. */
const MAX_FILES = 20000;
const WARN_FILES = 18000;
/** What every page needs beside itself, copied to each host. */
const SHARED = [
  '_astro',
  '404.html',
  'favicon.ico',
  'favicon.svg',
  'apple-touch-icon.png',
  'kind-hints.js',
  'glossary-hints.js',
  'glossary-hints.json',
];

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const outOf = (host) => path.join(SITE, host.out);
/** The prefixes of a host as a pattern: `(?:e-|o-)`. */
const prefixesRe = (host) => `(?:${host.prefixes.map(escapeRe).join('|')})`;

/** Every file below a folder. */
function filesOf(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name));
}

function edit(file, change) {
  const before = fs.readFileSync(file, 'utf8');
  const after = change(before);
  if (after !== before) fs.writeFileSync(file, after);
}

/** Moves the pages of a host out of `dist` and copies what they share; answers how many moved. */
function move(host) {
  const out = outOf(host);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const names = fs.readdirSync(outOf(MAIN)).filter((n) => host.prefixes.some((p) => n.startsWith(p)));
  for (const prefix of host.prefixes) {
    if (!names.some((n) => n.startsWith(prefix)))
      throw new TypeError(`split: no page ${prefix}* in ${MAIN.out}/: run the whole build (npm run build)`);
  }
  for (const name of names) fs.renameSync(path.join(outOf(MAIN), name), path.join(out, name));
  for (const name of SHARED) fs.cpSync(path.join(outOf(MAIN), name), path.join(out, name), { recursive: true });
  return names.length;
}

/** The host that serves an address of the site: `/e-x/` -> the object host. */
const hostOf = (href) => SPLIT.find((h) => h.prefixes.some((p) => href.startsWith(`/${p}`))) ?? MAIN;

/** Links, canonical addresses and twins of the pages of one host. */
function rewrite(host) {
  const out = outOf(host);
  const missing = new Set();
  const known = new Map();
  const isHere = (href) => {
    const name = decodeURI(href.split(/[?#]/)[0]);
    if (!known.has(name)) known.set(name, name !== '/' && fs.existsSync(path.join(out, name)));
    return known.get(name);
  };
  const linkOf = (href) => {
    const target = hostOf(href);
    // a file every host has (a style, an icon, its own sitemap) stays on the host of the page
    return target === host || (host !== MAIN && target === MAIN && isHere(href)) ? href : `${target.origin}${href}`;
  };
  const absolute = SPLIT.map((h) => ({
    origin: h.origin,
    // `href`, `content` and Markdown links only: an address shown as text stays as it is
    html: new RegExp(`((?:href|content)=")${escapeRe(MAIN.origin)}(?=/${prefixesRe(h)})`, 'g'),
    md: new RegExp(`(\\]\\(|^Page: |^The whole page: )${escapeRe(MAIN.origin)}(?=/${prefixesRe(h)})`, 'gm'),
  }));
  for (const file of filesOf(out)) {
    if (file.endsWith('.html')) {
      edit(file, (text) => {
        let html = text.replace(/(\shref=")(\/(?!\/)[^"]*)"/g, (_all, start, href) => `${start}${linkOf(href)}"`);
        for (const { origin, html: re } of absolute) html = html.replace(re, `$1${origin}`);
        if (host !== MAIN) for (const [, src] of html.matchAll(/\ssrc="(\/(?!\/)[^"]*)"/g)) if (!isHere(src)) missing.add(src);
        return html;
      });
    } else if (/\.(md|txt)$/.test(file)) {
      edit(file, (text) => absolute.reduce((md, { origin, md: re }) => md.replace(re, `$1${origin}`), text));
    }
  }
  if (missing.size > 0) throw new TypeError(`split: ${host.out}/ lacks ${[...missing].join(', ')}: add it to SHARED`);
}

/** Moves the addresses of a host from the sitemap of the site to one of its own. */
function sitemap(host) {
  const file = path.join(outOf(MAIN), 'sitemap-0.xml');
  const re = new RegExp(`<url><loc>${escapeRe(MAIN.origin)}(/${prefixesRe(host)}.*?)</url>`, 'g');
  const text = fs.readFileSync(file, 'utf8');
  const urls = [...text.matchAll(re)].map((m) => `<url><loc>${host.origin}${m[1]}</url>`);
  const head = text.slice(0, text.indexOf('<url>'));
  fs.writeFileSync(path.join(outOf(host), 'sitemap-0.xml'), `${head}${urls.join('')}</urlset>`);
  fs.writeFileSync(file, text.replace(re, ''));
  const index = fs.readFileSync(path.join(outOf(MAIN), 'sitemap-index.xml'), 'utf8');
  if (index.includes('sitemap-1.xml')) throw new TypeError('split: the sitemap has a second file: split it too');
  fs.writeFileSync(path.join(outOf(host), 'sitemap-index.xml'), index.replaceAll(MAIN.origin, host.origin));
}

/** `_redirects`, `_headers` and `robots.txt` of every host. */
function rules() {
  const shared = fs.readFileSync(path.join(outOf(MAIN), '_headers'), 'utf8');
  const robots = fs.readFileSync(path.join(outOf(MAIN), 'robots.txt'), 'utf8');
  for (const host of [MAIN, ...SPLIT]) {
    // The index of this host is read by the search of the others. The index holds only public pages.
    const cors = '\n# The search of the other hosts of the site reads this index too (commands/split.cjs).\n/pagefind/*\n  Access-Control-Allow-Origin: *\n';
    fs.writeFileSync(path.join(outOf(host), '_headers'), `${shared.trimEnd()}\n${cors}`);
    if (host === MAIN) continue;
    fs.writeFileSync(path.join(outOf(host), 'robots.txt'), robots.replace(`Sitemap: ${MAIN.origin}`, `Sitemap: ${host.origin}`));
    fs.writeFileSync(
      path.join(outOf(host), '_redirects'),
      `/ ${MAIN.origin}/ 302\n/llms.txt ${MAIN.origin}/llms.txt 302\n/sitemap.xml /sitemap-index.xml 301\n`,
    );
    fs.appendFileSync(
      path.join(outOf(MAIN), '_redirects'),
      `# Pages that moved to ${host.origin}, one splat rule per prefix (commands/split.cjs).\n${host.prefixes
        .map((p) => `/${p}* ${host.origin}/${p}:splat 301\n`)
        .join('')}`,
    );
  }
}

/**
 * The search box merges the indexes of the other hosts: the built script names the split hosts
 * (`pagefind.mergeIndex` of astro.config.mjs), so on a split host its own address becomes the site's.
 */
function searchConfig(host) {
  let found = 0;
  for (const file of filesOf(path.join(outOf(host), '_astro'))) {
    if (!file.endsWith('.js')) continue;
    edit(file, (text) => {
      if (!text.includes(`${host.origin}/pagefind/`)) return text;
      found += 1;
      // The same order of finds on every host: the site weighs its other hosts less, so on such a
      // host the pages of the site weigh as many times more.
      const weight = /indexWeight:\s*(0?\.\d+)/;
      if (!weight.test(text)) throw new TypeError(`split: no indexWeight in ${path.basename(file)}`);
      return text
        .replaceAll(host.origin, MAIN.origin)
        .replace(weight, (_all, w) => `indexWeight:${1 / Number(w)}`);
    });
  }
  if (found !== 1) throw new TypeError(`split: ${found} scripts of ${host.out}/ name the index of ${host.origin}, not one`);
}

/** One search index per host, over its own pages. */
async function index() {
  const pagefind = await import('pagefind');
  const must = (answer) => {
    if (answer.errors.length > 0) throw new TypeError(`split: pagefind: ${answer.errors.join('; ')}`);
    return answer;
  };
  const counts = await Promise.all(
    [MAIN, ...SPLIT].map(async (host) => {
      const bundle = path.join(outOf(host), 'pagefind');
      fs.rmSync(bundle, { recursive: true, force: true });
      const { index: created } = must(await pagefind.createIndex());
      must(await created.addDirectory({ path: outOf(host) }));
      must(await created.writeFiles({ outputPath: bundle }));
      return filesOf(path.join(bundle, 'fragment')).length;
    }),
  );
  await pagefind.close();
  return counts;
}

async function main() {
  const moved = SPLIT.map(move);
  SPLIT.forEach(sitemap);
  rules();
  SPLIT.forEach(searchConfig);
  for (const host of [MAIN, ...SPLIT]) rewrite(host);
  const found = await index();
  [MAIN, ...SPLIT].forEach((host, i) => {
    const count = filesOf(outOf(host)).length;
    const what = host === MAIN ? '' : `, ${moved[i - 1]} entries moved`;
    console.log(`split: ${host.out}/ (${host.origin}) ${count} files of ${MAX_FILES}, ${found[i]} pages in its search${what}`);
    if (count > MAX_FILES) {
      console.error(`split: ${host.out}/ is over Cloudflare's limit: move a prefix (src/data/hosts.json)`);
      process.exitCode = 1;
    } else if (count > WARN_FILES) console.warn(`split: ${host.out}/ is near Cloudflare's limit of ${MAX_FILES} files`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
