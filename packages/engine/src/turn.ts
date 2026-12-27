import { readLines } from './files.ts';
import type { Project } from './project.ts';

/** Where the agent is in its turn, by the last thing the plugin wrote of it. */
export interface Turn {
  event: string;
  at: string;
  /** The person asked where the project is, and nothing else. */
  isQuestion: boolean;
}

const over = ['Stop', 'StopFailure', 'Interrupt', 'SessionStart', 'SessionEnd'];
const inside = ['UserPromptSubmit', 'Question', 'PermissionRequest', 'PostToolBatch'];

/** What the plugin wrote of the agent that the app started last, and when it started it. */
export async function lastSession({
  root,
}: Pick<Project, 'root'>): Promise<{ start: string; events: Record<string, unknown>[] }> {
  const events = await readLines(root, '.dummy-proof/journal.jsonl');
  const i = events.findLastIndex(({ event }) => event === 'session/start');
  return { start: String(events[i]?.at ?? ''), events: events.slice(i + 1) };
}

const sinceStart = async (project: Project) => (await lastSession(project)).events;

/**
 * How much goes on beside the agent, and would be lost with its session: agents of its own, programs, what it is to wake up
 * for. The end of a turn says all of it. In between, only the agents say when they start and when they end. The agent has
 * some for itself too, to propose the next message: their end is told, and never their start.
 */
export async function besideOf(project: Project): Promise<number> {
  let running = 0;
  const seen = new Set<unknown>();
  for (const { event, id, running: said } of await sinceStart(project)) {
    if (event === 'session/SubagentStart') {
      // Told again when it is given more to do.
      if (id === undefined || !seen.has(id)) running++;
      if (id !== undefined) seen.add(id);
    } else if (event === 'session/SubagentStop') {
      if (id === undefined || seen.delete(id)) running = Math.max(0, running - 1);
    } else if (event === 'session/Stop' && typeof said === 'number') {
      running = said;
      // The end of one was never told: under the same name, it works again.
      if (said === 0) seen.clear();
    }
  }
  return running;
}

/** Whether something was said to the agent the app started last: before that, there is no conversation to go on with. */
export async function hasTalked(project: Project): Promise<boolean> {
  return (await sinceStart(project)).some(
    ({ event, source }) =>
      event === 'session/UserPromptSubmit' || (event === 'session/SessionStart' && source === 'resume'),
  );
}

/** The turn of the agent the app started last, or nothing when nothing was written of it. */
export async function turnOf(project: Project): Promise<Turn | undefined> {
  let turn: Turn | undefined;
  for (const { event, at, type, source, asks } of await sinceStart(project)) {
    const name = String(event).replace(/^session\//, '');
    const isIdle = name === 'Notification' && type === 'idle_prompt';
    // A conversation that is made shorter starts again in the middle of a turn.
    if (name === 'SessionStart' && source === 'compact') continue;
    if (!isIdle && (name === String(event) || ![...over, ...inside].includes(name))) continue;
    // Asked by the command, or by other words for which the agent took the same skill.
    const isAsked = name === 'UserPromptSubmit' ? asks === true : turn?.isQuestion === true;
    const isQuestion = name === 'Question' || (inside.includes(name) && isAsked);
    turn = { event: name, at: String(at), isQuestion };
  }
  return turn;
}

/**
 * What the agent does: it reads a message, it works, or it asks for a permission in its terminal. There, a text and the
 * Enter key would answer in the place of the person.
 */
export type Doing = 'reading' | 'working' | 'asking' | 'unknown';

export function doingOf(turn: Turn | undefined): Doing {
  if (!turn || turn.event === 'SessionEnd') return 'unknown';
  if (turn.event === 'PermissionRequest') return 'asking';
  return isInside(turn) ? 'working' : 'reading';
}

/** Whether the agent is at work, or stopped in the middle of it by a question of its own. */
export const isInside = (turn: Turn | undefined): boolean => inside.includes(turn?.event ?? '');
