// The logos that the person made with a tool of theirs. The app takes the files, and they stand beside what the agent draws:
// the person keeps the ones they want, as they do for the others.
import { EngineError } from './errors.ts';
import { alone, append, readLines, write, writeImage } from './files.ts';
import { log } from './gate.ts';
import { sizeOf } from './images.ts';
import {
  heaviestPicture,
  isOfBrand,
  isProposal,
  kindOf,
  mockupsFolder,
  mockupsOf,
  onlyDraws,
  printFor,
  proposed,
  type Theme,
} from './mockups.ts';
import type { Project } from './project.ts';
import { looksSecret } from './secrets.ts';
import { personFile, say } from './signed.ts';
import { readState } from './state.ts';

/** A file that they chose. A picture made of dots comes as a PNG, drawn again by the app. */
export interface Brought {
  name: string;
  /** Missing when it is too heavy to be read. */
  content?: Buffer;
}

/** Why one is not taken. `runs`: something in it is not a drawing, or comes from elsewhere. */
export type NotBrought = 'not-an-image' | 'too-heavy' | 'runs' | 'secret';

export interface BroughtIn {
  /** The proposals that they are now. */
  proposals: string[];
  /** The files that were left out, and why. The others are taken all the same. */
  refused: { name: string; why: NotBrought }[];
}

const most = 20;
/** Of a picture made of dots. */
const heaviestImage = 20 * 1024 * 1024;
/** The longest side of an SVG picture as it is drawn: it is as sharp in any size. */
const side = 512;

type Drawing = { kind: 'svg'; text: string } | { kind: 'png'; image: Buffer };
interface Picture {
  name: string;
  drawing: Drawing;
  width: number;
  height: number;
}

/** The numbers that an SVG picture says of its size. Without them, it is a square. */
function sizeIn(svg: string): { width: number; height: number } {
  const [tag = ''] = /<svg[^>]*>/i.exec(svg) ?? [];
  const box = /\sviewBox\s*=\s*["']\s*[-+\d.e]+[\s,]+[-+\d.e]+[\s,]+([\d.e+]+)[\s,]+([\d.e+]+)\s*["']/i.exec(
    tag,
  );
  const said = (name: string) =>
    new RegExp(`\\s${name}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, 'i').exec(tag)?.[1];
  const [width, height] = [Number(box?.[1] ?? said('width')), Number(box?.[2] ?? said('height'))];
  return width > 0 && height > 0 && Number.isFinite(width / height)
    ? { width, height }
    : { width: 1, height: 1 };
}

/** As large as it is drawn: from 16 to 2048 on a side, that the images hold twice. */
function fitted({ width, height }: { width: number; height: number }, longest: number) {
  const scale = longest / Math.max(width, height);
  const within = (size: number) => Math.min(2048, Math.max(16, Math.round(size * scale)));
  return { width: within(width), height: within(height) };
}

function pictureOf({ name, content }: Brought): Picture | NotBrought {
  if (!content) return 'too-heavy';
  const size = sizeOf(content);
  if (size) {
    if (content.length > heaviestImage) return 'too-heavy';
    if (size.width === 0 || size.height === 0) return 'not-an-image';
    const longest = Math.min(2048, Math.max(size.width, size.height) / 2);
    return { name, drawing: { kind: 'png', image: content }, ...fitted(size, longest) };
  }
  if (content.length > heaviestPicture) return 'too-heavy';
  const text = content.toString('utf8').replace(/^\uFEFF/, '');
  if (kindOf(text) !== 'svg' || !/\sxmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/.test(text))
    return 'not-an-image';
  if (!onlyDraws(text, true)) return 'runs';
  // An image that is in the file is a long word that nobody chose.
  if (looksSecret(text.replace(/;base64,[\w+/=\s]*/g, ''))) return 'secret';
  return { name, drawing: { kind: 'svg', text }, ...fitted(sizeIn(text), side) };
}

const ends: [RegExp, Theme][] = [
  [/[-\u2011_ .]+(light|clair)$/i, 'light'],
  [/[-\u2011_ .]+(dark|sombre)$/i, 'dark'],
];

/** The files that make one proposal: alone, for every theme, or two whose names say their theme, and nothing else apart. */
function pairs(pictures: Picture[], themes: Theme[]): { title: string; its: Map<Theme, Picture> }[] {
  const named = pictures.map((picture) => {
    const end = ends.find(([one]) => one.test(picture.name));
    return { picture, theme: end?.[1], base: end ? picture.name.replace(end[0], '') : picture.name };
  });
  const both = (base: string) => {
    const its = new Map(
      named.flatMap((one) => (one.base === base && one.theme ? [[one.theme, one.picture]] : [])),
    );
    return themes.length > 1 && themes.every((theme) => its.has(theme)) ? its : undefined;
  };
  const done = new Set<string>();
  return named.flatMap(({ picture, theme, base }) => {
    const its = theme && both(base);
    if (!its) return [{ title: picture.name, its: new Map(themes.map((one) => [one, picture])) }];
    if (done.has(base)) return [];
    done.add(base);
    return [{ title: base, its }];
  });
}

const titleOf = (name: string): string =>
  name
    .replace(/\.[^.]*$/, '')
    .replace(/\p{Cc}/gu, ' ')
    .trim()
    .slice(0, 120) || 'logo';

/** Takes the files that the person chose for a logo, or for an icon: each one is a proposal, and it is said to be theirs. */
export async function bringLogos(project: Project, element: string, files: Brought[]): Promise<BroughtIn> {
  const { root } = project;
  if (files.length === 0 || files.length > most)
    throw new EngineError('damaged', `From 1 to ${most} files at a time`);
  return alone(root, async () => {
    if ((await readState(project)).stage !== 2)
      throw new EngineError('not-at-work', 'The logos are given at the stage 2');
    const { elements, themes } = await mockupsOf(project);
    const found = elements.find(({ id }) => id === element);
    if (!found || !isOfBrand(element))
      throw new EngineError('changed', `Not in the list any more: ${element}`);
    if (themes.length === 0) throw new EngineError('changed', 'The themes of the product are not said');
    const refused: BroughtIn['refused'] = [];
    const pictures: Picture[] = [];
    for (const file of files) {
      const picture = pictureOf(file);
      if (typeof picture === 'string') refused.push({ name: file.name, why: picture });
      else pictures.push({ ...picture, name: titleOf(file.name) });
    }
    // Of `logo` and `logo-white`, the first one is the one of the product.
    pictures.sort((one, other) => one.name.length - other.name.length);
    const at = new Date().toISOString();
    // What was drawn since the list was read has its number already: one that is not counted would be written over.
    const lines = (await readLines(root, proposed)).filter(isProposal);
    let number = lines.filter((one) => one.element === element).length;
    const given: Record<string, string> = {};
    for (const { title, its } of pairs(pictures, themes)) {
      const id = `${element}/${++number}`;
      const paths: Partial<Record<Theme, string>> = {};
      const isOne = new Set(its.values()).size === 1;
      for (const [theme, { drawing }] of its) {
        const path = `${mockupsFolder}/${element}/${number}${isOne ? '' : `-${theme}`}.${drawing.kind}`;
        if (drawing.kind === 'svg') await write(root, path, drawing.text, heaviestPicture);
        else await writeImage(root, path, drawing.image);
        paths[theme] = path;
      }
      const { width = side, height = side } = its.values().next().value ?? {};
      await append(root, proposed, { id, element, title, at, width, height, files: paths });
      await log(project, 'drawn', { proposal: id });
      given[id] = await printFor(project, paths);
    }
    const proposals = Object.keys(given);
    if (proposals.length > 0)
      await say(root, personFile, { at, by: 'the person', act: 'give', place: { stage: 2 }, element, given });
    return { proposals, refused };
  });
}
