import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { devNull } from 'node:os';
import { join } from 'node:path';
import { EngineError } from './errors.ts';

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

function run(
  own: Record<string, string>,
  root: string,
  args: string[],
  input?: string,
): Promise<string | undefined> {
  // A program started by git itself inherits variables that name another repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  // What is not on this computer is not fetched: a setting can name a program for that, and nothing goes out.
  const alone = { GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: 'none' };
  return new Promise((done) => {
    const child = execFile(
      'git',
      [...always, ...args],
      { cwd: root, env: { ...env, ...own, ...alone }, maxBuffer: 256 * 1024 * 1024, windowsHide: true },
      (error, printed) => done(error ? undefined : printed),
    );
    // It can end before it has read all of it.
    child.stdin?.on('error', () => {}).end(input);
  });
}

interface Settings {
  /** What is said to git for it to run none of the programs that the repository names. */
  instead: string[];
  /** The filters that are the ones of the repository, by their names. */
  filters: string[];
}

async function readSettings(root: string): Promise<Settings | undefined> {
  const said = await run({}, root, ['config', '--list', '--show-scope', '-z']);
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
  for (const [key, value] of own) {
    const [, usual] = programs.find(([one]) => one.test(key)) ?? [];
    if (usual === undefined || value === theirs.get(key)) continue;
    instead.set(key, theirs.get(key) ?? usual);
    const [, name] = /^filter\.(.+)\.\w+$/s.exec(key) ?? [];
    if (name === undefined) continue;
    filters.add(name);
    instead.set(`filter.${name}.required`, 'false');
  }
  // The hooks that are named by a setting. Git runs the ones of the person neither.
  for (const key of [...theirs.keys(), ...own.keys()]) {
    const [, name] = /^hook\.(.+)\.\w+$/s.exec(key) ?? [];
    if (name !== undefined) instead.set(`hook.${name}.enabled`, 'false');
  }
  // It would be read as another name, with another value.
  if ([...instead.keys()].some((key) => key.includes('='))) return undefined;
  return {
    instead: [...instead].flatMap(([key, value]) => ['-c', `${key}=${value}`]),
    filters: [...filters],
  };
}

/** Read again after an instant, or once their file has changed: git is asked several things in a row. */
const fresh = 1_000;
const settings = new Map<string, { at: number; stamp: string; said: Promise<Settings | undefined> }>();

async function settingsOf(root: string): Promise<Settings | undefined> {
  const stamp = await stat(join(root, '.git/config'), { bigint: true }).then(
    ({ ino, size, mtimeNs }) => [ino, size, mtimeNs].join(' '),
    () => '',
  );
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
  const { command, at } = commandIn(args);
  const isWritten =
    ['add', 'commit', 'restore'].includes(command) ||
    (command === 'stash' && ['push', 'apply'].includes(args[at + 1] ?? ''));
  if (!isWritten || filters.length === 0) return;
  const paths = args.includes('--') ? args.slice(args.indexOf('--')) : [];
  const literal = args.includes('--literal-pathspecs') ? ['--literal-pathspecs'] : [];
  const list = [
    ...instead,
    ...literal,
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    ...paths,
  ];
  const names = (await run(own, root, list)) ?? '';
  const said = await run(own, root, [...instead, 'check-attr', '-z', '--stdin', 'filter'], names);
  const words = said?.split('\0') ?? [];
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

/** The answer of git, or nothing when it has none to give: no git, or no repository here. */
export const git = (root: string, ...args: string[]): Promise<string | undefined> => gitWith({}, root, args);

/** The same, with variables of its own: a hook of git is given the index of the commit that is being made. */
export async function gitWith(
  own: Record<string, string>,
  root: string,
  args: string[],
): Promise<string | undefined> {
  const found = await settingsOf(root);
  if (!found) return undefined;
  await checkWritten(own, root, args, found);
  const { command, at } = commandIn(args);
  // Beside its settings, the attributes of a file can name a program that compares it, or that shows it. A repository inside
  // this one has its own settings: what is not committed there is not looked for.
  const plain = {
    diff: ['--no-ext-diff', '--no-textconv', '--ignore-submodules=dirty'],
    log: ['--no-ext-diff', '--no-textconv'],
    status: ['--ignore-submodules=dirty'],
  }[command];
  return run(own, root, [
    ...found.instead,
    ...args.slice(0, at + 1),
    ...(plain ?? []),
    ...args.slice(at + 1),
  ]);
}
