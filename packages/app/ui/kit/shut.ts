import { Directive, ElementRef, inject, output } from '@angular/core';

/** What opens over the rest closes when the person goes on elsewhere, with the pointer or the keyboard, or with Escape. */
@Directive({
  selector: '[dpShut]',
  host: {
    '(document:pointerdown)': 'look($event)',
    '(document:focusin)': 'look($event)',
    '(keydown.escape)': 'dpShut.emit()',
  },
})
export class Shut {
  readonly dpShut = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected look({ target }: Event): void {
    if (!this.host.nativeElement.contains(target as Node)) this.dpShut.emit();
  }
}
