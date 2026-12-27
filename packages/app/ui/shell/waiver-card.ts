import { Component, computed, inject, input } from '@angular/core';
import type { Request } from '../../electron/api';
import { Box } from '../kit/box';
import { Button } from '../kit/button';
import { Writing } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { summaryOf } from '../text/proofs';
import { T, Translator } from '../text/translator';
import { isTrustMe } from '../text/trust';
import { drawn } from '../text/written';
import { ProofSheet } from './proof-sheet';
import { Requests } from './requests';

type Asked = Extract<Request, { waiver: unknown }>;

/** A box, or a file, that the agent asks to let go: what failed, why it asks, and the word of the person. */
@Component({
  selector: 'dp-waiver-card',
  imports: [Box, Button, Card, ProofSheet, T, Writing],
  template: `
    <dp-card>
      <h3>{{ title() | t }}</h3>
      @if (box(); as box) {
        <dp-box [state]="box.state" [title]="box.title" [proof]="box.text" />
        <dp-proof-sheet [path]="path()" [place]="request().waiver.place" [box]="box.seen" />
      } @else {
        <p><code>{{ file() }}</code></p>
        @if (files().length > 0) {
          <p class="hint">{{ 'waiver.files' | t: { count: files().length } }}</p>
          <ul class="waived-files">
            @for (one of files(); track one) {
              <li><code>{{ one }}</code></li>
            }
          </ul>
        }
      }
      @if (places(); as places) {
        <p class="hint">{{ 'waiver.secret' | t: { places } }}</p>
      }
      <p class="said"><strong>{{ 'waiver.why' | t }}</strong> {{ drawn(request().waiver.why) }}</p>
      <dp-writing
        [label]="'waiver.reason' | t"
        [value]="reason()"
        (valueChange)="requests.write(request().id, { own: $event })"
      />
      @if (isTrustMe(reason())) {
        <p class="said" role="status">{{ 'waiver.dummies' | t }}</p>
      }
      <p class="hint">{{ 'waiver.hint' | t }}</p>
      <div class="ask-acts">
        <button dpButton="primary" [disabled]="!reason().trim()" (click)="decide(reason())">
          {{ 'waiver.give' | t }}
        </button>
        <button dpButton (click)="decide()">{{ 'waiver.keep' | t }}</button>
      </div>
    </dp-card>
  `,
})
export class WaiverCard {
  readonly path = input.required<string>();
  readonly request = input.required<Asked>();
  protected readonly requests = inject(Requests);
  /** The words of the agent to begin with: the person keeps them, or writes theirs. */
  protected readonly reason = computed(
    () => this.requests.begunFor(this.request().id)?.own ?? this.request().waiver.why,
  );
  protected readonly drawn = drawn;
  protected readonly isTrustMe = isTrustMe;
  /** Where something looks like a key: the person reads it there. What is there is not shown. */
  protected readonly places = computed(() => {
    const { waiver } = this.request();
    return 'file' in waiver && waiver.secret ? drawn(waiver.secret.join(', ')) : '';
  });
  protected readonly title = computed((): PlainKey => {
    if (this.box()) return 'waiver.title.box';
    return this.places() ? 'waiver.title.secret' : 'waiver.title.file';
  });
  private readonly translator = inject(Translator);
  protected readonly box = computed(() => {
    const { waiver } = this.request();
    if (!('box' in waiver)) return undefined;
    const seen = waiver.box;
    const title = this.translator.own(seen.label);
    return { seen, title, ...summaryOf(seen, Date.now(), this.translator) };
  });
  protected readonly file = computed(() => {
    const { waiver } = this.request();
    return 'file' in waiver ? drawn(waiver.file) : '';
  });
  /** What their word is for, when the agent named a folder. */
  protected readonly files = computed(() => {
    const { waiver } = this.request();
    if (!('file' in waiver) || (waiver.files.length === 1 && waiver.files[0] === waiver.file)) return [];
    return waiver.files.map(drawn);
  });

  protected decide(reason?: string): void {
    // What they had in front of them: another proof since then is another decision.
    const seen = this.box()?.seen.last?.at ?? '';
    void this.requests.answerWaiver(this.path(), this.request().id, seen, reason);
  }
}
