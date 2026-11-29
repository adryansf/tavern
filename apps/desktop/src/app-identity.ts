/**
 * Identidade do app (nome, appId, ícones por plataforma).
 * O nome do produto em si vem de `productName` no package.json — é dele que o Electron tira a pasta de dados.
 */
import { Menu, nativeImage, type MenuItemConstructorOptions, type NativeImage } from "electron";
import { join } from "node:path";
import { tx, type Msg } from "./i18n.ts";

export const APP_NAME = "Tavern";
/** Igual ao `appId` do electron-builder.yml (Windows usa para agrupar a barra de tarefas e as notificações). */
export const APP_ID = "app.tavern.desktop";

/** Ícone da bandeja/barra de menus para a plataforma. `dir` é a pasta `tray/` copiada para dist pelo build. */
export function trayImage(dir: string, platform: NodeJS.Platform = process.platform): NativeImage {
  if (platform === "darwin") {
    // "Template": o macOS pinta de preto ou branco conforme o tema da barra de menus. O @2x é pego sozinho.
    const img = nativeImage.createFromPath(join(dir, "trayTemplate.png"));
    img.setTemplateImage(true);
    return img;
  }
  const img = nativeImage.createFromPath(join(dir, platform === "win32" ? "tray.ico" : "tray.png"));
  return img.isEmpty() ? nativeImage.createEmpty() : img;
}

const MENU = {
  about: { pt: "Sobre o {app}", en: "About {app}", es: "Acerca de {app}" },
  checkUpdates: { pt: "Verificar atualizações…", en: "Check for Updates…", es: "Buscar actualizaciones…" },
  hide: { pt: "Ocultar {app}", en: "Hide {app}", es: "Ocultar {app}" },
  hideOthers: { pt: "Ocultar outros", en: "Hide Others", es: "Ocultar otros" },
  unhide: { pt: "Mostrar tudo", en: "Show All", es: "Mostrar todo" },
  quit: { pt: "Sair do {app}", en: "Quit {app}", es: "Salir de {app}" },
  edit: { pt: "Editar", en: "Edit", es: "Editar" },
  undo: { pt: "Desfazer", en: "Undo", es: "Deshacer" },
  redo: { pt: "Refazer", en: "Redo", es: "Rehacer" },
  cut: { pt: "Recortar", en: "Cut", es: "Cortar" },
  copy: { pt: "Copiar", en: "Copy", es: "Copiar" },
  paste: { pt: "Colar", en: "Paste", es: "Pegar" },
  selectAll: { pt: "Selecionar tudo", en: "Select All", es: "Seleccionar todo" },
  window: { pt: "Janela", en: "Window", es: "Ventana" },
  minimize: { pt: "Minimizar", en: "Minimize", es: "Minimizar" },
  zoom: { pt: "Zoom", en: "Zoom", es: "Zoom" },
  close: { pt: "Fechar janela", en: "Close Window", es: "Cerrar ventana" },
  front: { pt: "Trazer tudo para a frente", en: "Bring All to Front", es: "Traer todo al frente" },
} satisfies Record<string, Msg>;

/**
 * Menu da aplicação, no idioma atual. No Windows e no Linux não há menu (a interface tem a sua própria navegação).
 * No macOS ele é obrigatório na prática: sem o menu Editar, ⌘C/⌘V/⌘A param de funcionar nos campos de texto.
 */
export function applicationMenu(platform: NodeJS.Platform = process.platform, extras: AppMenuExtras = {}): Menu | null {
  if (platform !== "darwin") return null;
  return Menu.buildFromTemplate(applicationMenuTemplate(extras));
}

/** Ações opcionais do menu do app. `onCheckUpdates` ausente = sem o item (ex.: em desenvolvimento). */
export interface AppMenuExtras {
  onCheckUpdates?: () => void;
}

export function applicationMenuTemplate(extras: AppMenuExtras = {}): MenuItemConstructorOptions[] {
  const t = (m: Msg) => tx(m, { app: APP_NAME });
  const onCheckUpdates = extras.onCheckUpdates;
  return [
    {
      label: APP_NAME,
      submenu: [
        { role: "about", label: t(MENU.about) },
        ...(onCheckUpdates ? [{ label: t(MENU.checkUpdates), click: () => onCheckUpdates() }] : []),
        { type: "separator" },
        { role: "hide", label: t(MENU.hide) },
        { role: "hideOthers", label: t(MENU.hideOthers) },
        { role: "unhide", label: t(MENU.unhide) },
        { type: "separator" },
        { role: "quit", label: t(MENU.quit) },
      ],
    },
    {
      label: t(MENU.edit),
      submenu: [
        { role: "undo", label: t(MENU.undo) },
        { role: "redo", label: t(MENU.redo) },
        { type: "separator" },
        { role: "cut", label: t(MENU.cut) },
        { role: "copy", label: t(MENU.copy) },
        { role: "paste", label: t(MENU.paste) },
        { role: "selectAll", label: t(MENU.selectAll) },
      ],
    },
    {
      label: t(MENU.window),
      submenu: [
        { role: "minimize", label: t(MENU.minimize) },
        { role: "zoom", label: t(MENU.zoom) },
        { role: "close", label: t(MENU.close) },
        { type: "separator" },
        { role: "front", label: t(MENU.front) },
      ],
    },
  ];
}
