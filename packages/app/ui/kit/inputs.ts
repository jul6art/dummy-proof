import { Component, inject, input, model } from '@angular/core';
import { T, Translator } from '../text/translator';
import { Badge } from './surfaces';

let last = 0;
/** An id of its own for each input, to tie its label to it. */
const nextId = () => `input-${++last}`;

@Component({
  selector: 'dp-field',
  host: { class: 'field' },
  template: `
    <label class="field-label" [for]="id">{{ label() }}</label>
    <input class="field-input" type="text" [id]="id" [value]="value()" [placeholder]="placeholder()" (input)="value.set(box.value)" #box />
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly value = model('');
  protected readonly id = nextId();
}

@Component({
  selector: 'dp-writing',
  host: { class: 'field' },
  template: `
    <label class="field-label" [for]="id">{{ label() }}</label>
    <textarea class="field-input" rows="3" [id]="id" [value]="value()" (input)="value.set(box.value)" #box></textarea>
  `,
})
export class Writing {
  readonly label = input.required<string>();
  readonly value = model('');
  protected readonly id = nextId();
}

export interface Choice {
  value: string;
  label: string;
  /** What it means, under its name. */
  about?: string | undefined;
  recommended?: boolean;
  /** It cannot be chosen now: `about` says why. */
  isDisabled?: boolean;
}

@Component({
  selector: 'dp-choices',
  imports: [Badge, T],
  template: `
    <fieldset class="choices">
      <legend class="field-label">{{ label() }}</legend>
      @for (option of options(); track option.value) {
        <label class="choice">
          <input
            type="radio"
            [name]="id"
            [value]="option.value"
            [disabled]="option.isDisabled === true"
            [checked]="option.value === value()"
            (change)="value.set(option.value)"
          />
          <span class="choice-text">{{ option.label }}@if (option.about) {<span class="hint">{{ option.about }}</span>}</span>
          @if (option.recommended) {
            <dp-badge>{{ 'choices.recommended' | t }}</dp-badge>
          }
        </label>
      }
    </fieldset>
  `,
})
export class Choices {
  readonly label = input.required<string>();
  readonly options = input.required<readonly Choice[]>();
  readonly value = model.required<string>();
  protected readonly id = nextId();
}

@Component({
  selector: 'dp-toggle',
  template: `
    <label class="toggle">
      <input type="checkbox" role="switch" [checked]="on()" (change)="on.set(box.checked)" #box />
      <span class="box-text">
        <strong>{{ label() }}</strong>
        @if (hint()) {
          <span class="box-proof">{{ hint() }}</span>
        }
      </span>
    </label>
  `,
})
export class Toggle {
  readonly label = input.required<string>();
  readonly hint = input('');
  readonly on = model.required<boolean>();
}

@Component({
  selector: 'dp-slider',
  host: { class: 'slider' },
  template: `
    <label [for]="id">{{ label() }}</label>
    <input type="range" min="0" max="100" [id]="id" [value]="value()" (input)="value.set(box.valueAsNumber)" #box />
    <span class="slider-value">{{ translator.percent(value()) }}</span>
  `,
})
export class Slider {
  readonly label = input.required<string>();
  readonly value = model.required<number>();
  protected readonly id = nextId();
  protected readonly translator = inject(Translator);
}
