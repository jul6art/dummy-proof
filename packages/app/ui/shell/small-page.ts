import {
  afterNextRender,
  Component,
  ElementRef,
  effect,
  Injector,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Outcome, SmallProposed } from '../../electron/api';
import { Button } from '../kit/button';
import { Writing } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { Requests, refusalOf } from './requests';
import { Workbench } from './workbench';

/** One change on one page: what changes, what does not, what will prove it. They start it, or say how they want it. */
@Component({
  selector: 'dp-small-page',
  imports: [Button, Card, T, Writing],
  host: { class: 'remembering' },
  template: `
    <dp-card class="remembering-card">
      <span class="overline">{{ 'small.batch' | t }}</span>
      <h2 class="remembering-title" tabindex="-1" #heading>{{ drawn(small()?.title ?? '') || ('small.batch' | t) }}</h2>
      @if (small(); as small) {
        <section>
          <h3 class="overline">{{ 'small.changes' | t }}</h3>
          <p class="small-text">{{ drawn(small.changes) }}</p>
        </section>
        <section>
          <h3 class="overline">{{ 'small.stays' | t }}</h3>
          <p class="small-text">{{ drawn(small.stays) }}</p>
        </section>
        <section>
          <h3 class="overline">{{ 'small.tests' | t }}</h3>
          <ul class="small-tests">
            @for (test of small.tests; track $index) {
              <li>{{ drawn(test) }}</li>
            }
          </ul>
        </section>
        @if (small.screens) {
          <p>{{ 'small.screens' | t }}</p>
        }
        @if (isCorrecting()) {
          <dp-writing [label]="'small.correct.words' | t" [value]="words()" (valueChange)="words.set($event)" />
          <div class="remembering-acts">
            <button dpButton (click)="isCorrecting.set(false)">{{ 'identity.cancel' | t }}</button>
            <button dpButton="primary" [disabled]="!words().trim() || isSending()" (click)="leave(small, words())">
              {{ 'small.correct.send' | t }}
            </button>
          </div>
        } @else {
          <p class="hint">{{ 'small.starts' | t }}</p>
          <div class="remembering-acts">
            <button dpButton (click)="over.emit()">{{ 'sign.back' | t }}</button>
            <button dpButton [disabled]="isSending()" (click)="leave(small)">{{ 'small.leave' | t }}</button>
            <button dpButton [disabled]="isSending()" (click)="correct()">{{ 'small.correct' | t }}</button>
            <button dpButton="primary" [disabled]="isSending()" (click)="accept(small)">{{ 'small.accept' | t }}</button>
          </div>
        }
      } @else if (small() === null) {
        <p role="status">{{ 'small.gone' | t }}</p>
        <div class="remembering-acts">
          <button dpButton (click)="over.emit()">{{ 'sign.back' | t }}</button>
        </div>
      }
      @if (refusal(); as refusal) {
        <p class="failed" role="alert">{{ refusal | t }}</p>
      }
    </dp-card>
  `,
})
export class SmallPage {
  readonly path = input.required<string>();
  /** Back to where they were. */
  readonly over = output<void>();
  /** It has started: the agent is at it. */
  readonly started = output<void>();
  protected readonly drawn = drawn;
  /** Undefined while it is read, null when none waits for them. */
  protected readonly small = signal<SmallProposed | null | undefined>(undefined);
  protected readonly isCorrecting = signal(false);
  protected readonly words = signal('');
  protected readonly isSending = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  private readonly bridge = inject(BRIDGE);
  private readonly requests = inject(Requests);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private reads = 0;

  constructor() {
    const workbench = inject(Workbench);
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      untracked(() => void this.read(path));
    });
  }

  protected correct(): void {
    this.isCorrecting.set(true);
    afterNextRender(() => this.host.nativeElement.querySelector('textarea')?.focus(), {
      injector: this.injector,
    });
  }

  protected async accept({ print }: SmallProposed): Promise<void> {
    const path = this.path();
    if (await this.act(() => this.bridge.acceptSmall(path, print))) this.started.emit();
  }

  protected async leave({ print }: SmallProposed, words?: string): Promise<void> {
    const path = this.path();
    if (await this.act(() => this.bridge.leaveSmall(path, print, words?.trim()))) this.over.emit();
  }

  /** Says whether it was taken, and that they are still there. */
  private async act(act: () => Promise<Outcome>): Promise<boolean> {
    if (this.isSending()) return false;
    const path = this.path();
    this.isSending.set(true);
    this.refusal.set(undefined);
    const outcome = await act().catch(() => 'broken' as const);
    await this.requests.settle(path);
    this.isSending.set(false);
    if (path !== this.path()) return false;
    if (outcome === 'kept') return true;
    this.refusal.set(
      outcome === 'broken' ? 'ask.broken' : outcome === 'changed' ? 'small.changed' : refusalOf(outcome),
    );
    await this.read(path);
    return false;
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const small = await this.bridge.small(path).catch(() => undefined);
    if (read === this.reads) this.small.set(small ?? null);
  }
}
