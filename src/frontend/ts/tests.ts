// Test code, by name only: no target says which files are tests, as Cargo's
// do, so the conventions of the test runners decide.

/** Directories whose files are tests. */
const TEST_DIRECTORIES = new Set(['tests', 'test', '__tests__', '__mocks__', 'e2e', 'cypress', 'testing']);

/** `x.test.ts`, `x.spec.ts`, `x.stories.tsx`, and what `__tests__/`, `tests/` and the like hold. */
export function isTestFile(path: string): boolean {
  const parts = path.split('/');
  const file = parts.pop() ?? '';
  if (parts.some((part) => TEST_DIRECTORIES.has(part))) return true;
  return ['.test.', '.spec.', '.stories.', '.e2e.'].some((mark) => file.includes(mark));
}

/** Modules of tests by their names, as files of tests are by theirs. */
export function isTestModule(name: string): boolean {
  return (
    name === 'tests' ||
    name === 'test' ||
    name === '__tests__' ||
    name === '__mocks__' ||
    ['.test', '.spec', '.stories', '.e2e'].some((end) => name.endsWith(end))
  );
}
