// Avisos de licença dos pacotes de terceiros que vão DENTRO do app (embutidos nos bundles do Electron e da interface).
//
// Licenças como MIT, BSD, ISC e Apache exigem que o aviso de copyright e o texto da licença acompanhem as cópias
// distribuídas. A lista vem do que o bundler realmente incluiu (metafile do esbuild e módulos do Vite), não de todo o
// node_modules: ferramentas de build e pacotes que ficam de fora não entram.
//
//   import { writeNotices } from "./scripts/third-party-notices.mjs";
//   writeNotices([...arquivosDoEsbuild, ...arquivosDoVite], "dist/THIRD_PARTY_NOTICES.txt");
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.|-|$)/i;

/** Diretório do pacote (o node_modules mais interno) de cada arquivo de módulo. */
export function packageDirs(files, base = process.cwd()) {
  const dirs = new Map();
  for (const raw of files) {
    const file = resolve(base, raw.replace(/^\0/, "").split("?")[0]);
    const norm = file.replace(/\\/g, "/");
    const i = norm.lastIndexOf("/node_modules/");
    if (i < 0) continue;
    const rest = norm.slice(i + "/node_modules/".length).split("/");
    const name = rest[0].startsWith("@") ? `${rest[0]}/${rest[1]}` : rest[0];
    dirs.set(join(file.slice(0, i), "node_modules", name), name);
  }
  return dirs;
}

/** {name, version, license, homepage, texts[]} de cada pacote, em ordem alfabética. */
export function collectPackages(files, base = process.cwd()) {
  const out = new Map();
  for (const [dir, name] of packageDirs(files, base)) {
    let pkg = {};
    try {
      pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    } catch {
      continue;
    }
    const key = `${name}@${pkg.version ?? "?"}`;
    if (out.has(key)) continue;
    const license = typeof pkg.license === "string" ? pkg.license : (pkg.license?.type ?? pkg.licenses?.map?.((l) => l.type).join(" OR ") ?? "UNKNOWN");
    const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
    const texts = existsSync(dir)
      ? readdirSync(dir).filter((f) => LICENSE_FILE.test(f)).sort().map((f) => readFileSync(join(dir, f), "utf8").trim())
      : [];
    out.set(key, { name, version: pkg.version ?? "?", license, homepage: pkg.homepage || repo || "", texts });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function renderNotices(packages) {
  const head = [
    "Tavern — avisos de licença de terceiros / third-party license notices",
    "",
    "O Tavern é distribuído sob a GNU General Public License v3.0 ou posterior (veja LICENSE).",
    "Ele inclui os componentes abaixo, cada um sob a própria licença. O Electron e o Chromium",
    "têm os avisos em LICENSE.electron.txt e LICENSES.chromium.html, ao lado do executável.",
    "",
    `Componentes: ${packages.length}`,
    "",
  ];
  const body = packages.map((p) =>
    [
      "=".repeat(78),
      `${p.name} ${p.version}`,
      `Licença / License: ${p.license}`,
      ...(p.homepage ? [`Origem / Source: ${p.homepage}`] : []),
      "",
      p.texts.length ? p.texts.join("\n\n") : `(o pacote não traz o arquivo de licença; vale a licença ${p.license})`,
      "",
    ].join("\n"),
  );
  return [...head, ...body].join("\n");
}

export function writeNotices(files, outFile, base = process.cwd()) {
  const packages = collectPackages(files, base);
  writeFileSync(outFile, renderNotices(packages));
  return packages;
}

/** Arquivos de módulo (caminhos absolutos) que o Vite registrou ao gerar a interface (ver apps/ui/vite.config.ts). */
export function uiModuleFiles(uiRoot) {
  const f = join(uiRoot, ".build-meta", "modules.json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
}
