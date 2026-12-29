import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, Component, computed, inject, input, output } from '@angular/core';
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

/** The stage that a rail shows as the one at work: once the project is delivered, the last one is behind it. */
export const railOf = ({ stage, isDelivered }: { stage: number; isDelivered?: boolean }): number =>
  isDelivered ? stages.length : stage;

/** The ones that a project taken as it is has not gone through. */
const firstOnes = 4;

/** Where a project is among the eight stages: their names, or eight segments when `short`. */
@Component({
  selector: 'dp-stage-rail',
  imports: [Icon, NgTemplateOutlet, T],
  template: `
    @if (short()) {
      <span class="segments" role="img" [attr.aria-label]="sentence()">
        @for (stage of stages; track stage) {
          <span
            class="segment"
            [class.segment-done]="$index < current() && !isAsIs($index)"
            [class.segment-as-is]="isAsIs($index)"
            [class.segment-current]="$index === current()"
          ></span>
        }
      </span>
    } @else {
      <ol class="rail">
        @for (stage of stages; track stage) {
          <li
            class="stage"
            [class.stage-done]="$index < current() && !isAsIs($index)"
            [class.stage-as-is]="isAsIs($index)"
            [class.stage-unsigned]="isUnsigned($index)"
            [class.stage-current]="$index === current()"
            [class.stage-shown]="$index === shown()"
            [attr.aria-current]="$index === current() ? 'step' : null"
          >
            @if (shown() !== undefined && $index <= current() && !isAsIs($index)) {
              <button
                type="button"
                class="stage-pick"
                [attr.aria-pressed]="$index === shown()"
                (click)="pick.emit($index)"
              >
                <ng-container *ngTemplateOutlet="name; context: { stage, index: $index }" />
              </button>
            } @else {
              <ng-container *ngTemplateOutlet="name; context: { stage, index: $index }" />
            }
          </li>
        }
      </ol>
    }
    <ng-template #name let-stage="stage" let-index="index">
      <span class="stage-dot">
        @if (isAsIs(index)) {
          <!-- Nobody led it: it is neither done nor to do. -->
        } @else if (index < current()) {
          <dp-icon name="check" [size]="12" [stroke]="3.5" />
        } @else {
          {{ index }}
        }
      </span>
      {{ asKey(stage) | t }}
      <span [class]="isAsIs(index) ? 'stage-said' : 'unseen'">{{ word(index) | t }}</span>
    </ng-template>
  `,
})
export class StageRail {
  readonly current = input.required<number>();
  readonly short = input(false, { transform: booleanAttribute });
  /** The stage whose gate is on screen. With it, the ones that are there can be picked. */
  readonly shown = input<number>();
  readonly pick = output<number>();
  /** The stages behind that nobody signed. */
  readonly unsigned = input<readonly number[]>([]);
  /** The project was taken as it is: nobody led it through its first stages. */
  readonly asIs = input(false, { transform: booleanAttribute });
  protected readonly isAsIs = (index: number): boolean =>
    this.asIs() && index < firstOnes && index < this.current();
  protected readonly isUnsigned = (index: number): boolean =>
    index < this.current() && this.unsigned().includes(index);
  protected readonly stages = stages;
  /** A template does not know the type of what it is given. */
  protected readonly word = (index: number): PlainKey =>
    this.isAsIs(index)
      ? 'stage.as-is'
      : this.isUnsigned(index)
        ? 'stage.unsigned'
        : index < this.current()
          ? 'stage.done'
          : index === this.current()
            ? 'stage.current'
            : 'stage.todo';
  protected readonly asKey = (stage: PlainKey): PlainKey => stage;

  private readonly translator = inject(Translator);
  protected readonly sentence = computed(() => {
    const name = stages[this.current()];
    if (!name) return this.translator.text('project.delivered');
    return this.translator.text('project.stage', { n: this.current(), stage: this.translator.text(name) });
  });
}
