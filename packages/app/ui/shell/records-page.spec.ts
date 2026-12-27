import { TestBed } from '@angular/core/testing';
import type { Board, Change, DecisionRecord, Outcome } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { RecordsPage } from './records-page';

const ids = ['base', 'slots', 'booking', 'reminders'];
const record = (number: number, more: Partial<DecisionRecord> = {}): DecisionRecord => {
  const id = ids[number - 1] ?? '';
  return {
    path: `docs/adr/000${number}-${id}.md`,
    number: `000${number}`,
    title: `The <b>${id}</b>`,
    status: 'proposed',
    batch: id,
    needs: number > 1 ? [ids[number - 2] ?? ''] : [],
    tests: number,
    text: `# ADR-000${number}\n\nWhat ${id} is <script>alert(1)</script>`,
    print: `print-${number}`,
    ...more,
  };
};

async function show(records: DecisionRecord[], more: Partial<Board> = {}, outcome: Outcome = 'kept') {
  let now = records;
  let tell = (_path: string) => {};
  const bridge = {
    records: vi.fn(async (_path: string, picked: string[]): Promise<Board | undefined> => {
      const order = now.filter(({ path }) => picked.includes(path)).map(({ batch }) => batch ?? '');
      return { records: now, batches: ids, range: { order }, isAtWork: true, changes: [], ...more };
    }),
    acceptRecords: vi.fn(async (_path: string, marks: Record<string, string>): Promise<Outcome> => {
      if (outcome === 'kept')
        now = now.map((one) => (one.path in marks ? { ...one, status: 'accepted', print: 'another' } : one));
      return outcome;
    }),
    refuseChange: vi.fn(async (_path: string, marks: Record<string, string>, reason: string) => {
      if (outcome === 'kept')
        now = now.map((one) => (one.path in marks ? { ...one, status: 'refused', reason } : one));
      return outcome;
    }),
    runBatches: vi.fn(async (_path: string, _batches: string[]) => outcome),
    stopAfter: vi.fn(async (_path: string) => outcome),
    returnTo: vi.fn(async (_path: string, _batch: string, _undone: string[]) => outcome),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(RecordsPage);
  const over = vi.fn();
  fixture.componentInstance.over.subscribe(over);
  const started = vi.fn();
  fixture.componentInstance.started.subscribe(started);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const press = async (name: string) => {
    const found = [...page.querySelectorAll('button')].find((one) => one.textContent?.includes(name));
    if (!found) throw new Error(`No button: ${name}`);
    found.click();
    await settle();
  };
  const boxes = () => [...page.querySelectorAll<HTMLInputElement>('.records-list input')];
  const tick = async (row: number, shiftKey = false) => {
    boxes()[row]?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey }));
    await settle();
  };
  const rows = () =>
    [...page.querySelectorAll('.records-list li')].map((row) =>
      [...row.querySelectorAll('code, strong, .records-marks > *, .records-reason')]
        .map((one) => one.textContent?.trim())
        .join(' '),
    );
  const change = async (records: DecisionRecord[]) => {
    now = records;
    tell('/work/clinic');
    await settle();
  };
  return { bridge, page, over, started, settle, press, tick, boxes, rows, change };
}
const four = [record(1), record(2), record(3), record(4)];
/** At the development: every record is accepted, and some batches are done. */
const accepted = (done = 0) =>
  four.map((one, i) => ({ ...one, status: i < done ? ('done' as const) : ('accepted' as const) }));

describe('the board of the batches', () => {
  afterEach(() => document.body.replaceChildren());
  const free = { isAtWork: false, course: { next: [], again: [], returns: {} } };

  it('runs the ones that are ticked, in their order, and says which ones before', async () => {
    const { bridge, page, started, press, tick, boxes } = await show(accepted(1), free);
    // The one that is done is not run again.
    expect(boxes()).toHaveLength(3);
    const run = () => [...page.querySelectorAll('button')].at(-1);
    expect(run()?.textContent?.trim()).toBe('Run the batches that are ticked');
    expect(run()?.disabled).toBe(true);
    expect(page.textContent).toContain('They follow each other');
    await tick(0);
    expect(run()?.textContent?.trim()).toBe('Run batch 2');
    await tick(2);
    expect(run()?.textContent?.trim()).toBe('Run batches 2, 4');
    await tick(1);
    await press('Run batches 2 to 4');
    expect(bridge.runBatches).toHaveBeenCalledWith('/work/clinic', ['slots', 'booking', 'reminders']);
    expect(started).toHaveBeenCalled();
  });

  it('runs nothing while it still says the ones that were ticked before', async () => {
    const { bridge, page, tick, boxes, settle } = await show(accepted(1), free);
    await tick(0);
    const run = [...page.querySelectorAll('button')].at(-1);
    const { records } = bridge;
    let answer = () => {};
    const late = new Promise<void>((done) => {
      answer = done;
    });
    const read = records.getMockImplementation();
    records.mockImplementation(async (...given) => {
      await late;
      return read?.(...given);
    });
    boxes()[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    await new Promise((done) => setTimeout(done, 20));
    expect(run?.textContent?.trim()).toBe('Run batch 2');
    expect(run?.disabled).toBe(true);
    answer();
    await settle();
    expect(run?.textContent?.trim()).toBe('Run batches 2, 3');
    expect(run?.disabled).toBe(false);
  });

  it('runs none when one of them needs another first', async () => {
    const waits = { waits: [{ batch: 'booking', needs: ['slots'] }] };
    const { page, tick } = await show(accepted(1), { ...free, range: waits });
    await tick(1);
    expect(page.textContent).toContain('Batch 3 needs 2 first');
    expect([...page.querySelectorAll('button')].at(-1)?.disabled).toBe(true);
  });

  it('shows the batch at work, the ones that follow, and stops after this one', async () => {
    const course = { working: 'slots', next: ['booking', 'reminders'], again: [], returns: {} };
    const { bridge, page, press, boxes, rows, started } = await show(accepted(1), { ...free, course });
    expect(boxes()).toHaveLength(0);
    expect(rows()[1]).toBe('ADR 0002 The <b>slots</b> 2 tests after 1 Batch 2 in progress');
    expect(page.textContent).toContain('Batch 2 is in progress. Then: 3, 4.');
    await press('Stop after this one');
    expect(bridge.stopAfter).toHaveBeenCalledWith('/work/clinic');
    expect(started).not.toHaveBeenCalled();
  });

  it('returns to a batch once the person has read what it undoes', async () => {
    const course = { next: [], again: [], returns: { base: ['slots', 'booking', 'reminders'] } };
    const { bridge, page, press, started } = await show(accepted(4), { ...free, course });
    await press('ADR 0002');
    expect(page.textContent).not.toContain('Return to this batch');
    await press('Back to the list');
    await press('ADR 0001');
    await press('Return to this batch');
    expect(page.textContent).toContain('at the end of batch 1, in a new commit. To be done again: 2 to 4.');
    await press('Cancel');
    expect(page.textContent).not.toContain('To be done again');
    expect(bridge.returnTo).not.toHaveBeenCalled();
    await press('Return to this batch');
    await press('Return to batch 1');
    expect(bridge.returnTo).toHaveBeenCalledWith('/work/clinic', 'base', ['slots', 'booking', 'reminders']);
    expect(started).toHaveBeenCalled();
  });

  it('says why nothing went back', async () => {
    const course = { next: [], again: [], returns: { base: ['slots'] } };
    for (const [outcome, words] of [
      ['agent', 'The agent is at work'],
      ['not-committed', 'in no commit'],
      ['changed', 'changed'],
    ] as const) {
      TestBed.resetTestingModule();
      document.body.replaceChildren();
      const { page, press, started } = await show(accepted(2), { ...free, course }, outcome);
      await press('ADR 0001');
      await press('Return to this batch');
      await press('Return to batch 1');
      expect(page.querySelector('[role=alert]')?.textContent).toContain(words);
      expect(started).not.toHaveBeenCalled();
    }
  });
});

describe('the board of the decision records', () => {
  afterEach(() => document.body.replaceChildren());

  it('says of each one its number, its title, its tests, what it needs and its status', async () => {
    const statuses = ['done', 'accepted', 'proposed', 'proposed'] as const;
    const { page, rows } = await show([
      record(1, { path: 'docs/adr/0000-old.md', number: '0000', batch: '', needs: [], status: 'superseded' }),
      ...four.map((one, i) => ({ ...one, status: statuses[i] ?? 'proposed' })),
    ]);
    expect(rows()).toEqual([
      'ADR 0000 The <b>base</b> 1 test superseded',
      'ADR 0001 The <b>base</b> 1 test Batch 1 done',
      'ADR 0002 The <b>slots</b> 2 tests after 1 Batch 2 accepted',
      'ADR 0003 The <b>booking</b> 3 tests after 2 Batch 3 proposed',
      'ADR 0004 The <b>reminders</b> 4 tests after 3 Batch 4 proposed',
    ]);
    expect(page.querySelector('[role=status]')?.textContent).toBe('2 accepted · 2 proposed');
    // Nothing is ticked before the person does.
    expect(page.querySelectorAll('input:checked')).toHaveLength(0);
  });

  it('accepts what is ticked, with the mark of what is on screen, and nothing else', async () => {
    const { bridge, over, page, press, settle, tick } = await show(four);
    const accept = () => [...page.querySelectorAll('button')].at(-1);
    expect(accept()?.disabled).toBe(true);
    await tick(1);
    await tick(3);
    await press('Accept the 2 ticked');
    expect(bridge.acceptRecords).toHaveBeenCalledWith('/work/clinic', {
      [four[1]?.path ?? '']: 'print-2',
      [four[3]?.path ?? '']: 'print-4',
    });
    expect(page.querySelector('[role=status]')?.textContent).toBe('2 accepted · 2 proposed');
    expect(page.querySelectorAll('input:checked')).toHaveLength(0);
    expect(over).not.toHaveBeenCalled();
    page.querySelector<HTMLInputElement>('.records-all input')?.click();
    await settle();
    await press('Accept the 2 ticked');
    // The last one: the rest of the gate is what comes.
    expect(over).toHaveBeenCalledOnce();
  });

  it('ticks a range with the shift key, and says in which order its batches go', async () => {
    const { bridge, boxes, page, tick } = await show(four);
    await tick(1);
    await tick(3, true);
    expect(boxes().map((one) => one.checked)).toEqual([false, true, true, true]);
    expect(bridge.records).toHaveBeenLastCalledWith(
      '/work/clinic',
      four.slice(1).map(({ path }) => path),
    );
    expect(page.querySelector('.gate-why')?.textContent?.trim()).toBe('Batches in this order: 2, 3, 4.');
    await tick(1, true);
    expect(boxes().map((one) => one.checked)).toEqual([false, false, false, false]);
  });

  it('says why a range that skips a batch cannot run', async () => {
    const range = { waits: [{ batch: 'reminders', needs: ['booking'] }] };
    const { page, tick } = await show(four, { range });
    await tick(3);
    expect(page.querySelector('.gate-why')?.textContent).toContain('Batch 4 needs 3 first: tick it too.');
  });

  it('opens one to read it whole, runs nothing of it, and goes to the next one once it is accepted', async () => {
    const { bridge, page, press } = await show(four);
    await press('The <b>slots</b>');
    expect(page.querySelector('dp-document')?.textContent).toContain(
      'What slots is <script>alert(1)</script>',
    );
    expect(page.querySelector('script, b, a, img')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Decision records');
    await press('I have read it, and I accept it');
    expect(bridge.acceptRecords).toHaveBeenCalledWith('/work/clinic', { [four[1]?.path ?? '']: 'print-2' });
    // The first one that is left.
    expect(page.querySelector('dp-document')?.textContent).toContain('What base is');
    await press('Back to the list');
    expect(page.querySelectorAll('.records-list li')).toHaveLength(4);
  });

  it('says that a record has changed, and shows it as it is now', async () => {
    const { page, press, tick } = await show(four, {}, 'changed');
    await tick(0);
    await press('Accept the one that is ticked');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('has changed since it was shown');
    // What they had ticked stays ticked.
    expect(page.querySelectorAll('.records-list input:checked')).toHaveLength(1);
  });

  it('follows the agent, and accepts nothing when the stage is over', async () => {
    const { change, page, press, rows } = await show([], { isAtWork: false });
    expect(page.textContent).toContain('The agent has written none yet.');
    await change(four);
    expect(rows()).toHaveLength(4);
    expect(page.textContent).not.toContain('Accept');
    await press('The <b>slots</b>');
    expect(page.textContent).not.toContain('I accept');
  });
});

describe('a change of decision on the board', () => {
  afterEach(() => document.body.replaceChildren());
  const path = 'docs/adr/0009-zones.md';
  const text = '# A day has a time zone';
  const zones = record(1, {
    path,
    number: '0009',
    title: 'A day has a time zone',
    needs: [],
    text,
    print: 'print-9',
  });
  const { batch: _, ...alone } = zones;
  const change: Change = {
    path,
    number: '0009',
    title: 'A day has a time zone',
    print: 'print-9',
    replaces: [{ path: four[1]?.path ?? '' }, { path: four[0]?.path ?? '', part: 'A day is a <i>date</i>.' }],
    reopens: ['slots'],
    adds: ['zones'],
    drops: ['reminders'],
    specs: ['The day'],
    brings: ['docs/adr/0010-zones.md'],
    unnamed: ['booking'],
    goesBack: false,
    problems: [],
  };
  const brought = record(1, {
    path: 'docs/adr/0010-zones.md',
    number: '0010',
    title: 'The zones',
    print: 'print-10',
  });
  const { batch: __, ...its } = brought;
  const board = { isAtWork: false, course: { next: [], again: [], returns: {} } };

  it('is read with all that it does, and accepted with the records it brings', async () => {
    const { bridge, page, press, boxes, started } = await show([...accepted(2), alone, its], {
      ...board,
      changes: [change],
    });
    // It is not ticked with others: it is read.
    expect(boxes()).toHaveLength(2);
    await press('A day has a time zone');
    expect([...page.querySelectorAll('.change-does li')].map((one) => one.textContent)).toEqual([
      'Replaces ADR 0002.',
      'Replaces one decision of ADR 0001: A day is a <i>date</i>.',
      'To do again, with every box of the gate: batch 2 (slots).',
      'New batches: zones.',
      'Not made any more: batch 4 (reminders).',
      'Sections of the specs to write again, and that you sign again: The day.',
      'Accepted with it: ADR 0010.',
    ]);
    expect(page.querySelector('i')).toBeNull();
    expect(page.querySelector('.change-unnamed')?.textContent).toContain('not named: batch 3.');
    await press('Read ADR 0010');
    // The record of a batch it adds has no button of its own.
    expect(page.textContent).not.toContain('I accept it');
    await press('Back to the list');
    await press('A day has a time zone');
    await press('I have read it, and I accept it');
    expect(bridge.acceptRecords).toHaveBeenCalledWith('/work/clinic', {
      [path]: 'print-9',
      'docs/adr/0010-zones.md': 'print-10',
    });
    // The agent has the specs and the tests to write.
    expect(started).toHaveBeenCalledOnce();
  });

  it('is refused with a reason, and stays on the board with it', async () => {
    const { bridge, page, press, rows, started } = await show([...accepted(2), alone, its], {
      ...board,
      changes: [change],
    });
    await press('A day has a time zone');
    await press('Refuse it');
    // One thing to do at a time.
    expect(page.textContent).not.toContain('I accept it');
    const confirm = () =>
      [...page.querySelectorAll('button')].find((one) => one.textContent?.includes('Refuse this change'));
    const area = page.querySelector('textarea');
    if (!area) throw new Error('No field for the reason');
    const say = async (words: string) => {
      area.value = words;
      area.dispatchEvent(new Event('input'));
      await new Promise((done) => setTimeout(done));
    };
    for (const [words, isOff] of [
      ['', true],
      ['  ', true],
      ['a'.repeat(401), true],
      ['We stay on <b>local</b> days', false],
    ] as const) {
      await say(words);
      await new Promise((done) => setTimeout(done, 20));
      expect(confirm()?.disabled, words.slice(0, 10)).toBe(isOff);
      expect(page.textContent?.includes('400 characters at most')).toBe(words.length > 400);
    }
    await press('Refuse this change');
    expect(bridge.refuseChange).toHaveBeenCalledWith(
      '/work/clinic',
      { [path]: 'print-9', 'docs/adr/0010-zones.md': 'print-10' },
      'We stay on <b>local</b> days',
    );
    expect(bridge.acceptRecords).not.toHaveBeenCalled();
    expect(started).toHaveBeenCalledOnce();
    expect(page.textContent).toContain('You refused it: We stay on <b>local</b> days');
    await press('Back to the list');
    expect(rows().filter((row) => row?.includes('We stay on'))).toEqual([
      expect.stringMatching(/^ADR 0009 A day has a time zone .*refused We stay on <b>local<\/b> days$/),
      expect.stringMatching(/^ADR 0010 .*refused We stay on <b>local<\/b> days$/),
    ]);
    expect([...page.querySelectorAll('.records-over')].map((one) => one.textContent)).toContain(
      'A day has a time zone',
    );
  });

  it('is refused too when the agent has to put it right, but where the refusal is written', async () => {
    const read = async (problems: Change['problems']) => {
      TestBed.resetTestingModule();
      const { page, press } = await show([...accepted(2), alone], {
        ...board,
        changes: [{ ...change, problems }],
      });
      await press('A day has a time zone');
      return page.textContent ?? '';
    };
    expect(await read([{ why: 'number', about: 'ADR-0009' }])).toContain('Refuse it');
    expect(await read([{ why: 'unsaid', about: 'Status' }])).not.toContain('Refuse it');
    expect(await read([{ why: 'unsaid', about: 'Statut' }])).not.toContain('Refuse it');
  });

  it('says what stops it, and cannot be accepted before the agent has put it right', async () => {
    const problems: Change['problems'] = [
      { why: 'unsaid', about: 'Drops' },
      { why: 'unplaced', about: 'slots' },
    ];
    const nothing = { replaces: [], reopens: [], adds: [], drops: [], specs: [], brings: [], unnamed: [] };
    const { page, press } = await show([...accepted(2), alone], {
      ...board,
      changes: [{ ...change, ...nothing, goesBack: true, problems }],
    });
    await press('A day has a time zone');
    expect([...page.querySelectorAll('.change-does li')].map((one) => one.textContent)).toEqual([
      'The project goes back to the development.',
      'The line “Drops” does not say what it does, nor that it does nothing.',
      'Its record is replaced, and nothing is said of the batch slots.',
    ]);
    expect(page.textContent).not.toContain('I accept it');
  });

  it('shows what replaces what, and the batches to do again', async () => {
    const records = accepted(3).map((one, i) =>
      i === 1 ? { ...one, status: 'superseded' as const, replacedBy: [path] } : one,
    );
    const { page, press, rows, boxes, tick } = await show(
      [...records, { ...zones, batch: 'slots', status: 'accepted', needs: ['base'] }],
      { ...board, course: { ...board.course, again: ['slots'] } },
    );
    expect(rows()[1]).toBe(
      'ADR 0002 The <b>slots</b> 2 tests after 1 Batch 2 replaced by ADR 0009 superseded',
    );
    expect(rows()[4]).toBe('ADR 0009 A day has a time zone 1 test after 1 Batch 2 to do again');
    expect(page.querySelector('.records-over')?.textContent).toBe('The <b>slots</b>');
    // It can be started like the ones that were never done.
    expect(boxes()).toHaveLength(2);
    await tick(1);
    expect([...page.querySelectorAll('button')].at(-1)?.textContent?.trim()).toBe('Run batch 2');
    await press('The <b>slots</b>');
    await press('Read ADR 0009');
    expect(page.querySelector('dp-document')?.textContent).toContain('A day has a time zone');
  });
});
