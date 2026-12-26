import { basename } from 'node:path';
import { languageNamed } from './conversation.ts';
import { EngineError } from './errors.ts';
import { licenses } from './licenses.ts';
import { type Project, readSheet } from './project.ts';
import { looksSecret } from './secrets.ts';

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
  | 'documents'
  | 'commit'
  | 'push'
  | 'tag'
  | 'brand'
  | 'packs'
  | 'work'
  | 'reads';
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

/** The address of a repository. Git reads a program in some, and an option in others. */
const isAddress: Check = (value) => isLine(value) && !/^-|::|\s/.test(value as string);

export interface Field {
  holds: Check;
  /** What it is when the person says nothing. Without it, the field waits for them, or stays out of the sheet. */
  usual?: unknown;
  optional?: true;
}

const when = oneOf('each-batch', 'on-request', 'never');

/** What the kickoff asks once, in the order it is shown. The tests and the code wait for the stack, at the planning. */
const fields: Record<IdentityField, Field> = {
  name: { holds: isLine },
  remote: { holds: isAddress, optional: true },
  branch: { holds: isLine, optional: true },
  url: { holds: isLine, optional: true },
  domain: { holds: isLine, optional: true },
  codeLanguage: { holds: isLanguage, usual: 'en' },
  documentsLanguage: { holds: isLanguage, usual: 'en' },
  conversation: { holds: isLanguage, usual: 'en' },
  interfaceLanguages: { holds: listOf(isLanguage, 1), usual: ['en'] },
  // The person chooses it: nobody gives away their work by leaving a field as it was.
  license: { holds: oneOf(...licenses) },
  visibility: { holds: oneOf('private', 'public'), usual: 'private' },
  // Said when the project is made, and until the kickoff is over.
  documents: { holds: oneOf('repository', 'local') },
  commit: { holds: isLine, usual: 'One commit for each batch, named after it' },
  push: { holds: when, usual: 'on-request' },
  tag: { holds: when, usual: 'on-request' },
  brand: { holds: isFolder, usual: 'assets/brand/' },
  packs: { holds: listOf(isLine), usual: ['core'] },
  work: { holds: oneOf('sub-agents', 'in-series'), usual: 'sub-agents' },
  // What to take after, as it is asked. The sheet has what the person opened, one by one: see readings.ts.
  reads: { holds: oneOf('none', 'rules', 'model'), optional: true },
};

/** What the agent asks at the kickoff, as long as it is missing. The rest is for the person, beside the session. */
export const fieldsToAsk: readonly IdentityField[] = [
  'license',
  'visibility',
  'conversation',
  'documentsLanguage',
  'codeLanguage',
  'interfaceLanguages',
  'push',
];

export const all: [IdentityField, Field][] = Object.entries(fields) as [IdentityField, Field][];

export interface Sheet {
  values: Identity;
  /** The fields that still wait for the person, in their order. */
  missing: IdentityField[];
  /** What these would be, as is usual. Nobody took it yet. */
  usual: Identity;
}

/** What the identity sheet says, and what it waits for. */
export async function identityOf({ root }: Pick<Project, 'root'>): Promise<Sheet> {
  const said = await readSheet(root);
  const good = all.filter(([name, { holds }]) => holds(said[name]));
  const known = new Set(good.map(([name]) => name));
  const missing = all.flatMap(([name, { optional }]) => (known.has(name) || optional ? [] : [name]));
  const usual: Identity = Object.fromEntries(all.map(([name, one]) => [name, one.usual]));
  usual.name = basename(root);
  return {
    values: Object.fromEntries(good.map(([name]) => [name, said[name]])),
    missing,
    usual: Object.fromEntries(
      missing.flatMap((name) => (usual[name] === undefined ? [] : [[name, usual[name]]])),
    ),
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

export function check(name: string, value: unknown): void {
  const field = Object.hasOwn(fields, name) ? fields[name as IdentityField] : undefined;
  const wrong = new EngineError('damaged', `Not a value of the identity sheet: ${name}`);
  if (!field) throw wrong;
  // The sheet is committed, and read by the agent. The value stays out of the message too.
  if ([value].flat().some((one) => looksSecret(String(one)))) {
    throw new EngineError('secret', `This looks like a key or a password, and the sheet keeps none: ${name}`);
  }
  if (!field.holds(value)) throw wrong;
}
