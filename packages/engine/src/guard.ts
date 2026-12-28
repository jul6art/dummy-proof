// The gate of the secrets: what looks like a key, a password or a token in what is about to be committed. What it finds is
// named by its file, its line and its rule. What is there is written nowhere: neither in a proof, nor in a message.

import { readFile, stat } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { unlessOutside } from './errors.ts';
import { inside, read, whenFree, write } from './files.ts';
import { isCommit } from './forms.ts';
import { eachBlob, gitWith } from './git.ts';
import { usualIn } from './identity.ts';
import { type Project, readSheet } from './project.ts';
import { isNeverThere, type SecretRule, secretRules, secretsIn } from './secrets.ts';
import { saidIn } from './signed.ts';
import { isOne, listed } from './tree.ts';

/** Something that looks like a key. Without a line, it is the file itself, by its name. */
export interface Found {
  path: string;
  line?: number;
  rule: SecretRule;
  /** The commit that adds it, when it is not in the files as they are. */
  commit?: string;
}

/** What is looked at: what is staged, all that a commit could take, or what changed since a commit. */
export type Scope = 'staged' | 'all' | { since: string } | 'whole';

/** Heavier, it is nothing that somebody wrote. */
const heaviest = 16 * 1024 * 1024;

type Line = [number, string];

/** A file that is not the same any more, and its names in git: before, and after when git keeps it already. */
interface Change {
  path: string;
  before: string;
  after: string;
}

/** What git says of a commit, or of what is about to be one: the files, and the lines that each adds. */
interface Part {
  commit: string;
  changes: Change[];
  added: Map<string, Line[]>;
}

/** A name that git writes between quotes. */
const unquoted = (name: string): string =>
  name.startsWith('"')
    ? name
        .slice(1, -1)
        .replace(/\\(?:([0-7]{3})|(.))/g, (_, code: string, char: string) =>
          code
            ? String.fromCharCode(Number.parseInt(code, 8))
            : ({ t: '\t', n: '\n', r: '\r', b: '\b', f: '\f', v: '\v', a: '\x07' }[char] ?? char),
        )
    : name;

/** A text whose letters have two bytes has an empty one in each, when it is a key. */
const whole = (text: string): string => text.replaceAll('\0', '');

/** The lines that a difference adds. The ones of a file are counted: none can pass for the name of another, or of a commit. */
function partsOf(printed: string): Part[] {
  let part: Part = { commit: '', changes: [], added: new Map() };
  const parts = [part];
  let lines: Line[] = [];
  let [at, less, more] = [0, 0, 0];
  for (const line of printed.split('\n')) {
    if (more > 0 && line.startsWith('+')) {
      lines.push([at++, whole(line.slice(1))]);
      more--;
    } else if (less > 0 && line.startsWith('-')) less--;
    else if (line.startsWith('\0')) {
      part = { commit: line.slice(1), changes: [], added: new Map() };
      parts.push(part);
    } else if (line.startsWith(':')) {
      const [, before = '', after = '', name = ''] = /^:\d+ \d+ (\w+) (\w+) \w+\t(.+)$/.exec(line) ?? [];
      if (name) part.changes.push({ path: unquoted(name), before, after });
    } else if (line.startsWith('+++ ')) {
      lines = [];
      part.added.set(unquoted(line.slice(4).replace(/\t$/, '')), lines);
    } else {
      const [, before, from, after] = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line) ?? [];
      if (from) [at, less, more] = [Number(from), Number(before ?? 1), Number(after ?? 1)];
    }
  }
  return parts;
}

/** What nobody types in a key. It is read as the end of a text: what a picture holds would pass for a password. */
const noText = /(?:(?!\t)[\p{Cc}\ufffd])+/u;

const looksHeld = (text: string): boolean => secretsIn(text).length > 0;

/** The lines of a file that look like they hold a key, whatever the file is. The others are let go: it can be heavy. */
const suspectsIn = (bytes: Buffer): Line[] =>
  whole(bytes.toString('utf8'))
    .split(/\r?\n/)
    .flatMap((line, i) =>
      looksHeld(line)
        ? line
            .split(noText)
            .filter(looksHeld)
            .map((text): Line => [i + 1, text])
        : [],
    );

async function suspectsOf(root: string, path: string): Promise<Line[]> {
  const real = await inside(root, path).catch(unlessOutside);
  if (!real) return [];
  const about = await stat(real).catch(() => undefined);
  return about?.isFile() && about.size <= heaviest ? suspectsIn(await whenFree(() => readFile(real))) : [];
}

/** The same for each of these files, so many at once. */
async function suspectsBy(root: string, paths: string[]): Promise<[string, Line[]][]> {
  const seen: [string, Line[]][] = [];
  for (let i = 0; i < paths.length; i += 32) {
    const some = paths.slice(i, i + 32);
    seen.push(
      ...(await Promise.all(
        some.map(async (path): Promise<[string, Line[]]> => [path, await suspectsOf(root, path)]),
      )),
    );
  }
  return seen;
}

/**
 * Asks git for a difference, and reads by itself each file that it does not show: one that an attribute or an empty byte
 * makes a binary, and all of them when there is more than git can give in one go.
 */
async function differences(
  root: string,
  ask: (...how: string[]) => Promise<string | undefined>,
): Promise<Part[] | undefined> {
  const how = [
    '--no-ext-diff',
    '--no-textconv',
    '--no-renames',
    '--relative',
    '--diff-filter=ACMT',
    '--no-color',
  ];
  const names = [...how, '--no-prefix', '--raw', '--no-abbrev'];
  const printed = (await ask(...names, '-p', '-U0')) ?? (await ask(...names));
  if (printed === undefined) return undefined;
  const parts = partsOf(printed);
  const hidden = parts.flatMap(({ changes, added }) =>
    changes
      .filter(({ path, before, after }) => !added.has(path) && before !== after)
      .map((change) => ({ ...change, added, lines: [] as Line[] })),
  );
  const isKept = (name: string) => !/^0+$/.test(name);
  const now = new Map<string, Line[]>();
  await eachBlob(root, hidden.map(({ after }) => after).filter(isKept), heaviest, (name, bytes) =>
    now.set(name, suspectsIn(bytes)),
  );
  for (const one of hidden)
    one.lines = (isKept(one.after) ? now.get(one.after) : await suspectsOf(root, one.path)) ?? [];
  // What was there already is not added.
  const then = new Map<string, Set<string>>();
  const olds = hidden.filter(({ before, lines }) => lines.length > 0 && isKept(before));
  await eachBlob(
    root,
    olds.map(({ before }) => before),
    heaviest,
    (name, bytes) => then.set(name, new Set(suspectsIn(bytes).map(([, text]) => text))),
  );
  for (const { path, before, added, lines } of hidden)
    added.set(
      path,
      lines.filter(([, text]) => !then.get(before)?.has(text)),
    );
  return parts;
}

const namesIn = (printed: string | undefined) => printed?.split('\0').filter(Boolean) ?? [];

/** Every file that a commit would add or change, with the lines it adds. Nothing without a repository. */
async function changedBy(
  root: string,
  scope: Exclude<Scope, 'whole'>,
  index: Record<string, string>,
): Promise<Map<string, Line[]> | undefined> {
  const git = (...args: string[]) => gitWith(index, root, args);
  const hasCommit = (await git('rev-parse', '--verify', '-q', 'HEAD')) !== undefined;
  const from = typeof scope === 'object' ? [scope.since] : hasCommit ? ['HEAD'] : [];
  // Before the first commit, there is nothing to compare with but what is staged.
  const what = scope === 'staged' || from.length === 0 ? ['--cached', ...(hasCommit ? ['HEAD'] : [])] : from;
  const [parts, others] = await Promise.all([
    differences(root, (...how) => git('-c', 'core.quotePath=false', 'diff', ...what, ...how, '--', '.')),
    scope === 'staged' ? '' : git('ls-files', '-z', '--others', '--exclude-standard'),
  ]);
  if (parts === undefined || others === undefined) return undefined;
  const changed = parts.flatMap(({ changes, added }) =>
    changes.map(({ path }): [string, Line[]] => [path, added.get(path) ?? []]),
  );
  return new Map([...changed, ...(await suspectsBy(root, namesIn(others)))]);
}

/** The mark of a file as it is about to be committed: what the person lets go is this one, and no other. */
async function printsOf(
  root: string,
  paths: string[],
  scope: Scope,
  index: Record<string, string>,
): Promise<Map<string, string>> {
  const prints = await Promise.all(
    [...new Set(paths)].map(async (path): Promise<[string, string]> => {
      const print = await (scope === 'staged'
        ? gitWith(index, root, ['rev-parse', '--verify', '-q', `:./${path}`])
        : gitWith(index, root, ['hash-object', '--', path]));
      return [path, print?.trim() ?? ''];
    }),
  );
  return new Map(prints);
}

/** The exceptions of the identity sheet, that only the person writes: a path, and the rule that does not hold there. */
function exceptionsIn(sheet: Record<string, unknown>): { path: string; rule: string }[] {
  const said: unknown = Reflect.get(Object(sheet.secrets), 'except');
  return (Array.isArray(said) ? said : []).flatMap((one) => {
    const { path, rule } = Object(one) as Record<string, unknown>;
    const isOneOfThem = typeof path === 'string' && (secretRules as readonly unknown[]).includes(rule);
    return isOneOfThem ? [{ path, rule: String(rule) }] : [];
  });
}

/** The gate that is there without being asked for. */
const usualGate = 'secrets';

/**
 * The gates that the project took, by their names. Only the word `none` takes away the usual one: a list that names
 * another, or that has a slip in it, does not.
 */
export function gatesIn(sheet: Record<string, unknown>): string[] {
  const said = usualIn(sheet, 'gates');
  // Written by hand, it can be the only one of a list.
  const gates = Array.isArray(said) ? said.map(String) : [String(said)];
  const own = gates.filter((gate) => gate !== 'none');
  return gates.includes('none') || own.includes(usualGate) ? own : [usualGate, ...own];
}

export const isGuarded = async ({ root }: Pick<Project, 'root'>): Promise<boolean> =>
  gatesIn(await readSheet(root)).includes(usualGate);

/**
 * What looks like a key there, without what the person let go or said that is none, and the mark of each file it is in.
 * Nothing without a repository.
 */
export async function secretsLeft(
  { root }: Pick<Project, 'root'>,
  scope: Scope,
  index?: string,
): Promise<{ found: Found[]; prints: Map<string, string> } | undefined> {
  const own: Record<string, string> = index ? { GIT_INDEX_FILE: index } : {};
  const all = async () => {
    const names = await listed(root);
    return names && new Map(await suspectsBy(root, names));
  };
  const files = await (scope === 'whole' ? all() : changedBy(root, scope, own));
  if (!files) return undefined;
  const left = await foundIn(root, files);
  if (left.length === 0) return { found: [], prints: new Map() };
  const prints = await printsOf(
    root,
    left.map(({ path }) => path),
    scope,
    own,
  );
  const letGo = await letGoIn(root);
  const found = left.filter(({ path }) => !letGo.has(`${path}\0${prints.get(path)}`));
  return { found, prints };
}

/** What looks like a key in these lines, without the exceptions of the sheet. */
async function foundIn(root: string, files: Map<string, Line[]>): Promise<Found[]> {
  const except = exceptionsIn(await readSheet(root));
  return [...files]
    .flatMap(([path, lines]): Found[] => [
      ...(isNeverThere(path) ? [{ path, rule: 'secret-file' as const }] : []),
      ...lines.flatMap(([line, text]) => secretsIn(text).map(({ rule }) => ({ path, line, rule }))),
    ])
    .filter((one) => !except.some(({ path, rule }) => rule === one.rule && isOne(one.path, path)));
}

/** What the person let go, each file with its mark. */
const letGoIn = async (root: string): Promise<Set<string>> =>
  new Set(
    (await saidIn(root)).flatMap(({ act, secret, file, print }) =>
      act === 'waive' && secret === true && print ? [`${file}\0${print}`] : [],
    ),
  );

/** So many commits at once came from somebody else: the last ones are read. */
const mostCommits = 200;

/**
 * What looks like a key in commits that are there, whatever the files are now: it goes wherever they go. The commits are
 * the ones that lead to `to`, and not to `from`.
 */
export async function secretsOfCommits(root: string, to: string[], from: string[]): Promise<Found[]> {
  const command = ['-c', 'core.quotePath=false', 'log', `--max-count=${mostCommits}`, '--format=%x00%h'];
  const parts = await differences(root, (...how) =>
    gitWith({}, root, [...command, ...how, ...to, '--not', ...from, '--', '.']),
  );
  const letGo = await letGoIn(root);
  const found: Found[] = [];
  for (const { commit, changes, added } of parts ?? []) {
    const files = new Map(changes.map(({ path }): [string, Line[]] => [path, added.get(path) ?? []]));
    for (const seen of await foundIn(root, files)) {
      const print = (
        await gitWith({}, root, ['rev-parse', '-q', '--verify', `${commit}:./${seen.path}`])
      )?.trim();
      if (!letGo.has(`${seen.path}\0${print}`)) found.push({ ...seen, commit });
    }
  }
  return found;
}

const lastSeen = '.dummy-proof/proofs/raw/commits.json';

/** Where the branches of this computer are now, and the last commit. */
async function headsOf(root: string): Promise<string[] | undefined> {
  const [head, branches] = await Promise.all([
    gitWith({}, root, ['rev-parse', '--verify', '-q', 'HEAD']),
    gitWith({}, root, ['for-each-ref', '--format=%(objectname)', 'refs/heads']),
  ]);
  if (branches === undefined) return undefined;
  return [...new Set(`${head ?? ''}\n${branches}`.split('\n').filter(Boolean))].sort();
}

/**
 * Reads the commits made since the last time, for what no reading of a command can tell: what was in the index of a stash,
 * of another branch, or written and committed in one go. What is there when a session starts is not its doing.
 */
export async function noteCommits(project: Project, isStart = false): Promise<string | undefined> {
  const { root } = project;
  const heads = await headsOf(root);
  if (!heads) return undefined;
  const before: unknown = await read(root, lastSeen)
    .then((text) => JSON.parse(text ?? 'null'))
    .catch(() => null);
  if (isDeepStrictEqual(before, heads)) return undefined;
  await write(root, lastSeen, JSON.stringify(heads));
  if (isStart || !Array.isArray(before) || !(await isGuarded(project))) return undefined;
  const found = await secretsOfCommits(root, heads, before.filter(isCommit));
  if (found.length === 0) return undefined;
  return (
    'A commit that was just made holds what looks like a key, a password or a token. Its value is not written here.\n' +
    `${sayFound(found)}\n` +
    'Nothing is pushed as it is. Undo that commit and keep its files, with "git reset --soft" to the one before it, take ' +
    'the value out, and commit again: in a commit that comes after, it would still be in this one. If it was pushed ' +
    'already, tell the person now: whoever gave them this key has to give them another.'
  );
}

const placeIn = ({ path, line, commit }: Found): string =>
  `${path}${line ? `:${line}` : ''}${commit ? ` (commit ${commit})` : ''}`;

/** Where something looks like a key in these files, for the person to go and read it: a file, and its line. */
export async function secretPlaces(project: Project, files: string[]): Promise<string[]> {
  const { found = [] } = (await secretsLeft(project, 'all')) ?? {};
  return [...new Set(found.filter(({ path }) => files.includes(path)).map(placeIn))];
}

const wordsOf: Record<SecretRule, string> = {
  'code-host-token': 'a token of a code host',
  'cloud-key': 'a key of a cloud',
  'payment-key': 'a key of a payment service',
  'messaging-token': 'a token of a messaging service',
  'model-key': 'a key of a model provider',
  'package-token': 'a token of a package registry',
  'signed-token': 'a signed token',
  'private-key': 'a private key',
  'password-in-address': 'an address with a password in it',
  'named-secret': 'a value given to a name that says it is a secret',
  'secret-file': 'a file that keeps secrets, by its name',
};

/** Where they are, one by line, for the agent and for a terminal. */
export function sayFound(found: Found[]): string {
  const lines = found.slice(0, 20).map((one) => `- ${placeIn(one)}: ${wordsOf[one.rule]} (${one.rule})`);
  return [...lines, ...(found.length > 20 ? [`- and ${found.length - 20} more`] : [])].join('\n');
}

/** Why the agent does not make this commit, or nothing when it holds no key. */
export async function refusalOfSecrets(project: Project, scope: Scope): Promise<string | undefined> {
  if (!(await isGuarded(project))) return undefined;
  const { found = [] } = (await secretsLeft(project, scope)) ?? {};
  if (found.length === 0) return undefined;
  return (
    'This commit would hold what looks like a key, a password or a token. Its value is not written here.\n' +
    `${sayFound(found)}\n` +
    'Take it out of the file, and read it from a variable of the environment or from a file that git leaves out. Unstage ' +
    'a file that keeps secrets, and put its name in .gitignore. If it is no secret, ask the person with the tool ' +
    '"waiver_request", the path of the file in place of the box.'
  );
}

/** What a hook of git says to the person who commits by hand, or nothing when the commit is made. */
export async function refusalAtCommit(project: Project, index?: string): Promise<string | undefined> {
  if (!(await isGuarded(project))) return undefined;
  const { found = [] } = (await secretsLeft(project, 'staged', index)) ?? {};
  if (found.length === 0) return undefined;
  return (
    `Dummy-Proof stopped this commit: it holds what looks like a key, a password or a token.\n${sayFound(found)}\n` +
    'Take it out of the file, then commit again. If it is no secret: git commit --no-verify\n'
  );
}
