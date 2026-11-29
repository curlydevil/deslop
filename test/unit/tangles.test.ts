import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Graph } from '../../src/graph/graph.js';
import { HELD_IN_MIND } from '../../src/lints/shared.js';
import { checkTangles } from '../../src/lints/tangles.js';
import { Sample } from '../support/sample.js';

const run = (sample: Sample) => checkTangles(sample.model, new Graph(sample.model), undefined);
const keys = (sample: Sample) => run(sample).map((d) => d.key);

test('two things in a circle are reported when their code is in two modules', () => {
  const sample = new Sample();
  const [kernel, timers] = [sample.module('kernel'), sample.module('kernel::timers')];
  const tasks = sample.item(kernel, 'Tasks', 'Type');
  const timer = sample.item(timers, 'Timers', 'Type');
  const spawn = sample.member(tasks, kernel, 'Tasks::spawn', 'Function');
  const fire = sample.member(timer, timers, 'Timers::fire', 'Function');
  sample.refer(spawn, timer);
  sample.refer(fire, tasks);
  assert.deepEqual(keys(sample), ['p::kernel::Tasks,p::kernel::timers::Timers']);
});

test('a circle in one module is reported only when it is too big to hold in mind', () => {
  const sample = new Sample();
  const module = sample.module('ring');
  const ring = (size: number) => {
    const things = Array.from({ length: size }, (_, i) => sample.item(module, `T${size}x${i}`, 'Type'));
    for (let i = 0; i < size; i++) sample.refer(things[i]!, things[(i + 1) % size]!);
  };
  ring(HELD_IN_MIND);
  assert.deepEqual(keys(sample), []);
  ring(HELD_IN_MIND + 1);
  const diagnostics = run(sample);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0]!.message, '8 things know each other in a circle, all in `p::ring`');
});

test('the picture is the shortest circle through the cheapest tie', () => {
  const sample = new Sample();
  const [aModule, bModule] = [sample.module('a'), sample.module('b')];
  const a = sample.item(aModule, 'A', 'Type');
  const aX = sample.member(a, aModule, 'A::x', 'Function');
  const b = sample.item(bModule, 'B', 'Type');
  const bRun = sample.member(b, bModule, 'B::run', 'Function');
  const c = sample.item(bModule, 'C', 'Type');
  // The cheapest way round, from `A` by one item, is back by two.
  sample.refer(a, b);
  sample.refer(bRun, c);
  sample.refer(c, a);
  sample.refer(bRun, a);
  sample.refer(bRun, aX);
  const [diagnostic] = run(sample);
  assert.equal(diagnostic!.picture.kind, 'Circle');
  if (diagnostic!.picture.kind !== 'Circle') return;
  const drawn = diagnostic!.picture.steps.map((step) => [step.member, step.uses]);
  assert.deepEqual(drawn, [
    ['p::a::A', 'A uses B'],
    ['p::b::B', 'B::run uses A::{self, x}'],
  ]);
  assert.equal(diagnostic!.picture.rest, 'not drawn: 1 more thing, 2 more ties');
});

test('a member written elsewhere ties its type from there', () => {
  const sample = new Sample();
  const [scheduling, elsewhere] = [sample.module('scheduling'), sample.module('elsewhere')];
  const tasks = sample.item(scheduling, 'Tasks', 'Type');
  const timers = sample.item(scheduling, 'Timers', 'Type');
  const spawn = sample.member(tasks, scheduling, 'Tasks::spawn', 'Function');
  const fire = sample.member(timers, elsewhere, 'Timers::fire', 'Function');
  sample.refer(spawn, timers);
  sample.refer(fire, tasks);
  const diagnostics = run(sample);
  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0]!.message, '2 things know each other in a circle, across 2 modules');
  assert.equal(diagnostics[0]!.notes[1], 'written in: p::elsewhere, p::scheduling');
});

test('a tie written in two modules is shown in both', () => {
  const sample = new Sample();
  const [tail, writer] = [sample.module('tail'), sample.module('writer')];
  const walTail = sample.item(tail, 'WalTail', 'Type');
  const scanned = sample.item(tail, 'Scanned', 'Type');
  const scanBytes = sample.member(walTail, tail, 'WalTail::scan_bytes', 'Function');
  const scanFile = sample.member(walTail, writer, 'WalTail::scan_file', 'Function');
  const records = sample.member(scanned, tail, 'Scanned::records', 'Field');
  sample.refer(scanBytes, scanned);
  sample.refer(scanFile, records);
  sample.refer(scanned, walTail);
  const notes = run(sample)[0]!.notes;
  assert.equal(notes[1], 'written in: p::tail, p::writer');
  assert.ok(notes[3]!.endsWith('; also at src/writer.rs:2:1'), notes[3]);
});
