import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  leftForAgent,
  type Project,
  pendingOf,
  prove,
  refusalToStop,
  toSign,
  waitingIn,
} from '@dummy-proof/engine';
import { agree, fillIdentity, signBox } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, start } from './helpers/project.ts';
import { agreeTo, git, repository, script } from './helpers/repository.ts';

const stage = { stage: 0 };
const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const sources = { core, packs: '' };

async function write(project: Project, path: string, content: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), content);
}

/** The boxes that the person is called to sign: the others can still change. */
const calledFor = async (project: Project) =>
  (await pendingOf(project)).flatMap((one) =>
    'signature' in one && !one.signature.early ? [one.signature.box] : [],
  );
const left = async (project: Project) => (await leftForAgent(project)).map(({ id }) => id);
const sign = async (project: Project, box: string) =>
  signBox(project, stage, box, await toSign(project, stage, box));

describe('what comes after the word of the person', () => {
  it('is not for the agent before they gave it: the deployment, and the site after it', async () => {
    const made = await repository({
      seen: { type: 'signature' },
      server: { type: 'step', is: 'files' },
      count: { type: 'file', path: 'docs/count.md' },
      launch: { type: 'step', is: 'deployment' },
      site: { type: 'step', is: 'site' },
      after: { type: 'signature', joined: true },
    });
    const siteCheck = script('');
    await fillIdentity(made, {
      deploymentFiles: ['deploy/'],
      deployCommand: script("console.log('deployed')"),
      siteCheck,
    });
    const project = await agreeTo(made, siteCheck);
    await write(project, 'deploy/server.conf', 'listen 443;\n');
    // What does not depend on them is still for it to do.
    expect(await left(project)).toEqual(['count']);
    expect(await refusalToStop(project)).toContain('one box is empty');
    expect(await calledFor(project)).toEqual([]);
    await write(project, 'docs/count.md', 'Twelve\n');
    await prove(project, stage, 'count');
    expect(await refusalToStop(project)).toBeUndefined();
    // Nothing starts before they sign: they are called, though the rest is not there. What is online comes later.
    expect(await calledFor(project)).toEqual(['seen', 'server']);
    await sign(project, 'seen');
    expect(await left(project)).toEqual([]);
    await sign(project, 'server');
    expect(await left(project)).toEqual(['launch', 'site']);
    expect(await refusalToStop(project)).toContain('- launch: ');
    // It asks, and the person says when it starts.
    expect((await prove(project, stage, 'launch')).reason).toBe('not-agreed');
    expect(await left(project)).toEqual([]);
    expect(await refusalToStop(project)).toBeUndefined();
    const waiting = await waitingIn(project, sources);
    await agree(project, sources, waiting?.print ?? '');
    expect(await left(project)).toEqual(['launch', 'site']);
    await prove(project, stage, 'launch');
    expect(await calledFor(project)).toEqual([]);
    await prove(project, stage, 'site');
    expect(await calledFor(project)).toEqual(['after']);
    expect(await refusalToStop(project)).toBeUndefined();
  });

  it('is not for it either when it is a version: the tag, and the documents that say it', async () => {
    const project = await repository({
      card: { type: 'signature', of: ['docs/card.md'] },
      changes: { type: 'file', path: 'CHANGELOG.md', version: 'tagged' },
      tag: { type: 'version' },
    });
    await write(project, 'CHANGELOG.md', '## 1.0.0\n');
    await write(project, 'docs/card.md', 'A tool for clinics\n');
    expect(await refusalToStop(project)).toBeUndefined();
    expect(await calledFor(project)).toEqual(['card']);
    await sign(project, 'card');
    expect(await left(project)).toEqual(['changes', 'tag']);
    git(project, 'add', '-A');
    git(project, '-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-qm', 'All of it');
    git(project, 'tag', 'v1.0.0');
    for (const box of ['changes', 'tag']) await prove(project, stage, box);
    expect(await left(project)).toEqual([]);
  });

  it('is nothing as long as a question waits for them', async () => {
    const project = await start('repository', [box('one', { type: 'file', path: 'docs/one.md' })]);
    expect(await left(project)).toEqual(['one']);
    const question = { text: 'Which?', options: ['a', 'b'], recommended: 'a', why: 'Short' };
    await ask(project, [question]);
    expect(await left(project)).toEqual([]);
  });
});
