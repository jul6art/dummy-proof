import { isDeepStrictEqual } from 'node:util';
import { parse, stringify } from 'yaml';
import { fileOf, format } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, read, remove, write } from './files.ts';
import { log } from './gate.ts';
import { acceptancePlace, identityOf } from './identity.ts';
import type { Project } from './project.ts';
import { saidIn } from './signed.ts';
import { smallIn } from './small.ts';
import { type BatchStatus, checkName, readState, writeState } from './state.ts';
import { filesAt, treeOf } from './tree.ts';

/** Where the decision records are, and the name each one has. */
export const recordsFolder = 'docs/adr';
const recordName = /^docs\/adr\/(\d{3,6})-[^/\\]+\.md$/;
const most = 200;

/** A batch as the agent plans it. */
export interface BatchToPlan {
  id: string;
  /** Its decision record, a path of the project. */
  record: string;
  /** The batches that are done before it. */
  needs: string[];
  /** The first one: what the others are built on, and tested with. */
  isFoundation: boolean;
}

/** A batch as it is planned, with the files of its acceptance tests that are there. */
export interface BatchSeen extends BatchToPlan {
  status: BatchStatus;
  tests: string[];
  /** The ones that were there when the person signed the breakdown: these do not change any more. */
  accepted?: string[];
  /** The decision record that had it opened again, until it is done. */
  reopenedBy?: string;
  /** One change that the person asked for, and that is in no breakdown: its record is the sheet of the change. */
  isSmall?: true;
}

export type RecordStatus = 'proposed' | 'accepted' | 'done' | 'superseded' | 'refused';

/** A decision record, as the person reads it on the board. */
export interface DecisionRecord {
  path: string;
  number: string;
  title: string;
  status: RecordStatus;
  batch?: string;
  needs: string[];
  /** The record that replaces it, or the ones that replace one of its decisions. */
  replacedBy?: string[];
  /** Why the person refused it. */
  reason?: string;
  /** How many acceptance tests it lists. */
  tests: number;
  text: string;
  /** The mark of the file as it is here. */
  print: string;
}

function checkBatch(value: unknown): BatchToPlan {
  const { id, record, needs, isFoundation } = Object(value) as Record<string, unknown>;
  if (typeof record !== 'string' || !recordName.test(record))
    throw new EngineError('damaged', `A batch has its decision record, like "docs/adr/0001-the-base.md"`);
  if (!Array.isArray(needs) || typeof isFoundation !== 'boolean')
    throw new EngineError('damaged', 'A batch says which ones it needs, and whether it is the foundation');
  return {
    id: checkName(id),
    record,
    needs: [...new Set(needs.map((one) => checkName(one)))],
    isFoundation,
  };
}

/** The first circle found, from a batch back to itself. */
export function circleIn(batches: Pick<BatchToPlan, 'id' | 'needs'>[]): string[] | undefined {
  const needs = new Map(batches.map((one) => [one.id, one.needs]));
  const cleared = new Set<string>();
  const walk = (id: string, way: string[]): string[] | undefined => {
    if (way.includes(id)) return [...way.slice(way.indexOf(id)), id];
    if (cleared.has(id)) return undefined;
    for (const next of needs.get(id) ?? []) {
      const found = walk(next, [...way, id]);
      if (found) return found;
    }
    cleared.add(id);
    return undefined;
  };
  for (const { id } of batches) {
    const found = walk(id, []);
    if (found) return found;
  }
  return undefined;
}

/** Refuses a breakdown that could not be followed from its first batch to its last. */
function checkBreakdown(value: unknown): BatchToPlan[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > most)
    throw new EngineError('damaged', `A breakdown has from one to ${most} batches`);
  const batches = value.map(checkBatch);
  const [first, ...others] = batches;
  if (!first?.isFoundation || others.some((one) => one.isFoundation)) {
    const why =
      'what runs on this computer, the command that tests it, and something to show. Mark it so, and no other';
    throw new EngineError('damaged', `The first batch is the foundation: ${why}`);
  }
  const twice = (names: string[]) => names.find((name, i) => names.indexOf(name) < i);
  const same = twice(batches.map(({ id }) => id)) ?? twice(batches.map(({ record }) => record));
  if (same) throw new EngineError('exists', `It is there twice: ${same}`);
  const ids = batches.map(({ id }) => id);
  for (const { id, needs } of batches) {
    const unknown = needs.find((one) => !ids.includes(one));
    if (unknown) throw new EngineError('unknown', `The batch ${id} needs ${unknown}, that is not planned`);
  }
  const circle = circleIn(batches);
  if (circle)
    throw new EngineError('damaged', `These batches need each other in a circle: ${circle.join(' > ')}`);
  batches.forEach(({ id, needs }, i) => {
    const late = needs.find((one) => ids.indexOf(one) > i);
    if (late) throw new EngineError('damaged', `The batch ${id} comes before ${late}, that it needs`);
  });
  return batches;
}

/** Plans all the batches of the project, in their order, over what was planned before. Only at the breakdown. */
export async function setBreakdown(project: Project, value: unknown): Promise<string[]> {
  const { root } = project;
  const batches = checkBreakdown(value);
  return alone(root, async () => {
    const state = await readState(project);
    if (state.stage !== 3) throw new EngineError('not-at-work', 'The batches are planned at the stage 3');
    const { acceptance } = (await identityOf(project)).values;
    if (acceptance === undefined) {
      const how = 'ask it first with the tool "ask", with the field "acceptance"';
      throw new EngineError('too-soon', `Nobody has said where the acceptance tests go: ${how}`);
    }
    for (const { record } of batches)
      if (!(await read(root, record))?.trim())
        throw new EngineError('unknown', `There is no decision record ${record} yet: write it first`);
    const ids = batches.map(({ id }) => id);
    // The small ones that were made before it stay, in front of it.
    const small = await smallIn(root);
    const own = state.batches.filter(({ id }) => small.has(id));
    const others = state.batches.filter(({ id }) => !small.has(id));
    const taken = ids.find((id) => small.has(id));
    if (taken) throw new EngineError('exists', `There is a small batch ${taken} already`);
    const before = await plannedIn(root, others);
    if (isDeepStrictEqual(before, batches)) return ids;
    for (const { id, record, needs, isFoundation } of batches) {
      const tests = [acceptancePlace(String(acceptance), id)];
      const plan = { batch: id, adr: record, needs, foundation: isFoundation, tests };
      await write(root, fileOf({ batch: id }), stringify(plan, format));
    }
    for (const { id } of others) if (!ids.includes(id)) await remove(root, fileOf({ batch: id }));
    const { batch: _, blocked: __, ...rest } = state;
    await writeState(root, {
      ...rest,
      batches: [...own, ...ids.map((id) => ({ id, status: 'todo' as const }))],
    });
    await log(project, 'planned', { batches: ids });
    return ids;
  });
}

async function plannedIn(
  root: string,
  batches: { id: string }[],
): Promise<(BatchToPlan & Pick<BatchSeen, 'accepted' | 'reopenedBy'>)[]> {
  return Promise.all(
    batches.map(async ({ id }) => {
      let plan: Record<string, unknown> = {};
      try {
        plan = Object(parse((await read(root, fileOf({ batch: id }))) ?? '')) as Record<string, unknown>;
      } catch {
        // A batch whose file cannot be read has no record, and its boxes say so.
      }
      const needs = Array.isArray(plan.needs) ? plan.needs.filter((one) => typeof one === 'string') : [];
      const accepted = Array.isArray(plan.accepted) ? { accepted: plan.accepted.map(String) } : {};
      return {
        id,
        record: String(plan.adr ?? ''),
        needs,
        isFoundation: plan.foundation === true,
        ...accepted,
        ...(typeof plan.reopened === 'string' ? { reopenedBy: plan.reopened } : {}),
      };
    }),
  );
}

/** The batches in their order, with the files of their acceptance tests. */
export async function breakdownOf(project: Pick<Project, 'root'>): Promise<BatchSeen[]> {
  const { root } = project;
  const { batches } = await readState(project as Project);
  const { acceptance } = (await identityOf(project)).values;
  const small = await smallIn(root);
  return Promise.all(
    (await plannedIn(root, batches)).map(async (one, i) => ({
      ...one,
      ...(small.has(one.id) ? { isSmall: true as const } : {}),
      status: batches[i]?.status ?? 'todo',
      tests: typeof acceptance === 'string' ? await filesAt(root, [acceptancePlace(acceptance, one.id)]) : [],
    })),
  );
}

/** The line where a record says its status, in English or in French: what is before, the word, and what follows it. */
export const statusLine: RegExp = /^([^\w\n]*(statut|status)[^\w\n]*:[^\w\n]*)(\w[^\n]*)$/im;

/** What the status of a record says of another one that replaces one of its decisions, in each language. */
const partOf = /(?:superseded in part by|remplacée en partie par) ADR-(\d+)/gi;

/** The mark of each record the person accepted last, as it was then. */
export async function acceptedIn(root: string): Promise<Map<string, string>> {
  const accepted = new Map<string, string>();
  for (const { act, records } of await saidIn(root)) {
    if (act !== 'accept') continue;
    for (const [path, print] of Object.entries(Object(records) as object))
      if (typeof print === 'string') accepted.set(path, print);
  }
  return accepted;
}

/** The records that the person refused, each with why. They stay as they are, and nothing takes their number. */
export async function refusedIn(root: string): Promise<Map<string, string>> {
  return new Map(
    (await saidIn(root)).flatMap(({ act, records, reason }) =>
      act === 'refuse-change'
        ? Object.keys(Object(records) as object).map((path): [string, string] => [path, String(reason)])
        : [],
    ),
  );
}

/** The number of a record, by its path. */
export const numberOf = (path: string): string => recordName.exec(path)?.[1] ?? '';

/**
 * Every decision record of the project. The word that a file has for its status is not believed: one that says it is
 * accepted, and that the person did not accept as it is, is proposed.
 */
export async function recordsOf(project: Pick<Project, 'root'>): Promise<DecisionRecord[]> {
  const { root } = project;
  const [accepted, refused, batches] = [
    await acceptedIn(root),
    await refusedIn(root),
    await breakdownOf(project),
  ];
  const paths = (await filesAt(root, [recordsFolder])).filter((path) => recordName.test(path)).sort();
  const marks = await treeOf(root, paths);
  const isAcceptedNow = (path?: string) => path !== undefined && accepted.get(path) === marks.get(path);
  const numbered = (number: unknown, path: string) =>
    paths.find((one) => one !== path && Number(recordName.exec(one)?.[1]) === Number(number));
  const replacing = (said: string, path: string) => numbered(/\d+/.exec(said)?.[0], path);
  /** The records that replace one of its decisions, by the end of its status. */
  const inPart = (said: string, path: string) =>
    // What a refusal says is why, in the words of the person.
    (refused.has(path) ? [] : [...said.matchAll(partOf)])
      .flatMap(([, number]) => numbered(number, path) ?? [])
      .filter(isAcceptedNow);
  return Promise.all(
    paths.map(async (path) => {
      const text = (await read(root, path)) ?? '';
      const batch = batches.find(({ record }) => record === path);
      const isAccepted = isAcceptedNow(path);
      const said = statusLine.exec(text)?.[3] ?? '';
      // What a batch is made from, or what the person accepted, is only replaced by another one that they accepted: the
      // word alone would have it forgotten, whatever was changed in it.
      const isTheirs = batch !== undefined || accepted.has(path);
      const reason = refused.get(path);
      const isOver =
        reason === undefined &&
        /^(supersed|remplac)/i.test(said) &&
        (!isTheirs || isAcceptedNow(replacing(said, path)));
      const now = isAccepted ? (batch?.status === 'done' ? 'done' : 'accepted') : 'proposed';
      const next = isOver ? [replacing(said, path) ?? []].flat() : inPart(said, path);
      const title = /^#\s+(\S.*)$/m.exec(text)?.[1]?.replace(/^ADR[-\s]?\d+\s*[—–:.-]\s*/i, '');
      return {
        path,
        number: numberOf(path),
        title: title?.trim() || path,
        status: reason !== undefined ? 'refused' : isOver ? 'superseded' : now,
        ...(reason === undefined ? {} : { reason }),
        ...(batch ? { batch: batch.id } : {}),
        needs: batch?.needs ?? [],
        ...(next.length > 0 ? { replacedBy: next } : {}),
        tests: text.match(/^\s*[-*+] \[[ xX]\] /gm)?.length ?? 0,
        text,
        print: marks.get(path) ?? '',
      };
    }),
  );
}

/** The batches to run one after the other, or the ones that cannot be, each with what it waits for. */
export type Range = { order: string[] } | { waits: { batch: string; needs: string[] }[] };

/** Whether a batch is still to be done. The person has dropped some, by a change of decision. */
export const isLeft = (status: BatchStatus): boolean => status !== 'done' && status !== 'dropped';

/** Puts the batches the person picked in the order they are done. One that is done already is left out. */
export function rangeOf(batches: Pick<BatchSeen, 'id' | 'needs' | 'status'>[], picked: string[]): Range {
  const left = batches.filter(({ status }) => isLeft(status));
  const order = left.filter(({ id }) => picked.includes(id));
  const waits = order.flatMap(({ id, needs }) => {
    const missing = needs.filter((one) => left.some(({ id }) => id === one) && !picked.includes(one));
    return missing.length > 0 ? [{ batch: id, needs: missing }] : [];
  });
  return waits.length > 0 ? { waits } : { order: order.map(({ id }) => id) };
}

const partsOf = (path: string): string[] => path.split(/[\\/.:]+/).filter(Boolean);

/** Whether what a runner says of a test names this file, one of the acceptance tests at this place: with its ending, or not. */
export function isOfFile(labels: string[], place: string, file: string): boolean {
  const before = partsOf(place.slice(0, place.lastIndexOf('/'))).length;
  const [all, own] = [partsOf(file), partsOf(file.replace(/\.[^./]+$/, '')).slice(before)];
  return labels.some((label) => {
    const parts = partsOf(label);
    if (parts.some((_, i) => own.every((part, j) => parts[i + j] === part))) return true;
    // The end of its path, as far as it is said.
    const isLong = parts.length >= all.length - before;
    return isLong && all.length >= parts.length && all.slice(-parts.length).join('/') === parts.join('/');
  });
}

/**
 * Whether a test is one of a batch, from what its runner says of it: a file, or a name with dots. It names the place of
 * the batch and the folder before it, or it is the end of the path of one of its files.
 */
export function isOfBatch(labels: string[], place: string, files: string[]): boolean {
  const folder = partsOf(place.slice(0, place.lastIndexOf('/')));
  const before = folder.at(-1);
  const [own] = partsOf(place.slice(place.lastIndexOf('/') + 1));
  if (!own) return false;
  return labels.some((label) => {
    const parts = partsOf(label);
    // As far back as it says: the same names under another folder are another suite.
    const isIn = (i: number) =>
      parts[i - 1] === before &&
      folder.toReversed().every((part, back) => i - 1 - back < 0 || parts[i - 1 - back] === part);
    if (parts.some((part, i) => i > 0 && part === own && isIn(i))) return true;
    return files.some((file) => {
      const all = partsOf(file);
      const isLong = parts.length >= all.length - folder.length;
      return isLong && all.length >= parts.length && all.slice(-parts.length).join('/') === parts.join('/');
    });
  });
}
