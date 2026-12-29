// A defect of Dummy-Proof itself, as the agent of a project tells it. Nothing of the project goes in it, nothing is sent: the
// person reads it all, corrects it, and sends it from their own browser when they want.
import { homedir } from 'node:os';
import { basename, isAbsolute } from 'node:path';
import { EngineError } from './errors.ts';
import { alone, follow, isIn, read, remove, write } from './files.ts';
import { log } from './gate.ts';
import { git } from './git.ts';
import { fieldIn } from './identity.ts';
import { type Project, readSheet } from './project.ts';
import { looksSecret } from './secrets.ts';
import { personFile, saidIn, say } from './signed.ts';

const file = '.dummy-proof/proofs/raw/defect.json';
const fixFile = '.dummy-proof/proofs/raw/correction.json';

/** Where it goes wrong: the answers of the form of the repository, as they are written there. */
export const areas = [
  'Launch screen or kickoff',
  'Stages, gates and checklists (a box, a proof, a waiver)',
  'The embedded terminal',
  'Questions and quick buttons',
  'Mockups and logos',
  'Batches, records and changes of decision',
  'Review and visual check',
  'Gauges, costs, model and effort',
  'Workaround register',
  'Delivery record',
  'Go-live, showcase card and versions',
  'Sounds and notifications',
  'Several projects',
  'Installation',
  'Something else',
] as const;

/** The texts of a report, in the order that they are read. */
export const defectTexts = ['title', 'happened', 'expected', 'steps'] as const;
export interface DefectGiven extends Record<(typeof defectTexts)[number], string> {
  area: (typeof areas)[number];
  /** The stage, the gate or the box that it is tied to. */
  stage?: string;
  /** Somebody could use it against the ones who have the app: it is told to nobody else. */
  isSecurity?: true;
}
export interface Defect extends DefectGiven {
  at: string;
  /** What was taken out of the words of the agent, for the person to know. */
  hidden: number;
}

const longest = { title: 120, stage: 160, text: 3_000 };
/** The only addresses that say nothing of the project. */
const public_ = /^https?:\/\/(github\.com\/jul6art\/dummy-proof|(localhost|127\.0\.0\.1)([:/]|$))/i;
const own = 'dummy-proof';

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asWord = (text: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escaped(text)}(?![\\p{L}\\p{N}])`, 'giu');

/** What this project is known by, and that nobody else has to know. The longest first: one can be in another. */
async function namesOf({ root }: Pick<Project, 'root'>): Promise<[string, string][]> {
  const sheet = await readSheet(root);
  const said = (...fields: Parameters<typeof fieldIn>[1][]) =>
    fields.flatMap((one) => fieldIn(sheet, one)).filter((one): one is string => typeof one === 'string');
  const person = await Promise.all([git(root, 'config', 'user.name'), git(root, 'config', 'user.email')]);
  const all: [string, string][] = [
    [root, '<project>'],
    [root.replace(/^\/private(?=\/)/, ''), '<project>'],
    [homedir(), '~'],
    ...said('remote', 'url', 'domain').map((one): [string, string] => [one, '<address>']),
    ...[basename(root), ...said('name')].map((one): [string, string] => [one, '<project>']),
    // Their name, and each part of it.
    ...[basename(homedir()), ...person, ...(person[0] ?? '').split(/\s+/)].map((one): [string, string] => [
      one?.trim() ?? '',
      '<person>',
    ]),
  ];
  return all
    .filter(([one]) => one.length > 2 && one.toLowerCase() !== own)
    .sort(([one], [other]) => other.length - one.length);
}

/** A text without the project: its name, its places, its addresses, and what looks like a key. */
function without(names: [string, string][], text: string): { text: string; hidden: number } {
  let hidden = 0;
  const put = (words: string, what: RegExp, by: string | ((found: string) => string)) =>
    words.replace(what, (found) => {
      const now = typeof by === 'string' ? by : by(found);
      if (now !== found) hidden += 1;
      return now;
    });
  let now = text
    .split('\n')
    .map((line) => {
      if (!looksSecret(line)) return line;
      hidden += 1;
      return '<removed: it looked like a key>';
    })
    .join('\n');
  now = put(now, /https?:\/\/[^\s"'`<>)\]]+/gi, (one) => (public_.test(one) ? one : '<address>'));
  now = put(now, /(?:git@|ssh:\/\/)[^\s"'`<>]+/gi, '<address>');
  now = put(now, /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu, '<address>');
  for (const [name, by] of names) now = put(now, asWord(name), by);
  // A place out of the project, and a file of it. The ones of the app are the same in every project.
  now = put(now, /(?<![\w<>~./\\-])(?:[A-Za-z]:)?(?:[\\/][\w.@ -]*[\w.@-]){2,}/g, '<path>');
  now = put(now, /(?:<project>|~)(?:[\\/][\w.@-]+)+/g, (one) =>
    /^<project>[\\/]\.dummy-proof\b/.test(one) ? one : `<path>${/\.\w{1,8}$/.exec(one)?.[0] ?? ''}`,
  );
  now = put(
    now,
    /(?<![\w<>/\\.-])(?!\.dummy-proof[\\/])(?:\.?[\w@-][\w.@-]*[\\/])+[\w.@-]+\.\w{1,8}\b/g,
    (one) =>
      /^(github\.com\/jul6art\/dummy-proof|(localhost|127\.0\.0\.1))/.test(one)
        ? one
        : `<file>${/\.\w{1,8}$/.exec(one)?.[0] ?? ''}`,
  );
  return { text: now, hidden };
}

function checkText(name: string, value: unknown, most: number): string {
  const text = typeof value === 'string' ? value.replace(/[^\P{Cc}\n\t]/gu, '').trim() : '';
  if (!text || text.length > most)
    throw new EngineError('damaged', `"${name}" has a text, of ${most} characters at most`);
  return text;
}

/** The agent says what goes wrong in the app. The person reads it: nothing goes anywhere. */
export async function proposeDefect(project: Project, given: Record<string, unknown>): Promise<Defect> {
  const area = areas.find((one) => one === given.area);
  if (!area) throw new EngineError('damaged', `The area is one of: ${areas.join(' · ')}`);
  const names = await namesOf(project);
  let hidden = 0;
  const clean = (name: string, value: unknown, most: number) => {
    const its = without(names, checkText(name, value, most));
    hidden += its.hidden;
    return its.text;
  };
  const texts = Object.fromEntries(
    defectTexts.map((one) => [one, clean(one, given[one], one === 'title' ? longest.title : longest.text)]),
  ) as Record<(typeof defectTexts)[number], string>;
  const stage = given.stage === undefined ? undefined : clean('stage', given.stage, longest.stage);
  const defect: Defect = {
    at: new Date().toISOString(),
    ...texts,
    title: texts.title.replace(/\s+/g, ' '),
    area,
    ...(stage ? { stage } : {}),
    ...(given.isSecurity === true ? { isSecurity: true } : {}),
    hidden,
  };
  await alone(project.root, async () => {
    await write(project.root, file, JSON.stringify(defect));
    await log(project, 'defect-proposed');
  });
  return defect;
}

/** The last one that the agent told, that the person has neither sent nor left. It is data: anything can have written it. */
export async function defectOf({ root }: Pick<Project, 'root'>): Promise<Defect | undefined> {
  try {
    const said = Object(JSON.parse((await read(root, file)) ?? '')) as Record<string, unknown>;
    const { at, area, stage, hidden, isSecurity } = said;
    const known = areas.find((one) => one === area);
    if (typeof at !== 'string' || !known || !defectTexts.every((one) => typeof said[one] === 'string'))
      return undefined;
    return {
      at,
      ...(Object.fromEntries(defectTexts.map((one) => [one, said[one]])) as Record<
        (typeof defectTexts)[number],
        string
      >),
      area: known,
      ...(typeof stage === 'string' ? { stage } : {}),
      ...(isSecurity === true ? { isSecurity } : {}),
      hidden: typeof hidden === 'number' ? hidden : 0,
    };
  } catch {
    return undefined;
  }
}

/** The person sent it, or left it. */
export async function closeDefect(project: Project, isSent: boolean): Promise<void> {
  await alone(project.root, async () => {
    await remove(project.root, file);
    await log(project, isSent ? 'defect-opened' : 'defect-left');
  });
}

/** A correction of the app that the agent makes in a copy of its repository, in a folder that the person chose. */
export interface Correction {
  folder: string;
  at: string;
  /** What the agent says of it, once it is proven there. */
  ready?: { title: string; about: string; proof: string; branch: string };
  /** The person has read it, and lets the agent open the request with their account. */
  isAgreed: boolean;
}

/** The person has the agent correct the app, in this folder. It is out of the project. */
export async function agreeToCorrect(project: Project, chosen: string): Promise<void> {
  const { root } = project;
  const folder = isAbsolute(chosen) ? await follow(chosen, [root]) : undefined;
  if (!folder || isIn(root, folder) || isIn(folder, root))
    throw new EngineError('outside', 'The copy of the app goes in a folder that is not of the project');
  await alone(root, async () => {
    await remove(root, fixFile);
    const at = new Date().toISOString();
    await say(root, personFile, {
      at,
      by: 'the person',
      act: 'correct-app',
      request: `correct-app ${at}`,
      folder,
    });
    await log(project, 'correct');
  });
}

/** The person has read what the agent corrected, and has it open the request. */
export async function agreeToOpen(project: Project): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const correction = await correctionOf(project);
    if (!correction?.ready) throw new EngineError('changed', 'No correction is ready');
    const at = new Date().toISOString();
    const { title, branch } = correction.ready;
    await say(root, personFile, {
      at,
      by: 'the person',
      act: 'open-correction',
      request: `open-correction ${at}`,
      of: correction.at,
      title,
      branch,
    });
    await log(project, 'open-correction');
  });
}

/** The person wants no correction any more: the folder stays theirs, and the agent leaves it. */
export async function leaveCorrection(project: Project): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    await remove(root, fixFile);
    const at = new Date().toISOString();
    await say(root, personFile, { at, by: 'the person', act: 'correct-app', folder: '' });
  });
}

export async function correctionOf({ root }: Pick<Project, 'root'>): Promise<Correction | undefined> {
  const lines = await saidIn(root);
  const { folder, at } = lines.findLast(({ act }) => act === 'correct-app') ?? {};
  if (typeof folder !== 'string' || !folder || typeof at !== 'string') return undefined;
  const isAgreed = lines.some(({ act, of }) => act === 'open-correction' && of === at);
  const said = await read(root, fixFile).then(
    (text) => Object(JSON.parse(text ?? 'null')) as Record<string, unknown>,
    () => ({}) as Record<string, unknown>,
  );
  const { title, about, proof, branch, of } = said;
  const isReady = of === at && [title, about, proof, branch].every((one) => typeof one === 'string');
  return {
    folder,
    at,
    ...(isReady ? { ready: { title, about, proof, branch } as NonNullable<Correction['ready']> } : {}),
    isAgreed,
  };
}

/** The agent says that the correction is proven. The request waits for the word of the person. */
export async function correctionReady(project: Project, given: Record<string, unknown>): Promise<void> {
  const correction = await correctionOf(project);
  if (!correction)
    throw new EngineError('too-soon', 'The person chooses first the folder where the app is corrected');
  const names = await namesOf(project);
  const clean = (name: string, most: number) => without(names, checkText(name, given[name], most)).text;
  const branch = checkText('branch', given.branch, 100);
  if (!/^[\w./-]+$/.test(branch) || branch.startsWith('-'))
    throw new EngineError('damaged', 'Give the name of the branch of the correction');
  const ready = {
    title: clean('title', longest.title).replace(/\s+/g, ' '),
    about: clean('about', longest.text),
    proof: clean('proof', longest.text),
    branch,
  };
  await alone(project.root, async () => {
    await write(project.root, fixFile, JSON.stringify({ of: correction.at, ...ready }));
    await log(project, 'correction-ready');
  });
}
