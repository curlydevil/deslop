// The port's TypeScript and JavaScript cases that need only the structure of
// a project: its modules, items and references. Cases that also need what
// code does with a field, or wrappers, are in `fields.test.ts`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { lineCount } from '../../src/frontend/ts/modules.js';
import { project } from '../support/fixtures.js';
import { deslop, keys, write, written } from '../support/runs.js';

const variantKeys = (family: string, variant?: string) => keys(project(family, variant));

test('a TypeScript module cycle is reported as Rust reports it', () => {
  const net = deslop(project('ts_module_cycle'));
  assert.equal(net.code, 1);
  assert.match(net.stdout, /^error\[module-cycle\]: 2 modules in `net` use each other in a circle\n/);
  assert.equal(net.stderr, '');
  const cycle = (members: string[]) => [`module-cycle ${members.map((m) => `net::${m}`).join(',')}`];
  assert.deepEqual(variantKeys('ts_module_cycle'), cycle(['kinds', 'socket']));
  // Through a re-export, still the two; through a relay, three.
  assert.deepEqual(variantKeys('ts_module_cycle', 'reexported'), cycle(['kinds', 'socket']));
  assert.deepEqual(variantKeys('ts_module_cycle', 'relayed'), cycle(['kinds', 'limits', 'socket']));
  for (const variant of ['moved', 'for_tests']) {
    assert.deepEqual(variantKeys('ts_module_cycle', variant), [], variant);
  }
});

test('`import type` ties modules, and things that know each other are a tangle', () => {
  const cycle = 'module-cycle boot::kernel::tasks,boot::kernel::timers';
  const tasksAndTimers = 'tangle boot::kernel::tasks::Tasks,boot::kernel::timers::Timers';
  const ring =
    'tangle boot::ring::A,boot::ring::B,boot::ring::C,boot::ring::D,' +
    'boot::ring::E,boot::ring::F,boot::ring::G,boot::ring::H';
  assert.deepEqual(variantKeys('ts_tangle'), [cycle, tasksAndTimers]);
  assert.deepEqual(variantKeys('ts_tangle', 'lifted'), ['tangle boot::kernel::Tasks,boot::kernel::timers::Timers']);
  assert.deepEqual(variantKeys('ts_tangle', 'ring'), [cycle, tasksAndTimers, ring]);
  for (const variant of ['merged', 'untied']) {
    assert.deepEqual(variantKeys('ts_tangle', variant), [], variant);
  }
});

test('small types behind a barrel are no one shallow module', () => {
  assert.deepEqual(variantKeys('ts_small_types'), []);
});

test('CommonJS `require` ties modules as `import` does, with no tsconfig.json written', () => {
  const root = project('js_module_cycle');
  assert.deepEqual(keys(root), ['module-cycle net-js::lib::kinds,net-js::lib::socket']);
  // Its tools' configuration is JavaScript too, and it is checked once.
  assert.equal(deslop(root).stderr, '');
  assert.ok(!existsSync(join(root, 'tsconfig.json')));
});

test('a long file and a wide directory are reported, at the most and past it', () => {
  const root = project('ts_clean', undefined, 'ts_clean-layout');
  const file = 'src/lib/format.ts';
  const original = readFileSync(join(root, file), 'utf8');
  const padded = original + '\n'.repeat(2_000 - lineCount(original));
  writeFileSync(join(root, file), padded);
  // 2,000 lines, and 15 files: at the most, not past it.
  for (let n = 1; n <= 15; n++) write(root, `src/many/part${n}.ts`, 'export {};\n');
  assert.deepEqual(keys(root), []);
  write(root, 'src/many/part16.ts', 'export {};\n');
  writeFileSync(join(root, file), `${padded}\n`);
  assert.deepEqual(keys(root), ['long-file src/lib/format.ts', 'wide-directory src/many/']);
  // Its index file declares it, as `mod.rs` does a Rust directory.
  assert.ok(!deslop(root).stdout.includes('--> src/many/'));
  write(root, 'src/many/index.ts', 'export {};\n');
  assert.ok(deslop(root).stdout.includes('--> src/many/index.ts:1:1'));
});

test('each package of a monorepo is checked on its own, its paths from where the run starts', () => {
  const root = written('monorepo-script', {
    'web/package.json': '{"name":"web"}',
    'web/src/a.ts': 'import { B } from "./b";\nexport interface A { b?: B }\n',
    'web/src/b.ts': 'import type { A } from "./a";\nexport interface B { a?: A }\n',
    'tools/package.json': '{"name":"tools"}',
    // Each computes something of its own: one that only calls the other would forward to it.
    'tools/x.js': 'const { y } = require("./y");\nfunction x() { return y() + 1; }\nmodule.exports = { x };\n',
    'tools/y.js': 'const { x } = require("./x");\nfunction y() { return x() + 1; }\nmodule.exports = { y };\n',
  });
  const ran = deslop(root, ['--json']);
  assert.equal(ran.stderr, 'deslop: checking tools (javascript)\ndeslop: checking web (typescript)\n');
  const report = JSON.parse(ran.stdout) as { diagnostics: { lint: string; key: string; file: string }[] };
  assert.deepEqual(
    report.diagnostics.map((d) => [d.lint, d.key, d.file]),
    [
      ['module-cycle', 'tools::x,tools::y', 'tools/x.js'],
      ['module-cycle', 'web::a,web::b', 'web/src/a.ts'],
      ['tangle', 'tools::x::x,tools::y::y', 'tools/x.js'],
      ['tangle', 'web::a::A,web::b::B', 'web/src/a.ts'],
    ],
  );
  // A scope is looked for in each project.
  assert.deepEqual(keys(root, ['web']), ['module-cycle web::a,web::b', 'tangle web::a::A,web::b::B']);
});

test('asked for a language with none of it, the run fails', () => {
  const ran = deslop(project('ts_small_types'), ['--language', 'javascript']);
  assert.equal(ran.code, 2);
  assert.match(ran.stderr, /^deslop: .+: no javascript source files below it\n$/u);
});

test('a project whose tsconfig.json leaves out every source file is an error', () => {
  const root = written('tsconfig-excludes', {
    'package.json': '{"name":"p"}',
    'tsconfig.json': '{"include":["lib"]}',
    'src/a.ts': 'export const a = 1;\n',
  });
  const ran = deslop(root);
  assert.equal(ran.code, 2);
  assert.equal(
    ran.stderr,
    'deslop: . (typescript): the compiler read none of its 1 source files; ' +
      'check that its tsconfig.json includes them\n',
  );
});

test("among others, a project its tsconfig.json leaves out is not checked: a monorepo's root", () => {
  const files = {
    'package.json': '{"name":"root"}',
    // The packages' files, not the root's own scripts.
    'tsconfig.json': '{"include":["packages"]}',
    'scripts/build.ts': 'export const build = 1;\n',
    'packages/web/package.json': '{"name":"web"}',
    'packages/web/a.ts': 'import { B } from "./b";\nexport interface A { b?: B }\n',
    'packages/web/b.ts': 'import type { A } from "./a";\nexport interface B { a?: A }\n',
  };
  const root = written('tsconfig-excludes-root', files);
  const ran = deslop(root, ['--json']);
  assert.equal(ran.code, 1);
  assert.equal(
    ran.stderr,
    'deslop: checking . (typescript)\ndeslop: checking packages/web (typescript)\n' +
      'deslop: warning: not checked: . (typescript): the compiler read none of its 1 source files; ' +
      'check that its tsconfig.json includes them\n',
  );
  assert.equal(JSON.parse(ran.stdout).count, 2);
  // Asked for by language, as when none other can be checked, it is an error.
  assert.equal(deslop(root, ['--language', 'typescript']).code, 2);
  write(root, 'packages/web/tsconfig.json', '{"include":["lib"]}');
  const none = deslop(root);
  assert.equal(none.code, 2);
  assert.match(none.stderr, /\ndeslop: \. \(typescript\): the compiler read none of its 1 source files; [^\n]+\n$/u);
  assert.doesNotMatch(none.stderr, /warning/u);
});

test("a tsconfig.json's references are read, each with its own options, as Vite's templates write them", () => {
  const root = written('references-vite', {
    'package.json': '{"name":"app","type":"module"}',
    // Reads no file itself: its references do.
    'tsconfig.json': '{"files":[],"references":[{"path":"./tsconfig.app.json"},{"path":"./tsconfig.node.json"}]}',
    'tsconfig.app.json':
      '{"compilerOptions":{"moduleResolution":"bundler","module":"esnext","paths":{"@/*":["./src/*"]}},' +
      '"include":["src"]}',
    'tsconfig.node.json':
      '{"compilerOptions":{"moduleResolution":"bundler","module":"esnext"},"include":["vite.config.ts"]}',
    'vite.config.ts': 'export default {};\n',
    // Only the app's `paths` find these.
    'src/a.ts': 'import { B } from "@/b";\nexport interface A { b?: B }\n',
    'src/b.ts': 'import type { A } from "@/a";\nexport interface B { a?: A }\n',
  });
  assert.deepEqual(keys(root), ['module-cycle app::a,app::b', 'tangle app::a::A,app::b::B']);
});

test("a reference outside the project names another project's config, not read for this one", () => {
  const root = written('references-outside', {
    'package.json': '{"name":"web"}',
    'tsconfig.json': '{"references":[{"path":"./shared"}],"include":["src"]}',
    'src/a.ts': 'import { B } from "./b";\nexport interface A { b?: B }\n',
    'src/b.ts': 'import type { A } from "./a";\nexport interface B { a?: A }\n',
    'shared/package.json': '{"name":"shared"}',
    'shared/tsconfig.json': '{"references":[{"path":"../"}],"include":["*.ts"]}',
    'shared/c.ts': 'export const c = 1;\n',
  });
  const ran = deslop(root);
  assert.equal(ran.stderr, 'deslop: checking . (typescript)\ndeslop: checking shared (typescript)\n');
  assert.deepEqual(keys(root), ['module-cycle web::a,web::b', 'tangle web::a::A,web::b::B']);
});

test('a cycle through a default export with no name of its own is found', () => {
  const root = written('default-cycle', {
    'package.json': '{"name":"app"}',
    'src/page.tsx': 'import Card from "./card";\nexport function page() { return Card(); }\n',
    // `memo(..)` gives a value, not a name: before, it was no item, and the cycle went unseen.
    'src/card.ts':
      'import { page } from "./page";\nfunction memo<T>(f: T): T { return f; }\n' +
      'export default memo(function Card() { return page() + 1; });\n',
  });
  assert.deepEqual(keys(root), ['module-cycle app::card,app::page', 'tangle app::card::default,app::page::page']);
});

test("with no tsconfig.json, a jsconfig.json's options are read, with JavaScript allowed", () => {
  const root = written('jsconfig', {
    'package.json': '{"name":"app"}',
    // Create React App's absolute imports: `ui/card` is `src/ui/card.js`.
    'jsconfig.json': '{"compilerOptions":{"baseUrl":"src"},"include":["src"]}',
    'src/lib/render.js': 'import { Card } from "ui/card";\nexport function render() { return <Card />; }\n',
    'src/ui/card.js': 'import { render } from "lib/render";\nexport function Card() { return render(); }\n',
  });
  assert.deepEqual(keys(root), ['module-cycle app::lib,app::ui']);
  write(root, 'jsconfig.json', '{"include":["lib"]}');
  assert.match(deslop(root).stderr, /read none of its 2 source files; check that its jsconfig\.json includes them\n$/u);
});
