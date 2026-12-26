import { Component, computed, input } from '@angular/core';

@Component({ selector: 'dp-card', host: { class: 'card' }, template: '<ng-content />' })
export class Card {}

@Component({ selector: 'dp-badge', host: { class: 'badge' }, template: '<ng-content />' })
export class Badge {}

@Component({ selector: 'dp-chip', host: { '[class]': 'classes()' }, template: '<ng-content />' })
export class Chip {
  readonly tone = input<'quiet' | 'text' | 'accent' | 'ok' | 'bad'>('quiet');
  protected readonly classes = computed(() => `chip chip-${this.tone()}`);
}
