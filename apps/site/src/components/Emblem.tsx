// Emblema e wordmark da marca, gerados de apps/desktop/scripts/brand.mjs em /brand por scripts/copy-assets.ts.
export function Emblem({ size, className }: { size: number; className?: string }) {
  // O SVG do emblema tem proporção 392×472.
  return (
    <img
      className={className}
      src="/brand/emblem.svg"
      width={size}
      height={Math.round((size * 472) / 392)}
      alt=""
      aria-hidden="true"
    />
  )
}

export function Wordmark({ height, alt }: { height: number; alt: string }) {
  // O SVG do wordmark tem proporção 846×148.
  return <img src="/brand/wordmark.svg" width={Math.round((height * 846) / 148)} height={height} alt={alt} />
}
