import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

import { DESIGNS } from '../../site/designs/index.js';

const script = readFileSync(new URL('../../site/first-frame.js', import.meta.url), 'utf8');

// What first-frame.js marks the page with in a browser.
function run({ agent, isChromium = false, isInstalled = false, hasAccentColor = true, stored = {} }) {
  const dataset = {};
  vm.runInNewContext(script, {
    document: { documentElement: { dataset } },
    navigator: { userAgent: agent, userAgentData: isChromium ? {} : undefined },
    matchMedia: () => ({ matches: isInstalled }),
    CSS: { supports: () => hasAccentColor },
    localStorage: { getItem: (key) => stored[key] ?? null },
  });
  return { ...dataset };
}

const FIREFOX_ANDROID = 'Mozilla/5.0 (Android 16; Mobile; rv:150.0) Gecko/150.0 Firefox/150.0';
const FIREFOX_WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';

test('the system’s color is used only where the browser shares it', () => {
  for (const [name, browser, want] of [
    ['Firefox on Android', { agent: FIREFOX_ANDROID }, true],
    ['an old Firefox', { agent: FIREFOX_ANDROID, hasAccentColor: false }, false],
    ['Firefox on Windows', { agent: FIREFOX_WINDOWS }, false],
    ['Chrome', { agent: CHROME, isChromium: true }, false],
    ['Chrome, installed', { agent: CHROME, isChromium: true, isInstalled: true }, true],
    ['Chrome on Android, installed', { agent: CHROME, isChromium: true, isInstalled: true, hasAccentColor: false }, false],
    ['Safari', { agent: SAFARI, isInstalled: true }, false],
  ]) {
    assert.equal('accent' in run(browser), want, name);
  }
});

test('the saved design is set, and an unknown one isn’t', () => {
  const design = (id) => run({ agent: CHROME, stored: { 'phila-trashday.design': id } }).design;
  // The script can't import the list, so it has its own. The default is what
  // the page starts with.
  const [standard, ...others] = DESIGNS;
  assert.equal(design(standard.id), undefined);
  for (const { id } of others) {
    assert.equal(design(id), id);
  }
  assert.equal(design('philly-week'), undefined);
});

test('the loader is kept out of a first visit only', () => {
  const isFresh = (stored) => 'fresh' in run({ agent: CHROME, stored });
  assert.ok(isFresh({}));
  assert.ok(!isFresh({ 'phila-trashday.address': 'A' }));
  assert.ok(!isFresh({ 'phila-trashday.saved': JSON.stringify([{ address: 'A', label: '', default: true }]) }));
});

test('blocked storage leaves the default design', () => {
  const dataset = {};
  vm.runInNewContext(script, {
    document: { documentElement: { dataset } }, navigator: { userAgent: SAFARI },
    localStorage: { getItem() { throw new Error('denied'); } },
  });
  assert.deepEqual(dataset, {});
});
