import { Component, input, output } from '@angular/core';
import type { ImageAddress } from '../../electron/api';
import { T } from '../text/translator';
import { Picture } from './picture';

export interface PinSeen {
  id: number;
  /** The one of its line in the list. */
  number: number;
  /** From the left and from the top of the image, from 0 to 1. */
  x: number;
  y: number;
}

const inside = (value: number) => Math.min(1, Math.max(0, value));
const ways: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** An image where the person puts pins: with the mouse where they click, with the keyboard in the middle, then the arrows. */
@Component({
  selector: 'dp-pinned',
  imports: [Picture, T],
  host: { class: 'pinned' },
  template: `
    <dp-picture [address]="address()" [name]="name()" [width]="width()" [height]="height()" />
    <button type="button" class="pinned-all" [attr.aria-label]="label()" (click)="put($event)"></button>
    @for (pin of pins(); track pin.id) {
      <button
        type="button"
        class="pinned-one"
        [style.left.%]="pin.x * 100"
        [style.top.%]="pin.y * 100"
        [attr.aria-label]="'annotate.pin.move' | t: { number: pin.number }"
        (click)="picked.emit(pin.id)"
        (keydown)="move(pin, $event)"
      >
        {{ pin.number }}
      </button>
    }
  `,
})
export class Pinned {
  readonly address = input.required<ImageAddress | undefined>();
  readonly name = input.required<string>();
  /** What the image is, for who cannot see where they click. */
  readonly label = input.required<string>();
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  readonly pins = input.required<readonly PinSeen[]>();
  readonly added = output<{ x: number; y: number }>();
  readonly moved = output<{ id: number; x: number; y: number }>();
  readonly picked = output<number>();

  protected put(event: MouseEvent): void {
    const { width, height, left, top } = (event.currentTarget as HTMLElement).getBoundingClientRect();
    // Pressed with the keyboard, it is nowhere.
    const isPlaced = event.detail > 0 && width > 0 && height > 0;
    const [x, y] = isPlaced ? [(event.clientX - left) / width, (event.clientY - top) / height] : [0.5, 0.5];
    this.added.emit({ x: inside(x), y: inside(y) });
  }

  protected move({ id, x, y }: PinSeen, event: KeyboardEvent): void {
    const way = ways[event.key];
    if (!way) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.05 : 0.01;
    this.moved.emit({ id, x: inside(x + way[0] * step), y: inside(y + way[1] * step) });
  }
}
