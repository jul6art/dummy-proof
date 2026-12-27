import { TestBed } from '@angular/core/testing';
import type { Bridge, GaugesSeen, ModelsChosen, ModelsSeen } from '../../electron/api';
import { GaugesPanel } from './gauges';
import { BRIDGE, Preferences } from './preferences';
import { RolesTable } from './roles-table';
import { Workbench } from './workbench';

const clinic = { path: '/work/clinic', name: 'Clinic', progress: { stage: 4 } };
const nothing: ModelsSeen = { session: {}, roles: {}, work: 'sub-agents', running: {}, isFree: true };

/** The app beside: it keeps what is saved, and starts the agent again with it. */
function set(first: Partial<ModelsSeen>, gauges: Partial<GaugesSeen> = {}, bridge: Partial<Bridge> = {}) {
  let seen: ModelsSeen = { ...nothing, ...first };
  let tell: (path: string) => void = () => {};
  const saveModels = vi.fn(async (_: string, chosen: ModelsChosen) => {
    seen = { ...seen, ...chosen };
  });
  const changeSession = vi.fn(async () => {
    if (seen.isFree) seen = { ...seen, running: seen.session };
    return seen.isFree;
  });
  TestBed.configureTestingModule({
    providers: [
      {
        provide: BRIDGE,
        useValue: {
          onProject: (listener: typeof tell) => {
            tell = listener;
          },
          onGauges: () => {},
          gauges: async () => ({ stages: {}, ...gauges }),
          models: async () => seen,
          saveModels,
          changeSession,
          openProject: async () => clinic,
          listProjects: async () => [clinic],
          detectAgent: async () => ({ found: false }),
          saveSettings: async () => {},
          ...bridge,
        },
      },
    ],
  });
  return {
    saveModels,
    changeSession,
    /** Something happens in the project. */
    happen: (change: Partial<ModelsSeen>) => {
      seen = { ...seen, ...change };
      tell(clinic.path);
    },
  };
}

async function show<T>(component: new () => T) {
  await TestBed.inject(Workbench).open(clinic.path);
  const fixture = TestBed.createComponent(component);
  const page = fixture.nativeElement as HTMLElement;
  document.body.append(page);
  onTestFinished(() => page.remove());
  const settle = async () => {
    // What is asked is read, then drawn.
    for (let i = 0; i < 4; i++) await fixture.whenStable();
  };
  await settle();
  const button = (text: string) =>
    [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === text);
  const press = async (text: string) => {
    button(text)?.click();
    await settle();
  };
  return { page, settle, button, press };
}

describe('the model and the effort of the session', () => {
  async function open(...given: Parameters<typeof set>) {
    const app = set(...given);
    const shown = await show(GaugesPanel);
    const line = shown.page.querySelector<HTMLElement>('.gauge-model');
    line?.click();
    await shown.settle();
    const panel = () => shown.page.querySelector<HTMLElement>('dp-models-panel');
    const pick = async (rank: number, name: string) => {
      const set = panel()?.querySelectorAll('fieldset')[rank];
      const label = [...(set?.querySelectorAll('label') ?? [])].find(
        (one) => one.textContent?.trim() === name,
      );
      label?.querySelector('input')?.click();
      await shown.settle();
    };
    const picked = () =>
      [...(panel()?.querySelectorAll('label:has(:checked)') ?? [])].map((one) => one.textContent?.trim());
    return { ...app, ...shown, line, panel, pick, picked };
  }

  it('open from the line of the gauge, on what is chosen, and close with a key', async () => {
    const { line, panel, picked } = await open(
      { session: { model: 'opus' } },
      { model: 'Opus 5.6', effort: 'medium' },
    );
    expect(line?.getAttribute('aria-expanded')).toBe('true');
    expect(picked()).toEqual(['Opus', 'My settings']);
    const names = [...(panel()?.querySelectorAll('label') ?? [])].map((one) => one.textContent?.trim());
    expect(names).toEqual([
      ...['My settings', 'Fable', 'Opus', 'Sonnet', 'Haiku'],
      ...['My settings', 'Low', 'Medium', 'High', 'Very high', 'Maximum'],
    ]);
    // The keys are at once on the choice.
    expect(document.activeElement?.closest('label')?.textContent?.trim()).toBe('Opus');
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await TestBed.inject(Preferences);
    await new Promise((done) => setTimeout(done));
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(line);
  });

  it('change now, with what it costs said before, and what it does', async () => {
    const { button, press, pick, panel, saveModels, changeSession } = await open(
      { session: {}, roles: { tester: { model: 'haiku' } } },
      { model: 'Opus 5.6' },
    );
    expect(button('Change now')?.disabled).toBe(true);
    expect(button('At the next resumption')?.disabled).toBe(true);
    await pick(1, 'High');
    // The model stays: nothing is read again.
    expect(panel()?.textContent).not.toContain('read again');
    expect(button('Change now')?.disabled).toBe(false);
    await pick(0, 'Sonnet');
    const said = panel()?.textContent;
    expect(said).toContain('About 2 times less. By the price list of December 27, 2026');
    expect(said).toContain('The conversation is read again in full, once.');
    expect(said).toContain('have not sent yet is lost');
    await press('Change now');
    expect(saveModels).toHaveBeenCalledExactlyOnceWith(clinic.path, {
      session: { model: 'sonnet', effort: 'high' },
      roles: { tester: { model: 'haiku' } },
    });
    expect(changeSession).toHaveBeenCalledExactlyOnceWith(clinic.path);
    expect(panel()).toBeNull();
  });

  it('wait for the next time when the agent is at work, and say why', async () => {
    const { button, press, pick, panel, happen, settle, saveModels, changeSession } = await open({
      isFree: false,
    });
    await pick(0, 'Haiku');
    expect(button('Change now')?.disabled).toBe(true);
    expect(panel()?.textContent).toContain('The agent is at work');
    happen({ isFree: true });
    await settle();
    expect(button('Change now')?.disabled).toBe(false);
    happen({ isFree: false });
    await settle();
    await press('At the next resumption');
    expect(saveModels).toHaveBeenCalledOnce();
    expect(changeSession).not.toHaveBeenCalled();
    expect(panel()).toBeNull();
  });

  it('say it when the agent started to work meanwhile, and keep the choice for the next time', async () => {
    const { press, pick, panel, saveModels } = await open({}, {}, { changeSession: async () => false });
    await pick(0, 'Haiku');
    await press('Change now');
    expect(saveModels).toHaveBeenCalledOnce();
    expect(panel()?.querySelector('[role=alert]')?.textContent).toContain('The agent is at work');
  });

  it('go back to the settings of the person for the next new session, and say so', async () => {
    const chosen = { model: 'opus', effort: 'low' } as const;
    const { button, press, pick, panel, saveModels } = await open({ session: chosen, running: chosen });
    await pick(0, 'My settings');
    await pick(1, 'My settings');
    expect(panel()?.textContent).toContain('one that is resumed keeps its own');
    // The conversation would keep them: starting it again changes nothing.
    expect(button('Change now')?.disabled).toBe(true);
    await press('At the next resumption');
    expect(saveModels).toHaveBeenCalledExactlyOnceWith(clinic.path, { session: {}, roles: {} });
  });

  it('are for the next time when no agent runs', async () => {
    const { button, pick, panel, happen, settle } = await open({});
    happen({ running: undefined as never });
    await settle();
    await pick(0, 'Fable');
    expect(button('Change now')).toBeUndefined();
    expect(panel()?.textContent).not.toContain('at work');
    expect(button('At the next resumption')?.disabled).toBe(false);
  });

  it('show what the agent says, and what was asked for under the pointer when it is something else', async () => {
    set({ session: { model: 'opus', effort: 'xhigh' } }, { model: 'Sonnet 5.6', effort: 'high', context: 8 });
    const { page, settle } = await show(GaugesPanel);
    const line = page.querySelector<HTMLElement>('.gauge-model');
    expect(line?.querySelector('span')?.firstChild?.textContent).toBe('Sonnet 5.6, high effort');
    expect(line?.title).toBe('You asked for Opus, very high effort. Context used: 8%.');
    await TestBed.inject(Preferences).change({ language: 'fr' });
    await settle();
    expect(line?.title).toMatch(/^Vous avez demandé Opus, effort très élevé\. Contexte/);
  });

  it('say nothing more when the agent has what was asked for, or says nothing', async () => {
    set({ session: { effort: 'high' } }, { model: 'Opus 5.6', effort: 'high' });
    const { page } = await show(GaugesPanel);
    expect(page.querySelector<HTMLElement>('.gauge-model')?.title).toBe('Context used: —.');
  });
});

describe('the models of the roles', () => {
  async function open(...given: Parameters<typeof set>) {
    const app = set(...given);
    const shown = await show(RolesTable);
    const lists = () => [...shown.page.querySelectorAll<HTMLButtonElement>('[role=combobox]')];
    const rows = () =>
      [...shown.page.querySelectorAll('tbody tr')].map((row) =>
        [
          row.querySelector('th')?.textContent,
          ...[...row.querySelectorAll('[role=combobox] span:first-child')].map((one) => one.textContent),
          row.querySelector('.roles-estimate')?.textContent,
        ].map((text) => text?.trim()),
      );
    const type = async (list: HTMLElement | undefined, ...keys: string[]) => {
      for (const key of keys) {
        list?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await shown.settle();
      }
    };
    return { ...app, ...shown, lists, rows, type };
  }

  it('are in a table, with what each choice costs beside the model of the session', async () => {
    const { rows } = await open(
      {
        roles: {
          drafter: { model: 'sonnet' },
          tester: { model: 'haiku', effort: 'low' },
          quality: { effort: 'high' },
        },
      },
      { model: 'Opus 5.6' },
    );
    expect(rows()).toEqual([
      ['Review of the batches', 'As the session', 'High', '—'],
      ['Writing of the specs and the decision records', 'Sonnet', 'As the session', 'About 2 times less.'],
      ['Planner', 'As the session', 'As the session', '—'],
      ['Developer', 'As the session', 'As the session', '—'],
      ['Tester', 'Haiku', 'Low', 'About 8 times less.'],
    ]);
  });

  it('are chosen with the keys alone, and go back to the ones of the session', async () => {
    const { lists, type, saveModels, page, rows } = await open({ session: { model: 'opus' } });
    const [model, effort] = [lists()[8], lists()[9]];
    expect(model?.getAttribute('aria-label')).toBe('Model: Tester');
    await type(model, 'ArrowDown');
    expect(model?.getAttribute('aria-expanded')).toBe('true');
    const reached = () =>
      page.querySelector(`#${model?.getAttribute('aria-activedescendant')}`)?.textContent?.trim();
    expect(reached()).toBe('As the session');
    await type(model, 'h');
    expect(reached()).toBe('Haiku');
    await type(model, 'ArrowUp', 'ArrowDown', 'ArrowDown', 'Enter');
    expect(saveModels).toHaveBeenLastCalledWith(clinic.path, {
      session: { model: 'opus' },
      roles: { tester: { model: 'haiku' } },
    });
    expect(page.querySelector('[role=listbox]')).toBeNull();
    expect(document.activeElement).toBe(model);
    await type(effort, 'ArrowDown', 'ArrowDown', ' ');
    expect(rows()[4]).toEqual(['Tester', 'Haiku', 'Low', 'About 8 times less.']);
    // Left without a choice, nothing is saved.
    await type(effort, 'ArrowDown', 'End', 'Escape');
    expect(saveModels).toHaveBeenCalledTimes(2);
    await type(effort, 'ArrowDown', 'Home', 'Enter');
    await type(model, 'ArrowDown', 'Home', 'Enter');
    // No role with nothing in it.
    expect(saveModels).toHaveBeenLastCalledWith(clinic.path, { session: { model: 'opus' }, roles: {} });
  });

  it('open on the letter that is typed, and Tab takes the one that is reached', async () => {
    const { lists, type, saveModels, page } = await open({});
    const [model] = lists();
    const reached = () =>
      page.querySelector(`#${model?.getAttribute('aria-activedescendant')}`)?.textContent?.trim();
    await type(model, 'h');
    expect(reached()).toBe('Haiku');
    await type(model, 'Escape');
    // A letter that no name starts with opens it where it was. The keys of the system are left to it.
    await type(model, 'z');
    expect(reached()).toBe('As the session');
    await type(model, 'Escape', 'F5', 'Tab');
    expect(page.querySelector('[role=listbox]')).toBeNull();
    model?.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', metaKey: true, bubbles: true }));
    expect(page.querySelector('[role=listbox]')).toBeNull();
    await type(model, 's');
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    model?.dispatchEvent(tab);
    // It goes on to the next field all the same.
    expect(tab.defaultPrevented).toBe(false);
    await vi.waitFor(() => expect(page.querySelector('[role=listbox]')).toBeNull());
    expect(saveModels).toHaveBeenCalledExactlyOnceWith(clinic.path, {
      session: {},
      roles: { quality: { model: 'sonnet' } },
    });
  });

  it('are chosen with the pointer, and close when the person goes elsewhere', async () => {
    const { lists, settle, page, saveModels } = await open({});
    const [first, second] = lists();
    first?.click();
    await settle();
    const options = [...page.querySelectorAll<HTMLElement>('[role=option]')];
    expect(options.map((one) => one.getAttribute('aria-selected'))).toEqual([
      'true',
      ...Array(4).fill('false'),
    ]);
    options[1]?.click();
    await settle();
    expect(saveModels).toHaveBeenLastCalledWith(clinic.path, {
      session: {},
      roles: { quality: { model: 'fable' } },
    });
    first?.click();
    await settle();
    first?.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: second ?? null }));
    await settle();
    expect(page.querySelector('[role=listbox]')).toBeNull();
  });

  it('are out of use when the project works in series, and say why', async () => {
    const { lists, page } = await open({ work: 'in-series', roles: { tester: { model: 'haiku' } } });
    expect(lists().every(({ disabled }) => disabled)).toBe(true);
    expect(page.querySelector('[role=note]')?.textContent).toContain('works in series');
  });

  it('stay as they were when they cannot be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { type, lists, page, rows } = await open(
      {},
      {},
      { saveModels: () => Promise.reject(new Error('disk full')) },
    );
    await type(lists()[0], 'ArrowDown', 'ArrowDown', 'Enter');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('not saved');
    expect(rows()[0]?.[1]).toBe('As the session');
  });
});
