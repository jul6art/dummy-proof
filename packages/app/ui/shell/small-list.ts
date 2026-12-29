import { booleanAttribute, Component, computed, effect, inject, input, signal } from '@angular/core';
import type { SmallDone } from '../../electron/api';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { Workbench } from './workbench';

/** One that is skipped proves nothing. */
const ranOf = ({ tests, skipped }: NonNullable<SmallDone['suite']>): number => tests - skipped;

/** The small batches of a project: the ones that its signed delivery record does not have, then the others. */
@Component({
  selector: 'dp-small-list',
  imports: [Card, T],
  host: { '[hidden]': 'lists().length === 0' },
  template: `
    @for (list of lists(); track list.title) {
      <dp-card class="small-list">
        <h2 class="overline">{{ list.title | t }}</h2>
        @if (list.about; as about) {
          <p class="hint">{{ about | t }}</p>
        }
        <ul>
          @for (one of list.batches; track one.id) {
            <li>
              <strong>{{ drawn(one.title) }}</strong>
              <span class="hint">{{ factsOf(one) }}</span>
              @if (one.commit; as commit) {
                <code>{{ commit.slice(0, 10) }}</code>
              }
            </li>
          }
        </ul>
      </dp-card>
    }
  `,
})
export class SmallList {
  readonly path = input.required<string>();
  /** Only the ones that the delivery record does not have. */
  readonly isSince = input(false, { transform: booleanAttribute });
  protected readonly drawn = drawn;
  private readonly batches = signal<readonly SmallDone[]>([]);
  private readonly translator = inject(Translator);
  private reads = 0;

  protected readonly lists = computed(() => {
    const since = this.batches().filter(({ isSinceDelivery }) => isSinceDelivery);
    const others = this.isSince() ? [] : this.batches().filter(({ isSinceDelivery }) => !isSinceDelivery);
    const lists: { title: PlainKey; about?: PlainKey; batches: SmallDone[] }[] = [
      { title: 'small.since', about: 'small.since.about', batches: since },
      { title: 'small.list', batches: others },
    ];
    return lists.filter(({ batches }) => batches.length > 0);
  });

  constructor() {
    const bridge = inject(BRIDGE);
    const workbench = inject(Workbench);
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      const read = ++this.reads;
      bridge
        .smallBatches(path)
        .catch(() => [])
        .then((batches) => {
          if (read === this.reads) this.batches.set(batches);
        });
    });
  }

  /** When, what its gate counted, and whether somebody else has read it. */
  protected factsOf({ status, finishedAt, acceptance, suite, isReviewed }: SmallDone): string {
    const t = this.translator;
    if (status === 'dropped') return t.text('small.dropped');
    if (status !== 'done') return t.text('small.at-work');
    return [
      ...(finishedAt ? [t.date(finishedAt)] : []),
      ...(acceptance && suite ? [t.text('small.count', { own: ranOf(acceptance), all: ranOf(suite) })] : []),
      t.text(isReviewed ? 'small.reviewed' : 'small.unread'),
    ].join(' · ');
  }
}
