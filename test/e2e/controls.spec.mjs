import { readFile } from 'node:fs/promises';

import { DESIGNS } from '../../site/designs/index.js';
import { answer, expect, HOME, kept, properties, test, visit } from './site.mjs';

// added presses a button that adds the calendar, and returns the file.
async function added(page, button = page.getByRole('button', { name: 'Add to calendar' })) {
  await button.click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Outlook or another app' }).click()]);
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Downloaded. Open the file to add it.');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(download.suggestedFilename()).toBe('trash-days.ics');
  return readFile(await download.path(), 'utf8');
}

const triggers = (file) => [...new Set(file.match(/^TRIGGER:.*$/gm))].map((line) => line.trim());

const OTHER = '1 S BROAD ST';

test('the calendar is downloaded with a reminder at any time, which is remembered', async ({ page }) => {
  await visit(page, { address: HOME });
  const time = page.getByLabel('Reminder time');
  await expect(time).toHaveValue('18:00');
  const file = await added(page);
  expect(file).toContain('BEGIN:VCALENDAR');
  expect(triggers(file)).toEqual(['TRIGGER:-PT360M']);

  await time.fill('19:07');
  await time.blur();
  expect(triggers(await added(page))).toEqual(['TRIGGER:-PT293M']);
  await page.reload();
  await expect(time).toHaveValue('19:07');

  await page.getByLabel('Reminder', { exact: true }).selectOption('No reminder');
  await expect(time).toBeHidden();
  expect(triggers(await added(page))).toEqual([]);
  await page.reload();
  await expect(page.getByLabel('Reminder', { exact: true })).toHaveValue('off');
  await page.getByLabel('Reminder', { exact: true }).selectOption('The day before');
  await expect(time).toHaveValue('18:00');
  expect(triggers(await added(page))).toEqual(['TRIGGER:-PT360M']);
});

for (const design of ['material', 'apple']) {
  test(`${design} adds the calendar from the answer`, async ({ page }) => {
    await visit(page, { address: HOME, design, alarm: '05:30' });
    expect(triggers(await added(page, page.locator('.answer').getByRole('button')))).toEqual(['TRIGGER:-PT1110M']);
  });
}

test('the calendar’s buttons line up with the fields above', async ({ page }) => {
  await visit(page, { address: HOME });
  const box = (locator) => locator.boundingBox();
  const [picker, time, add, copy] = await Promise.all([
    box(page.getByLabel('Reminder', { exact: true })), box(page.getByLabel('Reminder time')),
    box(page.getByRole('button', { name: 'Add to calendar' })), box(page.getByRole('button', { name: 'Copy link' })),
  ]);
  for (const [field, button] of [[picker, add], [time, copy]]) {
    expect(button.x).toBeCloseTo(field.x, 0);
    expect(button.width).toBeCloseTo(field.width, 0);
  }
  expect(time.y).toBe(picker.y);
  expect(copy.y).toBe(add.y);
});

const AGENTS = {
  Windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0.0.0',
  Android: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0.0.0 Mobile',
  iPhone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile Safari',
};
for (const [name, userAgent] of Object.entries(AGENTS)) {
  test(`${name} is offered the calendars it can open`, async ({ page }) => {
    await page.addInitScript((value) => {
      Object.defineProperty(navigator, 'userAgent', { value });
      Object.defineProperty(navigator, 'maxTouchPoints', { value: value.includes('Windows') ? 0 : 5 });
    }, userAgent);
    await visit(page, { address: HOME });
    await page.getByRole('button', { name: 'Add to calendar' }).click();
    const google = new URL(await page.getByRole('link', { name: 'Google Calendar' }).getAttribute('href'));
    if (name === 'Windows') {
      expect(google.searchParams.get('cid')).toMatch(/^webcal:\/\/.*\/calendars\/fri-tue\/1800\.ics$/);
    } else {
      expect(google.searchParams.get('dates')).toBe('20270104T180000/20270104T180000');
      expect(google.searchParams.get('recur')).toBe('RRULE:FREQ=WEEKLY;BYDAY=TH,MO');
    }
    const apple = page.getByRole('link', { name: 'Apple Calendar' });
    if (name === 'iPhone') {
      await expect(apple).toHaveAttribute('href', /^webcal:\/\/.*\/calendars\/fri-tue\/1800\.ics$/);
    } else {
      await expect(apple).toHaveCount(0);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add to calendar' })).toBeFocused();
  });
}

test('it says so if the calendar doesn’t load', async ({ page }) => {
  await visit(page, { address: HOME });
  await page.evaluate(() => { window.fetch = () => Promise.reject(new TypeError('offline')); });
  await page.getByRole('button', { name: 'Add to calendar' }).click();
  await page.getByRole('button', { name: 'Outlook or another app' }).click();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('The calendar didn’t load.');
});

test('the link has the nearest reminder before the time picked, and says so', async ({ page, request }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
  });
  await visit(page, { address: HOME, alarm: '18:59' });
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.locator('.remind .status')).toHaveText('Copied. Its reminder is at 6:45 PM.');
  const url = await page.evaluate(() => window.copied);
  expect(url).toMatch(/calendars\/fri-tue\/1845\.ics$/);
  expect(await (await request.get(url)).text()).toContain('BEGIN:VCALENDAR');
});

test('the calendar link is copied', async ({ page }) => {
  // Only Chromium lets a test read the clipboard, so this stands in for it.
  await page.addInitScript(() => {
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
  });
  await visit(page, { address: HOME });
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.locator('.remind .status')).toHaveText('Copied.');
  expect(await page.evaluate(() => window.copied)).toMatch(/calendars\/fri-tue\/1800\.ics$/);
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
  await page.getByLabel('Reminder', { exact: true }).selectOption('No reminder');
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
  await page.getByLabel('Reminder', { exact: true }).selectOption('No reminder');
  expect(triggers(await added(page))).toEqual([]);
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
