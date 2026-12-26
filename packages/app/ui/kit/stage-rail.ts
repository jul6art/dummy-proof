import { booleanAttribute, Component, computed, inject, input } from '@angular/core';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { Icon } from './icon';

export const stages: readonly PlainKey[] = [
  'stage.kickoff',
  'stage.planning',
  'stage.mockups',
  'stage.breakdown',
  'stage.development',
  'stage.delivery',
  'stage.go-live',
  'stage.showcase',
];

/** Where a project is among the eight stages: their names, or eight segments when `short`. */
@Component({
  selector: 'dp-stage-rail',
  imports: [Icon, T],
  template: `
    @if (short()) {
      <span class="segments" role="img" [attr.aria-label]="sentence()">
        @for (stage of stages; track stage) {
          <span
            class="segment"
            [class.segment-done]="$index < current()"
            [class.segment-current]="$index === current()"
          ></span>
        }
      </span>
    } @else {
      <ol class="rail">
        @for (stage of stages; track stage) {
          <li
            class="stage"
            [class.stage-done]="$index < current()"
            [class.stage-current]="$index === current()"
            [attr.aria-current]="$index === current() ? 'step' : null"
          >
            <span class="stage-dot">
              @if ($index < current()) {
                <dp-icon name="check" [size]="12" [stroke]="3.5" />
                <span class="unseen">{{ 'stage.done' | t }}</span>
              } @else {
                {{ $index }}
              }
            </span>
            {{ stage | t }}
          </li>
        }
      </ol>
    }
  `,
})
export class StageRail {
  readonly current = input.required<number>();
  readonly short = input(false, { transform: booleanAttribute });
  protected readonly stages = stages;

  private readonly translator = inject(Translator);
  protected readonly sentence = computed(() => {
    const name = stages[this.current()];
    if (!name) return '';
    return this.translator.text('project.stage', { n: this.current(), stage: this.translator.text(name) });
  });
}
