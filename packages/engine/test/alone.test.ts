import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  type BoxTemplate,
  closedIn,
  createProject,
  decidedWithout,
  gateOf,
  identityOf,
  isFree,
  noteTold,
  type Project,
  pendingOf,
  prove,
  type Question,
  readPack,
  readState,
  requestWaiver,
  rulingsOf,
  untold,
  useKeys,
  whereOf,
} from '@dummy-proof/engine';
import {
  isToPass,
  keepBrief,
  passStage,
  proveAgain,
  rule,
  setPace,
  sign,
  signLate,
  startPace,
  type Taken,
  takeNext,
  wantInstead,
} from '@dummy-proof/engine/person';
import { describe, expect, it, onTestFinished } from 'vitest';
import { installation } from './helpers/keys.ts';
import { box, folder, start, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

const sources = {
  core: fileURLToPath(new URL('../../pack-core', import.meta.url)),
  packs: '/nowhere',
};
const { stages } = await readPack(sources.core);
const kickoff = { stage: 0 };
const planning = { stage: 1 };

let keys: ReturnType<typeof installation>;
/** The app is there: what it writes is signed, and what a program writes is not. */
function watched(): void {
  keys = installation();
  useKeys(keys);
  onTestFinished(() => useKeys(undefined));
}
/** What the agent does from its own process, that signs nothing. */
async function asAgent<T>(act: () => Promise<T>): Promise<T> {
  useKeys({ key: keys.key });
  return act().finally(() => useKeys(keys));
}

const question = (text: string, more: Partial<Question> = {}): Question => ({
  text,
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'It is what the brief says',
  ...more,
});
const ofField = (field: string, options: string[], recommended = options[0]) =>
  question(field, { field, options, recommended } as Partial<Question>);

/** What the agent asks at a kickoff. */
const kickoffQuestions = [
  ofField('purpose', ['learn', 'internal']),
  ofField('license', ['MIT', 'all-rights-reserved']),
  ofField('visibility', ['public', 'private']),
  ofField('conversation', ['fr', 'en']),
  ofField('documentsLanguage', ['fr', 'en']),
  ofField('codeLanguage', ['en', 'fr']),
  ofField('interfaceLanguages', ['fr', 'en']),
  ofField('push', ['each-batch', 'never']),
];

/** A project of one sentence, that nobody waits for. */
async function begun(): Promise<Project> {
  const project = await createProject(await folder(), {
    documents: 'repository',
    checklist: stages[0] as BoxTemplate[],
  });
  await keepBrief(project, [{ from: 'Typed', text: 'A tool for clinics' }]);
  await startPace(project);
  return project;
}

async function takeAll(project: Project): Promise<Taken[]> {
  const all: Taken[] = [];
  for (let one = await takeNext(project, sources); one; one = await takeNext(project, sources)) {
    all.push(one);
    if (all.length > 20) throw new Error(`It never ends: ${all.join(', ')}`);
  }
  return all;
}

const write = async (project: Project, path: string, words: string) => {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
};
const linesOf = async (project: Project) =>
  (await text(project, 'person.jsonl'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);

describe('a project that nobody waits for', () => {
  it('goes through its kickoff when nobody answers, and says that nobody did', async () => {
    watched();
    const project = await begun();
    await ask(project, kickoffQuestions);
    expect(await takeAll(project)).toEqual(['answers', 'usual', 'kit']);

    // What the agent recommends, but for what gives the work away, or has it leave this computer.
    const { values, missing } = await identityOf(project);
    expect(missing).toEqual([]);
    expect(values).toMatchObject({
      purpose: 'learn',
      conversation: 'fr',
      license: 'all-rights-reserved',
      visibility: 'private',
      push: 'on-request',
    });
    expect(execFileSync('git', ['ls-files'], { cwd: project.root, encoding: 'utf8' })).toContain('LICENSE');

    const { boxes } = await gateOf(project, kickoff);
    await asAgent(async () => {
      for (const { id } of boxes) await prove(project, kickoff, id);
    });
    expect(await gateOf(project, kickoff)).toMatchObject({ open: true, missing: [] });
    await proveAgain(project, kickoff);
    expect(await isToPass(project)).toBe(true);
    await passStage(project, stages[1] as BoxTemplate[]);
    expect(await readState(project)).toMatchObject({ stage: 1, status: 'open' });
    expect(await closedIn(project)).toMatchObject([{ stage: 0, isSigned: false }]);
    // The gate that comes next does not take it for something that was done elsewhere.
    expect((await gateOf(project, planning)).moved).toBeUndefined();

    // All of it is in one list, with the question it answers.
    const without = await decidedWithout(project);
    expect(without.filter((one) => 'answer' in one).length).toBe(kickoffQuestions.length);
    expect(without.filter((one) => 'kit' in one)).toMatchObject([{ stage: 0 }]);
    expect(without.at(-1)).toMatchObject({ stage: 0, passed: {} });

    // Nothing is said in the name of the person.
    const lines = [...(await linesOf(project)), ...(await rulingsOf(project))];
    expect(lines.filter(({ by }) => by !== 'the app')).toMatchObject([]);
    expect(lines.some((line) => 'act' in line && line.act === 'sign')).toBe(false);
  });

  it('waits for the person as before when they want it, or when nobody has said anything', async () => {
    watched();
    const project = await start('repository', [
      box('one'),
      box('read', { type: 'signature', of: ['ready.md'] }),
    ]);
    await prove(project, kickoff, 'one');
    expect(await isFree(project.root)).toBe(false);
    expect((await gateOf(project, kickoff)).missing).toEqual(['read']);
    await ask(project, [question('Without an account?')]);
    expect(await takeAll(project)).toEqual([]);
    expect((await pendingOf(project)).length).toBe(2);

    await startPace(project);
    expect((await gateOf(project, kickoff)).missing).toEqual([]);
    await setPace(project, true);
    // Chosen by the person, it is not started again by the app.
    expect(await startPace(project)).toBe(false);
    expect((await gateOf(project, kickoff)).missing).toEqual(['read']);
    await expect(passStage(project, [box('next')])).rejects.toMatchObject({ code: 'closed' });
  });

  it('is not freed by a program that writes it', async () => {
    watched();
    const project = await start();
    const line = { at: new Date().toISOString(), by: 'the app', act: 'pace', waits: false };
    await writeFile(join(project.root, '.dummy-proof/person.jsonl'), `${JSON.stringify(line)}\n`, {
      flag: 'a',
    });
    expect(await isFree(project.root)).toBe(false);
  });

  it('is stopped by what is not proven, and by a file that is not of the stage', async () => {
    watched();
    const project = await start('repository', [
      box('one'),
      box('read', { type: 'signature', of: ['ready.md'] }),
    ]);
    git(project, 'init', '-q');
    await startPace(project);
    expect(await gateOf(project, kickoff)).toMatchObject({ open: false, missing: ['one'] });
    await expect(passStage(project, [box('next')])).rejects.toMatchObject({ code: 'closed' });
    await asAgent(() => prove(project, kickoff, 'one'));
    // The app has not looked by itself.
    await expect(passStage(project, [box('next')])).rejects.toMatchObject({ code: 'unproven' });
    await requestWaiver(project, kickoff, 'one', 'It blocks').catch(() => {});
    await proveAgain(project, kickoff);
    await passStage(project, [box('next')]);
    expect((await readState(project)).stage).toBe(1);
  });

  it('asks nothing to be signed that is not written yet', async () => {
    watched();
    const project = await start('repository', [box('read', { type: 'signature', of: ['docs/specs.md'] })]);
    await startPace(project);
    expect((await gateOf(project, kickoff)).missing).toEqual(['read']);
    await write(project, 'docs/specs.md', '# Clinic\n');
    const { boxes, open } = await gateOf(project, kickoff);
    expect(open).toBe(true);
    // It says that nobody signed, and never that somebody did.
    expect(boxes).toMatchObject([{ id: 'read', status: 'empty', unsigned: true }]);
    expect(await pendingOf(project)).toEqual([]);
  });

  it('says of a box that is for them to answer that the project goes on, and stops nothing for it', async () => {
    watched();
    const project = await start('repository', [box('asked', { type: 'questions' }), box('ready')]);
    await ask(project, [question('Which name?')]);
    await prove(project, kickoff, 'asked');
    const seen = async () => (await gateOf(project, kickoff)).boxes.map(({ goesOn }) => goesOn === true);
    expect(await seen()).toEqual([false, false]);
    await startPace(project);
    expect(await seen()).toEqual([true, false]);
  });

  it('waits for what only a person does out of this computer', async () => {
    watched();
    const project = await start('repository', [
      box('server', { type: 'step', is: 'files' }),
      box('deployment', { type: 'step', is: 'deployment' }),
    ]);
    await startPace(project);
    expect((await gateOf(project, kickoff)).missing).toEqual(['server', 'deployment']);
  });

  it('never agrees to a command for the person', async () => {
    watched();
    const project = await start();
    await startPace(project);
    await ask(project, [ofField('testCommand', ['npm test', 'npx vitest'])]);
    expect(await takeAll(project)).toEqual(['answers']);
    expect((await identityOf(project)).values.testCommand).toEqual(['npm', 'test']);
    const all = await text(project, 'person.jsonl');
    expect(all).not.toContain('agree');
  });

  it('does not let go what was found, because the agent would', async () => {
    watched();
    const project = await start();
    await startPace(project);
    const line = {
      id: 'q-1',
      at: new Date().toISOString(),
      question: question('Leave it?', {
        options: ['Leave it', 'Correct it'],
        recommended: 'Leave it',
        points: { batch: 'pins', ids: ['P-1'], leave: 'Leave it' },
      }),
    };
    await writeFile(join(project.root, '.dummy-proof/questions.jsonl'), `${JSON.stringify(line)}\n`);
    await takeAll(project);
    expect(await rulingsOf(project)).toMatchObject([{ answer: 'Correct it' }]);
  });
});

describe('what the person says later', () => {
  async function asked(): Promise<{ project: Project; id: string }> {
    watched();
    const project = await start();
    await startPace(project);
    const [id = ''] = await ask(project, [question('Without an account?')]);
    await takeNext(project, sources);
    await noteTold(project, await untold(project));
    return { project, id };
  }

  it('is told to the agent first as nobody said it', async () => {
    watched();
    const project = await start();
    await startPace(project);
    const [id = ''] = await ask(project, [question('Without an account?')]);
    await takeNext(project, sources);
    expect(await untold(project)).toMatchObject([
      { id, isTaken: true, ruling: { id: 'R-1', by: 'the app' } },
    ]);
    expect(await pendingOf(project)).toEqual([]);
  });

  it('is theirs under the same name when they say the same', async () => {
    const { project, id } = await asked();
    await rule(project, [{ id, answer: 'Yes' }]);
    expect(await rulingsOf(project)).toMatchObject([{ id: 'R-1', by: 'the person', answer: 'Yes' }]);
    // The agent works with it already.
    expect(await untold(project)).toEqual([]);
  });

  it('takes the place of what was taken when they say something else', async () => {
    const { project, id } = await asked();
    await rule(project, [{ id, answer: 'No, with an address' }]);
    expect(await rulingsOf(project)).toMatchObject([
      { id: 'R-2', by: 'the person', answer: 'No, with an address', replaces: 'R-1' },
    ]);
    const news = await untold(project);
    expect(news).toMatchObject([{ ruling: { id: 'R-2', replaces: 'R-1' } }]);
    await noteTold(project, news);
    expect(await untold(project)).toEqual([]);
    // Once more: only the last word counts.
    await rule(project, [{ id, answer: 'Yes' }]);
    expect(await rulingsOf(project)).toMatchObject([{ id: 'R-3', answer: 'Yes', replaces: 'R-2' }]);
    expect(await untold(project)).toMatchObject([{ ruling: { id: 'R-3' } }]);
  });

  it('is never taken over by the app', async () => {
    const { project, id } = await asked();
    await rule(project, [{ id, answer: 'No' }]);
    expect(await takeNext(project, sources)).toBeUndefined();
    expect(await rulingsOf(project)).toMatchObject([{ answer: 'No', by: 'the person' }]);
  });

  it('can be said in their own words, for the agent to do it again', async () => {
    const { project, id } = await asked();
    const [one] = await decidedWithout(project);
    expect(one).toMatchObject({ id, stage: 0, answer: { ruling: { answer: 'Yes' } } });
    const about = 'Without an\naccount?';
    await expect(wantInstead(project, { id, about, words: ' ' })).rejects.toMatchObject({ code: 'damaged' });
    const key = `sk-${'a'.repeat(30)}`;
    await expect(wantInstead(project, { id, about, words: key })).rejects.toMatchObject({ code: 'secret' });
    await expect(wantInstead(project, { id: 'other', about, words: 'No' })).rejects.toMatchObject({
      code: 'changed',
    });
    await wantInstead(project, { id, about, words: 'An address is enough' });
    const news = await untold(project);
    expect(news).toMatchObject([
      { instead: { about: 'Without an account?', words: 'An address is enough' } },
    ]);
    await noteTold(project, news);
    expect(await untold(project)).toEqual([]);
    expect(await decidedWithout(project)).toMatchObject([{ id, instead: 'An address is enough' }]);
  });

  it('signs a stage that went on without them, as they read it', async () => {
    watched();
    const project = await start('repository', [
      box('one'),
      box('read', { type: 'signature', of: ['ready.md'] }),
    ]);
    await startPace(project);
    await prove(project, kickoff, 'one');
    await proveAgain(project, kickoff);
    await expect(signLate(project, 0, '')).rejects.toMatchObject({ code: 'not-at-work' });
    await passStage(project, [box('next')]);
    const { print } = await gateOf(project, kickoff);
    await expect(signLate(project, 0, 'another')).rejects.toMatchObject({ code: 'changed' });
    await signLate(project, 0, print);
    expect(await closedIn(project)).toMatchObject([{ stage: 0, isSigned: true }]);
    expect(await decidedWithout(project)).toEqual([]);
    // Wanted again, their signature is still asked at the stage at work.
    await setPace(project, true);
    expect((await gateOf(project, planning)).moved).toBeUndefined();
    await prove(project, planning, 'next');
    await proveAgain(project, planning);
    await sign(project, (await gateOf(project, planning)).print);
    expect((await readState(project)).status).toBe('signed');
  });
});

it('ends when nothing misses but a name', async () => {
  watched();
  const signed = box('read', { type: 'signature', of: ['ready.md'] });
  const project = await start('repository', [box('one'), signed]);
  await startPace(project);
  for (let stage = 0; stage < 7; stage++) {
    expect(await whereOf(project)).toMatchObject({ stage, isToSign: false });
    await prove(project, { stage }, 'one');
    await proveAgain(project, { stage });
    await passStage(project, [box('one'), signed]);
  }
  expect(await isToPass(project)).toBe(false);
  await prove(project, { stage: 7 }, 'one');
  await proveAgain(project, { stage: 7 });
  expect(await isToPass(project)).toBe(true);
  await passStage(project);
  expect((await whereOf(project)).status).toBe('done');
  expect(await isToPass(project)).toBe(false);
  expect((await closedIn(project)).map(({ isSigned }) => isSigned)).toEqual(Array(8).fill(false));
});
