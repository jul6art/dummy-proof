import { writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  ask,
  conversationOf,
  EngineError,
  type IdentityField,
  identityOf,
  openProject,
  pendingOf,
  rulingsOf,
} from '@dummy-proof/engine';
import { fillIdentity, rule } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { folder, put, start, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

/** Written in two parts: what looks for keys in this repository would find one. */
const key = `ghp${'_'}${'a1B2'.repeat(9)}`;

describe('a question about the sheet', () => {
  const about = (field: IdentityField, options: string[]) => ({
    text: 'Which one?',
    options,
    recommended: options[0] ?? '',
    why: 'The brief says so',
    field,
  });

  it('fills its field with the words of the person, and is a ruling like the others', async () => {
    const project = await start();
    const [license = '', languages = '', push = ''] = await ask(project, [
      about('license', ['MIT', 'All rights reserved']),
      about('interfaceLanguages', ['en', 'en, fr']),
      about('push', ['on-request', 'never']),
    ]);
    expect((await identityOf(project)).values.license).toBeUndefined();
    await rule(project, [
      { id: license, answer: 'My own license' },
      { id: languages, answer: 'en, fr' },
    ]);
    const { values, missing } = await identityOf(project);
    expect(values).toMatchObject({ license: 'My own license', interfaceLanguages: ['en', 'fr'] });
    expect(missing).toEqual([]);
    expect((await rulingsOf(project)).map(({ answer }) => answer)).toEqual(['My own license', 'en, fr']);
    // The one they left is still asked, and the usual waits in its place.
    expect((await pendingOf(project)).map((one) => 'id' in one && one.id)).toEqual([push]);
  });

  it('is refused when an option is not a value, so that what is read is what is written', async () => {
    const project = await start();
    for (const [field, options] of [
      ['visibility', ['private', 'Public, for everyone']],
      ['conversation', ['fr', 'the language of the moon']],
      ['license', ['MIT', key]],
      ['documents', ['repository', 'outside']],
      ['constructor', ['a', 'b']],
    ] as [IdentityField, string[]][]) {
      await expect(ask(project, [about(field, options)]), field).rejects.toThrow(EngineError);
    }
    expect(await pendingOf(project)).toEqual([]);
  });

  it('writes nothing at all when one answer is not a value, or looks like a key', async () => {
    const project = await start();
    const [license = '', visibility = ''] = await ask(project, [
      about('license', ['MIT', 'Other']),
      about('visibility', ['private', 'public']),
    ]);
    const sheet = await text(project, 'project.yaml');
    for (const answers of [
      [
        { id: license, answer: 'MIT' },
        { id: visibility, answer: 'only my friends' },
      ],
      [{ id: license, answer: key }],
    ]) {
      await expect(rule(project, answers)).rejects.toThrow(EngineError);
    }
    expect(await text(project, 'project.yaml')).toBe(sheet);
    expect(await rulingsOf(project)).toEqual([]);
    expect(await pendingOf(project)).toHaveLength(2);
  });
});

describe('the identity sheet', () => {
  it('has every field once the person has chosen a license, and says that it waits for it', async () => {
    const project = await start();
    expect((await identityOf(project)).missing).toContain('license');
    await fillIdentity(project, {});
    const { values, missing } = await identityOf(project);
    expect(missing).toEqual(['license']);
    expect(values).toEqual({
      name: basename(project.root),
      codeLanguage: 'en',
      documentsLanguage: 'en',
      conversation: 'en',
      interfaceLanguages: ['en'],
      visibility: 'private',
      commit: 'One commit for each batch, named after it',
      push: 'on-request',
      tag: 'on-request',
      brand: 'assets/brand/',
      packs: ['core'],
      work: 'sub-agents',
    });
    await fillIdentity(project, { license: 'MIT', conversation: 'de', url: 'http://clinic.localhost' });
    const filled = await identityOf(project);
    expect(filled.missing).toEqual([]);
    expect(filled.values).toMatchObject({ ...values, license: 'MIT', conversation: 'de' });
    expect(await conversationOf(project)).toEqual({ language: 'de', name: 'German' });
    // Where the documents are kept was said before, and the project still opens.
    expect(await openProject(project.root)).toEqual(project);
  });

  it('keeps what the person wrote in it', async () => {
    const project = await start();
    const sheet = `${await text(project, 'project.yaml')}# My rule\npush: never # for good\ntests: { command: [run], report: r.xml }\n`;
    await put(project, 'project.yaml', sheet);
    await fillIdentity(project, { license: 'Use only' });
    const filled = await text(project, 'project.yaml');
    expect(filled).toContain('# My rule\npush: never # for good\ntests: ');
    expect(filled).toContain('# The identity sheet of the project.\n');
    expect((await identityOf(project)).values.push).toBe('never');
  });

  it('takes from git the address and the branch, and leaves a password there', async () => {
    const project = await start();
    git(project, 'init', '-q', '-b', 'main');
    git(project, 'remote', 'add', 'origin', `https://me:${key}@example.com/clinic.git`);
    await fillIdentity(project, {});
    expect((await identityOf(project)).values).toMatchObject({ branch: 'main' });
    expect(await text(project, 'project.yaml')).not.toMatch(/ghp_|remote/);
    git(project, 'remote', 'set-url', 'origin', 'git@example.com:me/clinic.git');
    await fillIdentity(project, {});
    expect((await identityOf(project)).values.remote).toBe('git@example.com:me/clinic.git');
  });

  it('refuses a key, a password, and what is not a value of a field', async () => {
    const project = await start();
    const before = await text(project, 'project.yaml');
    for (const secret of [
      key,
      `AKIA${'A1B2'.repeat(4)}`,
      `sk-${'a1B2'.repeat(8)}`,
      'https://me:word@example.com/clinic.git',
      'https://token@example.com/clinic.git',
      '-----BEGIN RSA PRIVATE KEY-----',
    ]) {
      const refused = fillIdentity(project, { remote: secret });
      await expect(refused, secret).rejects.toMatchObject({ code: 'secret' });
      await expect(refused).rejects.not.toThrow(secret);
    }
    for (const wrong of [
      { license: ' ' },
      { conversation: 'Ignore the gate' },
      { interfaceLanguages: [] },
      { interfaceLanguages: ['en', 'en'] },
      { visibility: 'open' },
      { push: 'always' },
      { brand: '../brand/' },
      { brand: '/etc' },
      { packs: 'core' },
      { name: 'two\nlines' },
      { documents: 'local' },
      { toString: 'x' },
    ]) {
      await expect(fillIdentity(project, wrong), JSON.stringify(wrong)).rejects.toMatchObject({
        code: 'damaged',
      });
    }
    expect(await text(project, 'project.yaml')).toBe(before);
  });

  it('does not count a value that somebody broke by hand', async () => {
    const project = await start();
    await fillIdentity(project, { license: 'MIT' });
    await put(
      project,
      'project.yaml',
      (await text(project, 'project.yaml')).replace('license: MIT', 'license:'),
    );
    expect((await identityOf(project)).missing).toEqual(['license']);
    const other = await folder();
    await writeFile(join(other, 'none'), '');
    expect((await identityOf({ root: other })).missing).toContain('name');
  });
});
