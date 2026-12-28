import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fetchAlerts, normalize, OEM_URL, toText } from '../../site/alerts/oem.js';

const answer = (data) => async () => new Response(JSON.stringify({ data }));
const good = { notificationId: 1, title: 'Trash suspended', notificationSendDate: Date.parse('2026-07-17T09:31:00Z') };

test('HTML becomes text with a line for each block', () => {
  assert.equal(
    toText('<style>p{}</style><h2>Trash &amp; recycling</h2><p>City&nbsp;offices<br>are&#32;open</p>'),
    'Trash & recycling\nCity offices\nare open',
  );
});

for (const [html, want] of [
  ['won&#39;t &#x27;stop&#X27;', 'won\'t \'stop\''],
  // Decoded once: this is how a page shows the text "&lt;".
  ['&amp;lt; &amp;#39;', '&lt; &#39;'],
  ['a &bogus; b', 'a &bogus; b'],
  ['a &#99999999; &#x110000; b', 'a \uFFFD \uFFFD b'],
]) {
  test(`decodes "${html}"`, () => {
    assert.equal(toText(html), want);
  });
}

test('text that isn\'t text is empty', () => {
  for (const value of [null, undefined, 7, {}, ['Trash suspended']]) {
    assert.equal(toText(value), '');
  }
});

test('an alert is identified by its publication if it has no notification', () => {
  assert.equal(normalize({ publicationId: 5 }).id, '5');
});

test('one bad alert doesn\'t cost the others', async () => {
  const alerts = await fetchAlerts('https://feed.test', answer([
    null,
    'Trash suspended',
    { ...good, notificationId: null },
    { ...good, notificationSendDate: 'yesterday' },
    { ...good, notificationSendDate: 1e300 },
    { ...good, notificationSendDate: -1 },
    { ...good, notificationId: 2, title: null, rtfContent: '&#99999999;' },
    good,
  ]));
  assert.deepEqual(alerts.map((a) => a.id), ['2', '1']);
});

test('Node says who it is, and a browser says it itself', async (t) => {
  const asked = [];
  const fetchFn = async (url, { headers, signal }) => {
    asked.push([url, Object.keys(headers), signal instanceof AbortSignal]);
    return answer([good])();
  };
  await fetchAlerts(undefined, fetchFn);
  globalThis.window = {};
  t.after(() => delete globalThis.window);
  await fetchAlerts('https://relay.test', fetchFn);
  assert.deepEqual(asked, [
    [OEM_URL, ['accept', 'user-agent'], true],
    ['https://relay.test', ['accept'], true],
  ]);
});

test('gives up on a feed that doesn\'t answer', async () => {
  const hang = (_, { signal }) => new Promise((_resolve, reject) => {
    // The timeout alone doesn't keep Node running.
    const alive = setTimeout(() => {}, 1000);
    signal.addEventListener('abort', () => {
      clearTimeout(alive);
      reject(signal.reason);
    });
  });
  await assert.rejects(fetchAlerts('https://feed.test', hang, 5), { name: 'TimeoutError' });
});
