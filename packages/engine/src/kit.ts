import { createHash } from 'node:crypto';
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import { adoptionOf } from './adoption.ts';
import { languageNamed } from './conversation.ts';
import { plain } from './ends.ts';
import { EngineError } from './errors.ts';
import { alone, isByLink, longestLines, read, readAsIs, whenFree, write } from './files.ts';
import { log } from './gate.ts';
import { git } from './git.ts';
import { gatesIn } from './guard.ts';
import { type Identity, identityOf } from './identity.ts';
import { repositoryOf } from './kickoff.ts';
import { isLicense, isSigned, type License, namesHolder, sign } from './licenses.ts';
import { fill, type Pack, type PackSources, packsOf } from './packs.ts';
import { documents, type Project, readSheet } from './project.ts';
import { checkSource } from './readings.ts';
import { settingsOf } from './rules.ts';
import { looksSecret } from './secrets.ts';
import { readState } from './state.ts';
import { isUnder, nameOf } from './tree.ts';

/** A file the project would start with, and what is in its place. */
export interface KitFile {
  path: string;
  text: string;
  /** `git`: a program that git runs on this computer. It is in no commit. */
  from: 'pack' | 'agent' | 'license' | 'git';
  /** The files the agent says it took this from. Each one was there, and open to it. */
  takenFrom?: string[];
  /** `taken`: what is there is not a text, or is behind a link. Nothing is written over it. */
  state: 'new' | 'changed' | 'same' | 'taken';
  /** What is there now, when it is another text. */
  before?: string;
}

/** The files a project starts with, as the person reads them before any is written. */
export interface Kit {
  files: KitFile[];
  license: License;
  /** What the license still waits for: who holds the rights, or the text they bring. */
  needs?: 'holder' | 'text';
  /** The message of the commit, as the pack would say it. */
  message: string;
  repository: 'own' | 'above' | 'none';
  /** Whether the commit would be the first one. */
  isFirst: boolean;
  /** What else goes in that commit: the brief, and the state of the project. */
  beside: string[];
  /** The mark of all this: the person approves what they were shown, and nothing else. */
  print: string;
}

/** What the agent proposed, and the license the person brought: on this machine, and out of git. */
const proposed = '.dummy-proof/proofs/raw/kit.json';
export const ownLicense = '.dummy-proof/proofs/raw/license.txt';
const longest = 100_000;
const mostFiles = 60;
const mostSources = 20;

type KitText = Pick<KitFile, 'path' | 'text' | 'takenFrom' | 'from'>;

const damaged = (why: string) => new EngineError('damaged', why);

/** A path that each system takes: a project is opened on the one of anybody. */
const isPortable = (path: string): boolean =>
  path.length <= 200 &&
  !/[\p{C}\\:*?"<>|]/u.test(path) &&
  !path.startsWith('/') &&
  path.split('/').every(
    (part) =>
      part &&
      !/[. ]$/.test(part) &&
      !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part) &&
      // The short name of another one, on Windows: `GIT~1` is `.git`.
      !/~\d+(\.|$)/.test(part),
  );

/** The name of a file that can be proposed, or a refusal: some are of git, of the engine, or of the person alone. */
async function nameFor(root: string, path: unknown, isOfPack = false): Promise<string> {
  const outside = (why: string) => new EngineError('outside', `${why}: ${JSON.stringify(path)}`);
  if (typeof path !== 'string') throw damaged('A file has a path');
  const parts = posix.normalize(path).split('/');
  if (path.startsWith('/') || parts.includes('..')) throw outside('This path leaves the project');
  if (parts.some((part) => /^\.git$/i.test(part))) throw outside('This is written by git alone');
  if (/^\.dummy-proof$/i.test(parts[0] ?? '')) throw outside('This belongs to the engine');
  if (path !== parts.join('/') || !isPortable(path)) throw damaged(`Not a path for each system: ${path}`);
  if (await isByLink(root, path)) {
    // The person made it: the file of a pack is shown, and is not written.
    if (isOfPack) return path;
    throw outside('This path goes through a link');
  }
  let name: string;
  try {
    // Under the name it has, where a system does not tell capitals apart.
    name = await nameOf(root, path);
  } catch (error) {
    if (error instanceof EngineError) throw error;
    if (isOfPack) return path;
    throw damaged(`Something else is in the way: ${path}`);
  }
  if ((await settingsOf(root)).some((one) => one.toLowerCase() === name.toLowerCase()))
    throw outside('Only the person writes the settings of the agent');
  if (name === 'docs/history.md' || isUnder(name, 'docs/brief')) throw outside('The brief does not change');
  if (isLicense(name)) throw outside('The license is the one the person chose, word for word');
  return name;
}

function checkText(path: string, text: unknown): asserts text is string {
  if (typeof text !== 'string' || !text.trim() || text.length > longest || text.includes('\0'))
    throw damaged(`Not a text that can be proposed: ${path}`);
  if (looksSecret(text)) throw new EngineError('secret', `This looks like it holds a key: ${path}`);
}

/** The one of these files that is in the place of another, by a name that is the same for some systems, or a folder. */
function inTheWay(names: string[], name: string): string | undefined {
  const wanted = name.toLowerCase();
  return names.find((one) => {
    const other = one.toLowerCase();
    return other === wanted || other.startsWith(`${wanted}/`) || wanted.startsWith(`${other}/`);
  });
}

type Proposed = Pick<KitFile, 'text' | 'takenFrom'>;

async function readProposed(root: string): Promise<Map<string, Proposed>> {
  try {
    const files = JSON.parse((await read(root, proposed, longestLines)) ?? '{}');
    return new Map(
      Object.entries(Object(files)).flatMap(([path, one]): [string, Proposed][] => {
        const { text, takenFrom } = Object(one);
        if (typeof text !== 'string') return [];
        const from = Array.isArray(takenFrom) ? takenFrom.slice(0, mostSources).map(String) : [];
        return [[path, { text, ...(from.length > 0 ? { takenFrom: from } : {}) }]];
      }),
    );
  } catch {
    return new Map();
  }
}

const isTitle = (line: string): boolean => /^#{1,6}\s/.test(line);

/** The titles of a text, its paragraphs, and the items of its lists, on one line each. */
function blocksOf(text: string): string[] {
  const blocks: string[] = [];
  let isOpen = false;
  for (const line of text.split(/\r?\n/)) {
    const words = line.trim();
    const isApart = !words || isTitle(words) || /^(-{3,}|\*{3,})$/.test(words);
    if (isTitle(words)) blocks.push(words);
    if (!isApart) {
      if (isOpen && !/^([-*+]|\d+[.)])\s/.test(words)) blocks.push(`${blocks.pop()} ${words}`);
      else blocks.push(words);
    }
    isOpen = !isApart;
  }
  return blocks;
}

/** Each rule that the agent adds to the ones of the pack, or of the person, says where it was read. A title is read as one. */
async function checkRules(project: Project, { path, text }: KitText, before: string[]): Promise<void> {
  const known = new Set(before.flatMap(blocksOf));
  for (const block of blocksOf(text).filter((one) => !known.has(one))) {
    const cited = /\(((?:`[^`]+`[,;\s]*)+)\)\.?$/.exec(block)?.[1];
    if (!cited) {
      throw damaged(
        `Each rule that is added to ${path} says at its end where you read it, like "(\`../model/CLAUDE.md:12\`)" or ` +
          `"(\`docs/history.md\`)". This one does not: "${block.slice(0, 120)}"`,
      );
    }
    for (const [, source = ''] of cited.matchAll(/`([^`]+)`/g)) await checkSource(project, source);
  }
}

async function checkKickoff(project: Project): Promise<void> {
  if ((await readState(project)).stage !== 0) {
    throw new EngineError('not-at-work', 'The starter kit is for the kickoff');
  }
}

/**
 * Keeps what the agent proposes for the starter kit: files of its own, or other words for the ones of the pack. None of
 * them is written in the project before the person approves it.
 */
export async function proposeKit(
  project: Project,
  files: { path: string; text: string; takenFrom?: string[] }[],
  sources: PackSources,
): Promise<string[]> {
  const { root } = project;
  if (!Array.isArray(files) || files.length === 0) throw damaged('A proposal has files');
  await checkKickoff(project);
  const [{ packs }, { values, usual }] = await Promise.all([packsOf(project, sources), identityOf(project)]);
  const ofPacks = await filesOf(root, packs, { ...usual, ...values }, await licensePath(root));
  const given = new Map<string, Proposed>();
  for (const { path, text, takenFrom = [] } of files.map((one) => Object(one))) {
    const name = await nameFor(root, path);
    checkText(name, text);
    if (given.has(name)) throw damaged(`Proposed twice: ${name}`);
    if (!Array.isArray(takenFrom) || takenFrom.length > mostSources)
      throw damaged(`${mostSources} files at most for each one that you took after: ${name}`);
    for (const source of takenFrom) await checkSource(project, source);
    const pack = ofPacks.get(name);
    if (pack?.cites) {
      const there = await placeOf(root, name);
      const before = [pack.text, ...(typeof there === 'object' ? [there.text] : [])];
      await checkRules(project, { path: name, text, from: 'agent' }, before);
    }
    given.set(name, { text, ...(takenFrom.length > 0 ? { takenFrom } : {}) });
  }
  await alone(root, async () => {
    const all = new Map([...(await readProposed(root)), ...given]);
    const names = [...all.keys()];
    const wrong = names.find((name, i) => inTheWay(names.slice(0, i), name));
    if (wrong) throw damaged(`Two files want the same place: ${wrong}`);
    if (names.length > mostFiles) throw damaged(`${mostFiles} files at most`);
    await write(root, proposed, `${JSON.stringify(Object.fromEntries(all), null, 2)}\n`, longestLines);
    await log(project, 'proposed', { files: [...given.keys()] });
  });
  return [...given.keys()];
}

/** What is in the place of a file: a text, nothing, or something that is not to be written over. */
async function placeOf(root: string, path: string): Promise<{ text: string } | 'taken' | undefined> {
  if (await isByLink(root, path)) return 'taken';
  try {
    const found = await lstat(join(root, path));
    if (!found.isFile() || found.size > 1024 * 1024) return 'taken';
    return {
      text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        await whenFree(() => readFile(join(root, path))),
      ),
    };
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? undefined : 'taken';
  }
}

async function seen(root: string, file: KitText): Promise<KitFile> {
  const there = await placeOf(root, file.path);
  if (there === undefined) return { ...file, state: 'new' };
  if (there === 'taken') return { ...file, state: 'taken' };
  return plain(there.text) === plain(file.text)
    ? { ...file, state: 'same' }
    : { ...file, state: 'changed', before: there.text };
}

/** Kept on this machine, where any program can write, a proposal is looked at again. */
async function fits(root: string, path: string, text: string): Promise<string | undefined> {
  try {
    const name = await nameFor(root, path);
    checkText(name, text);
    return name;
  } catch (error) {
    if (error instanceof EngineError) return undefined;
    throw error;
  }
}

const licensePath = async (root: string): Promise<string> =>
  (await readdir(root, { withFileTypes: true })).find((one) => !one.isDirectory() && isLicense(one.name))
    ?.name ?? 'LICENSE';

/** The license the person chose, in the file that has it already, or in a new one. */
async function licenseFor(
  root: string,
  license: License,
  { core, language, holder }: { core: string; language: string; holder: string },
): Promise<{ path: string; text: string; needs?: Kit['needs'] }> {
  const path = await licensePath(root);
  if (license === 'own') {
    const brought = await readAsIs(root, ownLicense);
    if (brought !== undefined) return { path, text: brought };
    // The one that is there is theirs too.
    const there = await placeOf(root, path);
    return typeof there === 'object' ? { path, text: there.text } : { path, text: '', needs: 'text' };
  }
  const name = license === 'all-rights-reserved' ? `${license}.${language}` : license;
  const text = await read(core, `licenses/${name}.txt`);
  if (text === undefined) throw new EngineError('unknown', `No text for this license: ${license}`);
  if (!namesHolder(license)) return { path, text };
  // As it is until they say who: the text shows where the name goes.
  if (!holder) {
    // Signed before, it is the one that is there.
    const there = await placeOf(root, path);
    const isIts = typeof there === 'object' && isSigned(there.text, text);
    return isIts ? { path, text: there.text } : { path, text, needs: 'holder' };
  }
  return { path, text: sign(text, { holder, year: new Date().getFullYear() }) };
}

const isHolder = (holder: string): boolean => holder.length <= 200 && !/\p{Cc}/u.test(holder);

/** The name of a language, in one of the languages of the kit. */
const inWords = (tag: unknown, language: string): string => {
  const known = languageNamed(tag);
  if (!known) return String(tag);
  return new Intl.DisplayNames([language], { type: 'language' }).of(String(tag)) ?? known.name;
};

const documentsIn = (values: Identity): string => languageNamed(values.documentsLanguage)?.language ?? 'en';
const languageOf = (texts: Record<string, string>, wanted: string): string =>
  Object.hasOwn(texts, wanted) ? wanted : 'en';

/** The files of the packs by their names, in the words of the project. */
async function filesOf(
  root: string,
  packs: Pack[],
  values: Identity,
  licenseFile: string,
): Promise<Map<string, { text: string; cites?: true }>> {
  const files = new Map<string, { text: string; cites?: true }>();
  const hadCode = (await adoptionOf({ root })) !== undefined;
  for (const { path, texts, cites, adopted } of packs.flatMap(({ kit }) => kit.files)) {
    if (hadCode && adopted === false) continue;
    const language = languageOf(texts, documentsIn(values));
    const about = {
      name: String(values.name),
      license: licenseWords(values.license as License, language),
      licenseFile,
      codeLanguage: inWords(values.codeLanguage, language),
      documentsLanguage: inWords(values.documentsLanguage, language),
    };
    const text = fill(texts[language] ?? '', about);
    files.set(await nameFor(root, path, true), { text, ...(cites ? { cites } : {}) });
  }
  return files;
}

/** Where git looks for what it runs before a commit. */
const hookPath = '.git/hooks/pre-commit';
const quoted = (path: string) => `'${path.replaceAll("'", "'\\''")}'`;
const mark = '# Dummy-Proof:';

/**
 * What stops a commit made by hand that holds a key, as the hooks of the agent do for its own. Nothing when the project is
 * not a repository of its own, or when the person has their hooks elsewhere. A hook of theirs is never written over.
 */
async function hookOf(root: string, guard: PackSources['guard']): Promise<KitFile | undefined> {
  if (!guard) return undefined;
  const isOwn = (await lstat(join(root, '.git')).catch(() => undefined))?.isDirectory();
  // Each call to git sets the last one, so that it runs none.
  const elsewhere = (await git(root, 'config', '--get-all', 'core.hooksPath'))?.trimEnd().split('\n') ?? [];
  if (!isOwn || elsewhere.length > 1) return undefined;
  const [runtime, program] = guard;
  const text = `#!/bin/sh
${mark} before each commit made by hand here, it reads the lines that are added. It stops the commit when
# one of them looks like a key, a password or a token. Git shares no hook: this one is on this computer only.
runtime=${quoted(runtime)}
program=${quoted(program)}
if [ ! -f "$program" ] || [ ! -x "$runtime" ]; then
  echo 'Dummy-Proof is not where it was: nobody looked for keys in this commit.' >&2
  exit 0
fi
ELECTRON_RUN_AS_NODE=1 exec "$runtime" "$program"
`;
  const file = await seen(root, { path: hookPath, text, from: 'git' });
  const isTheirs = file.state === 'changed' && !file.before?.includes(mark);
  return isTheirs ? { path: hookPath, text, from: 'git', state: 'taken' } : file;
}

/** A document that the agent is about to write, as the pack has it, in the language of the documents of the project. */
export async function templateOf(project: Project, sources: PackSources, path: string): Promise<string> {
  const [{ packs }, { values, usual }] = await Promise.all([packsOf(project, sources), identityOf(project)]);
  const documents = packs.flatMap((pack) => pack.documents);
  // The last pack knows the project best.
  const found = documents.findLast((one) => one.path === path);
  if (!found) {
    const names = [...new Set(documents.map((one) => one.path))].join(', ');
    throw new EngineError(
      'unknown',
      `No pack has a form for this document. There is one for: ${names || 'none'}`,
    );
  }
  const all = { ...usual, ...values };
  return fill(found.texts[languageOf(found.texts, documentsIn(all))] ?? '', { name: String(all.name) });
}

/** What goes in the commit of the kickoff with the files of the kit, when the documents are kept in the repository. */
async function besideOf({ root, documents: kept }: Project): Promise<string[]> {
  if (kept !== 'repository') return [];
  const ours = ['.dummy-proof', ...documents.slice(0, 2).map((name) => `docs/${name}`)];
  const listed = await git(
    root,
    '--literal-pathspecs',
    'ls-files',
    '-z',
    '-c',
    '-o',
    '--exclude-standard',
    '--',
    ...ours,
  );
  return listed?.split('\0').filter(Boolean) ?? [];
}

/**
 * The starter kit of a project, once its identity sheet is filled: the files of the packs, in the language of its
 * documents, the ones the agent proposed over them, and the license. Nothing after the kickoff. `isDraft`: before all of
 * the sheet is filled, with what is usual for the rest, for the agent to write its own words meanwhile.
 */
export async function kitOf(
  project: Project,
  sources: PackSources,
  { holder = '', isDraft = false }: { holder?: string; isDraft?: boolean } = {},
): Promise<Kit | undefined> {
  const { root } = project;
  if ((await readState(project)).stage !== 0) return undefined;
  const { values: said, missing, usual } = await identityOf(project);
  if (missing.length > 0 && !isDraft) return undefined;
  const values = { ...usual, ...said };
  // Nothing is usual for the license: nobody chooses it for the person.
  if (!values.license) return undefined;
  const who = holder.trim();
  if (!isHolder(who) || looksSecret(who)) throw damaged('Not the name of who holds the rights');
  const { packs } = await packsOf(project, sources);
  const wanted = documentsIn(values);

  const license = values.license as License;
  const { needs, ...its } = await licenseFor(root, license, {
    core: sources.core,
    language: ['en', 'fr'].includes(wanted) ? wanted : 'en',
    holder: who,
  });
  const files = new Map<string, KitText>();
  for (const [name, { text }] of await filesOf(root, packs, values, its.path))
    files.set(name, { path: name, text, from: 'pack' });
  for (const [path, { text, takenFrom }] of await readProposed(root)) {
    const name = await fits(root, path, text);
    if (!name) continue;
    const other = inTheWay([its.path, ...files.keys()], name);
    // The same file, in other words. One that would be a folder of another has no place.
    if (!other || files.has(other)) {
      if (other && other.length !== name.length) continue;
      const about = { text, from: 'agent' as const, ...(takenFrom ? { takenFrom } : {}) };
      files.set(other ?? name, { path: other ?? name, ...about });
    }
  }
  const all = await Promise.all(
    [{ ...its, from: 'license' as const }, ...files.values()].map((one) => seen(root, one)),
  );
  const hook = gatesIn(await readSheet(root)).includes('secrets') && (await hookOf(root, sources.guard));
  if (hook) all.push(hook);
  const messages = packs.findLast(({ kit }) => kit.message)?.kit.message ?? {};
  const [repository, beside, head] = await Promise.all([
    repositoryOf(project),
    besideOf(project),
    git(root, 'rev-parse', '-q', '--verify', 'HEAD'),
  ]);
  return {
    files: all.sort((one, other) => (one.path < other.path ? -1 : 1)),
    license,
    ...(needs ? { needs } : {}),
    message: messages[languageOf(messages, wanted)] ?? '',
    repository,
    isFirst: head === undefined,
    beside,
    print: createHash('sha256')
      .update(JSON.stringify([all, needs ?? '']))
      .digest('hex'),
  };
}

/** How the files of the kit name the license. */
function licenseWords(license: License, language: string): string {
  const isFrench = language === 'fr';
  if (license === 'all-rights-reserved') return isFrench ? 'Tous droits réservés' : 'All rights reserved';
  if (license === 'own') return isFrench ? 'Une licence propre au projet' : 'A license of its own';
  return license;
}
