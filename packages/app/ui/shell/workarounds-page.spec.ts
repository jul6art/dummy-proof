import { TestBed } from '@angular/core/testing';
import type { Outcome, Workaround } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { WorkaroundsPage } from './workarounds-page';

const pinned: Workaround = {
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
const ignored: Workaround = { ...pinned, id: 'W-3', what: 'Warning ignored', status: 'to-check' };

async function show(
  all: Workaround[] | { line: number } | undefined,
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
  const change = async (next: Workaround[] | { line: number } | undefined) => {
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
    expect(page.querySelector('[role=status]')?.textContent).toContain('2 in place');
    const [first, second] = cards();
    expect(first).toBe(
      'in place W-1 Cache <b>pinned</b> Where docker/Dockerfilecomposer.json Its check A version is published View Have it checked',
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
    expect(cards()[0]).toMatch(/^in place .* Have it checked$/);
    expect(page.querySelector('[role=alert]')).toBeNull();
    TestBed.resetTestingModule();
    const other = await show([pinned], 'changed');
    await other.press('Have it checked W-1');
    expect(other.page.querySelector('[role=alert]')?.textContent?.trim()).toBeTruthy();
    expect(other.cards()[0]).toMatch(/^in place/);
  });

  it('follows the project, and says when there is none, or when nobody can read it', async () => {
    const { page, change, cards } = await show([]);
    expect(cards()).toEqual(['None. The agent writes one down the day it puts it in the code.']);
    await change([pinned]);
    expect(cards()).toHaveLength(1);
    expect(page.querySelector('[role=status]')?.textContent).toContain('1 in place');
    await change({ line: 12 });
    expect(cards()).toEqual([]);
    expect(page.querySelector('[role=alert]')?.textContent).toContain('line 12 of docs/workarounds.md');
    await change(undefined);
    expect(page.querySelector('[role=alert]')?.textContent).toBe('The register could not be read.');
  });

  it('speaks the language of the person', async () => {
    const { page, cards } = await show([pinned], 'kept', 'fr');
    expect(page.querySelector('h2')?.textContent).toBe('Registre des contournements');
    expect(cards()[0]).toMatch(/^en place W-1 .*Son contrôle A version is published Voir Faire vérifier$/);
  });
});
