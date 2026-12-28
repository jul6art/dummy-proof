import { type Document, isMap, parseDocument } from 'yaml';
import { EngineError } from './errors.ts';
import { alone, read, write } from './files.ts';
import { log } from './gate.ts';
import { git } from './git.ts';
import { all, check, type Identity, identityOf, placeOf } from './identity.ts';
import { offeredOf, type PackSources } from './packs.ts';
import { type Documents, keepDocuments, type Project, sheet } from './project.ts';
import { looksSecret } from './secrets.ts';
import { readState } from './state.ts';
import { takeReference } from './strays.ts';

/** What git knows of the project. An address can carry a password: it is left where it is. */
async function fromGit(root: string): Promise<Identity> {
  const [remote, branch] = await Promise.all([
    git(root, 'config', '--get', 'remote.origin.url'),
    git(root, 'symbolic-ref', '--short', 'HEAD'),
  ]);
  const found = { remote: remote?.trim(), branch: branch?.trim() };
  return Object.fromEntries(Object.entries(found).filter(([, one]) => one && !looksSecret(one)));
}

const originOf = async (root: string): Promise<string | undefined> =>
  (await git(root, 'config', '--get', 'remote.origin.url'))?.trim();

/** Where the repository of a project is: `above`, its folder is a part of another one, which is not touched. */
export async function repositoryOf({ root }: Pick<Project, 'root'>): Promise<'own' | 'above' | 'none'> {
  const from = await git(root, 'rev-parse', '--show-prefix');
  return from === undefined ? 'none' : from.trim() ? 'above' : 'own';
}

/** Gives the repository the address that the person said. Nothing is sent there. */
async function link(root: string, address: unknown): Promise<void> {
  if (typeof address !== 'string' || (await repositoryOf({ root })) !== 'own' || (await originOf(root)))
    return;
  if ((await git(root, 'remote', 'add', 'origin', address)) === undefined) {
    throw new EngineError('damaged', 'Git did not take the address of the repository');
  }
}

/**
 * Makes the folder a repository, when the person agrees to it. One that is there, or above, is left as it is. `remote` is
 * the address of the sheet when they were shown it: the sheet can have come with the folder, from somebody else.
 */
export async function initRepository(project: Project, { remote }: { remote?: string } = {}): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    if (remote !== undefined && remote !== (await identityOf(project)).values.remote)
      throw new EngineError('changed', 'The address of the repository has changed since it was read');
    if ((await repositoryOf(project)) !== 'none')
      throw new EngineError('exists', 'There is a repository already');
    if ((await git(root, 'init', '-q')) === undefined)
      throw new EngineError('no-git', 'Git made no repository. Is it on this computer?');
    const { branch } = await fromGit(root);
    await fillIn(project, {
      ...(branch === undefined ? {} : { branch }),
      ...(remote === undefined ? {} : { remote }),
    });
    // Nothing could be compared before.
    await takeReference(project);
  });
}

/** Moves the documents in or out of git, as long as the kickoff lasts: after it, there are commits that hold them. */
async function move(project: Project, documents: Documents): Promise<void> {
  if ((await readState(project)).stage !== 0) {
    throw new EngineError('not-at-work', 'Where the documents are kept is said at the kickoff');
  }
  await keepDocuments(project, documents);
}

/**
 * Writes what the person answered in the identity sheet, and what git says. The rest of the sheet, and the comments they
 * wrote there, stay as they are.
 */
export async function fillIdentity(project: Project, given: Identity): Promise<void> {
  // What they open is not a value: see readings.ts.
  if ('reads' in given) throw new EngineError('damaged', 'The person opens a folder, and does not write it');
  for (const [name, value] of Object.entries(given)) check(name, value);
  await alone(project.root, () => fillIn(project, given));
}

/** The person takes what is usual for all that is still missing, for their stack too. The license has none: they choose it. */
export async function keepUsual(project: Project, sources?: PackSources): Promise<void> {
  await alone(project.root, async () => {
    const offered = sources ? await offeredOf(project, sources) : {};
    await fillIn(project, { ...offered, ...(await identityOf(project)).usual });
  });
}

/** The same, for the one who holds the project already, and has checked what is given. */
export async function fillIn(project: Project, given: Identity): Promise<void> {
  const { root } = project;
  const document: Document = parseDocument((await read(root, sheet)) ?? '');
  if (document.errors.length > 0) throw new EngineError('damaged', `Not an identity sheet: ${sheet}`);
  const { values } = await identityOf(project);
  const { remote, documents } = given;
  const origin = remote === undefined ? undefined : await originOf(root);
  if (origin && origin !== remote) {
    throw new EngineError('exists', 'The repository of the project has another address already');
  }
  if (documents !== undefined && documents !== values.documents) await move(project, documents as Documents);
  // What git says of the address is what is true, whatever the sheet came with.
  const { remote: said, ...known } = await fromGit(root);
  const whole: Identity = { ...known, ...values, ...(said === undefined ? {} : { remote: said }), ...given };
  for (const [name] of all) {
    if (whole[name] === undefined || whole[name] === values[name]) continue;
    const [first = name, ...rest] = placeOf(name);
    // Left empty, or holding something else, it has no place for a value.
    if (rest.length > 0 && !isMap(document.get(first))) document.set(first, document.createNode({}));
    document.setIn([first, ...rest], whole[name]);
  }
  await write(root, sheet, document.toString({ lineWidth: 0 }));
  await link(root, remote);
  await log(project, 'identity', { fields: Object.keys(given) });
}
