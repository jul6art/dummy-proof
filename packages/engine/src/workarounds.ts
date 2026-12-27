import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { stringify } from 'yaml';
import { changedBy, markOf } from './changes.ts';
import { format, readChecklist } from './checklist.ts';
import { languageNamed } from './conversation.ts';
import { EngineError } from './errors.ts';
import { alone, read, readYaml, write } from './files.ts';
import { log } from './gate.ts';
import { identityOf } from './identity.ts';
import type { Project } from './project.ts';
import { isSecretFile, looksSecret } from './secrets.ts';
import { checkName, placeAtWork, readState } from './state.ts';
import { straysOf, takeFiles } from './strays.ts';
import { filesAt, isUnder, nameOf } from './tree.ts';

/** How a program can say that what a workaround waits for has come: see lookups.ts. */
export interface Lookup {
  /** Its name, in the packs. */
  by: string;
  /** What it is asked about: an address, a name. */
  what: string;
  /** The version that is waited for, when it is one. */
  until?: string;
}

/** What stands in the project until something that it depends on follows: a tool, a library. It is there to go. */
export interface Workaround {
  id: string;
  /** What is worked around, in one sentence. */
  what: string;
  /** The files that carry it. */
  files: string[];
  /** What it left in each of them: found there, it is still in place. */
  trace?: string;
  /** What is missing, and where. */
  why: string;
  /** What to do to remove it. */
  remove: string;
  /** What makes it useless: a version that is out, a ticket that is closed. */
  check: string;
  /** The program that can look that up. Without one, somebody has to. */
  lookup?: Lookup;
  /** The day it was put there, and the batch. */
  at: string;
  batch?: string;
  /** `to-check`: somebody wants to know whether its check holds now. */
  status: 'in-place' | 'to-check';
}

export const register = 'docs/workarounds.md';
const most = 100;
const longest = 400;
const mostFiles = 20;

const words = {
  en: {
    title: 'Workarounds',
    about: 'What stands until something else follows. The tools of the project write this file.',
    files: 'Where',
    trace: 'Its trace',
    why: 'Why',
    remove: 'How to remove it',
    check: 'Its check',
    lookup: 'Looked up by',
    since: 'Since',
    batch: 'batch',
    status: 'State',
    'in-place': 'in place',
    'to-check': 'to check',
    colon: ':',
  },
  fr: {
    title: 'Contournements',
    about: "Ce qui tient en attendant qu'autre chose suive. Les outils du projet écrivent ce fichier.",
    files: 'Où',
    trace: 'Sa trace',
    why: 'Pourquoi',
    remove: 'Comment le retirer',
    check: 'Son contrôle',
    lookup: 'Vérifié par',
    since: 'Depuis',
    batch: 'lot',
    status: 'État',
    'in-place': 'en place',
    'to-check': 'à vérifier',
    colon: ' :',
  },
};
type Language = keyof typeof words;

const quoted = (all: string[]): string => all.map((one) => `\`${one}\``).join(', ');
const unquoted = (text: string): string[] => [...text.matchAll(/`([^`]+)`/g)].map(([, one = '']) => one);
const partsOf = ({ by, what, until }: Lookup): string[] => [by, what, ...(until ? [until] : [])];

/** The register as a document. It is read again as it is written: nothing of it is kept elsewhere. */
function textOf(all: Workaround[], language: Language): string {
  const said = words[language];
  const line = (name: string, value: string) => `- **${name}**${said.colon} ${value}`;
  const each = all.map((one) =>
    [
      `## ${one.id} — ${one.what}\n`,
      line(said.files, quoted(one.files)),
      ...(one.trace ? [line(said.trace, quoted([one.trace]))] : []),
      line(said.why, one.why),
      line(said.remove, one.remove),
      line(said.check, one.check),
      ...(one.lookup ? [line(said.lookup, quoted(partsOf(one.lookup)))] : []),
      line(said.since, one.batch ? `${one.at}, ${said.batch} \`${one.batch}\`` : one.at),
      line(said.status, said[one.status]),
    ].join('\n'),
  );
  return `${[`# ${said.title}`, said.about, ...each].join('\n\n')}\n`;
}

/** Reads the register again, or says on which line it is not one any more: the person can have written in it. */
function readText(text: string): { all: Workaround[]; language: Language } {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const language: Language = lines[0] === `# ${words.fr.title}` ? 'fr' : 'en';
  const said = words[language];
  const all = lines.flatMap((line, i): Workaround[] => {
    const [, id, what] = /^## (W-[1-9]\d{0,5}) — (.+)$/.exec(line) ?? [];
    if (!id || !what) return [];
    const end = lines.indexOf('', i + 2);
    const its = lines.slice(i + 2, end < 0 ? undefined : end);
    // Whatever is not where it goes shows below, against what the tools would have written.
    const [files, trace, why, remove, check, lookup, since, status] = [
      said.files,
      said.trace,
      said.why,
      said.remove,
      said.check,
      said.lookup,
      said.since,
      said.status,
    ].map((name) => {
      const start = `- **${name}**${said.colon} `;
      return its.find((one) => one.startsWith(start))?.slice(start.length) ?? '';
    }) as [string, string, string, string, string, string, string, string];
    const [, at = '', batch] = /^(\d{4}-\d\d-\d\d)(?:, \S+ `([^`]+)`)?$/.exec(since) ?? [];
    const [by, about, until] = unquoted(lookup);
    return [
      {
        id,
        what,
        files: unquoted(files),
        ...(trace ? { trace: unquoted(trace)[0] ?? '' } : {}),
        why,
        remove,
        check,
        ...(by && about ? { lookup: { by, what: about, ...(until ? { until } : {}) } } : {}),
        at,
        ...(batch ? { batch } : {}),
        status: status === said['to-check'] ? 'to-check' : 'in-place',
      },
    ];
  });
  const again = textOf(all, language).split('\n');
  const wrong = (again.length > lines.length ? again : lines).findIndex((_, i) => lines[i] !== again[i]);
  // It can have come with the repository: nothing of it is longer than what the tools write, and each id is said once.
  const isWrong = ({ id, what, files, trace = '', why, remove, check, lookup }: Workaround, i: number) =>
    files.length === 0 ||
    files.length > mostFiles ||
    [what, ...files, trace, why, remove, check, ...(lookup ? partsOf(lookup) : [])].some(
      (one) => one.length > longest,
    ) ||
    i >= most ||
    all.findIndex((one) => one.id === id) < i;
  const first = all.find(isWrong);
  const line = wrong >= 0 ? wrong + 1 : first && lines.lastIndexOf(`## ${first.id} — ${first.what}`) + 1;
  if (line)
    throw new EngineError(
      'damaged',
      `Not the register any more: ${register}, line ${line}. What was written there by hand goes elsewhere`,
      line,
    );
  return { all, language };
}

/** What stands in the project now. */
export async function workaroundsOf({ root }: Pick<Project, 'root'>): Promise<Workaround[]> {
  const text = await read(root, register);
  return text === undefined ? [] : readText(text).all;
}

/** What a batch says of its workarounds. */
interface Said {
  at: string;
  /** The ones it leaves in the project. None is an answer too. */
  left: string[];
  /** The ones it says it has removed, as they were: the review looks at that. */
  removed: Workaround[];
  /** The files of the ones it has added, as they were then: the same ones still carry them. */
  marks?: Record<string, Record<string, string | null>>;
  /** It has only added or removed some: it has not said that these are all. */
  isDraft?: true;
}
const fileOfSaid = (batch: string) => `.dummy-proof/batches/${checkName(batch)}/workarounds.yaml`;

/** What a batch says since it was started the last time, all of it or not. */
async function draftOf({ root }: Pick<Project, 'root'>, batch: string): Promise<Said | undefined> {
  const said = (await readYaml(root, fileOfSaid(batch))) as Said | undefined;
  if (!said) return undefined;
  const isGood =
    typeof said.at === 'string' &&
    Array.isArray(said.left) &&
    said.left.every((id) => typeof id === 'string') &&
    Array.isArray(said.removed) &&
    said.removed.every((one) => typeof Object(one).id === 'string' && Array.isArray(Object(one).files));
  if (!isGood) throw new EngineError('damaged', `Not the workarounds of a batch: ${fileOfSaid(batch)}`);
  const { since } = await readChecklist({ root } as Project, { batch });
  return Date.parse(said.at) >= Date.parse(since) ? said : undefined;
}

/** What a batch leaves and what it has removed, for the review to read. Nothing before it has said it all. */
export interface Left {
  left: Workaround[];
  removed: Workaround[];
  /** Named by the batch and not in the register, or the other way round. */
  wrong: string[];
  /** Somebody wrote in the register, and it is not one any more. */
  isUnreadable?: true;
}

export async function leftBy(project: Pick<Project, 'root'>, batch: string): Promise<Left | undefined> {
  const said = await draftOf(project, batch);
  if (!said || said.isDraft) return undefined;
  const all = await workaroundsOf(project).catch((error: unknown) => {
    if (!(error instanceof EngineError) || error.code !== 'damaged') throw error;
  });
  if (!all) return { left: [], removed: said.removed, wrong: said.left, isUnreadable: true };
  const isIn = (id: string) => all.some((one) => one.id === id);
  return {
    left: all.filter(({ id }) => said.left.includes(id)),
    removed: said.removed,
    wrong: [
      ...said.left.filter((id) => !isIn(id)),
      ...said.removed.filter(({ id }) => isIn(id)).map(({ id }) => id),
      ...all.filter((one) => one.batch === batch && !said.left.includes(one.id)).map(({ id }) => id),
    ],
  };
}

/** The mark of what a batch says of its workarounds, or nothing before it has. Whether one is to check is not a part of it. */
export async function printOfLeft(root: string, batch: string): Promise<string | undefined> {
  const said = await leftBy({ root }, batch);
  if (!said) return undefined;
  const { left, removed, isUnreadable = false } = said;
  const marks = [left.map(({ status: _, ...one }) => one), removed.map(({ id }) => id), isUnreadable];
  return createHash('sha256').update(JSON.stringify(marks)).digest('hex');
}

const line = (value: unknown, what: string): string => {
  const text = typeof value === 'string' ? value.normalize().replace(/\s+/g, ' ').trim() : '';
  if (!text || text.length > longest) throw new EngineError('damaged', `A workaround has ${what}`);
  if (looksSecret(text)) throw new EngineError('secret', 'This looks like it holds a key');
  return text;
};

/** Changes the register, alone. What a command did to it before is not taken for the work of the engine. */
async function change<T>(
  project: Project,
  work: (all: Workaround[]) => Promise<{ all: Workaround[]; done: T }>,
): Promise<T> {
  return alone(project.root, async () => {
    const text = await read(project.root, register);
    if ((await straysOf(project)).has(register))
      throw new EngineError(
        'changed',
        `${register} was changed out of its tools: put it back as it was, or have the person let it go`,
      );
    const documents = languageNamed((await identityOf(project)).values.documentsLanguage)?.language;
    const { all: before, language } =
      text === undefined
        ? { all: [], language: documents === 'fr' ? ('fr' as const) : ('en' as const) }
        : readText(text);
    const { all, done } = await work(before);
    if (!isDeepStrictEqual(all, before)) {
      await write(project.root, register, textOf(all, language));
      await takeFiles(project, [register]);
    }
    return done;
  });
}

/** The batch at work, or nothing: a workaround can come with the starter kit, or with the deployment. */
async function batchNow(project: Project): Promise<string | undefined> {
  const place = placeAtWork(await readState(project));
  return 'batch' in place ? place.batch : undefined;
}

const keep = ({ root }: Project, batch: string, said: Omit<Said, 'at'>): Promise<void> =>
  write(
    root,
    fileOfSaid(batch),
    stringify({ at: new Date().toISOString(), ...said }, { ...format, aliasDuplicateObjects: false }),
  );
const nothing: Omit<Said, 'at'> = { left: [], removed: [], isDraft: true };

/** The number after every one that was given: an id is never the one of another workaround. */
async function nextId(project: Project, all: Workaround[]): Promise<string> {
  const said = await Promise.all((await readState(project)).batches.map(({ id }) => draftOf(project, id)));
  const known = [
    ...all.map(({ id }) => id),
    ...said.flatMap((one) => [...(one?.left ?? []), ...(one?.removed ?? []).map(({ id }) => id)]),
  ];
  return `W-${1 + Math.max(0, ...known.map((id) => Number(id.slice(2)) || 0))}`;
}

const found = (all: Workaround[], id: unknown): Workaround => {
  const one = all.find((some) => some.id === id);
  if (!one) throw new EngineError('unknown', `No workaround ${String(id)} in the register`);
  return one;
};

/** What a program is to look up. What it can be asked is for `isLookup` to say: the packs bring them, and not this file. */
function lookupIn(given: unknown): Lookup | undefined {
  if (given === undefined) return undefined;
  const { by, what, until } = Object(given) as Record<string, unknown>;
  const all = [
    line(by, 'a lookup, by its name'),
    line(what, 'a lookup, and what it is asked about'),
    ...(until === undefined ? [] : [line(until, 'a lookup, and the version that it waits for')]),
  ];
  if (all.some((one) => one.includes('`'))) throw new EngineError('damaged', 'A lookup has no quote in it');
  const [name = '', about = '', version] = all;
  return { by: name, what: about, ...(version ? { until: version } : {}) };
}

/** Its trace is in each of its files: nobody would know when it goes otherwise. */
async function traceIn(root: string, given: unknown, files: string[]): Promise<string | undefined> {
  if (given === undefined) return undefined;
  const trace = typeof given === 'string' ? given.trim() : '';
  if (!trace || trace.length > longest || /[`\n\r]/.test(trace))
    throw new EngineError('damaged', 'The trace of a workaround is a part of one line, without a quote');
  if (looksSecret(trace)) throw new EngineError('secret', 'This looks like it holds a key');
  for (const path of files)
    if (!(await read(root, path))?.includes(trace))
      throw new EngineError(
        'unknown',
        `"${trace}" is not in ${path}: a trace is in each file of its workaround`,
      );
  return trace;
}

/**
 * Writes a workaround down, when it is put there. Without a file and without a check, nobody would ever remove it.
 * `isLookup` refuses what no pack can look up.
 */
export async function addWorkaround(
  project: Project,
  given: Record<string, unknown>,
  isLookup: (lookup: Lookup) => unknown = () => {
    throw new EngineError('unknown', 'No pack is there to look a workaround up');
  },
): Promise<string> {
  if (!Array.isArray(given.files) || given.files.length === 0 || given.files.length > mostFiles)
    throw new EngineError('damaged', 'A workaround names the files that carry it');
  const files = [
    ...new Set(await Promise.all(given.files.map((path) => nameOf(project.root, line(path, 'its files'))))),
  ];
  const kept = files.find((path) => isUnder(path, '.dummy-proof') || path === register || isSecretFile(path));
  if (kept)
    throw new EngineError('damaged', `"${kept}" is not a file of the code: nothing is worked around there`);
  for (const path of files)
    if (path.includes('`') || !(await filesAt(project.root, [path])).includes(path))
      throw new EngineError(
        'unknown',
        `There is no file "${path}": a workaround is written down once it is there`,
      );
  const lookup = lookupIn(given.lookup);
  if (lookup) isLookup(lookup);
  const trace = await traceIn(project.root, given.trace, files);
  const one = {
    what: line(given.what, 'a name: what is worked around'),
    files,
    ...(trace ? { trace } : {}),
    why: line(given.why, 'a reason: what is missing, and where'),
    remove: line(given.remove, 'a way to remove it'),
    check: line(given.check, 'a check: what will make it useless, like a version that is out'),
    ...(lookup ? { lookup } : {}),
  };
  return change(project, async (all) => {
    if (all.length >= most) throw new EngineError('damaged', `${most} workarounds at most`);
    if (all.some(({ what }) => what === one.what))
      throw new EngineError('changed', `Already in the register: ${one.what}`);
    const [id, batch] = [await nextId(project, all), await batchNow(project)];
    const at = new Date().toISOString().slice(0, 10);
    if (batch) {
      const said = (await draftOf(project, batch)) ?? nothing;
      const marks: Record<string, string | null> = {};
      for (const path of files) marks[path] = await markOf(project.root, path);
      await keep(project, batch, {
        ...said,
        left: [...said.left, id],
        marks: { ...said.marks, [id]: marks },
      });
    }
    await log(project, 'workaround', { id, status: 'added', ...(batch ? { batch } : {}) });
    return { all: [...all, { id, ...one, at, ...(batch ? { batch } : {}), status: 'in-place' }], done: id };
  });
}

/**
 * Takes a workaround out of the register. Each of its files has changed in the batch at work, or is gone: as it was, it
 * still carries it. The review reads the rest.
 */
export async function removeWorkaround(project: Project, id: unknown): Promise<void> {
  await change(project, async (all) => {
    const one = found(all, id);
    const batch = await batchNow(project);
    if (!batch) throw new EngineError('not-at-work', 'A workaround is removed in a batch, that is reviewed');
    const { changed } = await changedBy(project.root, batch);
    const there = await filesAt(project.root, one.files);
    const said = (await draftOf(project, batch)) ?? nothing;
    const same: string[] = [];
    for (const path of one.files) {
      if (!there.includes(path)) continue;
      // Where nobody knows, nobody can say that it went.
      const isKept =
        !changed?.includes(path) ||
        (one.trace !== undefined && (await read(project.root, path))?.includes(one.trace));
      // Made by this batch, a file has changed since its start: not since the workaround was put in it.
      if (isKept || said.marks?.[one.id]?.[path] === (await markOf(project.root, path))) same.push(path);
    }
    if (same.length > 0)
      throw new EngineError(
        'unproven',
        `${one.trace ? 'Its trace is still in, or nothing changed in' : 'Not changed since'}: ${same.join(', ')}. The workaround ${one.id} is still there. If it went before this batch, the ` +
          `person takes it out of ${register}`,
      );
    const left = said.left.filter((some) => some !== one.id);
    await keep(project, batch, { ...said, left, removed: [...said.removed, one] });
    await log(project, 'workaround', { id: one.id, status: 'removed', batch });
    return { all: all.filter((some) => some !== one), done: undefined };
  });
}

/** Says that somebody wants to know whether the check of a workaround holds, or that it was looked at. */
export async function markWorkaround(project: Project, id: unknown, isToCheck: unknown): Promise<Workaround> {
  if (typeof isToCheck !== 'boolean') throw new EngineError('damaged', 'It is to check, or it is not');
  return change(project, async (all) => {
    const one: Workaround = { ...found(all, id), status: isToCheck ? 'to-check' : 'in-place' };
    await log(project, 'workaround', { id: one.id, status: one.status });
    return { all: all.map((some) => (some.id === one.id ? one : some)), done: one };
  });
}

/** Says which workarounds the batch at work leaves. None is an answer too, and the review checks it. */
export async function setWorkarounds(project: Project, given: unknown): Promise<string[]> {
  return change(project, async (all) => {
    const batch = await batchNow(project);
    if (!batch) throw new EngineError('not-at-work', 'No batch is at work');
    if (!Array.isArray(given))
      throw new EngineError('damaged', 'The workarounds of a batch are a list of ids');
    const left = [...new Set(given.map((id) => found(all, id).id))];
    const missing = all.filter((one) => one.batch === batch && !left.includes(one.id)).map(({ id }) => id);
    if (missing.length > 0)
      throw new EngineError(
        'changed',
        `Added by this batch, and still in the register: ${missing.join(', ')}`,
      );
    const { isDraft: _, ...said } = (await draftOf(project, batch)) ?? nothing;
    await keep(project, batch, { ...said, left });
    await log(project, 'workarounds', { batch, left });
    return { all, done: left };
  });
}
