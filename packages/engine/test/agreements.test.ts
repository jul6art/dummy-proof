import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  gateOf,
  openProject,
  type Project,
  pendingOf,
  prove,
  refusalToStop,
  waitingIn,
} from '@dummy-proof/engine';
import { agree } from '@dummy-proof/engine/person';
import { expect, it } from 'vitest';
import { folder, put, text } from './helpers/project.ts';
import { agreeTo, node, repository, script } from './helpers/repository.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const stage = { stage: 0 };
const leaves = script("require('node:fs').writeFileSync('out.log', ''); console.log('ok')");
const suite = [node, 'runner.mjs', 'report.xml', '5'];
const ran = (project: Project) =>
  readFile(join(project.root, 'out.log')).then(
    () => true,
    () => false,
  );

/** A project as a repository brings it: with its checklists and its identity sheet, and no word of the person. */
async function cloned(): Promise<Project> {
  const project = await repository({
    lint: { type: 'command', command: leaves, prints: 'ok' },
    suite: { type: 'tests' },
    brief: { type: 'file', path: 'ready.md' },
  });
  await writeFile(join(project.root, '.gitignore'), 'report.xml\nout.log\n');
  const sheet = await text(project, 'project.yaml');
  await put(
    project,
    'project.yaml',
    `${sheet}tests:\n  command: ${JSON.stringify(suite)}\n  report: report.xml\n`,
  );
  return openProject(project.root);
}

it('runs nothing of a project until the person agrees to the command', async () => {
  const project = await cloned();
  const refused = { passed: false, reason: 'not-agreed' };
  expect(await prove(project, stage, 'lint')).toMatchObject({ ...refused, command: leaves });
  expect(await prove(project, stage, 'suite')).toMatchObject({ ...refused, command: suite });
  expect(await ran(project)).toBe(false);
  expect((await gateOf(project, stage)).boxes[0]).toMatchObject({ status: 'empty', last: refused });
  // What runs nothing needs no agreement.
  expect((await prove(project, stage, 'brief')).passed).toBe(true);
});

it('runs what the person agreed to, to the last argument', async () => {
  const project = await agreeTo(await cloned(), leaves);
  expect((await prove(project, stage, 'lint')).passed).toBe(true);
  expect(await ran(project)).toBe(true);
  expect(await prove(project, stage, 'suite')).toMatchObject({ reason: 'not-agreed' });
  const more = await agreeTo(project, [...suite, '0'], suite.slice(0, 3));
  expect(await prove(more, stage, 'suite')).toMatchObject({ reason: 'not-agreed' });
  expect(await prove(await agreeTo(project, suite), stage, 'suite')).toMatchObject({ count: { tests: 5 } });
});

it('reads no agreement that is in the project, or that was given for another one', async () => {
  const project = await cloned();
  const said = (root: string) => JSON.stringify({ [root]: { commands: [leaves] } });
  await put(project, 'agreements.json', said(project.root));
  const agreements = join(project.root, '.dummy-proof/agreements.json');
  expect(await prove({ ...project, agreements }, stage, 'lint')).toMatchObject({ reason: 'not-agreed' });
  const elsewhere = join(await folder(), 'agreements.json');
  for (const wrong of [
    said('/elsewhere'),
    said(project.root).replace('[[', '[['.slice(1)),
    '{',
    '[]',
    'null',
  ]) {
    await writeFile(elsewhere, wrong);
    expect(await prove({ ...project, agreements: elsewhere }, stage, 'lint')).toMatchObject({
      reason: 'not-agreed',
    });
  }
});

it('finds the agreements of an app whose folder is behind a link', async () => {
  const [real, home, packs] = [await folder(), await folder(), await folder()];
  await symlink(real, join(home, 'config'));
  const project = { ...(await cloned()), agreements: join(home, 'config/agreements.json') };
  const sources = { core, packs };
  expect(await prove(project, stage, 'lint')).toMatchObject({ reason: 'not-agreed' });
  expect(await refusalToStop(project)).toContain('brief');
  expect(await agree(project, sources, (await waitingIn(project, sources))?.print ?? '')).toBe(true);
  expect(Object.keys(JSON.parse(await readFile(join(real, 'agreements.json'), 'utf8')))).toEqual([
    project.root,
  ]);
  expect((await prove(project, stage, 'lint')).passed).toBe(true);
});

it.each(['linked.json', 'lost.json', 'folder.json', 'file/agreements.json'])(
  'takes agreements it cannot read for none, and never the ones of the project by another way: %s',
  async (name) => {
    const home = await folder();
    const project = { ...(await cloned()), agreements: join(home, name) };
    await put(project, 'agreements.json', JSON.stringify({ [project.root]: { commands: [leaves] } }));
    await symlink(join(project.root, '.dummy-proof/agreements.json'), join(home, 'linked.json'));
    await symlink(join(home, 'nowhere'), join(home, 'lost.json'));
    await mkdir(join(home, 'folder.json'));
    await writeFile(join(home, 'file'), '');
    expect(await prove(project, stage, 'lint')).toMatchObject({ reason: 'not-agreed' });
    // The agent is still held to what it can do.
    expect(await refusalToStop(project)).toContain('brief');
    const sources = { core, packs: await folder() };
    const print = (await waitingIn(project, sources))?.print ?? '';
    expect(await agree(project, sources, print).catch(() => false)).toBe(false);
  },
);

it('touches nothing for a command nobody agreed to', async () => {
  const project = await cloned();
  await writeFile(join(project.root, 'report.xml'), 'Of the run before');
  expect(await prove(project, stage, 'suite')).toMatchObject({ reason: 'not-agreed' });
  expect(await readFile(join(project.root, 'report.xml'), 'utf8')).toBe('Of the run before');
});

it('shows all that would run, and keeps the agreement to that alone', async () => {
  const project = { ...(await cloned()), agreements: join(await folder(), 'agreements.json') };
  const packs = await folder();
  // A batch that a repository brings has its checklist too.
  await mkdir(join(project.root, '.dummy-proof/batches/0001-base'));
  const box = { id: 'audit', expects: { type: 'command', command: ['node', 'audit.mjs'], prints: 'ok' } };
  await put(project, 'batches/0001-base/batch.yaml', JSON.stringify({ boxes: [box, box] }));
  await put(project, 'stages/3.yaml', 'boxes: [');
  const shown = await waitingIn(project, { core, packs });
  expect(shown).toMatchObject({ commands: expect.arrayContaining([suite, leaves, ['node', 'audit.mjs']]) });
  expect(shown?.commands).toHaveLength(3);
  expect(shown?.pack).toBeUndefined();

  // Changed between what was shown and the click.
  const other = { ...box, expects: { ...box.expects, command: ['node', 'other.mjs'] } };
  await put(project, 'batches/0001-base/batch.yaml', JSON.stringify({ boxes: [other] }));
  expect(await agree(project, { core, packs }, shown?.print ?? '')).toBe(false);
  expect(await prove(project, stage, 'lint')).toMatchObject({ reason: 'not-agreed' });
  await put(project, 'batches/0001-base/batch.yaml', JSON.stringify({ boxes: [box] }));
  expect(await agree(project, { core, packs }, shown?.print ?? '')).toBe(true);
  expect(await waitingIn(project, { core, packs })).toBeUndefined();
  expect((await prove(project, stage, 'lint')).passed).toBe(true);

  // Only what is new is asked about, and what was agreed to stays so. So does the agreement for another project.
  const all = JSON.parse(await readFile(project.agreements, 'utf8'));
  await writeFile(project.agreements, JSON.stringify({ ...all, '/elsewhere': { commands: [['a']] } }));
  await put(project, 'batches/0001-base/batch.yaml', JSON.stringify({ boxes: [other] }));
  const next = await waitingIn(project, { core, packs });
  expect(next?.commands).toEqual([['node', 'other.mjs']]);
  expect(await agree(project, { core, packs }, next?.print ?? '')).toBe(true);
  expect((await prove(project, stage, 'suite')).passed).toBe(true);
  expect(JSON.parse(await readFile(project.agreements, 'utf8'))['/elsewhere']).toEqual({ commands: [['a']] });
});

it('lets the agent stop when only the agreement is missing', async () => {
  const project = await cloned();
  // The others are for the agent to fill.
  expect(await refusalToStop(project)).toMatch(/one box is empty\.\n- brief/);
  await prove(project, stage, 'brief');
  expect(await pendingOf(project)).toEqual([
    { agreement: { place: stage, box: 'lint', command: leaves } },
    { agreement: { place: stage, box: 'suite', command: suite } },
  ]);
  expect(await refusalToStop(project)).toBeUndefined();
  const agreed = await agreeTo(project, leaves, suite);
  expect(await pendingOf(agreed)).toEqual([]);
  expect(await refusalToStop(agreed)).toContain('lint');
});
