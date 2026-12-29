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
import type { Kit, KitFile, Outcome } from '../../electron/api';
import { Button } from '../kit/button';
import { Field, Writing } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import { linesOfChange } from '../text/diff';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

const states: Record<KitFile['state'], PlainKey> = {
  new: 'kit.file.new',
  changed: 'kit.file.changed',
  same: 'kit.file.same',
  taken: 'kit.file.taken',
};

/** What the person reads of a file. In other words, it is another one, and what they ticked was not for it. */
const markOf = ({ path, text, before }: KitFile): string => JSON.stringify([path, text, before]);

/** A file of the agent that programs read by themselves, like the ones of git: the person ticks it when they have read it. */
const isHidden = ({ from, path }: KitFile): boolean => from === 'agent' && /(^|\/)\./.test(path);

/** The files the project would start with. The person reads each one, and approves the ones they tick. */
@Component({
  selector: 'dp-kit-page',
  imports: [Button, Card, Field, T, Writing],
  host: { class: 'starter' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'kit.title' | t }}</h2>
    @if (failed()) {
      <p class="failed" role="alert">{{ 'kit.failed' | t }}</p>
    }
    @if (kit(); as kit) {
      <div class="starter-files">
        <dp-card class="starter-list">
          <span class="overline" aria-hidden="true">{{ 'kit.title' | t }}</span>
          <ul>
            @for (file of kit.files; track file.path) {
              <li class="starter-row" [class.starter-row-on]="file.path === shown()?.path">
                <input
                  type="checkbox"
                  [attr.aria-label]="'kit.tick' | t: { path: drawn(file.path) }"
                  [checked]="isTicked(file)"
                  [disabled]="file.state === 'taken'"
                  (change)="tick(file, box.checked)"
                  #box
                />
                <button
                  type="button"
                  [attr.aria-current]="file.path === shown()?.path"
                  (click)="picked.set(file.path)"
                >
                  <code>{{ drawn(file.path) }}</code>
                  @if (file.state !== 'new') {
                    <span class="hint">{{ states[file.state] | t }}</span>
                  }
                  @if (isHidden(file)) {
                    <span class="hint">{{ 'kit.file.hidden' | t }}</span>
                  }
                </button>
              </li>
            }
          </ul>
        </dp-card>
        @if (shown(); as file) {
          <div class="starter-text" role="region" tabindex="0" [attr.aria-label]="drawn(file.path)">
            <p class="starter-name">
              {{ drawn(file.path) }} · {{ states[file.state] | t }}
              @if (file.from === 'git') {
                · {{ 'kit.file.git' | t }}
              }
              @if (file.from === 'agent') {
                · {{ 'kit.file.agent' | t }}
              }
              @if (file.takenFrom; as from) {
                · {{ 'kit.file.after' | t: { files: names(from) } }}
              }
            </p>
            @for (line of lines(); track $index) {
              @if (line.kind === 'skipped') {
                <p class="starter-name">{{ 'kit.skipped' | t: { count: line.count } }}</p>
              } @else {
                <p [class]="'line-' + line.kind">{{ signs[line.kind] }} {{ drawn(line.text) }}</p>
              }
            }
          </div>
        }
      </div>
      <dp-card class="starter-end">
        @if (needsHolder()) {
          <div class="starter-ask">
            <dp-field [label]="'kit.holder' | t" [value]="holder()" (valueChange)="holder.set($event)" />
            <p class="hint">{{ 'kit.holder.hint' | t }}</p>
          </div>
        }
        @if (kit.license === 'own') {
          <div class="starter-ask">
            @if (kit.needs) {
              <p>{{ 'kit.own' | t }}</p>
            }
            <button dpButton (click)="choose()">{{ 'kit.own.choose' | t }}</button>
          </div>
        }
        <div class="starter-commit">
          <dp-field
            [label]="(kit.isFirst ? 'kit.message.first' : 'kit.message') | t"
            [value]="message()"
            (valueChange)="own.set($event)"
          />
          <button dpButton [disabled]="!!obstacle()" (click)="approve()">{{ 'kit.approve' | t }}</button>
          <button dpButton="primary" [disabled]="!!obstacle() || !!noCommit()" (click)="approveAndCommit()">
            {{ 'kit.approve.commit' | t }}
          </button>
        </div>
        @if (obstacle() ?? noCommit(); as why) {
          <p class="hint">{{ why | t }}</p>
        }
        @if (refusal(); as refusal) {
          <p class="failed" role="alert">{{ refusal | t }}</p>
        }
        @if (said(); as said) {
          <p role="status">{{ said | t }}</p>
        }
        @if (kit.beside.length > 0) {
          <details class="hint">
            <summary>{{ 'kit.beside' | t: { count: kit.beside.length } }}</summary>
            <ul>
              @for (path of kit.beside; track path) {
                <li><code>{{ drawn(path) }}</code></li>
              }
            </ul>
          </details>
        }
      </dp-card>
      <dp-card class="starter-end">
        <dp-writing [label]="'kit.ask' | t" [(value)]="wish" />
        <div class="ask-acts">
          <button dpButton [disabled]="!wish().trim()" (click)="ask()">{{ 'kit.ask.send' | t }}</button>
          <button dpButton (click)="back.emit()">{{ 'ask.back' | t }}</button>
        </div>
        @if (asked(); as asked) {
          <p role="status">{{ asked | t }}</p>
        }
      </dp-card>
    } @else {
      <div class="ask-acts">
        <button dpButton (click)="back.emit()">{{ 'ask.back' | t }}</button>
      </div>
    }
  `,
})
export class KitPage {
  readonly path = input.required<string>();
  /** The person goes back to the agent, or has nothing left to do here. */
  readonly back = output<void>();
  protected readonly kit = signal<Kit | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly picked = signal<string | undefined>(undefined);
  protected readonly holder = signal('');
  /** The message of the person, once they have touched the one that is proposed. */
  protected readonly own = signal<string | undefined>(undefined);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly said = signal<PlainKey | undefined>(undefined);
  protected readonly wish = signal('');
  protected readonly asked = signal<PlainKey | undefined>(undefined);
  protected readonly states = states;
  protected readonly signs = { same: ' ', added: '+', removed: '-' };
  protected readonly drawn = drawn;
  protected readonly names = (files: string[]) => files.map(drawn).join(', ');
  protected readonly isHidden = isHidden;
  private readonly ticks = signal<Readonly<Record<string, boolean>>>({});
  /** The files they do not want, by their paths. */
  private readonly left = signal<readonly string[]>([]);
  private readonly bridge = inject(BRIDGE);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private reads = 0;

  protected readonly shown = computed(() => {
    const files = this.kit()?.files ?? [];
    return files.find(({ path }) => path === this.picked()) ?? files[0];
  });
  protected readonly lines = computed(() => {
    const file = this.shown();
    if (!file) return [];
    // What is there is as it would be: it is read whole.
    if (file.state === 'same') return file.text.split('\n').map((text) => ({ kind: 'same' as const, text }));
    return linesOfChange(file.before, file.text);
  });
  protected readonly message = computed(() => this.own() ?? this.kit()?.message ?? '');
  protected readonly needsHolder = computed(() => this.kit()?.needs === 'holder' || this.holder() !== '');
  protected readonly ticked = computed(() => (this.kit()?.files ?? []).filter((file) => this.isTicked(file)));
  private readonly hasLicense = computed(() => this.ticked().some(({ from }) => from === 'license'));
  /** Why nothing can be approved now. */
  protected readonly obstacle = computed((): PlainKey | undefined => {
    if (this.ticked().length === 0) return 'kit.none';
    const needs = this.hasLicense() && this.kit()?.needs;
    return needs ? (needs === 'holder' ? 'kit.needs.holder' : 'kit.needs.text') : undefined;
  });
  /** Why what is approved cannot be committed now. */
  protected readonly noCommit = computed((): PlainKey | undefined => {
    const kit = this.kit();
    if (kit?.repository === 'none') return 'kit.no-repository';
    if (kit?.isFirst && !this.hasLicense()) return 'refused.closed';
    return this.message().trim() ? undefined : 'kit.no-message';
  });

  constructor() {
    const workbench = inject(Workbench);
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const [path, holder] = [this.path(), this.holder()];
      workbench.changesOf(path);
      untracked(() => void this.read(path, holder));
    });
  }

  private async read(path: string, holder: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.kit(path, holder).then(
      (kit) => ({ kit, failed: false }),
      () => ({ kit: this.kit(), failed: true }),
    );
    if (read !== this.reads) return;
    // There was one, and there is none any more: the project has left the kickoff, and nothing failed.
    if (!found.failed && !found.kit && this.kit()) {
      this.back.emit();
      return;
    }
    this.kit.set(found.kit);
    this.failed.set(found.failed || !found.kit);
  }

  /** Each file, unless it is for them to tick. The one they left out stays out, in other words too. */
  protected isTicked(file: KitFile): boolean {
    if (file.state === 'taken') return false;
    const isUsual = file.state !== 'changed' && !isHidden(file) && !this.left().includes(file.path);
    return this.ticks()[markOf(file)] ?? isUsual;
  }

  protected tick(file: KitFile, isTicked: boolean): void {
    this.left.update((left) => [
      ...left.filter((path) => path !== file.path),
      ...(isTicked ? [] : [file.path]),
    ]);
    this.ticks.update((ticks) => ({ ...ticks, [markOf(file)]: isTicked }));
    this.picked.set(file.path);
  }

  protected async approve(): Promise<boolean> {
    const kit = this.kit();
    if (!kit) return false;
    const holder = this.holder();
    const files = this.ticked().map(({ path }) => path);
    const isApproved = await this.act((path) =>
      this.bridge.approveKit(path, { print: kit.print, files, ...(holder ? { holder } : {}) }),
    );
    if (isApproved) this.said.set('kit.approved');
    return isApproved;
  }

  protected async approveAndCommit(): Promise<void> {
    const message = this.message();
    if (!(await this.approve())) return;
    if (await this.act((path) => this.bridge.commitKit(path, message))) this.back.emit();
  }

  protected choose(): void {
    void this.act(this.bridge.chooseLicense);
  }

  protected async ask(): Promise<void> {
    const isSent = await this.bridge.askAboutKit(this.path(), this.wish()).catch(() => false);
    this.asked.set(isSent ? 'kit.asked' : 'quick.missed');
    if (isSent) this.wish.set('');
  }

  /** Says whether it was done. What was refused is said, and nothing else changes. */
  private async act(act: (path: string) => Promise<Outcome | undefined>): Promise<boolean> {
    const path = this.path();
    this.said.set(undefined);
    const why = await act(path).then(
      (outcome) => outcome && refusalOf(outcome),
      (): PlainKey => 'ask.broken',
    );
    if (path !== this.path()) return false;
    this.refusal.set(why);
    await this.read(path, this.holder());
    return why === undefined;
  }
}
