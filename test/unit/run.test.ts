import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { type Environment, run } from '../../src/cli/run.js';
import type { Loader, Project } from '../../src/frontend/project.js';
import type { Model } from '../../src/model/model.js';
import { ToolError, VERSION } from '../../src/tool.js';
import { Sample } from '../support/sample.js';

/** A package `p` whose modules `kinds` and `socket` use each other. */
function cyclic(): Model {
  const sample = new Sample();
  const [kinds, socket] = [sample.module('kinds'), sample.module('socket')];
  const open = sample.item(socket, 'open', 'Function');
  const limit = sample.item(socket, 'LIMIT', 'Constant');
  const stream = sample.item(kinds, 'Stream', 'Type');
  const fits = sample.item(kinds, 'fits', 'Function');
  sample.refer(open, stream);
  sample.refer(fits, limit);
  return sample.model;
}

function clean(): Model {
  const sample = new Sample();
  sample.module('kinds');
  return sample.model;
}

const project = (name: string, model: () => Model): Project => ({
  language: 'typescript',
  describe: () => `${name} (typescript)`,
  model,
});

interface Ran {
  code: number;
  stdout: string;
  stderr: string;
}

function ran(words: string[], load: Loader, env: Record<string, string> = {}): Ran {
  let stdout = '';
  let stderr = '';
  const environment: Environment = {
    cwd: '/work',
    env,
    stdoutIsTerminal: false,
    stdout: (text) => (stdout += text),
    stderr: (text) => (stderr += text),
    load,
  };
  const code = run(words, environment);
  return { code, stdout, stderr };
}

const one = (model: () => Model): Loader => () => [project('.', model)];

test('nothing to report exits 0, a report exits 1', () => {
  const ok = ran([], one(clean));
  assert.deepEqual(ok, { code: 0, stdout: 'deslop: ok\n', stderr: '' });
  const reported = ran([], one(cyclic));
  assert.equal(reported.code, 1);
  assert.match(reported.stdout, /^error\[module-cycle\]: 2 modules in `p` use each other in a circle\n/);
  assert.match(reported.stdout, /deslop: 1 error, well done!\n$/);
});

test('the loader is told where the run starts and which language was asked for', () => {
  const asked: unknown[] = [];
  ran(['--language', 'javascript'], (start, language) => {
    asked.push([start, language]);
    return [project('.', clean)];
  });
  assert.deepEqual(asked, [['/work', 'javascript']]);
});

test('json and sarif go to stdout, color only where it is wanted', () => {
  const json = JSON.parse(ran(['--json'], one(cyclic)).stdout);
  assert.equal(json.count, 1);
  assert.equal(json.diagnostics[0].key, 'p::kinds,p::socket');
  const sarif = JSON.parse(ran(['--sarif'], one(cyclic)).stdout);
  assert.equal(sarif.runs[0].results[0].ruleId, 'module-cycle');
  assert.doesNotMatch(ran([], one(cyclic)).stdout, /\u001b\[/);
  assert.match(ran([], one(cyclic), { FORCE_COLOR: '1' }).stdout, /\u001b\[1;31merror/);
});

test('a scope names a package or module, in any project that has it', () => {
  assert.equal(ran(['p::kinds'], one(cyclic)).code, 1);
  // Neither member of the cycle is in `p::nothing`'s scope: it does not resolve at all.
  const missing = ran(['p::nothing'], one(cyclic));
  assert.equal(missing.code, 2);
  assert.equal(missing.stderr, 'deslop: p::nothing: no such package or module\n');
  const two: Loader = () => [project('api', clean), project('web', cyclic)];
  const scoped = ran(['p::socket'], two);
  assert.equal(scoped.code, 1);
  assert.equal(scoped.stderr, 'deslop: checking api (typescript)\ndeslop: checking web (typescript)\n');
});

test('reports of several projects are put together and sorted', () => {
  const two: Loader = () => [project('web', cyclic), project('api', cyclic)];
  const json = JSON.parse(ran(['--json'], two).stdout);
  assert.equal(json.count, 2);
});

test('update-allow records the debt, and allow suppresses it until it is fixed', () => {
  const directory = mkdtempSync(join(tmpdir(), 'deslop-run-'));
  const path = join(directory, 'debt.allow');
  const update = ran(['--update-allow', path], one(cyclic));
  assert.equal(update.code, 0);
  assert.equal(update.stdout, '');
  assert.equal(update.stderr, `deslop: wrote 1 entries to ${path}\n`);
  assert.match(readFileSync(path, 'utf8'), /^module-cycle p::kinds,p::socket$/m);

  assert.deepEqual(ran(['--allow', path], one(cyclic)), { code: 0, stdout: 'deslop: ok\n', stderr: '' });
  const fixed = ran(['--allow', path], one(clean));
  assert.equal(fixed.code, 0);
  assert.match(fixed.stdout, /^note: 1 allowed entry in .*debt\.allow are now fixed/);
  const json = JSON.parse(ran(['--allow', path, '--json'], one(clean)).stdout);
  assert.equal(json.fixed_allowed, 1);
  assert.equal(json.allow_path, path);

  const missing = ran(['--allow', join(directory, 'none.allow')], one(clean));
  assert.equal(missing.code, 2);
  assert.match(missing.stderr, /^deslop: .*none\.allow: /);
});

test('usage errors, tool errors and bugs exit 2 and say what went wrong', () => {
  const usage = ran(['--bogus'], one(clean));
  assert.equal(usage.code, 2);
  assert.match(usage.stderr, /^deslop: unexpected argument '--bogus'\nusage: deslop /);
  const tool = ran([], () => {
    throw new ToolError('no package.json or tsconfig.json with sources below /work');
  });
  assert.deepEqual(tool, {
    code: 2,
    stdout: '',
    stderr: 'deslop: no package.json or tsconfig.json with sources below /work\n',
  });
  const bug = ran([], () => {
    throw new TypeError('boom');
  });
  assert.equal(bug.code, 2);
  assert.match(bug.stderr, /^deslop: internal error: TypeError: boom/);
});

test('help and version print and exit 0 without loading anything', () => {
  const never: Loader = () => {
    throw new Error('loaded');
  };
  const help = ran(['--help'], never);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /^usage: deslop /);
  assert.deepEqual(ran(['-V'], never), { code: 0, stdout: `deslop ${VERSION}\n`, stderr: '' });
});
