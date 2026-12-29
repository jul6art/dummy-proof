// A small batch: one change that the person asks for in a sentence, in a project whose code is there. Its gate is shorter
// than the one of a batch. The engine measures what it changes: past a size, it has the gate of any batch.
import { hash } from 'node:crypto';
import { parse, parseDocument, stringify } from 'yaml';
import { acceptedIn } from './breakdown.ts';
import { changedNames, codeChangedIn } from './changes.ts';
import { type Box, type BoxTemplate, fileOf, format, type Place } from './checklist.ts';
import { startedFrom } from './commits.ts';
import { EngineError } from './errors.ts';
import type { Expected } from './expected.ts';
import { alone, read, write } from './files.ts';
import { gateOf, log } from './gate.ts';
import { git } from './git.ts';
import type { Count } from './junit.ts';
import type { Project } from './project.ts';
import { addQuestions, checkQuestion } from './questions.ts';
import { screensOf } from './screens.ts';
import { looksSecret } from './secrets.ts';
import { once } from './shared.ts';
import { saidIn } from './signed.ts';
import { atWork } from './stages.ts';
import { type BatchStatus, checkName, readState, type State } from './state.ts';
import { isOne } from './tree.ts';

/** Where the sheet of each small batch is, once the person said yes. */
export const changesFolder = 'docs/changes';
/** What the agent proposes, until then. */
export const proposedFile = '.dummy-proof/small.yaml';

/** What the person reads before it starts, on one page. */
export interface Small {
  title: string;
  changes: string;
  stays: string;
  /** From one to five, each one in a sentence. */
  tests: string[];
  /** It changes what people see: they look at it. */
  screens: boolean;
}

export interface SmallProposed extends Small {
  id: string;
  at: string;
  /** The mark of all that is above. */
  print: string;
}

/** Past one of these, a small batch is a batch. `dependencies`: the files that say what the project installs, as patterns. */
export type Past = NonNullable<Extract<Expected, { type: 'review' }>['past']>;
export const usualPast: Past = { files: 5, lines: 200 };

/** What a batch has changed: the tests and the documents are not counted. */
export interface Size {
  files: number;
  lines: number;
  dependencies: string[];
}

/** What a small batch is now. */
export interface SmallSeen extends Small {
  size?: Size;
  past: Past;
  /** It went past the size of a small one: what it had changed then. It stays so. */
  grown?: Size;
  /** The person wants it reviewed. */
  isToReview: boolean;
  hasScreens: boolean;
}

const isLine = (value: unknown, most: number): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= most && !/\p{Cc}/u.test(value);
const isTold = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= 2_000;

/** One change, its sentence, and what proves it. */
export function checkSmall(value: unknown): Small {
  const { title, changes, stays, tests, screens } = Object(value) as Record<string, unknown>;
  const damaged = (why: string) => new EngineError('damaged', why);
  if (!isLine(title, 120)) throw damaged('A small batch has a title, on one line of 120 characters at most');
  if (!isTold(changes) || !isTold(stays))
    throw damaged('A small batch says what changes, and what does not: 2000 characters at most for each');
  if (
    !Array.isArray(tests) ||
    tests.length < 1 ||
    tests.length > 5 ||
    !tests.every((one) => isLine(one, 400))
  )
    throw damaged('A small batch has from one to five acceptance tests, each one in a sentence');
  if (typeof screens !== 'boolean') throw damaged('A small batch says whether a screen changes');
  if ([title, changes, stays, ...tests].some(looksSecret))
    throw new EngineError('secret', 'What this small batch says holds what looks like a key');
  return {
    title: title.trim(),
    changes: changes.trim(),
    stays: stays.trim(),
    tests: tests.map((one: string) => one.trim()),
    screens,
  };
}

/** The small batches that the person accepted, or that the app did for them, each with what they read. */
export async function smallIn(root: string): Promise<Map<string, Small & { at: string }>> {
  return new Map(
    (await saidIn(root)).flatMap((line) => {
      if (line.act !== 'small') return [];
      try {
        return [[String(line.batch), { ...checkSmall(line), at: String(line.at) }] as const];
      } catch {
        return [];
      }
    }),
  );
}

/** Whether the project goes on from code that nobody led through the first stages: the person took it as it is. */
export async function isAsIs(root: string): Promise<boolean> {
  return (await saidIn(root)).findLast(({ act }) => act === 'enter' || act === 'catch-up')?.act === 'enter';
}

/** Whether a project taken as it is has nothing planned: between two small batches, nothing is left to do in it. */
export async function isDaily({ root }: Pick<Project, 'root'>, state: State): Promise<boolean> {
  if (state.stage !== 4 || !(await isAsIs(root))) return false;
  const small = await smallIn(root);
  return state.batches.every(({ id }) => small.has(id));
}

const isDocument = (name: string): boolean => /^docs\/|\.(md|markdown|rst|adoc|txt)$/i.test(name);

/** How many lines a batch has added and taken out in these files. */
async function linesIn(root: string, from: string | undefined, names: string[]): Promise<number> {
  const about = names.map((name) => `:(literal)${name}`);
  const how = ['--numstat', '-z', '--no-renames', '--no-ext-diff', '--no-textconv', '--relative'];
  const seen = from && names.length > 0 ? await git(root, 'diff', ...how, from, '--', ...about) : undefined;
  const known = new Set<string>();
  let lines = 0;
  for (const one of (seen ?? '').split('\0').filter(Boolean)) {
    const [added = '', taken = '', name = ''] = one.split('\t');
    known.add(name);
    // Of an image, git says neither.
    lines += (Number(added) || 0) + (Number(taken) || 0);
  }
  // Git does not have these ones yet: all of their lines are new.
  for (const name of names) {
    if (known.has(name)) continue;
    const text = await read(root, name).catch(() => undefined);
    if (text !== undefined && !text.includes('\0')) lines += text.split('\n').filter(Boolean).length;
  }
  return lines;
}

/** What a batch has changed since it started, or nothing when nobody knows. */
const sizeOf = (root: string, batch: string, { dependencies = [] }: Past): Promise<Size | undefined> =>
  once(['size', root, batch], async () => {
    const names = await changedNames(root, batch);
    const product = await codeChangedIn(root, batch);
    if (!names || !product) return undefined;
    const installed = names.filter((name) => dependencies.some((pattern) => isOne(name, pattern)));
    const code = product.filter((name) => !isDocument(name) && !installed.includes(name));
    const lines = await linesIn(root, await startedFrom(root, batch), code);
    return { files: code.length, lines, dependencies: installed };
  });

const isPast = ({ files, lines, dependencies }: Size, past: Past): boolean =>
  files > past.files || lines > past.lines || dependencies.length > 0;

function sizeFrom(value: unknown): Size | undefined {
  const { files, lines, dependencies } = Object(value) as Record<string, unknown>;
  const isGood = Number.isInteger(files) && Number.isInteger(lines) && Array.isArray(dependencies);
  return isGood
    ? {
        files: files as number,
        lines: lines as number,
        dependencies: (dependencies as unknown[]).map(String),
      }
    : undefined;
}

const planOf = async (root: string, batch: string): Promise<Record<string, unknown>> =>
  Object(parse((await read(root, fileOf({ batch }))) ?? '')) as Record<string, unknown>;

/** Past which size the gate of a batch is the whole one: its review says it. */
export const pastIn = (boxes: Pick<Box, 'expects'>[]): Past => {
  const review = boxes.find(({ expects }) => expects.type === 'review')?.expects;
  return (review?.type === 'review' && review.past) || usualPast;
};

/** A small batch as it is, or nothing for any other one. `isLive`: it is at work, and what it changes is measured. */
export async function smallNow(
  root: string,
  place: Place,
  boxes: Pick<Box, 'expects'>[],
  isLive: boolean,
): Promise<SmallSeen | undefined> {
  if (!('batch' in place)) return undefined;
  const { batch } = place;
  const lines = await saidIn(root);
  if (!lines.some((one) => one.act === 'small' && one.batch === batch)) return undefined;
  const small = (await smallIn(root)).get(batch);
  if (!small) return undefined;
  const past = pastIn(boxes);
  const size = isLive ? await sizeOf(root, batch, past) : undefined;
  // Once it is over, the app has said what it was.
  const closed = lines.findLast((one) => one.act === 'close' && Object(one.place).batch === batch)?.grown;
  const kept = sizeFrom((isLive ? undefined : closed) ?? (await planOf(root, batch)).grown);
  const grown = size && isPast(size, past) ? size : kept;
  const said = await screensOf({ root }, batch).then(
    (one) => (one?.screens.length ?? 0) > 0 || (one?.shown?.length ?? 0) > 0,
    () => true,
  );
  const { at: _, ...its } = small;
  return {
    ...its,
    past,
    ...(size ? { size } : {}),
    ...(grown ? { grown } : {}),
    isToReview: lines.some((one) => one.act === 'review-small' && one.batch === batch),
    hasScreens: small.screens || said,
  };
}

/** Whether the gate of a small batch has this box. Of a batch that has grown, it has them all. */
export const isAskedOf =
  ({ grown, isToReview, hasScreens }: SmallSeen) =>
  ({ expects }: Pick<BoxTemplate, 'expects'>): boolean => {
    if (grown) return true;
    if (expects.type === 'review') return isToReview;
    if (expects.type === 'screens' || expects.type === 'faults') return hasScreens;
    return expects.type !== 'workarounds' && !(expects.type === 'file' && expects.during);
  };

/** Keeps that a small batch has grown, at each proof: what is taken out of it afterwards does not make it small again. */
export async function keepSize(project: Project, place: Place, boxes: Box[]): Promise<void> {
  const { root } = project;
  const small = await smallNow(root, place, boxes, true);
  if (!small?.grown || !('batch' in place)) return;
  const { grown } = small;
  await alone(root, async () => {
    const plan = parseDocument((await read(root, fileOf(place))) ?? '');
    if (sizeFrom(plan.toJS()?.grown)) return;
    plan.set('grown', plan.createNode(grown));
    await write(root, fileOf(place), plan.toString(format));
    await log(project, 'grown', { batch: place.batch, ...grown });
  });
}

/** Why no small batch can start now, or nothing when one can. */
export function refusalOfSmall(state: State): EngineError | undefined {
  const other = atWork(state);
  if (other) return new EngineError('too-soon', `The batch ${other.id} is not finished`);
  if (state.stage < 4)
    return new EngineError(
      'not-at-work',
      'A small batch comes once there is code: from the stage 4 on. What the person wants now goes in the documents of this stage',
    );
  return undefined;
}

const printOf = (small: Omit<SmallProposed, 'print'>): string => hash('sha256', JSON.stringify(small));

/** What the agent has proposed, and that the person has neither accepted nor left. */
export async function smallProposed({ root }: Pick<Project, 'root'>): Promise<SmallProposed | undefined> {
  try {
    const said = Object(parse((await read(root, proposedFile)) ?? '')) as Record<string, unknown>;
    const { id, at } = said;
    if (typeof at !== 'string') return undefined;
    const small = { id: checkName(id), at, ...checkSmall(said) };
    return { ...small, print: printOf(small) };
  } catch {
    return undefined;
  }
}

/** The day of the person, and not the one of Greenwich. */
function today(): string {
  const now = new Date();
  const two = (one: number) => String(one).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The name of its file, that is the one of the batch too. */
async function idFor(project: Project, name: unknown, day: string): Promise<string> {
  const base = `${day}-${checkName(name, 40)}`;
  const { batches } = await readState(project);
  for (let i = 1; ; i++) {
    const id = i === 1 ? base : `${base}-${i}`;
    if (!batches.some((one) => one.id === id)) return id;
  }
}

/**
 * Puts a small batch in front of the person: nothing is written of it before they say yes. One that goes against a decision
 * that they accepted is not proposed: the question is asked, and its answer says what comes next.
 */
export async function proposeSmall(
  project: Project,
  given: Record<string, unknown>,
): Promise<{ id: string } | { asked: string }> {
  const { root } = project;
  const small = checkSmall(given);
  return alone(root, async () => {
    const refusal = refusalOfSmall(await readState(project));
    if (refusal) throw refusal;
    if (given.against !== undefined) {
      const { record, question } = Object(given.against) as Record<string, unknown>;
      if (typeof record !== 'string' || !(await acceptedIn(root)).has(record))
        throw new EngineError('unknown', `The person accepted no decision record ${String(record)}`);
      const [asked = ''] = await addQuestions(project, [{ question: checkQuestion(question) }]);
      return { asked };
    }
    const at = new Date().toISOString();
    const id = await idFor(project, given.name, today());
    await write(root, proposedFile, stringify({ id, at, ...small }, format));
    await log(project, 'proposed-small', { batch: id });
    return { id };
  });
}

/** A small batch that is over, or at work, for the lists that show them. */
export interface SmallDone {
  id: string;
  title: string;
  status: BatchStatus;
  path: string;
  tests: string[];
  finishedAt?: string;
  commit?: string;
  /** Its acceptance tests, then the whole suite, as its gate counted them. */
  acceptance?: Count;
  suite?: Count;
  isReviewed: boolean;
  /** It was done after the delivery record was signed: that record says nothing of it. */
  isSinceDelivery: boolean;
}

/** The small batches of a project, the last one first. */
export async function smallBatchesOf(project: Project): Promise<SmallDone[]> {
  const { root } = project;
  const [state, small] = [await readState(project), await smallIn(root)];
  const its = state.batches.filter(({ id }) => small.has(id));
  if (its.length === 0) return [];
  const lines = await saidIn(root);
  const delivered =
    state.stage > 5
      ? lines.findLast(
          ({ act, place, gate }) =>
            (act === 'close' || act === 'sign') && Object(place).stage === 5 && typeof gate === 'string',
        )?.at
      : undefined;
  const all: SmallDone[] = [];
  for (const { id, status } of its) {
    const { title, tests, at } = small.get(id) as Small & { at: string };
    const boxes = (await gateOf(project, { batch: id }).catch(() => undefined))?.boxes ?? [];
    const seen = (is: (expects: Expected) => boolean) =>
      boxes.find((one) => one.status === 'ticked' && is(one.expects))?.last;
    const { finished } = await planOf(root, id);
    const commit = seen(({ type }) => type === 'commit')?.commit;
    const acceptance = seen((one) => one.type === 'acceptance' && one.holds === 'green')?.count;
    const suite = seen(({ type }) => type === 'tests')?.count;
    all.push({
      id,
      title,
      status,
      path: sheetOfSmall(id),
      tests,
      ...(typeof finished === 'string' ? { finishedAt: finished } : {}),
      ...(commit ? { commit } : {}),
      ...(acceptance ? { acceptance } : {}),
      ...(suite ? { suite } : {}),
      isReviewed: seen(({ type }) => type === 'review') !== undefined,
      isSinceDelivery: delivered !== undefined && at > String(delivered),
    });
  }
  return all.reverse();
}

const words = {
  en: { changes: 'What changes', stays: 'What does not change', tests: 'Acceptance tests', date: 'Date' },
  fr: { changes: 'Ce qui change', stays: 'Ce qui ne change pas', tests: "Tests d'acceptation", date: 'Date' },
};

export const sheetOfSmall = (id: string): string => `${changesFolder}/${checkName(id)}.md`;

/** The sheet of a small batch, that stays with the project. */
export function sheetText({ title, changes, stays, tests }: Small, day: string, language: string): string {
  const its = language.startsWith('fr') ? words.fr : words.en;
  const colon = language.startsWith('fr') ? ' :' : ':';
  return [
    `# ${title}`,
    `- **${its.date}**${colon} ${day}`,
    `## ${its.changes}`,
    changes,
    `## ${its.stays}`,
    stays,
    `## ${its.tests}`,
    tests.map((one, i) => `${i + 1}. ${one}`).join('\n'),
  ]
    .join('\n\n')
    .concat('\n');
}
