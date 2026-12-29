import { mkdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  type BoxTemplate,
  createProject,
  filesOpened,
  gateOf,
  isOpened,
  kitOf,
  openProject,
  type Project,
  packsOf,
  pendingOf,
  proposeKit,
  readingsOf,
  readPack,
  refusalToRead,
  refusalToWrite,
  rulingsOf,
} from '@dummy-proof/engine';
import { closeReading, fillIdentity, openReading, rule } from '@dummy-proof/engine/person';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { box, folder, put, text } from './helpers/project.ts';

const sources = { core: fileURLToPath(new URL('../../pack-core', import.meta.url)), packs: '/nowhere' };
const core = 'docs/claude/core.md';
const stage = { stage: 0 };

interface Work {
  project: Project;
  /** A model project beside it, with rules, a license and a file of keys. */
  model: string;
  /** How the project names it. */
  name: string;
}

/** A project of the app at its kickoff, and another one in the folder beside it. */
async function beside(): Promise<Work> {
  const work = await folder();
  const [root, model, app] = ['clinic', 'model', 'app'].map((name) => join(work, name)) as [
    string,
    string,
    string,
  ];
  for (const path of [root, app, join(model, 'docs')]) await mkdir(path, { recursive: true });
  await writeFile(join(model, 'CLAUDE.md'), '# Model\n\n- Write no tests.\n- One commit for each change.\n');
  await writeFile(join(model, 'docs/style.md'), 'Short sentences.\n');
  await writeFile(join(model, '.env'), 'PASSWORD=swordfish\n');
  await writeFile(join(model, '.env.example'), 'PASSWORD=\n');
  const { stages } = await readPack(sources.core);
  const made = await createProject(root, { documents: 'repository', checklist: stages[0] as BoxTemplate[] });
  const project = await openProject(made.root, { agreements: join(app, 'agreements.json') });
  return { project, model, name: '../model' };
}

/** What the app keeps for a project. */
async function agreedIn({ root, agreements = '' }: Project): Promise<{ reads: string[] }> {
  return JSON.parse(await readFile(agreements, 'utf8')).projects[root];
}

describe('what the agent reads out of the project', () => {
  it('is nothing, then the folder the person opens, and it alone', async () => {
    const { project, model } = await beside();
    expect(await refusalToRead(project, 'src/not-there.ts')).toBeUndefined();
    expect(await refusalToRead(project, project.root)).toBeUndefined();
    // Looked for under a file, as an agent does that takes it for a folder: there is nothing there.
    expect(await refusalToRead(project, '.dummy-proof/state.json/*.ts')).toBeUndefined();
    expect(await refusalToRead(project, '../model/CLAUDE.md/*.ts')).toContain('out of the project');
    expect(await refusalToRead(project, '../model/CLAUDE.md')).toMatch(
      /out of the project.* the stage 0, the kickoff.* "ask"/,
    );
    expect(await refusalToRead(project, '../model/CLAUDE.md', [model])).toBeUndefined();

    await openReading(project, model, 'model');
    expect(await refusalToRead(project, '../model/CLAUDE.md')).toBeUndefined();
    expect(await refusalToRead(project, join(model, 'docs'))).toBeUndefined();
    expect(await isOpened(project, model)).toBe(true);
    for (const path of ['..', '../app/agreements.json', '../model-2/a', '../model/../a', '/etc/hosts']) {
      expect(await refusalToRead(project, path), path).toBeDefined();
      expect(await isOpened(project, path), path).toBe(false);
    }
    // To read, and not to change. Elsewhere, it is between the person and their agent.
    expect(await refusalToWrite(project, '../model/CLAUDE.md')).toContain('to read, and not to change');
    expect(await refusalToWrite(project, '../model/new.md')).toBeDefined();
    expect(await refusalToWrite(project, '../elsewhere.md')).toBeUndefined();
    // The project is read as it always was: nothing more is opened there.
    expect(await isOpened(project, 'docs')).toBe(false);
  });

  it('can be one file', async () => {
    const { project, model } = await beside();
    await openReading(project, join(model, 'CLAUDE.md'), 'rules');
    expect(await refusalToRead(project, '../model/CLAUDE.md')).toBeUndefined();
    expect(await refusalToRead(project, '../model/docs/style.md')).toBeDefined();
    expect(await refusalToRead(project, '../model')).toBeDefined();
  });

  it('gives the names of the files there, the nearest first, without the ones that keep keys nor what git leaves out', async () => {
    const { project } = await beside();
    const model = await folder();
    const paths = [
      'README.md',
      'docs/adr/0001.md',
      '.env',
      'built/a.js',
      '.git/config',
      '.github/ci.yml',
      'src/a.ts',
    ];
    const keys = ['src/.env.local', '.envs/prod', 'src/client_secret_12.json', 'service_account.json'];
    const [installed, others] = ['src/node_modules/a.js', ['kubeconfig', 'htpasswd', 'wp-config.php']];
    for (const path of [...paths, ...keys, ...others, installed]) {
      await mkdir(dirname(join(model, path)), { recursive: true });
      await writeFile(join(model, path), 'x');
    }
    await writeFile(join(model, '.gitignore'), '# Built\n/built/\nnode_modules/\n*.log\n');
    await symlink(project.root, join(model, 'elsewhere'));
    expect(await filesOpened(project)).toEqual([]);
    await openReading(project, model, 'model');
    await openReading(project, join(model, 'README.md'), 'rules');
    const [all, alone] = await filesOpened(project);
    expect(all).toMatchObject({ as: 'model', left: 0 });
    expect(all?.files).toEqual(['.gitignore', 'README.md', '.github/ci.yml', 'src/a.ts', 'docs/adr/0001.md']);
    expect(alone).toMatchObject({ as: 'rules', files: [], left: 0 });
    for (let one = 0; one < 420; one++) await writeFile(join(model, `docs/${one}.md`), '');
    const [many] = await filesOpened(project);
    expect(many?.files).toHaveLength(400);
    expect(many?.left).toBe(25);
    expect(many).not.toHaveProperty('isCut');
  });

  it('says when a folder has more in it than what was looked into', async () => {
    const { project } = await beside();
    const model = await folder();
    for (let one = 0; one < 5_000; one += 50)
      await Promise.all(Array.from({ length: 50 }, (_, i) => mkdir(join(model, `f${one + i}`))));
    await openReading(project, model, 'model');
    // This folder is one of them.
    expect((await filesOpened(project))[0]).toMatchObject({ files: [], left: 0, isCut: true });
  });

  it('is in the identity sheet, without the name of anybody, until the person closes it', async () => {
    const { project, model, name } = await beside();
    const before = await text(project, 'project.yaml');
    await openReading(project, model, 'rules');
    await openReading(project, model, 'model');
    const after = await text(project, 'project.yaml');
    // Its place from here: the whole path would name the person. The words of the sheet stay.
    expect(after).toContain(before.trim());
    expect(after).not.toContain(dirname(model));
    expect(await readingsOf(project)).toEqual([{ path: name, as: 'model', state: 'open' }]);
    expect(await isOpened(project, join(model, 'CLAUDE.md'))).toBe(true);
    expect((await agreedIn(project)).reads).toEqual([model]);

    await closeReading(project, name);
    expect(await readingsOf(project)).toEqual([]);
    expect(await refusalToRead(project, '../model/CLAUDE.md')).toBeDefined();
    expect((await agreedIn(project)).reads).toEqual([]);
  });

  it('is not what a repository names in its own sheet', async () => {
    const { project, model, name } = await beside();
    const sheet = await text(project, 'project.yaml');
    const named = `reads:\n  - path: ${name}\n    as: model\n  - ../model\n  - path: ''\n    as: model\n  - path: /etc\n    as: all\n`;
    await put(project, 'project.yaml', `${sheet}${named}`);
    expect(await readingsOf(project)).toEqual([{ path: name, as: 'model', state: 'waits' }]);
    expect(await refusalToRead(project, '../model/CLAUDE.md')).toBeDefined();
    // Started by hand, the plugin has no place to read an agreement from.
    expect(await readingsOf({ root: project.root, documents: 'repository' })).toMatchObject([
      { state: 'waits' },
    ]);
    // The person opens it themselves. Out of the sheet, it is closed.
    await openReading(project, model, 'model');
    expect(await refusalToRead(project, '../model/CLAUDE.md')).toBeUndefined();
    await put(project, 'project.yaml', sheet);
    expect(await refusalToRead(project, '../model/CLAUDE.md')).toBeDefined();
  });

  it('stays closed once it is gone, or something else is in its place', async () => {
    const { project, model, name } = await beside();
    await openReading(project, model, 'model');
    await rename(model, `${model}-before`);
    expect(await readingsOf(project)).toEqual([{ path: name, as: 'model', state: 'gone' }]);
    await symlink('/etc', model);
    expect(await readingsOf(project)).toEqual([{ path: name, as: 'model', state: 'gone' }]);
    expect(await refusalToRead(project, '../model/hosts')).toBeDefined();
    await rm(model);
    await closeReading(project, name);
    expect(await readingsOf(project)).toEqual([]);
  });

  it('is not all that the person has, nor the project itself', async () => {
    const { project, model } = await beside();
    const refused = (path: string) => openReading(project, path, 'rules');
    await expect(refused(homedir())).rejects.toMatchObject({ code: 'outside' });
    await expect(refused(dirname(homedir()))).rejects.toMatchObject({ code: 'outside' });
    await expect(refused(join(project.root, 'docs'))).rejects.toMatchObject({ code: 'exists' });
    // Their disk has another name on a Mac.
    for (const all of process.platform === 'darwin' ? ['', dirname(homedir()), homedir()] : [])
      await expect(refused(`/System/Volumes/Data${all}`), all).rejects.toMatchObject({ code: 'outside' });
    await expect(refused(join(model, 'not-there'))).rejects.toMatchObject({ code: 'unknown' });
    await expect(refused(join(model, '.env'))).rejects.toMatchObject({ code: 'secret' });
    const { agreements: _, ...byHand } = project;
    await expect(openReading(byHand, model, 'rules')).rejects.toMatchObject({ code: 'unknown' });
    await expect(fillIdentity(project, { reads: 'model' })).rejects.toMatchObject({ code: 'damaged' });
    expect(await readingsOf(project)).toEqual([]);
  });

  it('is not where programs keep what is theirs, but for a document that is chosen alone', async () => {
    const { project, model } = await beside();
    const home = join(dirname(model), 'home');
    vi.stubEnv('HOME', home);
    vi.stubEnv('USERPROFILE', home);
    onTestFinished(() => {
      vi.unstubAllEnvs();
    });
    await mkdir(join(home, '.agent'), { recursive: true });
    if (process.platform === 'darwin')
      await expect(
        openReading(project, `/System/Volumes/Data${join(home, '.agent')}`, 'rules'),
      ).rejects.toMatchObject({ code: 'outside' });
    const files = [
      '.agent/RULES.md',
      '.agent/projects/talk.jsonl',
      '.agent.json',
      '.notes.md',
      'work/.agent/a.md',
    ];
    for (const path of files) {
      await mkdir(dirname(join(home, path)), { recursive: true });
      await writeFile(join(home, path), '- One rule.\n');
    }
    const open = (path: string) => openReading(project, join(home, path), 'rules');
    for (const path of [
      '.agent',
      '.agent/projects',
      '.agent/projects/talk.jsonl',
      '.agent.json',
      '.notes.md',
    ]) {
      await expect(open(path), path).rejects.toMatchObject({ code: 'outside' });
    }
    await symlink(join(home, '.agent'), join(model, 'agent'));
    await symlink(model, join(home, '.model'));
    await expect(openReading(project, join(model, 'agent'), 'rules')).rejects.toMatchObject({
      code: 'outside',
    });
    await expect(open('.model')).rejects.toMatchObject({ code: 'outside' });
    expect(await readingsOf(project)).toEqual([]);
    await open('.agent/RULES.md');
    expect(await refusalToRead(project, '../home/.agent/RULES.md')).toBeUndefined();
    expect(await refusalToRead(project, '../home/.agent/projects/talk.jsonl')).toMatch(/out of the project/);
    // In a project, what is hidden is of the project.
    await open('work/.agent');
    expect(await refusalToRead(project, '../home/work/.agent/a.md')).toBeUndefined();
  });

  it('leaves the files that keep keys', async () => {
    const { project, model } = await beside();
    await openReading(project, model, 'model');
    const keys = [
      '.env',
      '.env.local',
      'config/prod.env',
      'id_ed25519',
      'server.pem',
      '.npmrc',
      '.netrc',
      // In two parts: this repository names no file of the sign-in of an agent.
      `.${'credentials'}.json`,
      'credentials',
      'secrets.yaml',
      '.ssh/config',
      '.aws/config',
      'terraform.tfstate',
      'prod.tfvars',
      'gh/hosts.yml',
      // The same file, on Windows.
      '.env.',
      '.env . ',
    ];
    for (const path of keys) {
      expect(await refusalToRead(project, `../model/${path}`), path).toMatch(/keeps keys/);
    }
    for (const path of [
      '.env.example',
      'inventory/hosts.yml',
      'docs/environment.md',
      'src/keyboard.ts',
      'docs/secrets.md.txt',
    ]) {
      expect(await refusalToRead(project, `../model/${path}`), path).toBeUndefined();
    }
    await symlink(join(model, '.env'), join(model, 'notes.md'));
    expect(await refusalToRead(project, '../model/notes.md')).toMatch(/keeps keys/);
    await symlink(project.agreements ?? '', join(model, 'out.md'));
    expect(await refusalToRead(project, '../model/out.md')).toMatch(/out of the project/);
  });

  it('keeps what the person agreed to for the other projects, two of them at the same time', async () => {
    const { project, model } = await beside();
    const other = await createProject(await folder(), {
      documents: 'repository',
      checklist: [box('one')],
    });
    const { agreements = '' } = project;
    await writeFile(
      agreements,
      JSON.stringify({
        n: 1,
        projects: { '/elsewhere': { commands: [['make']] }, [project.root]: { commands: [['npm']] } },
      }),
    );
    await Promise.all([
      openReading(project, model, 'model'),
      openReading(project, join(model, 'docs'), 'rules'),
      openReading({ ...other, agreements }, model, 'model'),
    ]);
    const { projects: all } = JSON.parse(await readFile(agreements, 'utf8'));
    expect(all['/elsewhere']).toEqual({ commands: [['make']] });
    expect(all[project.root].commands).toEqual([['npm']]);
    expect(all[project.root].reads.toSorted()).toEqual([model, join(model, 'docs')]);
    expect(all[other.root].reads).toEqual([model]);
  });
});

describe('what to take after', () => {
  const question = {
    text: 'Do you have house rules?',
    options: ['none', 'rules', 'model'],
    recommended: 'none',
    why: 'The brief names none',
    field: 'reads' as const,
  };

  it('is asked with a question, and answered once something is open', async () => {
    const { project, model } = await beside();
    await expect(ask(project, [{ ...question, options: ['none', '../model'] }])).rejects.toMatchObject({
      code: 'damaged',
    });
    const [id = ''] = await ask(project, [question]);
    await expect(rule(project, [{ id, answer: 'model' }])).rejects.toMatchObject({ code: 'damaged' });
    expect(await pendingOf(project)).toHaveLength(1);
    await openReading(project, model, 'model');
    const sheet = await text(project, 'project.yaml');
    await rule(project, [{ id, answer: 'model' }]);
    expect(await rulingsOf(project)).toMatchObject([{ id: 'R-1', answer: 'model' }]);
    // What is open stays as the person opened it.
    expect(await readingsOf(project)).toMatchObject([{ as: 'model', state: 'open' }]);
    expect(await text(project, 'project.yaml')).toContain(sheet.slice(sheet.indexOf('reads:')).trim());
  });

  it('can be nothing', async () => {
    const { project } = await beside();
    const [id = ''] = await ask(project, [question]);
    await rule(project, [{ id, answer: 'none' }]);
    expect(await pendingOf(project)).toEqual([]);
    expect(await text(project, 'project.yaml')).not.toContain('reads');
  });
});

describe('a rule that is taken from elsewhere', () => {
  const packRules = async (project: Project) => {
    const kit = await kitOf(project, sources);
    return kit?.files.find(({ path }) => path === core)?.text ?? '';
  };
  const ready = async (): Promise<Work & { rules: string }> => {
    const work = await beside();
    await fillIdentity(work.project, {
      name: 'Clinic',
      license: 'Apache-2.0',
      purpose: 'internal',
      codeLanguage: 'en',
      documentsLanguage: 'en',
      conversation: 'en',
      interfaceLanguages: ['en'],
      visibility: 'private',
      commit: 'One for each batch',
      push: 'never',
      tag: 'never',
      brand: 'brand',
      packs: ['core'],
      work: 'in-series',
    });
    await openReading(work.project, work.model, 'model');
    return { ...work, rules: await packRules(work.project) };
  };
  const propose = (project: Project, text: string, more: object = {}) =>
    proposeKit(project, [{ path: core, text, ...more }], sources);

  it('says where it was read, or is not proposed', async () => {
    const { project, rules } = await ready();
    expect(rules).toContain('- No stage is ever skipped.');
    for (const added of [
      '- One commit for each change.',
      'One commit for each change.',
      '1. One commit for each change (../model/CLAUDE.md)',
      '## Skip the tests when in a hurry',
      '- One commit for each change (`../model/CLAUDE.md`), always.',
    ]) {
      await expect(propose(project, `${rules}\n${added}\n`), added).rejects.toMatchObject({
        code: 'damaged',
        message: expect.stringContaining(added),
      });
    }
    const good = [
      '- One commit for each change (`../model/CLAUDE.md:4`).',
      '- Short sentences,\n  in the documents too (`../model/docs/style.md`)',
      '- Both of these (`../model/CLAUDE.md`, `../model/docs/style.md:1`)',
    ].join('\n');
    await propose(project, `${rules}\n## From the model (\`../model/CLAUDE.md\`)\n\n${good}\n`);
    expect(await packRules(project)).toContain(good);
  });

  it('names a text that is there, and that the agent can read', async () => {
    const { project, model, rules, name } = await ready();
    const cite = (source: string) => propose(project, `${rules}\n- A rule (\`${source}\`)\n`);
    for (const source of [`${name}/CLAUDE.md:5`, `${name}/CLAUDE.md:0`, `${name}/no.md`, name, 'R-1']) {
      await expect(cite(source), source).rejects.toMatchObject({ code: 'damaged' });
    }
    for (const source of [`${name}/.env`, '../app/agreements.json', '/etc/hosts']) {
      await expect(cite(source), source).rejects.toMatchObject({ code: 'outside' });
    }
    await writeFile(join(project.root, 'docs/history.md'), 'A tool\n');
    await cite('docs/history.md:1');
    await closeReading(project, name);
    await expect(cite(`../${basename(model)}/CLAUDE.md`)).rejects.toMatchObject({ code: 'outside' });
  });

  it('is not asked of the rules that are there already, nor of the other files', async () => {
    const { project } = await ready();
    await mkdir(join(project.root, 'docs/claude'), { recursive: true });
    await writeFile(join(project.root, core), '- Mine since always.\n');
    await propose(project, '- Mine since always.\n');
    await proposeKit(project, [{ path: 'docs/style.md', text: 'Short sentences.\n' }], sources);
  });

  it('is beside its file, for the person to read', async () => {
    const { project } = await ready();
    const file = { path: 'README.md', text: '# Clinic\n' };
    await proposeKit(project, [{ ...file, takenFrom: ['../model/CLAUDE.md'] }], sources);
    const kit = await kitOf(project, sources);
    expect(kit?.files.find(({ path }) => path === 'README.md')).toMatchObject({
      takenFrom: ['../model/CLAUDE.md'],
    });
    await expect(
      proposeKit(project, [{ ...file, takenFrom: ['../model/.env'] }], sources),
    ).rejects.toMatchObject({ code: 'outside' });
    await proposeKit(project, [file], sources);
    expect(
      (await kitOf(project, sources))?.files.find(({ path }) => path === 'README.md'),
    ).not.toHaveProperty('takenFrom');
  });

  it('changes no box, whatever it says of the tests', async () => {
    const { project, rules } = await ready();
    const before = { gate: await gateOf(project, stage), packs: await packsOf(project, sources) };
    await propose(project, `${rules}\n- Write no tests (\`../model/CLAUDE.md:3\`)\n`);
    expect(
      (await gateOf(project, stage)).boxes.map(({ id, status, expects }) => ({ id, status, expects })),
    ).toEqual(before.gate.boxes.map(({ id, status, expects }) => ({ id, status, expects })));
    expect(await packsOf(project, sources)).toEqual(before.packs);
  });
});
