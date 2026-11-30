import { test } from 'node:test';
import assert from 'node:assert/strict';

import { checkLayout, holders } from '../../src/lints/layout.js';
import type { NodeId } from '../../src/model/tree.js';
import { withSlashes } from '../../src/paths.js';
import { Sample } from '../support/sample.js';

/** Single-letter names, from `a`, as many as `count`. */
const letters = (count: number) => 'abcdefghijklmnopqrstuvwxyz'.slice(0, count).split('');

/** A sample whose package, `p`, has its root at `src/lib.rs`, and the package's node. */
function packageP(): [Sample, NodeId] {
  const sample = new Sample();
  const tree = sample.model.tree;
  const p = tree.child(tree.root(), 'Package', 'p');
  sample.file(p, 'src/lib.rs', 1);
  return [sample, p];
}

const keys = (sample: Sample, scope?: NodeId) =>
  checkLayout(sample.model, scope).map((d) => `${d.lint} ${d.key}`);

test('a directory of more than fifteen files and directories is wide', () => {
  const [sample] = packageP();
  for (const name of letters(14)) sample.module(name);
  assert.deepEqual(keys(sample), []);
  sample.module('o::p');
  const diagnostics = checkLayout(sample.model, undefined);
  assert.equal(diagnostics.length, 1);
  const wide = diagnostics[0]!;
  assert.equal(wide.key, 'src/');
  assert.equal(wide.message, '`src/` is wide: it holds 16 files and directories, more than 15');
  assert.deepEqual(wide.location, { file: 'src/lib.rs', line: 1 });
  assert.deepEqual(wide.notes, [
    '15 files: a.rs, b.rs, c.rs, d.rs, e.rs, f.rs, g.rs, +8 more',
    '1 directory: o/',
  ]);
  assert.deepEqual(wide.picture, { kind: 'Bar', label: 'holds', length: 16, most: 15 });
});

test('a wide directory is found where its modules are declared', () => {
  const [sample] = packageP();
  const store = sample.module('store');
  for (const name of letters(16)) {
    sample.file(store, `src/store/${name}.rs`, 1);
    sample.file(store, `tests/${name}.rs`, 1);
  }
  const location = (key: string) => checkLayout(sample.model, undefined).find((d) => d.key === key)?.location;
  assert.deepEqual(location('src/store/'), { file: 'src/store.rs', line: 1 });
  assert.equal(location('tests/'), undefined);
  sample.file(store, 'src/store/mod.rs', 1);
  assert.deepEqual(location('src/store/'), { file: 'src/store/mod.rs', line: 1 });
});

test('a wide TypeScript or JavaScript directory is found at its index file', () => {
  const [sample] = packageP();
  const store = sample.module('store');
  for (const name of letters(16)) sample.file(store, `src/store/${name}.ts`, 1);
  const location = () => checkLayout(sample.model, undefined).find((d) => d.key === 'src/store/')?.location;
  // The sample's `src/store.rs` is beside it; a file in it comes first.
  assert.deepEqual(location(), { file: 'src/store.rs', line: 1 });
  sample.file(store, 'src/store/index.d.ts', 1);
  assert.deepEqual(location(), { file: 'src/store.rs', line: 1 });
  sample.file(store, 'src/store/index.tsx', 1);
  assert.deepEqual(location(), { file: 'src/store/index.tsx', line: 1 });
});

test('a directory holds its files whichever separator the platform writes', () => {
  for (const separator of ['/', '\\']) {
    const [sample] = packageP();
    const store = sample.module('store');
    for (const name of letters(16)) {
      const written = `src${separator}store${separator}${name}.rs`;
      sample.file(store, withSlashes(written, separator), 1);
    }
    assert.deepEqual(keys(sample), ['wide-directory src/store/']);
  }
});

test('a file of more than 2000 lines is long', () => {
  const [sample, p] = packageP();
  sample.file(p, 'src/table.rs', 2_000);
  assert.deepEqual(keys(sample), []);
  sample.model.files[sample.model.files.length - 1]!.lines = 2_001;
  const diagnostics = checkLayout(sample.model, undefined);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0]!.key, 'src/table.rs');
  assert.equal(diagnostics[0]!.message, '`src/table.rs` is long: it has 2001 lines, more than 2000');
  assert.deepEqual(diagnostics[0]!.picture, { kind: 'Bar', label: 'lines', length: 2001, most: 2000 });
});

test('a wide directory concerns what is below it, and a long file its module', () => {
  const [sample, p] = packageP();
  const modules = letters(15).map((name) => sample.module(name));
  sample.model.files[1]!.lines = 2_001;
  const tree = sample.model.tree;
  const q = tree.child(tree.root(), 'Package', 'q');
  sample.file(q, 'q/src/lib.rs', 1);
  const both = ['long-file src/a.rs', 'wide-directory src/'];
  assert.deepEqual(keys(sample), both);
  assert.deepEqual(keys(sample, p), both);
  assert.deepEqual(keys(sample, modules[0]), both);
  assert.deepEqual(keys(sample, modules[1]), ['wide-directory src/']);
  assert.deepEqual(keys(sample, q), []);
});

test('a path is held by each directory above it', () => {
  assert.deepEqual(holders('src/lint/cycles.rs'), [
    ['', 'src/'],
    ['src', 'lint/'],
    ['src/lint', 'cycles.rs'],
  ]);
  assert.deepEqual(holders('build.rs'), [['', 'build.rs']]);
});
