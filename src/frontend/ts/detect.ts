// Which TypeScript and JavaScript projects are below the directory a run
// starts in. One walk of the tree finds them by their manifests:
// `package.json`, or `tsconfig.json` outside any `package.json` project. A
// project holds the source files below it, less those of a project nested in
// it, so each package of a monorepo is a project of its own. Dependencies,
// build output, hidden directories, test data and generated files are no
// one's sources. A project with no sources of its own, such as one whose only
// JavaScript is its tools' configuration, is left out.

import { closeSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

import { compareStrings } from '../../order.js';
import { withSlashes } from '../../paths.js';
import { ToolError } from '../../tool.js';
import { LANGUAGES, type Language } from '../project.js';

export interface Detected {
  language: Language;
  /** Absolute. */
  root: string;
  /** `root` relative to where the run started, `/`-separated, ending in `/`; empty for there. */
  prefix: string;
  /** Its source files, relative to `root`, `/`-separated, in the walk's order. */
  files: string[];
}

/** Directories that hold no one's sources: dependencies, build output, caches, and test data. */
const SKIPPED = new Set([
  'node_modules',
  'bower_components',
  'jspm_packages',
  'site-packages',
  '__pycache__',
  '__generated__',
  'target',
  'dist',
  'build',
  'out',
  'coverage',
  'htmlcov',
  'fixtures',
  '__fixtures__',
  'testdata',
  '__snapshots__',
]);

/** The projects below `start`, of `language` or of both; throws `ToolError` when there are none. */
export function detect(start: string, language: Language | undefined): Detected[] {
  const found: Detected[] = [];
  walk(found, start, start, undefined, true);
  let projects = found.filter(hasSources);
  if (language !== undefined) {
    projects = projects.filter((project) => project.language === language);
    if (projects.length === 0) {
      // Asked for by name: the start is the project, manifest or not.
      const loose = looseProject(start, language);
      if (loose !== undefined) projects.push(loose);
    }
  }
  projects.sort(
    (a, b) =>
      compareStrings(a.prefix, b.prefix) || LANGUAGES.indexOf(a.language) - LANGUAGES.indexOf(b.language),
  );
  if (projects.length === 0) {
    const missing =
      language === undefined
        ? 'no package.json or tsconfig.json with sources below it'
        : `no ${language} source files below it`;
    throw new ToolError(`${start}: ${missing}`);
  }
  return projects;
}

/**
 * Adds the projects below `directory`, when `manifests` makes them, and the
 * source files of each; `owner` is the project, by its place in `found`,
 * that holds `directory`'s files.
 */
function walk(
  found: Detected[],
  start: string,
  directory: string,
  owner: number | undefined,
  manifests: boolean,
): void {
  const has = (name: string) => manifests && isFile(join(directory, name));
  if (has('package.json') || (owner === undefined && has('tsconfig.json'))) {
    // JavaScript until a TypeScript file is found.
    found.push({ language: 'javascript', root: directory, prefix: prefix(start, directory), files: [] });
    owner = found.length - 1;
  }
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    throw new ToolError(`cannot read ${directory}: ${error instanceof Error ? error.message : String(error)}`);
  }
  entries.sort((a, b) => compareStrings(a.name, b.name));
  for (const entry of entries) {
    const path = join(directory, entry.name);
    // Not through symbolic links, which can loop.
    if (entry.isDirectory()) {
      if (!skippedDirectory(entry.name, path)) walk(found, start, path, owner, manifests);
    } else if (entry.isFile() && owner !== undefined) {
      addFile(found[owner]!, path, entry.name);
    }
  }
}

function addFile(project: Detected, path: string, name: string): void {
  const family = familyOf(name);
  if (family === undefined || generated(path, name)) return;
  project.files.push(withSlashes(relative(project.root, path), sep));
  if (family === 'typescript') project.language = 'typescript';
}

/** A project of `language` at `start` itself, with every source file below it. */
function looseProject(start: string, language: Language): Detected | undefined {
  const found: Detected[] = [{ language: 'javascript', root: start, prefix: '', files: [] }];
  walk(found, start, start, 0, false);
  const project = found[0]!;
  return project.language === language && hasSources(project) ? project : undefined;
}

/** Whether `project` has files other than its tools' configuration, `vite.config.ts` or `eslint.config.js`. */
function hasSources(project: Detected): boolean {
  return project.files.some((file) => !basename(file).includes('.config.'));
}

function skippedDirectory(name: string, path: string): boolean {
  return (
    name.startsWith('.') ||
    SKIPPED.has(name) ||
    // A Python virtual environment, whatever it is called.
    isFile(join(path, 'pyvenv.cfg'))
  );
}

/** The language a file's name says it is source of, if any. */
export function familyOf(name: string): Language | undefined {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return undefined;
  switch (name.slice(dot + 1)) {
    case 'ts':
    case 'tsx':
    case 'mts':
    case 'cts':
      // `x.d.ts`: types only, mostly written by tools.
      return ['.d.ts', '.d.mts', '.d.cts'].some((end) => name.endsWith(end)) ? undefined : 'typescript';
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return 'javascript';
    default:
      return undefined;
  }
}

/**
 * Whether a tool wrote the file: by its name (`x.min.js`, `x.generated.ts`,
 * `x_pb.js`), or by a marker in its first lines (`@generated`, `DO NOT EDIT`).
 */
function generated(path: string, name: string): boolean {
  const byName =
    name.includes('.min.') ||
    name.includes('.generated.') ||
    name.endsWith('_pb2.py') ||
    name.endsWith('_pb2_grpc.py') ||
    name.includes('_pb.') ||
    name.includes('.pb.');
  return byName || headSaysGenerated(path);
}

function headSaysGenerated(path: string): boolean {
  const head = Buffer.alloc(512);
  let read = 0;
  try {
    const file = openSync(path, 'r');
    try {
      read = readSync(file, head, 0, head.length, 0);
    } finally {
      closeSync(file);
    }
  } catch {
    return false;
  }
  const lines = head.subarray(0, read).toString('utf8').toLowerCase().split('\n').slice(0, 5);
  return lines.some(
    (line) =>
      line.includes('@generated') ||
      line.includes('do not edit') ||
      line.includes('auto-generated') ||
      line.includes('autogenerated') ||
      line.includes('code generated by'),
  );
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** `root` relative to `start`, `/`-separated and ending in `/`; empty for `start`. */
function prefix(start: string, root: string): string {
  const path = withSlashes(relative(start, root), sep);
  return path === '' ? '' : `${path}/`;
}
