// The plain model the graph and the lints read: the hierarchy, the files,
// the items they define and what each is written for, every reference from
// code to an item outside imports, and the functions that only wrap others.
// A frontend fills it; nothing after it knows the language.

import type { NodeId, Tree } from './tree.js';

export type FileId = number;
export type ItemId = number;

export interface SourceFile {
  /** Relative to where the run started, `/`-separated. */
  path: string;
  module: NodeId;
  test: boolean;
  /** Every line of its text, blank and comment lines too. */
  lines: number;
}

export type ItemKind =
  | 'Module'
  /** A class, interface, enum or type alias (struct, enum, union, trait, alias). */
  | 'Type'
  /** A block of members written for a type elsewhere (Rust's `impl`). */
  | 'Impl'
  | 'Function'
  | 'Field'
  | 'Variant'
  /** A constant or static. */
  | 'Constant'
  | 'Other';

export interface Item {
  /** How its module writes it: `Ready`, `Ready::new`, `<u64 as Display>::fmt`. */
  name: string;
  /** The module it is written in. */
  owner: NodeId;
  /** The module it is, for a module. */
  module: NodeId | undefined;
  file: FileId | undefined;
  kind: ItemKind;
  /** What it is written for: a type, for its members, wherever they are written. */
  parent: ItemId | undefined;
  /** A function required by a contract (a trait impl's), not working code. */
  traitImpl: boolean;
  /** A function with a `self`/`this` parameter. */
  takesSelf: boolean;
  /** A marker field, which holds nothing. */
  holdsNothing: boolean;
}

export interface Reference {
  file: FileId;
  /** 1-based. */
  line: number;
  /** The module it is written in. */
  from: NodeId;
  /** The innermost item whose definition holds it. */
  holder: ItemId | undefined;
  item: ItemId;
  /** The code only reads the value (see the spec, 02). */
  copies: boolean;
  test: boolean;
}

/** A function that adds nothing of its own. */
export type Wrapper =
  | {
      kind: 'Forwarder';
      /** It calls `target` and nothing else, passing its parameters on. */
      target: ItemId;
      /** The fields of `self` it calls that function on. */
      fields: ItemId[];
    }
  | {
      kind: 'Accessor';
      /** The fields it lends or overwrites. */
      lent: ItemId[];
      /** The fields whose values it only hands out. */
      copied: ItemId[];
      /** What it lends can only be read. */
      toRead: boolean;
    };

export interface Model {
  tree: Tree;
  files: SourceFile[];
  items: Item[];
  references: Reference[];
  /** No chain of forwarders loops. */
  wrappers: Map<ItemId, Wrapper>;
}
