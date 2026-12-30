import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BRIDGE } from './preferences';
import { SessionPanel } from './session-panel';
import type { SessionState } from './session-terminal';
import { Terminals } from './terminals';
import { Workbench } from './workbench';

async function panel(
  state: SessionState,
  agent?: 'codex',
  isToApprove?: true,
  ready: Promise<void> = Promise.resolve(),
) {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  const session = {
    state: signal(state),
    show: vi.fn(() => ready),
    start: vi.fn(() => ready),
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
    conversation: {
      isOpen: signal(false),
      keys: undefined as unknown,
      go: vi.fn(async (_step: string) => true),
    },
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
      running: ['F6 leaves the terminal', ['Previous message', 'Next message', 'Search']],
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

  it('leaves the keyboard where it is when something of the project changes', async () => {
    const { session, stable } = await panel('running');
    expect(session.focus).toHaveBeenCalledOnce();
    await TestBed.inject(Workbench).refresh();
    await stable();
    await TestBed.inject(Workbench).refresh();
    await stable();
    expect(session.conversation.keys).toMatchObject({ previous: expect.anything() });
    expect(session.focus).toHaveBeenCalledOnce();
  });

  it('does not take the keyboard from a person who has gone on to a field while the agent was starting', async () => {
    let arrive = () => {};
    const ready = new Promise<void>((done) => {
      arrive = done;
    });
    const { session, press, stable } = await panel('ended', undefined, undefined, ready);
    const field = document.createElement('input');
    document.body.append(field);
    onTestFinished(() => field.remove());
    await press('Resume');
    field.focus();
    arrive();
    await stable();
    await new Promise((done) => setTimeout(done));
    expect(session.focus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
    // Who stays there has it as soon as it is ready.
    field.blur();
    await press('Resume');
    await new Promise((done) => setTimeout(done));
    expect(session.focus).toHaveBeenCalledOnce();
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
    // It shows them by what they watch, and never by the name of the app.
    expect(card()).toContain('like PreToolUse or Stop');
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

  const why = (page: HTMLElement, step: string) =>
    page.querySelector(`#step-${step}`)?.firstChild?.textContent?.trim();
  const isOff = (page: HTMLElement, step: string) =>
    page.querySelector(`[aria-describedby="step-${step}"]`)?.getAttribute('aria-disabled') === 'true';
  const arrow = (target: EventTarget, code: string) => {
    const event = new KeyboardEvent('keydown', {
      code,
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('goes from a message of the person to another, by its buttons and by their keys', async () => {
    const { session, page, press, stable } = await panel('running');
    session.isWhole.set(true);
    await stable();
    expect(session.conversation.keys).toMatchObject({ previous: '{', next: '}' });
    expect(isOff(page, 'previous')).toBe(false);
    // Nothing comes after the last one.
    expect(isOff(page, 'next')).toBe(true);
    expect(why(page, 'next')).toContain('go to a previous one first');
    await press('Next message');
    expect(session.conversation.go).not.toHaveBeenCalled();
    session.focus.mockClear();
    await press('Previous message');
    expect(session.focus).toHaveBeenCalled();
    expect(page.textContent).toContain('F6 leaves the terminal');
    session.conversation.isOpen.set(true);
    await stable();
    expect(page.textContent).toContain('Escape goes back to what you were writing');
    await press('Next message');
    expect(arrow(window, 'ArrowUp')).toBe(true);
    expect(arrow(window, 'ArrowDown')).toBe(true);
    expect(session.conversation.go.mock.calls).toEqual([['previous'], ['next'], ['previous'], ['next']]);
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it('leaves these keys to a field of the page, and not to the one of the terminal', async () => {
    const { session, page, press, stable } = await panel('running');
    await press('Search');
    session.isWhole.set(true);
    await stable();
    expect(arrow(page.querySelector('input') as HTMLElement, 'ArrowUp')).toBe(false);
    expect(session.conversation.go).not.toHaveBeenCalled();
    const host = page.querySelector('.session-screen')?.appendChild(document.createElement('div'));
    host?.classList.add('terminal-host');
    const field = host?.appendChild(document.createElement('textarea')) as HTMLElement;
    expect(arrow(field, 'ArrowUp')).toBe(true);
    expect(session.conversation.go).toHaveBeenCalledOnce();
  });

  it('says when the agent did not open its conversation', async () => {
    const { session, page, press, stable } = await panel('running');
    session.isWhole.set(true);
    session.conversation.go.mockResolvedValueOnce(false);
    await stable();
    await press('Previous message');
    await stable();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain(
      'Claude Code did not open its conversation: Ctrl+O opens it. Nothing was written for you.',
    );
    await press('Previous message');
    await stable();
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });

  it.each([
    [undefined, 'In the Modern display only: it is in the settings, for the next session.'],
    ['codex', 'Not available with Codex.'],
  ] as const)('says why it cannot, line after line or with another agent: %s', async (agent, words) => {
    const { session, page, press, stable } = await panel('running', agent);
    await TestBed.inject(Workbench).refresh();
    session.isWhole.set(agent === 'codex');
    await stable();
    for (const step of ['previous', 'next']) {
      expect(isOff(page, step)).toBe(true);
      expect(why(page, step)).toBe(words);
    }
    await press('Previous message');
    arrow(window, 'ArrowUp');
    expect(session.conversation.go).not.toHaveBeenCalled();
  });
});
