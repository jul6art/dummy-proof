// The images that the person joins to a box they sign: what they saw once the project is online.
import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import type { Place } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, inside, writeImage } from './files.ts';
import { boxAtWork, log } from './gate.ts';
import { identityOf } from './identity.ts';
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

/** Where the project is once it is online, as its identity sheet says, or nothing that a page could be opened at. */
export async function siteOf(project: Pick<Project, 'root'>): Promise<string | undefined> {
  const { domain } = (await identityOf(project)).values;
  if (typeof domain !== 'string') return undefined;
  const said = domain.trim();
  const address = /^https?:\/\//i.test(said) ? said : `https://${said}`;
  if (/\s/.test(said) || !URL.canParse(address)) return undefined;
  const { href, username, password } = new URL(address);
  return username || password ? undefined : href;
}

/**
 * Joins an image to a box. Its name is the one of what it shows: the same one twice is one. `as`: the one of an image that
 * the app takes of the site, and that takes the place of the one before.
 */
export async function joinImage(
  project: Project,
  place: Place,
  box: string,
  image: Buffer,
  as?: { device: Device; theme?: Theme },
): Promise<string> {
  return alone(project.root, async () => {
    const folder = await folderOf(project, place, box);
    if (image.length > heaviest || !sizeOf(image)) throw new EngineError('damaged', 'Not an image to join');
    const name = as
      ? ['site', as.device, ...(as.theme ? [as.theme] : [])].join('-')
      : createHash('sha256').update(image).digest('hex').slice(0, 16);
    const path = `${folder}/${name}.png`;
    const there = await filesAt(project.root, [folder]);
    if (there.includes(path) && !as) return path;
    if (!there.includes(path) && there.length >= most)
      throw new EngineError('damaged', `${most} images at most for one box`);
    await writeImage(project.root, path, image);
    await log(project, 'joined', { place, box });
    return path;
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
