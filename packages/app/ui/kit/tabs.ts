import { Component, type ElementRef, input, model, viewChildren } from '@angular/core';

export interface Tab {
  id: string;
  label: string;
}

@Component({
  selector: 'dp-tabs',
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
          (click)="active.set(tab.id)"
          (keydown.arrowright)="move($index + 1)"
          (keydown.arrowleft)="move($index - 1)"
          #button
        >
          {{ tab.label }}
        </button>
      }
    </div>
  `,
})
export class Tabs {
  readonly label = input.required<string>();
  readonly tabs = input.required<readonly Tab[]>();
  readonly active = model.required<string>();
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('button');

  protected move(to: number): void {
    const count = this.tabs().length;
    const index = (to + count) % count;
    const tab = this.tabs()[index];
    if (!tab) return;
    this.active.set(tab.id);
    this.buttons()[index]?.nativeElement.focus();
  }
}
