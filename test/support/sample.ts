// Small models for the graph's and the lints' tests: one package, `p`, with
// one file for each module (`src/<path>.rs`, as the original's samples).

import type { ItemId, ItemKind, Model } from '../../src/model/model.js';
import { Tree, type NodeId } from '../../src/model/tree.js';

export class Sample {
  readonly model: Model;

  constructor() {
    const tree = new Tree();
    tree.child(tree.root(), 'Package', 'p');
    this.model = { tree, files: [], items: [], references: [], wrappers: new Map() };
  }

  /** The module at `path` below the package, `""` for the package itself. */
  module(path: string): NodeId {
    const tree = this.model.tree;
    let node = tree.child(tree.root(), 'Package', 'p');
    for (const name of path.split('::').filter((name) => name !== '')) {
      node = tree.child(node, 'Module', name);
    }
    if (!this.model.files.some((file) => file.module === node)) {
      this.model.files.push({
        path: `src/${path.replaceAll('::', '/')}.rs`,
        module: node,
        test: false,
        lines: 1,
      });
    }
    return node;
  }

  /** A file of `module`'s at `path`, of `lines` lines. */
  file(module: NodeId, path: string, lines: number): void {
    this.model.files.push({ path, module, test: false, lines });
  }

  item(owner: NodeId, name: string, kind: ItemKind): ItemId {
    const file = this.model.files.findIndex((file) => file.module === owner);
    this.model.items.push({
      name,
      owner,
      module: undefined,
      file: file < 0 ? undefined : file,
      kind,
      parent: undefined,
      traitImpl: false,
      takesSelf: false,
      holdsNothing: false,
    });
    return this.model.items.length - 1;
  }

  /** An item of `parent`'s, written in `owner`. */
  member(parent: ItemId, owner: NodeId, name: string, kind: ItemKind): ItemId {
    const id = this.item(owner, name, kind);
    this.model.items[id]!.parent = parent;
    return id;
  }

  /** A reference to `item` in `holder`'s code, on a line of its own. */
  refer(holder: ItemId, item: ItemId): void {
    const from = this.model.items[holder]!.owner;
    const file = this.model.files.findIndex((file) => file.module === from);
    if (file < 0) throw new Error('a module of the sample has a file');
    this.model.references.push({
      file,
      line: this.model.references.length + 1,
      from,
      holder,
      item,
      copies: false,
      test: false,
    });
  }

  /** The same, where the code only takes a copy of `item`'s value. */
  read(holder: ItemId, item: ItemId): void {
    this.refer(holder, item);
    this.model.references[this.model.references.length - 1]!.copies = true;
  }

  /** The item named `name`. */
  named(name: string): ItemId {
    const at = this.model.items.findIndex((item) => item.name === name);
    if (at < 0) throw new Error(`no item ${name}`);
    return at;
  }
}
