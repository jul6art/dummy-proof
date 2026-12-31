import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ask,
  defectOf,
  noteFailed,
  type Project,
  type Question,
  saidAtTerminal,
  waitings,
} from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { parse, stringify } from 'yaml';
import { box, core, folder, play, pluginFolder, read, start, write } from './session.ts';

const packs = { DUMMY_PROOF_CORE: core, DUMMY_PROOF_PACKS: '/nowhere' };
const sheet = '.dummy-proof/project.yaml';
const question = {
  text: 'Which name?',
  options: ['Alpha', 'Beta'],
  recommended: 'Alpha',
  why: 'It is short',
};

/** What the app writes for the agent, in the language of its screen. */
async function places(tab: string, button: (name: string) => string): Promise<Record<string, string>> {
  const file = join(await folder(), 'places.json');
  const buttons = Object.fromEntries(waitings.map((one) => [one, button(one)]));
  await writeFile(file, JSON.stringify({ tab, buttons }));
  return { DUMMY_PROOF_PLACES: file };
}
const said = ({ root }: Project, line: object) =>
  appendFile(
    join(root, '.dummy-proof/person.jsonl'),
    `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`,
  );
const change = async ({ root }: Project, more: object) =>
  writeFile(join(root, sheet), stringify({ ...parse(await readFile(join(root, sheet), 'utf8')), ...more }));

describe('an agent whose person is stuck', () => {
  it('reads what stopped, puts it right by the list, and nothing else', async () => {
    const project = await start();
    await change(project, { packs: ['I want a small site', 'you may as well use it'] });
    await noteFailed(project, { act: 'answers', why: 'damaged', message: 'Not a pack', isKept: true });
    const [, first, refused, done, after] = await play(
      project.root,
      [
        { event: 'SessionStart', with: { source: 'startup' } },
        { call: 'trouble' },
        { call: 'repair', input: { repair: 'tick brief' } },
        { call: 'repair', input: { repair: 'empty packs' } },
        { call: 'trouble' },
      ],
      { env: packs },
    );
    expect(read(first).value).toMatchObject({
      theAppCouldNot: [{ act: 'answers', why: 'damaged', message: 'Not a pack', isKept: true }],
      problems: [{ repair: { id: 'empty packs' } }],
      project: { stage: 0, gate: { open: false } },
    });
    expect(read(refused).isError).toBe(true);
    expect(refused).toContain('empty packs');
    expect(read(done).isError).toBe(false);
    expect(read(after).value).toMatchObject({ problems: [] });
    expect(parse(await readFile(join(project.root, sheet), 'utf8'))).not.toHaveProperty('packs');
  });

  it('is told at the start of a session that the app could not do something', async () => {
    const project = await start();
    await noteFailed(project, { act: 'answers', why: 'busy', message: 'Somebody writes', isKept: true });
    const [words] = await play(project.root, [{ event: 'SessionStart', with: { source: 'startup' } }]);
    expect(words).toContain('What the app could not do: answers (busy). Look with the tool "trouble".');
  });

  it('gives the words of the person to the app, that alone answers with them', async () => {
    const project = await start();
    const [id = ''] = await ask(project, [question]);
    const input = { repair: `answer ${id}`, words: 'alpha of course', option: 'Alpha' };
    const [answered] = await play(project.root, [{ call: 'repair', input }], { env: packs });
    expect(read(answered).isError).toBe(false);
    expect(await saidAtTerminal(project)).toEqual([{ question: id, words: input.words, option: 'Alpha' }]);
    const state = await play(project.root, [{ call: 'state' }]);
    expect(read(state[0]).value).toMatchObject({ waitingForThePerson: [{ id }] });
  });
});

it('has the agent know which question a message of the terminal may answer', async () => {
  const project = await start();
  const typed = (prompt: string) => ({ event: 'UserPromptSubmit', with: { prompt } });
  const [nothing] = await play(project.root, [typed('Alpha')]);
  expect(nothing).not.toContain('may answer');
  const command: Question = {
    ...question,
    text: 'What runs the tests?',
    field: 'testCommand',
    options: ['npm test', 'npm run check'],
    recommended: 'npm test',
  };
  const later: Question = {
    ...question,
    text: 'Which colour?',
    options: ['Red', 'Blue'],
    recommended: 'Red',
  };
  const [id = '', other = ''] = await ask(project, [question, command, later]);
  const [heard, own, where] = await play(project.root, [
    typed('the first one'),
    // The app has recorded an answer, and says the question again. Nobody typed it: it answers none of the others either.
    typed('Which name? Alpha'),
    typed('/dummy-proof:where'),
  ]);
  expect(heard).toContain(`- ${id}: Which name? (Alpha · Beta; no answer yet)`);
  // A command is never agreed to in a sentence.
  expect(heard).not.toContain(other);
  expect(own).not.toContain('may answer');
  expect(where).not.toContain('may answer');
});

describe('what the person has in front of them', () => {
  it.each([
    ['en', 'Session', 'Sign and move to the next stage'],
    ['fr', 'Session', "Signer et passer à l'étape suivante"],
  ])('is named in the words of their screen: %s', async (_language, tab, stage) => {
    const project = await start(box('one', { type: 'file', path: 'ready.md' }));
    await write(project, 'ready.md');
    await said(project, { by: 'the person', act: 'pace', waits: true });
    const env = await places(tab, (name) => (name === 'stage' ? stage : `The button ${name}`));
    const [, before, words, ready] = await play(
      project.root,
      [
        { call: 'prove', input: { box: 'one' } },
        { call: 'ask', input: { questions: [question] } },
        { event: 'SessionStart', with: { source: 'startup' } },
        { call: 'state' },
      ],
      { env },
    );
    expect(before).toBeDefined();
    const name = `${JSON.stringify(stage).slice(1, -1)}`;
    expect(words).toContain(`their signature of the stage 0, that is ready`);
    expect(words).toContain(name);
    expect(read(ready).value).toMatchObject({
      waitingForThePerson: [
        { stageToSign: 0, isReady: true, onTheirScreen: { tab, button: stage } },
        { question: { text: 'Which name?' }, onTheirScreen: { tab, button: 'The button question' } },
      ],
    });
  });

  it('is not made up when there is no app', async () => {
    const project = await start();
    await ask(project, [question]);
    const [state] = await play(project.root, [{ call: 'state' }]);
    expect(state).not.toContain('onTheirScreen');
  });
});

describe('a defect of the app', () => {
  it('is written without the project, and sent nowhere', async () => {
    const project = await start();
    const input = {
      title: 'A button does nothing',
      area: 'Questions and quick buttons',
      happened: `Nothing is recorded in ${project.root}`,
      expected: 'It is recorded',
      steps: 'Answer a question',
    };
    const [told, early] = await play(
      project.root,
      [
        { call: 'defect_report', input },
        {
          call: 'correction_ready',
          input: { title: 'Keep it', about: 'It was cut', proof: '1 red, 412 green', branch: 'fix/it' },
        },
      ],
      { env: await places('Session', (name) => `The button ${name}`) },
    );
    expect(read(told).value).toMatchObject({
      sent: false,
      takenOut: 1,
      onTheirScreen: { button: 'The button defect' },
    });
    expect(told).not.toContain(project.root);
    expect((await defectOf(project))?.happened).toBe('Nothing is recorded in <project>');
    // The person has chosen no folder.
    expect(read(early).isError).toBe(true);
  });
});

it('leads somebody who is stuck in three points, and never around a gate', async () => {
  const text = await readFile(join(pluginFolder, 'skills/stuck/SKILL.md'), 'utf8');
  for (const words of [
    '`trouble`',
    '`repair`',
    '`defect_report`',
    '`correction_ready`',
    '**What stopped**',
    '**What gets it going again**',
    '**A way around**',
    'lets no gate go',
    'You never send it',
    'never write in `.dummy-proof/`',
  ])
    expect(text).toContain(words);
});
