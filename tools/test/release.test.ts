import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { filesOf, getReady, notesOf } from '../release.ts';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'release-'));
});
afterEach(() => rm(folder, { recursive: true, force: true }));

describe('a release', () => {
  it('has its seven files, each with its checksum', async () => {
    const files = filesOf('1.2.3');
    expect(files).toHaveLength(7);
    for (const file of files.slice(1)) await writeFile(join(folder, file), file);
    const nobody = { mac: false, windows: false };
    await expect(getReady(folder, '1.2.3', nobody)).rejects.toThrow(`Missing: ${files[0]}`);
    expect(await readdir(folder)).toHaveLength(6);
    await writeFile(join(folder, files[0] ?? ''), 'abc');
    await getReady(folder, '1.2.3', nobody);
    const sums = (await readFile(join(folder, 'SHA256SUMS.txt'), 'utf8')).trimEnd().split('\n');
    // The one of "abc", in the examples of the standard.
    expect(sums[0]).toBe(`ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  ${files[0]}`);
    expect(sums.map((line) => line.slice(66))).toEqual(files);
  });

  it('says how to open what is not signed, and only that', () => {
    const none = notesOf('1.2.3', { mac: false, windows: false });
    expect(none).toContain('Open Anyway');
    expect(none).toContain('Run anyway');
    expect(notesOf('1.2.3', { mac: true, windows: false })).not.toContain('Open Anyway');
    expect(notesOf('1.2.3', { mac: true, windows: true })).not.toContain('not signed');
  });

  it('is made ready by its command', async () => {
    for (const file of filesOf('1.2.3')) await writeFile(join(folder, file), file);
    const tool = fileURLToPath(new URL('../release.ts', import.meta.url));
    const { status } = spawnSync(process.execPath, [tool, folder, '1.2.3', '--windows-signed']);
    expect(status).toBe(0);
    const notes = await readFile(join(folder, 'notes.md'), 'utf8');
    expect(notes).toContain('Open Anyway');
    expect(notes).not.toContain('Run anyway');
  });
});
