import { TestBed } from '@angular/core/testing';
import type { Checklist, GaugesSeen, Outcome, Signing } from '../../electron/api';
import { BRIDGE } from './preferences';
import { StagesPanel } from './stages-panel';

const at = new Date().toISOString();
const passed = {
  place: { stage: 3 },
  box: 'suite',
  at,
  passed: true,
  expected: { type: 'tests' },
  count: { tests: 12, failures: 0, errors: 0, skipped: 0 },
  command: ['npm', 'test'],
  seconds: 4,
  exitCode: 0,
  output: 'a1',
};
const gate = (more: object = {}): Checklist =>
  ({
    place: { stage: 3 },
    stage: 3,
    isAtWork: true,
    status: 'open',
    open: false,
    missing: ['plan'],
    strays: [],
    batchesLeft: 0,
    print: 'p1',
    boxes: [
      {
        id: 'suite',
        label: { en: 'The suite is green' },
        status: 'ticked',
        expects: { type: 'tests' },
        last: passed,
      },
      {
        id: 'plan',
        label: 'The plan <b>is</b> there',
        status: 'empty',
        expects: { type: 'file', path: 'plan.md' },
      },
    ],
    ...more,
  }) as unknown as Checklist;

async function panel(first: Checklist | undefined, more: object = {}) {
  let change = (_path: string) => {};
  let gauged = (_path: string) => {};
  const bridge = {
    checklist: vi.fn(async (_path: string, _stage?: number) => first),
    output: vi.fn(async (): Promise<string | undefined> => 'green'),
    signStage: vi.fn(async (): Promise<Signing> => 'signed'),
    listProjects: async () => [],
    smallBatches: async () => [],
    onProject: (listener: (path: string) => void) => {
      change = listener;
    },
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
    onSession: () => {},
    onGauges: (listener: typeof gauged) => {
      gauged = listener;
    },
    gauges: async (): Promise<GaugesSeen> => ({ stages: {} }),
    models: async () => ({ session: {}, stages: {}, roles: {}, work: 'sub-agents', isFree: false }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  const fixture = TestBed.createComponent(StagesPanel);
  fixture.componentRef.setInput('path', '/work/clinic');
  fixture.componentRef.setInput('stage', 3);
  const page = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => expect(page.querySelector('.gate')?.textContent?.trim()).toBeTruthy());
  const button = (name: string) => {
    const found = [...page.querySelectorAll('button')].find((one) => one.textContent?.includes(name));
    if (!found) throw new Error(`No button: ${name}`);
    return found;
  };
  const press = async (name: string) => {
    button(name).click();
    await fixture.whenStable();
  };
  return {
    bridge,
    button,
    gauge: () => gauged('/work/clinic'),
    change: () => change('/work/clinic'),
    fixture,
    page,
    press,
  };
}

describe('the gate of a stage', () => {
  it('counts what is proven, and says what is missing beside a signature that cannot be given', async () => {
    const { page, button } = await panel(gate());
    expect(page.textContent).toContain('1 of 2 boxes proven');
    expect(page.textContent).toContain('12 tests, 12 passed · just now');
    expect(button('Sign and move to stage 4').disabled).toBe(true);
    expect(page.querySelector('#gate-why')?.textContent).toContain(
      'one box is missing. The plan <b>is</b> there',
    );
    expect(page.querySelector('.gate b')).toBeNull();
  });

  it('says how a batch is worked on, and nothing of it for a stage', async () => {
    const batch = { id: '0003-booking-an-appointment', position: 3, count: 7 };
    for (const [work, words] of [
      ['sub-agents', 'Review: by another agent'],
      ['in-series', 'Review: in the same session'],
    ]) {
      const { page } = await panel(gate({ place: { batch: batch.id }, batch: { ...batch, work } }));
      expect(page.querySelector('.gate-title')?.textContent).toMatch(/Batch 3 · Booking an appointment/);
      expect(page.querySelector('.gate-way')?.textContent?.trim()).toBe(words);
      TestBed.resetTestingModule();
    }
    const { page } = await panel(gate());
    expect(page.querySelector('.gate-way')).toBeNull();
  });

  it('has what its stage has cost, and a dash until the agent says it', async () => {
    const gauges = vi.fn(async (): Promise<GaugesSeen> => ({ stages: { 2: 0.5, 3: 1.234 } }));
    const { page, gauge, fixture } = await panel(gate(), { gauges });
    const said = () => page.querySelector('.stage-cost')?.textContent?.trim();
    expect(said()).toBe('Estimated cost of stage 3: —');
    gauge();
    await fixture.whenStable();
    await vi.waitFor(() => expect(said()).toBe('Estimated cost of stage 3: $1.23'));
  });

  it('has the card of the project beside it, at the last two stages', async () => {
    const showcase = vi.fn(async () => undefined);
    const { fixture, page } = await panel(gate(), { showcase });
    expect(page.querySelector('dp-showcase-card')).toBeNull();
    fixture.componentRef.setInput('stage', 6);
    await fixture.whenStable();
    expect(page.querySelector('dp-showcase-card')).not.toBeNull();
    expect(showcase).toHaveBeenCalledWith('/work/clinic');
  });

  it('counts a box that was let go apart from the proven ones', async () => {
    const waiver = { at, by: 'the person', reason: 'Later' };
    const [suite, plan] = gate().boxes;
    const boxes = [suite, { ...plan, status: 'waived', waiver }];
    const { page, button } = await panel(gate({ open: true, missing: [], boxes }));
    expect(page.textContent).toContain('1 of 2 boxes proven');
    expect(page.textContent).toContain('waived by you: Later');
    expect(button('Sign and move').disabled).toBe(false);
  });

  it('is signed as it was shown, and says so when it has changed since', async () => {
    const signStage = vi.fn(async () => 'changed' as const);
    const { page, press } = await panel(gate({ open: true, missing: [] }), { signStage });
    await press('Sign and move to stage 4');
    expect(signStage).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'p1');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('has changed since it was shown');
  });

  it('is signed once for a button pressed twice, and says nothing of the second time', async () => {
    const signStage = vi.fn(async () => 'signed' as const);
    signStage
      .mockImplementationOnce(async () => 'signed')
      .mockRejectedValue(new Error('Not the one at work'));
    const { button, page } = await panel(gate({ open: true, missing: [] }), { signStage });
    const sign = button('Sign and move to stage 4');
    sign.click();
    sign.click();
    await vi.waitFor(() => expect(sign.disabled).toBe(false));
    expect(signStage).toHaveBeenCalledOnce();
    expect(page.querySelector('[role=alert]')).toBeNull();
  });

  it('says when the next stage cannot be opened, which reading the gate again would not change', async () => {
    const signStage = vi.fn(async () => 'no-pack' as const);
    const { page, press } = await panel(gate({ open: true, missing: [] }), { signStage });
    await press('Sign and move to stage 4');
    const said = page.querySelector('[role=alert]')?.textContent;
    expect(said).toContain('The next stage cannot be opened');
    expect(said).not.toContain('has changed');
  });

  it('says that nothing is signed when the signature could not be written', async () => {
    const signStage = vi.fn(async () => Promise.reject(new Error('Held by another program')));
    const { page, press } = await panel(gate({ open: true, missing: [] }), { signStage });
    await press('Sign and move to stage 4');
    const said = page.querySelector('[role=alert]')?.textContent;
    expect(said).toContain('could not be written');
    expect(said).not.toContain('next stage');
  });

  it('is not signed while there are batches to do, and says how many', async () => {
    const all = { open: true, missing: [], stage: 4, place: { stage: 4 } };
    const { bridge, button, change, page } = await panel(gate({ ...all, batchesLeft: 2 }));
    expect(button('Sign and move to stage 5').disabled).toBe(true);
    expect(page.querySelector('#gate-why')?.textContent).toContain('2 batches are not done yet');
    bridge.checklist.mockResolvedValue(gate({ ...all, batchesLeft: 1 }));
    change();
    await vi.waitFor(() => expect(page.textContent).toContain('One batch is not done yet'));
  });

  it('names the files that the stage does not allow', async () => {
    const { page, button } = await panel(gate({ missing: [], strays: ['src/a.ts'] }));
    expect(page.querySelector('.gate-strays')?.textContent).toContain('src/a.ts');
    expect(button('Sign and move').disabled).toBe(true);
  });

  it('is read again when the project changes, and keeps the proof that is open', async () => {
    const { bridge, change, page, press } = await panel(gate());
    await press('The suite is green');
    await vi.waitFor(() => expect(page.querySelector('.sheet-output')?.textContent).toBe('green'));
    bridge.checklist.mockResolvedValue(gate({ missing: [], open: true }));
    change();
    await vi.waitFor(() => expect(page.textContent).not.toContain('is missing'));
    expect(page.querySelector('.sheet')).not.toBeNull();
    expect(bridge.output).toHaveBeenCalledTimes(1);
  });

  it('shows the one of a stage behind, which cannot be signed, and comes back', async () => {
    const { bridge, page, press } = await panel(gate());
    bridge.checklist.mockResolvedValue(gate({ stage: 1, place: { stage: 1 }, isAtWork: false }));
    await press('Planning');
    expect(bridge.checklist).toHaveBeenLastCalledWith('/work/clinic', 1);
    await vi.waitFor(() =>
      expect(page.querySelector('h2:not(.overline)')?.textContent).toContain('Planning'),
    );
    expect(page.textContent).not.toContain('Sign and move');
    // What is ahead cannot be looked at.
    expect(page.querySelectorAll('.stage-pick')).toHaveLength(4);
    await press('Back to the gate at work');
    expect(bridge.checklist).toHaveBeenLastCalledWith('/work/clinic', undefined);
  });

  it('shows the last answer, not the last one to arrive', async () => {
    const { bridge, change, page } = await panel(gate());
    let late = (_gate: Checklist) => {};
    bridge.checklist.mockReturnValueOnce(new Promise((done) => (late = done)));
    change();
    await vi.waitFor(() => expect(bridge.checklist).toHaveBeenCalledTimes(2));
    bridge.checklist.mockResolvedValue(gate({ missing: ['suite', 'plan'] }));
    change();
    await vi.waitFor(() => expect(page.textContent).toContain('2 boxes are missing'));
    late(gate());
    await new Promise((done) => setTimeout(done, 20));
    expect(page.textContent).toContain('2 boxes are missing');
  });

  it('says that there is none, or that it cannot be read', async () => {
    const none = await panel(undefined);
    expect(none.page.textContent).toContain('no checklist yet');
    TestBed.resetTestingModule();
    const broken = await panel(gate(), { checklist: async () => Promise.reject(new Error('damaged')) });
    expect(broken.page.querySelector('[role=alert]')?.textContent).toContain('cannot be read');
  });
});

describe('the proof of a box', () => {
  it('says once what a tool found on a screen, whatever the widths and the themes that have it', async () => {
    const contrast = { rule: 'color-contrast', impact: 'serious', about: 'Text must have enough contrast' };
    const label = { rule: 'label', impact: 'critical', about: 'Form elements must have labels' };
    const on = (screen: string, device: string, more: object) => ({ screen, device, count: 1, ...more });
    const faults = [
      on('Agenda', 'desktop', { ...contrast, where: '.hint' }),
      on('Agenda', 'phone', { ...contrast, where: '.hint', count: 3 }),
      on('Agenda', 'phone', { ...label, where: '#day\u202e' }),
      on('Home', 'phone', { ...contrast, where: 'nav > a' }),
      on('Home', 'phone', { ...label, where: '' }),
      on('Terms', 'phone', { ...label, where: '', count: 2 }),
    ];
    const last = {
      at: '2026-12-27T10:00:00Z',
      passed: false,
      reason: 'faults-found',
      screens: ['Agenda', 'Home'],
    };
    const expects = { type: 'faults', tool: 'axe.js' };
    const access = { id: 'access', label: 'Nobody is kept out', status: 'empty', expects };
    const boxes = [
      { ...access, last: { ...last, expected: expects, faults } },
    ] as unknown as Checklist['boxes'];
    const { page, press } = await panel(gate({ boxes, missing: ['access'] }));
    expect(page.textContent).toContain('on Agenda, Home: color-contrast, label');
    await press('Nobody is kept out');
    const said = [...page.querySelectorAll('.sheet-faults li')].map((one) =>
      one.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(said).toEqual([
      'Text must have enough contrastcolor-contrast · Agenda, 3 times, first at .hint',
      'Form elements must have labelslabel · Agenda, at #day\ufffd',
      'Text must have enough contrastcolor-contrast · Home, at nav > a',
      'Form elements must have labelslabel · Home',
      'Form elements must have labelslabel · Terms, 2 times',
    ]);
  });

  it('names the tests that went away with their reasons, and the new ones, as texts', async () => {
    const expects = { type: 'tests', atLeast: 'last-batch' };
    const count = { tests: 12, failures: 0, errors: 0, skipped: 0 };
    const gone = {
      count: 3,
      tests: [{ name: 'old.js > <b>one</b>\u202e' }, { name: 'old.js > two', why: 'Its screen is gone' }],
    };
    const came = { count: 1, tests: [{ name: 'new.js > three' }] };
    const last = { at: '2026-12-31T10:00:00Z', passed: true, expected: expects, count, gone, came };
    const suite = { id: 'full-suite', label: 'The suite is green', status: 'ticked', expects, last };
    const { page, press } = await panel(gate({ boxes: [suite] as unknown as Checklist['boxes'] }));
    await press('The suite is green');
    const said = [...page.querySelectorAll('.sheet-tests')].map((one) => [
      one.querySelector('summary')?.textContent.trim(),
      ...[...one.querySelectorAll('li')].map((its) => its.textContent.replace(/\s+/g, ' ').trim()),
    ]);
    expect(said).toEqual([
      [
        'Tests of the last batch that no longer run (3)',
        'old.js > <b>one</b>\ufffdNo reason was given',
        'old.js > twoIts screen is gone',
        '1 more',
      ],
      ['New tests (1)', 'new.js > three'],
    ]);
    // What went away is read at once. What is new is there for who looks for it.
    expect([...page.querySelectorAll<HTMLDetailsElement>('.sheet-tests')].map(({ open }) => open)).toEqual([
      true,
      false,
    ]);
  });

  it('draws what a terminal would obey, and never reads it as a page', async () => {
    const output = vi.fn(async () => '\x1b[31mred\x1b[0m\r\n<script>alert(1)</script>\u202e\u061c\tend\r');
    const { page, press } = await panel(gate(), { output });
    await press('The suite is green');
    await vi.waitFor(() => expect(page.querySelector('.sheet-output')).not.toBeNull());
    expect(output).toHaveBeenCalledWith('/work/clinic', { stage: 3 }, 'suite');
    const said = page.querySelector('.sheet-output')?.textContent;
    expect(said).toBe('␛[31mred␛[0m\n<script>alert(1)</script>\ufffd\ufffd\tend␍');
    expect(page.querySelector('script')).toBeNull();
    expect(page.querySelector('.sheet')?.textContent).toContain('npm test');
  });

  it('lists what the review found: the rule, what shows it, and what was said since', async () => {
    const proven = { file: 'src/a.ts', line: 12 };
    const said = [
      { at: passed.at, by: 'developer', said: 'It looks at the day', proof: 'tests/a.ts:4' },
      { at: passed.at, by: 'review', said: 'It does' },
      { at: passed.at, by: 'person', said: 'Fine' },
    ];
    const rule = { from: 'docs/adr/0002-slots.md', words: 'No slot is <b>in the past</b>\u202e' };
    const found = { at: passed.at, rule, expected: 'A day before today is refused' };
    const all = [
      { ...found, id: 'F-1', status: 'closed', proof: proven, turns: said },
      {
        ...found,
        id: 'F-2',
        status: 'asked',
        proof: { command: 'npm test', printed: '1 failed' },
        turns: [],
      },
    ];
    const findings = vi.fn(async () => all);
    const last = { ...passed, passed: false, reason: 'open-findings', findings: ['F-2'], output: undefined };
    const box = { id: 'quality', label: 'The review', status: 'empty', expects: { type: 'review' }, last };
    const { page, press } = await panel(gate({ boxes: [box], missing: ['quality'] }), { findings });
    await press('The review');
    await vi.waitFor(() => expect(page.querySelectorAll('.sheet-findings li')).toHaveLength(2));
    const [first, second] = [...page.querySelectorAll('.sheet-findings li')].map((one) =>
      one.textContent?.replace(/\s+/g, ' '),
    );
    for (const words of [
      'F-1 · closed',
      'No slot is <b>in the past</b>\ufffd',
      '0002-slots.md',
      'src/a.ts:12',
    ])
      expect(first).toContain(words);
    for (const words of ['The agent: It looks at the day', 'The review: It does', 'You: Fine'])
      expect(first).toContain(words);
    for (const words of ['F-2 · waits for your answer', 'npm test', '1 failed', 'is refused'])
      expect(second).toContain(words);
    expect(page.querySelector('.sheet-findings b')).toBeNull();
  });

  it('writes out what a command or the name of a file would hide', async () => {
    const [suite, plan] = gate().boxes;
    const last = { ...passed, command: ['npm', 'te\u202est'], files: ['a\u202eb.md'] };
    const waits = { type: 'file', path: 'p\u202elan.md' };
    const boxes = [
      { ...suite, last },
      { ...plan, expects: waits },
    ];
    const { page, press } = await panel(gate({ boxes }));
    await press('The suite is green');
    expect(page.querySelector('.sheet')?.textContent).toContain('npm "te\\u{202e}st"');
    expect(page.textContent).toContain('a\ufffdb.md');
    expect(page.textContent).toContain('p\ufffdlan.md');
    expect(page.textContent).not.toContain('\u202e');
  });

  it('says that nothing was printed, that it is gone, or that nothing was tried', async () => {
    const output = vi.fn(async (): Promise<string | undefined> => '');
    const { page, press } = await panel(gate(), { output });
    await press('The suite is green');
    await vi.waitFor(() => expect(page.querySelector('.sheet')?.textContent).toContain('It printed nothing'));
    await press('The suite is green');
    expect(page.querySelector('.sheet')).toBeNull();
    output.mockResolvedValue(undefined);
    await press('The suite is green');
    await vi.waitFor(() =>
      expect(page.querySelector('.sheet')?.textContent).toContain('not on this computer'),
    );
    await press('The plan');
    expect(page.querySelector('.sheet')?.textContent).toContain('Nothing was tried yet');
  });
});

describe('a box to sign', () => {
  const signature = (status: string, isAtWork = true) => {
    const box = {
      id: 'specs',
      label: 'The specs',
      status,
      expects: { type: 'signature', of: ['docs/specs.md'] },
    };
    return gate({ boxes: [box], missing: status === 'empty' ? ['specs'] : [], isAtWork });
  };

  it('leads to the delivery record for its two boxes, and not to a list of files', async () => {
    const of = ['.dummy-proof/delivery'];
    const boxes = [
      { id: 'made', label: 'The record', status: 'empty', expects: { type: 'delivery' } },
      { id: 'read', label: 'It is read', status: 'empty', expects: { type: 'signature', of } },
    ];
    const { fixture, page, press } = await panel(gate({ boxes, missing: ['made', 'read'] }));
    const [read, opened] = [vi.fn(), vi.fn()];
    fixture.componentInstance.read.subscribe(read);
    fixture.componentInstance.delivery.subscribe(opened);
    for (const label of ['The record', 'It is read']) {
      await press(label);
      expect(page.textContent).not.toContain('Read and sign');
      await press('Open the delivery record');
      await press(label);
    }
    expect(opened).toHaveBeenCalledTimes(2);
    expect(read).not.toHaveBeenCalled();
  });

  it.each([
    ['empty', true, 'Read and sign'],
    ['ticked', true, 'Read it'],
    ['empty', false, 'Read it'],
  ])('leads to what is signed, %s and at work: %s', async (status, isAtWork, name) => {
    const { fixture, press } = await panel(signature(status, isAtWork));
    const read = vi.fn();
    fixture.componentInstance.read.subscribe(read);
    await press('The specs');
    await press(name);
    expect(read).toHaveBeenCalledExactlyOnceWith({ place: { stage: 3 }, box: 'specs' });
  });

  it('is not where the proposals are chosen: that box has its own page', async () => {
    const box = {
      id: 'choices',
      label: 'You kept one of each',
      status: 'empty',
      expects: { type: 'mockups', holds: 'choices' },
      last: {
        at: '2026-12-26T10:00:00.000Z',
        reason: 'not-chosen',
        elements: ['logo'],
        expected: { type: 'mockups', holds: 'choices' },
      },
    };
    const { fixture, page, press } = await panel(gate({ boxes: [box], missing: ['choices'] }));
    const look = vi.fn();
    fixture.componentInstance.look.subscribe(look);
    expect(page.textContent).toContain('nothing kept yet for: logo');
    await press('You kept one of each');
    await press('See the proposals');
    expect(look).toHaveBeenCalledOnce();
  });

  it('leads to the decision records from each box of the breakdown', async () => {
    const box = {
      id: 'decisions',
      label: 'You accepted each decision',
      status: 'empty',
      expects: { type: 'breakdown', holds: 'accepted' },
    };
    const { fixture, press } = await panel(gate({ boxes: [box], missing: ['decisions'] }));
    const records = vi.fn();
    fixture.componentInstance.records.subscribe(records);
    await press('You accepted each decision');
    await press('See the decision records');
    expect(records).toHaveBeenCalledOnce();
  });

  it('is the only one that leads there', async () => {
    const { button, press } = await panel(gate());
    await press('The suite is green');
    expect(() => button('Read')).toThrow();
  });
});

it('closes a stage by itself in a project that goes on alone, and has the ones behind signed later', async () => {
  const ready = gate({ open: true, missing: [], goesAlone: true });
  const { page } = await panel(ready);
  expect([...page.querySelectorAll('.gate-foot button')]).toEqual([]);
  expect(page.textContent).toContain('This stage closes by itself once all is proven.');
});

describe('the go-live', () => {
  const online = (more: object = {}) => gate({ place: { stage: 6 }, stage: 6, ...more });

  it('is passed with one press once they are sure, whatever its boxes say', async () => {
    const skipOnline = vi.fn(async (_path: string): Promise<Outcome> => 'kept');
    const { button, page, press } = await panel(online(), { skipOnline });
    expect(page.querySelector('.gate-skip')?.textContent).toContain('This stage is for who wants it');
    await press('Skip the go-live');
    expect(page.textContent).toContain('Nothing goes online from here');
    await press('Stay here');
    expect(skipOnline).not.toHaveBeenCalled();
    await press('Skip the go-live');
    await press('Skip it');
    expect(skipOnline).toHaveBeenCalledExactlyOnceWith('/work/clinic');
    expect(button('Skip the go-live').disabled).toBe(false);
  });

  it('says why it could not be passed', async () => {
    const skipOnline = vi.fn(async (): Promise<Outcome> => 'not-at-work');
    const { page, press } = await panel(online(), { skipOnline });
    await press('Skip the go-live');
    await press('Skip it');
    expect(page.querySelector('.gate-why .failed')?.textContent?.trim()).toBeTruthy();
  });

  it.each([
    ['at another stage', gate()],
    ['once its boxes are full', online({ open: true, missing: [] })],
    ['once it is behind', online({ isAtWork: false })],
  ])('has nothing to pass %s', async (_, seen) => {
    const { button } = await panel(seen);
    expect(() => button('Skip the go-live')).toThrow();
  });
});
