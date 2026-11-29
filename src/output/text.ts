// Reports as rustc and clippy write them, a picture under each, then a line
// that sums them up.

import type { Diagnostic } from '../lints/diagnostic.js';
import { TOOL } from '../tool.js';
import type { Paint } from './paint.js';
import { draw } from './picture.js';

export function renderText(
  diagnostics: readonly Diagnostic[],
  fixedAllowed: number,
  allowPath: string | undefined,
  paint: Paint,
): string {
  let out = '';
  for (const diagnostic of diagnostics) {
    out += `${paint.error(`error[${diagnostic.lint}]`)}${paint.bold(`: ${diagnostic.message}`)}\n`;
    if (diagnostic.location !== undefined) {
      // `file:line:column`, so terminals and editors link it.
      const { file, line } = diagnostic.location;
      out += `  ${paint.gutter('-->')} ${file}:${line}:1\n`;
    }
    for (const note of diagnostic.notes) {
      out += `  ${paint.gutter('=')} ${paint.bold('note:')} ${note}\n`;
    }
    for (const line of draw(diagnostic.picture, paint)) out += `${line}\n`;
    out += '\n';
  }
  if (fixedAllowed > 0 && allowPath !== undefined) {
    const noun = fixedAllowed === 1 ? 'entry' : 'entries';
    out +=
      `${paint.bold('note:')} ${fixedAllowed} allowed ${noun} in ${allowPath} are now fixed ` +
      `(run \`${TOOL} --update-allow ${allowPath}\` to tighten it)\n`;
  }
  if (diagnostics.length === 0) {
    out += `${TOOL}: ${paint.ok('ok')}\n`;
  } else {
    const noun = diagnostics.length === 1 ? 'error' : 'errors';
    out += `${TOOL}: ${paint.error(`${diagnostics.length} ${noun}`)}, well done!\n`;
  }
  return out;
}
