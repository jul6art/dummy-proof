// What an image says of itself, and the ones that a text shows.
import { dirname, resolve } from 'node:path';
import { unlessOutside } from './errors.ts';
import { nameOf } from './tree.ts';

/** The size a PNG says, when it is whole. */
export function sizeOf(image: Buffer): { width: number; height: number } | undefined {
  const starts = image.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!starts || image.length < 45 || image.toString('latin1', 12, 16) !== 'IHDR') return undefined;
  if (image.toString('latin1', image.length - 8, image.length - 4) !== 'IEND') return undefined;
  return { width: image.readUInt32BE(16), height: image.readUInt32BE(20) };
}

/** What each kind begins with, two letters by byte. */
const starts: [type: string, sign: RegExp][] = [
  ['image/png', /^89504e470d0a1a0a/],
  ['image/jpeg', /^ffd8ff/],
  ['image/gif', /^47494638(37|39)61/],
  ['image/webp', /^52494646.{8}57454250/],
  ['image/avif', /^.{8}66747970617669(66|73)/],
  ['image/bmp', /^424d.{8}00000000/],
  ['image/x-icon', /^00000100..00/],
];

/** What an image is by its first bytes, whatever its name says. */
export function imageTypeOf(image: Buffer): string | undefined {
  const start = image.toString('hex', 0, 16);
  return starts.find(([, sign]) => sign.test(start))?.[0];
}

/** An image that a text shows: what it says of it, and its path from the root when it is in the project. */
export interface Linked {
  link: string;
  name?: string;
  /** On another site, like a badge: it can become another one. Or written in a way that is not read here. */
  is?: 'elsewhere' | 'unread';
}

const plain = /!\[(?:[^[\]]|\[[^[\]]*\])*\]\(\s*(?:<([^>\n]+)>|([^)\s]+))/g;
const tag = /<img((?:\s+[\w-]+\s*=\s*(?:"[^"]*"|'[^']*'))+)\s*\/?>/gi;
const attribute = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/** All that could show an image: a name given to its address, a tag, a style. */
const any =
  /!\[|<(?:img|picture|source|image|svg|video|object|embed|iframe|input|link|style)\b|<[a-z][^>]{0,2000}\bstyle\s*=/gi;

/** The address of an image written as a tag, when nothing else of it shows one. */
function sourceIn(attributes: string): string | undefined {
  const all = [...attributes.matchAll(attribute)].map(([, name = '', one, other]) => [
    name.toLowerCase(),
    one ?? other,
  ]);
  if (all.some(([name = '']) => ['srcset', 'style'].includes(name))) return undefined;
  return all.find(([name]) => name === 'src')?.[1];
}

/** The images of a Markdown text, in its order. What could show another one is said too: nobody can compare that. */
function saidIn(text: string): { said: string; isRead: boolean }[] {
  const at = new Map<number, string | undefined>([
    ...[...text.matchAll(plain)].map(({ index, 1: one, 2: other }) => [index, one ?? other] as const),
    ...[...text.matchAll(tag)].map(({ index, 1: inside = '' }) => [index, sourceIn(inside)] as const),
  ]);
  return [...text.matchAll(any)].map(({ index }) => {
    const address = at.get(index);
    const [line = ''] = text.slice(index, index + 80).split('\n');
    return { said: address ?? line, isRead: address !== undefined };
  });
}

function decoded(link: string): string {
  try {
    return decodeURIComponent(link);
  } catch {
    return link;
  }
}

/** The images that a document of the project shows. */
export async function linkedImages(root: string, path: string, text: string): Promise<Linked[]> {
  return Promise.all(
    saidIn(text).map(async ({ said, isRead }): Promise<Linked> => {
      const link = said.slice(0, 200);
      if (!isRead) return { link, is: 'unread' };
      if (/^(https?:)?\/\//i.test(said)) return { link, is: 'elsewhere' };
      const [file = ''] = said.split(/[?#]/);
      const name = await nameOf(root, resolve(root, dirname(path), decoded(file))).catch(unlessOutside);
      return { link, ...(name === undefined ? {} : { name }) };
    }),
  );
}
