// Who knows what. A thing is a type with everything written for it (its
// fields, variants, associated items and methods, wherever they are
// written), a free function, or a free constant. A use is a reference from
// non-test code to an item of a non-test thing, seen through wrappers: a use
// of a forwarder is a use of the function at the end of its chain and a read
// of the fields of `self` the chain calls on, a use of an accessor is a use
// of its fields, and what a wrapper's own body names is no one's use. A
// thing knows another if its code uses one of the other's items; things
// that know each other in a circle are a tangle.

import type { ItemId, Model, Reference } from '../model/model.js';
import type { NodeId } from '../model/tree.js';
import { circles } from './components.js';

export type ThingId = number;
export type TangleId = number;

export interface Thing {
  /** The type, function, or constant. */
  item: ItemId;
  /** The module it is defined in, which is also its methods' home. */
  home: NodeId;
}

export interface Use {
  /** The reference, by its place in the model's. */
  reference: number;
  /** The thing whose code holds the reference. */
  user: ThingId | undefined;
  /** What is used, past wrappers. */
  item: ItemId;
  /** The wrapper the reference names, if it names one. */
  through: ItemId | undefined;
  /** For a field: the user only reads its value. */
  copies: boolean;
}

export class Graph {
  /** By ThingId. */
  readonly things: Thing[];
  /** By ItemId: the thing each item is part of. */
  readonly thingOf: (ThingId | undefined)[];
  readonly uses: Use[];
  /** Each set of two or more things that know each other in a circle, sorted, by TangleId. */
  readonly tangles: ThingId[][];
  /** By ThingId: the tangle each thing is in. */
  readonly tangleOf: (TangleId | undefined)[];

  constructor(model: Model) {
    [this.things, this.thingOf] = things(model);
    this.uses = uses(model, this.thingOf);
    const knows: number[][] = this.things.map(() => []);
    for (const usage of this.uses) {
      const used = this.thingOf[usage.item];
      if (usage.user !== undefined && used !== undefined && usage.user !== used) {
        (knows[usage.user] as number[]).push(used);
      }
    }
    this.tangles = circles(knows);
    this.tangleOf = this.things.map(() => undefined);
    this.tangles.forEach((members, tangle) => {
      for (const member of members) this.tangleOf[member] = tangle;
    });
  }
}

/**
 * Each thing, and the thing each item is part of: the item at the top of
 * its chain of parents, if that is a non-test type, function or constant.
 */
function things(model: Model): [Thing[], (ThingId | undefined)[]] {
  const { tree, items, files } = model;
  const counted = (id: ItemId) => {
    const item = items[id]!;
    return (
      item.kind !== 'Module' &&
      !tree.isTest(item.owner) &&
      (item.file === undefined || !files[item.file]!.test)
    );
  };
  const out: Thing[] = [];
  const ofRoot = new Map<ItemId, ThingId>();
  const thingOf: (ThingId | undefined)[] = items.map(() => undefined);
  for (let id = 0; id < items.length; id++) {
    let root = id;
    for (let parent = items[root]!.parent; parent !== undefined; parent = items[root]!.parent) {
      root = parent;
    }
    const item = items[root]!;
    const isThing = item.kind === 'Type' || item.kind === 'Function' || item.kind === 'Constant';
    if (!isThing || !counted(id) || !counted(root)) continue;
    let thing = ofRoot.get(root);
    if (thing === undefined) {
      thing = out.length;
      out.push({ item: root, home: item.owner });
      ofRoot.set(root, thing);
    }
    thingOf[id] = thing;
  }
  return [out, thingOf];
}

/** The uses of non-test code, seen through wrappers. */
function uses(model: Model, thingOf: readonly (ThingId | undefined)[]): Use[] {
  const isWrapper = (id: ItemId) => model.wrappers.has(id);
  const out: Use[] = [];
  model.references.forEach((reference, index) => {
    if (reference.test || (reference.holder !== undefined && isWrapper(reference.holder))) return;
    const user = reference.holder === undefined ? undefined : thingOf[reference.holder];
    const through = isWrapper(reference.item) ? reference.item : undefined;
    for (const [item, copies] of behind(model, reference)) {
      if (thingOf[item] !== undefined) {
        out.push({ reference: index, user, item, through, copies });
      }
    }
  });
  return out;
}

/**
 * What `reference` uses, and whether it only reads each: the item it names,
 * or what is behind that if it is a wrapper. A forwarder only reads the
 * fields it calls on: its callers call the function behind it and never see
 * them. What an accessor lends is only read where the code that calls it
 * only reads it.
 */
function behind(model: Model, reference: Reference): [ItemId, boolean][] {
  const used: [ItemId, boolean][] = [];
  let at = reference.item;
  for (;;) {
    const wrapper = model.wrappers.get(at);
    if (wrapper?.kind === 'Forwarder') {
      for (const field of wrapper.fields) used.push([field, true]);
      at = wrapper.target;
      continue;
    }
    if (wrapper?.kind === 'Accessor') {
      for (const field of wrapper.lent) used.push([field, reference.copies]);
      for (const field of wrapper.copied) used.push([field, true]);
      return used;
    }
    used.push([at, at === reference.item && reference.copies]);
    return used;
  }
}
