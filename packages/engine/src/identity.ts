import { basename } from 'node:path';
import { languageFrom, languageNamed } from './conversation.ts';
import { EngineError } from './errors.ts';
import { commandFrom, isCommand, isReport } from './forms.ts';
import { licenses } from './licenses.ts';
import { type Project, readSheet } from './project.ts';
import { looksSecret } from './secrets.ts';
import { isName } from './state.ts';
import { isOne } from './tree.ts';

export type IdentityField =
  | 'name'
  | 'purpose'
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
  | 'reads'
  | 'code'
  | 'testCommand'
  | 'testReport'
  | 'localStack'
  | 'localAddress'
  | 'themes'
  | 'acceptance'
  | 'testFiles'
  | 'goesOnline'
  | 'siteCheck'
  | 'deploymentFiles'
  | 'variablesCheck'
  | 'deployCommand'
  | 'gates';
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
const orNone =
  (check: Check): Check =>
  (value) =>
    value === 'none' || check(value);
/** A folder of the project, by its path from there. */
const isFolder: Check = (value) =>
  isLine(value) && !/^([\\/]|[a-z]:)|(^|[\\/])\.\.([\\/]|$)/i.test(value as string);

/** What the app writes itself goes neither in what is of git, nor in what is of the engine. */
const isOfProject: Check = (value) =>
  isFolder(value) && !/^(\.[\\/]+)*(\.git|\.dummy-proof)([\\/]|$)/i.test(value as string);

/** Where the code goes: not in the documents either. */
const isOfCode: Check = (value) =>
  isOfProject(value) && !/^(\.[\\/]+)*(\.|docs)([\\/]|$)/i.test(value as string);

/** Names that have nothing of a test: a pattern that takes one of them would take the code for tests. */
const anyFile = ['a', 'a.b', 'a/b', 'a/b.c', 'a/b/c.d', 'src/a', 'src/a.b', 'src/a/b.c', 'src/a/b/c.d'];
/** The files of the tests, by their folders or their names. */
const isOfTests: Check = (value) =>
  isOfCode(value) &&
  !anyFile.some((name) => isOne(name, value as string)) &&
  !['', 'a/', 'src/', 'src/a/', 'src/a/b/'].some((folder) => takesCodeOf(folder, value as string));

const ordinary = ['index', 'main', 'app', 'users', 'open-hours'];
/**
 * Whether a pattern takes the files of a folder by nothing but their extension: `*.js` does, and `*.test.js` does not. The
 * extension is the one of the pattern, whatever it is.
 */
function takesCodeOf(folder: string, pattern: string): boolean {
  if (!/[*?{[]/.test(pattern)) return false;
  const end = /\.((?:\{[^{}]*\}|\[[^\]]+\]|[\w*?])+)$/.exec(pattern)?.[1] ?? '';
  const choices = /\{([^{}]*)\}/.exec(end)?.[1]?.split(',') ?? [''];
  const endings = choices.map((one) =>
    end
      .replace(/\{[^{}]*\}/, one)
      .replace(/\[(.)[^\]]*\]/g, '$1')
      .replace(/[*?]/g, 'a'),
  );
  return ordinary.some((name) =>
    ['', ...endings.filter((one) => /^\w+$/.test(one)).map((one) => `.${one}`)].some((ending) =>
      isOne(`${folder}${name}${ending}`, pattern),
    ),
  );
}

/** Where the acceptance tests of a batch go: a folder at least, then a file or a folder that has its name. */
const isByBatch: Check = (value) =>
  isOfCode(value) &&
  /^([^\\/{}*?[\]]+\/)+[^\\/{}*?[\]]*\{batch\}[^\\/{}*?[\]]*\/?$/.test(value as string) &&
  !/(^|\/)\.\//.test(value as string);

/** The place of the tests of one batch, from the one of all. */
export const acceptancePlace = (convention: string, batch: string): string =>
  convention.replace(/\/$/, '').replace('{batch}', batch);

/** The address of a repository. Git reads a program in some, and an option in others. */
const isAddress: Check = (value) => isLine(value) && !/^-|::|\s/.test(value as string);

/**
 * Where the product answers on this computer, and nowhere else: a name that never leaves it, and a port. The app opens its
 * pages there to take them.
 */
export const isLocalHost = (hostname: string): boolean =>
  /^(([\w-]+\.)*localhost|([\w-]+\.)+test|127(\.\d{1,3}){3}|\[::1\])$/.test(hostname);
const isLocal: Check = (value) => {
  if (!isLine(value) || !URL.canParse(value as string)) return false;
  const { protocol, hostname, username, password, pathname, search, hash } = new URL(value as string);
  return (
    /^https?:$/.test(protocol) &&
    isLocalHost(hostname) &&
    `${username}${password}${search}${hash}` === '' &&
    pathname === '/'
  );
};

export interface Field {
  holds: Check;
  /** What it is when the person says nothing. Without it, the field waits for them, or stays out of the sheet. */
  usual?: unknown;
  optional?: true;
  /** It is asked after the kickoff: by the stack, or before the mockups. */
  later?: true;
  /** Its place in the sheet, when it is not under its own name. */
  at?: [string, string];
}

const when = oneOf('each-batch', 'on-request', 'never');

/** What the kickoff asks once, in the order it is shown, then what the stack decides, at the planning. */
const fields: Record<IdentityField, Field> = {
  name: { holds: isLine },
  // What somebody makes for others has others beside it: the planning looks at them first. Nobody can guess it.
  purpose: { holds: oneOf('sell', 'publish', 'internal', 'learn') },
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
  brand: { holds: isOfProject, usual: 'assets/brand/' },
  // A name, and not a sentence: nothing of the project could be read with a pack that nobody can find.
  packs: { holds: listOf((value) => isName(value)), usual: ['core'] },
  work: { holds: oneOf('sub-agents', 'in-series'), usual: 'sub-agents' },
  // What to take after, as it is asked. The sheet has what the person opened, one by one: see readings.ts.
  reads: { holds: oneOf('none', 'rules', 'model'), optional: true },
  code: { holds: listOf(isOfCode, 1), later: true, at: ['writes', 'code'] },
  testCommand: { holds: isCommand, later: true, at: ['tests', 'command'] },
  testReport: { holds: (value) => isReport(value) && isFolder(value), later: true, at: ['tests', 'report'] },
  localStack: { holds: isCommand, later: true, at: ['stack', 'command'] },
  localAddress: { holds: listOf(isLocal, 1), later: true, at: ['stack', 'address'] },
  themes: { holds: listOf(oneOf('light', 'dark'), 1), later: true },
  acceptance: { holds: isByBatch, later: true, at: ['tests', 'acceptance'] },
  testFiles: { holds: listOf(isOfTests, 1), later: true, at: ['tests', 'files'] },
  // A library, or a tool that people run on their computer, does not go online.
  goesOnline: { holds: oneOf('yes', 'no'), usual: 'yes', optional: true },
  // `none`: the person signs that step. They have said it, and are not asked again.
  siteCheck: { holds: orNone(isCommand), later: true, at: ['online', 'check'] },
  deploymentFiles: { holds: orNone(listOf(isOfCode, 1)), later: true, at: ['writes', 'deployment'] },
  variablesCheck: { holds: orNone(isCommand), later: true, at: ['online', 'variables'] },
  deployCommand: { holds: orNone(isCommand), later: true, at: ['online', 'deploy'] },
  // The gates in option. `none`: the person said that there is none.
  gates: { holds: orNone(listOf(isLine, 1)), usual: ['secrets'], optional: true },
};

/** What the agent asks at the kickoff, as long as it is missing. The rest is for the person, beside the session. */
export const fieldsToAsk: readonly IdentityField[] = [
  'purpose',
  'license',
  'visibility',
  'conversation',
  'documentsLanguage',
  'codeLanguage',
  'interfaceLanguages',
  'push',
];

/** What the stack decides: the agent asks it once the stack is there. */
export const fieldsOfStack: readonly IdentityField[] = [
  'code',
  'testFiles',
  'testCommand',
  'testReport',
  'localStack',
  'localAddress',
];

/** What a pack can say is usual, for the projects of its stack. The rest is for the person, whatever they build. */
export const fieldsOfPacks: readonly IdentityField[] = [...fieldsOfStack, 'acceptance'];

/** What the project has of its own to go online. Each one can stay empty: the person signs that step. */
export const fieldsOfOnline: readonly IdentityField[] = [
  'deploymentFiles',
  'variablesCheck',
  'deployCommand',
  'siteCheck',
];

/** The fields that hold a command. The person who chooses one agrees that it runs. */
export const isCommandField = (name: string): boolean =>
  ['testCommand', 'localStack', 'siteCheck', 'variablesCheck', 'deployCommand'].includes(name);

export const all: [IdentityField, Field][] = Object.entries(fields) as [IdentityField, Field][];

export const isField = (name: string): name is IdentityField => Object.hasOwn(fields, name);

/** Where a field is in the sheet. */
export const placeOf = (name: IdentityField): string[] => fields[name].at ?? [name];

/** What is written there, whether the field can hold it or not. */
export const saidIn = (sheet: unknown, name: IdentityField): unknown =>
  placeOf(name).reduce((found, key) => Object(found)[key], sheet);

/** What the sheet says of a field, or nothing when it has no value, or not one that it can have. */
export function fieldIn(sheet: Record<string, unknown>, name: IdentityField): unknown {
  const said = saidIn(sheet, name);
  return fields[name].holds(said) ? said : undefined;
}

/**
 * The fields that hold something, and no value that they can have. Read, they are empty: nothing else than this shows them.
 * The sheet has the list of what the person opened, and the field only says what for: that one is never wrong.
 */
export const wrongIn = (sheet: Record<string, unknown>): { field: IdentityField; value: unknown }[] =>
  all.flatMap(([field, { holds }]) => {
    const value = saidIn(sheet, field);
    const isFine = value === undefined || value === null || field === 'reads' || holds(value);
    return isFine ? [] : [{ field, value }];
  });

/** Whether a field can have this value. */
export const fieldTakes = (name: IdentityField, value: unknown): boolean => fields[name].holds(value);

/** The same, and what is usual as long as nobody said anything. */
export const usualIn = (sheet: Record<string, unknown>, name: IdentityField): unknown =>
  fieldIn(sheet, name) ?? fields[name].usual;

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
  const good = all.filter(([name, { holds }]) => holds(saidIn(said, name)));
  const known = new Set(good.map(([name]) => name));
  const isDue = ({ optional, later }: Field) => !optional && !later;
  const missing = all.flatMap(([name, one]) => (known.has(name) || !isDue(one) ? [] : [name]));
  const usual: Identity = Object.fromEntries(all.map(([name, one]) => [name, one.usual]));
  usual.name = basename(root);
  return {
    values: Object.fromEntries(good.map(([name]) => [name, saidIn(said, name)])),
    missing,
    usual: Object.fromEntries(
      missing.flatMap((name) => (usual[name] === undefined ? [] : [[name, usual[name]]])),
    ),
  };
}

/** Whether a field holds a list, that a person writes with commas. */
const isList = (name: string): boolean =>
  [
    'interfaceLanguages',
    'packs',
    'code',
    'testFiles',
    'themes',
    'localAddress',
    'deploymentFiles',
    'gates',
  ].includes(name);

/**
 * The patterns of the files of tests. None when they take all that the code has: every file would be a test, and none
 * would wait for a red one.
 */
export function testFilesIn(sheet: Record<string, unknown>): string[] {
  const [tests, code] = [saidIn(sheet, 'testFiles'), saidIn(sheet, 'code')];
  if (!fields.testFiles.holds(tests)) return [];
  const patterns = tests as string[];
  const isAll =
    fields.code.holds(code) &&
    (code as string[]).every((one) =>
      patterns.some((pattern) => {
        const folder = one.replace(/\/(\*\*)?$/, '');
        return isOne(folder, pattern) || takesCodeOf(`${folder}/`, pattern);
      }),
    );
  return isAll ? [] : patterns;
}

/** The folder that holds the acceptance tests of every batch, or nothing before the person said where. */
export function acceptanceFolder(sheet: Record<string, unknown>): string | undefined {
  const said = saidIn(sheet, 'acceptance');
  if (!isByBatch(said)) return undefined;
  const place = acceptancePlace(said as string, 'batch');
  return place.slice(0, place.lastIndexOf('/'));
}

/** Whether a file is the code of the product: neither a test, nor what is around it and lets the tests run. */
export function isOfProduct(name: string, sheet: Record<string, unknown>, installs: string[]): boolean {
  const folder = acceptanceFolder(sheet);
  const others = [...testFilesIn(sheet), ...(folder ? [folder] : []), ...installs];
  return !others.some((pattern) => isOne(name, pattern));
}

const ofLanguage: readonly string[] = ['codeLanguage', 'documentsLanguage', 'conversation'];

/** The value of a field, from the words of an option or of the person. What they read is what is written. */
export function valueFrom(name: string, words: string): unknown {
  const parts = () =>
    words
      // A pattern has its own, between braces.
      .split(/,(?![^{}]*\})/)
      .map((one) => one.trim())
      .filter(Boolean);
  const isNone =
    words.trim() === 'none' && (name === 'gates' || (fieldsOfOnline as readonly string[]).includes(name));
  const value = isNone
    ? 'none'
    : isCommandField(name)
      ? commandFrom(words)
      : name === 'interfaceLanguages'
        ? words
            .split(/[,;/&\n]|\s(?:and|et)\s/i)
            .filter((one) => one.trim())
            .map(languageFrom)
        : isList(name)
          ? parts()
          : ofLanguage.includes(name)
            ? languageFrom(words)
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
