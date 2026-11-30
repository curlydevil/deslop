# deslop

Architectural linter for TypeScript and JavaScript: **deep modules, narrow
interfaces**. It finds module cycles, tangles, leaking fields, shallow
modules, wide directories and long files, so each module can be read on its
own, through a small interface that hides a lot. It also ships as a Claude
skill that explains each finding and proposes a fix to the design.

## Origins

deslop brings the lints of two projects to TypeScript and JavaScript:

- [deslop-please](https://github.com/deterministic-machines/deslop-please)
  (Deterministic Machines): the original, an architectural linter for Rust
  workspaces. deslop keeps its six lints, their rules and thresholds, and
  its output: messages, keys, pictures, JSON, SARIF and the allowlist.
- [deslop-please's TypeScript/JavaScript port](https://github.com/Bor4brn/deslop-please)
  (Bor4brn), which reads TS/JS through scip-typescript. Its TS/JS rules
  were the starting point, and its TS/JS test cases are deslop's fixtures;
  all of them pass.

deslop is a clean-room reimplementation in TypeScript: no Rust and no SCIP.
It reads projects with the TypeScript compiler API, through Microsoft's
`@typescript/typescript6`, its one runtime dependency. Both projects are
MIT-licensed; see `NOTICE`.

## The lints

| Lint | Flags | When |
|---|---|---|
| `module-cycle` | sibling modules (files, directories) that use each other in a circle | any cycle |
| `tangle` | types, functions and constants that know each other in a circle | across modules, or more than 7 of them |
| `field-leak` | a field written, indexed, reached into or handed out outside its type | when the type keeps its other fields to itself |
| `shallow-module` | a directory that shows more than 7 functions and hides no more than it shows | when some list it shows is longer than 7 |
| `wide-directory` | more than 15 source files and subdirectories in one directory | |
| `long-file` | more than 2000 lines in one file | |

Seven, what a reader holds in mind, is the recurring limit. The exact rules,
how to read each report, and what fixes a finding (and what only hides it)
are in [`plugin/skills/deslop/references/lints.md`](plugin/skills/deslop/references/lints.md).

## Install

Node 22 or later.

```bash
git clone https://github.com/curlydevil/deslop
cd deslop
npm ci && npm run build
npm link        # optional: puts `deslop` on your PATH
```

Without `npm link`, run `node <path-to-deslop>/build/src/cli/main.js`.

## Usage

Run it in the directory of the project to check:

```
deslop [package_or_module] [--language <language>] [--allow <path>]
       [--update-allow <path>] [--json | --sarif]
```

| Option | Does |
|---|---|
| `<package_or_module>` | check one package or module only, by its full name: `web`, `web::store` |
| `--language <language>` | `typescript`, `javascript` or `auto` (the default) |
| `--json` | findings as JSON on stdout |
| `--sarif` | findings as SARIF 2.1.0, for code scanning |
| `--allow <path>` | report only findings the allowlist doesn't cover |
| `--update-allow <path>` | write every current finding to the allowlist |

Exit code 0 when nothing is reported, 1 with findings, 2 on an error.

Every `package.json` below the directory (or `tsconfig.json` outside a
package) is a project of its own, so a monorepo's packages are checked one
by one. Modules are named after their paths: `src/store/index.ts` in
package `web` is `web::store`, `src/store/table.ts` is `web::store::table`.

```
$ deslop
error[module-cycle]: 2 modules in `net` use each other in a circle
  --> src/kinds.ts:9:1
  = note: members: kinds, socket
  = note: src/kinds.ts:9:1: `kinds` uses `socket` by 1 item: BACKLOG_MOST
  = note: src/socket.ts:5:1: `socket` uses `kinds` by 2 items: Stream, Stream::open
    ┌─▶ kinds
    │     ┃ kinds.ts:9   Stream::open uses BACKLOG_MOST
    │     ▼
    │   socket
    │     │ socket.ts:5  listen uses Stream::{self, open}
    └─────┘

deslop: 1 error, well done!
```

The `┃` marks the cheapest tie, the one with the fewest items: usually the
place to cut the circle.

### A baseline for existing code

```bash
deslop --update-allow deslop.allow   # accept today's findings as debt
deslop --allow deslop.allow          # in CI: only new findings fail
```

An entry for a cycle or tangle also covers a smaller circle of the same
members, but not a bigger one. When entries cover nothing any more, the
footer says how many are fixed; rerun `--update-allow` to tighten the file.

## What it reads

- Each project through its `tsconfig.json` (`include`, `paths`, `baseUrl`,
  project `references`), else its `jsconfig.json`, else all its files with
  JavaScript allowed.
- `.ts .tsx .mts .cts .js .jsx .mjs .cjs` files; not `.d.ts`, generated
  files, `node_modules`, build output (`dist`, `build`, `out`, ..), test
  fixtures or hidden directories. Vue, Svelte and Astro components are not
  read.
- Test files and directories (`*.test.*`, `*.spec.*`, `__tests__/`, ..)
  count for wide-directory and long-file only.
- Names are resolved by the type checker, so install the project's
  dependencies first: a value typed `any` hides what it refers to. Nothing
  across the packages of a monorepo is checked, and dynamic access
  (`obj[key]`, string-keyed DI) is invisible. More in
  [`plugin/skills/deslop/references/limits.md`](plugin/skills/deslop/references/limits.md).
- About 1 s for 5k lines, 4-5 s for a 100k-line service, 10 s for a
  12-package, 150k-line monorepo.

## Claude plugin

`plugin/` is a Claude plugin with one skill, `deslop`. The skill runs the
lints, summarises the findings by lint, explains each chosen one with its
picture, the code at its sites, a fix that changes the design (never one
that only quiets the tool) and a before/after diagram, applies a fix only
once you agree, reruns to confirm, and offers the allowlist as a baseline.

Install it:

- **Claude Code**: `/plugin install deslop --marketplace curlydevil/deslop`
  (this repository is also a plugin marketplace, `.claude-plugin/marketplace.json`).
- **claude.ai and the Claude desktop app**: zip the `plugin` folder and add
  it under **Customize > Plugins > Add > Upload plugin**.
- **Any agent that reads skill folders** (Claude Code, Cursor, ..): copy
  `plugin/skills/deslop` to its skills directory, for example
  `~/.claude/skills/deslop` or `~/.cursor/skills/deslop`.

The skill needs Node 22+ and npm. Its first run installs
`@typescript/typescript6` from the skill's own lockfile, into the skill's
`dist/node_modules`, or into `~/.cache/deslop-skill/` when the folder is
read-only; `plugin/README.md` lists everything it runs and fetches.

## Differences from deslop-please

Below, "the original" is deslop-please and "the port" its TypeScript/JavaScript
port.

Kept, so reports and allow files stay comparable with the original: lint names,
keys, messages, notes, pictures, JSON shape and key order, SARIF shape, the
allowlist format and its matching rules, exit codes.

Changed in output and setup:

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
  with `deslop: warning: not checked: <that message>`, as the TypeScript port
  skips one whose indexer is missing: a monorepo's root whose `tsconfig.json`
  names only its packages' files. The port fails the whole run there.
- In JavaScript, a field that only a class's `this.items = []` declares is
  seen, as TypeScript sees it (the TypeScript port's scip-typescript does not).
- A `#private` name is a name: `get items() { return this.#items }` is an
  accessor, as `get items() { return this._items }` is (the port's text read
  `#` as an operator).

Changed in what is found, compared with the TypeScript port (each pinned by a
test):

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

## Development

```bash
npm ci
npm test        # builds with tsc6, then runs node:test
npm run lint    # deslop checks its own source, with deslop.allow
npm run skill   # clean build, then the plugin's runtime and manifests
```

`deslop.allow` holds one entry on purpose: `shallow-module deslop::model`.
The model is the vocabulary shared by the frontend and the lints, so it
shows nearly all of `Tree`; deslop-please passes only because its Rust
builder lives inside `model`, while deslop keeps the frontend in
`src/frontend/ts/`.

The compiler API is imported only in `src/frontend/ts/compiler.ts`. Never
load a project's own `typescript`: TypeScript 7 ships no JavaScript API.

```
src/model/      the model the frontend fills
src/graph/      things, uses through wrappers, tangles
src/lints/      module-cycle, tangle, field-leak, shallow-module, layout
src/output/     text with pictures, JSON, SARIF
src/allow/      the allowlist
src/cli/        arguments, the run, exit codes
src/frontend/   what a frontend hands the CLI; ts/ is the TypeScript one
test/unit/      model-level cases, from deslop-please's tests
test/frontend/  detection, module names, items, references, field access, wrappers
test/e2e/       the TypeScript port's TS/JS fixture cases, run in-process
test/fixtures/, test/variants/   fixtures from the TypeScript port (see NOTICE)
scripts/        skill.mjs assembles the plugin; inspect.mjs and
                import-cycles.mjs show what deslop makes of a project
plugin/         the Claude plugin: .claude-plugin/plugin.json, README.md and
                skills/deslop/ (SKILL.md, references/, scripts/deslop.mjs, dist/)
.claude-plugin/ marketplace.json: this repository as a Claude Code marketplace
```

### Releasing

`npm run skill` rebuilds `plugin/skills/deslop/dist/`: the compiled
sources, and a `package.json` and lockfile cut from the repository's, so
the skill installs exactly the `typescript` the tests ran with. It also
copies `LICENSE` and `NOTICE` into the plugin and sets the plugin's and the
marketplace's `version` from `package.json`. The plugin is installed as it is
in the repository, so its `dist/` is committed.

To release: bump `version` in `package.json`, run `npm run skill`, commit,
`git tag v<version> && git push origin main --tags`. Claude Code picks up
the new version on `/plugin marketplace update deslop`; an uploaded plugin
is uploaded again.

## License

MIT, see `LICENSE`. The test fixtures come from deslop-please and its
TypeScript/JavaScript port, both MIT; see `NOTICE`.
