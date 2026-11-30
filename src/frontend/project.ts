// What a frontend gives the CLI: the projects found where the run starts,
// each of which builds its own model.

import type { Model } from '../model/model.js';
import { ToolError } from '../tool.js';

export const LANGUAGES = ['typescript', 'javascript'] as const;

export type Language = (typeof LANGUAGES)[number];

export interface Project {
  language: Language;
  /** `frontend (typescript)`, or `. (typescript)` where the run started. */
  describe(): string;
  /** Its model, with paths relative to where the run started. */
  model(): Model;
}

/** The projects below `start`, of `language` or of every language; throws `ToolError` when there are none. */
export type Loader = (start: string, language: Language | undefined) => Project[];

/**
 * A project the compiler reads none of, its tsconfig.json leaving out every
 * source file: a monorepo's root, whose config names its packages' files
 * and not its own scripts. Found among others, it is skipped with a warning.
 */
export class Unreadable extends ToolError {}
