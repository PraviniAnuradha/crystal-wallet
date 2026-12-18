import { defineConfig } from 'vitest/config';

// Unit tests only. Security-rules tests need the emulator: `pnpm test:rules`.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
  },
});
