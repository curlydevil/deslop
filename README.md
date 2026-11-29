# deslop

Architectural linter for TypeScript and JavaScript: **deep modules, narrow
interfaces**. A clean-room reimplementation of
[deslop-please](https://github.com/deterministic-machines/deslop-please)'s
lints, built on the TypeScript compiler API. Spec and plan: `../deslop-spec/`.

## Status

| Phase | What | State |
|---|---|---|
| P0 | scaffold, port fixtures, fixture helper | done |
| P1 | model, graph, the six lints (spec 02-04) | done |
| P2 | output, allowlist, CLI (spec 01) | done |
| P3-P4 | TypeScript frontend (spec 08) | next |
| P5-P7 | parity, monorepos, skill | |

## Develop

```bash
npm install
npm test        # builds with tsc6, then runs node:test
```

Runtime dependency: `@typescript/typescript6` (Microsoft; TS 7.0 ships no JS
compiler API). Dev dependency: `@types/node`.

## Layout

```
src/model/    the model the frontends fill (spec 02)
src/graph/    things, uses through wrappers, tangles (spec 03)
src/lints/    module-cycle, tangle, field-leak, shallow-module, layout (spec 04)
src/output/   text with pictures, JSON, SARIF (spec 01)
src/allow/    the allowlist (spec 01)
src/cli/      arguments, the run, exit codes (spec 01)
src/frontend/ what a frontend hands the CLI (the TypeScript one lands in P3)
test/unit/    model-level cases, ported from the original's tests
test/fixtures, test/variants   TS/JS fixtures from the port (see NOTICE)
```

## Differences from the original's output

Kept on purpose, so reports and allow files stay comparable: lint names,
keys, messages, notes, pictures, JSON shape and key order, SARIF shape, the
allowlist format and its matching rules, exit codes.

Changed:

- The tool's name is `deslop`: `deslop: ok`, the allowlist header, SARIF's
  driver name, and the SARIF fingerprint `deslop/v1`.
- No Rust flags (`--target`, `--features`, ...); `--language` takes
  `typescript`, `javascript` or `auto`.
- A scope that matches nothing: `<query>: no such package or module`.
- Color also follows `FORCE_COLOR` (after `CARGO_TERM_COLOR`, before `NO_COLOR`).
- SARIF's field-leak description says "field", not "struct field"; its
  `informationUri` is the manifest's `homepage`, omitted when there is none.
