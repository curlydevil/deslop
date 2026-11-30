// Assembles the skill's runtime in `skill/dist/` from a fresh `build/`
// (`npm run skill` cleans and builds first): the compiled sources, a
// manifest with the one runtime dependency, and a lockfile cut from the
// repository's, so the skill's `npm ci` installs exactly what the tests ran
// with (`@typescript/typescript6` asks for `typescript@^6`, a range).
//
// The runtime keeps the repository's shape, `build/src/..` under its own
// `package.json`, because `tool.js` reads the version two levels up.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const built = join(root, 'build', 'src');
const dist = join(root, 'skill', 'dist');

if (!existsSync(join(built, 'cli', 'main.js'))) {
  throw new Error(`${relative(root, built)} is missing: run \`npm run skill\`, which builds first`);
}

const manifest = readJson(join(root, 'package.json'));
const lock = readJson(join(root, 'package-lock.json'));

rmSync(dist, { recursive: true, force: true });
copyScripts(built, join(dist, 'build', 'src'));
cpSync(join(root, 'NOTICE'), join(dist, 'NOTICE'));
writeJson(join(dist, 'package.json'), runtimeManifest(manifest));
writeJson(join(dist, 'package-lock.json'), runtimeLock(lock));
console.log(`wrote ${relative(root, dist)} (deslop ${manifest.version})`);

/** The repository's manifest less what only building and testing need. */
function runtimeManifest(manifest) {
  const kept = {
    name: manifest.name,
    version: manifest.version,
    description: manifest.description,
    license: manifest.license,
    type: manifest.type,
    private: true,
    engines: manifest.engines,
    bin: { deslop: 'build/src/cli/main.js' },
    dependencies: manifest.dependencies,
  };
  if (manifest.homepage !== undefined) kept.homepage = manifest.homepage;
  return kept;
}

/** The repository's lockfile less the development dependencies, so it matches `runtimeManifest`. */
function runtimeLock(lock) {
  const packages = {};
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (path === '') {
      const { devDependencies, ...rest } = entry;
      packages[path] = { ...rest, bin: { deslop: 'build/src/cli/main.js' } };
    } else if (entry.dev !== true) {
      packages[path] = entry;
    }
  }
  return { ...lock, packages };
}

/** Every `.js` below `from`, without source maps or the comments that point at them. */
function copyScripts(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name);
    if (entry.isDirectory()) {
      copyScripts(source, join(to, entry.name));
    } else if (entry.name.endsWith('.js')) {
      const text = readFileSync(source, 'utf8').replace(/\n\/\/# sourceMappingURL=\S+\s*$/, '\n');
      writeFileSync(join(to, entry.name), text);
    }
  }
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}
