import { Component, computed, input } from '@angular/core';
import { type IconName, icons } from './icons';

/** Always beside a text, or in a button that has a name: it is never read aloud. */
@Component({
  selector: 'dp-icon',
  host: { class: 'icon' },
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true" [attr.width]="size()" [attr.height]="size()" [attr.stroke-width]="stroke()">
      @for (shape of shapes(); track $index) {
        @if (shape.path) {
          <path [attr.d]="shape.path" />
        } @else if (shape.circle) {
          <circle [attr.cx]="shape.circle.cx" [attr.cy]="shape.circle.cy" [attr.r]="shape.circle.r" />
        } @else if (shape.rect) {
          <rect
            [attr.x]="shape.rect.x"
            [attr.y]="shape.rect.y"
            [attr.width]="shape.rect.width"
            [attr.height]="shape.rect.height"
            [attr.rx]="shape.rect.rx"
          />
        }
      }
    </svg>
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(16);
  readonly stroke = input(2);

  protected readonly shapes = computed(() =>
    icons[this.name()].map((shape) => ({
      path: typeof shape === 'string' ? shape : undefined,
      circle: typeof shape === 'object' && 'r' in shape ? shape : undefined,
      rect: typeof shape === 'object' && 'rx' in shape ? shape : undefined,
    })),
  );
}
