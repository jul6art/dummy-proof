import { randomBytes } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { EngineError } from './errors.ts';
import { type Context, evidenceOf } from './evidence.ts';
import type { Expected } from './expected.ts';
import { alone, inside, read, remove, whenFree, write, writeImage } from './files.ts';
import { log } from './gate.ts';
import {
  brandFolder,
  brandFrom,
  brandOf,
  heaviestPicture,
  imagesOf,
  isOfBrand,
  keptFolder,
  mockupsFolder,
  mockupsOf,
  type Proposal,
} from './mockups.ts';
import type { Project } from './project.ts';
import { isText } from './questions.ts';
import { type Giver, thePerson } from './rulings.ts';
import { settle } from './settle.ts';
import { personFile, say } from './signed.ts';
import { readState, writeState } from './state.ts';
import { takeFiles } from './strays.ts';
import { digestOf, filesAt } from './tree.ts';

const place = { stage: 2 };
const made = `${mockupsFolder}/brand.json`;

/** What the person keeps of the proposals for an element, as they had them on screen, and what they say of it. */
export interface Choice {
  element: string;
  kept: { id: string; print: string }[];
  remark?: string;
}

/** Keeps what the person chose. An element that is not named stays as it was. */
export async function chooseMockups(
  project: Project,
  choices: Choice[],
  by: Giver = thePerson,
): Promise<void> {
  const { root } = project;
  if (!Array.isArray(choices) || choices.length === 0) throw new EngineError('damaged', 'Nothing is chosen');
  await alone(root, async () => {
    const { blocked, ...state } = await readState(project);
    if (state.stage !== 2) throw new EngineError('not-at-work', 'The mockups are chosen at the stage 2');
    const { elements } = await mockupsOf(project);
    const lines = choices.map(({ element, kept, remark }) => {
      const found = elements.find(({ id }) => id === element);
      if (!found) throw new EngineError('changed', `Not in the list any more: ${element}`);
      if (remark !== undefined && !isText(remark)) throw new EngineError('damaged', 'A remark has a text');
      const marks = kept.map(({ id, print }): [string, string] => {
        const one = found.proposals.find((proposal) => proposal.id === id);
        if (one?.print !== print) throw new EngineError('changed', `Not as it was on screen: ${id}`);
        return [id, print];
      });
      return { element, kept: Object.fromEntries(marks), ...(remark ? { remark } : {}) };
    });
    const at = new Date().toISOString();
    const chosen = lines.map((line) => {
      const request = `m-${at.replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;
      return { at, by, act: 'choose', place, request, ...line };
    });
    await say(root, personFile, ...chosen);
    if (blocked) await writeState(root, state);
    await log(project, 'chosen', { elements: lines.map(({ element }) => element) });
  });
  await settle(project, place);
}

/** What the app draws: a page of its own, that runs nothing. */
export interface Page {
  html: string;
  width: number;
  height: number;
  /** How many dots of the image for one of the page. */
  density: number;
  /** What the page does not paint stays clear. */
  isClear: boolean;
}

const imageAt = (file: string): Promise<Buffer> => whenFree(() => readFile(file));

/** A picture alone in its page, whole, whatever the size it says it has. */
const pictureIn = (picture: string | Buffer, padding = 0, ground = 'transparent'): string =>
  '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:' +
  `${ground}}img{display:block;box-sizing:border-box;width:100vw;height:100vh;padding:${padding}%;object-fit:contain}` +
  `</style><img alt="" src="data:image/${typeof picture === 'string' ? 'svg+xml' : 'png'};base64,${Buffer.from(picture).toString('base64')}">`;

/** A screen that the app took, from its top. */
const screenIn = (image: Buffer): string =>
  '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden}img{display:block;width:100vw}</style>' +
  `<img alt="" src="data:image/png;base64,${image.toString('base64')}">`;

/** A proposal in a theme, as the app draws it. Nothing when its file is gone. */
export async function pageOf(
  { root }: Pick<Project, 'root'>,
  { element, files, width, height }: Proposal,
  theme: 'light' | 'dark',
): Promise<Page | undefined> {
  const path = files[theme];
  if (path?.endsWith('.png')) {
    const image = await imageAt(await inside(root, path)).catch(() => undefined);
    // A logo is seen whole, on the ground of the page. A screen, from its top.
    const isPicture = isOfBrand(element);
    const html = image && (isPicture ? pictureIn(image) : screenIn(image));
    return html === undefined ? undefined : { html, width, height, density: 2, isClear: isPicture };
  }
  const text = path && (await read(root, path, heaviestPicture));
  if (!path || !text) return undefined;
  const isPicture = path.endsWith('.svg');
  return { html: isPicture ? pictureIn(text) : text, width, height, density: 2, isClear: isPicture };
}

/** The marks of what was made there. Without them, all of it is of the person. */
async function madeBefore(root: string): Promise<Record<string, string>> {
  try {
    return Object(JSON.parse((await read(root, made)) ?? '{}')) as Record<string, string>;
  } catch {
    return {};
  }
}

/** Leaves alone what the person has put there: only what was made here before is written over. */
async function writeBrand(project: Project, files: Map<string, string | Uint8Array>): Promise<void> {
  const { root } = project;
  const known = await madeBefore(root);
  const folder = await brandFolder(project);
  const written: Record<string, string> = {};
  for (const [name, content] of files) {
    const path = `${folder}/${name}`;
    const file = await inside(root, path);
    const mark = await digestOf(file).catch(() => undefined);
    if (mark && mark !== known[path]) continue;
    await (typeof content === 'string'
      ? write(root, path, content, heaviestPicture)
      : writeImage(root, path, content));
    written[path] = await digestOf(file);
  }
  const { ...left } = known;
  const gone: string[] = [];
  for (const [path, mark] of Object.entries(known)) {
    // Made from another logo, that they do not keep any more.
    const name = path.startsWith(`${folder}/`) ? path.slice(folder.length + 1) : '';
    if (!/^[^/\\]+$/.test(name) || files.has(name)) continue;
    delete left[path];
    const file = await inside(root, path);
    if ((await digestOf(file).catch(() => undefined)) !== mark) continue;
    await whenFree(() => rm(file));
    gone.push(path);
  }
  await write(root, made, `${JSON.stringify({ ...left, ...written }, null, 2)}\n`);
  // The stage does not allow the agent these files: they come from what the person chose.
  await takeFiles(project, [...Object.keys(written), ...gone]);
}

/**
 * Makes the images of what the person kept, and the files of the brand from their logo. The app draws, and not the agent:
 * what they sign is what they saw. An image of what they do not keep any more goes away.
 */
export async function keepImages(project: Project, draw: (page: Page) => Promise<Uint8Array>): Promise<void> {
  const { root } = project;
  const all = await mockupsOf(project);
  const images = imagesOf(all);
  const drawn: [string, Uint8Array][] = [];
  for (const { proposal, theme, path } of images) {
    const page = await pageOf(project, proposal, theme);
    if (page) drawn.push([path, await draw(page)]);
  }
  const brand = new Map<string, string | Uint8Array>();
  const from = brandFrom(all);
  const [theme = 'light'] = all.themes;
  if (from) {
    const contentAt = async (path = ''): Promise<string | Buffer> =>
      path.endsWith('.png')
        ? imageAt(await inside(root, path))
        : ((await read(root, path, heaviestPicture)) ?? '');
    const [logo, icon] = [await contentAt(from.logo.files[theme]), await contentAt(from.icon.files[theme])];
    const square = (side: number, padding = 0, ground?: string) =>
      draw({
        html: pictureIn(icon, padding, ground),
        width: side,
        height: side,
        density: 1,
        isClear: !ground,
      });
    const { width, height } = from.logo;
    brand.set('logo.png', await draw({ html: pictureIn(logo), width, height, density: 2, isClear: true }));
    for (const [name, path] of brandOf(all)) brand.set(name, await contentAt(path));
    brand.set('favicon-32.png', await square(32));
    for (const side of [180, 192, 512]) brand.set(`icon-${side}.png`, await square(side));
    brand.set('avatar.png', await square(1024, 12, theme === 'dark' ? '#111' : '#fff'));
  }
  await alone(root, async () => {
    // Chosen again meanwhile, these are the images of something else.
    const now = imagesOf(await mockupsOf(project)).map(({ proposal, path }) => `${path} ${proposal.print}`);
    if (now.join('\n') !== images.map(({ proposal, path }) => `${path} ${proposal.print}`).join('\n'))
      throw new EngineError('changed', 'The choice has changed since');
    for (const [path, image] of drawn) await writeImage(root, path, image);
    const wanted = new Set(images.map(({ path }) => path));
    for (const path of await filesAt(root, [keptFolder]))
      if (path.endsWith('.png') && !wanted.has(path)) await remove(root, path);
    if (brand.size > 0) await writeBrand(project, brand);
    await log(project, 'drew', { images: drawn.length });
  });
  await settle(project, place);
}

/** What these images are made from, when one of them is missing: the app makes them again. */
export async function imagesLeft(project: Project): Promise<string | undefined> {
  if ((await readState(project)).stage !== 2) return undefined;
  const images = imagesOf(await mockupsOf(project));
  const isLeft = async (expected: Expected) =>
    Boolean((await evidenceOf(project.root, expected, {} as Context)).reason);
  const isMissing = (await isLeft({ type: 'mockups', holds: 'images' })) || (await isLeft({ type: 'brand' }));
  if (!isMissing || images.length === 0) return undefined;
  const from = images.map(({ proposal, path }) => `${path} ${proposal.print}`);
  return [await brandFolder(project), ...from].join('\n');
}

/** An image that is kept, to be shown as it is. */
export const readImage = async (
  { root }: Pick<Project, 'root'>,
  path: string,
): Promise<Uint8Array | undefined> =>
  path.endsWith('.png') ? imageAt(await inside(root, path)).catch(() => undefined) : undefined;
