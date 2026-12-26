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

/** The turn of the agent the app started last, or nothing when nothing was written of it. */
export async function turnOf({ root }: Project): Promise<Turn | undefined> {
  const events = await readLines(root, '.dummy-proof/journal.jsonl');
  let turn: Turn | undefined;
  for (const { event, at, type, source, asks } of events.slice(
    events.findLastIndex(({ event }) => event === 'session/start') + 1,
  )) {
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

/** Whether the agent is at work, or stopped in the middle of it by a question of its own. */
export const isInside = (turn: Turn | undefined): boolean => inside.includes(turn?.event ?? '');

/**
 * Whether the agent the app started reads a message, and nothing else. In the middle of a turn it could be asking for a
 * permission: a text and the Enter key would then answer in the place of the person.
 */
export async function isAtRest(project: Project): Promise<boolean> {
  const turn = await turnOf(project);
  return turn !== undefined && !isInside(turn) && turn.event !== 'SessionEnd';
}
