import { test } from 'node:test';
import assert from 'node:assert/strict';

import { checkCycles } from '../../src/lints/cycles.js';
import { Sample } from '../support/sample.js';

const keys = (sample: Sample) => checkCycles(sample.model, undefined).map((d) => d.key);

test('siblings that use each other are a circle, though no two things are', () => {
  const sample = new Sample();
  const [socket, kinds] = [sample.module('socket'), sample.module('kinds')];
  const open = sample.item(socket, 'open', 'Function');
  const limit = sample.item(socket, 'LIMIT', 'Constant');
  const stream = sample.item(kinds, 'Stream', 'Type');
  const fits = sample.item(kinds, 'fits', 'Function');
  sample.refer(open, stream);
  assert.deepEqual(keys(sample), []);
  sample.refer(fits, limit);
  const diagnostics = checkCycles(sample.model, undefined);
  assert.equal(diagnostics.length, 1);
  const [cycle] = diagnostics;
  assert.equal(cycle!.key, 'p::kinds,p::socket');
  assert.equal(cycle!.message, '2 modules in `p` use each other in a circle');
  assert.deepEqual(cycle!.notes, [
    'members: kinds, socket',
    'src/kinds.rs:2:1: `kinds` uses `socket` by 1 item: LIMIT',
    'src/socket.rs:1:1: `socket` uses `kinds` by 1 item: Stream',
  ]);
  assert.deepEqual(cycle!.picture, {
    kind: 'Circle',
    steps: [
      { member: 'kinds', site: { file: 'src/kinds.rs', line: 2 }, uses: 'fits uses LIMIT' },
      { member: 'socket', site: { file: 'src/socket.rs', line: 1 }, uses: 'open uses Stream' },
    ],
    rest: undefined,
  });
  assert.deepEqual(cycle!.location, { file: 'src/kinds.rs', line: 2 });
});

test('a circle is between the children of the module that holds it', () => {
  const sample = new Sample();
  const [epoll, address] = [sample.module('kinds::epoll'), sample.module('socket::address')];
  const wait = sample.item(epoll, 'wait', 'Function');
  const parse = sample.item(address, 'parse', 'Function');
  sample.refer(wait, parse);
  sample.refer(parse, wait);
  assert.deepEqual(keys(sample), ['p::kinds,p::socket']);
});

test('a module and what is inside it make no circle', () => {
  const sample = new Sample();
  const [kinds, epoll] = [sample.module('kinds'), sample.module('kinds::epoll')];
  const kind = sample.item(kinds, 'Kind', 'Type');
  const wait = sample.item(epoll, 'wait', 'Function');
  const poll = sample.item(kinds, 'poll', 'Function');
  sample.refer(wait, kind);
  sample.refer(poll, wait);
  assert.deepEqual(keys(sample), []);
});

test('a method counts where it is written', () => {
  const sample = new Sample();
  const [tasks, timers] = [sample.module('tasks'), sample.module('timers')];
  const task = sample.item(tasks, 'Tasks', 'Type');
  const timer = sample.item(timers, 'Timers', 'Type');
  const fire = sample.member(timer, timers, 'Timers::fire', 'Function');
  sample.refer(fire, task);
  // `Tasks::spawn`, written in `timers`.
  const spawnThere = sample.member(task, timers, 'Tasks::spawn', 'Function');
  sample.refer(spawnThere, timer);
  assert.deepEqual(keys(sample), []);
  // The same, in `tasks`.
  const spawnHere = sample.member(task, tasks, 'Tasks::spawn', 'Function');
  sample.refer(spawnHere, timer);
  assert.deepEqual(keys(sample), ['p::tasks,p::timers']);
});

test('test code and references to modules make no circle', () => {
  const sample = new Sample();
  const [a, b] = [sample.module('a'), sample.module('b')];
  const x = sample.item(a, 'x', 'Function');
  const y = sample.item(b, 'y', 'Function');
  sample.refer(x, y);
  sample.refer(y, x);
  sample.model.references[1]!.test = true;
  assert.deepEqual(keys(sample), []);
  const moduleA = sample.item(sample.module(''), 'a', 'Module');
  sample.refer(y, moduleA);
  assert.deepEqual(keys(sample), []);
});

test('a circle is reported only when one of its members is in scope', () => {
  const sample = new Sample();
  const [a, b, c] = [sample.module('a'), sample.module('b'), sample.module('c')];
  const x = sample.item(a, 'x', 'Function');
  const y = sample.item(b, 'y', 'Function');
  sample.refer(x, y);
  sample.refer(y, x);
  assert.deepEqual(checkCycles(sample.model, a).map((d) => d.key), ['p::a,p::b']);
  assert.deepEqual(checkCycles(sample.model, c).map((d) => d.key), []);
});
