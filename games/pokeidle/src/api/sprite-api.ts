import { createLogger, json, msgs, tx, type Router } from "@tavern/core";
import { OutfitSprites } from "../sprite-outfit.ts";
import { pathInt } from "./validate.ts";

const log = createLogger("sprite_outfit");

const m = msgs({
  invalido: { pt: "looktype inválido", en: "invalid looktype", es: "looktype no válido" },
  semSprite: { pt: "esse looktype não tem sprite", en: "this looktype has no sprite", es: "este looktype no tiene sprite" },
  indisponivel: { pt: "sprite indisponível", en: "sprite unavailable", es: "sprite no disponible" },
});

export function registerSpriteRoutes(router: Router): void {
  const sprites = new OutfitSprites();
  router.get("/api/sprite/:looktype", async req => {
    const looktype = pathInt(req, "looktype");
    if (!(looktype > 0 && looktype < 10_000_000)) return json(400, { error: tx(m.invalido) });
    try {
      const data = await sprites.get(looktype);
      if (data === null) return json(404, { error: tx(m.semSprite) });
      return json(200, data, { "cache-control": "max-age=21600" });
    } catch (error) {
      log.warn(`sprite ${looktype} indisponível`, error);
      return json(502, { error: tx(m.indisponivel) });
    }
  });
}
