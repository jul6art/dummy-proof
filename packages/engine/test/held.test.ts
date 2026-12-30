// On Windows, a file is refused for the instant when another program puts one in its place, or looks at it by itself.
import programs from 'node:child_process';
import sync from 'node:fs';
import fs, { mkdir, mkdtemp, readdir, realpath, rm, utimes, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import {
  createProject,
  gateOf,
  noteStrays,
  type Project,
  prove,
  readState,
  startBatch,
  stop,
} from '@dummy-proof/engine';
import { acceptRecords } from '@dummy-proof/engine/person';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { boxes, change, developed, marks, read, write } from './helpers/developed.ts';

const stage = { stage: 0 } as const;

async function start(): Promise<Project> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'held-')));
  onTestFinished(() => rm(root, { recursive: true, force: true, maxRetries: 10 }));
  await mkdir(join(root, 'docs'));
  await writeFile(join(root, 'docs/history.md'), 'The brief\r\nand the rest\r\n');
  const checklist = [
    { id: 'brief', label: 'The brief', expects: { type: 'file' as const, path: 'docs/history.md' } },
  ];
  return createProject(root, { documents: 'repository', checklist });
}

function on(platform: NodeJS.Platform): void {
  const { platform: own } = process;
  Object.defineProperty(process, 'platform', { value: platform });
  onTestFinished(() => void Object.defineProperty(process, 'platform', { value: own }));
}

/** Refuses to read each file of a project, or the ones of a name, as many times as asked. */
function refuse({ root }: Project, times: number, only = ''): void {
  const refused = new Map<string, number>();
  const check = (path: unknown) => {
    const file = String(path);
    const count = refused.get(file) ?? 0;
    if (!file.startsWith(root) || !file.endsWith(only) || count >= times) return;
    refused.set(file, count + 1);
    throw Object.assign(new Error(`EPERM: operation not permitted, open '${file}'`), { code: 'EPERM' });
  };
  const { open, readFile } = fs;
  const { createReadStream } = sync;
  const spies = [
    vi.spyOn(fs, 'open').mockImplementation(async (path, ...rest) => {
      check(path);
      return open(path, ...rest);
    }),
    vi.spyOn(fs, 'readFile').mockImplementation((async (path: string, ...rest: never[]) => {
      check(path);
      return readFile(path, ...rest);
    }) as typeof readFile),
    vi.spyOn(sync, 'createReadStream').mockImplementation(((path: string, ...rest: never[]) => {
      check(path);
      return createReadStream(path, ...rest);
    }) as typeof createReadStream),
  ];
  syncBuiltinESMExports();
  onTestFinished(() => {
    for (const spy of spies) spy.mockRestore();
    syncBuiltinESMExports();
  });
}

it('waits for a file that is refused for an instant', async () => {
  const project = await start();
  on('win32');
  refuse(project, 2);
  expect(await readState(project)).toMatchObject({ stage: 0 });
});

it('never takes what the files were for something that is not there, when it is refused', async () => {
  const project = await developed('base');
  await write(project, 'docs/specs.md', 'Something else\n');
  const strays = async () => (await gateOf(project, { stage: 4 })).strays;
  expect(await strays()).toEqual(['docs/specs.md']);
  const reference = () => read(project, '.dummy-proof/proofs/raw/reference.json');
  const before = await reference();
  on('win32');
  refuse(project, 1_000, 'reference.json');
  await expect(strays()).rejects.toMatchObject({ code: 'EPERM' });
  await expect(noteStrays(project)).rejects.toMatchObject({ code: 'EPERM' });
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  // Another one would have all that changed as it has always been.
  expect(await reference()).toBe(before);
});

it.each([0xc0000142, 'UNKNOWN'])(
  'asks git again when it could not be started for an instant: %s',
  async (code) => {
    const project = await developed('base');
    const place = { batch: 'slots' };
    await startBatch(project, 'slots', boxes);
    await prove(project, place, 'red');
    await write(project, 'src/slots.js', 'slots\n');
    await prove(project, place, 'green');
    const missing = async () => (await gateOf(project, place)).missing;
    expect(await missing()).toEqual(['suite', 'commit']);
    const { execFile } = programs;
    const refused = new Map<string, number>();
    let most = 2;
    const spy = vi.spyOn(programs, 'execFile').mockImplementation(((
      file: string,
      args: string[],
      how: object,
      done: (error: Error | null, printed: string, said: string) => void,
    ) => {
      const asked = JSON.stringify(args);
      const count = refused.get(asked) ?? 0;
      // On Windows, the engine has other programs run.
      if (!asked.includes('core.fsmonitor=false') || count >= most)
        return execFile(file, args, how, done as never);
      refused.set(asked, count + 1);
      const error = Object.assign(new Error('Command failed'), { code });
      return execFile(process.execPath, ['--version'], () => done(error, '', ''));
    }) as unknown as typeof execFile);
    syncBuiltinESMExports();
    onTestFinished(() => {
      spy.mockRestore();
      syncBuiltinESMExports();
    });
    expect(await missing()).toEqual(['suite', 'commit']);
    expect(refused.size).toBeGreaterThan(0);
    // It never starts: nobody knows whether the code is the one that was tested.
    most = 1_000;
    expect(await missing()).toContain('green');
  },
);

it('says it when a file stays refused', async () => {
  const project = await start();
  on('win32');
  refuse(project, 1_000);
  await expect(readState(project)).rejects.toMatchObject({ code: 'EPERM' });
});

it('waits for nothing on another system, where it is for good', async () => {
  const project = await start();
  on('linux');
  refuse(project, 1);
  await expect(readState(project)).rejects.toMatchObject({ code: 'EPERM' });
});

it.runIf(process.platform === 'win32')('takes no box back for that', async () => {
  const project = await start();
  expect(await prove(project, stage, 'brief')).toMatchObject({ passed: true });
  refuse(project, 1);
  expect((await gateOf(project, stage)).boxes[0]).toMatchObject({ id: 'brief', status: 'ticked' });
});

/** Refuses to remove the files of this name, as many times as asked, as an antivirus that reads each one. Counts the refusals. */
function keep({ root }: Project, name: string, times: number): () => number {
  let refused = 0;
  const { rm: remove } = fs;
  const spy = vi.spyOn(fs, 'rm').mockImplementation(async (path, ...rest) => {
    const file = String(path);
    if (file.startsWith(root) && basename(file) === name && refused < times) {
      refused++;
      throw Object.assign(new Error(`EBUSY: resource busy or locked, unlink '${file}'`), { code: 'EBUSY' });
    }
    return remove(path, ...rest);
  });
  syncBuiltinESMExports();
  onTestFinished(() => {
    spy.mockRestore();
    syncBuiltinESMExports();
  });
  return () => refused;
}

/** What Windows says of where a file is, while another program removes it. */
const removing: [string, () => string][] = [
  ['refuses it', () => fails('EPERM')],
  ['has nothing open any more', () => fails('EBADF')],
  ['says where the removed ones go', () => 'C:\\$Extend\\$Deleted\\0012000000025F1A5D7A3C22'],
];
function fails(code: string): never {
  throw Object.assign(new Error(`${code}: realpath`), { code });
}

/** Has this said of the files of this name, as many times as asked. */
function move({ root }: Project, name: string, times: number, says: () => string): void {
  let said = 0;
  const { realpath: find } = fs;
  const spy = vi
    .spyOn(fs, 'realpath')
    .mockImplementation((async (path: string, ...rest: never[]) =>
      path.startsWith(root) && basename(path) === name && said++ < times
        ? says()
        : find(path, ...rest)) as typeof find);
  syncBuiltinESMExports();
  onTestFinished(() => {
    spy.mockRestore();
    syncBuiltinESMExports();
  });
}

const locksOf = async ({ root }: Project) =>
  (await readdir(join(root, '.dummy-proof'))).filter((name) => name.startsWith('lock'));

it('makes a change whose lock is looked at when it is over, and leaves no lock', async () => {
  const project = await start();
  on('win32');
  const refused = keep(project, 'lock', 2);
  expect(await prove(project, stage, 'brief')).toMatchObject({ passed: true });
  expect(refused()).toBe(2);
  expect(await locksOf(project)).toEqual([]);
});

it('does not say that a change failed because its lock stays', async () => {
  const project = await start();
  on('win32');
  keep(project, 'lock', 1_000);
  expect(await prove(project, stage, 'brief')).toMatchObject({ passed: true });
  // Nobody holds it any more: the next change takes it once it is old.
  expect(await locksOf(project)).toEqual(['lock']);
  vi.restoreAllMocks();
  syncBuiltinESMExports();
  const before = new Date(Date.now() - 11_000);
  await utimes(join(project.root, '.dummy-proof/lock'), before, before);
  await prove(project, stage, 'brief');
  expect(await locksOf(project)).toEqual([]);
});

it('says it on another system, where it is for good', async () => {
  const project = await start();
  on('linux');
  keep(project, 'lock', 1);
  await expect(prove(project, stage, 'brief')).rejects.toMatchObject({ code: 'EBUSY' });
});

it('keeps the lock that it has when another program looks at it', async () => {
  const project = await start();
  on('win32');
  refuse(project, 1);
  const began = performance.now();
  expect(await prove(project, stage, 'brief')).toMatchObject({ passed: true });
  // Taken for the one of another program, it would be waited for until it is old.
  expect(performance.now() - began).toBeLessThan(5_000);
  expect(await locksOf(project)).toEqual([]);
});

describe.each(removing)('a file that another program puts in its place, when Windows %s', (_, says) => {
  it('is read', async () => {
    const project = await start();
    on('win32');
    move(project, 'state.json', 2, says);
    expect(await readState(project)).toMatchObject({ stage: 0 });
  });

  it('is the lock, that is not looked for', async () => {
    const project = await start();
    on('win32');
    move(project, 'lock', 1_000, says);
    expect(await prove(project, stage, 'brief')).toMatchObject({ passed: true });
  });
});

it('undoes nothing when what it keeps for that is looked at once all is written', async () => {
  const project = await developed();
  await write(
    project,
    change,
    `# The time zones\n\n- **Status**: Proposed\n- **Supersedes**: ADR-0002\n- **Reopens**: \`slots\`\n- **Adds**: none\n- **Drops**: none\n- **Specs**: none\n\n## Decision\n\nIt has them.\n`,
  );
  const given = await marks(project, change);
  on('win32');
  const refused = keep(project, 'undo.tmp', 2);
  await acceptRecords(project, given);
  expect(refused()).toBe(2);
  expect(await read(project, change)).toContain('Accepted');
});

it('stops a program by its number as long as it runs, and never once it is over', async () => {
  const tasks = vi.spyOn(programs, 'execFile').mockImplementation((() => {}) as never);
  syncBuiltinESMExports();
  onTestFinished(() => {
    tasks.mockRestore();
    syncBuiltinESMExports();
  });
  const child = programs.spawn(process.execPath, ['-e', 'process.stdin.resume()'], {
    stdio: ['pipe', 'ignore', 'ignore'],
  });
  const over = new Promise((done) => child.on('exit', done));
  on('win32');
  stop(child);
  expect(tasks.mock.lastCall?.[1]).toEqual(['/pid', String(child.pid), '/T', '/F']);
  tasks.mockClear();
  child.stdin?.end();
  await over;
  // Windows gives the number to another program at once: that one would be stopped, with all that it started.
  stop(child);
  expect(tasks).not.toHaveBeenCalled();
});
