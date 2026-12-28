import {
  Component,
  computed,
  type ElementRef,
  effect,
  Injectable,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { GaugesSeen } from '../../electron/api';
import { Meter } from '../kit/meter';
import { Shut } from '../kit/shut';
import type { PlainKey } from '../text/en';
import { choiceText, effortKeys, modelIn } from '../text/models';
import { T, Translator } from '../text/translator';
import { Models, ModelsPanel } from './models';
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

/** From there, the color is another one. */
export const nearlyFull = 80;

/** The plan, the model and the effort, at the foot of the column. What the agent does not say is a dash, never a zero. */
@Component({
  selector: 'dp-gauges',
  imports: [Meter, ModelsPanel, Shut, T],
  template: `
    <div class="gauges" role="group" [attr.aria-label]="'gauges.title' | t" (dpShut)="isOpen.set(false)">
    <button
      type="button"
      class="gauge-line"
      [title]="more()"
      [attr.aria-pressed]="workbench.isGauges()"
      (click)="workbench.isGauges.set(!workbench.isGauges())"
    >
      <span>{{ 'gauges.plan' | t }}</span>
      <span class="gauge-value">{{ plan() ?? '—' }}</span>
      <span class="unseen">{{ more() }} {{ 'gauges.open' | t }}</span>
    </button>
    @if (gauge()?.plan; as plan) {
      <dp-meter [label]="'gauges.plan' | t" [value]="plan.used" [isHigh]="plan.used >= nearlyFull" />
    } @else {
      <div class="meter" aria-hidden="true"></div>
    }
    @if (path(); as path) {
      <button
        type="button"
        class="gauge-model"
        aria-controls="session-models"
        [class.gauge-open]="isOpen()"
        [attr.aria-expanded]="isOpen()"
        [title]="context()"
        (click)="isOpen.set(!isOpen())"
        #button
      >
        <span>{{ model() }}<span class="unseen"> {{ context() }}</span></span>
        <span class="picker-mark" aria-hidden="true">{{ isOpen() ? '▴' : '▾' }}</span>
      </button>
      @if (asked(); as asked) {
        <p class="gauge-asked">{{ asked }}</p>
      }
      @if (isOpen()) {
        <dp-models-panel
          id="session-models"
          role="group"
          [attr.aria-label]="'models.title' | t"
          [path]="path"
          [current]="known()"
          (closed)="close($event)"
        />
      }
    }
    </div>
  `,
})
export class GaugesPanel {
  private readonly gauges = inject(Gauges);
  protected readonly workbench = inject(Workbench);
  private readonly translator = inject(Translator);
  private readonly models = inject(Models);
  private readonly button = viewChild<ElementRef<HTMLElement>>('button');
  protected readonly nearlyFull = nearlyFull;
  protected readonly isOpen = signal(false);
  protected readonly path = computed(() => this.workbench.current()?.path);
  protected readonly gauge = computed(() => {
    const path = this.path();
    return path === undefined ? undefined : this.gauges.of(path);
  });
  protected readonly known = computed(() => modelIn(this.gauge()?.model));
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
    const known = (effortKeys as Partial<Record<string, PlainKey>>)[effort];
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
  /** What the person chose and that the agent does not say: it has not started with it yet, or cannot. */
  protected readonly asked = computed(() => {
    const { session, stages, stage = -1 } = this.models.of(this.path()) ?? {};
    const { model, effort } = { ...session, ...stages?.[stage] };
    const said = this.gauge();
    const isOther =
      (model && said?.model && model !== this.known()) || (effort && said?.effort && effort !== said.effort);
    const choice =
      isOther && choiceText(this.translator, { ...(model ? { model } : {}), ...(effort ? { effort } : {}) });
    return choice ? this.translator.text('models.asked', { choice }) : undefined;
  });

  constructor() {
    // The choices of a project are not the ones of another.
    effect(() => {
      this.path();
      this.isOpen.set(false);
    });
  }

  protected close(isBack: boolean): void {
    // On its way to this button, the keyboard closes the panel, and the button would open it again.
    if (isBack) {
      this.isOpen.set(false);
      this.button()?.nativeElement.focus();
    } else if (document.activeElement !== this.button()?.nativeElement) this.isOpen.set(false);
  }
}
