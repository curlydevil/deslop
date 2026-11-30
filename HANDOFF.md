# deslop - handoff

Context for the next agent. Read this first, then
`deslop-spec/09-implementation-plan.md` (the plan) and
`deslop-spec/08-typescript-frontend.md` sections 8.8-8.9 (what P4 builds).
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
   105 tests green, `deslop: ok`.
4. Do P4 (below). Then update this file, README's status table, and commit.

## Where things are (`/Users/denys/Documents/code/cowork/`)

| Path | What |
|---|---|
| `deslop-please/` | the original, Rust, commit `b50155f` (read-only reference) |
| `deslop-please-port/` | the Python/TS/JS port (Bor4brn), Rust, commit `acb918d` (reference for TS behaviour) |
| `deslop-spec/` | spec written from both: `README`, `01`-`08` spec, `09` plan |
| `deslop/` | the implementation (git repo, branch `main`) |

## State: P0-P3 done, P4 next

```
50d74b9 Lint deslop with itself: npm run lint, deslop.allow
1f6c2fe P3: TypeScript frontend I - projects, modules, items, references
d52f54e Handoff notes for the next session (P3 onward)
217928c P2: text, JSON and SARIF output, allowlist, command line
6615ce5 P1: model, graph and the six lints, with the original's model-level tests
70ce47b P0: scaffold, dependencies, port fixtures, fixture helper
```

(`git log` for anything newer, such as this file's own update.)

- `npm test` = build with `tsc6`, then `node --test` over `build/test/**/*.test.js`.
  105 tests, all green, strict build clean. Source ~3,200 lines, tests ~2,200.
- `npm run lint` = deslop on its own source with `deslop.allow`. Keep it at
  exit 0: fix a new finding; allowlist one only if the user agrees.

| Phase | State | Gate |
|---|---|---|
| P0 scaffold, fixtures | done | |
| P1 model, graph, lints (spec 02-04) | done | all model-level cases of the original pass |
| P2 output, allowlist, CLI (spec 01) | done | golden pictures/JSON/SARIF/allowlist/args |
| P3 TS frontend I: projects, Program, module tree, items, references | done | `ts_module_cycle` (5 variants), `ts_tangle` (6), `ts_small_types`, `js_module_cycle`, layout padding (layout keys only) |
| **P4** TS frontend II: access, scalars/data, wrappers | **next** | `ts_field_leak` (10), `ts_shallow` (4), `ts_clean`, inline cases, `js_field_leak` |
| P5 parity harness vs the port | | zero key diffs on fixtures; real-repo diffs classified |
| P6 monorepos, edge cases, perf | | monorepo fixture (TS part); a timing on a big repo |
| P7 skill | | runs end to end on a sample repo from a clean install |

## P4 in practice

Add `src/frontend/ts/access.ts` (8.8: Read/Write/Use, `whole`, the member
reached into next), `types.ts` (scalar / plain data, from annotations and
initializers as 8.8 says, or the checker's types as 8.12 says),
`wrappers.ts` (8.9: forwarders with an implicit `this`, accessors, lent
reads). Then set `Reference.copies` and `Model.wrappers` in `build.ts`.

Hooks already there:

- `Items.declarations[item]`: every declaring node, in walk order, including
  the deeper type-literal parts of an alias member and JS `this.x = ..`
  assignments (the port reads all definitions for `scalar`/`data`).
- `Items.holderAt(node)` / the holder stack in `references.ts` give each
  reference's holder; `Items.of(node)` maps any declaration node to its item.
- References are made in `references.ts` `Walk.name()`. P4 needs the name
  node of each reference (keep a parallel array, or return it alongside) to
  judge access, `whole` and the member chain.
- A function with several declarations (overloads) gets no body for wrapper
  detection (port: "defined more than once").
- Forwarders must not loop (port's `reaches()` check before inserting).

The port's code to read for P4 (`deslop-please-port/`):

| What | Where |
|---|---|
| `reads`, `mark_lent_reads`, `scalar_fields`, `data_fields`, `declared`, `wrappers`, `accessor`, `forwardings` | `src/model/from_scip/mod.rs` ~639-920 |
| `access`, `lent_for_now`, `declared`, `holds_data`, `computes`, `calls_only_names`, `member_after` | `src/model/from_scip/text.rs` 267-860 |
| unit cases worth porting as tests (access, declared, holds_function, bodies) | `src/model/from_scip/text.rs` 1121-1350 |
| forwarder rules shared with Rust | `src/model/from_index/forwarders.rs` (spec 05.8) |

P4 gate, from the port's `tests/languages.rs` (tabulated in spec 8.13):

- `typescript_reports_what_rust_reports_for_the_same_code` (374-428):
  `ts_field_leak` message and `      kept: limit` in the picture, variants
  `getters`, `real`, `promise_getter`; `ts_shallow` + `deep`; `ts_clean` exit 0.
- `every_rust_restructuring_reports_the_same_in_python_and_typescript`
  (644-775): the 9 `ts_field_leak` variants' keys, `ts_shallow` `padded` and
  `free_functions` still shallow.
- `a_callback_slot_is_a_field_and_a_destructured_field_is_taken_whole_in_typescript`
  (209-269): the two inline projects (nine callback props -> nothing;
  `const { items } = queue; items.set(..)` -> `field-leak app::queue::Queue::items`).
- `javascript_is_indexed_without_a_tsconfig_and_nothing_is_written_into_it`
  (430-458): `js_field_leak` base and `real`. **`constructor` differs on
  purpose** (decision 2): expect the leak where the port expects nothing.
- Then drop the layout-only filter in `test/e2e/structure.test.ts` (ts_clean
  has nothing else to report once copies work).

Already matching before P4 (check they still do): `ts_shallow` base ("shows
10 of its 15 functions"), the `ts_field_leak` base message, and the
monorepo's `field-leak web::lib::cart::Cart::lines` at
`frontend/src/app/page.tsx:7:1`. Today `ts_clean` and the monorepo also
report `Cart::currency`, a scalar read that P4's `copies` removes.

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
  class declares the field `x` (decision 2).
- References (8.7): every `Identifier`/`PrivateIdentifier`/string literal
  the checker resolves (aliases followed) to a declaration that `Items.of()`
  knows. Declarations are mapped by **node**, not by symbol (the checker
  hands out transient symbols, e.g. for accessors read through a union).
  Object-literal keys, JSX attributes and `const { items } = q` name the
  contextual type's property; `new X()` names `X` and its constructor;
  assignment picks the setter, anything else the getter. Imports,
  `export .. from`, `export { .. }` and `const x = require(..)` are skipped.
- Holders are structural: the innermost Function/Type declaration around the
  name (its node range).
- `test/frontend/model.test.ts` pins the items and references of two sample
  projects line by line: the quickest way to see what the frontend makes.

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
| `frontend/ts/compiler.ts` | the only importer of `@typescript/typescript6`; exports `ts`; `Compiled` = Program + every checker question (`declarationsAt`, `shorthandValue`, `propertiesNamed`, `constructorCalled`) |
| `frontend/ts/modules.ts` | 8.5: `packageName`, `modulePath`, `lineCount` (Rust's `lines()`) |
| `frontend/ts/items.ts` | 8.6: `Items` (`of`, `holderAt`, `name`, `kind`, `declarations`, `finish()` sets `takesSelf` and hands the items over), `collectItems` |
| `frontend/ts/references.ts` | 8.7: `collectReferences`, `isAssigned` |
| `frontend/ts/tests.ts` | test file/module names |
| `frontend/ts/build.ts`, `load.ts` | the model of one project; the `Loader` wired into `cli/main.ts` |
| `tool.ts` | `TOOL='deslop'`, `VERSION`, `ToolError` (exit 2) |
| `order.ts`, `paths.ts` | sort helpers, `withSlashes` |

Tests:

- `test/unit/*`: model-level cases (spec 07), with `test/support/sample.ts`
  (the original's `Sample` builder).
- `test/frontend/*`: detection, module names, items and references.
- `test/e2e/*`: fixtures; `structure.test.ts` is the P3 gate (add P4's next
  to it, e.g. `fields.test.ts`).
- `test/support/fixtures.ts`: `project(family, variant?)` copies
  `test/fixtures/<family>` plus the overlay `test/variants/<family>/<variant>`
  into a temp dir. `test/support/runs.ts`: `deslop(dir, words)`,
  `keys(dir, flags)` (via `--update-allow`, as the port's tests do),
  `written(test, files)`, `write(root, path, text)`.
- Fixtures copied from the port: `ts_clean ts_field_leak ts_module_cycle
  ts_shallow ts_small_types ts_tangle js_field_leak js_module_cycle monorepo`
  (+ variants, MIT, see NOTICE).

## Conventions

- ESM, `module: nodenext`: relative imports end in `.js`.
- `tsconfig.json` sets `types: ["node"]` explicitly (TS 6 defaults `types` to `[]`).
- Lines within 120 columns; comments explain why, in the original's plain style.
- Ordering: anything that reaches output is sorted; use `compareStrings`,
  `sortedNumbers`, `compareLists` from `order.ts`. Item-id order matters in
  tie notes and field-leak `kept`/`also known outside` lists (spec 04
  "Ordering notes"), so items are made in a fixed order: files sorted by
  path, then declarations in source order, each after its parent.
- Commit messages end with the two attribution lines from the system
  reminder (Co-Authored-By / Claude-Session). Author so far:
  `Denys <denys@localhost>` (pass it with `git -c user.name=.. -c user.email=..`).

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

## Open questions for the user

- **Git identity**: the VM has none; commits so far are `Denys <denys@localhost>`.
  Ask for the real name/email and amend.
- **wide-directory location in TS**: it looks for Rust's
  `mod.rs`/`lib.rs`/`main.rs`/`<dir>.rs` (the port kept that), so TS reports
  get no location (`moduleLocation` still finds a module's file, first by
  path). Proposed: use `index.ts` (and `.tsx/.js/...`) as the declaring file,
  and `src/index.ts` as a package's primary file. Ask, or do it and note the diff.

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
  `written()` and print `model.items` / `model.references` (as
  `test/frontend/model.test.ts` does); `$HOME/scratch` on the VM does not
  survive the session.
