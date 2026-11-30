// The items of a project's files: classes, interfaces, enums and type
// aliases (types); functions, methods, constructors, getters and setters
// (functions); properties, constructor parameters written with a modifier,
// and members of an object type that an alias names (fields); enum members
// (variants); module-level constants and variables. A property or a
// module-level variable initialized to a function, `get = (path) => ..`,
// `const f = () => ..` or `watchDir = watch`, is a function; one that only
// has a function's type, `onChange?: (value: string) => void`, is a slot
// others fill, a field.
//
// Only what code elsewhere can name is an item, as SCIP names it: nothing
// declared inside a function's body, an object literal, a namespace or a
// class expression. Items are made in a fixed order, files by path and then
// as their text declares them, each after what it is written for, since
// some reports list items in that order.

import type { FileId, Item, ItemId, ItemKind } from '../../model/model.js';
import type { NodeId } from '../../model/tree.js';
import { type Compiled, ts } from './compiler.js';

/** A source file of the project's, as the walks read it. */
export interface Unit {
  file: FileId;
  module: NodeId;
  /** Relative to the project's root, `/`-separated. */
  path: string;
  source: ts.SourceFile;
  /** JavaScript, where an assignment to `this.x` in a class declares the field `x`. */
  script: boolean;
}

export class Items {
  private readonly items: Item[] = [];
  /** By item: the nodes that declare it, in the order the walk met them. */
  private readonly declared: ts.Node[][] = [];
  /** By item: those of its declarations that declare it whole. */
  private readonly defined: ts.Node[][] = [];
  /** By item: what tells it from others of the same name, as a SCIP symbol does. */
  private readonly keys: string[] = [];
  private readonly byKey = new Map<string, ItemId>();
  private readonly byNode = new Map<ts.Node, ItemId>();
  /** The declarations of functions and types, whose text holds code: each is its item's. */
  private readonly holders = new Map<ts.Node, ItemId>();

  name(item: ItemId): string {
    return this.items[item]!.name;
  }

  kind(item: ItemId): ItemKind {
    return this.items[item]!.kind;
  }

  /** The item `declaration` declares, if it is one of the project's. */
  of(declaration: ts.Node): ItemId | undefined {
    return this.byNode.get(declaration);
  }

  /** The function or type whose declaration `node` is. */
  holderAt(node: ts.Node): ItemId | undefined {
    return this.holders.get(node);
  }

  key(item: ItemId): string {
    return this.keys[item]!;
  }

  /** The nodes that declare `item`, its parts too, in the order the walk met them. */
  declarations(item: ItemId): readonly ts.Node[] {
    return this.declared[item]!;
  }

  /**
   * Those of `item`'s declarations that declare it whole, not a part of it:
   * two for a function with an overload, or one declared twice.
   */
  definitions(item: ItemId): readonly ts.Node[] {
    return this.defined[item]!;
  }

  /**
   * The item of `key`, declared by `node`: made, named `name`, if it is new.
   * Overloads and merged declarations in one file are one item.
   */
  add(node: ts.Node, unit: Unit, kind: ItemKind, name: string, key: string, parent: ItemId | undefined): ItemId {
    let id = this.byKey.get(key);
    if (id === undefined) {
      id = this.items.length;
      this.items.push({
        name,
        owner: unit.module,
        module: undefined,
        file: unit.file,
        kind,
        parent,
        traitImpl: false,
        takesSelf: false,
        holdsNothing: false,
      });
      this.declared.push([]);
      this.defined.push([]);
      this.keys.push(key);
      this.byKey.set(key, id);
    }
    if (!this.byNode.has(node)) this.defined[id]!.push(node);
    this.declares(node, id);
    const made = this.items[id]!.kind;
    if (made === 'Function' || made === 'Type') this.holders.set(node, id);
    return id;
  }

  /** `node` declares `item` too: a part of it, or another of its declarations. */
  declares(node: ts.Node, item: ItemId): void {
    if (this.byNode.has(node)) return;
    this.byNode.set(node, item);
    this.declared[item]!.push(node);
  }

  /**
   * The items, once every file's are in, for the model to keep. Marks the
   * methods that take an instance: those of a class, an interface or an
   * object type not written `static`. A constructor makes an instance, as
   * Rust's `new` does, and takes none.
   */
  finish(): Item[] {
    this.items.forEach((item, id) => {
      const parent = item.parent === undefined ? undefined : this.items[item.parent];
      if (item.kind !== 'Function' || parent?.kind !== 'Type' || item.name.endsWith('::<constructor>')) return;
      const first = this.declared[id]![0];
      item.takesSelf = first !== undefined && !isStatic(first);
    });
    return this.items;
  }
}

/** The items of `units`, in order; `finish` hands them over. */
export function collectItems(units: readonly Unit[], compiled: Compiled): Items {
  const items = new Items();
  for (const unit of units) {
    const walk = new Walk(items, unit, compiled);
    for (const statement of unit.source.statements) walk.statement(statement);
  }
  return items;
}

class Walk {
  constructor(
    private readonly items: Items,
    private readonly unit: Unit,
    private readonly compiled: Compiled,
  ) {}

  statement(node: ts.Statement): void {
    if (ts.isClassDeclaration(node)) {
      // Only `export default class { .. }` has no name: it is `default`, as its importers know it.
      const type = this.top(node, 'Type', node.name ?? DEFAULT, '#');
      this.classMembers(node, type);
    } else if (ts.isInterfaceDeclaration(node)) {
      const type = this.top(node, 'Type', node.name, '#');
      for (const member of node.members) this.signature(member, type, '');
    } else if (ts.isTypeAliasDeclaration(node)) {
      const type = this.top(node, 'Type', node.name, '#');
      // `type Row = { id: number }`, or `Readonly<{ id: number }>`: its
      // members are `Row`'s. In any other type, `{ a: number }[]`, a union
      // or `Partial<{ a: number }>`, they are no one's.
      const literal = objectType(node.type, this.compiled);
      if (literal !== undefined) {
        for (const member of literal.members) {
          const id = this.signature(member, type, 'typeLiteral:');
          if (id !== undefined) this.deeper(member, id);
        }
      }
    } else if (ts.isEnumDeclaration(node)) {
      const type = this.top(node, 'Type', node.name, '#');
      for (const member of node.members) this.member(member, 'Variant', this.text(member.name), '.', type);
    } else if (ts.isFunctionDeclaration(node)) {
      this.top(node, 'Function', node.name ?? DEFAULT, '().');
    } else if (ts.isExportAssignment(node) && !node.isExportEquals && !isEntityName(node.expression)) {
      // `export default memo(Foo)`, `export default { .. }`: a value named `default`. (`export
      // default foo` only names `foo`, which its importers name through it.)
      const kind = this.compiled.holdsFunction(node.expression) ? 'Function' : 'Constant';
      this.top(node, kind, DEFAULT, kind === 'Function' ? '().' : '.');
    } else if (ts.isVariableStatement(node)) {
      for (const declaration of node.declarationList.declarations) {
        // `const { a } = ..` declares no one item; `require` is an import.
        if (!ts.isIdentifier(declaration.name) || requires(declaration.initializer)) continue;
        const kind = this.compiled.holdsFunction(declaration.initializer) ? 'Function' : 'Constant';
        this.top(declaration, kind, declaration.name, '.');
      }
    }
  }

  private classMembers(node: ts.ClassDeclaration, type: ItemId): void {
    for (const member of node.members) {
      if (ts.isPropertyDeclaration(member)) {
        // `get = <T>(path: string) => ..`, `paste = withBatchedUpdates(..)`: a method, written as a property.
        const kind = this.compiled.holdsFunction(member.initializer) ? 'Function' : 'Field';
        this.member(member, kind, this.text(member.name), '.', type);
        this.thisFields(member.initializer, type);
      } else if (ts.isMethodDeclaration(member)) {
        this.member(member, 'Function', this.text(member.name), '().', type);
        this.thisFields(member.body, type);
      } else if (ts.isConstructorDeclaration(member)) {
        const constructor = this.member(member, 'Function', '<constructor>', '().', type);
        for (const parameter of member.parameters) {
          // `constructor(private readonly limit: number)` declares the property `limit`.
          if (!ts.isParameterPropertyDeclaration(parameter, member) || !ts.isIdentifier(parameter.name)) continue;
          const name = this.text(parameter.name);
          this.items.add(
            parameter,
            this.unit,
            'Field',
            `${this.items.name(type)}::${name}`,
            `${this.items.key(constructor)}(${name})`,
            type,
          );
        }
        this.thisFields(member.body, type);
      } else if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
        // A getter and a setter of one property are two functions, as SCIP names them.
        const prefix = ts.isGetAccessorDeclaration(member) ? '<get>' : '<set>';
        this.member(member, 'Function', `${prefix}${this.text(member.name)}`, '().', type);
        this.thisFields(member.body, type);
      }
    }
  }

  /** A member of an interface, or of an object type an alias names (`infix` `typeLiteral:`). */
  private signature(member: ts.TypeElement, type: ItemId, infix: string): ItemId | undefined {
    if (ts.isPropertySignature(member)) {
      return this.member(member, 'Field', this.text(member.name), '.', type, infix);
    }
    if (ts.isMethodSignature(member)) {
      return this.member(member, 'Function', this.text(member.name), '().', type, infix);
    }
    return undefined;
  }

  /**
   * What is written inside a member of an alias's object type is that
   * member's: `deep` of `type Row = { opts: { deep: number } }` is `Row::opts`.
   */
  private deeper(node: ts.Node, member: ItemId): void {
    ts.forEachChild(node, (child) => {
      if (ts.isTypeLiteralNode(child)) {
        for (const inner of child.members) {
          if (ts.isPropertySignature(inner) || ts.isMethodSignature(inner)) {
            this.items.declares(inner, member);
            this.deeper(inner, member);
          }
        }
      } else if (ts.isParameter(child) && ts.isMethodSignature(node)) {
        this.items.declares(child, member);
        this.deeper(child, member);
      }
    });
  }

  /**
   * In JavaScript, the fields a class's code declares by assigning them,
   * `this.items = []`, as TypeScript reads them. (The port, through
   * scip-typescript, sees none of them.)
   */
  private thisFields(node: ts.Node | undefined, type: ItemId): void {
    if (node === undefined || !this.unit.script) return;
    const visit = (at: ts.Node): void => {
      // Inside another function or class, `this` is another object.
      if ((ts.isFunctionLike(at) && !ts.isArrowFunction(at)) || ts.isClassLike(at)) return;
      if (
        ts.isBinaryExpression(at) &&
        at.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(at.left) &&
        at.left.expression.kind === ts.SyntaxKind.ThisKeyword
      ) {
        const declared = this.compiled.declarationsAt(at.left.name);
        if (declared.includes(at) || declared.includes(at.left)) {
          const kind = this.compiled.holdsFunction(at.right) ? 'Function' : 'Field';
          this.member(at, kind, this.text(at.left.name), '.', type);
        }
      }
      ts.forEachChild(at, visit);
    };
    visit(node);
  }

  /** A module-level item. */
  private top(node: ts.Node, kind: ItemKind, name: ts.Node | string, suffix: string): ItemId {
    const text = typeof name === 'string' ? name : this.text(name);
    return this.items.add(node, this.unit, kind, text, `${this.unit.path}/${text}${suffix}`, undefined);
  }

  /** An item written for `parent`. */
  private member(
    node: ts.Node,
    kind: ItemKind,
    name: string,
    suffix: string,
    parent: ItemId,
    infix = '',
  ): ItemId {
    const key = `${this.items.key(parent)}${infix}${name}${suffix}`;
    return this.items.add(node, this.unit, kind, `${this.items.name(parent)}::${name}`, key, parent);
  }

  /** A name as its declaration writes it: `items`, `#items`, `[Symbol.iterator]`. */
  private text(name: ts.Node): string {
    return name.getText(this.unit.source);
  }
}

/** What a module's importers call what it exports as default, with no name of its own. */
const DEFAULT = 'default';

/** Whether `value` is a name, `foo` or `ns.foo`: what `export default` of it exports is that. */
function isEntityName(value: ts.Expression): boolean {
  if (ts.isIdentifier(value)) return true;
  return ts.isPropertyAccessExpression(value) && ts.isIdentifier(value.name) && isEntityName(value.expression);
}

/** The object type an alias names: as written, or made read-only by the library's `Readonly<..>`. */
function objectType(type: ts.TypeNode, compiled: Compiled): ts.TypeLiteralNode | undefined {
  if (ts.isTypeLiteralNode(type)) return type;
  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName) || type.typeName.text !== 'Readonly') {
    return undefined;
  }
  const only = type.typeArguments?.length === 1 ? type.typeArguments[0]! : undefined;
  return only !== undefined && ts.isTypeLiteralNode(only) && compiled.inLibrary(type.typeName) ? only : undefined;
}

/** Whether `value` is `require("m")`, or a member of what it gives, `require("m").x`. */
export function requires(value: ts.Expression | undefined): boolean {
  if (value === undefined) return false;
  if (ts.isPropertyAccessExpression(value)) return requires(value.expression);
  return isRequireCall(value);
}

export function isRequireCall(value: ts.Node): value is ts.CallExpression {
  return (
    ts.isCallExpression(value) &&
    ts.isIdentifier(value.expression) &&
    value.expression.text === 'require' &&
    value.arguments.length === 1 &&
    ts.isStringLiteralLike(value.arguments[0]!)
  );
}

function isStatic(declaration: ts.Node): boolean {
  return (
    ts.canHaveModifiers(declaration) &&
    (ts.getModifiers(declaration) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword)
  );
}
