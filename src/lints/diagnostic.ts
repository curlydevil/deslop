// What a lint reports.

export const LINTS = [
  'module-cycle',
  'tangle',
  'field-leak',
  'shallow-module',
  'wide-directory',
  'long-file',
] as const;

/** In the order reports are sorted by. */
export type Lint = (typeof LINTS)[number];

export function lintOrder(lint: Lint): number {
  return LINTS.indexOf(lint);
}

export function parseLint(name: string): Lint | undefined {
  return (LINTS as readonly string[]).includes(name) ? (name as Lint) : undefined;
}

export interface Location {
  file: string;
  /** 1-based. */
  line: number;
}

/** A member of a circle, and its tie to the next one. */
export interface Step {
  member: string;
  /** Where the tie is first written. */
  site: Location;
  /** What of the next member the code there uses: `listen uses Stream`. */
  uses: string;
}

/**
 * Why a report is a problem, drawn under its notes: the shape of what it
 * found, at a size a reader takes in at once.
 */
export type Picture =
  /** Members that know each other in a circle, from its cheapest tie. */
  | { kind: 'Circle'; steps: Step[]; rest: string | undefined }
  /** A field, its owner's, and the modules whose code works on it, most first. */
  | { kind: 'Spread'; owner: string; field: string; modules: [number, string][]; others: string[] }
  /** How many functions a module shows and hides, and each list that is too long. */
  | { kind: 'Lists'; shown: number; hidden: number; lists: [string, number][] }
  /** How much there is of what has a most. */
  | { kind: 'Bar'; label: string; length: number; most: number };

export interface Diagnostic {
  lint: Lint;
  /** Stable identifier, stored in allow files. */
  key: string;
  message: string;
  location: Location | undefined;
  notes: string[];
  picture: Picture;
}
