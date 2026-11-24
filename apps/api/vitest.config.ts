import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    hookTimeout: 30000,
    testTimeout: 15000,
    fileParallelism: false,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.test.ts", "src/db/schema.ts", "src/types/**"],
    },
  },
});
