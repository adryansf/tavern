import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// `vite` (pnpm dev:ui) roda a interface no navegador com dados falsos (lib/mock.ts): o núcleo de verdade só
// existe dentro do app desktop (pnpm dev:desktop).
/**
 * Registra os módulos que entraram no bundle (`.build-meta/modules.json`, fora do git). O build do desktop usa a
 * lista para gerar os avisos de licença de terceiros (apps/desktop/scripts/third-party-notices.mjs).
 */
function moduleList(): Plugin {
  return {
    name: "tavern-module-list",
    apply: "build",
    generateBundle() {
      const ids = [...this.getModuleIds()].filter((id) => id.includes("node_modules")).map((id) => id.split("?")[0]);
      const dir = path.resolve(__dirname, ".build-meta");
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "modules.json"), JSON.stringify([...new Set(ids)].sort(), null, 1));
    },
  };
}

export default defineConfig(({ command }) => ({
  plugins: [react(), moduleList()],
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  build: { target: "es2022", chunkSizeWarningLimit: 4000 },
  // Mantém os nomes de funções no build (só espaços e sintaxe são minificados): os relatórios de erro opcionais
  // (Sentry) chegam sem source maps e continuam legíveis.
  esbuild: { keepNames: true, minifyIdentifiers: false },
  define: command === "serve" ? { "import.meta.env.VITE_MOCK": JSON.stringify("1") } : {},
}));
