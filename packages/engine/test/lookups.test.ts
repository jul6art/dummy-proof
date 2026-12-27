import { mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  addWorkaround,
  gateOf,
  isLookDue,
  type Lookup,
  type Lookups,
  leftForAgent,
  lookUp,
  lookupCommand,
  noteStrays,
  type Project,
  planBatches,
  prove,
  readPack,
  removeWorkaround,
  standingOf,
  startBatch,
  waitingIn,
  workaroundsOf,
} from '@dummy-proof/engine';
import { agree } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, folder, put, text } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';

const core = join(import.meta.dirname, '../../pack-core');
/** What the program says is in a file: the test writes it, and the program only reads. It is told where the project is. */
const says =
  'process.stdout.write(require("node:fs").readFileSync(process.env.LOOKED+"/"+process.argv[1]+".txt","utf8"))';
const label = { en: 'What a file says', fr: 'Ce que dit un fichier' };
const lookups: Lookups = {
  version: { label, command: [process.execPath, '-e', says, '{what}'], what: '[a-z]+', until: 'version' },
  ticket: {
    label,
    command: [process.execPath, '-e', says, '{what}'],
    what: '[a-z]+',
    at: 'state',
    until: 'CLOSED',
  },
  broken: {
    label,
    command: [process.execPath, '-e', 'process.exit(3)', '{what}'],
    what: '[a-z]+',
    until: 'version',
  },
  missing: { label, command: ['no-such-program-here', '{what}'], what: '[a-z]+', until: 'version' },
  slow: {
    label,
    command: [process.execPath, '-e', 'setInterval(()=>{},9)', '{what}'],
    what: '[a-z]+',
    until: 'version',
  },
  // A pack that says nothing of what it can be asked.
  open: { label, command: [process.execPath, '-e', says, '{what}'], what: '.+', until: 'version' },
  // Where it is run, as the number of a version.
  where: {
    label,
    command: [
      process.execPath,
      '-e',
      'process.stdout.write(process.cwd().startsWith(process.env.LOOKED)?"1.0":"2.0")',
      '{what}',
    ],
    what: '[a-z]+',
    until: 'version',
  },
};
const register = 'docs/workarounds.md';
const pinned = {
  what: 'Cache extension pinned to a commit',
  files: ['docker/Dockerfile'],
  trace: 'cache@4f2a',
  why: 'No version of it reads the new language',
  remove: 'Take the published version, and remove the pin',
  check: 'A version is published',
};

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}
const isLookup = (lookup: Lookup) => lookupCommand(lookups, lookup);
const add = (project: Project, more: object = {}) => addWorkaround(project, { ...pinned, ...more }, isLookup);

/** A project with a batch at work, and a place out of it where the person agrees. */
async function atWork(): Promise<Project> {
  const { root } = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
  const project: Project = {
    root,
    documents: 'repository',
    agreements: join(await folder(), 'agreements.json'),
  };
  await write(project, 'docker/Dockerfile', 'FROM base\nRUN install cache@4f2a\n');
  git(project, 'add', '-A', '--', 'docker');
  git(project, 'commit', '-qm', 'Before');
  const state = JSON.parse(await text(project, 'state.json'));
  await put(project, 'state.json', JSON.stringify({ ...state, stage: 4 }));
  await planBatches(project, [{ id: 'slots', adr: 'docs/adr/0001.md', tests: ['test/a.js'] }]);
  await startBatch(project, 'slots', [{ ...box('workarounds'), expects: { type: 'workarounds' } }]);
  await noteStrays(project);
  return project;
}
/** The person agrees to all that waits for them: the packs are the one that ships, and these programs. */
async function agreed(project: Project): Promise<void> {
  const packs = await folder();
  await write(
    { root: packs } as Project,
    'pack.yaml',
    'format: 1\nname: core\nversion: "1"\nlanguages: [en, fr]\ndescription: { en: a, fr: b }\n',
  );
  await write({ root: packs } as Project, 'lookups.yaml', JSON.stringify({ lookups }));
  const sources = { core: packs, packs };
  const waiting = await waitingIn(project, sources);
  expect(await agree(project, sources, waiting?.print ?? '')).toBe(true);
  expect(await waitingIn(project, sources)).toBeUndefined();
}
const look = async (project: Project) => {
  const env = { ...process.env, LOOKED: await realpath(project.root) };
  return Object.fromEntries((await lookUp(project, lookups, { env })).map(({ id, looked }) => [id, looked]));
};

describe('what a workaround waits for', () => {
  it('is ready to go once a version as new is out, and in place before that', async () => {
    const project = await atWork();
    await add(project, { lookup: { by: 'version', what: 'cache', until: '2.4.0' } });
    await agreed(project);
    for (const [out, state, said] of [
      ['1.0.0 2.3.9', 'in-place', '2.3.9'],
      // One that is not out for everybody is not out.
      ['2.3.9 2.4.0-rc.1 3.0.0-beta', 'in-place', '2.3.9'],
      // Another product of the same place.
      ['2.3.9 core-9.0.0', 'in-place', '2.3.9'],
      ['v2.3.9\nv2.4.0', 'ready', 'v2.4.0'],
      ['"2.4", "2.10.1", "2.9.0"', 'ready', '2.10.1'],
      // The date of a build is not a version, however big it is.
      ['2.3.9 20231115 v2024.01', 'in-place', '2.3.9'],
    ]) {
      await write(project, 'cache.txt', String(out));
      expect((await look(project))['W-1'], out).toMatchObject({ state, said });
    }
  });

  it('is waited for by its date when the versions are dates', async () => {
    const project = await atWork();
    await add(project, { lookup: { by: 'version', what: 'cache', until: '2024.06' } });
    await agreed(project);
    await write(project, 'cache.txt', '2024.01 9.9.9');
    expect((await look(project))['W-1']).toMatchObject({ state: 'in-place', said: '2024.01' });
    await write(project, 'cache.txt', '2024.10 9.9.9');
    expect((await look(project))['W-1']).toMatchObject({ state: 'ready', said: '2024.10' });
  });

  it('is looked up out of the project, whose own settings change nothing in what a program asks', async () => {
    const project = await atWork();
    await add(project, { lookup: { by: 'where', what: 'cache', until: '2.0' } });
    await agreed(project);
    expect((await look(project))['W-1']).toMatchObject({ state: 'ready', said: '2.0' });
  });

  it('is not known any more once it waits for something else, or when somebody wrote that it was', async () => {
    const project = await atWork();
    await add(project, { lookup: { by: 'version', what: 'cache', until: '2.0' } });
    await agreed(project);
    await write(project, 'cache.txt', '2.0');
    expect((await look(project))['W-1']).toMatchObject({ state: 'ready' });
    const words = await readFile(join(project.root, register), 'utf8');
    for (const [before, after] of [
      ['`2.0`', '`3.0`'],
      ['`cache`', '`other`'],
    ] as const) {
      await write(project, register, words.replace(before, after));
      expect((await standingOf(project))[0]?.looked).toBeUndefined();
      expect(await isLookDue(project)).toBe(true);
    }
    await write(project, register, words);
    expect((await standingOf(project))[0]?.looked).toMatchObject({ state: 'ready' });
    const seen = await text(project, 'lookups.yaml');
    await put(project, 'lookups.yaml', seen.replace(/at: .*/, 'at: someday'));
    expect((await standingOf(project))[0]?.looked).toBeUndefined();
  });

  it('is ready to go once a ticket is closed', async () => {
    const project = await atWork();
    await add(project, { lookup: { by: 'ticket', what: 'bug' } });
    await agreed(project);
    await write(project, 'bug.txt', '{"state":"OPEN","title":"CLOSED"}');
    expect((await look(project))['W-1']).toMatchObject({ state: 'in-place', said: 'OPEN' });
    await write(project, 'bug.txt', '{"state":"CLOSED"}');
    expect((await look(project))['W-1']).toMatchObject({ state: 'ready' });
  });

  it('is never said to be in place when nobody could look', async () => {
    const project = await atWork();
    for (const [by, what] of [
      ['broken', 'cache'],
      ['missing', 'cache'],
      ['version', 'cache'],
      ['version', 'nothing'],
    ])
      await add(project, { what: `By ${by} of ${what}`, lookup: { by, what, until: '2.0' } });
    await add(project, { what: 'A ticket', lookup: { by: 'ticket', what: 'bug' } });
    await agreed(project);
    await write(project, 'cache.txt', 'Too many requests, try again later');
    await write(project, 'bug.txt', '<html>');
    const seen = await look(project);
    expect(Object.values(seen).map((one) => [one?.state, one?.why])).toEqual([
      ['failed', 'exit-code'],
      ['failed', 'not-started'],
      ['failed', 'unreadable'],
      ['failed', 'exit-code'],
      ['failed', 'unreadable'],
    ]);
  });

  it('is not waited for without an end', async () => {
    const project = await atWork();
    await add(project, { lookup: { by: 'slow', what: 'cache', until: '2.0' } });
    await agreed(project);
    const [one] = await lookUp(project, lookups, { minutes: 0.005 });
    expect(one?.looked).toMatchObject({ state: 'failed', why: 'too-long' });
  });

  it('is asked of a program that the packs bring, and of no other', async () => {
    const project = await atWork();
    const wrong = [
      { by: 'rm', what: 'cache' },
      { by: 'constructor', what: 'cache' },
      { by: 'version', what: '--upload-pack=touch', until: '1.0' },
      { by: 'open', what: '--upload-pack=touch', until: '1.0' },
      { by: 'open', what: 'ca`che', until: '1.0' },
      { by: 'version', what: 'cache; touch a', until: '1.0' },
      { by: 'version', what: 'cache' },
      { by: 'version', what: 'cache', until: 'soon' },
      { by: 'ticket', what: 'bug', until: '1.0' },
      { command: ['touch', 'a'] },
    ];
    for (const lookup of wrong)
      await expect(add(project, { lookup }), JSON.stringify(lookup)).rejects.toThrow();
    expect(await workaroundsOf(project)).toEqual([]);
    // Written in the register by hand, or come with a repository, it is not run either.
    await add(project, { lookup: { by: 'version', what: 'cache', until: '2.0' } });
    const before = await readFile(join(project.root, register), 'utf8');
    await write(project, register, before.replace('`version`', '`touch`'));
    expect(await waitingIn(project, { core, packs: core })).toBeUndefined();
    expect((await look(project))['W-1']).toMatchObject({ state: 'failed', why: 'no-lookup', command: [] });
  });

  it('is not looked up before the person agreed to the program, that they read whole', async () => {
    const project = await atWork();
    await add(project, { lookup: { by: 'version', what: 'cache', until: '2.0' } });
    await write(project, 'cache.txt', '2.0');
    expect((await look(project))['W-1']).toMatchObject({
      state: 'failed',
      why: 'not-agreed',
      command: [process.execPath, '-e', says, 'cache'],
    });
    await agreed(project);
    expect((await look(project))['W-1']).toMatchObject({ state: 'ready' });
  });

  it('says which file does not carry it any more', async () => {
    const project = await atWork();
    const gone = async () => (await standingOf(project)).map((one) => one.gone);
    await expect(add(project, { trace: 'cache@9999' })).rejects.toMatchObject({ code: 'unknown' });
    await add(project);
    expect(await gone()).toEqual([undefined]);
    await write(project, 'docker/Dockerfile', 'FROM base\nRUN install cache@4f2a # for now\n');
    expect(await gone()).toEqual([undefined]);
    // Its file has changed, and it is still in it.
    await expect(removeWorkaround(project, 'W-1')).rejects.toMatchObject({ code: 'unproven' });
    await write(project, 'docker/Dockerfile', 'FROM base\nRUN install cache\n');
    expect(await gone()).toEqual([['docker/Dockerfile']]);
    await rm(join(project.root, 'docker/Dockerfile'));
    expect(await gone()).toEqual([['docker/Dockerfile']]);
    await removeWorkaround(project, 'W-1');
    expect(await standingOf(project)).toEqual([]);
  });

  it('is kept in the register, that reads the same again', async () => {
    const project = await atWork();
    const lookup = { by: 'version', what: 'cache', until: '2.4.0' };
    await add(project, { lookup });
    await add(project, { what: 'Another one', trace: undefined });
    const all = await workaroundsOf(project);
    expect(all).toMatchObject([{ lookup, trace: 'cache@4f2a' }, { what: 'Another one' }]);
    expect(all[1]).not.toHaveProperty('lookup');
    const words = await readFile(join(project.root, register), 'utf8');
    expect(words).toContain('- **Its trace**: `cache@4f2a`\n');
    expect(words).toContain('- **Looked up by**: `version`, `cache`, `2.4.0`\n');
    await write(
      project,
      register,
      words.replace('- **Looked up by**: `version`', '- **Looked up by**: version'),
    );
    await expect(workaroundsOf(project)).rejects.toMatchObject({ code: 'damaged' });
  });
});

describe('the box of what was looked up', () => {
  const checked = { ...box('looked-up'), expects: { type: 'lookups' as const } };
  const online = { stage: 6 };

  it('is full once each one was looked up since the stage was opened, and answered', async () => {
    const project = await atWork();
    await add(project, { lookup: { by: 'version', what: 'cache', until: '2.0' } });
    await add(project, { what: 'For the eyes of the person' });
    await agreed(project);
    await write(project, 'cache.txt', '1.0');
    await look(project);
    await new Promise((done) => setTimeout(done, 5));
    const state = JSON.parse(await text(project, 'state.json'));
    await put(project, 'state.json', JSON.stringify({ ...state, stage: 6, batch: undefined, batches: [] }));
    await put(
      project,
      'stages/6.yaml',
      JSON.stringify({ stage: 6, since: new Date().toISOString(), boxes: [{ ...checked, status: 'empty' }] }),
    );
    const status = async () => (await gateOf(project, online)).boxes[0]?.status;
    expect(await prove(project, online, 'looked-up')).toMatchObject({
      reason: 'not-looked-up',
      workarounds: ['W-1'],
    });
    await rm(join(project.root, 'cache.txt'));
    await look(project);
    expect(await prove(project, online, 'looked-up')).toMatchObject({
      reason: 'lookup-failed',
      workarounds: ['W-1'],
    });
    await write(project, 'cache.txt', '2.0');
    await look(project);
    // The app ticks the box: nobody has to ask for it.
    expect(await status()).toBe('ticked');
    expect(await prove(project, online, 'looked-up')).toMatchObject({ passed: true, workarounds: ['W-1'] });
    expect(await status()).toBe('ticked');
    expect(await isLookDue(project)).toBe(false);
    // Looked up again, without an answer: nobody knows any more.
    await rm(join(project.root, 'cache.txt'));
    await look(project);
    expect(await status()).toBe('empty');
    // The same would come again: it is for the person to say when.
    expect(await isLookDue(project)).toBe(false);
  });

  it('is full by itself when nothing is to be looked up', async () => {
    const project = await atWork();
    await add(project, { what: 'For the eyes of the person' });
    const state = JSON.parse(await text(project, 'state.json'));
    await put(project, 'state.json', JSON.stringify({ ...state, stage: 6, batch: undefined, batches: [] }));
    const since = new Date().toISOString();
    await put(
      project,
      'stages/6.yaml',
      JSON.stringify({ stage: 6, since, boxes: [{ ...checked, status: 'empty' }] }),
    );
    expect(await isLookDue(project)).toBe(true);
    // The app does it: an agent that stops before is not sent back for it.
    expect(await leftForAgent(project)).toEqual([]);
    await look(project);
    expect((await gateOf(project, online)).boxes[0]?.status).toBe('ticked');
    expect(await isLookDue(project)).toBe(false);
  });
});

describe('the app looks by itself', () => {
  it('once a batch starts, once one is written down, and once the person has agreed', async () => {
    const project = await atWork();
    expect(await isLookDue(project)).toBe(false);
    await add(project, { what: 'For the eyes of the person' });
    expect(await isLookDue(project)).toBe(false);
    await add(project, { lookup: { by: 'version', what: 'cache', until: '2.0' } });
    await write(project, 'cache.txt', '1.0');
    expect(await isLookDue(project)).toBe(true);
    await look(project);
    // It waits for their word: to look again would say the same.
    expect(await isLookDue(project)).toBe(false);
    await agreed(project);
    expect(await isLookDue(project)).toBe(true);
    await look(project);
    expect(await isLookDue(project)).toBe(false);
    // Another batch, later.
    const checklist = await text(project, 'batches/slots/batch.yaml');
    const later = new Date(Date.now() + 1000).toISOString();
    await put(project, 'batches/slots/batch.yaml', checklist.replace(/^since: .*$/m, `since: ${later}`));
    expect(await isLookDue(project)).toBe(true);
    // Between two batches, nothing starts.
    const state = JSON.parse(await text(project, 'state.json'));
    await put(
      project,
      'state.json',
      JSON.stringify({ ...state, batches: [{ id: 'slots', status: 'todo' }] }),
    );
    expect(await isLookDue(project)).toBe(false);
  });
});

describe('a lookup of a pack', () => {
  it('asks a program about something, and says what it waits for', async () => {
    const root = await folder();
    const about = 'format: 1\nname: some\nversion: "1"\nlanguages: [en]\ndescription: { en: a }\n';
    await write({ root } as Project, 'pack.yaml', about);
    const good = { label: { en: 'a' }, command: ['a', '{what}'], what: '[a-z]+', until: 'version' };
    for (const [wrong, isGood] of [
      [{}, true],
      [{ command: ['a'] }, false],
      [{ command: ['{what}', '{what}'] }, false],
      [{ command: 'a {what}' }, false],
      [{ what: '(' }, false],
      [{ until: undefined }, false],
      [{ label: { fr: 'a' } }, false],
      [{ after: '' }, false],
    ] as const) {
      await write(
        { root } as Project,
        'lookups.yaml',
        JSON.stringify({ lookups: { it: { ...good, ...wrong } } }),
      );
      const read = readPack(root);
      if (isGood) expect((await read).lookups).toEqual({ it: good });
      else await expect(read, JSON.stringify(wrong)).rejects.toMatchObject({ code: 'damaged' });
    }
  });

  it('of the neutral pack asks a server about a version, a ticket or a pull request, and nothing else', async () => {
    const all = (await readPack(core)).lookups;
    const command = (by: string, what: string, until?: string) =>
      lookupCommand(all, { by, what, ...(until ? { until } : {}) }).join(' ');
    expect(command('version', 'https://example.org/some/tool.git', '2.4.0')).toBe(
      'git ls-remote --tags --refs https://example.org/some/tool.git',
    );
    expect(command('issue', 'https://github.com/some/tool/issues/12')).toBe(
      'gh issue view https://github.com/some/tool/issues/12 --json state',
    );
    expect(command('pull-request', 'https://github.com/some/tool/pull/12')).toBe(
      'gh pr view https://github.com/some/tool/pull/12 --json state',
    );
    for (const what of [
      'ext::sh -c touch% a',
      'file:///etc',
      '../other',
      'git@example.org:a/b',
      'https://a:b@example.org/a',
    ])
      expect(() => command('version', what, '1.0'), what).toThrow();
  });
});
