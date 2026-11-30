// The port's TypeScript and JavaScript cases that need what code does with
// a field and which functions are wrappers (P4): reads of scalars and plain
// data are no leaks, getters and setters leak what they lend, forwarders
// hide the fields they call on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { project } from '../support/fixtures.js';
import { deslop, keys, written } from '../support/runs.js';

const variantKeys = (family: string, variant?: string) => keys(project(family, variant));

/** The keys of leaks of `RunQueue`'s `fields`, named with `prefix`, sorted. */
const queue = (prefix: string, fields: string[]) =>
  fields.map((field) => `field-leak runqueue::queue::ring::RunQueue::${prefix}${field}`).sort();

test('TypeScript reports what Rust reports for the same code', () => {
  const leak = deslop(project('ts_field_leak'));
  assert.equal(leak.code, 1);
  assert.ok(
    leak.stdout.includes('error[field-leak]: `RunQueue::items` is known outside `RunQueue`: 4 places in 2 modules'),
    leak.stdout,
  );
  // `limit` is a parameter property, `constructor(private readonly limit)`.
  assert.ok(leak.stdout.includes('      kept: limit\n'), leak.stdout);
  // Through `get items()` and `set head()`, as through methods.
  assert.deepEqual(variantKeys('ts_field_leak', 'getters'), queue('_', ['head', 'items']));
  assert.deepEqual(variantKeys('ts_field_leak', 'real'), []);
  // A getter whose signature names a global that is a type and a value
  // too, `drained(): Promise<void>`, is a getter: only its body counts.
  assert.deepEqual(variantKeys('ts_field_leak', 'promise_getter'), queue('', ['settled']));

  const store = deslop(project('ts_shallow'));
  assert.ok(
    store.stdout.includes('error[shallow-module]: `inventory::store` is shallow: it shows 10 of its 15 functions'),
    store.stdout,
  );
  assert.deepEqual(variantKeys('ts_shallow', 'deep'), []);

  // A React component that reads a class's scalar, a test that pokes at a
  // private field, an HTTP client whose methods are arrow functions held
  // in properties (`get = <T>(path) => ..`), members of object types
  // written in place, and Turkish text with `·` and `₺` in it.
  const clean = deslop(project('ts_clean'));
  assert.equal(clean.code, 0, clean.stdout);
});

test('every restructuring of the run queue reports what Rust reports', () => {
  const leaky: [string | undefined, string[]][] = [
    [undefined, queue('', ['head', 'items'])],
    ['getters', queue('_', ['head', 'items'])],
    ['let_getters', queue('_', ['head', 'items'])],
    ['pasted', queue('', ['head', 'items'])],
    // A number handed out in a tuple is a copy; the array is lent.
    ['tuple_getter', queue('', ['items'])],
    ['real', []],
    ['passed_on', []],
    ['read', []],
    ['lent_read', []],
  ];
  for (const [variant, expected] of leaky) {
    assert.deepEqual(variantKeys('ts_field_leak', variant), expected, variant ?? 'base');
  }
  for (const variant of [undefined, 'padded', 'free_functions']) {
    assert.deepEqual(variantKeys('ts_shallow', variant), ['shallow-module inventory::store'], variant ?? 'base');
  }
  assert.deepEqual(variantKeys('ts_shallow', 'deep'), []);
});

const APP = {
  'package.json': '{"name": "app"}\n',
  'tsconfig.json': '{"compilerOptions": {"strict": true}, "include": ["src"]}\n',
};

test('a callback slot is a field, and a destructured field is taken whole', () => {
  // Nine callbacks that whoever renders the form passes in: data, no functions.
  const form = [
    'import { helper } from "./parts";',
    'export interface FormProps {',
    '  onA: () => void; onB: () => void; onC: () => void; onD: () => void;',
    '  onE: () => void; onF: () => void; onG: () => void; onH: () => void; onI: () => void;',
    '}',
    'export function render(p: FormProps): void { p.onA(); helper(); }',
    '',
  ].join('\n');
  const page = [
    'import { render, FormProps } from "../form";',
    'const n = (): void => {};',
    'export function home(): void {',
    '  const p: FormProps = { onA: n, onB: n, onC: n, onD: n, onE: n, onF: n, onG: n, onH: n, onI: n };',
    '  render(p);',
    '}',
    '',
  ].join('\n');
  const slots = written('ts-callback-slots', {
    ...APP,
    'src/form/index.ts': form,
    'src/form/parts.ts': 'export function helper(): number { return 1; }\n',
    'src/pages/home.ts': page,
  });
  assert.deepEqual(keys(slots), []);

  const queueText = [
    'export class Queue {',
    '  items = new Map<string, number>();',
    '  limit = 3;',
    '  push(k: string, x: number): void { if (this.items.size < this.limit) this.items.set(k, x); }',
    '}',
    '',
  ].join('\n');
  const admit = [
    'import { Queue } from "../queue";',
    'export function admit(queue: Queue, x: number): void {',
    '  const { items } = queue;',
    '  items.set("a", x);',
    '}',
    '',
  ].join('\n');
  const destructured = written('ts-destructured', { ...APP, 'src/queue.ts': queueText, 'src/sched/admit.ts': admit });
  assert.deepEqual(keys(destructured), ['field-leak app::queue::Queue::items']);
});

test('JavaScript is checked without a tsconfig.json, and nothing is written into it', () => {
  const leaky = project('js_field_leak');
  const js = (fields: string[]) => fields.map((field) => `field-leak runqueue-js::queue::ring::RunQueue::${field}`);
  assert.deepEqual(keys(leaky), js(['head', 'items']));
  assert.ok(!existsSync(join(leaky, 'tsconfig.json')));
  assert.ok(!existsSync(join(leaky, 'index.scip')));
  // `#private` fields are no one else's.
  assert.deepEqual(variantKeys('js_field_leak', 'real'), []);
  // Fields that only a constructor's `this.items = []` declares are seen,
  // as TypeScript sees them (the port's scip-typescript does not).
  assert.deepEqual(variantKeys('js_field_leak', 'constructor'), js(['head', 'items']));
});

test("a monorepo's frontend leaks the array it lends, not the scalar it reads", () => {
  const ran = deslop(project('monorepo'), ['--json']);
  const report = JSON.parse(ran.stdout) as { diagnostics: { lint: string; key: string; file: string; line: number }[] };
  assert.deepEqual(
    report.diagnostics.map((d) => `${d.lint} ${d.key} ${d.file}:${d.line}`),
    ['field-leak web::lib::cart::Cart::lines frontend/src/app/page.tsx:7'],
  );
});
