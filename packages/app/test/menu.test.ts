import type { MenuItemConstructorOptions } from 'electron';
import { expect, it } from 'vitest';
import { menuOf } from '../electron/menu.ts';

const labels = (menu: MenuItemConstructorOptions[] | null) =>
  (menu ?? []).flatMap(({ label, submenu }) => [
    label,
    ...(submenu as MenuItemConstructorOptions[]).filter((i) => i.type !== 'separator').map((i) => i.label),
  ]);
const roles = (menu: MenuItemConstructorOptions[] | null) =>
  (menu ?? []).flatMap(({ submenu }) => (submenu as MenuItemConstructorOptions[]).map((i) => i.role));

it('has a menu on macOS only, where copy and paste depend on it', () => {
  expect(menuOf('en', { platform: 'win32', development: true })).toBeNull();
  expect(menuOf('en', { platform: 'linux', development: false })).toBeNull();
  expect(roles(menuOf('en', { platform: 'darwin', development: false }))).toEqual(
    expect.arrayContaining(['copy', 'paste', 'selectAll', 'quit']),
  );
});

it('names every item, in both languages', () => {
  const [en, fr] = (['en', 'fr'] as const).map((l) =>
    labels(menuOf(l, { platform: 'darwin', development: true })),
  );
  expect(en).toContain('Paste');
  expect(fr).toContain('Coller');
  expect(en?.every(Boolean) && fr?.every(Boolean)).toBe(true);
  expect(en?.filter((label) => fr?.includes(label))).toEqual(['Dummy-Proof']);
});

it('keeps the reload and the developer tools out of an installed app', () => {
  const developer = ['reload', 'toggleDevTools'];
  const installed = roles(menuOf('en', { platform: 'darwin', development: false }));
  expect(installed.filter((role) => role && developer.includes(role))).toEqual([]);
  expect(roles(menuOf('en', { platform: 'darwin', development: true }))).toEqual(
    expect.arrayContaining(developer),
  );
});
