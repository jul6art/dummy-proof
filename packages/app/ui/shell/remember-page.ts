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
import type { Keeping, RuleSeen } from '../../electron/api';
import { Button } from '../kit/button';
import { Icon } from '../kit/icon';
import { Choices, Toggle, Writing } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import { linesOfChange, signs } from '../text/diff';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { commandLine, drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { Requests, refusalOf } from './requests';
import { Workbench } from './workbench';

/** What the person wants kept becomes a rule. They say it, then they read where the agent would have it written. */
@Component({
  selector: 'dp-remember-page',
  imports: [Button, Card, Choices, Icon, T, Toggle, Writing],
  host: { class: 'remembering' },
  template: `
    <dp-card class="remembering-card">
      <h2 class="remembering-title" tabindex="-1" #heading>
        <dp-icon name="pin" />
        {{ (rule() ? 'remember.read' : 'remember.title') | t }}
      </h2>
      @if (written(); as at) {
        <p role="status">{{ 'remember.written' | t: { file: drawn(at.file), line: at.line } }}</p>
        <div class="remembering-acts">
          <button dpButton="primary" (click)="over.emit()">{{ 'sign.back' | t }}</button>
        </div>
      } @else if (keeping(); as keeping) {
        @if (keeping.rule; as rule) {
          <p class="hint">{{ 'remember.said' | t }}</p>
          <blockquote class="remembering-words">{{ drawn(rule.text) }}</blockquote>
          <div class="starter-text remembering-text" role="region" tabindex="0" [attr.aria-label]="drawn(rule.file)">
            <p class="starter-name">
              {{ 'remember.where' | t: { file: drawn(rule.file), line: rule.line } }}
            </p>
            @for (line of lines(); track $index) {
              @if (line.kind === 'skipped') {
                <p class="starter-name">{{ 'kit.skipped' | t: { count: line.count } }}</p>
              } @else {
                <p [class]="'line-' + line.kind">{{ signs[line.kind] }} {{ drawn(line.text) }}</p>
              }
            }
          </div>
          @if (rule.box; as box) {
            <dp-toggle [label]="'remember.box' | t" [hint]="drawn(labelOf(box.label))" [(on)]="hasBox" />
            <p class="remembering-proof">
              @if (box.expects.type === 'command') {
                {{ 'remember.box.command' | t: { prints: drawn(box.expects.prints ?? '') } }}
                <code>{{ commandLine(box.expects.command) }}</code>
              } @else if (box.expects.type === 'file') {
                {{ 'remember.box.file' | t: { words: drawn(box.expects.contains ?? '') } }}
                <code>{{ drawn(box.expects.path) }}</code>
              }
            </p>
          } @else {
            <p class="hint">{{ 'remember.box.none' | t }}</p>
          }
          <div class="remembering-acts">
            <button dpButton (click)="over.emit()">{{ 'remember.later' | t }}</button>
            <button dpButton [disabled]="isSending()" (click)="answer(rule, false)">{{ 'remember.leave' | t }}</button>
            <button dpButton="primary" [disabled]="isSending()" (click)="answer(rule, true)">
              {{ 'remember.keep' | t }}
            </button>
          </div>
        } @else if (keeping.isLost) {
          <p>{{ (keeping.isStrange ? 'remember.strange' : 'remember.lost') | t }}</p>
          <div class="remembering-acts">
            <button dpButton (click)="over.emit()">{{ 'sign.back' | t }}</button>
            <button dpButton="primary" (click)="choose()">{{ 'remember.choose' | t }}</button>
          </div>
        } @else {
          <dp-writing [label]="'remember.what' | t" [value]="words()" (valueChange)="write({ remark: $event })" />
          <dp-choices [label]="'remember.for' | t" [options]="options()" [value]="scope()" (valueChange)="scope.set($event)" />
          <p class="remembering-file">
            <dp-icon name="file" />
            <span>{{ 'remember.file' | t: { file: scope() === 'project' ? keeping.project : drawn(keeping.own ?? '') } }}</span>
            <button dpButton (click)="choose()">
              {{ (keeping.own ? 'remember.choose.other' : 'remember.choose') | t }}
            </button>
          </p>
          @if (keeping.isStrange) {
            <p class="hint">{{ 'remember.strange' | t }}</p>
          }
          <dp-toggle [label]="'remember.box' | t" [hint]="'remember.box.hint' | t" [(on)]="wantsBox" />
          <p class="hint">{{ 'remember.then' | t }}</p>
          <div class="remembering-acts">
            <button dpButton (click)="over.emit()">{{ 'remember.cancel' | t }}</button>
            <button dpButton="primary" [disabled]="!words().trim() || isSending()" (click)="send()">
              {{ 'remember.send' | t }}
            </button>
          </div>
        }
      } @else if (isFailed()) {
        <p class="failed" role="alert">{{ 'ask.broken' | t }}</p>
      }
      @if (refusal(); as refusal) {
        <p class="failed" role="alert">{{ refusal | t }}</p>
      }
    </dp-card>
  `,
})
export class RememberPage {
  readonly path = input.required<string>();
  /** Back to where they were. */
  readonly over = output<void>();
  protected readonly drawn = drawn;
  protected readonly commandLine = commandLine;
  protected readonly signs = signs;
  protected readonly keeping = signal<Keeping | undefined>(undefined);
  protected readonly isFailed = signal(false);
  protected readonly isSending = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly written = signal<{ file: string; line: number } | undefined>(undefined);
  protected readonly scope = signal('project');
  protected readonly wantsBox = signal(true);
  protected readonly hasBox = signal(true);
  protected readonly rule = computed(() => (this.written() ? undefined : this.keeping()?.rule));
  protected readonly lines = computed(() => {
    const rule = this.rule();
    return rule ? linesOfChange(rule.before ?? '', rule.after) : [];
  });
  protected readonly options = computed(() => [
    { value: 'project', label: this.translator.text('remember.for.project') },
    {
      value: 'all',
      label: this.translator.text('remember.for.all'),
      ...(this.keeping()?.own
        ? {}
        : { isDisabled: true, about: this.translator.text('remember.for.all.not-yet') }),
    },
  ]);
  /** What they have begun to write is kept when they look elsewhere. */
  protected readonly words = computed(() => this.requests.pickedFor(this.path(), 'remember').remark ?? '');
  private readonly bridge = inject(BRIDGE);
  private readonly requests = inject(Requests);
  private readonly translator = inject(Translator);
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

  protected labelOf(label: NonNullable<RuleSeen['box']>['label']): string {
    return this.translator.own(label);
  }

  protected write(change: { remark: string }): void {
    this.requests.pick(this.path(), 'remember', change);
  }

  protected async choose(): Promise<void> {
    this.refusal.set(undefined);
    const outcome = await this.bridge.chooseRules().catch(() => 'broken' as const);
    if (outcome === undefined) return;
    this.refusal.set(
      outcome === 'broken'
        ? 'ask.broken'
        : outcome === 'kept'
          ? undefined
          : outcome === 'outside'
            ? 'remember.of-a-program'
            : 'remember.not-a-document',
    );
    await this.read(this.path());
    if (outcome === 'kept' && !this.keeping()?.isLost && !this.rule()) this.scope.set('all');
  }

  protected async send(): Promise<void> {
    const path = this.path();
    const scope = this.scope() === 'all' ? 'all' : 'project';
    const remark = { text: this.words(), scope, wantsBox: this.wantsBox() } as const;
    const outcome = await this.act(() => this.bridge.remember(path, remark));
    if (outcome !== 'kept' || path !== this.path()) return;
    this.requests.pick(path, 'remember');
    this.over.emit();
  }

  protected async answer({ print, box }: RuleSeen, isKept: boolean): Promise<void> {
    const path = this.path();
    let at: { file: string; line: number } | undefined;
    const hasBox = isKept && this.hasBox() && box !== undefined;
    const outcome = await this.act(async () => {
      const { outcome, file, line } = await this.bridge.answerRule(path, { print, isKept, hasBox });
      if (file !== undefined && line !== undefined) at = { file, line };
      return outcome;
    });
    if (path !== this.path()) return;
    if (outcome !== 'kept') return this.read(path);
    if (at) this.written.set(at);
    else this.over.emit();
  }

  private async act(act: () => ReturnType<typeof this.bridge.remember>) {
    this.isSending.set(true);
    this.refusal.set(undefined);
    const outcome = await act().catch(() => 'broken' as const);
    this.isSending.set(false);
    this.refusal.set(
      outcome === 'broken' ? 'ask.broken' : outcome === 'changed' ? 'remember.changed' : refusalOf(outcome),
    );
    return outcome;
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.keeping(path).catch(() => undefined);
    if (read !== this.reads) return;
    this.isFailed.set(!found);
    this.keeping.set(found);
  }
}
