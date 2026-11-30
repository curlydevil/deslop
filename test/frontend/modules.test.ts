import { test } from 'node:test';
import assert from 'node:assert/strict';

import { lineCount, modulePath, packageName } from '../../src/frontend/ts/modules.js';
import { isTestFile, isTestModule } from '../../src/frontend/ts/tests.js';
import { written } from '../support/runs.js';

test('modules are named as the language names them', () => {
  const path = (file: string, pkg = 'web') => modulePath(file, pkg).join('::');
  assert.equal(path('src/store/table.ts'), 'store::table');
  assert.equal(path('src/store/index.tsx'), 'store');
  assert.equal(path('lib/queue.test.js'), 'lib::queue.test');
  assert.equal(path('src/index.ts'), '');
  assert.equal(path('index.js'), '');
  // A first directory of the package's own name is its root, as `lib.rs` is.
  assert.equal(path('boot/kernel/tasks.ts', 'boot'), 'kernel::tasks');
  assert.equal(path('src/my_app/a.ts', 'My-App'), 'a');
  assert.equal(path('src/my-app/a.ts', 'my-app'), 'my-app::a');
});

test('a package is named by its package.json, else by its directory, with no spaces', () => {
  const named = written('package-named', { 'package.json': '{"name":"my app"}' });
  assert.equal(packageName(named), 'my-app');
  const unnamed = written('package-unnamed', { 'package.json': '{"version":"1.0.0"}' });
  assert.equal(packageName(unnamed), 'package-unnamed');
  const broken = written('package-broken', { 'package.json': '{' });
  assert.equal(packageName(broken), 'package-broken');
});

test('tests by their files and modules', () => {
  assert.ok(isTestFile('src/table.test.ts'));
  assert.ok(isTestFile('src/table.spec.tsx'));
  assert.ok(isTestFile('src/Button.stories.tsx'));
  assert.ok(isTestFile('src/__tests__/table.ts'));
  assert.ok(isTestFile('e2e/login.ts'));
  assert.ok(!isTestFile('src/contest.ts'));
  assert.ok(!isTestFile('src/testing.ts'));
  assert.ok(isTestModule('table.spec'));
  assert.ok(isTestModule('__mocks__'));
  assert.ok(!isTestModule('e2e'));
  assert.ok(!isTestModule('testing_tools'));
});

test('lines are counted as Rust counts them', () => {
  assert.equal(lineCount(''), 0);
  assert.equal(lineCount('a'), 1);
  assert.equal(lineCount('a\n'), 1);
  assert.equal(lineCount('a\nb'), 2);
  assert.equal(lineCount('\n\n'), 2);
  assert.equal(lineCount('a\r\nb\r\n'), 2);
});
