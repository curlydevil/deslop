import { test } from 'node:test';
import assert from 'node:assert/strict';

import { check, resolveNode } from '../../src/lints/check.js';
import { lintOrder, parseLint, LINTS } from '../../src/lints/diagnostic.js';
import { Sample } from '../support/sample.js';

test('every lint runs, and reports are sorted by lint, then key', () => {
  const sample = new Sample();
  const [kinds, socket] = [sample.module('kinds'), sample.module('socket')];
  const stream = sample.item(kinds, 'Stream', 'Type');
  const open = sample.item(socket, 'open', 'Function');
  sample.refer(stream, open);
  sample.refer(open, stream);
  sample.file(kinds, 'src/zz.rs', 2_001);
  sample.file(kinds, 'src/aa.rs', 2_001);
  const reported = check(sample.model).map((d) => `${d.lint} ${d.key}`);
  assert.deepEqual(reported, [
    'module-cycle p::kinds,p::socket',
    'tangle p::kinds::Stream,p::socket::open',
    'long-file src/aa.rs',
    'long-file src/zz.rs',
  ]);
});

test('a scope is a package or module, by its name or with `-` for `_`', () => {
  const sample = new Sample();
  const store = sample.module('store_table');
  assert.equal(resolveNode(sample.model, 'p::store_table'), store);
  assert.equal(resolveNode(sample.model, 'p::store-table'), store);
  assert.equal(resolveNode(sample.model, 'p'), sample.module(''));
  assert.equal(resolveNode(sample.model, '.'), undefined);
  assert.equal(resolveNode(sample.model, 'p::nothing'), undefined);
});

test('lints are named and ordered as the original names and orders them', () => {
  assert.deepEqual([...LINTS], [
    'module-cycle',
    'tangle',
    'field-leak',
    'shallow-module',
    'wide-directory',
    'long-file',
  ]);
  assert.equal(lintOrder('tangle'), 1);
  assert.equal(parseLint('field-leak'), 'field-leak');
  assert.equal(parseLint('chatty-seam'), undefined);
});
