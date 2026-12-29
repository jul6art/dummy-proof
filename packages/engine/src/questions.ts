import { randomBytes } from 'node:crypto';
import { agreementOf, commandFor, holds } from './agreements.ts';
import { amendmentsOf, boxForSpecs, type Changed, specsOpen } from './amendments.ts';
import { recordsOf } from './breakdown.ts';
import type { Place } from './checklist.ts';
import { samePlace } from './checklist.ts';
import { languageNamed } from './conversation.ts';
import { areOut, pointsNamed, pointsOf } from './corrections.ts';
import { deliveryFolder } from './delivery.ts';
import { EngineError } from './errors.ts';
import { type Expected, isTopic, type Topic } from './expected.ts';
import { alone, append, readLines } from './files.ts';
import { type BoxSeen, boxAtWork, gateOf, isToSignIn, log } from './gate.ts';
import { isGuarded, secretsLeft } from './guard.ts';
import { type IdentityField, identityOf, valueFrom } from './identity.ts';
import { launchIn } from './launch.ts';
import { elementsFrom, isEnough, mockupsOf } from './mockups.ts';
import { emptyBefore, waitsFor } from './order.ts';
import { isFree } from './pace.ts';
import { type Project, readSheet } from './project.ts';
import { type Remark, type RuleScope, rulesProposed } from './remarks.ts';
import { askedFile, askedIn, isTaken, type Ruling, rulingsFile, rulingsOf } from './rulings.ts';
import { lookOf, screensOf } from './screens.ts';
import { inOneReading } from './shared.ts';
import { saidIn } from './signed.ts';
import { sheetOfSmall, smallProposed } from './small.ts';
import { placeAtWork, readState } from './state.ts';
import { straysOf } from './strays.ts';
import { isUnder } from './tree.ts';

export interface Question {
  text: string;
  options: string[];
  /** One of the options, and why the agent would take it. */
  recommended: string;
  why: string;
  /** The one the person writes in, by its code: what the app types for them asks for answers in it. */
  language?: string;
  /** The field of the identity sheet that the answer fills. The options are then its values, as they are written there. */
  field?: IdentityField;
  /** It decides this: a box can ask for it. */
  about?: Topic;
  /** What the review found, for the person to decide. `leave`: the option that lets these go. */
  findings?: { batch: string; ids: string[]; leave: string };
  /** What they pinned themselves, that goes against a decision. `leave`: the option that takes these out of the batch. */
  points?: { batch: string; ids: string[]; leave: string };
}

/**
 * A file, or a folder, and the marks of what changed there when the agent asked. The person lets these go, as they were
 * then, and nothing that came after.
 */
export interface FilesToWaive {
  file: string;
  files: Record<string, string>;
  /** What is there looks like a key, and the agent says that it is none. Without it: the stage does not allow a change. */
  secret?: true;
}

/** What waits for the person: an answer, a waiver, their agreement or a signature. Only they give one, in the app. */
export type Pending =
  /** `during`: the batch that was at work. */
  | { id: string; at: string; question: Question; during?: string }
  | { id: string; at: string; waiver: { place: Place; why: string } & ({ box: string } | FilesToWaive) }
  | { agreement: { place: Place; box: string; command: string[] } }
  /** `early`: the rest of the gate is not there yet, and what they would sign can still change. */
  | { signature: { place: Place; box: string; early?: true } }
  /** The files of the starter kit to read and approve, or their commit. */
  | { kit: { place: Place; box: string } }
  /** How many elements have their proposals, for the person to choose from. */
  | { mockups: { place: Place; box: string; elements: number } }
  /** How many decision records they have to read and accept. `early`: as for a signature. */
  | { records: { place: Place; box: string; count: number; early?: true } }
  /** How many images of the screens of the batch wait for their eyes. */
  | { screens: { place: Place; box: string; images: number } }
  /** The delivery record to make, or to read and sign once it is made. */
  | { delivery: { place: Place; box: string; isMade: boolean } }
  /** A change of decision to read and accept, by its record. */
  | { change: { path: string; number: string; title: string } }
  /** A small batch to read, on one page: it starts once they say yes. */
  | { small: { id: string; title: string } }
  /** A rule that the agent made of what they said, to read where it would be written. The agent goes on without it. */
  | { rule: { remark: string; rule: string } };

/** What the person said, and that the agent has not been told: a ruling, or what they decided of a waiver. */
export type Answer = {
  id: string;
  /** The person has said nothing: the app went on with what the agent recommends. */
  isTaken?: true;
} & (
  | { ruling: Ruling }
  | { waiver: ({ box: string } | { file: string }) & { reason?: string } }
  /** What they kept of the proposals for an element, and what they said of them. */
  | { mockup: { element: string; kept: string[]; remark?: string } }
  /** What they said of the screens of a batch, by the names of these. None: they are right. */
  | { screens: { batch: string; remarks: { name: string; text: string }[] } }
  /** What they pinned on images of the product, and the batch that corrects it. */
  | { corrections: { path: string; batch: string; points: number } }
  /** Points of a report that they took out. `isNone`: there is nothing left in it to correct. */
  | { takenOut: { path: string; batch: string; points: string[]; isNone: boolean } }
  /** A change of decision that they accepted: what it opens again, adds and takes away, and the specs to write again. */
  | { change: Pick<Changed, 'record' | 'reopened' | 'added' | 'dropped' | 'specs'> }
  /** A change of decision that they refused, and why: the decision before it holds. */
  | { refused: { record: string; reason: string } }
  /** What they want kept as a rule: for the agent to propose it. */
  | { remark: Omit<Remark, 'at'> }
  /** What they want in place of what was decided without them. */
  | { instead: { about: string; words: string } }
  /** A rule that they kept, and where, or that they left. */
  | { rule: RuleSaid }
  /** What they wrote in a field of the sheet, that is no value of it. */
  | { said: { field: string; words: string } }
  /** What they want changed in the product, in a sentence: for the agent to propose a small batch. */
  | { want: { words: string } }
  /** They said yes to a small batch: it is at work. */
  | { small: { id: string; title: string; path: string } }
  /** They do not want a small batch that was proposed, or not like that: `words` is what they said of it. */
  | { smallLeft: { title: string; words?: string } }
  /** They want this small batch reviewed. */
  | { toReview: { batch: string } }
  /** They gave up on a small batch that was at work: its files are as they were before it. */
  | { smallDropped: { id: string; title: string } }
  /** They have the agent correct Dummy-Proof itself, in a copy of it that goes in this folder. */
  | { correctApp: { folder: string } }
  /** They have read this correction, and have its pull request opened. */
  | { openCorrection: { title: string; branch: string } }
);

/** Kept in the project, its place is there. In a file of theirs, only that. */
export interface RuleSaid {
  rule: string;
  isKept: boolean;
  scope?: RuleScope;
  file?: string;
  line?: number;
  box?: string;
}

const journal = '.dummy-proof/journal.jsonl';
const longest = 4_000;
/** More of them, nobody would read their names. */
const mostFiles = 50;

export const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= longest;

export function checkQuestion(value: unknown): Question {
  const { text, options, recommended, why, language, field, about } = Object(value) as Record<
    string,
    unknown
  >;
  if (!isText(text) || !isText(why)) throw new EngineError('damaged', 'A question has a text, and a why');
  if (!Array.isArray(options) || options.length < 2 || options.length > 10 || !options.every(isText)) {
    throw new EngineError('damaged', 'A question has from two to ten options');
  }
  if (
    typeof recommended !== 'string' ||
    !options.includes(recommended) ||
    new Set(options).size < options.length
  ) {
    throw new EngineError(
      'damaged',
      'One of the options is the recommended one, and no option is there twice',
    );
  }
  if (about !== undefined && !isTopic(about))
    throw new EngineError(
      'damaged',
      'A question can be about "stack", "mockups" or "market", and nothing else',
    );
  if (language !== undefined && !languageNamed(language))
    throw new EngineError('damaged', 'A language is said by its code, like "fr" or "pt-BR"');
  if (about === 'mockups') for (const option of options) elementsFrom(option);
  const question = {
    text,
    options,
    recommended,
    why,
    ...(language ? { language: String(language) } : {}),
    ...(about ? { about } : {}),
  };
  if (field === undefined) return question;
  for (const option of options) valueFrom(String(field), option);
  return { ...question, field: field as IdentityField };
}

export async function addQuestions(project: Project, entries: object[]): Promise<string[]> {
  const at = new Date().toISOString();
  const place = placeAtWork(await readState(project));
  const during = 'batch' in place ? { during: place.batch } : {};
  const asked = entries.map((entry) => ({
    id: `q-${at.replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`,
    at,
    ...during,
    ...entry,
  }));
  const ids = asked.map(({ id }) => id);
  await append(project.root, askedFile, ...asked);
  await log(project, 'asked', { questions: ids });
  return ids;
}

/** Puts questions in front of the person. They answer when they want: nobody waits here. */
export async function ask(project: Project, questions: Question[]): Promise<string[]> {
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > 20) {
    throw new EngineError('damaged', 'From one to twenty questions at a time');
  }
  const entries = questions.map((question) => ({ question: checkQuestion(question) }));
  return alone(project.root, async () => {
    const place = placeAtWork(await readState(project));
    // It decides whether the project goes on, and the delivery record says so: it has no meaning anywhere else.
    if (entries.some(({ question }) => question.about === 'market')) {
      const { boxes } = await gateOf(project, place);
      if (!boxes.some(({ expects }) => expects.type === 'rulings' && expects.about === 'market'))
        throw new EngineError('not-at-work', 'No box of this gate waits for an answer about "market"');
    }
    return addQuestions(project, entries);
  });
}

/**
 * Asks the person about points that they pinned and that go against a decision. `leave`: the option that takes these out of
 * the batch that corrects the others.
 */
export async function askAboutPoints(
  project: Project,
  batch: unknown,
  ids: unknown,
  question: Question,
  leave: unknown,
): Promise<string> {
  const { field: _, about: __, ...said } = checkQuestion(question);
  if (typeof leave !== 'string' || !said.options.includes(leave))
    throw new EngineError('damaged', 'One of the options takes them out: say which one');
  return alone(project.root, async () => {
    const points = { batch: String(batch), ids: await pointsNamed(project, batch, ids), leave };
    const [id = ''] = await addQuestions(project, [{ question: { ...said, points } }]);
    return id;
  });
}

/** Asks the person to let a box go without its proof, or a file that the stage does not allow stay as it is. */
export async function requestWaiver(
  project: Project,
  place: Place,
  what: string,
  why: string,
): Promise<string> {
  if (!isText(why)) throw new EngineError('damaged', 'A request for a waiver says why');
  return alone(project.root, async () => {
    const strays = (await gateOf(project, place)).strays.length > 0 ? [...(await straysOf(project))] : [];
    const files = strays.filter(([name]) => isUnder(name, what));
    const secrets = files.length === 0 ? await secretsUnder(project, what) : [];
    if (files.length + secrets.length === 0) await boxAtWork(project, place, what);
    if (files.length > mostFiles) {
      const why = `${files.length} files changed there, and the person reads the name of each: ask for ${mostFiles} at most`;
      throw new EngineError('damaged', why);
    }
    const its = files.length > 0 ? files : secrets;
    const about =
      its.length > 0
        ? { file: what, files: Object.fromEntries(its), ...(secrets.length > 0 ? { secret: true } : {}) }
        : { box: what };
    const [id = ''] = await addQuestions(project, [{ waiver: { place, ...about, why } }]);
    return id;
  });
}

/** The files where something looks like a key, each with its mark: a box of the gate has its own name. */
async function secretsUnder(project: Project, what: string): Promise<[string, string][]> {
  if (!(await isGuarded(project))) return [];
  const { prints, found } = (await secretsLeft(project, 'all')) ?? { prints: new Map(), found: [] };
  const names = new Set(found.map(({ path }) => path).filter((path) => isUnder(path, what)));
  return [...names].map((name) => [name, prints.get(name) ?? '']);
}

/** The files of a request that are still as they were when the agent asked. */
export const stillThere = (strays: Map<string, string>, { files }: FilesToWaive): [string, string][] =>
  Object.entries(Object(files)).filter(
    (one): one is [string, string] => typeof one[1] === 'string' && strays.get(one[0]) === one[1],
  );

/** The app makes the delivery record, and the person reads it: the agent has no part in it. */
export const isOfRecord = (expects: Expected): boolean =>
  expects.type === 'delivery' ||
  (expects.type === 'signature' && !!expects.of?.every((path) => isUnder(path, deliveryFolder)));

/** Only their word fills it, once the rest of the gate is there. */
const isTheirs = (expects: Expected): boolean =>
  expects.type === 'signature' || (expects.type === 'breakdown' && expects.holds === 'accepted');

/** How many elements wait for a choice of the person, once each one has its proposals: they choose in one go. */
async function toChoose(project: Project): Promise<number> {
  const { elements } = await mockupsOf(project);
  if (!elements.every(isEnough)) return 0;
  return elements.filter(({ isToChoose }) => isToChoose).length;
}

/**
 * What waits for the person: what they were asked, the oldest first, then the commands they have not agreed to, and the
 * boxes they can sign. A waiver of a box that is not empty any more waits for nobody.
 */
export const pendingOf = (project: Project): Promise<Pending[]> => inOneReading(() => readPending(project));

async function readPending(project: Project): Promise<Pending[]> {
  const { root } = project;
  const place = placeAtWork(await readState(project));
  const { boxes, strays: names } = await gateOf(project, place);
  const strays = names.length > 0 ? await straysOf(project) : new Map<string, string>();
  const empty = boxes.filter(({ status }) => status === 'empty');
  const answered = new Set([
    ...(await saidIn(root, rulingsFile)).map(({ question }) => question),
    ...(await saidIn(root)).map(({ request }) => request),
  ]);
  const asked = (await askedIn(root)) as unknown as Extract<Pending, { id: string }>[];
  const isAboutKeys = asked.some((one) => 'waiver' in one && 'file' in one.waiver && one.waiver.secret);
  const keys = isAboutKeys ? new Map(await secretsUnder(project, '.')) : new Map<string, string>();
  const decided = new Set<string>();
  for (const one of asked)
    if ('question' in one && one.question.points && !answered.has(one.id)) {
      const { batch, ids } = one.question.points;
      if (await areOut(root, batch, ids)) decided.add(one.id);
    }
  const left = asked.flatMap((one): Pending[] => {
    if (answered.has(one.id) || decided.has(one.id)) return [];
    if (!('waiver' in one)) return [one];
    const { waiver } = one;
    if (!samePlace(place, waiver.place)) return [];
    if (!('file' in waiver)) return empty.some(({ id }) => id === waiver.box) ? [one] : [];
    const files = Object.fromEntries(stillThere(waiver.secret ? keys : strays, waiver));
    return Object.keys(files).length > 0 ? [{ ...one, waiver: { ...waiver, files } }] : [];
  });
  const agreement = await agreementOf(project);
  const launch = await launchIn(project, boxes, agreement);
  const sheet = await readSheet(root);
  const toAgree = empty.flatMap(({ id: box, expects }): Pending[] => {
    const command = commandFor(expects, sheet);
    if (!command) return [];
    // A deployment is asked when it is about to start, each time.
    const isKnown =
      expects.type === 'command' && expects.once ? launch?.box !== box : holds(agreement.commands, command);
    if (isKnown) return [];
    return [{ agreement: { place, box, command } }];
  });
  const toSign: Pending[] = [];
  const isFilled = (await identityOf(project)).missing.length === 0;
  const isWord = ({ expects }: BoxSeen) => isTheirs(expects);
  // What can still change what they read: the boxes before it, and the others but the ones that wait for their word.
  const isEarly = (one: BoxSeen) =>
    'stage' in place &&
    (emptyBefore(boxes, one).some((other) => !isWord(other)) ||
      empty.some((other) => !isWord(other) && !waitsFor(boxes, other).some(isWord)));
  const toWrite = (await specsOpen(root))?.left ?? [];
  const isUnwritten = (box: string) => toWrite.length > 0 && box.startsWith(boxForSpecs(''));
  for (const seen of empty) {
    const { id: box, expects } = seen;
    const early = isEarly(seen) ? { early: true as const } : {};
    if (isFilled && (expects.type === 'kit' || expects.type === 'license'))
      toSign.push({ kit: { place, box } });
    if (expects.type === 'breakdown' && expects.holds === 'accepted') {
      const count = (await recordsOf(project)).filter(({ status }) => status === 'proposed').length;
      if (count > 0) toSign.push({ records: { place, box, count, ...early } });
    }
    if (expects.type === 'delivery') toSign.push({ delivery: { place, box, isMade: false } });
    // The project goes on without their name under it: they sign it when they want, in the list of what went on.
    if (expects.type !== 'signature' || seen.unsigned) continue;
    if (isOfRecord(expects)) {
      // As long as it is to make, or to make again, there is nothing to sign.
      if (!empty.some(({ expects }) => expects.type === 'delivery'))
        toSign.push({ delivery: { place, box, isMade: true } });
      continue;
    }
    // The specs that a change of decision has to change are signed once they say it.
    if (isUnwritten(box)) continue;
    if (await isToSignIn(root, expects)) toSign.push({ signature: { place, box, ...early } });
  }
  // Drawn again after a remark, an element waits for them, and the box they had ticked too.
  const choices = boxes.find(
    ({ expects, status }) => status !== 'waived' && expects.type === 'mockups' && expects.holds === 'choices',
  );
  const elements = choices ? await toChoose(project) : 0;
  const toKeep: Pending[] =
    choices && elements > 0 ? [{ mockups: { place, box: choices.id, elements } }] : [];
  const screens = 'batch' in place && empty.find(({ expects }) => expects.type === 'screens');
  const look = screens ? await lookOf(project, place.batch) : undefined;
  const toSee: Pending[] =
    // Without them, the agent looks at the images, and says what it sees.
    screens && look?.state === 'to-see' && !(await isFree(root))
      ? [{ screens: { place, box: screens.id, images: look.taken.images.length } }]
      : [];
  // At the breakdown, they are with the other records. One that cannot be accepted yet waits for the agent.
  const changes = 'stage' in place && place.stage === 3 ? [] : await amendmentsOf(project);
  const toChange = changes
    .filter(({ problems }) => problems.length === 0)
    .map(({ path, number, title }): Pending => ({ change: { path, number, title } }));
  const toRead = (await rulesProposed(project)).map(
    ({ remark, rule }): Pending => ({ rule: { remark: remark.id, rule } }),
  );
  const small = await smallProposed(project);
  const toStart: Pending[] = small ? [{ small: { id: small.id, title: small.title } }] : [];
  return [...left, ...toChange, ...toStart, ...toAgree, ...toKeep, ...toSee, ...toSign, ...toRead];
}

async function namesOfScreens(project: Project, batch: string): Promise<Map<string, string>> {
  const said = await screensOf(project, batch).catch(() => undefined);
  return new Map([...(said?.shown ?? []), ...(said?.screens ?? [])].map(({ id, name }) => [id, name]));
}

/**
 * The answers that the agent works with: a message told it, or it read them as it started and something had it begin after
 * that. A message that was typed holds until the next session starts: when no turn began with it, that session ended
 * before the agent took it, and nobody has read it.
 */
function toldIn(events: Record<string, unknown>[]): Set<unknown> {
  const told = new Set<unknown>();
  let read: unknown[] = [];
  let typed: unknown[] = [];
  let isInTurn = false;
  for (const { event, answers, source, type } of events) {
    const ids = Array.isArray(answers) ? answers : [];
    if (event === 'told') {
      // Its turn may have been written first: nothing is typed in the middle of one.
      if (!isInTurn) typed.push(...ids.filter((id) => !told.has(id)));
      for (const id of ids) told.add(id);
    }
    if (event === 'session/SessionStart') {
      // Made shorter in the middle of a turn, the conversation goes on with them.
      const isBegun = isInTurn && source === 'compact';
      if (isBegun) for (const id of ids) told.add(id);
      read = isBegun ? [] : ids;
    }
    if (event === 'session/UserPromptSubmit') {
      isInTurn = true;
      for (const id of read) told.add(id);
      read = [];
      typed = [];
    }
    const isAnother = event === 'session/SessionStart' && source !== 'compact';
    const isIdle = event === 'session/Notification' && type === 'idle_prompt';
    if (isAnother || isIdle || over.includes(String(event))) isInTurn = false;
    if (event === 'session/start') {
      for (const id of typed) told.delete(id);
      read = [];
      typed = [];
    }
  }
  return told;
}

const over = ['start', 'Stop', 'StopFailure', 'Interrupt', 'SessionEnd'].map((name) => `session/${name}`);

const takenBy = (one: { by?: unknown }): { isTaken?: true } => (isTaken(one) ? { isTaken: true } : {});

/**
 * What the person answered and that no message has told the agent yet, the oldest first. The journal stays on its
 * machine: what is older than it came with the project, and was told where it was said.
 */
export async function untold(project: Project): Promise<Answer[]> {
  const { root } = project;
  const events = await readLines(root, journal);
  const since = String(events[0]?.at ?? '');
  const told = toldIn(events);
  const rulings = (await rulingsOf(project)).map((ruling) => ({
    // Another answer to the same question is news: the agent was told the one before.
    id: ruling.replaces === undefined ? ruling.question : `${ruling.question} ${ruling.id}`,
    at: ruling.at,
    ...takenBy(ruling),
    ruling,
  }));
  const others = new Map<string, Answer & { at: string }>();
  const chosen = new Map<string, Answer & { at: string }>();
  const lines = await saidIn(root);
  for (const line of lines) {
    const { act, at, request: id, box, file, reason, asked } = line;
    if (typeof id !== 'string') continue;
    if (act === 'accept') {
      const { record, reopened, added, dropped, specs } = Object(line.change) as Changed;
      const change = { record, reopened, added, dropped, specs };
      others.set(id, { id, at: String(at), ...takenBy(line), change });
      continue;
    }
    if (act === 'refuse-change') {
      others.set(id, {
        id,
        at: String(at),
        refused: { record: String(line.record), reason: String(reason) },
      });
      continue;
    }
    if (act === 'correct') {
      const { path, batch, points } = line;
      const count = Array.isArray(points) ? points.length : 0;
      others.set(id, {
        id,
        at: String(at),
        corrections: { path: String(path), batch: String(batch), points: count },
      });
      continue;
    }
    if (act === 'take-out') {
      const [path, batch] = [String(line.path), String(line.batch)];
      const name = `take-out ${batch}`;
      // Several in a row are told at once. The ones that the agent was told of already are not told again.
      const before = others.get(name);
      const points = [
        ...(before && 'takenOut' in before && !told.has(before.id) ? before.takenOut.points : []),
        ...(Array.isArray(line.points) ? line.points.map(String) : []),
      ];
      const isNone = (await pointsOf(project, batch)).length === 0;
      others.set(name, { id, at: String(at), takenOut: { path, batch, points, isNone } });
      continue;
    }
    if (act === 'instead') {
      others.set(id, {
        id,
        at: String(at),
        instead: { about: String(line.about), words: String(line.words) },
      });
      continue;
    }
    if (act === 'words') {
      others.set(id, { id, at: String(at), said: { field: String(line.field), words: String(line.words) } });
      continue;
    }
    if (act === 'want') {
      others.set(id, { id, at: String(at), want: { words: String(line.words) } });
      continue;
    }
    if (act === 'small') {
      const [batch, title] = [String(line.batch), String(line.title)];
      others.set(id, {
        id,
        at: String(at),
        ...takenBy(line),
        small: { id: batch, title, path: sheetOfSmall(batch) },
      });
      continue;
    }
    if (act === 'leave-small') {
      const said = typeof line.words === 'string' ? { words: line.words } : {};
      others.set(id, { id, at: String(at), smallLeft: { title: String(line.title), ...said } });
      continue;
    }
    if (act === 'review-small') {
      others.set(id, { id, at: String(at), toReview: { batch: String(line.batch) } });
      continue;
    }
    if (act === 'drop-small') {
      others.set(id, {
        id,
        at: String(at),
        smallDropped: { id: String(line.batch), title: String(line.title) },
      });
      continue;
    }
    if (act === 'correct-app') {
      others.set('correct-app', { id, at: String(at), correctApp: { folder: String(line.folder) } });
      continue;
    }
    if (act === 'open-correction') {
      const openCorrection = { title: String(line.title), branch: String(line.branch) };
      others.set(id, { id, at: String(at), openCorrection });
      continue;
    }
    if (act === 'remark') {
      const { text, scope, wantsBox } = line;
      const remark = { id, text: String(text), scope: scope as RuleScope, wantsBox: wantsBox === true };
      others.set(id, { id, at: String(at), remark });
      continue;
    }
    if (act === 'rule') {
      const { rule, isKept, scope, file, line: at0, box } = line;
      const said = { rule: String(rule), isKept: isKept === true };
      const where = { scope, file, line: at0, box };
      const known = Object.entries(where).filter(([, value]) => value !== undefined);
      others.set(id, { id, at: String(at), rule: { ...said, ...Object.fromEntries(known) } });
      continue;
    }
    if (act === 'choose') {
      const { element, kept, remark } = line;
      const mockup = { element: String(element), kept: Object.keys(Object(kept)) };
      const about = typeof remark === 'string' ? { ...mockup, remark } : mockup;
      // Chosen again before the agent was told, only the last one is true.
      chosen.set(mockup.element, { id, at: String(at), ...takenBy(line), mockup: about });
      continue;
    }
    if (act === 'look') {
      const { batch } = Object(line.place) as { batch?: unknown };
      const names = await namesOfScreens(project, String(batch));
      const remarks = Object.entries(Object(line.remarks) as Record<string, unknown>).map(([one, text]) => ({
        name: names.get(one) ?? one,
        text: String(text),
      }));
      // Seen again before the agent was told, only the last word is true.
      // The agent has said by itself that it looked: it is not told so.
      if (isTaken(line)) others.delete(`look ${batch}`);
      else others.set(`look ${batch}`, { id, at: String(at), screens: { batch: String(batch), remarks } });
      continue;
    }
    const what = box === undefined ? { file: String(asked ?? file) } : { box: String(box) };
    others.set(id, {
      id,
      at: String(at),
      waiver: { ...what, ...(act === 'waive' ? { reason: String(reason) } : {}) },
    });
  }
  const isNew = ({ id, at }: { id: string; at: string }) => events.length > 0 && at >= since && !told.has(id);
  // They choose in one go: the agent is told once, when nothing is left to choose.
  const hasChosen = [...chosen.values()].some(isNew);
  const isChoosing = hasChosen && (await toChoose(project)) > 0;
  // The last choice may have been made since these lines were read: without it, the agent would be told of a part.
  if (hasChosen && !isChoosing && (await saidIn(root)).length > lines.length) return untold(project);
  return [...rulings, ...others.values(), ...(isChoosing ? [] : chosen.values())]
    .filter(isNew)
    .sort((one, other) => (one.at < other.at ? -1 : one.at > other.at ? 1 : 0))
    .map(({ at, ...answer }) => answer);
}

/** Writes that the agent was told these answers, and by which way: they are not told twice. */
export async function noteTold(project: Project, answers: Answer[]): Promise<void> {
  if (answers.length > 0) await log(project, 'told', { answers: answers.map(({ id }) => id) });
}
