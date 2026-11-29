/**
 * Visão de inventário por conta, baseada exclusivamente em spec do protocolo.
 *
 * Não introduz nenhum comando novo Cliente → Servidor: o inventário já chega via
 * `welcome`/patches `estado` (consumidos e mesclados pelo HuntManager em hunt.ts).
 * Este módulo só lê `estado` e monta relatórios legíveis.
 */
import { isDict, pyInt, sorted, type Dict } from "@tavern/core";
import { ballName } from "./data/game-data.ts";
import { itemName } from "./item-labels.ts";

export const POTION_IDS: ReadonlySet<number> = new Set([200, 201, 202, 203, 204, 70070]);
export const POTION_NAMES: Record<number, string> = Object.fromEntries(
  [...POTION_IDS].map((i) => [i, itemName(i)]),
); // usado por telemetry.ts

export interface PokemonSummary {
  total: number;
  shiny: number;
  no_time: number;
  maior_poder: [string | null, number | null] | null;
}

/**
 * Somente leitura: `estado` é o dict compartilhado da AccountConnection
 * (o mesmo mutado por HuntManager); este módulo nunca escreve nele.
 */
export class InventoryView {
  estado: Dict;

  constructor(estado: Dict) {
    this.estado = estado;
  }

  // ------------------------------------------------------------ balls
  /** [(ballId, nome, qtd), ...] ordenado por ballId. */
  balls(): Array<[number, string, number]> {
    const raw: Dict = this.estado.balls ?? {};
    const entries: Array<[number, string, number]> = Object.entries(raw).map(([bid, qtd]) => [
      pyInt(bid),
      ballName(bid),
      qtd as number,
    ]);
    return sorted(entries, (t) => t[0]);
  }

  // ------------------------------------------------------------ items
  /** [(itemId, nome, qtd), ...] ordenado por quantidade desc. */
  items(): Array<[number, string, number]> {
    const raw: Dict = this.estado.items ?? {};
    const entries: Array<[number, string, number]> = Object.entries(raw).map(([iid, qtd]) => [
      pyInt(iid),
      itemName(iid),
      qtd as number,
    ]);
    return sorted(entries, (t) => -t[2]);
  }

  /** Subconjunto de items() que são Potions conhecidas. */
  potions(): Array<[number, string, number]> {
    return this.items().filter((t) => POTION_IDS.has(t[0]));
  }

  // ---------------------------------------------------------- pokemons
  pokemons(): Dict[] {
    const list = this.estado.pokemons;
    if (!Array.isArray(list)) return [];
    return list.filter((p): p is Dict => isDict(p));
  }

  pokemonSummary(): PokemonSummary {
    const pks = this.pokemons();
    let shiny = 0;
    let inTeam = 0;
    let top: Dict | null = null;
    let topPower = -Infinity;
    for (const p of pks) {
      if (p.shiny) shiny += 1;
      if (p.slot !== null && p.slot !== undefined) inTeam += 1;
      const poder = p.poder || 0;
      if (top === null || poder > topPower) {
        top = p;
        topPower = poder;
      }
    }
    return {
      total: pks.length,
      shiny,
      no_time: inTeam,
      maior_poder: top ? [top.nome ?? null, top.poder ?? null] : null,
    };
  }

  // ----------------------------------------------------------- pokedex
  /** Quantidade de espécies com entrada em estado.pokedex. */
  pokedexSpeciesCount(): number {
    const pokedex = this.estado.pokedex;
    return isDict(pokedex) ? Object.keys(pokedex).length : 0;
  }

  // ------------------------------------------------------------ report
  /** Linha compacta pra juntar ao log de status por ciclo. */
  summaryLine(): string {
    const ballsTxt = this.balls()
      .map(([, nome, qtd]) => `${nome}=${qtd}`)
      .join(" ");
    const potionsTxt = this.potions()
      .map(([, nome, qtd]) => `${nome}=${qtd}`)
      .join(" ");
    const pk = this.pokemonSummary();
    return `balls[${ballsTxt}] potions[${potionsTxt}] pokemons=${pk.total} shiny=${pk.shiny}`;
  }

  /** Relatório detalhado em várias linhas (uso sob demanda/periódico). */
  fullReport(): string {
    const lines = ["== Inventário =="];
    lines.push(
      "Balls: " +
        (this.balls()
          .map(([, n, q]) => `${n}=${q}`)
          .join(", ") || "-"),
    );
    lines.push(
      "Items: " +
        (this.items()
          .map(([, n, q]) => `${n}=${q}`)
          .join(", ") || "-"),
    );
    const pk = this.pokemonSummary();
    lines.push(
      `Pokémons: total=${pk.total} shiny=${pk.shiny} no_time=${pk.no_time} maior_poder=${JSON.stringify(pk.maior_poder)}`,
    );
    lines.push(`Pokédex: ${this.pokedexSpeciesCount()} espécies registradas`);
    return lines.join("\n");
  }
}
