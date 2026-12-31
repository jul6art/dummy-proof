import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  explainGone,
  finishBatch,
  gateOf,
  looksSecret,
  type Project,
  prove,
  readPack,
  refusalToWrite,
  reopenBatch,
  setBreakdown,
  setScreens,
  setWorkarounds,
  startBatch,
  startReview,
} from '@dummy-proof/engine';
import { fillIdentity, waive } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { put, text } from './helpers/project.ts';
import { agreeTo, git, node, repository } from './helpers/repository.ts';

const { batch: boxes } = await readPack(fileURLToPath(new URL('../../pack-core', import.meta.url)));

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}

/** The runner of the project: `suite.txt` has a test a line, in its file. The ones of a batch are red without its code. */
const runner = `
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const lines = readFileSync('suite.txt', 'utf8').split('\\n').filter(Boolean);
let red = 0;
const cases = lines.map((line) => {
  const [file, name, says = ''] = line.split(' | ');
  const batch = /acceptance.(\\w+)/.exec(file)?.[1];
  const isRed = says === 'red' || (batch && !existsSync('src/' + batch + '.js'));
  if (isRed) red++;
  const inside = isRed ? '<failure/>' : says === 'skipped' ? '<skipped/>' : '';
  return '<testsuite name="' + file + '"><testcase name="' + name + '" classname="' + file + '">' + inside + '</testcase></testsuite>';
});
writeFileSync('report.xml', '<testsuites name="all tests">' + cases.join('') + '</testsuites>');
process.exitCode = red > 0 ? 1 : 0;
`;
const ids = ['base', 'slots', 'booking'];
const own = (batch: string) => `tests/acceptance/${batch}/opens.js | opens`;
const old = ['tests/old.js | refuses a double booking', 'tests/old.js | keeps the day'];

const suite = (project: Project, ...tests: string[]) =>
  write(project, 'suite.txt', [...tests, ...ids.map(own)].join('\n'));
const whole = (project: Project, batch: string) => prove(project, { batch }, 'full-suite');
const names = (moved?: { tests: { name: string }[] }) => moved?.tests.map(({ name }) => name);

/** The batch is over, whatever the boxes that are not proven say. */
async function finish(project: Project, batch: string): Promise<void> {
  const { boxes: all } = await gateOf(project, { batch });
  for (const { id, status } of all)
    if (status === 'empty') await waive(project, { batch }, id, 'Not what is tried here');
  await finishBatch(project);
}

/** A project whose first batch is done with these tests, and whose second one has started, with its code. */
async function second(...tests: string[]): Promise<Project> {
  const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
  const at = async (stage: number) =>
    put(
      project,
      'state.json',
      (await text(project, 'state.json')).replace(/"stage": \d/, `"stage": ${stage}`),
    );
  await write(project, 'run-tests.mjs', runner);
  const testCommand = [node, 'run-tests.mjs'];
  await fillIdentity(project, {
    acceptance: 'tests/acceptance/{batch}/',
    code: ['src', 'tests', '*.mjs', 'suite.txt'],
    testFiles: ['tests'],
    testCommand,
    testReport: 'report.xml',
  });
  await agreeTo(project, testCommand);
  for (const [i, id] of ids.entries()) {
    await write(project, `docs/adr/000${i + 1}-${id}.md`, `# ${id}\n`);
    await write(project, `tests/acceptance/${id}/opens.js`, 'opens');
  }
  await write(project, 'docs/handoff.md', '# Handoff\n');
  await suite(project, ...tests);
  git(project, 'add', '-A');
  await at(3);
  await setBreakdown(
    project,
    ids.map((id, i) => ({
      id,
      record: `docs/adr/000${i + 1}-${id}.md`,
      needs: i === 0 ? [] : ['base'],
      isFoundation: i === 0,
    })),
  );
  await at(4);
  await startBatch(project, 'base', boxes);
  await write(project, 'src/base.js', '');
  expect(await whole(project, 'base')).toMatchObject({ passed: true });
  await finish(project, 'base');
  await startBatch(project, 'slots', boxes);
  await write(project, 'src/slots.js', '');
  return project;
}

describe('the tests that a suite has lost', () => {
  it('are named, and the new ones too, when there are as many as before', async () => {
    const project = await second(...old);
    await suite(project, 'tests/old.js | keeps the day', 'tests/new.js | shows a pretty colour');
    const proof = await whole(project, 'slots');
    // Nothing is closed for that: it is said.
    expect(proof).toMatchObject({ passed: true, count: { tests: 4 } });
    expect(proof.gone).toEqual({ count: 1, tests: [{ name: 'tests/old.js > refuses a double booking' }] });
    expect(names(proof.came)).toEqual([
      'tests/acceptance/slots/opens.js > opens',
      'tests/new.js > shows a pretty colour',
    ]);
  });

  it('are none when they only run in another order', async () => {
    const project = await second(...old);
    await suite(project, ...old.toReversed());
    const proof = await whole(project, 'slots');
    expect(proof.gone).toBeUndefined();
    // The one of a batch to come is not there yet.
    expect(names(proof.came)).toEqual(['tests/acceptance/slots/opens.js > opens']);
  });

  it('are known by their file, and one by one when they have the same name', async () => {
    const project = await second('tests/a.js | works', 'tests/b.js | works', 'tests/b.js | works');
    await suite(project, 'tests/b.js | works', 'tests/c.js | works', 'tests/c.js | works');
    const { gone, came } = await whole(project, 'slots');
    expect(names(gone)).toEqual(['tests/a.js > works', 'tests/b.js > works']);
    expect(names(came)?.filter((name) => name.startsWith('tests/c'))).toHaveLength(2);
  });

  it('have the same names on another computer, or in a container', async () => {
    await expect(
      (async () => {
        const project = await second(...old);
        for (const file of ['tests/old.js', 'tests/api.js']) await write(project, file, '');
        const inContainer = old.map((one) => one.replace('tests/old.js', '/srv/app/tests/old.js'));
        const here = join(project.root, 'tests/api.js');
        await suite(project, ...inContainer, `${here} | answers`, '/api/days | answers');
        return whole(project, 'slots').then(({ gone, came }) => [gone, names(came)]);
      })(),
    ).resolves.toEqual([
      undefined,
      // What only looks like a path stays as it is.
      ['/api/days > answers', 'tests/acceptance/slots/opens.js > opens', 'tests/api.js > answers'],
    ]);
  });

  it('have the ones that are skipped now', async () => {
    const project = await second(...old);
    await suite(project, `${old[0]} | skipped`, `${old[1]}`, 'tests/new.js | one', 'tests/new.js | two');
    const proof = await whole(project, 'slots');
    expect(proof).toMatchObject({ passed: true, count: { skipped: 1 } });
    expect(names(proof.gone)).toEqual(['tests/old.js > refuses a double booking']);
  });

  it('are named when there are fewer, and once only: what the person lets go is not said again', async () => {
    const project = await second(...old, 'tests/old.js | three', 'tests/old.js | four');
    await suite(project, 'tests/old.js | four');
    const proof = await whole(project, 'slots');
    expect(proof).toMatchObject({ reason: 'fewer-tests', gone: { count: 3 } });
    await finish(project, 'slots');
    await startBatch(project, 'booking', boxes);
    await write(project, 'src/booking.js', '');
    const next = await whole(project, 'booking');
    expect(next).toMatchObject({ passed: true, atLeast: 3 });
    expect(next.gone).toBeUndefined();
    expect(names(next.came)).toEqual(['tests/acceptance/booking/opens.js > opens']);
  });

  it('are not said of a suite that is red', async () => {
    const project = await second(...old);
    await suite(project, `${old[0]} | red`);
    const proof = await whole(project, 'slots');
    expect(proof).toMatchObject({ reason: 'red-tests' });
    expect(proof.gone).toBeUndefined();
  });

  it('are not looked for when nobody kept the ones of before, or when their list was changed', async () => {
    const list = '.dummy-proof/batches/base/tests.txt';
    for (const change of [
      (project: Project) => rm(join(project.root, list)),
      (project: Project) => write(project, list, 'tests/old.js > keeps the day\n'),
    ]) {
      const project = await second(...old);
      await change(project);
      await suite(project, 'tests/new.js | one', 'tests/new.js | two');
      const proof = await whole(project, 'slots');
      expect(proof).toMatchObject({ passed: true });
      expect(proof.gone).toBeUndefined();
      expect(proof.came).toBeUndefined();
    }
  });

  it('do not have the ones of a batch that is opened again', async () => {
    const project = await second(...old);
    await whole(project, 'slots');
    await finish(project, 'slots');
    await reopenBatch(project, 'slots');
    await startBatch(project, 'booking', boxes);
    await write(project, 'src/booking.js', '');
    await rm(join(project.root, 'src/slots.js'));
    const proof = await whole(project, 'booking');
    expect(proof).toMatchObject({ passed: true, toCome: 1 });
    expect(proof.gone).toBeUndefined();
  });

  it('have a list that keeps no key, and that nobody but the engine writes', async () => {
    const key = `ghp_${'aB3dE6gH9k'.repeat(4).slice(0, 36)}`;
    const project = await second('tests/a.js | hides one', `tests/a.js | hides ${key}`);
    const list = '.dummy-proof/batches/base/tests.txt';
    const kept = await text(project, 'batches/base/tests.txt');
    expect(kept).not.toContain(key);
    expect(kept).toMatch(/^\(a name like a key, [0-9a-f]{12}\)\ntests\/a\.js > hides one\n/);
    expect(looksSecret(kept)).toBe(false);
    expect(await refusalToWrite(project, list)).toBeDefined();
    // It is known all the same: it has not gone.
    await suite(project, `tests/a.js | hides ${key}`, 'tests/a.js | hides two');
    expect(names((await whole(project, 'slots')).gone)).toEqual(['tests/a.js > hides one']);
  });

  it('are a hundred at most in a proof, that says how many there are', async () => {
    const many = Array.from({ length: 130 }, (_, i) => `tests/old.js | keeps the day ${1000 + i}`);
    const project = await second(...many);
    await suite(project, ...many.map((one) => one.replace('old', 'new')));
    const { gone, came } = await whole(project, 'slots');
    expect(gone?.count).toBe(130);
    expect(gone?.tests).toHaveLength(100);
    expect(came).toMatchObject({ count: 131 });
  });
});

describe('why a test went away', () => {
  /** Its acceptance tests are green, and one of the tests of before is not there. */
  async function lost(): Promise<Project> {
    const project = await second(...old);
    await suite(project, 'tests/old.js | keeps the day', 'tests/new.js | refuses two bookings');
    await rm(join(project.root, 'src/slots.js'));
    expect(await prove(project, { batch: 'slots' }, 'acceptance-red')).toMatchObject({ passed: true });
    await write(project, 'src/slots.js', '');
    await setScreens(project, []);
    await setWorkarounds(project, []);
    await write(project, 'docs/handoff.md', '# Handoff\n\nThe batch slots is written.\n');
    return project;
  }
  const name = 'tests/old.js > refuses a double booking';
  const why = 'Renamed: "refuses two bookings" in tests/new.js';

  it('is said before the review, that reads it', async () => {
    const project = await lost();
    // The whole suite ran for them: what it lost is known before the review.
    expect(await prove(project, { batch: 'slots' }, 'acceptance-tests')).toMatchObject({
      passed: true,
      gone: { count: 1, tests: [{ name }] },
    });
    await expect(startReview(project)).rejects.toThrow(/tests_gone_set/);
    expect(await explainGone(project, [])).toEqual([name]);
    await expect(startReview(project)).rejects.toMatchObject({ code: 'too-soon' });
    expect(await explainGone(project, [{ tests: 'refuses a double', why }])).toEqual([]);
    const given = await startReview(project);
    expect(given.gone).toEqual({ count: 1, tests: [{ name, why }] });
    expect(names(given.came)).toContain('tests/new.js > refuses two bookings');
    // And the proof of the whole suite keeps it.
    expect((await whole(project, 'slots')).gone).toEqual({ count: 1, tests: [{ name, why }] });
  });

  it.each([
    ['no list', 'renamed'],
    ['no reason', [{ tests: 'refuses a double', why: ' ' }]],
    ['a test that did not go away', [{ tests: 'keeps the day', why }]],
    ['words that are in any name', [{ tests: 'e', why }]],
    [
      'what looks like a key',
      [{ tests: 'refuses a double', why: `ghp_${'aB3dE6gH9k'.repeat(4).slice(0, 36)}` }],
    ],
  ])('is refused with %s', async (_, given) => {
    const project = await lost();
    await prove(project, { batch: 'slots' }, 'acceptance-tests');
    await expect(explainGone(project, given)).rejects.toThrow();
    await expect(startReview(project)).rejects.toThrow(/tests_gone_set/);
  });
});
