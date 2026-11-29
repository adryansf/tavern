/**
 * Regras comuns das sessões do Electron (partições).
 *
 * O padrão do Electron é conceder qualquer permissão pedida por uma página (câmera, microfone, localização...).
 * Toda sessão que carrega conteúdo de terceiros — ou que pode chegar a carregar, como a sessão padrão através de
 * janelas filhas — passa por `restrictPermissions`.
 */
import type { Session } from "electron";

/** Permissões que uma página pode ganhar sem perguntar. O resto (câmera, microfone, localização...) é negado. */
export const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set([
  "fullscreen",
  "pointerLock",
  "clipboard-sanitized-write",
  "notifications",
  "keyboardLock",
]);

const restricted = new WeakSet<Session>();

export function restrictPermissions(ses: Session, allowed: ReadonlySet<string> = ALLOWED_PERMISSIONS): void {
  if (restricted.has(ses)) return;
  restricted.add(ses);
  ses.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.has(permission)));
  ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
}

/** Origem de uma URL, ou null se ela não for válida. */
export function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}
