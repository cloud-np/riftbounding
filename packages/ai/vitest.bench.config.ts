import { defineConfig } from "vitest/config";

/** Heavy self-play benchmark (`pnpm --filter @rift/ai bench`); not part of the default suite. */
export default defineConfig({
  test: {
    include: ["test/bench.run.ts"],
    reporters: ["verbose"],
    silent: false,
    testTimeout: 3_600_000,
    hookTimeout: 3_600_000,
  },
});
