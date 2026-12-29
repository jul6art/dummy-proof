import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, isAbsolute, join, relative } from 'node:path';
import { startOf } from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';

const folder = () => mkdtemp(join(tmpdir(), 'dummy-proof-start-'));

async function programs(root: string, ...names: string[]): Promise<string> {
  await mkdir(root, { recursive: true });
  for (const name of names) await writeFile(join(root, name), '');
  return root;
}

it('is left as it is where the system starts a script by itself', () => {
  const start = startOf(['npx', 'vitest', 'a b'], { env: {}, platform: 'linux' });
  expect(start).toEqual({ file: 'npx', args: ['vitest', 'a b'] });
});

describe('on Windows', () => {
  const on = (env: NodeJS.ProcessEnv, root?: string) => ({
    env,
    platform: 'win32',
    ...(root ? { root } : {}),
  });

  it('is found on the path of the person, never in the folder of the project', async () => {
    const [project, first, second] = await Promise.all([folder(), folder(), folder()]);
    await programs(project, 'git.exe', 'node.cmd');
    await programs(second, 'git.exe');
    // A folder of the path that is said from where the app is leads to the project as well. No name goes from a disk to another.
    const near = [relative(process.cwd(), project)].filter((one) => !isAbsolute(one));
    const env = { Path: ['.', '', ...near, first, second].join(delimiter) };
    expect(startOf(['git', 'status'], on(env, project))).toEqual({
      file: join(second, 'git.exe'),
      args: ['status'],
    });
    expect(startOf(['node'], on(env, project))).toBeUndefined();
    expect(startOf(['git'], on({}, project))).toBeUndefined();
  });

  it('is the program before the script, and the one of the project when its folder is said', async () => {
    const project = await folder();
    await programs(join(project, 'bin'), 'one.cmd', 'one.exe', 'one');
    expect(startOf(['./bin/one', 'a b'], on({}, project))).toEqual({
      file: join(project, 'bin', 'one.exe'),
      args: ['a b'],
    });
  });

  it('gives a script to the shell of the system, in one line that says the same', async () => {
    const root = await programs(await folder(), 'npx.cmd');
    const env = { PATH: root, SystemRoot: 'C:\\Windows' };
    const start = startOf(['npx', 'vitest', 'a&b'], on(env));
    expect(start?.file).toBe(join('C:\\Windows', 'System32', 'cmd.exe'));
    expect(start?.args.slice(0, 3)).toEqual(['/d', '/s', '/c']);
    expect(start?.args[3]).toMatch(/^".*npx\.cmd \^\^\^"vitest\^\^\^" \^\^\^"a\^\^\^&b\^\^\^""$/);
    expect(start?.windowsVerbatimArguments).toBe(true);
  });

  it('starts nothing when a word would end the line', async () => {
    const env = { PATH: await programs(await folder(), 'npx.cmd') };
    for (const word of ['a\nb', 'a\rb', 'a\0b']) expect(startOf(['npx', word], on(env))).toBeUndefined();
  });

  it.runIf(process.platform === 'win32')('has every word arrive as it was written', async () => {
    const root = join(await folder(), 'a=b, (1) & 100% ^ more!');
    await mkdir(root);
    await writeFile(join(root, 'said.mjs'), 'console.log(JSON.stringify(process.argv.slice(2)))');
    // As npm writes them.
    await writeFile(join(root, 'said.cmd'), `@ECHO off\r\n"${process.execPath}" "%~dp0said.mjs" %*\r\n`);
    const signs = [...'()[]%!^"`<>&|;, *?\\/\'=~$#@{}-+:.é日', 'a', 'PATH', '%PATH%', '\\"', '\\\\', '""'];
    let seed = 7;
    const any = (most: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % most;
    };
    for (let round = 0; round < 60; round++) {
      const words = Array.from({ length: 1 + any(5) }, () =>
        Array.from({ length: any(9) }, () => signs[any(signs.length)]).join(''),
      );
      const start = startOf(['said', ...words], { env: { ...process.env, PATH: root } });
      const { file = '', args, ...how } = start ?? {};
      const { stdout } = spawnSync(file, args, { ...how, encoding: 'buffer' });
      expect(JSON.parse(stdout.toString('utf8')), JSON.stringify(words)).toEqual(words);
    }
  });
});
