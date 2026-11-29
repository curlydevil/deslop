// `field-leak`: code that works on a field of a type it is not part of. A
// type guards its fields when it keeps at least one of them to itself and
// has a method of its own with a `self` parameter, not a wrapper, that uses
// them. A marker field holds nothing to keep and plays no part. Then each of
// its fields that an outsider writes, borrows, indexes or calls a method on,
// directly or through a getter or setter, is known outside it. Reading a
// value is no leak, with or without a getter. Neither is calling a method
// that passes the call on to a field, whose callers never see the field. Its
// insiders are its own definition and methods, wherever they are written,
// and the things in its tangle. Visibility keywords play no part.

import type { Graph, ThingId, Use } from '../graph/graph.js';
import type { ItemId, Model } from '../model/model.js';
import type { NodeId } from '../model/tree.js';
import { compareNumbers, compareStrings, sortedNumbers } from '../order.js';
import type { Diagnostic, Location } from './diagnostic.js';
import {
  clickable,
  compareLocations,
  counted,
  HELD_IN_MIND,
  inScope,
  listed,
  withoutGenerics,
} from './shared.js';

export function checkLeaks(model: Model, graph: Graph, scope: NodeId | undefined): Diagnostic[] {
  const fields = new Map<ThingId, ItemId[]>();
  model.items.forEach((item, index) => {
    const ofStruct = item.parent !== undefined && model.items[item.parent]!.kind === 'Type';
    const thing = graph.thingOf[index];
    if (item.kind === 'Field' && ofStruct && !item.holdsNothing && thing !== undefined) {
      const list = fields.get(thing);
      if (list) list.push(index);
      else fields.set(thing, [index]);
    }
  });
  const outside = new Map<ItemId, Use[]>();
  const working = new Set<ThingId>();
  for (const usage of graph.uses) {
    const field = model.items[usage.item]!;
    const owner = graph.thingOf[usage.item];
    if (field.kind !== 'Field' || owner === undefined) continue;
    const tangle = graph.tangleOf[owner];
    const insider =
      usage.user !== undefined &&
      (usage.user === owner || (tangle !== undefined && graph.tangleOf[usage.user] === tangle));
    if (!insider) {
      const list = outside.get(usage.item);
      if (list) list.push(usage);
      else outside.set(usage.item, [usage]);
    } else if (usage.user === owner && works(model, usage)) {
      working.add(owner);
    }
  }
  const diagnostics: Diagnostic[] = [];
  for (const thing of sortedNumbers(fields.keys())) {
    const own = fields.get(thing)!;
    const kept = own.some((field) => !outside.has(field));
    if (!kept || !working.has(thing)) continue;
    for (const field of own) {
      const uses = (outside.get(field) ?? []).filter((usage) => !usage.copies);
      if (uses.length === 0) continue;
      const home = graph.things[thing]!.home;
      const concerned =
        inScope(model.tree, scope, home) ||
        uses.some((usage) => inScope(model.tree, scope, model.references[usage.reference]!.from));
      if (concerned) {
        diagnostics.push(diagnostic(model, graph, thing, field, uses, others(model, field, own, outside)));
      }
    }
  }
  return diagnostics;
}

/** Whether `usage` is by a method with a `self` parameter: one that works on its type's fields. */
function works(model: Model, usage: Use): boolean {
  const holder = model.references[usage.reference]!.holder;
  if (holder === undefined) return false;
  const item = model.items[holder]!;
  return item.kind === 'Function' && item.takesSelf;
}

/** What a picture of a leak says of the type's other fields: known outside too, or kept. */
function others(model: Model, field: ItemId, fields: ItemId[], outside: Map<ItemId, Use[]>): string[] {
  const known: string[] = [];
  const kept: string[] = [];
  for (const other of fields) {
    if (other === field) continue;
    const uses = outside.get(other);
    if (uses === undefined) kept.push(bareName(model, other));
    else if (uses.some((usage) => !usage.copies)) known.push(bareName(model, other));
  }
  const out: string[] = [];
  if (known.length > 0) out.push(`also known outside: ${listed(known)}`);
  if (kept.length > 0) out.push(`kept: ${listed(kept)}`);
  return out;
}

/** `items` for `RunQueue::items`. */
function bareName(model: Model, field: ItemId): string {
  const name = model.items[field]!.name;
  const at = name.lastIndexOf('::');
  return at < 0 ? name : name.slice(at + 2);
}

function diagnostic(
  model: Model,
  graph: Graph,
  thing: ThingId,
  field: ItemId,
  uses: Use[],
  others: string[],
): Diagnostic {
  const { tree } = model;
  const sites = new Map<string, [Location, string]>();
  const places = new Map<NodeId, Set<string>>();
  for (const usage of uses) {
    const reference = model.references[usage.reference]!;
    let user: string;
    if (reference.holder !== undefined) {
      const holder = model.items[reference.holder]!;
      user = `${tree.display(holder.owner)}::${withoutGenerics(holder.name)}`;
    } else {
      user = tree.display(reference.from);
    }
    const through =
      usage.through === undefined
        ? ''
        : `, through \`${withoutGenerics(model.items[usage.through]!.name)}\``;
    const at: Location = { file: model.files[reference.file]!.path, line: reference.line };
    const key = `${at.file}\u0000${at.line}`;
    let inModule = places.get(reference.from);
    if (inModule === undefined) {
      inModule = new Set();
      places.set(reference.from, inModule);
    }
    inModule.add(key);
    if (!sites.has(key)) sites.set(key, [at, `\`${user}\`${through}`]);
  }
  const ordered = [...sites.values()].sort(([a], [b]) => compareLocations(a, b));
  const owner = graph.things[thing]!;
  const typeName = withoutGenerics(model.items[owner.item]!.name);
  const fieldName = model.items[field]!.name;
  const notes = ordered.slice(0, HELD_IN_MIND).map(([at, user]) => `${clickable(at)}: ${user}`);
  if (ordered.length > HELD_IN_MIND) {
    notes.push(`and ${counted(ordered.length - HELD_IN_MIND, 'more place')}`);
  }
  let modules: [number, string][] = [...places.entries()]
    .sort(([a], [b]) => compareNumbers(a, b))
    .map(([module, at]) => [at.size, tree.display(module)]);
  modules.sort(([a, nameA], [b, nameB]) => b - a || compareStrings(nameA, nameB));
  const moduleCount = modules.length;
  if (moduleCount > HELD_IN_MIND) {
    const more = modules.slice(HELD_IN_MIND);
    modules = modules.slice(0, HELD_IN_MIND);
    const count = more.reduce((sum, [n]) => sum + n, 0);
    modules.push([count, `in ${counted(more.length, 'more module')}`]);
  }
  return {
    lint: 'field-leak',
    key: `${tree.display(owner.home)}::${fieldName}`,
    message:
      `\`${fieldName}\` is known outside \`${typeName}\`: ` +
      `${counted(ordered.length, 'place')} in ${counted(moduleCount, 'module')}`,
    location: ordered[0]?.[0],
    notes,
    picture: {
      kind: 'Spread',
      owner: `${tree.display(owner.home)}::${typeName}`,
      field: bareName(model, field),
      modules,
      others,
    },
  };
}
