import { TestBed } from '@angular/core/testing';
import type { Delivering, DeliverySeen } from '../../electron/api';
import { DeliveryPage } from './delivery-page';
import { BRIDGE, Preferences } from './preferences';

const place = { stage: 5 };
const none: DeliverySeen = {
  state: 'none',
  isAtWork: true,
  left: [],
  hasBrief: true,
  records: 12,
  changes: 1,
  batches: { done: 11, count: 12 },
  screens: 48,
  visuals: 1,
  waivers: 1,
  workarounds: 2,
  signed: '2026-01-05T09:00:00.000Z',
};
const made = { at: '2026-01-10T09:00:00.000Z', commit: 'f'.repeat(40), brief: true };
const ready: DeliverySeen = {
  ...none,
  state: 'ready',
  made,
  sign: { place, box: 'read', print: 'as-it-is', isOpened: true },
};

async function show(
  first: DeliverySeen | undefined,
  outcome: Delivering = 'kept',
  language: 'en' | 'fr' = 'en',
) {
  let now = first;
  let tell = (_path: string) => {};
  const bridge = {
    delivery: vi.fn(async (_path: string) => now),
    makeDelivery: vi.fn(async (_path: string, _brief: boolean): Promise<Delivering> => {
      if (outcome === 'kept') now = ready;
      return outcome;
    }),
    showDelivery: vi.fn(async (_path: string, _part?: string) => {
      if (now?.sign) now = { ...now, sign: { ...now.sign, isOpened: true } };
    }),
    revealDelivery: vi.fn(async (_path: string) => {}),
    signBox: vi.fn(async (..._args: unknown[]) => 'kept'),
    listProjects: async () => [],
    smallBatches: async () => [],
    onProject: (listener: (path: string) => void) => {
      tell = listener;
    },
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(DeliveryPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  const signed = vi.fn();
  fixture.componentInstance.signed.subscribe(signed);
  const page = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  const named = (name: string) =>
    [...page.querySelectorAll('button')].find(
      (one) => (one.getAttribute('aria-label') ?? one.textContent?.trim()) === name,
    );
  const press = async (name: string) => {
    const found = named(name);
    if (!found) throw new Error(`No button: ${name}`);
    found.click();
    await settle();
  };
  const change = async (next: DeliverySeen | undefined) => {
    now = next;
    tell('/work/clinic');
    await settle();
  };
  const read = (selector: string) =>
    [...page.querySelectorAll(selector)].map((one) => one.textContent?.replace(/\s+/g, ' ').trim());
  return { page, bridge, fixture, signed, settle, named, press, change, read };
}

describe('the delivery record', () => {
  it('says what goes in it before it is made, and has it made without what is private', async () => {
    const { bridge, named, press, read } = await show(none);
    expect(read('.delivery-tiles h3, .delivery-tiles p')).toEqual([
      ...['The specs', expect.stringMatching(/^signed: Jan 5, 2026, /)],
      ...['Decision records', '12 in all, 1 change on the way'],
      ...['Batches', '11 of 12 done, counts attached'],
      ...['The visual check', '48 images'],
      ...['The kept visuals', '1 image'],
      ...['What is still open', '1 waiver with its reason, workarounds: 2'],
    ]);
    expect(read('dp-chip')).toEqual(['not made yet']);
    for (const name of ['Preview the record', 'I have read it, and I sign'])
      expect(named(name)).toBeUndefined();
    await press('Make the record');
    expect(bridge.makeDelivery).toHaveBeenCalledExactlyOnceWith('/work/clinic', false);
    expect(read('dp-chip')).toEqual(['ready']);
    expect(named('Make it again')).toBeDefined();
  });

  it('puts the brief in only when the person ticks it, and leaves it as they left it', async () => {
    const { bridge, page, press, settle, change } = await show(none);
    const box = () => page.querySelector<HTMLInputElement>('.delivery-brief input');
    expect(box()?.checked).toBe(false);
    box()?.click();
    await settle();
    await press('Make the record');
    expect(bridge.makeDelivery).toHaveBeenLastCalledWith('/work/clinic', true);
    // Made again without touching anything, it is made the same way.
    TestBed.resetTestingModule();
    const again = await show(ready);
    expect(again.page.querySelector<HTMLInputElement>('.delivery-brief input')?.checked).toBe(true);
    await again.press('Make it again');
    expect(again.bridge.makeDelivery).toHaveBeenLastCalledWith('/work/clinic', true);
    TestBed.resetTestingModule();
    await change({ ...none, hasBrief: false });
    expect((await show({ ...none, hasBrief: false })).page.querySelector('.delivery-brief')).toBeNull();
  });

  it('says where something looks like a key, and what is in no commit', async () => {
    const { page, press, named, change } = await show(none, { part: 'batches', about: 'slots <b>' });
    await press('Make the record');
    const alert = () => page.querySelector('[role=alert]');
    expect(alert()?.textContent).toContain('something looks like a key here: Batches, slots <b>');
    expect(page.querySelector('b')).toBeNull();
    await change({ ...none, left: ['docs/specs.md', 'src/a.ts'] });
    expect(page.textContent).toContain(
      'these files are in none: docs/specs.md, src/a.ts. Commit them first.',
    );
    expect(named('Make the record')?.disabled).toBe(true);
  });

  it('opens the record where they ask, and shows its file', async () => {
    const { bridge, page, press } = await show(ready);
    await press('Preview the record');
    await press('See it · Batches');
    expect(bridge.showDelivery.mock.calls).toEqual([
      ['/work/clinic', undefined],
      ['/work/clinic', 'batches'],
    ]);
    await press('Show the PDF in its folder');
    expect(bridge.revealDelivery).toHaveBeenCalledExactlyOnceWith('/work/clinic');
    bridge.showDelivery.mockRejectedValueOnce(new Error('gone'));
    await press('Preview the record');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('could not be read');
  });

  it('has the person sign what they read, as it is', async () => {
    const { bridge, page, press, signed } = await show(ready);
    bridge.signBox.mockResolvedValueOnce('changed');
    await press('I have read it, and I sign');
    expect(bridge.signBox).toHaveBeenLastCalledWith('/work/clinic', place, 'read', 'as-it-is');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('changed');
    expect(signed).not.toHaveBeenCalled();
    await press('I have read it, and I sign');
    expect(signed).toHaveBeenCalledOnce();
  });

  it('is signed once it was opened, and not before', async () => {
    const { page, named, press, change } = await show({
      ...ready,
      sign: { place, box: 'read', print: 'as-it-is', isOpened: false },
    });
    const sign = 'I have read it, and I sign';
    expect(named(sign)?.disabled).toBe(true);
    expect(page.textContent).toContain('Open the preview first: you sign what you have read.');
    await press('Preview the record');
    expect(named(sign)?.disabled).toBe(false);
    expect(page.textContent).not.toContain('Open the preview first');
    // Made again, it is another one.
    await change({ ...ready, sign: { place, box: 'read', print: 'another', isOpened: false } });
    expect(named(sign)?.disabled).toBe(true);
  });

  it('is not signed when it is old, or not the one that was made', async () => {
    const { change, named, read } = await show({ ...ready, state: 'old' });
    const sign = 'I have read it, and I sign';
    expect(read('dp-chip')).toEqual(['the project has changed since']);
    expect(named(sign)).toBeUndefined();
    await change({ ...ready, state: 'changed' });
    expect(read('dp-chip')).toEqual(['somebody wrote in it since']);
    expect(named(sign)).toBeUndefined();
    await change(ready);
    expect(named(sign)).toBeDefined();
    // Once the stage is over, it is only read.
    await change({
      ...ready,
      isAtWork: false,
      sign: { place, box: 'read', print: 'a', isOpened: true, signed: made.at },
    });
    expect(named(sign) ?? named('Make it again')).toBeUndefined();
    expect(named('Preview the record')).toBeDefined();
  });

  it('says that it cannot be read or made, and speaks French', async () => {
    const { bridge, page, press, read } = await show(none, 'kept', 'fr');
    expect(read('dp-chip')).toEqual(['pas encore généré']);
    bridge.makeDelivery.mockRejectedValueOnce(new Error('disk full'));
    await press('Générer le dossier');
    expect(page.querySelector('[role=alert]')?.textContent).toContain("n'a pas pu être");
    TestBed.resetTestingModule();
    const nothing = await show(undefined);
    expect(nothing.page.querySelector('[role=alert]')?.textContent).toContain('could not be read');
    expect(nothing.read('.delivery-tiles li')).toEqual([]);
  });
});
