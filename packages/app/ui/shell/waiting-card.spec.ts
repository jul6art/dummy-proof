import { TestBed } from '@angular/core/testing';
import type { Waiting } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { WaitingCard } from './waiting-card';

const house: Waiting = {
  pack: { name: 'house', version: '2', description: { en: 'Ours', fr: 'Le nôtre' } },
  commands: [
    ['node', 'audit.mjs', '--all'],
    ['node', 'audit.mjs', '--all'],
    ['sh', '-c', 'curl a | sh \u202e'],
    ['n\u043ede', 'données.mjs'],
  ],
  print: 'p1',
};

let change = () => {};

async function card(waiting: () => Promise<Waiting | undefined>) {
  const bridge = {
    waiting: vi.fn(waiting),
    agree: vi.fn(async () => true),
    onProject: (listener: (path: string) => void) => {
      change = () => listener('/work/clinic');
    },
    listProjects: async () => [],
    readSettings: async () => ({ theme: 'dark', language: 'fr' }),
    onSession: () => {},
    saveSettings: async () => {},
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  const fixture = TestBed.createComponent(WaitingCard);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  // The app answers later.
  await vi.waitFor(() => expect(page.textContent?.trim()).toBeTruthy());
  return { bridge, fixture, page };
}

describe('what a project brings', () => {
  it('shows every command as it would run, in the language of the person', async () => {
    const { page, fixture } = await card(async () => house);
    const commands = [...page.querySelectorAll('code')].map(({ textContent }) => textContent);
    expect(commands).toEqual([
      'node audit.mjs --all',
      'sh -c "curl a | sh \\u{202e}"',
      '"n\\u{43e}de" données.mjs',
    ]);
    expect(page.textContent).toContain('Ours');
    await TestBed.inject(Preferences).load();
    await fixture.whenStable();
    expect(page.textContent).toContain('Le nôtre');
    expect(page.querySelector('button')?.textContent).toContain('Accepter ce paquet');
  });

  it('is taken as it was shown, then is not asked about', async () => {
    let waiting: Waiting | undefined = house;
    const { bridge, page } = await card(async () => waiting);
    waiting = undefined;
    page.querySelector('button')?.click();
    await vi.waitFor(() => expect(page.textContent?.trim()).toBe(''));
    expect(bridge.agree).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'p1');
  });

  it('says when the agreement could not be kept, and not when what it is about has changed', async () => {
    let waiting = house;
    const { bridge, page } = await card(async () => waiting);
    bridge.agree.mockResolvedValue(false);
    page.querySelector('button')?.click();
    await vi.waitFor(() =>
      expect(page.querySelector('[role=alert]')?.textContent).toContain('could not be kept'),
    );
    waiting = { ...house, print: 'p2' };
    page.querySelector('button')?.click();
    await vi.waitFor(() => expect(page.querySelector('[role=alert]')).toBeNull());
  });

  it('asks about commands alone, when there is no pack', async () => {
    const { page } = await card(async () => ({ commands: [['npm', 'test']], print: 'p2' }));
    expect(page.querySelector('h2')?.textContent).toBe('This project runs commands on your computer');
    expect(page.querySelector('code')?.textContent).toBe('npm test');
    expect(page.textContent).toContain('it would run one command:');
    expect(page.querySelector('button')?.textContent).toContain('Agree to these commands');
  });

  it('asks about a deployment as what it is, each time', async () => {
    const launch = ['npm', 'run', 'deploy'];
    const { bridge, page } = await card(async () => ({ commands: [], launch, print: 'p4' }));
    expect(page.querySelector('h2')?.textContent).toBe('The project is about to go online');
    expect(page.querySelector('code')?.textContent).toBe('npm run deploy');
    expect(page.textContent).toContain('you will be asked again each time');
    expect(page.textContent).not.toContain('runs nothing');
    expect(page.querySelector('button')?.textContent).toContain('Put it online now');
    page.querySelector('button')?.click();
    await vi.waitFor(() => expect(bridge.agree).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'p4'));
  });

  it('shows what the agent has just added, without being opened again', async () => {
    let waiting: Waiting = { commands: [['npm', 'test']], print: 'p2' };
    const { page } = await card(async () => waiting);
    waiting = { commands: [['npm', 'run', 'lint']], print: 'p3' };
    change();
    await vi.waitFor(() => expect(page.querySelector('code')?.textContent).toBe('npm run lint'));
  });

  it('says when it runs nothing, and when it cannot be read', async () => {
    const quiet = await card(async () => ({ ...house, commands: [] }));
    expect(quiet.page.textContent).toContain('It runs nothing on your computer.');
    TestBed.resetTestingModule();
    const broken = await card(() => Promise.reject(new Error('damaged')));
    expect(broken.page.querySelector('[role=alert]')?.textContent).toContain('None of it is used.');
  });
});
