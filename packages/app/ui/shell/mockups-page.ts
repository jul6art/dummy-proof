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
import type { LogosBrought, Look, ToChoose } from '../../electron/api';
import { Button } from '../kit/button';
import { Writing } from '../kit/inputs';
import { Card, Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { Picture } from './picture';
import { BRIDGE } from './preferences';
import { Requests, refusalOf } from './requests';
import { Workbench } from './workbench';

type Element = ToChoose['elements'][number];

/** Why a file of theirs is left out. */
const whys = {
  'not-an-image': 'choose.bring.not-an-image',
  'too-heavy': 'choose.bring.too-heavy',
  runs: 'choose.bring.runs',
  secret: 'choose.bring.secret',
} as const satisfies Record<LogosBrought['refused'][number]['why'], string>;

const themes: Record<Look, PlainKey> = { light: 'choose.theme.light', dark: 'choose.theme.dark' };

/** What the agent proposes for each element. The person ticks the ones they keep, and dictates nothing. */
@Component({
  selector: 'dp-mockups-page',
  imports: [Button, Card, Chip, Picture, T, Writing],
  host: { class: 'choosing' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'choose.page' | t }}</h2>
    @if (seen(); as seen) {
      <!-- A tall one is gone through with the keyboard too. -->
      <dp-card
        class="choosing-view"
        role="region"
        tabindex="0"
        [attr.aria-label]="'choose.page' | t"
        [class.choosing-dark]="theme() === 'dark'"
      >
        @if (shown(); as one) {
          <dp-picture [address]="one.images[theme()]" [name]="drawn(one.title)" [width]="one.width" [height]="one.height" />
        } @else {
          <p>{{ 'choose.empty' | t }}</p>
        }
      </dp-card>
      <div class="choosing-side">
        <dp-card>
          <div class="choosing-head">
            <span class="overline">{{ 'choose.page' | t }}</span>
            <dp-chip role="status">{{ 'choose.count' | t: { done: done(), count: seen.elements.length } }}</dp-chip>
          </div>
          @if (seen.elements.length > 1) {
            <ul class="signing-list">
              @for (one of seen.elements; track one.id) {
                <li>
                  <button type="button" [attr.aria-current]="one.id === element()?.id" (click)="open(one.id)">
                    {{ drawn(one.name) }}
                    <span class="hint">
                      @if (one.kept.length > 0 && !one.isToChoose) {
                        {{ 'choose.kept' | t: { count: one.kept.length } }}
                      } @else if (one.isToChoose) {
                        {{ 'choose.waits' | t }}
                      } @else {
                        {{ 'choose.proposals' | t: { count: one.proposals.length } }}
                      }
                    </span>
                  </button>
                </li>
              }
            </ul>
          }
          @if (seen.themes.length > 1) {
            <div class="choosing-themes" role="group" [attr.aria-label]="'choose.theme' | t">
              @for (one of seen.themes; track one) {
                <button
                  dpButton
                  [class.button-on]="one === theme()"
                  [attr.aria-pressed]="one === theme()"
                  (click)="picked.set(one)"
                >
                  {{ themes[one] | t }}
                </button>
              }
            </div>
          }
        </dp-card>
        @if (element(); as element) {
          <dp-card>
            <h3>{{ drawn(element.name) }}</h3>
            <ul class="choosing-list">
              @for (one of element.proposals; track one.id) {
                <li>
                  <button
                    type="button"
                    class="choosing-small"
                    [class.choosing-dark]="theme() === 'dark'"
                    [attr.aria-current]="one.id === shown()?.id"
                    [attr.aria-label]="'choose.show' | t: { title: drawn(one.title) }"
                    (click)="looked.set(one.id)"
                  >
                    <dp-picture [address]="one.images[theme()]" name="" [width]="one.width" [height]="one.height" />
                  </button>
                  <label class="choosing-name">
                    <input
                      type="checkbox"
                      [attr.aria-label]="'choose.keep' | t: { title: drawn(one.title) }"
                      [attr.aria-description]="one.isThere ? ('choose.there' | t) : one.isTheirs ? ('choose.theirs' | t) : null"
                      [checked]="isTicked(element, one.id)"
                      [disabled]="!seen.isAtWork"
                      (change)="tick(element, one.id, box.checked)"
                      #box
                    />
                    <span class="choosing-title">
                      {{ drawn(one.title) }}
                      @if (one.isThere) {
                        <dp-chip>{{ 'choose.there' | t }}</dp-chip>
                      }
                      @if (one.isTheirs) {
                        <dp-chip>{{ 'choose.theirs' | t }}</dp-chip>
                      }
                      @if (one.id === main()) {
                        <dp-chip>{{ 'choose.main' | t }}</dp-chip>
                      }
                    </span>
                  </label>
                </li>
              }
            </ul>
            @if (seen.isAtWork && isOfBrand(element)) {
              <p class="hint">{{ 'choose.bring.hint' | t }}</p>
              <button dpButton [disabled]="sending()" (click)="bring(element)">{{ 'choose.bring' | t }}</button>
              @if (leftOut().length > 0) {
                <div class="failed" role="alert">
                  <ul class="choosing-out">
                    @for (one of leftOut(); track $index) {
                      <li>{{ whys[one.why] | t: { name: drawn(one.name) } }}</li>
                    }
                  </ul>
                </div>
              }
            }
            @if (seen.isAtWork && element.proposals.length > 0) {
              <dp-writing [label]="'choose.remark' | t" [value]="remark()" (valueChange)="write(element, $event)" />
              @if (!isReady()) {
                <p class="hint">{{ 'choose.none' | t }}</p>
              }
              <button dpButton="primary" [disabled]="!isReady() || sending()" (click)="confirm(element)">
                {{ 'choose.act' | t }}
              </button>
            }
            @if (refusal(); as refusal) {
              <p class="failed" role="alert">{{ refusal | t }}</p>
            }
            @if (isDone()) {
              <p role="status">{{ 'choose.done' | t }}</p>
            }
          </dp-card>
        }
        <button dpButton (click)="back.emit()">{{ 'sign.back' | t }}</button>
      </div>
    } @else if (failed()) {
      <div class="choosing-side">
        <p class="failed" role="alert">{{ 'choose.failed' | t }}</p>
        <button dpButton (click)="back.emit()">{{ 'sign.back' | t }}</button>
      </div>
    }
  `,
})
export class MockupsPage {
  readonly path = input.required<string>();
  readonly back = output<void>();
  /** Nothing is left for them to choose. */
  readonly chosen = output<void>();
  protected readonly seen = signal<ToChoose | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly sending = signal(false);
  protected readonly isDone = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  /** The element, the proposal and the theme they went to. */
  protected readonly opened = signal<string | undefined>(undefined);
  protected readonly looked = signal<string | undefined>(undefined);
  protected readonly picked = signal<Look | undefined>(undefined);
  protected readonly themes = themes;
  protected readonly whys = whys;
  /** The files of theirs that were not taken, the last time. */
  protected readonly leftOut = signal<LogosBrought['refused']>([]);
  protected readonly drawn = drawn;
  private readonly bridge = inject(BRIDGE);
  private readonly requests = inject(Requests);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private reads = 0;
  private lastRead: Promise<void> = Promise.resolve();

  /** The one they went to, or the first one that waits for them. */
  protected readonly element = computed(() => {
    const all = this.seen()?.elements ?? [];
    return all.find(({ id }) => id === this.opened()) ?? all.find(({ isToChoose }) => isToChoose) ?? all[0];
  });
  protected readonly shown = computed(() => {
    const element = this.element();
    const all = element?.proposals ?? [];
    return (
      all.find(({ id }) => id === this.looked()) ?? all.find(({ id }) => element?.kept.includes(id)) ?? all[0]
    );
  });
  protected readonly theme = computed((): Look => this.picked() ?? this.seen()?.themes[0] ?? 'light');
  protected readonly done = computed(
    () =>
      (this.seen()?.elements ?? []).filter(({ kept, isToChoose }) => kept.length > 0 && !isToChoose).length,
  );
  protected readonly remark = computed(
    () => this.requests.pickedFor(this.path(), this.element()?.id ?? '').remark ?? '',
  );
  protected readonly isReady = computed(() => {
    const element = this.element();
    return element !== undefined && (this.ticked(element).length > 0 || this.remark().trim() !== '');
  });

  /** Of several that they keep, the one that the icons are made from. */
  protected readonly main = computed(() => {
    const element = this.element();
    if (!element || !this.isOfBrand(element)) return undefined;
    const ticked = this.ticked(element);
    return ticked.length > 1 ? (ticked.find(({ isTheirs }) => isTheirs) ?? ticked[0])?.id : undefined;
  });

  constructor() {
    const workbench = inject(Workbench);
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      untracked(() => this.read(path));
    });
  }

  protected open(id: string): void {
    this.opened.set(id);
    this.looked.set(undefined);
    this.refusal.set(undefined);
    this.isDone.set(false);
    this.leftOut.set([]);
  }

  protected isOfBrand({ id }: Element): boolean {
    return id === 'logo' || id === 'icon';
  }

  /** Files that they made with another tool: they are there to be kept, and ticked already. */
  protected async bring(element: Element): Promise<void> {
    const path = this.path();
    this.sending.set(true);
    this.refusal.set(undefined);
    this.leftOut.set([]);
    const { outcome, proposals, refused }: LogosBrought = (await this.bridge
      .bringLogos(path, element.id)
      .catch(() => ({ outcome: 'damaged' as const, proposals: [], refused: [] }))) ?? {
      outcome: 'kept',
      proposals: [],
      refused: [],
    };
    this.sending.set(false);
    if (path !== this.path()) return;
    if (proposals.length > 0) {
      const before = this.ticked(element).map(({ id }) => id);
      this.requests.pick(path, element.id, { kept: [...before, ...proposals] });
      this.isDone.set(false);
    }
    await this.settle(path);
    if (path !== this.path() || this.element()?.id !== element.id) return;
    this.looked.set(proposals[0] ?? this.looked());
    this.refusal.set(refusalOf(outcome));
    this.leftOut.set(refused);
  }

  /** What they keep now: what they kept before, until they touch it. One that is not there any more is not ticked. */
  private ticked({ id, kept, proposals }: Element): Element['proposals'] {
    const picked = this.requests.pickedFor(this.path(), id).kept ?? kept;
    return proposals.filter((one) => picked.includes(one.id));
  }

  protected isTicked(element: Element, id: string): boolean {
    return this.ticked(element).some((one) => one.id === id);
  }

  protected tick(element: Element, id: string, isTicked: boolean): void {
    const others = this.ticked(element).flatMap((one) => (one.id === id ? [] : [one.id]));
    this.requests.pick(this.path(), element.id, { kept: isTicked ? [...others, id] : others });
    this.looked.set(id);
    this.isDone.set(false);
  }

  protected write(element: Element, remark: string): void {
    this.requests.pick(this.path(), element.id, { remark });
    this.isDone.set(false);
  }

  protected async confirm(element: Element): Promise<void> {
    const path = this.path();
    const kept = this.ticked(element).map(({ id, print }) => ({ id, print }));
    const remark = this.remark().trim();
    this.sending.set(true);
    this.refusal.set(undefined);
    const why = await this.bridge
      .chooseMockups(path, [{ element: element.id, kept, ...(remark ? { remark } : {}) }])
      .then((outcome): PlainKey | undefined =>
        outcome === 'changed' ? 'choose.changed' : refusalOf(outcome),
      )
      .catch((): PlainKey => 'ask.broken');
    this.sending.set(false);
    if (path !== this.path()) return;
    if (!why) this.requests.pick(path, element.id);
    await this.settle(path);
    if (path !== this.path()) return;
    this.refusal.set(why);
    if (why) return;
    const next = this.seen()?.elements.find(({ isToChoose }) => isToChoose);
    if (!next) return this.chosen.emit();
    this.open(next.id);
    this.isDone.set(true);
  }

  /** Reads again, until nothing newer is on its way: the project says too that it has changed. */
  private async settle(path: string): Promise<void> {
    void this.read(path);
    let last: Promise<void>;
    do {
      last = this.lastRead;
      await last;
    } while (last !== this.lastRead);
  }

  private read(path: string): Promise<void> {
    this.lastRead = this.readNow(path);
    return this.lastRead;
  }

  private async readNow(path: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.mockups(path).catch(() => undefined);
    if (read !== this.reads) return;
    this.failed.set(!found);
    this.seen.set(found);
  }
}
