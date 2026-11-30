// What code does with a field it names (spec 8.8), judged on the syntax
// tree: the port's `what_code_does_with_a_field` and
// `the_member_reached_into_next`, and when a value is lent whole.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { judge } from '../../src/frontend/ts/access.js';
import { ts } from '../../src/frontend/ts/compiler.js';

/** `access`, `access .member` or `access whole`, for the last `needle` in `code`. */
function judged(code: string, needle: string, call = false): string {
  const source = ts.createSourceFile('a.ts', code, ts.ScriptTarget.Latest, true);
  const at = code.lastIndexOf(needle);
  let name: ts.Node | undefined;
  const visit = (node: ts.Node): void => {
    const named = ts.isIdentifier(node) || ts.isStringLiteralLike(node);
    if (named && node.getStart(source) === at) name = node;
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.ok(name, `${needle} in ${code}`);
  const { access, member, whole } = judge(name, call);
  return `${access}${member === undefined ? '' : ` .${member.text}`}${whole ? ' whole' : ''}`;
}

test('what code does with a field', () => {
  const cases: [string, string, string][] = [
    ['q.head = 1;', 'head', 'Write'],
    ['q.head += 1;', 'head', 'Write'],
    ['q.head++;', 'head', 'Write'],
    ['++q.head;', 'head', 'Write'],
    ['q?.head ??= 2;', 'head', 'Write'],
    ['q.head! = 1;', 'head', 'Write'],
    ['q.items[0];', 'items', 'Write'],
    ['delete q.items;', 'items', 'Write'],
    // Deleting a path writes every field on it.
    ['delete q.a.b;', 'a', 'Write'],
    ['q.items.push(1);', 'items', 'Use .push'],
    ['q.items!.push(1);', 'items', 'Use .push'],
    ['const x = q.head == 1;', 'head', 'Use'],
    ['f({ name: 1 });', 'name', 'Read'],
    ['`${q.items}`;', 'items', 'Read'],
    ['q["items"].push(1);', '"items"', 'Read'],
    ['const { items } = q;', 'items', 'Use'],
    ['const { items: list } = q;', 'items', 'Use'],
    // As the port's tokens read them: what follows is no `=` or `[` right after the name.
    ['(q.head) = 1;', 'head', 'Use'],
    ['q.items?.[0];', 'items', 'Use'],
  ];
  for (const [code, needle, expected] of cases) assert.equal(judged(code, needle), expected, code);
});

test('the member reached into next, past a call', () => {
  assert.equal(judged('const a = user.address.city;', 'address'), 'Use .city');
  assert.equal(judged('const b = queue.limit().value;', 'limit', true), 'Use .value');
  assert.equal(judged('const c = q.items;', 'items'), 'Use');
  assert.equal(judged('const d = q.items()[0];', 'items', true), 'Write');
});

test('a value lent whole for the moment, and one kept or reached into', () => {
  const cases: [string, string, string][] = [
    ['sum(q.items);', 'items', 'Use whole'],
    ['sum(a, q.items);', 'items', 'Use whole'],
    ['this.add(q.items);', 'items', 'Use whole'],
    ['new Set(q.items);', 'items', 'Use whole'],
    ['for (const x of q.items) {}', 'items', 'Use whole'],
    ['[...q.items];', 'items', 'Use whole'],
    ['k in q.items;', 'items', 'Use whole'],
    ['const items = q.items;', 'items', 'Use'],
    ['[a, q.items];', 'items', 'Use'],
    ['sum(q.items!);', 'items', 'Use'],
    ['sum<number>(q.items);', 'items', 'Use'],
    ['f()(q.items);', 'items', 'Use'],
    ['sum(q.items.length);', 'items', 'Use .length'],
    ['sum(f().items);', 'items', 'Use'],
  ];
  for (const [code, needle, expected] of cases) assert.equal(judged(code, needle), expected, code);
  assert.equal(judged('sum(q.parts());', 'parts', true), 'Use whole');
});
