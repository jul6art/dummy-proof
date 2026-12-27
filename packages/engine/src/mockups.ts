import { EngineError } from './errors.ts';
import { alone, append, inside, readLines, write } from './files.ts';
import { log } from './gate.ts';
import { identityOf } from './identity.ts';
import type { Project } from './project.ts';
import { rulingsOf } from './rulings.ts';
import { looksSecret } from './secrets.ts';
import { readState } from './state.ts';
import { digestOf } from './tree.ts';
import { personFile } from './words.ts';

export const mockupsFolder = '.dummy-proof/mockups';
/** The images of what the person kept. */
export const keptFolder: string = `${mockupsFolder}/kept`;
export const proposed: string = `${mockupsFolder}/proposals.jsonl`;

/** Fewer than that is not a choice. */
export const least = 3;
export type Theme = 'light' | 'dark';

/** One way to draw an element. Its files are a page or a picture, that the app draws: nothing in them runs. */
export interface Proposal {
  /** `home-page/2` */
  id: string;
  element: string;
  title: string;
  at: string;
  width: number;
  height: number;
  /** The file of each theme of the project. A picture can be the same one in both. */
  files: Partial<Record<Theme, string>>;
  /** The address of the screen that was there already, that the app took. Its files are images. */
  there?: string;
  /** The mark of these files as they are now. */
  print: string;
}

/** Whether there is enough to choose from. A screen that is there already can stay as it is: it is enough by itself. */
export const isEnough = ({ proposals }: Pick<MockupElement, 'proposals'>): boolean =>
  proposals.length >= least || proposals.some(({ there }) => there !== undefined);

/** What the person listed to be drawn: a logo, a screen, an email. */
export interface MockupElement {
  id: string;
  name: string;
  proposals: Proposal[];
  /** The ids of the ones the person kept, that are still as they saw them. */
  kept: string[];
  /** What they said of it last. */
  remark?: string;
  /** It waits for the person: they have not chosen, or something was drawn since. What they had redone is for the agent. */
  isToChoose: boolean;
}

export interface Mockups {
  /** Nothing before the person decided the list. */
  elements: MockupElement[];
  /** They decided that the product has nothing to draw: it has no screen, and no logo. */
  isNothing: boolean;
  /** Nothing before the person said which ones the product has. */
  themes: Theme[];
}

const damaged = (message: string) => new EngineError('damaged', message);

/** The name of a folder that every system takes, from the words of a person. */
export const slugOf = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

const reserved = /^(kept|con|prn|aux|nul|com\d|lpt\d)$/;

/** The answer of a person whose product has nothing to draw. It is a list too, and an empty one. */
export const nothingToDraw = 'nothing';

/** Typed by the person, it is said in one of the languages of the app: no element has this name. */
const isNothing = (words: string): boolean =>
  /^(nothing|nothing to draw|rien|rien à dessiner)\.?$/i.test(words.trim().normalize());

/** The elements to draw, from the words of an option or of the person: their names, with commas. */
export function elementsFrom(words: string): { id: string; name: string }[] {
  if (isNothing(words)) return [];
  const found = words
    .split(/[,\n]/)
    .map((one) => one.trim())
    .filter(Boolean)
    .map((name) => ({ id: slugOf(name), name }));
  const isGood =
    found.length > 0 &&
    found.length <= 30 &&
    found.every(({ id, name }) => id !== '' && name.length <= 40 && !reserved.test(id)) &&
    new Set(found.map(({ id }) => id)).size === found.length;
  if (!isGood) throw damaged('A list to draw is made of short names, with commas: "logo, icon, home page"');
  return found;
}

/** What is a logo, or the icon of the product: it is drawn as a picture, that stays sharp at any size. */
export const isOfBrand = (element: string): boolean => element === 'logo' || element === 'icon';

const isFile = (value: unknown): value is Omit<Proposal, 'print'> => {
  const { id, element, title, at, width, height, files } = Object(value) as Record<string, unknown>;
  const paths = Object.values(Object(files) as object);
  return (
    [id, element, title, at].every((one) => typeof one === 'string') &&
    typeof width === 'number' &&
    typeof height === 'number' &&
    paths.length > 0 &&
    // Its own folder, and no other: the app draws what is there.
    paths.every(
      (one) => typeof one === 'string' && one.startsWith(`${mockupsFolder}/`) && !one.includes('..'),
    )
  );
};

async function printFor({ root }: Pick<Project, 'root'>, files: Proposal['files']): Promise<string> {
  const marks = Object.entries(files).map(async ([theme, path]) => {
    return `${theme}:${await digestOf(await inside(root, path)).catch(() => 'gone')}`;
  });
  return (await Promise.all(marks)).sort().join(' ');
}

/** What is to be drawn, what the agent proposed for each, and what the person kept. All of it is read again. */
export async function mockupsOf(project: Pick<Project, 'root'>): Promise<Mockups> {
  const { root } = project;
  const [rulings, { values }, lines, words] = await Promise.all([
    rulingsOf({ root }),
    identityOf({ root }),
    readLines(root, proposed),
    readLines(root, personFile),
  ]);
  // Decided again, the last list is the one.
  const list = rulings.findLast(({ about }) => about === 'mockups');
  const proposals = await Promise.all(
    lines.filter(isFile).map(async (one) => ({ ...one, print: await printFor(project, one.files) })),
  );
  const elements = (list ? elementsFrom(list.answer) : []).map((one): MockupElement => {
    const its = proposals.filter(({ element }) => element === one.id);
    const said = words.findLast(({ act, element }) => act === 'choose' && element === one.id);
    const marks = Object(said?.kept) as Record<string, unknown>;
    const kept = its.filter(({ id, print }) => marks[id] === print).map(({ id }) => id);
    const remark = typeof said?.remark === 'string' ? said.remark : undefined;
    const isSeen = said !== undefined && String(said.at) >= (its.at(-1)?.at ?? '');
    return {
      ...one,
      proposals: its,
      kept,
      ...(remark ? { remark } : {}),
      isToChoose: isEnough({ proposals: its }) && (!isSeen || (kept.length === 0 && !remark)),
    };
  });
  return {
    elements,
    isNothing: list !== undefined && elements.length === 0,
    themes: (values.themes as Theme[] | undefined) ?? [],
  };
}

/** The images of what the person kept: each one in each theme, twice as dense as it is drawn. */
export function imagesOf({ elements, themes }: Pick<Mockups, 'elements' | 'themes'>): {
  proposal: Proposal;
  theme: Theme;
  path: string;
  width: number;
  height: number;
}[] {
  return elements.flatMap(({ proposals, kept }) =>
    proposals
      .filter(({ id }) => kept.includes(id))
      .flatMap((proposal) =>
        themes.map((theme) => ({
          proposal,
          theme,
          path: `${keptFolder}/${proposal.id.replace('/', '-')}-${theme}.png`,
          width: proposal.width * 2,
          height: proposal.height * 2,
        })),
      ),
  );
}

export interface Drawing {
  /** Without it, the picture is for every theme. */
  theme?: Theme;
  /** A whole page, or an SVG picture. */
  text: string;
}

const kindOf = (text: string): 'svg' | 'html' | undefined => {
  const start = text.replace(
    /^\uFEFF?\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype svg[^>]*>\s*)?/i,
    '',
  );
  if (/^<svg[\s>]/i.test(start)) return 'svg';
  return /^<(!doctype html|html)[\s>]/i.test(start) ? 'html' : undefined;
};

/** What a picture of the brand is made of. An image, a style or a script in it is not on this list. */
const shapes = new RegExp(
  '^(svg|g|defs|symbol|use|title|desc|path|rect|circle|ellipse|line|polyline|polygon|text|tspan|textPath|stop|' +
    'linearGradient|radialGradient|clipPath|mask|pattern|marker|filter|fe[a-z]+)$',
  'i',
);

/**
 * True when a picture only draws. Its file is put in the project, and goes from there in the pages of the product: nothing
 * in it may run, nor come from elsewhere.
 */
const onlyDraws = (svg: string): boolean => {
  // A comment that holds a tag is not one for every reader.
  const bare = svg.replace(/^\uFEFF?\s*<\?xml[^<>]*\?>/, '').replace(/<!--[^<>]*-->/g, '');
  const names = [...bare.matchAll(/<\/?([^\s/>]*)/g)].map(([, name = '']) => name);
  return (
    names.every((name) => shapes.test(name)) &&
    !/[\s"'/]on[a-z]+\s*=|href\s*=(?!\s*["']#)|url\((?!\s*["']?#)|xml:base|\\/i.test(bare)
  );
};

const isSize = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 16 && (value as number) <= 4096;

/** Keeps a proposal of the agent. The person sees it in the app, and nowhere is it run. */
export const proposeMockup = (project: Project, given: Record<string, unknown>): Promise<string> =>
  alone(project.root, () => keep(project, given));

async function keep(
  project: Project,
  { element, title, width, height, drawings }: Record<string, unknown>,
): Promise<string> {
  const { root } = project;
  if ((await readState(project)).stage !== 2)
    throw new EngineError('not-at-work', 'The mockups are drawn at the stage 2');
  const { elements, themes, isNothing } = await mockupsOf(project);
  if (isNothing)
    throw new EngineError(
      'unknown',
      'The person decided that there is nothing to draw: ask them again if that changed',
    );
  if (elements.length === 0)
    throw new EngineError(
      'unknown',
      'The person decides first what is drawn: ask it, "about" set to "mockups"',
    );
  if (themes.length === 0)
    throw new EngineError(
      'unknown',
      'The person says first which themes the product has: ask the field "themes"',
    );
  const asked = String(element);
  const found = elements.find(({ id, name }) => id === asked || name === asked);
  if (!found) {
    const names = elements.map(({ id }) => id).join(', ');
    throw new EngineError('unknown', `This is not in the list of the person. There is: ${names}`);
  }
  if (typeof title !== 'string' || !title.trim() || title.length > 120 || /\p{Cc}/u.test(title))
    throw damaged('A proposal has a short title');
  if (!isSize(width) || !isSize(height)) throw damaged('A size is from 16 to 4096, in pixels of the page');
  const given = Array.isArray(drawings) ? (drawings as Drawing[]) : [];
  const files = new Map<Theme, { text: string; name: string }>();
  const number = found.proposals.length + 1;
  for (const { theme, text } of given.map((one) => Object(one) as Drawing)) {
    const kind = typeof text === 'string' ? kindOf(text) : undefined;
    if (!kind) throw damaged('A drawing is a whole HTML page, or an SVG picture');
    if (kind === 'html' && isOfBrand(found.id)) throw damaged(`The ${found.id} is an SVG picture`);
    if (kind === 'svg' && !/\sxmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/.test(text))
      throw damaged('An SVG picture says xmlns="http://www.w3.org/2000/svg": without it, nothing is seen');
    if (isOfBrand(found.id) && !onlyDraws(text))
      throw damaged(
        `The ${found.id} is made of shapes: no script, no style, no image, and nothing from elsewhere`,
      );
    if (looksSecret(text)) throw new EngineError('secret', 'This drawing looks like it holds a key');
    if (kind === 'html' && !theme) throw damaged(`A page says its theme: ${themes.join(' or ')}`);
    for (const one of theme ? [theme] : themes) {
      if (!themes.includes(one)) throw damaged(`The product has: ${themes.join(', ')}`);
      if (files.has(one)) throw damaged(`Drawn twice in the same theme: ${one}`);
      files.set(one, { text, name: `${number}${theme ? `-${theme}` : ''}.${kind}` });
    }
  }
  const left = themes.filter((one) => !files.has(one));
  if (left.length > 0)
    throw damaged(`A proposal is drawn in each theme of the product. It has not: ${left.join(', ')}`);
  const folder = `${mockupsFolder}/${found.id}`;
  for (const { name, text } of files.values()) await write(root, `${folder}/${name}`, text);
  const id = `${found.id}/${number}`;
  const paths = Object.fromEntries([...files].map(([theme, { name }]) => [theme, `${folder}/${name}`]));
  const line = { id, element: found.id, title: title.trim(), at: new Date().toISOString(), width, height };
  await append(root, proposed, { ...line, files: paths });
  await log(project, 'drawn', { proposal: id });
  return id;
}

/** The files of the brand, made from the logo that the person kept, or from the icon when there is one. */
export const brandFiles: readonly string[] = [
  'logo.svg',
  'logo.png',
  'favicon.svg',
  'favicon-32.png',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'avatar.png',
];

/** What the files of the brand are made from. Nothing when no logo is in the list, or as long as none is kept. */
export function brandFrom({
  elements,
}: Pick<Mockups, 'elements'>): { logo: Proposal; icon: Proposal } | undefined {
  // Several can be kept: the first one is the one of the product.
  const kept = (name: string) => {
    const element = elements.find(({ id }) => id === name);
    return element?.proposals.find(({ id }) => element.kept.includes(id));
  };
  const [logo, icon] = [kept('logo'), kept('icon')];
  const one = logo ?? icon;
  return one && { logo: logo ?? one, icon: icon ?? one };
}

/** Where they go, by what the identity sheet says. */
export async function brandFolder({ root }: Pick<Project, 'root'>): Promise<string> {
  const { values, usual } = await identityOf({ root });
  return String(values.brand ?? usual.brand ?? 'assets/brand').replace(/[\\/]+$/, '');
}
