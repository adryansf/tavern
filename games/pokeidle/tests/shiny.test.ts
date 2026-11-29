import { expect, test, vi } from "vitest";
import { SessionStore, ShinyTracker, huntIsOutland } from "../src/session-stats.ts";

test("matches a failed ball to a flee and handles slot reuse", () => {
  const tracker = new ShinyTracker();
  tracker.handle({ k: "morte", quem: "selvagem", slot: 2, nome: "Pupitar" });
  expect(tracker.handle({ k: "bola", slot: 2, shiny: true, sucesso: false })).toEqual([true, false]);
  expect(tracker.handle({ k: "fugiu", nome: "Pupitar", shiny: true })).toEqual([false, false]);
  tracker.handle({ k: "morte", quem: "selvagem", slot: 2, nome: "Pupitar" });
  expect(tracker.handle({ k: "bola", slot: 2, shiny: true, sucesso: true })).toEqual([true, true]);
  expect(tracker.handle({ k: "bola", slot: 2, shiny: true, sucesso: true })).toEqual([false, false]);
  expect([tracker.seen, tracker.captured]).toEqual([2, 1]);
});

test("counts unrelated flees and deduplicates repeated attempts", () => {
  const tracker = new ShinyTracker();
  tracker.handle({ k: "morte", quem: "selvagem", slot: 1, nome: "Pupitar" });
  tracker.handle({ k: "bola", slot: 1, shiny: true, sucesso: false });
  expect(tracker.handle({ k: "fugiu", nome: "Ralts", shiny: true })).toEqual([true, false]);
  expect(tracker.handle({ k: "bola", slot: 1, shiny: true, sucesso: true })).toEqual([false, true]);
  expect([tracker.seen, tracker.captured]).toEqual([2, 1]);
});

test("visibility tracks Outland and unknown hunts", () => {
  const hunts = [{ slug: "one", area: "kanto" }, { slug: "two", area: "outland", regiao: "outland2" },
    { slug: "three", area: "orre", regiao: "outland3" }];
  expect(huntIsOutland(hunts, "one")).toBe(false);
  expect(huntIsOutland(hunts, "two")).toBe(true);
  expect(huntIsOutland(hunts, "three")).toBe(true);
  expect(huntIsOutland(hunts, "unknown")).toBeNull();
  expect(huntIsOutland([{ slug: "x" }], "x")).toBeNull();
});

test("stores shinies and accepts session saves without them", () => {
  const store = new SessionStore("missing-session-file.json");
  vi.spyOn(store, "_write").mockImplementation(() => {});
  store.save("acc1", 1, { key: 2 }, { seen: 3, captured: 1 });
  expect(store.get("acc1")?.shinies).toEqual({ seen: 3, captured: 1 });
  store.save("acc2", 1, {});
  expect(store.get("acc2")?.shinies).toEqual({});
});
