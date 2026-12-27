import { randomBytes } from 'node:crypto';
import type { Box, Place } from './checklist.ts';
import { demoOf, stepsTo } from './demo.ts';
import { EngineError } from './errors.ts';
import { alone, append, inside, writeImage } from './files.ts';
import { printOfCode } from './findings.ts';
import { gateOf, log } from './gate.ts';
import type { Theme } from './mockups.ts';
import type { Project } from './project.ts';
import { prove } from './prove.ts';
import { isText } from './questions.ts';
import {
  batchAtWork,
  type Device,
  type Failure,
  keepOnly,
  lookOf,
  marksOf,
  originsOf,
  printOfShots,
  type Screen,
  type Screens,
  type Shot,
  type Step,
  screensOf,
  shotsFolder,
  themesOf,
  widths,
  writeScreens,
} from './screens.ts';
import { placeAtWork, readState, writeState } from './state.ts';
import { digestOf } from './tree.ts';
import { personFile } from './words.ts';

export { type Failure, printOfShots, wantScreens, widths } from './screens.ts';

/** What the app takes: one screen, at one width, in one theme. */
export interface Take {
  address: string;
  steps: Step[];
  device: Device;
  theme?: Theme;
  /** What is done before, to go in with an account of demonstration. */
  signIn?: { address: string; steps: Step[] };
  /** The only places it can reach. */
  origins: string[];
}
/** Its image, and the other machines that the page asked for. */
export interface Took {
  image: Uint8Array;
  height: number;
  blocked: string[];
}

/** Why a screen was not taken. The agent and the person read it. */
export class NotTaken extends Error {
  readonly why: Failure;
  readonly about: string | undefined;

  constructor(why: Failure, about?: string) {
    super(about ? `${why}: ${about}` : why);
    this.why = why;
    this.about = about;
  }
}

interface Left {
  batch: string;
  box: string;
  screens: Screen[];
  /** The mark of the code, and of what was asked: tried once for these. */
  print: string;
}

const boxIn = (boxes: Box[]) => boxes.find(({ expects }) => expects.type === 'screens');

/** The screens the app has to take now: once the batch is reviewed, and as long as they are not there. */
export async function screensLeft(project: Project): Promise<Left | undefined> {
  const place = placeAtWork(await readState(project));
  if (!('batch' in place)) return undefined;
  const { batch } = place;
  const look = await lookOf(project, batch);
  if (look.state !== 'to-take' || look.failed) return undefined;
  const { boxes } = await gateOf(project, place);
  const box = boxIn(boxes);
  const isReviewed = boxes.every(({ expects, status }) => expects.type !== 'review' || status !== 'empty');
  if (!box || box.status === 'waived' || !isReviewed) return undefined;
  const { at, wanted = '' } = (await screensOf(project, batch)) as Screens;
  return {
    batch,
    box: box.id,
    screens: look.screens,
    print: [batch, at, wanted, (await themesOf(project)).join(), await printOfCode(project.root)].join(' '),
  };
}

/**
 * Takes the screens of the batch at work, and keeps the images with it. The app takes them, and not the agent: what the
 * person looks at is what the product shows.
 */
export async function takeScreens(project: Project, take: (one: Take) => Promise<Took>): Promise<void> {
  const { root } = project;
  const left = await screensLeft(project);
  if (!left) return;
  const { batch, screens, box } = left;
  const tree = (await printOfCode(root)) ?? '';
  const themes = await themesOf(project);
  const origins = await originsOf(project);
  const images: [Omit<Shot, 'print'>, Uint8Array][] = [];
  const blocked = new Set<string>();
  let failed: Screens['failed'];
  const demo = screens.some(({ account }) => account !== undefined) ? await demoOf(project) : undefined;
  for (const { id, address, steps, account } of screens) {
    for (const theme of themes) {
      for (const device of Object.keys(widths) as Device[]) {
        if (failed) continue;
        const about = { device, ...(theme ? { theme } : {}) };
        try {
          // It was there when the agent named it: the accounts have changed since.
          if (account !== undefined && !demo?.accounts.some(({ role }) => role === account))
            throw new NotTaken('no-step', account);
          const as = demo && account !== undefined ? { signIn: stepsTo(demo, account) } : {};
          const { image, height, ...took } = await take({ address, steps, origins, ...as, ...about });
          const path = `${shotsFolder(batch)}/${[id, device, ...(theme ? [theme] : [])].join('-')}.png`;
          images.push([{ path, screen: id, ...about, height }, image]);
          for (const one of took.blocked) blocked.add(one);
        } catch (error) {
          const { why, about: what } = error instanceof NotTaken ? error : new NotTaken('not-drawn');
          if (!(error instanceof NotTaken)) console.error(error);
          failed = { at: new Date().toISOString(), tree, screen: id, why, ...(what ? { about: what } : {}) };
        }
      }
    }
  }
  await alone(root, async () => {
    // Said again or written again meanwhile, these are the images of something else.
    const now = await screensLeft(project);
    if (now?.print !== left.print) throw new EngineError('changed', 'The screens have changed since');
    const { taken: _, failed: __, ...said } = (await screensOf(project, batch)) as Screens;
    if (failed) {
      await writeScreens(project, batch, { ...said, failed });
      return log(project, 'not-taken', { batch, screen: failed.screen, why: failed.why });
    }
    const shots: Shot[] = [];
    for (const [shot, image] of images) {
      await writeImage(root, shot.path, image);
      shots.push({ ...shot, print: await digestOf(await inside(root, shot.path)) });
    }
    await keepOnly(
      root,
      batch,
      shots.map(({ path }) => path),
    );
    const taken = { at: new Date().toISOString(), tree, images: shots, blocked: [...blocked].sort() };
    const names = screens.map(({ id, name }) => ({ id, name }));
    const others = (said.shown ?? []).filter(({ id }) => !names.some((one) => one.id === id));
    await writeScreens(project, batch, { ...said, shown: [...others, ...names], taken });
    await log(project, 'taken', { batch, images: shots.length });
  });
  await prove(project, { batch }, box);
}

/**
 * What the person saw, the images of all the screens: `seen` is their mark. Nothing to say means that they are right. A
 * remark has them made again.
 */
export async function lookAt(
  project: Project,
  seen: string,
  remarks: { screen: string; text: string }[],
): Promise<void> {
  const place: Place = { batch: await batchAtWork(project) };
  const box = boxIn((await gateOf(project, place)).boxes);
  await alone(project.root, async () => {
    const look = await lookOf(project, await batchAtWork(project));
    const isThere = 'taken' in look && printOfShots(look.taken.images, look.dropped) === seen;
    if (!box || !isThere) throw new EngineError('changed', 'These screens have changed since they were read');
    const names = new Set([...look.screens, ...look.dropped].map(({ id }) => id));
    if (!Array.isArray(remarks) || !remarks.every(({ screen, text }) => names.has(screen) && isText(text)))
      throw new EngineError('damaged', 'A remark names a screen, and says something of it');
    const at = new Date().toISOString();
    await append(project.root, personFile, {
      at,
      by: 'the person',
      act: 'look',
      place,
      request: `s-${at.replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`,
      images: marksOf(look.taken.images),
      ...(look.dropped.length > 0 ? { without: look.dropped.map(({ id }) => id) } : {}),
      remarks: Object.fromEntries(remarks.map(({ screen, text }) => [screen, text])),
    });
    const { blocked, ...state } = await readState(project);
    if (blocked) await writeState(project.root, state);
    await log(project, 'looked', { place, remarks: remarks.length });
  });
  if (box) await prove(project, place, box.id);
}
