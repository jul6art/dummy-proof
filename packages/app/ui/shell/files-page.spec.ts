import { TestBed } from '@angular/core/testing';
import type { FileOpened, FilesSeen } from '../../electron/api';
import type { Run } from '../text/colors';
import { Colors } from './colors';
import { FilesPage } from './files-page';
import { BRIDGE, Preferences } from './preferences';
import { Terminals } from './terminals';

const all: FilesSeen = {
  choices: [
    { key: 'batch', kind: 'batch', batch: 'languages' },
    { key: 'commit', kind: 'commit' },
    { key: 'closed:small', kind: 'closed', batch: 'small', title: 'The <b>button</b>' },
  ],
  since: 'batch',
  changed: [
    { path: 'src/i18n/fr.ts', how: 'new', added: 3, removed: 0 },
    { path: 'src/home.ts', how: 'changed', added: 1, removed: 2 },
    { path: 'old.txt', how: 'gone', added: 0, removed: 1 },
    { path: 'logo.png', how: 'changed' },
  ],
  all: ['src/i18n/fr.ts', 'src/i18n/en.ts', 'src/home.ts', 'docs/read.md', 'logo.png', 'README.md'],
  isCut: false,
  stamp: '1',
};
const files: Record<string, FileOpened> = {
  'src/i18n/fr.ts': { path: 'src/i18n/fr.ts', kind: 'text', now: 'one\n<b>two</b>\n', stamp: '1' },
  'src/i18n/en.ts': { path: 'src/i18n/en.ts', kind: 'text', before: 'a\n', now: 'a\n', stamp: '1' },
  'src/home.ts': {
    path: 'src/home.ts',
    kind: 'text',
    before: 'a\nb\nc\nd\ne\nf\ng\nh\n',
    now: 'a\nB\nc\nd\ne\nf\ng\nh\n',
    stamp: '1',
  },
  'old.txt': { path: 'old.txt', kind: 'text', before: 'gone\n' },
  'logo.png': { path: 'logo.png', kind: 'image', images: { before: 'drawn/a.png', now: 'drawn/b.png' } },
  'docs/read.md': { path: 'docs/read.md', kind: 'text', before: '# Read\n', now: '# Read\n' },
  'README.md': { path: 'README.md', kind: 'heavy', bytes: 2_400_000 },
};

/** The words of an element, one part after the other. */
function wordsOf(element: Element): string {
  const parts: string[] = [];
  const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) parts.push(walk.currentNode.textContent?.trim() ?? '');
  return parts.filter(Boolean).join(' ');
}

async function show(some: Partial<FilesSeen> = {}, language: 'en' | 'fr' = 'en', isRunning = true) {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const bridge = {
    files: vi.fn(async (_path: string, _since?: string, _open?: string) => ({ ...all, ...some })),
    file: vi.fn(
      async (_path: string, name: string, _since?: string, _isShown?: boolean): Promise<FileOpened> =>
        files[name] ?? { path: name, kind: 'none' },
    ),
    revealFile: vi.fn(async () => true),
    readSettings: async () => ({ theme: 'dark', language }),
  };
  const put = vi.fn();
  const colors = {
    of: vi.fn(async (_text: string, _language?: string): Promise<Run[][] | undefined> => undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: BRIDGE, useValue: bridge },
      { provide: Colors, useValue: colors },
      {
        provide: Terminals,
        useValue: { of: () => ({ state: () => (isRunning ? 'running' : 'ended'), put }) },
      },
    ],
  });
  await TestBed.inject(Preferences).load();
  const open = async () => {
    const fixture = TestBed.createComponent(FilesPage);
    fixture.componentRef.setInput('path', '/work/clinic');
    const told = vi.fn();
    fixture.componentInstance.told.subscribe(told);
    const page = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      for (let i = 0; i < 4; i++) {
        await fixture.whenStable();
        await new Promise((done) => setTimeout(done));
      }
    };
    await settle();
    const press = async (name: string) => {
      const found = [...page.querySelectorAll<HTMLElement>('button, [role=treeitem]')].find((one) =>
        `${one.textContent} ${one.title}`.includes(name),
      );
      if (!found) throw new Error(`No button: ${name}`);
      found.click();
      await settle();
    };
    const later = async () => {
      vi.advanceTimersByTime(3_000);
      await settle();
    };
    const lines = () => [...page.querySelectorAll('.code-line')].map((one) => one.textContent);
    const rows = () => [...page.querySelectorAll('.files-rows .files-row')].map(wordsOf);
    const tree = () => [...page.querySelectorAll('[role=treeitem]')].map(wordsOf);
    const pressed = () =>
      [...page.querySelectorAll('[aria-pressed=true]')].map((one) => one.textContent?.trim());
    return { fixture, later, lines, page, press, pressed, rows, settle, told, tree };
  };
  return { bridge, colors, open, put, ...(await open()) };
}

afterEach(() => vi.useRealTimers());

describe('the files of the project', () => {
  it('are the ones that have changed first, with their lines, and the first one is open', async () => {
    const { bridge, lines, page, press, pressed, rows } = await show();
    expect(rows()).toEqual([
      'fr.ts src/i18n · new +3 −0 lines added: 3, removed: 0',
      'home.ts src +1 −2 lines added: 1, removed: 2',
      'old.txt at the root · deleted +0 −1 lines added: 0, removed: 1',
      'logo.png at the root',
    ]);
    expect(page.querySelector('.picker-button')?.textContent).toContain(
      'Since the start of the batch “languages”',
    );
    expect(page.querySelector('.files-row[aria-current=true] strong')?.textContent).toBe('fr.ts');
    expect(pressed()).toEqual(['Changed', 'What changes']);
    expect(lines()).toEqual(['1+one', '2+<b>two</b>']);
    expect(page.querySelector('.code b')).toBeNull();

    await press('home.ts');
    expect(bridge.file).toHaveBeenLastCalledWith('/work/clinic', 'src/home.ts', 'batch', false);
    const skipped = '… lines that do not change: 3';
    expect(lines()).toEqual(['1 a', '2−b', '2+B', '3 c', '4 d', '5 e', skipped]);
    await press('The file');
    expect(lines()).toEqual(['1 a', '2 B', '3 c', '4 d', '5 e', '6 f', '7 g', '8 h']);
    // One that is gone only has what it said.
    await press('old.txt');
    expect(lines()).toEqual(['1−gone']);
    expect(pressed()).toEqual(['Changed']);
    await press('logo.png');
    expect([...page.querySelectorAll('figure')].map((one) => one.textContent?.trim())).toEqual([
      'Before',
      'Now',
    ]);
  });

  it('are seen since another moment, that the person chooses', async () => {
    const { bridge, page, press, settle } = await show();
    await press('Since the start');
    const options = [...page.querySelectorAll<HTMLElement>('[role=option]')];
    expect(options.map((one) => one.textContent?.trim())).toEqual([
      'Since the start of the batch “languages”',
      'Since the last commit',
      'By the batch “The <b>button</b>”, which is done',
    ]);
    bridge.files.mockResolvedValue({ ...all, since: 'closed:small', changed: [] });
    options[2]?.click();
    await settle();
    expect(bridge.files).toHaveBeenLastCalledWith('/work/clinic', 'closed:small', undefined);
    expect(page.textContent).toContain('Nothing has changed.');
    expect(page.textContent).toContain('Choose a file to read it.');
  });

  it('are all there in their folders, and are found by their name', async () => {
    const { page, press, settle, tree } = await show();
    await press('All files');
    expect(tree()).toEqual(['▸ docs', '▸ src', 'logo.png', 'README.md']);
    // The folder says that one inside has changed.
    const marked = () =>
      [...page.querySelectorAll('.files-dot')].map(
        (one) => one.parentElement?.querySelector('.files-name')?.textContent,
      );
    expect(marked()).toEqual(['src', 'logo.png']);
    await press('src');
    await press('i18n');
    expect(tree()).toEqual([
      '▸ docs',
      '▾ src',
      '▾ i18n',
      'en.ts',
      'fr.ts',
      'home.ts',
      'logo.png',
      'README.md',
    ]);
    await press('en.ts');
    expect(page.querySelector('h3')?.textContent).toBe('en.ts');
    expect(page.querySelector('[aria-selected=true]')?.textContent).toContain('en.ts');
    await press('README.md');
    expect(page.querySelector('.files-read')?.textContent).toContain('Too long to be read here: 2.4 MB.');

    const field = page.querySelector('input') as HTMLInputElement;
    field.value = 'i18n fr';
    field.dispatchEvent(new Event('input'));
    await settle();
    expect(page.querySelectorAll('.files-rows .files-row')).toHaveLength(1);
    field.value = 'nowhere';
    field.dispatchEvent(new Event('input'));
    await settle();
    expect(page.textContent).toContain('No file has this name.');
  });

  it('are gone through with the arrows, in one stop of the Tab key', async () => {
    const { page, press, settle, tree } = await show();
    document.body.append(page);
    await press('All files');
    const at = () => document.activeElement?.querySelector('.files-name')?.textContent;
    const stops = () => page.querySelectorAll('[role=treeitem][tabindex="0"]').length;
    page.querySelector<HTMLElement>('[role=treeitem][tabindex="0"]')?.focus();
    const key = async (name: string) => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
      await settle();
    };
    expect(at()).toBe('docs');
    await key('ArrowDown');
    await key('ArrowRight');
    expect([at(), tree().length]).toEqual(['src', 6]);
    await key('ArrowRight');
    expect(at()).toBe('i18n');
    await key('ArrowLeft');
    expect(at()).toBe('src');
    await key('ArrowLeft');
    expect(tree()).toHaveLength(4);
    await key('End');
    await key('ArrowUp');
    await key('Enter');
    expect([at(), page.querySelector('h3')?.textContent, stops()]).toEqual(['logo.png', 'logo.png', 1]);
    page.remove();
  });

  it('are in color once it is known, in what changes too, and without one meanwhile', async () => {
    const shown = await show();
    let paint = (_: Run[][] | undefined) => {};
    shown.colors.of.mockImplementation((text) =>
      text.includes('B')
        ? new Promise((done) => (paint = done))
        : Promise.resolve([[['a']], [['b', 'keyword']]]),
    );
    await shown.press('home.ts');
    expect(shown.colors.of).toHaveBeenLastCalledWith(files['src/home.ts']?.now, 'typescript');
    expect(shown.page.querySelector('[class^=code-is]')).toBeNull();
    paint([[['a']], [['B', 'string']], [['c']]]);
    await shown.settle();
    expect(shown.page.querySelector('.code-removed .code-is-keyword')?.textContent).toBe('b');
    expect(shown.page.querySelector('.code-added .code-is-string')?.textContent).toBe('B');
  });

  it('are formatted when they are documents, and stay as they are when the agent changes them', async () => {
    const { bridge, later, page, press, pressed } = await show();
    await press('All files');
    await press('docs');
    await press('read.md');
    expect(pressed()).toEqual(['All files', 'Formatted']);
    expect(page.querySelector('.document [role=heading]')?.textContent?.trim()).toBe('Read');
    await press('src');
    await press('home.ts');
    await later();
    expect(page.querySelector('.files-stale')).toBeNull();
    const asked = bridge.file.mock.calls.length;
    bridge.files.mockResolvedValue({ ...all, stamp: '2' });
    await later();
    // What they read does not move by itself.
    expect(page.querySelector('.files-stale')?.textContent).toContain('What you are reading has changed');
    expect(bridge.file).toHaveBeenCalledTimes(asked);
    bridge.file.mockResolvedValue({ ...(files['src/home.ts'] as FileOpened), now: 'other\n', stamp: '2' });
    await press('Read it again');
    expect(page.querySelector('.files-stale')).toBeNull();
    expect(page.querySelector('.code')?.textContent).toContain('other');
  });

  it('are compared again when the agent commits, for who reads what changes', async () => {
    const { bridge, later, page, press } = await show();
    const read = { ...(files['src/home.ts'] as FileOpened), base: 'one..' };
    bridge.file.mockResolvedValue(read);
    bridge.files.mockResolvedValue({ ...all, base: 'one..' });
    await press('home.ts');
    await later();
    const stale = () => page.querySelector('.files-stale') !== null;
    expect(stale()).toBe(false);
    bridge.files.mockResolvedValue({ ...all, base: 'two..' });
    await later();
    expect(stale()).toBe(true);
    // The file itself is the same.
    await press('The file');
    await later();
    expect(stale()).toBe(false);
  });

  it('do not take the place of the one that is there, when nobody has chosen it', async () => {
    const { bridge, later, page } = await show();
    bridge.files.mockResolvedValue({ ...all, changed: [{ path: 'a.ts', how: 'new' }, ...all.changed] });
    await later();
    expect(page.querySelector('.files-rows .files-name')?.textContent).toContain('a.ts');
    expect(page.querySelector('h3')?.textContent).toBe('fr.ts');
  });

  it('hide the keys until the person asks for them, and once more when they come back', async () => {
    const { bridge, page, press } = await show();
    const hidden: FileOpened = { path: 'src/home.ts', kind: 'keys' };
    bridge.file.mockImplementation(async (_path, name, _since, isShown) =>
      name !== 'src/home.ts' ? (files[name] as FileOpened) : isShown ? (files[name] as FileOpened) : hidden,
    );
    await press('home.ts');
    expect(page.textContent).toContain('may hold keys or passwords');
    expect(page.querySelector('.code')).toBeNull();
    await press('Show it anyway');
    expect(bridge.file).toHaveBeenLastCalledWith('/work/clinic', 'src/home.ts', 'batch', true);
    expect(page.querySelector('.code')).not.toBeNull();
    await press('old.txt');
    await press('home.ts');
    expect(page.querySelector('.code')).toBeNull();
    // It was asked for this one only, once.
    const shown = bridge.file.mock.calls.filter(([, , , isShown]) => isShown).map(([, name]) => name);
    expect(shown).toEqual(['src/home.ts']);
  });

  it('are named to the agent, or shown in their folder', async () => {
    const { bridge, press, put, told } = await show();
    await press('home.ts');
    await press('Talk about it');
    expect(put).toHaveBeenCalledExactlyOnceWith('src/home.ts ');
    expect(told).toHaveBeenCalledOnce();
    await press('Show in its folder');
    expect(bridge.revealFile).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'src/home.ts');
  });

  it('are where they were left, and there is nobody to talk to without an agent', async () => {
    const { bridge, fixture, open, page, press } = await show({}, 'fr', false);
    expect(page.textContent).not.toContain('En parler');
    await press('Tous les fichiers');
    await press('src');
    await press('home.ts');
    fixture.destroy();
    const again = await open();
    expect(again.pressed()).toEqual(['Tous les fichiers', 'Ce qui change']);
    expect(again.page.querySelector('h3')?.textContent).toBe('home.ts');
    // It is read once, with what it is compared with.
    expect(bridge.file).toHaveBeenLastCalledWith('/work/clinic', 'src/home.ts', 'batch', false);
    expect(bridge.file.mock.calls.filter(([, , since]) => since === undefined)).toEqual([]);
    expect(again.tree()).toContain('home.ts');
  });

  it('are all there without a repository, and nobody says what has changed', async () => {
    const { choices: _, since: __, ...none } = all;
    const { page, press, pressed } = await show({
      ...none,
      choices: [],
      changed: [],
      since: undefined as never,
    });
    expect(pressed()).toEqual(['All files']);
    await press('Changed');
    expect(page.textContent).toContain('no git repository yet');
  });

  it('say that they could not be read', async () => {
    const { bridge, later, page } = await show();
    bridge.files.mockRejectedValue(new Error('gone'));
    await later();
    expect(page.querySelector('[role=alert]')?.textContent).toBe('The files could not be read.');
  });
});
