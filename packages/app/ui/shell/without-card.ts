import { Component, computed, inject, input, output } from '@angular/core';
import { Button } from '../kit/button';
import { Card } from '../kit/surfaces';
import { T, Translator } from '../text/translator';
import { Requests } from './requests';

/** Whether the project waits for the person, and how much was decided while they had said nothing. */
@Component({
  selector: 'dp-without-card',
  imports: [Button, Card, T],
  template: `
    <dp-card>
      <h2 class="overline">{{ 'without.pace' | t }}</h2>
      <p>{{ (requests.asked().goesAlone ? 'without.goes' : 'without.waits') | t }}</p>
      @if (count(); as count) {
        <p class="hint">{{ count }}</p>
      }
      <div class="ask-acts">
        <button dpButton (click)="open.emit()">
          {{ (requests.asked().without ? 'without.open' : 'without.set') | t }}
        </button>
      </div>
    </dp-card>
  `,
})
export class WithoutCard {
  readonly path = input.required<string>();
  /** The person wants the list, and what they can change in it. */
  readonly open = output<void>();
  protected readonly requests = inject(Requests);
  private readonly translator = inject(Translator);
  protected readonly count = computed(() => {
    const { without: count = 0 } = this.requests.asked();
    if (count === 0) return '';
    return count === 1
      ? this.translator.text('without.count.one')
      : this.translator.text('without.count', { count });
  });
}
