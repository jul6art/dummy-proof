import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { stringify } from 'yaml';
import { format, readChecklist } from './checklist.ts';
import { pointsOf } from './corrections.ts';
import { demoOf, stepsTo } from './demo.ts';
import { EngineError } from './errors.ts';
import { alone, inside, readYaml, remove, write } from './files.ts';
import { printOfCode } from './findings.ts';
import { log } from './gate.ts';
import { identityOf } from './identity.ts';
import { slugOf, type Theme } from './mockups.ts';
import { isFree } from './pace.ts';
import type { Project } from './project.ts';
import { looksSecret } from './secrets.ts';
import { isOfApp, saidIn } from './signed.ts';
import { checkName, placeAtWork, readState } from './state.ts';
import { digestOf, filesAt } from './tree.ts';
import { printOfLeft } from './workarounds.ts';

/** How wide a screen is taken: the window of a computer, and a phone. */
export const widths = { desktop: 1440, phone: 390 } as const;
export type Device = keyof typeof widths;

/** What is done on a page to reach a screen, by the words that a person reads there. */
export type Step = { fill: string; with: string } | { press: string };

/** A screen that a batch changes, and how to reach it on this computer. */
export interface Screen {
  id: string;
  name: string;
  address: string;
  steps: Step[];
  /** The role of the account of demonstration that is signed in first. */
  account?: string;
}

/** A screen as the app took it, once. */
export interface Shot {
  path: string;
  screen: string;
  device: Device;
  /** Missing when the product has no theme. */
  theme?: Theme;
  height: number;
  print: string;
}

/** A screen that the person was shown, and that the batch does not name any more. */
export interface Dropped {
  id: string;
  name: string;
}

/** What keeps somebody out of a screen, as the tool of the project names it. */
export interface Fault {
  rule: string;
  impact: 'serious' | 'critical';
  /** What the tool says of the rule. */
  about: string;
  /** How many things on the page have it, and where the first one is. */
  count: number;
  where: string;
}
export type FaultSeen = Fault & Pick<Shot, 'screen' | 'device' | 'theme'>;

/** What a tool found on the images that were taken with it. */
export interface Measured {
  tool: string;
  /** Which one it said it is, and the mark of what the project had in that file. */
  version: string;
  print: string;
  faults: FaultSeen[];
}

/** Why a screen could not be taken. */
export const failures = [
  /** Nothing answers there: the product is not started. */
  'no-answer',
  /** The name of the product leads to another machine. */
  'elsewhere',
  /** The site leads to this computer: it is not online. */
  'here',
  /** The page answers with an error. */
  'error-page',
  /** A step names something that is not on the page. */
  'no-step',
  'too-slow',
  /** The image of the page is larger than what a project keeps. */
  'too-heavy',
  'not-drawn',
] as const;
export type Failure = (typeof failures)[number];

export interface Screens {
  at: string;
  /** None: the batch says that it changes no screen. */
  screens: Screen[];
  /** Every one that the app has shown to the person: the batch does not take one off its list without a word. */
  shown?: Dropped[];
  /** The app signs all of it: the images, and what was found on them, are the ones of this code. */
  taken?: {
    at: string;
    batch: string;
    /** The mark of the code as it was. */
    tree: string;
    images: Shot[];
    /** The other machines that a page asked for, and that it did not reach. */
    blocked: string[];
    /** Missing when the batch asks for no tool, or when the tool is not there or said nothing. */
    measured?: Measured;
  };
  failed?: { at: string; tree: string; screen: string; why: Failure; about?: string };
  /** The agent wants them taken again, after what it corrected. */
  wanted?: string;
  /** What the agent saw on these images, by screen, in a project that does not wait for the person. */
  read?: { at: string; print: string; seen: Record<string, string> };
}

/** Where the images of a batch are. */
export const shotsFolder = (batch: string): string => `.dummy-proof/batches/${checkName(batch)}/captures`;
const fileOfScreens = (batch: string): string => `.dummy-proof/batches/${checkName(batch)}/screens.yaml`;

const mostScreens = 20;
const damaged = (message: string) => new EngineError('damaged', message);
const isLine = (value: unknown, most = 200): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= most && !/[\r\n]/.test(value);

function isStep(value: unknown): value is Step {
  const { fill, with: words, press, ...rest } = Object(value) as Record<string, unknown>;
  if (Object.keys(rest).length > 0) return false;
  return press === undefined ? isLine(fill) && isLine(words) : isLine(press) && fill === undefined;
}

const isScreen = (value: unknown): value is Screen => {
  const { id, name, address, steps, account } = Object(value) as Record<string, unknown>;
  return (
    isLine(id, 60) &&
    slugOf(id) === id &&
    isLine(name, 80) &&
    isLine(address, 500) &&
    (account === undefined || isLine(account, 80)) &&
    Array.isArray(steps) &&
    steps.length <= 20 &&
    steps.every(isStep)
  );
};

function isShot(batch: string, value: unknown): value is Shot {
  const { path, screen, device, theme, height, print } = Object(value) as Record<string, unknown>;
  const folder = `${shotsFolder(batch)}/`;
  return (
    typeof path === 'string' &&
    path.startsWith(folder) &&
    /^[\p{L}\p{N}-]+\.png$/u.test(path.slice(folder.length)) &&
    typeof screen === 'string' &&
    Object.hasOwn(widths, String(device)) &&
    (theme === undefined || theme === 'light' || theme === 'dark') &&
    typeof height === 'number' &&
    typeof print === 'string'
  );
}

export function isFault(value: unknown): value is Fault {
  const { rule, impact, about, count, where } = Object(value) as Record<string, unknown>;
  return (
    isLine(rule, 80) &&
    (impact === 'serious' || impact === 'critical') &&
    isLine(about, 300) &&
    typeof where === 'string' &&
    where.length <= 300 &&
    Number.isInteger(count) &&
    Number(count) > 0
  );
}

/** The file of a tool is one of a library, all in one. */
export const longestTool: number = 8 * 1024 * 1024;

/** What this tool found on these images. */
export function measuredBy(tool: string, { measured }: NonNullable<Screens['taken']>): Measured | undefined {
  const { version, print, faults } = measured ?? {};
  const isGood = typeof version === 'string' && typeof print === 'string' && Array.isArray(faults);
  return measured?.tool === tool && isGood && faults.every(isFault) ? measured : undefined;
}

/** What a batch says of its screens since it was started the last time, or nothing yet. */
export async function screensOf(
  { root }: Pick<Project, 'root'>,
  batch: string,
): Promise<Screens | undefined> {
  const said = (await readYaml(root, fileOfScreens(batch))) as Screens | undefined;
  if (!said) return undefined;
  const { taken, shown = [] } = said;
  const isGood =
    typeof said.at === 'string' &&
    Array.isArray(said.screens) &&
    said.screens.every(isScreen) &&
    Array.isArray(shown) &&
    shown.every(({ id, name }) => isLine(id) && isLine(name)) &&
    (!taken || (Array.isArray(taken.images) && taken.images.every((one) => isShot(batch, one))));
  if (!isGood) throw damaged(`Not the screens of a batch: ${fileOfScreens(batch)}`);
  const { since } = await readChecklist({ root } as Project, { batch });
  return Date.parse(said.at) >= Date.parse(since) ? said : undefined;
}

export const writeScreens = (
  { root }: Pick<Project, 'root'>,
  batch: string,
  screens: Screens,
): Promise<void> =>
  write(root, fileOfScreens(batch), stringify(screens, { ...format, aliasDuplicateObjects: false }));

/** Removes the images that these screens have no more. */
export async function keepOnly(root: string, batch: string, paths: string[]): Promise<void> {
  for (const path of await filesAt(root, [shotsFolder(batch)]))
    if (path.endsWith('.png') && !paths.includes(path)) await remove(root, path);
}

/** The batch at work: only it has screens to say. */
export async function batchAtWork(project: Project): Promise<string> {
  const place = placeAtWork(await readState(project));
  if (!('batch' in place)) throw new EngineError('not-at-work', 'No batch is at work');
  return place.batch;
}

/** Checks a screen that the agent gives, and its address: on this computer, where the person said that the product answers. */
function screenFrom(value: unknown, origins: string[]): Screen {
  const { name, address, steps, account } = Object(value) as Record<string, unknown>;
  const as = account === undefined ? {} : { account };
  const screen = { id: slugOf(String(name)), name, address, steps, ...as };
  if (!isScreen(screen))
    throw damaged(
      'A screen has a short name, an address, and its steps: { "fill": a label, "with": a text } or { "press": the words of ' +
        'a button or of a link }',
    );
  if (screen.steps.some((step) => 'fill' in step && looksSecret(step.with)))
    throw new EngineError(
      'secret',
      'This looks like a key: a screen is reached with an account of demonstration',
    );
  if (origins.length === 0)
    throw new EngineError(
      'too-soon',
      'Nobody said where the product answers on this computer: ask for the field "localAddress" with the tool "ask", ' +
        'like "http://localhost:3000"',
    );
  const url = URL.canParse(screen.address) ? new URL(screen.address) : undefined;
  if (!url || url.username || url.password || !origins.includes(url.origin))
    throw new EngineError('outside', `The screens are taken at ${origins.join(', ')}, and nowhere else`);
  return screen;
}

/** Where the product answers on this computer, as the identity sheet says. */
export async function originsOf(project: Pick<Project, 'root'>): Promise<string[]> {
  const { localAddress } = (await identityOf(project)).values;
  return Array.isArray(localAddress) ? localAddress.map((one) => new URL(String(one)).origin) : [];
}

/** Each one is taken in all of them. A product that says nothing of its themes has the one it has. */
export async function themesOf(project: Pick<Project, 'root'>): Promise<(Theme | undefined)[]> {
  const { themes } = (await identityOf(project)).values;
  return Array.isArray(themes) && themes.length > 0 ? (themes as Theme[]) : [undefined];
}

/** A batch that corrects what the person pinned shows them these screens again. */
async function checkPointed(project: Project, batch: string, ids: string[]): Promise<void> {
  const names = [...new Set((await pointsOf(project, batch)).map(({ screen }) => screen))];
  const missing = names.filter((name) => !ids.includes(slugOf(name)));
  if (missing.length > 0)
    throw damaged(
      `The person sees again the screens that they pinned something on: name them the same way, ${missing.map((name) => `"${name}"`).join(', ')}`,
    );
}

/** Each account is one of the demonstration, and signs in where the screens are taken. */
async function checkAccounts(project: Project, screens: Screen[], origins: string[]): Promise<void> {
  const roles = new Set(screens.flatMap(({ account }) => (account === undefined ? [] : [account])));
  if (roles.size === 0) return;
  const demo = await demoOf(project);
  if (!demo)
    throw new EngineError('too-soon', 'There is no account of demonstration yet: say them with "demo_set"');
  for (const role of roles) {
    const { address } = stepsTo(demo, role);
    if (!origins.includes(new URL(address).origin))
      throw new EngineError(
        'outside',
        `The screens are taken at ${origins.join(', ')}: one signs in there too`,
      );
  }
}

/** Says which screens the batch at work changes. None is an answer too, and the review checks it. */
export async function setScreens(project: Project, given: unknown): Promise<string[]> {
  if (!Array.isArray(given) || given.length > mostScreens)
    throw damaged(`The screens of a batch are a list, with ${mostScreens} of them at most`);
  const origins = await originsOf(project);
  const screens = given.map((one) => screenFrom(one, origins));
  await checkAccounts(project, screens, origins);
  const ids = screens.map(({ id }) => id);
  if (new Set(ids).size < ids.length) throw damaged('Two screens have the same name');
  await alone(project.root, async () => {
    const batch = await batchAtWork(project);
    await checkPointed(project, batch, ids);
    // The same ones: what was taken of them stays.
    const before = await screensOf(project, batch);
    if (isDeepStrictEqual(before?.screens, screens)) return;
    const shown = before?.shown ? { shown: before.shown } : {};
    await writeScreens(project, batch, { at: new Date().toISOString(), screens, ...shown });
    await keepOnly(project.root, batch, []);
    await log(project, 'screens', { batch, screens: ids });
  });
  return ids;
}

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** What a review reads: the code, and what the batch says of its screens and of its workarounds. */
export async function printToReview(root: string, batch: string): Promise<string | undefined> {
  const [code, said] = [await printOfCode(root), await screensOf({ root }, batch)];
  const left = await printOfLeft(root, batch);
  return code && (said || left ? digest([code, said?.screens ?? null, left ?? null]) : code);
}

/** The marks of the images that the person saw, and found right, in every batch. */
export async function seenImages(root: string): Promise<Set<string>> {
  const right = (await saidIn(root)).filter(
    ({ act, remarks }) => act === 'look' && Object.keys(Object(remarks)).length === 0,
  );
  return new Set(right.flatMap(({ images }) => Object.values(Object(images)).map(String)));
}

/** The images that they saw and found right, and that are there as they were. */
export async function imagesSeen({ root }: Pick<Project, 'root'>): Promise<string[]> {
  const right = await seenImages(root);
  const paths = (await filesAt(root, ['.dummy-proof/batches'])).filter((path) => path.endsWith('.png'));
  const marks = await Promise.all(
    paths.map(async (path) => digestOf(await inside(root, path)).catch(() => '')),
  );
  return paths.filter((_, i) => right.has(marks[i] ?? ''));
}

/** The images of a batch, by their paths, and the mark of them all: what the person looks at. */
export const marksOf = (images: Shot[]): Record<string, string> =>
  Object.fromEntries(images.map(({ path, print }) => [path, print]));
/** `dropped`: what they were shown before, and that is not there any more. They say yes to that too. */
export const printOfShots = (images: Shot[], dropped: Dropped[] = []): string =>
  digest(dropped.length > 0 ? [marksOf(images), dropped] : marksOf(images));

/** Where the screens of a batch are, between what the agent says, what the app takes, and what the person sees. */
export type Look =
  | { state: 'unsaid' | 'none' }
  /** `failed`: the app has tried, and tries again when the agent wants it. */
  | { state: 'to-take'; screens: Screen[]; failed?: NonNullable<Screens['failed']> }
  | { state: 'to-see'; screens: Screen[]; dropped: Dropped[]; taken: NonNullable<Screens['taken']> }
  | { state: 'seen'; screens: Screen[]; dropped: Dropped[]; taken: NonNullable<Screens['taken']> }
  | {
      state: 'to-redo';
      screens: Screen[];
      dropped: Dropped[];
      taken: NonNullable<Screens['taken']>;
      remarks: Record<string, string>;
    };

/** Reads all of it again: the images are the ones that were taken, and of the code as it is. */
export async function lookOf(project: Pick<Project, 'root'>, batch: string): Promise<Look> {
  const { root } = project;
  const said = await screensOf({ root }, batch);
  if (!said) return { state: 'unsaid' };
  const { screens, failed, shown = [], wanted = '' } = said;
  const dropped = shown.filter(({ id }) => !screens.some((one) => one.id === id));
  if (screens.length === 0 && dropped.length === 0) return { state: 'none' };
  const tree = await printOfCode(root);
  const isAsIs = async ({ path, print }: Shot) =>
    (await digestOf(await inside(root, path)).catch(() => undefined)) === print;
  // They were shown some, and there is none any more: there is nothing to take, and that is for them to see.
  const none = { at: said.at, batch, tree: tree ?? '', images: [], blocked: [] };
  const taken = screens.length > 0 ? said.taken : none;
  const themes = await themesOf(project);
  const isWhole = (images: Shot[]) =>
    screens.every(({ id }) =>
      themes.every((theme) =>
        Object.keys(widths).every((device) =>
          images.some((one) => one.screen === id && one.theme === theme && one.device === device),
        ),
      ),
    );
  const isThere =
    taken &&
    (screens.length === 0 ||
      (taken.tree === tree &&
        taken.batch === batch &&
        taken.at > wanted &&
        // What a program wrote there says nothing: the app takes them once more.
        (await isOfApp(root, taken)))) &&
    isWhole(taken.images) &&
    (await Promise.all(taken.images.map(isAsIs))).every(Boolean);
  if (!isThere) {
    const isLast = failed && failed.tree === tree && failed.at > wanted;
    return { state: 'to-take', screens, ...(isLast ? { failed } : {}) };
  }
  const marks = marksOf(taken.images);
  // The same images again, after a remark: what they said of them still holds.
  const word = (await saidIn(root)).findLast(
    ({ act, place, images, without = [] }) =>
      act === 'look' &&
      Object(place).batch === batch &&
      isDeepStrictEqual(images, marks) &&
      isDeepStrictEqual(
        without,
        dropped.map(({ id }) => id),
      ),
  );
  if (!word) return { state: 'to-see', screens, dropped, taken };
  const remarks = Object(word.remarks) as Record<string, string>;
  return Object.keys(remarks).length > 0
    ? { state: 'to-redo', screens, dropped, taken, remarks }
    : { state: 'seen', screens, dropped, taken };
}

/** What the agent said that it saw on the images that are there now. */
export async function agentsLook(
  project: Pick<Project, 'root'>,
  batch: string,
): Promise<Screens['read'] | undefined> {
  const look = await lookOf(project, batch);
  const { read: said } = (await screensOf(project, batch)) ?? {};
  if (look.state !== 'to-see' || !said) return undefined;
  return said.print === printOfShots(look.taken.images, look.dropped) ? said : undefined;
}

/**
 * Keeps what the agent saw on the images of the batch at work. It looks at each screen, and says what is there: in a project
 * that goes on without the person, nobody else does. One that is wrong is corrected first.
 */
export async function readScreens(
  project: Project,
  seen: { screen: string; text: string }[],
): Promise<string[]> {
  if (!(await isFree(project.root)))
    throw new EngineError('not-at-work', 'The person looks at the screens of this project themselves');
  return alone(project.root, async () => {
    const batch = await batchAtWork(project);
    const look = await lookOf(project, batch);
    if (look.state !== 'to-see')
      throw new EngineError('too-soon', 'There is no image to look at now: the app has to take them first');
    const said = new Map((Array.isArray(seen) ? seen : []).map((one) => [one?.screen, one?.text]));
    const left = look.screens.filter(({ id }) => !isLine(said.get(id), 1_000)).map(({ id }) => id);
    if (left.length > 0)
      throw damaged(`Say what you see on each screen, in a line. Not said: ${left.join(', ')}`);
    if ([...said.values()].some((text) => looksSecret(String(text))))
      throw new EngineError('secret', 'What you say of a screen looks like it holds a key');
    const print = printOfShots(look.taken.images, look.dropped);
    const words = Object.fromEntries(look.screens.map(({ id }) => [id, String(said.get(id))]));
    const its = (await screensOf(project, batch)) as Screens;
    await writeScreens(project, batch, {
      ...its,
      read: { at: new Date().toISOString(), print, seen: words },
    });
    await log(project, 'read-screens', { batch });
    return look.screens.map(({ id }) => id);
  });
}

/** The agent has corrected something, or started the product: the app takes the screens again. */
export async function wantScreens(project: Project): Promise<void> {
  await alone(project.root, async () => {
    const batch = await batchAtWork(project);
    const said = await screensOf(project, batch);
    if (said && said.screens.length > 0)
      await writeScreens(project, batch, { ...said, wanted: new Date().toISOString() });
  });
}
