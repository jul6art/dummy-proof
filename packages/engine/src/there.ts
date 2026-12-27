// The screens that a project had before it was taken on. The app takes them, and they stand beside what the agent draws: the
// person keeps the ones that stay as they are.
import { adoptionOf } from './adoption.ts';
import { EngineError } from './errors.ts';
import { alone, append, read, write, writeImage } from './files.ts';
import { log } from './gate.ts';
import { NotTaken, type Take, type Took } from './looks.ts';
import { isOfBrand, mockupsFolder, mockupsOf, proposed, type Theme } from './mockups.ts';
import type { Project } from './project.ts';
import { type Device, type Failure, originsOf, widths } from './screens.ts';
import { settle } from './settle.ts';
import { readState } from './state.ts';

const file = `${mockupsFolder}/there.json`;
/** Below, it is cut: an image is there to be compared with another one. */
const tallest = 4096;

/** A screen that is there, that the app has to take. */
export interface There {
  element: string;
  title: string;
  address: string;
  device: Device;
  at: string;
  /** The app has tried, and tries again once the agent names it again. */
  failed?: { why: Failure; about?: string };
}

async function asked(root: string): Promise<There[]> {
  try {
    const all: unknown = JSON.parse((await read(root, file)) ?? '[]');
    return Array.isArray(all) ? all.filter((one) => typeof Object(one).element === 'string') : [];
  } catch {
    return [];
  }
}

const keep = (root: string, all: There[]) => write(root, file, `${JSON.stringify(all, null, 2)}\n`);

/** What the app still has to take, for what is in the list of the person now. */
export async function thereLeft(project: Pick<Project, 'root'>): Promise<There[]> {
  const all = await asked(project.root);
  if (all.length === 0 || (await readState(project as Project)).stage !== 2) return [];
  const { elements } = await mockupsOf(project);
  return all.filter(({ element }) => elements.some(({ id }) => id === element));
}

/** Names the screen that is there for an element of the list. The app opens it, and nothing of the agent draws it. */
export async function askForThere(project: Project, given: Record<string, unknown>): Promise<string> {
  const { root } = project;
  const { element, title, address, device } = given;
  return alone(root, async () => {
    if ((await readState(project)).stage !== 2)
      throw new EngineError('not-at-work', 'The screens that are there are taken at the stage 2');
    if (!(await adoptionOf(project)))
      throw new EngineError(
        'unknown',
        'This project started from an idea: it had no screen before. Draw them',
      );
    const { elements, themes } = await mockupsOf(project);
    const found = elements.find(({ id, name }) => id === element || name === element);
    if (!found) {
      const names = elements.map(({ id }) => id).join(', ') || 'nothing yet';
      throw new EngineError('unknown', `This is not in the list of the person. There is: ${names}`);
    }
    if (isOfBrand(found.id))
      throw new EngineError('damaged', `The ${found.id} is an SVG picture: give its file`);
    if (themes.length === 0)
      throw new EngineError('unknown', 'The person says first which themes the product has: ask "themes"');
    if (typeof title !== 'string' || !title.trim() || title.length > 120 || /\p{Cc}/u.test(title))
      throw new EngineError('damaged', 'A screen has a short title');
    if (typeof device !== 'string' || !Object.hasOwn(widths, device))
      throw new EngineError('damaged', `A screen is seen on: ${Object.keys(widths).join(', ')}`);
    const origins = await originsOf(project);
    const isIts = typeof address === 'string' && URL.canParse(address);
    if (!isIts || !origins.includes(new URL(address).origin))
      throw new EngineError(
        'outside',
        `The app opens the product on this computer, and nothing else: ${origins.join(', ') || 'the identity sheet has no address for it'}`,
      );
    const one: There = {
      element: found.id,
      title: title.trim(),
      address,
      device: device as Device,
      at: new Date().toISOString(),
    };
    const isSame = (other: There) => other.element === one.element && other.device === one.device;
    await keep(root, [...(await asked(root)).filter((other) => !isSame(other)), one]);
    await log(project, 'there', { element: found.id });
    return found.id;
  });
}

/** Takes the screens that are left, one after the other. One that cannot be taken says why, and the others go on. */
export async function takeThere(project: Project, take: (one: Take) => Promise<Took>): Promise<void> {
  const { root } = project;
  const [origins, { themes }] = [await originsOf(project), await mockupsOf(project)];
  for (const one of (await thereLeft(project)).filter(({ failed }) => !failed)) {
    const { element, title, address, device } = one;
    const images = new Map<Theme, Took>();
    let failed: There['failed'];
    for (const theme of themes) {
      if (failed) break;
      try {
        images.set(theme, await take({ address, steps: [], origins, device, theme }));
      } catch (error) {
        const { why, about } = error instanceof NotTaken ? error : new NotTaken('not-drawn');
        if (!(error instanceof NotTaken)) console.error(error);
        failed = { why, ...(about ? { about } : {}) };
      }
    }
    await alone(root, async () => {
      const all = await asked(root);
      const at = all.findIndex((other) => other.at === one.at && other.element === element);
      // Asked again meanwhile, or the stage is over: this is the image of something else.
      if (at < 0 || (await readState(project)).stage !== 2) return;
      if (failed) {
        await keep(root, all.with(at, { ...one, failed }));
        return log(project, 'not-taken', { element, why: failed.why });
      }
      const { elements } = await mockupsOf(project);
      const number = (elements.find(({ id }) => id === element)?.proposals.length ?? 0) + 1;
      const files: Partial<Record<Theme, string>> = {};
      let height = tallest;
      for (const [theme, took] of images) {
        const path = `${mockupsFolder}/${element}/${number}-${theme}.png`;
        await writeImage(root, path, took.image);
        files[theme] = path;
        height = Math.min(height, took.height);
      }
      const about = { id: `${element}/${number}`, element, title, at: new Date().toISOString() };
      await append(root, proposed, { ...about, width: widths[device], height, files, there: address });
      await keep(root, all.toSpliced(at, 1));
      await log(project, 'drawn', { proposal: about.id });
    });
  }
  // The agent has stopped for it: nobody else would say that they are there.
  if ((await readState(project)).stage === 2)
    await settle(project, { stage: 2 }, (one) => one.type === 'mockups' && one.holds === 'proposals');
}
