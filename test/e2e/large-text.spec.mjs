// The browser's font size set to twice the usual, as people with low vision do.

import { DESIGNS } from '../../site/designs/index.js';
import { alertsOf, answer, expect, HOME, test, visit } from './site.mjs';

test.use({ launchOptions: { args: ['--blink-settings=defaultFontSize=32'] } });
test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium takes its font size from the command line');

const saved = [{ address: HOME, label: 'Home', default: true }, { address: '1 S BROAD ST', label: '', default: false }];

// tooWide returns the text that reaches past the screen or out of the element
// it's in. That can't be seen from the elements' own sizes.
const tooWide = (page) => page.evaluate(() => {
  const screen = document.documentElement.clientWidth;
  const out = [];
  const range = document.createRange();
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode;
    const el = text.parentElement;
    const box = el.getBoundingClientRect();
    // Text only for screen readers is a pixel wide.
    if (!text.data.trim() || !el.checkVisibility() || box.width <= 1 || el.closest('.visually-hidden, select, svg')) {
      continue;
    }
    range.selectNodeContents(text);
    const { right } = range.getBoundingClientRect();
    const card = el.closest('li, td, .ios-summary, .m3-hero, .day')?.getBoundingClientRect().right ?? screen;
    if (right > Math.min(screen, box.right, card) + 1) {
      out.push(`${el.tagName.toLowerCase()}.${el.className}: ${text.data.trim().slice(0, 40)}`);
    }
  }
  if (document.documentElement.scrollWidth > screen) {
    out.push(`the page is ${document.documentElement.scrollWidth} wide`);
  }
  return out;
});

for (const { id, name } of DESIGNS) {
  for (const width of [390, 320]) {
    test(`${name} fits text twice the size, ${width} wide`, async ({ page, city }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      city.relay = alertsOf(['Snow Emergency declared', '2026-12-28T15:00:00Z', 'https://example.com/snow']);
      await visit(page, { address: HOME, design: id, saved });
      await expect(answer(page)).toBeVisible();
      const size = await answer(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
      expect(size).toBeGreaterThanOrEqual(32);
      await page.evaluate(() => {
        document.querySelectorAll('main details, #about').forEach((d) => { d.open = true; });
      });
      expect(await tooWide(page)).toEqual([]);
    });
  }
}
