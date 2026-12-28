import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { collect, readPublished } from '../index.mjs';
import { closuresFile } from '../../site/alerts/closures.js';
import { fetchAlerts } from '../../site/alerts/oem.js';

const now = Date.parse('2026-07-17T09:37:00Z');
const answer = (body, status = 200) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

const smoke = { notificationId: 1, title: 'Trash suspended', textMessage: 'More: https://example.com/a.', notificationSendDate: now - 360_000 };
const previous = {
  schemaVersion: 1,
  generatedAt: '2026-07-17T09:22:00.000Z',
  sources: { oem: { ok: true, lastSuccessAt: '2026-07-17T09:22:00.000Z' } },
  closures: [{ id: 'oem-1', kind: 'suspended', from: '2026-07-17', to: '2026-07-17', title: 'T', url: '', sentAt: '2026-07-17T09:00:00.000Z', moves: [] }],
};

async function run(readAlerts, readPrevious = async () => previous) {
  const warnings = [];
  const result = await collect({ now, readAlerts, readPrevious, warn: (m) => warnings.push(m) });
  return { result, warnings };
}

test('a working feed replaces what was published', async () => {
  const { result, warnings } = await run(() => fetchAlerts('https://feed.test', answer({ data: [smoke] })));
  assert.deepEqual(warnings, []);
  assert.deepEqual(result.sources.oem, { ok: true, lastSuccessAt: '2026-07-17T09:37:00.000Z' });
  assert.equal(result.closures.length, 1);
  assert.equal(result.closures[0].url, 'https://example.com/a');
});

for (const [name, fetchFn] of [
  ['a 403', answer('blocked', 403)],
  ['invalid JSON', answer('<html>')],
  ['an empty list', answer({ data: [] })],
  ['no list', answer({ message: 'moved' })],
  ['alerts in another format', answer({ data: [{ headline: 'Trash suspended' }] })],
  ['a timeout', async () => { throw new DOMException('timed out', 'TimeoutError'); }],
]) {
  test(`${name} keeps the published closures and their time`, async () => {
    const { result, warnings } = await run(() => fetchAlerts('https://feed.test', fetchFn));
    assert.equal(warnings.length, 1);
    assert.deepEqual(result.sources.oem, { ok: false, lastSuccessAt: previous.sources.oem.lastSuccessAt });
    assert.deepEqual(result.closures, previous.closures);
    assert.equal(result.generatedAt, '2026-07-17T09:37:00.000Z');
  });
}

test('with nothing published either, no success is claimed', async () => {
  const failing = () => fetchAlerts('https://feed.test', answer('', 500));
  for (const readPrevious of [
    () => readPublished(''),
    () => readPublished('https://site.test', answer('', 404)),
    async () => ({ schemaVersion: 2, closures: [] }),
  ]) {
    const { result, warnings } = await run(failing, readPrevious);
    assert.equal(warnings.length, 2);
    assert.deepEqual(result.sources.oem, { ok: false, lastSuccessAt: null });
    assert.deepEqual(result.closures, []);
  }
});

test('a file with no time of a last success claims none', async () => {
  const { result } = await run(() => fetchAlerts('https://feed.test', answer('', 500)), async () => ({ schemaVersion: 1, closures: previous.closures }));
  assert.deepEqual(result.sources.oem, { ok: false, lastSuccessAt: null });
  assert.deepEqual(result.closures, previous.closures);
});

test('closures.json has the shape the generator and the page read', () => {
  assert.deepEqual(closuresFile(previous.closures, Date.parse('2026-07-17T09:22:00Z')), previous);
});

// command runs the collector as the build does, with an answer for each
// address in place of the network.
async function command(answers, ...args) {
  const stub = `const answers = ${JSON.stringify(answers)};
    globalThis.fetch = async (url) => {
      const [, body] = Object.entries(answers).find(([host]) => String(url).includes(host)) ?? [];
      return new Response(JSON.stringify(body ?? null), { status: body ? 200 : 503 });
    };`;
  const dir = await mkdtemp(join(tmpdir(), 'collector-'));
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [
      '--import', `data:text/javascript,${encodeURIComponent(stub)}`,
      fileURLToPath(new URL('../index.mjs', import.meta.url)), ...args,
    ], { cwd: dir });
    const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'closures.json';
    return { stdout, file: JSON.parse(await readFile(join(dir, out), 'utf8')) };
  } finally {
    await rm(dir, { recursive: true });
  }
}

test('the command writes the closures it read', async () => {
  const { stdout, file } = await command({ 'everbridge.net': { data: [smoke] } }, '--out', 'out.json');
  assert.equal(stdout, 'OEM read, 1 closures\n');
  assert.equal(file.sources.oem.ok, true);
  assert.equal(file.closures[0].id, 'oem-1');
});

test('the command warns and keeps the published closures when the feed is down', async () => {
  const { stdout, file } = await command({ 'site.test': previous }, '--previous', 'https://site.test/data/closures.json');
  assert.equal(stdout, '::warning::OEM alerts not read: OEM feed answered 503\nOEM failed, 1 closures\n');
  assert.deepEqual(file.sources.oem, { ok: false, lastSuccessAt: previous.sources.oem.lastSuccessAt });
  assert.deepEqual(file.closures, previous.closures);
});
