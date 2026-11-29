import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Graph } from '../../src/graph/graph.js';
import { checkLeaks } from '../../src/lints/leaks.js';
import type { ItemId, Wrapper } from '../../src/model/model.js';
import { Sample } from '../support/sample.js';

/**
 * `RunQueue { items, head, limit }` in `queue`, whose `full(&self)` reads
 * every field, and a scheduler in `sched` whose `admit` uses `items`.
 */
function queue(): { sample: Sample; admit: ItemId; head: ItemId } {
  const sample = new Sample();
  const [queueModule, sched] = [sample.module('queue'), sample.module('sched')];
  const runQueue = sample.item(queueModule, 'RunQueue', 'Type');
  const [items, head, limit] = ['items', 'head', 'limit'].map((field) =>
    sample.member(runQueue, queueModule, `RunQueue::${field}`, 'Field'),
  ) as [ItemId, ItemId, ItemId];
  const full = sample.member(runQueue, queueModule, 'RunQueue::full', 'Function');
  sample.model.items[full]!.takesSelf = true;
  for (const field of [items, head, limit]) sample.refer(full, field);
  const admit = sample.item(sched, 'admit', 'Function');
  sample.refer(admit, items);
  return { sample, admit, head };
}

const run = (sample: Sample) => checkLeaks(sample.model, new Graph(sample.model), undefined);
const keys = (sample: Sample) => run(sample).map((d) => d.key).sort();

test('a field an outsider uses leaks from a type that guards its others', () => {
  const { sample } = queue();
  assert.deepEqual(keys(sample), ['p::queue::RunQueue::items']);
  const [leak] = run(sample);
  assert.equal(leak!.message, '`RunQueue::items` is known outside `RunQueue`: 1 place in 1 module');
  assert.deepEqual(leak!.notes, ['src/sched.rs:4:1: `p::sched::admit`']);
  assert.deepEqual(leak!.location, { file: 'src/sched.rs', line: 4 });
  assert.deepEqual(leak!.picture, {
    kind: 'Spread',
    owner: 'p::queue::RunQueue',
    field: 'items',
    modules: [[1, 'p::sched']],
    others: ['kept: head, limit'],
  });
});

test('a getter is seen through, and free code in the same file is an outsider', () => {
  const { sample, admit, head } = queue();
  const queueModule = sample.model.items[head]!.owner;
  const runQueue = sample.model.items[head]!.parent!;
  const getter = sample.member(runQueue, queueModule, 'RunQueue::head', 'Function');
  sample.refer(getter, head);
  const handsOut = (copies: boolean): Wrapper => ({
    kind: 'Accessor',
    lent: copies ? [] : [head],
    copied: copies ? [head] : [],
    toRead: true,
  });
  sample.model.wrappers.set(getter, handsOut(false));
  const drained = sample.item(queueModule, 'drained', 'Function');
  sample.refer(drained, getter);
  sample.refer(admit, getter);
  assert.deepEqual(keys(sample), ['p::queue::RunQueue::head', 'p::queue::RunQueue::items']);
  const leak = run(sample).find((d) => d.key.endsWith('::head'))!;
  assert.ok(leak.notes.some((note) => note.endsWith(', through `RunQueue::head`')), leak.notes.join('\n'));
  // `fn head(&self) -> usize { self.head }` hands out a copy.
  sample.model.wrappers.set(getter, handsOut(true));
  assert.deepEqual(keys(sample), ['p::queue::RunQueue::items']);
});

test('a borrow a getter lends is no leak where its caller only reads it', () => {
  const { sample, admit, head } = queue();
  const queueModule = sample.model.items[head]!.owner;
  const runQueue = sample.model.items[head]!.parent!;
  // `fn head(&self) -> &Head { &self.head }`
  const getter = sample.member(runQueue, queueModule, 'RunQueue::head', 'Function');
  sample.refer(getter, head);
  sample.model.wrappers.set(getter, { kind: 'Accessor', lent: [head], copied: [], toRead: true });
  // `*queue.head()`
  sample.read(admit, getter);
  assert.deepEqual(keys(sample), ['p::queue::RunQueue::items']);
  // `queue.head().advance()`
  sample.refer(admit, getter);
  assert.deepEqual(keys(sample), ['p::queue::RunQueue::head', 'p::queue::RunQueue::items']);
});

test('taking a copy of a field is no leak, but the field is not kept', () => {
  const { sample, admit, head } = queue();
  sample.read(admit, head);
  assert.deepEqual(keys(sample), ['p::queue::RunQueue::items']);
  const limit = head + 1;
  sample.read(admit, limit);
  assert.deepEqual(keys(sample), []);
});

test('a marker field is not one a type keeps', () => {
  const { sample, admit, head } = queue();
  const limit = head + 1;
  sample.refer(admit, head);
  const queueModule = sample.model.items[head]!.owner;
  const runQueue = sample.model.items[head]!.parent!;
  const marker = sample.member(runQueue, queueModule, 'RunQueue::_owner', 'Field');
  sample.model.items[marker]!.holdsNothing = true;
  assert.deepEqual(keys(sample), ['p::queue::RunQueue::head', 'p::queue::RunQueue::items']);
  sample.refer(admit, limit);
  assert.deepEqual(keys(sample), []);
});

test('a type that keeps nothing, or does nothing, guards nothing', () => {
  const kept = queue();
  kept.sample.refer(kept.admit, kept.head);
  kept.sample.refer(kept.admit, kept.head + 1);
  assert.deepEqual(keys(kept.sample), []);
  const idle = queue();
  for (const item of idle.sample.model.items) item.takesSelf = false;
  assert.deepEqual(keys(idle.sample), []);
});

test('a type in a tangle with its user lets it in', () => {
  const { sample, admit } = queue();
  const runQueue = sample.named('RunQueue');
  // `RunQueue` knows `admit`, which knows it back.
  sample.refer(runQueue, admit);
  assert.deepEqual(keys(sample), []);
});

test('more than seven modules are summed into one line', () => {
  const { sample } = queue();
  const items = sample.named('RunQueue::items');
  for (let i = 0; i < 9; i++) {
    const module = sample.module(`user${i}`);
    const fn = sample.item(module, `use${i}`, 'Function');
    sample.refer(fn, items);
    if (i < 2) sample.refer(fn, items);
  }
  const [leak] = run(sample);
  assert.equal(leak!.message, '`RunQueue::items` is known outside `RunQueue`: 12 places in 10 modules');
  assert.equal(leak!.notes.length, 8);
  assert.equal(leak!.notes[7], 'and 5 more places');
  assert.equal(leak!.picture.kind, 'Spread');
  if (leak!.picture.kind !== 'Spread') return;
  assert.deepEqual(leak!.picture.modules, [
    [2, 'p::user0'],
    [2, 'p::user1'],
    [1, 'p::sched'],
    [1, 'p::user2'],
    [1, 'p::user3'],
    [1, 'p::user4'],
    [1, 'p::user5'],
    [3, 'in 3 more modules'],
  ]);
});
