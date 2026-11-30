// Comparisons for sorting, so that every list that reaches the output has
// one order, as the original's ordered maps and sets give it.
/** Strings by their UTF-16 code units. */
export function compareStrings(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}
export function compareNumbers(a, b) {
    return a - b;
}
/** Lexicographic, as a tuple or a list is ordered. */
export function compareLists(a, b, compare) {
    const length = Math.min(a.length, b.length);
    for (let i = 0; i < length; i++) {
        const c = compare(a[i], b[i]);
        if (c !== 0)
            return c;
    }
    return a.length - b.length;
}
/** The values of `set`, ascending. */
export function sortedNumbers(set) {
    return [...set].sort(compareNumbers);
}
