import { Component, input, linkedSignal } from '@angular/core';
import type { ImageAddress } from '../../electron/api';
import { T } from '../text/translator';

/** An image the app has drawn. When it could not be, it says so. */
@Component({
  selector: 'dp-picture',
  imports: [T],
  template: `
    @if (address() && !isBroken()) {
      <img [src]="address()" [alt]="name()" [width]="width()" [height]="height()" (error)="isBroken.set(true)" />
    } @else {
      <span class="hint">{{ 'choose.no-image' | t }}</span>
    }
  `,
})
export class Picture {
  readonly address = input.required<ImageAddress | undefined>();
  readonly name = input.required<string>();
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  /** Another address is another image. */
  protected readonly isBroken = linkedSignal({ source: this.address, computation: () => false });
}
