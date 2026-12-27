import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  effect,
  Injectable,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { Effort, Model, ModelChoice, ModelsChosen, ModelsSeen } from '../../electron/api';
import { Button } from '../kit/button';
import type { PlainKey } from '../text/en';
import { effortName, effortsToChoose, estimateOf, modelNames, modelsToChoose, priced } from '../text/models';
import { T, Translator } from '../text/translator';
import { BRIDGE } from './preferences';
import { Workbench } from './workbench';

/** What the person chose for the agent of each project, read again each time something happens in it. */
@Injectable({ providedIn: 'root' })
export class Models {
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);
  private readonly seen = signal<Readonly<Record<string, ModelsSeen>>>({});

  constructor() {
    effect(() => {
      const path = this.workbench.current()?.path;
      if (path === undefined) return;
      this.workbench.changesOf(path);
      void this.read(path);
    });
  }

  of(path: string | undefined): ModelsSeen | undefined {
    return path === undefined ? undefined : this.seen()[path];
  }

  async read(path: string): Promise<void> {
    try {
      const models = await this.bridge.models(path);
      this.seen.update((all) => ({ ...all, [path]: models }));
    } catch (error) {
      console.error(error);
    }
  }

  /** Says whether it is kept. */
  async save(path: string, chosen: ModelsChosen): Promise<boolean> {
    try {
      await this.bridge.saveModels(path, chosen);
      await this.read(path);
      return true;
    } catch (error) {
      console.error(error);
      return false;
    }
  }

  /** Has the agent go on with what is chosen. */
  async change(path: string): Promise<'changed' | 'busy' | 'failed'> {
    try {
      const isChanged = await this.bridge.changeSession(path);
      await this.read(path);
      return isChanged ? 'changed' : 'busy';
    } catch (error) {
      console.error(error);
      return 'failed';
    }
  }
}

/** A choice with what is chosen in it, and nothing for what is as it would be. */
export const withOnly = (model: Model | undefined, effort: Effort | undefined): ModelChoice => ({
  ...(model ? { model } : {}),
  ...(effort ? { effort } : {}),
});

/** The model and the effort of the session, over the gauges. */
@Component({
  selector: 'dp-models-panel',
  imports: [Button, T],
  host: { class: 'models', '(keydown.escape)': 'closed.emit(true)', '(focusout)': 'leave($event)' },
  template: `
    <fieldset class="models-set">
      <legend class="overline">{{ 'models.model' | t }}</legend>
      @for (one of models(); track one.value) {
        <label class="pick">
          <input
            type="radio"
            name="session-model"
            [checked]="one.value === model()"
            (change)="picked.set({ model: one.value, effort: effort() })"
          />{{ one.label }}
        </label>
      }
    </fieldset>
    <fieldset class="models-set">
      <legend class="overline">{{ 'models.effort' | t }}</legend>
      @for (one of efforts(); track one.value) {
        <label class="pick">
          <input
            type="radio"
            name="session-effort"
            [checked]="one.value === effort()"
            (change)="picked.set({ model: model(), effort: one.value })"
          />{{ one.label }}
        </label>
      }
    </fieldset>
    @if (estimate(); as estimate) {
      <p class="models-hint">{{ estimate }} {{ 'models.priced' | t: { date: day } }}</p>
    }
    @for (hint of hints(); track hint) {
      <p class="models-hint">{{ hint | t }}</p>
    }
    @if (failure(); as failure) {
      <p class="failed" role="alert">{{ failure | t }}</p>
    }
    @if (seen()?.running) {
      <button dpButton="primary" [disabled]="!canChange() || isAtWork()" (click)="now()">{{ 'models.now' | t }}</button>
    }
    <button dpButton [disabled]="isAtWork() || !isNew()" (click)="next()">{{ 'models.next' | t }}</button>
  `,
})
export class ModelsPanel {
  readonly path = input.required<string>();
  /** The model that the agent says. */
  readonly current = input<Model>();
  /** `true`: the keyboard goes back to what opened it. */
  readonly closed = output<boolean>();
  protected readonly all = inject(Models);
  private readonly translator = inject(Translator);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly seen = computed(() => this.all.of(this.path()));
  /** What is picked and not kept yet. */
  protected readonly picked = signal<{ model: Model | undefined; effort: Effort | undefined } | undefined>(
    undefined,
  );
  protected readonly model = computed(() => (this.picked() ?? this.seen()?.session)?.model);
  protected readonly effort = computed(() => (this.picked() ?? this.seen()?.session)?.effort);
  protected readonly isAtWork = signal(false);
  protected readonly failure = signal<PlainKey | undefined>(undefined);
  protected readonly models = computed(() => [
    { value: undefined, label: this.translator.text('models.mine') },
    ...modelsToChoose.map((value) => ({ value, label: modelNames[value] })),
  ]);
  protected readonly efforts = computed(() => [
    { value: undefined, label: this.translator.text('models.mine') },
    ...effortsToChoose.map((value) => ({ value, label: effortName(this.translator, value) })),
  ]);
  protected readonly estimate = computed(() => estimateOf(this.translator, this.current(), this.model()));
  protected readonly day = this.translator.day(priced);
  protected readonly isNew = computed(() => {
    const { model, effort } = this.seen()?.session ?? {};
    return this.model() !== model || this.effort() !== effort;
  });
  /** What the agent that runs would be given, and does not have. */
  private readonly changes = computed(() => {
    const running = this.seen()?.running;
    return {
      model: running !== undefined && this.model() !== undefined && this.model() !== running.model,
      effort: running !== undefined && this.effort() !== undefined && this.effort() !== running.effort,
    };
  });
  protected readonly canChange = computed(
    () => this.seen()?.isFree === true && (this.changes().model || this.changes().effort),
  );
  protected readonly hints = computed((): PlainKey[] => {
    const seen = this.seen();
    if (!seen?.running) return [];
    const { model, effort } = seen.running;
    const isBack = (model && !this.model()) || (effort && !this.effort());
    const isChange = this.changes().model || this.changes().effort;
    return [
      ...(isBack ? ['models.back' as const] : []),
      ...(isChange && !seen.isFree ? ['models.busy' as const] : []),
      ...(this.canChange() && this.changes().model ? ['models.again' as const] : []),
      ...(this.canChange() ? ['models.draft' as const] : []),
    ];
  });

  constructor() {
    // What the agent does can have changed since it was read.
    effect(() => void this.all.read(this.path()));
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('input:checked')?.focus());
  }

  protected leave({ relatedTarget }: FocusEvent): void {
    // Without a target, the button that was pressed cannot be pressed any more, or the person looks at another window.
    if (relatedTarget && !this.host.nativeElement.contains(relatedTarget as Node)) this.closed.emit(false);
  }

  private async keep(): Promise<boolean> {
    const seen = this.seen();
    if (!seen) return false;
    const chosen = { session: withOnly(this.model(), this.effort()), roles: seen.roles };
    return this.all.save(this.path(), chosen);
  }

  protected next(): Promise<void> {
    return this.act(async () => ((await this.keep()) ? undefined : 'models.failed'));
  }

  protected now(): Promise<void> {
    return this.act(async () => {
      if (!(await this.keep())) return 'models.failed';
      const done = await this.all.change(this.path());
      return done === 'changed' ? undefined : done === 'busy' ? 'models.busy' : 'models.failed';
    });
  }

  private async act(change: () => Promise<PlainKey | undefined>): Promise<void> {
    this.isAtWork.set(true);
    const failure = await change();
    this.isAtWork.set(false);
    this.failure.set(failure);
    if (!failure) this.closed.emit(true);
  }
}
