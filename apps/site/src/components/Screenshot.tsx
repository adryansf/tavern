import { useRef } from 'react'
import { dict, type Lang } from '../i18n'
import { CloseIcon } from './CloseIcon'

// Capturas de docs/images (modo de demonstração), copiadas para /images por scripts/copy-assets.ts. Todas têm 1440×900.
export type Shot = 'contas' | 'navegador' | 'mapa' | 'pvp' | 'mercado' | 'colecao'

/** Captura clicável: abre ampliada num <dialog> nativo (Esc ou clique fora fecham). */
export function Screenshot({ lang, name, alt, eager = false }: { lang: Lang; name: Shot; alt: string; eager?: boolean }) {
  const t = dict(lang).zoom
  const dialog = useRef<HTMLDialogElement>(null)
  const src = `/images/${name}.png`
  return (
    <>
      <button type="button" className="shot-btn" aria-label={`${t.open}: ${alt}`} onClick={() => dialog.current?.showModal()}>
        <img
          className="shot"
          src={src}
          width={1440}
          height={900}
          alt={alt}
          decoding="async"
          {...(eager ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
        />
      </button>
      <dialog
        ref={dialog}
        className="lightbox"
        aria-label={alt}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close()
        }}
      >
        <img className="lightbox__img" src={src} width={1440} height={900} alt={alt} loading="lazy" decoding="async" />
        <button type="button" className="lightbox__close" aria-label={t.close} onClick={() => dialog.current?.close()}>
          <CloseIcon />
        </button>
      </dialog>
    </>
  )
}
