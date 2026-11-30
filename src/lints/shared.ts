// What the lints share: the limit of what a reader holds in mind, how lists
// and names are written, and how a circle is reported.

import type { Graph, ThingId } from '../graph/graph.js';
import type { ItemId, Model, Reference } from '../model/model.js';
import type { NodeId, Tree } from '../model/tree.js';
import { compareNumbers, compareStrings, sortedNumbers } from '../order.js';
import type { Location, Picture, Step } from './diagnostic.js';

/**
 * What a reader can hold in mind at once: seven (Miller, 1956). A tangle of
 * more than seven is too much anywhere; an interface of up to seven things,
 * each with up to seven functions, needs no justification. A note or a
 * picture lists no more than this either.
 */
export const HELD_IN_MIND = 7;

/** `a, b, c, +2 more`: at most HELD_IN_MIND of `names`. */
export function listed(names: readonly string[]): string {
  const shown = names.slice(0, HELD_IN_MIND).join(', ');
  const more = names.length - HELD_IN_MIND;
  return more > 0 ? `${shown}, +${more} more` : shown;
}

/** `1 module`, `2 modules`. */
export function counted(count: number, noun: string): string {
  return count === 1 ? `1 ${noun}` : `${count} ${noun}s`;
}

/** `file:line:1`, the shape rustc writes, so terminals and editors link it. */
export function clickable(location: Location): string {
  return `${location.file}:${location.line}:1`;
}

export function compareLocations(a: Location, b: Location): number {
  return compareStrings(a.file, b.file) || compareNumbers(a.line, b.line);
}

const WORD_END = /[\p{Alphabetic}\p{N}_]$/u;

/** `<Ready as Display>`: a name with generic arguments left out. */
export function withoutGenerics(name: string): string {
  let out = '';
  let depth = 0;
  for (const c of name) {
    if (c === '<' && (depth > 0 || WORD_END.test(out))) {
      depth += 1;
    } else if (c === '>' && depth > 0) {
      depth -= 1;
    } else if (depth === 0) {
      out += c;
    }
  }
  return out;
}

/** `Stream::{self, new}, LIMIT`: names under one name written once, as an import writes them. */
export function grouped(names: readonly string[]): string {
  const groups: [string, string[]][] = [];
  for (const name of names) {
    const at = name.indexOf('::');
    const [head, tail] = at < 0 ? [name, 'self'] : [name.slice(0, at), name.slice(at + 2)];
    const group = groups.find(([other]) => other === head);
    if (group) group[1].push(tail);
    else groups.push([head, [tail]]);
  }
  return listed(
    groups.map(([head, tails]) => {
      if (tails.length === 1) return tails[0] === 'self' ? head : `${head}::${tails[0]}`;
      return `${head}::{${listed(tails)}}`;
    }),
  );
}

export function inScope(tree: Tree, scope: NodeId | undefined, node: NodeId): boolean {
  return scope === undefined || tree.isWithin(node, scope);
}

/** `my_crate::kinds::Ready`: where a thing is defined, and its name there. */
export function fullName(model: Model, graph: Graph, thing: ThingId): string {
  const { item, home } = graph.things[thing]!;
  return `${model.tree.display(home)}::${withoutGenerics(model.items[item]!.name)}`;
}

/** The names of `items`, in item order, generic arguments left out. */
export function names(model: Model, items: Iterable<ItemId>): string[] {
  return sortedNumbers(items).map((item) => withoutGenerics(model.items[item]!.name));
}

/**
 * A TypeScript or JavaScript directory's own file, as `mod.rs` is a Rust
 * directory's: `index.ts`, `index.tsx`, `index.js`, `index.mjs`, ...
 */
export const INDEX_FILE = /^index\.(?:[cm]?[jt]s|[jt]sx)$/;

/**
 * The first line of `module`'s primary non-test file, if it has one: a
 * crate's `src/lib.rs` or a package's `src/index.ts`, then a directory's own
 * file, `mod.rs` or `index.ts`.
 */
export function moduleLocation(model: Model, module: NodeId): Location | undefined {
  const rank = (path: string) => {
    const name = path.slice(path.lastIndexOf('/') + 1);
    const index = INDEX_FILE.test(name);
    if (path === 'src/lib.rs' || path.endsWith('/src/lib.rs')) return 0;
    if (index && (path === `src/${name}` || path.endsWith(`/src/${name}`))) return 0;
    if (path.endsWith('/mod.rs') || path.endsWith('src/main.rs') || index) return 1;
    if (path.includes('/examples/')) return 3;
    return 2;
  };
  const candidates = model.files
    .filter((file) => !file.test && file.module === module)
    .map((file) => file.path)
    .sort((a, b) => rank(a) - rank(b) || compareStrings(a, b));
  const first = candidates[0];
  return first === undefined ? undefined : { file: first, line: 1 };
}

/** The references by which one member of a circle knows another. */
export class Tie {
  readonly items = new Set<ItemId>();
  /** The items whose code holds them. */
  readonly holders = new Set<ItemId>();
  private readonly sites = new Map<string, Location>();
  /** By each module it is written in, its first site there. */
  private readonly written = new Map<NodeId, Location>();

  /** Adds `reference`, to `item` or to a wrapper of it, written in `module`. */
  add(model: Model, item: ItemId, reference: Reference, module: NodeId): void {
    this.items.add(item);
    if (reference.holder !== undefined) this.holders.add(reference.holder);
    const site: Location = { file: model.files[reference.file]!.path, line: reference.line };
    const first = this.written.get(module);
    if (first === undefined || compareLocations(site, first) < 0) this.written.set(module, site);
    this.sites.set(siteKey(site), site);
  }

  /** How many items it ties by: what cutting it takes. */
  cost(): number {
    return this.items.size;
  }

  site(): Location {
    const sites = [...this.sites.values()].sort(compareLocations);
    const first = sites[0];
    if (first === undefined) throw new Error('a tie has a site');
    return first;
  }

  /** `src/kinds.rs:2:1: \`kinds\` uses \`socket\` by 1 item: LIMIT`, and where else it is written. */
  note(model: Model, verb: string, [user, used]: readonly [string, string]): string {
    const site = this.site();
    const firsts = new Map<string, Location>();
    for (const at of this.written.values()) firsts.set(siteKey(at), at);
    const elsewhere = [...firsts.values()]
      .sort(compareLocations)
      .filter((at) => compareLocations(at, site) !== 0)
      .map(clickable);
    const also = elsewhere.length === 0 ? '' : `; also at ${listed(elsewhere)}`;
    return (
      `${clickable(site)}: \`${user}\` ${verb} \`${used}\` by ` +
      `${counted(this.items.size, 'item')}: ${listed(names(model, this.items))}${also}`
    );
  }

  /** The step of a circle from `member`: what it uses of the next, and the item whose code does. */
  step(model: Model, member: string): Step {
    const items = grouped(names(model, this.items));
    const holders = names(model, this.holders);
    const uses = holders.length === 1 ? `${holders[0]} uses ${items}` : `uses ${items}`;
    return { member, site: this.site(), uses };
  }
}

function siteKey(site: Location): string {
  return `${site.file}\u0000${site.line}`;
}

export type NamedTie = [readonly [string, string], Tie];

/**
 * What is reported of a circle of `members` `noun`s, by the ties between
 * them: where its cheapest tie is, a note for each tie, and a picture of the
 * shortest circle through the cheapest. Ties of fewest items come first.
 */
export function circleReport(
  model: Model,
  verb: string,
  noun: string,
  members: number,
  ties: NamedTie[],
): [Location | undefined, string[], Picture] {
  ties.sort(
    ([a, tieA], [b, tieB]) =>
      tieA.cost() - tieB.cost() || compareStrings(a[0], b[0]) || compareStrings(a[1], b[1]),
  );
  const notes = ties.slice(0, HELD_IN_MIND).map(([pair, tie]) => tie.note(model, verb, pair));
  if (ties.length > HELD_IN_MIND) {
    notes.push(`and ${counted(ties.length - HELD_IN_MIND, 'more tie')}`);
  }
  const circle = shortestCircle(ties.map(([pair]) => pair));
  const steps = circle.map((at) => {
    const [[user], tie] = ties[at]!;
    return tie.step(model, user);
  });
  const leftOut = (
    [
      [members - circle.length, `more ${noun}`],
      [ties.length - circle.length, 'more tie'],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, what]) => counted(count, what));
  const rest = leftOut.length > 0 ? `not drawn: ${leftOut.join(', ')}` : undefined;
  const first = ties[0];
  return [first === undefined ? undefined : first[1].site(), notes, { kind: 'Circle', steps, rest }];
}

/**
 * The shortest circle through the first of `ties`, each by the names of the
 * two it ties: the indexes of the ties it takes, in order, the first first.
 * Of two as short, it takes the cheaper ties, which come first.
 */
export function shortestCircle(ties: readonly (readonly [string, string])[]): number[] {
  const [start, end] = ties[0]!;
  // By member, the tie it was first reached by, going out from `end`.
  const reached = new Map<string, number | undefined>([[end, undefined]]);
  const queue = [end];
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head]!;
    if (at === start) break;
    ties.forEach(([user, used], index) => {
      if (user === at && !reached.has(used)) {
        reached.set(used, index);
        queue.push(used);
      }
    });
  }
  const circle: number[] = [];
  let at = start;
  for (let index = reached.get(at); index !== undefined; index = reached.get(at)) {
    circle.push(index);
    at = ties[index]![0];
  }
  circle.push(0);
  circle.reverse();
  return circle;
}
