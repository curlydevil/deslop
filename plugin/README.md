# deslop

Architectural lint for TypeScript and JavaScript projects, built on one idea
from *A Philosophy of Software Design*: **deep modules, narrow interfaces**.
The `deslop` skill checks a project for six kinds of design debt, explains
each finding, and proposes a fix to the design, never a move that only hides
the finding from the tool.

| Lint | Flags |
|---|---|
| `module-cycle` | sibling modules (files, directories) that use each other in a circle |
| `tangle` | types, functions and constants that know each other in a circle, across modules or more than 7 of them |
| `field-leak` | a field written, indexed, reached into or handed out outside its type |
| `shallow-module` | a directory that shows more than 7 functions and hides no more than it shows |
| `wide-directory` | more than 15 source files and subdirectories in one directory |
| `long-file` | more than 2000 lines in one file |

## Install

- **Claude Code**: install it straight from GitHub:

  ```
  /plugin install deslop --marketplace curlydevil/deslop
  ```

- **claude.ai and the Claude desktop app**: download this folder as a zip
  and add it under **Customize > Plugins > Add > Upload plugin**.
- **Other agents that read skill folders** (Cursor, ..): copy
  `skills/deslop` to their skills directory.

## How it works

Ask Claude to deslop a project, review its architecture or find circular
dependencies. The skill runs the lints, summarises the findings by lint,
and for each finding you pick it shows the code involved, a proposed fix and
a before/after diagram. It changes code only after you agree to a specific
fix, then runs the project's typecheck and tests and the lints again. For
existing code with many findings it can write an allowlist (`deslop.allow`)
so that only new findings fail.

## What it runs, reads and fetches

- It runs `node skills/deslop/scripts/deslop.mjs` in the project you ask it
  to check. The tool reads that project's source files and its
  `tsconfig.json` or `jsconfig.json`, on your machine or in Claude's
  workspace. It sends nothing anywhere and has no telemetry.
- The first run installs the tool's one dependency, Microsoft's
  `@typescript/typescript6` 6.0.2 (with `typescript` 6.0.3), from the npm
  registry with `npm ci --omit=dev --ignore-scripts`, pinned by the lockfile
  in `skills/deslop/dist/`. It installs into `skills/deslop/dist/node_modules`,
  or into `~/.cache/deslop-skill/` when the plugin's folder is read-only:
  about 25 MB. It needs Node 22 or later and npm. Nothing else is
  downloaded.
- Before the first run it may offer to install the checked project's own
  dependencies with that project's package manager, which gives the type
  checker more to work with. It does so only if you agree.
- It writes files only with your agreement: the code changes of a fix you
  accepted, and `deslop.allow` when you ask for a baseline.
- `skills/deslop/dist/build/src/` is the tool itself: JavaScript compiled by
  `tsc`, comments kept, from the TypeScript sources at
  https://github.com/curlydevil/deslop (`src/`).

## Origins

deslop brings the lints of
[deslop-please](https://github.com/deterministic-machines/deslop-please), an
architectural linter for Rust, to TypeScript and JavaScript, starting from
[its TypeScript/JavaScript port](https://github.com/Bor4brn/deslop-please).
It is a clean-room reimplementation on the TypeScript compiler API; see
`NOTICE`.

## License

MIT, see `LICENSE`.
