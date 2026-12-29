import { TestBed } from '@angular/core/testing';
import type { Outcome, RefusedAnswer, WithoutSeen } from '../../electron/api';
import { BRIDGE } from './preferences';
import { WithoutPage } from './without-page';

const at = '2026-01-09T10:00:00.000Z';
const all = [
  {
    id: 'q-1',
    at,
    stage: 0,
    answer: {
      id: 'q-1',
      question: {
        text: '<b>Without</b> an account?',
        options: ['Yes', 'No'],
        recommended: 'Yes',
        why: 'The brief says so',
      },
      ruling: { id: 'R-1', answer: 'Yes' },
    },
  },
  { id: 'kit', at, stage: 0, kit: { files: ['README.md', 'LICENSE'] } },
  { id: 'stage 0', at, stage: 0, passed: { print: 'p0' } },
  { id: 'stage 1', at, stage: 1, passed: { print: 'p1' } },
  { id: 'mockup home', at, stage: 2, mockup: { element: 'home', name: 'Home page', kept: ['Two columns'] } },
  {
    id: 'record docs/adr/0001.md',
    at,
    stage: 3,
    instead: 'A list',
    record: { path: 'docs/adr/0001.md', number: '0001', title: 'The slots', isChange: false },
  },
  { id: 'screens base', at, stage: 4, screens: { batch: 'base' } },
] as WithoutSeen['all'];

async function show(first: WithoutSeen, more: object = {}) {
  let seen = first;
  const bridge = {
    without: vi.fn(async () => seen),
    rule: vi.fn(async (): Promise<Outcome | RefusedAnswer> => 'kept'),
    wantInstead: vi.fn(async (): Promise<Outcome> => 'kept'),
    signLate: vi.fn(async (): Promise<Outcome> => 'kept'),
    setPace: vi.fn(async (_: string, waits: boolean): Promise<Outcome> => {
      seen = { ...seen, waits };
      return 'kept';
    }),
    listProjects: async () => [],
    onProject: () => {},
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
    onSession: () => {},
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  const fixture = TestBed.createComponent(WithoutPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  await fixture.whenStable();
  await vi.waitFor(() => expect(page.querySelector('.toggle')).toBeTruthy());
  const press = async (name: string, from: ParentNode = page) => {
    const one = [...from.querySelectorAll('button')].find(
      (button) => (button.getAttribute('aria-label') ?? button.textContent)?.trim() === name,
    );
    if (!one) throw new Error(`No button: ${name}`);
    one.click();
    await fixture.whenStable();
  };
  const card = (title: string) => {
    const one = page.querySelector(`.ask[aria-label="${title}"]`);
    if (!one) throw new Error(`No card: ${title}`);
    return one;
  };
  const write = async (words: string) => {
    const area = page.querySelector('textarea') as HTMLTextAreaElement;
    area.value = words;
    area.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  return { bridge, card, fixture, page, press, write };
}

it('lists what was decided without the person, by stage, as text', async () => {
  const { page, card } = await show({ waits: false, all, unsigned: [0, 1] });
  expect(page.querySelector('.round-count')?.textContent).toBe('7 choices made without you');
  expect([...page.querySelectorAll('.without-stage > .overline')].map((one) => one.textContent)).toEqual([
    'Stage 0 · Kickoff',
    'Stage 1 · Planning',
    'Stage 2 · Mockups',
    'Stage 3 · Breakdown',
    'Stage 4 · Development',
  ]);
  expect(page.querySelector('b')).toBeNull();
  const question = card('<b>Without</b> an account?');
  expect(question.textContent).toContain('What was kept: Yes');
  expect(question.textContent).toContain('Why: The brief says so');
  expect(card('The files the project starts with').textContent).toContain('README.md, LICENSE');
  expect(card('The look of “Home page”').textContent).toContain('What was kept: Two columns');
  expect(card('The slots').textContent).toContain('You want: A list');
});

it('has another option taken, or says in their words what they want', async () => {
  const { bridge, card, fixture, page, press, write } = await show({ waits: false, all, unsigned: [] });
  await press('Change: <b>Without</b> an account?');
  const question = card('<b>Without</b> an account?');
  const save = () =>
    [...question.querySelectorAll('button')].find((one) => one.textContent?.trim() === 'Save my choice');
  expect(save()?.disabled).toBe(true);
  question.querySelectorAll<HTMLInputElement>('input[type=radio]')[1]?.click();
  await fixture.whenStable();
  await press('Save my choice', question);
  expect(bridge.rule).toHaveBeenCalledWith('/work/clinic', [{ id: 'q-1', answer: 'No' }]);
  // It is closed once it is taken.
  await vi.waitFor(() => expect(question.querySelector('input')).toBeNull());

  await press('Change: The look of “Home page”');
  await write('Only one column');
  await press('Save my choice');
  expect(bridge.wantInstead).toHaveBeenCalledWith('/work/clinic', {
    id: 'mockup home',
    about: 'The look of “Home page”',
    words: 'Only one column',
  });
  await press('Change: The slots');
  await press('Leave it');
  expect(page.querySelector('textarea')).toBeNull();
});

it('says why a change was not taken, and keeps what they wrote', async () => {
  const { page, press, write } = await show(
    { waits: false, all, unsigned: [] },
    { wantInstead: async () => 'secret' as const },
  );
  await press('Change: The slots');
  await write('A key');
  await press('Save my choice');
  await vi.waitFor(() => expect(page.querySelector('.ask [role=alert]')?.textContent?.trim()).toBeTruthy());
  expect((page.querySelector('textarea') as HTMLTextAreaElement).value).toBe('A key');
});

it('signs one stage, or all the ones that are over', async () => {
  const { bridge, page, press } = await show({ waits: false, all, unsigned: [0, 1] });
  await press('Sign this stage', page.querySelectorAll('.without-stage')[1] as Element);
  expect(bridge.signLate).toHaveBeenLastCalledWith('/work/clinic', [{ stage: 1, print: 'p1' }]);
  await press('Sign all the stages that are over');
  expect(bridge.signLate).toHaveBeenLastCalledWith('/work/clinic', [
    { stage: 0, print: 'p0' },
    { stage: 1, print: 'p1' },
  ]);
});

it('has the project wait for them again', async () => {
  const { bridge, page, fixture } = await show({ waits: false, all: [], unsigned: [] });
  expect(page.textContent).toContain('Nothing was decided without you.');
  const toggle = page.querySelector<HTMLInputElement>('.toggle input');
  expect(toggle?.checked).toBe(false);
  toggle?.click();
  await fixture.whenStable();
  expect(bridge.setPace).toHaveBeenCalledWith('/work/clinic', true);
  expect(page.querySelector<HTMLInputElement>('.toggle input')?.checked).toBe(true);
});

it('says what the app put right by itself, with what was there before', async () => {
  const repaired = { repair: 'packs', field: 'packs', before: 'a small site, light' };
  const one = { id: `repair ${at}`, at, stage: 0, repaired } as WithoutSeen['all'][number];
  const { page } = await show({ waits: false, all: [one], unsigned: [] });
  const text = page.querySelector('.without-stage')?.textContent;
  expect(text).toContain('a small site');
  // It is done: there is nothing else to choose.
  expect(page.querySelector('.without-stage .ask input')).toBeNull();
});
