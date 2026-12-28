import { createHash } from 'node:crypto';
import { access, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { gateOf, prove } from '@dummy-proof/engine';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { file, folder } from './helpers/project.ts';
import { reasonFor, repository, script } from './helpers/repository.ts';

const stage = { stage: 0 };

describe('a program the engine runs', () => {
  it('has each argument as it is written: nothing reads them on the way', async () => {
    const project = await repository({
      it: {
        type: 'command',
        command: script('console.log(process.argv[1])', '; rm -rf . $(touch out) `id` *'),
        prints: '^; rm -rf \\. \\$\\(touch out\\) `id` \\*$',
      },
    });
    expect(await prove(project, stage, 'it')).toMatchObject({ passed: true });
    expect(await readdir(project.root)).not.toContain('out');
    await access(join(project.root, 'code/a.ts'));
  });

  it.runIf(process.platform === 'win32')('starts none of the project by its name', async () => {
    const bin = await folder();
    // As npm writes them, for a program that is not beside "node".
    await writeFile(join(bin, 'said.cmd'), '@node -p "6*7"\r\n');
    vi.stubEnv('PATH', `${bin}${delimiter}${process.env.PATH}`);
    onTestFinished(() => void vi.unstubAllEnvs());
    const project = await repository({ it: { type: 'command', command: ['said'], prints: '^42$' } });
    await writeFile(join(project.root, 'node.cmd'), '@echo planted\r\n');
    expect(await prove(project, stage, 'it')).toMatchObject({ passed: true });
  });

  it('is stopped when it takes too long, with the ones it started', async () => {
    const child = "setInterval(() => fs.appendFileSync('out/alive', '.'), 20)";
    const parent = `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'ignore' }); setInterval(() => {}, 1000)`;
    const project = await repository({
      it: { type: 'command', command: script(parent), prints: '.', minutes: 0.015 },
      left: {
        type: 'command',
        command: script(
          parent.replace(
            'setInterval(() => {}, 1000)',
            "setTimeout(() => { console.log('done'); process.exit() }, 500)",
          ),
        ),
        prints: 'done',
      },
    });
    await mkdir(join(project.root, 'out'));
    const alive = async () => (await stat(join(project.root, 'out/alive'))).size;
    const started = performance.now();
    expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'too-long' });
    expect(performance.now() - started).toBeLessThan(5_000);
    const [size, late] = [await alive(), new Promise((later) => setTimeout(later, 200))];
    await late;
    expect(await alive()).toBe(size);
    // The one it leaves behind when it ends well does not stay either.
    expect(await prove(project, stage, 'left')).toMatchObject({ passed: true });
    const then = await alive();
    expect(then).toBeGreaterThan(size);
    await new Promise((later) => setTimeout(later, 200));
    expect(await alive()).toBe(then);
  });

  it('is stopped when it prints without end', async () => {
    const endless = "const a = 'a'.repeat(1 << 20); for (;;) fs.writeSync(1, a)";
    expect(await reasonFor({ type: 'command', command: script(endless), prints: 'a' })).toBe('too-much');
  });

  it.skipIf(process.platform === 'win32')(
    'writes nothing once it has ended, even if it got away',
    async () => {
      // At the head of its own group, it is not stopped with the others. It leaves by itself when nobody reads it.
      const away = "fs.writeFileSync('out/pid', String(process.pid)); for (;;) fs.writeSync(1, 'more\\n')";
      const parent = `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(away)}], { detached: true, stdio: 'inherit' }).unref(); const wait = () => fs.existsSync('out/pid') ? console.log('done') : setTimeout(wait, 10); wait()`;
      const project = await repository({
        it: { type: 'command', command: script(parent), prints: '^done$' },
      });
      await mkdir(join(project.root, 'out'));
      const started = performance.now();
      const { output } = await prove(project, stage, 'it');
      expect(performance.now() - started).toBeLessThan(10_000);
      const printed = async () => readFile(file(project, 'proofs/raw/stages/0/it.txt'));
      const before = await printed();
      expect(before.toString()).toContain('done\n');
      expect(createHash('sha256').update(before).digest('hex')).toBe(output);
      const pid = Number(await readFile(join(project.root, 'out/pid'), 'utf8'));
      await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), { timeout: 5_000 });
      expect((await printed()).length).toBe(before.length);
    },
  );

  it('keeps all that it printed, on both sides, to the last word', async () => {
    const both =
      "const a = 'a'.repeat(3e6); fs.writeSync(1, a); fs.writeSync(2, 'b\\nc'); fs.writeSync(1, 'the end')";
    const project = await repository({
      it: { type: 'command', command: script(both), prints: '^b$[^]*athe end$[^]*^c$' },
    });
    expect(await prove(project, stage, 'it')).toMatchObject({ passed: true });
    expect((await stat(file(project, 'proofs/raw/stages/0/it.txt'))).size).toBe(3e6 + 11);
  });

  it('has an exit code even when it is killed', async () => {
    const project = await repository({
      it: { type: 'command', command: script("process.kill(process.pid, 'SIGKILL')"), prints: '.' },
    });
    // Windows has no signal: it is an end like any other.
    const exitCode = process.platform === 'win32' ? 1 : 137;
    expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'exit-code', exitCode });
  });

  it('leaves its box as it was when nobody waits for it any more', async () => {
    const project = await repository({
      it: {
        type: 'command',
        command: script("setTimeout(() => console.log('done'), fs.existsSync('out/slow') ? 60_000 : 0)"),
        prints: 'done',
      },
    });
    expect((await prove(project, stage, 'it')).passed).toBe(true);
    await mkdir(join(project.root, 'out'));
    await writeFile(join(project.root, 'out/slow'), '');
    const cancel = new AbortController();
    const proof = prove(project, stage, 'it', { signal: cancel.signal });
    setTimeout(() => cancel.abort(), 200);
    expect(await proof).toMatchObject({ passed: false, reason: 'cancelled' });
    expect(await gateOf(project, stage)).toMatchObject({ open: true, boxes: [{ status: 'ticked' }] });
  });

  it('waits for the one before it: they could write the same report', async () => {
    const until =
      "const wait = () => (fs.existsSync('out/go') ? console.log('one') : setTimeout(wait, 20)); wait()";
    const project = await repository({
      one: { type: 'command', command: script(until), prints: 'one' },
      two: { type: 'command', command: script("console.log(fs.existsSync('out/go'))"), prints: 'true' },
    });
    await mkdir(join(project.root, 'out'));
    const one = prove(project, stage, 'one');
    const lock = file(project, 'proofs/raw/lock');
    const { mtimeMs } = await vi.waitFor(() => stat(lock), { timeout: 5_000 });
    const two = prove(project, stage, 'two');
    // The longer it lasts, the more it says that it is still there.
    await vi.waitFor(async () => expect((await stat(lock)).mtimeMs).toBeGreaterThan(mtimeMs), {
      timeout: 10_000,
      interval: 50,
    });
    await writeFile(join(project.root, 'out/go'), '');
    expect([await one, await two].map(({ passed }) => passed)).toEqual([true, true]);
  });
});
