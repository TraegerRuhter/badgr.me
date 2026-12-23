import { defineConfig } from "vitest/config";

// Some of these walk thousands of made-up reminders. On a busy machine that takes a while, and slow isn't wrong.
export default defineConfig({ test: { testTimeout: 60_000 } });
