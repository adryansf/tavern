import { type Dispatch, type SetStateAction, useEffect, useState } from "react";

/**
 * Escolhas de tela (abas, filtros, ordenações) que sobrevivem a fechar e reabrir o app.
 * Ficam no localStorage deste computador com o prefixo `tavern.pref.`; valor salvo inválido (ou sem armazenamento) cai no padrão.
 */
const PREFIX = "tavern.pref.";

export function readPref(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

export function writePref(key: string, val: string) {
  try {
    localStorage.setItem(PREFIX + key, val);
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
}

const isValid = <T extends string>(v: string, valid: readonly T[] | ((v: string) => boolean)): v is T =>
  typeof valid === "function" ? valid(v) : (valid as readonly string[]).includes(v);

/** Lê a preferência `key` se ela for válida; senão devolve `fallback`. */
export function loadPref<T extends string>(key: string, valid: readonly T[] | ((v: string) => boolean), fallback: T): T {
  const v = readPref(key);
  return v !== null && isValid(v, valid) ? v : fallback;
}

/** Como useState, mas lembra o valor entre aberturas do app. `valid` é a lista de valores aceitos (ou um teste). */
export function usePref<T extends string>(
  key: string,
  valid: readonly T[] | ((v: string) => boolean),
  fallback: T,
): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(() => loadPref(key, valid, fallback));
  useEffect(() => writePref(key, v), [key, v]);
  return [v, setV];
}

/** Liga/desliga lembrado entre aberturas do app. */
export function usePrefBool(key: string, fallback: boolean): [boolean, Dispatch<SetStateAction<boolean>>] {
  const [v, setV] = useState<boolean>(() => {
    const raw = readPref(key);
    return raw === "1" ? true : raw === "0" ? false : fallback;
  });
  useEffect(() => writePref(key, v ? "1" : "0"), [key, v]);
  return [v, setV];
}
