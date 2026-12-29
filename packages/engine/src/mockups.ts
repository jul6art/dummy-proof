import { EngineError } from './errors.ts';
import { alone, append, inside, readLines, write } from './files.ts';
import { log } from './gate.ts';
import { identityOf } from './identity.ts';
import type { Project } from './project.ts';
import { rulingsOf } from './rulings.ts';
import { looksSecret } from './secrets.ts';
import { saidIn } from './signed.ts';
import { readState } from './state.ts';
import { digestOf } from './tree.ts';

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
  /** The one that the agent would keep. */
  isRecommended?: true;
  /** The person made it, with a tool of theirs: see theirs.ts. */
  isTheirs?: true;
  /** The mark of these files as they are now. */
  print: string;
}

/**
 * Whether there is enough to choose from. A screen that is there already can stay as it is, and the person can have made
 * theirs: one is enough by itself.
 */
export const isEnough = ({ proposals }: Pick<MockupElement, 'proposals'>): boolean =>
  proposals.length >= least || proposals.some(({ there, isTheirs }) => there !== undefined || isTheirs);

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

export const isProposal = (value: unknown): value is Omit<Proposal, 'print'> => {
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

export async function printFor({ root }: Pick<Project, 'root'>, files: Proposal['files']): Promise<string> {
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
    saidIn(root),
  ]);
  // Decided again, the last list is the one.
  const list = rulings.findLast(({ about }) => about === 'mockups');
  // By the word of the person, and not by what the list of the proposals says of itself.
  const theirs = new Map(
    words.flatMap(({ act, given }) => (act === 'give' ? Object.entries(Object(given) as object) : [])),
  );
  const proposals = await Promise.all(
    lines.filter(isProposal).map(async ({ isTheirs: _, ...one }): Promise<Proposal> => {
      const print = await printFor(project, one.files);
      return { ...one, print, ...(theirs.get(one.id) === print ? { isTheirs: true } : {}) };
    }),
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

/** The heaviest SVG picture. One that the person brings can hold an image. */
export const heaviestPicture: number = 2 * 1024 * 1024;

export interface Drawing {
  /** Without it, the picture is for every theme. */
  theme?: Theme;
  /** A whole page, or an SVG picture. */
  text: string;
}

export const kindOf = (text: string): 'svg' | 'html' | undefined => {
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

/** What the tools that draw write beside the shapes. */
const written = /^(style|metadata|switch|image)$/;
/** What a program knows of its own file, under a name of its own: nobody else reads it. */
const others = /^([\w.-]+):[\w.-]+$/;
const isSeenByBrowsers = /^http:\/\/www\.w3\.org\/(2000\/svg|1999\/xhtml|1998\/Math\/MathML)$/;

/**
 * True when a picture only draws. Its file is put in the project, and goes from there in the pages of the product: nothing
 * in it may run, nor come from elsewhere. The one that the person brings was made by a program, that writes more in it: a
 * style, an image that is in the file.
 */
export const onlyDraws = (svg: string, isTheirs = false): boolean => {
  // A comment that holds a tag is not one for every reader.
  let bare = svg.replace(/^\uFEFF?\s*<\?xml[^<>]*\?>/, '').replace(/<!--[^<>]*-->/g, '');
  if (isTheirs)
    bare = bare
      .replace(/^\s*<!DOCTYPE svg(\s+PUBLIC\s+"[^"<>[]*"\s+"[^"<>[]*")?\s*>/i, '')
      .replace(/<!\[CDATA\[([^<>\]]*)\]\]>/g, '$1')
      .replace(/([\s:]href\s*=\s*["'])data:image\/(png|jpe?g|gif|webp);base64,[\w+/=\s]*(?=["'])/gi, '$1#');
  const spaces = [...bare.matchAll(/\sxmlns:([\w.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)];
  /** Bound to what a browser reads, any name could be the one of a script. */
  const isOthers = (name: string): boolean => {
    const [, prefix] = others.exec(name) ?? [];
    const its = spaces.filter(([, one]) => one === prefix).map(([, , one, other]) => one ?? other ?? '');
    return (
      prefix !== undefined &&
      its.length > 0 &&
      !its.some((one) => isSeenByBrowsers.test(one) || one.includes('&'))
    );
  };
  const names = [...bare.matchAll(/<\/?([^\s/>]*)/g)].map(([, name = '']) => name);
  // Read as it is meant: a sign can be written by its number.
  const said = bare.replace(/&#(?:x([\da-f]{1,6})|(\d{1,7}));?/gi, (_, hexa?: string, number?: string) => {
    const code = hexa ? Number.parseInt(hexa, 16) : Number(number);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
  return (
    names.every((name) => shapes.test(name) || (isTheirs && (written.test(name) || isOthers(name)))) &&
    !/[\s"'/]on[a-z]+\s*=|href\s*=(?!\s*["']#)|url\((?!\s*["']?#)|image-set\(|@import|xml:base|&(?!(?:amp|lt|gt|quot|apos);)\w|\\/i.test(
      said,
    )
  );
};

const isSize = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 16 && (value as number) <= 4096;

/** Keeps a proposal of the agent. The person sees it in the app, and nowhere is it run. */
export const proposeMockup = (project: Project, given: Record<string, unknown>): Promise<string> =>
  alone(project.root, () => keep(project, given));

async function keep(
  project: Project,
  { element, title, width, height, drawings, isRecommended }: Record<string, unknown>,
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
  const best = isRecommended === true ? { isRecommended } : {};
  await append(root, proposed, { ...line, ...best, files: paths });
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

/** Several can be kept: the first one is the one of the product, and the ones of the person come first. */
export function mainOf({ proposals, kept }: Pick<MockupElement, 'proposals' | 'kept'>): Proposal | undefined {
  const all = proposals.filter(({ id }) => kept.includes(id));
  return all.find(({ isTheirs }) => isTheirs) ?? all[0];
}

/** The one that is kept when the person has not chosen: theirs, then the last one that the agent recommends, or the first one. */
export const bestOf = ({ proposals }: Pick<MockupElement, 'proposals'>): Proposal | undefined =>
  proposals.find(({ isTheirs }) => isTheirs) ??
  proposals.findLast((one) => one.isRecommended === true) ??
  proposals[0];

/** What the files of the brand are made from. Nothing when no logo is in the list, or as long as none is kept. */
export function brandFrom({
  elements,
}: Pick<Mockups, 'elements'>): { logo: Proposal; icon: Proposal } | undefined {
  const kept = (name: string) => {
    const element = elements.find(({ id }) => id === name);
    return element && mainOf(element);
  };
  const [logo, icon] = [kept('logo'), kept('icon')];
  const one = logo ?? icon;
  return one && { logo: logo ?? one, icon: icon ?? one };
}

const suffixOf = (path: string): string => path.slice(path.lastIndexOf('.'));

/**
 * What goes in the folder of the brand as it is, by its name there. The set of icons is drawn from it. A picture made of dots
 * stays one: it gives no `.svg`. The other ones that the person made go beside it, under the names that they have.
 */
export function brandOf(all: Pick<Mockups, 'elements' | 'themes'>): Map<string, string> {
  const files = new Map<string, string>();
  const from = brandFrom(all);
  const [first = 'light'] = all.themes;
  if (!from) return files;
  for (const [name, one] of [['logo', from.logo] as const, ['favicon', from.icon] as const]) {
    const path = one.files[first];
    if (path?.endsWith('.svg') || (path && name === 'logo')) files.set(`${name}${suffixOf(path)}`, path);
  }
  const main = [from.logo.files[first], from.icon.files[first]];
  for (const { id, proposals, kept } of all.elements.filter(({ id }) => isOfBrand(id)))
    for (const { title, files: its } of proposals.filter((one) => one.isTheirs && kept.includes(one.id))) {
      const paths = new Set(Object.values(its));
      for (const [theme, path] of Object.entries(its)) {
        if (main.includes(path) || [...files.values()].includes(path)) continue;
        const name = `${slugOf(title) || id}${paths.size > 1 ? `-${theme}` : ''}`;
        const isFree = (one: string) => !files.has(one) && !brandFiles.includes(one);
        const names = ['', ...proposals.map((_, i) => `-${i + 2}`)].map(
          (n) => `${name}${n}${suffixOf(path)}`,
        );
        files.set(names.find(isFree) ?? `${path.slice(path.lastIndexOf('/') + 1)}`, path);
      }
    }
  return files;
}

/** All that has to be in the folder of the brand. */
export const brandNames = (all: Pick<Mockups, 'elements' | 'themes'>): string[] => {
  const own = brandOf(all);
  if (own.size === 0) return [];
  return [...new Set([...brandFiles.filter((name) => name.endsWith('.png')), ...own.keys()])];
};

/** Where they go, by what the identity sheet says. */
export async function brandFolder({ root }: Pick<Project, 'root'>): Promise<string> {
  const { values, usual } = await identityOf({ root });
  return String(values.brand ?? usual.brand ?? 'assets/brand').replace(/[\\/]+$/, '');
}
