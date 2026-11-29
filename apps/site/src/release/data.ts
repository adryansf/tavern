import type { ReleaseInfo } from './classify.ts'

// O JSON é gerado pelo script `gen` (scripts/fetch-release.ts) e fica fora do git.
// O glob devolve {} quando o arquivo não existe (testes/typecheck sem rodar o `gen`).
const modules = import.meta.glob<ReleaseInfo | null>('../generated/release.json', {
  eager: true,
  import: 'default',
})

export const release: ReleaseInfo | null = modules['../generated/release.json'] ?? null
