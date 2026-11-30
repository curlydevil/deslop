# deslop - handoff

Context for the next agent. Read this first, then
`deslop-spec/09-implementation-plan.md` (the plan; next are the three rule
refinements the user approved after P5, then P6; P5 was changed, see
"P5 results").
This file lives at `cowork/deslop/HANDOFF.md`; keep it current at the end of
each session.

## What this is

A Node/TypeScript reimplementation of the architectural linter
[deslop-please](https://github.com/deterministic-machines/deslop-please)
(six lints: module-cycle, tangle, field-leak, shallow-module, wide-directory,
long-file; "deep modules, narrow interfaces") for TS/JS projects, built on the
TypeScript compiler API instead of SCIP. Goal: package it as a Claude skill
(P7). The user (Denys) codes in JS/TS, wants short answers, and plain `-`
instead of typographic dashes.

## Start here

1. Work through the desktop bridge's shell (`device_bash`; the folder is
   mounted at `$HOME/mnt/cowork`). No bridge tools: the desktop app is closed
   or offline, ask the user to open it.
2. Ask for delete permission once (`device_request_delete_permission` on
   `/Users/denys/Documents/code/cowork`): git removes its own lock files and
   `rm -rf build` needs it. Without it, a failed git command leaves
   `.git/index.lock` behind; remove it (after `pgrep git` shows nothing).
3. `cd $HOME/mnt/cowork/deslop && rm -rf build && npm test && npm run lint`:
   121 tests green, `deslop: ok`.
4. Do "Next: rule refinements" (below), one commit each or together; then
   P6. After each, update this file, README (status table, differences),
   and commit.

Editing: either edit in place on the VM (`python3` read-modify-write in
`device_bash`), or write a copy in the cloud workspace under
`/mnt/user-data/outputs/` and `device_commit_files` it. **A file written
there seconds before a commit can be committed stale**: wait a few seconds,
and `grep` the device copy after committing.

## Where things are (`/Users/denys/Documents/code/cowork/`)

| Path | What |
|---|---|
| `deslop-please/` | the original, Rust, commit `b50155f` (read-only reference) |
| `deslop-please-port/` | the Python/TS/JS port (Bor4brn), Rust, commit `acb918d` (reference for TS behaviour) |
| `deslop-spec/` | spec written from both: `README`, `01`-`08` spec, `09` plan |
| `deslop/` | the implementation (git repo, branch `main`) |

## State: P0-P5 done; refinements (a)-(c), then P6

`git log --oneline` for the commits; one per phase, plus handoff updates.

- `npm test` = build with `tsc6`, then `node --test` over `build/test/**/*.test.js`.
  121 tests, all green, strict build clean. Source ~4,300 lines, tests ~2,700
  (without fixtures).
- `npm run lint` = deslop on its own source with `deslop.allow`. Keep it at
  exit 0: fix a new finding; allowlist one only if the user agrees.

| Phase | State | Gate |
|---|---|---|
| P0 scaffold, fixtures | done | |
| P1 model, graph, lints (spec 02-04) | done | all model-level cases of the original pass |
| P2 output, allowlist, CLI (spec 01) | done | golden pictures/JSON/SARIF/allowlist/args |
| P3 TS frontend I: projects, Program, module tree, items, references | done | `ts_module_cycle` (5), `ts_tangle` (6), `ts_small_types`, `js_module_cycle`, layout padding |
| P4 TS frontend II: access, scalars/data, wrappers | done | `ts_field_leak` (10), `ts_shallow` (4), `ts_clean` exit 0, both inline cases, `js_field_leak` (3), monorepo TS part |
| P5 real-repo review (replaces the port comparison, decision 6) | done | 5 repos run; every finding classified; no bugs of ours found |
| **P5b** rule refinements (a)-(c), approved Nov 30 | **next** | each with a test; the 3 P5 misfires gone; README differences |
| P6 monorepos, edge cases, perf | | monorepo fixture (TS part); a timing on a big repo (first timings below) |
| P7 skill | | runs end to end on a sample repo from a clean install |

Every TS/JS expectation of the port's `tests/languages.rs` now passes by key
(`test/e2e/structure.test.ts`, `test/e2e/fields.test.ts`). That is the
parity gate; the port itself is not run (decision 6).

## P5 results (Nov 30)

The port is not built (decision 6); instead the findings on real code were
read one by one. Repos cloned with `git clone --depth 1` on the VM outside
`mnt/` (`$HOME/p5`, gone with the session), run with
`node <deslop>/build/src/cli/main.js` from each directory, no
`node_modules` unless noted. `scripts/inspect.mjs` (stats, references at
lines, wrappers, samples of field references) and `scripts/import-cycles.mjs`
(a rough file-level import SCC, to look for missed cycles) are what the
review used.

| Repo (commit) | Shape | Run from | Lines | Time | Findings |
|---|---|---|---|---|---|
| sindresorhus/ky (`3541888`) | small TS library | root | 4.9k | 0.9 s | 2 module-cycle, 1 tangle, 1 shallow |
| ReactiveX/rxjs (`60d632c`) | TS library (v9 beta, flat `src/`) | `packages/rxjs` | 108k | 3.8 s | 5 wide-dir, 4 long-file |
| fastify/fastify (`a319fa2`) | plain JS (CommonJS) + `.d.ts` | root | 77k | 4.2 s | 1 field-leak, 4 wide-dir, 5 long-file |
| immich-app/immich (`c25610f`) | NestJS service | `server` | 128k | 4.8 s (14.9 s with deps) | 3 cycle, 3 tangle, 7 leak, 3 shallow, 11 wide, 3 long |
| excalidraw/excalidraw (`a0d99e7`) | React app, monorepo (12 projects) | root | ~150k | 11.0 s | 9 cycle, 4 tangle, 15 leak, 4 shallow, 9 wide, 9 long |

103 findings, classified:

- **module-cycle 14, tangle 8: all real.** Each checked against the
  imports (`scripts/import-cycles.mjs` agrees on ky; rxjs `src/` and
  fastify `lib/` have no import cycles, and deslop reports none). Many
  ties are type-only (`import type`), as the original counts them.
- **field-leak 23: 20 real by the rules** (public fields reached into,
  `getX()` accessors handing out mutable arrays/Maps, setters such as
  `setAuthFn`, reaching through a field into a member that is no item).
  fastify's `ContentType::#parameters` (a `get parameters()` handing out its
  Map) is found only because `#private` names are names (P4 diff 1): a good
  finding. **3 misfire on deliberate rules** (port parity, so not changed;
  see the open question):
  - A property holding a function that is not written as one is a Field:
    immich `watchDir = watch`, excalidraw
    `pasteFromClipboard = withBatchedUpdates(async () => ..)`. Calling it
    from outside is a leak. The port's `holds_function` reads only `=>` and
    `function` after `=`, so it misfires the same way.
  - Members of `Readonly<{ .. }>` (any type literal inside a type argument)
    are no items, so `get().shift` reaches into a non-item: 2 of the 3 places
    of excalidraw's `AppModifiers::held` (the third, kept in a name, is a
    leak anyway).
- **shallow-module 8: real by the rule** (repositories, DTO, hooks and
  dropdown directories that show most of what they write).
- **wide-directory 29, long-file 21: real by the rules.** 12 of the long
  files and several wide directories are tests; the original counts test
  code on purpose.

Also seen, all port parity:

- `if (q.items)`, `!q.items`, comparisons: a non-scalar field tested for
  truth is a Use, so a leak (the port's tokens took `if (` as lending whole,
  which only helps plain data).
- `q.items[i]` is a Write (spec: indexing writes), so reading by index is a
  leak.
- Names that do not resolve vanish from wrapper bodies, as they do from
  SCIP: without `node_modules`, `resume(n) { return this.getQueue(n).resume() }`
  is a forwarder (immich: 86 forwarders without deps, 60 with). With deps
  installed only two shallow counts moved; the findings were the same.
  The skill (P7) should say so, or install deps first.
- `new Sub()` of a class without its own constructor references the base
  class's constructor (immich `BaseHWConfig::<constructor>` in a tangle
  note). True to what runs; whether scip-typescript does it is unverified.

Missed findings: none seen (rxjs is mostly `#private`, free functions and
records; fastify's `lib/` is acyclic; `module.exports.x = ..` expandos and
object-literal members, e.g. fastify's `symbols.js`, are no items, by spec).

Fixed during P5: wide-directory and shallow-module locations for TS/JS
(user's call, Nov 30): a directory's `index.ts` (any `index.{ts,tsx,js,jsx,mts,cts,mjs,cjs}`)
is its declaring file as `mod.rs` is; a package's `src/index.ts` ranks with
`src/lib.rs` in `moduleLocation`. In README's differences.

Timings for P6: whole excalidraw monorepo 11 s (its biggest package, 96k
lines, 3.8 s); immich server 4.8 s, 14.9 s once its 1,015 packages are
installed (types from deps make the checker do more).

## Next: rule refinements (approved by the user, Nov 30)

The three false alarms P5 found come from rules copied from the port. The
user approved changing all three (decision 7). Each is a diff from the port:
add a test (a `written()` project in `test/frontend/`, or a case in
`access.test.ts`), a line in README's differences, and re-run the P5 repos
if they are still around (they are not after the session: re-clone, see the
P5 table for commits) to see the misfires go and nothing new appear.

(a) **Whatever is initialized to a function is a Function** (the user's
rule: "if it is initialised to a function, it is a function"). Today
`holdsFunction()` (`items.ts`) only takes an arrow or function expression
written in place, so `watchDir = watch` and
`paste = withBatchedUpdates(async () => ..)` are Fields, and calling them
from outside is a field-leak. Replace it at all three places it is used
(class properties in `classMembers`, module-level consts, JS `this.x = ..`):
an initializer whose checker type has call signatures -> Function,
annotated or not (the port also looks past `p: T =` to the value). Not
enough: construct signatures only (a class value stays a Field/Constant),
`any` (an unresolved import: stays as it is, see P5's note on deps).
Unchanged: a property with no initializer and a function **type**
(`onChange?: (v) => void`) stays a Field, a slot others fill (spec 8.6).
`collectItems` already has `compiled`; add the question to `Compiled`
(`compiler.ts` is the only `ts` importer). Effects to check: such a
Function has no body for `wrappers.ts` (`definitionOf` returns undefined
for anything but an arrow or function expression: fine, it is no wrapper),
it becomes a holder of the references in its initializer, `takesSelf`
unless `static`, and shallow-module counts it as a working function
(`const Comp = memo(() => ..)` and `forwardRef(..)` components become
Functions, as they should). Existing tests that pin kinds
(`test/frontend/model.test.ts`) may move: check each move is this rule.

(b) **A field only tested or compared is read.** `after()` in `access.ts`
returns Use for everything but writes, so `if (q.items)`, `!q.items`,
`q.items ? a : b`, `q.items === x`, `q.items == null` are leaks when the
field is no scalar. Make them Read: the value (past `!`/`?.`/parentheses)
is the condition of `if`/`while`/`do`/`for`/`?:`, the operand of `!`,
`typeof`, either side of `===`, `!==`, `==`, `!=`, `<`, `>`, `<=`, `>=`,
or the left of `instanceof`; and the left of `&&`/`||`/`??` only when that
whole expression is itself in one of those places (`q.items || []` hands the
value on: still a Use). It applies to what a call gives too
(`if (q.getItems())`), since `judge` runs `after()` past a call.

(c) **`Readonly<{ .. }>` in an alias has the alias's fields.** In
`items.ts`'s `TypeAliasDeclaration` branch only a direct `TypeLiteralNode`
gives members. Also take `type X = Readonly<{ .. }>`: a `TypeReference`
named `Readonly` with one type-literal argument, checked to be the lib's
(`Compiled` can tell: its declaration is in a default lib file). Members
are named as the direct case's (`X::shift`, prefix `typeLiteral:`), with
`deeper()`. `types.ts` then sees `shift: boolean` as a scalar, so
`get().shift` copies. Only `Readonly` was approved (not `Partial`,
`Required`, intersections).

## How P3 works

- Detection (8.2): one walk from the start, `package.json` (or
  `tsconfig.json` outside one) starts a project, nested packages are their
  own; Python and Rust manifests are ignored. `--language` with no such
  project makes the start a loose project.
- Program (8.4): the project's `tsconfig.json` (plus `noEmit`), else the
  detected files with `allowJs, checkJs: false, noEmit, jsx: preserve`.
  Nothing is written into the project. Files the tsconfig leaves out are not
  read; all left out is an error.
- Modules (8.5): the project is the model's root node, a Package
  (`Tree.rootIsPackage`); module path = path without extension, last `index`,
  leading `src`, first segment equal to the package name.
- Items (8.6): one AST walk per file (files sorted by path), only where SCIP
  would give a global symbol: module-level declarations, members of named
  classes/interfaces/enums, members of an alias's direct type literal.
  Nothing inside function bodies, object literals, namespaces, class
  expressions. Keyed like SCIP symbols (`<path>/Queue#push().`): overloads
  are one item, a getter and a setter two (`Queue::<get>head`,
  `Queue::<set>head`), cross-file merges separate. In JS, `this.x = ..` in a
  class declares the field `x` (decision 2). `Items.declarations(item)` has
  every declaring node, parts too; `Items.definitions(item)` only those that
  declare it whole (2+ = overloads, "defined more than once").
- References (8.7): every `Identifier`/`PrivateIdentifier`/string literal
  the checker resolves (aliases followed) to a declaration that `Items.of()`
  knows. Declarations are mapped by **node**, not by symbol (the checker
  hands out transient symbols, e.g. for accessors read through a union).
  Object-literal keys, JSX attributes and `const { items } = q` name the
  contextual type's property; `new X()` names `X` and its constructor;
  assignment picks the setter, anything else the getter. Imports,
  `export .. from`, `export { .. }` and `const x = require(..)` are skipped.
  `collectReferences` also returns each reference's name node (`names`).
- Holders are structural: the innermost Function/Type declaration around the
  name (its node range).
- `test/frontend/model.test.ts` pins the items and references of two sample
  projects line by line: the quickest way to see what the frontend makes.

## How P4 works

- `access.ts` (8.8): `judge(name, call)` on the AST gives Read/Write/Use,
  the member reached into next, and `whole`. A function reference followed
  by a call is judged after the call. `Accesses.reads()` is the port's
  `reads()` (depth < 8, first reference at the member's name).
- `types.ts` (8.8): scalar and plain-data fields from annotations and
  literal first values, as the port's text rules read them (not the
  checker's inferred types: `x = f()` is no scalar, as in the port).
  `this.limit = limit` follows to the parameter's annotation.
- `forwarders.ts`: the port's `forwarders.rs` (spec 05.8), language-free.
- `wrappers.ts` (8.9): for each Function item defined once, the names after
  its own (signature and body) classified with the reference walk's items
  first, then `Compiled.meaningAt()` (parameter, local, type, outside
  function or value); a method gets the implicit `this`. Bodies are judged
  by **tokens** from `ts.createScanner` (`computes`, `callsOnlyNames`), so a
  body that looks the same is judged as the port judged it.
- `build.ts`: field references' `copies = reads(ref, [field])`; then a call
  of a forwarder chain ending in an accessor with `toRead` and lent fields
  gets `copies = reads(ref, lent)`.
- `test/frontend/fields.test.ts` pins field judgements and wrappers on two
  sample projects; `access.test.ts` and `forwarders.test.ts` unit-test the
  rest.

## Where P3 and P4 may differ from the port (P5 looked; see "P5 results")

P3:

- `new X()`: we reference the class and its constructor; the port's
  `ts_shallow` count proves the constructor, the class is unverified.
- One reference per (name, item); scip-typescript may emit one per
  declaration (overloads).
- Holders use node ranges for every function and type; the port has SCIP's
  enclosing ranges plus a text heuristic for getters and arrow properties.
- `const x = require(..)` makes no Constant item (the port's scip symbol
  probably does; nothing references it either way).
- CommonJS `module.exports = { X }` is followed to `X`.
- String-literal names that resolve (`r["id"]`) are references (Read).

P4 (each chosen on purpose; all confirmed by the user after P5, decision 8,
and listed in README's differences):

- `#private` names are names in bodies: `get items() { return this.#items }`
  is an accessor, `this.#inner.push(x)` can forward. The port's tokens read
  `#` as an operator.
- Type parameters are types in a function's names (the port's SCIP `[T]`
  symbols count as parameters and values), so a generic signature can forward.
- Parameters of a function type in a signature are part of a type (the port
  likely saw locals, which end the signature).
- Body-less functions (interface and abstract methods, overload-free
  `declare`s) are forwarder targets with their parameter count; in the port
  only if SCIP gave them an enclosing range (unverified).
- Every function-valued declaration has a body: `const f = (x) => g(x)` and
  arrow properties can be wrappers (the port's `extent()` needed a `{` for
  consts; arrow properties depend on SCIP's ranges).
- `q.f<T>(x)` and `q.f?.(x)` are calls when judging what follows them (the
  port saw `<` / `?.` after the name and judged a field).
- `const { items }: Q = q` (annotated) is a Use; the port needed `} =`.
  Patterns in parameters and `for .. of` stay Read, as in the port.
- Literal types `true`, `false`, `-1` are scalars in annotations (the port's
  token list lacked `true`, and `-` is an operator there).
- `whole` is a call or `new` argument, a spread, `for .. of/in`, or the right
  of `in` (spec 8.12); the port's tokens also took `if (q.items)`,
  `return (q.items)` (any word before `(`) and `[...q.items!]`.
- Names outside the project are told apart by symbol flags and position: in
  a type position a type; in value positions a function or method is a
  function, a class/enum/namespace a type, anything else a value. SCIP's
  descriptors may differ for merged globals such as `Promise`.

A P3 test changed with P4: in `structure.test.ts`'s monorepo case,
`function x() { return y(); }` is now a forwarder (as in the port), so the
functions compute `+ 1` to keep their tangle.

## Code map (`deslop/src/`)

| File | Role |
|---|---|
| `model/model.ts`, `model/tree.ts` | the model contract (spec 02). Ids are array indexes |
| `graph/graph.ts`, `graph/components.ts` | things, uses through wrappers, tangles; iterative Tarjan |
| `lints/*.ts` | the six lints + `shared.ts` (HELD_IN_MIND=7, listed, counted, Tie, circleReport...) |
| `lints/check.ts` | `check(model, scope)`, `sortDiagnostics`, `resolveNode` |
| `output/` | `text.ts`, `picture.ts`, `paint.ts`, `json.ts` (sorted keys), `sarif.ts` |
| `allow/allow.ts` | allowlist |
| `cli/args.ts`, `cli/run.ts`, `cli/main.ts` | args, run flow (merges projects, scope per project), bin entry |
| `frontend/project.ts` | the seam: `Language`, `Project { language, describe(), model() }`, `Loader` |
| `frontend/ts/detect.ts` | 8.2: projects, skips, generated files, loose project, errors |
| `frontend/ts/compiler.ts` | the only importer of `@typescript/typescript6`; exports `ts`; `Compiled` = Program + every checker question (`declarationsAt`, `shorthandValue`, `propertiesNamed`, `constructorCalled`, `meaningAt`) |
| `frontend/ts/modules.ts` | 8.5: `packageName`, `modulePath`, `lineCount` (Rust's `lines()`) |
| `frontend/ts/items.ts` | 8.6: `Items` (`of`, `holderAt`, `name`, `kind`, `declarations`, `definitions`, `finish()` sets `takesSelf` and hands the items over), `collectItems` |
| `frontend/ts/references.ts` | 8.7: `collectReferences` (references + name nodes), `isAssigned`, `isDefinition` |
| `frontend/ts/access.ts` | 8.8: `judge`, `Accesses.reads` |
| `frontend/ts/types.ts` | 8.8: `fieldTypes` (scalar, data) |
| `frontend/ts/forwarders.ts` | 05.8: `Definitions`, `Name`, `Forwarding` |
| `frontend/ts/wrappers.ts` | 8.9: `findWrappers` (forwarders with implicit `this`, accessors, no loops) |
| `frontend/ts/tests.ts` | test file/module names |
| `frontend/ts/build.ts`, `load.ts` | the model of one project (copies, wrappers, lent reads); the `Loader` wired into `cli/main.ts` |
| `tool.ts` | `TOOL='deslop'`, `VERSION`, `ToolError` (exit 2) |
| `order.ts`, `paths.ts` | sort helpers, `withSlashes` |

Tests:

- `test/unit/*`: model-level cases (spec 07), with `test/support/sample.ts`
  (the original's `Sample` builder). 15 files: one more makes `test/unit/`
  a wide directory in the self-lint.
- `test/frontend/*`: detection, module names, items and references, field
  access, wrappers, forwarder rules.
- `test/e2e/*`: fixtures; `structure.test.ts` (P3 gate), `fields.test.ts`
  (P4 gate, plus the monorepo's TS part).
- `test/support/fixtures.ts`: `project(family, variant?)` copies
  `test/fixtures/<family>` plus the overlay `test/variants/<family>/<variant>`
  into a temp dir. `test/support/runs.ts`: `deslop(dir, words)`,
  `keys(dir, flags)` (via `--update-allow`, as the port's tests do),
  `written(test, files)`, `write(root, path, text)`.
- `scripts/inspect.mjs`, `scripts/import-cycles.mjs`: review helpers (see
  "P5 results"); not built, not linted (the tsconfig includes `src`, `test`).
- Fixtures copied from the port: `ts_clean ts_field_leak ts_module_cycle
  ts_shallow ts_small_types ts_tangle js_field_leak js_module_cycle monorepo`
  (+ variants, MIT, see NOTICE).

## Conventions

- ESM, `module: nodenext`: relative imports end in `.js`.
- `tsconfig.json` sets `types: ["node"]` explicitly (TS 6 defaults `types` to `[]`).
- Lines within 120 columns (one old exception in `test/unit/shallow.test.ts`);
  comments explain why, in the original's plain style.
- Ordering: anything that reaches output is sorted; use `compareStrings`,
  `sortedNumbers`, `compareLists` from `order.ts`. Item-id order matters in
  tie notes and field-leak `kept`/`also known outside` lists (spec 04
  "Ordering notes"), so items are made in a fixed order: files sorted by
  path, then declarations in source order, each after its parent.
- Only public TS API: e.g. `ts.isAssignmentOperator` exists at runtime but
  not in the types; compare with `FirstAssignment..LastAssignment`.
- Commit messages end with the two attribution lines from the system
  reminder (Co-Authored-By / Claude-Session). Author: `Denys Berzoy
  <dberzoy@gmail.com>`, set in the repo's own `.git/config` (all earlier
  commits were rewritten to it on Nov 30; there is no remote).

## Dependencies

- Runtime: `@typescript/typescript6` **6.0.2, pinned** (Microsoft; a wrapper
  around `typescript` 6.0.3, locked). TS 7.0 (Go) ships no JS API, so
  **never load the project's own `typescript`**. Import it as
  `import ts from '@typescript/typescript6'`, only in
  `src/frontend/ts/compiler.ts`, so TS 7.1's new API is a one-module migration.
- Dev: `@types/node` 22.20.7 (types only).
- Node 22 (the user's VM has v22.23.5, npm 10.9.9; registry reachable).

## Decisions the user confirmed

1. One model per package (port parity); keep the builder able to take several
   packages for a later `--workspace` mode.
2. Port parity first, then fix its quirks one by one as tested diffs.
   Exception, accepted up front: plain-JS fields that only a constructor's
   `this.items = []` declares **are** seen (the port misses them), so the
   `js_field_leak/constructor` variant reports where the port reports nothing.
3. The skill installs its one dependency on first run (`npm ci`), no vendored `node_modules`.
4. Output differences from the original are deliberate and listed in
   `deslop/README.md` (tool name `deslop`, SARIF fingerprint `deslop/v1`,
   "no such package or module", `FORCE_COLOR`, the TS-only "nothing found"
   and "compiler read none" messages).
5. `deslop.allow` holds `shallow-module deslop::model` on purpose: the model
   is the shared vocabulary (spec 02), and the original passes only because
   its Rust builder lives inside `model`. Don't move the frontend into
   `model` to hide it, and don't trim `Tree` just for the lint.
6. No Rust, anywhere (Nov 30): the port is not built or run. Parity is the
   port's own TS/JS test expectations, which all pass; P5 is a review of
   findings on real repos. The product needs only Node and
   `@typescript/typescript6`; never add Rust, the port or `scip-typescript`
   to it.
7. Rule refinements (a), (b), (c) from P5 (Nov 30): approved, see "Next:
   rule refinements". Deliberate diffs from the port. (a) covers consts and
   JS `this.x = ..` too: initialized to a function is a function.
8. P4's deliberate diffs (Nov 30): all confirmed, as none misfired in P5.

## Open questions for the user

None.

## Watch-outs

- JS strings are UTF-16, as TS positions are: no column conversion needed.
- `File.lines` is Rust's `str::lines().count()` (`lineCount`); `Reference.line`
  is 1-based; model paths are relative to where the run started (project
  prefix + path) and `/`-separated.
- The compiler gets the project root through `realpathSync` (macOS `/var` ->
  `/private/var`); model paths stay relative.
- Stale files in `build/` from moved or deleted tests still run under
  `node --test`: `rm -rf build` after moving tests.
- To see what the frontend makes of some code, write a project with
  `written()` and print `model.items` / `model.references` / `model.wrappers`
  (as `test/frontend/model.test.ts` and `fields.test.ts` do); `$HOME/scratch`
  on the VM does not survive the session.
- A process left running by `device_bash` (`nohup .. &`) dies when the
  call returns: run long steps (an `npm install` of a big repo) in the
  foreground with `timeout_ms` up to 180000.
- The self-lint runs the new code on itself: a public array that another
  module indexes is a field-leak (P4 made `Items` keep its arrays behind
  methods for that reason).
