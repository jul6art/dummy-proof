import { Component, computed, effect, inject, input, signal } from '@angular/core';
import type { Waiting } from '../../electron/api';
import { Button } from '../kit/button';
import { Card } from '../kit/surfaces';
import { T } from '../text/translator';
import { commandLine } from '../text/written';
import { BRIDGE, Preferences } from './preferences';
import { Terminals } from './terminals';
import { Workbench } from './workbench';

/** What a project brings and would have run on this machine, until the person agrees to it. All of it is shown. */
@Component({
  selector: 'dp-waiting-card',
  imports: [Button, Card, T],
  template: `
    @if (failed()) {
      <dp-card><p class="failed" role="alert">{{ 'pack.failed' | t }}</p></dp-card>
    } @else if (waiting(); as waiting) {
      <dp-card>
        @if (waiting.pack; as pack) {
          <h2>{{ 'pack.title' | t }}</h2>
          <p><strong>{{ pack.name }} {{ pack.version }}</strong> · {{ description() }}</p>
        } @else {
          <h2>{{ (waiting.launch ? 'launch.title' : 'commands.title') | t }}</h2>
        }
        @if (commands().length > 0) {
          <p>
            @if (waiting.launch) {
              {{ 'launch.command' | t }}
            } @else if (commands().length === 1) {
              {{ 'commands.list.one' | t }}
            } @else {
              {{ 'commands.list' | t: { count: commands().length } }}
            }
          </p>
          <ul class="commands">
            @for (command of commands(); track $index) {
              <li><code>{{ command }}</code></li>
            }
          </ul>
        } @else {
          <p>{{ 'pack.commands.none' | t }}</p>
        }
        <p>{{ (waiting.pack ? 'pack.waits' : waiting.launch ? 'launch.waits' : 'commands.waits') | t }}</p>
        @if (refused()) {
          <p class="failed" role="alert">{{ 'commands.failed' | t }}</p>
        }
        <button dpButton="primary" (click)="agree(waiting)">
          {{ (waiting.pack ? 'pack.take' : waiting.launch ? 'launch.agree' : 'commands.agree') | t }}
        </button>
      </dp-card>
    }
  `,
})
export class WaitingCard {
  readonly path = input.required<string>();
  protected readonly waiting = signal<Waiting | undefined>(undefined);
  protected readonly failed = signal(false);
  /** They agreed to what is still on screen, and it could not be written down. */
  protected readonly refused = signal(false);
  protected readonly commands = computed(() => {
    const { launch, commands = [] } = this.waiting() ?? {};
    return [...new Set((launch ? [launch] : commands).map(commandLine))];
  });
  protected readonly description = computed(() => {
    const said = this.waiting()?.pack?.description;
    return said?.[this.preferences.language()] ?? said?.en;
  });
  private readonly preferences = inject(Preferences);
  private readonly bridge = inject(BRIDGE);
  private readonly terminals = inject(Terminals);

  constructor() {
    const workbench = inject(Workbench);
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      this.refused.set(false);
      void this.look(path);
    });
  }

  protected async agree({ print }: Waiting): Promise<void> {
    const path = this.path();
    // Changed since it was shown, nothing is agreed to: what it is now is shown in its place.
    const isKept = await this.bridge.agree(path, print).catch(() => false);
    await this.look(path);
    this.refused.set(!isKept && this.waiting()?.print === print);
    this.terminals.resume(path);
  }

  private async look(path: string): Promise<void> {
    const found = await this.bridge.waiting(path).then(
      (waiting) => ({ waiting, failed: false }),
      () => ({ waiting: undefined, failed: true }),
    );
    // The person may be on another project by now.
    if (path !== this.path()) return;
    this.waiting.set(found.waiting);
    this.failed.set(found.failed);
  }
}
