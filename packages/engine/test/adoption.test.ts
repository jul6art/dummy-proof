import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  adoptionOf,
  ask,
  askForThere,
  type BoxTemplate,
  codeIn,
  createProject,
  gateOf,
  licenseThere,
  mockupsOf,
  noteTold,
  type Project,
  packsOf,
  pendingOf,
  prove,
  readPack,
  readState,
  refusalToStop,
  refusalToWrite,
  startBatch,
  thereLeft,
  untold,
} from '@dummy-proof/engine';
import {
  chooseMockups,
  deliveryOf,
  fillIdentity,
  goOn,
  keepImages,
  makeDelivery,
  NotTaken,
  type Page,
  pageOf,
  rule,
  type Take,
  takeThere,
  waive,
} from '@dummy-proof/engine/person';
import { describe, expect, it, vi } from 'vitest';
import { at, boxes, developed, next, write } from './helpers/developed.ts';
import { box, file, folder, put, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const files = {
  'README.md': '# Clinic\n',
  LICENSE:
    'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy of this software, to deal in it without restriction, including the rights to use, copy, modify, merge, publish, distribute, sublicense\n',
  '.gitignore': 'dist\n',
  'docs/notes.md': 'Notes\n',
};

/** A folder with these files in a commit. */
async function committed(its: Record<string, string>): Promise<string> {
  const root = await folder();
  for (const [path, words] of Object.entries(its)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), words);
  }
  git({ root } as Project, 'init', '-q');
  if (Object.keys(its).length > 0) {
    git({ root } as Project, 'add', '-A');
    git({ root } as Project, 'commit', '-qm', 'Before');
  }
  return root;
}
const headOf = (project: Pick<Project, 'root'>) => git(project as Project, 'rev-parse', 'HEAD').trim();

describe('a folder that has code already', () => {
  it('is known by its last commit, and one that has only what a new one has is not', async () => {
    expect(await codeIn(await folder())).toBeUndefined();
    expect(await codeIn(await committed({}))).toBeUndefined();
    expect(await codeIn(await committed(files))).toBeUndefined();
    const root = await committed({ ...files, 'src/app.js': 'app\n', 'package.json': '{}\n' });
    // Not committed, nobody can say that it was there before.
    await writeFile(join(root, 'late.js'), 'late\n');
    expect(await codeIn(root)).toEqual({ commit: headOf({ root }), files: ['package.json', 'src/app.js'] });
  });

  it('is taken on by the person, and its first gate is the one of any project', async () => {
    const root = await committed({ ...files, 'src/app.js': 'app\n' });
    const project = await createProject(root, {
      documents: 'repository',
      checklist: [box('one')],
      adopts: true,
    });
    expect(await adoptionOf(project)).toMatchObject({ commit: headOf(project), files: 1 });
    expect((await readState(project)).stage).toBe(0);
    expect((await gateOf(project, { stage: 0 })).boxes).toMatchObject([{ id: 'one', status: 'empty' }]);
    // Their word: the agent does not write it, nor take it back.
    expect(await refusalToWrite(project, '.dummy-proof/person.jsonl')).toBeDefined();
    expect(await readFile(join(root, 'src/app.js'), 'utf8')).toBe('app\n');
  });

  it('cannot be taken on when it has none, and nothing is left there', async () => {
    const root = await committed(files);
    const checklist = [box('one')];
    await expect(
      createProject(root, { documents: 'repository', checklist, adopts: true }),
    ).rejects.toMatchObject({
      code: 'unknown',
    });
    const project = await createProject(root, { documents: 'repository', checklist });
    expect(await adoptionOf(project)).toBeUndefined();
  });

  it('has a license to confirm, by its text', async () => {
    const said = async (LICENSE?: string) =>
      licenseThere(await committed({ 'a.js': 'a\n', ...(LICENSE ? { LICENSE } : {}) }));
    expect(await said()).toBeUndefined();
    expect(await said(files.LICENSE)).toBe('MIT');
    expect(await said('Do what you want\n')).toBe('own');
    for (const name of ['MIT', 'Apache-2.0', 'GPL-3.0', 'AGPL-3.0', 'MPL-2.0'])
      expect(await said(await readFile(join(core, `licenses/${name}.txt`), 'utf8'))).toBe(name);
  });

  it('goes through the eight stages, with no box less', async () => {
    const root = await committed({ ...files, 'src/app.js': 'app\n' });
    const options = { documents: 'repository' as const, checklist: [box('one')] };
    const [taken, usual] = [
      await packsOf(await createProject(root, { ...options, adopts: true }), { core, packs: '' }),
      await packsOf(await createProject(await committed({}), options), { core, packs: '' }),
    ];
    const ids = (stages: BoxTemplate[][]) => stages.map((its) => its.map(({ id }) => id));
    expect(taken.stages).toHaveLength(8);
    expect(ids(taken.stages)).toEqual(ids(usual.stages));
    expect(taken.stages.every((its) => its.length > 0)).toBe(true);
    const changed = taken.stages.flatMap((its, i) =>
      its.filter(({ label }, j) => JSON.stringify(label) !== JSON.stringify(usual.stages[i]?.[j]?.label)),
    );
    expect(changed.map(({ id }) => id)).toEqual(['stack', 'proposals']);
    // It asks for the same proof: only its words are other ones.
    expect(taken.stages.map((its) => its.map(({ expects }) => expects))).toEqual(
      usual.stages.map((its) => its.map(({ expects }) => expects)),
    );
  });
});

/** The gate of a batch as the pack has it: its first box is another one in the foundation of a project with code. */
const [red, ...others] = boxes;
const checklist: BoxTemplate[] = [
  {
    ...(red as BoxTemplate),
    adopted: {
      label: 'It describes what is there',
      expects: { type: 'acceptance', holds: 'there', installs: ['*.json'] },
    },
  },
  ...others,
];
const place = { batch: 'base' };

/** A project at its development, that was taken on with the code of its foundation. */
async function adopted(files: Record<string, string> = {}): Promise<Project> {
  const project = await developed();
  for (const [path, words] of Object.entries(files)) await write(project, path, words);
  await write(project, 'src/base.js', 'base\n');
  await write(project, 'src/old.js', 'old\n');
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'Before');
  const code = await codeIn(project.root);
  const line = {
    at: '2027-01-04T09:00:00.000Z',
    by: 'the person',
    act: 'adopt',
    ...code,
    files: code?.files.length,
  };
  await put(project, 'person.jsonl', `${await text(project, 'person.jsonl')}${JSON.stringify(line)}\n`);
  return project;
}

describe('the foundation of a project that had code', () => {
  it('describes that code, with tests that are green at once, and changes none of it', async () => {
    const project = await adopted();
    await startBatch(project, 'base', checklist);
    const first = async () => (await gateOf(project, place)).boxes[0];
    expect(await first()).toMatchObject({ label: 'It describes what is there', expects: { holds: 'there' } });
    expect(await prove(project, place, 'red')).toMatchObject({ passed: true, batches: ['base'] });
    for (const path of ['src/base.js', 'src/new.js'])
      expect(await refusalToWrite(project, path)).toContain('it changes none of it');
    for (const path of ['tests/acceptance/base/more.js', 'package.json'])
      expect(await refusalToWrite(project, path)).toBeUndefined();
    await write(project, 'src/base.js', 'base, better\n');
    expect(await first()).toMatchObject({ status: 'empty' });
    expect(await prove(project, place, 'red')).toMatchObject({
      passed: false,
      reason: 'code-changed',
      files: ['src/base.js'],
    });
    await write(project, 'src/base.js', 'base\n');
    for (const id of ['red', 'green', 'suite'])
      expect(await prove(project, place, id)).toMatchObject({ passed: true });
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'feat: the batch base', '--allow-empty');
    expect(await prove(project, place, 'commit')).toMatchObject({ passed: true });
    expect(await goOn(project, next)).toMatchObject({ finished: 'base' });
    // The one that follows waits for its red tests, like any other.
    await startBatch(project, 'slots', checklist);
    expect((await gateOf(project, { batch: 'slots' })).boxes[0]).toMatchObject({ expects: { holds: 'red' } });
    expect(await refusalToWrite(project, 'src/slots.js')).toContain('were not seen red yet');
  });

  it('changes none of its settings nor of what it installs either: only what is new around it can be written', async () => {
    const project = await adopted({
      'package.json': '{ "dependencies": { "a": "1.0.0" } }',
      'config/services.yaml': 'payments: stripe\n',
      'src/.flags.js': 'export const isNew = false;\n',
      '.gitignore': 'node_modules/\n',
    });
    const around = ['{,**/}*.{json,yaml}', '{,**/}.*'];
    const [first, ...rest] = checklist;
    const its: BoxTemplate = {
      ...(first as BoxTemplate),
      adopted: { label: 'There', expects: { type: 'acceptance', holds: 'there', installs: around } },
    };
    await startBatch(project, 'base', [its, ...rest]);
    const there = ['config/services.yaml', 'package.json', 'src/.flags.js'];
    for (const path of there)
      expect(await refusalToWrite(project, path), path).toContain('ask the person to waive the box "red"');
    // What the tests need, and that was not there. And git is told what it leaves out.
    for (const path of ['junit.json', 'config/test.yaml', '.gitignore']) {
      expect(await refusalToWrite(project, path), path).toBeUndefined();
      await write(project, path, 'more\n');
    }
    expect(await prove(project, place, 'red')).toMatchObject({ passed: true });
    for (const path of there) await write(project, path, 'changed\n');
    expect(await prove(project, place, 'red')).toMatchObject({
      passed: false,
      reason: 'code-changed',
      files: there,
    });
    await waive(project, place, 'red', 'The tests need a runner');
    expect(await refusalToWrite(project, 'package.json')).toBeUndefined();
  });

  it('has everything of before when the commit of the adoption is gone', async () => {
    const project = await adopted({ 'package.json': '{}' });
    const words = await text(project, 'person.jsonl');
    await put(project, 'person.jsonl', words.replace(/"commit":"\w{8}/, '"commit":"00000000'));
    await startBatch(project, 'base', checklist);
    expect(await refusalToWrite(project, 'package.json')).toContain('to waive the box');
  });

  it('is not over without a test', async () => {
    const project = await adopted();
    await startBatch(project, 'base', checklist);
    await write(
      project,
      'run-tests.mjs',
      `import { writeFileSync } from 'node:fs';\nwriteFileSync('report.xml', '<testsuite name="all"></testsuite>');\n`,
    );
    expect(await prove(project, place, 'suite')).toMatchObject({ passed: false, reason: 'no-test' });
    expect(await prove(project, place, 'green')).toMatchObject({ passed: false, reason: 'not-seen' });
    expect((await gateOf(project, place)).open).toBe(false);
    await rm(join(project.root, 'tests/acceptance/base'), { recursive: true });
    expect(await prove(project, place, 'red')).toMatchObject({ passed: false, reason: 'no-acceptance-test' });
  });

  it('is the one of any project when there was no code before', async () => {
    const project = await developed();
    await startBatch(project, 'base', checklist);
    expect((await gateOf(project, place)).boxes[0]).toMatchObject({ expects: { holds: 'red' } });
  });
});

describe('the delivery record of a project that had code', () => {
  const made = { at: '2027-02-01T09:00:00.000Z', product: '1.2.3', packs: [], brief: false };

  it('says what was there before, and what nobody has touched since', async () => {
    const project = await adopted();
    await write(project, 'src/base.js', 'base, better\n');
    const { before, batches } = await deliveryOf(project, made);
    expect(before).toMatchObject({ files: 9, untouched: 8 });
    expect(batches.map(({ isBefore }) => isBefore)).toEqual([true, undefined, undefined, undefined]);
    const lost = (await text(project, 'person.jsonl')).replace(
      /"commit":"\w+"/,
      `"commit":"${'0'.repeat(40)}"`,
    );
    await put(project, 'person.jsonl', lost);
    expect((await deliveryOf(project, made)).before).not.toHaveProperty('untouched');
    const fromAnIdea = await deliveryOf(await developed(), made);
    expect(fromAnIdea.before).toBeUndefined();
    expect(fromAnIdea.batches.every((batch) => !('isBefore' in batch))).toBe(true);
  });

  it('counts a file that has another name for one that has changed', async () => {
    const project = await adopted();
    git(project, 'mv', 'src/old.js', 'src/older.js');
    expect((await deliveryOf(project, made)).before).toMatchObject({ files: 9, untouched: 8 });
    git(project, 'commit', '-qm', 'Another name');
    expect((await deliveryOf(project, made)).before).toMatchObject({ files: 9, untouched: 8 });
  });

  it.each([
    [
      'en',
      'had 9 files of code when it was taken on',
      '9 of them have not changed since',
      'its tests came after',
    ],
    [
      'fr',
      'avait 9 fichiers de code quand il a été adopté',
      "9 d'entre eux n'ont pas changé",
      'ses tests sont venus après',
    ],
  ])(
    'is said beside what was waived, in the language of the documents: %s',
    async (language, what, untouched, batch) => {
      const project = await adopted();
      await fillIdentity(project, { documentsLanguage: language, name: 'Clinic' });
      await at(project, 5);
      await put(
        project,
        'stages/5.yaml',
        (await text(project, 'stages/4.yaml')).replace('stage: 4', 'stage: 5'),
      );
      git(project, 'add', '-A');
      git(project, 'commit', '-qm', 'The stage');
      await makeDelivery(project, made, async () => Buffer.from('%PDF-1.7'));
      const page = (await readFile(file(project, 'delivery/index.html'), 'utf8')).replaceAll('&#39;', "'");
      for (const words of [what, untouched, batch]) expect(page).toContain(words);
    },
  );
});

describe('the screens that were there', () => {
  const here = 'http://localhost:4000';
  const image = Buffer.from('an image');
  const took = vi.fn(async (_one: Take) => ({ image, height: 5000, blocked: [] }));
  const asIs = { title: 'As it is today', address: `${here}/booking`, device: 'desktop' };

  /** A project at its mockups, with the gate of the pack. */
  async function mocked(adopts = true): Promise<Project> {
    const root = await committed({ 'src/app.js': 'app\n' });
    const stage2 = (await readPack(core)).stages[2] ?? [];
    const project = await createProject(root, { documents: 'repository', checklist: stage2, adopts });
    const stage = (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 2');
    await put(project, 'stages/2.yaml', stage);
    await at(project, 2);
    await fillIdentity(project, { themes: ['light', 'dark'], localAddress: [here] });
    const question = {
      text: 'What is drawn?',
      options: ['booking, notes', 'booking'],
      recommended: 'booking',
      why: 'It is there',
      about: 'mockups' as const,
    };
    const [id = ''] = await ask(project, [question]);
    await rule(project, [{ id, answer: 'booking, notes' }]);
    await noteTold(project, await untold(project));
    return project;
  }

  it('are taken by the app in each theme, and one is enough: the person keeps it', async () => {
    const project = await mocked();
    expect(await askForThere(project, { element: 'booking', ...asIs })).toBe('booking');
    expect(await thereLeft(project)).toMatchObject([{ element: 'booking', device: 'desktop' }]);
    // The app takes it: the agent has nothing to do for it.
    await askForThere(project, { element: 'notes', ...asIs, address: `${here}/notes`, device: 'phone' });
    for (const id of ['elements', 'themes']) await prove(project, { stage: 2 }, id);
    expect(await refusalToStop(project)).toBeUndefined();
    took.mockClear();
    await takeThere(project, took);
    expect(took.mock.calls.map(([one]) => [one.address, one.device, one.theme, one.origins])).toEqual([
      [`${here}/booking`, 'desktop', 'light', [here]],
      [`${here}/booking`, 'desktop', 'dark', [here]],
      [`${here}/notes`, 'phone', 'light', [here]],
      [`${here}/notes`, 'phone', 'dark', [here]],
    ]);
    expect(await thereLeft(project)).toEqual([]);
    const { elements } = await mockupsOf(project);
    expect(elements).toMatchObject([
      {
        isToChoose: true,
        proposals: [{ id: 'booking/1', there: `${here}/booking`, width: 1440, height: 4096 }],
      },
      { isToChoose: true, proposals: [{ id: 'notes/1', width: 390 }] },
    ]);
    expect(await pendingOf(project)).toMatchObject([{ mockups: { elements: 2 } }]);
    // Nobody has to prove it: the agent has stopped for the app.
    const isTicked = ({ id }: { id: string }) => id === 'proposals';
    expect((await gateOf(project, { stage: 2 })).boxes.find(isTicked)).toMatchObject({ status: 'ticked' });
    const [one] = elements[0]?.proposals ?? [];
    if (!one) throw new Error('No proposal');
    expect((await pageOf(project, one, 'dark'))?.html).toContain(image.toString('base64'));
    await chooseMockups(
      project,
      elements.map(({ id, proposals }) => ({
        element: id,
        kept: proposals.map(({ id, print }) => ({ id, print })),
      })),
    );
    const draw = vi.fn(async (_page: Page) => image);
    await keepImages(project, draw);
    expect(draw).toHaveBeenCalledTimes(4);
  });

  it('say why one could not be taken, and are tried again once the agent names them again', async () => {
    const project = await mocked();
    await askForThere(project, { element: 'booking', ...asIs });
    await takeThere(project, async () => {
      throw new NotTaken('no-answer', here);
    });
    expect(await thereLeft(project)).toMatchObject([{ failed: { why: 'no-answer', about: here } }]);
    took.mockClear();
    await takeThere(project, took);
    expect(took).not.toHaveBeenCalled();
    // It is for the agent again: the product does not answer.
    expect(await refusalToStop(project)).toContain('proposals');
    await askForThere(project, { element: 'booking', ...asIs });
    await takeThere(project, took);
    expect(took).toHaveBeenCalledTimes(2);
    expect(await thereLeft(project)).toEqual([]);
  });

  it('are the ones of the product on this computer, in a project that had some', async () => {
    const project = await mocked();
    const refused = (more: object, code: string) =>
      expect(askForThere(project, { element: 'booking', ...asIs, ...more })).rejects.toMatchObject({ code });
    await refused({ element: 'nowhere' }, 'unknown');
    await refused({ address: 'https://example.com/booking' }, 'outside');
    await refused({ address: 'file:///etc/hosts' }, 'outside');
    await refused({ address: '/booking' }, 'outside');
    await refused({ device: 'watch' }, 'damaged');
    await refused({ title: ' ' }, 'damaged');
    await expect(askForThere(await mocked(false), { element: 'booking', ...asIs })).rejects.toMatchObject({
      code: 'unknown',
    });
    await at(project, 1);
    await refused({}, 'not-at-work');
    expect(await thereLeft(project)).toEqual([]);
  });
});
