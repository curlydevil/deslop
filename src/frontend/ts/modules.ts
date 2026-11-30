// A project is its model's one package, and its files are its modules, as
// the language names them: `store::table` for `src/store/table.ts`. A
// leading `src` is no level, and `index.ts` is its directory's module, as
// `mod.rs` is.

import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/** The name a project's package goes by in reports: `name` in its `package.json`, else its directory's. */
export function packageName(root: string): string {
  const name = declaredName(join(root, 'package.json')) ?? (basename(root) || 'project');
  // As the original writes it, where a space would end a SCIP symbol's field.
  return name.replace(/\s/gu, '-');
}

function declaredName(path: string): string | undefined {
  try {
    const manifest: unknown = JSON.parse(readFileSync(path, 'utf8'));
    const name = (manifest as { name?: unknown } | null)?.name;
    return typeof name === 'string' && name !== '' ? name : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The module of the file at `path`, relative to its project's root, below
 * the package `pkg`: without a file's extension, a last `index`, a leading
 * `src`, or a first directory of the package's own name (`boot/` of the
 * project `boot`, its root, as `lib.rs` is a crate's).
 */
export function modulePath(path: string, pkg: string): string[] {
  const parts = path.split('/');
  const last = parts.length - 1;
  const dot = parts[last]!.lastIndexOf('.');
  if (dot >= 0) parts[last] = parts[last]!.slice(0, dot);
  if (parts[parts.length - 1] === 'index') parts.pop();
  if (parts[0] === 'src') parts.shift();
  // The package as code imports it: `my_app` for `my-app`.
  const imported = pkg.replaceAll('-', '_').toLowerCase();
  if (parts.length > 0 && parts[0]!.toLowerCase() === imported) parts.shift();
  return parts;
}

/** Its lines as Rust counts them: a last line need not end in a newline, and an empty text has none. */
export function lineCount(text: string): number {
  if (text === '') return 0;
  let lines = 0;
  for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) lines++;
  return text.endsWith('\n') ? lines : lines + 1;
}
