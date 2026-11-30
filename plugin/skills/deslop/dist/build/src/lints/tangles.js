// `tangle`: things that know each other in a circle, written in more than
// one module, or more of them than a reader holds in mind. Where a tangle is
// written is its members' homes and the modules of the references that tie
// it, so moving a member's code or lifting a member into the parent module
// changes nothing.
import { compareNumbers, compareStrings, sortedNumbers } from '../order.js';
import { circleReport, counted, fullName, HELD_IN_MIND, inScope, listed, Tie, } from './shared.js';
export function checkTangles(model, graph, scope) {
    const written = graph.tangles.map((members) => ({
        modules: new Set(members.map((member) => graph.things[member].home)),
        ties: new Map(),
    }));
    for (const usage of graph.uses) {
        const user = usage.user;
        const used = graph.thingOf[usage.item];
        if (user === undefined || used === undefined || user === used)
            continue;
        const tangle = graph.tangleOf[user];
        if (tangle === undefined || graph.tangleOf[used] !== tangle)
            continue;
        const reference = model.references[usage.reference];
        const into = written[tangle];
        into.modules.add(reference.from);
        const key = `${user},${used}`;
        let entry = into.ties.get(key);
        if (entry === undefined) {
            entry = { user, used, tie: new Tie() };
            into.ties.set(key, entry);
        }
        entry.tie.add(model, usage.item, reference, reference.from);
    }
    const diagnostics = [];
    graph.tangles.forEach((members, index) => {
        const into = written[index];
        const concerned = members.some((member) => inScope(model.tree, scope, graph.things[member].home));
        if (concerned && (into.modules.size > 1 || members.length > HELD_IN_MIND)) {
            diagnostics.push(diagnostic(model, graph, members, into));
        }
    });
    return diagnostics;
}
function diagnostic(model, graph, members, written) {
    const names = members.map((member) => fullName(model, graph, member)).sort(compareStrings);
    const ties = [...written.ties.values()]
        .sort((a, b) => compareNumbers(a.user, b.user) || compareNumbers(a.used, b.used))
        .map(({ user, used, tie }) => [[fullName(model, graph, user), fullName(model, graph, used)], tie]);
    const [location, tieNotes, picture] = circleReport(model, 'knows', 'thing', members.length, ties);
    const notes = [`members: ${listed(names)}`];
    const modules = sortedNumbers(written.modules);
    if (modules.length > 1) {
        const shown = modules.map((module) => model.tree.display(module)).sort(compareStrings);
        notes.push(`written in: ${listed(shown)}`);
    }
    notes.push(...tieNotes);
    const count = names.length;
    const message = modules.length === 1
        ? `${count} things know each other in a circle, all in \`${model.tree.display(modules[0])}\``
        : `${count} things know each other in a circle, across ${counted(modules.length, 'module')}`;
    return { lint: 'tangle', key: names.join(','), message, location, notes, picture };
}
