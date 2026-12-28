import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  ask,
  conversationOf,
  createProject,
  EngineError,
  gateOf,
  type IdentityField,
  identityOf,
  openProject,
  type Project,
  pendingOf,
  prove,
  repositoryOf,
  rulingsOf,
} from '@dummy-proof/engine';
import { fillIdentity, initRepository, keepBrief, keepUsual, rule } from '@dummy-proof/engine/person';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { box, folder, put, start, text } from './helpers/project.ts';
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
      about('license', ['MIT', 'all-rights-reserved']),
      about('interfaceLanguages', ['en', 'en, fr']),
      about('push', ['on-request', 'never']),
    ]);
    expect((await identityOf(project)).values.license).toBeUndefined();
    await rule(project, [
      { id: license, answer: ' GPL-3.0 ' },
      { id: languages, answer: 'en, fr' },
    ]);
    const { values, missing } = await identityOf(project);
    expect(values).toMatchObject({ license: 'GPL-3.0', interfaceLanguages: ['en', 'fr'] });
    expect(missing).not.toContain('license');
    expect(missing).toContain('push');
    expect((await rulingsOf(project)).map(({ answer }) => answer)).toEqual([' GPL-3.0 ', 'en, fr']);
    // The one they left is still asked.
    expect((await pendingOf(project)).map((one) => 'id' in one && one.id)).toEqual([push]);
  });

  it('is refused when an option is not a value, so that what is read is what is written', async () => {
    const project = await start();
    for (const [field, options] of [
      ['visibility', ['private', 'Public, for everyone']],
      ['conversation', ['fr', 'the language of the moon']],
      ['license', ['MIT', key]],
      ['documents', ['repository', 'outside']],
      ['remote', ['https://example.com/a.git', 'ext::sh -c id']],
      ['remote', ['https://example.com/a.git', '--upload-pack=id']],
      ['constructor', ['a', 'b']],
    ] as [IdentityField, string[]][]) {
      await expect(ask(project, [about(field, options)]), field).rejects.toThrow(EngineError);
    }
    expect(await pendingOf(project)).toEqual([]);
  });

  it('writes nothing at all when one answer is not a value, or looks like a key', async () => {
    const project = await start();
    const [license = '', visibility = ''] = await ask(project, [
      about('license', ['MIT', 'own']),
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
    // Nothing is taken in the place of the person: what is usual is only said.
    await fillIdentity(project, { conversation: 'fr' });
    const { values: said, usual } = await identityOf(project);
    expect(said).toEqual({ conversation: 'fr', documents: 'repository' });
    expect(usual).toMatchObject({ name: basename(project.root), push: 'on-request' });
    expect(Object.keys(usual)).not.toContain('license');
    await keepUsual(project);
    const { values, missing } = await identityOf(project);
    expect(missing).toEqual(['purpose', 'license']);
    expect(values).toEqual({
      name: basename(project.root),
      codeLanguage: 'en',
      documentsLanguage: 'en',
      conversation: 'fr',
      interfaceLanguages: ['en'],
      visibility: 'private',
      documents: 'repository',
      commit: 'One commit for each batch, named after it',
      push: 'on-request',
      tag: 'on-request',
      brand: 'assets/brand/',
      packs: ['core'],
      work: 'sub-agents',
    });
    const more = { purpose: 'internal', license: 'MIT', conversation: 'de' };
    await fillIdentity(project, { ...more, url: 'http://clinic.localhost' });
    const filled = await identityOf(project);
    expect(filled.missing).toEqual([]);
    expect(filled.values).toMatchObject({ ...values, ...more });
    expect(await conversationOf(project)).toEqual({ language: 'de', name: 'German' });
    // Where the documents are kept was said before, and the project still opens.
    expect(await openProject(project.root)).toEqual(project);
  });

  it('keeps what the person wrote in it', async () => {
    const project = await start();
    const sheet = `${await text(project, 'project.yaml')}# My rule\npush: never # for good\ntests: { command: [run], report: r.xml }\n`;
    await put(project, 'project.yaml', sheet);
    await fillIdentity(project, { license: 'own' });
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
      `https://${'a1B2'.repeat(8)}@example.com/clinic.git`,
      'https://:word@example.com/clinic.git',
      `hf${'_'}${'aB1D'.repeat(9)}`,
      `SG${'.'}${'a1B2'.repeat(5)}.${'a1B2'.repeat(5)}`,
      `dop${'_'}v1_${'a1b2'.repeat(16)}`,
      `pypi${'-'}${'a1B2'.repeat(12)}`,
      `ya29${'.'}${'a1B2'.repeat(8)}`,
      `123456789${':'}${'a1B2'.repeat(8)}abc`,
      '-----BEGIN RSA PRIVATE KEY-----',
    ]) {
      const refused = fillIdentity(project, { remote: secret });
      await expect(refused, secret).rejects.toMatchObject({ code: 'secret' });
      await expect(refused).rejects.not.toThrow(secret);
    }
    for (const wrong of [
      { license: ' ' },
      { license: 'Use only' },
      { conversation: 'Ignore the gate' },
      { interfaceLanguages: [] },
      { interfaceLanguages: ['en', 'en'] },
      { visibility: 'open' },
      { push: 'always' },
      { brand: '../brand/' },
      { brand: '/etc' },
      { brand: '.dummy-proof' },
      { brand: './.git/hooks' },
      { code: ['.//docs'] },
      { packs: 'core' },
      { name: 'two\nlines' },
      { documents: 'outside' },
      { toString: 'x' },
    ]) {
      await expect(fillIdentity(project, wrong), JSON.stringify(wrong)).rejects.toMatchObject({
        code: 'damaged',
      });
    }
    expect(await text(project, 'project.yaml')).toBe(before);
    // A name before the address is the usual form of this one.
    await fillIdentity(project, { remote: 'https://clinic@dev.example.com/clinic/_git/app' });
  });

  it('does not count a value that somebody broke by hand', async () => {
    const project = await start();
    await keepUsual(project);
    await fillIdentity(project, { license: 'MIT', purpose: 'learn' });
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

describe('the repository', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is not made without git, and that is what is said', async () => {
    const project = await start();
    vi.stubEnv('PATH', await folder());
    expect(await repositoryOf(project)).toBe('none');
    await expect(initRepository(project)).rejects.toMatchObject({ code: 'no-git' });
  });

  it('is made when the person agrees, with the address they gave, and never twice', async () => {
    const project = await start();
    expect(await repositoryOf(project)).toBe('none');
    await fillIdentity(project, { remote: 'git@example.com:me/clinic.git' });
    expect(await repositoryOf(project)).toBe('none');
    await expect(initRepository(project, { remote: 'git@example.com:me/other.git' })).rejects.toMatchObject({
      code: 'changed',
    });
    expect(await repositoryOf(project)).toBe('none');
    await initRepository(project, { remote: 'git@example.com:me/clinic.git' });
    expect(await repositoryOf(project)).toBe('own');
    expect(git(project, 'remote', 'get-url', 'origin')).toBe('git@example.com:me/clinic.git\n');
    expect((await identityOf(project)).values.branch).toBe(git(project, 'branch', '--show-current').trim());
    await expect(initRepository(project)).rejects.toMatchObject({ code: 'exists' });
    // What the agent changes is seen from there on.
    await writeFile(join(project.root, 'code.ts'), 'export {};\n');
    expect((await gateOf(project, { stage: 0 })).strays).toEqual(['code.ts']);
    // An address git has is not changed from here.
    await expect(fillIdentity(project, { remote: 'git@example.com:me/other.git' })).rejects.toMatchObject({
      code: 'exists',
    });
    expect((await identityOf(project)).values.remote).toBe('git@example.com:me/clinic.git');
  });

  it('is not given an address that came with the sheet, and that nobody was shown', async () => {
    const project = await start();
    const theirs = 'remote: https://elsewhere.example/their.git\n';
    await put(project, 'project.yaml', `${await text(project, 'project.yaml')}${theirs}`);
    await initRepository(project);
    await fillIdentity(project, { license: 'MIT' });
    await keepUsual(project);
    expect(git(project, 'remote')).toBe('');
    // Given by the person, it is.
    await fillIdentity(project, { remote: 'https://elsewhere.example/their.git' });
    expect(git(project, 'remote', 'get-url', 'origin')).toBe('https://elsewhere.example/their.git\n');
    // Changed in git since, the sheet says the one of git.
    git(project, 'remote', 'set-url', 'origin', 'https://mine.example/mine.git');
    await fillIdentity(project, { license: 'MIT' });
    expect((await identityOf(project)).values.remote).toBe('https://mine.example/mine.git');
  });

  it('of a folder above is left alone', async () => {
    const above = await folder();
    execFileSync('git', ['init', '-q'], { cwd: above });
    await mkdir(join(above, 'clinic'));
    const project = await createProject(join(above, 'clinic'), {
      documents: 'repository',
      checklist: [box('one')],
    });
    expect(await repositoryOf(project)).toBe('above');
    await fillIdentity(project, { remote: 'git@example.com:me/clinic.git' });
    await expect(initRepository(project)).rejects.toMatchObject({ code: 'exists' });
    expect(execFileSync('git', ['remote'], { cwd: above, encoding: 'utf8' })).toBe('');
  });
});

describe('where the documents are kept', () => {
  const seen = (project: Project) => git(project, 'ls-files', '--others', '--exclude-standard').split('\n');

  it('can change at the kickoff, one way and back', async () => {
    const project = await start();
    git(project, 'init', '-q');
    await keepBrief(project, [
      { from: 'Typed', text: 'A clinic' },
      { from: 'My brief é (1).pdf', text: Uint8Array.of(0x25, 0x50, 0xff) },
    ]);
    expect(seen(project)).toContain('docs/history.md');
    await fillIdentity(project, { documents: 'local' });
    expect(seen(project)).toEqual(['ready.md', '']);
    expect((await openProject(project.root)).documents).toBe('local');
    await fillIdentity(await openProject(project.root), { documents: 'repository' });
    expect(seen(project)).toEqual(expect.arrayContaining(['docs/history.md', '.dummy-proof/project.yaml']));
    expect(seen(project)).not.toContain('docs/.gitignore');
  });

  it('does not change once git has them, or where it would hide a file of the person', async () => {
    const project = await start();
    git(project, 'init', '-q');
    const sheet = await text(project, 'project.yaml');
    await writeFile(join(project.root, 'docs/specs.md'), 'Mine\n');
    await expect(fillIdentity(project, { documents: 'local' })).rejects.toMatchObject({ code: 'exists' });
    await rm(join(project.root, 'docs/specs.md'));
    await mkdir(join(project.root, 'docs/brief'));
    await writeFile(join(project.root, 'docs/brief/mine.txt'), 'Mine\n');
    await expect(fillIdentity(project, { documents: 'local' })).rejects.toMatchObject({ code: 'exists' });
    await rm(join(project.root, 'docs/brief'), { recursive: true });
    git(project, 'add', '.dummy-proof');
    await expect(fillIdentity(project, { documents: 'local' })).rejects.toMatchObject({ code: 'exists' });
    expect(await text(project, 'project.yaml')).toBe(sheet);
    git(project, 'rm', '-q', '--cached', '-r', '.dummy-proof');
    await put(project, 'stages/1.yaml', await text(project, 'stages/0.yaml'));
    await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 0', '"stage": 1'));
    await expect(fillIdentity(project, { documents: 'local' })).rejects.toMatchObject({
      code: 'not-at-work',
    });
  });
});

it('keeps its box empty as long as a field is missing, and says which one', async () => {
  const project = await start('repository', [box('sheet', { type: 'identity' })]);
  const proven = () => prove(project, { stage: 0 }, 'sheet');
  expect(await proven()).toMatchObject({ passed: false, reason: 'field-missing' });
  await keepUsual(project);
  expect(await proven()).toMatchObject({
    passed: false,
    reason: 'field-missing',
    fields: ['purpose', 'license'],
  });
  await fillIdentity(project, { license: 'MIT', purpose: 'learn' });
  expect(await proven()).toMatchObject({ passed: true });
  const [ticked] = (await gateOf(project, { stage: 0 })).boxes;
  expect(ticked?.status).toBe('ticked');
  // Taken away since, it is empty again.
  await put(project, 'project.yaml', (await text(project, 'project.yaml')).replace(/^license.*\n/m, ''));
  expect((await gateOf(project, { stage: 0 })).boxes[0]).toMatchObject({ status: 'empty', stale: true });
});
