// What a lint reports.
export const LINTS = [
    'module-cycle',
    'tangle',
    'field-leak',
    'shallow-module',
    'wide-directory',
    'long-file',
];
export function lintOrder(lint) {
    return LINTS.indexOf(lint);
}
export function parseLint(name) {
    return LINTS.includes(name) ? name : undefined;
}
