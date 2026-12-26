import { TestBed } from '@angular/core/testing';
import type { Outcome, Reading } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { Readings } from './readings';

const model: Reading = { path: '../<b>model</b>', as: 'model', state: 'open' };

async function show(readings: Reading[], inputs: object = {}, more: object = {}) {
  let now = readings;
  let tell = (_path: string) => {};
  const kept = async (): Promise<Outcome | undefined> => 'kept';
  const bridge = {
    readings: vi.fn(async (_path: string) => now),
    chooseReading: vi.fn(kept),
    closeReading: vi.fn(kept),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(Readings);
  const opened = vi.fn();
  fixture.componentInstance.opened.subscribe(opened);
  for (const [name, value] of Object.entries({ path: '/work/clinic', ...inputs }))
    fixture.componentRef.setInput(name, value);
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const buttons = () =>
    [...page.querySelectorAll('button')].map((one) => one.ariaLabel || one.textContent?.trim());
  const press = async (name: string) => {
    const found = [...page.querySelectorAll('button')].find(
      (one) => (one.ariaLabel || one.textContent?.trim()) === name,
    );
    if (!found) throw new Error(`No button: ${name}`);
    found.click();
    await settle();
  };
  const change = async (readings: Reading[]) => {
    now = readings;
    tell('/work/clinic');
    await settle();
  };
  const go = async (path: string) => {
    fixture.componentRef.setInput('path', path);
    await settle();
  };
  return { bridge, buttons, change, go, opened, page, press };
}

afterEach(() => document.body.replaceChildren());

describe('what the agent reads out of the project, on screen', () => {
  it('names each folder as a text, what it is for, and why one is closed', async () => {
    const { opened, page } = await show([
      model,
      { path: '../rules.md', as: 'rules', state: 'waits' },
      { path: '../gone', as: 'model', state: 'gone' },
    ]);
    expect(page.querySelector('b')).toBeNull();
    const lines = [...page.querySelectorAll('li')].map((one) => one.textContent);
    expect(lines[0]).toContain('../<b>model</b>');
    expect(lines[0]).toContain('Model project');
    expect(lines[0]).not.toContain('closed');
    expect(lines[1]).toContain('It stays closed until you choose it yourself.');
    expect(lines[2]).toContain('There is nothing there any more.');
    expect(opened).toHaveBeenLastCalledWith(true);
  });

  it('opens what the person chooses in the picker, and closes what they say', async () => {
    const { bridge, buttons, change, opened, press } = await show([]);
    expect(opened).toHaveBeenLastCalledWith(false);
    expect(buttons()).toEqual([
      'Choose a model project',
      'Choose a folder of rules',
      'Choose a file of rules',
    ]);
    await press('Choose a model project');
    await press('Choose a folder of rules');
    await press('Choose a file of rules');
    expect(bridge.chooseReading.mock.calls).toEqual([
      ['/work/clinic', 'model', 'folder'],
      ['/work/clinic', 'rules', 'folder'],
      ['/work/clinic', 'rules', 'file'],
    ]);
    await change([model]);
    expect(opened).toHaveBeenLastCalledWith(true);
    await press('Close ../<b>model</b> to the agent');
    expect(bridge.closeReading).toHaveBeenCalledExactlyOnceWith('/work/clinic', '../<b>model</b>');
  });

  it('offers only what the person said they have', async () => {
    expect((await show([], { only: 'rules' })).buttons()).toEqual([
      'Choose a folder of rules',
      'Choose a file of rules',
    ]);
  });

  it.each([
    ['exists', 'This is in the project: the agent reads it already.'],
    ['secret', 'This is a file that keeps keys. It stays closed.'],
    [
      'outside',
      'This holds all your files, or what your programs keep for themselves. Choose the folder of a project, or one document.',
    ],
    [undefined, undefined],
  ] as const)('says why nothing was opened: %s', async (outcome, words) => {
    const { go, page, press } = await show([], {}, { chooseReading: async () => outcome });
    await press('Choose a model project');
    expect(page.querySelector('[role="alert"]')?.textContent?.trim()).toBe(words);
    // It was for that project.
    await go('/work/other');
    expect(page.querySelector('[role="alert"]')).toBeNull();
  });
});
