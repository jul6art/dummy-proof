import { TestBed } from '@angular/core/testing';
import type { Outcome, ShowcaseSeen } from '../../electron/api';
import { BRIDGE } from './preferences';
import { ShowcaseCard } from './showcase-card';

const box = { place: { stage: 7 }, box: 'showcase-read', isToSign: true };
const card = (more: Partial<ShowcaseSeen> = {}): ShowcaseSeen => ({
  title: 'Clinic <b>bookings</b>',
  lead: 'Patients book online.',
  features: 6,
  version: '1.0.0',
  images: [
    { path: 'docs/day.png', image: 'drawn/day.png' },
    { path: 'docs/week.png', image: 'drawn/week.png' },
  ],
  elsewhere: [],
  box,
  ...more,
});

async function show(first: ShowcaseSeen | undefined) {
  let now = first;
  let tell = (_path: string) => {};
  const bridge = {
    showcase: vi.fn(async (_path: string) => now),
    writeBadges: vi.fn(async (..._: unknown[]): Promise<Outcome> => 'kept'),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
    onSession: () => {},
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  const fixture = TestBed.createComponent(ShowcaseCard);
  const read = vi.fn();
  fixture.componentInstance.read.subscribe(read);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const change = async (next: ShowcaseSeen | undefined) => {
    now = next;
    tell('/work/clinic');
    await settle();
  };
  const chips = () => [...page.querySelectorAll('dp-chip')].map((one) => one.textContent?.trim());
  return { bridge, change, chips, page, read, settle };
}

describe('the card of the project', () => {
  it('is shown with its images, and what it counts', async () => {
    const { chips, page } = await show(card());
    expect(page.querySelector('h3')?.textContent).toBe('Clinic <b>bookings</b>');
    expect(page.textContent).toContain('Patients book online.');
    expect(chips()).toEqual(['1.0.0', '6 things it does', '2 images']);
    expect([...page.querySelectorAll('img')].map((one) => [one.getAttribute('src'), one.alt])).toEqual([
      ['drawn/day.png', 'docs/day.png'],
      ['drawn/week.png', 'docs/week.png'],
    ]);
  });

  it('names the images of other sites, that nobody has seen here, and asks for none of them', async () => {
    const badge = 'https://img.example/badge/build-green';
    const { change, page } = await show(card({ elsewhere: [badge] }));
    expect(page.textContent).toContain('This program does not show them');
    expect(page.querySelector('code')?.textContent).toBe(badge);
    expect([...page.querySelectorAll('img')].map((one) => one.getAttribute('src'))).not.toContain(badge);
    await change(card());
    expect(page.textContent).not.toContain('This program does not show them');
  });

  it('says that it comes later, then is there as soon as it is written', async () => {
    const { change, chips, page } = await show(undefined);
    expect(page.textContent).toContain('It is written at the last stage');
    expect(page.querySelector('button')).toBeNull();
    const { version: _, box: __, ...early } = card({ features: 1, images: [] });
    await change(early);
    expect(chips()).toEqual(['1 thing it does']);
    // Before its stage, there is nothing to sign.
    expect(page.querySelector('button, img')).toBeNull();
  });

  it('has the badges of the README beside it, that are written as they were read', async () => {
    const badges = {
      path: 'README.md',
      before: '# Clinic\n',
      after: '# Clinic\n\n<b>One</b>\n',
      print: 'print-1',
    };
    const { bridge, change, page, settle } = await show(card({ badges }));
    expect(page.querySelector('.showcase-badges')?.textContent).toContain('+ <b>One</b>');
    const button = () =>
      [...page.querySelectorAll('button')].find(
        (one) => one.textContent?.trim() === 'Write them in the README',
      );
    bridge.writeBadges.mockResolvedValueOnce('changed');
    button()?.click();
    await settle();
    expect(bridge.writeBadges).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'print-1');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('It has changed since you opened it');
    button()?.click();
    await settle();
    expect(page.querySelector('[role=alert]')).toBeNull();
    // The README has them.
    await change(card());
    expect(button()).toBeUndefined();
  });

  it('is read whole before it is marked as final, and can be read again', async () => {
    const { change, page, read } = await show(card());
    const button = () => page.querySelector('button');
    expect(button()?.textContent?.trim()).toBe('Read the card, and mark it as final');
    button()?.click();
    expect(read).toHaveBeenCalledExactlyOnceWith(box);
    await change(card({ box: { ...box, isToSign: false } }));
    expect(page.textContent).toContain('You marked it as final.');
    expect(button()?.textContent?.trim()).toBe('Read the card');
  });
});
