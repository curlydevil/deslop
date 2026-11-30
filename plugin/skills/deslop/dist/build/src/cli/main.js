#!/usr/bin/env node
// The `deslop` command.
import { loadProjects } from '../frontend/ts/load.js';
import { run } from './run.js';
process.exitCode = run(process.argv.slice(2), {
    cwd: process.cwd(),
    env: process.env,
    stdoutIsTerminal: process.stdout.isTTY === true,
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    load: loadProjects,
});
