import { answer, expect, HOME, kept, properties, test, visit } from './site.mjs';

const BROAD = { json: { rows: [{ location: '1500 N BROAD ST' }, { location: '1500 S BROAD ST' }, { location: '1500 SPRUCE ST' }] } };
const NOTE = '#suggest-note';

test('a first visit asks for an address, and shows its answer', async ({ page }) => {
  await visit(page);
  await expect(page.getByText('Enter your address.')).toBeVisible();
  await expect(page.locator('#loading')).toBeHidden();
  await page.getByLabel('Your address').fill('1216 palethorp street, Philadelphia, PA 19122');
  await page.keyboard.press('Enter');
  await expect(answer(page)).toHaveText(/Put Trash and Recycling Out\s+Friday Night \(Jan\s1,\sin\s4\sDays\)/);
  await expect(page.getByLabel('Your address')).toHaveValue('1216 Palethorp St');
  await expect(page).toHaveTitle('1216 Palethorp St: Philly trash day');
  expect(await kept(page, 'address')).toBe(HOME);
});

test('a suggestion can be picked with the keyboard', async ({ page, city }) => {
  city.carto = BROAD;
  city.ais = properties(['1500 S BROAD ST', 'WED', 'SAT']);
  await visit(page);
  const box = page.getByLabel('Your address');
  await box.fill('1500 broad');
  const options = page.getByRole('option');
  await expect(options).toHaveText(['1500 N Broad St', '1500 S Broad St']);
  await expect(box).toHaveAttribute('aria-expanded', 'true');
  await box.press('ArrowDown');
  await box.press('ArrowDown');
  await box.press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(box).toHaveAttribute('aria-activedescendant', 'suggestion-1');
  await box.press('Enter');
  await expect(box).toHaveValue('1500 S Broad St');
  await expect(answer(page)).toBeVisible();
  expect(city.asked).toContainEqual(['ais', '1500 S BROAD ST']);
});

test('a suggestion can be clicked, and Escape only closes the list', async ({ page, city }) => {
  city.carto = BROAD;
  city.ais = properties(['1500 SPRUCE ST', 'MON']);
  await visit(page);
  const box = page.getByLabel('Your address');
  await box.fill('1500 sp');
  await expect(page.getByRole('listbox')).toBeVisible();
  await box.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(box).toHaveValue('1500 sp');
  await box.fill('1500 spr');
  await page.getByRole('option', { name: '1500 Spruce St' }).click();
  await expect(answer(page)).toBeVisible();
});

test('an address that could be several asks which', async ({ page, city }) => {
  city.ais = (address) => properties(...(address === '1500 BROAD ST' ? [['1500 N BROAD ST', 'MON', 'THU'], ['1500 S BROAD ST', 'WED', 'SAT']] : [[address, 'WED', 'SAT']]));
  await visit(page);
  await page.getByLabel('Your address').fill('1500 broad st');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Which one?' }).getByRole('button')).toHaveText(['1500 N Broad St', '1500 S Broad St']);
  await page.getByRole('button', { name: '1500 S Broad St' }).click();
  await expect(answer(page)).toBeVisible();
  expect(await kept(page, 'address')).toBe('1500 S BROAD ST');
});

test('an address with a direction the City doesn’t have is offered without it', async ({ page, city }) => {
  city.ais = (address) => (address === '1216 PENNOCK ST' ? properties(['1216 PENNOCK ST', 'MON']) : { status: 404 });
  await visit(page);
  await page.getByLabel('Your address').fill('1216 n pennock st');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '1216 Pennock St' }).click();
  await expect(answer(page)).toBeVisible();
});

for (const [name, ais, message] of [
  ['an unknown address', { status: 404 }, 'The City has no property at 1 Fake St. Write it like 1830 Fitzwater St.'],
  ['an address without a trash day', properties(['1 FAKE ST', null]), 'The City lists no trash day for 1 Fake St.'],
  ['records that don’t answer', { status: 503 }, 'The City’s address records didn’t answer. Try again in a few minutes.'],
  ['no connection', null, 'The City’s address records didn’t answer. Try again in a few minutes.'],
]) {
  test(`${name} says so`, async ({ page, city }) => {
    city.ais = ais;
    await visit(page);
    await page.getByLabel('Your address').fill('1 fake st');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toHaveText(message);
    await expect(page.locator('#loading')).toBeHidden();
    // Typing again puts the message away.
    await page.getByLabel('Your address').fill('1 ');
    await expect(page.getByRole('alert')).toBeHidden();
  });
}

test('an empty search asks for an address', async ({ page }) => {
  await visit(page);
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter an address, like 1830 Fitzwater St.');
});

test('a slow lookup keeps saying so, and a later address wins', async ({ page, city }) => {
  let answerSlow;
  city.ais = (address) => (address === '1 SLOW ST'
    ? new Promise((resolve) => { answerSlow = () => resolve(properties(['1 SLOW ST', 'MON'])); })
    : properties([address, 'FRI', 'TUE']));
  await visit(page);
  const box = page.getByLabel('Your address');
  await box.fill('1 slow st');
  await box.press('Enter');
  await expect(page.locator('#loading')).toHaveText('Looking up 1 Slow St…');
  await page.clock.runFor(5000);
  await expect(page.locator('#loading')).toHaveText('Still looking up 1 Slow St…');
  await box.fill('2 fast st');
  await box.press('Enter');
  await expect(answer(page)).toBeVisible();
  answerSlow();
  await page.clock.runFor(1000);
  await expect(box).toHaveValue('2 Fast St');
  await expect(page).toHaveTitle(/^2 Fast St/);
});

test('it says when nothing matches, and when it can’t suggest', async ({ page, city }) => {
  await visit(page);
  const box = page.getByLabel('Your address');
  await box.fill('9999 nowhere');
  await expect.poll(async () => { await page.clock.runFor(600); return page.locator(NOTE).textContent(); }).toBe('The City has no address starting with “9999 nowhere”. Check the number and direction.');
  city.carto = { status: 500 };
  city.ais = { status: 500 };
  await box.fill('8888 nowhere');
  await expect.poll(async () => { await page.clock.runFor(5000); return page.locator(NOTE).textContent(); }).toBe('No suggestions right now. Type the full address and search.');
});

test('the address on screen comes back if the box is left empty', async ({ page }) => {
  await visit(page, { address: HOME });
  await expect(answer(page)).toBeVisible();
  const box = page.getByLabel('Your address');
  await box.focus();
  await box.fill('');
  await box.blur();
  await expect(box).toHaveValue('1216 Palethorp St');
});
