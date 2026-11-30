// The hierarchy: the workspace, its packages, each inside the package whose
// directory holds it, and their modules. A package's node is its root
// module. A directory that is not a package is not a level.
export class Tree {
    nodes = [
        { name: '', kind: 'Workspace', parent: undefined, depth: 0, test: false },
    ];
    children = new Map();
    root() {
        return 0;
    }
    /** Makes the root the package `name`, for a package at the workspace's own directory. */
    rootIsPackage(name) {
        const root = this.node(this.root());
        root.kind = 'Package';
        root.name = name;
    }
    /** The child of `parent` with this kind and name, made if it is new. */
    child(parent, kind, name) {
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
    node(id) {
        const node = this.nodes[id];
        if (node === undefined) {
            throw new Error(`no node ${id}`);
        }
        return node;
    }
    /** Every node, each after its parent. */
    ids() {
        return this.nodes.map((_, id) => id);
    }
    parent(id) {
        return this.node(id).parent;
    }
    /** `id`, then its parent, up to the root. */
    ancestors(id) {
        const out = [];
        for (let at = id; at !== undefined; at = this.parent(at)) {
            out.push(at);
        }
        return out;
    }
    commonAncestor(a, b) {
        let [x, y] = [a, b];
        while (this.node(x).depth > this.node(y).depth)
            x = this.parentOf(x);
        while (this.node(y).depth > this.node(x).depth)
            y = this.parentOf(y);
        while (x !== y) {
            x = this.parentOf(x);
            y = this.parentOf(y);
        }
        return x;
    }
    isWithin(id, ancestor) {
        return this.ancestors(id).includes(ancestor);
    }
    /** The package `id` is in: itself, or its closest package ancestor. */
    packageOf(id) {
        return this.ancestors(id).find((a) => this.node(a).kind === 'Package');
    }
    isTest(id) {
        return this.ancestors(id).some((a) => this.node(a).test);
    }
    /** `my_crate::kinds::epoll` for a module, `.` for the workspace. */
    display(id) {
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
    parentOf(id) {
        const parent = this.parent(id);
        if (parent === undefined) {
            throw new Error(`node ${id} has no parent`);
        }
        return parent;
    }
}
