import { lstat, mkdir, realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { keepAdoption } from './adoption.ts';
import { type BoxTemplate, instantiate, writeChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, append, inside, read, remove, whole, write } from './files.ts';
import { git } from './git.ts';
import { forgetHead } from './signed.ts';
import { findState, writeState } from './state.ts';
import { takeReference } from './strays.ts';
import { filesAt } from './tree.ts';

/** `repository`: the state and the documents are committed with the code. `local`: git does not see them. */
export type Documents = 'repository' | 'local';

export interface Project {
  /** Its folder, links followed. Every path is held inside. */
  readonly root: string;
  readonly documents: Documents;
  /**
   * The file where the app keeps what the person agreed to, out of every project: a repository that is cloned would
   * come with its own agreement. Without it, no command of the project runs.
   */
  readonly agreements?: string;
}

export const sheet = '.dummy-proof/project.yaml';
export const documents: string[] = [
  'history.md',
  'brief/',
  'market.md',
  'specs.md',
  'adr/',
  'corrections/',
  'handoff.md',
  'workarounds.md',
  'changes/',
];
/** Its last line hides this file too. */
const linesFor = (names: string[]): string => [...names, '.gitignore'].map((name) => `/${name}\n`).join('');
const hidden = { path: 'docs/.gitignore', text: linesFor(documents) };
/** What was hidden before there were small batches: a project of then has this file as it was. */
const hiddenBefore: string = linesFor(documents.filter((name) => name !== 'changes/'));
const isHiding = async (root: string): Promise<boolean> =>
  [hidden.text, hiddenBefore].includes((await read(root, hidden.path)) ?? '');

/** Has git leave out the sheets of the small batches too, where it leaves out the other documents. */
export async function hideChanges({ root, documents: kept }: Project): Promise<void> {
  if (kept === 'local' && (await isHiding(root))) await write(root, hidden.path, hidden.text);
}

async function rootOf(folder: string): Promise<string> {
  const root = await realpath(folder).catch(() => undefined);
  if (root && (await stat(root)).isDirectory()) return root;
  throw new EngineError('no-project', `No folder here: ${folder}`);
}

/** Tells git what to leave out, from inside the two folders: the files of the person are not touched. */
async function hide(root: string, kept: Documents): Promise<void> {
  const passing = ['proofs/raw/', 'journal.jsonl', 'lookups.yaml', 'lock', 'lock.break', '*.tmp'];
  const lines = kept === 'local' ? ['*'] : passing;
  await write(root, '.dummy-proof/.gitignore', `${lines.join('\n')}\n`);
  if (kept === 'local') await write(root, hidden.path, hidden.text);
}

/** To hide the documents of the project would hide the ones of the person too, where they have the same name. */
async function checkRoom(root: string): Promise<void> {
  if (await isHiding(root)) return;
  const names = ['.gitignore', ...documents];
  const found = await Promise.all(
    names.map((name) => lstat(join(root, 'docs', name)).catch(() => undefined)),
  );
  const taken = names.filter((_, i) => found[i]);
  if (taken.length === 0) return;
  throw new EngineError(
    'exists',
    `The documents cannot stay out of git: docs/ has its own ${taken.join(', ')}`,
  );
}

/**
 * Moves the state and the documents in or out of git. What git has already would stay in its history, and what the
 * person has under one of these names would be hidden: neither is done.
 */
export async function keepDocuments({ root }: Project, kept: Documents): Promise<void> {
  const isHidden = await isHiding(root);
  if (kept === 'repository') {
    if (isHidden) await remove(root, hidden.path);
  } else {
    const ours = documents.map((name) => `docs/${name}`);
    if (await git(root, 'ls-files', '-z', '--', '.dummy-proof', ...ours)) {
      throw new EngineError('exists', 'Git has the state or the documents of the project already');
    }
    const later = ours.filter((path) => path !== 'docs/history.md' && path !== 'docs/brief/');
    const theirs = isHidden ? [] : await filesAt(root, [hidden.path, ...later], { withLinks: true });
    // The history of the project names the files that came with the brief. Any other one is of the person.
    const told = (await read(root, 'docs/history.md')) ?? '';
    for (const file of isHidden ? [] : await filesAt(root, ['docs/brief'], { withLinks: true })) {
      if (!told.includes(`](${encodeURI(file.slice('docs/'.length))})`)) theirs.push(file);
    }
    if (theirs.length > 0) {
      throw new EngineError('exists', `The documents cannot stay out of git: ${theirs.join(', ')}`);
    }
  }
  await hide(root, kept);
}

/**
 * Whether a folder without a state is a copy of a project that has one: a file it started with still says where that state
 * was. It was kept out of git, and stayed on the other computer.
 */
export async function isCopy(folder: string, names: string[]): Promise<boolean> {
  const root = await rootOf(folder);
  if (await findState(root)) return false;
  for (const name of names) if ((await read(root, name).catch(() => undefined))?.includes(sheet)) return true;
  return false;
}

/**
 * Starts a project in a folder, at the kickoff, with the checklist of that stage. `adopts`: the person takes on the code that
 * is there. `enters`: they take it as it is, to work in it at once. It starts at the development, whose checklist it has, and
 * nothing is written there but what the engine keeps.
 */
export async function createProject(
  folder: string,
  options: { documents: Documents; checklist: BoxTemplate[]; adopts?: boolean; enters?: boolean },
): Promise<Project> {
  const root = await rootOf(folder);
  const stage = options.enters ? 4 : 0;
  const boxes = instantiate(options.checklist, stage === 0 ? 'the kickoff' : 'the development');
  if (options.documents === 'local') await checkRoom(root);
  else if (options.documents !== 'repository')
    throw new EngineError('damaged', 'Where are the documents kept?');
  await mkdir(await inside(root, '.dummy-proof'), { recursive: true });
  await alone(root, async () => {
    if (await findState(root)) throw new EngineError('exists', `There is a project here already: ${root}`);
    await forgetHead(root);
    for (const path of ['batches', 'mockups', 'proofs/raw', 'stages']) {
      await mkdir(await inside(root, `.dummy-proof/${path}`), { recursive: true });
    }
    if (!options.enters) await mkdir(await inside(root, 'docs/adr'), { recursive: true });
    await hide(root, options.documents);
    await write(
      root,
      sheet,
      `# The identity sheet of the project.\n# Where its state and its documents are kept: "repository", with the code, or "local".\ndocuments: ${options.documents}\n`,
    );
    for (const name of ['person', 'rulings']) await write(root, `.dummy-proof/${name}.jsonl`, '');
    if (options.enters) await keepAdoption(root, 'enter');
    else if (options.adopts) await keepAdoption(root);
    await writeChecklist(root, { stage }, boxes);
    // The first commit is then not the one of this project.
    const hadCommits = (await git(root, 'rev-parse', '-q', '--verify', 'HEAD')) !== undefined;
    await append(root, '.dummy-proof/journal.jsonl', {
      at: new Date().toISOString(),
      event: 'created',
      ...(hadCommits ? { commits: true } : {}),
    });
    await takeReference({ root, documents: options.documents });
    // The last one: until it is there, there is no project.
    await writeState(root, { schema: 1, stage, status: 'open', batches: [] });
  });
  return openProject(root);
}

/** What the identity sheet says. A file that cannot be read says nothing. */
export async function readSheet(root: string): Promise<Record<string, unknown>> {
  const text = (await read(root, sheet)) ?? '';
  try {
    return Object(parse(text)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function openProject(
  folder: string,
  { agreements }: Pick<Project, 'agreements'> = {},
): Promise<Project> {
  const root = await rootOf(folder);
  if (!(await findState(root))) throw new EngineError('no-project', `No project in this folder: ${root}`);
  await whole(root);
  const { documents: kept } = await readSheet(root);
  if (kept !== 'repository' && kept !== 'local') {
    throw new EngineError(
      'damaged',
      `The identity sheet does not say where the documents are kept: ${sheet}`,
    );
  }
  return { root, documents: kept, ...(agreements ? { agreements } : {}) };
}

/** Where a path of the project really leads, its links followed. Refused when it leaves the project. */
export async function pathInside({ root }: Project, path: string): Promise<string> {
  return inside(root, path);
}
