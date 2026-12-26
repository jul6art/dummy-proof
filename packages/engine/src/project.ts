import { lstat, mkdir, realpath, rm, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { parse, parseDocument } from 'yaml';
import { type BoxTemplate, instantiate, writeChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, append, inside, read, write } from './files.ts';
import { findState, writeState } from './state.ts';
import { takeReference } from './strays.ts';
import { filesAt, git } from './tree.ts';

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
  'specs.md',
  'adr/',
  'handoff.md',
  'workarounds.md',
];
/** Its last line hides this file too. */
const hidden = {
  path: 'docs/.gitignore',
  text: [...documents, '.gitignore'].map((name) => `/${name}\n`).join(''),
};

async function rootOf(folder: string): Promise<string> {
  const root = await realpath(folder).catch(() => undefined);
  if (root && (await stat(root)).isDirectory()) return root;
  throw new EngineError('no-project', `No folder here: ${folder}`);
}

/** Tells git what to leave out, from inside the two folders: the files of the person are not touched. */
async function hide(root: string, kept: Documents): Promise<void> {
  const passing = ['proofs/raw/', 'journal.jsonl', 'lock', 'lock.break', '*.tmp'];
  const lines = kept === 'local' ? ['*'] : passing;
  await write(root, '.dummy-proof/.gitignore', `${lines.join('\n')}\n`);
  if (kept === 'local') await write(root, hidden.path, hidden.text);
}

/** To hide the documents of the project would hide the ones of the person too, where they have the same name. */
async function checkRoom(root: string): Promise<void> {
  if ((await read(root, hidden.path)) === hidden.text) return;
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
  const isHidden = (await read(root, hidden.path)) === hidden.text;
  if (kept === 'repository') {
    if (isHidden) await rm(await inside(root, hidden.path));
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

/** Starts a project in a folder, at the kickoff, with the checklist of that stage. */
export async function createProject(
  folder: string,
  options: { documents: Documents; checklist: BoxTemplate[] },
): Promise<Project> {
  const root = await rootOf(folder);
  const boxes = instantiate(options.checklist, 'the kickoff');
  if (options.documents === 'local') await checkRoom(root);
  else if (options.documents !== 'repository')
    throw new EngineError('damaged', 'Where are the documents kept?');
  await mkdir(await inside(root, '.dummy-proof'), { recursive: true });
  await alone(root, async () => {
    if (await findState(root)) throw new EngineError('exists', `There is a project here already: ${root}`);
    for (const path of ['batches', 'mockups', 'proofs/raw', 'stages']) {
      await mkdir(await inside(root, `.dummy-proof/${path}`), { recursive: true });
    }
    await mkdir(await inside(root, 'docs/adr'), { recursive: true });
    await hide(root, options.documents);
    await write(
      root,
      sheet,
      `# The identity sheet of the project.\n# Where its state and its documents are kept: "repository", with the code, or "local".\ndocuments: ${options.documents}\n`,
    );
    for (const name of ['person', 'rulings']) await write(root, `.dummy-proof/${name}.jsonl`, '');
    await writeChecklist(root, { stage: 0 }, boxes);
    // The first commit is then not the one of this project.
    const hadCommits = (await git(root, 'rev-parse', '-q', '--verify', 'HEAD')) !== undefined;
    await append(root, '.dummy-proof/journal.jsonl', {
      at: new Date().toISOString(),
      event: 'created',
      ...(hadCommits ? { commits: true } : {}),
    });
    await takeReference({ root, documents: options.documents });
    // The last one: until it is there, there is no project.
    await writeState(root, { schema: 1, stage: 0, status: 'open', batches: [] });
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

/** Opens or closes a folder out of the project to the agent, in the identity sheet: the person always sees which ones. */
export async function changeFolders({ root }: Project, folder: string, isOpen: boolean): Promise<void> {
  const real = await rootOf(resolve(root, folder));
  await alone(root, async () => {
    const document = parseDocument((await read(root, sheet)) ?? '');
    if (document.errors.length > 0) throw new EngineError('damaged', `Not an identity sheet: ${sheet}`);
    const { reads } = await readSheet(root);
    const before: unknown[] = Array.isArray(reads) ? reads : [];
    // From the project: the whole path would carry the name of the person.
    const name = relative(root, real).split(sep).join('/');
    const others = before.filter((one) => one !== name);
    document.set('reads', document.createNode(isOpen ? [...others, name] : others));
    await write(root, sheet, document.toString({ lineWidth: 0 }));
  });
}
