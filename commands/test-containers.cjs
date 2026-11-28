'use strict';

/**
 * Writes the data of the test containers page (`src/data/test-containers.generated.json`) from the
 * catalog of the leyyo test containers, `test-containers/README.md` of the docker-compose
 * repository: per server (one `## <profile> (<image>)` section) its profile, image, host ports
 * and the repositories its Env block names. Credentials are never copied: the page links the
 * catalog for them. Run by hand on a developer machine, from the site's folder; the Cloudflare
 * build only reads the generated file.
 *
 *   node commands/test-containers.cjs           writes the file
 *   node commands/test-containers.cjs --check   exits 1 when the file is out of date
 */

const fs = require('node:fs');
const path = require('node:path');

const SITE = path.resolve(__dirname, '..');
const LEYYO = path.resolve(SITE, '..');
const CATALOG = path.join(LEYYO, 'docker-compose', 'test-containers', 'README.md');
const OUT = path.join(SITE, 'src', 'data', 'test-containers.generated.json');

/** The sections of the servers: those after `## Contents`, one per `## name (image)` heading. */
function serversOf(text) {
  const lines = text.split('\n');
  const servers = [];
  let current;
  let part = '';
  let isInEnv = false;
  for (const line of lines) {
    const heading = /^## (\S+) \((.+)\)\s*$/.exec(line);
    if (heading !== null) {
      current = { profile: heading[1], image: heading[2], ports: [], usedBy: new Set() };
      servers.push(current);
      part = '';
      continue;
    }
    if (line.startsWith('## ')) {
      current = undefined;
      continue;
    }
    if (current === undefined) continue;
    const sub = /^### (.+)$/.exec(line);
    if (sub !== null) {
      part = sub[1].trim();
      isInEnv = false;
      continue;
    }
    if (part === 'Ports') {
      const port = /^- (\d+(?:-\d+)?): (.+)$/.exec(line);
      if (port !== null) current.ports.push({ host: port[1], what: port[2].trim() });
    }
    if (part === 'Env') {
      if (line.startsWith('```')) {
        isInEnv = !isInEnv;
        continue;
      }
      if (isInEnv && line.startsWith('#')) {
        for (const m of line.matchAll(/\b([a-z][a-z0-9]*-mono)\b/g)) current.usedBy.add(m[1]);
      }
    }
  }
  return servers.map((s) => ({
    name: `ly-${s.profile}`,
    profile: s.profile,
    image: s.image,
    ports: s.ports,
    usedBy: [...s.usedBy].sort(),
  }));
}

function main() {
  const isCheck = process.argv.includes('--check');
  if (!fs.existsSync(CATALOG)) {
    console.error(`${CATALOG} is missing: clone the docker-compose repository next to the site`);
    process.exitCode = 1;
    return;
  }
  const servers = serversOf(fs.readFileSync(CATALOG, 'utf8'));
  const text = `${JSON.stringify({ servers }, null, 2)}\n`;
  if (isCheck) {
    const old = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (old !== text) {
      console.error(`${path.relative(SITE, OUT)} is out of date (node commands/test-containers.cjs)`);
      process.exitCode = 1;
      return;
    }
    console.log(`${servers.length} test containers: up to date`);
    return;
  }
  fs.writeFileSync(OUT, text);
  console.log(`wrote ${servers.length} test containers into ${path.relative(SITE, OUT)}`);
}

main();
