import { computed, Injectable, inject, signal } from '@angular/core';
import type {
  Asked,
  Bridge,
  Device,
  Given,
  Look,
  Outcome,
  Question,
  RefusedAnswer,
  Request,
  Signing,
} from '../../electron/api';
import type { PlainKey } from '../text/en';
import { optionsFor } from '../text/identity';
import { BRIDGE } from './preferences';
import { Terminals } from './terminals';

/** What the person picked and wrote, and has not recorded yet. */
export interface Draft {
  /** The rank of an option, or their own words. Empty as long as they chose nothing. */
  pick: string;
  own: string;
}

/** Two options that fit on two buttons. What it means to keep the documents out needs more room. */
export function isClosed(question: Question): boolean {
  // One of its answers lets a finding go, takes a point out, or closes a stage: its page says which one.
  if (question.findings || question.points || question.about === 'mockups') return false;
  const options = optionsFor(question);
  return (
    question.field !== 'documents' &&
    options.length === 2 &&
    options.every((one) => one.length <= 24 && !one.includes('\n'))
  );
}

const refusals: Record<Outcome, PlainKey | undefined> = {
  kept: undefined,
  changed: 'ask.changed',
  damaged: 'refused.damaged',
  secret: 'refused.secret',
  exists: 'refused.exists',
  'not-at-work': 'refused.not-at-work',
  closed: 'refused.closed',
  git: 'refused.git',
  'no-git': 'refused.no-git',
  'not-committed': 'refused.not-committed',
  unopened: 'delivery.sign.first',
  agent: 'refused.agent',
  outside: 'readings.refused.all',
  later: 'ask.later',
  words: 'refused.words',
};

/** What the person reads when nothing was written. */
export const refusalOf = (outcome: Outcome): PlainKey | undefined => refusals[outcome];

const unsigned: Record<Signing, PlainKey | undefined> = {
  signed: undefined,
  changed: 'stage.sign.failed',
  'no-pack': 'stage.sign.broken',
  later: 'stage.sign.later',
};

/** Signs a stage as it was shown, and gives why it was not taken. What was signed goes on by itself. */
export const signStage = (bridge: Bridge, path: string, print: string): Promise<PlainKey | undefined> =>
  bridge.signStage(path, print).then(
    (signing) => unsigned[signing],
    (): PlainKey => 'stage.sign.lost',
  );

const none: Asked = { waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 };

/** What the person ticked of the proposals for an element, and wrote of them. */
export interface Picked {
  kept?: readonly string[];
  remark?: string;
  /** The pins they put on the images of a screen. */
  pins?: readonly ScreenPin[];
}

/** A pin on the image of a screen, in one width and one theme. */
export interface ScreenPin {
  id: number;
  device: Device;
  theme?: Look;
  /** From the left and from the top, in pixels of the image. */
  x: number;
  y: number;
  text: string;
}

/** What the agent of the project on screen asks. What the person has begun to answer is kept when they look elsewhere. */
@Injectable({ providedIn: 'root' })
export class Requests {
  private readonly bridge = inject(BRIDGE);
  private readonly terminals = inject(Terminals);
  private readonly drafts = signal<Readonly<Record<string, Draft>>>({});
  private readonly picks = signal<Readonly<Record<string, Picked>>>({});
  private reads = 0;
  private last: Promise<void> = Promise.resolve();
  readonly asked = signal<Asked>(none);
  /** Whether something waits for them, that they can do now. */
  readonly isWaiting = computed(() => {
    const {
      waiting,
      toSign,
      toChoose,
      toAccept,
      toChange,
      toSee,
      toDeliver,
      isToStart,
      stageToSign,
      toStart,
      toKeep,
    } = this.asked();
    const count = waiting.length + toSign.length + toChoose + toAccept + toChange + (toKeep ?? 0);
    return count > 0 || !!toSee || !!toDeliver || !!isToStart || !!stageToSign || !!toStart;
  });
  /** Whether something stops until they have done it. Where nobody is waited for, few things do. */
  readonly isStopped = computed(() => {
    const { waiting, goesAlone, isToAgree, isToStart } = this.asked();
    if (isToAgree) return true;
    if (!goesAlone) return this.isWaiting();
    return !!isToStart || waiting.some((one) => 'waiver' in one || one.isLeftToThem);
  });
  readonly failure = signal<PlainKey | undefined>(undefined);
  /** Their signature is on its way: the app reads the proofs once more before it writes it. */
  readonly isSigning = signal(false);
  /** The one of their answers that had none of them recorded, until they change it. */
  readonly refused = signal<RefusedAnswer | undefined>(undefined);

  read(path: string): Promise<void> {
    this.last = this.readNow(path);
    return this.last;
  }

  private async readNow(path: string): Promise<void> {
    const read = ++this.reads;
    const asked = await this.bridge.asked(path).catch(() => none);
    // Asked again since, or for another project: the last answer is the one to show.
    if (read === this.reads) this.asked.set(asked);
  }

  /** Another project: what is on screen is of the one before. */
  clear(): void {
    this.reads++;
    this.asked.set(none);
    this.failure.set(undefined);
    this.refused.set(undefined);
  }

  /** What the person has begun for a request, or nothing when they have not touched it. */
  begunFor(id: string): Draft | undefined {
    return this.drafts()[id];
  }

  /** Nothing is chosen before the person does, not even what the agent recommends. */
  draftOf(id: string): Draft {
    return this.begunFor(id) ?? { pick: '', own: '' };
  }

  write(id: string, change: Partial<Draft>): void {
    if (this.refused()?.question === id) this.refused.set(undefined);
    this.drafts.update((drafts) => ({ ...drafts, [id]: { ...this.draftOf(id), ...change } }));
  }

  /** What they have begun to choose for an element of a project, and have not confirmed. */
  pickedFor(path: string, element: string): Picked {
    return this.picks()[JSON.stringify([path, element])] ?? {};
  }

  /** Without a change, what they had begun is over. */
  pick(path: string, element: string, change?: Picked): void {
    const before = change && this.pickedFor(path, element);
    this.picks.update((picks) => ({ ...picks, [JSON.stringify([path, element])]: { ...before, ...change } }));
  }

  /** The answer of the person to a question, word for word, or nothing yet. */
  answerTo(one: Request): string | undefined {
    if (!('question' in one)) return undefined;
    const { pick, own } = this.draftOf(one.id);
    if (pick === 'own') return own.trim() ? own : undefined;
    return pick === '' ? undefined : optionsFor(one.question)[Number(pick)];
  }

  rule(path: string, answers: Given[]): Promise<void> {
    let refused: RefusedAnswer | undefined;
    return this.act(path, async () => {
      const outcome = await this.bridge.rule(path, answers);
      if (typeof outcome === 'string') return outcome;
      refused = outcome;
      return outcome.why;
    }).then(() => {
      if (!refused) return;
      this.failure.set('ask.refused');
      this.refused.set(refused);
    });
  }

  answerWaiver(path: string, id: string, seen: string, reason?: string): Promise<void> {
    return this.act(path, () => this.bridge.answerWaiver(path, id, seen, reason));
  }

  async sign(path: string): Promise<void> {
    const { stageToSign } = this.asked();
    // Pressed twice at once, it is not drawn yet as a button that waits.
    if (!stageToSign || this.isSigning()) return;
    this.isSigning.set(true);
    this.failure.set(undefined);
    const why = await signStage(this.bridge, path, stageToSign.print);
    await this.settle(path);
    this.isSigning.set(false);
    this.failure.set(why);
  }

  /** Reads again, until nothing newer is on its way. */
  async settle(path: string): Promise<void> {
    void this.read(path);
    let last: Promise<void>;
    do {
      last = this.last;
      await last;
    } while (last !== this.last);
  }

  private async act(path: string, act: () => Promise<Outcome>): Promise<void> {
    this.failure.set(undefined);
    this.refused.set(undefined);
    const why = await act().then(refusalOf, (): PlainKey => 'ask.broken');
    this.failure.set(why);
    // Read again meanwhile, what they pressed stays on screen until the last one is there.
    await this.settle(path);
    this.terminals.resume(path);
  }
}
