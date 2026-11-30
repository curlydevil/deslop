// Which fields hold a scalar, and which plain data (spec 8.8), by what their
// declarations write, as the port reads them: a scalar is a number, a
// string, a boolean or the like, which code can only read or overwrite;
// plain data is an array or a tuple of scalars, as Rust's `Vec<u32>` is.
// An annotation says it; without one, a first value that is a literal does,
// and `this.limit = limit` has the type its parameter is annotated with.
// What a type only infers says nothing, as the port's text did not see it.

import type { ItemId } from '../../model/model.js';
import type { Compiled } from './compiler.js';
import { ts } from './compiler.js';
import type { Items } from './items.js';

export interface FieldTypes {
  scalar: Set<ItemId>;
  data: Set<ItemId>;
}

/** What a field's declaration says of its type. */
type Declared =
  | { kind: 'Annotated'; scalar: boolean }
  /** No annotation, and a first value, a scalar literal or not. */
  | { kind: 'Initialized'; scalar: boolean }
  | { kind: 'Unknown' };

/** Names of scalar types, as an annotation writes them. */
const SCALARS = new Set(['Number', 'String', 'Boolean', 'Date']);

export function fieldTypes(items: Items, count: number, compiled: Compiled): FieldTypes {
  const scalar = new Set<ItemId>();
  const data = new Set<ItemId>();
  for (let field = 0; field < count; field++) {
    if (items.kind(field) !== 'Field') continue;
    const declarations = items.declarations(field);
    const declared = declarations.map((declaration) => declaredBy(declaration, compiled));
    // An annotation, the first that says one, wins; else every first value must be a scalar.
    const annotated = declared.find((each) => each.kind === 'Annotated');
    const isScalar =
      annotated !== undefined
        ? annotated.scalar
        : declared.every((each) => each.kind === 'Initialized' && each.scalar);
    if (isScalar) scalar.add(field);
    if (declarations.some(holdsData)) data.add(field);
  }
  return { scalar, data };
}

/** The annotation and the first value `declaration` writes for the field it declares. */
function written(declaration: ts.Node): { type?: ts.TypeNode; value?: ts.Expression } {
  if (ts.isPropertyDeclaration(declaration) || ts.isParameter(declaration)) {
    return { type: declaration.type, value: declaration.initializer };
  }
  if (ts.isPropertySignature(declaration)) return { type: declaration.type };
  // JavaScript's `this.items = []`.
  if (ts.isBinaryExpression(declaration)) return { value: declaration.right };
  return {};
}

function declaredBy(declaration: ts.Node, compiled: Compiled): Declared {
  const { type, value } = written(declaration);
  if (type !== undefined) return { kind: 'Annotated', scalar: scalarType(type) };
  if (value === undefined) return { kind: 'Unknown' };
  const first = withoutMinus(value);
  if (scalarValue(first)) return { kind: 'Initialized', scalar: true };
  if (ts.isIdentifier(first)) {
    // `this.limit = limit`: what the parameter it names is annotated with.
    const parameter = compiled.declarationsAt(first)[0];
    const annotation = parameter !== undefined && ts.isParameter(parameter) ? parameter.type : undefined;
    return { kind: 'Initialized', scalar: annotation !== undefined && scalarType(annotation) };
  }
  return { kind: 'Initialized', scalar: false };
}

function withoutMinus(value: ts.Expression): ts.Expression {
  return ts.isPrefixUnaryExpression(value) && value.operator === ts.SyntaxKind.MinusToken ? value.operand : value;
}

/** A literal, not a regular expression or a template with `${}`, or `true`, `false`, `null`, `undefined`. */
function scalarValue(value: ts.Expression): boolean {
  switch (value.kind) {
    case ts.SyntaxKind.NumericLiteral:
    case ts.SyntaxKind.BigIntLiteral:
    case ts.SyntaxKind.StringLiteral:
    case ts.SyntaxKind.NoSubstitutionTemplateLiteral:
    case ts.SyntaxKind.TrueKeyword:
    case ts.SyntaxKind.FalseKeyword:
    case ts.SyntaxKind.NullKeyword:
      return true;
    default:
      return ts.isIdentifier(value) && value.text === 'undefined';
  }
}

/**
 * Whether the annotation `type` is a scalar's: written with scalar names and
 * literals only, joined by `|`, or a tuple of them; `number[]` is no scalar.
 */
function scalarType(type: ts.TypeNode): boolean {
  if (scalarLeaf(type)) return true;
  if (ts.isUnionTypeNode(type)) return type.types.every(scalarType);
  if (ts.isParenthesizedTypeNode(type)) return scalarType(type.type);
  if (ts.isTupleTypeNode(type)) {
    return type.elements.length > 0 && type.elements.every((element) => scalarType(element));
  }
  if (ts.isOptionalTypeNode(type)) return scalarType(type.type);
  return false;
}

function scalarLeaf(type: ts.TypeNode): boolean {
  switch (type.kind) {
    case ts.SyntaxKind.NumberKeyword:
    case ts.SyntaxKind.StringKeyword:
    case ts.SyntaxKind.BooleanKeyword:
    case ts.SyntaxKind.BigIntKeyword:
    case ts.SyntaxKind.SymbolKeyword:
    case ts.SyntaxKind.UndefinedKeyword:
    case ts.SyntaxKind.LiteralType:
    case ts.SyntaxKind.TemplateLiteralType:
      return true;
    default:
      return (
        ts.isTypeReferenceNode(type) &&
        type.typeArguments === undefined &&
        ts.isIdentifier(type.typeName) &&
        SCALARS.has(type.typeName.text)
      );
  }
}

/**
 * Whether `declaration` says the field holds plain data: an annotation that
 * holds scalars in an array or a tuple, `number[]`, `readonly string[]`,
 * `Array<number>`, `[number, string]`; or, without one, a first value of
 * scalar literals, `["a", "b"]`. An empty `[]` tells nothing of what it will hold.
 */
function holdsData(declaration: ts.Node): boolean {
  const { type, value } = written(declaration);
  if (type !== undefined) return dataType(type) === 'held';
  if (value === undefined) return false;
  if (ts.isArrayLiteralExpression(value)) return value.elements.length > 0 && value.elements.every(scalarElement);
  if (ts.isParenthesizedExpression(value)) return commaList(value.expression);
  return false;
}

function scalarElement(element: ts.Expression): boolean {
  return ts.isOmittedExpression(element) || scalarValue(withoutMinus(element));
}

/** `1, 2, 3` in `(1, 2, 3)`. */
function commaList(value: ts.Expression): boolean {
  if (ts.isBinaryExpression(value) && value.operatorToken.kind === ts.SyntaxKind.CommaToken) {
    return commaList(value.left) && commaList(value.right);
  }
  return scalarElement(value);
}

/** What `type` is made of: scalars only, scalars held in an array or tuple, or anything else. */
function dataType(type: ts.TypeNode): 'scalar' | 'held' | undefined {
  if (scalarLeaf(type)) return 'scalar';
  const all = (types: readonly ts.TypeNode[], held: boolean) => {
    const parts = types.map(dataType);
    if (parts.includes(undefined)) return undefined;
    return held || parts.includes('held') ? 'held' : 'scalar';
  };
  if (ts.isArrayTypeNode(type)) return all([type.elementType], true);
  if (ts.isTupleTypeNode(type)) return all(type.elements, true);
  if (ts.isTypeOperatorNode(type) && type.operator === ts.SyntaxKind.ReadonlyKeyword) return all([type.type], true);
  if (
    ts.isTypeReferenceNode(type) &&
    ts.isIdentifier(type.typeName) &&
    (type.typeName.text === 'Array' || type.typeName.text === 'ReadonlyArray')
  ) {
    return all(type.typeArguments ?? [], true);
  }
  if (ts.isUnionTypeNode(type)) return all(type.types, false);
  if (ts.isParenthesizedTypeNode(type) || ts.isOptionalTypeNode(type) || ts.isRestTypeNode(type)) {
    return all([type.type], false);
  }
  return undefined;
}
