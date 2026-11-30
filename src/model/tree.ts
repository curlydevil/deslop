// The hierarchy: the workspace, its packages, each inside the package whose
// directory holds it, and their modules. A package's node is its root
// module. A directory that is not a package is not a level.

export type NodeId = number;

export type NodeKind = 'Workspace' | 'Package' | 'Module';

export interface TreeNode {
  name: string;
  kind: NodeKind;
  parent: NodeId | undefined;
  depth: number;
  /** Test code, and so is everything inside it (see `Tree.isTest`). */
  test: boolean;
}

export class Tree {
  private readonly nodes: TreeNode[] = [
    { name: '', kind: 'Workspace', parent: undefined, depth: 0, test: false },
  ];
  private readonly children = new Map<string, NodeId>();

  root(): NodeId {
    return 0;
  }

  /** Makes the root the package `name`, for a package at the workspace's own directory. */
  rootIsPackage(name: string): void {
    const root = this.node(this.root());
    root.kind = 'Package';
    root.name = name;
  }

  /** The child of `parent` with this kind and name, made if it is new. */
  child(parent: NodeId, kind: NodeKind, name: string): NodeId {
    const key = `${parent}\u0000${kind}\u0000${name}`;
    const known = this.children.get(key);
    if (known !== undefined) {
      return known;
    }
    const id = this.nodes.length;
    this.nodes.push({ name, kind, parent, depth: this.node(parent).depth + 1, test: false });
    this.children.set(key, id);
    return id;
  }

  node(id: NodeId): TreeNode {
    const node = this.nodes[id];
    if (node === undefined) {
      throw new Error(`no node ${id}`);
    }
    return node;
  }

  /** Every node, each after its parent. */
  ids(): NodeId[] {
    return this.nodes.map((_, id) => id);
  }

  parent(id: NodeId): NodeId | undefined {
    return this.node(id).parent;
  }

  /** `id`, then its parent, up to the root. */
  ancestors(id: NodeId): NodeId[] {
    const out: NodeId[] = [];
    for (let at: NodeId | undefined = id; at !== undefined; at = this.parent(at)) {
      out.push(at);
    }
    return out;
  }

  commonAncestor(a: NodeId, b: NodeId): NodeId {
    let [x, y] = [a, b];
    while (this.node(x).depth > this.node(y).depth) x = this.parentOf(x);
    while (this.node(y).depth > this.node(x).depth) y = this.parentOf(y);
    while (x !== y) {
      x = this.parentOf(x);
      y = this.parentOf(y);
    }
    return x;
  }

  isWithin(id: NodeId, ancestor: NodeId): boolean {
    return this.ancestors(id).includes(ancestor);
  }

  /** The package `id` is in: itself, or its closest package ancestor. */
  packageOf(id: NodeId): NodeId | undefined {
    return this.ancestors(id).find((a) => this.node(a).kind === 'Package');
  }

  isTest(id: NodeId): boolean {
    return this.ancestors(id).some((a) => this.node(a).test);
  }

  /** `my_crate::kinds::epoll` for a module, `.` for the workspace. */
  display(id: NodeId): string {
    const node = this.node(id);
    switch (node.kind) {
      case 'Package':
        return node.name;
      case 'Module':
        return `${this.display(this.parentOf(id))}::${node.name}`;
      case 'Workspace':
        return '.';
    }
  }

  private parentOf(id: NodeId): NodeId {
    const parent = this.parent(id);
    if (parent === undefined) {
      throw new Error(`node ${id} has no parent`);
    }
    return parent;
  }
}
