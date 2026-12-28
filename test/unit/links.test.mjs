import assert from 'node:assert/strict';
import { test } from 'node:test';

import { webLink } from '../../site/lib/links.js';

test('only web links are kept', () => {
  assert.equal(webLink('https://bit.ly/x'), 'https://bit.ly/x');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'bit.ly/x', '', undefined]) {
    assert.equal(webLink(bad), '');
  }
});
