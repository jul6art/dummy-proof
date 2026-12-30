import { computed, DestroyRef, Injectable, inject, signal } from '@angular/core';
import type { Added, Agent, AgentName, Chosen, Project, ReadingFor } from '../../electron/api';
import type { PlainKey } from '../text/en';
import { BRIDGE } from './preferences';

/** What the person gave on the launch screen. The kickoff starts from it. */
export interface Start {
  idea: string;
  brief?: string;
  shortcut?: PlainKey;
  /** They take on the code that the folder has. */
  adopts?: boolean;
}

/** A folder that has code, for who wants to work in it at once, and what they had said on the launch screen. */
export interface Entrance {
  path: string;
  agent?: AgentName;
  /** What they want changed first. */
  words?: string;
  /** The name of the file that they had attached: this way in does not take it. */
  brief?: string;
}

/** What the shortcut they used says the agent takes after. */
export function afterOf(start: Start | undefined): ReadingFor | undefined {
  if (start?.shortcut === 'launch.model') return 'model';
  return start?.shortcut === 'launch.rules' ? 'rules' : undefined;
}

/** The project of this window, when it has one of its own. */
function ownOf(hash: string): string | undefined {
  const [, path] = hash.match(/^#project=(.+)$/) ?? [];
  return path && decodeURIComponent(path);
}

/** The projects, the agent, and which project is on screen. */
@Injectable({ providedIn: 'root' })
export class Workbench {
  private readonly bridge = inject(BRIDGE);
  private readonly path = signal<string | undefined>(undefined);
  private readonly starts = signal<Readonly<Record<string, Start>>>({});
  private readonly changes = signal<Readonly<Record<string, number>>>({});
  private search: Promise<void> | undefined;
  /** This window is the one of a project, that the person took out of the one of the app. */
  readonly own = ownOf(location.hash);

  /** Not read yet when undefined. */
  readonly projects = signal<readonly Project[] | undefined>(undefined);
  /** Not known yet when undefined. */
  readonly agent = signal<Agent | undefined>(undefined);
  /** What just failed, said on the page the person is on. */
  readonly failure = signal<PlainKey | undefined>(undefined);
  readonly current = computed(() => this.projects()?.find(({ path }) => path === this.path()));
  /** The page that they sign to work in a project as it is, in the place of the launch screen. */
  readonly entrance = signal<Entrance | undefined>(undefined);
  /** A folder of the list that has nothing to lead yet: the launch screen starts with it. */
  readonly folder = signal<Chosen | undefined>(undefined);
  /** What they had typed on the launch screen, for them to find it there again. */
  private typed = '';
  /** The settings are on screen, over the project or the launch screen. */
  readonly isSettings = signal(false);
  /** The gauges of the project on screen, in the place of its tabs. */
  readonly isGauges = signal(false);
  /** Where the settings open the next time. */
  private settingsTab = 'appearance';
  readonly start = computed(() => this.starts()[this.path() ?? '']);

  constructor() {
    // The person may come back from a terminal: the projects moved, the agent was installed.
    const back = () => this.refresh();
    addEventListener('focus', back);
    inject(DestroyRef).onDestroy(() => removeEventListener('focus', back));
    this.bridge.onProject((path) => {
      this.changes.update((changes) => ({ ...changes, [path]: (changes[path] ?? 0) + 1 }));
      this.readProjects().catch(console.error);
    });
  }

  /** How many times the list was asked for, and which of them is on screen. */
  private asked = 0;
  private shown = 0;

  /**
   * The list, as it is now. Two answers can come in another order than they were asked for: the one from before is not
   * shown over the one from after, where a project that has just left would be back.
   */
  private async readProjects(): Promise<void> {
    this.asked += 1;
    const mine = this.asked;
    const list = await this.bridge.listProjects();
    if (mine < this.shown) return;
    this.shown = mine;
    this.projects.set(list);
  }

  /** The agent that works on a project. */
  agentOf(path: string | undefined): AgentName {
    return this.projects()?.find((one) => one.path === path)?.agent ?? 'claude-code';
  }

  /** How many times the state of a project has changed: what reads it in an effect reads it again. */
  changesOf(path: string): number {
    return this.changes()[path] ?? 0;
  }

  /** Looking for the agent runs the shell of the person, and the agent: once at a time, however often they come back. */
  private findAgent(): Promise<void> {
    this.search ??= this.bridge
      .detectAgent()
      .then((found) => this.agent.set(found))
      .finally(() => {
        this.search = undefined;
      });
    return this.search;
  }

  async refresh(): Promise<void> {
    const projects = this.readProjects();
    const known = this.agent();
    const isMissing = [known, ...Object.values(known?.others ?? {})].some((one) => !one?.found);
    const agent = isMissing ? this.findAgent() : undefined;
    await Promise.all([projects, agent]).catch(console.error);
  }

  chooseFolder(): Promise<Chosen | undefined> {
    return this.attempt('projects.failed', () => this.bridge.chooseFolder());
  }

  chooseBrief(): Promise<string | undefined> {
    return this.attempt('launch.attach.failed', () => this.bridge.chooseBrief());
  }

  /** `agent`: who would work on it, when it was never opened here. */
  async open(path: string, start?: Start, agent?: AgentName): Promise<void> {
    await this.attempt('projects.failed', async () => {
      const isElsewhere = !this.own && this.projects()?.some((one) => one.path === path && one.isApart);
      if (isElsewhere) return this.bridge.showWindow(path);
      const begin = ({ idea, brief, adopts }: Start) =>
        this.bridge.beginProject(path, idea, brief, afterOf(start), adopts);
      if (start && (await begin(start)) === 'not-text') {
        this.failure.set('launch.attach.text');
        return;
      }
      // What nobody says is the usual one.
      await (agent && agent !== 'claude-code'
        ? this.bridge.openProject(path, agent)
        : this.bridge.openProject(path));
      await this.readProjects();
      if (start) this.starts.update((starts) => ({ ...starts, [path]: start }));
      this.path.set(path);
      this.entrance.set(undefined);
      this.isSettings.set(false);
    });
  }

  /** Gives the project on screen a window of its own. Says whether it has it. */
  async detach(path: string): Promise<boolean> {
    const isOut = await this.attempt('project.detach.failed', () =>
      this.bridge.detachProject(path).then(() => true),
    );
    if (isOut) this.leave();
    return isOut === true;
  }

  async forget(path: string): Promise<void> {
    await this.attempt('projects.forget.failed', async () => {
      await this.bridge.forgetProject(path);
      // Its page goes with it.
      if (this.path() === path || this.entrance()?.path === path) this.leave();
    });
    await this.refresh();
  }

  /** The projects of a folder that they point at. Nothing comes back when they close the picker. */
  async addProjects(): Promise<Added | undefined> {
    const added = await this.attempt('projects.add.failed', () => this.bridge.addProjects());
    if (added) await this.refresh();
    return added;
  }

  /** One that they have never opened: its code is read, and nothing is written there before they sign. */
  async visit(path: string): Promise<void> {
    await this.attempt('projects.failed', async () => {
      const seen = await this.bridge.lookAtFolder(path);
      if (seen.holds === 'project') return this.open(path);
      this.leave();
      if (seen.holds === 'code') this.enter({ path });
      else this.folder.set(seen);
    });
  }

  enter(entrance: Entrance): void {
    this.failure.set(undefined);
    this.entrance.set(entrance);
  }

  /** Back to the launch screen, with what they had typed. */
  leaveEntrance(): void {
    this.typed = this.entrance()?.words ?? '';
    this.entrance.set(undefined);
  }

  /** Once. */
  takeTyped(): string {
    const { typed } = this;
    this.typed = '';
    return typed;
  }

  openSettings(tab: string): void {
    this.settingsTab = tab;
    this.isSettings.set(true);
  }

  /** Once: from the column, they open at their beginning. */
  takeSettingsTab(): string {
    const tab = this.settingsTab;
    this.settingsTab = 'appearance';
    return tab;
  }

  /** Back to the launch screen. */
  leave(): void {
    if (this.own) return;
    this.failure.set(undefined);
    this.path.set(undefined);
    this.entrance.set(undefined);
    this.isSettings.set(false);
    this.refresh();
  }

  private async attempt<T>(failure: PlainKey, act: () => Promise<T>): Promise<T | undefined> {
    this.failure.set(undefined);
    try {
      return await act();
    } catch (error) {
      console.error(error);
      this.failure.set(failure);
      return undefined;
    }
  }
}
