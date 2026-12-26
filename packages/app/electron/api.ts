// What crosses between the main process and the interface. Types only: the interface imports nothing else.
export type Theme = 'system' | 'dark' | 'light';
export type Language = 'en' | 'fr';

export interface Settings {
  theme: Theme;
  language: Language;
}

/** What the preload script gives the interface, under `window.dummyProof`. */
export interface Bridge {
  readSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
}
