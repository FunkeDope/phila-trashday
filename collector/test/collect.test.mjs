import assert from 'node:assert/strict';
import { test } from 'node:test';

import { collect, readPublished } from '../index.mjs';
import { fetchAlerts, toText } from '../../site/alerts/oem.js';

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

test('HTML becomes text with a line for each block', () => {
  assert.equal(
    toText('<style>p{}</style><h2>Trash &amp; recycling</h2><p>City&nbsp;offices<br>are&#32;open</p>'),
    'Trash & recycling\nCity offices\nare open',
  );
});
