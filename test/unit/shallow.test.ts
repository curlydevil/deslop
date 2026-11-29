import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Graph } from '../../src/graph/graph.js';
import { checkShallow } from '../../src/lints/shallow.js';
import { Sample } from '../support/sample.js';

/** `store`, with a child module, whose `Store` has `shown` methods that `app` calls and `hidden` only `Store` calls. */
function store(shown: number, hidden: number): Sample {
  const sample = new Sample();
  const [storeModule, app] = [sample.module('store'), sample.module('app')];
  sample.module('store::table');
  const ty = sample.item(storeModule, 'Store', 'Type');
  const run = sample.item(app, 'run', 'Function');
  const helpers = Array.from({ length: hidden }, (_, i) =>
    sample.member(ty, storeModule, `Store::helper${i}`, 'Function'),
  );
  for (let i = 0; i < shown; i++) {
    const method = sample.member(ty, storeModule, `Store::m${i}`, 'Function');
    sample.refer(run, method);
    for (const helper of helpers) sample.refer(method, helper);
  }
  return sample;
}

/** `store`, with a child module, that hides nothing and shows `app` a type `T{i}` with `widths[i]` methods, and `free` free functions. */
function things(widths: number[], free: number): Sample {
  const sample = new Sample();
  const [storeModule, app] = [sample.module('store'), sample.module('app')];
  sample.module('store::table');
  const run = sample.item(app, 'run', 'Function');
  widths.forEach((width, t) => {
    const ty = sample.item(storeModule, `T${t}`, 'Type');
    for (let i = 0; i < width; i++) {
      const method = sample.member(ty, storeModule, `T${t}::m${i}`, 'Function');
      sample.refer(run, method);
    }
  });
  for (let i = 0; i < free; i++) {
    const fn = sample.item(storeModule, `f${i}`, 'Function');
    sample.refer(run, fn);
  }
  return sample;
}

/** Adds to `store` a free function `name` that `app` calls and whose code uses each of `types`. */
function knowing(sample: Sample, name: string, types: string[]): void {
  const storeModule = sample.module('store');
  const fn = sample.item(storeModule, name, 'Function');
  sample.refer(sample.named('run'), fn);
  for (const ty of types) sample.refer(fn, sample.named(ty));
}

const run = (sample: Sample) => checkShallow(sample.model, new Graph(sample.model), undefined);
const keys = (sample: Sample) => run(sample).map((d) => d.key);
const notes = (sample: Sample) => {
  const diagnostics = run(sample);
  assert.equal(diagnostics.length, 1);
  return diagnostics[0]!.notes;
};

test('a module that shows more than it hides, and more than seven, is shallow', () => {
  assert.deepEqual(keys(store(8, 8)), ['p::store']);
  const [diagnostic] = run(store(8, 8));
  assert.deepEqual(diagnostic!.picture, { kind: 'Lists', shown: 8, hidden: 8, lists: [['Store', 8]] });
  assert.equal(diagnostic!.message, '`p::store` is shallow: it shows 8 of its 16 functions');
  assert.deepEqual(diagnostic!.location, { file: 'src/store.rs', line: 1 });
  assert.deepEqual(keys(store(8, 9)), []);
  assert.deepEqual(keys(store(7, 0)), []);
});

test('seven is a limit on each list, not on their sum', () => {
  assert.deepEqual(keys(things([5, 5, 5], 0)), []);
  assert.deepEqual(keys(things([5, 4, 3], 1)), []);
  assert.deepEqual(keys(things([7, 7, 7, 7, 7, 7, 7], 0)), []);
  assert.deepEqual(keys(things([], 7)), []);
  assert.deepEqual(keys(things([], 8)), ['p::store']);
  assert.deepEqual(keys(things([8], 0)), ['p::store']);
});

test('the notes name each list that is too long, the things first, then the widest', () => {
  assert.deepEqual(notes(things([2, 8], 5)), [
    '`T1` shows 8 functions: T1::m0, T1::m1, T1::m2, T1::m3, T1::m4, T1::m5, T1::m6, +1 more',
  ]);
  assert.deepEqual(notes(things([8, 9, 9], 5)), [
    'shows 8 things: T1, T2, T0, f0, f1, f2, f3, +1 more',
    '`T1` shows 9 functions: T1::m0, T1::m1, T1::m2, T1::m3, T1::m4, T1::m5, T1::m6, +2 more',
    '`T2` shows 9 functions: T2::m0, T2::m1, T2::m2, T2::m3, T2::m4, T2::m5, T2::m6, +2 more',
    '`T0` shows 8 functions: T0::m0, T0::m1, T0::m2, T0::m3, T0::m4, T0::m5, T0::m6, +1 more',
  ]);
  assert.deepEqual(notes(things([1], 7)), ['shows 8 things: T0, f0, f1, f2, f3, f4, f5, +1 more']);
});

test('a free function is on the list of each type of the module it knows', () => {
  const one = things([6], 0);
  knowing(one, 'fa', ['T0']);
  knowing(one, 'fb', ['T0']);
  assert.deepEqual(keys(one), ['p::store']);
  assert.deepEqual(keys(things([6], 2)), []);

  const two = things([6, 6], 0);
  knowing(two, 'both', ['T0', 'T1']);
  knowing(two, 'first', ['T0']);
  knowing(two, 'second', ['T1']);
  assert.deepEqual(notes(two), [
    '`T0` shows 8 functions: T0::m0, T0::m1, T0::m2, T0::m3, T0::m4, T0::m5, both, +1 more',
    '`T1` shows 8 functions: T1::m0, T1::m1, T1::m2, T1::m3, T1::m4, T1::m5, both, +1 more',
  ]);
});

test('a free function that knows no type of the module is a thing of its own', () => {
  const sample = things([], 7);
  const app = sample.module('app');
  sample.item(app, 'Outside', 'Type');
  knowing(sample, 'e', ['Outside']);
  assert.deepEqual(notes(sample), ['shows 8 things: e, f0, f1, f2, f3, f4, f5, +1 more']);
});

test('lists that share a free function never make a module shallow that shows seven', () => {
  const sample = things([0, 0, 0, 0, 0, 0, 0, 0], 0);
  knowing(sample, 'build', Array.from({ length: 8 }, (_, t) => `T${t}`));
  assert.deepEqual(keys(sample), []);
});

test("wrappers count for nothing, and a method counts at its type's home", () => {
  const sample = store(8, 8);
  const ty = 0;
  const [storeModule, app] = [sample.module('store'), sample.module('app')];
  // Eight private forwarders hide nothing.
  for (let i = 0; i < 8; i++) {
    const forwarder = sample.member(ty, storeModule, `Store::pad${i}`, 'Function');
    sample.model.wrappers.set(forwarder, { kind: 'Forwarder', target: 3, fields: [] });
  }
  // A method written in `app` is still the store's.
  const moved = sample.member(ty, app, 'Store::moved', 'Function');
  sample.refer(1, moved);
  const diagnostics = run(sample);
  assert.equal(diagnostics[0]!.message, '`p::store` is shallow: it shows 9 of its 17 functions');
});

test('a leaf module is not judged, and functions required by a contract are not counted', () => {
  const sample = new Sample();
  const [leaf, app] = [sample.module('leaf'), sample.module('app')];
  const run_ = sample.item(app, 'run', 'Function');
  for (let i = 0; i < 9; i++) sample.refer(run_, sample.item(leaf, `f${i}`, 'Function'));
  // Only the package is judged, and it shows nothing: `app` is inside it.
  assert.deepEqual(keys(sample), []);

  const contract = store(8, 0);
  for (const item of contract.model.items) {
    if (item.name.startsWith('Store::m')) item.traitImpl = true;
  }
  assert.deepEqual(keys(contract), []);
});
