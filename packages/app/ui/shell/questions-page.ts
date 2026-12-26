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
import type { Request } from '../../electron/api';
import { Button } from '../kit/button';
import { type Choice, Choices, Writing } from '../kit/inputs';
import { Meter } from '../kit/meter';
import { Card } from '../kit/surfaces';
import { aboutOf, labelOf, optionsFor, optionText, takesOwnWords } from '../text/identity';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { LicenseTexts } from './license-texts';
import { Outside } from './outside';
import { Requests } from './requests';
import { WaiverCard } from './waiver-card';

/** All that the agent asks, on one page. The person picks an option, or writes their own answer, and records them all. */
@Component({
  selector: 'dp-questions-page',
  imports: [Button, Card, Choices, LicenseTexts, Meter, Outside, T, WaiverCard, Writing],
  host: { class: 'asks' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'ask.page' | t }}</h2>
    <div class="asks-list">
      @for (one of requests.asked().waiting; track one.id) {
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
            }
            @if (one.question.field === 'documents') {
              <dp-outside />
            } @else if (one.question.field === 'license') {
              <dp-license-texts />
            }
            <p class="hint">{{ 'ask.why' | t: { why: drawn(one.question.why) } }}</p>
            @if (one.question.field; as field) {
              <p class="hint">{{ 'ask.fills' | t: { field: labelOf(field, translator) } }}</p>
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
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly questions = computed(() =>
    this.requests.asked().waiting.filter((one) => 'question' in one),
  );
  protected readonly given = computed(() =>
    this.questions().flatMap((one) => {
      const answer = this.requests.answerTo(one);
      return answer === undefined ? [] : [{ id: one.id, answer }];
    }),
  );
  protected readonly count = computed(() =>
    this.translator.text('ask.count', { given: this.given().length, count: this.questions().length }),
  );

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  protected optionsOf({ question }: Extract<Request, { question: unknown }>): Choice[] {
    return [
      ...optionsFor(question).map((option, i) => ({
        value: String(i),
        label: optionText(question, option, this.translator),
        about: aboutOf(question.field, option, this.translator),
        recommended: option === question.recommended,
      })),
      ...(takesOwnWords(question) ? [{ value: 'own', label: this.translator.text('ask.own') }] : []),
    ];
  }

  protected record(): void {
    void this.requests.rule(this.path(), this.given());
  }
}
