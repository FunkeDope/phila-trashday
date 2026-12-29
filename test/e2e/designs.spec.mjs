import AxeBuilder from '@axe-core/playwright';

import { DESIGNS } from '../../site/designs/index.js';
import { alertsOf, answer, expect, HOME, properties, test, visit } from './site.mjs';

const saved = [{ address: HOME, label: 'Home', default: true }, { address: '1 S BROAD ST', label: '', default: false }];

// check looks for what axe can find wrong, and for a page wider than its
// screen.
async function check(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

const openAll = (page) => page.evaluate(() => {
  document.querySelectorAll('main details, #about').forEach((d) => { d.open = true; });
});

for (const { id, name } of DESIGNS) {
  for (const colorScheme of ['light', 'dark']) {
    test(`${name} is accessible, ${colorScheme}`, async ({ page, city }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      city.relay = alertsOf(['Snow Emergency declared', '2026-12-28T15:00:00Z', 'https://example.com/snow']);
      await visit(page, { address: HOME, design: id, saved });
      await expect(answer(page)).toBeVisible();
      await expect(page.locator('#result')).toContainText('May be delayed or suspended.');
      await openAll(page);
      await check(page);
      await page.locator('.add-calendar').first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await check(page);
    });
  }

  test(`${name} fits a small screen, and shows the first visit and errors`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await visit(page, { design: id });
    await expect(page.getByText('Enter your address.')).toBeVisible();
    await check(page);
    await page.getByLabel('Your address').fill('1 fake st');
    await page.getByLabel('Your address').press('Enter');
    await expect(page.getByRole('alert')).toBeVisible();
    await check(page);
    await page.getByLabel('Your address').fill('1216 palethorp st');
    await page.getByLabel('Your address').press('Enter');
    await expect(answer(page)).toBeVisible();
    await openAll(page);
    await check(page);
  });

  test(`${name} says trash day, a suspension and an empty schedule`, async ({ page, city }) => {
    city.ais = properties([HOME, 'MON']);
    await visit(page, { address: HOME, design: id });
    await expect(answer(page)).toContainText(/Hurry! Put Trash and Recycling Out\s+Today \(Monday\)/);

    city.relay = alertsOf(['Trash suspended', '2026-12-28T15:00:00Z', 'Trash collection is suspended today.']);
    await page.clock.fastForward(16 * 60 * 1000);
    await expect(page.locator('#result')).toContainText('Suspended. No new date yet.');
    await expect(answer(page)).not.toContainText('Hurry');

    await page.route('**/schedules/*.json', (route) => route.fulfill({ json: { primary_day: 'Monday', holidays: [], collections: [], skipped: [] } }));
    await page.reload();
    await expect(page.locator('#result').getByText('No trash pickup scheduled')).toBeVisible();
    await openAll(page);
    await check(page);
  });
}
