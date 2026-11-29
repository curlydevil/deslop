# deslop - handoff

Context for the next agent picking up this work. Read this first, then
`deslop-spec/09-implementation-plan.md` (the plan) and `deslop-spec/08-typescript-frontend.md`
(what P3-P4 build). Put this file at `cowork/deslop/HANDOFF.md`.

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

## State: P0-P2 done, P3 next

Commits in `deslop/`:

```
217928c P2: text, JSON and SARIF output, allowlist, command line
6615ce5 P1: model, graph and the six lints, with the original's model-level tests
70ce47b P0: scaffold, dependencies, port fixtures, fixture helper
```

`npm test` = build with `tsc6`, then `node --test` over `build/test/**/*.test.js`.
85 tests, all green, strict build clean. Source ~2,200 lines.

| Phase | State | Gate |
|---|---|---|
| P0 scaffold, fixtures | done | |
| P1 model, graph, lints (spec 02-04) | done | all model-level cases of the original pass |
| P2 output, allowlist, CLI (spec 01) | done | golden pictures/JSON/SARIF/allowlist/args |
| **P3** TS frontend I: projects, Program, module tree, items, references | **next** | `ts_module_cycle` (5 variants), `ts_tangle` (6), `ts_small_types`, `js_module_cycle`, layout padding |
| P4 TS frontend II: access, scalars/data, getters/setters, wrappers | | `ts_field_leak` (10), `ts_shallow` (4), `ts_clean`, inline cases, `js_field_leak` |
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
| `frontend/project.ts` | **the seam for P3**: `Language`, `Project { language, describe(), model() }`, `Loader = (start, language?) => Project[]` |
| `tool.ts` | `TOOL='deslop'`, `VERSION`, `ToolError` (exit 2) |
| `order.ts`, `paths.ts` | sort helpers, `withSlashes` |

`cli/main.ts` currently has a placeholder loader that throws
`the TypeScript frontend is not built yet`. P3 replaces it with the real one.

Tests: `test/unit/*` (model-level, with `test/support/sample.ts` = the
original's `Sample` builder), `test/e2e/*` (fixtures), `test/support/fixtures.ts`
= `project(family, variant?)` copies `test/fixtures/<family>` plus the overlay
`test/variants/<family>/<variant>` into a temp dir and returns its path.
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
  `mod.rs`/`lib.rs`/`main.rs`/`<dir>.rs` (the port kept that, so TS reports get
  no location). Proposed: use `index.ts` (and `.tsx/.js/...`) as the declaring
  file, and `src/index.ts` as a package's primary file. Not yet answered: ask,
  or do it and note the diff.

## P3 in practice

Build `src/frontend/ts/` per spec 09's layout: `detect.ts`, `compiler.ts`,
`modules.ts`, `items.ts`, `references.ts`, `tests.ts` (P4 adds `access.ts`,
`types.ts`, `wrappers.ts`). The exact rules are in spec 08:

- 8.2 project detection (manifests, skip list, generated files, `has_sources`, TS vs JS);
- 8.3 several projects (path prefix from the start dir, "checking" lines; run.ts already does the merging);
- 8.4/8.12 Program: project's `tsconfig.json`, else `createProgram(files, {allowJs, noEmit, jsx: preserve})`;
- 8.5 module tree: strip extension, drop last `index`, drop leading `src`, drop a first segment equal to the package name; package name from `package.json` `name` (whitespace -> `-`);
- 8.6 items table (kinds, parents, parameter properties, function-valued properties, type-literal members of aliases, `takesSelf`, test-file rules);
- 8.7 references (skip import/export-from/`require` declarations; getter vs setter).

In P3, wrappers stay empty and `copies` false (P4 fills them).

Expected keys come from the port's `deslop-please-port/tests/languages.rs`
(around lines 374-460 and 644-815) and are tabulated in spec 8.13. Our CLI
prints `deslop: ok`, not `deslop-please: ok`.

Watch-outs:

- JS strings are UTF-16, as TS positions are: no column conversion needed.
- `File.lines` must equal Rust's `str::lines().count()`: split on `\n`, a
  trailing newline adds no line, empty file = 0.
- `Reference.line` is 1-based; paths in the model are relative to where the
  run started (prefix the project's path) and `/`-separated.
- Overloads and declaration merging give one symbol several declarations:
  the port treats a function "defined more than once" as having no body.

## Environment notes

- Work in the user's folder through the desktop bridge's shell
  (`device_bash`, folder mounted at `$HOME/mnt/cowork`). If the bridge tools
  are missing, the desktop app is closed or offline: ask the user to open it.
- git in the mounted folder needs delete permission (it removes its own lock
  files); request it once with `device_request_delete_permission` on the
  `cowork` folder before committing.
