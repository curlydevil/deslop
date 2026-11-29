import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { AllowList, members } from '../../src/allow/allow.js';
import type { Diagnostic, Lint } from '../../src/lints/diagnostic.js';
import { ToolError } from '../../src/tool.js';

const report = (lint: Lint, key: string): Diagnostic => ({
  lint,
  key,
  message: '',
  location: undefined,
  notes: [],
  picture: { kind: 'Circle', steps: [], rest: undefined },
});
const tangle = (key: string) => report('tangle', key);

const parsed = (text: string): AllowList => {
  const allow = AllowList.parse(text);
  if (typeof allow === 'number') throw new Error(`line ${allow}`);
  return allow;
};

test('shrinking an allowed tangle stays allowed', () => {
  const allow = parsed('tangle a::X,a::Y,b::Z\n');
  assert.ok(allow.isAllowed(tangle('a::X,b::Z')));
  assert.ok(!allow.isAllowed(tangle('a::W,a::X,a::Y,b::Z')));
  assert.equal(allow.fixedCount([tangle('a::X,a::Y')]), 0);
  assert.equal(allow.fixedCount([]), 1);
});

test('shrinking an allowed module cycle stays allowed', () => {
  const cycle = (key: string) => report('module-cycle', key);
  const allow = parsed('module-cycle a::x,a::y,a::z\n');
  assert.ok(allow.isAllowed(cycle('a::x,a::z')));
  assert.ok(!allow.isAllowed(cycle('a::w,a::x')));
  assert.ok(!allow.isAllowed(tangle('a::x,a::z')));
});

test("a comma inside a member's name splits nothing", () => {
  const allow = parsed('tangle a::<(A, B) as T>::run,a::X,a::Y\n');
  assert.ok(allow.isAllowed(tangle('a::<(A, B) as T>::run,a::Y')));
  assert.ok(!allow.isAllowed(tangle('a::<(A, C) as T>::run,a::Y')));
  assert.ok(!allow.isAllowed(tangle('a::Y,a::Z')));
  assert.deepEqual(members('a::<(A, B) as T>::run,a::X'), ['a::<(A, B) as T>::run', 'a::X']);
});

test('a removed or unknown lint is an invalid entry', () => {
  assert.equal(AllowList.parse('field-leak a::T::x\nchatty-seam a -> b\n'), 2);
  assert.equal(AllowList.parse('# note\n\nfield-leak\n'), 3);
  assert.equal(AllowList.parse('field-leak    \n'), 1);
});

test('other lints are allowed only by their exact key', () => {
  const allow = parsed('field-leak a::T::x\n');
  assert.ok(allow.isAllowed(report('field-leak', 'a::T::x')));
  assert.ok(!allow.isAllowed(report('field-leak', 'a::T::y')));
  assert.ok(!allow.isAllowed(report('long-file', 'a::T::x')));
});

test('a written allowlist is sorted, deduplicated, and reads back the same', () => {
  const allow = AllowList.fromDiagnostics([
    report('long-file', 'src/b.ts'),
    tangle('a::X,a::Y'),
    report('field-leak', 'a::T::x'),
    report('long-file', 'src/a.ts'),
    tangle('a::X,a::Y'),
  ]);
  const text = allow.toText();
  assert.equal(
    text,
    '# Existing architectural debt suppressed by `deslop --allow`.\n' +
      '# Fixing an entry here never fails CI; new issues not listed here fail.\n' +
      'tangle a::X,a::Y\n' +
      'field-leak a::T::x\n' +
      'long-file src/a.ts\n' +
      'long-file src/b.ts\n',
  );
  const directory = mkdtempSync(join(tmpdir(), 'deslop-allow-'));
  const path = join(directory, 'nested', 'debt.allow');
  allow.write(path);
  assert.equal(readFileSync(path, 'utf8'), text);
  assert.equal(AllowList.read(path).toText(), text);
});

test('an unreadable or invalid file is an error that names it', () => {
  const directory = mkdtempSync(join(tmpdir(), 'deslop-allow-'));
  const bad = join(directory, 'bad.allow');
  writeFileSync(bad, 'tangle a,b\nnonsense\n');
  assert.throws(() => AllowList.read(bad), (error: unknown) => {
    return error instanceof ToolError && error.message === `${bad}:2: invalid allowlist entry`;
  });
  assert.throws(() => AllowList.read(join(directory, 'missing.allow')), ToolError);
});
