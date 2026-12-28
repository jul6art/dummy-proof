// What is in a project and does not come from the app that has it open: it was made on another computer, before the app
// signed anything, or by a program that is not the app. It counts for nothing until the person takes it on.
import { createHash } from 'node:crypto';
import { type Place, readChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone } from './files.ts';
import { follow, log } from './gate.ts';
import type { Project } from './project.ts';
import { rulingsFile } from './rulings.ts';
import { isMoved, type Moved, movedIn, seal, sealFirst } from './seals.ts';
import {
  isOurs,
  isSignedBy,
  isWatched,
  linesOf,
  ownKey,
  personFile,
  printOfLine,
  rankOf,
  say,
  startHead,
} from './signed.ts';
import { placeAtWork, readState } from './state.ts';
import { sealReference, takeReference } from './strays.ts';

/** A line that says to be of the person. */
export interface Stranger {
  print: string;
  at: string;
  /** What it says that they did: `sign`, `waive`, `answer`… */
  act: string;
  /**
   * `elsewhere`: another installation signed it. `project`: this one did, for another project. `changed`: it was signed, and is
   * not what was signed.
   */
  from: 'nobody' | 'elsewhere' | 'project' | 'changed';
  place?: Place;
  /** What it is about: a box, a file, a question. */
  about?: string;
  /** What it says in words: a reason, an answer. */
  words?: string;
}

export interface Strangers extends Moved {
  lines: Stranger[];
  /** The mark of all of it. */
  print: string;
}

/** What the app writes for itself. */
const ofApp = ['begin', 'open', 'close', 'known', 'own', 'leave'];
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);

/** What a line is about: a box, a file, the decisions that they accepted, the mockups that they kept. */
function whatIn({
  box,
  file,
  record,
  batch,
  element,
  kept,
  records,
  files,
}: Record<string, unknown>): unknown {
  const its = Object.keys(Object(records ?? kept ?? files) as object);
  const names = its.length > 5 ? [...its.slice(0, 5), `+${its.length - 5}`] : its;
  const list = names.join(', ');
  return box ?? file ?? record ?? batch ?? (element && list ? `${element}: ${list}` : list);
}

function strangerIn(line: Record<string, unknown>, isRuling: boolean): Stranger {
  const { at, act, place, reason, answer, text: said, key, signature } = line;
  const from = isSignedBy(line, ownKey()) ? 'project' : isSignedBy(line, key) ? 'elsewhere' : 'changed';
  const about = text(isRuling ? said : whatIn(line));
  const words = text(isRuling ? answer : (reason ?? said));
  return {
    print: printOfLine(line),
    at: String(at ?? ''),
    act: isRuling ? 'answer' : String(act ?? ''),
    from: signature === undefined ? 'nobody' : from,
    ...(typeof place === 'object' && place !== null ? { place: place as Place } : {}),
    ...(about === undefined ? {} : { about }),
    ...(words === undefined ? {} : { words }),
  };
}

async function readStrangers(project: Project): Promise<Strangers & { prints: string[]; after: number[] }> {
  const { root } = project;
  const [lines, prints, after]: [Stranger[], string[], number[]] = [[], [], []];
  for (const file of [personFile, rulingsFile]) {
    const { lines: all, known } = await linesOf(root, file);
    let rank = 0;
    for (const line of all) {
      if (isOurs(line, known)) rank = rankOf(line);
      const print = printOfLine(line);
      if (isOurs(line, known) || known.taken.has(print) || known.left.has(print)) continue;
      const isRuling = file === rulingsFile;
      // Nobody takes it on for the app: it says nothing here, and the person is told of what the state says without it.
      if (!isRuling && ofApp.includes(String(line.act))) continue;
      prints.push(print);
      after.push(rank);
      lines.push(strangerIn(line, isRuling));
    }
  }
  const state = await readState(project);
  const moved = await movedIn(root, state, await readChecklist(project, placeAtWork(state)));
  const print = createHash('sha256')
    .update(JSON.stringify([prints, after, moved]))
    .digest('hex');
  return { ...moved, lines, prints, after, print };
}

/** What does not come from here, for the person to read it. Nothing when all of it does. */
export async function strangersOf(project: Project): Promise<Strangers | undefined> {
  if (!isWatched()) return undefined;
  const { prints: _, after: __, ...all } = await readStrangers(project);
  return all.lines.length > 0 || isMoved(all) ? all : undefined;
}

/**
 * The person takes on what they read, as if they had done it here, or leaves it out: it says nothing, and is not shown
 * again. What the state says cannot be left out: the gate stays closed until it is taken on, or put back as it was.
 */
export async function answerStrangers(
  project: Project,
  { print: seen, isTaken }: { print: string; isTaken: boolean },
): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const {
      prints,
      after,
      print,
      lines,
      checklist,
      out = [],
      reference,
      gone = [],
    } = await readStrangers(project);
    if (print !== seen) throw new EngineError('changed', 'What does not come from here has changed');
    const state = await readState(project);
    const place = placeAtWork(state);
    // The whole state, and not only what is new in it: a line that they take on can open again what was closed here.
    const places = [
      ...Array.from({ length: state.stage + (state.status === 'signed' ? 1 : 0) }, (_, stage) => ({ stage })),
      ...state.batches.flatMap(({ id, status }) => (status === 'done' ? [{ batch: id }] : [])),
    ];
    const by = { at: new Date().toISOString(), by: 'the person' };
    if (isTaken) {
      const rest = { ...(out.length > 0 ? { out } : {}), ...(gone.length > 0 ? { gone } : {}) };
      // First, since a gate that the app opens is not over: what they take on says which ones are.
      if (checklist) await seal(root, place);
      // The one of the stage comes back once the batch at work is over: they are not asked twice.
      await sealFirst(root, { stage: state.stage });
      // From now on the batches are the ones that they see: one that goes away is told.
      const plan = state.batches.map(({ id }) => id);
      await say(root, personFile, { ...by, act: 'own', lines: prints, after, places, plan, ...rest });
      await startHead(root, [personFile, rulingsFile]);
      if (reference) await takeReference(project);
      else await sealReference(root, { isTaken });
    } else {
      await say(root, personFile, { ...by, act: 'leave', lines: prints });
    }
    // The last stage that they take on as signed is over, like the ones before it.
    if (!isTaken || state.status !== 'signed') await follow(project, place, isTaken);
    await log(project, isTaken ? 'taken-on' : 'left-out', { lines: lines.length, places });
  });
}
