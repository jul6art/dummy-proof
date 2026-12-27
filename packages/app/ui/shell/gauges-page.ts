import {
  afterNextRender,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Button } from '../kit/button';
import { Meter } from '../kit/meter';
import { stages } from '../kit/stage-rail';
import { Card } from '../kit/surfaces';
import { agentNames } from '../text/agents';
import { effortText } from '../text/models';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { Gauges, nearlyFull } from './gauges';
import { Workbench } from './workbench';

/** All that the agent says of what it uses, and what each stage of the project has cost. A dash for what it does not say. */
@Component({
  selector: 'dp-gauges-page',
  imports: [Button, Card, Meter, T],
  host: { class: 'tiles-page' },
  template: `
    <div class="tiles-head">
      <h2 tabindex="-1" #heading>{{ 'gauges.title' | t }}</h2>
      <button dpButton (click)="over.emit()">{{ 'ask.back' | t }}</button>
    </div>
    @if (silent(); as silent) {
      <p role="note">{{ silent | t }}</p>
    }
    <div class="tiles">
      <dp-card>
        <h3 class="overline">{{ 'gauges.plan' | t }}</h3>
        @if (gauge()?.plan; as plan) {
          <p class="tile-value">{{ translator.percent(plan.used) }}</p>
          <dp-meter [label]="'gauges.plan' | t" [value]="plan.used" [isHigh]="plan.used >= nearlyFull" />
        } @else {
          <p class="tile-value">—</p>
        }
        <p class="hint">{{ 'gauges.hours' | t }}@if (gauge()?.plan?.resetsAt; as at) { {{ 'gauges.again' | t: { time: hour(at) } }}}</p>
        <p class="hint">{{ 'gauges.week' | t: { part: part(gauge()?.week?.used) } }}@if (gauge()?.week?.resetsAt; as at) { {{ 'gauges.again' | t: { time: hour(at) } }}}</p>
      </dp-card>
      <dp-card>
        <h3 class="overline">{{ 'models.model' | t }}</h3>
        <p class="tile-value">{{ drawn(gauge()?.model ?? '—') }}</p>
        <p class="hint">{{ effort() }}</p>
      </dp-card>
      <dp-card>
        <h3 class="overline">{{ 'gauges.memory' | t }}</h3>
        <p class="tile-value">{{ part(gauge()?.context) }}</p>
        @if (gauge()?.context; as context) {
          <dp-meter [label]="'gauges.memory' | t" [value]="context" [isHigh]="context >= nearlyFull" />
        }
        <p class="hint">{{ 'gauges.memory.about' | t }}</p>
      </dp-card>
      <dp-card>
        <h3 class="overline">{{ 'gauges.connections' | t }}</h3>
        <p class="tile-value">{{ answered() === undefined ? '—' : ('gauges.connections.count' | t: { count: answered() ?? 0 }) }}</p>
        <p class="hint">{{ (answered() === 2 ? 'gauges.connections.all' : 'gauges.connections.some') | t }}</p>
      </dp-card>
      <dp-card>
        <h3 class="overline">{{ 'gauges.stage' | t }}</h3>
        <p class="tile-value">{{ amount(gauge()?.stages?.[stage()]) }}</p>
        <p class="hint">{{ 'gauges.stage.about' | t: { n: stage() } }} {{ 'gauges.cost.about' | t }}</p>
        <p>{{ 'gauges.tune' | t }}</p>
        <button dpButton icon="sliders" (click)="tune.emit()">{{ 'gauges.tune.open' | t }}</button>
      </dp-card>
      <dp-card>
        <h3 class="overline">{{ 'gauges.project' | t }}</h3>
        <p class="tile-value">{{ total() }}</p>
        <ul class="tile-costs">
          @for (one of costs(); track one.stage) {
            <li><span>{{ 'project.stage' | t: { n: one.stage, stage: (one.name | t) } }}</span><span>{{ one.amount }}</span></li>
          }
        </ul>
      </dp-card>
    </div>
  `,
})
export class GaugesPage {
  readonly path = input.required<string>();
  readonly stage = input.required<number>();
  /** How many of the two connections of the plugin answered. Nothing when no agent runs. */
  readonly answered = input<number | undefined>(undefined);
  /** Back to where they were. */
  readonly over = output<void>();
  /** They want to set what the agents use. */
  readonly tune = output<void>();
  protected readonly drawn = drawn;
  protected readonly nearlyFull = nearlyFull;
  protected readonly translator = inject(Translator);
  private readonly gauges = inject(Gauges);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly gauge = computed(() => this.gauges.of(this.path()));
  private readonly workbench = inject(Workbench);
  /** Why there are dashes that nothing will fill. */
  protected readonly silent = computed(() => agentNames[this.workbench.agentOf(this.path())].silent);
  protected readonly effort = computed(() => effortText(this.translator, this.gauge()?.effort));
  /** Each stage has its line: one that the agent said nothing of is not free. */
  protected readonly costs = computed(() =>
    stages
      .map((name, stage) => ({ name, stage, amount: this.amount(this.gauge()?.stages[stage]) }))
      .filter(({ stage }) => stage <= this.stage()),
  );
  protected readonly total = computed(() => {
    const all = Object.values(this.gauge()?.stages ?? {});
    return this.amount(all.length > 0 ? all.reduce((sum, one) => sum + one, 0) : undefined);
  });

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  protected part(value: number | undefined): string {
    return value === undefined ? '—' : this.translator.percent(Math.round(value));
  }

  protected amount(value: number | undefined): string {
    return value === undefined ? '—' : `≈ ${this.translator.dollars(value)}`;
  }

  protected hour(at: number): string {
    return this.translator.time(new Date(at).toISOString(), new Date().toISOString());
  }
}
