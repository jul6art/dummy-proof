import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findAgent, loginPath, versionOf } from '../electron/agent.ts';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'agent-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const script = (name: string, body: string) => {
  const file = join(folder, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  return file;
};

describe('looking for the agent', () => {
  it('takes the first file of the path that has its name', () => {
    const [empty, first, second] = ['empty', 'first', 'second'].map((name) => {
      mkdirSync(join(folder, name));
      return join(folder, name);
    }) as [string, string, string];
    script('first/claude.exe', '');
    script('second/claude.exe', '');
    const path = ['', 'relative', empty, first, second].join(delimiter);
    expect(findAgent(path, 'win32')).toBe(join(first, 'claude.exe'));
    expect(findAgent(empty, 'win32')).toBeUndefined();
  });

  // Windows has no execution right on a file: its extension decides, which the test above covers.
  it.skipIf(process.platform === 'win32')('passes over a folder and a file it cannot run', () => {
    for (const name of ['a', 'b', 'c']) mkdirSync(join(folder, name));
    mkdirSync(join(folder, 'a/claude'));
    writeFileSync(join(folder, 'b/claude'), '');
    script('c/claude', '');
    const path = ['a', 'b', 'c'].map((name) => join(folder, name)).join(delimiter);
    expect(findAgent(path, 'darwin')).toBe(join(folder, 'c/claude'));
  });
});

// Written with shell scripts, which Windows cannot run. There, the fake agent of the e2e tests answers.
describe.skipIf(process.platform === 'win32')('asking the agent and the shell', () => {
  it('reads the version, whatever is around it', async () => {
    expect(await versionOf(script('one', 'echo "2.1.7 (Claude Code)"'), '')).toBe('2.1.7');
    expect(await versionOf(script('two', 'echo "3.0.0-beta.2 (Claude Code)"'), '')).toBe('3.0.0-beta.2');
    const chatty = 'echo "Update available: 9.9.9"; echo "2.1.7 (Claude Code)"; echo "8.8.8"';
    expect(await versionOf(script('three', chatty), '')).toBe('2.1.7');
  });

  it('has no version when the agent fails, says nothing of the kind, or never ends', async () => {
    expect(await versionOf(script('one', 'echo "1.2.3 (Claude Code)"; exit 1'), '')).toBeUndefined();
    expect(await versionOf(script('two', 'echo "9.9.9 is available"'), '')).toBeUndefined();
    expect(await versionOf(script('three', 'exec /bin/sleep 20'), '', 200)).toBeUndefined();
    expect(await versionOf(join(folder, 'gone'), '')).toBeUndefined();
  });

  it('does not wait for what a program leaves behind it', async () => {
    const start = Date.now();
    const agent = script('agent', '/bin/sleep 5 &\necho "2.1.7 (Claude Code)"');
    expect(await versionOf(agent, '')).toBe('2.1.7');
    const shell = script('shell', '/bin/sleep 5 &\nPATH=/from/the/shell /usr/bin/env');
    expect(await loginPath({ SHELL: shell }, 'darwin')).toBe('/from/the/shell');
    expect(Date.now() - start).toBeLessThan(3_000);
  });

  it('reads all of a long answer, and gives up on one without end', async () => {
    const long =
      'i=0; while [ $i -lt 3000 ]; do echo "LINE$i=0123456789012345678901234567890"; i=$((i+1)); done';
    const shell = script('long', `${long}; echo PATH=/at/the/end`);
    expect(await loginPath({ SHELL: shell }, 'darwin')).toBe('/at/the/end');
    const start = Date.now();
    expect(await versionOf(script('endless', 'exec /usr/bin/yes'), '')).toBeUndefined();
    expect(Date.now() - start).toBeLessThan(5_000);
  });

  it('takes the path of the login shell, past what its start files print', async () => {
    const shell = script('shell', 'echo "Welcome PATH=no"; PATH=/from/the/shell exec /usr/bin/env');
    expect(await loginPath({ SHELL: shell, PATH: '/inherited' }, 'darwin')).toBe('/from/the/shell');
  });

  it('falls back on the inherited path when the shell is missing, fails or hangs', async () => {
    const env = { PATH: '/inherited' };
    expect(await loginPath(env, 'darwin')).toBe('/inherited');
    expect(await loginPath({ ...env, SHELL: join(folder, 'gone') }, 'darwin')).toBe('/inherited');
    expect(await loginPath({ ...env, SHELL: script('bad', 'exit 3') }, 'darwin')).toBe('/inherited');
    const slow = script('slow', 'exec /bin/sleep 20');
    expect(await loginPath({ ...env, SHELL: slow }, 'darwin', 200)).toBe('/inherited');
  });

  it('does not ask a shell on Windows', async () => {
    const shell = script('shell', 'PATH=/from/the/shell exec /usr/bin/env');
    expect(await loginPath({ SHELL: shell, Path: 'C:\\inherited' }, 'win32')).toBe('C:\\inherited');
  });
});
