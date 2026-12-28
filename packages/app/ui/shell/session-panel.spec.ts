import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BRIDGE } from './preferences';
import { SessionPanel } from './session-panel';
import type { SessionState } from './session-terminal';
import { Terminals } from './terminals';
import { Workbench } from './workbench';

async function panel(state: SessionState, agent?: 'codex', isToApprove?: true) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const session = {
    state: signal(state),
    show: vi.fn(async () => {}),
    start: vi.fn(async () => {}),
    stop: vi.fn(),
    focus: vi.fn(),
    name: vi.fn(),
    fit: vi.fn(),
    leave: (_back: boolean) => {},
    find: vi.fn(() => ({ position: 2, count: 5 })),
    clear: vi.fn(),
    search: () => {},
    isWhole: signal(false),
    press: vi.fn(async (_keys: readonly string[]) => {}),
  };
  const approveHooks = vi.fn(async (_path: string) => {});
  TestBed.configureTestingModule({
    providers: [
      {
        provide: BRIDGE,
        useValue: {
          buttons: async () => ({ doing: 'reading' }),
          onProject: () => {},
          listProjects: async () => [
            {
              path: '/work/clinic',
              name: 'Clinic',
              ...(agent ? { agent } : {}),
              ...(isToApprove ? { isToApprove } : {}),
            },
          ],
          detectAgent: async () => ({ found: false }),
          messages: async () => [],
          approveHooks,
        },
      },
      { provide: Terminals, useValue: { of: () => session } },
    ],
  });
  const fixture = TestBed.createComponent(SessionPanel);
  fixture.componentRef.setInput('path', '/work/clinic');
  const back = vi.fn();
  fixture.componentInstance.back.subscribe(back);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  onTestFinished(() => page.remove());
  const buttons = () =>
    [...page.querySelectorAll('.session-foot button')].map((button) => button.textContent.trim());
  const press = async (name: string) => {
    [...page.querySelectorAll('button')].find((button) => button.textContent.trim() === name)?.click();
    await fixture.whenStable();
  };
  return { approveHooks, back, session, page, buttons, press, stable: () => fixture.whenStable() };
}

// The next file may run in the same page.
afterEach(() => vi.unstubAllGlobals());

describe('the panel of a session', () => {
  it('offers what each state allows, and nothing else', async () => {
    const { session, page, buttons, stable } = await panel('starting');
    const offers: Record<SessionState, [string, string[]]> = {
      starting: ['Starting the agent…', []],
      running: ['F6 leaves the terminal', ['Search']],
      ended: ['The agent has left.', ['Resume', 'New session', 'Search']],
      missing: ['Not found on this computer', ['Try again']],
      failed: ['The agent could not be started.', ['Try again']],
    };
    for (const [state, [text, names]] of Object.entries(offers)) {
      session.state.set(state as SessionState);
      await stable();
      expect(page.textContent, state).toContain(text);
      expect(buttons(), state).toEqual(names);
      expect(page.querySelector('dp-quick-bar') !== null, state).toBe(state === 'running');
    }
  });

  it('names the agent of the project that is not there, and says where to find it', async () => {
    const said = async (agent?: 'codex') => {
      const { page, stable } = await panel('missing', agent);
      await TestBed.inject(Workbench).refresh();
      await stable();
      const link = page.querySelector('.session-foot a')?.getAttribute('href');
      const words = page.querySelector('.session-foot [role=status]')?.textContent;
      TestBed.resetTestingModule();
      return [words, link];
    };
    expect(await said()).toEqual([
      'Claude Code · Not found on this computer',
      'https://code.claude.com/docs/en/setup',
    ]);
    expect(await said('codex')).toEqual([
      'Codex · Not found on this computer',
      'https://developers.openai.com/codex/cli/',
    ]);
  });

  it('says what is to approve in the agent before it is held, and has it start on the word of the person', async () => {
    const { approveHooks, page, press, session, stable } = await panel('running', 'codex', true);
    const card = () => page.querySelector('.session-hooks')?.textContent?.replace(/\s+/g, ' ');
    expect(card()).toBeUndefined();
    await TestBed.inject(Workbench).refresh();
    await stable();
    expect(card()).toContain('Codex asks you to approve the hooks first');
    expect(card()).toContain('type /hooks');
    await press('They are approved: start');
    expect(approveHooks).toHaveBeenCalledExactlyOnceWith('/work/clinic');
    // Nothing is approved in an agent that has left.
    session.state.set('ended');
    await stable();
    expect(card()).toBeUndefined();
  });

  it('starts the way each button says', async () => {
    const { session, press, stable } = await panel('ended');
    await press('Resume');
    await press('New session');
    session.state.set('failed');
    await stable();
    await press('Try again');
    expect(session.start.mock.calls).toEqual([['resume'], ['new'], ['open']]);
  });

  it('leaves the terminal for the first button, or for what is before it', async () => {
    const { back, session, page } = await panel('running');
    session.leave(true);
    expect(back).toHaveBeenCalledOnce();
    session.leave(false);
    expect(back).toHaveBeenCalledOnce();
    expect(document.activeElement?.textContent).toContain('OK');
    expect(page.contains(document.activeElement)).toBe(true);
  });

  it('searches with the keyboard, both ways, then goes back to the terminal', async () => {
    const { session, page, press, stable } = await panel('running');
    await press('Search');
    const field = page.querySelector('input') as HTMLInputElement;
    expect(document.activeElement).toBe(field);
    field.value = 'test';
    field.dispatchEvent(new Event('input'));
    await stable();
    expect(page.textContent).toContain('2 of 5');
    const key = (name: string, shiftKey = false) =>
      field.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey }));
    key('Enter');
    key('Enter', true);
    expect(session.find.mock.calls).toEqual([
      ['test', 'here'],
      ['test', 'next'],
      ['test', 'previous'],
    ]);
    session.focus.mockClear();
    key('Escape');
    await stable();
    expect(page.querySelector('input')).toBeNull();
    expect(session.clear).toHaveBeenCalled();
    expect(session.focus).toHaveBeenCalled();
  });

  it.each([
    [undefined, ['\x0f', '/'], 'Opens the search of Claude Code: Ctrl+O, /'],
    ['codex', ['\x1bOR'], 'Opens the search of Codex: F3'],
  ] as const)(
    'opens the search of the agent when it alone has the conversation: %s',
    async (agent, keys, title) => {
      const { session, page, press, stable } = await panel('running', agent);
      await TestBed.inject(Workbench).refresh();
      await stable();
      const button = () => page.querySelector('button.session-search');
      expect(button()?.getAttribute('title')).toBeNull();
      session.isWhole.set(true);
      await stable();
      expect(button()?.getAttribute('title')).toBe(title);
      session.focus.mockClear();
      await press('Search');
      // And by the keys that the terminal leaves for it.
      session.search();
      expect(session.press.mock.calls).toEqual([[keys], [keys]]);
      expect(session.focus).toHaveBeenCalled();
      expect(page.querySelector('input')).toBeNull();
      // It has left: what is here is searched again.
      session.isWhole.set(false);
      await press('Search');
      expect(page.querySelector('input')).not.toBeNull();
    },
  );
});
