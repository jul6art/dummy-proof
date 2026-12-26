import { Component, input } from '@angular/core';

/** The crash-test target. Its dark quarters take the colour of the ground in the dark theme. */
@Component({
  selector: 'dp-mark',
  host: { class: 'icon' },
  template: `
    <svg class="mark" viewBox="0 0 64 64" aria-hidden="true" [attr.width]="size()" [attr.height]="size()">
      <circle class="mark-disc" cx="32" cy="32" r="28" />
      <path class="mark-quarter" d="M32 32V4a28 28 0 0 1 28 28Z" />
      <path class="mark-quarter" d="M32 32v28A28 28 0 0 1 4 32Z" />
      <circle class="mark-ring" cx="32" cy="32" r="28" />
    </svg>
  `,
})
export class Mark {
  readonly size = input.required<number>();
}
