import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  brandFiles,
  filesToSign,
  gateOf,
  mockupsOf,
  noteStrays,
  noteTold,
  type Project,
  pendingOf,
  proposeMockup,
  prove,
  readPack,
  readState,
  refusalToStop,
  rulingsOf,
  untold,
} from '@dummy-proof/engine';
import {
  bringLogos,
  chooseMockups,
  fillIdentity,
  imagesLeft,
  keepImages,
  type Page,
  pageOf,
  rule,
  setPace,
  signBox,
  takeNext,
  waiveStray,
} from '@dummy-proof/engine/person';
import { describe, expect, it, vi } from 'vitest';
import { file, start, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const boxes = (await readPack(core)).stages[2] ?? [];
const stage = { stage: 2 };
const kept = '.dummy-proof/mockups/kept';

/** A project at its mockups, with the gate of the pack. */
async function mocked(themes: string[] = ['light', 'dark']): Promise<Project> {
  const project = await start('repository', boxes);
  for (const [name, from] of [
    ['stages/2.yaml', 'stages/0.yaml'] as const,
    ['state.json', 'state.json'] as const,
  ])
    await writeFile(
      file(project, name),
      (await text(project, from)).replace('stage: 0', 'stage: 2').replace('"stage": 0', '"stage": 2'),
    );
  if (themes.length > 0) await fillIdentity(project, { themes });
  return project;
}

async function list(project: Project, words: string): Promise<void> {
  const question = {
    text: 'What is drawn?',
    options: ['logo, home page', 'home page'],
    recommended: 'home page',
    why: 'It is what the person sees first',
    about: 'mockups' as const,
  };
  const [id = ''] = await ask(project, [question]);
  await rule(project, [{ id, answer: words }]);
}

const page = (words: string) => `<!doctype html><title>${words}</title><p>${words}</p>`;
const svg = (words: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><!-- ${words} --></svg>`;
const screen = (title: string, more: object = {}) => ({
  element: 'home-page',
  title,
  width: 390,
  height: 844,
  drawings: [
    { theme: 'light', text: page(`${title}, light`) },
    { theme: 'dark', text: page(`${title}, dark`) },
  ],
  ...more,
});
const logo = (title: string, more: object = {}) => ({
  element: 'logo',
  title,
  width: 240,
  height: 80,
  drawings: [{ text: svg(title) }],
  ...more,
});
const three = ['Two columns', 'The calendar first', 'One long list'];
const draw = async (project: Project, one: typeof screen | typeof logo = screen) => {
  for (const title of three) await proposeMockup(project, one(title));
};

/** What the person ticks, as it is on screen. */
async function choice(project: Project, element: string, numbers: number[], remark?: string) {
  const { elements } = await mockupsOf(project);
  const all = elements.find(({ id }) => id === element)?.proposals ?? [];
  const ids = numbers.map((number) => `${element}/${number}`);
  const some = all.filter(({ id }) => ids.includes(id)).map(({ id, print }) => ({ id, print }));
  return { element, kept: some, ...(remark ? { remark } : {}) };
}
const choose = async (
  project: Project,
  ...given: Parameters<typeof choice> extends [Project, ...infer R] ? R : never
) => chooseMockups(project, [await choice(project, ...given)]);

/** An image of the size that was asked, as the app draws one. */
const drawn = vi.fn(async ({ width, height, density }: Page): Promise<Uint8Array> => {
  const image = Buffer.alloc(57);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(image);
  image.write('IHDR', 12, 'latin1');
  image.writeUInt32BE(width * density, 16);
  image.writeUInt32BE(height * density, 20);
  image.write('IEND', 49, 'latin1');
  return image;
});

const seen = async (project: Project, id: string) => {
  const found = (await gateOf(project, stage)).boxes.find((box) => box.id === id);
  return { status: found?.status, reason: found?.last?.reason, elements: found?.last?.elements };
};
const waits = async (project: Project) =>
  (await pendingOf(project)).flatMap((one) => ('mockups' in one ? [one.mockups] : []));
const images = async (project: Project) => (await readdir(join(project.root, kept)).catch(() => [])).sort();

describe('what is drawn', () => {
  it('is a list that the person decides, and the last one holds', async () => {
    const project = await mocked();
    expect(await prove(project, stage, 'elements')).toMatchObject({ passed: false, reason: 'no-ruling' });
    await list(project, 'Logo, Écran d’accueil\nBooking page');
    expect((await mockupsOf(project)).elements.map(({ id, name }) => [id, name])).toEqual([
      ['logo', 'Logo'],
      ['ecran-d-accueil', 'Écran d’accueil'],
      ['booking-page', 'Booking page'],
    ]);
    expect(await prove(project, stage, 'elements')).toMatchObject({ passed: true });
    await list(project, 'home page');
    expect((await mockupsOf(project)).elements.map(({ id }) => id)).toEqual(['home-page']);
  });

  it.each([
    ' , ,',
    '…',
    'a, A',
    'kept',
    'CON',
    'x'.repeat(41),
    Array(31)
      .fill(0)
      .map((_, i) => `p${i}`)
      .join(),
  ])('is not a list that names no folder, and is kept for the agent to read: %s', async (words) => {
    const project = await mocked();
    await list(project, words);
    expect((await mockupsOf(project)).elements).toEqual([]);
    expect(await rulingsOf(project)).toMatchObject([{ answer: words, wordsFor: 'mockups' }]);
  });

  it('can be nothing: each box says so, nothing is asked of the person any more, and a list brings it all back', async () => {
    const project = await mocked([]);
    const passes = async () => {
      const reasons = [];
      // One after the other: they would wait for each other, for too long on a slow machine.
      for (const { id } of boxes) reasons.push((await prove(project, stage, id)).reason);
      return reasons;
    };
    // It is the answer of the person, and nobody gives it for them.
    expect((await passes()).every(Boolean)).toBe(true);
    await list(project, ' nothing ');
    await noteTold(project, await untold(project));
    expect(await mockupsOf(project)).toMatchObject({ elements: [], isNothing: true });
    // The agent has its boxes to prove, the ones that the app fills otherwise too.
    expect(await refusalToStop(project)).toContain('7 boxes are empty');
    expect(await passes()).toEqual(boxes.map(() => undefined));
    expect(await gateOf(project, stage)).toMatchObject({ open: true, missing: [] });
    expect(await pendingOf(project)).toEqual([]);
    expect(await refusalToStop(project)).toBeUndefined();
    await expect(proposeMockup(project, logo('One'))).rejects.toThrow('nothing to draw');
    // Typed in their own words too. With something beside, it is a list.
    for (const words of ['Nothing', 'rien', 'Rien à dessiner.']) {
      await list(project, words);
      expect((await mockupsOf(project)).isNothing, words).toBe(true);
    }

    // What is ticked says the last answer, and not the one before.
    const { boxes: again } = await gateOf(project, stage);
    expect(again.find(({ id }) => id === 'elements')).toMatchObject({ status: 'empty', stale: true });
    expect(await passes()).toEqual(boxes.map(() => undefined));

    await list(project, 'home page');
    expect((await mockupsOf(project)).isNothing).toBe(false);
    const { open, missing } = await gateOf(project, stage);
    expect(open).toBe(false);
    expect(missing).toEqual(expect.arrayContaining(['themes', 'proposals', 'choices', 'images', 'visuals']));
  });

  it('is asked with whole lists, and nothing else is called a topic', async () => {
    const project = await mocked();
    const question = { text: 'What?', options: ['logo', '…'], recommended: 'logo', why: 'It is short' };
    for (const about of ['mockups', 'other'] as never[])
      await expect(ask(project, [{ ...question, about }])).rejects.toMatchObject({ code: 'damaged' });
    expect(await pendingOf(project)).toEqual([]);
  });
});

describe('the proposals', () => {
  it('tick their box from the third one of each element, and it says which one is short', async () => {
    const project = await mocked();
    await list(project, 'home page, logo');
    await draw(project);
    for (const title of three.slice(1)) await proposeMockup(project, logo(title));
    expect(await prove(project, stage, 'proposals')).toMatchObject({
      passed: false,
      reason: 'not-enough',
      elements: ['logo'],
    });
    // The person is not called for a part of it.
    expect(await waits(project)).toEqual([]);
    expect(await proposeMockup(project, logo('A third one'))).toBe('logo/3');
    expect(await prove(project, stage, 'proposals')).toMatchObject({ passed: true });
    expect(await waits(project)).toEqual([{ place: stage, box: 'choices', elements: 2 }]);
    // Another element since: it has none.
    await list(project, 'home page, logo, email');
    expect(await seen(project, 'proposals')).toMatchObject({ status: 'empty' });
  });

  it('are drawn as they are kept, a picture alone in its page', async () => {
    const project = await mocked();
    await list(project, 'home page, logo');
    await proposeMockup(project, screen('Two columns'));
    await proposeMockup(project, logo('A cross'));
    const [home, mark] = (await mockupsOf(project)).elements.map(({ proposals }) => proposals[0]);
    if (!home || !mark) throw new Error('Nothing was kept');
    expect(await pageOf(project, home, 'dark')).toEqual({
      html: page('Two columns, dark'),
      width: 390,
      height: 844,
      density: 2,
      isClear: false,
    });
    const alone = await pageOf(project, mark, 'dark');
    expect(alone).toMatchObject({ width: 240, height: 80, isClear: true });
    expect(alone?.html).toContain(Buffer.from(svg('A cross')).toString('base64'));
    expect(alone?.html).not.toContain('<svg');
    // The same picture is for both themes.
    expect(mark.files).toEqual({
      light: '.dummy-proof/mockups/logo/1.svg',
      dark: '.dummy-proof/mockups/logo/1.svg',
    });
  });

  it.each([
    ['a script', '<script>alert(1)</script>'],
    ['a script under another name', '<x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script>'],
    ['a script in what is a comment for some readers only', '<!--><script>alert(1)</script>-->'],
    ['something to run on a click', '<path d="M0 0" onclick="alert(1)"/>'],
    ['something to run, next to a name', '<path d="M0 0"/onload=alert(1) />'],
    ['a page', '<foreignObject><p>Hello</p></foreignObject>'],
    ['a link', '<a href="https://example.org"><path d="M0 0"/></a>'],
    ['an image from elsewhere', '<image href="https://example.org/a.png"/>'],
    ['a shape from elsewhere', '<use href="https://example.org/a.svg#b"/>'],
    ['a color from elsewhere', '<path d="M0 0" fill="url(https://example.org/a.svg#b)"/>'],
    ['a color from elsewhere, by a number', '<path d="M0 0" fill="url&#x28;https://example.org/a.svg#b)"/>'],
    ['a style', '<style>@import "https://example.org/a.css"</style>'],
    ['a style that spells its address', '<path d="M0 0" style="fill:\\75rl(https://example.org/a.svg#b)"/>'],
    ['an animation, that can change an address', '<animate attributeName="href" to="javascript:alert(1)"/>'],
    ['a word that stands for others', '<!DOCTYPE svg [<!ENTITY a "b">]>'],
  ])('does not keep a logo with %s: its file goes in the pages of the product', async (_, more) => {
    const project = await mocked();
    await list(project, 'home page, logo');
    const picture = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8">${more}</svg>`;
    const given = { ...logo('A cross'), drawings: [{ text: picture }] };
    await expect(proposeMockup(project, given)).rejects.toThrow('The logo is made of shapes');
    // A screen is not a file of the product: it is drawn out of reach.
    const seen = { ...screen('One'), drawings: [{ text: picture }] };
    await expect(proposeMockup(project, seen)).resolves.toBe('home-page/1');
  });

  it('keeps a logo with colors that go from one to another, and shapes used twice', async () => {
    const project = await mocked();
    await list(project, 'home page, logo');
    const inside =
      '<title>A cross</title><defs><linearGradient id="a"><stop offset="0" stop-color="#0a7"/></linearGradient>' +
      '<path id="b" d="M0 0h4v4z"/></defs><use href="#b" fill="url(#a)"/><use xlink:href = "#b" style="fill:url(\'#a\')"/>';
    const start =
      '<?xml version="1.0"?>\n<!-- drawn for the clinic -->\n<svg xmlns="http://www.w3.org/2000/svg"';
    const text = `${start} xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 8 8">${inside}</svg>`;
    await expect(proposeMockup(project, { ...logo('A cross'), drawings: [{ text }] })).resolves.toBe(
      'logo/1',
    );
  });

  it('does not keep a picture that nobody would see', async () => {
    const project = await mocked();
    await list(project, 'home page, logo');
    const given = {
      ...logo('A cross'),
      drawings: [{ text: '<svg viewBox="0 0 8 8"><path d="M0 0"/></svg>' }],
    };
    await expect(proposeMockup(project, given)).rejects.toThrow('nothing is seen');
  });

  it.each([
    ['an element that is not in the list', screen('A', { element: 'email' }), 'unknown'],
    ['no title', screen(' '), 'damaged'],
    ['a title on two lines', screen('A\nB'), 'damaged'],
    ['a size that is none', screen('A', { width: 0 }), 'damaged'],
    ['a size nobody has', screen('A', { height: 40_000 }), 'damaged'],
    ['a piece of a page', screen('A', { drawings: [{ theme: 'light', text: '<p>Hello</p>' }] }), 'damaged'],
    ['one theme only', screen('A', { drawings: [{ theme: 'light', text: page('A') }] }), 'damaged'],
    ['a page without its theme', screen('A', { drawings: [{ text: page('A') }] }), 'damaged'],
    [
      'the same theme twice',
      screen('A', { drawings: ['light', 'light', 'dark'].map((theme) => ({ theme, text: page('A') })) }),
      'damaged',
    ],
    [
      'a theme that does not exist',
      screen('A', { drawings: [{ theme: 'blue', text: page('A') }] }),
      'damaged',
    ],
    ['nothing', screen('A', { drawings: [] }), 'damaged'],
    ['a logo that is a page', logo('A', { drawings: [{ theme: 'light', text: page('A') }] }), 'damaged'],
    ['a key', logo('A', { drawings: [{ text: svg(`AKIA${'ABCDEFGH23456789'}`) }] }), 'secret'],
  ])('are refused with %s, and nothing is written', async (_, given, code) => {
    const project = await mocked();
    await list(project, 'home page, logo');
    await expect(proposeMockup(project, given)).rejects.toMatchObject({ code });
    expect((await mockupsOf(project)).elements.flatMap(({ proposals }) => proposals)).toEqual([]);
    expect(await readdir(file(project, 'mockups')).catch(() => [])).toEqual([]);
  });

  it('wait for the list, for the themes, and for their stage', async () => {
    const project = await mocked([]);
    await expect(proposeMockup(project, screen('A'))).rejects.toMatchObject({ code: 'unknown' });
    await list(project, 'home page');
    await expect(proposeMockup(project, screen('A'))).rejects.toThrow(/"themes"/);
    expect(await seen(project, 'themes')).toMatchObject({ status: 'empty' });
    await fillIdentity(project, { themes: ['dark'] });
    // One theme only: the page of the other one has no place.
    await expect(proposeMockup(project, screen('A'))).rejects.toMatchObject({ code: 'damaged' });
    const dark = [{ theme: 'dark', text: page('A') }];
    expect(await proposeMockup(project, screen('A', { drawings: dark }))).toBe('home-page/1');
    const early = await start();
    await expect(proposeMockup(early, screen('A'))).rejects.toMatchObject({ code: 'not-at-work' });
  });

  it('are read from their own folder, whatever their list says', async () => {
    const project = await mocked();
    await list(project, 'home page');
    await draw(project);
    const line = { id: 'home-page/4', element: 'home-page', title: 'A', at: '2026', width: 10, height: 10 };
    for (const light of ['../../secret.html', 'docs/a.html', '.dummy-proof/mockups/../state.json'])
      await writeFile(
        file(project, 'mockups/proposals.jsonl'),
        `${JSON.stringify({ ...line, files: { light } })}\n`,
        {
          flag: 'a',
        },
      );
    expect((await mockupsOf(project)).elements[0]?.proposals).toHaveLength(3);
  });
});

describe('the choice', () => {
  it('keeps as many as the person ticks, and makes an image of each in each theme', async () => {
    const project = await mocked();
    await list(project, 'home page');
    await draw(project);
    await choose(project, 'home-page', [1, 3]);
    expect((await mockupsOf(project)).elements[0]?.kept).toEqual(['home-page/1', 'home-page/3']);
    // What the engine can read alone is ticked with it.
    expect(await seen(project, 'choices')).toMatchObject({ status: 'ticked', elements: ['home page'] });
    expect(await seen(project, 'proposals')).toMatchObject({ status: 'ticked' });
    expect(await seen(project, 'images')).toMatchObject({ status: 'empty' });
    expect(await imagesLeft(project)).toContain('home-page-1-light.png');
    await keepImages(project, drawn);
    expect(await images(project)).toEqual([
      'home-page-1-dark.png',
      'home-page-1-light.png',
      'home-page-3-dark.png',
      'home-page-3-light.png',
    ]);
    const image = await readFile(join(project.root, kept, 'home-page-3-dark.png'));
    expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([780, 1688]);
    expect(await seen(project, 'images')).toMatchObject({ status: 'ticked' });
    // Nobody asked for a logo.
    expect(await seen(project, 'brand')).toMatchObject({ status: 'ticked' });
    expect(await imagesLeft(project)).toBeUndefined();
  });

  it('leaves the gate closed as long as an element has nothing kept, and it says which one', async () => {
    const project = await mocked();
    await list(project, 'home page, logo');
    await draw(project);
    await draw(project, logo);
    await choose(project, 'logo', [2]);
    expect(await prove(project, stage, 'choices')).toMatchObject({
      reason: 'not-chosen',
      elements: ['home page'],
    });
    expect(await waits(project)).toMatchObject([{ elements: 1 }]);
    // In the middle of it, the agent is not told: they choose in one go.
    expect(await untold(project)).not.toContainEqual(expect.objectContaining({ mockup: expect.anything() }));
    await choose(project, 'logo', [1]);
    await choose(project, 'home-page', [1], 'A bigger title');
    const told = (await untold(project)).flatMap((one) => ('mockup' in one ? [one.mockup] : []));
    expect(told).toEqual([
      { element: 'logo', kept: ['logo/1'] },
      { element: 'home-page', kept: ['home-page/1'], remark: 'A bigger title' },
    ]);
  });

  it('is told whole, even when the agent is told while they choose the last one', async () => {
    const project = await mocked();
    await list(project, 'home page, logo');
    await draw(project, logo);
    await draw(project);
    await choose(project, 'logo', [1]);
    const last = await choice(project, 'home-page', [1]);
    const seen: number[] = [];
    let isOver = false;
    const read = async () => {
      while (!isOver) seen.push((await untold(project)).filter((one) => 'mockup' in one).length);
    };
    const readers = Array.from({ length: 12 }, read);
    await chooseMockups(project, [last]);
    isOver = true;
    await Promise.all(readers);
    expect(new Set(seen)).toEqual(new Set([0, 2]));
  });

  it('is of what was on screen, or nothing is kept', async () => {
    const project = await mocked();
    await list(project, 'home page');
    await draw(project);
    const first = await choice(project, 'home-page', [1]);
    await writeFile(file(project, 'mockups/home-page/1-dark.html'), page('Something else'));
    await expect(chooseMockups(project, [first])).rejects.toMatchObject({ code: 'changed' });
    await expect(chooseMockups(project, [{ ...first, element: 'email' }])).rejects.toMatchObject({
      code: 'changed',
    });
    await expect(chooseMockups(project, [])).rejects.toMatchObject({ code: 'damaged' });
    expect((await mockupsOf(project)).elements[0]).toMatchObject({ kept: [], isToChoose: true });
    // Changed once it is kept, it is not kept any more.
    await choose(project, 'home-page', [1]);
    await writeFile(file(project, 'mockups/home-page/1-dark.html'), page('Again'));
    expect(await seen(project, 'choices')).toMatchObject({ status: 'empty' });
  });

  it('sends a remark to the agent, who draws again, and then the person is called again', async () => {
    const project = await mocked();
    await list(project, 'home page');
    await noteTold(project, await untold(project));
    expect(await refusalToStop(project)).toContain('proposals');
    await draw(project);
    for (const id of ['elements', 'themes', 'proposals']) await prove(project, stage, id);
    // The rest is for the person, and then for the app.
    expect(await refusalToStop(project)).toBeUndefined();
    await choose(project, 'home-page', [], 'The calendar is too small');
    expect(await waits(project)).toEqual([]);
    const [told] = (await untold(project)).slice(-1);
    expect(told).toMatchObject({
      mockup: { element: 'home-page', kept: [], remark: 'The calendar is too small' },
    });
    await proposeMockup(project, screen('A bigger calendar'));
    expect(await waits(project)).toMatchObject([{ elements: 1 }]);
    await choose(project, 'home-page', [4]);
    expect(await waits(project)).toEqual([]);
    // Drawn again after they kept one: what they ticked holds, and they are called to look.
    await proposeMockup(project, screen('Another one'));
    expect(await waits(project)).toMatchObject([{ elements: 1 }]);
    expect(await seen(project, 'choices')).toMatchObject({ status: 'ticked' });
  });

  it('is made at its stage, and by the words of a person', async () => {
    const project = await mocked();
    await list(project, 'home page');
    await draw(project);
    const one = await choice(project, 'home-page', [1]);
    await expect(chooseMockups(project, [{ ...one, remark: ' ' }])).rejects.toMatchObject({
      code: 'damaged',
    });
    await writeFile(
      file(project, 'state.json'),
      (await text(project, 'state.json')).replace('"stage": 2', '"stage": 3'),
    );
    expect((await readState(project)).stage).toBe(3);
    await expect(chooseMockups(project, [one])).rejects.toMatchObject({ code: 'not-at-work' });
    expect((await mockupsOf(project)).elements[0]?.kept).toEqual([]);
    expect(await imagesLeft(project)).toBeUndefined();
  });
});

describe('the logos that the person brings', () => {
  const shape = '<path d="M0 0h8v8H0z" fill="#123456"/>';
  const picture = (inside = shape, more = 'viewBox="0 0 80 20"') =>
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${more}>${inside}</svg>`);
  /** An image of this size, as the app gives it once it has drawn it again. */
  const dots = async (width: number, height: number) =>
    Buffer.from(await drawn({ width, height, density: 1 } as Page));
  const givenTo = async (project: Project, element = 'logo') =>
    (await mockupsOf(project)).elements.find(({ id }) => id === element);
  /** They keep all of theirs, as the page has them ticked. */
  const keepTheirs = async (project: Project, element = 'logo') => {
    const all = (await givenTo(project, element))?.proposals.filter(({ isTheirs }) => isTheirs) ?? [];
    await chooseMockups(project, [{ element, kept: all.map(({ id, print }) => ({ id, print })) }]);
    await keepImages(project, drawn);
  };
  const branded = async (project: Project) => (await readdir(join(project.root, 'assets/brand'))).sort();

  it('are proposals of theirs, and the agent has nothing to draw for that', async () => {
    const project = await mocked();
    await list(project, 'logo');
    const { proposals, refused } = await bringLogos(project, 'logo', [
      { name: 'Clinic white.svg', content: picture() },
      { name: 'Clinic.png', content: await dots(1200, 300) },
    ]);
    expect([proposals, refused]).toEqual([['logo/1', 'logo/2'], []]);
    expect(await prove(project, stage, 'proposals')).toMatchObject({ passed: true });
    expect((await givenTo(project))?.proposals).toMatchObject([
      // The one with the shortest name is the one of the product.
      { title: 'Clinic', width: 600, height: 150, isTheirs: true },
      { title: 'Clinic white', width: 512, height: 128, isTheirs: true },
    ]);
    // It waits for their word, like the others.
    expect((await givenTo(project))?.isToChoose).toBe(true);
    await keepTheirs(project);
    for (const id of ['choices', 'images', 'brand'])
      expect(await prove(project, stage, id), id).toMatchObject({ passed: true });
  });

  it('are one proposal when two of them are for two themes', async () => {
    const project = await mocked();
    await list(project, 'logo');
    const [day, night] = [picture('<circle r="1"/>'), picture('<circle r="2"/>')];
    const files = [
      { name: 'clinic\u2011dark.svg', content: night },
      { name: 'clinic-light.svg', content: day },
      { name: 'clinic-small-sombre.svg', content: night },
    ];
    expect((await bringLogos(project, 'logo', files)).proposals).toEqual(['logo/1', 'logo/2']);
    const [both, alone] = (await givenTo(project))?.proposals ?? [];
    expect([both?.title, alone?.title]).toEqual(['clinic', 'clinic-small-sombre']);
    if (!both || !alone) throw new Error('Not there');
    const shown = (await pageOf(project, both, 'dark'))?.html ?? '';
    expect(shown).toContain(night.toString('base64'));
    expect((await pageOf(project, both, 'light'))?.html).toContain(day.toString('base64'));
    expect((await pageOf(project, alone, 'light'))?.html).toContain(night.toString('base64'));
    await keepTheirs(project);
    expect(await branded(project)).toEqual(
      [...brandFiles, 'clinic-dark.svg', 'clinic-small-sombre.svg'].sort(),
    );
    expect(await readFile(join(project.root, 'assets/brand/logo.svg'), 'utf8')).toBe(day.toString());
    expect(await readFile(join(project.root, 'assets/brand/clinic-dark.svg'), 'utf8')).toBe(night.toString());
  });

  it('come before the ones of the agent, and one made of dots gives no picture made of shapes', async () => {
    const project = await mocked(['light']);
    git(project, 'init', '-q');
    await noteStrays(project);
    await list(project, 'logo');
    await draw(project, logo);
    await choose(project, 'logo', [1]);
    await keepImages(project, drawn);
    expect(await branded(project)).toEqual([...brandFiles].sort());
    // This one is theirs since.
    await writeFile(join(project.root, 'assets/brand/favicon.svg'), 'Mine');
    await waiveStray(project, 'assets/brand/favicon.svg', 'I changed it');
    const image = await dots(400, 400);
    await bringLogos(project, 'logo', [{ name: 'ours.png', content: image }]);
    const all = (await givenTo(project))?.proposals ?? [];
    await chooseMockups(project, [
      {
        element: 'logo',
        kept: [all[0], all[3]].flatMap((one) => (one ? [{ id: one.id, print: one.print }] : [])),
      },
    ]);
    expect((await prove(project, stage, 'brand')).passed).toBe(true);
    await keepImages(project, drawn);
    // The ones that were made from the logo before are gone, but for the one that they have changed.
    expect(await branded(project)).toEqual(brandFiles.filter((name) => name !== 'logo.svg').sort());
    expect(await readFile(join(project.root, 'assets/brand/logo.png'))).toEqual(image);
    expect(await prove(project, stage, 'brand')).toMatchObject({ passed: true });
    expect((await gateOf(project, stage)).strays).toEqual([]);
  });

  it('go beside the first one under their names, and never in the place of a file that is there', async () => {
    const project = await mocked(['light']);
    await list(project, 'logo, icon');
    await mkdir(join(project.root, 'assets/brand'), { recursive: true });
    await writeFile(join(project.root, 'assets/brand/mono.svg'), 'Mine');
    await bringLogos(project, 'logo', [
      { name: 'mono.svg', content: picture('<circle r="1"/>') },
      { name: 'Logo.svg', content: picture('<circle r="2"/>') },
      { name: 'été blanc.svg', content: picture('<circle r="3"/>') },
      { name: 'ete-blanc.svg', content: picture('<circle r="4"/>') },
      { name: 'avatar.png', content: await dots(64, 64) },
    ]);
    await bringLogos(project, 'icon', [{ name: 'favicon.png', content: await dots(64, 64) }]);
    for (const element of ['logo', 'icon']) await keepTheirs(project, element);
    expect(await branded(project)).toEqual(
      [
        ...brandFiles.filter((name) => name !== 'favicon.svg'),
        'mono.svg',
        'ete-blanc.svg',
        'ete-blanc-2.svg',
        'logo-2.svg',
        'avatar-2.png',
      ].sort(),
    );
    expect(await readFile(join(project.root, 'assets/brand/mono.svg'), 'utf8')).toBe('Mine');
    expect(await prove(project, stage, 'brand')).toMatchObject({ passed: true });
  });

  it('can hold what the tools that draw write in them', async () => {
    const project = await mocked(['light']);
    await list(project, 'logo');
    const all = [
      '<style>.cls-1{fill:url(#a)}</style><g class="cls-1"><circle r="1"/></g>',
      '<style type="text/css"><![CDATA[ .st0{fill:#FFF;} ]]></style><circle class="st0" r="1"/>',
      '<image width="8" height="8" xlink:href="data:image/png;base64,iVBORw0KGgo="/>',
      `<metadata><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:li/></rdf:RDF></metadata>${shape}`,
    ].map((inside, i) => ({
      name: `${i}.svg`,
      content: picture(inside, 'xmlns:xlink="http://www.w3.org/1999/xlink"'),
    }));
    const head =
      '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generator -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">\n';
    all.push({ name: 'head.svg', content: Buffer.concat([Buffer.from(`\uFEFF${head}`), picture()]) });
    // An image that is in it takes room, and it goes as it is in the folder of the brand.
    const large = picture(`<image href="data:image/png;base64,${'iVBORw0K'.repeat(170_000)}"/>`);
    all.push({ name: 'a.svg', content: large });
    const { proposals, refused } = await bringLogos(project, 'logo', all);
    expect(refused).toEqual([]);
    expect(proposals).toHaveLength(6);
    await keepTheirs(project);
    expect((await readFile(join(project.root, 'assets/brand/a.svg'))).equals(large)).toBe(true);
    expect((await prove(project, stage, 'brand')).passed).toBe(true);
  });

  it('are left out one by one, and why is said', async () => {
    const project = await mocked(['light']);
    await list(project, 'logo');
    const runs = [
      '<script>alert(1)</script>',
      '<circle r="1" onload="alert(1)"/>',
      '<foreignObject><p xmlns="http://www.w3.org/1999/xhtml">a</p></foreignObject>',
      '<a href="https://evil.example"><circle r="1"/></a>',
      '<image href="https://evil.example/a.png"/>',
      '<image href="data:image/svg+xml;base64,PHN2Zz4="/>',
      '<style>@import "https://evil.example/a.css";</style>',
      '<style>circle{fill:url(https://evil.example/a.svg#a)}</style>',
      '<style>circle{fill:u\\72l(//evil.example)}</style>',
      '<style>circle{fill:url&#40;https://evil.example/a.svg#a)}</style>',
      '<style>&#x40;import "https://evil.example/a.css";</style>',
      '<style>&commat;import "https://evil.example/a.css";</style>',
      '<style>circle{background:image-set("https://evil.example/a.png" 1x)}</style>',
      '<x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script>',
      '<x:script xmlns:x="http&#58;//www.w3.org/2000/svg">alert(1)</x:script>',
      '<x:script>alert(1)</x:script>',
      '<animate attributeName="href" values="a"/>',
      '<style><![CDATA[</style><script>alert(1)</script>]]></style>',
    ].map((inside, i) => ({ name: `runs ${i}.svg`, content: picture(inside) }));
    const entity = `<!DOCTYPE svg [<!ENTITY a "b">]>${picture()}`;
    const none = await bringLogos(project, 'logo', runs);
    expect(none).toEqual({ proposals: [], refused: runs.map(({ name }) => ({ name, why: 'runs' })) });
    const heavy = Buffer.alloc(20 * 1024 * 1024 + 1);
    heavy.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    heavy.write('IHDR', 12, 'latin1');
    heavy.writeUInt32BE(8, 16);
    heavy.writeUInt32BE(8, 20);
    heavy.write('IEND', heavy.length - 8, 'latin1');
    const { proposals, refused } = await bringLogos(project, 'logo', [
      ...runs.slice(0, 1),
      { name: 'heavy.png', content: heavy },
      { name: 'entity.svg', content: Buffer.from(entity) },
      { name: 'page.svg', content: Buffer.from('<!doctype html><p>a</p>') },
      { name: 'nothing.svg', content: Buffer.from('<svg viewBox="0 0 8 8"/>') },
      { name: 'heavy.svg', content: picture(`<!--${'a'.repeat(2 * 1024 * 1024)}-->`) },
      { name: 'unread.png' },
      { name: 'key.svg', content: picture(`<title>AKIA${'ABCDEFGH23456789'}</title>`) },
      { name: 'good.svg', content: picture() },
    ]);
    expect(proposals).toEqual(['logo/1']);
    expect(Object.fromEntries(refused.map(({ name, why }) => [name, why]))).toEqual({
      'runs 0.svg': 'runs',
      'entity.svg': expect.stringMatching(/runs|not-an-image/),
      'page.svg': 'not-an-image',
      'nothing.svg': 'not-an-image',
      'heavy.svg': 'too-heavy',
      'heavy.png': 'too-heavy',
      'unread.png': 'too-heavy',
      'key.svg': 'secret',
    });
  });

  it('are the ones of the person by their word, and not by what a file says', async () => {
    const project = await mocked(['light']);
    await list(project, 'logo, home page');
    await proposeMockup(project, logo('One'));
    const lines = await text(project, 'mockups/proposals.jsonl');
    await writeFile(file(project, 'mockups/proposals.jsonl'), lines.replace('{', '{"isTheirs":true,'));
    expect((await givenTo(project))?.proposals).not.toMatchObject([{ isTheirs: true }]);
    expect((await prove(project, stage, 'proposals')).passed).toBe(false);
    // What was theirs is another file now.
    await bringLogos(project, 'logo', [{ name: 'ours.svg', content: picture() }]);
    expect((await givenTo(project))?.proposals[1]).toHaveProperty('isTheirs', true);
    await writeFile(file(project, 'mockups/logo/2.svg'), picture('<circle r="9"/>'));
    expect((await givenTo(project))?.proposals[1]).not.toHaveProperty('isTheirs');
  });

  it('are given at the stage of the mockups, for a logo or an icon that is in the list', async () => {
    const project = await mocked(['light']);
    const one = [{ name: 'a.svg', content: picture() }];
    await expect(bringLogos(project, 'logo', one)).rejects.toMatchObject({ code: 'changed' });
    await list(project, 'logo, home page');
    await expect(bringLogos(project, 'home-page', one)).rejects.toMatchObject({ code: 'changed' });
    await expect(bringLogos(project, 'logo', [])).rejects.toMatchObject({ code: 'damaged' });
    const other = await start();
    await expect(bringLogos(other, 'logo', one)).rejects.toMatchObject({ code: 'not-at-work' });
  });
});

describe('the images', () => {
  async function both(): Promise<Project> {
    const project = await mocked();
    await list(project, 'home page, logo');
    await draw(project);
    await draw(project, logo);
    await choose(project, 'home-page', [1]);
    await choose(project, 'logo', [2, 3]);
    return project;
  }

  it('of the brand come from the first logo that is kept, in the folder of the identity sheet', async () => {
    const project = await both();
    expect(await seen(project, 'brand')).toMatchObject({ status: 'empty' });
    expect(await prove(project, stage, 'brand')).toMatchObject({ reason: 'no-file' });
    await fillIdentity(project, { brand: 'design/brand' });
    await keepImages(project, drawn);
    const folder = join(project.root, 'design/brand');
    expect((await readdir(folder)).sort()).toEqual([...brandFiles].sort());
    expect(await readFile(join(folder, 'logo.svg'), 'utf8')).toBe(svg('The calendar first'));
    const icon = await readFile(join(folder, 'icon-512.png'));
    expect([icon.readUInt32BE(16), icon.readUInt32BE(20)]).toEqual([512, 512]);
    expect(await seen(project, 'brand')).toMatchObject({ status: 'ticked' });
    // The app wrote them: they are not a doing of the agent.
    expect((await gateOf(project, stage)).strays).toEqual([]);
  });

  it('of the brand never take the place of a file of the person', async () => {
    const project = await both();
    const mine = join(project.root, 'assets/brand/logo.svg');
    await mkdir(dirname(mine), { recursive: true });
    await writeFile(mine, 'Mine');
    await keepImages(project, drawn);
    expect(await readFile(mine, 'utf8')).toBe('Mine');
    expect(await seen(project, 'brand')).toMatchObject({ status: 'ticked' });
    // What was made here follows the choice.
    await choose(project, 'logo', [1]);
    await keepImages(project, drawn);
    expect(await readFile(mine, 'utf8')).toBe('Mine');
    expect(await readFile(join(project.root, 'assets/brand/favicon.svg'), 'utf8')).toBe(svg('Two columns'));
  });

  it('follow the choice, and the signature falls with them', async () => {
    const project = await both();
    await keepImages(project, drawn);
    const { files, print } = await filesToSign(project, stage, 'visuals');
    expect(files.map(({ path }) => path)).toHaveLength(6);
    await signBox(project, stage, 'visuals', print);
    expect((await gateOf(project, stage)).open).toBe(true);
    await choose(project, 'logo', [3]);
    await keepImages(project, drawn);
    expect(await images(project)).toEqual([
      'home-page-1-dark.png',
      'home-page-1-light.png',
      'logo-3-dark.png',
      'logo-3-light.png',
    ]);
    expect(await seen(project, 'visuals')).toMatchObject({ status: 'empty' });
    expect((await gateOf(project, stage)).open).toBe(false);
  });

  it('are made again when one is gone, or is not of the right size', async () => {
    const project = await both();
    await keepImages(project, drawn);
    const one = join(project.root, kept, 'logo-2-dark.png');
    await writeFile(one, await drawn({ html: '', width: 1, height: 1, density: 1, isClear: true }));
    expect(await seen(project, 'images')).toMatchObject({ status: 'empty' });
    expect(await imagesLeft(project)).toContain('logo-2-dark.png');
    await rm(one);
    await keepImages(project, drawn);
    expect(await seen(project, 'images')).toMatchObject({ status: 'ticked' });
  });

  it('are not the ones of a choice that has changed meanwhile', async () => {
    const project = await both();
    let isFirst = true;
    const slow = async (page: Page) => {
      if (isFirst) await choose(project, 'home-page', [2]);
      isFirst = false;
      return drawn(page);
    };
    await expect(keepImages(project, slow)).rejects.toMatchObject({ code: 'changed' });
    expect(await images(project)).toEqual([]);
  });
});

describe('a project that nobody waits for', () => {
  const alone = async () => {
    const project = await mocked();
    await setPace(project, false);
    return project;
  };
  const keptIn = async (project: Project) => (await mockupsOf(project)).elements.map(({ kept }) => kept);

  it('keeps what the agent recommends, then what the person chooses', async () => {
    const project = await alone();
    await list(project, 'home page');
    for (const [i, title] of three.entries())
      await proposeMockup(project, screen(title, i === 1 ? { isRecommended: true } : {}));
    expect(await takeNext(project, { core, packs: '/nowhere' })).toBe('mockups');
    expect(await keptIn(project)).toEqual([['home-page/2']]);
    expect(await untold(project)).toContainEqual(
      expect.objectContaining({ isTaken: true, mockup: { element: 'home-page', kept: ['home-page/2'] } }),
    );
    // It is theirs from the moment they say so, and it is not taken again.
    await choose(project, 'home-page', [3]);
    expect(await takeNext(project, { core, packs: '/nowhere' })).toBeUndefined();
    expect(await keptIn(project)).toEqual([['home-page/3']]);
  });

  it('keeps the first one when the agent recommends none, and nothing before there are enough', async () => {
    const project = await alone();
    await list(project, 'home page');
    await proposeMockup(project, screen('One long list'));
    expect(await takeNext(project, { core, packs: '/nowhere' })).toBeUndefined();
    await draw(project);
    await takeNext(project, { core, packs: '/nowhere' });
    expect(await keptIn(project)).toEqual([['home-page/1']]);
  });
});
