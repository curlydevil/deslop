// Every lint over a model. `module-cycle` reads which modules use which, by
// where code is written; `tangle`, `field-leak` and `shallow-module` read the
// graph of which things know which, wherever they are written;
// `wide-directory` and `long-file` read how the files are laid out.

import { Graph } from '../graph/graph.js';
import type { Model } from '../model/model.js';
import type { NodeId } from '../model/tree.js';
import { compareStrings } from '../order.js';
import { checkCycles } from './cycles.js';
import { type Diagnostic, lintOrder } from './diagnostic.js';
import { checkLayout } from './layout.js';
import { checkLeaks } from './leaks.js';
import { checkShallow } from './shallow.js';
import { checkTangles } from './tangles.js';

/** Every lint over `model`, optionally only where `scope`, a package or module, is concerned. */
export function check(model: Model, scope?: NodeId): Diagnostic[] {
  const graph = new Graph(model);
  const diagnostics = [
    ...checkCycles(model, scope),
    ...checkTangles(model, graph, scope),
    ...checkLeaks(model, graph, scope),
    ...checkShallow(model, graph, scope),
    ...checkLayout(model, scope),
  ];
  return sortDiagnostics(diagnostics);
}

/** By lint, then key; stable. */
export function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort((a, b) => lintOrder(a.lint) - lintOrder(b.lint) || compareStrings(a.key, b.key));
}

/** The package or module named `query`: `my_pkg::store`, or with `-` for `_`. */
export function resolveNode(model: Model, query: string): NodeId | undefined {
  const { tree } = model;
  const normalized = query.replaceAll('-', '_');
  return tree.ids().find((id) => {
    if (tree.node(id).kind === 'Workspace') return false;
    const shown = tree.display(id);
    return shown === query || shown === normalized;
  });
}
