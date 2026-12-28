import { execFileSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { gatherPlugin } from '../plugin-files.ts';

const plugin = fileURLToPath(new URL('../../packages/plugin', import.meta.url));
const folder = () => mkdtemp(join(tmpdir(), 'plugin-files-'));
const read = async (where: string, file: string) => JSON.parse(await readFile(join(where, file), 'utf8'));

it('is the same plugin on every system, and says there how Windows starts its programs', async () => {
  const [mac, windows] = [await folder(), await folder()];
  await Promise.all([gatherPlugin(plugin, mac, 'darwin'), gatherPlugin(plugin, windows, 'win32')]);
  const all = await readdir(mac, { recursive: true });
  expect(all).toEqual(expect.arrayContaining(['themes', 'launcher', 'dist', '.mcp.json']));
  expect((await readdir(windows, { recursive: true })).sort()).toEqual(all.sort());
  for (const file of ['hooks/hooks.json', '.mcp.json'])
    expect(await read(mac, file)).toEqual(await read(plugin, file));

  const [known, its] = [await read(mac, 'hooks/hooks.json'), await read(windows, 'hooks/hooks.json')];
  expect(Object.keys(its.hooks)).toEqual(Object.keys(known.hooks));
  for (const [event, [group]] of Object.entries<[{ hooks: [object] }]>(known.hooks)) {
    const { command: _, args: __, ...rest } = group.hooks[0] as Record<string, unknown>;
    expect(its.hooks[event], event).toEqual([
      {
        ...group,
        hooks: [
          {
            ...rest,
            command: 'cmd.exe',
            args: ['/d', '/c', 'if', '1==1', `\${CLAUDE_PLUGIN_ROOT}\\launcher\\on windows.cmd`, 'hook'],
          },
        ],
      },
    ]);
  }
  const [{ state }, { state: there }] = [
    (await read(mac, '.mcp.json')).mcpServers,
    (await read(windows, '.mcp.json')).mcpServers,
  ];
  expect(there).toEqual({
    ...state,
    command: `\${DUMMY_PROOF_RUNTIME:-node}`,
    env: { ...state.env, ELECTRON_RUN_AS_NODE: '1' },
  });
});

describe.runIf(process.platform === 'win32')('a hook on Windows', () => {
  it.each(['The app', 'A&B', "Zoé & (O'Brien)", '100% a^b'])(
    'starts from a folder named %s, reads what it is told, and leaves with its own code',
    async (name) => {
      const where = join(await folder(), name);
      await gatherPlugin(plugin, where);
      await writeFile(
        join(where, 'dist/hook.mjs'),
        `process.stdin.on('data', (said) => { process.stdout.write('said ' + said); process.exitCode = 2; });`,
      );
      const { hooks } = await read(where, 'hooks/hooks.json');
      const { command, args } = hooks.PreToolUse[0].hooks[0];
      const told = args.map((word: string) => word.replace(`\${CLAUDE_PLUGIN_ROOT}`, () => where));
      for (const runtime of [process.execPath, '']) {
        const env = { ...process.env, DUMMY_PROOF_RUNTIME: runtime };
        const run = () => execFileSync(command, told, { env, input: 'é · 1' });
        expect(run).toThrow(expect.objectContaining({ status: 2, stdout: Buffer.from('said é · 1') }));
      }
    },
  );
});
