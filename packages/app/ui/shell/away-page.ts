import {
  afterNextRender,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { AwaySeen } from '../../electron/api';
import { Button } from '../kit/button';
import { type Choice, Choices } from '../kit/inputs';
import { Mark } from '../kit/mark';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { commandLine, drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';

/** The person steps away. They say how they are told that something waits for them, and read what would leave. */
@Component({
  selector: 'dp-away-page',
  imports: [Button, Card, Choices, Mark, T],
  host: { class: 'leaving' },
  template: `
    <figure class="leaving-phone" [class.leaving-off]="!chosen()">
      <figcaption>{{ 'away.sample' | t }}</figcaption>
      <div class="leaving-notice">
        <p class="leaving-from"><dp-mark [size]="16" /><strong>Dummy-Proof</strong><span>{{ 'away.now' | t }}</span></p>
        <p class="leaving-name">{{ drawn(name()) }}</p>
        <p class="hint">{{ translator.own(seen().sample) }}</p>
      </div>
    </figure>
    <div class="leaving-text">
      <h2 tabindex="-1" #heading>{{ 'away.title' | t }}</h2>
      <p>{{ 'away.hint' | t }}</p>
      <h3>{{ 'away.phone' | t }}</h3>
      <p class="hint">{{ 'away.phone.hint' | t }}</p>
      <dp-card class="leaving-card">
        @if (seen().isGone) {
          <p class="failed" role="alert">{{ 'away.gone' | t }}</p>
        }
        @if (seen().channels.length > 0) {
          <dp-choices [label]="'away.channels' | t" [options]="options()" [(value)]="channel" />
          @if (chosen(); as one) {
            <p>{{ 'away.leaves' | t }}</p>
            <code>{{ commandLine(one.command) }}</code>
          } @else {
            <p class="hint">{{ 'away.none.hint' | t }}</p>
          }
        } @else {
          <p>{{ 'away.no-channel' | t }}</p>
        }
      </dp-card>
      @if (refusal(); as refusal) {
        <p class="failed" role="alert">{{ refusal | t }}</p>
      }
      <div class="messaging-acts">
        <button dpButton (click)="over.emit()">{{ 'remember.cancel' | t }}</button>
        <button dpButton="primary" [disabled]="isSending()" (click)="step()">{{ 'away.step' | t }}</button>
      </div>
    </div>
  `,
})
export class AwayPage {
  readonly path = input.required<string>();
  readonly name = input.required<string>();
  readonly seen = input.required<AwaySeen>();
  /** Back to where they were, away or not. */
  readonly over = output<void>();
  protected readonly drawn = drawn;
  protected readonly commandLine = commandLine;
  /** The one that they chose the last time. */
  private readonly last = computed(() => this.seen().channel ?? '');
  /** What moves in the project while they read leaves theirs as it is. */
  protected readonly channel = linkedSignal(() => this.last());
  protected readonly chosen = computed(() => this.seen().channels.find(({ id }) => id === this.channel()));
  protected readonly options = computed((): Choice[] => [
    ...this.seen().channels.map((one) => ({ value: one.id, label: drawn(this.translator.own(one.label)) })),
    { value: '', label: this.translator.text('away.none') },
  ]);
  protected readonly isSending = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  private readonly bridge = inject(BRIDGE);
  protected readonly translator = inject(Translator);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  protected async step(): Promise<void> {
    const one = this.chosen();
    this.isSending.set(true);
    this.refusal.set(undefined);
    const outcome = await this.bridge
      .stepAway(this.path(), one && { id: one.id, command: one.command })
      .catch(() => 'broken' as const);
    this.isSending.set(false);
    if (outcome === 'kept') this.over.emit();
    else this.refusal.set(outcome === 'broken' ? 'ask.broken' : refusalOf(outcome));
  }
}
