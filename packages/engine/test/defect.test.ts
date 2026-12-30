import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import {
  areas,
  correctionOf,
  correctionReady,
  defectOf,
  type Project,
  proposeDefect,
  refusalToRun,
} from '@dummy-proof/engine';
import { agreeToCorrect, agreeToOpen, closeDefect, leaveCorrection } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { file, folder, start, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

const given = {
  title: 'An answer is not recorded',
  area: areas[3],
  happened: 'The app says that the answer could not be recorded.',
  expected: 'The answer is recorded.',
  steps: '1. Ask a question.\n2. Answer it with a sentence.',
};
const branch = 'fix/answers';
const ready = {
  title: 'Keep an answer with commas',
  about: 'It was cut.',
  proof: '1 test red, then 412 green',
  branch,
};

async function named(project: Project): Promise<void> {
  const sheet = await text(project, 'project.yaml');
  const more =
    'name: Acme Booking\nremote: https://git.acme.example/clinic/booking.git\ndomain: booking.acme.example\n';
  await writeFile(file(project, 'project.yaml'), `${sheet}${more}`);
}

describe('a defect of the app, as the agent tells it', () => {
  it('says nothing of the project, wherever it is written', async () => {
    const project = await start();
    await named(project);
    await git(project, 'init', '-q');
    await git(project, 'config', 'user.name', 'Zoe Quill');
    await git(project, 'config', 'user.email', 'zoe@acme.example');
    const token = `ghp_${'a1B2'.repeat(9)}`;
    const happened = [
      `In ${project.root}/src/billing/secret-plan.ts, and in src/billing/secret-plan.ts too.`,
      `The project Acme Booking of Zoe Quill (zoe@acme.example) and of Zoe, at https://booking.acme.example/admin and booking.acme.example.`,
      `Cloned from https://git.acme.example/clinic/booking.git or git@git.acme.example:clinic/booking.git.`,
      `Kept in ${homedir()}/Documents/notes.txt and /etc/acme/booking.conf.`,
      `The key is ${token}.`,
      `The app wrote .dummy-proof/project.yaml, and 3 of 4 answers at stage 1/2 were taken and/or lost.`,
    ].join('\n');
    const said = await proposeDefect(project, {
      ...given,
      happened,
      steps: `Open ${basename(project.root)}, then http://localhost:4200/page`,
      stage: 'Stage 1 of Acme Booking',
    });
    const all = JSON.stringify([said, await defectOf(project)]);
    for (const one of [
      project.root,
      basename(project.root),
      homedir(),
      'secret-plan',
      'Acme',
      'acme',
      'Zoe',
      'Quill',
      'clinic/booking',
      token,
      'notes.txt',
      'booking.conf',
    ])
      expect(all, one).not.toContain(one);
    // What is of the app, and of nobody, is still there.
    expect(said.happened).toContain('.dummy-proof/project.yaml, and 3 of 4 answers at stage 1/2 were taken');
    expect(said.happened).toContain('and/or lost');
    expect(said.steps).toContain('http://localhost:4200/page');
    expect(said).toMatchObject({ stage: 'Stage 1 of <project>', title: given.title });
    expect(said.hidden).toBeGreaterThan(8);
  });

  it('leaves as it is what says nothing of the project', async () => {
    const project = await start();
    const said = await proposeDefect(project, given);
    expect(said).toMatchObject({ ...given, hidden: 0 });
    expect(await defectOf(project)).toEqual(said);
    await closeDefect(project, true);
    expect(await defectOf(project)).toBeUndefined();
  });

  it('refuses what the form of the repository would not take', async () => {
    const project = await start();
    for (const wrong of [
      { ...given, area: 'Elsewhere' },
      { ...given, title: '' },
      { ...given, title: 'a'.repeat(121) },
      { ...given, steps: 3 },
      { ...given, happened: undefined },
    ])
      await expect(proposeDefect(project, wrong)).rejects.toMatchObject({ code: 'damaged' });
    await mkdir(file(project, 'proofs/raw'), { recursive: true });
    for (const wrong of ['', '[]', '{"at":1}', JSON.stringify({ ...given, at: 'now', area: 'x' })]) {
      await writeFile(file(project, 'proofs/raw/defect.json'), wrong);
      expect(await defectOf(project)).toBeUndefined();
    }
  });
});

describe('a correction of the app', () => {
  it('is made in a folder that the person chose, and opened once they have read it', async () => {
    const project = await start();
    const copy = await folder();
    await expect(correctionReady(project, ready)).rejects.toMatchObject({ code: 'too-soon' });
    await expect(agreeToOpen(project)).rejects.toMatchObject({ code: 'changed' });
    await agreeToCorrect(project, copy);
    expect(await correctionOf(project)).toMatchObject({ folder: copy, isAgreed: false });
    const open = 'gh pr create --repo jul6art/dummy-proof --fill';
    const push = `cd "${copy}/dummy-proof" && git push origin ${branch}`;
    for (const command of [
      open,
      push,
      'gh issue create -R jul6art/dummy-proof',
      'gh repo fork jul6art/dummy-proof',
    ])
      expect(await refusalToRun(project, command), command).toContain('before the person has read it');
    // It is not there yet: nobody can agree to it.
    await expect(agreeToOpen(project)).rejects.toMatchObject({ code: 'changed' });
    await correctionReady(project, ready);
    expect(await correctionOf(project)).toMatchObject({ ready, isAgreed: false });
    expect(await refusalToRun(project, open)).toBeDefined();
    await agreeToOpen(project);
    expect(await correctionOf(project)).toMatchObject({ isAgreed: true });
    for (const command of [open, push]) expect(await refusalToRun(project, command), command).toBeUndefined();
    // Another one is another word.
    await agreeToCorrect(project, copy);
    expect(await correctionOf(project)).toEqual({ folder: copy, at: expect.any(String), isAgreed: false });
    expect(await refusalToRun(project, open)).toBeDefined();
    await leaveCorrection(project);
    expect(await correctionOf(project)).toBeUndefined();
  });

  it('never goes in the project, nor in a folder that holds it', async () => {
    const project = await start();
    for (const chosen of [project.root, join(project.root, 'copy'), join(project.root, '..'), 'copy'])
      await expect(agreeToCorrect(project, chosen)).rejects.toMatchObject({ code: 'outside' });
  });

  it('commits there without the gates of the project, that still hold in the project', async () => {
    const project = await start();
    const copy = await folder();
    await git(project, 'init', '-q');
    await agreeToCorrect(project, copy);
    const commit = 'git commit -m "fix: keep it"';
    // As the shell of the agent takes them, on Windows too.
    const [there, here] = [copy, project.root].map((path) => path.replaceAll('\\', '/'));
    expect(await refusalToRun(project, `cd ${there} && ${commit}`)).toBeUndefined();
    expect(await refusalToRun(project, commit, copy)).toBeUndefined();
    expect(await refusalToRun(project, `git -C ${there} commit -m "fix"`)).toBeUndefined();
    // The first commit of the project holds its license.
    expect(await refusalToRun(project, commit)).toContain('license');
    expect(await refusalToRun(project, `cd ${there} && cat ${here}/.dummy-proof/state.json`)).toContain(
      'belongs to the engine',
    );
  });
});
