import { afterNextRender, Injectable, Injector, inject } from '@angular/core';
import { BRIDGE } from './preferences';
import { SessionTerminal } from './session-terminal';

/** One terminal for each project opened since the app started. */
@Injectable({ providedIn: 'root' })
export class Terminals {
  private readonly bridge = inject(BRIDGE);
  private readonly injector = inject(Injector);
  private readonly terminals = new Map<string, SessionTerminal>();

  constructor() {
    this.bridge.onSession((event) => this.terminals.get(event.path)?.receive(event));
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      for (const terminal of this.terminals.values()) terminal.recolour();
    });
  }

  of(path: string): SessionTerminal {
    const terminal = this.terminals.get(path) ?? new SessionTerminal(path, this.bridge);
    this.terminals.set(path, terminal);
    return terminal;
  }

  /** The project goes to another window. */
  close(path: string): void {
    this.terminals.get(path)?.close();
    this.terminals.delete(path);
  }

  /**
   * The button they pressed has gone with what it answered: the keyboard goes back to the agent, and not nowhere. A
   * person who is somewhere else by then stays there.
   */
  resume(path: string): void {
    const back = () => {
      if (document.activeElement === document.body) this.terminals.get(path)?.focus();
    };
    afterNextRender(back, { injector: this.injector });
  }
}
