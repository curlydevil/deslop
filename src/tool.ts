// The tool's name and version, as messages and reports write them.

import { readFileSync } from 'node:fs';

export const TOOL = 'deslop';

interface Manifest {
  version: string;
  homepage?: string;
}

/** `package.json`, two levels above `build/src/`. */
const manifest = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as Manifest;

export const VERSION: string = manifest.version;

/** Where to read about the tool, if the manifest says. */
export const HOMEPAGE: string | undefined = manifest.homepage;

/** A failure the user can act on: printed as `deslop: <message>`, exit code 2. */
export class ToolError extends Error {}
