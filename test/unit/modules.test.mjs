import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const site = new URL('../../site/', import.meta.url);
const read = (path) => readFileSync(new URL(path, site), 'utf8');
const page = read('index.html');

// imports returns every module a module loads, itself included.
function imports(path, found = new Set()) {
  if (!found.has(path)) {
    found.add(path);
    for (const [, name] of read(path).matchAll(/ from '(\.[^']+)'/g)) {
      imports(new URL(name, new URL(path, site)).href.slice(site.href.length), found);
    }
  }
  return found;
}

test('the page preloads every module app.js imports, and nothing else', () => {
  const preloaded = [...page.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map(([, path]) => path);
  const wanted = [...imports('app.js')].filter((path) => path !== 'app.js');
  assert.deepEqual(preloaded.sort(), wanted.sort());
});

test('no script or stylesheet is left unused', () => {
  const used = [...imports('app.js'), ...[...page.matchAll(/(?:src|href)="([^":]+\.(?:js|css))"/g)].map(([, path]) => path)];
  const files = readdirSync(site, { recursive: true }).map((path) => path.replaceAll('\\', '/')).filter((path) => /\.(js|css)$/.test(path));
  assert.deepEqual(files.sort(), [...new Set(used)].sort());
});

test('the page may only reach the hosts its scripts ask', () => {
  const allowed = /connect-src 'self' ([^;]+);/.exec(page)[1].split(' ').sort();
  const asked = ['address/ais.js', 'address/suggest.js', 'alerts/oem.js']
    .flatMap((path) => [...read(path).matchAll(/_URL =\s+'(https:\/\/[^/']+)/g)].map(([, host]) => host))
    // The collector reads the City's feed; the page only its relay.
    .filter((host) => host !== 'https://member.everbridge.net');
  assert.deepEqual(allowed, asked.sort());
});
