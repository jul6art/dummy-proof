import { TestBed } from '@angular/core/testing';
import type { Outcome, StrangersSeen } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { StrangersCard } from './strangers-card';

const waiver = {
  print: 'l1',
  at: '2026-12-27T21:00:00.000Z',
  act: 'waive',
  from: 'nobody',
  place: { batch: '0002-booking' },
  about: 'tests',
  words: 'Trust me',
} as const;
const found: StrangersSeen = { lines: [waiver], stages: [], batches: [], print: 'p1', keyIs: 'kept' };

async function card(strangers: () => Promise<StrangersSeen | undefined>, language = 'en') {
  let change = () => {};
  const bridge = {
    strangers: vi.fn(strangers),
    answerStrangers: vi.fn(async (): Promise<Outcome> => 'kept'),
    onProject: (listener: (path: string) => void) => {
      change = () => listener('/work/clinic');
    },
    listProjects: async () => [],
    readSettings: async () => ({ theme: 'dark', language }),
    onSession: () => {},
    saveSettings: async () => {},
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(StrangersCard);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => expect(bridge.strangers).toHaveBeenCalled());
  await fixture.whenStable();
  const buttons = () => [...page.querySelectorAll('button')];
  return { bridge, fixture, page, buttons, change: () => change() };
}

describe('what was not done from the app', () => {
  it('is nothing to say when all of it was', async () => {
    const { page } = await card(async () => undefined);
    expect(page.textContent?.trim()).toBe('');
  });

  it('says what the line says, where, and who signed it', async () => {
    const lines = [
      waiver,
      {
        print: 'l2',
        at: 'never',
        act: 'answer',
        from: 'elsewhere',
        about: 'Which hours?',
        words: 'Mornings',
      },
      { print: 'l3', at: waiver.at, act: 'sign', from: 'changed', place: { stage: 1 } },
      { print: 'l4', at: waiver.at, act: 'something', from: 'project' },
    ] as const;
    const { page, buttons } = await card(async () => ({ ...found, lines: [...lines] }));
    const said = [...page.querySelectorAll('li')].map((one) =>
      [...one.children].map(({ textContent }) => textContent?.trim()).join(' | '),
    );
    expect(said[0]).toMatch(/^You said something \| .* · signed here, for another project$/);
    expect(said[1]).toMatch(/^You signed · stage 1 \| .* · changed after it was signed$/);
    expect(said[2]).toBe('You answered · Which hours? | Mornings | — · signed by another installation');
    expect(said[3]).toMatch(/^You let go · tests · 0002-booking \| Trust me \| .* · signed by nobody$/);
    expect(page.textContent).not.toContain('The gate stays closed');
    expect(buttons().map((one) => one.textContent?.trim())).toEqual([
      'It was me: take it on',
      'It was not me: leave it out',
    ]);
  });

  it('is taken on or left out as it was shown', async () => {
    let now: StrangersSeen | undefined = found;
    const { bridge, page, buttons, change } = await card(async () => now);
    buttons()[1]?.click();
    await vi.waitFor(() =>
      expect(bridge.answerStrangers).toHaveBeenLastCalledWith('/work/clinic', 'p1', false),
    );
    now = { ...found, print: 'p2' };
    change();
    await vi.waitFor(() => expect(bridge.strangers.mock.calls.length).toBeGreaterThan(2));
    now = undefined;
    await vi.waitFor(() => expect(buttons()[0]?.disabled).toBe(false));
    buttons()[0]?.click();
    await vi.waitFor(() => expect(page.textContent?.trim()).toBe(''));
    expect(bridge.answerStrangers).toHaveBeenLastCalledWith('/work/clinic', 'p2', true);
  });

  it('cannot be left out when the state says it, and counts what it does not show', async () => {
    const many = Array.from({ length: 15 }, (_, i) => ({ ...waiver, act: 'remark', print: `l${i}` }));
    // What lets something go is never one of those that are only counted, wherever it is.
    const hidden = { ...waiver, about: 'the one that matters', print: 'first' };
    // Nor an answer: a box can rest on it.
    const said = { ...waiver, act: 'answer', about: 'Which hours?', print: 'second' };
    const state = {
      checklist: true,
      out: ['0003-reminders'],
      reference: true,
      gone: ['person.jsonl 4', 'person.jsonl 5'],
      head: true,
    } as const;
    const { page, buttons } = await card(async () => ({
      ...found,
      ...state,
      out: [...state.out],
      gone: [...state.gone],
      stages: [0],
      batches: ['0001-base'],
      lines: [hidden, said, ...many],
      keyIs: 'not-kept',
    }));
    expect(page.querySelectorAll('li')).toHaveLength(2 + 12 + 7);
    expect(page.textContent).toContain('the one that matters');
    expect(page.textContent).toContain('Which hours?');
    expect(page.textContent).toContain('The batch 0003-reminders will not be made');
    expect(page.textContent).toContain('What the files were when this stage started');
    expect(page.textContent).toContain('are missing: 2');
    expect(page.textContent).toContain('does not know how far this project went');
    expect(page.textContent).toContain('And 3 more');
    expect(page.textContent).toContain('The gate stays closed');
    expect(page.textContent).toContain('does not keep the key');
    expect(buttons()).toHaveLength(2);
    TestBed.resetTestingModule();
    const alone = await card(async () => ({ ...found, lines: [], stages: [0], keyIs: 'closed' }), 'fr');
    expect(alone.page.textContent).toContain('Autorisez');
    expect(alone.page.textContent).toContain("vous ne l'avez pas signée ici");
    expect(alone.buttons()).toHaveLength(1);
  });

  it('says when the answer could not be kept, and not when what it is about has changed', async () => {
    let now = found;
    const { bridge, page, buttons } = await card(async () => now);
    bridge.answerStrangers.mockResolvedValue('changed');
    buttons()[0]?.click();
    await vi.waitFor(() => expect(page.querySelector('[role=alert]')).not.toBeNull());
    now = { ...found, print: 'p2' };
    await vi.waitFor(() => expect(buttons()[0]?.disabled).toBe(false));
    buttons()[0]?.click();
    await vi.waitFor(() => expect(page.querySelector('[role=alert]')).toBeNull());
  });
});
