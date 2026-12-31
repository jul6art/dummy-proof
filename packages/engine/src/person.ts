// What only the person does. The app is the only program that uses these: neither the plugin nor its server can.

import { isDeepStrictEqual } from 'node:util';
import { isProvenHere } from './again.ts';
import { changeAgreement } from './agreements.ts';
import type { Place } from './checklist.ts';
import { decide } from './decision.ts';
import { EngineError } from './errors.ts';
import { alone, readLines } from './files.ts';
import { boxAtWork, changeBox, follow, lastRunOf, log, openGate, type Proof, proofIn } from './gate.ts';
import { secretsLeft } from './guard.ts';
import { type Identity, isCommandField, isField, valueFrom } from './identity.ts';
import { ranIn } from './junit.ts';
import { fillIn } from './kickoff.ts';
import { agreeToLaunch } from './launch.ts';
import { elementsFrom } from './mockups.ts';
import { type PackSources, waitingIn } from './packs.ts';
import type { Project } from './project.ts';
import { filesToSign, prove, toSign } from './prove.ts';
import { type FilesToWaive, isText, pendingOf, type Question, stillThere } from './questions.ts';
import { readingsOf } from './readings.ts';
import { askedIn, type Giver, type Ruling, rulingsFile, rulingsOf, theApp, thePerson } from './rulings.ts';
import { looksSecret } from './secrets.ts';
import { personFile, say } from './signed.ts';
import { planOf } from './stages.ts';
import { placeAtWork, readState, writeState } from './state.ts';
import { straysOf, takeFiles } from './strays.ts';
import { isUnder, nameOf } from './tree.ts';

export { acceptRecords, refuseChange } from './acceptance.ts';
export { hasToRun, isProvenHere, proveAgain } from './again.ts';
export { isLeftToThem, type Taken, takeNext, takeSettings } from './alone.ts';
export { type Pictured, type Pin, takeOut, writeCorrections } from './annotate.ts';
export { approveKit, commitKit, keepLicense } from './approval.ts';
export { comeBack, stepAway } from './away.ts';
export { writeBadges } from './badges.ts';
export { keepBrief, type Piece } from './brief.ts';
export {
  type Choice,
  chooseMockups,
  imagesLeft,
  keepImages,
  type Page,
  pageOf,
  readImage,
} from './choice.ts';
export { goOn, isToGoOn, returnsOf, returnTo, runBatches, stopAfter, toRun, type Went } from './course.ts';
export { acceptSmall, askForReview, catchUp, dropSmall, leaveSmall, wantChange } from './daily.ts';
export { agreeToCorrect, agreeToOpen, closeDefect, leaveCorrection } from './defect.ts';
export {
  type Delivery,
  deliveredIn,
  deliveryFiles,
  deliveryFolder,
  deliveryOf,
  type Leak,
  type MadeWith,
  madeOf,
  makeDelivery,
  type Part,
  secretIn,
} from './delivery.ts';
export { type Entry, enterProject, entryOf, type Instructions } from './entry.ts';
export { valueFrom } from './identity.ts';
export { isTooHeavy, type Joined, joinImages, removeJoined, siteOf } from './joined.ts';
export {
  answerRule,
  checkRulesFile,
  keepRemark,
  projectRules,
  type RuleRead,
  rulesFileName,
  ruleToRead,
} from './keep.ts';
export { fillIdentity, initRepository, keepUsual } from './kickoff.ts';
export { forgetLaunch } from './launch.ts';
export {
  type Failure,
  lookAt,
  NotTaken,
  printOfShots,
  screensLeft,
  type Take,
  type Took,
  takeScreens,
  widths,
} from './looks.ts';
export { setPace, startPace } from './pace.ts';
export { isToPass, passStage, signLate } from './pass.ts';
export { closeReading, openReading } from './readings.ts';
export type { Device } from './screens.ts';
export { settleOnline, skipOnline } from './skip.ts';
export { answerStrangers } from './strangers.ts';
export { type Brought, type BroughtIn, bringLogos, type NotBrought } from './theirs.ts';
export { takeThere } from './there.ts';
export { wantInstead } from './without.ts';

/** No name and no address: the files of a project can be public. */
async function write({ root }: Project, act: 'sign' | 'waive' | 'refuse', about: object): Promise<void> {
  await say(root, personFile, { at: new Date().toISOString(), by: 'the person', act, ...about });
}

/**
 * Signs the gate of the stage at work, the one the person has in front of them: `seen` is its print. Refused when a
 * box has changed since. When one changes afterwards, the gate has to be signed again.
 */
export async function sign(project: Project, seen: string): Promise<void> {
  await alone(project.root, async () => {
    const state = await readState(project);
    const place = { stage: state.stage };
    const { print } = await openGate(project, place);
    if (print !== seen) {
      throw new EngineError('changed', `The gate of the stage ${place.stage} has changed since it was read`);
    }
    if (!(await isProvenHere(project, place)))
      throw new EngineError(
        'unproven',
        `The app has not run the proofs of the stage ${place.stage} by itself`,
      );
    // The breakdown is what they agreed to have made: no batch goes out of it without them.
    await write(project, 'sign', { place, gate: print, ...planOf(state) });
    state.status = 'signed';
    await writeState(project.root, state);
    await log(project, 'signed', { place });
  });
}

function checkReason(reason: string): void {
  if (typeof reason !== 'string' || !reason.trim()) throw new EngineError('damaged', 'A waiver has a reason');
  // It stays written, it is committed, and the delivery record says it.
  if (looksSecret(reason))
    throw new EngineError('secret', 'The reason of the waiver holds what looks like a key or a password');
}

/** Signs what a box asks the person to look at. `seen` is the mark of the files they had in front of them. */
export async function signBox(project: Project, place: Place, box: string, seen: string): Promise<Proof> {
  await alone(project.root, async () => {
    if ((await toSign(project, place, box)) !== seen) {
      throw new EngineError('changed', `What the box ${box} is about has changed since it was read`);
    }
    const { expects } = (await boxAtWork(project, place, box)).box;
    const isJoined = expects.type === 'signature' && expects.joined;
    if (isJoined && (await filesToSign(project, place, box)).files.length === 0)
      throw new EngineError('too-soon', `The person joins an image to the box ${box}, then signs it`);
    await write(project, 'sign', { place, box, files: seen });
    // They have read them: whatever the stage allows, these are known as they are.
    await takeFiles(
      project,
      (await filesToSign(project, place, box)).files.map(({ path }) => path),
    );
    await log(project, 'signed', { place, box });
  });
  return prove(project, place, box);
}

interface Asked {
  /** The request of the agent they answer. */
  request?: string;
  /** When the last proof they had in front of them was taken. Empty when there was none. */
  seen?: string;
}

/** Lets a box go without its proof, for a reason that stays written. */
export async function waive(
  project: Project,
  place: Place,
  box: string,
  reason: string,
  { request, seen }: Asked = {},
): Promise<void> {
  checkReason(reason);
  await changeBox(project, place, box, async (one, { since }) => {
    const last = await proofIn(project.root, lastRunOf(place, box).attempt, place, one, since);
    if (seen !== undefined && seen !== (last?.at ?? '')) {
      throw new EngineError('changed', `The box ${box} was proven again since it was read`);
    }
    // The tests that are left once they let some go: the next batch has no fewer, and is compared with these ones.
    const left =
      last?.reason === 'fewer-tests' && last.count
        ? { tests: ranIn(last.count), ...(last.names ? { names: last.names } : {}) }
        : {};
    const about = { place, box, reason, ...(request ? { request } : {}) };
    await write(project, 'waive', { ...about, ...left });
    return { event: 'waived', status: 'waived' };
  });
}

/**
 * Lets a file stay as it is now, though the stage does not allow it, or all the ones of a folder. Asked by the agent,
 * it is for the files it named, as they were then. Changed again, a file needs another waiver. It lasts as long as the
 * stage, whatever batch is at work.
 */
export async function waiveStray(
  project: Project,
  path: string,
  reason: string,
  { request, files }: Pick<Asked, 'request'> & Partial<Pick<FilesToWaive, 'files'>> = {},
): Promise<void> {
  checkReason(reason);
  const asked = request ? path : await nameOf(project.root, path);
  await alone(project.root, async () => {
    const place = placeAtWork(await readState(project));
    const all = await straysOf(project);
    const strays = files
      ? stillThere(all, { file: asked, files })
      : [...all].filter(([name]) => isUnder(name, asked));
    if (strays.length === 0)
      throw new EngineError(files ? 'changed' : 'unknown', `Nothing to let go in ${asked}`);
    const about = { reason, ...(request ? { request, asked } : {}) };
    for (const [file, print] of strays) await write(project, 'waive', { place, file, print, ...about });
    await follow(project, place, true);
    await log(project, 'waived', { place, files: strays.map(([file]) => file) });
  });
}

/**
 * Lets a file be committed as it is now, though something in it looks like a key: the person read it, and says that it is
 * none. Changed again, it needs another waiver.
 */
async function waiveSecret(
  project: Project,
  path: string,
  reason: string,
  { request, files }: Pick<Asked, 'request'> & Pick<FilesToWaive, 'files'>,
): Promise<void> {
  checkReason(reason);
  await alone(project.root, async () => {
    const place = placeAtWork(await readState(project));
    const { prints } = (await secretsLeft(project, 'all')) ?? {};
    const its = stillThere(prints ?? new Map(), { file: path, files });
    if (its.length === 0) throw new EngineError('changed', `Nothing to let go in ${path}`);
    const about = { reason, secret: true, ...(request ? { request, asked: path } : {}) };
    for (const [file, print] of its) await write(project, 'waive', { place, file, print, ...about });
    await follow(project, place, true);
    await log(project, 'waived', { place, files: its.map(([file]) => file) });
  });
}

/** Their first answer in a project that came without its journal: from here on, what they say is told to the agent. */
async function begin(project: Project): Promise<void> {
  if ((await readLines(project.root, '.dummy-proof/journal.jsonl')).length === 0)
    await log(project, 'opened');
}

/** They answered: the agent has something new to go on with. */
async function unblock(project: Project): Promise<void> {
  const { blocked, ...state } = await readState(project);
  if (blocked) await writeState(project.root, state);
}

/** Whether their words are a list to draw. */
function isList(words: string): boolean {
  try {
    return elementsFrom(words).length >= 0;
  } catch (error) {
    if (error instanceof EngineError) return false;
    throw error;
  }
}

/**
 * The value that an answer gives to a field, or nothing when their words are no value of it: they are kept as they said them,
 * for the agent to read. What looks like a key is refused, and which answer it is, since the person gives several at once.
 */
async function valueGiven(
  question: string,
  field: string,
  answer: string,
  check: (field: string, value: unknown) => Promise<void> = async () => {},
): Promise<{ value: unknown } | undefined> {
  try {
    const value = valueFrom(field, answer);
    await check(field, value);
    return { value };
  } catch (error) {
    if (!(error instanceof EngineError)) throw error;
    if (error.code !== 'secret') return undefined;
    error.question = question;
    throw error;
  }
}

/**
 * What the person wrote in a field of the sheet, when it is no value of it: it is not lost. The field stays as it was, and the
 * agent reads their words. Only what looks like a key is refused.
 */
export async function keepWords(project: Project, field: string, given: string): Promise<void> {
  const words = given.trim();
  if (!isField(field) || !isText(words))
    throw new EngineError('damaged', `No words for the field "${field}"`);
  if (looksSecret(words)) throw new EngineError('secret', 'These words hold what looks like a key');
  await alone(project.root, async () => {
    const at = new Date().toISOString();
    await say(project.root, personFile, {
      at,
      by: thePerson,
      act: 'words',
      request: `words ${at}`,
      field,
      words,
    });
    await log(project, 'words', { field });
  });
}

/** A question that has its answer already, for the person to give another one. What it had decided of a batch is done. */
async function answeredBefore(
  project: Project,
  id: string,
): Promise<{ question: Question; before: Ruling } | undefined> {
  const before = (await rulingsOf(project)).findLast(({ question }) => question === id);
  const asked = before && (await askedIn(project.root)).findLast((one) => one.id === id && one.question);
  if (!before || !asked) return undefined;
  const question = asked.question as Question;
  return question.findings || question.points ? undefined : { question, before };
}

/**
 * Records what the person answered, word for word. Each answer is a ruling, under an id that the documents name. They can
 * answer again: what they said, or what was taken without them, is replaced. `by`: the app goes on with what the agent
 * recommends. It agrees to nothing for the person: no command runs for that.
 */
export async function rule(
  project: Project,
  answers: { id: string; answer: string }[],
  /** Refuses what the project cannot take in a field. */
  checkField?: (field: string, value: unknown) => Promise<void>,
  by: Giver = thePerson,
): Promise<Ruling[]> {
  return alone(project.root, async () => {
    const waiting = await pendingOf(project);
    const { stage } = await readState(project);
    const fields: Identity = {};
    const commands: string[][] = [];
    const decisions: [NonNullable<Question['findings']>, string][] = [];
    let isToRead = false;
    const given: (Omit<Ruling, 'id' | 'at' | 'by'> & { before?: Ruling })[] = [];
    for (const { id, answer } of answers) {
      const asked = waiting.find((one) => 'question' in one && one.id === id);
      const again = asked || by === theApp ? undefined : await answeredBefore(project, id);
      const question = asked && 'question' in asked ? asked.question : again?.question;
      if (!question) throw new EngineError('changed', `Nothing is asked under ${id}`);
      if (!isText(answer)) throw new EngineError('damaged', 'An answer has a text');
      const { text, field, about, findings } = question;
      if (findings) decisions.push([findings, answer]);
      const { value } = (field && (await valueGiven(id, field, answer, checkField))) || {};
      const isValue = value !== undefined;
      if (field === 'reads') isToRead = isValue && value !== 'none';
      else if (field && isValue) fields[field] = value;
      // To say how the project is deployed is not to have it deployed.
      const isKept = field && isCommandField(field) && field !== 'deployCommand';
      if (isKept && Array.isArray(value) && by === thePerson) commands.push(value);
      const its = field ? (isValue ? { field } : { wordsFor: field }) : {};
      // Once they are drawn and kept, another list is a change of what is made, and not of what is to draw.
      const isAbout = about && (about !== 'mockups' || (isList(answer) && !(again && stage > 2)));
      const topic = isAbout ? { about } : about ? { wordsFor: about } : {};
      given.push({
        question: id,
        text,
        answer,
        ...its,
        ...topic,
        ...(again ? { before: again.before } : {}),
      });
    }
    if (given.length === 0 || new Set(given.map(({ question }) => question)).size < given.length) {
      throw new EngineError('damaged', 'One answer for each question');
    }
    if (isToRead && !(await readingsOf(project)).some(({ state }) => state === 'open')) {
      throw new EngineError(
        'damaged',
        'The agent has nothing to take after: the person opened nothing to it',
      );
    }
    await begin(project);
    // Before the rulings: stopped between the two, the question is still there to answer.
    if (Object.keys(fields).length > 0) await fillIn(project, fields);
    // They have just read these commands, and chosen them: they are not asked again before the first run.
    if (commands.length > 0) await agreeTo(project, commands);
    for (const [findings, answer] of decisions) await decide(project, findings, answer, by === theApp);
    // One that is not theirs, or not from here, has its name too: nothing takes it.
    const all = await readLines(project.root, rulingsFile);
    const last = Math.max(0, ...all.map(({ id }) => Number(/^R-(\d{1,9})$/.exec(String(id))?.[1] ?? 0)));
    const at = new Date().toISOString();
    let count = last;
    const rulings = given.map(({ before, ...one }): Ruling => {
      // The same answer: what was taken without them is theirs from now on, under the id that the documents name.
      if (before?.answer === one.answer) return { id: before.id, at, by, ...one };
      count += 1;
      return { id: `R-${count}`, at, by, ...one, ...(before ? { replaces: before.id } : {}) };
    });
    await say(project.root, rulingsFile, ...rulings);
    await unblock(project);
    await log(project, 'ruled', { rulings: rulings.map(({ id }) => id) });
    return rulings;
  });
}

/** Answers a waiver the agent asked for: it is given for a reason, or it is not given and the gate stays as it is. */
export async function answerWaiver(
  project: Project,
  id: string,
  { reason, seen }: { reason?: string; seen?: string },
): Promise<void> {
  const asked = (await pendingOf(project)).find((one) => 'waiver' in one && one.id === id);
  if (!asked || !('waiver' in asked)) throw new EngineError('changed', `No waiver is asked under ${id}`);
  const { place, why, ...what } = asked.waiver;
  if (reason !== undefined) checkReason(reason);
  await alone(project.root, () => begin(project));
  if (reason === undefined) {
    const about = { place, ...('box' in what ? { box: what.box } : { file: what.file }) };
    await alone(project.root, async () => {
      await write(project, 'refuse', { ...about, request: id });
      await unblock(project);
      await log(project, 'kept', about);
    });
  } else if ('box' in what) {
    await waive(project, place, what.box, reason, { request: id, ...(seen === undefined ? {} : { seen }) });
  } else {
    const about = { request: id, files: what.files };
    await (what.secret ? waiveSecret : waiveStray)(project, what.file, reason, about);
  }
}

const agreeTo = (project: Project, given: string[][]): Promise<boolean> =>
  changeAgreement(project, ({ commands, ...rest }) => {
    const others = commands.filter((one) => !given.some((other) => isDeepStrictEqual(one, other)));
    return { ...rest, commands: [...others, ...given] };
  });

/** Keeps the agreement of the person to what they were shown. Says no when it is something else by now. */
export async function agree(project: Project, sources: PackSources, print: string): Promise<boolean> {
  const waiting = await waitingIn(project, sources);
  if (waiting?.print !== print) return false;
  const { launch } = waiting;
  if (launch) return agreeToLaunch(project, launch);
  return changeAgreement(project, ({ pack, commands, ...rest }) => {
    const others = commands.filter((one) => !waiting.commands.some((other) => isDeepStrictEqual(one, other)));
    const taken = waiting.pack?.print ?? pack;
    return { ...rest, ...(taken ? { pack: taken } : {}), commands: [...others, ...waiting.commands] };
  });
}
