import { Component, computed, effect, inject, input, signal } from '@angular/core';
import type { WaitingPack } from '../../electron/api';
import { Button } from '../kit/button';
import { Card } from '../kit/surfaces';
import { T } from '../text/translator';
import { BRIDGE, Preferences } from './preferences';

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

/** The pack a project brings, until the person takes it: what it would have run on this machine is all there. */
@Component({
  selector: 'dp-pack-card',
  imports: [Button, Card, T],
  template: `
    @if (failed()) {
      <dp-card><p class="failed" role="alert">{{ 'pack.failed' | t }}</p></dp-card>
    } @else if (pack(); as pack) {
      <dp-card>
        <h2>{{ 'pack.title' | t }}</h2>
        <p><strong>{{ pack.name }} {{ pack.version }}</strong> · {{ description() }}</p>
        @if (commands().length > 0) {
          <p>{{ 'pack.commands' | t }}</p>
          <ul class="commands">
            @for (command of commands(); track $index) {
              <li><code>{{ command }}</code></li>
            }
          </ul>
        } @else {
          <p>{{ 'pack.commands.none' | t }}</p>
        }
        <p>{{ 'pack.waits' | t }}</p>
        <button dpButton="primary" (click)="take(pack)">{{ 'pack.take' | t }}</button>
      </dp-card>
    }
  `,
})
export class PackCard {
  readonly path = input.required<string>();
  protected readonly pack = signal<WaitingPack | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly commands = computed(() => [
    ...new Set(this.pack()?.commands.map((command) => command.map(written).join(' '))),
  ]);
  protected readonly description = computed(() => {
    const said = this.pack()?.description;
    return said?.[this.preferences.language()] ?? said?.en;
  });
  private readonly preferences = inject(Preferences);
  private readonly bridge = inject(BRIDGE);

  constructor() {
    effect(() => void this.look(this.path()));
  }

  protected async take({ print }: WaitingPack): Promise<void> {
    const path = this.path();
    // Changed since it was shown, it is not taken: what it is now is shown in its place.
    await this.bridge.takePack(path, print).catch(() => false);
    await this.look(path);
  }

  private async look(path: string): Promise<void> {
    const found = await this.bridge.waitingPack(path).then(
      (pack) => ({ pack, failed: false }),
      () => ({ pack: undefined, failed: true }),
    );
    // The person may be on another project by now.
    if (path !== this.path()) return;
    this.pack.set(found.pack);
    this.failed.set(found.failed);
  }
}
