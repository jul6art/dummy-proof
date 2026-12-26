import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'dp-meter',
  template: `
    <div
      class="meter"
      role="meter"
      aria-valuemin="0"
      aria-valuemax="100"
      [attr.aria-label]="label()"
      [attr.aria-valuenow]="shown()"
    >
      <div class="meter-value" [style.width.%]="shown()"></div>
    </div>
  `,
})
export class Meter {
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  protected readonly shown = computed(() => Math.min(100, Math.max(0, this.value())));
}
