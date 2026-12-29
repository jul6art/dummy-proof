import { Component, computed, inject, input, output } from '@angular/core';
import type { Asked, Question } from '../../electron/api';
import { Button } from '../kit/button';
import { optionsFor, optionText } from '../text/identity';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { isClosed, Requests } from './requests';

/** What the agent waits for, in one line above its terminal. Alone, a question of two options is answered from there. */
@Component({
  selector: 'dp-waiting-banner',
  imports: [Button, T],
  host: { class: 'card banner', '[hidden]': '!text()' },
  template: `
    <span class="banner-text">
      <span class="banner-mark" aria-hidden="true"></span>
      <strong role="status">{{ text() }}</strong>
    </span>
    @if (failure(); as failure) {
      <span class="failed" role="alert">{{ failure | t }}</span>
    }
    @if (requests.asked().waiting.length > 0) {
      <span class="banner-acts">
        @if (closed(); as one) {
          @for (option of optionsFor(one.question); track option) {
            <button [dpButton]="option === one.question.recommended ? 'primary' : ''" (click)="answer(one.id, option)">
              {{ shown(one.question, option) }}
              @if (option === one.question.recommended) {
                <span class="hint">{{ 'choices.recommended' | t }}</span>
              }
            </button>
          }
          <button dpButton (click)="open.emit()">{{ 'ask.more' | t }}</button>
        } @else {
          <button dpButton="primary" (click)="open.emit()">{{ 'ask.answer' | t }}</button>
        }
      </span>
    } @else if (requests.asked().toStart) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openSmall.emit()">{{ 'small.open' | t }}</button>
      </span>
    } @else if (requests.asked().toSee) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openScreens.emit()">{{ 'screens.open' | t }}</button>
      </span>
    } @else if (requests.asked().toDeliver) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openDelivery.emit()">{{ 'delivery.open' | t }}</button>
      </span>
    } @else if (requests.asked().toChoose > 0) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openChoice.emit()">{{ 'choose.open' | t }}</button>
      </span>
    } @else if (requests.asked().toAccept + requests.asked().toChange > 0) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openRecords.emit()">{{ 'records.open' | t }}</button>
      </span>
    } @else if (requests.asked().toSign.length > 0) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openSigning.emit()">{{ 'sign.open' | t }}</button>
      </span>
    } @else if (requests.asked().stageToSign; as ready) {
      <span class="banner-acts">
        <button dpButton="primary" [disabled]="requests.isSigning()" (click)="requests.sign(path())">
          {{ ready.stage < 7 ? ('stage.sign' | t: { n: ready.stage + 1 }) : ('stage.sign.last' | t) }}
        </button>
        <button dpButton (click)="openStages.emit()">{{ 'ask.stage.open' | t }}</button>
      </span>
    } @else if (requests.asked().isToStart) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openRecords.emit()">{{ 'records.choose' | t }}</button>
      </span>
    } @else if (requests.asked().toKeep) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openRule.emit()">{{ 'remember.open' | t }}</button>
      </span>
    } @else if (requests.asked().isToAgree) {
      <span class="banner-acts">
        <button dpButton="primary" (click)="openAgreement.emit()">{{ 'ask.agree.open' | t }}</button>
      </span>
    } @else if (requests.asked().taken?.length) {
      <span class="banner-acts">
        <button dpButton (click)="open.emit()">{{ 'ask.taken.open' | t }}</button>
      </span>
    }
  `,
})
export class WaitingBanner {
  readonly path = input.required<string>();
  /** The person wants the page of what is asked. */
  readonly open = output<void>();
  /** They want the page of the proposals. */
  readonly openChoice = output<void>();
  /** They want the small batch that the agent proposes. */
  readonly openSmall = output<void>();
  /** They want the screens of the batch. */
  readonly openScreens = output<void>();
  /** They want the decision records. */
  readonly openRecords = output<void>();
  /** They want the delivery record. */
  readonly openDelivery = output<void>();
  /** They want to read the rule that the agent made of what they said. */
  readonly openRule = output<void>();
  readonly openAgreement = output<void>();
  /** They want the proofs of the stage before they sign it. */
  readonly openStages = output<void>();
  /** They want the page of what they sign. */
  readonly openSigning = output<void>();
  protected readonly requests = inject(Requests);
  protected readonly optionsFor = optionsFor;
  private readonly translator = inject(Translator);

  protected readonly closed = computed(() => {
    const [one, other] = this.requests.asked().waiting;
    return one && !other && 'question' in one && isClosed(one.question) ? one : undefined;
  });
  /** What is kept for later has its own banner, that goes away once it is done. */
  protected readonly failure = computed(() => {
    const failure = this.requests.failure();
    return failure === 'ask.later' ? undefined : failure;
  });
  protected readonly text = computed(() => {
    const {
      waiting,
      isHeld,
      toSign,
      toChoose,
      toAccept,
      toChange,
      toSee,
      toDeliver,
      isToStart,
      stageToSign,
      toKeep = 0,
      goesAlone,
      isToAgree,
      toStart,
      taken = [],
    } = this.requests.asked();
    if (!this.requests.isWaiting() && !isToAgree) {
      if (isHeld && !goesAlone) return this.translator.text('ask.held');
      if (taken.length === 1) return this.translator.text('ask.taken.one');
      return taken.length > 1 ? this.translator.text('ask.taken', { count: taken.length }) : '';
    }
    const alone = this.closed();
    const questions = waiting.filter((one) => 'question' in one).length;
    const waivers = waiting.length - questions;
    const what = alone
      ? [drawn(alone.question.text)]
      : [
          ...(questions === 1 ? [this.translator.text('ask.questions.one')] : []),
          ...(questions > 1 ? [this.translator.text('ask.questions', { count: questions })] : []),
          ...(waivers === 1 ? [this.translator.text('ask.waivers.one')] : []),
          ...(waivers > 1 ? [this.translator.text('ask.waivers', { count: waivers })] : []),
          ...(toStart ? [this.translator.text('ask.small', { title: drawn(toStart.title) })] : []),
          ...(toSee ? [this.eyesOn(toSee)] : []),
          ...(toChoose === 1 ? [this.translator.text('ask.choices.one')] : []),
          ...(toChoose > 1 ? [this.translator.text('ask.choices', { count: toChoose })] : []),
          ...(toAccept === 1 ? [this.translator.text('ask.records.one')] : []),
          ...(toAccept > 1 ? [this.translator.text('ask.records', { count: toAccept })] : []),
          ...(toChange === 1 ? [this.translator.text('ask.changes.one')] : []),
          ...(toChange > 1 ? [this.translator.text('ask.changes', { count: toChange })] : []),
          ...(toSign.length === 1 ? [this.translator.text('ask.signatures.one')] : []),
          ...(toSign.length > 1 ? [this.translator.text('ask.signatures', { count: toSign.length })] : []),
          ...(toDeliver
            ? [this.translator.text(toDeliver === 'sign' ? 'ask.delivery.sign' : 'ask.delivery.make')]
            : []),
          ...(stageToSign ? [this.translator.text('ask.stage', { n: stageToSign.stage })] : []),
          ...(isToStart ? [this.translator.text('ask.batch')] : []),
          ...(toKeep === 1 ? [this.translator.text('ask.rules.one')] : []),
          ...(toKeep > 1 ? [this.translator.text('ask.rules', { count: toKeep })] : []),
          ...(isToAgree ? [this.translator.text('ask.agree')] : []),
        ];
    const key = this.requests.isStopped() ? 'ask.waiting' : 'ask.can';
    return this.translator.text(key, { what: what.join(', ') });
  });

  private eyesOn({ batch, images }: NonNullable<Asked['toSee']>): string {
    if (images === 0) return this.translator.text('ask.eyes.none', { batch });
    return images === 1
      ? this.translator.text('ask.eyes.one', { batch })
      : this.translator.text('ask.eyes', { batch, count: images });
  }

  protected shown(question: Question, option: string): string {
    return optionText(question, option, this.translator);
  }

  protected answer(id: string, answer: string): void {
    void this.requests.rule(this.path(), [{ id, answer }]);
  }
}
