// `module-cycle`: sibling modules that use each other in a circle, so there
// is no order to read them in. A module uses a sibling when code written in
// it or inside it names an item written in the sibling or inside it. What a
// module and the modules inside it use of each other makes no circle, and
// neither do packages, which their package manager keeps in order.
import { circles } from '../graph/components.js';
import { compareNumbers, compareStrings, sortedNumbers } from '../order.js';
import { circleReport, counted, inScope, listed, Tie } from './shared.js';
export function checkCycles(model, scope) {
    const { tree } = model;
    const byParent = new Map();
    for (const reference of model.references) {
        if (reference.test)
            continue;
        const item = model.items[reference.item];
        const test = tree.isTest(item.owner) || (item.file !== undefined && model.files[item.file].test);
        if (item.kind === 'Module' || test)
            continue;
        const found = siblings(tree, reference.from, item.owner);
        if (found === undefined)
            continue;
        const [parent, user, used] = found;
        let ties = byParent.get(parent);
        if (ties === undefined) {
            ties = new Map();
            byParent.set(parent, ties);
        }
        const key = `${user},${used}`;
        let entry = ties.get(key);
        if (entry === undefined) {
            entry = { user, used, tie: new Tie() };
            ties.set(key, entry);
        }
        entry.tie.add(model, reference.item, reference, user);
    }
    const diagnostics = [];
    for (const parent of sortedNumbers(byParent.keys())) {
        const ties = sortedTies(byParent.get(parent));
        const children = sortedNumbers(new Set(ties.flatMap(({ user, used }) => [user, used])));
        const place = (child) => children.indexOf(child);
        const uses = children.map(() => []);
        for (const { user, used } of ties)
            uses[place(user)].push(place(used));
        for (const circle of circles(uses)) {
            const members = circle.map((at) => children[at]);
            if (members.some((member) => inScope(tree, scope, member))) {
                diagnostics.push(diagnostic(model, parent, members, ties));
            }
        }
    }
    return diagnostics;
}
function sortedTies(ties) {
    return [...ties.values()].sort((a, b) => compareNumbers(a.user, b.user) || compareNumbers(a.used, b.used));
}
/**
 * The module that holds both `a` and `b`, and its children that hold each,
 * unless one of the two holds the other or they are in different packages.
 */
function siblings(tree, a, b) {
    const parent = tree.commonAncestor(a, b);
    if (parent === a || parent === b || tree.node(parent).kind === 'Workspace')
        return undefined;
    const child = (of) => tree.ancestors(of).find((node) => tree.parent(node) === parent);
    const [user, used] = [child(a), child(b)];
    return user === undefined || used === undefined ? undefined : [parent, user, used];
}
function diagnostic(model, parent, members, ties) {
    const { tree } = model;
    const name = (module) => tree.node(module).name;
    const names = members.map(name).sort(compareStrings);
    const keys = members.map((member) => tree.display(member)).sort(compareStrings);
    const inside = ties
        .filter(({ user, used }) => members.includes(user) && members.includes(used))
        .map(({ user, used, tie }) => [[name(user), name(used)], tie]);
    const [location, tieNotes, picture] = circleReport(model, 'uses', 'module', members.length, inside);
    return {
        lint: 'module-cycle',
        key: keys.join(','),
        message: `${counted(members.length, 'module')} in \`${tree.display(parent)}\` use each other in a circle`,
        location,
        notes: [`members: ${listed(names)}`, ...tieNotes],
        picture,
    };
}
