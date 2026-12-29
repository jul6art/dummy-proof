import { isLeft } from './breakdown.ts';
import type { Place } from './checklist.ts';
import { type BoxSeen, gateOf } from './gate.ts';
import { git } from './git.ts';
import { isFree } from './pace.ts';
import type { Project } from './project.ts';
import { type Pending, pendingOf } from './questions.ts';
import { runningOf } from './running.ts';
import { inOneReading } from './shared.ts';
import { isAsIs, isDaily } from './small.ts';
import { type BatchStatus, placeAtWork, readState } from './state.ts';
import { isInside, turnOf } from './turn.ts';

/** What was committed last, and what was not. */
export interface Repository {
  commit?: { id: string; at: string; subject: string };
  /** The files that are not committed as they are. */
  changed: number;
  /** The commits that are not pushed. Absent without a branch to push to. */
  ahead?: number;
}

/** Where a project is, read at this instant. */
export interface Where {
  status: 'working' | 'waiting' | 'blocked' | 'done';
  /**
   * What it waits for: a permission the agent asks in its terminal, an answer of any other kind, the signature of the
   * stage, a batch that they start, what they want changed next, a message to go on, or an agent.
   */
  for?: 'permission' | 'answer' | 'signature' | 'batch' | 'change' | 'message' | 'agent';
  since?: string;
  stage: number;
  place: Place;
  /** Its first stages were taken as they were: none of them is done. */
  isAsIs?: true;
  /** The batch at work is one change that they asked for. */
  small?: { title: string };
  batches: { id: string; status: BatchStatus }[];
  /** The gate at work. */
  boxes: BoxSeen[];
  strays: string[];
  pending: Pending[];
  /** Nothing is missing, and the stage waits for its signature. Never in a project that goes on without it. */
  isToSign: boolean;
  running?: { place: Place; box: string; at: string };
  repository?: Repository;
}

async function repositoryOf(root: string): Promise<Repository | undefined> {
  const seen = await git(
    root,
    'status',
    '--porcelain=v2',
    '--branch',
    '-z',
    '--untracked-files=all',
    '--',
    '.',
    // Written at each step: it would never be all committed.
    ':(exclude).dummy-proof',
  );
  if (seen === undefined) return undefined;
  let changed = 0;
  let ahead: number | undefined;
  const lines = seen.split('\0');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (line.startsWith('# branch.ab ')) ahead = Number(/\+(\d+)/.exec(line)?.[1]);
    if (!/^[12u?] /.test(line)) continue;
    changed++;
    // The name it had comes after.
    if (line.startsWith('2 ')) i++;
  }
  // Without the program that a setting can name to check who signed.
  const last = await git(root, 'log', '-1', '--format=%h%x00%cI%x00%s');
  const [id, at = '', subject = ''] = last?.trimEnd().split('\0') ?? [];
  return {
    ...(id ? { commit: { id, at, subject } } : {}),
    changed,
    ...(ahead === undefined ? {} : { ahead }),
  };
}

/** Where the project is. All of it is read again, and nothing is written. */
export const whereOf = (project: Project, { hasAgent = true }: { hasAgent?: boolean } = {}): Promise<Where> =>
  inOneReading(() => readWhere(project, hasAgent));

async function readWhere(project: Project, hasAgent: boolean): Promise<Where> {
  const state = await readState(project);
  const { stage, batches, blocked } = state;
  const place = placeAtWork(state);
  const [{ boxes, strays, open, small }, all, turn, running, repository] = await Promise.all([
    gateOf(project, place),
    pendingOf(project),
    turnOf(project),
    runningOf(project),
    repositoryOf(project.root),
  ]);
  // What can still change is not for them to read yet.
  const pending = all.filter(
    (one) => !('signature' in one && one.signature.early) && !('records' in one && one.records.early),
  );
  const isOver = stage === 7 && state.status === 'signed' && 'stage' in place;
  const isNext = 'stage' in place && (await isDaily(project, state));
  const areLeft = stage === 4 && batches.some(({ status }) => isLeft(status));
  // In a project that goes on alone, the app closes the stage by itself.
  const isAlone = await isFree(project.root);
  const isToSign = open && 'stage' in place && !isOver && !areLeft && !isAlone && !isNext;

  const now = (): Pick<Where, 'status' | 'for' | 'since'> => {
    if (isOver) return { status: 'done' };
    const isAtWork = hasAgent && isInside(turn);
    if (isAtWork && turn?.event === 'PermissionRequest') {
      return { status: 'waiting', for: 'permission', since: turn.at };
    }
    if (isAtWork || running) return { status: 'working' };
    // Asked since, they have something to answer: this is what unlocks it.
    const asked = pending.flatMap((one) => ('at' in one ? [one.at] : [])).sort()[0];
    if (blocked && !asked) return { status: 'blocked', since: blocked };
    const since = asked ?? (hasAgent ? turn?.at : undefined);
    // Between two batches, and with no range that goes on by itself, the person starts the next one.
    const isToStart = areLeft && 'stage' in place && !state.next?.length && (!isAlone || state.paused);
    const isTheirs = isToSign ? 'signature' : isToStart ? 'batch' : isNext && !areLeft ? 'change' : undefined;
    const by = isTheirs ?? (hasAgent && turn ? 'message' : 'agent');
    // A rule to read holds nobody.
    const why = pending.some((one) => !('rule' in one)) ? 'answer' : by;
    return { status: 'waiting', for: why, ...(since ? { since } : {}) };
  };
  return {
    ...now(),
    stage,
    place,
    ...((await isAsIs(project.root)) ? { isAsIs: true as const } : {}),
    ...(small ? { small: { title: small.title } } : {}),
    batches,
    boxes,
    strays,
    pending,
    isToSign,
    ...(running ? { running } : {}),
    ...(repository ? { repository } : {}),
  };
}
