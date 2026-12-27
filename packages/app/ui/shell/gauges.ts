import { Component, computed, effect, Injectable, inject, signal } from '@angular/core';
import type { GaugesSeen } from '../../electron/api';
import { Meter } from '../kit/meter';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { BRIDGE } from './preferences';
import { Workbench } from './workbench';

/** What the agent of each project says of itself, read again each time it says something else. */
@Injectable({ providedIn: 'root' })
export class Gauges {
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);
  private readonly seen = signal<Readonly<Record<string, GaugesSeen>>>({});

  constructor() {
    this.bridge.onGauges((path) => this.read(path));
    // What the stages have cost is known before its agent says anything.
    effect(() => {
      const path = this.workbench.current()?.path;
      if (path !== undefined) this.read(path);
    });
  }

  of(path: string): GaugesSeen | undefined {
    return this.seen()[path];
  }

  private read(path: string): void {
    this.bridge
      .gauges(path)
      .then((gauges) => this.seen.update((all) => ({ ...all, [path]: gauges })), console.error);
  }
}

const efforts: Record<string, PlainKey> = {
  low: 'effort.low',
  medium: 'effort.medium',
  high: 'effort.high',
  xhigh: 'effort.xhigh',
  max: 'effort.max',
};
/** From there, the color is another one. */
const nearlyFull = 80;

/** The plan, the model and the effort, at the foot of the column. What the agent does not say is a dash, never a zero. */
@Component({
  selector: 'dp-gauges',
  imports: [Meter, T],
  template: `
    <div class="gauges" role="group" [attr.aria-label]="'gauges.title' | t">
    <p class="gauge-line" [title]="more()">
      <span>{{ 'gauges.plan' | t }}</span>
      <span class="gauge-value">{{ plan() ?? '—' }}</span>
      <span class="unseen">{{ more() }}</span>
    </p>
    @if (gauge()?.plan; as plan) {
      <dp-meter [label]="'gauges.plan' | t" [value]="plan.used" [isHigh]="plan.used >= nearlyFull" />
    } @else {
      <div class="meter" aria-hidden="true"></div>
    }
    <p class="gauge-model" [title]="context()">{{ model() }}<span class="unseen"> {{ context() }}</span></p>
    </div>
  `,
})
export class GaugesPanel {
  private readonly gauges = inject(Gauges);
  private readonly workbench = inject(Workbench);
  private readonly translator = inject(Translator);
  protected readonly nearlyFull = nearlyFull;
  protected readonly gauge = computed(() => {
    const path = this.workbench.current()?.path;
    return path === undefined ? undefined : this.gauges.of(path);
  });
  protected readonly plan = computed(() => {
    const plan = this.gauge()?.plan;
    return plan && this.translator.text('gauges.used', { part: this.translator.percent(plan.used) });
  });
  /** The time it starts again, and the week. */
  protected readonly more = computed(() => {
    const { plan, week } = this.gauge() ?? {};
    const { translator } = this;
    return [
      ...(plan?.resetsAt ? [translator.text('gauges.again', { time: this.hour(plan.resetsAt) })] : []),
      translator.text('gauges.week', { part: week ? translator.percent(week.used) : '—' }),
    ].join(' ');
  });
  /** With its day, when it is not today. */
  private hour(at: number): string {
    return this.translator.time(new Date(at).toISOString(), new Date().toISOString());
  }

  protected readonly model = computed(() => {
    const { model, effort } = this.gauge() ?? {};
    if (!model) return '—';
    if (!effort) return model;
    const known = efforts[effort];
    return this.translator.text('gauges.model', {
      model,
      effort: known ? this.translator.text(known) : effort,
    });
  });
  protected readonly context = computed(() => {
    const context = this.gauge()?.context;
    const part = context === undefined ? '—' : this.translator.percent(Math.round(context));
    return this.translator.text('gauges.context', { part });
  });
}
