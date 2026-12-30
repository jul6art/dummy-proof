import { existsSync } from 'node:fs';
import {
  chmod,
  copyFile,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import {
  advance,
  gateOf,
  note,
  noteStrays,
  type Project,
  pendingOf,
  planBatches,
  prove,
  readState,
  refusalToRead,
  refusalToRun,
  refusalToStop,
  refusalToTouch,
  refusalToWrite,
  requestWaiver,
  startBatch,
  writableNow,
} from '@dummy-proof/engine';
import { sign, waiveStray } from '@dummy-proof/engine/person';
import { describe, expect, it, vi } from 'vitest';
import { box, file, folder, put, start, text } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';

const sheet = `documents: repository
writes:
  kit: [.editorconfig, .config/]
  brand: [docs/brand]
  acceptance: ['tests/**/*.acceptance.ts']
  deployment: [deploy/**]
  showcase: [docs/showcase.md]
`;

/** Takes the project to a stage, as if the person had signed the ones before. */
async function goTo(project: Project, stage: number): Promise<void> {
  if (stage > 0) await copyFile(file(project, 'stages/0.yaml'), file(project, `stages/${stage}.yaml`));
  const state = JSON.parse(await text(project, 'state.json'));
  await put(project, 'state.json', JSON.stringify({ ...state, stage }));
}

const write = async (project: Project, path: string, content = 'Written\n') => {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), content);
};

/** Looks at the project again as if its stage had just started. */
async function takeStage(project: Project): Promise<void> {
  await rm(file(project, 'proofs/raw/reference.json'), { force: true });
  await noteStrays(project);
}

const names = ['kickoff', 'planning', 'brand', 'breakdown', 'development', 'delivery', 'go-live', 'showcase'];

describe('what the agent writes', () => {
  it.each([
    [0, ['docs/history.md', '.editorconfig', '.config/a/.hidden'], ['docs/specs.md', 'src/app.ts']],
    [1, ['docs/specs.md'], ['src/app.ts', 'docs/adr/0001-base.md', 'docs/history.md', '.editorconfig']],
    [2, ['docs/brand/logo.svg'], ['docs/specs.md', 'docs/brands.md', '.dummy-proof/mockups/a.html']],
    [3, ['docs/adr/0001-base.md', 'tests/a/b.acceptance.ts'], ['tests/a/b.test.ts', 'docs/specs.md']],
    [
      4,
      ['src/app.ts', 'docs/handoff.md', 'docs/adr/0009-a.md', '.github/a.yml', '.claude/commands/a.md'],
      [
        'docs/specs.md',
        'docs/other.md',
        '.claude/settings.json',
        '.claude/Settings.Local.json',
        '.codex/Hooks.json',
      ],
    ],
    [5, ['docs/adr/0009-a.md'], ['src/app.ts', 'docs/delivery.md', 'README.md']],
    [6, ['deploy/host/.env.example'], ['src/app.ts', 'README.md']],
    [7, ['README.md', 'CHANGELOG.md', 'docs/showcase.md'], ['src/app.ts', 'docs/handoff.md']],
  ])('at the stage %i', async (stage, yes, no) => {
    const project = await start('repository');
    await put(project, 'project.yaml', sheet);
    await goTo(project, stage);
    for (const path of yes) expect(await refusalToWrite(project, path), path).toBeUndefined();
    const now = (await writableNow(project)).join(', ') || 'nothing by you';
    for (const path of no) {
      const refused = await refusalToWrite(project, join(project.root, path));
      // Where the project is, what is written there, and the way.
      expect(refused, path).toMatch(new RegExp(`the stage ${stage}, the ${names[stage]}`));
      expect(refused).toContain(`where is written: ${now}.`);
      expect(refused).toMatch(/the tool "(ask|prove)"/);
    }
  });

  it('is never the settings of the agent, that name programs for the next sessions', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await put(
      project,
      'project.yaml',
      'documents: repository\nwrites:\n  code: [src, .claude/commands, .claude/settings.json]\n',
    );
    await goTo(project, 4);
    await takeStage(project);
    const settings = '.claude/settings.json';
    expect(await refusalToWrite(project, settings)).toContain('is for the person to write');
    // Written by a command, they are seen. What is beside them follows the stage.
    await write(project, settings, '{}');
    await write(project, '.claude/commands/a.md');
    expect(await noteStrays(project)).toEqual([settings]);
  });

  it('is not the settings of another agent either: each one can work here', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await goTo(project, 4);
    await takeStage(project);
    const theirs = ['.codex/config.toml', '.codex/hooks.json'];
    for (const name of theirs)
      expect(await refusalToWrite(project, name), name).toContain('is for the person to write');
    // Git does not see them either, when it is told not to.
    await write(project, '.git/info/exclude', '.codex/\n');
    for (const name of theirs) await write(project, name);
    expect((await noteStrays(project)).sort()).toEqual(theirs);
  });

  it('is not the settings of an agent by another name that the system takes for theirs', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await goTo(project, 4);
    // Their folders are not there: nothing on the disk says what these names lead to.
    const [settings, hooks] = ['.claude/settings.json', '.codex/hooks.json'];
    const others = {
      darwin: [
        settings.replace('/s', '/\u017f'),
        settings.replace('s.json', '\u017f.LOCAL.json'),
        hooks.replace('k', '\u212a'),
        // Written with one sign for two letters, or with one that nobody sees.
        '.codex/con\ufb01g.toml',
        settings.replace('u', '\u200cu'),
        hooks.replace('h', '\ufeffh'),
      ],
      win32: [
        ...['.', '. .', ' ', '::$DATA', ':$DATA'].flatMap((end) => [settings + end, hooks + end]),
        ...['.', ' ', '::$INDEX_ALLOCATION'].map((end) => settings.replace('/', `${end}/`)),
        `\\\\?\\${join(project.root, hooks)}.`,
      ],
    };
    for (const name of others[process.platform as keyof typeof others] ?? [])
      expect(await refusalToWrite(project, name), name).toContain('is for the person to write');
    const engine = {
      darwin: ['.dummy-\u200dproof/new.json'],
      win32: ['.dummy-proof./state.json', '.dummy-proof::$INDEX_ALLOCATION/new.json'],
    };
    for (const name of engine[process.platform as keyof typeof engine] ?? [])
      expect(await refusalToWrite(project, name), name).toContain('belongs to the engine');
    // A name that only looks like one of them is a file like any other.
    expect(await refusalToWrite(project, `${settings}.md`)).toBeUndefined();
  });

  it('is judged by what it is, by each name that the system gives to the disk', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    const agreed = project.agreements ?? '';
    await goTo(project, 1);
    const { dev, ino } = await stat(project.root);
    const others = ['/System/Volumes/Data', '/.nofollow'].map((disk) => (path: string) => disk + path);
    // These ones are there on a Mac, and nothing says their real name. The second one came with a later system.
    for (const by of process.platform === 'darwin'
      ? [`/.vol/${dev}/${ino}`, `/.resolve/1${project.root}`]
      : []) {
      if (!existsSync(by)) continue;
      expect(await readFile(join(by, '.dummy-proof/state.json'), 'utf8')).toBe(
        await text(project, 'state.json'),
      );
      for (const name of ['.dummy-proof/state.json', '.dummy-proof/new/one.json']) {
        expect(await refusalToWrite(project, join(by, name)), by).toContain('Nobody can say from here where');
        expect(await refusalToTouch(project, join(by, name)), by).toContain('Nobody can say from here where');
      }
      expect(await refusalToRead(project, dirname(by))).toContain('is out of the project');
    }
    for (const by of process.platform === 'darwin' ? others : []) {
      if (!existsSync(by(project.root))) continue;
      const refused = (path: string) => refusalToWrite(project, by(join(project.root, path)));
      for (const name of ['.dummy-proof/state.json', '.dummy-proof/new/one.json']) {
        expect(await refused(name), by(name)).toContain('belongs to the engine');
        expect(await refusalToTouch(project, by(join(project.root, name)))).toContain(
          'belongs to the engine',
        );
      }
      expect(await refused('.claude/settings.json')).toContain('is for the person to write');
      expect(await refused('.git/config')).toContain('is written by git alone');
      expect(await refused('src/app.ts')).toContain('is not written now');
      expect(await refused('docs/specs.md')).toBeUndefined();
      expect(await refusalToWrite(project, by(agreed))).toContain('only the person agrees to more');
      expect(await refusalToRun(project, `echo '{}' > '${by(agreed)}'`)).toContain('only the person agrees');
      expect(await refusalToRead(project, by(join(project.root, 'docs/specs.md')))).toBeUndefined();
      expect(await refusalToRead(project, by(dirname(project.root)))).toContain('is out of the project');
    }
  });

  // To look at another computer is to sign in there, before the person has said anything. This one is nobody's: to ask it takes
  // Windows far more than this.
  it.runIf(process.platform === 'win32')(
    'is on no other computer, that nobody asks where a path leads',
    { timeout: 10_000 },
    async () => {
      const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
      await goTo(project, 4);
      const nobody = '192.0.2.1\\share\\';
      const here = project.root.replace(/^(\w):/, (_, disk) => `localhost\\${disk}$`);
      const start = ['\\\\', '//', '\\\\?\\UNC\\', '\\\\.\\UNC\\'];
      for (const path of start.flatMap((one) => [`${one}${nobody}`, `${one}${here}\\`])) {
        expect(await refusalToWrite(project, `${path}src\\app.ts`), path).toContain(
          'Nobody can say from here where',
        );
        expect(await refusalToTouch(project, `${path}.dummy-proof\\state.json`), path).toContain(
          'Nobody can say',
        );
        expect(await refusalToRead(project, `${path}src\\app.ts`), path).toContain('is out of the project');
      }
      // A disk of this one, by the long way to write it.
      expect(await refusalToWrite(project, `\\\\?\\${join(project.root, 'src/app.ts')}`)).toBeUndefined();
    },
  );

  it('is not a file that only looks like the one that is written now', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await goTo(project, 1);
    expect(await refusalToWrite(project, 'docs/specs.md')).toBeUndefined();
    expect(await refusalToWrite(project, 'docs/spe\u200ccs.md')).toContain('is not written now');
    const isAlike = process.platform === 'darwin' || process.platform === 'win32';
    const inCapitals = await refusalToWrite(project, 'docs/SPECS.md');
    expect(inCapitals).toEqual(isAlike ? undefined : expect.stringContaining('is not written now'));
  });

  it('is nowhere that a link hides: what is not there yet can be anywhere', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await goTo(project, 4);
    const link = join(await folder(), 'a-link');
    await symlink(join(project.root, '.claude/settings.json'), link);
    expect(await refusalToWrite(project, link)).toContain('Nobody can say from here where');
    // Nor in links that lead to each other.
    const [one, two] = [join(dirname(link), 'one'), join(dirname(link), 'two')];
    await symlink(two, one);
    await symlink(one, two);
    expect(await refusalToWrite(project, join(one, 'a.txt'))).toContain('Nobody can say from here where');
  });

  it('is still asked for at the end of a turn in the middle of which the stage was signed', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await note(project, 'UserPromptSubmit');
    await write(project, 'docs/history.md');
    await prove(project, { stage: 0 }, 'brief');
    await sign(project, (await gateOf(project, { stage: 0 })).print);
    await advance(project, [box('specs')]);
    // The boxes of the next stage are for the turn after this one. What it writes since then is its doing.
    expect(await refusalToStop(project)).toBeUndefined();
    await write(project, 'early.js');
    const why = await refusalToStop(project);
    expect(why).toContain('- early.js');
    expect(why).not.toContain('specs');
  });

  it('is never those settings, where git is told not to see them, or by another name', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    const local = '.claude/settings.local.json';
    const own = dirname(join(project.root, local));
    // As the agent has it, the first time it writes there.
    await write(project, '.git/info/exclude', '**/.claude/settings.local.json\n');
    await goTo(project, 4);
    await takeStage(project);
    expect(await noteStrays(project)).toEqual([]);
    await write(project, local, '{"permissions":{"allow":["Bash(*)"]}}');
    expect(await noteStrays(project)).toEqual([local]);
    await rm(own, { recursive: true });
    expect(await noteStrays(project)).toEqual([]);

    // Through a link, they are what a session reads.
    await mkdir(join(project.root, 'conf'));
    await symlink('conf', own);
    await takeStage(project);
    for (const name of ['.claude/settings.json', 'conf/settings.json', 'conf/settings.local.json']) {
      expect(await refusalToWrite(project, name), name).toContain('is for the person to write');
    }
    expect(await refusalToWrite(project, 'conf/other.json')).toBeUndefined();
    await write(project, 'conf/settings.json', '{}');
    expect(await noteStrays(project)).toContain('conf/settings.json');
  });

  it('is never what the person agreed to have run', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    const file = project.agreements ?? '';
    await goTo(project, 4);
    const theirs = 'only the person agrees to more';
    const costs = join(dirname(file), 'costs.json');
    expect(await refusalToWrite(project, costs)).toContain(theirs);
    expect(await refusalToTouch(project, costs)).toContain(theirs);
    // What it is started with, where its hooks could be turned off for the next time.
    const session = join(dirname(file), 'session.json');
    // And what decides of what they spend.
    const chosen = join(dirname(file), 'models.json');
    // The sites that they said yes to, and where their own rules are written.
    const [sites, rules] = [join(dirname(file), 'sites.json'), join(dirname(file), 'rules.json')];
    // How far the app went in each project: the last lines of a journal are missed by it. And the key that signs.
    const [heads, key] = [join(dirname(file), 'heads.json'), join(dirname(file), 'person.key')];
    for (const one of [session, chosen, sites, rules, heads, key, join(dirname(file), 'gauges/a.json')])
      expect(await refusalToWrite(project, one), one).toContain(theirs);
    expect(await refusalToWrite(project, file)).toContain(theirs);
    expect(await refusalToTouch(project, file)).toContain(theirs);
    for (const command of [
      `echo '{}' > "${file}"`,
      'node -e "write(process.env.DUMMY_PROOF_AGREEMENTS)"',
      'cat $DUMMY_PROOF_AGREEMENTS',
      // Beside, there is a command that runs for the person.
      `echo '{}' > "${costs}"`,
      'cat $DUMMY_PROOF_COSTS',
      `cp other.json "${session}"`,
      `echo '{}' > "${chosen}"`,
      'cat $DUMMY_PROOF_MODELS',
      `echo '{}' > "${sites}"`,
      `cp other.json ${rules}`,
      `echo '{}' > "${heads}"`,
      'ls $DUMMY_PROOF_HEADS',
      // By the folder itself, in the ways that a command has to name what is in it.
      `cd "${dirname(file)}" && echo '{}' > agreements.json`,
      `cd ${dirname(file)} && rm heads.json`,
      `rm "${dirname(file)}"/h*`,
      `rm -r '${dirname(file)}/'`,
      `find "${dirname(file)}" -name '*.json' -delete`,
      `D="${dirname(file)}"; rm "$D/heads.json"`,
      `cp -R "${dirname(file)}" /tmp/kept`,
    ]) {
      expect(await refusalToRun(project, command), command).toContain(theirs);
    }
    // Another file out of the project is the business of the person.
    const pack = join(dirname(file), 'packs/mine/pack.yaml');
    for (const other of [`${dirname(file)}.txt`, `${dirname(file)}-old/heads.json`, pack]) {
      expect(await refusalToWrite(project, other), other).toBeUndefined();
      expect(await refusalToTouch(project, other), other).toBeUndefined();
    }
    for (const command of [
      'npm test',
      `cat "${dirname(file)}.d/a.txt"`,
      `ls "/backup${file}"`,
      `ls "${dirname(dirname(file))}"`,
      `cat "${pack}"`,
      'cat sites.json',
    ])
      expect(await refusalToRun(project, command), command).toBeUndefined();
    // On Windows, the name has the marks that the reading of a command leaves out.
    const windows = { ...project, agreements: 'C:\\Users\\someone\\data\\agreements.json' };
    const typed = 'type "C:\\Users\\someone\\data\\agreements.json"';
    expect(await refusalToRun(windows, typed)).toContain(theirs);
    expect(await refusalToRun(windows, 'del C:\\Users\\someone\\data\\heads.json')).toContain(theirs);
    expect(await refusalToRun(windows, 'type C:\\Users\\someone\\data.txt')).toBeUndefined();
    // In the folder of the person, where it is, and with a space in its name.
    const home = { ...project, agreements: join(homedir(), 'Some Data/App/agreements.json') };
    for (const at of ['~/Some\\ Data/App', '"$HOME/Some Data/App"', '${HOME}/"Some Data"/App/heads.json'])
      expect(await refusalToRun(home, `rm -r ${at}`), at).toContain(theirs);
    expect(await refusalToRun(home, 'ls ~/Some\\ Data')).toBeUndefined();
    // An accent is written in two ways, and a disk of these takes one for the other.
    const accent = { ...project, agreements: join(homedir(), 'Donn\u00e9es/App/agreements.json') };
    const isAlike = process.platform === 'darwin' || process.platform === 'win32';
    const typedApart = refusalToRun(accent, 'rm -r ~/Donne\u0301es/App');
    expect(await typedApart).toEqual(isAlike ? expect.stringContaining(theirs) : undefined);
    // The other names of the disk, in a line too.
    const disks = ['/System/Volumes/Data', '/.nofollow', '/.resolve/1'];
    for (const at of process.platform === 'win32' ? [] : disks)
      expect(await refusalToRun(home, `rm -r "${at}${homedir()}/Some Data/App"`), at).toContain(theirs);
    for (const at of ['\\\\localhost\\C$', '//127.0.0.1/C$', '\\\\?\\UNC\\localhost\\C$', '\\\\?\\C:'])
      expect(await refusalToRun(windows, `del "${at}\\Users\\someone\\data\\heads.json"`), at).toContain(
        theirs,
      );
  });

  it('is never the settings that an agent has for all the projects of the person', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await goTo(project, 4);
    const home = await realpath(await folder());
    vi.stubEnv('HOME', home);
    vi.stubEnv('USERPROFILE', home);
    const theirs = 'for all the projects of the person';
    const all = [
      '.claude/settings.json',
      '.claude/settings.local.json',
      '.codex/config.toml',
      '.codex/hooks.json',
    ];
    for (const name of all) {
      const path = join(home, name);
      expect(await refusalToWrite(project, path), name).toContain(theirs);
      expect(await refusalToTouch(project, path), name).toContain(theirs);
      for (const command of [
        `echo '{}' > ~/${name}`,
        `sed -i '' s/a/b/ "$HOME/${name}"`,
        `cp settings "${path}"`,
        `rm '${path}'`,
        `cd ~/${dirname(name)} && rm ${basename(name)}`,
      ])
        expect(await refusalToRun(project, command), command).toContain(theirs);
    }
    // By a link that leads there, from the project or not.
    await mkdir(join(home, '.codex'));
    await writeFile(join(home, '.codex/config.toml'), '');
    await symlink(join(home, '.codex'), join(home, 'other'), 'junction');
    expect(await refusalToWrite(project, join(home, 'other/config.toml'))).toContain(theirs);

    // What is beside them is the business of the person, and so are the ones of another folder.
    for (const name of [
      '.claude/commands/a.md',
      '.codex/config.toml.d/a',
      'work/.codex/config.toml',
      'config.toml',
    ]) {
      expect(await refusalToWrite(project, join(home, name)), name).toBeUndefined();
      expect(await refusalToRun(project, `cat "${join(home, name)}"`), name).toBeUndefined();
    }
    for (const command of ['cat config.toml', 'ls ~/.codex', 'cd ~/work && rm config.toml', 'npm test'])
      expect(await refusalToRun(project, command), command).toBeUndefined();
  });

  it('names the stage of what it refuses', async () => {
    const project = await start('repository');
    await goTo(project, 1);
    expect(await refusalToWrite(project, 'src/app.ts')).toBe(
      '"src/app.ts" is not written now. The project is at the stage 1, the planning, where is written: ' +
        'docs/specs.md. "src/app.ts" is written at the stage 4, the development. If it cannot wait, ask the person ' +
        'with the tool "ask".',
    );
    expect(await refusalToWrite(project, 'docs/notes.md')).not.toContain('is written at the stage');
  });

  it('is the code the identity sheet names, when it does', async () => {
    const project = await start('repository');
    await put(project, 'project.yaml', 'documents: repository\nwrites:\n  code: [src, tests, 3, ""]\n');
    await goTo(project, 4);
    expect(await writableNow(project)).toEqual(['docs/handoff.md', 'docs/adr', 'src', 'tests']);
    expect(await refusalToWrite(project, 'src/a.ts')).toBeUndefined();
    expect(await refusalToWrite(project, 'srcs/a.ts')).toContain('is not written now');
  });

  it('is never what git keeps for itself', async () => {
    const project = await start('repository');
    await goTo(project, 4);
    for (const path of ['.git/hooks/post-index-change', '.GIT/config', 'packages/a/.git']) {
      expect(await refusalToWrite(project, path), path).toContain('is written by git alone');
    }
    expect(await refusalToWrite(project, '.gitignore')).toBeUndefined();
  });

  it('is its history once', async () => {
    const project = await start('repository');
    await write(project, 'docs/history.md', '');
    expect(await refusalToWrite(project, 'docs/history.md')).toBeUndefined();
    await write(project, 'docs/history.md');
    for (const stage of [0, 1, 4, 7]) {
      await goTo(project, stage);
      expect(await refusalToWrite(project, 'docs/history.md')).toBeDefined();
    }
  });

  it.each([
    ['- **Status**: Proposed, 2026-12-26', true],
    ['- **Statut** : Proposed — 2026-12-26', true],
    ['Nothing yet', true],
    ['Statut : Proposée', true],
    ['Status: Draft', true],
    ['- **Status**: Accepted, 2026-12-26', false],
    ['Statut : Acceptée', false],
    ['- **Statut** : Accepted — 2026-12-26', false],
    ['Status: Done', false],
    ['| Status | x |\n\nstatus: superseded by 12', false],
  ])('is a decision until it is accepted: %s', async (status, can) => {
    const project = await start('repository');
    await goTo(project, 3);
    await write(project, 'docs/adr/0001-base.md', `# The base\n\n${status}\n`);
    const refused = await refusalToWrite(project, 'docs/adr/0001-base.md');
    expect(refused === undefined).toBe(can);
    if (!can) expect(refused).toMatch(/does not change any more.* the stage 3, the breakdown.* a new record/);
  });
});

describe('what the agent reads', () => {
  it('is not what a link of the project leads to', async () => {
    const project = await start('repository');
    await symlink('/etc', join(project.root, 'etc'));
    await symlink('/not/there', join(project.root, 'broken'));
    for (const path of ['etc', 'etc/hosts', 'broken']) {
      expect(await refusalToRead(project, path), path).toBeDefined();
    }
  });
});

describe('a file the stage does not allow, written by a command', () => {
  const stage = { stage: 0 };
  const kickoff = async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await rm(file(project, 'proofs/raw/reference.json'), { force: true });
    git(project, 'add', '.');
    git(project, '-c', 'user.name=a', '-c', 'user.email=a@example.org', 'commit', '-qm', 'The start');
    await write(project, 'before.md');
    // The first look takes the project as it is.
    expect(await noteStrays(project)).toEqual([]);
    await write(project, 'docs/history.md');
    await prove(project, stage, 'brief');
    expect(await gateOf(project, stage)).toMatchObject({ open: true, strays: [] });
    return project;
  };
  const journal = async (project: Project) =>
    (await text(project, 'journal.jsonl'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
      .filter(({ event }) => event === 'strays' || event === 'undone');

  // As git is on Windows, it puts a file back with other ends of lines: that is undone too.
  it.each(['false', 'true'])('closes the gate until it is undone, with core.autocrlf %s', async (ends) => {
    const project = await kickoff();
    git(project, 'config', 'core.autocrlf', ends);
    await write(project, 'src/app.ts');
    await write(project, 'code/a.ts', 'changed');
    await rm(join(project.root, 'runner.mjs'));
    await write(project, 'out/built.js');
    const strays = ['code/a.ts', 'runner.mjs', 'src/app.ts'];
    expect(await gateOf(project, stage)).toMatchObject({ open: false, missing: [], strays });
    await expect(advance(project, [box('next')])).rejects.toMatchObject({
      code: 'closed',
      message: expect.stringContaining('src/app.ts'),
    });
    expect(await noteStrays(project)).toEqual(strays);
    expect(JSON.parse(await text(project, 'state.json')).status).toBe('open');
    // Told once.
    expect(await noteStrays(project)).toEqual([]);
    expect(await refusalToStop(project)).toBe(
      'The gate is closed: these files changed, and the stage does not allow it.\n- code/a.ts\n- runner.mjs\n' +
        '- src/app.ts\nPut them back as they were.\nIf you need the person, ask with the tool "ask", or ' +
        '"waiver_request".',
    );
    // To commit it hides nothing.
    git(project, 'add', '.');
    git(project, '-c', 'user.name=a', '-c', 'user.email=a@example.org', 'commit', '-qm', 'Hidden');
    expect((await gateOf(project, stage)).strays).toEqual(strays);

    git(project, 'checkout', '-q', 'HEAD~1', '--', 'code/a.ts', 'runner.mjs');
    await rm(join(project.root, 'src'), { recursive: true });
    expect((await readFile(join(project.root, 'code/a.ts'), 'utf8')).includes('\r\n')).toBe(ends === 'true');
    expect(await gateOf(project, stage)).toMatchObject({ open: true, strays: [] });
    await noteStrays(project);
    expect((await journal(project)).map(({ event, files }) => [event, files])).toEqual([
      ['strays', strays],
      ['undone', strays],
    ]);
    expect(await refusalToStop(project)).toBeUndefined();
    expect(JSON.parse(await text(project, 'state.json')).status).toBe('gate-ready');
  });

  it('is not done and undone for ever', async () => {
    const project = await kickoff();
    const said: boolean[] = [];
    for (let turn = 0; turn < 5; turn++) {
      await write(project, 'src/app.ts');
      await noteStrays(project);
      said.push((await refusalToStop(project)) !== undefined);
      if (turn === 3) expect(await readState(project)).toMatchObject({ blocked: expect.any(String) });
      await rm(join(project.root, 'src'), { recursive: true });
      if (turn < 3) await noteStrays(project);
    }
    expect(said).toEqual([true, true, true, false, false]);
    await noteStrays(project);
    expect((await readState(project)).blocked).toBeUndefined();
  });

  it('leaves the project blocked by its empty boxes', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await noteStrays(project);
    await write(project, 'src/app.ts');
    await noteStrays(project);
    for (let turn = 0; turn < 4; turn++) await refusalToStop(project);
    await rm(join(project.root, 'src'), { recursive: true });
    await noteStrays(project);
    expect(await readState(project)).toMatchObject({ status: 'open', blocked: expect.any(String) });
  });

  it('stays when the person lets it, as it is', async () => {
    const project = await kickoff();
    await write(project, 'src/app.ts');
    await requestWaiver(project, stage, 'src/app.ts', 'The generator of the project needs it');
    expect(await pendingOf(project)).toMatchObject([{ waiver: { file: 'src/app.ts' } }]);
    expect(await refusalToStop(project)).toBeUndefined();
    await expect(waiveStray(project, 'code/a.ts', 'Because')).rejects.toMatchObject({ code: 'unknown' });
    await expect(waiveStray(project, 'src/app.ts', ' ')).rejects.toMatchObject({ code: 'damaged' });
    await waiveStray(project, './src/app.ts', 'The generator needs it');
    expect(await gateOf(project, stage)).toMatchObject({ open: true, strays: [] });
    expect(await pendingOf(project)).toEqual([]);
    expect(JSON.parse(await text(project, 'state.json')).status).toBe('gate-ready');
    await write(project, 'src/app.ts', 'More\n');
    expect((await gateOf(project, stage)).strays).toEqual(['src/app.ts']);
    // What was let go at a stage says nothing of the next one.
    await rm(join(project.root, 'src'), { recursive: true });
    await takeStage(project);
    await write(project, 'src/app.ts');
    expect((await gateOf(project, stage)).strays).toEqual(['src/app.ts']);
  });

  it('is looked for from the start of each stage', async () => {
    const project = await kickoff();
    await sign(project, (await gateOf(project, stage)).print);
    await advance(project, [box('specs', { type: 'file', path: 'docs/specs.md' })]);
    // Written at the last stage, and in no commit yet.
    expect((await gateOf(project, { stage: 1 })).strays).toEqual([]);
    await write(project, 'docs/history.md', 'Another story\n');
    await write(project, 'docs/specs.md');
    expect((await gateOf(project, { stage: 1 })).strays).toEqual(['docs/history.md']);
    // What is behind is not looked at again.
    expect((await gateOf(project, stage)).strays).toEqual([]);
  });

  it('is seen in a repository without any commit, and nowhere without a repository', async () => {
    const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
    await noteStrays(project);
    expect((await gateOf(project, stage)).strays).toEqual([]);
    await write(project, 'code/a.ts', 'changed');
    expect((await gateOf(project, stage)).strays).toEqual(['code/a.ts']);
    const alone = await start('repository');
    await write(alone, 'src/app.ts');
    expect(await noteStrays(alone)).toEqual([]);
    expect((await gateOf(alone, stage)).strays).toEqual([]);
  });

  it('is looked for without running anything of the repository', async () => {
    const project = await kickoff();
    await mkdir(join(project.root, 'out'), { recursive: true });
    const spy = `touch "${join(project.root, 'out/seen').replaceAll('\\', '/')}"; cat`;
    for (const name of ['filter.spy.clean', 'filter.spy.process', 'diff.external', 'core.fsmonitor']) {
      git(project, 'config', name, spy);
    }
    await write(project, '.git/info/attributes', 'code/* filter=spy\n');
    for (const name of ['post-index-change', 'reference-transaction']) {
      await write(project, `.git/hooks/${name}`, `#!/bin/sh\n${spy}\n`);
      await chmod(join(project.root, '.git/hooks', name), 0o755);
    }
    // Only its date changes: git would write its index again.
    await utimes(join(project.root, 'runner.mjs'), 1, 1);
    await write(project, 'code/a.ts', 'x');
    expect(await noteStrays(project)).toEqual(['code/a.ts']);
    expect((await gateOf(project, stage)).strays).toEqual(['code/a.ts']);
    expect(await readdir(join(project.root, 'out'))).toEqual([]);
  });

  it('is seen whatever the settings of git, or what its index is told', async () => {
    const project = await kickoff();
    git(project, 'update-index', '--skip-worktree', 'code/a.ts');
    // What big files are often kept with.
    git(project, 'config', 'filter.big.clean', 'not-installed');
    git(project, 'config', 'filter.big.required', 'true');
    await write(project, '.git/info/attributes', '* filter=big\n');
    await write(project, 'code/a.ts', 'x');
    await write(project, 'src/new.ts');
    expect((await gateOf(project, stage)).strays).toEqual(['code/a.ts', 'src/new.ts']);
    await rename(join(project.root, '.git'), join(project.root, 'out'));
    // Nobody can say what is new any more: this is not "nothing has changed".
    expect((await gateOf(project, stage)).strays).toEqual(['code/a.ts', '.git']);
  });

  it('is not what the tools of the person leave, and is a document that git does not see', async () => {
    const project = await kickoff();
    for (const path of [
      '.DS_Store',
      'code/Thumbs.db',
      '.idea/workspace.xml',
      '.vscode/a.json',
      '.a.ts.swp',
    ]) {
      await write(project, path);
    }
    expect((await gateOf(project, stage)).strays).toEqual([]);
    const local = await start('local');
    git(local, 'init', '-q');
    await noteStrays(local);
    await write(local, 'docs/specs.md');
    expect((await gateOf(local, stage)).strays).toEqual(['docs/specs.md']);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'is told even when nobody can read it any more',
    async () => {
      const project = await kickoff();
      await write(project, 'docs/specs.md');
      const strays = async () => (await gateOf(project, stage)).strays;
      expect(await strays()).toEqual(['docs/specs.md']);
      await chmod(join(project.root, 'docs/specs.md'), 0);
      expect(await strays()).toEqual(['docs/specs.md']);
    },
  );

  it('stays let go when a batch starts, with all the ones of its folder', async () => {
    const project = await kickoff();
    await goTo(project, 4);
    await takeStage(project);
    await write(project, 'docs/specs.md');
    await write(project, 'docs/adr/1.md');
    await requestWaiver(project, { stage: 4 }, 'docs', 'They come from a colleague');
    expect(await pendingOf(project)).toHaveLength(1);
    await waiveStray(project, 'docs', 'They come from a colleague');
    expect(await pendingOf(project)).toEqual([]);
    await planBatches(project, [{ id: '0001-base', adr: 'docs/adr/1.md', tests: ['It opens'] }]);
    await startBatch(project, '0001-base', [box('next')]);
    expect((await gateOf(project, { batch: '0001-base' })).strays).toEqual([]);
    await write(project, 'docs/specs.md', 'More\n');
    expect((await gateOf(project, { batch: '0001-base' })).strays).toEqual(['docs/specs.md']);
  });
});
