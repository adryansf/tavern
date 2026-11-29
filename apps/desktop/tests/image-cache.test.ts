import { describe, expect, it } from "vitest";
import { IMAGE_CACHE_CONTROL, withLongImageCache } from "../src/image-cache.ts";

describe("cache longo das imagens do pokeidle.io na janela do app", () => {
  it("troca o cache-control de imagens do pokeidle.io e mantém o resto", () => {
    const out = withLongImageCache("https://pokeidle.io/assets/items/potion.png", 200, {
      "Content-Type": ["image/png"],
      "cache-control": ["public, max-age=14400"],
      Expires: ["Mon, 01 Jan 2024 00:00:00 GMT"],
      ETag: ['W/"abc"'],
    });
    expect(out).toEqual({ "Content-Type": ["image/png"], ETag: ['W/"abc"'], "Cache-Control": [IMAGE_CACHE_CONTROL] });
  });

  it("não mexe em outros sites, em erros nem em respostas que não são imagem", () => {
    expect(withLongImageCache("https://evil.example/x.png", 200, { "content-type": ["image/png"] })).toBeNull();
    expect(withLongImageCache("https://pokeidle.io.evil.example/x.png", 200, { "content-type": ["image/png"] })).toBeNull();
    expect(withLongImageCache("http://pokeidle.io/x.png", 200, { "content-type": ["image/png"] })).toBeNull();
    expect(withLongImageCache("https://pokeidle.io/x.png", 404, { "content-type": ["image/png"] })).toBeNull();
    expect(withLongImageCache("https://pokeidle.io/api/dados", 200, { "content-type": ["application/json"] })).toBeNull();
    expect(withLongImageCache("nao é url", 200, {})).toBeNull();
  });
});
