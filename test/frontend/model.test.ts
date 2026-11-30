// The model the TypeScript frontend builds: its items, by the table of
// spec 8.6, and its references, by 8.7.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadProjects } from '../../src/frontend/ts/load.js';
import type { Model } from '../../src/model/model.js';
import { written } from '../support/runs.js';

function model(root: string): Model {
  const projects = loadProjects(root, undefined);
  assert.equal(projects.length, 1);
  return projects[0]!.model();
}

/** `name kind parent [self]`, in item order. */
function items(model: Model): string[] {
  return model.items.map((item) => {
    const parent = item.parent === undefined ? '-' : model.items[item.parent]!.name;
    return `${item.name} ${item.kind} ${parent}${item.takesSelf ? ' self' : ''}`;
  });
}

/** Lines of a file's text. */
const text = (lines: string[]) => `${lines.join('\n')}\n`;

/** `path:line holder -> item [test]`, in order. */
function references(model: Model): string[] {
  const name = (item: number | undefined) => (item === undefined ? '-' : model.items[item]!.name);
  return model.references.map((r) => {
    const path = model.files[r.file]!.path;
    return `${path}:${r.line} ${name(r.holder)} -> ${name(r.item)}${r.test ? ' test' : ''}`;
  });
}

const SHAPES = text([
  'export type Row = { id: number; opts: { deep: number }; get(path: string): void };',
  'export type Pair = { a: number } | { b: number };',
  'export interface Task {',
  '  id: number;',
  '  onChange?: (value: string) => void;',
  '  run(): void;',
  '}',
  'export enum Color { Red, Green = 2 }',
  'export class Queue {',
  '  static made = 0;',
  '  #secret = 1;',
  '  private items: number[] = [];',
  '  get = <T>(path: string) => path as unknown as T;',
  '  constructor(private readonly limit: number, plain: number) {}',
  '  static make(): Queue { return new Queue(1, 2); }',
  '  get head(): number { return 0; }',
  '  set head(h: number) {}',
  '  push(x: number): void { this.items.push(x); const local = 1; function inner() {} }',
  '  push2(): void;',
  '  push2(x?: number): void {}',
  '}',
  'export function f(t: Task): Task { return t; }',
  'export function f2(): void;',
  'export function f2(x?: number): void {}',
  'export const g = () => 1;',
  'export const h = 2, { k } = { k: 3 };',
  'namespace NS { export const z = 1; }',
  'export default class {}',
]);

const USE = text([
  'import { Queue, Row, Task, f, g, h, Color } from "./lib/shapes";',
  'import type { Pair } from "./lib/shapes";',
  'export { Queue } from "./lib/shapes";',
  'const q = new Queue(1, 2);',
  'q.head = 1;',
  'q.head += 1;',
  'const x = q.head;',
  'f({ id: 1, run() {} });',
  'const { id } = f({ id: 2, run: () => {} });',
  'const r: Row = { id: 1, opts: { deep: 2 }, get() {} };',
  'r.opts.deep;',
  'r["id"];',
  'export function use(p: Pair): number { return g() + h + Color.Red; }',
]);

const RICH = { 'package.json': '{"name":"rich"}', 'src/lib/shapes.ts': SHAPES, 'src/use.ts': USE };

test('declarations are items by their kind, each after what it is written for', () => {
  const built = model(written('frontend-items', RICH));
  assert.deepEqual(
    built.files.map((file) => `${file.path} ${built.tree.display(file.module)} ${file.lines}`),
    ['src/lib/shapes.ts rich::lib::shapes 28', 'src/use.ts rich::use 13'],
  );
  assert.equal(built.tree.node(built.tree.root()).kind, 'Package');
  assert.deepEqual(items(built), [
    // An alias's object type has members; a union of them does not.
    'Row Type -',
    'Row::id Field Row',
    'Row::opts Field Row',
    'Row::get Function Row self',
    'Pair Type -',
    'Task Type -',
    'Task::id Field Task',
    // A property that only has a function's type is a slot others fill.
    'Task::onChange Field Task',
    'Task::run Function Task self',
    'Color Type -',
    'Color::Red Variant Color',
    'Color::Green Variant Color',
    'Queue Type -',
    'Queue::made Field Queue',
    'Queue::#secret Field Queue',
    'Queue::items Field Queue',
    // A property that holds a function is a method.
    'Queue::get Function Queue self',
    'Queue::<constructor> Function Queue',
    // `private readonly limit` declares a property; `plain` does not.
    'Queue::limit Field Queue',
    'Queue::make Function Queue',
    'Queue::<get>head Function Queue self',
    'Queue::<set>head Function Queue self',
    // Nothing its body declares; its overloads are one.
    'Queue::push Function Queue self',
    'Queue::push2 Function Queue self',
    'f Function -',
    'f2 Function -',
    'g Function -',
    // Not `{ k }`, or a namespace's.
    'h Constant -',
    // What has no name of its own is what importers call it.
    'default Type -',
    'q Constant -',
    'x Constant -',
    'r Constant -',
    'use Function -',
  ]);
});

test('names in code are references, except in imports, and name what they fill or call', () => {
  const built = model(written('frontend-references', RICH));
  assert.deepEqual(references(built), [
    'src/lib/shapes.ts:15 Queue::make -> Queue',
    'src/lib/shapes.ts:15 Queue::make -> Queue',
    'src/lib/shapes.ts:15 Queue::make -> Queue::<constructor>',
    'src/lib/shapes.ts:18 Queue::push -> Queue::items',
    'src/lib/shapes.ts:22 f -> Task',
    'src/lib/shapes.ts:22 f -> Task',
    // `new Queue()` names the class and calls its constructor.
    'src/use.ts:4 - -> Queue',
    'src/use.ts:4 - -> Queue::<constructor>',
    // Assigned, the setter; read, the getter.
    'src/use.ts:5 - -> q',
    'src/use.ts:5 - -> Queue::<set>head',
    'src/use.ts:6 - -> q',
    'src/use.ts:6 - -> Queue::<set>head',
    'src/use.ts:7 - -> q',
    'src/use.ts:7 - -> Queue::<get>head',
    // An object literal's keys name what they fill; a destructured name what it takes.
    'src/use.ts:8 - -> f',
    'src/use.ts:8 - -> Task::id',
    'src/use.ts:8 - -> Task::run',
    'src/use.ts:9 - -> Task::id',
    'src/use.ts:9 - -> f',
    'src/use.ts:9 - -> Task::id',
    'src/use.ts:9 - -> Task::run',
    // What is inside a member of an alias's object type is that member.
    'src/use.ts:10 - -> Row',
    'src/use.ts:10 - -> Row::id',
    'src/use.ts:10 - -> Row::opts',
    'src/use.ts:10 - -> Row::opts',
    'src/use.ts:10 - -> Row::get',
    'src/use.ts:11 - -> r',
    'src/use.ts:11 - -> Row::opts',
    'src/use.ts:11 - -> Row::opts',
    'src/use.ts:12 - -> r',
    'src/use.ts:12 - -> Row::id',
    'src/use.ts:13 use -> Pair',
    'src/use.ts:13 use -> g',
    'src/use.ts:13 use -> h',
    'src/use.ts:13 use -> Color',
    'src/use.ts:13 use -> Color::Red',
  ]);
});

const RING = text([
  'class RunQueue {',
  '  head = 0;',
  '  constructor(limit) {',
  '    this.items = [];',
  '    this.limit = limit;',
  '    this.onDrain = () => this.items.length;',
  '    const self = this;',
  '    function later() { this.notAField = 1; }',
  '  }',
  '  push(x) {',
  '    this.items.push(x);',
  '    this.head = 1;',
  '  }',
  '}',
  'module.exports = { RunQueue };',
]);

const POLICY = text([
  'const { RunQueue } = require("./ring");',
  'const ring = require("./ring").RunQueue;',
  '/** @param {RunQueue} q */',
  'function admit(q) {',
  '  q.items.push(1);',
  '  return q.head;',
  '}',
  'module.exports = { admit };',
]);

const RING_TEST = text([
  'const { RunQueue } = require("../lib/ring");',
  'new RunQueue(1).items.length;',
]);

test("JavaScript: a class's `this.x = ..` declares its field, and `require` is an import", () => {
  const built = model(
    written('frontend-javascript', {
      'package.json': '{"name":"q-js"}',
      'lib/ring.js': RING,
      'lib/policy.js': POLICY,
      '__tests__/ring.test.js': RING_TEST,
    }),
  );
  assert.deepEqual(
    built.files.map((file) => `${file.path} ${built.tree.display(file.module)}${file.test ? ' test' : ''}`),
    [
      '__tests__/ring.test.js q-js::__tests__::ring.test test',
      'lib/policy.js q-js::lib::policy',
      'lib/ring.js q-js::lib::ring',
    ],
  );
  assert.deepEqual(items(built), [
    'admit Function -',
    'RunQueue Type -',
    'RunQueue::head Field RunQueue',
    'RunQueue::<constructor> Function RunQueue',
    'RunQueue::items Field RunQueue',
    'RunQueue::limit Field RunQueue',
    'RunQueue::onDrain Function RunQueue self',
    'RunQueue::push Function RunQueue self',
  ]);
  assert.deepEqual(references(built), [
    '__tests__/ring.test.js:2 - -> RunQueue test',
    '__tests__/ring.test.js:2 - -> RunQueue::<constructor> test',
    '__tests__/ring.test.js:2 - -> RunQueue::items test',
    // What is named after `require(..)` is code.
    'lib/policy.js:2 - -> RunQueue',
    // A JSDoc type lets the checker resolve what `q` holds.
    'lib/policy.js:5 admit -> RunQueue::items',
    'lib/policy.js:6 admit -> RunQueue::head',
    'lib/policy.js:8 - -> admit',
    'lib/ring.js:4 RunQueue::<constructor> -> RunQueue::items',
    'lib/ring.js:5 RunQueue::<constructor> -> RunQueue::limit',
    'lib/ring.js:6 RunQueue::onDrain -> RunQueue::items',
    'lib/ring.js:11 RunQueue::push -> RunQueue::items',
    'lib/ring.js:12 RunQueue::push -> RunQueue::head',
    'lib/ring.js:15 - -> RunQueue',
  ]);
});

const WRAP = text([
  'export function wrap<T>(f: T): T { return f; }',
  'export function watch(path: string): void {}',
  'export class Made {}',
]);

const SHELL = text([
  'import { wrap, watch, Made } from "./lib/wrap";',
  'import missing from "not-installed";',
  'export class Shell {',
  '  count = 0;',
  '  watchDir = watch;',
  '  handler: (path: string) => void = watch;',
  '  paste = wrap(async () => this.count);',
  '  static make = wrap(() => 1);',
  '  made = Made;',
  '  loose = missing;',
  '  onChange?: (path: string) => void;',
  '  size(): number { return this.count; }',
  '}',
  'export const pick = wrap(() => 2);',
  'export const Klass = class {};',
  'export const unread = missing;',
]);

const PIPE = text([
  'function close() {}',
  'class Pipe {',
  '  constructor() {',
  '    this.onClose = close;',
  '    this.size = 0;',
  '  }',
  '}',
  'module.exports = { Pipe };',
]);

test('whatever is initialized to a function is a function, written in place or not', () => {
  const built = model(
    written('frontend-function-values', {
      'package.json': '{"name":"values"}',
      'src/lib/wrap.ts': WRAP,
      'src/shell.ts': SHELL,
      'src/pipe.js': PIPE,
    }),
  );
  assert.deepEqual(items(built), [
    'wrap Function -',
    'watch Function -',
    'Made Type -',
    'close Function -',
    'Pipe Type -',
    'Pipe::<constructor> Function Pipe',
    'Pipe::onClose Function Pipe self',
    'Pipe::size Field Pipe',
    'Shell Type -',
    'Shell::count Field Shell',
    // A function's name, or what a call gives that can be called, annotated or not.
    'Shell::watchDir Function Shell self',
    'Shell::handler Function Shell self',
    'Shell::paste Function Shell self',
    'Shell::make Function Shell',
    // A class can only be made; what the checker cannot read stays a field.
    'Shell::made Field Shell',
    'Shell::loose Field Shell',
    'Shell::onChange Field Shell',
    'Shell::size Function Shell self',
    'pick Function -',
    'Klass Constant -',
    'unread Constant -',
  ]);
  // What the initializer names, the function holds.
  assert.deepEqual(
    references(built).filter((line) => line.startsWith('src/shell.ts:7 ')),
    ['src/shell.ts:7 Shell::paste -> wrap', 'src/shell.ts:7 Shell::paste -> Shell::count'],
  );
});

test('a file two configs read is one to both: what one names in it is what the other declares', () => {
  const built = model(
    written('frontend-shared-configs', {
      'package.json': '{"name":"two"}',
      'tsconfig.json': '{"files":[],"references":[{"path":"./types.json"},{"path":"./scripts.json"}]}',
      // The first reads `b.ts` alone: it cannot read JavaScript.
      'types.json': '{"files":["src/b.ts"]}',
      // The second reads `a.js`, and `b.ts` through its import.
      'scripts.json': '{"compilerOptions":{"allowJs":true},"files":["src/a.js"]}',
      'src/a.js': text(['import { size } from "./b";', 'export function grow(n) { return size(n) + 1; }']),
      'src/b.ts': text(['export function size(n: number): number { return n * 2; }']),
    }),
  );
  assert.deepEqual(references(built), ['src/a.js:2 grow -> size']);
});

const EDGES = {
  'package.json': '{"name":"edges"}',
  'tsconfig.json':
    '{"compilerOptions":{"jsx":"react-jsx","strict":true,"module":"esnext","moduleResolution":"bundler",' +
    '"paths":{"@/*":["./src/*"]}},"include":["src"]}',
  'src/merge.ts': text([
    'export interface Box { x: number }',
    'export interface Box { grow(): void }',
    'export class Shape { area(): number { return 1; } }',
    'export interface Shape { extra(): void }',
    'export function make(): void {}',
    'export namespace make { export const v = 1; }',
    'export enum Dir { Up }',
    'export namespace Dir { export function parse(): Dir { return Dir.Up; } }',
  ]),
  'src/augment.ts': text([
    'import { type Box, Shape, make, Dir } from "./merge";',
    'declare module "./merge" { interface Box { z: boolean } }',
    'export function use(b: Box, s: Shape): boolean { b.grow(); s.extra(); make(); Dir.parse(); return b.z; }',
  ]),
  'src/defaults.ts': text([
    'import Eq = require("./eq");',
    'export default function named(e: Eq): number { return e.n; }',
    'const value = 1;',
    'export { value as other };',
  ]),
  'src/eq.ts': text(['class Eq { n = 1 }', 'export = Eq;']),
  'src/ui/Button.tsx': text([
    'export interface ButtonProps { label: string; onPress(): void }',
    'export function Button(props: ButtonProps) { return props.label; }',
  ]),
  'src/App.tsx': text([
    'import named from "@/defaults";',
    'import { Button } from "@/ui/Button";',
    'export function App() { return <Button label="x" onPress={() => named({ n: 1 })} />; }',
  ]),
};

test('merged declarations, default exports, `export =`, `paths` and JSX', () => {
  const built = model(written('frontend-edges', EDGES));
  assert.deepEqual(items(built), [
    'App Function -',
    'use Function -',
    'named Function -',
    'value Constant -',
    'Eq Type -',
    'Eq::n Field Eq',
    // Declarations merged in one file are one item; a namespace declares none.
    'Box Type -',
    'Box::x Field Box',
    'Box::grow Function Box self',
    'Shape Type -',
    'Shape::area Function Shape self',
    'Shape::extra Function Shape self',
    'make Function -',
    'Dir Type -',
    'Dir::Up Variant Dir',
    'ButtonProps Type -',
    'ButtonProps::label Field ButtonProps',
    'ButtonProps::onPress Function ButtonProps self',
    'Button Function -',
  ]);
  assert.deepEqual(references(built), [
    // A JSX tag names its component, its attributes the props they fill; `paths` finds both modules.
    'src/App.tsx:3 App -> Button',
    'src/App.tsx:3 App -> ButtonProps::label',
    'src/App.tsx:3 App -> ButtonProps::onPress',
    'src/App.tsx:3 App -> named',
    'src/App.tsx:3 App -> Eq::n',
    // What another file's `declare module` adds is no item, as a namespace's members are none.
    'src/augment.ts:3 use -> Box',
    'src/augment.ts:3 use -> Shape',
    'src/augment.ts:3 use -> Box::grow',
    'src/augment.ts:3 use -> Shape::extra',
    'src/augment.ts:3 use -> make',
    'src/augment.ts:3 use -> Dir',
    // `import = require` is an import; what it imports is what `export =` exports.
    'src/defaults.ts:2 named -> Eq',
    'src/defaults.ts:2 named -> Eq::n',
    'src/eq.ts:2 - -> Eq',
    'src/merge.ts:8 - -> Dir',
    'src/merge.ts:8 - -> Dir',
    'src/merge.ts:8 - -> Dir::Up',
    'src/ui/Button.tsx:2 Button -> ButtonProps',
    'src/ui/Button.tsx:2 Button -> ButtonProps::label',
  ]);
});

test('a default export with no name of its own is `default`, as its importers call it', () => {
  const built = model(
    written('frontend-defaults', {
      'package.json': '{"name":"defaults"}',
      'src/fn.ts': text(['import { both } from "./use";', 'export default function () { return both(); }']),
      'src/klass.ts': text(['export default class { size = 1; grow(): void {} }']),
      'src/arrow.ts': text(['export default (x: number) => x + 1;']),
      'src/memo.ts': text([
        'function memo<T>(f: T): T { return f; }',
        'export default memo(function Card() { return 1; });',
      ]),
      'src/object.ts': text(['export default { title: "x" };']),
      // A name is only that name's: `named`, not a `default` of its own.
      'src/named.ts': text(['const named = 1;', 'export default named;']),
      'src/use.ts': text([
        'import fn from "./fn";',
        'import Klass from "./klass";',
        'import arrow from "./arrow";',
        'import Card from "./memo";',
        'import story from "./object";',
        'import named from "./named";',
        'export function both(): number {',
        '  return fn() + new Klass().size + arrow(1) + Card() + story.title.length + named;',
        '}',
      ]),
    }),
  );
  assert.deepEqual(items(built), [
    'default Function -',
    'default Function -',
    'default Type -',
    'default::size Field default',
    'default::grow Function default self',
    'memo Function -',
    'default Function -',
    'named Constant -',
    'default Constant -',
    'both Function -',
  ]);
  assert.deepEqual(references(built), [
    'src/fn.ts:2 default -> both',
    'src/memo.ts:2 default -> memo',
    'src/named.ts:2 - -> named',
    'src/use.ts:8 both -> default',
    'src/use.ts:8 both -> default',
    'src/use.ts:8 both -> default::size',
    'src/use.ts:8 both -> default',
    'src/use.ts:8 both -> default',
    'src/use.ts:8 both -> default',
    'src/use.ts:8 both -> named',
  ]);
  // `export default (x) => ..` has a body, as `const f = (x) => ..` has; the anonymous function forwards.
  const name = (item: number) => `${built.files[built.items[item]!.file!]!.path} ${built.items[item]!.name}`;
  assert.deepEqual(
    [...built.wrappers].map(([item, wrapper]) => `${name(item)} ${wrapper.kind}`),
    ['src/fn.ts default Forwarder'],
  );
});
