import { execFileSync } from 'node:child_process';
import { access, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  advance,
  type Expected,
  filesToSign,
  finishBatch,
  gateOf,
  outputOf,
  pendingOf,
  planBatches,
  prove,
  readState,
  reopenBatch,
  startBatch,
  toSign,
} from '@dummy-proof/engine';
import { sign, signBox, waive } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, file, put, start, text } from './helpers/project.ts';
import { agreeTo, git, node, reasonFor, repository, script, tests } from './helpers/repository.ts';

const stage = { stage: 0 };
describe('a proof by tests', () => {
  it.each<[string, Expected, string | undefined]>([
    ['green', tests([12]), undefined],
    ['no test, and an exit code of 0', tests([0]), 'no-test'],
    ['every test skipped', tests([3, 0, 0, 3]), 'no-test'],
    ['a test that fails, and an exit code of 0', tests([12, 1]), 'red-tests'],
    ['a test that breaks, and an exit code of 0', tests([12, 0, 1]), 'red-tests'],
    ['green, and an exit code of 1', tests([12, 0, 0, 0, 1]), 'exit-code'],
    ['one test under the floor', tests([147], { atLeast: 148 }), 'fewer-tests'],
    ['as many as the floor', tests([148], { atLeast: 148 }), undefined],
    ['as many as the floor, and one of them skipped', tests([148, 0, 0, 1], { atLeast: 148 }), 'fewer-tests'],
    ['as many as the floor, without the ones skipped', tests([150, 0, 0, 2], { atLeast: 148 }), undefined],
    ['some skipped', tests([12, 0, 0, 2]), undefined],
    [
      'some skipped where the box refuses them',
      tests([12, 0, 0, 2], { skipped: 'refused' }),
      'skipped-tests',
    ],
    ['no report', tests([], { command: script('') }), 'no-report'],
    [
      'a report cut short',
      tests([], { command: script("fs.writeFileSync('report.xml', '<testsuite><testcase')") }),
      'unreadable-report',
    ],
    ['a program that is not there', tests([], { command: ['not-a-program-at-all'] }), 'not-started'],
    ['nothing to run', { type: 'tests' }, 'no-command'],
    ['nothing under what it covers', tests([12], { covers: ['cod'] }), 'covers-nothing'],
    [
      'a code that changes while it runs',
      tests([1], { command: script("fs.writeFileSync('code/a.ts', '')") }),
      'files-changed',
    ],
  ])('%s', async (_, expected, reason) => {
    expect(await reasonFor(expected)).toBe(reason);
  });

  it('keeps what was read, for the person to check', async () => {
    const project = await repository({ it: tests([12, 0, 0, 2]) });
    const proof = await prove(project, stage, 'it');
    expect(proof).toMatchObject({
      command: [node, 'runner.mjs', 'report.xml', '12', '0', '0', '2'],
      seconds: expect.any(Number),
      exitCode: 0,
      count: { tests: 12, failures: 0, errors: 0, skipped: 2 },
      report: expect.stringMatching(/^[0-9a-f]{64}$/),
      output: expect.stringMatching(/^[0-9a-f]{64}$/),
      tree: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    const [seen] = (await gateOf(project, stage)).boxes;
    expect(seen?.last).toEqual(proof);
    expect(await text(project, 'proofs/raw/stages/0/it.txt')).toBe('12 tests\n');
    expect(await text(project, `proofs/${seen?.proof}.yaml`)).not.toMatch(/[&*]a\d/);
    expect(git(project, 'status', '--porcelain', '-uall')).not.toContain('raw');
  });

  it('has what its command printed, until another run has written over it', async () => {
    const project = await repository({ it: tests([12]), other: { type: 'file', path: 'none.md' } });
    expect(await outputOf(project, stage, 'it')).toBeUndefined();
    await prove(project, stage, 'it');
    expect(await outputOf(project, stage, 'it')).toBe('12 tests\n');
    expect(await outputOf(project, stage, 'other')).toBeUndefined();
    await put(project, 'proofs/raw/stages/0/it.txt', 'All is well\n');
    expect(await outputOf(project, stage, 'it')).toBeUndefined();
  });

  it('is not given by the report of an earlier run', async () => {
    const project = await repository({ it: tests([], { command: script('') }) });
    execFileSync(node, ['runner.mjs', 'report.xml', '12'], { cwd: project.root });
    expect((await prove(project, stage, 'it')).reason).toBe('no-report');
    await expect(access(join(project.root, 'report.xml'))).rejects.toThrow();
  });

  it('never removes a file of the project to make room for its report', async () => {
    const project = await repository({ it: tests([12], { report: './code/data.xml' }) });
    await writeFile(join(project.root, 'code/data.xml'), '<data/>');
    git(project, 'add', '.');
    expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'report-is-code' });
    expect(await readFile(join(project.root, 'code/data.xml'), 'utf8')).toBe('<data/>');
    await expect(start('repository', [box('it', tests([1], { report: 'code/a.ts' }))])).rejects.toThrow(
      'report',
    );
  });

  it('removes nothing behind a link', async () => {
    const project = await repository({
      file: tests([12], { report: 'reports/junit.xml' }),
      folder: tests([12], { report: 'linked/junit.xml' }),
      output: tests([12]),
    });
    await writeFile(join(project.root, '.gitignore'), '.env\nout/\nreport.xml\n');
    await writeFile(join(project.root, '.env'), 'kept');
    await mkdir(join(project.root, 'out'));
    await writeFile(join(project.root, 'out/junit.xml'), 'kept');
    await mkdir(join(project.root, 'reports'));
    await symlink('../.env', join(project.root, 'reports/junit.xml'));
    await symlink('out', join(project.root, 'linked'));
    // Not known by git: the link itself would do no better.
    expect(await prove(project, stage, 'file')).toMatchObject({ reason: 'report-is-link' });
    expect(await prove(project, stage, 'folder')).toMatchObject({ reason: 'report-is-link' });
    git(project, 'add', '.');
    expect(await prove(project, stage, 'file')).toMatchObject({ passed: false });
    // Nor where the engine writes what a program prints.
    await mkdir(file(project, 'proofs/raw/stages/0'), { recursive: true });
    await symlink('../../../../../.env', file(project, 'proofs/raw/stages/0/output.txt'));
    await expect(prove(project, stage, 'output')).rejects.toMatchObject({ code: 'outside' });
    for (const path of ['.env', 'out/junit.xml']) {
      expect(await readFile(join(project.root, path), 'utf8')).toBe('kept');
    }
  });

  it('runs the command of the identity sheet when the box has none', async () => {
    const project = await agreeTo(await repository({ it: { type: 'tests' } }), [
      node,
      'runner.mjs',
      'report.xml',
      '5',
    ]);
    const sheet = await text(project, 'project.yaml');
    await put(
      project,
      'project.yaml',
      `${sheet}tests:\n  command: [${node}, runner.mjs, report.xml, "5"]\n  report: report.xml\n`,
    );
    expect(await prove(project, stage, 'it')).toMatchObject({ passed: true, count: { tests: 5 } });
    await put(project, 'project.yaml', `${sheet}tests:\n  command: npm test\n  report: report.xml\n`);
    expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'no-command' });
  });

  it('has no fewer tests than the last batch', async () => {
    const commands = [1, 3, 8, 9, 10, 11, 12].map((count) => [node, 'runner.mjs', 'report.xml', `${count}`]);
    const project = await agreeTo(
      await repository({ one: { type: 'file', path: 'ready.md' } }),
      ...commands,
      [node, 'runner.mjs', 'report.xml', '10', '1'],
    );
    await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 0', '"stage": 4'));
    const ids = ['a', 'b', 'c', 'd', 'e'];
    await planBatches(
      project,
      ids.map((id) => ({ id, adr: `docs/adr/${id}.md`, tests: ['it works'] })),
    );
    const suite = (count: number) => [box('suite', tests([count], { atLeast: 'last-batch' }))];
    const attempt = async (id: string, count: number) => {
      await startBatch(project, id, suite(count));
      const { reason, atLeast } = await prove(project, { batch: id }, 'suite');
      return [reason, atLeast];
    };
    expect(await attempt('a', 10)).toEqual([undefined, undefined]);
    await finishBatch(project);
    expect(await attempt('b', 9)).toEqual(['fewer-tests', 10]);
    // The person knows why: the floor goes down to what they let go, and no lower.
    await waive(project, { batch: 'b' }, 'suite', 'The old screen is gone, and its tests with it');
    await finishBatch(project);
    expect(await attempt('c', 3)).toEqual(['fewer-tests', 9]);
    const run = async (id: string, from: string | RegExp, to: string) => {
      const batch = `batches/${id}/batch.yaml`;
      await put(project, batch, (await text(project, batch)).replace(from, to));
      return prove(project, { batch: id }, 'suite');
    };
    expect(await run('c', '"3"', '"9"')).toMatchObject({ passed: true, atLeast: 9 });
    await finishBatch(project);
    // Opened again, a batch comes after the others.
    await reopenBatch(project, 'a');
    expect(await attempt('a', 8)).toEqual(['fewer-tests', 9]);
    expect(await run('a', '"8"', '"12"')).toMatchObject({ passed: true });
    await finishBatch(project);
    expect(await attempt('d', 11)).toEqual(['fewer-tests', 12]);
    // Waived for another reason, it says nothing of a floor: the batch before does.
    expect(await run('d', /^( *- )"11"$/m, '$1"10"\n$1"1"')).toMatchObject({ reason: 'red-tests' });
    await waive(project, { batch: 'd' }, 'suite', 'It fails on this machine only');
    await finishBatch(project);
    expect(await attempt('e', 11)).toEqual(['fewer-tests', 12]);
  });

  it('counts the ones that ran: a test that is skipped is one that the suite has lost', async () => {
    const runs = [[10, 0, 0, 2], [10, 0, 0, 3], [9, 0, 0, 1], [8]];
    const commands = runs.map((run) => [node, 'runner.mjs', 'report.xml', ...run.map(String)]);
    const project = await agreeTo(await repository({ it: tests([1]) }), ...commands);
    await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 0', '"stage": 4'));
    const ids = ['a', 'b', 'c', 'd'];
    await planBatches(
      project,
      ids.map((id) => ({ id, adr: `docs/adr/${id}.md`, tests: ['it works'] })),
    );
    const attempt = async (id: string, run: number[]) => {
      await startBatch(project, id, [box('suite', tests(run, { atLeast: 'last-batch' }))]);
      const { reason, atLeast } = await prove(project, { batch: id }, 'suite');
      return [reason, atLeast];
    };
    expect(await attempt('a', runs[0] ?? [])).toEqual([undefined, undefined]);
    await finishBatch(project);
    // As many tests, and one more of them is skipped.
    expect(await attempt('b', runs[1] ?? [])).toEqual(['fewer-tests', 8]);
    await waive(project, { batch: 'b' }, 'suite', 'Its service is down, and it is skipped until it is back');
    await finishBatch(project);
    // The person let one go: seven ran.
    expect(await attempt('c', runs[2] ?? [])).toEqual([undefined, 7]);
    await finishBatch(project);
    expect(await attempt('d', runs[3] ?? [])).toEqual([undefined, 8]);
  });
});

describe('each other kind of proof', () => {
  const png = (width: number, height: number) => {
    const image = Buffer.alloc(57);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(image);
    image.write('IHDR', 12, 'latin1');
    image.writeUInt32BE(width, 16);
    image.writeUInt32BE(height, 20);
    image.write('IEND', 49, 'latin1');
    return image;
  };
  const image = (path: string, height?: number): Expected => ({
    type: 'capture',
    images: [{ path, width: 390, ...(height ? { height } : {}) }],
  });

  it.each<[string, Expected, string | undefined]>([
    [
      'a command that prints it',
      { type: 'command', command: script("console.log('\\x1b[32m3\\x1b[0m passed')"), prints: '^3 passed$' },
      undefined,
    ],
    [
      'a command that does not',
      { type: 'command', command: script("console.log('13 passed')"), prints: '^3 passed$' },
      'not-printed',
    ],
    [
      'a command that prints it, and fails',
      { type: 'command', command: script("console.log('ok'); process.exitCode = 3"), prints: 'ok' },
      'exit-code',
    ],
    [
      'a score',
      { type: 'score', file: 'score.json', value: ['categories', '0', 'score'], atLeast: 0.9 },
      undefined,
    ],
    [
      'a score too low',
      { type: 'score', file: 'score.json', value: ['categories', '0', 'score'], atLeast: 0.95 },
      'below',
    ],
    [
      'a score that is a text',
      { type: 'score', file: 'score.json', value: ['name'], atLeast: 1 },
      'no-number',
    ],
    [
      'a score that comes from elsewhere',
      { type: 'score', file: 'score.json', value: ['name', 'length'], atLeast: 1 },
      'no-number',
    ],
    [
      'a score under its ceiling',
      { type: 'score', file: 'score.json', value: ['categories', '0', 'score'], atMost: 0.95 },
      undefined,
    ],
    [
      'a score over its ceiling',
      { type: 'score', file: 'score.json', value: ['categories', '0', 'score'], atLeast: 0.5, atMost: 0.6 },
      'above',
    ],
    [
      'a score that a tool writes, and that ends badly for having found something',
      {
        type: 'score',
        file: 'out/a.report.json',
        value: ['found'],
        atMost: 0,
        command: script(
          `fs.mkdirSync('out'); fs.writeFileSync('out/a.report.json', '{"found":0}'); process.exitCode = 1`,
        ),
      },
      undefined,
    ],
    [
      'a score that no run has written',
      {
        type: 'score',
        file: 'out/a.report.json',
        value: ['found'],
        atMost: 0,
        command: script("console.log('Nothing to say')"),
      },
      'no-file',
    ],
    ['a score in no file', { type: 'score', file: 'none.json', value: ['a'], atLeast: 1 }, 'no-file'],
    ['a score in something else', { type: 'score', file: 'ready.md', value: ['a'], atLeast: 1 }, 'no-number'],
    ['a file', { type: 'file', path: 'ready.md', contains: '^Ready$' }, undefined],
    [
      'a file without what it should hold',
      { type: 'file', path: 'ready.md', contains: '^Not ready$' },
      'not-in-file',
    ],
    ['a file that is not there', { type: 'file', path: 'none.md' }, 'no-file'],
    ['a file with nothing in it', { type: 'file', path: 'blank.md' }, 'empty-file'],
    ['a folder', { type: 'file', path: 'code' }, 'no-file'],
    [
      'an expression that would take years',
      { type: 'file', path: 'trap.md', contains: '^(a+)+$' },
      'not-in-file',
    ],
    ['an image', image('phone.png'), undefined],
    ['an image as high as it should be', image('phone.png', 844), undefined],
    ['an image too short', image('phone.png', 900), 'wrong-size'],
    ['an image too wide', image('desktop.png'), 'wrong-size'],
    ['an image cut short', image('cut.png'), 'not-an-image'],
    ['an image that is not there', image('none.png'), 'no-file'],
  ])('%s', async (_, expected, reason) => {
    const project = await repository({ it: expected });
    const add = (name: string, content: string | Buffer) => writeFile(join(project.root, name), content);
    await add('score.json', '{ "name": "a", "categories": [{ "score": 0.92 }] }');
    await add('blank.md', ' \n');
    await add('trap.md', `${'a'.repeat(40)}!`);
    await add('phone.png', png(390, 844));
    await add('desktop.png', png(1440, 900));
    await add('cut.png', png(390, 844).subarray(0, 50));
    const proof = await prove(project, stage, 'it');
    expect([proof.reason, proof.passed]).toEqual([reason, !reason]);
    expect((await gateOf(project, stage)).open).toBe(!reason);
  });

  it('the signature of the person, on the files as they are', async () => {
    const project = await repository({
      it: { type: 'signature', of: ['ready.md', 'code'] },
      nothing: { type: 'signature', of: ['none.md'] },
      other: { type: 'file', path: 'ready.md' },
    });
    expect((await prove(project, stage, 'it')).reason).toBe('not-signed');
    const seen = await toSign(project, stage, 'it');
    await writeFile(join(project.root, 'code/b.ts'), '');
    await expect(signBox(project, stage, 'it', seen)).rejects.toMatchObject({ code: 'changed' });
    const now = await toSign(project, stage, 'it');
    expect(await signBox(project, stage, 'it', now)).toMatchObject({ passed: true });
    expect((await gateOf(project, stage)).missing).toEqual(['nothing', 'other']);
    // A file a system leaves in a folder changes nothing. Another one does.
    await writeFile(join(project.root, 'code/.DS_Store'), '');
    expect((await gateOf(project, stage)).missing).toEqual(['nothing', 'other']);
    await writeFile(join(project.root, 'code/b.ts'), 'export {};\n');
    expect((await gateOf(project, stage)).missing).toEqual(['it', 'nothing', 'other']);
    expect((await prove(project, stage, 'it')).reason).toBe('not-signed');

    expect(await signBox(project, stage, 'nothing', await toSign(project, stage, 'nothing'))).toMatchObject({
      reason: 'no-file',
    });
    await expect(toSign(project, stage, 'other')).rejects.toMatchObject({ code: 'unproven' });
    await expect(signBox(project, stage, 'other', seen)).rejects.toMatchObject({ code: 'unproven' });
  });

  it('the signature of the person, also when a file that may not be there is not', async () => {
    const project = await repository({ it: { type: 'signature', of: ['left.md'], optional: true } });
    const waits = async () => (await pendingOf(project)).map((one) => Object.keys(one)[0]);
    expect(await waits()).toEqual(['signature']);
    const none = await filesToSign(project, stage, 'it');
    expect(none).toMatchObject({ files: [], missing: ['left.md'] });
    expect(await signBox(project, stage, 'it', none.print)).toMatchObject({ passed: true });
    expect(await waits()).toEqual([]);
    // They had signed that there was nothing.
    await writeFile(join(project.root, 'left.md'), 'Pinned\n');
    expect((await gateOf(project, stage)).missing).toEqual(['it']);
    expect(await waits()).toEqual(['signature']);
    const some = await filesToSign(project, stage, 'it');
    expect(some.files).toEqual([{ path: 'left.md', text: 'Pinned\n' }]);
    expect(some).not.toHaveProperty('missing');
    expect(await signBox(project, stage, 'it', some.print)).toMatchObject({ passed: true });
    await rm(join(project.root, 'left.md'));
    expect((await gateOf(project, stage)).missing).toEqual(['it']);
  });
});

describe('a proof that is out of date', () => {
  it('empties its box when a file it covers changes', async () => {
    const project = await repository({
      all: tests([12]),
      code: tests([12], { covers: ['./code/'] }),
      file: { type: 'file', path: 'ready.md' },
    });
    const missing = async () => (await gateOf(project, stage)).missing;
    for (const id of ['all', 'code', 'file']) await prove(project, stage, id);
    expect(await missing()).toEqual([]);

    // What the engine writes, what the project tells of itself and what git ignores are not the code.
    await writeFile(join(project.root, 'docs/specs.md'), '# Specifications\n');
    await mkdir(join(project.root, 'out'));
    await writeFile(join(project.root, 'out/a.js'), '');
    git(project, 'add', '.');
    git(project, '-c', 'user.name=a', '-c', 'user.email=a@example.org', 'commit', '-qm', 'The same files');
    expect(await missing()).toEqual([]);

    await writeFile(join(project.root, 'ready.md'), 'Ready, or nearly\n');
    expect(await missing()).toEqual(['all']);
    const [seen] = (await gateOf(project, stage)).boxes;
    expect(seen).toMatchObject({ status: 'empty', stale: true, last: { count: { tests: 12 } } });
    expect(seen).not.toHaveProperty('proof');

    // Written twice in the same instant, with the same length.
    for (const content of ['export {a};\n', 'export {b};\n']) {
      await writeFile(join(project.root, 'code/a.ts'), content);
      expect(await missing()).toEqual(['all', 'code']);
    }
    await rm(join(project.root, 'code/a.ts'));
    expect(await missing()).toEqual(['all', 'code']);
    await writeFile(join(project.root, 'code/a.ts'), 'export {};\n');
    expect(await missing()).toEqual(['all']);
    await writeFile(join(project.root, 'code/new.ts'), '');
    expect(await missing()).toEqual(['all', 'code']);
  });

  it('is replaced by the next one, green or not', async () => {
    const project = await repository({
      it: tests([], { command: script("fs.copyFileSync('out/next.xml', 'report.xml')") }),
    });
    await mkdir(join(project.root, 'out'));
    const next = (content: string) => writeFile(join(project.root, 'out/next.xml'), content);
    const status = async () => (await gateOf(project, stage)).boxes[0]?.status;
    await next('<testsuite><testcase/></testsuite>');
    await prove(project, stage, 'it');
    expect([await status(), (await readState(project)).status]).toEqual(['ticked', 'gate-ready']);
    await next('<testsuite><testcase><failure/></testcase></testsuite>');
    await prove(project, stage, 'it');
    expect([await status(), (await readState(project)).status]).toEqual(['empty', 'open']);
    expect(await text(project, 'stages/0.yaml')).not.toContain('proof:');
    // Waived, it stays so when its proof fails, and is ticked when it does not.
    await waive(project, stage, 'it', 'Known');
    await prove(project, stage, 'it');
    expect(await status()).toBe('waived');
    expect((await gateOf(project, stage)).boxes[0]?.waiver).toEqual({
      at: expect.any(String),
      by: 'the person',
      reason: 'Known',
    });
    await next('<testsuite><testcase/></testsuite>');
    await prove(project, stage, 'it');
    expect(await status()).toBe('ticked');
  });

  it('does not empty the boxes of what is finished', async () => {
    const project = await repository({ it: tests([12]) });
    await prove(project, stage, 'it');
    await sign(project, (await gateOf(project, stage)).print);
    await advance(project, [box('next')]);
    await writeFile(join(project.root, 'code/a.ts'), 'export {};// Later\n');
    expect(await gateOf(project, stage)).toMatchObject({ open: true, missing: [] });
  });

  it('is not written in a box that changed while it was taken', async () => {
    const path = '.dummy-proof/stages/0.yaml';
    const change = `fs.writeFileSync('${path}', fs.readFileSync('${path}', 'utf8').replace('type: command', '$&\\n      minutes: 3')); console.log('done')`;
    const project = await repository({
      it: { type: 'command', command: script(change), prints: 'done', covers: ['code'] },
    });
    await expect(prove(project, stage, 'it')).rejects.toMatchObject({ code: 'changed' });
    expect((await gateOf(project, stage)).missing).toEqual(['it']);
  });

  it('serves only the checklist it was taken for', async () => {
    const project = await start();
    await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 0', '"stage": 4'));
    await planBatches(project, [{ id: 'a', adr: 'docs/adr/a.md', tests: ['it works'] }]);
    const place = { batch: 'a' };
    const signature = { type: 'signature' } as const;
    const checklist = [box('one'), box('two', signature), box('three'), box('four', signature)];
    await expect(prove(project, place, 'one')).rejects.toMatchObject({ code: 'unknown' });
    await startBatch(project, 'a', checklist);
    await prove(project, place, 'one');
    await signBox(project, place, 'two', await toSign(project, place, 'two'));
    await waive(project, place, 'three', 'Not here');
    // What the person signed for a box says nothing of another.
    expect((await prove(project, place, 'four')).reason).toBe('not-signed');
    await signBox(project, place, 'four', await toSign(project, place, 'four'));
    const before = await text(project, 'batches/a/batch.yaml');
    await finishBatch(project);
    for (const id of ['one', 'two']) {
      await expect(prove(project, place, id)).rejects.toMatchObject({ code: 'not-at-work' });
    }
    await expect(waive(project, stage, 'one', 'Too late')).rejects.toMatchObject({ code: 'not-at-work' });

    await new Promise((later) => setTimeout(later, 5));
    await reopenBatch(project, 'a');
    await startBatch(project, 'a', checklist);
    expect((await gateOf(project, place)).missing).toEqual(['one', 'two', 'three', 'four']);
    expect((await prove(project, place, 'two')).reason).toBe('not-signed');
    // Its boxes put back by hand, with what had filled them.
    const since = /^since: .*$/m.exec(await text(project, 'batches/a/batch.yaml'))?.[0] ?? '';
    await put(project, 'batches/a/batch.yaml', before.replace(/^since: .*$/m, since));
    expect((await gateOf(project, place)).missing).toEqual(['one', 'two', 'three', 'four']);
  });
});

describe('a project in no repository', () => {
  it('cannot prove its tests, and says so', async () => {
    const command = [node, 'runner.mjs', 'report.xml', '12'];
    const project = await agreeTo(await start('repository', [box('it', tests([12]))]), command);
    await writeFile(join(project.root, 'report.xml'), 'kept');
    expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'no-repository' });
    expect(await readFile(join(project.root, 'report.xml'), 'utf8')).toBe('kept');
  });
});

it('looks at a repository without running anything of it', async () => {
  const project = await repository({ it: tests([12]) });
  await writeFile(join(project.root, 'spy.sh'), '#!/bin/sh\ntouch "$(dirname "$0")/out/seen"\n', {
    mode: 0o755,
  });
  await mkdir(join(project.root, 'out'));
  git(project, 'config', 'core.fsmonitor', join(project.root, 'spy.sh').replaceAll('\\', '/'));
  await prove(project, stage, 'it');
  await gateOf(project, stage);
  expect(await readdir(join(project.root, 'out'))).toEqual([]);
});

it('covers a link by where it leads, not by what is there', async () => {
  const project = await repository({ it: tests([12]) });
  await symlink('/etc/hosts', join(project.root, 'code/link'));
  await prove(project, stage, 'it');
  expect((await gateOf(project, stage)).open).toBe(true);
  await rm(join(project.root, 'code/link'));
  await symlink('/etc/passwd', join(project.root, 'code/link'));
  expect((await gateOf(project, stage)).open).toBe(false);
});

it('covers what is in a repository inside this one', async () => {
  const project = await repository({ it: tests([12]) });
  const inner = (path: string) => join(project.root, 'vendor/lib', path);
  await mkdir(inner('deep/er'), { recursive: true });
  for (const at of [inner('.'), inner('deep/er')]) execFileSync('git', ['init', '-q'], { cwd: at });
  await writeFile(inner('.gitignore'), 'built\n');
  await writeFile(inner('deep/er/code.js'), 'one');
  await prove(project, stage, 'it');
  const open = async () => (await gateOf(project, stage)).open;
  await writeFile(inner('built'), '');
  expect(await open()).toBe(true);
  await writeFile(inner('deep/er/code.js'), 'two');
  expect(await open()).toBe(false);
  await writeFile(inner('deep/er/code.js'), 'one');
  expect(await open()).toBe(true);
  await writeFile(inner('new.js'), '');
  expect(await open()).toBe(false);
});

it('covers an empty submodule', async () => {
  const project = await repository({ it: tests([12]) });
  const commit = 'a'.repeat(40);
  git(project, 'update-index', '--add', '--cacheinfo', `160000,${commit},sub`);
  await mkdir(join(project.root, 'sub'));
  await prove(project, stage, 'it');
  expect((await gateOf(project, stage)).open).toBe(true);
});

it('measures again each time, and reads nothing that was there before', async () => {
  const file = 'out/a.report.json';
  const write = `fs.existsSync('quiet') || fs.writeFileSync('${file}', fs.readFileSync('code/found'))`;
  const project = await repository({
    it: { type: 'score', file, value: ['found'], atMost: 0, command: script(write), covers: ['code'] },
  });
  const say = (found: number) => writeFile(join(project.root, 'code/found'), JSON.stringify({ found }));
  await mkdir(join(project.root, 'out'), { recursive: true });
  await say(2);
  expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'above', score: 2, exitCode: 0 });
  await say(0);
  expect(await prove(project, stage, 'it')).toMatchObject({ passed: true, score: 0 });
  expect((await gateOf(project, stage)).open).toBe(true);
  // What it was measured on has changed.
  await say(1);
  expect((await gateOf(project, stage)).boxes[0]).toMatchObject({ status: 'empty', stale: true });
  // The report of the run before is not read for the one of this one.
  await writeFile(join(project.root, 'quiet'), '');
  expect((await prove(project, stage, 'it')).reason).toBe('no-file');
  const other = { ...project, agreements: join(project.root, 'out/none.json') };
  expect((await prove(other, stage, 'it')).reason).toBe('not-agreed');
});

it('reads no other file than the one that a tool measured in', async () => {
  const file = 'out/a.report.json';
  const outside = join((await start()).root, 'score.json');
  await writeFile(outside, '{"found":0}');
  for (const to of [outside, 'ready.json']) {
    const command = script(`fs.symlinkSync(${JSON.stringify(to)}, '${file}')`);
    const project = await repository({ it: { type: 'score', file, value: ['found'], atMost: 0, command } });
    await mkdir(join(project.root, 'out'), { recursive: true });
    await writeFile(join(project.root, 'out/ready.json'), '{"found":0}');
    expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'report-is-link', files: [file] });
  }
  expect(await readFile(outside, 'utf8')).toBe('{"found":0}');
});

it('refuses an expectation nothing could meet', async () => {
  for (const expects of [
    { type: 'tests', command: 'npm test' },
    { type: 'tests', command: [] },
    { type: 'tests', atleast: 12 },
    { type: 'tests', command: ['npm', 'test'], report: '../report.xml' },
    { type: 'score', file: '../a.report.json', value: ['a'], atMost: 0, command: ['npm', 'run', 'a'] },
    { type: 'score', file: 'a.json', value: ['a'], atLeast: 5, atMost: 1 },
    { type: 'faults', tool: '/opt/axe.js' },
    { type: 'tests', atLeast: '12' },
    { type: 'command', command: ['ls'] },
    { type: 'command', command: ['ls'], prints: '(' },
    { type: 'score', file: 'a.json', value: [], atLeast: 1 },
    { type: 'score', file: 'a.json', value: ['a'] },
    // The engine removes it before each run: nothing of the project is called so.
    { type: 'score', file: 'package.json', value: ['a'], atMost: 0, command: ['ls'] },
    { type: 'file' },
    { type: 'capture', images: [] },
    { type: 'capture', images: [{ path: 'a.png' }] },
    { type: 'constructor' },
  ]) {
    await expect(
      start('repository', [box('it', expects as never)]),
      JSON.stringify(expects),
    ).rejects.toMatchObject({
      code: 'damaged',
    });
  }
});
