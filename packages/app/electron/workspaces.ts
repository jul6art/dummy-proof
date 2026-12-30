import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { type FSWatcher, watch } from 'node:fs';
import { stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import {
  type Answer,
  advance,
  amendmentsOf,
  asideOf,
  awaySince,
  type BoxSeen,
  badgesOf,
  besideOf,
  breakdownOf,
  type Conversation,
  channelsIn,
  checkMessage,
  checkTaken,
  closedIn,
  codeIn,
  compose,
  connectionsOf,
  conversationOf,
  correctionOf,
  countChanged,
  createProject,
  type Doing,
  decidedWithout,
  defectOf,
  doingOf,
  dropAnswers,
  EngineError,
  type FilesSeen,
  type Finding,
  fieldsToAsk,
  fileSeen,
  filesOf,
  filesToSign,
  findingsOf,
  forgetSaid,
  type Gate,
  gateOf,
  gatesOf,
  isFree as goesAlone,
  goLive,
  hasChanged,
  hasTalked,
  identityOf,
  imageSeen,
  imagesShown,
  inSharedReading,
  isAtGoLive,
  isCopy,
  isDaily,
  isLeft,
  isLookDue,
  isSigning,
  type Kit,
  keepAnswers,
  keptAnswers,
  kitOf,
  leftForAgent,
  logsOf,
  logText,
  lookOf,
  lookUp,
  lookupsIn,
  type Meanwhile,
  markWorkaround,
  mend,
  messageProposed,
  mockupsOf,
  noPushOf,
  note,
  noteFailed,
  noteTold,
  noteWorked,
  offeredOf,
  openProject,
  outputOf,
  type PackSources,
  type Pending,
  type Place,
  type Project,
  type Proposal,
  packsOf,
  packsToTake,
  pathInside,
  pendingOf,
  placeAtWork,
  pointsOf,
  previewSince,
  prove,
  type Reading,
  type ReadingFor,
  type Report,
  rangeOf,
  readingsOf,
  readPack,
  readState,
  recordsOf,
  refusalOfSmall,
  reportsOf,
  repositoryOf,
  rulesProposed,
  rulingsOf,
  type Shown,
  type Signal,
  type SmallDone,
  type SmallProposed,
  type Standing,
  type State,
  saidAtTerminal,
  secretPlaces,
  showcaseOf,
  signals,
  signalsSince,
  slugOf,
  smallBatchesOf,
  smallProposed,
  stageNow,
  standingOf,
  strangersOf,
  type There,
  type Turn,
  tellAway,
  thereLeft,
  toSayIn,
  turnOf,
  unheldSince,
  untold,
  type Where,
  type Without,
  type Work,
  waitingIn,
  wantScreens,
  whereIs,
  whereOf,
  workOf,
} from '@dummy-proof/engine';
import {
  acceptRecords,
  acceptSmall,
  agree,
  agreeToCorrect,
  agreeToOpen,
  answerRule,
  answerStrangers,
  answerWaiver,
  approveKit,
  askForReview,
  type Brought,
  type BroughtIn,
  bringLogos,
  type Choice,
  catchUp,
  checkRulesFile,
  chooseMockups,
  closeDefect,
  closeReading,
  comeBack,
  commitKit,
  deliveredIn,
  deliveryFiles,
  deliveryFolder,
  deliveryOf,
  dropSmall,
  type Entry,
  enterProject,
  entryOf,
  fillIdentity,
  forgetLaunch,
  goOn,
  hasToRun,
  imagesLeft,
  initRepository,
  isLeftToThem,
  isProvenHere,
  isToGoOn,
  isTooHeavy,
  isToPass,
  type Joined,
  joinImages,
  keepBrief,
  keepImages,
  keepLicense,
  keepRemark,
  keepUsual,
  keepWords,
  type Leak,
  leaveCorrection,
  leaveSmall,
  lookAt,
  madeOf,
  makeDelivery,
  NotTaken,
  openReading,
  type Page,
  type Part,
  type Pictured,
  type Piece,
  type Pin,
  pageOf,
  passStage,
  printOfShots,
  projectRules,
  proveAgain,
  readImage,
  refuseChange,
  removeJoined,
  returnsOf,
  returnTo,
  rule,
  rulesFileName,
  ruleToRead,
  runBatches,
  screensLeft,
  setPace,
  settleOnline,
  sign,
  signBox,
  signLate,
  siteOf,
  skipOnline,
  startPace,
  stepAway,
  stopAfter,
  type Take,
  type Took,
  takeNext,
  takeOut,
  takeScreens,
  takeSettings,
  takeThere,
  toRun,
  valueFrom,
  wantChange,
  wantInstead,
  widths,
  writeBadges,
  writeCorrections,
} from '@dummy-proof/engine/person';
import type { Lead } from './adapters.ts';
import type { Acted, NotDone, NotTakenYet, Returned } from './answers.ts';
import type {
  Approval,
  Asked,
  AwaySeen,
  Board,
  Buttons,
  ChannelChosen,
  Checklist,
  Chosen,
  Connections,
  DefectSeen,
  Delivering,
  DeliverySeen,
  Drawn,
  Entering,
  FileOpened,
  GateSeen,
  Given,
  Identity,
  Keeping,
  KeyState,
  Language,
  LogosBrought,
  Logs,
  Look,
  Mail,
  Other,
  Outcome,
  PageTaken,
  Quick,
  RefusedAnswer,
  RemarkGiven,
  ReportSeen,
  Request,
  RuleAnswered,
  Sent,
  ShowcaseSeen,
  Signing,
  SiteTaken,
  StrangersSeen,
  ToChoose,
  ToSee,
  ToSign,
  Waiting,
  WithoutSeen,
} from './api.ts';
import { awayText, countOf, isTheirs, type Phones } from './away.ts';
import { rootOf } from './files.ts';
import { Images } from './images.ts';
import type { OwnRules } from './own-rules.ts';
import { checkText } from './sessions.ts';

export function checkPlace(message: unknown): Place {
  const { stage, batch } = Object(message) as Record<string, unknown>;
  if (typeof batch === 'string') return { batch };
  return { stage: checkStage(stage) };
}

export function checkLate(message: unknown): { stage: number; print: string }[] {
  if (!Array.isArray(message) || message.length > 8) throw new Error('Not stages');
  return message.map((one) => {
    const { stage, print } = Object(one) as Record<string, unknown>;
    return { stage: checkStage(stage), print: checkText(print) };
  });
}

export function checkWanted(message: unknown): { id: string; about: string; words: string } {
  const { id, about, words } = Object(message) as Record<string, unknown>;
  return { id: checkText(id), about: checkText(about), words: checkText(words) };
}

export function checkAnswers(message: unknown): Given[] {
  if (!Array.isArray(message)) throw new Error('Not answers');
  return message.map((one) => {
    const { id, answer } = Object(one) as Record<string, unknown>;
    return { id: checkText(id), answer: checkText(answer) };
  });
}

/** What a person wrote, or left empty. */
export function checkWords(message: unknown): string {
  if (typeof message !== 'string' || message.length > 10_000) throw new Error('Not a text');
  return message;
}

/** What they typed on the page of a project that they take as it is. The engine says whether each field can hold it. */
export function checkEntering(message: unknown): Entering {
  const { name, branch, license, documentsLanguage, tests, words } = Object(message) as Record<
    string,
    unknown
  >;
  const { command, report } = Object(tests) as Record<string, unknown>;
  return {
    name: checkText(name),
    ...(branch === undefined ? {} : { branch: checkText(branch) }),
    ...(license === undefined ? {} : { license: checkText(license) }),
    documentsLanguage: checkText(documentsLanguage),
    ...(tests === undefined ? {} : { tests: { command: checkText(command), report: checkText(report) } }),
    ...(words === undefined ? {} : { words: checkWords(words) }),
  };
}

export function checkApproval(message: unknown): Approval {
  const { print, files, holder } = Object(message) as Record<string, unknown>;
  if (!Array.isArray(files)) throw new Error('Not an approval');
  return {
    print: checkText(print),
    files: files.map(checkText),
    ...(holder === undefined ? {} : { holder: checkWords(holder) }),
  };
}

export function checkChoices(message: unknown): Choice[] {
  if (!Array.isArray(message)) throw new Error('Not choices');
  return message.map((one) => {
    const { element, kept, remark } = Object(one) as Record<string, unknown>;
    if (!Array.isArray(kept)) throw new Error('Not a choice');
    return {
      element: checkText(element),
      kept: kept.map((proposal) => {
        const { id, print } = Object(proposal) as Record<string, unknown>;
        return { id: checkText(id), print: checkText(print) };
      }),
      ...(remark === undefined ? {} : { remark: checkText(remark) }),
    };
  });
}

/** What they say of the screens of a batch. */
export function checkRemarks(message: unknown): { screen: string; text: string }[] {
  if (!Array.isArray(message)) throw new Error('Not remarks');
  return message.map((one) => {
    const { screen, text } = Object(one) as Record<string, unknown>;
    return { screen: checkText(screen), text: checkText(text) };
  });
}

export function checkRemark(message: unknown): RemarkGiven {
  const { text, scope, wantsBox } = Object(message) as Record<string, unknown>;
  if (scope !== 'project' && scope !== 'all') throw new Error('Not a place for a rule');
  return { text: checkText(text), scope, wantsBox: wantsBox === true };
}

export function checkRuleAnswer(message: unknown): { print: string; isKept: boolean; hasBox: boolean } {
  const { print, isKept, hasBox } = Object(message) as Record<string, unknown>;
  if (typeof isKept !== 'boolean' || typeof hasBox !== 'boolean') throw new Error('Not an answer');
  return { print: checkText(print), isKept, hasBox };
}

/** What the person pinned on the pages they took. */
export function checkPins(message: unknown): Pin[] {
  if (!Array.isArray(message)) throw new Error('Not pins');
  return message.map((one) => {
    const { picture, device, x, y, text } = Object(one) as Record<string, unknown>;
    if (device !== 'desktop' && device !== 'phone') throw new Error('Not a width');
    if (![picture, x, y].every(Number.isFinite)) throw new Error('Not a place');
    return { picture: Number(picture), device, x: Number(x), y: Number(y), text: checkText(text) };
  });
}

/** The paths of what they ticked. */
export function checkPaths(message: unknown): string[] {
  if (!Array.isArray(message)) throw new Error('Not paths');
  return message.map(checkText);
}

/** What they had in front of them: the mark of each file. */
export function checkMarks(message: unknown): Record<string, string> {
  if (typeof message !== 'object' || message === null || Array.isArray(message)) throw new Error('Not marks');
  return Object.fromEntries(Object.entries(message).map(([path, print]) => [path, checkText(print)]));
}

export function checkAs(message: unknown): ReadingFor {
  if (message !== 'rules' && message !== 'model') throw new Error('Not something to take after');
  return message;
}

const parts: readonly Part[] = ['specs', 'decisions', 'batches', 'screens', 'visuals', 'open', 'brief'];
export function checkPart(message: unknown): Part {
  const part = parts.find((one) => one === message);
  if (!part) throw new Error('Not a part of the record');
  return part;
}

export function checkStage(message: unknown): number {
  if (!Number.isInteger(message) || (message as number) < 0 || (message as number) > 7) {
    throw new Error('Not a stage');
  }
  return message as number;
}

/** The batches that keep the stage of the development open. */
const leftIn = ({ stage, batches }: State): number =>
  stage === 4 ? batches.filter(({ status }) => isLeft(status)).length : 0;

/** The stage whose gate is open, and that waits for the signature of the person: nothing else does, and nobody would tell them. */
async function stageToSignIn(project: Project, state: State): Promise<Asked['stageToSign']> {
  const place = placeAtWork(state);
  const isOver = state.stage === 7 && state.status === 'signed';
  if (!('stage' in place) || isOver || leftIn(state) > 0 || (await isDaily(project, state))) return undefined;
  const { open, print } = await gateOf(project, place);
  return open ? { stage: place.stage, print } : undefined;
}

/**
 * Whether the person is asked what they want changed: between two small batches, once every batch is done, and once the
 * project is delivered. Whenever a small batch can start, they can also say it to the agent.
 */
async function canWantIn(project: Project, state: State): Promise<boolean> {
  if (refusalOfSmall(state) || leftIn(state) > 0) return false;
  return state.stage !== 5 && (state.stage > 4 || (await isDaily(project, state)));
}

/** What the engine writes while a program runs, and nobody reads on screen: only that one runs. */
const passing =
  /^proofs[\\/]raw[\\/](?!(running|message|away|said|defect|correction)\.json$)|\.tmp$|(^|[\\/])lock(\.break)?$/;
/** Windows says of a folder, and of the one above, that they have changed as soon as a file does in it: that file is said too. */
const isPassing = (event: string, name: string): boolean =>
  passing.test(name) || (event === 'change' && /^proofs([\\/]raw)?$/.test(name));

/** What the agent asked, and that waits for the person, each waiver with what failed. */
/** The stages that the app closed, and that they have not signed since. */
async function unsignedIn(project: Project): Promise<number[]> {
  const closed = await closedIn(project);
  return closed.flatMap(({ stage, at, isSigned }) => (isSigned || at === undefined ? [] : [stage]));
}

type AnswerTaken = Extract<Without, { answer: unknown }>['answer'];

async function askedIn(project: Project): Promise<Asked> {
  const waiting: Request[] = [];
  const pending = await pendingOf(project);
  for (const one of pending) {
    if ('question' in one) {
      const isLeft = (await isLeftToThem(project, one.question)) ? { isLeftToThem: true as const } : {};
      waiting.push({ id: one.id, question: one.question, ...isLeft });
    }
    if (!('waiver' in one)) continue;
    const { place, why, ...what } = one.waiver;
    if ('file' in what) {
      const { file, files, secret } = what;
      const about = { file, files: Object.keys(files) };
      const places = secret ? { secret: await secretPlaces(project, about.files) } : {};
      waiting.push({ id: one.id, waiver: { place, why, ...about, ...places } });
      continue;
    }
    const box = (await gateOf(project, place)).boxes.find(({ id }) => id === what.box);
    if (box) waiting.push({ id: one.id, waiver: { place, why, box } });
  }
  const toSign = pending.flatMap((one) =>
    'signature' in one && !one.signature.early
      ? [{ place: one.signature.place, box: one.signature.box }]
      : [],
  );
  const [toChoose = 0] = pending.flatMap((one) => ('mockups' in one ? [one.mockups.elements] : []));
  const [toAccept = 0] = pending.flatMap((one) =>
    'records' in one && !one.records.early ? [one.records.count] : [],
  );
  const toChange = pending.filter((one) => 'change' in one).length;
  // Made by the app, it is there to be read.
  const [toDeliver] = ((await goesAlone(project.root)) ? [] : pending).flatMap((one) =>
    'delivery' in one ? [one.delivery.isMade ? ('sign' as const) : ('make' as const)] : [],
  );
  const [toSee] = pending.flatMap((one) =>
    'screens' in one && 'batch' in one.screens.place
      ? [{ batch: one.screens.place.batch, images: one.screens.images }]
      : [],
  );
  const isToAgree = pending.some((one) => 'agreement' in one) || (await strangersOf(project)) !== undefined;
  const toKeep = pending.filter((one) => 'rule' in one).length;
  const isHeld = (await untold(project)).length > 0;
  const state = await readState(project);
  const [toStart] = pending.flatMap((one) => ('small' in one ? [one.small] : []));
  const canWant = !toStart && (await canWantIn(project, state));
  const isAlone = await goesAlone(project.root);
  // The app starts them, unless they have stopped them.
  const isToStart =
    leftIn(state) > 0 &&
    'stage' in placeAtWork(state) &&
    !state.next?.length &&
    (!isAlone || state.paused === true);
  // The app closes it by itself.
  const stageToSign = isAlone ? undefined : await stageToSignIn(project, state);
  // The page of the list says when it cannot be read: what waits for them is said all the same.
  const without = await decidedWithout(project).catch(() => []);
  const taken = without.flatMap(({ stage, answer }: Without & { answer?: AnswerTaken }) =>
    answer && stage === state.stage
      ? [{ id: answer.id, question: answer.question, taken: answer.ruling.answer }]
      : [],
  );
  const unsigned = await unsignedIn(project);
  return {
    waiting,
    isHeld,
    toSign,
    toChoose,
    toAccept,
    toChange,
    ...(toDeliver ? { toDeliver } : {}),
    ...(toSee ? { toSee } : {}),
    ...(stageToSign ? { stageToSign } : {}),
    ...(isToStart ? { isToStart } : {}),
    ...(isToAgree ? { isToAgree } : {}),
    ...(toStart ? { toStart } : {}),
    ...(canWant ? { canWant: true as const } : {}),
    ...(toKeep > 0 ? { toKeep } : {}),
    ...(isAlone ? { goesAlone: isAlone } : {}),
    ...(taken.length > 0 ? { taken } : {}),
    ...(without.length > 0 ? { without: without.length } : {}),
    ...(unsigned.length > 0 ? { unsigned } : {}),
  };
}

const refusals: Outcome[] = [
  'changed',
  'damaged',
  'secret',
  'exists',
  'not-at-work',
  'closed',
  'git',
  'no-git',
  'not-committed',
  'outside',
];

/** The box that their signature of the record ticks. */
const isRecord = (box: BoxSeen | undefined): boolean =>
  box?.expects.type === 'signature' &&
  box.expects.of?.length === 1 &&
  box.expects.of.every((one) => one === deliveryFolder);

/** Why the engine did not take what the person gave, when it is for them to do otherwise. Anything else is no fault of theirs. */
function refusalIn(error: unknown): Outcome | undefined {
  const { code } = Object(error) as { code?: unknown };
  // What they had approved is not what is there any more.
  if (code === 'unsigned' || code === 'too-soon') return 'changed';
  return refusals.find((one) => one === code);
}

/** What became of what the person gave, for the interface to say it. */
async function outcomeOf(act: Promise<unknown>): Promise<Outcome> {
  try {
    await act;
    return 'kept';
  } catch (error) {
    const why = refusalIn(error);
    if (why) return why;
    throw error;
  }
}

/** The word of the engine for what failed, and its reason, for the agent to read. */
const reasonOf = (error: unknown): { why: string; message: string } => {
  const { code, message } = Object(error) as { code?: unknown; message?: unknown };
  return { why: typeof code === 'string' ? code : 'unknown', message: String(message ?? error) };
};

/** What could not be done, and is kept: it is done as soon as it can be. */
interface Late {
  act: Acted;
  again: () => Promise<unknown>;
  why: string;
  message: string;
  /** What the project was when it was last tried, and when that was. */
  print: string;
  at: number;
  isTold: boolean;
}

/** How long after it failed the same thing is tried again, when nothing says that the project has changed. */
const patience = 10_000;

/**
 * Types a message in the session of a project: answers, the one of a button, or a change in the starter kit. Says whether
 * the agent took it.
 */
export type Say = (path: string, message: Message, conversation?: Conversation) => boolean;
type Message =
  | Answer[]
  | Exclude<Quick, 'stuck'>
  | { kit: string }
  | { skill: string }
  /** `isAlone`: the app went on by itself, and the person has done nothing. */
  | { goOn: string[]; isAlone?: true }
  | { away: true }
  | { workaround: Standing }
  | { returned: Returned }
  | { notTaken: NotTakenYet }
  | { toWrite: string }
  | { trouble: NotDone }
  | { letter: { name: string; text: string } };

const cardFile = 'docs/showcase.md';

/** How long after it starts to follow a project the app reads it once more. */
const starting = 1_000;

/** The skills that lead the stages, in their order. The agent has no part in the delivery record. */
const leads = ['kickoff', 'planning', 'mockups', 'breakdown', 'batch', '', 'go-live', 'showcase'];

/**
 * The skill that leads what is at work. Between two batches, it is for the person to start the next one, or to say what they
 * want changed.
 */
async function leadOf(project: Project, state: State): Promise<string | undefined> {
  const place = placeAtWork(state);
  if ('batch' in place) return (await gateOf(project, place)).small ? 'small' : leads[stageNow(state)];
  const isOver = state.stage === 7 && state.status === 'signed';
  return isOver || leftIn(state) > 0 || (await isDaily(project, state)) ? undefined : leads[state.stage];
}

/** A look at a gate, that reads its proofs again when it can. */
interface AtRead {
  stop: AbortController;
  hasRead: boolean;
  done: Promise<void>;
}

/** The images of a project, being made or made: what they are from, and whether it failed. */
interface Made {
  left: string;
  hasFailed: boolean;
  done: Promise<void>;
}

/** How long a message that was typed is held to be at work, when the plugin says nothing of it. */
const hearing = 60_000;
/** More pages than that in one report, nobody goes through them. Their images are in memory. */
const mostPages = 10;
/** How long what happens in a project is gathered before it is told. */
const settling = 700;
/** Past it, the next change is told without waiting for the one before to be read. */
const longestGlance = 5_000;

/** What the person can already look at, in a gate that the agent still fills. */
const isEarly = (one: Pending): boolean => Object.values(one).some((about) => Object(about).early === true);

/** The agent is in the middle of a turn, or asks for a permission in it. */
const inTurn: Doing[] = ['working', 'asking'];

/** Longer than an agent takes to begin the turn of a message that was waiting for the end of the one before. */
const untilTaken = 1_000;

/** The projects on screen: their gates, read again each time, and the word that something in them has changed. */
export class Workspaces {
  private readonly agreements: string;
  private readonly packs: PackSources;
  private readonly changed: (path: string) => void;
  /** Whether a project goes on without the person, as long as they have not said otherwise for it. */
  goesAlone = false;
  /** The projects whose agent was heard at work, here or in another terminal: the others are left as they are. */
  private readonly live = new Set<string>();
  /** Where the app could go no further by itself, in each project: it is tried again once something has changed. */
  private readonly stuck = new Map<string, string>();
  /** What the person did, or the app by itself, that could not be done yet: nobody has to do it again. */
  private readonly late = new Map<string, Map<string, Late>>();
  /** The projects whose answers of before were looked for: they were kept when the app was closed. */
  private readonly recalled = new Set<string>();
  private readonly kept = new Map<string, Given[]>();
  /** The sheet that was last looked at, in each project, for what it should not hold. */
  private readonly mended = new Map<string, string>();
  /** The projects where a sentence in the terminal can be an answer. */
  private readonly toSay = new Set<string>();
  /** Whether the person typed these words in the terminal of this project, since something was asked there. */
  hasTyped: (path: string, words: string) => boolean = () => false;
  private readonly watchers = new Map<string, FSWatcher>();
  /** How many times the person has closed each project. */
  private readonly closed = new Map<string, number>();
  /** What that was when the work at hand began: it can end a little after the project is closed. */
  private readonly begun = new AsyncLocalStorage<{ path: string; closed: number }>();
  private readonly typing = new Map<string, Promise<unknown>>();
  /** What the plugin had last said when a message was typed. */
  private readonly typed = new Map<string, Turn | undefined>();
  private readonly unheard = new Map<string, NodeJS.Timeout>();
  /** The projects whose agent was to be led, while it was still starting or while the person wrote to it. */
  private readonly toLead = new Set<string>();
  /** Whose stage began with another model than its own, because something would have been lost. */
  private readonly toSwitch = new Set<string>();
  /** The batches with a screen that could not be taken, that the agent does not know of yet, for the same reason. */
  private readonly notTaken = new Map<string, string>();
  /** The screens that a project had before, while the app takes them, and the ones that the agent knows it could not. */
  private readonly theirs = new Map<string, Promise<void>>();
  private readonly told = new Set<string>();
  /** The workarounds that the agent is to look at, or to remove, and that it was not told of. */
  private readonly toCheck = new Map<string, string[]>();
  /** Tries again what waits for the end of a text of the person. */
  private readonly retries = new Map<string, NodeJS.Timeout>();
  /** What the agent can fill since the person signed or agreed, as long as it was not told. */
  private readonly freed = new Map<string, { boxes: string[]; isAlone: boolean }>();
  /** What the person said on the launch screen that they would have the agent take after. */
  private readonly after = new Map<string, ReadingFor>();
  /** What was tried last for each project: what cannot be drawn is not tried again and again. */
  private readonly made = new Map<string, Made>();
  /** What the interface shows of what the agent drew. */
  readonly images: Images = new Images();
  /** Draws a page of the agent, away from the interface and from the system. */
  draw: (page: Page) => Promise<Uint8Array> = () => Promise.reject(new Error('Nothing draws here'));
  /** Takes a screen of the product, away from the interface and from the system. */
  take: (one: Take) => Promise<Took> = () => Promise.reject(new NotTaken('not-drawn'));
  /** Prints the page of a record that is in this folder. */
  print: (folder: string, page: string) => Promise<Uint8Array> = () =>
    Promise.reject(new Error('Nothing prints here'));
  /** Shows the page of a record that is in this folder, at one of its parts. */
  show: (folder: string, page: string, part?: Part) => Promise<void> = () =>
    Promise.reject(new Error('Nothing shows here'));
  /** The record that the person has opened, for each project, by its mark. Not in the project: anybody could write it there. */
  private readonly opened = new Map<string, string>();
  /** The version of the app: a record says what it was made with. */
  version = '';
  /** What was last taken for each project: it is tried once, until something changes. */
  private readonly taken = new Map<string, { print: string; done: Promise<void> }>();
  /** How far the journal of each project was heard, and what was heard of it that is not told yet. */
  private readonly heard = new Map<string, number>();
  private readonly toTell = new Map<string, Signal[]>();
  /** Tells that something happened in a project. */
  ring: (path: string, signal: Signal) => void = () => {};
  /** Shows the page that the agent asks for. */
  preview: (path: string, address: string) => void = () => {};
  /** The looks at the workarounds that run, and the projects where none could be done: nobody tries again and again. */
  private readonly looks = new Map<string, Promise<Outcome>>();
  private readonly blind = new Set<string>();
  /** What the programs of the person find in their own terminal. */
  environment: () => Promise<NodeJS.ProcessEnv> = async () => process.env;
  /** Known once there are sessions. */
  say: Say = () => false;
  hasAgent: (path: string) => boolean = () => false;
  /** Ends the agent of a project that the person takes off their list. */
  endAgent: (path: string) => Promise<void> = async () => {};
  /** The other projects whose agent is there. */
  others: (path: string) => Other[] = () => [];
  nameOf: (path: string) => string = basename;
  /** What goes from one project to another. It is gone with the app. */
  private readonly mail: Mail[] = [];
  private readonly seenMail = new Set<string>();
  /** For which project the agent was asked to write, and when. */
  private readonly toWrite = new Map<string, { to: string; at: string }>();
  isWriting: (path: string) => boolean = () => false;
  /** Its agent waits for the person to approve what holds it: nothing is typed in it. */
  isHeldBack: (path: string) => boolean = () => false;
  /** Its agent works without the hooks: nothing holds it. */
  unheldBy: (path: string) => void = () => {};
  /** Its agent plays each role itself, whatever the sheet says. */
  isAlone: (path: string) => boolean = () => false;
  /** Whether the person chose something else for a stage than what its agent runs with. */
  isDue: (path: string, stage: number) => boolean = () => false;
  /**
   * Has the agent start again with what the person chose for a stage, and says whether it did. It goes on with its
   * conversation, when something was said in it.
   */
  again: (path: string, stage: number, how: 'resume' | 'new') => Promise<boolean> = async () => false;

  /** The agreements of the person are kept in a file of the app, never in a project. */
  constructor(agreements: string, packs: PackSources, changed: (path: string) => void) {
    this.agreements = agreements;
    this.packs = packs;
    this.changed = changed;
  }

  /** The gate at work, that all that follows a change reads: they share it, and none of them waits for one that does not end. */
  private async glance(path: string): Promise<void> {
    const read = async () => {
      const project = await this.open(path);
      if (!project) return;
      const place = placeAtWork(await readState(project));
      await inSharedReading(project.root, () => gateOf(project, place));
    };
    // What cannot be read is said by the ones that show it.
    await Promise.race([read().catch(() => {}), pause(longestGlance, undefined, { ref: false })]);
  }

  /** Follows the state of a project, that the agent changes from its own process. */
  private follow(path: string): void {
    if (this.watchers.has(path)) return;
    let isTold = false;
    let glance: Promise<void> = Promise.resolve();
    const here = { path, closed: this.closed.get(path) ?? 0 };
    const tell = () =>
      this.begun.run(here, () => {
        isTold = false;
        glance = this.glance(path);
        this.changed(path);
        this.listen(path).catch(console.error);
        this.speak(path);
        this.fetch(path);
      });
    try {
      const at = join(path, '.dummy-proof');
      const root = rootOf(path);
      const watcher = watch(at, { recursive: true, persistent: false }, (event, name) => {
        if (name && isPassing(event, name)) return;
        hasChanged(root);
        // Several files change for one box: they are told once.
        if (isTold) return;
        isTold = true;
        // Told faster than it is read, a slow computer would read it many times at once, and never be done.
        setTimeout(() => glance.then(tell), 100);
      });
      watcher.on('error', () => this.stopFollowing(path));
      this.watchers.set(path, watcher);
      // The system can miss what is written as it starts to look: nothing would say it before the next change.
      setTimeout(() => {
        if (this.watchers.get(path) === watcher) tell();
      }, starting);
      this.begun.run(here, () => {
        // What happened before is no news.
        this.listen(path).catch(console.error);
        // What was asked while the app was closed.
        this.fetch(path);
      });
    } catch {
      // No state yet, or a folder that is gone. It is looked at again when the person comes back to it.
    }
  }

  /** What the app has to say by itself, once the agent reads a message: its turn may be over, or the person be done writing. */
  private speak(path: string): void {
    this.tell(path).catch(console.error);
    this.wake(path).catch(console.error);
    this.callAway(path).catch(console.error);
    this.deliver(path).catch(console.error);
    if (this.toLead.has(path)) this.leadIfDue(path).catch(console.error);
    else if (this.toSwitch.has(path)) this.switch(path).catch(console.error);
    const batch = this.notTaken.get(path);
    if (batch !== undefined) this.tellOfFailure(path, batch).catch(console.error);
    this.tellOfTrouble(path).catch(console.error);
    this.tellOfTheirs(path).catch(console.error);
    if (this.toCheck.get(path)?.length) this.askToCheck(path).catch(console.error);
  }

  /** What the app does by itself: the images that are missing, and the batches that follow each other. */
  private fetch(path: string): void {
    this.putRight(path)
      .catch(console.error)
      .then(() => this.tryAgain(path))
      .catch(console.error)
      .then(() => this.readAgain(path))
      .then(() => this.goOn(path))
      .then(() => this.settleOnline(path))
      .then(() => this.goAlone(path))
      .catch(console.error);
    this.makeImages(path).catch(console.error);
    this.takeLeft(path).catch(console.error);
    this.takeTheirs(path).catch(console.error);
    this.lookIfDue(path).catch(console.error);
    this.hearSaid(path).catch(console.error);
    this.open(path)
      .then((project) => project && forgetLaunch(project))
      .catch(console.error);
  }

  /** The sheet said it before the go-live, or somebody wrote it there since. */
  private async settleOnline(path: string): Promise<void> {
    const project = await this.open(path);
    if (project && isSigning()) await settleOnline(project, this.packs);
  }

  /** How they want to be told when they are away, in each project. */
  phones?: Phones;
  /** The one of the app: what is told there is in it. */
  language: () => Language = () => 'en';
  /** Whether something waited for them at the last look, in the projects that they are away from. */
  private readonly waited = new Map<string, boolean>();
  /** The projects whose last notification did not leave. */
  private readonly unsent = new Set<string>();
  /** Where they said that their own rules are. */
  ownRules?: OwnRules;

  /** The pages that the person took in each project, and that are in no report yet. */
  private readonly pages = new Map<string, { page: Pictured; seen: PageTaken }[]>();

  /** Several things happen at once, like the end of a turn and the one of a batch: the one that says the most is told. */
  private listen(path: string): Promise<void> {
    return this.inOrder(`${path}\0heard`, async () => {
      const project = await openProject(path, { agreements: this.agreements }).catch(() => undefined);
      if (!project) return;
      const from = this.heard.get(path);
      const { told, until } = await signalsSince(project, from);
      // Closed meanwhile: nobody is at work there for the app.
      if (!this.watchers.has(path)) return;
      this.heard.set(path, until);
      // The agent asks for a page: the last one is enough.
      const address = from === undefined ? undefined : await previewSince(project, from);
      if (address !== undefined) this.preview(path, address);
      if (from !== undefined && (await unheldSince(project, from))) this.unheldBy(path);
      if (told.length === 0) return;
      // What happened before the app was there says nothing of who is at work now.
      if (from !== undefined) this.live.add(path);
      const waiting = this.toTell.get(path);
      if (waiting) {
        waiting.push(...told);
        return;
      }
      this.toTell.set(path, told);
      setTimeout(() => {
        const all = this.toTell.get(path) ?? [];
        this.toTell.delete(path);
        const most = signals.find((one) => all.includes(one));
        if (most) this.tellOf(path, project, most).catch(console.error);
      }, settling);
    });
  }

  /** The end of a turn says that the person can come back, and more when something waits for them: a gate, a signature. */
  private async tellOf(path: string, project: Project, signal: Signal): Promise<void> {
    const isAlone = await goesAlone(project.root);
    const pending = await pendingOf(project);
    const theirs = await Promise.all(
      pending.map(async (one) => 'question' in one && (await isLeftToThem(project, one.question))),
    );
    const stops = (one: Pending, i: number) =>
      isAlone ? 'agreement' in one || 'waiver' in one || theirs[i] : !isEarly(one);
    const isTheirs = signal === 'turn' && pending.some(stops);
    // They may have closed it meanwhile.
    if (this.watchers.has(path)) this.ring(path, isTheirs ? 'waits' : signal);
  }

  /** The ones that a pack of the project has, and the ones its sheet names. */
  async gates(path: string): Promise<GateSeen[]> {
    const project = await this.open(path);
    return project ? gatesOf(project, this.packs) : [];
  }

  /** The person closes the project. */
  leave(path: string): void {
    this.closed.set(path, (this.closed.get(path) ?? 0) + 1);
    this.stopFollowing(path);
  }

  private stopFollowing(path: string): void {
    this.atRead.get(path)?.stop.abort();
    this.wasRead.delete(path);
    this.heard.delete(path);
    this.live.delete(path);
    this.stuck.delete(path);
    this.freed.delete(path);
    this.toLead.delete(path);
    this.toSwitch.delete(path);
    this.waited.delete(path);
    this.unsent.delete(path);
    this.notTaken.delete(path);
    clearTimeout(this.unheard.get(path));
    clearTimeout(this.retries.get(path));
    this.retries.delete(path);
    this.watchers.get(path)?.close();
    this.watchers.delete(path);
  }

  /** The gate at work, or the one of a stage. */
  async checklist(path: string, stage?: number): Promise<Checklist | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const state = await readState(project);
    const now = placeAtWork(state);
    const place = stage === undefined || stage === state.stage ? now : { stage };
    const gate = await inSharedReading(project.root, () => gateOf(project, place));
    const isBeingRead = place === now && this.isToRead(path, gate, state);
    const batch = 'batch' in place ? place.batch : undefined;
    const position = state.batches.findIndex(({ id }) => id === batch) + 1;
    return {
      ...gate,
      place,
      stage: 'stage' in place ? place.stage : state.stage,
      isAtWork: place === now,
      ...(isBeingRead ? { beingRead: (await this.isToWait(path, project)) ? 'later' : 'now' } : {}),
      ...((await goesAlone(project.root)) ? { goesAlone: true } : {}),
      ...('stage' in place && (await isDaily(project, state)) ? { isDaily: true } : {}),
      status: state.status,
      batchesLeft: 'stage' in place && place === now ? leftIn(state) : 0,
      ...(batch
        ? {
            batch: {
              id: batch,
              position,
              count: state.batches.length,
              work: await this.workIn(path, project),
            },
          }
        : {}),
    };
  }

  async output(path: string, place: Place, box: string): Promise<string | undefined> {
    const project = await this.open(path);
    return project && outputOf(project, place, box);
  }

  async logs(path: string, open?: string): Promise<Logs | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const all = await logsOf(project, { hasAgent: this.hasAgent(path) });
    // Only one of the list is read, whatever the name says.
    const one = all.find(({ id }) => id === open);
    const text = one && (await logText(project, one));
    return { all, ...(text === undefined ? {} : { text }) };
  }

  async files(path: string, since?: string, open?: string): Promise<FilesSeen | undefined> {
    const project = await this.open(path);
    return project && filesOf(project, since, open);
  }

  async file(path: string, name: string, since?: string, isShown = false): Promise<FileOpened | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const how = { isShown, ...(since === undefined ? {} : { since }) };
    const { images, ...seen } = await fileSeen(project, name, how);
    if (!images) return seen;
    // Another address once it is another image: the one of before is not shown in its place.
    const about = [path, name, since ?? '', seen.base ?? '', seen.stamp ?? ''];
    const addressOf = (side: 'before' | 'now') =>
      images[side]
        ? {
            [side]: this.images.add(
              [...about, side],
              async () => (await imageSeen(project, name, side, since))?.bytes,
            ),
          }
        : {};
    return { ...seen, images: { ...addressOf('before'), ...addressOf('now') } };
  }

  async filesChanged(path: string): Promise<number> {
    const project = await this.open(path);
    return project ? countChanged(project) : 0;
  }

  async fileAt(path: string, name: string): Promise<string | undefined> {
    const project = await this.open(path);
    return project && whereIs(project, name);
  }

  async findings(path: string, place: Place): Promise<Finding[]> {
    const project = await this.open(path);
    return project && 'batch' in place ? (await findingsOf(project, place.batch)).findings : [];
  }

  /** The open gates that the app has read by itself, each by its mark. */
  private readonly wasRead = new Map<string, string>();
  /** The looks at a gate that are not over. One that has read nothing may have begun before what it waited for. */
  private readonly atRead = new Map<string, AtRead>();

  /**
   * An open gate rests on what the agent had run: the app runs it once more by itself, before it ends a batch, and before
   * the person signs a stage. Never under an agent at work, that changes the files meanwhile. `isSure`: from now on, and not
   * by a reading that has begun already, that can be past a document that changed since.
   */
  private readAgain(path: string, { isSure = false } = {}): Promise<void> {
    const running = this.atRead.get(path);
    if (running)
      return running.done.then(() => {
        const isEnough = running.hasRead || running.stop.signal.aborted;
        return isSure || !isEnough ? this.readAgain(path, { isSure }) : undefined;
      });
    const stop = new AbortController();
    const look: AtRead = { stop, hasRead: false, done: Promise.resolve() };
    const read = async () => {
      const project = await this.open(path);
      if (!project || !isSigning()) return;
      const state = await readState(project);
      const place = placeAtWork(state);
      // One that cannot be read is said by what comes next.
      const look = () => gateOf(project, place);
      const gate = await (isSure ? look() : inSharedReading(project.root, look)).catch(() => undefined);
      if (!gate || !(this.isToRead(path, gate, state) || (isSure && gate.open))) return;
      if (await this.isToWait(path, project)) return;
      look.hasRead = true;
      this.changed(path);
      const options = { env: await this.environment(), signal: stop.signal };
      const lost: string[] = [];
      let now = gate;
      // Another proof written meanwhile is not one that was read. Still another after that waits for the next change.
      for (let turn = 0; turn < 2; turn++) {
        lost.push(...(await proveAgain(project, place, options)));
        if (stop.signal.aborted) return;
        now = await gateOf(project, place);
        if (now.open && !(await isProvenHere(project, place))) continue;
        this.wasRead.set(path, now.print);
        break;
      }
      this.changed(path);
      await this.free(
        path,
        lost.map((id) => ({ id })),
      );
    };
    look.done = read().finally(() => this.atRead.delete(path));
    this.atRead.set(path, look);
    return look.done;
  }

  /** Whether something is left to run, and an agent is at work: it changes the files meanwhile. */
  private async isToWait(path: string, project: Project): Promise<boolean> {
    if (!this.hasAgent(path) || this.doing(path, await turnOf(project)) === 'reading') return false;
    return hasToRun(project, placeAtWork(await readState(project)));
  }

  /** Whether the gate at work is open, and the app has not read it as it is. Once the project is over, none is at work. */
  private isToRead(path: string, { open, print }: Gate, { stage, status }: State): boolean {
    const isOver = stage === 7 && status === 'signed';
    return isSigning() && open && !isOver && this.wasRead.get(path) !== print;
  }

  /** The person signs what they had in front of them, and the project goes on. The last stage ends it. */
  async sign(path: string, print: string): Promise<Signing> {
    let signing: Signing = 'changed';
    const outcome = await this.act(
      path,
      async (project) => {
        const { why, error } = await this.signNow(path, project, print);
        signing = why;
        if (error) throw error;
      },
      { as: 'signature', again: () => this.sign(path, print) },
    );
    return outcome === 'later' ? 'later' : signing;
  }

  /** What became of it, and the reason when nothing was signed: the agent reads it too. */
  private async signNow(
    path: string,
    project: Project,
    print: string,
  ): Promise<{ why: Signing; error?: EngineError }> {
    const changed = (message: string) => ({
      why: 'changed' as const,
      error: new EngineError('changed', message),
    });
    const state = await readState(project);
    const { stage } = state;
    // Read before the signature: a pack that cannot be read would leave the project between two stages.
    let next: Awaited<ReturnType<typeof packsOf>>['stages'][number] | undefined;
    try {
      if (stage < 7) next = (await packsOf(project, this.packs)).stages[stage + 1];
    } catch (error) {
      console.error(error);
      // Its word is one of those that are for the person: they are told that the pack cannot be read.
      return { why: 'no-pack', error: new EngineError('damaged', reasonOf(error).message) };
    }
    const gate = await gateOf(project, { stage });
    const { missing, open } = gate;
    const left = leftIn(state);
    if (left > 0) return changed(`Batches of the stage ${stage} are not done yet: ${left}`);
    if (!open) return changed(`The gate of the stage ${stage} is not open: ${missing.join(', ')}`);
    const isOther = `The gate of the stage ${stage} is not the one that they had in front of them any more`;
    if (gate.print !== print) return changed(isOther);
    if (isSigning()) {
      // The person can be quicker than the app. And a file that was read an hour ago can say something else now: what is
      // only read is read once more, and what ran for this same code does not run again.
      await this.readAgain(path, { isSure: true });
      const now = await gateOf(project, { stage });
      if (now.print !== print || this.isToRead(path, now, state)) return changed(isOther);
    }
    await sign(project, print);
    if (next) await advance(project, next);
    // An agent that reads a message goes on with the next stage. Another one learns of it when its session starts.
    if (next) await this.lead(path);
    return { why: 'signed' };
  }

  /**
   * What came with a project and waits for the person: a pack, and programs to run on this machine. None of it is used
   * until they have read it and agreed.
   */
  async waiting(path: string): Promise<Waiting | undefined> {
    const project = await this.open(path);
    const found = project && (await inSharedReading(project.root, () => waitingIn(project, this.packs)));
    if (!found) return undefined;
    const { pack, commands, launch, print } = found;
    if (!pack) return { commands, print, ...(launch ? { launch: launch.command } : {}) };
    const { name, version, description } = pack;
    return { pack: { name, version, description }, commands, print };
  }

  /** What the system does with the key that signs what the person does. */
  keyIs: KeyState = 'kept';

  /** What says to be of the person in this project, or of the app, and was not done from here. */
  async strangers(path: string): Promise<StrangersSeen | undefined> {
    const project = await this.open(path);
    const found = project && (await strangersOf(project));
    return found && { ...found, keyIs: this.keyIs };
  }

  async answerStrangers(path: string, print: string, isTaken: boolean): Promise<Outcome> {
    const outcome = await this.act(path, (project) => answerStrangers(project, { print, isTaken }));
    if (outcome === 'kept') this.fetch(path);
    return outcome;
  }

  /** Keeps the agreement of the person to what they read. If it is something else since then, nothing is agreed to. */
  async agree(path: string, print: string): Promise<boolean> {
    const project = await this.open(path);
    if (!project) return false;
    const isAgreed = await agree(project, this.packs, print);
    // The ones that the agent asked for: what comes with a project is read before it does anything.
    const left = isAgreed ? await leftForAgent(project) : [];
    await this.free(
      path,
      left.filter(({ last }) => last?.reason === 'not-agreed'),
    );
    // Kept out of the project, their agreement changes nothing in it that would be seen.
    if (isAgreed) this.lookIfDue(path).catch(console.error);
    return isAgreed;
  }

  async where(path: string): Promise<Where | undefined> {
    const project = await this.open(path);
    // The person asks for this instant: a reading that has begun can be of before a commit made in another terminal.
    return project && whereOf(project, { hasAgent: this.hasAgent(path) });
  }

  async asked(path: string): Promise<Asked> {
    const project = await this.open(path);
    if (!project) return { waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 };
    const asked = await inSharedReading(project.root, () => askedIn(project));
    const isLate = [...(this.late.get(path)?.values() ?? [])].some(({ act }) => act !== 'alone');
    const { report, correction } = (await this.defect(path)) ?? {};
    const defect = correction ? 'correction' : report ? 'report' : undefined;
    const closing = await this.closing(path, project);
    return {
      ...asked,
      ...(isLate ? { isLate } : {}),
      ...(defect ? { defect } : {}),
      ...(closing ? { closing } : {}),
    };
  }

  /**
   * How many things wait for the person in a project that is followed: what they can do in the app, a permission that its
   * agent asks for in its terminal, and what holds an agent that they have to approve.
   */
  async countFor(path: string): Promise<number> {
    if (!this.watchers.has(path)) return 0;
    const project = await this.open(path);
    if (!project) return 0;
    const isAsking = this.hasAgent(path) && this.doing(path, await turnOf(project)) === 'asking';
    return countOf(await this.asked(path)) + Number(isAsking) + Number(this.isHeldBack(path));
  }

  /** The proofs of a batch are run once more before it is closed, for as long as its tests: they have nothing to do. */
  private async closing(path: string, project: Project): Promise<Asked['closing']> {
    const place = placeAtWork(await readState(project));
    if (!('batch' in place) || !isSigning()) return undefined;
    const { open, small } = await inSharedReading(project.root, () => gateOf(project, place));
    if (!open) return undefined;
    // One that asks for nothing more closes at the end of the turn too.
    const isAtWork = this.hasAgent(path) && this.doing(path, await turnOf(project)) !== 'reading';
    return { batch: small?.title ?? place.batch, when: isAtWork ? 'later' : 'now' };
  }

  /** Whether the person is away, and the ways that the packs of the project bring to tell them. */
  async away(path: string): Promise<AwaySeen> {
    const sample = { en: awayText('en', 2), fr: awayText('fr', 2) };
    const project = await this.open(path);
    if (!project) return { channels: [], sample };
    // A pack that cannot be read is said where the packs are.
    const { packs } = await packsOf(project, this.packs).catch(() => ({ packs: [] }));
    const channels = Object.entries(channelsIn(packs)).map(([id, { label, command }]) => ({
      id,
      label,
      command,
    }));
    const since = await awaySince(project);
    const chosen = this.phones?.of(path);
    const isThere = channels.some(({ id, command }) => isDeepStrictEqual({ id, command }, chosen));
    return {
      channels,
      sample,
      ...(since ? { since } : {}),
      ...(chosen && isThere ? { channel: chosen.id } : {}),
      ...((chosen && !isThere) || this.phones?.isLost(path) ? { isGone: true } : {}),
      ...(this.unsent.has(path) ? { hasFailed: true } : {}),
    };
  }

  /** They read the whole command of the channel: another one is not the one that they chose. */
  async stepAway(path: string, chosen?: ChannelChosen): Promise<Outcome> {
    const { channels } = await this.away(path);
    if (chosen && !channels.some(({ id, command }) => isDeepStrictEqual({ id, command }, chosen)))
      return 'changed';
    const outcome = await this.inOrder(`${path}\0away`, async () => {
      // What waits for them already is no news.
      this.waited.set(path, isTheirs(await this.asked(path)));
      this.unsent.delete(path);
      return this.act(path, async (project) => {
        this.phones?.choose(path, chosen);
        await stepAway(project);
      });
    });
    if (outcome === 'kept') await this.goOnWithout(path);
    return outcome;
  }

  async comeBack(path: string): Promise<Meanwhile | undefined> {
    const project = await this.open(path);
    this.unsent.delete(path);
    return project && comeBack(project);
  }

  /** The agent had stopped for an answer. While they are away, it goes on with what does not need it. */
  private goOnWithout(path: string): Promise<void> {
    return this.inOrder(path, async () => {
      const project = await this.open(path);
      if (!project || this.doing(path, await turnOf(project)) !== 'reading') return;
      if (await asideOf(project, await readState(project)))
        await this.typeAlone(path, project, { away: true });
    });
  }

  /** Tells the person who is away, once, when something begins to wait for them. */
  private callAway(path: string): Promise<void> {
    return this.inOrder(`${path}\0away`, async () => {
      const project = await this.open(path);
      if (!project || !(await awaySince(project))) {
        this.waited.delete(path);
        return;
      }
      const asked = await this.asked(path);
      const [wasTheirs, isNow] = [this.waited.get(path), isTheirs(asked)];
      this.waited.set(path, isNow);
      if (!isNow || wasTheirs) return;
      const { channel, channels } = await this.away(path);
      const command = channels.find(({ id }) => id === channel)?.command;
      if (!command) return;
      const questions = asked.goesAlone ? 0 : asked.waiting.filter((one) => 'question' in one).length;
      const said = { project: this.nameOf(path), text: awayText(this.language(), questions) };
      const isSent = await tellAway(command, said, await this.environment()).catch(() => false);
      if (isSent) this.unsent.delete(path);
      else this.unsent.add(path);
      this.changed(path);
    });
  }

  /** What a box asks the person to sign. Behind, and once it is signed, they can still read it. */
  async toSign(path: string, place: Place, box: string): Promise<ToSign | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const files = await filesToSign(project, place, box);
    const seen = (await gateOf(project, place)).boxes.find(({ id }) => id === box);
    const isAtWork = isDeepStrictEqual(place, placeAtWork(await readState(project)));
    const signed = seen?.status === 'ticked' ? seen.last?.at : undefined;
    // Read each time: under the same name, they never see another image than the one that is there.
    const images = files.files.flatMap(({ path: file }) =>
      file.endsWith('.png')
        ? [[file, this.images.add([path, file, files.print], () => readImage(project, file))]]
        : [],
    );
    const documents = files.files.filter((one) => one.text !== undefined && /\.md$/i.test(one.path));
    const shown = (await Promise.all(documents.map((one) => imagesShown(project, one.path)))).flat();
    const isToJoin = seen?.expects.type === 'signature' && seen.expects.joined;
    const site = isToJoin ? await siteOf(project) : undefined;
    return {
      ...files,
      isToSign: isAtWork && !signed,
      images: Object.fromEntries(images),
      ...(shown.length > 0 ? { shown: this.addressesOf(path, project, shown) } : {}),
      ...(isToJoin ? { isToJoin } : {}),
      ...(site ? { site } : {}),
      ...(signed ? { signed } : {}),
    };
  }

  joinImage(path: string, place: Place, box: string, image: Buffer): Promise<Outcome> {
    return this.act(path, async (project) => {
      await joinImages(project, place, box, [{ image }]);
    });
  }

  /**
   * Takes the project where it is online, as it takes the screens of a batch, and joins the images to the box. The person
   * read this address on what they pressed: another one, that somebody wrote in the sheet meanwhile, is not opened.
   */
  async takeSite(path: string, place: Place, box: string, address: string): Promise<SiteTaken> {
    const blocked = new Set<string>();
    let failed: SiteTaken['failed'];
    const outcome = await this.act(path, async (project) => {
      if ((await siteOf(project)) !== address)
        throw new EngineError('changed', 'The site has another address');
      const { boxes } = await gateOf(project, place);
      const expects = boxes.find(({ id }) => id === box)?.expects;
      if (expects?.type !== 'signature' || !expects.joined)
        throw new EngineError('unproven', `Nothing is joined to the box ${box}`);
      const { themes } = (await identityOf(project)).values;
      const each: { theme?: Look }[] =
        Array.isArray(themes) && themes.length > 0 ? themes.map((theme: Look) => ({ theme })) : [{}];
      const taken: Joined[] = [];
      try {
        for (const theme of each)
          for (const device of ['desktop', 'phone'] as const) {
            const one: Take = { address, steps: [], origins: [], device, isOnline: true, ...theme };
            const { image, blocked: others } = await this.take(one);
            if (isTooHeavy(image)) throw new NotTaken('too-heavy');
            for (const other of others) blocked.add(other);
            taken.push({ image: Buffer.from(image), as: { device, ...theme } });
          }
      } catch (error) {
        if (!(error instanceof NotTaken)) throw error;
        failed = { why: error.why, about: error.about ?? '' };
        return;
      }
      await joinImages(project, place, box, taken);
    });
    return {
      outcome,
      ...(failed ? { failed } : {}),
      ...(blocked.size > 0 ? { blocked: [...blocked].sort() } : {}),
    };
  }

  removeJoined(path: string, place: Place, box: string, image: string): Promise<Outcome> {
    return this.act(path, (project) => removeJoined(project, place, box, image));
  }

  /** The addresses of the images that a document shows: a new one when the image is another one. */
  private addressesOf(path: string, project: Project, shown: Shown[]): ShowcaseSeen['images'] {
    return shown.map(({ path: name, print }) => ({
      path: name,
      image: this.images.add([path, name, print], () => readImage(project, name)),
    }));
  }

  /** The card of the project, and the box that has them read it. */
  async showcase(path: string): Promise<ShowcaseSeen | undefined> {
    const project = await this.open(path);
    const card = project && (await showcaseOf(project));
    if (!project || !card) return undefined;
    const { images, ...said } = card;
    const place: Place = { stage: 7 };
    const { stage } = await readState(project);
    const boxes = stage === 7 ? (await gateOf(project, place)).boxes : [];
    const box = boxes.find(({ expects }) => expects.type === 'signature' && expects.of?.includes(cardFile));
    const badges = await badgesOf(project, this.packs);
    return {
      ...said,
      images: this.addressesOf(path, project, images),
      ...(box ? { box: { place, box: box.id, isToSign: box.status === 'empty' } } : {}),
      ...(badges ? { badges } : {}),
    };
  }

  writeBadges(path: string, print: string): Promise<Outcome> {
    return this.act(path, (project) => writeBadges(project, this.packs, print));
  }

  /** What goes in the delivery record, and whether the one that was made is still the one of the project. */
  async delivery(path: string): Promise<DeliverySeen | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const made = await madeOf(project);
    const by = made ?? { at: new Date().toISOString(), product: '', packs: [], brief: true };
    const all = await deliveryOf(project, { ...by, brief: true });
    const place: Place = { stage: 5 };
    const isAtWork = isDeepStrictEqual(place, placeAtWork(await readState(project)));
    const found = await deliveredIn(project);
    const reason = 'reason' in found ? found.reason : undefined;
    const stateOf = (): DeliverySeen['state'] => {
      if (reason === 'no-delivery') return 'none';
      if (reason === 'delivery-changed') return 'changed';
      // Behind, the project has moved on: the record is the one of its day.
      return isAtWork && reason ? 'old' : 'ready';
    };
    const boxes = isAtWork || made ? (await gateOf(project, place)).boxes : [];
    const box = boxes.find(isRecord);
    const signed = box?.status === 'ticked' ? box.last?.at : undefined;
    const print = box && made ? (await filesToSign(project, place, box.id)).print : undefined;
    return {
      ...(all.specs.signed.at(-1) ? { signed: all.specs.signed.at(-1)?.at ?? '' } : {}),
      records: all.records.length,
      changes: all.changes.length,
      batches: {
        done: all.batches.filter(({ status }) => status === 'done').length,
        count: all.batches.filter(({ status }) => status !== 'dropped').length,
      },
      screens: all.batches.flatMap(({ screens }) => screens).length,
      visuals: all.visuals.length,
      waivers: all.waivers.length,
      workarounds: all.workarounds.length,
      hasBrief: (all.history ?? '').trim() !== '',
      state: stateOf(),
      isAtWork,
      left: 'files' in found ? found.files : [],
      ...(made
        ? {
            made: {
              at: made.at,
              brief: made.brief,
              ...(made.commit ? { commit: made.commit } : {}),
              ...(made.key ? { key: made.key } : {}),
            },
          }
        : {}),
      ...(box && print !== undefined
        ? {
            sign: {
              place,
              box: box.id,
              print,
              isOpened: this.opened.get(path) === print,
              ...(signed ? { signed } : {}),
            },
          }
        : {}),
    };
  }

  /** Makes the record, for the person who asks for it. */
  makeDelivery(path: string, brief: boolean): Promise<Delivering> {
    return this.inOrder(path, () => this.recordOf(path, brief));
  }

  /**
   * Makes the record from the page of the engine, that the app prints. Nothing of it goes through the agent. In its turn:
   * its folder is emptied first, and nothing else that the app does may read it, or make it, before all of it is there.
   */
  private async recordOf(path: string, brief: boolean): Promise<Delivering> {
    let leak: Leak | undefined;
    const outcome = await this.act(path, async (project) => {
      const { packs } = await packsOf(project, this.packs);
      const by = {
        product: this.version,
        packs: packs.map(({ name, version }) => ({ name, version })),
        brief,
      };
      leak = await makeDelivery(project, by, (page) => this.print(join(project.root, deliveryFolder), page));
    });
    return leak ?? outcome;
  }

  /** Opens the record for the person. They can sign this one from then on, and not another. */
  async showDelivery(path: string, part?: Part): Promise<void> {
    const record = await this.record(path);
    const print = (await this.delivery(path))?.sign?.print;
    if (!record) return;
    await this.show(record.folder, record.page, part);
    if (print === undefined) return;
    this.opened.set(path, print);
    this.changed(path);
  }

  /** The folder of the record that is made, and its files. */
  async record(path: string): Promise<{ folder: string; page: string; pdf: string } | undefined> {
    const project = await this.open(path);
    if (!project || !(await madeOf(project))) return undefined;
    const folder = await pathInside(project, deliveryFolder);
    return { folder, page: join(folder, deliveryFiles.page), pdf: join(folder, deliveryFiles.pdf) };
  }

  /** A mockup in each theme, that is drawn when somebody looks at it. */
  private drawn(path: string, project: Project, proposal: Proposal, themes: Look[]): Drawn['images'] {
    const { id, print } = proposal;
    const images = themes.map((theme) => {
      const make = async () => {
        const page = await pageOf(project, proposal, theme);
        return page && this.drawOnce(page);
      };
      return [theme, this.images.add([path, id, theme, print], make)];
    });
    return Object.fromEntries(images);
  }

  /** What the agent drew, as images: its pages stay out of the interface. */
  async mockups(path: string): Promise<ToChoose | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const { elements, themes } = await mockupsOf(project);
    return {
      themes,
      isAtWork: (await readState(project)).stage === 2,
      elements: elements.map((element) => ({
        ...element,
        proposals: element.proposals.map((proposal) => {
          const { id, title, print, width, height } = proposal;
          const images = this.drawn(path, project, proposal, themes);
          const isThere = proposal.there === undefined ? {} : { isThere: true as const };
          const isTheirs = proposal.isTheirs ? { isTheirs: true as const } : {};
          return { id, title, print, width, height, images, ...isThere, ...isTheirs };
        }),
      })),
    };
  }

  /** What the batch at work shows: the images that the app took, by names that mean nothing out of here. */
  async screens(path: string): Promise<ToSee | undefined> {
    const project = await this.open(path);
    const place = project && placeAtWork(await readState(project));
    if (!project || !place || !('batch' in place)) return undefined;
    const look = await lookOf(project, place.batch);
    const taken = 'taken' in look ? look.taken : { images: [], blocked: [] };
    const all = 'screens' in look ? look.screens : [];
    const remarks = 'remarks' in look ? look.remarks : {};
    const dropped = 'dropped' in look ? look.dropped : [];
    const failed = 'failed' in look ? look.failed : undefined;
    const pinned = await pointsOf(project, place.batch);
    const { elements, themes } = await mockupsOf(project);
    const keptFor = (screen: string) =>
      elements
        .filter(({ id }) => id === screen)
        .flatMap(({ proposals, kept }) => proposals.filter(({ id }) => kept.includes(id)))
        .map((one) => {
          const { title, width, height } = one;
          return { title, width, height, images: this.drawn(path, project, one, themes) };
        });
    return {
      batch: place.batch,
      state: look.state,
      themes: (['light', 'dark'] as const).filter((one) => taken.images.some(({ theme }) => theme === one)),
      print: printOfShots(taken.images, dropped),
      dropped: dropped.map(({ id, name }) => {
        const said = remarks[id];
        return { id, name, ...(said ? { remark: said } : {}) };
      }),
      blocked: taken.blocked,
      screens: all.map(({ id, name }) => {
        const said = remarks[id];
        const shots = taken.images
          .filter(({ screen }) => screen === id)
          .map(({ path: file, device, theme, height, print }) => ({
            device,
            ...(theme ? { theme } : {}),
            width: widths[device],
            height,
            image: this.images.add([path, file, print], () => readImage(project, file)),
          }));
        const points = pinned
          .filter(({ screen }) => slugOf(screen) === id)
          .map(({ id, text }) => ({ id, text }));
        const mockups = keptFor(id);
        return {
          id,
          name,
          shots,
          ...(mockups.length > 0 ? { mockups } : {}),
          ...(said ? { remark: said } : {}),
          ...(points.length > 0 ? { points } : {}),
        };
      }),
      ...(failed
        ? {
            failed: {
              name: all.find(({ id }) => id === failed.screen)?.name ?? failed.screen,
              why: failed.why,
              about: failed.about ?? '',
            },
          }
        : {}),
    };
  }

  async lookAt(path: string, print: string, remarks: { screen: string; text: string }[]): Promise<Outcome> {
    const outcome = await this.act(path, (project) => lookAt(project, print, remarks), {
      as: 'screens',
      again: () => this.lookAt(path, print, remarks),
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  /** Keeps a page that the person took, for them to pin what is wrong on it. */
  keepPage(path: string, page: Pictured): PageTaken[] {
    const shots = page.shots.map(({ image, ...shot }) => ({
      ...shot,
      image: this.images.add([path, 'page', randomUUID()], async () => image),
    }));
    const one = { page, seen: { name: page.name, address: page.address, shots } };
    const pages = [...(this.pages.get(path) ?? []), one].slice(0, mostPages);
    this.pages.set(path, pages);
    return pages.map(({ seen }) => seen);
  }

  dropPages(path: string): void {
    this.pages.delete(path);
  }

  /** Writes the report of what they pinned, and tells the agent. The pages are not needed after that. */
  async sendCorrections(path: string, pins: Pin[]): Promise<Outcome> {
    const pages = this.pages.get(path)?.map(({ page }) => page) ?? [];
    const outcome = await this.act(path, async (project) => {
      await writeCorrections(project, pages, pins);
    });
    if (outcome !== 'kept') return outcome;
    this.pages.delete(path);
    await this.tell(path);
    return outcome;
  }

  /** What they pinned and sent, the last one first, and where each batch is. */
  async reports(path: string): Promise<ReportSeen[]> {
    const project = await this.open(path);
    if (!project) return [];
    const [{ batches }, reports] = [await readState(project), await reportsOf(project)];
    const stateOf = ({ batch, points }: Report): ReportSeen['state'] => {
      const status = batches.find(({ id }) => id === batch)?.status;
      if (status === 'done') return 'done';
      if (status === 'dropped' || points.every(({ isOut }) => isOut)) return 'over';
      if (status === undefined) return 'unplanned';
      return status === 'todo' ? 'planned' : 'at-work';
    };
    return reports.toReversed().map((report) => ({
      path: report.path,
      batch: report.batch,
      at: report.at,
      state: stateOf(report),
      points: report.points.map(({ id, screen, device, at, size, text, image, outAt }) => ({
        ...{ id, screen, device, at, size, text },
        image: this.images.add([path, image], () => readImage(project, image)),
        ...(outAt === undefined ? {} : { outAt }),
      })),
    }));
  }

  /** What they pinned by mistake is not to be corrected any more. */
  async takeOut(path: string, batch: string, ids: string[]): Promise<Outcome> {
    const outcome = await this.act(path, (project) => takeOut(project, batch, ids));
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  /** The document of the rules of all their projects, when it is still there. */
  private async ownRulesNow(): Promise<string | undefined> {
    const named = this.ownRules?.get().path;
    return named === undefined ? undefined : checkRulesFile(named).catch(() => undefined);
  }

  /** Kept by the name that they chose: a link in the folder of an agent can lead somewhere else tomorrow. */
  async nameRules(chosen: string): Promise<Outcome> {
    return outcomeOf(checkRulesFile(chosen).then(() => this.ownRules?.set({ path: chosen })));
  }

  async keeping(path: string): Promise<Keeping | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const own = await this.ownRulesNow();
    const isMissing = (error: unknown) => {
      if (error instanceof EngineError && error.code === 'unknown') return 'lost' as const;
      throw error;
    };
    const read = await ruleToRead(project, own).catch(isMissing);
    const where = {
      project: projectRules,
      ...(own ? { own: await rulesFileName(own) } : {}),
      ...(this.ownRules?.isStrange ? { isStrange: true as const } : {}),
    };
    if (read === 'lost') return { ...where, isLost: true };
    if (!read) return where;
    const { remark, rule, box, file, before, after, line, print } = read;
    const its = { rule, file, after, line, print, text: remark.text, scope: remark.scope };
    return {
      ...where,
      rule: { ...its, ...(box ? { box } : {}), ...(before === undefined ? {} : { before }) },
    };
  }

  async remember(path: string, remark: RemarkGiven): Promise<Outcome> {
    // Nobody would know where to write it.
    if (remark.scope === 'all' && !(await this.ownRulesNow())) return 'changed';
    const outcome = await this.act(path, (project) => keepRemark(project, remark), {
      as: 'rule',
      again: () => this.remember(path, remark),
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  async answerRule(
    path: string,
    answer: { print: string; isKept: boolean; hasBox: boolean },
  ): Promise<RuleAnswered> {
    const own = await this.ownRulesNow();
    let said: { file: string; line: number } | undefined;
    const outcome = await this.act(path, async (project) => {
      const [asked] = await rulesProposed(project);
      // Their document was moved since they read it.
      if (asked?.remark.scope === 'all' && own === undefined)
        throw new EngineError('changed', 'Their document is gone');
      said = await answerRule(project, this.packs, answer, own);
    });
    if (outcome === 'kept') await this.tell(path);
    return { outcome, ...(outcome === 'kept' ? said : {}) };
  }

  /** Tries again for the person, who may have started the product meanwhile. */
  async takeScreens(path: string): Promise<Outcome> {
    const outcome = await this.act(path, wantScreens);
    if (outcome === 'kept') await this.takeLeft(path);
    return outcome;
  }

  /** The screens of a batch that is reviewed: taken by the app, as soon as they are missing. */
  private async takeLeft(path: string): Promise<void> {
    const project = await this.open(path);
    const left = project && (await screensLeft(project));
    if (!project || !left) return;
    const last = this.taken.get(path);
    if (last?.print === left.print) return last.done;
    const done = takeScreens(project, (one) => this.take(one))
      .then(() => this.tellOfFailure(path, left.batch))
      .then(() => this.haveRead(path))
      .catch(console.error);
    this.taken.set(path, { print: left.print, done });
    return done;
  }

  /** Nobody looks at them for the agent, in a project that goes on alone: it had stopped for them, and reads them itself. */
  private async haveRead(path: string): Promise<void> {
    const project = await this.open(path);
    if (!project || !(await goesAlone(project.root))) return;
    const left = await leftForAgent(project);
    await this.free(
      path,
      left.filter(({ last }) => last?.reason === 'not-seen-yet'),
      true,
    );
  }

  /** The screens that a project had before it was taken on: the app takes the ones that the agent named. */
  private takeTheirs(path: string): Promise<void> {
    const running = this.theirs.get(path);
    if (running) return running;
    const done = (async () => {
      const project = await this.open(path);
      if (!project || (await thereLeft(project)).every(({ failed }) => failed)) return;
      await takeThere(project, (one) => this.take(one));
    })().finally(() => this.theirs.delete(path));
    this.theirs.set(path, done);
    return done;
  }

  /** One of these could not be taken: the agent is told, once, and names it again when it is put right. */
  private async tellOfTheirs(path: string): Promise<void> {
    const project = await this.open(path);
    if (!project) return;
    const isNew = ({ at, failed }: There) => failed !== undefined && !this.told.has(`${path} ${at}`);
    if (!(await thereLeft(project)).some(isNew)) return;
    await this.inOrder(path, async () => {
      const one = (await thereLeft(project)).find(isNew);
      if (!one?.failed) return;
      const { elements } = await mockupsOf(project);
      const name = elements.find(({ id }) => id === one.element)?.name ?? one.element;
      const { why, about = '' } = one.failed;
      if (await this.typeAlone(path, project, { notTaken: { name, why, about, isTheirs: true } }))
        this.told.add(`${path} ${one.at}`);
    });
  }

  /**
   * The agent had stopped for the app to take the screens, and one of them could not be: it starts the product, or corrects
   * it. In the middle of a turn, it is told when it stops.
   */
  private tellOfFailure(path: string, batch: string): Promise<void> {
    return this.inOrder(path, async () => {
      this.notTaken.delete(path);
      const project = await this.open(path);
      const look = project && (await lookOf(project, batch));
      if (!project || look?.state !== 'to-take' || !look.failed) return;
      const { screen, why, about } = look.failed;
      const name = look.screens.find(({ id }) => id === screen)?.name ?? screen;
      const message = { notTaken: { name, why, about: about ?? '' } };
      await this.typeAlone(path, project, message, () => this.notTaken.set(path, batch));
    });
  }

  /** What stands in the project until something else follows, or the line that somebody wrote in the register by hand. */
  async workarounds(path: string): Promise<Standing[] | { line: number } | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    return standingOf(project).catch((error: unknown) => {
      if (error instanceof EngineError && error.line) return { line: error.line };
      throw error;
    });
  }

  /**
   * Looks whether what each workaround waits for has come. One look at a time: the same servers are asked. It is over once
   * what it found is written: who asks from then on has another one.
   */
  async lookUp(path: string): Promise<Outcome> {
    const running = this.looks.get(path);
    if (running) return running;
    const look = this.freeing(path, () =>
      this.act(path, async (project) => {
        const { packs } = await packsOf(project, this.packs);
        await lookUp(project, lookupsIn(packs), { env: await this.environment() });
        this.blind.delete(path);
      }).finally(() => this.looks.delete(path)),
    );
    this.looks.set(path, look);
    try {
      return await look;
    } finally {
      if (this.looks.get(path) === look) this.looks.delete(path);
    }
  }

  /** When a batch starts and before the project goes online: nobody has to think of it. What cannot be done is tried once. */
  private async lookIfDue(path: string): Promise<void> {
    if (this.looks.has(path) || this.blind.has(path)) return;
    const project = await this.open(path);
    if (!project) return;
    if (!(await inSharedReading(project.root, () => isLookDue(project)).catch(() => false))) return;
    await this.lookUp(path).catch((error: unknown) => {
      this.blind.add(path);
      throw error;
    });
  }

  /** Marks a workaround, then asks the agent. Without one, the next one finds the mark when it starts. */
  async checkWorkaround(path: string, id: string, isToCheck: boolean): Promise<Outcome> {
    const outcome = await this.act(path, async (project) => {
      await markWorkaround(project, id, isToCheck);
    });
    if (outcome !== 'kept') return outcome;
    const others = (this.toCheck.get(path) ?? []).filter((one) => one !== id);
    this.toCheck.set(path, isToCheck ? [...others, id] : others);
    await this.askToCheck(path);
    return outcome;
  }

  /** One message for each workaround. In the middle of a turn, the agent is asked when it stops. */
  private askToCheck(path: string): Promise<void> {
    return this.inOrder(path, async () => {
      const [id, ...others] = this.toCheck.get(path) ?? [];
      const project = id === undefined ? undefined : await this.open(path);
      if (!project) return;
      const one = (await standingOf(project).catch(() => [])).find((each) => each.id === id);
      const isAsked =
        one?.status !== 'to-check' || (await this.typeAlone(path, project, { workaround: one }));
      if (isAsked || !this.hasAgent(path)) this.toCheck.set(path, others);
    });
  }

  /** The decision records, and the order of the batches of the ones that are ticked. */
  async records(path: string, picked: string[]): Promise<Board | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const records = await recordsOf(project);
    // One change that they asked for has a sheet, and no record.
    const batches = (await breakdownOf(project)).filter(({ isSmall }) => !isSmall);
    const some = batches.filter(({ record }) => picked.includes(record)).map(({ id }) => id);
    const state = await readState(project);
    const place = placeAtWork(state);
    const working = 'batch' in place ? { working: place.batch } : {};
    const again = batches.filter(({ status }) => status === 'reopened').map(({ id }) => id);
    return {
      records,
      batches: batches.map(({ id }) => id),
      range: rangeOf(batches, some),
      isAtWork: state.stage === 3,
      changes: (await amendmentsOf(project)).map(({ batches: _, ...one }) => one),
      ...(state.stage === 4
        ? { course: { ...working, next: state.next ?? [], again, returns: await returnsOf(project) } }
        : {}),
    };
  }

  /**
   * The person starts batches. The agent that reads a message is told, and another one learns of it when it starts. In the
   * middle of a turn, they start at its end, like the ones that follow each other.
   */
  async runBatches(path: string, batches: string[]): Promise<Outcome> {
    let isHeld = false;
    const outcome = await this.act(path, async (project) => {
      const isBusy = inTurn.includes(this.doing(path, await turnOf(project)));
      // Told once the batch is there, what they answered would be read as a part of it.
      isHeld = this.hasAgent(path) && (isBusy || (await untold(project)).length > 0);
      await runBatches(project, batches, (await packsOf(project, this.packs)).batch, isHeld);
    });
    // Held, the agent is led when the batch starts.
    if (outcome === 'kept' && !isHeld) await this.lead(path);
    return outcome;
  }

  stopAfter(path: string): Promise<Outcome> {
    return this.act(path, stopAfter, { as: 'batches', again: () => this.stopAfter(path) });
  }

  /** In order with the messages: nothing is typed to the agent while its files go back. */
  returnTo(path: string, batch: string, undone: string[]): Promise<Outcome> {
    return this.inOrder(path, async () => {
      const project = await this.open(path);
      if (!project) return 'changed';
      if (this.hasAgent(path) && this.doing(path, await turnOf(project)) !== 'reading') return 'agent';
      const outcome = await outcomeOf(returnTo(project, batch, undone));
      if (outcome === 'kept') await this.type(path, project, { returned: { batch, undone } });
      return outcome;
    });
  }

  /** Whether nothing would be lost with the session of the agent: it reads a message, and nothing goes on beside it. */
  async isFree(path: string): Promise<boolean> {
    const project = await this.open(path).catch(() => undefined);
    if (!project || !this.hasAgent(path)) return false;
    return this.doing(path, await turnOf(project)) === 'reading' && (await besideOf(project)) === 0;
  }

  /** Starts the session again when it is free, and says whether it was. Nothing is typed in it meanwhile. */
  startAgain(path: string, act: (how: 'resume' | 'new') => Promise<void>): Promise<boolean> {
    return this.inOrder(path, async () => {
      const project = (await this.isFree(path)) ? await this.open(path) : undefined;
      if (project) await act((await hasTalked(project)) ? 'resume' : 'new');
      return project !== undefined;
    });
  }

  /** How the agent goes on once it is started again: a conversation where nothing was said has nothing to go on with. */
  async howAgain(path: string): Promise<'resume' | 'new'> {
    const project = await this.open(path).catch(() => undefined);
    return project && (await hasTalked(project)) ? 'resume' : 'new';
  }

  async work(path: string): Promise<Work> {
    const project = await this.open(path).catch(() => undefined);
    return project ? this.workIn(path, project) : 'sub-agents';
  }

  private async workIn(path: string, project: Project): Promise<Work> {
    return this.isAlone(path) ? 'in-series' : workOf(project);
  }

  /**
   * Has the agent do what is at work, when it reads a message. One that is still starting is told once it has. In the middle
   * of a turn, the end of it is refused for what is at work then. When the person chose another model for the stage, it
   * starts again with it first.
   */
  private lead(path: string): Promise<void> {
    this.toLead.add(path);
    return this.leadIfDue(path);
  }

  /**
   * It stays due until it is told: a change that is seen while the state is read asks for it again, and would find nothing
   * otherwise. Once it was told, what was asked meanwhile has nothing left to do.
   */
  private leadIfDue(path: string): Promise<void> {
    return this.inOrder(path, async () => {
      if (!this.toLead.has(path)) return;
      this.toSwitch.delete(path);
      const project = await this.open(path);
      const state = project && (await readState(project));
      if (!project || !state) {
        this.toLead.delete(path);
        return;
      }
      const skill = await leadOf(project, state);
      // It starts, or ends the turn of what was before: it is led once it reads a message.
      const isReading = !this.isHeldBack(path) && this.doing(path, await turnOf(project)) === 'reading';
      if (this.hasAgent(path) && !isReading) return;
      const isLater = await this.isStartedAgain(path, project, stageNow(state));
      this.toLead.delete(path);
      // The one that starts again forgets what was due to the one before.
      if (isLater) this.toLead.add(path);
      else if (skill) await this.typeAlone(path, project, { skill }, () => this.toLead.add(path));
    });
  }

  /** The agent does not lead the stage once more: it goes on with it, once nothing would be lost with its session. */
  private switch(path: string): Promise<void> {
    return this.inOrder(path, async () => {
      const project = (await this.isFree(path)) ? await this.open(path) : undefined;
      if (!project || !this.toSwitch.delete(path)) return;
      await this.isStartedAgain(path, project, stageNow(await readState(project)));
    });
  }

  /**
   * Whether it is not to be led now: it starts again, or is in another turn. Never while the person writes, nor when
   * something goes on beside the agent: it would be lost. It is due, then.
   */
  private async isStartedAgain(path: string, project: Project, stage: number): Promise<boolean> {
    if (!this.hasAgent(path) || !this.isDue(path, stage)) return false;
    // What the person typed during a turn is taken by the agent just after its end.
    await new Promise((later) => setTimeout(later, untilTaken));
    const isTaken = this.doing(path, await turnOf(project)) !== 'reading';
    if (isTaken || this.isWriting(path) || (await besideOf(project)) > 0) {
      this.toSwitch.add(path);
      return isTaken;
    }
    try {
      return await this.again(path, stage, (await hasTalked(project)) ? 'resume' : 'new');
    } catch (error) {
      // It goes on with what it has: the stage is led all the same.
      console.error(error);
      return false;
    }
  }

  /**
   * Ends the batch whose gate is open, and starts the next one of the range. The agent has finished its turn: a batch
   * does not start under it.
   */
  private async goOn(path: string): Promise<void> {
    const isOn = await this.inOrder(path, async () => {
      const project = await this.open(path);
      if (!project || !isToGoOn(await readState(project))) return false;
      if (this.hasAgent(path) && this.doing(path, await turnOf(project)) !== 'reading') return false;
      const { finished, started } = await goOn(
        project,
        async () => (await packsOf(project, this.packs)).batch,
      );
      return Boolean(finished || started);
    });
    if (isOn) await this.lead(path);
  }

  /**
   * In a project that does not wait for the person: what the agent asked and nobody answered goes as it recommends, a stage
   * that is all proven is closed without a signature, and the batches start. Never under an agent at work, nor in a project
   * where none was heard: opening one changes nothing in it.
   */
  private async goAlone(path: string): Promise<void> {
    const next = await this.inOrder(path, async () => {
      const project = await this.open(path);
      if (!project || !isSigning() || !(await goesAlone(project.root))) return undefined;
      if (this.hasAgent(path) ? this.isHeldBack(path) : !this.live.has(path)) return undefined;
      const turn = await turnOf(project);
      if (
        this.hasAgent(path) ? this.doing(path, turn) !== 'reading' : inTurn.includes(this.doing(path, turn))
      )
        return undefined;
      const print = await this.printOf(project);
      if (this.stuck.get(path) === print) return undefined;
      try {
        const step = await this.stepAlone(path, project);
        if (step === 'delivery') await this.deliverAlone(path);
        return step;
      } catch (error) {
        // Tried once: the agent is told what stops it, and nothing is tried again and again.
        console.error(error);
        await this.keepLate(path, project, 'alone', error);
        this.stuck.set(path, await this.printOf(project));
        return undefined;
      }
    });
    if (!next) return;
    this.changed(path);
    if (next === 'answers') await this.tell(path);
    else if (next === 'lead') await this.lead(path);
    else if (next !== 'delivery') await this.free(path, next.freed, true);
  }

  /** What the state and the words of the person are now: the same, nothing is different for the app either. */
  private async printOf({ root }: Project): Promise<string> {
    const files = ['state.json', 'person.jsonl', 'questions.jsonl', 'project.yaml'];
    const sizes = files.map((name) =>
      stat(join(root, '.dummy-proof', name)).then(
        ({ mtimeMs, size }) => `${mtimeMs} ${size}`,
        () => '',
      ),
    );
    return (await Promise.all(sizes)).join('\n');
  }

  /** One step at a time, the first one that there is. The agent hears of it before the next one. */
  private async stepAlone(
    path: string,
    project: Project,
  ): Promise<'answers' | 'lead' | 'delivery' | { freed: { id: string }[] } | undefined> {
    let hasTaken = false;
    // Each one can bring the next. What the agent has to hear of comes first: it may have something to do with it.
    for (let count = 0; count < 20 && (await untold(project)).length === 0; count++) {
      const taken = await takeNext(project, this.packs);
      if (!taken) break;
      hasTaken = true;
      if (taken === 'answers') await takeSettings(project, this.packs);
    }
    if ((await untold(project)).length > 0) return 'answers';
    if (hasTaken) {
      const freed = await leftForAgent(project);
      if (freed.length > 0) return { freed };
    }
    const state = await readState(project);
    const batches = await toRun(project);
    if (batches.length > 0) {
      await runBatches(project, batches, (await packsOf(project, this.packs)).batch);
      return 'lead';
    }
    if (await isToPass(project)) {
      // Read before: a pack that cannot be read would leave the project between two stages.
      const next = state.stage < 7 ? (await packsOf(project, this.packs)).stages[state.stage + 1] : [];
      await passStage(project, next);
      return state.stage < 7 ? 'lead' : undefined;
    }
    if (state.stage === 5 && 'reason' in (await deliveredIn(project))) return 'delivery';
    return hasTaken ? { freed: [] } : undefined;
  }

  /** The record is made without the words of the brief: these are for the person to give. */
  private async deliverAlone(path: string): Promise<void> {
    const made = await this.recordOf(path, false);
    const project = made === 'kept' ? undefined : await this.open(path);
    if (project) this.stuck.set(path, await this.printOf(project));
  }

  /** What was decided without the person, whether the project waits for them, and how each stage behind was closed. */
  async without(path: string): Promise<WithoutSeen | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    return inSharedReading(project.root, async () => ({
      waits: !(await goesAlone(project.root)),
      all: await decidedWithout(project),
      unsigned: await unsignedIn(project),
    }));
  }

  /** They want to be waited for, or not: it is for this project alone. */
  async setPace(path: string, waits: boolean): Promise<Outcome> {
    const outcome = await this.act(path, (project) => setPace(project, waits), {
      as: 'pace',
      again: () => this.setPace(path, waits),
    });
    this.stuck.delete(path);
    if (outcome === 'kept') this.fetch(path);
    return outcome;
  }

  /** Signs stages that went on without them, as they read them. */
  signLate(path: string, stages: { stage: number; print: string }[]): Promise<Outcome> {
    return this.act(path, async (project) => {
      for (const { stage, print } of stages) await signLate(project, stage, print);
    });
  }

  async wantInstead(path: string, wanted: { id: string; about: string; words: string }): Promise<Outcome> {
    const outcome = await this.act(path, (project) => wantInstead(project, wanted), {
      as: 'instead',
      again: () => this.wantInstead(path, wanted),
      key: `instead ${wanted.id}`,
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  /** A change of decision moves the batches: the agent is told, and writes what follows from it. */
  async acceptRecords(path: string, records: Record<string, string>): Promise<Outcome> {
    const outcome = await this.act(path, (project) => acceptRecords(project, records), {
      as: 'records',
      again: () => this.acceptRecords(path, records),
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  async refuseChange(path: string, records: Record<string, string>, reason: string): Promise<Outcome> {
    const outcome = await this.act(path, (project) => refuseChange(project, records, reason), {
      as: 'records',
      again: () => this.refuseChange(path, records, reason),
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  /** They keep them, or not, like the others: nothing is chosen by that. */
  async bringLogos(path: string, element: string, files: Brought[]): Promise<LogosBrought> {
    let brought: BroughtIn = { proposals: [], refused: [] };
    const outcome = await this.act(path, async (project) => {
      brought = await bringLogos(project, element, files);
    });
    return { outcome, ...brought };
  }

  async chooseMockups(path: string, choices: Choice[]): Promise<Outcome> {
    const outcome = await this.act(path, (project) => chooseMockups(project, choices), {
      as: 'mockups',
      again: () => this.chooseMockups(path, choices),
    });
    if (outcome !== 'kept') return outcome;
    // What they chose is kept. An image that cannot be drawn leaves its box empty, and is said there.
    await this.makeImages(path, true).catch(console.error);
    await this.tell(path);
    return outcome;
  }

  private drawOnce(page: Page): Promise<Uint8Array> {
    return this.images.once(JSON.stringify(page), () => this.draw(page));
  }

  /**
   * The images of what the person kept, and the ones of the brand: made by the app, as soon as one is missing. What could
   * not be made is tried again when they choose again, and not at each change in the project.
   */
  private async makeImages(path: string, isAgain = false): Promise<void> {
    const project = await this.open(path);
    const left = project && (await imagesLeft(project));
    const last = this.made.get(path);
    // Drawn by another call, that has not ticked their boxes yet: they are there once it has.
    if (!project || !left) return last?.done;
    if (last?.left === left && !(isAgain && last.hasFailed)) return last.done;
    const made: Made = { left, hasFailed: false, done: Promise.resolve() };
    made.done = keepImages(project, (page) => this.drawOnce(page)).catch((error: unknown) => {
      made.hasFailed = true;
      console.error(error);
    });
    this.made.set(path, made);
    return made.done;
  }

  async signBox(path: string, place: Place, box: string, print: string): Promise<Outcome> {
    const project = await this.open(path);
    if (!project) return 'changed';
    const { boxes } = await gateOf(project, place);
    // Nobody says that they deliver what they have not opened.
    if (isRecord(boxes.find(({ id }) => id === box)) && this.opened.get(path) !== print) return 'unopened';
    return this.freeing(path, () =>
      this.act(path, (project) => signBox(project, place, box, print), {
        as: 'signature',
        again: () => this.signBox(path, place, box, print),
        key: `signature ${box}`,
      }),
    );
  }

  /** A box that is not of the agent is about to be full: it goes on with the ones that were behind it. */
  private async freeing(path: string, act: () => Promise<Outcome>): Promise<Outcome> {
    const left = async () => {
      const project = await this.open(path);
      return project ? leftForAgent(project) : [];
    };
    const before = new Set((await left()).map(({ id }) => id));
    const outcome = await act();
    if (outcome === 'kept')
      await this.free(
        path,
        (await left()).filter(({ id }) => !before.has(id)),
      );
    return outcome;
  }

  /** The agent had stopped for the person: it goes on with these. */
  private async free(path: string, boxes: { id: string }[], isAlone = false): Promise<void> {
    if (boxes.length === 0) return;
    const before = this.freed.get(path);
    const all = [...(before?.boxes ?? []), ...boxes.map(({ id }) => id)];
    this.freed.set(path, { boxes: all, isAlone: isAlone && before?.isAlone !== false });
    await this.wake(path);
  }

  /** Has the agent go on, once it reads a message. In the middle of its turn, it can fill them by itself. */
  private wake(path: string): Promise<void> {
    return this.inOrder(path, async () => {
      const freed = this.freed.get(path);
      const project = freed && (await this.open(path));
      if (!project || this.doing(path, await turnOf(project)) !== 'reading') return;
      const left = (await leftForAgent(project)).map(({ id }) => id);
      const isLeft = left.some((id) => freed.boxes.includes(id));
      const message = { goOn: left, ...(freed.isAlone ? { isAlone: true as const } : {}) };
      if (!isLeft || (await this.typeAlone(path, project, message))) this.freed.delete(path);
    });
  }

  async rule(path: string, answers: Given[]): Promise<Outcome | RefusedAnswer> {
    const project = await this.open(path);
    if (!project) return 'changed';
    let question: string | undefined;
    const outcome = await this.act(
      path,
      () =>
        rule(project, answers, (field, value) => checkTaken(project, this.packs, field, value)).catch(
          (error: unknown) => {
            question = (Object(error) as { question?: string }).question;
            throw error;
          },
        ),
      {
        as: 'answers',
        again: () => this.rule(path, answers),
        key: `answers ${answers.map(({ id }) => id).join(' ')}`,
      },
    );
    await this.keepTheirAnswers(path, project, answers, outcome);
    if (outcome === 'kept') {
      // A pack that they have just taken says what is usual: the agent finds it there when it reads their answer.
      await takeSettings(project, this.packs).catch(console.error);
      await this.passOnline(path, project, answers);
      await this.tell(path);
    }
    // Alone, it is the one.
    return question !== undefined && answers.length > 1 ? { question, why: outcome } : outcome;
  }

  /** The answers that could not be recorded are not lost when the app is closed. */
  private async keepTheirAnswers(
    path: string,
    project: Project,
    answers: Given[],
    outcome: Outcome,
  ): Promise<void> {
    const before = this.kept.get(path) ?? [];
    const others = before.filter(({ id }) => !answers.some((one) => one.id === id));
    const now = outcome === 'later' ? [...others, ...answers] : others;
    if (now.length === 0 && before.length === 0 && (await keptAnswers(project)).length === 0) return;
    this.kept.set(path, now);
    await (now.length > 0 ? keepAnswers(project, now) : dropAnswers(project)).catch(console.error);
  }

  async identity(path: string): Promise<Identity | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const [its, repository, { stage }, offered, packs] = await Promise.all([
      identityOf(project),
      repositoryOf(project),
      readState(project),
      offeredOf(project, this.packs),
      packsToTake(this.packs),
    ]);
    const sheet = { ...its, offered, packs };
    if (stage !== 0 || sheet.missing.length > 0) return { ...sheet, repository };
    const { boxes } = await gateOf(project, { stage });
    const isTicked = (type: 'kit' | 'license') =>
      boxes.every(({ expects, status }) => expects.type !== type || status !== 'empty');
    const kit = !isTicked('kit') ? 'waits' : isTicked('license') ? 'committed' : 'approved';
    return { ...sheet, repository, kit };
  }

  async fill(path: string, field: string, words: string): Promise<Outcome> {
    let isWords = false;
    const outcome = await this.act(
      path,
      async (project) => {
        try {
          const value = valueFrom(field, words);
          await checkTaken(project, this.packs, field, value);
          await fillIdentity(project, { [field]: value });
        } catch (error) {
          // No value of the field: it is still what they have to say, and the agent understands a sentence.
          // A gate in option is switched, and nobody types it.
          if (refusalIn(error) !== 'damaged' || field === 'gates' || !words.trim()) throw error;
          await keepWords(project, field, words);
          isWords = true;
        }
      },
      { as: 'sheet', again: () => this.fill(path, field, words), key: `sheet ${field}` },
    );
    if (outcome === 'kept' && field === 'goesOnline' && words.trim() === 'no') {
      const project = await this.open(path);
      if (project && (await isAtGoLive(project))) await this.skipOnline(path);
    }
    if (outcome !== 'kept' || !isWords) return outcome;
    await this.tell(path);
    return 'words';
  }

  /** The person passes the go-live, as late as in the middle of it: their word closes the stage, and the project goes on. */
  skipOnline(path: string): Promise<Outcome> {
    return this.act(
      path,
      async (project) => {
        // Tried again, or pressed as the project went on by itself: it is done.
        if ((await readState(project)).stage > goLive) return;
        await skipOnline(project, this.packs);
        const { open, print } = await gateOf(project, { stage: goLive });
        // A file that this stage does not allow holds it, as any other one: it is shown under the boxes.
        const { error } = open ? await this.signNow(path, project, print) : {};
        if (error) throw error;
      },
      { as: 'signature', again: () => this.skipOnline(path), key: 'go-live' },
    );
  }

  /** They have just said to the agent that nothing goes online from here: they are not asked to say it again. */
  private async passOnline(path: string, project: Project, answers: Given[]): Promise<void> {
    const isSaid = (await rulingsOf(project)).some(
      ({ question, field, answer }) =>
        field === 'goesOnline' && answer === 'no' && answers.some(({ id }) => id === question),
    );
    if (isSaid && (await isAtGoLive(project))) await this.skipOnline(path);
  }

  usual(path: string): Promise<Outcome> {
    return this.act(path, (project) => keepUsual(project, this.packs), {
      as: 'sheet',
      again: () => this.usual(path),
    });
  }

  repository(path: string, remote?: string): Promise<Outcome> {
    return this.act(path, (project) => initRepository(project, remote === undefined ? {} : { remote }));
  }

  async kit(path: string, holder: string): Promise<Kit | undefined> {
    const project = await this.open(path);
    return project && kitOf(project, this.packs, { holder });
  }

  approveKit(path: string, approval: Approval): Promise<Outcome> {
    return this.act(path, (project) => approveKit(project, this.packs, approval), {
      as: 'kit',
      again: () => this.approveKit(path, approval),
    });
  }

  commitKit(path: string, message: string): Promise<Outcome> {
    return this.act(path, (project) => commitKit(project, this.packs, message), {
      as: 'kit',
      again: () => this.commitKit(path, message),
      key: 'kit commit',
    });
  }

  /** The license the person brings: a text, and nothing else. */
  async bringLicense(path: string, text: unknown): Promise<Outcome> {
    return typeof text === 'string' ? this.act(path, (project) => keepLicense(project, text)) : 'damaged';
  }

  async readings(path: string): Promise<Reading[]> {
    const project = await this.open(path);
    return project ? readingsOf(project) : [];
  }

  /** What the person has just chosen in the picker of the system, and nothing else. */
  openReading(path: string, chosen: string, as: ReadingFor): Promise<Outcome> {
    return this.act(path, (project) => openReading(project, chosen, as));
  }

  closeReading(path: string, name: string): Promise<Outcome> {
    return this.act(path, (project) => closeReading(project, name));
  }

  askAboutKit(path: string, words: string): Promise<boolean> {
    return this.inOrder(path, async () => {
      const project = await this.open(path);
      return project !== undefined && this.type(path, project, { kit: words });
    });
  }

  /**
   * Does what the person asks. When it fails for something that can be put right without them, it is, and it is done after
   * all. When it fails for no fault of theirs, it is kept with `again`, and the agent is told. Without it, it is said as it is.
   */
  private async act(
    path: string,
    act: (project: Project) => Promise<unknown>,
    { as, again, key = as }: { as?: Acted; again?: () => Promise<unknown>; key?: string } = {},
  ): Promise<Outcome> {
    const project = await this.open(path);
    if (!project) return 'changed';
    const attempt = () =>
      act(project).then(
        () => undefined,
        (error: unknown) => ({ error }),
      );
    const before = await this.printOf(project);
    let failed = await attempt();
    if (failed) {
      const isMended = await mend(project, this.packs).catch(() => false);
      // The app can have put it right by itself in between.
      if (isMended || before !== (await this.printOf(project))) failed = await attempt();
    }
    if (!as || !key) {
      if (failed) return outcomeOf(Promise.reject(failed.error));
      return 'kept';
    }
    const late = this.late.get(path);
    if (!failed) {
      late?.delete(key);
      const isLeft = [...(late?.values() ?? [])].some((one) => one.act === as);
      if (!isLeft) await noteWorked(project, as).catch(console.error);
      return 'kept';
    }
    const why = refusalIn(failed.error);
    if (why || !again) {
      late?.delete(key);
      await noteFailed(project, { act: as, ...reasonOf(failed.error) }).catch(console.error);
      if (why) return why;
      throw failed.error;
    }
    console.error(failed.error);
    await this.keepLate(path, project, as, failed.error, again, key);
    return 'later';
  }

  /** Keeps what could not be done, for the agent to be told and for it to be tried again. */
  private async keepLate(
    path: string,
    project: Project,
    act: Acted,
    error: unknown,
    again: () => Promise<unknown> = async () => {},
    key: string = act,
  ): Promise<void> {
    const all = this.late.get(path) ?? new Map<string, Late>();
    this.late.set(path, all);
    const reason = reasonOf(error);
    const before = all.get(key);
    const isSame = before?.message === reason.message && before.why === reason.why;
    // Written once: each time, the app would look at the project again, and try again.
    if (!isSame) await noteFailed(project, { act, ...reason, isKept: true }).catch(console.error);
    const print = await this.printOf(project);
    all.set(key, { act, again, ...reason, print, at: performance.now(), isTold: isSame && before.isTold });
    this.speak(path);
    if (reason.why !== 'busy') return;
    // Somebody writes there: nothing would say when they are done.
    setTimeout(() => this.tryAgain(path).catch(console.error), 2 * untilTaken);
  }

  /** What could not be done is done, now that something has changed. */
  private tryAgain(path: string): Promise<void> {
    return this.inOrder(`${path}\0late`, async () => {
      const project = await this.open(path);
      if (!project) return;
      if (!this.recalled.has(path)) {
        this.recalled.add(path);
        const answers = await keptAnswers(project);
        if (answers.length > 0) await this.rule(path, answers);
      }
      const late = this.late.get(path);
      if (!late?.size) return;
      const print = await this.printOf(project);
      const due = [...late].filter(
        ([, one]) => one.print !== print || one.why === 'busy' || performance.now() - one.at > patience,
      );
      for (const [key, one] of due) {
        one.print = print;
        one.at = performance.now();
        if (one.act === 'alone') {
          // What the app does by itself is tried right after. It says so again when it fails again.
          late.delete(key);
          this.stuck.delete(path);
          await noteWorked(project, 'alone').catch(console.error);
        } else await one.again().catch(console.error);
      }
      if (due.length > 0) this.changed(path);
    });
  }

  /** The agent is told once of each thing that could not be done, when it reads a message: it can put it right. */
  private tellOfTrouble(path: string): Promise<void> {
    return this.inOrder(path, async () => {
      const one = [...(this.late.get(path)?.values() ?? [])].find(({ isTold }) => !isTold);
      const project = one && (await this.open(path));
      if (!project) return;
      const { act, why, message } = one;
      one.isTold = await this.typeAlone(path, project, { trouble: { act, why, message } });
    });
  }

  /** What the sheet should not hold stops everything after it: it is put right before anybody meets it. */
  private async putRight(path: string): Promise<void> {
    const project = await this.open(path);
    if (!project) return;
    const print = await stat(join(project.root, '.dummy-proof/project.yaml')).then(
      ({ mtimeMs, size }) => `${mtimeMs} ${size}`,
      () => '',
    );
    if (this.mended.get(path) === print) return;
    this.mended.set(path, print);
    await mend(project, this.packs);
  }

  /** Whether a sentence that the person types in the terminal can be an answer: only then are their words looked at. */
  readonly isToHear = (path: string): boolean => this.toSay.has(path);

  /** The answers that the agent says that the person typed. They count when they did. */
  private hearSaid(path: string): Promise<void> {
    return this.inOrder(`${path}\0said`, async () => {
      const project = await this.open(path);
      if (!project) return;
      if ((await inSharedReading(project.root, () => toSayIn(project))).length > 0) this.toSay.add(path);
      else this.toSay.delete(path);
      const said = await saidAtTerminal(project);
      if (said.length === 0) return;
      await forgetSaid(
        project,
        said.map(({ question }) => question),
      );
      for (const { question, words, option } of said) {
        if (this.hasTyped(path, words)) {
          await this.rule(path, [{ id: question, answer: option ?? words }]);
          continue;
        }
        const message = `The app did not see the person type these words in its terminal, for the question ${question}: they answer it in the app`;
        await noteFailed(project, { act: 'answers', why: 'not-typed', message });
      }
    });
  }

  async answerWaiver(path: string, id: string, seen: string, reason?: string): Promise<Outcome> {
    const project = await this.open(path);
    if (!project) return 'changed';
    const given = { seen, ...(reason === undefined ? {} : { reason }) };
    const outcome = await this.act(path, (project) => answerWaiver(project, id, given), {
      as: 'waiver',
      again: () => this.answerWaiver(path, id, seen, reason),
      key: `waiver ${id}`,
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  /**
   * Tells the agent what the person answered, in one message, when it reads one. In the middle of a turn it could be
   * asking for a permission, and the message would answer it: it waits for the end of the turn.
   */
  private tell(path: string): Promise<void> {
    return this.inOrder(path, async () => {
      const project = await this.open(path);
      // Its turn first, then what is left to tell: read the other way, a turn that ends in between was told already.
      if (!project || this.doing(path, await turnOf(project)) !== 'reading') return;
      const answers = await untold(project);
      if (answers.length === 0) return;
      if (await this.typeAlone(path, project, answers)) await noteTold(project, answers);
    });
  }

  /** One message after the other: the same answers would be told twice, or a button pressed over them. */
  private inOrder<T>(path: string, act: () => Promise<T>): Promise<T> {
    const next = (this.typing.get(path) ?? Promise.resolve()).catch(() => {}).then(act);
    this.typing.set(path, next);
    return next;
  }

  /** Types a message, when the agent reads one. */
  private async type(
    path: string,
    project: Project,
    message: Message,
    isHeld = () => false,
  ): Promise<boolean> {
    const turn = await turnOf(project);
    if (this.doing(path, turn) !== 'reading') return false;
    const conversation = await conversationOf(project);
    // Looked at last: nothing comes between that and the message.
    if (isHeld() || !this.say(path, message, conversation)) return false;
    this.typed.set(path, turn);
    clearTimeout(this.unheard.get(path));
    // The agent may never take it: nothing would be typed any more.
    const unheard = setTimeout(() => {
      if (this.typed.get(path) === turn) this.typed.delete(path);
      this.changed(path);
      // What waited for it would wait for another change in the project.
      this.speak(path);
      this.fetch(path);
    }, hearing);
    this.unheard.set(path, unheard);
    return true;
  }

  /** Types what nobody asks for right now: never in the middle of what the person writes, but after it. */
  private typeAlone(
    path: string,
    project: Project,
    message: Message,
    hold: () => unknown = () => {},
  ): Promise<boolean> {
    return this.type(path, project, message, () => {
      if (!this.isWriting(path)) return false;
      hold();
      clearTimeout(this.retries.get(path));
      const retry = setTimeout(() => {
        this.retries.delete(path);
        this.speak(path);
      }, 500);
      this.retries.set(path, retry);
      return true;
    });
  }

  /**
   * A message that was just typed is at work, before the plugin says so: a second one would wait in the agent, and
   * answer what the person has not read yet.
   */
  private doing(path: string, turn: Turn | undefined): Doing {
    if (this.typed.has(path) && isDeepStrictEqual(this.typed.get(path), turn)) return 'working';
    this.typed.delete(path);
    return doingOf(turn);
  }

  /** Whether a folder has a project. One that cannot be read is there too: nothing is written over it. */
  private isThere(path: string): Promise<boolean> {
    return this.open(path).then(Boolean, () => true);
  }

  /** What the folder that the person chose has of a project. */
  async holds(path: string): Promise<Omit<Chosen, 'path'>> {
    if (await this.isThere(path)) return { holds: 'project' };
    const { kit } = await readPack(this.packs.core);
    const names = kit.files.map(({ path: name }) => name);
    if (await isCopy(path, names)) return { holds: 'copy' };
    const code = await codeIn(path);
    return code ? { holds: 'code', files: code.files.length } : { holds: 'nothing' };
  }

  /** Starts a project at its kickoff, with the brief of the person. One that is there is left as it is. */
  async begin(path: string, pieces: Piece[], after?: ReadingFor, adopts = false): Promise<'kept' | 'there'> {
    if (await this.isThere(path)) return 'there';
    const { stages } = compose([await readPack(this.packs.core)], []);
    // The documents go with the code, as is usual, until the person says otherwise.
    const project = await createProject(path, {
      documents: 'repository',
      checklist: stages[0] ?? [],
      adopts,
    });
    if (this.goesAlone) await startPace(project);
    if (pieces.length > 0) await keepBrief(project, pieces);
    if (after) this.after.set(path, after);
    this.follow(path);
    return 'kept';
  }

  /** What the page of a folder that has code says of it. */
  async entry(path: string): Promise<Entry | undefined> {
    if (await this.isThere(path)) return undefined;
    return entryOf(path, this.packs);
  }

  /**
   * They take a project as it is: they have signed the page, and what runs its tests is what they read there. What they had
   * typed before is the first thing that they want changed.
   */
  async enter(path: string, { tests, words, ...said }: Entering): Promise<Outcome | 'there'> {
    if (await this.isThere(path)) return 'there';
    const { stages } = compose([await readPack(this.packs.core)], []);
    const given: Record<string, unknown> = { ...said, conversation: this.language() };
    try {
      if (tests) {
        given.testCommand = valueFrom('testCommand', tests.command);
        given.testReport = valueFrom('testReport', tests.report);
      }
    } catch (error) {
      const why = refusalIn(error);
      if (why) return why;
      throw error;
    }
    const made = await outcomeOf(enterProject(path, stages[4] ?? [], given));
    if (made !== 'kept') return made;
    const project = await this.open(path);
    if (!project) return 'changed';
    if (this.goesAlone) await startPace(project);
    // The command that they had in front of them, and nothing else that the project would run.
    const waiting = tests && (await waitingIn(project, this.packs));
    if (waiting && !waiting.pack && isDeepStrictEqual(waiting.commands, [given.testCommand]))
      await agree(project, this.packs, waiting.print);
    if (words?.trim()) await wantChange(project, words).catch(console.error);
    this.follow(path);
    return 'kept';
  }

  /** They say what they want changed. The agent hears it as soon as it reads a message. */
  async want(path: string, words: string): Promise<Outcome> {
    const outcome = await this.act(path, (project) => wantChange(project, words), {
      as: 'small',
      again: () => this.want(path, words),
      key: 'small want',
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  async small(path: string): Promise<SmallProposed | undefined> {
    const project = await this.open(path);
    return project && smallProposed(project);
  }

  async acceptSmall(path: string, print: string): Promise<Outcome> {
    const outcome = await this.act(path, (project) => acceptSmall(project, this.packs, print));
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  async leaveSmall(path: string, print: string, words?: string): Promise<Outcome> {
    const outcome = await this.act(path, (project) => leaveSmall(project, print, words));
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  async reviewSmall(path: string, batch: string): Promise<Outcome> {
    const outcome = await this.act(path, (project) => askForReview(project, batch));
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  /** In order with the messages: nothing is typed to the agent while its files go back. */
  async dropSmall(path: string, batch: string): Promise<Outcome> {
    const outcome = await this.inOrder(path, async () => {
      const project = await this.open(path);
      if (!project) return 'changed';
      if (this.hasAgent(path) && this.doing(path, await turnOf(project)) !== 'reading') return 'agent';
      return outcomeOf(dropSmall(project, batch));
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  /**
   * Nothing is at work, and no agent leads the stage: the app runs what the delivery stands on when the person asks for it.
   * They sign after that, with the proofs in front of them.
   */
  async prepareDelivery(path: string): Promise<Outcome> {
    const project = await this.open(path);
    if (!project) return 'changed';
    // What has just changed is being read, and one look can follow another: they have asked, and it waits for its turn.
    do {
      await this.atRead.get(path)?.done.catch(() => {});
      const state = await readState(project);
      if (state.stage !== 4 || !(await isDaily(project, state))) return 'changed';
      if (this.hasAgent(path) && this.doing(path, await turnOf(project)) !== 'reading') return 'agent';
    } while (this.atRead.has(path));
    const stop = new AbortController();
    const run = async () => {
      const place = { stage: 4 };
      const { boxes } = await gateOf(project, place);
      const options = { env: await this.environment(), signal: stop.signal };
      for (const { id, status } of boxes)
        if (status === 'empty' && !(await prove(project, place, id, options)).passed) return;
    };
    const done = run().finally(() => this.atRead.delete(path));
    this.atRead.set(path, { stop, hasRead: true, done });
    const outcome = await outcomeOf(done);
    this.changed(path);
    return outcome;
  }

  async smallBatches(path: string): Promise<SmallDone[]> {
    const project = await this.open(path);
    return project ? smallBatchesOf(project) : [];
  }

  /** From the first stage on, the agent leads it as it leads any project that had code. */
  async catchUp(path: string): Promise<Outcome> {
    const outcome = await this.act(path, (project) => catchUp(project, this.packs));
    if (outcome === 'kept') await this.lead(path);
    return outcome;
  }

  async buttons(path: string): Promise<Buttons> {
    const project = await this.open(path);
    if (!project) return { doing: 'unknown' };
    const [turn, noPush] = await Promise.all([turnOf(project), noPushOf(project)]);
    const others = this.others(path);
    return {
      doing: this.doing(path, turn),
      ...(noPush ? { noPush } : {}),
      ...(others.length > 0 ? { others } : {}),
    };
  }

  /** Has the agent propose what to write to the one of another project. Not in the middle of its turn. */
  askForMessage(path: string, to: string): Promise<boolean> {
    return this.inOrder(path, async () => {
      if (this.toWrite.get(path)?.to === to) return true;
      const [project, other] = [await this.open(path), this.others(path).find((one) => one.path === to)];
      const at = new Date().toISOString();
      if (!project || !other || !(await this.type(path, project, { toWrite: other.name }))) return false;
      this.toWrite.set(path, { to, at });
      return true;
    });
  }

  /** What it proposed since it was asked, for this project. */
  async proposedMessage(path: string, to: string): Promise<string | undefined> {
    const asked = this.toWrite.get(path);
    const found = asked?.to === to ? await messageProposed({ root: path }) : undefined;
    return found && asked && found.at >= asked.at ? found.text : undefined;
  }

  /** Sends what the person has read to the agent of another project, that has it when it reads a message. */
  async sendMessage(path: string, to: string, words: string): Promise<Sent> {
    const other = this.others(path).find((one) => one.path === to);
    if (!other) return 'gone';
    let text: string;
    try {
      text = checkMessage(words);
    } catch (error) {
      if (error instanceof EngineError) return error.code === 'secret' ? 'secret' : 'too-long';
      throw error;
    }
    this.mail.push({
      id: randomUUID(),
      at: new Date().toISOString(),
      from: { path, name: this.nameOf(path) },
      to: other,
      text,
      isDelivered: false,
    });
    if (this.toWrite.get(path)?.to === to) this.toWrite.delete(path);
    for (const one of [path, to]) this.changed(one);
    this.deliver(to).catch(console.error);
    return 'sent';
  }

  /** What went and what came, until the person has seen it. */
  messages(path: string): Mail[] {
    return this.mail.filter(
      ({ id, from, to }) => [from.path, to.path].includes(path) && !this.isSeen(id, path),
    );
  }

  closeMessage(path: string, id: string): void {
    this.seenMail.add(`${id} ${path}`);
    this.changed(path);
  }

  private readonly isSeen = (id: string, path: string) => this.seenMail.has(`${id} ${path}`);

  private deliver(path: string): Promise<void> {
    return this.inOrder(path, async () => {
      const mail = this.mail.find(({ to, isDelivered }) => to.path === path && !isDelivered);
      const project = mail && (await this.open(path));
      if (!project) return;
      if (!(await this.typeAlone(path, project, { letter: { name: mail.from.name, text: mail.text } })))
        return;
      mail.isDelivered = true;
      for (const one of [mail.from.path, path]) this.changed(one);
    });
  }

  /** Read again before anything is typed: the button on screen can be late. */
  /** What the agent says of a defect of the app, and the correction that waits for a word of the person. */
  async defect(path: string): Promise<Omit<DefectSeen, 'versions'> | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const [report, correction] = await Promise.all([defectOf(project), correctionOf(project)]);
    const { folder, ready, isAgreed } = correction ?? {};
    return {
      ...(report ? { report } : {}),
      ...(folder && ready && !isAgreed ? { correction: { folder, ...ready } } : {}),
    };
  }

  /** They have opened its page in their browser, or they leave it. */
  closeDefect(path: string, isSent: boolean): Promise<Outcome> {
    return this.act(path, (project) => closeDefect(project, isSent));
  }

  /** The agent corrects the app in this folder, that the person has just chosen. */
  async correct(path: string, folder: string): Promise<Outcome> {
    const outcome = await this.act(path, async (project) => {
      await agreeToCorrect(project, folder);
      await closeDefect(project, false);
    });
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  /** They have read the correction: its request can be opened, or it is left. */
  async answerCorrection(path: string, isToOpen: boolean): Promise<Outcome> {
    const outcome = await this.act(path, isToOpen ? agreeToOpen : leaveCorrection);
    if (outcome === 'kept') await this.tell(path);
    return outcome;
  }

  async press(path: string, button: Quick): Promise<boolean> {
    return this.inOrder(path, async () => {
      const project = await this.open(path);
      if (!project || (button === 'push' && (await noPushOf(project)))) return false;
      return this.type(path, project, button === 'stuck' ? { skill: 'stuck' } : button);
    });
  }

  /** Written before the agent starts: what answers after that is its plugin. */
  async starting(path: string): Promise<void> {
    const project = await this.open(path).catch(() => undefined);
    // One that was begun before the app could go on by itself goes on too.
    if (project && this.goesAlone) await startPace(project).catch(console.error);
    if (project) await note(project, 'start');
  }

  /** The stage of a project, or the development for a batch at work after it. Nothing when it cannot be read. */
  async stage(path: string): Promise<number | undefined> {
    const project = await this.open(path).catch(() => undefined);
    const state = project && (await readState(project).catch(() => undefined));
    return state && stageNow(state);
  }

  /** What a first conversation starts with, when the agent has something to do: the skill of the stage. */
  async firstLead(path: string): Promise<Lead | undefined> {
    const project = await this.open(path).catch(() => undefined);
    const state = project && (await readState(project));
    const lead = state && (await leadOf(project, state));
    if (!project || !state || !lead) return undefined;
    const [left, { missing }, waiting] = await Promise.all([
      leftForAgent(project),
      identityOf(project),
      pendingOf(project),
    ]);
    // Asked already, it is for the person to answer.
    const isAsked = waiting.some((one) => 'question' in one);
    const isToAsk = state.stage === 0 && !isAsked && missing.some((field) => fieldsToAsk.includes(field));
    // What waits for the person has it wait too: a turn for nothing is a turn that they pay.
    if (left.length === 0 && !isToAsk) return undefined;
    // The person said it on the launch screen: they are choosing it, and are not asked.
    const after = state.stage === 0 ? this.after.get(path) : undefined;
    this.toLead.delete(path);
    return { skill: lead, ...(after ? { about: after } : {}) };
  }

  async connections(path: string): Promise<Connections> {
    const project = await this.open(path);
    return project ? connectionsOf(project) : { hooks: false, server: false };
  }

  /** The same, from a time on. Nothing when the hooks could not say it: they write nothing over a state they cannot read. */
  async heardOf(path: string, since?: string): Promise<Connections | undefined> {
    const project = await this.open(path).catch(() => undefined);
    if (!project || !(await readState(project).catch(() => undefined))) return undefined;
    return connectionsOf(project, since);
  }

  /** Nothing for a folder without a state: it waits for its kickoff. */
  private async open(path: string): Promise<Project | undefined> {
    try {
      const at = this.begun.getStore();
      const closed = at?.path === path ? at.closed : (this.closed.get(path) ?? 0);
      const project = await openProject(path, { agreements: this.agreements });
      // It may have had no state to follow when the person came to it. Closed since then, it is not followed again.
      if ((this.closed.get(path) ?? 0) === closed) this.follow(path);
      return project;
    } catch (error) {
      if ((error as { code?: unknown }).code === 'no-project') return undefined;
      throw error;
    }
  }
}
