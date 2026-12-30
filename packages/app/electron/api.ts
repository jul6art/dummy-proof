// What crosses between the main process and the interface. Types only: the interface imports nothing else.
import type {
  AgentName,
  Amendment,
  BadgesSeen,
  BoxSeen,
  ClaudeModel,
  CodexModel,
  Costs,
  DecisionRecord,
  Defect,
  DefectGiven,
  Depth,
  Doing,
  Effort,
  Expected,
  FileChanged,
  FileSeen,
  FilesSeen,
  Finding,
  Gate,
  Gauge,
  IdentityField,
  Kit,
  KitFile,
  Log,
  Theme as Look,
  LookSeen,
  Meanwhile,
  MockupElement,
  Model,
  ModelChoice,
  ModelsChosen,
  NoPush,
  nothingToDraw,
  Place,
  Progress,
  Proposal,
  Question,
  Range,
  Reading,
  ReadingFor,
  Reason,
  Role,
  RuleScope,
  Sheet,
  Signal,
  Since,
  SmallDone,
  SmallProposed,
  Standing,
  State,
  Stranger,
  Strangers,
  ToRead,
  Where,
  Without,
  Work,
} from '@dummy-proof/engine';
import type {
  BroughtIn,
  Choice,
  Device,
  Entry,
  Failure,
  Leak,
  Part,
  Pin,
  RuleRead,
} from '@dummy-proof/engine/person';

/** `text`: nothing when nobody kept what the open one says. */
export interface Logs {
  all: Log[];
  text?: string;
}

export type {
  AgentName,
  BoxSeen,
  Choice,
  ClaudeModel,
  CodexModel,
  DecisionRecord,
  Depth,
  Device,
  Effort,
  Entry,
  Expected,
  Failure,
  FileChanged,
  FilesSeen,
  Finding,
  IdentityField,
  Kit,
  KitFile,
  Log,
  Look,
  Meanwhile,
  Model,
  ModelChoice,
  ModelsChosen,
  Part,
  Pin,
  Place,
  Progress,
  Question,
  Reading,
  ReadingFor,
  Reason,
  Role,
  Sheet,
  Signal,
  Since,
  SmallDone,
  SmallProposed,
  Standing,
  Stranger,
  Where,
  Without,
  Work,
};
/** What the app tells the person when they look elsewhere. */
export interface Alerts {
  sounds: boolean;
  /** From 0 to 100. */
  volume: number;
  /** The ones that have a sound. */
  events: Record<Signal, boolean>;
  /** The notifications of the system, when the app is not in front. */
  notices: boolean;
}
/** What the person lets the agents use, and the command of the status line they had before. */
export interface CostSettings extends Costs {
  /** Empty when they have none, or want the one of the app. */
  statusLine: string;
}
/** A model and an effort, by the names of an agent. */
export interface NamedChoice {
  model?: string;
  effort?: string;
}

/** What the person chose for the agent of a project, and what can be done of it now. */
export interface ModelsSeen extends ModelsChosen {
  /** The one that the project is at. Missing when it cannot be read. */
  stage?: number;
  /** How the work goes: in series, no other agent starts. */
  work: Work;
  /** What the agent that runs was started with. Missing when none runs. */
  running?: NamedChoice;
  /** The agent can start again now, and nothing of what it does is lost. */
  isFree: boolean;
}
/** What the agent of a project says of itself, without what it does not say, and what each stage has cost, in dollars. */
export interface GaugesSeen extends Omit<Gauge, 'session' | 'cost'> {
  stages: Record<string, number>;
}
/** A cost in dollars, at the price of the list, and how many projects it is the average of. */
export interface Mean {
  amount: number;
  projects: number;
}
/** What the choices of the person have cost on their projects. What nobody has measured yet is missing. */
export interface Measured {
  /** One proposal for each mockup. */
  proposal?: Mean;
  /** A batch, by how deep its review goes. */
  depths: Partial<Record<Depth, Mean>>;
  /** A stage where specs or decision records are written: by an agent beside, or in the session. */
  withDrafters?: Mean;
  alone?: Mean;
}
/** A gate in option that a pack of the project has, or that its sheet names. */
export interface GateSeen {
  name: string;
  isOn: boolean;
  /** What the pack says it is, and what to know before it is taken. */
  label?: Record<string, string>;
  about?: Record<string, string>;
}
/** What the person answers when the product has no screen and no logo. */
export type NothingToDraw = typeof nothingToDraw;
export type Theme = 'system' | 'dark' | 'light';
export type Language = 'en' | 'fr';
/** How the agent draws its session: over the whole terminal, in the colours of the app, or line after line as it was set. */
export type Display = 'modern' | 'classic';

export interface Settings {
  theme: Theme;
  language: Language;
  display: Display;
}

/**
 * The agent on this machine. Its version is missing when it would not say it. `tried`: the ones that hold a project to its
 * stages, when it is none of them.
 */
export type Found =
  { found: false } | { found: true; version?: string; tried?: { from: string; before: string } };
/** The usual one. `others`: the ones that a project can be started with too. */
export type Agent = Found & { others?: Partial<Record<AgentName, Found>> };

export interface Project {
  path: string;
  name: string;
  /** Missing when the folder is gone or its state cannot be read. */
  progress?: Progress;
  /** It is in a window of its own. */
  isApart?: true;
  /** The agent that works on it, when it is not the usual one. */
  agent?: AgentName;
  /** Its agent runs, and has nothing to do before the person has approved the hooks in it: they would not hold it. */
  isToApprove?: true;
}

/** What came with a project, and that waits for the person: the pack it carries, and what it would have run here. */
export interface Waiting {
  pack?: { name: string; version: string; description: Record<string, string> };
  commands: string[][];
  /** What puts the project online: the person agrees to it each time it starts. */
  launch?: string[];
  /** The mark of all this, to agree to what was shown and to nothing else. */
  print: string;
}

/** What was not done from this app, and that the person takes on or leaves out. */
export interface StrangersSeen extends Strangers {
  keyIs: KeyState;
}

/**
 * What the system does with the key that signs what they do. `not-kept`: it has nowhere to put it. `closed`: it does not open
 * the one that is there. In both, what they do now is a stranger the next time.
 */
export type KeyState = 'kept' | 'not-kept' | 'closed';

/** The gate of a stage, or of a batch, as the engine reads it: a file that says a box is ticked is not believed. */
export interface Checklist extends Gate {
  place: Place;
  stage: number;
  /** It is open, and the app runs its proofs by itself before anybody signs it. `later`: once the agent has ended its turn. */
  beingRead?: 'now' | 'later';
  /** What is behind is shown as it was. */
  isAtWork: boolean;
  /** It closes by itself once all is proven. */
  goesAlone?: true;
  /** One small batch after the other: the project is delivered when they want, and never by itself. */
  isDaily?: true;
  status: State['status'];
  /** The batches that are not done, when their stage is the one to sign. */
  batchesLeft: number;
  /** The batch at work: its name, where it is among the others, and how it is worked on since it started. */
  batch?: { id: string; position: number; count: number; work: Work };
}

/** What the agent asked, and that waits for the person: a question, or a waiver with the box as it is. */
export type Request = {
  id: string;
} /** `isLeftToThem`: nobody answers it in their place, even in a project that goes on without them. */ & (
  | { question: Question; isLeftToThem?: true }
  | {
      waiver: { place: Place; why: string } & (
        | { box: BoxSeen }
        /** What the agent named, and each file that changed there when it asked. `secret`: where it looks like a key. */
        | { file: string; files: string[]; secret?: string[] }
      );
    }
);

export interface Asked {
  waiting: Request[];
  /** The person answered, and the agent is in the middle of a turn: it is told when it ends. */
  isHeld: boolean;
  /** The boxes that are ready for their signature, in the gate at work. */
  toSign: { place: Place; box: string }[];
  /** How many elements have their proposals, for the person to choose from. */
  toChoose: number;
  /** How many decision records are ready for them to accept. */
  toAccept: number;
  /** How many changes of decision wait for them. */
  toChange: number;
  /** The delivery record: to make, or to read and sign. */
  toDeliver?: 'make' | 'sign';
  /** The images of the screens of a batch that wait for their eyes. */
  toSee?: { batch: string; images: number };
  /** The stage whose gate is open, as it is now: they sign it, and the project goes on. */
  stageToSign?: { stage: number; print: string };
  /** No batch is at work, and some are left: they start the next ones. */
  isToStart?: boolean;
  /** A command to agree to before it runs: the session has it beside the agent. */
  isToAgree?: boolean;
  /** All of the batch at work is proven, and the app closes it by itself. `later`: once the agent has ended its turn. */
  closing?: { batch: string; when: 'now' | 'later' };
  /** A small batch that the agent proposes: they read it on one page, and it starts. */
  toStart?: { id: string; title: string };
  /** Nothing is at work: they can say what they want changed. */
  canWant?: true;
  /** How many rules the agent made of what they said, for them to keep or to leave. */
  toKeep?: number;
  /** The project does not wait for them: what is above is what they can do, and nothing stops for it. */
  goesAlone?: true;
  /** The questions of the stage at work that went on with what the agent recommends: they can still answer them. */
  taken?: QuestionTaken[];
  /** Something that they did could not be done yet. It is kept, and tried again by itself. */
  isLate?: true;
  /** The agent says that something is wrong in the app itself: its report, or its correction, is there to read. */
  defect?: 'report' | 'correction';
  /** How many things were decided while they had said nothing. */
  without?: number;
  /** The stages behind that nobody signed. */
  unsigned?: number[];
}
/** `taken`: the answer that the project goes on with. */
export type QuestionTaken = { id: string; question: Question; taken: string };

/** `changed`: the gate is not the one they read. `no-pack`: the next stage needs a pack that cannot be read. */
export type Signing = 'signed' | 'changed' | 'no-pack' | 'later';

/** What the agent says of a defect of the app. It goes nowhere before the person sends it. */
export interface DefectSeen {
  report?: Defect;
  /** What it corrected, in the folder that they chose. */
  correction?: { folder: string; title: string; about: string; proof: string; branch: string };
  /** What goes with it. */
  versions: { version: string; system: string; agent: string };
}
/** `copied`: the page is open, and what it could not take is in the clipboard. */
export type DefectSent = 'opened' | 'copied' | 'secret' | 'damaged';

/** What the person wants kept, and where. */
export interface RemarkGiven {
  text: string;
  scope: RuleScope;
  wantsBox: boolean;
}

/** Where a rule can go, and the one that waits for the word of the person. */
export interface Keeping {
  /** The document of the project, by its name there. */
  project: string;
  /** The document of the person for all their projects, when they have named one that is there. */
  own?: string;
  rule?: RuleSeen;
  /** A rule waits for all their projects, and nobody knows where: they name the document. */
  isLost?: boolean;
  /** They had named a document, and the app cannot tell that it kept it. */
  isStrange?: true;
}
export type RuleSeen = Pick<RuleRead, 'rule' | 'box' | 'file' | 'before' | 'after' | 'line' | 'print'> & {
  /** What they had said. */
  text: string;
  scope: RuleScope;
};

/** Where the rule is now, or why it is not. Left, it is nowhere. */
export type RuleAnswered = { outcome: Outcome; file?: string; line?: number };

/** A screen of the batch, at one width, in one theme, as the app took it. */
export interface ShotSeen {
  device: Device;
  theme?: Look;
  width: number;
  height: number;
  image: ImageAddress;
}

/** What the batch at work shows, and where the person is with it. */
export interface ToSee {
  batch: string;
  state: LookSeen['state'];
  /** Without images as long as they are not taken. The words are what the person said of one. */
  screens: {
    id: string;
    name: string;
    shots: ShotSeen[];
    remark?: string;
    /** What they had pinned on it, when the batch corrects that. */
    points?: { id: string; text: string }[];
    /** What they kept at the mockups, when something there has the same name: they see both. */
    mockups?: Omit<Drawn, 'id' | 'print'>[];
  }[];
  /** What they were shown before, and that the batch has taken off its list since. The words are the last ones of theirs. */
  dropped: { id: string; name: string; remark?: string }[];
  /** None when the product has no theme. */
  themes: Look[];
  /** The mark of all the images, to say something of these and of no other. */
  print: string;
  /** The other machines that the pages asked for, and that were not reached. */
  blocked: string[];
  failed?: { name: string; why: Failure; about: string };
}

/** The decision records of a project, and the batches they are for. */
export interface Board {
  records: DecisionRecord[];
  /** The batches, in their order. */
  batches: string[];
  /** The order of the ones the person ticked, or what they skipped. */
  range: Range;
  /** Whether they can accept: behind and ahead, it is only there to be read. */
  isAtWork: boolean;
  /** The ones that change a decision, and that wait for them: what each one does when they accept it. */
  changes: Change[];
  /** During the development alone. */
  course?: Course;
}

/** A page as the person had it in front of them, to pin what is wrong on it. */
export interface PageTaken {
  name: string;
  address: string;
  /** In the width of a computer and of a phone, with the size that the page had. */
  shots: { device: Device; width: number; height: number; image: ImageAddress }[];
}

/** A decision record that changes another one. */
export type Change = Omit<Amendment, 'batches'>;

/** What the batches do, and what the person can do about it. */
export interface Course {
  /** The batch at work. */
  working?: string;
  /** The ones that come after it by themselves. */
  next: string[];
  /** The ones that a change of decision has opened again. */
  again: string[];
  /** For each batch they can return to, the ones that this undoes. */
  returns: Record<string, string[]>;
}

/** An image the app has drawn, or draws when it is asked for. The address is one of the interface, and holds for this one. */
export type ImageAddress = string;

/** A file of the project to read. An image is asked for by its address. */
export type FileOpened = Omit<FileSeen, 'images'> & {
  images?: { before?: ImageAddress; now?: ImageAddress };
};

/** One way to draw an element, as the app draws it: the interface gets an image, and never the page of the agent. */
export interface Drawn extends Pick<Proposal, 'id' | 'title' | 'print' | 'width' | 'height'> {
  images: Partial<Record<Look, ImageAddress>>;
  /** It is the screen that the product has today, and nobody drew it. */
  isThere?: true;
  /** The person made it, with a tool of theirs. */
  isTheirs?: true;
}

/** What came of the files that the person chose for a logo. The ones that are taken are proposals, by their ids. */
export interface LogosBrought extends BroughtIn {
  outcome: Outcome;
}

/** What the agent proposed for each element, and what the person kept. */
export interface ToChoose {
  themes: Look[];
  elements: (Omit<MockupElement, 'proposals'> & { proposals: Drawn[] })[];
  /** Whether they can choose: behind, it is only there to be seen again. */
  isAtWork: boolean;
}

/** What a box asks the person to sign, for them to read it first. */
export interface ToSign extends ToRead {
  /** When they signed it as it is here. */
  signed?: string;
  /** Whether it can be signed: the gate is the one at work, and they have not yet. */
  isToSign: boolean;
  /** Among its files, the ones that are images, by their paths. */
  images: Record<string, ImageAddress>;
  /** The images that its documents show: they are read with them. */
  shown?: { path: string; image: ImageAddress }[];
  /** They join the images themselves, one at least. */
  isToJoin?: true;
  /** Where the project is online, as its sheet says: the app can take its images from there, when they ask for it. */
  site?: string;
}

/** What came of the images of the site. `blocked`: the other machines that its pages asked for, and that were not reached. */
export interface SiteTaken {
  outcome: Outcome;
  blocked?: string[];
  failed?: { why: Failure; about: string };
}

/** The card of the project, before it is on a page of somebody. */
export interface ShowcaseSeen {
  title: string;
  lead: string;
  /** How many things a person does with the product. */
  features: number;
  version?: string;
  images: { path: string; image: ImageAddress }[];
  /** The addresses of the ones on other sites, that they have seen nowhere here. */
  elsewhere: string[];
  /** The box that asks them to read it, at the last stage. */
  box?: { place: Place; box: string; isToSign: boolean };
  /** What the README would become with its badges, before the version is tagged. */
  badges?: BadgesSeen;
}

/** The delivery record: what goes in it, whether it is made, and what the person can do now. */
export interface DeliverySeen {
  /** When the specs were signed last. */
  signed?: string;
  records: number;
  changes: number;
  batches: { done: number; count: number };
  screens: number;
  visuals: number;
  waivers: number;
  workarounds: number;
  /** Whether something was said at the kickoff, that can go in it. */
  hasBrief: boolean;
  /** `old`: the project moved since. `changed`: somebody wrote in it. */
  state: 'none' | 'ready' | 'old' | 'changed';
  /** Whether its stage is the one at work. Behind, it is only read. */
  isAtWork: boolean;
  /** What is in no commit: the record is about one. */
  left: string[];
  /** `key`: the public one, for the one who gets it to look at the signatures. */
  made?: { at: string; brief: boolean; commit?: string; key?: string };
  /** The box that their signature ticks, with the mark of the files as they are. */
  sign?: { place: Place; box: string; print: string; isOpened: boolean; signed?: string };
}

/** What became of the record: made, refused, or stopped by what looks like a key, whose place is said. */
export type Delivering = Outcome | Leak;

/** What the picker of the system takes: no system but macOS has one for both. */
export type Picked = 'folder' | 'file';

/** What the person gives a request: an option or their own words, a reason to let go, or nothing to refuse it. */
export interface Given {
  id: string;
  answer: string;
}

/** The one of several answers that has none of them recorded. */
export interface RefusedAnswer {
  question: string;
  why: Outcome;
}

/** The buttons that type a message for the person. */
export type Quick = 'ok' | 'continue' | 'commit' | 'push' | 'stuck';

/** What the buttons under the terminal can do now. */
export interface Buttons {
  doing: Doing;
  /** Why nothing is pushed here. */
  noPush?: NoPush;
  /** The other projects whose agent is there: the person can write to it. */
  others?: Other[];
}

export interface Other {
  path: string;
  name: string;
}

/** What the person sent from one project to the agent of another one. */
export interface Mail {
  id: string;
  at: string;
  from: Other;
  to: Other;
  text: string;
  /** It is in the terminal. Before that, it waits for the agent to read a message. */
  isDelivered: boolean;
}

/** `gone`: the agent over there is not there any more. */
export type Sent = 'sent' | 'secret' | 'too-long' | 'gone';

/** The parts of the plugin that have answered since the agent was started. */
export interface Connections {
  hooks: boolean;
  server: boolean;
}

/** What the person pinned and sent, and where it is. */
export interface ReportSeen {
  path: string;
  batch: string;
  at: string;
  /** `over`: nothing is left to correct in it. */
  state: 'unplanned' | 'planned' | 'at-work' | 'done' | 'over';
  points: {
    id: string;
    screen: string;
    device: Device;
    at: { x: number; y: number };
    size: { width: number; height: number };
    text: string;
    image: ImageAddress;
    /** When they took it out. */
    outAt?: string;
  }[];
}

/** What became of an answer: written, or why nothing was. */
export type Outcome =
  | 'kept'
  | 'changed'
  | 'damaged'
  | 'secret'
  | 'exists'
  | 'not-at-work'
  /** The first commit would have no license. */
  | 'closed'
  /** Git did not do its part. */
  | 'git'
  /** It may not be on this computer. */
  | 'no-git'
  /** Some files are in no commit, and would be lost. */
  | 'not-committed'
  /** The delivery record has not been opened as it is. */
  | 'unopened'
  /** The agent is in the middle of a turn. */
  | 'agent'
  /** It could not be done for now, and is kept: it is tried again by itself, and the agent knows why. */
  | 'later'
  /** It is no value of the field, that stays empty: it is kept as they said it, and the agent reads it. */
  | 'words'
  /** The folder holds everything the person has. */
  | 'outside';

/** The files of the starter kit that the person approves, and the mark of what they had in front of them. */
export interface Approval {
  print: string;
  files: string[];
  /** Who holds the rights, for the license that names them. It goes in that file, and nowhere else. */
  holder?: string;
}

/** The identity sheet, and whether the folder is a repository, or a part of one. */
export interface Identity extends Sheet {
  repository: 'own' | 'above' | 'none';
  /** Where the starter kit is, once the sheet is complete: to read, to commit, or in the repository. */
  kit?: 'waits' | 'approved' | 'committed';
  /** What the packs of the project say is usual for its stack, of what nobody has filled. */
  offered: Sheet['usual'];
  /** The packs that it can take, beside the neutral one. */
  packs: { name: string; description: Record<string, string> }[];
}

/** The projects that a folder has, and how many of them were not in the list. */
export interface Added {
  found: number;
  added: number;
}

/**
 * A folder the person chose. `copy`: it is the one of a project whose state is not there, since it was kept out of git on
 * another computer. `code`: a repository that has code, and that nobody led here before.
 */
export interface Chosen {
  path: string;
  holds: 'nothing' | 'project' | 'copy' | 'code';
  /** How many files of code its last commit has, when there is no project there yet. */
  files?: number;
}

/** What they say on the page of a project that they take as it is, as they typed it. Without the tests, nothing runs. */
export interface Entering {
  name: string;
  branch?: string;
  license?: string;
  documentsLanguage: string;
  tests?: { command: string; report: string };
  /** What they had typed on the launch screen: it is what they want changed first. */
  words?: string;
}

/** `there`: the folder has a project already, and it stays as it is. */
export type Begun = 'kept' | 'there' | 'not-text';

/** How a session begins: the one that is running or a first one, the same conversation again, another one. */
export type Start = 'open' | 'resume' | 'new';

export interface Size {
  columns: number;
  rows: number;
}

/** What the agent of a project prints, then its end. */
export type SessionEvent = { path: string; data: string } | { path: string; ended: true };

/** What it printed so far, in a terminal of this size. */
export interface Printed {
  data: string;
  size: Size;
  isOver: boolean;
}

/** Where the interface leaves room for a page, in the window. */
export interface Room {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The same page, in the width of a computer and of a phone. */
export interface Places {
  desktop: Room;
  phone: Room;
}

/**
 * `leave`: they say no to a site. `desktop`, `phone`: the keyboard goes in that page. `look`: they are on the tab. `see`,
 * `skip`: they open the page that the agent asked for, or not.
 */
export type PreviewAct =
  'back' | 'reload' | 'leave' | 'copy' | 'outside' | 'desktop' | 'phone' | 'look' | 'see' | 'skip';

export interface PreviewSeen {
  /** Nothing before the first page. */
  address: string;
  /** `asks`: the person has not said yes to this site. `refused`: it does not let itself be shown. */
  status: 'empty' | 'loading' | 'shown' | 'asks' | 'refused' | 'failed';
  /** The sites that the person is asked about: the one of the page, or the ones that it loads something from. */
  sites: string[];
  /** The ones that they said yes to in this project: they can take it back. */
  allowed: string[];
  /** They had said yes to some, and the app cannot tell that it kept them: they are asked again. */
  isStrange?: boolean;
  canGoBack: boolean;
  /** The page that the agent asked them to look at, or nothing. It is not loaded before they open it. */
  wanted: string;
}

/** Where the product answers on this computer, and who goes in it. The passwords stay out of the interface. */
export interface DemoSeen {
  /** One of the addresses answers. */
  isUp: boolean;
  /** The first one that has a page to show. A port that is open does not say it. */
  page?: string;
  addresses: { name: string; address: string }[];
  accounts: { role: string; login: string }[];
  canSignIn: boolean;
}

/** `outside`: in the browser. */
export type DemoAct = 'copy-address' | 'outside' | 'copy-login' | 'copy-password' | 'sign-in';

/** A way to tell the person, that a pack brings. `command`: what would run, whole. */
export interface ChannelSeen {
  id: string;
  /** In each language of its pack. */
  label: Record<string, string>;
  command: string[];
}

/** What went on without the person in a project, for them to read, to change, and to sign. */
export interface WithoutSeen {
  /** They want to be waited for: nothing goes on without them any more. */
  waits: boolean;
  all: Without[];
  /** The stages behind that nobody signed. */
  unsigned: number[];
}

/** The one that they chose, as they read it. */
export type ChannelChosen = Pick<ChannelSeen, 'id' | 'command'>;

export interface AwaySeen {
  /** When they stepped away. Missing when they are there. */
  since?: string;
  channels: ChannelSeen[];
  /** The one that they chose. */
  channel?: string;
  /** The one that they chose is not the same any more: it is not used. */
  isGone?: true;
  /** The last notification did not leave. */
  hasFailed?: true;
  /** What leaves for two questions, in the language of the app: they can change it while they read. */
  sample: Record<Language, string>;
}

/** What the preload script gives the interface, under `window.dummyProof`. */
export interface Bridge {
  readSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  readAlerts(): Promise<Alerts>;
  saveAlerts(alerts: Alerts): Promise<void>;
  /** `isStrange`: a status line is there, and the app cannot tell that it kept it. It does not run. */
  readCosts(): Promise<{ costs: CostSettings; isStrange: boolean }>;
  saveCosts(costs: CostSettings): Promise<void>;
  gauges(path: string): Promise<GaugesSeen>;
  /** What the costs of the projects say of each choice. */
  measuredCosts(): Promise<Measured>;
  models(path: string): Promise<ModelsSeen>;
  saveModels(path: string, chosen: ModelsChosen): Promise<void>;
  /** Has the agent start again with what is chosen, and go on with its conversation. Says no when it is at work. */
  changeSession(path: string): Promise<boolean>;
  /** They approved the hooks in the agent of this project: it starts again, and works from now on. */
  approveHooks(path: string): Promise<void>;
  /** The gauges of a project say something else. */
  onGauges(listener: (path: string) => void): void;
  /** Something happened in a project that was opened since the app started. */
  onSignal(listener: (path: string, signal: Signal) => void): void;
  /** The person came back by a notification: this project is the one to show. */
  onShow(listener: (path: string) => void): void;
  /** The version of the app. */
  version(): Promise<string>;
  /** The gates in option of a project. */
  gates(path: string): Promise<GateSeen[]>;
  detectAgent(): Promise<Agent>;
  listProjects(): Promise<Project[]>;
  /** Opens the picker of the system. Nothing comes back when the person closes it. */
  chooseFolder(): Promise<Chosen | undefined>;
  /** What a folder of the list holds, when it was never opened here. */
  lookAtFolder(path: string): Promise<Chosen>;
  /** Opens the picker of the system, and puts the projects of the folder that they point at in the list. */
  addProjects(): Promise<Added | undefined>;
  chooseBrief(): Promise<string | undefined>;
  /**
   * Starts a project in a folder that has none, and keeps there what the person came with: the words they typed, as they
   * are, and the file they chose. Nothing is written when that file is neither a text nor a PDF. `after`: what they said
   * they would have the agent take after, and are about to choose. `adopts`: they take on the code that is there.
   */
  beginProject(
    path: string,
    idea: string,
    brief?: string,
    after?: ReadingFor,
    adopts?: boolean,
  ): Promise<Begun>;
  /** What the page says of a folder that has code, for who wants to work in it at once. Nothing is written. */
  entry(path: string): Promise<Entry | undefined>;
  /** They have signed that page: the project is at the development, and its first stages are taken as they are. */
  enterProject(path: string, given: Entering): Promise<Outcome | 'there'>;
  /** They want something changed, in a sentence: the agent proposes a small batch. */
  wantChange(path: string, words: string): Promise<Outcome>;
  /** The small batch that waits for them, or nothing. */
  small(path: string): Promise<SmallProposed | undefined>;
  /** They start the one that they had in front of them. */
  acceptSmall(path: string, print: string): Promise<Outcome>;
  /** They do not want it. `words`: how they want it instead. */
  leaveSmall(path: string, print: string, words?: string): Promise<Outcome>;
  /** They want the small batch at work reviewed, or they give it up. */
  reviewSmall(path: string, batch: string): Promise<Outcome>;
  dropSmall(path: string, batch: string): Promise<Outcome>;
  /** Passes the go-live, and goes to the next stage: nothing goes online from here. */
  skipOnline(path: string): Promise<Outcome>;
  /** Has the app run what the delivery stands on, in a project that is led one change after the other. They sign after it. */
  prepareDelivery(path: string): Promise<Outcome>;
  /** The small batches, the last one first. */
  smallBatches(path: string): Promise<SmallDone[]>;
  /** They lead a project that was taken as it is through every stage, from the first one. */
  catchUp(path: string): Promise<Outcome>;
  /** Opens a folder the person chose, now or before. `agent`: who works on it, for one that was never opened here. */
  openProject(path: string, agent?: AgentName): Promise<Project>;
  /** Takes it off the list, and ends its agent. Nothing is erased in its folder. */
  forgetProject(path: string): Promise<void>;
  /** What this project brings and would have run, that the person has not agreed to. */
  waiting(path: string): Promise<Waiting | undefined>;
  /** Agrees to what was shown. Says no when it is not the same any more. */
  agree(path: string, print: string): Promise<boolean>;
  /** What says to be of the person, and was not done from here. Nothing when all of it was. */
  strangers(path: string): Promise<StrangersSeen | undefined>;
  /** Takes on what was shown, or leaves it out. */
  answerStrangers(path: string, print: string, isTaken: boolean): Promise<Outcome>;
  /** The gate at work, or the one of a stage. Nothing when the project has none yet. */
  checklist(path: string, stage?: number): Promise<Checklist | undefined>;
  /** What the last run of a box printed, as it is. Nothing when it is not on this machine any more. */
  output(path: string, place: Place, box: string): Promise<string | undefined>;
  /** What runs and what ran, and what the one that is open says up to now. */
  logs(path: string, open?: string): Promise<Logs | undefined>;
  /** What has changed, since when, and all the files. `open`: the one that is read, to know when it is another one. */
  files(path: string, since?: string, open?: string): Promise<FilesSeen | undefined>;
  /** What a file says, and what it said then. `isShown`: they want to see one that keeps keys. */
  file(path: string, name: string, since?: string, isShown?: boolean): Promise<FileOpened | undefined>;
  /** How many files the batch at work has changed, or are in no commit. */
  filesChanged(path: string): Promise<number>;
  /** Shows a file in its folder, with the program of the system. Nothing opens it. */
  revealFile(path: string, name: string): Promise<boolean>;
  /** What the review found in a batch, the closed ones too. */
  findings(path: string, place: Place): Promise<Finding[]>;
  /**
   * Signs the gate of the stage that was shown, and goes to the next one. Says no when it has changed since, and fails
   * without a signature when the next stage cannot be opened.
   */
  signStage(path: string, print: string): Promise<Signing>;
  asked(path: string): Promise<Asked>;
  /** Where the project is, read again at this instant. Nothing is written, and the agent is not asked. */
  where(path: string): Promise<Where | undefined>;
  /** Records the answers, each one a ruling, and tells the agent. All of them, or none: then it can say which one is refused. */
  rule(path: string, answers: Given[]): Promise<Outcome | RefusedAnswer>;
  identity(path: string): Promise<Identity | undefined>;
  /** Writes one field of the identity sheet, from the words of the person. */
  fillField(path: string, field: IdentityField, words: string): Promise<Outcome>;
  /** Takes what is usual for all the fields that wait. */
  keepUsual(path: string): Promise<Outcome>;
  /** Makes the folder a repository, with the address they were shown. Nothing is committed. */
  makeRepository(path: string, remote?: string): Promise<Outcome>;
  /** The files the project would start with, once its identity sheet is complete. Nothing after the kickoff. */
  kit(path: string, holder: string): Promise<Kit | undefined>;
  /** Writes the files that are approved, as they were shown, and no other. */
  approveKit(path: string, approval: Approval): Promise<Outcome>;
  /** Commits what was approved, with this message to the last sign. */
  commitKit(path: string, message: string): Promise<Outcome>;
  /** Opens the picker of the system, for the license the person brings. Nothing comes back when they close it. */
  chooseLicense(path: string): Promise<Outcome | undefined>;
  /** The files a box asks the person to sign, as they are now. Nothing without a project there. */
  toSign(path: string, place: Place, box: string): Promise<ToSign | undefined>;
  /** The proposals of the agent. Nothing without a project there. */
  delivery(path: string): Promise<DeliverySeen | undefined>;
  /** `brief`: with what the person had said at the kickoff. */
  makeDelivery(path: string, brief: boolean): Promise<Delivering>;
  /** Opens the page of the record in a window of its own, at one of its parts. */
  showDelivery(path: string, part?: Part): Promise<void>;
  /** Shows the file to give in the folders of the system. */
  revealDelivery(path: string): Promise<void>;
  /** The page that the person looks at in the app. */
  preview(path: string): Promise<PreviewSeen>;
  /** Opens a page, from its address as it was written. Says no when it is not one. */
  openPreview(path: string, address: string): Promise<boolean>;
  /** Says where the page goes on screen, or that it is not on it. */
  placePreview(path: string, places?: Places): Promise<void>;
  actOnPreview(path: string, act: PreviewAct): Promise<void>;
  /** The person says yes to a site that the page asked for, in this project. */
  allowSite(path: string, site: string): Promise<void>;
  /** What the site left goes with it, and the page is loaded again when it can have taken something from it. */
  takeBackSite(path: string, site: string): Promise<void>;
  onPreview(listener: (path: string, seen: PreviewSeen) => void): void;
  /** Nothing as long as the agent has said nothing of it. */
  demo(path: string): Promise<DemoSeen | undefined>;
  /** On an address by its name, or on an account by its role. Says whether it was done. */
  actOnDemo(path: string, act: DemoAct, name: string): Promise<boolean>;
  /** What the agent says of a defect of the app, and its correction. */
  defect(path: string): Promise<DefectSeen | undefined>;
  /** Opens the page of the repository in their browser, with the report as they have it. They send it there. */
  sendDefect(path: string, report: DefectGiven): Promise<DefectSent>;
  leaveDefect(path: string): Promise<Outcome>;
  /** They choose the folder where the agent corrects a copy of the app. Nothing when they gave it up. */
  correctDefect(path: string): Promise<Outcome | undefined>;
  /** The correction is opened in the repository with their account, or left. */
  answerCorrection(path: string, isToOpen: boolean): Promise<Outcome>;
  /** Where a rule goes, and the one that waits for them. */
  keeping(path: string): Promise<Keeping | undefined>;
  /** They want something kept as a rule: the agent proposes it. */
  remember(path: string, remark: RemarkGiven): Promise<Outcome>;
  /** They name the document of the rules of all their projects. Nothing when they gave it up. */
  chooseRules(): Promise<Outcome | undefined>;
  /** Their word on the rule they read. */
  answerRule(
    path: string,
    answer: { print: string; isKept: boolean; hasBox: boolean },
  ): Promise<RuleAnswered>;
  /** Takes the page that is on screen, beside the ones taken before. Nothing when no page is there. */
  takePage(path: string): Promise<PageTaken[] | undefined>;
  /** The person gives up the pages they took. */
  dropPages(path: string): Promise<void>;
  /** Writes the report of what they pinned on these pages, and has the agent plan it. */
  sendCorrections(path: string, pins: Pin[]): Promise<Outcome>;
  /** The reports that they sent, the last one first. */
  reports(path: string): Promise<ReportSeen[]>;
  /** Takes points out of a report, and tells the agent. */
  takeOut(path: string, batch: string, ids: string[]): Promise<Outcome>;
  mockups(path: string): Promise<ToChoose | undefined>;
  /** Keeps what they chose, then makes the images of it. An element that is not named stays as it was. */
  chooseMockups(path: string, choices: Choice[]): Promise<Outcome>;
  /** Lets the person choose files of theirs for a logo, or for an icon. Nothing when they chose none. */
  bringLogos(path: string, element: string): Promise<LogosBrought | undefined>;
  /** The screens of the batch at work. Nothing without one. */
  screens(path: string): Promise<ToSee | undefined>;
  /** What they say of the images they had in front of them, screen by screen. Nothing means that they are right. */
  lookAt(path: string, print: string, remarks: { screen: string; text: string }[]): Promise<Outcome>;
  /** Has the app try again, once the product is started or repaired. */
  takeScreens(path: string): Promise<Outcome>;
  /** What stands in the project until something else follows, or the line where its register is not one any more. */
  workarounds(path: string): Promise<Standing[] | { line: number } | undefined>;
  /** Looks whether what each workaround waits for has come, with the programs that the person has agreed to. */
  lookUp(path: string): Promise<Outcome>;
  /**
   * Has the agent look whether the check of a workaround holds now, or propose a batch that removes one that is ready to
   * go: it is marked as long as nobody has looked. Or takes the mark off, once the person has looked.
   */
  checkWorkaround(path: string, id: string, isToCheck: boolean): Promise<Outcome>;
  /** `picked`: the records that are ticked. Nothing without a project there. */
  records(path: string, picked: string[]): Promise<Board | undefined>;
  /** Accepts records as they had them in front of them, each with its mark. All of them, or none. */
  acceptRecords(path: string, records: Record<string, string>): Promise<Outcome>;
  /** Refuses a change of decision, with the records that come with it alone, and says why. Nothing else moves. */
  refuseChange(path: string, records: Record<string, string>, reason: string): Promise<Outcome>;
  /** Starts batches, one after the other. The next one starts by itself, once the gate of the one before is open. */
  runBatches(path: string, batches: string[]): Promise<Outcome>;
  /** No other batch starts after the one at work. */
  stopAfter(path: string): Promise<Outcome>;
  /** Puts the files back as a batch left them, in a new commit. `undone`: the batches they were told that this undoes. */
  returnTo(path: string, batch: string, undone: string[]): Promise<Outcome>;
  /** Signs a box for the files they had in front of them. `print`: their mark. */
  signBox(path: string, place: Place, box: string, print: string): Promise<Outcome>;
  /** Opens the picker of the system, for an image of what they saw. Nothing comes back when they close it. */
  joinImage(path: string, place: Place, box: string): Promise<Outcome | undefined>;
  removeJoined(path: string, place: Place, box: string, image: string): Promise<Outcome>;
  /** Takes the page of this address, that they read on the button, and joins its images. No other address is opened. */
  takeSite(path: string, place: Place, box: string, address: string): Promise<SiteTaken>;
  /** The card of the project. Nothing before it is written. */
  showcase(path: string): Promise<ShowcaseSeen | undefined>;
  /** Writes the badges in the README, as they read them. */
  writeBadges(path: string, print: string): Promise<Outcome>;
  /** What the identity sheet says the agent reads out of the project, and what the person opened of it here. */
  readings(path: string): Promise<Reading[]>;
  /** Opens the picker of the system, for what the agent can read. Nothing comes back when they close it. */
  chooseReading(path: string, as: ReadingFor, what: Picked): Promise<Outcome | undefined>;
  closeReading(path: string, name: string): Promise<Outcome>;
  /** Asks the agent for another version of the files. Says no when it is not reading a message. */
  askAboutKit(path: string, words: string): Promise<boolean>;
  /**
   * Lets a box or a file go for a reason, or refuses to without one. `seen` is when the last proof on screen was
   * taken. Says no when it is not the same any more.
   */
  answerWaiver(path: string, id: string, seen: string, reason?: string): Promise<Outcome>;
  connections(path: string): Promise<Connections>;
  /** The state of a project has changed, whoever wrote it. */
  onProject(listener: (path: string) => void): void;
  /** Says whether there is an agent to start. */
  startSession(path: string, how: Start, size: Size): Promise<boolean>;
  resizeSession(path: string, size: Size): Promise<void>;
  /** The keys of the person, as they press them. */
  typeInSession(path: string, keys: string): Promise<void>;
  /** Types a text for the person and validates it, as one message. Says whether the agent was reading one. */
  sendToSession(path: string, text: string): Promise<boolean>;
  buttons(path: string): Promise<Buttons>;
  /** Types the message of a button, and validates it. Says no when the agent is not reading one. */
  pressInSession(path: string, button: Quick): Promise<boolean>;
  /** Has the agent propose what to write to the one of another project. Says no when it is not reading a message. */
  askForMessage(path: string, to: string): Promise<boolean>;
  /** What it proposed since then. */
  proposedMessage(path: string, to: string): Promise<string | undefined>;
  /** Types it in the other terminal, with who it comes from. Nothing goes without this. */
  sendMessage(path: string, to: string, text: string): Promise<Sent>;
  /** What went and what came, until the person closes it. */
  messages(path: string): Promise<Mail[]>;
  /** What was decided while the person had said nothing. */
  without(path: string): Promise<WithoutSeen | undefined>;
  /** Whether the project waits for them at each step. */
  setPace(path: string, waits: boolean): Promise<Outcome>;
  /** Signs stages that went on without them: `print` is the mark of each gate as they read it. */
  signLate(path: string, stages: { stage: number; print: string }[]): Promise<Outcome>;
  /** They want something else than what was decided: `about` is what they read, and `words` what they say. */
  wantInstead(path: string, wanted: { id: string; about: string; words: string }): Promise<Outcome>;
  /** Whether the person is away, and how they are told. */
  away(path: string): Promise<AwaySeen>;
  /** They step away: the agent goes on with what does not need them. `channel`: how they are told, or nothing. */
  stepAway(path: string, channel?: ChannelChosen): Promise<Outcome>;
  /** They are back. Says what went on without them. */
  comeBack(path: string): Promise<Meanwhile | undefined>;
  closeMessage(path: string, id: string): Promise<void>;
  /** Interrupts the turn of the agent. Its session goes on. */
  stopSession(path: string): Promise<void>;
  /** What it printed so far, for a window that did not hear it. Nothing when no agent was started. */
  printedInSession(path: string): Promise<Printed | undefined>;
  /** Gives a project a window of its own. It comes back to the one of the app when that one is closed. */
  detachProject(path: string): Promise<void>;
  /** Puts the window of a project in front. */
  showWindow(path: string): Promise<void>;
  onSession(listener: (event: SessionEvent) => void): void;
}
