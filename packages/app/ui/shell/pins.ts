import { afterNextRender, Component, ElementRef, Injector, inject, input, output } from '@angular/core';
import { Button } from '../kit/button';
import { T } from '../text/translator';

/** What the person says of a pin. `on`: what it is on. */
export interface PinLine {
  id: number;
  number: number;
  on: string;
  text: string;
}

/** The list of the pins of an image, each with what is wrong there. */
@Component({
  selector: 'dp-pins',
  imports: [Button, T],
  template: `
    @if (pins().length) {
      <ol class="pins">
        @for (pin of pins(); track pin.id) {
          <li [attr.data-pin]="pin.id">
            <span class="pins-number" aria-hidden="true">{{ pin.number }}</span>
            <input
              class="field-input"
              type="text"
              maxlength="2000"
              [attr.aria-label]="'annotate.pin' | t: { number: pin.number, page: pin.on }"
              [placeholder]="'annotate.pin.hint' | t"
              [value]="pin.text"
              (focus)="reached.emit(pin.id)"
              (input)="written.emit({ id: pin.id, text: box.value })"
              #box
            />
            <button
              dpButton
              icon="cross"
              class="button-icon"
              [attr.aria-label]="'annotate.remove' | t: { number: pin.number }"
              [title]="'annotate.remove' | t: { number: pin.number }"
              (click)="removed.emit(pin.id)"
            ></button>
          </li>
        }
      </ol>
    }
  `,
})
export class Pins {
  readonly pins = input.required<readonly PinLine[]>();
  readonly written = output<{ id: number; text: string }>();
  readonly removed = output<number>();
  readonly reached = output<number>();
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** What it says is written at once. */
  focus(id: number): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>(`[data-pin="${id}"] input`)?.focus(),
      { injector: this.injector },
    );
  }
}
