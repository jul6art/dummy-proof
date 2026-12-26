import type { MenuItemConstructorOptions } from 'electron';
import type { Language } from './api.ts';

// The menu belongs to the main process, which does not read the catalogue of the interface.
const en = {
  about: 'About Dummy-Proof',
  hide: 'Hide Dummy-Proof',
  hideOthers: 'Hide Others',
  unhide: 'Show All',
  quit: 'Quit Dummy-Proof',
  edit: 'Edit',
  undo: 'Undo',
  redo: 'Redo',
  cut: 'Cut',
  copy: 'Copy',
  paste: 'Paste',
  selectAll: 'Select All',
  window: 'Window',
  minimize: 'Minimize',
  zoom: 'Zoom',
  close: 'Close Window',
  development: 'Development',
  reload: 'Reload',
  tools: 'Developer Tools',
};
const texts: Record<Language, typeof en> = {
  en,
  fr: {
    about: 'À propos de Dummy-Proof',
    hide: 'Masquer Dummy-Proof',
    hideOthers: 'Masquer les autres',
    unhide: 'Tout afficher',
    quit: 'Quitter Dummy-Proof',
    edit: 'Édition',
    undo: 'Annuler',
    redo: 'Rétablir',
    cut: 'Couper',
    copy: 'Copier',
    paste: 'Coller',
    selectAll: 'Tout sélectionner',
    window: 'Fenêtre',
    minimize: 'Réduire',
    zoom: 'Agrandir',
    close: 'Fermer la fenêtre',
    development: 'Développement',
    reload: 'Recharger',
    tools: 'Outils de développement',
  },
};

/** The menu bar: none, except on macOS, where the editing shortcuts only exist through it. */
export function menuOf(
  language: Language,
  { platform, development }: { platform: NodeJS.Platform; development: boolean },
): MenuItemConstructorOptions[] | null {
  if (platform !== 'darwin') return null;
  const text = texts[language];
  const menu: MenuItemConstructorOptions[] = [
    {
      label: 'Dummy-Proof',
      submenu: [
        { role: 'about', label: text.about },
        { type: 'separator' },
        { role: 'hide', label: text.hide },
        { role: 'hideOthers', label: text.hideOthers },
        { role: 'unhide', label: text.unhide },
        { type: 'separator' },
        { role: 'quit', label: text.quit },
      ],
    },
    {
      label: text.edit,
      submenu: [
        { role: 'undo', label: text.undo },
        { role: 'redo', label: text.redo },
        { type: 'separator' },
        { role: 'cut', label: text.cut },
        { role: 'copy', label: text.copy },
        { role: 'paste', label: text.paste },
        { role: 'selectAll', label: text.selectAll },
      ],
    },
    {
      label: text.window,
      submenu: [
        { role: 'minimize', label: text.minimize },
        { role: 'zoom', label: text.zoom },
        { role: 'close', label: text.close },
      ],
    },
  ];
  if (development) {
    menu.push({
      label: text.development,
      submenu: [
        { role: 'reload', label: text.reload },
        { role: 'toggleDevTools', label: text.tools },
      ],
    });
  }
  return menu;
}
