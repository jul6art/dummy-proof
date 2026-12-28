import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { startLineOf } from '../electron/launcher.ts';

const app = 'C:\\Users\\Zoé & O’Brien\\AppData\\Dummy-Proof\\plugin';

it('is a line for the shell of the system, whatever is in the path', () => {
  expect(startLineOf('hook', "/Users/o'brien/The app", 'codex', 'darwin')).toBe(
    "'/Users/o'\\''brien/The app/launcher/run' '/Users/o'\\''brien/The app/dist/hook.mjs'",
  );
  expect(startLineOf('status', '/opt/app', 'claude-code', 'linux')).toBe(
    "'/opt/app/launcher/run' '/opt/app/dist/status.mjs'",
  );
});

it('is a line that both shells of Windows read, and that begins with a dot', () => {
  expect(startLineOf('status', 'C:\\app\\plugin', 'claude-code', 'win32')).toBe(
    ". C:/app/plugin/launcher/on' 'windows.cmd status",
  );
  expect(startLineOf('status', app, 'claude-code', 'win32')).toBe(
    `. C:/Users/Zo'é & 'O"’"Brien/AppData/Dummy-Proof/plugin/launcher/on' 'windows.cmd status`,
  );
  expect(startLineOf('hook', app, 'codex', 'win32')).toBe(`"${app}\\launcher\\on windows.cmd" hook`);
});

const bash = 'C:\\Program Files\\Git\\bin\\bash.exe';
/** As each of them is given a line. */
const shells: [name: string, file: string, how: string[]][] = [
  ['PowerShell', 'powershell.exe', ['-NoProfile', '-Command']],
  ['Git Bash', bash, ['-c']],
];

describe.runIf(process.platform === 'win32')('on Windows', () => {
  it.each(shells)('is started by %s, with all that it reads and writes', (_, file, how) => {
    if (file === bash && !existsSync(bash)) return;
    for (const name of ["Zoé & (O'Brien)", 'A&B', '100% a^b!', 'O’Brien', '$HOME `x` [z]', '#{a,b}']) {
      const plugin = join(mkdtempSync(join(tmpdir(), 'launcher-')), name, 'plugin');
      mkdirSync(join(plugin, 'dist'), { recursive: true });
      cpSync(fileURLToPath(new URL('../../plugin/launcher', import.meta.url)), join(plugin, 'launcher'), {
        recursive: true,
      });
      writeFileSync(
        join(plugin, 'dist/status.mjs'),
        `process.stdin.on('data', (said) => process.stdout.write('said ' + said));`,
      );
      const line = startLineOf('status', plugin, 'claude-code');
      const env = { ...process.env, DUMMY_PROOF_RUNTIME: process.execPath };
      expect(
        execFileSync(file, [...how, line], { env, input: 'one · 42 %' })
          .toString('utf8')
          .trimEnd(),
      ).toBe('said one · 42 %');
    }
  });
});
