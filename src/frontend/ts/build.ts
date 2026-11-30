// A project's model: its package, its files' modules, the items they
// declare and the references their code writes. Test code is told by name.
// What code does with a field and which functions are wrappers come later
// (P4): until then no reference copies and no function is a wrapper.

import { realpathSync } from 'node:fs';
import { join } from 'node:path';

import type { Model } from '../../model/model.js';
import { Tree } from '../../model/tree.js';
import { compareStrings } from '../../order.js';
import { ToolError } from '../../tool.js';
import { Compiled } from './compiler.js';
import type { Detected } from './detect.js';
import { familyOf } from './detect.js';
import { collectItems, type Unit } from './items.js';
import { lineCount, modulePath, packageName } from './modules.js';
import { collectReferences } from './references.js';
import { isTestFile, isTestModule } from './tests.js';

/** `frontend (typescript)`, or `. (typescript)` where the run started. */
export function describe(project: Detected): string {
  const place = project.prefix.replace(/\/$/u, '');
  return `${place === '' ? '.' : place} (${project.language})`;
}

export function buildModel(project: Detected): Model {
  const name = packageName(project.root);
  // The compiler resolves links on its own: give it the paths it would.
  const root = realpathSync(project.root);
  const paths = [...project.files].sort(compareStrings);
  const compiled = Compiled.compile(root, paths.map((path) => join(root, path)), describe(project));
  const tree = new Tree();
  tree.rootIsPackage(name);
  const model: Model = { tree, files: [], items: [], references: [], wrappers: new Map() };
  const units: Unit[] = [];
  for (const path of paths) {
    const source = compiled.sourceFile(join(root, path));
    // Not in the program: its tsconfig.json leaves it out.
    if (source === undefined) continue;
    let module = tree.root();
    for (const part of modulePath(path, name)) module = tree.child(module, 'Module', part);
    units.push({ file: model.files.length, module, path, source, script: familyOf(path) === 'javascript' });
    const lines = lineCount(source.text);
    model.files.push({ path: `${project.prefix}${path}`, module, test: isTestFile(path), lines });
  }
  if (units.length === 0 && paths.length > 0) {
    throw new ToolError(
      `${describe(project)}: the compiler read none of its ${paths.length} source files; ` +
        'check that its tsconfig.json includes them',
    );
  }
  const items = collectItems(units, compiled);
  model.references = collectReferences(units, items, compiled);
  model.items = items.finish();
  for (const id of tree.ids()) {
    const node = tree.node(id);
    node.test = node.kind === 'Module' && isTestModule(node.name);
  }
  for (const reference of model.references) {
    reference.test = model.files[reference.file]!.test || tree.isTest(reference.from);
  }
  return model;
}
