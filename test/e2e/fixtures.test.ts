import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { project } from '../support/fixtures.js';

test('a variant is written over a fresh copy of its fixture', () => {
  const base = project('ts_field_leak');
  const ring = readFileSync(join(base, 'src/queue/ring.ts'), 'utf8');
  assert.match(ring, /items: number\[\] = \[\];/);

  const getters = project('ts_field_leak', 'getters');
  const changed = readFileSync(join(getters, 'src/queue/ring.ts'), 'utf8');
  assert.match(changed, /get items\(\): number\[\]/);
  // Files the variant does not hold are the base's.
  assert.ok(existsSync(join(getters, 'tsconfig.json')));
});

test('an unknown fixture or variant is an error', () => {
  assert.throws(() => project('no_such_family'));
  assert.throws(() => project('ts_field_leak', 'no_such_variant'));
});
