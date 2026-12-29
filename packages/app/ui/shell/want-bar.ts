import {
  Component,
  computed,
  type ElementRef,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Icon } from '../kit/icon';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { BRIDGE } from './preferences';
import { Requests, refusalOf } from './requests';
import { Terminals } from './terminals';

/** Nothing is at work: they say in a sentence what should change, and the agent proposes it. */
@Component({
  selector: 'dp-want-bar',
  imports: [Icon, T],
  template: `
    <form class="want ring" (submit)="$event.preventDefault(); send()">
      <label class="unseen" for="want">{{ 'want.what' | t }}</label>
      <input
        id="want"
        type="text"
        autocomplete="off"
        [placeholder]="'want.what' | t"
        [value]="words()"
        (input)="write(field.value)"
        #field
      />
      <button type="submit" class="send want-send" [disabled]="!words().trim() || isSending()" [attr.aria-label]="'want.send' | t">
        <dp-icon name="arrow-up" [size]="20" [stroke]="2.5" />
      </button>
    </form>
    @if (failure(); as failure) {
      <p class="failed" role="alert">{{ failure | t }}</p>
    } @else if (isSent()) {
      <p class="hint" role="status">{{ 'want.sent' | t }}</p>
    }
  `,
})
export class WantBar {
  readonly path = input.required<string>();
  protected readonly isSending = signal(false);
  protected readonly isSent = signal(false);
  protected readonly failure = signal<PlainKey | undefined>(undefined);
  private readonly bridge = inject(BRIDGE);
  private readonly requests = inject(Requests);
  private readonly terminals = inject(Terminals);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  /** What they have begun to write is kept when they look elsewhere. */
  protected readonly words = computed(() => this.requests.pickedFor(this.path(), 'want').remark ?? '');

  constructor() {
    effect(() => {
      // What was said is of the project that they were on.
      this.path();
      this.isSent.set(false);
      this.failure.set(undefined);
    });
  }

  protected write(remark: string): void {
    this.requests.pick(this.path(), 'want', { remark });
  }

  protected async send(): Promise<void> {
    const path = this.path();
    const words = this.words().trim();
    if (!words || this.isSending()) return;
    this.isSending.set(true);
    const why = await this.bridge.wantChange(path, words).then(refusalOf, (): PlainKey => 'ask.broken');
    this.isSending.set(false);
    // It is kept, and tried again by itself.
    if (!why || why === 'ask.later') this.requests.pick(path, 'want');
    if (path !== this.path()) return;
    this.failure.set(why);
    this.isSent.set(!why);
    if (why) return this.field().nativeElement.focus();
    this.terminals.resume(path);
  }
}
