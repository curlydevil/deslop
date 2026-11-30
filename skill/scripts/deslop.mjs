#!/usr/bin/env node
// Runs deslop from this skill: `node scripts/deslop.mjs [arguments]`, in the
// project to check. The first run installs its one dependency, the
// TypeScript 6 compiler API, with `npm ci` from the skill's lockfile: in the
// skill's own `dist/` when that can be written, else in a copy under the
// user's cache directory, as skills are often installed read-only. npm's
// output goes to stderr, so `--json` and `--sarif` stay clean on stdout.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAIN = join('build', 'src', 'cli', 'main.js');
/** Written into `node_modules` once `npm ci` succeeds: the install it was for. */
const MARK = join('node_modules', '.deslop-installed');

const major = Number(process.versions.node.split('.')[0]);
if (major < 22) fail(`needs Node 22 or later; this is ${process.version}`);

const bundled = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (!existsSync(join(bundled, MAIN))) fail(`${bundled} has no build; run \`npm run skill\` in the deslop repository`);

const stamp = digest(join(bundled, 'package.json'), join(bundled, 'package-lock.json'));
const home = installedAt();
await import(pathToFileURL(join(home, MAIN)).href);

/** Where an install of this skill's runtime is ready, installing it first if need be. */
function installedAt() {
  if (ready(bundled)) return bundled;
  const cache = join(process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), 'deslop-skill', stamp);
  if (ready(cache)) {
    // Same dependencies; the code may still have been rebuilt since.
    copy(join(bundled, 'build'), join(cache, 'build'));
    return cache;
  }
  if (writable(bundled)) {
    if (install(bundled, true)) return bundled;
    process.stderr.write(`deslop: could not install into ${bundled}; using a copy in ${cache}\n`);
  }
  rmSync(cache, { recursive: true, force: true });
  copy(bundled, cache);
  if (!install(cache, false)) fail(`npm ci failed in ${cache}; is the npm registry reachable?`);
  return cache;
}

function ready(dir) {
  try {
    return readFileSync(join(dir, MARK), 'utf8') === stamp;
  } catch {
    return false;
  }
}

function writable(dir) {
  try {
    accessSync(dir, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether `npm ci` succeeded in `dir`. A `quiet` attempt keeps npm's errors
 * to itself: a folder that only looked writable falls back to the cache.
 */
function install(dir, quiet) {
  process.stderr.write(`deslop: first run: installing @typescript/typescript6 with npm ci in ${dir} (about 25 MB)\n`);
  const windows = process.platform === 'win32';
  const result = spawnSync(
    windows ? 'npm.cmd' : 'npm',
    ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--no-update-notifier', '--loglevel=error'],
    { cwd: dir, stdio: ['ignore', quiet ? 'ignore' : 2, quiet ? 'ignore' : 2], shell: windows },
  );
  if (result.error) fail(`could not run npm: ${result.error.message}`);
  if (result.status !== 0) return false;
  writeFileSync(join(dir, MARK), stamp);
  return true;
}

/** `from` into `to` less `node_modules`, as new files: copying modes would keep a read-only skill's copy read-only. */
function copy(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const source = join(from, entry.name);
    if (entry.isDirectory()) copy(source, join(to, entry.name));
    else writeFileSync(join(to, entry.name), readFileSync(source));
  }
}

function digest(...paths) {
  const hash = createHash('sha256');
  for (const path of paths) hash.update(readFileSync(path));
  return hash.digest('hex').slice(0, 16);
}

function fail(message) {
  process.stderr.write(`deslop: ${message}\n`);
  process.exit(2);
}
