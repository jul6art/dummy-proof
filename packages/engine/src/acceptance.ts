// What the person does with the decision records: the plugin has no way here.

import { basename } from 'node:path';
import { parseDocument, stringify } from 'yaml';
import { type Amendment, amendmentsOf, boxForSpecs, type Changed, partsOfSpecs } from './amendments.ts';
import { type DecisionRecord, recordsOf, statusLine } from './breakdown.ts';
import { emptied, fileOf, format, type Place } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, read, remove, wholly, write } from './files.ts';
import { log } from './gate.ts';
import { acceptancePlace, identityOf } from './identity.ts';
import { joinedTo } from './online.ts';
import type { Project } from './project.ts';
import { type Giver, theApp, thePerson } from './rulings.ts';
import { seal } from './seals.ts';
import { looksSecret } from './secrets.ts';
import { specs } from './sections.ts';
import { settle } from './settle.ts';
import { personFile, say } from './signed.ts';
import { readState, type State, writeState } from './state.ts';
import { isReferenceMoved, straysOf, takeFiles, takeReference } from './strays.ts';
import { treeOf } from './tree.ts';

const isFrench = (text: string) => /statut/i.test(statusLine.exec(text)?.[2] ?? '');

/** The text of a record with another status. It is the only line of an accepted one that changes, and the engine writes it. */
function withStatus({ path, text }: DecisionRecord, say: (isFrench: boolean, now: string) => string): string {
  const now = statusLine.exec(text)?.[3];
  if (now === undefined) throw new EngineError('damaged', `${path} has no line that says its status`);
  return text.replace(statusLine, (_, before: string) => before + say(isFrench(text), now.trimEnd()));
}

/** Refuses a change of decision that says nothing of the batches, or something that cannot be. */
function check({ path, problems, brings }: Amendment, paths: string[]): void {
  const [first] = problems;
  if (first) throw new EngineError('damaged', `${path} cannot be accepted: ${first.why}, ${first.about}`);
  const missing = brings.find((one) => !paths.includes(one));
  if (missing) throw new EngineError('changed', `${path} comes with ${missing}: they are accepted together`);
}

/** The gate of a place is empty again. What was proven, signed or waived before says nothing of it any more. */
async function emptyGate(root: string, place: Place, plan: Record<string, unknown> = {}): Promise<void> {
  const file = fileOf(place);
  const document = parseDocument((await read(root, file)) ?? '');
  emptied(document);
  for (const [key, value] of Object.entries(plan)) {
    if (value === undefined) document.delete(key);
    else document.set(key, document.createNode(value));
  }
  await write(root, file, document.toString(format));
  await seal(root, place);
}

/** Plans the batches again as the change says: the ones it opens again go through their whole gate. */
async function applyTo(project: Project, change: Amendment, state: State): Promise<State> {
  const { root } = project;
  const { path, batches, goesBack } = change;
  const { acceptance } = (await identityOf(project)).values;
  const named = [...change.reopens, ...change.adds, ...change.drops];
  for (const { id, record, needs, isFoundation, status } of batches.filter(({ id }) => named.includes(id))) {
    const place = { batch: id };
    if (change.adds.includes(id)) {
      const tests = [acceptancePlace(String(acceptance), id)];
      const plan = { batch: id, adr: record, needs, foundation: isFoundation, tests };
      await write(root, fileOf(place), stringify(plan, format));
      continue;
    }
    // Its tests are written again: they are kept once they are seen red.
    const plan = { adr: record, needs, accepted: undefined };
    // One that was at work goes on from where it started: what it had changed is not committed.
    const isOver = state.batches.some((one) => one.id === id && one.status === 'done');
    const again = { finished: undefined, reopened: path, ...(isOver ? { from: undefined } : {}) };
    await emptyGate(root, place, status === 'reopened' ? { ...plan, ...again } : plan);
  }
  const { blocked: _, next = [], ...rest } = state;
  const left = next.filter((id) => batches.some((one) => one.id === id && one.status !== 'dropped'));
  // What the stages after it had proven speaks of another product.
  for (let stage = 4; goesBack && stage <= state.stage; stage++)
    if ((await read(root, fileOf({ stage }))) !== undefined) await emptyGate(root, { stage });
  return {
    ...rest,
    stage: goesBack ? 4 : state.stage,
    status: 'open',
    batches: batches.map(({ id, status }) => ({ id, status })),
    ...(left.length > 0 ? { next: left } : {}),
  };
}

/** The gate of the stage asks the person to sign the specs, once they are written again. */
async function askForSpecs(root: string, stage: number, number: string): Promise<void> {
  const file = fileOf({ stage });
  const document = parseDocument((await read(root, file)) ?? '');
  const box = {
    id: boxForSpecs(number),
    label: {
      en: `You signed the specs again, after the ADR ${number}`,
      fr: `Vous avez signé les specs à nouveau, après l'ADR ${number}`,
    },
    expects: { type: 'signature', of: [specs] },
    status: 'empty',
  };
  document.addIn(['boxes'], document.createNode(box));
  await write(root, file, document.toString(format));
  await seal(root, { stage });
}

/**
 * Accepts decision records, as the person had them in front of them: `seen` is the mark of each one. The engine writes the
 * status in the file, then keeps the mark of what is there. All of them, or none. One that changes a decision takes effect
 * at once: the ones it replaces say so, and the batches it names go through their gate again. By the app, in a project that
 * goes on without the person, the file says that nobody has read it.
 */
export async function acceptRecords(
  project: Project,
  seen: Record<string, string>,
  by: Giver = thePerson,
): Promise<void> {
  const { root } = project;
  const paths = Object.keys(Object(seen));
  if (paths.length === 0) throw new EngineError('damaged', 'No decision record is accepted');
  await alone(root, async () => {
    const state = await readState(project);
    if (state.stage < 3)
      throw new EngineError('not-at-work', 'The decision records are accepted from the stage 3');
    const all = new Map((await recordsOf(project)).map((one) => [one.path, one]));
    const [change, other] = (await amendmentsOf(project)).filter(({ path }) => paths.includes(path));
    if (other)
      throw new EngineError('too-soon', 'One change of decision at a time: each one moves the batches');
    if (change) check(change, paths);
    const day = new Date().toISOString().slice(0, 10);
    const texts = new Map<string, string>();
    for (const path of paths) {
      const record = all.get(path);
      if (!record || record.print !== seen[path])
        throw new EngineError('changed', `${path} has changed since it was read`);
      if (record.status !== 'proposed')
        throw new EngineError('changed', `${path} is ${record.status} already`);
      const now = (isFrench: boolean) => {
        const word = isFrench ? 'Acceptée' : 'Accepted';
        const alone = isFrench ? ' par défaut' : ' by default';
        return `${word}${by === theApp ? alone : ''} — ${day}`;
      };
      texts.set(path, withStatus(record, now));
    }
    if (state.stage > 3 && paths.some((path) => path !== change?.path && !change?.brings.includes(path)))
      throw new EngineError(
        'not-at-work',
        'After the breakdown, a record is accepted when it changes something',
      );
    for (const { path, part } of change?.replaces ?? []) {
      const record = all.get(path);
      if (!record || !change) continue;
      const by = `ADR-${change.number}`;
      const whole = (isFrench: boolean) => `${isFrench ? 'Remplacée par' : 'Superseded by'} ${by} — ${day}`;
      const inPart = (isFrench: boolean, now: string) =>
        `${now} ; ${isFrench ? 'remplacée en partie par' : 'superseded in part by'} ${by} — ${day}`;
      texts.set(path, withStatus(record, part ? inPart : whole));
    }
    // The records, the word of the person, the batches and the state say the same thing, whatever happens.
    await wholly(root, async () => {
      for (const [path, text] of texts) await write(root, path, text);
      const names = [...texts.keys()];
      const records = Object.fromEntries(await treeOf(root, names));
      const at = new Date().toISOString();
      const about: Omit<Changed, 'at'> | undefined = change && {
        record: change.path,
        number: change.number,
        replaced: change.replaces.map(({ path }) => path),
        reopened: change.reopens,
        added: change.adds,
        dropped: change.drops,
        specs: change.specs,
        parts: change.specs.length > 0 ? await partsOfSpecs(root) : {},
      };
      await say(root, personFile, {
        at,
        by,
        act: 'accept',
        records,
        ...(about ? { request: `change-${about.number}`, change: about } : {}),
      });
      if (change) {
        const strays = (await straysOf(project)).size;
        const next = await applyTo(project, change, state);
        if (change.specs.length > 0) await askForSpecs(root, next.stage, change.number);
        await writeState(root, next);
        // What the stage behind had written is known. A file that nobody let go still is not.
        const isKnown = strays === 0 && !(await isReferenceMoved(root));
        if (change.goesBack && isKnown) await takeReference(project);
        else await takeFiles(project, names);
      }
    });
    // What the person joined to the gates that are empty again shows the product as it was.
    const stages = change?.goesBack ? [4, 5, 6, 7].map((stage) => ({ stage })) : [];
    for (const place of [...stages, ...(change?.reopens ?? []).map((batch) => ({ batch }))])
      await remove(root, joinedTo(place));
    await log(project, 'accepted', { records: paths });
  });
  if ((await readState(project)).stage === 3) await settle(project, { stage: 3 });
}

/** Longer, it is another decision: they say it to the agent. */
const longestReason = 400;

/**
 * Refuses a change of decision, as the person had it in front of them, with the records that come with it alone. `seen` is
 * the mark of each one. The files say so, with why, and nothing else moves: the decision before it holds.
 */
export async function refuseChange(
  project: Project,
  seen: Record<string, string>,
  why: string,
): Promise<void> {
  const { root } = project;
  const reason = typeof why === 'string' ? why.replace(/\s+/g, ' ').trim() : '';
  if (!reason || reason.length > longestReason)
    throw new EngineError('damaged', `A refusal says why, in ${longestReason} characters at most`);
  // It is written in the project, and the agent reads it.
  if (looksSecret(reason)) throw new EngineError('secret', 'This reason holds what looks like a key');
  const paths = Object.keys(Object(seen));
  await alone(root, async () => {
    if ((await readState(project)).stage < 4)
      throw new EngineError('not-at-work', 'Before the breakdown is signed, a record is written again');
    const changes = await amendmentsOf(project);
    const [change, other] = changes.filter(({ path }) => paths.includes(path));
    if (!change || other) throw new EngineError('changed', 'One change of decision is refused at a time');
    // What another one brings too still waits with it.
    const others = changes.flatMap(({ path, brings }) => (path === change.path ? [] : brings));
    const its = [change.path, ...change.brings.filter((path) => !others.includes(path))];
    if (
      its.some((path) => !paths.includes(path)) ||
      paths.some((path) => ![change.path, ...change.brings].includes(path))
    )
      throw new EngineError('changed', `${change.path} does not come with these records`);
    const all = new Map((await recordsOf(project)).map((one) => [one.path, one]));
    const day = new Date().toISOString().slice(0, 10);
    // A comment or a tag that opens in it would hide the rest of the record.
    const words = reason.replace(/<(?=[a-z/!?])/gi, '&lt;');
    const now = (isFrench: boolean) =>
      isFrench ? `Refusée — ${day} : ${words}` : `Refused — ${day}: ${words}`;
    const texts = its.map((path) => {
      const record = all.get(path);
      if (!record || record.print !== seen[path])
        throw new EngineError('changed', `${path} has changed since it was read`);
      return [path, withStatus(record, now)] as const;
    });
    await wholly(root, async () => {
      for (const [path, text] of texts) await write(root, path, text);
      await say(root, personFile, {
        at: new Date().toISOString(),
        by: 'the person',
        act: 'refuse-change',
        // By its file: two of them can have the same number, and each refusal is said.
        request: `refuse-${basename(change.path, '.md')}`,
        record: change.path,
        records: Object.fromEntries(await treeOf(root, its)),
        reason,
      });
      await takeFiles(project, its);
    });
    await log(project, 'refused', { records: its });
  });
}
