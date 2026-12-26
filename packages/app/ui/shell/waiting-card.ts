import { Component, computed, effect, inject, input, signal } from '@angular/core';
import type { Waiting } from '../../electron/api';
import { Button } from '../kit/button';
import { Card } from '../kit/surfaces';
import { T } from '../text/translator';
import { BRIDGE, Preferences } from './preferences';
import { Workbench } from './workbench';

const lookalike = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;

/**
 * An argument as it is: what has a space, what a screen would not show, or a letter that looks like another one, is
 * written out.
 */
const written = (one: string): string =>
  /^[\p{L}\p{N}_./:=@%+,-]+$/u.test(one) && !lookalike.test(one)
    ? one
    : JSON.stringify(one).replace(
        /[\p{C}\p{Zl}\p{Zp}\p{Script=Cyrillic}\p{Script=Greek}]/gu,
        (char) => `\\u{${char.codePointAt(0)?.toString(16)}}`,
      );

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
          <h2>{{ 'commands.title' | t }}</h2>
        }
        @if (commands().length > 0) {
          <p>
            @if (commands().length === 1) {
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
        <p>{{ (waiting.pack ? 'pack.waits' : 'commands.waits') | t }}</p>
        @if (refused()) {
          <p class="failed" role="alert">{{ 'commands.failed' | t }}</p>
        }
        <button dpButton="primary" (click)="agree(waiting)">
          {{ (waiting.pack ? 'pack.take' : 'commands.agree') | t }}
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
  protected readonly commands = computed(() => [
    ...new Set(this.waiting()?.commands.map((command) => command.map(written).join(' '))),
  ]);
  protected readonly description = computed(() => {
    const said = this.waiting()?.pack?.description;
    return said?.[this.preferences.language()] ?? said?.en;
  });
  private readonly preferences = inject(Preferences);
  private readonly bridge = inject(BRIDGE);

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
