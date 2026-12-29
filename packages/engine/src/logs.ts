import { access, readdir, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { type Place, placeName, readChecklist } from './checklist.ts';
import { alone, appendText, endOf, inside, read, readLines, whenFree, write } from './files.ts';
import { type BoxSeen, lastRunOf, proofIn } from './gate.ts';
import type { Project } from './project.ts';
import { runningOf } from './running.ts';
import { type Named, readNamed, stepOf, threadIn, unlocked } from './thread.ts';
import { lastSession } from './turn.ts';

/** What the engine runs, and what the agent has beside it: each with a log of its own. */
export interface Log {
  id: string;
  kind: 'proof' | 'agent' | 'program';
  /** `over` says nothing of how it went. `lost`: it is not there any more, and nobody said when it ended. */
  state: 'running' | 'passed' | 'failed' | 'over' | 'lost';
  /** When it began. For a proof that was read, when it was. */
  at: string;
  ended?: string;
  /** Of a proof: where it is, and its box as this run left it. */
  place?: Place;
  box?: BoxSeen;
  /** Of an agent, its kind. Of a program, what the agent says of it. */
  name?: string;
  /** Of an agent that ended: all that it said is there, and not its steps and its last words alone. */
  isWhole?: true;
  command?: string;
}

const raw = '.dummy-proof/proofs/raw';
const beside = `${raw}/beside.json`;
/** What is on screen of one. */
const longest = 256 * 1024;
const longestWords = 64 * 1024;
/** Of the steps of one at work, ten thousand or so. The end is what is read, for one that works for long. */
const longestSteps = 16 * longestWords;
/** The ones before are of no use: their boxes say what they were. */
const most = 30;

const isId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{1,100}$/.test(id);
const wordsOf = (id: string): string => `${raw}/agents/${id}.txt`;

interface Program {
  id: string;
  name: string;
  command?: string;
  at: string;
  ended?: string;
}
/** What the agent said was at work beside it, the last time it said it. */
interface Beside {
  at: string;
  hasAgents: boolean;
  programs: Program[];
}

const isText = (value: unknown): value is string => typeof value === 'string';

/** The file is on the disk of the project, where anybody can write in it. */
function isProgram(value: unknown): value is Program {
  const { id, name, command, at, ended } = Object(value) as Record<string, unknown>;
  return (
    isId(id) &&
    isText(name) &&
    isText(at) &&
    [command, ended].every((one) => one === undefined || isText(one))
  );
}

/** Said by the agent that was there before, it is nothing any more. */
async function besideNow({ root }: Project, start: string): Promise<Beside | undefined> {
  try {
    const { at, hasAgents, programs } = JSON.parse((await read(root, beside)) ?? '');
    const isNow = isText(at) && at >= start && Array.isArray(programs);
    return isNow ? { at, hasAgents: hasAgents === true, programs: programs.filter(isProgram) } : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps what the agent has at work beside it, as it says it at the end of a turn. */
export async function noteBeside(project: Project, tasks: unknown[]): Promise<void> {
  const at = new Date().toISOString();
  const all = tasks.map((task) => Object(task) as Record<string, unknown>).filter(({ id }) => isId(id));
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);
  await alone(project.root, async () => {
    const known = (await besideNow(project, (await lastSession(project)).start))?.programs ?? [];
    const now = all
      .filter(({ type }) => type !== 'subagent')
      .map(({ id, type, description, command }): Program => {
        const was = known.find((one) => one.id === id && !one.ended);
        const line = text(command);
        return {
          id: String(id),
          name: text(description) ?? line ?? String(type),
          ...(line ? { command: line } : {}),
          at: was?.at ?? at,
        };
      });
    const gone = known
      .filter(({ id }) => !now.some((one) => one.id === id))
      .map((one) => ({ ...one, ended: one.ended ?? at }));
    const said: Beside = {
      at,
      hasAgents: all.some(({ type }) => type === 'subagent'),
      programs: [...now, ...gone].slice(0, most),
    };
    await write(project.root, beside, JSON.stringify(said));
  });
}

/** Keeps a tool that an agent of the agent asks for, as it asks for it: the person follows it so. */
export async function noteStep({ root }: Project, id: unknown, tool: unknown, input: unknown): Promise<void> {
  if (isId(id)) await appendText(root, wordsOf(id), `${stepOf(root, tool, input)}\n`, longestSteps);
}

/**
 * Keeps what an agent of the agent said, out of the journal and out of git: all of it when the file that the agent names can
 * be read, and its last words after its steps when it cannot. Says which. The ones of before the session go.
 */
export async function noteWords(
  { root }: Project,
  id: unknown,
  words: unknown,
  named?: Named,
): Promise<boolean> {
  if (!isId(id)) return false;
  const last = typeof words === 'string' ? unlocked(words) : '';
  const whole = threadIn(root, (named && (await readNamed(id, named))) ?? '');
  const steps = whole ?? ((await endOf(root, wordsOf(id), longestWords)) ?? '').trim();
  // The file is written a little after what happens: the last words can be missing there.
  const all = steps.endsWith(last) ? steps : [steps, last].filter(Boolean).join('\n\n');
  if (!all) return false;
  // The end is what they look for.
  const isCut = all.length > longestWords;
  await write(root, wordsOf(id), isCut ? `…\n\n${all.slice(3 - longestWords)}` : all);
  // Windows is a little late when it dates a file.
  const start = Date.parse((await lastSession({ root })).start) - 1_000;
  const folder = await inside(root, dirname(wordsOf(id)));
  for (const name of await readdir(folder)) {
    const file = join(folder, name);
    if ((await stat(file)).mtimeMs < start) await whenFree(() => rm(file, { force: true }));
  }
  return whole !== undefined;
}

const proofId = (place: Place, box: string): string => `proof:${placeName(place)}/${box}`;

/** The last run of each box, the last one first. */
async function proofsOf(project: Project): Promise<Log[]> {
  const { root } = project;
  const now = await runningOf(project);
  const found: Log[] = [];
  const known = new Set<string>();
  const seenAt = async (place: Place, id: string) => {
    const checklist = await readChecklist(project, place).catch(() => undefined);
    const box = checklist?.boxes.find((one) => one.id === id);
    return box && { box, since: checklist?.since ?? '' };
  };
  if (now) {
    const one = await seenAt(now.place, now.box);
    const id = proofId(now.place, now.box);
    known.add(id);
    if (one) found.push({ id, kind: 'proof', state: 'running', at: now.at, place: now.place, box: one.box });
  }
  for (const line of (await readLines(root, '.dummy-proof/journal.jsonl')).toReversed()) {
    if (found.length >= most) break;
    const { event, place: where, box: name, proof: file, at } = line;
    if (!['ticked', 'ticked-again', 'refused'].includes(String(event)) || typeof name !== 'string') continue;
    const place = Object(where) as Place;
    let id: string;
    let output: string;
    let attempt: string;
    try {
      id = proofId(place, name);
      ({ output, attempt } = lastRunOf(place, name));
    } catch {
      continue;
    }
    if (known.has(id)) continue;
    known.add(id);
    // One that ran nothing has printed nothing.
    const isThere = await access(await inside(root, output)).then(
      () => true,
      () => false,
    );
    const one = isThere ? await seenAt(place, name) : undefined;
    if (!one) continue;
    const isPassed = event !== 'refused';
    const path = isPassed ? `.dummy-proof/proofs/${String(file)}.yaml` : attempt;
    const last = await proofIn(root, path, place, one.box, one.since);
    const { proof: _, ...box } = one.box;
    found.push({
      id,
      kind: 'proof',
      state: isPassed ? 'passed' : 'failed',
      at: String(at),
      place,
      box: { ...box, status: isPassed ? 'ticked' : 'empty', ...(last ? { last } : {}) },
    });
  }
  return found;
}

function agentsOf(events: Record<string, unknown>[], said: Beside | undefined, hasAgent: boolean): Log[] {
  const all = new Map<string, Log>();
  for (const { event, agent, id, at } of events) {
    if (!isId(id)) continue;
    const before = all.get(id);
    if (event === 'session/SubagentStart') {
      all.delete(id);
      const name = String(agent ?? '');
      all.set(id, { id: `agent:${id}`, kind: 'agent', state: 'running', at: String(at), name });
    } else if (event === 'session/SubagentStop' && before)
      all.set(id, { ...before, state: 'over', ended: String(at) });
    else if (event === 'session/whole' && before) all.set(id, { ...before, isWhole: true });
  }
  return [...all.values()].toReversed().map((one) => {
    const isGone = !hasAgent || (said !== undefined && !said.hasAgents && said.at > one.at);
    return one.state === 'running' && isGone ? { ...one, state: 'lost' } : one;
  });
}

/** What runs and what ran, the proofs first, and what the agent that is there has beside it. */
export async function logsOf(project: Project, { hasAgent }: { hasAgent: boolean }): Promise<Log[]> {
  const { start, events } = await lastSession(project);
  const said = await besideNow(project, start);
  const programs = (said?.programs ?? []).map(
    ({ id, name, command, at, ended }): Log => ({
      id: `program:${id}`,
      kind: 'program',
      state: ended || !hasAgent ? 'over' : 'running',
      at,
      name,
      ...(command ? { command } : {}),
      ...(ended ? { ended } : {}),
    }),
  );
  return [...(await proofsOf(project)), ...agentsOf(events, said, hasAgent), ...programs];
}

/** What one of them says, up to now. Nothing when nobody kept it. */
export async function logText({ root }: Project, { id, kind, place, box }: Log): Promise<string | undefined> {
  if (kind === 'proof' && place && box) return endOf(root, lastRunOf(place, box.id).output, longest);
  return kind === 'agent' ? endOf(root, wordsOf(id.slice('agent:'.length)), longest) : undefined;
}
