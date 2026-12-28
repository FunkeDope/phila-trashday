// What the browser tests share: a page with the City's services stood in for,
// so nothing leaves the machine and each test says what they answer.

import { test as base } from '@playwright/test';

export { expect } from '@playwright/test';

// Monday, December 28, 2026 at noon in Philadelphia: the week of New Year's
// Day. serve.mjs builds the site for the same time.
export const NOW = new Date('2026-12-28T17:00:00Z');

export const HOME = '1216 PALETHORP ST';
const KEY = 'phila-trashday.';

// properties is a City address answer: [address, first day, second day].
export const properties = (...rows) => ({
  json: { features: rows.map(([street_address, rubbish_recycle_day, secondary_rubbish_day = null]) => (
    { properties: { street_address, rubbish_recycle_day, secondary_rubbish_day } })) },
});
export const alertsOf = (...alerts) => ({
  json: { data: alerts.map(([title, sent, textMessage = ''], i) => (
    { notificationId: i + 1, title, textMessage, notificationSendDate: Date.parse(sent) })) },
});
const quiet = alertsOf(['Parade', '2026-12-20T12:00:00Z']);

export const test = base.extend({
  // city is what the City's services answer, which a test can change at any
  // time. Each is what Playwright's route.fulfill takes, a function that
  // returns that for what was asked, or null for no connection.
  // eslint-disable-next-line no-empty-pattern -- Playwright needs one.
  city: async ({}, use) => {
    await use({
      ais: (address) => (address === HOME ? properties([HOME, 'FRI', 'TUE']) : { status: 404 }),
      carto: { json: { rows: [] } },
      relay: quiet,
      asked: [],
    });
  },

  page: async ({ page, city }, use) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (message) => {
      // Refused by the page's Content-Security-Policy, or a broken file.
      // Firefox reports a lost connection as this, without the address.
      const isOffline = message.text().includes('CORS request did not succeed');
      if (message.type() === 'error' && !isOffline && !/api\.phila|carto|relay|\/schedules\/|\/data\//.test(message.location().url)) {
        errors.push(message.text());
      }
    });
    const answer = (name, read) => async (route) => {
      const wanted = read(new URL(route.request().url()));
      city.asked.push([name, wanted]);
      const reply = await (typeof city[name] === 'function' ? city[name](wanted) : city[name]);
      return reply ? route.fulfill({ headers: { 'access-control-allow-origin': '*' }, ...reply }) : route.abort();
    };
    await page.route((url) => url.hostname !== 'localhost', (route) => route.abort());
    await page.route('https://api.phila.gov/**', answer('ais', (url) => decodeURIComponent(url.pathname.split('/').at(-1))));
    await page.route('https://phl.carto.com/**', answer('carto', (url) => url.searchParams.get('q')));
    await page.route('https://trash-relay.kyle5077.workers.dev/**', answer('relay', () => ''));
    await page.clock.install({ time: NOW });
    await use(page);
    base.expect(errors, 'errors on the page').toEqual([]);
  },
});

// visit opens the page with things already in the browser's storage.
export async function visit(page, stored = {}) {
  await page.addInitScript(([key, items]) => {
    // Only the first load: a later one has what the page kept.
    if (!sessionStorage.getItem('visited')) {
      sessionStorage.setItem('visited', 'yes');
      for (const [name, value] of Object.entries(items)) {
        localStorage.setItem(key + name, typeof value === 'string' ? value : JSON.stringify(value));
      }
    }
  }, [KEY, stored]);
  await page.goto('./');
}

export const kept = (page, name) => page.evaluate((key) => localStorage.getItem(key), KEY + name);
export const answer = (page) => page.locator('#result h2').first();
