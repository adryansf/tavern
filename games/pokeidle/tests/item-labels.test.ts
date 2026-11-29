import { expect, test } from "vitest";
import { displayName, isZmoveItem, itemIconPath, itemName } from "../src/item-labels.ts";

test.each([
  ["TM Disk Piece", "Fragmento de Z-Move"], ["6× TM Disk Piece", "6× Fragmento de Z-Move"],
  ["Fire-Type TM Disk", "Z-Move FIRE"], ["AoE TM Disk Piece", "AoE TM Disk Piece"],
  ["AoE TM Disk", "AoE TM Disk"], ["Cocoon Stone", "Cocoon Stone"], [null, ""],
])("uses the current game name for %s", (raw, label) => {
  expect(displayName(raw)).toBe(label);
});

test("looks up names by item ID", () => {
  expect([59194, 40530, 59201].map(itemName)).toEqual(["Fragmento de Z-Move", "AoE TM Disk Piece", "Z-Move FIRE"]);
});

test.each([
  [59194, "/img/itens/zmove/fragmento.png"], [40530, "/img/itens/zmove/aoe-peca.png"],
  [40575, "/img/itens/zmove/aoe-disco.png"], [59201, "/img/itens/zmove/fire.png"],
  [59247, "/img/itens/zmove/fairy.png"], [30, "/assets/site/assets/items/dark_gem.png"],
])("looks up the icon for %s", (id, path) => {
  expect(itemIconPath(id)).toBe(path);
});

test("Z-Move items are rare", () => {
  expect([59194, 40530, 40575, 1].map(isZmoveItem)).toEqual([true, true, true, false]);
});
