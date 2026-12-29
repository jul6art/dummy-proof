import { mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ask,
  doingOf,
  EngineError,
  gateOf,
  identityOf,
  isToWrite,
  note,
  noteStrays,
  noteTold,
  type Project,
  pendingOf,
  prove,
  type Question,
  readState,
  refusalToStop,
  requestWaiver,
  rulingsOf,
  toSign,
  turnOf,
  untold,
} from '@dummy-proof/engine';
import { answerWaiver, rule, signBox } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, file, folder, put, start, text } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';

const stage = { stage: 0 };
const question = (words: string): Question => ({
  text: words,
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'It is simpler',
});
const statusOf = async (project: Project, id: string) =>
  (await gateOf(project, stage)).boxes.find((one) => one.id === id)?.status;

describe('what the person answers', () => {
  it('is a ruling for each question, word for word, under an id that goes on', async () => {
    const project = await start();
    const [first = '', second = '', third = ''] = await ask(project, [
      question('Without an account?'),
      question('In two languages?'),
      question('On a phone?'),
    ]);
    const free = ' Only for the vets,\nand not "before" 8 <b>am</b>… ';
    const given = await rule(project, [
      { id: second, answer: 'No' },
      { id: first, answer: free },
    ]);
    expect(given).toMatchObject([
      { id: 'R-1', by: 'the person', question: second, text: 'In two languages?', answer: 'No' },
      { id: 'R-2', by: 'the person', question: first, text: 'Without an account?', answer: free },
    ]);
    expect(await rulingsOf(project)).toEqual(given);
    // What was not answered still waits.
    expect(await pendingOf(project)).toMatchObject([{ id: third }]);
    expect(await rule(project, [{ id: third, answer: 'Yes' }])).toMatchObject([{ id: 'R-3' }]);
    expect(await pendingOf(project)).toEqual([]);
  });

  it('is refused when nothing waits under that name, and then none of it is written', async () => {
    const project = await start();
    const [id = ''] = await ask(project, [question('Without an account?')]);
    const yes = { id, answer: 'Yes' };
    for (const [answers, code] of [
      [[yes, { id: 'q-1', answer: 'Yes' }], 'changed'],
      [[yes, yes], 'damaged'],
      [[{ id, answer: ' ' }], 'damaged'],
      [[{ id, answer: 'a'.repeat(4_001) }], 'damaged'],
      [[], 'damaged'],
    ] as const) {
      await expect(rule(project, [...answers])).rejects.toMatchObject({ code });
    }
    expect(await text(project, 'rulings.jsonl')).toBe('');
    await rule(project, [yes]);
    // Said twice, it is the same ruling. They can also change their mind.
    await rule(project, [yes]);
    expect(await rulingsOf(project)).toMatchObject([{ id: 'R-1', answer: 'Yes' }]);
    await rule(project, [{ id, answer: 'No' }]);
    expect(await rulingsOf(project)).toMatchObject([{ id: 'R-2', answer: 'No', replaces: 'R-1' }]);
  });

  it.each<[string, string, unknown]>([
    ['conversation', 'Français', 'fr'],
    ['conversation', ' francais ', 'fr'],
    ['conversation', 'pt-BR', 'pt-BR'],
    ['documentsLanguage', 'anglais', 'en'],
    ['codeLanguage', 'Deutsch', 'de'],
    ['interfaceLanguages', 'français et anglais', ['fr', 'en']],
    ['interfaceLanguages', 'French, English and Dutch', ['fr', 'en', 'nl']],
    ['interfaceLanguages', 'fr/en', ['fr', 'en']],
    ['interfaceLanguages', 'en, fr', ['en', 'fr']],
  ])('takes a language as the person writes it: %s, %s', async (field, answer, value) => {
    const project = await start();
    const [id = ''] = await ask(project, [
      { ...question('Which language?'), options: ['en', 'fr'], recommended: 'en', field } as Question,
    ]);
    expect(await rule(project, [{ id, answer }])).toMatchObject([{ answer }]);
    expect((await identityOf(project)).values).toMatchObject({ [field]: value });
  });

  it('keeps their words when they are no value of what was asked, and goes on', async () => {
    const project = await start();
    const asked = (field: string, options: string[]) =>
      ({ ...question(field), options, recommended: options[0], field }) as Question;
    const [packs = '', languages = '', drawn = ''] = await ask(project, [
      asked('packs', ['core', 'core, web']),
      asked('interfaceLanguages', ['en', 'fr']),
      { ...question('What is drawn?'), options: ['Nothing', 'logo'], recommended: 'logo', about: 'mockups' },
    ]);
    const words = 'I want a light site, made with my own framework';
    const none = async (field: string) => {
      if (field === 'packs') throw new EngineError('damaged', 'No pack here');
    };
    await rule(
      project,
      [
        { id: packs, answer: words },
        { id: languages, answer: 'all of them' },
        { id: drawn, answer: 'whatever you think that somebody who comes for the first time would need' },
      ],
      none,
    );
    const { values, missing } = await identityOf(project);
    expect(values.packs).toBeUndefined();
    expect(missing).toEqual(expect.arrayContaining(['packs', 'interfaceLanguages']));
    const said = await rulingsOf(project);
    expect(said[0]).toMatchObject({ id: 'R-1', answer: words, wordsFor: 'packs' });
    expect(said.map(({ wordsFor }) => wordsFor)).toEqual(['packs', 'interfaceLanguages', 'mockups']);
    expect(said.every(({ field, about }) => field === undefined && about === undefined)).toBe(true);
    expect(await pendingOf(project)).toEqual([]);
  });

  it('says which answer it cannot take, and records none of them', async () => {
    const project = await start();
    const [one = '', two = ''] = await ask(project, [
      question('Without an account?'),
      {
        ...question('Which languages?'),
        ...{ options: ['en', 'fr'], recommended: 'en', field: 'interfaceLanguages' },
      } as Question,
    ]);
    const answers = [
      { id: one, answer: 'Yes' },
      { id: two, answer: `ghp${'_'}${'a1B2'.repeat(9)}` },
    ];
    await expect(rule(project, answers)).rejects.toMatchObject({ code: 'secret', question: two });
    expect(await text(project, 'rulings.jsonl')).toBe('');
  });

  it('gives something to go on with to an agent that was stuck', async () => {
    const project = await start();
    for (let i = 0; i < 4; i++) await refusalToStop(project);
    expect((await readState(project)).blocked).toBeDefined();
    const [id = ''] = await ask(project, [question('Without an account?')]);
    await rule(project, [{ id, answer: 'Yes' }]);
    expect((await readState(project)).blocked).toBeUndefined();
    // It stops to be told, and then its boxes are asked for again.
    expect(await refusalToStop(project)).toBeUndefined();
    await noteTold(project, await untold(project));
    expect(await refusalToStop(project)).toContain('one');
  });

  it('is there whole or not at all, as the questions are, whenever somebody reads', async () => {
    const project = await start();
    const all = Array.from({ length: 20 }, (_, i) => question(`Is it number ${i}?`));
    /** How many of them there are, each time that it is read while it is written. */
    const during = async (count: () => Promise<number>, act: () => Promise<unknown>) => {
      const seen = new Set<number>();
      let isOver = false;
      const read = async () => {
        while (!isOver) seen.add(await count());
      };
      const readers = Array.from({ length: 6 }, read);
      await act();
      isOver = true;
      await Promise.all(readers);
      return [...seen].filter((one) => one > 0 && one < 20);
    };
    let ids: string[] = [];
    const asks = async () => {
      ids = await ask(project, all);
    };
    expect(await during(async () => (await pendingOf(project)).length, asks)).toEqual([]);
    const answers = () => ids.map((id) => ({ id, answer: 'Yes' }));
    expect(
      await during(
        async () => (await untold(project)).length,
        () => rule(project, answers()),
      ),
    ).toEqual([]);
  });

  it('is told once, the oldest first, with what they decided of a waiver', async () => {
    const project = await start();
    const [id = ''] = await ask(project, [question('Without an account?')]);
    const waived = await requestWaiver(project, stage, 'one', 'There is no brief');
    const kept = await requestWaiver(project, stage, 'two', 'There is no sheet');
    expect(await untold(project)).toEqual([]);
    await rule(project, [{ id, answer: 'Yes' }]);
    await answerWaiver(project, waived, { reason: 'Not here' });
    await answerWaiver(project, kept, {});
    const answers = await untold(project);
    expect(answers).toMatchObject([
      { id, ruling: { id: 'R-1', answer: 'Yes' } },
      { id: waived, waiver: { box: 'one', reason: 'Not here' } },
      { id: kept, waiver: { box: 'two' } },
    ]);
    expect(answers[2]).toEqual({ id: kept, waiver: { box: 'two' } });
    await noteTold(project, answers.slice(0, 1));
    expect((await untold(project)).map((one) => one.id)).toEqual([waived, kept]);
    await noteTold(project, answers);
    expect(await untold(project)).toEqual([]);
  });

  it('is told by what a session reads as it starts only once a turn goes on with it', async () => {
    const project = await start();
    const answered = async (words: string) => {
      const [id = ''] = await ask(project, [question(words)]);
      await rule(project, [{ id, answer: 'Yes' }]);
      return id;
    };
    const left = async () => (await untold(project)).map(({ id }) => id);
    const reads = (source: string, answers: string[]) => note(project, 'SessionStart', { source, answers });
    await note(project, 'start');
    await note(project, 'SessionStart', { source: 'startup' });
    await note(project, 'UserPromptSubmit');
    await note(project, 'Stop');
    // Made shorter between two turns, the conversation has them, and nothing has it begin.
    const id = await answered('Without an account?');
    await reads('compact', [id]);
    expect(await left()).toEqual([id]);
    // Another session has read nothing of what this one did, even when nothing could be said as it started.
    await note(project, 'start');
    await note(project, 'UserPromptSubmit');
    expect(await left()).toEqual([id]);
    // In the middle of a turn, it goes on with them.
    await reads('compact', [id]);
    expect(await left()).toEqual([]);
  });

  it.each([
    ['the agent waits for a message', ['Notification', { type: 'idle_prompt' }]],
    ['another conversation starts', ['SessionStart', { source: 'clear' }]],
  ] as const)('is told again after a turn that nothing ended, but that %s', async (_, [name, about]) => {
    const project = await start();
    await note(project, 'start');
    await note(project, 'UserPromptSubmit');
    await note(project, name, about);
    const [id = ''] = await ask(project, [question('Without an account?')]);
    await rule(project, [{ id, answer: 'Yes' }]);
    await noteTold(project, await untold(project));
    expect(await untold(project)).toEqual([]);
    await note(project, 'start');
    expect((await untold(project)).map((one) => one.id)).toEqual([id]);
  });

  it('is told again when the session ended before it took the message', async () => {
    const project = await start();
    const answered = async (words: string) => {
      const [id = ''] = await ask(project, [question(words)]);
      await rule(project, [{ id, answer: 'Yes' }]);
      return id;
    };
    const tell = async () => noteTold(project, await untold(project));
    const left = async () => (await untold(project)).map(({ id }) => id);
    const id = await answered('Without an account?');
    await tell();
    // Typed, and the app was closed at once: no turn began with it.
    await note(project, 'start');
    expect(await left()).toEqual([id]);
    await tell();
    await note(project, 'UserPromptSubmit');
    await note(project, 'start');
    expect(await left()).toEqual([]);
    // What the plugin says of the turn can be written before what the app says of the message.
    await answered('By phone?');
    await note(project, 'UserPromptSubmit');
    await tell();
    await note(project, 'start');
    expect(await left()).toEqual([]);
  });
});

describe('a waiver the agent asked for', () => {
  it('opens nothing until the person gives it, and says which gate, which box, when and why', async () => {
    const project = await start();
    const id = await requestWaiver(project, stage, 'one', 'There is no brief');
    expect(await statusOf(project, 'one')).toBe('empty');
    await answerWaiver(project, id, { reason: 'It is a small tool' });
    expect(await statusOf(project, 'one')).toBe('waived');
    expect(JSON.parse(await text(project, 'person.jsonl'))).toEqual({
      at: expect.stringMatching(/^\d{4}-.*Z$/),
      by: 'the person',
      act: 'waive',
      place: stage,
      box: 'one',
      reason: 'It is a small tool',
      request: id,
    });
    expect(await pendingOf(project)).toEqual([]);
    await expect(answerWaiver(project, id, { reason: 'Again' })).rejects.toMatchObject({ code: 'changed' });
  });

  it('leaves the box as it is when they do not give it, and asks no more', async () => {
    const project = await start();
    const id = await requestWaiver(project, stage, 'one', 'There is no brief');
    await answerWaiver(project, id, {});
    expect(await statusOf(project, 'one')).toBe('empty');
    expect((await gateOf(project, stage)).open).toBe(false);
    expect(await pendingOf(project)).toEqual([]);
    // The agent can ask again, for another reason.
    await requestWaiver(project, stage, 'one', 'It was removed');
    expect(await pendingOf(project)).toHaveLength(1);
  });

  it('is for the proof they had in front of them', async () => {
    const project = await start('repository', [box('one', { type: 'file', path: 'gone.md' }), box('two')]);
    const id = await requestWaiver(project, stage, 'one', 'There is no brief');
    const seen = (await prove(project, stage, 'one')).at;
    await new Promise((done) => setTimeout(done, 5));
    await prove(project, stage, 'one');
    for (const old of [seen, '']) {
      const given = answerWaiver(project, id, { reason: 'Fine', seen: old });
      await expect(given).rejects.toMatchObject({ code: 'changed' });
    }
    expect(await text(project, 'person.jsonl')).toBe('');
    const now = (await gateOf(project, stage)).boxes[0]?.last?.at ?? '';
    await answerWaiver(project, id, { reason: 'Fine', seen: now });
    expect(await statusOf(project, 'one')).toBe('waived');
  });

  it('can be for the files of a folder, and is told as one', async () => {
    const project = await repository({ one: { type: 'file', path: 'ready.md' } });
    await noteStrays(project);
    await mkdir(join(project.root, 'src'), { recursive: true });
    for (const name of ['a.ts', 'b.ts']) await writeFile(join(project.root, 'src', name), 'export {};\n');
    expect(await noteStrays(project)).toHaveLength(2);
    const id = await requestWaiver(project, stage, 'src', 'The generator needs them');
    await answerWaiver(project, id, { reason: 'Fine' });
    expect((await gateOf(project, stage)).strays).toEqual([]);
    expect(await untold(project)).toEqual([{ id, waiver: { file: 'src', reason: 'Fine' } }]);
    // Changed again, a file needs another request: the one before was answered.
    await writeFile(join(project.root, 'src/a.ts'), 'export default 1;\n');
    expect(await pendingOf(project)).toEqual([]);
  });

  it('is for the files the person was shown, as they were then, and not for what came after', async () => {
    const project = await repository({ one: { type: 'file', path: 'ready.md' } });
    await noteStrays(project);
    const change = async (name: string, content = 'export {};\n') => {
      await mkdir(join(project.root, 'src'), { recursive: true });
      await writeFile(join(project.root, 'src', name), content);
    };
    await change('a.ts');
    await change('b.ts');
    const id = await requestWaiver(project, stage, '.', 'The generator needs them');
    const shown = async () => {
      const [asked] = await pendingOf(project);
      return asked && 'waiver' in asked && 'file' in asked.waiver ? Object.keys(asked.waiver.files) : [];
    };
    expect(await shown()).toEqual(['src/a.ts', 'src/b.ts']);
    await change('b.ts', 'export default 1;\n');
    await change('c.ts');
    expect(await shown()).toEqual(['src/a.ts']);
    await answerWaiver(project, id, { reason: 'Fine' });
    expect((await gateOf(project, stage)).strays).toEqual(['src/b.ts', 'src/c.ts']);
    const lines = (await text(project, 'person.jsonl')).trim().split('\n');
    expect(lines.map((line) => JSON.parse(line))).toMatchObject([{ act: 'waive', file: 'src/a.ts' }]);
    // Nothing is left of what was asked: nobody can say yes to it any more.
    const other = await requestWaiver(project, stage, 'src/c.ts', 'It too');
    await change('c.ts', 'export default 2;\n');
    expect(await pendingOf(project)).toEqual([]);
    await expect(answerWaiver(project, other, { reason: 'Fine' })).rejects.toMatchObject({ code: 'changed' });
    for (let i = 0; i < 49; i++) await change(`more-${i}.ts`);
    await expect(requestWaiver(project, stage, '.', 'All of it')).rejects.toMatchObject({ code: 'damaged' });
  });
});

describe('the box of the rulings', () => {
  const written = box('rulings', { type: 'rulings', in: ['docs/specs.md', 'docs/adr'] });
  const write = async (project: Project, path: string, content: string) => {
    await mkdir(join(project.root, path, '..'), { recursive: true });
    await writeFile(join(project.root, path), content);
  };

  it('is ticked when each one is named in a document, and empties when another one comes', async () => {
    const project = await start('repository', [written]);
    expect(await prove(project, stage, 'rulings')).toMatchObject({ passed: true, rulings: [] });
    const answer = async (words: string) => {
      const [id = ''] = await ask(project, [question(words)]);
      await rule(project, [{ id, answer: 'Yes' }]);
    };
    await answer('Without an account?');
    await answer('In two languages?');
    const seen = async () => (await gateOf(project, stage)).boxes[0];
    expect(await seen()).toMatchObject({ status: 'empty', stale: true });
    const missing = { passed: false, reason: 'not-written-down' };
    expect(await prove(project, stage, 'rulings')).toMatchObject({ ...missing, rulings: ['R-1', 'R-2'] });
    // Another number, or a word that holds this one, is not its id.
    await write(project, 'docs/specs.md', 'No account (R-10, XR-1, R-11). Two languages (R-2).\n');
    expect(await prove(project, stage, 'rulings')).toMatchObject({ ...missing, rulings: ['R-1'] });
    await write(project, 'docs/adr/0001-accounts.md', 'No account: R-1.\n');
    expect(await prove(project, stage, 'rulings')).toMatchObject({ passed: true, rulings: ['R-1', 'R-2'] });
    expect(await seen()).toMatchObject({ status: 'ticked' });
    await write(project, 'docs/adr/0001-accounts.md', 'No account.\n');
    expect(await seen()).toMatchObject({ status: 'empty', stale: true });
  });

  it('asks nothing for the answers that were written in their place when they were given', async () => {
    const project = await start('repository', [written]);
    const about = (text: string, options: string[], more: object) => ({
      ...question(text),
      options,
      recommended: options[0] ?? '',
      ...more,
    });
    const ids = await ask(project, [
      about('Which license?', ['MIT', 'Apache-2.0'], { field: 'license' }),
      about('What do we draw?', ['logo, home page', 'home page'], { about: 'mockups' }),
      about('Which database?', ['SQLite', 'PostgreSQL'], { about: 'stack' }),
      question('Without an account?'),
    ]);
    const answers = ['MIT', 'logo, home page', 'SQLite', 'Yes'];
    const given = await rule(
      project,
      ids.map((id, i) => ({ id, answer: answers[i] ?? '' })),
    );
    // The sheet has the first one, and the list of what is drawn the second one.
    expect(given.map(isToWrite)).toEqual([false, false, true, true]);
    expect((await rulingsOf(project)).map(isToWrite)).toEqual([false, false, true, true]);
    expect(await prove(project, stage, 'rulings')).toMatchObject({ rulings: ['R-3', 'R-4'] });
    await write(project, 'docs/specs.md', 'SQLite (R-3), and no account (R-4).\n');
    expect(await prove(project, stage, 'rulings')).toMatchObject({ passed: true, rulings: ['R-3', 'R-4'] });
  });
});

describe('a link that leaves the project', () => {
  const written = box('rulings', { type: 'rulings', in: ['docs/specs.md', 'docs/adr', 'docs/shared'] });

  it('names no ruling, and leaves the gate to be read', async () => {
    const project = await start('repository', [written]);
    const out = await folder();
    await writeFile(join(out, 'far.md'), 'R-1\n');
    await symlink(join(out, 'far.md'), join(project.root, 'docs/adr/0001-far.md'));
    await symlink(out, join(project.root, 'docs/shared'));
    expect(await prove(project, stage, 'rulings')).toMatchObject({ passed: true, rulings: [] });
    const [id = ''] = await ask(project, [question('Without an account?')]);
    await rule(project, [{ id, answer: 'No' }]);
    await noteTold(project, await untold(project));
    expect((await gateOf(project, stage)).missing).toEqual(['rulings']);
    expect(await refusalToStop(project)).toContain('rulings');
    expect(await prove(project, stage, 'rulings')).toMatchObject({ passed: false, rulings: ['R-1'] });
    await writeFile(join(project.root, 'docs/adr/0002-near.md'), 'No account: R-1.\n');
    expect(await prove(project, stage, 'rulings')).toMatchObject({ passed: true });
  });

  it('takes its signature away from what the person looked at', async () => {
    const project = await start('repository', [box('seen', { type: 'signature', of: ['docs/adr'] })]);
    await writeFile(join(project.root, 'docs/adr/0001-near.md'), 'Near\n');
    expect(await pendingOf(project)).toHaveLength(1);
    await signBox(project, stage, 'seen', await toSign(project, stage, 'seen'));
    expect((await gateOf(project, stage)).open).toBe(true);
    await symlink(await folder(), join(project.root, 'docs/adr/0002-far.md'));
    expect(await gateOf(project, stage)).toMatchObject({ open: false, boxes: [{ stale: true }] });
    expect(await pendingOf(project)).toEqual([]);
  });

  it('is a change like the others, where git is told not to look', async () => {
    const project = await start('local');
    git(project, 'init', '-q');
    await noteStrays(project);
    await symlink(await folder(), join(project.root, 'docs/adr/0001-far.md'));
    expect((await gateOf(project, stage)).strays).toEqual(['docs/adr/0001-far.md']);
  });
});

describe('a project that was cloned', () => {
  it('tells its agent what the person answers here, and nothing of what was told elsewhere', async () => {
    const project = await start();
    const [id = '', next = ''] = await ask(project, [question('Without an account?'), question('In two?')]);
    const waived = await requestWaiver(project, stage, 'one', 'There is no brief');
    await rule(project, [{ id, answer: 'Yes' }]);
    await answerWaiver(project, waived, {});
    // Git leaves it out: it speaks of what happened on one machine.
    await rm(file(project, 'journal.jsonl'));
    expect(await untold(project)).toEqual([]);
    await new Promise((done) => setTimeout(done, 5));
    await rule(project, [{ id: next, answer: 'No' }]);
    expect(await untold(project)).toMatchObject([{ id: next, ruling: { id: 'R-2' } }]);
  });

  it('counts its rulings from a number that can be', async () => {
    const project = await start();
    const old = { at: '2026-01-09', by: 'the person', question: 'q-1', text: 'Which name?', answer: 'Beta' };
    await put(project, 'rulings.jsonl', `${JSON.stringify({ id: `R-${'9'.repeat(23)}`, ...old })}\n`);
    const [id = ''] = await ask(project, [question('Without an account?')]);
    expect(await rule(project, [{ id, answer: 'Yes' }])).toMatchObject([{ id: 'R-1' }]);
    expect(await untold(project)).toMatchObject([{ id }]);
  });
});

describe('the agent reads a message', () => {
  const after = async (...events: [string, object?][]) => {
    const project = await start();
    for (const [event, about] of events) await note(project, event, about);
    return doingOf(await turnOf(project)) === 'reading';
  };

  it('once its session is there, its turn is over, or it was interrupted', async () => {
    expect(await after(['start'], ['SessionStart', { source: 'startup' }])).toBe(true);
    expect(await after(['start'], ['UserPromptSubmit'], ['Stop'])).toBe(true);
    expect(await after(['start'], ['PermissionRequest'], ['Interrupt'])).toBe(true);
    // The service was not there: it says so, and waits.
    expect(await after(['start'], ['UserPromptSubmit'], ['StopFailure'])).toBe(true);
    expect(await after(['start'], ['UserPromptSubmit'], ['Notification', { type: 'idle_prompt' }])).toBe(
      true,
    );
    expect(await after(['start'], ['Stop'], ['SubagentStop'], ['server'])).toBe(true);
  });

  it('and not in the middle of a turn, where it can be asking for a permission', async () => {
    expect(await after()).toBe(false);
    expect(await after(['start'])).toBe(false);
    // The plugin of the session before.
    expect(await after(['start'], ['Stop'], ['start'])).toBe(false);
    expect(await after(['start'], ['Stop'], ['UserPromptSubmit'])).toBe(false);
    // One of its sub-agents asks, while it is itself at rest.
    expect(await after(['start'], ['Stop'], ['PermissionRequest'])).toBe(false);
    expect(
      await after(['start'], ['PermissionRequest'], ['Notification', { type: 'permission_prompt' }]),
    ).toBe(false);
    expect(await after(['start'], ['UserPromptSubmit'], ['SessionStart', { source: 'compact' }])).toBe(false);
    expect(await after(['start'], ['Stop'], ['SessionEnd'])).toBe(false);
  });
});

it('waits for the questions it can read, and for no others', async () => {
  const project = await start('repository', [box('asked', { type: 'questions' })]);
  const [id = ''] = await ask(project, [question('Without an account?')]);
  const line = JSON.parse(await text(project, 'questions.jsonl'));
  const as = (given: object) => ({ ...line, id: 'q-2', question: { ...line.question, ...given } });
  const waiver = { place: stage, box: 'one', why: 'Not here' };
  const wrong = [
    { id: 'q-2', at: line.at },
    { id: 'q-2', at: line.at, question: null },
    { id: 'q-2', at: line.at, waiver: null },
    { id: 'q-2', at: line.at, waiver: { ...waiver, place: null } },
    { id: 'q-2', at: line.at, waiver: { ...waiver, box: undefined, file: 'a.ts', files: null } },
    ...[{ text: 4 }, { options: null }, { options: [null] }, { points: 'x' }, { points: { ids: 4 } }].map(as),
  ];
  const lines = [...wrong, line].map((one) => `${JSON.stringify(one)}\n`).join('');
  await put(project, 'questions.jsonl', lines);
  expect((await pendingOf(project)).map((one) => 'id' in one && one.id)).toEqual([id]);
  await rule(project, [{ id, answer: 'Yes' }]);
  // Nothing is left that nobody could answer.
  expect(await prove(project, stage, 'asked')).toMatchObject({ passed: true });
});

it('keeps the answers it can read, and no others', async () => {
  const project = await start();
  const ruling = { id: 'R-7', at: '2026-01-09', by: 'the person', question: 'q-1', text: 'A?', answer: 'B' };
  const wrong = [{ ...ruling, id: 'R-x' }, { ...ruling, answer: 4 }, { question: 'q-2' }];
  await put(project, 'rulings.jsonl', [ruling, ...wrong].map((one) => `${JSON.stringify(one)}\n`).join(''));
  expect(await rulingsOf(project)).toEqual([ruling]);
  const [id = ''] = await ask(project, [question('Without an account?')]);
  expect(await rule(project, [{ id, answer: 'Yes' }])).toMatchObject([{ id: 'R-8' }]);
});
