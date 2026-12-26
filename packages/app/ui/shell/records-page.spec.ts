import { TestBed } from '@angular/core/testing';
import type { Board, DecisionRecord, Outcome } from '../../electron/api';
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
      return { records: now, batches: ids, range: { order }, isAtWork: true, ...more };
    }),
    acceptRecords: vi.fn(async (_path: string, marks: Record<string, string>): Promise<Outcome> => {
      if (outcome === 'kept')
        now = now.map((one) => (one.path in marks ? { ...one, status: 'accepted', print: 'another' } : one));
      return outcome;
    }),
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
      [...row.querySelectorAll('code, strong, .records-marks > *')]
        .map((one) => one.textContent?.trim())
        .join(' '),
    );
  const change = async (records: DecisionRecord[]) => {
    now = records;
    tell('/work/clinic');
    await settle();
  };
  return { bridge, page, over, settle, press, tick, boxes, rows, change };
}
const four = [record(1), record(2), record(3), record(4)];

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
