// What code does with a field it names, or with what a call of a function
// it names gives back (spec 8.8): it only reads it (a name in a string or
// a template literal, an object literal's key, a value only tested or
// compared), writes it (assigns, increments, deletes or indexes it), or uses
// it (calls a method on it, reaches into it, passes it on, keeps it in a
// name). Only a scalar is read
// when it is used, or plain data lent whole for the moment, or a field
// reached into for one that is only read: `queue.limit().most`.

import type { ItemId, ItemKind, Reference } from '../../model/model.js';
import { ts } from './compiler.js';

export type Access = 'Read' | 'Write' | 'Use';

export interface Judged {
  access: Access;
  /**
   * For a use: the name of the member the code reaches into next, `city`
   * of `user.address.city`, or, for a call, `most` of `queue.limit().most`.
   */
  member: ts.Identifier | undefined;
  /**
   * For a use that reaches into nothing: it lends the value whole for the
   * moment, `f(q.items)`, `for (const x of q.items)`, `[...q.items]`. Kept in a
   * name, `const items = q.items`, it can be changed later.
   */
  whole: boolean;
}

/** What the code at `name` does with the field it names, or, when `call`, with what calling it gives. */
export function judge(name: ts.Node, call: boolean): Judged {
  const source = name.getSourceFile();
  // `q.items` for `items` written after a dot, the name itself otherwise.
  const parent = name.parent;
  const path: ts.Node = ts.isPropertyAccessExpression(parent) && parent.name === name ? parent : name;
  let value = path;
  let access: Access;
  if (ts.isStringLiteralLike(name) || inTemplate(name)) {
    access = 'Read';
  } else if (call && calls(path)) {
    value = path.parent;
    access = after(value);
  } else if (path === name) {
    // `{ name: 1 }`, `<Field name={x} />`; `const { items } = queue` takes it whole.
    access = destructured(name) ? 'Use' : 'Read';
  } else {
    access = deleted(path as ts.PropertyAccessExpression, source) ? 'Write' : after(path);
  }
  if (access !== 'Use') return { access, member: undefined, whole: false };
  const member = memberAfter(value);
  const named = path === name || namesOnly(path as ts.PropertyAccessExpression);
  return { access, member, whole: member === undefined && named && lent(value) };
}

/** Whether `name` is written inside a template literal, all of which is text. */
function inTemplate(name: ts.Node): boolean {
  for (let at = name.parent; at !== undefined; at = at.parent) {
    if (ts.isTemplateExpression(at)) return true;
  }
  return false;
}

/** Whether `callee` is what a call or `new` calls: `q.items()`, `helper<T>()`, `new Store()`. */
function calls(callee: ts.Node): boolean {
  const call = callee.parent;
  return (ts.isCallExpression(call) || ts.isNewExpression(call)) && call.expression === callee;
}

/** Whether `name` is a key of an object pattern that a value is given to: `const { items, head: h } = queue`. */
function destructured(name: ts.Node): boolean {
  const element = name.parent;
  if (ts.isBindingElement(element) && ts.isObjectBindingPattern(element.parent)) {
    const declaration = element.parent.parent;
    return ts.isVariableDeclaration(declaration) && declaration.initializer !== undefined;
  }
  if (
    (ts.isShorthandPropertyAssignment(element) || ts.isPropertyAssignment(element)) &&
    element.name === name &&
    ts.isObjectLiteralExpression(element.parent)
  ) {
    // `({ items } = queue)`.
    const assignment = element.parent.parent;
    return (
      ts.isBinaryExpression(assignment) &&
      assignment.left === element.parent &&
      assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken
    );
  }
  return false;
}

/** Whether `path`, `a.b.c`, is a path of names only, back to its first. */
function namesOnly(path: ts.PropertyAccessExpression): boolean {
  let first: ts.Expression = path.expression;
  while (ts.isPropertyAccessExpression(first)) first = first.expression;
  return (
    ts.isIdentifier(first) ||
    first.kind === ts.SyntaxKind.ThisKeyword ||
    first.kind === ts.SyntaxKind.SuperKeyword
  );
}

/** Whether the path of names that ends in `path` is written after `delete`, `++` or `--`. */
function deleted(path: ts.PropertyAccessExpression, source: ts.SourceFile): boolean {
  if (!namesOnly(path)) return false;
  // Up to the outermost code that starts where the path does; the token
  // before it is its parent's.
  const start = path.getStart(source);
  let frame: ts.Node = path;
  while (frame.parent !== undefined && frame.parent.getStart(source) === start) frame = frame.parent;
  const before = frame.parent;
  if (before === undefined) return false;
  if (ts.isDeleteExpression(before)) return true;
  return (
    ts.isPrefixUnaryExpression(before) &&
    (before.operator === ts.SyntaxKind.PlusPlusToken || before.operator === ts.SyntaxKind.MinusMinusToken)
  );
}

/** What the code right after `value` does with it. */
function after(value: ts.Node): Access {
  let at = value;
  // `q.items!.push(x)`: a non-null assertion changes nothing.
  if (ts.isNonNullExpression(at.parent)) at = at.parent;
  const parent = at.parent;
  if (ts.isBinaryExpression(parent)) {
    const operator = parent.operatorToken.kind;
    const assigns = operator >= ts.SyntaxKind.FirstAssignment && operator <= ts.SyntaxKind.LastAssignment;
    if (parent.left === at && assigns) return 'Write';
  }
  // Only `++` and `--` are written after a value.
  if (ts.isPostfixUnaryExpression(parent)) return 'Write';
  // `q.items[0]`, read or written; `q.items?.[0]` is no index written right after it.
  if (ts.isElementAccessExpression(parent) && parent.expression === at && parent.questionDotToken === undefined) {
    return 'Write';
  }
  return tested(value) ? 'Read' : 'Use';
}

const COMPARISONS = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.EqualsEqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsEqualsToken,
  ts.SyntaxKind.EqualsEqualsToken,
  ts.SyntaxKind.ExclamationEqualsToken,
  ts.SyntaxKind.LessThanToken,
  ts.SyntaxKind.GreaterThanToken,
  ts.SyntaxKind.LessThanEqualsToken,
  ts.SyntaxKind.GreaterThanEqualsToken,
]);

const LOGICAL = new Set<ts.SyntaxKind>([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
]);

/**
 * Whether `value` is only tested or compared, so nothing can change it
 * through this code: the condition of `if`, a loop or `?:`, what `!` or
 * `typeof` is written before, either side of a comparison, the left of
 * `instanceof`; or either side of `&&`, `||` or `??` when what that gives is
 * itself only tested. `q.items || []` hands the value on.
 */
function tested(value: ts.Node): boolean {
  let at = value;
  while (ts.isNonNullExpression(at.parent) || ts.isParenthesizedExpression(at.parent)) at = at.parent;
  const parent = at.parent;
  if (ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) {
    return parent.expression === at;
  }
  if (ts.isForStatement(parent) || ts.isConditionalExpression(parent)) return parent.condition === at;
  if (ts.isPrefixUnaryExpression(parent)) return parent.operator === ts.SyntaxKind.ExclamationToken;
  if (ts.isTypeOfExpression(parent)) return true;
  if (!ts.isBinaryExpression(parent)) return false;
  const operator = parent.operatorToken.kind;
  if (COMPARISONS.has(operator)) return true;
  if (operator === ts.SyntaxKind.InstanceOfKeyword) return parent.left === at;
  return LOGICAL.has(operator) && tested(parent);
}

/** The member reached into right after `value`. */
function memberAfter(value: ts.Node): ts.Identifier | undefined {
  let at = value;
  if (ts.isNonNullExpression(at.parent)) at = at.parent;
  const parent = at.parent;
  return ts.isPropertyAccessExpression(parent) && parent.expression === at && ts.isIdentifier(parent.name)
    ? parent.name
    : undefined;
}

/** Whether `value` is lent for the moment only: spread, gone through by `for .. of`, `in`, or a call's argument. */
function lent(value: ts.Node): boolean {
  const parent = value.parent;
  if (ts.isSpreadElement(parent) || ts.isSpreadAssignment(parent) || ts.isJsxSpreadAttribute(parent)) return true;
  if ((ts.isForOfStatement(parent) || ts.isForInStatement(parent)) && parent.expression === value) return true;
  if (ts.isBinaryExpression(parent)) {
    return parent.right === value && parent.operatorToken.kind === ts.SyntaxKind.InKeyword;
  }
  if (!(ts.isCallExpression(parent) || ts.isNewExpression(parent))) return false;
  if (parent.arguments?.includes(value as ts.Expression) !== true || parent.typeArguments !== undefined) return false;
  if (ts.isCallExpression(parent) && parent.questionDotToken !== undefined) return false;
  // A call of a name, `sum(..)`, `q.add(..)`, `new Limit(..)`; not `f()(..)` or `(cb)(..)`.
  const callee = parent.expression;
  return (
    ts.isIdentifier(callee) ||
    (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.name)) ||
    callee.kind === ts.SyntaxKind.SuperKeyword
  );
}

/** How the references of a model are judged, and which of them only read what they name. */
export class Accesses {
  private readonly judged: Judged[];
  /** The first reference made at each name. */
  private readonly at = new Map<ts.Node, number>();

  /**
   * `names[i]` is where `references[i]` is written; `kind` gives each
   * item's kind. `scalar` and `data` are the fields that hold a scalar, and
   * plain data.
   */
  constructor(
    private readonly references: readonly Reference[],
    names: readonly ts.Node[],
    private readonly kind: (item: ItemId) => ItemKind,
    private readonly scalar: ReadonlySet<ItemId>,
    private readonly data: ReadonlySet<ItemId>,
  ) {
    this.judged = references.map((reference, index) => {
      const name = names[index]!;
      if (!this.at.has(name)) this.at.set(name, index);
      const kind = this.kind(reference.item);
      if (kind === 'Field' || kind === 'Function') return judge(name, kind === 'Function');
      return { access: 'Read', member: undefined, whole: false };
    });
  }

  /**
   * Whether the code of the reference at `at`, to `fields` or to what hands
   * them out, only reads their values: it reads it, or uses it and they are
   * scalars, or lends them whole and they are scalars or plain data, or
   * reaches into it for a field whose code only reads, as Rust reads
   * `queue.limit().0`. `depth` is how far down a path it has gone.
   */
  reads(at: number, fields: readonly ItemId[], depth = 0): boolean {
    const judged = this.judged[at]!;
    if (judged.access !== 'Use') return judged.access === 'Read';
    if (fields.every((field) => this.scalar.has(field))) return true;
    if (judged.whole && fields.every((field) => this.scalar.has(field) || this.data.has(field))) return true;
    const next = judged.member === undefined ? undefined : this.at.get(judged.member);
    if (next === undefined || depth >= 8) return false;
    const member = this.references[next]!.item;
    return this.kind(member) === 'Field' && this.reads(next, [member], depth + 1);
  }
}
