import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { Diagnostic } from '../../src/lints/diagnostic.js';
import { Paint, wantsColor } from '../../src/output/paint.js';
import { renderText } from '../../src/output/text.js';

const leak: Diagnostic = {
  lint: 'field-leak',
  key: 'runqueue::queue::ring::RunQueue::items',
  message: '`RunQueue::items` is known outside `RunQueue`: 4 places in 2 modules',
  location: { file: 'src/sched/policy.ts', line: 7 },
  notes: [
    'src/sched/policy.ts:7:1: `runqueue::sched::policy::admit`',
    'src/sched/report.ts:4:1: `runqueue::sched::report::backlog`',
  ],
  picture: {
    kind: 'Spread',
    owner: 'runqueue::queue::ring::RunQueue',
    field: 'items',
    modules: [
      [2, 'runqueue::sched::policy'],
      [2, 'runqueue::sched::report'],
    ],
    others: ['also known outside: head', 'kept: limit'],
  },
};

test('a report is written as rustc writes one, with its picture and a summing-up line', () => {
  assert.equal(
    renderText([leak], 0, undefined, new Paint(false)),
    'error[field-leak]: `RunQueue::items` is known outside `RunQueue`: 4 places in 2 modules\n' +
      '  --> src/sched/policy.ts:7:1\n' +
      '  = note: src/sched/policy.ts:7:1: `runqueue::sched::policy::admit`\n' +
      '  = note: src/sched/report.ts:4:1: `runqueue::sched::report::backlog`\n' +
      '    runqueue::queue::ring::RunQueue\n' +
      '      items ◀━┳━ 2  runqueue::sched::policy\n' +
      '              ┗━ 2  runqueue::sched::report\n' +
      '      also known outside: head\n' +
      '      kept: limit\n' +
      '\n' +
      'deslop: 1 error, well done!\n',
  );
});

test('nothing to report is ok, and fixed allowed entries are noted', () => {
  assert.equal(renderText([], 0, undefined, new Paint(false)), 'deslop: ok\n');
  assert.equal(
    renderText([], 2, 'debt.allow', new Paint(false)),
    'note: 2 allowed entries in debt.allow are now fixed ' +
      '(run `deslop --update-allow debt.allow` to tighten it)\ndeslop: ok\n',
  );
  assert.match(renderText([], 1, 'debt.allow', new Paint(false)), /1 allowed entry in/);
  // Without an allowlist given there is nothing to note.
  assert.equal(renderText([], 2, undefined, new Paint(false)), 'deslop: ok\n');
  const noLocation = { ...leak, location: undefined, notes: [] };
  const text = renderText([noLocation, noLocation], 0, undefined, new Paint(false));
  assert.doesNotMatch(text, /-->/);
  assert.match(text, /deslop: 2 errors, well done!\n$/);
});

test('with color, the lint, the gutter and the verdict are painted', () => {
  const text = renderText([leak], 0, undefined, new Paint(true));
  assert.ok(text.startsWith('\u001b[1;31merror[field-leak]\u001b[0m\u001b[1m: `RunQueue::items`'));
  assert.ok(text.includes('  \u001b[1;34m-->\u001b[0m src/sched/policy.ts:7:1\n'));
  assert.ok(text.includes('  \u001b[1;34m=\u001b[0m \u001b[1mnote:\u001b[0m '));
  assert.ok(text.endsWith('deslop: \u001b[1;31m1 error\u001b[0m, well done!\n'));
  assert.equal(renderText([], 0, undefined, new Paint(true)), 'deslop: \u001b[1;32mok\u001b[0m\n');
});

test('color is chosen by CARGO_TERM_COLOR, FORCE_COLOR, NO_COLOR, then the terminal', () => {
  assert.equal(wantsColor({}, true), true);
  assert.equal(wantsColor({}, false), false);
  assert.equal(wantsColor({ CARGO_TERM_COLOR: 'always' }, false), true);
  assert.equal(wantsColor({ CARGO_TERM_COLOR: 'never', FORCE_COLOR: '1' }, true), false);
  assert.equal(wantsColor({ FORCE_COLOR: '1' }, false), true);
  assert.equal(wantsColor({ FORCE_COLOR: '0' }, true), false);
  assert.equal(wantsColor({ NO_COLOR: '1' }, true), false);
  assert.equal(wantsColor({ NO_COLOR: '' }, true), true);
});
