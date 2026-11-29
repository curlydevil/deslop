// The allowlist: existing architectural debt, one `<lint> <key>` per line,
// sorted. An entry suppresses the report it names; fixing it never fails
// the check, and a report not listed does.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { type Diagnostic, type Lint, lintOrder, parseLint } from '../lints/diagnostic.js';
import { compareStrings } from '../order.js';
import { TOOL, ToolError } from '../tool.js';

export class AllowList {
  private constructor(private readonly entries: [Lint, string][]) {}

  static fromDiagnostics(diagnostics: readonly Diagnostic[]): AllowList {
    return AllowList.of(diagnostics.map((d) => [d.lint, d.key]));
  }

  /** The entries `text` lists, or the 1-based number of its first line that is no entry. */
  static parse(text: string): AllowList | number {
    const entries: [Lint, string][] = [];
    const lines = text.split('\n');
    if (lines[lines.length - 1] === '') lines.pop();
    for (const [index, line] of lines.entries()) {
      const trimmed = line.trim();
      if (trimmed === '' || trimmed.startsWith('#')) continue;
      const space = trimmed.indexOf(' ');
      if (space < 0) return index + 1;
      const lint = parseLint(trimmed.slice(0, space));
      const key = trimmed.slice(space + 1).trim();
      if (lint === undefined || key === '') return index + 1;
      entries.push([lint, key]);
    }
    return AllowList.of(entries);
  }

  static read(path: string): AllowList {
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch (error) {
      throw new ToolError(`${path}: ${(error as Error).message}`);
    }
    const parsed = AllowList.parse(text);
    if (typeof parsed === 'number') throw new ToolError(`${path}:${parsed}: invalid allowlist entry`);
    return parsed;
  }

  write(path: string): void {
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, this.toText());
    } catch (error) {
      throw new ToolError(`${path}: ${(error as Error).message}`);
    }
  }

  toText(): string {
    let out =
      `# Existing architectural debt suppressed by \`${TOOL} --allow\`.\n` +
      '# Fixing an entry here never fails CI; new issues not listed here fail.\n';
    for (const [lint, key] of this.entries) out += `${lint} ${key}\n`;
    return out;
  }

  isAllowed(diagnostic: Diagnostic): boolean {
    return this.entries.some(([lint, key]) => covers(lint, key, diagnostic));
  }

  /** How many entries name no report in `diagnostics` any more. */
  fixedCount(diagnostics: readonly Diagnostic[]): number {
    return this.entries.filter(([lint, key]) => !diagnostics.some((d) => covers(lint, key, d))).length;
  }

  /** Deduplicated and sorted by lint, then key. */
  private static of(entries: [Lint, string][]): AllowList {
    const unique = new Map<string, [Lint, string]>();
    for (const entry of entries) unique.set(`${entry[0]} ${entry[1]}`, entry);
    const sorted = [...unique.values()].sort(
      ([lintA, keyA], [lintB, keyB]) => lintOrder(lintA) - lintOrder(lintB) || compareStrings(keyA, keyB),
    );
    return new AllowList(sorted);
  }
}

/**
 * Whether the entry `lint key` allows `diagnostic`. Shrinking an allowed
 * circle is an improvement, never a new error, so an entry allows every
 * tangle or module cycle whose members are among its own.
 */
function covers(lint: Lint, key: string, diagnostic: Diagnostic): boolean {
  if (diagnostic.lint !== lint) return false;
  if (diagnostic.key === key) return true;
  if (lint !== 'tangle' && lint !== 'module-cycle') return false;
  const allowed = new Set(members(key));
  return members(diagnostic.key).every((member) => allowed.has(member));
}

/** The members a circle's key lists. A member's own commas are inside brackets and split nothing. */
export function members(key: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < key.length; at++) {
    const c = key[at]!;
    if (c === '<' || c === '(' || c === '[') depth += 1;
    else if (c === '>' || c === ')' || c === ']') depth = Math.max(depth - 1, 0);
    else if (c === ',' && depth === 0) {
      out.push(key.slice(start, at));
      start = at + 1;
    }
  }
  out.push(key.slice(start));
  return out;
}
