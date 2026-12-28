import { TestBed } from '@angular/core/testing';
import type { Log, Logs } from '../../electron/api';
import { LogsPage } from './logs-page';
import { BRIDGE, Preferences } from './preferences';

/** The time that it is in all of these: a slow computer would say one second more. */
const now = Date.now();
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
const box = (id: string, en: string, fr: string) => ({
  id,
  label: { en, fr },
  status: 'empty' as const,
  expects: { type: 'command' as const, command: ['npm', 'test'], prints: 'ok' },
});
const tests: Log = {
  id: 'proof:batch day/tests',
  kind: 'proof',
  state: 'running',
  at: ago(75),
  place: { batch: 'day' },
  box: box('tests', 'The <b>tests</b>', 'Les <b>tests</b>'),
};
const quality: Log = {
  id: 'agent:a-1',
  kind: 'agent',
  state: 'over',
  at: ago(200),
  ended: ago(100),
  name: 'dummy-proof:quality',
};
const server: Log = {
  id: 'program:t-1',
  kind: 'program',
  state: 'running',
  at: ago(30),
  name: 'The site',
  command: 'npm run dev',
};

async function show(first: Logs | undefined, language: 'en' | 'fr' = 'en') {
  vi.useFakeTimers({ now, toFake: ['setInterval', 'clearInterval', 'Date'] });
  const bridge = {
    logs: vi.fn(async (_path: string, _open?: string): Promise<Logs | undefined> => first),
    readSettings: async () => ({ theme: 'dark', language }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(LogsPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const later = async () => {
    vi.advanceTimersByTime(1_000);
    vi.setSystemTime(now);
    await settle();
  };
  const press = async (name: string) => {
    const found = [...page.querySelectorAll('button')].find((one) => one.textContent?.includes(name));
    if (!found) throw new Error(`No button: ${name}`);
    found.click();
    await settle();
  };
  const rows = () =>
    [...page.querySelectorAll('.log-one')].map((one) => [
      one.querySelector('.box-mark')?.className.replace(/^.*box-mark-/, ''),
      one.querySelector('strong')?.textContent,
      one.querySelector('.box-proof')?.textContent,
    ]);
  const text = (selector: string) => page.querySelector(selector)?.textContent;
  return { bridge, fixture, later, page, press, rows, text };
}

afterEach(() => vi.useRealTimers());

describe('the logs', () => {
  it('are a list, and what the first one prints as it prints it', async () => {
    const all = [tests, quality, server];
    const { bridge, later, page, press, rows, text } = await show({ all, text: 'one\n' });
    expect(rows()).toEqual([
      ['current', 'The <b>tests</b>', 'running for 1 min 15 s'],
      ['ok', 'Quality agent', 'finished in 1 min 40 s'],
      ['ok', 'The site', 'running'],
    ]);
    expect(text('.log h3')).toBe('The <b>tests</b> · batch day');
    expect(text('.log-text')).toBe('one\n');
    expect(bridge.logs).toHaveBeenLastCalledWith('/work/clinic', tests.id);
    // The colours of a terminal are orders for it: here, they are read.
    bridge.logs.mockResolvedValue({ all, text: 'one\n\u001b[31mtwo\u001b[0m <script>x</script>\n' });
    await later();
    expect(text('.log-text')).toBe('one\n␛[31mtwo␛[0m <script>x</script>\n');
    expect(page.querySelector('.log script, .log-one b')).toBeNull();

    // Another one: never with the words of the one before.
    let answer = (_: Logs) => {};
    bridge.logs.mockImplementation(() => new Promise((done) => (answer = done)));
    await press('Quality agent');
    expect(page.querySelector('.log-text')).toBeNull();
    answer({ all, text: '7 points, 1 finding' });
    await vi.waitFor(() => expect(text('.log-text')).toBe('7 points, 1 finding'));
    expect(bridge.logs).toHaveBeenLastCalledWith('/work/clinic', quality.id);
    expect(page.querySelector('[aria-current=true] strong')?.textContent).toBe('Quality agent');
    expect(text('.log')).toMatch(/Began: .*Ended: .*, after 1 min 40 s/);
    // Its steps and its last words, or all that it said when its file could be read.
    expect(text('.log-hint')).toContain('does not know how to read');
    const whole = [tests, { ...quality, isWhole: true as const }, server];
    bridge.logs.mockResolvedValue({ all: whole, text: 'All of it' });
    await later();
    expect(text('.log-hint')).toBeUndefined();
  });

  it('say what nobody here can read', async () => {
    const lost: Log = { ...quality, state: 'lost' };
    delete lost.ended;
    const own: Log = { ...lost, id: 'agent:a-2', state: 'running', name: '<i>mine</i>' };
    const { press, rows, text } = await show({ all: [own, lost, server] }, 'fr');
    expect(rows()).toEqual([
      ['current', '<i>mine</i>', 'au travail depuis 3 min 20 s'],
      ['waived', 'Agent qualité', 'parti sans un dernier mot'],
      ['ok', 'The site', 'en cours'],
    ]);
    expect(text('.log-hint')).toContain('au moment où il le demande');
    expect(text('.log')).toContain('Il ne s’est encore servi d’aucun outil.');
    await press('Agent qualité');
    expect(text('.log-hint')).toBeUndefined();
    await press('The site');
    expect(text('.log-command')).toBe('npm run dev');
    expect(text('.log-hint')).toContain('pas ce qui s’y affiche');
  });

  it('say that nothing ran, that nothing was printed yet, or that they cannot be read', async () => {
    const none = await show({ all: [] });
    expect(none.text('.logs-list')).toContain('Nothing has run yet.');
    none.bridge.logs.mockResolvedValue({ all: [tests], text: '' });
    await none.later();
    // The words are asked for the one that is there now.
    await none.later();
    expect(none.text('.log')).toContain('It has printed nothing yet.');
    none.bridge.logs.mockRejectedValue(new Error('damaged'));
    await none.later();
    expect(none.page.querySelector('[role=alert]')?.textContent).toContain('cannot be read');
    // What was there stays, and it is asked again.
    expect(none.rows().length).toBe(1);
    none.bridge.logs.mockResolvedValue({ all: [tests] });
    await none.later();
    expect(none.page.querySelector('[role=alert]')).toBeNull();
  });

  it('are asked for while they are on screen, one time after the other', async () => {
    const { bridge, fixture, later } = await show({ all: [tests], text: '' });
    const count = () => bridge.logs.mock.calls.length;
    let before = count();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await later();
    expect(count()).toBe(before);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    bridge.logs.mockReturnValue(new Promise(() => {}));
    await later();
    await later();
    expect(count()).toBe(before + 1);
    before = count();
    fixture.destroy();
    vi.advanceTimersByTime(5_000);
    expect(count()).toBe(before);
    vi.restoreAllMocks();
  });
});
