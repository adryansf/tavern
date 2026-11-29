/**
 * Preload of game windows (browser mode). Bridges the hook injected in the page's main world
 * (see browser-host.ts) to the main process, and reports real user input for the auto-pause.
 */
import { contextBridge, ipcRenderer } from "electron";

const ev = (kind: string, ...args: unknown[]) => ipcRenderer.send("gw:ev", kind, ...args);

contextBridge.exposeInMainWorld("__tavernBridge", {
  frameIn: (d: string) => { if (typeof d === "string") ev("in", d); },
  frameOut: (d: string) => { if (typeof d === "string") ev("out", d); },
  open: () => ev("open"),
  close: (code: number, reason: string) => ev("close", typeof code === "number" ? code : null, typeof reason === "string" ? reason : ""),
});

let lastInput = 0;
const onInput = (e: Event) => {
  if (!e.isTrusted) return;
  const now = Date.now();
  if (now - lastInput < 1000) return; // throttle
  lastInput = now;
  ev("input");
};
// Clique, tecla e toque contam como "a pessoa assumiu o jogo" (pausa a automação). O scroll do mouse não:
// rolar a janela só para olhar não deve desligar o bot.
for (const type of ["mousedown", "keydown", "touchstart"]) window.addEventListener(type, onInput, true);
