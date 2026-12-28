import { TestBed } from '@angular/core/testing';
import type { Choice, LogosBrought, Outcome, ToChoose } from '../../electron/api';
import { MockupsPage } from './mockups-page';
import { BRIDGE, Preferences } from './preferences';

type Element = ToChoose['elements'][number];

const proposal = (element: string, number: number) => ({
  id: `${element}/${number}`,
  title: `<b>${element}</b> ${number}`,
  print: `print-${number}`,
  width: 390,
  height: 844,
  images: { light: `drawn/${element}-${number}-light.png`, dark: `drawn/${element}-${number}-dark.png` },
});
const element = (id: string, more: Partial<Element> = {}): Element => ({
  id,
  name: id,
  proposals: [1, 2, 3].map((number) => proposal(id, number)),
  kept: [],
  isToChoose: true,
  ...more,
});

async function show(elements: Element[], more: Partial<ToChoose> = {}, outcome: Outcome = 'kept') {
  let now: ToChoose | undefined = { themes: ['light', 'dark'], elements, isAtWork: true, ...more };
  let tell = (_path: string) => {};
  const bridge = {
    mockups: vi.fn(async () => now),
    chooseMockups: vi.fn(async (_path: string, [choice]: Choice[]): Promise<Outcome> => {
      if (outcome !== 'kept' || !now) return outcome;
      const kept = choice?.kept.map(({ id }) => id) ?? [];
      const chosen = now.elements.map((one) =>
        one.id === choice?.element ? { ...one, kept, isToChoose: false } : one,
      );
      now = { ...now, elements: chosen };
      return outcome;
    }),
    bringLogos: vi.fn(async (..._: unknown[]): Promise<LogosBrought | undefined> => undefined),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const chosen = vi.fn();
  const open = async () => {
    const fixture = TestBed.createComponent(MockupsPage);
    fixture.componentInstance.chosen.subscribe(chosen);
    fixture.componentRef.setInput('path', '/work/clinic');
    const page = fixture.nativeElement as HTMLElement;
    document.body.append(page);
    const settle = async () => {
      for (let i = 0; i < 4; i++) {
        await fixture.whenStable();
        await new Promise((done) => setTimeout(done));
      }
    };
    await settle();
    return { fixture, page, settle };
  };
  const { fixture, page, settle } = await open();
  const button = (name: string) => {
    const found = [...page.querySelectorAll('button')].find(
      (one) => (one.getAttribute('aria-label') ?? one.textContent)?.trim().replace(/\s+/g, ' ') === name,
    );
    if (!found) throw new Error(`No button: ${name}`);
    return found;
  };
  const press = async (name: string) => {
    button(name).click();
    await settle();
  };
  const boxes = () => [...page.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
  const tick = async (rank: number) => {
    boxes()[rank]?.click();
    await settle();
  };
  const write = async (text: string) => {
    const area = page.querySelector('textarea');
    if (!area) throw new Error('No field');
    area.value = text;
    area.dispatchEvent(new Event('input'));
    await settle();
  };
  const change = async (next: Element[]) => {
    now = now && { ...now, elements: next };
    tell('/work/clinic');
    await settle();
  };
  const large = () => page.querySelector('.choosing-view img')?.getAttribute('src');
  return { boxes, bridge, button, change, chosen, fixture, large, open, page, press, settle, tick, write };
}

const act = 'Confirm the choice';

afterEach(() => document.body.replaceChildren());

describe('the proposals of the agent', () => {
  it('are images, each with its box, and none is ticked before the person does', async () => {
    const { boxes, button, large, page, press } = await show([element('home'), element('logo')]);
    expect(large()).toBe('drawn/home-1-light.png');
    expect(boxes().map(({ checked }) => checked)).toEqual([false, false, false]);
    expect(boxes()[1]?.getAttribute('aria-label')).toBe('Keep <b>home</b> 2');
    // A title is a text, whatever it holds.
    expect(page.querySelector('b, iframe, script')).toBeNull();
    expect(page.textContent).toContain('0 of 2 chosen');
    expect(button(act).disabled).toBe(true);
    expect(page.textContent).toContain('Keep one or more, or say what you would like instead.');
    expect(document.activeElement?.textContent).toBe('The proposals');
    await press('Show <b>home</b> 3');
    expect(large()).toBe('drawn/home-3-light.png');
    await press('Dark');
    expect(button('Dark').getAttribute('aria-pressed')).toBe('true');
    expect(large()).toBe('drawn/home-3-dark.png');
  });

  it('stand beside the screen that the product has today, that says so', async () => {
    const [first, ...others] = element('home').proposals;
    if (!first) throw new Error('No proposal');
    const { page } = await show([element('home', { proposals: [{ ...first, isThere: true }, ...others] })]);
    const chips = [...page.querySelectorAll('dp-chip')].filter((one) =>
      one.textContent?.includes('as it is today'),
    );
    expect(chips).toHaveLength(1);
  });

  it('are kept as they are ticked, one element after the other, with their marks', async () => {
    const { bridge, chosen, large, page, press, tick, write } = await show([
      element('home'),
      element('logo'),
    ]);
    await tick(0);
    await tick(2);
    // What they tick is what they look at.
    expect(large()).toBe('drawn/home-3-light.png');
    await press(act);
    expect(bridge.chooseMockups).toHaveBeenLastCalledWith('/work/clinic', [
      {
        element: 'home',
        kept: [
          { id: 'home/1', print: 'print-1' },
          { id: 'home/3', print: 'print-3' },
        ],
      },
    ]);
    expect(page.textContent).toContain('1 of 2 chosen');
    expect(page.querySelector('h3')?.textContent).toBe('logo');
    expect(page.querySelector('p[role=status]')?.textContent).toBe('Your choice is recorded.');
    expect(chosen).not.toHaveBeenCalled();
    // None of them, and why: it is a choice too.
    await write(' Rounder ');
    await press(act);
    expect(bridge.chooseMockups).toHaveBeenLastCalledWith('/work/clinic', [
      { element: 'logo', kept: [], remark: 'Rounder' },
    ]);
    expect(chosen).toHaveBeenCalledOnce();
  });

  it('go on from what is there once the choice is kept, though the project says meanwhile that it changed', async () => {
    const { bridge, change, chosen, page, press, tick } = await show([element('home'), element('logo')]);
    const after = (elements: Element[], wait: number, first = () => {}) =>
      bridge.mockups.mockImplementationOnce(async () => {
        first();
        await new Promise((done) => setTimeout(done, wait));
        return { themes: ['light', 'dark'], elements, isAtWork: true };
      });
    const kept = (id: string) => element(id, { kept: [`${id}/1`], isToChoose: false });
    await tick(0);
    after([kept('home'), element('logo')], 5, () => void change([kept('home'), element('logo')]));
    after([kept('home'), element('logo')], 40);
    await press(act);
    await vi.waitFor(() => expect(page.querySelector('p[role=status]')).not.toBeNull());
    expect(page.querySelector('h3')?.textContent).toBe('logo');
    await tick(0);
    after([kept('home'), kept('logo')], 5, () => void change([kept('home'), kept('logo')]));
    after([kept('home'), kept('logo')], 40);
    await press(act);
    await vi.waitFor(() => expect(chosen).toHaveBeenCalledOnce());
  });

  it('can be files of theirs, ticked already, and say which ones were left out', async () => {
    const theirs = (number: number) => ({ ...proposal('logo', number), isTheirs: true as const });
    const { boxes, bridge, change, large, page, press } = await show([element('logo', { proposals: [] })]);
    // Nothing chosen: nothing changes.
    await press('Add my files…');
    expect(bridge.bringLogos).toHaveBeenCalledWith('/work/clinic', 'logo');
    expect(page.querySelector('[role=alert]')).toBeNull();
    const refused: LogosBrought['refused'] = [
      { name: '<b>a</b>.svg', why: 'runs' },
      { name: 'b.webp', why: 'not-an-image' },
      { name: 'c.png', why: 'too-heavy' },
      { name: 'd.svg', why: 'secret' },
    ];
    bridge.bringLogos.mockImplementationOnce(async () => {
      void change([element('logo', { proposals: [theirs(1), theirs(2)] })]);
      return { outcome: 'kept', proposals: ['logo/1', 'logo/2'], refused };
    });
    await press('Add my files…');
    expect(boxes().map(({ checked }) => checked)).toEqual([true, true]);
    expect(large()).toBe('drawn/logo-1-light.png');
    const titles = [...page.querySelectorAll('.choosing-title')].map((one) => one.textContent ?? '');
    expect(titles[0]).toMatch(/yours\s*main one/);
    expect(titles[1]).toMatch(/yours\s*$/);
    const out = [...page.querySelectorAll('[role=alert] li')].map((one) => one.textContent ?? '');
    expect(out).toHaveLength(4);
    expect(out[0]).toContain('<b>a</b>.svg: it holds a script');
    // They are kept once they say so, like the others.
    expect(bridge.chooseMockups).not.toHaveBeenCalled();
    await press(act);
    expect(bridge.chooseMockups).toHaveBeenLastCalledWith('/work/clinic', [
      {
        element: 'logo',
        kept: [
          { id: 'logo/1', print: 'print-1' },
          { id: 'logo/2', print: 'print-2' },
        ],
      },
    ]);
  });

  it('keep what was ticked when files are added, and have none for a screen', async () => {
    const { boxes, bridge, change, page, press, tick } = await show([element('home'), element('logo')]);
    expect(page.textContent).not.toContain('Add my files');
    await press('logo to choose');
    await tick(1);
    const all = [1, 2, 3, 4].map((number) => proposal('logo', number));
    bridge.bringLogos.mockImplementationOnce(async () => {
      void change([element('home'), element('logo', { proposals: all })]);
      return { outcome: 'kept', proposals: ['logo/4'], refused: [] };
    });
    await press('Add my files…');
    expect(boxes().map(({ checked }) => checked)).toEqual([false, true, false, true]);
    bridge.bringLogos.mockRejectedValueOnce(new Error('disk full'));
    await press('Add my files…');
    expect(page.querySelector('[role=alert]')).not.toBeNull();
    expect(boxes().map(({ checked }) => checked)).toEqual([false, true, false, true]);
  });

  it('show again what was kept, and what the person had begun when they went elsewhere', async () => {
    const kept = element('home', { kept: ['home/2'], isToChoose: false });
    const { boxes, large, open, page, tick, write } = await show([kept]);
    expect(large()).toBe('drawn/home-2-light.png');
    expect(boxes().map(({ checked }) => checked)).toEqual([false, true, false]);
    expect(page.textContent).toContain('1 of 1 chosen');
    await tick(0);
    await write('A bigger title');
    page.remove();
    const again = (await open()).page;
    const ticked = [...again.querySelectorAll<HTMLInputElement>('input')].map(({ checked }) => checked);
    expect(ticked).toEqual([true, true, false]);
    expect(again.querySelector('textarea')?.value).toBe('A bigger title');
  });

  it('say when they are not the ones that were on screen any more, and keep what is ticked', async () => {
    const { boxes, page, press, tick } = await show([element('home')], {}, 'changed');
    await tick(1);
    await press(act);
    expect(page.querySelector('[role=alert]')?.textContent).toContain('have changed since they were shown');
    expect(boxes()[1]?.checked).toBe(true);
  });

  it('come as the agent draws them, and leave the person where they are', async () => {
    const { boxes, change, large, page, press } = await show([
      element('home', { proposals: [] }),
      element('logo'),
    ]);
    await press('logo to choose');
    await press('Show <b>logo</b> 2');
    await change([
      element('home'),
      element('logo', { proposals: [1, 2, 3, 4].map((n) => proposal('logo', n)) }),
    ]);
    expect(page.querySelector('h3')?.textContent).toBe('logo');
    expect(large()).toBe('drawn/logo-2-light.png');
    expect(boxes()).toHaveLength(4);
  });

  it('say that one could not be drawn, and that nothing is drawn yet', async () => {
    const { page, settle } = await show([element('home')]);
    page.querySelector('.choosing-view img')?.dispatchEvent(new Event('error'));
    await settle();
    expect(page.querySelector('.choosing-view')?.textContent).toContain('This one could not be drawn.');
    TestBed.resetTestingModule();
    const nothing = await show([]);
    expect(nothing.page.textContent).toContain('The agent has drawn nothing yet.');
  });

  it('are only looked at, once their stage is behind', async () => {
    const { boxes, page } = await show([element('home', { kept: ['home/1'], isToChoose: false })], {
      isAtWork: false,
    });
    expect(boxes().every(({ disabled }) => disabled)).toBe(true);
    expect(page.textContent).not.toContain(act);
    expect(page.querySelector('textarea')).toBeNull();
  });
});
