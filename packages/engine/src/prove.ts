import { randomBytes } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { isDeepStrictEqual, stripVTControlCharacters } from 'node:util';
import { stringify } from 'yaml';
import { isAgreed } from './agreements.ts';
import { type Box, boxOf, format, type Place, readChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { type Evidence, evidenceOf, printToSign, type Suites } from './evidence.ts';
import type { Expected } from './expected.ts';
import { alone, endOf, inside, read, remove, write } from './files.ts';
import { boxAtWork, changeBox, gateOf, lastRunOf, type Proof, proofOf, unsigned } from './gate.ts';
import { ranIn } from './junit.ts';
import { askedIn, checkOrder, takeLaunch } from './launch.ts';
import { keepNames, namesKept, reasonsOf } from './names.ts';
import { type Project, readSheet } from './project.ts';
import { lock, raw, running } from './running.ts';
import { canSign, isOfApp, signedHere } from './signed.ts';
import { keepSize } from './small.ts';
import { acceptTests } from './stages.ts';
import { checkName, readState } from './state.ts';
import { exactDigestOf, filesAt } from './tree.ts';
import { wordsOf } from './words.ts';

const written = (proof: Proof): string => stringify(proof, { ...format, aliasDuplicateObjects: false });

/** What ran in a batch that is over: how many tests, and the mark of their names. */
interface Ran {
  batch: string;
  finished: string;
  tests: number;
  names: unknown;
}

/**
 * What ran in the last finished batch, for the same box: a suite that lost some is not green. Where the person let fewer
 * of them go, the floor goes down to that number, and no lower. Where nothing was counted, the batch before still speaks.
 */
async function lastOf(project: Project, place: Place, id: string): Promise<Ran | undefined> {
  const { batches } = await readState(project);
  const all: Ran[] = [];
  for (const { id: batch, status } of batches) {
    if (status !== 'done' || ('batch' in place && place.batch === batch)) continue;
    const checklist = await readChecklist(project, { batch });
    const { boxes, since, document } = checklist;
    const box = boxes.find((one) => one.id === id);
    if (!box) continue;
    const isWaived = box.status === 'waived';
    const proof = isWaived ? undefined : await proofOf(project.root, { batch }, box, since);
    const word = isWaived
      ? (await wordsOf(project.root, { batch }, checklist)).findLast(
          ({ act, box }) => act === 'waive' && box === id,
        )
      : undefined;
    const tests = proof?.count ? ranIn(proof.count) : word?.tests;
    if (typeof tests === 'number')
      all.push({
        batch,
        finished: String(document.get('finished') ?? since),
        tests,
        names: proof?.names ?? word?.names,
      });
  }
  // The dates are written the same way: they sort as text. Of two at the same instant, the last one of the list.
  return all.reduce<Ran | undefined>(
    (last, one) => (last && one.finished < last.finished ? last : one),
    undefined,
  );
}

/** The first batch that is counted has none before it: the tests that were there when it started are not fewer at its end. */
const floorOf = async (project: Project, place: Place, id: string): Promise<number> =>
  (await lastOf(project, place, id))?.tests ?? besideIn(project, place);

/** The names of the tests that ran in the last finished batch. `boxes`: one of them is about the whole suite. */
async function namesBefore(project: Project, place: Place, boxes: Box[]): Promise<string[] | undefined> {
  const suite = boxes.find(({ expects }) => expects.type === 'tests' && expects.atLeast === 'last-batch');
  const last = suite && (await lastOf(project, place, suite.id));
  return last && namesKept(project.root, last.batch, last.names);
}

/** How many other tests were green when the ones of this batch were seen red. */
async function besideIn(project: Project, place: Place): Promise<number> {
  if (!('batch' in place)) return 0;
  const { boxes } = await gateOf(project, place);
  const red = boxes.find(({ expects }) => expects.type === 'acceptance' && expects.holds === 'red');
  return (red?.status === 'ticked' && red.last?.beside) || 0;
}

/** Whether two proofs say the same thing, whenever each one was read. */
const isSame = (one: Proof, other: Proof): boolean => {
  const bare = (proof: Proof) => written({ ...unsigned(proof), at: '' });
  return bare(one) === bare(other);
};

/**
 * Writes what was read, and ticks the box or empties it. Read again and found the same, a full box keeps its proof: the
 * person can have the gate on screen, and what they sign is what it was made of.
 */
async function record(project: Project, proof: Proof, hasRun: boolean, names?: string[]): Promise<void> {
  const { place, box: id, at } = proof;
  await changeBox(project, place, id, async (box, { since }, isFull) => {
    if (!isDeepStrictEqual(box.expects, proof.expected) || Date.parse(at) < Date.parse(since)) {
      throw new EngineError('changed', `The box ${id} has changed during its proof`);
    }
    // With the proof that has their mark, or the word of the person who lets some of them go.
    if (names && 'batch' in place) await keepNames(project.root, place.batch, names);
    if (!proof.passed) {
      await write(project.root, lastRunOf(place, id).attempt, written(proof));
      // What the person waived stays so: it is known not to be proven.
      const status = box.status === 'waived' ? 'waived' : 'empty';
      return { event: 'refused', status, ...(proof.reason ? { reason: proof.reason } : {}) };
    }
    const before = isFull && !hasRun ? await proofOf(project.root, place, box, since) : undefined;
    if (before && isSame(before, proof)) {
      // The app has read it now: it says so, in the proof that is there.
      if (canSign() && box.proof && !(await isOfApp(project.root, before)))
        await write(
          project.root,
          `.dummy-proof/proofs/${checkName(box.proof, 100)}.yaml`,
          written(await signedHere(project.root, unsigned(before))),
        );
      return undefined;
    }
    // Readable, and never the same twice.
    const name = `${id}-${at.replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
    await write(
      project.root,
      `.dummy-proof/proofs/${name}.yaml`,
      written(await signedHere(project.root, proof)),
    );
    return { event: 'ticked', status: 'ticked', proof: name };
  });
}

/** Whether a program of the project is run to prove it. The other ones are read. */
export const isRun = (expected: Expected): boolean =>
  ['tests', 'coverage', 'command', 'filled', 'acceptance'].includes(expected.type) ||
  (expected.type === 'score' && expected.command !== undefined) ||
  (expected.type === 'breakdown' && expected.holds === 'tests');

export type { Suites } from './evidence.ts';

/**
 * Proves a box of the gate at work: the engine reads what the box expects, and ticks it or says why it does not. The
 * one who asks chooses the box, never the command.
 */
export async function prove(
  project: Project,
  place: Place,
  id: string,
  {
    env = process.env,
    signal,
    suites,
  }: { env?: NodeJS.ProcessEnv; signal?: AbortSignal; suites?: Suites } = {},
): Promise<Proof> {
  const { root } = project;
  const {
    box: { expects: expected },
    checklist,
  } = await boxAtWork(project, place, id);
  const isOnce = expected.type === 'command' && expected.once === true;
  /** Asked again before it starts: stopped on its way, it waits for another word of the person. */
  const mayLaunch = async (command: string[]): Promise<boolean> => {
    const last = (await gateOf(project, place)).boxes.find((one) => one.id === id)?.last;
    if (!(await takeLaunch(project, askedIn(id, command, last)))) return false;
    const at = new Date().toISOString();
    const reason = 'not-agreed' as const;
    await record(project, { place, box: id, expected, at, passed: false, reason, command }, false);
    return true;
  };
  const work = async (stopped = signal): Promise<Proof> => {
    const at = new Date().toISOString();
    let names: string[] | undefined;
    const evidence: Evidence = await evidenceOf(root, expected, {
      env,
      ...(stopped ? { signal: stopped } : {}),
      ...(suites ? { suites } : {}),
      output: lastRunOf(place, id).output,
      tests: Object((await readSheet(root)).tests) as Record<string, unknown>,
      floor: () => floorOf(project, place, id),
      before: () => namesBefore(project, place, checklist.boxes),
      reasons: async () => ('batch' in place ? reasonsOf(root, place.batch) : []),
      keep: (all) => {
        names = all;
      },
      ...('batch' in place ? { batch: place.batch } : {}),
      redAt: async () => {
        const { boxes } = await gateOf(project, place);
        const box = boxes.find(({ expects }) => expects.type === 'acceptance' && expects.holds === 'red');
        return box?.status === 'ticked' ? box.last?.at : undefined;
      },
      isAgreed: (command) => (isOnce ? mayLaunch(command) : isAgreed(project, command)),
      isSigned: async (print) =>
        (await wordsOf(root, place, checklist)).some(
          ({ act, box, files }) => act === 'sign' && box === id && files === print,
        ),
      approved: async () => {
        const { files } =
          (await wordsOf(root, place, checklist)).findLast(({ act }) => act === 'approve') ?? {};
        return files && typeof files === 'object' ? (files as Record<string, string>) : undefined;
      },
    });
    const proof: Proof = { place, box: id, expected, at, passed: !evidence.reason, ...evidence };
    // Stopped on the way, it says nothing of the code: the box stays as it was.
    if (proof.reason !== 'cancelled') await record(project, proof, isRun(expected), names);
    const isRed = proof.passed && expected.type === 'acceptance' && expected.holds === 'red';
    // Seen red, they do not change any more.
    if (isRed && 'batch' in place) await alone(root, () => acceptTests(project, place.batch));
    await keepSize(project, place, checklist.boxes);
    return proof;
  };
  if (isOnce) {
    const { boxes } = await gateOf(project, place);
    const seen = boxes.find((one) => one.id === id);
    if (seen?.status === 'ticked' && seen.last) return seen.last;
    checkOrder(boxes, id);
  }
  if (!isRun(expected)) return work();
  // One run at a time: two of them would write the same report.
  await mkdir(await inside(root, raw), { recursive: true });
  const run = async () => {
    const mark = JSON.stringify({ place, box: id, at: new Date().toISOString() });
    await write(root, running, mark);
    const isIts = () =>
      read(root, running).then(
        (now) => now === mark,
        () => true,
      );
    // Another program can stop it: it takes the mark out. See `stopProof`.
    const stop = new AbortController();
    const watch = setInterval(() => {
      isIts().then((is) => is || stop.abort());
    }, 500);
    try {
      return await work(AbortSignal.any([stop.signal, ...(signal ? [signal] : [])]));
    } finally {
      clearInterval(watch);
      // Left there by a program that was killed, it says that the proof never came to its end.
      if (await isIts()) await remove(root, running).catch(() => {});
    }
  };
  return alone(root, run, { path: lock, wait: Number.POSITIVE_INFINITY });
}

const signatureOf = ({ id, expects }: Box): Extract<Box['expects'], { type: 'signature' }> => {
  if (expects.type === 'signature') return expects;
  throw new EngineError('unproven', `The box ${id} expects ${expects.type}, not a signature`);
};

/** The mark of what a box asks the person to sign, as it is now. The app shows the files, then signs this. */
export async function toSign(project: Project, place: Place, id: string): Promise<string> {
  const { box } = await boxAtWork(project, place, id);
  return printToSign(project.root, signatureOf(box).of);
}

/** What a box asks the person to sign, for them to read it. */
export interface ToRead {
  label: Box['label'];
  /** Without its text when it is not one, or too long to be read there. */
  files: { path: string; text?: string }[];
  /** The ones it names that are not there, and that may not be. */
  missing?: string[];
  /** The mark of these files as they are here. */
  print: string;
}

const longestText = 1024 * 1024;

/** The files a box asks the person to sign, of the gate at work or of one behind. */
export async function filesToSign({ root }: Project, place: Place, id: string): Promise<ToRead> {
  const box = boxOf(await readChecklist({ root } as Project, place), place, id);
  const { of = [], optional } = signatureOf(box);
  const [names, print] = [await filesAt(root, of), await printToSign(root, of)];
  const missing: string[] = [];
  if (optional) for (const path of of) if ((await filesAt(root, [path])).length === 0) missing.push(path);
  const files = await Promise.all(
    names.map(async (path) => {
      const text = await read(root, path, longestText).catch(() => undefined);
      return { path, ...(text === undefined || text.includes('\0') ? {} : { text }) };
    }),
  );
  // Changed meanwhile, it would be the mark of what they do not have in front of them.
  if ((await printToSign(root, of)) !== print)
    throw new EngineError('changed', `What the box ${id} is about is changing`);
  return { label: box.label, files, ...(missing.length > 0 ? { missing } : {}), print };
}

/**
 * What the last run of a box printed, for the person to read it as it is: its end, when it is long. Nothing when another
 * run has written over it: it would speak for this proof.
 */
export async function outputOf(project: Project, place: Place, id: string): Promise<string | undefined> {
  const { root } = project;
  const print = (await gateOf(project, place)).boxes.find((box) => box.id === id)?.last?.output;
  const path = lastRunOf(place, id).output;
  if (!print || (await exactDigestOf(await inside(root, path)).catch(() => undefined)) !== print)
    return undefined;
  return endOf(root, path, 256 * 1024);
}

/** The last words of what a box ran, for the one who has to repair it. They come from the project: they are data. */
export async function printedFor({ root }: Project, place: Place, id: string): Promise<string | undefined> {
  const printed = await endOf(root, lastRunOf(place, id).output, 4_000);
  return printed && stripVTControlCharacters(printed);
}
