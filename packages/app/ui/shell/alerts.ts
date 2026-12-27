import { computed, effect, Injectable, inject, signal, untracked } from '@angular/core';
import type { Alerts as Said, Signal } from '../../electron/api';
import { BRIDGE } from './preferences';
import { Sounds } from './sounds';
import { Workbench } from './workbench';

/** What tells the person that something happened: a sound, and a mark on a project that is not on screen. */
@Injectable({ providedIn: 'root' })
export class Alerts {
  private readonly bridge = inject(BRIDGE);
  private readonly sounds = inject(Sounds);
  private readonly workbench = inject(Workbench);
  private readonly said = signal<Said | undefined>(undefined);
  private readonly marks = signal<Readonly<Record<string, Signal>>>({});

  /** Not read yet when undefined. */
  readonly all = this.said.asReadonly();
  readonly hasSounds = computed(() => this.said()?.sounds === true);

  constructor() {
    const read = () => {
      const before = this.said();
      // The click that brought them here can have changed it since.
      const hear = (said: Said) => this.said() === before && this.said.set(said);
      this.bridge.readAlerts().then(hear, console.error);
    };
    read();
    // Another window can have changed them.
    addEventListener('focus', read);
    this.bridge.onSignal((path, what) => this.hear(path, what));
    this.bridge.onShow((path) => void this.workbench.open(path));
    // Once a project is on screen, the person sees what happened there.
    effect(() => {
      const path = this.onScreen();
      if (path !== undefined) untracked(() => this.marks.update(({ [path]: _, ...others }) => others));
    });
  }

  /** What happened in a project since the person last had it on screen. */
  markOf(path: string): Signal | undefined {
    return this.marks()[path];
  }

  listen(what: Signal): void {
    this.sounds.play(what, this.said()?.volume ?? 0);
  }

  /** Gives an event its sound, or takes it off. */
  async turn(what: Signal, isOn: boolean): Promise<void> {
    const said = this.said();
    if (said) await this.change({ events: { ...said.events, [what]: isOn } });
  }

  async change(part: Partial<Said>): Promise<void> {
    const before = this.said();
    if (!before) return;
    const asked = { ...before, ...part };
    this.said.set(asked);
    try {
      await this.bridge.saveAlerts(asked);
    } catch (error) {
      // What the person sees is what the next launch will do.
      console.error(error);
      if (this.said() === asked) this.said.set(before);
    }
  }

  private onScreen(): string | undefined {
    return this.workbench.isSettings() ? undefined : this.workbench.current()?.path;
  }

  private hear(path: string, what: Signal): void {
    if (path !== this.onScreen()) this.marks.update((marks) => ({ ...marks, [path]: what }));
    const said = this.said();
    if (said?.sounds && said.events[what]) this.sounds.play(what, said.volume);
  }
}
