# deslop - handoff

Context for the next agent picking up this work. Read this first, then
`deslop-spec/09-implementation-plan.md` (the plan) and `deslop-spec/08-typescript-frontend.md`
(what P4 builds, sections 8.8-8.9). This file lives at `cowork/deslop/HANDOFF.md`.

## What this is

A Node/TypeScript reimplementation of the architectural linter
[deslop-please](https://github.com/deterministic-machines/deslop-please)
(six lints: module-cycle, tangle, field-leak, shallow-module, wide-directory,
long-file; "deep modules, narrow interfaces") for TS/JS projects, built on the
TypeScript compiler API instead of SCIP. Goal: later package it as a Claude
skill. The user (Denys) codes in JS/TS, wants short answers, and plain `-`
instead of typographic dashes.

## Where things are (`/Users/denys/Documents/code/cowork/`)

| Path | What |
|---|---|
| `deslop-please/` | the original, Rust, commit `b50155f` (read-only reference) |
| `deslop-please-port/` | the Python/TS/JS port (Bor4brn), Rust, commit `acb918d` (reference for TS behaviour) |
| `deslop-spec/` | spec written from both: `README`, `01`-`08` spec, `09` plan |
| `deslop/` | the implementation (git repo, branch `main`) |

## State: P0-P3 done, P4 next

Commits in `deslop/`:

```
HEAD    P3: TypeScript frontend I - projects, modules, items, references
d52f54e Handoff notes for the next session (P3 onward)
217928c P2: text, JSON and SARIF output, allowlist, command line
6615ce5 P1: model, graph and the six lints, with the original's model-level tests
70ce47b P0: scaffold, dependencies, port fixtures, fixture helper
```

`npm test` = build with `tsc6`, then `node --test` over `build/test/**/*.test.js`.
`npm run lint` = deslop on its own source with `deslop.allow` (one entry,
`shallow-module deslop::model`, agreed with the user: the model is the shared
vocabulary; don't move the frontend into it to hide the report). Keep it at
exit 0: a new finding is fixed, not allowlisted, unless the user agrees.
105 tests, all green, strict build clean. Source ~3,000 lines.

| Phase | State | Gate |
|---|---|---|
| P0 scaffold, fixtures | done | |
| P1 model, graph, lints (spec 02-04) | done | all model-level cases of the original pass |
| P2 output, allowlist, CLI (spec 01) | done | golden pictures/JSON/SARIF/allowlist/args |
| P3 TS frontend I: projects, Program, module tree, items, references | done | `ts_module_cycle` (5 variants), `ts_tangle` (6), `ts_small_types`, `js_module_cycle`, layout padding (layout keys only) |
| **P4** TS frontend II: access, scalars/data, wrappers | **next** | `ts_field_leak` (10), `ts_shallow` (4), `ts_clean`, inline cases, `js_field_leak` |
| P5 parity harness vs the port | | |
| P6 monorepos, edge cases, perf | | |
| P7 skill | | |

## Code map (`deslop/src/`)

| File | Role |
|---|---|
| `model/model.ts`, `model/tree.ts` | the model contract (spec 02). Ids are array indexes |
| `graph/graph.ts`, `graph/components.ts` | things, uses through wrappers, tangles; iterative Tarjan |
| `lints/*.ts` | the six lints + `shared.ts` (HELD_IN_MIND=7, listed, counted, Tie, circleReport...) |
| `lints/check.ts` | `check(model, scope)`, `sortDiagnostics`, `resolveNode` |
| `output/` | `text.ts`, `picture.ts`, `paint.ts`, `json.ts` (sorted keys), `sarif.ts` |
| `allow/allow.ts` | allowlist |
| `cli/args.ts`, `cli/run.ts`, `cli/main.ts` | args, run flow, bin entry |
| `frontend/project.ts` | the seam: `Language`, `Project { language, describe(), model() }`, `Loader = (start, language?) => Project[]` |
| `frontend/ts/detect.ts` | 8.2: one walk, `package.json`/`tsconfig.json` projects, skips, generated files, loose project, errors |
| `frontend/ts/compiler.ts` | the only importer of `@typescript/typescript6`; exports `ts`; `Compiled` = Program + every checker question (`declarationsAt`, `shorthandValue`, `propertiesNamed`, `constructorCalled`) |
| `frontend/ts/modules.ts` | 8.5: `packageName`, `modulePath`, `lineCount` (Rust's `lines()`) |
| `frontend/ts/items.ts` | 8.6: `Items` table (keys like SCIP symbols, `of(node)`, `holderAt(node)`, `declarations[item]`, `finish()` sets `takesSelf`), `collectItems` |
| `frontend/ts/references.ts` | 8.7: `collectReferences`, `isAssigned` (getter vs setter) |
| `frontend/ts/tests.ts` | test file/module names |
| `frontend/ts/build.ts`, `load.ts` | the model of one project; the `Loader` wired into `cli/main.ts` |
| `tool.ts` | `TOOL='deslop'`, `VERSION`, `ToolError` (exit 2) |
| `order.ts`, `paths.ts` | sort helpers, `withSlashes` |

Tests: `test/unit/*` (model-level, with `test/support/sample.ts` = the
original's `Sample` builder), `test/frontend/*` (detection, module names, the
items and references of two sample projects, pinned line by line),
`test/e2e/*` (fixtures; `structure.test.ts` = the P3 gate),
`test/support/fixtures.ts` = `project(family, variant?)` copies
`test/fixtures/<family>` plus the overlay `test/variants/<family>/<variant>`
into a temp dir and returns its path; `test/support/runs.ts` = `deslop(dir,
words)`, `keys(dir, flags)` (via `--update-allow`, as the port's tests do),
`written(test, files)`.
Fixtures copied from the port: `ts_clean ts_field_leak ts_module_cycle ts_shallow
ts_small_types ts_tangle js_field_leak js_module_cycle monorepo` (+ variants, MIT, see NOTICE).

## Conventions

- ESM, `module: nodenext`: relative imports end in `.js`.
- `tsconfig.json` sets `types: ["node"]` explicitly (TS 6 defaults `types` to `[]`).
- Ordering: anything that reaches output is sorted; use `compareStrings`,
  `sortedNumbers`, `compareLists` from `order.ts`. Item-id order matters in
  tie notes and field-leak `kept`/`also known outside` lists (spec 04 "Ordering notes"),
  so **create items in a deterministic order** (files sorted by path, then
  declarations in source order).
- Comments explain why, in the original's plain style.
- Commit messages end with the two attribution lines from the system
  reminder (Co-Authored-By / Claude-Session).

## Dependencies

- Runtime: `@typescript/typescript6` **6.0.2, pinned** (Microsoft). TS 7.0 (Go)
  ships no JS API, `require("typescript")` there returns only version info, so
  **never load the project's own `typescript`**. The package's `main` is
  `./lib/typescript.js` (CommonJS); import it as
  `import ts from '@typescript/typescript6'`, and keep every compiler call in
  `src/frontend/ts/compiler.ts` so TS 7.1's new API is a one-module migration.
- Dev: `@types/node` 22.20.7 (types only).
- Node 22 (the user's VM has v22.23.5, npm 10.9.9; registry reachable).

## Decisions the user confirmed

1. One model per package (port parity); keep the builder able to take several
   packages for a later `--workspace` mode.
2. Port parity first, then fix its quirks one by one as tested diffs.
   Exception, accepted up front: plain-JS fields that only a constructor's
   `this.items = []` declares **are** seen (the port misses them), so the
   `js_field_leak/constructor` variant will report where the port reports nothing.
3. The skill installs its one dependency on first run (`npm ci`), no vendored `node_modules`.
4. Output differences from the original are deliberate and listed in `deslop/README.md`
   (tool name `deslop`, SARIF fingerprint `deslop/v1`, "no such package or module", `FORCE_COLOR`).

## Open questions for the user

- **Git identity**: the VM has none; commits so far are `Denys <denys@localhost>`.
  Ask for the real name/email and amend.
- **wide-directory location / moduleLocation in TS**: both look for Rust's
  `mod.rs`/`lib.rs`/`main.rs`/`<dir>.rs` (the port kept that). In practice
  `moduleLocation` still finds a TS module's file (rank 2, first by path), but
  `wide-directory` gets no location. Proposed: use `index.ts` (and
  `.tsx/.js/...`) as the declaring file, and `src/index.ts` as a package's
  primary file. Not yet answered: ask, or do it and note the diff.

## How P3 works (what P4 builds on)

- Items come from one AST walk per file (files sorted by path), only where
  SCIP would give a global symbol: module-level declarations, members of
  named classes/interfaces/enums, members of an alias's direct type literal.
  Nothing inside function bodies, object literals, namespaces, class
  expressions. Items are keyed like SCIP symbols (`<path>/Queue#push().`), so
  overloads are one item, a getter and a setter are two, cross-file merges
  are separate.
- References: every `Identifier`/`PrivateIdentifier`/string literal the
  checker resolves (aliases followed) to a declaration `Items.of()` knows;
  declarations are mapped by **node**, not by symbol (the checker hands out
  transient symbols, e.g. for accessor properties read through a union).
  Object-literal keys, JSX attributes and `const { items } = q` name the
  contextual type's property; `new X()` names `X` and its constructor.
- Holders are structural: the innermost Function/Type declaration around the
  name (node range), so arrow-valued properties and type aliases hold code.
- Wrappers are empty and `copies` is false everywhere. That is why `ts_clean`
  still reports `Cart::currency` (a scalar read) and the layout gate compares
  only `long-file`/`wide-directory` keys for now.

## P4 in practice

Add `access.ts` (8.8 Read/Write/Use, `whole`, member chain), `types.ts`
(scalar/plain data via the checker), `wrappers.ts` (8.9 forwarders with
implicit `this`, accessors, lent reads). Hooks already there:

- `Items.declarations[item]`: every declaring node, in walk order, including
  the deeper type-literal parts of an alias member and JS `this.x = ..`
  assignments (the port reads all definitions for `scalar`/`data`).
- References are built in `references.ts` `Walk.name()`; P4 needs the name
  node per reference (keep a parallel array) to judge access and `whole`.
- A function with several declarations (overloads) gets no body for wrapper
  detection (port: "defined more than once").
- Then drop the layout-only filter in `test/e2e/structure.test.ts` and
  change `js_field_leak/constructor` to expect the leak (decision 2).

Expected keys come from the port's `deslop-please-port/tests/languages.rs`
(around lines 374-460 and 644-815) and are tabulated in spec 8.13.
Already matching without P4 (check after P4 they still do): `ts_shallow`
base ("shows 10 of its 15 functions"), `ts_field_leak` base message, and the
monorepo's `field-leak web::lib::cart::Cart::lines` at
`frontend/src/app/page.tsx:7:1` (plus `Cart::currency`, a P4 copy).

## Where P3 may differ from the port (classify in P5)

- `new X()`: we reference the class and its constructor; the port's
  `ts_shallow` count proves the constructor, the class is unverified.
- One reference per (name, item); scip-typescript may emit one per
  declaration (overloads).
- Holders use node ranges for every function and type; the port has SCIP's
  enclosing ranges plus a text heuristic for getters and arrow properties.
- `const x = require(..)` makes no Constant item (the port's scip symbol
  probably does; nothing references it either way).
- CommonJS `module.exports = { X }` is followed to `X`.
- String-literal names that resolve (`r["id"]`) are references.
- Python and Rust manifests are ignored (TS/JS-only tool).

Watch-outs:

- JS strings are UTF-16, as TS positions are: no column conversion needed.
- `Reference.line` is 1-based; paths in the model are relative to where the
  run started (prefix the project's path) and `/`-separated.
- The compiler gets the project root through `realpathSync` (macOS `/var` ->
  `/private/var`), model paths stay relative.

## Environment notes

- Work in the user's folder through the desktop bridge's shell
  (`device_bash`, folder mounted at `$HOME/mnt/cowork`). If the bridge tools
  are missing, the desktop app is closed or offline: ask the user to open it.
- git in the mounted folder needs delete permission (it removes its own lock
  files, and `rm -rf build` needs it too); request it once per session with
  `device_request_delete_permission` on the `cowork` folder before committing.
- Stale files in `build/` from moved or deleted tests still run under
  `node --test`: `rm -rf build` after moving tests.
