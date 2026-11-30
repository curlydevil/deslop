# deslop - handoff

Context for whoever works on this next. **The project is complete**: every
phase of `deslop-spec/09-implementation-plan.md` is done (P0-P7; P5 was
changed, see "P5 results"; P5b and P6b are rule refinements the user
approved), the tool is published at https://github.com/curlydevil/deslop
(tags `v0.1.0`, `v0.2.0`), and it is packaged as a Claude plugin with one
skill (`plugin/`, see "Delivery"). This file lives at `cowork/deslop/HANDOFF.md` and describes
the state as of Nov 30, 2026.

## What this is

A Node/TypeScript reimplementation of the architectural linter
[deslop-please](https://github.com/deterministic-machines/deslop-please)
(six lints: module-cycle, tangle, field-leak, shallow-module, wide-directory,
long-file; "deep modules, narrow interfaces") for TS/JS projects, built on the
TypeScript compiler API instead of SCIP, packaged as a Claude plugin
(`plugin/`). The user (Denys) codes in JS/TS, wants short answers, and plain `-`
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
   132 tests green, `deslop: ok`. `npm run skill` builds the skill's runtime.
4. Any change: update this file and README (its "Differences from
   deslop-please" for a rule change), commit, and push from the Mac (`git push`; the VM has no GitHub key).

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

## State: P0-P7 done; published on GitHub

`git log --oneline` for the commits; one per phase, plus handoff updates.

- `npm test` = build with `tsc6`, then `node --test` over `build/test/**/*.test.js`.
  132 tests, all green, strict build clean. Source ~4,500 lines, tests ~3,050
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
| P5b rule refinements (a)-(c), approved Nov 30 | done | each with a test; the 3 P5 misfires gone; README differences |
| P6 monorepos, edge cases, perf | done | monorepo fixture (TS part, since P4); timings below ("P6 results") |
| P6b two refinements from P6, approved Nov 30 | done | each with a test; README differences |
| P7 skill | done | runs end to end on a sample repo from a clean install (ky, VM and cloud container) |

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
  finding. **3 misfired on deliberate rules** (port parity at the time;
  fixed in P5b, see "P5b results"):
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
  which only helps plain data). **Changed in P5b (b)**: now a Read.
- `q.items[i]` is a Write (spec: indexing writes), so reading by index is a
  leak.
- Names that do not resolve vanish from wrapper bodies, as they do from
  SCIP: without `node_modules`, `resume(n) { return this.getQueue(n).resume() }`
  is a forwarder (immich: 86 forwarders without deps, 60 with). With deps
  installed only two shallow counts moved; the findings were the same.
  The skill says so (`SKILL.md`, `references/limits.md`). Since P5b (a) the
  same goes for function-valued properties: `watchDir = watch` is a
  Function only when the checker can read `watch` (see "P5b results").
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

Timings: whole excalidraw monorepo 11 s (its biggest package, 96k
lines, 3.8 s); immich server 4.8 s, 14.9 s once its 1,015 packages are
installed (types from deps make the checker do more).

## P5b results (Nov 30)

The three P5 misfires came from rules copied from the port; the user
approved changing them (decision 7). One commit each, each a README
difference:

- (a) `761bb2e`: whatever is initialized to a function is a Function.
  `Compiled.holdsFunction(value)` (`compiler.ts`) replaces the old syntactic
  test at all three places in `items.ts` (class properties, module-level
  consts, JS `this.x = ..`): an arrow or function expression written in
  place, or any initializer whose checker type has call signatures. Class
  values (construct signatures only) and `any` stay Fields/Constants.
  Test: `model.test.ts` "whatever is initialized to a function ...".
- (b) `3528986`: a field only tested or compared is Read. `tested()` in
  `access.ts`: condition of `if`/`while`/`do`/`for`/`?:`, operand of `!` and
  `typeof`, either side of `===` `!==` `==` `!=` `<` `>` `<=` `>=`, left of
  `instanceof`, and **either** side of `&&`/`||`/`??` when that whole is
  itself tested (the plan said only the left; the right of `if (a && q.items)`
  is just as tested). Past `!` and parentheses. `q.items || []` stays a Use.
  The old case `const x = q.head == 1` moved from Use to Read on purpose.
  Test: `access.test.ts` "a value only tested or compared ...".
- (c) `adc2444`: `type X = Readonly<{ .. }>` has the object type's members,
  when `Readonly` is the library's (`Compiled.inLibrary(name)`: every
  declaration in a default lib file; a project's own `Readonly` gives
  none). The checker keeps the original declarations on a homomorphic mapped
  type's properties, so `get().shift` resolves to `X::shift` with no extra
  work. Test: `fields.test.ts` "an alias of the library's `Readonly` ...".

Re-run on the P5 repos (same commits; old = `5b5efaa`, new = `adc2444`,
diffed by `--update-allow` keys and text):

- ky, rxjs, fastify: same keys. ky's `utils` shows 29 of 51 functions (was
  50): one more function by (a).
- immich `server`: same 30 keys without deps, because its tsconfig sets
  `types: ["vitest/globals"]`, so `node:fs` is `any` and `watchDir = watch`
  stays a Field (the `any` rule). With `"node"` added to `types` (scratch
  clone only) and `@types/node` linked in, `StorageRepository::watchDir` is
  gone and nothing else changes but shallow counts (625 of 843).
- excalidraw: 50 -> 48 keys. Gone: `AppClipboard::pasteFromClipboard`
  (misfire), and `shallow-module components::dropdownMenu` (its four
  `getXComponent = getMenuComponent("..")` consts are now hidden functions,
  10 of 22 shown). `AppModifiers::held`: 3 places -> 1 (the real one). One
  tangle grew 181 -> 184 items: `selectGroupsForSelectedElements` (an IIFE
  that returns a function) and `renderNewElementSceneThrottled`
  (`throttleRAF(fn)`) are Functions now and hold their bodies' references,
  which pulls in `InteractiveCanvasAppState`. All by the new rules.
- (b) moved no count on these repos; its path through `judge` past a call is
  pinned end to end by `if (get().held)` in the (c) test.
- Timings unchanged (excalidraw 10.3 s, immich 4.5 s).

How the re-run was done (the way to re-check after any rule change):

- Clone at the exact commit (short SHAs work this way; `--depth 1` gives
  only HEAD): `git clone -q --filter=blob:none --no-checkout <url> <dir> &&
  git -C <dir> checkout -q <sha>`. Outside `mnt/` (`$HOME/p5`); gone with
  the session.
- Old build beside the new: `git archive <sha> | tar -x -C $HOME/old`,
  `ln -s <deslop>/node_modules $HOME/old/node_modules`, `npx tsc6 -p
  tsconfig.json` there.
- Run each build from the repo dir with `--update-allow <file>` (the keys)
  and plain (the text), then `diff` the sorted keys and the texts.
- To see one item's kind or a type quickly: a few lines of `.mjs` that
  import `build/src/frontend/ts/load.js` (`loadProjects(cwd, undefined)[0]
  .model().items`), or `scripts/inspect.mjs`. Adding a package's types to a
  scratch dir: `npm i @types/node@26` there, then symlink it into the
  repo's `node_modules/@types/` (and into its tsconfig's `types`, if set).

Seen while checking (a): with `@types/react` 19 installed,
`const Ctx = React.createContext(..)` is a Function too, since React 19's
`Context` type is a callable exotic component (as are `memo`, `lazy`,
`forwardRef` results, which (a) meant to catch). Settled in decision 10.

## P6 results (Nov 30)

Commits `76548f7`, `ed96bab`, `0d5f995`. Re-run on the five P5 repos
(old = `78052fd`, new = `0d5f995`): same keys and same text on all five;
the only change is excalidraw's new root warning (below).

- Multiple projects (8.3): already matched the port's `run` line for line
  (`checking` lines, scope per project, merged sort). The port's
  `warning: not checked` is for a missing indexer, which we have none of;
  see the next item for the one place we now use it.
- **Project references** (`76548f7`, port parity): a `tsconfig.json` such as
  Vite's `{"files": [], "references": [..]}` read nothing and the run
  failed. scip-typescript follows references (one Program per config, its
  own options, referenced first, a global SourceFile cache: checked in its
  sources, `npm pack @sourcegraph/scip-typescript` 0.6.2). Now
  `Compiled.compile` does the same: each config below the project root that
  includes any of the project's files makes a `Part` (Program + checker);
  references outside the root are other projects and are not read. Every
  checker question goes to `partAt(node)`, the part that owns the node's
  file (the first whose config includes it, else the first that read it).
  Node identity across parts holds because they parse through one cache.
- **Parse once per run** (`0d5f995`): the cache is `Parsed`, made once per
  `loadProjects` call and shared by every project, as scip-typescript's
  cache spans the run. Every excalidraw package's `paths` reach the whole
  monorepo (546 files read for a 55-file package), so each re-parsed it.
  Keyed by path + language version + implied module format; the first
  program to bind a file binds it for all (scip-typescript does the same).
- **A project its tsconfig leaves out** (`0d5f995`): following references, a
  config that includes none of the project's files makes no program, so
  excalidraw's root (`include: ["packages", "excalidraw-app"]`, none of its
  21 scripts) read nothing and failed the run. It used to build a Program of
  the whole monorepo and keep the few scripts that imports reached (no
  findings in them). Now `Unreadable` (`frontend/project.ts`, a
  `ToolError`) is thrown by `buildModel`; `cli/run.ts` skips it with
  `warning: not checked: ..` when there are several projects and no
  `--language`, and rethrows the first when none was checked. README
  difference (the port fails the run).
- Edge cases, pinned in `test/frontend/model.test.ts` ("merged declarations,
  ..."), all as the spec says: merges in one file are one item; a
  namespace's members and another file's `declare module` additions are no
  items; overloads are one item, each declaration a holder, no body for
  wrappers (port parity, checked in `from_scip/mod.rs`); `import = require`
  is an import of what `export =` exports; `paths` and `baseUrl` resolve
  (TS 6 deprecates `baseUrl` but still resolves through it); a JSX tag names
  its component, its attributes the props they fill. Anonymous default
  exports made no item (scip-typescript gives them no descriptor: port
  parity); changed in P6b (a).
- `jsconfig.json` was not read (port parity: only `tsconfig.json`, else the
  generated one); changed in P6b (b).
- Performance (this VM, two runs each, so slower than P5's numbers):
  excalidraw 15.4 s -> 10.4 s, peak RSS 1.2 GB -> 0.8 GB; ky, rxjs,
  fastify, immich unchanged (single projects). Where `packages/excalidraw`'s
  6.5 s go (`--cpu-prof`): compile 1.2 s (parse 0.66, bind 0.36),
  `collectItems` 0.9 s (nearly all `holdsFunction`'s type queries, P5b (a);
  they warm the checker for later), the reference walk 3.6 s
  (`declarationsAt` 2.1, `propertiesNamed` 1.3: the checker resolving
  property accesses and inferring calls), wrappers 0.4 s.
  - `skipLibCheck`: no effect, measured (it only gates diagnostics on
    `.d.ts` files, which we never ask for). Not set.
  - Skipping names whose text is no item's name nor an import's: 28% of
    names skipped but only 11% of the walk saved, and a rough version lost
    140 of 19,085 references (renames). Not done.
  - scip-typescript skips files over 1 MB by default (`--max-file-byte-size`);
    we read every detected file. No repo so far had one.

How the P6 re-run was done: repos in `$HOME/p6` (gone with the session),
cloned as in "P5b results"; old build in `$HOME/old` from `git archive
78052fd`. Scratch scripts live in `$HOME/scratch` with absolute imports of
`<deslop>/build/src/...`: anything put in `build/` is wiped by `rm -rf build`.

## P6b results (Nov 30)

The user approved both (decision 9). One commit each, each a README
difference and a test:

- (a) `67e13a0`: a default export with no name of its own is an item
  `default` (key `<path>/default().`, `#` or `.`, as a SCIP symbol would
  be): `export default function () {}` a Function, `export default class
  {}` a Type with its members, `export default <value>` (an
  `ExportAssignment` that is not `export =` and not a plain name,
  `isEntityName` in `items.ts`) a Function if `holdsFunction`, else a
  Constant. `export default foo` stays an alias the checker follows to
  `foo`. `wrappers.ts` reads `export default (x) => ..` as it reads
  `const f = (x) => ..`. Tests: `model.test.ts` "a default export with no
  name ...", `structure.test.ts` "a cycle through a default export ...".
  Re-run (old = `0d5f995`): ky, rxjs, fastify, immich same keys;
  excalidraw's components module-cycle grows 44 -> 66 modules, through
  `App` importing `LayerUI`'s `export default React.memo(LayerUI,
  areEqual)` while `LayerUI` imports `App`'s hooks (checked: real).
  `export = <value>` and CommonJS `module.exports = function () {}` are
  still no items (not asked; rare).
- (b) `f3bb756`: with no `tsconfig.json`, `jsconfig.json` is read, with
  `{ allowJs: true, jsx: preserve }` under its own options (tsserver
  defaults by the file's name too; `maxNodeModuleJsDepth` left at 0).
  Referenced configs get the same defaults when named `jsconfig.json`.
  "read none" names the config (`Compiled.configName`). Detection is
  unchanged: a `jsconfig.json` alone starts no project (spec 8.2). Test:
  `structure.test.ts` "with no tsconfig.json, a jsconfig.json's ...". No
  P5 repo has one.

## P7 results (Nov 30)

Written before the plugin (0.2.0, see "Delivery"): `skill/` below is now
`plugin/skills/deslop/`, its `dist/` is committed, and the GitHub-fetch
section of `SKILL.md` is gone.

The skill lived in `skill/` (see README, "Claude skill" and "Releasing"):

- `SKILL.md`: the plan's workflow (run `--json`, summarise by lint,
  explain each chosen finding with its text picture, the code at its sites,
  a holistic fix and an ASCII before/after diagram, apply only when agreed,
  typecheck and tests, rerun scoped then whole, offer `--update-allow` as a
  baseline), plus what P5/P6 said to tell: install the project's deps first
  (ask: it runs install scripts), monorepo roots and `warning: not checked`,
  scopes are full module names (`ky::source::types`; a bare `types` is "no
  such package or module").
- `references/lints.md` (cut from spec 04 and 8.8: vocabulary, each lint's
  rule, how to read its report, "Fix" and "Not a fix") and
  `references/limits.md` (8.11 plus what P5/P6 found: what is read, blind
  spots, costs, what reviews of real code found).
- `scripts/deslop.mjs`, the launcher, and `skill/dist/` (gitignored), built
  by `npm run skill` (`scripts/skill.mjs`): `build/src/**/*.js` without
  source maps, `NOTICE`, a manifest with only the runtime dependency and a
  lockfile cut from the root one (dev entries dropped; `typescript` stays
  6.0.3). The runtime keeps the `build/src/` shape because `tool.js` reads
  `../../package.json`.
- Launcher order: `dist/` ready -> use it; cache copy ready -> refresh its
  `build/` and use it; `dist/` writable -> `npm ci` there (quiet), on failure
  one line and fall through; copy to `~/.cache/deslop-skill/<hash of
  package.json + lock>` (`$XDG_CACHE_HOME`) and `npm ci` there, or exit 2.
  Readiness is a `node_modules/.deslop-installed` stamp. npm runs with
  `--omit=dev --ignore-scripts --no-audit --no-fund --no-update-notifier`,
  its stdout sent to stderr so `--json` stays clean; then `main.js` is
  imported (same `process.argv`, same exit code).

Gate (Nov 30), ky at `3541888`, no `node_modules`, a fresh copy of the
skill and an empty npm cache:

- VM: first run 1.3 s with the install, then 0.3 s to start; the same 4
  findings as P5. Workflow followed: the `ky::source::types` cycle (hooks,
  options, retry); its cheapest tie was `retry` -> `options` by `HttpMethod`;
  moved `HttpMethod`/`RequestHttpMethod` into a new `types/method.ts`
  (`options` re-exports them); `tsc6 --noEmit` 2 errors before and after
  (missing deps); rerun: the circle is `hooks, options` now. Baseline:
  `--update-allow` before the fix (4 entries), `--allow` after it `deslop:
  ok` (a shrunk circle stays allowed); a new tie growing the circle to 4
  modules fails. `--sarif` 4 results.
- Cloud container (Node 22.23.5): 3.4 s with the install, same 4 findings.
  It runs as root, so a read-only skill folder is still written: that is
  why the launcher falls back to the cache when `npm ci` fails in place.
- Launcher paths checked on the VM: in place; read-only folder (cache);
  folder that looks writable but fails (one line, cache; next run straight
  to the cache); no npm on `PATH` (`could not run npm`, exit 2). Two bugs
  found and fixed on the way: `cpSync` kept read-only modes in the cache
  copy (now files are written fresh), and a failed in-place install was
  retried, with npm's errors, on every run.
- Saved alone (decision 11), `SKILL.md` fetches the tool: clone tag
  `v0.1.0` into `~/.cache/deslop/v0.1.0`, `npm ci && npm run skill`.
  Tested in the cloud container from a git bundle of the repo standing in
  for GitHub: 6 s to fetch and build, 3 s for the first run, same 4 ky
  findings.

## Delivery (Nov 30)

Decisions 11 and 12. The repo `curlydevil/deslop` is public on GitHub. The
remote is `git@github.com:curlydevil/deslop.git`: push from the Mac with the
user's own SSH key. The VM has none; the pushes from here used a temporary
write deploy key added in a browser and deleted right after (user-approved).

- `v0.1.0`: the skill as a folder (`skill/`), and a `SKILL.md` that, saved
  alone as an account skill (a `propose_skills` card), cloned this tag into
  `~/.cache/deslop/v0.1.0` and built it. Checked against GitHub from a
  fresh cloud container. The tag stays for anyone who saved that card.
- `v0.2.0`: a Claude plugin. `plugin/` holds `.claude-plugin/plugin.json`
  (+ `icon.png`, drawn for it: a narrow orange interface on a deep body),
  `README.md` (the directory's listing text; it discloses the one
  `npm ci` the skill runs), `LICENSE`, `NOTICE` and `skills/deslop/`
  (`SKILL.md`, `references/`, `scripts/deslop.mjs`, `dist/`, committed).
  `.claude-plugin/marketplace.json` at the root makes the repo a Claude
  Code marketplace (`/plugin install deslop --marketplace
  curlydevil/deslop`). `claude plugin validate` passes for both, and
  installing it that way from GitHub was checked (Claude Code, isolated
  config dir): ky's 4 findings.
- Anthropic's plugin directory: tried and aborted by the user, nothing
  submitted. The portal's validation refused it: an organization that
  isn't Verified (there is no way to apply) can list only Markdown, text,
  JSON, YAML and images, so no `.js` and no lockfile; `dist/package.json`'s
  `bin` is refused too; and the name `deslop` clashes with "DeSlop"
  (`sydney839/deslop-claude-plugin`). A listing would have to be a renamed
  Markdown-only skill that downloads the tool on first use. Uploading the
  zip to a claude.ai account (Customize > Plugins > Upload plugin) was not
  done either.

Releasing a new version: README, "Releasing".

## How P3 works

- Detection (8.2): one walk from the start, `package.json` (or
  `tsconfig.json` outside one) starts a project, nested packages are their
  own; Python and Rust manifests are ignored. `--language` with no such
  project makes the start a loose project.
- Program (8.4): the project's `tsconfig.json` (plus `noEmit`), else the
  detected files with `allowJs, checkJs: false, noEmit, jsx: preserve`.
  Nothing is written into the project. Files the tsconfig leaves out are not
  read; all left out is an error (a warning among other projects, since P6).
  Since P6, referenced configs too, one Program each (see "P6 results").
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
| `frontend/project.ts` | the seam: `Language`, `Project { language, describe(), model() }`, `Loader`, `Unreadable` |
| `frontend/ts/detect.ts` | 8.2: projects, skips, generated files, loose project, errors |
| `frontend/ts/compiler.ts` | the only importer of `@typescript/typescript6`; exports `ts`; `Parsed` (the run's SourceFile cache); `Compiled` = the project's Programs (`tsconfig.json`, else `jsconfig.json`, else generated; one per config, references followed) + every checker question (`declarationsAt`, `shorthandValue`, `propertiesNamed`, `meaningAt`, `holdsFunction`, `inLibrary`, `constructorCalled`), each asked of the part owning the node's file |
| `frontend/ts/modules.ts` | 8.5: `packageName`, `modulePath`, `lineCount` (Rust's `lines()`) |
| `frontend/ts/items.ts` | 8.6: `Items` (`of`, `holderAt`, `name`, `kind`, `declarations`, `definitions`, `finish()` sets `takesSelf` and hands the items over), `collectItems` |
| `frontend/ts/references.ts` | 8.7: `collectReferences` (references + name nodes), `isAssigned`, `isDefinition` |
| `frontend/ts/access.ts` | 8.8: `judge`, `Accesses.reads` |
| `frontend/ts/types.ts` | 8.8: `fieldTypes` (scalar, data) |
| `frontend/ts/forwarders.ts` | 05.8: `Definitions`, `Name`, `Forwarding` |
| `frontend/ts/wrappers.ts` | 8.9: `findWrappers` (forwarders with implicit `this`, accessors, no loops) |
| `frontend/ts/tests.ts` | test file/module names |
| `frontend/ts/build.ts`, `load.ts` | the model of one project (copies, wrappers, lent reads); the `Loader` wired into `cli/main.ts`, one `Parsed` per run |
| `tool.ts` | `TOOL='deslop'`, `VERSION`, `ToolError` (exit 2) |
| `../plugin/` | the Claude plugin: manifest, icon, README, and `skills/deslop/` (`SKILL.md`, `references/`, `scripts/deslop.mjs` launcher, `dist/` built and committed by `../scripts/skill.mjs`) |
| `../.claude-plugin/marketplace.json` | the repo as a Claude Code marketplace of that one plugin |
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

1. One model per package (port parity); the builder can take several
   packages, so a cross-package mode stays possible.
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
7. Rule refinements (a), (b), (c) from P5 (Nov 30): approved and done, see
   "P5b results". Deliberate diffs from the port. (a) covers consts and JS
   `this.x = ..` too: initialized to a function is a function.
8. P4's deliberate diffs (Nov 30): all confirmed, as none misfired in P5.
9. P6b (Nov 30): anonymous default exports are an item `default`;
   `jsconfig.json` is read when there is no `tsconfig.json`. Done, see
   "P6b results".
10. (a) and React 19 (Nov 30): keep the rule as stated, callable is a
    function, so `const Ctx = React.createContext(..)` is a Function once
    `@types/react` 19 is installed. No special case for exotic components.
11. Delivery (Nov 30): a public GitHub repo; owner `curlydevil`, name
    `deslop` (assumed: the user didn't answer the name question). The
    account-skill card holds only `SKILL.md`, so it fetches the tool from
    the tag; installed as a folder it uses its own `scripts/` and
    `references/`. MIT `LICENSE` (Denys Berzoy) added; `homepage` and
    `repository` in `package.json` (SARIF's `informationUri` now says the
    repo).
12. Plugin (Nov 30): ship the skill as a plugin and make the repo a Claude
    Code marketplace (done, `v0.2.0`). The directory listing was aborted by
    the user once validation refused it (see "Delivery").

## Open questions for the user

None. Every question asked was answered (decisions 1-12).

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
- `rm -rf build` (before every test run) deletes anything else in `build/`:
  keep scratch scripts in `$HOME/scratch`, importing `<deslop>/build/src/..`
  by absolute path.
- `.gitignore` says `/build/`, not `build/`: the plugin commits its own
  `dist/build/`.
- `npm run skill` deletes `plugin/skills/deslop/dist/`, its `node_modules`
  too (the next launcher run reinstalls, about a second). A `package.json`
  outside `dist/` would make a nested project in the self-lint; that is why
  the runtime's manifest sits in `dist/`, which detection skips.
- The cloud container runs as root: permission bits don't stop writes there,
  so test read-only behaviour on the VM.
- The self-lint runs the new code on itself: a public array that another
  module indexes is a field-leak (P4 made `Items` keep its arrays behind
  methods for that reason).
