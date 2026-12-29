import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import type { Finding, Place } from '../../electron/api';
import type { PlainKey, TextKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';

const statuses = {
  open: 'finding.open',
  'to-confirm': 'finding.to-confirm',
  asked: 'finding.asked',
  closed: 'finding.closed',
} as const satisfies Record<Finding['status'], PlainKey>;
const who = {
  developer: 'finding.by.developer',
  review: 'finding.by.review',
  person: 'finding.by.person',
} as const satisfies Record<Finding['turns'][number]['by'], TextKey>;

/** What the review found in a batch: the rule, what shows it, and what was said since. */
@Component({
  selector: 'dp-findings',
  imports: [T],
  template: `
    @if (shown().length > 0) {
      <h3 class="overline">{{ 'finding.all' | t }}</h3>
      <ul class="sheet-findings">
        @for (one of shown(); track one.id) {
          <li>
            <p>
              <strong>{{ drawn(one.id) }}</strong> · {{ statuses[one.status] | t }}
            </p>
            <p><q>{{ drawn(one.rule.words) }}</q>&ngsp;<code>{{ drawn(one.rule.from) }}</code></p>
            @if (placeOf(one); as place) {
              <p><code>{{ place }}</code></p>
            }
            @if (printedBy(one); as printed) {
              <pre class="sheet-output" tabindex="0">{{ printed }}</pre>
            }
            <p>{{ drawn(one.expected) }}</p>
            @for (turn of one.turns; track $index) {
              <p class="hint">{{ (turn.isTaken ? 'finding.by.nobody' : who[turn.by]) | t: { said: drawn(turn.said) } }}</p>
            }
          </li>
        }
      </ul>
    }
  `,
})
export class Findings {
  readonly path = input.required<string>();
  readonly place = input.required<Place>();
  /** Only these ones, when somebody speaks of them alone. */
  readonly ids = input<string[]>();
  /** Something else there is a reason to read them again. */
  readonly after = input<unknown>();
  private readonly all = signal<Finding[]>([]);
  protected readonly shown = computed(() => {
    const ids = this.ids();
    return ids ? this.all().filter(({ id }) => ids.includes(id)) : this.all();
  });
  protected readonly statuses = statuses;
  protected readonly who = who;
  protected readonly drawn = drawn;
  private readonly bridge = inject(BRIDGE);

  constructor() {
    effect(() => {
      const after = this.after();
      const [path, place] = [this.path(), untracked(this.place)];
      this.bridge
        .findings(path, place)
        .catch(() => [])
        .then((all) => {
          if (after === this.after() && path === this.path()) this.all.set(all);
        });
    });
  }

  /** Where the code is, or the command that was run. */
  protected placeOf({ proof }: Finding): string {
    return 'file' in proof ? drawn(`${proof.file}:${proof.line}`) : drawn(proof.command);
  }

  protected printedBy({ proof }: Finding): string {
    return 'printed' in proof ? drawn(proof.printed) : '';
  }
}
