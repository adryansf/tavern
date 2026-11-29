// Capturas de docs/images (modo de demonstração), copiadas para /images por scripts/copy-assets.ts. Todas têm 1440×900.
export type Shot = 'contas' | 'navegador' | 'mapa' | 'pvp' | 'mercado' | 'colecao'

export function Screenshot({ name, alt, eager = false }: { name: Shot; alt: string; eager?: boolean }) {
  return (
    <img
      className="shot"
      src={`/images/${name}.png`}
      width={1440}
      height={900}
      alt={alt}
      decoding="async"
      {...(eager ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
    />
  )
}
