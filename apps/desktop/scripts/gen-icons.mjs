#!/usr/bin/env node
/**
 * Gera todos os ícones e imagens do Tavern a partir da marca em ./brand.mjs (fonte única).
 *
 *   pnpm --filter @tavern/desktop icons            # gera tudo
 *   pnpm --filter @tavern/desktop icons --preview /caminho/folha.png   # e uma folha para revisar
 *
 * Saídas:
 *  apps/desktop/build/   icon.png (1024), icon.svg, icon.icns (macOS), icon.ico (Windows), icons/NxN.png (Linux),
 *                        tray/* (bandeja: template do macOS, PNG/ICO para Windows e Linux),
 *                        background.png + @2x (janela do DMG), installerSidebar.bmp, uninstallerSidebar.bmp,
 *                        installerHeader.bmp (instalador NSIS)
 *  apps/ui/public/       favicon.ico, icon.svg, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png,
 *                        brand/emblem.svg, brand/wordmark.svg, brand/lockup.svg (marca dentro da interface)
 *
 * .ico, .icns e .bmp são montados aqui mesmo (contêineres simples); o SVG é rasterizado com @resvg/resvg-js.
 */
import { Resvg } from "@resvg/resvg-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MARK_SILHOUETTE, MONO, PALETTE as P, WORDMARK_SILHOUETTE, emblemSvg, lockupSvg, mark, markDefs, wordmark, wordmarkSvg } from "./brand.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const BUILD = join(HERE, "..", "build");
const PUBLIC = join(HERE, "..", "..", "ui", "public");

// ------------------------------------------------------------------ desenho
/*
 * Regra do resvg: um filtro aplicado a um grupo com gradientes cria degraus de cor. Por isso toda sombra aqui é
 * uma silhueta preta separada (com o filtro), e o desenho com gradientes vem por cima, sem filtro.
 */
const sceneDefs = () => `<defs>${markDefs("m-")}
    <radialGradient id="bg" cx="50%" cy="46%" r="68%">
      <stop offset="0%" stop-color="${P.bgCenter}"/><stop offset="56%" stop-color="${P.bgMid}"/><stop offset="100%" stop-color="${P.bgEdge}"/>
    </radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#E5B25D" stop-opacity=".22"/><stop offset="48%" stop-color="#B88132" stop-opacity=".08"/><stop offset="100%" stop-color="#B88132" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F8DC94" stop-opacity=".22"/><stop offset=".35" stop-color="#F8DC94" stop-opacity="0"/>
    </linearGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7" result="n"/>
      <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .5 -.12"/>
      <feComposite in2="SourceGraphic" operator="in"/>
    </filter>
    <filter id="markShadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#050403" flood-opacity=".72"/></filter>
    <filter id="tileShadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity=".4"/></filter>
  </defs>`;

/** Emblema (quadro 512) posicionado: sombra à parte + desenho. */
const placedMark = (x, y, scale, { detail = true, shadow = true } = {}) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${shadow ? `<g fill="#000" filter="url(#markShadow)">${MARK_SILHOUETTE}</g>` : ""}${mark("m-", { detail })}</g>`;

/**
 * Ícone do app num quadro de 1024. `inset`/`radius`: margem e canto do fundo (macOS usa a grade de 824 px).
 * `markSize`: largura do emblema em px do quadro. `fx`: brilho, granulado e sombras (desligados nos tamanhos minúsculos).
 */
function iconScene({ inset = 0, radius = 0, markSize = 600, fx = true, detail = true, tileShadow = false } = {}) {
  const size = 1024 - inset * 2;
  const s = markSize / 512;
  const off = (1024 - markSize) / 2;
  const shape = (extra) => `<rect x="${inset}" y="${inset}" width="${size}" height="${size}" rx="${radius}" ${extra}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${sceneDefs()}
    ${tileShadow ? shape(`fill="#000" filter="url(#tileShadow)"`) : ""}
    ${shape(`fill="url(#bg)"`)}
    ${fx ? `<circle cx="512" cy="512" r="${size * 0.41}" fill="url(#glow)"/>` : ""}
    ${fx && radius ? `<rect x="${inset + 2}" y="${inset + 2}" width="${size - 4}" height="${size - 4}" rx="${radius - 2}" fill="none" stroke="url(#rim)" stroke-width="4"/>` : ""}
    ${placedMark(off, off + (fx ? 0 : 6), s, { detail, shadow: fx })}
  </svg>`;
}

const ICON = {
  /** Windows / Linux: quadrado arredondado com margem mínima. Nos tamanhos pequenos o emblema cresce e perde filetes. */
  full: (px) =>
    px <= 32
      ? iconScene({ inset: 0, radius: 200, markSize: 860, fx: false, detail: false })
      : px <= 64
        ? iconScene({ inset: 16, radius: 220, markSize: 720, fx: true, detail: false })
        : iconScene({ inset: 24, radius: 230, markSize: 640 }),
  /** macOS (Big Sur em diante): squircle de 824 px com sombra, centralizado no quadro de 1024. */
  mac: (px) => iconScene({ inset: 100, radius: 185, markSize: px <= 32 ? 640 : 540, tileShadow: true, detail: px > 64 }),
  /** PWA "maskable" e apple-touch: fundo de ponta a ponta; emblema dentro da zona segura. */
  bleed: () => iconScene({ markSize: 560 }),
};

/** Bandeja do macOS: imagem "template" (só alfa, o sistema pinta). */
const TRAY_TEMPLATE = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">${MONO}</svg>`;

// ------------------------------------------------------------------ rasterização
function render(svgText, width) {
  const img = new Resvg(svgText, { fitTo: { mode: "width", value: width }, background: "rgba(0,0,0,0)" }).render();
  return { width: img.width, height: img.height, png: Buffer.from(img.asPng()), rgba: unpremultiply(img.pixels) };
}

function unpremultiply(px) {
  const out = Buffer.from(px);
  for (let i = 0; i < out.length; i += 4) {
    const a = out[i + 3];
    if (a > 0 && a < 255) {
      out[i] = Math.min(255, Math.round((out[i] * 255) / a));
      out[i + 1] = Math.min(255, Math.round((out[i + 1] * 255) / a));
      out[i + 2] = Math.min(255, Math.round((out[i + 2] * 255) / a));
    }
  }
  return out;
}


// ------------------------------------------------------------------ contêineres
/** .ico: tamanhos < 256 como DIB 32 bits (compatível com NSIS e Windows antigos), 256 como PNG. */
function ico(images) {
  const entries = images.map((img) => (img.width >= 256 ? img.png : dib(img)));
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((img, i) => {
    const o = 6 + i * 16;
    header.writeUInt8(img.width >= 256 ? 0 : img.width, o);
    header.writeUInt8(img.height >= 256 ? 0 : img.height, o + 1);
    header.writeUInt8(0, o + 2);
    header.writeUInt8(0, o + 3);
    header.writeUInt16LE(1, o + 4);
    header.writeUInt16LE(32, o + 6);
    header.writeUInt32LE(entries[i].length, o + 8);
    header.writeUInt32LE(offset, o + 12);
    offset += entries[i].length;
  });
  return Buffer.concat([header, ...entries]);
}

function dib({ width: w, height: h, rgba }) {
  const head = Buffer.alloc(40);
  head.writeUInt32LE(40, 0);
  head.writeInt32LE(w, 4);
  head.writeInt32LE(h * 2, 8); // XOR + máscara AND
  head.writeUInt16LE(1, 12);
  head.writeUInt16LE(32, 14);
  head.writeUInt32LE(0, 16);
  const xor = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4;
      const d = (y * w + x) * 4;
      xor[d] = rgba[s + 2];
      xor[d + 1] = rgba[s + 1];
      xor[d + 2] = rgba[s];
      xor[d + 3] = rgba[s + 3];
    }
  }
  const andRow = Math.ceil(w / 32) * 4;
  return Buffer.concat([head, xor, Buffer.alloc(andRow * h)]);
}

/** .icns com PNGs (macOS 10.7+). */
function icns(byType) {
  const chunks = Object.entries(byType).map(([type, png]) => {
    const head = Buffer.alloc(8);
    head.write(type, 0, "ascii");
    head.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([head, png]);
  });
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(8);
  head.write("icns", 0, "ascii");
  head.writeUInt32BE(body.length + 8, 4);
  return Buffer.concat([head, body]);
}

/** BMP 24 bits (o NSIS só aceita BMP nas imagens do instalador). Compõe sobre `bg`. */
function bmp24({ width: w, height: h, rgba }, bg = [255, 255, 255]) {
  const row = Math.ceil((w * 3) / 4) * 4;
  const data = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4;
      const a = rgba[s + 3] / 255;
      const d = y * row + x * 3;
      data[d] = Math.round(rgba[s + 2] * a + bg[2] * (1 - a));
      data[d + 1] = Math.round(rgba[s + 1] * a + bg[1] * (1 - a));
      data[d + 2] = Math.round(rgba[s] * a + bg[0] * (1 - a));
    }
  }
  const head = Buffer.alloc(54);
  head.write("BM", 0, "ascii");
  head.writeUInt32LE(54 + data.length, 2);
  head.writeUInt32LE(54, 10);
  head.writeUInt32LE(40, 14);
  head.writeInt32LE(w, 18);
  head.writeInt32LE(h, 22);
  head.writeUInt16LE(1, 26);
  head.writeUInt16LE(24, 28);
  head.writeUInt32LE(data.length, 34);
  head.writeInt32LE(2835, 38);
  head.writeInt32LE(2835, 42);
  return Buffer.concat([head, data]);
}


/** Ícone no tamanho pedido, já com a variante certa para aquele tamanho. */
const iconAt = (size, variant = "full") => render(variant === "mac" ? ICON.mac(size) : variant === "bleed" ? ICON.bleed() : ICON.full(size), size);

// ------------------------------------------------------------------ imagens dos instaladores
/** Ícone embutido como <image> num SVG maior. */
const embed = (x, y, size, variant = "full") =>
  `<image x="${x}" y="${y}" width="${size}" height="${size}" href="data:image/png;base64,${iconAt(size * 2, variant).png.toString("base64")}"/>`;

/** Wordmark como imagem (renderizada à parte, com sombra própria), na largura pedida. */
function wordmarkImage(x, y, width) {
  const w = 846, h = 148;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="312 88 ${w} ${h}" width="${w}" height="${h}"><defs>${markDefs("w-")}
    <filter id="ws" x="-5%" y="-15%" width="110%" height="140%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#000" flood-opacity=".6"/></filter></defs>
    <g filter="url(#ws)">${WORDMARK_SILHOUETTE}</g>${wordmark("w-")}</svg>`;
  const height = (width * h) / w;
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" href="data:image/png;base64,${render(svg, width * 2).png.toString("base64")}"/>`;
}

/**
 * Janela do DMG (540×380 pt). Fundo claro tipo pergaminho: os rótulos dos ícones no Finder são escuros no tema
 * claro, e um fundo escuro os deixaria ilegíveis. Seta dourada do app para "Aplicativos".
 */
function dmgBackground() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="380" viewBox="0 0 540 380">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf7ef"/><stop offset="1" stop-color="#efe5d4"/></linearGradient>
      <linearGradient id="ar" gradientUnits="userSpaceOnUse" x1="222" y1="0" x2="318" y2="0"><stop offset="0" stop-color="${P.gold}" stop-opacity=".2"/><stop offset="1" stop-color="${P.goldLo}"/></linearGradient>
    </defs>
    <rect width="540" height="380" fill="url(#bg)"/>
    <path d="M222 170 H306" stroke="url(#ar)" stroke-width="6" stroke-linecap="round" fill="none"/>
    <path d="M298 156 L318 170 L298 184" stroke="${P.goldLo}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    <path d="M190 330 H350" stroke="${P.gold}" stroke-opacity=".35" stroke-width="1"/>
    <path d="M270 322 L278 330 L270 338 L262 330 Z" fill="${P.gold}" fill-opacity=".55"/>
  </svg>`;
}

/** Faixa lateral do instalador do Windows (164×314): fundo de taverna, emblema e o nome. */
function nsisSidebar() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314" viewBox="0 0 164 314">${sceneDefs()}
    <rect width="164" height="314" fill="url(#bg)"/>
    <circle cx="82" cy="110" r="90" fill="url(#glow)"/>
    ${placedMark(22, 40, 120 / 512)}
    ${wordmarkImage(22, 190, 120)}
    <path d="M42 238 H122" stroke="${P.gold}" stroke-opacity=".35" stroke-width="1"/>
  </svg>`;
}

/** Cabeçalho das páginas internas do instalador (150×57, fundo branco). */
function nsisHeader() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="57" viewBox="0 0 150 57">${sceneDefs()}
    <rect width="150" height="57" fill="#fff"/>
    <g transform="translate(100 6) scale(${45 / 512})">${mark("m-")}</g>
  </svg>`;
}

// ------------------------------------------------------------------ escrita
function out(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
  console.log(`  ${path.replace(join(HERE, "..", "..", ".."), ".")}  (${(data.length / 1024).toFixed(1)} KB)`);
}

console.log("Tavern — gerando ícones e imagens");

// Ícone mestre
out(join(BUILD, "icon.png"), iconAt(1024).png);
out(join(BUILD, "icon.svg"), Buffer.from(ICON.full(1024)));

// Linux
for (const s of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) out(join(BUILD, "icons", `${s}x${s}.png`), iconAt(s).png);

// Windows
out(join(BUILD, "icon.ico"), ico([16, 24, 32, 48, 64, 128, 256].map((s) => iconAt(s))));

// macOS
const mac = (s) => iconAt(s, "mac").png;
out(
  join(BUILD, "icon.icns"),
  icns({ icp4: mac(16), ic11: mac(32), icp5: mac(32), ic12: mac(64), ic07: mac(128), ic13: mac(256), ic08: mac(256), ic14: mac(512), ic09: mac(512), ic10: mac(1024) }),
);

// Bandeja
out(join(BUILD, "tray", "trayTemplate.png"), render(TRAY_TEMPLATE, 16).png);
out(join(BUILD, "tray", "trayTemplate@2x.png"), render(TRAY_TEMPLATE, 32).png);
out(join(BUILD, "tray", "tray.png"), iconAt(32).png);
out(join(BUILD, "tray", "tray-22.png"), iconAt(22).png);
out(join(BUILD, "tray", "tray-44.png"), iconAt(44).png);
out(join(BUILD, "tray", "tray.ico"), ico([16, 20, 24, 32, 48].map((s) => iconAt(s))));

// Instaladores
out(join(BUILD, "background.png"), render(dmgBackground(), 540).png);
out(join(BUILD, "background@2x.png"), render(dmgBackground(), 1080).png);
const sidebar = bmp24(render(nsisSidebar(), 164));
out(join(BUILD, "installerSidebar.bmp"), sidebar);
out(join(BUILD, "uninstallerSidebar.bmp"), sidebar);
out(join(BUILD, "installerHeader.bmp"), bmp24(render(nsisHeader(), 150)));

// Interface (web/PWA) e marca dentro do app
out(join(PUBLIC, "icon.svg"), Buffer.from(ICON.full(1024)));
out(join(PUBLIC, "favicon.ico"), ico([16, 32, 48].map((s) => iconAt(s))));
out(join(PUBLIC, "icon-192.png"), iconAt(192).png);
out(join(PUBLIC, "icon-512.png"), iconAt(512).png);
out(join(PUBLIC, "icon-maskable-512.png"), iconAt(512, "bleed").png);
out(join(PUBLIC, "apple-touch-icon.png"), iconAt(180, "bleed").png);
out(join(PUBLIC, "brand", "emblem.svg"), Buffer.from(emblemSvg()));
out(join(PUBLIC, "brand", "wordmark.svg"), Buffer.from(wordmarkSvg()));
out(join(PUBLIC, "brand", "lockup.svg"), Buffer.from(lockupSvg()));

// Prévia de tudo junto (não vai para o app; só para revisar o desenho).
if (process.argv.includes("--preview")) {
  const p = (x, y, s, v) => embed(x, y, s, v);
  const raw = (b64, x, y, w, h, px = false) => `<image x="${x}" y="${y}" width="${w}" height="${h}" ${px ? 'style="image-rendering:pixelated"' : ""} href="data:image/png;base64,${b64}"/>`;
  const mono = (s, white) => render(TRAY_TEMPLATE.replaceAll("#000", white ? "#fff" : "#000"), s).png.toString("base64");
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="760" viewBox="0 0 1400 760">
    <rect width="700" height="760" fill="#e9e5de"/><rect x="700" width="700" height="760" fill="#1b1916"/>
    ${p(30, 30, 256, "mac")}${p(300, 30, 128, "mac")}${p(440, 30, 64, "mac")}${p(520, 30, 32, "mac")}${p(566, 30, 16, "mac")}
    ${p(730, 30, 256)}${p(1000, 30, 128)}${p(1140, 30, 64)}${p(1220, 30, 32)}${p(1266, 30, 24)}${p(1304, 30, 16)}
    ${raw(iconAt(32).png.toString("base64"), 1220, 100, 64, 64, true)}${raw(iconAt(16).png.toString("base64"), 1300, 100, 64, 64, true)}
    ${raw(mac(32).toString("base64"), 520, 100, 64, 64, true)}${raw(mac(16).toString("base64"), 600, 100, 64, 64, true)}
    ${p(1000, 180, 128, "bleed")}
    ${raw(render(dmgBackground(), 1080).png.toString("base64"), 30, 330, 540, 380)}
    ${p(30 + 140 - 48, 330 + 170 - 48, 96, "mac")}
    ${raw(render(nsisSidebar(), 328).png.toString("base64"), 730, 330, 164, 314)}
    ${raw(render(nsisHeader(), 300).png.toString("base64"), 920, 330, 150, 57)}
    <rect x="920" y="410" width="150" height="40" rx="6" fill="#ececec"/>${raw(mono(16), 935, 422, 16, 16)}${raw(mono(32), 965, 414, 32, 32)}
    <rect x="920" y="460" width="150" height="40" rx="6" fill="#2a2a2a"/>${raw(mono(16, true), 935, 472, 16, 16)}${raw(mono(32, true), 965, 464, 32, 32)}
  </svg>`;
  const path = process.argv[process.argv.indexOf("--preview") + 1];
  writeFileSync(path, render(sheet, 1400).png);
  console.log(`  prévia: ${path}`);
}
