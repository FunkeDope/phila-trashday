import assert from 'node:assert/strict';
import { test } from 'node:test';

import { displayAddress, expandType, normalizeAddress } from '../../site/address/address.js';

test('addresses are written the way the city does', () => {
  assert.equal(normalizeAddress(' 1830 fitzwater  Street '), '1830 FITZWATER ST');
  assert.equal(normalizeAddress('1100 south 9th st.'), '1100 S 9TH ST');
  assert.equal(displayAddress('1100 S 9TH ST'), '1100 S 9th St');
  assert.equal(normalizeAddress('800 North Street'), '800 NORTH ST');
  assert.equal(normalizeAddress('800 north broad street'), '800 N BROAD ST');
});

test('a city, state and ZIP code are left off', () => {
  for (const typed of [
    '1830 Fitzwater St, Philadelphia, PA 19146', '1830 Fitzwater St Philadelphia', '1830 Fitzwater St., Phila. PA', '1830 fitzwater street,philadelphia,pa 19146-1234,', '1830 Fitzwater St,',
  ]) {
    assert.equal(normalizeAddress(typed), '1830 FITZWATER ST', typed);
  }
  // It's only the city at the end, after something.
  assert.equal(normalizeAddress('100 Philip St'), '100 PHILIP ST');
  assert.equal(normalizeAddress('philadelphia'), 'PHILADELPHIA');
});

test('words that every object has a property for are only words', () => {
  assert.equal(normalizeAddress('1 constructor street'), '1 CONSTRUCTOR ST');
  assert.equal(expandType('CONSTRUCTOR'), 'CONSTRUCTOR');
});

test('a letter after the number stays a capital', () => {
  assert.equal(displayAddress('1500R N 18TH ST'), '1500R N 18th St');
});

test('street types are spelled out', () => {
  assert.equal(expandType('ST'), 'STREET');
  assert.equal(expandType('BROAD'), 'BROAD');
});
