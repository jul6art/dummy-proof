import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { isOfBefore } from './adoption.ts';
import { agreementsFile } from './agreements.ts';
import { specsOpen } from './amendments.ts';
import { acceptedIn, breakdownOf, numberOf, refusedIn } from './breakdown.ts';
import { noPushOf } from './commits.ts';
import { EngineError } from './errors.ts';
import { follow, isIn, read } from './files.ts';
import { boxOfGate, gateOf, lineOf } from './gate.ts';
import { refusalOfSecrets } from './guard.ts';
import { acceptanceFolder, fieldIn, isOfProduct } from './identity.ts';
import { lacksLicense } from './licenses.ts';
import { type Project, readSheet } from './project.ts';
import { isOpened } from './readings.ts';
import { market, specs } from './sections.ts';
import { placeAtWork, readState, stages } from './state.ts';
import { folded, isOne, nameOf } from './tree.ts';
import { isSettled } from './words.ts';
import { register } from './workarounds.ts';

const history = 'docs/history.md';
const decisions = 'docs/adr';

/** What the agent writes at each stage. A folder goes with all that it holds. */
const table: string[][] = [
  [history],
  [specs],
  [],
  [decisions],
  ['docs/handoff.md'],
  [],
  [],
  ['docs/showcase.md', 'README.md', 'CHANGELOG.md'],
];

/** What depends on the project, and the name it has under `writes` in the identity sheet. */
const own = ['kit', '', 'brand', 'acceptance', 'code', '', 'deployment', 'showcase'];

export interface Allowed {
  /** Files, folders, or patterns. */
  paths: string[];
  /** Without a list of the code in the identity sheet: all that is neither a document nor the state. */
  code: boolean;
  /** The acceptance tests, and after the breakdown the records, that the person accepted: nobody changes them any more. */
  frozen: string[];
}

function allowedAt(stage: number, sheet: Record<string, unknown>, frozen: string[] = []): Allowed {
  const given: unknown = Reflect.get(Object(sheet.writes), own[stage] ?? '');
  const more = Array.isArray(given) ? given.filter((one) => typeof one === 'string' && one !== '') : [];
  const folder = acceptanceFolder(sheet);
  // More tests are always welcome.
  const acceptance = stage === 3 || stage === 4 ? folder : undefined;
  const isForOthers = ['sell', 'publish'].includes(fieldIn(sheet, 'purpose') as string);
  // From the breakdown on, a decision that changes is a new record.
  const records = stage > 3 ? [decisions] : [];
  return {
    paths: [
      ...(table[stage] ?? []),
      ...(stage === 1 && isForOthers ? [market] : []),
      ...(acceptance ? [acceptance] : []),
      ...records,
      ...more,
    ],
    code: stage === 4 && more.length === 0,
    frozen,
  };
}

/** What is written in the project as it is now. */
export async function allowedNow(project: Pick<Project, 'root'>): Promise<Allowed> {
  const { root } = project;
  const [{ stage }, sheet] = [await readState(project as Project), await readSheet(root)];
  const batches = stage === 4 ? await breakdownOf(project) : [];
  const records = stage > 3 ? [...(await acceptedIn(root)).keys(), ...(await refusedIn(root)).keys()] : [];
  const frozen = [...batches.flatMap(({ accepted = [] }) => accepted), ...records];
  const allowed = allowedAt(stage, sheet, frozen);
  // After a change of decision, the sections of the specs that it names, and no other.
  const open = stage > 2 ? await specsOpen(root) : undefined;
  const isKept = open?.outside((await read(root, specs)) ?? '').length === 0;
  return isKept ? { ...allowed, paths: [...allowed.paths, specs] } : allowed;
}

const isFrozen = (name: string, { frozen }: Allowed) => frozen.some((one) => folded(one) === folded(name));

/** They name programs that every session runs, and what it is allowed, for each agent: they are for the person to write. */
const settings = [
  '.claude/settings.json',
  '.claude/settings.local.json',
  '.codex/config.toml',
  '.codex/hooks.json',
];
const isSettings = (name: string) => settings.includes(name.toLowerCase());

/** The settings of the agents in a project, under each name they have: a session reads what a link leads to. */
export async function settingsOf(root: string): Promise<string[]> {
  const real = await Promise.all(settings.map((name) => nameOf(root, name).catch(() => name)));
  return [...new Set([...settings, ...real])];
}

export function isAllowed(name: string, allowed: Allowed): boolean {
  if (isSettings(name) || isFrozen(name, allowed)) return false;
  const { paths, code } = allowed;
  return (
    paths.some((path) => isOne(name, path)) || (code && !isOne(name, 'docs') && !isOne(name, '.dummy-proof'))
  );
}

/** What can be written, for the agent to read. */
const wordsFor = ({ paths, code }: Allowed): string[] => [
  ...(code ? ['the code and the tests of the project'] : []),
  ...paths,
];

export async function writableNow(project: Project): Promise<string[]> {
  return wordsFor(await allowedNow(project));
}

const askFor = 'If it cannot wait, ask the person with the tool "ask".';

/** Where the project is, what is written there, and the way to what the agent wanted. */
function refusal(why: string, stage: number, allowed: Allowed, way: string): string {
  const now = wordsFor(allowed).join(', ') || 'nothing by you';
  return `${why} The project is at the stage ${stage}, ${stages[stage]}, where is written: ${now}. ${way}`;
}

const isKept = (name: string) => name.split('/')[0]?.toLowerCase() === '.dummy-proof';
/** Its settings and its hooks name programs, that the next command would run. */
const isOfGit = (name: string) => name.toLowerCase().split('/').includes('.git');
const kept = '.dummy-proof/ belongs to the engine: neither a tool nor a command of yours touches it.';
const instead = 'Read the state with the tool "state", and prove a box with the tool "prove".';

const theirs =
  'What the person agreed to have run is kept by the app: only the person agrees to more, there.';

/**
 * Where the app keeps what is the person's, beside what they agreed to: a command of theirs, what holds the agent when it
 * starts, the sites that they said yes to, the document of their own rules, and how far it went in each project. All of the
 * folder, for the next file to be kept too. Only their packs are for anybody to work on.
 */
const folderOf = (agreements: string): string => agreements.replace(/[\\/][^\\/]*$/, '');
/** Whether what follows the name of the folder is in it, and is not a pack. */
const isKeptThere = (rest: string): boolean => !/^([\w.-]|[\\/]+packs(?![\w.-]))/i.test(rest);

/** Whether a text names something of the folder. At the end of another path, it is another folder. */
const isKeptIn = (folder: string, text: string): boolean =>
  text.split(folder).some((before, i, all) => {
    const rest = all[i + 1];
    return rest !== undefined && !/[\w.-]$/.test(before) && isKeptThere(rest);
  });

/** A command, for the places that it names: without its quotes, and with its home and its separators as they are here. */
function placesIn(command: string): string {
  const slashed = (text: string) => text.replace(/\\+/g, '/');
  const home = slashed(homedir());
  const bare = slashed(command.replace(/["']/g, '').replace(/\\(?=\s)/g, ''));
  return folded(bare.replace(/(?<![\w./~-])~(?=\/)|\$\{?HOME\}?(?=\/)/g, () => home));
}

/** Whether a path leads to what the person agreed to. It is out of the project, and the app tells where to its plugin. */
async function isAgreements(project: Project, path: unknown): Promise<boolean> {
  const file = await agreementsFile(project).catch(() => undefined);
  if (!file || typeof path !== 'string' || path.includes('\0')) return false;
  const real = await follow(resolve(project.root, path)).catch(() => undefined);
  if (real === undefined) return false;
  const [folder, at] = [folded(folderOf(file)), folded(real)];
  return at.startsWith(folder) && isKeptThere(at.slice(folder.length));
}

/** The words of a decision that was taken, in English and in French, from their start. */
const decided = /^(accept|done|fait|supersed|remplac|reject|rejet|refus|deprecat|obsol)/;

/** What a decision record says of itself, or nothing when it is not there or says nothing. */
async function statusOf(root: string, name: string): Promise<string | undefined> {
  const text = (await read(root, name)) ?? '';
  return /^\W*statut?s?\W*:\W*(\w+)/im.exec(text)?.[1]?.toLowerCase();
}

/**
 * Why the agent cannot write this file now, or nothing when it can. A path out of the project is not the business of
 * the engine, but for what the person opened to read: the agent has the permissions the person gave it. `after`: the text
 * the file will have, when somebody knows it.
 */
export async function refusalToWrite(
  project: Project,
  path: string,
  after?: () => Promise<string | undefined>,
): Promise<string | undefined> {
  const { root } = project;
  const [{ stage }, sheet] = [await readState(project), await readSheet(root)];
  const allowed = await allowedNow(project);
  if (await isAgreements(project, path)) return refusal(theirs, stage, allowed, askFor);
  let name: string;
  try {
    name = await nameOf(root, path);
  } catch (error) {
    if (!(error instanceof EngineError)) throw error;
    if (typeof path !== 'string') return undefined;
    if (await isOpened(project, path))
      return refusal(`"${path}" is open to you to read, and not to change.`, stage, allowed, askFor);
    if (!isIn(root, resolve(root, path))) return undefined;
    return refusal(`"${path}" leads elsewhere by a link: nothing is written there.`, stage, allowed, askFor);
  }
  if (isKept(name)) return refusal(kept, stage, allowed, instead);
  if (isSettings(name) || (await settingsOf(root)).includes(name)) {
    return refusal(`"${name}" is for the person to write.`, stage, allowed, askFor);
  }
  if (isOne(name, register)) {
    const way =
      'Write one down with the tool "workaround_add", and take it out with the tool "workaround_remove".';
    return refusal(`"${name}" is written by its tools alone.`, stage, allowed, way);
  }
  if (isOfGit(name)) return refusal(`"${name}" is written by git alone.`, stage, allowed, askFor);
  const open = stage > 2 && isOne(name, specs) ? await specsOpen(root) : undefined;
  if (open) {
    const text = await after?.();
    if (text === undefined) {
      const way = 'Change lines that are in it once, and give them as they are, spaces included.';
      return refusal(`Nobody can say from here what "${name}" would hold after this.`, stage, allowed, way);
    }
    const [first] = open.outside(text);
    if (first === undefined) return undefined;
    const why = `The change of decision names these sections of "${name}": ${open.sections.join(', ')}. This is another one: `;
    const way = 'What else has to change there is for another decision record.';
    return refusal(`${why}"${first}".`, stage, allowed, way);
  }
  if (isFrozen(name, allowed) && !isOne(name, decisions)) {
    const way =
      'If it is wrong, do not change it for it to pass: ask the person to waive the box with the tool "waiver_request", or ' +
      'to decide otherwise with the tool "ask". You can add other tests, beside it.';
    return refusal(`"${name}" was accepted with its decision record.`, stage, allowed, way);
  }
  if (!isAllowed(name, allowed) && !(isFrozen(name, allowed) && isOne(name, decisions))) {
    const when = stages.findIndex((_, i) => i !== stage && isAllowed(name, allowedAt(i, sheet)));
    const way = when < 0 ? '' : `"${name}" is written at the stage ${when}, ${stages[when]}. `;
    return refusal(`"${name}" is not written now.`, stage, allowed, way + askFor);
  }
  if (isOne(name, history) && (await read(root, name))?.trim()) {
    return refusal(`"${name}" stays as it was written the first time.`, stage, allowed, askFor);
  }
  if (stage === 1 && isOne(name, specs) && (await isSettled(project, stage, specs))) {
    const way =
      'What changes there is for them to decide: ask it with the tool "ask", and write their ruling once they gave it.';
    return refusal(`The person signed "${name}": it stays as they read it.`, stage, allowed, way);
  }
  if (isOne(name, decisions)) {
    const [isAccepted, refused] = [(await acceptedIn(root)).has(name), await refusedIn(root)];
    const status = isAccepted ? 'accepted' : refused.has(name) ? 'refused' : await statusOf(root, name);
    if (status && decided.test(status)) {
      const way = 'A decision that changes is a new record, that names this one.';
      return refusal(`"${name}" is ${status}: it does not change any more.`, stage, allowed, way);
    }
    const number = Number(numberOf(name));
    const its = [...refused.keys()].find((path) => number && Number(numberOf(path)) === number);
    if (its) {
      const way = 'What the person refused keeps its number: give this record the one that follows the last.';
      return refusal(`"${its}" has this number already.`, stage, allowed, way);
    }
    // It is no code: a batch that starts is when a decision is seen not to hold.
    return undefined;
  }
  return refusalOfCode(project, name, sheet, allowed);
}

/**
 * Why this file of the code cannot be written yet: no test of the batch was seen red. A test can be written at any time.
 * What is around the code is let through: its box names it.
 */
async function refusalOfCode(
  project: Project,
  name: string,
  sheet: Record<string, unknown>,
  allowed: Allowed,
): Promise<string | undefined> {
  const place = placeAtWork(await readState(project));
  if (!('batch' in place) || (table[4] ?? []).some((path) => isOne(name, path))) return undefined;
  if (!isOfProduct(name, sheet, [])) return undefined;
  // This one only: it is asked at each file that is written.
  const box = await boxOfGate(
    project,
    place,
    ({ expects }) => expects.type === 'acceptance' && expects.holds !== 'green',
  );
  if (box?.expects.type !== 'acceptance' || box.status === 'waived') return undefined;
  const { installs = [], holds } = box.expects;
  const isAround = !isOfProduct(name, sheet, installs);
  if (isAround && (holds !== 'there' || !(await isOfBefore(project.root))(name))) return undefined;
  if (isAround) {
    const why = `"${name}" was there before, and the batch "${place.batch}" describes what was there: it changes none of it.`;
    const way =
      `Put what the tests need in a new file, beside it. If they cannot run without this one, ask the person to waive the box ` +
      `"${box.id}" with the tool "waiver_request", and say which files change and why.`;
    return refusal(why, 4, allowed, way);
  }
  if (holds === 'there') {
    const why = `"${name}" is code that was there before, and the batch "${place.batch}" describes it: it changes none of it.`;
    const way =
      'Write the test that says what it does today, even when that is wrong. What has to change is for a batch after this one, with a test seen red first.';
    return refusal(why, 4, allowed, way);
  }
  if (box.status !== 'empty') return undefined;
  const why = `"${name}" is code, and the acceptance tests of the batch "${place.batch}" were not seen red yet.`;
  const way =
    box.last?.reason === 'green-tests'
      ? 'They pass before there is any code: they test nothing, or the batch is done already. Ask the person with the tool "ask".'
      : `Have them run first: prove the box "${box.id}" with the tool "prove". A test can be written now, and so can what runs them: a configuration file, or a program beside them.`;
  return refusal(why, 4, allowed, way);
}

/** Why a tool nobody knows cannot be given this path, or nothing when it can. */
export async function refusalToTouch(project: Project, path: string): Promise<string | undefined> {
  if (await nameOf(project.root, path).then(isKept, () => false)) return kept;
  return (await isAgreements(project, path)) ? theirs : undefined;
}

/** Where a command starts, and not in the words that another one is given. */
const starts =
  /(?:^|[;&|({`\n]|\b(?:sudo|env|exec|command|time|then|do|else|xargs)\s|\b(?:ba|z|da)?sh\s+-\w*c\s)\s*/;
/** What git is asked, whatever is set for it, its folder, and the options it is given before. */
const gitDoes = (what: string) =>
  new RegExp(
    `${starts.source}(?:\\w+=\\S*\\s+)*(?:[^\\s;&|]*\\/)?git(?:\\.exe)?` +
      `(?:\\s+(?:-c|-C|--git-dir|--work-tree|--namespace)\\s+\\S+|\\s+-\\S+)*\\s+(?:${what})(?![\\w-])(?!\\s+(?:--help|-h)(?!\\S))`,
    'i',
  );
const [commits, pushes] = [gitDoes('commit'), gitDoes('push|send-pack')];
/** The options of a commit that are given a value apart. */
const givenApart =
  /^(-m|-F|-C|-c|-t|--(message|file|author|date|template|reuse-message|reedit-message|fixup|squash|trailer|cleanup))$/;

/** Another index, another folder or another repository than the one that is read here. */
const elsewhere = /\bGIT_\w+=|\s-C\s|--(?:git-dir|work-tree|namespace)\b/;

/**
 * Whether a commit can take more than what is staged now: it says so, or names files. Whatever runs before it in the same
 * command can stage something too, and so can another index: a list of the ways to do it would miss one.
 */
function takesMore(command: string): boolean {
  const all = [...command.matchAll(new RegExp(commits, 'gi'))];
  const last = all.at(-1);
  // Written in a way that hides it from this reading: nobody knows what it takes.
  if (!last) return true;
  const before = command.slice(0, last.index).replace(/^\s*cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*/, '');
  if (/[^\s;&]/.test(before) || elsewhere.test(last[0])) return true;
  return all.some((one) => {
    const rest = command.slice(one.index + one[0].length);
    const words = rest.match(/(?:"(?:\\.|[^"])*"|'[^']*'|\\.|[^\s;&|"'\\])+|[;&|\n]/g) ?? [];
    const end = words.findIndex((word) => /^[;&|\n]$/.test(word));
    const its = end < 0 ? words : words.slice(0, end);
    return its.some((word, i) => {
      if (givenApart.test(its[i - 1] ?? '')) return false;
      // Several letters in one: the last one is the one that is given a value.
      if (/^-[a-z]*[mFCct]$/i.test(its[i - 1] ?? '') && !word.startsWith('-')) return false;
      return (
        /^-(?!-)\w*[aiop]/.test(word) ||
        /^--(all|include|only|patch|interactive|pathspec|$)/.test(word) ||
        !/^-/.test(word)
      );
    });
  });
}
const unlicensed =
  'The first commit of a project holds its license, and no license is staged. At the kickoff, the person makes this ' +
  'commit from the app, with the starter kit they approve. If they ask you for it, stage the file of the license first, ' +
  'in a command of its own.';

/** Why the batch at work is not committed yet, or nothing when it can be: all the other boxes of its gate are full. */
async function refusalToCommit(project: Project): Promise<string | undefined> {
  const place = placeAtWork(await readState(project));
  if (!('batch' in place)) return undefined;
  const { boxes, strays } = await gateOf(project, place);
  if (!boxes.some(({ expects }) => expects.type === 'commit')) return undefined;
  const left = boxes.filter(({ status, expects }) => status === 'empty' && expects.type !== 'commit');
  if (left.length + strays.length === 0) return undefined;
  return [
    `The batch "${place.batch}" has one commit, at its end, once the other boxes of its gate are full. These are not:`,
    ...left.map(lineOf),
    ...strays.map((name) => `- ${name}: it changed, and the stage does not allow it`),
    'To keep something aside meanwhile, use "git stash".',
  ].join('\n');
}

/**
 * Why the agent cannot run this command, or nothing when it can. It reads the text of the command, so it stops a
 * mistake, not somebody who hides one: the gates do not depend on it.
 */
export async function refusalToRun(project: Project, command: string): Promise<string | undefined> {
  // The marks that hide a name from this reading, and the slashes of Windows, are left out of both.
  const plain = (text: string) => folded(text.replace(/["'\\]/g, ''));
  const said = plain(command);
  // A value between quotes is one word, whatever it holds.
  const words = plain(command.replace(/"[^"]*"|'[^']*'/g, (one) => one.replace(/\s/g, '_')));
  const isAsked = (what: RegExp) => what.test(said) || what.test(words);
  if (isAsked(commits)) {
    const refused = (await lacksLicense(project.root)) ? unlicensed : await refusalToCommit(project);
    if (refused) return refused;
    const found = await refusalOfSecrets(project, takesMore(command) ? 'all' : 'staged');
    if (found) return found;
  }
  if (isAsked(pushes) && (await noPushOf(project)) === 'never')
    return 'The identity sheet says that this project is never pushed: only the person changes that.';
  const files = [project.agreements, await agreementsFile(project).catch(() => undefined)];
  const folders = files.flatMap((file) => (file ? [placesIn(folderOf(file))] : []));
  const isTheirs =
    /DUMMY_PROOF_(AGREEMENTS|COSTS|HEADS|LINE|MODELS)/i.test(said) ||
    folders.some((folder) => isKeptIn(folder, placesIn(command)));
  if (!isTheirs && !/\.dummy-proof(?![\w-])/i.test(said)) return undefined;
  const { stage } = await readState(project);
  const allowed = allowedAt(stage, await readSheet(project.root));
  return isTheirs ? refusal(theirs, stage, allowed, askFor) : refusal(kept, stage, allowed, instead);
}
