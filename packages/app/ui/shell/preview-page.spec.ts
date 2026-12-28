import { TestBed } from '@angular/core/testing';
import type { PreviewSeen, ReportSeen } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { PreviewPage } from './preview-page';

const shown: PreviewSeen = {
  address: 'http://localhost:3000/slots',
  status: 'shown',
  sites: [],
  allowed: [],
  canGoBack: false,
  wanted: '',
};

beforeEach(() => {
  // It says the size of what it watches at once, as the one of a browser does.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly tell: () => void) {}
      observe = () => this.tell();
      disconnect = () => {};
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

async function show(first: Partial<PreviewSeen> = {}, language: 'en' | 'fr' = 'en') {
  let tell = (_path: string, _seen: PreviewSeen) => {};
  const bridge = {
    openPreview: vi.fn(async (_path: string, address: string) => address.startsWith('http')),
    placePreview: vi.fn(async (_path: string, _places?: unknown) => {}),
    actOnPreview: vi.fn(async (_path: string, _act: string) => {}),
    allowSite: vi.fn(async (_path: string, _site: string) => {}),
    takeBackSite: vi.fn(async (_path: string, _site: string) => {}),
    preview: async () => shown,
    reports: vi.fn(async (_path: string): Promise<ReportSeen[]> => []),
    onProject: () => {},
    onPreview: (listener: typeof tell) => {
      tell = listener;
    },
    readSettings: async () => ({ theme: 'dark', language }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(PreviewPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  const say = async (some: Partial<PreviewSeen>) => {
    tell('/work/clinic', { ...shown, ...some });
    await fixture.whenStable();
  };
  await say(first);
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
  const field = page.querySelector('input') as HTMLInputElement;
  const open = async (address: string) => {
    field.value = address;
    field.dispatchEvent(new Event('input'));
    page.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    await fixture.whenStable();
  };
  return { bridge, fixture, page, field, say, button, press, open };
}

describe('the page that the person looks at', () => {
  it('leaves room for it in the width of a computer and of a phone, and takes it back', async () => {
    const { bridge, fixture, page } = await show();
    expect([...page.querySelectorAll('h2')].map((one) => one.textContent)).toEqual([
      'Desktop · 1280',
      'Mobile · 390',
    ]);
    await vi.waitFor(() =>
      expect(bridge.placePreview).toHaveBeenCalledWith('/work/clinic', {
        desktop: {
          x: expect.any(Number),
          y: expect.any(Number),
          width: expect.any(Number),
          height: expect.any(Number),
        },
        phone: expect.anything(),
      }),
    );
    fixture.destroy();
    expect(bridge.placePreview).toHaveBeenLastCalledWith('/work/clinic');
  });

  it('opens the address that they write, and says when it is not one', async () => {
    const { bridge, page, field, open, say } = await show();
    expect(field.value).toBe('http://localhost:3000/slots');
    await open('file:///etc/hosts');
    expect(bridge.openPreview).toHaveBeenLastCalledWith('/work/clinic', 'file:///etc/hosts');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('not the address of a page');
    expect(field.value).toBe('file:///etc/hosts');
    await open('http://localhost:3000/rooms');
    await say({ address: 'http://localhost:3000/rooms' });
    expect(page.querySelector('[role=alert]')).toBeNull();
    expect(field.value).toBe('http://localhost:3000/rooms');
  });

  it('goes back, loads again, copies the address and opens it in the browser', async () => {
    const { bridge, press, button, say } = await show();
    expect(button('Back').disabled).toBe(true);
    await say({ canGoBack: true });
    for (const name of ['Back', 'Reload', 'Copy the address', 'Open in the browser']) await press(name);
    expect(bridge.actOnPreview.mock.calls.map(([, act]) => act)).toEqual([
      'back',
      'reload',
      'copy',
      'outside',
    ]);
  });

  it('has the page that the agent asks for wait for them, over the one that is there', async () => {
    const wanted = 'http://localhost:3000/<b>rooms</b>';
    const { bridge, page, press, say } = await show();
    expect(bridge.actOnPreview).not.toHaveBeenCalled();
    await say({ wanted });
    // They are on the tab. The main process loads it when there is nothing else.
    expect(bridge.actOnPreview).toHaveBeenLastCalledWith('/work/clinic', 'look');
    expect(page.textContent).toContain(`The agent asks you to look at this page: ${wanted}`);
    expect(page.querySelector('.preview-room')).not.toBeNull();
    await press('Open it');
    expect(bridge.actOnPreview).toHaveBeenLastCalledWith('/work/clinic', 'see');
    await press('Not now');
    expect(bridge.actOnPreview).toHaveBeenLastCalledWith('/work/clinic', 'skip');
    await say({ wanted: '' });
    expect(page.textContent).not.toContain('The agent asks you');
  });

  it('asks before it goes on another machine, and leaves no room for the page', async () => {
    const { bridge, page, press, fixture } = await show({ status: 'asks', sites: ['<b>shop</b>.example'] });
    expect(page.textContent).toContain('This page is on another machine: <b>shop</b>.example. Load it?');
    expect(page.querySelector('.preview-room')).toBeNull();
    fixture.detectChanges();
    expect(bridge.placePreview).not.toHaveBeenCalled();
    await press('Load it');
    expect(bridge.allowSite).toHaveBeenCalledWith('/work/clinic', '<b>shop</b>.example');
    await press('Not now');
    expect(bridge.actOnPreview).toHaveBeenLastCalledWith('/work/clinic', 'leave');
  });

  it('says why it asks again for a site that they had said yes to', async () => {
    const { page, say } = await show({ status: 'asks', sites: ['shop.example'] });
    const why = 'the app cannot tell that it wrote the list';
    expect(page.textContent).not.toContain(why);
    await say({ status: 'asks', sites: ['shop.example'], isStrange: true });
    expect(page.textContent).toContain(why);
    await say({ sites: ['cdn.example'], isStrange: true });
    expect(page.textContent).toContain(why);
    await say({ isStrange: true });
    expect(page.textContent).not.toContain(why);
  });

  it('names what a page takes elsewhere, and lets them allow each one', async () => {
    const { bridge, page, press } = await show({ sites: ['fonts.example', 'maps.example'] });
    expect(page.querySelectorAll('.preview-room')).toHaveLength(2);
    await press('Allow maps.example');
    expect(bridge.allowSite).toHaveBeenCalledWith('/work/clinic', 'maps.example');
  });

  it('lists the sites that they said yes to, and lets them take each one back', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { bridge, fixture, page, field, press, say, button } = await show();
    document.body.append(page);
    onTestFinished(() => page.remove());
    expect(page.querySelector('.preview-allowed')).toBeNull();
    await say({ allowed: ['fonts.example', '<b>maps</b>.example'] });
    expect(button('Allowed sites: 2 ▾').getAttribute('aria-expanded')).toBe('false');
    expect(page.querySelector('.preview-allowed ul')).toBeNull();
    await press('Allowed sites: 2 ▾');
    const line = button('Allowed sites: 2 ▴');
    expect(line.getAttribute('aria-expanded')).toBe('true');
    const sites = () => [...page.querySelectorAll('.preview-allowed li span')].map((one) => one.textContent);
    expect(sites()).toEqual(['fonts.example', '<b>maps</b>.example']);
    await press('Take back <b>maps</b>.example');
    expect(bridge.takeBackSite).toHaveBeenCalledWith('/work/clinic', '<b>maps</b>.example');
    // Its button goes: the keyboard is not left nowhere.
    expect(document.activeElement).toBe(line);
    await say({ allowed: ['fonts.example'] });
    expect(sites()).toEqual(['fonts.example']);
    bridge.takeBackSite.mockRejectedValueOnce(new Error('No disk'));
    await press('Take back fonts.example');
    await fixture.whenStable();
    expect(document.activeElement).toBe(field);
    expect(page.querySelector('[role=alert]')?.textContent).toContain('could not be taken back in full');
    await say({ allowed: [] });
    expect(page.querySelector('.preview-allowed')).toBeNull();
  });

  it.each([
    ['refused', 'This site does not let another product show its pages.', 'Open in the browser', 'outside'],
    ['failed', 'Nothing answers at this address. Is the product started?', 'Reload', 'reload'],
  ] as const)('says what is wrong: %s', async (status, words, name, act) => {
    const { bridge, page } = await show({ status });
    expect(page.textContent).toContain(words);
    const button = [...page.querySelectorAll<HTMLButtonElement>('.preview-acts button')].at(-1);
    expect(button?.textContent?.trim()).toBe(name);
    button?.click();
    expect(bridge.actOnPreview).toHaveBeenLastCalledWith('/work/clinic', act);
  });

  it('says how to begin, in French too', async () => {
    const { page, field } = await show({ status: 'empty', address: '' }, 'fr');
    expect(page.textContent).toContain('Écrivez l’adresse de votre produit');
    expect(field.value).toBe('');
  });
});
