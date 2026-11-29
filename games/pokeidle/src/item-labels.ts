/**
 * Nomes e ícones de itens como o jogo mostra hoje.
 *
 * O items.json do site ainda traz "TM Disk Piece" e o ícone antigo, mas o cliente do jogo reescreve na tela
 * (shared/nome-zmove.mjs e app.js do pokeidle.io): o fragmento vira "Fragmento de Z-Move", os discos elementais
 * viram "Z-Move TIPO" e os três itens de TM têm ícones novos em /img/itens/zmove/. Aqui fica a mesma regra, para
 * o painel mostrar o mesmo que o jogo. As tabelas de data/game-data.ts continuam com os nomes originais, que
 * são os que o servidor usa nas vendas.
 */
import { pyInt } from "@tavern/core";
import { ITEM_NAMES, itemIconPath as rawIcon, itemName as rawName } from "./data/game-data.ts";

export const NOME_FRAGMENTO = "Fragmento de Z-Move";
export const _PECA = /(AoE )?\bTM Disk Piece\b/g;
export const _DISCO = /\b([A-Za-z]+)-Type TM Disk\b( Piece)?/g;
export const _ZMOVE_DIR = "/img/itens/zmove";
export const _TIPOS = new Set(["normal", "fire", "water", "grass", "electric", "ice", "fighting", "poison",
  "ground", "flying", "psychic", "bug", "rock", "ghost", "dragon", "dark", "steel", "fairy"]);

export const ICONES: Record<number, string> = {
  59194: `${_ZMOVE_DIR}/fragmento.png`,
  40530: `${_ZMOVE_DIR}/aoe-peca.png`,
  40575: `${_ZMOVE_DIR}/aoe-disco.png`,
};
for (const [id, name] of Object.entries(ITEM_NAMES)) {
  const type = /^([A-Za-z]+)-Type TM Disk$/.exec(name)?.[1].toLowerCase();
  if (type && _TIPOS.has(type)) ICONES[pyInt(id)] = `${_ZMOVE_DIR}/${type}.png`;
}

export function isZmoveItem(itemId: unknown): boolean {
  return Object.hasOwn(ICONES, pyInt(itemId, NaN));
}

export function displayName(text: string | null): string {
  const value = String(text || "");
  if (!value.includes("TM Disk")) return value;
  return value.replace(_PECA, (match, aoe: string | undefined) => aoe ? match : NOME_FRAGMENTO)
    .replace(_DISCO, (match, type: string, piece: string | undefined) => piece ? match : `Z-Move ${type.toUpperCase()}`);
}

export function itemName(itemId: unknown): string {
  return displayName(rawName(itemId));
}

export function itemIconPath(itemId: unknown): string | null {
  return ICONES[pyInt(itemId)] || rawIcon(itemId);
}
