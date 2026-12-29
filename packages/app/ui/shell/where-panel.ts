import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import type { Request, Where } from '../../electron/api';
import { Button } from '../kit/button';
import { Badge, Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { optionText } from '../text/identity';
import { imagesToSee } from '../text/proofs';
import { T, Translator } from '../text/translator';
import { linesOf } from '../text/where';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { isClosed, Requests } from './requests';
import { Workbench } from './workbench';

const headings: ['running' | 'done' | 'next' | 'open', PlainKey][] = [
  ['running', 'where.running'],
  ['done', 'where.done'],
  ['next', 'where.next'],
  ['open', 'where.open'],
];

/** Where the project is, said by the engine: it reads all of it again, and asks the agent nothing. */
@Component({
  selector: 'dp-where-panel',
  imports: [Badge, Button, Card, T],
  template: `
    <dp-card class="where">
      <div class="where-head">
        <h2>{{ 'where.title' | t }}</h2>
        @if (where(); as where) {
          <dp-badge>{{ badges[where.status] | t }}</dp-badge>
        }
      </div>
      @if (failed()) {
        <p class="failed" role="alert">{{ 'checklist.failed' | t }}</p>
      }
      @if (lines(); as lines) {
        <section>
          <h3 class="overline">{{ 'where.status' | t }}</h3>
          <p>{{ lines.status }}</p>
        </section>
        <section>
          <h3 class="overline">{{ 'where.yours' | t }}</h3>
          @if (requests.failure(); as failure) {
            <p class="failed" role="alert">{{ failure | t }}</p>
          }
          @if (requests.asked().isHeld) {
            <p role="status">{{ 'ask.held' | t }}</p>
          }
          @if (isFree()) {
            <p>{{ 'where.yours.none' | t }}</p>
          }
          @for (one of asked(); track one.id) {
            <p>{{ one.text }}</p>
            <div class="ask-acts">
              @for (option of one.options; track option.answer) {
                <button
                  [dpButton]="option.isRecommended ? 'primary' : ''"
                  [attr.aria-label]="option.name"
                  (click)="answer(one.id, option.answer)"
                >
                  {{ option.text }}
                </button>
              } @empty {
                <button dpButton (click)="openQuestions.emit()">{{ 'ask.answer' | t }}</button>
              }
            </div>
          }
          @if (theirs(); as theirs) {
            @if (theirs.commands === 1) {
              <p>{{ 'where.yours.commands.one' | t }}</p>
            } @else if (theirs.commands > 1) {
              <p>{{ 'where.yours.commands' | t: { count: theirs.commands } }}</p>
            }
            @if (theirs.boxes === 1) {
              <p>{{ 'where.yours.boxes.one' | t }}</p>
            } @else if (theirs.boxes > 1) {
              <p>{{ 'where.yours.boxes' | t: { count: theirs.boxes } }}</p>
            }
            @if (theirs.isKit) {
              <p>{{ 'where.yours.kit' | t }}</p>
              <div class="ask-acts">
                <button dpButton="primary" (click)="openKit.emit()">{{ 'identity.kit.open' | t }}</button>
              </div>
            }
            @if (theirs.choices === 1) {
              <p>{{ 'where.yours.choices.one' | t }}</p>
            } @else if (theirs.choices > 1) {
              <p>{{ 'where.yours.choices' | t: { count: theirs.choices } }}</p>
            }
            @if (theirs.choices > 0) {
              <div class="ask-acts">
                <button dpButton="primary" (click)="openChoice.emit()">{{ 'choose.open' | t }}</button>
              </div>
            }
            @if (theirs.images !== undefined) {
              <p>{{ imagesToSee(theirs.images, translator) }}</p>
              <div class="ask-acts">
                <button dpButton="primary" (click)="openScreens.emit()">{{ 'screens.open' | t }}</button>
              </div>
            }
            @if (theirs.records > 0) {
              <p>{{ (theirs.records === 1 ? 'where.yours.records.one' : 'where.yours.records') | t: { count: theirs.records } }}</p>
              <div class="ask-acts">
                <button dpButton="primary" (click)="openRecords.emit()">{{ 'records.open' | t }}</button>
              </div>
            }
            @if (theirs.changes > 0) {
              <p>{{ (theirs.changes === 1 ? 'where.yours.changes.one' : 'where.yours.changes') | t: { count: theirs.changes } }}</p>
              <div class="ask-acts">
                <button dpButton="primary" (click)="openRecords.emit()">{{ 'records.open' | t }}</button>
              </div>
            }
            @if (theirs.delivery; as what) {
              <p>{{ (what === 'sign' ? 'where.yours.delivery.sign' : 'where.yours.delivery.make') | t }}</p>
              <div class="ask-acts">
                <button dpButton="primary" (click)="openDelivery.emit()">{{ 'delivery.open' | t }}</button>
              </div>
            }
            @if (theirs.small; as title) {
              <p>{{ 'where.yours.small' | t: { title: drawn(title) } }}</p>
              <div class="ask-acts">
                <button dpButton="primary" (click)="openSmall.emit()">{{ 'small.open' | t }}</button>
              </div>
            }
            @if (theirs.isToStart) {
              <p>{{ 'where.yours.batch' | t }}</p>
              <div class="ask-acts">
                <button dpButton="primary" (click)="openRecords.emit()">{{ 'records.choose' | t }}</button>
              </div>
            }
            @if (theirs.rules > 0) {
              <p>{{ (theirs.rules === 1 ? 'where.yours.rules.one' : 'where.yours.rules') | t: { count: theirs.rules } }}</p>
              <div class="ask-acts">
                <button dpButton="primary" (click)="openRule.emit()">{{ 'remember.open' | t }}</button>
              </div>
            }
            @if (theirs.isToSign) {
              <p>{{ 'where.yours.sign' | t }}</p>
              @if (requests.asked().stageToSign; as ready) {
                <div class="ask-acts">
                  <button dpButton="primary" [disabled]="requests.isSigning()" (click)="requests.sign(path())">
                    {{ ready.stage < 7 ? ('stage.sign' | t: { n: ready.stage + 1 }) : ('stage.sign.last' | t) }}
                  </button>
                </div>
              }
            }
            @if (theirs.boxes > 0 || theirs.isToSign) {
              <div class="ask-acts">
                <button dpButton (click)="openStages.emit()">{{ 'where.yours.stages' | t }}</button>
              </div>
            }
          }
        </section>
        @for (heading of headings; track heading[0]) {
          @if (lines[heading[0]].length > 0) {
            <section>
              <h3 class="overline">{{ heading[1] | t }}</h3>
              @for (line of lines[heading[0]]; track $index) {
                <p>{{ line }}</p>
              }
            </section>
          }
        }
      }
    </dp-card>
  `,
})
export class WherePanel {
  readonly path = input.required<string>();
  readonly openQuestions = output<void>();
  readonly openStages = output<void>();
  readonly openKit = output<void>();
  readonly openChoice = output<void>();
  readonly openRecords = output<void>();
  readonly openScreens = output<void>();
  readonly openDelivery = output<void>();
  readonly openRule = output<void>();
  readonly openSmall = output<void>();
  protected readonly imagesToSee = imagesToSee;
  protected readonly headings = headings;
  protected readonly drawn = drawn;
  protected readonly badges: Record<Where['status'], PlainKey> = {
    working: 'where.working',
    waiting: 'where.waiting',
    blocked: 'where.blocked',
    done: 'where.over',
  };
  protected readonly where = signal<Where | undefined>(undefined);
  protected readonly failed = signal(false);
  private readonly now = signal(Date.now());
  protected readonly translator = inject(Translator);
  protected readonly requests = inject(Requests);
  private reads = 0;

  protected readonly lines = computed(() => {
    const where = this.where();
    return where && linesOf(where, this.now(), this.translator);
  });
  protected readonly asked = computed(() =>
    this.requests.asked().waiting.map((one) => ({ id: one.id, ...this.askedOf(one) })),
  );
  protected readonly theirs = computed(() => {
    const where = this.where();
    if (!where) return undefined;
    const commands = new Set(
      where.pending.flatMap((one) => ('agreement' in one ? [JSON.stringify(one.agreement.command)] : [])),
    ).size;
    const boxes = where.pending.filter((one) => 'signature' in one).length;
    const [choices = 0] = where.pending.flatMap((one) => ('mockups' in one ? [one.mockups.elements] : []));
    const isKit = where.pending.some((one) => 'kit' in one);
    const [records = 0] = where.pending.flatMap((one) =>
      'records' in one && !one.records.early ? [one.records.count] : [],
    );
    const changes = where.pending.filter((one) => 'change' in one).length;
    const [images] = where.pending.flatMap((one) => ('screens' in one ? [one.screens.images] : []));
    const isToStart = this.requests.asked().isToStart === true;
    const [delivery] = where.pending.flatMap((one) =>
      'delivery' in one ? [one.delivery.isMade ? ('sign' as const) : ('make' as const)] : [],
    );
    const { isToSign } = where;
    const small = this.requests.asked().toStart?.title;
    const rules = where.pending.filter((one) => 'rule' in one).length;
    return {
      commands,
      boxes,
      choices,
      records,
      changes,
      images,
      delivery,
      isToSign,
      isKit,
      isToStart,
      small,
      rules,
    };
  });
  protected readonly isFree = computed(() => {
    const theirs = this.theirs();
    const isAsked =
      theirs &&
      (theirs.commands + theirs.boxes + theirs.choices + theirs.records + theirs.changes + theirs.rules > 0 ||
        theirs.images !== undefined ||
        theirs.delivery !== undefined ||
        theirs.isToSign ||
        theirs.isToStart ||
        theirs.small !== undefined ||
        theirs.isKit);
    return this.asked().length === 0 && !isAsked;
  });

  constructor() {
    const bridge = inject(BRIDGE);
    const workbench = inject(Workbench);
    let shown = '';
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      // What is on screen is of another project.
      if (path !== shown) this.where.set(undefined);
      shown = path;
      const read = ++this.reads;
      bridge
        .where(path)
        .then(
          (where) => ({ where, failed: false }),
          () => ({ where: undefined, failed: true }),
        )
        .then(({ where, failed }) => {
          if (read !== this.reads) return;
          this.now.set(Date.now());
          this.where.set(where);
          this.failed.set(failed);
        });
    });
  }

  private askedOf(one: Request) {
    if ('waiver' in one) {
      const { waiver } = one;
      const what = 'box' in waiver ? this.translator.own(waiver.box.label) : waiver.file;
      return { text: this.translator.text('where.yours.waiver', { what: drawn(what) }), options: [] };
    }
    const { text, options, recommended } = one.question;
    const shown = (option: string) => optionText(one.question, option, this.translator);
    const said = this.translator.text('where.yours.recommended', {
      question: drawn(text),
      option: shown(recommended),
    });
    const buttons = isClosed(one.question) ? options : [];
    return {
      text: said,
      options: buttons.map((answer) => ({
        answer,
        text: shown(answer),
        name: `${shown(answer)} · ${drawn(text)}`,
        isRecommended: answer === recommended,
      })),
    };
  }

  protected answer(id: string, answer: string): void {
    void this.requests.rule(this.path(), [{ id, answer }]);
  }
}
