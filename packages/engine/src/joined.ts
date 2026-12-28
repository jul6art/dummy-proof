// The images that the person joins to a box they sign: what they saw once the project is online.
import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import type { Place } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, inside, writeImage } from './files.ts';
import { boxAtWork, log } from './gate.ts';
import { identityOf, isLocalHost } from './identity.ts';
import { sizeOf } from './images.ts';
import type { Theme } from './mockups.ts';
import { joinedFolder } from './online.ts';
import type { Project } from './project.ts';
import type { Device } from './screens.ts';
import { filesAt } from './tree.ts';

const most = 10;
const heaviest = 20 * 1024 * 1024;

async function folderOf(project: Project, place: Place, box: string): Promise<string> {
  const { expects } = (await boxAtWork(project, place, box)).box;
  if (expects.type !== 'signature' || !expects.joined)
    throw new EngineError('unproven', `The person joins nothing to the box ${box}`);
  return joinedFolder(place, box);
}

/** The other names of this machine. An address is written in one way once it is read: `127.1` is `127.0.0.1`. */
const isThisOne = (hostname: string): boolean =>
  isLocalHost(hostname.replace(/\.$/, '')) || /^(0\.0\.0\.0|\[::(ffff:(7f\w\w|0):\w+)?\])$/.test(hostname);

/**
 * Where the project is once it is online, as its identity sheet says, or nothing that a page could be opened at. What
 * answers on this machine is not online: any program can be behind it.
 */
export async function siteOf(project: Pick<Project, 'root'>): Promise<string | undefined> {
  const { domain } = (await identityOf(project)).values;
  if (typeof domain !== 'string') return undefined;
  const said = domain.trim();
  const address = /^https?:\/\//i.test(said) ? said : `https://${said}`;
  if (/\s/.test(said) || !URL.canParse(address)) return undefined;
  const { href, hostname, username, password } = new URL(address);
  return username || password || isThisOne(hostname) ? undefined : href;
}

/** An image to join. `as`: the one that the app takes of the site, and that takes the place of the one before. */
export interface Joined {
  image: Buffer;
  as?: { device: Device; theme?: Theme };
}

/** Whether an image is too heavy to be joined. */
export const isTooHeavy = (image: Uint8Array): boolean => image.length > heaviest;

const nameOf = ({ image, as }: Joined): string =>
  as
    ? ['site', as.device, ...(as.theme ? [as.theme] : [])].join('-')
    : createHash('sha256').update(image).digest('hex').slice(0, 16);

/** Joins images to a box, all of them or none. The name of one is the one of what it shows: the same one twice is one. */
export async function joinImages(
  project: Project,
  place: Place,
  box: string,
  images: Joined[],
): Promise<string[]> {
  return alone(project.root, async () => {
    const folder = await folderOf(project, place, box);
    if (images.some(({ image }) => isTooHeavy(image) || !sizeOf(image)))
      throw new EngineError('damaged', 'Not an image to join');
    const there = await filesAt(project.root, [folder]);
    const all = images.map((one) => ({ ...one, path: `${folder}/${nameOf(one)}.png` }));
    if (new Set([...there, ...all.map(({ path }) => path)]).size > most)
      throw new EngineError('damaged', `${most} images at most for one box`);
    for (const { image, as, path } of all) {
      if (there.includes(path) && !as) continue;
      await writeImage(project.root, path, image);
      await log(project, 'joined', { place, box });
    }
    return all.map(({ path }) => path);
  });
}

/** Takes one of them away. */
export async function removeJoined(project: Project, place: Place, box: string, path: string): Promise<void> {
  await alone(project.root, async () => {
    const folder = await folderOf(project, place, box);
    if (!(await filesAt(project.root, [folder])).includes(path))
      throw new EngineError('unknown', `Nothing of the box ${box} is there`);
    await rm(await inside(project.root, path));
    await log(project, 'unjoined', { place, box });
  });
}
