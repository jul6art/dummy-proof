import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import type { Workaround } from '../../electron/api';
import { Button } from '../kit/button';
import { Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

/** The register of the workarounds: what stands in the project until something else follows, and what each one waits for. */
@Component({
  selector: 'dp-workarounds-page',
  imports: [Button, Chip, T],
  host: { class: 'workarounds' },
  template: `
    <div class="records-head">
      <h2>{{ 'workarounds.title' | t }}</h2>
      @if (all(); as all) {
        <dp-chip role="status">{{ 'workarounds.count' | t: { count: all.length } }}</dp-chip>
      }
    </div>
    <p class="hint">{{ 'workarounds.hint' | t }}</p>
    @if (refusal(); as refusal) {
      <p class="failed" role="alert">{{ refusal | t }}</p>
    }
    @if (all(); as all) {
      <ul class="workarounds-list">
        @for (one of all; track one.id) {
          <li class="card" [class.workaround-on]="one.status === 'to-check'">
            <p class="workaround-marks">
              <dp-chip [tone]="one.status === 'to-check' ? 'accent' : 'quiet'">
                {{ (one.status === 'to-check' ? 'workarounds.to-check' : 'workarounds.in-place') | t }}
              </dp-chip>
              <code>{{ one.id }}</code>
            </p>
            <h3>{{ drawn(one.what) }}</h3>
            <dl>
              <dt class="overline">{{ 'workarounds.where' | t }}</dt>
              <dd>
                @for (file of one.files; track file) {
                  <code class="workaround-file">{{ drawn(file) }}</code>
                }
              </dd>
              <dt class="overline">{{ 'workarounds.check' | t }}</dt>
              <dd>{{ drawn(one.check) }}</dd>
              @if (opened().has(one.id)) {
                <dt class="overline">{{ 'workarounds.why' | t }}</dt>
                <dd>{{ drawn(one.why) }}</dd>
                <dt class="overline">{{ 'workarounds.remove' | t }}</dt>
                <dd>{{ drawn(one.remove) }}</dd>
                <dt class="overline">{{ 'workarounds.since' | t }}</dt>
                <dd>
                  {{ one.at }}
                  @if (one.batch; as batch) {
                    · <code>{{ drawn(batch) }}</code>
                  }
                </dd>
              }
            </dl>
            <div class="workaround-foot">
              <button
                dpButton
                [attr.aria-expanded]="opened().has(one.id)"
                [attr.aria-label]="((opened().has(one.id) ? 'workarounds.less' : 'workarounds.view') | t) + ' ' + one.id"
                (click)="toggle(one.id)"
              >
                {{ (opened().has(one.id) ? 'workarounds.less' : 'workarounds.view') | t }}
              </button>
              @if (one.status === 'in-place') {
                <button
                  dpButton
                  [disabled]="asking() !== undefined"
                  [attr.aria-label]="('workarounds.ask' | t) + ' ' + one.id"
                  (click)="ask(one.id, true)"
                >
                  {{ 'workarounds.ask' | t }}
                </button>
              } @else {
                <button
                  dpButton
                  [disabled]="asking() !== undefined"
                  [attr.aria-label]="('workarounds.looked' | t) + ' ' + one.id"
                  (click)="ask(one.id, false)"
                >
                  {{ 'workarounds.looked' | t }}
                </button>
              }
            </div>
          </li>
        } @empty {
          <li class="card">{{ 'workarounds.empty' | t }}</li>
        }
      </ul>
    } @else if (line(); as line) {
      <p class="failed" role="alert">{{ 'workarounds.wrong' | t: { line } }}</p>
    } @else if (failed()) {
      <p class="failed" role="alert">{{ 'workarounds.failed' | t }}</p>
    }
  `,
})
export class WorkaroundsPage {
  readonly path = input.required<string>();
  protected readonly drawn = drawn;
  protected readonly all = signal<Workaround[] | undefined>(undefined);
  protected readonly failed = signal(false);
  /** Where somebody wrote in it by hand. */
  protected readonly line = signal<number | undefined>(undefined);
  protected readonly opened = signal<ReadonlySet<string>>(new Set());
  protected readonly asking = signal<string | undefined>(undefined);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  private reads = 0;
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);

  constructor() {
    const path = computed(() => this.path());
    effect(() => {
      // Another project: nothing of the one before stays on screen.
      path();
      this.all.set(undefined);
      this.opened.set(new Set());
      this.refusal.set(undefined);
      this.asking.set(undefined);
    });
    effect(() => {
      const asked = path();
      this.workbench.changesOf(asked);
      untracked(() => void this.read(asked));
    });
  }

  protected toggle(id: string): void {
    this.opened.update((opened) => {
      const next = new Set(opened);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  /** Has the agent look whether its check holds. The mark stays until somebody has, the person too. */
  protected async ask(id: string, isToCheck: boolean): Promise<void> {
    const path = this.path();
    this.asking.set(id);
    this.refusal.set(undefined);
    const why = await this.bridge
      .checkWorkaround(path, id, isToCheck)
      .then(refusalOf)
      .catch((): PlainKey => 'ask.broken');
    if (this.path() !== path) return;
    this.asking.set(undefined);
    if (why) this.refusal.set(why);
    await this.read(path);
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.workarounds(path).catch(() => undefined);
    if (read !== this.reads) return;
    this.all.set(Array.isArray(found) ? found : undefined);
    this.line.set(found && !Array.isArray(found) ? found.line : undefined);
    this.failed.set(!found);
  }
}
