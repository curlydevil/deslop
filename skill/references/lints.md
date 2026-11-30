# The six lints

All six serve one idea from *A Philosophy of Software Design*: **deep
modules, narrow interfaces**. A reader should be able to understand one
module at a time, through a small interface that hides a lot. Seven (what a
reader holds in mind) is the recurring limit.

## Words the reports use

- **Module**: a file or a directory. Named `<package>::<path>`, the path
  without its extension, a last `index` and a leading `src/` dropped:
  `src/store/table.ts` in package `web` is `web::store::table`,
  `src/store/index.ts` is `web::store`. The package (each `package.json`) is
  the top module. Scopes and keys use these names.
- **Item**: a module-level declaration (class, interface, type alias, enum,
  function, `const`/`let`/`var`, a nameless `export default` as `default`),
  and the members of named classes, interfaces, enums and of a type alias's
  object type. Keys write members as `Type::member`, accessors as
  `Type::<get>x` / `Type::<set>x`. Not items: anything inside a function
  body, object-literal members, namespace members, class expressions.
- **Thing**: a type with all its members, a free function, or a module-level
  constant or variable. Whatever is initialized to something callable
  (`const f = memo(..)`, `watchDir = watch`) is a function.
- **Reference**: a name the checker resolves to an item. Type-only uses count
  (`import type` too): a cycle through types is a cycle for a reader.
  Imports and re-exports are not references; they are followed to the
  declaration, so routing a name through another file changes nothing.
- **Wrapper**: a forwarder (a function that only passes the call on) or an
  accessor (`get items() { return this._items }`, `setItems(x) { this.items
  = x }`). Uses are seen through wrappers to what they reach, and a
  wrapper's own body is nobody's use.
- **Test code** (`*.test.*`, `*.spec.*`, `*.stories.*`, `*.e2e.*`, anything
  under `test/`, `tests/`, `__tests__/`, `__mocks__/`, `e2e/`, `cypress/`,
  `testing/`) uses nothing: it never ties a cycle, leaks a field or shows a
  function. It does count in wide-directory and long-file, on purpose.

## module-cycle

**Flags** sibling modules (files or directories with the same parent) that
use each other's items in a circle, so there is no order to read them in.

**Rule**: any cycle, among the children of one module. A module and its own
descendants never form one (a directory's `index.ts` using its children and
back is fine). A method counts where it is written. Packages are never tied
to each other: one package is checked at a time.

**Reading it**: key = the members' names, sorted, joined by `,`. Notes: the
members, then one per tie, cheapest first: ``site: `a` uses `b` by 2
items: X, Y``. The picture draws the shortest circle through the cheapest
tie, marked `┃`: the tie with the fewest items, usually the place to cut.

**Fix** - decide which way the design should point (which module is lower,
more general, used by more), then cut the tie that goes against it:

- Move the item that lives in the wrong place: typically a type, constant
  or helper declared in the higher module but needed by the lower one. Move
  it down, or into a module of its own when it is a concept of its own.
- Invert the dependency: the lower module declares the interface or takes a
  callback or parameter; the higher module provides it.
- Pass values in (configuration, collaborators) instead of importing them.
- Merge the modules when they are one concept (and the result stays short).

**Not a fix**:

- A `shared`/`common`/`types` grab bag made only to break the edge. Extract
  only what is one concept, under a name a reader would look for.
- Moving items into the parent's `index.ts` just because parent and child
  never form a cycle.
- `import()` or `require()` inside a function, `any` casts or string-keyed
  lookups that hide the reference from the checker.

## tangle

**Flags** things that know each other in a circle (a strongly connected
group of uses), when written in more than one module, or when more than 7
even inside one module.

**Rule**: "written in" = the members' modules plus the modules of the
references that tie them, so moving a method or splitting a file alone
changes nothing. Things in the same tangle are insiders to each other's
fields (see field-leak).

**Reading it**: key = the members' full names, sorted. Notes: members,
`written in` (modules), then ties `` `A` knows `B` by N items: .. ``,
cheapest first. Picture as module-cycle.

**Fix**: the same moves at the level of things. Ask why the cheapest tie
exists: a type and a function that call each other across files, a class
whose method takes another class that refers back, callbacks registered
both ways, a "context" object everything reads.

- Invert with an interface or callback type declared beside the lower thing.
- Split a type that does two jobs, so one half no longer needs the other's
  world.
- When the members are one concept and at most 7, put them in one module:
  a small circle inside one module is readable as one unit.

**Not a fix**: piling a tangle of more than 7 into one file (still
reported), or merging unrelated things to make it local.

## field-leak

**Flags** code outside a type working on one of its fields, when the type
otherwise guards its fields. `private`, `#x` and `readonly` play no part:
what counts is who works on the field.

**Rule**: a type guards its fields when it keeps at least one field to
itself (nothing outside even reads it) and has a real method of its own (not
a wrapper) that uses its fields through `this`. Then every field with
outside uses that are not plain reads is reported. Insiders: the type
itself and things in the same tangle.

Working on a field (a leak):

- writing it: `q.head = 1`, `q.count++`, `delete q.x`;
- indexing it: `q.items[i]`, read or write;
- reaching into a non-scalar field: `q.items.push(x)`, `q.items.length`,
  `q.map.get(k)`;
- keeping or handing on a non-scalar field: `const items = q.items`,
  `return q.items`, `const { items } = q`, `q.items || []`, `f(q.items)`
  unless `items` is plain data;
- any of these through an accessor or a setter: `q.getItems().push(x)`
  where `getItems() { return this.items }`, `q.setItems(xs)`.

Not a leak:

- reading a scalar field (`string`, `number`, `boolean`, `bigint`,
  `symbol`, `null`, `undefined`, literal types, `Date`): `q.head`,
  `q.name.length`;
- testing or comparing any field: `if (q.items)`, `!q.items`, `q.x === y`,
  `q.x instanceof Y`, `a && q.items` inside a condition;
- lending plain data (arrays or tuples of scalars) whole for the moment:
  `sum(q.items)`, `[...q.items]`, `for (const x of q.items)`;
- calling the type's own methods.

**Reading it**: key = `<module>::<Type>::<field>`. Message: `` `T::f` is
known outside `T`: N places in M modules ``. Notes: each place and who works
there (`` `user`, through `wrapper` ``). Picture: the field with a count per
module, then `kept:` (fields nobody outside touches) and `also known
outside:` (other leaking fields).

**Fix** - tell, don't ask:

- Move the outside code's work into a method of the type, named for what
  the caller wants: `queue.push(x)`, `queue.isFull()`, `cart.total()`.
- When callers only read, return a copy or a result from a real method
  (`snapshot() { return [...this.items] }`), not the field itself.
- When the "type" is really a record that many modules fill and read, make
  it one: a plain type with no methods using `this` (then it guards nothing
  and is not reported), with the behavior in the module that owns it. Not
  half object, half record.
- When the outside code is part of the type's job, move it into the type.

**Not a fix**: a getter, `getX()` or setter that hands out or assigns the
same field (accessors are seen through); `private`/`#` plus an accessor;
copying the reference into a local first; `obj[key]` with a computed key or
an `any` cast to hide the access.

## shallow-module

**Flags** a package, or a module with child modules (in practice a
directory), whose interface is as big as what it hides: it shows more
functions than a reader holds in mind, and hides no more than it shows.

**Rule**: working functions = functions and methods with a body that are
not wrappers (a constructor called with `new` counts). A function is shown
by each enclosing judged module that something outside it uses it from.
Hidden = working functions inside minus shown. Shown functions are listed:
a method under its type, a free function under each type of the module it
uses, else on a list of its own. Reported when shown > 7, hidden <= shown,
and there are more than 7 lists or some list is longer than 7.

**Reading it**: key = the module. Message: `` `m` is shallow: it shows S of
its N functions ``. Notes: `shows K things: ..` and `` `T` shows K
functions: .. `` for each long list. Picture: bars for shows, hides and each
long list against the line at 7.

**Fix** - deepen it: more hidden behind fewer shown.

- Fewer, more powerful entry points: callers that call three functions in a
  row get one that does the whole job; many special cases become one
  general operation.
- Pull the callers' orchestration in: if outside code drives the module
  step by step, that logic belongs inside.
- Stop using helpers from outside that are details (the notes list who is
  shown; check the callers).
- Split by concept when the module is several unrelated things (each gets a
  short list of its own), not into arbitrary pieces.

**Not a fix**: re-exporting through an `index.ts` (followed, changes
nothing); a facade of forwarders (forwarders are not hidden work); dummy
hidden functions; splitting without a concept.

## wide-directory

**Flags** a directory holding more than 15 entries: source files deslop
reads plus subdirectories that hold some. Test files count.

**Reading it**: key = `dir/` (`./` for the project root). Notes list the
files and directories. Located at the directory's `index.ts` (or `.js`,
`.tsx`, ..) when it has one.

**Fix**: group files that belong together (one feature or concept, files
that change together) into subdirectories, each with an `index.ts` that
shows only what the rest needs. Prefer grouping by feature over by kind: a
`helpers/` bucket only moves the width one level down.

**Not a fix**: alphabetical or numbered buckets; merging unrelated files to
cut the count.

## long-file

**Flags** a file of more than 2000 lines, tests included.

**Fix**: split along its seams: one class or concept per file, cohesive
groups of functions together. A long file often wants to be a directory
module with an `index.ts`. Split test files by the subject under test.

**Not a fix**: reformatting to fewer lines, or `foo2.ts` with the second
half.

## The allowlist (a baseline for existing debt)

`deslop --update-allow deslop.allow` writes every current finding as
`<lint> <key>` lines; `deslop --allow deslop.allow` then reports only
findings no entry covers, so only new debt fails. An entry for a
module-cycle or tangle also covers a smaller circle of the same members, not
a bigger one. When entries cover nothing any more, the footer says how many
are fixed: rerun `--update-allow` to tighten the list. `#` lines are
comments.
