// Bundles the Electron entry points with esbuild (workspace TS sources included).
import { build } from "esbuild";
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { uiModuleFiles, writeNotices } from "./scripts/third-party-notices.mjs";

const prod = process.argv.includes("--prod");
// Optional project keys are build configuration, not runtime secrets. `.env.local` is gitignored.
const telemetryEnv = resolve(import.meta.dirname, "../../.env.local");
if (existsSync(telemetryEnv)) process.loadEnvFile(telemetryEnv);
rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

const common = {
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  sourcemap: prod ? false : "inline",
  // Produção: tira espaços e simplifica a sintaxe, mas mantém os nomes de funções e classes. Os relatórios de erro
  // (Sentry, opcionais) chegam sem source maps; com os nomes preservados o rastreamento continua legível.
  minifyWhitespace: prod,
  minifySyntax: prod,
  keepNames: true,
  external: ["electron", "bufferutil", "utf-8-validate"],
  define: {
    __TAVERN_POSTHOG_KEY__: JSON.stringify(process.env.POSTHOG_PROJECT_KEY ?? ""),
    __TAVERN_POSTHOG_HOST__: JSON.stringify(process.env.POSTHOG_HOST ?? "https://us.i.posthog.com"),
    __TAVERN_SENTRY_DSN__: JSON.stringify(process.env.SENTRY_DSN ?? ""),
    // macOS: o app só se atualiza sozinho se for assinado (o electron-builder assina com CSC_LINK/CSC_NAME; quem
    // assina pelo chaveiro local avisa com TAVERN_MAC_SIGNED=1). Sem assinatura, o atualizador só avisa e dá o link.
    __TAVERN_MAC_SIGNED__: JSON.stringify(
      Boolean(process.env.CSC_LINK || process.env.CSC_NAME || process.env.TAVERN_MAC_SIGNED === "1"),
    ),
  },
  logLevel: "info",
  // import.meta is empty in CJS bundles: fail the build instead of crashing at runtime.
  logOverride: { "empty-import-meta": "error" },
};

// O SDK do Sentry (versão ESM, embutida no bundle) usa import.meta.url, que fica vazio em CommonJS. No processo
// principal e no núcleo ele vira a URL do próprio arquivo do bundle. Os preloads rodam em sandbox (sem __filename),
// então não recebem a troca; o erro "empty-import-meta" continua barrando qualquer uso que sobrar.
const nodeEntry = {
  ...common,
  define: { ...common.define, "import.meta.url": "__tavern_import_meta_url" },
  banner: { js: 'const __tavern_import_meta_url = require("node:url").pathToFileURL(__filename).href;' },
};

const results = await Promise.all([
  build({ ...nodeEntry, metafile: true, entryPoints: ["src/main.ts"], outfile: "dist/main.cjs" }),
  build({ ...nodeEntry, metafile: true, entryPoints: ["src/core-host.ts"], outfile: "dist/core-host.cjs" }),
  build({ ...common, metafile: true, entryPoints: ["src/preload.ts"], outfile: "dist/preload.cjs" }),
  build({ ...common, metafile: true, entryPoints: ["src/game-preload.ts"], outfile: "dist/game-preload.cjs" }),
]);

// Ícones usados em tempo de execução: bandeja (por plataforma) e janela no Linux. Gerados por `pnpm icons`.
cpSync("build/tray", "dist/tray", { recursive: true });
cpSync("build/icons/512x512.png", "dist/icon.png");

if (existsSync("../ui/dist")) cpSync("../ui/dist", "dist/ui", { recursive: true });
else console.warn("UI not built: run pnpm --filter @tavern/ui build");

// Licenças: a do Tavern (GPL-3.0) e os avisos dos pacotes de terceiros embutidos nos bundles acima e na interface.
cpSync("../../LICENSE", "dist/LICENSE.txt");
const uiModules = uiModuleFiles("../ui");
if (!uiModules) console.warn("UI module list missing: THIRD_PARTY_NOTICES.txt only covers the Electron bundles");
const bundled = results.flatMap((r) => Object.keys(r.metafile.inputs));
const notices = writeNotices([...bundled, ...(uiModules ?? [])], "dist/THIRD_PARTY_NOTICES.txt");
console.log(`third-party notices: ${notices.length} packages`);
