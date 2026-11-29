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
| P2 | output, allowlist, CLI (spec 01) | next |
| P3-P4 | TypeScript frontend (spec 08) | |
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
test/unit/    model-level cases, ported from the original's tests
test/fixtures, test/variants   TS/JS fixtures from the port (see NOTICE)
```
