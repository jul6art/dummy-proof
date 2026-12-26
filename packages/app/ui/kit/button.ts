import { Component, input } from '@angular/core';
import { Icon } from './icon';
import type { IconName } from './icons';

export type ButtonKind = '' | 'primary' | 'danger';

@Component({
  selector: 'button[dpButton]',
  imports: [Icon],
  host: {
    type: 'button',
    class: 'button',
    '[class.button-primary]': "dpButton() === 'primary'",
    '[class.button-danger]': "dpButton() === 'danger'",
  },
  template: `
    @if (icon(); as name) {
      <dp-icon [name]="name" />
    }
    <ng-content />
  `,
})
export class Button {
  readonly dpButton = input<ButtonKind>('');
  readonly icon = input<IconName>();
}
