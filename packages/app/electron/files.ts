import { readFileSync, renameSync, writeFileSync } from 'node:fs';

/** Reads JSON written by the app. No file yet, or one that was cut, gives nothing. */
export function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/** Writes beside, then moves: a crash leaves the old file or the new one, never half of one. */
export function writeJson(file: string, value: unknown): void {
  const draft = `${file}.new`;
  writeFileSync(draft, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(draft, file);
}
