import { mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createProject,
  gateOf,
  type Keys,
  keepAgreements,
  openProject,
  type Project,
  pendingOf,
  prove,
  refusalToRead,
  refusalToStop,
  signList,
  useKeys,
  waitingIn,
} from '@dummy-proof/engine';
import {
  agree,
  closeReading,
  fillIdentity,
  forgetLaunch,
  openReading,
  waive,
} from '@dummy-proof/engine/person';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installation } from './helpers/keys.ts';
import { box, folder, put, text } from './helpers/project.ts';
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
  const said = (root: string) => JSON.stringify({ n: 1, projects: { [root]: { commands: [leaves] } } });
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
  expect(Object.keys(JSON.parse(await readFile(join(real, 'agreements.json'), 'utf8')).projects)).toEqual([
    project.root,
  ]);
  expect((await prove(project, stage, 'lint')).passed).toBe(true);
});

it.each(['linked.json', 'lost.json', 'folder.json', 'file/agreements.json'])(
  'takes agreements it cannot read for none, and never the ones of the project by another way: %s',
  async (name) => {
    const home = await folder();
    const project = { ...(await cloned()), agreements: join(home, name) };
    await put(
      project,
      'agreements.json',
      JSON.stringify({ n: 1, projects: { [project.root]: { commands: [leaves] } } }),
    );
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
  const { n, projects } = JSON.parse(await readFile(project.agreements, 'utf8'));
  const more = { ...projects, '/elsewhere': { commands: [['a']] } };
  await writeFile(project.agreements, JSON.stringify({ n, projects: more }));
  await put(project, 'batches/0001-base/batch.yaml', JSON.stringify({ boxes: [other] }));
  const next = await waitingIn(project, { core, packs });
  expect(next?.commands).toEqual([['node', 'other.mjs']]);
  expect(await agree(project, { core, packs }, next?.print ?? '')).toBe(true);
  expect((await prove(project, stage, 'suite')).passed).toBe(true);
  expect(JSON.parse(await readFile(project.agreements, 'utf8')).projects['/elsewhere']).toEqual({
    commands: [['a']],
  });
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

describe('the agreements of an installation', () => {
  const sources = { core, packs: '' };
  const deploys = script("require('node:fs').appendFileSync('out.log', 'online'); console.log('ok')");
  let ours: Keys;
  /** The program of the agent: it knows the key of the app, and cannot sign with it. */
  const asAgent = <T>(work: () => Promise<T>): Promise<T> => {
    useKeys({ key: ours.key });
    return work().finally(() => useKeys(ours));
  };
  const ofApp = async (project: Project) => ({
    ...project,
    agreements: join(await folder(), 'agreements.json'),
  });
  const agreeNow = async (project: Project) =>
    agree(project, sources, (await waitingIn(project, sources))?.print ?? '');
  /** The app is closed, and opened again. */
  const again = () => {
    ours = { ...ours };
    useKeys(ours);
  };

  beforeEach(() => {
    ours = installation();
    useKeys(ours);
  });
  afterEach(() => useKeys(undefined));

  it('hold for the agent, and nothing that a program writes there does', async () => {
    const project = await ofApp(await cloned());
    const refused = { passed: false, reason: 'not-agreed' };
    expect(await agreeNow(project)).toBe(true);
    const signed = await readFile(project.agreements, 'utf8');
    expect((await asAgent(() => prove(project, stage, 'lint'))).passed).toBe(true);

    const list = JSON.parse(signed);
    const other = installation();
    useKeys(other);
    const byAnother = signList({ n: 9, projects: list.projects }, 'agreements');
    useKeys(ours);
    const { signature, ...unsigned } = list;
    const more = { ...list.projects[project.root], commands: [leaves, ['node', 'other.mjs']] };
    for (const forged of [
      { n: 9, projects: list.projects },
      { ...unsigned, n: 9 },
      { ...list, n: 9 },
      { ...list, projects: { [project.root]: more } },
      byAnother,
      // Signed by the app, and for something else.
      signList({ n: 9, projects: list.projects }, 'heads'),
      // As a version of before wrote it.
      { [project.root]: { commands: [leaves] } },
      null,
    ]) {
      const fresh = { ...project, agreements: join(await folder(), 'agreements.json') };
      await writeFile(fresh.agreements, JSON.stringify(forged));
      expect(await asAgent(() => prove(fresh, stage, 'lint'))).toMatchObject(refused);
      // They are asked about it again, and that is all.
      expect((await waitingIn(fresh, sources))?.commands).toContainEqual(leaves);
    }
    expect(signature).toEqual(expect.any(String));
  });

  it('are given by the app alone', async () => {
    const project = await ofApp(await cloned());
    expect(await asAgent(() => agreeNow(project))).toBe(false);
    await expect(readFile(project.agreements)).rejects.toThrow();
  });

  it('are the ones of one project, in one folder', async () => {
    const project = await ofApp(await cloned());
    // The app has signed something there: the project has a name.
    await waive(project, stage, 'brief', 'Later');
    await agreeNow(project);
    expect((await prove(project, stage, 'lint')).passed).toBe(true);
    const other = await cloned();
    const { n, projects } = JSON.parse(await readFile(project.agreements, 'utf8'));
    await writeFile(
      project.agreements,
      JSON.stringify({ n: n + 1, projects: { [other.root]: projects[project.root] } }),
    );
    expect(await prove({ ...other, agreements: project.agreements }, stage, 'lint')).toMatchObject({
      reason: 'not-agreed',
    });
    // Another one starts in the folder of the first one, with the same command.
    await rename(project.root, `${project.root}-before`);
    await mkdir(project.root);
    const next = await createProject(project.root, {
      documents: 'repository',
      checklist: [box('lint', { type: 'command', command: leaves, prints: 'ok' })],
    });
    const here = { ...next, agreements: project.agreements };
    expect(await prove(here, stage, 'lint')).toMatchObject({ reason: 'not-agreed' });
  });

  it('stay taken back when an older file is put in the place of the last one', async () => {
    const project = await ofApp(await cloned());
    const model = await folder();
    await writeFile(join(model, 'README.md'), 'A model\n');
    await openReading(project, model, 'model');
    const [before, sheet] = [await readFile(project.agreements, 'utf8'), await text(project, 'project.yaml')];
    const isClosed = async () => (await refusalToRead(project, join(model, 'README.md'))) !== undefined;
    expect(await isClosed()).toBe(false);
    const [{ path = '' } = {}] = [{ path: sheet.match(/path: (.*)/)?.[1] }];
    await closeReading(project, path);
    const last = await readFile(project.agreements, 'utf8');

    const putBack = async () => {
      await writeFile(project.agreements, before);
      await put(project, 'project.yaml', sheet);
    };
    await putBack();
    expect(await isClosed()).toBe(true);
    // The app writes its own again, for the programs that start now.
    await keepAgreements(project.agreements);
    expect(await readFile(project.agreements, 'utf8')).toBe(last);
    expect(await asAgent(isClosed)).toBe(true);
    for (const damage of [() => rm(project.agreements), () => writeFile(project.agreements, '{')]) {
      await damage();
      await keepAgreements(project.agreements);
      expect(await readFile(project.agreements, 'utf8')).toBe(last);
    }
    // Nothing to write again, and nothing written.
    await keepAgreements(project.agreements);
    expect(await readFile(project.agreements, 'utf8')).toBe(last);
  });

  it('are known from the start of the app, and last as long as its key', async () => {
    const project = await ofApp(await cloned());
    await agreeNow(project);
    const signed = await readFile(project.agreements, 'utf8');
    again();
    await keepAgreements(project.agreements);
    await rm(project.agreements);
    expect((await prove(project, stage, 'lint')).passed).toBe(true);
    await writeFile(project.agreements, signed);
    // The system kept no key: another one starts, and the person is asked again.
    useKeys(installation());
    expect((await waitingIn(project, sources))?.commands).toHaveLength(2);
    await keepAgreements(project.agreements);
    expect(await readFile(project.agreements, 'utf8')).toBe(signed);
    expect(await agreeNow(project)).toBe(true);
    expect(await waitingIn(project, sources)).toBeUndefined();
  });

  it('let a deployment start once, whatever is put back after it', async () => {
    const project = await ofApp(await repository({ online: { type: 'step', is: 'deployment' } }));
    await fillIdentity(project, { deployCommand: deploys });
    await writeFile(join(project.root, '.gitignore'), 'out.log\n');
    const proven = () => asAgent(() => prove(project, stage, 'online'));
    expect(await proven()).toMatchObject({ reason: 'not-agreed' });
    expect(await agreeNow(project)).toBe(true);
    const agreed = await readFile(project.agreements, 'utf8');
    expect((await proven()).passed).toBe(true);
    const count = async () =>
      (await readFile(join(project.root, 'out.log'), 'utf8')).length / 'online'.length;
    expect(await count()).toBe(1);

    // The code is another one: it is to be done again, and the word of the person was for the time before.
    await writeFile(join(project.root, 'more.md'), 'More\n');
    await writeFile(project.agreements, agreed);
    expect(await proven()).toMatchObject({ reason: 'not-agreed' });
    await writeFile(project.agreements, agreed);
    expect(await proven()).toMatchObject({ reason: 'not-agreed' });
    expect(await count()).toBe(1);
    expect((await waitingIn(project, sources))?.launch).toMatchObject({ box: 'online', command: deploys });
    expect(await agreeNow(project)).toBe(true);
    expect((await proven()).passed).toBe(true);
    expect(await count()).toBe(2);
  });

  it('are used up by a deployment, for the sessions that start after it too', async () => {
    const project = await ofApp(await repository({ online: { type: 'step', is: 'deployment' } }));
    await fillIdentity(project, { deployCommand: deploys });
    await writeFile(join(project.root, '.gitignore'), 'out.log\n');
    /** What another program can put back: the question as it was, and a box that nothing filled. */
    const paths = ['proofs/raw/stages/0/online.yaml', 'stages/0.yaml'];
    /** The server of a new session remembers nothing of the one before. */
    const later = async () => {
      vi.resetModules();
      const engine = await import('@dummy-proof/engine');
      engine.useKeys({ key: ours.key });
      return engine.prove(project, stage, 'online');
    };
    const times = async () =>
      (await readFile(join(project.root, 'out.log'), 'utf8')).length / 'online'.length;

    expect((await later()).reason).toBe('not-agreed');
    // The code changes after the yes: it was not for that one.
    expect(await agreeNow(project)).toBe(true);
    await writeFile(join(project.root, 'more.md'), 'More\n');
    expect((await waitingIn(project, sources))?.launch).toMatchObject({ box: 'online' });
    expect((await later()).reason).toBe('not-agreed');
    await rm(join(project.root, 'more.md'));

    const before = await Promise.all(paths.map((path) => text(project, path)));
    const putBack = async () => {
      for (const [i, path] of paths.entries()) await put(project, path, before[i] ?? '');
    };
    expect(await agreeNow(project)).toBe(true);
    // The app looks each time that something moves in the project: it keeps what waits.
    await forgetLaunch(project);
    expect(await waitingIn(project, sources)).toBeUndefined();
    expect(await later()).toMatchObject({ passed: true });
    expect(await times()).toBe(1);
    await putBack();
    await writeFile(join(project.root, 'more.md'), 'More\n');
    expect((await later()).reason).toBe('not-agreed');

    await forgetLaunch(project);
    await rm(join(project.root, 'more.md'));
    await putBack();
    expect((await later()).reason).toBe('not-agreed');
    expect(await times()).toBe(1);
    expect((await waitingIn(project, sources))?.launch).toMatchObject({ box: 'online' });
  });

  it('ask again for a deployment that was stopped on its way, and not while it runs', async () => {
    const slow = script(
      "require('node:fs').appendFileSync('out.log', 'online'); setTimeout(() => {}, 60_000)",
    );
    const project = await ofApp(await repository({ online: { type: 'step', is: 'deployment' } }));
    await fillIdentity(project, { deployCommand: slow });
    await writeFile(join(project.root, '.gitignore'), 'out.log\n');
    const ran = () => readFile(join(project.root, 'out.log'), 'utf8').catch(() => '');
    const launch = async () => (await waitingIn(project, sources))?.launch;
    expect((await prove(project, stage, 'online')).reason).toBe('not-agreed');
    const refusal = 'proofs/raw/stages/0/online.yaml';
    const card = await text(project, refusal);
    expect(await agreeNow(project)).toBe(true);
    const agreed = await readFile(project.agreements, 'utf8');

    const stop = new AbortController();
    const run = prove(project, stage, 'online', { signal: stop.signal });
    await vi.waitFor(async () => expect(await ran()).toBe('online'), { timeout: 10_000 });
    expect(await launch()).toBeUndefined();
    stop.abort();
    expect((await run).reason).toBe('cancelled');
    expect(await launch()).toMatchObject({ box: 'online', command: slow });

    // Both of them as they were before it started: this program has used that word of the person already.
    await put(project, refusal, card);
    await writeFile(project.agreements, agreed);
    expect((await prove(project, stage, 'online')).reason).toBe('not-agreed');
    expect(await ran()).toBe('online');
  });
});
