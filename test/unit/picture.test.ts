import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { Picture, Step } from '../../src/lints/diagnostic.js';
import { Paint } from '../../src/output/paint.js';
import { draw } from '../../src/output/picture.js';

const plain = (picture: Picture) => draw(picture, new Paint(false));
const step = (member: string, file: string, line: number, uses: string): Step => ({
  member,
  site: { file, line },
  uses,
});

test('a circle runs down its ties and back up from the last', () => {
  const picture: Picture = {
    kind: 'Circle',
    steps: [
      step('kinds', 'src/kinds.rs', 10, 'Stream::new uses BACKLOG_MOST'),
      step('socket', 'src/net/socket.rs', 5, 'listen uses Stream'),
    ],
    rest: 'not drawn: 1 more module',
  };
  assert.deepEqual(plain(picture), [
    '    ┌─▶ kinds',
    '    │     ┃ kinds.rs:10      Stream::new uses BACKLOG_MOST',
    '    │     ▼',
    '    │   socket',
    '    │     │ net/socket.rs:5  listen uses Stream',
    '    └─────┘',
    '    not drawn: 1 more module',
  ]);
});

test('a spread draws an arm from each module into the field', () => {
  const spread = (modules: [number, string][]): Picture => ({
    kind: 'Spread',
    owner: 'q::RunQueue',
    field: 'items',
    modules,
    others: ['kept: limit'],
  });
  assert.deepEqual(plain(spread([[1, 'q::app']])), [
    '    q::RunQueue',
    '      items ◀━━━ 1  q::app',
    '      kept: limit',
  ]);
  assert.deepEqual(
    plain(
      spread([
        [12, 'q::sched'],
        [3, 'q::app'],
        [2, 'in 2 more modules'],
      ]),
    ),
    [
      '    q::RunQueue',
      '      items ◀━┳━ 12  q::sched',
      '              ┣━  3  q::app',
      '              ┗━  2  in 2 more modules',
      '      kept: limit',
    ],
  );
});

test('a bar crosses the line at seven and ends short of eighty columns', () => {
  const picture: Picture = { kind: 'Lists', shown: 50, hidden: 3, lists: [['Store', 9]] };
  assert.deepEqual(plain(picture), [
    '                  7',
    '    shows  ███████│█████████████████████████████████⋯ 50',
    '    hides  ███    │ 3',
    '    Store  ███████│██ 9',
  ]);
});

test('a bar against a larger most puts its line halfway along', () => {
  const bar = (label: string, length: number, most: number): Picture => ({ kind: 'Bar', label, length, most });
  assert.deepEqual(plain(bar('holds', 17, 15)), [
    '                         15',
    '    holds  ███████████████│██ 17',
  ]);
  // A cell is 100 lines, and the first line past the most fills one.
  assert.deepEqual(plain(bar('lines', 2_001, 2_000)), [
    '                            2000',
    '    lines  ████████████████████│█ 2001',
  ]);
  assert.deepEqual(plain(bar('lines', 9_000, 2_000)), [
    '                            2000',
    '    lines  ████████████████████│████████████████████⋯ 9000',
  ]);
});

test('with color, what the report is about is red and the members bold', () => {
  const red = (text: string) => `\u001b[1;31m${text}\u001b[0m`;
  const bold = (text: string) => `\u001b[1m${text}\u001b[0m`;
  const circle = draw(
    {
      kind: 'Circle',
      steps: [step('a', 'src/a.ts', 1, 'f uses B'), step('b', 'src/b.ts', 2, 'g uses A')],
      rest: undefined,
    },
    new Paint(true),
  );
  assert.equal(circle[0], `    ┌─▶ ${bold('a')}`);
  assert.equal(circle[1], `    │     ${red('┃')} a.ts:1  f uses B`);
  assert.equal(circle[2], `    │     ${red('▼')}`);
  assert.equal(circle[4], '    │     │ b.ts:2  g uses A');
  const bar = draw({ kind: 'Lists', shown: 9, hidden: 9, lists: [] }, new Paint(true));
  // Past the line, only a judged row is red: `hides` is not judged.
  assert.equal(bar[1], `    shows  ███████│${red('██')} 9`);
  assert.equal(bar[2], '    hides  ███████│██ 9');
});
