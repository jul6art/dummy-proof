import { TestBed } from '@angular/core/testing';
import type { Outcome, ToSee } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { ScreensPage } from './screens-page';

const shots = (id: string, themes: ('light' | 'dark')[]) =>
  themes.flatMap((theme) =>
    (['desktop', 'phone'] as const).map((device) => ({
      device,
      theme,
      width: device === 'phone' ? 390 : 1440,
      height: 1200,
      image: `drawn/${id}-${device}-${theme}.png`,
    })),
  );
const taken = (themes: ('light' | 'dark')[] = ['light', 'dark'], more: Partial<ToSee> = {}): ToSee => ({
  batch: 'slots',
  state: 'to-see',
  themes,
  print: 'print-1',
  blocked: [],
  screens: [
    { id: 'home', name: '<b>Home</b>', shots: shots('home', themes) },
    { id: 'agenda', name: 'Agenda', shots: shots('agenda', themes) },
  ],
  dropped: [],
  ...more,
});

async function show(first: ToSee, outcome: Outcome = 'kept') {
  let now: ToSee | undefined = first;
  let tell = (_path: string) => {};
  const bridge = {
    screens: vi.fn(async () => now),
    lookAt: vi.fn(async (): Promise<Outcome> => outcome),
    takeScreens: vi.fn(async (): Promise<Outcome> => outcome),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const over = vi.fn();
  const open = async () => {
    const fixture = TestBed.createComponent(ScreensPage);
    fixture.componentInstance.over.subscribe(over);
    fixture.componentRef.setInput('path', '/work/clinic');
    const page = fixture.nativeElement as HTMLElement;
    document.body.replaceChildren(page);
    const settle = async () => {
      for (let i = 0; i < 4; i++) {
        await fixture.whenStable();
        await new Promise((done) => setTimeout(done));
      }
    };
    await settle();
    const named = (name: string) =>
      [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === name);
    const press = async (name: string) => {
      const button = named(name);
      if (!button) throw new Error(`No button: ${name}`);
      button.click();
      await settle();
    };
    const write = async (text: string) => {
      const area = page.querySelector('textarea');
      if (!area) throw new Error('No field');
      area.value = text;
      area.dispatchEvent(new Event('input'));
      await settle();
    };
    const images = () => [...page.querySelectorAll('img')].map((one) => one.getAttribute('src'));
    return { images, named, page, press, settle, write };
  };
  const change = (next: ToSee | undefined) => {
    now = next;
    tell('/work/clinic');
  };
  return { bridge, change, open, over, ...(await open()) };
}

afterEach(() => document.body.replaceChildren());

describe('the screens of a batch', () => {
  it('are side by side, and are right only once each one was in front of the person', async () => {
    const { bridge, images, named, over, page, press } = await show(taken());
    expect(document.activeElement?.textContent).toBe('The screens of the batch');
    expect(images()).toEqual(['drawn/home-desktop-light.png', 'drawn/home-phone-light.png']);
    // A name is a text, whatever it holds.
    expect(page.querySelector('b')).toBeNull();
    expect(page.textContent).toContain('1 of 4 seen');
    expect(named('They are right')).toBeUndefined();
    await press('See the next one');
    expect(images()).toEqual(['drawn/home-desktop-dark.png', 'drawn/home-phone-dark.png']);
    // By themselves too, in any order.
    await press('Agenda');
    expect(images()).toEqual(['drawn/agenda-desktop-dark.png', 'drawn/agenda-phone-dark.png']);
    expect(named('They are right')).toBeUndefined();
    await press('See the next one');
    expect(images()[0]).toBe('drawn/agenda-desktop-light.png');
    expect(page.textContent).toContain('4 of 4 seen');
    expect(named('See the next one')).toBeUndefined();
    expect(named('Send what is wrong')).toBeUndefined();
    await press('They are right');
    expect(bridge.lookAt).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'print-1', []);
    expect(over).toHaveBeenCalledOnce();
  });

  it('have beside them the mockup that the person kept, in the same theme, until they put it away', async () => {
    const mockup = {
      ...{ title: '<i>Calm</i>', width: 1200, height: 900 },
      images: { light: 'drawn/m-light.png', dark: 'drawn/m-dark.png' },
    };
    const all = taken();
    const [first, second] = all.screens;
    if (!first || !second) throw new Error('No screen');
    const { open } = await show({ ...all, screens: [{ ...first, mockups: [mockup] }, second] });
    const { images, page, press, named } = await open();
    expect(images()).toEqual([
      'drawn/m-light.png',
      'drawn/home-desktop-light.png',
      'drawn/home-phone-light.png',
    ]);
    expect(page.textContent).toContain('The mockup that you kept');
    await press('Dark');
    expect(images()[0]).toBe('drawn/m-dark.png');
    await press('Mockup beside');
    expect(images()).toEqual(['drawn/home-desktop-dark.png', 'drawn/home-phone-dark.png']);
    expect(named('Mockup beside')?.getAttribute('aria-pressed')).toBe('false');
    // Nothing was drawn for this one: there is nothing to put beside it.
    await press('Agenda');
    expect(images()).toHaveLength(2);
    expect(named('Mockup beside')).toBeUndefined();
  });

  it('take pins on their images, each with its place in the words that the agent reads', async () => {
    const { bridge, named, page, press, settle, write } = await show(
      taken(['light', 'dark'], {
        screens: [
          {
            id: 'home',
            name: 'Home',
            shots: shots('home', ['light', 'dark']),
            points: [{ id: 'P-2', text: 'It slips' }],
          },
        ],
      }),
    );
    expect(page.textContent).toContain('You had pinned this here:');
    expect(page.querySelector('.looking-said')?.textContent).toContain('P-2 It slips');
    const pin = async (label: string) => {
      page.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.click();
      await settle();
    };
    const say = async (index: number, text: string) => {
      const field = page.querySelectorAll<HTMLInputElement>('.pins input')[index];
      if (!field) throw new Error('No pin');
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await settle();
    };
    await pin('Put a pin on the page in the width of a phone');
    expect(document.activeElement).toBe(page.querySelector('.pins input'));
    // It says nothing yet, and it is not a yes.
    expect(named('They are right')).toBeUndefined();
    expect(named('Send what is wrong')?.disabled).toBe(true);
    await say(0, 'Too small');
    expect(named('Send what is wrong')?.disabled).toBe(false);
    await press('Dark');
    // The pins of a theme are not on the images of the other.
    expect(page.querySelectorAll('.pinned-one')).toHaveLength(0);
    await pin('Put a pin on the page in the width of a computer');
    expect(named('Send what is wrong')?.disabled).toBe(true);
    await say(1, 'Not readable');
    page.querySelector('.pinned-one')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await settle();
    await pin('Put a pin on the page in the width of a computer');
    page.querySelector<HTMLElement>('[aria-label="Remove pin 3"]')?.click();
    await settle();
    await write('And the title');
    page.querySelector('.pins input')?.dispatchEvent(new Event('focus'));
    await settle();
    expect(named('Light')?.getAttribute('aria-pressed')).toBe('true');
    await press('Send what is wrong');
    expect(bridge.lookAt).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'print-1', [
      {
        screen: 'home',
        text: 'And the title\n1 · Phone, Light, at 195 × 600: Too small\n2 · Computer, Dark, at 734 × 600: Not readable',
      },
    ]);
    expect(page.querySelectorAll('.pinned-one')).toHaveLength(0);
  });

  it('take a remark each, that is kept when the person looks elsewhere, and goes in one time', async () => {
    const { bridge, named, open, over, press, write } = await show(taken(['light']));
    await write('The button is under the footer');
    // What is wrong can be said without the rest.
    expect(named('They are right')).toBeUndefined();
    await press('Agenda');
    expect(document.querySelector('textarea')?.value).toBe('');
    expect(document.querySelector('label')?.textContent).toContain('“Agenda”');
    // Seen to the end, a remark is still not a yes.
    expect(named('They are right')).toBeUndefined();
    await write('  ');
    const again = await open();
    expect(again.page.querySelector('textarea')?.value).toBe('The button is under the footer');
    await again.press('Send what is wrong');
    expect(bridge.lookAt).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'print-1', [
      { screen: 'home', text: 'The button is under the footer' },
    ]);
    expect(over).toHaveBeenCalledOnce();
    expect((await open()).page.querySelector('textarea')?.value).toBe('');
  });

  it('say which one the batch does not show any more, and take a remark on that too', async () => {
    const without = { dropped: [{ id: 'agenda', name: '<i>Agenda</i>' }] };
    const [home] = taken(['light']).screens;
    if (!home) throw new Error('No screen');
    const { bridge, change, named, page, press, settle } = await show(
      taken(['light'], { ...without, screens: [home] }),
    );
    expect(page.textContent).toContain('the batch has taken it off its list');
    const [gone, there] = page.querySelectorAll('textarea');
    expect(page.textContent).toContain('“<i>Agenda</i>” is not there any more');
    expect(there).toBeDefined();
    expect(named('They are right')).toBeDefined();
    if (gone) gone.value = 'It has to stay';
    gone?.dispatchEvent(new Event('input'));
    await settle();
    expect(named('They are right')).toBeUndefined();
    await press('Send what is wrong');
    expect(bridge.lookAt).toHaveBeenLastCalledWith('/work/clinic', 'print-1', [
      { screen: 'agenda', text: 'It has to stay' },
    ]);
    const remark = { ...without.dropped[0], id: 'agenda', name: 'Agenda', remark: 'It has to stay' };
    change(taken([], { state: 'to-redo', screens: [], dropped: [remark] }));
    await settle();
    expect(page.querySelector('.looking-said')?.textContent).toContain('It has to stay');
    // Nothing is left to look at: that is theirs to say yes to.
    change(taken([], { ...without, screens: [] }));
    await settle();
    expect(page.textContent).not.toContain('seen');
    expect(page.querySelector('.looking-pair')).toBeNull();
    await press('Right without it');
    expect(bridge.lookAt).toHaveBeenLastCalledWith('/work/clinic', 'print-1', []);
  });

  it('are to go through again when they are other images', async () => {
    const { change, named, page, press, settle } = await show(taken(['light']), 'changed');
    await press('See the next one');
    await press('They are right');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('have changed since they were shown');
    change(taken(['light'], { print: 'print-2' }));
    await settle();
    expect(page.textContent).toContain('1 of 2 seen');
    expect(named('They are right')).toBeUndefined();
  });

  it('say what the app could not take, and why, and are tried again when the person asks', async () => {
    const screens = [{ id: 'home', name: 'Home', shots: [] }];
    const failed = { name: 'Home', why: 'no-answer', about: 'http://localhost:3000' } as const;
    const { bridge, change, named, page, press, settle } = await show(
      taken([], { state: 'to-take', screens, failed }),
    );
    expect(page.textContent).toContain('“Home” could not be taken.');
    expect(page.textContent).toContain('Nothing answers at http://localhost:3000');
    expect(page.querySelector('.looking-pair')).toBeNull();
    await press('Try again');
    expect(bridge.takeScreens).toHaveBeenCalledExactlyOnceWith('/work/clinic');
    change(taken([], { state: 'to-take', screens }));
    await settle();
    expect(page.textContent).toContain('a second or two for each image.');
    expect(named('Try again')).toBeUndefined();
  });

  it('say where they are when there is nothing to do, with the words of the person', async () => {
    const { bridge, change, named, page, press, settle } = await show(
      taken([], { state: 'none', screens: [] }),
    );
    expect(page.textContent).toContain('changes no screen');
    for (const [next, words] of [
      [taken([], { state: 'unsaid', screens: [] }), 'has not said yet'],
      [taken(['light'], { state: 'seen' }), 'You looked at them'],
    ] as const) {
      change(next);
      await settle();
      expect(page.textContent).toContain(words);
    }
    const said = taken(['light'], { state: 'to-redo', blocked: ['fonts.example.com'] });
    change({
      ...said,
      screens: said.screens.map((one) => ({ ...one, remark: `${one.id} is <i>wrong</i>` })),
    });
    await settle();
    expect(page.querySelector('.looking-said')?.textContent).toContain('agenda is <i>wrong</i>');
    expect(page.textContent).toContain('that the app does not reach: fonts.example.com');
    expect(page.querySelector('textarea, i')).toBeNull();
    for (const one of ['They are right', 'Send what is wrong']) expect(named(one)).toBeUndefined();
    // They can change their mind, with the same images in front of them.
    await press('They are right after all');
    expect(bridge.lookAt).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'print-1', []);
    change(undefined);
    await settle();
    expect(page.querySelector('[role=alert]')?.textContent).toBe('The screens could not be read.');
  });
});
