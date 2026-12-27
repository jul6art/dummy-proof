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

/** Where the images of a Markdown text are, as it says it, in its order. */
function linksIn(text: string): string[] {
  const inMarkdown = /!\[[^\]]*\]\(\s*(?:<([^>\n]+)>|([^)\s]+))/g;
  const inHtml = /<img\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  const found = [...text.matchAll(inMarkdown), ...text.matchAll(inHtml)];
  return found
    .toSorted((one, other) => one.index - other.index)
    .flatMap(([, one, other]) => ((one ?? other) ? [String(one ?? other)] : []));
}

function decoded(link: string): string {
  try {
    return decodeURIComponent(link);
  } catch {
    return link;
  }
}

/**
 * The images that a document of the project shows, each by its path from the root when it is in the project. What is on
 * another site, like a badge, is not one of them.
 */
export async function linkedImages(
  root: string,
  path: string,
  text: string,
): Promise<{ link: string; name?: string }[]> {
  const links = linksIn(text).filter((link) => !/^([a-z][a-z\d+.-]*:|\/\/)/i.test(link));
  return Promise.all(
    links.map(async (link) => {
      const [file = ''] = link.split(/[?#]/);
      const name = await nameOf(root, resolve(root, dirname(path), decoded(file))).catch(unlessOutside);
      return { link, ...(name === undefined ? {} : { name }) };
    }),
  );
}
