import { Component, computed, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';

export interface Option {
  value: string;
  label: string;
}

let last = 0;

/** A list that opens under its button, in the colors of the app. The keys are the ones of a list of the system. */
@Component({
  selector: 'dp-picker',
  host: { class: 'picker', '(focusout)': 'leave($event)' },
  template: `
    <button
      type="button"
      class="picker-button"
      role="combobox"
      aria-haspopup="listbox"
      [disabled]="disabled()"
      [attr.aria-label]="label()"
      [attr.aria-expanded]="isOpen()"
      [attr.aria-controls]="isOpen() ? id : null"
      [attr.aria-activedescendant]="isOpen() ? id + '-' + at() : null"
      (click)="isOpen() ? isOpen.set(false) : open()"
      (keydown)="press($event)"
      #button
    >
      <span>{{ shown() }}</span><span class="picker-mark" aria-hidden="true">▾</span>
    </button>
    @if (isOpen()) {
      <ul class="picker-list" role="listbox" [id]="id" [attr.aria-label]="label()">
        @for (option of options(); track option.value; let i = $index) {
          <!-- The keyboard stays on the button, that says which one is reached. -->
          <li
            role="option"
            [id]="id + '-' + i"
            [class.picker-at]="i === at()"
            [attr.aria-selected]="option.value === value()"
            (mousedown)="$event.preventDefault()"
            (click)="choose(i)"
          >
            {{ option.label }}
          </li>
        }
      </ul>
    }
  `,
})
export class Picker {
  readonly label = input.required<string>();
  readonly options = input.required<readonly Option[]>();
  /** What is shown is what it is given: a choice that was not kept does not look like one that was. */
  readonly value = input.required<string>();
  readonly valueChange = output<string>();
  readonly disabled = input(false);
  protected readonly id = `picker-${++last}`;
  protected readonly isOpen = signal(false);
  /** The one that the keys have reached. */
  protected readonly at = signal(0);
  protected readonly shown = computed(
    () => this.options().find(({ value }) => value === this.value())?.label ?? '',
  );
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');

  protected open(): void {
    const chosen = this.options().findIndex(({ value }) => value === this.value());
    this.at.set(Math.max(0, chosen));
    this.isOpen.set(true);
  }

  protected choose(index: number): void {
    const option = this.options()[index];
    this.isOpen.set(false);
    this.button().nativeElement.focus();
    if (option && option.value !== this.value()) this.valueChange.emit(option.value);
  }

  protected leave({ relatedTarget }: FocusEvent): void {
    if (!this.host.nativeElement.contains(relatedTarget as Node | null)) this.isOpen.set(false);
  }

  protected press(event: KeyboardEvent): void {
    const { key } = event;
    const end = this.options().length - 1;
    // With another key, it is one of the app or of the system.
    const isLetter = key.length === 1 && key !== ' ' && !event.metaKey && !event.ctrlKey && !event.altKey;
    if (!this.isOpen()) {
      if (key !== 'ArrowDown' && key !== 'ArrowUp' && !isLetter) return;
      event.preventDefault();
      this.open();
      if (isLetter) this.at.set(this.startingWith(key) ?? this.at());
      return;
    }
    const letter = isLetter ? this.startingWith(key) : undefined;
    const reached: Record<string, number> = {
      ArrowDown: Math.min(end, this.at() + 1),
      ArrowUp: Math.max(0, this.at() - 1),
      Home: 0,
      End: end,
    };
    const next = reached[key] ?? letter;
    if (next !== undefined) this.at.set(next);
    else if (key === 'Enter' || key === ' ') this.choose(this.at());
    else if (key === 'Escape') this.isOpen.set(false);
    else {
      // It takes the one that is reached, and goes on to what is next.
      if (key === 'Tab') this.choose(this.at());
      return;
    }
    event.preventDefault();
    // What is around closes with the same key.
    event.stopPropagation();
  }

  /** The next one whose name starts with a letter, after the one that is reached. */
  private startingWith(letter: string): number | undefined {
    const all = this.options().map(({ label }) => label.toLocaleLowerCase());
    const from = this.at() + 1;
    const found = [...all.slice(from), ...all.slice(0, from)].findIndex((one) =>
      one.startsWith(letter.toLocaleLowerCase()),
    );
    return found < 0 ? undefined : (found + from) % all.length;
  }
}
