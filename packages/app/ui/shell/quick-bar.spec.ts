import { TestBed } from '@angular/core/testing';
import type { Buttons } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { QuickBar } from './quick-bar';
import { isMac, rankOf } from './quick-keys';
import { Terminals } from './terminals';

async function show(now: Buttons, language = 'en') {
  let changed = (_path: string) => {};
  const bridge = {
    buttons: vi.fn(async () => now),
    pressInSession: vi.fn(async () => true),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      changed = listener;
    },
    readSettings: async () => ({ theme: 'dark', language }),
  };
  const session = { stop: vi.fn(), focus: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: BRIDGE, useValue: bridge },
      { provide: Terminals, useValue: { of: () => session } },
    ],
  });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(QuickBar);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  await fixture.whenStable();
  await vi.waitFor(() => expect(bridge.buttons).toHaveBeenCalled());
  await fixture.whenStable();
  const buttons = [...page.querySelectorAll('button')];
  const why = () =>
    buttons.map((one) => {
      const id = one.getAttribute('aria-describedby');
      expect(one.getAttribute('aria-disabled')).toBe(id ? 'true' : null);
      return id ? page.querySelector(`#${id}`)?.textContent : '';
    });
  const type = async (code: string, more: object = {}) => {
    const held = isMac ? { metaKey: true } : { ctrlKey: true, shiftKey: true };
    const event = new KeyboardEvent('keydown', { code, cancelable: true, ...held, ...more });
    window.dispatchEvent(event);
    await fixture.whenStable();
    return event.defaultPrevented;
  };
  /** The state of the project has changed. */
  const read = async () => {
    await fixture.whenStable();
    changed('/work/clinic');
    await fixture.whenStable();
  };
  return { bridge, buttons, fixture, page, read, session, type, why };
}

describe('the quick buttons', () => {
  it('are six, each with its keys, and type what they say', async () => {
    const { bridge, buttons, page, read, session, why } = await show({ doing: 'reading' });
    const names = buttons.map((one) => one.textContent?.trim().replace(/\s+/g, ' '));
    const keys = isMac ? '⌘' : 'Ctrl+Shift+';
    expect(names).toEqual([
      `OK ${keys}1`,
      `Continue ${keys}2`,
      `Commit ${keys}3`,
      `Push ${keys}4`,
      `Stop ${keys}5`,
      `Stuck? ${keys}6`,
    ]);
    expect(page.querySelector('h2')?.textContent).toBe('Quick buttons');
    expect(why()).toEqual(['', '', '', '', expect.stringContaining('there is nothing to stop'), '']);
    for (const one of buttons) {
      one.click();
      await read();
    }
    const sent = ['ok', 'continue', 'commit', 'push', 'stuck'].map((id) => ['/work/clinic', id]);
    expect(bridge.pressInSession.mock.calls).toEqual(sent);
    expect(session.stop).not.toHaveBeenCalled();
    // Back to the terminal, where it is typed.
    expect(session.focus).toHaveBeenCalledTimes(5);
  });

  it('send one message, however fast they are pressed', async () => {
    const { bridge, buttons, fixture, why } = await show({ doing: 'reading' });
    buttons[0]?.click();
    buttons[1]?.click();
    await fixture.whenStable();
    // Before the plugin of the agent has written that it works.
    expect(why()[0]).toContain('The agent is working');
    buttons[0]?.click();
    expect(bridge.pressInSession.mock.calls).toEqual([['/work/clinic', 'ok']]);
  });

  it('say why they do nothing, and do nothing', async () => {
    for (const [now, first, push, stops] of [
      [{ doing: 'working' }, 'The agent is working', 'The agent is working', true],
      [{ doing: 'asking' }, 'asks for a permission', 'asks for a permission', true],
      [{ doing: 'unknown' }, 'has not said yet', 'has not said yet', true],
      [{ doing: 'reading', noPush: 'no-remote' }, '', 'no remote repository', false],
      [{ doing: 'reading', noPush: 'never' }, '', 'never pushed', false],
    ] as const) {
      const { bridge, buttons, session, why } = await show(now);
      const seen = why();
      for (const one of seen.slice(0, 3)) expect(one).toContain(first);
      expect(seen[3]).toContain(push);
      buttons[3]?.click();
      if (first) buttons[0]?.click();
      expect(bridge.pressInSession).not.toHaveBeenCalled();
      buttons[4]?.click();
      expect(session.stop).toHaveBeenCalledTimes(stops ? 1 : 0);
      TestBed.resetTestingModule();
    }
  });

  it('are pressed with their keys, once', async () => {
    const { bridge, read, session, type } = await show({ doing: 'reading' });
    for (const digit of [1, 2, 3, 4, 5, 6]) {
      expect(await type(`Digit${digit}`)).toBe(true);
      await read();
    }
    expect(bridge.pressInSession.mock.calls.map((call) => Reflect.get(call, 1))).toEqual([
      'ok',
      'continue',
      'commit',
      'push',
      'stuck',
    ]);
    expect(session.stop).not.toHaveBeenCalled();
    expect(await type('Digit1', { repeat: true })).toBe(true);
    for (const [code, more] of [
      ['Digit7', {}],
      ['KeyA', {}],
      ['Digit1', { altKey: true }],
      ['Digit1', { metaKey: false, ctrlKey: false }],
    ] as const) {
      expect(await type(code, more)).toBe(false);
    }
    expect(bridge.pressInSession).toHaveBeenCalledTimes(5);
  });

  it('have keys of their own on each system', () => {
    const event = (held: object) => new KeyboardEvent('keydown', { code: 'Digit3', ...held });
    expect(rankOf(event({ metaKey: true }), true)).toBe(3);
    expect(rankOf(event({ metaKey: true }), false)).toBeUndefined();
    expect(rankOf(event({ ctrlKey: true, shiftKey: true }), false)).toBe(3);
    expect(rankOf(event({ ctrlKey: true, shiftKey: true }), true)).toBeUndefined();
    // Alone with Ctrl, a digit belongs to the agent.
    expect(rankOf(event({ ctrlKey: true }), false)).toBeUndefined();
  });

  it('have one more beside them, for a rule, once there is a file to write it in', async () => {
    const { fixture, page } = await show({ doing: 'working' });
    const names = () => [...page.querySelectorAll('button')].map((one) => one.textContent?.trim());
    expect(names()).not.toContain('Remember this');
    const remember = vi.fn();
    fixture.componentInstance.remember.subscribe(remember);
    fixture.componentRef.setInput('canRemember', true);
    await fixture.whenStable();
    expect(names().at(-1)).toBe('Remember this');
    // The agent works: it is told when its turn ends.
    [...page.querySelectorAll('button')].at(-1)?.click();
    expect(remember).toHaveBeenCalledOnce();
  });

  it('say when nothing was sent, in the language of the screen', async () => {
    const { bridge, buttons, fixture, page } = await show({ doing: 'reading' }, 'fr');
    expect(buttons[2]?.textContent).toContain('Commiter');
    bridge.pressInSession.mockResolvedValue(false);
    buttons[0]?.click();
    await fixture.whenStable();
    expect(page.querySelector('[role=alert]')?.textContent).toContain("Rien n'a été envoyé");
  });

  it('write to the agent of each other project, by its name', async () => {
    const stock = { path: '/work/stock', name: 'stock' };
    const { buttons, fixture, page, why } = await show({ doing: 'working', others: [stock] });
    const write = vi.fn();
    fixture.componentInstance.write.subscribe(write);
    const last = buttons.at(-1);
    expect(last?.textContent?.trim()).toBe('Message “stock”');
    // The person can write while the agent works.
    expect(why().at(-1)).toBe('');
    last?.click();
    expect(write).toHaveBeenCalledExactlyOnceWith(stock);
    expect(page.querySelectorAll('.quick-other')).toHaveLength(1);
  });
});
