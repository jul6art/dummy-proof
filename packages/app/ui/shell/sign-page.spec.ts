import { TestBed } from '@angular/core/testing';
import type { Outcome, SiteTaken, ToSign } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { SignPage } from './sign-page';

const brief = { path: 'docs/history.md', text: '# The brief\n\nBookings.\n' };
const specs = {
  path: 'docs/specs.md',
  text: '# The specs\n\n<script>window.ran = true</script>\n\n[site](javascript:alert(1)) ![](https://example.com/a.png)\n\n| One |\n|---|\n| **Two** |\n',
};
const about = (more: Partial<ToSign> = {}): ToSign => ({
  label: { en: 'Each idea has its <b>place</b>', fr: 'Chaque idée a sa place' },
  files: [brief, specs],
  print: 'print-1',
  isToSign: true,
  images: {},
  ...more,
});

async function show(first: ToSign | undefined, more: object = {}) {
  let now = first;
  let tell = (_path: string) => {};
  const bridge = {
    toSign: vi.fn(async (..._: unknown[]) => now),
    signBox: vi.fn(async (..._: unknown[]): Promise<Outcome> => 'kept'),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(SignPage);
  const signed = vi.fn();
  fixture.componentInstance.signed.subscribe(signed);
  const inputs = { path: '/work/clinic', place: { stage: 1 }, box: 'inventory' };
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const button = (name: string) =>
    [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === name);
  const press = async (name: string) => {
    button(name)?.click();
    await settle();
  };
  const change = async (next: ToSign | undefined) => {
    now = next;
    tell('/work/clinic');
    await settle();
  };
  return { bridge, button, change, fixture, page, press, settle, signed };
}
const act = 'I have read it, and I sign';

afterEach(() => document.body.replaceChildren());

describe('what the person signs', () => {
  it('is read whole beside the brief, and nothing in it is followed, loaded or run', async () => {
    const { page } = await show(about());
    const files = [...page.querySelectorAll('.signing-file')];
    expect(files.map((one) => one.getAttribute('aria-label'))).toEqual(['docs/history.md', 'docs/specs.md']);
    expect(files[1]?.textContent).toContain('<script>window.ran = true</script>');
    expect(files[1]?.textContent).toContain('javascript:alert(1)');
    expect(files[1]?.textContent).toContain('https://example.com/a.png');
    expect(page.querySelectorAll('script, a, img, iframe, b')).toHaveLength(0);
    expect(Reflect.get(window, 'ran')).toBeUndefined();
    expect(files[1]?.querySelector('td strong')?.textContent).toBe('Two');
    expect(page.querySelector('[role=heading][aria-level="3"]')?.textContent?.trim()).toBe('The brief');
    expect(document.activeElement?.textContent).toBe('What you sign');
  });

  it('is seen, when it is an image that the app made', async () => {
    const path = '.dummy-proof/mockups/kept/logo-1-dark.png';
    const { page } = await show(about({ files: [{ path }], images: { [path]: 'drawn/a.png' } }));
    const [image] = page.querySelectorAll('img');
    expect([image?.getAttribute('src'), image?.alt]).toEqual(['drawn/a.png', path]);
    expect(page.textContent).not.toContain('This file is not a text');
    expect(page.textContent).toContain('You sign these images as they are on screen');
    expect(page.textContent).toContain('I have seen them, and I sign');
    TestBed.resetTestingModule();
    const names = ['home-page-1-dark.png', 'home-page-1-light.png', 'logo-1-dark.png'];
    const files = names.map((name) => ({ path: `.dummy-proof/mockups/kept/${name}` }));
    const several = await show(
      about({ files, images: Object.fromEntries(files.map((one) => [one.path, 'a'])) }),
    );
    // Without the folder that they all have.
    expect([...several.page.querySelectorAll('.signing-list code')].map((one) => one.textContent)).toEqual(
      names,
    );
  });

  it('is read with the images that it shows', async () => {
    const card = { path: 'docs/showcase.md', text: '# Clinic\n\n![](day.png)\n' };
    const shown = [{ path: 'docs/day.png', image: 'drawn/day.png' }];
    const { page } = await show(about({ files: [card], shown }));
    const [image, ...others] = page.querySelectorAll('.signing-file img');
    expect([image?.getAttribute('src'), image?.getAttribute('alt')]).toEqual([
      'drawn/day.png',
      'docs/day.png',
    ]);
    expect(others).toHaveLength(0);
    // The words of a file, not the ones of an image.
    expect(page.textContent).toContain('You sign the text as it is on screen');
  });

  it('is an image that they join first, and can take back', async () => {
    const joinImage = vi.fn(async (..._: unknown[]): Promise<Outcome | undefined> => 'kept');
    const removeJoined = vi.fn(async (..._: unknown[]): Promise<Outcome> => 'kept');
    const seen = 'I have seen them, and I sign';
    const first = about({ files: [], isToJoin: true });
    const { bridge, button, change, page, press } = await show(first, { joinImage, removeJoined });
    expect(button(seen)?.disabled).toBe(true);
    expect(page.textContent).not.toContain('you give your word');
    expect(page.textContent).toContain('without the place or the time it was taken');

    joinImage.mockResolvedValueOnce('damaged');
    await press('Join an image…');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('not an image that can be read here');
    // They closed the picker.
    joinImage.mockResolvedValueOnce(undefined);
    await press('Join an image…');
    expect(page.querySelector('[role=alert]')).toBeNull();
    expect(joinImage).toHaveBeenLastCalledWith('/work/clinic', { stage: 1 }, 'inventory');

    const path = '.dummy-proof/joined/stages/6/after-deployment/a1.png';
    await change(about({ files: [{ path }], images: { [path]: 'drawn/a1.png' }, isToJoin: true }));
    expect(page.querySelector('.signing-file img')?.getAttribute('src')).toBe('drawn/a1.png');
    expect(button(seen)?.disabled).toBe(false);
    await press('Remove this image');
    expect(removeJoined).toHaveBeenCalledExactlyOnceWith('/work/clinic', { stage: 1 }, 'inventory', path);
    await press(seen);
    expect(bridge.signBox).toHaveBeenCalledOnce();
  });

  it('is the image of their site, that the app takes when they ask for it, at the address that they read', async () => {
    const site = 'https://clinic.example/';
    const takeSite = vi.fn(async (..._: unknown[]): Promise<SiteTaken> => ({ outcome: 'kept' }));
    const first = about({ files: [], isToJoin: true, site });
    const { button, change, page, press } = await show(first, { takeSite });
    expect(page.textContent).toContain('It opens this address now, and no other');
    const why = () => page.querySelector('[role=alert]')?.textContent;
    const failed = { why: 'elsewhere', about: 'https://www.clinic.example' } as const;
    takeSite.mockResolvedValueOnce({ outcome: 'kept', failed });
    await press(`Take ${site}`);
    expect(takeSite).toHaveBeenCalledExactlyOnceWith('/work/clinic', { stage: 1 }, 'inventory', site);
    expect(why()).toContain('that the app has not opened: https://www.clinic.example.');
    takeSite.mockResolvedValueOnce({ outcome: 'kept', failed: { why: 'no-answer', about: site } });
    await press(`Take ${site}`);
    expect(why()).toBe(`Nothing answers at ${site}.`);
    takeSite.mockResolvedValueOnce({ outcome: 'kept', blocked: ['cdn.example', 'fonts.example'] });
    await press(`Take ${site}`);
    expect(why()).toBeUndefined();
    expect(page.textContent).toContain('that the app does not reach: cdn.example, fonts.example');
    takeSite.mockResolvedValueOnce({ outcome: 'changed' });
    await press(`Take ${site}`);
    expect(why()).toBeTruthy();
    // Without an address in the sheet, they join their own.
    await change(about({ files: [], isToJoin: true }));
    expect(button(`Take ${site}`)).toBeUndefined();
    expect(button('Join an image…')).toBeDefined();
  });

  it('is signed as it is on screen, and is read again when it has changed', async () => {
    const signBox = vi.fn(async (..._: unknown[]): Promise<Outcome> => 'changed');
    const { change, page, press, signed } = await show(about(), { signBox });
    await press(act);
    expect(signBox).toHaveBeenCalledExactlyOnceWith('/work/clinic', { stage: 1 }, 'inventory', 'print-1');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('It has changed since you opened it');
    expect(signed).not.toHaveBeenCalled();
    // The agent writes there: what they have in front of them is what they sign.
    await change(about({ print: 'print-2' }));
    signBox.mockResolvedValueOnce('kept');
    await press(act);
    expect(signBox).toHaveBeenLastCalledWith('/work/clinic', { stage: 1 }, 'inventory', 'print-2');
    expect(signed).toHaveBeenCalledOnce();
  });

  it('is there to read again once it is signed, or behind', async () => {
    const { button, change, page } = await show(
      about({ isToSign: false, signed: '2026-12-26T10:00:00.000Z' }),
    );
    expect(button(act)).toBeUndefined();
    expect(page.querySelector('[role=status]')?.textContent).toContain('Signed: ');
    await change(about({ isToSign: false }));
    expect(button(act)).toBeUndefined();
    expect(page.querySelector('[role=status]')).toBeNull();
  });

  it('shows more than two files one at a time, a text as it is, and the name of the others', async () => {
    const files = [brief, { path: 'docs/a.txt', text: '# not a title\u202e' }, { path: 'docs/logo.png' }];
    const { page, press } = await show(about({ files }));
    const names = () =>
      [...page.querySelectorAll('.signing-file')].map((one) => one.getAttribute('aria-label'));
    expect(names()).toEqual(['docs/history.md']);
    await press('a.txt');
    expect(names()).toEqual(['docs/a.txt']);
    expect(page.querySelector('.signing-file pre')?.textContent).toBe('# not a title\ufffd');
    await press('logo.png');
    expect(page.querySelector('.signing-file')?.textContent).toContain('This file is not a text');
  });

  it('is the word of the person when there is no file, and says when it cannot be read', async () => {
    const { change, page } = await show(about({ files: [] }));
    expect(page.textContent).toContain('you give your word');
    // They have read nothing, and do not say so.
    expect(page.textContent).toContain('I give my word, and I sign');
    expect(page.textContent).not.toContain(act);
    expect(page.textContent).not.toContain('Nothing was written');
    // A file that is asked for, and that may not be there.
    await change(about({ files: [], missing: ['docs/workarounds.md'] }));
    expect(page.textContent).toContain(
      'Nothing was written in docs/workarounds.md: this file does not exist.',
    );
    await change(undefined);
    expect(page.querySelector('[role=alert]')?.textContent).toContain('could not be read');
  });
});
