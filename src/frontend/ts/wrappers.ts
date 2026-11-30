// Functions that add nothing of their own (spec 8.9). A forwarder only
// passes a call on, `push(x) { this.inner.push(x) }`, by the rules Rust's
// share (forwarders.ts), with the `this` a method takes as its first
// parameter. An accessor only hands out or overwrites fields of its own
// class's, `get items() { return this._items }`, `set head(h) { this._head = h }`:
// its body computes nothing, calls nothing but its parameters, and names
// nothing of the project's but those fields and types. What its signature
// names is no part of it, as types are often inferred. It lends what is no
// scalar, and what it overwrites, and copies the rest; it lends to read
// unless it writes a field or hands one to a callback.
//
// The body is judged by its tokens, as the port's text was, so a body that
// looks the same is judged the same; names, by what the checker says they are.

import type { Item, ItemId, Reference, Wrapper } from '../../model/model.js';
import { sortedNumbers } from '../../order.js';
import { judge } from './access.js';
import type { Compiled } from './compiler.js';
import { ts } from './compiler.js';
import { Definitions, type Name } from './forwarders.js';
import type { Items, Unit } from './items.js';
import { isDefinition } from './references.js';

/** The `this` that every method takes first. */
const THIS = Symbol('this');

/** Words that make a body compute something, the port's, which it shares with Python. */
const COMPUTING = new Set([
  'if', 'else', 'elif', 'for', 'while', 'not', 'and', 'or', 'in', 'is', 'lambda', 'yield', 'new', 'typeof',
  'delete', 'void', 'throw', 'try', 'except', 'finally', 'with', 'def', 'class', 'const', 'let', 'var',
  'function', 'switch', 'case', 'break', 'continue', 'raise', 'pass', 'assert', 'import', 'from', 'global',
  'nonlocal', 'instanceof', 'do', 'of',
]);

/** What a function is written as. */
interface Definition {
  /** What holds the function and its name: a method, or the property or variable an arrow function is given to. */
  declaration: ts.Node;
  /** The function itself, whose parameters are its own. */
  function: ts.SignatureDeclaration;
  /** Where the names after the function's own name start. */
  after: number;
  source: ts.SourceFile;
}

/** A name written in a function, by what it names. */
type Named =
  /** Items of the project's, as the name's references say. */
  | { kind: 'Items'; items: ItemId[] }
  /** The function's own parameter, defined; or any parameter, used. */
  | { kind: 'Parameter'; declaration: ts.Node }
  /** A variable or function declared inside some function or block. */
  | { kind: 'Local'; declaration: ts.Node }
  /** A type, a type parameter, a namespace, or what is no item: a member of an object type in a signature. */
  | { kind: 'Type' }
  /** A function or method that is none of the project's items. */
  | { kind: 'Function' }
  /** Any other value that is none of the project's items, or the definition of one. */
  | { kind: 'Value' };

interface Occurrence {
  node: ts.Identifier | ts.PrivateIdentifier;
  start: number;
  definition: boolean;
  named: Named;
}

interface Token {
  kind: 'Literal' | 'Ident' | 'Punct' | 'Open' | 'Close';
  text: string;
  start: number;
}

/** What the wrappers of a model are found from. */
export interface Found {
  items: Items;
  /** The items, finished: kinds, parents, `takesSelf`. */
  model: readonly Item[];
  references: readonly Reference[];
  /** Where each reference is written. */
  names: readonly ts.Node[];
  /** The fields that hold a scalar. */
  scalar: ReadonlySet<ItemId>;
  units: readonly Unit[];
  compiled: Compiled;
}

/** Every forwarder and accessor; no chain of forwarders loops. */
export function findWrappers(found: Found): Map<ItemId, Wrapper> {
  const bodies = new Bodies(found);
  const definitions = new Definitions();
  const written = new Map<ItemId, { definition: Definition; occurrences: Occurrence[] }>();
  found.model.forEach((item, function_) => {
    if (item.kind !== 'Function') return;
    const definition = definitionOf(found.items, function_);
    if (definition === undefined) return;
    const occurrences = bodies.occurrences(definition);
    written.set(function_, { definition, occurrences });
    // A method's `this` is its first parameter, and `this.inner` a value of it.
    const names: Name[] = item.takesSelf ? [{ kind: 'Parameter', local: THIS, isSelf: true }] : [];
    for (const occurrence of occurrences) {
      const name = forwardingName(occurrence, found.model);
      if (item.takesSelf && (name.kind === 'Field' || name.kind === 'Function') && afterThis(occurrence.node)) {
        names.push({ kind: 'Value', local: THIS });
      }
      names.push(name);
    }
    const tokens = bodyTokens(definition);
    definitions.add(function_, tokens !== undefined && !computes(tokens), names);
  });
  const wrappers = new Map<ItemId, Wrapper>();
  for (const { forwarder, target, fields } of definitions.forwardings()) {
    if (!reaches(wrappers, target, forwarder)) wrappers.set(forwarder, { kind: 'Forwarder', target, fields });
  }
  for (const [function_, { definition, occurrences }] of written) {
    const item = found.model[function_]!;
    if (!item.takesSelf || item.traitImpl || wrappers.has(function_)) continue;
    const accessor = accessorOf(item, definition, occurrences, found);
    if (accessor !== undefined) wrappers.set(function_, accessor);
  }
  return wrappers;
}

/**
 * How `function_` is written, if it is written once: a function with
 * overloads, or declared in two places, has no one body.
 */
function definitionOf(items: Items, function_: ItemId): Definition | undefined {
  const defined = items.definitions(function_);
  if (defined.length !== 1) return undefined;
  const declaration = defined[0]!;
  const source = declaration.getSourceFile();
  if (ts.isFunctionLike(declaration)) {
    const after = (declaration.typeParameters ?? declaration.parameters).pos;
    return { declaration, function: declaration, after, source };
  }
  // `get = <T>(path: string) => ..`, `const f = () => ..`, JavaScript's `this.onDrain = () => ..`,
  // `export default () => ..`.
  let value: ts.Expression | undefined;
  let after: number;
  if (ts.isPropertyDeclaration(declaration) || ts.isVariableDeclaration(declaration)) {
    value = declaration.initializer;
    after = declaration.name.end;
  } else if (ts.isBinaryExpression(declaration)) {
    value = declaration.right;
    after = declaration.left.end;
  } else if (ts.isExportAssignment(declaration)) {
    // `export default (x) => ..`: nothing names it but its importers.
    value = declaration.expression;
    after = declaration.expression.pos;
  } else {
    return undefined;
  }
  while (value !== undefined && ts.isParenthesizedExpression(value)) value = value.expression;
  if (value === undefined || !(ts.isArrowFunction(value) || ts.isFunctionExpression(value))) return undefined;
  return { declaration, function: value, after, source };
}

/** What the names written in functions name. */
class Bodies {
  /** By name: the items its references name. */
  private readonly named = new Map<ts.Node, ItemId[]>();
  private readonly sources: Set<ts.SourceFile>;

  constructor(private readonly found: Found) {
    found.names.forEach((name, at) => {
      const items = this.named.get(name);
      const item = found.references[at]!.item;
      if (items === undefined) this.named.set(name, [item]);
      else if (!items.includes(item)) items.push(item);
    });
    this.sources = new Set(found.units.map((unit) => unit.source));
  }

  /** The names written in `definition` after its own, in order, that name something. */
  occurrences(definition: Definition): Occurrence[] {
    const out: Occurrence[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) {
        const start = node.getStart(definition.source);
        if (start >= definition.after) {
          const occurrence = this.occurrence(node, start, definition.function);
          if (occurrence !== undefined) out.push(occurrence);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(definition.declaration);
    return out;
  }

  private occurrence(
    node: ts.Identifier | ts.PrivateIdentifier,
    start: number,
    function_: ts.SignatureDeclaration,
  ): Occurrence | undefined {
    if (isDefinition(node)) {
      const declaration = node.parent;
      let named: Named = { kind: 'Value' };
      if (ts.isParameter(declaration)) {
        // A parameter of a function type in the signature is part of a type.
        if (declaration.parent === function_) named = { kind: 'Parameter', declaration };
        else if (inType(declaration, function_)) named = { kind: 'Type' };
      } else if (ts.isTypeParameterDeclaration(declaration)) {
        named = { kind: 'Type' };
      }
      return { node, start, definition: true, named };
    }
    const items = this.named.get(node);
    if (items !== undefined) return { node, start, definition: false, named: { kind: 'Items', items } };
    const meaning = this.found.compiled.meaningAt(node);
    if (meaning === undefined) return undefined;
    const declaration = meaning.declaration;
    let named: Named = { kind: meaning.meaning };
    if (ts.isParameter(declaration)) named = { kind: 'Parameter', declaration };
    else if (ts.isTypeParameterDeclaration(declaration)) named = { kind: 'Type' };
    else if (this.sources.has(declaration.getSourceFile())) {
      if (isLocal(declaration)) named = { kind: 'Local', declaration };
      else if (ts.isTypeElement(declaration) && ts.isTypeLiteralNode(declaration.parent)) named = { kind: 'Type' };
    }
    return { node, start, definition: false, named };
  }
}

/** What forwarders are told by `occurrence`. */
function forwardingName(occurrence: Occurrence, model: readonly Item[]): Name {
  const named = occurrence.named;
  if (occurrence.definition) {
    if (named.kind === 'Parameter') return { kind: 'Parameter', local: named.declaration, isSelf: false };
    return named.kind === 'Type' ? { kind: 'Type' } : { kind: 'Other' };
  }
  switch (named.kind) {
    case 'Items': {
      const item = named.items[0]!;
      switch (model[item]!.kind) {
        case 'Type':
        case 'Module':
        case 'Impl':
          return { kind: 'Type' };
        case 'Field':
          return { kind: 'Field', item };
        case 'Function':
          return { kind: 'Function', item };
        default:
          return { kind: 'Other' };
      }
    }
    case 'Parameter':
    case 'Local':
      return { kind: 'Value', local: named.declaration };
    case 'Type':
      return { kind: 'Type' };
    case 'Function':
      return { kind: 'Function', item: undefined };
    case 'Value':
      return { kind: 'Other' };
  }
}

/**
 * What `item`, a method, is as an accessor, if it is one: a body that names
 * fields of its own class and nothing else of the project's but types,
 * computes nothing, and calls only its parameters.
 */
function accessorOf(
  item: Item,
  definition: Definition,
  occurrences: readonly Occurrence[],
  found: Found,
): Wrapper | undefined {
  const tokens = bodyTokens(definition);
  const calls = tokens === undefined ? undefined : callsOnlyNames(tokens);
  if (tokens === undefined || calls === undefined) return undefined;
  // `each(this.items)` lends a field to a callback, one of its parameters.
  for (const call of calls) {
    const callee = occurrences.find((occurrence) => occurrence.start === call.start);
    if (callee?.named.kind !== 'Parameter') return undefined;
  }
  const start = tokens[0]?.start ?? Number.POSITIVE_INFINITY;
  const fields = new Set<ItemId>();
  const written = new Set<ItemId>();
  for (const occurrence of occurrences) {
    if (occurrence.start < start || occurrence.definition) continue;
    const named = occurrence.named;
    if (named.kind === 'Function' || named.kind === 'Value') return undefined;
    if (named.kind !== 'Items') continue;
    for (const id of named.items) {
      const other = found.model[id]!;
      if (other.kind === 'Field' && other.parent === item.parent) {
        fields.add(id);
        if (judge(occurrence.node, false).access === 'Write') written.add(id);
      } else if (other.kind !== 'Type' && other.kind !== 'Module' && other.kind !== 'Impl') {
        return undefined;
      }
    }
  }
  if (fields.size === 0) return undefined;
  // What it overwrites it lends, as Rust's accessors do, scalar or not.
  const lent: ItemId[] = [];
  const copied: ItemId[] = [];
  for (const field of sortedNumbers(fields)) {
    (found.scalar.has(field) && !written.has(field) ? copied : lent).push(field);
  }
  return { kind: 'Accessor', lent, copied, toRead: written.size === 0 && calls.length === 0 };
}

/** The tokens of the function's body: inside its braces, or the expression after `=>`. */
function bodyTokens(definition: Definition): Token[] | undefined {
  const body = (definition.function as { body?: ts.Node }).body;
  if (body === undefined) return undefined;
  const source = definition.source;
  const block = ts.isBlock(body);
  const start = body.getStart(source) + (block ? 1 : 0);
  const end = body.end - (block ? 1 : 0);
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    true,
    source.languageVariant,
    source.text,
    undefined,
    start,
    end - start,
  );
  const out: Token[] = [];
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    out.push({ kind: tokenKind(kind), text: scanner.getTokenText(), start: scanner.getTokenStart() });
  }
  return out;
}

function tokenKind(kind: ts.SyntaxKind): Token['kind'] {
  switch (kind) {
    case ts.SyntaxKind.Identifier:
    case ts.SyntaxKind.PrivateIdentifier:
      return 'Ident';
    case ts.SyntaxKind.OpenParenToken:
    case ts.SyntaxKind.OpenBracketToken:
    case ts.SyntaxKind.OpenBraceToken:
      return 'Open';
    case ts.SyntaxKind.CloseParenToken:
    case ts.SyntaxKind.CloseBracketToken:
    case ts.SyntaxKind.CloseBraceToken:
      return 'Close';
  }
  if (kind >= ts.SyntaxKind.FirstKeyword && kind <= ts.SyntaxKind.LastKeyword) return 'Ident';
  const literal = kind >= ts.SyntaxKind.FirstLiteralToken && kind <= ts.SyntaxKind.LastLiteralToken;
  const template = kind >= ts.SyntaxKind.FirstTemplateToken && kind <= ts.SyntaxKind.LastTemplateToken;
  return literal || template ? 'Literal' : 'Punct';
}

/** Whether a body does more than make one call: a literal, an operator, a keyword that branches or binds. */
function computes(tokens: readonly Token[]): boolean {
  return tokens.some((token) => {
    switch (token.kind) {
      case 'Literal':
        return true;
      case 'Ident':
        return COMPUTING.has(token.text);
      case 'Punct':
        return !['.', '?.', ',', ';'].includes(token.text);
      default:
        return token.text !== '(' && token.text !== ')';
    }
  });
}

/**
 * When a body computes nothing, as an accessor's does: no literal, no
 * operator but `=`, no keyword that branches, no index, nothing built with
 * braces or as an empty `[]`, and no call of anything but a name. Then the
 * names it calls, which must be parameters. A local, `const items =
 * this._items`, and an array, `return [this.items, this.head]`, hide nothing.
 */
function callsOnlyNames(tokens: readonly Token[]): Token[] | undefined {
  const calls: Token[] = [];
  for (let at = 0; at < tokens.length; at++) {
    const token = tokens[at]!;
    const before = at > 0 ? tokens[at - 1]! : undefined;
    const afterName = before?.kind === 'Ident' && !['return', 'await', 'yield'].includes(before.text);
    switch (token.kind) {
      case 'Literal':
        return undefined;
      case 'Ident':
        if (COMPUTING.has(token.text) && !['const', 'let', 'var'].includes(token.text)) return undefined;
        break;
      case 'Punct':
        if (!['.', '?.', ',', ';', '=', ':'].includes(token.text)) return undefined;
        break;
      case 'Open':
        if (token.text === '{') return undefined;
        if (token.text === '[' && (tokens[at + 1]?.text === ']' || afterName || before?.kind === 'Close')) {
          return undefined;
        }
        if (token.text === '(' && afterName) calls.push(before);
        break;
      case 'Close':
        break;
    }
  }
  return calls;
}

/** Whether `name` is written right after `this.`. */
function afterThis(name: ts.Node): boolean {
  const access = name.parent;
  return (
    ts.isPropertyAccessExpression(access) &&
    access.name === name &&
    access.expression.kind === ts.SyntaxKind.ThisKeyword
  );
}

/** Whether `declaration`, between it and `function_`, is in a type. */
function inType(declaration: ts.Node, function_: ts.Node): boolean {
  for (let at = declaration.parent; at !== undefined && at !== function_; at = at.parent) {
    if (ts.isTypeNode(at)) return true;
  }
  return false;
}

/** Whether `declaration` is declared inside a function, a block or a loop: no one outside it names it. */
function isLocal(declaration: ts.Node): boolean {
  for (let at = declaration.parent; at !== undefined; at = at.parent) {
    if (
      ts.isFunctionLike(at) ||
      ts.isBlock(at) ||
      ts.isCatchClause(at) ||
      ts.isForStatement(at) ||
      ts.isForInStatement(at) ||
      ts.isForOfStatement(at) ||
      ts.isClassExpression(at) ||
      ts.isClassStaticBlockDeclaration(at)
    ) {
      return true;
    }
  }
  return false;
}

/** Whether the chain of forwarders from `from` reaches `to`. */
function reaches(wrappers: ReadonlyMap<ItemId, Wrapper>, from: ItemId, to: ItemId): boolean {
  let at = from;
  for (;;) {
    if (at === to) return true;
    const wrapper = wrappers.get(at);
    if (wrapper?.kind !== 'Forwarder') return false;
    at = wrapper.target;
  }
}
