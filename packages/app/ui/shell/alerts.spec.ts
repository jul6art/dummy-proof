import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { Bridge, GateSeen, Alerts as Said, Signal } from '../../electron/api';
import { Column } from './column';
import { BRIDGE } from './preferences';
import { SettingsPage } from './settings-page';
import { type Note, tunes } from './sounds';
import { Workbench } from './workbench';

const usual: Said = {
  sounds: true,
  volume: 60,
  events: { done: true, turn: true, waits: true, blocked: true },
  notices: true,
};
const clinic = { path: '/work/clinic', name: 'Clinic', progress: { stage: 4 } };
const garden = { path: '/work/garden', name: 'Garden', progress: { stage: 1 } };

/** What the synthesizer is asked: a note is its pitch, and its strength is the one it goes up to. */
const played: { pitch: number; loudest: number }[] = [];
class Param {
  setValueAtTime = () => {};
  exponentialRampToValueAtTime = () => {};
  linearRampToValueAtTime = (value: number) => {
    const last = played.at(-1);
    if (last) last.loudest = value;
  };
}
const pitches = (signal: Signal) => tunes[signal].map(([, , pitch]: Note) => pitch);

async function open(said: Said = usual, bridge: Partial<Bridge> = {}) {
  played.length = 0;
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running';
      currentTime = 0;
      destination = {};
    },
  );
  vi.stubGlobal(
    'OscillatorNode',
    class {
      constructor(_: unknown, { frequency }: { frequency: number }) {
        played.push({ pitch: frequency, loudest: 0 });
      }
      connect = (next: unknown) => next;
      start = () => {};
      stop = () => {};
    },
  );
  vi.stubGlobal(
    'GainNode',
    class {
      gain = new Param();
      connect = (next: unknown) => next;
    },
  );
  let hear: (path: string, signal: Signal) => void = () => {};
  let show: (path: string) => void = () => {};
  const saveAlerts = vi.fn().mockResolvedValue(undefined);
  const fillField = vi.fn().mockResolvedValue('kept');
  const saveSettings = vi.fn().mockResolvedValue(undefined);
  const gates = signal<GateSeen[]>([{ name: 'secrets', isOn: true }]);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: BRIDGE,
        useValue: {
          readAlerts: async () => said,
          onGauges: () => {},
          gauges: async () => ({ stages: {} }),
          models: async () => ({ session: {}, stages: {}, roles: {}, work: 'sub-agents', isFree: false }),
          saveAlerts,
          saveSettings,
          fillField,
          version: async () => '1.2.3',
          gates: async () => gates(),
          onProject: () => {},
          onSignal: (listener: typeof hear) => {
            hear = listener;
          },
          onShow: (listener: typeof show) => {
            show = listener;
          },
          openProject: async () => clinic,
          listProjects: async () => [clinic, garden],
          detectAgent: async () => ({ found: false }),
          identity: async () => ({
            values: {},
            missing: [],
            usual: {},
            repository: 'own',
            offered: {},
            packs: [],
          }),
          readings: async () => [],
          ...bridge,
        },
      },
    ],
  });
  const workbench = TestBed.inject(Workbench);
  await workbench.open(clinic.path);
  const column = TestBed.createComponent(Column);
  const settings = TestBed.createComponent(SettingsPage);
  const settle = async () => {
    await column.whenStable();
    await settings.whenStable();
  };
  await settle();
  const page = settings.nativeElement as HTMLElement;
  const side = column.nativeElement as HTMLElement;
  const press = async (from: HTMLElement, name: string) => {
    const button = [...from.querySelectorAll('button')].find(
      (one) => (one.getAttribute('aria-label') ?? one.textContent.trim()) === name,
    );
    if (!button) throw new Error(`no button: ${name}`);
    button.click();
    await settle();
  };
  const toggle = async (name: string) => {
    const label = [...page.querySelectorAll('label')].find((one) => one.textContent.includes(name));
    label?.querySelector('input')?.click();
    await settle();
  };
  return {
    page,
    side,
    press,
    toggle,
    settle,
    workbench,
    saveAlerts,
    saveSettings,
    fillField,
    gates,
    hear: async (path: string, signal: Signal) => {
      played.length = 0;
      hear(path, signal);
      await settle();
      return played.map(({ pitch }) => pitch);
    },
    show: (path: string) => show(path),
  };
}

// The next file may run in the same page.
afterEach(() => vi.unstubAllGlobals());

describe('the sounds', () => {
  it('has one for each event, and no two are the same', async () => {
    const { hear } = await open();
    for (const signal of ['done', 'turn', 'waits', 'blocked'] as const)
      expect(await hear(clinic.path, signal)).toEqual(pitches(signal));
    expect(new Set(Object.values(tunes).map((notes) => JSON.stringify(notes))).size).toBe(4);
    for (const notes of Object.values(tunes))
      expect(Math.max(...notes.map(([at, lasts]) => at + lasts))).toBeLessThan(1);
  });

  it('plays nothing when they are off, nor for an event whose sound is off', async () => {
    const { hear, press, toggle, side, page, saveAlerts } = await open();
    await press(page, 'Sounds and notifications');
    await toggle('The agent finished its turn');
    expect(saveAlerts).toHaveBeenLastCalledWith({ ...usual, events: { ...usual.events, turn: false } });
    expect(await hear(clinic.path, 'turn')).toEqual([]);
    expect(await hear(clinic.path, 'waits')).toEqual(pitches('waits'));
    // The button of the column, for all of them at once.
    await press(side, 'Turn the sounds off');
    expect(saveAlerts).toHaveBeenLastCalledWith(expect.objectContaining({ sounds: false }));
    expect(await hear(clinic.path, 'waits')).toEqual([]);
    await press(side, 'Turn the sounds on');
    expect(await hear(clinic.path, 'waits')).toEqual(pitches('waits'));
  });

  it('is as loud as the person wants, and lets them listen', async () => {
    const { page, press, hear, settle, saveAlerts } = await open();
    await press(page, 'Sounds and notifications');
    played.length = 0;
    await press(page, 'Listen: The agent is blocked');
    expect(played.map(({ pitch }) => pitch)).toEqual(pitches('blocked'));
    const before = played[0]?.loudest ?? 0;
    expect(before).toBeGreaterThan(0);
    const slider = page.querySelector<HTMLInputElement>('input[type=range]');
    if (!slider) throw new Error('no slider');
    slider.value = '20';
    slider.dispatchEvent(new Event('input'));
    await settle();
    expect(saveAlerts).toHaveBeenLastCalledWith({ ...usual, volume: 20 });
    await hear(clinic.path, 'done');
    expect(played[0]?.loudest).toBeLessThan(before);
    expect(played[0]?.loudest).toBeGreaterThan(0);
    slider.value = '0';
    slider.dispatchEvent(new Event('input'));
    await settle();
    expect(await hear(clinic.path, 'done')).toEqual([]);
  });

  it('goes back to what it was when it cannot be saved', async () => {
    const saveAlerts = vi.fn().mockRejectedValue(new Error('disk full'));
    const { side, press, hear } = await open(usual, { saveAlerts });
    await press(side, 'Turn the sounds off');
    expect(await hear(clinic.path, 'turn')).toEqual(pitches('turn'));
  });
});

describe('a project that is not on screen', () => {
  it('has a mark until the person opens it', async () => {
    const { side, hear, press, settle, workbench, show } = await open({ ...usual, sounds: false });
    const marks = () => [...side.querySelectorAll('.project-mark')].map((one) => one.textContent);
    await hear(clinic.path, 'waits');
    expect(marks()).toEqual([]);
    await hear(garden.path, 'waits');
    expect(marks()).toEqual(['waiting for you']);
    expect(side.querySelector('.project-mark')?.closest('button')?.textContent).toContain('Garden');
    await hear(garden.path, 'blocked');
    expect(marks()).toEqual(['blocked']);
    // Under the settings, the one they come from is not on screen either.
    await press(side, 'Settings');
    await hear(clinic.path, 'done');
    expect(marks()).toEqual(['finished', 'blocked']);
    await press(side, 'Settings');
    expect(marks()).toEqual(['blocked']);
    // By a notification too.
    show(garden.path);
    await vi.waitFor(() => expect(workbench.current()?.path).toBe(garden.path));
    await settle();
    expect(marks()).toEqual([]);
  });
});

describe('the settings on screen', () => {
  it('changes the theme, the language and how the agent draws, in place', async () => {
    const { page, saveSettings, settle } = await open();
    const pick = async (value: string) => {
      page.querySelector<HTMLInputElement>(`input[value="${value}"]`)?.click();
      await settle();
    };
    await pick('light');
    expect(saveSettings).toHaveBeenLastCalledWith({ theme: 'light', language: 'en', display: 'modern' });
    await pick('fr');
    expect(page.querySelector('h1')?.textContent).toBe('Réglages');
    expect(page.textContent).toContain("Celui de l'ordinateur");
    // Beside them, how the agent draws, with what each way means.
    expect(page.querySelector<HTMLInputElement>('input[value="modern"]')?.checked).toBe(true);
    expect(page.textContent).toContain("Il compte à partir du prochain démarrage de l'agent.");
    await pick('classic');
    expect(saveSettings).toHaveBeenLastCalledWith({ theme: 'light', language: 'fr', display: 'classic' });
  });

  it('turns a gate in option of the project on and off', async () => {
    const { page, press, toggle, fillField, gates } = await open();
    await press(page, 'Optional gates');
    expect(page.textContent).toContain('Keys and passwords');
    gates.set([{ name: 'secrets', isOn: false }]);
    await toggle('Keys and passwords');
    expect(fillField).toHaveBeenLastCalledWith(clinic.path, 'gates', 'none');
    await toggle('Keys and passwords');
    expect(fillField).toHaveBeenLastCalledWith(clinic.path, 'gates', 'secrets');
  });

  it('says that the usual gate is left out, when another one stays', async () => {
    const { page, press, toggle, fillField, gates } = await open();
    gates.set([
      { name: 'secrets', isOn: true },
      { name: 'strict', isOn: true },
    ]);
    await press(page, 'Optional gates');
    await toggle('Keys and passwords');
    expect(fillField).toHaveBeenLastCalledWith(clinic.path, 'gates', 'none, strict');
    await toggle('strict');
    expect(fillField).toHaveBeenLastCalledWith(clinic.path, 'gates', 'secrets');
  });

  it('says of a gate what its pack says of it, before the person takes it', async () => {
    const { page, press, toggle, fillField, gates } = await open();
    const label = { en: 'No known flaw', fr: 'Aucune faille connue' };
    const about = { en: 'npm asks its registry', fr: 'npm interroge son registre' };
    gates.set([
      { name: 'dependencies', isOn: false, label, about },
      { name: 'secrets', isOn: true },
    ]);
    await press(page, 'Optional gates');
    expect(page.textContent).toContain('npm asks its registry');
    await toggle('No known flaw');
    expect(fillField).toHaveBeenLastCalledWith(clinic.path, 'gates', 'dependencies, secrets');
  });

  it('says why a gate stays as it was', async () => {
    const { page, press, toggle } = await open(usual, { fillField: async () => 'damaged' });
    await press(page, 'Optional gates');
    await toggle('Keys and passwords');
    expect(page.querySelector('[role=alert]')).not.toBeNull();
  });

  it('has the sheet of the project, and what the app is', async () => {
    const { page, press, workbench, settle } = await open();
    await press(page, 'Project');
    expect(page.querySelector('dp-identity-panel')).not.toBeNull();
    await press(page, 'About');
    expect(page.textContent).toContain('Dummy-Proof 1.2.3');
    expect(page.textContent).toContain('no telemetry');
    const versions = [...page.querySelectorAll('a')].find((one) => one.textContent === 'See the versions');
    expect(versions?.getAttribute('href')).toMatch(/^https:\/\/github\.com\/.+\/releases$/);
    expect(versions?.target).toBe('_blank');
    expect(page.textContent).not.toContain('beta');
    // Without a project behind, there is nothing of a project.
    workbench.leave();
    await settle();
    expect([...page.querySelectorAll('[role=tab]')].map((one) => one.textContent.trim())).toEqual([
      'Appearance',
      'Sounds and notifications',
      'Costs',
      'About',
    ]);
  });

  it('says that the app is a beta, until its first whole version', async () => {
    const { page, press } = await open(usual, { version: async () => '0.1.0' });
    await press(page, 'About');
    expect(page.textContent).toContain('Dummy-Proof 0.1.0 · beta');
  });
});
