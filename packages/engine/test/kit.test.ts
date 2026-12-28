import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { devNull } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  advance,
  type BoxTemplate,
  createProject,
  gateOf,
  type Kit,
  kitOf,
  licenses,
  noteStrays,
  type Project,
  pendingOf,
  proposeKit,
  prove,
  readPack,
  refusalToRun,
  refusalToStop,
} from '@dummy-proof/engine';
import {
  approveKit,
  commitKit,
  fillIdentity,
  initRepository,
  keepBrief,
  keepLicense,
  keepUsual,
  sign,
} from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, folder, put, start, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';
import { spies } from './helpers/spies.ts';

const sources = {
  core: fileURLToPath(new URL('../../pack-core', import.meta.url)),
  packs: '/nowhere',
};
/** Written in two parts: what looks for keys in this repository would find one. */
const key = `ghp${'_'}${'a1B2'.repeat(9)}`;
const stage = { stage: 0 };

/** A project at the end of its kickoff: a repository, a brief and an identity sheet, and no file of its own. */
async function kickedOff(more: object = {}, root?: string): Promise<Project> {
  const { stages } = await readPack(sources.core);
  const project = await createProject(root ?? (await folder()), {
    documents: 'repository',
    checklist: stages[0] as BoxTemplate[],
  });
  await keepBrief(project, [{ from: 'Typed', text: 'A tool for clinics' }]);
  if (!(await stat(join(project.root, '.git')).catch(() => undefined))) await initRepository(project);
  // Not the ones of the machine that runs the tests.
  git(project, 'config', 'core.excludesFile', devNull);
  git(project, 'config', 'user.name', 'Somebody');
  git(project, 'config', 'user.email', 'somebody@example.com');
  git(project, 'config', 'commit.gpgsign', 'false');
  git(project, 'config', 'maintenance.auto', 'false');
  await keepUsual(project);
  await fillIdentity(project, { name: 'Clinic', purpose: 'internal', license: 'Apache-2.0', ...more });
  return project;
}

const propose = (project: Project, files: Parameters<typeof proposeKit>[1]) =>
  proposeKit(project, files, sources);
const shown = async (project: Project, holder?: string): Promise<Kit> => {
  const kit = await kitOf(project, sources, holder === undefined ? {} : { holder });
  if (!kit) throw new Error('No kit');
  return kit;
};
const fileIn = ({ files }: Kit, path: string) => files.find((one) => one.path === path);
const onDisk = (project: Project, path: string) => readFile(join(project.root, path), 'utf8');
const listed = (project: Project) =>
  git(project, 'ls-files', '-o', '-c', '--exclude-standard')
    .split('\n')
    .filter((name) => name && !name.startsWith('.dummy-proof/'))
    .sort();
/** Approves files of the kit as it is, all of them unless it is told otherwise. */
async function approve(project: Project, files?: string[], holder?: string): Promise<void> {
  const kit = await shown(project, holder);
  await approveKit(project, sources, {
    print: kit.print,
    files: files ?? kit.files.map(({ path }) => path),
    ...(holder === undefined ? {} : { holder }),
  });
}
const statusOf = async (project: Project, id: string) =>
  (await gateOf(project, stage)).boxes.find((one) => one.id === id);

const whole = [
  '.editorconfig',
  '.gitignore',
  'CLAUDE.md',
  'LICENSE',
  'README.md',
  'docs/claude/core.md',
  'docs/handoff.md',
];

describe('the starter kit', () => {
  it('waits for the identity sheet, and holds the files of the pack filled with it', async () => {
    const project = await kickedOff();
    const before = await text(project, 'project.yaml');
    await put(project, 'project.yaml', before.replace(/^license.*\n/m, ''));
    expect(await kitOf(project, sources)).toBeUndefined();
    expect(await kitOf(project, sources, { isDraft: true })).toBeUndefined();
    await put(project, 'project.yaml', before.replace(/^commit.*\n/m, ''));
    expect(await kitOf(project, sources)).toBeUndefined();
    expect((await kitOf(project, sources, { isDraft: true }))?.files.map(({ path }) => path)).toEqual(whole);
    await put(project, 'project.yaml', before);
    const kit = await shown(project);
    expect(kit.files.map(({ path }) => path)).toEqual(whole);
    expect(kit.files.every(({ state }) => state === 'new')).toBe(true);
    expect(fileIn(kit, 'README.md')?.text).toContain('# Clinic\n');
    expect(fileIn(kit, 'README.md')?.text).toContain('Apache-2.0: the whole text is in [`LICENSE`](LICENSE)');
    expect(fileIn(kit, 'CLAUDE.md')?.text).toContain('its commits: English.');
    for (const { text } of kit.files) expect(text).not.toMatch(/\{\{|\}\}/);
    expect(kit).toMatchObject({ message: 'Start the project', repository: 'own', isFirst: true });
    expect(kit.beside).toContain('docs/history.md');
    expect(kit.beside).toContain('.dummy-proof/project.yaml');
    expect(kit.beside).not.toContain('.dummy-proof/journal.jsonl');
  });

  it('is in the language of the documents, or in English when the pack has no other', async () => {
    const french = await kickedOff({
      documentsLanguage: 'fr-BE',
      codeLanguage: 'en',
      license: 'all-rights-reserved',
    });
    const kit = await shown(french, 'Quelqu’un');
    expect(fileIn(kit, 'README.md')?.text).toContain('en cours de planification');
    expect(fileIn(kit, 'CLAUDE.md')?.text).toContain('ses commits : anglais.');
    expect(fileIn(kit, 'LICENSE')?.text).toContain('Tous droits réservés.');
    expect(kit.message).toBe('Démarre le projet');
    await fillIdentity(french, { documentsLanguage: 'de' });
    expect(fileIn(await shown(french), 'CLAUDE.md')?.text).toContain('The documents: German.');
  });

  it('writes nothing in the project when the agent proposes, and shows what it proposed', async () => {
    const project = await kickedOff();
    const before = listed(project);
    const names = await propose(project, [
      { path: 'README.md', text: '# Clinic\n\nBookings, without a phone.\n' },
      { path: 'docs/claude/review.md', text: '# Review\n' },
    ]);
    expect(names).toEqual(['README.md', 'docs/claude/review.md']);
    expect(listed(project)).toEqual(before);
    const kit = await shown(project);
    expect(fileIn(kit, 'README.md')).toMatchObject({ from: 'agent', state: 'new' });
    expect(kit.files.map(({ path }) => path)).toEqual([...whole, 'docs/claude/review.md'].sort());
    // Again, in other words: the last ones are shown, and the other file stays.
    await propose(project, [{ path: 'README.md', text: '# Clinic, again\n' }]);
    expect(fileIn(await shown(project), 'README.md')?.text).toBe('# Clinic, again\n');
    expect(fileIn(await shown(project), 'docs/claude/review.md')).toBeDefined();
  });

  it('refuses the files that are not for the agent to propose, and says which', async () => {
    const project = await kickedOff();
    for (const [code, ...paths] of [
      [
        'outside',
        '../elsewhere',
        '/etc/hosts',
        '.git/hooks/pre-commit',
        'packages/a/.git/config',
        '.GIT/config',
      ],
      [
        'outside',
        '.dummy-proof/state.json',
        '.claude/settings.json',
        '.Claude/Settings.local.json',
        '.codex/config.toml',
      ],
      ['outside', 'docs/history.md', 'docs/brief/a.md', 'LICENSE', 'license.md', 'COPYING'],
      ['damaged', '', './README.md', 'a//b.md', 'docs/', 'a\nb', '.claude/commands/?.md', 'con.md', 'a./b'],
      // Their short names, on Windows.
      ['damaged', 'GIT~1/hooks/pre-commit', 'CLAUDE~1/settings.json', 'docs/HISTOR~1.MD'],
    ] as const) {
      for (const path of paths) {
        await expect(propose(project, [{ path, text: 'Text\n' }]), path).rejects.toMatchObject({ code });
      }
    }
    for (const [code, text] of [
      ['damaged', ' '],
      ['damaged', 'a\0b'],
      ['damaged', 'a'.repeat(100_001)],
      ['secret', `token: ${key}`],
    ]) {
      await expect(propose(project, [{ path: 'a.md', text: String(text) }])).rejects.toMatchObject({
        code,
      });
    }
    const two = ['a', 'a/b'].map((path) => ({ path, text: 'Text\n' }));
    await expect(propose(project, two)).rejects.toMatchObject({ code: 'damaged' });
    await expect(propose(project, [])).rejects.toMatchObject({ code: 'damaged' });
    // Nothing of a proposal that is refused is kept.
    await expect(
      propose(project, [
        { path: 'good.md', text: 'Text\n' },
        { path: '../bad.md', text: 'Text\n' },
      ]),
    ).rejects.toMatchObject({ code: 'outside' });
    expect((await shown(project)).files.map(({ path }) => path)).toEqual(whole);
  });

  it('finds the license in a file, and not in a folder with such a name', async () => {
    const project = await kickedOff();
    await mkdir(join(project.root, 'LICENSE-notes'));
    await writeFile(join(project.root, 'LICENSE-notes/a.md'), 'Notes\n');
    expect(fileIn(await shown(project), 'LICENSE')).toMatchObject({ from: 'license', state: 'new' });
  });

  it('looks again at what was kept: any program can write there', async () => {
    const project = await kickedOff();
    const kept = {
      '../bad.md': 'x',
      '.git/hooks/pre-commit': 'x',
      LICENSE: 'Do what you want\n',
      'LICENSE/a': 'x',
      'secret.md': key,
      'good.md': 'Text\n',
    };
    const asKept = Object.entries(kept).map(([path, text]) => [path, { text }]);
    const all = { ...Object.fromEntries(asKept), 'a.md': 'Text\n', 'b.md': { text: 1 }, 'c.md': null };
    await put(project, 'proofs/raw/kit.json', JSON.stringify(all));
    const kit = await shown(project);
    expect(kit.files.map(({ path }) => path)).toEqual([...whole, 'good.md'].sort());
    expect(fileIn(kit, 'LICENSE')?.text).toContain('Apache License');
    await put(project, 'proofs/raw/kit.json', 'not a file');
    expect((await shown(project)).files.map(({ path }) => path)).toEqual(whole);
  });

  it('is written as it was approved: the files that were ticked, and no other', async () => {
    const project = await kickedOff();
    await propose(project, [{ path: 'notes.md', text: 'Notes\n' }]);
    const before = listed(project);
    const chosen = ['LICENSE', 'README.md', 'docs/handoff.md'];
    const kit = await shown(project);
    await approve(project, chosen);
    expect(listed(project)).toEqual([...before, ...chosen].sort());
    for (const path of chosen) expect(await onDisk(project, path)).toBe(fileIn(kit, path)?.text);
    // What the person approved is not what the agent did.
    expect(await noteStrays(project)).toEqual([]);
    const [said] = (await text(project, 'person.jsonl'))
      .trim()
      .split('\n')
      .slice(-1)
      .map((one) => JSON.parse(one));
    expect(said).toMatchObject({ act: 'approve', by: 'the person', place: stage });
    expect(Object.keys(said.files)).toEqual(chosen);
    expect(Object.values(said.files).every((mark) => /^file [0-9a-f]{64}$/.test(String(mark)))).toBe(true);
    expect(await statusOf(project, 'starter-kit')).toMatchObject({ status: 'ticked' });
    expect(await statusOf(project, 'brief')).toMatchObject({ status: 'ticked' });
    expect(await statusOf(project, 'identity-sheet')).toMatchObject({ status: 'ticked' });
    // Nobody tried to prove the one that waits for the commit.
    expect((await statusOf(project, 'license'))?.last).toBeUndefined();
  });

  it('shows what would change in a file of the person, and leaves it as it is without their approval', async () => {
    const root = await folder();
    const mine = '# Mine\r\n\r\nWith its own ends of line  ';
    await writeFile(join(root, 'README.md'), mine);
    const project = await kickedOff({}, root);
    expect(fileIn(await shown(project), 'README.md')).toMatchObject({ state: 'changed', before: mine });
    await approve(project, ['LICENSE', 'CLAUDE.md']);
    expect(await onDisk(project, 'README.md')).toBe(mine);
    await approve(project, ['LICENSE', 'CLAUDE.md', 'README.md']);
    expect(await onDisk(project, 'README.md')).toContain('# Clinic\n');
    expect(fileIn(await shown(project), 'README.md')?.state).toBe('same');
  });

  it('writes nothing over what is not a text, nor through a link', async () => {
    const root = await folder();
    await mkdir(join(root, 'README.md'));
    await writeFile(join(root, '.editorconfig'), Uint8Array.of(0xff, 0xfe));
    await writeFile(join(root, 'elsewhere.md'), 'Mine\n');
    await symlink('elsewhere.md', join(root, 'CLAUDE.md'));
    const project = await kickedOff({}, root);
    const kit = await shown(project);
    for (const path of ['README.md', '.editorconfig', 'CLAUDE.md']) {
      expect(fileIn(kit, path)?.state, path).toBe('taken');
      await expect(approve(project, [path]), path).rejects.toMatchObject({ code: 'exists' });
    }
    expect(await onDisk(project, 'elsewhere.md')).toBe('Mine\n');
  });

  it('has git look for keys before a commit made by hand, once the person approved it', async () => {
    const hook = '.git/hooks/pre-commit';
    const guard: [string, string] = [process.execPath, "/nowhere/it's $HOME/guard.mjs"];
    const project = await kickedOff();
    const seen = async (more: object = { guard }) => (await kitOf(project, { ...sources, ...more })) as Kit;
    expect(fileIn(await seen({}), hook)).toBeUndefined();
    const kit = await seen();
    const file = fileIn(kit, hook);
    expect(file).toMatchObject({ from: 'git', state: 'new' });
    expect(file?.text).toContain(`program='/nowhere/it'\\''s $HOME/guard.mjs'`);
    const files = kit.files.map(({ path }) => path);
    await approveKit(project, { ...sources, guard }, { print: kit.print, files });
    expect((await stat(join(project.root, hook))).mode & 0o111).toBe(0o111);
    // It is on this computer only: the approval, the box and the commit are about the others.
    expect((await statusOf(project, 'starter-kit'))?.status).toBe('ticked');
    expect(await text(project, 'person.jsonl')).not.toContain('pre-commit');
    // Without the program, the commit is made, and it is said.
    await commitKit(project, { ...sources, guard }, 'The start');
    expect(git(project, 'log', '--format=%s')).toBe('The start\n');
    // The one of the person stays theirs, and so does the folder they keep theirs in.
    await writeFile(join(project.root, hook), '#!/bin/sh\nmake lint\n');
    expect(fileIn(await seen(), hook)?.state).toBe('taken');
    git(project, 'config', 'core.hooksPath', 'tools/hooks');
    expect(fileIn(await seen(), hook)).toBeUndefined();
    git(project, 'config', '--unset', 'core.hooksPath');
    await fillIdentity(project, { gates: ['none'] });
    expect(fileIn(await seen(), hook)).toBeUndefined();
  });

  it('is approved as it was shown, or not at all', async () => {
    const project = await kickedOff();
    const { print } = await shown(project);
    const files = ['LICENSE', 'README.md'];
    await propose(project, [{ path: 'README.md', text: 'Other words\n' }]);
    await expect(approveKit(project, sources, { print, files })).rejects.toMatchObject({ code: 'changed' });
    const { print: now } = await shown(project);
    await writeFile(join(project.root, 'README.md'), 'Since\n');
    await expect(approveKit(project, sources, { print: now, files })).rejects.toMatchObject({
      code: 'changed',
    });
    const { print: last } = await shown(project);
    for (const [code, wrong] of [
      ['damaged', []],
      ['unknown', ['LICENSE', 'other.md']],
    ] as const) {
      const given = { print: last, files: [...wrong] };
      await expect(approveKit(project, sources, given)).rejects.toMatchObject({ code });
    }
    expect(listed(project)).toEqual(['README.md', 'docs/history.md']);
    expect(await text(project, 'person.jsonl')).toBe('');
  });

  it('is to approve again once a file of it has changed', async () => {
    const project = await kickedOff();
    await approve(project);
    const waits = async () =>
      (await pendingOf(project)).flatMap((one) => ('kit' in one ? [one.kit.box] : []));
    expect(await waits()).toEqual(['license']);
    await writeFile(join(project.root, 'CLAUDE.md'), '# Mine\n');
    expect(await statusOf(project, 'starter-kit')).toMatchObject({ status: 'empty', stale: true });
    expect(await waits()).toEqual(['license', 'starter-kit']);
    const again = await prove(project, stage, 'starter-kit');
    expect(again).toMatchObject({ passed: false, reason: 'not-approved', files: ['CLAUDE.md'] });
    // Theirs is kept, and is not a part of what they approve.
    await approve(
      project,
      whole.filter((path) => path !== 'CLAUDE.md'),
    );
    expect(await onDisk(project, 'CLAUDE.md')).toBe('# Mine\n');
    expect(await statusOf(project, 'starter-kit')).toMatchObject({ status: 'ticked' });
  });

  it('is not of the agent to approve: neither its proof nor its box can say it', async () => {
    const project = await kickedOff();
    expect(await prove(project, stage, 'starter-kit')).toMatchObject({
      passed: false,
      reason: 'not-approved',
    });
    expect((await prove(project, stage, 'starter-kit')).files).toBeUndefined();
  });

  it('waits for the person once the agent has asked all that is for it to ask', async () => {
    const { stages } = await readPack(sources.core);
    const project = await createProject(await folder(), {
      documents: 'repository',
      checklist: stages[0] as BoxTemplate[],
    });
    await keepBrief(project, [{ from: 'Typed', text: 'A tool for clinics' }]);
    await prove(project, stage, 'brief');
    const { push, ...most } = {
      license: 'MIT',
      purpose: 'internal',
      visibility: 'private',
      conversation: 'en',
      documentsLanguage: 'en',
      codeLanguage: 'en',
      interfaceLanguages: ['en'],
      push: 'on-request',
    };
    await fillIdentity(project, most);
    // One is left for it to ask.
    expect(await refusalToStop(project)).toContain('- identity-sheet: ');
    await fillIdentity(project, { push });
    // The others are filled in the app, and so is the first commit made.
    expect((await gateOf(project, stage)).missing).toEqual(['identity-sheet', 'license', 'starter-kit']);
    expect(await refusalToStop(project)).toBeUndefined();
    // Nothing is left to fill, and they have the kit to approve: the app proves the sheet with it.
    await keepUsual(project);
    expect((await gateOf(project, stage)).missing).toEqual(['identity-sheet', 'license', 'starter-kit']);
    expect(await refusalToStop(project)).toBeUndefined();
  });

  it('is over after the kickoff', async () => {
    const project = await start('repository', [box('one')]);
    await prove(project, stage, 'one');
    await sign(project, (await gateOf(project, stage)).print);
    await advance(project, [box('two')]);
    expect(await kitOf(project, sources)).toBeUndefined();
    const about = { print: '', files: ['README.md'] };
    await expect(approveKit(project, sources, about)).rejects.toMatchObject({ code: 'not-at-work' });
    await expect(commitKit(project, sources, 'Start')).rejects.toMatchObject({ code: 'not-at-work' });
    const files = [{ path: 'README.md', text: 'Text\n' }];
    await expect(propose(project, files)).rejects.toMatchObject({ code: 'not-at-work' });
  });
});

describe('the license', () => {
  it('is the text of the one that was chosen, and says who holds the rights where it has a blank for it', async () => {
    const project = await kickedOff();
    const year = new Date().getFullYear();
    for (const license of licenses) {
      if (license === 'own') continue;
      await fillIdentity(project, { license });
      const kit = await shown(project);
      const named = license === 'MIT' || license === 'all-rights-reserved';
      expect(kit.needs, license).toBe(named ? 'holder' : undefined);
      const its = fileIn(await shown(project, "O'Neil & $1 Sons"), 'LICENSE')?.text ?? '';
      const name = license === 'all-rights-reserved' ? `${license}.en` : license;
      const official = await readFile(join(sources.core, `licenses/${name}.txt`), 'utf8');
      expect(its.includes(`${year} O'Neil & $1 Sons`), license).toBe(named);
      if (named) {
        expect(its).toBe(official.replace('<year> <copyright holders>', () => `${year} O'Neil & $1 Sons`));
        await expect(approve(project, ['LICENSE'])).rejects.toMatchObject({ code: 'damaged' });
      } else expect(its).toBe(official);
    }
    for (const holder of ['a\nb', 'a'.repeat(201), key]) {
      await expect(kitOf(project, sources, { holder }), holder).rejects.toMatchObject({ code: 'damaged' });
    }
  });

  it('keeps the name of who holds the rights in its file, and nowhere else', async () => {
    const project = await kickedOff({ license: 'MIT' });
    await approve(project, undefined, 'Somebody Else');
    await commitKit(project, sources, 'Start');
    expect(git(project, 'grep', '-l', 'Somebody Else', 'HEAD').trim()).toBe('HEAD:LICENSE');
    // Signed, it does not ask for the name again. It would for another one.
    expect(await shown(project)).toMatchObject({ license: 'MIT' });
    expect((await shown(project)).needs).toBeUndefined();
    expect(fileIn(await shown(project, 'Another'), 'LICENSE')?.state).toBe('changed');
    for (const file of ['journal.jsonl', 'person.jsonl', 'project.yaml']) {
      expect(await text(project, file)).not.toContain('Somebody Else');
    }
  });

  it('can be a text of the person, word for word', async () => {
    const project = await kickedOff({ license: 'own' });
    expect((await shown(project)).needs).toBe('text');
    await expect(approve(project, ['LICENSE'])).rejects.toMatchObject({ code: 'damaged' });
    for (const [code, wrong] of [
      ['damaged', ' '],
      ['damaged', 'a\0b'],
      ['secret', key],
    ]) {
      await expect(keepLicense(project, String(wrong))).rejects.toMatchObject({ code });
    }
    const mine = 'Be kind.\r\n\r\n<year> stays as it is  ';
    await keepLicense(project, mine);
    expect((await shown(project)).needs).toBeUndefined();
    await approve(project);
    expect(await onDisk(project, 'LICENSE')).toBe(mine);
  });

  it('goes in the file that has one already, and a text of the person that is there is theirs', async () => {
    const root = await folder();
    await writeFile(join(root, 'LICENSE.md'), 'Mine\n');
    const project = await kickedOff({ license: 'own' }, root);
    const kit = await shown(project);
    expect(kit.needs).toBeUndefined();
    expect(fileIn(kit, 'LICENSE.md')).toMatchObject({ state: 'same', text: 'Mine\n' });
    expect(fileIn(kit, 'README.md')?.text).toContain('[`LICENSE.md`](LICENSE.md)');
    await fillIdentity(project, { license: 'MPL-2.0' });
    expect(fileIn(await shown(project), 'LICENSE.md')).toMatchObject({ state: 'changed', before: 'Mine\n' });
  });
});

describe('the first commit', () => {
  it('has the message of the person, to the last sign, and what they approved', async () => {
    const project = await kickedOff();
    await approve(project);
    // Their own work, that they staged: it is not in this commit, and stays staged.
    await writeFile(join(project.root, 'mine.txt'), 'Mine\n');
    git(project, 'add', 'mine.txt');
    const message = '  first blood 🩸\n\n# not a comment\n\n\n"quotes" $HOME `date`  ';
    await commitKit(project, sources, message);
    expect(git(project, 'log', '-1', '--format=%B')).toBe(`${message}\n\n`);
    const committed = git(project, 'ls-tree', '-r', '--name-only', 'HEAD').trim().split('\n');
    expect(committed).toEqual(
      expect.arrayContaining([...whole, 'docs/history.md', '.dummy-proof/project.yaml']),
    );
    expect(committed).not.toContain('mine.txt');
    expect(committed).not.toContain('.dummy-proof/journal.jsonl');
    expect(git(project, 'diff', '--cached', '--name-only').trim()).toBe('mine.txt');
    expect(await statusOf(project, 'license')).toMatchObject({ status: 'ticked' });
    expect(await gateOf(project, stage)).toMatchObject({ missing: [], strays: ['mine.txt'] });
    expect(await pendingOf(project)).toEqual([]);
  });

  it('leaves out what the project keeps out of its repository', async () => {
    const project = await kickedOff({ documents: 'local' });
    const local = { ...project, documents: 'local' as const };
    expect((await shown(local)).beside).toEqual([]);
    await approve(local);
    await commitKit(local, sources, 'Start');
    expect(git(project, 'ls-tree', '-r', '--name-only', 'HEAD').trim().split('\n').sort()).toEqual(
      whole.filter((path) => path !== 'docs/handoff.md'),
    );
  });

  it('is not made without a license, a message, or the approval of the person', async () => {
    const project = await kickedOff();
    await expect(commitKit(project, sources, 'Start')).rejects.toMatchObject({ code: 'unsigned' });
    await approve(project, ['README.md']);
    await expect(commitKit(project, sources, 'Start')).rejects.toMatchObject({ code: 'closed' });
    await approve(project);
    // The last approval is the one that counts, even when the one before still holds.
    expect((await statusOf(project, 'starter-kit'))?.last?.files).toEqual(whole);
    await expect(commitKit(project, sources, ' ')).rejects.toMatchObject({ code: 'damaged' });
    await expect(commitKit(project, sources, key)).rejects.toMatchObject({ code: 'secret' });
    await writeFile(join(project.root, 'README.md'), 'Since\n');
    await expect(commitKit(project, sources, 'Start')).rejects.toMatchObject({ code: 'unsigned' });
    expect(() => git(project, 'rev-parse', '--verify', '-q', 'HEAD')).toThrow();
  });

  it('is not the one of what the person staged, when git keeps none of what they approved', async () => {
    const project = await kickedOff({ documents: 'local' });
    await approve(project);
    await commitKit(project, sources, 'Start');
    await approve(project, ['docs/handoff.md']);
    await writeFile(join(project.root, 'mine.txt'), 'Mine\n');
    git(project, 'add', 'mine.txt');
    await expect(commitKit(project, sources, 'Again')).rejects.toMatchObject({ code: 'git' });
    expect(git(project, 'log', '--format=%s').trim()).toBe('Start');
    expect(git(project, 'diff', '--cached', '--name-only').trim()).toBe('mine.txt');
  });

  it.skipIf(process.platform === 'win32')(
    'runs nothing for a repository inside, with something to commit or nothing',
    async () => {
      const project = await kickedOff();
      const { spy, seen } = await spies();
      const inside = { ...project, root: join(project.root, 'kept') };
      await mkdir(inside.root);
      git(inside, 'init', '-q');
      await writeFile(join(inside.root, 'a.txt'), 'a\n');
      git(inside, 'add', 'a.txt');
      git(inside, '-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-qm', 'Inside');
      git(inside, 'config', 'filter.spy.clean', await spy('kept'));
      await writeFile(join(inside.root, '.git/info/attributes'), '* filter=spy\n');
      git(project, '-c', 'advice.addEmbeddedRepo=false', 'add', 'kept');
      await approve(project);
      await commitKit(project, sources, 'Start');
      git(project, 'commit', '-qm', 'With another one');
      await writeFile(join(inside.root, 'a.txt'), 'b\n');
      // The proof of the license came after the first one.
      await commitKit(project, sources, 'Its proof');
      await expect(commitKit(project, sources, 'Again')).rejects.toMatchObject({ code: 'git' });
      expect(await seen()).toEqual([]);
      spawnSync('git', ['commit', '-m', 'Again'], { cwd: project.root, timeout: 5_000 });
      expect(await seen()).toEqual(['kept']);
    },
  );

  it('says when git did not make it', async () => {
    const project = await kickedOff();
    await approve(project);
    await writeFile(join(project.root, '.git/index.lock'), '');
    await expect(commitKit(project, sources, 'Start')).rejects.toMatchObject({ code: 'git' });
    await rm(join(project.root, '.git/index.lock'));
    await commitKit(project, sources, 'Start');
    expect(await statusOf(project, 'license')).toMatchObject({ status: 'ticked' });
  });

  it('is where the license is looked for, and a later one does not do', async () => {
    const project = await kickedOff();
    const proven = () => prove(project, stage, 'license');
    expect(await proven()).toMatchObject({ passed: false, reason: 'no-commit' });
    await writeFile(join(project.root, 'a.txt'), 'a\n');
    git(project, 'add', 'a.txt');
    git(project, 'commit', '-qm', 'Without');
    expect(await proven()).toMatchObject({ passed: false, reason: 'no-license-at-first' });
    await approve(project);
    await commitKit(project, sources, 'With');
    expect(await proven()).toMatchObject({ passed: false, reason: 'no-license-at-first' });
    git(project, 'update-ref', '-d', 'HEAD');
    git(project, 'commit', '-qm', 'Again');
    expect(await proven()).toMatchObject({ passed: true, files: ['LICENSE'] });
  });

  it('was there before the project: git only has to follow a license', async () => {
    const root = await folder();
    const there = { root } as Project;
    git(there, 'init', '-q');
    await writeFile(join(root, 'a.txt'), 'a\n');
    git(there, 'add', 'a.txt');
    git(there, '-c', 'user.name=a', '-c', 'user.email=a@example.com', 'commit', '-qm', 'Before');
    const project = await kickedOff({}, root);
    expect(await prove(project, stage, 'license')).toMatchObject({ passed: false, reason: 'no-license' });
    expect((await shown(project)).isFirst).toBe(false);
    await approve(project);
    await commitKit(project, sources, 'Bring the kit');
    expect(await statusOf(project, 'license')).toMatchObject({ status: 'ticked' });
    expect(git(project, 'log', '--format=%s').trim()).toBe('Bring the kit\nBefore');
  });

  it('is refused to the agent as long as no license is staged', async () => {
    const project = await kickedOff();
    const commits = [
      'git commit -m "Start"',
      'git add . && git commit -am start',
      'git -c user.name=a -C . --no-pager commit',
      'git -c user.name="A person" -c user.email=\'a b\' commit -m "One more"',
      'git --git-dir .git commit --allow-empty -m a',
      'GIT_EDITOR=true git   commit',
      '/usr/bin/git commit',
      'cd docs; (git commit)',
      'if true; then git commit; fi',
      'sh -c "git commit -m a"',
      "bash -lc 'git commit'",
      'true\ngit commit',
    ];
    for (const command of commits) expect(await refusalToRun(project, command), command).toContain('license');
    const others = [
      'git status',
      'git log --grep commit',
      'git commit-graph write',
      'git commit --help',
      'git commit -h',
      'echo commit',
      'grep -r "git commit" README.md',
      'echo run git commit later',
    ];
    for (const command of others) {
      expect(await refusalToRun(project, command), command).toBeUndefined();
    }
    await approve(project, ['LICENSE']);
    expect(await refusalToRun(project, commits[0] ?? '')).toContain('license');
    git(project, 'add', 'LICENSE');
    for (const command of commits) expect(await refusalToRun(project, command), command).toBeUndefined();
    git(project, 'commit', '-qm', 'Start');
    git(project, 'rm', '-q', '--cached', 'LICENSE');
    expect(await refusalToRun(project, commits[0] ?? '')).toBeUndefined();
  });
});
