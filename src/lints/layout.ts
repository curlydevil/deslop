// `wide-directory` and `long-file`: how the code is laid out in files. A
// reader takes in a directory by listing it and finds their way in a file by
// scrolling through it, so each has a most it holds. A directory's members
// are its source files and its directories that hold source files; a file's
// lines are all of them, blank and comment lines too; test code counts like
// any other. A directory concerns a package or module when one of its files
// is below it.

import type { Model, SourceFile } from '../model/model.js';
import type { NodeId } from '../model/tree.js';
import { compareStrings } from '../order.js';
import type { Diagnostic } from './diagnostic.js';
import { INDEX_FILE, inScope, listed } from './shared.js';

/** The most files and directories one directory holds. */
const MOST_MEMBERS = 15;

/** The most lines one file has. */
const MOST_LINES = 2_000;

export function checkLayout(model: Model, scope: NodeId | undefined): Diagnostic[] {
  const concerned = (file: SourceFile) => inScope(model.tree, scope, file.module);
  const diagnostics = model.files
    .filter((file) => file.lines > MOST_LINES && concerned(file))
    .map(longFile);
  // By directory, its members, and whether a file below it is in scope.
  const directories = new Map<string, { members: Set<string>; below: boolean }>();
  for (const file of model.files) {
    for (const [directory, member] of holders(file.path)) {
      let entry = directories.get(directory);
      if (entry === undefined) {
        entry = { members: new Set(), below: false };
        directories.set(directory, entry);
      }
      entry.members.add(member);
      entry.below ||= concerned(file);
    }
  }
  for (const directory of [...directories.keys()].sort(compareStrings)) {
    const { members, below } = directories.get(directory)!;
    if (below && members.size > MOST_MEMBERS) {
      diagnostics.push(wideDirectory(model, directory, [...members].sort(compareStrings)));
    }
  }
  return diagnostics;
}

/**
 * Each directory that holds `path`, outermost first, `""` for the root, with
 * the member it holds `path` by: `src/lint/cycles.rs` is in the root by
 * `src/`, in `src` by `lint/`, and in `src/lint` by `cycles.rs`.
 */
export function holders(path: string): [string, string][] {
  const ends: number[] = [];
  for (let at = path.indexOf('/'); at >= 0; at = path.indexOf('/', at + 1)) ends.push(at + 1);
  ends.push(path.length);
  const out: [string, string][] = [];
  let start = 0;
  for (const end of ends) {
    out.push([path.slice(0, Math.max(start - 1, 0)), path.slice(start, end)]);
    start = end;
  }
  return out;
}

function longFile(file: SourceFile): Diagnostic {
  return {
    lint: 'long-file',
    key: file.path,
    message: `\`${file.path}\` is long: it has ${file.lines} lines, more than ${MOST_LINES}`,
    location: { file: file.path, line: 1 },
    notes: [],
    picture: { kind: 'Bar', label: 'lines', length: file.lines, most: MOST_LINES },
  };
}

/** The report of `directory`, which holds `members`, sorted. */
function wideDirectory(model: Model, directory: string, members: string[]): Diagnostic {
  const inside = directory === '' ? '' : `${directory}/`;
  const shown = directory === '' ? './' : inside;
  const directories = members.filter((member) => member.endsWith('/'));
  const files = members.filter((member) => !member.endsWith('/'));
  const notes = (
    [
      [files, 'file', 'files'],
      [directories, 'directory', 'directories'],
    ] as const
  )
    .filter(([names]) => names.length > 0)
    .map(([names, one, many]) => `${names.length} ${names.length === 1 ? one : many}: ${listed(names)}`);
  // The file that declares its modules: in it (`mod.rs`, `index.ts`), or beside it.
  const beside = `${directory}.rs`;
  const own = ['mod.rs', 'lib.rs', 'main.rs'].find((name) => members.includes(name)) ??
    files.find((name) => INDEX_FILE.test(name));
  const declaring =
    own !== undefined
      ? `${inside}${own}`
      : directory !== '' && model.files.some((file) => file.path === beside)
        ? beside
        : undefined;
  return {
    lint: 'wide-directory',
    key: shown,
    message: `\`${shown}\` is wide: it holds ${members.length} files and directories, more than ${MOST_MEMBERS}`,
    location: declaring === undefined ? undefined : { file: declaring, line: 1 },
    notes,
    picture: { kind: 'Bar', label: 'holds', length: members.length, most: MOST_MEMBERS },
  };
}
