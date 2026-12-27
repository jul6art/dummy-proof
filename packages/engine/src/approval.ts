import { chmod } from 'node:fs/promises';
import type { Place } from './checklist.ts';
import { EngineError, unlessOutside } from './errors.ts';
import { type Context, evidenceOf } from './evidence.ts';
import { alone, append, inside, write } from './files.ts';
import { gateOf, log } from './gate.ts';
import { kitOf, ownLicense } from './kit.ts';
import { isLicense, lacksLicense } from './licenses.ts';
import type { PackSources } from './packs.ts';
import type { Project } from './project.ts';
import { prove } from './prove.ts';
import { isText } from './questions.ts';
import { looksSecret } from './secrets.ts';
import { readState } from './state.ts';
import { takeFiles } from './strays.ts';
import { git, treeOf } from './tree.ts';
import { personFile } from './words.ts';

const kickoff: Place = { stage: 0 };

/** What the engine reads by itself, without a program nor the word of anybody. */
const readAlone = ['file', 'identity', 'license', 'rulings', 'mockups', 'brand', 'breakdown', 'delivery'];

/** Ticks the boxes that can be, now that the person has done their part. The others stay as they were. */
export async function settle(project: Project, place: Place = kickoff): Promise<void> {
  for (const { id, status, expects } of (await gateOf(project, place)).boxes) {
    // The tests of the batches are run.
    const isRun = expects.type === 'breakdown' && expects.holds === 'tests';
    const isRead =
      !isRun &&
      readAlone.includes(expects.type) &&
      !(await evidenceOf(project.root, expects, {} as Context).catch(unlessOutside))?.reason;
    // Approved again, it is not the same files any more.
    const isKit = expects.type === 'kit' && status !== 'waived';
    if (isKit || (status === 'empty' && isRead)) await prove(project, place, id);
  }
}

/** Keeps the text of the license that the person brings, to show it with the other files. */
export async function keepLicense(project: Project, text: string): Promise<void> {
  if (typeof text !== 'string' || !text.trim() || text.includes('\0')) {
    throw new EngineError('damaged', 'A license is a text');
  }
  if (looksSecret(text)) throw new EngineError('secret', 'This text looks like it holds a key');
  await alone(project.root, () => write(project.root, ownLicense, text));
}

/**
 * Writes the files of the starter kit that the person approved, as they read them, and no other. `print` is the mark of
 * what they had in front of them. What they approved stays written, with the mark of each file.
 */
export async function approveKit(
  project: Project,
  sources: PackSources,
  { print, files, holder }: { print: string; files: string[]; holder?: string },
): Promise<void> {
  const { root } = project;
  if (!Array.isArray(files) || files.length === 0) throw new EngineError('damaged', 'Nothing is approved');
  await alone(root, async () => {
    const kit = await kitOf(project, sources, holder === undefined ? {} : { holder });
    if (!kit) throw new EngineError('not-at-work', 'There is no starter kit to approve');
    if (kit.print !== print)
      throw new EngineError('changed', 'The starter kit has changed since it was read');
    const approved = [...new Set(files)].map((path) => {
      const file = kit.files.find((one) => one.path === path);
      if (!file) throw new EngineError('unknown', `Not a file of the starter kit: ${path}`);
      if (file.state === 'taken') throw new EngineError('exists', `This is not written over: ${path}`);
      if (file.from === 'license' && kit.needs)
        throw new EngineError('damaged', 'The license is not complete');
      return file;
    });
    for (const { path, text, state, from } of approved) {
      if (state !== 'same') await write(root, path, text);
      // Git runs it only then.
      if (from === 'git') await chmod(await inside(root, path), 0o755);
    }
    // What git keeps for itself is in no commit, and nobody else has it.
    const names = approved.filter(({ from }) => from !== 'git').map(({ path }) => path);
    if (names.length === 0) return;
    const marks = Object.fromEntries(await treeOf(root, names));
    const about = { place: kickoff, files: marks };
    await append(root, personFile, {
      at: new Date().toISOString(),
      by: 'the person',
      act: 'approve',
      ...about,
    });
    // The stage does not allow the agent these files: they are the doing of the person.
    await takeFiles(project, names);
    await log(project, 'approved', { files: names });
  });
  await settle(project);
}

/**
 * Commits what the person approved, with the brief and the state of the project when they are kept in the repository. The
 * message is theirs, to the last sign. What they had staged themselves stays as it was.
 */
export async function commitKit(project: Project, sources: PackSources, message: string): Promise<void> {
  const { root } = project;
  if (!isText(message)) throw new EngineError('damaged', 'A commit has a message');
  if (looksSecret(message)) throw new EngineError('secret', 'This message looks like it holds a key');
  await alone(root, async () => {
    if ((await readState(project)).stage !== 0) {
      throw new EngineError('not-at-work', 'The starter kit is committed at the kickoff');
    }
    const kit = await kitOf(project, sources);
    const box = (await gateOf(project, kickoff)).boxes.find(({ expects }) => expects.type === 'kit');
    const approved = box?.status === 'ticked' ? (box.last?.files ?? []) : [];
    if (!kit || approved.length === 0) throw new EngineError('unsigned', 'The starter kit is not approved');
    const wanted = [...approved, ...kit.beside];
    // Without the ones that git is told to leave out.
    const seen = ['--literal-pathspecs', 'ls-files', '-z', '-c', '-o', '--exclude-standard', '--', ...wanted];
    const names = [...new Set((await git(root, ...seen))?.split('\0').filter(Boolean) ?? [])];
    if ((await lacksLicense(root)) && !names.some(isLicense)) {
      throw new EngineError('closed', 'The first commit holds the license');
    }
    // Without a name, git would commit all that the person has staged.
    if (!approved.some((path) => names.includes(path))) {
      throw new EngineError('git', 'Git is told to leave out all the files that are approved');
    }
    const added = await git(root, '--literal-pathspecs', 'add', '--', ...names);
    const commit = ['commit', '-q', '--cleanup=verbatim', '-m', message, '--', ...names];
    if (added === undefined || (await git(root, '--literal-pathspecs', ...commit)) === undefined) {
      throw new EngineError('git', 'Git made no commit');
    }
    await log(project, 'committed', { files: names.length });
  });
  await settle(project);
}
