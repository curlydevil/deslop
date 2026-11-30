// Runs of the command on a project on disk, in-process, with the real
// TypeScript frontend: what it writes, and the keys it reports.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { run } from '../../src/cli/run.js';
import { loadProjects } from '../../src/frontend/ts/load.js';

export interface Ran {
  code: number;
  stdout: string;
  stderr: string;
}

/** `deslop <words>`, run in `directory`. */
export function deslop(directory: string, words: readonly string[] = []): Ran {
  let stdout = '';
  let stderr = '';
  const code = run(words, {
    cwd: directory,
    env: {},
    stdoutIsTerminal: false,
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
    load: loadProjects,
  });
  return { code, stdout, stderr };
}

/** `lint key` for every report, as the allow file lists them, sorted. */
export function keys(directory: string, flags: readonly string[] = []): string[] {
  const scratch = mkdtempSync(join(tmpdir(), 'deslop-keys-'));
  try {
    const allow = join(scratch, 'keys.allow');
    const update = deslop(directory, ['--update-allow', allow, ...flags]);
    if (update.code !== 0) throw new Error(`exit ${update.code}: ${update.stderr}`);
    return readFileSync(allow, 'utf8')
      .split('\n')
      .filter((line) => line !== '' && !line.startsWith('#'))
      .sort();
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** A project of `files`, by path, written afresh for `test`. */
export function written(test: string, files: Record<string, string>): string {
  const root = join(tmpdir(), 'deslop-tests', test);
  rmSync(root, { recursive: true, force: true });
  for (const [path, text] of Object.entries(files)) write(root, path, text);
  return root;
}

export function write(root: string, path: string, text: string): void {
  const at = join(root, path);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, text);
}
