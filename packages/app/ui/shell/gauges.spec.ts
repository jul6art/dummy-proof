import { TestBed } from '@angular/core/testing';
import type { Bridge, CostSettings, GaugesSeen, Measured } from '../../electron/api';
import { en } from '../text/en';
import { fr } from '../text/fr';
import { CostsSettings } from './costs-settings';
import { GaugesPanel } from './gauges';
import { GaugesPage } from './gauges-page';
import { BRIDGE, Preferences } from './preferences';
import { Workbench } from './workbench';

const clinic = { path: '/work/clinic', name: 'Clinic', progress: { stage: 4 } };
const usual: CostSettings = { proposals: 3, depth: 'standard', hasDrafters: true, statusLine: '' };

function set(bridge: Partial<Bridge>) {
  let tell: (path: string) => void = () => {};
  TestBed.configureTestingModule({
    providers: [
      {
        provide: BRIDGE,
        useValue: {
          onProject: () => {},
          onGauges: (listener: typeof tell) => {
            tell = listener;
          },
          openProject: async () => clinic,
          listProjects: async () => [clinic],
          detectAgent: async () => ({ found: false }),
          saveSettings: async () => {},
          models: async () => ({ session: {}, stages: {}, roles: {}, work: 'sub-agents', isFree: false }),
          measuredCosts: async () => ({ depths: {} }),
          ...bridge,
        },
      },
    ],
  });
  return { tell: (path: string) => tell(path) };
}

describe('the gauges', () => {
  async function show(first: GaugesSeen) {
    let said = first;
    const { tell } = set({ gauges: async () => said });
    await TestBed.inject(Workbench).open(clinic.path);
    const fixture = TestBed.createComponent(GaugesPanel);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const one = (selector: string) => element.querySelector<HTMLElement>(selector);
    return {
      one,
      say: async (gauges: GaugesSeen) => {
        said = gauges;
        tell(clinic.path);
        await fixture.whenStable();
        // What was asked is read, then drawn.
        await fixture.whenStable();
      },
      speak: async (language: 'en' | 'fr') => {
        await TestBed.inject(Preferences).change({ language });
        await fixture.whenStable();
      },
    };
  }

  it('show the plan, the model and the effort, and the rest under the pointer', async () => {
    const { one, say, speak } = await show({ stages: {} });
    await say({
      model: 'Opus',
      effort: 'medium',
      context: 8.4,
      plan: { used: 38, resetsAt: Date.now() },
      week: { used: 41 },
      stages: {},
    });
    expect(one('.gauge-value')?.textContent).toBe('38% used');
    expect(one('[role=meter]')?.getAttribute('aria-valuenow')).toBe('38');
    expect(one('.gauge-model')?.textContent).toContain('Opus, medium effort');
    expect(one('.gauge-model')?.title).toBe('Context used: 8%.');
    expect(one('.gauge-line')?.title).toMatch(/^It starts again at \d+:\d\d\s[AP]M\. This week: 41%\.$/);
    await speak('fr');
    expect(one('.gauge-model')?.textContent).toContain('Opus, effort moyen');
    // A level that is not known here is said as the agent says it.
    await say({ model: 'Opus', effort: 'extreme', stages: {} });
    expect(one('.gauge-model')?.textContent).toContain('Opus, effort extreme');
    await say({ model: 'Haiku', stages: {} });
    expect(one('.gauge-model')?.textContent).toMatch(/^Haiku Contexte/);
  });

  it('show a dash for what the agent does not say, and never a zero', async () => {
    const { one, say } = await show({ stages: {} });
    const isEmpty = () => {
      expect(one('.gauge-value')?.textContent).toBe('—');
      expect(one('[role=meter]')).toBeNull();
      expect(one('.gauge-line')?.title).toBe('This week: —.');
      expect(one('.gauge-model')?.title).toBe('Context used: —.');
    };
    isEmpty();
    expect(one('.gauge-model')?.textContent).toMatch(/^—/);
    await say({ model: 'Opus', stages: {} });
    isEmpty();
    await say({ plan: { used: 0 }, stages: {} });
    expect(one('.gauge-value')?.textContent).toBe('0% used');
  });

  it('change color near the end of the plan, without a word', async () => {
    const { one, say } = await show({ stages: {} });
    for (const [used, isHigh] of [
      [79, false],
      [80, true],
    ] as const) {
      await say({ plan: { used }, stages: {} });
      expect(one('.meter-value')?.classList.contains('meter-high'), String(used)).toBe(isHigh);
      expect(one('[role=alert]')).toBeNull();
    }
  });
});

describe('the page of the gauges', () => {
  async function show(gauges: GaugesSeen, answered?: number, bridge: Partial<Bridge> = {}) {
    set({ gauges: async () => gauges, ...bridge });
    await TestBed.inject(Workbench).open(clinic.path);
    const fixture = TestBed.createComponent(GaugesPage);
    for (const [name, value] of Object.entries({ path: clinic.path, stage: 4, answered }))
      fixture.componentRef.setInput(name, value);
    const tune = vi.fn();
    fixture.componentInstance.tune.subscribe(tune);
    await fixture.whenStable();
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const values = () => [...page.querySelectorAll('.tile-value')].map((one) => one.textContent?.trim());
    return { fixture, page, tune, values };
  }

  it('has six tiles: the plan, the model, the context, the connections, the stage and the project', async () => {
    const { fixture, page, tune, values } = await show(
      {
        model: 'Opus',
        effort: 'medium',
        context: 8.4,
        plan: { used: 38, resetsAt: Date.now() },
        week: { used: 41 },
        stages: { 0: 0.5, 2: 3, 4: 6 },
      },
      2,
    );
    expect(values()).toEqual(['38%', 'Opus', '8%', '2 of 2', '≈ $6.00', '≈ $9.50']);
    expect(page.querySelectorAll('[role=meter]')).toHaveLength(2);
    expect(page.textContent).toContain('This week: 41%.');
    expect(page.textContent).toContain('medium effort');
    expect(page.textContent).toContain('at the price of the list. With a plan, you do not pay this.');
    // A stage that the agent said nothing of is not free. The ones to come have no line.
    const costs = [...page.querySelectorAll('.tile-costs li')].map((one) => one.lastChild?.textContent);
    expect(costs).toEqual(['≈ $0.50', '—', '≈ $3.00', '—', '≈ $6.00']);
    [...page.querySelectorAll('button')]
      .find((one) => one.textContent?.includes('Open the settings'))
      ?.click();
    expect(tune).toHaveBeenCalledOnce();
    await TestBed.inject(Preferences).change({ language: 'fr' });
    await fixture.whenStable();
    expect(page.textContent).toContain('Trois réglages, sans toucher aux portes.');
  });

  it('has a dash for what the agent does not say', async () => {
    const { page, values } = await show({ stages: {} });
    expect(values()).toEqual(['—', '—', '—', '—', '—', '—']);
    expect(page.querySelector('[role=meter]')).toBeNull();
    // It can still come.
    expect(page.querySelector('[role=note]')).toBeNull();
  });

  it('says why the dashes stay with an agent that says nothing more', async () => {
    const codex = { ...clinic, agent: 'codex' as const };
    const theirs = { openProject: async () => codex, listProjects: async () => [codex] };
    const { page, values } = await show({ model: 'gpt-6.2-sol', stages: {} }, 2, theirs);
    expect(values()).toEqual(['—', 'gpt-6.2-sol', '—', '2 of 2', '—', '—']);
    expect(page.querySelector('[role=note]')?.textContent).toContain('Codex tells the app its model');
  });
});

describe('what the person lets the agents use', () => {
  async function show(
    saveCosts = vi.fn().mockResolvedValue(undefined),
    measured: Measured = { depths: {} },
    isStrange = false,
  ) {
    set({
      readCosts: async () => ({ costs: usual, isStrange }),
      saveCosts,
      measuredCosts: async () => measured,
    });
    const fixture = TestBed.createComponent(CostsSettings);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const settle = () => fixture.whenStable();
    const input = (selector: string) => {
      const found = page.querySelector<HTMLInputElement>(selector);
      if (!found) throw new Error(`no ${selector}`);
      return found;
    };
    return { page, saveCosts, settle, input };
  }

  it('is estimated, with the day, and never goes under what a gate asks for', async () => {
    const { page, input, settle, saveCosts } = await show();
    const values = [...page.querySelectorAll<HTMLInputElement>('input[type=radio]')].map(
      ({ value }) => value,
    );
    expect(values).toEqual(['3', '4', '5', 'light', 'standard', 'deep']);
    expect(page.textContent).toContain('estimated on December 27, 2026');
    // One for each choice, and one for the switch.
    expect(page.querySelectorAll('.choice .hint')).toHaveLength(6);
    expect(page.querySelector('.toggle .box-proof')?.textContent).toContain('About a tenth more');
    input('input[value="4"]').click();
    await settle();
    expect(saveCosts).toHaveBeenLastCalledWith({ ...usual, proposals: 4 });
    input('input[value="light"]').click();
    await settle();
    input('input[role=switch]').click();
    await settle();
    expect(saveCosts).toHaveBeenLastCalledWith({
      ...usual,
      proposals: 4,
      depth: 'light',
      hasDrafters: false,
    });
  });

  it('is what it has cost on their projects, once there are some, with how many of them', async () => {
    const { page, settle } = await show(undefined, {
      proposal: { amount: 0.8, projects: 3 },
      depths: { deep: { amount: 4.5, projects: 1 } },
      withDrafters: { amount: 2, projects: 3 },
      alone: { amount: 1.5, projects: 2 },
    });
    const hints = () => [...page.querySelectorAll('.choice .hint')].map((one) => one.textContent);
    expect(hints()).toMatchObject([
      'What the gate asks for.',
      'About $0.80 more on this stage, by what each proposal has cost on average (3 projects).',
      'About $1.60 more on this stage, by what each proposal has cost on average (3 projects).',
      en['costs.depth.light.about'],
      en['costs.depth.standard.about'],
      expect.stringContaining('a batch with it cost $4.50 on average (1 project).'),
    ]);
    const drafters = page.querySelector('.toggle .box-proof')?.textContent;
    expect(drafters).toContain(
      'cost $2.00 on average with it (3 projects). Without it, $1.50 on average (2 projects).',
    );
    expect(page.textContent).toContain('measured, at the price of the list');
    await TestBed.inject(Preferences).change({ language: 'fr' });
    await settle();
    expect(hints()[1]).toMatch(/^Environ 0,80\s\$US de plus sur cette étape.*\(3 projets\)\.$/);
  });

  it('keeps the command of their status line once they are done with it', async () => {
    const { page, input, settle, saveCosts } = await show();
    const button = page.querySelector('button');
    expect(button?.disabled).toBe(true);
    const line = input('input[type=text]');
    line.value = ' my-line --short ';
    line.dispatchEvent(new Event('input'));
    await settle();
    expect(saveCosts).not.toHaveBeenCalled();
    button?.click();
    await settle();
    expect(saveCosts).toHaveBeenLastCalledWith({ ...usual, statusLine: 'my-line --short' });
    await settle();
    expect(line.value).toBe('my-line --short');
    expect(button?.disabled).toBe(true);
  });

  it('says that a command was there and does not run, until they give theirs again', async () => {
    const { page, input, settle } = await show(undefined, undefined, true);
    const why = 'the app cannot tell that it wrote it';
    expect(page.querySelector('[role=status]')?.textContent).toContain(why);
    const line = input('input[type=text]');
    line.value = 'my-line';
    line.dispatchEvent(new Event('input'));
    await settle();
    page.querySelector('button')?.click();
    await settle();
    expect(page.textContent).not.toContain(why);
  });

  it('says that a choice was not saved, and shows the one before', async () => {
    const { page, input, settle } = await show(
      // Another process answers: what is asked is drawn before.
      vi.fn(async () => {
        await new Promise((later) => setTimeout(later, 50));
        throw new Error('disk full');
      }),
    );
    input('input[value="5"]').click();
    await settle();
    expect(input('input[value="5"]').checked).toBe(true);
    await vi.waitFor(() =>
      expect(page.querySelector('[role=alert]')?.textContent).toContain('was not saved'),
    );
    expect(input('input[value="3"]').checked).toBe(true);
  });

  it('has no word of alarm, in any language', () => {
    for (const texts of [en, fr])
      for (const [key, text] of Object.entries(texts))
        if (/^(costs|gauges|effort)\./.test(key))
          expect(`${key} ${text}`).not.toMatch(/warning|danger|attention|alert|careful|expensive/i);
  });
});
