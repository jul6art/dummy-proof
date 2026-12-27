import { TestBed } from '@angular/core/testing';
import type { PageTaken, Pin } from '../../electron/api';
import { AnnotatePage } from './annotate-page';
import { Annotations } from './annotations';
import { BRIDGE, Preferences } from './preferences';

const taken = (name: string): PageTaken => ({
  name,
  address: `http://localhost:3000/${name}`,
  shots: [
    { device: 'desktop', width: 1280, height: 800, image: 'drawn/a.png' },
    { device: 'phone', width: 390, height: 844, image: 'drawn/b.png' },
  ],
});

async function show(language: 'en' | 'fr' = 'en', names = ['Booking']) {
  const pages: PageTaken[] = [];
  const bridge = {
    takePage: vi.fn(async (_path: string): Promise<PageTaken[] | undefined> => {
      const name = names[pages.length];
      if (name) pages.push(taken(name));
      return name ? [...pages] : undefined;
    }),
    dropPages: vi.fn(async (_path: string) => {}),
    sendCorrections: vi.fn(async (_path: string, _pins: Pin[]) => 'kept'),
    readSettings: async () => ({ theme: 'dark', language }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const annotations = TestBed.inject(Annotations);
  await annotations.take('/work/clinic');
  const fixture = TestBed.createComponent(AnnotatePage);
  fixture.componentRef.setInput('path', '/work/clinic');
  const sent = vi.fn();
  fixture.componentInstance.sent.subscribe(sent);
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  await fixture.whenStable();
  const button = (name: string) => {
    const found = [...page.querySelectorAll('button')].find(
      (one) => one.getAttribute('aria-label') === name || one.textContent?.trim() === name,
    );
    if (!found) throw new Error(`No button: ${name}`);
    return found;
  };
  const press = async (name: string) => {
    button(name).click();
    await fixture.whenStable();
  };
  const fields = () => [...page.querySelectorAll('input')];
  const write = async (index: number, text: string) => {
    const field = fields()[index] as HTMLInputElement;
    field.value = text;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  return { annotations, bridge, fixture, page, sent, button, press, fields, write };
}
const [onComputer, onPhone] = [
  'Put a pin on the page in the width of a computer',
  'Put a pin on the page in the width of a phone',
];

describe('the pages where the person pins what is wrong', () => {
  afterEach(() => document.body.replaceChildren());

  it('has a report once each pin says something, with its width and its place', async () => {
    const { bridge, sent, button, press, fields, write, annotations } = await show();
    expect(button('Create the report').disabled).toBe(true);
    await press(onPhone);
    // They write at once, and nothing is sent without their words.
    await vi.waitFor(() => expect(document.activeElement).toBe(fields()[0]));
    expect(button('Create the report').disabled).toBe(true);
    await write(0, 'The button slips under the footer');
    await press(onComputer);
    await write(1, '  ');
    expect(button('Create the report').disabled).toBe(true);
    await write(1, 'Not translated');
    await press('Create the report');
    expect(bridge.sendCorrections).toHaveBeenCalledWith('/work/clinic', [
      { picture: 0, device: 'phone', x: 0.5, y: 0.5, text: 'The button slips under the footer' },
      { picture: 0, device: 'desktop', x: 0.5, y: 0.5, text: 'Not translated' },
    ]);
    expect(sent).toHaveBeenCalledOnce();
    expect(annotations.of('/work/clinic').pages).toEqual([]);
  });

  it('puts a pin where they click, and moves it with the arrows', async () => {
    const { annotations, button, fixture } = await show();
    const all = button(onComputer);
    all.getBoundingClientRect = () => ({ left: 100, top: 50, width: 640, height: 400 }) as DOMRect;
    all.dispatchEvent(new MouseEvent('click', { detail: 1, clientX: 420, clientY: 150, bubbles: true }));
    await fixture.whenStable();
    const pin = () => annotations.of('/work/clinic').pins[0];
    expect(pin()).toMatchObject({ x: 0.5, y: 0.25 });
    const key = async (name: string, shiftKey = false) => {
      button('Pin 1: the arrows move it').dispatchEvent(
        new KeyboardEvent('keydown', { key: name, shiftKey }),
      );
      await fixture.whenStable();
    };
    await key('ArrowRight');
    await key('ArrowUp', true);
    expect(pin()?.x).toBeCloseTo(0.51);
    expect(pin()?.y).toBeCloseTo(0.2);
    for (let i = 0; i < 6; i++) await key('ArrowUp', true);
    expect(pin()?.y).toBe(0);
  });

  it('keeps the numbers in order, and shows on each page the pins that it has', async () => {
    const { annotations, page, press, fields, write, fixture } = await show('en', ['Booking', 'Home']);
    await press(onComputer);
    await press(onPhone);
    await write(0, 'One');
    await write(1, 'Two');
    await annotations.take('/work/clinic');
    await fixture.whenStable();
    expect(page.querySelectorAll('.pinned-one')).toHaveLength(0);
    await press(onPhone);
    const numbers = () => [...page.querySelectorAll('.pinned-one')].map((one) => one.textContent?.trim());
    expect(numbers()).toEqual(['3']);
    fields()[0]?.dispatchEvent(new Event('focus'));
    await fixture.whenStable();
    expect(numbers()).toEqual(['1', '2']);
    await press('Remove pin 1');
    expect(numbers()).toEqual(['1']);
    expect(fields().map(({ value }) => value)).toEqual(['Two', '']);
  });

  it('goes back to the product for another page, or gives up', async () => {
    const { annotations, bridge, press } = await show('fr');
    await press('Une autre page');
    expect(annotations.of('/work/clinic')).toMatchObject({ isOpen: false, pages: [{ name: 'Booking' }] });
    await press('Abandonner');
    expect(bridge.dropPages).toHaveBeenCalledWith('/work/clinic');
    expect(annotations.of('/work/clinic').pages).toEqual([]);
  });

  it('says why a report could not be written, and keeps the pins', async () => {
    const { annotations, bridge, page, sent, press, write } = await show();
    await press(onComputer);
    await write(0, 'A key');
    bridge.sendCorrections.mockResolvedValue('secret');
    await press('Create the report');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('key');
    expect(sent).not.toHaveBeenCalled();
    expect(annotations.of('/work/clinic').pins).toHaveLength(1);
    expect(await annotations.take('/work/clinic')).toBe(false);
  });
});
