import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Agent, Asked, Bridge, DemoSeen, Project, Settings } from '../../electron/api';
import { BRIDGE, Preferences } from '../shell/preferences';
import { Terminals } from '../shell/terminals';
import { Root } from './root';

const clinic: Project = { path: '/work/clinic', name: 'Clinic', progress: { stage: 4 } };
const gone: Project = { path: '/work/gone', name: 'Gone' };

const alerts = {
  sounds: true,
  volume: 60,
  events: { done: true, turn: true, waits: true, blocked: true },
  notices: true,
};

const session = {
  state: signal('running'),
  show: async () => {},
  focus: () => {},
  name: () => {},
  fit: () => {},
  isWhole: signal(false),
  conversation: { isOpen: signal(false), keys: undefined, go: async () => true },
};

async function open(
  settings: Settings,
  saveSettings = vi.fn().mockResolvedValue(undefined),
  bridge: Partial<Bridge> = {},
) {
  // jsdom has no media queries: a system in its light theme.
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  TestBed.configureTestingModule({
    providers: [
      // The terminal has its own tests.
      { provide: Terminals, useValue: { of: () => session } },
      {
        provide: BRIDGE,
        useValue: {
          readSettings: async () => settings,
          saveSettings,
          readAlerts: async () => alerts,
          onGauges: () => {},
          gauges: async () => ({ stages: {} }),
          models: async () => ({ session: {}, stages: {}, roles: {}, work: 'sub-agents', isFree: false }),
          saveAlerts: async () => {},
          onSignal: () => {},
          onShow: () => {},
          version: async () => '1.2.3',
          gates: async () => [],
          waiting: async () => undefined,
          strangers: async () => undefined,
          onProject: () => {},
          onPreview: () => {},
          preview: async () => undefined,
          reports: async () => [],
          demo: async () => undefined,
          logs: async () => undefined,
          files: async () => undefined,
          filesChanged: async () => 0,
          messages: async () => [],
          away: async () => ({ channels: [], sample: '' }),
          where: async () => undefined,
          asked: async () => ({
            waiting: [],
            isHeld: false,
            toSign: [],
            toChoose: 0,
            toAccept: 0,
            toChange: 0,
          }),
          buttons: async () => ({ doing: 'reading' }),
          connections: async () => ({ hooks: false, server: false }),
          readings: async () => [],
          smallBatches: async () => [],
          listProjects: async () => [],
          detectAgent: async () => ({ found: false }),
          ...bridge,
        },
      },
    ],
  });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(Root);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  const press = async (name: string) => {
    const button = [...page.querySelectorAll('button')].find((b) =>
      (b.getAttribute('aria-label') ?? b.textContent.trim()).startsWith(name),
    );
    if (!button) throw new Error(`no button: ${name}`);
    // As a real click does.
    button.focus();
    button.click();
    await fixture.whenStable();
  };
  return { page, press, saveSettings };
}

// The next file may run in the same page.
afterEach(() => vi.unstubAllGlobals());

describe('the shell', () => {
  it('speaks the language of the settings and changes it in place', async () => {
    const { page, press, saveSettings } = await open({ theme: 'dark', language: 'en', display: 'modern' });
    expect(page.querySelector('h1')?.textContent).toBe('What are we building today?');
    await press('FR · Passer en français');
    expect(page.querySelector('h1')?.textContent).toBe("Que construisons-nous aujourd'hui ?");
    expect(document.documentElement.lang).toBe('fr');
    expect(saveSettings).toHaveBeenCalledWith({ theme: 'dark', language: 'fr', display: 'modern' });
    await press('EN · Switch to English');
    expect(page.querySelector('h1')?.textContent).toBe('What are we building today?');
  });

  it('leaves the theme of the system for the opposite one', async () => {
    const { press, saveSettings } = await open({ theme: 'system', language: 'en', display: 'modern' });
    await press('Change the theme');
    expect(saveSettings).toHaveBeenLastCalledWith({ theme: 'dark', language: 'en', display: 'modern' });
    await press('Change the theme');
    expect(saveSettings).toHaveBeenLastCalledWith({ theme: 'light', language: 'en', display: 'modern' });
  });

  it('goes back to the previous choice when it cannot be saved', async () => {
    const { page, press } = await open(
      { theme: 'dark', language: 'en', display: 'modern' },
      vi.fn().mockRejectedValue(new Error('disk full')),
    );
    await press('FR · Passer en français');
    expect(page.querySelector('h1')?.textContent).toBe('What are we building today?');
  });

  it('signs the same way in both languages', async () => {
    const { page, press } = await open({ theme: 'dark', language: 'en', display: 'modern' });
    const signature = () => page.querySelector('footer a')?.outerHTML;
    const english = signature();
    expect(english).toContain('https://devinthehood.com');
    await press('FR · Passer en français');
    expect(signature()).toBe(english);
  });
});

describe('the projects', () => {
  const settings: Settings = { theme: 'dark', language: 'en', display: 'modern' };
  const listProjects = async () => [clinic, gone];

  it('look for the agent once at a time, and again when they come back without one', async () => {
    let found: (agent: Agent) => void = () => {};
    const detectAgent = vi.fn(() => new Promise<Agent>((done) => (found = done)));
    await open({ theme: 'dark', language: 'en', display: 'modern' }, undefined, { detectAgent });
    // They come back to the window before the answer.
    dispatchEvent(new Event('focus'));
    dispatchEvent(new Event('focus'));
    expect(detectAgent).toHaveBeenCalledTimes(1);
    for (const isThere of [false, true]) {
      found({ found: isThere });
      await new Promise((done) => setTimeout(done));
      dispatchEvent(new Event('focus'));
    }
    // It was missing, then it was there.
    expect(detectAgent).toHaveBeenCalledTimes(2);
  });

  it('leave the focus where the person put it when the launch screen comes back', async () => {
    const { page, press } = await open(settings, undefined, {
      listProjects,
      openProject: async () => clinic,
    });
    document.body.append(page);
    await press('Clinic');
    const search = page.querySelector<HTMLInputElement>('input[type=search]');
    [...page.querySelectorAll('button')].find((b) => b.textContent.includes('New project'))?.click();
    search?.focus();
    await vi.waitFor(() => expect(page.querySelector('textarea')).not.toBeNull());
    await TestBed.inject(ApplicationRef).whenStable();
    expect(document.activeElement).toBe(search);
    await press('Clinic');
    await press('New project');
    expect(document.activeElement).toBe(page.querySelector('textarea'));
    page.remove();
  });

  it('send the target into the wall for who knows the keys, and take nothing from who writes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    const { page } = await open(settings, undefined, { listProjects });
    document.body.append(page);
    onTestFinished(() => page.remove());
    await vi.waitFor(() => expect(page.querySelector('textarea')).not.toBeNull());
    const settle = () => TestBed.inject(ApplicationRef).whenStable();
    const field = page.querySelector('textarea') as HTMLTextAreaElement;
    const text = (value: string) => {
      field.value = value;
      field.dispatchEvent(new Event('input'));
    };
    const arrows = ['Up', 'Up', 'Up', 'Down', 'Down', 'Left', 'Right', 'Left', 'Right'].map(
      (one) => `Arrow${one}`,
    );
    /** As a keyboard does: what is not taken is written. */
    const press = async (...keys: string[]) => {
      for (const key of keys) {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        if (field.dispatchEvent(event) && key.length === 1) text(field.value + key);
        await settle();
      }
    };
    const said = () => page.querySelector('.launch-head [role=status]')?.textContent;
    const promise = () => page.querySelector('.launch-head p')?.textContent;
    expect(said()).toBe('');

    // The browser sends one without a key, when it fills a field by itself.
    const failed = vi.spyOn(console, 'error').mockImplementation(() => {});
    field.dispatchEvent(new Event('keydown', { bubbles: true }));
    expect(failed).not.toHaveBeenCalled();
    failed.mockRestore();
    await press(...arrows, 'b', 'a');
    expect(page.querySelector('.launch-wall')).not.toBeNull();
    expect(page.querySelector('.mark-crash')).not.toBeNull();
    expect(said()).toContain('Nobody was hurt');
    // The two letters are not an idea.
    expect(field.value).toBe('');
    vi.advanceTimersByTime(1_600);
    await settle();
    expect(page.querySelector('.launch-wall, .mark-crash')).toBeNull();
    expect(said()).toBe('');

    // Whoever writes has each of their letters, and nothing moves.
    await press(...arrows, 'b', 'o', 'a', 't');
    expect(field.value).toBe('boat');
    await press(...arrows, 'b', 'a');
    expect(field.value).toBe('boatba');
    expect(page.querySelector('.launch-wall')).toBeNull();

    // Fewer things that move: a sentence says it, in the place of the promise.
    text('');
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce') }));
    const before = promise();
    await press(...arrows, 'B', 'A');
    expect(page.querySelector('.launch-wall, .mark-crash')).toBeNull();
    expect(promise()).toContain('The target went into the wall.');
    vi.advanceTimersByTime(5_100);
    await settle();
    expect(promise()).toBe(before);
  });

  it('say on the tab of the agent that it waits, to somebody who looks at another one', async () => {
    const question = { text: 'Which name?', options: ['A', 'B'], recommended: 'A', why: 'Shorter' };
    const waiting = [{ id: 'q1', question }];
    const none: Asked = { waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 };
    let asked: Asked = { ...none, waiting };
    const { page, press } = await open(settings, undefined, {
      listProjects,
      openProject: async () => clinic,
      asked: async () => asked,
      checklist: async () => undefined,
    });
    const tabs = () => [...page.querySelectorAll('[role=tab]')].map((tab) => tab.textContent.trim());
    await press('Clinic');
    // There, the banner says it, and what it is.
    expect(tabs()).toEqual(['Session', 'Stages', 'Preview', 'Files', 'Workarounds']);
    await press('Stages');
    expect(tabs()[0]).toMatch(/^Session\s+waiting for you$/);
    await press('Session');
    expect(tabs()[0]).toBe('Session');
    // A command to agree to is beside the agent, and it stops everything: the banner says it, and leads there.
    asked = { ...none, isToAgree: true };
    await press('New project');
    await press('Clinic');
    expect(page.querySelector('dp-waiting-banner')?.textContent).toContain('Waiting for you: your agreement');
    await press('Stages');
    expect(tabs()[0]).toMatch(/waiting for you$/);
    // Where nobody is waited for, a question stops nothing.
    asked = { ...none, waiting, goesAlone: true };
    await press('New project');
    await press('Clinic');
    expect(page.querySelector('dp-waiting-banner')?.textContent).toContain(
      'nothing waits for it: Which name?',
    );
    await press('Stages');
    expect(tabs()[0]).toBe('Session');
  });

  it('leads to the tab that is pressed, whatever page is over it', async () => {
    const asked = {
      waiting: [],
      isHeld: false,
      toSign: [],
      toChoose: 0,
      toAccept: 0,
      toChange: 0,
      goesAlone: true,
    };
    const { page, press } = await open(settings, undefined, {
      listProjects,
      openProject: async () => clinic,
      asked: async () => asked as Asked,
      checklist: async () => undefined,
      without: async () => ({ waits: false, all: [], unsigned: [] }),
    });
    const has = (selector: string) => page.querySelector(selector) !== null;
    await press('Clinic');
    await press('Change the pace');
    expect(has('dp-without-page')).toBe(true);
    await press('Stages');
    expect([has('dp-without-page'), has('dp-stages-panel')]).toEqual([false, true]);
    await press('Session');
    expect(has('dp-without-page')).toBe(false);
    await press('Change the pace');
    await press('Session');
    expect(has('dp-without-page')).toBe(false);
  });

  it('has a tab for its addresses once one of them answers, and leaves the person there when it stops', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const all: DemoSeen = {
      isUp: false,
      addresses: [{ name: 'The site', address: 'http://localhost:3000/' }],
      accounts: [],
      canSignIn: false,
    };
    let seen: DemoSeen | undefined;
    const demo = vi.fn(async (_path: string) => seen);
    const { page, press } = await open(settings, undefined, {
      listProjects,
      openProject: async (path) => ({ ...clinic, path }),
      asked: async () => ({ waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 }),
      demo,
    });
    const tabs = () => [...page.querySelectorAll('[role=tab]')].map((tab) => tab.textContent.trim());
    const later = async () => {
      vi.advanceTimersByTime(5_000);
      await new Promise((done) => setTimeout(done));
      await TestBed.inject(ApplicationRef).whenStable();
    };
    try {
      await press('Clinic');
      seen = all;
      await later();
      expect(tabs()).not.toContain('Addresses');
      seen = { ...all, isUp: true };
      await later();
      expect(tabs()).toContain('Addresses');
      await press('Addresses');
      expect(page.querySelector('dp-demo-page')?.textContent).toContain('http://localhost:3000/');
      seen = all;
      await later();
      expect(tabs()).toContain('Addresses');
      expect(page.querySelector('dp-demo-page')?.textContent).toContain('Nothing answers');
      // The file is gone: back to the agent.
      seen = undefined;
      await later();
      expect(page.querySelector('dp-demo-page')).toBeNull();
      expect(page.querySelector('[role=tab][aria-selected=true]')?.textContent).toContain('Session');
      // Nobody looks at it any more.
      await press('New project');
      const { length } = demo.mock.calls;
      await later();
      expect(demo.mock.calls).toHaveLength(length);
    } finally {
      vi.useRealTimers();
    }
  });

  it('has a way to the page of the product from each tab, as long as there is one', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const address = 'http://dummy.localhost/';
    const up: DemoSeen = {
      isUp: true,
      addresses: [{ name: 'dummy', address }],
      accounts: [],
      canSignIn: false,
    };
    let seen: DemoSeen | undefined = up;
    const openPreview = vi.fn(async () => true);
    const { page, press } = await open({ ...settings, language: 'fr' }, undefined, {
      listProjects,
      openProject: async (path) => ({ ...clinic, path }),
      asked: async () => ({ waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 }),
      demo: async () => seen,
      checklist: async () => undefined,
      openPreview,
    });
    const link = () => page.querySelector<HTMLElement>(`.project-line button[title="${address}"]`);
    const later = async () => {
      vi.advanceTimersByTime(5_000);
      await new Promise((done) => setTimeout(done));
      await TestBed.inject(ApplicationRef).whenStable();
    };
    try {
      await press('Clinic');
      await later();
      // Something listens there, and has no page yet.
      expect(link()).toBeNull();
      seen = { ...up, page: address };
      await later();
      expect(link()?.textContent?.trim()).toBe('Voir en local');
      await press('Étapes');
      await press('Voir en local');
      expect(openPreview).toHaveBeenCalledExactlyOnceWith(clinic.path, address);
      expect(page.querySelector('[role=tab][aria-selected=true]')?.textContent).toContain('Aperçu');
      seen = up;
      await later();
      expect(link()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('say when one cannot be forgotten or opened, on the page the person is on', async () => {
    const refuse = async () => {
      throw new Error('disk full');
    };
    const { page, press } = await open(settings, undefined, {
      listProjects,
      openProject: refuse,
      forgetProject: refuse,
    });
    const alert = () => page.querySelector('[role=alert]')?.textContent.trim();
    expect(alert()).toBeUndefined();
    await press('Remove Gone from the list');
    expect(alert()).toBe('This project could not be removed from the list.');
    expect(page.textContent).toContain('Gone');
    await press('Clinic');
    expect(alert()).toBe('This folder could not be opened.');
    await press('New project');
    expect(alert()).toBeUndefined();
  });

  it('say when the brief is not a text, and start nothing', async () => {
    const openProject = vi.fn(async () => clinic);
    const beginProject = vi.fn(async () => 'not-text' as const);
    const { page, press } = await open(settings, undefined, {
      listProjects,
      beginProject,
      openProject,
      chooseFolder: async () => ({ path: '/work/new', holds: 'nothing' }),
      chooseBrief: async () => '/work/brief.pdf',
    });
    await press('Attach a brief');
    await press('Use my house rules');
    await vi.waitFor(() =>
      expect(page.querySelector('[role=alert]')?.textContent).toContain('This brief is neither a text'),
    );
    expect(beginProject).toHaveBeenCalledWith('/work/new', '', '/work/brief.pdf', 'rules', undefined);
    expect(openProject).not.toHaveBeenCalled();
  });

  it('start once, for a key that is pressed twice', async () => {
    let made = (_: 'kept') => {};
    const beginProject = vi
      .fn<Bridge['beginProject']>()
      .mockReturnValueOnce(new Promise((resolve) => (made = resolve)))
      .mockRejectedValue(new Error('There is a project here already'));
    const chooseFolder = vi.fn(async () => ({ path: '/work/new', holds: 'nothing' as const }));
    const openProject = vi.fn(async () => clinic);
    const { page } = await open(settings, undefined, {
      listProjects,
      beginProject,
      chooseFolder,
      openProject,
    });
    const field = page.querySelector('textarea');
    if (!field) throw new Error('No field');
    field.value = 'Patients book a slot';
    field.dispatchEvent(new Event('input'));
    const enter = () =>
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    enter();
    enter();
    await vi.waitFor(() => expect(beginProject).toHaveBeenCalled());
    enter();
    made('kept');
    await vi.waitFor(() => expect(openProject).toHaveBeenCalled());
    expect(chooseFolder).toHaveBeenCalledOnce();
    expect(beginProject).toHaveBeenCalledOnce();
    expect(page.querySelector('[role=alert]')).toBeNull();
  });

  it('open the one of the folder that is chosen, and say when it is a copy without its state', async () => {
    const openProject = vi.fn(async () => clinic);
    const beginProject = vi.fn(async () => 'kept' as const);
    let holds: 'copy' | 'project' = 'copy';
    const { page, press } = await open(settings, undefined, {
      listProjects,
      beginProject,
      openProject,
      chooseFolder: async () => ({ path: '/work/clone', holds }),
    });
    await press('Use my house rules');
    const alert = () => page.querySelector('[role=alert]')?.textContent;
    await vi.waitFor(() => expect(alert()).toContain('“clone” was led by Dummy-Proof on another computer'));
    // They had not decided to start it again.
    expect(beginProject).not.toHaveBeenCalled();
    await press('Use my house rules');
    await vi.waitFor(() => expect(beginProject).toHaveBeenCalledOnce());
    await press('New project');
    holds = 'project';
    openProject.mockClear();
    // Its button has the name of the folder that is chosen.
    await press('clone');
    await vi.waitFor(() => expect(openProject).toHaveBeenCalledExactlyOnceWith('/work/clone'));
    expect(beginProject).toHaveBeenCalledOnce();
  });

  it('ask whether a project that has code is taken on, and start nothing beside it before that', async () => {
    const openProject = vi.fn(async () => clinic);
    const beginProject = vi.fn(async () => 'kept' as const);
    const chooseFolder = vi.fn(async () => ({ path: '/work/shop', holds: 'code' as const, files: 214 }));
    const { page, press } = await open(settings, undefined, {
      listProjects,
      beginProject,
      openProject,
      chooseFolder,
    });
    await press('Choose the repository');
    await vi.waitFor(() => expect(page.textContent).toContain('“shop” already has code: 214 files'));
    const field = page.querySelector('textarea');
    if (!field) throw new Error('No field');
    // To take it on without a word would leave the agent with nothing to do.
    await press('Take it on, stage by stage');
    expect(page.textContent).toContain('Say above what you want of it');
    expect(document.activeElement).toBe(field);
    field.value = 'A page for the returns';
    field.dispatchEvent(new Event('input'));
    // The key that starts a project does not answer for them, and shows where to.
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.activeElement?.textContent?.trim()).toBe('Work in it now'));
    expect(beginProject).not.toHaveBeenCalled();
    await press('Take it on, stage by stage');
    await vi.waitFor(() => expect(openProject).toHaveBeenCalledExactlyOnceWith('/work/shop'));
    expect(beginProject).toHaveBeenCalledExactlyOnceWith(
      '/work/shop',
      'A page for the returns',
      undefined,
      undefined,
      true,
    );
  });

  it('lead in one page into a project that has code, and back with what was typed', async () => {
    const beginProject = vi.fn(async () => 'kept' as const);
    const enterProject = vi.fn(async () => 'kept' as const);
    const openProject = vi.fn(async () => clinic);
    const { page, press } = await open(settings, undefined, {
      listProjects,
      beginProject,
      enterProject,
      openProject,
      chooseFolder: async () => ({ path: '/work/shop', holds: 'code' as const, files: 214 }),
      entry: async () => ({
        files: 214,
        commits: 9,
        name: 'Shop',
        nameFrom: 'readme' as const,
        instructions: [],
        documentsLanguage: 'en',
        isLanguageRead: true,
      }),
    });
    await press('Choose the repository');
    await vi.waitFor(() => expect(page.textContent).toContain('“shop” already has code'));
    const write = () => {
      const field = page.querySelector('textarea');
      if (!field) throw new Error('No field');
      return field;
    };
    write().value = 'The button is wrong';
    write().dispatchEvent(new Event('input'));
    await press('Work in it now');
    await vi.waitFor(() => expect(page.textContent).toContain('Work in shop as it is'));
    expect(beginProject).not.toHaveBeenCalled();
    await press('Back');
    await vi.waitFor(() => expect(write().value).toBe('The button is wrong'));
    await press('Choose the repository');
    await vi.waitFor(() => expect(page.textContent).toContain('“shop” already has code'));
    await press('Work in it now');
    await vi.waitFor(() => expect(page.textContent).toContain('214 files of code · 9 commits'));
    await press('Sign and enter');
    await vi.waitFor(() => expect(openProject).toHaveBeenCalledExactlyOnceWith('/work/shop'));
    expect(enterProject).toHaveBeenCalledExactlyOnceWith('/work/shop', {
      name: 'Shop',
      documentsLanguage: 'en',
      words: 'The button is wrong',
    });
    expect(beginProject).not.toHaveBeenCalled();
  });

  it('leave a project that has code as it is when another folder is chosen', async () => {
    const beginProject = vi.fn(async () => 'kept' as const);
    const chooseFolder = vi
      .fn<Bridge['chooseFolder']>()
      .mockResolvedValueOnce({ path: '/work/shop', holds: 'code', files: 214 })
      .mockResolvedValueOnce({ path: '/work/new', holds: 'nothing' });
    const { page, press } = await open(settings, undefined, {
      listProjects,
      beginProject,
      openProject: async () => clinic,
      chooseFolder,
    });
    await press('Choose the repository');
    await vi.waitFor(() => expect(page.textContent).toContain('already has code'));
    await press('Choose another folder');
    await vi.waitFor(() => expect(page.textContent).not.toContain('already has code'));
    await press('Use my house rules');
    await vi.waitFor(() =>
      expect(beginProject).toHaveBeenCalledExactlyOnceWith('/work/new', '', undefined, 'rules', undefined),
    );
  });

  it('do not say there is none before they are read', async () => {
    let answer = (_: Project[]) => {};
    const { page } = await open(settings, undefined, {
      listProjects: () => new Promise((done) => (answer = done)),
    });
    expect(page.textContent).not.toContain('No project yet.');
    answer([]);
    await vi.waitFor(() => expect(page.textContent).toContain('No project yet.'));
  });
});

describe('the card of the agent', () => {
  it('is chosen once the agent is found, not while it is looked for', async () => {
    let answer = (_: Agent) => {};
    const { page } = await open({ theme: 'dark', language: 'en', display: 'modern' }, undefined, {
      detectAgent: () => new Promise((done) => (answer = done)),
    });
    expect(page.querySelector('.agents')?.textContent).toContain('Looking for it…');
    expect(page.querySelector('.agent-chosen, .agent-check')).toBeNull();
    answer({ found: true, version: '2.1.7' });
    await vi.waitFor(() => expect(page.querySelector('.agent-chosen')?.textContent).toContain('2.1.7'));
    expect(page.querySelector('.agent-check')).not.toBeNull();
  });

  const cards = (page: HTMLElement) =>
    [...page.querySelectorAll('.agent')].map((one) => one.textContent?.replace(/\s+/g, ' ').trim());

  it('says that another one comes later, as long as it is not offered', async () => {
    const { page } = await open({ theme: 'dark', language: 'en', display: 'modern' }, undefined, {
      detectAgent: async () => ({ found: true, version: '2.1.7' }),
    });
    expect(cards(page)).toEqual(['Claude Code2.1.7 · Your own sign-in', 'CodexComing next']);
    expect(page.querySelector<HTMLButtonElement>('.agent:disabled')?.textContent).toContain('Codex');
  });

  it.each([
    ['en', 'version 2.1.328 or a later one, and before 3.0.0'],
    ['fr', 'la version 2.1.328 ou une plus récente, et avant la 3.0.0'],
  ] as const)('says when a version may not hold a project to its stages: %s', async (language, words) => {
    const { page } = await open({ theme: 'dark', language, display: 'modern' }, undefined, {
      detectAgent: async () => ({
        found: true,
        version: '2.0.1',
        tried: { from: '2.1.328', before: '3.0.0' },
      }),
    });
    expect(cards(page)[0]).toContain('2.0.1');
    expect(cards(page)[0]).toContain(words);
  });

  it('has a project start with the one that is picked, and with the usual one otherwise', async () => {
    const openProject = vi.fn(async () => clinic);
    const { page, press } = await open({ theme: 'dark', language: 'en', display: 'modern' }, undefined, {
      detectAgent: async () => ({
        found: true,
        version: '2.1.7',
        others: { codex: { found: true, version: '0.150.1' } },
      }),
      openProject,
      chooseFolder: async () => ({ path: '/work/clinic', holds: 'project' }),
      listProjects: async () => [],
    });
    const pressed = () => page.querySelector('.agent[aria-pressed=true]')?.textContent;
    expect(cards(page)[1]).toBe('Codex0.150.1 · Your own sign-in');
    expect(pressed()).toContain('Claude Code');
    expect(page.querySelector('.launch-line')?.textContent).toContain('the status line of the agent');
    await press('Choose the repository');
    expect(openProject).toHaveBeenLastCalledWith('/work/clinic');
    await press('New project');
    await press('Codex');
    expect(pressed()).toContain('Codex');
    expect(page.querySelectorAll('.agent-check')).toHaveLength(1);
    // What holds the usual one only asks this one.
    expect(page.querySelector('.launch-line')?.textContent).toContain('one rule is asked and not held');
    await press('Choose the repository');
    expect(openProject).toHaveBeenLastCalledWith('/work/clinic', 'codex');
  });

  it('is the one that is there when the usual one is not, and says where to find each', async () => {
    const { page } = await open({ theme: 'dark', language: 'en', display: 'modern' }, undefined, {
      detectAgent: async () => ({ found: false, others: { codex: { found: true } } }),
    });
    expect(page.querySelector('.agent[aria-pressed=true]')?.textContent).toContain('Codex');
    expect(page.querySelector('.agent a')?.getAttribute('href')).toBe(
      'https://code.claude.com/docs/en/setup',
    );
  });
});

describe('the window of one project', () => {
  afterEach(() => {
    location.hash = '';
  });

  it('has this project alone, and its name for the system', async () => {
    location.hash = `#project=${encodeURIComponent(clinic.path)}`;
    const openProject = vi.fn(async () => clinic);
    const { page } = await open({ theme: 'dark', language: 'en', display: 'modern' }, undefined, {
      listProjects: async () => [{ ...clinic, isApart: true }, gone],
      openProject,
    });
    await vi.waitFor(() => expect(page.querySelector('h1')?.textContent).toBe('Clinic'));
    expect(openProject).toHaveBeenCalledExactlyOnceWith(clinic.path);
    await vi.waitFor(() => expect(document.title).toBe('Clinic – Dummy-Proof'));
    expect(page.querySelector('.projects')).toBeNull();
    const names = [...page.querySelectorAll('button')].map((one) => one.getAttribute('aria-label') ?? '');
    expect(names).not.toContain('Open in a window of its own');
    expect(names).toContain('Settings');
  });

  it('is brought in front from the one of the app, that keeps what it shows', async () => {
    const showWindow = vi.fn(async () => {});
    const openProject = vi.fn(async () => clinic);
    const { page } = await open({ theme: 'dark', language: 'fr', display: 'modern' }, undefined, {
      listProjects: async () => [{ ...clinic, isApart: true }],
      openProject,
      showWindow,
    });
    const button = page.querySelector<HTMLButtonElement>('.project');
    expect(button?.textContent).toContain('dans sa propre fenêtre');
    button?.click();
    await vi.waitFor(() => expect(showWindow).toHaveBeenCalledExactlyOnceWith(clinic.path));
    expect(openProject).not.toHaveBeenCalled();
    expect(page.querySelector('.project-line')).toBeNull();
  });
});
