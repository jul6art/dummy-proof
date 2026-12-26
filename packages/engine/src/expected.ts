/** A number of tests, or as many as the same box had in the last finished batch. */
export type Floor = number | 'last-batch';

/** What can prove a box. Nothing here means "the agent says so". */
export type Expected =
  /** A report of tests: at least one, all green, and not fewer than the floor. */
  | {
      type: 'tests';
      /** A program and its arguments. Without them, the ones of the identity sheet. */
      command?: string[];
      /** Where it writes its JUnit report, a `.xml` file. The last one is removed before each run. */
      report?: string;
      atLeast?: Floor;
      /** Skipped tests are shown and let through, unless the box refuses them. */
      skipped?: 'refused';
      covers?: string[];
      minutes?: number;
    }
  /** A program that ends well, and prints what it should: a regular expression. */
  | { type: 'command'; command: string[]; prints: string; covers?: string[]; minutes?: number }
  /** A number in a JSON file, at the end of these keys. */
  | { type: 'score'; file: string; value: string[]; atLeast: number }
  /** A file that is there, that is not empty, and that holds this regular expression. */
  | { type: 'file'; path: string; contains?: string }
  /** Images, as wide as they should be. */
  | { type: 'capture'; images: { path: string; width: number; height?: number }[] }
  /** The signature of the person, for these files as they are. */
  | { type: 'signature'; of?: string[] }
  /** Every ruling of the person, named by its id in one of these files or folders. */
  | { type: 'rulings'; in: string[] }
  /** The identity sheet, each field it needs filled. */
  | { type: 'identity' }
  /** The files of the starter kit that the person approved, as they approved them. */
  | { type: 'kit' }
  /** The license, in the first commit. */
  | { type: 'license' };

export type ProofType = Expected['type'];

/** How many minutes a program has, when its box does not say. */
export const longestRun = 15;

type Check = (value: unknown) => boolean;
const text: Check = (value) => typeof value === 'string' && value !== '';
export const isCommand = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((one) => typeof one === 'string') &&
  value[0] !== '';
const texts: Check = (value) => isCommand(value) && value.every(text);
/** The engine removes this file: nothing else it could name ends so. */
export const isReport = (value: unknown): value is string =>
  typeof value === 'string' && /[^/\\]\.xml$/i.test(value);
const count: Check = (value) => Number.isInteger(value) && (value as number) > 0;
const time: Check = (value) => typeof value === 'number' && value > 0 && value <= 240;
const pattern: Check = (value) => {
  try {
    return text(value) && new RegExp(value as string, 'mu') instanceof RegExp;
  } catch {
    return false;
  }
};
const images: Check = (value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((one: unknown) => {
    const { path, width, height } = Object(one) as Record<string, unknown>;
    return text(path) && count(width) && (height === undefined || count(height));
  });

/** What each kind needs, then what it can have. */
const forms: Record<ProofType, [Record<string, Check>, Record<string, Check>]> = {
  tests: [
    {},
    {
      command: isCommand,
      report: isReport,
      atLeast: (value) => value === 'last-batch' || count(value),
      skipped: (value) => value === 'refused',
      covers: texts,
      minutes: time,
    },
  ],
  command: [
    { command: isCommand, prints: pattern },
    { covers: texts, minutes: time },
  ],
  score: [{ file: text, value: texts, atLeast: (value) => typeof value === 'number' }, {}],
  file: [{ path: text }, { contains: pattern }],
  capture: [{ images }, {}],
  signature: [{}, { of: texts }],
  rulings: [{ in: texts }, {}],
  identity: [{}, {}],
  kit: [{}, {}],
  license: [{}, {}],
};

/** Says what is wrong in what a box expects, or nothing. A mistake here would be a box nothing can tick. */
export function wrongIn(expected: unknown): string | undefined {
  const { type, ...given } = Object(expected) as Record<string, unknown>;
  const form = typeof type === 'string' && Object.hasOwn(forms, type) ? forms[type as ProofType] : undefined;
  if (!form) return 'no proof the engine knows';
  const [needed, possible] = form;
  for (const [name, check] of Object.entries(needed))
    if (!check(given[name])) return `${type}, and its ${name}`;
  for (const [name, value] of Object.entries(given)) {
    if (!(name in needed) && !possible[name]?.(value)) return `${type}, and its ${name}`;
  }
  return undefined;
}
