// Every name written in code that names an item of the project's, outside
// imports and outside the item's own declaration. Imports are `import`,
// `import x = require(..)`, `export .. from`, `export { .. }` and
// `const x = require(..)`: so what an `index.ts` re-exports neither makes nor
// hides a cycle, while `import type` still ties modules, as their code names
// the types. A name is followed through what imports it to what it names.
//
// Some names name more than what the checker says at them: an object
// literal's key or a JSX attribute names the property it fills, a
// destructured name the property it takes, `new Store()` the constructor it
// calls. Where code names a property that has a getter and a setter, it
// calls the setter if it assigns to it and the getter otherwise.
import { ts } from './compiler.js';
import { isRequireCall, requires } from './items.js';
/** The references of `units`. */
export function collectReferences(units, items, compiled) {
    const collected = { references: [], names: [] };
    for (const unit of units)
        new Walk(items, unit, compiled, collected).visit(unit.source);
    return collected;
}
class Walk {
    items;
    unit;
    compiled;
    collected;
    /** The functions and types whose declarations hold the node the walk is at, innermost last. */
    holders = [];
    constructor(items, unit, compiled, collected) {
        this.items = items;
        this.unit = unit;
        this.compiled = compiled;
        this.collected = collected;
    }
    visit(node) {
        if (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node) || ts.isExportDeclaration(node))
            return;
        if (ts.isVariableDeclaration(node) && requires(node.initializer)) {
            // `const kinds = require("./kinds").kinds`: only what is named after the call is code.
            this.afterRequire(node.initializer);
            return;
        }
        const holder = this.items.holderAt(node);
        if (holder !== undefined)
            this.holders.push(holder);
        if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLike(node))
            this.name(node);
        ts.forEachChild(node, (child) => this.visit(child));
        if (holder !== undefined)
            this.holders.pop();
    }
    afterRequire(value) {
        if (isRequireCall(value))
            return;
        if (ts.isPropertyAccessExpression(value)) {
            this.afterRequire(value.expression);
            this.name(value.name);
        }
    }
    /** The references that `name` writes. */
    name(name) {
        const parent = name.parent;
        const declarations = [];
        if (isDefinition(name)) {
            if (ts.isShorthandPropertyAssignment(parent))
                declarations.push(...this.compiled.shorthandValue(parent));
            if (fillsOrTakesApart(parent))
                declarations.push(...this.compiled.propertiesNamed(name));
        }
        else if (ts.isJsxAttribute(parent)) {
            declarations.push(...this.compiled.propertiesNamed(name));
        }
        else {
            declarations.push(...this.compiled.declarationsAt(name));
        }
        const call = newCallee(name);
        if (call !== undefined) {
            const constructor = this.compiled.constructorCalled(call);
            if (constructor !== undefined)
                declarations.push(constructor);
        }
        let assigned;
        const named = new Set();
        // JavaScript's `this.onDrain = () => ..` defines the function `onDrain`
        // (and `this.items = []` writes the field `items`, which is a reference).
        const defining = definingAssignment(name);
        for (const declaration of declarations) {
            const item = this.items.of(declaration);
            if (item === undefined || named.has(item))
                continue;
            if (declaration === defining && this.items.kind(item) === 'Function')
                continue;
            if (ts.isGetAccessorDeclaration(declaration) || ts.isSetAccessorDeclaration(declaration)) {
                assigned ??= isAssigned(name);
                if (assigned !== ts.isSetAccessorDeclaration(declaration))
                    continue;
            }
            named.add(item);
        }
        if (named.size === 0)
            return;
        const source = this.unit.source;
        const line = source.getLineAndCharacterOfPosition(name.getStart(source)).line + 1;
        for (const item of named) {
            this.collected.names.push(name);
            this.collected.references.push({
                file: this.unit.file,
                line,
                from: this.unit.module,
                holder: this.holders[this.holders.length - 1],
                item,
                copies: false,
                test: false,
            });
        }
    }
}
/** Kinds whose `name` is no declaration's: a member reached into, a JSX attribute. */
const NAMING = new Set([
    ts.SyntaxKind.PropertyAccessExpression,
    ts.SyntaxKind.JsxAttribute,
    ts.SyntaxKind.MetaProperty,
    ts.SyntaxKind.JsxNamespacedName,
]);
/** Whether `name` is what a declaration declares, `x` of `const x = ..`, rather than code that names it. */
export function isDefinition(name) {
    const parent = name.parent;
    return parent.name === name && !NAMING.has(parent.kind);
}
/**
 * Whether `element` fills a property of a typed object, `{ asleep: true }`,
 * or takes one apart, `const { items } = queue`.
 */
function fillsOrTakesApart(element) {
    if (ts.isObjectLiteralElementLike(element))
        return ts.isObjectLiteralExpression(element.parent);
    return (ts.isBindingElement(element) && ts.isObjectBindingPattern(element.parent) && element.propertyName === undefined);
}
/** The assignment `this.x = ..` whose `x` is `name`. */
function definingAssignment(name) {
    const access = name.parent;
    if (!ts.isPropertyAccessExpression(access) || access.name !== name)
        return undefined;
    const assignment = access.parent;
    return ts.isBinaryExpression(assignment) &&
        assignment.left === access &&
        assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken
        ? assignment
        : undefined;
}
/** The `new` expression whose class `name` names: `Store` of `new Store()` or `new store.Store()`. */
function newCallee(name) {
    let callee = name;
    if (ts.isPropertyAccessExpression(callee.parent) && callee.parent.name === callee)
        callee = callee.parent;
    const call = callee.parent;
    return ts.isNewExpression(call) && call.expression === callee ? call : undefined;
}
/**
 * Whether the code that names a property at `name` assigns to it, which
 * calls its setter: `q.head = 1`, `q.head += 1`, `q.head++`, `delete q.head`;
 * not `q.head[0] = 1`.
 */
export function isAssigned(name) {
    let access = name;
    if (ts.isPropertyAccessExpression(access.parent) && access.parent.name === access)
        access = access.parent;
    else if (ts.isElementAccessExpression(access.parent) && access.parent.argumentExpression === access) {
        access = access.parent;
    }
    // `(q.head)! = 1`: parentheses and a non-null assertion change nothing.
    while ((ts.isParenthesizedExpression(access.parent) || ts.isNonNullExpression(access.parent)) &&
        access.parent.expression === access) {
        access = access.parent;
    }
    const parent = access.parent;
    if (ts.isBinaryExpression(parent)) {
        const operator = parent.operatorToken.kind;
        return (parent.left === access &&
            operator >= ts.SyntaxKind.FirstAssignment &&
            operator <= ts.SyntaxKind.LastAssignment);
    }
    if (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) {
        return parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken;
    }
    return ts.isDeleteExpression(parent);
}
