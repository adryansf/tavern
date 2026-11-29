import { toReleaseInfo } from './classify.ts'
import type { GitHubRelease, ReleaseInfo } from './classify.ts'

export async function fetchLatestRelease(
  fetchImpl: typeof fetch,
  token?: string,
  apiBase = 'https://api.github.com',
): Promise<ReleaseInfo | null> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'tavern-site-build',
    }
    if (token) headers.Authorization = `Bearer ${token}`
    const res = await fetchImpl(`${apiBase}/repos/adryansf/tavern/releases/latest`, { headers })
    if (res.status !== 200) {
      console.warn(`[release] GitHub respondeu ${res.status}; seguindo sem dados da release`)
      return null
    }
    const api = (await res.json()) as GitHubRelease
    if (typeof api?.tag_name !== 'string' || !Array.isArray(api.assets)) {
      console.warn('[release] resposta inesperada do GitHub; seguindo sem dados da release')
      return null
    }
    return toReleaseInfo(api)
  } catch (err) {
    console.warn(`[release] falha ao consultar o GitHub (${(err as Error).message}); seguindo sem dados da release`)
    return null
  }
}
