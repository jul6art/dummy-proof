import { TestBed } from '@angular/core/testing';
import type { Settings } from '../../electron/api';
import { BRIDGE, Preferences } from '../shell/preferences';
import { Root } from './root';

async function open(settings: Settings, saveSettings = vi.fn().mockResolvedValue(undefined)) {
  // jsdom has no media queries: a system in its light theme.
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  TestBed.configureTestingModule({
    providers: [{ provide: BRIDGE, useValue: { readSettings: async () => settings, saveSettings } }],
  });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(Root);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  const press = async (name: string) => {
    const button = [...page.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === name);
    if (!button) throw new Error(`no button: ${name}`);
    button.click();
    await fixture.whenStable();
  };
  return { page, press, saveSettings };
}

describe('the shell', () => {
  it('speaks the language of the settings and changes it in place', async () => {
    const { page, press, saveSettings } = await open({ theme: 'dark', language: 'en' });
    expect(page.querySelector('h1')?.textContent).toBe('Projects');
    await press('Passer en français');
    expect(page.querySelector('h1')?.textContent).toBe('Projets');
    expect(document.documentElement.lang).toBe('fr');
    expect(saveSettings).toHaveBeenCalledWith({ theme: 'dark', language: 'fr' });
    await press('Switch to English');
    expect(page.querySelector('h1')?.textContent).toBe('Projects');
  });

  it('leaves the theme of the system for the opposite one', async () => {
    const { press, saveSettings } = await open({ theme: 'system', language: 'en' });
    await press('Change the theme');
    expect(saveSettings).toHaveBeenLastCalledWith({ theme: 'dark', language: 'en' });
    await press('Change the theme');
    expect(saveSettings).toHaveBeenLastCalledWith({ theme: 'light', language: 'en' });
  });

  it('goes back to the previous choice when it cannot be saved', async () => {
    const { page, press } = await open(
      { theme: 'dark', language: 'en' },
      vi.fn().mockRejectedValue(new Error('disk full')),
    );
    await press('Passer en français');
    expect(page.querySelector('h1')?.textContent).toBe('Projects');
  });

  it('signs the same way in both languages', async () => {
    const { page, press } = await open({ theme: 'dark', language: 'en' });
    const signature = () => page.querySelector('footer a')?.outerHTML;
    const english = signature();
    expect(english).toContain('https://devinthehood.com');
    await press('Passer en français');
    expect(signature()).toBe(english);
  });
});
