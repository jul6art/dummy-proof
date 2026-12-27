import { TestBed } from '@angular/core/testing';
import type { Outcome, Standing } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { WorkaroundsPage } from './workarounds-page';

const pinned: Standing = {
  id: 'W-1',
  what: 'Cache <b>pinned</b>',
  files: ['docker/Dockerfile', 'composer.json'],
  why: 'No version reads the new language',
  remove: 'Take the published version',
  check: 'A version is published',
  at: '2026-01-10',
  batch: '0001-slots',
  status: 'in-place',
};
const lookup = { by: 'version', what: 'https://example.org/a', until: '2.4.0' };
const ignored: Standing = { ...pinned, id: 'W-3', what: 'Warning ignored', status: 'to-check' };

async function show(
  all: Standing[] | { line: number } | undefined,
  outcome: Outcome = 'kept',
  language: 'en' | 'fr' = 'en',
) {
  let now = all;
  let tell = (_path: string) => {};
  const bridge = {
    workarounds: vi.fn(async (_path: string) => now),
    checkWorkaround: vi.fn(async (_path: string, id: string, isToCheck: boolean): Promise<Outcome> => {
      const status = isToCheck ? 'to-check' : 'in-place';
      if (outcome === 'kept' && Array.isArray(now))
        now = now.map((one) => (one.id === id ? { ...one, status } : one));
      return outcome;
    }),
    lookUp: vi.fn(async (_path: string): Promise<Outcome> => {
      if (outcome === 'kept' && Array.isArray(now))
        now = now.map((one) =>
          one.lookup
            ? {
                ...one,
                looked: {
                  at: '2026-01-12T09:30:00',
                  lookup,
                  state: 'ready',
                  command: ['git', 'a b'],
                  said: '2.4.0',
                },
              }
            : one,
        );
      return outcome;
    }),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(WorkaroundsPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  const page = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const press = async (name: string) => {
    const found = page.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
    if (!found) throw new Error(`No button: ${name}`);
    found.click();
    await settle();
  };
  const change = async (next: Standing[] | { line: number } | undefined) => {
    now = next;
    tell('/work/clinic');
    await settle();
  };
  const parts = 'dp-chip, p code, h3, dt, dd, button';
  const cards = () =>
    [...page.querySelectorAll('.workarounds-list > li')].map((card) => {
      const all = [...card.querySelectorAll(parts)].map((one) =>
        one.textContent?.replace(/\s+/g, ' ').trim(),
      );
      return all.join(' ') || card.textContent?.trim();
    });
  return { page, bridge, press, change, cards };
}

describe('the register of the workarounds', () => {
  it('has a card for each one, with where it is and what it waits for, and the rest once it is asked for', async () => {
    const { page, cards, press } = await show([pinned, ignored]);
    expect(page.querySelector('[role=status]')?.textContent).toMatch(/0 in place\s*2 not checked by the app/);
    const [first, second] = cards();
    expect(first).toBe(
      'on the register W-1 Cache <b>pinned</b> Where docker/Dockerfilecomposer.json Its check A version is published Last check no program can tell, somebody has to look View Have it checked',
    );
    // Somebody waits for an answer already.
    expect(second).toMatch(/^to check W-3 .* View Looked at$/);
    expect(page.querySelector('li b')).toBeNull();
    await press('View W-1');
    expect(cards()[0]).toContain(
      'Why No version reads the new language How to remove it Take the published version Since 2026-01-10',
    );
    expect(cards()[1]).not.toContain('How to remove it');
    await press('Close W-1');
    expect(cards()[0]).toBe(first);
  });

  it('has the agent look at the check of one, and says when it is refused', async () => {
    const { page, bridge, press, cards } = await show([pinned]);
    await press('Have it checked W-1');
    expect(bridge.checkWorkaround).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'W-1', true);
    expect(cards()[0]).toMatch(/^to check .* View Looked at$/);
    // They looked by themselves.
    await press('Looked at W-1');
    expect(bridge.checkWorkaround).toHaveBeenLastCalledWith('/work/clinic', 'W-1', false);
    expect(cards()[0]).toMatch(/^on the register .* Have it checked$/);
    expect(page.querySelector('[role=alert]')).toBeNull();
    TestBed.resetTestingModule();
    const other = await show([pinned], 'changed');
    await other.press('Have it checked W-1');
    expect(other.page.querySelector('[role=alert]')?.textContent?.trim()).toBeTruthy();
    expect(other.cards()[0]).toMatch(/^on the register/);
  });

  const button = (page: HTMLElement, name: string) =>
    [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === name);

  it('looks them all up again, and has one that is ready to go removed by the agent', async () => {
    const { page, bridge, cards, press } = await show([pinned, { ...ignored, status: 'in-place', lookup }]);
    const waiting = cards().find((one) => one?.includes('W-3'));
    expect(waiting).toMatch(/^not checked yet .* Last check not yet/);
    button(page, 'Run the check again')?.click();
    await vi.waitFor(() => expect(cards()[0]).toMatch(/^ready to remove W-3 .* View Have it removed$/));
    expect(bridge.lookUp).toHaveBeenCalledExactlyOnceWith('/work/clinic');
    expect(cards()[0]).toMatch(/Last check Jan 12, 2026, 9:30.AM: 2\.4\.0/);
    expect(page.querySelector('[role=status]')?.textContent).toMatch(
      /1 not checked by the app\s*1 ready to remove/,
    );
    await press('View W-3');
    expect(cards()[0]).toContain('Checked with git "a b"');
    await press('Have it removed W-3');
    expect(bridge.checkWorkaround).toHaveBeenCalledExactlyOnceWith('/work/clinic', 'W-3', true);
    // Asked, it is still ready to go.
    expect(cards()[0]).toMatch(/^ready to remove W-3 .* Looked at$/);
  });

  it('never says that one is in place when its check failed, and says which file does not carry it', async () => {
    const at = '2026-01-12T09:30:00';
    const looked: Standing['looked'] = { at, lookup, state: 'failed', command: ['git'], why: 'exit-code' };
    const { page, cards } = await show([
      pinned,
      { ...ignored, status: 'in-place', lookup, looked, gone: ['composer.json'] },
    ]);
    expect(cards()[0]).toMatch(
      /^check failed W-3 .*its command ended with an error.* Not there any more composer\.json/,
    );
    expect(cards()[0]).not.toContain('in place');
    expect(page.querySelector('[role=status]')?.textContent).toMatch(
      /1 not checked by the app\s*1 with a failed check/,
    );
  });

  it('has nothing to run again when no program can tell', async () => {
    const { page } = await show([pinned]);
    expect(button(page, 'Run the check again')).toBeUndefined();
  });

  it('follows the project, and says when there is none, or when nobody can read it', async () => {
    const { page, change, cards } = await show([]);
    expect(cards()).toEqual(['None. The agent writes one down the day it puts it in the code.']);
    await change([pinned]);
    expect(cards()).toHaveLength(1);
    expect(page.querySelector('[role=status]')?.textContent).toContain('1 not checked by the app');
    await change({ line: 12 });
    expect(cards()).toEqual([]);
    expect(page.querySelector('[role=alert]')?.textContent).toContain('line 12 of docs/workarounds.md');
    await change(undefined);
    expect(page.querySelector('[role=alert]')?.textContent).toBe('The register could not be read.');
  });

  it('speaks the language of the person', async () => {
    const { page, cards } = await show([pinned], 'kept', 'fr');
    expect(page.querySelector('h2')?.textContent).toBe('Registre des contournements');
    expect(cards()[0]).toMatch(
      /^au registre W-1 .*Son contrôle A version is published Dernier contrôle aucun programme ne peut le dire, quelqu'un doit regarder Voir Faire vérifier$/,
    );
  });
});
