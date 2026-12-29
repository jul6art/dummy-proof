// What stops a project, and what can put it right. Nobody is stuck: the app and the agent read the same list of causes, and
// each one that has a repair names it. No repair ticks a box, lets a gate go, or signs.
import { homedir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import { isMap, parseDocument } from 'yaml';
import { EngineError } from './errors.ts';
import { alone, read, readLines, write } from './files.ts';
import { gateOf, log } from './gate.ts';
import { type IdentityField, placeOf, saidIn, wrongIn } from './identity.ts';
import { type PackSources, packsNamed, packsOf } from './packs.ts';
import { type Project, readSheet, sheet } from './project.ts';
import { pendingOf } from './questions.ts';
import { keepRepair, type Repaired } from './repairs.ts';
import { cutOf, type Running, runningOf, stopProof } from './running.ts';
import { keepSaid, toSayIn } from './said.ts';
import { looksSecret } from './secrets.ts';

const journal = '.dummy-proof/journal.jsonl';

/** What the app could not do for the person, or by itself. */
export interface Failed {
  id: string;
  at: string;
  /** What was tried: `answers`, `alone`… */
  act: string;
  /** The word of the engine for it, or `unknown`. */
  why: string;
  message: string;
  /** What they gave is kept, and is tried again once something has changed. */
  isKept: boolean;
}

export interface Repair {
  id: string;
  does: string;
  /** What the repair takes: the words that the person typed. */
  needs?: 'words';
}

export interface Problem {
  what: string;
  repair?: Repair;
}

export interface Trouble {
  failed: Failed[];
  problems: Problem[];
  /** The proof that runs now. */
  running?: Running;
}

/** Neither where the project is on this computer, nor what looks like a key. */
function plain(root: string, message: string): string {
  const text = message.replaceAll(root, 'the project').replaceAll(homedir(), '~').slice(0, 600);
  return looksSecret(text) ? 'Something in it looks like a key: it is not said here.' : text;
}

/** Keeps that the app could not do something, with the exact reason: the agent reads it. */
export async function noteFailed(
  project: Project,
  { act, why, message, isKept = false }: { act: string; why: string; message: string; isKept?: boolean },
): Promise<void> {
  const id = `${act}-${new Date().toISOString().replace(/\D/g, '')}`;
  await log(project, 'failed', { id, act, why, message: plain(project.root, message), isKept });
}

/** The same thing was done since. */
export async function noteWorked(project: Project, act: string): Promise<void> {
  if ((await failedIn(project)).some((one) => one.act === act)) await log(project, 'worked', { act });
}

/** What could not be done, and was not done since: the last time for each thing. */
export async function failedIn({ root }: Pick<Project, 'root'>): Promise<Failed[]> {
  const last = new Map<string, Failed>();
  for (const { event, id, at, act, why, message, isKept } of await readLines(root, journal)) {
    if (event === 'worked') last.delete(String(act));
    // Another stage: what was refused in the one before is not to be done any more. What they said still is.
    if (event === 'stage') for (const [key, one] of last) if (!one.isKept) last.delete(key);
    if (event !== 'failed') continue;
    const one = { id: String(id), at: String(at), act: String(act), why: String(why) };
    last.set(one.act, { ...one, message: String(message), isKept: isKept === true });
  }
  return [...last.values()];
}

/** What is in the sheet, short enough to be read. */
const shown = (value: unknown): string => short(JSON.stringify(value) ?? String(value));

/** The same for the person, who writes no JSON: a sentence that was cut at its commas is a sentence again. */
const inWords = (value: unknown): string => {
  const parts = [value].flat();
  return parts.every((one) => typeof one !== 'object') ? short(parts.join(', ')) : shown(value);
};

const short = (text: string): string => {
  return looksSecret(text)
    ? 'something that looks like a key'
    : text.length > 300
      ? `${text.slice(0, 299)}…`
      : text;
};

const nameOf = (place: Running['place']): string =>
  'batch' in place ? `the batch ${place.batch}` : `the stage ${place.stage}`;

/** A proof that was cut has recorded nothing. One of before that came to its end left its mark too. */
async function lostProof(project: Project): Promise<Running | undefined> {
  const cut = await cutOf(project);
  if (!cut) return undefined;
  const boxes = await gateOf(project, cut.place).then(
    (gate) => gate.boxes,
    () => [],
  );
  const its = boxes.find(({ id }) => id === cut.box);
  return its && its.status === 'empty' && !((its.last?.at ?? '') >= cut.at) ? cut : undefined;
}

/** What the sheet holds that stops everything after it. The app puts it right by itself. */
async function inSheet(project: Project, sources: PackSources | undefined): Promise<Problem[]> {
  const wrong = wrongIn(await readSheet(project.root)).filter(({ field }) => field !== 'documents');
  const problems = wrong.map(
    ({ field, value }): Problem => ({
      what: `The field "${field}" of the identity sheet holds what is no value of it: ${shown(value)}`,
      repair: {
        id: `empty ${field}`,
        does: 'Takes it out. The field is empty then, as it already is for the engine: ask it again.',
      },
    }),
  );
  if (!sources) return problems;
  const lost = (await packsNamed(project, sources)).filter(({ isThere }) => !isThere);
  if (lost.length > 0)
    problems.push({
      what: `The identity sheet names packs that are not there: ${shown(lost.map(({ name }) => name))}`,
      repair: { id: 'packs', does: 'Keeps the packs that are there, and no other.' },
    });
  // Any other reason: it is said as it is, and nobody guesses what would put it right.
  const why = await packsOf(project, sources).then(
    () => undefined,
    (error: unknown) => (error instanceof EngineError ? error.message : String(error)),
  );
  if (why && lost.length === 0)
    problems.push({ what: `The packs cannot be read: ${plain(project.root, why)}` });
  return problems;
}

/** What stops the project now: what the app could not do, and what is wrong in its files, with the repairs that there are. */
export async function troubleIn(project: Project, sources?: PackSources): Promise<Trouble> {
  const [failed, found, running, cut, pending] = await Promise.all([
    failedIn(project),
    inSheet(project, sources),
    runningOf(project),
    lostProof(project),
    pendingOf(project).catch((error: unknown) => error as Error),
  ]);
  const problems = [...found];
  if (running)
    problems.push({
      what: `The proof of the box "${running.box}" of ${nameOf(running.place)} runs since ${running.at}`,
      repair: {
        id: 'proof',
        does: 'Stops it. Nothing is recorded, and its box stays as it was: prove it again.',
      },
    });
  if (cut)
    problems.push({
      what: `The proof of the box "${cut.box}" of ${nameOf(cut.place)} was cut before its end: prove it again`,
    });
  if (pending instanceof Error)
    problems.push({
      what: `What waits for the person cannot be read: ${plain(project.root, pending.message)}`,
    });
  else
    for (const { id, question, taken } of await toSayIn(project))
      problems.push({
        what:
          taken === undefined
            ? `The question ${id} has no answer: ${question.text}`
            : `The question ${id} had no answer, and the project goes on with "${taken}": ${question.text}`,
        repair: {
          id: `answer ${id}`,
          does:
            'When the person answered it in the terminal: give the words that they typed, and the option that these words mean ' +
            'when there is one. The app looks whether they typed them, then records them.',
          needs: 'words',
        },
      });
  return { failed, problems, ...(running ? { running } : {}) };
}

/** Changes one field of the sheet, and keeps what it held. `value`: nothing takes it out. */
async function putRight(
  project: Project,
  repair: Repaired['repair'],
  field: IdentityField,
  /** What it is changed for: put right by somebody else meanwhile, there is nothing left to do. */
  wrong: unknown,
  value?: unknown,
): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const document = parseDocument((await read(root, sheet)) ?? '');
    if (document.errors.length > 0) throw new EngineError('damaged', `Not an identity sheet: ${sheet}`);
    const at = placeOf(field);
    const now = saidIn(document.toJS(), field);
    if (!isDeepStrictEqual(now, wrong)) return;
    const before = inWords(now);
    if (value === undefined) {
      const parent = at.length > 1 ? document.getIn(at.slice(0, -1)) : document.contents;
      if (isMap(parent)) document.deleteIn(at);
    } else document.setIn(at, value);
    await write(root, sheet, document.toString({ lineWidth: 0 }));
    await keepRepair(root, { at: new Date().toISOString(), repair, field, before });
    await log(project, 'repaired', { repair, field });
  });
}

async function repairPacks(project: Project, sources: PackSources): Promise<void> {
  const named = await packsNamed(project, sources);
  const there = named.flatMap(({ name, isThere }) => (isThere ? [name] : []));
  if (there.length === named.length) return;
  // The neutral one alone is what nobody has chosen: the field is asked again.
  const left = there.some((name) => name !== 'core') ? there : undefined;
  const all = named.map(({ name }) => name);
  await putRight(project, 'packs', 'packs', all, left);
}

/**
 * Puts right all that can be without a word of anybody: a field that holds no value of it, that everything reads as empty
 * already, and a pack that is not there, that has no list to give. Says whether something was.
 */
export async function mend(project: Project, sources: PackSources): Promise<boolean> {
  const ids = (await inSheet(project, sources)).flatMap(({ repair }) => (repair ? [repair.id] : []));
  for (const id of ids) await apply(project, sources, id);
  return ids.length > 0;
}

async function apply(project: Project, sources: PackSources | undefined, id: string): Promise<void> {
  if (id === 'packs' && sources) return repairPacks(project, sources);
  if (id === 'proof') return stopProof(project);
  const wrong = wrongIn(await readSheet(project.root)).find((one) => `empty ${one.field}` === id);
  if (wrong && wrong.field !== 'documents') await putRight(project, 'empty', wrong.field, wrong.value);
}

/**
 * One of the repairs that the engine names for the project as it is now, and nothing else. It says what was done, or what
 * comes next.
 */
export async function repair(
  project: Project,
  sources: PackSources | undefined,
  id: string,
  given: { words?: string; option?: string } = {},
): Promise<string> {
  const { problems } = await troubleIn(project, sources);
  const known = problems.flatMap((one) => (one.repair ? [one.repair] : []));
  const its = known.find((one) => one.id === id);
  if (!its) {
    const names = known.map((one) => `"${one.id}"`).join(', ') || 'none now';
    throw new EngineError('unknown', `There is no repair "${id}". The ones that there are: ${names}`);
  }
  if (its.needs) {
    await keepSaid(project, id.slice('answer '.length), given);
    return 'The app looks whether the person typed these words. When they did, the answer is recorded and told to you in their next message. When they did not, the question still waits for them in the app.';
  }
  await apply(project, sources, id);
  return its.does;
}
