// A decision that changes, by a new record: what this one says it does, and what stands in its way.
import { createHash } from 'node:crypto';
import {
  acceptedIn,
  type BatchSeen,
  type BatchToPlan,
  breakdownOf,
  circleIn,
  type DecisionRecord,
  numberOf,
  recordsOf,
  refusedIn,
  statusLine,
} from './breakdown.ts';
import { read, readLines } from './files.ts';
import type { Project } from './project.ts';
import { partsOf, specs, titleOf } from './sections.ts';
import { type BatchStatus, checkName, readState } from './state.ts';
import { personFile } from './words.ts';

/** The first lines of a record that changes a decision, and their names in French. */
const lines = {
  Status: 'Statut',
  Supersedes: 'Remplace',
  Reopens: 'Rouvre',
  Adds: 'Ajoute',
  Drops: 'Retire',
  Specs: 'Specs',
} as const;
type Line = keyof typeof lines;

/** What a line says, on the lines it goes on with too. Nothing when it is not there, before the first section. */
function lineIn(text: string, line: Line): string | undefined {
  const [head = ''] = text.replace(/<!--[\s\S]*?(-->|$)/g, '').split(/^## /m);
  const found = new RegExp(
    `^[^\\w\\n]*(?:${line}|${lines[line]})[^\\w\\n]*:[^\\S\\n]*(.*(?:\\n[ \\t]+(?![-*+] )\\S.*)*)`,
    'im',
  );
  return found.exec(head)?.[1];
}

const isNothing = (value: string) => /^[\W_]*(nothing|none|rien|aucune?)(?![\p{L}])/iu.test(value);

interface Named {
  name: string;
  /** What it needs from now on, that it did not need. */
  needs: string[];
  /** The number of its decision record, when it is another one. */
  number?: string;
}

const numbered = (text: string) => /(?:ADR[-\s]?|docs\/adr\/)(\d+)/i.exec(text)?.[1];

/** The names between backticks, each with what is said of it in brackets. Nothing when the line says nothing that is read. */
function namesIn(value: string | undefined): Named[] | undefined {
  if (value === undefined) return undefined;
  const found = [...value.matchAll(/`([^`\n]+)`(?:\s*\(([^)]*)\))?/g)].map(([, name = '', more = '']) => {
    const number = numbered(more);
    const needs = [...more.matchAll(/`([^`\n]+)`/g)].map(([, one = '']) => one.trim());
    return { name: name.trim(), needs, ...(number ? { number } : {}) };
  });
  return found.length > 0 || isNothing(value) ? found : undefined;
}

/** The records it replaces, each with the words of the one decision that is replaced, when it is not all of it. */
function replacedIn(value: string | undefined): { number: string; part?: string }[] | undefined {
  if (value === undefined) return undefined;
  const all = [...value.matchAll(/(?:ADR[-\s]?|docs\/adr\/)(\d+)[^\s,;()]*(?:\s*\(([^)]*)\))?/gi)];
  const found = all.map(([, number = '', more = '']) => {
    const part = more.replace(/^[\s"'`«“]+|[\s"'`»”]+$/g, '');
    return part ? { number, part } : { number };
  });
  return found.length > 0 || isNothing(value) ? found : undefined;
}

/** Whether a record says that it changes something: at the breakdown, the others are the ones of the batches. */
const isAmendment = (text: string): boolean =>
  (['Supersedes', 'Reopens', 'Adds', 'Drops'] as const).some((line) => lineIn(text, line) !== undefined);

/** Why a change of decision cannot be accepted, and what this is about: a name, or the line that says nothing. */
export interface Problem {
  why:
    | 'unsaid'
    | 'number'
    | 'no-record'
    | 'no-batch'
    | 'taken'
    | 'unplaced'
    | 'same-record'
    | 'circle'
    | 'foundation';
  about: string;
}

/** A batch, as it will be planned. */
export interface Planned extends BatchToPlan {
  status: BatchStatus;
}

/** A record that changes a decision, and all that it does the moment the person accepts it. */
export interface Amendment {
  path: string;
  number: string;
  title: string;
  print: string;
  /** The records it replaces, and the words of the one decision that is replaced when the rest of it stays. */
  replaces: { path: string; part?: string }[];
  reopens: string[];
  adds: string[];
  drops: string[];
  /** The sections of the specs that are written again after it. */
  specs: string[];
  /** The other records that are accepted with it: the ones of its batches. */
  brings: string[];
  /** The batches that are built on what it changes, and that it does not name. The person decides with that. */
  unnamed: string[];
  /** The project goes back to its development. */
  goesBack: boolean;
  problems: Problem[];
  batches: Planned[];
}

const same = (one: string, other: string) => Number(one) === Number(other);
const isOver = (status: BatchStatus) => status === 'dropped';
const isStarted = (status: BatchStatus) => status !== 'todo' && !isOver(status);
const union = (some: string[], others: string[]) => [...new Set([...some, ...others])];

/** Each batch after the ones it needs, and otherwise in the order they had. */
function inOrder(batches: Planned[]): Planned[] {
  const [left, placed] = [[...batches], [] as Planned[]];
  while (left.length > 0) {
    const isReady = ({ needs }: Planned) => !left.some(({ id }) => needs.includes(id));
    const i = Math.max(0, left.findIndex(isReady));
    placed.push(...left.splice(i, 1));
  }
  return placed;
}

const isName = (name: string): boolean => {
  try {
    return checkName(name) === name;
  } catch {
    return false;
  }
};

function amendmentOf(
  record: DecisionRecord,
  records: DecisionRecord[],
  batches: BatchSeen[],
  { stage, decided }: { stage: number; decided: string[] },
): Amendment {
  const { path, number, title, print, text } = record;
  const problems: Problem[] = [];
  // Two records with one number, and nobody knows which one is meant.
  if (decided.some((one) => same(numberOf(one), number)))
    problems.push({ why: 'number', about: `ADR-${number}` });
  const isFrench = Object.values(lines).some(
    (name) => name !== 'Specs' && new RegExp(`^[^\\w\\n]*${name}[^\\w\\n]*:`, 'im').test(text),
  );
  const said = <Value>(line: Line, value: Value[] | undefined): Value[] => {
    // By the name that the record has for it.
    if (!value) problems.push({ why: 'unsaid', about: isFrench ? lines[line] : line });
    return value ?? [];
  };
  said('Status', statusLine.test(text) ? [] : undefined);
  const names = (line: Line) => said(line, namesIn(lineIn(text, line)));
  const [replaced, reopened, added, dropped, sections] = [
    said('Supersedes', replacedIn(lineIn(text, 'Supersedes'))),
    names('Reopens'),
    names('Adds'),
    names('Drops'),
    names('Specs'),
  ];
  const drops = dropped.map(({ name }) => name);
  const recordAt = (one: string) => records.find((other) => same(other.number, one));

  const replaces = replaced.flatMap(({ number: one, part }): Amendment['replaces'] => {
    const found = recordAt(one);
    const isThere = found && (found.status === 'accepted' || found.status === 'done');
    const plain = (words: string) => words.replace(/\s+/g, ' ');
    if (!isThere || (part && !plain(found.text).includes(plain(part)))) {
      problems.push({ why: 'no-record', about: `ADR-${one}${part ? ` (${part})` : ''}` });
      return [];
    }
    return [{ path: found.path, ...(part ? { part } : {}) }];
  });
  const isLive = ({ id, status }: { id: string; status: BatchStatus }) =>
    !isOver(status) && !drops.includes(id);
  // Of a batch that goes, nothing is built any more.
  for (const { id, record: its } of batches)
    if (drops.includes(id) && its !== path && !replaces.some((one) => one.path === its && !one.part))
      if (records.some((one) => one.path === its && one.status !== 'superseded'))
        replaces.push({ path: its });
  const whole = replaces.filter(({ part }) => !part).map((one) => one.path);

  const brings: string[] = [];
  /** The record of a batch that is built otherwise: the one it names, or this one. */
  const recordFor = ({ number: one }: Named, otherwise: string): string => {
    if (!one) return otherwise;
    const found = recordAt(one);
    if (!found || found.status === 'superseded' || found.status === 'refused') {
      problems.push({ why: 'no-record', about: `ADR-${one}` });
      return otherwise;
    }
    if (found.status === 'proposed' && found.path !== path) brings.push(found.path);
    return found.path;
  };
  const all = union(
    batches.map(({ id }) => id),
    added.map(({ name }) => name),
  );
  for (const { needs } of [...reopened, ...added])
    for (const one of needs) if (!all.includes(one)) problems.push({ why: 'no-batch', about: one });
  for (const { name } of [...reopened, ...dropped])
    if (!batches.some(({ id }) => id === name)) problems.push({ why: 'no-batch', about: name });
  for (const { name } of reopened) if (drops.includes(name)) problems.push({ why: 'taken', about: name });

  const planned: Planned[] = batches.map(({ id, record: its, needs, isFoundation, status }) => {
    const one = { id, record: its, needs, isFoundation, status };
    if (drops.includes(id)) return { ...one, status: 'dropped' };
    const again = reopened.find(({ name }) => name === id);
    if (!again) return one;
    return {
      ...one,
      record: recordFor(again, whole.includes(its) ? path : its),
      needs: union(needs, again.needs),
      status: isStarted(status) ? 'reopened' : 'todo',
    };
  });
  for (const one of added) {
    const { name: id, needs } = one;
    if (!isName(id) || planned.some((other) => other.id === id)) {
      problems.push({ why: 'taken', about: id });
      continue;
    }
    planned.push({ id, record: recordFor(one, path), needs, isFoundation: false, status: 'todo' });
  }

  const live = planned.filter(isLive);
  for (const { id, record: its } of live)
    if (whole.includes(its)) problems.push({ why: 'unplaced', about: id });
  const twice = live.find((one, i) => live.findIndex((other) => other.record === one.record) < i);
  if (twice) problems.push({ why: 'same-record', about: twice.record });
  const circle = circleIn(planned);
  if (circle) problems.push({ why: 'circle', about: circle.join(' > ') });
  const foundation = planned.find(({ isFoundation }) => isFoundation);
  if (foundation && (isOver(foundation.status) || foundation.needs.length > 0))
    problems.push({ why: 'foundation', about: foundation.id });

  // From one to the next: what is built on a batch that is built on a changed one.
  const named = [...reopened.map(({ name }) => name), ...drops, ...added.map(({ name }) => name)];
  const touched = new Set([...reopened.map(({ name }) => name), ...drops]);
  const unnamed: string[] = [];
  if (!circle)
    for (const { id, needs, status } of inOrder(planned)) {
      const isDropped = needs.some((one) => drops.includes(one));
      if (isOver(status) || !needs.some((one) => touched.has(one))) continue;
      touched.add(id);
      if (!named.includes(id) && (isStarted(status) || isDropped)) unnamed.push(id);
    }

  const isToDo = planned.some(({ id, status }) => {
    const before = batches.find((one) => one.id === id)?.status;
    return status === 'reopened' ? before !== 'reopened' : status === 'todo' && before !== 'todo';
  });
  return {
    path,
    number,
    title,
    print,
    replaces,
    reopens: reopened.map(({ name }) => name),
    adds: added.map(({ name }) => name),
    drops,
    specs: sections.map(({ name }) => name),
    brings: union(brings, []),
    unnamed,
    goesBack: stage > 4 && isToDo,
    problems: problems.filter(
      ({ why, about }, i) => problems.findIndex((one) => one.why === why && one.about === about) === i,
    ),
    batches: circle ? planned : inOrder(planned),
  };
}

/**
 * The changes of decision that wait for the person. Once the breakdown is signed, every new record is one, but for the
 * records of the batches that another one adds.
 */
export async function amendmentsOf(project: Pick<Project, 'root'>): Promise<Amendment[]> {
  const { stage } = await readState(project as Project);
  if (stage < 3) return [];
  const [records, batches] = [await recordsOf(project), await breakdownOf(project)];
  // One that was accepted and is not the same any more is no new decision: it is put back as it was.
  const before = await acceptedIn(project.root);
  const proposed = records.filter(({ status, path }) => status === 'proposed' && !before.has(path));
  const decided = [...before.keys(), ...(await refusedIn(project.root)).keys()];
  const all = proposed
    .filter(({ text }) => stage > 3 || isAmendment(text))
    .map((one) => ({
      isSaid: isAmendment(one.text),
      ...amendmentOf(one, records, batches, { stage, decided }),
    }));
  const brought = all.flatMap(({ isSaid, brings }) => (isSaid ? brings : []));
  return all.flatMap(({ isSaid, ...one }) => (isSaid || !brought.includes(one.path) ? [one] : []));
}

/** What an accepted change did, as it is kept with the word of the person. */
export interface Changed {
  record: string;
  number: string;
  at: string;
  /** The records that it replaced. */
  replaced: string[];
  reopened: string[];
  added: string[];
  dropped: string[];
  /** The sections of the specs to write again, and the marks of all of them as they were then. */
  specs: string[];
  parts: Record<string, string>;
}

const listIn = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

/** Every change of decision that the person accepted, the oldest first. */
export async function changedIn(root: string): Promise<Changed[]> {
  return (await readLines(root, personFile)).flatMap(({ act, at, change }) => {
    if (act !== 'accept' || typeof change !== 'object' || change === null) return [];
    const { record, number, replaced, reopened, added, dropped, specs, parts } = change as Record<
      string,
      unknown
    >;
    return [
      {
        record: String(record),
        number: String(number),
        at: String(at),
        replaced: listIn(replaced),
        reopened: listIn(reopened),
        added: listIn(added),
        dropped: listIn(dropped),
        specs: listIn(specs),
        parts: Object(parts) as Record<string, string>,
      },
    ];
  });
}

/** The box where the person signs the specs again after a change. */
export const boxForSpecs = (number: string): string => `specs-${number}`;

const marksOf = (text: string): Record<string, string> =>
  Object.fromEntries(
    [...partsOf(text)].map(([key, part]) => [
      key,
      createHash('sha256').update(part.text.trimEnd()).digest('hex').slice(0, 16),
    ]),
  );

/** The mark of each part of the specs, as they are now. */
export async function partsOfSpecs(root: string): Promise<Record<string, string>> {
  return marksOf((await read(root, specs)) ?? '');
}

/** The titles that lead to a part, from its key: two parts with the same ones have a number after them. */
const pathOf = (key: string): string[] => key.replace(/ \(\d+\)$/, '').split(' > ');

/** The sections of the specs that are written again now, because a decision has changed, and that the person has not signed. */
export interface SpecsOpen {
  sections: string[];
  /** The ones that are still as they were. */
  left: string[];
  /** What a text changes out of these sections. */
  outside(text: string): string[];
}

export async function specsOpen(root: string): Promise<SpecsOpen | undefined> {
  const closed = new Set(
    (await readLines(root, personFile)).flatMap(({ act, box }) =>
      act === 'sign' || act === 'waive' ? [String(box)] : [],
    ),
  );
  const open = (await changedIn(root)).filter(
    ({ specs, number }) => specs.length > 0 && !closed.has(boxForSpecs(number)),
  );
  const [first] = open;
  if (!first) return undefined;
  const sections = union(
    open.flatMap(({ specs }) => specs),
    [],
  );
  const text = (await read(root, specs)) ?? '';
  /** The parts that are not as they were when the first of these changes was accepted. */
  const changed = (now: string, before = first.parts) => {
    const marks = marksOf(now);
    return union(Object.keys(before), Object.keys(marks)).filter((key) => before[key] !== marks[key]);
  };
  /**
   * A section is the one that had this title when the change was accepted, with what is under it. A new one is at the top of
   * the document, or under the title that all of it is under: elsewhere it would be written in a section that is not named.
   */
  const isOf = (key: string, one: string, parts: Record<string, string>) => {
    const [title, path] = [titleOf(one), pathOf(key)];
    const known = Object.keys(parts)
      .map(pathOf)
      .filter((its) => its.at(-1) === title);
    if (known.length === 0) {
      const tops = new Set(Object.keys(parts).flatMap((key) => (key ? pathOf(key).slice(0, 1) : [])));
      return path.slice(0, tops.size === 1 ? 2 : 1).includes(title);
    }
    return known.some((its) => its.every((name, i) => path[i] === name));
  };
  const isNamed = (key: string) =>
    open.some(({ specs, parts }) => specs.some((one) => isOf(key, one, parts)));
  return {
    sections,
    left: open.flatMap(({ specs, parts }) => {
      const now = changed(text, parts);
      return specs.filter((one) => !now.some((key) => isOf(key, one, parts)));
    }),
    outside: (after) => changed(after).filter((key) => !isNamed(key)),
  };
}
