import { Component, type ElementRef, input, model, output, viewChildren } from '@angular/core';
import { Icon } from './icon';
import type { IconName } from './icons';

export interface Tab {
  id: string;
  label: string;
  icon?: IconName;
  /** What the person has to know of it while they look at another one. */
  mark?: string;
}

/** One stop for the Tab key. The arrows move among the tabs, and Enter opens one: a panel can take the focus. */
@Component({
  selector: 'dp-tabs',
  imports: [Icon],
  template: `
    <div class="tabs" role="tablist" [attr.aria-label]="label()">
      @for (tab of tabs(); track tab.id) {
        <button
          type="button"
          role="tab"
          class="button"
          [class.button-on]="tab.id === active()"
          [attr.aria-selected]="tab.id === active()"
          [tabIndex]="tab.id === active() ? 0 : -1"
          (click)="picked.emit(tab.id); active.set(tab.id)"
          (keydown.arrowright)="move($index + 1)"
          (keydown.arrowleft)="move($index - 1)"
          #button
        >
          @if (tab.icon; as icon) {
            <dp-icon [name]="icon" />
          }
          {{ tab.label }}
          @if (tab.mark; as mark) {
            <span class="tab-mark">{{ mark }}</span>
          }
        </button>
      }
    </div>
  `,
})
export class Tabs {
  readonly label = input.required<string>();
  readonly tabs = input.required<readonly Tab[]>();
  readonly active = model.required<string>();
  /** Each press, before it opens: the one that is open is told too. */
  readonly picked = output<string>();
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('button');

  /** Goes to the one that is open. */
  focus(): void {
    const index = this.tabs().findIndex(({ id }) => id === this.active());
    this.buttons()[index]?.nativeElement.focus();
  }

  protected move(to: number): void {
    const count = this.tabs().length;
    this.buttons()[(to + count) % count]?.nativeElement.focus();
  }
}
