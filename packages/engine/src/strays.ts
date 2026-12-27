import { longestLines, read, readLines, write } from './files.ts';
import { documents, type Project } from './project.ts';
import { allowedNow, isAllowed, settingsOf } from './rules.ts';
import { filesAt, isLitter, isUnder, listed, recall, remember, type Seen, treeOf } from './tree.ts';
import { personFile } from './words.ts';

/**
 * The project as it was when its stage started. A command writes what it wants, and no hook sees it: what has changed
 * since is compared with what the stage allows. The marks are the ones of the engine: to ask git what changed would run
 * the filters and the hooks of the repository, and believe what a command says to its index.
 * Out of git: it speaks of this folder, on this machine.
 */
interface Reference {
  at: string;
  /** Every file git does not ignore: its mark, and when it was read. */
  files: Record<string, Seen>;
}

const path = '.dummy-proof/proofs/raw/reference.json';

/** The files that count, or nothing without a repository. The state is the engine's: it changes at every stage. */
async function namesOf({ root, documents: kept }: Project): Promise<string[] | undefined> {
  const names = await listed(root);
  if (!names) return undefined;
  // Git is told not to see these ones, and the agent has it leave its own settings out. They have their rules all the
  // same.
  const hidden =
    kept === 'local'
      ? await filesAt(
          root,
          documents.map((name) => `docs/${name}`),
          { withLinks: true },
        )
      : [];
  const own = await settingsOf(root);
  return [...new Set([...names, ...hidden, ...own])].filter(
    (name) => !isUnder(name, '.dummy-proof') && !isLitter(name),
  );
}

const save = (root: string, reference: Reference): Promise<void> =>
  write(root, path, `${JSON.stringify(reference)}\n`, longestLines);

/** Takes the project as it is now for the reference. Without a repository, there is none. */
export async function takeReference(project: Project): Promise<void> {
  const { root } = project;
  const names = await namesOf(project);
  if (!names) return;
  const tree = await treeOf(root, names);
  await save(root, { at: new Date().toISOString(), files: recall(root, tree) });
}

/** Takes some files as they are now: the person approved them, and nothing else that changed becomes known. */
export async function takeFiles({ root }: Pick<Project, 'root'>, names: string[]): Promise<void> {
  const reference = await readReference(root);
  if (!reference) return;
  const seen = recall(root, await treeOf(root, names));
  await save(root, { ...reference, files: { ...reference.files, ...seen } });
}

/**
 * Among these files, the ones that are as the engine knows them: there since the stage started, or written since for the
 * person. The batch at work has done nothing in them.
 */
export async function knownAmong({ root }: Pick<Project, 'root'>, names: string[]): Promise<string[]> {
  const reference = await readReference(root);
  if (!reference) return [];
  const tree = await treeOf(root, names);
  return names.filter((name) => tree.has(name) && tree.get(name) === reference.files[name]?.[0]);
}

async function readReference(root: string): Promise<Reference | undefined> {
  try {
    const { at, files } = JSON.parse((await read(root, path, longestLines)) ?? '') as Reference;
    return typeof at === 'string' && typeof files === 'object' && files ? { at, files } : undefined;
  } catch {
    return undefined;
  }
}

export const hasReference = async (root: string): Promise<boolean> =>
  (await readReference(root)) !== undefined;

/** The files that changed and that the stage does not allow, each with its mark, but the ones the person let go. */
export async function straysOf(project: Project, keep = false): Promise<Map<string, string>> {
  const { root } = project;
  const reference = await readReference(root);
  if (!reference) return new Map();
  const { at, files } = reference;
  remember(root, files);
  const now = await namesOf(project);
  const tree = await treeOf(root, [...Object.keys(files), ...(now ?? [])]);
  // The repository was there: without its answer, nobody knows what is new.
  if (!now) tree.set('.git', 'no answer');
  if (keep) {
    // A file read again is not read the next time.
    const seen = recall(root, tree);
    const old = Object.entries(files);
    const isFresh = old.every(
      ([name, [print, stamp]]) => seen[name]?.[0] !== print || seen[name]?.[1] === stamp,
    );
    if (!isFresh) {
      const again = old.map(([name, one]) => [name, seen[name]?.[0] === one[0] ? seen[name] : one]);
      await save(root, { at, files: Object.fromEntries(again) });
    }
  }
  const allowed = await allowedNow(project);
  const waived = (await readLines(root, personFile)).filter(
    (one) => one.act === 'waive' && typeof one.file === 'string' && String(one.at) >= at,
  );
  const isKnown = (name: string, print: string) =>
    print === (Object.hasOwn(files, name) ? files[name]?.[0] : 'gone') ||
    waived.some((one) => one.file === name && one.print === print);
  const settings = await settingsOf(root);
  const isFine = (name: string) => !settings.includes(name) && isAllowed(name, allowed);
  return new Map([...tree].filter(([name, print]) => !isKnown(name, print) && !isFine(name)));
}
