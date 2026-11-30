// One run: find the projects, lint each one's model, filter by the
// allowlist, and write the reports. Exit code 0 when nothing is reported,
// 1 when something is, 2 when the run itself fails.

import { AllowList } from '../allow/allow.js';
import { type Loader, Unreadable } from '../frontend/project.js';
import { check, resolveNode, sortDiagnostics } from '../lints/check.js';
import type { Diagnostic } from '../lints/diagnostic.js';
import { renderJson } from '../output/json.js';
import { Paint, wantsColor } from '../output/paint.js';
import { renderSarif } from '../output/sarif.js';
import { renderText } from '../output/text.js';
import { TOOL, ToolError, VERSION } from '../tool.js';
import { type Options, parseArguments, usage } from './args.js';

export interface Environment {
  /** Where the run starts. */
  cwd: string;
  env: Record<string, string | undefined>;
  stdoutIsTerminal: boolean;
  stdout(text: string): void;
  stderr(text: string): void;
  load: Loader;
}

export function run(words: readonly string[], environment: Environment): number {
  const parsed = parseArguments(words);
  switch (parsed.kind) {
    case 'help':
      environment.stdout(usage());
      return 0;
    case 'version':
      environment.stdout(`${TOOL} ${VERSION}\n`);
      return 0;
    case 'error':
      environment.stderr(`${TOOL}: ${parsed.message}\n${usage()}`);
      return 2;
    case 'run':
      try {
        return lint(parsed.options, environment);
      } catch (error) {
        if (error instanceof ToolError) {
          environment.stderr(`${TOOL}: ${error.message}\n`);
          return 2;
        }
        const shown = error instanceof Error ? (error.stack ?? error.message) : String(error);
        environment.stderr(`${TOOL}: internal error: ${shown}\n`);
        return 2;
      }
  }
}

function lint(options: Options, environment: Environment): number {
  const projects = environment.load(environment.cwd, options.language);
  // Found, not asked for: a project the compiler reads none of does not keep
  // the others from being checked, unless none can be.
  const skippable = options.language === undefined && projects.length > 1;
  const skipped: Unreadable[] = [];
  let checked = 0;
  const all: Diagnostic[] = [];
  let scoped = false;
  for (const project of projects) {
    if (projects.length > 1) environment.stderr(`${TOOL}: checking ${project.describe()}\n`);
    let model;
    try {
      model = project.model();
    } catch (error) {
      if (!skippable || !(error instanceof Unreadable)) throw error;
      skipped.push(error);
      continue;
    }
    checked += 1;
    let scope: number | undefined;
    if (options.scope !== undefined) {
      scope = resolveNode(model, options.scope);
      // Another project may hold it.
      if (scope === undefined) continue;
    }
    scoped = true;
    all.push(...check(model, scope));
  }
  if (checked === 0 && skipped.length > 0) throw skipped[0]!;
  for (const error of skipped) environment.stderr(`${TOOL}: warning: not checked: ${error.message}\n`);
  if (options.scope !== undefined && !scoped) {
    throw new ToolError(`${options.scope}: no such package or module`);
  }
  sortDiagnostics(all);

  if (options.updateAllow !== undefined) {
    AllowList.fromDiagnostics(all).write(options.updateAllow);
    environment.stderr(`${TOOL}: wrote ${all.length} entries to ${options.updateAllow}\n`);
    return 0;
  }
  let reported = all;
  let fixed = 0;
  if (options.allow !== undefined) {
    const allow = AllowList.read(options.allow);
    fixed = allow.fixedCount(all);
    reported = all.filter((diagnostic) => !allow.isAllowed(diagnostic));
  }
  switch (options.format) {
    case 'text': {
      const paint = new Paint(wantsColor(environment.env, environment.stdoutIsTerminal));
      environment.stdout(renderText(reported, fixed, options.allow, paint));
      break;
    }
    case 'json':
      environment.stdout(renderJson(reported, fixed, options.allow));
      break;
    case 'sarif':
      environment.stdout(renderSarif(reported));
      break;
  }
  return reported.length === 0 ? 0 : 1;
}
