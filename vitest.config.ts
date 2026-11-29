import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // "@/..." é o atalho da interface (apps/ui/src), igual ao do vite.config.ts dela.
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "apps/ui/src") } },
  test: {
    include: ["packages/*/tests/**/*.test.ts", "games/*/tests/**/*.test.ts", "apps/*/tests/**/*.test.ts", "tools/*/tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 15000,
  },
});
