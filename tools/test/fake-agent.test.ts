import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const agent = fileURLToPath(new URL('../../e2e/fake-agent/agent.ts', import.meta.url));
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'fake-agent-'));
});
afterEach(() => rm(folder, { recursive: true, force: true, maxRetries: 10 }));

const run = async (scenario: unknown, input = '', args: string[] = []) => {
  const file = join(folder, 'scenario.json');
  await writeFile(file, JSON.stringify(scenario));
  return spawnSync(process.execPath, [agent, ...args], {
    encoding: 'utf8',
    input,
    env: { ...process.env, DUMMY_PROOF_FAKE_AGENT_SCENARIO: file },
  });
};

describe('the fake agent', () => {
  it('gives a version in the format of the real one', async () => {
    const result = await run([], '', ['--version']);
    expect(result.stdout).toBe('2.1.9999 (Claude Code)\n');
  });

  it('replays a scenario: says, waits for what is typed, then ends', async () => {
    const result = await run([{ say: 'Ready' }, { expect: 'OK' }, { say: 'Done, éà' }], 'OK\n');
    expect(result.stdout).toBe('Ready\nDone, éà\n');
    expect(result.status).toBe(0);
  });

  it('fails when what is typed is not what the scenario expects', async () => {
    const result = await run([{ expect: 'OK' }], 'No\n');
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('expected "OK", read "No"');
  });

  it('fails when the input ends before the scenario', async () => {
    const result = await run([{ expect: 'OK' }]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('expected "OK", the input ended');
  });

  it('refuses a step it does not know', async () => {
    const result = await run([{ shout: 'OK' }]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('unknown step');
  });

  it('ends with its scenario, even when nobody closes its input', async () => {
    const file = join(folder, 'scenario.json');
    await writeFile(file, JSON.stringify([{ expect: 'OK' }]));
    const child = spawn(process.execPath, [agent], {
      stdio: ['pipe', 'ignore', 'inherit'],
      env: { ...process.env, DUMMY_PROOF_FAKE_AGENT_SCENARIO: file },
      timeout: 3_000,
    });
    child.stdin.write('OK\n');
    const code = await new Promise((done) => child.on('close', done));
    expect(code).toBe(0);
  });

  // Windows starts a .cmd file through a shell only; there, the launcher runs with the embedded terminal.
  it.skipIf(process.platform === 'win32')('starts from its launcher with nothing else on the path', () => {
    const launcher = fileURLToPath(new URL('../../e2e/fake-agent/bin/claude', import.meta.url));
    const env = { PATH: '', DUMMY_PROOF_NODE: process.execPath };
    expect(spawnSync(launcher, ['--version'], { encoding: 'utf8', env }).stdout).toBe(
      '2.1.9999 (Claude Code)\n',
    );
  });
});
