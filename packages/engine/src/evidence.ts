import { copyFile, readFile, rm, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { isDeepStrictEqual, stripVTControlCharacters } from 'node:util';
import { parse } from 'yaml';
import { changedIn } from './amendments.ts';
import {
  type BatchSeen,
  breakdownOf,
  isLeft,
  isOfBatch,
  isOfFile,
  recordsOf,
  statusLine,
} from './breakdown.ts';
import { changedNames, codeChangedIn, whyNotWritten } from './changes.ts';
import { fileOf, readChecklist } from './checklist.ts';
import { commitOf, notCommitted, saysVersion, startedFrom, versionOf } from './commits.ts';
import { pointsOf, toPlan, untested } from './corrections.ts';
import { deliveredIn, deliveryFiles, deliveryFolder } from './delivery.ts';
import { digestOfContent, plain } from './ends.ts';
import { unlessOutside } from './errors.ts';
import { type Expected, longestRun } from './expected.ts';
import { inside, isByLink, read, whenFree } from './files.ts';
import { findingsOf } from './findings.ts';
import { isCommand, isReport } from './forms.ts';
import { git } from './git.ts';
import { type Found, secretsLeft, secretsOfCommits } from './guard.ts';
import { acceptancePlace, type IdentityField, identityOf, isOfProduct } from './identity.ts';
import { linkedImages, sizeOf } from './images.ts';
import { type Count, countTests, ranIn, type TestSeen } from './junit.ts';
import { isExercised, type Measured, measuredIn } from './lcov.ts';
import { licenseIn } from './licenses.ts';
import { type Standing, standingOf } from './lookups.ts';
import {
  brandFolder,
  brandFrom,
  brandNames,
  imagesOf,
  isEnough,
  isOfBrand,
  keptFolder,
  type MockupElement,
  mockupsOf,
} from './mockups.ts';
import { type MovedTests, markOfNames, movedBetween, namesOf, type Reason as Why } from './names.ts';
import { groupsIn } from './patterns.ts';
import { type Project, readSheet } from './project.ts';
import { isToWrite, names, questionsLeft, rulingsOf } from './rulings.ts';
import { type Run, run } from './run.ts';
import {
  type Failure,
  type FaultSeen,
  failures,
  isFault,
  longestTool,
  lookOf,
  measuredBy,
  printToReview,
  seenImages,
} from './screens.ts';
import { sectionsMissing, sourcesIn } from './sections.ts';
import { placeAtWork, readState } from './state.ts';
import { filesAt, filesCovered, isOne, isUnder, nameOf, printOf, type Tree, treeOf } from './tree.ts';
import { leftBy, register } from './workarounds.ts';

/** Why a box stays empty. The app says each of them in the language of the person. */
const reasons = [
  'no-command',
  /** The person has not agreed to this command, for this project. */
  'not-agreed',
  'no-repository',
  'covers-nothing',
  'not-started',
  'too-long',
  'too-much',
  'cancelled',
  'exit-code',
  'files-changed',
  'report-is-code',
  'report-is-link',
  'no-report',
  'unreadable-report',
  'no-test',
  'red-tests',
  'fewer-tests',
  'skipped-tests',
  /** The tests run nothing of these files, or only load them. */
  'not-exercised',
  'not-printed',
  /** It did not say how many are filled in. */
  'no-count',
  /** Some of them are missing: `filled` says how many. */
  'not-filled',
  'no-file',
  'empty-file',
  'not-in-file',
  /** The document is the one that the batch before had left. */
  'not-rewritten',
  /** It does not name the batch. */
  'batch-not-named',
  /** The document has not these sections, or nothing is written under them. */
  'no-section',
  /** It names too few sources with the day they were read: `filled` says how many. */
  'few-sources',
  'no-number',
  /** The last commit has no tag of a version. */
  'no-version',
  /** The document does not say the number of the version that is tagged. */
  'other-version',
  /** The document shows no image, or one that is not there. */
  'no-image',
  /** One is written in a way that could show anything. */
  'unread-image',
  /** The person has not seen this image, or it is not as they saw it. */
  'not-seen-image',
  'below',
  'above',
  'not-an-image',
  'wrong-size',
  'not-signed',
  /** These rulings are in none of the documents. */
  'not-written-down',
  /** Nothing was decided about this. */
  'no-ruling',
  /** These questions wait for the person. */
  'not-answered',
  /** These elements have fewer than three proposals. */
  'not-enough',
  /** The person kept nothing of these ones. */
  'not-chosen',
  /** No batch is planned. */
  'not-planned',
  /** These batches have no file of tests. */
  'no-acceptance-test',
  /** No test of the batch names these points of the person. */
  'points-not-tested',
  /** What runs the tests does not see the ones of these batches. */
  'not-seen',
  /** These batches have tests that pass before their code is there. */
  'green-tests',
  /** The batch describes the code that was there, and has changed these files of it. */
  'code-changed',
  /** The review has not read the code as it is. */
  'not-reviewed',
  /** What the review found is not closed. */
  'open-findings',
  /** Nobody said which screens the batch changes. */
  'no-screens',
  /** The app takes the screens once the batch is reviewed. */
  'not-taken',
  /** One of them could not be taken: `failure` says why. */
  'take-failed',
  /** They wait for the eyes of the person. */
  'not-seen-yet',
  /** The person said what is wrong in these ones. */
  'to-redo',
  /** The tool that looks for faults on the screens is not in the project: `files` says where it would be. */
  'no-tool',
  /** It is there, and has not said what it found on all of these images. */
  'not-measured',
  /** It found some: `faults` says which, and where. */
  'faults-found',
  /** The batch has not said which workarounds it leaves, or the register says otherwise. */
  'no-workarounds',
  /** The app has not looked these workarounds up since the stage was opened. */
  'not-looked-up',
  /** Nobody could say whether these ones can go: no answer, or one that nobody can read. */
  'lookup-failed',
  /** Something looks like a key: `found` says where. */
  'secret-found',
  /** These files are not in a commit as they are. */
  'not-committed',
  /** The commit of the batch is on this computer only, and the identity sheet says that each batch is pushed. */
  'not-pushed',
  /** The person makes the delivery record, from the app. */
  'no-delivery',
  /** Something was changed in it since. */
  'delivery-changed',
  /** The project is not the one that it is about any more. */
  'delivery-old',
  /** These batches are not done. */
  'batches-left',
  /** The person has not accepted these decision records as they are. */
  'not-accepted',
  /** These fields of the identity sheet wait for the person. */
  'field-missing',
  /** The person has not approved the starter kit, or these files of it have changed since. */
  'not-approved',
  'no-commit',
  /** Git follows no license, in a repository that was there before the project. */
  'no-license',
  'no-license-at-first',
] as const;
export type Reason = (typeof reasons)[number];

/** What the engine read. The nature of the proof decides what is there. */
export interface Evidence {
  /** Missing when it proves the box. */
  reason?: Reason;
  command?: string[];
  seconds?: number;
  exitCode?: number;
  count?: Count;
  /** The fewest tests that would do. */
  atLeast?: number;
  /** The acceptance tests of the batches to come: they are red for now, and are not in the count. */
  toCome?: number;
  /** The mark of the names of the tests that ran, that are kept for the next batch. */
  names?: string;
  /** The tests that ran in the last finished batch and do not any more, and the ones that are new. */
  gone?: MovedTests;
  came?: MovedTests;
  /** How many other tests were green when the ones of the batch were red: its suite keeps them. */
  beside?: number;
  score?: number;
  /** The files or the images the reason speaks of. */
  files?: string[];
  /** The rulings that are written down, or the ones that are not. */
  rulings?: string[];
  /** The fields of the identity sheet that are filled, or the ones that are not. */
  fields?: string[];
  /** The sections that are not in a document, each in the languages it can have. */
  sections?: Record<string, string>[];
  /** What is drawn, by the names the person gave, or the ones that miss something. */
  elements?: string[];
  /** The batches that are planned, or the ones the reason speaks of. */
  batches?: string[];
  /** What the review found and that is closed, or what is not. */
  findings?: string[];
  /** What the person pinned, and that the tests are about, or that no test names. */
  points?: string[];
  /** The screens that the person saw, or the ones that wait. None: the batch changes no screen. */
  screens?: string[];
  /** What a tool found on the screens, by their names: only what holds the batch. */
  faults?: FaultSeen[];
  /** The workarounds that the batch leaves, or the ones that the register says otherwise. */
  workarounds?: string[];
  /** The commit of the batch. */
  commit?: string;
  /** Why a screen could not be taken, and what it is about. */
  failure?: Failure;
  about?: string;
  /** When the tests that are green were seen red. */
  redAt?: string;
  /** How many questions wait. */
  questions?: number;
  /** Where the run wrote its report: the only file it may change. */
  reports?: string[];
  /** The marks of what was read: the report, all that was printed, and the files it depends on. */
  report?: string;
  output?: string;
  /** What looks like a key, by its file, its line and its rule. What is there is not here. */
  found?: Found[];
  /** What a program counted: this many are filled in, of all of them. */
  filled?: { done: number; of: number };
  /** The number of the version that is tagged. */
  version?: string;
  tree?: string;
}

const isText = (value: unknown) => typeof value === 'string';
const isTexts = (value: unknown) => Array.isArray(value) && value.every(isText);
const isNumber = (value: unknown) => Number.isFinite(value);
const isMoved = (value: unknown) => {
  const { count, tests } = Object(value) as Record<string, unknown>;
  return (
    isNumber(count) &&
    Array.isArray(tests) &&
    tests.every((one) => {
      const { name, why } = Object(one) as Record<string, unknown>;
      return isText(name) && (why === undefined || isText(why));
    })
  );
};
const forms: Record<keyof Evidence, (value: unknown) => boolean> = {
  reason: (value) => reasons.includes(value as Reason),
  command: isCommand,
  seconds: isNumber,
  exitCode: isNumber,
  count: (value) => {
    const { tests, failures, errors, skipped } = Object(value) as Record<string, unknown>;
    return [tests, failures, errors, skipped].every(isNumber);
  },
  atLeast: isNumber,
  toCome: isNumber,
  beside: isNumber,
  names: isText,
  gone: isMoved,
  came: isMoved,
  score: isNumber,
  files: isTexts,
  reports: isTexts,
  rulings: isTexts,
  fields: isTexts,
  elements: isTexts,
  batches: isTexts,
  sections: (value) => Array.isArray(value) && value.every((one) => isTexts(Object.values(Object(one)))),
  questions: isNumber,
  findings: isTexts,
  points: isTexts,
  screens: isTexts,
  faults: (value) => Array.isArray(value) && value.every(isFault),
  workarounds: isTexts,
  commit: isText,
  failure: (value) => failures.includes(value as Failure),
  about: isText,
  redAt: isText,
  report: isText,
  output: isText,
  filled: (value) => {
    const { done, of } = Object(value) as Record<string, unknown>;
    return [done, of].every(isNumber);
  },
  found: (value) =>
    Array.isArray(value) &&
    value.every((one) => {
      const { path, line, rule } = Object(one) as Record<string, unknown>;
      return isText(path) && isText(rule) && (line === undefined || isNumber(line));
    }),
  version: isText,
  tree: isText,
};

/** Whether what a file holds has the form of an evidence. It can come from anywhere: a clone brings its proofs. */
export const isEvidence = (value: object): boolean =>
  Object.entries(forms).every(([name, check]) => {
    const one = Reflect.get(value, name);
    return one === undefined || check(one);
  });

/** Bigger than any report or page. */
const longest = 64 * 1024 * 1024;

async function content(root: string, path: string): Promise<Buffer | undefined> {
  const file = await inside(root, path);
  try {
    const found = await stat(file);
    return found.isFile() && found.size <= longest ? await whenFree(() => readFile(file)) : undefined;
  } catch {
    return undefined;
  }
}

/** Looks for a regular expression a pack wrote. Some take years on the wrong text: this one has a second. */
const holds = (pattern: string, text: string): boolean => groupsIn(pattern, text) !== undefined;

interface Runnable {
  command: string[];
  covers?: string[];
  minutes?: number;
  /** What it writes on purpose. */
  reports?: string[];
  /** What it prints is not to be kept: neither the text, nor its mark. */
  isUnkept?: true;
}

/** What a run says, or why it says nothing. The files have to be the same before and after: which ones ran, otherwise? */
async function runFor(
  root: string,
  { command, covers, minutes = longestRun, reports, isUnkept }: Runnable,
  { env, output, signal }: Context,
): Promise<{ evidence: Evidence; run?: Run }> {
  const covered = async (): Promise<Tree | undefined> => {
    const files = await filesCovered(root, covers, reports);
    return files && treeOf(root, files);
  };
  const before = await covered();
  if (!before) return { evidence: { reason: 'no-repository' } };
  // It would never be out of date.
  if (covers && before.size === 0) return { evidence: { reason: 'covers-nothing', files: covers } };
  const done = await run(root, command, {
    env,
    minutes,
    output: isUnkept ? undefined : output,
    ...(signal ? { signal } : {}),
  });
  const evidence: Evidence = {
    command,
    seconds: done.seconds,
    ...(done.exitCode === undefined ? {} : { exitCode: done.exitCode }),
    ...(reports ? { reports } : {}),
    ...(isUnkept ? {} : { output: done.output }),
    tree: printOf(before),
  };
  if (done.stopped) return { evidence: { ...evidence, reason: done.stopped } };
  if (done.exitCode === undefined) return { evidence: { ...evidence, reason: 'not-started' } };
  // Put there by the program, it would have another file read in its place.
  for (const report of reports ?? [])
    if (await isByLink(root, report))
      return { evidence: { ...evidence, reason: 'report-is-link', files: [report] } };
  const after = (await covered()) ?? new Map<string, string>();
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
    (path) => before.get(path) !== after.get(path),
  );
  if (changed.length > 0)
    return { evidence: { ...evidence, reason: 'files-changed', files: changed.slice(0, 5) } };
  return { evidence, run: done };
}

interface Ran {
  evidence: Evidence;
  written?: Buffer;
  exitCode?: number | undefined;
}

/** The runs of the tests that several boxes read, one after the other, and where each one printed. */
export type Suites = Map<string, { ran: Ran; output: string }>;

export interface Context {
  env: NodeJS.ProcessEnv;
  /** Filled in for the boxes of a gate that are proven together: the same tests are run once. */
  suites?: Suites;
  /** Stops the program when nobody waits for it any more. */
  signal?: AbortSignal;
  /** Where what the program prints is kept. */
  output: string;
  /** How to run the tests of this project, from its identity sheet. */
  tests: { command?: unknown; report?: unknown };
  /** The number of tests of the last finished batch. */
  floor(): Promise<number>;
  /** The names of the ones that ran there, when they were kept. */
  before(): Promise<string[] | undefined>;
  /** Why tests went away, as the agent says it. */
  reasons(): Promise<Why[]>;
  /** Has the names of the ones that ran now kept with the proof. */
  keep(names: string[]): void;
  /** The batch of the gate, if it is the one of a batch. */
  batch?: string;
  /** When its acceptance tests were seen red. */
  redAt(): Promise<string | undefined>;
  /** Whether the person agreed to this command. */
  isAgreed(command: string[]): Promise<boolean>;
  /** Whether the person signed files as they are. */
  isSigned(print: string): Promise<boolean>;
  /** The files of the starter kit that the person approved last, each with its mark. */
  approved(): Promise<Record<string, string> | undefined>;
}

type Read<Type extends Expected['type']> = (
  root: string,
  expected: Extract<Expected, { type: Type }>,
  context: Context,
) => Promise<Evidence>;

/** Removes the last report, that would speak for the next run. Never a file of the project: says why it does not. */
async function whyNoRoom(root: string, report: string): Promise<Evidence | undefined> {
  const known = await git(root, 'ls-files', '-z', '--', `:(literal)${await nameOf(root, report)}`);
  if (known === undefined) return { reason: 'no-repository' };
  if (known) return { reason: 'report-is-code', files: [report] };
  // Behind a link, another file would be removed: one of the person, that git ignores.
  if (await isByLink(root, report)) return { reason: 'report-is-link', files: [report] };
  try {
    await whenFree(() => rm(resolve(root, report), { force: true }));
  } catch {
    return { reason: 'unreadable-report', files: [report] };
  }
  return undefined;
}

/** What a box says of a run of the tests. `lines`: what else the run writes, to be read after it. */
type Suite = Omit<Extract<Expected, { type: 'tests' }>, 'type'> & { lines?: string };

/** Runs the tests, and reads the report that this run wrote. */
async function reportOf(
  root: string,
  expected: Pick<Suite, 'command' | 'report' | 'covers' | 'minutes' | 'lines'>,
  context: Context,
): Promise<Ran> {
  const refused = (evidence: Evidence) => ({ evidence });
  const command = expected.command ?? context.tests.command;
  const report = expected.report ?? context.tests.report;
  if (!isCommand(command) || !isReport(report)) return refused({ reason: 'no-command' });
  if (!(await context.isAgreed(command))) return refused({ reason: 'not-agreed', command });
  const reports = [report, ...(expected.lines ? [expected.lines] : [])];
  const about = JSON.stringify([command, reports, expected.covers]);
  const known = context.suites?.get(about);
  if (known) {
    // What it printed is read under the name of each box.
    await copyFile(await inside(root, known.output), await inside(root, context.output));
    return known.ran;
  }
  for (const one of reports) {
    const why = await whyNoRoom(root, one);
    if (why) return refused(why);
  }
  const { covers, minutes } = expected;
  const { evidence, run: done } = await runFor(
    root,
    { command, reports, ...(covers ? { covers } : {}), ...(minutes ? { minutes } : {}) },
    context,
  );
  if (!done) return { evidence };
  const written = await content(root, report);
  if (!written) return { evidence: { ...evidence, reason: 'no-report' } };
  const ran = { evidence, written, exitCode: done.exitCode };
  context.suites?.set(about, { ran, output: context.output });
  return ran;
}

/**
 * The files that the batch at work has put among the acceptance tests of another one, or changed there. They are tests like
 * any other, or a red one would be hidden there. After the person has accepted a change of decision, its tests are written
 * again, even in the middle of a batch.
 */
async function broughtIn(root: string, { id, tests, accepted }: BatchSeen, at: string | undefined) {
  if (accepted) return tests.filter((path) => !accepted.includes(path));
  if (!at) return [];
  const { since } = Object(parse((await read(root, fileOf({ batch: at }))) ?? '')) as { since?: unknown };
  const isSince = (await changedIn(root)).some(
    (one) => one.at > String(since) && [...one.reopened, ...one.added].includes(id),
  );
  if (isSince) return [];
  const changed = await changedNames(root, at);
  return changed ? tests.filter((path) => changed.includes(path)) : tests;
}

/**
 * Which batch a test is an acceptance test of, when that one has not started, or is opened again. They are red until its
 * code is there.
 */
async function toComeIn(
  root: string,
  at: string | undefined,
): Promise<(test: TestSeen) => BatchSeen | undefined> {
  const batches = await breakdownOf({ root });
  const isLater = ({ id, status }: BatchSeen) => (status === 'todo' || status === 'reopened') && id !== at;
  const { acceptance } = (await identityOf({ root })).values;
  if (typeof acceptance !== 'string') return () => undefined;
  const all = batches.map((one) => ({ one, place: acceptancePlace(acceptance, one.id) }));
  const later = await Promise.all(
    all
      .filter(({ one }) => isLater(one))
      .map(async (its) => ({ ...its, others: await broughtIn(root, its.one, at) })),
  );
  return ({ labels }) => {
    if (all.some(({ one, place }) => !isLater(one) && isOfBatch(labels, place, one.tests))) return undefined;
    const isNamed = (place: string, files: string[]) => files.some((file) => isOfFile(labels, place, file));
    return later.find(
      ({ one, place, others }) =>
        isOfBatch(labels, place, one.tests) &&
        // One that says its folder alone can be any of them.
        (others.length === 0 ||
          (!isNamed(place, others) &&
            isNamed(
              place,
              one.tests.filter((path) => !others.includes(path)),
            ))),
    )?.one;
  };
}

/** Whether a runner ends this way because tests are red. A signal, or a language that gave up, is something else. */
const isOfRedTests = (exitCode: number | null | undefined, red: number): boolean =>
  red > 0 &&
  typeof exitCode === 'number' &&
  exitCode > 0 &&
  (exitCode < 128 || exitCode === Math.min(red, 255));

/** What the suite has lost and gained since the last finished batch. One that is skipped has gone, as for the count. */
async function movedNow(
  root: string,
  seen: TestSeen[],
  batchOf: (test: TestSeen) => BatchSeen | undefined,
  context: Context,
): Promise<{ now: string[]; moved: Pick<Evidence, 'gone' | 'came'> }> {
  const ran = seen.filter(({ outcome }) => outcome !== 'skipped');
  const now = await namesOf(
    root,
    ran.filter((test) => !batchOf(test)),
  );
  const before = await context.before();
  if (!before) return { now, moved: {} };
  // The ones of a batch that is opened again were there, and are only left out for now.
  const there = await namesOf(
    root,
    ran.filter((test) => batchOf(test)?.status === 'reopened'),
  );
  return { now, moved: movedBetween(before, now, { there, reasons: await context.reasons() }) };
}

/** The tests are green, and there are enough of them. The ones of the batches to come are not counted. */
async function suite(root: string, expected: Suite, context: Context): Promise<Evidence> {
  const { evidence, written, exitCode } = await reportOf(root, expected, context);
  if (!written) return evidence;
  const seen: TestSeen[] = [];
  const all = countTests(written.toString('utf8'), (test) => seen.push(test));
  if (!all) return { ...evidence, reason: 'unreadable-report' };
  const batchOf = await toComeIn(root, context.batch);
  const toCome = countOf(seen.filter((test) => batchOf(test)));
  // The ones of a batch that is opened again were in the last count.
  const again = ranIn(countOf(seen.filter((test) => batchOf(test)?.status === 'reopened')));
  // What a suite says of itself, and that none of its tests says, stays in the count.
  const red = all.failures + all.errors - toCome.failures;
  const errors = Math.min(all.errors, red);
  const count = {
    tests: all.tests - toCome.tests,
    failures: red - errors,
    errors,
    skipped: all.skipped - toCome.skipped,
  };
  const atLeast = expected.atLeast === 'last-batch' ? await context.floor() : (expected.atLeast ?? 0);
  const read: Evidence = {
    ...evidence,
    count,
    ...(atLeast > 0 ? { atLeast } : {}),
    ...(toCome.tests > 0 ? { toCome: toCome.tests } : {}),
    report: digestOfContent(written),
  };
  if (count.failures + count.errors > 0) return { ...read, reason: 'red-tests' };
  if (ranIn(count) === 0) return { ...read, reason: 'no-test' };
  // A runner says no for one test that is red, whichever it is.
  if (exitCode !== 0 && !isOfRedTests(exitCode, toCome.failures)) return { ...read, reason: 'exit-code' };
  if (expected.atLeast === 'last-batch') {
    const { now, moved } = await movedNow(root, seen, batchOf, context);
    context.keep(now);
    Object.assign(read, moved, { names: markOfNames(now) });
  }
  if (ranIn(count) + again < atLeast) return { ...read, reason: 'fewer-tests' };
  if (count.skipped > 0 && expected.skipped === 'refused') return { ...read, reason: 'skipped-tests' };
  return read;
}

const tests: Read<'tests'> = suite;

/** The files of the product that have lines to run: the ones that the batch has changed, or all of them at a stage. */
async function toExercise(
  root: string,
  { of, except = [] }: { of: string[]; except?: string[] },
  batch: string | undefined,
): Promise<string[] | undefined> {
  const [changed, files, sheet] = await Promise.all([
    batch ? codeChangedIn(root, batch) : undefined,
    filesCovered(root),
    readSheet(root),
  ]);
  if (!files || (batch && !changed)) return undefined;
  const its = (changed ?? files.filter((name) => isOfProduct(name, sheet, []))).filter(
    (name) => of.some((one) => isOne(name, one)) && !except.some((one) => isOne(name, one)),
  );
  // Removed, it has no line any more.
  const isThere = await Promise.all(
    its.map(async (name) => (await stat(resolve(root, name)).catch(() => undefined))?.isFile() === true),
  );
  return its.filter((_, i) => isThere[i]);
}

/** A file that the report does not name was run by no test, as one that was only loaded. */
const coverage: Read<'coverage'> = async (root, { type: _, of, except, ...expected }, context) => {
  const evidence = await suite(root, expected, context);
  if (evidence.reason) return evidence;
  const written = await content(root, expected.lines);
  if (!written) return { ...evidence, reason: 'no-report' };
  const said = measuredIn(written.toString('utf8'));
  if (!said) return { ...evidence, reason: 'unreadable-report' };
  const files = await toExercise(root, { of, ...(except ? { except } : {}) }, context.batch);
  if (!files) return { ...evidence, reason: 'no-repository' };
  const seen = new Map<string, Measured>();
  for (const [path, one] of said) {
    // What is out of the project says nothing of it.
    const name = await nameOf(root, path).catch(unlessOutside);
    if (name) seen.set(name, one);
  }
  const idle = files.filter((name) => {
    const its = seen.get(name);
    return !its || !isExercised(its);
  });
  const read = { ...evidence, report: digestOfContent(written) };
  return idle.length > 0 ? { ...read, reason: 'not-exercised', files: idle.slice(0, 5) } : { ...read, files };
};

const command: Read<'command'> = async (root, expected, context) => {
  if (!(await context.isAgreed(expected.command))) return { reason: 'not-agreed', command: expected.command };
  const { evidence, run: done } = await runFor(root, expected, context);
  if (!done) return evidence;
  if (done.exitCode !== 0) return { ...evidence, reason: 'exit-code' };
  if (expected.prints === undefined) return evidence;
  const printed = stripVTControlCharacters((await content(root, context.output))?.toString('utf8') ?? '');
  return holds(expected.prints, printed) ? evidence : { ...evidence, reason: 'not-printed' };
};

/** What a program counted, on a line that says nothing else: the last one. */
function countIn(printed: string): { done: number; of: number } | undefined {
  const [, done, of] =
    [...printed.matchAll(/^[ \t]*(\d{1,5})[ \t]*\/[ \t]*(\d{1,5})[ \t]*\r?$/gm)].at(-1) ?? [];
  const count = { done: Number(done), of: Number(of) };
  return count.of > 0 && count.done <= count.of ? count : undefined;
}

/** What it prints can hold what the project keeps to itself: the count comes out of here, and nothing else. */
const filled: Read<'filled'> = async (root, { command, covers }, context) => {
  if (!(await context.isAgreed(command))) return { reason: 'not-agreed', command };
  const { evidence, run: done } = await runFor(
    root,
    { command, ...(covers ? { covers } : {}), isUnkept: true },
    context,
  );
  if (!done) return evidence;
  const count = countIn(stripVTControlCharacters(done.printed ?? ''));
  if (count && count.done < count.of) return { ...evidence, filled: count, reason: 'not-filled' };
  if (done.exitCode !== 0) return { ...evidence, reason: 'exit-code' };
  return count ? { ...evidence, filled: count } : { ...evidence, reason: 'no-count' };
};

/** A step is read as what the project has for it: see online.ts. */
const step: Read<'step'> = async () => ({ reason: 'not-signed' });

const version: Read<'version'> = async (root) => {
  const left = await notCommitted(root);
  if (!left) return { reason: 'no-repository' };
  if (left.length > 0) return { reason: 'not-committed', files: left.slice(0, 5) };
  const tagged = await versionOf(root);
  return tagged ? { version: tagged } : { reason: 'no-version' };
};

/**
 * Why the images of a document are not the ones that the person has seen. A product without a screen has none to show,
 * and what is on another site, like a badge, is not one of them: the card says it to the person.
 */
async function whyNotSeen(root: string, path: string, text: string): Promise<Evidence | undefined> {
  const [seen, all] = [await seenImages(root), await linkedImages(root, path, text)];
  const unread = all.filter((one) => one.is === 'unread').map(({ link }) => link);
  if (unread.length > 0) return { reason: 'unread-image', files: unread.slice(0, 5) };
  const shown = all.filter((one) => one.is !== 'elsewhere');
  if (shown.length === 0) return seen.size > 0 ? { reason: 'no-image', files: [path] } : undefined;
  for (const { link, name } of shown) {
    const image = name === undefined ? undefined : await content(root, name).catch(unlessOutside);
    if (!image || !sizeOf(image)) return { reason: 'no-image', files: [name ?? link] };
    if (!seen.has(digestOfContent(image))) return { reason: 'not-seen-image', files: [name ?? link] };
  }
  return undefined;
}

/** Runs what measures, that writes its file each time. */
async function measure(
  root: string,
  { file, command, covers, minutes }: Extract<Expected, { type: 'score' }>,
  context: Context,
): Promise<Evidence> {
  if (!command) return {};
  if (!(await context.isAgreed(command))) return { reason: 'not-agreed', command };
  const why = await whyNoRoom(root, file);
  if (why) return why;
  const its = { command, reports: [file], ...(covers ? { covers } : {}), ...(minutes ? { minutes } : {}) };
  return (await runFor(root, its, context)).evidence;
}

const score: Read<'score'> = async (root, expected, context) => {
  const { file, value, atLeast = -Infinity, atMost = Infinity } = expected;
  const evidence = await measure(root, expected, context);
  if (evidence.reason) return evidence;
  const written = await content(root, file);
  if (!written) return { ...evidence, reason: 'no-file', files: [file] };
  let found: unknown;
  try {
    found = JSON.parse(written.toString('utf8'));
  } catch {
    // Said below.
  }
  for (const key of value) {
    found = typeof found === 'object' && found !== null ? Reflect.get(found, key) : undefined;
  }
  if (typeof found !== 'number') return { ...evidence, reason: 'no-number', files: [file] };
  const read = { ...evidence, score: found, report: digestOfContent(written) };
  if (found < atLeast) return { ...read, reason: 'below' };
  return found > atMost ? { ...read, reason: 'above' } : read;
};

const file: Read<'file'> = async (root, expected, { batch }) => {
  const { path, contains, sections = [], during, version: isTagged, images, sources = 0 } = expected;
  const written = await content(root, path);
  if (!written) return { reason: 'no-file', files: [path] };
  const text = plain(written.toString('utf8'));
  if (!text.trim()) return { reason: 'empty-file', files: [path] };
  if (contains && !holds(contains, text)) return { reason: 'not-in-file', files: [path] };
  const missing = sectionsMissing(text, sections);
  if (missing.length > 0) return { reason: 'no-section', files: [path], sections: missing };
  const named = sources > 0 ? sourcesIn(text) : 0;
  if (named < sources) return { reason: 'few-sources', files: [path], filled: { done: named, of: sources } };
  if (during && !batch) return { reason: 'not-planned' };
  const why = during && batch ? await whyNotWritten(root, batch, path) : undefined;
  if (why) return { reason: why, files: [path], ...(batch ? { batches: [batch] } : {}) };
  const tagged = isTagged ? await versionOf(root) : undefined;
  if (isTagged && !tagged) return { reason: 'no-version', files: [path] };
  if (tagged && !saysVersion(text, tagged))
    return { reason: 'other-version', files: [path], version: tagged };
  const unseen = images ? await whyNotSeen(root, path, text) : undefined;
  if (unseen) return unseen;
  return {
    files: [path],
    report: digestOfContent(written),
    ...(during && batch ? { batches: [batch] } : {}),
    ...(tagged ? { version: tagged } : {}),
  };
};

const capture: Read<'capture'> = async (root, { images }) => {
  const found = await Promise.all(
    images.map(async ({ path, width, height }) => {
      const image = await content(root, path);
      const size = image && sizeOf(image);
      const fits = size?.width === width && (height === undefined || size.height === height);
      const reason: Reason | undefined = !image
        ? 'no-file'
        : !size
          ? 'not-an-image'
          : fits
            ? undefined
            : 'wrong-size';
      return { path, reason };
    }),
  );
  const [first] = found.filter(({ reason }) => reason);
  if (!first?.reason) return { files: images.map(({ path }) => path) };
  return {
    reason: first.reason,
    files: found.filter(({ reason }) => reason === first.reason).map(({ path }) => path),
  };
};

/** The mark of the files a signature is for, as they are now. */
export async function printToSign(root: string, of: string[] = []): Promise<string> {
  return printOf(await treeOf(root, await filesAt(root, of)));
}

/** Whether what would be signed is what the person kept of the mockups, when they decided that there are none. */
const hasNoMockup = async (root: string, of: string[]): Promise<boolean> =>
  of.length > 0 && of.every((path) => isUnder(path, keptFolder)) && (await mockupsOf({ root })).isNothing;

const signature: Read<'signature'> = async (root, { of = [], optional }, { isSigned }) => {
  if (await hasNoMockup(root, of)) return { elements: [] };
  for (const path of of) {
    if ((await filesAt(root, [path])).length === 0 && !optional) return { reason: 'no-file', files: [path] };
  }
  const tree = await printToSign(root, of);
  return { tree, ...((await isSigned(tree)) ? {} : { reason: 'not-signed' as const }) };
};

/** Every ruling that a document has to name, and the ones that none of these files does. A link that leaves the project names none. */
async function rulingsIn(
  root: string,
  { in: paths = [], about }: Extract<Expected, { type: 'rulings' }>,
): Promise<{ all: string[]; missing: string[] }> {
  const all = (await rulingsOf({ root }))
    .filter((one) => (about ? one.about === about : isToWrite(one)))
    .map(({ id }) => id);
  let missing = paths.length > 0 ? all : [];
  for (const path of missing.length > 0 ? await filesAt(root, paths, { withLinks: true }) : []) {
    const text = plain((await content(root, path).catch(unlessOutside))?.toString('utf8') ?? '');
    missing = missing.filter((id) => !names(text, id));
  }
  return { all, missing };
}

const rulings: Read<'rulings'> = async (root, expected) => {
  const { all, missing } = await rulingsIn(root, expected);
  if (expected.about && all.length === 0) return { reason: 'no-ruling' };
  return missing.length > 0 ? { reason: 'not-written-down', rulings: missing } : { rulings: all };
};

/** The fields a box asks for, that wait for the person. */
async function fieldsMissing(root: string, of?: string[]): Promise<{ fields: string[]; missing: string[] }> {
  const { values, missing } = await identityOf({ root });
  // A product with nothing to draw has no theme.
  const isNothing = of?.includes('themes') && (await mockupsOf({ root })).isNothing;
  if (isNothing) of = of?.filter((name) => name !== 'themes');
  const fields = of ?? Object.keys(values);
  return { fields, missing: of ? of.filter((name) => values[name as IdentityField] === undefined) : missing };
}

const identity: Read<'identity'> = async (root, { of }) => {
  const { fields, missing } = await fieldsMissing(root, of);
  return missing.length > 0 ? { reason: 'field-missing', fields: missing } : { fields };
};

/** What an image has to be: there, and of this size. */
async function wrongImage(
  root: string,
  path: string,
  size: { width: number; height: number },
): Promise<boolean> {
  const image = await content(root, path);
  const found = image && sizeOf(image);
  return found?.width !== size.width || found.height !== size.height;
}

const mockups: Read<'mockups'> = async (root, { holds: what }) => {
  const all = await mockupsOf({ root });
  const named = (some: MockupElement[]) => some.map(({ name }) => name);
  if (all.isNothing) return { elements: [] };
  if (all.elements.length === 0) return { reason: 'no-ruling' };
  const few = all.elements.filter((one) => !isEnough(one));
  if (what === 'proposals')
    return few.length > 0
      ? { reason: 'not-enough', elements: named(few) }
      : { elements: named(all.elements) };
  const left = all.elements.filter(({ kept }) => kept.length === 0);
  if (left.length > 0) return { reason: 'not-chosen', elements: named(left) };
  if (what === 'choices') return { elements: named(all.elements) };
  const images = imagesOf(all);
  if (images.length === 0) return { reason: 'no-file', files: [keptFolder] };
  const wrong = await Promise.all(images.map((one) => wrongImage(root, one.path, one)));
  const files = images.flatMap(({ path }, i) => (wrong[i] ? [path] : []));
  return files.length > 0 ? { reason: 'no-file', files } : { files: images.map(({ path }) => path) };
};

const brand: Read<'brand'> = async (root) => {
  const all = await mockupsOf({ root });
  const asked = all.elements.filter(({ id }) => isOfBrand(id));
  if (all.elements.length === 0 && !all.isNothing) return { reason: 'no-ruling' };
  // The person listed none: there is nothing to make.
  if (asked.length === 0) return { elements: [] };
  if (!brandFrom(all)) return { reason: 'not-chosen', elements: asked.map(({ name }) => name) };
  const folder = await brandFolder({ root });
  const files = brandNames(all).map((name) => `${folder}/${name}`);
  const there = await Promise.all(files.map(async (path) => (await content(root, path))?.length));
  const missing = files.filter((_, i) => !there[i]);
  return missing.length > 0 ? { reason: 'no-file', files: missing } : { files };
};

/** The files of the acceptance tests, and which batch each one is for. */
const printOfTests = async (root: string, all: BatchSeen[]): Promise<string> =>
  printOf(
    new Map([
      ...all.map(({ id, isFoundation }): [string, string] => [`batch ${id}`, String(isFoundation)]),
      ...(await treeOf(
        root,
        // One that is added since is one more to pass, and takes nothing from what was seen red.
        all.flatMap(({ tests, accepted }) => accepted ?? tests),
      )),
    ]),
  );

/**
 * Has the acceptance tests seen red, before there is any code. The ones of the foundation are not: they are red when it
 * starts. Neither are the others when nothing can run them yet, which is for the foundation to bring: the proof says so.
 */
async function redIn(root: string, all: BatchSeen[], context: Context, minutes?: number): Promise<Evidence> {
  const named = (some: BatchSeen[]) => some.map(({ id }) => id);
  const without = all.filter(({ tests }) => tests.length === 0);
  if (without.length > 0) return { reason: 'no-acceptance-test', batches: named(without) };
  const tree = await printOfTests(root, all);
  const batches = named(all);
  const others = all.filter(({ isFoundation }) => !isFoundation);
  if (others.length === 0) return { batches, tree };
  const { evidence, written } = await reportOf(root, minutes === undefined ? {} : { minutes }, context);
  const { reason, ...ran } = evidence;
  if (!written) {
    if (reason !== 'not-started' && reason !== 'no-report') return evidence;
    return { ...ran, batches, tree };
  }
  const seen: TestSeen[] = [];
  const count = countTests(written.toString('utf8'), (test) => seen.push(test));
  if (!count) return { ...evidence, reason: 'unreadable-report' };
  const { acceptance } = (await identityOf({ root })).values;
  const ofBatch = others.map((batch) => {
    const place = acceptancePlace(String(acceptance), batch.id);
    const its = seen.filter(({ labels }) => isOfBatch(labels, place, batch.tests));
    return { batch, its };
  });
  const read = { ...ran, count, report: digestOfContent(written), tree };
  // One that is skipped says nothing: it is not red.
  const unseen = ofBatch.filter(
    ({ its }) => its.length === 0 || its.some(({ outcome }) => outcome === 'skipped'),
  );
  if (unseen.length > 0)
    return { ...read, reason: 'not-seen', batches: named(unseen.map(({ batch }) => batch)) };
  const green = ofBatch.filter(({ its }) => its.some(({ outcome }) => outcome === 'green'));
  if (green.length > 0)
    return { ...read, reason: 'green-tests', batches: named(green.map(({ batch }) => batch)) };
  return { ...read, batches };
}

/** The tests of a batch, as the runner saw them. */
const countOf = (its: TestSeen[]): Count => ({
  tests: its.length,
  failures: its.filter(({ outcome }) => outcome === 'red').length,
  errors: 0,
  skipped: its.filter(({ outcome }) => outcome === 'skipped').length,
});

/** Whether the batch left the code as it was. Its tests run for another box: this one says what they describe. */
async function untouchedBy(root: string, batch: string, installs?: string[]): Promise<Evidence> {
  const changed = await codeChangedIn(root, batch, installs);
  if (!changed) return { reason: 'no-repository', batches: [batch] };
  return changed.length > 0
    ? { reason: 'code-changed', files: changed.slice(0, 5), batches: [batch] }
    : { batches: [batch] };
}

/** The whole suite runs, as it always does, and the tests of the batch are read in its report. */
const acceptance: Read<'acceptance'> = async (root, { holds: what, minutes, installs }, context) => {
  const batch = (await breakdownOf({ root })).find(({ id }) => id === context.batch);
  if (!batch) return { reason: 'not-planned' };
  const batches = [batch.id];
  if (batch.tests.length === 0) return { reason: 'no-acceptance-test', batches };
  if (what === 'there') return untouchedBy(root, batch.id, installs);
  // Seen red, they stay so as long as they are the same. Green, they are for the code as it is.
  const own = what === 'red' ? { tree: await printOfTests(root, [batch]) } : {};
  const { evidence, written } = await reportOf(root, minutes === undefined ? {} : { minutes }, context);
  if (!written) return evidence;
  const seen: TestSeen[] = [];
  const all = countTests(written.toString('utf8'), (test) => seen.push(test));
  if (!all) return { ...evidence, reason: 'unreadable-report' };
  const { acceptance: convention } = (await identityOf({ root })).values;
  const place = acceptancePlace(String(convention), batch.id);
  const its = seen.filter(({ labels }) => isOfBatch(labels, place, batch.tests));
  const count = countOf(its);
  const read: Evidence = { ...evidence, ...own, count, report: digestOfContent(written), batches };
  if (count.tests === 0 || count.skipped > 0) return { ...read, reason: 'not-seen' };
  const points = (await pointsOf({ root }, batch.id)).map(({ id }) => id);
  const left = untested(points, its);
  if (left.length > 0) return { ...read, reason: 'points-not-tested', points: left };
  if (points.length > 0) read.points = points;
  // Opened again, its code is there: what the change does not touch is green.
  if (what === 'red') {
    const isRed = batch.reopenedBy ? count.failures > 0 : count.failures === count.tests;
    const beside = seen.filter((one) => one.outcome === 'green' && !its.includes(one)).length;
    return isRed ? { ...read, beside } : { ...read, reason: 'green-tests' };
  }
  if (count.failures > 0) return { ...read, reason: 'red-tests' };
  const redAt = await context.redAt();
  // A file that could not even start names none of its tests: they did not go away.
  const isWhole = all.failures + all.errors === countOf(seen).failures;
  const { moved } = isWhole
    ? await movedNow(root, seen, await toComeIn(root, context.batch), context)
    : { moved: {} };
  return { ...read, ...moved, ...(redAt ? { redAt } : {}) };
};

const breakdown: Read<'breakdown'> = async (root, { holds: what, sections = [], minutes }, context) => {
  // A small batch is in no breakdown: it only has to be over.
  const all = (await breakdownOf({ root })).filter(({ isSmall }) => what === 'done' || !isSmall);
  if (all.length === 0) return { reason: 'not-planned' };
  const batches = all.map(({ id }) => id);
  if (what === 'batches') return { batches };
  if (what === 'done') {
    const left = all.filter(({ status }) => isLeft(status)).map(({ id }) => id);
    left.push(...(await toPlan({ root }, batches)));
    return left.length > 0 ? { reason: 'batches-left', batches: left } : { batches };
  }
  if (what === 'tests') return redIn(root, all, context, minutes);
  const records = await recordsOf({ root });
  const gone = all.filter(({ record }) => !records.some(({ path }) => path === record));
  if (gone.length > 0) return { reason: 'no-file', files: gone.map(({ record }) => record) };
  if (what === 'accepted') {
    const left = records.filter(({ status }) => status === 'proposed').map(({ path }) => path);
    return left.length > 0
      ? { reason: 'not-accepted', files: left }
      : { files: records.map(({ path }) => path) };
  }
  const mute = records.filter(({ text }) => !statusLine.test(text));
  if (mute.length > 0) return { reason: 'not-in-file', files: mute.map(({ path }) => path) };
  // One that was there before the project, for no batch, keeps the form it has.
  const short = records.flatMap(({ path, batch, text }) => {
    const missing = batch ? sectionsMissing(text, sections) : [];
    return missing.length > 0 ? [{ path, missing }] : [];
  });
  if (short.length === 0) return { batches, files: records.map(({ path }) => path) };
  const missing = sections.filter((one) => short.some((record) => record.missing.includes(one)));
  return { reason: 'no-section', files: short.map(({ path }) => path), sections: missing };
};

const review: Read<'review'> = async (root, _, { batch }) => {
  if (!batch) return { reason: 'not-planned' };
  const [{ findings, reviews }, tree] = [await findingsOf({ root }, batch), await printToReview(root, batch)];
  const left = findings.filter(({ status }) => status !== 'closed').map(({ id }) => id);
  if (left.length > 0) return { reason: 'open-findings', findings: left, batches: [batch] };
  if (!tree || reviews.at(-1)?.tree !== tree) return { reason: 'not-reviewed', batches: [batch] };
  return { findings: findings.map(({ id }) => id), tree, batches: [batch] };
};

const screens: Read<'screens'> = async (root, _, { batch }) => {
  if (!batch) return { reason: 'not-planned' };
  const look = await lookOf({ root }, batch);
  const its = { batches: [batch] };
  if (look.state === 'unsaid') return { reason: 'no-screens', ...its };
  // The review reads this answer with the code, and its own box says so.
  if (!('screens' in look)) return { screens: [], ...its };
  const names = look.screens.map(({ name }) => name);
  if (look.state === 'to-take') {
    const { failed } = look;
    if (!failed) return { reason: 'not-taken', screens: names, ...its };
    const one = look.screens.filter(({ id }) => id === failed.screen).map(({ name }) => name);
    const about = failed.about ? { about: failed.about } : {};
    return { reason: 'take-failed', screens: one, failure: failed.why, ...about, ...its };
  }
  const { images, tree } = look.taken;
  const files = images.map(({ path }) => path);
  if (look.state === 'to-see') return { reason: 'not-seen-yet', screens: names, files, ...its };
  if (look.state === 'seen') return { screens: names, files, tree, ...its };
  const wrong = [...look.screens, ...look.dropped]
    .filter(({ id }) => id in look.remarks)
    .map(({ name }) => name);
  return { reason: 'to-redo', screens: wrong, files, ...its };
};

const faults: Read<'faults'> = async (root, { tool }, { batch }) => {
  if (!batch) return { reason: 'not-planned' };
  const look = await lookOf({ root }, batch);
  const its = { batches: [batch] };
  if (look.state === 'unsaid') return { reason: 'no-screens', ...its };
  if (!('screens' in look) || look.screens.length === 0) return { screens: [], ...its };
  const nameOf = (id: string) => look.screens.find((one) => one.id === id)?.name ?? id;
  const names = look.screens.map(({ name }) => name);
  if (look.state === 'to-take') {
    const { failed } = look;
    if (!failed) return { reason: 'not-taken', screens: names, ...its };
    const about = failed.about ? { about: failed.about } : {};
    return { reason: 'take-failed', screens: [nameOf(failed.screen)], failure: failed.why, ...about, ...its };
  }
  const found = measuredBy(tool, look.taken);
  const text = await read(root, tool, longestTool).catch(() => undefined);
  if (text === undefined) return { reason: 'no-tool', files: [tool], ...its };
  // Measured by another file, that was put there for a while, they are not measured.
  if (!found || found.print !== digestOfContent(Buffer.from(text)))
    return { reason: 'not-measured', files: [tool], ...its };
  // Which one it was: it is only a file of the project.
  const by = { ...its, version: found.version, report: found.print };
  if (found.faults.length === 0) return { screens: names, tree: look.taken.tree, ...by };
  const on = [...new Set(found.faults.map(({ screen }) => nameOf(screen)))];
  const named = found.faults.map((one) => ({ ...one, screen: nameOf(one.screen) }));
  return { reason: 'faults-found', screens: on, faults: named, ...by };
};

const workarounds: Read<'workarounds'> = async (root, _, { batch }) => {
  if (!batch) return { reason: 'not-planned' };
  const [said, its] = [await leftBy({ root }, batch), { batches: [batch] }];
  if (!said) return { reason: 'no-workarounds', ...its };
  if (said.isUnreadable) return { reason: 'no-workarounds', files: [register], ...its };
  if (said.wrong.length > 0) return { reason: 'no-workarounds', workarounds: said.wrong, ...its };
  return { workarounds: said.left.map(({ id }) => id), ...its };
};

const lookups: Read<'lookups'> = async (root) => {
  const { since } = await readChecklist(
    { root } as Project,
    placeAtWork(await readState({ root } as Project)),
  );
  // The ones that no program can look up are for the eyes of the person.
  const all = (await standingOf({ root })).filter(({ lookup }) => lookup);
  const some = (is: (one: Standing) => boolean) => all.filter(is).map(({ id }) => id);
  const late = some(({ looked }) => !looked || Date.parse(looked.at) < Date.parse(since));
  if (late.length > 0) return { reason: 'not-looked-up', workarounds: late };
  const failed = some(({ looked }) => looked?.state === 'failed');
  if (failed.length > 0) return { reason: 'lookup-failed', workarounds: failed };
  return { workarounds: all.map(({ id }) => id) };
};

const secrets: Read<'secrets'> = async (root, _, { batch }) => {
  const its = batch ? { batches: [batch] } : {};
  const since = batch ? await startedFrom(root, batch) : undefined;
  const seen = await secretsLeft({ root }, since ? { since } : 'whole');
  if (!seen) return { reason: 'no-repository', ...its };
  // Taken out since then, it is still in the commit that held it.
  const committed = since ? await secretsOfCommits(root, ['HEAD'], [since]) : [];
  const isThere = (one: Found) => seen.found.some(({ path, rule }) => path === one.path && rule === one.rule);
  const found = [...seen.found, ...committed.filter((one) => !isThere(one))];
  if (found.length === 0) return its;
  const files = [...new Set(found.map(({ path }) => path))].slice(0, 5);
  return { reason: 'secret-found', found: found.slice(0, 20), files, ...its };
};

const commit: Read<'commit'> = async (root, _, { batch }) =>
  batch ? { ...(await commitOf(root, batch)), batches: [batch] } : { reason: 'not-planned' };

const questions: Read<'questions'> = async (root) => {
  const count = await questionsLeft(root);
  return { questions: count, ...(count > 0 ? { reason: 'not-answered' as const } : {}) };
};

const kit: Read<'kit'> = async (root, _, { approved }) => {
  const marks = await approved();
  if (!marks) return { reason: 'not-approved' };
  const names = Object.keys(marks);
  const tree = await treeOf(root, names);
  const changed = names.filter((name) => tree.get(name) !== marks[name]);
  return changed.length > 0
    ? { reason: 'not-approved', files: changed }
    : { files: names, tree: printOf(tree) };
};

const license: Read<'license'> = async (root) => {
  const { missing } = await identityOf({ root });
  if (missing.includes('license')) return { reason: 'field-missing', fields: ['license'] };
  const found = await licenseIn(root);
  return 'file' in found ? { files: [found.file] } : found;
};

const delivery: Read<'delivery'> = async (root) => {
  const found = await deliveredIn({ root, documents: 'repository' });
  if ('reason' in found) return found;
  const { commit } = found.made;
  return {
    files: Object.values(deliveryFiles).map((name) => `${deliveryFolder}/${name}`),
    ...(commit ? { commit } : {}),
  };
};

const readers = {
  tests,
  coverage,
  command,
  filled,
  step,
  version,
  score,
  file,
  capture,
  signature,
  rulings,
  identity,
  mockups,
  brand,
  breakdown,
  acceptance,
  review,
  screens,
  faults,
  workarounds,
  lookups,
  secrets,
  commit,
  delivery,
  questions,
  kit,
  license,
};

/** Reads what a box expects, and nothing else: the one who asks does not choose the command. */
export function evidenceOf(root: string, expected: Expected, context: Context): Promise<Evidence> {
  return (readers[expected.type] as Read<Expected['type']>)(root, expected as never, context);
}

/** Whether what a proof was read from has changed since. Behind a link that leaves the project, nobody can say. */
export async function isStale(root: string, expected: Expected, evidence: Evidence): Promise<boolean> {
  return (await hasChanged(root, expected, evidence).catch(unlessOutside)) ?? true;
}

async function hasChanged(
  root: string,
  expected: Expected,
  {
    tree,
    reports,
    files: named = [],
    batches = [],
    rulings: ruled,
    elements,
    workarounds: left,
    version: tagged,
  }: Evidence,
): Promise<boolean> {
  if (expected.type === 'signature') {
    if (await hasNoMockup(root, expected.of ?? [])) return false;
    return tree !== (await printToSign(root, expected.of));
  }
  // Another one since, or a document that lost one.
  if (expected.type === 'rulings') {
    if ((await rulingsIn(root, expected)).missing.length > 0) return true;
    if (expected.in) return false;
    // Decided again: what is ticked is the answer before.
    return !isDeepStrictEqual((await rulings(root, expected, {} as Context)).rulings, ruled);
  }
  if (expected.type === 'identity') return (await fieldsMissing(root, expected.of)).missing.length > 0;
  if (expected.type === 'questions') return (await questionsLeft(root)) > 0;
  if (expected.type === 'mockups' || expected.type === 'brand') {
    const now =
      expected.type === 'brand'
        ? await brand(root, expected, {} as Context)
        : await mockups(root, expected, {} as Context);
    // The list is another one, or there is none any more.
    return 'reason' in now || !isDeepStrictEqual(now.elements, elements);
  }
  if (expected.type === 'breakdown') {
    if (expected.holds !== 'tests') return 'reason' in (await breakdown(root, expected, {} as Context));
    const all = await breakdownOf({ root });
    return all.some(({ tests }) => tests.length === 0) || tree !== (await printOfTests(root, all));
  }
  if (expected.type === 'acceptance' && expected.holds === 'red') {
    const some = (await breakdownOf({ root })).filter(({ id }) => batches.includes(id));
    return some.length === 0 || tree !== (await printOfTests(root, some));
  }
  if (expected.type === 'acceptance' && expected.holds === 'there') {
    const [batch = ''] = batches;
    return 'reason' in (await acceptance(root, expected, { batch } as Context));
  }
  if (expected.type === 'screens') {
    const [batch = ''] = batches;
    return 'reason' in (await screens(root, expected, { batch } as Context));
  }
  if (expected.type === 'faults') {
    const [batch = ''] = batches;
    return 'reason' in (await faults(root, expected, { batch } as Context));
  }
  if (expected.type === 'workarounds') {
    const [batch = ''] = batches;
    const now = await workarounds(root, expected, { batch } as Context);
    return 'reason' in now || !isDeepStrictEqual(now.workarounds, left);
  }
  if (expected.type === 'lookups') {
    const now = await lookups(root, expected, {} as Context);
    return 'reason' in now || !isDeepStrictEqual(now.workarounds, left);
  }
  if (expected.type === 'secrets') {
    const [batch] = batches;
    return 'reason' in (await secrets(root, expected, { ...(batch ? { batch } : {}) } as Context));
  }
  if (expected.type === 'delivery') return 'reason' in (await deliveredIn({ root, documents: 'repository' }));
  if (expected.type === 'commit') {
    const [batch = ''] = batches;
    return 'reason' in (await commitOf(root, batch));
  }
  if (expected.type === 'review') {
    const [batch = ''] = batches;
    return 'reason' in (await review(root, expected, { batch } as Context));
  }
  if (expected.type === 'file' && expected.during) {
    const [batch = ''] = batches;
    return (await whyNotWritten(root, batch, expected.path)) !== undefined;
  }
  if (expected.type === 'version') return (await version(root, expected, {} as Context)).version !== tagged;
  if (expected.type === 'file' && (expected.version || expected.images)) {
    const now = await file(root, expected, {} as Context);
    return 'reason' in now || now.version !== tagged;
  }
  if (expected.type === 'kit') return tree !== printOf(await treeOf(root, named));
  if (expected.type === 'license') return 'reason' in (await licenseIn(root));
  const isRun =
    ['tests', 'coverage', 'command', 'filled', 'acceptance'].includes(expected.type) ||
    (expected.type === 'score' && expected.command !== undefined);
  if (!isRun) return false;
  const files = await filesCovered(root, 'covers' in expected ? expected.covers : undefined, reports);
  return !files || tree !== printOf(await treeOf(root, files));
}
