import { Component, computed, effect, inject, input, signal } from '@angular/core';
import type { Stranger, StrangersSeen } from '../../electron/api';
import { Button } from '../kit/button';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { Workbench } from './workbench';

const acts: Record<string, PlainKey> = {
  sign: 'strangers.act.sign',
  waive: 'strangers.act.waive',
  refuse: 'strangers.act.refuse',
  answer: 'strangers.act.answer',
  approve: 'strangers.act.approve',
  accept: 'strangers.act.accept',
  'refuse-change': 'strangers.act.refuse-change',
  choose: 'strangers.act.choose',
  give: 'strangers.act.give',
  look: 'strangers.act.look',
  adopt: 'strangers.act.adopt',
  return: 'strangers.act.return',
  'take-out': 'strangers.act.take-out',
  deliver: 'strangers.act.deliver',
};
const origins = {
  nobody: 'strangers.from.nobody',
  elsewhere: 'strangers.from.elsewhere',
  project: 'strangers.from.project',
  changed: 'strangers.from.changed',
} as const satisfies Record<Stranger['from'], PlainKey>;
/** What opens no gate, and lets nothing stand for proven. Each one of the others is shown, however many. */
const quiet = ['correct', 'refuse', 'refuse-change', 'remark', 'return'];
/** Of these, enough to know what they are about: the rest is counted. */
const most = 12;

/**
 * What says to be of the person and was not done from this app: on another computer, before the app signed anything, or by
 * another program. It counts for nothing until they take it on.
 */
@Component({
  selector: 'dp-strangers-card',
  imports: [Button, Card, T],
  template: `
    @if (strangers(); as found) {
      <dp-card>
        <h2>{{ 'strangers.title' | t }}</h2>
        <!-- What the state says alone has no line that somebody wrote. -->
        @if (shown().length > 0) {
          <p>{{ 'strangers.why' | t }}</p>
        }
        <!-- Long, it is gone through with the keyboard too. -->
        <ul class="strangers" tabindex="0" [attr.aria-label]="'strangers.title' | t">
          @for (one of shown(); track one.print) {
            <li>
              <strong>{{ one.act }}</strong>
              @if (one.words) {
                <q>{{ one.words }}</q>
              }
              <span class="hint">{{ one.when }} · {{ one.from | t }}</span>
            </li>
          }
          @for (text of state(); track text) {
            <li>
              <strong>{{ text }}</strong>
            </li>
          }
        </ul>
        @if (more() > 0) {
          <p>{{ 'strangers.more' | t: { count: more() } }}</p>
        }
        @if (state().length > 0) {
          <p>{{ 'strangers.closed' | t }}</p>
        }
        @if (found.keyIs === 'closed') {
          <p>{{ 'strangers.key.closed' | t }}</p>
        } @else if (found.keyIs === 'not-kept') {
          <p>{{ 'strangers.key' | t }}</p>
        }
        @if (hasFailed()) {
          <p class="failed" role="alert">{{ 'strangers.failed' | t }}</p>
        }
        <div class="ask-acts">
          <!-- None of the two is the usual one: taken on without a look, a forged line would count. -->
          <button dpButton [disabled]="isBusy()" (click)="answer(found, true)">
            {{ 'strangers.take' | t }}
          </button>
          @if (found.lines.length > 0) {
            <button dpButton [disabled]="isBusy()" (click)="answer(found, false)">
              {{ 'strangers.leave' | t }}
            </button>
          }
        </div>
      </dp-card>
    }
  `,
})
export class StrangersCard {
  readonly path = input.required<string>();
  protected readonly strangers = signal<StrangersSeen | undefined>(undefined);
  protected readonly isBusy = signal(false);
  protected readonly hasFailed = signal(false);
  private readonly bridge = inject(BRIDGE);
  private readonly translator = inject(Translator);

  /** The last ones first: what a program has just written is what the person did not expect. */
  private readonly read = computed(() => {
    const lines = (this.strangers()?.lines ?? []).toReversed();
    const few = lines.filter(({ act }) => quiet.includes(act)).slice(0, most);
    return lines.filter((one) => !quiet.includes(one.act) || few.includes(one));
  });
  protected readonly shown = computed(() =>
    this.read().map(({ print, at, act, from, place, about, words }) => {
      const where = place && ('batch' in place ? place.batch : this.stage(place.stage));
      const what = this.translator.text(acts[act] ?? 'strangers.act.other');
      return {
        print,
        act: [what, ...[about, where].flatMap((one) => (one ? [drawn(one)] : []))].join(' · '),
        words: words && drawn(words),
        when: Number.isNaN(Date.parse(at)) ? '—' : this.translator.date(at),
        from: origins[from],
      };
    }),
  );
  protected readonly more = computed(() => (this.strangers()?.lines.length ?? 0) - this.read().length);
  protected readonly state = computed(() => {
    const { stages = [], batches = [], checklist, out = [], reference, gone, head } = this.strangers() ?? {};
    return [
      ...stages.map((stage) => this.translator.text('strangers.stage', { stage: this.stage(stage) })),
      ...batches.map((batch) => this.translator.text('strangers.batch', { batch: drawn(batch) })),
      ...(checklist ? [this.translator.text('strangers.checklist')] : []),
      ...out.map((batch) => this.translator.text('strangers.out', { batch: drawn(batch) })),
      ...(reference ? [this.translator.text('strangers.reference')] : []),
      ...(gone ? [this.translator.text('strangers.gone', { count: gone.length })] : []),
      ...(head ? [this.translator.text('strangers.head')] : []),
    ];
  });

  constructor() {
    const workbench = inject(Workbench);
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      this.hasFailed.set(false);
      void this.look(path);
    });
  }

  private stage(stage: number): string {
    return this.translator.text('strangers.stage.name', { n: stage });
  }

  protected async answer({ print }: StrangersSeen, isTaken: boolean): Promise<void> {
    const path = this.path();
    this.isBusy.set(true);
    const outcome = await this.bridge.answerStrangers(path, print, isTaken).catch(() => 'failed');
    this.isBusy.set(false);
    await this.look(path);
    // Changed since it was shown, it is shown as it is now, and nothing was answered.
    this.hasFailed.set(outcome !== 'kept' && this.strangers()?.print === print);
  }

  private async look(path: string): Promise<void> {
    const found = await this.bridge.strangers(path).catch(() => undefined);
    // The person may be on another project by now.
    if (path === this.path()) this.strangers.set(found);
  }
}
