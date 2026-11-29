import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error script .mjs sem tipos
import { collectPackages, renderNotices } from "../scripts/third-party-notices.mjs";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function pkg(root: string, name: string, version: string, license: string, licenseText?: string) {
  const dir = join(root, "node_modules", name);
  mkdirSync(join(dir, "lib"), { recursive: true });
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name, version, license }));
  writeFileSync(join(dir, "lib", "index.js"), "");
  if (licenseText) writeFileSync(join(dir, "LICENSE"), licenseText);
  return join(dir, "lib", "index.js");
}

describe("third-party notices", () => {
  it("lists only bundled packages, once each, with their license text", () => {
    const root = mkdtempSync(join(tmpdir(), "tavern-notices-"));
    dirs.push(root);
    const a = pkg(root, "alpha", "1.0.0", "MIT", "MIT License\nCopyright (c) Alpha");
    const b = pkg(root, "@scope/beta", "2.1.0", "Apache-2.0");
    const list = collectPackages([a, a, b, join(root, "src", "own-code.ts")]);
    expect(list.map((p: { name: string }) => p.name)).toEqual(["@scope/beta", "alpha"]);
    const text = renderNotices(list);
    expect(text).toContain("alpha 1.0.0");
    expect(text).toContain("Copyright (c) Alpha");
    expect(text).toContain("@scope/beta 2.1.0");
    expect(text).toContain("vale a licença Apache-2.0");
    expect(text).not.toContain("own-code");
  });
});
