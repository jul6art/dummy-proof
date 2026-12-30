import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claudeCode, codex } from '../electron/adapters.ts';
import { describeAgent, findAgent, loginEnvironment, versionOf } from '../electron/agent.ts';

/** Whether the program that wrote its number there still runs. */
function isAlive(file: string): boolean {
  try {
    return process.kill(Number(readFileSync(file, 'utf8')), 0);
  } catch (error) {
    // Nothing was written: nobody can say.
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    return false;
  }
}

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'agent-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }));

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

describe.runIf(process.platform === 'win32')('asking the agent on Windows', () => {
  /** As npm installs it: a script, that its own shell starts. */
  const installed = (name: string, body: string) => {
    mkdirSync(join(folder, name));
    writeFileSync(join(folder, name, 'claude.cmd'), `@echo off\r\n${body}\r\n`);
    return join(folder, name, 'claude.cmd');
  };

  it('reads the version, wherever it is installed', async () => {
    for (const name of ['usual', 'A & B (x86)', '100% a^b!', "d'été"])
      expect(await versionOf(installed(name, 'echo 2.1.7 (Claude Code)'), {}), name).toBe('2.1.7');
  });

  it('has no version when the agent fails, says nothing of the kind, or never ends', async () => {
    expect(await versionOf(installed('one', 'echo 1.2.3 (Claude Code)\r\nexit /b 1'), {})).toBeUndefined();
    expect(await versionOf(installed('two', 'echo 9.9.9 is available'), {})).toBeUndefined();
    const start = Date.now();
    const pid = join(folder, 'pid.txt');
    const says = `require('fs').writeFileSync(process.argv[1], String(process.pid))`;
    const endless = `"${process.execPath}" -e "${says}; setInterval(() => {}, 1000)" "${pid}"`;
    expect(await versionOf(installed('three', endless), {}, 1_500)).toBeUndefined();
    expect(Date.now() - start).toBeLessThan(6_000);
    // What it had started is gone too.
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: 5_000 });
    expect(await versionOf(join(folder, 'gone.cmd'), {})).toBeUndefined();
  });
});

// Written with shell scripts, which Windows cannot run.
describe.skipIf(process.platform === 'win32')('asking the agent and the shell', () => {
  it('reads the version, whatever is around it', async () => {
    expect(await versionOf(script('one', 'echo "2.1.7 (Claude Code)"'), {})).toBe('2.1.7');
    expect(await versionOf(script('two', 'echo "3.0.0-beta.2 (Claude Code)"'), {})).toBe('3.0.0-beta.2');
    const chatty = 'echo "Update available: 9.9.9"; echo "2.1.7 (Claude Code)"; echo "8.8.8"';
    expect(await versionOf(script('three', chatty), {})).toBe('2.1.7');
  });

  it('has no version when the agent fails, says nothing of the kind, or never ends', async () => {
    expect(await versionOf(script('one', 'echo "1.2.3 (Claude Code)"; exit 1'), {})).toBeUndefined();
    expect(await versionOf(script('two', 'echo "9.9.9 is available"'), {})).toBeUndefined();
    expect(await versionOf(script('three', 'exec /bin/sleep 20'), {}, 200)).toBeUndefined();
    // What it had started is gone too.
    const pid = join(folder, 'pid.txt');
    const slow = `/bin/sleep 20 & echo $! > "${pid}"; wait`;
    expect(await versionOf(script('four', slow), {}, 500)).toBeUndefined();
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: 2_000 });
    expect(await versionOf(join(folder, 'gone'), {})).toBeUndefined();
  });

  it('says which versions hold a project to its stages, when the one that is here is none of them', async () => {
    const seen = (version: string, adapter = claudeCode) =>
      describeAgent({ file: script(`v${version}`, `echo "${version} (Claude Code)"`), env: {}, adapter });
    const { tried } = claudeCode;
    for (const version of ['2.1.328', '2.1.1000', '2.2.0', '2.10.3-beta.1'])
      expect(await seen(version)).toEqual({ found: true, version });
    for (const version of ['2.1.327', '2.0.999', '1.9.400', '3.0.0', '3.0.0-beta.2', '10.0.0'])
      expect(await seen(version)).toEqual({ found: true, version, tried });
    // It would not say it, or nobody tried this one.
    expect(await seen('soon')).toEqual({ found: true });
    const file = script('codex', 'echo "codex-cli 0.150.1"');
    expect(await describeAgent({ file, env: {}, adapter: codex })).toEqual({
      found: true,
      version: '0.150.1',
      tried: codex.tried,
    });
    // The plugin says the same to the agent.
    const manifest = join(import.meta.dirname, '../../plugin/.claude-plugin/plugin.json');
    expect(JSON.parse(readFileSync(manifest, 'utf8')).engines).toEqual({
      'claude-code': `>=${tried?.from} <${tried?.before}`,
    });
  });

  it('does not wait for what a program leaves behind it', async () => {
    const start = Date.now();
    const agent = script('agent', '/bin/sleep 5 &\necho "2.1.7 (Claude Code)"');
    expect(await versionOf(agent, {})).toBe('2.1.7');
    const shell = script('shell', '/bin/sleep 5 &\nexport PLACE=shell\n/bin/sh -c "$2"');
    expect(await loginEnvironment({ SHELL: shell }, 'darwin')).toMatchObject({ PLACE: 'shell' });
    expect(Date.now() - start).toBeLessThan(3_000);
  });

  it('reads all of a long answer, and gives up on one without end', async () => {
    // More than a pipe holds (64 KiB), less than what Linux takes for one variable (128 KiB).
    const long = 'LONG=$(/usr/bin/head -c 100000 /dev/zero | /usr/bin/tr "\\0" x)';
    const shell = script('long', `export ${long}; /usr/bin/printf '\\0LONG=%s\\0LAST=1\\0' "$LONG"`);
    const environment = await loginEnvironment({ SHELL: shell }, 'darwin');
    expect(environment.LONG).toHaveLength(100_000);
    expect(environment.LAST).toBe('1');
    const start = Date.now();
    expect(await versionOf(script('endless', 'exec /usr/bin/yes'), {})).toBeUndefined();
    expect(Date.now() - start).toBeLessThan(5_000);
  });

  it('takes the environment of the login shell, past what its start files print', async () => {
    const body =
      'echo "Welcome PATH=no"; export PATH=/from/the/shell NOTE="two\nlines = é"; /bin/sh -c "$2"; echo Bye=now';
    const environment = await loginEnvironment(
      { SHELL: script('shell', body), PATH: '/inherited' },
      'darwin',
    );
    expect(environment).toMatchObject({ PATH: '/from/the/shell', NOTE: 'two\nlines = é' });
    expect(Object.keys(environment).filter((name) => /Welcome|Bye/.test(name))).toEqual([]);
  });

  it('asks a shell that starts the way the terminal of the person does', async () => {
    const shell = script('shell', '/usr/bin/printf "\\0ASKED=$1\\0"');
    expect(await loginEnvironment({ SHELL: shell }, 'linux')).toEqual({ ASKED: '-ilc' });
  });

  it('falls back on its own environment when the shell is missing, fails, hangs or says nothing', async () => {
    const env = { PATH: '/inherited' };
    expect(await loginEnvironment(env, 'darwin')).toEqual(env);
    for (const [name, body] of Object.entries({
      gone: undefined,
      bad: 'exit 3',
      mute: 'exit 0',
      slow: 'exec /bin/sleep 20',
    })) {
      const SHELL = body ? script(name, body) : join(folder, name);
      expect(await loginEnvironment({ ...env, SHELL }, 'darwin', 300), name).toEqual({ ...env, SHELL });
    }
  });

  it('does not ask a shell on Windows', async () => {
    const env = { SHELL: script('shell', '/bin/sh -c "$2"'), Path: 'C:\\inherited' };
    expect(await loginEnvironment(env, 'win32')).toEqual(env);
  });
});
