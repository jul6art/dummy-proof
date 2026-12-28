import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { readJson, writeJson } from '../electron/files.ts';

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), 'files-'));
  onTestFinished(() => rmSync(path, { recursive: true, force: true, maxRetries: 10 }));
  return path;
}

it('writes a file at once, and leaves nothing beside it', () => {
  const at = folder();
  const file = join(at, 'a.json');
  expect(readJson(file)).toBeUndefined();
  for (const value of [{ a: 1 }, { a: 'é' }]) {
    writeJson(file, value);
    expect(readJson(file)).toEqual(value);
  }
  expect(readdirSync(at)).toEqual(['a.json']);
  expect(() => writeJson(join(at, 'nowhere/a.json'), {})).toThrow('ENOENT');
});

// The other systems replace a file whoever reads it.
it.runIf(process.platform === 'win32')(
  'waits for another program that reads the file on Windows',
  async () => {
    const file = join(folder(), 'a.json');
    writeFileSync(file, '{}');
    const hold =
      "$one = [IO.File]::Open($env:HELD, 'Open', 'Read', 'Read'); 'held'; Start-Sleep -Milliseconds 400; $one.Close()";
    const reader = spawn('powershell.exe', ['-NoProfile', '-Command', hold], {
      env: { ...process.env, HELD: file },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await once(reader.stdout, 'data');
    const started = performance.now();
    writeJson(file, { a: 1 });
    expect(performance.now() - started).toBeGreaterThan(100);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ a: 1 });
  },
);
