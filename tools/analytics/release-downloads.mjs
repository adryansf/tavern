#!/usr/bin/env node
/**
 * Envia ao PostHog, uma vez por dia, quantas vezes cada instalador do GitHub Releases foi baixado.
 * Roda no workflow `.github/workflows/downloads.yml`. Não há dado pessoal: só versão, nome do arquivo e contador.
 *
 * O contador do GitHub é acumulado (total desde a publicação). No PostHog, use "Property value → maximum" de
 * `downloads` por dia, ou a diferença entre dias, para ver downloads novos.
 *
 *   POSTHOG_PROJECT_KEY=phc_… POSTHOG_HOST=https://us.i.posthog.com node tools/analytics/release-downloads.mjs
 *   (GITHUB_TOKEN e GITHUB_REPOSITORY opcionais; DRY_RUN=1 só imprime)
 */

const INSTALLER = /\.(exe|msi|dmg|zip|deb|rpm|AppImage|tar\.gz)$/i;

/** Monta os eventos a partir da resposta de GET /repos/{repo}/releases. */
export function downloadEvents(releases, now = new Date()) {
  const timestamp = now.toISOString();
  const day = timestamp.slice(0, 10);
  const events = [];
  for (const rel of releases ?? []) {
    if (!rel || rel.draft) continue;
    const version = String(rel.tag_name ?? "").replace(/^v/, "");
    for (const asset of rel.assets ?? []) {
      if (!asset?.name || !INSTALLER.test(asset.name)) continue;
      events.push({
        event: "github_release_downloads",
        distinct_id: "github-releases",
        timestamp,
        properties: {
          version,
          prerelease: Boolean(rel.prerelease),
          asset: asset.name,
          downloads: Number(asset.download_count) || 0,
          day,
          $process_person_profile: false,
          $geoip_disable: true,
          $lib: "tavern-release-downloads",
        },
      });
    }
  }
  return events;
}

async function fetchReleases(repo, token) {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100&page=${page}`, {
      headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) throw new Error(`GitHub API ${res.status}`);
    const list = await res.json();
    all.push(...list);
    if (list.length < 100) break;
  }
  return all;
}

async function main() {
  const key = process.env.POSTHOG_PROJECT_KEY;
  const host = (process.env.POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/+$/, "");
  const repo = process.env.GITHUB_REPOSITORY || "adryansf/tavern";
  const dry = process.env.DRY_RUN === "1";
  if (!key && !dry) {
    console.log("POSTHOG_PROJECT_KEY vazio: nada a enviar.");
    return;
  }
  const events = downloadEvents(await fetchReleases(repo, process.env.GITHUB_TOKEN));
  if (dry) {
    console.log(JSON.stringify(events, null, 2));
    return;
  }
  if (events.length === 0) return;
  const res = await fetch(`${host}/batch/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: key, batch: events }),
  });
  if (!res.ok) throw new Error(`PostHog ${res.status}`);
  console.log(`${events.length} contadores enviados.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
