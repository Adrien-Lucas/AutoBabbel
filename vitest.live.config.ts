import { defineConfig } from 'vitest/config';

// Real API calls: see live/live.test.ts.
export default defineConfig({
  test: { environment: 'node', include: ['live/**/*.test.ts'] },
});
