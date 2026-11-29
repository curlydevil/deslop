import { test } from 'node:test';
import assert from 'node:assert/strict';

import { circles } from '../../src/graph/components.js';
import { Graph } from '../../src/graph/graph.js';
import { Sample } from '../support/sample.js';

test('circles finds each circle and leaves out the rest', () => {
  // 0 -> 1 -> 2 -> 0, 2 -> 3, 3 -> 4 -> 3, 5 alone.
  const edges = [[1], [2], [0, 3], [4], [3], []];
  assert.deepEqual(circles(edges), [
    [0, 1, 2],
    [3, 4],
  ]);
});

test('circles survives a chain far longer than the call stack', () => {
  const length = 200_000;
  const edges = Array.from({ length }, (_, i) => (i + 1 < length ? [i + 1] : [0]));
  const found = circles(edges);
  assert.equal(found.length, 1);
  assert.equal(found[0]!.length, length);
});

test('a method written anywhere is part of its type, and things that use each other are a tangle', () => {
  const sample = new Sample();
  const [a, b] = [sample.module('a'), sample.module('b')];
  const tasks = sample.item(a, 'Tasks', 'Type');
  const timers = sample.item(b, 'Timers', 'Type');
  // `impl Timers { fn fire(&mut self, tasks: &mut Tasks) }`, written in `a`.
  const fire = sample.member(timers, a, 'Timers::fire', 'Function');
  const spawn = sample.member(tasks, a, 'Tasks::spawn', 'Function');
  sample.refer(fire, tasks);
  sample.refer(spawn, timers);
  const graph = new Graph(sample.model);
  const ofFire = graph.thingOf[fire]!;
  assert.equal(graph.things[ofFire]!.item, timers);
  assert.equal(graph.things[ofFire]!.home, b);
  assert.equal(graph.tangles.length, 1);
  assert.equal(graph.tangles[0]!.length, 2);
});

test("a use of a wrapper is a use of what is behind it, and its own body is no one's use", () => {
  const sample = new Sample();
  const [a, b] = [sample.module('a'), sample.module('b')];
  const queue = sample.item(a, 'Queue', 'Type');
  const inner = sample.item(a, 'Inner', 'Type');
  const items = sample.member(inner, a, 'Inner::items', 'Field');
  const field = sample.member(queue, a, 'Queue::inner', 'Field');
  // `fn items(&self) -> &Vec<u32> { &self.items }`
  const getter = sample.member(inner, a, 'Inner::items', 'Function');
  // `fn items(&self) -> &Vec<u32> { self.inner.items() }`
  const forwarder = sample.member(queue, a, 'Queue::items', 'Function');
  sample.model.wrappers.set(getter, { kind: 'Accessor', lent: [items], copied: [], toRead: true });
  sample.model.wrappers.set(forwarder, { kind: 'Forwarder', target: getter, fields: [field] });
  sample.refer(getter, items);
  sample.refer(forwarder, field);
  sample.refer(forwarder, getter);
  const report = sample.item(b, 'report', 'Function');
  sample.refer(report, forwarder);
  const graph = new Graph(sample.model);
  const used = graph.uses.map((u) => [u.item, u.through]);
  assert.deepEqual(used, [
    [field, forwarder],
    [items, forwarder],
  ]);
  const reporter = graph.thingOf[report];
  assert.ok(graph.uses.every((u) => u.user === reporter));
});

test('test code and modules are no things', () => {
  const sample = new Sample();
  const a = sample.module('a');
  const tests = sample.module('a::tests');
  sample.model.tree.node(tests).test = true;
  const kept = sample.item(a, 'Kept', 'Type');
  const probe = sample.item(tests, 'probe', 'Function');
  const module = sample.item(a, 'tests', 'Module');
  const graph = new Graph(sample.model);
  assert.notEqual(graph.thingOf[kept], undefined);
  assert.equal(graph.thingOf[probe], undefined);
  assert.equal(graph.thingOf[module], undefined);
});
