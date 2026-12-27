import {
  afterNextRender,
  Component,
  type ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Other, Sent } from '../../electron/api';
import { Button } from '../kit/button';
import { Icon } from '../kit/icon';
import { Writing } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { Requests } from './requests';
import { Workbench } from './workbench';

/** The person writes to the agent of another project. Theirs proposes the text, they change it, and only they send it. */
@Component({
  selector: 'dp-message-page',
  imports: [Button, Card, Icon, T, Writing],
  host: { class: 'messaging' },
  template: `
    <dp-card class="messaging-card">
      <h2 class="messaging-title" tabindex="-1" #heading>
        <dp-icon name="message" />
        {{ 'message.title' | t: { name: drawn(to().name) } }}
      </h2>
      <dp-writing
        [label]="(isProposed() ? 'message.text.proposed' : 'message.text') | t"
        [value]="words()"
        (valueChange)="write($event)"
      />
      @if (proposal(); as proposal) {
        @if (!isProposed()) {
          <button dpButton (click)="take(proposal)">{{ 'message.take' | t }}</button>
        }
      } @else if (isAsked() !== undefined) {
        <p class="hint" role="status">{{ (isAsked() ? 'message.writing' : 'message.busy') | t }}</p>
      }
      <p class="hint">{{ 'message.hint' | t }}</p>
      @if (refusal(); as refusal) {
        <p class="failed" role="alert">{{ refusal }}</p>
      }
      <div class="messaging-acts">
        <button dpButton (click)="leave()">{{ 'remember.cancel' | t }}</button>
        <button dpButton="primary" icon="arrow-right" [disabled]="!words().trim() || isSending()" (click)="send()">
          {{ 'message.send' | t }}
        </button>
      </div>
    </dp-card>
  `,
})
export class MessagePage {
  readonly path = input.required<string>();
  readonly to = input.required<Other>();
  /** Back to where they were. */
  readonly over = output<void>();
  protected readonly drawn = drawn;
  protected readonly words = signal('');
  protected readonly proposal = signal<string | undefined>(undefined);
  /** What is there comes from the agent, whatever they changed of it. */
  protected readonly isProposed = signal(false);
  protected readonly isAsked = signal<boolean | undefined>(undefined);
  protected readonly isSending = signal(false);
  protected readonly refusal = signal<string | undefined>(undefined);
  private readonly bridge = inject(BRIDGE);
  private readonly requests = inject(Requests);
  private readonly translator = inject(Translator);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly draft = () => `message:${this.to().path}`;

  constructor() {
    const workbench = inject(Workbench);
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const [path, to] = [this.path(), this.to().path];
      // What they had begun to write to this one, when they looked elsewhere.
      untracked(() => this.words.set(this.requests.pickedFor(path, this.draft()).remark ?? ''));
      this.bridge
        .askForMessage(path, to)
        .catch(() => false)
        .then((isAsked) => this.isAsked.set(isAsked));
    });
    effect(() => {
      const [path, to] = [this.path(), this.to().path];
      workbench.changesOf(path);
      this.bridge
        .proposedMessage(path, to)
        .catch(() => undefined)
        .then((text) => {
          if (text === undefined || text === this.proposal()) return;
          this.proposal.set(text);
          // Never over what they are writing.
          this.isProposed.set(false);
          if (!this.words().trim()) this.take(text);
        });
    });
  }

  protected write(words: string): void {
    this.words.set(words);
    this.requests.pick(this.path(), this.draft(), { remark: words });
  }

  protected take(text: string): void {
    this.write(text);
    this.isProposed.set(true);
  }

  protected leave(): void {
    this.requests.pick(this.path(), this.draft());
    this.over.emit();
  }

  protected async send(): Promise<void> {
    this.isSending.set(true);
    this.refusal.set(undefined);
    const sent = await this.bridge
      .sendMessage(this.path(), this.to().path, this.words())
      .catch(() => 'broken' as const);
    this.isSending.set(false);
    if (sent === 'sent') this.leave();
    else this.refusal.set(this.whyNot(sent));
  }

  private whyNot(sent: Exclude<Sent, 'sent'> | 'broken'): string {
    if (sent === 'gone') return this.translator.text('message.gone', { name: drawn(this.to().name) });
    if (sent === 'broken') return this.translator.text('ask.broken');
    return this.translator.text(sent === 'secret' ? 'refused.secret' : 'message.too-long');
  }
}
