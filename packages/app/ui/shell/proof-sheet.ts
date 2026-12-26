import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import type { BoxSeen, Place } from '../../electron/api';
import { T, Translator } from '../text/translator';
import { BRIDGE } from './preferences';

/** Every sign that a terminal would obey, drawn: what a program printed is read here, and does nothing. */
export const drawn = (text: string): string =>
  text
    .replace(/\r\n/g, '\n')
    // biome-ignore lint/suspicious/noControlCharactersInRegex: they are what is looked for.
    .replace(/[\0-\x08\x0b-\x1f]/g, (char) => String.fromCodePoint(0x2400 + char.charCodeAt(0)))
    .replace(/[\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '\ufffd');

/** The proof of a box, to the last word its command printed. */
@Component({
  selector: 'dp-proof-sheet',
  imports: [T],
  host: { class: 'sheet', role: 'group', '[attr.aria-label]': 'title()' },
  template: `
    @if (box().last; as proof) {
      <dl class="sheet-facts">
        <dt>{{ 'sheet.when' | t }}</dt>
        <dd>{{ when() }}</dd>
        @if (proof.command; as command) {
          <dt>{{ 'sheet.command' | t }}</dt>
          <dd><code>{{ command.join(' ') }}</code></dd>
        }
        @if (proof.seconds !== undefined) {
          <dt>{{ 'sheet.seconds' | t }}</dt>
          <dd>{{ 'sheet.seconds.value' | t: { n: proof.seconds } }}</dd>
        }
        @if (proof.exitCode !== undefined) {
          <dt>{{ 'sheet.code' | t }}</dt>
          <dd>{{ proof.exitCode }}</dd>
        }
        @if (proof.reports?.length) {
          <dt>{{ 'sheet.report' | t }}</dt>
          <dd>{{ proof.reports?.join(', ') }}</dd>
        }
        @if (proof.files?.length) {
          <dt>{{ 'sheet.files' | t }}</dt>
          <dd>{{ proof.files?.join(', ') }}</dd>
        }
      </dl>
      @if (proof.output) {
        <h3 class="overline">{{ 'sheet.output' | t }}</h3>
        @if (output(); as text) {
          <pre class="sheet-output" tabindex="0">{{ text }}</pre>
        } @else if (output() === '') {
          <p>{{ 'sheet.output.empty' | t }}</p>
        } @else if (output() === null) {
          <p>{{ 'sheet.output.none' | t }}</p>
        }
      }
    } @else {
      <p>{{ 'sheet.none' | t }}</p>
    }
  `,
})
export class ProofSheet {
  readonly path = input.required<string>();
  readonly place = input.required<Place>();
  readonly box = input.required<BoxSeen>();
  /** Undefined while it is read, null when it is not there. */
  protected readonly output = signal<string | null | undefined>(undefined);
  protected readonly when = computed(() => {
    const last = this.box().last;
    return last ? this.translator.date(last.at) : '';
  });
  private readonly translator = inject(Translator);
  protected readonly title = computed(() => this.translator.text('sheet.title'));
  private readonly bridge = inject(BRIDGE);
  /** Another proof has another output. The rest of the box can change without it. */
  private readonly print = computed(() => this.box().last?.output);

  constructor() {
    effect(() => {
      const print = this.print();
      const [path, place, id] = untracked(() => [this.path(), this.place(), this.box().id] as const);
      this.output.set(undefined);
      if (!print) return;
      this.bridge
        .output(path, place, id)
        .catch(() => undefined)
        .then((text) => {
          if (print === this.print()) this.output.set(text === undefined ? null : drawn(text));
        });
    });
  }
}
