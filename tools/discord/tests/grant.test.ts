import { describe, expect, it } from "vitest";
import { parseKind, parseUserId, planChange } from "../grant.mjs";

describe("parseKind", () => {
  it("aceita unico (com ou sem acento) e mensal", () => {
    expect(parseKind("unico")).toBe("unico");
    expect(parseKind("Único")).toBe("unico");
    expect(parseKind("MENSAL")).toBe("mensal");
  });
  it("rejeita o resto", () => {
    expect(parseKind("anual")).toBeNull();
    expect(parseKind(undefined)).toBeNull();
  });
});

describe("planChange", () => {
  it("dá o cargo do tipo de apoio", () => {
    expect(planChange("unico", false)).toEqual({ add: ["unico"], remove: [] });
    expect(planChange("mensal", false)).toEqual({ add: ["mensal"], remove: [] });
  });
  it("quem cancela o mensal continua Apoiador", () => {
    expect(planChange("mensal", true)).toEqual({ add: ["unico"], remove: ["mensal"] });
  });
  it("remover o único só tira o cargo", () => {
    expect(planChange("unico", true)).toEqual({ add: [], remove: ["unico"] });
  });
});

describe("parseUserId", () => {
  it("aceita ID e menção", () => {
    expect(parseUserId("123456789012345678")).toBe("123456789012345678");
    expect(parseUserId("<@123456789012345678>")).toBe("123456789012345678");
    expect(parseUserId("<@!123456789012345678>")).toBe("123456789012345678");
  });
  it("rejeita nome de usuário", () => expect(parseUserId("fulano")).toBeNull());
});
