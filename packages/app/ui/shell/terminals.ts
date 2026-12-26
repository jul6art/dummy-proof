import { Injectable, inject } from '@angular/core';
import { BRIDGE } from './preferences';
import { SessionTerminal } from './session-terminal';

/** One terminal for each project opened since the app started. */
@Injectable({ providedIn: 'root' })
export class Terminals {
  private readonly bridge = inject(BRIDGE);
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
}
