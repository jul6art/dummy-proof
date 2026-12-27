// The card of the project, as the person sees it before they sign it.
import { versionOf } from './commits.ts';
import { unlessOutside } from './errors.ts';
import { inside, read } from './files.ts';
import { linkedImages } from './images.ts';
import { blocksOf, type Inline } from './markdown.ts';
import type { Project } from './project.ts';
import { digestOf } from './tree.ts';

export const showcase = 'docs/showcase.md';
const longest = 256 * 1024;

/** An image that a document shows, and the mark of what it is now. */
export interface Shown {
  path: string;
  print: string;
}

export interface Showcase {
  title: string;
  /** Its first words, under its title. */
  lead: string;
  /** How many things a person does with the product: the lines of its first list. */
  features: number;
  images: Shown[];
  /** The addresses of the ones on other sites. The person has seen them nowhere, and they can change. */
  elsewhere: string[];
  /** The number of the version that is tagged. */
  version?: string;
}

const wordsOf = (inlines: Inline[]): string =>
  inlines.map((one) => ('inlines' in one ? wordsOf(one.inlines) : one.text)).join('');

/** The images that a document shows, and that are there. */
export async function imagesShown({ root }: Pick<Project, 'root'>, path: string): Promise<Shown[]> {
  const text = await read(root, path, longest).catch(unlessOutside);
  if (text === undefined) return [];
  const names = (await linkedImages(root, path, text)).flatMap(({ name }) => (name ? [name] : []));
  const images = [...new Set(names)].filter((name) => name.endsWith('.png'));
  const shown = await Promise.all(
    images.map(async (name) => {
      const print = await digestOf(await inside(root, name)).catch(() => undefined);
      return print ? [{ path: name, print }] : [];
    }),
  );
  return shown.flat();
}

/** What the card says of the project, or nothing before it is written. */
export async function showcaseOf(project: Pick<Project, 'root'>): Promise<Showcase | undefined> {
  const text = await read(project.root, showcase, longest).catch(unlessOutside);
  if (!text?.trim()) return undefined;
  // What the form says of itself is not for the ones who read the card.
  const blocks = blocksOf(text.replace(/<!--[\s\S]*?(-->|$)/g, ''));
  const [first, ...others] = blocks;
  const hasTitle = first?.kind === 'title';
  const next = hasTitle ? others[0] : first;
  const list = blocks.find((one) => one.kind === 'list');
  const version = await versionOf(project.root);
  return {
    title: hasTitle ? wordsOf(first.inlines) : '',
    lead: next?.kind === 'text' ? wordsOf(next.inlines) : '',
    features: list?.kind === 'list' ? list.items.length : 0,
    images: await imagesShown(project, showcase),
    elsewhere: [
      ...new Set(
        (await linkedImages(project.root, showcase, text)).flatMap(({ link, is }) =>
          is === 'elsewhere' ? [link] : [],
        ),
      ),
    ],
    ...(version ? { version } : {}),
  };
}
