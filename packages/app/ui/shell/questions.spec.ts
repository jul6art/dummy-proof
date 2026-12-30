import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Asked, Signing } from '../../electron/api';
import { BRIDGE } from './preferences';
import { QuestionsPage } from './questions-page';
import { Requests } from './requests';
import { Terminals } from './terminals';
import { WaitingBanner } from './waiting-banner';

const question = (id: string, more: object = {}) => ({
  id,
  question: {
    text: `<b>${id}</b> without an account?`,
    options: ['Yes', 'No'],
    recommended: 'No',
    why: 'It is safer',
    ...more,
  },
});
const waiver = {
  id: 'w1',
  waiver: {
    place: { stage: 0 },
    why: 'The tool is broken',
    box: {
      id: 'lint',
      label: { en: 'Lint and types' },
      status: 'empty',
      expects: { type: 'command', command: ['lint'], prints: 'ok' },
      last: {
        at: '2026-01-09T10:00:00.000Z',
        reason: 'exit-code',
        exitCode: 2,
        expected: { type: 'command' },
      },
    },
  },
};

@Component({
  imports: [QuestionsPage, WaitingBanner],
  template: `
    <dp-waiting-banner path="/work/clinic" (open)="opened = opened + 1" (openSigning)="signing = signing + 1" (openChoice)="choosing = choosing + 1" (openRecords)="reading = reading + 1" (openScreens)="looking = looking + 1" (openDelivery)="delivering = delivering + 1" (openRule)="keeping = keeping + 1" (openStages)="staging = staging + 1" />
    @if (requests.asked().waiting.length > 0) {
      <dp-questions-page path="/work/clinic" />
    }
  `,
})
class Host {
  opened = 0;
  signing = 0;
  choosing = 0;
  reading = 0;
  looking = 0;
  delivering = 0;
  keeping = 0;
  staging = 0;
  readonly requests = inject(Requests);
}

async function show(waiting: object[], isHeld = false, more: object = {}) {
  let now = { waiting, isHeld, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 } as unknown as Asked;
  const found = {
    at: '',
    status: 'asked',
    rule: { from: 'docs/adr/0002.md', words: 'No slot in the past' },
    turns: [],
  };
  const proven = { ...found, proof: { file: 'src/a.ts', line: 12 }, expected: 'It is refused' };
  const bridge = {
    findings: vi.fn(async () => ['F-1', 'F-2', 'F-3'].map((id) => ({ ...proven, id }))),
    asked: vi.fn(async () => now),
    signStage: vi.fn(async (): Promise<Signing> => 'signed'),
    rule: vi.fn(async () => {
      now = { waiting: [], isHeld: true, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 };
      return 'kept';
    }),
    answerWaiver: vi.fn(async () => 'kept' as const),
    output: async () => undefined,
    readSettings: async () => ({ theme: 'dark', language: 'en' }),
    onSession: () => {},
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  const fixture = TestBed.createComponent(Host);
  const page = fixture.nativeElement as HTMLElement;
  const read = async () => {
    await TestBed.inject(Requests).read('/work/clinic');
    await fixture.whenStable();
  };
  await read();
  const banner = page.querySelector<HTMLElement>('.banner');
  const button = (name: string, from: ParentNode | null = page) => {
    const found = [...(from?.querySelectorAll('button') ?? [])].find(
      (one) => one.textContent?.trim().replace(/\s+/g, ' ') === name,
    );
    if (!found) throw new Error(`No button: ${name}`);
    return found;
  };
  const press = async (name: string, from?: ParentNode | null) => {
    button(name, from).click();
    await fixture.whenStable();
  };
  const pick = async (rank: number, group = 0) => {
    const radios = page.querySelectorAll('fieldset')[group]?.querySelectorAll<HTMLInputElement>('input');
    radios?.[rank]?.click();
    await fixture.whenStable();
  };
  const write = async (text: string) => {
    const area = page.querySelector('textarea');
    if (!area) throw new Error('No field');
    area.value = text;
    area.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const set = (waiting: object[]) => {
    now = { waiting, isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 } as unknown as Asked;
    return read();
  };
  return { banner, bridge, button, fixture, page, pick, press, set, write };
}

describe('the page of the questions', () => {
  it('shows them all, the recommended option marked and none chosen', async () => {
    const { banner, page, button } = await show([question('q1'), question('q2'), question('q3')]);
    expect(page.querySelectorAll('fieldset')).toHaveLength(3);
    const first = page.querySelector('fieldset');
    expect(first?.querySelector('legend')?.textContent).toBe('<b>q1</b> without an account?');
    expect(page.querySelector('.ask b')).toBeNull();
    const options = [...(first?.querySelectorAll('.choice') ?? [])].map((one) =>
      one.textContent?.trim().replace(/\s+/g, ' '),
    );
    expect(options).toEqual(['Yes', 'NoRecommended', 'Another answer']);
    expect(page.querySelector('.ask')?.textContent).toContain('It is safer');
    expect(page.querySelectorAll('input:checked')).toHaveLength(0);
    expect(page.querySelector('.round')?.textContent).toContain('0 of 3 answered');
    expect(button('Record the rulings').disabled).toBe(true);
    expect(banner?.textContent).toContain('Waiting for you: 3 questions');
  });

  it('has the ones on the findings of the review answered there, and not in the banner that says less', async () => {
    const options = ['Correct it', 'All is well'];
    const findings = { batch: 'slots', ids: ['F-1'], leave: options[1] };
    const { banner } = await show([question('q1', { options, recommended: options[0], findings })]);
    const names = [...(banner?.querySelectorAll('button') ?? [])].map((one) => one.textContent?.trim());
    expect(names).toEqual(['Answer']);
  });

  it('has the ones on the points of a report answered there too, and says which option takes them out', async () => {
    const options = ['Correct it', 'Leave it'];
    const points = { batch: 'corrections-1', ids: ['P-1', 'P-3'], leave: options[1] };
    const { banner, page } = await show([question('q1', { options, recommended: options[0], points })]);
    const names = [...(banner?.querySelectorAll('button') ?? [])].map((one) => one.textContent?.trim());
    expect(names).toEqual(['Answer']);
    const shown = [...page.querySelectorAll('.choice')].map((one) => one.textContent);
    expect(shown[1]).toContain('Takes out of the batch: P-1, P-3');
    expect(shown.filter((one) => one?.includes('Takes out'))).toHaveLength(1);
  });

  it.each([
    ['whatever the agent named', ['logo', 'home page']],
    ['once, when the agent named it too', ['home page', 'nothing']],
  ])('has the person able to say that there is nothing to draw, %s', async (_, options) => {
    const about = { options, recommended: options[0], about: 'mockups' };
    const { banner, bridge, page, pick, press } = await show([question('q1', about)]);
    // What it brings is on the page, and not in the banner.
    expect(banner?.textContent).not.toContain('Nothing to draw');
    const names = [...page.querySelectorAll('.choice')].map((one) => one.textContent?.trim());
    expect(names.filter((name) => name?.includes('Nothing to draw'))).toHaveLength(1);
    expect(page.textContent).toContain('The stage closes without a mockup.');
    await pick(names.findIndex((name) => name?.includes('Nothing to draw')));
    await press('Record the rulings');
    expect(bridge.rule).toHaveBeenCalledExactlyOnceWith('/work/clinic', [{ id: 'q1', answer: 'nothing' }]);
  });

  it('says which option lets the findings of the review go, in its own words', async () => {
    const options = ['Correct it', 'All is well'];
    const findings = { batch: 'slots', ids: ['F-1', 'F-3'], leave: options[1] };
    const { bridge, page } = await show([question('q1', { options, recommended: options[0], findings })]);
    expect(bridge.findings).toHaveBeenCalledWith('/work/clinic', { batch: 'slots' });
    // What it speaks of is there, in the words of the review, and nothing else that it found.
    await vi.waitFor(() => expect(page.querySelectorAll('.ask .sheet-findings li')).toHaveLength(2));
    const listed = page.querySelector('.sheet-findings')?.textContent;
    for (const words of ['F-1', 'F-3', 'No slot in the past', 'src/a.ts:12']) expect(listed).toContain(words);
    expect(listed).not.toContain('F-2');
    const shown = [...page.querySelectorAll('.choice')].map((one) => one.textContent);
    expect(shown[1]).toContain('Lets go, without a correction: F-1, F-3');
    expect(shown.filter((one) => one?.includes('Lets go'))).toHaveLength(1);
  });

  it('writes out a letter that looks like another one in a command, which choosing it agrees to', async () => {
    const options = ['npm run "test all"', 'n\u0440m test'];
    const about = { options, recommended: options[0], field: 'testCommand' };
    const { bridge, page, pick, press } = await show([question('q1', about), question('q2', about)]);
    const shown = [...page.querySelectorAll('.ask .choice-text')].map((one) => one.textContent);
    expect(shown.slice(0, 2)).toEqual(['npm run "test all"', 'n\\u{440}m test']);
    await pick(1);
    await press('Record the rulings');
    // The engine is given the words as they are.
    expect(bridge.rule).toHaveBeenCalledWith('/work/clinic', [{ id: 'q1', answer: options[1] }]);
  });

  it('shows the values of the identity sheet in words, and what it means to keep the documents out', async () => {
    const { banner, bridge, page, pick, press } = await show([
      question('q1', { options: ['repository', 'local'], recommended: 'repository', field: 'documents' }),
      question('q2', { options: ['en', 'en, pt-BR'], recommended: 'en', field: 'interfaceLanguages' }),
    ]);
    const [documents, languages] = [...page.querySelectorAll('.ask')].map((one) => one.textContent);
    expect(documents).toContain('Out of the repository, on this computer');
    for (const said of ['holds the code alone', 'brings the code back', 'clones the repository']) {
      expect(documents).toContain(said);
      expect(languages).not.toContain(said);
    }
    expect(languages).toContain('English, Brazilian Portuguese');
    // Whatever the agent says that it asks for.
    expect(languages).toContain('under "Languages of the interface"');
    // The engine is given the value, not its words.
    await pick(1);
    bridge.rule.mockResolvedValueOnce('exists');
    await press('Record the rulings');
    expect(bridge.rule).toHaveBeenLastCalledWith('/work/clinic', [{ id: 'q1', answer: 'local' }]);
    expect(page.querySelector('[role=alert]')?.textContent).toContain('Git says something else already');
    expect(banner?.textContent).toContain('2 questions');
  });

  it('waits for what the person says they have: they choose it before they answer', async () => {
    let readings: object[] = [];
    let tell = (_path: string) => {};
    const chooseReading = vi.fn(async () => {
      readings = [{ path: '../model', as: 'model', state: 'open' }];
      return 'kept' as const;
    });
    const more = {
      chooseReading,
      readings: async () => readings,
      onProject: (listener: (path: string) => void) => {
        tell = listener;
      },
      listProjects: async () => [],
    };
    const about = { options: ['none', 'model'], recommended: 'none', field: 'reads' };
    const { bridge, button, fixture, page, pick, press } = await show([question('q1', about)], false, more);
    expect(page.textContent).toContain('Yes, my house rules');
    expect(page.textContent).toContain('The agent starts from the rules that come with the app.');
    expect(page.textContent).not.toContain('Another answer');
    expect(page.querySelector('dp-readings')).toBeNull();
    await pick(0);
    expect(button('Record the rulings').disabled).toBe(false);
    await pick(2);
    expect(button('Record the rulings').disabled).toBe(true);
    await press('Choose a model project');
    await vi.waitFor(() => expect(button('Record the rulings').disabled).toBe(false));
    expect(chooseReading).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'model', 'folder');
    // Closed meanwhile, there is nothing to take after any more.
    readings = [];
    tell('/work/clinic');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(button('Record the rulings').disabled).toBe(true);
    });
    await pick(0);
    await press('Record the rulings');
    expect(bridge.rule).toHaveBeenLastCalledWith('/work/clinic', [{ id: 'q1', answer: 'none' }]);
  });

  it('has each license to choose from, whichever the agent named', async () => {
    const about = { options: ['MIT', 'own'], recommended: 'MIT', field: 'license' };
    const { banner, bridge, page, pick, press } = await show([question('q1', about)]);
    // Two of them are named, and there are seven: it is not a question of two buttons.
    expect(banner?.querySelectorAll('button')).toHaveLength(1);
    const options = [...page.querySelectorAll('.choice')].map((one) => one.textContent);
    expect(options).toHaveLength(7);
    expect(options[0]).toContain('MITAnybody can use it');
    expect(options[0]).toContain('Recommended');
    expect(page.textContent).not.toContain('Another answer');
    expect(page.querySelectorAll('.license-links a')).toHaveLength(5);
    await pick(3);
    await press('Record the rulings');
    expect(bridge.rule).toHaveBeenLastCalledWith('/work/clinic', [{ id: 'q1', answer: 'AGPL-3.0' }]);
  });

  it('has the documents answered on the page, where their meaning is', async () => {
    const about = { options: ['repository', 'local'], recommended: 'repository', field: 'documents' };
    const { banner } = await show([question('q1', about)]);
    expect(banner?.textContent).not.toContain('Out of the repository');
    expect(banner?.querySelector('button')?.textContent).toContain('Answer');
  });

  it('draws what a terminal would obey, or what turns a text around', async () => {
    const hostile = 'Yes\u202e?\u001b[2J';
    const { banner, page } = await show([
      question('q1', { text: hostile, options: [hostile, 'No'], recommended: hostile, why: hostile }),
    ]);
    for (const one of ['legend', '.choice', '.hint']) {
      expect(page.querySelector(`.ask ${one}`)?.textContent, one).toContain('Yes');
    }
    expect(banner?.textContent).toContain('Yes');
    for (const one of ['\u202e', '\u001b']) expect(page.textContent).not.toContain(one);
  });

  it('records what was answered in one time, in the words of the person', async () => {
    const { bridge, button, page, pick, press, write } = await show([
      question('q1'),
      question('q2'),
      question('q3'),
    ]);
    await pick(0);
    await pick(2, 2);
    // Their own answer is not there until they have written it.
    expect(page.querySelector('.round')?.textContent).toContain('1 of 3 answered');
    await write('  ');
    expect(page.querySelector('.round')?.textContent).toContain('1 of 3 answered');
    await write(' Only the vets\n');
    expect(page.querySelector('.round')?.textContent).toContain('2 of 3 answered');
    expect(button('Record the rulings').disabled).toBe(false);
    await press('Record the rulings');
    expect(bridge.rule).toHaveBeenCalledExactlyOnceWith('/work/clinic', [
      { id: 'q1', answer: 'Yes' },
      { id: 'q3', answer: ' Only the vets\n' },
    ]);
  });

  it('keeps what was begun when another question comes, or when the page is left', async () => {
    const { page, pick, set, write } = await show([question('q1'), question('q2')]);
    await pick(2);
    await write('Only the vets');
    await set([question('q1'), question('q2'), question('q4')]);
    expect(page.querySelector('.round')?.textContent).toContain('1 of 3 answered');
    await set([]);
    expect(page.querySelector('fieldset')).toBeNull();
    await set([question('q1')]);
    expect(page.querySelector('textarea')?.value).toBe('Only the vets');
  });

  it('says of a file that something in it looks like a key', async () => {
    const about = { place: { stage: 0 }, why: 'It is a sample', file: 'src/a.ts', files: ['src/a.ts'] };
    const { page } = await show([{ id: 'w1', waiver: { ...about, secret: ['src/a.ts:3'] } }]);
    const card = page.querySelector('dp-waiver-card');
    expect(card?.textContent).toContain('The agent says that this is no key');
    expect(card?.textContent).toContain('looks like a key or a password (src/a.ts:3)');
  });

  it('gives a waiver with what failed, and leaves the decision to the person', async () => {
    const { bridge, button, page, press, write } = await show([waiver]);
    const card = page.querySelector('dp-waiver-card');
    expect(card?.textContent).toContain('The agent asks you to waive a box');
    expect(card?.textContent).toContain('Lint and types');
    expect(card?.textContent).toContain('the command failed, with the code 2');
    expect(card?.textContent).toContain('The tool is broken');
    // There is no round to record.
    expect(page.querySelector('.round')).toBeNull();
    expect(bridge.answerWaiver).not.toHaveBeenCalled();
    expect(page.querySelector('textarea')?.value).toBe('The tool is broken');
    await write(' ');
    expect(button('Waive').disabled).toBe(true);
    await write('I checked by hand');
    const seen = waiver.waiver.box.last.at;
    await press('Waive');
    expect(bridge.answerWaiver).toHaveBeenLastCalledWith('/work/clinic', 'w1', seen, 'I checked by hand');
    await press('Do not waive');
    expect(bridge.answerWaiver).toHaveBeenLastCalledWith('/work/clinic', 'w1', seen, undefined);
  });

  it('signs a waiver with the words of the person, whatever the agent does while they write', async () => {
    const { bridge, page, press, set, write } = await show([waiver]);
    await write('I checked by hand');
    // Read again, it is another object and the same request.
    await set([structuredClone(waiver), question('q1')]);
    expect(page.querySelector('dp-waiver-card textarea')).toHaveProperty('value', 'I checked by hand');
    await set([]);
    await set([structuredClone(waiver)]);
    await press('Waive');
    const seen = waiver.waiver.box.last.at;
    expect(bridge.answerWaiver).toHaveBeenLastCalledWith('/work/clinic', 'w1', seen, 'I checked by hand');
  });

  it('answers to who has no proof what all the dummies say, and lets the box go all the same', async () => {
    const { bridge, page, press, write } = await show([waiver]);
    const said = () => page.querySelector('dp-waiver-card [role=status]')?.textContent;
    expect(said()).toBeUndefined();
    await write('Trust me!');
    expect(said()).toBe('That is what all the dummies say.');
    await press('Waive');
    const seen = waiver.waiver.box.last.at;
    // The wink is written nowhere: the reason is the one that they gave, as they gave it.
    expect(bridge.answerWaiver).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'w1', seen, 'Trust me!');
  });

  it('names each file that a waiver is for, and not only their folder', async () => {
    const files = (file: string, files: string[]) => ({
      id: 'w2',
      waiver: { place: { stage: 0 }, why: 'The generator needs them', file, files },
    });
    const { page, set } = await show([files('src', ['src/a.ts', 'src/\u202eb.ts'])]);
    const list = () => [...page.querySelectorAll('.waived-files li')].map((one) => one.textContent?.trim());
    expect(list()).toEqual(['src/a.ts', expect.stringMatching(/^src\/[^\u202e]+b\.ts$/)]);
    expect(page.querySelector('dp-waiver-card')?.textContent).toContain('Files that changed there: 2.');
    await set([files('src/a.ts', ['src/a.ts'])]);
    expect(list()).toEqual([]);
    // A folder of one file is not that file.
    await set([files('src', ['src/a.ts'])]);
    expect(list()).toEqual(['src/a.ts']);
  });

  it('says when nothing was recorded, and why', async () => {
    const { bridge, page, pick, press } = await show([question('q1')], false, {
      rule: vi.fn(async () => 'changed'),
    });
    await pick(0);
    await press('Record the rulings');
    expect(page.querySelector('.asks-side [role=alert]')?.textContent).toContain(
      'has changed since it was shown',
    );
    bridge.rule.mockRejectedValue(new Error('disk full'));
    await press('Record the rulings');
    expect(page.querySelector('.asks-side [role=alert]')?.textContent).toContain('could not be recorded');
  });
});

describe('the line of what waits', () => {
  it('has the two answers of a closed question, and says when the agent will know', async () => {
    const { banner, bridge, button, page, press } = await show([question('q1')]);
    expect(banner?.querySelector('strong')?.textContent).toBe(
      'Waiting for you: <b>q1</b> without an account?',
    );
    // The recommended one stands out, wherever it is, and by a word too.
    expect(button('No Recommended', banner).classList).toContain('button-primary');
    expect(button('Yes', banner).classList).not.toContain('button-primary');
    await press('Yes', banner);
    expect(bridge.rule).toHaveBeenCalledExactlyOnceWith('/work/clinic', [{ id: 'q1', answer: 'Yes' }]);
    expect(page.querySelector('.banner')?.textContent).toContain('The agent is told as soon as');
    expect(banner?.querySelector('button')).toBeNull();
  });

  it('shows the answer that was refused among the others, on its own question', async () => {
    const { bridge, page, pick, press, write } = await show([
      question('q1'),
      { ...question('q2'), question: { ...question('q2').question, field: 'conversation' } },
    ]);
    await pick(0, 0);
    await pick(2, 1);
    // What can be written there is said before it is refused.
    const cards = () => [...page.querySelectorAll('.ask')].map((one) => one.textContent ?? '');
    expect(cards()[1]).toContain('A language, by its name or its code');
    await write('all of them');
    bridge.rule.mockResolvedValueOnce({ question: 'q2', why: 'damaged' } as never);
    const seen = vi.fn();
    HTMLElement.prototype.scrollIntoView = seen;
    onTestFinished(
      () => Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView') as unknown as undefined,
    );
    await press('Record the rulings');
    expect(seen).toHaveBeenCalledOnce();
    const refused = 'This is not something this field can hold.';
    expect(cards()[0]).not.toContain(refused);
    expect(cards()[1]).toContain(refused);
    expect(page.querySelector('.asks-side [role=alert]')?.textContent).toContain(
      'One answer cannot be taken',
    );
    // They write another one: it is not the one that was refused.
    await write('French');
    expect(cards()[1]).not.toContain(refused);
  });

  it('gives the keyboard back once the answer has left the screen, and not before', async () => {
    const { bridge } = await show([question('q1')]);
    const resume = vi.spyOn(TestBed.inject(Terminals), 'resume').mockImplementation(() => {});
    const reads: ((asked: Asked) => void)[] = [];
    bridge.asked.mockImplementation(() => new Promise((done) => reads.push(done)));
    const requests = TestBed.inject(Requests);
    const ruled = requests.rule('/work/clinic', [{ id: 'q1', answer: 'Yes' }]);
    await vi.waitFor(() => expect(reads).toHaveLength(1));
    // The file has changed too, and is read again before the first answer comes.
    void requests.read('/work/clinic');
    reads[0]?.({ waiting: [], isHeld: true, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 });
    await new Promise((done) => setTimeout(done));
    expect(requests.asked().waiting).toHaveLength(1);
    expect(resume).not.toHaveBeenCalled();
    reads[1]?.({ waiting: [], isHeld: true, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 });
    await ruled;
    expect(requests.asked().waiting).toEqual([]);
    expect(resume).toHaveBeenCalledExactlyOnceWith('/work/clinic');
  });

  it('calls the person to what they sign, once nothing else is asked', async () => {
    const { banner, bridge, fixture, press, set } = await show([question('q1'), question('q2')]);
    const toSign = ['inventory', 'specs'].map((box) => ({ place: { stage: 1 }, box }));
    const waits = (waiting: object[], boxes = toSign, toChoose = 0, toAccept = 0, toChange = 0) => {
      bridge.asked.mockImplementation(
        async () =>
          ({ waiting, isHeld: false, toSign: boxes, toChoose, toAccept, toChange }) as unknown as Asked,
      );
      return set(waiting);
    };
    await waits([question('q1'), question('q2')]);
    expect(banner?.textContent).toContain('Waiting for you: 2 questions, 2 signatures');
    await press('Answer', banner);
    expect(fixture.componentInstance.opened).toBe(1);
    await waits([]);
    expect(banner?.textContent).toContain('Waiting for you: 2 signatures');
    await press('Read and sign', banner);
    expect(fixture.componentInstance.signing).toBe(1);
    await waits([], toSign.slice(1));
    expect(banner?.textContent).toContain('Waiting for you: 1 signature');
    // What is chosen comes before what is signed: it is made from it.
    await waits([], toSign.slice(1), 3);
    expect(banner?.textContent).toContain('Waiting for you: 3 choices of mockups, 1 signature');
    await press('See the proposals', banner);
    expect(fixture.componentInstance.choosing).toBe(1);
    await waits([], [], 0, 1);
    expect(banner?.textContent).toContain('Waiting for you: 1 decision record to accept');
    await waits([], [], 0, 4);
    expect(banner?.textContent).toContain('Waiting for you: 4 decision records to accept');
    await press('See the decision records', banner);
    expect(fixture.componentInstance.reading).toBe(1);
    await waits([], [], 0, 0, 2);
    expect(banner?.textContent).toContain('Waiting for you: 2 changes of decision to read');
    await waits([], [], 0, 0, 1);
    expect(banner?.textContent).toContain('Waiting for you: a change of decision to read');
    await press('See the decision records', banner);
    expect(fixture.componentInstance.reading).toBe(2);
    const see = async (images: number) => {
      bridge.asked.mockImplementation(async () => ({
        ...{ waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 },
        toSee: { batch: 'slots', images },
      }));
      await set([]);
    };
    await see(1);
    expect(banner?.textContent).toContain('Waiting for you: your eyes on 1 screenshot of the batch slots');
    await see(4);
    expect(banner?.textContent).toContain('Waiting for you: your eyes on 4 screenshots of the batch slots');
    await press('See the screens', banner);
    expect(fixture.componentInstance.looking).toBe(1);
    // The record is made, then read and signed, on the same page: its signature is not one more document.
    for (const [toDeliver, text] of [
      ['make', 'the delivery record to make'],
      ['sign', 'the delivery record to read and sign'],
    ] as const) {
      bridge.asked.mockImplementation(async () => ({
        ...{ waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 },
        toDeliver,
      }));
      await set([]);
      expect(banner?.textContent).toContain(`Waiting for you: ${text}`);
      await press('Open the delivery record', banner);
    }
    expect(fixture.componentInstance.delivering).toBe(2);
    // Nothing else says it on this tab: the stage is ready, and stays there as long as nobody signs it.
    bridge.asked.mockImplementation(async () => ({
      ...{ waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 },
      stageToSign: { stage: 0, print: 'p1' },
    }));
    await set([]);
    expect(banner?.textContent).toContain('Waiting for you: stage 0 is ready, sign it to go on');
    await press('See its proofs', banner);
    expect(fixture.componentInstance.staging).toBe(1);
    // Signed from there, as it was shown. What was not taken says why, and can be pressed again.
    bridge.signStage.mockResolvedValueOnce('changed');
    await press('Sign and move to stage 1', banner);
    expect(bridge.signStage).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'p1');
    expect(banner?.querySelector('[role=alert]')?.textContent).toContain('has changed since it was shown');
    await press('Sign and move to stage 1', banner);
    expect(bridge.signStage).toHaveBeenCalledTimes(2);
    expect(banner?.querySelector('[role=alert]')).toBeNull();
    for (const [toKeep, text] of [
      [1, 'a rule to read'],
      [2, '2 rules to read'],
    ] as const) {
      bridge.asked.mockImplementation(async () => ({
        ...{ waiting: [], isHeld: false, toSign: [], toChoose: 0, toAccept: 0, toChange: 0 },
        toKeep,
      }));
      await set([]);
      expect(banner?.textContent).toContain(`Waiting for you: ${text}`);
      await press('Read the rule', banner);
    }
    expect(fixture.componentInstance.keeping).toBe(2);
    await waits([], []);
    expect(banner?.hidden).toBe(true);
  });

  it('leads to the page for anything else', async () => {
    const { banner, fixture, press, set } = await show([question('q1', { options: ['A', 'B', 'No'] })]);
    expect(banner?.textContent).toContain('Waiting for you: 1 question');
    await press('Answer', banner);
    expect(fixture.componentInstance.opened).toBe(1);
    await set([question('q1', { options: ['No', 'Yes, but only for the ones who came before'] })]);
    expect(banner?.textContent).toContain('1 question');
    await set([question('q1'), question('q2'), waiver]);
    expect(banner?.textContent).toContain('Waiting for you: 2 questions, 1 waiver');
    await set([]);
    expect(banner?.hidden).toBe(true);
  });
});

describe('in a project that goes on by itself', () => {
  const taken = (id: string) => ({ ...question(id), taken: 'No' });

  it('nothing waits for the person, and they can answer all the same', async () => {
    const { banner, page, set } = await show([question('One'), question('Two')], false, {});
    expect(banner?.textContent).toContain('Waiting for you: 2 questions');
    await set([]);
    expect(banner?.hidden).toBe(true);
    expect(page.querySelector('dp-questions-page')).toBeNull();
  });

  it('waits for them all the same on the question that only they can answer, in two buttons', async () => {
    const one = question('q1') as { question: object };
    const online = { text: 'Do we put it online?', options: ['yes', 'no'], recommended: 'yes' };
    const waiting = [
      { ...one, question: { ...one.question, ...online, field: 'goesOnline' }, isLeftToThem: true },
    ];
    const now = { waiting, isHeld: true, toSign: [], toChoose: 0, toAccept: 0, toChange: 0, goesAlone: true };
    const { banner } = await show([], false, { asked: async () => now });
    expect(banner?.textContent).toContain('Waiting for you: Do we put it online?');
    const acts = [...(banner?.querySelectorAll('button') ?? [])].map((act) => act.textContent?.trim());
    expect(acts.slice(0, 2)).toEqual([expect.stringMatching(/^Yes/), 'No, or I see to it']);
  });

  it('says what it goes on with', async () => {
    const now = {
      waiting: [],
      isHeld: true,
      toSign: [],
      toChoose: 0,
      toAccept: 0,
      toChange: 0,
      goesAlone: true,
      taken: [taken('One'), taken('Two')],
    } as unknown as Asked;
    const rule = vi.fn(async () => 'kept' as const);
    const { banner, page } = await show([], false, { asked: async () => now, rule });
    expect(banner?.textContent).toContain('The project goes on with 2 choices of the agent.');
    expect([...(banner?.querySelectorAll('button') ?? [])].map((one) => one.textContent?.trim())).toEqual([
      'See and change',
    ]);
    expect(page.querySelector('dp-questions-page')).toBeNull();

    const fixture = TestBed.createComponent(QuestionsPage);
    fixture.componentRef.setInput('path', '/work/clinic');
    let isLeft = false;
    fixture.componentInstance.back.subscribe(() => {
      isLeft = true;
    });
    await fixture.whenStable();
    const asks = fixture.nativeElement as HTMLElement;
    expect(asks.querySelectorAll('.ask').length).toBe(2);
    expect(asks.textContent).toContain('The project goes on with this for now: No');
    // Only what they answer is said to be theirs.
    asks.querySelector<HTMLInputElement>('input[type=radio]')?.click();
    await fixture.whenStable();
    const record = [...asks.querySelectorAll('button')].find((one) => /Record/.test(one.textContent ?? ''));
    record?.click();
    await vi.waitFor(() => expect(isLeft).toBe(true));
    expect(rule).toHaveBeenCalledWith('/work/clinic', [{ id: 'One', answer: 'Yes' }]);
  });
});
