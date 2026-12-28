import { TestBed } from '@angular/core/testing';
import type { Identity, Outcome } from '../../electron/api';
import { IdentityPanel } from './identity-panel';
import { BRIDGE, Preferences } from './preferences';

const started: Identity = {
  values: { documents: 'repository', name: '<b>Clinic</b>' },
  missing: ['conversation', 'interfaceLanguages', 'license', 'visibility'],
  usual: { conversation: 'en', interfaceLanguages: ['en'], visibility: 'private' },
  repository: 'none',
  offered: {},
  packs: [],
};

async function show(sheet: Identity, more: object = {}, language: 'en' | 'fr' = 'en', isOfStack = false) {
  let now = sheet;
  const kept = async (): Promise<Outcome> => 'kept';
  const bridge = {
    identity: vi.fn(async () => now),
    fillField: vi.fn(kept),
    keepUsual: vi.fn(kept),
    makeRepository: vi.fn(kept),
    listProjects: async () => [],
    onProject: () => {},
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(IdentityPanel);
  fixture.componentRef.setInput('path', '/work/clinic');
  fixture.componentRef.setInput('isOfStack', isOfStack);
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  const settle = async () => {
    await fixture.whenStable();
    // The bridge answers later.
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
  };
  await settle();
  const row = (field: string) => page.querySelector<HTMLElement>(`[data-field="${field}"]`);
  const press = async (name: string) => {
    const found = [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === name);
    if (!found) throw new Error(`No button: ${name}`);
    found.click();
    await settle();
  };
  const open = async (field: string) => {
    row(field)?.click();
    await settle();
  };
  const set = (sheet: Identity) => {
    now = sheet;
  };
  return { bridge, fixture, open, page, press, row, set, settle };
}

afterEach(() => document.body.replaceChildren());

describe('the identity sheet on screen', () => {
  it('says what is filled, what waits, and what would be usual', async () => {
    const { page, row } = await show(started);
    expect(row('name')?.textContent).toContain('<b>Clinic</b>');
    expect(page.querySelector('b')).toBeNull();
    expect(row('documents')?.textContent).toContain('In the repository, with the code');
    expect(row('visibility')?.textContent).toContain('to answer · usually: Private');
    expect(row('conversation')?.textContent).toContain('usually: English');
    // The person chooses it: nothing is said to be usual.
    expect(row('license')?.textContent?.trim()).toMatch(/to answer$/);
    expect(row('url')?.textContent).toContain('nothing');
    expect(row('gates')?.textContent).toContain('Keys and passwords, unless you say otherwise');
    expect(page.querySelectorAll('.identity-row')).toHaveLength(21);
  });

  it('speaks French', async () => {
    const { page, row } = await show(started, {}, 'fr');
    expect(page.textContent).toContain("La fiche d'identité se remplit");
    expect(row('conversation')?.textContent).toContain("d'habitude : Anglais");
  });

  it('writes a field with the words of the person, and the keyboard comes back to its line', async () => {
    const { bridge, open, page, press, row, set } = await show(started);
    await open('interfaceLanguages');
    const input = page.querySelector<HTMLInputElement>('.identity-form input');
    expect(document.activeElement).toBe(input);
    expect(input?.value).toBe('en');
    expect(page.textContent).toContain('with commas between them');
    if (!input) throw new Error('No field');
    input.value = 'en, fr';
    input.dispatchEvent(new Event('input'));
    set({
      ...started,
      values: { ...started.values, interfaceLanguages: ['en', 'fr'] },
      missing: ['license'],
    });
    await press('Save');
    expect(bridge.fillField).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'interfaceLanguages', 'en, fr');
    expect(row('interfaceLanguages')?.textContent).toContain('English, French');
    expect(document.activeElement).toBe(row('interfaceLanguages'));
  });

  it('says why nothing was written, and keeps what they wrote', async () => {
    const fillField = vi.fn(async (): Promise<Outcome> => 'secret');
    const { open, page, press, settle } = await show(started, { fillField });
    await open('url');
    const input = page.querySelector<HTMLInputElement>('.identity-form input');
    if (!input) throw new Error('No field');
    expect(input.value).toBe('');
    input.value = 'a key';
    input.dispatchEvent(new Event('input'));
    await settle();
    await press('Save');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('looks like a key or a password');
    expect(page.querySelector<HTMLInputElement>('.identity-form input')?.value).toBe('a key');
    fillField.mockRejectedValueOnce(new Error('disk full'));
    await press('Save');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('could not be recorded');
    await press('Cancel');
    expect(page.querySelector('[role=alert]')).toBeNull();
  });

  it('says what it means to keep the documents out, before it is chosen', async () => {
    const { bridge, open, page, press } = await show(started);
    expect(page.textContent).not.toContain('clones the repository');
    await open('documents');
    for (const said of ['holds the code alone', 'brings the code back', 'clones the repository']) {
      expect(page.querySelector('.identity-form')?.textContent).toContain(said);
    }
    expect(bridge.fillField).not.toHaveBeenCalled();
    page.querySelectorAll<HTMLInputElement>('.identity-form input')[1]?.click();
    await press('Save');
    expect(bridge.fillField).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'documents', 'local');
  });

  it('says what each license allows, where its text is, and recommends none', async () => {
    const { bridge, open, page, press, settle } = await show(started);
    await open('license');
    const form = page.querySelector('.identity-form');
    const names = [...(form?.querySelectorAll('.choice-text') ?? [])].map(
      (one) => one.firstChild?.textContent,
    );
    expect(names).toEqual([
      'MIT',
      'Apache-2.0',
      'GPL-3.0',
      'AGPL-3.0',
      'MPL-2.0',
      'All rights reserved',
      'My own text',
    ]);
    expect(form?.querySelectorAll('.choice-text .hint')).toHaveLength(7);
    expect(form?.querySelectorAll('input:checked')).toHaveLength(0);
    expect(form?.textContent).not.toContain('Recommended');
    const links = [...(form?.querySelectorAll('a') ?? [])].map(({ href, rel }) => [
      new URL(href).protocol,
      rel,
    ]);
    expect(links).toEqual(Array.from({ length: 5 }, () => ['https:', 'noopener']));
    form?.querySelectorAll('input')[5]?.click();
    await settle();
    await press('Save');
    expect(bridge.fillField).toHaveBeenCalledExactlyOnceWith(
      '/work/clinic',
      'license',
      'all-rights-reserved',
    );
  });

  it('says what each way of working brings, and that it is for the next batch', async () => {
    const { open, page } = await show(started);
    await open('work');
    const form = page.querySelector('.identity-form');
    expect(form?.textContent).toContain('Another agent reviews');
    expect(form?.textContent).toContain('One agent develops, then reviews');
    expect(form?.textContent).toContain('this is for the next one');
  });

  it('leads to the starter kit once it is complete, and says where it is', async () => {
    const complete: Identity = { ...started, missing: [], usual: {}, repository: 'own' };
    const { fixture, page, press, set, settle } = await show({ ...complete, missing: ['license'] });
    expect(page.textContent).not.toContain('Read the starter kit');
    const asked = vi.fn();
    fixture.componentInstance.openKit.subscribe(asked);
    for (const [kit, said] of [
      ['waits', 'Nothing is written before you approve it'],
      ['approved', 'not committed yet'],
      ['committed', 'is in the repository'],
    ] as const) {
      set({ ...complete, kit });
      fixture.componentRef.setInput('path', `/work/${kit}`);
      await settle();
      expect(page.textContent).toContain(said);
    }
    await press('Read the starter kit');
    expect(asked).toHaveBeenCalledOnce();
  });

  it('says that a public repository makes the brief public', async () => {
    const values = { ...started.values, visibility: 'public' };
    const { page, set, fixture, settle } = await show({ ...started, values, repository: 'own' });
    expect(page.textContent).toContain('so will your brief be');
    set({ ...started, values: { ...values, documents: 'local' }, repository: 'own' });
    fixture.componentRef.setInput('path', '/work/other');
    await settle();
    expect(page.textContent).not.toContain('so will your brief be');
  });

  it('makes the folder a repository, and takes what is usual, only when the person asks for it', async () => {
    const { bridge, page, press, set } = await show(started);
    expect(bridge.makeRepository).not.toHaveBeenCalled();
    set({ ...started, repository: 'own' });
    await press('Make it a repository');
    expect(bridge.makeRepository).toHaveBeenCalledExactlyOnceWith('/work/clinic', undefined);
    expect(page.textContent).not.toContain('not a git repository yet');
    set({ ...started, missing: ['license'], usual: {}, repository: 'own' });
    await press('Take what is usual for the rest');
    expect(bridge.keepUsual).toHaveBeenCalledExactlyOnceWith('/work/clinic');
    expect(page.textContent).not.toContain('Take what is usual');
    expect(page.textContent).not.toContain('Every field is filled.');
  });

  const web = { name: 'web', description: { en: 'The <b>web</b>', fr: 'Le web' } };
  const offered = { code: ['src', 'tests'], testCommand: ['npm', 'test'] };

  it('has the person turn on the packs that they want, and shows what these say is usual', async () => {
    const mine = { name: 'mine', description: { en: 'Mine' } };
    const { bridge, open, page, press, row, set, settle } = await show({ ...started, packs: [mine, web] });
    expect(row('code')).toBeNull();
    await open('packs');
    const toggles = [...page.querySelectorAll<HTMLInputElement>('.identity-form input[role="switch"]')];
    expect(toggles.map(({ checked }) => checked)).toEqual([false, false]);
    expect(page.querySelector('.identity-form')?.textContent).toContain('The <b>web</b>');
    expect(page.querySelector('b')).toBeNull();
    toggles[1]?.click();
    await settle();
    set({ ...started, values: { ...started.values, packs: ['core', 'web'] }, offered, packs: [mine, web] });
    await press('Save');
    expect(bridge.fillField).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'packs', 'core, web');
    expect(row('code')?.textContent).toContain('to answer · usually: src, tests');
    expect(row('testCommand')?.textContent).toContain('to answer · usually: npm test');
    // What they had stays, and the neutral one with it.
    await open('packs');
    const again = [...page.querySelectorAll<HTMLInputElement>('.identity-form input[role="switch"]')];
    expect(again.map(({ checked }) => checked)).toEqual([false, true]);
    again[1]?.click();
    await settle();
    await press('Save');
    expect(bridge.fillField).toHaveBeenLastCalledWith('/work/clinic', 'packs', 'core');
  });

  it('has them turn off a pack that the sheet names, and that is not there any more', async () => {
    const values = { ...started.values, packs: ['core', 'lamp', 'web'] };
    const { bridge, open, page, press, settle } = await show({ ...started, values, packs: [web] });
    await open('packs');
    const form = page.querySelector('.identity-form');
    expect(form?.textContent).toContain('lampThe app does not find it any more');
    const toggles = [...page.querySelectorAll<HTMLInputElement>('.identity-form input[role="switch"]')];
    expect(toggles.map(({ checked }) => checked)).toEqual([true, true]);
    toggles[1]?.click();
    await settle();
    await press('Save');
    expect(bridge.fillField).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'packs', 'core, web');
  });

  it('takes what is usual for the stack even when the rest is filled', async () => {
    const { bridge, page, press, row, set } = await show({ ...started, missing: [], usual: {}, offered });
    expect(page.textContent).toContain('Every field is filled.');
    set({ ...started, values: offered, missing: [], usual: {} });
    await press('Take what is usual for the rest');
    expect(bridge.keepUsual).toHaveBeenCalledOnce();
    // The person can still read it, and change it.
    expect(row('testCommand')?.textContent).toContain('npm test');
    expect(row('testCommand')?.textContent).not.toContain('to answer');
  });

  it.each([
    ['en', 'What is usual for your stack', 'Take what is usual'],
    ['fr', 'Ce qui est habituel pour votre stack', "Prendre l'habituel"],
  ] as const)('is there after the kickoff only for what the packs say: %s', async (language, title, take) => {
    const { bridge, page, press, set } = await show({ ...started, offered }, {}, language, true);
    expect(page.querySelector('h2')?.textContent).toBe(title);
    expect(page.querySelectorAll('.identity-row')).toHaveLength(2);
    expect(page.textContent).not.toContain('git');
    set(started);
    await press(take);
    expect(bridge.keepUsual).toHaveBeenCalledOnce();
    expect(page.querySelector('dp-card')).toBeNull();
  });

  it('says what to do when git is not on this computer', async () => {
    const { bridge, page, press } = await show(started);
    bridge.makeRepository.mockResolvedValueOnce('no-git');
    await press('Make it a repository');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('git made no repository here');
    expect(page.textContent).toContain('Make it a repository');
  });

  it.each([
    ['leaves the keyboard to a person who went on elsewhere meanwhile', true],
    ['has the keyboard on its first row when the button they pressed is gone', false],
  ])('%s', async (_, isElsewhere) => {
    const { bridge, page, press, set, settle } = await show(started);
    const elsewhere = document.body.appendChild(document.createElement('textarea'));
    let made = () => {};
    bridge.makeRepository.mockReturnValueOnce(
      new Promise((resolve) => {
        made = () => resolve('kept');
      }),
    );
    await press('Make it a repository');
    if (isElsewhere) elsewhere.focus();
    set({ ...started, repository: 'own' });
    made();
    await settle();
    expect(page.textContent).not.toContain('Make it a repository');
    expect(document.activeElement).toBe(isElsewhere ? elsewhere : page.querySelector('.identity-row'));
  });

  it('asks nothing of the keyboard once it is gone', async () => {
    const { bridge, press, fixture } = await show(started);
    let made = () => {};
    const isMade = new Promise<Outcome>((resolve) => {
      made = () => resolve('kept');
    });
    bridge.makeRepository.mockReturnValueOnce(isMade);
    await press('Make it a repository');
    const broken = vi.fn();
    process.on('unhandledRejection', broken);
    fixture.destroy();
    made();
    await new Promise((done) => setTimeout(done, 20));
    process.off('unhandledRejection', broken);
    expect(broken).not.toHaveBeenCalled();
  });

  it('shows the address that the repository would have, whoever wrote it in the sheet', async () => {
    // The third letter is not the one it looks like.
    const remote = 'https://ex\u0430mple.com/clinic.git';
    const { bridge, page, press } = await show({ ...started, values: { ...started.values, remote } });
    expect(page.textContent).toContain('Its address will be "https://ex\\u{430}mple.com/clinic.git"');
    await press('Make it a repository');
    expect(bridge.makeRepository).toHaveBeenCalledExactlyOnceWith('/work/clinic', remote);
  });

  it('says when it is complete, and when it cannot be read', async () => {
    const { page, fixture, bridge, settle } = await show({
      ...started,
      missing: [],
      usual: {},
      repository: 'above',
    });
    expect(page.querySelector('[role=status]')?.textContent).toContain('Every field is filled.');
    expect(page.textContent).toContain('part of a larger repository');
    bridge.identity.mockRejectedValue(new Error('damaged'));
    fixture.componentRef.setInput('path', '/work/other');
    await settle();
    expect(page.querySelector('[role=alert]')?.textContent).toContain('could not be read');
    expect(page.querySelector('.identity-row')).toBeNull();
  });
});
