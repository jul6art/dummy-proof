import { TestBed } from '@angular/core/testing';
import type { ReportSeen } from '../../electron/api';
import { BRIDGE, Preferences } from './preferences';
import { ReportsPage } from './reports-page';

const point = (id: string, some: Partial<ReportSeen['points'][number]> = {}) => ({
  id,
  screen: 'Booking',
  device: 'desktop' as const,
  at: { x: 640, y: 400 },
  size: { width: 1280, height: 800 },
  text: `<b>${id}</b> slips`,
  image: 'app://images/1',
  ...some,
});
const report = (some: Partial<ReportSeen> = {}): ReportSeen => ({
  path: 'docs/corrections/2027-01-04.md',
  batch: 'corrections-2027-01-04',
  at: '2027-01-04T09:00:00.000Z',
  state: 'planned',
  points: [point('P-1'), point('P-2'), point('P-3', { outAt: '2027-01-04T10:00:00.000Z' })],
  ...some,
});

async function show(reports: ReportSeen[], language: 'en' | 'fr' = 'en') {
  const takeOut = vi.fn(async (_path: string, _batch: string, _ids: string[]) => 'kept');
  const bridge = { takeOut, readSettings: async () => ({ theme: 'dark', language }) };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(ReportsPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  fixture.componentRef.setInput('reports', reports);
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  onTestFinished(() => page.remove());
  await fixture.whenStable();
  const names = () =>
    [...page.querySelectorAll('button')].map(
      (one) => one.getAttribute('aria-label') ?? one.textContent?.trim(),
    );
  const press = async (name: string) => {
    const found = [...page.querySelectorAll('button')][names().indexOf(name)];
    if (!found) throw new Error(`No button: ${name}`);
    found.click();
    await fixture.whenStable();
  };
  return { takeOut, fixture, page, names, press };
}

describe('the corrections that were sent', () => {
  it('have their points, their images and where their batch is, and each point can go', async () => {
    const { takeOut, page, names, press } = await show([report()]);
    expect(page.textContent).toContain('Planned');
    expect(page.querySelectorAll('img')).toHaveLength(3);
    expect(page.textContent).toContain('<b>P-1</b> slips');
    expect(page.querySelectorAll('.report-out')).toHaveLength(1);
    expect(page.querySelector('.report-out')?.textContent).toContain('Taken out by you');
    expect(names()).toEqual([
      'Back to the page',
      'Take all out',
      'Take out P-1: <b>P-1</b> slips',
      'Take out P-2: <b>P-2</b> slips',
    ]);
    await press('Take out P-2: <b>P-2</b> slips');
    expect(takeOut).toHaveBeenLastCalledWith('/work/clinic', 'corrections-2027-01-04', ['P-2']);
    // The button goes with its point: the keyboard is not left nowhere.
    expect(document.activeElement?.tagName).toBe('H2');
    await press('Take all out');
    expect(takeOut).toHaveBeenLastCalledWith('/work/clinic', 'corrections-2027-01-04', ['P-1', 'P-2']);
  });

  it('shows the part of the image that is around each pin, inside of the image', async () => {
    const points = [
      point('P-1'),
      point('P-2', { at: { x: 0, y: 800 } }),
      point('P-3', { device: 'phone', at: { x: 390, y: 0 }, size: { width: 390, height: 844 } }),
    ];
    const { page } = await show([report({ points })]);
    const parts = [...page.querySelectorAll<HTMLElement>('.report-part > div')].map(({ style }) => [
      style.left,
      style.top,
      style.width,
    ]);
    expect(parts).toEqual([
      ['-210px', '-135px', '640px'],
      ['0px', '-270px', '640px'],
      ['-72.5px', '0px', '292.5px'],
    ]);
  });

  it('cannot go once they are corrected, and it says why when the batch has just ended', async () => {
    const { page, names, takeOut, press, fixture } = await show([report()], 'fr');
    takeOut.mockResolvedValue('changed');
    await press('Tout retirer');
    await fixture.whenStable();
    expect(page.querySelector('[role=alert]')?.textContent?.trim()).toBeTruthy();
    for (const state of ['done', 'over'] as const) {
      fixture.componentRef.setInput('reports', [report({ state })]);
      await fixture.whenStable();
      expect(names()).toEqual(['Revenir à la page']);
    }
    expect(page.textContent).toContain('Plus rien à corriger');
  });
});
