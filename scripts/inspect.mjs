// What the TypeScript frontend makes of a real project, to review findings
// (P5). Needs a build: `npm test` or `npx tsc6 -p tsconfig.json` first.
//
//   stats <dir>                     per project: files, lines, items by kind, references, wrappers, ms
//   at <dir> <file regex> <from> <to>   the references written in those lines
//   wrappers <dir> [name part]      forwarders and accessors, with targets and fields
//   outside <dir> <true|false> [n]  a sample of field references made outside the field's type
//                                   that copy (true) or do not (false), with their code
//
// as `node scripts/inspect.mjs stats ../some-repo`.
//
// Only the first project found under <dir> is inspected, except by `stats`.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const built = new URL('../build/src/frontend/ts/', import.meta.url);
const { detect } = await import(new URL('detect.js', built).href);
const { buildModel, describe } = await import(new URL('build.js', built).href);

const [command, dir = '.', ...rest] = process.argv.slice(2);
const first = () => buildModel(detect(dir, undefined)[0]);
const typeOf = (model, id) => {
  let item = model.items[id];
  while (item !== undefined && item.kind !== 'Type') {
    item = item.parent === undefined ? undefined : model.items[item.parent];
  }
  return item;
};
const texts = new Map();
const code = (path, line) => {
  if (!texts.has(path)) texts.set(path, readFileSync(join(dir, path), 'utf8').split('\n'));
  return texts.get(path)[line - 1].trim().slice(0, 150);
};

switch (command) {
  case 'stats':
    for (const project of detect(dir, undefined)) {
      const start = performance.now();
      const model = buildModel(project);
      const count = (values, key) => values.reduce((out, v) => ((out[key(v)] = (out[key(v)] ?? 0) + 1), out), {});
      console.log(describe(project), JSON.stringify({
        files: model.files.length,
        lines: model.files.reduce((sum, file) => sum + file.lines, 0),
        items: count(model.items, (item) => item.kind),
        references: model.references.length,
        copies: model.references.filter((r) => r.copies).length,
        wrappers: count([...model.wrappers.values()], (w) => w.kind),
        ms: Math.round(performance.now() - start),
      }));
    }
    break;
  case 'at': {
    const [pattern, from, to] = rest;
    const model = first();
    for (const r of model.references) {
      const path = model.files[r.file].path;
      if (!new RegExp(pattern).test(path) || r.line < Number(from) || r.line > Number(to)) continue;
      const item = model.items[r.item];
      const holder = r.holder === undefined ? '-' : model.items[r.holder].name;
      console.log(`${path}:${r.line}`, item.kind, item.name, r.copies ? 'copies' : '', `holder=${holder}`);
    }
    break;
  }
  case 'wrappers': {
    const model = first();
    const name = (id) => model.items[id].name;
    for (const [id, w] of model.wrappers) {
      if (rest[0] !== undefined && !name(id).includes(rest[0])) continue;
      const what = w.kind === 'Forwarder'
        ? `-> ${name(w.target)} via [${w.fields.map(name)}]`
        : `lent [${w.lent.map(name)}] copied [${w.copied.map(name)}] toRead=${w.toRead}`;
      const file = model.items[id].file;
      console.log(w.kind, name(id), what, file === undefined ? '' : model.files[file].path);
    }
    break;
  }
  case 'outside': {
    const [copies, n = '25'] = rest;
    const model = first();
    const found = model.references.filter((r) => {
      if (model.items[r.item].kind !== 'Field' || r.test || String(r.copies) !== copies) return false;
      const type = typeOf(model, r.item);
      return type !== undefined && (r.holder === undefined || typeOf(model, r.holder) !== type);
    });
    console.log(`${found.length} references`);
    // The same sample each time.
    let seed = 7;
    const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let i = 0; i < Number(n) && found.length > 0; i++) {
      const r = found[Math.floor(random() * found.length)];
      const path = model.files[r.file].path;
      console.log(model.items[r.item].name.padEnd(40), `${path}:${r.line}`, '|', code(path, r.line));
    }
    break;
  }
  default:
    console.error('usage: node scripts/inspect.mjs stats|at|wrappers|outside <dir> ...');
    process.exit(2);
}
