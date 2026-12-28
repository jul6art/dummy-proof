import { TestBed } from '@angular/core/testing';
import type { Keeping, Outcome, RuleAnswered, RuleSeen } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { RememberPage } from './remember-page';

const before = '# Clinic\n\nWhat it is.\n';
const rule: RuleSeen = {
  text: 'I told you: <b>never</b> translate it',
  scope: 'project',
  rule: 'The footer signature is never translated.',
  file: 'CLAUDE.md',
  before,
  after: `${before}\n## Rules to keep\n\n- The footer signature is never translated.\n`,
  line: 7,
  print: 'print-1',
};
const box: RuleSeen['box'] = {
  id: 'footer-signature',
  label: { en: 'The signature is not translated', fr: 'La signature n’est pas traduite' },
  expects: { type: 'command', command: ['npm', 'run', 'check signature'], prints: '0 wrong' },
};

async function show(keeping: Keeping | undefined, more: object = {}, language: 'en' | 'fr' = 'en') {
  let now = keeping;
  const bridge = {
    keeping: vi.fn(async (_path: string) => now),
    remember: vi.fn(async (_path: string, _remark: object): Promise<Outcome> => 'kept'),
    chooseRules: vi.fn(async (): Promise<Outcome | undefined> => undefined),
    answerRule: vi.fn(
      async (_path: string, { isKept }: { isKept: boolean }): Promise<RuleAnswered> =>
        isKept ? { outcome: 'kept', file: 'CLAUDE.md', line: 7 } : { outcome: 'kept' },
    ),
    listProjects: async () => [],
    onProject: () => {},
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(RememberPage);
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
  const button = (name: string) => {
    const found = [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === name);
    if (!found) throw new Error(`No button: ${name}`);
    return found;
  };
  const press = async (name: string) => {
    button(name).click();
    await settle();
  };
  const write = async (words: string) => {
    const field = page.querySelector('textarea') as HTMLTextAreaElement;
    field.value = words;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  const radio = (value: string) => page.querySelector(`input[value=${value}]`) as HTMLInputElement;
  const change = (next: Keeping | undefined) => {
    now = next;
  };
  const alert = () => page.querySelector('[role=alert]')?.textContent?.trim();
  const words = () => page.textContent?.replace(/\s+/g, ' ') ?? '';
  return { bridge, button, change, over, page, press, radio, settle, write, alert, words };
}

describe('what the person wants kept', () => {
  it('is sent with where it holds and whether they want a box, and nothing is sent without words', async () => {
    const { bridge, button, over, page, press, radio, words, write } = await show({ project: 'CLAUDE.md' });
    expect(page.querySelector('h2')?.textContent?.trim()).toBe('Keep as a rule');
    expect(words()).toContain('Will be written to CLAUDE.md');
    expect(button('Keep').disabled).toBe(true);
    // Nobody said where the ones for all of them go.
    expect(radio('all').disabled).toBe(true);
    expect(words()).toContain('Choose the document of your own rules first');
    await write('  ');
    expect(button('Keep').disabled).toBe(true);
    await write('Never translate the signature');
    page.querySelector<HTMLInputElement>('[role=switch]')?.click();
    await press('Keep');
    expect(bridge.remember).toHaveBeenCalledExactlyOnceWith('/work/clinic', {
      text: 'Never translate the signature',
      scope: 'project',
      wantsBox: false,
    });
    expect(over).toHaveBeenCalledOnce();
  });

  it('goes in the document of their own once they have named it', async () => {
    const chooseRules = vi.fn(async (): Promise<Outcome | undefined> => 'changed');
    const { alert, bridge, change, press, radio, words, write } = await show(
      { project: 'CLAUDE.md' },
      { chooseRules },
    );
    await press('Choose the document of my rules');
    expect(alert()).toMatch(/^This is not a text document/);
    chooseRules.mockImplementation(async () => 'outside');
    await press('Choose the document of my rules');
    expect(alert()).toMatch(/^This file is for a program/);
    expect(radio('project').checked).toBe(true);
    chooseRules.mockImplementation(async () => undefined);
    await press('Choose the document of my rules');
    expect(alert()).toBeUndefined();
    chooseRules.mockImplementation(async () => 'kept');
    change({ project: 'CLAUDE.md', own: '~/rules.md' });
    await press('Choose the document of my rules');
    expect(radio('all').checked).toBe(true);
    expect(words()).toContain('Will be written to ~/rules.md');
    await write('Answer in one line');
    await press('Keep');
    expect(bridge.remember.mock.calls[0]?.[1]).toMatchObject({ scope: 'all', wantsBox: true });
  });

  it('is still there when it could not be kept', async () => {
    const remember = vi.fn(async (): Promise<Outcome> => 'secret');
    const { alert, over, page, press, write } = await show({ project: 'CLAUDE.md' }, { remember });
    await write('The key is here');
    await press('Keep');
    expect(alert()).toBeTruthy();
    expect(over).not.toHaveBeenCalled();
    expect(page.querySelector('textarea')?.value).toBe('The key is here');
    await press('Cancel');
    expect(over).toHaveBeenCalledOnce();
  });
});

describe('the rule that the agent made of it', () => {
  it('is read where it goes, as text, and shows its file and its line once it is written', async () => {
    const { bridge, over, page, press, words } = await show({ project: 'CLAUDE.md', rule });
    expect(page.querySelector('blockquote')?.textContent).toBe(rule.text);
    const added = [...page.querySelectorAll('.line-added')].map((one) => one.textContent);
    expect(added).toContain('+ - The footer signature is never translated.');
    expect(page.querySelectorAll('.line-removed')).toHaveLength(0);
    expect(words()).toContain('CLAUDE.md, line 7');
    expect(words()).toContain('No program can prove this rule');
    await press('Write the rule');
    expect(bridge.answerRule).toHaveBeenCalledExactlyOnceWith('/work/clinic', {
      print: 'print-1',
      isKept: true,
      hasBox: false,
    });
    expect(page.querySelector('[role=status]')?.textContent).toBe(
      'The rule is written in CLAUDE.md, at line 7.',
    );
    expect(over).not.toHaveBeenCalled();
    await press('Back');
    expect(over).toHaveBeenCalledOnce();
  });

  it('has its box only when they want it, with the program that proves it', async () => {
    const { bridge, page, press, words } = await show({ project: 'CLAUDE.md', rule: { ...rule, box } });
    expect(words()).toContain('The signature is not translated');
    expect(page.querySelector('.remembering-proof code')?.textContent).toBe('npm run "check signature"');
    expect(words()).toContain('has to print “0 wrong”');
    page.querySelector<HTMLInputElement>('[role=switch]')?.click();
    await press('Write the rule');
    expect(bridge.answerRule.mock.calls[0]?.[1]).toMatchObject({ isKept: true, hasBox: false });
    TestBed.resetTestingModule();
    const file = { ...box, expects: { type: 'file', path: 'docs/style.md', contains: 'No inline' } } as const;
    const other = await show({ project: 'CLAUDE.md', rule: { ...rule, box: file } }, {}, 'fr');
    expect(other.words()).toContain('La signature n’est pas traduite');
    expect(other.words()).toContain('ce fichier doit contenir « No inline »');
    await other.press('Écrire la règle');
    expect(other.bridge.answerRule.mock.calls[0]?.[1]).toMatchObject({ isKept: true, hasBox: true });
  });

  it('is left, or read later', async () => {
    const { bridge, over, press } = await show({ project: 'CLAUDE.md', rule: { ...rule, box } });
    await press('Later');
    expect(over).toHaveBeenCalledOnce();
    expect(bridge.answerRule).not.toHaveBeenCalled();
    await press('Do not keep it');
    expect(bridge.answerRule.mock.calls[0]?.[1]).toEqual({ print: 'print-1', isKept: false, hasBox: false });
    expect(over).toHaveBeenCalledTimes(2);
  });

  it('is shown again when it is not the one that they read any more', async () => {
    const answerRule = vi.fn(async (): Promise<RuleAnswered> => ({ outcome: 'changed' }));
    const { alert, change, over, page, press } = await show({ project: 'CLAUDE.md', rule }, { answerRule });
    change({ project: 'CLAUDE.md', rule: { ...rule, line: 12, print: 'print-2' } });
    await press('Write the rule');
    expect(alert()).toMatch(/^Nothing was written/);
    expect(page.textContent).toContain('CLAUDE.md, line 12');
    expect(over).not.toHaveBeenCalled();
  });

  it('waits for the document of their own when it is not there any more', async () => {
    const chooseRules = vi.fn(async (): Promise<Outcome> => 'kept');
    const { change, page, press, words } = await show(
      { project: 'CLAUDE.md', isLost: true },
      { chooseRules },
    );
    expect(words()).toContain('is not there any more');
    change({ project: 'CLAUDE.md', own: '~/rules.md', rule: { ...rule, scope: 'all', file: '~/rules.md' } });
    await press('Choose the document of my rules');
    expect(page.textContent).toContain('~/rules.md, line 7');
  });

  it('says that the one it kept may be of another program', async () => {
    const strange = { project: 'CLAUDE.md', isStrange: true } as const;
    const { change, words, press } = await show(strange, { chooseRules: async () => 'kept' as const });
    expect(words()).toContain('the app cannot tell that it wrote its name');
    change({ project: 'CLAUDE.md', own: '~/rules.md' });
    await press('Choose the document of my rules');
    expect(words()).not.toContain('cannot tell');
  });

  it('says so of the one that a rule waits for', async () => {
    const { words } = await show({ project: 'CLAUDE.md', isStrange: true, isLost: true });
    expect(words()).toContain('the app cannot tell that it wrote its name');
    expect(words()).not.toContain('is not there any more');
  });
});
