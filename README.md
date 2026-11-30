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
| P3 | TypeScript frontend I: projects, modules, items, references (spec 08) | done |
| P4 | TypeScript frontend II: field access, scalars, wrappers (spec 08) | done |
| P5 | review of findings on real repos (the port is not run: no Rust) | done |
| P5b | three rule refinements from P5 (approved; see HANDOFF.md) | done |
| P6 | monorepos, edge cases, performance | done |
| P7 | the skill (`skill/`, `npm run skill`; see below) | done |

## Develop

```bash
npm install
npm test        # builds with tsc6, then runs node:test
npm run lint    # deslop on its own source, with deslop.allow
npm run skill   # clean build, then the skill's runtime in skill/dist/
```

`deslop.allow` holds one entry on purpose: `shallow-module deslop::model`.
The model is the shared vocabulary between frontends and lints (spec 02), so
it shows nearly all of `Tree`; the original passes only because its Rust
builder lives inside `model`, which ours keeps in `src/frontend/ts/`.

Runtime dependency: `@typescript/typescript6` (Microsoft; TS 7.0 ships no JS
compiler API). Dev dependency: `@types/node`.

## The skill

`skill/` is the Claude skill: `SKILL.md` (the workflow: run, summarise by
lint, explain each finding with a holistic fix and a before/after diagram,
apply only when agreed, rerun, offer a baseline), `references/lints.md` and
`references/limits.md`, and `scripts/deslop.mjs`, the launcher it runs.

`npm run skill` writes `skill/dist/` (gitignored): the compiled sources
under `build/src/`, `NOTICE`, and a `package.json` and `package-lock.json`
cut from the repository's (development dependencies dropped), so the
skill's `npm ci` installs exactly the `typescript` the tests ran with
(`@typescript/typescript6` asks for `typescript@^6`, a range).

The launcher needs Node 22+ and npm. Its first run installs into
`skill/dist/node_modules`, or, when the skill's folder is read-only or the
install fails there, into a copy in `~/.cache/deslop-skill/<hash>`
(`$XDG_CACHE_HOME` if set). npm's output goes to stderr, so `--json` stays
clean. To use it with Claude Code on this machine:
`ln -s "$PWD/skill" ~/.claude/skills/deslop`.

Saved as an account skill, `SKILL.md` is all Claude gets, so it fetches the
tool: it clones tag `v<version>` of https://github.com/curlydevil/deslop into
`~/.cache/deslop/v<version>` and runs `npm ci && npm run skill` there (about
ten seconds, once per machine). To release: bump `version` in
`package.json` and the tag in `skill/SKILL.md` (two places), commit,
`git tag v<version> && git push origin main --tags`, then save the new
`SKILL.md` as the skill again.

## Layout

```
src/model/    the model the frontends fill (spec 02)
src/graph/    things, uses through wrappers, tangles (spec 03)
src/lints/    module-cycle, tangle, field-leak, shallow-module, layout (spec 04)
src/output/   text with pictures, JSON, SARIF (spec 01)
src/allow/    the allowlist (spec 01)
src/cli/      arguments, the run, exit codes (spec 01)
src/frontend/ what a frontend hands the CLI; ts/ is the TypeScript one (spec 08)
test/unit/    model-level cases, ported from the original's tests
test/frontend/  detection, module names, items, references, field access and wrappers of sample projects
test/e2e/     the port's TS/JS fixture cases, run in-process
test/fixtures, test/variants   TS/JS fixtures from the port (see NOTICE)
scripts/      review helpers (what the frontend makes of a project, import cycles); skill.mjs assembles skill/dist/
skill/        the Claude skill: SKILL.md, references/, scripts/deslop.mjs (launcher)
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
- Only TypeScript and JavaScript projects are looked for, so finding none says
  `<dir>: no package.json or tsconfig.json with sources below it`; a project
  whose `tsconfig.json` leaves out all its files says `<project>: the compiler
  read none of its <n> source files; check that its tsconfig.json includes them`
  (`jsconfig.json`, when that is what it has).
  Found among other projects (no `--language`), such a project is skipped
  with `deslop: warning: not checked: <that message>`, as the port skips one
  whose indexer is missing: a monorepo's root whose `tsconfig.json` names only
  its packages' files. The port fails the whole run there.
- In JavaScript, a field that only a class's `this.items = []` declares is
  seen, as TypeScript sees it (the port's scip-typescript does not).
- A `#private` name is a name: `get items() { return this.#items }` is an
  accessor, as `get items() { return this._items }` is (the port's text read
  `#` as an operator).

Changed in what is found (the port is the reference; each a tested diff):

- A type parameter is a type, and a parameter of a function type in a
  signature is part of that type, so a generic function can forward a call.
- Functions with no body (interface and abstract methods, `declare`s) can be
  what a forwarder calls; every function written as `const f = (x) => ..` or
  as an arrow property has a body, so it can be a wrapper.
- A property, a module-level variable or a JavaScript `this.x = ..`
  initialized to anything the checker can call is a function, written in
  place or not: `watchDir = watch`, `paste = withBatchedUpdates(async () => ..)`,
  `const Comp = memo(() => ..)` (the port reads only `=>` and `function` after
  `=`). A class value, and a value the checker reads as `any`, stay fields
  and constants.
- `type X = Readonly<{ .. }>`, with TypeScript's own `Readonly`, has the
  object type's members as fields, as `type X = { .. }` does (the port saw
  no members inside a type argument, so `get().shift` reached into a
  non-item). Only `Readonly`; `Partial`, `Required` and intersections give
  none, as before.
- With no `tsconfig.json`, a project's `jsconfig.json` is read, with
  JavaScript allowed, as editors read it: its `paths` and `baseUrl` (Create
  React App's absolute imports, Next.js aliases) resolve. The port reads
  only `tsconfig.json`, so ties through them went unseen.
- A default export with no name of its own is an item named `default`, as
  its importers call it: `export default function () {}` (a function),
  `export default class {}` (a type, with its members), and `export default`
  of any value but a name, `memo(Foo)`, `connect(..)(Comp)`, `{ .. }` (a
  function if the checker can call it, else a constant). The port, through
  scip-typescript, gives them no symbol, so `import Card from "./card"` tied
  nothing to `card` and cycles through such exports went unseen.
  `export default foo` still only names `foo`.
- `q.f<T>(x)` and `q.f?.(x)` are calls when judging what follows them.
- `const { items }: Q = q` takes `items` out as `const { items } = q` does.
- `true`, `false` and negative numbers are scalars in a type annotation.
- A field is lent whole only to a call or `new`, a spread, `for .. of/in` or
  the right of `in`; not to `if (..)`, `return (..)` or any other word before
  a parenthesis.
- A field (or what a call gives) that is only tested or compared is read, as
  a scalar is: the condition of `if`, a loop or `?:`, after `!` or `typeof`,
  either side of `===`, `!==`, `==`, `!=`, `<`, `>`, `<=`, `>=`, the left of
  `instanceof`, and either side of `&&`, `||`, `??` when what that gives is
  itself tested. `q.items || []` still hands the value on. (The port reads
  all of these as uses, so a non-scalar field tested for truth leaked.)
- A name from outside the project is a type, a function or a value by what
  the checker says it is, not by its SCIP descriptor.
- A directory's `index.ts` (or `.tsx`, `.js`, `.mjs`, ...) declares it, as
  `mod.rs` does: wide-directory reports are located there, and
  shallow-module ones at a package's `src/index.ts`, then a directory's
  index file (the original knows only Rust's `lib.rs`, `mod.rs`, `main.rs`
  and `<dir>.rs`, so TS reports had no location).
- Color also follows `FORCE_COLOR` (after `CARGO_TERM_COLOR`, before `NO_COLOR`).
- SARIF's field-leak description says "field", not "struct field"; its
  `informationUri` is the manifest's `homepage`, omitted when there is none.
