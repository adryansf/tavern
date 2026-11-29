import path from "node:path";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // "@/..." é o atalho da interface (apps/ui/src), igual ao do vite.config.ts dela.
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "apps/ui/src") } },
  test: {
    include: ["packages/*/tests/**/*.test.ts", "games/*/tests/**/*.test.ts", "apps/*/tests/**/*.test.ts", "tools/*/tests/**/*.test.ts"],
    // O site é um projeto pnpm separado, com o próprio Vitest.
    exclude: [...configDefaults.exclude, "apps/site/**"],
    environment: "node",
    testTimeout: 15000,
  },
});
