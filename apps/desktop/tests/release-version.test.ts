import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyVersionFiles,
  bumpSemver,
  detectBumpFromCommits,
  isIgnoredReleasePath,
  parseCommitBump,
  planRelease,
} from "../../../.github/scripts/release-version.mjs";

const tempDirs: string[] = [];

function makeTempRepo({ rootHasVersion = false, desktopVersion = "0.1.0" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "tavern-release-version-"));
  tempDirs.push(dir);
  mkdirSync(join(dir, "apps", "desktop"), { recursive: true });

  const rootPkg: Record<string, unknown> = { name: "tavern", private: true };
  if (rootHasVersion) rootPkg.version = desktopVersion;
  writeFileSync(join(dir, "package.json"), `${JSON.stringify(rootPkg, null, 2)}\n`);
  writeFileSync(
    join(dir, "apps", "desktop", "package.json"),
    `${JSON.stringify({ name: "@tavern/desktop", version: desktopVersion }, null, 2)}\n`,
  );
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("bumpSemver", () => {
  it("incrementa patch, minor e major monotonicamente", () => {
    expect(bumpSemver("0.1.0", "patch")).toBe("0.1.1");
    expect(bumpSemver("0.1.4", "minor")).toBe("0.2.0");
    expect(bumpSemver("1.4.2", "major")).toBe("2.0.0");
  });

  it("aceita versões explícitas com ou sem v e pré-releases alpha/beta", () => {
    expect(bumpSemver("0.1.0", "1.2.3")).toBe("1.2.3");
    expect(bumpSemver("0.1.0", "v1.2.3-beta.1")).toBe("1.2.3-beta.1");
    expect(bumpSemver("0.1.0", "0.2.0-alpha.2")).toBe("0.2.0-alpha.2");
  });

  it("incrementa a partir de pré-release para a próxima estável", () => {
    expect(bumpSemver("0.1.1-beta.1", "patch")).toBe("0.1.2");
    expect(bumpSemver("0.1.1-beta.1", "minor")).toBe("0.2.0");
  });

  it("rejeita sufixo inválido (-rc) ou formato não SemVer", () => {
    expect(() => bumpSemver("0.1.0", "1.2.3-rc.1")).toThrow();
    expect(() => bumpSemver("0.1.0", "qualquer-coisa")).toThrow();
    expect(() => bumpSemver("invalid", "patch")).toThrow();
  });
});

describe("isIgnoredReleasePath", () => {
  it("ignora documentação, licença e arquivos do .github", () => {
    expect(isIgnoredReleasePath("README.md")).toBe(true);
    expect(isIgnoredReleasePath("LICENSE")).toBe(true);
    expect(isIgnoredReleasePath("docs/RELEASING.md")).toBe(true);
    expect(isIgnoredReleasePath(".github/workflows/ci.yml")).toBe(true);
    expect(isIgnoredReleasePath("./docs/images/contas.png")).toBe(true);
    expect(isIgnoredReleasePath("apps/site/src/routes/index.tsx")).toBe(true);
    expect(isIgnoredReleasePath("tools/discord/setup.mjs")).toBe(true);
  });

  it("não ignora código, dependências ou lockfile", () => {
    expect(isIgnoredReleasePath("apps/ui/src/App.tsx")).toBe(false);
    expect(isIgnoredReleasePath("packages/core/src/index.ts")).toBe(false);
    expect(isIgnoredReleasePath("package.json")).toBe(false);
    expect(isIgnoredReleasePath("apps/site-other/x.ts")).toBe(false);
    expect(isIgnoredReleasePath("pnpm-lock.yaml")).toBe(false);
  });
});

describe("parseCommitBump e detectBumpFromCommits", () => {
  it("classifica fix, chore, refactor e mensagens livres como patch", () => {
    expect(parseCommitBump("fix: corrige botão")).toBe("patch");
    expect(parseCommitBump("chore(deps): atualiza vitest")).toBe("patch");
    expect(parseCommitBump("refactor: limpa helpers")).toBe("patch");
    expect(parseCommitBump("Ajuste rápido no layout")).toBe("patch");
  });

  it("classifica feat e feat(escopo) como minor", () => {
    expect(parseCommitBump("feat: adiciona suporte ao auto-updater")).toBe("minor");
    expect(parseCommitBump("feat(ui): novo banner de atualização")).toBe("minor");
  });

  it("classifica !: e BREAKING CHANGE no corpo como major", () => {
    expect(parseCommitBump("feat!: muda formato do cofre")).toBe("major");
    expect(parseCommitBump("fix(core)!: altera contrato de rotas")).toBe("major");
    expect(parseCommitBump("feat: altera API", "Detalhes\n\nBREAKING CHANGE: remove rota antiga")).toBe("major");
    expect(parseCommitBump("chore: migração", "BREAKING-CHANGE: nova chave")).toBe("major");
  });

  it("detecta feat/breaking dentro do título de merge commit do GitHub", () => {
    expect(
      parseCommitBump("Merge pull request #12 from adryansf/feat/novo-jogo", "feat: adiciona novo jogo"),
    ).toBe("minor");
    expect(
      parseCommitBump("Merge pull request #15 from adryansf/breaking", "feat!: altera formato"),
    ).toBe("major");
  });

  it("ignora commits chore(release): vX.Y.Z", () => {
    expect(parseCommitBump("chore(release): v0.1.1")).toBeNull();
  });

  it("prioriza major > minor > patch em detectBumpFromCommits", () => {
    expect(
      detectBumpFromCommits([
        { subject: "chore(release): v0.1.0" },
        { subject: "fix: ajuste" },
        { subject: "feat(ui): nova tela" },
      ]),
    ).toBe("minor");

    expect(
      detectBumpFromCommits([
        { subject: "feat(ui): nova tela" },
        { subject: "fix: ajuste", body: "BREAKING CHANGE: muda config" },
      ]),
    ).toBe("major");

    expect(detectBumpFromCommits([{ subject: "chore(release): v0.1.0" }])).toBeNull();
  });
});

describe("planRelease", () => {
  it("planeja minor em push com feat", () => {
    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.0",
        commits: [{ subject: "feat(updater): auto-update" }, { subject: "fix: detalhe" }],
        changedFiles: ["apps/desktop/src/updater.ts"],
      }),
    ).toEqual({
      shouldRelease: true,
      version: "0.2.0",
      tag: "v0.2.0",
      bump: "minor",
      reason: "conventional-commits",
    });
  });

  it("planeja patch em push apenas com fix", () => {
    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.0",
        commits: [{ subject: "fix: corrige bandeja" }],
        changedFiles: ["apps/desktop/src/main.ts"],
      }),
    ).toEqual({
      shouldRelease: true,
      version: "0.1.1",
      tag: "v0.1.1",
      bump: "patch",
      reason: "conventional-commits",
    });
  });

  it("pula push quando HEAD já tem tag de versão", () => {
    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.0",
        headTags: ["v0.1.0"],
        commits: [{ subject: "fix: corrige algo" }],
        changedFiles: ["apps/desktop/src/main.ts"],
      }),
    ).toEqual({
      shouldRelease: false,
      reason: "already-tagged",
    });
  });

  it("pula push quando HEAD é commit chore(release)", () => {
    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.1",
        headCommit: { subject: "chore(release): v0.1.1", body: "" },
        commits: [{ subject: "chore(release): v0.1.1" }],
        changedFiles: ["apps/desktop/package.json"],
      }),
    ).toEqual({
      shouldRelease: false,
      reason: "release-commit",
    });
  });

  it("respeita [skip release] no HEAD ou quando todos os commits não-merge pedem skip", () => {
    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.0",
        headCommit: { subject: "chore: ajuste interno [skip release]", body: "" },
        commits: [{ subject: "chore: ajuste interno [skip release]" }],
        changedFiles: ["apps/desktop/src/main.ts"],
      }),
    ).toEqual({
      shouldRelease: false,
      reason: "skip-release",
    });

    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.0",
        headCommit: { subject: "Merge pull request #7 from user/branch", body: "chore: sem release" },
        commits: [
          { subject: "Merge pull request #7 from user/branch", body: "chore: sem release", isMerge: true },
          { subject: "fix: ajuste 1 [skip release]", isMerge: false },
          { subject: "fix: ajuste 2 [release skip]", isMerge: false },
        ],
        changedFiles: ["apps/desktop/src/main.ts"],
      }),
    ).toEqual({
      shouldRelease: false,
      reason: "skip-release",
    });

    // Quando apenas 1 de 2 commits tem [skip release], a release ainda acontece
    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.0",
        headCommit: { subject: "Merge pull request #8 from user/branch", body: "fix: parte real" },
        commits: [
          { subject: "Merge pull request #8 from user/branch", body: "fix: parte real", isMerge: true },
          { subject: "chore: preparo [skip release]", isMerge: false },
          { subject: "fix: correção real", isMerge: false },
        ],
        changedFiles: ["apps/desktop/src/main.ts"],
      }),
    ).toMatchObject({
      shouldRelease: true,
      version: "0.1.1",
      tag: "v0.1.1",
    });
  });

  it("ignora push com alterações somente em docs e .github, mas libera se houver arquivo de código", () => {
    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.0",
        commits: [{ subject: "docs: atualiza guia" }],
        changedFiles: ["docs/RELEASING.md", ".github/workflows/ci.yml"],
      }),
    ).toEqual({
      shouldRelease: false,
      reason: "ignored-paths-only",
    });

    expect(
      planRelease({
        eventName: "push",
        currentVersion: "0.1.0",
        commits: [{ subject: "fix: ajuste com doc" }],
        changedFiles: ["docs/RELEASING.md", "apps/desktop/src/main.ts"],
      }),
    ).toMatchObject({
      shouldRelease: true,
      version: "0.1.1",
    });
  });

  it("permite workflow_dispatch manual explícito mesmo com HEAD tagueado ou sem commits", () => {
    expect(
      planRelease({
        eventName: "workflow_dispatch",
        requestedBump: "0.2.0-beta.1",
        currentVersion: "0.1.0",
        headTags: ["v0.1.0"],
        commits: [],
      }),
    ).toEqual({
      shouldRelease: true,
      version: "0.2.0-beta.1",
      tag: "v0.2.0-beta.1",
      bump: "0.2.0-beta.1",
      reason: "manual",
    });
  });

  it("lança erro no workflow_dispatch com bump auto se HEAD já estiver tagueado", () => {
    expect(() =>
      planRelease({
        eventName: "workflow_dispatch",
        requestedBump: "auto",
        currentVersion: "0.1.0",
        headTags: ["v0.1.0"],
        commits: [],
      }),
    ).toThrow();
  });
});

describe("applyVersionFiles", () => {
  it("atualiza apps/desktop/package.json e preserva package.json raiz sem version", () => {
    const dir = makeTempRepo({ rootHasVersion: false, desktopVersion: "0.1.0" });
    const res = applyVersionFiles("0.2.0", dir);
    expect(res).toEqual({ version: "0.2.0", tag: "v0.2.0" });

    const desktop = JSON.parse(readFileSync(join(dir, "apps", "desktop", "package.json"), "utf8"));
    const root = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    expect(desktop.version).toBe("0.2.0");
    expect(Object.hasOwn(root, "version")).toBe(false);
  });

  it("atualiza também package.json raiz quando já possui version", () => {
    const dir = makeTempRepo({ rootHasVersion: true, desktopVersion: "0.1.0" });
    applyVersionFiles("v0.1.1-beta.1", dir);

    const desktop = JSON.parse(readFileSync(join(dir, "apps", "desktop", "package.json"), "utf8"));
    const root = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    expect(desktop.version).toBe("0.1.1-beta.1");
    expect(root.version).toBe("0.1.1-beta.1");
  });
});
