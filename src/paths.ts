// Paths in the model are `/`-separated on every platform.

/**
 * `path`, written with the platform's `separator`, with `/` in its place.
 * Only the platform's separator is replaced: elsewhere `\` is a character a
 * file's name can hold.
 */
export function withSlashes(path: string, separator: string): string {
  return separator !== '/' && path.includes(separator) ? path.replaceAll(separator, '/') : path;
}
