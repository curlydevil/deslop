// The picture under each report, in box-drawing characters. What the report
// is about is drawn heavy, and in red when there is color, so it reads the
// same without.

import type { Picture, Step } from '../lints/diagnostic.js';
import { HELD_IN_MIND } from '../lints/shared.js';
import type { Paint } from './paint.js';

/**
 * The longest bar, in cells: with a list's name and length, a line fits in
 * 80 columns. A longer list's bar ends in `⋯`. The line at the most is no
 * further than halfway along it.
 */
const BAR = 40;

/** The lines of `picture`, indented to sit under a report's notes. */
export function draw(picture: Picture, paint: Paint): string[] {
  let lines: string[];
  switch (picture.kind) {
    case 'Circle':
      lines = circle(picture.steps, picture.rest, paint);
      break;
    case 'Spread':
      lines = spread(picture.owner, picture.field, picture.modules, picture.others, paint);
      break;
    case 'Lists':
      lines = bars(
        [
          ['shows', picture.shown, true],
          ['hides', picture.hidden, false],
          ...picture.lists.map(([name, length]): [string, number, boolean] => [name, length, true]),
        ],
        HELD_IN_MIND,
        paint,
      );
      break;
    case 'Bar':
      lines = bars([[picture.label, picture.length, true]], picture.most, paint);
      break;
  }
  return lines.map((line) => `    ${line}`);
}

/** Characters, not code units, so that padding lines up. */
function width(text: string): number {
  return [...text].length;
}

function padEnd(text: string, to: number): string {
  return text + ' '.repeat(Math.max(to - width(text), 0));
}

function padStart(text: string, to: number): string {
  return ' '.repeat(Math.max(to - width(text), 0)) + text;
}

/**
 * Each member under the last, the tie to the next between them, and the
 * last tie back up to the first. The first tie, the cheapest, is heavy.
 */
function circle(steps: Step[], rest: string | undefined, paint: Paint): string[] {
  const sites = shortSites(steps);
  const widest = Math.max(0, ...sites.map(width));
  const lines: string[] = [];
  steps.forEach((step, index) => {
    const cheapest = index === 0;
    const heavy = (light: string, heavy: string) => (cheapest ? paint.error(heavy) : light);
    lines.push(`${cheapest ? '┌─▶ ' : '│   '}${paint.bold(step.member)}`);
    lines.push(`│     ${heavy('│', '┃')} ${padEnd(sites[index]!, widest)}  ${step.uses}`);
    if (index + 1 < steps.length) lines.push(`│     ${heavy('▼', '▼')}`);
  });
  lines.push('└─────┘');
  if (rest !== undefined) lines.push(rest);
  return lines;
}

/** `kinds.ts:10` for `src/kinds.ts:10`: each step's site, from the directory all of them are in. */
function shortSites(steps: Step[]): string[] {
  const directory = (step: Step) => step.site.file.split('/').slice(0, -1);
  let common = steps.length > 0 ? directory(steps[0]!) : [];
  for (const step of steps) {
    const own = directory(step);
    let same = 0;
    while (same < common.length && same < own.length && common[same] === own[same]) same++;
    common = common.slice(0, same);
  }
  const skip = common.reduce((sum, part) => sum + part.length + 1, 0);
  return steps.map((step) => `${step.site.file.slice(skip)}:${step.site.line}`);
}

/** The type, then the field with an arm from each module that works on it, then its other fields. */
function spread(
  owner: string,
  field: string,
  modules: [number, string][],
  others: string[],
  paint: Paint,
): string[] {
  const lines = [owner];
  const digits = Math.max(0, ...modules.map(([count]) => String(count).length));
  const under = ' '.repeat(width(field) + 3);
  modules.forEach(([count, module], index) => {
    let lead: string;
    let arm: string;
    if (index === 0) {
      lead = `  ${paint.bold(field)} `;
      arm = modules.length === 1 ? '◀━━━' : '◀━┳━';
    } else {
      lead = under;
      arm = index + 1 === modules.length ? '  ┗━' : '  ┣━';
    }
    lines.push(`${lead}${paint.error(arm)} ${padStart(String(count), digits)}  ${module}`);
  });
  lines.push(...others.map((other) => `  ${other}`));
  return lines;
}

/**
 * A bar for each of `rows`, by its name and length, with a line at `most`;
 * past it, a judged row's bar is heavy. A cell is one, or as many as put the
 * line halfway along the longest bar, and part of one fills one.
 */
function bars(rows: [string, number, boolean][], most: number, paint: Paint): string[] {
  const unit = Math.max(Math.ceil(most / (BAR / 2)), 1);
  const line = Math.ceil(most / unit);
  const widest = Math.max(0, ...rows.map(([name]) => width(name)));
  const lines = [`${' '.repeat(widest)}  ${padStart(String(most), line + 1)}`];
  for (const [name, length, judged] of rows) {
    const cells = Math.ceil(length / unit);
    const inside = Math.min(cells, line);
    const past = cells - inside;
    let beyond = '█'.repeat(Math.min(past, BAR - line));
    if (past > BAR - line) beyond += '⋯';
    if (judged && past > 0) beyond = paint.error(beyond);
    const full = '█'.repeat(inside);
    const empty = ' '.repeat(line - inside);
    lines.push(`${padEnd(name, widest)}  ${full}${empty}│${beyond} ${length}`);
  }
  return lines;
}
