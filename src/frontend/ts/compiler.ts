// The one door to the TypeScript compiler. It is loaded from Microsoft's
// `@typescript/typescript6`, never from the project's own `typescript`: since
// 7.0, the native compiler, that package ships no JavaScript API. Every
// question put to the program and its checker is asked here, so moving to
// the 7.1 API is this module's work; the other modules only read the syntax
// tree, through `ts`.

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import ts from '@typescript/typescript6';

import { ToolError } from '../../tool.js';

export { ts };

/** What a name names, for a function's names: a type, a function, or another value. */
export type Meaning = 'Type' | 'Function' | 'Value';

export class Compiled {
  private constructor(
    private readonly program: ts.Program,
    private readonly checker: ts.TypeChecker,
  ) {}

  /**
   * The program of the project at `root`, an absolute path: what its own
   * `tsconfig.json` says, or else its `files` with JavaScript allowed, as
   * `tsc` would read them. Nothing is written, into the project or anywhere.
   */
  static compile(root: string, files: readonly string[], describe: string): Compiled {
    const config = join(root, 'tsconfig.json');
    let rootNames: readonly string[];
    let options: ts.CompilerOptions;
    if (existsSync(config)) {
      const read = ts.readConfigFile(config, (path) => ts.sys.readFile(path));
      if (read.error !== undefined) {
        throw new ToolError(`${describe}: ${ts.flattenDiagnosticMessageText(read.error.messageText, '\n')}`);
      }
      const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root, undefined, config);
      rootNames = parsed.fileNames;
      options = { ...parsed.options, noEmit: true };
    } else {
      rootNames = files;
      options = { allowJs: true, checkJs: false, noEmit: true, jsx: ts.JsxEmit.Preserve };
    }
    const program = ts.createProgram({ rootNames, options });
    return new Compiled(program, program.getTypeChecker());
  }

  /** The file at `path`, absolute, if the program read it. */
  sourceFile(path: string): ts.SourceFile | undefined {
    return this.program.getSourceFile(path);
  }

  /** What `name`, written in code, names: its declarations, through imports and re-exports. */
  declarationsAt(name: ts.Node): ts.Node[] {
    return this.declarationsOf(this.checker.getSymbolAtLocation(name));
  }

  /**
   * What the value of the shorthand property `{ id }` names: the variable
   * `id`, through imports.
   */
  shorthandValue(property: ts.ShorthandPropertyAssignment): ts.Node[] {
    return this.declarationsOf(this.checker.getShorthandAssignmentValueSymbol(property));
  }

  /**
   * The properties of the type that the object literal, JSX attributes or
   * object pattern around `name` fills or takes apart, that `name` names:
   * `asleep` of `Task` in `spawn({ id, asleep: true })`, where `spawn`
   * takes a `Task`; `items` in `const { items } = queue`.
   */
  propertiesNamed(name: ts.Node): ts.Node[] {
    const element = name.parent;
    let type: ts.Type | undefined;
    if (ts.isObjectLiteralElementLike(element) && ts.isObjectLiteralExpression(element.parent)) {
      type = this.checker.getContextualType(element.parent);
    } else if (ts.isJsxAttribute(element)) {
      type = this.checker.getContextualType(element.parent);
    } else if (ts.isBindingElement(element) && ts.isObjectBindingPattern(element.parent)) {
      type = this.checker.getTypeAtLocation(element.parent);
    }
    const named = ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteralLike(name);
    const key = named ? name.text : undefined;
    if (type === undefined || key === undefined) return [];
    const types = type.isUnion() ? type.types : [type];
    return types.flatMap((each) => this.declarationsOf(this.checker.getPropertyOfType(each, key)));
  }

  /**
   * What `name`, written in code, names, as the names a function writes are
   * told apart: its first declaration, through imports, and whether it is a
   * type there, a function, or some other value. A class or a namespace
   * used as a value is a type, as SCIP names it; `Promise` in `Promise<T>`
   * is a type, in `Promise.resolve()` a value.
   */
  meaningAt(name: ts.Node): { declaration: ts.Node; meaning: Meaning } | undefined {
    let symbol = this.checker.getSymbolAtLocation(name);
    if (symbol === undefined) return undefined;
    if (symbol.flags & ts.SymbolFlags.Alias) symbol = this.checker.getAliasedSymbol(symbol);
    const declaration = symbol.declarations?.[0];
    if (declaration === undefined) return undefined;
    if (inTypePosition(name)) return { declaration, meaning: 'Type' };
    const flags = symbol.flags;
    let meaning: Meaning = 'Type';
    if (flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Method)) meaning = 'Function';
    else if (flags & (ts.SymbolFlags.Variable | ts.SymbolFlags.Property | ts.SymbolFlags.Accessor)) meaning = 'Value';
    else if (flags & ts.SymbolFlags.EnumMember) meaning = 'Value';
    return { declaration, meaning };
  }

  /**
   * Whether `value`, what a property or a variable is initialized to, is a
   * function: one written in place, `() => ..`, or any value the checker can
   * call, `watch` or `withBatchedUpdates(async () => ..)`. A class, which can
   * only be made, is not; nor is what the checker cannot read, `any`, as an
   * import of a package that is not installed is.
   */
  holdsFunction(value: ts.Expression | undefined): boolean {
    let at = value;
    while (at !== undefined && ts.isParenthesizedExpression(at)) at = at.expression;
    if (at === undefined) return false;
    if (ts.isArrowFunction(at) || ts.isFunctionExpression(at)) return true;
    if (ts.isLiteralExpression(at) || ts.isObjectLiteralExpression(at) || ts.isArrayLiteralExpression(at)) return false;
    const type = this.checker.getTypeAtLocation(at);
    return (type.flags & ts.TypeFlags.Any) === 0 && type.getCallSignatures().length > 0;
  }

  /** Whether what `name` names is declared in TypeScript's own library: `Readonly` of `Readonly<T>`, unless shadowed. */
  inLibrary(name: ts.Node): boolean {
    let symbol = this.checker.getSymbolAtLocation(name);
    if (symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias) symbol = this.checker.getAliasedSymbol(symbol);
    const declarations = symbol?.declarations ?? [];
    return (
      declarations.length > 0 &&
      declarations.every((each) => this.program.isSourceFileDefaultLibrary(each.getSourceFile()))
    );
  }

  /** The constructor that `new Store(..)` calls, if the class writes one. */
  constructorCalled(call: ts.NewExpression): ts.Node | undefined {
    const declaration = this.checker.getResolvedSignature(call)?.declaration;
    return declaration !== undefined && ts.isConstructorDeclaration(declaration) ? declaration : undefined;
  }

  private declarationsOf(symbol: ts.Symbol | undefined): ts.Node[] {
    if (symbol === undefined) return [];
    let target = symbol;
    if (target.flags & ts.SymbolFlags.Alias) {
      // `import { Stream } from "./kinds"`, `const { open } = require("./kinds")`.
      target = this.checker.getAliasedSymbol(target);
    }
    const out: ts.Node[] = [];
    for (const declaration of target.declarations ?? []) {
      // CommonJS: what `module.exports = { Stream }` exports is `Stream` itself.
      if (ts.isShorthandPropertyAssignment(declaration) && exportsObject(declaration.parent)) {
        out.push(...this.declarationsOf(this.checker.getShorthandAssignmentValueSymbol(declaration)));
      } else {
        out.push(declaration);
      }
    }
    return out;
  }
}

/** Whether `name` is written in a type: `Row` of `rows: Row[]`, `B` of `a.B` in `implements a.B`; not in `typeof x`. */
function inTypePosition(name: ts.Node): boolean {
  let at = name;
  while (ts.isQualifiedName(at.parent) || ts.isPropertyAccessExpression(at.parent)) at = at.parent;
  return ts.isTypeNode(at.parent) && !ts.isTypeQueryNode(at.parent);
}

/** Whether `object` is what `module.exports = ..` exports. */
function exportsObject(object: ts.ObjectLiteralExpression): boolean {
  const assignment = object.parent;
  if (!ts.isBinaryExpression(assignment) || assignment.right !== object) return false;
  if (assignment.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return false;
  const target = assignment.left;
  return (
    ts.isPropertyAccessExpression(target) &&
    ts.isIdentifier(target.expression) &&
    target.expression.text === 'module' &&
    target.name.text === 'exports'
  );
}
