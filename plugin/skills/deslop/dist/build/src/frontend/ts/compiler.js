// The one door to the TypeScript compiler. It is loaded from Microsoft's
// `@typescript/typescript6`, never from the project's own `typescript`: since
// 7.0, the native compiler, that package ships no JavaScript API. Every
// question put to the program and its checker is asked here, so moving to
// the 7.1 API is this module's work; the other modules only read the syntax
// tree, through `ts`.
import { existsSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';
import ts from '@typescript/typescript6';
import { withSlashes } from '../../paths.js';
import { ToolError } from '../../tool.js';
export { ts };
/**
 * The files one run has parsed, by path, for every program that reads them
 * to share: one declaration, one node, and each file parsed and bound once,
 * however many packages of a monorepo read it through their `paths`.
 * scip-typescript's global caches do the same.
 */
export class Parsed {
    files = new Map();
    /** A compiler host for `options` that parses through this cache. */
    host(options) {
        const host = ts.createCompilerHost(options);
        const parse = host.getSourceFile.bind(host);
        host.getSourceFile = (fileName, parsing, onError, fresh) => {
            const version = typeof parsing === 'object' ? parsing.languageVersion : parsing;
            const format = typeof parsing === 'object' ? parsing.impliedNodeFormat : undefined;
            const key = `${normalized(fileName)}\0${version}\0${format ?? ''}`;
            const known = fresh === true ? undefined : this.files.get(key);
            if (known !== undefined)
                return known;
            const source = parse(fileName, parsing, onError, fresh);
            if (source !== undefined)
                this.files.set(key, source);
            return source;
        };
        return host;
    }
}
const TSCONFIG = 'tsconfig.json';
const JSCONFIG = 'jsconfig.json';
/** How JavaScript is read when no config says otherwise. */
const SCRIPTS = { allowJs: true, jsx: ts.JsxEmit.Preserve };
export class Compiled {
    parts;
    owners;
    configName;
    constructor(
    /** In the order they were made: those of referenced configs first. */
    parts, 
    /** By file: the part that answers for it, the first whose config includes it, else the first that read it. */
    owners, 
    /** The project's own config, `tsconfig.json` or `jsconfig.json`, if it has one. */
    configName) {
        this.parts = parts;
        this.owners = owners;
        this.configName = configName;
    }
    /**
     * The programs of the project at `root`, an absolute path: what its own
     * `tsconfig.json` says, or else its `jsconfig.json` with JavaScript
     * allowed, or else its `files` with JavaScript allowed, as `tsc` and
     * editors would read them. Nothing is written, into the project or
     * anywhere. (The port reads no `jsconfig.json`, so a JavaScript project's
     * `paths` went unresolved.)
     *
     * A `tsconfig.json` may name others by `references`, each with options of
     * its own, as Vite's `{"files": [], "references": [..]}` does: each config
     * below `root` that includes any of `files` makes a program, those it
     * references first, as scip-typescript indexes them. Programs read files
     * through `parsed`, so a declaration is one node to all of them.
     */
    static compile(root, files, describe, parsed) {
        const own = [TSCONFIG, JSCONFIG].map((name) => join(root, name)).find((path) => existsSync(path));
        const configs = [];
        if (own !== undefined) {
            const ours = new Set(files.map(normalized));
            readConfigs(own, root, describe, new Set(), (config) => {
                if (config.fileNames.some((file) => ours.has(normalized(file))))
                    configs.push(config);
            });
        }
        else {
            configs.push({ fileNames: [...files], options: { ...SCRIPTS, checkJs: false }, errors: [] });
        }
        const parts = configs.map((config) => {
            const options = { ...config.options, noEmit: true };
            const program = ts.createProgram({ rootNames: config.fileNames, options, host: parsed.host(options) });
            return { program, checker: program.getTypeChecker() };
        });
        const owners = new Map();
        parts.forEach((part, at) => {
            for (const file of configs[at].fileNames) {
                const source = part.program.getSourceFile(file);
                if (source !== undefined && !owners.has(source))
                    owners.set(source, part);
            }
        });
        for (const part of parts) {
            for (const source of part.program.getSourceFiles())
                if (!owners.has(source))
                    owners.set(source, part);
        }
        return new Compiled(parts, owners, own === undefined ? undefined : basename(own));
    }
    /** The file at `path`, absolute, if a program read it. */
    sourceFile(path) {
        for (const part of this.parts) {
            const source = part.program.getSourceFile(path);
            if (source !== undefined && this.owners.get(source) === part)
                return source;
        }
        return undefined;
    }
    /** The part that answers for what is written at `node`. */
    partAt(node) {
        return this.owners.get(node.getSourceFile()) ?? this.parts[0];
    }
    /** What `name`, written in code, names: its declarations, through imports and re-exports. */
    declarationsAt(name) {
        const { checker } = this.partAt(name);
        return this.declarationsOf(checker, checker.getSymbolAtLocation(name));
    }
    /**
     * What the value of the shorthand property `{ id }` names: the variable
     * `id`, through imports.
     */
    shorthandValue(property) {
        const { checker } = this.partAt(property);
        return this.declarationsOf(checker, checker.getShorthandAssignmentValueSymbol(property));
    }
    /**
     * The properties of the type that the object literal, JSX attributes or
     * object pattern around `name` fills or takes apart, that `name` names:
     * `asleep` of `Task` in `spawn({ id, asleep: true })`, where `spawn`
     * takes a `Task`; `items` in `const { items } = queue`.
     */
    propertiesNamed(name) {
        const { checker } = this.partAt(name);
        const element = name.parent;
        let type;
        if (ts.isObjectLiteralElementLike(element) && ts.isObjectLiteralExpression(element.parent)) {
            type = checker.getContextualType(element.parent);
        }
        else if (ts.isJsxAttribute(element)) {
            type = checker.getContextualType(element.parent);
        }
        else if (ts.isBindingElement(element) && ts.isObjectBindingPattern(element.parent)) {
            type = checker.getTypeAtLocation(element.parent);
        }
        const named = ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteralLike(name);
        const key = named ? name.text : undefined;
        if (type === undefined || key === undefined)
            return [];
        const types = type.isUnion() ? type.types : [type];
        return types.flatMap((each) => this.declarationsOf(checker, checker.getPropertyOfType(each, key)));
    }
    /**
     * What `name`, written in code, names, as the names a function writes are
     * told apart: its first declaration, through imports, and whether it is a
     * type there, a function, or some other value. A class or a namespace
     * used as a value is a type, as SCIP names it; `Promise` in `Promise<T>`
     * is a type, in `Promise.resolve()` a value.
     */
    meaningAt(name) {
        const { checker } = this.partAt(name);
        let symbol = checker.getSymbolAtLocation(name);
        if (symbol === undefined)
            return undefined;
        if (symbol.flags & ts.SymbolFlags.Alias)
            symbol = checker.getAliasedSymbol(symbol);
        const declaration = symbol.declarations?.[0];
        if (declaration === undefined)
            return undefined;
        if (inTypePosition(name))
            return { declaration, meaning: 'Type' };
        const flags = symbol.flags;
        let meaning = 'Type';
        if (flags & (ts.SymbolFlags.Function | ts.SymbolFlags.Method))
            meaning = 'Function';
        else if (flags & (ts.SymbolFlags.Variable | ts.SymbolFlags.Property | ts.SymbolFlags.Accessor))
            meaning = 'Value';
        else if (flags & ts.SymbolFlags.EnumMember)
            meaning = 'Value';
        return { declaration, meaning };
    }
    /**
     * Whether `value`, what a property or a variable is initialized to, is a
     * function: one written in place, `() => ..`, or any value the checker can
     * call, `watch` or `withBatchedUpdates(async () => ..)`. A class, which can
     * only be made, is not; nor is what the checker cannot read, `any`, as an
     * import of a package that is not installed is.
     */
    holdsFunction(value) {
        let at = value;
        while (at !== undefined && ts.isParenthesizedExpression(at))
            at = at.expression;
        if (at === undefined)
            return false;
        if (ts.isArrowFunction(at) || ts.isFunctionExpression(at))
            return true;
        if (ts.isLiteralExpression(at) || ts.isObjectLiteralExpression(at) || ts.isArrayLiteralExpression(at))
            return false;
        const type = this.partAt(at).checker.getTypeAtLocation(at);
        return (type.flags & ts.TypeFlags.Any) === 0 && type.getCallSignatures().length > 0;
    }
    /**
     * Whether what `name` names is declared in TypeScript's own library:
     * `Readonly` of `Readonly<T>`, unless shadowed.
     */
    inLibrary(name) {
        const { program, checker } = this.partAt(name);
        let symbol = checker.getSymbolAtLocation(name);
        if (symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias)
            symbol = checker.getAliasedSymbol(symbol);
        const declarations = symbol?.declarations ?? [];
        return (declarations.length > 0 &&
            declarations.every((each) => program.isSourceFileDefaultLibrary(each.getSourceFile())));
    }
    /** The constructor that `new Store(..)` calls, if the class writes one. */
    constructorCalled(call) {
        const declaration = this.partAt(call).checker.getResolvedSignature(call)?.declaration;
        return declaration !== undefined && ts.isConstructorDeclaration(declaration) ? declaration : undefined;
    }
    declarationsOf(checker, symbol) {
        if (symbol === undefined)
            return [];
        let target = symbol;
        if (target.flags & ts.SymbolFlags.Alias) {
            // `import { Stream } from "./kinds"`, `const { open } = require("./kinds")`.
            target = checker.getAliasedSymbol(target);
        }
        const out = [];
        for (const declaration of target.declarations ?? []) {
            // CommonJS: what `module.exports = { Stream }` exports is `Stream` itself.
            if (ts.isShorthandPropertyAssignment(declaration) && exportsObject(declaration.parent)) {
                out.push(...this.declarationsOf(checker, checker.getShorthandAssignmentValueSymbol(declaration)));
            }
            else {
                out.push(declaration);
            }
        }
        return out;
    }
}
/**
 * Reads the config at `path` and, before it, those it references that are
 * below `root`; hands each to `use` once. A reference outside `root` is
 * another project's.
 */
function readConfigs(path, root, describe, seen, use) {
    if (seen.has(path))
        return;
    seen.add(path);
    const read = ts.readConfigFile(path, (file) => ts.sys.readFile(file));
    if (read.error !== undefined) {
        throw new ToolError(`${describe}: ${ts.flattenDiagnosticMessageText(read.error.messageText, '\n')}`);
    }
    // What a `jsconfig.json` leaves unsaid is said for JavaScript, as editors read it.
    const defaults = basename(path) === JSCONFIG ? { ...SCRIPTS } : undefined;
    const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(path), defaults, path);
    for (const reference of parsed.projectReferences ?? []) {
        const referenced = ts.resolveProjectReferencePath(reference);
        const below = relative(root, referenced);
        if (below.startsWith('..') || isAbsolute(below) || !existsSync(referenced))
            continue;
        readConfigs(referenced, root, describe, seen, use);
    }
    use(parsed);
}
/** `path` as the compiler writes it: `/`-separated. */
function normalized(path) {
    return withSlashes(path, sep);
}
/** Whether `name` is written in a type: `Row` of `rows: Row[]`, `B` of `a.B` in `implements a.B`; not in `typeof x`. */
function inTypePosition(name) {
    let at = name;
    while (ts.isQualifiedName(at.parent) || ts.isPropertyAccessExpression(at.parent))
        at = at.parent;
    return ts.isTypeNode(at.parent) && !ts.isTypeQueryNode(at.parent);
}
/** Whether `object` is what `module.exports = ..` exports. */
function exportsObject(object) {
    const assignment = object.parent;
    if (!ts.isBinaryExpression(assignment) || assignment.right !== object)
        return false;
    if (assignment.operatorToken.kind !== ts.SyntaxKind.EqualsToken)
        return false;
    const target = assignment.left;
    return (ts.isPropertyAccessExpression(target) &&
        ts.isIdentifier(target.expression) &&
        target.expression.text === 'module' &&
        target.name.text === 'exports');
}
