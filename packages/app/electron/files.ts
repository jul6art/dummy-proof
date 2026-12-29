import { readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';

/** Reads JSON written by the app. No file yet, or one that was cut, gives nothing. */
export function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/**
 * Puts a file in place of another one. Windows refuses it for as long as another program reads the first one, like the
 * agent, its plugin or an antivirus: that is an instant, or more on a computer that has a lot to do.
 */
export function replace(draft: string, file: string): void {
  for (const start = performance.now(); ; ) {
    try {
      renameSync(draft, file);
      return;
    } catch (error) {
      const { code } = Object(error) as { code?: string };
      const isHeld = process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '');
      if (!isHeld || performance.now() - start > 3_000) throw error;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
  }
}

/** Writes beside, then moves: a crash leaves the old file or the new one, never half of one. */
export function writeJson(file: string, value: unknown): void {
  const draft = `${file}.new`;
  writeFileSync(draft, `${JSON.stringify(value, null, 2)}\n`);
  replace(draft, file);
}

/** The folder of a project as the plugin names it. One that is gone keeps its name. */
export function rootOf(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
}
