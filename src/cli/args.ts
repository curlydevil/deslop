// The command line, read as cargo reads its own: a flag's value is the next
// word, or follows `=` in the flag's own word (`--allow=debt.allow`).

import { LANGUAGES, type Language } from '../frontend/project.js';
import { TOOL } from '../tool.js';

export type Format = 'text' | 'json' | 'sarif';

export interface Options {
  scope: string | undefined;
  /** `undefined` for every language found. */
  language: Language | undefined;
  allow: string | undefined;
  updateAllow: string | undefined;
  format: Format;
}

export type Parsed =
  | { kind: 'help' }
  | { kind: 'version' }
  | { kind: 'run'; options: Options }
  | { kind: 'error'; message: string };

export function usage(): string {
  return `\
usage: ${TOOL} [package_or_module] [--language <language>] [--allow <path>]
       [--update-allow <path>] [--json | --sarif]

Runs architectural lints (module-cycle, tangle, field-leak, shallow-module,
wide-directory, long-file) on the TypeScript and JavaScript projects found
here: each package of a monorepo on its own.

options:
  <package_or_module>          check only one package or module (e.g. web::store)
  --language <language>        typescript, javascript, or auto (the default)
  --allow <path>               suppress listed existing debt; new errors still fail
  --update-allow <path>        write current diagnostics to <path>
  --json                       write diagnostics as JSON to stdout
  --sarif                      write diagnostics as SARIF 2.1.0 to stdout
  -V, --version                print the version and exit
  -h, --help                   print this help and exit

A flag's value is the next word, or follows \`=\`: \`--allow=debt.allow\`.
`;
}

/** The flags, and whether each takes a value. */
const FLAGS = new Map<string, boolean>([
  ['--language', true],
  ['--allow', true],
  ['--update-allow', true],
  ['--json', false],
  ['--sarif', false],
]);

export function parseArguments(words: readonly string[]): Parsed {
  if (words.length === 1) {
    const [only] = words;
    if (only === '-h' || only === '--help' || only === 'help') return { kind: 'help' };
    if (only === '-V' || only === '--version' || only === 'version') return { kind: 'version' };
  }
  try {
    return { kind: 'run', options: parseOptions(words) };
  } catch (error) {
    if (error instanceof UsageError) return { kind: 'error', message: error.message };
    throw error;
  }
}

class UsageError extends Error {}

function parseOptions(words: readonly string[]): Options {
  const options: Options = {
    scope: undefined,
    language: undefined,
    allow: undefined,
    updateAllow: undefined,
    format: 'text',
  };
  const given = new Set<string>();
  for (let at = 0; at < words.length; at++) {
    const word = words[at]!;
    if (!word.startsWith('-')) {
      if (options.scope !== undefined) throw new UsageError(`unexpected argument '${word}'`);
      options.scope = word;
      continue;
    }
    const equals = word.indexOf('=');
    const flag = equals < 0 ? word : word.slice(0, equals);
    const attached = equals < 0 ? undefined : word.slice(equals + 1);
    const takesValue = FLAGS.get(flag);
    if (takesValue === undefined) throw new UsageError(`unexpected argument '${word}'`);
    if (given.has(flag)) throw new UsageError(`'${flag}' cannot be given more than once`);
    given.add(flag);
    let value = '';
    if (takesValue) {
      if (attached !== undefined) {
        value = attached;
      } else {
        const next = words[at + 1];
        if (next === undefined || next.startsWith('-')) throw new UsageError(`'${flag}' needs a value`);
        value = next;
        at += 1;
      }
    } else if (attached !== undefined) {
      throw new UsageError(`'${flag}' takes no value: '${attached}'`);
    }
    switch (flag) {
      case '--language':
        options.language = parseLanguage(value);
        break;
      case '--allow':
        if (value === '') throw new UsageError("'--allow' needs a path");
        options.allow = value;
        break;
      case '--update-allow':
        if (value === '') throw new UsageError("'--update-allow' needs a path");
        options.updateAllow = value;
        break;
      case '--json':
      case '--sarif': {
        const format = flag === '--json' ? 'json' : 'sarif';
        if (options.format !== 'text') {
          throw new UsageError("'--json' and '--sarif' cannot be given together");
        }
        options.format = format;
        break;
      }
    }
  }
  if (options.allow !== undefined && options.updateAllow !== undefined) {
    throw new UsageError("'--allow' and '--update-allow' cannot be given together");
  }
  if (options.updateAllow !== undefined && options.format !== 'text') {
    throw new UsageError(`'--${options.format}' and '--update-allow' cannot be given together`);
  }
  return options;
}

function parseLanguage(name: string): Language | undefined {
  if (name === 'auto') return undefined;
  if ((LANGUAGES as readonly string[]).includes(name)) return name as Language;
  throw new UsageError(`unknown language '${name}': expected ${LANGUAGES.join(', ')} or auto`);
}
