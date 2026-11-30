// Reports as JSON. Objects are written with their keys sorted and two
// spaces of indent, as the original writes them, so the two compare by text.
/** `value`, pretty-printed with sorted keys, and a final newline. */
export function stringify(value) {
    return `${JSON.stringify(sorted(value), null, 2)}\n`;
}
function sorted(value) {
    if (Array.isArray(value))
        return value.map(sorted);
    if (value === null || typeof value !== 'object')
        return value;
    const out = {};
    for (const key of Object.keys(value).sort())
        out[key] = sorted(value[key]);
    return out;
}
export function renderJson(diagnostics, fixedAllowed, allowPath) {
    const out = {
        ok: diagnostics.length === 0,
        count: diagnostics.length,
        fixed_allowed: fixedAllowed,
        diagnostics: diagnostics.map((diagnostic) => ({
            lint: diagnostic.lint,
            key: diagnostic.key,
            message: diagnostic.message,
            notes: diagnostic.notes,
            file: diagnostic.location?.file ?? null,
            line: diagnostic.location?.line ?? null,
        })),
    };
    if (allowPath !== undefined)
        out['allow_path'] = allowPath;
    return stringify(out);
}
