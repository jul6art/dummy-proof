import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  Injector,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { ReadingFor, Request } from '../../electron/api';
import { Button } from '../kit/button';
import { type Choice, Choices, Writing } from '../kit/inputs';
import { Meter } from '../kit/meter';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { aboutOf, hintOf, labelOf, optionsFor, optionText, takesOwnWords } from '../text/identity';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { Findings } from './findings';
import { LicenseTexts } from './license-texts';
import { Outside } from './outside';
import { Readings } from './readings';
import { Requests, refusalOf } from './requests';
import { WaiverCard } from './waiver-card';

/** All that the agent asks, on one page. The person picks an option, or writes their own answer, and records them all. */
@Component({
  selector: 'dp-questions-page',
  imports: [Button, Card, Choices, Findings, LicenseTexts, Meter, Outside, Readings, T, WaiverCard, Writing],
  host: { class: 'asks' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'ask.page' | t }}</h2>
    <div class="asks-list">
      @for (one of all(); track one.id) {
        @if ('question' in one) {
          <dp-card class="ask">
            <dp-choices
              [label]="drawn(one.question.text)"
              [options]="optionsOf(one)"
              [value]="requests.draftOf(one.id).pick"
              (valueChange)="requests.write(one.id, { pick: $event })"
            />
            @if (requests.draftOf(one.id).pick === 'own') {
              <dp-writing
                [label]="'ask.own.field' | t"
                [value]="requests.draftOf(one.id).own"
                (valueChange)="requests.write(one.id, { own: $event })"
              />
              @if (one.question.field; as field) {
                @if (hintOf(field); as hint) {
                  <p class="hint">{{ hint | t }}</p>
                }
              }
            }
            @if (takenFor(one.id); as answer) {
              <p class="hint">{{ 'ask.taken.now' | t: { answer: shown(one, answer) } }}</p>
            }
            @if (refusedFor(one); as why) {
              <p class="failed">{{ why | t }}</p>
            }
            @if (one.question.field === 'documents') {
              <dp-outside />
            } @else if (one.question.field === 'license') {
              <dp-license-texts />
            } @else if (toRead(one); as only) {
              <dp-readings [path]="path()" [only]="only" (opened)="isOpened.set($event)" />
            }
            <p class="hint">{{ 'ask.why' | t: { why: drawn(one.question.why) } }}</p>
            <!-- What it speaks of, as the review wrote it: the one who asks is the one it is held against. -->
            @if (one.question.findings; as found) {
              <dp-findings [path]="path()" [place]="{ batch: found.batch }" [ids]="found.ids" />
            }
            <!-- What they open is there already, by its name. -->
            @if (one.question.field; as field) {
              @if (field !== 'reads') {
                <p class="hint">{{ 'ask.fills' | t: { field: labelOf(field, translator) } }}</p>
              }
            }
          </dp-card>
        } @else {
          <dp-waiver-card [path]="path()" [request]="one" />
        }
      }
    </div>
    <div class="asks-side">
      @if (questions().length > 0) {
        <dp-card class="round">
          <span class="overline">{{ 'ask.round' | t }}</span>
          <strong class="round-count">{{ count() }}</strong>
          <dp-meter [label]="count()" [value]="(given().length / questions().length) * 100" />
          <p class="hint">{{ 'ask.ruling' | t }}</p>
          <button dpButton="primary" [disabled]="given().length === 0" (click)="record()">
            {{ 'ask.record' | t }}
          </button>
        </dp-card>
      }
      @if (requests.failure(); as failure) {
        <p class="failed" role="alert">{{ failure | t }}</p>
      }
      <button dpButton (click)="back.emit()">{{ 'ask.back' | t }}</button>
    </div>
  `,
})
export class QuestionsPage {
  readonly path = input.required<string>();
  readonly back = output<void>();
  protected readonly requests = inject(Requests);
  protected readonly drawn = drawn;
  protected readonly translator = inject(Translator);
  protected readonly labelOf = labelOf;
  protected readonly hintOf = hintOf;
  /** Whether the agent has something to read, of what they said they have. */
  protected readonly isOpened = signal(false);
  private readonly injector = inject(Injector);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  /** What waits for them, and what went on without them at this stage: they can answer it all the same. */
  protected readonly all = computed((): Request[] => {
    const { waiting, taken = [] } = this.requests.asked();
    return [...waiting, ...taken.map(({ id, question }) => ({ id, question }))];
  });
  protected readonly questions = computed(() => this.all().filter((one) => 'question' in one));
  protected readonly given = computed(() =>
    this.questions().flatMap((one) => {
      const answer = this.requests.answerTo(one);
      const isReady = !this.toRead(one) || this.isOpened();
      return answer === undefined || !isReady ? [] : [{ id: one.id, answer }];
    }),
  );
  protected readonly count = computed(() =>
    this.translator.text('ask.count', { given: this.given().length, count: this.questions().length }),
  );

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  /** What the person says the agent can take after: they still have to choose it. */
  protected toRead(one: Request): ReadingFor | undefined {
    if (!('question' in one) || one.question.field !== 'reads') return undefined;
    const answer = this.requests.answerTo(one);
    return answer === 'rules' || answer === 'model' ? answer : undefined;
  }

  protected optionsOf({ question }: Extract<Request, { question: unknown }>): Choice[] {
    return [
      ...optionsFor(question).map((option, i) => ({
        value: String(i),
        label: optionText(question, option, this.translator),
        about:
          option === question.findings?.leave
            ? this.translator.text('ask.leaves', { ids: question.findings.ids.join(', ') })
            : option === question.points?.leave
              ? this.translator.text('ask.takes-out', { ids: question.points.ids.join(', ') })
              : aboutOf(question, option, this.translator),
        recommended: option === question.recommended,
      })),
      ...(takesOwnWords(question) ? [{ value: 'own', label: this.translator.text('ask.own') }] : []),
    ];
  }

  protected takenFor(id: string): string | undefined {
    return this.requests.asked().taken?.find((one) => one.id === id)?.taken;
  }

  protected shown({ question }: Extract<Request, { question: unknown }>, answer: string): string {
    return optionText(question, answer, this.translator);
  }

  /** Why their answer to this one is refused, next to what they wrote. */
  protected refusedFor({ id }: Request): PlainKey | undefined {
    const refused = this.requests.refused();
    return refused?.question === id ? refusalOf(refused.why) : undefined;
  }

  protected async record(): Promise<void> {
    await this.requests.rule(this.path(), this.given());
    // It can be far above on the page.
    if (this.requests.refused()) afterNextRender(() => this.showRefused(), { injector: this.injector });
    // The others go on without them: nothing keeps them here.
    else if (this.requests.asked().goesAlone && !this.requests.failure()) this.back.emit();
  }

  private showRefused(): void {
    this.host.querySelector('.ask .failed')?.scrollIntoView({ block: 'center' });
  }
}
