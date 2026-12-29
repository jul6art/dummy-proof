import {
  afterNextRender,
  Component,
  computed,
  type ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { Outcome, Without, WithoutSeen } from '../../electron/api';
import { Button } from '../kit/button';
import { type Choice, Choices, Toggle, Writing } from '../kit/inputs';
import { stages } from '../kit/stage-rail';
import { Badge, Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { aboutOf, optionsFor, optionText, takesOwnWords } from '../text/identity';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

/** One line of the list, as the person reads it. */
interface Line {
  one: Without;
  title: string;
  taken: string;
  why: string;
}

/**
 * What the project went on with while the person had said nothing. They change it when they want: the agent is told, and does
 * again what comes from it.
 */
@Component({
  selector: 'dp-without-page',
  imports: [Badge, Button, Card, Choices, T, Toggle, Writing],
  host: { class: 'asks' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'without.title' | t }}</h2>
    <div class="asks-list">
      @if (failed()) {
        <p class="failed" role="alert">{{ 'checklist.failed' | t }}</p>
      } @else if (seen()?.all?.length === 0) {
        <p>{{ 'without.none' | t }}</p>
      }
      @for (group of groups(); track group.stage) {
        <section class="without-stage">
          <h3 class="overline">{{ 'project.stage' | t: { n: group.stage, stage: (group.name | t) } }}</h3>
          @for (line of group.lines; track line.one.id) {
            <dp-card class="ask" role="group" [attr.aria-label]="line.title">
              <div class="without-head">
                <div class="without-what">
                  <strong>{{ line.title }}</strong>
                  @if (line.one.instead) {
                    <dp-badge>{{ 'without.asked' | t }}</dp-badge>
                  }
                  @if (line.taken) {
                    <p>{{ line.taken }}</p>
                  }
                  @if (line.why) {
                    <p class="hint">{{ line.why }}</p>
                  }
                  @if (line.one.instead; as words) {
                    <p class="hint">{{ 'without.instead' | t: { words: drawn(words) } }}</p>
                  }
                </div>
                @if (passedOf(line.one); as passed) {
                  <button dpButton [disabled]="isBusy()" (click)="sign([{ stage: line.one.stage, print: passed.print }])">
                    {{ 'without.sign' | t }}
                  </button>
                } @else if (open() !== line.one.id) {
                  <button dpButton [attr.aria-label]="'without.change.of' | t: { what: line.title }" (click)="choose(line.one.id)">
                    {{ 'without.change' | t }}
                  </button>
                }
              </div>
              @if (open() === line.one.id) {
                @if (optionsOf(line.one); as options) {
                  <dp-choices [label]="'without.choose' | t" [options]="options" [(value)]="pick" />
                }
                @if (isWriting(line.one)) {
                  <dp-writing [label]="'without.words' | t" [(value)]="words" />
                }
                @if (refused(); as why) {
                  <p class="failed" role="alert">{{ why | t }}</p>
                }
                <div class="ask-acts">
                  <button dpButton="primary" [disabled]="!answer(line.one) || isBusy()" (click)="save(line)">
                    {{ 'without.save' | t }}
                  </button>
                  <button dpButton (click)="choose(undefined)">{{ 'without.leave' | t }}</button>
                </div>
              }
            </dp-card>
          }
        </section>
      }
    </div>
    <div class="asks-side">
      <dp-card class="round">
        <span class="overline">{{ 'without.title' | t }}</span>
        <strong class="round-count" role="status">{{ count() }}</strong>
        <p class="hint">{{ 'without.about' | t }}</p>
        @if (toSign().length > 0) {
          <button dpButton="primary" [disabled]="isBusy()" (click)="sign(toSign())">
            {{ (toSign().length === 1 ? 'without.sign.one' : 'without.sign.all') | t }}
          </button>
          <p class="hint">{{ 'without.sign.about' | t }}</p>
        }
      </dp-card>
      @if (seen(); as seen) {
        <dp-card>
          <dp-toggle [label]="'without.wait' | t" [hint]="'without.wait.hint' | t" [on]="seen.waits" (onChange)="wait($event)" />
        </dp-card>
      }
      @if (failure(); as failure) {
        <p class="failed" role="alert">{{ failure | t }}</p>
      }
      <button dpButton (click)="back.emit()">{{ 'ask.back' | t }}</button>
    </div>
  `,
})
export class WithoutPage {
  readonly path = input.required<string>();
  readonly back = output<void>();
  protected readonly seen = signal<WithoutSeen | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly failure = signal<PlainKey | undefined>(undefined);
  /** The one that they change. */
  protected readonly open = signal<string | undefined>(undefined);
  protected readonly pick = signal('');
  protected readonly words = signal('');
  protected readonly refused = signal<PlainKey | undefined>(undefined);
  protected readonly isBusy = signal(false);
  protected readonly drawn = drawn;
  private readonly translator = inject(Translator);
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private reads = 0;

  protected readonly groups = computed(() => {
    const all = this.seen()?.all ?? [];
    return [...new Set(all.map(({ stage }) => stage))]
      .sort((one, other) => one - other)
      .map((stage) => ({
        stage,
        name: stages[stage] ?? 'stage.kickoff',
        lines: all.filter((one) => one.stage === stage).map((one) => this.lineOf(one)),
      }));
  });
  protected readonly toSign = computed(() =>
    (this.seen()?.all ?? []).flatMap((one) =>
      'passed' in one ? [{ stage: one.stage, print: one.passed.print }] : [],
    ),
  );
  protected readonly count = computed(() => {
    const count = (this.seen()?.all ?? []).length;
    return count === 1
      ? this.translator.text('without.count.one')
      : this.translator.text('without.count', { count });
  });

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const path = this.path();
      this.workbench.changesOf(path);
      void this.load(path);
    });
  }

  protected passedOf(one: Without): { print: string } | undefined {
    return 'passed' in one ? one.passed : undefined;
  }

  private lineOf(one: Without): Line {
    const t = this.translator;
    if ('answer' in one) {
      const { question, ruling } = one.answer;
      return {
        one,
        title: drawn(question.text),
        taken: t.text('without.taken', { answer: optionText(question, ruling.answer, t) }),
        why: t.text('without.why', { why: drawn(question.why) }),
      };
    }
    if ('kit' in one)
      return {
        one,
        title: t.text('without.kit'),
        taken: one.kit.files.join(', '),
        why: '',
      };
    if ('mockup' in one)
      return {
        one,
        title: t.text('without.mockup', { name: drawn(one.mockup.name) }),
        taken: t.text('without.taken', { answer: drawn(one.mockup.kept.join(', ')) }),
        why: '',
      };
    if ('record' in one)
      return {
        one,
        title: drawn(one.record.title),
        taken: t.text(one.record.isChange ? 'without.record.change' : 'without.record', {
          number: one.record.number,
        }),
        why: '',
      };
    if ('repaired' in one) {
      const { repair, field, before } = one.repaired;
      return {
        one,
        title:
          repair === 'packs'
            ? t.text('without.repair.packs')
            : t.text('without.repair', { field: t.text(`field.${field}` as PlainKey) }),
        taken: '',
        why: t.text('without.repair.before', { before: drawn(before) }),
      };
    }
    if ('screens' in one)
      return { one, title: t.text('without.screens', { batch: one.screens.batch }), taken: '', why: '' };
    return { one, title: t.text('without.passed'), taken: '', why: t.text('without.passed.about') };
  }

  /** The other options of a question. What is no question is answered in their own words. */
  protected optionsOf(one: Without): Choice[] | undefined {
    if (!('answer' in one)) return undefined;
    const { question } = one.answer;
    return [
      ...optionsFor(question).map((option, i) => ({
        value: String(i),
        label: optionText(question, option, this.translator),
        about: aboutOf(question, option, this.translator),
        recommended: option === question.recommended,
      })),
      ...(takesOwnWords(question) ? [{ value: 'own', label: this.translator.text('ask.own') }] : []),
    ];
  }

  protected isWriting(one: Without): boolean {
    return !('answer' in one) || this.pick() === 'own';
  }

  protected answer(one: Without): string | undefined {
    if (this.isWriting(one)) return this.words().trim() ? this.words() : undefined;
    if (!('answer' in one) || this.pick() === '') return undefined;
    return optionsFor(one.answer.question)[Number(this.pick())];
  }

  protected choose(id: string | undefined): void {
    this.open.set(id);
    this.pick.set('');
    this.words.set('');
    this.refused.set(undefined);
  }

  protected async save({ one, title }: Line): Promise<void> {
    const [path, answer] = [this.path(), this.answer(one)];
    if (answer === undefined) return;
    const why = await this.act(async () => {
      if (!('answer' in one))
        return this.bridge.wantInstead(path, { id: one.id, about: title, words: answer });
      const outcome = await this.bridge.rule(path, [{ id: one.answer.id, answer }]);
      return typeof outcome === 'string' ? outcome : outcome.why;
    });
    if (why) this.refused.set(why);
    else this.choose(undefined);
  }

  protected async sign(which: { stage: number; print: string }[]): Promise<void> {
    this.failure.set(await this.act(() => this.bridge.signLate(this.path(), which)));
  }

  protected async wait(waits: boolean): Promise<void> {
    this.failure.set(await this.act(() => this.bridge.setPace(this.path(), waits)));
  }

  private async act(act: () => Promise<Outcome>): Promise<PlainKey | undefined> {
    this.isBusy.set(true);
    const why = await act().then(refusalOf, (): PlainKey => 'ask.broken');
    await this.load(this.path());
    this.isBusy.set(false);
    return why;
  }

  private async load(path: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.without(path).then(
      (seen) => ({ seen, failed: false }),
      () => ({ seen: undefined, failed: true }),
    );
    // Asked again since, the last answer is the one to show.
    if (read !== this.reads) return;
    this.seen.set(found.seen);
    this.failed.set(found.failed);
  }
}
