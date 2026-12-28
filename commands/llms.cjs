'use strict';

/**
 * The docs for AI agents (site-8), written into `dist` after `astro build`:
 *
 *   /<name>.md      the Markdown twin of every page (`/sql/` -> `/sql.md`), its main content
 *   /llms.txt       a definition of leyyo and where the details are (llmstxt.org); the site is not
 *                   a library, so it stays short (y:llm.1.3)
 *   /llms-full.txt  every page in one file, in the order of the sidebar
 *
 * The twins are made from the built pages, so they say what the page says and never drift into a
 * second source. The page of a developer error key has its own twin (`/e-<key>.md`, an endpoint
 * of the site); the index names the list of keys instead of each key. Redirects and the 404 page
 * have no twin. The docs of every published package are served at `/p-<name>.md`
 * (`commands/package-docs.cjs`); `llms-full.txt` leaves them out (2.9 MB together), so an agent
 * reads the package it needs.
 *
 *   node commands/llms.cjs   (run by `npm run build`)
 */

const fs = require('node:fs');
const path = require('node:path');
const TurndownService = require('turndown');
const { gfm } = require('turndown-plugin-gfm');

const SITE = path.resolve(__dirname, '..');
const DIST = path.join(SITE, 'dist');
const HOSTS = require('../src/data/hosts.json');
const ORIGIN = HOSTS.main.origin;
/** The host of a kind of page (`e-`, `o-`), which may be another one (commands/split.cjs). */
const originOf = (prefix) => (HOSTS.split.find((h) => h.prefixes.includes(prefix)) ?? HOSTS.main).origin;

/** The parts of a page that are for the eye or the mouse, never for a reader of text. */
const DROP = [
  'script',
  'style',
  'button:not(.ly-mpkg)', // a package badge of a mistake stays as text
  'input',
  'label',
  'nav.ly-parts',
  '.ly-part-no',
  '.ly-sfilter',
  '.ly-mfilter',
  '.ly-kfilter',
  '.copy',
  '[aria-hidden="true"]',
];

function turndownOf() {
  const t = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });
  t.use(gfm);
  // `remove` takes tag names or a filter, not selectors: a filter that matches the selectors.
  t.remove((node) => node.nodeType === 1 && DROP.some((selector) => node.matches(selector)));
  // A code block of expressive-code: its title, its language and its lines.
  t.addRule('expressive-code', {
    filter: (node) => node.nodeName === 'FIGURE' && /\bframe\b/.test(node.getAttribute('class') ?? ''),
    replacement: (_content, node) => {
      const pre = node.querySelector('pre');
      if (pre === null) return '';
      const lang = pre.getAttribute('data-language') ?? '';
      const lines = [...pre.querySelectorAll('.ec-line')].map((l) => l.textContent.replace(/ /g, ' '));
      const code = (lines.length > 0 ? lines.join('\n') : pre.textContent).replace(/\n+$/, '');
      const title = node.querySelector('.header .title')?.textContent.trim();
      const fence = code.includes('```') ? '````' : '```';
      return `\n\n${title ? `${title}:\n\n` : ''}${fence}${lang === 'plaintext' ? '' : lang}\n${code}\n${fence}\n\n`;
    },
  });
  // Parts of a line that the page sets apart by style: a separator in text.
  const SEPARATED = { 'ly-see-tag': () => '', 'ly-see-about': (c) => ` — ${c}`, 'ly-pr-family': (c) => `${c} `, 'ly-k-tab': (c) => `${c} `, 'sr-only': () => '' };
  t.addRule('separated', {
    filter: (node) => node.nodeName === 'SPAN' && Object.keys(SEPARATED).some((k) => (node.getAttribute('class') ?? '').split(' ').includes(k)),
    replacement: (content, node) => {
      const key = Object.keys(SEPARATED).find((k) => (node.getAttribute('class') ?? '').split(' ').includes(k));
      return SEPARATED[key](content.trim());
    },
  });
  // A table without a header row (a list of names and what they are) is kept as HTML by the GFM
  // plugin, one line of several KB; it becomes a list, a row a line, its cells joined by a dash.
  t.addRule('headless-table', {
    // the parser of turndown answers `querySelector('th')` wrongly here, so the tags are counted
    filter: (node) => node.nodeName === 'TABLE' && node.getElementsByTagName('th').length === 0,
    replacement: (_content, node) => {
      const rows = Array.from(node.getElementsByTagName('tr')).map((tr) =>
        Array.from(tr.childNodes)
          .filter((cell) => cell.nodeName === 'TD')
          .map((cell) => t.turndown(cell.innerHTML).replace(/\s*\n+\s*/g, ' ').trim())
          .filter((c) => c !== '')
          .join(' — '),
      );
      return `\n\n${rows.filter((r) => r !== '').map((r) => `- ${r}`).join('\n')}\n\n`;
    },
  });
  // Links of the site point to the twins, so an agent stays in Markdown.
  t.addRule('site-links', {
    filter: (node) => node.nodeName === 'A' && (node.getAttribute('href') ?? '').startsWith('/'),
    replacement: (content, node) => {
      const href = node.getAttribute('href') ?? '';
      const text = content.trim();
      return text === '' ? '' : `[${text}](${ORIGIN}${twinOf(href)})`;
    },
  });
  return t;
}

/** The address of the twin of a page address: `/sql/#drivers` -> `/sql.md#drivers`. */
function twinOf(href) {
  const [pathPart, hash] = href.split('#');
  if (pathPart === '/' || pathPart === '') return href;
  if (!pathPart.endsWith('/') || pathPart.includes('.')) return href;
  return `${pathPart.replace(/\/$/, '')}.md${hash === undefined ? '' : `#${hash}`}`;
}

/** Every page of `dist`: its address and file, without redirects, the 404 page and the key pages. */
function pagesOf() {
  const pages = [];
  for (const entry of fs.readdirSync(DIST, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('_') || /^[eonc]-/.test(entry.name)) continue;
    const file = path.join(DIST, entry.name, 'index.html');
    if (!fs.existsSync(file)) continue;
    const html = fs.readFileSync(file, 'utf8');
    if (/<meta http-equiv="refresh"/i.test(html)) continue;
    pages.push({ href: `/${entry.name}/`, name: entry.name, html });
  }
  return pages;
}

const decode = (text) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** The title, the description and the Markdown of a page's main content. */
function markdownOf(page, turndown) {
  const title = decode(/<h1 id="_top"[^>]*>([\s\S]*?)<\/h1>/.exec(page.html)?.[1]?.replace(/<[^>]+>/g, '') ?? page.name).trim();
  const description = decode(/<meta name="description" content="([^"]*)"/.exec(page.html)?.[1] ?? '');
  const start = page.html.indexOf('<div class="sl-markdown-content"');
  if (start === -1) return { title, description, body: '' };
  // The content ends where the footer of the page starts.
  const end = page.html.indexOf('<footer', start);
  const content = page.html.slice(start, end === -1 ? undefined : end);
  const body = turndown
    .turndown(content)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title, description, body };
}

/** The sections of the sidebar and their pages, in order, from a built page (the home page has none). */
function sidebarOf() {
  const html = fs.readFileSync(path.join(DIST, 'getting-started', 'index.html'), 'utf8');
  const start = html.indexOf('class="top-level"');
  const nav = html.slice(start, html.indexOf('<main', start));
  const sections = [];
  let current;
  // A top-level group's label is the "large" one; nested groups (the CLI's categories) stay in it.
  const tokens = nav.matchAll(/<span class="large"[^>]*>([\s\S]*?)<\/span>|<a href="([^"]+)"[^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/g);
  for (const m of tokens) {
    if (m[1] !== undefined) {
      current = { label: decode(m[1].replace(/<[^>]+>/g, '').trim()), links: [] };
      sections.push(current);
    } else if (m[2] !== undefined && current !== undefined) {
      current.links.push({ href: m[2], label: decode(m[3].replace(/<[^>]+>/g, '').trim()) });
    }
  }
  return sections;
}

/** The packages whose docs `dist` holds (`/p-<name>.md`), by repository, as the packages page lists them. */
function packagesOf() {
  const listed = JSON.parse(fs.readFileSync(path.join(SITE, 'src/data/packages.generated.json'), 'utf8'));
  return listed.repos
    .map((r) => ({
      repo: r.repo,
      packages: r.packages
        .map((p) => ({ ...p, file: `p-${p.name.replace(/^@leyyo\//, '')}.md` }))
        .filter((p) => fs.existsSync(path.join(DIST, p.file))),
    }))
    .filter((r) => r.packages.length > 0);
}

/**
 * The stores in memory a first service and its tests start on (site-51: agents searched "memory
 * store" through about 30 pages). The names and their pages are chosen here; the package is read
 * from the examples (`src/data/*.curated.ts`), and a page is listed only when its twin shows the name.
 */
const MEMORY_STORES = [
  ['MemoryRecordStore', 'records and entities', ['records', 'entity', 'tutorial-testing']],
  ['DocumentMemory', 'documents', ['document']],
  ['CacheMemory', 'a cache', ['cache', 'test-kit']],
  ['SearchMemory', 'a search index', ['search']],
  ['BucketMemory', 'files', ['bucket']],
  ['BrokerMemory', 'a broker', ['brokers', 'tutorial-testing']],
  ['QueueMemory', 'a job queue', ['queues', 'tutorial-testing']],
  ['PubsubMemory', 'pub/sub', ['pubsub']],
  ['MemoryHttpProvider', 'an HTTP server without a port', ['http-server', 'graphql']],
  ['MemoryHttpClientProvider', 'HTTP calls out', ['webhooks']],
];

function memoryStoresOf() {
  const dataDir = path.join(SITE, 'src', 'data');
  const curated = fs
    .readdirSync(dataDir)
    .filter((f) => f.endsWith('.curated.ts'))
    .map((f) => fs.readFileSync(path.join(dataDir, f), 'utf8'));
  const lines = [];
  for (const [name, what, pages] of MEMORY_STORES) {
    const imp = new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from '(@leyyo/[a-z0-9/-]+)'`);
    const pkg = curated.map((text) => imp.exec(text)?.[1]).find((p) => p !== undefined);
    const shown = pages.filter((page) => {
      const file = path.join(DIST, `${page}.md`);
      return fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(name);
    });
    if (pkg === undefined || shown.length === 0) {
      console.warn(`llms: ${name} has no package in the examples or no page that shows it`);
      continue;
    }
    lines.push(`- ${what}: \`${name}\` of \`${pkg}\`, ${shown.map((page) => `${ORIGIN}/${page}.md`).join(', ')}`);
  }
  return lines;
}

/** Tools that fetch a page for a model cut it at about this many characters. */
const PART_SIZE = 40000;

/**
 * The parts of a long twin (site-51): its body cut at its `##` headings, and a part still too long
 * cut again at its `###` and `####` headings, so each part fits what a tool reads at once. A part is
 * `/<name>.<n>.md`; the twin keeps the whole page and names its parts at the top.
 */
function partsOf(body) {
  const cut = (text, level) => {
    const mark = new RegExp(`^${'#'.repeat(level)} `, 'm');
    const pieces = [];
    let rest = text;
    for (;;) {
      const next = rest.slice(1).search(mark);
      if (next === -1) break;
      pieces.push(rest.slice(0, next + 1));
      rest = rest.slice(next + 1);
    }
    pieces.push(rest);
    // small neighbours go together, so a part is as long as it may be
    const joined = [];
    for (const piece of pieces) {
      const last = joined.at(-1);
      if (last !== undefined && last.length + piece.length <= PART_SIZE - 2000) joined[joined.length - 1] = last + piece;
      else joined.push(piece);
    }
    return joined.flatMap((piece) =>
      piece.length <= PART_SIZE - 2000 ? [piece] : level < 4 ? cut(piece, level + 1) : byLines(piece),
    );
  };
  // A piece with no heading left to cut at (a long table, a long list) is cut between lines; a
  // table cut so starts again with its header row, so each part reads on its own.
  const byLines = (text) => {
    const parts = [];
    let current = '';
    let header;
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      if (line.startsWith('|') && /^\|[\s:|-]+\|$/.test(lines[i + 1] ?? '')) header = `${line}\n${lines[i + 1]}\n`;
      if (!line.startsWith('|')) header = undefined;
      if (current.length + line.length + 1 > PART_SIZE - 2000 && current !== '') {
        parts.push(current);
        current = line.startsWith('|') && header !== undefined && !header.startsWith(line) ? header : '';
      }
      current += `${line}\n`;
    });
    if (current !== '') parts.push(current);
    return parts;
  };
  return cut(body, 2).map((text) => text.trim()).filter((text) => text !== '');
}

/** The headings a part covers, for the list at the top of the twin. */
const headingsOf = (part) =>
  [...part.matchAll(/^#{2,3} (.+)$/gm)]
    .map((m) => m[1].replace(/\\/g, '').replace(/\s+(learn|build|scale|extend)$/, '').trim())
    .slice(0, 6);

function main() {
  const turndown = turndownOf();
  const pages = pagesOf();
  const byHref = new Map();
  for (const page of pages) {
    const md = markdownOf(page, turndown);
    const head = `# ${md.title}\n\n${md.description === '' ? '' : `> ${md.description}\n\n`}Page: ${ORIGIN}${page.href}\n\n`;
    const text = `${head}${md.body}\n`;
    const parts = text.length > PART_SIZE ? partsOf(md.body) : [];
    if (parts.length > 1) {
      const list = parts.map((part, i) => `- [Part ${i + 1}](${ORIGIN}/${page.name}.${i + 1}.md): ${headingsOf(part).join('; ')}`);
      const intro = `This page is long (${Math.round(text.length / 1000)} KB). It is also served in ${parts.length} parts of at most about ${PART_SIZE / 1000} KB, cut at its headings:\n\n${list.join('\n')}\n\n`;
      fs.writeFileSync(path.join(DIST, `${page.name}.md`), `${head}${intro}${md.body}\n`);
      parts.forEach((part, i) =>
        fs.writeFileSync(
          path.join(DIST, `${page.name}.${i + 1}.md`),
          `# ${md.title}, part ${i + 1} of ${parts.length}\n\nThe whole page: ${ORIGIN}/${page.name}.md\n\n${part}\n`,
        ),
      );
    } else fs.writeFileSync(path.join(DIST, `${page.name}.md`), text);
    byHref.set(page.href, { ...md, text, href: page.href });
  }

  // llms-full.txt: every page in the order of the sidebar, then the rest (not the use cases, not the areas of the feature map)
  const listed = new Set();
  const full = [];
  for (const section of sidebarOf()) {
    for (const link of section.links) {
      const page = byHref.get(link.href.split('#')[0]);
      if (page === undefined || listed.has(page.href)) continue;
      listed.add(page.href);
      full.push(page.text);
    }
  }
  const rest = [...byHref.values()].filter((p) => !listed.has(p.href)).sort((a, b) => a.href.localeCompare(b.href));
  for (const page of rest) if (!/^\/[um]-/.test(page.href)) full.push(page.text);

  // pages.md: every page with its description, by the sections of the sidebar. `llms.txt` is a
  // definition only (the leyyo rule `llm.1.3`), so the index of the pages lives here and
  // `llms.txt` links it, as it links the package docs and the error pages.
  const lineOf = (label, page) =>
    `- [${label}](${ORIGIN}${twinOf(page.href)})${page.description === '' ? '' : `: ${page.description}`}`;
  const pageIndex = [
    '# Pages of leyyo.dev',
    '',
    `> Every page of ${ORIGIN} with what it is about, in the order of the site's sidebar. Each link is the page's Markdown twin.`,
    '',
    `The reference pages are not listed one by one; their addresses follow a form: a developer error or warning key at \`${originOf('e-')}/e-<key>.md\`, an object at \`${originOf('o-')}/o-<fqn>.md\`, a namespace at \`${originOf('n-')}/n-<namespace>.md\`, an environment key at \`${originOf('c-')}/c-<ENV_KEY>.md\`, a package at \`${ORIGIN}/p-<name>.md\`, the use cases of a repository at \`${ORIGIN}/u-<repo>.md\`, an area of the feature map at \`${ORIGIN}/m-<area>.md\`.`,
    '',
  ];
  const indexed = new Set();
  // The topics measured against NestJS grow with every measurement, so they have a list of their
  // own (`pages-measured.md`) and one line here; the overview (`/measured-vs-nestjs/`) stays.
  const isMeasuredTopic = (href) => /^\/measured-[a-z-]+\/$/.test(href) && href !== '/measured-vs-nestjs/';
  const measured = [];
  for (const section of sidebarOf()) {
    const lines = [];
    for (const link of section.links) {
      const page = byHref.get(link.href.split('#')[0]);
      if (page === undefined || indexed.has(page.href)) continue;
      indexed.add(page.href);
      if (isMeasuredTopic(page.href)) {
        if (measured.length === 0) {
          lines.push(
            `- [Topics measured against NestJS](${ORIGIN}/pages-measured.md): the list of the measured topics, one line each`,
          );
        }
        measured.push(lineOf(link.label, page));
        continue;
      }
      lines.push(lineOf(link.label, page));
    }
    if (lines.length > 0) pageIndex.push(`## ${section.label}`, '', ...lines, '');
  }
  const stores = memoryStoresOf();
  if (stores.length > 0)
    pageIndex.push('## Stores in memory', '', 'For tests and a first run, nothing to install or start; the pages show them in use.', '', ...stores, '');
  // the use cases of a repository (/u-<repo>/) and the areas of the feature map (/m-<area>/) follow
  // a form too; /use-cases/ and /feature-map/ list them
  const others = rest.filter((p) => !/^\/[um]-/.test(p.href));
  if (others.length > 0) pageIndex.push('## Other pages', '', ...others.map((p) => lineOf(p.title, p)), '');
  fs.writeFileSync(path.join(DIST, 'pages.md'), `${pageIndex.join('\n')}\n`);
  const measuredIndex = [
    '# Topics measured against NestJS',
    '',
    `> The topics of ${ORIGIN} measured against NestJS, each the README of its measurement as it is. Each link is the page's Markdown twin. The other pages are in ${ORIGIN}/pages.md.`,
    '',
    ...measured,
    '',
  ];
  fs.writeFileSync(path.join(DIST, 'pages-measured.md'), `${measuredIndex.join('\n')}\n`);
  if (measuredIndex.join('\n').length > 40000) console.warn('llms: pages-measured.md is over 40000 characters: split it');
  // tools that fetch a page for a model cut it at about 40000 characters
  const pagesLength = pageIndex.join('\n').length;
  if (pagesLength > 40000) console.warn(`llms: pages.md is ${pagesLength} characters, over 40000: shorten the descriptions or split it`);
  const packages = packagesOf();
  const index = [
    '# Leyyo',
    '',
    '> A TypeScript framework for Node.js services: decorators, providers and rules for HTTP, data, events, security and the rest of a service, documented from running code.',
    '',
    `Every page of ${ORIGIN} has a Markdown twin at its address with \`.md\` (\`${ORIGIN}/sql/\` -> \`${ORIGIN}/sql.md\`).`,
    '',
    `- [Pages](${ORIGIN}/pages.md): every page with what it is about`,
    `- [All pages in one file](${ORIGIN}/llms-full.txt)`,
    `- [Package docs](${ORIGIN}/packages.md): every \`@leyyo/<name>\` package has its docs at \`${ORIGIN}/p-<name>.md\``,
    `- [Developer errors](${ORIGIN}/errors.md): every error key has a page at \`${originOf('e-')}/e-<key>.md\``,
  ];
  fs.writeFileSync(path.join(DIST, 'llms.txt'), `${index.join('\n')}\n`);
  fs.writeFileSync(path.join(DIST, 'llms-full.txt'), `${full.join('\n\n---\n\n')}\n`);
  const size = fs.statSync(path.join(DIST, 'llms-full.txt')).size;
  const count = packages.reduce((n, r) => n + r.packages.length, 0);
  console.log(`llms: ${byHref.size} page twins, ${listed.size} in the sidebar, ${count} package docs, llms-full.txt ${Math.round(size / 1024)} KB`);
}

main();
