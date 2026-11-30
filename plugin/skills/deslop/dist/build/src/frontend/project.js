// What a frontend gives the CLI: the projects found where the run starts,
// each of which builds its own model.
import { ToolError } from '../tool.js';
export const LANGUAGES = ['typescript', 'javascript'];
/**
 * A project the compiler reads none of, its tsconfig.json leaving out every
 * source file: a monorepo's root, whose config names its packages' files
 * and not its own scripts. Found among others, it is skipped with a warning.
 */
export class Unreadable extends ToolError {
}
