import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import type { Outcome, Picked, Reading, ReadingFor } from '../../electron/api';
import { Button } from '../kit/button';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

interface Way {
  as: ReadingFor;
  what: Picked;
  words: PlainKey;
}

/** Refused here, what they chose is a folder or a file, and not a field of the sheet. */
const refusals: Partial<Record<Outcome, PlainKey>> = {
  exists: 'readings.refused.inside',
  secret: 'readings.refused.secret',
};

/** What the person opens to the agent out of the project, in the picker of the system, and closes again. */
@Component({
  selector: 'dp-readings',
  imports: [Button, T],
  host: { class: 'readings' },
  template: `
    @if (readings().length > 0) {
      <ul>
        @for (one of readings(); track one.path) {
          <li>
            <div>
              <code>{{ drawn(one.path) }}</code>
              <span class="hint">{{ kinds[one.as] | t }}</span>
              @if (states[one.state]; as why) {
                <span class="hint">{{ why | t }}</span>
              }
            </div>
            <button
              dpButton
              icon="cross"
              [attr.aria-label]="'readings.close' | t: { name: drawn(one.path) }"
              (click)="close(one)"
            ></button>
          </li>
        }
      </ul>
    }
    @if (refusal(); as refusal) {
      <p class="failed" role="alert">{{ refusal | t }}</p>
    }
    <div class="ask-acts">
      @for (way of ways(); track way.words) {
        <button [dpButton]="only() && !isAnyOpen() && $first ? 'primary' : ''" (click)="choose(way)">
          {{ way.words | t }}
        </button>
      }
    </div>
  `,
})
export class Readings {
  readonly path = input.required<string>();
  /** What the person has just said they have. */
  readonly only = input<ReadingFor>();
  /** Whether the agent has something to read there. */
  readonly opened = output<boolean>();
  protected readonly drawn = drawn;
  protected readonly readings = signal<readonly Reading[]>([]);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly isAnyOpen = computed(() => this.readings().some(({ state }) => state === 'open'));
  protected readonly kinds: Record<ReadingFor, PlainKey> = {
    model: 'readings.model',
    rules: 'readings.rules',
  };
  protected readonly states: Partial<Record<Reading['state'], PlainKey>> = {
    waits: 'readings.waits',
    gone: 'readings.gone',
  };
  protected readonly ways = computed(() => {
    const all: Way[] = [
      { as: 'model', what: 'folder', words: 'readings.choose.model' },
      { as: 'rules', what: 'folder', words: 'readings.choose.folder' },
      { as: 'rules', what: 'file', words: 'readings.choose.file' },
    ];
    return all.filter(({ as }) => !this.only() || as === this.only());
  });
  private readonly bridge = inject(BRIDGE);
  private reads = 0;

  constructor() {
    const workbench = inject(Workbench);
    let shown = '';
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      // What is on screen is of another project.
      if (path !== shown) {
        this.readings.set([]);
        this.refusal.set(undefined);
      }
      shown = path;
      void this.read(path);
    });
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const readings = await this.bridge.readings(path).catch(() => []);
    if (read !== this.reads) return;
    this.readings.set(readings);
    this.opened.emit(this.isAnyOpen());
  }

  protected choose({ as, what }: Way): void {
    void this.act((path) => this.bridge.chooseReading(path, as, what));
  }

  protected close({ path: name }: Reading): void {
    void this.act((path) => this.bridge.closeReading(path, name));
  }

  private async act(act: (path: string) => Promise<Outcome | undefined>): Promise<void> {
    const path = this.path();
    this.refusal.set(undefined);
    const why = await act(path).then(
      (outcome) => outcome && (refusals[outcome] ?? refusalOf(outcome)),
      (): PlainKey => 'ask.broken',
    );
    if (path !== this.path()) return;
    this.refusal.set(why);
    await this.read(path);
  }
}
