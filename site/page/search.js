// The address search box: a combobox over the city's records.

import { displayAddress, normalizeAddress } from '../address/address.js';
import { lookup, lookupSimilar } from '../address/ais.js';
import { Suggester } from '../address/suggest.js';
import { h } from '../lib/dom.js';
import { MAX_CHOICES } from './screen.js';

// How long to wait for more typing before asking the city's lookup.
const LOOKUP_PAUSE_MS = 500;

// How long a search goes on before the box says so.
const SLOW_MS = 400;

const pause = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

export const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

// finder returns a function that finds the addresses that fit what's been
// typed, or null if there isn't enough to go on. isCurrent tells whether the
// answer is still wanted.
export function finder(suggester = new Suggester(), { ask = lookup, askSimilar = lookupSimilar, wait = LOOKUP_PAUSE_MS } = {}) {
  return async (query, isCurrent) => {
    let addresses = [];
    let failure = null;
    try {
      addresses = await suggester.suggest(query);
    } catch (err) {
      // The city's lookup below may still know it.
      failure = err;
    }
    if (addresses === null || addresses.length > 0) {
      return addresses;
    }
    // Some addresses aren't in the property records, like a building's second
    // entrance. The city's lookup knows them, but only once they're complete,
    // so it's asked after a pause.
    await pause(wait);
    if (!isCurrent()) {
      return null;
    }
    try {
      const address = normalizeAddress(query);
      const properties = await ask(address);
      addresses = (properties.length > 0 ? properties : await askSimilar(address)).slice(0, MAX_CHOICES).map((p) => p.address);
    } catch (err) {
      failure ??= err;
    }
    // Finding none only means there are none if the records answered.
    if (addresses.length === 0 && failure) {
      throw failure;
    }
    return addresses;
  };
}

// wireSearch runs the search box. shown returns the address on screen, or an
// empty string; choose is given the address to look up, and an empty one if
// nothing was typed and there's nothing on screen.
export function wireSearch({ shown, choose }) {
  const $ = (id) => document.getElementById(id);
  const input = $('address');
  const list = $('suggestions');
  const note = $('suggest-note');
  const find = finder();
  let options = [];
  let active = -1;
  // searches counts what's been typed or closed, so an answer that arrives
  // after either is ignored.
  let searches = 0;

  function close() {
    searches++;
    list.hidden = true;
    note.textContent = '';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function highlight(i) {
    active = i;
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === i)));
    if (i < 0) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const li = list.children[i];
    input.setAttribute('aria-activedescendant', li.id);
    // Only the list scrolls, not the page.
    if (li.offsetTop < list.scrollTop) {
      list.scrollTop = li.offsetTop;
    } else if (li.offsetTop + li.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = li.offsetTop + li.offsetHeight - list.clientHeight;
    }
  }

  function pick(address) {
    input.value = displayAddress(address);
    leave();
    choose(address);
  }

  function open(addresses) {
    options = addresses;
    list.replaceChildren(...addresses.map((address, i) => h('li', {
      id: `suggestion-${i}`,
      role: 'option',
      'aria-selected': 'false',
      onclick: () => pick(address),
      onpointermove: (e) => {
        if (e.pointerType === 'mouse' && active !== i) {
          highlight(i);
        }
      },
    }, displayAddress(address))));
    list.hidden = false;
    list.scrollTop = 0;
    fit();
    input.setAttribute('aria-expanded', 'true');
    highlight(-1);
  }

  // fit keeps the list in what's left of the screen, if that's enough to use.
  // A phone's keyboard covers the page without making the window smaller, so
  // only the visual viewport has what can be seen.
  function fit() {
    const seen = window.visualViewport;
    const bottom = seen ? seen.offsetTop + seen.height : window.innerHeight;
    const room = bottom - input.getBoundingClientRect().bottom - 12;
    list.style.maxHeight = `min(22rem, ${Math.max(room, 150)}px)`;
  }
  window.visualViewport?.addEventListener('resize', () => {
    if (!list.hidden) {
      fit();
    }
  });

  // leave puts the keyboard away once an address is chosen, and shows the top
  // of the page, which a phone may have scrolled to make room for it.
  function leave() {
    close();
    input.blur();
    window.scrollTo(0, 0);
  }

  // Clicking the list, or its scrollbar, leaves the address focused.
  list.addEventListener('mousedown', (e) => e.preventDefault());

  input.addEventListener('input', async () => {
    $('search-error').hidden = true;
    $('choices').hidden = true;
    // A lookup may still be going, with the button off. What's typed now is
    // another address, and a form whose button is off ignores Enter as well.
    $('show').disabled = false;
    const search = ++searches;
    const isCurrent = () => search === searches;
    // The records can be slow, so it says when it's still looking.
    const slow = setTimeout(() => {
      if (isCurrent()) {
        note.textContent = 'Searching…';
      }
    }, SLOW_MS);
    let addresses = null;
    let hasFailed = false;
    try {
      addresses = await find(input.value, isCurrent);
    } catch {
      hasFailed = true;
    }
    clearTimeout(slow);
    if (!isCurrent()) {
      return;
    }
    if (addresses?.length > 0) {
      note.textContent = '';
      open(addresses);
      return;
    }
    close();
    if (hasFailed) {
      note.textContent = 'No suggestions right now. Type the full address and search.';
    } else if (addresses) {
      note.textContent = `The City has no address starting with “${input.value.trim()}”. Check the number and direction.`;
    }
  });

  input.addEventListener('keydown', (e) => {
    // While a word is being composed, the keys are for that.
    if (list.hidden || e.isComposing) {
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      highlight(Math.min(active + 1, options.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(Math.max(active - 1, 0));
    } else if (e.key === 'Enter' && active >= 0) {
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === 'Escape') {
      // Only the list closes. Browsers empty a search box on Escape.
      e.preventDefault();
      close();
    }
  });

  // The address being shown is still in the box, so typing starts over. With
  // a mouse it's selected. On a touch screen that brings up the cut and copy
  // menu, so the box is emptied, with the address left behind as a hint, and
  // filled in again if nothing is typed.
  const hint = input.placeholder;
  input.addEventListener('focus', () => {
    if (!isTouch()) {
      input.select();
    } else if (shown() && input.value === shown()) {
      input.placeholder = input.value;
      input.value = '';
    }
  });
  input.addEventListener('blur', () => {
    close();
    input.placeholder = hint;
    if (input.value.trim() === '') {
      input.value = shown();
    }
  });

  // Clearing keeps the keyboard up, to type another.
  $('clear').addEventListener('mousedown', (e) => e.preventDefault());
  $('clear').addEventListener('click', () => {
    input.value = '';
    input.dispatchEvent(new Event('input'));
    input.focus();
  });

  $('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const address = normalizeAddress(input.value);
    if (address !== '' || shown()) {
      leave();
    }
    // With nothing typed, the address already there stays.
    if (address !== '' || !shown()) {
      choose(address);
    }
  });

  // fill puts the address on screen in the box, unless it's being used.
  return function fill(address) {
    if (document.activeElement !== input) {
      input.value = address;
    }
  };
}
