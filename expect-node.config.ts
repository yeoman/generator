import { defineConfig } from 'expect-node/config';

export default defineConfig({
  // The tests of the package, not the ones of its fixtures.
  files: ['test/*.test.ts'],
  // The tests were written for vitest: a timeout is a number after the function.
  compatibility: 'vitest',
  workers: true,
  forbidOnly: true,
  coverage: { include: ['src/**/*.ts'], lines: 100, branches: 100, functions: 100 },
});
