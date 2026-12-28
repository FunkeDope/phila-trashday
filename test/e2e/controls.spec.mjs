import { DESIGNS } from '../../site/designs/index.js';
import { answer, expect, HOME, kept, properties, test, visit } from './site.mjs';

const OTHER = '1 S BROAD ST';

test('the reminder changes the calendar links, and is remembered', async ({ page, request, baseURL }) => {
  await visit(page, { address: HOME });
  const add = page.getByRole('link', { name: 'Add to calendar' });
  await expect(add).toHaveAttribute('href', /^webcal:\/\/.*\/phila-trashday\/calendars\/fri-tue\/2000\.ics$/);
  await page.getByLabel('Reminder').selectOption('No reminder');
  await expect(add).toHaveAttribute('href', /\/off\.ics$/);
  await page.reload();
  await expect(page.getByLabel('Reminder')).toHaveValue('off');
  // Each choice has a calendar.
  for (const value of await page.getByLabel('Reminder').locator('option').evaluateAll((options) => options.map((o) => o.value))) {
    const res = await request.get(`${baseURL}calendars/fri-tue/${value.replace(':', '')}.ics`);
    expect(await res.text(), value).toContain('BEGIN:VCALENDAR');
  }
});

test('the calendar link is copied', async ({ page }) => {
  // Only Chromium lets a test read the clipboard, so this stands in for it.
  await page.addInitScript(() => {
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
  });
  await visit(page, { address: HOME });
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.locator('.remind .status')).toHaveText('Copied.');
  expect(await page.evaluate(() => window.copied)).toMatch(/calendars\/fri-tue\/2000\.ics$/);
  await expect(page.getByLabel('Calendar link')).toBeHidden();
});

test('without the clipboard, the link is copied another way or shown to copy', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('denied'));
  });
  await visit(page, { address: HOME });
  const copy = page.getByRole('button', { name: 'Copy link' });
  await copy.click();
  await expect(page.locator('.remind .status')).toHaveText('Copied.');
  await expect(page.getByLabel('Calendar link')).toBeHidden();
  await page.evaluate(() => { document.execCommand = () => false; });
  await copy.click();
  await expect(page.locator('.remind .status')).toHaveText('Select the link and copy it.');
  await expect(page.getByLabel('Calendar link')).toBeFocused();
});

test('addresses are saved, opened first and removed', async ({ page, city }) => {
  city.ais = (address) => properties([address, 'FRI', 'TUE']);
  await visit(page, { address: HOME });
  await page.getByLabel('Name').fill('Home');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Saved as Home')).toBeVisible();
  // The button is gone, so the focus moves to what replaced it.
  await expect(page.locator('.saved-controls')).toBeFocused();

  await page.getByLabel('Your address').fill('1 s broad st');
  await page.getByLabel('Your address').press('Enter');
  await expect(page).toHaveTitle(/^1 S Broad St/);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Home: 1216 Palethorp St' })).toBeVisible();

  // A reload keeps the address. A new visit opens the one set to open first.
  await page.reload();
  await expect(page).toHaveTitle(/^1 S Broad St/);
  await page.evaluate(() => sessionStorage.removeItem('phila-trashday.address'));
  await page.reload();
  await expect(page).toHaveTitle(/^1216 Palethorp St/);

  await page.getByRole('button', { name: '1 S Broad St' }).click();
  await expect(page).toHaveTitle(/^1 S Broad St/);
  await page.getByRole('button', { name: 'Open first' }).click();
  await expect(page.getByRole('button', { name: 'Open first' })).toBeHidden();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
  expect(JSON.parse(await kept(page, 'saved'))).toEqual([{ address: HOME, label: 'Home', default: true }]);
});

test('what’s typed, open and focused is kept when the page updates', async ({ page }) => {
  await visit(page, { address: HOME });
  await page.getByRole('button', { name: /^Friday, January 8: / }).click();
  await page.getByText('Sources', { exact: true }).click();
  await page.getByLabel('Name').fill('Ho');
  await page.clock.fastForward(4 * 24 * 60 * 60 * 1000);
  await page.clock.runFor(60_000);
  await expect(answer(page)).toContainText('Tonight');
  await expect(page.getByLabel('Name')).toHaveValue('Ho');
  await expect(page.getByLabel('Name')).toBeFocused();
  await expect(page.locator('.day-details')).toContainText('Friday, January 8');
  await expect(page.locator('.sources')).toHaveAttribute('open');
});

test('changing the reminder doesn’t draw the page again', async ({ page }) => {
  await visit(page, { address: HOME });
  await page.getByLabel('Reminder').selectOption('No reminder');
  await page.locator('#result h2').first().evaluate((h) => { h.dataset.mark = ''; });
  await page.clock.runFor(120_000);
  await expect(page.locator('#result h2[data-mark]')).toHaveCount(1);
});

test('what’s open stays open when the page is drawn again', async ({ page, city }) => {
  city.ais = (address) => properties([address, 'FRI', 'TUE']);
  await visit(page, { address: HOME, design: 'apple', saved: [{ address: OTHER, label: '', default: true }] });
  // The address set to open first is the one shown.
  await expect(page).toHaveTitle(/^1 S Broad St/);
  await page.getByText('More', { exact: true }).click();
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeVisible();
});

test('the page works with storage blocked', async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, { get() { throw new DOMException('denied', 'SecurityError'); } });
    }
  });
  await page.goto('./');
  await page.getByLabel('Your address').fill('1216 palethorp st');
  await page.getByLabel('Your address').press('Enter');
  await expect(answer(page)).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('This browser doesn’t allow saving.')).toBeVisible();
  // What's picked still counts for this visit.
  await page.getByLabel('Reminder').selectOption('No reminder');
  await expect(page.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute('href', /off\.ics$/);
  await page.locator('#menu summary').click();
  await page.getByRole('button', { name: 'Curb' }).click();
  await expect(page.locator('.scene')).toBeVisible();
});

test('every design shows the answer, and is remembered', async ({ page }) => {
  await visit(page, { address: HOME });
  await expect(answer(page)).toBeVisible();
  const menu = page.locator('#menu');
  for (const { id, name } of [...DESIGNS].reverse()) {
    await menu.locator('summary').click();
    await page.getByRole('button', { name, exact: true }).click();
    await expect(menu).not.toHaveAttribute('open');
    await expect(menu.locator('summary')).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-design', id);
    await expect(answer(page)).toContainText(/Put Trash and Recycling Out\s+Friday Night/);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-design', id);
  }
});

test('the menu closes on Escape and on a click outside', async ({ page }) => {
  await visit(page, { address: HOME });
  const menu = page.locator('#menu');
  await menu.locator('summary').click();
  await page.keyboard.press('Escape');
  await expect(menu).not.toHaveAttribute('open');
  await menu.locator('summary').click();
  await page.locator('footer').click({ position: { x: 5, y: 5 } });
  await expect(menu).not.toHaveAttribute('open');
});
