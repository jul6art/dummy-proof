import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  createProject,
  decidedWithout,
  failedIn,
  forgetSaid,
  gateOf,
  identityOf,
  mend,
  noteFailed,
  noteWorked,
  type Project,
  packsOf,
  pendingOf,
  prove,
  type Question,
  readPack,
  readState,
  repair,
  repairedIn,
  rulingsOf,
  saidAtTerminal,
  troubleIn,
  useKeys,
} from '@dummy-proof/engine';
import { fillIdentity, rule, setPace } from '@dummy-proof/engine/person';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { parse, stringify } from 'yaml';
import { installation } from './helpers/keys.ts';
import { box, file, folder, start, text } from './helpers/project.ts';
import { repository, script } from './helpers/repository.ts';

const sources = {
  core: fileURLToPath(new URL('../../pack-core', import.meta.url)),
  packs: '/nowhere',
};
const { stages } = await readPack(sources.core);
const kickoff = { stage: 0 };
const stage = { stage: 0 };

/** What a sentence became, when its commas were read as the ones of a list. */
const sentence = [
  'I want a small static site',
  'built by our own framework and with a section for the partners',
  'I have a stylesheet',
  'you may as well use it',
];

const sheetOf = async (project: Project) => parse(await text(project, 'project.yaml'));
async function change(project: Project, more: object): Promise<void> {
  await writeFile(file(project, 'project.yaml'), stringify({ ...(await sheetOf(project)), ...more }));
}
const question = (words: string, more: Partial<Question> = {}): Question => ({
  text: words,
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'It is simpler',
  ...more,
});

/** Nothing that opens a gate has moved. */
async function untouched(project: Project, act: () => Promise<unknown>): Promise<void> {
  const seen = async () => ({
    state: await readState(project),
    boxes: (await gateOf(project, kickoff)).boxes.map(({ id, status }) => [id, status]),
    person: await readFile(file(project, 'person.jsonl'), 'utf8').catch(() => ''),
  });
  const before = await seen();
  await act();
  expect(await seen()).toEqual(before);
}

describe('what stops a project', () => {
  it('names a field that holds a sentence, and takes it out without touching anything else', async () => {
    const project = await start('repository', [box('one', { type: 'signature' }), box('two')]);
    await change(project, { packs: sentence, themes: 'dark mostly', purpose: 'publish' });
    const { problems } = await troubleIn(project, sources);
    expect(problems.map((one) => one.repair?.id)).toEqual(['empty packs', 'empty themes']);
    expect(problems[0]?.what).toContain('I want a small static site');
    await untouched(project, () => repair(project, sources, 'empty packs'));
    expect(await sheetOf(project)).toMatchObject({ documents: 'repository', purpose: 'publish' });
    expect(await sheetOf(project)).not.toHaveProperty('packs');
    expect((await troubleIn(project, sources)).problems.map((one) => one.repair?.id)).toEqual([
      'empty themes',
    ]);
  });

  it('keeps the packs that are there, and no other', async () => {
    const project = await start();
    await change(project, { packs: ['core', 'web-typescript', 'nowhere-to-be-found'] });
    await expect(packsOf(project, sources)).rejects.toThrow();
    const { problems } = await troubleIn(project, sources);
    expect(problems).toMatchObject([{ repair: { id: 'packs' } }]);
    expect(problems[0]?.what).toContain('nowhere-to-be-found');
    await untouched(project, () => repair(project, sources, 'packs'));
    expect((await sheetOf(project)).packs).toEqual(['core', 'web-typescript']);
    await packsOf(project, sources);

    // With none left but the neutral one, nobody has chosen: it is asked again.
    await change(project, { packs: ['core', 'gone'] });
    expect(await mend(project, sources)).toBe(true);
    expect(await sheetOf(project)).not.toHaveProperty('packs');
    expect(await mend(project, sources)).toBe(false);
  });

  it('puts right by itself what one sentence had stopped, and takes the answers that come after', async () => {
    const project = await createProject(await folder(), {
      documents: 'repository',
      checklist: stages[0] ?? [],
    });
    await change(project, { packs: [...sentence, 'gone'] });
    expect(await mend(project, sources)).toBe(true);
    const asked = await ask(
      project,
      ['Which name?', 'Which city?', 'Which day?', 'Which colour?'].map((one) => question(one)),
    );
    await rule(
      project,
      asked.map((id) => ({ id, answer: 'As you like' })),
    );
    expect(await rulingsOf(project)).toHaveLength(4);
    expect(await pendingOf(project)).toEqual([]);
  });

  it('never repairs where the documents are kept, nor a sheet that is no sheet', async () => {
    const project = await start();
    await change(project, { documents: 'elsewhere' });
    expect((await troubleIn(project, sources)).problems).toEqual([]);
    expect(await mend(project, sources)).toBe(false);
  });

  it('finds nothing wrong in a sheet that the app and the person have filled', async () => {
    const project = await start();
    const opened = [{ path: '../model', as: 'model' }];
    await change(project, { reads: opened });
    await fillIdentity(project, {
      name: 'Clinic',
      purpose: 'publish',
      remote: 'git@example.com:clinic.git',
      packs: ['core', 'web-typescript'],
      code: ['src/'],
      testCommand: ['npm', 'test'],
      testReport: 'junit.xml',
      acceptance: 'tests/acceptance/{batch}/',
      gates: 'none',
      deployCommand: 'none',
    });
    const before = await text(project, 'project.yaml');
    expect((await troubleIn(project, sources)).problems).toEqual([]);
    expect(await mend(project, sources)).toBe(false);
    expect(await text(project, 'project.yaml')).toBe(before);
    expect(await sheetOf(project)).toMatchObject({ reads: opened });
  });

  it('refuses what is not in its list, and names what is', async () => {
    const project = await start();
    await change(project, { packs: sentence });
    for (const id of ['tick one', 'sign', 'empty purpose', 'empty documents', '../../evil', '']) {
      await expect(repair(project, sources, id)).rejects.toMatchObject({
        code: 'unknown',
        message: expect.stringContaining('"empty packs"'),
      });
    }
    expect(await repairedIn(project)).toEqual([]);
  });

  it('shows each repair to the person, with what was there before', async () => {
    const project = await start();
    await setPace(project, false);
    await change(project, { packs: sentence });
    await mend(project, sources);
    const [one] = await decidedWithout(project);
    expect(one).toMatchObject({ stage: 0, repaired: { repair: 'empty', field: 'packs' } });
    expect(one && 'repaired' in one && one.repaired.before).toContain('you may as well use it');
  });
});

describe('what the app could not do', () => {
  it('is kept with its exact reason, until it is done', async () => {
    const project = await start();
    await noteFailed(project, { act: 'answers', why: 'busy', message: 'Somebody writes', isKept: true });
    await noteFailed(project, { act: 'kit', why: 'closed', message: 'No license' });
    await noteFailed(project, { act: 'answers', why: 'unknown', message: 'Not the same', isKept: true });
    expect(await failedIn(project)).toMatchObject([
      { act: 'answers', why: 'unknown', message: 'Not the same', isKept: true },
      { act: 'kit', why: 'closed', message: 'No license', isKept: false },
    ]);
    await noteWorked(project, 'answers');
    expect((await troubleIn(project)).failed.map(({ act }) => act)).toEqual(['kit']);
  });

  it('says neither where the project is, nor a key', async () => {
    const project = await start();
    const token = `ghp_${'a1B2'.repeat(9)}`;
    await noteFailed(project, {
      act: 'one',
      why: 'unknown',
      message: `ENOENT ${project.root}/a ${homedir()}/b`,
    });
    await noteFailed(project, { act: 'two', why: 'unknown', message: `It holds ${token}` });
    const said = JSON.stringify(await failedIn(project));
    expect(said).toContain('the project/a ~/b');
    expect(said).not.toContain(project.root);
    expect(said).not.toContain(token);
  });
});

describe('a proof that never ends', () => {
  it('is stopped from another place, records nothing, and is proved again', async () => {
    const slow = "setTimeout(() => console.log('done'), fs.existsSync('out/quick') ? 0 : 60_000)";
    const project = await repository({
      it: { type: 'command', command: script(slow), prints: 'done' },
    });
    const proof = prove(project, stage, 'it');
    const trouble = await vi.waitFor(
      async () => {
        const now = await troubleIn(project, sources);
        expect(now.running).toMatchObject({ box: 'it' });
        return now;
      },
      { timeout: 5_000 },
    );
    expect(trouble.problems.map((one) => one.repair?.id)).toEqual(['proof']);
    await repair(project, sources, 'proof');
    expect(await proof).toMatchObject({ passed: false, reason: 'cancelled' });
    expect((await gateOf(project, stage)).boxes).toMatchObject([{ id: 'it', status: 'empty' }]);
    // Over, it leaves nothing behind it.
    expect(await troubleIn(project, sources)).toMatchObject({ problems: [] });
    await mkdir(join(project.root, 'out'));
    await writeFile(join(project.root, 'out/quick'), '');
    expect(await prove(project, stage, 'it')).toMatchObject({ passed: true });
    expect(await troubleIn(project, sources)).toMatchObject({ problems: [] });
  });

  it('is told apart from one whose program was killed', async () => {
    const project = await start();
    const mark = { place: kickoff, box: 'one', at: new Date().toISOString() };
    await mkdir(file(project, 'proofs/raw'), { recursive: true });
    await writeFile(file(project, 'proofs/raw/running.json'), JSON.stringify(mark));
    const { problems, running } = await troubleIn(project, sources);
    expect(running).toBeUndefined();
    expect(problems[0]?.what).toContain('was cut before its end');
    // It has been proved since.
    await prove(project, kickoff, 'one');
    expect((await troubleIn(project, sources)).problems).toEqual([]);
  });
});

describe('an answer in the terminal', () => {
  it('waits for the app, that alone writes it', async () => {
    const keys = installation();
    useKeys(keys);
    onTestFinished(() => useKeys(undefined));
    const project = await start();
    const [id = ''] = await ask(project, [question('Which name?')]);
    useKeys({ key: keys.key });
    const its = (await troubleIn(project, sources)).problems.find((one) => one.repair?.needs === 'words');
    expect(its?.repair?.id).toBe(`answer ${id}`);
    const name = `answer ${id}`;
    await expect(repair(project, sources, name)).rejects.toMatchObject({ code: 'damaged' });
    const words = `ghp_${'a1B2'.repeat(9)}`;
    await expect(repair(project, sources, name, { words })).rejects.toMatchObject({ code: 'secret' });
    const wrong = { words: 'the first', option: 'Maybe' };
    await expect(repair(project, sources, name, wrong)).rejects.toMatchObject({ code: 'damaged' });
    await repair(project, sources, name, { words: 'the first one please', option: 'Yes' });
    // The agent has answered nothing: the question still waits.
    expect(await rulingsOf(project)).toEqual([]);
    expect(await pendingOf(project)).toHaveLength(1);
    expect(await saidAtTerminal(project)).toEqual([
      { question: id, words: 'the first one please', option: 'Yes' },
    ]);
    await forgetSaid(project, [id]);
    expect(await saidAtTerminal(project)).toEqual([]);
  });
});

it('fills a field again after it was put right', async () => {
  const project = await start();
  await change(project, { themes: 'dark mostly' });
  await mend(project, sources);
  await fillIdentity(project, { themes: ['light', 'dark'] });
  expect((await identityOf(project)).values.themes).toEqual(['light', 'dark']);
});
