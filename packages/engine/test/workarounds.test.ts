import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  addWorkaround,
  endReview,
  gateOf,
  leftBy,
  markWorkaround,
  noteStrays,
  openFinding,
  type Project,
  planBatches,
  prove,
  refusalToWrite,
  removeWorkaround,
  setWorkarounds,
  startBatch,
  startReview,
  workaroundsOf,
} from '@dummy-proof/engine';
import { fillIdentity } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, put, text } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';

const place = { batch: 'slots' };
const register = 'docs/workarounds.md';
const pinned = {
  what: 'Cache extension pinned to a commit',
  files: ['docker/Dockerfile'],
  why: 'No version of it reads the new language',
  remove: 'Take the published version, and remove the pin',
  check: 'A version is published',
};
const ignored = {
  ...pinned,
  what: 'Warning of a library ignored',
  files: ['src/slots.js', 'docker/Dockerfile'],
};

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}
const read = (project: Project, path: string): Promise<string | undefined> =>
  readFile(join(project.root, path), 'utf8').catch(() => undefined);

/** A project with a batch at work, and the file that carries a workaround. */
async function atWork(more: object = {}): Promise<Project> {
  const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
  await write(project, 'docker/Dockerfile', 'FROM base\n');
  git(project, 'add', '-A', '--', 'docker');
  git(project, 'commit', '-qm', 'Before');
  await fillIdentity(project, more);
  const state = JSON.parse(await text(project, 'state.json'));
  await put(project, 'state.json', JSON.stringify({ ...state, stage: 4 }));
  await planBatches(project, [
    { id: 'slots', adr: 'docs/adr/0001.md', tests: ['test/a.js'] },
    { id: 'notes', adr: 'docs/adr/0002.md', tests: ['test/b.js'] },
  ]);
  await start(project, 'slots');
  // The files as they are now: what a command changes is seen from there.
  await noteStrays(project);
  return project;
}
const start = (project: Project, batch: string) =>
  startBatch(project, batch, [
    { ...box('quality'), expects: { type: 'review' } },
    { ...box('workarounds'), expects: { type: 'workarounds' } },
  ]);
const boxOf = async (project: Project, id: string) =>
  (await gateOf(project, place)).boxes.find((one) => one.id === id);

describe('the register of the workarounds', () => {
  it('refuses one that nobody could remove: without a check, a file, or a way', async () => {
    const project = await atWork();
    for (const [wrong, code] of [
      [{ check: '' }, 'damaged'],
      [{ check: undefined }, 'damaged'],
      [{ files: [] }, 'damaged'],
      // Neither the state nor what keeps keys is code: nothing of it is worked around.
      [{ files: ['.dummy-proof/state.json'] }, 'damaged'],
      [{ files: ['.env'] }, 'damaged'],
      [{ files: undefined }, 'damaged'],
      [{ files: ['src/none.js'] }, 'unknown'],
      [{ files: ['docker'] }, 'unknown'],
      [{ files: ['../beside'] }, 'outside'],
      [{ remove: ' ' }, 'damaged'],
      [{ why: '' }, 'damaged'],
      [{ what: 'a'.repeat(401) }, 'damaged'],
      [{ why: `With sk-${'a'.repeat(30)}` }, 'secret'],
    ] as const)
      await expect(
        addWorkaround(project, { ...pinned, ...wrong }),
        JSON.stringify(wrong),
      ).rejects.toMatchObject({ code });
    expect(await workaroundsOf(project)).toEqual([]);
    expect(await read(project, register)).toBeUndefined();
  });

  it('is a document that reads well, and that is read again as it is, in both languages', async () => {
    for (const [documentsLanguage, words] of [
      [
        'en',
        [
          '# Workarounds',
          '- **Its check**: A version is published',
          ', batch `slots`',
          '- **State**: in place',
        ],
      ],
      [
        'fr',
        [
          '# Contournements',
          '- **Son contrôle** : A version is published',
          ', lot `slots`',
          '- **État** : en place',
        ],
      ],
      ['de', ['# Workarounds']],
    ] as const) {
      const project = await atWork({ documentsLanguage });
      expect(await addWorkaround(project, pinned)).toBe('W-1');
      await write(project, 'src/slots.js', 'export {};\n');
      // On one line, whatever it was given with.
      expect(await addWorkaround(project, { ...ignored, why: 'It says\n  — **so** — `twice`' })).toBe('W-2');
      const said = await read(project, register);
      for (const some of [
        ...words,
        '## W-1 — Cache extension pinned to a commit',
        '`src/slots.js`, `docker/Dockerfile`',
      ])
        expect(said, documentsLanguage).toContain(some);
      expect(await workaroundsOf(project)).toMatchObject([
        { id: 'W-1', ...pinned, batch: 'slots', status: 'in-place' },
        { id: 'W-2', files: ignored.files, why: 'It says — **so** — `twice`' },
      ]);
      // Marked, then not: it comes back to the same text.
      expect((await markWorkaround(project, 'W-1', true)).status).toBe('to-check');
      expect(await read(project, register)).not.toBe(said);
      expect((await workaroundsOf(project))[0]?.status).toBe('to-check');
      await markWorkaround(project, 'W-1', false);
      expect(await read(project, register)).toBe(said);
      await expect(addWorkaround(project, pinned)).rejects.toMatchObject({ code: 'changed' });
    }
  });

  it('is written by its tools alone, and never over what somebody else wrote', async () => {
    const project = await atWork();
    await addWorkaround(project, pinned);
    expect(await refusalToWrite(project, register)).toMatch(/by its tools alone.*"workaround_add"/);
    // What the engine writes is not what a command has written.
    expect((await gateOf(project, place)).strays).toEqual([]);
    const said = (await read(project, register)) ?? '';

    await write(project, register, said.replace('A version is published', 'Never'));
    expect((await gateOf(project, place)).strays).toEqual([register]);
    await expect(removeWorkaround(project, 'W-1')).rejects.toMatchObject({ code: 'changed' });
    await expect(addWorkaround(project, { ...pinned, what: 'Other' })).rejects.toThrow(
      'put it back as it was',
    );

    for (const [wrong, at] of [
      [`${said}\nA note\n`, 14],
      [said.replace('- **Why**', '- Why'), 8],
      [said.replace('in place', 'gone'), 12],
      [said.replace(/- \*\*Where\*\*.*\n/, ''), 7],
      ['Nothing\n', 1],
      // The same one twice, and one that no tool would write: nothing of a file is typed to the agent as long as that.
      [`${said}\n${said.slice(said.indexOf('## W-1'))}`, 14],
      [said.replace('A version is published', 'So '.repeat(200).trim()), 5],
    ] as const) {
      await write(project, register, wrong);
      await expect(workaroundsOf(project), wrong).rejects.toMatchObject({
        code: 'damaged',
        message: expect.stringContaining(`${register}, line ${at}`),
      });
    }
  });

  it('is let go of once its files have changed, in a batch that is reviewed', async () => {
    const project = await atWork();
    await write(project, 'src/slots.js', 'export {};\n');
    await addWorkaround(project, ignored);
    // The other file is as it was: it still carries it.
    await expect(removeWorkaround(project, 'W-1')).rejects.toThrow(
      /Not changed since: src\/slots\.js, docker\/Dockerfile/,
    );
    await expect(removeWorkaround(project, 'W-2')).rejects.toMatchObject({ code: 'unknown' });
    await rm(join(project.root, 'docker/Dockerfile'));
    // The batch has made this one: it is the same since the workaround was put in it.
    await expect(removeWorkaround(project, 'W-1')).rejects.toThrow(/Not changed since: src\/slots\.js\./);
    await write(project, 'src/slots.js', 'export const open = 1;\n');
    await removeWorkaround(project, 'W-1');
    expect(await workaroundsOf(project)).toEqual([]);
    expect(await setWorkarounds(project, [])).toEqual([]);
    expect(await startReview(project)).toMatchObject({
      workarounds: { left: [], removed: [{ id: 'W-1', files: ignored.files, remove: ignored.remove }] },
    });
    // Its number is not the one of another.
    expect(await addWorkaround(project, { ...pinned, files: ['src/slots.js'] })).toBe('W-2');
  });

  it('is removed on another computer by what the batch has changed since its first commit', async () => {
    const project = await atWork();
    await addWorkaround(project, pinned);
    const elsewhere = async () => {
      await rm(join(project.root, '.dummy-proof/proofs/raw'), { recursive: true, force: true });
      await rm(join(project.root, '.dummy-proof/batches/slots/workarounds.yaml'), { force: true });
      await noteStrays(project);
    };
    await elsewhere();
    await expect(removeWorkaround(project, 'W-1')).rejects.toMatchObject({ code: 'unproven' });
    // It went, and all of it is in a commit already: the last one says nothing of the batch.
    await write(project, 'docker/Dockerfile', 'FROM another\n');
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'The batch slots');
    await elsewhere();
    await removeWorkaround(project, 'W-1');
    expect(await workaroundsOf(project)).toEqual([]);
  });

  it('stays when nobody knows what the batch has changed', async () => {
    const project = await atWork();
    await addWorkaround(project, pinned);
    const started = await text(project, 'batches/slots/batch.yaml');
    await put(project, 'batches/slots/batch.yaml', started.replace(/^from: .*\n/m, ''));
    await rm(join(project.root, '.dummy-proof/proofs/raw'), { recursive: true });
    await rm(join(project.root, '.dummy-proof/batches/slots/workarounds.yaml'));
    await noteStrays(project);
    await write(project, 'docker/Dockerfile', 'FROM another\n');
    await expect(removeWorkaround(project, 'W-1')).rejects.toMatchObject({ code: 'unproven' });
    expect(await workaroundsOf(project)).toHaveLength(1);
  });
});

describe('the box of a batch', () => {
  it('has the batch say what it leaves, before its review, and the register say the same', async () => {
    const project = await atWork();
    expect(await prove(project, place, 'workarounds')).toMatchObject({ reason: 'no-workarounds' });
    await expect(startReview(project)).rejects.toThrow(/workarounds_set/);
    await addWorkaround(project, pinned);
    // One that was written down is not all of them.
    expect(await prove(project, place, 'workarounds')).toMatchObject({ reason: 'no-workarounds' });
    await expect(setWorkarounds(project, [])).rejects.toThrow('still in the register: W-1');
    await expect(setWorkarounds(project, ['W-2'])).rejects.toMatchObject({ code: 'unknown' });
    expect(await setWorkarounds(project, ['W-1'])).toEqual(['W-1']);
    expect(await prove(project, place, 'workarounds')).toMatchObject({ passed: true, workarounds: ['W-1'] });

    expect((await startReview(project)).workarounds).toMatchObject({ left: [{ id: 'W-1' }], removed: [] });
    await endReview(project);
    await prove(project, place, 'quality');
    expect((await boxOf(project, 'quality'))?.status).toBe('ticked');
    // Somebody wants its check looked at: nothing of the batch has changed.
    await markWorkaround(project, 'W-1', true);
    expect((await gateOf(project, place)).open).toBe(true);
    // One more, and not a line of the code: the review has not read it.
    await addWorkaround(project, { ...ignored, files: ['docker/Dockerfile'] });
    for (const id of ['quality', 'workarounds'])
      expect(await boxOf(project, id), id).toMatchObject({ status: 'empty', stale: true });
    expect((await leftBy(project, 'slots'))?.left.map(({ id }) => id)).toEqual(['W-1', 'W-2']);
  });

  it('does not open for a batch that says "none", when the review names one', async () => {
    const project = await atWork();
    await setWorkarounds(project, []);
    expect(await startReview(project)).toMatchObject({ workarounds: { left: [], removed: [] } });
    const id = await openFinding(project, {
      rule: { from: 'workarounds', words: 'The box workarounds' },
      proof: { file: 'docker/Dockerfile', line: 1 },
      expected: 'The pin of the image is in the register.',
    });
    await endReview(project);
    await prove(project, place, 'workarounds');
    expect(await prove(project, place, 'quality')).toMatchObject({ reason: 'open-findings', findings: [id] });
    expect((await gateOf(project, place)).open).toBe(false);
  });

  it('sees one of this batch that it did not say', async () => {
    const project = await atWork();
    await addWorkaround(project, pinned);
    await setWorkarounds(project, ['W-1']);
    const said = (await read(project, register)) ?? '';
    const other = said.slice(said.indexOf('## W-1')).replace('W-1', 'W-7');
    await write(project, register, `${said}\n${other}`);
    expect(await prove(project, place, 'workarounds')).toMatchObject({
      reason: 'no-workarounds',
      workarounds: ['W-7'],
    });
  });

  it('sees what the person changed in the register, since', async () => {
    const project = await atWork();
    await addWorkaround(project, pinned);
    await setWorkarounds(project, ['W-1']);
    await prove(project, place, 'workarounds');
    await rm(join(project.root, register));
    expect(await boxOf(project, 'workarounds')).toMatchObject({ status: 'empty', stale: true });
    expect(await prove(project, place, 'workarounds')).toMatchObject({
      reason: 'no-workarounds',
      workarounds: ['W-1'],
    });
  });
});
