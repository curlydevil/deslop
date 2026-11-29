// Comparisons for sorting, so that every list that reaches the output has
// one order, as the original's ordered maps and sets give it.

/** Strings by their UTF-16 code units. */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function compareNumbers(a: number, b: number): number {
  return a - b;
}

/** Lexicographic, as a tuple or a list is ordered. */
export function compareLists<T>(a: readonly T[], b: readonly T[], compare: (x: T, y: T) => number): number {
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) {
    const c = compare(a[i] as T, b[i] as T);
    if (c !== 0) return c;
  }
  return a.length - b.length;
}

/** The values of `set`, ascending. */
export function sortedNumbers(set: Iterable<number>): number[] {
  return [...set].sort(compareNumbers);
}
