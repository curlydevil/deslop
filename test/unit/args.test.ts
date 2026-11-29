import { test } from 'node:test';
import assert from 'node:assert/strict';

import { type Options, parseArguments } from '../../src/cli/args.js';

function options(words: string[]): Options {
  const parsed = parseArguments(words);
  if (parsed.kind !== 'run') throw new Error(`not a run: ${JSON.stringify(parsed)}`);
  return parsed.options;
}

function error(words: string[]): string {
  const parsed = parseArguments(words);
  if (parsed.kind !== 'error') throw new Error(`no error for ${JSON.stringify(words)}`);
  return parsed.message;
}

test('no flags choose the defaults', () => {
  assert.deepEqual(options(['web']), {
    scope: 'web',
    language: undefined,
    allow: undefined,
    updateAllow: undefined,
    format: 'text',
  });
  assert.equal(options([]).scope, undefined);
});

test('a value follows its flag, or an equals sign in it', () => {
  for (const words of [
    ['web', '--allow', 'a.allow'],
    ['--allow=a.allow', 'web'],
  ]) {
    const parsed = options(words);
    assert.equal(parsed.scope, 'web');
    assert.equal(parsed.allow, 'a.allow');
  }
  for (const words of [['--update-allow', 'b.allow'], ['--update-allow=b.allow']]) {
    assert.equal(options(words).updateAllow, 'b.allow');
  }
});

test('json and sarif are formats, one at a time', () => {
  assert.equal(options(['--json', 'web']).format, 'json');
  assert.equal(options(['--sarif']).format, 'sarif');
  assert.equal(error(['--json', '--json']), "'--json' cannot be given more than once");
  assert.equal(error(['--json', '--sarif']), "'--json' and '--sarif' cannot be given together");
  assert.equal(error(['--sarif', '--json']), "'--json' and '--sarif' cannot be given together");
});

test('a language is chosen by name, or found', () => {
  assert.equal(options([]).language, undefined);
  assert.equal(options(['--language', 'auto']).language, undefined);
  assert.equal(options(['--language=typescript', 'web']).language, 'typescript');
  assert.equal(options(['--language', 'javascript']).language, 'javascript');
  assert.equal(
    error(['--language', 'rust']),
    "unknown language 'rust': expected typescript, javascript or auto",
  );
  assert.equal(
    error(['--language', 'typescript', '--language', 'javascript']),
    "'--language' cannot be given more than once",
  );
});

test('help and version are read only on their own', () => {
  for (const word of ['-h', '--help', 'help']) assert.equal(parseArguments([word]).kind, 'help');
  for (const word of ['-V', '--version', 'version']) assert.equal(parseArguments([word]).kind, 'version');
  assert.equal(error(['--help', 'web']), "unexpected argument '--help'");
  // `help` beside another word is a scope, and a second scope is an error.
  assert.equal(error(['help', 'web']), "unexpected argument 'web'");
});

test('what the original would reject is an error', () => {
  const cases: [string[], string][] = [
    [['--allow'], "'--allow' needs a value"],
    [['--allow', '--json'], "'--allow' needs a value"],
    [['--allow='], "'--allow' needs a path"],
    [['--update-allow='], "'--update-allow' needs a path"],
    [['--allow', 'a', '--allow', 'b'], "'--allow' cannot be given more than once"],
    [['--allow', 'a', '--update-allow', 'b'], "'--allow' and '--update-allow' cannot be given together"],
    [['--json', '--update-allow', 'a'], "'--json' and '--update-allow' cannot be given together"],
    [['--sarif', '--update-allow', 'a'], "'--sarif' and '--update-allow' cannot be given together"],
    [['--sarif=true'], "'--sarif' takes no value: 'true'"],
    [['--release'], "unexpected argument '--release'"],
    [['--target', 'x86_64'], "unexpected argument '--target'"],
    [['-p', 'web'], "unexpected argument '-p'"],
    [['web', 'api'], "unexpected argument 'api'"],
    [['--language'], "'--language' needs a value"],
  ];
  for (const [words, message] of cases) assert.equal(error(words), message, words.join(' '));
});
