import type { Display, Language, Settings, Theme } from './api.ts';
import { readJson, writeJson } from './files.ts';

const isTheme = (value: unknown): value is Theme =>
  value === 'system' || value === 'dark' || value === 'light';
const isLanguage = (value: unknown): value is Language => value === 'en' || value === 'fr';
const isDisplay = (value: unknown): value is Display => value === 'modern' || value === 'classic';

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? { ...value } : {};
}

/** The settings of a first launch, on a system that prefers these languages. */
export function defaultSettings(languages: readonly string[]): Settings {
  const preferred = languages[0]?.slice(0, 2).toLowerCase();
  return { theme: 'system', language: isLanguage(preferred) ? preferred : 'en', display: 'modern' };
}

/** Accepts exactly settings: the interface is not a trusted source. */
export function checkSettings(value: unknown): Settings {
  const { theme, language, display, ...others } = fields(value);
  if (!isTheme(theme) || !isLanguage(language) || !isDisplay(display) || Object.keys(others).length > 0) {
    throw new Error('Not settings');
  }
  return { theme, language, display };
}

/** Reads what it can of the file: a damaged one must not keep the app from starting. */
export function readSettings(file: string, start: Settings): Settings {
  const saved = fields(readJson(file));
  return {
    theme: isTheme(saved.theme) ? saved.theme : start.theme,
    language: isLanguage(saved.language) ? saved.language : start.language,
    display: isDisplay(saved.display) ? saved.display : start.display,
  };
}

export function writeSettings(file: string, settings: Settings): void {
  writeJson(file, settings);
}
