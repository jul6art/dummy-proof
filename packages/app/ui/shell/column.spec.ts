// The list of the projects: what is in it, what leaves it, and the ones that nobody has opened yet.
import { TestBed } from '@angular/core/testing';
import type { Added, Chosen, Project } from '../../electron/api';
import { Column } from './column';
import { BRIDGE, Preferences } from './preferences';
import { Workbench } from './workbench';

const clinic: Project = { path: '/work/clinic', name: 'Clinic', progress: { stage: 4 } };
const gone: Project = { path: '/work/gone', name: 'Gone' };
const atlas: Project = { path: '/work/atlas', name: 'Atlas', progress: { stage: 0, isNew: true } };
const stock: Project = { path: '/work/stock', name: 'Stock', progress: { stage: 0, isNew: true } };

async function show(list: Project[], more: object = {}, language: 'en' | 'fr' = 'en') {
  const kept = [...list];
  const bridge = {
    listProjects: vi.fn(async () => [...kept]),
    forgetProject: vi.fn(async (path: string) => {
      const at = kept.findIndex((one) => one.path === path);
      if (at >= 0) kept.splice(at, 1);
    }),
    openProject: vi.fn(async (path: string) => ({ path, name: 'x' })),
    models: async () => ({ session: {}, stages: {}, roles: {}, work: 'sub-agents', isFree: false }),
    lookAtFolder: vi.fn(async (path: string): Promise<Chosen> => ({ path, holds: 'code', files: 3 })),
    addProjects: vi.fn(async (): Promise<Added | undefined> => {
      kept.push(atlas, stock);
      return { found: 3, added: 2 };
    }),
    detectAgent: async () => ({ found: false }),
    onProject: () => {},
    onSignal: () => {},
    onShow: () => {},
    onGauges: () => {},
    readAlerts: async () => ({ sounds: true, volume: 60, events: {}, notices: true }),
    gauges: async () => ({ stages: {} }),
    readSettings: async () => ({ theme: 'dark', language }),
    ...more,
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const workbench = TestBed.inject(Workbench);
  await workbench.refresh();
  const fixture = TestBed.createComponent(Column);
  const element = fixture.nativeElement as HTMLElement;
  // The focus only goes to what is in the page.
  document.body.append(element);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await fixture.whenStable();
      await new Promise((done) => setTimeout(done));
    }
  };
  await settle();
  // A project is called by its name, whatever is said of it below.
  const nameOf = (one: Element | null) =>
    one?.getAttribute('aria-label') ?? (one?.querySelector('strong') ?? one)?.textContent?.trim();
  const press = async (name: string) => {
    const found = [...element.querySelectorAll('button')].find((one) => nameOf(one) === name);
    if (!found) throw new Error(`No button: ${name}`);
    found.focus();
    found.click();
    await settle();
  };
  const groups = () =>
    [...element.querySelectorAll('.projects ul')].map((list) => [
      element.querySelector(`#${list.getAttribute('aria-labelledby')}`)?.textContent,
      ...[...list.querySelectorAll('strong')].map((one) => one.textContent),
    ]);
  const said = () => element.querySelector('[role=status]')?.textContent?.trim();
  return { bridge, element, groups, nameOf, press, said, settle, workbench };
}

describe('the list of the projects', () => {
  it('asks once before one leaves it, says what stays, and can be told no', async () => {
    const { bridge, element, groups, nameOf, press } = await show([clinic, gone]);
    await press('Remove Clinic from the list');
    expect(bridge.forgetProject).not.toHaveBeenCalled();
    expect(element.textContent).toContain('Its folder and its state stay where they are.');
    expect(nameOf(document.activeElement)).toBe('Remove');
    await press('Keep it');
    expect(element.textContent).not.toContain('Its folder and its state');
    expect(nameOf(document.activeElement)).toBe('Remove Clinic from the list');
    await press('Remove Clinic from the list');
    await press('Remove');
    expect(bridge.forgetProject).toHaveBeenCalledExactlyOnceWith(clinic.path);
    expect(groups()).toEqual([['Current projects', 'Gone']]);
    // Who takes several off with the keys goes on from there.
    expect(nameOf(document.activeElement)).toBe('Remove Gone from the list');
  });

  it('does not come back to what was asked before one left it, however late that is answered', async () => {
    let answer = (_: Project[]) => {};
    const late = new Promise<Project[]>((done) => {
      answer = done;
    });
    let changed = (_: string) => {};
    const onProject = (listener: typeof changed) => {
      changed = listener;
    };
    const { bridge, press, groups, settle } = await show([clinic, gone], { onProject });
    // Its agent ends, and says so before it is off the list.
    bridge.listProjects.mockReturnValueOnce(late);
    changed(clinic.path);
    await press('Remove Clinic from the list');
    await press('Remove');
    expect(groups()).toEqual([['Current projects', 'Gone']]);
    answer([clinic, gone]);
    await settle();
    expect(groups()).toEqual([['Current projects', 'Gone']]);
  });

  it('gives the keyboard back where it was, in whatever order they were looked at', async () => {
    const { nameOf, press } = await show([atlas, clinic, gone]);
    await press('Remove Clinic from the list');
    await press('Keep it');
    expect(nameOf(document.activeElement)).toBe('Remove Clinic from the list');
  });

  it('lets one that is gone, or was never opened, leave at once', async () => {
    const { bridge, groups, press } = await show([clinic, gone, atlas]);
    await press('Remove Gone from the list');
    await press('Remove Atlas from the list');
    expect(bridge.forgetProject.mock.calls).toEqual([[gone.path], [atlas.path]]);
    expect(groups()).toEqual([['Current projects', 'Clinic']]);
  });

  it('leaves the page of the one that they take off', async () => {
    const { press, workbench } = await show([clinic]);
    await press('Clinic');
    expect(workbench.current()?.path).toBe(clinic.path);
    await press('Remove Clinic from the list');
    await press('Remove');
    expect(workbench.current()).toBeUndefined();
    expect(workbench.failure()).toBeUndefined();
  });

  it('keeps the ones that were never opened apart, and leads to the page where they sign', async () => {
    const { bridge, element, groups, press, workbench } = await show([clinic, atlas, stock]);
    expect(groups()).toEqual([
      ['Current projects', 'Clinic'],
      ['Not opened yet', 'Atlas', 'Stock'],
    ]);
    // A stage would say that it was begun.
    expect(element.textContent).not.toContain('Stage 0');
    await press('Atlas');
    expect(bridge.lookAtFolder).toHaveBeenCalledExactlyOnceWith(atlas.path);
    expect(workbench.entrance()).toEqual({ path: atlas.path });
    expect(bridge.openProject).not.toHaveBeenCalled();
    expect(element.querySelector('[aria-current=page]')?.textContent).toContain('Atlas');
  });

  it('starts from the launch screen when there is no code to work in', async () => {
    const seen: Chosen = { path: atlas.path, holds: 'nothing' };
    const { press, workbench } = await show([atlas], { lookAtFolder: async () => seen });
    await press('Atlas');
    expect(workbench.entrance()).toBeUndefined();
    expect(workbench.folder()).toEqual(seen);
  });

  it('opens the one that has become a project since', async () => {
    const lookAtFolder = async (path: string) => ({ path, holds: 'project' as const });
    const { bridge, press } = await show([atlas], { lookAtFolder });
    await press('Atlas');
    expect(bridge.openProject).toHaveBeenCalledExactlyOnceWith(atlas.path);
  });

  it('adds the projects of a folder at once, and says how many', async () => {
    const { groups, press, said } = await show([clinic]);
    expect(said()).toBe('');
    await press('Add my projects');
    expect(said()).toBe('2 projects added.');
    expect(groups()[1]).toEqual(['Not opened yet', 'Atlas', 'Stock']);
  });

  it.each([
    [{ found: 1, added: 1 }, '1 projet ajouté.'],
    [{ found: 3, added: 0 }, 'Tous ses projets sont déjà dans la liste.'],
    [{ found: 0, added: 0 }, 'Aucun projet dans ce dossier : un projet a un dépôt git.'],
    [undefined, ''],
  ])('says what a folder brought: %j', async (added, words) => {
    const { press, said } = await show([clinic], { addProjects: async () => added }, 'fr');
    await press('Ajouter mes projets');
    expect(said()).toBe(words);
  });
});
