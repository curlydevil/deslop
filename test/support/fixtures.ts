// Fixture projects for end-to-end tests: a base project in
// `test/fixtures/<family>`, and variants in `test/variants/<family>/<variant>`
// that hold only the files they change. A test runs in a fresh copy of the
// base with the variant's files written over it.

import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The repository's root: tests run from `build/test/support/`. */
export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));

const FIXTURES = join(ROOT, 'test', 'fixtures');
const VARIANTS = join(ROOT, 'test', 'variants');

/** A fresh copy of `family`'s fixture, with `variant`'s files over it, named `test`. */
export function project(family: string, variant?: string, test?: string): string {
  const name = test ?? `${family}-${variant ?? 'base'}`;
  const copy = join(tmpdir(), 'deslop-tests', name);
  rmSync(copy, { recursive: true, force: true });
  mkdirSync(copy, { recursive: true });
  const base = join(FIXTURES, family);
  if (!existsSync(base)) {
    throw new Error(`no fixture ${family}`);
  }
  cpSync(base, copy, { recursive: true });
  if (variant !== undefined) {
    const overlay = join(VARIANTS, family, variant);
    if (!existsSync(overlay)) {
      throw new Error(`no variant ${family}/${variant}`);
    }
    cpSync(overlay, copy, { recursive: true, force: true });
  }
  return copy;
}
