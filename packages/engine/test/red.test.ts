import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  finishBatch,
  gateOf,
  noteStrays,
  type Project,
  pendingOf,
  prove,
  readPack,
  readState,
  refusalToStop,
  refusalToWrite,
  setBreakdown,
  startBatch,
} from '@dummy-proof/engine';
import { fillIdentity, waive } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box as aBox, put, text } from './helpers/project.ts';
import { agreeTo, git, node, repository } from './helpers/repository.ts';

const { batch: boxes } = await readPack(fileURLToPath(new URL('../../pack-core', import.meta.url)));
const place = { batch: 'slots' };

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}

/** The runner of the project: a test is green once the code of its batch is there, or as its file says. */
const runner = `
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const at = 'tests/acceptance/';
const cases = readdirSync(at, { recursive: true }).filter((one) => one.endsWith('.js')).flatMap((name) =>
  readFileSync(at + name, 'utf8').trim().split(' ').map((says) => {
    const isThere = existsSync('src/' + name.split(/[\\\\/]/)[0] + '.js');
    const inside = { code: isThere ? '' : '<failure/>', skipped: '<skipped/>', green: '', named: '<failure/>' }[says];
    const other = says === 'named' ? ' file="tests/acceptance/booking/opens.js"' : '';
    return inside === undefined ? '' : '<testcase name="works"' + other + ' classname="' + at + name + '">' + inside + '</testcase>';
  }),
);
writeFileSync('report.xml', '<testsuite name="all">' + cases.join('') + '</testsuite>');
process.exitCode = existsSync('ends') ? Number(readFileSync('ends', 'utf8')) : 1;
`;

/** A project whose batch has just started: its tests say what its files say. */
async function started(says: Record<string, string> = {}, id = place.batch): Promise<Project> {
  const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
  const at = async (stage: number) =>
    put(
      project,
      'state.json',
      (await text(project, 'state.json')).replace(/"stage": \d/, `"stage": ${stage}`),
    );
  await write(project, 'run-tests.mjs', runner);
  await write(project, '.gitignore', 'report.xml\n');
  const testCommand = [node, 'run-tests.mjs'];
  await fillIdentity(project, {
    acceptance: 'tests/acceptance/{batch}/',
    code: ['src', 'tests', '*.json', '*.mjs', 'vitest.config.js'],
    testFiles: ['tests', 'src/**/*.test.js'],
    testCommand,
    testReport: 'report.xml',
  });
  await agreeTo(project, testCommand);
  const ids = ['base', 'slots', 'booking'];
  for (const [i, one] of ids.entries()) {
    await write(project, `docs/adr/000${i + 1}-${one}.md`, `# ${one}\n`);
    const words = says[one] ?? 'code';
    if (words) await write(project, `tests/acceptance/${one}/opens.js`, words);
  }
  git(project, 'add', '-A');
  await at(3);
  await setBreakdown(
    project,
    ids.map((one, i) => ({
      id: one,
      record: `docs/adr/000${i + 1}-${one}.md`,
      needs: ids.slice(Math.max(0, i - 1), i),
      isFoundation: i === 0,
    })),
  );
  await at(4);
  // The ones that it needs are done.
  for (const one of ids.slice(0, ids.indexOf(id))) {
    await startBatch(project, one, [aBox('ready')]);
    await prove(project, { batch: one }, 'ready');
    await finishBatch(project);
  }
  await startBatch(project, id, boxes);
  return project;
}
const box = async (project: Project, id: string) =>
  (await gateOf(project, place)).boxes.find((one) => one.id === id);

describe('the code of a batch', () => {
  it('waits for its acceptance tests to be seen red, and its tests do not', async () => {
    const project = await started();
    const why = await refusalToWrite(project, 'src/slots.js');
    expect(why).toContain('the acceptance tests of the batch "slots" were not seen red yet');
    expect(why).toContain('prove the box "acceptance-red"');
    // One that has the name of a setting is code all the same, where the code is.
    for (const path of ['src/bootstrap.js', 'src/app.config.js', 'src/setupEverything.js'])
      expect(await refusalToWrite(project, path), path).toContain('not seen red');
    // Its tests can need one more program to run: what is around the code does not wait.
    for (const path of ['tests/slots.js', 'src/slots.test.js', 'docs/handoff.md', 'package.json'])
      expect(await refusalToWrite(project, path), path).toBeUndefined();
    // And it is when a batch starts that a decision is seen not to hold.
    expect(await refusalToWrite(project, 'docs/adr/0009-time-zones.md')).toBeUndefined();

    expect(await prove(project, place, 'acceptance-red')).toMatchObject({
      passed: true,
      count: { tests: 1, failures: 1, errors: 0, skipped: 0 },
    });
    for (const path of ['src/slots.js', 'package.json'])
      expect(await refusalToWrite(project, path), path).toBeUndefined();
    // It is still red once the code changes: it was seen before.
    await write(project, 'src/slots.js', '');
    expect(await box(project, 'acceptance-red')).toMatchObject({ status: 'ticked' });
  });

  it.each([
    ['pass already', 'green', 'green-tests', 'Ask the person'],
    ['pass already, but for one', 'code green', 'green-tests', 'Ask the person'],
    ['are not seen by the runner', 'unseen', 'not-seen', 'prove the box'],
    ['are skipped, one of them', 'code skipped', 'not-seen', 'prove the box'],
    ['are not there', '', 'no-acceptance-test', 'prove the box'],
  ])('still waits when they %s', async (_, says, reason, way) => {
    const project = await started({ slots: says });
    expect(await prove(project, place, 'acceptance-red')).toMatchObject({ passed: false, reason });
    expect(await refusalToWrite(project, 'src/slots.js')).toContain(way);
  });

  it('does not wait once the person has let the box go', async () => {
    const project = await started({ slots: 'green' });
    await waive(project, place, 'acceptance-red', 'These ones were written by hand');
    expect(await refusalToWrite(project, 'src/slots.js')).toBeUndefined();
  });

  it('does not run what the person has not agreed to', async () => {
    const project = await started();
    await fillIdentity(project, { testCommand: [node, 'other.mjs'] });
    expect(await prove(project, place, 'acceptance-red')).toMatchObject({ reason: 'not-agreed' });
    const command = [node, 'other.mjs'];
    expect(await pendingOf(project)).toContainEqual({ agreement: { place, box: 'acceptance-red', command } });
  });
});

describe('the foundation', () => {
  it('brings what runs the tests before anything else, and has them red before its code', async () => {
    const project = await started({}, 'base');
    for (const path of ['package.json', 'vitest.config.js'])
      expect(await refusalToWrite(project, path), path).toBeUndefined();
    expect(await refusalToWrite(project, 'src/base.js')).toContain('not seen red');
    expect(await prove(project, { batch: 'base' }, 'acceptance-red')).toMatchObject({ passed: true });
    expect(await refusalToWrite(project, 'src/base.js')).toBeUndefined();
  });
});

describe('the acceptance tests of a batch', () => {
  it('are green for the code as it is, whatever the ones of the next batches say', async () => {
    const project = await started();
    const red = await prove(project, place, 'acceptance-red');
    expect(await prove(project, place, 'acceptance-tests')).toMatchObject({ reason: 'red-tests' });
    await write(project, 'src/slots.js', '');
    expect(await prove(project, place, 'acceptance-tests')).toMatchObject({
      passed: true,
      count: { tests: 1, failures: 0 },
      redAt: red.at,
    });
    // Another run, once the code has changed.
    await write(project, 'src/slots.js', 'export {};');
    expect(await box(project, 'acceptance-tests')).toMatchObject({ status: 'empty', stale: true });
  });

  it('do not change any more, for the agent, and a command that changes them closes the gate', async () => {
    const project = await started();
    await noteStrays(project);
    await prove(project, place, 'acceptance-red');
    for (const path of ['tests/acceptance/slots/opens.js', './tests/acceptance/slots/opens.js']) {
      const why = await refusalToWrite(project, path);
      expect(why).toContain('was accepted with its decision record');
      expect(why).toContain('"waiver_request"');
      expect(why).toContain('"ask"');
    }
    await write(project, 'tests/slots.js', 'more');
    await write(project, 'tests/acceptance/slots/opens.js', 'green');
    expect((await gateOf(project, place)).strays).toEqual(['tests/acceptance/slots/opens.js']);
    expect(await box(project, 'acceptance-red')).toMatchObject({ status: 'empty', stale: true });
    expect(await refusalToWrite(project, 'src/slots.js')).toContain('not seen red');
    expect(await prove(project, place, 'acceptance-red')).toMatchObject({ reason: 'green-tests' });
    expect(await refusalToStop(project)).toContain('- acceptance-red: ');
    expect((await readState(project)).batches[1]).toEqual({ id: 'slots', status: 'in-progress' });
  });
});

describe('the whole suite of a batch', () => {
  const suite = (project: Project) => prove(project, place, 'full-suite');

  it('leaves out the acceptance tests of the batches to come, and says how many', async () => {
    const project = await started({ base: 'green', booking: 'code code' });
    // The one of the batch at work is red: its code is not there.
    expect(await suite(project)).toMatchObject({
      reason: 'red-tests',
      count: { tests: 2, failures: 1 },
      toCome: 2,
    });
    await write(project, 'src/slots.js', '');
    expect(await suite(project)).toMatchObject({ passed: true, count: { tests: 2, failures: 0 }, toCome: 2 });
  });

  it('is red for a batch that is done, or for any other test', async () => {
    const project = await started({ slots: 'green' });
    expect(await suite(project)).toMatchObject({ reason: 'red-tests', count: { tests: 2, failures: 1 } });
    await write(project, 'src/base.js', '');
    expect(await suite(project)).toMatchObject({ passed: true, toCome: 1 });
    await write(project, 'tests/acceptance/other/opens.js', 'code');
    expect(await suite(project)).toMatchObject({ reason: 'red-tests', count: { tests: 3, failures: 1 } });
  });

  it('is not green when the runner fails, and no test to come is red', async () => {
    const project = await started({ base: 'green', slots: 'green', booking: 'green' });
    // This runner always ends as if something had failed.
    expect(await suite(project)).toMatchObject({ reason: 'exit-code', toCome: 1 });
  });

  it('is not green either when the runner ends otherwise than for a red test', async () => {
    const project = await started({ base: 'green', slots: 'green' });
    expect(await suite(project)).toMatchObject({ passed: true, toCome: 1 });
    // One that a signal ended, and one whose language gave up.
    for (const code of ['139', '255']) {
      await write(project, 'ends', code);
      expect(await suite(project), code).toMatchObject({ reason: 'exit-code', toCome: 1 });
    }
    // Some of them count the red ones.
    const many = Array(130).fill('code').join(' ');
    const counted = await started({ base: 'green', slots: 'green', booking: many });
    await write(counted, 'ends', '130');
    expect(await suite(counted)).toMatchObject({ passed: true, toCome: 130 });
  });

  it('counts a red test that the batch puts among the ones to come, like any other', async () => {
    const project = await started({ base: 'green', slots: 'green' });
    await write(project, 'tests/acceptance/booking/more.js', 'code');
    expect(await suite(project)).toMatchObject({
      reason: 'red-tests',
      count: { tests: 3, failures: 1 },
      toCome: 1,
    });
    // Nor does it hide in one that was there.
    await rm(join(project.root, 'tests/acceptance/booking/more.js'));
    await write(project, 'tests/acceptance/booking/opens.js', 'code code');
    expect(await suite(project)).toMatchObject({ reason: 'red-tests', count: { failures: 2 } });
  });

  it('does the same once they were accepted with the breakdown', async () => {
    const project = await started({ base: 'green', slots: 'green' });
    const file = 'batches/booking/batch.yaml';
    const before = await text(project, file);
    // It was there when the batch started, and nobody had accepted it.
    await put(project, file, `${before}accepted: [tests/acceptance/booking/other.js]\n`);
    expect(await suite(project)).toMatchObject({ reason: 'red-tests', count: { failures: 1 } });
    await put(project, file, `${before}accepted: [tests/acceptance/booking/opens.js]\n`);
    expect(await suite(project)).toMatchObject({ passed: true, toCome: 1 });
    await write(project, 'tests/acceptance/booking/more.js', 'code');
    expect(await suite(project)).toMatchObject({ reason: 'red-tests', count: { failures: 1 }, toCome: 1 });
  });

  it('does not take the test of a batch that is done for one to come, whatever else it names', async () => {
    const project = await started({ base: 'named', slots: 'green' });
    expect(await suite(project)).toMatchObject({ reason: 'red-tests', count: { failures: 1 }, toCome: 1 });
  });
});

describe('what is added beside the acceptance tests', () => {
  it('is always welcome: more tests, a helper, and what the runner writes there', async () => {
    const project = await started();
    await noteStrays(project);
    await prove(project, place, 'acceptance-red');
    for (const path of ['slots/more.js', 'helpers.js', 'booking/later.js'])
      expect(await refusalToWrite(project, `tests/acceptance/${path}`), path).toBeUndefined();
    await write(project, 'tests/acceptance/slots/__snapshots__/opens.snap', 'as it was');
    await write(project, 'tests/acceptance/slots/more.js', 'code');
    expect((await gateOf(project, place)).strays).toEqual([]);
    expect(await box(project, 'acceptance-red')).toMatchObject({ status: 'ticked' });
    await write(project, 'src/slots.js', '');
    expect(await prove(project, place, 'acceptance-tests')).toMatchObject({
      passed: true,
      count: { tests: 2 },
    });
  });
});

describe('the files of the tests, in the identity sheet', () => {
  it.each([
    ['**'],
    ['*'],
    ['**/*'],
    ['src'],
    ['src/**'],
    ['*/*'],
    ['{src,tests}/**'],
    ['**/*.*'],
    ['**/*.js'],
    ['src/**/*.js'],
    ['**/*.{js,ts,tsx}'],
    ['**/*.{test.js,js}'],
    ['**/*.[jt]s'],
    ['**/*s*'],
  ])('are not all the files: %s', async (pattern) => {
    const project = await started();
    await expect(fillIdentity(project, { testFiles: [pattern] })).rejects.toMatchObject({
      code: 'damaged',
    });
    // Written by hand in the sheet, it is not believed.
    const sheet = await readFile(join(project.root, '.dummy-proof/project.yaml'), 'utf8');
    await put(project, 'project.yaml', sheet.replace('src/**/*.test.js', pattern));
    expect(await refusalToWrite(project, 'src/slots.js')).toContain('not seen red');
  });

  it.each([
    ['tests/**/*.js'],
    ['**/*.test.js'],
    ['**/*.{test,spec}.{js,ts}'],
    ['**/*.{test.js,spec.js}'],
    ['src/**/__tests__/**'],
    ['**/*_test.go'],
    ['**/test_*.py'],
    ['**/*Test.php'],
  ])('are the ones that something tells apart: %s', async (pattern) => {
    const project = await started();
    await expect(fillIdentity(project, { testFiles: [pattern] })).resolves.toBeUndefined();
  });

  it('are not all the ones of the code either', async () => {
    const project = await started();
    await fillIdentity(project, { code: ['lib/core/'], testFiles: ['lib'] });
    expect(await refusalToWrite(project, 'lib/core/slots.js')).toContain('not seen red');
    await rm(join(project.root, 'tests'), { recursive: true });
    await fillIdentity(project, { testFiles: ['lib/core/checks'] });
    expect(await refusalToWrite(project, 'lib/core/checks/slots.js')).toBeUndefined();
  });
});
