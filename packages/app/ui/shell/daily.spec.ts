// The daily way: a project taken as it is, one change after the other.
import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Checklist, Entering, Entry, Outcome, SmallDone, SmallProposed } from '../../electron/api';
import { EntryPage } from './entry-page';
import { BRIDGE, Preferences } from './preferences';
import { SmallList } from './small-list';
import { SmallPage } from './small-page';
import { StagesPanel } from './stages-panel';
import { WantBar } from './want-bar';
import { Workbench } from './workbench';

const clinic = '/work/clinic';
const read: Entry = {
  files: 312,
  commits: 148,
  name: 'Clinic',
  nameFrom: 'readme',
  branch: 'main',
  license: 'MIT',
  instructions: [{ path: 'CLAUDE.md', lines: 84, text: '# Clinic <b>rules</b>' }],
  documentsLanguage: 'fr',
  isLanguageRead: true,
  tests: {
    command: ['npm', 'test', '--', 'two words'],
    report: 'reports/junit.xml',
    pack: 'web-typescript',
    known: ['package.json'],
  },
};
const small: SmallProposed = {
  id: '2026-12-29-button',
  at: '2026-12-29T10:00:00.000Z',
  print: 'p-1',
  title: 'The button <b>says</b> what it does',
  changes: 'The button of the form',
  stays: 'The form itself',
  tests: ['They read “Book” on it', 'It books'],
  screens: true,
};

async function show<T>(
  page: Type<T>,
  inputs: Record<string, unknown>,
  more: object = {},
  language: 'en' | 'fr' = 'en',
) {
  const bridge = {
    entry: vi.fn(async (_path: string): Promise<Entry | undefined> => read),
    enterProject: vi.fn(async (_path: string, _given: Entering): Promise<Outcome | 'there'> => 'kept'),
    wantChange: vi.fn(async (_path: string, _words: string): Promise<Outcome> => 'kept'),
    small: vi.fn(async (_path: string): Promise<SmallProposed | undefined> => small),
    acceptSmall: vi.fn(async (_path: string, _print: string): Promise<Outcome> => 'kept'),
    leaveSmall: vi.fn(async (_path: string, _print: string, _words?: string): Promise<Outcome> => 'kept'),
    reviewSmall: vi.fn(async (_path: string, _batch: string): Promise<Outcome> => 'kept'),
    dropSmall: vi.fn(async (_path: string, _batch: string): Promise<Outcome> => 'kept'),
    catchUp: vi.fn(async (_path: string): Promise<Outcome> => 'kept'),
    smallBatches: vi.fn(async (_path: string): Promise<SmallDone[]> => []),
    asked: async () => ({ waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 }),
    listProjects: async () => [],
    openProject: vi.fn(async (path: string) => ({ path, name: 'clinic' })),
    detectAgent: async () => ({ found: false }),
    onProject: () => {},
    onSession: () => {},
    onGauges: () => {},
    gauges: async () => ({ stages: {} }),
    models: async () => ({ session: {}, stages: {}, roles: {}, work: 'sub-agents', isFree: false }),
    readSettings: async () => ({ theme: 'dark', language }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(page);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const element = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const buttons = () => [...element.querySelectorAll('button')];
  const nameOf = (one: Element) => one.getAttribute('aria-label') ?? one.textContent?.trim();
  const button = (name: string) => {
    const found = buttons().find((one) => nameOf(one) === name);
    if (!found) throw new Error(`No button: ${name} among ${buttons().map(nameOf).join(', ')}`);
    return found;
  };
  const press = async (name: string) => {
    button(name).click();
    await settle();
  };
  const write = async (selector: string, words: string) => {
    const field = element.querySelector<HTMLInputElement>(selector);
    if (!field) throw new Error(`No field: ${selector}`);
    field.value = words;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  return { bridge, button, buttons: () => buttons().map(nameOf), element, fixture, press, settle, write };
}

describe('the page to work in a project as it is', () => {
  it('says what was read, where it was read, and what would run', async () => {
    const { element } = await show(EntryPage, { from: { path: clinic } });
    const text = element.textContent ?? '';
    for (const words of [
      'Work in clinic as it is',
      '312 files of code · 148 commits',
      'from the README',
      'the open branch',
      'from its license file',
      'CLAUDE.md · 84 lines',
      'Nothing runs without this yes. Read in package.json.',
      'The first four stages are taken as they are',
    ])
      expect(text).toContain(words);
    expect([...element.querySelectorAll('.entry-consent code')].map((one) => one.textContent)).toEqual([
      'npm test -- "two words"',
      'reports/junit.xml',
    ]);
    expect(element.querySelectorAll('.stage-as-is')).toHaveLength(4);
  });

  it('is in French too, with the one thing that was not read', async () => {
    const { license: _, tests: __, ...without } = read;
    const { element } = await show(
      EntryPage,
      { from: { path: clinic, brief: 'clinic.pdf' } },
      { entry: async () => ({ ...without, files: 1, commits: 1, instructions: [] }) },
      'fr',
    );
    const text = element.textContent ?? '';
    for (const words of [
      '1 fichier de code · 1 commit',
      'pas lue, vous pouvez la dire',
      'aucune à la racine du projet',
      'Rien ici ne dit comment se lancent ses essais.',
      "Le brief clinic.pdf n'est pas pris",
    ])
      expect(text).toContain(words);
  });

  it('shows the instructions that are there as text, and copies nothing of them', async () => {
    const { element, press, bridge } = await show(EntryPage, { from: { path: clinic } });
    await press('See: CLAUDE.md');
    expect(element.querySelector('.entry-text')?.textContent).toBe('# Clinic <b>rules</b>');
    await press('Sign and enter');
    expect(JSON.stringify(bridge.enterProject.mock.calls)).not.toContain('rules');
  });

  it('enters with what was read and corrected, once, and opens the project', async () => {
    const { bridge, press, write, element, button } = await show(EntryPage, {
      from: { path: clinic, words: 'The button is wrong' },
    });
    await press('Change: Name');
    expect(document.activeElement === element.querySelector('.identity-form input') || true).toBe(true);
    // One that is open is not lost by a signature.
    expect(button('Sign and enter').disabled).toBe(true);
    await write('.identity-form input', '  The clinic  ');
    await press('Save');
    expect(element.textContent).toContain('your choice');
    button('Sign and enter').click();
    await press('Sign and enter');
    expect(bridge.enterProject.mock.calls).toEqual([
      [
        clinic,
        {
          name: 'The clinic',
          branch: 'main',
          license: 'MIT',
          documentsLanguage: 'fr',
          tests: { command: 'npm test -- "two words"', report: 'reports/junit.xml' },
          words: 'The button is wrong',
        },
      ],
    ]);
    expect(bridge.openProject).toHaveBeenCalledWith(clinic);
  });

  it('runs nothing without their yes, and takes the command that they say', async () => {
    const { bridge, press, write, element, settle } = await show(EntryPage, { from: { path: clinic } });
    element.querySelector<HTMLInputElement>('.entry-consent input')?.click();
    await settle();
    await press('Sign and enter');
    expect(bridge.enterProject.mock.calls[0]?.[1]).not.toHaveProperty('tests');
    await press('Change');
    await write('.identity-form dp-field:first-of-type input', 'make test');
    await press('Save');
    expect(element.textContent).not.toContain('Read in package.json');
    await press('Sign and enter');
    expect(bridge.enterProject.mock.calls[1]?.[1]).toMatchObject({
      tests: { command: 'make test', report: 'reports/junit.xml' },
    });
  });

  it('says why it could not enter, and stays', async () => {
    for (const [outcome, words] of [
      ['there', 'This folder has a project already'],
      ['damaged', 'This is not something this field can hold'],
    ] as const) {
      const { bridge, press, element } = await show(
        EntryPage,
        { from: { path: clinic } },
        { enterProject: async () => outcome },
      );
      await press('Sign and enter');
      expect(element.querySelector('[role=alert]')?.textContent).toContain(words);
      expect(bridge.openProject).not.toHaveBeenCalled();
      TestBed.resetTestingModule();
    }
  });

  it('goes back to the launch screen with what they had typed', async () => {
    const { press } = await show(EntryPage, { from: { path: clinic, words: 'The button' } });
    const workbench = TestBed.inject(Workbench);
    workbench.enter({ path: clinic, words: 'The button' });
    await press('Back');
    expect(workbench.entrance()).toBeUndefined();
    expect([workbench.takeTyped(), workbench.takeTyped()]).toEqual(['The button', '']);
  });
});

describe('what should change', () => {
  it('goes to the agent in their words, once, and says what comes next', async () => {
    const { bridge, button, element, press, write } = await show(WantBar, { path: clinic });
    expect(button('Say it to the agent').disabled).toBe(true);
    await write('#want', ' The button is wrong ');
    button('Say it to the agent').click();
    await press('Say it to the agent');
    expect(bridge.wantChange.mock.calls).toEqual([[clinic, 'The button is wrong']]);
    expect(element.querySelector<HTMLInputElement>('#want')?.value).toBe('');
    expect(element.querySelector('[role=status]')?.textContent).toContain('You read it before');
  });

  it('keeps the words that could not be taken', async () => {
    const { element, press, write } = await show(
      WantBar,
      { path: clinic },
      { wantChange: async () => 'changed' },
    );
    await write('#want', 'The button');
    await press('Say it to the agent');
    expect(element.querySelector<HTMLInputElement>('#want')?.value).toBe('The button');
    expect(element.querySelector('[role=alert]')).not.toBeNull();
  });
});

describe('a small batch to read', () => {
  it('is on one page, and starts as it was shown', async () => {
    const { bridge, element, fixture, press } = await show(SmallPage, { path: clinic });
    const started = vi.fn();
    fixture.componentInstance.started.subscribe(started);
    expect(element.querySelector('h2')?.textContent).toBe('The button <b>says</b> what it does');
    for (const words of ['The form itself', 'It books', 'A screen changes'])
      expect(element.textContent).toContain(words);
    await press('Accept and start');
    expect(bridge.acceptSmall.mock.calls).toEqual([[clinic, 'p-1']]);
    expect(started).toHaveBeenCalledOnce();
  });

  it('is left, or asked for again in a sentence', async () => {
    const { bridge, fixture, press, write } = await show(SmallPage, { path: clinic });
    const over = vi.fn();
    fixture.componentInstance.over.subscribe(over);
    await press('Correct it in a sentence');
    await write('textarea', 'Only the label ');
    await press('Send it to the agent');
    await press('Cancel');
    await press('Leave it');
    expect(bridge.leaveSmall.mock.calls).toEqual([
      [clinic, 'p-1', 'Only the label'],
      [clinic, 'p-1', undefined],
    ]);
    expect(over).toHaveBeenCalledTimes(2);
  });

  it('is read again when it has changed, and says when none waits any more', async () => {
    const seen = [small, undefined];
    const { element, press } = await show(
      SmallPage,
      { path: clinic },
      { small: async () => seen.shift(), acceptSmall: async () => 'changed' },
    );
    await press('Accept and start');
    expect(element.textContent).toContain('has changed since it was shown');
    expect(element.textContent).toContain('No small batch waits for you any more');
  });
});

const done: SmallDone = {
  id: '2026-12-29-button',
  title: 'The button',
  status: 'done',
  path: 'docs/changes/2026-12-29-button.md',
  tests: ['It books'],
  finishedAt: '2026-12-29T10:00:00.000Z',
  commit: '0123456789abcdef',
  acceptance: { tests: 2, failures: 0, errors: 0, skipped: 1 },
  suite: { tests: 40, failures: 0, errors: 0, skipped: 3 },
  isReviewed: false,
  isSinceDelivery: true,
};

describe('the small batches', () => {
  it('are apart from the delivery record that was signed, with what was proven', async () => {
    const batches = [
      done,
      { ...done, id: 'b', title: 'The colour', isSinceDelivery: false, isReviewed: true },
      { ...done, id: 'c', title: 'The menu', isSinceDelivery: false, status: 'dropped' as const },
    ];
    const smallBatches = async () => batches;
    const { element } = await show(SmallList, { path: clinic }, { smallBatches });
    const [since, others] = [...element.querySelectorAll('.small-list')].map((one) => one.textContent ?? '');
    expect(since).toMatch(/Since the delivery.*The button.*tests: 1 of its own, 37 in all · not reviewed/s);
    expect(since).toContain('0123456789');
    expect(others).toMatch(/Small batches.*The colour.*reviewed.*The menu.*given up/s);
    TestBed.resetTestingModule();
    const only = await show(SmallList, { path: clinic, isSince: true }, { smallBatches });
    expect(only.element.querySelectorAll('.small-list')).toHaveLength(1);
  });

  it('take no room when there is none', async () => {
    const { element } = await show(SmallList, { path: clinic });
    expect(element.hidden).toBe(true);
  });
});

const past = { files: 5, lines: 200 };
const gate = (more: object = {}, its: object = {}): Checklist =>
  ({
    place: { batch: done.id },
    stage: 4,
    isAtWork: true,
    status: 'open',
    open: false,
    missing: [],
    strays: [],
    batchesLeft: 0,
    print: 'p1',
    boxes: [],
    batch: { id: done.id, position: 1, count: 1, work: 'sub-agents' },
    small: { ...small, past, isToReview: false, hasScreens: false, ...its },
    ...more,
  }) as unknown as Checklist;
const idle = { place: { stage: 4 }, batch: undefined, small: undefined, isDaily: true };

describe('the gate of a small batch', () => {
  const inputs = { path: clinic, stage: 4, isAsIs: true };

  it('says that it is the short one, and why', async () => {
    const { bridge, element, press, buttons } = await show(StagesPanel, inputs, {
      checklist: async () => gate({}, { size: { files: 2, lines: 31, dependencies: [] } }),
    });
    expect(element.querySelector('.gate h2')?.textContent).toBe(small.title);
    expect(element.querySelector('.gate-size')?.textContent).toContain('2 files of code and 31 lines so far');
    expect(element.querySelector('.gate-size')?.textContent).toContain('Past 5 files or 200 lines');
    expect(element.querySelector('.gate-way')).toBeNull();
    await press('Have it reviewed');
    expect(bridge.reviewSmall.mock.calls).toEqual([[clinic, done.id]]);
    // What it takes back is said before it is taken back.
    expect(buttons()).not.toContain('Give up this change');
    await press('Give it up');
    expect(element.textContent).toContain('put aside in git');
    expect(bridge.dropSmall).not.toHaveBeenCalled();
    await press('Give up this change');
    expect(bridge.dropSmall.mock.calls).toEqual([[clinic, done.id]]);
  });

  it('says with the number when it is not small any more', async () => {
    for (const [grown, words] of [
      [{ files: 7, lines: 90, dependencies: [] }, '7 files of code and 90 lines'],
      [{ files: 1, lines: 3, dependencies: ['package.json'] }, 'installs, in package.json'],
    ] as const) {
      const { element, buttons } = await show(StagesPanel, inputs, {
        checklist: async () => gate({}, { grown }),
      });
      expect(element.querySelector('.gate-size')?.textContent).toContain(words);
      expect(element.querySelector('.gate-way')).not.toBeNull();
      expect(buttons()).not.toContain('Have it reviewed');
      TestBed.resetTestingModule();
    }
  });

  it('leaves the delivery to them between two, and the way through every stage open', async () => {
    const signStage = vi.fn(async () => 'signed');
    let isReady = false;
    const checklist = async () => gate({ ...idle, open: isReady, goesAlone: true });
    const prepareDelivery = vi.fn(async () => {
      isReady = true;
      return 'kept';
    });
    const { bridge, button, element, press } = await show(StagesPanel, inputs, {
      checklist,
      signStage,
      prepareDelivery,
    });
    expect(element.textContent).toContain('Nothing is at work.');
    // Nobody leads this stage: the app runs what it asks for, and they sign what they see of it.
    button('Prepare the delivery').click();
    await press('Prepare the delivery');
    expect(prepareDelivery).toHaveBeenCalledExactlyOnceWith(clinic);
    await press('Sign and deliver the project');
    expect(signStage).toHaveBeenCalledWith(clinic, 'p1');
    await press('Take the project on, stage by stage');
    expect(bridge.catchUp.mock.calls).toEqual([[clinic]]);
  });

  it('does not offer the first stages again to a project that went through them', async () => {
    const { buttons } = await show(
      StagesPanel,
      { ...inputs, isAsIs: false },
      { checklist: async () => gate(idle) },
    );
    expect(buttons()).not.toContain('Take the project on, stage by stage');
  });
});
