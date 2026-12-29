import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { files, getReady, notesOf } from '../release.ts';

let folder: string;
beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'release-'));
});
afterEach(() => rm(folder, { recursive: true, force: true, maxRetries: 10 }));

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('the packages', () => {
  it('are made of files that the repository has', async () => {
    const program = await readFile(join(root, 'tools/dist.ts'), 'utf8');
    const named = [...program.matchAll(/join\(root, '([^']+)'\)/g)].map(([, one]) => one ?? '');
    // Where they come out, and the modules of their lock file.
    const own = named.filter((one) => !['release', 'out/tried', 'node_modules'].includes(one));
    expect(own).toContain('tools/windows/uninstall.nsh');
    // What git leaves out is on this computer and on no other.
    const { stdout } = spawnSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...own], {
      cwd: root,
      encoding: 'utf8',
    });
    const there = stdout.split('\n');
    expect(own.filter((one) => !there.some((file) => `${file}/`.startsWith(`${one}/`)))).toEqual([]);
  });

  it('are never the one that the tests drive', async () => {
    const text = await readFile(join(root, '.github/workflows/release.yml'), 'utf8');
    const taken = [...text.matchAll(/^ +(\S+\/Dummy-Proof-\S+)$/gm)].map(([, one]) => one ?? '');
    expect(taken.length).toBeGreaterThan(3);
    expect(taken.filter((one) => !one.startsWith('release/'))).toEqual([]);
    expect(text).not.toMatch(/tried/);
  });

  it('are made by actions that nobody can change under their name', async () => {
    for (const name of ['ci', 'release']) {
      const text = await readFile(join(root, `.github/workflows/${name}.yml`), 'utf8');
      const used = [...text.matchAll(/uses: (\S+)/g)].map(([, one]) => one ?? '');
      expect(used.length).toBeGreaterThan(1);
      expect(used.filter((one) => !/^[\w-]+\/[\w-]+@[0-9a-f]{40}$/.test(one))).toEqual([]);
    }
  });
});

describe('a release', () => {
  it('has its seven files, each with its checksum', async () => {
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

  it('gives its files names that never change: a page can lead to the last ones', async () => {
    for (const file of files) expect(file).not.toMatch(/\d+\.\d+/);
    expect(await readFile(join(root, 'tools/dist.ts'), 'utf8')).toMatch(
      /artifactName: '\$\{productName\}-\$\{os\}-\$\{arch\}\.\$\{ext\}'/,
    );
    const page = await readFile(join(root, 'README.md'), 'utf8');
    const last = 'https://github.com/jul6art/dummy-proof/releases/latest/download/';
    const led = page.split('](').filter((one) => one.startsWith(last));
    const names = led.map((one) => one.slice(last.length, one.indexOf(')')));
    // The archives of macOS hold the same app as its disks.
    expect(names.sort()).toEqual(files.filter((file) => !file.endsWith('.zip')).sort());
  });

  it('says how to open what is not signed, and only that', () => {
    const none = notesOf('1.2.3', { mac: false, windows: false });
    expect(none).toContain('Open Anyway');
    expect(none).toContain('Run anyway');
    expect(notesOf('1.2.3', { mac: true, windows: false })).not.toContain('Open Anyway');
    expect(notesOf('1.2.3', { mac: true, windows: true })).not.toContain('not signed');
  });

  it('says that it is a beta, until the first whole version', () => {
    const signed = { mac: true, windows: true };
    expect(notesOf('0.1.0', signed)).toContain('This is a beta');
    expect(notesOf('0.12.3', signed)).toContain('https://github.com/jul6art/dummy-proof/issues');
    for (const version of ['1.0.0', '10.0.0']) expect(notesOf(version, signed)).not.toContain('beta');
  });

  it('is made ready by its command', async () => {
    for (const file of files) await writeFile(join(folder, file), file);
    const tool = fileURLToPath(new URL('../release.ts', import.meta.url));
    const { status } = spawnSync(process.execPath, [tool, folder, '1.2.3', '--windows-signed']);
    expect(status).toBe(0);
    const notes = await readFile(join(folder, 'notes.md'), 'utf8');
    expect(notes).toContain('Open Anyway');
    expect(notes).not.toContain('Run anyway');
  });
});
