// `shallow-module`: a package, or a module with child modules, that shows
// more functions than a reader holds in mind, at least as many as it hides,
// and a list that long: more things, or more functions of one thing. A
// reader learns an interface one list at a time, the things it shows and
// then the functions of one thing, so a few small types pass where one wide
// type does not. A thing's functions are its methods and the module's free
// functions that use it; one that uses none of the module's types is a thing
// of its own. It counts its working functions: those that are not wrappers
// and not required by a contract, each at its thing's home, so a method at
// its type's. It shows those that code outside it uses, through wrappers;
// code is outside by its function's home, or by its module where no function
// holds it. It shows a thing when it shows one of its functions.
import { compareLists, compareStrings, sortedNumbers } from '../order.js';
import { counted, HELD_IN_MIND, inScope, listed, moduleLocation, withoutGenerics } from './shared.js';
/**
 * What a module hides for each function it shows, at break-even: a module
 * is shallow when the cost of learning its interface is not outweighed by
 * what it hides (A Philosophy of Software Design).
 */
const BREAK_EVEN = 1;
export function checkShallow(model, graph, scope) {
    const { tree } = model;
    const judgedModules = judged(tree);
    const home = (item) => {
        const thing = graph.thingOf[item];
        return thing === undefined ? undefined : graph.things[thing].home;
    };
    const working = (item) => {
        const function_ = model.items[item];
        return function_.kind === 'Function' && !function_.traitImpl && !model.wrappers.has(item);
    };
    const total = new Map();
    for (let item = 0; item < model.items.length; item++) {
        const at = home(item);
        if (at === undefined || !working(item))
            continue;
        for (const module of modulesAround(tree, at)) {
            if (judgedModules.has(module))
                total.set(module, (total.get(module) ?? 0) + 1);
        }
    }
    const shown = new Map();
    for (const usage of graph.uses) {
        const at = home(usage.item);
        if (at === undefined || !working(usage.item))
            continue;
        const userAt = usage.user === undefined
            ? model.references[usage.reference].from
            : graph.things[usage.user].home;
        for (const module of modulesAround(tree, at)) {
            if (within(tree, userAt, module))
                break;
            if (judgedModules.has(module)) {
                let set = shown.get(module);
                if (set === undefined) {
                    set = new Set();
                    shown.set(module, set);
                }
                set.add(usage.item);
            }
        }
    }
    const known = typesKnown(model, graph);
    const diagnostics = [];
    for (const module of sortedNumbers(judgedModules)) {
        const all = total.get(module) ?? 0;
        const visible = shown.get(module);
        if (visible === undefined)
            continue;
        const hidden = Math.max(all - visible.size, 0);
        const [notes, long] = tooLong(lists(model, graph, known, module, visible));
        const shallow = visible.size > HELD_IN_MIND && notes.length > 0 && hidden <= visible.size * BREAK_EVEN;
        if (shallow && inScope(tree, scope, module)) {
            const name = tree.display(module);
            diagnostics.push({
                lint: 'shallow-module',
                key: name,
                message: `\`${name}\` is shallow: it shows ${visible.size} of its ${counted(all, 'function')}`,
                location: moduleLocation(model, module),
                notes,
                picture: { kind: 'Lists', shown: visible.size, hidden, lists: long },
            });
        }
    }
    return diagnostics;
}
/** The types each free function knows: those whose items its code uses. */
function typesKnown(model, graph) {
    const kind = (thing) => model.items[graph.things[thing].item].kind;
    const known = new Map();
    for (const usage of graph.uses) {
        const used = graph.thingOf[usage.item];
        if (usage.user === undefined || used === undefined)
            continue;
        if (kind(usage.user) === 'Function' && kind(used) === 'Type') {
            let set = known.get(usage.user);
            if (set === undefined) {
                set = new Set();
                known.set(usage.user, set);
            }
            set.add(used);
        }
    }
    return known;
}
/**
 * The lists a reader learns what `module` shows by, one at a time: each
 * thing it shows, by name, with the names of its functions there, widest
 * first. A method is on its type's list, and a free function on the list of
 * each type of `module` it knows, or on its own if it knows none.
 */
function lists(model, graph, known, module, shown) {
    const name = (item) => withoutGenerics(model.items[item].name);
    const ofModule = (ty) => within(model.tree, graph.things[ty].home, module);
    const byThing = new Map();
    for (const function_ of sortedNumbers(shown)) {
        const thing = graph.thingOf[function_];
        if (thing === undefined)
            continue;
        let on = [thing];
        if (graph.things[thing].item === function_) {
            const types = sortedNumbers(known.get(thing) ?? []).filter(ofModule);
            if (types.length > 0)
                on = types;
        }
        for (const list of on) {
            const functions = byThing.get(list);
            if (functions)
                functions.push(name(function_));
            else
                byThing.set(list, [name(function_)]);
        }
    }
    const out = sortedNumbers(byThing.keys()).map((thing) => [
        name(graph.things[thing].item),
        [...byThing.get(thing)].sort(compareStrings),
    ]);
    out.sort(([a, fa], [b, fb]) => compareStrings(a, b) || compareLists(fa, fb, compareStrings));
    out.sort(([, fa], [, fb]) => fb.length - fa.length);
    return out;
}
/**
 * A note for each of `lists` longer than a reader holds in mind, the list
 * of things first, then each thing's functions; and each such list's name
 * and length, `things` for the list of things.
 */
function tooLong(lists) {
    const notes = [];
    const long = [];
    if (lists.length > HELD_IN_MIND) {
        notes.push(`shows ${counted(lists.length, 'thing')}: ${listed(lists.map(([thing]) => thing))}`);
        long.push(['things', lists.length]);
    }
    for (const [thing, functions] of lists) {
        if (functions.length > HELD_IN_MIND) {
            notes.push(`\`${thing}\` shows ${counted(functions.length, 'function')}: ${listed(functions)}`);
            long.push([thing, functions.length]);
        }
    }
    return [notes, long];
}
/** Every package, and every non-test module with child modules. */
function judged(tree) {
    const parents = new Set();
    for (const id of tree.ids()) {
        const parent = tree.parent(id);
        if (parent !== undefined && !tree.isTest(id))
            parents.add(parent);
    }
    return new Set(tree.ids().filter((id) => {
        if (tree.isTest(id))
            return false;
        const kind = tree.node(id).kind;
        return kind === 'Package' || (kind === 'Module' && parents.has(id));
    }));
}
/** `node`, then the modules around it, up to its package. */
function modulesAround(tree, node) {
    const package_ = tree.packageOf(node);
    const out = [];
    for (const at of tree.ancestors(node)) {
        if (tree.packageOf(at) !== package_ || tree.node(at).kind === 'Workspace')
            break;
        out.push(at);
    }
    return out;
}
/** Whether `node` is in `module`'s subtree, its package's code and not another's. */
function within(tree, node, module) {
    return tree.isWithin(node, module) && tree.packageOf(node) === tree.packageOf(module);
}
