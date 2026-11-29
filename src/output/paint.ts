// Terminal colors, as rustc paints them: bold red errors, bold blue gutter,
// bold green success. Without color, text is unchanged, so every report
// reads the same either way.

export class Paint {
  constructor(readonly color: boolean) {}

  error(text: string): string {
    return this.sgr('1;31', text);
  }

  gutter(text: string): string {
    return this.sgr('1;34', text);
  }

  ok(text: string): string {
    return this.sgr('1;32', text);
  }

  bold(text: string): string {
    return this.sgr('1', text);
  }

  private sgr(code: string, text: string): string {
    return this.color ? `\u001b[${code}m${text}\u001b[0m` : text;
  }
}

/**
 * Whether to paint stdout: `CARGO_TERM_COLOR=always|never` as the original
 * reads it, then `FORCE_COLOR` (`0` turns it off), then `NO_COLOR`, then
 * whether stdout is a terminal.
 */
export function wantsColor(env: Record<string, string | undefined>, isTerminal: boolean): boolean {
  const cargo = env['CARGO_TERM_COLOR'];
  if (cargo === 'always') return true;
  if (cargo === 'never') return false;
  const force = env['FORCE_COLOR'];
  if (force !== undefined && force !== '') return force !== '0' && force !== 'false';
  const noColor = env['NO_COLOR'];
  if (noColor !== undefined && noColor !== '') return false;
  return isTerminal;
}
