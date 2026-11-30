// Files that import each other in a circle, by relative imports and requires
// only (no tsconfig paths, no packages), as a rough check that deslop's
// module-cycle misses none: node scripts/import-cycles.mjs <dir>

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const files = [];
(function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (/\.[cm]?[jt]sx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) files.push(path);
  }
})(root);

const known = new Set(files);
const endings = ['.js', '.ts', '.tsx', '.mjs', '.cjs', '/index.js', '/index.ts', '/index.tsx'];
const resolved = (from, specifier) => {
  const base = resolve(dirname(from), specifier);
  const swapped = [base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx')];
  const candidates = [base, ...swapped, ...endings.map((ending) => base + ending)];
  return candidates.find((candidate) => known.has(candidate));
};
const imports = new Map();
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  const out = new Set();
  for (const match of text.matchAll(/(?:require\(|from\s+|import\(\s*)['"](\.[^'"]+)['"]/g)) {
    const target = resolved(file, match[1]);
    if (target !== undefined && target !== file) out.add(target);
  }
  imports.set(file, [...out]);
}

// Tarjan's strongly connected components.
let next = 0;
const stack = [];
const onStack = new Set();
const index = new Map();
const low = new Map();
function visit(file) {
  index.set(file, next);
  low.set(file, next++);
  stack.push(file);
  onStack.add(file);
  for (const target of imports.get(file)) {
    if (!index.has(target)) {
      visit(target);
      low.set(file, Math.min(low.get(file), low.get(target)));
    } else if (onStack.has(target)) {
      low.set(file, Math.min(low.get(file), index.get(target)));
    }
  }
  if (low.get(file) !== index.get(file)) return;
  const component = [];
  let member;
  do {
    member = stack.pop();
    onStack.delete(member);
    component.push(relative(root, member));
  } while (member !== file);
  if (component.length > 1) console.log(component.length, component.sort().join(' '));
}
for (const file of files) if (!index.has(file)) visit(file);
