---
name: deslop
description: Architectural lint for TypeScript and JavaScript projects ("deep modules, narrow interfaces") - finds module cycles, tangles, field leaks, shallow modules, wide directories and long files, explains each finding and proposes holistic fixes. Use when asked to deslop a codebase, review the architecture or module design of a TS/JS project, find circular dependencies, or set up an architecture baseline for CI.
---

# deslop

Runs six architectural lints on TypeScript and JavaScript projects, built on
the TypeScript 6 compiler API, and helps fix what they find by improving the
design, never by hiding a finding from the tool. A port of
[deslop-please](https://github.com/deterministic-machines/deslop-please)'s
lints (MIT).

| Lint | Flags | When |
|---|---|---|
| `module-cycle` | sibling modules (files, directories) that use each other in a circle | any cycle |
| `tangle` | things (types, functions, constants) that know each other in a circle | across modules, or more than 7 |
| `field-leak` | a field written, indexed, reached into or handed out outside its type | the type guards its other fields |
| `shallow-module` | a directory module that shows more than 7 functions and hides no more than it shows | some list longer than 7 |
| `wide-directory` | a directory with more than 15 source files and subdirectories | |
| `long-file` | a file of more than 2000 lines | |

Read `references/lints.md` before explaining or fixing a finding: each
lint's exact rule, how to read its report, fixes and non-fixes. Read
`references/limits.md` when a finding looks wrong or something seems
missed. Both are in the tool's folder (below).

## Getting the tool

When this skill's directory has `scripts/deslop.mjs` and `references/`
(installed as a folder), that is the tool's folder. Otherwise fetch it,
once per machine (about ten seconds; needs git, Node 22+, npm and
github.com):

```bash
D="${XDG_CACHE_HOME:-$HOME/.cache}/deslop/v0.1.0"
[ -f "$D/skill/dist/build/src/cli/main.js" ] || { rm -rf "$D" && git -c advice.detachedHead=false clone -q --depth 1 --branch v0.1.0 https://github.com/curlydevil/deslop "$D" && (cd "$D" && export npm_config_update_notifier=false && npm ci --no-audit --no-fund --loglevel=error && npm run -s skill) >&2; }
```

The tool's folder is then `$D/skill`. Shell variables may not survive
between commands: write the expanded path out each time.

## Running it

From the project's directory:

```bash
node <tool's folder>/scripts/deslop.mjs [package_or_module] [flags]
```

- Needs Node 22+ and npm. The first run installs the TypeScript 6 compiler
  API (about 25 MB, `npm ci` from the skill's lockfile, into a cache
  directory if the skill's folder is read-only); later runs start at once.
  Install messages go to stderr.
- Exit code 0: nothing reported; 1: findings; 2: an error, printed as
  `deslop: <message>` on stderr.
- The scope (`package_or_module`) is a full module name as keys write it:
  `web` (a package), `web::store` (its `src/store/` or `src/store.ts`).
  Module names drop the extension, a last `index` and a leading `src/`.

| Flag | Does |
|---|---|
| `--json` | findings as JSON on stdout (no pictures) |
| `--sarif` | SARIF 2.1.0 for code scanning |
| `--allow <file>` | report only findings the allowlist doesn't cover |
| `--update-allow <file>` | write every current finding to the allowlist |
| `--language <typescript\|javascript\|auto>` | check projects of one language only |

Before the first run:

- If the project's dependencies are not installed (a lockfile but no
  `node_modules`), offer to install them with its package manager; ask
  first, as that runs the project's install scripts. Without them, names
  from packages are `any`, so some function-valued properties and wrappers
  are judged with less. Most findings stay the same.
- Each `package.json` below the start is a project of its own; nothing
  across packages is checked. In a monorepo, run from the root for every
  package, or from one package's directory. A root whose `tsconfig.json`
  only references its packages is skipped with
  `deslop: warning: not checked: ..` - expected.

## Workflow

1. **Run** `deslop --json` in the project (with the user's scope, if they
   named one). JSON: `{ count, ok, diagnostics: [{ lint, key, message,
   file, line, notes }], fixed_allowed }`, sorted by lint, then key.
2. **Summarise by lint**: a short table (lint, count, the notable keys),
   noting what counts on purpose (test directories in wide-directory and
   long-file). Ask which findings to work on unless the user said; suggest
   cycles and tangles first (they shape the rest), then field leaks.
3. **Explain each chosen finding**. Run text mode scoped to the module
   that holds it (`deslop <module>`) to get its picture, read the code at
   the sites in its notes, then give:
   - the problem in plain words: what a reader can't do (read the modules
     in some order, change the field's representation in one place, learn
     the module from a short interface);
   - a **holistic fix** that changes the design so the finding is gone for
     real, per the lint's "Fix" and "Not a fix" in `references/lints.md`.
     Never a move whose only point is to quiet the tool. If no honest fix
     is worth its cost, say so and suggest the allowlist instead;
   - a **before/after diagram**: ASCII in a code block, modules or things
     as boxes, uses as arrows, the cut tie or the field moving behind its
     type marked.
   Keep it short per finding; give details when asked.
4. **Apply only after the user agrees** to a specific fix. Change only what
   was agreed, then run the project's typecheck and tests.
5. **Rerun** deslop, scoped, then on the whole project, to confirm the
   finding is gone and nothing new appeared (a fix can grow another circle
   or leak). Report the counts before and after.
6. **Baseline for legacy code**: when there are more findings than the user
   will fix now, offer `--update-allow deslop.allow` (every current finding)
   and `--allow deslop.allow` from then on, in CI too: only new findings
   fail. When the footer says allowed entries are fixed, rerun
   `--update-allow` to tighten it. Never add entries to hide a new finding
   the user hasn't accepted as debt.
