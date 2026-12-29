import { TestBed } from '@angular/core/testing';
import type { DefectSeen, DefectSent, Outcome } from '../../electron/api';
import { DefectPage } from './defect-page';
import { BRIDGE, Preferences } from './preferences';

const report: NonNullable<DefectSeen['report']> = {
  at: '2026-12-29T19:00:00.000Z',
  title: 'An answer is not <b>recorded</b>',
  area: 'Questions and quick buttons',
  happened: 'The app says no.',
  expected: 'It is recorded.',
  steps: '1. Ask\n2. Answer',
  stage: 'Stage 0',
  hidden: 2,
};
const versions = { version: '0.1.0', system: 'macOS 27.0', agent: 'Claude Code 2.1.355' };
const correction = {
  folder: '/work/copy',
  title: 'Keep the commas',
  about: 'It was cut.',
  proof: '1 red, then 412 green',
  branch: 'fix/commas',
};

async function show(seen: Partial<DefectSeen>, more: object = {}, language: 'en' | 'fr' = 'en') {
  const bridge = {
    defect: vi.fn(async () => ({ versions, ...seen })),
    sendDefect: vi.fn(async (): Promise<DefectSent> => 'opened'),
    leaveDefect: vi.fn(async (): Promise<Outcome> => 'kept'),
    correctDefect: vi.fn(async (): Promise<Outcome | undefined> => 'kept'),
    answerCorrection: vi.fn(async (): Promise<Outcome> => 'kept'),
    listProjects: async () => [],
    onProject: () => {},
    readSettings: async () => ({ theme: 'dark', language }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(DefectPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  const over = vi.fn();
  fixture.componentInstance.over.subscribe(over);
  const page = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const press = async (name: string) => {
    const found = [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === name);
    if (!found) throw new Error(`No button: ${name}`);
    found.click();
    await settle();
  };
  const write = async (label: string, words: string) => {
    const named = [...page.querySelectorAll('label')].find((one) => one.textContent?.trim() === label);
    const field = page.querySelector(`#${named?.htmlFor}`) as HTMLInputElement;
    field.value = words;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  return { bridge, over, page, press, write };
}

describe('a defect of the app, before it is reported', () => {
  it('is read whole, corrected, and sent by the person from their browser', async () => {
    const { bridge, over, page, press, write } = await show({ report });
    const fields = [...page.querySelectorAll<HTMLInputElement>('input, textarea')].map(({ value }) => value);
    expect(fields).toEqual([report.title, report.happened, report.expected, report.steps]);
    for (const words of ['Dummy-Proof 0.1.0, macOS 27.0, Claude Code 2.1.355', 'Stage 0', 'addresses): 2.'])
      expect(page.textContent).toContain(words);
    expect(document.activeElement?.textContent).toContain('Something is wrong in Dummy-Proof');
    await write('What was expected', 'In my words.');
    await press('Open the page on GitHub');
    const { at: _, hidden: __, ...sent } = report;
    expect(bridge.sendDefect).toHaveBeenCalledWith('/work/clinic', { ...sent, expected: 'In my words.' });
    expect(page.querySelector('[role=status]')?.textContent).toContain('open in your browser');
    expect(over).not.toHaveBeenCalled();
    await press('Back');
    expect(over).toHaveBeenCalled();
  });

  it('says when the text is to be pasted, and when something in it goes nowhere', async () => {
    const copied = await show({ report }, { sendDefect: async () => 'copied' }, 'fr');
    await copied.press('Ouvrir la page sur GitHub');
    expect(copied.page.querySelector('[role=status]')?.textContent).toContain('collez-le');
    TestBed.resetTestingModule();
    const { page, press } = await show({ report }, { sendDefect: async () => 'secret' });
    await press('Open the page on GitHub');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('key');
    expect(page.querySelector('[role=status]')).toBeNull();
  });

  it('can be left, or given to the agent in a folder that they choose', async () => {
    const { bridge, over, press } = await show({ report });
    await press('Do not report it');
    expect(bridge.leaveDefect).toHaveBeenCalledWith('/work/clinic');
    await press('Have the agent correct it');
    expect(bridge.correctDefect).toHaveBeenCalledWith('/work/clinic');
    expect(over).toHaveBeenCalledTimes(2);
    TestBed.resetTestingModule();
    // They gave it up, then chose the folder of the project.
    const correctDefect = vi.fn(async (): Promise<Outcome | undefined> => undefined);
    const other = await show({ report }, { correctDefect });
    await other.press('Have the agent correct it');
    expect(other.page.querySelector('[role=alert]')).toBeNull();
    correctDefect.mockResolvedValue('outside');
    await other.press('Have the agent correct it');
    expect(other.page.querySelector('[role=alert]')?.textContent).toContain('not the one of your project');
    expect(other.over).not.toHaveBeenCalled();
  });

  it('says that the page is private when somebody could use it', async () => {
    const { page } = await show({ report: { ...report, isSecurity: true, hidden: 0 } }, {}, 'fr');
    expect(page.textContent).toContain('la page qui s’ouvre est privée'.replace('’', "'"));
    expect(page.textContent).toContain("Rien de votre projet n'y est");
  });
});

describe('the correction of a defect', () => {
  it('is read with its proof, and nothing leaves before the person says so', async () => {
    const { bridge, page, press } = await show({ correction, report });
    for (const words of Object.values(correction)) expect(page.textContent).toContain(words);
    expect(page.querySelector('input')).toBeNull();
    expect(bridge.answerCorrection).not.toHaveBeenCalled();
    await press('Have it sent');
    expect(bridge.answerCorrection).toHaveBeenCalledWith('/work/clinic', true);
    await press('Do not send it');
    expect(bridge.answerCorrection).toHaveBeenLastCalledWith('/work/clinic', false);
  });

  it('is not there any more once it is over', async () => {
    const { page } = await show({}, {}, 'fr');
    expect(page.textContent).toContain("Il n'y a plus rien à signaler.");
  });
});
