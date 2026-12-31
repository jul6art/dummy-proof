import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import type { BoxSeen, Place } from '../../electron/api';
import { T, Translator } from '../text/translator';
import { commandLine, drawn } from '../text/written';
import { Findings } from './findings';
import { BRIDGE } from './preferences';

/** The proof of a box, to the last word its command printed, or to the last finding of its review. */
@Component({
  selector: 'dp-proof-sheet',
  imports: [Findings, T],
  host: { class: 'sheet', role: 'group', '[attr.aria-label]': 'title()' },
  template: `
    @if (box().last; as proof) {
      <dl class="sheet-facts">
        <dt>{{ 'sheet.when' | t }}</dt>
        <dd>{{ when() }}</dd>
        @if (proof.command && proof.signature) {
          <dt>{{ 'sheet.by' | t }}</dt>
          <dd>{{ 'sheet.by.app' | t }}</dd>
        }
        @if (proof.command; as command) {
          <dt>{{ 'sheet.command' | t }}</dt>
          <dd><code>{{ commandLine(command) }}</code></dd>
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
          <dd>{{ drawn(proof.reports?.join(', ') ?? '') }}</dd>
        }
        @if (proof.files?.length) {
          <dt>{{ 'sheet.files' | t }}</dt>
          <dd>{{ drawn(proof.files?.join(', ') ?? '') }}</dd>
        }
      </dl>
      @if (faults().length > 0) {
        <h3 class="overline">{{ 'sheet.faults' | t }}</h3>
        <ul class="sheet-faults">
          @for (one of faults(); track $index) {
            <li>
              <strong>{{ one.about }}</strong>
              <span class="hint">{{ one.rule }} · {{ one.at }}</span>
            </li>
          }
        </ul>
      }
      @for (moved of tests(); track moved.title) {
        <details class="sheet-tests" [open]="moved.isOpen">
          <summary class="overline">{{ moved.title | t: { count: moved.count } }}</summary>
          <ul class="sheet-faults" tabindex="0" [attr.aria-label]="moved.title | t: { count: moved.count }">
            @for (one of moved.tests; track $index) {
              <li>
                <code>{{ one.name }}</code>
                @if (one.why) {
                  <span class="hint">{{ one.why }}</span>
                } @else if (moved.isOpen) {
                  <span class="hint">{{ 'sheet.gone.mute' | t }}</span>
                }
              </li>
            }
            @if (moved.more > 0) {
              <li class="hint">{{ 'sheet.tests.more' | t: { count: moved.more } }}</li>
            }
          </ul>
        </details>
      }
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
    @if (box().expects.type === 'review') {
      <dp-findings [path]="path()" [place]="place()" [after]="box()" />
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
  /** Each one once for each screen, whatever the widths and the themes that have it. */
  protected readonly faults = computed(() => {
    const all = this.box().last?.faults ?? [];
    const firsts = all.filter(
      ({ rule, screen }, i) => all.findIndex((one) => one.rule === rule && one.screen === screen) === i,
    );
    return firsts.map(({ rule, about, screen, where }) => {
      const count = Math.max(
        ...all.filter((one) => one.rule === rule && one.screen === screen).map((one) => one.count),
      );
      const key = !where ? 'sheet.fault.nowhere' : count === 1 ? 'sheet.fault.one' : 'sheet.fault';
      // On the page as a whole, there is no place to name.
      const at = !where && count === 1 ? screen : this.translator.text(key, { screen, count, where });
      return { rule: drawn(rule), about: drawn(about), at: drawn(at) };
    });
  });
  /** What the suite has lost since the last batch, then what it has gained. The other boxes that run the tests say less. */
  protected readonly tests = computed(() => {
    const { expects, last } = this.box();
    if (expects.type !== 'tests') return [];
    return (['gone', 'came'] as const).flatMap((which) => {
      const moved = last?.[which];
      if (!moved) return [];
      const { count, tests } = moved;
      const all = tests.map(({ name, why = '' }) => ({ name: drawn(name), why: drawn(why) }));
      return [
        {
          title: which === 'gone' ? ('sheet.gone' as const) : ('sheet.came' as const),
          count,
          tests: all,
          more: count - tests.length,
          isOpen: which === 'gone',
        },
      ];
    });
  });
  protected readonly commandLine = commandLine;
  protected readonly drawn = drawn;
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
