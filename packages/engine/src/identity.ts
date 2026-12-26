import { basename } from 'node:path';
import { type Document, parseDocument } from 'yaml';
import { languageNamed } from './conversation.ts';
import { EngineError } from './errors.ts';
import { alone, read, write } from './files.ts';
import { log } from './gate.ts';
import { type Project, readSheet, sheet } from './project.ts';
import { looksSecret } from './secrets.ts';
import { git } from './tree.ts';

export type IdentityField =
  | 'name'
  | 'remote'
  | 'branch'
  | 'url'
  | 'domain'
  | 'codeLanguage'
  | 'documentsLanguage'
  | 'conversation'
  | 'interfaceLanguages'
  | 'license'
  | 'visibility'
  | 'commit'
  | 'push'
  | 'tag'
  | 'brand'
  | 'packs'
  | 'work';
export type Identity = Partial<Record<IdentityField, unknown>>;

type Check = (value: unknown) => boolean;
const longest = 300;
const isLine: Check = (value) =>
  typeof value === 'string' && value.trim() !== '' && value.length <= longest && !/\p{Cc}/u.test(value);
const isLanguage: Check = (value) => languageNamed(value) !== undefined;
const oneOf =
  (...known: string[]): Check =>
  (value) =>
    known.includes(value as string);
const listOf =
  (check: Check, least = 0): Check =>
  (value) =>
    Array.isArray(value) &&
    value.length >= least &&
    value.every(check) &&
    new Set(value).size === value.length;
/** A folder of the project, by its path from there. */
const isFolder: Check = (value) =>
  isLine(value) && !/^([\\/]|[a-z]:)|(^|[\\/])\.\.([\\/]|$)/i.test(value as string);

interface Field {
  holds: Check;
  /** What it is when the person says nothing. Without it, the field waits for them, or stays out of the sheet. */
  usual?: unknown;
  optional?: true;
}

const when = oneOf('each-batch', 'on-request', 'never');

/** What the kickoff asks once, in the order it is shown. The tests and the code wait for the stack, at the planning. */
const fields: Record<IdentityField, Field> = {
  name: { holds: isLine },
  remote: { holds: isLine, optional: true },
  branch: { holds: isLine, optional: true },
  url: { holds: isLine, optional: true },
  domain: { holds: isLine, optional: true },
  codeLanguage: { holds: isLanguage, usual: 'en' },
  documentsLanguage: { holds: isLanguage, usual: 'en' },
  conversation: { holds: isLanguage, usual: 'en' },
  interfaceLanguages: { holds: listOf(isLanguage, 1), usual: ['en'] },
  // The person chooses it: nobody gives away their work by leaving a field as it was.
  license: { holds: isLine },
  visibility: { holds: oneOf('private', 'public'), usual: 'private' },
  commit: { holds: isLine, usual: 'One commit for each batch, named after it' },
  push: { holds: when, usual: 'on-request' },
  tag: { holds: when, usual: 'on-request' },
  brand: { holds: isFolder, usual: 'assets/brand/' },
  packs: { holds: listOf(isLine), usual: ['core'] },
  work: { holds: oneOf('sub-agents', 'in-series'), usual: 'sub-agents' },
};

const all = Object.entries(fields) as [IdentityField, Field][];

/** What the identity sheet says, and the fields that still wait for the person, in their order. */
export async function identityOf({
  root,
}: Pick<Project, 'root'>): Promise<{ values: Identity; missing: IdentityField[] }> {
  const said = await readSheet(root);
  const good = all.filter(([name, { holds }]) => holds(said[name]));
  const known = new Set(good.map(([name]) => name));
  return {
    values: Object.fromEntries(good.map(([name]) => [name, said[name]])),
    missing: all.flatMap(([name, { optional }]) => (known.has(name) || optional ? [] : [name])),
  };
}

/** Whether a field holds a list, that a person writes with commas. */
const isList = (name: string): boolean => name === 'interfaceLanguages' || name === 'packs';

/** The value of a field, from the words of an option or of the person. What they read is what is written. */
export function valueFrom(name: string, words: string): unknown {
  const value = isList(name)
    ? words
        .split(',')
        .map((one) => one.trim())
        .filter(Boolean)
    : words.trim();
  check(name, value);
  return value;
}

function check(name: string, value: unknown): void {
  const field = Object.hasOwn(fields, name) ? fields[name as IdentityField] : undefined;
  if (!field?.holds(value)) throw new EngineError('damaged', `Not a value of the identity sheet: ${name}`);
  // The sheet is committed, and read by the agent. The value stays out of the message too.
  if ([value].flat().some((one) => looksSecret(String(one)))) {
    throw new EngineError('secret', `This looks like a key or a password, and the sheet keeps none: ${name}`);
  }
}

/** What git knows of the project. An address can carry a password: it is left where it is. */
async function fromGit(root: string): Promise<Identity> {
  const [remote, branch] = await Promise.all([
    git(root, 'config', '--get', 'remote.origin.url'),
    git(root, 'symbolic-ref', '--short', 'HEAD'),
  ]);
  const found = { remote: remote?.trim(), branch: branch?.trim() };
  return Object.fromEntries(
    Object.entries(found).filter(([, one]) => isLine(one) && !looksSecret(one ?? '')),
  );
}

/**
 * Writes what the person answered in the identity sheet, and what is usual, or what git says, where they said nothing.
 * The rest of the sheet, and the comments they wrote there, stay as they are.
 */
export async function fillIdentity(project: Project, given: Identity): Promise<void> {
  for (const [name, value] of Object.entries(given)) check(name, value);
  await alone(project.root, () => fillIn(project, given));
}

/** The same, for the one who holds the project already, and has checked what is given. */
export async function fillIn(project: Project, given: Identity): Promise<void> {
  const { root } = project;
  const document: Document = parseDocument((await read(root, sheet)) ?? '');
  if (document.errors.length > 0) throw new EngineError('damaged', `Not an identity sheet: ${sheet}`);
  const { values } = await identityOf(project);
  const usual = Object.fromEntries(all.flatMap(([name, one]) => ('usual' in one ? [[name, one.usual]] : [])));
  const whole: Identity = { name: basename(root), ...usual, ...(await fromGit(root)), ...values, ...given };
  for (const [name] of all) {
    if (whole[name] !== undefined && whole[name] !== values[name]) document.set(name, whole[name]);
  }
  await write(root, sheet, document.toString({ lineWidth: 0 }));
  await log(project, 'identity', { fields: Object.keys(given) });
}
