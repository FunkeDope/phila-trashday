import { closuresFile } from '../../site/alerts/closures.js';
import { alertsOf, answer, expect, HOME, kept, NOW, properties, test, visit } from './site.mjs';

const DAY = 24 * 60 * 60 * 1000;
const alerts = (page) => page.locator('.alerts li');

test('the answer has the holiday’s changes and the next trash days', async ({ page }) => {
  await visit(page, { address: HOME });
  await expect(alerts(page)).toHaveText([
    'Tue, Dec 29: No trash pickup (holiday week) Source',
    "Sat, Jan 2: Moved from Friday for New Year's Day Source",
  ]);
  await expect(page.locator('.standard-list li').first()).toHaveText('Sat, Jan 2Trash + recycling');
  await expect(page.getByRole('heading', { name: 'Twice-a-week pickup: Yes' })).toBeVisible();
});

test('a day in the calendar says what happens on it', async ({ page }) => {
  await visit(page, { address: HOME });
  const day = page.getByRole('button', { name: /^Tuesday, December 29: / });
  const details = page.locator('.day-details');
  await day.click();
  await expect(details).toContainText("No trash pickupHoliday week: New Year's Day");
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /^Tuesday, January 5: / }).click();
  await expect(details).toContainText('Trash day: Trash onlyPut it out Monday night');
  await expect(day).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: /^Tuesday, January 5: / }).click();
  await expect(details).toBeHidden();
});

test('an alert the City just sent suspends a pickup', async ({ page, city }) => {
  city.ais = properties([HOME, 'WED']);
  city.relay = alertsOf(['Trash suspended', '2026-12-28T15:00:00Z', 'Trash collection is suspended Wednesday, December 30. https://example.com/stop']);
  await visit(page, { address: HOME });
  await expect(alerts(page).first()).toHaveText('Wed, Dec 30: Suspended. No new date yet. Source');
  await expect(alerts(page).first().getByRole('link')).toHaveAttribute('href', 'https://example.com/stop');
  await expect(answer(page)).toContainText('Jan 5');
});

test('a link in an alert that isn’t a web page is left out', async ({ page, city }) => {
  city.relay = alertsOf(['Snow Emergency <img src=x onerror=alert(1)>', '2026-12-28T15:00:00Z', 'javascript:alert(1)']);
  await visit(page, { address: HOME });
  await expect(alerts(page).last()).toContainText('May be delayed or suspended.');
  await expect(alerts(page).last().getByRole('link')).toHaveAttribute('href', /^https:\/\/member\.everbridge\.net/);
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
});

test('without the alerts, the closures published with the site are used while they’re fresh', async ({ page, city }) => {
  city.relay = { status: 502 };
  await visit(page, { address: HOME });
  await expect(answer(page)).toBeVisible();
  await expect(alerts(page).filter({ hasText: 'unknown' })).toHaveCount(0);
  await page.clock.runFor(3 * 60 * 60 * 1000);
  await expect(alerts(page).last()).toHaveText('Closure status unknown. Last checked Dec 28, 12:00 PM.');
});

test('an old published copy isn’t worth a warning while the alerts are being read', async ({ page, city }) => {
  let reply;
  const answered = city.relay;
  city.relay = () => new Promise((resolve) => { reply = resolve; });
  await page.route('**/data/closures.json', (route) => route.fulfill({ json: closuresFile([], NOW - DAY) }));
  await visit(page, { address: HOME });
  await expect(page.locator('.sources')).toContainText('Checking for closures…');
  await expect(alerts(page).filter({ hasText: 'unknown' })).toHaveCount(0);
  reply(answered);
  await expect(page.locator('.sources')).toContainText('Closures last checked Dec 28, 12:00 PM.');
});

test('alerts that couldn’t be read are asked for again', async ({ page, city }) => {
  const answered = city.relay;
  city.relay = { status: 502 };
  await page.route('**/data/closures.json', (route) => route.fulfill({ json: closuresFile([], NOW - DAY) }));
  await visit(page, { address: HOME });
  await expect(alerts(page).last()).toContainText('Closure status unknown.');
  city.relay = answered;
  await page.clock.runFor(61_000);
  await expect(alerts(page).filter({ hasText: 'unknown' })).toHaveCount(0);
});

test('the answer is announced', async ({ page }) => {
  await visit(page, { address: HOME });
  await expect(page.locator('#announcement')).toContainText('Put Trash and Recycling Out Friday Night');
});

test('a page left open reads the alerts again, and moves on with the day', async ({ page, city }) => {
  await visit(page, { address: HOME });
  await expect(answer(page)).toContainText('Friday Night');
  await page.clock.fastForward(4 * DAY);
  await page.clock.runFor(60_000);
  await expect(answer(page)).toContainText('Tonight (Friday)');
  await expect(alerts(page).filter({ hasText: 'unknown' })).toHaveCount(0);
  expect(city.asked.filter(([name]) => name === 'relay').length).toBeGreaterThan(1);
  await page.clock.fastForward(DAY);
  await expect(answer(page)).toContainText('Hurry! Put Trash and Recycling Out Today (Saturday)');
});

test('an address looked up before is shown while the City is asked, and corrected', async ({ page, city }) => {
  let reply;
  city.ais = () => new Promise((resolve) => { reply = resolve; });
  await visit(page, { address: HOME, lookups: [{ address: HOME, days: 'mon', at: Date.parse('2026-12-20T12:00:00Z') }] });
  await expect(page.locator('.usual')).toContainText('Monday pickup');
  reply(properties([HOME, 'FRI', 'TUE']));
  await expect(page.locator('.usual')).toContainText('Friday pickup');
  expect(await kept(page, 'lookups')).toContain('"days":"fri-tue"');
});

test('if the City doesn’t answer, what it said before is shown with its date', async ({ page, city }) => {
  city.ais = { status: 503 };
  await visit(page, { address: HOME, lookups: [{ address: HOME, days: 'fri-tue', at: Date.parse('2026-12-20T12:00:00Z') }] });
  await expect(alerts(page).last()).toHaveText('The City’s address records didn’t answer, so these trash days are from Dec 20.');
});

test('an address the City no longer has is forgotten', async ({ page, city }) => {
  city.ais = { status: 404 };
  await visit(page, { address: HOME, lookups: [{ address: HOME, days: 'fri-tue', at: 1 }] });
  await expect(page.getByRole('alert')).toContainText('The City has no property at 1216 Palethorp St.');
  expect(await kept(page, 'lookups')).toBe('[]');
});

test('a schedule that doesn’t load says so', async ({ page }) => {
  await page.route('**/schedules/*.json', (route) => route.fulfill({ status: 500 }));
  await visit(page, { address: HOME });
  await expect(page.getByRole('alert')).toHaveText('The schedule didn’t load. Check your connection and try again.');
});
