/**
 * Cache mais longo para as imagens do pokeidle.io que a INTERFACE do app mostra (ícones de itens, texturas de sprites).
 *
 * O site manda `max-age=14400` (4 h): depois disso o Chromium pergunta de novo a cada abertura e, sem internet, a imagem
 * some. Aqui a resposta passa a valer 7 dias e, vencida, continua aparecendo enquanto atualiza por trás (até 30 dias).
 * Só a sessão padrão (janela do app) usa isto; as janelas do jogo têm sessões próprias e ficam como o site manda.
 */
export const IMAGE_CACHE_CONTROL = "public, max-age=604800, stale-while-revalidate=2592000";
const IMAGE_EXT = /\.(png|gif|webp|jpe?g|svg)(?:$|\?)/i;

type Headers = Record<string, string[] | string>;

/** Cabeçalhos com o cache longo, ou null quando a resposta não é uma imagem do pokeidle.io que deu certo. */
export function withLongImageCache(url: string, statusCode: number, headers: Headers | undefined): Headers | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || (u.hostname !== "pokeidle.io" && !u.hostname.endsWith(".pokeidle.io"))) return null;
  if (statusCode !== 200 || !headers) return null;
  const typeKey = Object.keys(headers).find((k) => k.toLowerCase() === "content-type");
  const type = String(typeKey ? headers[typeKey] : "").toLowerCase();
  if (!type.startsWith("image/") && !IMAGE_EXT.test(u.pathname)) return null;
  const out: Headers = {};
  for (const [k, v] of Object.entries(headers)) {
    const lk = k.toLowerCase();
    if (lk === "cache-control" || lk === "expires" || lk === "pragma") continue;
    out[k] = v;
  }
  out["Cache-Control"] = [IMAGE_CACHE_CONTROL];
  return out;
}
