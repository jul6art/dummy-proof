// The images that the person joins to a box they sign: what they saw once the project is online.
import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import type { Place } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, inside, writeImage } from './files.ts';
import { boxAtWork, log } from './gate.ts';
import { sizeOf } from './images.ts';
import { joinedFolder } from './online.ts';
import type { Project } from './project.ts';
import { filesAt } from './tree.ts';

const most = 10;
const heaviest = 20 * 1024 * 1024;

async function folderOf(project: Project, place: Place, box: string): Promise<string> {
  const { expects } = (await boxAtWork(project, place, box)).box;
  if (expects.type !== 'signature' || !expects.joined)
    throw new EngineError('unproven', `The person joins nothing to the box ${box}`);
  return joinedFolder(place, box);
}

/** Joins an image to a box. Its name is the one of what it shows: the same one twice is one. */
export async function joinImage(project: Project, place: Place, box: string, image: Buffer): Promise<string> {
  return alone(project.root, async () => {
    const folder = await folderOf(project, place, box);
    if (image.length > heaviest || !sizeOf(image)) throw new EngineError('damaged', 'Not an image to join');
    const path = `${folder}/${createHash('sha256').update(image).digest('hex').slice(0, 16)}.png`;
    const there = await filesAt(project.root, [folder]);
    if (there.includes(path)) return path;
    if (there.length >= most) throw new EngineError('damaged', `${most} images at most for one box`);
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
