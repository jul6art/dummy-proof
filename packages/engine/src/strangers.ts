// What is in a project and does not come from the app that has it open: it was made on another computer, before the app
// signed anything, or by a program that is not the app. It counts for nothing until the person takes it on.
import { createHash } from 'node:crypto';
import { type Place, readChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone } from './files.ts';
import { follow, log } from './gate.ts';
import type { Project } from './project.ts';
import { rulingsFile } from './rulings.ts';
import { isMoved, type Moved, movedIn, seal } from './seals.ts';
import { isOurs, isSignedBy, isWatched, linesOf, personFile, printOfLine, say } from './signed.ts';
import { placeAtWork, readState } from './state.ts';

/** A line that says to be of the person. */
export interface Stranger {
  print: string;
  at: string;
  /** What it says that they did: `sign`, `waive`, `answer`… */
  act: string;
  /** `elsewhere`: another installation signed it. `changed`: it was signed, and is not what was signed. */
  from: 'nobody' | 'elsewhere' | 'changed';
  place?: Place;
  /** What it is about: a box, a file, a question. */
  about?: string;
  /** What it says in words: a reason, an answer. */
  words?: string;
}

export interface Strangers extends Moved {
  lines: Stranger[];
  /** The mark of all of it, with what goes with these lines and says nothing to the person. */
  print: string;
}

/** What the app writes for itself. */
const ofApp = ['begin', 'open', 'close', 'own', 'leave'];
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);

function strangerIn(line: Record<string, unknown>, isRuling: boolean): Stranger {
  const { at, act, place, box, file, record, batch, reason, answer, text: said, key, signature } = line;
  const isSigned = isSignedBy(line, key);
  const about = text(isRuling ? said : (box ?? file ?? record ?? batch));
  const words = text(isRuling ? answer : (reason ?? said));
  return {
    print: printOfLine(line),
    at: String(at ?? ''),
    act: isRuling ? 'answer' : String(act ?? ''),
    from: isSigned ? 'elsewhere' : signature === undefined ? 'nobody' : 'changed',
    ...(typeof place === 'object' && place !== null ? { place: place as Place } : {}),
    ...(about === undefined ? {} : { about }),
    ...(words === undefined ? {} : { words }),
  };
}

async function readStrangers(project: Project): Promise<Strangers & { prints: string[] }> {
  const { root } = project;
  const [lines, prints]: [Stranger[], string[]] = [[], []];
  for (const file of [personFile, rulingsFile]) {
    const { lines: all, known } = await linesOf(root, file);
    for (const line of all) {
      const print = printOfLine(line);
      if (isOurs(line, known) || known.taken.has(print) || known.left.has(print)) continue;
      prints.push(print);
      if (!ofApp.includes(String(line.act))) lines.push(strangerIn(line, file === rulingsFile));
    }
  }
  const state = await readState(project);
  const moved = await movedIn(root, state, await readChecklist(project, placeAtWork(state)));
  const print = createHash('sha256')
    .update(JSON.stringify([prints, moved]))
    .digest('hex');
  return { ...moved, lines, prints, print };
}

/** What does not come from here, for the person to read it. Nothing when all of it does. */
export async function strangersOf(project: Project): Promise<Strangers | undefined> {
  if (!isWatched()) return undefined;
  const { prints: _, ...all } = await readStrangers(project);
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
    const { prints, print, lines, stages, batches, checklist } = await readStrangers(project);
    if (print !== seen) throw new EngineError('changed', 'What does not come from here has changed');
    const state = await readState(project);
    const place = placeAtWork(state);
    const places = [...stages.map((stage) => ({ stage })), ...batches.map((batch) => ({ batch }))];
    const by = { at: new Date().toISOString(), by: 'the person' };
    if (isTaken) {
      await say(root, personFile, { ...by, act: 'own', lines: prints, places });
      if (checklist) await seal(root, place);
    } else {
      await say(root, personFile, { ...by, act: 'leave', lines: prints });
    }
    await follow(project, place, isTaken);
    await log(project, isTaken ? 'taken-on' : 'left-out', { lines: lines.length, places });
  });
}
