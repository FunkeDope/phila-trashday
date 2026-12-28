// Builds the site for the tests' time and serves it as GitHub Pages does,
// under the repository's name.
//
//   node test/e2e/serve.mjs 4173

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { closuresFile } from '../../site/alerts/closures.js';

const NOW = '2026-12-28T12:00:00-05:00';
const BASE = '/phila-trashday/';
const TYPES = {
  '.css': 'text/css', '.html': 'text/html', '.ics': 'text/calendar', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

const dir = mkdtempSync(path.join(tmpdir(), 'phila-trashday-'));
const closures = path.join(dir, 'closures.json');
const dist = path.join(dir, 'dist');
writeFileSync(closures, JSON.stringify(closuresFile([], Date.parse(NOW))));
execFileSync('go', ['run', './cmd/generate', '-closures', closures, '-out', dist, '-now', NOW], {
  cwd: new URL('../../', import.meta.url), stdio: 'inherit',
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => process.exit());
}
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const file = path.join(dist, pathname.slice(BASE.length) || 'index.html');
  try {
    if (!pathname.startsWith(BASE) || !file.startsWith(dist)) {
      throw new Error('outside the site');
    }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(Number(process.argv[2]));
