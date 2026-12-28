import { computed, effect, Injectable, InjectionToken, inject, signal } from '@angular/core';
import type { Bridge, Settings } from '../../electron/api';

/** What the preload script exposes: the only way out of the interface. */
export const BRIDGE = new InjectionToken<Bridge>('bridge', {
  factory: () => (globalThis as unknown as { dummyProof: Bridge }).dummyProof,
});

/** The theme and the language the person chose. */
@Injectable({ providedIn: 'root' })
export class Preferences {
  private readonly bridge = inject(BRIDGE);
  private readonly settings = signal<Settings>({ theme: 'system', language: 'en', display: 'modern' });

  readonly language = computed(() => this.settings().language);
  readonly theme = computed(() => this.settings().theme);
  readonly display = computed(() => this.settings().display);

  constructor() {
    effect(() => {
      document.documentElement.lang = this.language();
    });
  }

  async load(): Promise<void> {
    this.settings.set(await this.bridge.readSettings());
    // Another window can have changed them.
    addEventListener('focus', () => {
      const before = this.settings();
      // The click that brought them here can have changed them since.
      const read = (settings: Settings) => this.settings() === before && this.settings.set(settings);
      this.bridge.readSettings().then(read, console.error);
    });
  }

  changeLanguage(): Promise<void> {
    return this.change({ language: this.language() === 'en' ? 'fr' : 'en' });
  }

  /** From the theme of the system, goes to the opposite of the one on screen. */
  changeTheme(): Promise<void> {
    const { theme } = this.settings();
    const dark = theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark';
    return this.change({ theme: dark ? 'light' : 'dark' });
  }

  async change(part: Partial<Settings>): Promise<void> {
    const before = this.settings();
    const asked = { ...before, ...part };
    this.settings.set(asked);
    try {
      await this.bridge.saveSettings(asked);
    } catch (error) {
      // What the person sees is what the next launch will show.
      console.error(error);
      if (this.settings() === asked) this.settings.set(before);
    }
  }
}
