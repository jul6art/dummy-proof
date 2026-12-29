// The way in for a project that has code, for who wants to work in it at once: one page, already filled with what its
// repository says, that the person corrects and signs. Nothing is written before that, and nothing out of `.dummy-proof/`.
import { basename } from 'node:path';
import { codeIn, licenseThere } from './adoption.ts';
import type { BoxTemplate } from './checklist.ts';
import { EngineError } from './errors.ts';
import { read } from './files.ts';
import { git } from './git.ts';
import { fieldTakes, type Identity, type IdentityField } from './identity.ts';
import { fillIdentity } from './kickoff.ts';
import type { License } from './licenses.ts';
import { offeredBy, type PackSources } from './packs.ts';
import { createProject, type Project } from './project.ts';
import { looksSecret } from './secrets.ts';

/** What the project tells its agents already. It is shown, and it stays where it is. */
export interface Instructions {
  path: string;
  lines: number;
  text: string;
}

/** What the page says of a folder that has code, before anybody signs. */
export interface Entry {
  /** Of its last commit. */
  files: number;
  commits: number;
  name: string;
  /** From the title of its README, or from the name of its folder. */
  nameFrom: 'readme' | 'folder';
  branch?: string;
  license?: License;
  instructions: Instructions[];
  documentsLanguage: string;
  /** Of what its README is written in, when that can be told. */
  isLanguageRead: boolean;
  /** What runs its tests, and the file that they write, as the pack of its stack has them. `known`: what says that it is of it. */
  tests?: { command: string[]; report: string; pack: string; known: string[] };
}

const told = ['CLAUDE.md', 'AGENTS.md'];
const readmes = ['README.md', 'readme.md', 'Readme.md', 'README.markdown', 'README'];
const mostRead = 200_000;

/** The words that a text cannot do without, in the two languages that the documents of this product have. */
const usualWords = {
  en: /\b(the|and|of|to|is|with|for|this|you)\b/gi,
  fr: /(?<![\p{L}])(le|la|les|et|des|du|est|avec|pour|une|dans)(?![\p{L}])/giu,
};

function languageOf(text: string): string | undefined {
  const prose = text.replace(/```[\s\S]*?```|`[^`]*`|https?:\S+/g, ' ');
  const [en = 0, fr = 0] = [usualWords.en, usualWords.fr].map((words) => prose.match(words)?.length ?? 0);
  if (Math.max(en, fr) < 5) return undefined;
  return fr > en ? 'fr' : 'en';
}

/** The first title of a README, as words. */
function titleOf(text: string): string | undefined {
  const line = /^#\s+(.+)$/m.exec(text.replace(/```[\s\S]*?```/g, ''))?.[1];
  const title = line
    ?.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>|[*_`#]/g, '')
    .trim();
  return title && title.length <= 80 && fieldTakes('name', title) && !looksSecret(title) ? title : undefined;
}

/** Reads what the page starts from, or nothing when the folder has no code in a commit. */
export async function entryOf(root: string, sources: PackSources): Promise<Entry | undefined> {
  const code = await codeIn(root);
  if (!code) return undefined;
  // One that leads out of the project, or that is too long, is not there.
  const textOf = (path: string) => read(root, path, mostRead).catch(() => undefined);
  const [counted, branch, license, texts, instructions, tests] = await Promise.all([
    git(root, 'rev-list', '--count', 'HEAD', '--', '.'),
    git(root, 'symbolic-ref', '--short', 'HEAD'),
    licenseThere(root),
    Promise.all(readmes.map(textOf)),
    Promise.all(told.map(async (path) => ({ path, text: await textOf(path) }))),
    offeredBy(root, sources),
  ]);
  const readme = texts.find(Boolean) ?? '';
  const title = titleOf(readme);
  const language = languageOf(readme);
  const on = branch?.trim();
  return {
    files: code.files.length,
    commits: Number(counted) || 0,
    name: title ?? basename(root),
    nameFrom: title === undefined ? 'folder' : 'readme',
    ...(on && fieldTakes('branch', on) && !looksSecret(on) ? { branch: on } : {}),
    ...(license ? { license } : {}),
    instructions: instructions.flatMap(({ path, text }) =>
      text?.trim() ? [{ path, text, lines: text.trimEnd().split('\n').length }] : [],
    ),
    documentsLanguage: language ?? 'en',
    isLanguageRead: language !== undefined,
    ...(tests ? { tests } : {}),
  };
}

/** What the person can say on this page, and nothing else. */
const itsFields: IdentityField[] = [
  'name',
  'branch',
  'license',
  'documentsLanguage',
  'conversation',
  'testCommand',
  'testReport',
];

/**
 * Takes a project as it is: the person has signed the page. It is at the development at once, and the stages before it are
 * said to be taken as they are, never to be done.
 */
export async function enterProject(
  folder: string,
  checklist: BoxTemplate[],
  given: Identity,
): Promise<Project> {
  for (const [name, value] of Object.entries(given))
    if (!itsFields.includes(name as IdentityField) || !fieldTakes(name as IdentityField, value))
      throw new EngineError('damaged', `The field ${name} cannot be this`);
  const project = await createProject(folder, { documents: 'repository', checklist, enters: true });
  await fillIdentity(project, given);
  return project;
}
