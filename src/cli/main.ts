#!/usr/bin/env node
// The `deslop` command.

import type { Loader } from '../frontend/project.js';
import { ToolError } from '../tool.js';
import { run } from './run.js';

/** Until the TypeScript frontend lands (P3), there is nothing to load. */
const load: Loader = () => {
  throw new ToolError('the TypeScript frontend is not built yet');
};

process.exitCode = run(process.argv.slice(2), {
  cwd: process.cwd(),
  env: process.env,
  stdoutIsTerminal: process.stdout.isTTY === true,
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  load,
});
