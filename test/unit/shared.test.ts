import { test } from 'node:test';
import assert from 'node:assert/strict';

import { counted, grouped, listed, shortestCircle, withoutGenerics } from '../../src/lints/shared.js';
import { withSlashes } from '../../src/paths.js';

test('a name without its generic arguments', () => {
  assert.equal(withoutGenerics('<Vec<T> as From<(A, B)>>::from'), '<Vec as From>::from');
  assert.equal(withoutGenerics('Ready::new'), 'Ready::new');
  assert.equal(withoutGenerics('Map<string, Array<number>>'), 'Map');
  // A `<` after no name opens nothing.
  assert.equal(withoutGenerics('a < b'), 'a < b');
});

test('the circle drawn is the shortest through the first tie, the cheapest', () => {
  const tie = (user: string, used: string) => [user, used] as const;
  assert.deepEqual(shortestCircle([tie('a', 'b'), tie('b', 'c'), tie('c', 'a')]), [0, 1, 2]);
  assert.deepEqual(shortestCircle([tie('a', 'b'), tie('b', 'c'), tie('c', 'a'), tie('b', 'a')]), [0, 3]);
  const twoWays = [tie('a', 'b'), tie('b', 'd'), tie('b', 'c'), tie('c', 'a'), tie('d', 'a')];
  assert.deepEqual(shortestCircle(twoWays), [0, 1, 4]);
});

test('names under one name are written once', () => {
  assert.equal(grouped(['LIMIT']), 'LIMIT');
  assert.equal(grouped(['Stream::new']), 'Stream::new');
  assert.equal(
    grouped(['Stream', 'LIMIT', 'Stream::new', 'Stream::Kind::Ready']),
    'Stream::{self, new, Kind::Ready}, LIMIT',
  );
});

test('lists stop at seven, and counts take their plural', () => {
  const letters = 'abcdefghij'.split('');
  assert.equal(listed(letters.slice(0, 7)), 'a, b, c, d, e, f, g');
  assert.equal(listed(letters), 'a, b, c, d, e, f, g, +3 more');
  assert.equal(listed([]), '');
  assert.equal(counted(1, 'module'), '1 module');
  assert.equal(counted(0, 'module'), '0 modules');
  assert.equal(counted(2, 'more tie'), '2 more ties');
});

test('a path has slashes whichever separator its platform writes', () => {
  assert.equal(withSlashes('src\\lint\\a.ts', '\\'), 'src/lint/a.ts');
  assert.equal(withSlashes('src/lint/a.ts', '\\'), 'src/lint/a.ts');
  // A Unix file's name can hold a backslash.
  assert.equal(withSlashes('src/a\\b.ts', '/'), 'src/a\\b.ts');
});
