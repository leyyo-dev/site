'use strict';

/**
 * A measurement of leyyo/nest-vs-leyyo-mono as the site shows it: the README of its workspace,
 * cut into its sections, and the table of the topic in the root README ("at a glance"). The
 * README stays the one source: the page renders these texts as they are and adds no number and no
 * verdict of its own. Writes `src/data/measured-<workspace>.generated.json`.
 *
 * Left out: the title, and the `sh` block with the command that runs the suite.
 *
 *   node commands/measured-readme.cjs mistakes Mistakes
 *   node commands/measured-readme.cjs mistakes Mistakes --check   fails when it is not up to date
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..');
const REPO = path.join(SITE, '..', 'nest-vs-leyyo-mono');

const [workspace, rootTitle, flag] = process.argv.slice(2);
if (!workspace || !rootTitle) {
  console.error('usage: node commands/measured-readme.cjs <workspace> <root section title> [--check]');
  process.exit(1);
}
const OUT = path.join(SITE, 'src', 'data', `measured-${workspace}.generated.json`);

const slugOf = (title) =>
  title
    .toLowerCase()
    .replace(/`/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The lines of a text without its `sh` fences. */
const withoutShell = (lines) => {
  const kept = [];
  let isShell = false;
  for (const line of lines) {
    if (isShell) {
      if (line.startsWith('```')) isShell = false;
      continue;
    }
    if (/^```(sh|bash)\s*$/.test(line)) {
      isShell = true;
      continue;
    }
    kept.push(line);
  }
  return kept;
};

const readme = fs.readFileSync(path.join(REPO, 'workspaces', workspace, 'README.md'), 'utf8');
const sections = [];
let current = { depth: 2, slug: 'how', title: 'How it was measured', lines: [] };
let isFence = false;
for (const line of withoutShell(readme.split('\n'))) {
  if (line.startsWith('```')) isFence = !isFence;
  const heading = isFence ? null : /^(#{1,3}) (.+)$/.exec(line);
  if (heading === null) {
    current.lines.push(line);
    continue;
  }
  if (heading[1].length === 1) continue;
  sections.push(current);
  current = { depth: heading[1].length, slug: slugOf(heading[2]), title: heading[2], lines: [] };
}
sections.push(current);

const root = fs.readFileSync(path.join(REPO, 'README.md'), 'utf8').split('\n');
const start = root.findIndex((l) => l === `## ${rootTitle}`);
if (start < 0) {
  console.error(`no "## ${rootTitle}" in the root README`);
  process.exit(1);
}
const end = root.findIndex((l, i) => i > start && l.startsWith('## '));
const glance = root
  .slice(start + 1, end < 0 ? undefined : end)
  .filter((l) => /^\s*\|/.test(l))
  .join('\n');

const data = {
  source: `workspaces/${workspace}/README.md`,
  glance,
  sections: sections.map((s) => ({
    depth: s.depth,
    slug: s.slug,
    title: s.title,
    text: s.lines.join('\n').trim(),
  })),
};
const text = `${JSON.stringify(data, null, 2)}\n`;
if (flag === '--check') {
  if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== text) {
    console.error(`${path.basename(OUT)} is not up to date: run node commands/measured-readme.cjs ${workspace} ${rootTitle}`);
    process.exit(1);
  }
  process.exit(0);
}
fs.writeFileSync(OUT, text);
console.log(`wrote ${data.sections.length} sections into ${path.relative(SITE, OUT)}`);
