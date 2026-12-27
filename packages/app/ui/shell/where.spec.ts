import { TestBed } from '@angular/core/testing';
import type { Asked, Where } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { Requests } from './requests';
import { WherePanel } from './where-panel';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const box = (id: string, more: object = {}) => ({
  id,
  label: { en: `The ${id}`, fr: `Le ${id}` },
  status: 'empty',
  expects: { type: 'file', path: `${id}.md` },
  ...more,
});
const calm = { status: 'waiting', for: 'message', stage: 0, place: { stage: 0 }, batches: [], boxes: [] };
const batches = [
  { id: '0001-base', status: 'done' },
  { id: '0002-agenda', status: 'in-progress' },
  ...['0003-notes', '0004-mails', '0005-bills', '0006-help'].map((id) => ({ id, status: 'todo' })),
];

async function show(where: object, waiting: object[] = [], language = 'en', isHeld = false) {
  const now = { ...calm, strays: [], pending: [], isToSign: false, ...where } as unknown as Where;
  const bridge = {
    where: vi.fn(async (): Promise<Where | undefined> => now),
    asked: async () =>
      ({ waiting, isHeld, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 }) as unknown as Asked,
    rule: vi.fn(async () => 'kept'),
    onProject: () => {},
    listProjects: async () => [],
    detectAgent: async () => ({ found: false }),
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  await TestBed.inject(Requests).read('/work/clinic');
  const fixture = TestBed.createComponent(WherePanel);
  const page = fixture.nativeElement as HTMLElement;
  const read = async (path: string, sign: string) => {
    fixture.componentRef.setInput('path', path);
    await vi.waitFor(() => expect(page.querySelector(sign)).not.toBeNull());
    await fixture.whenStable();
  };
  await read('/work/clinic', 'section');
  const texts = (root: Element, of: string) =>
    [...root.querySelectorAll(of)].map((one) => one.textContent?.trim());
  const sections = Object.fromEntries(
    [...page.querySelectorAll('section')].map((one) => [texts(one, 'h3')[0], texts(one, 'p')]),
  );
  return { badge: page.querySelector('.badge')?.textContent, bridge, fixture, page, read, sections };
}

describe('where we are', () => {
  it('says the status in one sentence', async () => {
    for (const [where, badge, sentence] of [
      [{ status: 'working' }, 'Working', 'Working on stage 0, Kickoff.'],
      [
        { status: 'working', stage: 4, place: { batch: '0002-agenda' }, batches },
        'Working',
        'Working on batch 2 of 6, 0002-agenda.',
      ],
      [{ since: ago(5) }, 'Waiting', /^Waiting for a message from you.*\(5 min ago\)$/],
      [{ for: 'permission' }, 'Waiting', /^Waiting for your permission/],
      [{ for: 'answer' }, 'Waiting', 'Waiting for you to answer.'],
      [{ for: 'signature', isToSign: true }, 'Waiting', /^Waiting for your signature/],
      [{ for: 'agent' }, 'Waiting', /^Waiting for an agent/],
      [{ for: 'batch' }, 'Waiting', /^Waiting for you to start a batch/],
      [{ status: 'blocked', since: ago(61) }, 'Blocked', /^Blocked: the agent stopped.*\(1 h ago\)$/],
      [{ status: 'done', stage: 7 }, 'Finished', 'Finished: the eight stages are signed.'],
    ] as const) {
      const seen = await show(where);
      expect(seen.badge).toBe(badge);
      expect(seen.sections.Status?.[0]).toEqual(
        typeof sentence === 'string' ? sentence : expect.stringMatching(sentence),
      );
      TestBed.resetTestingModule();
    }
  });

  it('has its headings in one order, and only the ones that have something to say', async () => {
    const quiet = await show({ for: 'message' });
    expect(Object.keys(quiet.sections)).toEqual(['Status', 'Waiting on you', 'Next']);
    expect(quiet.sections['Waiting on you']).toEqual(['Nothing.']);
    TestBed.resetTestingModule();
    const { sections } = await show({
      status: 'working',
      stage: 4,
      place: { batch: '0002-agenda' },
      batches,
      boxes: [
        box('tests', { status: 'ticked' }),
        box('lint', { last: { at: ago(3), reason: 'no-file', expected: { type: 'file', path: 'lint.md' } } }),
        box('screens'),
        box('review', { status: 'waived', waiver: { at: ago(9), by: 'x', reason: 'Seen \u202etogether' } }),
        box('docs'),
        box('mails'),
      ],
      strays: ['a.ts', 'b.ts'],
      running: { place: { batch: '0002-agenda' }, box: 'screens', at: ago(2) },
      repository: {
        commit: { id: 'abc1234', at: ago(20), subject: 'feat: <b>it</b>\u202e' },
        changed: 4,
        ahead: 1,
      },
    });
    expect(sections).toEqual({
      Status: ['Working on batch 2 of 6, 0002-agenda.'],
      'Waiting on you': ['Nothing.'],
      'In progress': [
        'The proof of “The screens” (2 min ago). Its box is ticked when it ends, or says why it is not.',
      ],
      Done: [
        '4 stages signed.',
        'Batches done: 1 of 6, the last one 0001-base.',
        'Boxes proven at this gate: 1 of 6.',
        expect.stringMatching(/^Last commit: feat: <b>it<\/b>[^\u202e]+ \(abc1234, 20 min ago\)\.$/),
        '4 files are not committed yet.',
        '1 commit is not pushed yet.',
      ],
      Next: [
        'To prove: The lint, The screens, The docs and 1 more.',
        'The batches to come: 0003-notes, 0004-mails, 0005-bills and 1 more.',
      ],
      'Open points': [
        expect.stringMatching(/^The lint · .*3 min ago/),
        '2 files changed, and this stage does not allow it.',
        expect.stringMatching(/^You waived “The review”: Seen [^\u202e]+together$/),
      ],
    });
    expect(Object.keys(sections)).toEqual([
      'Status',
      'Waiting on you',
      'In progress',
      'Done',
      'Next',
      'Open points',
    ]);
  });

  it('has what waits for the person, answered with one word when it can be', async () => {
    const question = { text: 'Without an account?', options: ['Yes', 'No'], recommended: 'No', why: 'Safer' };
    const command = { place: { stage: 0 }, box: 'one', command: ['npm', 'test'] };
    const { bridge, fixture, page, sections } = await show(
      {
        for: 'answer',
        pending: [
          { agreement: command },
          { agreement: { ...command, box: 'two' } },
          { signature: { place: { stage: 0 }, box: 'three' } },
        ],
      },
      [
        { id: 'q1', question },
        { id: 'q2', question: { ...question, options: ['One', 'No', 'Three'] } },
        { id: 'w1', waiver: { place: { stage: 0 }, why: 'It is small', file: 'src/a.ts' } },
      ],
    );
    expect(sections['Waiting on you']).toEqual([
      'Without an account? Recommended: No',
      'Without an account? Recommended: No',
      'The agent asks to waive: src/a.ts',
      'One command of this project waits for your agreement.',
      'One box waits for your signature.',
    ]);
    const opened = { questions: 0, stages: 0 };
    fixture.componentInstance.openQuestions.subscribe(() => opened.questions++);
    fixture.componentInstance.openStages.subscribe(() => opened.stages++);
    const buttons = [...page.querySelectorAll('button')];
    expect(buttons.map((one) => one.textContent?.trim())).toEqual([
      'Yes',
      'No',
      'Answer',
      'Answer',
      'See the stages',
    ]);
    expect(buttons[1]?.classList).toContain('button-primary');
    expect(buttons[0]?.getAttribute('aria-label')).toBe('Yes · Without an account?');
    for (const one of buttons) one.click();
    expect(opened).toEqual({ questions: 2, stages: 1 });
    expect(bridge.rule).toHaveBeenNthCalledWith(1, '/work/clinic', [{ id: 'q1', answer: 'Yes' }]);
  });

  it('does not say that nothing waits when one thing does', async () => {
    const place = { stage: 0 };
    for (const more of [
      { pending: [{ agreement: { place, box: 'one', command: ['npm'] } }] },
      { pending: [{ signature: { place, box: 'one' } }] },
      { isToSign: true },
    ]) {
      const { sections } = await show(more);
      expect(sections['Waiting on you'], JSON.stringify(more)).toHaveLength(1);
      expect(sections['Waiting on you']).not.toContain('Nothing.');
      TestBed.resetTestingModule();
    }
  });

  it('leads to the screens of the batch', async () => {
    const screens = { place: { batch: 'slots' }, box: 'screens', images: 4 };
    const { fixture, page, sections } = await show({ pending: [{ screens }] });
    expect(sections['Waiting on you']).toEqual(['4 screenshots for you to look at']);
    const opened = vi.fn();
    fixture.componentInstance.openScreens.subscribe(opened);
    page.querySelector<HTMLButtonElement>('.ask-acts button')?.click();
    expect(opened).toHaveBeenCalledOnce();
  });

  it('leads to the decision records to accept, once they are ready', async () => {
    const records = { place: { stage: 3 }, box: 'decisions', count: 4 };
    const { fixture, page, sections } = await show({ pending: [{ records }] });
    expect(sections['Waiting on you']).toEqual(['4 decision records wait for you to accept them.']);
    const opened = vi.fn();
    fixture.componentInstance.openRecords.subscribe(opened);
    page.querySelector<HTMLButtonElement>('.ask-acts button')?.click();
    expect(opened).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();
    const early = await show({ pending: [{ records: { ...records, early: true } }] });
    expect(early.sections['Waiting on you']).toEqual(['Nothing.']);
  });

  it('leads to a change of decision, and does not count a batch that was dropped', async () => {
    const change = { path: 'docs/adr/0009-zones.md', number: '0009', title: 'Zones' };
    const batches = [
      { id: 'base', status: 'done' as const },
      { id: 'slots', status: 'dropped' as const },
      { id: 'notes', status: 'reopened' as const },
    ];
    const { fixture, page, sections } = await show({ stage: 4, batches, pending: [{ change }] });
    expect(sections['Waiting on you']).toEqual([
      'A change of decision waits for you: nothing moves before you accept it.',
    ]);
    expect(sections.Done).toContain('Batches done: 1 of 2, the last one base.');
    expect(sections.Next?.join(' ')).toContain('notes');
    expect(sections.Next?.join(' ')).not.toContain('slots');
    const opened = vi.fn();
    fixture.componentInstance.openRecords.subscribe(opened);
    page.querySelector<HTMLButtonElement>('.ask-acts button')?.click();
    expect(opened).toHaveBeenCalledOnce();
  });

  it('leads to the delivery record, to make then to sign', async () => {
    for (const [isMade, text] of [
      [false, 'The delivery record waits for you to make it.'],
      [true, 'The delivery record waits for you to read and sign it.'],
    ] as const) {
      const delivery = { place: { stage: 5 }, box: isMade ? 'read' : 'made', isMade };
      const { fixture, page, sections } = await show({ stage: 5, pending: [{ delivery }] });
      expect(sections['Waiting on you']).toEqual([text]);
      const opened = vi.fn();
      fixture.componentInstance.openDelivery.subscribe(opened);
      page.querySelector<HTMLButtonElement>('.ask-acts button')?.click();
      expect(opened).toHaveBeenCalledOnce();
      TestBed.resetTestingModule();
    }
  });

  it('says what became of their answer', async () => {
    const { bridge, fixture, page, sections } = await show({}, [], 'en', true);
    expect(sections['Waiting on you']?.[0]).toContain('The agent is told as soon as');
    bridge.rule.mockResolvedValue('changed');
    await TestBed.inject(Requests).rule('/work/clinic', [{ id: 'q1', answer: 'Yes' }]);
    await fixture.whenStable();
    expect(page.querySelector('[role=alert]')?.textContent).toContain('has changed since it was shown');
  });

  it('is read again for each project, and says when it cannot be', async () => {
    const { bridge, page, read } = await show({});
    bridge.where.mockRejectedValue(new Error('damaged'));
    await read('/work/other', '[role=alert]');
    expect(bridge.where).toHaveBeenLastCalledWith('/work/other');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('cannot be read');
    expect(page.querySelector('section')).toBeNull();
  });

  it('speaks French', async () => {
    const { sections } = await show({ stage: 1, boxes: [box('plan')] }, [], 'fr');
    expect(sections).toEqual({
      État: ["En attente d'un message de vous : l'agent a fini son tour."],
      "J'attends de vous": ['Rien.'],
      Fait: ['1 étape signée.'],
      'La suite': ['À prouver : Le plan.', expect.stringMatching(/^Puis l'étape 2, /)],
    });
  });
});
