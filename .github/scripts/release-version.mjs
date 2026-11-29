import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-((?:alpha|beta)(?:\.[0-9]+)?))?$/;
export const RELEASE_COMMIT_RE = /^chore\(release\):/i;
export const SKIP_RELEASE_RE = /\[(?:skip release|release skip)\]/i;

const BUMP_RANK = { patch: 1, minor: 2, major: 3 };
const PR_MERGE_RE = /^Merge pull request #\d+/i;
const BREAKING_HEADER_RE = /^[a-z][a-z0-9-]*(?:\([^)]+\))?!:\s/i;
const BREAKING_BODY_RE = /^BREAKING[ -]CHANGE:\s/m;
const FEAT_HEADER_RE = /^feat(?:\([^)]+\))?:\s/i;

/**
 * Indica se o caminho alterado não afeta o app nem o empacotamento e,
 * portanto, não deve disparar uma nova release sozinho.
 */
export function isIgnoredReleasePath(filePath) {
  const normalized = String(filePath ?? "")
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .trim();
  if (!normalized) return true;
  if (normalized === "README.md" || normalized === "LICENSE") return true;
  if (normalized === "docs" || normalized.startsWith("docs/")) return true;
  if (normalized === ".github" || normalized.startsWith(".github/")) return true;
  if (normalized === "tools" || normalized.startsWith("tools/")) return true;
  if (normalized === "apps/site" || normalized.startsWith("apps/site/")) return true;
  return false;
}

/**
 * Calcula a próxima versão SemVer a partir de `currentVersion` e `bump`
 * (`patch`, `minor`, `major` ou uma versão explícita).
 */
export function bumpSemver(currentVersion, bump) {
  const currentText = String(currentVersion ?? "").trim();
  const currentMatch = currentText.match(SEMVER_RE);
  if (!currentMatch) {
    throw new Error(`Versão atual inválida: ${currentVersion}`);
  }

  const requested = String(bump ?? "").trim().replace(/^v/, "");
  if (["patch", "minor", "major"].includes(requested)) {
    let [major, minor, patch] = currentMatch.slice(1, 4).map(Number);
    if (requested === "major") [major, minor, patch] = [major + 1, 0, 0];
    if (requested === "minor") [minor, patch] = [minor + 1, 0];
    if (requested === "patch") patch += 1;
    return `${major}.${minor}.${patch}`;
  }

  if (SEMVER_RE.test(requested)) {
    return requested;
  }

  throw new Error(
    "Use auto, patch, minor, major ou uma versão SemVer explícita, como 1.2.3 ou 1.2.3-beta.1 (pré-releases: apenas -alpha[.N] ou -beta[.N]).",
  );
}

/**
 * Determina o impacto (`major`, `minor` ou `patch`) de um único commit
 * segundo Conventional Commits, retornando `null` para commits de release.
 */
export function parseCommitBump(subject, body = "") {
  const trimmedSubject = String(subject ?? "").trim();
  if (!trimmedSubject || RELEASE_COMMIT_RE.test(trimmedSubject)) {
    return null;
  }

  const bodyText = String(body ?? "");
  const candidates = [trimmedSubject];
  if (PR_MERGE_RE.test(trimmedSubject)) {
    const prTitle = bodyText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (prTitle) candidates.push(prTitle);
  }

  if (candidates.some((header) => BREAKING_HEADER_RE.test(header)) || BREAKING_BODY_RE.test(bodyText)) {
    return "major";
  }

  if (candidates.some((header) => FEAT_HEADER_RE.test(header))) {
    return "minor";
  }

  return "patch";
}

/**
 * Agrega os commits do intervalo e devolve o maior bump necessário,
 * ou `null` quando não há commits elegíveis.
 */
export function detectBumpFromCommits(commits) {
  let highest = null;
  for (const commit of commits ?? []) {
    const bump = parseCommitBump(commit?.subject, commit?.body ?? "");
    if (!bump) continue;
    if (!highest || BUMP_RANK[bump] > BUMP_RANK[highest]) {
      highest = bump;
    }
  }
  return highest;
}

function commitMatchesSkip(commit) {
  if (!commit) return false;
  const combined = `${commit.subject ?? ""}\n${commit.body ?? ""}`;
  return SKIP_RELEASE_RE.test(combined);
}

/**
 * Decide se o evento deve gerar uma nova release e qual versão publicar.
 */
export function planRelease({
  eventName,
  requestedBump = "auto",
  currentVersion,
  headTags = [],
  headCommit = null,
  commits = [],
  changedFiles = [],
  lastTag = null,
}) {
  const requested = String(requestedBump ?? "auto").trim() || "auto";

  if (eventName === "workflow_dispatch" && requested !== "auto") {
    const version = bumpSemver(currentVersion, requested);
    return {
      shouldRelease: true,
      version,
      tag: `v${version}`,
      bump: requested.replace(/^v/, ""),
      reason: "manual",
    };
  }

  const hasVersionTag = (headTags ?? []).some((tag) => /^v\d+\.\d+\.\d+/.test(String(tag)));
  if (hasVersionTag) {
    if (eventName === "push") {
      return { shouldRelease: false, reason: "already-tagged" };
    }
    throw new Error("O commit atual da main já possui uma tag de versão.");
  }

  if (headCommit && RELEASE_COMMIT_RE.test(String(headCommit.subject ?? "").trim())) {
    if (eventName === "push") {
      return { shouldRelease: false, reason: "release-commit" };
    }
    throw new Error("O commit atual da main já é um commit de release.");
  }

  if (eventName === "push") {
    if (commitMatchesSkip(headCommit)) {
      return { shouldRelease: false, reason: "skip-release" };
    }

    const nonMergeNonRelease = (commits ?? []).filter(
      (commit) => !commit?.isMerge && !RELEASE_COMMIT_RE.test(String(commit?.subject ?? "").trim()),
    );
    if (nonMergeNonRelease.length > 0 && nonMergeNonRelease.every(commitMatchesSkip)) {
      return { shouldRelease: false, reason: "skip-release" };
    }

    if ((changedFiles ?? []).length > 0 && changedFiles.every(isIgnoredReleasePath)) {
      return { shouldRelease: false, reason: "ignored-paths-only" };
    }
  }

  const detected = detectBumpFromCommits(commits);
  if (!detected) {
    if (eventName === "push") {
      return { shouldRelease: false, reason: "no-commits", lastTag };
    }
    throw new Error("Nenhum commit novo encontrado para calcular a próxima versão automaticamente.");
  }

  const version = bumpSemver(currentVersion, detected);
  return {
    shouldRelease: true,
    version,
    tag: `v${version}`,
    bump: detected,
    reason: "conventional-commits",
  };
}

/**
 * Grava a versão validada em `apps/desktop/package.json` e na raiz (se já tiver `version`).
 */
export function applyVersionFiles(version, rootDir = process.cwd()) {
  const normalized = String(version ?? "").trim().replace(/^v/, "");
  if (!SEMVER_RE.test(normalized)) {
    throw new Error(`Versão inválida para aplicar: ${version}`);
  }

  const desktopPath = join(rootDir, "apps", "desktop", "package.json");
  const desktop = JSON.parse(readFileSync(desktopPath, "utf8"));
  desktop.version = normalized;
  writeFileSync(desktopPath, `${JSON.stringify(desktop, null, 2)}\n`);

  const rootPath = join(rootDir, "package.json");
  const root = JSON.parse(readFileSync(rootPath, "utf8"));
  if (Object.hasOwn(root, "version")) {
    root.version = normalized;
    writeFileSync(rootPath, `${JSON.stringify(root, null, 2)}\n`);
  }

  return { version: normalized, tag: `v${normalized}` };
}

function runGit(args, { cwd = process.cwd(), allowFailure = false } = {}) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    if (allowFailure) return null;
    throw error;
  }
}

function readPlanContextFromGit(rootDir = process.cwd()) {
  const desktopPath = join(rootDir, "apps", "desktop", "package.json");
  const currentVersion = JSON.parse(readFileSync(desktopPath, "utf8")).version;

  const headTagsRaw = runGit(["tag", "--points-at", "HEAD", "--list", "v*"], { cwd: rootDir, allowFailure: true }) ?? "";
  const headTags = headTagsRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const headRaw = runGit(["log", "-1", "--format=%s%x1f%b", "HEAD"], { cwd: rootDir, allowFailure: true }) ?? "";
  const [headSubject = "", headBody = ""] = headRaw.split("\x1f");
  const headCommit = headSubject.trim() ? { subject: headSubject.trim(), body: headBody.trim() } : null;

  const lastTagRaw = runGit(["describe", "--tags", "--abbrev=0", "--match", "v*"], {
    cwd: rootDir,
    allowFailure: true,
  });
  const lastTag = lastTagRaw ? lastTagRaw.trim() : null;

  let range = "HEAD";
  if (lastTag) {
    range = `${lastTag}..HEAD`;
  } else {
    const before = String(process.env.BEFORE_SHA ?? "").trim();
    if (/^[0-9a-f]{40}$/i.test(before) && !/^0{40}$/.test(before)) {
      const exists = runGit(["cat-file", "-e", `${before}^{commit}`], { cwd: rootDir, allowFailure: true });
      if (exists !== null) {
        range = `${before}..HEAD`;
      }
    }
  }

  const logRaw = runGit(["log", range, "--format=%P%x1f%s%x1f%b%x1e"], { cwd: rootDir, allowFailure: true }) ?? "";
  const commits = logRaw
    .split("\x1e")
    .map((record) => record.replace(/^\r?\n/, ""))
    .filter((record) => record.length > 0)
    .map((record) => {
      const [parents = "", subject = "", body = ""] = record.split("\x1f");
      return {
        isMerge: parents.trim().split(/\s+/).filter(Boolean).length > 1,
        subject: subject.trim(),
        body: body.trim(),
      };
    })
    .filter((commit) => commit.subject.length > 0);

  const filesRaw = range.includes("..")
    ? (runGit(["diff", "--name-only", range], { cwd: rootDir, allowFailure: true }) ?? "")
    : (runGit(["diff-tree", "-m", "--first-parent", "--no-commit-id", "--name-only", "-r", "--root", "HEAD"], {
        cwd: rootDir,
        allowFailure: true,
      }) ?? "");
  const changedFiles = filesRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return { currentVersion, headTags, headCommit, commits, changedFiles, lastTag };
}

function runCli() {
  const [, , command, arg] = process.argv;
  if (command === "plan") {
    const context = readPlanContextFromGit(process.cwd());
    const result = planRelease({
      eventName: process.env.EVENT_NAME || "push",
      requestedBump: process.env.REQUESTED_BUMP || "auto",
      ...context,
    });

    process.stdout.write(
      `should_release=${result.shouldRelease} reason=${result.reason} tag=${result.tag ?? "-"} bump=${result.bump ?? "-"}\n`,
    );

    if (process.env.GITHUB_OUTPUT) {
      const lines = [
        `should_release=${result.shouldRelease}`,
        `version=${result.version ?? ""}`,
        `tag=${result.tag ?? ""}`,
        `bump=${result.bump ?? ""}`,
        `reason=${result.reason}`,
      ].join("\n");
      appendFileSync(process.env.GITHUB_OUTPUT, `${lines}\n`);
    }
    return;
  }

  if (command === "apply") {
    const applied = applyVersionFiles(arg, process.cwd());
    process.stdout.write(`${applied.tag}\n`);
    return;
  }

  throw new Error(`Subcomando desconhecido: ${command ?? "(vazio)"}. Use "plan" ou "apply <versão>".`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runCli();
}
