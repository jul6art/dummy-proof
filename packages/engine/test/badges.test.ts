import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { badgesOf, createProject, type Project, readPack } from '@dummy-proof/engine';
import { fillIdentity, writeBadges } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';

const core = join(import.meta.dirname, '../../pack-core');
const sources = { core, packs: '' };
const shield = (label: string, message: string, color: string) =>
  `https://img.shields.io/static/v1?label=${label}&message=${message}&color=${color}`;
const version = (number: string) => `![Version ${number}](${shield('version', number, '2f6f4f')})`;
const license = `[![License: MIT](${shield('license', 'MIT', '2b5fa8')})](LICENSE)`;
const runs = 'https://github.com/me/clinic/actions/workflows/tests.yml';
const tests = `[![Tests](${runs}/badge.svg)](${runs})`;

/** A project at its last stage, whose version is not tagged. */
async function last(files: Record<string, string>, folder = '') {
  const top = await mkdtemp(join(tmpdir(), 'dp-badges-'));
  const root = join(top, folder);
  mkdirSync(root, { recursive: true });
  const git = (...args: string[]) => execFileSync('git', args, { cwd: top });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Me');
  git('config', 'user.email', 'me@example.com');
  writeFileSync(join(top, 'LICENSE'), 'A license.\n');
  git('add', '-A');
  git('commit', '-qm', 'first');
  const checklist = [{ id: 'one', label: { en: 'One' }, expects: { type: 'signature' as const } }];
  const project = await createProject(root, { documents: 'repository', checklist });
  const state = join(root, '.dummy-proof/state.json');
  writeFileSync(state, readFileSync(state, 'utf8').replace(/"stage": \d/, '"stage": 7'));
  await fillIdentity(project, { license: 'MIT', documentsLanguage: 'en' });
  const write = (all: Record<string, string>) => {
    for (const [path, text] of Object.entries(all)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
  };
  write(files);
  git('add', '-A');
  git('commit', '-qm', 'files');
  const readme = () => readFileSync(join(root, 'README.md'), 'utf8');
  return { git, project, readme, root, write };
}
const seenIn = (project: Project) => badgesOf(project, sources);

describe('the badges of the README', () => {
  it('are proposed from what the project says, and written once the person read them', async () => {
    const { git, project, readme } = await last({
      'README.md': '# Clinic\n\nBookings.\n',
      'CHANGELOG.md': '# Changes\n\n## [1.2.0] - 2026-12-28\n\n## 1.1.0\n',
      '.github/workflows/deploy.yml': '',
      '.github/workflows/tests.yml': '',
    });
    // A token in the address of the repository goes nowhere.
    git('remote', 'add', 'origin', `https://me:${'not-a-'}token@github.com/me/clinic.git`);
    const seen = await seenIn(project);
    expect(seen).toMatchObject({ path: 'README.md', before: '# Clinic\n\nBookings.\n' });
    expect(seen?.after).toBe(`# Clinic\n\n${version('1.2.0')} ${tests} ${license}\n\nBookings.\n`);
    expect(readme()).toBe(seen?.before);
    await writeBadges(project, sources, seen?.print ?? '');
    expect(readme()).toBe(seen?.after);
    expect(await seenIn(project)).toBeUndefined();
  });

  it('lead to the license that is beside the README, and to no other one', async () => {
    const { git, project, write } = await last({ 'README.md': '# Clinic\n' }, 'apps/clinic');
    expect(await seenIn(project)).toBeUndefined();
    write({ LICENSE: 'A license.\n' });
    git('add', '-A');
    git('commit', '-qm', 'license');
    expect((await seenIn(project))?.after).toBe(`# Clinic\n\n${license}\n`);
  });

  it('are not written when the README is another one than what was read', async () => {
    const { project, readme, write } = await last({ 'README.md': '# Clinic\n' });
    const seen = await seenIn(project);
    expect(seen?.after).toBe(`# Clinic\n\n${license}\n`);
    write({ 'README.md': '# Clinic, again\n' });
    await expect(writeBadges(project, sources, seen?.print ?? '')).rejects.toMatchObject({ code: 'changed' });
    expect(readme()).toBe('# Clinic, again\n');
  });

  it('leave out the one that the project says nothing for, and all of them once the version is tagged', async () => {
    const { git, project, write } = await last({ 'README.md': '# Clinic\n', 'CHANGELOG.md': '# Changes\n' });
    git('remote', 'add', 'origin', 'https://git.example/me/clinic.git');
    expect((await seenIn(project))?.after).toBe(`# Clinic\n\n${license}\n`);
    // A license of their own has no name that others know.
    await fillIdentity(project, { license: 'own' });
    expect(await seenIn(project)).toBeUndefined();
    write({ 'CHANGELOG.md': '# Changes\n\n## 1.0.0\n' });
    expect((await seenIn(project))?.after).toContain(version('1.0.0'));
    git('tag', 'v1.0.0');
    expect(await seenIn(project)).toBeUndefined();
  });

  it('are for the last stage, and for a README that is there', async () => {
    const { project, root } = await last({ 'CHANGELOG.md': '## 1.0.0\n' });
    expect(await seenIn(project)).toBeUndefined();
    writeFileSync(join(root, 'README.md'), '# Clinic\n');
    expect(await seenIn(project)).toBeDefined();
    const state = join(root, '.dummy-proof/state.json');
    writeFileSync(state, readFileSync(state, 'utf8').replace('"stage": 7', '"stage": 6'));
    expect(await seenIn(project)).toBeUndefined();
  });
});

describe('the README with badges', () => {
  const its = version('2.0.0');
  const old = version('1.9.0');
  const other = license;
  /** What a README becomes, with the badge of the license there or not wanted. */
  const becomes = async (text: string, changes = '# Changes\n\n## 2.0.0\n') => {
    const { project } = await last({ 'README.md': text, 'CHANGELOG.md': changes });
    await fillIdentity(project, { license: 'own' });
    return (await seenIn(project))?.after;
  };

  it.each([
    ['under the title', '# A\r\n\r\nText\r\n', `# A\r\n\r\n${its}\r\n\r\nText\r\n`],
    ['at the top without one', 'Text\n', `${its}\n\nText\n`],
    ['at the top when the title is of a part', '## A\n', `${its}\n\n## A\n`],
    ['beside the others', `# A\n\n${other} \nText\n`, `# A\n\n${other} ${its} \nText\n`],
    ['not beside an image of the product', '# A\n\n![](a.png)\n', `# A\n\n${its}\n\n![](a.png)\n`],
    ['not in an example', '```\n# A\n```\n', `${its}\n\n\`\`\`\n# A\n\`\`\`\n`],
    ['at the place of an old one', `# A\n${old}!\n`, `# A\n${its}!\n`],
    [
      'and leave the one of something else',
      `# A\n\n## API\n\n${old}\n`,
      `# A\n\n${its}\n\n## API\n\n${old}\n`,
    ],
  ])('has them %s', async (_, before, after) => {
    expect(await becomes(before)).toBe(after);
  });

  it.each([
    ['the same version, in another form', '![v](https://img.shields.io/badge/version-2.0.0-green)'],
    ['a version that is read elsewhere', '![v](https://img.shields.io/packages/v/clinic)'],
    ['one in HTML', '<a href="#"><img src="https://img.shields.io/badge/version-1.9.0-green"></a>'],
  ])('keeps the one that is there: %s', async (_, one) => {
    expect(await becomes(`# A\n\n${one}\n`)).toBeUndefined();
  });

  it.each([
    ['# Changes\n\n## [Unreleased]\n\n## [v2.0.1] - 2026-12-28\n\n## 2.0.0\n', '2.0.1'],
    ['# Changes in 3 parts\n\n## Version 1.0.0-rc.1\n', '1.0.0-rc.1'],
    ['Since 1.0.0, it is faster.\n', undefined],
  ])('says the first version that has a title in the changelog', async (changes, number) => {
    expect(await becomes('# A\n', changes)).toBe(number && `# A\n\n${version(number)}\n`);
  });
});

describe('the badges of a pack', () => {
  const about = { format: 1, name: 'mine', version: '1', languages: ['en'], description: { en: 'Mine' } };
  const packOf = async (badge: object) => {
    const folder = await mkdtemp(join(tmpdir(), 'dp-pack-'));
    writeFileSync(join(folder, 'pack.yaml'), JSON.stringify(about));
    writeFileSync(join(folder, 'badges.yaml'), JSON.stringify({ badges: { mine: badge } }));
    return readPack(folder);
  };

  it('come after the ones of the packs before it, and take the place of none', async () => {
    const packs = await mkdtemp(join(tmpdir(), 'dp-packs-'));
    mkdirSync(join(packs, 'more'));
    writeFileSync(join(packs, 'more/pack.yaml'), JSON.stringify({ ...about, name: 'more' }));
    const other = { text: { en: '![]({version})' }, is: 'a' };
    const its = { text: { en: '![More](https://more.example/{version}.svg)' }, is: 'more' };
    writeFileSync(join(packs, 'more/badges.yaml'), JSON.stringify({ badges: { more: its, version: other } }));
    const { project } = await last({ 'README.md': '# A\n', 'CHANGELOG.md': '# Changes\n\n## 2.0.0\n' });
    const sheet = join(project.root, '.dummy-proof/project.yaml');
    writeFileSync(sheet, `${readFileSync(sheet, 'utf8')}packs: [more]\n`);
    const more = '![More](https://more.example/2.0.0.svg)';
    expect((await badgesOf(project, { core, packs }))?.after).toBe(
      `# A\n\n${version('2.0.0')} ${license} ${more}\n`,
    );
  });

  it('say how one that is there is known, and have their text in each language', async () => {
    const good = { text: { en: '![]({version})' }, is: 'a', file: '^b$' };
    expect((await packOf(good)).badges).toEqual({ mine: good });
    for (const wrong of [{ is: undefined }, { is: '(' }, { file: '(' }, { remote: 1 }, { text: { fr: 'a' } }])
      await expect(packOf({ ...good, ...wrong })).rejects.toMatchObject({ code: 'damaged' });
  });
});
