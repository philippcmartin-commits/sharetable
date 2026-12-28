import { defineConfig } from 'vitest/config';

/** The computers of GitHub are several times slower, those with Windows most of all. */
const patience = process.env['CI'] ? { testTimeout: 120_000, hookTimeout: 90_000 } : { testTimeout: 30_000, hookTimeout: 30_000 };

export default defineConfig({
  // Some tests start programs of their own, so a part of the processor stays free for them.
  test: { maxWorkers: '75%', include: ['packages/*/test/**/*.test.ts'], ...patience, globalSetup: 'tools/build/frame.ts' },
});
