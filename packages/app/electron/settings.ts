import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Language, Settings, Theme } from './api.ts';

const isTheme = (value: unknown): value is Theme =>
  value === 'system' || value === 'dark' || value === 'light';
const isLanguage = (value: unknown): value is Language => value === 'en' || value === 'fr';

function fields(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? { ...value } : {};
}

/** The settings of a first launch, on a system that prefers these languages. */
export function defaultSettings(languages: readonly string[]): Settings {
  const preferred = languages[0]?.slice(0, 2).toLowerCase();
  return { theme: 'system', language: isLanguage(preferred) ? preferred : 'en' };
}

/** Accepts exactly settings: the interface is not a trusted source. */
export function checkSettings(value: unknown): Settings {
  const { theme, language, ...others } = fields(value);
  if (!isTheme(theme) || !isLanguage(language) || Object.keys(others).length > 0) {
    throw new Error('Not settings');
  }
  return { theme, language };
}

/** Reads what it can of the file: a damaged one must not keep the app from starting. */
export function readSettings(file: string, start: Settings): Settings {
  let saved: Record<string, unknown> = {};
  try {
    saved = fields(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    // No file yet, or one that was cut: the defaults stand in.
  }
  return {
    theme: isTheme(saved.theme) ? saved.theme : start.theme,
    language: isLanguage(saved.language) ? saved.language : start.language,
  };
}

export function writeSettings(file: string, settings: Settings): void {
  // Written beside, then moved: a crash leaves the old file or the new one, never half of one.
  const draft = `${file}.new`;
  writeFileSync(draft, `${JSON.stringify(settings, null, 2)}\n`);
  renameSync(draft, file);
}
