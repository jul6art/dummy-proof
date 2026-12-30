import { execFile } from 'node:child_process';
import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import { devNull } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { EngineError } from './errors.ts';
import { once } from './shared.ts';
import { around, startOf } from './start.ts';

/**
 * What the settings of a repository can have git run, and what it runs without them. A folder can come with its settings,
 * from an archive or from another disk: opening a project runs nothing that it names. The settings of the person are theirs.
 */
const programs: [RegExp, string][] = [
  [/^filter\..+\.(clean|smudge|process)$/s, ''],
  // Git keeps ours without a word when an empty one says yes.
  [/^merge\..+\.driver$/s, 'false'],
  [/^gpg\.(openpgp\.)?program$/, 'gpg'],
  [/^gpg\.x509\.program$/, 'gpgsm'],
  [/^gpg\.ssh\.program$/, 'ssh-keygen'],
  [/^gpg\.ssh\.defaultkeycommand$/, ''],
  [/^lfs\.(extension|customtransfer)\..+\.(clean|smudge|path)$/s, ''],
  [/^lfs\.standalonetransferagent$/, ''],
];

/** Whatever the settings: no hook, nothing that git does beside what it is asked, and no other repository. */
const always = [
  'core.fsmonitor=false',
  `core.hooksPath=${devNull}`,
  'gc.auto=0',
  'maintenance.auto=false',
  'submodule.recurse=false',
  'log.showSignature=false',
  'safe.bareRepository=explicit',
].flatMap((one) => ['-c', one]);

/** Past it, git is stopped, and has given no answer. */
const most = 256 * 1024 * 1024;

/** What Windows says of a program that it has no room to start for an instant: nothing of it has run. */
const unstarted = 0xc0000142;
/** What is said of one that the system did not even make, for the same reason. The one that is not there is ENOENT. */
const unmade = ['UNKNOWN', 'EAGAIN', 'ENOMEM', 'EMFILE', 'ENFILE', 'EBUSY'];
const isUnstarted = ({ code }: { code?: unknown }): boolean =>
  code === unstarted || unmade.includes(String(code));

async function run(
  own: Record<string, string>,
  root: string,
  args: string[],
  input?: string,
  encoding: BufferEncoding = 'utf8',
): Promise<string | undefined> {
  let said = await runOnce(own, root, args, input, encoding);
  // Without its answer a gate is closed, and nothing would say why.
  for (let tries = 1; said === unstarted && tries < 5; tries++) {
    await pause(100 * tries);
    said = await runOnce(own, root, args, input, encoding);
  }
  return said === unstarted ? undefined : said;
}

function runOnce(
  own: Record<string, string>,
  root: string,
  args: string[],
  input: string | undefined,
  encoding: BufferEncoding,
): Promise<string | typeof unstarted | undefined> {
  // A program started by git itself inherits variables that name another repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  // What is not on this computer is not fetched: a setting can name a program for that, and nothing goes out.
  const alone = { GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none' };
  const start = startOf(['git', ...always, ...args], { env });
  return new Promise((done) => {
    if (!start) return done(undefined);
    const { file, args: given, ...how } = start;
    const child = execFile(
      file,
      given,
      {
        ...how,
        cwd: root,
        env: { ...env, ...own, ...alone, ...around },
        maxBuffer: most,
        windowsHide: true,
        encoding,
      },
      (error, printed) => done(error ? (isUnstarted(error) ? unstarted : undefined) : printed),
    );
    // It can end before it has read all of it.
    child.stdin?.on('error', () => {}).end(input);
  });
}

interface Settings {
  /** What is said to git for it to run none of the programs that the repository names. */
  instead: Map<string, string>;
  /** The filters that only the repository has, by their names. */
  filters: string[];
  /** It has git work in another folder, like the one of the documents of the person, or is the one of another project. */
  isElsewhere: boolean;
}

/** The same, as git takes it. A name with an equal sign in it would be read as another one, but for a variable. */
function saidOf(instead: Map<string, string>): { args: string[]; env: Record<string, string> } {
  const all = [...instead];
  const named = all.filter(([key]) => key.includes('='));
  return {
    args: all.flatMap(([key, value]) => (key.includes('=') ? [] : ['-c', `${key}=${value}`])),
    env: Object.fromEntries([
      ['GIT_CONFIG_COUNT', String(named.length)],
      ...named.flatMap(([key, value], i) => [
        [`GIT_CONFIG_KEY_${i}`, key],
        [`GIT_CONFIG_VALUE_${i}`, value],
      ]),
    ]),
  };
}

/**
 * Whether the folder leads to the repository of another project, by a file or a link in the place of its own: what is
 * committed here would go there. The ones of a linked tree and of a submodule have a name of their own.
 */
async function isOfAnother(root: string): Promise<boolean> {
  const own = join(root, '.git');
  const said = await readFile(own, 'utf8').catch(() => '');
  const [, to] = /^gitdir: (.+?)\s*$/s.exec(said) ?? [];
  const at = await realpath(to === undefined ? own : resolve(root, to)).catch(() => undefined);
  return at !== undefined && basename(at).toLowerCase() === '.git' && dirname(at) !== (await realpath(root));
}

async function readSettings(root: string): Promise<Settings | undefined> {
  const [isTheirs, said, isInside] = await Promise.all([
    isOfAnother(root),
    run({}, root, ['config', '--list', '--show-scope', '-z']),
    run({}, root, ['rev-parse', '--is-inside-work-tree']),
  ]);
  if (said === undefined) return undefined;
  const [theirs, own] = [new Map<string, string>(), new Map<string, string>()];
  const words = said.split('\0');
  for (let i = 0; i + 1 < words.length; i += 2) {
    const [scope = '', line = ''] = words.slice(i, i + 2);
    const end = line.indexOf('\n');
    const [key, value] = end < 0 ? [line, ''] : [line.slice(0, end), line.slice(end + 1)];
    (scope === 'system' || scope === 'global' ? theirs : own).set(key, value);
  }
  const instead = new Map<string, string>();
  const filters = new Set<string>();
  for (const key of own.keys()) {
    const [, usual] = programs.find(([one]) => one.test(key)) ?? [];
    if (usual === undefined) continue;
    instead.set(key, theirs.get(key) ?? usual);
    const [, name] = /^filter\.(.+)\.\w+$/s.exec(key) ?? [];
    // The one of the person takes its place, when they have one of this name.
    if (name === undefined || isFilterOf(theirs, name)) continue;
    filters.add(name);
    instead.set(`filter.${name}.required`, 'false');
  }
  // The hooks that are named by a setting. Git runs the ones of the person neither.
  for (const key of [...theirs.keys(), ...own.keys()]) {
    const [, name] = /^hook\.(.+)\.\w+$/s.exec(key) ?? [];
    if (name !== undefined) instead.set(`hook.${name}.enabled`, 'false');
  }
  // Outside of any repository, git does not say where it works.
  return { instead, filters: [...filters], isElsewhere: isTheirs || isInside?.trim() === 'false' };
}

const isFilterOf = (settings: Map<string, string>, name: string): boolean =>
  ['clean', 'smudge', 'process'].some((one) => settings.has(`filter.${name}.${one}`));

/**
 * The repositories inside this one, by their names. Where git looks in one, it runs what its settings name, and one that has
 * itself inside has git start again for ever: git is kept out of them.
 */
async function innerOf(own: Record<string, string>, root: string, args: string[]): Promise<string[]> {
  const [kept, others] = await Promise.all([
    run(own, root, [...args, 'ls-files', '-s', '-z']),
    run(own, root, [...args, 'ls-files', '--others', '--exclude-standard', '-z']),
  ]);
  return [
    ...(kept ?? '')
      .split('\0')
      .flatMap((line) => (line.startsWith('160000 ') ? [line.slice(line.indexOf('\t') + 1)] : [])),
    // Git goes in no other folder without saying its files.
    ...(others ?? '').split('\0').flatMap((name) => (name.endsWith('/') ? [name.slice(0, -1)] : [])),
  ];
}

/** Read again after an instant, or once their file has changed: git is asked several things in a row. */
const fresh = 1_000;
const settings = new Map<string, { at: number; stamp: string; said: Promise<Settings | undefined> }>();

async function settingsOf(root: string): Promise<Settings | undefined> {
  const [link, file] = await Promise.all([
    lstat(join(root, '.git'), { bigint: true }).catch(() => undefined),
    stat(join(root, '.git/config'), { bigint: true }).catch(() => undefined),
  ]);
  const stamp = [link?.ino, file?.ino, file?.size, file?.mtimeNs].join(' ');
  const now = performance.now();
  for (const [path, { at }] of settings) if (now - at > fresh) settings.delete(path);
  const known = settings.get(root);
  if (known?.stamp === stamp) return known.said;
  const said = readSettings(root);
  settings.set(root, { at: now, stamp, said });
  return said;
}

/** What git is asked to do: its command, and where it is in the words. */
function commandIn(args: string[]): { command: string; at: number } {
  let at = 0;
  while (args[at]?.startsWith('-')) at += args[at] === '-c' ? 2 : 1;
  return { command: args[at] ?? '', at };
}

/**
 * Written without its filter, a file would not be what the repository expects: one that is kept encrypted would be committed
 * as it is read. Git is not asked to write it.
 */
async function checkWritten(
  own: Record<string, string>,
  root: string,
  args: string[],
  { instead, filters }: Settings,
): Promise<void> {
  if (filters.length === 0) return;
  const paths = args.includes('--') ? args.slice(args.indexOf('--')) : [];
  const literal = args.includes('--literal-pathspecs') ? ['--literal-pathspecs'] : [];
  const said = saidOf(instead);
  const list = [
    ...said.args,
    ...literal,
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    ...paths,
  ];
  const its = { ...own, ...said.env };
  const names = (await run(its, root, list)) ?? '';
  const found = await run(its, root, [...said.args, 'check-attr', '-z', '--stdin', 'filter'], names);
  const words = found?.split('\0') ?? [];
  for (let i = 0; i + 2 < words.length; i += 3) {
    const [path, , filter = ''] = words.slice(i, i + 3);
    if (filters.includes(filter))
      throw new EngineError(
        'git',
        `The settings of this repository name a program that git runs to write ${path} (filter.${filter}). The app runs ` +
          'no program that came with a folder. When it is one of the person, it goes in their own settings of git: ' +
          `git config --global filter.${filter}.clean, and the same for smudge and process`,
      );
  }
}

/** What changes nothing in a repository, however it is asked here: a reading asks it once. Starting git is what takes time. */
const asking = ['diff', 'for-each-ref', 'log', 'ls-files', 'ls-tree', 'rev-list', 'rev-parse', 'status'];

/** The answer of git, or nothing when it has none to give: no git, or no repository here. */
export const git = (root: string, ...args: string[]): Promise<string | undefined> => gitWith({}, root, args);

/** The same, with variables of its own: a hook of git is given the index of the commit that is being made. */
export function gitWith(
  own: Record<string, string>,
  root: string,
  args: string[],
): Promise<string | undefined> {
  if (!asking.includes(commandIn(args).command)) return ask(own, root, args);
  return once(['git', root, own, args], () => ask(own, root, args));
}

async function ask(own: Record<string, string>, root: string, args: string[]): Promise<string | undefined> {
  const its = await settingsOf(root);
  // This is no repository of the project: the files there are not the ones of the project.
  if (!its || its.isElsewhere) return undefined;
  const { command, at } = commandIn(args);
  const isPut = command === 'stash' && args[at + 1] === 'push';
  const isWritten =
    ['add', 'commit', 'restore'].includes(command) ||
    isPut ||
    (command === 'stash' && args[at + 1] === 'apply');
  if (isWritten) await checkWritten(own, root, args, its);
  const said = saidOf(its.instead);
  const env = { ...own, ...said.env };
  if (command === 'commit') {
    // Asked for nothing, it says where everything is, and looks in the repositories inside for that.
    const seen = ['diff', '--quiet', '--no-ext-diff', '--no-textconv', '--ignore-submodules=dirty', 'HEAD'];
    const literal = args.slice(0, at).filter((word) => word === '--literal-pathspecs');
    const paths = args.includes('--') ? args.slice(args.indexOf('--')) : [];
    if ((await run(env, root, [...said.args, ...literal, ...seen, ...paths])) !== undefined) return undefined;
  }
  // What is added is named, file by file: git does not look inside for that.
  const without = isPut
    ? (await innerOf(env, root, said.args)).map((name) => `:(exclude,literal)${name}`)
    : [];
  // Beside its settings, the attributes of a file can name a program that compares it, or that shows it. What is not committed
  // in a repository inside this one is not looked for.
  const plain = {
    diff: ['--no-ext-diff', '--no-textconv', '--ignore-submodules=dirty'],
    log: ['--no-ext-diff', '--no-textconv'],
    status: ['--ignore-submodules=dirty'],
  }[command];
  return run(env, root, [
    ...said.args,
    ...args.slice(0, at + 1),
    ...(plain ?? []),
    ...args.slice(at + 1),
    ...without,
  ]);
}

/**
 * Has each of these files read as git keeps it, by its name there, but the ones that are heavier than that. They are asked by
 * so many at once: all of them together can be more than what is given in one go.
 */
export async function eachBlob(
  root: string,
  names: string[],
  heaviest: number,
  see: (name: string, bytes: Buffer) => void,
): Promise<void> {
  const its = names.length > 0 ? await settingsOf(root) : undefined;
  if (!its || its.isElsewhere) return;
  const { args, env } = saidOf(its.instead);
  // One byte by letter: a size is a number of bytes.
  const ask = (how: string, asked: string[]) =>
    run(env, root, [...args, 'cat-file', how], `${asked.join('\n')}\n`, 'latin1');
  const about = await ask('--batch-check', [...new Set(names)]);
  const groups: string[][] = [];
  let left = 0;
  for (const line of about?.split('\n') ?? []) {
    const [, name, size] = /^(\S+) blob (\d+)$/.exec(line) ?? [];
    if (name === undefined || Number(size) > heaviest) continue;
    if (groups.length === 0 || left < Number(size)) {
      groups.push([]);
      left = most / 4;
    }
    groups.at(-1)?.push(name);
    left -= Number(size);
  }
  for (const group of groups) {
    const said = (await ask('--batch', group)) ?? '';
    for (let at = 0; at < said.length; ) {
      const start = said.indexOf('\n', at) + 1;
      const [, name, size] = /^(\S+) blob (\d+)\n$/.exec(said.slice(at, start)) ?? [];
      if (name === undefined) break;
      const end = start + Number(size);
      see(name, Buffer.from(said.slice(start, end), 'latin1'));
      at = end + 1;
    }
  }
}
