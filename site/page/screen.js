// What's under the search box: one of the prompt for an address, the loader,
// an error, a choice of addresses, or the answer.

import { displayAddress } from '../address/address.js';
import { savedName } from '../designs/controls.js';
import { h } from '../lib/dom.js';

const TITLE = 'Philly trash day';

// How many addresses to offer when one could mean several.
export const MAX_CHOICES = 10;

// How long the loader turns before it says it's still going. The City's
// lookup can take 20 seconds to give up.
const STILL_MS = 5000;

const $ = (id) => document.getElementById(id);
const main = document.querySelector('main');

// still is the timer that changes the loader's line when a lookup is slow.
let still = 0;

// clear hides everything below the search.
function clear() {
  clearTimeout(still);
  main.classList.remove('busy', 'holding');
  $('result').removeAttribute('aria-busy');
  $('show').disabled = false;
  for (const id of ['loading', 'intro', 'result', 'choices', 'search-error']) {
    $(id).hidden = true;
  }
  $('announcement').textContent = '';
  document.title = TITLE;
}

// showIntro asks for an address, and offers the saved ones.
export function showIntro(saved, choose) {
  clear();
  $('intro').hidden = false;
  $('intro-saved').hidden = saved.length === 0;
  $('intro-saved').replaceChildren(...saved.map((a) => h('button', { type: 'button', onclick: () => choose(a.id) }, savedName(a))));
}

// showLoading shows the loader for an address, in place of whatever was there.
export function showLoading(address) {
  const held = !$('result').hidden;
  clear();
  // The last result stays where it is, unseen (style.css), so the page keeps
  // its height and the footer stays put until the next one replaces it.
  $('result').hidden = !held;
  $('result').setAttribute('aria-busy', 'true');
  main.classList.add('busy');
  main.classList.toggle('holding', held);
  $('show').disabled = true;
  const name = displayAddress(address);
  $('loading-text').textContent = `Looking up ${name}…`;
  $('announcement').textContent = `Looking up ${name}…`;
  $('loading').hidden = false;
  still = setTimeout(() => {
    $('loading-text').textContent = `Still looking up ${name}…`;
  }, STILL_MS);
}

export function showError(message) {
  clear();
  $('search-error').hidden = false;
  $('search-error').textContent = message;
}

// showChoices asks which of several properties was meant.
export function showChoices(properties, choose) {
  clear();
  $('choices').hidden = false;
  $('choices-more').hidden = properties.length <= MAX_CHOICES;
  $('choices-list').replaceChildren(...properties.slice(0, MAX_CHOICES).map((p) => (
    h('button', { type: 'button', onclick: () => choose(p) }, displayAddress(p.address)))));
}

// showResult shows the answer for an address, as a design drew it.
export function showResult(address, drawn) {
  const result = $('result');
  clear();
  result.replaceChildren(...[drawn].flat());
  result.hidden = false;
  // A screen reader is told the answer, since the focus isn't on it. The
  // announcement is always there: one that appears already filled is missed.
  $('announcement').textContent = result.querySelector('h2, .none').textContent;
  document.title = `${address}: ${TITLE}`;
}

// The parts of an answer that can have the focus, in the order they're in.
const controls = () => [...$('result').querySelectorAll('a, button, input, select, summary')];
const nameOf = (control) => control.getAttribute('aria-label') ?? control.textContent;

// updateResult shows the same address's answer drawn again. What the person
// had open stays open, and what had the focus, or had been typed, still does.
export function updateResult(address, drawn) {
  const result = $('result');
  const opened = [...result.querySelectorAll('details[open]')].map((d) => d.classList[0]);
  const pressed = result.querySelector('[aria-pressed="true"]')?.textContent;
  const typed = result.querySelector('.saved-controls input')?.value;
  const at = controls().indexOf(document.activeElement);
  const wanted = at >= 0 && nameOf(document.activeElement);

  showResult(address, drawn);

  for (const name of opened) {
    result.querySelector(`details.${name}`)?.setAttribute('open', '');
  }
  if (pressed) {
    [...result.querySelectorAll('[aria-pressed]')].find((day) => day.textContent === pressed)?.click();
  }
  const input = result.querySelector('.saved-controls input');
  if (typed && input) {
    input.value = typed;
  }
  if (at >= 0) {
    // Several links are only called "Source", so the same place is best.
    const now = controls();
    [now[at], ...now].find((control) => control && nameOf(control) === wanted)?.focus({ preventScroll: true });
  }
}

// focusSaved puts the focus back on the controls for the saved address, once
// drawing them again has taken it away.
export function focusSaved() {
  $('result').querySelector('.saved-controls')?.focus({ preventScroll: true });
}
