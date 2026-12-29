import { TestBed } from '@angular/core/testing';
import type { Kit, KitFile, Outcome } from '../../electron/api';
import { KitPage } from './kit-page';
import { BRIDGE, Preferences } from './preferences';

const file = (path: string, more: Partial<KitFile> = {}): KitFile => ({
  path,
  text: `# ${path}\n<b>Text</b>\n`,
  from: 'pack',
  state: 'new',
  ...more,
});
const license = file('LICENSE', { from: 'license' });
const ready: Kit = {
  files: [
    license,
    file('README.md', { state: 'changed', before: '# Mine\n' }),
    file('notes.md', { from: 'agent' }),
  ],
  license: 'Apache-2.0',
  message: 'Start the project',
  repository: 'own',
  isFirst: true,
  beside: ['docs/history.md'],
  print: 'print-1',
};

async function show(kit: Kit | undefined, more: object = {}, language: 'en' | 'fr' = 'en') {
  let now = kit;
  let tell = (_path: string) => {};
  const kept = async (): Promise<Outcome> => 'kept';
  const bridge = {
    kit: vi.fn(async (_path: string, _holder: string) => now),
    approveKit: vi.fn(kept),
    commitKit: vi.fn(kept),
    chooseLicense: vi.fn(kept),
    askAboutKit: vi.fn(async () => true),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(KitPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  const back = vi.fn();
  fixture.componentInstance.back.subscribe(back);
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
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
  const box = (path: string) =>
    [...page.querySelectorAll('input')].find(
      (one) => one.ariaLabel === `Approve ${path}`,
    ) as HTMLInputElement;
  const tick = async (path: string) => {
    box(path).click();
    await settle();
  };
  const write = async (label: string, words: string) => {
    const known = [...page.querySelectorAll('label')].find((one) => one.textContent === label);
    const field = page.querySelector<HTMLInputElement>(`#${known?.htmlFor}`);
    if (!field) throw new Error(`No field: ${label}`);
    field.value = words;
    field.dispatchEvent(new Event('input'));
    await settle();
  };
  const read = async (path: string) => {
    [...page.querySelectorAll<HTMLElement>('.starter-row button')]
      .find((one) => one.textContent?.includes(path))
      ?.click();
    await settle();
    return page.querySelector('.starter-text')?.textContent ?? '';
  };
  /** The agent proposed something else, or a file of the project changed. */
  const change = async (kit: Kit | undefined) => {
    now = kit;
    tell('/work/clinic');
    await settle();
  };
  return { back, box, bridge, button, change, page, press, read, tick, write };
}

afterEach(() => document.body.replaceChildren());

describe('the page of the starter kit', () => {
  it('shows each file, and what would change in one that is there', async () => {
    const { box, page, read } = await show(ready);
    expect(document.activeElement).toBe(page.querySelector('h2'));
    expect(page.querySelector('.starter-text')?.textContent).toContain('LICENSE · new file');
    const changed = await read('README.md');
    expect(changed).toContain('README.md · changes a file of yours');
    expect(changed).toContain('- # Mine');
    expect(changed).toContain('+ <b>Text</b>');
    expect(page.querySelector('.starter-text b')).toBeNull();
    expect(await read('notes.md')).toContain('in the words of the agent');
    // One of theirs is changed only when they say it.
    expect(['LICENSE', 'README.md', 'notes.md'].map((path) => box(path).checked)).toEqual([
      true,
      false,
      true,
    ]);
    expect(page.textContent).toContain('your brief and the state of the project (1)');
  });

  it('approves the files that are ticked, as they were shown, and commits with their message', async () => {
    const { back, bridge, press, tick, write } = await show(ready);
    await tick('README.md');
    await tick('notes.md');
    await write('Message of the first commit', ' first blood ');
    await press('Approve and commit');
    expect(bridge.approveKit).toHaveBeenCalledExactlyOnceWith('/work/clinic', {
      print: 'print-1',
      files: ['LICENSE', 'README.md'],
    });
    expect(bridge.commitKit).toHaveBeenCalledExactlyOnceWith('/work/clinic', ' first blood ');
    expect(back).toHaveBeenCalledOnce();
  });

  it('approves without committing, and says so', async () => {
    const { back, bridge, page, press } = await show(ready);
    await press('Approve without committing');
    expect(bridge.approveKit).toHaveBeenCalledOnce();
    expect(bridge.commitKit).not.toHaveBeenCalled();
    expect(page.querySelector('[role=status]')?.textContent).toContain('It is not committed yet');
    expect(back).not.toHaveBeenCalled();
  });

  it('goes back when the project has left the kickoff, and says nothing of a kit that cannot be read', async () => {
    const { back, change, page } = await show(ready);
    await change(undefined);
    expect(back).toHaveBeenCalledOnce();
    expect(page.textContent).not.toContain('could not be read');
  });

  it('forgets a tick when the words of the file change under it', async () => {
    const { box, change, tick } = await show(ready);
    await tick('README.md');
    await tick('notes.md');
    await change({ ...ready, print: 'print-2' });
    expect([box('README.md').checked, box('notes.md').checked]).toEqual([true, false]);
    const files = ready.files.map((one) => ({ ...one, text: `${one.text}More\n` }));
    await change({ ...ready, files, print: 'print-3' });
    // The one they left out stays out: other words do not bring it back.
    expect([box('README.md').checked, box('notes.md').checked]).toEqual([false, false]);
  });

  it('leaves to the person what programs read by themselves, when the agent proposes it', async () => {
    const hidden = ['.mcp.json', '.github/workflows/ci.yml', 'docs/.gitattributes'];
    const files = [...hidden.map((path) => file(path, { from: 'agent' })), file('.gitignore')];
    const { box, page, tick } = await show({ ...ready, files });
    expect(hidden.map((path) => box(path).checked)).toEqual([false, false, false]);
    expect(box('.gitignore').checked).toBe(true);
    expect(page.textContent?.split('a file that programs read by themselves')).toHaveLength(4);
    await tick('.mcp.json');
    expect(box('.mcp.json').checked).toBe(true);
  });

  it('says what the agent took a file from', async () => {
    const files = [file('README.md', { from: 'agent', takenFrom: ['../model/README.md', '../a\u202eb.md'] })];
    const { page } = await show({ ...ready, files });
    expect(page.querySelector('.starter-name')?.textContent).toContain('taken from ../model/README.md, ../a');
    expect(page.textContent).not.toContain('\u202e');
  });

  it('says why nothing can be approved, or committed', async () => {
    const { box, button, change, page, tick, write } = await show(ready);
    await tick('LICENSE');
    expect(button('Approve and commit').disabled).toBe(true);
    expect(button('Approve without committing').disabled).toBe(false);
    expect(page.textContent).toContain('The first commit holds the license: tick its file.');
    await tick('notes.md');
    expect(button('Approve without committing').disabled).toBe(true);
    expect(page.textContent).toContain('Tick at least one file to approve.');
    await tick('LICENSE');
    await write('Message of the first commit', ' ');
    expect(page.textContent).toContain('The commit waits for its message.');
    await change({ ...ready, repository: 'none', files: [license, file('taken.md', { state: 'taken' })] });
    expect(page.textContent).toContain('There is no repository to commit to');
    expect([box('taken.md').checked, box('taken.md').disabled]).toEqual([false, true]);
  });

  it('asks who holds the rights, and reads the license again with this name', async () => {
    const { bridge, button, change, page, press, write } = await show({
      ...ready,
      license: 'MIT',
      needs: 'holder',
    });
    expect(button('Approve without committing').disabled).toBe(true);
    expect(page.textContent).toContain('waits for the name of who holds the rights');
    await write('Who holds the rights', 'Somebody');
    await change({ ...ready, license: 'MIT' });
    expect(bridge.kit).toHaveBeenLastCalledWith('/work/clinic', 'Somebody');
    await press('Approve without committing');
    expect(bridge.approveKit).toHaveBeenCalledWith('/work/clinic', {
      print: 'print-1',
      files: ['LICENSE', 'notes.md'],
      holder: 'Somebody',
    });
  });

  it('takes the text of the person for their own license', async () => {
    const chooseLicense = vi.fn(async (): Promise<Outcome | undefined> => 'damaged');
    const { page, press } = await show({ ...ready, license: 'own', needs: 'text' }, { chooseLicense });
    expect(page.textContent).toContain('You bring the text of your license');
    await press('Choose the file of my license');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('Nothing was recorded');
    // They closed the picker.
    chooseLicense.mockResolvedValue(undefined);
    await press('Choose the file of my license');
    expect(page.querySelector('[role=alert]')).toBeNull();
  });

  it('says what was refused, and stays', async () => {
    const commitKit = vi.fn(async (): Promise<Outcome> => 'git');
    const { back, page, press } = await show(ready, { commitKit });
    await press('Approve and commit');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('git made no commit');
    expect(back).not.toHaveBeenCalled();
  });

  it('asks the agent for a change, in the words of the person', async () => {
    const askAboutKit = vi.fn(async () => false);
    const { page, press, write } = await show(ready, { askAboutKit });
    await write('Ask the agent for a change', 'Shorter, please');
    await press('Send to the agent');
    expect(askAboutKit).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'Shorter, please');
    expect(page.textContent).toContain('Nothing was sent');
    expect(page.querySelector('textarea')?.value).toBe('Shorter, please');
    askAboutKit.mockResolvedValue(true);
    await press('Send to the agent');
    expect(page.textContent).toContain('What it proposes shows here');
    expect(page.querySelector('textarea')?.value).toBe('');
  });

  it('speaks French, and says when there is nothing to read', async () => {
    const { page } = await show(ready, {}, 'fr');
    expect(page.textContent).toContain('Message du premier commit');
    TestBed.resetTestingModule();
    const none = await show(undefined, {}, 'fr');
    expect(none.page.querySelector('[role=alert]')?.textContent).toContain("n'a pas pu être lu");
    expect(none.button('Revenir à la session')).toBeDefined();
  });
});
