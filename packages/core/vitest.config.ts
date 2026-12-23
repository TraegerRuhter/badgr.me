import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // Some walk thousands of made-up reminders. On a busy machine that takes a while, and slow isn't wrong.
    testTimeout: 60_000,
  },
});
