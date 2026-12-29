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
  untracked,
  viewChild,
} from '@angular/core';
import type { DefectSeen, DefectSent, Outcome } from '../../electron/api';
import { Button } from '../kit/button';
import { Icon } from '../kit/icon';
import { Field, Writing } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

type Report = NonNullable<DefectSeen['report']>;
type Text = 'title' | 'happened' | 'expected' | 'steps';
const long: { name: Exclude<Text, 'title'>; label: PlainKey }[] = [
  { name: 'happened', label: 'defect.happened' },
  { name: 'expected', label: 'defect.expected' },
  { name: 'steps', label: 'defect.steps' },
];
const refusals: Record<DefectSent, PlainKey | undefined> = {
  opened: undefined,
  copied: undefined,
  secret: 'refused.secret',
  damaged: 'defect.empty',
};

/** What the agent says of a defect of the app. The person reads all of it, and it goes nowhere without them. */
@Component({
  selector: 'dp-defect-page',
  imports: [Button, Card, Field, Icon, T, Writing],
  host: { class: 'remembering' },
  template: `
    <dp-card class="remembering-card">
      <h2 class="remembering-title" tabindex="-1" #heading>
        <dp-icon name="message" />
        {{ (correction() ? 'defect.correction' : 'defect.title') | t }}
      </h2>
      @if (sent(); as sent) {
        <p role="status">{{ (sent === 'copied' ? 'defect.copied' : 'defect.opened') | t }}</p>
        <div class="remembering-acts">
          <button dpButton="primary" (click)="over.emit()">{{ 'sign.back' | t }}</button>
        </div>
      } @else if (correction(); as one) {
        <p class="hint">{{ 'defect.correction.hint' | t }}</p>
        <p><strong>{{ drawn(one.title) }}</strong></p>
        <blockquote class="remembering-words">{{ drawn(one.about) }}</blockquote>
        <h3 class="overline">{{ 'defect.proof' | t }}</h3>
        <blockquote class="remembering-words">{{ drawn(one.proof) }}</blockquote>
        <p class="remembering-file">
          <dp-icon name="file" />
          <span>{{ drawn(one.folder) }} · {{ drawn(one.branch) }}</span>
        </p>
        <div class="remembering-acts">
          <button dpButton (click)="over.emit()">{{ 'remember.later' | t }}</button>
          <button dpButton [disabled]="isActing()" (click)="answer(false)">{{ 'defect.correction.leave' | t }}</button>
          <button dpButton="primary" [disabled]="isActing()" (click)="answer(true)">
            {{ 'defect.correction.open' | t }}
          </button>
        </div>
      } @else if (report(); as one) {
        <p class="hint">{{ 'defect.hint' | t }}</p>
        @if (one.isSecurity) {
          <p><strong>{{ 'defect.security' | t }}</strong></p>
        }
        <dp-field [label]="'defect.what' | t" [value]="textOf('title')" (valueChange)="write('title', $event)" />
        @for (part of long; track part.name) {
          <dp-writing
            [label]="part.label | t"
            [value]="textOf(part.name)"
            (valueChange)="write(part.name, $event)"
          />
        }
        <p class="hint">
          {{ 'defect.with' | t: { version: seen()?.versions?.version ?? '', system: seen()?.versions?.system ?? '', agent: drawn(seen()?.versions?.agent ?? '') } }}
          @if (one.stage) {
            · {{ drawn(one.stage) }}
          }
        </p>
        <p class="hint">
          {{ one.hidden > 0 ? ('defect.hidden' | t: { count: one.hidden }) : ('defect.clean' | t) }}
        </p>
        <div class="remembering-acts">
          <button dpButton (click)="over.emit()">{{ 'remember.later' | t }}</button>
          <button dpButton [disabled]="isActing()" (click)="leave()">{{ 'defect.leave' | t }}</button>
          <button dpButton [disabled]="isActing()" (click)="correct()">{{ 'defect.correct' | t }}</button>
          <button dpButton="primary" [disabled]="isActing()" (click)="send(one)">{{ 'defect.send' | t }}</button>
        </div>
        <p class="hint">{{ 'defect.correct.hint' | t }}</p>
      } @else if (isRead()) {
        <p>{{ 'defect.none' | t }}</p>
        <div class="remembering-acts">
          <button dpButton (click)="over.emit()">{{ 'sign.back' | t }}</button>
        </div>
      }
      @if (refusal(); as refusal) {
        <p class="failed" role="alert">{{ refusal | t }}</p>
      }
    </dp-card>
  `,
})
export class DefectPage {
  readonly path = input.required<string>();
  /** Back to where they were. */
  readonly over = output<void>();
  protected readonly drawn = drawn;
  protected readonly long = long;
  protected readonly seen = signal<DefectSeen | undefined>(undefined);
  protected readonly isRead = signal(false);
  protected readonly isActing = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly sent = signal<DefectSent | undefined>(undefined);
  protected readonly report = computed(() => this.seen()?.report);
  protected readonly correction = computed(() => this.seen()?.correction);
  /** What they changed in it, as long as it is the same report. */
  private readonly own = signal<{ at: string } & Partial<Record<Text, string>>>({ at: '' });
  private readonly bridge = inject(BRIDGE);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private reads = 0;

  constructor() {
    const workbench = inject(Workbench);
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      untracked(() => void this.read(path));
    });
  }

  protected textOf(name: Text): string {
    const report = this.report();
    const own = this.own();
    return (own.at === report?.at ? own[name] : undefined) ?? report?.[name] ?? '';
  }

  protected write(name: Text, text: string): void {
    const at = this.report()?.at ?? '';
    this.own.update((own) => ({ ...(own.at === at ? own : {}), at, [name]: text }));
  }

  protected send({ area, stage, isSecurity }: Report): Promise<void> {
    const [title, happened] = [this.textOf('title'), this.textOf('happened')];
    const [expected, steps] = [this.textOf('expected'), this.textOf('steps')];
    const report = { title, happened, expected, steps, area };
    const more = { ...(stage ? { stage } : {}), ...(isSecurity ? { isSecurity } : {}) };
    return this.act(async (path) => {
      const sent = await this.bridge.sendDefect(path, { ...report, ...more });
      if (sent === 'opened' || sent === 'copied') this.sent.set(sent);
      return refusals[sent];
    });
  }

  protected leave(): Promise<void> {
    return this.act(async (path) => this.closed(await this.bridge.leaveDefect(path)));
  }

  protected correct(): Promise<void> {
    return this.act(async (path) => {
      const outcome = await this.bridge.correctDefect(path);
      if (outcome === undefined) return undefined;
      return outcome === 'outside' ? 'defect.outside' : this.closed(outcome);
    });
  }

  protected answer(isToOpen: boolean): Promise<void> {
    return this.act(async (path) => this.closed(await this.bridge.answerCorrection(path, isToOpen)));
  }

  private closed(outcome: Outcome): PlainKey | undefined {
    if (outcome === 'kept') this.over.emit();
    return refusalOf(outcome);
  }

  private async act(act: (path: string) => Promise<PlainKey | undefined>): Promise<void> {
    this.isActing.set(true);
    this.refusal.set(undefined);
    this.refusal.set(await act(this.path()).catch((): PlainKey => 'ask.broken'));
    this.isActing.set(false);
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const seen = await this.bridge.defect(path).catch(() => undefined);
    if (read !== this.reads) return;
    this.seen.set(seen);
    this.isRead.set(true);
  }
}
