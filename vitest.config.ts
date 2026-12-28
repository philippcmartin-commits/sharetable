import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Some tests start programs of their own, so a part of the processor stays free for them.
  test: { maxWorkers: '75%', include: ['packages/*/test/**/*.test.ts'], testTimeout: 30_000, globalSetup: 'tools/build/frame.ts' },
});
