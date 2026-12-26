import { Component, computed, input } from '@angular/core';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { Icon } from './icon';

export type BoxState = 'ok' | 'waived' | 'current' | 'failed' | 'todo';

const words: Record<BoxState, PlainKey> = {
  ok: 'box.ok',
  waived: 'box.waived',
  current: 'box.current',
  failed: 'box.failed',
  todo: 'box.todo',
};

/** A box of a gate: what it asks, and the proof that ticked it. A person never clicks it. */
@Component({
  selector: 'dp-box',
  imports: [Icon, T],
  host: { class: 'box' },
  template: `
    <span [class]="'box-mark box-mark-' + state()">
      @switch (state()) {
        @case ('ok') {
          <dp-icon name="check" [size]="12" [stroke]="3.5" />
        }
        @case ('waived') {
          <dp-icon name="minus" [size]="12" [stroke]="3.5" />
        }
        @case ('failed') {
          <dp-icon name="cross" [size]="11" [stroke]="3.5" />
        }
      }
    </span>
    <span class="box-text">
      <span class="unseen">{{ word() | t }}</span>
      <strong>{{ title() }}</strong>
      <span [class]="'box-proof box-proof-' + state()">{{ proof() }}</span>
    </span>
  `,
})
export class Box {
  readonly state = input.required<BoxState>();
  readonly title = input.required<string>();
  readonly proof = input.required<string>();
  protected readonly word = computed(() => words[this.state()]);
}
