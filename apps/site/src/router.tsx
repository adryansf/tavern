import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  // Sem a restauração de rolagem do roteador: ela grava posições no sessionStorage, e o site só guarda no navegador
  // as duas chaves do aviso de privacidade. As páginas são carregamentos completos e o navegador já restaura a rolagem.
  return createRouter({ routeTree, scrollRestoration: false })
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
