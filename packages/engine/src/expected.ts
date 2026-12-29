import { isCommand, isPageTool, isReport, isReportOfLines, isReportOfNumbers } from './forms.ts';
import { isField } from './identity.ts';
import { isStep, type Step } from './online.ts';

/** What a question can be about, for a box to ask that it was decided. */
const topics = ['stack', 'mockups', 'market'] as const;
export type Topic = (typeof topics)[number];
export const isTopic = (value: unknown): value is Topic => topics.includes(value as Topic);

/** A number of tests, or as many as the same box had in the last finished batch. */
export type Floor = number | 'last-batch';

/** What can prove a box. Nothing here means "the agent says so". */
export type Expected =
  /** A report of tests: at least one, all green, and not fewer that ran than the floor. */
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
  /**
   * Tests that are green, and that run something of each file of the product that the batch has changed: at a stage, of each
   * one that it has. When a file has functions, one of them ran: to load it is not enough. `of`: which files have lines to run, as patterns, and `except`, which of them are not asked for.
   * `lines`: the report that says it, in the format of lcov, an `.info` file that is removed before each run like the other.
   */
  | {
      type: 'coverage';
      of: string[];
      except?: string[];
      lines: string;
      command?: string[];
      report?: string;
      covers?: string[];
      minutes?: number;
    }
  /**
   * A program that ends well, and prints what it should: a regular expression, that every pack gives. `once`: it does
   * something out of the project, and is not run again as long as its proof holds.
   */
  | {
      type: 'command';
      command: string[];
      prints?: string;
      covers?: string[];
      minutes?: number;
      once?: true;
    }
  /** A program that counts what is filled in, and says it like `12/12`. What it prints is kept nowhere. */
  | { type: 'filled'; command: string[]; covers?: string[] }
  /** A step of the go-live: what the identity sheet has for it, or the signature of the person. */
  | { type: 'step'; is: Step }
  /**
   * A number in a JSON file, at the end of these keys: a floor, a ceiling, or both. `command`: what writes the file, a
   * `.report.json` one, that is removed before each run. A tool that found something can end badly: the number says it, and not the way it ends.
   */
  | {
      type: 'score';
      file: string;
      value: string[];
      atLeast?: number;
      atMost?: number;
      command?: string[];
      covers?: string[];
      minutes?: number;
    }
  /**
   * A file that is there, that is not empty, and that holds this regular expression. `sections`: its titles, each in the
   * languages it can have, with something written under it. `during`: written again since the batch started, and naming it.
   * `version`: it says the number of the version that is tagged. `images`: it shows some, that the person has seen. `sources`:
   * how many it names at least, one a line of a list or of a table, each with its address and the day it was read.
   */
  | {
      type: 'file';
      path: string;
      contains?: string;
      sections?: Record<string, string>[];
      during?: 'batch';
      version?: 'tagged';
      images?: 'seen';
      sources?: number;
    }
  /** Images, as wide as they should be. */
  | { type: 'capture'; images: { path: string; width: number; height?: number }[] }
  /**
   * The signature of the person, for these files as they are. `joined`: for images that they join to it, one at least.
   * `optional`: some of these files may not be there. They are told, and sign that there is nothing.
   */
  | { type: 'signature'; of?: string[]; joined?: true; optional?: true }
  /**
   * Every ruling of the person, named by its id in one of these files or folders, but the ones that the engine wrote in their
   * place itself. `about`: only the ones on this, and one at least, that nothing has to name when there is no `in`.
   */
  | { type: 'rulings'; in?: string[]; about?: Topic }
  /** The identity sheet, each field it needs filled: the ones of the kickoff, or these. */
  | { type: 'identity'; of?: string[] }
  /**
   * For each element that the person listed: three proposals at least, one at least that they kept, or the images of the
   * ones they kept.
   */
  | { type: 'mockups'; holds: 'proposals' | 'choices' | 'images' }
  /** The files of the brand, made from the logo that they kept. */
  | { type: 'brand' }
  /**
   * The batches are planned, each one has its decision record with these titles, each one has its acceptance tests and they
   * are red, the person accepted every record, or every batch is done.
   */
  | {
      type: 'breakdown';
      holds: 'batches' | 'records' | 'tests' | 'accepted' | 'done';
      sections?: Record<string, string>[];
      minutes?: number;
    }
  /**
   * The acceptance tests of the batch, and no other: all red before its code, or all green after it. `installs`: what
   * is around the code, and can be written before: without it, nothing runs the tests. `there`: they describe the code that
   * was there before the project was taken on, and the batch changes none of it.
   */
  | { type: 'acceptance'; holds: 'red' | 'green' | 'there'; installs?: string[]; minutes?: number }
  /**
   * The code as it is was reviewed, and nothing that the review found is open. `past`: a small batch that changes no more files
   * and lines than that, and none of these files, patterns of what the project installs, is not asked for it.
   */
  | { type: 'review'; past?: { files: number; lines: number; dependencies?: string[] } }
  /** Each screen that the batch changes was taken by the app as it is now, and the person saw that it is right. */
  | { type: 'screens' }
  /**
   * What a tool of the project finds on these screens, as the app takes them: each one, at each width and in each theme.
   * `tool`: its file, that runs in the page. A serious fault, or a critical one, holds the batch.
   */
  | { type: 'faults'; tool: string }
  /** The batch says which workarounds it leaves, or none, and the register says the same. The review reads that. */
  | { type: 'workarounds' }
  /** Each workaround that a program can look up was looked up since the stage was opened, and the program answered. */
  | { type: 'lookups' }
  /** Nothing that looks like a key, in what the batch changes. At a stage, in all of the project. */
  | { type: 'secrets' }
  /** All of the project is in a commit that names the batch, and that is pushed when the identity sheet says so. */
  | { type: 'commit' }
  /** The delivery record, as the person had it made, and that is the one of the project as it is. */
  | { type: 'delivery' }
  /** No question waits for the person. */
  | { type: 'questions' }
  /** The files of the starter kit that the person approved, as they approved them. */
  | { type: 'kit' }
  /** The license, in the first commit. */
  | { type: 'license' }
  /** The last commit has the tag of a version, and all of the project is in it. */
  | { type: 'version' };

export type ProofType = Expected['type'];

/** How many minutes a program has, when its box does not say. */
export const longestRun = 15;

type Check = (value: unknown) => boolean;
const text: Check = (value) => typeof value === 'string' && value !== '';
const texts: Check = (value) => isCommand(value) && value.every(text);
const count: Check = (value) => Number.isInteger(value) && (value as number) > 0;
const isNumber: Check = (value) => typeof value === 'number' && Number.isFinite(value);
const time: Check = (value) => typeof value === 'number' && value > 0 && value <= 240;
/** A pattern that can be read. */
export const isPattern: Check = (value) => {
  try {
    return text(value) && new RegExp(value as string, 'mu') instanceof RegExp;
  } catch {
    return false;
  }
};
const titles: Check = (value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((one: unknown) => {
    const said = Object.values(Object(one) as object);
    return typeof one === 'object' && said.length > 0 && said.every(text);
  });
const images: Check = (value) =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((one: unknown) => {
    const { path, width, height } = Object(one) as Record<string, unknown>;
    return text(path) && count(width) && (height === undefined || count(height));
  });

const isSize: Check = (value) => {
  const { files, lines, dependencies } = Object(value) as Record<string, unknown>;
  return count(files) && count(lines) && (dependencies === undefined || texts(dependencies));
};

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
  coverage: [
    { of: texts, lines: isReportOfLines },
    { except: texts, command: isCommand, report: isReport, covers: texts, minutes: time },
  ],
  command: [
    { command: isCommand, prints: isPattern },
    { covers: texts, minutes: time },
  ],
  // Of the identity sheet alone: a pack does not say how a project counts what it keeps to itself.
  filled: [{ command: () => false }, {}],
  step: [{ is: isStep }, {}],
  score: [
    { file: text, value: texts },
    { atLeast: isNumber, atMost: isNumber, command: isCommand, covers: texts, minutes: time },
  ],
  file: [
    { path: text },
    {
      contains: isPattern,
      sections: titles,
      during: (value) => value === 'batch',
      version: (value) => value === 'tagged',
      images: (value) => value === 'seen',
      sources: (value) => Number.isSafeInteger(value) && (value as number) > 0,
    },
  ],
  capture: [{ images }, {}],
  signature: [{}, { of: texts, joined: (value) => value === true, optional: (value) => value === true }],
  rulings: [{}, { in: texts, about: isTopic }],
  identity: [{}, { of: (value) => texts(value) && (value as string[]).every(isField) }],
  mockups: [{ holds: (value) => ['proposals', 'choices', 'images'].includes(String(value)) }, {}],
  brand: [{}, {}],
  breakdown: [
    { holds: (value) => ['batches', 'records', 'tests', 'accepted', 'done'].includes(String(value)) },
    { sections: titles, minutes: time },
  ],
  acceptance: [
    { holds: (value) => value === 'red' || value === 'green' || value === 'there' },
    { installs: texts, minutes: time },
  ],
  review: [{}, { past: isSize }],
  screens: [{}, {}],
  faults: [{ tool: isPageTool }, {}],
  workarounds: [{}, {}],
  lookups: [{}, {}],
  secrets: [{}, {}],
  commit: [{}, {}],
  delivery: [{}, {}],
  questions: [{}, {}],
  kit: [{}, {}],
  license: [{}, {}],
  version: [{}, {}],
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
  if (type === 'signature' && given.of && given.joined) return `${type}, and its joined`;
  if (type === 'signature' && given.optional && !given.of) return `${type}, and its optional`;
  if (type === 'rulings' && !given.in && !given.about) return `${type}, and its in`;
  if (type === 'score' && given.atLeast === undefined && given.atMost === undefined)
    return `${type}, and its atLeast`;
  if (type === 'score' && Number(given.atLeast ?? -Infinity) > Number(given.atMost ?? Infinity))
    return `${type}, and its atMost`;
  if (type === 'score' && given.command && !isReportOfNumbers(given.file)) return `${type}, and its file`;
  return undefined;
}
