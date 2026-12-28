// On Windows, a file is refused for the instant when another program puts one in its place.
import sync from 'node:fs';
import fs, { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProject, gateOf, type Project, prove, readState } from '@dummy-proof/engine';
import { expect, it, onTestFinished, vi } from 'vitest';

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

/** Refuses to read each file of a project, as many times as asked. */
function refuse({ root }: Project, times: number): void {
  const refused = new Map<string, number>();
  const check = (path: unknown) => {
    const file = String(path);
    const count = refused.get(file) ?? 0;
    if (!file.startsWith(root) || count >= times) return;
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
