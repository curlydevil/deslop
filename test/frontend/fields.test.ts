// What the TypeScript frontend makes of what code does with fields (spec
// 8.8) and of functions that only wrap others (8.9), on sample projects.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { loadProjects } from '../../src/frontend/ts/load.js';
import type { ItemId, Model } from '../../src/model/model.js';
import { written } from '../support/runs.js';

function model(root: string): Model {
  const projects = loadProjects(root, undefined);
  assert.equal(projects.length, 1);
  return projects[0]!.model();
}

const text = (lines: string[]) => `${lines.join('\n')}\n`;

const RING = text([
  'export type Row = { id: number };',
  'export class Ring {',
  '  name: string;',
  '  size?: number | null;',
  '  flag: true | -1 | "x";',
  '  rows: Row[] = [];',
  '  items: number[] = [];',
  '  head = 0;',
  '  tag = "a";',
  '  pair: [number, string] = [1, "a"];',
  '  list = [1, -2];',
  '  empty = [];',
  '  made = new Map<string, number>();',
  '  sum = 1 + 2;',
  '  when: Date = new Date();',
  '  constructor(public limit: number, readonly most = 3) { this.name = ""; }',
  '  work(): number { return this.items.length + this.head; }',
  '}',
]);

const LOOK = text([
  'import { Ring } from "./ring";',
  'export function look(r: Ring, s: Ring | undefined): void {',
  '  r.name; r.size; r.flag; r.rows; r.items; r.head; r.tag; r.pair; r.list; r.empty; r.made; r.sum; r.when;',
  '  r.limit; r.most;',
  '  take(r.items); take(r.list); take(r.rows); take(r.pair);',
  '  for (const x of r.items) take(x);',
  '  take(...r.rows);',
  '  r.head = 1; r.head++; delete r.size; r.items[0]; r.items.push(1); r.rows.length;',
  '  const { items } = r;',
  '  const kept = r.items;',
  '  take(`${r.rows}`); take(r["rows"]); take({ name: r.tag });',
  '  s?.head; s!.rows; r.items!.length;',
  '}',
  'function take(...x: unknown[]): void {}',
]);

test('a scalar used, plain data lent whole, and any name in text only read what they name', () => {
  const files = { 'package.json': '{"name":"p"}', 'src/ring.ts': RING, 'src/look.ts': LOOK };
  const built = model(written('frontend-fields', files));
  const name = (item: ItemId) => built.items[item]!.name.replace(/^Ring::/u, '');
  const look = built.references.filter((r) => built.files[r.file]!.path === 'src/look.ts' && r.line >= 3);
  const lines = new Map<number, string[]>();
  for (const r of look) {
    if (name(r.item) === 'take') continue;
    const line = lines.get(r.line) ?? [];
    line.push(`${name(r.item)}${r.copies ? '' : '!'}`);
    lines.set(r.line, line);
  }
  // `!`: what the code may change.
  assert.deepEqual(Object.fromEntries(lines), {
    // Scalars by annotation (a tuple of them too, and `Date`) or by a literal first value.
    3: ['name', 'size', 'flag', 'rows!', 'items!', 'head', 'tag', 'pair', 'list!', 'empty!', 'made!', 'sum!', 'when'],
    // Parameter properties, by annotation or default value.
    4: ['limit', 'most'],
    // Plain data lent to a call; an array of a type is no plain data.
    5: ['items', 'list', 'rows!', 'pair'],
    6: ['items'],
    7: ['rows!'],
    // Written, incremented, deleted, indexed, a method called, reached into.
    8: ['head!', 'head!', 'size!', 'items!', 'items!', 'rows!'],
    // Taken whole, kept in a name.
    9: ['items!'],
    10: ['items!'],
    // In a template, as a key in a string, as a value given.
    11: ['rows', 'rows', 'tag'],
    12: ['head', 'rows!', 'items!'],
  });
});

const QUEUE = text([
  'export interface Sink { put(x: number): void }',
  'export class Inner {',
  '  size = 0;',
  '  push(x: number): void { this.size += x; }',
  '  pop(): number { return this.size--; }',
  '  take(other: Inner): number { return other.size + this.size; }',
  '}',
  'export class Queue {',
  '  private _items: number[] = [];',
  '  private _head = 0;',
  '  #secret: number[] = [];',
  '  items: number[] = [];',
  '  head = 0;',
  '  inner = new Inner();',
  '  sink: Sink = { put() {} };',
  '  static made = 0;',
  '  get all() { return this._items; }',
  '  set first(h: number) { this._head = h; }',
  '  get first(): number { return this._head; }',
  '  get secret() { return this.#secret; }',
  '  parts(): [number[], number] { return [this.items, this.head]; }',
  '  kept(): number[] { const items = this._items; return items; }',
  '  withItems<R>(each: (items: number[]) => R): R { return each(this.items); }',
  '  cast() { return this.items as readonly number[]; }',
  '  firstItem() { return this._items[0]; }',
  '  reset() { this._items = []; }',
  '  size() { return this._items.length + 1; }',
  '  length() { return this._items.length; }',
  '  deep() { return this.inner.size; }',
  '  again() { return this.size(); }',
  '  static of() { return Queue.made; }',
  '  push(x: number): void { this.inner.push(x); }',
  '  pop() { return this.inner.pop(); }',
  '  wrap<T>(x: number): void { this.inner.push(x); }',
  '  put(x: number): void { this.sink.put(x); }',
  '  bound() { return this.inner.take(this.inner); }',
  '  literal() { this.inner.push(0); }',
  '  twice(x: number) { this.inner.push(x); this.inner.push(x); }',
  '  outside(x: number) { this.items.push(x); }',
  '  passOn = (x: number) => this.inner.push(x);',
  '}',
  'export function put(q: Inner, x: number): void { q.push(x); }',
  'export function over(a: string): void;',
  'export function over(a: string | number): void { put(new Inner(), 1); }',
  'export function ping(x: number): void { pong(x); }',
  'export function pong(x: number): void { ping(x); }',
  'export const relay = (q: Inner, x: number) => q.push(x);',
]);

test('forwarders pass a call on, accessors hand out or overwrite their own fields', () => {
  const built = model(written('frontend-wrappers', { 'package.json': '{"name":"p"}', 'src/queue.ts': QUEUE }));
  const name = (item: ItemId) => built.items[item]!.name;
  const list = (items: ItemId[]) => `[${items.map(name).join(', ')}]`;
  const wrappers = [...built.wrappers].sort((a, b) => a[0] - b[0]);
  assert.deepEqual(
    wrappers.map(([item, wrapper]) =>
      wrapper.kind === 'Forwarder'
        ? `${name(item)} -> ${name(wrapper.target)} ${list(wrapper.fields)}`
        : `${name(item)} lends ${list(wrapper.lent)} copies ${list(wrapper.copied)}${wrapper.toRead ? ' to read' : ''}`,
    ),
    [
      'Queue::<get>all lends [Queue::_items] copies [] to read',
      // What it overwrites it lends; a scalar it hands out it copies.
      'Queue::<set>first lends [Queue::_head] copies []',
      'Queue::<get>first lends [] copies [Queue::_head] to read',
      // `#secret` is a name, as any other (the port's text read `#` as an operator).
      'Queue::<get>secret lends [Queue::#secret] copies [] to read',
      'Queue::parts lends [Queue::items] copies [Queue::head] to read',
      'Queue::kept lends [Queue::_items] copies [] to read',
      // Handed to a callback, it can be changed.
      'Queue::withItems lends [Queue::items] copies []',
      // Not `cast` (`[]`), `firstItem` (an index), `reset` (a new value), `size`
      // (an operator), `length` and `deep` (what is not its own), `of` (static).
      'Queue::again -> Queue::size []',
      'Queue::push -> Inner::push [Queue::inner]',
      'Queue::pop -> Inner::pop [Queue::inner]',
      // Type parameters are types; an interface's method is called as a class's.
      'Queue::wrap -> Inner::push [Queue::inner]',
      'Queue::put -> Sink::put [Queue::sink]',
      'Queue::passOn -> Inner::push [Queue::inner]',
      // Not `bound` (passes a field), `literal`, `twice`, `outside` (an outside method), `over` (an overload).
      'put -> Inner::push []',
      // A chain of forwarders never loops: `pong` is no forwarder.
      'ping -> pong []',
      'relay -> Inner::push []',
    ],
  );
});

const MODS = text([
  'export type Mods = Readonly<{ shift: boolean; held: string[]; opts: { deep: number } }>;',
  'export type Loose = Partial<{ alt: boolean }>;',
  'export function get(): Mods { return { shift: false, held: [], opts: { deep: 1 } }; }',
]);

const OWN = text([
  'type Readonly<T> = { [K in keyof T]: T[K] };',
  'export type Own = Readonly<{ ctrl: boolean }>;',
]);

const PRESS = text([
  'import { get } from "./mods";',
  'export function press(): void {',
  '  get().shift; get().held; get().opts.deep;',
  '  if (get().held) {}',
  '}',
]);

test("an alias of the library's `Readonly<{ .. }>` has the object type's fields", () => {
  const files = { 'package.json': '{"name":"m"}', 'src/mods.ts': MODS, 'src/own.ts': OWN, 'src/press.ts': PRESS };
  const built = model(written('frontend-readonly', files));
  assert.deepEqual(
    built.items.map((item) => `${item.name} ${item.kind}`),
    [
      'Mods Type',
      'Mods::shift Field',
      'Mods::held Field',
      'Mods::opts Field',
      'Loose Type',
      'get Function',
      // A `Readonly` of the project's own is some other type.
      'Readonly Type',
      'Own Type',
      'press Function',
    ],
  );
  const press = built.references
    .filter((r) => built.files[r.file]!.path === 'src/press.ts' && built.items[r.item]!.kind === 'Field')
    .map((r) => `${r.line} ${built.items[r.item]!.name}${r.copies ? '' : '!'}`);
  // A scalar copied, an array kept; `deep` is part of `opts`, as in a plain alias. Tested, read.
  assert.deepEqual(press, ['3 Mods::shift', '3 Mods::held!', '3 Mods::opts!', '3 Mods::opts!', '4 Mods::held']);
});
