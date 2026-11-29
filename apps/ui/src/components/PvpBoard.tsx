import { Check, Info, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { TypeChip } from "@/components/HuntRow";
import { PokemonSelos } from "@/components/PokemonSelos";
import { PokemonSprite } from "@/components/Sprites";
import { msgs, tr, useLocale, useT } from "@/lib/i18n";
import { GRID_COLS, GRID_ROWS, HOUSES, rangeBadge, type RosterRow } from "@/lib/pvpTeam";

const m = msgs({
  distancia: { pt: "{r} à distância", en: "{r} ranged", es: "{r} a distancia" },
  corpo: { pt: "corpo a corpo", en: "melee", es: "cuerpo a cuerpo" },
  ladoAdv: { pt: "Lado do adversário", en: "Opponent's side", es: "Lado del rival" },
  seuLado: { pt: "Seu lado", en: "Your side", es: "Tu lado" },
  casa: { pt: "{nome}, casa {n}", en: "{nome}, tile {n}", es: "{nome}, casilla {n}" },
  casaVazia: { pt: "Casa vazia {n}", en: "Empty tile {n}", es: "Casilla vacía {n}" },
  tirar: { pt: "Tirar {nome} da equipe", en: "Remove {nome} from the team", es: "Quitar a {nome} del equipo" },
  ficha: { pt: "Ficha de {nome}", en: "{nome}'s sheet", es: "Ficha de {nome}" },
  nv: { pt: "Nv", en: "Lv", es: "Nv" },
  equipe: { pt: "equipe", en: "team", es: "equipo" },
  hunt: { pt: "hunt", en: "hunt", es: "hunt" },
  colecao: { pt: "coleção", en: "collection", es: "colección" },
});

/** id do Pokémon -> casa do tabuleiro. */
export type Placement = Record<number, number>;

export const rangeLabel = (r: number) => (r > 1 ? tr(m.distancia, { r }) : tr(m.corpo));
const rangeColor = (r: number) => (r > 1 ? "#2f8a5a" : "#c25a2a");
const rangeTone = (r: number) => (r > 1 ? "bg-success/15 text-success" : "bg-danger/15 text-danger");

/**
 * Imagem que acompanha o ponteiro ao arrastar: só o sprite, com o alcance em cima (como no jogo), em vez do
 * cartão inteiro. É desenhada num canvas porque o navegador captura o arrasto na hora e um fundo CSS recém-criado
 * ainda não foi pintado (saía só o selo, sem o Pokémon). Serve para qualquer sprite do painel: célula do atlas
 * ou quadro de outfit (Mega, shiny), pois lê a imagem, a escala e o deslocamento direto do estilo do elemento.
 */
const spriteImages = new Map<string, HTMLImageElement>();
const bgUrl = (el: HTMLElement) => /url\(["']?(.*?)["']?\)/.exec(el.style.backgroundImage)?.[1] ?? null;

/** Carrega as imagens dos sprites visíveis antes do arrasto: o navegador só captura a imagem na hora, sem esperar. */
export function warmSprites(root: ParentNode | null) {
  let n = 0;
  root?.querySelectorAll<HTMLElement>('[role="img"]').forEach((el) => {
    const url = n < 80 ? bgUrl(el) : null;
    if (!url || spriteImages.has(url)) return;
    n++;
    const img = new Image();
    img.src = url;
    spriteImages.set(url, img);
  });
}

function setDragGhost(e: React.DragEvent, root: HTMLElement | null, range: number) {
  const k = 1.6;
  const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const label = rangeLabel(range);
  const font = "600 11px Onest, system-ui, sans-serif";
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) return;
  measure.font = font;
  const pillW = Math.ceil(measure.measureText(label).width) + 18;
  const sprite = root?.querySelector<HTMLElement>('[role="img"]') ?? null;
  const sw = sprite ? parseFloat(sprite.style.width) || 48 : 0;
  const sh = sprite ? parseFloat(sprite.style.height) || sw : 0;
  const boxW = sw * k;
  const boxH = sh * k;
  const W = Math.max(pillW, boxW, 40);
  const H = 16 + 4 + boxH;
  const c = document.createElement("canvas");
  c.width = W * dpr;
  c.height = H * dpr;
  c.style.cssText = `position:fixed;left:-${W + 50}px;top:0;width:${W}px;height:${H}px;pointer-events:none;`;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  ctx.fillStyle = rangeColor(range);
  ctx.beginPath();
  ctx.roundRect((W - pillW) / 2, 0, pillW, 16, 8);
  ctx.fill();
  ctx.font = font;
  ctx.fillStyle = "#fff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, W / 2, 8.5);
  const url = sprite ? bgUrl(sprite) : null;
  const img = url ? spriteImages.get(url) : undefined;
  if (sprite && img?.complete && img.naturalWidth) {
    const [bw] = sprite.style.backgroundSize.split(" ").map((v) => parseFloat(v));
    const [px, py] = sprite.style.backgroundPosition.split(" ").map((v) => parseFloat(v));
    const scale = bw / img.naturalWidth;                  // quanto a imagem está ampliada no elemento
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, -px / scale, -py / scale, sw / scale, sh / scale, (W - boxW) / 2, 20, boxW, boxH);
  }
  document.body.appendChild(c);
  e.dataTransfer.setDragImage(c, W / 2, H - 8);
  setTimeout(() => c.remove(), 0);
}

export function RangePill({ range, className = "" }: { range: number; className?: string }) {
  useT(); // re-renderiza ao trocar o idioma (rangeLabel lê o idioma atual)
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${rangeTone(range)} ${className}`}>
      {rangeBadge(range)} {rangeLabel(range)}
    </span>
  );
}

function useSmall() {
  const [small, set] = useState(() => typeof matchMedia !== "undefined" && matchMedia("(max-width: 639px)").matches);
  useEffect(() => {
    const m = matchMedia("(max-width: 639px)");
    const on = () => set(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return small;
}

export function Board({
  ids,
  placement,
  members,
  selected,
  onTileClick,
  onDropTile,
  onRemove,
  onInfo,
}: {
  ids: number[];
  placement: Placement;
  members: Map<number, RosterRow>;
  selected: number | null;
  onTileClick: (house: number) => void;
  onDropTile: (house: number, payload: string) => void;
  onRemove: (id: number) => void;
  onInfo: (id: number) => void;
}) {
  const t = useT();
  const small = useSmall();
  const occupant = useMemo(() => {
    const m = new Map<number, number>();
    for (const id of ids) if (placement[id] != null) m.set(placement[id], id);
    return m;
  }, [ids, placement]);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    warmSprites(document);
    const t = setTimeout(() => warmSprites(document), 1200);   // a lista e os sprites de outfit carregam depois
    return () => clearTimeout(t);
  }, [ids]);
  return (
    <div
      className="relative flex flex-col items-center justify-center overflow-hidden rounded-card bg-tile p-2 sm:p-3 lg:h-full"
    >
      <div className="relative z-10 mb-2 rounded-full bg-danger/10 px-2.5 py-0.5 text-center text-xs font-medium text-danger">{t(m.ladoAdv)}</div>
      <div className="relative z-10 grid w-full gap-1" style={{ maxWidth: "min(100%, calc((100dvh - 24rem) * 1.5))", gridTemplateColumns: `repeat(${GRID_COLS}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${GRID_ROWS}, auto)` }}>
        {HOUSES.map((h) => {
          const id = occupant.get(h.house);
          const pk = id != null ? members.get(id) : undefined;
          const isSel = id != null && id === selected;
          const lit = over === h.house;
          return (
            <div
              key={h.house}
              style={{ gridRow: h.row + 1, gridColumn: h.col + 1 }}
              role="button"
              tabIndex={0}
              aria-label={pk ? t(m.casa, { nome: pk.name, n: h.house + 1 }) : t(m.casaVazia, { n: h.house + 1 })}
              onClick={() => onTileClick(h.house)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onTileClick(h.house))}
              onDragOver={(e) => { e.preventDefault(); setOver(h.house); }}
              onDragLeave={() => setOver((o) => (o === h.house ? null : o))}
              onDrop={(e) => { e.preventDefault(); setOver(null); const t = e.dataTransfer.getData("text/plain"); if (t) onDropTile(h.house, t); }}
              className="relative aspect-square rounded-md outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <span className={`absolute inset-0 rounded-md border transition-colors duration-150 ${lit ? "border-brand/70 bg-brand/15" : isSel ? "border-brand bg-brand/10" : "border-line bg-surface"}`} />
              {pk && id != null && (
                <span
                  draggable
                  onPointerEnter={(e) => warmSprites(e.currentTarget)}
                  onDragStart={(e) => { e.dataTransfer.setData("text/plain", `tile:${id}`); e.dataTransfer.effectAllowed = "move"; setDragGhost(e, e.currentTarget, pk.range); }}
                  className="absolute inset-0 flex cursor-grab flex-col items-center justify-center active:cursor-grabbing"
                >
                  <span className="pointer-events-none"><PokemonSprite looktype={pk.looktype} size={small ? 34 : 52} /></span>
                  <span className="pointer-events-none absolute bottom-0 left-0.5 rounded bg-void/70 px-0.5 text-[10px] leading-tight" aria-hidden>{rangeBadge(pk.range)}</span>
                </span>
              )}
              {pk && id != null && (
                <>
                  <button type="button" onClick={(e) => { e.stopPropagation(); onRemove(id); }} aria-label={t(m.tirar, { nome: pk.name })} className="absolute -right-1 -top-1 z-10 hidden size-4 items-center sm:flex justify-center rounded-full bg-danger text-void"><X className="size-3" aria-hidden /></button>
                  <button type="button" onClick={(e) => { e.stopPropagation(); onInfo(id); }} aria-label={t(m.ficha, { nome: pk.name })} className="absolute -left-1 -top-1 z-10 hidden size-4 items-center sm:flex justify-center rounded-full border border-line-strong bg-raised text-fg"><Info className="size-3" aria-hidden /></button>
                </>
              )}
            </div>
          );
        })}
      </div>
      <div className="relative z-10 mt-2 rounded-full bg-raised px-2.5 py-0.5 text-center text-xs font-medium text-mute">{t(m.seuLado)}</div>
    </div>
  );
}

export function RosterCard({ r, picked, onToggle, onInfo }: { r: RosterRow; picked: boolean; onToggle: () => void; onInfo: () => void }) {
  const t = useT();
  const nf = new Intl.NumberFormat(useLocale());
  return (
    <div
      draggable
      onPointerEnter={(e) => warmSprites(e.currentTarget)}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", `pk:${r.id}`); e.dataTransfer.effectAllowed = "copyMove"; setDragGhost(e, e.currentTarget, r.range); }}
      role="button"
      tabIndex={0}
      aria-pressed={picked}
      onClick={onToggle}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onToggle())}
      className={`relative flex cursor-pointer gap-2 rounded-lg border p-2 text-left transition-colors duration-150 ${picked ? "border-info/50 bg-info/10" : "border-transparent bg-tile hover:bg-raised"}`}
    >
      {picked && <span className="absolute left-1.5 top-1.5 z-10 flex size-4 items-center justify-center rounded-full bg-info text-void"><Check className="size-3" strokeWidth={3} aria-hidden /></span>}
      <span className="pointer-events-none"><PokemonSprite looktype={r.looktype} size={48} /></span>
      <div className="pointer-events-none min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{r.shiny ? "✨ " : ""}{r.name}</div>
        <div className="tnum truncate text-[11px] text-mute">{t(m.nv)} {nf.format(r.level)} · {r.inTeam ? t(m.equipe) : r.hunting ? t(m.hunt) : t(m.colecao)} · {rangeBadge(r.range)}</div>
        <div className="tnum text-xs font-semibold text-[#c89bff]">⚔ {nf.format(r.pvpPower)}</div>
        <PokemonSelos pk={r} compact className="mt-1" />
        <div className="mt-1 flex flex-wrap gap-1">{r.types.map((t) => <TypeChip key={t} type={t} />)}</div>
      </div>
      <button type="button" onClick={(e) => { e.stopPropagation(); onInfo(); }} aria-label={t(m.ficha, { nome: r.name })} className="absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full text-mute transition-colors hover:bg-raised hover:text-fg"><Info className="size-3.5" aria-hidden /></button>
    </div>
  );
}
